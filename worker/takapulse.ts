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

export interface TakaPulseResolvedConfig {
  enabled: boolean;
  disabledByAdmin: boolean;
  url: string;
  apiKey: string;
  hasBrandKey: boolean;
  configured: boolean;
}

export const TAKAPULSE_SETTING_KEYS = {
  enabled: 'takapulse_enabled',
  baseUrl: 'takapulse_base_url',
  brandKey: 'takapulse_brand_key',
} as const;

const GATEWAY_TIMEOUT_MS = 8000;

export function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

/**
 * Dynamically resolves TakaPulse configuration from the D1 `settings` table
 * with environment variable fallback ONLY when the D1 setting is empty.
 */
export async function resolveTakaPulseConfig(env: WorkerBindings): Promise<TakaPulseResolvedConfig> {
  let dbEnabled: string | undefined;
  let dbUrl = '';
  let dbKey = '';

  try {
    const res = await env.DB.prepare(
      'SELECT key, value FROM settings WHERE key IN (?, ?, ?)'
    )
      .bind(
        TAKAPULSE_SETTING_KEYS.enabled,
        TAKAPULSE_SETTING_KEYS.baseUrl,
        TAKAPULSE_SETTING_KEYS.brandKey
      )
      .all<{ key: string; value: string }>();

    for (const row of res.results ?? []) {
      if (row.key === TAKAPULSE_SETTING_KEYS.enabled) {
        dbEnabled = String(row.value ?? '').trim();
      } else if (row.key === TAKAPULSE_SETTING_KEYS.baseUrl) {
        dbUrl = String(row.value ?? '');
      } else if (row.key === TAKAPULSE_SETTING_KEYS.brandKey) {
        dbKey = String(row.value ?? '');
      }
    }
  } catch {
    // Gracefully fall back to env bindings if settings rows are unavailable
  }

  const envUrl = normalizeBaseUrl(env.PAYMENT_GATEWAY_URL || '');
  const envKey = (env.PAYMENT_GATEWAY_API_KEY || '').trim();

  const url = normalizeBaseUrl(dbUrl) || envUrl;
  const apiKey = dbKey.trim() || envKey;
  const hasBrandKey = Boolean(apiKey);

  const hasExplicitToggle = dbEnabled === '0' || dbEnabled === '1';
  const enabled = hasExplicitToggle ? dbEnabled === '1' : Boolean(url && apiKey);
  const disabledByAdmin = hasExplicitToggle && dbEnabled === '0';
  const configured = enabled && Boolean(url && apiKey && isSafeExternalUrl(url));

  return {
    enabled,
    disabledByAdmin,
    url,
    apiKey,
    hasBrandKey,
    configured,
  };
}

/**
 * Creates a hosted checkout session on the central TakaPulse Payment Gateway:
 * POST ${takapulse_base_url}/api/v1/payment/create with X-API-Key header.
 */
export async function createTakaPulsePayment(
  env: WorkerBindings,
  input: TakaPulseCreateInput
): Promise<TakaPulseCreateResult> {
  const cfg = await resolveTakaPulseConfig(env);
  if (!cfg.enabled && cfg.disabledByAdmin) {
    return {
      configured: false,
      ok: false,
      error: 'TakaPulse payment gateway is currently disabled in Admin Settings.',
    };
  }
  if (!cfg.configured) {
    return {
      configured: false,
      ok: false,
      error: 'TakaPulse App Base URL and Brand Key are not configured yet. Configure them in Admin Settings.',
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
 * Checks live payment status on the central TakaPulse Payment Gateway:
 * GET ${takapulse_base_url}/api/v1/payment/status/${invoiceId} with X-API-Key header.
 */
export async function checkTakaPulsePaymentStatus(
  env: WorkerBindings,
  invoiceId: string
): Promise<TakaPulseStatusResult> {
  const cfg = await resolveTakaPulseConfig(env);
  if (!cfg.configured) {
    return {
      configured: false,
      ok: false,
      error: cfg.disabledByAdmin
        ? 'TakaPulse gateway is currently disabled in Admin Settings.'
        : 'TakaPulse gateway credentials are not configured.',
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
