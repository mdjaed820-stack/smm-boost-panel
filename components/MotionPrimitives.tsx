'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, Copy, SearchX } from 'lucide-react';
import { useToast } from '@/components/ToastProvider';

/**
 * Shared polished surface card class:
 * rounded-2xl, subtle layered border highlight, soft depth shadow, crisp hover lift.
 */
export const CARD_SURFACE =
  'bg-white border border-slate-200/90 ring-1 ring-inset ring-white/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]';

export const CARD_INTERACTIVE =
  'bg-white border border-slate-200/90 ring-1 ring-inset ring-white/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)] hover:border-indigo-200/90 hover:shadow-[0_4px_14px_rgba(79,70,229,0.08),0_12px_28px_-12px_rgba(15,23,42,0.12)] transition-[transform,box-shadow,border-color] duration-200 ease-out';

/**
 * Bidirectional GPU-only (transform + opacity) IntersectionObserver scroll-reveal.
 * Gently glides into place when scrolling down AND re-settles smoothly when scrolling back up.
 * Respects `prefers-reduced-motion`.
 */
export function ScrollReveal({
  children,
  className = '',
  delayMs = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<'visible' | 'below' | 'above'>('visible');
  const [reducedMotion, setReducedMotion] = useState(false);

  const clampedDelay = Math.min(180, Math.max(0, delayMs));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) {
      setReducedMotion(true);
      setPhase('visible');
      return;
    }

    const el = ref.current;
    if (!el) return;

    // Set initial offscreen state only if actually outside viewport
    const initialRect = el.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    if (initialRect.top > vh * 0.98) {
      setPhase('below');
    } else if (initialRect.bottom < 0) {
      setPhase('above');
    } else {
      setPhase('visible');
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setPhase('visible');
          } else {
            const top = entry.boundingClientRect.top;
            setPhase(top < 0 ? 'above' : 'below');
          }
        }
      },
      {
        threshold: 0.04,
        rootMargin: '0px 0px -24px 0px',
      }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  if (reducedMotion) {
    return <div className={className}>{children}</div>;
  }

  const transformValue =
    phase === 'visible'
      ? 'translate3d(0, 0, 0)'
      : phase === 'below'
        ? 'translate3d(0, 14px, 0)'
        : 'translate3d(0, -10px, 0)';

  return (
    <div
      ref={ref}
      style={{
        transform: transformValue,
        opacity: phase === 'visible' ? 1 : 0.01,
        transition: `transform 360ms cubic-bezier(0.16, 1, 0.3, 1) ${phase === 'visible' ? clampedDelay : 0}ms, opacity 320ms ease-out ${phase === 'visible' ? clampedDelay : 0}ms`,
        willChange: 'transform, opacity',
      }}
      className={className}
    >
      {children}
    </div>
  );
}

/**
 * Smooth 60fps requestAnimationFrame counter on first view.
 */
export function AnimatedCounter({
  value,
  format,
  className = '',
}: {
  value: number;
  format: (n: number) => string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [displayValue, setDisplayValue] = useState(value);
  const hasAnimatedRef = useRef(false);
  const lastTargetRef = useRef(value);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplayValue(value);
      lastTargetRef.current = value;
      return;
    }

    const runAnimation = (from: number, to: number) => {
      const duration = 560;
      const start = performance.now();
      let rafId = 0;

      const tick = (now: number) => {
        const elapsed = now - start;
        const t = Math.min(1, elapsed / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const current = from + (to - from) * eased;
        setDisplayValue(current);
        if (t < 1) {
          rafId = requestAnimationFrame(tick);
        } else {
          setDisplayValue(to);
          lastTargetRef.current = to;
        }
      };

      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    };

    if (hasAnimatedRef.current) {
      if (lastTargetRef.current !== value) {
        return runAnimation(lastTargetRef.current, value);
      }
      return;
    }

    const el = ref.current;
    if (!el) return;

    let cancelAnim: (() => void) | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !hasAnimatedRef.current) {
          hasAnimatedRef.current = true;
          cancelAnim = runAnimation(0, value);
          observer.disconnect();
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      if (cancelAnim) cancelAnim();
    };
  }, [value]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {format(displayValue)}
    </span>
  );
}

/**
 * Refined micro-badge for Instant, Popular, Verified, Live, Drip-Feed, Refill.
 */
export type MicroBadgeTone = 'instant' | 'popular' | 'verified' | 'live' | 'neutral';

const BADGE_STYLES: Record<MicroBadgeTone, string> = {
  instant: 'bg-indigo-50 text-indigo-700 ring-indigo-200/80',
  popular: 'bg-violet-50 text-violet-700 ring-violet-200/80',
  verified: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  live: 'bg-emerald-50 text-emerald-800 ring-emerald-200/90',
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200/80',
};

