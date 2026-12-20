'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Ban, ExternalLink, RefreshCw, Repeat, RotateCcw, Search } from 'lucide-react';
import { formatUsd } from '@/lib/smm-math';
import { usePanel } from '@/components/PanelProvider';
import { useToast } from '@/components/ToastProvider';
import { OrderStatusText } from '@/components/StatusText';
import {
  CARD_INTERACTIVE,
  CARD_SURFACE,
  CopyButton,
  EmptyStateCard,
  HighlightText,
  INPUT_DARK,
  LivePulseDot,
  MicroBadge,
  ScrollReveal,
} from '@/components/MotionPrimitives';
import type { OrderRow, OrderStatus } from '@/worker/types';

const STATUS_FILTERS: Array<'All' | OrderStatus> = [
  'All',
  'Pending',
  'In Progress',
  'Completed',
  'Partial',
  'Canceled',
];

function computeDeliveredPercent(order: OrderRow): number {
  if (order.status === 'Completed') return 100;
  if (order.status === 'Canceled') return 0;
  if (order.quantity <= 0) return 0;
  const delivered = Math.max(0, order.quantity - order.remains);
  return Math.min(100, Math.round((delivered / order.quantity) * 100));
}

function isSafeDisplayHref(link: string): boolean {
  return link.startsWith('https://') || link.startsWith('http://');
}

function isRefillEligible(order: OrderRow): boolean {
  return (
    (order.status === 'Completed' || order.status === 'Partial') &&
    order.refill_supported !== 0 &&
    order.refill_status === 'None'
  );
}

function isCancelEligible(order: OrderRow): boolean {
  const cancelStatus = order.cancel_status ?? 'None';
  if (cancelStatus !== 'None') return false;
  if (order.status === 'Pending') return true;
  if (order.status === 'In Progress' && order.cancel_supported === 1) return true;
  return false;
}

