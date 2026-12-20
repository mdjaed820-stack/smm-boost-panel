'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  Megaphone,
  Sparkles,
  TrendingDown,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { usePanel } from '@/components/PanelProvider';
import { LivePulseDot } from '@/components/MotionPrimitives';
import type { AnnouncementCategory } from '@/worker/types';

const CATEGORY_FILTERS: Array<'All' | AnnouncementCategory> = [
  'All',
  'Fast Running',
  'Price Drop',
  'New Service',
  'Notice',
];

export function AnnouncementCategoryLabel({ category }: { category: AnnouncementCategory }) {
  if (category === 'Price Drop') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 ring-1 ring-inset ring-emerald-200/80 text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
        <TrendingDown className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>Price Drop</span>
      </span>
    );
  }
  if (category === 'Fast Running') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-50 ring-1 ring-inset ring-indigo-200/80 text-[11px] font-semibold text-indigo-700 whitespace-nowrap">
        <Zap className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>Fast Running</span>
      </span>
    );
  }
  if (category === 'New Service') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-50 ring-1 ring-inset ring-violet-200/80 text-[11px] font-semibold text-violet-700 whitespace-nowrap">
        <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>New Service</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 ring-1 ring-inset ring-amber-200/80 text-[11px] font-semibold text-amber-700 whitespace-nowrap">
      <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>Notice</span>
    </span>
  );
}

export function ServiceUpdatesDrawer() {
  const { data, updatesOpen, setUpdatesOpen } = usePanel();
  const [filter, setFilter] = useState<'All' | AnnouncementCategory>('All');

  useEffect(() => {
    if (!updatesOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUpdatesOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [updatesOpen, setUpdatesOpen]);

  const announcements = data?.announcements ?? [];
  const filtered = useMemo(() => {
    if (filter === 'All') return announcements;
    return announcements.filter((a) => a.category === filter);
  }, [announcements, filter]);

  return (
    <AnimatePresence>
      {updatesOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setUpdatesOpen(false)}
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs"
            aria-hidden="true"
          />

          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Service updates and announcements"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md h-full bg-white border-l border-slate-200 shadow-2xl flex flex-col"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 ring-1 ring-inset ring-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <Megaphone className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-slate-950 font-[family-name:var(--font-display)] truncate">
                      Service Updates
                    </h2>
                    <LivePulseDot tone="emerald" />
                  </div>
                  <p className="text-xs text-slate-500 truncate">
                    Speed highlights, price drops, and delivery notices
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUpdatesOpen(false)}
                aria-label="Close service updates"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-950 hover:bg-slate-100 active:scale-95 transition-all shrink-0"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Category Filter Bar */}
            <div className="px-5 py-3 border-b border-slate-200/90 bg-slate-50/80 flex flex-wrap gap-1.5 shrink-0">
              {CATEGORY_FILTERS.map((cat) => {
                const active = filter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFilter(cat)}
                    className={`min-h-[32px] px-3 py-1 rounded-xl text-xs font-medium transition-all active:scale-[0.98] whitespace-nowrap ${
                      active
                        ? 'bg-indigo-600 text-white font-semibold shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            {/* Updates Feed */}
            <div className="flex-1 overflow-y-auto bg-slate-50/50 p-4 space-y-3">
              {filtered.length === 0 ? (
                <div className="p-8 rounded-2xl bg-white border border-slate-200/90 shadow-xs text-center space-y-1.5">
                  <p className="text-sm font-semibold text-slate-900">No updates in this category</p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    All services are running smoothly under normal delivery speeds.
                  </p>
                </div>
              ) : (
                filtered.map((item) => (
                  <article
                    key={item.id}
                    className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/90 ring-1 ring-inset ring-white/80 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-14px_rgba(15,23,42,0.1)] hover:border-indigo-200/90 transition-[border-color,box-shadow] duration-200 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <AnnouncementCategoryLabel category={item.category} />
                      <time className="text-[11px] text-slate-400 font-[family-name:var(--font-mono)] tabular-nums whitespace-nowrap">
                        {new Date(item.created_at).toLocaleDateString()}
                      </time>
                    </div>
                    <h3 className="text-sm font-bold text-slate-950 leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {item.message}
                    </p>
                    {item.service_id ? (
                      <div className="pt-1">
                        <Link
                          href={`/?service=${item.service_id}`}
                          onClick={() => setUpdatesOpen(false)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 ring-1 ring-inset ring-indigo-100 active:scale-[0.98] text-xs font-semibold text-indigo-700 hover:text-indigo-800 transition-all"
                        >
                          <span>Order Service #{item.service_id}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    ) : null}
                  </article>
                ))
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200/90 bg-white flex items-center justify-between gap-3 shrink-0">
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <LivePulseDot tone="emerald" />
                <span>
                  {announcements.length} active {announcements.length === 1 ? 'update' : 'updates'}
                </span>
              </span>
              <Link
                href="/services"
                onClick={() => setUpdatesOpen(false)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-800 hover:underline active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <span>View full catalog</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
