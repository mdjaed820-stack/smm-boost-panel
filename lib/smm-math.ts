import type { DepositMethod, OrderStatus } from '@/worker/types';

export function roundMoney(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function calculateOrderCharge(ratePer1000: number, quantity: number): number {
  if (!Number.isFinite(ratePer1000) || !Number.isFinite(quantity) || ratePer1000 < 0 || quantity <= 0) {
    return 0;
  }
  return roundMoney((ratePer1000 / 1000) * quantity, 4);
}

export function applyMarkupPercent(providerRate: number, markupPercent: number): number {
  if (!Number.isFinite(providerRate) || providerRate < 0) return 0;
  const safeMarkup = Number.isFinite(markupPercent) ? Math.max(0, markupPercent) : 0;
  return roundMoney(providerRate * (1 + safeMarkup / 100), 4);
}

export function calculatePartialRefund(chargeUsd: number, quantity: number, remains: number): number {
  if (quantity <= 0 || remains <= 0 || chargeUsd <= 0) return 0;
  const clampedRemains = Math.min(remains, quantity);
  return roundMoney((chargeUsd * clampedRemains) / quantity, 4);
}

export function convertBdtToUsd(amountBdt: number, exchangeRate = 120): number {
  if (!Number.isFinite(amountBdt) || amountBdt <= 0 || exchangeRate <= 0) return 0;
  return roundMoney(amountBdt / exchangeRate, 4);
}

export function convertUsdToBdt(amountUsd: number, exchangeRate = 120): number {
  if (!Number.isFinite(amountUsd) || amountUsd <= 0 || exchangeRate <= 0) return 0;
  return Math.round(amountUsd * exchangeRate);
}

export function formatUsd(amount: number, decimals = 2): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `$${safe.toFixed(decimals)}`;
}

export function formatBdt(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `৳${Math.round(safe).toLocaleString('en-US')}`;
}

export function normalizeProviderStatus(rawStatus: string | undefined): OrderStatus {
  const s = (rawStatus ?? '').trim().toLowerCase();
  if (s === 'completed' || s === 'complete' || s === 'finished') return 'Completed';
  if (s === 'in progress' || s === 'processing' || s === 'active' || s === 'running') return 'In Progress';
  if (s === 'partial') return 'Partial';
  if (s === 'canceled' || s === 'cancelled' || s === 'refunded' || s === 'fail' || s === 'failed') return 'Canceled';
  return 'Pending';
}

export function validateOrderQuantity(quantity: number, minQty: number, maxQty: number): string | null {
  if (!Number.isInteger(quantity)) return 'Quantity must be a whole number.';
  if (quantity < minQty) return `Minimum quantity for this service is ${minQty.toLocaleString()}.`;
  if (quantity > maxQty) return `Maximum quantity for this service is ${maxQty.toLocaleString()}.`;
  return null;
}

export function validateBdPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s-]/g, '');
  return /^(\+?88)?01[3-9]\d{8}(\d)?$/.test(cleaned);
}

export function validateTrxId(method: DepositMethod, trxId: string): string | null {
  const trimmed = trxId.trim().toUpperCase();
  if (trimmed.length < 6 || trimmed.length > 24) {
    return `${method} Transaction ID must be between 6 and 24 characters.`;
  }
  if (!/^[A-Z0-9_-]+$/.test(trimmed)) {
    return `${method} Transaction ID can only contain letters and numbers.`;
  }
  return null;
}

export function maskApiKey(apiKey: string): string {
  if (!apiKey || apiKey.length <= 8) return '••••••••';
  return `${apiKey.slice(0, 6)}••••••••${apiKey.slice(-4)}`;
}

/**
 * SSRF protection for external SMM provider URLs.
 * Rejects non-HTTP(S), localhost, loopback, link-local metadata, and private RFC1918 IP ranges.
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '::1' ||
      host === '[::1]' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    // Check IPv4 private / loopback / link-local ranges
    const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4Match) {
      const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
      if (a === 127 || a === 10 || a === 0) return false;
      if (a === 169 && b === 254) return false;
      if (a === 172 && b >= 16 && b <= 31) return false;
      if (a === 192 && b === 168) return false;
      if (a === 100 && b >= 64 && b <= 127) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates social media order link (safe https/http URL or @handle).
 */
