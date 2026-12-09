'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Clock,
  LayoutTemplate,
  Pencil,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import {
  groupTemplatesBySubject,
  LESSON_SUBTASK_PRESET,
  LIMITS,
  normalizeSubject,
  reorderStudySubtask,
  roundMinutesValue,
  sanitizeMinutes,
  SENIOR_3_SUBJECTS,
  type StudySubtask,
  type StudyTemplate,
} from '@/lib/daily-tracker';
import { DecimalMinutesInput } from './DecimalMinutesInput';

export interface TemplateDraftSeed {
  id?: string;
  name?: string;
  subject: string;
  steps?: string[];
  stepPlannedMinutes?: number[];
}

interface TemplateBoardModalProps {
  open: boolean;
  templates: StudyTemplate[];
  seed?: TemplateDraftSeed | null;
  onClose: () => void;
  onSaveTemplate: (payload: {
    id?: string;
    name: string;
    subject: string;
    steps: string[];
    stepPlannedMinutes?: number[];
  }) => Promise<void> | void;
  onDeleteTemplate: (templateId: string) => Promise<void> | void;
}

function getInitialSubjectState(rawSubject?: string): {
  selectValue: string;
  customValue: string;
} {
  const normalized = normalizeSubject(rawSubject);
  const isPreset = (SENIOR_3_SUBJECTS as readonly string[]).includes(normalized);
  if (isPreset) {
    return { selectValue: normalized, customValue: '' };
  }
  return { selectValue: 'Other', customValue: normalized };
}

export interface TemplatesManagerProps {
  templates: StudyTemplate[];
  seed?: TemplateDraftSeed | null;
  onSaveTemplate: (payload: {
    id?: string;
    name: string;
    subject: string;
    steps: string[];
    stepPlannedMinutes?: number[];
  }) => Promise<void> | void;
  onDeleteTemplate: (templateId: string) => Promise<void> | void;
  inModal?: boolean;
}

