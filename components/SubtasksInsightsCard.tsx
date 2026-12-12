'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, ListChecks, SkipForward, TrendingUp } from 'lucide-react';
import {
  computeSubtaskStats,
  type DailyRecord,
  type DailyState,
} from '@/lib/daily-tracker';

type RangeMode = '7' | '14' | '30' | 'all';
type ChartShapeMode = 'bars' | 'points' | 'origin' | 'smooth';

const SUBTASKS_SHAPE_KEY = 'ruvo_subtasks_chart_shape';

interface DailySubtaskPoint {
  id: string;
  dateKey: string;
  dayLabel: string;
  completed: number;
  skipped: number;
  remaining: number;
  activeTotal: number;
  total: number;
  donePct: number;
  skippedPct: number;
  isLiveToday: boolean;
}

interface SubtasksInsightsCardProps {
  records: DailyRecord[];
  dailyState: DailyState;
}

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

export function SubtasksInsightsCard({
  records,
  dailyState,
}: SubtasksInsightsCardProps) {
  const [range, setRange] = useState<RangeMode>('14');
  const [includeToday, setIncludeToday] = useState(true);
  const [chartShape, setChartShape] = useState<ChartShapeMode>(() => {
    if (typeof window === 'undefined') return 'bars';
    try {
      const saved = window.localStorage.getItem(SUBTASKS_SHAPE_KEY);
      if (saved === 'bars' || saved === 'points' || saved === 'origin' || saved === 'smooth') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'bars';
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const handleSelectShape = (next: ChartShapeMode) => {
    setChartShape(next);
    try {
      window.localStorage.setItem(SUBTASKS_SHAPE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const allPoints = useMemo<DailySubtaskPoint[]>(() => {
    const sorted = [...records].sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      return a.archivedAtMs - b.archivedAtMs;
    });

    const mapped: DailySubtaskPoint[] = sorted.map((rec) => {
      const s = computeSubtaskStats(rec.studyTasks ?? []);
      return {
        id: rec.id,
        dateKey: rec.dateKey,
        dayLabel: rec.dayLabel,
        completed: s.completed,
        skipped: s.skipped,
        remaining: s.remaining,
        activeTotal: s.activeTotal,
        total: s.total,
        donePct: s.completionPct,
        skippedPct: s.skippedPct,
        isLiveToday: false,
      };
    });

    if (includeToday) {
      const s = computeSubtaskStats(dailyState.studyTasks ?? []);
      if (s.total > 0 || mapped.length > 0) {
        mapped.push({
          id: '__live_today_subtasks__',
          dateKey: dailyState.dateKey,
          dayLabel: `${dailyState.dayLabel} (Today)`,
          completed: s.completed,
          skipped: s.skipped,
          remaining: s.remaining,
          activeTotal: s.activeTotal,
          total: s.total,
          donePct: s.completionPct,
          skippedPct: s.skippedPct,
          isLiveToday: true,
        });
      }
    }

    return mapped;
  }, [records, dailyState, includeToday]);

  const visiblePoints = useMemo(() => {
    if (range === 'all') return allPoints;
    const limit = Number(range);
    const archivedOnly = allPoints.filter((p) => !p.isLiveToday);
    const todayPt = allPoints.find((p) => p.isLiveToday);
    const sliced = archivedOnly.slice(-limit);
    return todayPt ? [...sliced, todayPt] : sliced;
  }, [allPoints, range]);

  const trackedPoints = useMemo(
    () => visiblePoints.filter((p) => p.total > 0),
    [visiblePoints]
  );

  const summary = useMemo(() => {
    const todayPt = allPoints.find((p) => p.isLiveToday) ?? null;
    if (trackedPoints.length === 0) {
      return {
        avgDonePct: 0,
        avgSkippedPct: 0,
        totalCompleted: 0,
        totalSkipped: 0,
        totalActive: 0,
        totalRemaining: 0,
        totalAll: 0,
        bestDay: null as DailySubtaskPoint | null,
        highestSkipDay: null as DailySubtaskPoint | null,
        todayPt,
      };
    }

    const totalCompleted = trackedPoints.reduce((acc, p) => acc + p.completed, 0);
    const totalSkipped = trackedPoints.reduce((acc, p) => acc + p.skipped, 0);
    const totalActive = trackedPoints.reduce((acc, p) => acc + p.activeTotal, 0);
    const totalRemaining = trackedPoints.reduce((acc, p) => acc + p.remaining, 0);
    const totalAll = trackedPoints.reduce((acc, p) => acc + p.total, 0);

    const avgDonePct = totalActive > 0 ? Math.round((totalCompleted / totalActive) * 100) : 0;
    const avgSkippedPct = totalAll > 0 ? Math.round((totalSkipped / totalAll) * 100) : 0;

    const bestDay = trackedPoints.reduce((best, p) =>
      p.donePct > best.donePct ? p : best
    );
    const highestSkipDay = trackedPoints.reduce((worst, p) =>
      p.skippedPct > worst.skippedPct ? p : worst
    );

    return {
      avgDonePct,
      avgSkippedPct,
      totalCompleted,
      totalSkipped,
      totalActive,
      totalRemaining,
      totalAll,
      bestDay,
      highestSkipDay,
      todayPt,
    };
  }, [trackedPoints, allPoints]);

  const inspectedPoint = useMemo(() => {
    if (visiblePoints.length === 0) return null;
    if (selectedId) {
      const found = visiblePoints.find((p) => p.id === selectedId);
      if (found) return found;
    }
    return visiblePoints[visiblePoints.length - 1];
  }, [visiblePoints, selectedId]);

  const chartWidth = 860;
  const chartHeight = 225;
  const padLeft = 44;
  const padRight = 24;
  const padTop = 30;
  const padBottom = 34;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const baseLineY = padTop + plotH;

  const plotPoints = useMemo(() => {
    const n = visiblePoints.length;
    return visiblePoints.map((pt, idx) => {
      const x =
        chartShape === 'origin'
          ? padLeft + ((idx + 1) / Math.max(1, n)) * plotW
          : chartShape === 'bars'
          ? padLeft + (plotW / Math.max(1, n)) * idx + (plotW / Math.max(1, n)) / 2
          : n === 1
          ? padLeft + plotW / 2
          : padLeft + (idx / (n - 1)) * plotW;
      const doneY = baseLineY - (Math.min(100, Math.max(0, pt.donePct)) / 100) * plotH;
      const skipY = baseLineY - (Math.min(100, Math.max(0, pt.skippedPct)) / 100) * plotH;
      return { ...pt, x, doneY, skipY };
    });
  }, [visiblePoints, chartShape, plotW, plotH, baseLineY]);

  const yTicks = [0, 25, 50, 75, 100].map((v) => ({
    val: v,
    label: `${v}%`,
    y: baseLineY - (v / 100) * plotH,
  }));

  const coachingLine = useMemo(() => {
    if (trackedPoints.length === 0) {
      return 'Add subtasks to your daily study tasks to track completion vs. skipped habits.';
    }
    if (summary.highestSkipDay && summary.highestSkipDay.skipped > 0) {
      return `Most skips in this range: ${summary.highestSkipDay.dayLabel} (${summary.highestSkipDay.skipped} skipped · ${summary.highestSkipDay.skippedPct}%). Best completion: ${summary.bestDay?.dayLabel ?? ''} (${summary.bestDay?.donePct ?? 0}%).`;
    }
    return `Zero subtasks skipped in this range — strong follow-through (${summary.avgDonePct}% done across ${summary.totalActive} active subtasks).`;
  }, [trackedPoints.length, summary]);

  return (
    <section
      aria-label="Subtasks completion and skipping insights"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4 sm:p-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <ListChecks className="w-4 h-4" aria-hidden="true" />
            </span>
            <h2 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
              Subtasks &amp; Skipping Insights
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Track how many planned subtasks you finish versus skip — cleanly separated without overlapping lines.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIncludeToday((prev) => !prev)}
            aria-pressed={includeToday}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
              includeToday
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#13182B] text-slate-500 dark:text-slate-400'
            }`}
          >
            {includeToday ? 'Today: On' : 'Today: Off'}
          </button>

          <label htmlFor="subtasks-shape-select" className="sr-only">
            Subtasks graph shape
          </label>
          <select
            id="subtasks-shape-select"
            data-testid="subtasks-shape-select"
            value={chartShape}
            onChange={(e) => handleSelectShape(e.target.value as ChartShapeMode)}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] rounded-md focus:outline-none focus:border-emerald-500"
          >
            <option value="bars">Shape: Bars</option>
            <option value="points">Shape: Points</option>
            <option value="origin">Shape: From 0</option>
            <option value="smooth">Shape: Smooth</option>
          </select>

          <label htmlFor="subtasks-insights-range" className="sr-only">
            Subtasks insights range
          </label>
          <select
            id="subtasks-insights-range"
            value={range}
            onChange={(e) => setRange(e.target.value as RangeMode)}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] rounded-md focus:outline-none focus:border-emerald-500"
          >
            <option value="7">7 Days</option>
            <option value="14">14 Days</option>
            <option value="30">30 Days</option>
            <option value="all">All Time</option>
          </select>
        </div>
      </div>

      {/* 3 Color-Coded KPI Cards */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Completed */}
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Done Rate
            </span>
            {summary.todayPt && summary.todayPt.total > 0 && (
              <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 tabular-nums">
                Today {summary.todayPt.donePct}%
              </span>
            )}
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums leading-none">
            {summary.avgDonePct}%
          </p>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
            {summary.totalCompleted} done of {summary.totalActive} active
          </p>
        </div>

        {/* Skipped */}
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
              <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
              Skip Rate
            </span>
            {summary.todayPt && summary.todayPt.total > 0 && (
              <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 tabular-nums">
                Today {summary.todayPt.skipped}
              </span>
            )}
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-700 dark:text-amber-300 tabular-nums leading-none">
            {summary.avgSkippedPct}%
          </p>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
            {summary.totalSkipped} skipped of {summary.totalAll} total
          </p>
        </div>

        {/* Follow-through Split */}
        <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.06] px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-400">
              <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
              Total Tracked
            </span>
            {summary.bestDay && (
              <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-violet-500/15 text-violet-800 dark:text-violet-300 tabular-nums">
                Best {summary.bestDay.donePct}%
              </span>
            )}
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums leading-none">
            {summary.totalAll}
          </p>
          <div className="mt-2 flex h-1.5 w-full rounded-full overflow-hidden bg-slate-200/80 dark:bg-white/10">
            <div
              className="h-full bg-emerald-500 transition-[width] duration-300"
              style={{
                width: `${summary.totalAll > 0 ? Math.round((summary.totalCompleted / summary.totalAll) * 100) : 0}%`,
              }}
            />
            <div
              className="h-full bg-amber-500 transition-[width] duration-300"
              style={{
                width: `${summary.totalAll > 0 ? Math.round((summary.totalSkipped / summary.totalAll) * 100) : 0}%`,
              }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
            {summary.totalRemaining} remaining across {trackedPoints.length} {trackedPoints.length === 1 ? 'day' : 'days'}
          </p>
        </div>
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" aria-hidden="true" />
          Done %
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" aria-hidden="true" />
          Skipped %
        </span>
      </div>

      {trackedPoints.length === 0 ? (
        <div className="mt-3 py-8 border border-dashed border-slate-200 dark:border-[#242B45] rounded-xl text-center px-4">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No subtasks recorded yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Break your study tasks into subtasks to track completion and skip patterns here.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-2 w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              role="img"
              aria-label="Daily subtask completion and skip rate"
              className="w-full h-auto block select-none"
            >
              {/* Gridlines */}
              {yTicks.map((tick) => (
                <g key={tick.val}>
                  <line
                    x1={padLeft}
                    y1={tick.y}
                    x2={chartWidth - padRight}
                    y2={tick.y}
                    className="stroke-slate-200 dark:stroke-[#1B223B]"
                    strokeDasharray={tick.val === 0 ? undefined : '3 3'}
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

              {/* Graph Shapes */}
              {chartShape === 'bars' ? (
                <g data-testid="subtasks-shape-bars">
                  {plotPoints.map((pt) => {
                    const slotW = plotW / Math.max(1, plotPoints.length);
                    const barW = Math.min(18, Math.max(7, slotW * 0.28));
                    const doneH = pt.donePct > 0 ? Math.max(3, baseLineY - pt.doneY) : 0;
                    const skipH = pt.skippedPct > 0 ? Math.max(3, baseLineY - pt.skipY) : 0;
                    const gap = 3;
                    return (
                      <g key={`sb-${pt.id}`}>
                        {doneH > 0 && (
                          <rect
                            x={pt.x - barW - gap / 2}
                            y={pt.doneY}
                            width={barW}
                            height={doneH}
                            rx="2"
                            fill="#10B981"
                            fillOpacity="0.9"
                          />
                        )}
                        {skipH > 0 && (
                          <rect
                            x={pt.x + gap / 2}
                            y={pt.skipY}
                            width={barW}
                            height={skipH}
                            rx="2"
                            fill="#F59E0B"
                            fillOpacity="0.9"
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              ) : chartShape === 'origin' ? (
                <g data-testid="subtasks-shape-origin">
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
                    x2={chartWidth - padRight + 4}
                    y2={baseLineY}
                    className="stroke-slate-400/70 dark:stroke-slate-500/70"
                    strokeWidth="1.25"
                  />
                  <polyline
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={`${padLeft.toFixed(1)},${baseLineY.toFixed(1)} ${plotPoints
                      .map((p) => `${p.x.toFixed(1)},${p.doneY.toFixed(1)}`)
                      .join(' ')}`}
                  />
                  <polyline
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={`${padLeft.toFixed(1)},${baseLineY.toFixed(1)} ${plotPoints
                      .map((p) => `${p.x.toFixed(1)},${p.skipY.toFixed(1)}`)
                      .join(' ')}`}
                  />
                  <circle
                    cx={padLeft}
                    cy={baseLineY}
                    r="3"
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
                <g data-testid="subtasks-shape-smooth">
                  <path
                    d={buildSmoothCurvePath(plotPoints.map((p) => ({ x: p.x, y: p.doneY })))}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="2.75"
                    strokeLinecap="round"
                  />
                  <path
                    d={buildSmoothCurvePath(plotPoints.map((p) => ({ x: p.x, y: p.skipY })))}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="2.25"
                    strokeLinecap="round"
                  />
                </g>
              ) : (
                <g data-testid="subtasks-shape-points">
                  <polyline
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={plotPoints
                      .map((p) => `${p.x.toFixed(1)},${p.doneY.toFixed(1)}`)
                      .join(' ')}
                  />
                  <polyline
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={plotPoints
                      .map((p) => `${p.x.toFixed(1)},${p.skipY.toFixed(1)}`)
                      .join(' ')}
                  />
                </g>
              )}

              {/* Interactive columns, dots, labels & x-axis dates */}
              {plotPoints.map((pt, idx) => {
                const slotW = plotW / Math.max(1, plotPoints.length);
                const isSelected = inspectedPoint?.id === pt.id;
                const xLabel = pt.isLiveToday ? 'Today' : pt.dateKey.slice(5);
                const showDate =
                  plotPoints.length <= 10 ||
                  idx === 0 ||
                  idx === plotPoints.length - 1 ||
                  isSelected ||
                  idx % Math.ceil(plotPoints.length / 7) === 0;

                return (
                  <g
                    key={pt.id}
                    onClick={() => setSelectedId(pt.id)}
                    onMouseEnter={() => setSelectedId(pt.id)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={pt.x - slotW / 2}
                      y={padTop - 8}
                      width={slotW}
                      height={plotH + 34}
                      fill={isSelected ? 'rgba(16,185,129,0.06)' : 'transparent'}
                      rx="6"
                    />
                    {chartShape !== 'bars' && (
                      <>
                        <circle
                          cx={pt.x}
                          cy={pt.doneY}
                          r={isSelected ? 4.5 : 3.2}
                          fill="#10B981"
                          className="stroke-white dark:stroke-[#0D111E]"
                          strokeWidth="1.2"
                        />
                        <circle
                          cx={pt.x}
                          cy={pt.skipY}
                          r={isSelected ? 4 : 2.8}
                          fill="#F59E0B"
                          className="stroke-white dark:stroke-[#0D111E]"
                          strokeWidth="1.2"
                        />
                      </>
                    )}
                    {showDate && (
                      <text
                        x={pt.x}
                        y={baseLineY + 18}
                        textAnchor="middle"
                        className={`text-[10px] font-mono ${
                          isSelected
                            ? 'fill-slate-900 dark:fill-white font-semibold'
                            : 'fill-slate-400 dark:fill-slate-500'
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

          {/* Selected Day Breakdown Bar */}
          {inspectedPoint && (
            <div className="mt-3 rounded-xl border border-slate-200/80 dark:border-[#1E243B] bg-slate-50/70 dark:bg-[#12172A]/80 px-3.5 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {inspectedPoint.dayLabel}
                </span>
                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums">
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                    Done {inspectedPoint.completed}/{inspectedPoint.activeTotal} ({inspectedPoint.donePct}%)
                  </span>
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">
                    Skipped {inspectedPoint.skipped} ({inspectedPoint.skippedPct}%)
                  </span>
                  <span className="text-slate-600 dark:text-slate-400 font-medium">
                    Left {inspectedPoint.remaining}
                  </span>
                </div>
              </div>

              {inspectedPoint.total > 0 && (
                <div className="mt-2 flex h-2 w-full rounded-full overflow-hidden bg-slate-200/80 dark:bg-white/10">
                  <div
                    className="h-full bg-emerald-500 transition-[width] duration-300"
                    style={{
                      width: `${Math.round((inspectedPoint.completed / inspectedPoint.total) * 100)}%`,
                    }}
                  />
                  <div
                    className="h-full bg-amber-500 transition-[width] duration-300"
                    style={{
                      width: `${Math.round((inspectedPoint.skipped / inspectedPoint.total) * 100)}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Actionable Takeaway */}
      <div className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200/70 dark:border-[#1E243B] bg-slate-50/50 dark:bg-white/[0.02] px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
        <TrendingUp className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        <p className="leading-relaxed">{coachingLine}</p>
      </div>
    </section>
  );
}
