'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Calculator,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Clock,
  FastForward,
  Zap,
} from 'lucide-react';
import {
  addDaysToDateKey,
  computeBacklogPacePlan,
  diffDateKeysInDays,
  forecastScheduledBacklogJobs,
  formatBacklogMinutes,
  getFridayToThursdayWeekBounds,
  getLocalDateKey,
  groupForecastsIntoBatches,
  loadDismissedScheduleJobIds,
  type BacklogJob,
  type ForecastedBatch,
  type WeeklyScheduleEvent,
} from '@/lib/daily-tracker';
import { FeatureGuideTip } from './FeatureGuideTip';

const DAILY_CAP_STORAGE_KEY = 'ruvo_backlog_daily_cap_min_v1';
const DAILY_CAP_OPTIONS = [
  { label: 'No cap', minutes: 0 },
  { label: '2h / day', minutes: 120 },
  { label: '3h / day', minutes: 180 },
  { label: '4h / day', minutes: 240 },
  { label: '5h / day', minutes: 300 },
  { label: '6h / day', minutes: 360 },
  { label: '8h / day', minutes: 480 },
] as const;

interface BacklogPaceSectionProps {
  jobs: BacklogJob[];
  scheduleEvents: WeeklyScheduleEvent[];
  activeDateKey: string;
  targetDateKey: string;
  includeBonus: boolean;
  onChangeTargetDateKey: (next: string) => void;
  onChangeIncludeBonus: (next: boolean) => void;
  onStartScheduledBatchEarly?: (batch: ForecastedBatch) => void;
  onOpenCalendar?: () => void;
}

function formatShortDate(dateKey: string): string {
  const d = addDaysToDateKey(dateKey, 0);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
  });
}

