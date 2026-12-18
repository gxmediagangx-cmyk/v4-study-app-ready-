'use client';

import React, { useMemo, useState } from 'react';
import { Clock, Flame, Target, Timer, TrendingUp } from 'lucide-react';
import {
  computeDayFocusFromLogs,
  computeSharedStudySessionStats,
  formatSavedStudyDuration,
  type DailyRecord,
  type DailyState,
  type StopwatchLogEntry,
} from '@/lib/daily-tracker';

type RangeMode = '7' | '14' | '30' | 'all';
type ChartShapeMode = 'bars' | 'points' | 'origin' | 'smooth';

const FOCUS_SHAPE_KEY = 'ruvo_focus_insights_chart_shape';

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

interface DailyFocusPoint {
  id: string;
  dateKey: string;
  dayLabel: string;
  focusedSec: number;
  elapsedSec: number;
  gapSec: number;
  focusPct: number | null;
  isLiveToday: boolean;
}

interface FocusTimeInsightsCardProps {
  records: DailyRecord[];
  dailyState: DailyState;
  stopwatchLogs?: StopwatchLogEntry[];
}

function getFocusTone(pct: number | null): {
  text: string;
  bar: string;
  badgeBg: string;
  border: string;
  cardBg: string;
  verdict: string;
} {
  if (pct === null) {
    return {
      text: 'text-slate-600 dark:text-slate-300',
      bar: 'bg-slate-400',
      badgeBg: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
      border: 'border-slate-200 dark:border-[#1E243B]',
      cardBg: 'bg-slate-50/70 dark:bg-white/[0.03]',
      verdict: 'Run the Focus Stopwatch to measure focus density.',
    };
  }
  if (pct >= 75) {
    return {
      text: 'text-emerald-700 dark:text-emerald-400',
      bar: 'bg-emerald-500',
      badgeBg: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
      border: 'border-emerald-500/30',
      cardBg: 'bg-emerald-500/[0.06]',
      verdict: 'Strong focus density — very little time leaking between blocks.',
    };
  }
  if (pct >= 50) {
    return {
      text: 'text-violet-700 dark:text-violet-400',
      bar: 'bg-violet-500',
      badgeBg: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
      border: 'border-violet-500/30',
      cardBg: 'bg-violet-500/[0.06]',
      verdict: 'Solid pace — tightening long breaks will raise your focus % fast.',
    };
  }
  return {
    text: 'text-amber-700 dark:text-amber-400',
    bar: 'bg-amber-500',
    badgeBg: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
    border: 'border-amber-500/30',
    cardBg: 'bg-amber-500/[0.07]',
    verdict: 'High break/idle gap — try pausing only for short, intentional breaks.',
  };
}

function formatCompactDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  if (safe === 0) return '0m';
  return formatSavedStudyDuration(safe)
    .replace(/\s*\bhr\b/g, 'h')
    .replace(/\s*\bmin\b/g, 'm')
    .replace(/\s*\bsec\b/g, 's');
}

