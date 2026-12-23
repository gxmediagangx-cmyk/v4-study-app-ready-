'use client';

import React, { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { LIMITS, sanitizeMinutes } from '@/lib/daily-tracker';

interface DecimalMinutesInputProps {
  value?: number;
  onCommit: (nextValue: number | undefined) => void;
  ariaLabel: string;
  placeholder?: string;
  title?: string;
  max?: number;
  className?: string;
  commitOnBlurOrEnter?: boolean;
}

export function DecimalMinutesInput({
  value,
  onCommit,
  ariaLabel,
  placeholder = '4.5',
  title,
  max = LIMITS.MAX_MINUTES,
  className = '',
  commitOnBlurOrEnter = false,
}: DecimalMinutesInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');
  const skipBlurCommitRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const displayedValue = focused ? draft : value !== undefined ? String(value) : '';
  const sanitizedDraft = (() => {
    const trimmed = draft.trim();
    if (trimmed === '') return undefined;
    return sanitizeMinutes(trimmed);
  })();
  const isDirty = focused && sanitizedDraft !== sanitizeMinutes(value);

  const commitDraftValue = (rawDraft: string) => {
    const trimmed = rawDraft.trim();
    const prevSanitized = sanitizeMinutes(value);
    if (trimmed === '') {
      setDraft('');
      if (prevSanitized !== undefined) {
        onCommit(undefined);
      }
      return;
    }
    const sanitized = sanitizeMinutes(trimmed);
    setDraft(sanitized !== undefined ? String(sanitized) : '');
    if (sanitized !== prevSanitized) {
      onCommit(sanitized);
    }
  };

  const handleFocus = () => {
    skipBlurCommitRef.current = false;
    setFocused(true);
    setDraft(value !== undefined ? String(value) : '');
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);

    if (commitOnBlurOrEnter) {
      return;
    }

    const trimmed = raw.trim();
    if (trimmed === '') {
      onCommit(undefined);
      return;
    }

    // Wait while the user is mid-decimal (e.g., "0", "0.", "4.") so typing isn't overwritten.
    if (trimmed.endsWith('.') || /^0\.?0*$/.test(trimmed)) {
      return;
    }

    const sanitized = sanitizeMinutes(trimmed);
    if (sanitized !== undefined) {
      onCommit(sanitized);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!commitOnBlurOrEnter) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      skipBlurCommitRef.current = true;
      setFocused(false);
      commitDraftValue(draft);
      inputRef.current?.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      skipBlurCommitRef.current = true;
      setFocused(false);
      setDraft(value !== undefined ? String(value) : '');
      inputRef.current?.blur();
    }
  };

  const handleBlur = () => {
    setFocused(false);
    if (skipBlurCommitRef.current) {
      skipBlurCommitRef.current = false;
      return;
    }
    if (commitOnBlurOrEnter) {
      commitDraftValue(draft);
      return;
    }
    const trimmed = draft.trim();
    if (trimmed === '') {
      onCommit(undefined);
      setDraft('');
      return;
    }
    const sanitized = sanitizeMinutes(trimmed);
    onCommit(sanitized);
    setDraft(sanitized !== undefined ? String(sanitized) : '');
  };

  if (!commitOnBlurOrEnter) {
    return (
      <input
        ref={inputRef}
        type="number"
        step="any"
        inputMode="decimal"
        min={0.01}
        max={max}
        value={displayedValue}
        onFocus={handleFocus}
        onChange={handleChange}
        onBlur={handleBlur}
        aria-label={ariaLabel}
        placeholder={placeholder}
        title={title}
        className={className}
      />
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      <input
        ref={inputRef}
        type="number"
        step="any"
        inputMode="decimal"
        min={0.01}
        max={max}
        value={displayedValue}
        onFocus={handleFocus}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        aria-label={ariaLabel}
        placeholder={placeholder}
        title={title}
        className={className}
      />
      {isDirty && (
        <button
          type="button"
          onMouseDown={(e) => {
            // Commit immediately before blur fires so button tap works cleanly.
            e.preventDefault();
            skipBlurCommitRef.current = true;
            setFocused(false);
            commitDraftValue(draft);
            inputRef.current?.blur();
          }}
          aria-label="Apply minutes"
          title="Apply time"
          className="inline-flex items-center justify-center p-1 rounded bg-violet-600 hover:bg-violet-500 text-white transition-colors"
        >
          <Check className="w-3 h-3" aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
