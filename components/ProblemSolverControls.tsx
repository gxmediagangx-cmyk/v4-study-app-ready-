'use client';

import React from 'react';
import { Check, ChevronDown, ChevronUp, RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  DEFAULT_PROBLEM_SOLVER_SKILLS,
  getMistakePerspectiveSpec,
  MISTAKE_COACH_SKILL_CATEGORIES,
  MISTAKE_COACH_SKILLS,
  MISTAKE_PERSPECTIVE_OPTIONS,
  type MistakeCoachSkillId,
  type MistakePerspectiveMode,
} from '@/lib/mistake-coach-skills';

export interface ProblemSolverControlsProps {
  perspective: MistakePerspectiveMode;
  onChangePerspective: (next: MistakePerspectiveMode) => void;
  activeSkills: MistakeCoachSkillId[];
  onToggleSkill: (skillId: MistakeCoachSkillId) => void;
  onSelectAllSkills?: () => void;
  onResetSkills: () => void;
  skillsOpen: boolean;
  onToggleSkillsOpen: () => void;
  disabled?: boolean;
}

export function ProblemSolverControls({
  perspective,
  onChangePerspective,
  activeSkills,
  onToggleSkill,
  onSelectAllSkills,
  onResetSkills,
  skillsOpen,
  onToggleSkillsOpen,
  disabled = false,
}: ProblemSolverControlsProps) {
  const perspectiveSpec = getMistakePerspectiveSpec(perspective);
  const allSelected = activeSkills.length === MISTAKE_COACH_SKILLS.length;
  const isDefaultSkills =
    activeSkills.length === DEFAULT_PROBLEM_SOLVER_SKILLS.length &&
    DEFAULT_PROBLEM_SOLVER_SKILLS.every((id) => activeSkills.includes(id));

  return (
    <div className="space-y-3 pb-3 border-b border-slate-100 dark:border-[#1A2036]">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Mistake lens
          </span>
          <div
            role="radiogroup"
            aria-label="How to use past mistakes"
            className="flex flex-wrap items-center gap-0.5 p-0.5 rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A]"
          >
            {MISTAKE_PERSPECTIVE_OPTIONS.map((opt) => {
              const selected = perspective === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={disabled}
                  title={opt.shortDescription}
                  onClick={() => onChangePerspective(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
                    selected
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleSkillsOpen}
          aria-expanded={skillsOpen}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-violet-400/60 transition-colors whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
          <span className="tabular-nums">
            Skills ({activeSkills.length}/{MISTAKE_COACH_SKILLS.length})
          </span>
          {skillsOpen ? (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-[74ch]">
        {perspectiveSpec.shortDescription}
      </p>

      {skillsOpen && (
        <div className="pt-2.5 border-t border-slate-100 dark:border-[#1A2036] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Choose which thinking skills to use on your problem ({activeSkills.length}/
              {MISTAKE_COACH_SKILLS.length})
            </span>
            <div className="flex items-center gap-3">
              {onSelectAllSkills && !allSelected && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onSelectAllSkills}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-600 dark:text-violet-400 hover:underline disabled:opacity-50"
                >
                  <Check className="w-3 h-3" aria-hidden="true" />
                  <span>Select all</span>
                </button>
              )}
              {!isDefaultSkills && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onResetSkills}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400 hover:underline disabled:opacity-50"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset defaults</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {MISTAKE_COACH_SKILL_CATEGORIES.map((category) => {
              const items = MISTAKE_COACH_SKILLS.filter((s) => s.category === category.id);
              if (items.length === 0) return null;
              const selectedInCat = items.filter((s) => activeSkills.includes(s.id)).length;
              return (
                <div key={category.id} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {category.label}
                    </p>
                    <span className="text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                      {selectedInCat}/{items.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2">
                    {items.map((skill) => {
                      const checked = activeSkills.includes(skill.id);
                      const disableUncheck = checked && activeSkills.length <= 1;
                      return (
                        <button
                          key={skill.id}
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          disabled={disabled || disableUncheck}
                          onClick={() => onToggleSkill(skill.id)}
                          className={`text-left px-3 py-2 rounded-lg border transition-colors disabled:opacity-50 ${
                            checked
                              ? 'border-violet-500/60 bg-violet-500/[0.08] dark:bg-violet-500/[0.12] text-slate-900 dark:text-white'
                              : 'border-slate-200 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#0B0F1A] text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-[#323C5C]'
                          }`}
                        >
                          <p className="text-[11px] font-semibold leading-snug">{skill.label}</p>
                          <p className="mt-0.5 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                            {skill.shortDescription}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
