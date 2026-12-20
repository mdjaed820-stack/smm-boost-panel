'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  DownloadCloud,
  Lock,
  LogOut,
  Megaphone,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { formatBdt, formatUsd } from '@/lib/smm-math';
import { usePanel } from '@/components/PanelProvider';
import { useToast } from '@/components/ToastProvider';
import { DepositStatusText, OrderStatusText } from '@/components/StatusText';
import { AnnouncementCategoryLabel } from '@/components/ServiceUpdatesDrawer';
import {
  AnimatedCounter,
  CARD_INTERACTIVE,
  CARD_SURFACE,
  CopyButton,
  LivePulseDot,
  MicroBadge,
  ScrollReveal,
} from '@/components/MotionPrimitives';
import type {
  AnnouncementCategory,
  AnnouncementRow,
  DepositRow,
  OrderRow,
  OrderStatus,
  ProviderRow,
  RefillStatus,
} from '@/worker/types';

interface AdminOverviewData {
  admin: { id: string; email: string; name: string };
  metrics: {
    totalOrders: number;
    pendingOrders: number;
    refillRequests: number;
    cancelRequests: number;
    totalRevenueUsd: number;
    totalUsers: number;
    totalUserBalanceUsd: number;
    pendingDeposits: number;
  };
  providers: ProviderRow[];
  orders: OrderRow[];
  deposits: DepositRow[];
  announcements: AnnouncementRow[];
  servicesCount: number;
}

type AdminTab = 'orders' | 'deposits' | 'providers' | 'updates';
type OrderQueueFilter = 'all' | 'refill' | 'cancel';
type AuthMode = 'loading' | 'first_run_claim' | 'password_login' | 'env_passcode';

const ORDER_STATUSES: OrderStatus[] = ['Pending', 'In Progress', 'Completed', 'Partial', 'Canceled'];
const REFILL_STATUSES: RefillStatus[] = ['None', 'Requested', 'Refilling', 'Completed', 'Rejected'];
const ANNOUNCEMENT_CATEGORIES: AnnouncementCategory[] = [
  'Fast Running',
  'Price Drop',
  'New Service',
  'Notice',
];