export function FocusTimeInsightsCard({
  records,
  dailyState,
  stopwatchLogs = [],
}: FocusTimeInsightsCardProps) {
  const [range, setRange] = useState<RangeMode>('7');
  const [includeToday, setIncludeToday] = useState(true);
  const [chartShape, setChartShape] = useState<ChartShapeMode>(() => {
    if (typeof window === 'undefined') return 'bars';
    try {
      const saved = window.localStorage.getItem(FOCUS_SHAPE_KEY);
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
      window.localStorage.setItem(FOCUS_SHAPE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const allPoints = useMemo<DailyFocusPoint[]>(() => {
    const sorted = [...records].sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      return a.archivedAtMs - b.archivedAtMs;
    });

    const MAX_DAY_SEC = 86_400; // 24 hours max in a single day

    const mapped: DailyFocusPoint[] = sorted.map((rec) => {
      const refNowMs = rec.archivedAtMs > 0 ? rec.archivedAtMs : undefined;
      const stats = computeSharedStudySessionStats(
        rec.studyTasks ?? [],
        refNowMs,
        rec.retainedTaskTimers ?? []
      );
      const fromLogs = computeDayFocusFromLogs(stopwatchLogs, rec.dateKey);
      const focusedSec = Math.min(MAX_DAY_SEC, Math.max(0, stats.totalFocusedSec, fromLogs.focusedSec));
      const elapsedSec = Math.min(
        MAX_DAY_SEC,
        Math.max(stats.sharedElapsedSec, fromLogs.elapsedSec, focusedSec)
      );
      const gapSec = Math.max(0, elapsedSec - focusedSec);
      const focusPct =
        elapsedSec > 0
          ? Math.min(100, Math.round((focusedSec / elapsedSec) * 100))
          : null;
      return {
        id: rec.id,
        dateKey: rec.dateKey,
        dayLabel: rec.dayLabel,
        focusedSec,
        elapsedSec,
        gapSec,
        focusPct,
        isLiveToday: false,
      };
    });

    if (includeToday) {
      const todayStats = computeSharedStudySessionStats(
        dailyState.studyTasks ?? [],
        undefined,
        dailyState.retainedTaskTimers ?? [],
        {
          startedAt: dailyState.sharedElapsedStartedAt,
          stoppedAt: dailyState.sharedElapsedStoppedAt,
        }
      );
      const todayFromLogs = computeDayFocusFromLogs(stopwatchLogs, dailyState.dateKey);
      const rawFocused = Math.max(todayStats.totalFocusedSec, todayFromLogs.focusedSec);
      const rawElapsed = Math.max(todayStats.sharedElapsedSec, todayFromLogs.elapsedSec, rawFocused);
      if (rawFocused > 0 || rawElapsed > 0 || mapped.length > 0) {
        const focusedSec = Math.min(MAX_DAY_SEC, Math.max(0, rawFocused));
        const elapsedSec = Math.min(MAX_DAY_SEC, Math.max(rawElapsed, focusedSec));
        const gapSec = Math.max(0, elapsedSec - focusedSec);
        const focusPct =
          elapsedSec > 0
            ? Math.min(100, Math.round((focusedSec / elapsedSec) * 100))
            : null;
        mapped.push({
          id: '__live_today_focus__',
          dateKey: dailyState.dateKey,
          dayLabel: `${dailyState.dayLabel} (Today)`,
          focusedSec,
          elapsedSec,
          gapSec,
          focusPct,
          isLiveToday: true,
        });
      }
    }

    return mapped;
  }, [records, dailyState, stopwatchLogs, includeToday]);

  const visiblePoints = useMemo(() => {
    if (range === 'all') return allPoints;
    const limit = Number(range);
    const archivedOnly = allPoints.filter((p) => !p.isLiveToday);
    const todayPt = allPoints.find((p) => p.isLiveToday);
    const sliced = archivedOnly.slice(-limit);
    return todayPt ? [...sliced, todayPt] : sliced;
  }, [allPoints, range]);

  const timedPoints = useMemo(
    () => visiblePoints.filter((p) => p.elapsedSec > 0 || p.focusedSec > 0),
    [visiblePoints]
  );

  const summary = useMemo(() => {
    const todayPt = allPoints.find((p) => p.isLiveToday) ?? null;
    if (timedPoints.length === 0) {
      return {
        avgFocusedSec: 0,
        avgElapsedSec: 0,
        avgGapSec: 0,
        avgFocusPct: null as number | null,
        totalFocusedSec: 0,
        bestFocusDay: null as DailyFocusPoint | null,
        bestPctDay: null as DailyFocusPoint | null,
        todayPt,
      };
    }

    const totalFocusedSec = timedPoints.reduce((acc, p) => acc + p.focusedSec, 0);
    const totalElapsedSec = timedPoints.reduce((acc, p) => acc + p.elapsedSec, 0);
    const totalGapSec = timedPoints.reduce((acc, p) => acc + p.gapSec, 0);
    const count = timedPoints.length;

    const avgFocusedSec = Math.round(totalFocusedSec / count);
    const avgElapsedSec = Math.round(totalElapsedSec / count);
    const avgGapSec = Math.round(totalGapSec / count);
    const avgFocusPct =
      totalElapsedSec > 0
        ? Math.min(100, Math.round((totalFocusedSec / totalElapsedSec) * 100))
        : null;

    const bestFocusDay = timedPoints.reduce((best, p) =>
      p.focusedSec > best.focusedSec ? p : best
    );
    const bestPctDay = timedPoints.reduce((best, p) =>
      (p.focusPct ?? -1) > (best.focusPct ?? -1) ? p : best
    );

    return {
      avgFocusedSec,
      avgElapsedSec,
      avgGapSec,
      avgFocusPct,
      totalFocusedSec,
      bestFocusDay,
      bestPctDay,
      todayPt,
    };
  }, [timedPoints, allPoints]);

  const inspectedPoint = useMemo(() => {
    if (visiblePoints.length === 0) return null;
    if (selectedId) {
      const found = visiblePoints.find((p) => p.id === selectedId);
      if (found) return found;
    }
    return visiblePoints[visiblePoints.length - 1];
  }, [visiblePoints, selectedId]);

  const focusTone = getFocusTone(summary.avgFocusPct);

  const chartWidth = 860;
  const chartHeight = 225;
  const padLeft = 48;
  const padRight = 20;
  const padTop = 30;
  const padBottom = 34;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const baseLineY = padTop + plotH;

  const maxSec = useMemo(() => {
    const peak = visiblePoints.reduce(
      (m, p) => Math.max(m, p.elapsedSec, p.focusedSec),
      0
    );
    if (peak <= 0) return 3600;
    const hours = Math.ceil(peak / 3600);
    return Math.max(3600, hours * 3600);
  }, [visiblePoints]);

  const yTicks = useMemo(() => {
    const steps = 4;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const ratio = i / steps;
      const valSec = Math.round(maxSec * ratio);
      const y = baseLineY - ratio * plotH;
      const label = valSec === 0 ? '0h' : valSec >= 3600 ? `${(valSec / 3600).toFixed(valSec % 3600 === 0 ? 0 : 1)}h` : `${Math.round(valSec / 60)}m`;
      return { y, label, valSec };
    });
  }, [maxSec, baseLineY, plotH]);

  const coachingLine = useMemo(() => {
    if (timedPoints.length === 0) {
      return 'Start a Focus Stopwatch session to track your daily focused time, elapsed window, and focus percentage.';
    }
    if (summary.todayPt && summary.todayPt.focusPct !== null && summary.avgFocusPct !== null && timedPoints.length >= 2) {
      const diff = summary.todayPt.focusPct - summary.avgFocusPct;
      if (diff >= 5) {
        return `Today's focus density (${summary.todayPt.focusPct}%) is +${diff}% above your ${range === 'all' ? 'all-time' : `${range}-day`} average — keep protecting those blocks.`;
      }
      if (diff <= -5) {
        return `Today's focus density (${summary.todayPt.focusPct}%) is ${diff}% below your average (${summary.avgFocusPct}%) — a short reset and cleaner breaks can turn it around.`;
      }
    }
    if (summary.bestFocusDay && summary.bestFocusDay.focusedSec > 0) {
      return `Best focus day in this range: ${summary.bestFocusDay.dayLabel} (${formatCompactDuration(summary.bestFocusDay.focusedSec)}${summary.bestFocusDay.focusPct !== null ? ` · ${summary.bestFocusDay.focusPct}% focus` : ''}).`;
    }
    return focusTone.verdict;
  }, [timedPoints.length, summary, range, focusTone.verdict]);

  return (
    <section
      aria-label="Focus time and efficiency insights"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4 sm:p-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Timer className="w-4 h-4" aria-hidden="true" />
            </span>
            <h2 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
              Focus &amp; Time Insights
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Compare focused study time against your full elapsed window to spot where breaks turn into leaks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIncludeToday((prev) => !prev)}
            aria-pressed={includeToday}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
              includeToday
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : 'border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#13182B] text-slate-500 dark:text-slate-400'
            }`}
          >
            {includeToday ? 'Today: On' : 'Today: Off'}
          </button>

          <label htmlFor="focus-insights-shape" className="sr-only">
            Focus insights graph shape
          </label>
          <select
            id="focus-insights-shape"
            data-testid="focus-insights-shape"
            value={chartShape}
            onChange={(e) => handleSelectShape(e.target.value as ChartShapeMode)}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] rounded-md focus:outline-none focus:border-violet-500"
          >
            <option value="bars">Shape: Bars</option>
            <option value="points">Shape: Points</option>
            <option value="origin">Shape: From 0</option>
            <option value="smooth">Shape: Smooth</option>
          </select>

          <label htmlFor="focus-insights-range" className="sr-only">
            Focus insights range
          </label>
          <select
            id="focus-insights-range"
            value={range}
            onChange={(e) => setRange(e.target.value as RangeMode)}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] rounded-md focus:outline-none focus:border-violet-500"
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
        {/* Daily Focus Time */}
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
              Avg Focus Time
            </span>
            {summary.todayPt && summary.todayPt.focusedSec > 0 && (
              <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 tabular-nums">
                Today {formatCompactDuration(summary.todayPt.focusedSec)}
              </span>
            )}
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums leading-none">
            {formatCompactDuration(summary.avgFocusedSec)}
          </p>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
            {summary.bestFocusDay && summary.bestFocusDay.focusedSec > 0
              ? `Best: ${formatCompactDuration(summary.bestFocusDay.focusedSec)} · Total: ${formatCompactDuration(summary.totalFocusedSec)}`
              : 'Per timed study day'}
          </p>
        </div>

        {/* Daily Elapsed Time */}
        <div className="rounded-xl border border-sky-500/25 bg-sky-500/[0.06] px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-400">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              Avg Elapsed Time
            </span>
            {summary.todayPt && summary.todayPt.elapsedSec > 0 && (
              <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-sky-500/15 text-sky-800 dark:text-sky-300 tabular-nums">
                Today {formatCompactDuration(summary.todayPt.elapsedSec)}
              </span>
            )}
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums leading-none">
            {formatCompactDuration(summary.avgElapsedSec)}
          </p>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
            {timedPoints.length > 0
              ? `Avg break/gap: ${formatCompactDuration(summary.avgGapSec)}`
              : 'Full start-to-finish window'}
          </p>
        </div>

        {/* Focus Percentage */}
        <div className={`rounded-xl border px-4 py-3.5 ${focusTone.border} ${focusTone.cardBg}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide ${focusTone.text}`}>
              <Target className="w-3.5 h-3.5" aria-hidden="true" />
              Focus Percentage
            </span>
            {summary.todayPt && summary.todayPt.focusPct !== null && (
              <span className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums ${focusTone.badgeBg}`}>
                Today {summary.todayPt.focusPct}%
              </span>
            )}
          </div>
          <p className={`mt-2 font-mono text-2xl font-bold tabular-nums leading-none ${focusTone.text}`}>
            {summary.avgFocusPct !== null ? `${summary.avgFocusPct}%` : '—'}
          </p>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${focusTone.bar}`}
              style={{ width: `${summary.avgFocusPct ?? 0}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            {summary.bestPctDay && summary.bestPctDay.focusPct !== null
              ? `Best density: ${summary.bestPctDay.focusPct}% (${summary.bestPctDay.dateKey.slice(5)})`
              : 'Focused ÷ Elapsed time'}
          </p>
        </div>
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        {chartShape === 'bars' ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-500/35 border border-sky-400/60" aria-hidden="true" />
              Elapsed window (outer bar)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" aria-hidden="true" />
              Focused time (inner bar)
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 border-t-2 border-dashed border-sky-400" aria-hidden="true" />
              Elapsed window (dashed)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 border-t-2 border-emerald-500" aria-hidden="true" />
              Focused time (solid)
            </span>
          </>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="font-mono font-semibold text-violet-600 dark:text-violet-400">%</span>
          Focus density per day
        </span>
      </div>

      {/* Overlaid Bar Chart: Focused inside Elapsed */}
      {timedPoints.length === 0 ? (
        <div className="mt-3 py-8 border border-dashed border-slate-200 dark:border-[#242B45] rounded-xl text-center px-4">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No stopwatch sessions recorded yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Use the Focus Stopwatch while studying to unlock your daily Focus Time, Elapsed Time, and Focus % chart.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-2 w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              role="img"
              aria-label="Daily focused time compared to elapsed time"
              className="w-full h-auto block select-none"
            >
              {/* Horizontal gridlines */}
              {yTicks.map((tick, idx) => (
                <g key={`${tick.valSec}-${idx}`}>
                  <line
                    x1={padLeft}
                    y1={tick.y}
                    x2={chartWidth - padRight}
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

              {/* Render selected shape */}
              {chartShape !== 'bars' &&
                (() => {
                  const n = visiblePoints.length;
                  const pts = visiblePoints.map((pt, idx) => {
                    const cx =
                      chartShape === 'origin'
                        ? padLeft + ((idx + 1) / Math.max(1, n)) * plotW
                        : n === 1
                        ? padLeft + plotW / 2
                        : padLeft + (idx / (n - 1)) * plotW;
                    const fy = baseLineY - (pt.focusedSec / maxSec) * plotH;
                    const ey = baseLineY - (pt.elapsedSec / maxSec) * plotH;
                    return { ...pt, cx, fy, ey };
                  });

                  return (
                    <g data-testid={`focus-shape-${chartShape}`}>
                      {chartShape === 'origin' && (
                        <>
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
                        </>
                      )}

                      {chartShape === 'smooth' ? (
                        <>
                          <path
                            d={buildSmoothCurvePath(pts.map((p) => ({ x: p.cx, y: p.ey })))}
                            fill="none"
                            stroke="#38BDF8"
                            strokeWidth="2.2"
                            strokeDasharray="4 4"
                            strokeLinecap="round"
                          />
                          <path
                            d={buildSmoothCurvePath(pts.map((p) => ({ x: p.cx, y: p.fy })))}
                            fill="none"
                            stroke="#10B981"
                            strokeWidth="2.75"
                            strokeLinecap="round"
                          />
                        </>
                      ) : (
                        <>
                          <polyline
                            fill="none"
                            stroke="#38BDF8"
                            strokeWidth="2.2"
                            strokeDasharray="4 4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={`${chartShape === 'origin' ? `${padLeft.toFixed(1)},${baseLineY.toFixed(1)} ` : ''}${pts
                              .map((p) => `${p.cx.toFixed(1)},${p.ey.toFixed(1)}`)
                              .join(' ')}`}
                          />
                          <polyline
                            fill="none"
                            stroke="#10B981"
                            strokeWidth="2.75"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={`${chartShape === 'origin' ? `${padLeft.toFixed(1)},${baseLineY.toFixed(1)} ` : ''}${pts
                              .map((p) => `${p.cx.toFixed(1)},${p.fy.toFixed(1)}`)
                              .join(' ')}`}
                          />
                        </>
                      )}

                      {chartShape === 'origin' && (
                        <>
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
                        </>
                      )}

                      {pts.map((pt) => {
                        const slotW = plotW / Math.max(1, n);
                        const isSelected = inspectedPoint?.id === pt.id;
                        const xLabel = pt.isLiveToday ? 'Today' : pt.dateKey.slice(5);
                        return (
                          <g
                            key={pt.id}
                            tabIndex={0}
                            role="button"
                            aria-label={`${pt.dayLabel}: Focused ${formatCompactDuration(pt.focusedSec)}, Elapsed ${formatCompactDuration(pt.elapsedSec)}${pt.focusPct !== null ? `, ${pt.focusPct}% focus` : ''}`}
                            onClick={() => setSelectedId(pt.id)}
                            onMouseEnter={() => setSelectedId(pt.id)}
                            onFocus={() => setSelectedId(pt.id)}
                            className="cursor-pointer focus:outline-none"
                          >
                            <rect
                              x={pt.cx - slotW / 2}
                              y={padTop - 8}
                              width={slotW}
                              height={plotH + 34}
                              fill={isSelected ? 'rgba(139,92,246,0.08)' : 'transparent'}
                              rx="6"
                            />
                            <circle
                              cx={pt.cx}
                              cy={pt.ey}
                              r={isSelected ? 4 : 3}
                              fill="#38BDF8"
                              className="stroke-white dark:stroke-[#0D111E]"
                              strokeWidth="1.2"
                            />
                            <circle
                              cx={pt.cx}
                              cy={pt.fy}
                              r={isSelected ? 4.5 : 3.5}
                              fill="#10B981"
                              className="stroke-white dark:stroke-[#0D111E]"
                              strokeWidth="1.2"
                            />
                            {pt.focusPct !== null && (
                              <text
                                x={pt.cx}
                                y={Math.max(14, Math.min(pt.fy, pt.ey) - 8)}
                                textAnchor="middle"
                                className="fill-emerald-600 dark:fill-emerald-400 text-[10px] font-mono font-semibold"
                              >
                                {pt.focusPct}%
                              </text>
                            )}
                            <text
                              x={pt.cx}
                              y={baseLineY + 18}
                              textAnchor="middle"
                              className={`text-[10px] font-mono ${
                                pt.isLiveToday
                                  ? 'fill-violet-600 dark:fill-violet-400 font-semibold'
                                  : isSelected
                                  ? 'fill-slate-900 dark:fill-white font-semibold'
                                  : 'fill-slate-400 dark:fill-slate-500'
                              }`}
                            >
                              {xLabel}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  );
                })()}

              {/* Bars */}
              {chartShape === 'bars' && (
                <g data-testid="focus-shape-bars">
                  <line
                    x1={padLeft}
                    y1={baseLineY}
                    x2={chartWidth - padRight}
                    y2={baseLineY}
                    className="stroke-slate-300 dark:stroke-slate-600/70"
                    strokeWidth="1.25"
                  />
                  {visiblePoints.map((pt, idx) => {
                    const slotW = plotW / Math.max(1, visiblePoints.length);
                    const barW = Math.min(34, Math.max(12, slotW * 0.48));
                    const cx = padLeft + slotW * idx + slotW / 2;
                    const x = cx - barW / 2;
                    const elapsedH = pt.elapsedSec > 0 ? Math.max(3, (pt.elapsedSec / maxSec) * plotH) : 0;
                    const focusedH = pt.focusedSec > 0 ? Math.max(3, (pt.focusedSec / maxSec) * plotH) : 0;
                    const elapsedY = baseLineY - elapsedH;
                    const focusedY = baseLineY - focusedH;
                    const isSelected = inspectedPoint?.id === pt.id;
                    const pct = pt.focusPct;
                    const innerFill =
                      pct === null
                        ? '#64748B'
                        : pct >= 75
                        ? '#10B981'
                        : pct >= 50
                        ? '#8B5CF6'
                        : '#F59E0B';
                    const xLabel = pt.isLiveToday ? 'Today' : pt.dateKey.slice(5);

                    return (
                      <g
                        key={pt.id}
                        tabIndex={0}
                        role="button"
                        aria-label={`${pt.dayLabel}: Focused ${formatCompactDuration(pt.focusedSec)}, Elapsed ${formatCompactDuration(pt.elapsedSec)}${pct !== null ? `, ${pct}% focus` : ''}`}
                        onClick={() => setSelectedId(pt.id)}
                        onMouseEnter={() => setSelectedId(pt.id)}
                        onFocus={() => setSelectedId(pt.id)}
                        className="cursor-pointer focus:outline-none"
                      >
                        <rect
                          x={padLeft + slotW * idx}
                          y={padTop}
                          width={slotW}
                          height={plotH + 24}
                          fill={isSelected ? 'rgba(139,92,246,0.07)' : 'transparent'}
                          rx="4"
                        />
                        {elapsedH > 0 && (
                          <rect
                            x={x}
                            y={elapsedY}
                            width={barW}
                            height={elapsedH}
                            rx="3"
                            className="fill-sky-500/20 stroke-sky-400/55"
                            strokeWidth={isSelected ? '1.6' : '1'}
                          />
                        )}
                        {focusedH > 0 && (
                          <rect
                            x={x + Math.min(2.5, barW * 0.1)}
                            y={focusedY}
                            width={Math.max(4, barW - Math.min(5, barW * 0.2))}
                            height={focusedH}
                            rx="2"
                            fill={innerFill}
                            fillOpacity={pt.isLiveToday ? 0.92 : 0.95}
                          />
                        )}
                        {pct !== null && (
                          <text
                            x={cx}
                            y={Math.max(14, (elapsedH > 0 ? elapsedY : focusedY) - 6)}
                            textAnchor="middle"
                            className={`text-[10px] font-mono font-semibold ${
                              pct >= 75
                                ? 'fill-emerald-600 dark:fill-emerald-400'
                                : pct >= 50
                                ? 'fill-violet-600 dark:fill-violet-400'
                                : 'fill-amber-600 dark:fill-amber-400'
                            }`}
                          >
                            {pct}%
                          </text>
                        )}
                        <text
                          x={cx}
                          y={baseLineY + 18}
                          textAnchor="middle"
                          className={`text-[10px] font-mono ${
                            pt.isLiveToday
                              ? 'fill-violet-600 dark:fill-violet-400 font-semibold'
                              : isSelected
                              ? 'fill-slate-900 dark:fill-white font-semibold'
                              : 'fill-slate-400 dark:fill-slate-500'
                          }`}
                        >
                          {xLabel}
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}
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
                    Focused {formatCompactDuration(inspectedPoint.focusedSec)}
                  </span>
                  <span className="text-sky-700 dark:text-sky-400 font-semibold">
                    Elapsed {formatCompactDuration(inspectedPoint.elapsedSec)}
                  </span>
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">
                    Gap {formatCompactDuration(inspectedPoint.gapSec)}
                    {inspectedPoint.elapsedSec > 0 && inspectedPoint.gapSec > 0
                      ? ` (${Math.round((inspectedPoint.gapSec / inspectedPoint.elapsedSec) * 100)}%)`
                      : ''}
                  </span>
                  <span className="text-violet-700 dark:text-violet-400 font-bold">
                    {inspectedPoint.focusPct !== null ? `${inspectedPoint.focusPct}%` : '—'}
                  </span>
                </div>
              </div>

              {inspectedPoint.elapsedSec > 0 && (
                <div className="mt-2 flex h-2 w-full rounded-full overflow-hidden bg-slate-200/80 dark:bg-white/10">
                  <div
                    className="h-full bg-emerald-500 transition-[width] duration-300"
                    style={{
                      width: `${Math.min(100, Math.round((inspectedPoint.focusedSec / inspectedPoint.elapsedSec) * 100))}%`,
                    }}
                  />
                  <div
                    className="h-full bg-sky-500/40 transition-[width] duration-300"
                    style={{
                      width: `${Math.max(0, 100 - Math.min(100, Math.round((inspectedPoint.focusedSec / inspectedPoint.elapsedSec) * 100)))}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Actionable Coaching Takeaway */}
      <div className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200/70 dark:border-[#1E243B] bg-slate-50/50 dark:bg-white/[0.02] px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
        <TrendingUp className="w-3.5 h-3.5 mt-0.5 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
        <p className="leading-relaxed">{coachingLine}</p>
      </div>
    </section>
  );
}
