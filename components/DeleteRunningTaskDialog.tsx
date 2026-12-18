'use client';

import React, { useEffect } from 'react';
import { PauseCircle, Timer } from 'lucide-react';
import { formatLiveTimerClock } from '@/lib/daily-tracker';

export type PendingDeleteTimerState = 'running' | 'paused' | 'saved';

export interface PendingDeleteRunningTask {
  taskId: string;
  taskTitle: string;
  subject: string;
  timerState: PendingDeleteTimerState;
  focusedSec: number;
  savedFocusSec: number;
  hasSavedFocusHistory: boolean;
  elapsedWillKeepRunning: boolean;
}

interface DeleteRunningTaskDialogProps {
  pending: PendingDeleteRunningTask | null;
  onKeepFocus: () => void;
  onDeleteFocus: () => void;
  onCancel: () => void;
}

export function DeleteRunningTaskDialog({
  pending,
  onKeepFocus,
  onDeleteFocus,
  onCancel,
}: DeleteRunningTaskDialogProps) {
  useEffect(() => {
    if (!pending) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pending, onCancel]);

  if (!pending) return null;

  const isRunning = pending.timerState === 'running';
  const isPaused = pending.timerState === 'paused';

  const heading = isRunning
    ? 'Delete Task With Running Timer?'
    : isPaused
      ? 'Delete Task With Paused Focus Time?'
      : 'Delete Task With Saved Focus Time?';

  const lead = isRunning
    ? 'Its focus timer has been stopped. Choose whether to keep or delete this task’s focus time.'
    : isPaused
      ? 'This task has paused focus time. Choose whether to keep or delete this task’s focus time.'
      : 'This task has saved focus time. Choose whether to keep or delete this task’s focus time.';

  const focusLabel = isRunning
    ? 'Active focus'
    : isPaused
      ? 'Paused focus'
      : 'Saved focus';

  const primaryFocusSec =
    pending.focusedSec > 0 ? pending.focusedSec : pending.savedFocusSec;
  const showSeparateSavedHistory =
    pending.hasSavedFocusHistory &&
    pending.focusedSec > 0 &&
    pending.savedFocusSec > 0 &&
    pending.savedFocusSec !== pending.focusedSec;

  const elapsedNote = pending.elapsedWillKeepRunning
    ? 'Elapsed-time history is always kept, and the shared elapsed timer will keep running independently until you press Save & Stop.'
    : 'Elapsed-time history and the shared elapsed clock will always be kept. If focus time is removed from a saved record, only the focus-time data is cleared.';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-running-task-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCancel();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-6 shadow-xl my-auto">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            {isRunning ? (
              <PauseCircle className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Timer className="w-5 h-5" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h2
              id="delete-running-task-title"
              className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              {heading}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {lead}
            </p>
          </div>
        </div>

        <div className="mt-4 p-3.5 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg space-y-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
            {pending.taskTitle}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {pending.subject} · {focusLabel}: {formatLiveTimerClock(primaryFocusSec)}
            {showSeparateSavedHistory && (
              <> · Saved history: {formatLiveTimerClock(pending.savedFocusSec)}</>
            )}
          </p>
          {pending.hasSavedFocusHistory && pending.focusedSec > 0 && (
            <p className="pt-1 text-xs text-slate-600 dark:text-slate-300">
              Your choice applies to both this session and saved stopwatch logs for this task.
            </p>
          )}
          <p className="pt-1 text-xs text-slate-600 dark:text-slate-300">
            {elapsedNote}
          </p>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={onKeepFocus}
            className="w-full px-4 py-2.5 text-sm font-semibold rounded-lg bg-violet-600 hover:bg-violet-500 text-white transition-colors"
          >
            Keep Focus Time &amp; Delete Task
          </button>
          <button
            type="button"
            onClick={onDeleteFocus}
            className="w-full px-4 py-2.5 text-sm font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors"
          >
            Delete Focus Time &amp; Delete Task
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="w-full px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-[#242B45] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#151B30] transition-colors"
          >
            {isRunning ? 'Cancel (Leave Task Paused)' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
}
