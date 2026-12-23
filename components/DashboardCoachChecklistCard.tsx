'use client';

import React, { useState } from 'react';
import {
  ArrowRight,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  PinOff,
} from 'lucide-react';
import type { MistakeCoachChecklistItem, MistakeCoachSummary } from '@/lib/daily-tracker';

export interface DashboardCoachChecklistCardProps {
  summary: MistakeCoachSummary;
  checkedIds: string[];
  onToggleItem: (itemId: string) => void;
  onUnpin: () => void;
  onOpenCoachTab: () => void;
}

export function DashboardCoachChecklistCard({
  summary,
  checkedIds,
  onToggleItem,
  onUnpin,
  onOpenCoachTab,
}: DashboardCoachChecklistCardProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const items: MistakeCoachChecklistItem[] = summary.dailyChecklist ?? [];
  if (items.length === 0) return null;

  const checkedSet = new Set(checkedIds);
  const completedCount = items.reduce((acc, item) => acc + (checkedSet.has(item.id) ? 1 : 0), 0);

  return (
    <section
      aria-labelledby="dashboard-coach-checklist-heading"
      data-testid="dashboard-coach-checklist-card"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-[#1A2036]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Brain
              className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0"
              aria-hidden="true"
            />
            <h2
              id="dashboard-coach-checklist-heading"
              className="text-sm font-semibold text-slate-900 dark:text-white truncate"
            >
              Today&apos;s Mistake Checklist
            </h2>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
            {completedCount}/{items.length} checked today
            <span aria-hidden="true"> · </span>
            <span dir="auto">{summary.title}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={onUnpin}
          aria-label="Unpin mistake guard checklist from Dashboard"
          title="Unpin from Dashboard"
          className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#141A30] rounded-lg transition-colors shrink-0"
        >
          <PinOff className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]">
        {items.map((item) => {
          const isChecked = checkedSet.has(item.id);
          const hasDetails = Boolean(item.ifThenCue || item.firstTenSecAction || item.evidence);
          const showDetails = expandedId === item.id;
          return (
            <li key={item.id} className="py-2.5">
              <div className="flex items-start gap-2.5">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={isChecked}
                  onClick={() => onToggleItem(item.id)}
                  className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 ${
                    isChecked
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-slate-300 dark:border-[#323C5C] bg-white dark:bg-[#0B0F1A] hover:border-violet-500'
                  }`}
                >
                  {isChecked && <Check className="w-3 h-3" strokeWidth={2.75} aria-hidden="true" />}
                </button>

                <div className="min-w-0 flex-1">
                  <p
                    dir="auto"
                    className={`text-xs sm:text-[13px] font-medium leading-snug ${
                      isChecked
                        ? 'text-slate-400 dark:text-slate-500 line-through'
                        : 'text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {item.title}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span
                      className={
                        item.riskLevel === 'high'
                          ? 'font-medium text-amber-700 dark:text-amber-400'
                          : 'font-medium text-slate-600 dark:text-slate-300'
                      }
                    >
                      {item.riskLevel === 'high' ? 'High risk' : 'Watch'}
                      {item.recurrenceScore !== undefined ? ` · ${item.recurrenceScore}%` : ''}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.when}</span>
                    {hasDetails && (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => setExpandedId((prev) => (prev === item.id ? null : item.id))}
                          className="inline-flex items-center gap-0.5 text-violet-600 dark:text-violet-400 hover:underline font-medium"
                        >
                          <span>{showDetails ? 'Hide' : 'Why'}</span>
                          {showDetails ? (
                            <ChevronUp className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-3 h-3" aria-hidden="true" />
                          )}
                        </button>
                      </>
                    )}
                  </div>
                  {showDetails && hasDetails && (
                    <div className="mt-2 pt-2 border-t border-slate-100 dark:border-[#1A2036] space-y-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {(item.ifThenCue || item.firstTenSecAction) && (
                        <p dir="auto">
                          {item.ifThenCue && (
                            <>
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                When:{' '}
                              </span>
                              <span>{item.ifThenCue}</span>
                            </>
                          )}
                          {item.ifThenCue && item.firstTenSecAction && (
                            <span aria-hidden="true" className="mx-1 text-slate-400">→</span>
                          )}
                          {item.firstTenSecAction && (
                            <>
                              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                First step:{' '}
                              </span>
                              <span>{item.firstTenSecAction}</span>
                            </>
                          )}
                        </p>
                      )}
                      {item.evidence && (
                        <p dir="auto" className="text-slate-500 dark:text-slate-400">
                          {item.evidence}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-2 pt-2.5 border-t border-slate-100 dark:border-[#1A2036] flex items-center justify-end">
        <button
          type="button"
          onClick={onOpenCoachTab}
          className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline"
        >
          <span>Open Mistake Coach</span>
          <ArrowRight className="w-3 h-3" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
