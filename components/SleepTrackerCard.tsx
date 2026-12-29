'use client';

import React, { useMemo } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Moon,
  RotateCcw,
  Sunrise,
} from 'lucide-react';
import {
  computeSleepMetrics,
  formatSignedMinutesCompact,
  formatSleepDuration,
  getCurrentLocalTimeHHMM,
  hasSleepData,
  MAX_SLEEP_NOTE_LEN,
  sanitizeSleepGoalMinutes,
  type SleepEntry,
} from '@/lib/daily-tracker';

interface SleepTrackerCardProps {
  sleep?: SleepEntry;
  dateKey: string;
  sleepGoalMinutes: number;
  compact?: boolean;
  onChangeSleep: (next: SleepEntry | undefined) => void;
  onOpenSleepInsights?: () => void;
}

export function SleepTrackerCard({
  sleep,
  dateKey,
  sleepGoalMinutes,
  compact = false,
  onChangeSleep,
  onOpenSleepInsights,
}: SleepTrackerCardProps) {
  const safeGoal = sanitizeSleepGoalMinutes(sleepGoalMinutes);
  const bedtime = sleep?.bedtime ?? '';
  const wakeTime = sleep?.wakeTime ?? '';
  const note = sleep?.note ?? '';
  const hasAny = hasSleepData(sleep);

  const metrics = useMemo(() => computeSleepMetrics(sleep, dateKey), [sleep, dateKey]);

  const goalRatio =
    metrics.durationMinutes !== null
      ? Math.min(1, Math.max(0.03, metrics.durationMinutes / safeGoal))
      : 0;
  const goalDelta =
    metrics.durationMinutes !== null ? metrics.durationMinutes - safeGoal : null;
  const metGoal = metrics.durationMinutes !== null && metrics.durationMinutes >= safeGoal;

  const updateField = (patch: Partial<SleepEntry>) => {
    const next: SleepEntry = {
      bedtime,
      wakeTime,
      note,
      ...patch,
      updatedAtMs: Date.now(),
    };
    if (!next.bedtime && !next.wakeTime && !next.note.trim()) {
      onChangeSleep(undefined);
    } else {
      onChangeSleep(next);
    }
  };

  const handleSetWakeNow = () => {
    updateField({ wakeTime: getCurrentLocalTimeHHMM() });
  };

  const handleClear = () => {
    onChangeSleep(undefined);
  };

  const bedtimeInputId = compact ? 'sleep-bedtime-dashboard' : 'sleep-bedtime-habits';
  const wakeInputId = compact ? 'sleep-waketime-dashboard' : 'sleep-waketime-habits';
  const noteInputId = compact ? 'sleep-note-dashboard' : 'sleep-note-habits';

  return (
    <section
      aria-labelledby={compact ? 'sleep-heading-dashboard' : 'sleep-heading-habits'}
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Moon className="w-4 h-4 text-indigo-500 shrink-0" aria-hidden="true" />
            <h2
              id={compact ? 'sleep-heading-dashboard' : 'sleep-heading-habits'}
              className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
            >
              Sleep &amp; Wake-Up
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            5% of daily score · Wake between 5:00 and 7:00 AM · Goal {formatSleepDuration(safeGoal)}
          </p>
        </div>

        <div className="flex items-baseline gap-2.5 shrink-0">
          <span
            data-testid={compact ? 'sleep-duration-dashboard' : 'sleep-duration-habits'}
            className={`font-mono text-2xl font-bold tabular-nums leading-none ${
              metrics.durationMinutes === null
                ? 'text-slate-300 dark:text-slate-600'
                : metrics.warning
                  ? 'text-amber-600 dark:text-amber-400'
                  : metGoal
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-indigo-600 dark:text-indigo-400'
            }`}
          >
            {metrics.durationLabel || '—'}
          </span>
          {goalDelta !== null && !metrics.warning && (
            <span
              className={`font-mono text-xs font-medium tabular-nums ${
                metGoal
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {formatSignedMinutesCompact(goalDelta)}
            </span>
          )}
        </div>
      </div>

      {/* Time Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="space-y-1.5">
          <label
            htmlFor={bedtimeInputId}
            className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            <Moon className="w-3.5 h-3.5 text-indigo-500 shrink-0" aria-hidden="true" />
            <span>Bedtime (previous night)</span>
          </label>
          <input
            id={bedtimeInputId}
            data-testid={compact ? 'sleep-bedtime-input-dashboard' : 'sleep-bedtime-input-habits'}
            type="time"
            value={bedtime}
            onChange={(e) => updateField({ bedtime: e.target.value })}
            className="w-full h-10 px-3 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 bg-slate-50/80 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-indigo-500 transition-colors"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={wakeInputId}
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <Sunrise className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
              <span>Wake-up time (today)</span>
            </label>
            <button
              type="button"
              onClick={handleSetWakeNow}
              className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 dark:hover:text-indigo-300 transition-colors whitespace-nowrap shrink-0"
            >
              Set to Now
            </button>
          </div>
          <input
            id={wakeInputId}
            data-testid={compact ? 'sleep-waketime-input-dashboard' : 'sleep-waketime-input-habits'}
            type="time"
            value={wakeTime}
            onChange={(e) => updateField({ wakeTime: e.target.value })}
            className="w-full h-10 px-3 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 bg-slate-50/80 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-indigo-500 transition-colors"
          />
        </div>
      </div>

      {/* Progress Bar vs Daily Goal */}
      <div className="space-y-2">
        <div className="h-1.5 w-full bg-slate-100 dark:bg-[#191F34] rounded-full overflow-hidden">
          <div
            className={`h-full transition-transform duration-200 origin-left ${
              metrics.warning
                ? 'bg-amber-500'
                : metGoal
                  ? 'bg-emerald-500'
                  : 'bg-indigo-500'
            }`}
            style={{ transform: `scaleX(${goalRatio})` }}
          />
        </div>

        {/* Status Metadata (clean unboxed text with separators) */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs">
          <span
            data-testid={compact ? 'sleep-target-status-dashboard' : 'sleep-target-status-habits'}
            className={`inline-flex items-center gap-1.5 font-medium ${
              metrics.wakeTarget.status === 'hit'
                ? 'text-emerald-600 dark:text-emerald-400'
                : metrics.wakeTarget.status === 'unset'
                  ? 'text-slate-500 dark:text-slate-400'
                  : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {metrics.wakeTarget.status === 'hit' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : metrics.wakeTarget.status === 'unset' ? (
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{metrics.wakeTarget.label}</span>
          </span>

          {metrics.resolvedWindowLabel && (
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {metrics.resolvedWindowLabel}
            </span>
          )}
        </div>
      </div>

      {/* Sanity Warning */}
      {metrics.warning && (
        <div
          role="alert"
          className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-200"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" aria-hidden="true" />
          <span>{metrics.warningMessage}</span>
        </div>
      )}

      {/* Optional Note + Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-1 border-t border-slate-100 dark:border-[#1A2036]">
        <label htmlFor={noteInputId} className="sr-only">
          Sleep note
        </label>
        <input
          id={noteInputId}
          type="text"
          dir="auto"
          value={note}
          onChange={(e) => updateField({ note: e.target.value })}
          maxLength={MAX_SLEEP_NOTE_LEN}
          placeholder="Optional note (e.g., woke once, felt rested)"
          className="flex-1 min-w-0 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 bg-slate-50/70 dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45] rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
        />

        <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
          {hasAny && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
          {onOpenSleepInsights && (
            <button
              type="button"
              onClick={onOpenSleepInsights}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 dark:hover:text-indigo-300 transition-colors whitespace-nowrap"
            >
              <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sleep Analytics</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
