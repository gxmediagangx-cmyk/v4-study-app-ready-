'use client';

import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Clock,
  ListChecks,
  SkipForward,
  Sparkles,
  Trophy,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  computeDaySummary,
  computeRecordStudyBasePct,
  computeRecordStudyProgressPct,
  computeStudyBreakdown,
  computeSubtaskStats,
  computeTrendAnalysis,
  computeVsYesterdayDelta,
  type DailyRecord,
  type DailyState,
} from '@/lib/daily-tracker';

type MetricMode = 'overall' | 'study' | 'subtasks' | 'prayers' | 'habits';
type RangeMode = '7' | '14' | '30' | 'all';
type ScaleMode = 'auto' | 'full';
type ChartShapeMode = 'points' | 'origin' | 'smooth' | 'bars';

const CHART_SHAPE_STORAGE_KEY = 'ruvo_progress_chart_shape';

function buildSmoothCurvePath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX.toFixed(1)} ${p0.y.toFixed(1)}, ${midX.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function topRoundedBarPath(x: number, y: number, w: number, h: number, radius: number): string {
  if (h <= 0 || w <= 0) return '';
  const r = Math.max(0, Math.min(radius, w / 2, h));
  if (r <= 0.5) {
    return `M ${x.toFixed(1)} ${(y + h).toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)} L ${(x + w).toFixed(1)} ${y.toFixed(1)} L ${(x + w).toFixed(1)} ${(y + h).toFixed(1)} Z`;
  }
  return [
    `M ${x.toFixed(1)} ${(y + h).toFixed(1)}`,
    `L ${x.toFixed(1)} ${(y + r).toFixed(1)}`,
    `Q ${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)}`,
    `L ${(x + w - r).toFixed(1)} ${y.toFixed(1)}`,
    `Q ${(x + w).toFixed(1)} ${y.toFixed(1)} ${(x + w).toFixed(1)} ${(y + r).toFixed(1)}`,
    `L ${(x + w).toFixed(1)} ${(y + h).toFixed(1)}`,
    'Z',
  ].join(' ');
}

interface ChartRecord extends DailyRecord {
  isLiveToday?: boolean;
}

interface ProgressChartProps {
  records: DailyRecord[];
  todayState?: DailyState;
  compact?: boolean;
  onOpenFullProgress?: () => void;
}

function countRechargeDone(record: Pick<ChartRecord, 'physicalDone' | 'videoDone' | 'friendsTalkedDone' | 'friendsCalledDone'>): number {
  return (
    (record.friendsTalkedDone ? 1 : 0) +
    (record.friendsCalledDone ? 1 : 0) +
    (record.physicalDone ? 1 : 0) +
    (record.videoDone ? 1 : 0)
  );
}

function getMetricValue(record: ChartRecord, mode: MetricMode): number {
  switch (mode) {
    case 'overall':
      return record.overallScore;
    case 'study':
      return computeRecordStudyProgressPct(record);
    case 'subtasks':
      return computeSubtaskStats(record.studyTasks ?? []).completionPct;
    case 'prayers':
      return Math.round((record.prayersCompleted / 5) * 100);
    case 'habits':
      return Math.round((countRechargeDone(record) / 4) * 100);
  }
}

function formatShortChip(record: ChartRecord, mode: MetricMode): string {
  switch (mode) {
    case 'overall':
      return `${record.overallScore}%`;
    case 'study':
      return `${computeRecordStudyProgressPct(record)}%`;
    case 'subtasks': {
      const s = computeSubtaskStats(record.studyTasks ?? []);
      return s.total === 0 ? '0/0' : `${s.completed}/${s.activeTotal}`;
    }
    case 'prayers':
      return `${record.prayersCompleted}/5`;
    case 'habits':
      return `${countRechargeDone(record)}/4`;
  }
}

function formatDurationCompact(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  if (rounded < 60) return `${rounded}m`;
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

function formatMetricReadout(record: ChartRecord, mode: MetricMode): string {
  switch (mode) {
    case 'overall':
      return `${record.overallScore}% overall`;
    case 'study': {
      const bd = computeStudyBreakdown(record.studyTasks ?? []);
      const pct = computeRecordStudyProgressPct(record);
      const delta = pct - bd.basePct;
      if (delta > 0) {
        return `${pct}% study (${bd.basePct}% base + ${delta}% boost)`;
      }
      if (delta < 0) {
        return `${pct}% study (${bd.basePct}% base ${delta}% late)`;
      }
      return `${pct}% study (${record.studyCompleted}/${record.studyTotal} full)`;
    }
    case 'subtasks': {
      const s = computeSubtaskStats(record.studyTasks ?? []);
      if (s.total === 0) return '0 subtasks planned';
      return `${s.completed} done · ${s.skipped} skipped (${s.completionPct}% of ${s.activeTotal} active)`;
    }
    case 'prayers':
      return `${record.prayersCompleted}/5 prayers`;
    case 'habits': {
      const done = countRechargeDone(record);
      return `${done}/4 friends, activity & video`;
    }
  }
}

export function ProgressChart({
  records,
  todayState,
  compact = false,
  onOpenFullProgress,
}: ProgressChartProps) {
  const [metric, setMetric] = useState<MetricMode>('overall');
  const [range, setRange] = useState<RangeMode>(compact ? '7' : '14');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('auto');
  const [chartShape, setChartShape] = useState<ChartShapeMode>(() => {
    if (typeof window === 'undefined') return 'points';
    try {
      const saved = window.localStorage.getItem(CHART_SHAPE_STORAGE_KEY);
      if (saved === 'points' || saved === 'origin' || saved === 'smooth' || saved === 'bars') {
        return saved;
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
    return 'points';
  });
  const [includeLiveToday, setIncludeLiveToday] = useState(true);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const handleSelectChartShape = (next: ChartShapeMode) => {
    setChartShape(next);
    try {
      window.localStorage.setItem(CHART_SHAPE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors in restricted environments
    }
  };

  const liveTodayRecord: ChartRecord | null = useMemo(() => {
    if (!todayState || !includeLiveToday) return null;
    const summary = computeDaySummary(todayState);
    const hasAnyActivity =
      summary.studyTotal > 0 ||
      summary.prayersCompleted > 0 ||
      summary.habitsCompleted > 0;
    if (!hasAnyActivity && records.length === 0) {
      return null;
    }
    return {
      id: '__live_today__',
      dayLabel: `${todayState.dayLabel} (Live)`,
      dateKey: todayState.dateKey,
      studyCompleted: summary.studyCompleted,
      studyTotal: summary.studyTotal,
      prayersCompleted: summary.prayersCompleted,
      prayersTotal: 5,
      physicalDone: summary.physicalDone,
      videoDone: summary.videoDone,
      friendsTalkedDone: summary.friendsTalkedDone,
      friendsCalledDone: summary.friendsCalledDone,
      overallScore: summary.overallScore,
      studyTasks: todayState.studyTasks,
      prayers: todayState.prayers,
      physicalNote: todayState.physicalActivity.note,
      videoNote: todayState.reviewVideo.note,
      friendsTalkedNote: todayState.socialConnections.talkedFiveFriends.note,
      friendsCalledNote: todayState.socialConnections.calledFriend.note,
      dayNote: todayState.dayNote,
      archivedAtMs: 0,
      isLiveToday: true,
    };
  }, [todayState, includeLiveToday, records.length]);

  const orderedRecords = useMemo(() => {
    const sorted: ChartRecord[] = [...records].sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      return a.archivedAtMs - b.archivedAtMs;
    });
    const sliced = range === 'all' ? sorted : sorted.slice(-Number(range));
    if (liveTodayRecord) {
      return [...sliced, liveTodayRecord];
    }
    return sliced;
  }, [records, range, liveTodayRecord]);

  const archivedTrend = useMemo(() => computeTrendAnalysis(records), [records]);
  const vsYesterday = useMemo(
    () => computeVsYesterdayDelta(records, includeLiveToday ? todayState : undefined),
    [records, todayState, includeLiveToday]
  );

  const width = compact ? 540 : 960;
  const height = compact ? 260 : 325;
  const padLeft = 44;
  const padRight = 32;
  const padTop = 38;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minBound, maxBound, yStep } = useMemo(() => {
    const vals =
      metric === 'subtasks'
        ? orderedRecords.flatMap((r) => {
            const s = computeSubtaskStats(r.studyTasks ?? []);
            return s.skipped > 0 ? [s.completionPct, s.skippedPct] : [s.completionPct];
          })
        : orderedRecords.map((r) => getMetricValue(r, metric));

    const maxRaw = vals.length > 0 ? Math.max(...vals) : 0;
    const minRaw = vals.length > 0 ? Math.min(...vals) : 0;
    const maxCeiling = maxRaw > 100 ? 150 : 100;

    if (scaleMode === 'full' || chartShape === 'origin' || chartShape === 'bars' || orderedRecords.length < 2) {
      if (maxRaw > 100) {
        const top = Math.min(150, Math.ceil(maxRaw / 25) * 25);
        return { minBound: 0, maxBound: top, yStep: 25 };
      }
      return { minBound: 0, maxBound: 100, yStep: 25 };
    }

    // Choose clean round bounds divisible by a friendly step (20 or 25)
    const step = maxRaw > 100 ? 25 : maxRaw - minRaw > 45 ? 25 : 20;
    let lo = Math.max(0, Math.floor((minRaw - 5) / step) * step);
    let hi = Math.min(maxCeiling, Math.ceil((maxRaw + 8) / step) * step);
    if (hi - lo < step * 2) {
      hi = Math.min(maxCeiling, lo + step * 2);
      if (hi - lo < step * 2) {
        lo = Math.max(0, hi - step * 2);
      }
    }
    return { minBound: lo, maxBound: hi, yStep: step };
  }, [scaleMode, chartShape, orderedRecords, metric]);

  const points = useMemo(() => {
    const n = orderedRecords.length;
    const span = Math.max(1, maxBound - minBound);
    return orderedRecords.map((rec, idx) => {
      const val = getMetricValue(rec, metric);
      const baseStudyVal = computeRecordStudyBasePct(rec);
      const subtaskStats = computeSubtaskStats(rec.studyTasks ?? []);
      const x =
        chartShape === 'origin'
          ? padLeft + ((idx + 1) / Math.max(1, n)) * plotW
          : chartShape === 'bars'
          ? padLeft + (idx + 0.5) * (plotW / Math.max(1, n))
          : n === 1
          ? padLeft + plotW / 2
          : padLeft + (idx / (n - 1)) * plotW;
      const clamped = Math.max(minBound, Math.min(maxBound, val));
      const y = padTop + plotH - ((clamped - minBound) / span) * plotH;
      const baseClamped = Math.max(minBound, Math.min(maxBound, baseStudyVal));
      const baseY = padTop + plotH - ((baseClamped - minBound) / span) * plotH;
      const skippedClamped = Math.max(minBound, Math.min(maxBound, subtaskStats.skippedPct));
      const skippedY = padTop + plotH - ((skippedClamped - minBound) / span) * plotH;
      const prevVal = idx > 0 ? getMetricValue(orderedRecords[idx - 1], metric) : null;
      const delta = prevVal !== null ? val - prevVal : null;
      return { x, y, baseY, baseStudyVal, skippedY, val, delta, subtaskStats, rec };
    });
  }, [orderedRecords, metric, chartShape, plotW, plotH, minBound, maxBound]);

  const visibleXLabelIndices = useMemo(() => {
    const kept = new Set<number>();
    if (points.length === 0) return kept;
    const minGap = compact ? 48 : 54;
    const tryKeep = (idx: number) => {
      if (idx < 0 || idx >= points.length || kept.has(idx)) return;
      const x = points[idx].x;
      for (const other of kept) {
        if (Math.abs(points[other].x - x) < minGap) return;
      }
      kept.add(idx);
    };
    // Priority: live/last point -> first point -> evenly spaced intermediate ticks
    tryKeep(points.length - 1);
    tryKeep(0);
    const stride = Math.max(1, Math.ceil(points.length / (compact ? 5 : 7)));
    for (let i = stride; i < points.length - 1; i += stride) {
      tryKeep(i);
    }
    return kept;
  }, [points, compact]);

  const rangeSubtaskTotals = useMemo(
    () => computeSubtaskStats(orderedRecords.flatMap((r) => r.studyTasks ?? [])),
    [orderedRecords]
  );

  const rangeStudyInsights = useMemo(() => {
    const allTasks = orderedRecords.flatMap((r) => r.studyTasks ?? []);
    const bd = computeStudyBreakdown(allTasks);
    const subStats = computeSubtaskStats(allTasks);
    return {
      bonusTasksTotal: bd.bonusTasksTotal,
      bonusTasksCompleted: bd.bonusTasksCompleted,
      bonusSubtasksTotal: subStats.bonusTotal,
      bonusSubtasksCompleted: subStats.bonusCompleted,
      timedCompletedOnTime: bd.timedCompletedOnTime,
      timedCompletedOverTime: bd.timedCompletedOverTime,
      totalPlannedMinutes: bd.totalPlannedMinutes,
      totalActualMinutes: bd.totalActualMinutes,
      latestBasePct:
        orderedRecords.length > 0
          ? computeRecordStudyBasePct(orderedRecords[orderedRecords.length - 1])
          : 0,
      latestEffectivePct:
        orderedRecords.length > 0
          ? computeRecordStudyProgressPct(orderedRecords[orderedRecords.length - 1])
          : 0,
    };
  }, [orderedRecords]);

  // Identify clearest peak ("Best") and steepest drop / lowest point ("Drop")
  const { bestIdx, dropIdx } = useMemo(() => {
    if (points.length < 2) return { bestIdx: -1, dropIdx: -1 };
    const archivedIndices = points
      .map((p, idx) => (p.rec.isLiveToday ? -1 : idx))
      .filter((idx) => idx >= 0);
    const pool = archivedIndices.length >= 2 ? archivedIndices : points.map((_, idx) => idx);
    const vals = pool.map((i) => points[i].val);
    const maxV = Math.max(...vals);
    const minV = Math.min(...vals);
    if (maxV === minV) return { bestIdx: -1, dropIdx: -1 };

    let bIdx = pool[0];
    for (const i of pool) {
      if (points[i].val >= points[bIdx].val) bIdx = i;
    }

    let dIdx = -1;
    let steepestDrop = 0;
    for (const i of pool) {
      if (i === 0) continue;
      const d = points[i].delta ?? 0;
      if (d < steepestDrop) {
        steepestDrop = d;
        dIdx = i;
      }
    }
    if (dIdx === -1) {
      dIdx = pool[0];
      for (const i of pool) {
        if (points[i].val <= points[dIdx].val) dIdx = i;
      }
    }
    if (dIdx === bIdx) dIdx = -1;
    return { bestIdx: bIdx, dropIdx: dIdx };
  }, [points]);

  const segments = useMemo(() => {
    const out: {
      key: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      delta: number;
      isLiveTail: boolean;
      direction: 'up' | 'down' | 'flat';
    }[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const delta = b.val - a.val;
      const direction: 'up' | 'down' | 'flat' =
        delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
      out.push({
        key: `${a.rec.id}_${b.rec.id}`,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        delta,
        isLiveTail: Boolean(b.rec.isLiveToday),
        direction,
      });
    }
    return out;
  }, [points]);

  const inspectedPoint =
    activeIndex !== null && points[activeIndex]
      ? points[activeIndex]
      : points.length > 0
      ? points[points.length - 1]
      : null;

  const yTicks = useMemo(() => {
    const ticks: { val: number; y: number; label: string }[] = [];
    const span = Math.max(1, maxBound - minBound);
    const step = Math.max(5, yStep);
    for (let val = minBound; val <= maxBound; val += step) {
      const y = padTop + plotH - ((val - minBound) / span) * plotH;
      let label = `${val}%`;
      if (metric === 'prayers') {
        label = `${((val / 100) * 5).toFixed(1).replace(/\.0$/, '')}/5`;
      } else if (metric === 'habits') {
        label = `${((val / 100) * 4).toFixed(1).replace(/\.0$/, '')}/4`;
      }
      ticks.push({ val, y, label });
    }
    if (ticks.length === 0 || ticks[ticks.length - 1].val !== maxBound) {
      const y = padTop;
      ticks.push({
        val: maxBound,
        y,
        label:
          metric === 'prayers'
            ? `${((maxBound / 100) * 5).toFixed(1).replace(/\.0$/, '')}/5`
            : metric === 'habits'
            ? `${((maxBound / 100) * 4).toFixed(1).replace(/\.0$/, '')}/4`
            : `${maxBound}%`,
      });
    }
    return ticks;
  }, [minBound, maxBound, yStep, plotH, metric]);

  const goalPct = metric === 'prayers' || metric === 'habits' ? 100 : 80;
  const showGoalLine =
    (metric === 'overall' || metric === 'study' || metric === 'subtasks') &&
    goalPct >= minBound &&
    goalPct <= maxBound;
  const goalY =
    padTop +
    plotH -
    ((goalPct - minBound) / Math.max(1, maxBound - minBound)) * plotH;

  const showHundredLine =
    (metric === 'overall' || metric === 'study') &&
    maxBound > 100 &&
    minBound <= 100;
  const hundredY =
    padTop +
    plotH -
    ((100 - minBound) / Math.max(1, maxBound - minBound)) * plotH;

  const metricTabs: { id: MetricMode; label: string }[] = [
    { id: 'overall', label: 'Overall' },
    { id: 'study', label: 'Study' },
    { id: 'subtasks', label: 'Subtasks' },
    { id: 'prayers', label: 'Prayers' },
    { id: 'habits', label: 'Recharge' },
  ];

  const baseLineY = padTop + plotH;

  return (
    <section
      aria-labelledby="progress-chart-heading"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 flex flex-col justify-between"
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="progress-chart-heading"
            className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
          >
            Progress Overview
          </h2>

          <div className="flex flex-wrap items-center gap-1.5">
            {orderedRecords.length >= 2 && (
              <button
                type="button"
                onClick={() =>
                  setScaleMode((prev) => (prev === 'auto' ? 'full' : 'auto'))
                }
                title="Switch between zoomed trend scale and fixed 0–100%+ scale"
                className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#13182B] text-slate-600 dark:text-slate-300 hover:border-violet-500/50 transition-colors whitespace-nowrap"
              >
                {scaleMode === 'auto' ? 'Zoom: Fit' : 'Zoom: Full'}
              </button>
            )}

            {todayState && (
              <button
                type="button"
                onClick={() => setIncludeLiveToday((prev) => !prev)}
                aria-pressed={includeLiveToday}
                className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  includeLiveToday
                    ? 'border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                    : 'border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#13182B] text-slate-500 dark:text-slate-400'
                }`}
              >
                {includeLiveToday ? 'Today: On' : 'Today: Off'}
              </button>
            )}

            <label htmlFor="progress-shape-select" className="sr-only">
              Graph shape
            </label>
            <select
              id="progress-shape-select"
              data-testid="progress-shape-select"
              value={chartShape}
              onChange={(e) => handleSelectChartShape(e.target.value as ChartShapeMode)}
              className="px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] rounded-md focus:outline-none focus:border-violet-500"
            >
              <option value="points">Shape: Points</option>
              <option value="origin">Shape: From 0</option>
              <option value="smooth">Shape: Smooth</option>
              <option value="bars">Shape: Bars</option>
            </select>

            <label htmlFor="progress-range-select" className="sr-only">
              Date range
            </label>
            <select
              id="progress-range-select"
              value={range}
              onChange={(e) => setRange(e.target.value as RangeMode)}
              className="px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] rounded-md focus:outline-none focus:border-violet-500"
            >
              <option value="7">7 Days</option>
              <option value="14">14 Days</option>
              <option value="30">30 Days</option>
              <option value="all">All Time</option>
            </select>
          </div>
        </div>

        {/* Metric Tabs — always single clean horizontal row */}
        <div
          role="group"
          aria-label="Chart metric filter"
          className="mt-3 p-1 bg-slate-100 dark:bg-[#12172A] rounded-lg border border-slate-200/70 dark:border-[#1E243B] flex flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar"
        >
          {metricTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setMetric(t.id)}
              aria-pressed={metric === t.id}
              className={`flex-1 min-w-fit px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
                metric === t.id
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Visual Direction Legend */}
        {(orderedRecords.length >= 2 || metric === 'subtasks') && (
          <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
            {metric === 'subtasks' ? (
              <>
                <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                  <span
                    className={chartShape === 'bars' ? 'w-2.5 h-2.5 rounded-sm bg-emerald-500' : 'w-3 h-0.5 rounded-full bg-emerald-500'}
                    aria-hidden="true"
                  />
                  Done %
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-medium">
                  <span
                    className={chartShape === 'bars' ? 'w-2.5 h-2.5 rounded-sm bg-amber-500' : 'w-3 h-0.5 rounded-full bg-amber-500'}
                    aria-hidden="true"
                  />
                  Skipped %
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                  <span className="w-2.5 h-0.5 rounded bg-emerald-500" aria-hidden="true" />
                  Up / Best
                </span>
                <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
                  <span className="w-2.5 h-0.5 rounded bg-rose-500" aria-hidden="true" />
                  Drop
                </span>
                <span className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400 font-medium">
                  <span className="w-2.5 h-0.5 rounded bg-violet-500" aria-hidden="true" />
                  Steady
                </span>
              </>
            )}
          </div>
        )}

        {orderedRecords.length === 0 ? (
          <div className="mt-5 py-10 border border-dashed border-slate-200 dark:border-[#242B45] rounded-xl text-center px-4">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No real data recorded yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Check off a study task or prayer to see today&apos;s live score, and press Start New Day when your day finishes to build your curve.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-2 w-full overflow-hidden">
              <svg
                viewBox={`0 0 ${width} ${height}`}
                role="img"
                aria-label={`Progress curve showing ${metric} across ${orderedRecords.length} ${
                  orderedRecords.length === 1 ? 'day' : 'days'
                }`}
                className="w-full h-auto block select-none"
              >
                <defs>
                  <linearGradient id="mizanUpFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.30" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id="mizanDownFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#F43F5E" stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id="mizanFlatFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--ruvo-accent, #3B82F6)" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="var(--ruvo-accent, #3B82F6)" stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id="mizanSkipFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id="ruvoBarUpGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#34D399" stopOpacity="1" />
                    <stop offset="100%" stopColor="#059669" stopOpacity="0.72" />
                  </linearGradient>
                  <linearGradient id="ruvoBarDownGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FB7185" stopOpacity="1" />
                    <stop offset="100%" stopColor="#E11D48" stopOpacity="0.72" />
                  </linearGradient>
                  <linearGradient id="ruvoBarFlatGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#6D28D9" stopOpacity="0.68" />
                  </linearGradient>
                  <linearGradient id="ruvoBarSkipGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FBBF24" stopOpacity="1" />
                    <stop offset="100%" stopColor="#D97706" stopOpacity="0.74" />
                  </linearGradient>
                  <linearGradient id="ruvoBarLiveGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FCD34D" stopOpacity="1" />
                    <stop offset="100%" stopColor="#D97706" stopOpacity="0.78" />
                  </linearGradient>
                </defs>

                {/* Y-Axis gridlines */}
                {yTicks.map((tick, idx) => (
                  <g key={`${tick.val}-${idx}`}>
                    <line
                      x1={padLeft}
                      y1={tick.y}
                      x2={width - padRight}
                      y2={tick.y}
                      className="stroke-slate-200 dark:stroke-[#1B223B]"
                      strokeDasharray={idx === 0 ? undefined : '3 3'}
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 8}
                      y={tick.y + 4}
                      textAnchor="end"
                      className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                    >
                      {tick.label}
                    </text>
                  </g>
                ))}

                {/* 80% Target Benchmark Line */}
                {showGoalLine && (
                  <g>
                    <line
                      x1={padLeft}
                      y1={goalY}
                      x2={width - padRight}
                      y2={goalY}
                      stroke="#10B981"
                      strokeOpacity="0.4"
                      strokeDasharray="5 4"
                      strokeWidth="1"
                    />
                    <text
                      x={width - padRight}
                      y={goalY - 5}
                      textAnchor="end"
                      className="fill-emerald-600 dark:fill-emerald-400 text-[9px] font-mono"
                    >
                      80% goal
                    </text>
                  </g>
                )}

                {/* 100% Baseline Line when Bonus / Pace lifts chart above 100% */}
                {showHundredLine && (
                  <g>
                    <line
                      x1={padLeft}
                      y1={hundredY}
                      x2={width - padRight}
                      y2={hundredY}
                      stroke="var(--ruvo-accent, #3B82F6)"
                      strokeOpacity="0.45"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                    <text
                      x={width - padRight}
                      y={hundredY - 5}
                      textAnchor="end"
                      className="fill-violet-600 dark:fill-violet-400 text-[9px] font-mono"
                    >
                      100% base
                    </text>
                  </g>
                )}

                {/* Render selected Graph Shape */}
                {chartShape === 'origin' ? (
                  <g data-testid="chart-shape-origin">
                    {/* Refined L-shaped Axes anchored at true (0, 0) */}
                    <line
                      x1={padLeft}
                      y1={padTop - 4}
                      x2={padLeft}
                      y2={baseLineY}
                      className="stroke-slate-400/70 dark:stroke-slate-500/70"
                      strokeWidth="1.25"
                    />
                    <line
                      x1={padLeft}
                      y1={baseLineY}
                      x2={width - padRight + 4}
                      y2={baseLineY}
                      className="stroke-slate-400/70 dark:stroke-slate-500/70"
                      strokeWidth="1.25"
                    />
                    {/* Soft green rise from 0 to Day 1 */}
                    {points.length > 0 && (
                      <>
                        <path
                          d={`M ${padLeft.toFixed(1)} ${baseLineY.toFixed(1)} L ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[0].x.toFixed(1)} ${baseLineY.toFixed(1)} Z`}
                          fill="url(#mizanUpFill)"
                          fillOpacity="0.65"
                        />
                        <line
                          x1={padLeft}
                          y1={baseLineY}
                          x2={points[0].x}
                          y2={points[0].y}
                          stroke="#10B981"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                      </>
                    )}
                    {/* Subtle directional area + crisp color-coded segments */}
                    {segments.map((seg) => {
                      const strokeColor =
                        seg.direction === 'up'
                          ? '#10B981'
                          : seg.direction === 'down'
                          ? '#F43F5E'
                          : '#64748B';
                      const fillUrl =
                        seg.direction === 'up'
                          ? 'url(#mizanUpFill)'
                          : seg.direction === 'down'
                          ? 'url(#mizanDownFill)'
                          : 'url(#mizanFlatFill)';
                      const poly = `${seg.x1.toFixed(1)},${seg.y1.toFixed(1)} ${seg.x2.toFixed(1)},${seg.y2.toFixed(1)} ${seg.x2.toFixed(1)},${baseLineY} ${seg.x1.toFixed(1)},${baseLineY}`;
                      return (
                        <g key={`origin-seg-${seg.key}`}>
                          <polygon points={poly} fill={fillUrl} fillOpacity="0.45" />
                          <line
                            x1={seg.x1}
                            y1={seg.y1}
                            x2={seg.x2}
                            y2={seg.y2}
                            stroke={strokeColor}
                            strokeWidth="2.5"
                            strokeDasharray={seg.isLiveTail ? '5 4' : undefined}
                            strokeLinecap="round"
                          />
                        </g>
                      );
                    })}
                    {/* True 0 origin anchor dot & label */}
                    <circle
                      cx={padLeft}
                      cy={baseLineY}
                      r="3.2"
                      fill="#10B981"
                      className="stroke-white dark:stroke-[#0D111E]"
                      strokeWidth="1.2"
                    />
                    <text
                      x={padLeft}
                      y={baseLineY + 18}
                      textAnchor="middle"
                      className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                    >
                      0
                    </text>
                  </g>
                ) : chartShape === 'smooth' ? (
                  <g data-testid="chart-shape-smooth">
                    {points.length > 0 && (
                      <>
                        <path
                          d={`${buildSmoothCurvePath(points)} L ${points[points.length - 1].x.toFixed(1)} ${baseLineY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baseLineY.toFixed(1)} Z`}
                          fill="url(#mizanFlatFill)"
                        />
                        <path
                          d={buildSmoothCurvePath(points)}
                          fill="none"
                          stroke="#8B5CF6"
                          strokeWidth="2.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </>
                    )}
                  </g>
                ) : chartShape === 'bars' ? (
                  <g data-testid="chart-shape-bars">
                    <line
                      x1={padLeft}
                      y1={baseLineY}
                      x2={width - padRight}
                      y2={baseLineY}
                      className="stroke-slate-300 dark:stroke-slate-600/70"
                      strokeWidth="1.25"
                    />
                    {points.map((pt, idx) => {
                      const slotW = plotW / Math.max(1, points.length);
                      const isSelected = Boolean(inspectedPoint && inspectedPoint.rec.id === pt.rec.id);
                      if (metric === 'subtasks') {
                        const pairBarW = Math.min(18, Math.max(7, slotW * 0.30));
                        const singleBarW = Math.min(26, Math.max(10, slotW * 0.50));
                        const gap = 4;
                        const doneH = pt.subtaskStats.completionPct > 0 ? Math.max(4, baseLineY - pt.y) : 0;
                        const skipH = pt.subtaskStats.skippedPct > 0 ? Math.max(4, baseLineY - pt.skippedY) : 0;
                        const both = doneH > 0 && skipH > 0;
                        const doneX = both ? pt.x - pairBarW - gap / 2 : pt.x - singleBarW / 2;
                        const doneW = both ? pairBarW : singleBarW;
                        const skipX = both ? pt.x + gap / 2 : pt.x - singleBarW / 2;
                        const skipW = both ? pairBarW : singleBarW;
                        const trackW = both ? pairBarW * 2 + gap : singleBarW;
                        const doneRadius = Math.min(5.5, doneW / 2.5, doneH / 2);
                        const skipRadius = Math.min(5.5, skipW / 2.5, skipH / 2);
                        return (
                          <g key={`bar-pair-${pt.rec.id}`}>
                            <path
                              d={topRoundedBarPath(pt.x - trackW / 2, padTop, trackW, plotH, Math.min(6, trackW / 3))}
                              className="fill-slate-200/40 dark:fill-white/[0.03]"
                            />
                            {doneH > 0 && (
                              <path
                                d={topRoundedBarPath(doneX, baseLineY - doneH, doneW, doneH, doneRadius)}
                                fill="url(#ruvoBarUpGrad)"
                                fillOpacity={isSelected ? 1 : pt.rec.isLiveToday ? 0.96 : 0.88}
                                stroke={isSelected ? '#A7F3D0' : 'none'}
                                strokeWidth={isSelected ? 1.4 : 0}
                              />
                            )}
                            {skipH > 0 && (
                              <path
                                d={topRoundedBarPath(skipX, baseLineY - skipH, skipW, skipH, skipRadius)}
                                fill="url(#ruvoBarSkipGrad)"
                                fillOpacity={isSelected ? 1 : pt.rec.isLiveToday ? 0.96 : 0.88}
                                stroke={isSelected ? '#FDE68A' : 'none'}
                                strokeWidth={isSelected ? 1.4 : 0}
                              />
                            )}
                          </g>
                        );
                      }
                      const barW = Math.min(28, Math.max(10, slotW * 0.52));
                      const barH = Math.max(4, baseLineY - pt.y);
                      const barX = pt.x - barW / 2;
                      const barY = baseLineY - barH;
                      const isBest = idx === bestIdx;
                      const isDrop = idx === dropIdx;
                      const isUp = pt.delta !== null && pt.delta > 0;
                      const isDown = pt.delta !== null && pt.delta < 0;
                      const barFill = pt.rec.isLiveToday
                        ? 'url(#ruvoBarLiveGrad)'
                        : isBest || isUp
                        ? 'url(#ruvoBarUpGrad)'
                        : isDrop || isDown
                        ? 'url(#ruvoBarDownGrad)'
                        : 'url(#ruvoBarFlatGrad)';
                      const highlightStroke = pt.rec.isLiveToday
                        ? '#FDE68A'
                        : isBest || isUp
                        ? '#A7F3D0'
                        : isDrop || isDown
                        ? '#FECDD3'
                        : '#DDD6FE';
                      const topRadius = Math.min(6, barW / 2.5, barH / 2);
                      return (
                        <g key={`bar-${pt.rec.id}`}>
                          <path
                            d={topRoundedBarPath(barX, padTop, barW, plotH, Math.min(6, barW / 2.5))}
                            className="fill-slate-200/40 dark:fill-white/[0.03]"
                          />
                          <path
                            d={topRoundedBarPath(barX, barY, barW, barH, topRadius)}
                            fill={barFill}
                            fillOpacity={isSelected ? 1 : 0.88}
                            stroke={isSelected ? highlightStroke : 'rgba(255,255,255,0.10)'}
                            strokeWidth={isSelected ? 1.5 : 0.6}
                          />
                          {barH >= 14 && (
                            <line
                              x1={barX + topRadius}
                              y1={barY + 1.5}
                              x2={barX + barW - topRadius}
                              y2={barY + 1.5}
                              stroke="#FFFFFF"
                              strokeOpacity={isSelected ? 0.55 : 0.28}
                              strokeWidth="1.2"
                              strokeLinecap="round"
                              className="pointer-events-none"
                            />
                          )}
                        </g>
                      );
                    })}
                  </g>
                ) : (
                  <>
                    {/* Per-segment directional area polygons */}
                    {segments.map((seg) => {
                      const fillUrl =
                        seg.direction === 'up'
                          ? 'url(#mizanUpFill)'
                          : seg.direction === 'down'
                          ? 'url(#mizanDownFill)'
                          : 'url(#mizanFlatFill)';
                      const poly = `${seg.x1.toFixed(1)},${seg.y1.toFixed(1)} ${seg.x2.toFixed(1)},${seg.y2.toFixed(1)} ${seg.x2.toFixed(1)},${baseLineY} ${seg.x1.toFixed(1)},${baseLineY}`;
                      return <polygon key={`area-${seg.key}`} points={poly} fill={fillUrl} />;
                    })}

                    {/* Vertical height stems under each node */}
                    {points.map((pt, idx) => {
                      const isBest = idx === bestIdx;
                      const isDrop = idx === dropIdx;
                      const stemColor = isBest
                        ? '#10B981'
                        : isDrop
                        ? '#F43F5E'
                        : '#475569';
                      return (
                        <line
                          key={`stem-${pt.rec.id}`}
                          x1={pt.x}
                          y1={pt.y}
                          x2={pt.x}
                          y2={baseLineY}
                          stroke={stemColor}
                          strokeOpacity={isBest || isDrop ? 0.45 : 0.18}
                          strokeDasharray="2 3"
                          strokeWidth={isBest || isDrop ? '1.5' : '1'}
                        />
                      );
                    })}

                    {/* Color-coded directional line segments */}
                    {segments.map((seg) => {
                      const strokeColor =
                        seg.direction === 'up'
                          ? '#10B981'
                          : seg.direction === 'down'
                          ? '#F43F5E'
                          : 'var(--ruvo-accent, #3B82F6)';
                      return (
                        <g key={`seg-${seg.key}`}>
                          <line
                            x1={seg.x1}
                            y1={seg.y1}
                            x2={seg.x2}
                            y2={seg.y2}
                            stroke={strokeColor}
                            strokeWidth={seg.isLiveTail ? '2.5' : '3'}
                            strokeDasharray={seg.isLiveTail ? '5 4' : undefined}
                            strokeLinecap="round"
                          />
                        </g>
                      );
                    })}
                  </>
                )}

                {/* Amber/yellow Skipped % line on Subtasks non-bar charts */}
                {metric === 'subtasks' && chartShape !== 'bars' && points.length > 0 && (
                  <g data-testid="subtasks-skipped-line" className="pointer-events-none">
                    {(() => {
                      const skipPts = points.map((pt) => ({ x: pt.x, y: pt.skippedY }));
                      if (skipPts.length >= 2) {
                        if (chartShape === 'smooth') {
                          const curve = buildSmoothCurvePath(skipPts);
                          return (
                            <>
                              <path
                                d={`${curve} L ${skipPts[skipPts.length - 1].x.toFixed(1)} ${baseLineY.toFixed(1)} L ${skipPts[0].x.toFixed(1)} ${baseLineY.toFixed(1)} Z`}
                                fill="url(#mizanSkipFill)"
                              />
                              <path
                                d={curve}
                                fill="none"
                                stroke="#F59E0B"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </>
                          );
                        }
                        const polyPoints = skipPts
                          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                          .join(' ');
                        const areaPoints = `${polyPoints} ${skipPts[skipPts.length - 1].x.toFixed(1)},${baseLineY.toFixed(1)} ${skipPts[0].x.toFixed(1)},${baseLineY.toFixed(1)}`;
                        return (
                          <>
                            <polygon points={areaPoints} fill="url(#mizanSkipFill)" />
                            <polyline
                              fill="none"
                              stroke="#F59E0B"
                              strokeWidth="2.4"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              points={polyPoints}
                            />
                          </>
                        );
                      }
                      return null;
                    })()}
                    {points.map((pt) => {
                      const isSel = Boolean(inspectedPoint && inspectedPoint.rec.id === pt.rec.id);
                      return (
                        <g key={`skip-pt-${pt.rec.id}`}>
                          {isSel && (
                            <circle
                              cx={pt.x}
                              cy={pt.skippedY}
                              r={7.5}
                              fill="#F59E0B"
                              fillOpacity="0.22"
                            />
                          )}
                          <circle
                            cx={pt.x}
                            cy={pt.skippedY}
                            r={isSel ? 4.4 : 3.2}
                            fill="#F59E0B"
                            stroke="#FFFFFF"
                            strokeWidth="1.4"
                          />
                        </g>
                      );
                    })}
                  </g>
                )}

                {/* Nodes, Best/Drop Badges, Value Labels & X-Axis Dates */}
                {points.map((pt, idx) => {
                  const isSelected =
                    inspectedPoint && inspectedPoint.rec.id === pt.rec.id;
                  const isBest = idx === bestIdx;
                  const isDrop = idx === dropIdx;
                  const showLabel = visibleXLabelIndices.has(idx);
                  const xLabel = pt.rec.isLiveToday ? 'Today' : pt.rec.dateKey.slice(5);
                  const chipText = formatShortChip(pt.rec, metric);

                  const nodeColor = isBest
                    ? '#10B981'
                    : isDrop
                    ? '#F43F5E'
                    : pt.rec.isLiveToday
                    ? '#F59E0B'
                    : pt.delta !== null && pt.delta > 0
                    ? '#10B981'
                    : pt.delta !== null && pt.delta < 0
                    ? '#F43F5E'
                    : '#A78BFA';

                  const isValley =
                    idx > 0 &&
                    idx < points.length - 1 &&
                    points[idx - 1].val > pt.val &&
                    points[idx + 1].val >= pt.val;

                  const showInlineScore =
                    points.length <= 9 && !isSelected && !isBest && !isDrop;
                  const tagText = isBest
                    ? `BEST ${chipText}`
                    : isDrop
                    ? `DROP ${chipText}`
                    : isSelected
                    ? pt.rec.isLiveToday
                      ? `TODAY ${chipText}`
                      : chipText
                    : null;

                  const tagWidth = tagText ? Math.max(42, tagText.length * 6.5 + 12) : 0;
                  const tagX = Math.min(
                    Math.max(pt.x - tagWidth / 2, padLeft),
                    width - padRight - tagWidth
                  );
                  const anchorY =
                    metric === 'subtasks' && chartShape === 'bars'
                      ? Math.min(pt.y, pt.skippedY)
                      : pt.y;
                  const placeBelow =
                    chartShape !== 'bars' &&
                    (isDrop || isValley) &&
                    anchorY < baseLineY - 26 &&
                    anchorY > padTop + 12;
                  const tagY = placeBelow
                    ? Math.min(baseLineY - 19, anchorY + 11)
                    : Math.max(4, anchorY - 24);

                  const tagFill = isBest
                    ? '#059669'
                    : isDrop
                    ? '#E11D48'
                    : pt.rec.isLiveToday
                    ? '#D97706'
                    : '#7C3AED';

                  const inlineY = placeBelow
                    ? Math.min(baseLineY - 5, anchorY + 17)
                    : Math.max(12, anchorY - 8);

                  return (
                    <g key={pt.rec.id}>
                      {chartShape === 'bars' ? (
                        <rect
                          x={pt.x - (plotW / Math.max(1, points.length)) / 2}
                          y={padTop - 8}
                          width={plotW / Math.max(1, points.length)}
                          height={plotH + 34}
                          fill={isSelected ? 'rgba(139,92,246,0.06)' : 'transparent'}
                          rx="6"
                          className="cursor-pointer"
                          tabIndex={0}
                          role="button"
                          aria-label={`${pt.rec.dayLabel}: ${formatMetricReadout(pt.rec, metric)}`}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onFocus={() => setActiveIndex(idx)}
                          onClick={() => setActiveIndex(idx)}
                        />
                      ) : (
                        <>
                          {(isBest || isDrop || isSelected) && (
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={isBest || isDrop ? 9.5 : 8}
                              fill={nodeColor}
                              fillOpacity="0.18"
                            />
                          )}
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={isBest || isDrop || isSelected ? 5.5 : 4.2}
                            fill={nodeColor}
                            stroke="#FFFFFF"
                            strokeWidth="1.8"
                            className="cursor-pointer"
                            tabIndex={0}
                            role="button"
                            aria-label={`${pt.rec.dayLabel}: ${formatMetricReadout(pt.rec, metric)}`}
                            onMouseEnter={() => setActiveIndex(idx)}
                            onFocus={() => setActiveIndex(idx)}
                            onClick={() => setActiveIndex(idx)}
                          />
                        </>
                      )}

                      {tagText && (
                        <g className="pointer-events-none">
                          <rect
                            x={tagX}
                            y={tagY}
                            width={tagWidth}
                            height={17}
                            rx={4}
                            fill={tagFill}
                          />
                          <text
                            x={tagX + tagWidth / 2}
                            y={tagY + 12}
                            textAnchor="middle"
                            className="fill-white text-[9.5px] font-mono font-semibold"
                          >
                            {tagText}
                          </text>
                        </g>
                      )}

                      {showInlineScore && (
                        <text
                          x={pt.x}
                          y={inlineY}
                          textAnchor="middle"
                          style={{ paintOrder: 'stroke' }}
                          className={`text-[9.5px] font-mono font-semibold pointer-events-none stroke-white dark:stroke-[#0D111E] stroke-[3px] ${
                            pt.delta !== null && pt.delta > 0
                              ? 'fill-emerald-600 dark:fill-emerald-400'
                              : pt.delta !== null && pt.delta < 0
                              ? 'fill-rose-600 dark:fill-rose-400'
                              : 'fill-slate-600 dark:fill-slate-300'
                          }`}
                        >
                          {chipText}
                        </text>
                      )}

                      {showLabel && (
                        <text
                          x={pt.x}
                          y={height - 10}
                          textAnchor="middle"
                          className={`text-[10px] font-mono ${
                            pt.rec.isLiveToday
                              ? 'fill-violet-600 dark:fill-violet-400 font-semibold'
                              : isBest
                              ? 'fill-emerald-600 dark:fill-emerald-400 font-semibold'
                              : isDrop
                              ? 'fill-rose-600 dark:fill-rose-400 font-semibold'
                              : 'fill-slate-500 dark:fill-slate-400'
                          }`}
                        >
                          {xLabel}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            {inspectedPoint && (
              <div
                data-testid="chart-inspector"
                className="mt-3 pt-3 border-t border-slate-100 dark:border-[#1A2036] space-y-1.5 text-xs text-slate-600 dark:text-slate-400"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {inspectedPoint.rec.dayLabel}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">·</span>
                    <span className="font-mono text-violet-600 dark:text-violet-400 font-semibold tabular-nums">
                      {formatMetricReadout(inspectedPoint.rec, metric)}
                    </span>
                    {inspectedPoint.delta !== null && (
                      <span
                        className={`font-mono text-[11px] font-semibold tabular-nums ${
                          inspectedPoint.delta > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : inspectedPoint.delta < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        ({inspectedPoint.delta > 0 ? `+${inspectedPoint.delta}%` : `${inspectedPoint.delta}%`} vs prev)
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {metric === 'subtasks' && inspectedPoint.subtaskStats.total > 0 ? (
                      <>
                        {inspectedPoint.subtaskStats.remaining} left · {inspectedPoint.subtaskStats.total} total
                      </>
                    ) : (
                      <>
                        {computeRecordStudyProgressPct(inspectedPoint.rec)}% Study ({inspectedPoint.rec.studyCompleted}/{inspectedPoint.rec.studyTotal}) ·{' '}
                        {inspectedPoint.rec.prayersCompleted}/5 Prayers ·{' '}
                        {countRechargeDone(inspectedPoint.rec)}/4 Recharge
                      </>
                    )}
                  </div>
                </div>
                {metric === 'subtasks' && inspectedPoint.subtaskStats.total > 0 && (
                  <div className="flex h-2 w-full rounded-full overflow-hidden bg-slate-200/80 dark:bg-white/10">
                    <div
                      className="h-full bg-emerald-500 transition-[width] duration-300"
                      style={{
                        width: `${Math.round((inspectedPoint.subtaskStats.completed / inspectedPoint.subtaskStats.total) * 100)}%`,
                      }}
                    />
                    <div
                      className="h-full bg-amber-500 transition-[width] duration-300"
                      style={{
                        width: `${Math.round((inspectedPoint.subtaskStats.skipped / inspectedPoint.subtaskStats.total) * 100)}%`,
                      }}
                    />
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* 3 Insight Tiles */}
        {metric === 'subtasks' ? (
          <div className="mt-4 space-y-2.5">
            <div
              data-testid="subtask-chart-tiles"
              className={compact ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-1 sm:grid-cols-3 gap-3'}
            >
              {/* Done Rate */}
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3.5 py-3 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    Done Rate
                  </span>
                  {liveTodayRecord && (
                    <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 tabular-nums whitespace-nowrap">
                      Today {computeSubtaskStats(liveTodayRecord.studyTasks ?? []).completionPct}%
                    </span>
                  )}
                </div>
                <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums leading-none">
                  {rangeSubtaskTotals.completionPct}%
                </p>
                <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                  {rangeSubtaskTotals.completed} done of {rangeSubtaskTotals.activeTotal} active
                </p>
              </div>

              {/* Skip Rate */}
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-3 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                    <SkipForward className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    Skip Rate
                  </span>
                  {liveTodayRecord && (
                    <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 tabular-nums whitespace-nowrap">
                      Today {computeSubtaskStats(liveTodayRecord.studyTasks ?? []).skipped}
                    </span>
                  )}
                </div>
                <p className="mt-2 font-mono text-2xl font-bold text-amber-700 dark:text-amber-300 tabular-nums leading-none">
                  {rangeSubtaskTotals.skippedPct}%
                </p>
                <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                  {rangeSubtaskTotals.skipped} skipped of {rangeSubtaskTotals.total} total
                </p>
              </div>

              {/* Total Tracked */}
              <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.06] px-3.5 py-3 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-400">
                    <ListChecks className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    Total Tracked
                  </span>
                  <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-violet-500/15 text-violet-800 dark:text-violet-300 tabular-nums whitespace-nowrap">
                    {rangeSubtaskTotals.remaining} left
                  </span>
                </div>
                <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums leading-none">
                  {rangeSubtaskTotals.total}
                </p>
                <div className="mt-2 flex h-1.5 w-full rounded-full overflow-hidden bg-slate-200/80 dark:bg-white/10">
                  <div
                    className="h-full bg-emerald-500 transition-[width] duration-300"
                    style={{
                      width: `${
                        rangeSubtaskTotals.total > 0
                          ? Math.round((rangeSubtaskTotals.completed / rangeSubtaskTotals.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                  <div
                    className="h-full bg-amber-500 transition-[width] duration-300"
                    style={{
                      width: `${
                        rangeSubtaskTotals.total > 0
                          ? Math.round((rangeSubtaskTotals.skipped / rangeSubtaskTotals.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                  Across {orderedRecords.length} {orderedRecords.length === 1 ? 'day' : 'days'}
                </p>
              </div>
            </div>

            {rangeSubtaskTotals.total > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-slate-200/70 dark:border-[#1E243B] bg-slate-50/50 dark:bg-white/[0.02] px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                <TrendingUp className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <p className="leading-relaxed">
                  {rangeSubtaskTotals.skippedPct >= 30
                    ? `Skip rate is ${rangeSubtaskTotals.skippedPct}% across this range — try breaking big study tasks into smaller, easier-to-finish steps.`
                    : rangeSubtaskTotals.completionPct >= 80
                    ? `Strong follow-through (${rangeSubtaskTotals.completionPct}% done) — your subtask sizing is dialed in.`
                    : `${rangeSubtaskTotals.remaining} ${rangeSubtaskTotals.remaining === 1 ? 'step' : 'steps'} remaining in this window — finishing small steps first builds momentum quickly.`}
                </p>
              </div>
            )}
          </div>
        ) : metric === 'study' ? (
          <div
            data-testid="study-chart-tiles"
            className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5"
          >
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#12172B] border border-slate-200/70 dark:border-[#1E243B] min-w-0">
              <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                <Sparkles className="w-3 h-3 text-amber-500 shrink-0" aria-hidden="true" />
                <span>Bonus work</span>
              </div>
              <p className="mt-1 font-mono text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                {rangeStudyInsights.bonusTasksCompleted + rangeStudyInsights.bonusSubtasksCompleted}{' '}
                <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                  / {rangeStudyInsights.bonusTasksTotal + rangeStudyInsights.bonusSubtasksTotal} done
                </span>
              </p>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#12172B] border border-slate-200/70 dark:border-[#1E243B] min-w-0">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Pace vs target</p>
              <p className="mt-1 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {rangeStudyInsights.timedCompletedOnTime} on time{' '}
                <span className="text-[10px] font-normal text-amber-600 dark:text-amber-400">
                  · {rangeStudyInsights.timedCompletedOverTime} over
                </span>
              </p>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#12172B] border border-slate-200/70 dark:border-[#1E243B] min-w-0">
              <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                <Clock className="w-3 h-3 text-violet-500 shrink-0" aria-hidden="true" />
                <span>Time logged</span>
              </div>
              <p className="mt-1 font-mono text-xs font-semibold text-violet-600 dark:text-violet-400 tabular-nums">
                {formatDurationCompact(rangeStudyInsights.totalActualMinutes)}{' '}
                <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                  / {formatDurationCompact(rangeStudyInsights.totalPlannedMinutes)} plan
                </span>
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-3 gap-2.5">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#12172B] border border-slate-200/70 dark:border-[#1E243B] min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <Trophy className="w-3 h-3 text-emerald-500 shrink-0" aria-hidden="true" />
                <span>Best day</span>
              </div>
              {archivedTrend.bestDay ? (
                <p className="mt-1 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 truncate tabular-nums">
                  {archivedTrend.bestDay.overallScore}%{' '}
                  <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    {archivedTrend.bestDay.dayLabel}
                  </span>
                </p>
              ) : (
                <p className="mt-1 font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                  No records
                </p>
              )}
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#12172B] border border-slate-200/70 dark:border-[#1E243B] min-w-0">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">vs earlier</p>
              <div className="mt-1 flex items-center gap-1 font-mono text-xs font-semibold tabular-nums">
                {archivedTrend.trendDelta >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5 text-rose-500 shrink-0" aria-hidden="true" />
                )}
                <span
                  className={
                    archivedTrend.trendDelta > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : archivedTrend.trendDelta < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-600 dark:text-slate-300'
                  }
                >
                  {records.length < 2
                    ? 'Baseline'
                    : `${archivedTrend.trendDelta > 0 ? '+' : ''}${archivedTrend.trendDelta}%`}
                </span>
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#12172B] border border-slate-200/70 dark:border-[#1E243B] min-w-0">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">vs yesterday</p>
              <div className="mt-1 flex items-center gap-1 font-mono text-xs font-semibold tabular-nums">
                {vsYesterday === null ? (
                  <span className="text-slate-500 dark:text-slate-400">—</span>
                ) : (
                  <>
                    {vsYesterday >= 0 ? (
                      <TrendingUp className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                    ) : (
                      <TrendingDown className="w-3.5 h-3.5 text-rose-500 shrink-0" aria-hidden="true" />
                    )}
                    <span
                      className={
                        vsYesterday > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : vsYesterday < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }
                    >
                      {vsYesterday > 0 ? '+' : ''}
                      {vsYesterday}%
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {onOpenFullProgress && (
        <button
          type="button"
          onClick={onOpenFullProgress}
          className="mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors shadow-sm"
        >
          <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>View Detailed Analytics</span>
        </button>
      )}
    </section>
  );
}