export function AdminView() {
  const { adminToken, setAdminToken, refresh: refreshUserPanel } = usePanel();
  const { showToast } = useToast();

  // Auth gate state
  const [authMode, setAuthMode] = useState<AuthMode>('loading');
  const [authEmail, setAuthEmail] = useState('admin@boostgrid.store');
  const [authName, setAuthName] = useState('Store Owner');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Admin workspace data state
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('orders');
  const [orderQueueFilter, setOrderQueueFilter] = useState<OrderQueueFilter>('all');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [cronBusy, setCronBusy] = useState(false);

  // Order editing state
  const [editingOrderId, setEditingOrderId] = useState<number | null>(null);
  const [editStatus, setEditStatus] = useState<OrderStatus>('In Progress');
  const [editStart, setEditStart] = useState('0');
  const [editRemains, setEditRemains] = useState('0');
  const [editRefill, setEditRefill] = useState<RefillStatus>('None');
  const [orderActionBusy, setOrderActionBusy] = useState(false);

  // Deposit action busy state
  const [depositBusyId, setDepositBusyId] = useState<string | null>(null);

  // Provider form state
  const [provName, setProvName] = useState('');
  const [provUrl, setProvUrl] = useState('https://');
  const [provKey, setProvKey] = useState('');
  const [provMarkup, setProvMarkup] = useState('30');
  const [provSubmitting, setProvSubmitting] = useState(false);
  const [provBusyId, setProvBusyId] = useState<string | null>(null);

  // Service Updates / Announcements form state
  const [annTitle, setAnnTitle] = useState('');
  const [annCategory, setAnnCategory] = useState<AnnouncementCategory>('Fast Running');
  const [annServiceId, setAnnServiceId] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annSubmitting, setAnnSubmitting] = useState(false);
  const [annBusyId, setAnnBusyId] = useState<string | null>(null);

  const checkAdminStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/panel/auth/admin-status', { cache: 'no-store' });
      const json = await res.json();
      setAuthMode(json.mode || 'first_run_claim');
    } catch {
      setAuthMode('first_run_claim');
    }
  }, []);

  const loadOverview = useCallback(
    async (token: string) => {
      setLoading(true);
      try {
        const res = await fetch('/api/admin/overview', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (res.status === 401) {
          setAdminToken(null);
          setOverview(null);
          return;
        }
        const json = (await res.json()) as AdminOverviewData;
        setOverview(json);
      } finally {
        setLoading(false);
      }
    },
    [setAdminToken]
  );

  useEffect(() => {
    void checkAdminStatus();
  }, [checkAdminStatus]);

  useEffect(() => {
    if (adminToken) {
      void loadOverview(adminToken);
    }
  }, [adminToken, loadOverview]);

  const filteredOrders = useMemo(() => {
    const all = overview?.orders ?? [];
    if (orderQueueFilter === 'refill') {
      return all.filter((o) => o.refill_status === 'Requested' || o.refill_status === 'Refilling');
    }
    if (orderQueueFilter === 'cancel') {
      return all.filter((o) => o.cancel_status === 'Requested');
    }
    return all;
  }, [overview?.orders, orderQueueFilter]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const endpoint =
        authMode === 'first_run_claim' ? '/api/panel/auth/claim-admin' : '/api/panel/auth/admin-login';
      const payload =
        authMode === 'first_run_claim'
          ? { email: authEmail.trim(), name: authName.trim(), password: authPassword }
          : authMode === 'env_passcode'
            ? { password: authPassword }
            : { email: authEmail.trim(), password: authPassword };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthError(json.error || 'Authentication failed.');
        return;
      }
      setAuthPassword('');
      setAdminToken(json.token);
      setAuthMode('password_login');
      showToast('Admin workspace unlocked', 'success');
    } catch {
      setAuthError('Unable to reach authentication service.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRunCronSync = async () => {
    if (!adminToken) return;
    setCronBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/cron-sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json.error || 'Sync failed.';
        setBanner({ type: 'error', text: msg });
        showToast(msg, 'error');
        return;
      }
      const msg = `Sync completed: ${json.checked} checked · ${json.updated} updated · ${json.refunded} refunded · ${json.errors} errors.`;
      setBanner({ type: 'success', text: msg });
      showToast(`Synced ${json.updated} order updates`, 'success');
      await Promise.all([loadOverview(adminToken), refreshUserPanel()]);
    } finally {
      setCronBusy(false);
    }
  };

  const openOrderEditor = (order: OrderRow) => {
    if (editingOrderId === order.id) {
      setEditingOrderId(null);
      return;
    }
    setEditingOrderId(order.id);
    setEditStatus(order.status);
    setEditStart(String(order.start_count));
    setEditRemains(String(order.remains));
    setEditRefill(order.refill_status);
  };

  const handleOrderAction = async (
    orderId: number,
    action: 'update' | 'partial_refund' | 'full_refund' | 'approve_cancel' | 'reject_cancel',
    overridePayload?: {
      status?: OrderStatus;
      startCount?: number;
      remains?: number;
      refillStatus?: RefillStatus;
    }
  ) => {
    if (!adminToken) return;
    setOrderActionBusy(true);
    setBanner(null);
    try {
      const body =
        action === 'approve_cancel' || action === 'reject_cancel'
          ? { action }
          : {
              status: overridePayload?.status ?? editStatus,
              startCount: overridePayload?.startCount ?? (Number(editStart) || 0),
              remains: overridePayload?.remains ?? (Number(editRemains) || 0),
              refillStatus: overridePayload?.refillStatus ?? editRefill,
              action,
            };

      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json.error || 'Could not update order.';
        setBanner({ type: 'error', text: msg });
        showToast(msg, 'error');
        return;
      }
      const successMsg =
        action === 'approve_cancel'
          ? `Cancel request approved for Order #${orderId} with ${formatUsd(json.refundedUsd, 2)} refunded.`
          : action === 'reject_cancel'
            ? `Cancel request rejected for Order #${orderId}.`
            : action === 'full_refund'
              ? `Order #${orderId} canceled and refunded ${formatUsd(json.refundedUsd, 2)}.`
              : action === 'partial_refund'
                ? `Order #${orderId} marked Partial with ${formatUsd(json.refundedUsd, 2)} refunded.`
                : overridePayload?.refillStatus === 'Completed'
                  ? `Order #${orderId} refill marked Completed.`
                  : `Order #${orderId} updated to ${json.status}.`;
      setBanner({ type: 'success', text: successMsg });
      showToast(successMsg, 'success');
      setEditingOrderId(null);
      await Promise.all([loadOverview(adminToken), refreshUserPanel()]);
    } finally {
      setOrderActionBusy(false);
    }
  };

  const handleDepositDecision = async (depositId: string, decision: 'Approved' | 'Rejected') => {
    if (!adminToken) return;
    setDepositBusyId(depositId);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/deposits/${depositId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ decision }),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json.error || 'Could not review deposit.';
        setBanner({ type: 'error', text: msg });
        showToast(msg, 'error');
        return;
      }
      const msg =
        decision === 'Approved'
          ? 'Deposit approved and credited to customer wallet.'
          : 'Deposit marked as rejected.';
      setBanner({ type: 'success', text: msg });
      showToast(msg, decision === 'Approved' ? 'success' : 'info');
      await Promise.all([loadOverview(adminToken), refreshUserPanel()]);
    } finally {
      setDepositBusyId(null);
    }
  };

  const handleCreateProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setProvSubmitting(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/providers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: provName.trim(),
          apiUrl: provUrl.trim(),
          apiKey: provKey.trim(),
          markupPercent: Number(provMarkup) || 25,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json.error || 'Could not add provider.';
        setBanner({ type: 'error', text: msg });
        showToast(msg, 'error');
        return;
      }
      const msg = `Provider "${provName.trim()}" connected.`;
      setBanner({ type: 'success', text: msg });
      showToast(msg, 'success');
      setProvName('');
      setProvUrl('https://');
      setProvKey('');
      await loadOverview(adminToken);
    } finally {
      setProvSubmitting(false);
    }
  };

  const handleImportServices = async (providerId: string, providerName: string) => {
    if (!adminToken) return;
    setProvBusyId(providerId);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/providers/${providerId}/import`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json.error || 'Import failed (3s timeout or invalid response).';
        setBanner({ type: 'error', text: msg });
        showToast(msg, 'error');
        return;
      }
      const msg = `Imported ${json.importedCount} services from ${providerName} with +${json.markupPercent}% markup.`;
      setBanner({ type: 'success', text: msg });
      showToast(msg, 'success');
      await Promise.all([loadOverview(adminToken), refreshUserPanel()]);
    } finally {
      setProvBusyId(null);
    }
  };

  const handleDeleteProvider = async (providerId: string) => {
    if (!adminToken) return;
    setProvBusyId(providerId);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/providers/${providerId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        setBanner({ type: 'success', text: 'Provider removed.' });
        showToast('Provider removed', 'info');
        await loadOverview(adminToken);
      }
    } finally {
      setProvBusyId(null);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setAnnSubmitting(true);
    setBanner(null);
    try {
      const parsedServiceId = annServiceId.trim() ? Number(annServiceId.trim()) : null;
      const res = await fetch('/api/admin/announcements', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: annTitle.trim(),
          category: annCategory,
          message: annMessage.trim(),
          serviceId: parsedServiceId && Number.isInteger(parsedServiceId) ? parsedServiceId : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json.error || 'Could not publish announcement.';
        setBanner({ type: 'error', text: msg });
        showToast(msg, 'error');
        return;
      }
      const msg = `Service update "${annTitle.trim()}" published.`;
      setBanner({ type: 'success', text: msg });
      showToast(msg, 'success');
      setAnnTitle('');
      setAnnServiceId('');
      setAnnMessage('');
      await Promise.all([loadOverview(adminToken), refreshUserPanel()]);
    } finally {
      setAnnSubmitting(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (!adminToken) return;
    setAnnBusyId(id);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/announcements/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        setBanner({ type: 'success', text: 'Service update removed.' });
        showToast('Service update removed', 'info');
        await Promise.all([loadOverview(adminToken), refreshUserPanel()]);
      }
    } finally {
      setAnnBusyId(null);
    }
  };

  // ============================================================================
  // UNAUTHENTICATED VIEW: First-Run Admin Claim or Admin Sign-In
  // ============================================================================
  if (!adminToken) {
    return (
      <ScrollReveal className="max-w-md mx-auto py-8">
        <div className={`${CARD_SURFACE} p-6 sm:p-7 space-y-5`}>
          <div className="space-y-1.5">
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 ring-1 ring-inset ring-indigo-100 text-indigo-700 flex items-center justify-center mb-3 shadow-xs">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-950 font-[family-name:var(--font-display)]">
                {authMode === 'first_run_claim' ? 'Claim Admin Workspace' : 'Admin Workspace Sign In'}
              </h1>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {authMode === 'first_run_claim'
                ? 'Set your store administrator credentials once to unlock provider connections, refill/cancel queues, deposit approvals, and automated sync.'
                : authMode === 'env_passcode'
                  ? 'Enter your configured server ADMIN_PASSCODE to unlock the admin workspace.'
                  : 'Sign in with your administrator email and password.'}
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {authMode === 'first_run_claim' && (
              <div>
                <label htmlFor="admin-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Admin Name
                </label>
                <input
                  id="admin-name"
                  type="text"
                  required
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-shadow"
                />
              </div>
            )}

            {authMode !== 'env_passcode' && (
              <div>
                <label htmlFor="admin-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Admin Email
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-shadow"
                />
              </div>
            )}

            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                {authMode === 'env_passcode' ? 'Admin Passcode' : 'Admin Password'}
              </label>
              <input
                id="admin-password"
                type="password"
                required
                minLength={authMode === 'first_run_claim' ? 8 : 1}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder={authMode === 'first_run_claim' ? 'Minimum 8 characters' : 'Enter password'}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-shadow"
              />
            </div>

            {authError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy || authMode === 'loading'}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition-all"
            >
              {authBusy
                ? 'Verifying...'
                : authMode === 'first_run_claim'
                  ? 'Create Admin & Unlock'
                  : 'Sign In to Admin'}
            </button>
          </form>
        </div>
      </ScrollReveal>
    );
  }

  // ============================================================================
  // AUTHENTICATED ADMIN CONTROL WORKSPACE
  // ============================================================================
  const metrics = overview?.metrics;
  const totalActionQueue = (metrics?.refillRequests ?? 0) + (metrics?.cancelRequests ?? 0);

  return (
    <div className="space-y-6 min-w-0">
      {/* Top Admin Header */}
      <ScrollReveal>
        <section className={`${CARD_SURFACE} p-5 sm:p-6 space-y-4`}>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-slate-950 font-[family-name:var(--font-display)]">
                  Admin Control Workspace
                </h1>
                <MicroBadge tone="live">
                  <LivePulseDot tone="emerald" />
                  <span>Operations Live</span>
                </MicroBadge>
              </div>
              <p className="text-xs text-slate-500 mt-1.5">
                Signed in as <strong className="text-slate-800">{overview?.admin.email}</strong> ·{' '}
                {overview?.servicesCount ?? 0} active services · {metrics?.totalUsers ?? 0} users
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={cronBusy}
                onClick={() => void handleRunCronSync()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs transition-all"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${cronBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{cronBusy ? 'Syncing Providers...' : 'Run Cron Sync Now'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdminToken(null);
                  setOverview(null);
                  showToast('Signed out of Admin workspace', 'info');
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 active:scale-[0.98] text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          {banner && (
            <div
              role="status"
              className={`p-3 rounded-xl text-xs font-medium border ${
                banner.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {banner.text}
            </div>
          )}
        </section>
      </ScrollReveal>

      {/* 4-Card KPI Strip with Animated Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <ScrollReveal delayMs={0}>
          <div className={`${CARD_INTERACTIVE} p-4 sm:p-5 h-full flex flex-col justify-between`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Net Order Volume</span>
              <MicroBadge tone="verified">Revenue</MicroBadge>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-slate-950 font-[family-name:var(--font-mono)] tabular-nums mt-2">
              <AnimatedCounter value={metrics?.totalRevenueUsd ?? 0} format={(n) => formatUsd(n, 2)} />
            </div>
            <div className="text-xs text-slate-500 mt-1">{metrics?.totalOrders ?? 0} total orders</div>
          </div>
        </ScrollReveal>

        <ScrollReveal delayMs={45}>
          <div className={`${CARD_INTERACTIVE} p-4 sm:p-5 h-full flex flex-col justify-between`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Pending / Active</span>
              <MicroBadge tone="instant">Synced</MicroBadge>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-indigo-700 font-[family-name:var(--font-mono)] tabular-nums mt-2">
              <AnimatedCounter value={metrics?.pendingOrders ?? 0} format={(n) => String(Math.round(n))} />
            </div>
            <div className="text-xs text-slate-500 mt-1">Synced every 5 mins via Cron</div>
          </div>
        </ScrollReveal>

        <ScrollReveal delayMs={90}>
          <div className={`${CARD_INTERACTIVE} p-4 sm:p-5 h-full flex flex-col justify-between`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Pending Deposits</span>
              <MicroBadge tone="neutral">BDT</MicroBadge>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-amber-700 font-[family-name:var(--font-mono)] tabular-nums mt-2">
              <AnimatedCounter value={metrics?.pendingDeposits ?? 0} format={(n) => String(Math.round(n))} />
            </div>
            <div className="text-xs text-slate-500 mt-1">bKash · Nagad · Rocket</div>
          </div>
        </ScrollReveal>

        <ScrollReveal delayMs={135}>
          <div className={`${CARD_INTERACTIVE} p-4 sm:p-5 h-full flex flex-col justify-between`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Refill & Cancel</span>
              <MicroBadge tone="popular">Queue</MicroBadge>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-violet-700 font-[family-name:var(--font-mono)] tabular-nums mt-2">
              <AnimatedCounter value={totalActionQueue} format={(n) => String(Math.round(n))} />
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {metrics?.refillRequests ?? 0} refill · {metrics?.cancelRequests ?? 0} cancel
            </div>
          </div>
        </ScrollReveal>
      </div>

      {/* Segmented Admin Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1.5 bg-slate-200/75 rounded-2xl w-fit max-w-full shadow-inner" role="tablist">
        {(
          [
            { id: 'orders', label: `Orders & Queue (${overview?.orders.length ?? 0})` },
            { id: 'deposits', label: `Deposits (${metrics?.pendingDeposits ?? 0} pending)` },
            { id: 'providers', label: `API Providers (${overview?.providers.length ?? 0})` },
            { id: 'updates', label: `Service Updates (${overview?.announcements?.length ?? 0})` },
          ] as Array<{ id: AdminTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => setActiveTab(t.id)}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold active:scale-[0.98] transition-all whitespace-nowrap ${
              activeTab === t.id
                ? 'bg-white text-slate-950 shadow-sm ring-1 ring-slate-200/70'
                : 'text-slate-600 hover:text-slate-950 hover:bg-white/40'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: ORDERS, REFILL & CANCEL QUEUE */}
      {activeTab === 'orders' && (
        <section className={`${CARD_SURFACE} overflow-hidden`}>
          {/* Sub-filter bar */}
          <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All Orders (${overview?.orders.length ?? 0})` },
                { id: 'refill', label: `Refill Queue (${metrics?.refillRequests ?? 0})` },
                { id: 'cancel', label: `Cancel Requests (${metrics?.cancelRequests ?? 0})` },
              ] as Array<{ id: OrderQueueFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOrderQueueFilter(f.id)}
                className={`min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-medium active:scale-[0.98] transition-all whitespace-nowrap ${
                  orderQueueFilter === f.id
                    ? 'bg-indigo-600 text-white font-semibold shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {loading && !overview ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading order queue...</div>
          ) : filteredOrders.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No orders in this queue right now.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredOrders.map((order) => {
                const isEditing = editingOrderId === order.id;
                const cancelRequested = order.cancel_status === 'Requested';
                const refillRequested = order.refill_status === 'Requested';

                return (
                  <div key={order.id} className="p-4 sm:p-5 space-y-3 hover:bg-slate-50/60 transition-colors">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
                          <span className="inline-flex items-center gap-1 font-bold text-slate-950 font-[family-name:var(--font-mono)] tabular-nums">
                            <span>#{order.id}</span>
                            <CopyButton
                              value={String(order.id)}
                              label={`Order #${order.id} copied`}
                              ariaLabel={`Copy order ID ${order.id}`}
                              compact
                            />
                          </span>
                          <OrderStatusText status={order.status} />
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-600">{order.user_email}</span>
                          {order.is_drip_feed === 1 && (
                            <MicroBadge tone="instant">
                              <Repeat className="w-3 h-3" aria-hidden="true" />
                              <span className="font-[family-name:var(--font-mono)]">
                                Drip {order.drip_runs}× / {order.drip_interval_minutes}m
                              </span>
                            </MicroBadge>
                          )}
                          {order.provider_order_id && (
                            <span className="inline-flex items-center gap-1 font-[family-name:var(--font-mono)] text-slate-500">
                              <span>Ext: {order.provider_order_id}</span>
                              <CopyButton
                                value={String(order.provider_order_id)}
                                label="External order ID copied"
                                ariaLabel={`Copy external order ID ${order.provider_order_id}`}
                                compact
                              />
                            </span>
                          )}
                          {order.refill_status !== 'None' && (
                            <MicroBadge tone="popular">
                              <span>Refill: {order.refill_status}</span>
                            </MicroBadge>
                          )}
                          {order.cancel_status && order.cancel_status !== 'None' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-50 ring-1 ring-inset ring-rose-200/80 text-[11px] font-semibold text-rose-700 whitespace-nowrap">
                              Cancel: {order.cancel_status}
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-semibold text-slate-900">{order.service_name}</div>
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-xs text-slate-500 truncate">{order.link}</span>
                          <CopyButton
                            value={order.link}
                            label="Target link copied"
                            ariaLabel="Copy target link"
                            compact
                          />
                        </div>
                        <div className="text-xs text-slate-600 font-[family-name:var(--font-mono)] tabular-nums">
                          Start {order.start_count.toLocaleString()} · Qty {order.quantity.toLocaleString()} · Remains{' '}
                          {order.remains.toLocaleString()} · Charge {formatUsd(order.charge_usd, 4)}
                          {order.refunded_usd > 0 ? ` · Refunded ${formatUsd(order.refunded_usd, 2)}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-center">
                        {cancelRequested && (
                          <>
                            <button
                              type="button"
                              disabled={orderActionBusy}
                              onClick={() => void handleOrderAction(order.id, 'approve_cancel')}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white text-xs font-semibold inline-flex items-center gap-1 shadow-xs transition-all whitespace-nowrap"
                            >
                              <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Approve Cancel & Refund</span>
                            </button>
                            <button
                              type="button"
                              disabled={orderActionBusy}
                              onClick={() => void handleOrderAction(order.id, 'reject_cancel')}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:scale-[0.98] text-slate-700 text-xs font-semibold transition-all whitespace-nowrap"
                            >
                              Reject Cancel
                            </button>
                          </>
                        )}
                        {refillRequested && (
                          <button
                            type="button"
                            disabled={orderActionBusy}
                            onClick={() =>
                              void handleOrderAction(order.id, 'update', {
                                status: order.status,
                                startCount: order.start_count,
                                remains: order.remains,
                                refillStatus: 'Completed',
                              })
                            }
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 active:scale-[0.98] text-white text-xs font-semibold inline-flex items-center gap-1 shadow-xs transition-all whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Mark Refilled</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openOrderEditor(order)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 active:scale-[0.98] text-xs font-semibold text-slate-800 transition-all whitespace-nowrap"
                        >
                          {isEditing ? 'Close' : 'Manage / Refund'}
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="pt-4 border-t border-slate-100 space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Order Status</label>
                            <select
                              value={editStatus}
                              onChange={(e) => setEditStatus(e.target.value as OrderStatus)}
                              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs bg-white"
                            >
                              {ORDER_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Start Count</label>
                            <input
                              type="number"
                              min={0}
                              value={editStart}
                              onChange={(e) => setEditStart(e.target.value)}
                              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs font-[family-name:var(--font-mono)]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Remains</label>
                            <input
                              type="number"
                              min={0}
                              max={order.quantity}
                              value={editRemains}
                              onChange={(e) => setEditRemains(e.target.value)}
                              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs font-[family-name:var(--font-mono)]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Refill Queue</label>
                            <select
                              value={editRefill}
                              onChange={(e) => setEditRefill(e.target.value as RefillStatus)}
                              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs bg-white"
                            >
                              {REFILL_STATUSES.map((rf) => (
                                <option key={rf} value={rf}>
                                  {rf}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={orderActionBusy}
                            onClick={() => void handleOrderAction(order.id, 'update')}
                            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white text-xs font-semibold shadow-xs transition-all whitespace-nowrap"
                          >
                            Save Status
                          </button>
                          <button
                            type="button"
                            disabled={orderActionBusy}
                            onClick={() => void handleOrderAction(order.id, 'partial_refund')}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-violet-200 bg-violet-50 hover:bg-violet-100 active:scale-[0.98] text-violet-800 text-xs font-semibold transition-all whitespace-nowrap"
                          >
                            Process Partial Refund
                          </button>
                          <button
                            type="button"
                            disabled={orderActionBusy}
                            onClick={() => void handleOrderAction(order.id, 'full_refund')}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 active:scale-[0.98] text-rose-800 text-xs font-semibold transition-all whitespace-nowrap"
                          >
                            Cancel & Full Refund
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: DEPOSITS APPROVAL (TakaPulse / bKash / Nagad / Rocket) */}
      {activeTab === 'deposits' && (
        <ScrollReveal>
          <section className={`${CARD_SURFACE} overflow-hidden divide-y divide-slate-200/80`}>
            {(overview?.deposits ?? []).length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No deposit submissions yet.</div>
            ) : (
              (overview?.deposits ?? []).map((dep) => {
                const refId = dep.gateway_invoice_id || dep.trx_id || dep.id;
                return (
                  <div
                    key={dep.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
                        <MicroBadge tone="instant">{dep.gateway || 'TakaPulse'}</MicroBadge>
                        <span className="font-semibold text-slate-800">{dep.method}</span>
                        <span className="inline-flex items-center gap-1 font-[family-name:var(--font-mono)] font-semibold text-indigo-700">
                          <span>{refId}</span>
                          <CopyButton
                            value={refId}
                            label="Deposit reference copied"
                            ariaLabel={`Copy deposit reference ${refId}`}
                            compact
                          />
                        </span>
                        <DepositStatusText status={dep.status} />
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600 truncate">{dep.user_email}</span>
                      </div>
                      <div className="text-sm font-semibold text-slate-950 font-[family-name:var(--font-mono)] tabular-nums">
                        {formatBdt(dep.amount_bdt)} → {formatUsd(dep.amount_usd, 2)}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        {dep.trx_id ? (
                          <span className="inline-flex items-center gap-1">
                            <span>TrxID:</span>
                            <span className="font-[family-name:var(--font-mono)] text-slate-700">{dep.trx_id}</span>
                            <CopyButton
                              value={dep.trx_id}
                              label="TrxID copied"
                              ariaLabel={`Copy TrxID ${dep.trx_id}`}
                              compact
                            />
                          </span>
                        ) : null}
                        {dep.sender_number ? (
                          <span className="inline-flex items-center gap-1">
                            <span>Sender:</span>
                            <span className="font-[family-name:var(--font-mono)] text-slate-700">{dep.sender_number}</span>
                            <CopyButton
                              value={dep.sender_number}
                              label="Sender number copied"
                              ariaLabel={`Copy sender number ${dep.sender_number}`}
                              compact
                            />
                          </span>
                        ) : null}
                        <span>{dep.admin_note || 'Central TakaPulse checkout invoice'}</span>
                      </div>
                    </div>

                    {dep.status === 'Pending' ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={depositBusyId === dep.id}
                          onClick={() => void handleDepositDecision(dep.id, 'Approved')}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-all whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Approve & Credit</span>
                        </button>
                        <button
                          type="button"
                          disabled={depositBusyId === dep.id}
                          onClick={() => void handleDepositDecision(dep.id, 'Rejected')}
                          className="min-h-[40px] px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 active:scale-[0.98] disabled:opacity-60 text-rose-800 text-xs font-semibold inline-flex items-center gap-1 transition-all whitespace-nowrap"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reject</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 whitespace-nowrap">
                        Reviewed {dep.reviewed_at ? new Date(dep.reviewed_at).toLocaleDateString() : ''}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </section>
        </ScrollReveal>
      )}

      {/* TAB 3: API PROVIDER MANAGER */}
      {activeTab === 'providers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Add New Provider Form */}
          <ScrollReveal className="lg:col-span-5">
            <section className={`${CARD_SURFACE} p-5 sm:p-6`}>
              <h2 className="text-base font-bold text-slate-950 font-[family-name:var(--font-display)] pb-3 mb-4 border-b border-slate-200/80">
                Connect SMM API Provider
              </h2>
              <form onSubmit={handleCreateProvider} className="space-y-3.5">
                <div>
                  <label htmlFor="prov-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    Provider Name
                  </label>
                  <input
                    id="prov-name"
                    type="text"
                    required
                    value={provName}
                    onChange={(e) => setProvName(e.target.value)}
                    placeholder="e.g. GlobalBoost Wholesale"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="prov-url" className="block text-xs font-semibold text-slate-700 mb-1">
                    SMM v2 API URL
                  </label>
                  <input
                    id="prov-url"
                    type="url"
                    required
                    value={provUrl}
                    onChange={(e) => setProvUrl(e.target.value)}
                    placeholder="https://provider.example.com/api/v2"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-300 text-sm font-[family-name:var(--font-mono)] focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="prov-key" className="block text-xs font-semibold text-slate-700 mb-1">
                      Provider API Key
                    </label>
                    <input
                      id="prov-key"
                      type="password"
                      required
                      value={provKey}
                      onChange={(e) => setProvKey(e.target.value)}
                      placeholder="Upstream API key"
                      className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-300 text-sm font-[family-name:var(--font-mono)] focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="prov-markup" className="block text-xs font-semibold text-slate-700 mb-1">
                      Markup %
                    </label>
                    <input
                      id="prov-markup"
                      type="number"
                      min={0}
                      max={500}
                      required
                      value={provMarkup}
                      onChange={(e) => setProvMarkup(e.target.value)}
                      className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-300 text-sm font-[family-name:var(--font-mono)] focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                </div>
                <p className="text-xs text-slate-500">
                  All outbound provider requests enforce a strict 3-second timeout (<span className="font-[family-name:var(--font-mono)]">AbortSignal.timeout(3000)</span>) and SSRF host filtering.
                </p>
                <button
                  type="submit"
                  disabled={provSubmitting}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-all"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>{provSubmitting ? 'Connecting...' : 'Save Provider'}</span>
                </button>
              </form>
            </section>
          </ScrollReveal>

          {/* Connected Providers List */}
          <ScrollReveal delayMs={60} className="lg:col-span-7">
            <section className={`${CARD_SURFACE} overflow-hidden divide-y divide-slate-200/80`}>
              <div className="p-5 border-b border-slate-200/80">
                <h2 className="text-base font-bold text-slate-950 font-[family-name:var(--font-display)]">
                  Connected Providers
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Import upstream catalogs with automatic profit markup and auto-forward incoming customer orders.
                </p>
              </div>
              {(overview?.providers ?? []).length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">No providers connected yet.</div>
              ) : (
                (overview?.providers ?? []).map((prov) => (
                  <div key={prov.id} className="p-5 space-y-3 hover:bg-slate-50/60 transition-colors">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-950">
                          <span>{prov.name}</span>
                          <MicroBadge tone="instant">
                            <span className="font-[family-name:var(--font-mono)]">+{prov.markup_percent}% markup</span>
                          </MicroBadge>
                        </div>
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-xs text-slate-500 font-[family-name:var(--font-mono)] truncate">
                            {prov.api_url}
                          </span>
                          <CopyButton
                            value={prov.api_url}
                            label="Provider API URL copied"
                            ariaLabel={`Copy URL for ${prov.name}`}
                            compact
                          />
                        </div>
                        <div className="text-xs text-slate-600 font-[family-name:var(--font-mono)] tabular-nums">
                          Balance: <strong className="text-slate-950">{formatUsd(prov.balance, 2)}</strong> · Key:{' '}
                          {prov.api_key}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={provBusyId === prov.id}
                          onClick={() => void handleImportServices(prov.id, prov.name)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 active:scale-[0.98] border border-indigo-200 text-indigo-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap"
                        >
                          <DownloadCloud className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{provBusyId === prov.id ? 'Importing...' : 'Import Services'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={provBusyId === prov.id}
                          onClick={() => void handleDeleteProvider(prov.id)}
                          aria-label={`Remove ${prov.name}`}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 active:scale-95 text-slate-500 hover:text-rose-700 transition-all"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </section>
          </ScrollReveal>
        </div>
      )}

      {/* TAB 4: SERVICE UPDATES & ANNOUNCEMENTS */}
      {activeTab === 'updates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Publish Update Form */}
          <ScrollReveal className="lg:col-span-5">
            <section className={`${CARD_SURFACE} p-5 sm:p-6`}>
              <h2 className="text-base font-bold text-slate-950 font-[family-name:var(--font-display)] pb-3 mb-4 border-b border-slate-200/80 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-indigo-600" aria-hidden="true" />
                <span>Publish Service Update</span>
              </h2>
              <form onSubmit={handleCreateAnnouncement} className="space-y-3.5">
                <div>
                  <label htmlFor="ann-title" className="block text-xs font-semibold text-slate-700 mb-1">
                    Headline
                  </label>
                  <input
                    id="ann-title"
                    type="text"
                    required
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="e.g. Instagram Followers Speed Boosted"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ann-cat" className="block text-xs font-semibold text-slate-700 mb-1">
                      Update Type
                    </label>
                    <select
                      id="ann-cat"
                      value={annCategory}
                      onChange={(e) => setAnnCategory(e.target.value as AnnouncementCategory)}
                      className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    >
                      {ANNOUNCEMENT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ann-svc" className="block text-xs font-semibold text-slate-700 mb-1">
                      Service ID (Optional)
                    </label>
                    <input
                      id="ann-svc"
                      type="number"
                      min={1}
                      value={annServiceId}
                      onChange={(e) => setAnnServiceId(e.target.value)}
                      placeholder="e.g. 101"
                      className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-300 text-sm font-[family-name:var(--font-mono)] focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="ann-msg" className="block text-xs font-semibold text-slate-700 mb-1">
                    Update Details
                  </label>
                  <textarea
                    id="ann-msg"
                    required
                    rows={3}
                    value={annMessage}
                    onChange={(e) => setAnnMessage(e.target.value)}
                    placeholder="Share price reductions, fast-running services, or temporary delivery notices."
                    className="w-full p-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={annSubmitting}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-all"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>{annSubmitting ? 'Publishing...' : 'Publish Update'}</span>
                </button>
              </form>
            </section>
          </ScrollReveal>

          {/* Active Announcements List */}
          <ScrollReveal delayMs={60} className="lg:col-span-7">
            <section className={`${CARD_SURFACE} overflow-hidden divide-y divide-slate-200/80`}>
              <div className="p-5 border-b border-slate-200/80">
                <h2 className="text-base font-bold text-slate-950 font-[family-name:var(--font-display)]">
                  Active Customer Announcements
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Shown in the customer Service Updates banner and slide-over drawer.
                </p>
              </div>
              {(overview?.announcements ?? []).length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No active service updates published.
                </div>
              ) : (
                (overview?.announcements ?? []).map((ann) => (
                  <div key={ann.id} className="p-5 flex items-start justify-between gap-4 hover:bg-slate-50/60 transition-colors">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <AnnouncementCategoryLabel category={ann.category} />
                        {ann.service_id ? (
                          <MicroBadge tone="neutral">
                            <span className="font-[family-name:var(--font-mono)]">Service #{ann.service_id}</span>
                          </MicroBadge>
                        ) : null}
                        <span className="text-slate-400 font-[family-name:var(--font-mono)]">
                          {new Date(ann.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-slate-950">{ann.title}</div>
                      <p className="text-xs text-slate-600 leading-relaxed">{ann.message}</p>
                    </div>
                    <button
                      type="button"
                      disabled={annBusyId === ann.id}
                      onClick={() => void handleDeleteAnnouncement(ann.id)}
                      aria-label={`Delete ${ann.title}`}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 active:scale-95 text-slate-500 hover:text-rose-700 transition-all shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </section>
          </ScrollReveal>
        </div>
      )}
    </div>
  );
}
