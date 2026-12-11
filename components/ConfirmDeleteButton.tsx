'use client';

import React, { useEffect, useState } from 'react';
import { RotateCcw, TimerReset, Trash2, X } from 'lucide-react';

interface ConfirmDeleteButtonProps {
  onConfirm: () => void;
  ariaLabel: string;
  confirmAriaLabel?: string;
  label?: string;
  confirmLabel?: string;
  title?: string;
  icon?: 'trash' | 'x' | 'rotate' | 'timer';
  iconClassName?: string;
  className?: string;
  confirmClassName?: string;
  cancelClassName?: string;
  compact?: boolean;
  disabled?: boolean;
  timeoutMs?: number;
  testId?: string;
  confirmTestId?: string;
}

export function ConfirmDeleteButton({
  onConfirm,
  ariaLabel,
  confirmAriaLabel,
  label,
  confirmLabel = 'Confirm',
  title,
  icon = 'trash',
  iconClassName = 'w-3.5 h-3.5',
  className = 'p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-md transition-colors',
  confirmClassName,
  cancelClassName,
  compact = false,
  disabled = false,
  timeoutMs = 4500,
  testId,
  confirmTestId,
}: ConfirmDeleteButtonProps) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => {
      setArmed(false);
    }, timeoutMs);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setArmed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [armed, timeoutMs]);

  if (armed) {
    return (
      <span
        className="inline-flex items-center gap-1 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          data-testid={confirmTestId}
          onClick={(e) => {
            e.stopPropagation();
            setArmed(false);
            onConfirm();
          }}
          disabled={disabled}
          aria-label={confirmAriaLabel ?? `Confirm ${ariaLabel.toLowerCase()}`}
          className={
            confirmClassName ??
            `inline-flex items-center font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-rose-500 ${
              compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]'
            }`
          }
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setArmed(false);
          }}
          aria-label="Cancel action"
          title="Cancel"
          className={
            cancelClassName ??
            `inline-flex items-center justify-center text-slate-500 dark:text-slate-300 bg-slate-100 dark:bg-[#171E36] hover:bg-slate-200 dark:hover:bg-[#1E2644] rounded-md transition-colors shrink-0 ${
              compact ? 'p-0.5' : 'p-1'
            }`
          }
        >
          <X className="w-3 h-3" aria-hidden="true" />
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      data-testid={testId}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) setArmed(true);
      }}
      disabled={disabled}
      aria-label={ariaLabel}
      title={title ?? ariaLabel}
      className={className}
    >
      {icon === 'x' ? (
        <X className={iconClassName} aria-hidden="true" />
      ) : icon === 'rotate' ? (
        <RotateCcw className={iconClassName} aria-hidden="true" />
      ) : icon === 'timer' ? (
        <TimerReset className={iconClassName} aria-hidden="true" />
      ) : (
        <Trash2 className={iconClassName} aria-hidden="true" />
      )}
      {label && <span>{label}</span>}
    </button>
  );
}
