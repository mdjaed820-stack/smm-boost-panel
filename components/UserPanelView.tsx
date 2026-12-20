'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Crown,
  Flame,
  Layers,
  RefreshCw,
  Repeat,
  Search,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  calculateDiscountedOrderCharge,
  convertUsdToBdt,
  formatBdt,
  formatUsd,
  getUserTierInfo,
  parseMassOrderLines,
  validateOrderQuantity,
} from '@/lib/smm-math';
import { usePanel } from '@/components/PanelProvider';
import { useToast } from '@/components/ToastProvider';
import { OrderStatusText } from '@/components/StatusText';
import {
  AnimatedCounter,
  CARD_INTERACTIVE,
  CARD_SURFACE,
  CopyButton,
  HighlightText,
  LivePulseDot,
  MicroBadge,
  ScrollReveal,
} from '@/components/MotionPrimitives';

const PLATFORM_TABS = ['All', 'Instagram', 'TikTok', 'YouTube', 'Facebook', 'Telegram'];
const QTY_PRESETS = [500, 1000, 2500, 5000];

type ComposerMode = 'single' | 'mass';

export function UserPanelView() {
  const { data, loading, error, refresh } = usePanel();
  const { showToast } = useToast();

  const [mode, setMode] = useState<ComposerMode>('single');

  // Single order state
  const [platformFilter, setPlatformFilter] = useState('All');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [selectedServiceId, setSelectedServiceId] = useState<number | ''>('');
  const [quickJump, setQuickJump] = useState('');
  const [link, setLink] = useState('');
  const [quantity, setQuantity] = useState('1000');
  const [dripFeed, setDripFeed] = useState(false);
  const [dripRuns, setDripRuns] = useState('5');
  const [dripInterval, setDripInterval] = useState('30');
  const [submitting, setSubmitting] = useState(false);
  const [orderNotice, setOrderNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Mass order state
  const [massText, setMassText] = useState('');
  const [massSubmitting, setMassSubmitting] = useState(false);
  const [massNotice, setMassNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Pre-select service when navigated from /services?service=ID or Service Updates drawer
  useEffect(() => {
    if (!data?.services.length || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const svcParam = Number(params.get('service'));
    if (!Number.isInteger(svcParam) || svcParam <= 0) return;
    const found = data.services.find((s) => s.id === svcParam);
    if (found) {
      setMode('single');
      setPlatformFilter('All');
      setSelectedCategoryId(found.category_id);
      setSelectedServiceId(found.id);
      setQuantity(String(Math.max(found.min_qty, Math.min(1000, found.max_qty))));
      if (found.dripfeed_supported !== 1) setDripFeed(false);
    }
  }, [data?.services]);

  const categories = useMemo(() => {
    const all = data?.categories ?? [];
    if (platformFilter === 'All') return all;
    return all.filter((c) => c.platform === platformFilter);
  }, [data?.categories, platformFilter]);

  const effectiveCategoryId = useMemo(() => {
    if (selectedCategoryId && categories.some((c) => c.id === selectedCategoryId)) {
      return selectedCategoryId;
    }
    return categories[0]?.id ?? '';
  }, [categories, selectedCategoryId]);

  const categoryServices = useMemo(() => {
    const all = data?.services ?? [];
    return all.filter((s) => s.category_id === effectiveCategoryId);
  }, [data?.services, effectiveCategoryId]);

  const activeService = useMemo(() => {
    if (selectedServiceId && categoryServices.some((s) => s.id === selectedServiceId)) {
      return categoryServices.find((s) => s.id === selectedServiceId) ?? null;
    }
    return categoryServices[0] ?? null;
  }, [categoryServices, selectedServiceId]);

  // Quick Search / Filter Jump matches across all services
  const quickJumpMatches = useMemo(() => {
    const q = quickJump.trim().toLowerCase();
    if (!q) return [];
    return (data?.services ?? [])
      .filter(
        (s) =>
          String(s.id).includes(q) ||
          s.name.toLowerCase().includes(q) ||
          (s.platform || '').toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [data?.services, quickJump]);

  const balanceUsd = data?.user.balance_usd ?? 0;
  const totalSpentUsd = data?.user.total_spent_usd ?? 0;
  const exchangeRate = data?.walletConfig.usdToBdtRate ?? 120;
  const tierInfo = useMemo(
    () => data?.tierInfo ?? getUserTierInfo(totalSpentUsd),
    [data?.tierInfo, totalSpentUsd]
  );
  const discountPercent = tierInfo.discountPercent;

  // Single order calculations (with Drip-Feed & VIP discount)
  const dripSupported = activeService?.dripfeed_supported === 1;
  const effectiveDripEnabled = dripSupported && dripFeed;
  const qtyNumber = Number(quantity) || 0;
  const runsNumber = Math.max(2, Math.min(100, Math.floor(Number(dripRuns) || 2)));
  const intervalNumber = Math.max(5, Math.min(1440, Math.floor(Number(dripInterval) || 30)));
  const effectiveTotalQty = effectiveDripEnabled ? qtyNumber * runsNumber : qtyNumber;

  const singlePricing = useMemo(() => {
    if (!activeService) return { baseChargeUsd: 0, discountUsd: 0, finalChargeUsd: 0 };
    return calculateDiscountedOrderCharge(activeService.rate_per_1000, effectiveTotalQty, discountPercent);
  }, [activeService, effectiveTotalQty, discountPercent]);

  const orderChargeUsd = singlePricing.finalChargeUsd;
  const orderChargeBdt = convertUsdToBdt(orderChargeUsd, exchangeRate);

  const qtyValidationError = useMemo(() => {
    if (!activeService) return null;
    const baseErr = validateOrderQuantity(qtyNumber, activeService.min_qty, activeService.max_qty);
    if (baseErr) return baseErr;
    if (effectiveDripEnabled) {
      const rawRuns = Number(dripRuns);
      const rawInterval = Number(dripInterval);
      if (!Number.isInteger(rawRuns) || rawRuns < 2 || rawRuns > 100) {
        return 'Drip-Feed runs must be a whole number between 2 and 100.';
      }
      if (!Number.isInteger(rawInterval) || rawInterval < 5 || rawInterval > 1440) {
        return 'Drip-Feed interval must be between 5 and 1,440 minutes.';
      }
      if (effectiveTotalQty > activeService.max_qty) {
        return `Total Drip-Feed quantity (${effectiveTotalQty.toLocaleString()}) exceeds service max (${activeService.max_qty.toLocaleString()}).`;
      }
    }
    return null;
  }, [activeService, qtyNumber, effectiveDripEnabled, dripRuns, dripInterval, effectiveTotalQty]);

  const insufficientFunds = orderChargeUsd > balanceUsd;

  // Mass order live parser
  const massSummary = useMemo(
    () => parseMassOrderLines(massText, data?.services ?? [], discountPercent),
    [massText, data?.services, discountPercent]
  );
  const massChargeBdt = convertUsdToBdt(massSummary.totalChargeUsd, exchangeRate);
  const massInsufficientFunds = massSummary.totalChargeUsd > balanceUsd;
  const massOverLimit = massSummary.lines.length > 50;

  const activeOrdersCount = useMemo(
    () => (data?.recentOrders ?? []).filter((o) => o.status === 'Pending' || o.status === 'In Progress').length,
    [data?.recentOrders]
  );

  const handlePlatformChange = (platform: string) => {
    setPlatformFilter(platform);
    setSelectedCategoryId('');
    setSelectedServiceId('');
    setDripFeed(false);
    setOrderNotice(null);
  };

  const handleCategoryChange = (catId: string) => {
    setSelectedCategoryId(catId);
    setSelectedServiceId('');
    setDripFeed(false);
    setOrderNotice(null);
  };

  const handleServiceChange = (svcId: number) => {
    setSelectedServiceId(svcId);
    const nextSvc = (data?.services ?? []).find((s) => s.id === svcId);
    if (nextSvc) {
      const currentQty = Number(quantity) || 0;
      if (currentQty < nextSvc.min_qty || currentQty > nextSvc.max_qty) {
        setQuantity(String(Math.max(nextSvc.min_qty, Math.min(1000, nextSvc.max_qty))));
      }
      if (nextSvc.dripfeed_supported !== 1) {
        setDripFeed(false);
      }
    }
    setOrderNotice(null);
  };

  const handleQuickJumpSelect = (svcId: number) => {
    const found = (data?.services ?? []).find((s) => s.id === svcId);
    if (!found) return;
    setPlatformFilter('All');
    setSelectedCategoryId(found.category_id);
    setSelectedServiceId(found.id);
    setQuantity(String(Math.max(found.min_qty, Math.min(1000, found.max_qty))));
    if (found.dripfeed_supported !== 1) setDripFeed(false);
    setQuickJump('');
    showToast(`Selected Service #${found.id}`, 'info');
  };

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeService) return;
    setOrderNotice(null);

    if (qtyValidationError) {
      setOrderNotice({ type: 'error', text: qtyValidationError });
      return;
    }
    if (!link.trim()) {
      setOrderNotice({ type: 'error', text: 'Enter the target profile URL, post link, or @username.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/panel/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceId: activeService.id,
          link: link.trim(),
          quantity: qtyNumber,
          dripFeed: effectiveDripEnabled,
          dripRuns: effectiveDripEnabled ? runsNumber : undefined,
          dripIntervalMinutes: effectiveDripEnabled ? intervalNumber : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setOrderNotice({ type: 'error', text: json.error || 'Could not place order.' });
        showToast(json.error || 'Could not place order', 'error');
        return;
      }
      const dripNote = effectiveDripEnabled ? ` (${runsNumber} runs × ${intervalNumber}m)` : '';
      const discountNote = json.discountUsd > 0 ? ` · Saved ${formatUsd(json.discountUsd, 4)}` : '';
      setOrderNotice({
        type: 'success',
        text: `Order #${json.orderId} submitted${dripNote} for ${formatUsd(json.chargeUsd, 4)}${discountNote}. Balance: ${formatUsd(json.balanceAfterUsd, 2)}.`,
      });
      showToast(`Order #${json.orderId} launched successfully`, 'success');
      setLink('');
      await refresh();
    } catch {
      setOrderNotice({ type: 'error', text: 'Network error while submitting order.' });
      showToast('Network error while submitting order', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoadSampleMassOrder = () => {
    const svcs = data?.services ?? [];
    const s1 = svcs[0]?.id ?? 101;
    const s2 = svcs[1]?.id ?? 102;
    const s3 = svcs[2]?.id ?? 201;
    setMassText(
      [
        `${s1} | https://instagram.com/dhakacrafts | 1000`,
        `${s2} | https://instagram.com/p/C8boostReel01 | 500`,
        `${s3} | https://tiktok.com/@banglavlog/video/74192831 | 2000`,
      ].join('\n')
    );
    setMassNotice(null);
    showToast('Sample batch loaded', 'info');
  };

  const handleMassOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMassNotice(null);

    if (massSummary.lines.length === 0) {
      setMassNotice({ type: 'error', text: 'Paste at least one order line in service_id | link | quantity format.' });
      return;
    }
    if (massOverLimit) {
      setMassNotice({ type: 'error', text: 'You can submit up to 50 orders per mass batch.' });
      return;
    }
    if (massSummary.errorLines.length > 0) {
      setMassNotice({
        type: 'error',
        text: `Fix ${massSummary.errorLines.length} invalid ${massSummary.errorLines.length === 1 ? 'line' : 'lines'} before submitting.`,
      });
      return;
    }
    if (massInsufficientFunds) {
      setMassNotice({ type: 'error', text: 'Wallet balance is too low for this mass batch. Top up first.' });
      return;
    }

    setMassSubmitting(true);
    try {
      const res = await fetch('/api/panel/orders/mass', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lines: massText }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMassNotice({ type: 'error', text: json.error || 'Could not process mass order.' });
        showToast(json.error || 'Could not process mass order', 'error');
        return;
      }
      const idPreview = Array.isArray(json.orderIds)
        ? json.orderIds.slice(0, 4).map((id: number) => `#${id}`).join(', ')
        : '';
      const moreCount = Array.isArray(json.orderIds) && json.orderIds.length > 4
        ? ` +${json.orderIds.length - 4} more`
        : '';
      setMassNotice({
        type: 'success',
        text: `Submitted ${json.createdCount} orders (${idPreview}${moreCount}) for ${formatUsd(json.totalChargeUsd, 4)}. Balance: ${formatUsd(json.balanceAfterUsd, 2)}.`,
      });
      showToast(`${json.createdCount} mass orders submitted`, 'success');
      setMassText('');
      await refresh();
    } catch {
      setMassNotice({ type: 'error', text: 'Network error while submitting mass order.' });
    } finally {
      setMassSubmitting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-2xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-[480px] bg-white border border-slate-200 rounded-2xl" />
          <div className="lg:col-span-5 h-[480px] bg-white border border-slate-200 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className={`${CARD_SURFACE} p-6 text-center space-y-3`}>
        <p className="text-sm font-medium text-rose-700">{error}</p>
        <button
          type="button"
          onClick={() => void refresh()}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 active:scale-[0.98] transition-all"
        >
          Retry Loading Catalog
        </button>
      </div>
    );
  }

  const isPopularService = activeService ? activeService.id === 101 || activeService.id === 201 : false;

  return (
    <div className="space-y-6 min-w-0">
      {/* Hero Header Card */}
      <ScrollReveal>
        <section className={`${CARD_SURFACE} p-5 sm:p-6`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <MicroBadge tone="instant">
                  <Zap className="w-3 h-3" aria-hidden="true" />
                  <span>Instant Start</span>
                </MicroBadge>
                <MicroBadge tone="verified">
                  <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                  <span>Refill Protected</span>
                </MicroBadge>
                <LivePulseDot label="Automated Fulfillment Live" className="ml-0.5" />
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 font-[family-name:var(--font-display)] text-balance">
                Create New Boost Order
              </h1>
              <p className="text-sm text-slate-600 max-w-2xl">
                Launch single, Drip-Feed, or bulk mass orders with automatic reseller tier discounts and live start-count tracking.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void refresh();
                  showToast('Catalog and wallet synced', 'info');
                }}
                aria-label="Refresh wallet and catalog"
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:scale-[0.98] text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sync</span>
              </button>
              <Link
                href="/services"
                className="min-h-[40px] px-4 py-2 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/80 active:scale-[0.98] text-indigo-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-all"
              >
                <span>Browse Services</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Compact VIP Tier Progress Strip */}
          <div className="mt-5 pt-4 border-t border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 min-w-0">
              <span className="font-semibold text-slate-900 inline-flex items-center gap-1">
                <Crown className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                <span>Tier Pricing:</span>
              </span>
              <span className={tierInfo.tier === 'Member' ? 'font-bold text-indigo-700' : ''}>
                Member (0%)
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className={tierInfo.tier === 'Reseller' ? 'font-bold text-indigo-700' : ''}>
                Reseller $50+ (5% Off)
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className={tierInfo.tier === 'VIP' ? 'font-bold text-indigo-700' : ''}>
                VIP $250+ (10% Off)
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0 w-full md:w-72">
              <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden ring-1 ring-inset ring-slate-200/60">
                <div
                  className="h-full bg-gradient-to-r from-indigo-600 to-violet-600 rounded-full transition-all duration-500"
                  style={{ width: `${tierInfo.progressPercent}%` }}
                />
              </div>
              <span className="text-[11px] font-semibold text-slate-700 font-[family-name:var(--font-mono)] tabular-nums whitespace-nowrap">
                {tierInfo.nextTier
                  ? `${formatUsd(tierInfo.remainingToNextUsd, 2)} to ${tierInfo.nextTier}`
                  : 'Max VIP Unlocked'}
              </span>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* 4-Card Animated Stat Overview Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <ScrollReveal delayMs={0}>
          <div className={`${CARD_INTERACTIVE} p-4 sm:p-5 h-full flex flex-col justify-between`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Wallet Balance</span>
              <MicroBadge tone="live">Live</MicroBadge>
            </div>
            <div className="mt-2.5">
              <div className="text-xl sm:text-2xl font-bold text-slate-950 font-[family-name:var(--font-mono)]">
                <AnimatedCounter value={balanceUsd} format={(v) => formatUsd(v, 2)} />
              </div>
              <div className="text-xs text-slate-500 font-[family-name:var(--font-mono)] tabular-nums mt-0.5">
                {formatBdt(convertUsdToBdt(balanceUsd, exchangeRate))} eq.
              </div>
            </div>
          </div>
        </ScrollReveal>

        <ScrollReveal delayMs={45}>
          <div className={`${CARD_INTERACTIVE} p-4 sm:p-5 h-full flex flex-col justify-between`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Active Orders</span>
              <LivePulseDot tone="indigo" />
            </div>
            <div className="mt-2.5">
              <div className="text-xl sm:text-2xl font-bold text-indigo-700 font-[family-name:var(--font-mono)]">
                <AnimatedCounter value={activeOrdersCount} format={(v) => String(Math.round(v))} />
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Pending or In Progress</div>
            </div>
          </div>
        </ScrollReveal>

        <ScrollReveal delayMs={90}>
          <div className={`${CARD_INTERACTIVE} p-4 sm:p-5 h-full flex flex-col justify-between`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Lifetime Spend</span>
              <MicroBadge tone="neutral">{(data?.recentOrders ?? []).length} orders</MicroBadge>
            </div>
            <div className="mt-2.5">
              <div className="text-xl sm:text-2xl font-bold text-slate-950 font-[family-name:var(--font-mono)]">
                <AnimatedCounter value={totalSpentUsd} format={(v) => formatUsd(v, 2)} />
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Counts toward VIP tier</div>
            </div>
          </div>
        </ScrollReveal>

        <ScrollReveal delayMs={135}>
          <div className={`${CARD_INTERACTIVE} p-4 sm:p-5 h-full flex flex-col justify-between`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Account Tier</span>
              <MicroBadge tone={discountPercent > 0 ? 'verified' : 'neutral'}>
                {discountPercent > 0 ? `-${discountPercent}% Off` : 'Standard'}
              </MicroBadge>
            </div>
            <div className="mt-2.5">
              <div className="text-xl sm:text-2xl font-bold text-indigo-700 font-[family-name:var(--font-display)] flex items-center gap-1.5">
                <Crown className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{tierInfo.tier}</span>
              </div>
              <div className="text-xs font-medium text-emerald-700 mt-0.5">
                {discountPercent > 0
                  ? 'Auto-applied on every order'
                  : 'Spend $50+ for 5% off'}
              </div>
            </div>
          </div>
        </ScrollReveal>
      </div>

      {/* Focused 2-Column New Order Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT (7 cols): SINGLE & MASS ORDER COMPOSER */}
        <ScrollReveal className="lg:col-span-7 min-w-0" delayMs={30}>
          <section className={`${CARD_SURFACE} p-5 sm:p-6`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-200/80">
              <div>
                <h2 className="text-base font-bold text-slate-950 font-[family-name:var(--font-display)]">
                  Order Configuration
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {mode === 'single'
                    ? 'Select a service below. Pricing includes your active tier discount.'
                    : 'Submit up to 50 orders in one paste with live cost verification.'}
                </p>
              </div>

              {/* Single Order | Mass Order Segmented Switch */}
              <div
                className="inline-flex items-center p-1 bg-slate-100 rounded-xl self-start sm:self-center shrink-0"
                role="tablist"
                aria-label="Order entry mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'single'}
                  onClick={() => setMode('single')}
                  className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap ${
                    mode === 'single'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Single Order
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'mass'}
                  onClick={() => setMode('mass')}
                  className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap inline-flex items-center gap-1.5 ${
                    mode === 'mass'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mass Order</span>
                </button>
              </div>
            </div>

            {mode === 'single' ? (
              <>
                {/* Quick Search / Filter Jump */}
                <div className="relative mb-4">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={quickJump}
                    onChange={(e) => setQuickJump(e.target.value)}
                    placeholder="Quick jump by service ID or keyword (e.g. 101, TikTok, Reels)..."
                    aria-label="Quick search services"
                    className="w-full min-h-[42px] pl-10 pr-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-xs text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600 transition-colors"
                  />
                  {quickJump.trim().length > 0 && (
                    <div className="mt-1.5 rounded-2xl border border-slate-200 bg-white shadow-lg overflow-hidden divide-y divide-slate-100">
                      {quickJumpMatches.length === 0 ? (
                        <div className="p-3 text-xs text-slate-500 text-center">
                          No services matched &ldquo;{quickJump}&rdquo;
                        </div>
                      ) : (
                        quickJumpMatches.map((match) => (
                          <button
                            key={match.id}
                            type="button"
                            onClick={() => handleQuickJumpSelect(match.id)}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-indigo-50/70 active:bg-indigo-50 flex items-center justify-between gap-3 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-950 truncate">
                                <span className="font-[family-name:var(--font-mono)] text-indigo-700 mr-1.5">
                                  #<HighlightText text={String(match.id)} query={quickJump} />
                                </span>
                                <HighlightText text={match.name} query={quickJump} />
                              </div>
                              <div className="text-[11px] text-slate-500">
                                <HighlightText text={match.platform || ''} query={quickJump} /> · Min{' '}
                                {match.min_qty.toLocaleString()}
                              </div>
                            </div>
                            <span className="text-xs font-bold text-slate-950 font-[family-name:var(--font-mono)] tabular-nums shrink-0">
                              {formatUsd(match.rate_per_1000, 2)}/1K
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {/* Platform Quick-Filter Buttons */}
                <div className="flex flex-wrap items-center gap-1.5 mb-5" role="tablist" aria-label="Filter by social platform">
                  {PLATFORM_TABS.map((platform) => {
                    const active = platformFilter === platform;
                    return (
                      <button
                        key={platform}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => handlePlatformChange(platform)}
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap ${
                          active
                            ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 hover:text-slate-950'
                        }`}
                      >
                        {platform}
                      </button>
                    );
                  })}
                </div>

                <form onSubmit={handleOrderSubmit} className="space-y-4">
                  {/* Category Dropdown */}
                  <div>
                    <label htmlFor="order-category" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Category
                    </label>
                    <select
                      id="order-category"
                      value={effectiveCategoryId}
                      onChange={(e) => handleCategoryChange(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
                    >
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Service Selector */}
                  <div>
                    <label htmlFor="order-service" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Service
                    </label>
                    <select
                      id="order-service"
                      value={activeService?.id ?? ''}
                      onChange={(e) => handleServiceChange(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
                    >
                      {categoryServices.map((svc) => (
                        <option key={svc.id} value={svc.id}>
                          #{svc.id} — {svc.name} (${svc.rate_per_1000.toFixed(2)} / 1K)
                          {svc.dripfeed_supported === 1 ? ' · Drip-Feed' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Target Link */}
                  <div>
                    <label htmlFor="order-link" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Target Link or Username
                    </label>
                    <input
                      id="order-link"
                      type="text"
                      required
                      value={link}
                      onChange={(e) => setLink(e.target.value)}
                      placeholder="https://instagram.com/yourhandle or @yourhandle"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
                    />
                  </div>

                  {/* Quantity + Presets */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label htmlFor="order-quantity" className="text-xs font-semibold text-slate-700">
                        {effectiveDripEnabled ? 'Quantity per Run' : 'Quantity'}
                      </label>
                      {activeService && (
                        <span className="text-xs text-slate-500 font-[family-name:var(--font-mono)] tabular-nums">
                          Min {activeService.min_qty.toLocaleString()} · Max {activeService.max_qty.toLocaleString()}
                        </span>
                      )}
                    </div>
                    <input
                      id="order-quantity"
                      type="number"
                      required
                      min={activeService?.min_qty ?? 10}
                      max={activeService?.max_qty ?? 1000000}
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-950 font-[family-name:var(--font-mono)] tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
                    />
                    <div className="grid grid-cols-4 gap-1.5 mt-2">
                      {QTY_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setQuantity(String(preset))}
                          className={`min-h-[36px] text-xs font-semibold rounded-xl border transition-all active:scale-[0.98] font-[family-name:var(--font-mono)] tabular-nums ${
                            qtyNumber === preset
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          {preset.toLocaleString()}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Drip-Feed Toggle & Runs × Interval */}
                  {dripSupported && (
                    <div className="p-4 rounded-2xl border border-slate-200/90 bg-slate-50/75 space-y-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-indigo-100/80 text-indigo-700 flex items-center justify-center shrink-0">
                            <Repeat className="w-4 h-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900">Drip-Feed Delivery</div>
                            <div className="text-[11px] text-slate-500">
                              Gradually deliver across timed runs for organic growth.
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={dripFeed}
                          aria-label="Enable Drip-Feed delivery"
                          onClick={() => setDripFeed((prev) => !prev)}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                            dripFeed ? 'bg-indigo-600' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                              dripFeed ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>

                      {dripFeed && (
                        <div className="pt-3 border-t border-slate-200 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label htmlFor="drip-runs" className="block text-xs font-semibold text-slate-700 mb-1">
                                Runs (2 – 100)
                              </label>
                              <input
                                id="drip-runs"
                                type="number"
                                min={2}
                                max={100}
                                value={dripRuns}
                                onChange={(e) => setDripRuns(e.target.value)}
                                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-950 font-[family-name:var(--font-mono)] tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600"
                              />
                            </div>
                            <div>
                              <label htmlFor="drip-interval" className="block text-xs font-semibold text-slate-700 mb-1">
                                Interval (Minutes)
                              </label>
                              <input
                                id="drip-interval"
                                type="number"
                                min={5}
                                max={1440}
                                value={dripInterval}
                                onChange={(e) => setDripInterval(e.target.value)}
                                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-950 font-[family-name:var(--font-mono)] tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600"
                              />
                            </div>
                          </div>
                          <div className="text-xs text-indigo-800 font-semibold font-[family-name:var(--font-mono)] tabular-nums">
                            Total Quantity: {effectiveTotalQty.toLocaleString()} ({qtyNumber.toLocaleString()} × {runsNumber} runs every {intervalNumber}m)
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {qtyValidationError && (
                    <p className="text-xs text-rose-700 font-medium">{qtyValidationError}</p>
                  )}

                  {/* Live Charge Summary Row */}
                  <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>Total Charge</span>
                        {discountPercent > 0 && singlePricing.discountUsd > 0 && (
                          <MicroBadge tone="verified">
                            {tierInfo.tier} -{discountPercent}% ({formatUsd(singlePricing.discountUsd, 4)} saved)
                          </MicroBadge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-2xl font-bold text-slate-950 font-[family-name:var(--font-mono)] tabular-nums">
                          {formatUsd(orderChargeUsd, 4)}
                        </span>
                        {discountPercent > 0 && singlePricing.discountUsd > 0 && (
                          <span className="text-xs text-slate-400 line-through font-[family-name:var(--font-mono)] tabular-nums">
                            {formatUsd(singlePricing.baseChargeUsd, 4)}
                          </span>
                        )}
                        <span className="text-xs text-slate-500 font-[family-name:var(--font-mono)] tabular-nums">
                          ({formatBdt(orderChargeBdt)})
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500">After Order</div>
                      <div
                        className={`text-sm font-bold font-[family-name:var(--font-mono)] tabular-nums mt-0.5 ${
                          insufficientFunds ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {insufficientFunds
                          ? 'Low Balance'
                          : formatUsd(Math.max(0, balanceUsd - orderChargeUsd), 2)}
                      </div>
                    </div>
                  </div>

                  {orderNotice && (
                    <div
                      role="status"
                      className={`p-3.5 rounded-xl text-xs font-medium border ${
                        orderNotice.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {orderNotice.text}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    <button
                      type="submit"
                      disabled={submitting || Boolean(qtyValidationError) || insufficientFunds}
                      className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] disabled:opacity-50 text-white text-sm font-semibold shadow-sm shadow-indigo-600/20 transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                    >
                      {submitting
                        ? 'Placing Order...'
                        : `Place Order · ${formatUsd(orderChargeUsd, 2)}`}
                    </button>
                    {insufficientFunds && (
                      <Link
                        href="/add-funds"
                        className="min-h-[48px] px-4 py-3 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 active:scale-[0.98] text-indigo-800 text-sm font-semibold whitespace-nowrap flex items-center justify-center transition-all"
                      >
                        Add Funds
                      </Link>
                    )}
                  </div>
                </form>
              </>
            ) : (
              /* MASS ORDER TAB */
              <form onSubmit={handleMassOrderSubmit} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="mass-order-input" className="text-xs font-semibold text-slate-700">
                    One Order Per Line (<span className="font-[family-name:var(--font-mono)]">service_id | link | quantity</span>)
                  </label>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleLoadSampleMassOrder}
                      className="text-xs font-semibold text-indigo-700 hover:text-indigo-800 hover:underline active:scale-[0.98] inline-flex items-center gap-1 transition-all"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Load Sample Batch</span>
                    </button>
                    {massText.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setMassText('');
                          setMassNotice(null);
                        }}
                        className="text-xs font-medium text-slate-500 hover:text-slate-800"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  id="mass-order-input"
                  value={massText}
                  onChange={(e) => {
                    setMassText(e.target.value);
                    setMassNotice(null);
                  }}
                  rows={7}
                  placeholder={`101 | https://instagram.com/yourbrand | 1000\n102 | https://instagram.com/p/C8reelPost | 500\n201 | https://tiktok.com/@creator/video/123 | 2500`}
                  className="w-full min-h-[180px] p-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-950 font-[family-name:var(--font-mono)] leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
                />

                {/* Live Parsed Batch Preview */}
                {massSummary.lines.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{massSummary.validLines.length} valid</span>
                        </span>
                        {massSummary.errorLines.length > 0 && (
                          <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                            <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{massSummary.errorLines.length} invalid</span>
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500 font-[family-name:var(--font-mono)] tabular-nums">
                        {massSummary.lines.length} / 50 lines
                      </span>
                    </div>

                    {massSummary.errorLines.length > 0 && (
                      <div className="space-y-1 pt-2 border-t border-slate-200">
                        {massSummary.errorLines.slice(0, 5).map((errLine) => (
                          <div key={errLine.lineNumber} className="text-xs text-rose-700">
                            <span className="font-semibold font-[family-name:var(--font-mono)]">
                              Line {errLine.lineNumber}:
                            </span>{' '}
                            {errLine.error}
                          </div>
                        ))}
                      </div>
                    )}

                    {massSummary.validLines.length > 0 && (
                      <div className="divide-y divide-slate-200/80 pt-1 border-t border-slate-200">
                        {massSummary.validLines.slice(0, 5).map((item) => (
                          <div
                            key={item.lineNumber}
                            className="py-1.5 flex items-center justify-between gap-3 text-xs min-w-0"
                          >
                            <div className="min-w-0 truncate text-slate-700">
                              <span className="font-semibold text-slate-950 font-[family-name:var(--font-mono)]">
                                #{item.serviceId}
                              </span>{' '}
                              <span className="truncate">{item.serviceName}</span>
                            </div>
                            <div className="shrink-0 font-[family-name:var(--font-mono)] tabular-nums text-slate-800 whitespace-nowrap">
                              {item.quantity?.toLocaleString()} ·{' '}
                              <strong className="text-slate-950">{formatUsd(item.chargeUsd, 4)}</strong>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Live Mass Order Total */}
                <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>Batch Total ({massSummary.validLines.length} orders)</span>
                      {discountPercent > 0 && massSummary.totalDiscountUsd > 0 && (
                        <MicroBadge tone="verified">
                          {tierInfo.tier} -{discountPercent}%
                        </MicroBadge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-2xl font-bold text-slate-950 font-[family-name:var(--font-mono)] tabular-nums">
                        {formatUsd(massSummary.totalChargeUsd, 4)}
                      </span>
                      {discountPercent > 0 && massSummary.totalDiscountUsd > 0 && (
                        <span className="text-xs text-slate-400 line-through font-[family-name:var(--font-mono)] tabular-nums">
                          {formatUsd(massSummary.totalBaseUsd, 4)}
                        </span>
                      )}
                      <span className="text-xs text-slate-500 font-[family-name:var(--font-mono)] tabular-nums">
                        ({formatBdt(massChargeBdt)})
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-500">After Batch</div>
                    <div
                      className={`text-sm font-bold font-[family-name:var(--font-mono)] tabular-nums mt-0.5 ${
                        massInsufficientFunds ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {massInsufficientFunds
                        ? 'Low Balance'
                        : formatUsd(Math.max(0, balanceUsd - massSummary.totalChargeUsd), 2)}
                    </div>
                  </div>
                </div>

                {massNotice && (
                  <div
                    role="status"
                    className={`p-3.5 rounded-xl text-xs font-medium border ${
                      massNotice.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {massNotice.text}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={
                      massSubmitting ||
                      massSummary.validLines.length === 0 ||
                      massSummary.errorLines.length > 0 ||
                      massOverLimit ||
                      massInsufficientFunds
                    }
                    className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] disabled:opacity-50 text-white text-sm font-semibold shadow-sm shadow-indigo-600/20 transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                  >
                    {massSubmitting
                      ? 'Submitting Batch...'
                      : `Submit ${massSummary.validLines.length} ${massSummary.validLines.length === 1 ? 'Order' : 'Orders'} · ${formatUsd(massSummary.totalChargeUsd, 2)}`}
                  </button>
                  {massInsufficientFunds && (
                    <Link
                      href="/add-funds"
                      className="min-h-[48px] px-4 py-3 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 active:scale-[0.98] text-indigo-800 text-sm font-semibold whitespace-nowrap flex items-center justify-center transition-all"
                    >
                      Add Funds
                    </Link>
                  )}
                </div>
              </form>
            )}
          </section>
        </ScrollReveal>

        {/* RIGHT (5 cols): SELECTED SERVICE SPECS + RECENT ORDERS */}
        <aside className="lg:col-span-5 min-w-0 space-y-6">
          {/* Selected Service Details */}
          {activeService && (
            <ScrollReveal delayMs={70}>
              <section className={`${CARD_SURFACE} p-5 sm:p-6 space-y-4`}>
                <div className="pb-3.5 border-b border-slate-200/80 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 font-[family-name:var(--font-mono)]">
                      <span>Service #{activeService.id}</span>
                      <CopyButton
                        value={String(activeService.id)}
                        label={`Copied Service ID #${activeService.id}`}
                        compact
                      />
                      <span className="text-slate-300">·</span>
                      <span className="font-sans">{activeService.platform}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isPopularService && (
                        <MicroBadge tone="popular">
                          <Flame className="w-3 h-3" aria-hidden="true" />
                          <span>Popular</span>
                        </MicroBadge>
                      )}
                      {activeService.refill_supported === 1 && (
                        <MicroBadge tone="verified">Verified Refill</MicroBadge>
                      )}
                      {activeService.dripfeed_supported === 1 && (
                        <MicroBadge tone="instant">Drip-Feed</MicroBadge>
                      )}
                    </div>
                  </div>
                  <h2 className="text-sm font-bold text-slate-950 leading-snug">
                    {activeService.name}
                  </h2>
                </div>

                <dl className="grid grid-cols-2 gap-4 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/70">
                    <dt className="text-slate-500">Rate per 1,000</dt>
                    <dd className="mt-1 space-y-0.5">
                      <div className="text-base font-bold text-slate-950 font-[family-name:var(--font-mono)] tabular-nums">
                        {discountPercent > 0
                          ? formatUsd(
                              calculateDiscountedOrderCharge(activeService.rate_per_1000, 1000, discountPercent)
                                .finalChargeUsd,
                              2
                            )
                          : formatUsd(activeService.rate_per_1000, 2)}
                      </div>
                      {discountPercent > 0 && (
                        <div className="text-[11px] text-emerald-700 font-[family-name:var(--font-mono)] tabular-nums">
                          Std {formatUsd(activeService.rate_per_1000, 2)} · -{discountPercent}%
                        </div>
                      )}
                    </dd>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/70">
                    <dt className="text-slate-500">Average Start</dt>
                    <dd className="text-sm font-bold text-slate-950 mt-1">
                      {activeService.avg_time}
                    </dd>
                    <div className="text-[11px] text-indigo-700 font-medium mt-0.5">Instant queue</div>
                  </div>
                  <div>
                    <dt className="text-slate-500">Quantity Range</dt>
                    <dd className="text-xs font-semibold text-slate-900 font-[family-name:var(--font-mono)] tabular-nums mt-0.5">
                      {activeService.min_qty.toLocaleString()} – {activeService.max_qty.toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Capabilities</dt>
                    <dd className="text-xs font-semibold text-indigo-700 mt-0.5">
                      {activeService.refill_supported ? 'Refill Supported' : 'Standard'}
                      {activeService.cancel_supported ? ' · Cancelable' : ''}
                    </dd>
                  </div>
                </dl>

                <div className="pt-3 border-t border-slate-100">
                  <div className="text-xs font-semibold text-slate-700 mb-1">Service Notes</div>
                  <p className="text-xs leading-relaxed text-slate-600">{activeService.description}</p>
                </div>
              </section>
            </ScrollReveal>
          )}

          {/* Compact Recent Orders List */}
          <ScrollReveal delayMs={110}>
            <section className={`${CARD_SURFACE} p-5 sm:p-6 space-y-3`}>
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-950 font-[family-name:var(--font-display)]">
                    Recent Orders
                  </h2>
                  <LivePulseDot />
                </div>
                <Link href="/orders" className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap">
                  View all
                </Link>
              </div>
              {(data?.recentOrders ?? []).length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No orders yet. Submit your first boost order to track progress here.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {(data?.recentOrders ?? []).slice(0, 4).map((ord) => (
                    <div key={ord.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-950 font-[family-name:var(--font-mono)] tabular-nums">
                          <span>#{ord.id}</span>
                          <CopyButton
                            value={String(ord.id)}
                            label={`Copied Order ID #${ord.id}`}
                            compact
                          />
                          {ord.is_drip_feed === 1 && (
                            <span className="text-[11px] font-semibold text-indigo-700">
                              · Drip {ord.drip_runs}×
                            </span>
                          )}
                        </span>
                        <OrderStatusText status={ord.status} />
                      </div>
                      <div className="text-xs font-medium text-slate-700 truncate">{ord.service_name}</div>
                      <div className="flex items-center justify-between text-xs text-slate-500 font-[family-name:var(--font-mono)] tabular-nums">
                        <span>
                          Qty {ord.quantity.toLocaleString()} · Rem {ord.remains.toLocaleString()}
                        </span>
                        <span className="text-slate-950 font-bold">{formatUsd(ord.charge_usd, 2)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </ScrollReveal>
        </aside>
      </div>
    </div>
  );
}
