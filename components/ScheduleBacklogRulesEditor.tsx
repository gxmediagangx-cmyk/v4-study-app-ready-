'use client';

import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Layers,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  BACKLOG_PRIORITY_OPTIONS,
  BACKLOG_WORK_KIND_OPTIONS,
  formatBacklogMinutes,
  type BacklogPriority,
  type BacklogWorkKind,
  type ScheduleBacklogJobRule,
  type ScheduleBacklogJobRuleStep,
  type StudyTemplate,
} from '@/lib/daily-tracker';
import { DecimalMinutesInput } from './DecimalMinutesInput';

interface ScheduleBacklogRulesEditorProps {
  rules: ScheduleBacklogJobRule[];
  onChange: (next: ScheduleBacklogJobRule[]) => void;
  customWorkKinds?: string[];
  onAddCustomWorkKind?: (label: string) => void;
  studyTemplates?: StudyTemplate[];
  subject?: string;
}

function makeRuleId(): string {
  return `rule_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function makeStepId(): string {
  return `rstep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
}

export function ScheduleBacklogRulesEditor({
  rules,
  onChange,
  customWorkKinds = [],
  onAddCustomWorkKind,
  studyTemplates = [],
  subject = '',
}: ScheduleBacklogRulesEditorProps) {
  const [expanded, setExpanded] = useState(() => rules.length > 0);
  const [draftSubtaskByRule, setDraftSubtaskByRule] = useState<Record<string, string>>({});
  const [draftStepMinsByRule, setDraftStepMinsByRule] = useState<Record<string, number | undefined>>({});
  const [draftStepBonusByRule, setDraftStepBonusByRule] = useState<Record<string, boolean>>({});
  const [customKindDraft, setCustomKindDraft] = useState<Record<string, string>>({});

  const handleAddRule = () => {
    const next: ScheduleBacklogJobRule = {
      id: makeRuleId(),
      title: '',
      workKind: 'new-lesson',
      isBonus: false,
      steps: [],
    };
    onChange([...rules, next]);
    setExpanded(true);
  };

  const handleUpdateRule = (
    ruleId: string,
    patch: Partial<ScheduleBacklogJobRule>
  ) => {
    onChange(rules.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)));
  };

  const handleRemoveRule = (ruleId: string) => {
    onChange(rules.filter((r) => r.id !== ruleId));
  };

  const handleAddStep = (rule: ScheduleBacklogJobRule) => {
    const title = (draftSubtaskByRule[rule.id] ?? '').trim();
    if (!title) return;
    const mins = draftStepMinsByRule[rule.id];
    const isBonus = Boolean(draftStepBonusByRule[rule.id]);
    const step: ScheduleBacklogJobRuleStep = {
      id: makeStepId(),
      title,
      ...(isBonus ? { isBonus: true } : {}),
      ...(typeof mins === 'number' && mins > 0 ? { plannedMinutes: mins } : {}),
    };
    handleUpdateRule(rule.id, { steps: [...(rule.steps ?? []), step] });
    setDraftSubtaskByRule((prev) => ({ ...prev, [rule.id]: '' }));
    setDraftStepMinsByRule((prev) => ({ ...prev, [rule.id]: undefined }));
    setDraftStepBonusByRule((prev) => ({ ...prev, [rule.id]: false }));
  };

  const handleUpdateStep = (
    rule: ScheduleBacklogJobRule,
    stepId: string,
    updater: (step: ScheduleBacklogJobRuleStep) => ScheduleBacklogJobRuleStep
  ) => {
    handleUpdateRule(rule.id, {
      steps: (rule.steps ?? []).map((s) => (s.id === stepId ? updater(s) : s)),
    });
  };

  const handleMoveStep = (
    rule: ScheduleBacklogJobRule,
    stepId: string,
    direction: 'up' | 'down'
  ) => {
    const list = [...(rule.steps ?? [])];
    const idx = list.findIndex((s) => s.id === stepId);
    if (idx < 0) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= list.length) return;
    const tmp = list[idx];
    list[idx] = list[swapIdx];
    list[swapIdx] = tmp;
    handleUpdateRule(rule.id, { steps: list });
  };

  const handleRemoveStep = (rule: ScheduleBacklogJobRule, stepId: string) => {
    handleUpdateRule(rule.id, {
      steps: (rule.steps ?? []).filter((s) => s.id !== stepId),
    });
  };

  const handleApplyTemplate = (rule: ScheduleBacklogJobRule, templateId: string) => {
    if (!templateId) return;
    const tpl = studyTemplates.find((t) => t.id === templateId);
    if (!tpl) return;
    const appended: ScheduleBacklogJobRuleStep[] = tpl.steps
      .map((stTitle, idx) => {
        const mins = tpl.stepPlannedMinutes?.[idx];
        return {
          id: `${makeStepId()}_${idx}`,
          title: stTitle,
          ...(typeof mins === 'number' && mins > 0 ? { plannedMinutes: mins } : {}),
        };
      })
      .filter((item) => item.title.trim().length > 0);
    if (appended.length > 0) {
      handleUpdateRule(rule.id, { steps: [...(rule.steps ?? []), ...appended] });
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#12172B]/70 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-slate-100/70 dark:hover:bg-[#1A213A]/60 transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-3.5 h-3.5 text-violet-500 shrink-0" />
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            Auto-Add to Backlog
          </span>
          {rules.length > 0 && (
            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-600 dark:text-violet-300 tabular-nums">
              {rules.length} {rules.length === 1 ? 'job' : 'jobs'}
            </span>
          )}
        </div>
        {expanded ? (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-slate-200/70 dark:border-[#242B45]/70">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            When this weekly lesson arrives, these configured jobs are automatically added to your Backlog (and counted in your Pace Calculator beforehand).
          </p>

          {rules.map((rule, idx) => {
            const workKindValue =
              rule.workKind === 'custom' && rule.customWorkKind
                ? `custom:${rule.customWorkKind}`
                : rule.workKind || 'new-lesson';
            const summedStepMins = (rule.steps ?? []).reduce(
              (sum, s) => sum + (typeof s.plannedMinutes === 'number' && s.plannedMinutes > 0 ? s.plannedMinutes : 0),
              0
            );

            return (
              <div
                key={rule.id}
                className="rounded-lg border border-slate-200 dark:border-[#262E4B] bg-white dark:bg-[#0D1120] p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Job {idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveRule(rule.id)}
                    aria-label={`Remove Backlog job ${idx + 1}`}
                    className="p-1 text-slate-400 hover:text-rose-500 rounded transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <input
                  type="text"
                  value={rule.title}
                  onChange={(e) => handleUpdateRule(rule.id, { title: e.target.value })}
                  placeholder="Job title (e.g., Watch & summarize lesson)"
                  className="w-full px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#141A30] border border-slate-200 dark:border-[#252D48] rounded-md focus:outline-none focus:border-violet-500"
                />

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <select
                    value={workKindValue}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.startsWith('custom:')) {
                        handleUpdateRule(rule.id, {
                          workKind: 'custom',
                          customWorkKind: val.slice(7),
                        });
                      } else {
                        handleUpdateRule(rule.id, {
                          workKind: val as BacklogWorkKind,
                          customWorkKind: undefined,
                        });
                      }
                    }}
                    className="px-2 py-1.5 text-[11px] text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#141A30] border border-slate-200 dark:border-[#252D48] rounded-md focus:outline-none focus:border-violet-500"
                  >
                    {BACKLOG_WORK_KIND_OPTIONS.filter((o) => o.value !== 'custom').map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                    {customWorkKinds.map((ck) => (
                      <option key={ck} value={`custom:${ck}`}>
                        {ck}
                      </option>
                    ))}
                    <option value="custom">Custom...</option>
                  </select>

                  <select
                    value={rule.priority === 'bonus' ? '' : rule.priority ?? ''}
                    onChange={(e) => {
                      const val = e.target.value as BacklogPriority | '';
                      handleUpdateRule(rule.id, { priority: val || undefined });
                    }}
                    aria-label={`Priority for Backlog job ${idx + 1}`}
                    className="px-2 py-1.5 text-[11px] text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#141A30] border border-slate-200 dark:border-[#252D48] rounded-md focus:outline-none focus:border-violet-500"
                  >
                    <option value="">No priority</option>
                    {BACKLOG_PRIORITY_OPTIONS.filter((o) => o.value !== 'bonus').map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <input
                    type="number"
                    min={0}
                    max={1440}
                    step={5}
                    value={rule.estimatedMinutes ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const num = raw === '' ? undefined : Number(raw);
                      handleUpdateRule(rule.id, {
                        estimatedMinutes:
                          num !== undefined && Number.isFinite(num) && num > 0
                            ? num
                            : undefined,
                      });
                    }}
                    placeholder={summedStepMins > 0 ? `${summedStepMins}m auto` : 'Est. mins'}
                    className="px-2 py-1.5 text-[11px] text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#141A30] border border-slate-200 dark:border-[#252D48] rounded-md focus:outline-none focus:border-violet-500 tabular-nums"
                  />

                  <button
                    type="button"
                    onClick={() => handleUpdateRule(rule.id, { isBonus: !rule.isBonus })}
                    className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-md border transition-colors ${
                      rule.isBonus
                        ? 'bg-purple-500/15 border-purple-500/50 text-purple-600 dark:text-purple-300'
                        : 'bg-slate-50 dark:bg-[#141A30] border-slate-200 dark:border-[#252D48] text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{rule.isBonus ? 'Bonus' : 'Optional'}</span>
                  </button>
                </div>

                {rule.workKind === 'custom' && !rule.customWorkKind && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={customKindDraft[rule.id] ?? ''}
                      onChange={(e) =>
                        setCustomKindDraft((prev) => ({ ...prev, [rule.id]: e.target.value }))
                      }
                      placeholder="New job type name (e.g., Lab)"
                      className="flex-1 px-2 py-1 text-[11px] text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#141A30] border border-slate-200 dark:border-[#252D48] rounded-md focus:outline-none focus:border-violet-500"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const label = (customKindDraft[rule.id] ?? '').trim();
                        if (!label) return;
                        onAddCustomWorkKind?.(label);
                        handleUpdateRule(rule.id, { workKind: 'custom', customWorkKind: label });
                        setCustomKindDraft((prev) => ({ ...prev, [rule.id]: '' }));
                      }}
                      className="px-2.5 py-1 text-[11px] font-medium text-white bg-violet-600 hover:bg-violet-500 rounded-md"
                    >
                      Save
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={rule.dueOffsetDays ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const num = raw === '' ? undefined : Math.max(0, Math.floor(Number(raw)));
                      handleUpdateRule(rule.id, {
                        dueOffsetDays:
                          num !== undefined && Number.isFinite(num) ? num : undefined,
                      });
                    }}
                    placeholder="Due days after lesson (optional)"
                    className="px-2 py-1.5 text-[11px] text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#141A30] border border-slate-200 dark:border-[#252D48] rounded-md focus:outline-none focus:border-violet-500 tabular-nums"
                  />
                  <input
                    type="text"
                    value={rule.notes ?? ''}
                    onChange={(e) =>
                      handleUpdateRule(rule.id, { notes: e.target.value || undefined })
                    }
                    placeholder="Notes (optional)"
                    className="px-2 py-1.5 text-[11px] text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#141A30] border border-slate-200 dark:border-[#252D48] rounded-md focus:outline-none focus:border-violet-500"
                  />
                </div>

                {/* Subtasks */}
                <div className="space-y-1.5 pt-1">
                  {studyTemplates.length > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Subtasks
                        {summedStepMins > 0 && (
                          <span className="ml-1.5 font-mono text-emerald-600 dark:text-emerald-400 normal-case">
                            ({formatBacklogMinutes(summedStepMins)})
                          </span>
                        )}
                      </span>
                      <select
                        value=""
                        onChange={(e) => handleApplyTemplate(rule, e.target.value)}
                        aria-label={`Apply subtask template to Backlog job ${idx + 1}`}
                        className="max-w-[180px] px-2 py-0.5 text-[11px] font-medium text-violet-600 dark:text-violet-300 bg-violet-500/10 border border-violet-500/25 rounded-md focus:outline-none focus:border-violet-500 cursor-pointer"
                      >
                        <option value="">+ Use template…</option>
                        {studyTemplates
                          .slice()
                          .sort((a, b) => {
                            const aMatch = subject && a.subject === subject ? 0 : 1;
                            const bMatch = subject && b.subject === subject ? 0 : 1;
                            if (aMatch !== bMatch) return aMatch - bMatch;
                            return a.name.localeCompare(b.name);
                          })
                          .map((tpl) => (
                            <option key={tpl.id} value={tpl.id}>
                              {tpl.name} ({tpl.steps.length})
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                  {(rule.steps ?? []).length > 0 && (
                    <div className="space-y-1">
                      {(rule.steps ?? []).map((st, sIdx) => (
                        <div
                          key={st.id}
                          className="flex items-center gap-1.5 px-2 py-1 rounded bg-slate-50 dark:bg-[#141A30] text-[11px] text-slate-700 dark:text-slate-200"
                        >
                          <span className="flex-1 min-w-0 truncate">{st.title}</span>
                          <label className="inline-flex items-center gap-0.5 shrink-0 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            <DecimalMinutesInput
                              value={st.plannedMinutes}
                              onCommit={(nextVal) =>
                                handleUpdateStep(rule, st.id, (prev) => {
                                  const next: ScheduleBacklogJobRuleStep = { ...prev };
                                  if (nextVal !== undefined && nextVal > 0) next.plannedMinutes = nextVal;
                                  else delete next.plannedMinutes;
                                  return next;
                                })
                              }
                              placeholder="—"
                              ariaLabel={`Target minutes for step "${st.title}"`}
                              className={`w-11 px-1 py-0.5 text-right text-[10px] font-mono rounded border focus:outline-none focus:border-violet-500 tabular-nums ${
                                typeof st.plannedMinutes === 'number' && st.plannedMinutes > 0
                                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-white dark:bg-[#0D1120] border-slate-200 dark:border-[#252D48] text-slate-500 dark:text-slate-400'
                              }`}
                            />
                            <span>m</span>
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateStep(rule, st.id, (prev) => ({
                                ...prev,
                                isBonus: !prev.isBonus,
                              }))
                            }
                            title="Toggle Required vs Bonus"
                            className={`px-1.5 py-0.5 text-[10px] font-medium rounded border shrink-0 ${
                              st.isBonus
                                ? 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                : 'border-slate-200 dark:border-[#2A3250] text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {st.isBonus ? 'Bonus' : 'Req'}
                          </button>
                          <div className="flex items-center shrink-0">
                            <button
                              type="button"
                              disabled={sIdx === 0}
                              onClick={() => handleMoveStep(rule, st.id, 'up')}
                              aria-label="Move step up"
                              className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={sIdx === (rule.steps ?? []).length - 1}
                              onClick={() => handleMoveStep(rule, st.id, 'down')}
                              aria-label="Move step down"
                              className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveStep(rule, st.id)}
                              aria-label={`Remove step "${st.title}"`}
                              className="p-0.5 text-slate-400 hover:text-rose-500 shrink-0"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={draftSubtaskByRule[rule.id] ?? ''}
                        onChange={(e) =>
                          setDraftSubtaskByRule((prev) => ({
                            ...prev,
                            [rule.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddStep(rule);
                          }
                        }}
                        placeholder="Add subtask (optional)..."
                        className="flex-1 px-2 py-1 text-[11px] text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#141A30] border border-slate-200 dark:border-[#252D48] rounded-md focus:outline-none focus:border-violet-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddStep(rule)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#1B233E] hover:bg-slate-200 dark:hover:bg-[#232D4F] rounded-md transition-colors"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Step</span>
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="w-20">
                        <DecimalMinutesInput
                          value={draftStepMinsByRule[rule.id]}
                          onCommit={(val) =>
                            setDraftStepMinsByRule((prev) => ({ ...prev, [rule.id]: val }))
                          }
                          placeholder="Est m"
                          ariaLabel={`Estimated minutes for new step in job ${idx + 1}`}
                          className="w-full px-2 py-1 text-[11px] rounded-md bg-slate-50 dark:bg-[#141A30] border border-slate-200 dark:border-[#252D48] text-slate-700 dark:text-slate-200 font-mono"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftStepBonusByRule((prev) => ({
                            ...prev,
                            [rule.id]: !prev[rule.id],
                          }))
                        }
                        className={`px-2 py-1 text-[11px] font-medium rounded-md border ${
                          draftStepBonusByRule[rule.id]
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            : 'border-slate-200 dark:border-[#252D48] text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {draftStepBonusByRule[rule.id] ? 'Bonus step' : 'Required step'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleAddRule}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-violet-600 dark:text-violet-400 border border-dashed border-violet-500/40 hover:bg-violet-500/10 rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Backlog Job for This Lesson</span>
          </button>
        </div>
      )}
    </div>
  );
}
