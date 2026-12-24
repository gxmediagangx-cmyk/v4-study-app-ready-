'use client';

import React, { useMemo, useState } from 'react';
import { BookMarked, CheckCircle2, ChevronDown, ChevronUp, Circle, History } from 'lucide-react';
import {
  computeDaySummary,
  type DailyRecord,
  type DailyState,
} from '@/lib/daily-tracker';
import { HistoryTable } from './HistoryTable';

interface DailyLogsViewProps {
  records: DailyRecord[];
  dailyState: DailyState;
  onDeleteRecord: (id: string) => void;
  onOpenStudyPlan: () => void;
}

type LogFilter = 'all' | 'unfinished' | 'complete';

export function DailyLogsView({
  records,
  dailyState,
  onDeleteRecord,
  onOpenStudyPlan,
}: DailyLogsViewProps) {
  const [filter, setFilter] = useState<LogFilter>('all');
  const [todayExpanded, setTodayExpanded] = useState(true);

  const stats = useMemo(() => {
    const totalDays = records.length;
    let scoreSum = 0;
    let finishedTasks = 0;
    let totalTasks = 0;
    for (const r of records) {
      scoreSum += r.overallScore;
      finishedTasks += r.studyCompleted;
      totalTasks += r.studyTotal;
    }
    const avgScore = totalDays > 0 ? Math.round(scoreSum / totalDays) : 0;
    const unfinishedTasks = Math.max(0, totalTasks - finishedTasks);
    return { totalDays, avgScore, finishedTasks, unfinishedTasks, totalTasks };
  }, [records]);

  const filteredRecords = useMemo(() => {
    if (filter === 'unfinished') {
      return records.filter((r) => r.studyCompleted < r.studyTotal);
    }
    if (filter === 'complete') {
      return records.filter((r) => r.studyTotal > 0 && r.studyCompleted >= r.studyTotal);
    }
    return records;
  }, [records, filter]);

  const todaySummary = useMemo(() => computeDaySummary(dailyState), [dailyState]);
  const todayFinished = useMemo(
    () => dailyState.studyTasks.filter((t) => t.completed),
    [dailyState.studyTasks]
  );
  const todayUnfinished = useMemo(
    () => dailyState.studyTasks.filter((t) => !t.completed),
    [dailyState.studyTasks]
  );

  return (
    <div className="space-y-5">
      {/* Summary KPIs */}
      <section aria-label="Daily logs summary" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Days Saved</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats.totalDays}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Archived via Start New Day
          </p>
        </div>
        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Average Score</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-violet-600 dark:text-violet-400 tabular-nums">
            {stats.avgScore}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Across saved logs</p>
        </div>
        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Tasks Finished</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {stats.finishedTasks}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            of {stats.totalTasks} logged
          </p>
        </div>
        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Unfinished Tasks</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
            {stats.unfinishedTasks}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Left open at day end</p>
        </div>
      </section>

      {/* Live Preview of Today (not yet archived) */}
      <section className="bg-white dark:bg-[#0D111E] border border-violet-500/25 rounded-xl p-5 space-y-3">
        <button
          type="button"
          onClick={() => setTodayExpanded((v) => !v)}
          className="w-full flex flex-wrap items-center justify-between gap-3 text-left"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-400 shrink-0">
              <History className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Current Day · {dailyState.dayLabel || dailyState.dateKey}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Not saved to history yet · {todayFinished.length} finished · {todayUnfinished.length}{' '}
                unfinished · {todaySummary.overallScore}% overall
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {dailyState.dayNote.trim().length > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                <BookMarked className="w-3 h-3" aria-hidden="true" />
                <span>Note</span>
              </span>
            )}
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-500/20">
              Live Draft
            </span>
            {todayExpanded ? (
              <ChevronUp className="w-4 h-4 text-slate-400" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" aria-hidden="true" />
            )}
          </div>
        </button>

        {todayExpanded && (
          <div className="pt-2 border-t border-slate-100 dark:border-[#1A2036] grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Finished ({todayFinished.length})
              </p>
              {todayFinished.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No finished tasks yet today.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {todayFinished.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 px-2.5 py-1.5 rounded-lg bg-emerald-500/[0.06] border border-emerald-500/20"
                    >
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-emerald-500 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">{t.title}</span>
                      {t.subject && (
                        <span className="ml-auto text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                          {t.subject}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  Unfinished ({todayUnfinished.length})
                </p>
                <button
                  type="button"
                  onClick={onOpenStudyPlan}
                  className="text-[11px] font-medium text-violet-600 dark:text-violet-400 hover:underline"
                >
                  Open Study Plan
                </button>
              </div>
              {todayUnfinished.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {dailyState.studyTasks.length === 0
                    ? 'No tasks added today yet.'
                    : 'Everything planned for today is finished.'}
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {todayUnfinished.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 px-2.5 py-1.5 rounded-lg bg-amber-500/[0.06] border border-amber-500/20"
                    >
                      <Circle className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t.title}</span>
                      {t.subject && (
                        <span className="ml-auto text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                          {t.subject}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {dailyState.dayNote.trim().length > 0 && (
              <div className="md:col-span-2 pt-3 border-t border-slate-100 dark:border-[#1A2036] space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  <BookMarked className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Today&apos;s Daily Note / Voice Journal</span>
                </div>
                <p
                  dir="auto"
                  className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed rounded-lg bg-emerald-500/[0.05] border border-emerald-500/20 px-3 py-2.5"
                >
                  {dailyState.dayNote}
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: `All Days (${records.length})` },
            {
              id: 'unfinished',
              label: `Has Unfinished (${records.filter((r) => r.studyCompleted < r.studyTotal).length})`,
            },
            {
              id: 'complete',
              label: `All Done (${records.filter((r) => r.studyTotal > 0 && r.studyCompleted >= r.studyTotal).length})`,
            },
          ] as { id: LogFilter; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              filter === tab.id
                ? 'bg-violet-500/15 border-violet-500/40 text-violet-700 dark:text-violet-300'
                : 'bg-white dark:bg-[#0D111E] border-slate-200 dark:border-[#1E243B] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#13182B]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Expandable History Table */}
      <HistoryTable records={filteredRecords} onDeleteRecord={onDeleteRecord} />
    </div>
  );
}
