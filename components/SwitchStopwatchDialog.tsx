'use client';

import React, { useEffect } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  PauseCircle,
  PlayCircle,
  Timer,
} from 'lucide-react';
import { formatLiveTimerClock } from '@/lib/daily-tracker';

export type PendingSwitchKind = 'subtask' | 'task';

export type SwitchStopwatchAction =
  | 'pause-and-switch'
  | 'finish-and-switch'
  | 'continue-and-switch';

export interface PendingSwitchStopwatch {
  kind: PendingSwitchKind;
  fromTaskId: string;
  fromTaskTitle: string;
  fromSubject: string;
  fromSubtaskId: string | null;
  fromSubtaskTitle: string | null;
  fromSubtaskStepNumber: number | null;
  fromFocusedSec: number;
  toTaskId: string;
  toTaskTitle: string;
  toSubject: string;
  toSubtaskId: string | null;
  toSubtaskTitle: string | null;
  toSubtaskStepNumber: number | null;
  openFocusTab?: boolean;
}

interface SwitchStopwatchDialogProps {
  pending: PendingSwitchStopwatch | null;
  onAction: (action: SwitchStopwatchAction) => void;
  onCancel: () => void;
}

export function SwitchStopwatchDialog({
  pending,
  onAction,
  onCancel,
}: SwitchStopwatchDialogProps) {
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

  const isSubtaskSwitch = pending.kind === 'subtask';
  const canFinishSubtask = Boolean(pending.fromSubtaskId && pending.fromSubtaskTitle);

  const heading = isSubtaskSwitch
    ? 'Pause or Finish Current Subtask?'
    : 'Active Stopwatch Still Running';

  const lead = isSubtaskSwitch
    ? 'You can only focus on one subtask at a time. Pause this subtask’s focus time, mark it finished, or move the live timer to the next step.'
    : 'You can only focus on one stopwatch at a time. Pause the running focus time, finish its current subtask, or peek at the other stopwatch without pausing.';

  const fromLabel =
    isSubtaskSwitch && pending.fromSubtaskTitle
      ? `Step ${pending.fromSubtaskStepNumber ?? '?'}: ${pending.fromSubtaskTitle}`
      : pending.fromTaskTitle;

  const fromSubLabel = isSubtaskSwitch
    ? pending.fromTaskTitle
    : pending.fromSubtaskTitle
      ? `${pending.fromSubject} · Step ${pending.fromSubtaskStepNumber ?? '?'}: ${pending.fromSubtaskTitle}`
      : pending.fromSubject;

  const toLabel =
    isSubtaskSwitch && pending.toSubtaskTitle
      ? `Step ${pending.toSubtaskStepNumber ?? '?'}: ${pending.toSubtaskTitle}`
      : pending.toTaskTitle;

  const toSubLabel = isSubtaskSwitch ? pending.fromTaskTitle : pending.toSubject;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="switch-stopwatch-title"
      data-testid="switch-stopwatch-dialog"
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
            <Timer className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2
              id="switch-stopwatch-title"
              className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              {heading}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{lead}</p>
          </div>
        </div>

        <div className="mt-4 p-3.5 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg space-y-2.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              Running now · {formatLiveTimerClock(pending.fromFocusedSec)}
            </p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
              {fromLabel}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{fromSubLabel}</p>
          </div>

          <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500">
            <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-semibold uppercase tracking-wide">
              Switching to
            </span>
          </div>

          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
              {toLabel}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{toSubLabel}</p>
          </div>

          <p className="pt-1 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-200/70 dark:border-[#242B45]">
            Your banked focus time is saved either way, and shared elapsed keeps running until you
            press Save &amp; Stop.
          </p>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            data-testid="switch-stopwatch-pause"
            onClick={() => onAction('pause-and-switch')}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-amber-600 hover:bg-amber-500 text-white transition-colors"
          >
            <PauseCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {isSubtaskSwitch ? 'Pause Subtask & Switch' : 'Pause Focus & Switch'}
            </span>
          </button>

          {canFinishSubtask && (
            <button
              type="button"
              data-testid="switch-stopwatch-finish"
              onClick={() => onAction('finish-and-switch')}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Finish Subtask &amp; Switch</span>
            </button>
          )}

          <button
            type="button"
            data-testid="switch-stopwatch-continue"
            onClick={() => onAction('continue-and-switch')}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-[#242B45] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#151B30] transition-colors"
          >
            {isSubtaskSwitch ? (
              <>
                <PlayCircle className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>Move Live Timer to New Step</span>
              </>
            ) : (
              <>
                <Eye className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span>Switch View Only (Keep Running)</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="switch-stopwatch-cancel"
            onClick={onCancel}
            className="w-full px-4 py-2 text-sm font-medium rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#151B30] transition-colors"
          >
            Cancel (Stay Here)
          </button>
        </div>
      </div>
    </div>
  );
}
