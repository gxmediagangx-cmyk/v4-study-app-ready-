'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  HelpCircle,
  ListChecks,
  Pause,
  Pencil,
  Play,
  Plus,
  Save,
  SlidersHorizontal,
  Split,
  Square,
  Target,
  Timer,
} from 'lucide-react';
import {
  computeBreakTimerState,
  computeCurrentFocusSplitSec,
  computeSharedStudySessionStats,
  computeStudyTaskTimings,
  computeSubjectTimeStats,
  computeSubtaskFocusBreakdown,
  findActiveTimerTask,
  formatLiveTimerClock,
  formatSavedStudyDuration,
  isSharedElapsedActive,
  normalizeStopwatchDialDisplayMode,
  normalizeSubject,
  pickStopwatchTask,
  resolveCurrentStopwatchSubtask,
  resolveStopwatchDialDisplay,
  resolveTaskDuration,
  shouldKeepContinuousTaskDial,
  splitSecondsToLoggedMinutes,
  type RetainedDeletedTaskTimer,
  type StopwatchDialDisplayMode,
  type StopwatchLogEntry,
  type StudyTask,
} from '@/lib/daily-tracker';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { DoctorDoomStopwatchFX, useIsDoctorDoomTheme } from './DoctorDoomEffects';
import {
  DoctorDoomArmorWatch,
  DoctorDoomSovereignWatch,
  DoctorDoomWatchSwitcher,
} from './DoctorDoomWatch';
import { IronManStopwatchDial, useIronManThemeState } from './IronManStopwatch';
import { ThorWatch, ThorWatchSwitcher, useIsThorTheme } from './ThorEffects';
import { getIronManPalette } from '@/lib/iron-man-fx';
import {
  getThorStatusPalette,
  normalizeThorWatchStyle,
  THOR_COLORS,
  THOR_STORAGE_KEYS,
  type ThorWatchStyle,
} from '@/lib/thor-fx';
import {
  DOCTOR_DOOM_STORAGE_KEYS,
  DOOM_SOVEREIGN_COLORS,
  getDoomSovereignPalette,
  normalizeDoomWatchStyle,
  type DoctorDoomWatchStyle,
} from '@/lib/doctor-doom-fx';
import { StopwatchHistorySection } from './StopwatchHistorySection';
import { getSubjectIcon } from './subject-icons';

type StopwatchButtonKey =
  | 'finishSubtask'
  | 'markSplit'
  | 'saveStop'
  | 'finishTask'
  | 'startFresh'
  | 'reopenTask'
  | 'resetWatch'
  | 'deleteTime'
  | 'resetEverything'
  | 'buttonGuide';

const STOPWATCH_BUTTONS_KEY = 'ruvo_stopwatch_visible_buttons_v1';
const STOPWATCH_DIAL_MODE_KEY = 'ruvo_stopwatch_dial_display_mode_v1';

const DEFAULT_VISIBLE_BUTTONS: Record<StopwatchButtonKey, boolean> = {
  finishSubtask: true,
  markSplit: true,
  saveStop: true,
  finishTask: true,
  startFresh: true,
  reopenTask: true,
  resetWatch: true,
  deleteTime: true,
  resetEverything: true,
  buttonGuide: true,
};

const STOPWATCH_BUTTON_META: ReadonlyArray<{ key: StopwatchButtonKey; label: string }> = [
  { key: 'finishSubtask', label: 'Finish Subtask' },
  { key: 'markSplit', label: 'Mark Split' },
  { key: 'saveStop', label: 'Save & Stop' },
  { key: 'finishTask', label: 'Finish Task' },
  { key: 'startFresh', label: 'Start Fresh' },
  { key: 'reopenTask', label: 'Reopen Task' },
  { key: 'resetWatch', label: 'Reset Watch' },
  { key: 'deleteTime', label: 'Delete Time' },
  { key: 'resetEverything', label: 'Reset Everything' },
  { key: 'buttonGuide', label: 'Button Guide' },
];

function loadVisibleStopwatchButtons(): Record<StopwatchButtonKey, boolean> {
  if (typeof window === 'undefined') return { ...DEFAULT_VISIBLE_BUTTONS };
  try {
    const raw = window.localStorage.getItem(STOPWATCH_BUTTONS_KEY);
    if (!raw) return { ...DEFAULT_VISIBLE_BUTTONS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_VISIBLE_BUTTONS };
    const next = { ...DEFAULT_VISIBLE_BUTTONS };
    for (const key of Object.keys(DEFAULT_VISIBLE_BUTTONS) as StopwatchButtonKey[]) {
      if (typeof parsed[key] === 'boolean') next[key] = parsed[key];
    }
    return next;
  } catch {
    return { ...DEFAULT_VISIBLE_BUTTONS };
  }
}

const EMPTY_RETAINED_TIMERS: RetainedDeletedTaskTimer[] = [];

interface FocusStopwatchViewProps {
  tasks: StudyTask[];
  retainedTaskTimers?: RetainedDeletedTaskTimer[];
  sharedElapsedStartedAt?: number;
  sharedElapsedStoppedAt?: number;
  localFocusPausedAtMs?: number | null;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  nextTaskId?: string | null;
  nextSubtaskId?: string | null;
  onSetNextTask?: (taskId: string) => void;
  onStartTaskTimer: (id: string) => void;
  onPauseTaskFocus: (id: string) => void;
  onResumeTaskFocus: (id: string) => void;
  onContinueTaskFocus?: (id: string) => void;
  onStopAndSaveTaskTimer?: (id: string, activeSubtaskId?: string) => void;
  onFinishTaskTimer: (id: string, activeSubtaskId?: string) => void;
  onStopRetainedElapsed?: () => void;
  onResetTaskTimer: (id: string, mode?: 'watch' | 'time' | 'all') => void;
  onFinishSubtaskTimer: (taskId: string, subtaskId: string) => void;
  onClearSubtaskTime?: (taskId: string, subtaskId: string) => void;
  onRecordTaskFocusSplit: (taskId: string, subtaskId?: string) => void;
  onRequestMarkSplit?: (taskId: string) => void;
  onRequestEditSplit?: (taskId: string, splitIndex: number) => void;
  onToggleTask: (id: string) => void;
  onToggleSubtask: (taskId: string, subtaskId: string) => void;
  onAddLessonSteps: (taskId: string) => void;
  onOpenStudyPlan: () => void;
  stopwatchLogs?: StopwatchLogEntry[];
  onDeleteStopwatchLog?: (logId: string) => void;
  onClearStopwatchLogs?: () => void;
  preferredSubtaskByTask?: Record<string, string | null>;
  onChangePreferredSubtask?: (taskId: string, subtaskId: string | null) => void;
}

const DIAL_CENTER = 180;
const OUTER_RADIUS = 140;
const INNER_RADIUS = 122;
const OUTER_CIRCUMFERENCE = 2 * Math.PI * OUTER_RADIUS;
const INNER_CIRCUMFERENCE = 2 * Math.PI * INNER_RADIUS;

const DIAL_TICKS = Array.from({ length: 60 }, (_, idx) => {
  const angleRad = ((idx * 6 - 90) * Math.PI) / 180;
  const isMajor = idx % 5 === 0;
  const rInner = isMajor ? 155 : 160;
  const rOuter = 166;
  return {
    idx,
    isMajor,
    x1: Number((DIAL_CENTER + rInner * Math.cos(angleRad)).toFixed(2)),
    y1: Number((DIAL_CENTER + rInner * Math.sin(angleRad)).toFixed(2)),
    x2: Number((DIAL_CENTER + rOuter * Math.cos(angleRad)).toFixed(2)),
    y2: Number((DIAL_CENTER + rOuter * Math.sin(angleRad)).toFixed(2)),
  };
});

