'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Minus,
  Moon,
  Plus,
  Sunrise,
  Target,
} from 'lucide-react';
import {
  buildSleepTimelinePoints,
  computeSleepAnalytics,
  formatSignedMinutesCompact,
  formatSleepDuration,
  formatTime12h,
  MAX_SLEEP_GOAL_MINUTES,
  MIN_SLEEP_GOAL_MINUTES,
  sanitizeSleepGoalMinutes,
  SLEEP_TARGET_WAKE_END_MIN,
  SLEEP_TARGET_WAKE_START_MIN,
  type DailyRecord,
  type DailyState,
} from '@/lib/daily-tracker';

type RangeMode = '7' | '14' | '30' | 'all';
type ChartView = 'duration' | 'consistency';

interface SleepInsightsCardProps {
  records: DailyRecord[];
  dailyState: DailyState;
  sleepGoalMinutes: number;
  onChangeSleepGoalMinutes: (minutes: number) => void;
}

const CONSISTENCY_AXIS_START = 20 * 60; // 8:00 PM (1200)
const CONSISTENCY_AXIS_END = 36 * 60; // 12:00 PM next day (2160)
const CONSISTENCY_TICKS = [
  { min: 21 * 60, label: '9 PM' },
  { min: 24 * 60, label: '12 AM' },
  { min: 27 * 60, label: '3 AM' },
  { min: 29 * 60, label: '5 AM' },
  { min: 31 * 60, label: '7 AM' },
  { min: 34 * 60, label: '10 AM' },
];

