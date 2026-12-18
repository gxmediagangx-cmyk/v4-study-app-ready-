'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  Flag,
  History,
  Layers,
  Save,
  Split,
} from 'lucide-react';
import {
  formatLiveTimerClock,
  formatSavedStudyDuration,
  groupStopwatchLogsByDay,
  normalizeSubject,
  splitSecondsToLoggedMinutes,
  type StopwatchLogAction,
  type StopwatchLogEntry,
} from '@/lib/daily-tracker';
import {
  loadStopwatchHistoryVisible,
  saveStopwatchHistoryVisible,
} from '@/lib/local-storage';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { getSubjectIcon } from './subject-icons';

interface StopwatchHistorySectionProps {
  logs: StopwatchLogEntry[];
  currentTaskId?: string | null;
  currentTaskTitle?: string | null;
  onDeleteLog?: (logId: string) => void;
  onClearAllLogs?: () => void;
}

const ACTION_META: Record<
  StopwatchLogAction,
  {
    label: string;
    badgeClass: string;
    accentClass: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  'save-stop': {
    label: 'Saved & Stopped',
    badgeClass:
      'text-sky-700 dark:text-sky-300 bg-sky-500/12 border-sky-500/30',
    accentClass: 'bg-sky-500',
    Icon: Save,
  },
  'finish-task': {
    label: 'Finished Task',
    badgeClass:
      'text-emerald-700 dark:text-emerald-300 bg-emerald-500/12 border-emerald-500/30',
    accentClass: 'bg-emerald-500',
    Icon: CheckCircle2,
  },
  'finish-subtask': {
    label: 'Finished Subtask',
    badgeClass:
      'text-violet-700 dark:text-violet-300 bg-violet-500/12 border-violet-500/30',
    accentClass: 'bg-violet-500',
    Icon: Flag,
  },
  split: {
    label: 'Logged Split',
    badgeClass:
      'text-amber-700 dark:text-amber-300 bg-amber-500/12 border-amber-500/30',
    accentClass: 'bg-amber-500',
    Icon: Split,
  },
};

function formatRecordedClockTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function StopwatchHistorySection({
  logs,
  currentTaskId = null,
  currentTaskTitle = null,
  onDeleteLog,
  onClearAllLogs,
}: StopwatchHistorySectionProps) {
  const [isVisible, setIsVisible] = useState(true);
  const [scope, setScope] = useState<'all' | 'current'>('all');

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      setIsVisible(loadStopwatchHistoryVisible());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleVisibility = () => {
    setIsVisible((prev) => {
      const next = !prev;
      saveStopwatchHistoryVisible(next);
      return next;
    });
  };

  const effectiveScope = currentTaskId ? scope : 'all';

  const currentTaskCount = useMemo(
    () => (currentTaskId ? logs.filter((entry) => entry.taskId === currentTaskId).length : 0),
    [logs, currentTaskId]
  );

  const filteredLogs = useMemo(() => {
    if (effectiveScope === 'current' && currentTaskId) {
      return logs.filter((entry) => entry.taskId === currentTaskId);
    }
    return logs;
  }, [effectiveScope, logs, currentTaskId]);

  const dayGroups = useMemo(
    () => groupStopwatchLogsByDay(filteredLogs),
    [filteredLogs]
  );

  return (
    <section
      aria-label="Saved Watch History"
      data-testid="stopwatch-history-section"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-2xl p-5 sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-violet-500/10 border border-violet-500/25 flex items-center justify-center text-violet-600 dark:text-violet-400 shrink-0">
            <History className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                Saved Watch History
              </h3>
              <span
                data-testid="stopwatch-history-count"
                className="font-mono text-xs px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#151B30] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#242B45] tabular-nums"
              >
                {logs.length} {logs.length === 1 ? 'record' : 'records'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Chronological log of Focused time, Elapsed time, logged minutes, and splits across your sessions.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isVisible && currentTaskId && logs.length > 0 && (
            <div
              role="group"
              aria-label="Filter watch history by task"
              className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#111629] border border-slate-200 dark:border-[#1E243B]"
            >
              <button
                type="button"
                data-testid="stopwatch-history-filter-all"
                onClick={() => setScope('all')}
                aria-pressed={effectiveScope === 'all'}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  effectiveScope === 'all'
                    ? 'bg-white dark:bg-[#1A213A] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                All Tasks ({logs.length})
              </button>
              <button
                type="button"
                data-testid="stopwatch-history-filter-current"
                onClick={() => setScope('current')}
                aria-pressed={effectiveScope === 'current'}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  effectiveScope === 'current'
                    ? 'bg-white dark:bg-[#1A213A] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Current Task ({currentTaskCount})
              </button>
            </div>
          )}

          <button
            type="button"
            data-testid="stopwatch-history-toggle"
            onClick={toggleVisibility}
            aria-expanded={isVisible}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#151B30] hover:bg-slate-200/80 dark:hover:bg-[#1B223B] border border-slate-200 dark:border-[#242B45] rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            {isVisible ? (
              <>
                <EyeOff className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span>Hide History</span>
                <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              </>
            ) : (
              <>
                <Eye className="w-4 h-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                <span>Show History ({logs.length})</span>
                <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              </>
            )}
          </button>

          {isVisible && logs.length > 0 && onClearAllLogs && (
            <ConfirmDeleteButton
              testId="stopwatch-history-clear-all"
              confirmTestId="stopwatch-history-clear-all-confirm"
              onConfirm={onClearAllLogs}
              label="Clear History"
              confirmLabel="Confirm Clear All"
              ariaLabel="Clear all saved watch history records"
              confirmAriaLabel="Confirm clear all saved watch history records"
              title="Delete all saved watch history records (does not delete task logged minutes)"
              icon="trash"
              iconClassName="w-3.5 h-3.5"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-rose-700 dark:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
              confirmClassName="inline-flex items-center px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition-colors whitespace-nowrap shrink-0"
              cancelClassName="inline-flex items-center justify-center p-2 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#171E36] hover:bg-slate-200 dark:hover:bg-[#1E2644] rounded-xl transition-colors shrink-0"
            />
          )}
        </div>
      </div>

      {/* Collapsible History Body */}
      {isVisible && (
        <div className="mt-5 pt-5 border-t border-slate-100 dark:border-[#1A2036]">
          {filteredLogs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#111629]/60 px-5 py-8 text-center">
              <Clock
                className="w-6 h-6 mx-auto text-slate-400 dark:text-slate-500"
                aria-hidden="true"
              />
              <p className="mt-2.5 text-sm font-medium text-slate-700 dark:text-slate-200">
                {effectiveScope === 'current' && currentTaskTitle
                  ? `No saved watch history yet for "${currentTaskTitle}"`
                  : 'No saved watch history yet'}
              </p>
              <p className="mt-1 max-w-lg mx-auto text-xs text-slate-500 dark:text-slate-400">
                Every time you press <span className="font-semibold">Save &amp; Stop</span>,{' '}
                <span className="font-semibold">Finish Task</span>,{' '}
                <span className="font-semibold">Finish Subtask</span>, or{' '}
                <span className="font-semibold">Log Split</span>, a full snapshot with Focused
                time, Elapsed time, and splits is automatically saved here.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {dayGroups.map((group) => (
                <div key={group.dateKey} className="space-y-3">
                  {/* Day Group Banner */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-[#1A2036]">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100">
                      <CalendarDays
                        className="w-4 h-4 text-violet-500 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {group.weekdayName}, {group.dayLabel}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>
                        {group.entries.length}{' '}
                        {group.entries.length === 1 ? 'entry' : 'entries'}
                      </span>
                      {(group.sessionsCount > 0 || group.splitsCount > 0) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {group.sessionsCount}{' '}
                            {group.sessionsCount === 1 ? 'save' : 'saves'}
                            {group.splitsCount > 0
                              ? ` · ${group.splitsCount} ${
                                  group.splitsCount === 1 ? 'split' : 'splits'
                                }`
                              : ''}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Chronological Cards (Newest First) */}
                  <ol
                    aria-label={`Saved watch entries for ${group.dayLabel}`}
                    className="space-y-3"
                  >
                    {group.entries.map((entry) => {
                      const meta = ACTION_META[entry.action] ?? ACTION_META['save-stop'];
                      const ActionIcon = meta.Icon;
                      const subject = normalizeSubject(entry.subject);
                      const { Icon: SubjectIcon, color: subjectColor } =
                        getSubjectIcon(subject);
                      const focusPct =
                        entry.elapsedSec > 0
                          ? Math.min(
                              100,
                              Math.round((entry.focusedSec / entry.elapsedSec) * 100)
                            )
                          : null;
                      const recordedTime = formatRecordedClockTime(entry.recordedAtMs);
                      const splits = entry.splits ?? [];

                      return (
                        <li
                          key={entry.id}
                          data-testid={`stopwatch-history-entry-${entry.id}`}
                          className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-[#1E243B] bg-slate-50/75 dark:bg-[#111629] p-4 transition-colors"
                        >
                          <div
                            className={`absolute left-0 top-0 bottom-0 w-1 ${meta.accentClass}`}
                            aria-hidden="true"
                          />

                          <div className="pl-2 space-y-3">
                            {/* Top Meta Row */}
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold rounded-md border ${meta.badgeClass}`}
                                >
                                  <ActionIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  <span>{meta.label}</span>
                                </span>

                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                                  <SubjectIcon
                                    className={`w-3.5 h-3.5 shrink-0 ${subjectColor}`}
                                    aria-hidden="true"
                                  />
                                  <span>{subject}</span>
                                </span>

                                {recordedTime && (
                                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                    · {recordedTime}
                                  </span>
                                )}
                              </div>

                              {onDeleteLog && (
                                <ConfirmDeleteButton
                                  testId={`stopwatch-history-delete-${entry.id}`}
                                  onConfirm={() => onDeleteLog(entry.id)}
                                  ariaLabel={`Delete saved watch record for '${entry.taskTitle}'`}
                                  confirmAriaLabel={`Confirm delete saved watch record for '${entry.taskTitle}'`}
                                  confirmLabel="Delete"
                                  title="Delete this saved watch record"
                                  compact
                                  icon="trash"
                                  iconClassName="w-3.5 h-3.5"
                                  className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors shrink-0"
                                />
                              )}
                            </div>

                            {/* Task & Subtask Title */}
                            <div className="min-w-0">
                              <p className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white leading-snug break-words">
                                {entry.taskTitle}
                              </p>
                              {entry.subtaskTitle ? (
                                <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                                  <Layers
                                    className="w-3.5 h-3.5 text-violet-500 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>Subtask: {entry.subtaskTitle}</span>
                                </p>
                              ) : entry.splitName ? (
                                <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                                  <Split
                                    className="w-3.5 h-3.5 text-amber-500 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>Split: {entry.splitName}</span>
                                </p>
                              ) : null}
                            </div>

                            {/* Timing Readouts Grid */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                              <div className="rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-[#1E243B] px-3 py-2">
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Focused
                                </p>
                                <p className="mt-0.5 font-mono text-sm sm:text-base font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                  {formatLiveTimerClock(entry.focusedSec)}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  {formatSavedStudyDuration(entry.focusedSec)}
                                </p>
                              </div>

                              <div className="rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-[#1E243B] px-3 py-2">
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Elapsed
                                </p>
                                <p className="mt-0.5 font-mono text-sm sm:text-base font-bold text-sky-700 dark:text-sky-400 tabular-nums">
                                  {formatLiveTimerClock(entry.elapsedSec)}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  {formatSavedStudyDuration(entry.elapsedSec)}
                                </p>
                              </div>

                              <div className="rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-[#1E243B] px-3 py-2">
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Focus Ratio
                                </p>
                                <p className="mt-0.5 font-mono text-sm sm:text-base font-bold text-slate-900 dark:text-white tabular-nums">
                                  {focusPct !== null ? `${focusPct}%` : '—'}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Focused / Elapsed
                                </p>
                              </div>

                              <div className="rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-[#1E243B] px-3 py-2">
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {entry.splitSec && entry.splitSec > 0
                                    ? 'Recorded Split'
                                    : 'Logged Total'}
                                </p>
                                <p className="mt-0.5 font-mono text-sm sm:text-base font-bold text-violet-700 dark:text-violet-300 tabular-nums">
                                  {entry.splitSec && entry.splitSec > 0
                                    ? formatLiveTimerClock(entry.splitSec)
                                    : entry.loggedMinutes !== undefined
                                    ? `${entry.loggedMinutes}m`
                                    : '—'}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  {entry.loggedMinutes !== undefined
                                    ? `${entry.loggedMinutes}m logged`
                                    : splits.length > 0
                                    ? `${splits.length} ${
                                        splits.length === 1 ? 'split' : 'splits'
                                      }`
                                    : 'Saved snapshot'}
                                </p>
                              </div>
                            </div>

                            {/* Ordered Session Splits Track */}
                            {splits.length > 0 && (
                              <div className="pt-2.5 border-t border-slate-200/70 dark:border-[#1B223B]">
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    Ordered Splits ({splits.length})
                                  </span>
                                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                    Total splits:{' '}
                                    {formatSavedStudyDuration(
                                      splits.reduce((acc, s) => acc + s, 0)
                                    )}
                                  </span>
                                </div>
                                <ol
                                  aria-label="Session splits in chronological order"
                                  className="flex flex-wrap items-center gap-2"
                                >
                                  {splits.map((sec, idx) => {
                                    const splitMin = splitSecondsToLoggedMinutes(sec);
                                    const splitLabel = entry.splitLabels?.[idx]?.trim() || '';
                                    return (
                                      <li
                                        key={`${entry.id}_split_${idx}`}
                                        title={splitLabel || undefined}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] font-mono text-[11px] tabular-nums max-w-full"
                                      >
                                        <span className="font-semibold text-violet-700 dark:text-violet-300 shrink-0">
                                          #{idx + 1}
                                        </span>
                                        {splitLabel && (
                                          <span className="font-sans text-slate-700 dark:text-slate-200 font-medium truncate max-w-[12rem]">
                                            {splitLabel}
                                          </span>
                                        )}
                                        <span className="text-slate-800 dark:text-slate-100 font-medium shrink-0">
                                          {formatLiveTimerClock(sec)}
                                        </span>
                                        {splitMin !== undefined && (
                                          <span className="text-emerald-700 dark:text-emerald-400">
                                            ({splitMin}m)
                                          </span>
                                        )}
                                      </li>
                                    );
                                  })}
                                </ol>
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