export function FocusStopwatchView({
  tasks,
  retainedTaskTimers = EMPTY_RETAINED_TIMERS,
  sharedElapsedStartedAt,
  sharedElapsedStoppedAt,
  localFocusPausedAtMs = null,
  selectedTaskId,
  onSelectTask,
  nextTaskId = null,
  nextSubtaskId = null,
  onSetNextTask,
  onStartTaskTimer,
  onPauseTaskFocus,
  onResumeTaskFocus,
  onContinueTaskFocus,
  onStopAndSaveTaskTimer,
  onFinishTaskTimer,
  onStopRetainedElapsed,
  onResetTaskTimer,
  onFinishSubtaskTimer,
  onClearSubtaskTime,
  onRecordTaskFocusSplit,
  onRequestMarkSplit,
  onRequestEditSplit,
  onToggleTask,
  onToggleSubtask,
  onAddLessonSteps,
  onOpenStudyPlan,
  stopwatchLogs = [],
  onDeleteStopwatchLog,
  onClearStopwatchLogs,
  preferredSubtaskByTask: controlledPreferredSubtasks,
  onChangePreferredSubtask,
}: FocusStopwatchViewProps) {
  const { suitVariant: ironManSuit } = useIronManThemeState();
  const ironManPalette = ironManSuit ? getIronManPalette(ironManSuit) : null;
  const { isDoom } = useIsDoctorDoomTheme();
  const { isThor } = useIsThorTheme();
  const [doomWatchStyle, setDoomWatchStyle] = useState<DoctorDoomWatchStyle>('chronometer');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(DOCTOR_DOOM_STORAGE_KEYS.WATCH_STYLE);
      if (saved) {
        Promise.resolve().then(() => setDoomWatchStyle(normalizeDoomWatchStyle(saved)));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleSelectDoomWatchStyle = (next: DoctorDoomWatchStyle) => {
    setDoomWatchStyle(next);
    try {
      window.localStorage.setItem(DOCTOR_DOOM_STORAGE_KEYS.WATCH_STYLE, next);
    } catch {
      // Ignore storage errors
    }
  };

  const [thorWatchStyle, setThorWatchStyle] = useState<ThorWatchStyle>('asgardian');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THOR_STORAGE_KEYS.WATCH_STYLE);
      if (saved) {
        Promise.resolve().then(() => setThorWatchStyle(normalizeThorWatchStyle(saved)));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleSelectThorWatchStyle = (next: ThorWatchStyle) => {
    setThorWatchStyle(next);
    try {
      window.localStorage.setItem(THOR_STORAGE_KEYS.WATCH_STYLE, next);
    } catch {
      // Ignore storage errors
    }
  };

  const [dialDisplayMode, setDialDisplayMode] = useState<StopwatchDialDisplayMode>('default');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STOPWATCH_DIAL_MODE_KEY);
      if (saved) {
        Promise.resolve().then(() => setDialDisplayMode(normalizeStopwatchDialDisplayMode(saved)));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleSelectDialDisplayMode = (next: StopwatchDialDisplayMode) => {
    setDialDisplayMode(next);
    try {
      window.localStorage.setItem(STOPWATCH_DIAL_MODE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };
  const [localPreferredSubtasks, setLocalPreferredSubtasks] = useState<
    Record<string, string | null>
  >({});
  const preferredSubtaskByTask = controlledPreferredSubtasks ?? localPreferredSubtasks;
  const setPreferredSubtask = (taskId: string, subtaskId: string | null) => {
    if (onChangePreferredSubtask) {
      onChangePreferredSubtask(taskId, subtaskId);
    } else {
      setLocalPreferredSubtasks((prev) => ({ ...prev, [taskId]: subtaskId }));
    }
  };
  const [showButtonGuide, setShowButtonGuide] = useState(false);
  const [showButtonSettings, setShowButtonSettings] = useState(false);
  const [visibleButtons, setVisibleButtons] = useState<Record<StopwatchButtonKey, boolean>>(() =>
    loadVisibleStopwatchButtons()
  );

  const toggleButtonVisibility = (key: StopwatchButtonKey) => {
    setVisibleButtons((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(STOPWATCH_BUTTONS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota issues.
      }
      return next;
    });
  };

  const resetVisibleButtons = () => {
    const next = { ...DEFAULT_VISIBLE_BUTTONS };
    setVisibleButtons(next);
    try {
      window.localStorage.setItem(STOPWATCH_BUTTONS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues.
    }
  };
  const [pendingSwitchTaskId, setPendingSwitchTaskId] = useState<string | null>(null);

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

  const currentTask = useMemo(
    () => pickStopwatchTask(tasks, selectedTaskId, nextTaskId),
    [tasks, selectedTaskId, nextTaskId]
  );

  const runningOrPausedElsewhere = useMemo(() => {
    const active = findActiveTimerTask(tasks);
    if (!active || !currentTask || active.id === currentTask.id) return null;
    return active;
  }, [tasks, currentTask]);

  const groupedTasks = useMemo(() => {
    const groups = new Map<string, StudyTask[]>();
    for (const task of tasks) {
      const subj = normalizeSubject(task.subject);
      const list = groups.get(subj);
      if (list) list.push(task);
      else groups.set(subj, [task]);
    }
    return Array.from(groups.entries());
  }, [tasks]);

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

  const runningSubtaskId = useMemo(() => {
    if (!currentTask || !currentTask.focusResumedAt || currentTask.timerFinishedAt) return null;
    const runningSub = (currentTask.subtasks ?? []).find(
      (s) => !s.cancelled && s.focusResumedAt !== undefined
    );
    return runningSub?.id ?? null;
  }, [currentTask]);

  const currentSubtaskInfo = useMemo(
    () =>
      resolveCurrentStopwatchSubtask(
        currentTask,
        runningSubtaskId ?? (currentTask ? preferredSubtaskByTask[currentTask.id] ?? null : null)
      ),
    [currentTask, runningSubtaskId, preferredSubtaskByTask]
  );

  if (!currentTask) {
    return (
      <div className="space-y-6">
        <section
          aria-label="Focus Stopwatch"
          className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-2xl p-8 sm:p-12 text-center"
        >
          <div className="mx-auto w-14 h-14 rounded-2xl bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#1E243B] flex items-center justify-center text-violet-600 dark:text-violet-400">
            <Timer className="w-7 h-7" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg sm:text-xl font-semibold text-slate-900 dark:text-white">
            No study tasks planned for today
          </h2>
          <p className="mt-2 max-w-md mx-auto text-sm text-slate-600 dark:text-slate-400">
            Add your subjects and tasks in the Study Plan first, then return here to focus with the
            live circular stopwatch.
          </p>
          {(sharedSession.sharedElapsedSec > 0 ||
            sharedSession.totalFocusedSec > 0 ||
            isSharedElapsedRunning) && (
            <div className="mt-5 mx-auto max-w-md rounded-xl bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] px-4 py-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 font-mono tabular-nums">
                <span className="text-sky-700 dark:text-sky-400 font-semibold">
                  Shared Elapsed: {formatLiveTimerClock(sharedSession.sharedElapsedSec)}
                  {isSharedElapsedRunning ? ' · Running' : ''}
                </span>
                {sharedSession.totalFocusedSec > 0 && (
                  <span className="text-violet-700 dark:text-violet-400 font-semibold">
                    Focused: {formatLiveTimerClock(sharedSession.totalFocusedSec)}
                  </span>
                )}
              </div>
              {activeRetainedAnchor ? (
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Started by{' '}
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {activeRetainedAnchor.taskTitle}
                  </span>{' '}
                  ({normalizeSubject(activeRetainedAnchor.subject)}) · Focus timer stopped
                </p>
              ) : isSharedElapsedRunning ? (
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Elapsed clock keeps running until you press Save &amp; Stop.
                </p>
              ) : null}
              <div className="flex flex-wrap items-center justify-center gap-2">
                {isSharedElapsedRunning && onStopRetainedElapsed && (
                  <button
                    type="button"
                    data-testid="stopwatch-save-stop"
                    onClick={onStopRetainedElapsed}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Save className="w-3 h-3" aria-hidden="true" />
                    <span>Save &amp; Stop</span>
                  </button>
                )}
                <ConfirmDeleteButton
                  onConfirm={() => onResetTaskTimer('__watch__', 'watch')}
                  label="Reset Watch"
                  confirmLabel="Confirm Watch Reset"
                  ariaLabel="Reset preserved shared elapsed watch clock to 00:00"
                  confirmAriaLabel="Confirm reset preserved shared elapsed watch clock"
                  icon="timer"
                  iconClassName="w-3 h-3"
                  compact
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 rounded-md transition-colors whitespace-nowrap"
                  confirmClassName="inline-flex items-center font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-md transition-colors whitespace-nowrap shrink-0 px-1.5 py-0.5 text-[10px]"
                />
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onOpenStudyPlan}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-violet-600 text-white hover:bg-violet-500 rounded-xl transition-colors whitespace-nowrap"
          >
            <BookOpen className="w-4 h-4 text-current" aria-hidden="true" />
            <span>Open Study Plan</span>
          </button>
        </section>

        {stopwatchLogs.length > 0 && (
          <StopwatchHistorySection
            logs={stopwatchLogs}
            onDeleteLog={onDeleteStopwatchLog}
            onClearAllLogs={onClearStopwatchLogs}
          />
        )}
      </div>
    );
  }

  const currentSubject = normalizeSubject(currentTask.subject);
  const { Icon: SubjectIcon, color: subjectIconColor } = getSubjectIcon(currentSubject);
  const timing = computeStudyTaskTimings(currentTask, safeNowMs);
  const currentSplitSec = computeCurrentFocusSplitSec(currentTask, safeNowMs);
  const resolvedDur = resolveTaskDuration(currentTask);
  const plannedSec =
    resolvedDur.plannedMinutes && resolvedDur.plannedMinutes > 0
      ? Math.round(resolvedDur.plannedMinutes * 60)
      : null;

  const isRunning = timing.status === 'running';
  const isPaused = timing.status === 'paused';
  const isFinished = timing.status === 'finished';
  const isSavedStopped = isFinished && !currentTask.completed;
  const isCompletedStopped = isFinished && currentTask.completed;
  const isTimerActive = isRunning || isPaused;
  const isOverTarget = Boolean(plannedSec && timing.focusedSec > plannedSec);

  const subtasks = currentTask.subtasks ?? [];
  const activeSubtasks = subtasks.filter((s) => !s.cancelled);
  const cancelledSubtasksCount = subtasks.length - activeSubtasks.length;
  const currentSub = currentSubtaskInfo.subtask;
  const subtaskBreakdown = computeSubtaskFocusBreakdown(
    currentTask,
    safeNowMs,
    currentSub?.id ?? null
  );
  const activeSubBreakdown = currentSub
    ? subtaskBreakdown.items.find((item) => item.id === currentSub.id) ?? null
    : null;
  const activeSubFocusSec = activeSubBreakdown ? activeSubBreakdown.focusSec : currentSplitSec;
  const activeSubProgressSec = activeSubBreakdown
    ? activeSubBreakdown.progressSec
    : activeSubFocusSec;
  const taskGoalProgressSec =
    activeSubtasks.length > 0
      ? Math.max(timing.focusedSec, subtaskBreakdown.totalProgressSec)
      : timing.focusedSec;
  const isOverTaskGoal = Boolean(plannedSec && taskGoalProgressSec > plannedSec);
  const subtaskPlannedMinutes =
    currentSub?.plannedMinutes && currentSub.plannedMinutes > 0
      ? currentSub.plannedMinutes
      : null;
  const subtaskPlannedSec = subtaskPlannedMinutes
    ? Math.round(subtaskPlannedMinutes * 60)
    : null;
  const taskGoalPct = plannedSec
    ? Math.min(100, Math.round((taskGoalProgressSec / plannedSec) * 100))
    : 0;
  const isStepOverTarget = Boolean(subtaskPlannedSec && activeSubProgressSec > subtaskPlannedSec);
  const stepGoalPct = subtaskPlannedSec
    ? Math.min(100, Math.round((activeSubProgressSec / subtaskPlannedSec) * 100))
    : 0;
  const showStepGoalCard = Boolean(subtaskPlannedSec || currentSub);

  // When a subtask is explicitly selected (and no subtask has been auto-advanced
  // after completion), drive the main dial from that subtask's own clock. Once a
  // subtask or task is finished, keep the main watch dial continuous on the full
  // task Focused Time so it never appears to reset back to 00:00.
  const explicitPreferredSubId = preferredSubtaskByTask[currentTask.id] ?? null;
  const hasExplicitSubtaskSelection = Boolean(
    explicitPreferredSubId &&
      activeSubtasks.some((s) => s.id === explicitPreferredSubId)
  );
  const hasCompletedSubtask = activeSubtasks.some((s) => s.completed);
  const keepContinuousTaskDial = shouldKeepContinuousTaskDial({
    taskCompleted: Boolean(currentTask.completed),
    hasSubtask: Boolean(currentSub && activeSubBreakdown),
    hasCompletedSubtask,
    hasExplicitSubtaskSelection,
  });
  const showSubtaskOnWatch = Boolean(
    currentSub && activeSubBreakdown && !keepContinuousTaskDial
  );
  const dialDisplay = resolveStopwatchDialDisplay({
    displayMode: dialDisplayMode,
    taskFocusedSec: timing.focusedSec,
    taskPlannedSec: plannedSec,
    taskOverTarget: isOverTarget,
    currentSplitSec,
    subtaskInfo: showSubtaskOnWatch
      ? {
          stepNumber: currentSubtaskInfo.stepNumber,
          focusSec: activeSubFocusSec,
          plannedSec: subtaskPlannedSec,
          isOverTarget: isStepOverTarget,
        }
      : null,
  });
  const {
    watchFocusSec,
    watchPlannedSec,
    watchOverTarget,
    watchFocusLabel,
    ringKeyPrefix,
    isShowingCurrentSplit,
  } = dialDisplay;

  const dialScaleSec = watchPlannedSec ?? 3600;
  const computeFocusedRingProgress = (sec: number): number => {
    if (sec <= 0) return 0;
    if (watchPlannedSec) {
      return Math.min(1, sec / watchPlannedSec);
    }
    const mod = sec % dialScaleSec;
    return mod === 0 ? 1 : mod / dialScaleSec;
  };
  const computeElapsedRingProgress = (sec: number): number => {
    if (sec <= 0) return 0;
    const mod = sec % 3600;
    return mod === 0 ? 1 : mod / 3600;
  };

  let focusedRatio = computeFocusedRingProgress(watchFocusSec);
  if (isRunning && watchFocusSec > 0 && focusedRatio < 0.015) {
    focusedRatio = 0.015;
  }
  const elapsedRatio = computeElapsedRingProgress(sharedSession.sharedElapsedSec);
  const focusedHoursCompleted = !watchPlannedSec ? Math.floor(watchFocusSec / 3600) : 0;
  const elapsedHoursCompleted = Math.floor(sharedSession.sharedElapsedSec / 3600);

  const outerDashOffset = OUTER_CIRCUMFERENCE * (1 - focusedRatio);
  const innerDashOffset = INNER_CIRCUMFERENCE * (1 - elapsedRatio);

  const outerStrokeClass = isCompletedStopped
    ? 'stroke-emerald-500'
    : isPaused || watchOverTarget
    ? 'stroke-amber-500'
    : 'stroke-emerald-500';

  const outerUnderlayClass = isPaused || watchOverTarget
    ? 'stroke-amber-500/20'
    : 'stroke-emerald-500/20';

  const sweepDotFillClass = isCompletedStopped
    ? 'fill-emerald-500'
    : isPaused || watchOverTarget
    ? 'fill-amber-500'
    : 'fill-emerald-500';

  const focusedTextClass = isPaused || watchOverTarget
    ? 'text-amber-700 dark:text-amber-400'
    : isRunning || isFinished
    ? 'text-emerald-700 dark:text-emerald-400'
    : 'text-slate-900 dark:text-white';

  const focusedDotClass = isPaused || watchOverTarget ? 'bg-amber-500' : 'bg-emerald-500';

  const focusedClockSizeClass =
    watchFocusSec >= 36000
      ? 'text-2xl sm:text-[32px]'
      : watchFocusSec >= 3600
      ? 'text-3xl sm:text-[38px]'
      : 'text-4xl sm:text-[46px]';

  const secondSweepAngle = watchFocusSec * 6;

  const statusLabel = isRunning
    ? 'Running'
    : isPaused
    ? 'Paused'
    : isSavedStopped
    ? 'Saved'
    : isCompletedStopped
    ? 'Finished'
    : currentTask.completed
    ? 'Completed'
    : 'Ready';

  const focusSplits = currentTask.focusSplits ?? [];
  const totalSplitSec = focusSplits.reduce((acc, s) => acc + s, 0);
  const hasWatchToReset = Boolean(
    sharedSession.sharedElapsedSec > 0 ||
      sharedElapsedStartedAt !== undefined ||
      isSharedElapsedRunning ||
      retainedTaskTimers.length > 0 ||
      isTimerActive ||
      isFinished ||
      timing.focusedSec > 0 ||
      timing.elapsedSec > 0
  );
  const hasAnyLoggedTime = Boolean(
    resolvedDur.actualMinutes !== undefined ||
      currentTask.actualMinutes !== undefined ||
      subtasks.some((s) => s.actualMinutes !== undefined) ||
      focusSplits.length > 0 ||
      timing.focusedSec > 0 ||
      timing.elapsedSec > 0
  );
  const hasAnyProgressToReset = Boolean(
    hasAnyLoggedTime || currentTask.completed || subtasks.some((s) => s.completed)
  );

  const currentSubjectStats = subjectTimeStats[currentSubject];

  const handleToggleSubtaskFromWatch = (subtaskId: string) => {
    const targetSub = subtasks.find((s) => s.id === subtaskId);
    const becomingDone = Boolean(targetSub && !targetSub.completed);
    if (
      !controlledPreferredSubtasks &&
      becomingDone &&
      preferredSubtaskByTask[currentTask.id] === subtaskId
    ) {
      setPreferredSubtask(currentTask.id, null);
    }
    onToggleSubtask(currentTask.id, subtaskId);
  };

  const handleFinishSubtask = (subtaskId: string) => {
    if (!controlledPreferredSubtasks) {
      setPreferredSubtask(currentTask.id, null);
    }
    onFinishSubtaskTimer(currentTask.id, subtaskId);
  };

  const isNextTask =
    !currentTask.completed && Boolean(nextTaskId) && currentTask.id === nextTaskId;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-[1.15fr_0.85fr] gap-6 items-start">
      {/* Left: Circular Stopwatch Focal Stage */}
      <section
        aria-label="Circular study stopwatch"
        className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-2xl p-6 sm:p-8 flex flex-col items-center overflow-x-clip"
      >
        {/* Top Subject + Status Bar */}
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm min-w-0">
            <SubjectIcon className={`w-4 h-4 shrink-0 ${subjectIconColor}`} aria-hidden="true" />
            <span className="font-semibold text-slate-900 dark:text-white">{currentSubject}</span>
            <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
              ·
            </span>
            <span
              data-testid="stopwatch-status-label"
              className={`font-medium ${
                isRunning
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : isPaused
                  ? 'text-amber-700 dark:text-amber-300'
                  : isSavedStopped
                  ? 'text-sky-700 dark:text-sky-300'
                  : isFinished || currentTask.completed
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {statusLabel}
            </span>
            {currentSubjectStats &&
              (currentSubjectStats.focusedSec > 0 || currentSubjectStats.elapsedSec > 0) && (
                <>
                  <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
                    ·
                  </span>
                  <span
                    data-testid="stopwatch-subject-totals"
                    className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums"
                  >
                    {currentSubject}: {formatSavedStudyDuration(currentSubjectStats.focusedSec)} focused
                    {sharedSession.sharedElapsedSec > 0
                      ? ` / ${formatSavedStudyDuration(sharedSession.sharedElapsedSec)} shared elapsed`
                      : ''}
                  </span>
                </>
              )}
            {isNextTask && (
              <>
                <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span className="text-violet-600 dark:text-violet-300 font-medium">Up Next</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenStudyPlan}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-300 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Edit in Study Plan</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Pending Mid-Session Switch Prompt */}
        {pendingSwitchTaskId && (() => {
          const targetTask = tasks.find((t) => t.id === pendingSwitchTaskId);
          const runningNow = currentTask && isRunning ? currentTask : runningOrPausedElsewhere;
          if (!targetTask || !runningNow) return null;
          const runningSplit = computeCurrentFocusSplitSec(runningNow, safeNowMs);
          return (
            <div
              role="alertdialog"
              aria-label="Timer still running"
              data-testid="stopwatch-switch-prompt"
              className="w-full mt-4 p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-left space-y-2.5"
            >
              <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 leading-snug">
                Timer is still running on{' '}
                <strong className="font-semibold">{runningNow.title}</strong>. Before switching to{' '}
                <strong className="font-semibold">{targetTask.title}</strong>:
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {runningSplit > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onRecordTaskFocusSplit(runningNow.id, currentTask.id === runningNow.id ? currentSub?.id : undefined);
                      onPauseTaskFocus(runningNow.id);
                      onSelectTask(targetTask.id);
                      setPendingSwitchTaskId(null);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
                  >
                    Split, Pause &amp; Switch
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onPauseTaskFocus(runningNow.id);
                    onSelectTask(targetTask.id);
                    setPendingSwitchTaskId(null);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/80 dark:bg-[#141A2E] text-slate-900 dark:text-white border border-amber-500/35 hover:border-amber-400 transition-colors"
                >
                  Pause &amp; Switch
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTask(targetTask.id);
                    setPendingSwitchTaskId(null);
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg text-amber-900 dark:text-amber-200 hover:bg-amber-500/15 transition-colors"
                >
                  Keep Running
                </button>
                <button
                  type="button"
                  onClick={() => setPendingSwitchTaskId(null)}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          );
        })()}

        {/* Independent Shared Elapsed Timer Banner When No Live Task Is Active */}
        {isSharedElapsedRunning && !hasActiveLiveTask && (
          <div
            data-testid="stopwatch-retained-elapsed-banner"
            className="w-full mt-4 px-3.5 py-2.5 rounded-xl bg-sky-500/10 border border-sky-500/25 flex flex-wrap items-center justify-between gap-2 text-xs"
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

        {/* Active/Paused Timer Banner When Viewing Another Task */}
        {runningOrPausedElsewhere && (() => {
          const isOtherRunning = Boolean(runningOrPausedElsewhere.focusResumedAt);
          return (
            <div className="w-full mt-4 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#1E243B] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-300 truncate">
                {isOtherRunning ? 'Active timer running on ' : 'Paused timer on '}
                <span className="font-semibold text-slate-900 dark:text-white">
                  {normalizeSubject(runningOrPausedElsewhere.subject)}
                </span>{' '}
                · {runningOrPausedElsewhere.title}
              </span>
              <button
                type="button"
                onClick={() => onSelectTask(runningOrPausedElsewhere.id)}
                className="font-semibold text-violet-600 dark:text-violet-300 hover:underline whitespace-nowrap shrink-0"
              >
                {isOtherRunning ? 'Switch to active watch' : 'Switch to paused watch'}
              </button>
            </div>
          );
        })()}

        {/* Current Task + Subtask Chooser */}
        <div className="w-full text-center mt-5 max-w-xl">
          <h2
            data-testid="stopwatch-task-title"
            className="font-display text-lg sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white text-balance"
          >
            {currentTask.title}
          </h2>
          {currentSub ? (
            <p
              data-testid="stopwatch-current-subtask"
              className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300"
            >
              Step {currentSubtaskInfo.stepNumber} of {currentSubtaskInfo.totalActive}:{' '}
              <span className="font-medium text-slate-900 dark:text-white">
                {currentSub.title}
              </span>
            </p>
          ) : currentSubtaskInfo.totalActive > 0 ? (
            <p
              data-testid="stopwatch-current-subtask"
              className="mt-1.5 text-xs sm:text-sm text-emerald-600 dark:text-emerald-400 font-medium"
            >
              All {currentSubtaskInfo.totalActive} steps completed
            </p>
          ) : (
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              No subtasks — press Save &amp; Stop (keep task open) or Finish Task to save Focused
              and Elapsed time to{' '}
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {currentSubject}
              </span>
            </p>
          )}

          {activeSubtasks.length > 0 && (
            <div className="mt-3 w-full max-w-md mx-auto flex flex-col sm:flex-row sm:items-center justify-center gap-2">
              <label
                htmlFor="stopwatch-subtask-select"
                className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0"
              >
                Working on subtask:
              </label>
              <select
                id="stopwatch-subtask-select"
                data-testid="stopwatch-subtask-select"
                value={currentSub?.id ?? ''}
                onChange={(e) => {
                  const chosenId = e.target.value || null;
                  setPreferredSubtask(currentTask.id, chosenId);
                }}
                className="w-full sm:w-auto sm:min-w-[230px] max-w-full px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
              >
                {!currentSub && (
                  <option value="">All {activeSubtasks.length} steps completed</option>
                )}
                {activeSubtasks.map((sub, idx) => (
                  <option key={sub.id} value={sub.id}>
                    Step {idx + 1}: {sub.title}
                    {sub.completed ? ' (Done)' : sub.isBonus ? ' (Bonus)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Watch Controls Next to Clock (Doctor Doom Style Switcher + Universal Default / Current Split Toggle) */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          {isDoom && (
            <div className="[&>div]:mt-0">
              <DoctorDoomWatchSwitcher
                watchStyle={doomWatchStyle}
                onSelectStyle={handleSelectDoomWatchStyle}
              />
            </div>
          )}

          {isThor && (
            <ThorWatchSwitcher
              watchStyle={thorWatchStyle}
              onSelectStyle={handleSelectThorWatchStyle}
            />
          )}

          <div
            role="radiogroup"
            aria-label="Watch clock display"
            data-testid="stopwatch-dial-mode-switcher"
            className={`inline-flex items-center gap-0.5 p-1 rounded-xl border ${
              ironManPalette
                ? 'border-[#3D2125] bg-[#120A0C]'
                : isThor
                ? 'border-[#2A3E5E] bg-[#080C16]'
                : isDoom
                ? 'border-[#2D3A34] bg-[#0B100E]'
                : 'border-slate-200 dark:border-[#242B45] bg-slate-100/90 dark:bg-[#111629]'
            }`}
          >
            <button
              type="button"
              role="radio"
              aria-checked={!isShowingCurrentSplit}
              data-testid="stopwatch-dial-mode-default"
              title="Show full task or active subtask focus time on the watch"
              onClick={() => handleSelectDialDisplayMode('default')}
              style={
                !isShowingCurrentSplit && ironManPalette
                  ? { backgroundColor: ironManPalette.armorGold, color: ironManPalette.canvas }
                  : !isShowingCurrentSplit && isThor
                  ? {
                      backgroundColor: '#12294A',
                      color: '#EDF2F9',
                      boxShadow: 'inset 0 0 0 1px rgba(43, 155, 255, 0.56)',
                    }
                  : !isShowingCurrentSplit && isDoom
                  ? {
                      backgroundColor: '#193527',
                      color: '#E7F5EC',
                      boxShadow: 'inset 0 0 0 1px rgba(40, 199, 111, 0.48)',
                    }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !isShowingCurrentSplit
                  ? ironManPalette || isDoom || isThor
                    ? 'font-semibold'
                    : 'font-semibold bg-white dark:bg-[#1D2542] text-slate-900 dark:text-white shadow-sm'
                  : ironManPalette
                  ? 'font-medium text-[#C8B8AD] hover:text-[#FBF4EC] hover:bg-white/5'
                  : isThor
                  ? 'font-medium text-[#9EB4CF] hover:text-[#EDF2F9] hover:bg-white/5'
                  : isDoom
                  ? 'font-medium text-[#9EB0A6] hover:text-[#EAF3ED] hover:bg-white/5'
                  : 'font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Default</span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={isShowingCurrentSplit}
              data-testid="stopwatch-dial-mode-split"
              title="Show the focus time of the current split starting from 00:00 after your last split"
              onClick={() => handleSelectDialDisplayMode('split')}
              style={
                isShowingCurrentSplit && ironManPalette
                  ? { backgroundColor: ironManPalette.armorGold, color: ironManPalette.canvas }
                  : isShowingCurrentSplit && isThor
                  ? {
                      backgroundColor: '#12294A',
                      color: '#EDF2F9',
                      boxShadow: 'inset 0 0 0 1px rgba(43, 155, 255, 0.56)',
                    }
                  : isShowingCurrentSplit && isDoom
                  ? {
                      backgroundColor: '#193527',
                      color: '#E7F5EC',
                      boxShadow: 'inset 0 0 0 1px rgba(40, 199, 111, 0.48)',
                    }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isShowingCurrentSplit
                  ? ironManPalette || isDoom || isThor
                    ? 'font-semibold'
                    : 'font-semibold bg-violet-600 text-white shadow-sm'
                  : ironManPalette
                  ? 'font-medium text-[#C8B8AD] hover:text-[#FBF4EC] hover:bg-white/5'
                  : isThor
                  ? 'font-medium text-[#9EB4CF] hover:text-[#EDF2F9] hover:bg-white/5'
                  : isDoom
                  ? 'font-medium text-[#9EB0A6] hover:text-[#EAF3ED] hover:bg-white/5'
                  : 'font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Split className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Current Split</span>
            </button>
          </div>
        </div>

        {/* Circular Stopwatch Dial */}
        {ironManSuit ? (
          <IronManStopwatchDial
            suitVariant={ironManSuit}
            watchFocusLabel={watchFocusLabel}
            watchFocusSec={watchFocusSec}
            watchFocusClockText={formatLiveTimerClock(watchFocusSec)}
            sharedElapsedSec={sharedSession.sharedElapsedSec}
            sharedElapsedClockText={formatLiveTimerClock(sharedSession.sharedElapsedSec)}
            focusedRatio={focusedRatio}
            elapsedRatio={elapsedRatio}
            focusedClockSizeClass={focusedClockSizeClass}
            plannedSec={watchPlannedSec}
            isRunning={isRunning}
            isPaused={isPaused}
            isFinished={isFinished}
            isSavedStopped={isSavedStopped}
            isOverTarget={watchOverTarget}
            splitCount={currentTask.focusSplits?.length ?? 0}
          />
        ) : isThor && thorWatchStyle === 'asgardian' ? (
          <ThorWatch
            watchFocusLabel={watchFocusLabel}
            watchFocusSec={watchFocusSec}
            watchFocusClockText={formatLiveTimerClock(watchFocusSec)}
            sharedElapsedClockText={formatLiveTimerClock(sharedSession.sharedElapsedSec)}
            sharedElapsedSec={sharedSession.sharedElapsedSec}
            plannedSec={watchPlannedSec}
            focusedRatio={focusedRatio}
            elapsedRatio={elapsedRatio}
            focusedHoursCompleted={focusedHoursCompleted}
            isRunning={isRunning}
            isPaused={isPaused}
            isFinished={isFinished}
            isSavedStopped={isSavedStopped}
            isOverTarget={watchOverTarget}
          />
        ) : isDoom && doomWatchStyle === 'sovereign' ? (
          <DoctorDoomSovereignWatch
            watchFocusLabel={watchFocusLabel}
            watchFocusSec={watchFocusSec}
            watchFocusClockText={formatLiveTimerClock(watchFocusSec)}
            sharedElapsedClockText={formatLiveTimerClock(sharedSession.sharedElapsedSec)}
            sharedElapsedSec={sharedSession.sharedElapsedSec}
            plannedSec={watchPlannedSec}
            focusedRatio={focusedRatio}
            focusedHoursCompleted={focusedHoursCompleted}
            isRunning={isRunning}
            isPaused={isPaused}
            isFinished={isFinished}
            isOverTarget={watchOverTarget}
          />
        ) : isDoom && doomWatchStyle === 'armor' ? (
          <DoctorDoomArmorWatch
            watchFocusLabel={watchFocusLabel}
            watchFocusSec={watchFocusSec}
            watchFocusClockText={formatLiveTimerClock(watchFocusSec)}
            sharedElapsedClockText={formatLiveTimerClock(sharedSession.sharedElapsedSec)}
            focusedRatio={focusedRatio}
            focusedHoursCompleted={focusedHoursCompleted}
            isRunning={isRunning}
            isPaused={isPaused}
            isFinished={isFinished}
            isOverTarget={watchOverTarget}
          />
        ) : (
        <div className="doom-dial-shell relative mt-6 w-[292px] h-[292px] sm:w-[356px] sm:h-[356px] flex items-center justify-center select-none">
          <DoctorDoomStopwatchFX
            isRunning={isRunning}
            isPaused={isPaused}
            isFinished={isFinished}
            isSavedStopped={isSavedStopped}
            focusedRatio={focusedRatio}
            secondSweepAngle={secondSweepAngle}
            splitCount={currentTask.focusSplits?.length ?? 0}
          />
          <svg
            viewBox="0 0 360 360"
            className="w-full h-full"
            role="img"
            aria-label={`Circular stopwatch showing ${formatLiveTimerClock(
              watchFocusSec
            )} ${watchFocusLabel.toLowerCase()} and ${formatLiveTimerClock(
              sharedSession.sharedElapsedSec
            )} shared elapsed time`}
          >
            {/* 60-Second Tick Perimeter */}
            <g aria-hidden="true">
              {DIAL_TICKS.map((tick) => (
                <line
                  key={tick.idx}
                  x1={tick.x1}
                  y1={tick.y1}
                  x2={tick.x2}
                  y2={tick.y2}
                  strokeWidth={tick.isMajor ? 2 : 1}
                  strokeLinecap="round"
                  className={
                    tick.isMajor
                      ? 'stroke-slate-300 dark:stroke-[#2D385E]'
                      : 'stroke-slate-200 dark:stroke-[#1E2642]'
                  }
                />
              ))}
            </g>

            {/* Outer Track & Focused Progress Arc */}
            <circle
              cx={DIAL_CENTER}
              cy={DIAL_CENTER}
              r={OUTER_RADIUS}
              fill="none"
              strokeWidth="11"
              className="stroke-slate-200 dark:stroke-[#1B2138]"
            />
            {focusedHoursCompleted > 0 && (
              <circle
                cx={DIAL_CENTER}
                cy={DIAL_CENTER}
                r={OUTER_RADIUS}
                fill="none"
                strokeWidth="11"
                className={outerUnderlayClass}
              />
            )}
            <circle
              cx={DIAL_CENTER}
              cy={DIAL_CENTER}
              r={OUTER_RADIUS}
              fill="none"
              strokeWidth="11"
              strokeLinecap="round"
              strokeDasharray={OUTER_CIRCUMFERENCE}
              strokeDashoffset={outerDashOffset}
              transform={`rotate(-90 ${DIAL_CENTER} ${DIAL_CENTER})`}
              className={`${outerStrokeClass} transition-[stroke-dashoffset] duration-300 ease-out`}
            />

            {/* Inner Track & Elapsed Time Arc */}
            <circle
              cx={DIAL_CENTER}
              cy={DIAL_CENTER}
              r={INNER_RADIUS}
              fill="none"
              strokeWidth="5"
              className="stroke-slate-200/75 dark:stroke-[#161C32]"
            />
            {elapsedHoursCompleted > 0 && (
              <circle
                cx={DIAL_CENTER}
                cy={DIAL_CENTER}
                r={INNER_RADIUS}
                fill="none"
                strokeWidth="5"
                className="stroke-sky-500/20"
              />
            )}
            <circle
              cx={DIAL_CENTER}
              cy={DIAL_CENTER}
              r={INNER_RADIUS}
              fill="none"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={INNER_CIRCUMFERENCE}
              strokeDashoffset={innerDashOffset}
              transform={`rotate(-90 ${DIAL_CENTER} ${DIAL_CENTER})`}
              className="stroke-sky-500 dark:stroke-sky-400 transition-[stroke-dashoffset] duration-300 ease-out"
            />

            {/* 60-Second Sweep Hand Marker */}
            {(isTimerActive || watchFocusSec > 0) && (
              <g
                style={{
                  transform: `rotate(${secondSweepAngle}deg)`,
                  transformOrigin: `${DIAL_CENTER}px ${DIAL_CENTER}px`,
                }}
                className="transition-transform duration-300 ease-out"
              >
                <line
                  x1={DIAL_CENTER}
                  y1={DIAL_CENTER - OUTER_RADIUS - 14}
                  x2={DIAL_CENTER}
                  y2={DIAL_CENTER - OUTER_RADIUS - 26}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  className={outerStrokeClass}
                />
                <circle
                  cx={DIAL_CENTER}
                  cy={DIAL_CENTER - OUTER_RADIUS - 21}
                  r="4.5"
                  className={sweepDotFillClass}
                />
              </g>
            )}
          </svg>

          {/* Center Readout Inside Watch Dial */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-10 pointer-events-none">
            <span
              data-testid="stopwatch-focused-label"
              className="text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              {watchFocusLabel}
            </span>
            <span
              data-testid="stopwatch-focused-clock"
              className={`doom-clock-text mt-1 font-mono ${focusedClockSizeClass} font-bold tracking-tight ${focusedTextClass} tabular-nums leading-none`}
            >
              {formatLiveTimerClock(watchFocusSec)}
            </span>

            <div className="mt-3 flex items-center gap-1.5 text-xs sm:text-sm font-mono tabular-nums text-sky-700 dark:text-sky-400">
              <span>Elapsed</span>
              <span data-testid="stopwatch-elapsed-clock" className="font-semibold">
                {formatLiveTimerClock(sharedSession.sharedElapsedSec)}
              </span>
            </div>
          </div>
        </div>
        )}

        {/* Full Task & Current Step Goal Cards */}
        <div
          className={`mt-4 w-full ${
            showStepGoalCard
              ? 'max-w-[460px] grid grid-cols-1 sm:grid-cols-2 gap-2.5'
              : 'max-w-[260px]'
          }`}
        >
          {/* Full Task Goal Card */}
          <div
            data-testid="stopwatch-task-goal"
            className={`rounded-xl border px-3.5 py-2.5 transition-colors ${
              isThor
                ? isOverTaskGoal
                  ? 'border-[#C9A048]/60 bg-[#1B160C]/90 shadow-[inset_0_0_24px_rgba(201,160,72,0.12)]'
                  : 'border-[#2B9BFF]/50 bg-[#071120]/90 shadow-[inset_0_0_24px_rgba(43,155,255,0.12)]'
                : isOverTarget
                ? 'border-amber-500/40 bg-amber-500/10'
                : isPaused
                ? 'border-amber-500/30 bg-amber-500/[0.06]'
                : 'border-emerald-500/30 bg-emerald-500/[0.06]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide ${
                  isThor
                    ? isOverTaskGoal
                      ? 'text-[#E8CB7D]'
                      : 'text-[#5DB6FF]'
                    : isOverTarget || isPaused
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                <Target className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Full Task
              </span>
              {plannedSec ? (
                <span
                  className={`font-mono text-[10px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md ${
                    isThor
                      ? isOverTaskGoal
                        ? 'bg-[#C9A048]/20 text-[#F4D996]'
                        : 'bg-[#2B9BFF]/20 text-[#9AD4FF]'
                      : isOverTarget
                      ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                      : isPaused
                      ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                  }`}
                >
                  {isOverTaskGoal ? 'OVER' : `${taskGoalPct}%`}
                </span>
              ) : (
                <span className="font-mono text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  Open
                </span>
              )}
            </div>

            <p
              className={`mt-1.5 font-mono text-sm sm:text-base font-bold tabular-nums leading-tight ${
                isOverTaskGoal
                  ? isThor
                    ? 'text-[#F4D996]'
                    : 'text-amber-700 dark:text-amber-300'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {plannedSec
                ? taskGoalProgressSec <= plannedSec
                  ? `${formatSavedStudyDuration(Math.max(0, plannedSec - taskGoalProgressSec))} left`
                  : `+${formatSavedStudyDuration(taskGoalProgressSec - plannedSec)} over`
                : focusedHoursCompleted > 0
                ? `Hour ${focusedHoursCompleted + 1}`
                : 'Unlimited'}
            </p>

            {plannedSec && (
              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${
                    isThor
                      ? isOverTaskGoal
                        ? 'bg-[#D97A26]'
                        : isPaused
                        ? 'bg-[#8EA4C0]'
                        : 'bg-[#2B9BFF]'
                      : isOverTaskGoal || isPaused
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${taskGoalPct}%` }}
                />
              </div>
            )}

            <p className="mt-1.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
              {plannedSec
                ? taskGoalProgressSec > timing.focusedSec
                  ? `${formatLiveTimerClock(taskGoalProgressSec)} of ${resolvedDur.plannedMinutes}m (${formatLiveTimerClock(timing.focusedSec)} watch)`
                  : `${formatLiveTimerClock(timing.focusedSec)} of ${resolvedDur.plannedMinutes}m`
                : `${formatLiveTimerClock(timing.focusedSec)} focused`}
            </p>
          </div>

          {/* Current Step Goal Card */}
          {showStepGoalCard && (
            <div
              data-testid="stopwatch-step-goal"
              className={`rounded-xl border px-3.5 py-2.5 transition-colors ${
                isThor
                  ? isStepOverTarget
                    ? 'border-[#D97A26]/70 bg-[#1B1209]/90 shadow-[inset_0_0_24px_rgba(217,122,38,0.14)]'
                    : 'border-[#C9A048]/50 bg-[#13100A]/90 shadow-[inset_0_0_24px_rgba(201,160,72,0.12)]'
                  : isStepOverTarget
                  ? 'border-amber-500/40 bg-amber-500/10'
                  : 'border-violet-500/30 bg-violet-500/[0.07]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide ${
                    isThor
                      ? isStepOverTarget
                        ? 'text-[#F5B073]'
                        : 'text-[#E8CB7D]'
                      : isStepOverTarget
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-violet-700 dark:text-violet-400'
                  }`}
                >
                  <ListChecks className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {currentSubtaskInfo.totalActive > 0
                    ? `Step ${currentSubtaskInfo.stepNumber}/${currentSubtaskInfo.totalActive}`
                    : 'Current Step'}
                </span>
                {subtaskPlannedSec ? (
                  <span
                    className={`font-mono text-[10px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md ${
                      isThor
                        ? isStepOverTarget
                          ? 'bg-[#D97A26]/25 text-[#F9C98A]'
                          : 'bg-[#C9A048]/20 text-[#F4D996]'
                        : isStepOverTarget
                        ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                        : 'bg-violet-500/15 text-violet-800 dark:text-violet-300'
                    }`}
                  >
                    {isStepOverTarget ? 'OVER' : `${stepGoalPct}%`}
                  </span>
                ) : (
                  <span className="font-mono text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    Open
                  </span>
                )}
              </div>

              <p
                className={`mt-1.5 font-mono text-sm sm:text-base font-bold tabular-nums leading-tight ${
                  isStepOverTarget
                    ? isThor
                      ? 'text-[#F9C98A]'
                      : 'text-amber-700 dark:text-amber-300'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {subtaskPlannedSec
                  ? activeSubProgressSec <= subtaskPlannedSec
                    ? `${formatSavedStudyDuration(
                        Math.max(0, subtaskPlannedSec - activeSubProgressSec)
                      )} left`
                    : `+${formatSavedStudyDuration(activeSubProgressSec - subtaskPlannedSec)} over`
                  : formatLiveTimerClock(activeSubFocusSec)}
              </p>

              {subtaskPlannedSec && (
                <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${
                      isThor
                        ? isStepOverTarget
                          ? 'bg-[#D97A26]'
                          : 'bg-[#C9A048]'
                        : isStepOverTarget
                        ? 'bg-amber-500'
                        : 'bg-violet-500'
                    }`}
                    style={{ width: `${stepGoalPct}%` }}
                  />
                </div>
              )}

              <p className="mt-1.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                {subtaskPlannedSec
                  ? activeSubProgressSec > activeSubFocusSec
                    ? `${formatLiveTimerClock(activeSubProgressSec)} of ${subtaskPlannedMinutes}m (${formatLiveTimerClock(activeSubFocusSec)} watch)`
                    : `${formatLiveTimerClock(activeSubFocusSec)} of ${subtaskPlannedMinutes}m`
                  : currentSub
                  ? `${formatLiveTimerClock(activeSubFocusSec)} on this step`
                  : 'No step goal set'}
              </p>
            </div>
          )}
        </div>

        {/* Dial Ring Key */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          {isDoom && doomWatchStyle === 'armor' ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                style={{
                  backgroundColor: isPaused || watchOverTarget ? '#D49A2A' : '#1EE868',
                }}
                className="w-2.5 h-2.5 rounded-full"
                aria-hidden="true"
              />
              <span>
                {isShowingCurrentSplit ? 'Current Split loop' : 'Focused Time loop'}{' '}
                <span
                  style={{
                    color: isPaused || watchOverTarget ? '#E7B64C' : '#35EE78',
                  }}
                  className="font-medium"
                >
                  (
                  {isPaused
                    ? 'Paused'
                    : isRunning
                    ? 'Active'
                    : isSavedStopped
                    ? 'Saved'
                    : isFinished
                    ? 'Done'
                    : 'Ready'}
                  )
                </span>
              </span>
            </span>
          ) : isDoom && doomWatchStyle === 'sovereign' ? (() => {
            const sovPalette = getDoomSovereignPalette(
              isFinished
                ? 'finished'
                : watchOverTarget
                ? 'overtime'
                : isPaused
                ? 'paused'
                : isRunning
                ? 'running'
                : 'idle'
            );
            return (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    style={{ backgroundColor: sovPalette.stroke }}
                    className="w-2.5 h-2.5 rounded-full"
                    aria-hidden="true"
                  />
                  <span>
                    Outer ring: {ringKeyPrefix}{' '}
                    <span style={{ color: sovPalette.label }} className="font-medium">
                      ({sovPalette.statusText})
                    </span>
                  </span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    style={{ backgroundColor: DOOM_SOVEREIGN_COLORS.elapsed }}
                    className="w-2.5 h-2.5 rounded-full"
                    aria-hidden="true"
                  />
                  <span>
                    Inner ring:{' '}
                    <span
                      style={{ color: DOOM_SOVEREIGN_COLORS.elapsedCore }}
                      className="font-medium"
                    >
                      Elapsed{isSharedElapsedRunning ? ' (Running)' : ''}
                    </span>
                  </span>
                </span>
              </>
            );
          })() : (() => {
            const thorPalette = isThor
              ? getThorStatusPalette(
                  isFinished
                    ? 'finished'
                    : watchOverTarget
                    ? 'overtime'
                    : isPaused
                    ? 'paused'
                    : isRunning
                    ? 'running'
                    : isSavedStopped
                    ? 'saved'
                    : 'idle'
                )
              : null;
            const ironOuterColor = thorPalette
              ? thorPalette.stroke
              : ironManPalette
              ? isFinished
                ? ironManPalette.ringFocusedFinished
                : watchOverTarget || isPaused
                ? ironManPalette.ringFocusedPaused
                : isRunning
                ? ironManPalette.ringFocusedRunning
                : ironManPalette.ringFocusedIdle
              : null;
            const ironOuterTextColor = thorPalette
              ? thorPalette.label
              : ironManPalette
              ? isFinished
                ? ironManPalette.ringFocusedFinishedCore
                : watchOverTarget || isPaused
                ? ironManPalette.ringFocusedPausedCore
                : isRunning
                ? ironManPalette.ringFocusedRunningCore
                : ironManPalette.ringFocusedIdleCore
              : null;
            const ironInnerColor = isThor
              ? THOR_COLORS.elapsed
              : ironManPalette
              ? ironManPalette.ringElapsed
              : null;
            const ironInnerTextColor = isThor
              ? THOR_COLORS.elapsedCore
              : ironManPalette
              ? ironManPalette.ringElapsedCore
              : null;
            return (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    style={ironOuterColor ? { backgroundColor: ironOuterColor } : undefined}
                    className={`w-2.5 h-2.5 rounded-full ${ironOuterColor ? '' : focusedDotClass}`}
                    aria-hidden="true"
                  />
                  <span>
                    Outer ring: {ringKeyPrefix}{' '}
                    <span
                      style={ironOuterTextColor ? { color: ironOuterTextColor } : undefined}
                      className={ironOuterTextColor ? 'font-medium' : focusedTextClass}
                    >
                      (
                      {thorPalette
                        ? thorPalette.statusText
                        : isPaused
                        ? 'Paused'
                        : isRunning
                        ? 'Active'
                        : isSavedStopped
                        ? 'Saved'
                        : isFinished
                        ? 'Done'
                        : 'Ready'}
                      )
                    </span>
                  </span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    style={ironInnerColor ? { backgroundColor: ironInnerColor } : undefined}
                    className={`w-2.5 h-2.5 rounded-full ${ironInnerColor ? '' : 'bg-sky-500'}`}
                    aria-hidden="true"
                  />
                  <span>
                    Inner ring:{' '}
                    <span
                      style={ironInnerTextColor ? { color: ironInnerTextColor } : undefined}
                      className={ironInnerTextColor ? 'font-medium' : 'text-sky-700 dark:text-sky-400'}
                    >
                      Elapsed{isSharedElapsedRunning ? ' (Running)' : ''}
                    </span>
                  </span>
                </span>
              </>
            );
          })()}
        </div>

        {/* Live Break Counter (tracks time since focus stopped or paused) */}
        {breakState.isOnBreak && (
          <div
            data-testid="break-counter-bar"
            className={`mt-3 inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium tabular-nums transition-colors ${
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

        {/* Stopwatch Action Controls */}
        <div className="mt-6 w-full flex flex-col items-center gap-2.5">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {timing.status === 'idle' && (
              <button
                type="button"
                onClick={() => onStartTaskTimer(currentTask.id)}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2.5 text-sm font-semibold bg-violet-600 text-white hover:bg-violet-500 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 text-current" aria-hidden="true" />
                <span>Start Focus</span>
              </button>
            )}

            {isRunning && (
              <>
                <button
                  type="button"
                  onClick={() => onPauseTaskFocus(currentTask.id)}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  <Pause className="w-4 h-4" aria-hidden="true" />
                  <span>Pause Focus</span>
                </button>
                {visibleButtons.finishSubtask && currentSub && !currentSub.completed && (
                  <button
                    type="button"
                    onClick={() => handleFinishSubtask(currentSub.id)}
                    title={`Mark "${currentSub.title}" completed and save its focused time`}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-violet-700 dark:text-violet-300 bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Finish Subtask</span>
                  </button>
                )}
                {visibleButtons.markSplit && currentSplitSec > 0 && (
                  <button
                    type="button"
                    data-testid="stopwatch-mark-split"
                    onClick={() =>
                      onRequestMarkSplit
                        ? onRequestMarkSplit(currentTask.id)
                        : onRecordTaskFocusSplit(currentTask.id, currentSub?.id)
                    }
                    title="Record a focused split checkpoint without completing the subtask"
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Split className="w-4 h-4" aria-hidden="true" />
                    <span>Mark Split</span>
                  </button>
                )}
                {visibleButtons.saveStop && onStopAndSaveTaskTimer && (
                  <button
                    type="button"
                    data-testid="stopwatch-save-stop"
                    onClick={() => onStopAndSaveTaskTimer(currentTask.id, currentSub?.id)}
                    title="Stop timers and save Focused and Elapsed time without marking the task finished"
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-sky-700 dark:text-sky-300 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Save className="w-4 h-4" aria-hidden="true" />
                    <span>Save &amp; Stop</span>
                  </button>
                )}
                {visibleButtons.finishTask && (
                  <button
                    type="button"
                    onClick={() => onFinishTaskTimer(currentTask.id, currentSub?.id)}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Finish Task</span>
                  </button>
                )}
              </>
            )}

            {isPaused && (
              <>
                <button
                  type="button"
                  onClick={() => onResumeTaskFocus(currentTask.id)}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold bg-violet-600 text-white hover:bg-violet-500 rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 text-current" aria-hidden="true" />
                  <span>Resume Focus</span>
                </button>
                {visibleButtons.finishSubtask && currentSub && !currentSub.completed && (
                  <button
                    type="button"
                    onClick={() => handleFinishSubtask(currentSub.id)}
                    title={`Mark "${currentSub.title}" completed and save its focused time`}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-violet-700 dark:text-violet-300 bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Finish Subtask</span>
                  </button>
                )}
                {visibleButtons.markSplit && currentSplitSec > 0 && (
                  <button
                    type="button"
                    data-testid="stopwatch-mark-split"
                    onClick={() =>
                      onRequestMarkSplit
                        ? onRequestMarkSplit(currentTask.id)
                        : onRecordTaskFocusSplit(currentTask.id, currentSub?.id)
                    }
                    title="Record a focused split checkpoint without completing the subtask"
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Split className="w-4 h-4" aria-hidden="true" />
                    <span>Mark Split</span>
                  </button>
                )}
                {visibleButtons.saveStop && onStopAndSaveTaskTimer && (
                  <button
                    type="button"
                    data-testid="stopwatch-save-stop"
                    onClick={() => onStopAndSaveTaskTimer(currentTask.id, currentSub?.id)}
                    title="Stop timers and save Focused and Elapsed time without marking the task finished"
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-sky-700 dark:text-sky-300 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Save className="w-4 h-4" aria-hidden="true" />
                    <span>Save &amp; Stop</span>
                  </button>
                )}
                {visibleButtons.finishTask && (
                  <button
                    type="button"
                    onClick={() => onFinishTaskTimer(currentTask.id, currentSub?.id)}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Finish Task</span>
                  </button>
                )}
              </>
            )}

            {isSavedStopped && (
              <>
                <button
                  type="button"
                  data-testid="stopwatch-continue-focus"
                  onClick={() => (onContinueTaskFocus ?? onResumeTaskFocus)(currentTask.id)}
                  title="Continue this session keeping shared Elapsed and prior Focused time"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold bg-violet-600 text-white hover:bg-violet-500 rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 text-current" aria-hidden="true" />
                  <span>Continue Focus</span>
                </button>
                {visibleButtons.finishTask && (
                  <button
                    type="button"
                    onClick={() => onFinishTaskTimer(currentTask.id, currentSub?.id)}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Finish Task</span>
                  </button>
                )}
                {visibleButtons.startFresh && (
                  <button
                    type="button"
                    onClick={() => onStartTaskTimer(currentTask.id)}
                    title="Start a brand new focus clock from 00:00 on this task while keeping logged minutes"
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-medium text-violet-700 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-4 h-4" aria-hidden="true" />
                    <span>Start Fresh</span>
                  </button>
                )}
              </>
            )}

            {isCompletedStopped && (
              <>
                <button
                  type="button"
                  data-testid="stopwatch-continue-focus"
                  onClick={() => (onContinueTaskFocus ?? onResumeTaskFocus)(currentTask.id)}
                  title="Continue this task keeping its saved Elapsed and Focused time"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold bg-violet-600 text-white hover:bg-violet-500 rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 text-current" aria-hidden="true" />
                  <span>Continue Focus</span>
                </button>
                {visibleButtons.reopenTask && (
                  <button
                    type="button"
                    onClick={() => onToggleTask(currentTask.id)}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#151B30] hover:bg-slate-200/70 dark:hover:bg-[#1B223B] border border-slate-200 dark:border-[#242B45] rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Reopen Task</span>
                  </button>
                )}
                {visibleButtons.startFresh && (
                  <button
                    type="button"
                    onClick={() => onStartTaskTimer(currentTask.id)}
                    title="Start a brand new focus clock from 00:00 on this task while keeping logged minutes"
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-medium text-violet-700 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-4 h-4" aria-hidden="true" />
                    <span>Start Fresh</span>
                  </button>
                )}
              </>
            )}

            {!isRunning &&
              !isPaused &&
              visibleButtons.saveStop &&
              isSharedElapsedRunning &&
              onStopRetainedElapsed && (
                <button
                  type="button"
                  data-testid="stopwatch-save-stop"
                  onClick={onStopRetainedElapsed}
                  title="Stop the running shared elapsed timer and save any paused focus timers without marking tasks finished"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-sky-700 dark:text-sky-300 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>Save &amp; Stop</span>
                </button>
              )}
          </div>

          {((hasWatchToReset && visibleButtons.resetWatch) ||
            (hasAnyLoggedTime && visibleButtons.deleteTime) ||
            (hasAnyProgressToReset && visibleButtons.resetEverything)) && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              {hasWatchToReset && visibleButtons.resetWatch && (
                <ConfirmDeleteButton
                  key={`reset-watch-${timing.status}-${currentTask.id}`}
                  testId="stopwatch-reset-watch"
                  confirmTestId="stopwatch-reset-watch-confirm"
                  onConfirm={() => onResetTaskTimer(currentTask.id, 'watch')}
                  label="Reset Watch"
                  confirmLabel="Confirm Watch Reset"
                  ariaLabel="Reset shared Elapsed and Focused watch clocks to 00:00 while keeping logged minutes"
                  confirmAriaLabel="Confirm reset shared Elapsed and Focused watch clocks to 00:00 while keeping logged minutes"
                  title="Reset shared Elapsed & Focused watch clocks to 00:00 without deleting logged minutes or completed steps"
                  icon="timer"
                  iconClassName="w-4 h-4"
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-sm font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  confirmClassName="inline-flex items-center justify-center min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  cancelClassName="inline-flex items-center justify-center min-h-[42px] px-3 py-2 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#171E36] hover:bg-slate-200 dark:hover:bg-[#1E2644] rounded-xl transition-colors shrink-0"
                />
              )}
              {hasAnyLoggedTime && visibleButtons.deleteTime && (
                <ConfirmDeleteButton
                  key={`del-time-${timing.status}-${currentTask.id}`}
                  testId="stopwatch-delete-time"
                  confirmTestId="stopwatch-delete-time-confirm"
                  onConfirm={() => onResetTaskTimer(currentTask.id, 'time')}
                  label="Delete Time"
                  confirmLabel="Confirm Delete"
                  ariaLabel="Delete recorded time for this task"
                  confirmAriaLabel="Confirm delete recorded time for this task"
                  title="Delete Focused time, splits, and logged minutes for this task"
                  icon="trash"
                  iconClassName="w-4 h-4"
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-sm font-medium text-rose-700 dark:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  confirmClassName="inline-flex items-center justify-center min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  cancelClassName="inline-flex items-center justify-center min-h-[42px] px-3 py-2 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#171E36] hover:bg-slate-200 dark:hover:bg-[#1E2644] rounded-xl transition-colors shrink-0"
                />
              )}
              {hasAnyProgressToReset && visibleButtons.resetEverything && (
                <ConfirmDeleteButton
                  key={`reset-all-${timing.status}-${currentTask.id}`}
                  testId="stopwatch-reset-all"
                  confirmTestId="stopwatch-reset-all-confirm"
                  onConfirm={() => onResetTaskTimer(currentTask.id, 'all')}
                  label="Reset Everything"
                  confirmLabel="Confirm Reset"
                  ariaLabel="Reset everything for this task"
                  confirmAriaLabel="Confirm reset everything for this task"
                  title="Reset everything for this task: timers, splits, logged time, and completion checkboxes"
                  icon="rotate"
                  iconClassName="w-4 h-4"
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#151B30] hover:bg-rose-500/15 hover:text-rose-700 dark:hover:text-rose-300 border border-slate-200 dark:border-[#242B45] rounded-xl transition-colors whitespace-nowrap shrink-0"
                  confirmClassName="inline-flex items-center justify-center min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  cancelClassName="inline-flex items-center justify-center min-h-[42px] px-3 py-2 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#171E36] hover:bg-slate-200 dark:hover:bg-[#1E2644] rounded-xl transition-colors shrink-0"
                />
              )}
            </div>
          )}

          <div className="mt-1 flex flex-wrap items-center justify-center gap-4">
            {visibleButtons.buttonGuide && (
              <button
                type="button"
                data-testid="stopwatch-button-guide-toggle"
                aria-expanded={showButtonGuide}
                onClick={() => setShowButtonGuide((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 transition-colors"
              >
                <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showButtonGuide ? 'Hide button guide' : 'When do I press each button?'}</span>
              </button>
            )}

            <button
              type="button"
              data-testid="stopwatch-button-settings-toggle"
              aria-expanded={showButtonSettings}
              onClick={() => setShowButtonSettings((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Customize buttons</span>
            </button>
          </div>

          {showButtonSettings && (
            <div
              data-testid="stopwatch-button-settings"
              className="mt-1.5 w-full max-w-[560px] rounded-xl border border-violet-500/25 bg-slate-50/90 dark:bg-[#12172A]/90 px-4 py-3 text-left text-xs text-slate-700 dark:text-slate-200"
            >
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Show / Hide Stopwatch Buttons
                </p>
                <button
                  type="button"
                  onClick={resetVisibleButtons}
                  className="text-[11px] font-medium text-violet-600 dark:text-violet-300 hover:underline"
                >
                  Show all
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {STOPWATCH_BUTTON_META.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-2 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={visibleButtons[item.key]}
                      onChange={() => toggleButtonVisibility(item.key)}
                      className="w-3.5 h-3.5 rounded accent-violet-600 cursor-pointer"
                    />
                    <span className="truncate">{item.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {visibleButtons.buttonGuide && showButtonGuide && (
            <div
              data-testid="stopwatch-button-guide"
              className="mt-1.5 w-full max-w-[560px] rounded-xl border border-slate-200 dark:border-[#1E243B] bg-slate-50/80 dark:bg-[#12172A]/80 px-4 py-3 text-left text-xs text-slate-600 dark:text-slate-300"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200 mb-2">
                Daily study flow
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-[11px] leading-relaxed">
                <div>
                  <span className="font-semibold text-violet-700 dark:text-violet-300">Start Focus:</span>{' '}
                  Starts Focus and (if not already running) the shared Elapsed clock.
                </div>
                <div>
                  <span className="font-semibold text-amber-700 dark:text-amber-300">Pause / Resume:</span>{' '}
                  Short breaks — pauses Focused, keeps Elapsed running.
                </div>
                <div>
                  <span className="font-semibold text-violet-700 dark:text-violet-300">Finish Subtask / Mark Split:</span>{' '}
                  Logs a finished step without stopping the watch.
                </div>
                <div>
                  <span className="font-semibold text-sky-700 dark:text-sky-300">Save &amp; Stop:</span>{' '}
                  Stops both Focused and Elapsed timers and saves your time without ending tasks.
                </div>
                <div>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">Finish Task:</span>{' '}
                  Saves focus time and checks off the task without resetting the watch — press Continue Focus anytime to pick up right where you stopped. Elapsed keeps running until Save &amp; Stop.
                </div>
                <div>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Resets:</span>{' '}
                  <span className="text-sky-700 dark:text-sky-300">Watch</span> clears clocks only ·{' '}
                  <span className="text-rose-700 dark:text-rose-300">Delete Time</span> clears minutes ·{' '}
                  Everything wipes all progress.
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Hairline 3-Column Dual Timer Readout Strip */}
        <div className="w-full mt-7 pt-5 border-t border-slate-100 dark:border-[#1A2036] grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-0 sm:divide-x sm:divide-slate-100 dark:sm:divide-[#1A2036]">
          <div className="sm:pr-4 text-center sm:text-left">
            <p className="text-xs text-slate-500 dark:text-slate-400">Focused Time</p>
            <p className={`mt-1 font-mono text-lg font-bold ${focusedTextClass} tabular-nums`}>
              {formatLiveTimerClock(timing.focusedSec)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Active study · pauses during breaks
            </p>
          </div>

          <div className="sm:px-4 text-center sm:text-left">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Elapsed Time{isSharedElapsedRunning ? ' · Running' : ''}
            </p>
            <p
              data-testid="stopwatch-strip-elapsed"
              className="mt-1 font-mono text-lg font-bold text-sky-700 dark:text-sky-400 tabular-nums"
            >
              {formatLiveTimerClock(sharedSession.sharedElapsedSec)}
            </p>
            <p
              data-testid="stopwatch-focus-ratio"
              className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400"
            >
              {sharedSession.focusRatioPct !== null
                ? `${sharedSession.focusRatioPct}% total focus · ${formatSavedStudyDuration(
                    sharedSession.totalFocusedSec
                  )} across all subjects`
                : 'Shared clock across all subjects & tasks'}
            </p>
          </div>

          <div className="sm:pl-4 text-center sm:text-left">
            <p className="text-xs text-slate-500 dark:text-slate-400">Current Step Split</p>
            <p className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {formatLiveTimerClock(currentSplitSec)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {resolvedDur.plannedMinutes
                ? `Target ${resolvedDur.plannedMinutes}m${
                    resolvedDur.actualMinutes ? ` · Logged ${resolvedDur.actualMinutes}m` : ''
                  }`
                : resolvedDur.actualMinutes
                ? `Logged ${resolvedDur.actualMinutes}m${
                    focusSplits.length > 0 ? ` · ${focusSplits.length} splits` : ''
                  }`
                : focusSplits.length > 0
                ? `${focusSplits.length} splits (${formatSavedStudyDuration(totalSplitSec)})`
                : 'Resets on each checkpoint'}
            </p>
          </div>
        </div>
      </section>

      {/* Right: Current Subtask, Subtasks List, Splits & Subject Switcher */}
      <aside
        aria-label="Current subject, steps, and study tasks"
        className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-2xl p-5 sm:p-6 space-y-6"
      >
        {/* Current Subtask Spotlight */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-violet-500 shrink-0" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Task Steps
              </h3>
              {currentSubtaskInfo.totalActive > 0 && (
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {currentSubtaskInfo.completedActive}/{currentSubtaskInfo.totalActive}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {!currentTask.completed && onSetNextTask && !isNextTask && (
                <button
                  type="button"
                  onClick={() => onSetNextTask(currentTask.id)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-300 transition-colors whitespace-nowrap"
                >
                  <Target className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mark Next</span>
                </button>
              )}
              {subtasks.length === 0 && (
                <button
                  type="button"
                  onClick={() => onAddLessonSteps(currentTask.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-violet-700 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/25 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add 3 Lesson Steps</span>
                </button>
              )}
            </div>
          </div>

          {currentSub ? (
            <div className="mt-3 p-4 rounded-xl bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#1E243B]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Current Subtask · Step {currentSubtaskInfo.stepNumber} of{' '}
                  {currentSubtaskInfo.totalActive}
                  {currentSub.isBonus ? ' · Bonus' : ''}
                </span>
                {(currentSub.plannedMinutes || currentSub.actualMinutes) && (
                  <span className="font-mono tabular-nums">
                    {currentSub.actualMinutes ? `${currentSub.actualMinutes}m logged` : ''}
                    {currentSub.actualMinutes && currentSub.plannedMinutes ? ' / ' : ''}
                    {currentSub.plannedMinutes ? `${currentSub.plannedMinutes}m goal` : ''}
                  </span>
                )}
              </div>

              <p className="mt-1.5 text-sm sm:text-base font-semibold text-slate-900 dark:text-white leading-snug">
                {currentSub.title}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    !currentSub.completed && isTimerActive
                      ? handleFinishSubtask(currentSub.id)
                      : handleToggleSubtaskFromWatch(currentSub.id)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{currentSub.completed ? 'Reopen Subtask' : 'Finish Subtask'}</span>
                </button>

                {isTimerActive && currentSplitSec > 0 && (
                  <button
                    type="button"
                    onClick={() => onRecordTaskFocusSplit(currentTask.id, currentSub.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300 bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/30 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="font-mono tabular-nums">
                      Log {formatLiveTimerClock(currentSplitSec)} to Subtask
                    </span>
                  </button>
                )}

                {currentSub.actualMinutes !== undefined && onClearSubtaskTime && (
                  <ConfirmDeleteButton
                    key={`clear-sub-${currentTask.id}-${currentSub.id}`}
                    onConfirm={() => onClearSubtaskTime(currentTask.id, currentSub.id)}
                    label="Clear Subtask Time"
                    confirmLabel="Confirm Clear"
                    ariaLabel={`Delete logged time for '${currentSub.title}'`}
                    confirmAriaLabel={`Confirm delete logged time for '${currentSub.title}'`}
                    title={`Delete ${currentSub.actualMinutes}m logged time on "${currentSub.title}"`}
                    icon="trash"
                    iconClassName="w-3.5 h-3.5"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    confirmClassName="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    cancelClassName="inline-flex items-center justify-center p-1.5 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#171E36] hover:bg-slate-200 dark:hover:bg-[#1E2644] rounded-lg transition-colors shrink-0"
                  />
                )}
              </div>
            </div>
          ) : null}

          {/* Interactive Subtasks Queue */}
          {subtasks.length > 0 && (
            <>
              {(subtaskBreakdown.totalFocusSec > 0 || subtaskBreakdown.totalPlannedSec !== null) && (
                <div
                  data-testid="subtask-focus-summary"
                  className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-[#242B45] bg-slate-50/80 dark:bg-[#0B0F1E]/70 px-3 py-2 text-[11px] font-mono tabular-nums"
                >
                  <span className="text-slate-600 dark:text-slate-300">
                    Total so far:{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                      {formatLiveTimerClock(subtaskBreakdown.totalProgressSec)}
                    </strong>
                    {subtaskBreakdown.totalProgressSec > subtaskBreakdown.totalFocusSec && (
                      <span> ({formatLiveTimerClock(subtaskBreakdown.totalFocusSec)} watch)</span>
                    )}
                    {subtaskBreakdown.totalPlannedSec !== null && (
                      <>
                        {' '}
                        of {formatSavedStudyDuration(subtaskBreakdown.totalPlannedSec)}
                      </>
                    )}
                  </span>
                  {subtaskBreakdown.totalPlannedSec !== null && (
                    <span
                      className={
                        subtaskBreakdown.overSec > 0
                          ? 'font-semibold text-amber-700 dark:text-amber-400'
                          : 'font-semibold text-emerald-700 dark:text-emerald-400'
                      }
                    >
                      {subtaskBreakdown.overSec > 0
                        ? `+${formatSavedStudyDuration(subtaskBreakdown.overSec)} over`
                        : `${formatSavedStudyDuration(subtaskBreakdown.remainingSec ?? 0)} left`}
                    </span>
                  )}
                </div>
              )}

              <ul
                aria-label="Subtasks for current study task"
                className="mt-2 divide-y divide-slate-100 dark:divide-[#1A2036]"
              >
                {subtasks.map((sub) => {
                  const isFocusedSub = currentSub?.id === sub.id;
                  const isCancelled = Boolean(sub.cancelled);
                  const isNextSubtask =
                    isNextTask &&
                    !isCancelled &&
                    !sub.completed &&
                    Boolean(nextSubtaskId) &&
                    sub.id === nextSubtaskId;
                  const rowBreak = !isCancelled
                    ? subtaskBreakdown.items.find((item) => item.id === sub.id) ?? null
                    : null;
                  const showLiveFocus = Boolean(
                    rowBreak && (rowBreak.focusSec > 0 || rowBreak.isRunning || isFocusedSub)
                  );
                  return (
                    <li
                      key={sub.id}
                      className={`py-2.5 flex items-start gap-2.5 px-2 rounded-lg transition-colors ${
                        isFocusedSub || isNextSubtask
                          ? 'bg-violet-500/[0.06] dark:bg-violet-500/[0.08]'
                          : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={sub.completed}
                        disabled={isCancelled}
                        onChange={() => handleToggleSubtaskFromWatch(sub.id)}
                        aria-label={sub.title}
                        className="mt-0.5 w-4 h-4 rounded-full accent-emerald-500 cursor-pointer disabled:opacity-40 shrink-0"
                      />
                      <button
                        type="button"
                        disabled={isCancelled}
                        onClick={() => setPreferredSubtask(currentTask.id, sub.id)}
                        className="flex-1 min-w-0 text-left disabled:pointer-events-none"
                      >
                        <span
                          className={`block text-xs sm:text-sm leading-snug break-words ${
                            isCancelled
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : sub.completed
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : isFocusedSub
                              ? 'font-semibold text-slate-900 dark:text-white'
                              : 'text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {sub.title}
                        </span>
                        {(isFocusedSub ||
                          isNextSubtask ||
                          isCancelled ||
                          sub.isBonus ||
                          sub.plannedMinutes ||
                          sub.actualMinutes ||
                          showLiveFocus) && (
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                            {isNextSubtask && (
                              <span className="font-sans font-semibold uppercase tracking-wide text-[10px] text-violet-600 dark:text-violet-300">
                                Next
                              </span>
                            )}
                            {isFocusedSub && (
                              <span className="font-sans font-medium text-violet-600/80 dark:text-violet-300/80">
                                Active subtask
                              </span>
                            )}
                            {isCancelled && (
                              <span className="font-sans text-amber-600 dark:text-amber-400">
                                Skipped
                              </span>
                            )}
                            {sub.isBonus && (
                              <span className="font-sans text-amber-600 dark:text-amber-400">
                                Bonus
                              </span>
                            )}
                            {showLiveFocus && rowBreak && (
                              <span
                                className={
                                  rowBreak.isRunning
                                    ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-700 dark:text-slate-300'
                                }
                              >
                                {formatLiveTimerClock(rowBreak.focusSec)}
                              </span>
                            )}
                            {sub.plannedMinutes && <span>{sub.plannedMinutes}m goal</span>}
                            {rowBreak && rowBreak.plannedSec !== null && !sub.completed && (
                              <span
                                className={
                                  rowBreak.overSec > 0
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-emerald-600/90 dark:text-emerald-400/90'
                                }
                              >
                                {rowBreak.overSec > 0
                                  ? `+${formatSavedStudyDuration(rowBreak.overSec)} over`
                                  : `${formatSavedStudyDuration(rowBreak.remainingSec ?? 0)} left`}
                              </span>
                            )}
                            {sub.actualMinutes && (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                {sub.actualMinutes}m logged
                              </span>
                            )}
                          </span>
                        )}
                      </button>
                    {!isCancelled && (
                      <div className="mt-0.5 flex items-center gap-1 shrink-0">
                        {sub.actualMinutes !== undefined && onClearSubtaskTime && (
                          <ConfirmDeleteButton
                            key={`clear-row-${currentTask.id}-${sub.id}`}
                            onConfirm={() => onClearSubtaskTime(currentTask.id, sub.id)}
                            title={`Delete ${sub.actualMinutes}m logged time on "${sub.title}"`}
                            ariaLabel={`Delete logged time for '${sub.title}'`}
                            confirmLabel="Clear"
                            compact
                            icon="trash"
                            iconClassName="w-3.5 h-3.5"
                            className="p-1 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 rounded-md transition-colors"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setPreferredSubtask(currentTask.id, sub.id)}
                          aria-pressed={isFocusedSub}
                          aria-label={
                            isFocusedSub
                              ? `Selected subtask '${sub.title}'`
                              : `Select subtask '${sub.title}'`
                          }
                          className={`px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                            isFocusedSub
                              ? 'bg-violet-600 text-white border-violet-600'
                              : 'bg-slate-50 dark:bg-[#111629] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45] hover:border-violet-500/50 hover:text-violet-600 dark:hover:text-violet-300'
                          }`}
                        >
                          {isFocusedSub ? 'Active' : 'Select'}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
              {cancelledSubtasksCount > 0 && (
                <li className="pt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  {cancelledSubtasksCount} skipped{' '}
                  {cancelledSubtasksCount === 1 ? 'step' : 'steps'} excluded from completion
                </li>
              )}
            </ul>
            </>
          )}
        </div>

        {/* Recorded Checkpoint Splits */}
        {focusSplits.length > 0 && (
          <div className="pt-5 border-t border-slate-100 dark:border-[#1A2036]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Focus Splits
              </h3>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {focusSplits.length} {focusSplits.length === 1 ? 'split' : 'splits'} ·{' '}
                {formatSavedStudyDuration(totalSplitSec)}
              </span>
            </div>
            <ol
              aria-label="Recorded focus splits in chronological order"
              className="mt-3 divide-y divide-slate-100 dark:divide-[#1A2036] rounded-xl border border-slate-200 dark:border-[#1E243B] bg-slate-50/70 dark:bg-[#111629] max-h-[220px] overflow-y-auto"
            >
              {focusSplits.reduce<{
                rows: React.ReactNode[];
                runningTotal: number;
              }>(
                (acc, sec, idx) => {
                  const cumulativeSec = acc.runningTotal + sec;
                  const splitMin = splitSecondsToLoggedMinutes(sec) ?? 0.1;
                  const splitLabel =
                    currentTask.focusSplitLabels?.[idx]?.trim() || `Split ${idx + 1}`;
                  const linkedSubId = currentTask.focusSplitSubtaskIds?.[idx]?.trim() || '';
                  const isLinkedSubtask = Boolean(
                    linkedSubId && (currentTask.subtasks ?? []).some((s) => s.id === linkedSubId)
                  );
                  const isDuplicateLabel = focusSplits.some(
                    (_, otherIdx) =>
                      otherIdx !== idx &&
                      (currentTask.focusSplitLabels?.[otherIdx]?.trim() || `Split ${otherIdx + 1}`) ===
                        splitLabel
                  );
                  const editAriaLabel = isDuplicateLabel
                    ? `Edit split #${idx + 1} '${splitLabel}'`
                    : `Edit split '${splitLabel}'`;
                  acc.rows.push(
                    <li
                      key={idx}
                      className="flex items-center justify-between gap-2.5 px-3 py-2 text-xs"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-mono text-[11px] font-semibold tabular-nums shrink-0">
                          {idx + 1}
                        </span>
                        <span
                          title={splitLabel}
                          className="font-medium text-slate-800 dark:text-slate-100 truncate"
                        >
                          {splitLabel}
                        </span>
                        {isLinkedSubtask && (
                          <span className="text-[10px] font-medium text-violet-600 dark:text-violet-300 shrink-0">
                            Subtask
                          </span>
                        )}
                      </span>

                      <span className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {formatSavedStudyDuration(sec)}
                        </span>
                        <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {splitMin}m
                        </span>
                        <span className="text-slate-400 dark:text-slate-500 hidden sm:inline">
                          ({formatLiveTimerClock(cumulativeSec)})
                        </span>
                        {onRequestEditSplit && (
                          <button
                            type="button"
                            data-testid={`edit-focus-split-${idx}`}
                            onClick={() => onRequestEditSplit(currentTask.id, idx)}
                            aria-label={editAriaLabel}
                            title={`Edit "${splitLabel}"`}
                            className="p-1 rounded-md text-slate-400 hover:text-violet-600 dark:hover:text-violet-300 hover:bg-violet-500/10 transition-colors shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </span>
                    </li>
                  );
                  acc.runningTotal = cumulativeSec;
                  return acc;
                },
                { rows: [], runningTotal: 0 }
              ).rows}
            </ol>
          </div>
        )}

        {/* Switch Subject & Study Task */}
        <div className="pt-5 border-t border-slate-100 dark:border-[#1A2036]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Switch Subject or Task
            </h3>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}
            </span>
          </div>

          <div className="mt-3 space-y-4 max-h-[360px] overflow-y-auto pr-1">
            {groupedTasks.map(([subject, subjectTasks]) => {
              const { Icon: GroupIcon, color: groupColor } = getSubjectIcon(subject);
              const sStats = subjectTimeStats[subject];
              return (
                <div key={subject}>
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 pb-1.5 border-b border-slate-100 dark:border-[#1A2036]">
                    <span className="inline-flex items-center gap-2">
                      <GroupIcon className={`w-3.5 h-3.5 shrink-0 ${groupColor}`} aria-hidden="true" />
                      <span>{subject}</span>
                    </span>
                    {sStats && (sStats.focusedSec > 0 || sStats.elapsedSec > 0) && (
                      <span className="font-mono text-[11px] font-normal normal-case tracking-normal text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatSavedStudyDuration(sStats.focusedSec)} focused
                        {sStats.elapsedSec > 0
                          ? ` / ${formatSavedStudyDuration(sStats.elapsedSec)} elapsed`
                          : ''}
                      </span>
                    )}
                  </div>
                  <ul className="mt-1.5 space-y-1">
                    {subjectTasks.map((t) => {
                      const isSelected = t.id === currentTask.id;
                      const tTiming = computeStudyTaskTimings(t, safeNowMs);
                      const tLoggedMin = resolveTaskDuration(t).actualMinutes;
                      const tSubs = (t.subtasks ?? []).filter((s) => !s.cancelled);
                      const tSubsDone = tSubs.filter((s) => s.completed).length;

                      return (
                        <li key={t.id}>
                          <button
                            type="button"
                            onClick={() => {
                              if (isRunning && t.id !== currentTask.id) {
                                setPendingSwitchTaskId(t.id);
                              } else {
                                setPendingSwitchTaskId(null);
                                onSelectTask(t.id);
                              }
                            }}
                            aria-current={isSelected ? 'true' : undefined}
                            className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
                              isSelected
                                ? 'bg-violet-500/10 border border-violet-500/40 text-slate-900 dark:text-white'
                                : 'hover:bg-slate-50 dark:hover:bg-[#13192D] border border-transparent text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <span className="min-w-0 flex-1">
                              <span
                                className={`block text-xs sm:text-sm truncate ${
                                  t.completed
                                    ? 'line-through text-slate-400 dark:text-slate-500'
                                    : isSelected
                                    ? 'font-semibold'
                                    : 'font-medium'
                                }`}
                              >
                                {t.title}
                              </span>
                              {(tSubs.length > 0 || t.id === nextTaskId) && (
                                <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                  {t.id === nextTaskId && !t.completed ? 'Next · ' : ''}
                                  {tSubs.length > 0 ? `${tSubsDone}/${tSubs.length} steps` : ''}
                                </span>
                              )}
                            </span>

                            <span className="font-mono text-[11px] tabular-nums shrink-0">
                              {tTiming.status === 'running' ? (
                                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                  {formatLiveTimerClock(tTiming.focusedSec)}
                                </span>
                              ) : tTiming.status === 'paused' ? (
                                <span className="text-amber-600 dark:text-amber-400">
                                  {formatLiveTimerClock(tTiming.focusedSec)} paused
                                </span>
                              ) : tTiming.status === 'finished' && !t.completed ? (
                                <span className="text-sky-600 dark:text-sky-400">
                                  {formatLiveTimerClock(tTiming.focusedSec)} saved
                                </span>
                              ) : t.completed ? (
                                <span className="text-emerald-600 dark:text-emerald-400">
                                  Done{tLoggedMin !== undefined ? ` · ${tLoggedMin}m` : ''}
                                </span>
                              ) : tLoggedMin !== undefined ? (
                                <span className="text-slate-500 dark:text-slate-400">
                                  {tLoggedMin}m logged
                                </span>
                              ) : (
                                <span className="text-slate-400 dark:text-slate-500">Ready</span>
                              )}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </aside>
      </div>

      {/* Saved Watch History Below Stopwatch */}
      <StopwatchHistorySection
        logs={stopwatchLogs}
        currentTaskId={currentTask.id}
        currentTaskTitle={currentTask.title}
        onDeleteLog={onDeleteStopwatchLog}
        onClearAllLogs={onClearStopwatchLogs}
      />
    </div>
  );
}