export function SleepInsightsCard({
  records,
  dailyState,
  sleepGoalMinutes,
  onChangeSleepGoalMinutes,
}: SleepInsightsCardProps) {
  const [range, setRange] = useState<RangeMode>('14');
  const [chartView, setChartView] = useState<ChartView>('duration');
  const [includeToday, setIncludeToday] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const safeGoal = sanitizeSleepGoalMinutes(sleepGoalMinutes);

  const allPoints = useMemo(
    () => buildSleepTimelinePoints(records, dailyState, includeToday),
    [records, dailyState, includeToday]
  );

  const visiblePoints = useMemo(() => {
    const logged = allPoints.filter(
      (p) => p.durationMinutes !== null || p.wakeMinutes !== null
    );
    if (range === 'all') return logged;
    const limit = Number(range);
    const archived = logged.filter((p) => !p.isLiveToday);
    const today = logged.find((p) => p.isLiveToday);
    const sliced = archived.slice(-limit);
    return today ? [...sliced, today] : sliced;
  }, [allPoints, range]);

  const stats = useMemo(
    () => computeSleepAnalytics(visiblePoints, safeGoal),
    [visiblePoints, safeGoal]
  );

  const selectedPoint = useMemo(() => {
    if (visiblePoints.length === 0) return null;
    return visiblePoints.find((p) => p.id === selectedId) ?? visiblePoints[visiblePoints.length - 1];
  }, [visiblePoints, selectedId]);

  const adjustGoal = (delta: number) => {
    onChangeSleepGoalMinutes(sanitizeSleepGoalMinutes(safeGoal + delta));
  };

  // Duration chart geometry
  const chartW = 760;
  const chartH = 240;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;
  const maxDurationMin = Math.max(
    safeGoal + 90,
    600,
    ...visiblePoints.map((p) => (p.durationMinutes ?? 0) + 60)
  );
  const yForMin = (m: number) => padT + innerH - Math.min(1, Math.max(0, m / maxDurationMin)) * innerH;
  const goalY = yForMin(safeGoal);

  const yTicks = [0, 240, 360, 420, 480, 600, 720].filter((t) => t <= maxDurationMin);

  // Consistency chart target band (05:00 - 07:00 AM shifted by +1440 onto next-day morning axis)
  const targetStartPct =
    ((SLEEP_TARGET_WAKE_START_MIN + 1440 - CONSISTENCY_AXIS_START) /
      (CONSISTENCY_AXIS_END - CONSISTENCY_AXIS_START)) *
    100;
  const targetWidthPct =
    ((SLEEP_TARGET_WAKE_END_MIN - SLEEP_TARGET_WAKE_START_MIN) /
      (CONSISTENCY_AXIS_END - CONSISTENCY_AXIS_START)) *
    100;

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Date range"
            className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#141A2E]"
          >
            {(['7', '14', '30', 'all'] as RangeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setRange(mode)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  range === mode
                    ? 'bg-white dark:bg-[#222B4A] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {mode === 'all' ? 'All' : `${mode}d`}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Chart view"
            className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#141A2E]"
          >
            <button
              type="button"
              onClick={() => setChartView('duration')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                chartView === 'duration'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Duration
            </button>
            <button
              type="button"
              onClick={() => setChartView('consistency')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                chartView === 'consistency'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Consistency
            </button>
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer ml-1 select-none">
            <input
              type="checkbox"
              checked={includeToday}
              onChange={(e) => setIncludeToday(e.target.checked)}
              className="w-3.5 h-3.5 rounded accent-indigo-500"
            />
            <span>Include today</span>
          </label>
        </div>

        {/* Adjustable Sleep Goal Control */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Sleep goal
          </span>
          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#141A2E]">
            <button
              type="button"
              aria-label="Decrease sleep goal by 30 minutes"
              disabled={safeGoal <= MIN_SLEEP_GOAL_MINUTES}
              onClick={() => adjustGoal(-30)}
              className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#222B4A] disabled:opacity-35 transition-colors"
            >
              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <span
              data-testid="sleep-goal-display"
              className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white min-w-[3.75rem] text-center"
            >
              {formatSleepDuration(safeGoal)}
            </span>
            <button
              type="button"
              aria-label="Increase sleep goal by 30 minutes"
              disabled={safeGoal >= MAX_SLEEP_GOAL_MINUTES}
              onClick={() => adjustGoal(30)}
              className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#222B4A] disabled:opacity-35 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <section aria-label="Sleep summary metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Moon className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
            <span>Average Sleep</span>
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats.avgDurationMinutes !== null ? formatSleepDuration(stats.avgDurationMinutes) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.avgDeltaFromGoalMinutes !== null
              ? `${formatSignedMinutesCompact(stats.avgDeltaFromGoalMinutes)} vs ${formatSleepDuration(safeGoal)} goal`
              : 'Log bedtime & wake-up'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Sunrise className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
            <span>Average Wake-Up</span>
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats.avgWakeHHMM ? formatTime12h(stats.avgWakeHHMM) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
            {stats.earliestWakeHHMM && stats.latestWakeHHMM
              ? `${formatTime12h(stats.earliestWakeHHMM)} – ${formatTime12h(stats.latestWakeHHMM)}`
              : 'Range appears after logging'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Flame className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
            <span>5–7 AM Target</span>
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {stats.daysWithWakeTime > 0 ? `${stats.wakeTargetRatePct}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.currentWakeStreak}d streak · {stats.longestWakeStreak}d best
          </p>
        </div>

        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Target className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
            <span>Goal Met ({formatSleepDuration(safeGoal)}+)</span>
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats.daysWithDuration > 0 ? `${stats.goalMetCount}/${stats.daysWithDuration}` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.daysWithDuration > 0
              ? `${stats.goalMetRatePct}% of nights · avg bed ${stats.avgBedtimeHHMM ? formatTime12h(stats.avgBedtimeHHMM) : '—'}`
              : 'Across logged nights'}
          </p>
        </div>
      </section>

      {/* Main Chart Surface */}
      <section className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              {chartView === 'duration'
                ? 'Sleep Duration Trend'
                : 'Bedtime & Wake-Up Consistency'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {chartView === 'duration'
                ? `Dashed line marks your ${formatSleepDuration(safeGoal)} goal. Click any bar for details.`
                : 'Shaded green zone marks your 5:00–7:00 AM wake-up window (+5% daily score).'}
            </p>
          </div>
          {stats.avgBedtimeHHMM && chartView === 'consistency' && (
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Avg bedtime {formatTime12h(stats.avgBedtimeHHMM)}
            </span>
          )}
        </div>

        {visiblePoints.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Moon className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              No sleep entries logged yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Log last night&apos;s bedtime and today&apos;s wake-up time on the Dashboard or
              Prayers &amp; Habits tab to unlock trends and streaks.
            </p>
          </div>
        ) : chartView === 'duration' ? (
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full min-w-[460px] h-auto"
              role="img"
              aria-label="Sleep duration chart"
            >
              {/* Horizontal gridlines */}
              {yTicks.map((tick) => {
                const y = yForMin(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={chartW - padR}
                      y2={y}
                      className="stroke-slate-100 dark:stroke-[#1B2238]"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                    >
                      {tick === 0 ? '0h' : `${tick / 60}h`}
                    </text>
                  </g>
                );
              })}

              {/* Goal dashed line */}
              <line
                x1={padL}
                y1={goalY}
                x2={chartW - padR}
                y2={goalY}
                className="stroke-indigo-500"
                strokeWidth="1.5"
                strokeDasharray="5 4"
              />
              <text
                x={chartW - padR}
                y={Math.max(12, goalY - 5)}
                textAnchor="end"
                className="fill-indigo-600 dark:fill-indigo-400 text-[10px] font-mono font-semibold"
              >
                Goal {formatSleepDuration(safeGoal)}
              </text>

              {/* Bars */}
              {visiblePoints.map((pt, idx) => {
                const slotW = innerW / visiblePoints.length;
                const barW = Math.min(38, Math.max(10, slotW * 0.62));
                const x = padL + idx * slotW + (slotW - barW) / 2;
                const dur = pt.durationMinutes ?? 0;
                const y = yForMin(dur);
                const h = Math.max(dur > 0 ? 4 : 0, padT + innerH - y);
                const isSelected = selectedPoint?.id === pt.id;
                const met = dur >= safeGoal;
                const shortLabel = pt.dateKey.slice(5);

                return (
                  <g
                    key={pt.id}
                    className="cursor-pointer"
                    onClick={() => setSelectedId(pt.id)}
                  >
                    <rect
                      x={padL + idx * slotW}
                      y={padT}
                      width={slotW}
                      height={innerH + padB}
                      fill="transparent"
                    />
                    {dur > 0 && (
                      <rect
                        x={x}
                        y={y}
                        width={barW}
                        height={h}
                        rx={Math.min(6, barW / 2)}
                        className={
                          pt.warning
                            ? 'fill-amber-500'
                            : met
                              ? 'fill-emerald-500'
                              : 'fill-indigo-500'
                        }
                        fillOpacity={isSelected ? 1 : 0.78}
                      />
                    )}
                    {isSelected && dur > 0 && (
                      <rect
                        x={x - 2}
                        y={y - 2}
                        width={barW + 4}
                        height={h + 4}
                        rx={Math.min(8, barW / 2 + 2)}
                        fill="none"
                        className="stroke-slate-900 dark:stroke-white"
                        strokeWidth="1.5"
                        strokeOpacity="0.45"
                      />
                    )}
                    {pt.wakeTargetHit && (
                      <circle
                        cx={x + barW / 2}
                        cy={padT + innerH + 10}
                        r="2.5"
                        className="fill-emerald-500"
                      />
                    )}
                    {(visiblePoints.length <= 14 || idx % Math.ceil(visiblePoints.length / 10) === 0 || idx === visiblePoints.length - 1) && (
                      <text
                        x={x + barW / 2}
                        y={padT + innerH + 25}
                        textAnchor="middle"
                        className={`text-[10px] font-mono ${
                          isSelected
                            ? 'fill-slate-900 dark:fill-white font-semibold'
                            : 'fill-slate-400 dark:fill-slate-500'
                        }`}
                      >
                        {shortLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        ) : (
          <div className="space-y-2.5 overflow-x-auto">
            <div className="min-w-[460px] space-y-2">
              {/* Time axis header */}
              <div className="grid grid-cols-[72px_1fr_58px] gap-2 items-center">
                <span />
                <div className="relative h-5 text-[10px] font-mono text-slate-400 dark:text-slate-500">
                  {CONSISTENCY_TICKS.map((t) => {
                    const pct =
                      ((t.min - CONSISTENCY_AXIS_START) /
                        (CONSISTENCY_AXIS_END - CONSISTENCY_AXIS_START)) *
                      100;
                    return (
                      <span
                        key={t.label}
                        className="absolute -translate-x-1/2 whitespace-nowrap"
                        style={{ left: `${pct}%` }}
                      >
                        {t.label}
                      </span>
                    );
                  })}
                </div>
                <span />
              </div>

              {/* Rows */}
              <div className="space-y-1.5">
                {visiblePoints.map((pt) => {
                  const isSelected = selectedPoint?.id === pt.id;
                  const startMin =
                    pt.bedtimeChartMin !== null
                      ? Math.max(CONSISTENCY_AXIS_START, Math.min(CONSISTENCY_AXIS_END, pt.bedtimeChartMin))
                      : null;
                  const endMin =
                    pt.wakeChartMin !== null
                      ? Math.max(CONSISTENCY_AXIS_START, Math.min(CONSISTENCY_AXIS_END, pt.wakeChartMin))
                      : null;
                  const leftPct =
                    startMin !== null
                      ? ((startMin - CONSISTENCY_AXIS_START) /
                          (CONSISTENCY_AXIS_END - CONSISTENCY_AXIS_START)) *
                        100
                      : 0;
                  const widthPct =
                    startMin !== null && endMin !== null && endMin > startMin
                      ? ((endMin - startMin) /
                          (CONSISTENCY_AXIS_END - CONSISTENCY_AXIS_START)) *
                        100
                      : 0;
                  const wakeOnlyPct =
                    startMin === null && pt.wakeMinutes !== null
                      ? ((pt.wakeMinutes + 1440 - CONSISTENCY_AXIS_START) /
                          (CONSISTENCY_AXIS_END - CONSISTENCY_AXIS_START)) *
                        100
                      : null;

                  return (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => setSelectedId(pt.id)}
                      className={`w-full grid grid-cols-[72px_1fr_58px] gap-2 items-center py-1 px-1.5 rounded-lg text-left transition-colors ${
                        isSelected
                          ? 'bg-slate-100/90 dark:bg-[#151C33]'
                          : 'hover:bg-slate-50 dark:hover:bg-[#12182C]'
                      }`}
                    >
                      <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {pt.dateKey.slice(5)}
                        {pt.isLiveToday ? '*' : ''}
                      </span>

                      <div className="relative h-5 rounded bg-slate-100/70 dark:bg-[#090D18] overflow-hidden">
                        {/* 5-7 AM target zone */}
                        <div
                          aria-hidden="true"
                          className="absolute inset-y-0 bg-emerald-500/15 border-x border-emerald-500/25"
                          style={{ left: `${targetStartPct}%`, width: `${targetWidthPct}%` }}
                        />
                        {widthPct > 0 && (
                          <div
                            className={`absolute top-1 bottom-1 rounded-sm ${
                              pt.wakeTargetHit
                                ? 'bg-emerald-500'
                                : pt.warning
                                  ? 'bg-amber-500'
                                  : 'bg-indigo-500'
                            }`}
                            style={{ left: `${leftPct}%`, width: `${Math.max(1.5, widthPct)}%` }}
                          />
                        )}
                        {wakeOnlyPct !== null && (
                          <div
                            className={`absolute top-0.5 bottom-0.5 w-1.5 rounded-full -translate-x-1/2 ${
                              pt.wakeTargetHit ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                            style={{ left: `${Math.max(0, Math.min(100, wakeOnlyPct))}%` }}
                          />
                        )}
                      </div>

                      <span className="font-mono text-[11px] text-right text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {pt.durationMinutes !== null ? formatSleepDuration(pt.durationMinutes) : '—'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Selected Day Detail Readout */}
        {selectedPoint && (
          <div className="pt-3 border-t border-slate-100 dark:border-[#1A2036] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <p className="font-semibold text-slate-900 dark:text-white">
                {selectedPoint.dayLabel}
              </p>
              <p className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {selectedPoint.bedtime ? formatTime12h(selectedPoint.bedtime) : 'No bedtime'}
                {' → '}
                {selectedPoint.wakeTime ? formatTime12h(selectedPoint.wakeTime) : 'No wake-up'}
                {selectedPoint.durationMinutes !== null
                  ? ` · ${formatSleepDuration(selectedPoint.durationMinutes)}`
                  : ''}
              </p>
              {selectedPoint.note && (
                <p dir="auto" className="text-slate-600 dark:text-slate-300">
                  {selectedPoint.note}
                </p>
              )}
            </div>

            <span
              className={`inline-flex items-center gap-1.5 font-medium ${
                selectedPoint.wakeTargetHit
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {selectedPoint.wakeTargetHit && (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {selectedPoint.wakeTargetHit
                  ? '5–7 AM hit (+5%)'
                  : selectedPoint.wakeTime
                    ? 'Outside 5–7 AM window'
                    : 'Wake-up not logged'}
              </span>
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
