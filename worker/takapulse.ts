import { isSafeExternalUrl } from '@/lib/smm-math';
import type { WorkerBindings } from '@/worker/types';

export interface TakaPulseCreateInput {
  orderId: string;
  amountBdt: number;
  amountUsd: number;
  customerName: string;
  customerEmail: string;
  preferredMethod?: string;
  redirectUrl: string;
  cancelUrl: string;
  webhookUrl: string;
}

export interface TakaPulseCreateResult {
  configured: boolean;
  ok: boolean;
  invoiceId?: string;
  checkoutUrl?: string;
  error?: string;
}

export interface TakaPulseStatusResult {
  configured: boolean;
  ok: boolean;
  status?: 'Pending' | 'Approved' | 'Rejected' | 'Expired';
  method?: string;
  trxId?: string;
  senderNumber?: string;
  error?: string;
}

const GATEWAY_TIMEOUT_MS = 8000;

export function getTakaPulseConfig(env: WorkerBindings): {
  url: string;
  apiKey: string;
  configured: boolean;
} {
  const url = (env.PAYMENT_GATEWAY_URL || '').trim().replace(/\/+$/, '');
  const apiKey = (env.PAYMENT_GATEWAY_API_KEY || '').trim();
  const configured = Boolean(url && apiKey && isSafeExternalUrl(url));
  return { url, apiKey, configured };
}

function normalizeGatewayStatus(raw: unknown): 'Pending' | 'Approved' | 'Rejected' | 'Expired' {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'paid' || s === 'completed' || s === 'success' || s === 'succeeded' || s === 'verified' || s === 'approved') {
    return 'Approved';
  }
  if (s === 'expired' || s === 'timeout') {
    return 'Expired';
  }
  if (s === 'failed' || s === 'canceled' || s === 'cancelled' || s === 'rejected') {
    return 'Rejected';
  }
  return 'Pending';
}

/**
 * Creates a hosted checkout session on the central TakaPulse Payment Gateway:
 * POST ${PAYMENT_GATEWAY_URL}/api/v1/payment/create with X-API-Key header.
 */
export async function createTakaPulsePayment(
  env: WorkerBindings,
  input: TakaPulseCreateInput
): Promise<TakaPulseCreateResult> {
  const cfg = getTakaPulseConfig(env);
  if (!cfg.configured) {
    return {
      configured: false,
      ok: false,
      error: 'PAYMENT_GATEWAY_URL and PAYMENT_GATEWAY_API_KEY are not configured in server environment secrets yet.',
    };
  }

  const endpoint = `${cfg.url}/api/v1/payment/create`;
  if (!isSafeExternalUrl(endpoint)) {
    return {
      configured: true,
      ok: false,
      error: 'Gateway URL blocked by outbound host validation.',
    };
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-API-Key': cfg.apiKey,
      },
      body: JSON.stringify({
        order_id: input.orderId,
        amount: input.amountBdt,
        currency: 'BDT',
        customer_name: input.customerName,
        customer_email: input.customerEmail,
        payment_method: input.preferredMethod || 'all',
        redirect_url: input.redirectUrl,
        cancel_url: input.cancelUrl,
        webhook_url: input.webhookUrl,
        metadata: {
          panel: 'BoostGrid',
          amount_usd: input.amountUsd,
        },
      }),
      signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        configured: true,
        ok: false,
        error: String(data.error || data.message || `TakaPulse gateway returned HTTP ${res.status}`),
      };
    }

    const nested = (data.data && typeof data.data === 'object' ? data.data : data) as Record<string, unknown>;
    const checkoutUrl = String(
      nested.checkout_url || nested.payment_url || nested.url || data.checkout_url || data.payment_url || ''
    ).trim();
    const invoiceId = String(
      nested.invoice_id || nested.payment_id || nested.id || data.invoice_id || data.payment_id || input.orderId
    ).trim();

    if (!checkoutUrl || !isSafeExternalUrl(checkoutUrl)) {
      return {
        configured: true,
        ok: false,
        error: 'TakaPulse gateway did not return a valid hosted checkout URL.',
      };
    }

    return {
      configured: true,
      ok: true,
      invoiceId,
      checkoutUrl,
    };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to connect to TakaPulse Payment Gateway.',
    };
  }
}

/**
 * Checks live payment status on the central TakaPulse Payment Gateway:
 * GET ${PAYMENT_GATEWAY_URL}/api/v1/payment/status/${invoiceId} with X-API-Key header.
 */
export async function checkTakaPulsePaymentStatus(
  env: WorkerBindings,
  invoiceId: string
): Promise<TakaPulseStatusResult> {
  const cfg = getTakaPulseConfig(env);
  if (!cfg.configured) {
    return {
      configured: false,
      ok: false,
      error: 'TakaPulse gateway credentials are not configured.',
    };
  }

  const endpoint = `${cfg.url}/api/v1/payment/status/${encodeURIComponent(invoiceId)}`;
  if (!isSafeExternalUrl(endpoint)) {
    return { configured: true, ok: false, error: 'Blocked gateway host.' };
  }

  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-API-Key': cfg.apiKey,
      },
      signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        configured: true,
        ok: false,
        error: String(data.error || data.message || `Gateway status check returned HTTP ${res.status}`),
      };
    }

    const nested = (data.data && typeof data.data === 'object' ? data.data : data) as Record<string, unknown>;
    return {
      configured: true,
      ok: true,
      status: normalizeGatewayStatus(nested.status ?? data.status),
      method: nested.method ? String(nested.method) : nested.payment_method ? String(nested.payment_method) : undefined,
      trxId: nested.trx_id ? String(nested.trx_id) : nested.transaction_id ? String(nested.transaction_id) : undefined,
      senderNumber: nested.sender_number ? String(nested.sender_number) : undefined,
    };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      error: err instanceof Error ? err.message : 'Gateway status request timed out.',
    };
  }
}