export function isSafeOrderLink(rawLink: string): boolean {
  const trimmed = rawLink.trim();
  if (trimmed.length < 3 || trimmed.length > 500) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return false;
  }
  if (/^@[a-zA-Z0-9._-]{2,64}$/.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface UserTierInfo {
  tier: 'Member' | 'Reseller' | 'VIP';
  discountPercent: number;
  nextTier: 'Reseller' | 'VIP' | null;
  nextThresholdUsd: number | null;
  remainingToNextUsd: number;
  progressPercent: number;
}

export const TIER_THRESHOLDS = {
  Reseller: { minSpendUsd: 50, discountPercent: 5 },
  VIP: { minSpendUsd: 250, discountPercent: 10 },
} as const;

export function getUserTierInfo(totalSpentUsd: number): UserTierInfo {
  const spent = Number.isFinite(totalSpentUsd) && totalSpentUsd > 0 ? totalSpentUsd : 0;
  if (spent >= TIER_THRESHOLDS.VIP.minSpendUsd) {
    return {
      tier: 'VIP',
      discountPercent: TIER_THRESHOLDS.VIP.discountPercent,
      nextTier: null,
      nextThresholdUsd: null,
      remainingToNextUsd: 0,
      progressPercent: 100,
    };
  }
  if (spent >= TIER_THRESHOLDS.Reseller.minSpendUsd) {
    const span = TIER_THRESHOLDS.VIP.minSpendUsd - TIER_THRESHOLDS.Reseller.minSpendUsd;
    const progress = Math.min(100, Math.round(((spent - TIER_THRESHOLDS.Reseller.minSpendUsd) / span) * 100));
    return {
      tier: 'Reseller',
      discountPercent: TIER_THRESHOLDS.Reseller.discountPercent,
      nextTier: 'VIP',
      nextThresholdUsd: TIER_THRESHOLDS.VIP.minSpendUsd,
      remainingToNextUsd: roundMoney(TIER_THRESHOLDS.VIP.minSpendUsd - spent, 2),
      progressPercent: progress,
    };
  }
  const progress = Math.min(100, Math.round((spent / TIER_THRESHOLDS.Reseller.minSpendUsd) * 100));
  return {
    tier: 'Member',
    discountPercent: 0,
    nextTier: 'Reseller',
    nextThresholdUsd: TIER_THRESHOLDS.Reseller.minSpendUsd,
    remainingToNextUsd: roundMoney(TIER_THRESHOLDS.Reseller.minSpendUsd - spent, 2),
    progressPercent: progress,
  };
}

export function calculateDiscountedOrderCharge(
  ratePer1000: number,
  quantity: number,
  discountPercent: number
): { baseChargeUsd: number; discountUsd: number; finalChargeUsd: number } {
  const baseChargeUsd = calculateOrderCharge(ratePer1000, quantity);
  const safeDiscount = Number.isFinite(discountPercent) ? Math.max(0, Math.min(50, discountPercent)) : 0;
  const discountUsd = roundMoney(baseChargeUsd * (safeDiscount / 100), 4);
  const finalChargeUsd = roundMoney(Math.max(0, baseChargeUsd - discountUsd), 4);
  return { baseChargeUsd, discountUsd, finalChargeUsd };
}

export interface MassOrderServiceMeta {
  id: number;
  name: string;
  rate_per_1000: number;
  min_qty: number;
  max_qty: number;
}

export interface ParsedMassOrderLine {
  lineNumber: number;
  raw: string;
  valid: boolean;
  error?: string;
  serviceId?: number;
  serviceName?: string;
  link?: string;
  quantity?: number;
  chargeUsd: number;
}

export interface MassOrderParseSummary {
  lines: ParsedMassOrderLine[];
  validLines: ParsedMassOrderLine[];
  errorLines: ParsedMassOrderLine[];
  totalBaseUsd: number;
  totalDiscountUsd: number;
  totalChargeUsd: number;
}

/**
 * Parses Mass Order lines formatted as: `service_id | link | quantity`
 */
export function parseMassOrderLines(
  rawText: string,
  services: MassOrderServiceMeta[],
  discountPercent = 0
): MassOrderParseSummary {
  const serviceMap = new Map<number, MassOrderServiceMeta>();
  for (const s of services) serviceMap.set(s.id, s);

  const rawLines = rawText.split(/\r?\n/);
  const lines: ParsedMassOrderLine[] = [];
  let totalBaseUsd = 0;
  let totalDiscountUsd = 0;
  let totalChargeUsd = 0;

  rawLines.forEach((raw, idx) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const lineNumber = idx + 1;
    const parts = trimmed.split('|').map((p) => p.trim());
    if (parts.length !== 3) {
      lines.push({
        lineNumber,
        raw: trimmed,
        valid: false,
        error: 'Use format: service_id | link | quantity',
        chargeUsd: 0,
      });
      return;
    }

    const serviceId = Number(parts[0]);
    const link = parts[1];
    const quantity = Number(parts[2]);

    if (!Number.isInteger(serviceId) || serviceId <= 0) {
      lines.push({ lineNumber, raw: trimmed, valid: false, error: 'Invalid service ID.', chargeUsd: 0 });
      return;
    }

    const svc = serviceMap.get(serviceId);
    if (!svc) {
      lines.push({
        lineNumber,
        raw: trimmed,
        valid: false,
        error: `Service #${serviceId} not found.`,
        chargeUsd: 0,
      });
      return;
    }

    if (!isSafeOrderLink(link)) {
      lines.push({
        lineNumber,
        raw: trimmed,
        valid: false,
        error: 'Enter a valid http(s) URL or @username.',
        chargeUsd: 0,
      });
      return;
    }

    const qtyErr = validateOrderQuantity(quantity, svc.min_qty, svc.max_qty);
    if (qtyErr) {
      lines.push({ lineNumber, raw: trimmed, valid: false, error: qtyErr, chargeUsd: 0 });
      return;
    }

    const priced = calculateDiscountedOrderCharge(svc.rate_per_1000, quantity, discountPercent);
    totalBaseUsd = roundMoney(totalBaseUsd + priced.baseChargeUsd, 4);
    totalDiscountUsd = roundMoney(totalDiscountUsd + priced.discountUsd, 4);
    totalChargeUsd = roundMoney(totalChargeUsd + priced.finalChargeUsd, 4);

    lines.push({
      lineNumber,
      raw: trimmed,
      valid: true,
      serviceId: svc.id,
      serviceName: svc.name,
      link,
      quantity,
      chargeUsd: priced.finalChargeUsd,
    });
  });

  return {
    lines,
    validLines: lines.filter((l) => l.valid),
    errorLines: lines.filter((l) => !l.valid),
    totalBaseUsd,
    totalDiscountUsd,
    totalChargeUsd,
  };
}

