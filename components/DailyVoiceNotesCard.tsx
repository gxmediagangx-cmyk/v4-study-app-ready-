'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Check,
  Clock,
  Copy,
  Globe,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import { CoachAgentProgress } from './CoachAgentProgress';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import {
  MIC_DISTANCE_OPTIONS,
  useFarFieldDictation,
  type MicDistanceMode,
} from '@/hooks/useFarFieldDictation';
import {
  addDaysToDateKey,
  getUtf8ByteLength,
  LIMITS,
  sanitizeDayNote,
  WEEKDAY_NAMES,
  type MistakeCoachLanguage,
} from '@/lib/daily-tracker';

const MIC_DISTANCE_STORAGE_KEY = 'ruvo_mistake_coach_mic_distance_v1';
const NOTE_LANGUAGE_STORAGE_KEY = 'ruvo_daily_notes_language_v1';

const LANGUAGE_CHOICES: readonly { id: MistakeCoachLanguage; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'ar', label: 'العربية' },
  { id: 'both', label: 'عربي + EN' },
] as const;

function formatDuration(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatShortDate(dateKey: string): string {
  const dt = addDaysToDateKey(dateKey, 0);
  const weekday = WEEKDAY_NAMES[dt.getDay()];
  const dateLabel = dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return `${weekday} · ${dateLabel}`;
}

export interface DailyVoiceNotesCardProps {
  todayDateKey: string;
  dayNote: string;
  onChangeDayNote: (note: string) => void;
  getAuthToken?: () => Promise<string | null>;
}

export function DailyVoiceNotesCard({
  todayDateKey,
  dayNote,
  onChangeDayNote,
  getAuthToken,
}: DailyVoiceNotesCardProps) {
  const [language, setLanguage] = useState<MistakeCoachLanguage>('both');
  const [distanceMode, setDistanceMode] = useState<MicDistanceMode>('far');
  const [copied, setCopied] = useState(false);
  const [noteExpanded, setNoteExpanded] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const draftRef = useRef(dayNote);
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    draftRef.current = dayNote;
  }, [dayNote]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const savedDist = window.localStorage.getItem(MIC_DISTANCE_STORAGE_KEY);
        if (savedDist === 'normal' || savedDist === 'far' || savedDist === 'very_far') {
          setDistanceMode(savedDist);
        }
        const savedLang = window.localStorage.getItem(NOTE_LANGUAGE_STORAGE_KEY);
        if (savedLang === 'en' || savedLang === 'ar' || savedLang === 'both') {
          setLanguage(savedLang);
        }
      } catch {
        // Ignore storage errors
      }
    });
    return () => {
      cancelled = true;
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useLayoutEffect(() => {
    const pending = pendingSelectionRef.current;
    if (!pending) return;
    pendingSelectionRef.current = null;
    const el = textareaRef.current;
    if (!el || document.activeElement !== el) return;
    const len = el.value.length;
    const start = Math.max(0, Math.min(len, pending.start));
    const end = Math.max(start, Math.min(len, pending.end));
    try {
      el.setSelectionRange(start, end);
    } catch {
      // Ignore selection range errors on unsupported inputs
    }
  }, [dayNote]);

  const commitNote = (nextRaw: string) => {
    const clean = sanitizeDayNote(nextRaw);
    draftRef.current = clean;
    onChangeDayNote(clean);
  };

  const resolveAuthToken = async (): Promise<string | null> => {
    if (!getAuthToken) return null;
    return getAuthToken();
  };

  const dictation = useFarFieldDictation({
    languageHint: language,
    distanceMode,
    getAuthToken: resolveAuthToken,
    getInitialDraft: () => {
      const el = textareaRef.current;
      const focused = el !== null && document.activeElement === el;
      return {
        text: draftRef.current,
        selectionStart: focused ? el.selectionStart : undefined,
        selectionEnd: focused ? el.selectionEnd : undefined,
      };
    },
    getSelection: () => {
      const el = textareaRef.current;
      if (!el || document.activeElement !== el) return undefined;
      return { start: el.selectionStart, end: el.selectionEnd };
    },
    onLiveDraftChange: (nextDraft, selectionStart, selectionEnd) => {
      const clean = sanitizeDayNote(nextDraft);
      draftRef.current = clean;
      if (typeof selectionStart === 'number' && typeof selectionEnd === 'number') {
        pendingSelectionRef.current = { start: selectionStart, end: selectionEnd };
      }
      onChangeDayNote(clean);
    },
    onTranscript: (text) => {
      const current = draftRef.current.trim();
      const next = current ? `${current}\n${text}` : text;
      commitNote(next);
      textareaRef.current?.focus();
    },
  });

  const handleSelectLanguage = (next: MistakeCoachLanguage) => {
    setLanguage(next);
    try {
      window.localStorage.setItem(NOTE_LANGUAGE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const handleSelectDistance = (next: MicDistanceMode) => {
    setDistanceMode(next);
    try {
      window.localStorage.setItem(MIC_DISTANCE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const handleInsertTimestamp = () => {
    const timeLabel = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
    const current = draftRef.current;
    const prefix = !current.trim()
      ? `[${timeLabel}] `
      : current.endsWith('\n\n')
        ? `[${timeLabel}] `
        : current.endsWith('\n')
          ? `\n[${timeLabel}] `
          : `\n\n[${timeLabel}] `;
    const next = sanitizeDayNote(`${current}${prefix}`);
    draftRef.current = next;
    pendingSelectionRef.current = { start: next.length, end: next.length };
    onChangeDayNote(next);
    textareaRef.current?.focus();
  };

  const handleCopy = async () => {
    if (!dayNote.trim() || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(dayNote);
      setCopied(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const byteCount = useMemo(() => getUtf8ByteLength(dayNote), [dayNote]);
  const nearByteCap = byteCount >= Math.floor(LIMITS.MAX_DAY_NOTE_BYTES * 0.8);
  const nearCharCap = dayNote.length >= Math.floor(LIMITS.MAX_DAY_NOTE_LEN * 0.85);
  const todayLabel = useMemo(() => formatShortDate(todayDateKey), [todayDateKey]);
  const selectedDistanceSpec = useMemo(
    () => MIC_DISTANCE_OPTIONS.find((opt) => opt.id === distanceMode) ?? MIC_DISTANCE_OPTIONS[1],
    [distanceMode]
  );

  const canUseVoice = Boolean(getAuthToken);
  const isBusyMic = dictation.status === 'connecting' || dictation.status === 'recording';

  return (
    <section
      aria-labelledby="daily-voice-notes-heading"
      className="bg-white dark:bg-[#0D111E] border border-emerald-500/25 rounded-xl p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <BookMarked className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
            <h2
              id="daily-voice-notes-heading"
              className="font-display text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
            >
              Daily Notes &amp; Voice Journal
            </h2>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
              {todayLabel}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Talk or write freely about your whole day in English, Arabic, or both mixed. Auto-saves to today&apos;s Daily Log so you can review it over the coming months.
          </p>
        </div>

        {/* Language & Mic Distance Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] p-0.5"
            role="group"
            aria-label="Voice transcription language"
          >
            <Globe className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-0.5 shrink-0" aria-hidden="true" />
            {LANGUAGE_CHOICES.map((choice) => {
              const active = language === choice.id;
              return (
                <button
                  key={choice.id}
                  type="button"
                  disabled={dictation.status !== 'idle'}
                  onClick={() => handleSelectLanguage(choice.id)}
                  aria-pressed={active}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors disabled:opacity-60 ${
                    active
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {choice.label}
                </button>
              );
            })}
          </div>

          <select
            value={distanceMode}
            disabled={dictation.status !== 'idle'}
            onChange={(e) => handleSelectDistance(e.target.value as MicDistanceMode)}
            aria-label="Microphone distance"
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-[11px] font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-emerald-500 disabled:opacity-60"
          >
            {MIC_DISTANCE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                Mic: {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Live Dictation Status Strip */}
      {dictation.status === 'connecting' && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-800 dark:text-sky-200">
          <span className="inline-flex items-center gap-2 font-medium">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
            <span>Connecting live microphone ({selectedDistanceSpec.label})...</span>
          </span>
          <button
            type="button"
            onClick={dictation.cancel}
            className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-white/70 dark:bg-[#111629] border border-sky-500/30 hover:bg-white dark:hover:bg-[#18203A]"
          >
            Cancel
          </button>
        </div>
      )}

      {dictation.status === 'recording' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="inline-block h-2 w-2 rounded-full bg-rose-500 animate-pulse shrink-0" aria-hidden="true" />
            <span className="font-semibold shrink-0">
              {dictation.mode === 'live' ? 'Live · Listening' : 'Recording'} ({formatDuration(dictation.elapsedSec)})
            </span>
            <div
              className="h-1.5 flex-1 max-w-[160px] rounded-full bg-rose-500/20 overflow-hidden"
              aria-hidden="true"
            >
              <div
                className="h-full bg-rose-500 transition-all duration-75"
                style={{ width: `${Math.max(4, dictation.levelPct)}%` }}
              />
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={dictation.cancel}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-white/70 dark:bg-[#111629] border border-rose-500/30 text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={dictation.stop}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-rose-600 hover:bg-rose-500 text-white"
            >
              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>{dictation.mode === 'live' ? 'Stop' : 'Stop & Write'}</span>
            </button>
          </div>
        </div>
      )}

      {dictation.status === 'transcribing' && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          <span>Transcribing your note...</span>
        </div>
      )}

      {dictation.fallbackNotice && !dictation.errorMessage && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          <span>{dictation.fallbackNotice}</span>
          <button
            type="button"
            onClick={dictation.clearError}
            aria-label="Dismiss notice"
            className="p-0.5 rounded hover:bg-amber-500/20"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {dictation.voiceStepStatus !== 'idle' && dictation.voiceSteps.length > 0 && (
        <CoachAgentProgress
          steps={dictation.voiceSteps}
          status={dictation.voiceStepStatus}
          startedAtMs={dictation.voiceStepStartedAtMs}
          elapsedMs={dictation.voiceStepElapsedMs}
          modelUsed={dictation.voiceStepModelUsed}
          errorSummary={dictation.voiceStepErrorSummary}
          connectingLabel="Starting microphone..."
          defaultOpen={dictation.voiceStepStatus !== 'done'}
          compact
        />
      )}

      {dictation.errorMessage && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
          <span className="inline-flex items-center gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{dictation.errorMessage}</span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {dictation.canRetry && (
              <button
                type="button"
                disabled={dictation.status !== 'idle'}
                onClick={() => void dictation.retry()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-60"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Retry</span>
              </button>
            )}
            <button
              type="button"
              onClick={dictation.clearError}
              aria-label="Dismiss error"
              className="p-0.5 rounded hover:bg-rose-500/20"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Long-Form Textarea */}
      <textarea
        ref={textareaRef}
        id="daily-voice-notes-input"
        dir="auto"
        rows={noteExpanded ? 18 : 6}
        value={dayNote}
        maxLength={LIMITS.MAX_DAY_NOTE_LEN}
        onChange={(e) => {
          const nextValue = e.target.value;
          commitNote(nextValue);
          if (dictation.status === 'recording') {
            dictation.notifyUserEdit(nextValue, e.target.selectionStart, e.target.selectionEnd);
          }
        }}
        placeholder="Talk freely or type everything about your day — wins, distractions, mood, energy, what happened at lessons, or mixed عربي + English thoughts..."
        className={`w-full rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] px-3.5 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 resize-y leading-relaxed ${
          noteExpanded ? 'min-h-[420px] max-h-[75vh]' : 'min-h-[144px]'
        }`}
      />

      {/* Footer Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canUseVoice || dictation.status === 'transcribing'}
            onClick={() => {
              if (isBusyMic) {
                dictation.stop();
              } else if (dictation.status === 'idle') {
                void dictation.start();
              }
            }}
            title={
              canUseVoice
                ? 'Start or stop voice dictation (English, Arabic, or mixed)'
                : 'Sign in to use voice transcription'
            }
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 ${
              dictation.status === 'recording'
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : dictation.status === 'connecting'
                  ? 'bg-sky-600 hover:bg-sky-500 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
            }`}
          >
            {dictation.status === 'recording' ? (
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            ) : dictation.status === 'connecting' || dictation.status === 'transcribing' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Mic className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {dictation.status === 'recording'
                ? 'Stop Talking'
                : dictation.status === 'connecting'
                  ? 'Connecting...'
                  : dictation.status === 'transcribing'
                    ? 'Writing...'
                    : 'Talk & Transcribe'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleInsertTimestamp}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-[#151B30] hover:bg-slate-200 dark:hover:bg-[#1E2642] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#242B45] transition-colors"
          >
            <Clock className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
            <span>Add Timestamp</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setNoteExpanded((prev) => !prev);
              textareaRef.current?.focus();
            }}
            aria-expanded={noteExpanded}
            aria-controls="daily-voice-notes-input"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-[#151B30] hover:bg-slate-200 dark:hover:bg-[#1E2642] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#242B45] transition-colors"
          >
            {noteExpanded ? (
              <Minimize2 className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
            )}
            <span>{noteExpanded ? 'Collapse' : 'Expand'}</span>
          </button>

          {dayNote.trim().length > 0 && (
            <>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#151B30] border border-transparent hover:border-slate-200 dark:hover:border-[#242B45] transition-colors"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <ConfirmDeleteButton
                onConfirm={() => commitNote('')}
                ariaLabel="Clear today's daily note"
                compact
                className="p-2 text-slate-400 hover:text-rose-500 rounded-xl hover:bg-rose-500/10 transition-colors"
              />
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          <span className={nearCharCap ? 'text-amber-600 dark:text-amber-400 font-semibold' : ''}>
            {dayNote.length.toLocaleString()}/{LIMITS.MAX_DAY_NOTE_LEN.toLocaleString()} chars
          </span>
          {(nearByteCap || byteCount > 4000) && (
            <span className={nearByteCap ? 'text-amber-600 dark:text-amber-400 font-semibold' : ''}>
              {(byteCount / 1000).toFixed(1)}/{(LIMITS.MAX_DAY_NOTE_BYTES / 1000).toFixed(0)} KB
            </span>
          )}
          <span className="font-sans text-emerald-600 dark:text-emerald-400 font-medium">
            Auto-saved to Daily Logs
          </span>
        </div>
      </div>
    </section>
  );
}
