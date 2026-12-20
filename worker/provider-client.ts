import { isSafeExternalUrl, normalizeProviderStatus } from '@/lib/smm-math';
import type { OrderStatus } from '@/worker/types';

export interface UpstreamServiceItem {
  service: string;
  name: string;
  type: string;
  category: string;
  rate: number;
  min: number;
  max: number;
  refill: boolean;
  cancel: boolean;
  description?: string;
}

export interface UpstreamForwardResult {
  ok: boolean;
  providerOrderId?: string;
  error?: string;
}

export interface UpstreamStatusResult {
  ok: boolean;
  status?: OrderStatus;
  startCount?: number;
  remains?: number;
  error?: string;
}

const PROVIDER_TIMEOUT_MS = 3000;

function isDemoExampleHost(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    return u.hostname.endsWith('.example.com') || u.hostname === 'example.com';
  } catch {
    return false;
  }
}

async function postProviderForm<T>(apiUrl: string, payload: Record<string, string>): Promise<T> {
  if (!isSafeExternalUrl(apiUrl)) {
    throw new Error('Provider URL rejected by outbound network safety policy.');
  }
  const body = new URLSearchParams(payload);
  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: body.toString(),
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Provider HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function fetchProviderBalance(apiUrl: string, apiKey: string): Promise<{ balance: number; currency: string }> {
  if (isDemoExampleHost(apiUrl)) {
    return { balance: 342.5, currency: 'USD' };
  }
  const data = await postProviderForm<{ balance?: string | number; currency?: string; error?: string }>(apiUrl, {
    key: apiKey,
    action: 'balance',
  });
  if (data.error) throw new Error(data.error);
  return {
    balance: Number(data.balance ?? 0) || 0,
    currency: String(data.currency ?? 'USD'),
  };
}

export async function fetchProviderServices(apiUrl: string, apiKey: string): Promise<UpstreamServiceItem[]> {
  if (isDemoExampleHost(apiUrl)) {
    return [
      {
        service: '9001',
        name: 'Instagram Verified-Style Comments [Custom · Fast]',
        type: 'Default',
        category: 'Instagram Likes, Reels & Views',
        rate: 3.1,
        min: 10,
        max: 5000,
        refill: true,
        cancel: true,
        description: 'High-speed verified-style engagement with instant automated delivery and refill protection.',
      },
      {
        service: '9002',
        name: 'TikTok Live Stream Viewers [30 Min Stay · Instant]',
        type: 'Default',
        category: 'TikTok Followers, Views & Likes',
        rate: 4.5,
        min: 50,
        max: 10000,
        refill: false,
        cancel: false,
        description: 'Steady concurrent viewers for TikTok Live broadcasts. Starts within 60 seconds.',
      },
      {
        service: '9003',
        name: 'YouTube Shorts Likes [High Speed · Non-Drop]',
        type: 'Default',
        category: 'YouTube Views, Subscribers & Watchtime',
        rate: 1.15,
        min: 50,
        max: 50000,
        refill: true,
        cancel: true,
        description: 'Fast non-drop likes optimized for YouTube Shorts links.',
      },
    ];
  }

  const raw = await postProviderForm<Array<Record<string, unknown>> | { error?: string }>(apiUrl, {
    key: apiKey,
    action: 'services',
  });
  if (!Array.isArray(raw)) {
    throw new Error(raw.error || 'Provider returned invalid services response.');
  }
  return raw.slice(0, 100).map((item) => ({
    service: String(item.service ?? ''),
    name: String(item.name ?? 'Imported Service').slice(0, 180),
    type: String(item.type ?? 'Default'),
    category: String(item.category ?? 'Imported Services').slice(0, 120),
    rate: Number(item.rate ?? 1) || 1,
    min: Math.max(1, Number(item.min ?? 100) || 100),
    max: Math.max(100, Number(item.max ?? 100000) || 100000),
    refill: Boolean(item.refill),
    cancel: Boolean(item.cancel),
    description: typeof item.description === 'string' ? item.description.slice(0, 400) : '',
  }));
}

export async function forwardOrderToProvider(params: {
  apiUrl: string;
  apiKey: string;
  providerServiceId: string;
  link: string;
  quantity: number;
}): Promise<UpstreamForwardResult> {
  if (isDemoExampleHost(params.apiUrl)) {
    const rand = Math.floor(100000 + Math.random() * 899999);
    return { ok: true, providerOrderId: `UP-${rand}` };
  }
  try {
    const data = await postProviderForm<{ order?: string | number; error?: string }>(params.apiUrl, {
      key: params.apiKey,
      action: 'add',
      service: params.providerServiceId,
      link: params.link,
      quantity: String(params.quantity),
    });
    if (data.error || !data.order) {
      return { ok: false, error: data.error || 'Upstream provider rejected order.' };
    }
    return { ok: true, providerOrderId: String(data.order) };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Provider request timed out (3s limit).';
    return { ok: false, error: message };
  }
}

export async function fetchProviderOrderStatus(params: {
  apiUrl: string;
  apiKey: string;
  providerOrderId: string;
  currentStatus: OrderStatus;
  quantity: number;
  currentRemains: number;
  currentStartCount: number;
}): Promise<UpstreamStatusResult> {
  if (isDemoExampleHost(params.apiUrl)) {
    if (params.currentStatus === 'Pending') {
      const nextRemains = Math.max(0, Math.round(params.quantity * 0.45));
      return {
        ok: true,
        status: 'In Progress',
        startCount: params.currentStartCount > 0 ? params.currentStartCount : 1240,
        remains: nextRemains,
      };
    }
    if (params.currentStatus === 'In Progress') {
      return {
        ok: true,
        status: 'Completed',
        startCount: params.currentStartCount > 0 ? params.currentStartCount : 1240,
        remains: 0,
      };
    }
    return {
      ok: true,
      status: params.currentStatus,
      startCount: params.currentStartCount,
      remains: params.currentRemains,
    };
  }

  try {
    const data = await postProviderForm<{
      status?: string;
      start_count?: string | number;
      remains?: string | number;
      error?: string;
    }>(params.apiUrl, {
      key: params.apiKey,
      action: 'status',
      order: params.providerOrderId,
    });
    if (data.error) {
      return { ok: false, error: data.error };
    }
    return {
      ok: true,
      status: normalizeProviderStatus(data.status),
      startCount: Number(data.start_count ?? params.currentStartCount) || 0,
      remains: Number(data.remains ?? params.currentRemains) || 0,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Status sync timed out after 3000ms.',
    };
  }
}
