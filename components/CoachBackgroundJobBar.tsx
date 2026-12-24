'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Square,
  X,
  XCircle,
} from 'lucide-react';
import { formatElapsedMs } from '@/lib/coach-agent-stream';
import {
  cancelCoachJob,
  dismissCoachJob,
  markCoachJobCommitted,
  registerPlanCommitCallback,
  resumePendingCoachJobs,
  subscribeCoachJobs,
  type CoachJobKey,
  type CoachJobState,
} from '@/lib/coach-background-jobs';
import type { MistakeCoachSummary } from '@/lib/daily-tracker';

export interface CoachBackgroundJobBarProps {
  activeTab: string;
  getAuthToken: () => Promise<string | null>;
  onOpenCoach: () => void;
  onCommitPlanSummary: (summary: MistakeCoachSummary) => void;
  onNotify?: (message: string) => void;
}

const JOB_KEYS: readonly CoachJobKey[] = ['plan', 'problem-solver', 'chat'];

export function CoachBackgroundJobBar({
  activeTab,
  getAuthToken,
  onOpenCoach,
  onCommitPlanSummary,
  onNotify,
}: CoachBackgroundJobBarProps) {
  const [jobs, setJobs] = useState<Record<CoachJobKey, CoachJobState> | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const getAuthTokenRef = React.useRef(getAuthToken);
  const onCommitPlanRef = React.useRef(onCommitPlanSummary);
  const onNotifyRef = React.useRef(onNotify);

  useEffect(() => {
    getAuthTokenRef.current = getAuthToken;
  }, [getAuthToken]);
  useEffect(() => {
    onCommitPlanRef.current = onCommitPlanSummary;
  }, [onCommitPlanSummary]);
  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  useEffect(() => {
    const unsub = subscribeCoachJobs((snapshot) => {
      setJobs(snapshot);
      // Commit any finished plan summary that completed before mount or after refresh.
      const planJob = snapshot.plan;
      if (planJob.status === 'done' && planJob.planResult && !planJob.committed) {
        markCoachJobCommitted('plan', planJob.jobId);
        onCommitPlanRef.current(planJob.planResult);
      }
    });

    const unsubCommit = registerPlanCommitCallback((summary, job) => {
      if (!job.committed) {
        markCoachJobCommitted('plan', job.jobId);
        onCommitPlanRef.current(summary);
        onNotifyRef.current?.('Your Mistake Coach plan is ready.');
      }
    });

    // Safe single-shot auto-resume after page refresh (guarded against loops).
    resumePendingCoachJobs(() => getAuthTokenRef.current());

    return () => {
      unsub();
      unsubCommit();
    };
  }, []);

  const hasRunning = Boolean(
    jobs && JOB_KEYS.some((k) => jobs[k].status === 'running')
  );

  useEffect(() => {
    if (!hasRunning) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasRunning]);

  if (!jobs) return null;

  const isOnCoachTab = activeTab === 'mistake-coach';
  const visibleJobs = JOB_KEYS.map((k) => jobs[k]).filter((job) => {
    if (job.status === 'idle' || job.dismissed) return false;
    // Always show running tasks when away from Coach so the user can monitor or Cancel from any tab.
    if (job.status === 'running') return !isOnCoachTab;
    // Show completed/failed/canceled banner only when away from Coach (Coach displays the full inline card).
    return !isOnCoachTab;
  });

  if (visibleJobs.length === 0) return null;

  return (
    <aside
      aria-label="Background AI tasks"
      className="fixed bottom-4 right-4 z-40 flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
    >
      {visibleJobs.map((job) => {
        const isRunning = job.status === 'running';
        const isError = job.status === 'error';
        const isCanceled = job.status === 'canceled';
        const activeStep = [...job.steps].reverse().find((s) => s.status === 'running')
          ?? job.steps[job.steps.length - 1];
        const elapsed =
          isRunning && job.startedAtMs > 0
            ? Math.max(job.elapsedMs, nowMs - job.startedAtMs)
            : job.elapsedMs;

        return (
          <div
            key={job.key}
            role={isError ? 'alert' : 'status'}
            className={`pointer-events-auto rounded-xl border px-3.5 py-2.5 shadow-lg backdrop-blur-md transition-colors ${
              isError
                ? 'bg-white/95 dark:bg-[#170F16]/95 border-rose-500/40'
                : isCanceled
                  ? 'bg-white/95 dark:bg-[#141724]/95 border-amber-500/35'
                  : job.status === 'done'
                    ? 'bg-white/95 dark:bg-[#0D161A]/95 border-emerald-500/35'
                    : 'bg-white/95 dark:bg-[#0E1324]/95 border-violet-500/40'
            }`}
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                {isRunning ? (
                  <Loader2
                    className="w-4 h-4 text-violet-500 dark:text-violet-400 animate-spin shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : isError ? (
                  <XCircle
                    className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : isCanceled ? (
                  <AlertCircle
                    className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {job.label}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {formatElapsedMs(elapsed)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                    {isRunning
                      ? activeStep?.label || 'Working in the background...'
                      : isError
                        ? job.error || 'Task failed — open Coach for details.'
                        : isCanceled
                          ? 'Canceled and terminated.'
                          : 'Finished — ready in Mistake Coach.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onOpenCoach}
                  title="Open Mistake Coach"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-[#1A2138] hover:bg-violet-600 hover:text-white text-slate-700 dark:text-slate-200 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  <span>View</span>
                </button>

                {isRunning ? (
                  <button
                    type="button"
                    onClick={() => cancelCoachJob(job.key)}
                    title="Cancel and terminate this task"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-rose-500/15 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-500/30 transition-colors"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                    <span>Cancel</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => dismissCoachJob(job.key)}
                    aria-label={`Dismiss ${job.label} status`}
                    className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A2138] transition-colors"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </aside>
  );
}
