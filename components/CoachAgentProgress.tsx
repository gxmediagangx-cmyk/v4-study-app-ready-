'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  History,
  Loader2,
  Search,
  Square,
  XCircle,
} from 'lucide-react';
import {
  buildAgentFailureSummary,
  formatElapsedMs,
  type CoachAgentStep,
} from '@/lib/coach-agent-stream';

export interface CoachAgentProgressProps {
  steps: CoachAgentStep[];
  status: 'running' | 'done' | 'error';
  elapsedMs?: number;
  startedAtMs?: number | null;
  modelUsed?: string;
  errorSummary?: string | null;
  connectingLabel?: string;
  onStop?: () => void;
  defaultOpen?: boolean;
  compact?: boolean;
  className?: string;
}

function renderStepIcon(step: CoachAgentStep) {
  if (step.status === 'running') {
    return (
      <Loader2
        className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400 animate-spin shrink-0 mt-0.5"
        aria-hidden="true"
      />
    );
  }
  if (step.status === 'retrying') {
    return (
      <AlertTriangle
        className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5"
        aria-hidden="true"
      />
    );
  }
  if (step.status === 'failed') {
    return (
      <XCircle
        className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5"
        aria-hidden="true"
      />
    );
  }
  switch (step.kind) {
    case 'thinking':
      return (
        <Brain
          className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
      );
    case 'tool':
      return (
        <Search
          className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
      );
    case 'prepare':
      return (
        <Database
          className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
      );
    case 'retry':
      return (
        <AlertTriangle
          className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
      );
    case 'error':
      return (
        <XCircle
          className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
      );
    default:
      return (
        <CheckCircle2
          className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
      );
  }
}

