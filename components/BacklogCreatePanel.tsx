'use client';

import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Calendar,
  Check,
  Clock,
  Flag,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  BACKLOG_PRIORITY_OPTIONS,
  BACKLOG_STEP_SOURCE_OPTIONS,
  BACKLOG_WORK_KIND_OPTIONS,
  formatBacklogMinutes,
  type BacklogPriority,
  type BacklogStep,
  type BacklogStepSource,
  type BacklogWorkKind,
  type StudyTemplate,
} from '@/lib/daily-tracker';
import { DecimalMinutesInput } from './DecimalMinutesInput';
import { FeatureGuideTip } from './FeatureGuideTip';

const JOB_TEMPLATES_STORAGE_KEY = 'ruvo_backlog_job_templates_v1';

interface SavedBacklogJobTemplate {
  id: string;
  name: string;
  subject: string;
  workKindSelect: string;
  priority: BacklogPriority | '';
  estimatedMinutes: string;
  isBonus: boolean;
  steps: string[];
}

function loadSavedJobTemplates(): SavedBacklogJobTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(JOB_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistSavedJobTemplates(list: SavedBacklogJobTemplate[]): void {
  try {
    window.localStorage.setItem(JOB_TEMPLATES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota issues.
  }
}

interface BacklogCreatePanelProps {
  subjects: string[];
  initialSubject: string;
  customWorkKinds: string[];
  studyTemplates?: StudyTemplate[];
  onAddCustomWorkKind: (label: string) => void;
  onSubmit: (payload: {
    title: string;
    lessonNumber?: string;
    subject: string;
    workKind: BacklogWorkKind;
    customWorkKind?: string;
    priority?: BacklogPriority;
    isBonus: boolean;
    estimatedMinutes?: number;
    targetDateKey?: string;
    sourceNote?: string;
    notes?: string;
    steps: BacklogStep[];
  }) => void;
  onCancel: () => void;
}

export function BacklogCreatePanel({
  subjects,
  initialSubject,
  customWorkKinds,
  studyTemplates = [],
  onAddCustomWorkKind,
  onSubmit,
  onCancel,
}: BacklogCreatePanelProps) {
  const [title, setTitle] = useState('');
  const [lessonNumber, setLessonNumber] = useState('');
  const [subject, setSubject] = useState(
    initialSubject || subjects[0] || 'General'
  );
  const [priority, setPriority] = useState<BacklogPriority | ''>('');
  const [estimatedMinutes, setEstimatedMinutes] = useState<string>('');
  const [isBonus, setIsBonus] = useState(false);
  const [workKindSelect, setWorkKindSelect] = useState<string>('new-lesson');
  const [newCustomKind, setNewCustomKind] = useState('');
  // Always starts EMPTY unless the user explicitly chooses a due date.
  const [targetDateKey, setTargetDateKey] = useState('');
  const [sourceNote, setSourceNote] = useState('');
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [subtaskSourceDraft, setSubtaskSourceDraft] = useState<BacklogStepSource>('custom');
  const [subtaskMinutesDraft, setSubtaskMinutesDraft] = useState<number | undefined>(undefined);
  const [subtaskBonusDraft, setSubtaskBonusDraft] = useState(false);
  const [steps, setSteps] = useState<
    Array<{
      id: string;
      title: string;
      source: BacklogStepSource;
      isBonus: boolean;
      plannedMinutes?: number;
    }>
  >([]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [savedTemplates, setSavedTemplates] = useState<SavedBacklogJobTemplate[]>(() =>
    loadSavedJobTemplates()
  );
  const [templateFeedback, setTemplateFeedback] = useState('');

  const subjectTemplates = savedTemplates.filter(
    (t) => t.subject === subject || t.subject === 'All'
  );

  const handleSaveCurrentAsTemplate = () => {
    const templateName = title.trim() || `${subject} preset`;
    const nextItem: SavedBacklogJobTemplate = {
      id: `tpl_${Date.now().toString(36)}`,
      name: templateName,
      subject: subject || 'General',
      workKindSelect,
      priority,
      estimatedMinutes,
      isBonus,
      steps: steps.map((s) => s.title),
    };
    const nextList = [nextItem, ...savedTemplates].slice(0, 20);
    setSavedTemplates(nextList);
    persistSavedJobTemplates(nextList);
    setTemplateFeedback(`Saved "${templateName}"`);
    window.setTimeout(() => setTemplateFeedback(''), 2200);
  };

  const handleApplyTemplate = (tpl: SavedBacklogJobTemplate) => {
    if (!title.trim()) setTitle(tpl.name);
    setWorkKindSelect(tpl.workKindSelect);
    setPriority(tpl.priority);
    setEstimatedMinutes(tpl.estimatedMinutes);
    setIsBonus(tpl.isBonus);
    setSteps(
      tpl.steps.map((stTitle, idx) => ({
        id: `tplst_${Date.now().toString(36)}_${idx}`,
        title: stTitle,
        source: 'custom',
        isBonus: false,
      }))
    );
  };

  const handleDeleteTemplate = (id: string) => {
    const nextList = savedTemplates.filter((t) => t.id !== id);
    setSavedTemplates(nextList);
    persistSavedJobTemplates(nextList);
  };

  const handleAddSubtask = () => {
    const clean = subtaskDraft.trim();
    if (!clean) return;
    setSteps((prev) => [
      ...prev,
      {
        id: `newst_${Date.now().toString(36)}_${prev.length}`,
        title: clean,
        source: subtaskSourceDraft,
        isBonus: subtaskBonusDraft,
        ...(subtaskMinutesDraft !== undefined && subtaskMinutesDraft > 0
          ? { plannedMinutes: subtaskMinutesDraft }
          : {}),
      },
    ]);
    setSubtaskDraft('');
    setSubtaskMinutesDraft(undefined);
    setSubtaskBonusDraft(false);
  };

  const moveDraftStep = (stepId: string, direction: 'up' | 'down') => {
    setSteps((prev) => {
      const idx = prev.findIndex((s) => s.id === stepId);
      if (idx < 0) return prev;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= prev.length) return prev;
      const copy = [...prev];
      const tmp = copy[idx];
      copy[idx] = copy[swapIdx];
      copy[swapIdx] = tmp;
      return copy;
    });
  };

  const summedStepMinutes = steps.reduce(
    (sum, s) => sum + (typeof s.plannedMinutes === 'number' && s.plannedMinutes > 0 ? s.plannedMinutes : 0),
    0
  );

  const handleSaveCustomKind = () => {
    const label = newCustomKind.trim();
    if (!label) return;
    onAddCustomWorkKind(label);
    setWorkKindSelect(`custom:${label}`);
    setNewCustomKind('');
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Please enter a task title.');
      return;
    }

    let workKind: BacklogWorkKind = 'new-lesson';
    let customWorkKind: string | undefined;
    if (workKindSelect.startsWith('custom:')) {
      workKind = 'custom';
      customWorkKind = workKindSelect.slice(7).trim() || undefined;
    } else if (workKindSelect === 'custom') {
      workKind = 'custom';
      customWorkKind = newCustomKind.trim() || undefined;
      if (customWorkKind) onAddCustomWorkKind(customWorkKind);
    } else {
      workKind = workKindSelect as BacklogWorkKind;
    }

    const estNum = estimatedMinutes.trim() === '' ? undefined : Number(estimatedMinutes);
    const validEst =
      estNum !== undefined && Number.isFinite(estNum) && estNum > 0
        ? Math.min(1440, Math.round(estNum * 10) / 10)
        : undefined;

    const cleanSteps: BacklogStep[] = steps.map((st, idx) => ({
      id: `bstep_${Date.now().toString(36)}_${idx}`,
      title: st.title,
      source: st.source,
      completed: false,
      isBonus: st.isBonus,
      ...(typeof st.plannedMinutes === 'number' && st.plannedMinutes > 0
        ? { plannedMinutes: st.plannedMinutes }
        : {}),
      order: idx,
    }));

    onSubmit({
      title: cleanTitle,
      lessonNumber: lessonNumber.trim() || undefined,
      subject: subject || 'General',
      workKind,
      customWorkKind,
      priority: priority || undefined,
      isBonus,
      estimatedMinutes: validEst,
      targetDateKey: targetDateKey.trim() || undefined,
      sourceNote: sourceNote.trim() || undefined,
      notes: notes.trim() || undefined,
      steps: cleanSteps,
    });
  };

  return (
    <form onSubmit={handleFormSubmit} className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-violet-500/15 border border-violet-500/30 flex items-center justify-center shrink-0">
            <Plus className="w-4 h-4 text-violet-500" />
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
            Add New Task
          </h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel creating task"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-4 space-y-4">
        {/* Title */}
        <div>
          <input
            type="text"
            autoFocus
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError('');
            }}
            placeholder="Task Title..."
            className="w-full px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.1] rounded-xl focus:outline-none focus:border-violet-500"
          />
          {error && <p className="mt-1 text-xs text-rose-500">{error}</p>}
        </div>

        {/* Label/# & Subject */}
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Label / #
            </label>
            <input
              type="text"
              value={lessonNumber}
              onChange={(e) => setLessonNumber(e.target.value)}
              placeholder="e.g. L3, L4a"
              className="w-full px-3 py-2 text-xs text-slate-900 dark:text-white bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.1] rounded-xl focus:outline-none focus:border-violet-500"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Subject
            </label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 text-xs text-slate-900 dark:text-white bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.1] rounded-xl focus:outline-none focus:border-violet-500"
            >
              {subjects.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Reusable Subject Job Templates */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Templates for {subject}
              </span>
              <FeatureGuideTip guideId="job-templates" />
            </div>
            <button
              type="button"
              onClick={handleSaveCurrentAsTemplate}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-600 dark:text-violet-300 hover:underline cursor-pointer"
            >
              <BookmarkPlus className="w-3 h-3" aria-hidden="true" />
              <span>Save Template</span>
            </button>
          </div>
          {templateFeedback && (
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400">{templateFeedback}</p>
          )}
          {subjectTemplates.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {subjectTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-500/25 bg-violet-500/10 pl-2 pr-1 py-1 text-[11px] font-medium text-violet-700 dark:text-violet-200"
                >
                  <button
                    type="button"
                    onClick={() => handleApplyTemplate(tpl)}
                    className="hover:underline cursor-pointer max-w-[140px] truncate"
                    title={`Apply template: ${tpl.name}`}
                  >
                    {tpl.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(tpl.id)}
                    aria-label={`Delete template ${tpl.name}`}
                    className="p-0.5 rounded text-violet-400 hover:text-rose-400 cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Priority / Estimated Time / Bonus row */}
        <div className="grid grid-cols-3 gap-2">
          <label className="relative flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.1]">
            <Flag className="w-3.5 h-3.5 text-violet-500 shrink-0" />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as BacklogPriority | '')}
              aria-label="Priority"
              className="w-full bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none"
            >
              <option value="">Priority</option>
              {BACKLOG_PRIORITY_OPTIONS.filter((o) => o.value !== 'bonus').map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.1]"
            title={
              summedStepMinutes > 0 && !estimatedMinutes
                ? `Auto from steps: ${formatBacklogMinutes(summedStepMinutes)}`
                : 'Estimated minutes'
            }
          >
            <Clock className="w-3.5 h-3.5 text-violet-400 shrink-0" />
            <input
              type="number"
              min={0}
              max={1440}
              step={5}
              value={estimatedMinutes}
              onChange={(e) => setEstimatedMinutes(e.target.value)}
              placeholder={summedStepMinutes > 0 ? `${summedStepMinutes}m` : 'Mins'}
              aria-label="Estimated minutes"
              className="w-full bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none tabular-nums"
            />
          </label>

          <button
            type="button"
            onClick={() => setIsBonus((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium transition-colors ${
              isBonus
                ? 'bg-purple-500/20 border-purple-500/50 text-purple-600 dark:text-purple-200'
                : 'bg-slate-50 dark:bg-[#171424] border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:border-purple-500/40'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Bonus</span>
          </button>
        </div>

        {/* Job Type */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Layers className="w-3.5 h-3.5" />
            <span>Job Type</span>
          </label>
          <select
            value={workKindSelect}
            onChange={(e) => setWorkKindSelect(e.target.value)}
            className="w-full px-3 py-2 text-sm text-slate-900 dark:text-white bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.1] rounded-xl focus:outline-none focus:border-violet-500"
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
            <option value="custom">+ Custom job type...</option>
          </select>

          {workKindSelect === 'custom' && (
            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={newCustomKind}
                onChange={(e) => setNewCustomKind(e.target.value)}
                placeholder="Type custom name (e.g., Summary)"
                className="flex-1 px-3 py-1.5 text-xs text-slate-900 dark:text-white bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.1] rounded-lg focus:outline-none focus:border-violet-500"
              />
              <button
                type="button"
                onClick={handleSaveCustomKind}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg"
              >
                Save Type
              </button>
            </div>
          )}
        </div>

        {/* Optional Due Date (always starts blank) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Calendar className="w-3.5 h-3.5" />
              <span>Due Date (optional)</span>
            </label>
            {targetDateKey && (
              <button
                type="button"
                onClick={() => setTargetDateKey('')}
                className="text-[11px] text-slate-400 hover:text-slate-200"
              >
                Clear
              </button>
            )}
          </div>
          <input
            type="date"
            value={targetDateKey}
            onChange={(e) => setTargetDateKey(e.target.value)}
            className="w-full px-3 py-2 text-sm text-slate-900 dark:text-white bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.1] rounded-xl focus:outline-none focus:border-violet-500 tabular-nums"
          />
        </div>

        {/* Source & question range (optional) */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Source &amp; question range (optional)
          </label>
          <input
            type="text"
            value={sourceNote}
            onChange={(e) => setSourceNote(e.target.value)}
            placeholder="e.g. El Moaser L4 Q51–100"
            className="w-full px-3 py-2 text-xs text-slate-900 dark:text-white bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.1] rounded-xl focus:outline-none focus:border-violet-500"
          />
        </div>

        {/* Subtasks (optional) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Subtasks (optional)
              {summedStepMinutes > 0 && (
                <span className="ml-1.5 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                  {formatBacklogMinutes(summedStepMinutes)}
                </span>
              )}
            </label>
            {studyTemplates.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const tplId = e.target.value;
                  if (!tplId) return;
                  const tpl = studyTemplates.find((t) => t.id === tplId);
                  if (!tpl) return;
                  const appended = tpl.steps
                    .map((stTitle, idx) => {
                      const mins = tpl.stepPlannedMinutes?.[idx];
                      return {
                        id: `stpl_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
                        title: stTitle,
                        source: 'custom' as BacklogStepSource,
                        isBonus: false,
                        ...(typeof mins === 'number' && mins > 0
                          ? { plannedMinutes: mins }
                          : {}),
                      };
                    })
                    .filter((item) => item.title.trim().length > 0);
                  if (appended.length > 0) {
                    setSteps((prev) => [...prev, ...appended]);
                  }
                }}
                aria-label="Apply subtask template"
                className="max-w-[175px] px-2 py-0.5 text-[11px] font-medium text-violet-600 dark:text-violet-300 bg-violet-500/10 border border-violet-500/25 rounded-md focus:outline-none focus:border-violet-500 cursor-pointer"
              >
                <option value="">+ Use template…</option>
                {studyTemplates
                  .slice()
                  .sort((a, b) => {
                    const aMatch = a.subject === subject ? 0 : 1;
                    const bMatch = b.subject === subject ? 0 : 1;
                    if (aMatch !== bMatch) return aMatch - bMatch;
                    return a.name.localeCompare(b.name);
                  })
                  .map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.steps.length})
                    </option>
                  ))}
              </select>
            )}
          </div>
          {steps.length > 0 && (
            <div className="space-y-1">
              {steps.map((st, idx) => (
                <div
                  key={st.id}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-800 dark:text-slate-100"
                >
                  <span className="flex-1 min-w-0 truncate">{st.title}</span>
                  <label className="inline-flex items-center gap-0.5 shrink-0 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    <DecimalMinutesInput
                      value={st.plannedMinutes}
                      onCommit={(nextVal) =>
                        setSteps((prev) =>
                          prev.map((item) => {
                            if (item.id !== st.id) return item;
                            const updated = { ...item };
                            if (nextVal !== undefined && nextVal > 0) updated.plannedMinutes = nextVal;
                            else delete updated.plannedMinutes;
                            return updated;
                          })
                        )
                      }
                      placeholder="—"
                      ariaLabel={`Target minutes for step "${st.title}"`}
                      className={`w-11 px-1 py-0.5 text-right text-[10px] font-mono rounded border focus:outline-none focus:border-violet-500 tabular-nums ${
                        typeof st.plannedMinutes === 'number' && st.plannedMinutes > 0
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                          : 'bg-white dark:bg-[#0E1324] border-slate-200 dark:border-[#2A3250] text-slate-500 dark:text-slate-400'
                      }`}
                    />
                    <span>m</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setSteps((prev) =>
                        prev.map((item) =>
                          item.id === st.id ? { ...item, isBonus: !item.isBonus } : item
                        )
                      )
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
                      disabled={idx === 0}
                      onClick={() => moveDraftStep(st.id, 'up')}
                      aria-label="Move step up"
                      className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === steps.length - 1}
                      onClick={() => moveDraftStep(st.id, 'down')}
                      aria-label="Move step down"
                      className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSteps((prev) => prev.filter((item) => item.id !== st.id))
                      }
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
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={subtaskDraft}
                onChange={(e) => setSubtaskDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSubtask();
                  }
                }}
                placeholder="+ Add a subtask..."
                className="flex-1 px-3 py-2 text-xs text-slate-900 dark:text-white bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.1] rounded-xl focus:outline-none focus:border-violet-500"
              />
              <button
                type="button"
                onClick={handleAddSubtask}
                className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#1F1B30] hover:bg-slate-200 dark:hover:bg-[#292440] rounded-xl transition-colors"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={subtaskSourceDraft}
                onChange={(e) => setSubtaskSourceDraft(e.target.value as BacklogStepSource)}
                aria-label="New subtask source"
                className="px-2 py-1 text-[11px] rounded-md bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200"
              >
                {BACKLOG_STEP_SOURCE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <div className="w-20">
                <DecimalMinutesInput
                  value={subtaskMinutesDraft}
                  onCommit={setSubtaskMinutesDraft}
                  placeholder="Est m"
                  ariaLabel="New subtask estimated minutes"
                  className="w-full px-2 py-1 text-[11px] rounded-md bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 font-mono"
                />
              </div>
              <button
                type="button"
                onClick={() => setSubtaskBonusDraft((b) => !b)}
                className={`px-2 py-1 text-[11px] font-medium rounded-md border ${
                  subtaskBonusDraft
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    : 'border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-slate-400'
                }`}
              >
                {subtaskBonusDraft ? 'Bonus step' : 'Required step'}
              </button>
            </div>
          </div>
        </div>

        {/* Notes (optional) */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Notes (optional)
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={4}
            placeholder="Add notes about this task..."
            className="w-full px-3 py-2.5 text-xs text-slate-900 dark:text-white bg-slate-50 dark:bg-[#171424] border border-slate-200 dark:border-white/[0.1] rounded-xl focus:outline-none focus:border-violet-500 resize-none"
          />
        </div>
      </div>

      {/* Footer Actions: Add Task / Cancel (NO Mark as Done on creation!) */}
      <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] flex items-center gap-2.5">
        <button
          type="submit"
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-xl shadow-sm transition-colors"
        >
          <Check className="w-4 h-4" />
          <span>Add Task</span>
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#1B1829] hover:bg-slate-200 dark:hover:bg-[#262238] border border-slate-200 dark:border-white/[0.08] rounded-xl transition-colors"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
