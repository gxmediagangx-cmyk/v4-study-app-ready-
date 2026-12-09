'use client';

import React, { useState } from 'react';
import { LIMITS, sanitizeMinutes } from '@/lib/daily-tracker';

interface DecimalMinutesInputProps {
  value?: number;
  onCommit: (nextValue: number | undefined) => void;
  ariaLabel: string;
  placeholder?: string;
  title?: string;
  max?: number;
  className?: string;
}

export function DecimalMinutesInput({
  value,
  onCommit,
  ariaLabel,
  placeholder = '4.5',
  title,
  max = LIMITS.MAX_MINUTES,
  className = '',
}: DecimalMinutesInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const displayedValue = focused ? draft : value !== undefined ? String(value) : '';

  const handleFocus = () => {
    setFocused(true);
    setDraft(value !== undefined ? String(value) : '');
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);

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

  const handleBlur = () => {
    setFocused(false);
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

  return (
    <input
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