function formatLongShortDate(dateKey: string): string {
  const d = addDaysToDateKey(dateKey, 0);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function BacklogPaceSection({
  jobs,
  scheduleEvents,
  activeDateKey,
  targetDateKey,
  includeBonus,
  onChangeTargetDateKey,
  onChangeIncludeBonus,
  onStartScheduledBatchEarly,
  onOpenCalendar,
}: BacklogPaceSectionProps) {
  const [inputMode, setInputMode] = useState<'date' | 'days'>('date');
  const [showPlan, setShowPlan] = useState(false);
  const [dailyCapMinutes, setDailyCapMinutes] = useState<number>(() => {
    if (typeof window === 'undefined') return 300;
    try {
      const raw = window.localStorage.getItem(DAILY_CAP_STORAGE_KEY);
      if (raw === null) return 300;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 300;
    } catch {
      return 300;
    }
  });

  const handleDailyCapChange = (minutes: number) => {
    setDailyCapMinutes(minutes);
    try {
      window.localStorage.setItem(DAILY_CAP_STORAGE_KEY, String(minutes));
    } catch {
      // Ignore storage quota issues.
    }
  };

  const effectiveTargetDateKey = useMemo(() => {
    if (targetDateKey && targetDateKey >= activeDateKey) return targetDateKey;
    return getLocalDateKey(addDaysToDateKey(activeDateKey, 13));
  }, [targetDateKey, activeDateKey]);

  const daysCount = useMemo(
    () => Math.max(1, diffDateKeysInDays(activeDateKey, effectiveTargetDateKey) + 1),
    [activeDateKey, effectiveTargetDateKey]
  );

  const pacePlan = useMemo(
    () =>
      computeBacklogPacePlan(
        jobs,
        scheduleEvents,
        activeDateKey,
        effectiveTargetDateKey,
        { includeBonus }
      ),
    [jobs, scheduleEvents, activeDateKey, effectiveTargetDateKey, includeBonus]
  );

  const comingThisWeekBatches = useMemo(() => {
    const { endDateKey } = getFridayToThursdayWeekBounds(activeDateKey);
    const tomorrow = getLocalDateKey(addDaysToDateKey(activeDateKey, 1));
    if (tomorrow > endDateKey) return [];
    const forecasts = forecastScheduledBacklogJobs(
      scheduleEvents,
      jobs,
      tomorrow,
      endDateKey,
      loadDismissedScheduleJobIds()
    ).filter((f) => includeBonus || !f.isBonus);
    return groupForecastsIntoBatches(forecasts);
  }, [scheduleEvents, jobs, activeDateKey, includeBonus]);

  const handleDaysChange = (raw: string) => {
    const parsed = Math.max(1, Math.min(365, Math.floor(Number(raw) || 1)));
    const nextDate = getLocalDateKey(addDaysToDateKey(activeDateKey, parsed - 1));
    onChangeTargetDateKey(nextDate);
  };

  const excludedBonusTotal =
    pacePlan.bonusExcludedOpenCount + pacePlan.bonusExcludedIncomingCount;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.45fr)_minmax(280px,1fr)] gap-3">
        {/* Backlog Pace Calculator */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#13111E] p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-violet-500/15 border border-violet-500/25 flex items-center justify-center shrink-0">
                <Calculator className="w-4 h-4 text-violet-500" />
              </div>
              <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                Backlog Pace Calculator
              </span>
              <FeatureGuideTip guideId="pace-calculator" />
            </div>

            <button
              type="button"
              onClick={() => setShowPlan((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-violet-500/15 hover:bg-violet-500/25 text-violet-600 dark:text-violet-300 border border-violet-500/25 transition-colors"
            >
              <span>{showPlan ? 'Hide Plan' : 'View Plan'}</span>
              {showPlan ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ArrowRight className="w-3 h-3" />
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-4 items-center">
            {/* Target Date / Days + Bonus toggle */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {inputMode === 'date' ? 'Finish all by' : 'Days available'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setInputMode((m) => (m === 'date' ? 'days' : 'date'))
                      }
                      className="text-[10px] font-medium text-violet-500 hover:text-violet-400"
                    >
                      {inputMode === 'date' ? 'Use days' : 'Use date'}
                    </button>
                  </div>
                  {inputMode === 'date' ? (
                    <input
                      type="date"
                      value={effectiveTargetDateKey}
                      min={activeDateKey}
                      onChange={(e) => {
                        if (e.target.value) onChangeTargetDateKey(e.target.value);
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#1B1829] border border-slate-200 dark:border-white/[0.1] rounded-lg focus:outline-none focus:border-violet-500 tabular-nums"
                    />
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={daysCount}
                        onChange={(e) => handleDaysChange(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#1B1829] border border-slate-200 dark:border-white/[0.1] rounded-lg focus:outline-none focus:border-violet-500 tabular-nums"
                      />
                      <span className="text-[11px] text-slate-400 shrink-0">days</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Include bonus jobs
                  {!includeBonus && excludedBonusTotal > 0
                    ? ` (${excludedBonusTotal} hidden)`
                    : ''}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={includeBonus}
                  onClick={() => onChangeIncludeBonus(!includeBonus)}
                  className={`relative w-8 h-4.5 rounded-full transition-colors shrink-0 ${
                    includeBonus
                      ? 'bg-violet-600'
                      : 'bg-slate-300 dark:bg-white/[0.16]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full bg-white transition-transform ${
                      includeBonus ? 'translate-x-3.5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* KPI summary strip */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3 md:border-l md:border-slate-200 md:dark:border-white/[0.08] md:pl-4">
              <div className="text-center">
                <Briefcase className="w-4 h-4 mx-auto mb-1 text-sky-400" />
                <div className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums leading-tight">
                  {pacePlan.totalProjectedCount}
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">
                  Total Jobs
                </div>
                <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                  {pacePlan.openCount} now · +{pacePlan.incomingCount} soon
                </div>
              </div>

              <div className="text-center border-x border-slate-200 dark:border-white/[0.08] px-1">
                <Zap className="w-4 h-4 mx-auto mb-1 text-violet-500" />
                <div className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums leading-tight">
                  ≈ {pacePlan.jobsPerDay} / day
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">
                  Needed
                </div>
                <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                  {pacePlan.daysAvailable} {pacePlan.daysAvailable === 1 ? 'day' : 'days'}
                </div>
              </div>

              <div className="text-center">
                <Clock className="w-4 h-4 mx-auto mb-1 text-violet-400" />
                <div className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums leading-tight">
                  {pacePlan.totalEstimatedMinutes > 0
                    ? `≈ ${formatBacklogMinutes(pacePlan.minutesPerDay)}`
                    : '—'}
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">
                  Study Time / day
                </div>
                <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                  {pacePlan.unknownEstimateCount > 0
                    ? `${pacePlan.unknownEstimateCount} unestimated`
                    : formatBacklogMinutes(pacePlan.totalEstimatedMinutes)}
                </div>
              </div>
            </div>
          </div>

          {/* Daily Cap selector + Overload Warning */}
          <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Daily cap
              </span>
              <select
                value={dailyCapMinutes}
                onChange={(e) => handleDailyCapChange(Number(e.target.value))}
                aria-label="Daily study cap"
                className="px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#1B1829] border border-slate-200 dark:border-white/[0.1] rounded-md focus:outline-none focus:border-violet-500"
              >
                {DAILY_CAP_OPTIONS.map((opt) => (
                  <option key={opt.minutes} value={opt.minutes}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <FeatureGuideTip guideId="overload-warning" />
            </div>

            {dailyCapMinutes > 0 && pacePlan.minutesPerDay > dailyCapMinutes && (
              <div
                role="status"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-500/30 text-[11px] font-medium text-amber-700 dark:text-amber-300"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Over your {formatBacklogMinutes(dailyCapMinutes)}/day cap by{' '}
                  {formatBacklogMinutes(pacePlan.minutesPerDay - dailyCapMinutes)} — consider a later date.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Coming This Week (Fri–Thu) */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#13111E] p-4 shadow-sm flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarClock className="w-4 h-4 text-violet-500 shrink-0" />
              <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                Coming This Week
              </span>
              <span className="text-[11px] text-slate-400 shrink-0">(Fri–Thu)</span>
              <FeatureGuideTip guideId="coming-this-week" align="right" />
            </div>
            {onOpenCalendar && (
              <button
                type="button"
                onClick={onOpenCalendar}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-500 hover:text-violet-400 shrink-0"
              >
                <span>See All</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          {comingThisWeekBatches.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-4 px-2 rounded-xl border border-dashed border-slate-200 dark:border-white/[0.09] bg-slate-50/40 dark:bg-white/[0.02]">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No scheduled jobs arriving later this Fri–Thu week.
              </p>
              {onOpenCalendar && (
                <button
                  type="button"
                  onClick={onOpenCalendar}
                  className="mt-1.5 text-[11px] font-medium text-violet-500 hover:text-violet-400"
                >
                  Configure lesson rules in Calendar →
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[120px] overflow-y-auto pr-0.5">
              {comingThisWeekBatches.map((batch) => (
                <div
                  key={`${batch.dateKey}_${batch.eventId}`}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-dashed border-violet-500/25 bg-violet-500/[0.05] text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                      {formatShortDate(batch.dateKey)}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                      {batch.subject}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
                      ({batch.jobs.map((j) => j.title).join(', ')})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-600 dark:text-violet-300 tabular-nums">
                      {batch.jobs.length} {batch.jobs.length === 1 ? 'job' : 'jobs'}
                    </span>
                    {onStartScheduledBatchEarly && (
                      <button
                        type="button"
                        onClick={() => onStartScheduledBatchEarly(batch)}
                        title="Add these upcoming jobs to Backlog now (won't duplicate later)"
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-violet-500/12 hover:bg-violet-500/22 border border-violet-500/25 text-[10px] font-semibold text-violet-600 dark:text-violet-300 transition-colors cursor-pointer"
                      >
                        <FastForward className="w-2.5 h-2.5" aria-hidden="true" />
                        <span>Start Early</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {onStartScheduledBatchEarly && (
                <div className="flex items-center justify-end gap-1 pt-0.5">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    How Start Early works
                  </span>
                  <FeatureGuideTip guideId="start-early" align="right" />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Dated Milestones Plan */}
      {showPlan && (
        <div className="rounded-2xl border border-violet-500/25 bg-white dark:bg-[#13111E] p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-300">
                Milestones Before Incoming Batches
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Stay ahead by hitting these cumulative targets before new scheduled lessons arrive through {formatLongShortDate(effectiveTargetDateKey)}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPlan(false)}
              className="p-1 text-slate-400 hover:text-slate-200"
              aria-label="Collapse milestones"
            >
              <ChevronDown className="w-4 h-4 rotate-180" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {pacePlan.milestones.map((ms) => (
              <div
                key={`${ms.dateKey}_${ms.label}`}
                className={`rounded-xl p-2.5 border ${
                  ms.isFinal
                    ? 'border-violet-500/40 bg-violet-500/[0.08]'
                    : 'border-dashed border-violet-500/25 bg-violet-500/[0.04]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white tabular-nums">
                    {ms.isFinal
                      ? `By ${formatShortDate(ms.dateKey)}`
                      : `Before ${formatShortDate(ms.dateKey)}`}
                  </span>
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded tabular-nums ${
                      ms.isFinal
                        ? 'bg-violet-500/20 text-violet-600 dark:text-violet-300'
                        : 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                    }`}
                  >
                    {ms.isFinal ? 'Goal' : `+${ms.incomingCount} arriving`}
                  </span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200 mt-1">
                  Finish <span className="font-bold tabular-nums">{ms.finishBeforeCount}</span>{' '}
                  {ms.finishBeforeCount === 1 ? 'job' : 'jobs'} total
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {ms.label}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
