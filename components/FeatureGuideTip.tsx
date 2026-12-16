'use client';

import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, HelpCircle, X } from 'lucide-react';
import {
  FEATURE_GUIDES,
  getFeatureGuide,
  type FeatureGuideEntry,
  type FeatureGuideId,
} from '@/lib/feature-guides';

interface FeatureGuideTipProps {
  guideId: FeatureGuideId;
  /** Optional alignment for the popover panel */
  align?: 'left' | 'right';
  /** Compact inline label if desired (defaults to tiny ? button) */
  label?: string;
}

export function FeatureGuideTip({
  guideId,
  align = 'left',
  label,
}: FeatureGuideTipProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLSpanElement | null>(null);
  const guide = getFeatureGuide(guideId);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <span ref={wrapperRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-label={`Guide: ${guide.title}`}
        aria-expanded={open}
        title={`Guide: ${guide.title}`}
        className={`inline-flex items-center gap-1 rounded-md text-slate-400 hover:text-violet-600 dark:hover:text-violet-300 hover:bg-violet-500/10 transition-colors cursor-pointer ${
          label ? 'px-1.5 py-0.5 text-[11px] font-medium' : 'p-0.5'
        }`}
      >
        <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {label && <span>{label}</span>}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={guide.title}
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-full mt-1.5 z-50 w-72 sm:w-80 rounded-xl border border-slate-200 dark:border-[#2B334E] bg-white dark:bg-[#13182B] p-3.5 shadow-xl text-left ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-violet-600 dark:text-violet-300">
                {guide.category}
              </p>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {guide.title}
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close guideline"
              className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2540]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
            {guide.shortTip}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-emerald-700 dark:text-emerald-300">Why it helps:</span>{' '}
            {guide.whyItHelps}
          </p>
          <ul className="mt-2.5 space-y-1 border-t border-slate-200/70 dark:border-[#232B45] pt-2">
            {guide.quickSteps.map((step, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 text-xs leading-snug text-slate-600 dark:text-slate-300"
              >
                <span className="font-mono text-[11px] font-semibold text-violet-600 dark:text-violet-300 shrink-0">
                  {idx + 1}.
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </span>
  );
}

const CATEGORIES: readonly FeatureGuideEntry['category'][] = [
  'Backlog & Planning',
  'Efficiency',
  'Achievements',
  'Appearance',
];

export function SettingsGuidelinesCard() {
  const [expandedId, setExpandedId] = useState<FeatureGuideId | null>('pace-calculator');

  return (
    <section
      aria-labelledby="settings-guidelines-heading"
      className="rounded-2xl border border-slate-200/80 dark:border-[#232B45] bg-white/90 dark:bg-[#101526]/90 p-5 shadow-sm"
    >
      <div className="flex items-start gap-3 mb-4">
        <div className="w-9 h-9 rounded-xl bg-violet-500/12 dark:bg-violet-500/15 border border-violet-500/20 flex items-center justify-center shrink-0">
          <BookOpen className="w-4 h-4 text-violet-600 dark:text-violet-300" aria-hidden="true" />
        </div>
        <div>
          <h3
            id="settings-guidelines-heading"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            Quick Guidelines
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            Short cheat-sheets for your planning tools, efficiency shortcuts, achievements, and eye-comfort themes.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {CATEGORIES.map((category) => {
          const items = FEATURE_GUIDES.filter((g) => g.category === category);
          if (items.length === 0) return null;
          return (
            <div key={category} className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                {category}
              </p>
              <div className="rounded-xl border border-slate-200/70 dark:border-[#1E2640] divide-y divide-slate-200/70 dark:divide-[#1E2640] overflow-hidden">
                {items.map((guide) => {
                  const isOpen = expandedId === guide.id;
                  return (
                    <div
                      key={guide.id}
                      className="bg-slate-50/50 dark:bg-[#0D1221]/60"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : guide.id)}
                        aria-expanded={isOpen}
                        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-slate-100/70 dark:hover:bg-[#151C33] transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {guide.title}
                          </p>
                          {!isOpen && (
                            <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                              {guide.shortTip}
                            </p>
                          )}
                        </div>
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                      {isOpen && (
                        <div className="px-3.5 pb-3 pt-0.5 space-y-2">
                          <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                            {guide.shortTip}
                          </p>
                          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                              Why it helps:
                            </span>{' '}
                            {guide.whyItHelps}
                          </p>
                          <ul className="space-y-1 pl-0.5">
                            {guide.quickSteps.map((step, idx) => (
                              <li
                                key={idx}
                                className="flex items-start gap-2 text-xs leading-snug text-slate-600 dark:text-slate-300"
                              >
                                <span className="font-mono text-[11px] font-semibold text-violet-600 dark:text-violet-300 shrink-0">
                                  {idx + 1}.
                                </span>
                                <span>{step}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
