'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, CreditCard, RefreshCw, ShieldCheck, Zap } from 'lucide-react';
import { convertBdtToUsd, convertUsdToBdt, formatBdt, formatUsd } from '@/lib/smm-math';
import { usePanel } from '@/components/PanelProvider';
import { useToast } from '@/components/ToastProvider';
import { DepositStatusText } from '@/components/StatusText';
import {
  AnimatedCounter,
  CARD_SURFACE,
  CopyButton,
  INPUT_DARK,
  LivePulseDot,
  MicroBadge,
  ScrollReveal,
} from '@/components/MotionPrimitives';
import type { DepositRow } from '@/worker/types';

type PreferredChannel = 'all' | 'bKash' | 'Nagad' | 'Rocket';

const CHANNELS: Array<{ id: PreferredChannel; label: string }> = [
  { id: 'all', label: 'All Channels' },
  { id: 'bKash', label: 'bKash' },
  { id: 'Nagad', label: 'Nagad' },
  { id: 'Rocket', label: 'Rocket' },
];

const QUICK_AMOUNTS_BDT = [300, 600, 1200, 3000];

interface ActiveInvoiceState {
  depositId: string;
  invoiceId: string;
  checkoutUrl: string | null;
  amountBdt: number;
  amountUsd: number;
  status: DepositRow['status'];
  message?: string;
}

