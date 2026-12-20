import { calculatePartialRefund, roundMoney } from '@/lib/smm-math';
import { fetchProviderOrderStatus } from '@/worker/provider-client';
import { generateId } from '@/worker/security';
import type { OrderRow, WorkerBindings } from '@/worker/types';

export interface CronSyncSummary {
  checked: number;
  updated: number;
  refunded: number;
  errors: number;
  syncedAt: string;
}

interface PendingProviderOrderRow extends OrderRow {
  api_url: string;
  api_key: string;
}

/**
 * Scheduled Cloudflare Worker Cron handler & manual admin sync executor.
 * Batch-syncs Pending & In Progress orders from external providers using 3-second fetch timeouts
 * and writes status/refund updates via `env.DB.batch([...])`.
 */
export async function syncPendingOrdersWithProviders(env: WorkerBindings): Promise<CronSyncSummary> {
  const now = new Date().toISOString();
  const pendingRes = await env.DB.prepare(
    `SELECT o.*, p.api_url, p.api_key
     FROM orders o
     JOIN providers p ON p.id = o.provider_id
     WHERE o.status IN ('Pending', 'In Progress')
       AND o.provider_order_id IS NOT NULL
     ORDER BY o.updated_at ASC
     LIMIT 40`
  ).all<PendingProviderOrderRow>();

  const rows = pendingRes.results ?? [];
  let updated = 0;
  let refunded = 0;
  let errors = 0;

  for (const order of rows) {
    if (!order.provider_order_id) continue;
    const syncRes = await fetchProviderOrderStatus({
      apiUrl: order.api_url,
      apiKey: order.api_key,
      providerOrderId: order.provider_order_id,
      currentStatus: order.status,
      quantity: order.quantity,
      currentRemains: order.remains,
      currentStartCount: order.start_count,
    });

    if (!syncRes.ok || !syncRes.status) {
      errors++;
      await env.DB.prepare(
        'UPDATE orders SET status = ?, start_count = ?, remains = ?, refill_status = ?, refunded_usd = ?, provider_sync_error = ?, updated_at = ? WHERE id = ?'
      )
        .bind(
          order.status,
          order.start_count,
          order.remains,
          order.refill_status,
          order.refunded_usd,
          syncRes.error ?? 'Provider sync error',
          now,
          order.id
        )
        .run();
      continue;
    }

    const nextStatus = syncRes.status;
    const nextStart = syncRes.startCount ?? order.start_count;
    const nextRemains = syncRes.remains ?? order.remains;

    let refundAmount = 0;
    if (nextStatus === 'Canceled' && order.refunded_usd < order.charge_usd) {
      refundAmount = roundMoney(order.charge_usd - order.refunded_usd, 4);
    } else if (nextStatus === 'Partial' && nextRemains > 0 && order.refunded_usd === 0) {
      refundAmount = calculatePartialRefund(order.charge_usd, order.quantity, nextRemains);
    }

    const nextRefundedTotal = roundMoney(order.refunded_usd + refundAmount, 4);

    if (refundAmount > 0) {
      const userRow = await env.DB.prepare('SELECT id, email, name, role, balance_usd, total_spent_usd, api_key, status, created_at FROM users WHERE id = ?')
        .bind(order.user_id)
        .first<{ balance_usd: number }>();
      const newBalance = roundMoney((userRow?.balance_usd ?? 0) + refundAmount, 4);

      await env.DB.batch([
        env.DB.prepare(
          'UPDATE orders SET status = ?, start_count = ?, remains = ?, refill_status = ?, refunded_usd = ?, provider_sync_error = ?, updated_at = ? WHERE id = ?'
        ).bind(nextStatus, nextStart, nextRemains, order.refill_status, nextRefundedTotal, null, now, order.id),
        env.DB.prepare('UPDATE users SET balance_usd = balance_usd + ?, updated_at = ? WHERE id = ?').bind(
          refundAmount,
          now,
          order.user_id
        ),
        env.DB.prepare(
          'INSERT INTO transactions (id, user_id, type, amount_usd, balance_after_usd, reference_id, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).bind(
          generateId('tx'),
          order.user_id,
          nextStatus === 'Partial' ? 'partial_refund' : 'refund',
          refundAmount,
          newBalance,
          String(order.id),
          `Auto cron ${nextStatus.toLowerCase()} refund for order #${order.id}`
        ),
      ]);
      refunded++;
      updated++;
    } else {
      await env.DB.prepare(
        'UPDATE orders SET status = ?, start_count = ?, remains = ?, refill_status = ?, refunded_usd = ?, provider_sync_error = ?, updated_at = ? WHERE id = ?'
      )
        .bind(nextStatus, nextStart, nextRemains, order.refill_status, nextRefundedTotal, null, now, order.id)
        .run();
      updated++;
    }
  }

  return {
    checked: rows.length,
    updated,
    refunded,
    errors,
    syncedAt: now,
  };
}
