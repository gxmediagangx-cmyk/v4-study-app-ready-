'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Ban,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Coffee,
  Eye,
  EyeOff,
  GripVertical,
  Layers,
  LayoutTemplate,
  Link2,
  ListChecks,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Star,
  Target,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { getSubjectIcon } from './subject-icons';
import {
  computeBreakTimerState,
  computeCurrentFocusSplitSec,
  computeSharedStudySessionStats,
  computeStudyBreakdown,
  computeStudyProgressRatio,
  computeStudyTaskTimings,
  computeSubjectTimeStats,
  computeSubtaskFocusBreakdown,
  computeSubtaskStats,
  computeTaskProgress,
  evaluateDurationPerformance,
  formatLiveTimerClock,
  formatSavedStudyDuration,
  getTemplatesForSubject,
  groupTemplatesBySubject,
  isSharedElapsedActive,
  LESSON_SUBTASK_PRESET,
  LIMITS,
  normalizeSubject,
  resolveDisplayedActualMinutes,
  resolveTaskDuration,
  roundMinutesValue,
  sanitizeMinutes,
  sanitizeMultilineTitle,
  SENIOR_3_SUBJECTS,
  splitSecondsToLoggedMinutes,
  type RetainedDeletedTaskTimer,
  type StudyTask,
  type StudyTemplate,
} from '@/lib/daily-tracker';
import { DecimalMinutesInput } from './DecimalMinutesInput';
import { TemplateBoardModal, type TemplateDraftSeed } from './TemplateBoardModal';
import { getBacklogJobDisplayTitle, type BacklogJob } from '@/lib/backlog-domain';
import {
  filterVisibleStudyTasks,
  orderSubjectGroups,
} from '@/lib/study-view-prefs';

const EMPTY_RETAINED_TIMERS: RetainedDeletedTaskTimer[] = [];
const EMPTY_SUBJECT_ORDER: string[] = [];

interface StudyChecklistProps {
  tasks: StudyTask[];
  retainedTaskTimers?: RetainedDeletedTaskTimer[];
  sharedElapsedStartedAt?: number;
  sharedElapsedStoppedAt?: number;
  localFocusPausedAtMs?: number | null;
  templates: StudyTemplate[];
  nextTaskId?: string | null;
  nextSubtaskId?: string | null;
  onSetNextTask?: (taskId: string) => void;
  onDismissNextTask?: (taskId: string) => void;
  onAddTask: (
    title: string,
    subject: string,
    options?: {
      includeLessonSteps?: boolean;
      templateId?: string;
      isBonus?: boolean;
      plannedMinutes?: number;
    }
  ) => void;
  onToggleTask: (id: string) => void;
  onToggleTaskBonus: (id: string) => void;
  onUpdateTaskTitle: (id: string, title: string) => void;
  onUpdateTaskTiming: (
    id: string,
    timing: { plannedMinutes?: number; actualMinutes?: number; targetOnly?: boolean }
  ) => void;
  onDeleteTask: (id: string) => void;
  onStartTaskTimer: (id: string) => void;
  onPauseTaskFocus: (id: string) => void;
  onResumeTaskFocus: (id: string) => void;
  onContinueTaskFocus?: (id: string) => void;
  onStopAndSaveTaskTimer?: (id: string) => void;
  onFinishTaskTimer: (id: string) => void;
  onStopRetainedElapsed?: () => void;
  onResetTaskTimer?: (id: string, mode?: 'watch' | 'time' | 'all') => void;
  onRecordTaskFocusSplit: (taskId: string, subtaskId?: string) => void;
  onRequestMarkSplit?: (taskId: string) => void;
  onRequestEditSplit?: (taskId: string, splitIndex: number) => void;
  onAddSubtask: (
    taskId: string,
    title: string,
    options?: { isBonus?: boolean; plannedMinutes?: number }
  ) => void;
  onUpdateSubtaskTitle: (taskId: string, subtaskId: string, title: string) => void;
  onToggleSubtaskBonus: (taskId: string, subtaskId: string) => void;
  onUpdateSubtaskTiming: (
    taskId: string,
    subtaskId: string,
    timing: { plannedMinutes?: number; actualMinutes?: number; targetOnly?: boolean }
  ) => void;
  onAddLessonSteps: (taskId: string) => void;
  onApplyTemplateToTask: (taskId: string, templateId: string) => void;
  onToggleSubtask: (taskId: string, subtaskId: string) => void;
  onToggleCancelSubtask: (taskId: string, subtaskId: string) => void;
  onDeleteSubtask: (taskId: string, subtaskId: string) => void;
  onReorderTask: (taskId: string, destination: 'up' | 'down' | string) => void;
  onReorderSubtask: (taskId: string, subtaskId: string, destination: 'up' | 'down' | string) => void;
  onSaveTemplate: (payload: {
    id?: string;
    name: string;
    subject: string;
    steps: string[];
    stepPlannedMinutes?: number[];
  }) => Promise<void> | void;
  onDeleteTemplate: (templateId: string) => Promise<void> | void;
  onOpenTemplatesInSettings?: () => void;
  onOpenStopwatch?: (taskId: string) => void;
  onOpenBacklogJob?: (backlogJobId: string) => void;
  backlogJobs?: BacklogJob[];
  onLinkBacklogJob?: (taskId: string, backlogJobId: string | null) => void;
  subjectOrder?: string[];
  showBonusTasks?: boolean;
  onMoveSubject?: (subject: string, direction: 'up' | 'down', visibleSubjects: string[]) => void;
  onToggleShowBonusTasks?: (nextShow: boolean) => void;
  expandedView?: boolean;
}

