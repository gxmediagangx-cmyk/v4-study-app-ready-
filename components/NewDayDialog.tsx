'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CalendarArrowUp, RotateCcw } from 'lucide-react';
import {
  LIMITS,
  resolveNextDayDate,
  type DailyState,
  type DaySummary,
  type NextDayMode,
} from '@/lib/daily-tracker';

interface NewDayDialogProps {
  open: boolean;
  currentState: DailyState;
  summary: DaySummary;
  realTodayKey: string;
  initialMode?: NextDayMode;
  onClose: () => void;
  onConfirm: (options: {
    overrideDayLabel: string;
    carryOverUnfinishedStudy: boolean;
    nextDayMode: NextDayMode;
  }) => Promise<void> | void;
  onDropAndJumpToday: (options: {
    carryOverUnfinishedStudy: boolean;
  }) => Promise<void> | void;
}

function NewDayDialogContent({
  currentState,
  summary,
  realTodayKey,
  initialMode = 'manual',
  onClose,
  onConfirm,
  onDropAndJumpToday,
}: Omit<NewDayDialogProps, 'open'>) {
  const [dayLabel, setDayLabel] = useState(currentState.dayLabel);
  const [carryOver, setCarryOver] = useState(false);
  const [nextDayMode, setNextDayMode] = useState<NextDayMode>(initialMode);
  const [submitting, setSubmitting] = useState(false);

  const unfinishedCount = currentState.studyTasks.filter((t) => !t.completed).length;
  const isBehindToday = currentState.dateKey !== realTodayKey;

  const manualTarget = useMemo(
    () => resolveNextDayDate(currentState.dateKey, 'manual'),
    [currentState.dateKey]
  );
  const autoTarget = useMemo(
    () => resolveNextDayDate(currentState.dateKey, 'auto'),
    [currentState.dateKey]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onConfirm({
        overrideDayLabel: dayLabel.trim() || currentState.dayLabel,
        carryOverUnfinishedStudy: carryOver,
        nextDayMode,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDrop = async () => {
    setSubmitting(true);
    try {
      await onDropAndJumpToday({
        carryOverUnfinishedStudy: carryOver,
      });
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [submitting, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-day-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-6 shadow-xl my-auto">
        <h2 id="new-day-title" className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
          Save Today &amp; Start New Day
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          Your day never resets automatically. Confirm below to archive this record onto your progress graph and step into a fresh day.
        </p>

        <div className="mt-4 p-4 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Record to be saved</p>
          <p className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {summary.summaryText}
          </p>
          {summary.subtasks.total > 0 && (
            <p className="mt-1 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              Subtasks: {summary.subtasks.completed} done · {summary.subtasks.skipped} skipped
              {summary.subtasks.remaining > 0 ? ` · ${summary.subtasks.remaining} left` : ''} ({summary.subtasks.total} total)
            </p>
          )}
          <p className="mt-1 text-xs text-violet-600 dark:text-violet-400 font-medium tabular-nums">
            Overall score: {summary.overallScore}%
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="archive-day-label"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Saved day label
            </label>
            <input
              id="archive-day-label"
              type="text"
              value={dayLabel}
              onChange={(e) => setDayLabel(e.target.value)}
              maxLength={LIMITS.MAX_DAY_LABEL_LEN}
              className="mt-1.5 w-full px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-[#12172B] border border-slate-300 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Next day date
            </p>
            <div
              role="group"
              aria-label="Next day date mode"
              className="mt-1.5 grid grid-cols-2 gap-2"
            >
              <button
                type="button"
                onClick={() => setNextDayMode('manual')}
                aria-pressed={nextDayMode === 'manual'}
                className={`p-2.5 rounded-lg border text-left transition-colors ${
                  nextDayMode === 'manual'
                    ? 'border-violet-500 bg-violet-500/10 text-violet-700 dark:text-violet-200'
                    : 'border-slate-200 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#12172B] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <CalendarArrowUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Manual (+1 day)</span>
                </div>
                <p className="mt-0.5 font-mono text-[11px] opacity-85 truncate">
                  {manualTarget.dayLabel}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setNextDayMode('auto')}
                aria-pressed={nextDayMode === 'auto'}
                className={`p-2.5 rounded-lg border text-left transition-colors ${
                  nextDayMode === 'auto'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                    : 'border-slate-200 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#12172B] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Auto (Today)</span>
                </div>
                <p className="mt-0.5 font-mono text-[11px] opacity-85 truncate">
                  {autoTarget.dayLabel}
                </p>
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {nextDayMode === 'manual'
                ? `Moves forward +1 day to ${manualTarget.dayLabel}—keeps your days in order even when studying overnight.`
                : `Snaps straight to today's real calendar date (${autoTarget.dayLabel}).`}
            </p>
          </div>

          {unfinishedCount > 0 && (
            <label className="flex items-start gap-3 cursor-pointer py-1">
              <input
                type="checkbox"
                checked={carryOver}
                onChange={(e) => setCarryOver(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-violet-500"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                Carry over {unfinishedCount} unfinished study{' '}
                {unfinishedCount === 1 ? 'task' : 'tasks'} (with subjects &amp; subtasks) into the new day
              </span>
            </label>
          )}

          {isBehindToday && (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-2">
              <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                Fell behind for a while? You can discard this stale day without adding it to your progress graph and jump straight to today.
              </p>
              <button
                type="button"
                onClick={handleDrop}
                disabled={submitting}
                className="w-full px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 rounded-md transition-colors disabled:opacity-60"
              >
                Drop this day &amp; Jump to Today ({autoTarget.dayLabel})
              </button>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] hover:bg-slate-50 dark:hover:bg-[#1A2036] rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-60 rounded-lg transition-colors"
            >
              {submitting ? 'Saving...' : 'Save & Start New Day'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function NewDayDialog({ open, ...props }: NewDayDialogProps) {
  if (!open) return null;
  return (
    <NewDayDialogContent
      key={`${props.currentState.dateKey}_${props.initialMode ?? 'manual'}`}
      {...props}
    />
  );
}
