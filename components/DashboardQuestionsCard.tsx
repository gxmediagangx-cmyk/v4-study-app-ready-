'use client';

import React, { useMemo } from 'react';
import { ArrowRight, Check, CheckCheck, Clock, Plus, Send } from 'lucide-react';
import {
  computeQuestionMissionsSummary,
  formatMissionAgeLabel,
  getActiveWaveIndex,
  getMissionOriginDateKey,
  getWaveStatus,
  type QuestionMission,
  type QuestionMissionTemplate,
} from '@/lib/daily-tracker';
import { getSubjectIcon } from './subject-icons';

export interface DashboardQuestionsCardProps {
  missions: QuestionMission[];
  templates: QuestionMissionTemplate[];
  todayDateKey: string;
  onOpenQuestionsTab: () => void;
  onToggleMissionDone: (missionId: string) => void;
  onToggleWaveDone: (missionId: string, waveId: string) => void;
  onToggleWaveWaiting: (missionId: string, waveId: string) => void;
  onApplyTemplate: (template: QuestionMissionTemplate) => void;
}

const MAX_PREVIEW_ROWS = 5;

export function DashboardQuestionsCard({
  missions,
  templates,
  todayDateKey,
  onOpenQuestionsTab,
  onToggleMissionDone,
  onToggleWaveDone,
  onToggleWaveWaiting,
  onApplyTemplate,
}: DashboardQuestionsCardProps) {
  const summary = useMemo(
    () => computeQuestionMissionsSummary(missions, todayDateKey),
    [missions, todayDateKey]
  );

  const previewMissions = summary.actionableMissions.slice(0, MAX_PREVIEW_ROWS);
  const remainingCount = Math.max(0, summary.actionableMissions.length - previewMissions.length);

  return (
    <section
      aria-labelledby="dashboard-questions-heading"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="dashboard-questions-heading"
          className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100 whitespace-nowrap"
        >
          Question Missions
        </h2>
        <button
          type="button"
          onClick={onOpenQuestionsTab}
          className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline whitespace-nowrap shrink-0"
        >
          <span>Open</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {summary.totalMissions > 0 && (
        <p className="mt-1.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
          <span className={summary.activeMissions > 0 ? 'text-slate-900 dark:text-slate-100 font-medium' : ''}>
            {summary.activeMissions} active
          </span>
          {' · '}
          <span className={summary.waitingMissions > 0 ? 'text-amber-600 dark:text-amber-400 font-medium' : ''}>
            {summary.waitingMissions} waiting
          </span>
          {' · '}
          <span className={summary.completedMissions > 0 ? 'text-emerald-600 dark:text-emerald-400 font-medium' : ''}>
            {summary.completedMissions} done
          </span>
        </p>
      )}

      {previewMissions.length > 0 ? (
        <div className="mt-3">
          <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]">
            {previewMissions.map((mission) => {
              const activeIdx = getActiveWaveIndex(mission);
              const wave = activeIdx >= 0 ? mission.waves[activeIdx] : mission.waves[0];
              if (!wave) return null;
              const isMultiStep = mission.waves.length > 1;
              const status = activeIdx >= 0 ? getWaveStatus(mission, activeIdx) : 'completed';
              const isWaiting = status === 'waiting';
              const { Icon: SubjectIcon, color: subjectColor } = getSubjectIcon(wave.subject);
              const ageLabel = formatMissionAgeLabel(
                mission.dateKey,
                todayDateKey,
                mission.carriedOverFromDateKey
              );
              const isOlder = getMissionOriginDateKey(mission) < todayDateKey;
              const leftCount = Math.max(0, wave.targetCount - wave.answeredCount);

              const handleCheck = () => {
                if (isMultiStep) {
                  onToggleWaveDone(mission.id, wave.id);
                } else {
                  onToggleMissionDone(mission.id);
                }
              };

              return (
                <li
                  key={mission.id}
                  className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={false}
                      aria-label={
                        isMultiStep
                          ? `Mark step ${activeIdx + 1} of ${mission.title} done`
                          : `Mark ${mission.title} done`
                      }
                      onClick={handleCheck}
                      className="mt-0.5 w-[18px] h-[18px] rounded-[4px] border border-slate-300 dark:border-[#323C5C] hover:border-emerald-500 hover:bg-emerald-500/10 inline-flex items-center justify-center shrink-0 transition-colors group"
                    >
                      <Check
                        className="w-3 h-3 text-emerald-500 opacity-0 group-hover:opacity-100 transition-opacity"
                        aria-hidden="true"
                      />
                    </button>

                    <button
                      type="button"
                      onClick={onOpenQuestionsTab}
                      className="flex items-start gap-2 min-w-0 flex-1 text-left group"
                    >
                      <SubjectIcon
                        className={`w-4 h-4 mt-0.5 shrink-0 ${subjectColor}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p
                          dir="auto"
                          className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate group-hover:text-violet-600 dark:group-hover:text-violet-300 transition-colors"
                        >
                          {isMultiStep
                            ? `${wave.subject}${wave.label ? ` · ${wave.label}` : ''} (${activeIdx + 1}/${mission.waves.length})`
                            : mission.title}
                        </p>
                        <p className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 truncate">
                          {isWaiting ? (
                            <span className="text-amber-600 dark:text-amber-400">Waiting</span>
                          ) : (
                            <span>
                              {leftCount} {leftCount === 1 ? 'q' : 'qs'}
                              {wave.answeredCount > 0 ? ` (${wave.answeredCount}/${wave.targetCount})` : ''}
                            </span>
                          )}
                          {' · '}
                          <span className={isOlder ? 'text-amber-600 dark:text-amber-400' : ''}>
                            {ageLabel}
                          </span>
                        </p>
                      </div>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleWaveWaiting(mission.id, wave.id)}
                    aria-pressed={isWaiting}
                    title={isWaiting ? 'Switch back to active' : 'Mark as sent (waiting for reply)'}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      isWaiting
                        ? 'bg-amber-500/15 border-amber-500/45 text-amber-700 dark:text-amber-300'
                        : 'border-slate-200 dark:border-[#242B45] text-slate-500 dark:text-slate-400 hover:border-amber-500/45 hover:text-amber-700 dark:hover:text-amber-300'
                    }`}
                  >
                    {isWaiting ? (
                      <>
                        <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>Waiting</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>Sent</span>
                      </>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          {remainingCount > 0 && (
            <button
              type="button"
              onClick={onOpenQuestionsTab}
              className="mt-2.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-violet-600 dark:hover:text-violet-300"
            >
              +{remainingCount} more active {remainingCount === 1 ? 'mission' : 'missions'}
            </button>
          )}
        </div>
      ) : summary.totalMissions > 0 ? (
        <div className="mt-3 flex items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-300">
          <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
            <CheckCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            All {summary.completedMissions} question {summary.completedMissions === 1 ? 'mission' : 'missions'} done.
          </span>
          <button
            type="button"
            onClick={onOpenQuestionsTab}
            className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white underline whitespace-nowrap shrink-0"
          >
            View all
          </button>
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No question missions yet.
          </p>
          {templates.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {templates.slice(0, 3).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onApplyTemplate(tpl)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] hover:border-violet-500/60 rounded-lg transition-colors max-w-full"
                >
                  <Plus className="w-3 h-3 text-violet-500 shrink-0" aria-hidden="true" />
                  <span dir="auto" className="truncate max-w-[160px]">
                    {tpl.name}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenQuestionsTab}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Add a mission</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
