'use client';

import React, { useMemo } from 'react';
import { CheckCircle2, Info, Target } from 'lucide-react';
import {
  computeRoutineAndTodoOverview,
  type DailyMissionHistoryEntry,
  type OtherStuffItem,
} from '@/lib/daily-tracker';

interface MissionsInsightsCardProps {
  items: OtherStuffItem[];
  history: DailyMissionHistoryEntry[];
  todayDateKey: string;
}

export function MissionsInsightsCard({
  items,
  history,
  todayDateKey,
}: MissionsInsightsCardProps) {
  const todayOverview = useMemo(
    () => computeRoutineAndTodoOverview(items),
    [items]
  );
  const todayStats = useMemo(
    () => ({
      done: todayOverview.done,
      total: todayOverview.total,
      pct: todayOverview.pct,
    }),
    [todayOverview]
  );

  const mergedSeries = useMemo(() => {
    const byDate = new Map<string, DailyMissionHistoryEntry>();
    for (const h of history) {
      byDate.set(h.dateKey, h);
    }
    if (todayStats.total > 0 || byDate.has(todayDateKey)) {
      byDate.set(todayDateKey, {
        dateKey: todayDateKey,
        done: todayStats.done,
        total: todayStats.total,
        pct: todayStats.pct,
      });
    }
    return Array.from(byDate.values())
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
      .slice(-14);
  }, [history, todayDateKey, todayStats]);

  const metrics = useMemo(() => {
    const tracked = mergedSeries.filter((e) => e.total > 0);
    const avgPct =
      tracked.length > 0
        ? Math.round(tracked.reduce((acc, e) => acc + e.pct, 0) / tracked.length)
        : 0;
    let bestStreak = 0;
    let current = 0;
    for (const e of tracked) {
      if (e.pct === 100) {
        current += 1;
        if (current > bestStreak) bestStreak = current;
      } else {
        current = 0;
      }
    }
    return { trackedDays: tracked.length, avgPct, bestStreak };
  }, [mergedSeries]);

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <section aria-label="Daily routines and to-dos summary" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Daily Routines</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {todayOverview.routinesDone}/{todayOverview.routinesTotal}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {todayOverview.routinesPct}% · {todayOverview.todosActive} open to-do{todayOverview.todosActive === 1 ? '' : 's'}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Average Rate</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-violet-600 dark:text-violet-400 tabular-nums">
            {metrics.avgPct}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Last 14 tracked days</p>
        </div>
        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Days Tracked</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {metrics.trackedDays}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">With routines or to-dos</p>
        </div>
        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Best 100% Streak</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-sky-600 dark:text-sky-400 tabular-nums">
            {metrics.bestStreak}d
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">All items completed</p>
        </div>
      </section>

      {/* Bar chart */}
      <section className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-500" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-white">
              Daily Routines &amp; To-Dos Completion
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
            <span>Last 14 entries</span>
          </span>
        </div>

        {mergedSeries.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-200 dark:border-[#242B45] rounded-xl">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              No daily routines or to-dos logged yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add a routine, one-off to-do, or saved set in Daily Routines &amp; To-Dos on the
              Dashboard to start tracking here.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-14 gap-2 items-end h-44 pt-4 border-b border-slate-200 dark:border-[#1E243B] pb-2"
                 style={{ gridTemplateColumns: `repeat(${mergedSeries.length}, minmax(0, 1fr))` }}>
              {mergedSeries.map((entry) => {
                const isToday = entry.dateKey === todayDateKey;
                const barHeightPct = Math.max(4, entry.pct);
                const shortDate = entry.dateKey.slice(5);
                return (
                  <div
                    key={entry.dateKey}
                    className="flex flex-col items-center justify-end h-full gap-1.5"
                    title={`${entry.dateKey}: ${entry.done}/${entry.total} (${entry.pct}%)`}
                  >
                    <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                      {entry.pct}%
                    </span>
                    <div className="w-full max-w-[34px] flex-1 flex items-end justify-center">
                      <div
                        style={{ height: `${barHeightPct}%` }}
                        className={`w-full rounded-t-md transition-all ${
                          entry.pct === 100
                            ? 'bg-emerald-500'
                            : isToday
                              ? 'bg-violet-500'
                              : entry.pct >= 50
                                ? 'bg-sky-500'
                                : 'bg-slate-400/70 dark:bg-slate-600'
                        }`}
                      />
                    </div>
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        isToday
                          ? 'font-bold text-violet-600 dark:text-violet-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isToday ? 'Today' : shortDate}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
        <Info className="w-4 h-4 text-violet-500 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong>Standalone tracking:</strong> Daily Routines &amp; To-Dos and saved sets are
          tracked purely here for personal consistency. Routines reset <strong>only</strong> when
          you press <strong>Start New Day</strong> (or click Reset manually), and they{' '}
          <strong>never contribute to or lower</strong> your Overall Progress %, Study %, Prayers %,
          Sleep %, or Recharge %.
        </p>
      </div>
    </div>
  );
}
