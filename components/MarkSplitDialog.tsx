'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Pencil, Split } from 'lucide-react';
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

export interface PendingEditSplit {
  taskId: string;
  splitIndex: number;
  taskTitle: string;
  subject: string;
  splitNumber: number;
  splitSec: number;
  loggedMinutes: number;
  currentName: string;
  isSubtask: boolean;
  linkedSubtaskCompleted?: boolean;
  canAddSubtask: boolean;
  openedAtMs: number;
}

interface SplitDialogFormProps {
  variant: 'create' | 'edit';
  taskTitle: string;
  subject: string;
  splitNumber: number;
  splitSec: number;
  loggedMinutes: number;
  isRunning?: boolean;
  initialName?: string;
  isCurrentlySubtask?: boolean;
  linkedSubtaskCompleted?: boolean;
  canAddSubtask: boolean;
  onConfirm: (options: { splitName: string; addAsSubtask: boolean }) => void;
  onCancel: () => void;
}

function SplitDialogForm({
  variant,
  taskTitle,
  subject,
  splitNumber,
  splitSec,
  loggedMinutes,
  isRunning = false,
  initialName = '',
  isCurrentlySubtask = false,
  linkedSubtaskCompleted = false,
  canAddSubtask,
  onConfirm,
  onCancel,
}: SplitDialogFormProps) {
  const isEdit = variant === 'edit';
  const canChooseSubtask = isCurrentlySubtask || canAddSubtask;
  const [splitName, setSplitName] = useState(initialName);
  const [mode, setMode] = useState<'split' | 'subtask'>(
    isCurrentlySubtask ? 'subtask' : 'split'
  );
  const [showError, setShowError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    if (isEdit && initialName) {
      inputRef.current?.select();
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [initialName, isEdit, onCancel]);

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
      addAsSubtask: mode === 'subtask' && canChooseSubtask,
    });
  };

  const titleId = isEdit ? 'edit-split-dialog-title' : 'mark-split-dialog-title';
  const inputId = isEdit ? 'edit-split-name-input' : 'mark-split-name-input';
  const radioName = isEdit ? 'edit-split-mode' : 'mark-split-mode';

  const splitOptionTitle = isEdit
    ? isCurrentlySubtask
      ? 'Change to a named split'
      : 'Keep as a named split'
    : 'Save as a named split';

  const splitOptionDescription =
    isEdit && isCurrentlySubtask
      ? `Removes the linked subtask${linkedSubtaskCompleted ? ' (currently marked done)' : ''} and keeps this split’s focused time on the task.`
      : 'Keep this named split under the current task without creating a subtask.';

  const subtaskOptionTitle = isEdit
    ? isCurrentlySubtask
      ? 'Keep as a subtask under this task'
      : 'Change to a subtask under this task'
    : 'Add as a subtask under this task';

  const subtaskOptionDescription =
    isEdit && isCurrentlySubtask
      ? 'Keeps the linked subtask and updates its title to match.'
      : canChooseSubtask
        ? 'Creates an incomplete subtask with this split’s focused time attached (counted once).'
        : `This task already has the maximum of ${LIMITS.MAX_SUBTASKS} subtasks.`;

  const submitLabel = isEdit
    ? 'Save Changes'
    : mode === 'subtask' && canChooseSubtask
      ? 'Save Split & Add Subtask'
      : 'Save Named Split';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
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
          <div
            className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
              isEdit
                ? 'bg-violet-500/10 border-violet-500/25 text-violet-600 dark:text-violet-400'
                : 'bg-amber-500/10 border-amber-500/25 text-amber-600 dark:text-amber-400'
            }`}
          >
            {isEdit ? (
              <Pencil className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Split className="w-5 h-5" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              {isEdit ? `Edit Split #${splitNumber}` : `Name Split #${splitNumber}`}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {isEdit
                ? 'Rename this split or switch whether it is a subtask. Your timer stays unchanged.'
                : isRunning
                  ? 'Your timer keeps running. Time spent typing will roll into the next split.'
                  : 'Your timer stays paused and unchanged.'}
            </p>
          </div>
        </div>

        <div className="mt-4 p-3.5 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg space-y-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
            {taskTitle}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {subject} · Split time: {formatLiveTimerClock(splitSec)} ({loggedMinutes}m)
          </p>
        </div>

        <div className="mt-4">
          <label
            htmlFor={inputId}
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300"
          >
            Split name
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            value={splitName}
            maxLength={LIMITS.MAX_TASK_TITLE_LEN}
            onChange={(e) => {
              setSplitName(e.target.value);
              if (showError && e.target.value.trim()) {
                setShowError(false);
              }
            }}
            placeholder={`e.g. Split ${splitNumber} or Reading section`}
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
            {isEdit ? 'Save this split as' : 'How should this split be saved?'}
          </legend>
          <label className="mt-1.5 flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#12172B]/70 cursor-pointer hover:border-violet-400/60 transition-colors">
            <input
              type="radio"
              name={radioName}
              value="split"
              checked={mode === 'split'}
              onChange={() => setMode('split')}
              className="mt-0.5 accent-violet-600"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
                {splitOptionTitle}
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                {splitOptionDescription}
              </span>
            </span>
          </label>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#12172B]/70 transition-colors ${
              canChooseSubtask
                ? 'cursor-pointer hover:border-violet-400/60'
                : 'opacity-55 cursor-not-allowed'
            }`}
          >
            <input
              type="radio"
              name={radioName}
              value="subtask"
              checked={mode === 'subtask'}
              disabled={!canChooseSubtask}
              onChange={() => setMode('subtask')}
              className="mt-0.5 accent-violet-600"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
                {subtaskOptionTitle}
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                {subtaskOptionDescription}
              </span>
            </span>
          </label>
        </fieldset>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="submit"
            className="w-full px-4 py-2.5 text-sm font-semibold rounded-lg bg-violet-600 hover:bg-violet-500 text-white transition-colors"
          >
            {submitLabel}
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

interface MarkSplitDialogProps {
  pending: PendingMarkSplit | null;
  onConfirm: (options: { splitName: string; addAsSubtask: boolean }) => void;
  onCancel: () => void;
}

export function MarkSplitDialog({
  pending,
  onConfirm,
  onCancel,
}: MarkSplitDialogProps) {
  if (!pending) return null;
  return (
    <SplitDialogForm
      key={`${pending.taskId}_${pending.capturedAtMs}`}
      variant="create"
      taskTitle={pending.taskTitle}
      subject={pending.subject}
      splitNumber={pending.nextSplitNumber}
      splitSec={pending.splitSec}
      loggedMinutes={pending.loggedMinutes}
      isRunning={pending.isRunning}
      canAddSubtask={pending.canAddSubtask}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

interface EditSplitDialogProps {
  pending: PendingEditSplit | null;
  onConfirm: (options: { splitName: string; addAsSubtask: boolean }) => void;
  onCancel: () => void;
}

export function EditSplitDialog({
  pending,
  onConfirm,
  onCancel,
}: EditSplitDialogProps) {
  if (!pending) return null;
  return (
    <SplitDialogForm
      key={`${pending.taskId}_${pending.splitIndex}_${pending.openedAtMs}`}
      variant="edit"
      taskTitle={pending.taskTitle}
      subject={pending.subject}
      splitNumber={pending.splitNumber}
      splitSec={pending.splitSec}
      loggedMinutes={pending.loggedMinutes}
      initialName={pending.currentName}
      isCurrentlySubtask={pending.isSubtask}
      linkedSubtaskCompleted={pending.linkedSubtaskCompleted}
      canAddSubtask={pending.canAddSubtask}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