export function MicroBadge({
  children,
  tone = 'instant',
  className = '',
}: {
  children: React.ReactNode;
  tone?: MicroBadgeTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tracking-tight ring-1 ring-inset whitespace-nowrap shrink-0 ${BADGE_STYLES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/**
 * Subtle Live Activity / Status Indicator with pulsing dot.
 */
export function LivePulseDot({
  label,
  tone = 'emerald',
  className = '',
}: {
  label?: string;
  tone?: 'emerald' | 'indigo';
  className?: string;
}) {
  const pingClass = tone === 'emerald' ? 'bg-emerald-400' : 'bg-indigo-400';
  const dotClass = tone === 'emerald' ? 'bg-emerald-500' : 'bg-indigo-600';
  const textClass = tone === 'emerald' ? 'text-emerald-700' : 'text-indigo-700';

  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${className}`}>
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        <span
          className={`motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full opacity-70 ${pingClass}`}
        />
        <span className={`relative inline-flex rounded-full h-2 w-2 ${dotClass}`} />
      </span>
      {label ? <span className={`text-[11px] font-semibold ${textClass}`}>{label}</span> : null}
    </span>
  );
}

/**
 * One-Click Copy button with inline checkmark feedback + global toast.
 */
export function CopyButton({
  value,
  label = 'Copied to clipboard',
  compact = false,
  buttonText,
  ariaLabel,
  className = '',
}: {
  value: string;
  label?: string;
  compact?: boolean;
  buttonText?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      showToast(label, 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('Unable to copy automatically', 'error');
    }
  };

  if (compact) {
    return (
      <button
        type="button"
        onClick={(e) => void handleCopy(e)}
        aria-label={ariaLabel || `Copy ${value}`}
        title={copied ? 'Copied' : 'Copy'}
        className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 active:scale-95 transition-all shrink-0 ${className}`}
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
        ) : (
          <Copy className="w-3 h-3" aria-hidden="true" />
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => void handleCopy(e)}
      aria-label={ariaLabel || buttonText || 'Copy'}
      className={`min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 active:scale-[0.98] text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${className}`}
    >
      {copied ? (
        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
      ) : (
        <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
      )}
      <span>{copied ? 'Copied' : buttonText || 'Copy'}</span>
    </button>
  );
}

/**
 * Instant search term highlighter for Quick Search results.
 */
export function HighlightText({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'ig');
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark
            key={idx}
            className="bg-indigo-100 text-indigo-950 rounded px-0.5 font-semibold"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

/**
 * Floating Scroll-to-Top button with circular SVG scroll progress ring.
 * GPU-only opacity & transform transitions, passive scroll listener.
 */
export function ScrollToTopRing() {
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let ticking = false;
    const update = () => {
      ticking = false;
      const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      const docHeight =
        document.documentElement.scrollHeight - document.documentElement.clientHeight;
      const pct = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 0;
      setProgress(pct);
      setVisible(scrollTop > 220);
    };

    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const radius = 19;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const scrollToTop = () => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
  };

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label="Scroll to top"
      title="Back to top"
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(0, 12px, 0) scale(0.9)',
        pointerEvents: visible ? 'auto' : 'none',
        transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease-out',
      }}
      className="fixed bottom-5 right-5 z-40 w-12 h-12 rounded-full bg-white/95 backdrop-blur-md shadow-lg shadow-indigo-950/10 border border-slate-200/90 hover:border-indigo-300 active:scale-95 flex items-center justify-center text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
    >
      <svg
        className="absolute inset-0 w-full h-full -rotate-90"
        viewBox="0 0 44 44"
        aria-hidden="true"
      >
        <circle
          cx="22"
          cy="22"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          className="text-slate-100"
        />
        <circle
          cx="22"
          cy="22"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="text-indigo-600"
        />
      </svg>
      <ArrowUp className="w-4 h-4 relative z-10" aria-hidden="true" />
    </button>
  );
}

/**
 * Clean Empty State Illustration Card for search/filter misses.
 */
export function EmptyStateCard({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="p-10 sm:p-12 text-center flex flex-col items-center justify-center space-y-3">
      <div className="relative w-14 h-14 rounded-2xl bg-indigo-50/90 ring-1 ring-inset ring-indigo-100 flex items-center justify-center text-indigo-600 shadow-xs">
        <SearchX className="w-6 h-6" aria-hidden="true" />
      </div>
      <div className="space-y-1 max-w-sm">
        <p className="text-sm font-bold text-slate-950 font-[family-name:var(--font-display)]">
          {title}
        </p>
        <p className="text-xs text-slate-500 leading-relaxed">{description}</p>
      </div>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 min-h-[38px] px-4 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 active:scale-[0.98] text-indigo-700 text-xs font-semibold transition-all"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