export function StudyChecklist({
  tasks,
  retainedTaskTimers = EMPTY_RETAINED_TIMERS,
  sharedElapsedStartedAt,
  sharedElapsedStoppedAt,
  localFocusPausedAtMs = null,
  templates,
  nextTaskId = null,
  nextSubtaskId = null,
  onSetNextTask,
  onDismissNextTask,
  onAddTask,
  onToggleTask,
  onToggleTaskBonus,
  onUpdateTaskTitle,
  onUpdateTaskTiming,
  onDeleteTask,
  onStartTaskTimer,
  onPauseTaskFocus,
  onResumeTaskFocus,
  onContinueTaskFocus,
  onStopAndSaveTaskTimer,
  onFinishTaskTimer,
  onStopRetainedElapsed,
  onResetTaskTimer,
  onRecordTaskFocusSplit,
  onRequestMarkSplit,
  onRequestEditSplit,
  onAddSubtask,
  onUpdateSubtaskTitle,
  onToggleSubtaskBonus,
  onUpdateSubtaskTiming,
  onAddLessonSteps,
  onApplyTemplateToTask,
  onToggleSubtask,
  onToggleCancelSubtask,
  onDeleteSubtask,
  onReorderTask,
  onReorderSubtask,
  onSaveTemplate,
  onDeleteTemplate,
  onOpenTemplatesInSettings,
  onOpenStopwatch,
  onOpenBacklogJob,
  backlogJobs,
  onLinkBacklogJob,
  subjectOrder = EMPTY_SUBJECT_ORDER,
  showBonusTasks = true,
  onMoveSubject,
  onToggleShowBonusTasks,
  expandedView = false,
}: StudyChecklistProps) {
  const [composerOpen, setComposerOpen] = useState(tasks.length === 0 || expandedView);
  const [linkingTaskId, setLinkingTaskId] = useState<string | null>(null);
  const [openMenuTaskId, setOpenMenuTaskId] = useState<string | null>(null);
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(null);
  const [openTimerResetTaskId, setOpenTimerResetTaskId] = useState<string | null>(null);
  const openBacklogJobs = useMemo(
    () =>
      (backlogJobs ?? []).filter((job) => job.status !== 'archived' && job.status !== 'done'),
    [backlogJobs]
  );

  useEffect(() => {
    if (!openMenuTaskId) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('[data-task-menu-root]')) return;
      setOpenMenuTaskId(null);
      setLinkingTaskId(null);
      setConfirmDeleteTaskId(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuTaskId(null);
        setLinkingTaskId(null);
        setConfirmDeleteTaskId(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuTaskId]);

  const isComposerVisible = composerOpen || tasks.length === 0;
  const [newTitle, setNewTitle] = useState('');
  const [newPlannedMin, setNewPlannedMin] = useState('');
  const [newIsBonus, setNewIsBonus] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState<string>('Chemistry');
  const [customSubject, setCustomSubject] = useState('');
  const [includeLessonSteps, setIncludeLessonSteps] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [templateSeed, setTemplateSeed] = useState<TemplateDraftSeed | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [openTimingTaskId, setOpenTimingTaskId] = useState<string | null>(null);
  const [editingSubtask, setEditingSubtask] = useState<{ taskId: string; subtaskId: string } | null>(
    null
  );
  const [editSubtaskValue, setEditSubtaskValue] = useState('');
  const [openTimingSubtaskKey, setOpenTimingSubtaskKey] = useState<string | null>(null);
  const [activeSplitPicker, setActiveSplitPicker] = useState<{
    taskId: string;
    index: number;
    minutes: number;
  } | null>(null);

  const [collapsedSubjects, setCollapsedSubjects] = useState<Record<string, boolean>>({});
  const [expandedSubtasks, setExpandedSubtasks] = useState<Record<string, boolean>>({});
  const [openSubtaskMenuByTask, setOpenSubtaskMenuByTask] = useState<Record<string, boolean>>({});
  const [showAllSubjectsInTaskMenu, setShowAllSubjectsInTaskMenu] = useState<
    Record<string, boolean>
  >({});
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({});
  const [subtaskPlannedDrafts, setSubtaskPlannedDrafts] = useState<Record<string, string>>({});
  const [subtaskBonusDrafts, setSubtaskBonusDrafts] = useState<Record<string, boolean>>({});
  const [draggingTask, setDraggingTask] = useState<{ id: string; subject: string } | null>(null);
  const [dropTargetTaskId, setDropTargetTaskId] = useState<string | null>(null);
  const [draggingSubtask, setDraggingSubtask] = useState<{ taskId: string; id: string } | null>(
    null
  );
  const [dropTargetSubtaskId, setDropTargetSubtaskId] = useState<string | null>(null);

  const hasActiveLiveTask = useMemo(
    () => tasks.some((t) => Boolean(t.timerStartedAt) && !t.timerFinishedAt),
    [tasks]
  );
  const activeRetainedAnchor = useMemo(() => {
    const liveIds = new Set(tasks.map((t) => t.id));
    let earliest: RetainedDeletedTaskTimer | null = null;
    for (const entry of retainedTaskTimers) {
      if (!entry || liveIds.has(entry.taskId) || entry.timerFinishedAt !== undefined) continue;
      if (!earliest || entry.timerStartedAt < earliest.timerStartedAt) {
        earliest = entry;
      }
    }
    return earliest;
  }, [tasks, retainedTaskTimers]);
  const sharedElapsedSession = useMemo(
    () => ({ startedAt: sharedElapsedStartedAt, stoppedAt: sharedElapsedStoppedAt }),
    [sharedElapsedStartedAt, sharedElapsedStoppedAt]
  );
  const isSharedElapsedRunning = useMemo(
    () => isSharedElapsedActive(tasks, retainedTaskTimers, sharedElapsedSession),
    [tasks, retainedTaskTimers, sharedElapsedSession]
  );
  const hasActiveTimer = hasActiveLiveTask || activeRetainedAnchor !== null || isSharedElapsedRunning;
  const isBreakActive = useMemo(
    () =>
      computeBreakTimerState({
        tasks,
        retainedTaskTimers,
        sharedElapsedStoppedAt,
        localFocusPausedAt: localFocusPausedAtMs,
        nowMs: 0,
      }).isOnBreak,
    [tasks, retainedTaskTimers, sharedElapsedStoppedAt, localFocusPausedAtMs]
  );
  const shouldTickClock = hasActiveTimer || isBreakActive;
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!shouldTickClock) return;
    const immediateId = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearTimeout(immediateId);
      window.clearInterval(intervalId);
    };
  }, [shouldTickClock]);

  const completedCount = tasks.filter((t) => t.completed).length;
  const breakdown = useMemo(() => computeStudyBreakdown(tasks), [tasks]);
  const studyProgressRatio = breakdown.effectiveRatio;
  const studyPct = tasks.length > 0 ? breakdown.effectivePct : 0;
  const subtaskStats = useMemo(() => computeSubtaskStats(tasks), [tasks]);
  const atLimit = tasks.length >= LIMITS.MAX_STUDY_TASKS;

  const composerSubject =
    selectedSubject === 'Other'
      ? normalizeSubject(customSubject)
      : normalizeSubject(selectedSubject);

  const composerTemplates = useMemo(
    () => getTemplatesForSubject(templates, composerSubject),
    [templates, composerSubject]
  );

  const activeComposerTemplate = useMemo(
    () => composerTemplates.find((t) => t.id === selectedTemplateId) ?? null,
    [composerTemplates, selectedTemplateId]
  );

  const bonusFullTasksCount = useMemo(
    () => tasks.filter((t) => Boolean(t.isBonus)).length,
    [tasks]
  );

  const visibleTasks = useMemo(
    () => filterVisibleStudyTasks(tasks, showBonusTasks),
    [tasks, showBonusTasks]
  );

  const groupedTasks = useMemo(() => {
    const groups = new Map<string, StudyTask[]>();
    for (const task of visibleTasks) {
      const subj = normalizeSubject(task.subject);
      const list = groups.get(subj);
      if (list) {
        list.push(task);
      } else {
        groups.set(subj, [task]);
      }
    }
    return orderSubjectGroups(Array.from(groups.entries()), subjectOrder);
  }, [visibleTasks, subjectOrder]);

  const visibleSubjects = useMemo(
    () => groupedTasks.map(([subj]) => subj),
    [groupedTasks]
  );

  const safeNowMs = useMemo(() => {
    const taskMax = tasks.reduce(
      (maxTs, t) =>
        Math.max(maxTs, t.timerStartedAt ?? 0, t.focusResumedAt ?? 0, t.timerFinishedAt ?? 0),
      Math.max(nowMs, sharedElapsedStartedAt ?? 0, sharedElapsedStoppedAt ?? 0)
    );
    return retainedTaskTimers.reduce(
      (maxTs, r) => Math.max(maxTs, r.timerStartedAt ?? 0, r.timerFinishedAt ?? 0),
      taskMax
    );
  }, [tasks, retainedTaskTimers, nowMs, sharedElapsedStartedAt, sharedElapsedStoppedAt]);

  const sharedSession = useMemo(
    () =>
      computeSharedStudySessionStats(tasks, safeNowMs, retainedTaskTimers, sharedElapsedSession),
    [tasks, safeNowMs, retainedTaskTimers, sharedElapsedSession]
  );

  const breakState = useMemo(
    () =>
      computeBreakTimerState({
        tasks,
        retainedTaskTimers,
        sharedElapsedStoppedAt,
        localFocusPausedAt: localFocusPausedAtMs,
        nowMs: safeNowMs,
      }),
    [tasks, retainedTaskTimers, sharedElapsedStoppedAt, localFocusPausedAtMs, safeNowMs]
  );

  const subjectTimeStats = useMemo(
    () => computeSubjectTimeStats(tasks, safeNowMs, retainedTaskTimers, sharedElapsedSession),
    [tasks, safeNowMs, retainedTaskTimers, sharedElapsedSession]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = sanitizeMultilineTitle(newTitle, LIMITS.MAX_TASK_TITLE_LEN);
    if (!cleanTitle) {
      setErrorMsg('Type what you plan to study before adding.');
      return;
    }
    if (atLimit) {
      setErrorMsg(`Maximum of ${LIMITS.MAX_STUDY_TASKS} study items per day reached.`);
      return;
    }
    const finalSubject =
      selectedSubject === 'Other'
        ? normalizeSubject(customSubject)
        : normalizeSubject(selectedSubject);

    if (selectedSubject === 'Other' && !customSubject.trim()) {
      setErrorMsg('Type your custom subject name or pick a Senior 3 subject.');
      return;
    }

    onAddTask(cleanTitle, finalSubject, {
      includeLessonSteps: !activeComposerTemplate && includeLessonSteps,
      templateId: activeComposerTemplate?.id,
      isBonus: newIsBonus,
      plannedMinutes: sanitizeMinutes(newPlannedMin),
    });
    if (newIsBonus && !showBonusTasks && onToggleShowBonusTasks) {
      onToggleShowBonusTasks(true);
    }
    setNewTitle('');
    setNewPlannedMin('');
    setNewIsBonus(false);
    setIncludeLessonSteps(false);
    setErrorMsg('');
  };

  const startEdit = (task: StudyTask) => {
    setEditingId(task.id);
    setEditValue(task.title);
  };

  const saveEdit = (id: string) => {
    const clean = sanitizeMultilineTitle(editValue, LIMITS.MAX_TASK_TITLE_LEN);
    if (clean) {
      onUpdateTaskTitle(id, clean);
    }
    setEditingId(null);
    setEditValue('');
  };

  const startSubtaskEdit = (taskId: string, subtaskId: string, currentTitle: string) => {
    setEditingSubtask({ taskId, subtaskId });
    setEditSubtaskValue(currentTitle);
  };

  const saveSubtaskEdit = (taskId: string, subtaskId: string) => {
    const clean = sanitizeMultilineTitle(editSubtaskValue, LIMITS.MAX_TASK_TITLE_LEN);
    if (clean) {
      onUpdateSubtaskTitle(taskId, subtaskId, clean);
    }
    setEditingSubtask(null);
    setEditSubtaskValue('');
  };

  const openTemplatesBoard = (subject: string, seedData?: Partial<TemplateDraftSeed>) => {
    setTemplateSeed({
      subject: normalizeSubject(subject),
      name: seedData?.name,
      steps: seedData?.steps,
      stepPlannedMinutes: seedData?.stepPlannedMinutes,
    });
    setTemplateModalOpen(true);
  };

  const toggleSubjectCollapse = (subj: string) => {
    setCollapsedSubjects((prev) => ({ ...prev, [subj]: !prev[subj] }));
  };

  const closeTaskSubtasks = (taskId: string) => {
    setExpandedSubtasks((prev) => ({ ...prev, [taskId]: false }));
    setOpenSubtaskMenuByTask((prev) => ({ ...prev, [taskId]: false }));
    setShowAllSubjectsInTaskMenu((prev) => ({ ...prev, [taskId]: false }));
    setOpenTimingSubtaskKey((prev) => (prev?.startsWith(`${taskId}:`) ? null : prev));
    setEditingSubtask((prev) => (prev?.taskId === taskId ? null : prev));
  };

  const toggleTaskSubtasks = (taskId: string) => {
    if (expandedSubtasks[taskId]) {
      closeTaskSubtasks(taskId);
    } else {
      setExpandedSubtasks((prev) => ({ ...prev, [taskId]: true }));
    }
  };

  const handleSubtaskSubmit = (e: React.FormEvent, taskId: string) => {
    e.preventDefault();
    const draft = sanitizeMultilineTitle(subtaskDrafts[taskId] ?? '', LIMITS.MAX_TASK_TITLE_LEN);
    if (!draft) return;
    onAddSubtask(taskId, draft, {
      isBonus: Boolean(subtaskBonusDrafts[taskId]),
      plannedMinutes: sanitizeMinutes(subtaskPlannedDrafts[taskId]),
    });
    setSubtaskDrafts((prev) => ({ ...prev, [taskId]: '' }));
    setSubtaskPlannedDrafts((prev) => ({ ...prev, [taskId]: '' }));
    setSubtaskBonusDrafts((prev) => ({ ...prev, [taskId]: false }));
    setExpandedSubtasks((prev) => ({ ...prev, [taskId]: true }));
  };

  const paceDelta = studyPct - breakdown.basePct;

  return (
    <section
      aria-labelledby="study-heading"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 flex flex-col"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="study-heading"
              className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
            >
              Study Plan
            </h2>
            {tasks.length > 0 && (
              <span
                data-testid="study-plan-pct"
                className={`font-mono text-xs font-semibold tabular-nums ${
                  studyPct > 100
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-violet-600 dark:text-violet-400'
                }`}
              >
                {studyPct}%
              </span>
            )}
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {completedCount} of {tasks.length} completed
            </span>
            {paceDelta > 0 && (
              <span className="font-mono text-[11px] font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
                (+{paceDelta}% bonus/pace)
              </span>
            )}
            {paceDelta < 0 && (
              <span className="font-mono text-[11px] font-medium text-amber-600 dark:text-amber-400 tabular-nums">
                ({paceDelta}% late)
              </span>
            )}
          </div>
          {subtaskStats.total > 0 && (
            <p
              data-testid="study-subtasks-summary"
              className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums"
            >
              Subtasks:{' '}
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {subtaskStats.completed} done
              </span>{' '}
              ·{' '}
              <span className="font-semibold text-amber-600 dark:text-amber-400">
                {subtaskStats.skipped} skipped
              </span>
              {subtaskStats.remaining > 0 ? ` · ${subtaskStats.remaining} left` : ''}
              {subtaskStats.bonusTotal > 0 ? ` · ${subtaskStats.bonusCompleted}/${subtaskStats.bonusTotal} bonus` : ''}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onToggleShowBonusTasks && (bonusFullTasksCount > 0 || !showBonusTasks) && (
            <button
              type="button"
              data-testid="toggle-bonus-tasks-btn"
              aria-pressed={showBonusTasks}
              title={
                showBonusTasks
                  ? 'Hide full bonus tasks (bonus subtasks stay visible)'
                  : 'Show hidden full bonus tasks'
              }
              onClick={() => onToggleShowBonusTasks(!showBonusTasks)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap ${
                showBonusTasks
                  ? 'text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#111629] hover:bg-slate-100 dark:hover:bg-[#171E36] border-slate-200 dark:border-[#242C4A]'
                  : 'text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30'
              }`}
            >
              {showBonusTasks ? (
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {showBonusTasks ? 'Hide bonus' : 'Show bonus'}
                {bonusFullTasksCount > 0 ? ` (${bonusFullTasksCount})` : ''}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openTemplatesBoard(composerSubject)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/25 rounded-lg transition-colors whitespace-nowrap"
          >
            <LayoutTemplate className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Templates{templates.length > 0 ? ` (${templates.length})` : ''}</span>
          </button>
        </div>
      </div>

      {tasks.length > 0 && (
        <div
          className="mt-3 h-1.5 w-full bg-slate-100 dark:bg-[#191F34] rounded-full overflow-hidden"
          aria-hidden="true"
        >
          <div
            className={`h-full transition-transform duration-300 origin-left ${
              studyPct >= 100 ? 'bg-emerald-500' : 'bg-violet-600'
            }`}
            style={{
              transform: `scaleX(${Math.min(
                1,
                studyPct > 0 ? Math.max(0.02, studyProgressRatio) : 0
              )})`,
            }}
          />
        </div>
      )}

      {breakState.isOnBreak && (
        <div
          data-testid="study-break-counter-bar"
          className={`mt-3 inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium tabular-nums transition-colors ${
            breakState.breakSec >= 900
              ? 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300'
              : 'border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0D1322] text-slate-700 dark:text-slate-300'
          }`}
        >
          <Coffee
            className={`w-3.5 h-3.5 shrink-0 ${
              breakState.breakSec >= 900
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-sky-600 dark:text-sky-400'
            }`}
            aria-hidden="true"
          />
          <span>
            Break:{' '}
            <span className="font-mono font-semibold text-slate-900 dark:text-white">
              {formatLiveTimerClock(breakState.breakSec)}
            </span>{' '}
            since you stopped focusing
          </span>
        </div>
      )}

      {isSharedElapsedRunning && !hasActiveLiveTask && (
        <div
          data-testid="study-retained-elapsed-banner"
          className="mt-4 px-3.5 py-2.5 rounded-xl bg-sky-500/10 border border-sky-500/25 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <span className="text-slate-700 dark:text-slate-200 min-w-0">
            <span className="font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-300">
              Shared elapsed {formatLiveTimerClock(sharedSession.sharedElapsedSec)}
            </span>{' '}
            {activeRetainedAnchor ? (
              <>
                is still running · started by deleted task{' '}
                <span className="font-semibold text-slate-900 dark:text-white">
                  {activeRetainedAnchor.taskTitle}
                </span>{' '}
                ({normalizeSubject(activeRetainedAnchor.subject)})
              </>
            ) : (
              <>is still running · press Save &amp; Stop when done</>
            )}
          </span>
          {onStopRetainedElapsed && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onStopRetainedElapsed}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300 bg-white dark:bg-[#0D111E] hover:bg-sky-50 dark:hover:bg-[#141C33] border border-sky-500/30 rounded-md transition-colors whitespace-nowrap"
              >
                <Save className="w-3 h-3" aria-hidden="true" />
                <span>Save &amp; Stop</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Grouped Study List */}
      {tasks.length === 0 ? (
        <div className="mt-5 py-8 border border-dashed border-slate-200 dark:border-[#242B45] rounded-xl text-center px-4">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No study goals added yet for today
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Pick a Senior 3 subject below and add regular or bonus tasks with optional time targets.
          </p>
        </div>
      ) : visibleTasks.length === 0 && bonusFullTasksCount > 0 && !showBonusTasks ? (
        <div
          data-testid="bonus-tasks-hidden-empty"
          className="mt-5 py-7 border border-dashed border-amber-500/30 bg-amber-500/5 rounded-xl text-center px-4"
        >
          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
            {bonusFullTasksCount === 1
              ? '1 bonus task is hidden'
              : `All ${bonusFullTasksCount} bonus tasks are hidden`}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Bonus subtasks inside regular tasks always stay visible.
          </p>
          {onToggleShowBonusTasks && (
            <button
              type="button"
              onClick={() => onToggleShowBonusTasks(true)}
              className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 rounded-lg transition-colors"
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Show bonus tasks</span>
            </button>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-5" aria-label="Study tasks">
          {!showBonusTasks && bonusFullTasksCount > 0 && (
            <p
              data-testid="bonus-tasks-hidden-note"
              className="text-xs text-amber-700 dark:text-amber-300/90 flex flex-wrap items-center gap-1.5"
            >
              <Star className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>
                {bonusFullTasksCount}{' '}
                {bonusFullTasksCount === 1 ? 'bonus task' : 'bonus tasks'} hidden
                {' · '}subtasks still shown
              </span>
              {onToggleShowBonusTasks && (
                <button
                  type="button"
                  onClick={() => onToggleShowBonusTasks(true)}
                  className="underline font-medium hover:text-amber-800 dark:hover:text-amber-200"
                >
                  Show
                </button>
              )}
            </p>
          )}
          {groupedTasks.map(([subject, subjectTasks], groupIdx) => {
            const isCollapsed = Boolean(collapsedSubjects[subject]);
            const subjDone = subjectTasks.filter((t) => t.completed).length;
            const subjPct = Math.round(computeStudyProgressRatio(subjectTasks) * 100);
            const subjSubStats = computeSubtaskStats(subjectTasks);
            const subjTime = subjectTimeStats[subject];
            const { Icon: SubjectIcon, color: subjectColor } = getSubjectIcon(subject);
            const canMoveUp = groupIdx > 0;
            const canMoveDown = groupIdx < groupedTasks.length - 1;

            return (
              <div key={subject} className="space-y-2" data-subject-group={subject}>
                <div className="w-full flex flex-col gap-1 pb-2 border-b border-slate-100 dark:border-[#1A2036]">
                  <div className="w-full flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleSubjectCollapse(subject)}
                      className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left group"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <SubjectIcon className={`w-4 h-4 shrink-0 ${subjectColor}`} aria-hidden="true" />
                        <span className="font-display text-xs font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-300 truncate">
                          {subject}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        <span
                          className={`font-semibold ${
                            subjPct >= 100
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : subjPct > 0
                              ? 'text-violet-600 dark:text-violet-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {subjPct}%
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span>
                          {subjDone}/{subjectTasks.length}
                        </span>
                        {isCollapsed ? (
                          <ChevronRight className="w-3.5 h-3.5 ml-0.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 ml-0.5" aria-hidden="true" />
                        )}
                      </span>
                    </button>
                    {groupedTasks.length > 1 && onMoveSubject && (
                      <div className="inline-flex items-center gap-0.5 shrink-0 pl-1 border-l border-slate-200 dark:border-[#1E243B]">
                        <button
                          type="button"
                          disabled={!canMoveUp}
                          aria-label={`Move ${subject} up`}
                          title={`Move ${subject} up`}
                          onClick={() => onMoveSubject(subject, 'up', visibleSubjects)}
                          className="p-1 rounded-md text-slate-400 hover:text-violet-600 hover:bg-slate-100 dark:text-slate-500 dark:hover:text-violet-300 dark:hover:bg-[#171E36] disabled:opacity-25 disabled:pointer-events-none transition-colors"
                        >
                          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={!canMoveDown}
                          aria-label={`Move ${subject} down`}
                          title={`Move ${subject} down`}
                          onClick={() => onMoveSubject(subject, 'down', visibleSubjects)}
                          className="p-1 rounded-md text-slate-400 hover:text-violet-600 hover:bg-slate-100 dark:text-slate-500 dark:hover:text-violet-300 dark:hover:bg-[#171E36] disabled:opacity-25 disabled:pointer-events-none transition-colors"
                        >
                          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                  {((subjTime && (subjTime.focusedSec > 0 || subjTime.elapsedSec > 0)) ||
                    subjSubStats.total > 0) && (
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-6 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {subjTime && (subjTime.focusedSec > 0 || subjTime.elapsedSec > 0) && (
                        <span data-testid={`subject-time-totals-${subject}`}>
                          <span className="text-emerald-700 dark:text-emerald-400">
                            {formatSavedStudyDuration(subjTime.focusedSec)} focused
                          </span>
                          {subjTime.elapsedSec > 0 && (
                            <>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                                {' '}·{' '}
                              </span>
                              <span className="text-sky-600 dark:text-sky-400">
                                {formatSavedStudyDuration(subjTime.elapsedSec)} elapsed
                              </span>
                            </>
                          )}
                        </span>
                      )}
                      {subjTime &&
                        (subjTime.focusedSec > 0 || subjTime.elapsedSec > 0) &&
                        subjSubStats.total > 0 && (
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                        )}
                      {subjSubStats.total > 0 && (
                        <span>
                          {subjSubStats.completed}/{subjSubStats.activeTotal} steps
                          {subjSubStats.skipped > 0 && (
                            <span className="text-amber-600 dark:text-amber-400">
                              {' '}· {subjSubStats.skipped} skipped
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                  )}
                </div>

                {!isCollapsed && (
                  <ul className="space-y-1.5">
                    {subjectTasks.map((task, taskIdx) => {
                      const isEditing = editingId === task.id;
                      const subtasks = task.subtasks ?? [];
                      const activeSubtasks = subtasks.filter((s) => !s.cancelled);
                      const cancelledCount = subtasks.length - activeSubtasks.length;
                      const subtasksDone = activeSubtasks.filter((s) => s.completed).length;
                      const taskProgress = computeTaskProgress(task);
                      const taskPct = Math.round(taskProgress * 100);
                      const hasSubtasks = subtasks.length > 0;
                      const isSubtasksOpen = Boolean(expandedSubtasks[task.id]);
                      const isTimingOpen = openTimingTaskId === task.id;
                      const isNext = !task.completed && Boolean(nextTaskId) && task.id === nextTaskId;
                      const canReorderTask = subjectTasks.length >= 2 && !isEditing;
                      const isTaskDropTarget = dropTargetTaskId === task.id;
                      const resolvedDur = resolveTaskDuration(task);
                      const taskTiming = computeStudyTaskTimings(task, safeNowMs);
                      const subtaskBreakdown = hasSubtasks
                        ? computeSubtaskFocusBreakdown(task, safeNowMs)
                        : null;
                      const displayedTaskActual = resolveDisplayedActualMinutes(
                        task.actualMinutes,
                        taskTiming.focusedSec
                      );
                      const isAutoDuration =
                        resolvedDur.plannedFromSubtasks || resolvedDur.actualFromSubtasks;
                      const durationEval = evaluateDurationPerformance(
                        resolvedDur.plannedMinutes,
                        resolvedDur.actualMinutes,
                        task.completed,
                        {
                          hideBonusPct: resolvedDur.hasSubtaskDurationPair,
                          partialActuals: resolvedDur.hasPartialSubtaskActuals,
                          allowSummedTotal: isAutoDuration,
                        }
                      );
                      const durationTooltip = durationEval.detail
                        ? isAutoDuration
                          ? `Auto-calculated from subtasks · ${durationEval.detail}`
                          : durationEval.detail
                        : undefined;

                      return (
                        <li
                          key={task.id}
                          draggable={canReorderTask}
                          onDragStart={(e) => {
                            if (!canReorderTask) return;
                            setDraggingTask({ id: task.id, subject });
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', task.id);
                          }}
                          onDragOver={(e) => {
                            if (!draggingTask || draggingTask.subject !== subject || draggingTask.id === task.id) {
                              return;
                            }
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dropTargetTaskId !== task.id) {
                              setDropTargetTaskId(task.id);
                            }
                          }}
                          onDragLeave={() => {
                            if (dropTargetTaskId === task.id) {
                              setDropTargetTaskId(null);
                            }
                          }}
                          onDrop={(e) => {
                            if (!draggingTask || draggingTask.subject !== subject) return;
                            e.preventDefault();
                            if (draggingTask.id !== task.id) {
                              onReorderTask(draggingTask.id, task.id);
                            }
                            setDraggingTask(null);
                            setDropTargetTaskId(null);
                          }}
                          onDragEnd={() => {
                            setDraggingTask(null);
                            setDropTargetTaskId(null);
                          }}
                          className={`rounded-xl border px-3.5 py-3 transition-colors ${
                            isTaskDropTarget
                              ? 'bg-violet-500/10 border-violet-500'
                              : isNext
                              ? 'bg-violet-500/[0.06] dark:bg-violet-500/[0.08] border-violet-500/45'
                              : task.isBonus
                              ? 'bg-amber-500/[0.04] dark:bg-amber-500/[0.05] border-amber-500/25 hover:border-amber-500/45'
                              : 'bg-slate-50/70 dark:bg-[#111629]/70 border-slate-200/80 dark:border-[#1E2540] hover:border-slate-300 dark:hover:border-[#2B3458]'
                          }`}
                        >
                          {isEditing ? (
                            <div className="flex items-start gap-2">
                              <label htmlFor={`edit-${task.id}`} className="sr-only">
                                Edit study task
                              </label>
                              <textarea
                                id={`edit-${task.id}`}
                                rows={Math.min(4, Math.max(1, editValue.split('\n').length))}
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                                    e.preventDefault();
                                    saveEdit(task.id);
                                  } else if (e.key === 'Escape') {
                                    setEditingId(null);
                                  }
                                }}
                                maxLength={LIMITS.MAX_TASK_TITLE_LEN}
                                autoFocus
                                className="flex-1 min-w-0 px-2.5 py-1.5 text-sm leading-snug text-slate-900 dark:text-slate-100 bg-white dark:bg-[#0B0F1A] border border-violet-500 rounded-md focus:outline-none resize-none"
                              />
                              <button
                                type="button"
                                onClick={() => saveEdit(task.id)}
                                aria-label={`Save '${task.title}'`}
                                className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 rounded-md shrink-0"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                aria-label="Cancel edit"
                                className="p-1.5 text-slate-400 hover:bg-slate-200/60 dark:hover:bg-[#1A2036] rounded-md shrink-0"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                              <div className="flex items-start gap-2.5 flex-1 min-w-0">
                                {canReorderTask && (
                                  <span
                                    title="Drag to reorder task"
                                    className="hidden sm:inline-flex mt-1 text-slate-400 dark:text-slate-500 cursor-grab active:cursor-grabbing shrink-0"
                                    aria-hidden="true"
                                  >
                                    <GripVertical className="w-3.5 h-3.5" />
                                  </span>
                                )}
                                <input
                                  type="checkbox"
                                  checked={task.completed}
                                  onChange={() => onToggleTask(task.id)}
                                  aria-label={task.title}
                                  className="mt-0.5 w-4 h-4 rounded-full border-slate-300 dark:border-slate-600 accent-emerald-500 cursor-pointer shrink-0"
                                />
                                <div className="flex-1 min-w-0 space-y-1 py-0.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleTaskSubtasks(task.id)}
                                    className="flex items-start gap-1.5 w-full text-left"
                                  >
                                    {subjectTasks.length >= 2 && (
                                      <span className="mt-0.5 font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                                        {taskIdx + 1}.
                                      </span>
                                    )}
                                    <span
                                      className={`flex-1 min-w-0 text-sm leading-snug whitespace-pre-wrap break-words ${
                                        task.completed
                                          ? 'line-through text-slate-400 dark:text-slate-500'
                                          : 'text-slate-800 dark:text-slate-100'
                                      }`}
                                    >
                                      {task.title}
                                    </span>
                                  </button>

                                  {(task.isBonus ||
                                    task.backlogJobId ||
                                    task.completed ||
                                    isNext ||
                                    durationEval.label ||
                                    hasSubtasks) && (
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] leading-snug">
                                      {task.backlogJobId && (
                                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                          <button
                                            type="button"
                                            onClick={() => onOpenBacklogJob?.(task.backlogJobId!)}
                                            title="Open linked Backlog job"
                                            className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-300 hover:underline text-[10px] font-semibold uppercase tracking-wide transition-colors whitespace-nowrap"
                                          >
                                            <Layers className="w-2.5 h-2.5" aria-hidden="true" />
                                            <span>Backlog</span>
                                          </button>
                                          {onLinkBacklogJob && (
                                            <button
                                              type="button"
                                              onClick={() => onLinkBacklogJob(task.id, null)}
                                              title="Unlink from Backlog job"
                                              aria-label={`Unlink '${task.title}' from Backlog job`}
                                              className="text-slate-400 hover:text-rose-500 transition-colors"
                                            >
                                              <X className="w-2.5 h-2.5" aria-hidden="true" />
                                            </button>
                                          )}
                                        </span>
                                      )}
                                      {task.isBonus && (
                                        <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400 whitespace-nowrap">
                                          Bonus
                                        </span>
                                      )}
                                      {task.completed ? (
                                        <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                          Done
                                        </span>
                                      ) : isNext ? (
                                        <button
                                          type="button"
                                          onClick={() => onDismissNextTask?.(task.id)}
                                          aria-label={`Clear Next from '${task.title}'`}
                                          title="Up Next — click if you changed your mind and don't want this Next"
                                          className="inline-flex items-center gap-0.5 text-violet-700 dark:text-violet-300 hover:text-rose-600 dark:hover:text-rose-400 text-[10px] font-semibold uppercase tracking-wide transition-colors whitespace-nowrap"
                                        >
                                          <span>Next</span>
                                          <X className="w-2.5 h-2.5" aria-hidden="true" />
                                        </button>
                                      ) : null}
                                      {(task.isBonus || task.backlogJobId || task.completed || isNext) &&
                                        (durationEval.label || hasSubtasks) && (
                                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                                            ·
                                          </span>
                                        )}
                                      {durationEval.label && (
                                        <span
                                          title={durationTooltip}
                                          className={`inline-flex items-center gap-1 font-mono text-[11px] font-medium tabular-nums whitespace-nowrap ${
                                            durationEval.status === 'on-time'
                                              ? 'text-emerald-700 dark:text-emerald-400'
                                              : durationEval.status === 'over-time'
                                              ? 'text-amber-700 dark:text-amber-400'
                                              : 'text-slate-600 dark:text-slate-300'
                                          }`}
                                        >
                                          <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                          <span>{durationEval.label}</span>
                                        </span>
                                      )}
                                      {durationEval.label && hasSubtasks && (
                                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                                          ·
                                        </span>
                                      )}
                                      {hasSubtasks && (
                                        <button
                                          type="button"
                                          onClick={() => toggleTaskSubtasks(task.id)}
                                          className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 tabular-nums whitespace-nowrap"
                                        >
                                          {activeSubtasks.length > 0 && (
                                            <span
                                              className={`font-semibold ${
                                                taskPct >= 100
                                                  ? 'text-emerald-600 dark:text-emerald-400'
                                                  : taskPct > 0
                                                  ? 'text-violet-600 dark:text-violet-400'
                                                  : ''
                                              }`}
                                            >
                                              {taskPct}% ·
                                            </span>
                                          )}
                                          <span>
                                            {subtasksDone}/{activeSubtasks.length} steps
                                          </span>
                                          {cancelledCount > 0 && (
                                            <span className="text-amber-600 dark:text-amber-400">
                                              · {cancelledCount} skipped
                                            </span>
                                          )}
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div
                                className="relative flex items-center justify-end gap-1 shrink-0 pt-1 border-t border-slate-100/80 dark:border-[#192038]/80 sm:border-0 sm:pt-0"
                                data-task-menu-root
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleTaskSubtasks(task.id)}
                                  aria-expanded={isSubtasksOpen}
                                  aria-label={
                                    isSubtasksOpen
                                      ? `Close subtasks for '${task.title}'`
                                      : `Show subtasks for '${task.title}'`
                                  }
                                  title={isSubtasksOpen ? 'Hide subtasks' : 'Show subtasks'}
                                  className={`p-1.5 rounded-md transition-colors ${
                                    isSubtasksOpen
                                      ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 ring-1 ring-violet-500/30'
                                      : hasSubtasks
                                      ? 'text-violet-600 dark:text-violet-400 hover:bg-violet-500/10'
                                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#1B223B]'
                                  }`}
                                >
                                  <ListChecks className="w-4 h-4" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEdit(task)}
                                  aria-label={`Edit '${task.title}'`}
                                  title="Quick edit task title"
                                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#1B223B] rounded-md transition-colors"
                                >
                                  <Pencil className="w-4 h-4" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuTaskId((prev) => {
                                      const next = prev === task.id ? null : task.id;
                                      if (next !== prev) {
                                        setLinkingTaskId(null);
                                        setConfirmDeleteTaskId(null);
                                      }
                                      return next;
                                    });
                                  }}
                                  aria-expanded={openMenuTaskId === task.id}
                                  aria-haspopup="menu"
                                  aria-label={`More actions for '${task.title}'`}
                                  title="More actions (Same as, Next, Time, Bonus, Subtasks, Delete)"
                                  className={`p-1.5 rounded-md transition-colors ${
                                    openMenuTaskId === task.id
                                      ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 ring-1 ring-violet-500/30'
                                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#1B223B]'
                                  }`}
                                >
                                  <MoreVertical className="w-4 h-4" aria-hidden="true" />
                                </button>

                                {openMenuTaskId === task.id && (
                                  <div
                                    role="menu"
                                    aria-label={`Actions for '${task.title}'`}
                                    className="absolute right-0 top-full mt-1.5 z-40 w-64 rounded-xl border border-slate-200 dark:border-[#242B45] bg-white dark:bg-[#0E1324] shadow-xl p-1.5 space-y-0.5 text-xs"
                                  >
                                    {!task.completed && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          if (isNext) {
                                            onDismissNextTask?.(task.id);
                                          } else {
                                            onSetNextTask?.(task.id);
                                          }
                                          setOpenMenuTaskId(null);
                                        }}
                                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors ${
                                          isNext
                                            ? 'bg-violet-500/10 text-violet-700 dark:text-violet-300 font-medium'
                                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A2138]'
                                        }`}
                                      >
                                        <Target className="w-4 h-4 shrink-0" aria-hidden="true" />
                                        <span>{isNext ? 'Clear Next mark' : 'Set as Next task'}</span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        onToggleTaskBonus(task.id);
                                        setOpenMenuTaskId(null);
                                      }}
                                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors ${
                                        task.isBonus
                                          ? 'text-amber-600 dark:text-amber-400 font-medium hover:bg-amber-500/10'
                                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A2138]'
                                      }`}
                                    >
                                      <Star
                                        className="w-4 h-4 shrink-0"
                                        fill={task.isBonus ? 'currentColor' : 'none'}
                                        aria-hidden="true"
                                      />
                                      <span>{task.isBonus ? 'Remove Bonus mark' : 'Mark as Bonus'}</span>
                                    </button>

                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenTimingTaskId((prev) => (prev === task.id ? null : task.id));
                                        setOpenMenuTaskId(null);
                                      }}
                                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A2138] transition-colors"
                                    >
                                      <Clock className="w-4 h-4 shrink-0 text-emerald-500" aria-hidden="true" />
                                      <span>{isTimingOpen ? 'Close Time & Goal' : 'Time & Goal'}</span>
                                    </button>

                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        toggleTaskSubtasks(task.id);
                                        setOpenMenuTaskId(null);
                                      }}
                                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A2138] transition-colors"
                                    >
                                      <ListChecks className="w-4 h-4 shrink-0 text-violet-500" aria-hidden="true" />
                                      <span>{isSubtasksOpen ? 'Hide subtasks' : 'Subtasks'}</span>
                                    </button>

                                    {(task.backlogJobId || (onLinkBacklogJob && openBacklogJobs.length > 0)) && (
                                      <div className="pt-1 mt-1 border-t border-slate-100 dark:border-[#1F2640]">
                                        {task.backlogJobId ? (
                                          <>
                                            <button
                                              type="button"
                                              role="menuitem"
                                              onClick={() => {
                                                onOpenBacklogJob?.(task.backlogJobId!);
                                                setOpenMenuTaskId(null);
                                              }}
                                              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-violet-700 dark:text-violet-300 hover:bg-violet-500/10 transition-colors"
                                            >
                                              <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
                                              <span>Open linked Backlog job</span>
                                            </button>
                                            {onLinkBacklogJob && (
                                              <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  onLinkBacklogJob(task.id, null);
                                                  setOpenMenuTaskId(null);
                                                }}
                                                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1A2138] transition-colors"
                                              >
                                                <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                                                <span>Unlink from Backlog</span>
                                              </button>
                                            )}
                                          </>
                                        ) : linkingTaskId === task.id ? (
                                          <div className="px-2 py-1.5 space-y-1.5">
                                            <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                              <span>Same as Backlog job</span>
                                              <button
                                                type="button"
                                                onClick={() => setLinkingTaskId(null)}
                                                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                                                aria-label="Close Backlog picker"
                                              >
                                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                                              </button>
                                            </div>
                                            <select
                                              autoFocus
                                              defaultValue=""
                                              onChange={(e) => {
                                                const picked = e.target.value;
                                                if (picked && onLinkBacklogJob) {
                                                  onLinkBacklogJob(task.id, picked);
                                                }
                                                setLinkingTaskId(null);
                                                setOpenMenuTaskId(null);
                                              }}
                                              aria-label={`Link '${task.title}' to a Backlog job`}
                                              className="w-full px-2 py-1.5 rounded-lg border border-violet-400/60 bg-slate-50 dark:bg-[#141A30] text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-violet-500"
                                            >
                                              <option value="">Choose matching job…</option>
                                              {(() => {
                                                const normSubj = normalizeSubject(task.subject);
                                                const sameSubject = openBacklogJobs.filter(
                                                  (j) => normalizeSubject(j.subject) === normSubj
                                                );
                                                const otherSubject = openBacklogJobs.filter(
                                                  (j) => normalizeSubject(j.subject) !== normSubj
                                                );
                                                return (
                                                  <>
                                                    {sameSubject.length > 0 && (
                                                      <optgroup label={`Same subject (${normSubj})`}>
                                                        {sameSubject.map((j) => (
                                                          <option key={j.id} value={j.id}>
                                                            {getBacklogJobDisplayTitle(j)}
                                                          </option>
                                                        ))}
                                                      </optgroup>
                                                    )}
                                                    {otherSubject.length > 0 && (
                                                      <optgroup label="Other subjects">
                                                        {otherSubject.map((j) => (
                                                          <option key={j.id} value={j.id}>
                                                            {j.subject} · {getBacklogJobDisplayTitle(j)}
                                                          </option>
                                                        ))}
                                                      </optgroup>
                                                    )}
                                                  </>
                                                );
                                              })()}
                                            </select>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => setLinkingTaskId(task.id)}
                                            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-violet-700 dark:text-violet-300 hover:bg-violet-500/10 transition-colors"
                                          >
                                            <Link2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                                            <span>Same as Backlog job…</span>
                                          </button>
                                        )}
                                      </div>
                                    )}

                                    {canReorderTask && (
                                      <div className="pt-1 mt-1 border-t border-slate-100 dark:border-[#1F2640] flex items-center gap-1">
                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => {
                                            onReorderTask(task.id, 'up');
                                            setOpenMenuTaskId(null);
                                          }}
                                          disabled={taskIdx === 0}
                                          className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A2138] disabled:opacity-35 disabled:pointer-events-none transition-colors"
                                        >
                                          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                                          <span>Move up</span>
                                        </button>
                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => {
                                            onReorderTask(task.id, 'down');
                                            setOpenMenuTaskId(null);
                                          }}
                                          disabled={taskIdx === subjectTasks.length - 1}
                                          className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A2138] disabled:opacity-35 disabled:pointer-events-none transition-colors"
                                        >
                                          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                                          <span>Move down</span>
                                        </button>
                                      </div>
                                    )}

                                    <div className="pt-1 mt-1 border-t border-slate-100 dark:border-[#1F2640]">
                                      {confirmDeleteTaskId === task.id ? (
                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              onDeleteTask(task.id);
                                              setConfirmDeleteTaskId(null);
                                              setOpenMenuTaskId(null);
                                            }}
                                            className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-500 transition-colors"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                            <span>Confirm delete</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteTaskId(null)}
                                            className="px-2.5 py-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1A2138]"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => setConfirmDeleteTaskId(task.id)}
                                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
                                        >
                                          <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                                          <span>Delete task</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Dual Task Timer (Focused + Elapsed + Checkpoints) */}
                          {!isEditing && (() => {
                            const timing = computeStudyTaskTimings(task, safeNowMs);
                            const currentSplitSec = computeCurrentFocusSplitSec(task, safeNowMs);
                            const focusSplits = task.focusSplits ?? [];
                            const hasLoggedTime = Boolean(
                              resolvedDur.actualMinutes !== undefined ||
                                task.actualMinutes !== undefined ||
                                (task.subtasks ?? []).some((s) => s.actualMinutes !== undefined) ||
                                focusSplits.length > 0 ||
                                timing.focusedSec > 0
                            );
                            const hasAnyProgress = Boolean(
                              hasLoggedTime ||
                                task.completed ||
                                (task.subtasks ?? []).some((s) => s.completed)
                            );
                            if (timing.status === 'idle' && task.completed && !hasLoggedTime) {
                              return null;
                            }
                            const isTimerActive =
                              timing.status === 'running' || timing.status === 'paused';
                            const isPickerForTask = activeSplitPicker?.taskId === task.id;

                            return (
                              <div
                                data-testid={`task-timer-${task.id}`}
                                className={`mt-2.5 ml-0 sm:ml-6 flex flex-col gap-2 rounded-lg px-3 py-2 text-xs ${
                                  timing.status === 'running'
                                    ? 'bg-violet-500/[0.08] border border-violet-500/25'
                                    : timing.status === 'paused'
                                    ? 'bg-amber-500/[0.07] border border-amber-500/25'
                                    : timing.status === 'finished'
                                    ? 'bg-slate-100/70 dark:bg-[#0D1324] border border-slate-200/70 dark:border-[#1E2640]'
                                    : 'bg-white/60 dark:bg-[#0B0F1A]/50 border border-slate-200/60 dark:border-[#1B2238]'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                                  {timing.status === 'idle' && (
                                    <>
                                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                                        <span>
                                          {hasLoggedTime
                                            ? `Logged ${resolvedDur.actualMinutes ?? displayedTaskActual ?? 0}m · ready for more focus`
                                            : 'Ready to study · tracks Focused & Elapsed time'}
                                        </span>
                                        {timing.focusedSec > 0 && (
                                          <span className="font-mono text-emerald-700 dark:text-emerald-400 font-medium tabular-nums">
                                            Focused: {formatSavedStudyDuration(timing.focusedSec)}
                                          </span>
                                        )}
                                        {sharedSession.sharedElapsedSec > 0 && (
                                          <span className="font-mono text-sky-700 dark:text-sky-400 font-medium tabular-nums">
                                            Elapsed: {formatLiveTimerClock(sharedSession.sharedElapsedSec)}
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                                        {onResetTaskTimer &&
                                          (sharedSession.sharedElapsedSec > 0 ||
                                            timing.focusedSec > 0) && (
                                          <ConfirmDeleteButton
                                            key={`sc-reset-watch-idle-${task.id}`}
                                            onConfirm={() => onResetTaskTimer(task.id, 'watch')}
                                            label="Reset Watch"
                                            confirmLabel="Confirm Watch Reset"
                                            ariaLabel={`Reset shared Elapsed and Focused watch clocks to 00:00 while keeping logged minutes for '${task.title}'`}
                                            confirmAriaLabel={`Confirm reset shared watch clocks while keeping logged minutes for '${task.title}'`}
                                            title="Reset shared Elapsed & Focused watch clocks to 00:00 without deleting logged minutes or completed steps"
                                            icon="timer"
                                            iconClassName="w-3 h-3"
                                            compact
                                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 rounded-md transition-colors whitespace-nowrap"
                                            confirmClassName="inline-flex items-center font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-md transition-colors whitespace-nowrap shrink-0 px-1.5 py-0.5 text-[10px]"
                                          />
                                        )}
                                        {onResetTaskTimer && hasLoggedTime && (
                                          <ConfirmDeleteButton
                                            key={`sc-del-idle-${task.id}`}
                                            onConfirm={() => onResetTaskTimer(task.id, 'time')}
                                            label="Delete Time"
                                            confirmLabel="Confirm Delete"
                                            ariaLabel={`Delete logged time for '${task.title}'`}
                                            confirmAriaLabel={`Confirm delete logged time for '${task.title}'`}
                                            title="Delete recorded timer, splits, and logged minutes"
                                            icon="trash"
                                            iconClassName="w-3 h-3"
                                            compact
                                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 rounded-md transition-colors whitespace-nowrap"
                                          />
                                        )}
                                        {onResetTaskTimer && hasAnyProgress && (
                                          <ConfirmDeleteButton
                                            key={`sc-reset-idle-${task.id}`}
                                            onConfirm={() => onResetTaskTimer(task.id, 'all')}
                                            label="Reset All"
                                            confirmLabel="Confirm Reset"
                                            ariaLabel={`Reset everything for '${task.title}'`}
                                            confirmAriaLabel={`Confirm reset everything for '${task.title}'`}
                                            title="Reset time, splits, and completion checkboxes"
                                            icon="rotate"
                                            iconClassName="w-3 h-3"
                                            compact
                                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#13192D] hover:bg-rose-500/15 hover:text-rose-700 dark:hover:text-rose-300 border border-slate-200 dark:border-[#242B45] rounded-md transition-colors whitespace-nowrap"
                                          />
                                        )}
                                        {onOpenStopwatch && (
                                          <button
                                            type="button"
                                            onClick={() => onOpenStopwatch(task.id)}
                                            aria-label={`Open circular stopwatch for '${task.title}'`}
                                            title="Open circular stopwatch tab for this task"
                                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#13192D] hover:text-violet-600 dark:hover:text-violet-300 border border-slate-200 dark:border-[#242B45] rounded-md transition-colors whitespace-nowrap"
                                          >
                                            <Timer className="w-3 h-3" aria-hidden="true" />
                                            <span>Stopwatch</span>
                                          </button>
                                        )}
                                        {!task.completed && (
                                          <button
                                            type="button"
                                            onClick={() => onStartTaskTimer(task.id)}
                                            aria-label={`Start timer for '${task.title}'`}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-violet-600 text-white hover:bg-violet-500 rounded-md transition-colors whitespace-nowrap"
                                          >
                                            <Play className="w-3 h-3 text-current" aria-hidden="true" />
                                            <span>Start</span>
                                          </button>
                                        )}
                                      </div>
                                    </>
                                  )}

                                  {isTimerActive && (
                                    <div className="w-full space-y-2">
                                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pb-2 border-b border-slate-200/70 dark:border-white/[0.06] font-mono text-[11px] tabular-nums">
                                        <span
                                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                                            timing.status === 'running'
                                              ? 'text-emerald-700 dark:text-emerald-400'
                                              : 'text-amber-700 dark:text-amber-300'
                                          }`}
                                        >
                                          <span
                                            className={`w-1.5 h-1.5 rounded-full ${
                                              timing.status === 'running'
                                                ? 'bg-emerald-500'
                                                : 'bg-amber-500'
                                            }`}
                                            aria-hidden="true"
                                          />
                                          <span>
                                            Focused: {formatLiveTimerClock(timing.focusedSec)}
                                            {timing.status === 'paused' ? ' (paused)' : ''}
                                          </span>
                                        </span>
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-slate-500 dark:text-slate-400">
                                          <span className="text-sky-700/90 dark:text-sky-400/90">
                                            Elapsed: {formatLiveTimerClock(sharedSession.sharedElapsedSec)}
                                          </span>
                                          {(focusSplits.length > 0 || hasSubtasks) && (
                                            <span
                                              data-testid={`task-step-split-${task.id}`}
                                              title="Focused time since start or last checkmark"
                                            >
                                              Step: {formatLiveTimerClock(currentSplitSec)}
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          {timing.status === 'running' ? (
                                            <button
                                              type="button"
                                              onClick={() => onPauseTaskFocus(task.id)}
                                              aria-label={`Pause focus on '${task.title}'`}
                                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 rounded-md transition-colors whitespace-nowrap"
                                            >
                                              <Pause className="w-3 h-3" aria-hidden="true" />
                                              <span>Pause focus</span>
                                            </button>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => onResumeTaskFocus(task.id)}
                                              aria-label={`Resume focus on '${task.title}'`}
                                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-violet-600 text-white hover:bg-violet-500 rounded-md transition-colors whitespace-nowrap"
                                            >
                                              <Play className="w-3 h-3 text-current" aria-hidden="true" />
                                              <span>Resume</span>
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onRequestMarkSplit
                                                ? onRequestMarkSplit(task.id)
                                                : onRecordTaskFocusSplit(task.id)
                                            }
                                            disabled={currentSplitSec <= 0}
                                            aria-label={`Mark focus checkpoint on '${task.title}'`}
                                            title="Mark a focused time checkpoint without stopping the timer"
                                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#151C32] hover:bg-violet-500/15 hover:text-violet-700 dark:hover:text-violet-300 disabled:opacity-45 disabled:pointer-events-none border border-slate-200 dark:border-[#252E4A] rounded-md transition-colors whitespace-nowrap"
                                          >
                                            <Check className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                                            <span>Mark split</span>
                                          </button>
                                          {onStopAndSaveTaskTimer && (
                                            <button
                                              type="button"
                                              onClick={() => onStopAndSaveTaskTimer(task.id)}
                                              aria-label={`Save and stop timer for '${task.title}'`}
                                              title="Stop timer and save time without finishing task"
                                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 rounded-md transition-colors whitespace-nowrap"
                                            >
                                              <Save className="w-3 h-3" aria-hidden="true" />
                                              <span>Save &amp; Stop</span>
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => onFinishTaskTimer(task.id)}
                                            aria-label={`Finish task '${task.title}'`}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 rounded-md transition-colors whitespace-nowrap"
                                          >
                                            <Square className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                                            <span>Finish</span>
                                          </button>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5">
                                          {onResetTaskTimer && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setOpenTimerResetTaskId((prev) =>
                                                  prev === task.id ? null : task.id
                                                )
                                              }
                                              aria-expanded={openTimerResetTaskId === task.id}
                                              title="Show reset & delete time options"
                                              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border rounded-md transition-colors whitespace-nowrap ${
                                                openTimerResetTaskId === task.id
                                                  ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30'
                                                  : 'text-slate-500 dark:text-slate-400 bg-slate-100/80 dark:bg-[#13192D] hover:text-slate-800 dark:hover:text-slate-200 border-slate-200 dark:border-[#242B45]'
                                              }`}
                                            >
                                              <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                              <span>Reset</span>
                                            </button>
                                          )}
                                          {onOpenStopwatch && (
                                            <button
                                              type="button"
                                              onClick={() => onOpenStopwatch(task.id)}
                                              aria-label={`Open circular stopwatch for '${task.title}'`}
                                              title="Open circular stopwatch tab"
                                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-[#13192D] hover:text-violet-600 dark:hover:text-violet-300 border border-slate-200 dark:border-[#242B45] rounded-md transition-colors whitespace-nowrap"
                                            >
                                              <Timer className="w-3 h-3" aria-hidden="true" />
                                              <span>Watch</span>
                                            </button>
                                          )}
                                        </div>
                                      </div>

                                      {onResetTaskTimer && openTimerResetTaskId === task.id && (
                                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                                          <ConfirmDeleteButton
                                            key={`sc-reset-watch-active-${task.id}`}
                                            onConfirm={() => onResetTaskTimer(task.id, 'watch')}
                                            label="Reset Watch"
                                            confirmLabel="Confirm Watch Reset"
                                            ariaLabel={`Reset watch clocks to 00:00 while keeping logged minutes for '${task.title}'`}
                                            confirmAriaLabel={`Confirm reset watch clocks while keeping logged minutes for '${task.title}'`}
                                            title="Reset Elapsed & Focused watch clocks to 00:00 without deleting logged minutes or completed steps"
                                            icon="timer"
                                            iconClassName="w-3 h-3"
                                            compact
                                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 rounded-md transition-colors whitespace-nowrap"
                                            confirmClassName="inline-flex items-center font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-md transition-colors whitespace-nowrap shrink-0 px-1.5 py-0.5 text-[10px]"
                                          />
                                          <ConfirmDeleteButton
                                            key={`sc-del-active-${task.id}`}
                                            onConfirm={() => onResetTaskTimer(task.id, 'time')}
                                            label="Delete Time"
                                            confirmLabel="Confirm Delete"
                                            ariaLabel={`Delete timer and logged time for '${task.title}'`}
                                            confirmAriaLabel={`Confirm delete timer and logged time for '${task.title}'`}
                                            title="Delete Focused, Elapsed, splits, and logged minutes"
                                            icon="trash"
                                            iconClassName="w-3 h-3"
                                            compact
                                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 rounded-md transition-colors whitespace-nowrap"
                                          />
                                          <ConfirmDeleteButton
                                            key={`sc-reset-active-${task.id}`}
                                            onConfirm={() => onResetTaskTimer(task.id, 'all')}
                                            label="Reset All"
                                            confirmLabel="Confirm Reset"
                                            ariaLabel={`Reset everything for '${task.title}'`}
                                            confirmAriaLabel={`Confirm reset everything for '${task.title}'`}
                                            title="Reset time, splits, and completion checkboxes"
                                            icon="rotate"
                                            iconClassName="w-3 h-3"
                                            compact
                                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#13192D] hover:bg-rose-500/15 hover:text-rose-700 dark:hover:text-rose-300 border border-slate-200 dark:border-[#242B45] rounded-md transition-colors whitespace-nowrap"
                                          />
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {timing.status === 'finished' && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums">
                                        <span
                                          className={`inline-flex items-center gap-1 font-semibold ${
                                            task.completed
                                              ? 'text-emerald-700 dark:text-emerald-300'
                                              : 'text-sky-700 dark:text-sky-300'
                                          }`}
                                        >
                                          <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                          <span>
                                            Focused: {formatSavedStudyDuration(timing.focusedSec)}
                                            {!task.completed ? ' (saved)' : ''}
                                          </span>
                                        </span>
                                        <span className="text-slate-600 dark:text-slate-300">
                                          Elapsed: {formatSavedStudyDuration(sharedSession.sharedElapsedSec)}
                                        </span>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1 ml-auto">
                                        {!task.completed && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                (onContinueTaskFocus ?? onResumeTaskFocus)(task.id)
                                              }
                                              aria-label={`Continue focus session for '${task.title}'`}
                                              title="Continue this session keeping shared Elapsed and prior Focused time"
                                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-violet-600 text-white hover:bg-violet-500 rounded-md transition-colors whitespace-nowrap"
                                            >
                                              <Play className="w-2.5 h-2.5 text-current" aria-hidden="true" />
                                              <span>Continue</span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => onStartTaskTimer(task.id)}
                                              aria-label={`Start fresh timer for '${task.title}'`}
                                              title="Start a brand new focus clock from 00:00 while keeping logged minutes"
                                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-500/15 rounded-md transition-colors whitespace-nowrap"
                                            >
                                              <Play className="w-2.5 h-2.5" aria-hidden="true" />
                                              <span>Start Fresh</span>
                                            </button>
                                          </>
                                        )}
                                        {onResetTaskTimer && (
                                          <>
                                            <ConfirmDeleteButton
                                              key={`sc-reset-watch-fin-${task.id}`}
                                              onConfirm={() => onResetTaskTimer(task.id, 'watch')}
                                              label="Reset Watch"
                                              confirmLabel="Confirm Watch Reset"
                                              ariaLabel={`Reset shared Elapsed and Focused watch clocks to 00:00 while keeping logged minutes for '${task.title}'`}
                                              confirmAriaLabel={`Confirm reset shared watch clocks while keeping logged minutes for '${task.title}'`}
                                              title="Reset shared Elapsed & Focused watch clocks to 00:00 without deleting logged minutes or completed steps"
                                              icon="timer"
                                              iconClassName="w-3 h-3"
                                              compact
                                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/15 rounded-md transition-colors whitespace-nowrap"
                                              confirmClassName="inline-flex items-center font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-md transition-colors whitespace-nowrap shrink-0 px-1.5 py-0.5 text-[10px]"
                                            />
                                            <ConfirmDeleteButton
                                              key={`sc-del-fin-${task.id}`}
                                              onConfirm={() => onResetTaskTimer(task.id, 'time')}
                                              label="Delete Time"
                                              confirmLabel="Confirm Delete"
                                              ariaLabel={`Delete timer and logged time for '${task.title}'`}
                                              confirmAriaLabel={`Confirm delete timer and logged time for '${task.title}'`}
                                              title="Delete Focused, splits, and logged minutes"
                                              icon="trash"
                                              iconClassName="w-3 h-3"
                                              compact
                                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 rounded-md transition-colors whitespace-nowrap"
                                            />
                                            <ConfirmDeleteButton
                                              key={`sc-reset-fin-${task.id}`}
                                              onConfirm={() => onResetTaskTimer(task.id, 'all')}
                                              label="Reset All"
                                              confirmLabel="Confirm Reset"
                                              ariaLabel={`Reset everything for '${task.title}'`}
                                              confirmAriaLabel={`Confirm reset everything for '${task.title}'`}
                                              title="Reset time, splits, and completion checkboxes"
                                              icon="rotate"
                                              iconClassName="w-3 h-3"
                                              compact
                                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-rose-500/15 hover:text-rose-700 dark:hover:text-rose-300 rounded-md transition-colors whitespace-nowrap"
                                            />
                                          </>
                                        )}
                                        {onOpenStopwatch && (
                                          <button
                                            type="button"
                                            onClick={() => onOpenStopwatch(task.id)}
                                            aria-label={`Open circular stopwatch for '${task.title}'`}
                                            title="Open circular stopwatch tab"
                                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-200/60 dark:bg-[#19213A] hover:text-violet-600 dark:hover:text-violet-300 rounded-md transition-colors whitespace-nowrap"
                                          >
                                            <Timer className="w-3 h-3" aria-hidden="true" />
                                            <span>Watch</span>
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {focusSplits.length > 0 && (
                                  <div
                                    data-testid={`task-splits-list-${task.id}`}
                                    className="pt-1.5 border-t border-slate-200/60 dark:border-[#242B45]/80 flex flex-wrap items-center gap-1.5"
                                  >
                                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-0.5">
                                      Splits:
                                    </span>
                                    {focusSplits.map((sec, idx) => {
                                      const splitMin = splitSecondsToLoggedMinutes(sec) ?? 0.1;
                                      const splitLabel = task.focusSplitLabels?.[idx]?.trim() || '';
                                      const splitHeading = splitLabel || `Split ${idx + 1}`;
                                      const linkedSubId =
                                        task.focusSplitSubtaskIds?.[idx]?.trim() || '';
                                      const isLinkedSubtask = Boolean(
                                        linkedSubId &&
                                          (task.subtasks ?? []).some((s) => s.id === linkedSubId)
                                      );
                                      const selectedThis =
                                        isPickerForTask && activeSplitPicker?.index === idx;
                                      return (
                                        <span
                                          key={idx}
                                          className="inline-flex items-center gap-0.5 max-w-full"
                                        >
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (activeSubtasks.length === 0) return;
                                              if (!isSubtasksOpen) {
                                                setExpandedSubtasks((prev) => ({
                                                  ...prev,
                                                  [task.id]: true,
                                                }));
                                              }
                                              setActiveSplitPicker(
                                                selectedThis
                                                  ? null
                                                  : { taskId: task.id, index: idx, minutes: splitMin }
                                              );
                                            }}
                                            title={
                                              activeSubtasks.length > 0
                                                ? `${splitHeading}${isLinkedSubtask ? ' (subtask)' : ''} (${formatSavedStudyDuration(sec)}) — click to apply ${splitMin}m to a subtask's Actual time`
                                                : `${splitHeading}: ${formatSavedStudyDuration(sec)}`
                                            }
                                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono text-[10px] tabular-nums transition-colors max-w-full ${
                                              selectedThis
                                                ? 'bg-violet-600 text-white border-violet-600'
                                                : 'bg-slate-100/80 dark:bg-[#13192D] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#2A3352] hover:border-violet-500/50'
                                            }`}
                                          >
                                            <Check className="w-2.5 h-2.5 text-emerald-500 shrink-0" aria-hidden="true" />
                                            <span className="truncate max-w-[14rem]">
                                              {splitHeading}: {formatSavedStudyDuration(sec)}
                                            </span>
                                            {activeSubtasks.length > 0 && (
                                              <span className="opacity-75">→ Subtask</span>
                                            )}
                                          </button>
                                          {onRequestEditSplit && (
                                            <button
                                              type="button"
                                              onClick={() => onRequestEditSplit(task.id, idx)}
                                              aria-label={`Edit split '${splitHeading}'`}
                                              title={`Edit "${splitHeading}"`}
                                              className="p-0.5 rounded text-slate-400 hover:text-violet-600 dark:hover:text-violet-300 hover:bg-violet-500/10 transition-colors shrink-0"
                                            >
                                              <Pencil className="w-3 h-3" aria-hidden="true" />
                                            </button>
                                          )}
                                        </span>
                                      );
                                    })}

                                    {isPickerForTask && activeSubtasks.length > 0 && (
                                      <div className="w-full mt-1 p-2 rounded bg-white dark:bg-[#0B0F1A] border border-violet-500/35 flex flex-wrap items-center gap-1.5">
                                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                          Put {activeSplitPicker.minutes}m into Actual time for:
                                        </span>
                                        {activeSubtasks.map((s) => (
                                          <button
                                            key={s.id}
                                            type="button"
                                            onClick={() => {
                                              onUpdateSubtaskTiming(task.id, s.id, {
                                                plannedMinutes: s.plannedMinutes,
                                                actualMinutes: activeSplitPicker.minutes,
                                              });
                                              setActiveSplitPicker(null);
                                            }}
                                            className="px-2 py-0.5 text-[11px] font-medium rounded border border-violet-500/30 bg-violet-500/10 hover:bg-violet-500/20 text-violet-700 dark:text-violet-300 transition-colors"
                                          >
                                            {s.title.slice(0, 28)}
                                            {s.actualMinutes ? ` (${s.actualMinutes}m)` : ''}
                                          </button>
                                        ))}
                                        <button
                                          type="button"
                                          onClick={() => setActiveSplitPicker(null)}
                                          className="ml-auto text-[11px] text-slate-400 hover:text-slate-200 px-1.5"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* Optional Task Duration Editor */}
                          {isTimingOpen && !isEditing && (
                            <div className="mt-2 ml-6 flex flex-wrap items-center gap-2 p-2 rounded-md bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45] text-xs">
                              {resolvedDur.plannedFromSubtasks ? (
                                <span
                                  title="Target time is automatically summed from active timed subtasks"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-mono text-[11px]"
                                >
                                  Target: {resolvedDur.plannedMinutes}m (from subtasks)
                                </span>
                              ) : (
                                <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                                  <span>Target (min):</span>
                                  <DecimalMinutesInput
                                    value={task.plannedMinutes}
                                    onCommit={(nextVal) =>
                                      onUpdateTaskTiming(task.id, {
                                        plannedMinutes: nextVal,
                                        actualMinutes: task.actualMinutes,
                                        targetOnly: true,
                                      })
                                    }
                                    ariaLabel={`Target minutes for ${task.title}`}
                                    placeholder="e.g. 4.5"
                                    title="Target minutes (decimals like 4.5 allowed)"
                                    className="w-20 px-2 py-1 text-xs font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded focus:outline-none focus:border-violet-500"
                                  />
                                </label>
                              )}
                              {resolvedDur.actualFromSubtasks ? (
                                <span
                                  title="Actual time is automatically summed from active timed subtasks"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-mono text-[11px]"
                                >
                                  Actual: {resolvedDur.actualMinutes}m (from subtasks)
                                </span>
                              ) : (
                                <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                                  <span>Actual (min):</span>
                                  <DecimalMinutesInput
                                    value={displayedTaskActual}
                                    commitOnBlurOrEnter
                                    onCommit={(nextVal) =>
                                      onUpdateTaskTiming(task.id, {
                                        plannedMinutes: task.plannedMinutes,
                                        actualMinutes: nextVal,
                                      })
                                    }
                                    ariaLabel={`Actual minutes for ${task.title}`}
                                    placeholder="e.g. 4.5"
                                    title="Type actual minutes, then press Enter or tap the checkmark to confirm"
                                    className="w-20 px-2 py-1 text-xs font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded focus:outline-none focus:border-violet-500"
                                  />
                                </label>
                              )}
                              {((!resolvedDur.plannedFromSubtasks && task.plannedMinutes) ||
                                (!resolvedDur.actualFromSubtasks &&
                                  (task.actualMinutes || displayedTaskActual !== undefined))) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateTaskTiming(task.id, {
                                      plannedMinutes: resolvedDur.plannedFromSubtasks
                                        ? task.plannedMinutes
                                        : undefined,
                                      actualMinutes: resolvedDur.actualFromSubtasks
                                        ? task.actualMinutes
                                        : undefined,
                                    })
                                  }
                                  className="text-[11px] text-slate-500 hover:text-rose-500"
                                >
                                  Clear
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setOpenTimingTaskId(null)}
                                aria-label={`Close time editor for '${task.title}'`}
                                className="ml-auto inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#141A30] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 border border-slate-200 dark:border-[#242B45] rounded transition-colors"
                              >
                                <X className="w-3 h-3" aria-hidden="true" />
                                <span>Close</span>
                              </button>
                            </div>
                          )}

                          {hasSubtasks && activeSubtasks.length > 0 && !isEditing && (
                            <div
                              className="mt-2.5 ml-0 sm:ml-6 h-1 bg-slate-200/70 dark:bg-[#1A213A] rounded-full overflow-hidden"
                              aria-hidden="true"
                            >
                              <div
                                className={`h-full transition-transform duration-300 origin-left ${
                                  taskPct >= 100
                                    ? 'bg-emerald-500'
                                    : 'bg-violet-500'
                                }`}
                                style={{
                                  transform: `scaleX(${Math.min(
                                    1,
                                    taskProgress > 0 ? Math.max(0.02, taskProgress) : 0
                                  )})`,
                                }}
                              />
                            </div>
                          )}

                          {/* Expandable Subtasks Area */}
                          {isSubtasksOpen && !isEditing && (
                            <div className="mt-3 ml-0 sm:ml-6 pl-3 border-l-2 border-slate-200/80 dark:border-white/[0.09] space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200/60 dark:border-white/[0.07]">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    Subtasks{subtasks.length > 0 ? ` (${subtasks.length})` : ''}
                                  </span>
                                  {(resolvedDur.plannedFromSubtasks || resolvedDur.actualFromSubtasks) && (
                                    <>
                                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                                        ·
                                      </span>
                                      <span className="font-mono text-[11px] font-medium text-emerald-600/90 dark:text-emerald-400/90 tabular-nums whitespace-nowrap">
                                        Total:{' '}
                                        {resolvedDur.plannedMinutes && resolvedDur.actualMinutes
                                          ? `${resolvedDur.actualMinutes}m spent · ${resolvedDur.plannedMinutes}m goal`
                                          : resolvedDur.plannedMinutes
                                          ? `${resolvedDur.plannedMinutes}m goal`
                                          : `${resolvedDur.actualMinutes}m spent`}
                                      </span>
                                    </>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => closeTaskSubtasks(task.id)}
                                  aria-label={`Close subtasks for '${task.title}'`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 rounded-md transition-colors shrink-0"
                                >
                                  <X className="w-3 h-3" aria-hidden="true" />
                                  <span>Close</span>
                                </button>
                              </div>
                              {subtasks.length > 0 ? (
                                <ul className="space-y-1.5" aria-label={`Subtasks for ${task.title}`}>
                                  {subtasks.map((sub, subIdx) => {
                                    const isCancelled = Boolean(sub.cancelled);
                                    const isNextSubtask =
                                      isNext &&
                                      !isCancelled &&
                                      !sub.completed &&
                                      Boolean(nextSubtaskId) &&
                                      sub.id === nextSubtaskId;
                                    const isEditingSub =
                                      editingSubtask?.taskId === task.id &&
                                      editingSubtask?.subtaskId === sub.id;
                                    const subTimingKey = `${task.id}:${sub.id}`;
                                    const isSubTimingOpen = openTimingSubtaskKey === subTimingKey;
                                    const canReorderSub = subtasks.length >= 2 && !isEditingSub;
                                    const isSubDropTarget = dropTargetSubtaskId === sub.id;
                                    const subBreakItem =
                                      subtaskBreakdown?.items.find((item) => item.id === sub.id) ??
                                      null;
                                    const displayedSubActual = resolveDisplayedActualMinutes(
                                      sub.actualMinutes,
                                      subBreakItem?.focusSec ?? 0
                                    );
                                    const subDur = evaluateDurationPerformance(
                                      sub.plannedMinutes,
                                      sub.actualMinutes,
                                      sub.completed
                                    );

                                    return (
                                      <li
                                        key={sub.id}
                                        draggable={canReorderSub}
                                        onDragStart={(e) => {
                                          if (!canReorderSub) return;
                                          e.stopPropagation();
                                          setDraggingSubtask({ taskId: task.id, id: sub.id });
                                          e.dataTransfer.effectAllowed = 'move';
                                          e.dataTransfer.setData('text/plain', sub.id);
                                        }}
                                        onDragOver={(e) => {
                                          if (
                                            !draggingSubtask ||
                                            draggingSubtask.taskId !== task.id ||
                                            draggingSubtask.id === sub.id
                                          ) {
                                            return;
                                          }
                                          e.preventDefault();
                                          e.stopPropagation();
                                          e.dataTransfer.dropEffect = 'move';
                                          if (dropTargetSubtaskId !== sub.id) {
                                            setDropTargetSubtaskId(sub.id);
                                          }
                                        }}
                                        onDragLeave={() => {
                                          if (dropTargetSubtaskId === sub.id) {
                                            setDropTargetSubtaskId(null);
                                          }
                                        }}
                                        onDrop={(e) => {
                                          if (!draggingSubtask || draggingSubtask.taskId !== task.id) {
                                            return;
                                          }
                                          e.preventDefault();
                                          e.stopPropagation();
                                          if (draggingSubtask.id !== sub.id) {
                                            onReorderSubtask(task.id, draggingSubtask.id, sub.id);
                                          }
                                          setDraggingSubtask(null);
                                          setDropTargetSubtaskId(null);
                                        }}
                                        onDragEnd={() => {
                                          setDraggingSubtask(null);
                                          setDropTargetSubtaskId(null);
                                        }}
                                        className={`group space-y-1.5 text-xs py-2.5 px-3 rounded-lg border transition-colors ${
                                          isSubDropTarget
                                            ? 'bg-violet-500/15 border-violet-500/60 ring-1 ring-violet-500'
                                            : isCancelled
                                            ? 'opacity-65 bg-slate-50/40 dark:bg-white/[0.015] border-dashed border-slate-200/60 dark:border-white/[0.05]'
                                            : isNextSubtask
                                            ? 'bg-violet-500/[0.08] border-violet-500/45 border-l-2 border-l-violet-500'
                                            : sub.isBonus
                                            ? 'bg-amber-500/[0.04] border-amber-500/20'
                                            : 'bg-slate-50/70 dark:bg-white/[0.025] border-slate-200/70 dark:border-white/[0.06] hover:border-slate-300/90 dark:hover:border-white/[0.12]'
                                        }`}
                                      >
                                        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between">
                                          {isEditingSub ? (
                                            <div className="flex items-start gap-1.5 flex-1 min-w-0">
                                              <label
                                                htmlFor={`edit-sub-${sub.id}`}
                                                className="sr-only"
                                              >
                                                Edit subtask
                                              </label>
                                              <textarea
                                                id={`edit-sub-${sub.id}`}
                                                rows={Math.min(4, Math.max(1, editSubtaskValue.split('\n').length))}
                                                value={editSubtaskValue}
                                                onChange={(e) => setEditSubtaskValue(e.target.value)}
                                                onKeyDown={(e) => {
                                                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                                                    e.preventDefault();
                                                    saveSubtaskEdit(task.id, sub.id);
                                                  } else if (e.key === 'Escape') {
                                                    setEditingSubtask(null);
                                                  }
                                                }}
                                                maxLength={LIMITS.MAX_TASK_TITLE_LEN}
                                                autoFocus
                                                className="flex-1 min-w-0 px-2 py-1 text-xs leading-snug text-slate-900 dark:text-slate-100 bg-white dark:bg-[#0B0F1A] border border-violet-500 rounded-md focus:outline-none resize-none"
                                              />
                                              <button
                                                type="button"
                                                onClick={() => saveSubtaskEdit(task.id, sub.id)}
                                                aria-label={`Save subtask '${sub.title}'`}
                                                className="p-1 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 rounded shrink-0"
                                              >
                                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => setEditingSubtask(null)}
                                                aria-label="Cancel subtask edit"
                                                className="p-1 text-slate-400 hover:bg-slate-200/60 dark:hover:bg-[#1A2036] rounded shrink-0"
                                              >
                                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                                              </button>
                                            </div>
                                          ) : (
                                            <>
                                              {isCancelled ? (
                                                <div className="flex items-start gap-1.5 flex-1 min-w-0">
                                                  {canReorderSub && (
                                                    <span
                                                      title="Drag to reorder step"
                                                      className="hidden sm:inline-flex mt-0.5 text-slate-400 cursor-grab active:cursor-grabbing shrink-0"
                                                      aria-hidden="true"
                                                    >
                                                      <GripVertical className="w-3 h-3" />
                                                    </span>
                                                  )}
                                                  <Ban
                                                    className="mt-0.5 w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                                                    aria-hidden="true"
                                                  />
                                                  {canReorderSub && (
                                                    <span className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                                                      {subIdx + 1}.
                                                    </span>
                                                  )}
                                                  <div className="flex-1 min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                                    <span className="line-through text-slate-400 dark:text-slate-500 leading-snug whitespace-pre-wrap break-words">
                                                      {sub.title}
                                                    </span>
                                                    <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400 whitespace-nowrap">
                                                      Skipped
                                                    </span>
                                                  </div>
                                                </div>
                                              ) : (
                                                <div className="flex items-start gap-1.5 flex-1 min-w-0">
                                                  {canReorderSub && (
                                                    <span
                                                      title="Drag to reorder step"
                                                      className="hidden sm:inline-flex mt-0.5 text-slate-400 dark:text-slate-500 cursor-grab active:cursor-grabbing shrink-0"
                                                      aria-hidden="true"
                                                    >
                                                      <GripVertical className="w-3 h-3" />
                                                    </span>
                                                  )}
                                                  <div className="flex-1 min-w-0 space-y-1">
                                                    <label
                                                      htmlFor={`sub-check-${task.id}-${sub.id}`}
                                                      className="flex items-start gap-1.5 cursor-pointer"
                                                    >
                                                      <input
                                                        id={`sub-check-${task.id}-${sub.id}`}
                                                        type="checkbox"
                                                        checked={sub.completed}
                                                        onChange={() => onToggleSubtask(task.id, sub.id)}
                                                        className="mt-0.5 w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 accent-violet-500 cursor-pointer shrink-0"
                                                      />
                                                      {canReorderSub && (
                                                        <span className="mt-0.5 font-mono text-[10px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                                                          {subIdx + 1}.
                                                        </span>
                                                      )}
                                                      <span
                                                        className={`flex-1 min-w-0 leading-snug whitespace-pre-wrap break-words ${
                                                          sub.completed
                                                            ? 'line-through text-slate-400 dark:text-slate-500'
                                                            : 'text-slate-700 dark:text-slate-200'
                                                        }`}
                                                      >
                                                        {sub.title}
                                                      </span>
                                                    </label>
                                                    {(isNextSubtask || sub.isBonus || subDur.label) && (
                                                      <div className="pl-6 pt-0.5 flex flex-wrap items-center gap-1.5">
                                                        {isNextSubtask && (
                                                          <span className="text-[10px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-300 whitespace-nowrap">
                                                            Next
                                                          </span>
                                                        )}
                                                        {isNextSubtask && (sub.isBonus || subDur.label) && (
                                                          <span className="text-slate-400" aria-hidden="true">·</span>
                                                        )}
                                                        {sub.isBonus && (
                                                          <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-300 whitespace-nowrap">
                                                            Bonus
                                                          </span>
                                                        )}
                                                        {subDur.label && (
                                                          <button
                                                            type="button"
                                                            onClick={() =>
                                                              setOpenTimingSubtaskKey((prev) =>
                                                                prev === subTimingKey ? null : subTimingKey
                                                              )
                                                            }
                                                            aria-expanded={isSubTimingOpen}
                                                            title={
                                                              sub.plannedMinutes && !sub.actualMinutes
                                                                ? `${subDur.detail} · Click to log actual time`
                                                                : `${subDur.detail} · Click to edit time`
                                                            }
                                                            className={`inline-flex flex-wrap items-center gap-x-1 gap-y-0.5 px-2 py-0.5 rounded-md font-mono text-[10.5px] font-medium tabular-nums max-w-full leading-snug text-left transition-colors hover:brightness-110 ${
                                                              subDur.status === 'on-time'
                                                                ? 'bg-emerald-500/[0.1] text-emerald-700 dark:text-emerald-300/95'
                                                                : subDur.status === 'over-time'
                                                                ? 'bg-amber-500/[0.1] text-amber-700 dark:text-amber-300/95'
                                                                : 'bg-slate-200/60 dark:bg-white/[0.05] text-slate-600 dark:text-slate-300'
                                                            }`}
                                                          >
                                                            <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                                              <Clock className="w-2.5 h-2.5 shrink-0 opacity-80" aria-hidden="true" />
                                                              <span>{subDur.label}</span>
                                                            </span>
                                                            {sub.plannedMinutes && !sub.actualMinutes && (
                                                              <span className="underline decoration-dotted text-violet-600 dark:text-violet-300 whitespace-nowrap">
                                                                · Log actual
                                                              </span>
                                                            )}
                                                          </button>
                                                        )}
                                                      </div>
                                                    )}
                                                  </div>
                                                </div>
                                              )}

                                              <div className="flex items-center justify-end gap-1 shrink-0 sm:pt-0">
                                                <div className="flex items-center gap-0.5 opacity-45 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                                                {canReorderSub && (
                                                  <>
                                                    <button
                                                      type="button"
                                                      onClick={() => onReorderSubtask(task.id, sub.id, 'up')}
                                                      disabled={subIdx === 0}
                                                      aria-label={`Move subtask '${sub.title}' up`}
                                                      title="Move step up"
                                                      className="p-1 text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 hover:bg-violet-500/10 disabled:opacity-30 disabled:pointer-events-none rounded transition-colors"
                                                    >
                                                      <ArrowUp className="w-3 h-3" aria-hidden="true" />
                                                    </button>
                                                    <button
                                                      type="button"
                                                      onClick={() => onReorderSubtask(task.id, sub.id, 'down')}
                                                      disabled={subIdx === subtasks.length - 1}
                                                      aria-label={`Move subtask '${sub.title}' down`}
                                                      title="Move step down"
                                                      className="p-1 text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 hover:bg-violet-500/10 disabled:opacity-30 disabled:pointer-events-none rounded transition-colors"
                                                    >
                                                      <ArrowDown className="w-3 h-3" aria-hidden="true" />
                                                    </button>
                                                  </>
                                                )}
                                                {!isCancelled && (
                                                  <>
                                                    {(() => {
                                                      const safeNowMs = Math.max(
                                                        nowMs,
                                                        task.timerStartedAt ?? 0,
                                                        task.focusResumedAt ?? 0
                                                      );
                                                      const tSnap = computeStudyTaskTimings(task, safeNowMs);
                                                      const splitSecNow = computeCurrentFocusSplitSec(
                                                        task,
                                                        safeNowMs
                                                      );
                                                      const canQuickLogSplit =
                                                        (tSnap.status === 'running' ||
                                                          tSnap.status === 'paused') &&
                                                        splitSecNow > 0;
                                                      if (!canQuickLogSplit) return null;
                                                      const quickMin =
                                                        splitSecondsToLoggedMinutes(splitSecNow) ?? 0.1;
                                                      return (
                                                        <button
                                                          type="button"
                                                          onClick={() =>
                                                            onRecordTaskFocusSplit(task.id, sub.id)
                                                          }
                                                          aria-label={`Log ${quickMin}m focused time to '${sub.title}'`}
                                                          title={`Record step checkpoint (${formatSavedStudyDuration(splitSecNow)}) and save ${quickMin}m into Actual time`}
                                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-violet-500/15 hover:bg-violet-500/25 text-violet-700 dark:text-violet-300 border border-violet-500/30 font-mono text-[10px] font-semibold transition-colors whitespace-nowrap"
                                                        >
                                                          <Check
                                                            className="w-2.5 h-2.5 stroke-[2.5]"
                                                            aria-hidden="true"
                                                          />
                                                          <span>{quickMin}m</span>
                                                        </button>
                                                      );
                                                    })()}
                                                    <span aria-hidden="true" className="hidden sm:inline-block w-px h-3.5 bg-slate-200 dark:bg-white/[0.1] mx-0.5" />
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setOpenTimingSubtaskKey((prev) =>
                                                          prev === subTimingKey ? null : subTimingKey
                                                        )
                                                      }
                                                      aria-expanded={isSubTimingOpen}
                                                      aria-label={`Set time duration for subtask '${sub.title}'`}
                                                      title="Optional target & actual time (minutes)"
                                                      className={`p-1 rounded transition-colors ${
                                                        isSubTimingOpen ||
                                                        sub.plannedMinutes ||
                                                        sub.actualMinutes ||
                                                        displayedSubActual !== undefined
                                                          ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
                                                          : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#1B223B]'
                                                      }`}
                                                    >
                                                      <Clock className="w-3 h-3" aria-hidden="true" />
                                                    </button>
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        onToggleSubtaskBonus(task.id, sub.id)
                                                      }
                                                      aria-pressed={Boolean(sub.isBonus)}
                                                      aria-label={`Mark subtask '${sub.title}' as bonus`}
                                                      title={
                                                        sub.isBonus
                                                          ? 'Bonus step (click to make regular)'
                                                          : 'Mark step as bonus'
                                                      }
                                                      className={`p-1 rounded transition-colors ${
                                                        sub.isBonus
                                                          ? 'text-amber-500 hover:bg-amber-500/15'
                                                          : 'text-slate-400 hover:text-amber-500 hover:bg-amber-500/10'
                                                      }`}
                                                    >
                                                      <Star
                                                        className="w-3 h-3"
                                                        fill={sub.isBonus ? 'currentColor' : 'none'}
                                                        aria-hidden="true"
                                                      />
                                                    </button>
                                                  </>
                                                )}
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    startSubtaskEdit(task.id, sub.id, sub.title)
                                                  }
                                                  aria-label={`Edit subtask '${sub.title}'`}
                                                  title="Edit subtask"
                                                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#1B223B] rounded transition-colors"
                                                >
                                                  <Pencil className="w-3 h-3" aria-hidden="true" />
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => onToggleCancelSubtask(task.id, sub.id)}
                                                  aria-label={
                                                    isCancelled
                                                      ? `Restore subtask '${sub.title}'`
                                                      : `Mark subtask '${sub.title}' as skipped`
                                                  }
                                                  title={
                                                    isCancelled
                                                      ? 'Restore subtask'
                                                      : 'Mark skipped (keep visible, excluded from completion)'
                                                  }
                                                  className={`p-1 rounded transition-colors ${
                                                    isCancelled
                                                      ? 'text-amber-600 dark:text-amber-400 hover:bg-amber-500/15'
                                                      : 'text-slate-400 hover:text-amber-500 hover:bg-amber-500/10'
                                                  }`}
                                                >
                                                  {isCancelled ? (
                                                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                                  ) : (
                                                    <Ban className="w-3 h-3" aria-hidden="true" />
                                                  )}
                                                </button>
                                                <ConfirmDeleteButton
                                                  onConfirm={() => onDeleteSubtask(task.id, sub.id)}
                                                  ariaLabel={`Delete subtask '${sub.title}'`}
                                                  title="Delete subtask permanently"
                                                  icon="x"
                                                  iconClassName="w-3 h-3"
                                                  compact
                                                  className="p-1 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded transition-colors"
                                                />
                                                </div>
                                              </div>
                                            </>
                                          )}
                                        </div>

                                        {isSubTimingOpen && !isEditingSub && !isCancelled && (
                                          <div className="ml-5 flex flex-wrap items-center gap-2 p-1.5 rounded bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45]">
                                              <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                                                <span>Target (m):</span>
                                                <DecimalMinutesInput
                                                  value={sub.plannedMinutes}
                                                  onCommit={(nextVal) =>
                                                    onUpdateSubtaskTiming(task.id, sub.id, {
                                                      plannedMinutes: nextVal,
                                                      actualMinutes: sub.actualMinutes,
                                                      targetOnly: true,
                                                    })
                                                  }
                                                  ariaLabel={`Target minutes for subtask ${sub.title}`}
                                                  placeholder="4.5"
                                                  title="Target minutes (decimals like 4.5 allowed)"
                                                  className="w-16 px-1.5 py-0.5 text-[11px] font-mono bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded focus:outline-none focus:border-violet-500"
                                                />
                                              </label>
                                              <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                                                <span>Actual (m):</span>
                                                <DecimalMinutesInput
                                                  value={displayedSubActual}
                                                  commitOnBlurOrEnter
                                                  onCommit={(nextVal) =>
                                                    onUpdateSubtaskTiming(task.id, sub.id, {
                                                      plannedMinutes: sub.plannedMinutes,
                                                      actualMinutes: nextVal,
                                                    })
                                                  }
                                                  ariaLabel={`Actual minutes for subtask ${sub.title}`}
                                                  placeholder="4.5"
                                                  title="Type actual minutes, then press Enter or tap the checkmark to confirm"
                                                  className="w-16 px-1.5 py-0.5 text-[11px] font-mono bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded focus:outline-none focus:border-violet-500"
                                                />
                                              </label>
                                              {(task.focusSplits?.length ?? 0) > 0 && (
                                                <div className="flex flex-wrap items-center gap-1">
                                                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                                    Use split:
                                                  </span>
                                                  {(task.focusSplits ?? []).map((sec, sIdx) => {
                                                    const m = splitSecondsToLoggedMinutes(sec) ?? 0.1;
                                                    const splitLabel =
                                                      task.focusSplitLabels?.[sIdx]?.trim() || '';
                                                    const chipText = splitLabel
                                                      ? `${splitLabel}: ${m}m`
                                                      : `#${sIdx + 1}: ${m}m`;
                                                    return (
                                                      <button
                                                        key={sIdx}
                                                        type="button"
                                                        title={chipText}
                                                        onClick={() =>
                                                          onUpdateSubtaskTiming(task.id, sub.id, {
                                                            plannedMinutes: sub.plannedMinutes,
                                                            actualMinutes: m,
                                                          })
                                                        }
                                                        className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-violet-500/10 hover:bg-violet-500/20 text-violet-700 dark:text-violet-300 border border-violet-500/25 max-w-[12rem] truncate"
                                                      >
                                                        {chipText}
                                                      </button>
                                                    );
                                                  })}
                                              </div>
                                            )}
                                            {(sub.plannedMinutes ||
                                              sub.actualMinutes ||
                                              displayedSubActual !== undefined) && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onUpdateSubtaskTiming(task.id, sub.id, {
                                                    plannedMinutes: undefined,
                                                    actualMinutes: undefined,
                                                  })
                                                }
                                                className="text-[11px] text-slate-500 hover:text-rose-500"
                                              >
                                                Clear
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => setOpenTimingSubtaskKey(null)}
                                              aria-label={`Close time editor for subtask '${sub.title}'`}
                                              className="ml-auto inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#141A30] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 border border-slate-200 dark:border-[#242B45] rounded transition-colors"
                                            >
                                              <X className="w-3 h-3" aria-hidden="true" />
                                              <span>Close</span>
                                            </button>
                                          </div>
                                        )}
                                      </li>
                                    );
                                  })}
                                </ul>
                              ) : (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Break this task into steps (with optional bonus &amp; time targets).
                                </p>
                              )}

                              {(() => {
                                const isSubtaskMenuOpen = Boolean(openSubtaskMenuByTask[task.id]);
                                const atSubtaskLimit = subtasks.length >= LIMITS.MAX_SUBTASKS;
                                const allGroupedSets = groupTemplatesBySubject(templates, subject);
                                const matchingGroup = allGroupedSets.find(
                                  (g) => g.subject.toLowerCase() === subject.toLowerCase()
                                );
                                const otherGroups = allGroupedSets.filter(
                                  (g) => g.subject.toLowerCase() !== subject.toLowerCase()
                                );
                                const showAllSubjects =
                                  !matchingGroup || Boolean(showAllSubjectsInTaskMenu[task.id]);
                                const visibleGroups = showAllSubjects
                                  ? allGroupedSets
                                  : matchingGroup
                                  ? [matchingGroup]
                                  : [];
                                const otherSetsCount = otherGroups.reduce(
                                  (sum, g) => sum + g.templates.length,
                                  0
                                );

                                if (!isSubtaskMenuOpen) {
                                  return (
                                    <div className="pt-1 flex items-center justify-between gap-2">
                                      <button
                                        type="button"
                                        disabled={atSubtaskLimit}
                                        onClick={() =>
                                          setOpenSubtaskMenuByTask((prev) => ({
                                            ...prev,
                                            [task.id]: true,
                                          }))
                                        }
                                        aria-expanded={false}
                                        aria-label={`Add subtask or custom set to '${task.title}'`}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/15 border border-violet-500/25 rounded-md transition-colors disabled:opacity-45"
                                      >
                                        <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                        <span>
                                          {atSubtaskLimit
                                            ? `Maximum ${LIMITS.MAX_SUBTASKS} subtasks reached`
                                            : 'Add subtask / custom set'}
                                        </span>
                                      </button>
                                    </div>
                                  );
                                }

                                return (
                                  <div className="mt-1.5 rounded-lg border border-slate-200 dark:border-[#242B45] bg-white/95 dark:bg-[#0B0F1A] p-3 space-y-3 shadow-sm">
                                    {/* Submenu Header with Clear Close Button */}
                                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-[#1B223B]">
                                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                                        Add Subtask or Custom Set
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setOpenSubtaskMenuByTask((prev) => ({
                                            ...prev,
                                            [task.id]: false,
                                          }))
                                        }
                                        aria-label={`Close add subtask menu for '${task.title}'`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#141A30] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 border border-slate-200 dark:border-[#242B45] rounded-md transition-colors shrink-0"
                                      >
                                        <X className="w-3 h-3" aria-hidden="true" />
                                        <span>Close</span>
                                      </button>
                                    </div>

                                    {/* Manual Subtask Form (Clean 2-row responsive layout) */}
                                    <form
                                      onSubmit={(e) => handleSubtaskSubmit(e, task.id)}
                                      className="space-y-2"
                                    >
                                      <textarea
                                        rows={Math.min(
                                          3,
                                          Math.max(1, (subtaskDrafts[task.id] ?? '').split('\n').length)
                                        )}
                                        value={subtaskDrafts[task.id] ?? ''}
                                        onChange={(e) =>
                                          setSubtaskDrafts((prev) => ({
                                            ...prev,
                                            [task.id]: e.target.value,
                                          }))
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                                            e.preventDefault();
                                            handleSubtaskSubmit(e, task.id);
                                          }
                                        }}
                                        maxLength={LIMITS.MAX_TASK_TITLE_LEN}
                                        aria-label={`New subtask for '${task.title}'`}
                                        placeholder="Add a subtask..."
                                        className="w-full px-2.5 py-1.5 text-xs leading-snug text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-md placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500 resize-none"
                                      />
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <input
                                          type="number"
                                          step="any"
                                          inputMode="decimal"
                                          min={0.01}
                                          max={LIMITS.MAX_MINUTES}
                                          value={subtaskPlannedDrafts[task.id] ?? ''}
                                          onChange={(e) =>
                                            setSubtaskPlannedDrafts((prev) => ({
                                              ...prev,
                                              [task.id]: e.target.value,
                                            }))
                                          }
                                          aria-label={`Optional target minutes for new subtask in ${task.title}`}
                                          placeholder="min"
                                          title="Optional target duration in minutes (decimals like 4.5 allowed)"
                                          className="w-20 px-2 py-1 text-xs font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-md placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSubtaskBonusDrafts((prev) => ({
                                              ...prev,
                                              [task.id]: !prev[task.id],
                                            }))
                                          }
                                          aria-pressed={Boolean(subtaskBonusDrafts[task.id])}
                                          title="Mark new subtask as bonus"
                                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                                            subtaskBonusDrafts[task.id]
                                              ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                              : 'border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#12172B] text-slate-600 dark:text-slate-300'
                                          }`}
                                        >
                                          <Star
                                            className="w-3 h-3"
                                            fill={subtaskBonusDrafts[task.id] ? 'currentColor' : 'none'}
                                            aria-hidden="true"
                                          />
                                          <span>Bonus</span>
                                        </button>
                                        <button
                                          type="submit"
                                          disabled={atSubtaskLimit}
                                          className="ml-auto inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 rounded-md shrink-0 transition-colors"
                                        >
                                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                                          <span>Add</span>
                                        </button>
                                      </div>
                                    </form>

                                    {/* Custom Subtask Sets Menu (Non-destructive append) */}
                                    <div className="rounded-md border border-slate-200/80 dark:border-[#1E243B] bg-slate-50/75 dark:bg-[#111629]/70 p-2.5 space-y-2">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                          <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                            Custom Subtask Sets
                                          </p>
                                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                            Appends steps after your existing subtasks
                                          </p>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => openTemplatesBoard(subject)}
                                            className="text-[11px] font-medium text-violet-600 dark:text-violet-400 hover:underline"
                                          >
                                            + New set
                                          </button>
                                          {onOpenTemplatesInSettings && (
                                            <button
                                              type="button"
                                              onClick={onOpenTemplatesInSettings}
                                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400 hover:underline"
                                            >
                                              <LayoutTemplate className="w-3 h-3" aria-hidden="true" />
                                              <span>Manage in Settings</span>
                                            </button>
                                          )}
                                        </div>
                                      </div>

                                      {templates.length === 0 ? (
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                                          No custom sets saved yet. Create sets in Settings (e.g., Arabic Set 1, Chemistry Set 1) to insert them here anytime.
                                        </p>
                                      ) : (
                                        <div className="space-y-2">
                                          {visibleGroups.map((group) => (
                                            <div key={group.subject} className="space-y-1">
                                              <div className="flex items-center justify-between gap-2">
                                                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                                                  {group.subject}
                                                </span>
                                                <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                                                  {group.templates.length}{' '}
                                                  {group.templates.length === 1 ? 'set' : 'sets'}
                                                </span>
                                              </div>
                                              <div className="flex flex-wrap gap-1.5">
                                                {group.templates.map((tpl) => {
                                                  const tplTargetMins = roundMinutesValue(
                                                    (tpl.stepPlannedMinutes ?? []).reduce(
                                                      (sum, m) => sum + (m > 0 ? m : 0),
                                                      0
                                                    )
                                                  );
                                                  const stepPreview = tpl.steps
                                                    .map((st, idx) => {
                                                      const mins = tpl.stepPlannedMinutes?.[idx] ?? 0;
                                                      return mins > 0 ? `${st} (${mins}m)` : st;
                                                    })
                                                    .join(' · ');
                                                  return (
                                                    <button
                                                      key={tpl.id}
                                                      type="button"
                                                      disabled={atSubtaskLimit}
                                                      onClick={() =>
                                                        onApplyTemplateToTask(task.id, tpl.id)
                                                      }
                                                      title={`Append after existing subtasks: ${stepPreview}`}
                                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-violet-700 dark:text-violet-300 bg-white dark:bg-[#0B0F1A] hover:bg-violet-500/10 border border-violet-500/30 rounded-md disabled:opacity-40 transition-colors"
                                                    >
                                                      <Plus
                                                        className="w-3 h-3 shrink-0"
                                                        aria-hidden="true"
                                                      />
                                                      <span>{tpl.name}</span>
                                                      <span className="font-mono text-[10px] text-slate-400">
                                                        ({tpl.steps.length}
                                                        {tplTargetMins > 0 ? ` · ${tplTargetMins}m` : ''})
                                                      </span>
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            </div>
                                          ))}

                                          {matchingGroup && otherSetsCount > 0 && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setShowAllSubjectsInTaskMenu((prev) => ({
                                                  ...prev,
                                                  [task.id]: !prev[task.id],
                                                }))
                                              }
                                              className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 hover:underline"
                                            >
                                              {showAllSubjects
                                                ? `Show only ${subject} sets`
                                                : `Show other subjects (${otherSetsCount})`}
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </div>

                                    {/* Quick Preset / Save as Template Row */}
                                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-[#1B223B]">
                                      {subtasks.length === 0 && (
                                        <button
                                          type="button"
                                          disabled={atSubtaskLimit}
                                          onClick={() => onAddLessonSteps(task.id)}
                                          title={`Add ${LESSON_SUBTASK_PRESET.join(' · ')}`}
                                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-violet-700 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/30 rounded-md shrink-0 disabled:opacity-45"
                                        >
                                          <Sparkles className="w-3 h-3" aria-hidden="true" />
                                          <span>+ Lesson 3-step</span>
                                        </button>
                                      )}

                                      {subtasks.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const sourceSteps =
                                              activeSubtasks.length > 0 ? activeSubtasks : subtasks;
                                            openTemplatesBoard(subject, {
                                              name: `${subject} — ${task.title.slice(0, 32)}`,
                                              steps: sourceSteps.map((s) => s.title),
                                              stepPlannedMinutes: sourceSteps.map(
                                                (s) => sanitizeMinutes(s.plannedMinutes) ?? 0
                                              ),
                                            });
                                          }}
                                          title={`Save these ${subtasks.length} steps as a reusable ${subject} template`}
                                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-md shrink-0"
                                        >
                                          <BookmarkPlus className="w-3 h-3" aria-hidden="true" />
                                          <span>Save current steps as template</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add Study Task Area */}
      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#1A2036]">
        {!isComposerVisible ? (
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="w-full flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-violet-700 dark:text-violet-300 bg-violet-500/5 hover:bg-violet-500/10 border border-dashed border-violet-500/35 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Add a new study task</span>
          </button>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="study-subject-select" className="sr-only">
                Senior 3 subject
              </label>
              <select
                id="study-subject-select"
                value={selectedSubject}
                onChange={(e) => {
                  setSelectedSubject(e.target.value);
                  setSelectedTemplateId(null);
                  if (errorMsg) setErrorMsg('');
                }}
                className="px-3 py-2 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
              >
                {SENIOR_3_SUBJECTS.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
                <option value="Other">Other (type manually)</option>
              </select>

              {selectedSubject === 'Other' && (
                <input
                  type="text"
                  value={customSubject}
                  onChange={(e) => {
                    setCustomSubject(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  maxLength={LIMITS.MAX_SUBJECT_LEN}
                  placeholder="Type subject name..."
                  aria-label="Custom subject name"
                  className="flex-1 min-w-[140px] px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                />
              )}

              <div className="inline-flex items-center gap-1.5">
                <label htmlFor="new-study-planned-min" className="sr-only">
                  Optional target minutes
                </label>
                <input
                  id="new-study-planned-min"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  min={0.01}
                  max={LIMITS.MAX_MINUTES}
                  value={newPlannedMin}
                  onChange={(e) => setNewPlannedMin(e.target.value)}
                  placeholder="Target min"
                  title="Optional duration target in minutes (decimals like 4.5 allowed)"
                  className="w-32 px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                />
              </div>

              <button
                type="button"
                onClick={() => setNewIsBonus((prev) => !prev)}
                aria-pressed={newIsBonus}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  newIsBonus
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#12172B] text-slate-600 dark:text-slate-300 hover:border-amber-500/40'
                }`}
              >
                <Star
                  className="w-3.5 h-3.5"
                  fill={newIsBonus ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
                <span>Bonus task</span>
              </button>

              {tasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  aria-label="Close add study task form"
                  data-testid="close-study-composer-btn"
                  className="ml-auto inline-flex items-center gap-1 px-2.5 py-2 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#141A30] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 border border-slate-200 dark:border-[#242B45] rounded-lg transition-colors whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Close</span>
                </button>
              )}
            </div>

            <div className="flex items-start gap-2">
              <label htmlFor="new-study-task" className="sr-only">
                Add study task
              </label>
              <textarea
                id="new-study-task"
                rows={Math.min(4, Math.max(1, newTitle.split('\n').length))}
                value={newTitle}
                onChange={(e) => {
                  setNewTitle(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                maxLength={LIMITS.MAX_TASK_TITLE_LEN}
                placeholder={
                  newIsBonus
                    ? 'e.g., Extra shift: solve 2 past-paper exams'
                    : 'e.g., Watch lesson 7 chemistry'
                }
                className="flex-1 min-w-0 px-3.5 py-2 text-sm leading-snug text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500 resize-none"
              />
              <button
                type="submit"
                disabled={atLimit}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>

            {/* Optional Subject Templates Picker */}
            <div className="rounded-lg border border-slate-200/80 dark:border-[#1E243B] bg-slate-50/60 dark:bg-[#111629]/60 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {composerTemplates.length > 0
                    ? `${composerSubject} templates (${composerTemplates.length})`
                    : `No custom templates for ${composerSubject} yet`}
                </span>
                <button
                  type="button"
                  onClick={() => openTemplatesBoard(composerSubject)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-600 dark:text-violet-400 hover:underline"
                >
                  <LayoutTemplate className="w-3 h-3" aria-hidden="true" />
                  <span>
                    {composerTemplates.length > 0
                      ? 'Manage templates'
                      : `+ Create ${composerSubject} template`}
                  </span>
                </button>
              </div>

              {composerTemplates.length > 0 && (
                <div
                  role="radiogroup"
                  aria-label={`${composerSubject} subtask templates`}
                  className="flex flex-wrap items-center gap-1.5"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedTemplateId(null)}
                    aria-pressed={!activeComposerTemplate}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                      !activeComposerTemplate
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                        : 'bg-white dark:bg-[#0B0F1A] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45] hover:border-slate-300'
                    }`}
                  >
                    No template
                  </button>
                  {composerTemplates.map((tpl) => {
                    const isSelected = activeComposerTemplate?.id === tpl.id;
                    const tplTargetMins = roundMinutesValue(
                      (tpl.stepPlannedMinutes ?? []).reduce(
                        (sum, m) => sum + (m > 0 ? m : 0),
                        0
                      )
                    );
                    const stepPreview = tpl.steps
                      .map((st, idx) => {
                        const mins = tpl.stepPlannedMinutes?.[idx] ?? 0;
                        return mins > 0 ? `${st} (${mins}m)` : st;
                      })
                      .join(' · ');
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setSelectedTemplateId(isSelected ? null : tpl.id);
                          if (!isSelected) setIncludeLessonSteps(false);
                        }}
                        aria-pressed={isSelected}
                        title={stepPreview}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                          isSelected
                            ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                            : 'bg-white dark:bg-[#0B0F1A] text-violet-700 dark:text-violet-300 border-violet-500/30 hover:bg-violet-500/10'
                        }`}
                      >
                        {tpl.name} ({tpl.steps.length}
                        {tplTargetMins > 0 ? ` · ${tplTargetMins}m` : ''})
                      </button>
                    );
                  })}
                </div>
              )}

              {activeComposerTemplate && (
                <p className="text-[11px] text-violet-700 dark:text-violet-300 leading-relaxed">
                  Will add {activeComposerTemplate.steps.length} steps:{' '}
                  <span className="text-slate-600 dark:text-slate-300">
                    {activeComposerTemplate.steps
                      .map((s, idx) => {
                        const m = activeComposerTemplate.stepPlannedMinutes?.[idx] ?? 0;
                        return m > 0 ? `${idx + 1}. ${s} (${m}m)` : `${idx + 1}. ${s}`;
                      })
                      .join(' · ')}
                  </span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {!activeComposerTemplate ? (
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeLessonSteps}
                    onChange={(e) => setIncludeLessonSteps(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 accent-violet-500"
                  />
                  <span>Include quick 3-step preset (Watch · Solve · See mistakes)</span>
                </label>
              ) : (
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                  Using &ldquo;{activeComposerTemplate.name}&rdquo; template
                </span>
              )}
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                {errorMsg}
              </p>
            )}
          </form>
        )}
      </div>

      <TemplateBoardModal
        open={templateModalOpen}
        templates={templates}
        seed={templateSeed}
        onClose={() => setTemplateModalOpen(false)}
        onSaveTemplate={onSaveTemplate}
        onDeleteTemplate={onDeleteTemplate}
      />
    </section>
  );
}
