'use client';

import React from 'react';
import { AlertCircle, CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';
import type { DepositStatus, OrderStatus } from '@/worker/types';

export function OrderStatusText({ status }: { status: OrderStatus }) {
  switch (status) {
    case 'Completed':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 ring-1 ring-inset ring-emerald-500/30 text-[11px] font-semibold text-emerald-300 whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Completed</span>
        </span>
      );
    case 'In Progress':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-500/15 ring-1 ring-inset ring-indigo-500/30 text-[11px] font-semibold text-indigo-300 whitespace-nowrap">
          <Loader2 className="w-3 h-3 shrink-0 animate-spin" aria-hidden="true" />
          <span>In Progress</span>
        </span>
      );
    case 'Partial':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-500/15 ring-1 ring-inset ring-violet-500/30 text-[11px] font-semibold text-violet-300 whitespace-nowrap">
          <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Partial</span>
        </span>
      );
    case 'Canceled':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/15 ring-1 ring-inset ring-rose-500/30 text-[11px] font-semibold text-rose-300 whitespace-nowrap">
          <XCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Canceled</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 ring-1 ring-inset ring-amber-500/30 text-[11px] font-semibold text-amber-300 whitespace-nowrap">
          <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Pending</span>
        </span>
      );
  }
}

export function DepositStatusText({ status }: { status: DepositStatus }) {
  if (status === 'Approved') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 ring-1 ring-inset ring-emerald-500/30 text-[11px] font-semibold text-emerald-300 whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>Live / Paid</span>
      </span>
    );
  }
  if (status === 'Rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/15 ring-1 ring-inset ring-rose-500/30 text-[11px] font-semibold text-rose-300 whitespace-nowrap">
        <XCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>Failed</span>
      </span>
    );
  }
  if (status === 'Expired') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.06] ring-1 ring-inset ring-white/15 text-[11px] font-semibold text-zinc-400 whitespace-nowrap">
        <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>Expired</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 ring-1 ring-inset ring-amber-500/30 text-[11px] font-semibold text-amber-300 whitespace-nowrap">
      <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>Pending</span>
    </span>
  );
}
