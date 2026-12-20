'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Ban,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  filterMistakesForCoach,
  formatCoachSummaryAsText,
  getMistakeCoachFocusLabel,
  MISTAKE_COACH_FOCUS_OPTIONS,
  sanitizeMistakeCoachSummary,
  type MistakeCoachFocus,
  type MistakeCoachSummary,
  type MistakeEntry,
} from '@/lib/daily-tracker';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';

export interface MistakeCoachViewProps {
  mistakes: MistakeEntry[];
  summaries: MistakeCoachSummary[];
  onSaveSummary: (summary: MistakeCoachSummary) => void;
  onDeleteSummary: (summaryId: string) => void;
  onOpenMistakesTab: () => void;
  getAuthToken: () => Promise<string | null>;
}

function formatGeneratedTimestamp(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function MistakeCoachView({
  mistakes,
  summaries,
  onSaveSummary,
  onDeleteSummary,
  onOpenMistakesTab,
  getAuthToken,
}: MistakeCoachViewProps) {
  const [focus, setFocus] = useState<MistakeCoachFocus>('all');
  const [unresolvedOnly, setUnresolvedOnly] = useState(false);
  const [selectedSummaryId, setSelectedSummaryId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const matchingMistakes = useMemo(
    () => filterMistakesForCoach(mistakes, focus, unresolvedOnly),
    [mistakes, focus, unresolvedOnly]
  );

  const matchingUnresolvedCount = useMemo(
    () => matchingMistakes.filter((m) => !m.resolved).length,
    [matchingMistakes]
  );
  const matchingResolvedCount = matchingMistakes.length - matchingUnresolvedCount;

  const activeSummary = useMemo(() => {
    if (summaries.length === 0) return null;
    if (selectedSummaryId) {
      const found = summaries.find((s) => s.id === selectedSummaryId);
      if (found) return found;
    }
    return summaries[0];
  }, [summaries, selectedSummaryId]);

  const handleGenerate = async () => {
    if (generating) return;
    setErrorMessage(null);

    if (matchingMistakes.length === 0) {
      setErrorMessage(
        mistakes.length === 0
          ? 'Log at least one mistake in Mistakes Review before generating a summary.'
          : 'No mistakes match the selected filter. Switch the area or uncheck "Unresolved only".'
      );
      return;
    }

    setGenerating(true);
    try {
      const token = await getAuthToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch('/api/mistake-coach', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mistakes: matchingMistakes,
          focus,
          unresolvedOnly,
        }),
      });

      const data = (await res.json().catch(() => null)) as
        | { summary?: Partial<MistakeCoachSummary>; error?: string }
        | null;

      if (!res.ok || !data?.summary) {
        setErrorMessage(
          data?.error || 'Could not generate a summary right now. Please try again.'
        );
        return;
      }

      const now = Date.now();
      const rand = Math.random().toString(36).slice(2, 8);
      const id = `mcs_${now}_${rand}`;
      const clean = sanitizeMistakeCoachSummary(
        {
          ...data.summary,
          id,
          createdAtMs: now,
          updatedAtMs: now,
        },
        id,
        now
      );

      if (!clean) {
        setErrorMessage('The summary came back incomplete. Please try generating again.');
        return;
      }

      onSaveSummary(clean);
      setSelectedSummaryId(clean.id);
    } catch {
      setErrorMessage('Could not reach the summary service. Check your connection and try again.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async (summary: MistakeCoachSummary) => {
    try {
      await navigator.clipboard.writeText(formatCoachSummaryAsText(summary));
      setCopiedId(summary.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === summary.id ? null : prev));
      }, 2000);
    } catch {
      setErrorMessage('Could not copy to clipboard on this browser.');
    }
  };

  const handleDelete = (summaryId: string) => {
    onDeleteSummary(summaryId);
    if (selectedSummaryId === summaryId) {
      setSelectedSummaryId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Control Surface */}
      <section
        aria-label="Generate mistake summary"
        className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span>Area</span>
              <select
                value={focus}
                onChange={(e) => {
                  setFocus(e.target.value as MistakeCoachFocus);
                  setErrorMessage(null);
                }}
                disabled={generating}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#111629] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500/40"
              >
                {MISTAKE_COACH_FOCUS_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={unresolvedOnly}
                onChange={(e) => {
                  setUnresolvedOnly(e.target.checked);
                  setErrorMessage(null);
                }}
                disabled={generating}
                className="w-4 h-4 rounded border-slate-300 dark:border-[#323C5C] accent-violet-600"
              />
              <span>Unresolved only</span>
            </label>
          </div>

          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={generating || matchingMistakes.length === 0}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                <span>Reading mistakes...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Generate summary</span>
              </>
            )}
          </button>
        </div>

        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {mistakes.length === 0 ? (
            'No mistakes logged yet in Mistakes Review.'
          ) : (
            <>
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {matchingMistakes.length}{' '}
                {matchingMistakes.length === 1 ? 'mistake' : 'mistakes'} ready
              </span>
              <span aria-hidden="true"> · </span>
              <span>{matchingUnresolvedCount} unresolved</span>
              <span aria-hidden="true"> · </span>
              <span>{matchingResolvedCount} resolved</span>
              <span aria-hidden="true"> · </span>
              <span>Reads from Mistakes Review without changing it</span>
            </>
          )}
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}
      </section>

      {/* Active Summary or Calm Empty State */}
      {activeSummary ? (
        <article
          aria-labelledby="active-coach-summary-title"
          className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-[#1A2036]">
            <div className="min-w-0">
              <h2
                id="active-coach-summary-title"
                dir="auto"
                className="font-display text-lg sm:text-xl font-semibold text-slate-900 dark:text-white tracking-tight"
              >
                {activeSummary.title}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>{getMistakeCoachFocusLabel(activeSummary.focus)}</span>
                <span aria-hidden="true"> · </span>
                <span>
                  {activeSummary.mistakesAnalyzed}{' '}
                  {activeSummary.mistakesAnalyzed === 1 ? 'mistake' : 'mistakes'}
                </span>
                <span aria-hidden="true"> · </span>
                <span>{activeSummary.dateRangeLabel}</span>
                <span aria-hidden="true"> · </span>
                <span>Saved {formatGeneratedTimestamp(activeSummary.createdAtMs)}</span>
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy(activeSummary)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#242B45] hover:bg-slate-50 dark:hover:bg-[#13192D] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {copiedId === activeSummary.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>

              <ConfirmDeleteButton
                onConfirm={() => handleDelete(activeSummary.id)}
                ariaLabel={`Delete summary ${activeSummary.title}`}
                confirmLabel="Delete"
                className="inline-flex items-center justify-center p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors"
              />
            </div>
          </div>

          {activeSummary.overview && (
            <p
              dir="auto"
              className="mt-4 text-sm text-slate-700 dark:text-slate-200 leading-relaxed max-w-[72ch]"
            >
              {activeSummary.overview}
            </p>
          )}

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Things to follow */}
            <section aria-labelledby="coach-dos-heading">
              <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-[#1A2036]">
                <CheckCircle2
                  className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                  aria-hidden="true"
                />
                <h3
                  id="coach-dos-heading"
                  className="text-sm font-semibold text-slate-900 dark:text-white"
                >
                  Follow these
                </h3>
                <span className="ml-auto font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                  {activeSummary.dos.length}
                </span>
              </div>

              {activeSummary.dos.length > 0 ? (
                <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]">
                  {activeSummary.dos.map((rule, idx) => (
                    <li key={`${idx}-${rule.text.slice(0, 20)}`} className="py-3">
                      <p dir="auto" className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                        {rule.text}
                      </p>
                      <p
                        dir="auto"
                        className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed"
                      >
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          {rule.category}
                        </span>
                        {rule.why ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{rule.why}</span>
                          </>
                        ) : null}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                  No specific follow rules in this summary.
                </p>
              )}
            </section>

            {/* Things to avoid */}
            <section aria-labelledby="coach-donts-heading">
              <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-[#1A2036]">
                <Ban
                  className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0"
                  aria-hidden="true"
                />
                <h3
                  id="coach-donts-heading"
                  className="text-sm font-semibold text-slate-900 dark:text-white"
                >
                  Avoid these
                </h3>
                <span className="ml-auto font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                  {activeSummary.donts.length}
                </span>
              </div>

              {activeSummary.donts.length > 0 ? (
                <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]">
                  {activeSummary.donts.map((rule, idx) => (
                    <li key={`${idx}-${rule.text.slice(0, 20)}`} className="py-3">
                      <p dir="auto" className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                        {rule.text}
                      </p>
                      <p
                        dir="auto"
                        className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed"
                      >
                        <span className="font-medium text-rose-700 dark:text-rose-400">
                          {rule.category}
                        </span>
                        {rule.why ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{rule.why}</span>
                          </>
                        ) : null}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                  No specific habits to avoid in this summary.
                </p>
              )}
            </section>
          </div>
        </article>
      ) : (
        <section className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-8 text-center">
          <div className="mx-auto w-11 h-11 rounded-xl bg-slate-100 dark:bg-[#13192D] flex items-center justify-center text-violet-600 dark:text-violet-400">
            <Bot className="w-5 h-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
            {mistakes.length === 0 ? 'Add a few mistakes first' : 'No summaries saved yet'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            {mistakes.length === 0
              ? 'This bot stays separate from your mistake log. Once you add mistakes in Mistakes Review, come back here for a clear Do and Don’t summary.'
              : 'Click Generate summary above and your bot will read your logged mistakes to build a clear list of things to follow and avoid.'}
          </p>
          {mistakes.length === 0 && (
            <button
              type="button"
              onClick={onOpenMistakesTab}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors"
            >
              <span>Open Mistakes Review</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </section>
      )}

      {/* Past Summaries History */}
      {summaries.length > 1 && (
        <section aria-labelledby="past-summaries-heading" className="pt-2">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-[#1E243B]">
            <h2
              id="past-summaries-heading"
              className="text-sm font-semibold text-slate-900 dark:text-white"
            >
              Saved summaries
            </h2>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {summaries.length}
            </span>
          </div>

          <ul className="divide-y divide-slate-200/80 dark:divide-[#1A2036]">
            {summaries.map((item) => {
              const isSelected = activeSummary?.id === item.id;
              return (
                <li
                  key={item.id}
                  className={`flex items-center justify-between gap-3 py-3 px-2 rounded-lg transition-colors ${
                    isSelected ? 'bg-violet-500/8 dark:bg-violet-500/12' : 'hover:bg-slate-50 dark:hover:bg-[#0D111E]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSummaryId(item.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p
                      dir="auto"
                      className={`text-sm font-medium truncate ${
                        isSelected
                          ? 'text-violet-700 dark:text-violet-300'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                      <span>{getMistakeCoachFocusLabel(item.focus)}</span>
                      <span aria-hidden="true"> · </span>
                      <span>
                        {item.mistakesAnalyzed} {item.mistakesAnalyzed === 1 ? 'mistake' : 'mistakes'}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatGeneratedTimestamp(item.createdAtMs)}</span>
                    </p>
                  </button>

                  <ConfirmDeleteButton
                    onConfirm={() => handleDelete(item.id)}
                    ariaLabel={`Delete summary ${item.title}`}
                    confirmLabel="Delete"
                    compact
                    className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-md transition-colors shrink-0"
                  />
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