export function AddFundsView() {
  const { data, refresh } = usePanel();
  const { showToast } = useToast();
  const exchangeRate = data?.walletConfig.usdToBdtRate ?? 120;

  const [preferredChannel, setPreferredChannel] = useState<PreferredChannel>('all');
  const [amountBdt, setAmountBdt] = useState('1200');
  const [amountUsd, setAmountUsd] = useState('10.00');
  const [submitting, setSubmitting] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<ActiveInvoiceState | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);

  const handleBdtChange = (val: string) => {
    setAmountBdt(val);
    const num = Number(val);
    if (Number.isFinite(num) && num >= 0) {
      setAmountUsd(convertBdtToUsd(num, exchangeRate).toFixed(2));
    } else {
      setAmountUsd('0.00');
    }
  };

  const handleUsdChange = (val: string) => {
    setAmountUsd(val);
    const num = Number(val);
    if (Number.isFinite(num) && num >= 0) {
      setAmountBdt(String(convertUsdToBdt(num, exchangeRate)));
    } else {
      setAmountBdt('0');
    }
  };

  const checkInvoiceStatus = useCallback(
    async (depositId: string) => {
      setCheckingId(depositId);
      setNotice(null);
      try {
        const res = await fetch(`/api/panel/payments/status/${encodeURIComponent(depositId)}`, {
          cache: 'no-store',
        });
        const json = await res.json();
        if (!res.ok) {
          setNotice({ type: 'error', text: json.error || 'Could not verify payment status.' });
          showToast(json.error || 'Could not verify payment status', 'error');
          return;
        }
        const dep = json.deposit as DepositRow;
        setActiveInvoice({
          depositId: dep.id,
          invoiceId: dep.gateway_invoice_id || dep.id,
          checkoutUrl: dep.checkout_url || null,
          amountBdt: dep.amount_bdt,
          amountUsd: dep.amount_usd,
          status: dep.status,
          message: json.gatewayMessage,
        });
        if (dep.status === 'Approved') {
          setNotice({
            type: 'success',
            text: `Payment confirmed! ${formatUsd(dep.amount_usd, 2)} has been added to your wallet balance.`,
          });
          showToast(`${formatUsd(dep.amount_usd, 2)} added to your wallet`, 'success');
          await refresh();
        } else if (dep.status === 'Rejected' || dep.status === 'Expired') {
          setNotice({
            type: 'error',
            text: `Payment ${dep.status.toLowerCase()}. You can start a new checkout anytime.`,
          });
          showToast(`Payment ${dep.status.toLowerCase()}`, 'error');
          await refresh();
        } else {
          setNotice({
            type: 'info',
            text: json.gatewayMessage || 'Payment is still awaiting confirmation. Check again after completing checkout.',
          });
          showToast('Payment still awaiting confirmation', 'info');
        }
      } catch {
        setNotice({ type: 'error', text: 'Unable to reach the payment status service right now.' });
      } finally {
        setCheckingId(null);
      }
    },
    [refresh, showToast]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const invoiceParam = params.get('invoice');
    const canceled = params.get('canceled');
    if (invoiceParam) {
      if (canceled === '1') {
        setNotice({ type: 'info', text: 'Checkout was canceled before completion. You can retry below.' });
      }
      void checkInvoiceStatus(invoiceParam);
    }
  }, [checkInvoiceStatus]);

  const handleCreateCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    const bdt = Number(amountBdt);
    if (!Number.isFinite(bdt) || bdt < 50) {
      setNotice({ type: 'error', text: 'Minimum deposit amount is ৳50.' });
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      const res = await fetch('/api/panel/payments/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountBdt: bdt,
          preferredMethod: preferredChannel,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ type: 'error', text: json.error || 'Could not start payment checkout.' });
        showToast(json.error || 'Could not start checkout', 'error');
        return;
      }

      setActiveInvoice({
        depositId: json.depositId,
        invoiceId: json.invoiceId,
        checkoutUrl: json.checkoutUrl || null,
        amountBdt: json.amountBdt,
        amountUsd: json.amountUsd,
        status: json.status || 'Pending',
        message: json.message,
      });

      await refresh();

      if (json.checkoutUrl && typeof json.checkoutUrl === 'string' && json.checkoutUrl.startsWith('https://')) {
        setNotice({
          type: 'success',
          text: 'Redirecting you to secure TakaPulse Checkout...',
        });
        showToast('Opening TakaPulse Checkout...', 'success');
        window.location.assign(json.checkoutUrl);
      } else {
        setNotice({
          type: 'info',
          text:
            json.message ||
            'Your deposit invoice has been created. Use Check Payment Status once your transfer is complete.',
        });
        showToast(`Invoice ${json.invoiceId} created`, 'info');
      }
    } catch {
      setNotice({ type: 'error', text: 'Network error while creating checkout session.' });
    } finally {
      setSubmitting(false);
    }
  };

  const balanceUsd = data?.user.balance_usd ?? 0;
  const parsedBdt = Number(amountBdt) || 0;
  const parsedUsd = convertBdtToUsd(parsedBdt, exchangeRate);

  return (
    <div className="space-y-6 min-w-0">
      {/* Header & Animated Balance Summary */}
      <ScrollReveal>
        <section className={`${CARD_SURFACE} p-5 sm:p-6`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <MicroBadge tone="instant">
                  <Zap className="w-3 h-3" aria-hidden="true" />
                  <span>Instant Credit</span>
                </MicroBadge>
                <MicroBadge tone="verified">
                  <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                  <span>Verified Checkout</span>
                </MicroBadge>
                <LivePulseDot label="TakaPulse Live" />
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Add Wallet Funds
              </h1>
              <p className="text-sm text-zinc-400">
                Top up instantly via bKash, Nagad, or Rocket through our protected TakaPulse checkout with automatic wallet crediting.
              </p>
            </div>
            <div className="sm:text-right shrink-0 p-4 rounded-2xl bg-[#09090b]/70 border border-white/10 min-w-[170px]">
              <div className="text-xs text-zinc-400">Current Balance</div>
              <div className="text-2xl font-bold text-white font-[family-name:var(--font-mono)] mt-0.5">
                <AnimatedCounter value={balanceUsd} format={(v) => formatUsd(v, 2)} />
              </div>
              <div className="text-xs text-zinc-500 font-[family-name:var(--font-mono)] tabular-nums">
                {formatBdt(convertUsdToBdt(balanceUsd, exchangeRate))} eq.
              </div>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Main 2-Column Deposit Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT (7 cols): TakaPulse Instant Checkout Form */}
        <ScrollReveal className="lg:col-span-7 min-w-0" delayMs={40}>
          <section className={`${CARD_SURFACE} p-5 sm:p-6 space-y-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/10">
              <div>
                <h2 className="text-base font-bold text-white">TakaPulse Instant Deposit</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Enter your amount in BDT or USD — conversion updates automatically at ৳{exchangeRate} per $1.00.
                </p>
              </div>
              <MicroBadge tone="verified">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Secure Instant Verification</span>
              </MicroBadge>
            </div>

            <form onSubmit={handleCreateCheckout} className="space-y-5">
              {/* Preferred Channel Selector */}
              <div>
                <span className="block text-xs font-semibold text-zinc-300 mb-2">Preferred Payment Channel</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-white/[0.04] border border-white/10 rounded-xl">
                  {CHANNELS.map((ch) => {
                    const active = preferredChannel === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setPreferredChannel(ch.id)}
                        className={`min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap ${
                          active
                            ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {ch.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dual BDT / USD Auto-Convert Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="funds-bdt" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Deposit Amount (BDT ৳)
                  </label>
                  <input
                    id="funds-bdt"
                    type="number"
                    min={50}
                    max={250000}
                    step={10}
                    required
                    value={amountBdt}
                    onChange={(e) => handleBdtChange(e.target.value)}
                    className={`${INPUT_DARK} min-h-[46px] px-3.5 text-base font-bold text-white font-[family-name:var(--font-mono)] tabular-nums`}
                  />
                </div>

                <div>
                  <label htmlFor="funds-usd" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Wallet Credit (USD $)
                  </label>
                  <input
                    id="funds-usd"
                    type="number"
                    min={0.5}
                    max={2500}
                    step={0.5}
                    required
                    value={amountUsd}
                    onChange={(e) => handleUsdChange(e.target.value)}
                    className={`${INPUT_DARK} min-h-[46px] px-3.5 text-base font-bold text-indigo-300 font-[family-name:var(--font-mono)] tabular-nums`}
                  />
                </div>
              </div>

              {/* Quick Presets */}
              <div className="grid grid-cols-4 gap-2">
                {QUICK_AMOUNTS_BDT.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleBdtChange(String(preset))}
                    className={`min-h-[38px] rounded-xl border text-xs font-semibold transition-all active:scale-[0.98] font-[family-name:var(--font-mono)] tabular-nums ${
                      Number(amountBdt) === preset
                        ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-200'
                        : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07] hover:border-white/20'
                    }`}
                  >
                    {formatBdt(preset)}
                  </button>
                ))}
              </div>

              {/* Checkout Summary Strip */}
              <div className="p-4 rounded-2xl bg-[#09090b]/70 border border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-zinc-400">You Pay via TakaPulse</div>
                  <div className="text-lg font-bold text-white font-[family-name:var(--font-mono)] tabular-nums">
                    {formatBdt(parsedBdt)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-zinc-400">Credited to Wallet</div>
                  <div className="text-lg font-bold text-emerald-400 font-[family-name:var(--font-mono)] tabular-nums">
                    +{formatUsd(parsedUsd, 2)}
                  </div>
                </div>
              </div>

              {notice && (
                <div
                  role="status"
                  className={`p-3.5 rounded-xl text-xs font-medium border ${
                    notice.type === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : notice.type === 'error'
                        ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                        : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-200'
                  }`}
                >
                  {notice.text}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] disabled:opacity-60 text-white text-sm font-semibold shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-2 transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <CreditCard className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{submitting ? 'Opening Checkout...' : 'Pay via bKash / Nagad / Rocket'}</span>
              </button>

              <p className="text-xs text-zinc-500 leading-relaxed">
                Protected Single-Use Verification ensures your payment is matched automatically and credited once confirmed—no manual screenshots required.
              </p>
            </form>

            {/* Active Invoice Status Box */}
            {activeInvoice && (
              <div className="pt-5 border-t border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-zinc-400">Active Checkout Invoice</div>
                    <div className="inline-flex items-center gap-1 text-sm font-bold text-white font-[family-name:var(--font-mono)]">
                      <span>{activeInvoice.invoiceId}</span>
                      <CopyButton
                        value={activeInvoice.invoiceId}
                        label={`Copied Invoice ID ${activeInvoice.invoiceId}`}
                        compact
                      />
                    </div>
                  </div>
                  <DepositStatusText status={activeInvoice.status} />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {activeInvoice.checkoutUrl && activeInvoice.status === 'Pending' && (
                    <a
                      href={activeInvoice.checkoutUrl}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all"
                    >
                      <span>Open TakaPulse Checkout</span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={checkingId === activeInvoice.depositId}
                    onClick={() => void checkInvoiceStatus(activeInvoice.depositId)}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] active:scale-[0.98] text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${checkingId === activeInvoice.depositId ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>
                      {checkingId === activeInvoice.depositId ? 'Checking...' : 'Check Payment Status'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </ScrollReveal>

        {/* RIGHT (5 cols): Deposit History & Guarantees */}
        <aside className="lg:col-span-5 min-w-0 space-y-6">
          <ScrollReveal delayMs={75}>
            <section className={`${CARD_SURFACE} p-5 sm:p-6 space-y-3`}>
              <h2 className="text-sm font-bold text-white pb-3 border-b border-white/10">
                How Instant Top-Up Works
              </h2>
              <ol className="space-y-2.5 text-xs text-zinc-400 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Enter your deposit amount in BDT or USD and select Pay via bKash / Nagad / Rocket.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Complete the guided payment on the hosted TakaPulse checkout screen.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Your BoostGrid wallet credits automatically as soon as payment clears.</span>
                </li>
              </ol>
            </section>
          </ScrollReveal>

          <ScrollReveal delayMs={115}>
            <section className={`${CARD_SURFACE} p-5 sm:p-6 space-y-3`}>
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                <h2 className="text-sm font-bold text-white">Recent Deposits</h2>
                <MicroBadge tone="live">TakaPulse</MicroBadge>
              </div>

              {(data?.deposits ?? []).length === 0 ? (
                <p className="text-xs text-zinc-500 py-6 text-center">No deposits recorded yet.</p>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {(data?.deposits ?? []).slice(0, 8).map((dep) => {
                    const refId = dep.gateway_invoice_id || dep.trx_id || dep.id;
                    return (
                      <div key={dep.id} className="py-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-white min-w-0">
                            <span className="shrink-0">{dep.method}</span>
                            <span className="text-zinc-600">·</span>
                            <span className="font-[family-name:var(--font-mono)] font-medium text-zinc-400 truncate">
                              {refId}
                            </span>
                            <CopyButton
                              value={refId}
                              label={`Copied reference ${refId}`}
                              compact
                            />
                          </span>
                          <DepositStatusText status={dep.status} />
                        </div>
                        <div className="flex items-center justify-between text-xs text-zinc-400 font-[family-name:var(--font-mono)] tabular-nums">
                          <span>
                            {formatBdt(dep.amount_bdt)} → <strong className="text-emerald-300">{formatUsd(dep.amount_usd, 2)}</strong>
                          </span>
                          {dep.status === 'Pending' ? (
                            <button
                              type="button"
                              disabled={checkingId === dep.id}
                              onClick={() => void checkInvoiceStatus(dep.id)}
                              className="font-sans text-xs font-semibold text-indigo-300 hover:underline whitespace-nowrap"
                            >
                              {checkingId === dep.id ? 'Checking...' : 'Check Status'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-zinc-500">
                              {new Date(dep.created_at).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </ScrollReveal>
        </aside>
      </div>
    </div>
  );
}
