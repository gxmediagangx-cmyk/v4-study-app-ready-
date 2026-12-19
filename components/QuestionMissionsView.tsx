'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  MessageSquare,
  Minus,
  MoreHorizontal,
  Pencil,
  Plus,
  Send,
  X,
} from 'lucide-react';
import {
  computeQuestionMissionsSummary,
  DEFAULT_STARTER_QUESTION_TEMPLATES,
  formatMissionAgeLabel,
  formatTemplateSummary,
  getMissionOriginDateKey,
  getMissionTotals,
  getVisibleMissionsForDay,
  getWaveStatus,
  hasWaitingForAnswer,
  isMissionCompleted,
  parseQuestionCountDraft,
  QUESTION_MISSION_LIMITS,
  type QuestionMission,
  type QuestionMissionTemplate,
  type QuestionMissionTemplateItem,
  type QuestionMissionWave,
  type QuestionMissionWaveDraft,
  type QuestionNoteStatus,
  type StarterQuestionTemplateSuggestion,
} from '@/lib/daily-tracker';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { getSubjectIcon } from './subject-icons';

type MissionFilter = 'all' | 'active' | 'waiting' | 'completed';

interface DraftStepRow {
  key: string;
  subject: string;
  customSubject: string;
  useCustom: boolean;
  countText: string;
  label: string;
}

interface DraftTemplateMissionRow {
  key: string;
  title: string;
  steps: DraftStepRow[];
}

export interface QuestionMissionsViewProps {
  missions: QuestionMission[];
  templates: QuestionMissionTemplate[];
  todayDateKey: string;
  availableSubjects: string[];
  onCreateMission: (payload: {
    title: string;
    waves: QuestionMissionWaveDraft[];
  }) => void;
  onDeleteMission: (missionId: string) => void;
  onClearCompleted: () => void;
  onToggleMissionDone: (missionId: string) => void;
  onToggleWaveDone: (missionId: string, waveId: string) => void;
  onToggleWaveWaiting: (missionId: string, waveId: string) => void;
  onToggleQuestionSlot: (missionId: string, waveId: string, slotIndex: number) => void;
  onAdvanceAnswered: (missionId: string, waveId: string, delta: number) => void;
  onUpdateWaveTarget: (missionId: string, waveId: string, nextTarget: number) => void;
  onAddWaveToMission: (missionId: string, draft: QuestionMissionWaveDraft) => void;
  onRemoveWaveFromMission: (missionId: string, waveId: string) => void;
  onAddWaveNote: (missionId: string, waveId: string, text: string) => void;
  onCycleWaveNote: (missionId: string, waveId: string, noteId: string) => void;
  onRemoveWaveNote: (missionId: string, waveId: string, noteId: string) => void;
  onSaveTemplate: (name: string, items: QuestionMissionTemplateItem[]) => void;
  onApplyTemplate: (template: QuestionMissionTemplate) => void;
  onDeleteTemplate: (templateId: string) => void;
  onUseStarterTemplate: (
    starter: StarterQuestionTemplateSuggestion,
    alsoSave: boolean
  ) => void;
}

const CUSTOM_SUBJECT_VALUE = '__custom__';
const MAX_INLINE_CHECKBOXES = 10;

function validateDraftStep(
  row: DraftStepRow
): { draft: QuestionMissionWaveDraft; error: null } | { draft: null; error: string } {
  const subject = row.useCustom ? row.customSubject.trim() : row.subject.trim();
  if (!subject) {
    return { draft: null, error: 'Please type a subject name.' };
  }
  const count = parseQuestionCountDraft(row.countText);
  if (count === null) {
    return {
      draft: null,
      error: `Enter a whole number from 1 to ${QUESTION_MISSION_LIMITS.MAX_TARGET_COUNT}.`,
    };
  }
  const label = row.label.trim();
  return {
    draft: label ? { subject, targetCount: count, label } : { subject, targetCount: count },
    error: null,
  };
}

function getNoteStatusLabel(status: QuestionNoteStatus): string {
  if (status === 'answered') return 'Done';
  if (status === 'sent') return 'Waiting';
  return 'To send';
}