export function OrdersView() {
  const { refresh: refreshPanel } = usePanel();
  const { showToast } = useToast();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [query, setQuery] = useState('');
  const [busyAction, setBusyAction] = useState<{ id: number; type: 'refill' | 'cancel' } | null>(null);
  const [notice, setNotice] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/panel/orders', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not fetch orders.');
      setOrders(json.orders ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { All: orders.length };
    for (const s of STATUS_FILTERS) {
      if (s !== 'All') map[s] = orders.filter((o) => o.status === s).length;
    }
    return map;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'All' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(o.id).includes(q) ||
        (o.service_name || '').toLowerCase().includes(q) ||
        o.link.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, query]);

  const handleRequestRefill = async (orderId: number) => {
    setBusyAction({ id: orderId, type: 'refill' });
    setNotice(null);
    try {
      const res = await fetch(`/api/panel/orders/${orderId}/refill`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ type: 'error', text: json.error || 'Could not request refill.' });
        showToast(json.error || 'Could not request refill', 'error');
        return;
      }
      setNotice({
        type: 'info',
        text: `Refill requested for Order #${orderId}. Our refill queue has been notified.`,
      });
      showToast(`Refill requested for Order #${orderId}`, 'success');
      await Promise.all([loadOrders(), refreshPanel()]);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRequestCancel = async (orderId: number) => {
    setBusyAction({ id: orderId, type: 'cancel' });
    setNotice(null);
    try {
      const res = await fetch(`/api/panel/orders/${orderId}/cancel`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ type: 'error', text: json.error || 'Could not request cancellation.' });
        showToast(json.error || 'Could not request cancellation', 'error');
        return;
      }
      setNotice({
        type: 'info',
        text: `Cancellation requested for Order #${orderId}. Refund will be credited automatically once approved.`,
      });
      showToast(`Cancel request submitted for Order #${orderId}`, 'info');
      await Promise.all([loadOrders(), refreshPanel()]);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Header + Search */}
      <ScrollReveal>
        <section className={`${CARD_SURFACE} p-5 sm:p-6 space-y-5`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <LivePulseDot label="Live Tracking Active" />
                <MicroBadge tone="neutral">{orders.length} total</MicroBadge>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-white font-[family-name:var(--font-display)]">
                Orders History
              </h1>
              <p className="text-sm text-zinc-400">
                Track live start counts, remaining delivery, Drip-Feed schedules, and submit 1-click refill or cancel requests.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void loadOrders();
                  showToast('Orders refreshed', 'info');
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] hover:border-white/20 active:scale-[0.98] text-xs font-semibold text-zinc-200 flex items-center gap-1.5 whitespace-nowrap transition-all"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Refresh</span>
              </button>
              <Link
                href="/"
                className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white text-xs font-semibold flex items-center whitespace-nowrap shadow-lg shadow-indigo-600/25 transition-all"
              >
                New Order
              </Link>
            </div>
          </div>

          {/* Status Filter Tabs + Search Input */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-4 border-t border-white/10 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter orders by status">
              {STATUS_FILTERS.map((status) => {
                const active = statusFilter === status;
                return (
                  <button
                    key={status}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatusFilter(status)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap flex items-center gap-1.5 border ${
                      active
                        ? 'bg-indigo-600 border-indigo-500 text-white shadow-md shadow-indigo-600/25'
                        : 'bg-white/[0.03] border-white/10 text-zinc-300 hover:bg-white/[0.07] hover:text-white'
                    }`}
                  >
                    <span>{status}</span>
                    <span
                      className={`font-[family-name:var(--font-mono)] tabular-nums text-[11px] ${
                        active ? 'text-indigo-200' : 'text-zinc-500'
                      }`}
                    >
                      {counts[status] ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72 shrink-0">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search order ID, service, or link..."
                aria-label="Search orders"
                className={`${INPUT_DARK} min-h-[40px] pl-10 pr-3.5 text-xs`}
              />
            </div>
          </div>

          {notice && (
            <div
              role="status"
              className={`p-3.5 rounded-xl border text-xs font-medium ${
                notice.type === 'error'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                  : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-200'
              }`}
            >
              {notice.text}
            </div>
          )}
        </section>
      </ScrollReveal>

      {/* Orders Table / Mobile Cards */}
      {loading && orders.length === 0 ? (
        <section className={`${CARD_SURFACE} p-6 space-y-3`}>
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 bg-white/[0.04] border border-white/5 rounded-xl animate-pulse" />
          ))}
        </section>
      ) : error ? (
        <section className={`${CARD_SURFACE} p-8 text-center space-y-3`}>
          <p className="text-sm text-rose-300">{error}</p>
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold active:scale-[0.98] transition-all"
          >
            Retry
          </button>
        </section>
      ) : filteredOrders.length === 0 ? (
        <section className={CARD_SURFACE}>
          <EmptyStateCard
            title="No orders match this filter"
            description="Try switching status tabs, clearing your search query, or launching a new boost order."
            actionLabel="Reset Filters"
            onAction={() => {
              setStatusFilter('All');
              setQuery('');
            }}
          />
        </section>
      ) : (
        <>
          {/* Desktop Table inside glassmorphic obsidian card */}
          <ScrollReveal delayMs={40}>
            <section className={`hidden md:block ${CARD_SURFACE} overflow-hidden`}>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/10 bg-white/[0.02] text-xs font-semibold text-zinc-400">
                      <th className="py-3.5 px-4">ID</th>
                      <th className="py-3.5 px-4">Service & Target</th>
                      <th className="py-3.5 px-4 text-right">Start</th>
                      <th className="py-3.5 px-4 text-right">Qty</th>
                      <th className="py-3.5 px-4 text-right">Remains</th>
                      <th className="py-3.5 px-4 text-right">Charge</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-sm">
                    {filteredOrders.map((order) => {
                      const pct = computeDeliveredPercent(order);
                      const canRefill = isRefillEligible(order);
                      const canCancel = isCancelEligible(order);
                      const cancelStatus = order.cancel_status ?? 'None';
                      const isRefillBusy = busyAction?.id === order.id && busyAction.type === 'refill';
                      const isCancelBusy = busyAction?.id === order.id && busyAction.type === 'cancel';

                      return (
                        <tr key={order.id} className="hover:bg-white/[0.03] transition-colors">
                          <td className="py-4 px-4 align-top font-[family-name:var(--font-mono)] tabular-nums text-xs font-bold text-zinc-100 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <span>
                                #<HighlightText text={String(order.id)} query={query} />
                              </span>
                              <CopyButton
                                value={String(order.id)}
                                label={`Copied Order ID #${order.id}`}
                                compact
                              />
                            </div>
                            <div className="text-[11px] font-normal text-zinc-500 mt-0.5">
                              {new Date(order.created_at).toLocaleDateString()}
                            </div>
                          </td>
                          <td className="py-4 px-4 align-top max-w-sm">
                            <div className="text-xs font-bold text-white leading-snug">
                              <HighlightText text={order.service_name || ''} query={query} />
                            </div>
                            <div className="flex items-center gap-1 mt-1 text-xs text-zinc-400 min-w-0">
                              {isSafeDisplayHref(order.link) ? (
                                <a
                                  href={order.link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="hover:text-indigo-300 truncate inline-flex items-center gap-1 transition-colors"
                                >
                                  <span className="truncate">
                                    <HighlightText text={order.link} query={query} />
                                  </span>
                                  <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                </a>
                              ) : (
                                <span className="truncate">
                                  <HighlightText text={order.link} query={query} />
                                </span>
                              )}
                              <CopyButton
                                value={order.link}
                                label="Target link copied"
                                compact
                              />
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                              <div className="w-24 h-1.5 bg-white/10 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-gradient-to-r from-indigo-500 to-violet-400 rounded-full transition-all duration-300"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="text-[11px] text-zinc-400 font-[family-name:var(--font-mono)] tabular-nums">
                                {pct}%
                              </span>
                              {order.is_drip_feed === 1 && (
                                <MicroBadge tone="instant">
                                  <Repeat className="w-3 h-3" aria-hidden="true" />
                                  <span>
                                    Drip {order.drip_runs}× / {order.drip_interval_minutes}m
                                  </span>
                                </MicroBadge>
                              )}
                              {order.refill_status !== 'None' && (
                                <MicroBadge tone="popular">Refill {order.refill_status}</MicroBadge>
                              )}
                              {cancelStatus !== 'None' && (
                                <MicroBadge tone="danger">Cancel {cancelStatus}</MicroBadge>
                              )}
                            </div>
                          </td>
                          <td className="py-4 px-4 align-top text-right font-[family-name:var(--font-mono)] tabular-nums text-xs text-zinc-300">
                            {order.start_count.toLocaleString()}
                          </td>
                          <td className="py-4 px-4 align-top text-right font-[family-name:var(--font-mono)] tabular-nums text-xs font-semibold text-white">
                            {order.quantity.toLocaleString()}
                          </td>
                          <td className="py-4 px-4 align-top text-right font-[family-name:var(--font-mono)] tabular-nums text-xs text-zinc-300">
                            {order.remains.toLocaleString()}
                          </td>
                          <td className="py-4 px-4 align-top text-right font-[family-name:var(--font-mono)] tabular-nums text-xs font-bold text-white whitespace-nowrap">
                            {formatUsd(order.charge_usd, 4)}
                            {order.refunded_usd > 0 && (
                              <div className="text-[11px] font-medium text-emerald-400 mt-0.5">
                                Refunded {formatUsd(order.refunded_usd, 2)}
                              </div>
                            )}
                          </td>
                          <td className="py-4 px-4 align-top">
                            <OrderStatusText status={order.status} />
                          </td>
                          <td className="py-4 px-4 align-top text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {canRefill && (
                                <button
                                  type="button"
                                  disabled={isRefillBusy}
                                  onClick={() => void handleRequestRefill(order.id)}
                                  className="min-h-[34px] px-2.5 py-1 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-indigo-500/15 hover:border-indigo-500/40 hover:text-indigo-200 active:scale-[0.98] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1 whitespace-nowrap transition-all"
                                >
                                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                  <span>{isRefillBusy ? 'Sending...' : 'Refill'}</span>
                                </button>
                              )}
                              {canCancel && (
                                <button
                                  type="button"
                                  disabled={isCancelBusy}
                                  onClick={() => void handleRequestCancel(order.id)}
                                  className="min-h-[34px] px-2.5 py-1 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 active:scale-[0.98] text-xs font-semibold text-rose-300 inline-flex items-center gap-1 whitespace-nowrap transition-all"
                                >
                                  <Ban className="w-3 h-3" aria-hidden="true" />
                                  <span>{isCancelBusy ? 'Sending...' : 'Request Cancel'}</span>
                                </button>
                              )}
                              {!canRefill && !canCancel && (
                                <span className="text-xs text-zinc-600">—</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </ScrollReveal>

          {/* Mobile Stacked Order Cards */}
          <div className="md:hidden space-y-3.5">
            {filteredOrders.map((order, idx) => {
              const pct = computeDeliveredPercent(order);
              const canRefill = isRefillEligible(order);
              const canCancel = isCancelEligible(order);
              const cancelStatus = order.cancel_status ?? 'None';
              const isRefillBusy = busyAction?.id === order.id && busyAction.type === 'refill';
              const isCancelBusy = busyAction?.id === order.id && busyAction.type === 'cancel';

              return (
                <ScrollReveal key={order.id} delayMs={(idx % 4) * 35}>
                  <article className={`${CARD_INTERACTIVE} p-4 space-y-3`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-white font-[family-name:var(--font-mono)] tabular-nums">
                        <span>
                          #<HighlightText text={String(order.id)} query={query} />
                        </span>
                        <CopyButton
                          value={String(order.id)}
                          label={`Copied Order ID #${order.id}`}
                          compact
                        />
                        <span className="text-zinc-600 font-sans">·</span>
                        <span className="font-sans font-semibold text-zinc-400">{order.platform}</span>
                      </span>
                      <OrderStatusText status={order.status} />
                    </div>

                    <div className="space-y-1">
                      <div className="text-sm font-bold text-white leading-snug">
                        <HighlightText text={order.service_name || ''} query={query} />
                      </div>
                      <div className="flex items-center gap-1 text-xs text-zinc-400 min-w-0">
                        <span className="truncate">
                          <HighlightText text={order.link} query={query} />
                        </span>
                        <CopyButton value={order.link} label="Target link copied" compact />
                      </div>
                    </div>

                    {/* Progress bar + Drip / Queue Badges */}
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-indigo-500 to-violet-400 rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-[family-name:var(--font-mono)] tabular-nums text-zinc-300 font-semibold">
                          {pct}%
                        </span>
                      </div>
                      {(order.is_drip_feed === 1 || order.refill_status !== 'None' || cancelStatus !== 'None') && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {order.is_drip_feed === 1 && (
                            <MicroBadge tone="instant">
                              <Repeat className="w-3 h-3" aria-hidden="true" />
                              <span>
                                Drip {order.drip_runs}× / {order.drip_interval_minutes}m
                              </span>
                            </MicroBadge>
                          )}
                          {order.refill_status !== 'None' && (
                            <MicroBadge tone="popular">Refill {order.refill_status}</MicroBadge>
                          )}
                          {cancelStatus !== 'None' && (
                            <MicroBadge tone="danger">Cancel: {cancelStatus}</MicroBadge>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-4 gap-2 pt-2.5 border-t border-white/[0.08] text-xs font-[family-name:var(--font-mono)] tabular-nums">
                      <div>
                        <div className="text-[11px] text-zinc-500 font-sans">Start</div>
                        <div className="font-semibold text-zinc-200">{order.start_count.toLocaleString()}</div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-500 font-sans">Qty</div>
                        <div className="font-semibold text-white">{order.quantity.toLocaleString()}</div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-500 font-sans">Remains</div>
                        <div className="font-semibold text-zinc-200">{order.remains.toLocaleString()}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-zinc-500 font-sans">Charge</div>
                        <div className="font-bold text-white">{formatUsd(order.charge_usd, 2)}</div>
                      </div>
                    </div>

                    {(canRefill || canCancel) && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        {canRefill && (
                          <button
                            type="button"
                            disabled={isRefillBusy}
                            onClick={() => void handleRequestRefill(order.id)}
                            className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-indigo-500/15 hover:border-indigo-500/40 active:scale-[0.98] text-xs font-semibold text-zinc-200 hover:text-indigo-200 flex items-center justify-center gap-1.5 transition-all"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{isRefillBusy ? 'Requesting Refill...' : 'Refill'}</span>
                          </button>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            disabled={isCancelBusy}
                            onClick={() => void handleRequestCancel(order.id)}
                            className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 active:scale-[0.98] text-xs font-semibold text-rose-300 flex items-center justify-center gap-1.5 transition-all"
                          >
                            <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{isCancelBusy ? 'Requesting Cancel...' : 'Request Cancel'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                </ScrollReveal>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
