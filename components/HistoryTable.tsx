'use client';

import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Search } from 'lucide-react';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import {
  computeRecordStudyProgressPct,
  computeSleepMetrics,
  computeStudyBreakdown,
  computeSubtaskStats,
  computeTaskProgress,
  evaluateDurationPerformance,
  formatSleepDuration,
  formatTime12h,
  hasSleepData,
  PRAYER_LIST,
  resolveTaskDuration,
  type DailyRecord,
} from '@/lib/daily-tracker';

interface HistoryTableProps {
  records: DailyRecord[];
  onDeleteRecord: (id: string) => void;
}

export function HistoryTable({ records, onDeleteRecord }: HistoryTableProps) {
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...records].sort((a, b) => {
      if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
      return b.archivedAtMs - a.archivedAtMs;
    });
    if (!q) return sorted;
    return sorted.filter(
      (r) =>
        r.dayLabel.toLowerCase().includes(q) ||
        r.dateKey.includes(q) ||
        r.dayNote.toLowerCase().includes(q) ||
        r.physicalNote.toLowerCase().includes(q) ||
        r.videoNote.toLowerCase().includes(q) ||
        r.friendsTalkedNote.toLowerCase().includes(q) ||
        r.friendsCalledNote.toLowerCase().includes(q) ||
        (r.studyTasks ?? []).some(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            (t.subject ?? '').toLowerCase().includes(q)
        )
    );
  }, [records, search]);

  const handleExportCsv = () => {
    const headers = [
      'Date',
      'Day Label',
      'Study Progress %',
      'Study Completed',
      'Study Total',
      'Bonus Items Done',
      'On-Time Pace Count',
      'Study Minutes Logged',
      'Subtasks Done',
      'Subtasks Skipped',
      'Subtasks Total',
      'Prayers Completed',
      'Friends Messaged 5+',
      'Friend Called',
      'Physical Activity',
      'Review Video',
      'Bedtime',
      'Wake-Up',
      'Sleep Duration (min)',
      'Wake Target (5-7 AM)',
      'Overall Score %',
      'Note',
    ];
    const rows = filtered.map((r) => {
      const sub = computeSubtaskStats(r.studyTasks ?? []);
      const bd = computeStudyBreakdown(r.studyTasks ?? []);
      const studyPct = computeRecordStudyProgressPct(r);
      const sleepMetrics = computeSleepMetrics(r.sleep, r.dateKey);
      return [
        r.dateKey,
        `"${r.dayLabel.replace(/"/g, '""')}"`,
        studyPct,
        r.studyCompleted,
        r.studyTotal,
        bd.bonusTasksCompleted + sub.bonusCompleted,
        bd.timedCompletedOnTime,
        bd.totalActualMinutes,
        sub.completed,
        sub.skipped,
        sub.total,
        r.prayersCompleted,
        r.friendsTalkedDone ? 'Yes' : 'No',
        r.friendsCalledDone ? 'Yes' : 'No',
        r.physicalDone ? 'Yes' : 'No',
        r.videoDone ? 'Yes' : 'No',
        r.sleep?.bedtime ? `"${formatTime12h(r.sleep.bedtime)}"` : '',
        r.sleep?.wakeTime ? `"${formatTime12h(r.sleep.wakeTime)}"` : '',
        sleepMetrics.durationMinutes ?? '',
        r.sleep?.wakeTime ? (sleepMetrics.wakeTarget.hit ? 'Yes' : 'No') : '',
        r.overallScore,
        `"${r.dayNote.replace(/"/g, '""')}"`,
      ];
    });
    const csv = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ruvo-daily-records.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      aria-labelledby="history-heading"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2
            id="history-heading"
            className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
          >
            Saved Daily Records
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Every day saved when you pressed Start New Day.
          </p>
        </div>
        {records.length > 0 && (
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] hover:bg-slate-50 dark:hover:bg-[#19203A] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        )}
      </div>

      {/* Search Bar */}
      <div className="mt-4 relative">
        <Search
          className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <label htmlFor="history-search" className="sr-only">
          Search saved records
        </label>
        <input
          id="history-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by date, friend note, or reflection note..."
          className="w-full pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="mt-6 py-10 border border-dashed border-slate-200 dark:border-[#242B45] rounded-xl text-center px-4">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {records.length === 0 ? 'No saved records yet' : 'No matching records'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {records.length === 0
              ? 'Complete your day and press Start New Day to archive your first real record.'
              : 'Try clearing your search filter.'}
          </p>
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#1E243B] text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4">Day</th>
                <th className="py-2.5 px-3 text-right">Study</th>
                <th className="py-2.5 px-3 text-right">Prayers</th>
                <th className="py-2.5 px-3 text-center">Friends</th>
                <th className="py-2.5 px-3 text-center">Activity</th>
                <th className="py-2.5 px-3 text-center">Video</th>
                <th className="py-2.5 px-3 text-right">Score</th>
                <th className="py-2.5 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1A2036] text-sm">
              {filtered.map((rec) => {
                const isExpanded = expandedId === rec.id;
                const subStats = computeSubtaskStats(rec.studyTasks ?? []);
                const studyBreakdown = computeStudyBreakdown(rec.studyTasks ?? []);
                const isBonusOnlyStudy =
                  studyBreakdown.regularTotal === 0 && studyBreakdown.bonusTasksTotal > 0;
                const studyPct = computeRecordStudyProgressPct(rec);
                const friendsCount =
                  (rec.friendsTalkedDone ? 1 : 0) + (rec.friendsCalledDone ? 1 : 0);
                return (
                  <React.Fragment key={rec.id}>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-[#12172B]/70 transition-colors">
                      <td className="py-3 pr-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {rec.dayLabel}
                        </div>
                        <div className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {rec.dateKey}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        <div>
                          {rec.studyTotal > 0 ? (
                            <>
                              <span
                                className={`font-semibold ${
                                  isBonusOnlyStudy
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : studyPct > 100
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-violet-600 dark:text-violet-400'
                                }`}
                              >
                                {isBonusOnlyStudy ? `+${studyPct}% bonus` : `${studyPct}%`}
                              </span>{' '}
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                ({rec.studyCompleted}/{rec.studyTotal})
                              </span>
                            </>
                          ) : (
                            '0/0'
                          )}
                        </div>
                        {subStats.total > 0 && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {subStats.completed} done
                            </span>
                            {subStats.skipped > 0 && (
                              <span className="text-amber-600 dark:text-amber-400">
                                {' '}· {subStats.skipped} skip
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-medium">
                        {rec.prayersCompleted}/5
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-xs font-medium tabular-nums">
                        <span
                          className={
                            friendsCount === 2
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : friendsCount === 1
                              ? 'text-sky-600 dark:text-sky-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }
                        >
                          {friendsCount}/2
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center text-xs font-medium">
                        {rec.physicalDone ? (
                          <span className="text-emerald-600 dark:text-emerald-400">Done</span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">Skipped</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center text-xs font-medium">
                        {rec.videoDone ? (
                          <span className="text-emerald-600 dark:text-emerald-400">Done</span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">Skipped</span>
                        )}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                          rec.overallScore > 100
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-violet-600 dark:text-violet-400'
                        }`}
                      >
                        {rec.overallScore}%
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : rec.id)}
                            aria-expanded={isExpanded}
                            aria-label={`Inspect details for ${rec.dayLabel}`}
                            className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1B223B] rounded-md"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>
                          <ConfirmDeleteButton
                            onConfirm={() => onDeleteRecord(rec.id)}
                            ariaLabel={`Delete record for ${rec.dayLabel}`}
                            confirmLabel="Delete"
                            iconClassName="w-4 h-4"
                            className="p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-md transition-colors"
                          />
                        </div>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-slate-50/70 dark:bg-[#111629]/80">
                        <td
                          colSpan={8}
                          className="px-4 py-4 text-xs text-slate-700 dark:text-slate-300 space-y-3"
                        >
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <p className="font-semibold text-slate-900 dark:text-slate-100">
                                Study Tasks
                              </p>
                              {rec.studyTasks.length === 0 ? (
                                <p className="mt-1 text-slate-500 dark:text-slate-400">
                                  No study items logged.
                                </p>
                              ) : (
                                <ul className="mt-1.5 space-y-1.5">
                                  {rec.studyTasks.map((t) => {
                                    const subs = t.subtasks ?? [];
                                    const activeSubs = subs.filter((s) => !s.cancelled);
                                    const subsDone = activeSubs.filter((s) => s.completed).length;
                                    const cancelledCount = subs.length - activeSubs.length;
                                    const tPct = Math.round(computeTaskProgress(t) * 100);
                                    const resolvedDur = resolveTaskDuration(t);
                                    const dur = evaluateDurationPerformance(
                                      resolvedDur.plannedMinutes,
                                      resolvedDur.actualMinutes,
                                      t.completed,
                                      {
                                        hideBonusPct: resolvedDur.hasSubtaskDurationPair,
                                        partialActuals: resolvedDur.hasPartialSubtaskActuals,
                                        allowSummedTotal:
                                          resolvedDur.plannedFromSubtasks ||
                                          resolvedDur.actualFromSubtasks,
                                      }
                                    );
                                    return (
                                      <li
                                        key={t.id}
                                        className={
                                          t.completed
                                            ? 'text-slate-700 dark:text-slate-200'
                                            : tPct > 0
                                            ? 'text-slate-600 dark:text-slate-300'
                                            : 'text-slate-400 dark:text-slate-500'
                                        }
                                      >
                                        <span>
                                          {t.completed ? '✓' : tPct > 0 ? '◐' : '○'}{' '}
                                          {t.isBonus && (
                                            <span className="font-semibold text-amber-600 dark:text-amber-400">
                                              [BONUS]{' '}
                                            </span>
                                          )}
                                          {t.subject && t.subject !== 'General' && (
                                            <span className="font-semibold text-violet-600 dark:text-violet-400">
                                              [{t.subject}]{' '}
                                            </span>
                                          )}
                                          <span className="whitespace-pre-wrap">{t.title}</span>
                                        </span>
                                        {dur.label && (
                                          <span
                                            title={dur.detail}
                                            className={`ml-1.5 font-mono text-[11px] whitespace-nowrap ${
                                              dur.status === 'on-time'
                                                ? 'text-emerald-600 dark:text-emerald-400'
                                                : dur.status === 'over-time'
                                                ? 'text-amber-600 dark:text-amber-400'
                                                : 'text-slate-500 dark:text-slate-400'
                                            }`}
                                          >
                                            ({dur.label})
                                          </span>
                                        )}
                                        {subs.length > 0 && (
                                          <span className="ml-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                            ({tPct}% · {subsDone}/{activeSubs.length} steps
                                            {cancelledCount > 0 ? `, ${cancelledCount} skipped` : ''})
                                          </span>
                                        )}
                                        {subs.some((s) => s.isBonus || s.plannedMinutes || s.actualMinutes) && (
                                          <ul className="mt-1 ml-4 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                            {subs
                                              .filter((s) => !s.cancelled && (s.isBonus || s.plannedMinutes || s.actualMinutes))
                                              .map((s) => {
                                                const sDur = evaluateDurationPerformance(
                                                  s.plannedMinutes,
                                                  s.actualMinutes,
                                                  s.completed
                                                );
                                                return (
                                                  <li key={s.id}>
                                                    {s.completed ? '✓' : '○'}{' '}
                                                    {s.isBonus && (
                                                      <span className="font-semibold text-amber-600 dark:text-amber-400">
                                                        [BONUS]{' '}
                                                      </span>
                                                    )}
                                                    <span className="whitespace-pre-wrap">{s.title}</span>
                                                    {sDur.label && (
                                                      <span
                                                        title={sDur.detail}
                                                        className={`ml-1.5 font-mono whitespace-nowrap ${
                                                          sDur.status === 'on-time'
                                                            ? 'text-emerald-600 dark:text-emerald-400'
                                                            : sDur.status === 'over-time'
                                                            ? 'text-amber-600 dark:text-amber-400'
                                                            : 'text-slate-500 dark:text-slate-400'
                                                        }`}
                                                      >
                                                        ({sDur.label})
                                                      </span>
                                                    )}
                                                  </li>
                                                );
                                              })}
                                          </ul>
                                        )}
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}
                            </div>
                            <div>
                              <p className="font-semibold text-slate-900 dark:text-slate-100">
                                Prayers, Connections &amp; Notes
                              </p>
                              <p className="mt-1 text-slate-700 dark:text-slate-300">
                                {PRAYER_LIST.map(
                                  (p) => `${p.name} ${rec.prayers[p.key] ? '✓' : '—'}`
                                ).join(' · ')}
                              </p>
                              <p className="mt-1.5 text-slate-700 dark:text-slate-300">
                                Friends: Message 5+ {rec.friendsTalkedDone ? '✓' : '—'} · Call friend{' '}
                                {rec.friendsCalledDone ? '✓' : '—'}
                              </p>
                              {rec.friendsTalkedNote && (
                                <p className="mt-1 text-slate-600 dark:text-slate-400">
                                  Friends messaged: {rec.friendsTalkedNote}
                                </p>
                              )}
                              {rec.friendsCalledNote && (
                                <p className="mt-1 text-slate-600 dark:text-slate-400">
                                  Friend call: {rec.friendsCalledNote}
                                </p>
                              )}
                              {rec.physicalNote && (
                                <p className="mt-1 text-slate-600 dark:text-slate-400">
                                  Activity: {rec.physicalNote}
                                </p>
                              )}
                              {rec.videoNote && (
                                <p className="mt-1 text-slate-600 dark:text-slate-400">
                                  Review video: {rec.videoNote}
                                </p>
                              )}
                              {hasSleepData(rec.sleep) && (() => {
                                const sm = computeSleepMetrics(rec.sleep, rec.dateKey);
                                const parts: string[] = [];
                                if (rec.sleep?.bedtime) parts.push(`Slept ${formatTime12h(rec.sleep.bedtime)}`);
                                if (rec.sleep?.wakeTime) parts.push(`Woke ${formatTime12h(rec.sleep.wakeTime)}`);
                                if (sm.durationMinutes !== null) {
                                  parts.push(formatSleepDuration(sm.durationMinutes));
                                }
                                if (rec.sleep?.wakeTime) {
                                  parts.push(sm.wakeTarget.hit ? '5–7 AM target ✓' : 'Outside 5–7 AM');
                                }
                                return (
                                  <div className="mt-1.5 space-y-0.5">
                                    <p className="text-slate-700 dark:text-slate-300 tabular-nums">
                                      <span className="font-medium text-indigo-600 dark:text-indigo-400">
                                        Sleep:
                                      </span>{' '}
                                      {parts.join(' · ')}
                                    </p>
                                    {rec.sleep?.note && (
                                      <p className="text-slate-500 dark:text-slate-400">
                                        Sleep note: {rec.sleep.note}
                                      </p>
                                    )}
                                  </div>
                                );
                              })()}
                              {rec.dayNote && (
                                <div className="mt-2.5 rounded-lg bg-emerald-500/[0.05] border border-emerald-500/20 px-3 py-2">
                                  <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-1">
                                    Daily Note / Voice Journal
                                  </p>
                                  <p
                                    dir="auto"
                                    className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed"
                                  >
                                    {rec.dayNote}
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