function QuestionCountBoxes({
  missionId,
  wave,
  onToggleQuestionSlot,
  onAdvanceAnswered,
}: {
  missionId: string;
  wave: QuestionMissionWave;
  onToggleQuestionSlot: (missionId: string, waveId: string, slotIndex: number) => void;
  onAdvanceAnswered: (missionId: string, waveId: string, delta: number) => void;
}) {
  if (wave.targetCount <= 1) return null;

  if (wave.targetCount > MAX_INLINE_CHECKBOXES) {
    return (
      <div className="mt-1.5 inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onAdvanceAnswered(missionId, wave.id, -1)}
          disabled={wave.answeredCount <= 0}
          aria-label={`Decrease completed count for ${wave.subject}`}
          className="w-6 h-6 inline-flex items-center justify-center rounded border border-slate-200 dark:border-[#2A3352] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#171E36] disabled:opacity-40 disabled:pointer-events-none transition-colors"
        >
          <Minus className="w-3 h-3" aria-hidden="true" />
        </button>
        <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 min-w-[44px] text-center">
          {wave.answeredCount}/{wave.targetCount}
        </span>
        <button
          type="button"
          onClick={() => onAdvanceAnswered(missionId, wave.id, 1)}
          disabled={wave.answeredCount >= wave.targetCount}
          aria-label={`Increase completed count for ${wave.subject}`}
          className="w-6 h-6 inline-flex items-center justify-center rounded border border-slate-200 dark:border-[#2A3352] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#171E36] disabled:opacity-40 disabled:pointer-events-none transition-colors"
        >
          <Plus className="w-3 h-3" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div
      className="mt-1.5 flex flex-wrap items-center gap-1.5"
      role="group"
      aria-label={`${wave.subject} question checkboxes`}
    >
      {Array.from({ length: wave.targetCount }, (_, idx) => {
        const isDone = idx < wave.answeredCount;
        const isWaiting = !isDone && idx < wave.sentCount;
        return (
          <button
            key={idx}
            type="button"
            role="checkbox"
            aria-checked={isDone}
            aria-label={`Question ${idx + 1} of ${wave.targetCount} for ${wave.subject}${isDone ? ', done' : isWaiting ? ', waiting for answer' : ''}`}
            title={
              isDone
                ? `Q${idx + 1} done — click to uncheck`
                : isWaiting
                  ? `Q${idx + 1} waiting — click to mark done`
                  : `Q${idx + 1} — click to mark done`
            }
            onClick={() => onToggleQuestionSlot(missionId, wave.id, idx)}
            className={`w-5 h-5 rounded-[4px] border inline-flex items-center justify-center transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-500 ${
              isDone
                ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-500'
                : isWaiting
                  ? 'bg-amber-500/15 border-amber-500/60 text-amber-600 dark:text-amber-400 hover:border-emerald-500/70'
                  : 'border-slate-300 dark:border-[#2E3856] hover:border-emerald-500/70 bg-transparent'
            }`}
          >
            {isDone ? (
              <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />
            ) : isWaiting ? (
              <Clock className="w-2.5 h-2.5" aria-hidden="true" />
            ) : null}
          </button>
        );
      })}
      <span className="ml-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
        {wave.answeredCount}/{wave.targetCount}
      </span>
    </div>
  );
}

function StepNotesPanel({
  missionId,
  wave,
  draftText,
  onDraftChange,
  onAddWaveNote,
  onCycleWaveNote,
  onRemoveWaveNote,
}: {
  missionId: string;
  wave: QuestionMissionWave;
  draftText: string;
  onDraftChange: (value: string) => void;
  onAddWaveNote: (missionId: string, waveId: string, text: string) => void;
  onCycleWaveNote: (missionId: string, waveId: string, noteId: string) => void;
  onRemoveWaveNote: (missionId: string, waveId: string, noteId: string) => void;
}) {
  const notes = wave.notes ?? [];
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftText.trim();
    if (!trimmed) return;
    onAddWaveNote(missionId, wave.id, trimmed);
    onDraftChange('');
  };

  return (
    <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-[#1A2036] space-y-2">
      {notes.length > 0 && (
        <ul className="space-y-1.5">
          {notes.map((note) => (
            <li key={note.id} className="flex items-start justify-between gap-2 text-xs">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onCycleWaveNote(missionId, wave.id, note.id)}
                  title="Click to cycle: To send → Waiting → Done"
                  className={`mt-0.5 px-1.5 py-0.5 text-[10px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                    note.status === 'answered'
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                      : note.status === 'sent'
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                        : 'bg-slate-50 dark:bg-[#13192C] border-slate-200 dark:border-[#262F4D] text-slate-600 dark:text-slate-300 hover:border-violet-500/50'
                  }`}
                >
                  {getNoteStatusLabel(note.status)}
                </button>
                <span
                  dir="auto"
                  className={`break-words leading-relaxed ${
                    note.status === 'answered'
                      ? 'line-through text-slate-400 dark:text-slate-500'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {note.text}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onRemoveWaveNote(missionId, wave.id, note.id)}
                aria-label="Remove question note"
                className="p-0.5 text-slate-400 hover:text-rose-500 rounded shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          type="text"
          dir="auto"
          value={draftText}
          onChange={(e) => onDraftChange(e.target.value)}
          maxLength={QUESTION_MISSION_LIMITS.MAX_NOTE_LEN}
          placeholder="Write a specific question (optional)..."
          aria-label={`Add note for ${wave.subject}`}
          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
        />
        <button
          type="submit"
          disabled={!draftText.trim()}
          className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-[#242B45] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#171E36] disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap shrink-0"
        >
          Add note
        </button>
      </form>
    </div>
  );
}

function TargetCountInlineEditor({
  wave,
  onCommit,
  ariaLabel,
  compact = false,
}: {
  wave: QuestionMissionWave;
  onCommit: (nextTarget: number) => void;
  ariaLabel: string;
  compact?: boolean;
}) {
  const [draft, setDraft] = useState(() => String(wave.targetCount));
  const [focused, setFocused] = useState(false);

  const displayed = focused ? draft : String(wave.targetCount);

  const commit = () => {
    setFocused(false);
    const parsed = parseQuestionCountDraft(draft);
    if (parsed !== null && parsed !== wave.targetCount) {
      onCommit(parsed);
    }
    setDraft(String(parsed ?? wave.targetCount));
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={displayed}
      onFocus={() => {
        setDraft(String(wave.targetCount));
        setFocused(true);
      }}
      onChange={(e) => {
        const cleaned = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
        setDraft(cleaned);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(String(wave.targetCount));
          setFocused(false);
          e.currentTarget.blur();
        }
      }}
      aria-label={ariaLabel}
      className={
        compact
          ? 'w-12 px-1.5 py-0.5 text-[11px] font-mono tabular-nums text-center rounded bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500'
          : 'w-16 px-2 py-1 text-xs font-mono tabular-nums text-center rounded-md bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500'
      }
    />
  );
}

function WaitingToggleButton({
  isWaiting,
  onClick,
  compact = false,
}: {
  isWaiting: boolean;
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isWaiting}
      title={isWaiting ? 'Switch back to active' : 'Mark as sent (waiting for reply)'}
      className={`inline-flex items-center gap-1 rounded-md border font-medium transition-colors whitespace-nowrap shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-1 text-[11px]'
      } ${
        isWaiting
          ? 'bg-amber-500/15 border-amber-500/45 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
          : 'border-slate-200 dark:border-[#242B45] text-slate-600 dark:text-slate-300 hover:border-amber-500/45 hover:text-amber-700 dark:hover:text-amber-300'
      }`}
    >
      {isWaiting ? (
        <>
          <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Waiting</span>
        </>
      ) : (
        <>
          <Send className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">{compact ? 'Sent' : 'Mark sent'}</span>
        </>
      )}
    </button>
  );
}

export function QuestionMissionsView({
  missions,
  templates,
  todayDateKey,
  availableSubjects,
  onCreateMission,
  onDeleteMission,
  onClearCompleted,
  onToggleMissionDone,
  onToggleWaveDone,
  onToggleWaveWaiting,
  onToggleQuestionSlot,
  onAdvanceAnswered,
  onUpdateWaveTarget,
  onAddWaveToMission,
  onRemoveWaveFromMission,
  onAddWaveNote,
  onCycleWaveNote,
  onRemoveWaveNote,
  onSaveTemplate,
  onApplyTemplate,
  onDeleteTemplate,
  onUseStarterTemplate,
}: QuestionMissionsViewProps) {
  const keyCounterRef = useRef(1);
  const nextKey = (prefix: string) => {
    keyCounterRef.current += 1;
    return `${prefix}_${keyCounterRef.current}`;
  };

  const defaultSubject = availableSubjects[0] ?? 'Mathematics';

  const makeBlankStep = (subject = defaultSubject, countText = '2'): DraftStepRow => ({
    key: nextKey('step'),
    subject: availableSubjects.includes(subject) ? subject : defaultSubject,
    customSubject: '',
    useCustom: false,
    countText,
    label: '',
  });

  // Quick-add form
  const [quickSteps, setQuickSteps] = useState<DraftStepRow[]>(() => [
    {
      key: 'step_init_1',
      subject: availableSubjects[0] ?? 'Mathematics',
      customSubject: '',
      useCustom: false,
      countText: '2',
      label: '',
    },
  ]);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);

  // List filter & visibility
  const [filter, setFilter] = useState<MissionFilter>('all');
  const [showDoneSection, setShowDoneSection] = useState(true);

  // Per-row inline controls
  const [openNotesWaveIds, setOpenNotesWaveIds] = useState<Record<string, boolean>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [expandedMenuMissionId, setExpandedMenuMissionId] = useState<string | null>(null);
  const [editingMissionId, setEditingMissionId] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [editNewStep, setEditNewStep] = useState<DraftStepRow>(() => ({
    key: 'edit_step_init',
    subject: availableSubjects[0] ?? 'Mathematics',
    customSubject: '',
    useCustom: false,
    countText: '2',
    label: '',
  }));

  // Templates state (compact bar; opens builder or save prompt when requested)
  const [templatesOpen, setTemplatesOpen] = useState(() => templates.length === 0 || missions.length === 0);
  const [templateBuilderOpen, setTemplateBuilderOpen] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [templateMissions, setTemplateMissions] = useState<DraftTemplateMissionRow[]>([]);
  const [savePrompt, setSavePrompt] = useState<{
    name: string;
    items: QuestionMissionTemplateItem[];
    heading: string;
  } | null>(null);

  const summary = useMemo(
    () => computeQuestionMissionsSummary(missions, todayDateKey),
    [missions, todayDateKey]
  );

  const sortedMissions = useMemo(
    () => getVisibleMissionsForDay(missions, todayDateKey),
    [missions, todayDateKey]
  );

  const activeMissions = useMemo(
    () => sortedMissions.filter((m) => !isMissionCompleted(m)),
    [sortedMissions]
  );

  const waitingMissions = useMemo(
    () => activeMissions.filter((m) => hasWaitingForAnswer(m)),
    [activeMissions]
  );

  const completedMissions = useMemo(
    () => sortedMissions.filter((m) => isMissionCompleted(m)),
    [sortedMissions]
  );

  const isMultiStepDraft = quickSteps.length > 1;

  const updateQuickStep = (key: string, patch: Partial<DraftStepRow>) => {
    setQuickError(null);
    setQuickSteps((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const handleAddQuickStep = () => {
    if (quickSteps.length >= QUESTION_MISSION_LIMITS.MAX_WAVES_PER_MISSION) return;
    setQuickError(null);
    const last = quickSteps[quickSteps.length - 1];
    setQuickSteps((prev) => [...prev, makeBlankStep(last?.subject ?? defaultSubject, '2')]);
  };

  const handleRemoveQuickStep = (key: string) => {
    setQuickError(null);
    setQuickSteps((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.key !== key)));
  };

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const waves: QuestionMissionWaveDraft[] = [];
    for (let i = 0; i < quickSteps.length; i++) {
      const checked = validateDraftStep(quickSteps[i]);
      if (checked.error || !checked.draft) {
        setQuickError(isMultiStepDraft ? `Step ${i + 1}: ${checked.error}` : checked.error);
        return;
      }
      waves.push(checked.draft);
    }
    setQuickError(null);
    onCreateMission({
      title: isMultiStepDraft ? quickTitle.trim() : '',
      waves,
    });
    const nextSubject = quickSteps[0]?.useCustom ? defaultSubject : quickSteps[0]?.subject ?? defaultSubject;
    setQuickSteps([makeBlankStep(nextSubject, '2')]);
    setQuickTitle('');
    if (filter === 'completed' || filter === 'waiting') {
      setFilter('all');
    }
  };

  const handleAddStepInEdit = (missionId: string) => {
    const checked = validateDraftStep(editNewStep);
    if (checked.error || !checked.draft) {
      setEditError(checked.error);
      return;
    }
    setEditError(null);
    onAddWaveToMission(missionId, checked.draft);
    setEditNewStep(makeBlankStep(editNewStep.subject, '2'));
  };

  const toggleNotesForWave = (waveId: string) => {
    setOpenNotesWaveIds((prev) => ({ ...prev, [waveId]: !prev[waveId] }));
  };

  const openSaveSingleMissionTemplate = (mission: QuestionMission) => {
    setTemplatesOpen(true);
    setTemplateBuilderOpen(false);
    setTemplateError(null);
    setExpandedMenuMissionId(null);
    setSavePrompt({
      heading: `Save "${mission.title}" as template`,
      name: mission.title,
      items: [
        {
          title: mission.title,
          waves: mission.waves.map((w) => ({
            subject: w.subject,
            targetCount: w.targetCount,
            ...(w.label ? { label: w.label } : {}),
          })),
        },
      ],
    });
  };

  const openSaveActiveAsTemplate = () => {
    if (activeMissions.length === 0) return;
    setTemplatesOpen(true);
    setTemplateBuilderOpen(false);
    setTemplateError(null);
    setSavePrompt({
      heading: `Save ${activeMissions.length} active ${activeMissions.length === 1 ? 'mission' : 'missions'} as template`,
      name: '',
      items: activeMissions.slice(0, QUESTION_MISSION_LIMITS.MAX_MISSIONS_PER_TEMPLATE).map((m) => ({
        title: m.title,
        waves: m.waves.map((w) => ({
          subject: w.subject,
          targetCount: w.targetCount,
          ...(w.label ? { label: w.label } : {}),
        })),
      })),
    });
  };

  const handleConfirmSavePrompt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!savePrompt || !savePrompt.name.trim()) return;
    onSaveTemplate(savePrompt.name.trim(), savePrompt.items);
    setSavePrompt(null);
  };

  const openNewTemplateBuilder = () => {
    setTemplatesOpen(true);
    setSavePrompt(null);
    setTemplateError(null);
    if (!templateBuilderOpen) {
      setTemplateName('');
      setTemplateMissions([
        {
          key: nextKey('tm'),
          title: '',
          steps: [makeBlankStep(defaultSubject, '2')],
        },
      ]);
      setTemplateBuilderOpen(true);
    } else {
      setTemplateBuilderOpen(false);
    }
  };

  const handleSaveNewTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = templateName.trim();
    if (!cleanName) {
      setTemplateError('Please enter a template name.');
      return;
    }
    const items: QuestionMissionTemplateItem[] = [];
    for (let mIdx = 0; mIdx < templateMissions.length; mIdx++) {
      const tm = templateMissions[mIdx];
      const waves: QuestionMissionWaveDraft[] = [];
      for (let sIdx = 0; sIdx < tm.steps.length; sIdx++) {
        const checked = validateDraftStep(tm.steps[sIdx]);
        if (checked.error || !checked.draft) {
          setTemplateError(`Mission ${mIdx + 1}, Step ${sIdx + 1}: ${checked.error}`);
          return;
        }
        waves.push(checked.draft);
      }
      items.push({ title: tm.title.trim(), waves });
    }
    if (items.length === 0) return;
    setTemplateError(null);
    onSaveTemplate(cleanName, items);
    setTemplateBuilderOpen(false);
    setTemplateName('');
    setTemplateMissions([]);
  };

  const renderSubjectSelect = (
    row: DraftStepRow,
    onChange: (patch: Partial<DraftStepRow>) => void,
    ariaLabel: string
  ) => (
    <div className="flex items-center gap-1.5 min-w-0">
      <select
        value={row.useCustom ? CUSTOM_SUBJECT_VALUE : row.subject}
        onChange={(e) => {
          const val = e.target.value;
          onChange(val === CUSTOM_SUBJECT_VALUE ? { useCustom: true } : { useCustom: false, subject: val });
        }}
        aria-label={ariaLabel}
        className="px-2.5 py-2 text-xs sm:text-sm rounded-lg bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500 min-w-[116px] max-w-[168px]"
      >
        {availableSubjects.map((subj) => (
          <option key={subj} value={subj}>
            {subj}
          </option>
        ))}
        <option value={CUSTOM_SUBJECT_VALUE}>Custom...</option>
      </select>
      {row.useCustom && (
        <input
          type="text"
          dir="auto"
          value={row.customSubject}
          onChange={(e) => onChange({ customSubject: e.target.value })}
          placeholder="Subject"
          aria-label="Custom subject name"
          className="w-28 px-2.5 py-2 text-xs sm:text-sm rounded-lg bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
        />
      )}
    </div>
  );

  const renderAddStepInline = (missionId: string) => (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {renderSubjectSelect(
          editNewStep,
          (patch) => {
            setEditError(null);
            setEditNewStep((prev) => ({ ...prev, ...patch }));
          },
          'New step subject'
        )}
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={editNewStep.countText}
          onChange={(e) => {
            setEditError(null);
            setEditNewStep((prev) => ({
              ...prev,
              countText: e.target.value.replace(/[^\d]/g, '').slice(0, 3),
            }));
          }}
          aria-label="New step question count"
          className="w-14 px-2 py-1.5 text-xs font-mono tabular-nums text-center rounded-lg bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500"
        />
        <input
          type="text"
          dir="auto"
          value={editNewStep.label}
          onChange={(e) => setEditNewStep((prev) => ({ ...prev, label: e.target.value }))}
          placeholder="Label (optional)"
          aria-label="New step label"
          className="w-32 px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
        />
        <button
          type="button"
          onClick={() => handleAddStepInEdit(missionId)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-500 rounded-md whitespace-nowrap shrink-0"
        >
          <Plus className="w-3 h-3" aria-hidden="true" />
          <span>Add step</span>
        </button>
      </div>
      {editError && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {editError}
        </p>
      )}
    </div>
  );

  const renderMissionMenuBar = (mission: QuestionMission, isEditing: boolean) => (
    <div className="mt-2 pt-2 border-t border-slate-100 dark:border-[#1A2036] flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => {
          setEditError(null);
          setEditingMissionId(isEditing ? null : mission.id);
        }}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
          isEditing
            ? 'bg-violet-500/10 border-violet-500/40 text-violet-700 dark:text-violet-300'
            : 'border-slate-200 dark:border-[#242B45] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#171E36]'
        }`}
      >
        <Pencil className="w-3 h-3" aria-hidden="true" />
        <span>{isEditing ? 'Done editing' : 'Edit'}</span>
      </button>
      <button
        type="button"
        onClick={() => openSaveSingleMissionTemplate(mission)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-[#242B45] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#171E36] transition-colors whitespace-nowrap shrink-0"
      >
        <BookmarkPlus className="w-3 h-3" aria-hidden="true" />
        <span>Save as template</span>
      </button>
      <ConfirmDeleteButton
        onConfirm={() => {
          setExpandedMenuMissionId(null);
          onDeleteMission(mission.id);
        }}
        ariaLabel={`Delete ${mission.title}`}
        label="Delete"
        compact
        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-[#242B45] text-slate-500 dark:text-slate-400 hover:text-rose-500 hover:border-rose-500/40 hover:bg-rose-500/10 transition-colors whitespace-nowrap shrink-0"
      />
    </div>
  );

  const renderMissionRow = (mission: QuestionMission) => {
    const done = isMissionCompleted(mission);
    const menuOpen = expandedMenuMissionId === mission.id;
    const isEditing = editingMissionId === mission.id;
    const ageLabel = formatMissionAgeLabel(
      mission.dateKey,
      todayDateKey,
      mission.carriedOverFromDateKey
    );
    const isOlderUnfinished = !done && getMissionOriginDateKey(mission) < todayDateKey;
    const isSingle = mission.waves.length === 1;
    const firstWave = mission.waves[0];
    const totals = getMissionTotals(mission);
    const singleStatus = getWaveStatus(mission, 0);
    const singleWaiting = singleStatus === 'waiting';
    const singleNotesCount = firstWave?.notes?.length ?? 0;
    const singleNotesOpen = firstWave ? Boolean(openNotesWaveIds[firstWave.id]) : false;
    const { Icon: SubjectIcon, color: subjectColor } = getSubjectIcon(firstWave?.subject ?? 'General');

    return (
      <li
        key={mission.id}
        className={`px-4 sm:px-5 py-3.5 transition-colors ${
          done ? 'bg-slate-50/40 dark:bg-[#0B0F1A]' : 'hover:bg-slate-50/60 dark:hover:bg-[#111629]/60'
        }`}
      >
        <div className="flex items-start gap-3">
          <button
            type="button"
            role="checkbox"
            aria-checked={
              done
                ? true
                : !isSingle && (totals.completedWaves > 0 || totals.answered > 0)
                  ? 'mixed'
                  : false
            }
            aria-label={
              isSingle
                ? `Mark "${mission.title}" ${done ? 'not done' : 'done'}`
                : `Mark all steps of "${mission.title}" ${done ? 'not done' : 'done'}`
            }
            onClick={() => onToggleMissionDone(mission.id)}
            className={`mt-0.5 w-5 h-5 rounded-md border inline-flex items-center justify-center shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-500 ${
              done
                ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-500'
                : 'border-slate-300 dark:border-[#323C5C] hover:border-emerald-500 bg-transparent'
            }`}
          >
            {done && <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  {isSingle && (
                    <SubjectIcon
                      className={`w-4 h-4 shrink-0 ${done ? 'text-slate-400 dark:text-slate-500' : subjectColor}`}
                      aria-hidden="true"
                    />
                  )}
                  <span
                    dir="auto"
                    className={`text-sm break-words ${
                      isSingle ? 'font-medium' : 'font-semibold'
                    } ${
                      done
                        ? 'line-through text-slate-400 dark:text-slate-500'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {mission.title}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {isSingle ? (
                    <span>
                      {firstWave.targetCount} {firstWave.targetCount === 1 ? 'question' : 'questions'}
                    </span>
                  ) : (
                    <span>
                      {totals.completedWaves}/{totals.totalWaves} steps
                    </span>
                  )}
                  <span aria-hidden="true"> · </span>
                  <span className={isOlderUnfinished ? 'text-amber-600 dark:text-amber-400 font-medium' : ''}>
                    {ageLabel}
                  </span>
                  {!done && (isSingle ? singleWaiting : totals.waiting > 0) && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="text-amber-600 dark:text-amber-400 font-medium">
                        {isSingle ? 'Waiting for reply' : `${totals.waiting} waiting`}
                      </span>
                    </>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isSingle && !done && firstWave && (
                  <WaitingToggleButton
                    isWaiting={singleWaiting}
                    onClick={() => onToggleWaveWaiting(mission.id, firstWave.id)}
                  />
                )}
                {isSingle && firstWave && (
                  <button
                    type="button"
                    onClick={() => toggleNotesForWave(firstWave.id)}
                    aria-expanded={singleNotesOpen}
                    aria-label={`Notes for ${mission.title}`}
                    title="Notes"
                    className={`inline-flex items-center gap-1 p-1.5 text-xs rounded-md transition-colors ${
                      singleNotesOpen || singleNotesCount > 0
                        ? 'text-violet-600 dark:text-violet-400 bg-violet-500/10'
                        : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#171E36]'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    {singleNotesCount > 0 && (
                      <span className="font-mono text-[10px] tabular-nums">{singleNotesCount}</span>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (menuOpen) {
                      setExpandedMenuMissionId(null);
                      if (isEditing) setEditingMissionId(null);
                    } else {
                      setExpandedMenuMissionId(mission.id);
                    }
                  }}
                  aria-expanded={menuOpen}
                  aria-label={`More actions for ${mission.title}`}
                  title="Edit, save template, or delete"
                  className={`p-1.5 rounded-md transition-colors ${
                    menuOpen || isEditing
                      ? 'text-violet-600 dark:text-violet-400 bg-violet-500/10'
                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#171E36]'
                  }`}
                >
                  <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {isSingle && firstWave && (
              <>
                <QuestionCountBoxes
                  missionId={mission.id}
                  wave={firstWave}
                  onToggleQuestionSlot={onToggleQuestionSlot}
                  onAdvanceAnswered={onAdvanceAnswered}
                />
                {singleNotesOpen && (
                  <StepNotesPanel
                    missionId={mission.id}
                    wave={firstWave}
                    draftText={noteDrafts[firstWave.id] ?? ''}
                    onDraftChange={(val) =>
                      setNoteDrafts((prev) => ({ ...prev, [firstWave.id]: val }))
                    }
                    onAddWaveNote={onAddWaveNote}
                    onCycleWaveNote={onCycleWaveNote}
                    onRemoveWaveNote={onRemoveWaveNote}
                  />
                )}
              </>
            )}

            {!isSingle && (
              <ol className="mt-2.5 ml-0.5 pl-3.5 border-l border-slate-200 dark:border-[#222944] space-y-2.5">
                {mission.waves.map((wave, idx) => {
                  const status = getWaveStatus(mission, idx);
                  const stepDone = status === 'completed';
                  const stepWaiting = status === 'waiting';
                  const { Icon: StepIcon, color: stepColor } = getSubjectIcon(wave.subject);
                  const notesCount = wave.notes?.length ?? 0;
                  const notesOpen = Boolean(openNotesWaveIds[wave.id]);

                  return (
                    <li key={wave.id} className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={stepDone}
                            aria-label={`Step ${idx + 1}: ${wave.targetCount} ${wave.subject}${stepDone ? ', done' : ''}`}
                            onClick={() => onToggleWaveDone(mission.id, wave.id)}
                            className={`mt-0.5 w-[18px] h-[18px] rounded-[4px] border inline-flex items-center justify-center shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-500 ${
                              stepDone
                                ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-500'
                                : 'border-slate-300 dark:border-[#323C5C] hover:border-emerald-500 bg-transparent'
                            }`}
                          >
                            {stepDone && <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />}
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap text-xs sm:text-sm">
                              <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                                {idx + 1}.
                              </span>
                              <StepIcon
                                className={`w-3.5 h-3.5 shrink-0 ${stepDone ? 'text-slate-400 dark:text-slate-500' : stepColor}`}
                                aria-hidden="true"
                              />
                              <span
                                className={`font-medium ${
                                  stepDone
                                    ? 'line-through text-slate-400 dark:text-slate-500'
                                    : 'text-slate-800 dark:text-slate-100'
                                }`}
                              >
                                {wave.targetCount} {wave.subject}
                              </span>
                              {wave.label && (
                                <span
                                  dir="auto"
                                  className={`text-xs ${
                                    stepDone
                                      ? 'line-through text-slate-400 dark:text-slate-500'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  · {wave.label}
                                </span>
                              )}
                              {stepWaiting && !stepDone && (
                                <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                                  · Waiting
                                </span>
                              )}
                            </div>

                            <QuestionCountBoxes
                              missionId={mission.id}
                              wave={wave}
                              onToggleQuestionSlot={onToggleQuestionSlot}
                              onAdvanceAnswered={onAdvanceAnswered}
                            />

                            {notesOpen && (
                              <StepNotesPanel
                                missionId={mission.id}
                                wave={wave}
                                draftText={noteDrafts[wave.id] ?? ''}
                                onDraftChange={(val) =>
                                  setNoteDrafts((prev) => ({ ...prev, [wave.id]: val }))
                                }
                                onAddWaveNote={onAddWaveNote}
                                onCycleWaveNote={onCycleWaveNote}
                                onRemoveWaveNote={onRemoveWaveNote}
                              />
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {isEditing && (
                            <TargetCountInlineEditor
                              wave={wave}
                              compact
                              ariaLabel={`Target count for step ${idx + 1}`}
                              onCommit={(val) => onUpdateWaveTarget(mission.id, wave.id, val)}
                            />
                          )}
                          {!stepDone && (
                            <WaitingToggleButton
                              compact
                              isWaiting={stepWaiting}
                              onClick={() => onToggleWaveWaiting(mission.id, wave.id)}
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => toggleNotesForWave(wave.id)}
                            aria-expanded={notesOpen}
                            aria-label={`Notes for step ${idx + 1}`}
                            className={`inline-flex items-center gap-0.5 p-1 rounded transition-colors ${
                              notesOpen || notesCount > 0
                                ? 'text-violet-600 dark:text-violet-400 bg-violet-500/10'
                                : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                            }`}
                          >
                            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                            {notesCount > 0 && (
                              <span className="font-mono text-[10px] tabular-nums">{notesCount}</span>
                            )}
                          </button>
                          {isEditing && mission.waves.length > 1 && (
                            <button
                              type="button"
                              onClick={() => onRemoveWaveFromMission(mission.id, wave.id)}
                              aria-label={`Remove step ${idx + 1}`}
                              className="p-1 text-slate-400 hover:text-rose-500 rounded"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            {(menuOpen || isEditing) && renderMissionMenuBar(mission, isEditing)}

            {isEditing && (
              <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-[#1A2036] space-y-2.5">
                {isSingle && firstWave && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      Questions count:
                    </span>
                    <TargetCountInlineEditor
                      wave={firstWave}
                      ariaLabel={`Target count for ${mission.title}`}
                      onCommit={(val) => onUpdateWaveTarget(mission.id, firstWave.id, val)}
                    />
                  </div>
                )}
                {mission.waves.length < QUESTION_MISSION_LIMITS.MAX_WAVES_PER_MISSION && (
                  <div className="space-y-1">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Add another step:</p>
                    {renderAddStepInline(mission.id)}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </li>
    );
  };

  const renderDoneHeader = (compactTop = false) => (
    <div
      className={`px-4 sm:px-5 py-2.5 bg-slate-50/70 dark:bg-[#0B0F1A] flex items-center justify-between gap-2 ${
        compactTop ? 'border-b border-slate-100 dark:border-[#1A2036]' : ''
      }`}
    >
      {compactTop ? (
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          {completedMissions.length} done
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setShowDoneSection((prev) => !prev)}
          aria-expanded={showDoneSection}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
        >
          {showDoneSection ? (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span className="tabular-nums">Done ({completedMissions.length})</span>
        </button>
      )}
      <ConfirmDeleteButton
        onConfirm={onClearCompleted}
        ariaLabel="Clear all completed question missions"
        label="Clear done"
        confirmLabel="Clear all"
        compact
        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-md transition-colors whitespace-nowrap shrink-0"
      />
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Main checklist panel first so your list is front and center */}
      <section
        aria-label="Question missions checklist"
        className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl overflow-hidden"
      >
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-[#1A2036] space-y-3.5">
          {/* Quiet summary + filter tabs */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              <span className={summary.activeMissions > 0 ? 'text-slate-900 dark:text-slate-100 font-semibold' : ''}>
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
              {summary.olderUnfinishedCount > 0 && (
                <span className="text-amber-600 dark:text-amber-400">
                  {' · '}
                  {summary.olderUnfinishedCount} older
                </span>
              )}
            </p>

            <div
              role="tablist"
              aria-label="Filter question missions"
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#13182B] border border-slate-200/70 dark:border-[#202740]"
            >
              {(
                [
                  { id: 'all', label: 'All', count: summary.totalMissions },
                  { id: 'active', label: 'Active', count: summary.activeMissions },
                  { id: 'waiting', label: 'Waiting', count: summary.waitingMissions },
                  { id: 'completed', label: 'Done', count: summary.completedMissions },
                ] as const
              ).map((tab) => {
                const selected = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setFilter(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                      selected
                        ? 'bg-white dark:bg-[#1B223C] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                    {tab.count > 0 && (
                      <span className="ml-1 font-mono text-[10px] opacity-75">{tab.count}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Simple quick add */}
          <form onSubmit={handleQuickAddSubmit} className="space-y-2.5">
            {isMultiStepDraft && (
              <input
                type="text"
                dir="auto"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                maxLength={QUESTION_MISSION_LIMITS.MAX_TITLE_LEN}
                placeholder="Optional mission title"
                aria-label="Mission title"
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
              />
            )}

            <div className="space-y-2">
              {quickSteps.map((step, idx) => (
                <div key={step.key} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  {isMultiStepDraft && (
                    <span className="font-mono text-xs tabular-nums text-slate-400 w-4 shrink-0">
                      {idx + 1}.
                    </span>
                  )}
                  {renderSubjectSelect(
                    step,
                    (patch) => updateQuickStep(step.key, patch),
                    isMultiStepDraft ? `Step ${idx + 1} subject` : 'Subject'
                  )}
                  <div className="relative inline-flex items-center shrink-0">
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={step.countText}
                      onChange={(e) =>
                        updateQuickStep(step.key, {
                          countText: e.target.value.replace(/[^\d]/g, '').slice(0, 3),
                        })
                      }
                      aria-label={isMultiStepDraft ? `Step ${idx + 1} question count` : 'Number of questions'}
                      className="w-16 pl-2.5 pr-6 py-2 text-xs sm:text-sm font-mono tabular-nums text-center rounded-lg bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute right-2 text-[10px] font-mono text-slate-400"
                    >
                      q
                    </span>
                  </div>
                  <input
                    type="text"
                    dir="auto"
                    value={step.label}
                    onChange={(e) => updateQuickStep(step.key, { label: e.target.value })}
                    maxLength={QUESTION_MISSION_LIMITS.MAX_WAVE_LABEL_LEN}
                    placeholder={isMultiStepDraft ? 'Optional label' : 'Optional note (e.g. Ch. 2)'}
                    aria-label={isMultiStepDraft ? `Step ${idx + 1} label` : 'Optional note or label'}
                    className="flex-1 min-w-[140px] px-3 py-2 text-xs sm:text-sm rounded-lg bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
                  />
                  {isMultiStepDraft ? (
                    <button
                      type="button"
                      onClick={() => handleRemoveQuickStep(step.key)}
                      aria-label={`Remove step ${idx + 1}`}
                      className="p-2 text-slate-400 hover:text-rose-500 rounded-lg shrink-0"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>Add</span>
                    </button>
                  )}
                </div>
              ))}
            </div>

            {quickError && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                {quickError}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-3 flex-wrap">
                {quickSteps.length < QUESTION_MISSION_LIMITS.MAX_WAVES_PER_MISSION && (
                  <button
                    type="button"
                    onClick={handleAddQuickStep}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add another step</span>
                  </button>
                )}
                {isMultiStepDraft && (
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    All steps stay open — check them off in any order.
                  </span>
                )}
              </div>

              {isMultiStepDraft && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setQuickError(null);
                      setQuickSteps([makeBlankStep(defaultSubject, '2')]);
                      setQuickTitle('');
                    }}
                    className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Reset
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs sm:text-sm font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Add ({quickSteps.length} steps)</span>
                  </button>
                </div>
              )}
            </div>
          </form>
        </div>

        {/* Checklist rows */}
        {filter === 'all' ? (
          summary.totalMissions === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No question missions yet. Add one above or load a template below.
              </p>
            </div>
          ) : (
            <div>
              {activeMissions.length > 0 && (
                <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]" aria-label="Active question missions">
                  {activeMissions.map(renderMissionRow)}
                </ul>
              )}
              {completedMissions.length > 0 && (
                <div className={activeMissions.length > 0 ? 'border-t border-slate-200 dark:border-[#1E243B]' : ''}>
                  {renderDoneHeader(false)}
                  {showDoneSection && (
                    <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]" aria-label="Completed question missions">
                      {completedMissions.map(renderMissionRow)}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )
        ) : filter === 'active' ? (
          activeMissions.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No active question missions right now.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]" aria-label="Active question missions">
              {activeMissions.map(renderMissionRow)}
            </ul>
          )
        ) : filter === 'waiting' ? (
          waitingMissions.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No questions marked as waiting for a reply.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]" aria-label="Waiting question missions">
              {waitingMissions.map(renderMissionRow)}
            </ul>
          )
        ) : completedMissions.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No completed question missions yet.
          </div>
        ) : (
          <div>
            {renderDoneHeader(true)}
            <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]" aria-label="Completed question missions">
              {completedMissions.map(renderMissionRow)}
            </ul>
          </div>
        )}
      </section>

      {/* Quiet collapsible templates strip below the list */}
      <section
        aria-labelledby="question-templates-heading"
        className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl px-4 sm:px-5 py-3"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setTemplatesOpen((prev) => !prev)}
            aria-expanded={templatesOpen}
            className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            {templatesOpen ? (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span id="question-templates-heading">Daily Templates</span>
            {templates.length > 0 && (
              <span className="font-mono text-[11px] font-normal tabular-nums text-slate-400">
                ({templates.length})
              </span>
            )}
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {activeMissions.length > 0 && (
              <button
                type="button"
                onClick={openSaveActiveAsTemplate}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-300 border border-slate-200 dark:border-[#242B45] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save active</span>
              </button>
            )}
            <button
              type="button"
              onClick={openNewTemplateBuilder}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-violet-700 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{templateBuilderOpen ? 'Close' : 'New template'}</span>
            </button>
          </div>
        </div>

        {templatesOpen && (
          <div className="mt-3 space-y-3">
            {templates.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] hover:border-violet-500/50 transition-colors max-w-full"
                  >
                    <button
                      type="button"
                      onClick={() => onApplyTemplate(tpl)}
                      title={`Load "${tpl.name}" onto your list`}
                      className="inline-flex items-center gap-1.5 text-left min-w-0"
                    >
                      <Plus className="w-3.5 h-3.5 text-violet-500 shrink-0" aria-hidden="true" />
                      <span
                        dir="auto"
                        className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate max-w-[160px]"
                      >
                        {tpl.name}
                      </span>
                      <span className="hidden sm:inline text-[11px] text-slate-400 dark:text-slate-500 truncate max-w-[200px]">
                        {formatTemplateSummary(tpl)}
                      </span>
                    </button>
                    <ConfirmDeleteButton
                      onConfirm={() => onDeleteTemplate(tpl.id)}
                      ariaLabel={`Delete template ${tpl.name}`}
                      compact
                    />
                  </div>
                ))}
              </div>
            ) : (
              !templateBuilderOpen &&
              !savePrompt && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
                    Quick starters:
                  </span>
                  {DEFAULT_STARTER_QUESTION_TEMPLATES.map((starter) => (
                    <button
                      key={starter.key}
                      type="button"
                      onClick={() => onUseStarterTemplate(starter, true)}
                      title={`Save and add: ${starter.summary}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] hover:border-violet-500/50 text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      <Plus className="w-3 h-3 text-violet-500 shrink-0" aria-hidden="true" />
                      <span className="font-medium">{starter.name}</span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 hidden sm:inline">
                        {starter.summary}
                      </span>
                    </button>
                  ))}
                </div>
              )
            )}

            {savePrompt && (
              <form
                onSubmit={handleConfirmSavePrompt}
                className="pt-2.5 border-t border-slate-100 dark:border-[#1A2036] flex flex-wrap items-center gap-2"
              >
                <span className="text-xs text-slate-600 dark:text-slate-300">{savePrompt.heading}:</span>
                <input
                  type="text"
                  dir="auto"
                  value={savePrompt.name}
                  onChange={(e) => setSavePrompt({ ...savePrompt, name: e.target.value })}
                  maxLength={QUESTION_MISSION_LIMITS.MAX_TEMPLATE_NAME_LEN}
                  placeholder="Template name (e.g. Weekday)"
                  aria-label="Template name"
                  className="flex-1 min-w-[180px] max-w-xs px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
                />
                <button
                  type="submit"
                  disabled={!savePrompt.name.trim()}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-500 rounded-md disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setSavePrompt(null)}
                  className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </form>
            )}

            {templateBuilderOpen && (
              <form
                onSubmit={handleSaveNewTemplate}
                className="pt-3 border-t border-slate-100 dark:border-[#1A2036] space-y-3"
              >
                <input
                  type="text"
                  dir="auto"
                  value={templateName}
                  onChange={(e) => {
                    setTemplateError(null);
                    setTemplateName(e.target.value);
                  }}
                  maxLength={QUESTION_MISSION_LIMITS.MAX_TEMPLATE_NAME_LEN}
                  placeholder="Template name (e.g. Daily Math & Physics)"
                  aria-label="New template name"
                  className="w-full max-w-sm px-3 py-2 text-xs sm:text-sm rounded-lg bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
                />

                <div className="space-y-2.5">
                  {templateMissions.map((tm, mIdx) => (
                    <div
                      key={tm.key}
                      className="p-3 rounded-lg bg-slate-50/70 dark:bg-[#111629]/70 border border-slate-200/80 dark:border-[#202740] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Mission {mIdx + 1}
                        </span>
                        {tm.steps.length > 1 && (
                          <input
                            type="text"
                            dir="auto"
                            value={tm.title}
                            onChange={(e) =>
                              setTemplateMissions((prev) =>
                                prev.map((row) =>
                                  row.key === tm.key ? { ...row, title: e.target.value } : row
                                )
                              )
                            }
                            placeholder="Optional title"
                            aria-label={`Mission ${mIdx + 1} title`}
                            className="flex-1 max-w-xs px-2 py-1 text-xs rounded bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                          />
                        )}
                        {templateMissions.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setTemplateMissions((prev) => prev.filter((row) => row.key !== tm.key))
                            }
                            aria-label={`Remove mission ${mIdx + 1}`}
                            className="p-1 text-slate-400 hover:text-rose-500 rounded"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {tm.steps.map((step, sIdx) => (
                        <div key={step.key} className="flex flex-wrap items-center gap-2">
                          {tm.steps.length > 1 && (
                            <span className="font-mono text-xs text-slate-400 w-4">{sIdx + 1}.</span>
                          )}
                          {renderSubjectSelect(
                            step,
                            (patch) => {
                              setTemplateError(null);
                              setTemplateMissions((prev) =>
                                prev.map((row) =>
                                  row.key === tm.key
                                    ? {
                                        ...row,
                                        steps: row.steps.map((s) =>
                                          s.key === step.key ? { ...s, ...patch } : s
                                        ),
                                      }
                                    : row
                                )
                              );
                            },
                            `Mission ${mIdx + 1} step ${sIdx + 1} subject`
                          )}
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            value={step.countText}
                            onChange={(e) => {
                              setTemplateError(null);
                              const cleaned = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
                              setTemplateMissions((prev) =>
                                prev.map((row) =>
                                  row.key === tm.key
                                    ? {
                                        ...row,
                                        steps: row.steps.map((s) =>
                                          s.key === step.key ? { ...s, countText: cleaned } : s
                                        ),
                                      }
                                    : row
                                )
                              );
                            }}
                            aria-label={`Mission ${mIdx + 1} step ${sIdx + 1} count`}
                            className="w-16 px-2 py-2 text-xs sm:text-sm font-mono tabular-nums text-center rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500"
                          />
                          <input
                            type="text"
                            dir="auto"
                            value={step.label}
                            onChange={(e) =>
                              setTemplateMissions((prev) =>
                                prev.map((row) =>
                                  row.key === tm.key
                                    ? {
                                        ...row,
                                        steps: row.steps.map((s) =>
                                          s.key === step.key ? { ...s, label: e.target.value } : s
                                        ),
                                      }
                                    : row
                                )
                              )
                            }
                            placeholder="Optional label"
                            aria-label={`Mission ${mIdx + 1} step ${sIdx + 1} label`}
                            className="flex-1 min-w-[130px] px-2.5 py-2 text-xs sm:text-sm rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
                          />
                          {tm.steps.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setTemplateMissions((prev) =>
                                  prev.map((row) =>
                                    row.key === tm.key
                                      ? { ...row, steps: row.steps.filter((s) => s.key !== step.key) }
                                      : row
                                  )
                                )
                              }
                              aria-label={`Remove step ${sIdx + 1}`}
                              className="p-1 text-slate-400 hover:text-rose-500 rounded"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}

                      {tm.steps.length < QUESTION_MISSION_LIMITS.MAX_WAVES_PER_MISSION && (
                        <button
                          type="button"
                          onClick={() =>
                            setTemplateMissions((prev) =>
                              prev.map((row) =>
                                row.key === tm.key
                                  ? { ...row, steps: [...row.steps, makeBlankStep(defaultSubject, '2')] }
                                  : row
                              )
                            )
                          }
                          className="text-[11px] font-medium text-violet-600 dark:text-violet-400 hover:underline"
                        >
                          + Add step
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {templateError && (
                  <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                    {templateError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {templateMissions.length < QUESTION_MISSION_LIMITS.MAX_MISSIONS_PER_TEMPLATE ? (
                    <button
                      type="button"
                      onClick={() =>
                        setTemplateMissions((prev) => [
                          ...prev,
                          {
                            key: nextKey('tm'),
                            title: '',
                            steps: [makeBlankStep(defaultSubject, '2')],
                          },
                        ])
                      }
                      className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400"
                    >
                      + Add another mission
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTemplateError(null);
                        setTemplateBuilderOpen(false);
                      }}
                      className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-md whitespace-nowrap shrink-0"
                    >
                      Save template
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