export function CoachAgentProgress({
  steps,
  status,
  elapsedMs = 0,
  startedAtMs = null,
  modelUsed,
  errorSummary = null,
  connectingLabel = 'Connecting to AI service...',
  onStop,
  defaultOpen,
  compact = false,
  className = '',
}: CoachAgentProgressProps) {
  const summaryStats = useMemo(() => {
    let retries = 0;
    let failures = 0;
    let lastErrorCode: number | undefined;
    for (const s of steps) {
      if (s.status === 'retrying' || s.kind === 'retry') retries += 1;
      if (s.status === 'failed' || s.kind === 'error') {
        failures += 1;
        if (s.errorCode) lastErrorCode = s.errorCode;
      } else if (s.errorCode && !lastErrorCode) {
        lastErrorCode = s.errorCode;
      }
    }
    const activeStep = [...steps].reverse().find((s) => s.status === 'running');
    const resolvedModel =
      modelUsed ||
      [...steps].reverse().find((s) => s.modelLabel)?.modelLabel;
    return { retries, failures, lastErrorCode, activeStep, resolvedModel };
  }, [steps, modelUsed]);

  const failureSummary = useMemo(() => {
    if (status === 'running' && summaryStats.failures === 0) return null;
    if (status === 'done' && summaryStats.failures === 0 && !errorSummary?.trim()) return null;
    return buildAgentFailureSummary(steps, status === 'error' ? errorSummary : errorSummary);
  }, [steps, status, errorSummary, summaryStats.failures]);

  const hasFailures = summaryStats.failures > 0 || status === 'error';
  const defaultIsOpen = defaultOpen ?? (status !== 'done' || summaryStats.failures > 0);
  const [toggleOverride, setToggleOverride] = useState<{
    status: CoachAgentProgressProps['status'];
    open: boolean;
  } | null>(null);
  const open =
    toggleOverride && toggleOverride.status === status ? toggleOverride.open : defaultIsOpen;
  const setOpen = (updater: (prev: boolean) => boolean) => {
    setToggleOverride({ status, open: updater(open) });
  };
  const [nowMs, setNowMs] = useState(() => startedAtMs ?? 0);

  // Live 1s ticker strictly while running
  useEffect(() => {
    if (status !== 'running') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [status]);

  const effectiveElapsedMs = useMemo(() => {
    if (status === 'running' && startedAtMs && startedAtMs > 0) {
      return Math.max(elapsedMs, nowMs - startedAtMs);
    }
    if (elapsedMs > 0) return elapsedMs;
    if (steps.length > 0) {
      const first = steps[0].startedAtMs;
      const last = steps[steps.length - 1];
      const lastEnd = last.startedAtMs + (last.durationMs ?? 0);
      return Math.max(0, lastEnd - first);
    }
    return 0;
  }, [status, startedAtMs, elapsedMs, nowMs, steps]);

  const formattedTotal = formatElapsedMs(effectiveElapsedMs);

  const headerText =
    status === 'running'
      ? `Working for ${formattedTotal}`
      : status === 'error'
        ? `Failed after ${formattedTotal}`
        : summaryStats.failures > 0
          ? `Finished with ${summaryStats.failures} ${summaryStats.failures === 1 ? 'issue' : 'issues'} · ${formattedTotal}`
          : `Worked for ${formattedTotal}`;

  return (
    <div
      dir="ltr"
      data-testid="coach-agent-progress"
      className={`text-xs ${className}`}
    >
      {/* Top quiet meta label when finished */}
      {!compact && status !== 'running' && summaryStats.resolvedModel && (
        <p className="mb-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          <span>{summaryStats.resolvedModel}</span>
          <span aria-hidden="true"> · </span>
          <span>{status === 'error' ? `Stopped after ${formattedTotal}` : `Ran for ${formattedTotal}`}</span>
        </p>
      )}

      {/* Collapsible header row */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className={`group inline-flex min-w-0 flex-1 items-center gap-2 text-left rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 ${
            compact ? 'py-1' : 'py-1.5 px-1 -mx-1 hover:bg-slate-100/70 dark:hover:bg-[#141A2E]/70'
          }`}
        >
          {status === 'running' ? (
            <Loader2
              className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400 animate-spin shrink-0"
              aria-hidden="true"
            />
          ) : status === 'error' ? (
            <XCircle
              className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 shrink-0"
              aria-hidden="true"
            />
          ) : summaryStats.failures > 0 ? (
            <AlertTriangle
              className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <History
              className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400 shrink-0"
              aria-hidden="true"
            />
          )}

          <span
            className={`font-medium tabular-nums whitespace-nowrap ${
              status === 'error'
                ? 'text-rose-600 dark:text-rose-300'
                : summaryStats.failures > 0 && status === 'done'
                  ? 'text-amber-700 dark:text-amber-300'
                  : status === 'running'
                    ? 'text-slate-800 dark:text-slate-200'
                    : 'text-slate-500 dark:text-slate-400 group-hover:text-slate-800 dark:group-hover:text-slate-200'
            }`}
          >
            {headerText}
          </span>

          {summaryStats.retries > 0 && status !== 'error' && (
            <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300 tabular-nums whitespace-nowrap">
              <AlertTriangle className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              {summaryStats.retries} {summaryStats.retries === 1 ? 'retry' : 'retries'}
            </span>
          )}

          {hasFailures && summaryStats.lastErrorCode && (
            <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium bg-rose-500/10 text-rose-700 dark:text-rose-300 tabular-nums whitespace-nowrap">
              HTTP {summaryStats.lastErrorCode}
            </span>
          )}

          {status === 'running' && summaryStats.activeStep && !open && (
            <span className="truncate text-[11px] text-slate-400 dark:text-slate-500">
              {summaryStats.activeStep.label}
            </span>
          )}

          {open ? (
            <ChevronUp
              className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0 ml-auto"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown
              className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0 ml-auto"
              aria-hidden="true"
            />
          )}
        </button>

        {status === 'running' && onStop && (
          <button
            type="button"
            onClick={onStop}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-[#323C5C] bg-white dark:bg-[#0B0F1A] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors shrink-0"
          >
            <Square className="w-2.5 h-2.5 fill-current shrink-0" aria-hidden="true" />
            <span>Stop</span>
          </button>
        )}
      </div>

      {/* Expanded step timeline */}
      {open && (
        <div
          className={`mt-1.5 rounded-xl border ${
            status === 'error'
              ? 'border-rose-500/30 bg-rose-500/5 dark:bg-rose-950/15'
              : 'border-slate-200/80 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#0A0E19]/80'
          } ${compact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'} space-y-2.5`}
        >
          {/* Honest failure / fallback summary strictly from real step & error data */}
          {failureSummary && (
            <div
              role={status === 'error' ? 'alert' : 'status'}
              className={`rounded-lg border px-2.5 py-2 space-y-1 ${
                status === 'error'
                  ? 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                {status === 'error' ? (
                  <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                )}
                <span className="break-words">{failureSummary.headline}</span>
                {failureSummary.errorCode && (
                  <span className="rounded px-1.5 py-0 text-[10px] font-medium bg-black/10 dark:bg-white/10 tabular-nums">
                    HTTP {failureSummary.errorCode}
                  </span>
                )}
              </div>
              <p className="text-[11px] leading-snug opacity-90 break-words" dir="auto">
                {failureSummary.reason}
              </p>
              {(failureSummary.failedCount > 0 || failureSummary.retryCount > 0) && (
                <p className="text-[10px] opacity-80 tabular-nums">
                  {[
                    failureSummary.failedCount > 0
                      ? `${failureSummary.failedCount} failed ${failureSummary.failedCount === 1 ? 'step' : 'steps'}`
                      : null,
                    failureSummary.retryCount > 0
                      ? `${failureSummary.retryCount} ${failureSummary.retryCount === 1 ? 'retry' : 'retries'}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
          )}

          {steps.length === 0 ? (
            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 py-0.5">
              {status === 'error' ? (
                <XCircle className="w-3 h-3 text-rose-500 shrink-0" aria-hidden="true" />
              ) : (
                <Loader2 className="w-3 h-3 animate-spin text-violet-500 shrink-0" aria-hidden="true" />
              )}
              <span>
                {status === 'error'
                  ? 'Stopped before any step completed.'
                  : connectingLabel}
              </span>
            </div>
          ) : (
            <ul className="space-y-2">
              {steps.map((step) => {
                const liveStepMs =
                  step.status === 'running'
                    ? Math.max(0, nowMs - step.startedAtMs)
                    : step.durationMs;

                return (
                  <li key={step.id} className="flex items-start gap-2.5 min-w-0">
                    {renderStepIcon(step)}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`text-[11px] leading-snug break-words ${
                            step.status === 'failed'
                              ? 'font-medium text-rose-700 dark:text-rose-300'
                              : step.status === 'retrying'
                                ? 'font-medium text-amber-700 dark:text-amber-300'
                                : step.status === 'running'
                                  ? 'font-medium text-slate-800 dark:text-slate-100'
                                  : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {step.label}
                          {step.errorCode && (
                            <span
                              className={`ml-1.5 inline-flex items-center rounded px-1 py-0 text-[10px] font-medium tabular-nums ${
                                step.status === 'failed'
                                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {step.errorCode}
                            </span>
                          )}
                        </span>
                        {liveStepMs !== undefined && liveStepMs >= 0 && (
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap shrink-0 mt-0.5">
                            {formatElapsedMs(liveStepMs)}
                          </span>
                        )}
                      </div>
                      {step.detail && (
                        <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400 break-words">
                          {step.detail}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
