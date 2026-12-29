'use client';

import React from 'react';
import { BookOpen, Compass, Users } from 'lucide-react';
import type { DaySummary } from '@/lib/daily-tracker';

interface ScoreStripProps {
  summary: DaySummary;
  prayerStreak: number;
}

export function ScoreStrip({ summary, prayerStreak }: ScoreStripProps) {
  const studyPaceDelta = summary.studyPct - summary.studyBasePct;
  const studySubtext =
    summary.studyTotal === 0
      ? 'Add tasks below to begin'
      : studyPaceDelta > 0
      ? `${summary.studyBasePct}% base · +${studyPaceDelta}% bonus/pace`
      : studyPaceDelta < 0
      ? `${summary.studyBasePct}% base · ${studyPaceDelta}% late pace`
      : `${summary.studyPct}% of today's plan (55% weight)`;

  const prayersSubtext =
    summary.prayersCompleted === 5
      ? 'All five prayers complete (20% weight)'
      : `${5 - summary.prayersCompleted} remaining · 20% weight`;

  const friendsDoneCount =
    (summary.friendsTalkedDone ? 1 : 0) + (summary.friendsCalledDone ? 1 : 0);
  const habitsParts: string[] = [];
  if (summary.wakeTargetDone) habitsParts.push('Wake 5–7 AM ✓');
  if (friendsDoneCount > 0) habitsParts.push(`Friends ${friendsDoneCount}/2`);
  if (summary.physicalDone) habitsParts.push('Activity');
  if (summary.videoDone) habitsParts.push('Video');
  const habitsSubtext =
    habitsParts.length > 0
      ? habitsParts.join(' · ')
      : 'Wake 5–7 AM · Friends · Activity · Video (25%)';

  const habitsRatio = Math.min(1, summary.habitsCompleted / summary.habitsTotal);
  const studyBarRatio = Math.min(
    1,
    summary.studyPct > 0 ? Math.max(0.03, summary.studyPct / 100) : 0
  );
  const overallRatio = Math.min(1, Math.max(0, summary.overallScore / 100));

  const ringRadius = 18;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - overallRatio);

  return (
    <section
      aria-label="Daily progress summary"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
    >
      {/* Card 1: Study Plan (55% weight) */}
      <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4 flex flex-col justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-violet-500/10 border border-violet-500/30 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Study Plan</p>
            <div className="mt-0.5 flex items-baseline gap-2 flex-wrap">
              <p
                data-testid="score-study"
                className={`font-mono text-2xl font-bold tabular-nums ${
                  summary.studyPct > 100
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {summary.studyPct}%
              </p>
              <span
                data-testid="score-study-tasks"
                className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap"
              >
                {summary.studyCompleted}/{summary.studyTotal}{' '}
                {summary.studyTotal === 1 ? 'task' : 'tasks'}
              </span>
            </div>
            {summary.subtasks.total > 0 && studyPaceDelta === 0 ? (
              <p
                data-testid="score-subtasks"
                className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums"
                title={`${summary.subtasks.completed} subtasks done, ${summary.subtasks.skipped} skipped, ${summary.subtasks.remaining} left (${summary.subtasks.total} total)`}
              >
                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                  {summary.subtasks.completed} done
                </span>{' '}
                ·{' '}
                <span className="font-medium text-amber-600 dark:text-amber-400">
                  {summary.subtasks.skipped} skipped
                </span>
                {summary.subtasks.remaining > 0 ? ` · ${summary.subtasks.remaining} left` : ''}
              </p>
            ) : (
              <p
                data-testid="score-study-detail"
                className={`mt-0.5 text-xs truncate tabular-nums ${
                  studyPaceDelta > 0
                    ? 'font-medium text-emerald-600 dark:text-emerald-400'
                    : studyPaceDelta < 0
                    ? 'font-medium text-amber-600 dark:text-amber-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {studySubtext}
              </p>
            )}
          </div>
        </div>
        <div className="h-1.5 w-full bg-slate-100 dark:bg-[#191F34] rounded-full overflow-hidden">
          <div
            className={`h-full transition-transform duration-300 origin-left ${
              summary.studyPct > 100 ? 'bg-emerald-500' : 'bg-violet-600'
            }`}
            style={{
              transform: `scaleX(${studyBarRatio})`,
            }}
          />
        </div>
      </div>

      {/* Card 2: Prayers Completed (20% weight) */}
      <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4 flex flex-col justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Compass className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Prayers Completed</p>
            <p
              data-testid="score-prayers"
              className="mt-0.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums"
            >
              {summary.prayersCompleted} / 5
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              {prayersSubtext}
            </p>
          </div>
        </div>
        <div className="h-1.5 w-full bg-slate-100 dark:bg-[#191F34] rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-500 transition-transform duration-300 origin-left"
            style={{ transform: `scaleX(${Math.max(0.02, summary.prayersPct / 100)})` }}
          />
        </div>
      </div>

      {/* Card 3: Sleep, Connections & Recharge (25% weight) */}
      <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4 flex flex-col justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-blue-500/10 border border-blue-500/30 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Connections &amp; Recharge
            </p>
            <p
              data-testid="score-habits"
              className="mt-0.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums"
            >
              {summary.habitsCompleted} / {summary.habitsTotal}
            </p>
            <p
              className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate"
              title={habitsSubtext}
            >
              {habitsSubtext}
            </p>
          </div>
        </div>
        <div className="h-1.5 w-full bg-slate-100 dark:bg-[#191F34] rounded-full overflow-hidden">
          <div
            className="h-full bg-blue-500 transition-transform duration-300 origin-left"
            style={{ transform: `scaleX(${Math.max(0.02, habitsRatio)})` }}
          />
        </div>
      </div>

      {/* Card 4: Overall Score (75% Core + 25% Sleep & Recharge + Bonus) */}
      <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4 flex flex-col justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="relative w-11 h-11 shrink-0 flex items-center justify-center">
            <svg className="w-11 h-11 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
              <circle
                cx="22"
                cy="22"
                r={ringRadius}
                fill="none"
                strokeWidth="4"
                className="stroke-slate-100 dark:stroke-[#1B2138]"
              />
              <circle
                cx="22"
                cy="22"
                r={ringRadius}
                fill="none"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className={
                  summary.overallScore > 100
                    ? 'stroke-emerald-500 transition-[stroke-dashoffset] duration-300'
                    : 'stroke-violet-500 transition-[stroke-dashoffset] duration-300'
                }
              />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Overall Score</p>
            <div className="mt-0.5 flex items-baseline gap-2 flex-wrap">
              <p
                data-testid="score-overall"
                className={`font-mono text-2xl font-bold tabular-nums ${
                  summary.overallScore > 100
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {summary.overallScore}%
              </p>
              {prayerStreak > 0 && (
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                  {prayerStreak}d prayer streak
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              {summary.overallScore > 100
                ? '100%+ Bonus & Pace Boost!'
                : '75% Core · 25% Sleep & Recharge'}
            </p>
          </div>
        </div>
        <div className="h-1.5 w-full bg-slate-100 dark:bg-[#191F34] rounded-full overflow-hidden">
          <div
            className={`h-full transition-transform duration-300 origin-left ${
              summary.overallScore > 100 ? 'bg-emerald-500' : 'bg-violet-600'
            }`}
            style={{ transform: `scaleX(${Math.max(0.02, overallRatio)})` }}
          />
        </div>
      </div>
    </section>
  );
}
