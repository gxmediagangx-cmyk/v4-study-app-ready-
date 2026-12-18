'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Split } from 'lucide-react';
import { formatLiveTimerClock, LIMITS } from '@/lib/daily-tracker';

export interface PendingMarkSplit {
  taskId: string;
  taskTitle: string;
  subject: string;
  capturedAtMs: number;
  capturedFocusedSec: number;
  splitSec: number;
  loggedMinutes: number;
  isRunning: boolean;
  canAddSubtask: boolean;
  nextSplitNumber: number;
}

interface MarkSplitDialogProps {
  pending: PendingMarkSplit | null;
  onConfirm: (options: { splitName: string; addAsSubtask: boolean }) => void;
  onCancel: () => void;
}

function MarkSplitDialogForm({
  pending,
  onConfirm,
  onCancel,
}: {
  pending: PendingMarkSplit;
  onConfirm: (options: { splitName: string; addAsSubtask: boolean }) => void;
  onCancel: () => void;
}) {
  const [splitName, setSplitName] = useState('');
  const [mode, setMode] = useState<'split' | 'subtask'>('split');
  const [showError, setShowError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = splitName.trim();
    if (!trimmed) {
      setShowError(true);
      inputRef.current?.focus();
      return;
    }
    onConfirm({
      splitName: trimmed,
      addAsSubtask: mode === 'subtask' && pending.canAddSubtask,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mark-split-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCancel();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-6 shadow-xl my-auto"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Split className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2
              id="mark-split-dialog-title"
              className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Name Split #{pending.nextSplitNumber}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {pending.isRunning
                ? 'Your timer keeps running. Time spent typing will roll into the next split.'
                : 'Your timer stays paused and unchanged.'}
            </p>
          </div>
        </div>

        <div className="mt-4 p-3.5 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg space-y-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
            {pending.taskTitle}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {pending.subject} · Split time: {formatLiveTimerClock(pending.splitSec)} (
            {pending.loggedMinutes}m)
          </p>
        </div>

        <div className="mt-4">
          <label
            htmlFor="mark-split-name-input"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300"
          >
            Split name
          </label>
          <input
            ref={inputRef}
            id="mark-split-name-input"
            type="text"
            value={splitName}
            maxLength={LIMITS.MAX_TASK_TITLE_LEN}
            onChange={(e) => {
              setSplitName(e.target.value);
              if (showError && e.target.value.trim()) {
                setShowError(false);
              }
            }}
            placeholder={`e.g. Split ${pending.nextSplitNumber} or Reading section`}
            aria-invalid={showError}
            className="mt-1.5 w-full px-3 py-2 text-sm rounded-lg bg-white dark:bg-[#12172B] border border-slate-300 dark:border-[#2A3352] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500/40 focus:border-violet-500"
          />
          {showError && (
            <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
              Please enter a name for this split.
            </p>
          )}
        </div>

        <fieldset className="mt-4 space-y-2">
          <legend className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            How should this split be saved?
          </legend>
          <label className="mt-1.5 flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#12172B]/70 cursor-pointer hover:border-violet-400/60 transition-colors">
            <input
              type="radio"
              name="mark-split-mode"
              value="split"
              checked={mode === 'split'}
              onChange={() => setMode('split')}
              className="mt-0.5 accent-violet-600"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
                Save as a named split
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Keep this named split under the current task without creating a subtask.
              </span>
            </span>
          </label>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#12172B]/70 transition-colors ${
              pending.canAddSubtask
                ? 'cursor-pointer hover:border-violet-400/60'
                : 'opacity-55 cursor-not-allowed'
            }`}
          >
            <input
              type="radio"
              name="mark-split-mode"
              value="subtask"
              checked={mode === 'subtask'}
              disabled={!pending.canAddSubtask}
              onChange={() => setMode('subtask')}
              className="mt-0.5 accent-violet-600"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
                Add as a subtask under this task
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                {pending.canAddSubtask
                  ? 'Creates an incomplete subtask with this split’s focused time attached (counted once).'
                  : `This task already has the maximum of ${LIMITS.MAX_SUBTASKS} subtasks.`}
              </span>
            </span>
          </label>
        </fieldset>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="submit"
            className="w-full px-4 py-2.5 text-sm font-semibold rounded-lg bg-violet-600 hover:bg-violet-500 text-white transition-colors"
          >
            {mode === 'subtask' && pending.canAddSubtask
              ? 'Save Split & Add Subtask'
              : 'Save Named Split'}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="w-full px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-[#242B45] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#151B30] transition-colors"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

export function MarkSplitDialog({
  pending,
  onConfirm,
  onCancel,
}: MarkSplitDialogProps) {
  if (!pending) return null;
  return (
    <MarkSplitDialogForm
      key={`${pending.taskId}_${pending.capturedAtMs}`}
      pending={pending}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