function TemplatesManagerInner({
  templates,
  seed,
  onSaveTemplate,
  onDeleteTemplate,
  inModal = false,
}: TemplatesManagerProps) {
  const initialSubject = getInitialSubjectState(seed?.subject);

  const [editingId, setEditingId] = useState<string | null>(seed?.id ?? null);
  const [name, setName] = useState(seed?.name ?? '');
  const [subjectSelect, setSubjectSelect] = useState(initialSubject.selectValue);
  const [customSubject, setCustomSubject] = useState(initialSubject.customValue);
  const [steps, setSteps] = useState<StudySubtask[]>(() =>
    (seed?.steps ?? []).map((title, idx) => {
      const planned = sanitizeMinutes(seed?.stepPlannedMinutes?.[idx]);
      return {
        id: `step_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        completed: false,
        ...(planned !== undefined ? { plannedMinutes: planned } : {}),
      };
    })
  );
  const [newStepText, setNewStepText] = useState('');
  const [newStepTargetMin, setNewStepTargetMin] = useState('');
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [editStepValue, setEditStepValue] = useState('');
  const [filterSubject, setFilterSubject] = useState<string>('ALL');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const tpl of templates) {
      set.add(normalizeSubject(tpl.subject));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    const list =
      filterSubject === 'ALL'
        ? templates
        : templates.filter(
            (t) => normalizeSubject(t.subject).toLowerCase() === filterSubject.toLowerCase()
          );
    return [...list].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [templates, filterSubject]);

  const groupedTemplates = useMemo(
    () => groupTemplatesBySubject(filteredTemplates),
    [filteredTemplates]
  );

  const totalBuilderTargetMinutes = useMemo(
    () =>
      roundMinutesValue(
        steps.reduce((sum, s) => sum + (sanitizeMinutes(s.plannedMinutes) ?? 0), 0)
      ),
    [steps]
  );

  const resetForm = (nextSubject?: string) => {
    const sub = getInitialSubjectState(nextSubject ?? seed?.subject);
    setEditingId(null);
    setName('');
    setSubjectSelect(sub.selectValue);
    setCustomSubject(sub.customValue);
    setSteps([]);
    setNewStepText('');
    setNewStepTargetMin('');
    setEditingStepId(null);
    setEditStepValue('');
    setErrorMsg('');
  };

  const loadTemplateForEdit = (tpl: StudyTemplate) => {
    const sub = getInitialSubjectState(tpl.subject);
    setEditingId(tpl.id);
    setName(tpl.name);
    setSubjectSelect(sub.selectValue);
    setCustomSubject(sub.customValue);
    setSteps(
      tpl.steps.map((title, idx) => {
        const planned = sanitizeMinutes(tpl.stepPlannedMinutes?.[idx]);
        return {
          id: `edit_${tpl.id}_${idx}`,
          title,
          completed: false,
          ...(planned !== undefined ? { plannedMinutes: planned } : {}),
        };
      })
    );
    setNewStepText('');
    setNewStepTargetMin('');
    setEditingStepId(null);
    setEditStepValue('');
    setErrorMsg('');
  };

  const handleAddStep = () => {
    const trimmed = newStepText.trim().slice(0, LIMITS.MAX_TASK_TITLE_LEN);
    if (!trimmed) return;
    if (steps.length >= LIMITS.MAX_SUBTASKS) {
      setErrorMsg(`Maximum of ${LIMITS.MAX_SUBTASKS} steps per template.`);
      return;
    }
    const planned = sanitizeMinutes(newStepTargetMin);
    setSteps((prev) => [
      ...prev,
      {
        id: `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: trimmed,
        completed: false,
        ...(planned !== undefined ? { plannedMinutes: planned } : {}),
      },
    ]);
    setNewStepText('');
    setNewStepTargetMin('');
    if (errorMsg) setErrorMsg('');
  };

  const handleUpdateStepTarget = (stepId: string, planned: number | undefined) => {
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id !== stepId) return s;
        const next: StudySubtask = { ...s };
        if (planned !== undefined) {
          next.plannedMinutes = planned;
        } else {
          delete next.plannedMinutes;
        }
        return next;
      })
    );
  };

  const handleSaveStepEdit = (stepId: string) => {
    const trimmed = editStepValue.trim().slice(0, LIMITS.MAX_TASK_TITLE_LEN);
    if (trimmed) {
      setSteps((prev) => prev.map((s) => (s.id === stepId ? { ...s, title: trimmed } : s)));
    }
    setEditingStepId(null);
    setEditStepValue('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().slice(0, LIMITS.MAX_TEMPLATE_NAME_LEN);
    if (!cleanName) {
      setErrorMsg('Give this template a name (e.g., Arabic Lesson Flow).');
      return;
    }
    if (subjectSelect === 'Other' && !customSubject.trim()) {
      setErrorMsg('Type a custom subject name or choose one from the list.');
      return;
    }
    const finalSubject =
      subjectSelect === 'Other'
        ? normalizeSubject(customSubject)
        : normalizeSubject(subjectSelect);

    const pendingStep = newStepText.trim().slice(0, LIMITS.MAX_TASK_TITLE_LEN);
    const pendingTarget = sanitizeMinutes(newStepTargetMin);
    const combinedEntries = [
      ...steps
        .map((s) => ({
          title: s.title.trim(),
          plannedMinutes: sanitizeMinutes(s.plannedMinutes) ?? 0,
        }))
        .filter((s) => s.title.length > 0),
      ...(pendingStep ? [{ title: pendingStep, plannedMinutes: pendingTarget ?? 0 }] : []),
    ].slice(0, LIMITS.MAX_SUBTASKS);

    const finalSteps = combinedEntries.map((item) => item.title);
    const finalStepMinutes = combinedEntries.map((item) => item.plannedMinutes);
    const hasAnyTarget = finalStepMinutes.some((m) => m > 0);

    if (finalSteps.length === 0) {
      setErrorMsg('Add at least one subtask step to save this template.');
      return;
    }
    if (!editingId && templates.length >= LIMITS.MAX_TEMPLATES) {
      setErrorMsg(`Maximum of ${LIMITS.MAX_TEMPLATES} templates reached.`);
      return;
    }

    setSaving(true);
    try {
      await onSaveTemplate({
        id: editingId ?? undefined,
        name: cleanName,
        subject: finalSubject,
        steps: finalSteps,
        ...(hasAnyTarget ? { stepPlannedMinutes: finalStepMinutes } : {}),
      });
      resetForm(finalSubject);
      setFilterSubject('ALL');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={
        inModal
          ? 'p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 max-h-[80vh] overflow-y-auto'
          : 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start'
      }
    >
      {/* Left: Create / Edit Template Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-6 space-y-3.5 bg-slate-50/70 dark:bg-[#111629] border border-slate-200/80 dark:border-[#1E243B] rounded-xl p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            {editingId ? 'Edit Template' : 'Create New Template'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={() => resetForm()}
              className="text-xs font-medium text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
            >
              + Create new instead
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="template-subject-select"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Subject
            </label>
            <select
              id="template-subject-select"
              value={subjectSelect}
              onChange={(e) => {
                setSubjectSelect(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
            >
              {SENIOR_3_SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              <option value="Other">Other (custom)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="template-name-input"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Template Name
            </label>
            <input
              id="template-name-input"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              maxLength={LIMITS.MAX_TEMPLATE_NAME_LEN}
              placeholder="e.g., Math Lesson Flow"
              className="w-full px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45] rounded-lg placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        {subjectSelect === 'Other' && (
          <div>
            <label
              htmlFor="template-custom-subject"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Custom Subject Name
            </label>
            <input
              id="template-custom-subject"
              type="text"
              value={customSubject}
              onChange={(e) => setCustomSubject(e.target.value)}
              maxLength={LIMITS.MAX_SUBJECT_LEN}
              placeholder="Type subject name..."
              className="w-full px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
            />
          </div>
        )}

        {/* Template Steps */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                Subtask Steps ({steps.length}/{LIMITS.MAX_SUBTASKS})
              </span>
              {totalBuilderTargetMinutes > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                  Total {totalBuilderTargetMinutes}m
                </span>
              )}
            </div>
            {steps.length === 0 && (
              <button
                type="button"
                onClick={() =>
                  setSteps(
                    LESSON_SUBTASK_PRESET.map((title, idx) => ({
                      id: `preset_${Date.now()}_${idx}`,
                      title,
                      completed: false,
                    }))
                  )
                }
                className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-600 dark:text-violet-400 hover:underline"
              >
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                <span>Start with 3-step preset</span>
              </button>
            )}
          </div>

          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            Optional target minutes auto-fill when you apply this template so you can log actual study time during study.
          </p>

          {steps.length > 0 && (
            <ul className="space-y-1.5 max-h-52 overflow-y-auto pr-1" aria-label="Template steps">
              {steps.map((step, idx) => {
                const isEditingStep = editingStepId === step.id;
                return (
                  <li
                    key={step.id}
                    className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#222944] rounded-md px-2 py-1.5 text-xs"
                  >
                    {isEditingStep ? (
                      <div className="flex items-center gap-1.5 flex-1 min-w-0">
                        <input
                          type="text"
                          value={editStepValue}
                          onChange={(e) => setEditStepValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveStepEdit(step.id);
                            } else if (e.key === 'Escape') {
                              setEditingStepId(null);
                            }
                          }}
                          maxLength={LIMITS.MAX_TASK_TITLE_LEN}
                          autoFocus
                          aria-label="Edit template step"
                          className="flex-1 min-w-0 px-2 py-0.5 text-xs bg-slate-50 dark:bg-[#111629] border border-violet-500 rounded focus:outline-none text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveStepEdit(step.id)}
                          className="px-1.5 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="flex-1 min-w-0 truncate text-slate-800 dark:text-slate-200">
                          <span className="font-mono text-[10px] text-slate-400 mr-1.5">
                            {idx + 1}.
                          </span>
                          {step.title}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <label className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                            <span className="sr-only">Target minutes for {step.title}</span>
                            <DecimalMinutesInput
                              value={step.plannedMinutes}
                              onCommit={(nextVal) => handleUpdateStepTarget(step.id, nextVal)}
                              ariaLabel={`Target minutes for step '${step.title}'`}
                              placeholder="4.5"
                              title="Optional target time in minutes (decimals like 4.5 allowed)"
                              className="w-14 px-1.5 py-0.5 text-[11px] font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] rounded focus:outline-none focus:border-emerald-500"
                            />
                            <span>m</span>
                          </label>
                          {steps.length >= 2 && (
                            <>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() =>
                                  setSteps((prev) => reorderStudySubtask(prev, step.id, 'up'))
                                }
                                aria-label={`Move step '${step.title}' up`}
                                className="p-1 text-slate-400 hover:text-violet-500 disabled:opacity-30"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === steps.length - 1}
                                onClick={() =>
                                  setSteps((prev) => reorderStudySubtask(prev, step.id, 'down'))
                                }
                                aria-label={`Move step '${step.title}' down`}
                                className="p-1 text-slate-400 hover:text-violet-500 disabled:opacity-30"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingStepId(step.id);
                              setEditStepValue(step.title);
                            }}
                            aria-label={`Edit step '${step.title}'`}
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSteps((prev) => prev.filter((s) => s.id !== step.id))
                            }
                            aria-label={`Remove step '${step.title}'`}
                            className="p-1 text-slate-400 hover:text-rose-500"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
            <input
              type="text"
              value={newStepText}
              onChange={(e) => setNewStepText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddStep();
                }
              }}
              disabled={steps.length >= LIMITS.MAX_SUBTASKS}
              maxLength={LIMITS.MAX_TASK_TITLE_LEN}
              placeholder={
                steps.length >= LIMITS.MAX_SUBTASKS
                  ? `Maximum ${LIMITS.MAX_SUBTASKS} steps reached`
                  : 'Add a step (e.g., Solve practice sheet)...'
              }
              aria-label="New template step"
              className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45] rounded-md placeholder:text-slate-400 focus:outline-none focus:border-violet-500 disabled:opacity-50"
            />
            <input
              type="number"
              step="any"
              inputMode="decimal"
              min={0.01}
              max={LIMITS.MAX_MINUTES}
              value={newStepTargetMin}
              onChange={(e) => setNewStepTargetMin(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddStep();
                }
              }}
              disabled={steps.length >= LIMITS.MAX_SUBTASKS}
              placeholder="Target (m)"
              aria-label="Target minutes for new template step"
              title="Optional target time in minutes (decimals like 4.5 allowed)"
              className="w-24 px-2 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45] rounded-md placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 disabled:opacity-50"
            />
            <button
              type="button"
              onClick={handleAddStep}
              disabled={steps.length >= LIMITS.MAX_SUBTASKS}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/30 rounded-md shrink-0 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add step</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-60 rounded-lg transition-colors"
        >
          <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{saving ? 'Saving...' : editingId ? 'Update Template' : 'Save Template'}</span>
        </button>
      </form>

      {/* Right: Saved Templates Board (Organized by Subject) */}
      <div className="lg:col-span-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            Saved Custom Sets ({templates.length})
          </h3>
          {availableSubjects.length > 0 && (
            <select
              aria-label="Filter templates by subject"
              value={filterSubject}
              onChange={(e) => setFilterSubject(e.target.value)}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] rounded-md"
            >
              <option value="ALL">All Subjects ({templates.length})</option>
              {availableSubjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
        </div>

        {filteredTemplates.length === 0 ? (
          <div className="py-10 px-4 border border-dashed border-slate-200 dark:border-[#242B45] rounded-xl text-center">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              No custom subtask sets saved yet
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Create one or more sets per subject on the left (e.g., Math Lesson Flow with 30m per step) to pick them inside any main task.
            </p>
          </div>
        ) : (
          <div
            className={`space-y-4 pr-1 ${inModal ? 'max-h-[55vh] overflow-y-auto' : 'max-h-[460px] overflow-y-auto'}`}
            aria-label="Saved templates grouped by subject"
          >
            {groupedTemplates.map((group) => (
              <div key={group.subject} className="space-y-2">
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-200/80 dark:border-[#1E243B]">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                    {group.subject}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {group.templates.length} {group.templates.length === 1 ? 'set' : 'sets'}
                  </span>
                </div>

                <ul className="space-y-2" aria-label={`${group.subject} custom subtask sets`}>
                  {group.templates.map((tpl) => {
                    const totalTplMinutes = roundMinutesValue(
                      (tpl.stepPlannedMinutes ?? []).reduce(
                        (sum, m) => sum + (m > 0 ? m : 0),
                        0
                      )
                    );
                    return (
                      <li
                        key={tpl.id}
                        className={`rounded-xl border p-3 transition-colors ${
                          editingId === tpl.id
                            ? 'border-violet-500 bg-violet-500/5'
                            : 'border-slate-200 dark:border-[#1E243B] bg-slate-50/60 dark:bg-[#111629]/70'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 break-words">
                                {tpl.name}
                              </h4>
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-[#1A213A] text-slate-600 dark:text-slate-300 tabular-nums">
                                {tpl.steps.length} {tpl.steps.length === 1 ? 'step' : 'steps'}
                              </span>
                              {totalTplMinutes > 0 && (
                                <span className="inline-flex items-center gap-1 font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 tabular-nums">
                                  <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                                  {totalTplMinutes}m target
                                </span>
                              )}
                            </div>
                            <ol className="mt-1.5 flex flex-wrap gap-1.5">
                              {tpl.steps.map((step, idx) => {
                                const stepTarget = tpl.stepPlannedMinutes?.[idx] ?? 0;
                                return (
                                  <li
                                    key={`${tpl.id}_s_${idx}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-[#222944] text-[11px] text-slate-600 dark:text-slate-300"
                                  >
                                    <span className="font-mono text-[10px] text-slate-400">
                                      {idx + 1}.
                                    </span>
                                    <span className="break-words">{step}</span>
                                    {stepTarget > 0 && (
                                      <span className="ml-0.5 px-1 py-0.2 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] tabular-nums">
                                        {stepTarget}m
                                      </span>
                                    )}
                                  </li>
                                );
                              })}
                            </ol>
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => loadTemplateForEdit(tpl)}
                              aria-label={`Edit template '${tpl.name}'`}
                              title="Edit template"
                              className="p-1.5 text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 hover:bg-violet-500/10 rounded-md"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <ConfirmDeleteButton
                              onConfirm={() => {
                                if (editingId === tpl.id) resetForm();
                                onDeleteTemplate(tpl.id);
                              }}
                              ariaLabel={`Delete template '${tpl.name}'`}
                              title="Delete template"
                              compact
                              className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-md transition-colors"
                            />
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function TemplatesManagerPanel(props: Omit<TemplatesManagerProps, 'inModal'>) {
  const seedKey = props.seed
    ? `${props.seed.id ?? 'new'}_${props.seed.subject}_${(props.seed.steps ?? []).join('|')}_${(props.seed.stepPlannedMinutes ?? []).join(',')}`
    : 'settings_default';
  return <TemplatesManagerInner key={seedKey} {...props} inModal={false} />;
}

function TemplateBoardModalContent({
  onClose,
  ...props
}: Omit<TemplateBoardModalProps, 'open'>) {
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-board-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto"
    >
      <div className="w-full max-w-3xl bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl shadow-2xl my-auto overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-[#1A2036]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-violet-500/10 border border-violet-500/30 flex items-center justify-center shrink-0">
              <LayoutTemplate className="w-4 h-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="template-board-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Custom Subtask Templates
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Save custom subtask sets with optional target times per step. Pick any set inside a task to append its steps and targets.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close templates board"
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19203A] rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <TemplatesManagerInner {...props} inModal />
      </div>
    </div>
  );
}

export function TemplateBoardModal({ open, seed, ...props }: TemplateBoardModalProps) {
  if (!open) return null;
  const seedKey = seed
    ? `${seed.id ?? 'new'}_${seed.subject}_${(seed.steps ?? []).join('|')}_${(seed.stepPlannedMinutes ?? []).join(',')}`
    : 'default';
  return <TemplateBoardModalContent key={seedKey} seed={seed} {...props} />;
}
