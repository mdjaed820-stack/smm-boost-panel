'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Bell,
  ChevronRight,
  Code2,
  Crown,
  Layers,
  ListChecks,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { usePanel } from '@/components/PanelProvider';
import {
  AnnouncementCategoryLabel,
  ServiceUpdatesDrawer,
} from '@/components/ServiceUpdatesDrawer';
import { LivePulseDot, ScrollToTopRing } from '@/components/MotionPrimitives';

const SIDEBAR_ITEMS = [
  {
    href: '/',
    label: 'New Order',
    icon: PlusCircle,
    match: (p: string) => p === '/' || p === '/dashboard',
  },
  {
    href: '/orders',
    label: 'Orders History',
    icon: ListChecks,
    match: (p: string) => p.startsWith('/orders'),
  },
  {
    href: '/add-funds',
    label: 'Add Funds',
    icon: Wallet,
    match: (p: string) => p.startsWith('/add-funds'),
  },
  {
    href: '/services',
    label: 'Services List',
    icon: Layers,
    match: (p: string) => p.startsWith('/services'),
  },
  {
    href: '/api',
    label: 'API Docs',
    icon: Code2,
    match: (p: string) => p === '/api' || p.startsWith('/api-docs'),
  },
  {
    href: '/admin',
    label: 'Admin Workspace',
    icon: ShieldCheck,
    match: (p: string) => p.startsWith('/admin'),
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const { data, setUpdatesOpen } = usePanel();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(() => {
          ticking = false;
          setScrolled((window.scrollY || document.documentElement.scrollTop || 0) > 14);
        });
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const balance = data?.user.balance_usd ?? 0;
  const tierInfo = data?.tierInfo;
  const announcements = data?.announcements ?? [];
  const latestUpdate = announcements[0] ?? null;
  const activeNav = SIDEBAR_ITEMS.find((item) => item.match(pathname)) ?? SIDEBAR_ITEMS[0];

  const tierText = tierInfo
    ? tierInfo.discountPercent > 0
      ? `${tierInfo.tier} · ${tierInfo.discountPercent}% Off`
      : `${tierInfo.tier} Tier`
    : 'Member Tier';

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-slate-50 text-slate-900 flex">
      {/* Desktop Collapsible Left Sidebar */}
      <aside
        aria-label="Sidebar navigation"
        className={`hidden lg:flex lg:flex-col shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        {/* Sidebar Brand & Collapse Toggle */}
        <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <Link
            href="/"
            className="flex items-center gap-2.5 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 rounded"
          >
            <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white text-xs font-bold font-[family-name:var(--font-display)] flex items-center justify-center shrink-0">
              BG
            </span>
            {!collapsed && (
              <span className="text-base font-bold tracking-tight text-slate-950 font-[family-name:var(--font-display)] whitespace-nowrap truncate">
                BoostGrid
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="w-8 h-8 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 active:scale-95 flex items-center justify-center shrink-0 transition-all"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {SIDEBAR_ITEMS.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={`min-h-[42px] px-3 py-2 rounded-xl flex items-center gap-3 text-sm active:scale-[0.98] transition-all whitespace-nowrap ${
                  collapsed ? 'justify-center px-0' : ''
                } ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 font-semibold ring-1 ring-inset ring-indigo-100/90 shadow-2xs'
                    : 'text-slate-600 font-medium hover:bg-slate-100/80 hover:text-slate-950'
                }`}
              >
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-indigo-600' : 'text-slate-500'}`}
                  aria-hidden="true"
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Bottom Account & Balance Footer */}
        <div className="p-3 border-t border-slate-200 shrink-0">
          {collapsed ? (
            <Link
              href="/add-funds"
              title={`Balance $${balance.toFixed(2)} — ${tierText}`}
              className="w-full min-h-[40px] rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 active:scale-95 flex items-center justify-center transition-all"
            >
              <Wallet className="w-4 h-4" aria-hidden="true" />
            </Link>
          ) : (
            <div className="p-3.5 rounded-2xl bg-slate-50/90 border border-slate-200/90 shadow-2xs space-y-2.5">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {data?.user.name || 'Reseller Account'}
                  </div>
                  <LivePulseDot tone="emerald" />
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {data?.user.email || 'Loading...'}
                </div>
                <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 ring-1 ring-inset ring-indigo-100 text-[11px] font-semibold text-indigo-700">
                  <Crown className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{tierText}</span>
                </div>
              </div>
              <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-950 font-[family-name:var(--font-mono)] tabular-nums">
                  ${balance.toFixed(2)}
                </span>
                <Link
                  href="/add-funds"
                  className="text-xs font-semibold text-indigo-700 hover:text-indigo-800 hover:underline active:scale-[0.98] transition-all whitespace-nowrap"
                >
                  Top up
                </Link>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Hamburger Slide-Out Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
              aria-hidden="true"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Mobile navigation menu"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-72 max-w-[84vw] h-full bg-white border-r border-slate-200 shadow-xl flex flex-col"
            >
              <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <Link
                  href="/"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2.5 min-w-0"
                >
                  <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white text-xs font-bold font-[family-name:var(--font-display)] flex items-center justify-center shrink-0">
                    BG
                  </span>
                  <span className="text-base font-bold tracking-tight text-slate-950 font-[family-name:var(--font-display)] whitespace-nowrap">
                    BoostGrid
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-950 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
                {SIDEBAR_ITEMS.map((item) => {
                  const active = item.match(pathname);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`min-h-[46px] px-3.5 py-2.5 rounded-lg flex items-center gap-3 text-sm transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-indigo-50 text-indigo-700 font-semibold'
                          : 'text-slate-700 font-medium hover:bg-slate-100 hover:text-slate-950'
                      }`}
                    >
                      <Icon
                        className={`w-5 h-5 shrink-0 ${active ? 'text-indigo-600' : 'text-slate-500'}`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </nav>

              <div className="p-4 border-t border-slate-200 bg-slate-50 shrink-0 space-y-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-950 truncate">
                    {data?.user.name || 'Reseller Account'}
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    {data?.user.email || ''}
                  </div>
                  <div className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700">
                    <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{tierText}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                  <span className="text-sm font-bold text-slate-950 font-[family-name:var(--font-mono)] tabular-nums">
                    ${balance.toFixed(2)}
                  </span>
                  <Link
                    href="/add-funds"
                    onClick={() => setMobileOpen(false)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold flex items-center whitespace-nowrap"
                  >
                    Add Funds
                  </Link>
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Smart Sticky Top Bar (Compacts & Gains Frosted Surface on Scroll) */}
        <header
          className={`sticky top-0 z-30 shrink-0 border-b transition-[height,background-color,box-shadow,border-color] duration-200 ease-out ${
            scrolled
              ? 'h-12 bg-white/85 backdrop-blur-xl border-slate-200/80 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.14)]'
              : 'h-14 bg-white/95 backdrop-blur-md border-slate-200'
          }`}
        >
          <div className="h-full max-w-6xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden min-h-[40px] min-w-[40px] -ml-2 flex items-center justify-center rounded-xl text-slate-700 hover:text-slate-950 hover:bg-slate-100 active:scale-95 transition-all shrink-0"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
              </button>
              <div className="flex items-center gap-2 min-w-0">
                <span className="hidden sm:inline text-xs text-slate-400 whitespace-nowrap">BoostGrid</span>
                <span className="hidden sm:inline text-xs text-slate-300" aria-hidden="true">/</span>
                <span className="text-sm sm:text-base font-bold text-slate-950 font-[family-name:var(--font-display)] truncate">
                  {activeNav.label}
                </span>
                <span className="hidden md:inline-flex items-center ml-1.5 pl-2.5 border-l border-slate-200">
                  <LivePulseDot label="Instant Delivery" tone="emerald" />
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setUpdatesOpen(true)}
                aria-label={`Open service updates (${announcements.length})`}
                className={`px-2.5 sm:px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 active:scale-[0.98] text-slate-700 hover:text-slate-950 text-xs font-medium transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  scrolled ? 'min-h-[34px] py-1.5' : 'min-h-[40px] py-2'
                }`}
              >
                <Bell className="w-4 h-4 text-indigo-600 shrink-0" aria-hidden="true" />
                <span className="hidden md:inline">Updates</span>
                {announcements.length > 0 && (
                  <span className="font-[family-name:var(--font-mono)] tabular-nums text-[11px] font-semibold text-indigo-700">
                    ({announcements.length})
                  </span>
                )}
              </button>

              <Link
                href="/add-funds"
                className={`px-3 sm:px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white text-xs sm:text-sm font-semibold shadow-xs transition-all flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${
                  scrolled ? 'min-h-[34px] py-1.5' : 'min-h-[40px] py-2'
                }`}
              >
                <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="font-[family-name:var(--font-mono)] tabular-nums">${balance.toFixed(2)}</span>
                <span className="hidden sm:inline">· Add Funds</span>
              </Link>
            </div>
          </div>
        </header>

        {/* Compact Service Updates Banner */}
        {latestUpdate && !bannerDismissed && !pathname.startsWith('/admin') && (
          <div className="border-b border-indigo-100 bg-indigo-50/70">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setUpdatesOpen(true)}
                className="flex items-center gap-2 min-w-0 flex-1 text-left group"
              >
                <AnnouncementCategoryLabel category={latestUpdate.category} />
                <span className="text-slate-300 hidden sm:inline" aria-hidden="true">·</span>
                <span className="text-xs font-medium text-slate-800 group-hover:text-indigo-800 truncate">
                  {latestUpdate.title}
                </span>
                <span className="hidden sm:inline-flex items-center gap-0.5 text-xs font-semibold text-indigo-700 group-hover:underline whitespace-nowrap shrink-0 ml-1">
                  <span>All updates ({announcements.length})</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </button>
              <button
                type="button"
                onClick={() => setBannerDismissed(true)}
                aria-label="Dismiss announcement banner"
                className="w-7 h-7 rounded-md text-slate-400 hover:text-slate-700 hover:bg-indigo-100/70 flex items-center justify-center shrink-0 transition-colors"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Page Viewport */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 min-w-0">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="min-w-0"
          >
            {children}
          </motion.div>
        </main>

        {/* Subtle Footer */}
        <footer className="border-t border-slate-200 bg-white mt-auto">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
            <span>BoostGrid SMM Panel · Social Media Growth & Reseller Store</span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <Link href="/services" className="hover:text-slate-900 transition-colors">
                Services
              </Link>
              <Link href="/add-funds" className="hover:text-slate-900 transition-colors">
                Add Funds
              </Link>
              <Link href="/api" className="hover:text-slate-900 transition-colors">
                API Docs
              </Link>
              <Link href="/admin" className="hover:text-slate-900 transition-colors">
                Admin
              </Link>
            </div>
          </div>
        </footer>
      </div>

      {/* Slide-Over Service Updates Drawer */}
      <ServiceUpdatesDrawer />

      {/* Floating Scroll-to-Top Button with Circular Progress Ring */}
      <ScrollToTopRing />
    </div>
  );
}
