'use client';

import React, { useEffect } from 'react';
import { AlertTriangle, Clock, X } from 'lucide-react';
import { formatSavedStudyDuration } from '@/lib/daily-tracker';

export interface PendingLogTimeConfirmation {
  kind: 'task' | 'subtask';
  taskId: string;
  subtaskId?: string;
  targetTitle: string;
  plannedMinutes?: number;
  currentLoggedMinutes?: number;
  currentFocusSec: number;
  nextActualMinutes?: number;
  hasTimer: boolean;
  timedSubtaskCount?: number;
  actionMode?: 'log-time' | 'clear-subtask-time';
}

interface ConfirmLogTimeDialogProps {
  pending: PendingLogTimeConfirmation | null;
  onConfirm: () => void;
  onCancel: () => void;
}

function formatMinutesLabel(min: number | undefined): string {
  if (min === undefined || !Number.isFinite(min) || min <= 0) return 'None';
  return Number.isInteger(min) ? `${min} min` : `${min} min`;
}

export function ConfirmLogTimeDialog({
  pending,
  onConfirm,
  onCancel,
}: ConfirmLogTimeDialogProps) {
  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending, onCancel]);

  if (!pending) return null;

  const currentCompareMin =
    pending.hasTimer && pending.currentFocusSec > 0
      ? pending.currentFocusSec / 60
      : pending.currentLoggedMinutes ?? 0;
  const nextMin = pending.nextActualMinutes ?? 0;
  const deltaMin = Math.round((nextMin - currentCompareMin) * 10) / 10;
  const isLowering = currentCompareMin > 0 && nextMin < currentCompareMin - 0.05;
  const isClearSubtaskMode = pending.actionMode === 'clear-subtask-time';
  const isClearing = isClearSubtaskMode || pending.nextActualMinutes === undefined;
  const isMultiSubtaskParent =
    pending.kind === 'task' && (pending.timedSubtaskCount ?? 0) > 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-log-time-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#242B45] bg-white dark:bg-[#0D111E] p-5 sm:p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isLowering
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'bg-violet-500/15 text-violet-600 dark:text-violet-400'
              }`}
            >
              {isLowering ? (
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Clock className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="confirm-log-time-title"
                className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white"
              >
                {isClearSubtaskMode
                  ? 'Delete subtask logged time?'
                  : isClearing
                    ? 'Clear logged time?'
                    : 'Confirm logged time'}
              </h2>
              <p
                dir="auto"
                className="text-xs text-slate-500 dark:text-slate-400 truncate"
              >
                {pending.kind === 'subtask' ? 'Subtask: ' : 'Task: '}
                {pending.targetTitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#171E34] transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-[#1E243B] bg-slate-50 dark:bg-[#090D18] p-3.5 space-y-2 text-xs tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Current focus time</span>
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
              {pending.hasTimer && pending.currentFocusSec > 0
                ? formatSavedStudyDuration(pending.currentFocusSec)
                : formatMinutesLabel(pending.currentLoggedMinutes)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">New logged time</span>
            <span
              className={`font-mono font-semibold ${
                isLowering
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {isClearing ? 'Cleared (0 min)' : formatMinutesLabel(pending.nextActualMinutes)}
            </span>
          </div>
        </div>

        {isLowering ? (
          <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
            {isClearing
              ? `This will clear ${formatSavedStudyDuration(
                  Math.round(currentCompareMin * 60)
                )} of focus time. Make sure you didn't tap this by mistake.`
              : `This is ${Math.abs(deltaMin)} min lower than your current focus time. Confirming will replace it with exactly ${formatMinutesLabel(
                  pending.nextActualMinutes
                )}.`}
          </p>
        ) : (
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Your logged time and focus time will stay synced to{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {formatMinutesLabel(pending.nextActualMinutes)}
            </span>{' '}
            exactly—no extra minutes added.
          </p>
        )}

        {isMultiSubtaskParent && !isClearing && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            This task has {pending.timedSubtaskCount} timed steps, so they will be adjusted together
            to total {formatMinutesLabel(pending.nextActualMinutes)} exactly.
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#242B45] hover:bg-slate-100 dark:hover:bg-[#151C32] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors ${
              isLowering
                ? 'bg-amber-600 hover:bg-amber-500'
                : 'bg-violet-600 hover:bg-violet-500'
            }`}
          >
            {isClearSubtaskMode
              ? 'Delete Time'
              : isClearing
                ? 'Clear Time'
                : 'Confirm & Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
