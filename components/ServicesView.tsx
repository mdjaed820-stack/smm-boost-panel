'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Flame, Repeat, Search, ShieldCheck, Zap } from 'lucide-react';
import {
  calculateDiscountedOrderCharge,
  convertUsdToBdt,
  formatBdt,
  formatUsd,
} from '@/lib/smm-math';
import { usePanel } from '@/components/PanelProvider';
import {
  CARD_INTERACTIVE,
  CARD_SURFACE,
  CopyButton,
  EmptyStateCard,
  HighlightText,
  LivePulseDot,
  MicroBadge,
  ScrollReveal,
} from '@/components/MotionPrimitives';

const PLATFORM_FILTERS = ['All', 'Instagram', 'TikTok', 'YouTube', 'Facebook', 'Telegram'];

export function ServicesView() {
  const { data, loading, error, refresh } = usePanel();
  const [platform, setPlatform] = useState('All');
  const [query, setQuery] = useState('');

  const exchangeRate = data?.walletConfig.usdToBdtRate ?? 120;
  const discountPercent = data?.tierInfo?.discountPercent ?? 0;
  const tierName = data?.tierInfo?.tier ?? 'Member';

  const filteredServices = useMemo(() => {
    const services = data?.services ?? [];
    const q = query.trim().toLowerCase();
    return services.filter((svc) => {
      if (platform !== 'All' && svc.platform !== platform) return false;
      if (!q) return true;
      return (
        String(svc.id).includes(q) ||
        svc.name.toLowerCase().includes(q) ||
        (svc.category_name || '').toLowerCase().includes(q) ||
        svc.description.toLowerCase().includes(q)
      );
    });
  }, [data?.services, platform, query]);

  return (
    <div className="space-y-6 min-w-0">
      {/* Header + Quick Search & Filters */}
      <ScrollReveal>
        <section className={`${CARD_SURFACE} p-5 sm:p-6 space-y-5`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <LivePulseDot label={`${(data?.services ?? []).length} Active Services`} />
                {discountPercent > 0 && (
                  <MicroBadge tone="verified">
                    {tierName} -{discountPercent}% Applied
                  </MicroBadge>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 font-[family-name:var(--font-display)]">
                Services Catalog
              </h1>
              <p className="text-sm text-slate-600">
                Compare live rates per 1,000, Drip-Feed availability, and refill guarantees across every platform.
              </p>
            </div>
            <Link
              href="/"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white text-xs font-semibold flex items-center justify-center whitespace-nowrap shrink-0 shadow-sm shadow-indigo-600/20 transition-all"
            >
              New Order
            </Link>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-4 border-t border-slate-200/80">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter services by platform">
              {PLATFORM_FILTERS.map((p) => {
                const active = platform === p;
                return (
                  <button
                    key={p}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPlatform(p)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap ${
                      active
                        ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 hover:text-slate-950'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-80 shrink-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Quick search ID, service, or keyword..."
                aria-label="Search services"
                className="w-full min-h-[40px] pl-10 pr-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
              />
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Catalog Card Grid (Staggered Bidirectional ScrollReveal + Crisp Micro-Badges) */}
      {loading && !data ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 bg-white border border-slate-200 rounded-2xl" />
          ))}
        </div>
      ) : error && !data ? (
        <section className={`${CARD_SURFACE} p-8 text-center space-y-3`}>
          <p className="text-sm text-rose-700">{error}</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold active:scale-[0.98] transition-all"
          >
            Retry
          </button>
        </section>
      ) : filteredServices.length === 0 ? (
        <section className={CARD_SURFACE}>
          <EmptyStateCard
            title="No services match your search"
            description="Try clearing the search query or switching back to all social platforms."
            actionLabel="Reset Search & Filters"
            onAction={() => {
              setPlatform('All');
              setQuery('');
            }}
          />
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredServices.map((svc, idx) => {
            const effectiveRate =
              discountPercent > 0
                ? calculateDiscountedOrderCharge(svc.rate_per_1000, 1000, discountPercent).finalChargeUsd
                : svc.rate_per_1000;
            const isPopular = svc.id === 101 || svc.id === 201 || svc.id === 301;
            const isInstant = svc.avg_time.toLowerCase().includes('min');

            return (
              <ScrollReveal key={svc.id} delayMs={(idx % 4) * 35}>
                <article className={`${CARD_INTERACTIVE} p-5 h-full flex flex-col justify-between gap-4`}>
                  <div className="space-y-3 min-w-0">
                    {/* Top Row: ID + Copy + Micro-Badges */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1 text-xs font-bold text-slate-900 font-[family-name:var(--font-mono)] tabular-nums">
                        <span>
                          #<HighlightText text={String(svc.id)} query={query} />
                        </span>
                        <CopyButton
                          value={String(svc.id)}
                          label={`Copied Service ID #${svc.id}`}
                          compact
                        />
                        <span className="text-slate-300 font-sans">·</span>
                        <span className="font-sans font-semibold text-slate-600">{svc.platform}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {isPopular && (
                          <MicroBadge tone="popular">
                            <Flame className="w-3 h-3" aria-hidden="true" />
                            <span>Popular</span>
                          </MicroBadge>
                        )}
                        {isInstant && (
                          <MicroBadge tone="instant">
                            <Zap className="w-3 h-3" aria-hidden="true" />
                            <span>Instant</span>
                          </MicroBadge>
                        )}
                        {svc.refill_supported === 1 && (
                          <MicroBadge tone="verified">
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                            <span>Verified</span>
                          </MicroBadge>
                        )}
                        {svc.dripfeed_supported === 1 && (
                          <MicroBadge tone="neutral">
                            <Repeat className="w-3 h-3" aria-hidden="true" />
                            <span>Drip-Feed</span>
                          </MicroBadge>
                        )}
                      </div>
                    </div>

                    {/* Title & Short Scannable Subtitle */}
                    <div className="space-y-1">
                      <h2 className="text-sm sm:text-base font-bold text-slate-950 font-[family-name:var(--font-display)] leading-snug">
                        <HighlightText text={svc.name} query={query} />
                      </h2>
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                        <HighlightText text={svc.description} query={query} />
                      </p>
                    </div>

                    {/* Metadata Row */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 font-[family-name:var(--font-mono)] tabular-nums">
                      <span>
                        Min {svc.min_qty.toLocaleString()} – Max {svc.max_qty.toLocaleString()}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-sans">Avg {svc.avg_time}</span>
                    </div>
                  </div>

                  {/* Aligned Bottom Price + Action Footer */}
                  <div className="pt-3.5 border-t border-slate-100 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-lg font-bold text-slate-950 font-[family-name:var(--font-mono)] tabular-nums">
                          {formatUsd(effectiveRate, 2)}
                        </span>
                        <span className="text-xs text-slate-500 font-medium">/ 1K</span>
                        {discountPercent > 0 && (
                          <span className="text-xs text-slate-400 line-through font-[family-name:var(--font-mono)] tabular-nums">
                            {formatUsd(svc.rate_per_1000, 2)}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 font-[family-name:var(--font-mono)] tabular-nums">
                        {formatBdt(convertUsdToBdt(effectiveRate, exchangeRate))} eq.
                      </div>
                    </div>

                    <Link
                      href={`/?service=${svc.id}`}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm shadow-indigo-600/15 transition-all"
                    >
                      <span>Order Now</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              </ScrollReveal>
            );
          })}
        </div>
      )}
    </div>
  );
}
