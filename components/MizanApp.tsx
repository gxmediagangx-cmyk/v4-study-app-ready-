'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { RotateCcw, Sun } from 'lucide-react';
import {
  archiveDayAtomic,
  clearAllStopwatchLogsFromCloud,
  deleteArchivedRecord,
  deleteBacklogJobFromCloud,
  deleteMistakeFromCloud,
  deleteOtherStuffFromCloud,
  deleteScheduleEventFromCloud,
  deleteStopwatchLogFromCloud,
  deleteTemplateFromCloud,
  saveBacklogJobToCloud,
  saveDailyState,
  saveMistakeToCloud,
  saveOtherStuffToCloud,
  saveScheduleEventToCloud,
  saveStopwatchLogToCloud,
  saveTemplateToCloud,
} from '@/lib/firestore-sync';
import {
  adjustTaskFocusForManualMinutesDelta,
  advanceNextAfterTaskCompleted,
  appendTemplateSubtasks,
  archiveAndResetDay,
  buildOtherStuffFromScheduleEvent,
  buildStudyTaskFromBacklogJob,
  buildSubtasksFromTemplate,
  clearSubtaskLoggedTime,
  completeSubtaskWithFocusSplit,
  computeAchievements,
  computeDaySummary,
  computeScheduleDurationMinutes,
  computeSharedStudySessionStats,
  computeStudyTaskTimings,
  computeTaskCompletionFromSubtasks,
  computeTrendAnalysis,
  continueStudyTaskFocus,
  dismissNextStudyTask,
  dropAndJumpToToday,
  finishStudyTaskTimer,
  formatSavedStudyDuration,
  formatTime12h,
  getLocalDateKey,
  LESSON_SUBTASK_PRESET,
  LIMITS,
  normalizeSubject,
  noteStudyTaskActivity,
  pauseStudyTaskFocus,
  recordStudyTaskFocusSplit,
  reorderStudySubtask,
  reorderStudyTask,
  resetAllWatchTimers,
  resetStudyTaskTimer,
  resolveEquippedAvatar,
  resolveTaskDuration,
  resumeStudyTaskFocus,
  sanitizeFriendCount,
  sanitizeMinutes,
  sanitizeMistakeEntry,
  sanitizeMultilineTitle,
  sanitizeNextStudyFocus,
  sanitizeNote,
  sanitizeOtherStuffItem,
  sanitizeScheduleEvent,
  sanitizeStopwatchLogEntry,
  sanitizeStudyTemplate,
  setNextStudyTask,
  setScheduleDateOverride,
  sortBacklogJobs,
  startStudyTaskTimer,
  stopAndSaveStudyTaskTimer,
  computeDailyMissionsStats,
  sanitizeDailyMissionHistory,
  sanitizeOtherStuffList,
  addDismissedScheduleJobId,
  loadDismissedScheduleJobIds,
  materializeDueScheduledBacklogJobs,
  syncBacklogJobFromStudyTask,
  syncStudyTaskFromBacklogJob,
  WEEKDAY_NAMES,
  type BacklogJob,
  type BacklogPriority,
  type BacklogStep,
  type BacklogWorkKind,
  type SyncBacklogFromStudyTaskOptions,
  type ForecastedBatch,
  type DailyMissionHistoryEntry,
  type MissionRoutineTemplate,
  type MistakeCategoryId,
  type MistakeEntry,
  type NextDayMode,
  type NextStudyFocusState,
  type OtherStuffItem,
  type OtherStuffPriority,
  type PrayerKey,
  type ResolvedScheduleOccurrence,
  type StopwatchLogAction,
  type StopwatchLogEntry,
  type StudySubtask,
  type StudyTask,
  type WeeklyScheduleDateOverride,
  type WeeklyScheduleEvent,
} from '@/lib/daily-tracker';
import {
  clearLocalBacklogCopy,
  clearLocalMistakesCopy,
  clearLocalOtherStuffCopy,
  clearLocalPhoneCopy,
  clearLocalRecordsCopy,
  clearLocalScheduleCopy,
  clearLocalStopwatchLogsCopy,
  clearLocalTemplatesCopy,
  saveLocalBacklogJobs,
  saveLocalBacklogPreferences,
  saveLocalBacklogSubjectPreferences,
  saveLocalMissionHistory,
  saveLocalMissionTemplates,
  saveLocalMistakes,
  saveLocalNextFocus,
  saveLocalOtherStuff,
  saveLocalRecords,
  saveLocalSchedule,
  saveLocalState,
  saveLocalStopwatchLogs,
  saveLocalTemplates,
  saveSelectedAvatarId,
  type BacklogSubjectPreferences,
} from '@/lib/local-storage';
import { useCodexBridge } from '@/hooks/useCodexBridge';
import { formatCloudErrorMessage, useRuvoAuthAndSync } from '@/hooks/useRuvoAuthAndSync';
import { AchievementsPanel } from './AchievementsPanel';
import { BacklogWorkspace } from './BacklogWorkspace';
import { DailyLogsView } from './DailyLogsView';
import { ErrorBoundary } from './ErrorBoundary';
import { FocusStopwatchView } from './FocusStopwatchView';
import { HabitsChecklist } from './HabitsChecklist';
import { HistoryTable } from './HistoryTable';
import { MistakesReview } from './MistakesReview';
import { NewDayDialog } from './NewDayDialog';
import { OtherStuffCard } from './OtherStuffCard';
import { PrayerChecklist } from './PrayerChecklist';
import { ProgressChart } from './ProgressChart';
import { OfflineIndicator } from './PWAControls';
import { ScoreStrip } from './ScoreStrip';
import { SidebarNav, type ActiveTab } from './SidebarNav';
import { StreakCalendarCard } from './StreakCalendarCard';
import { StudyChecklist } from './StudyChecklist';
import { TopHeader } from './TopHeader';
import { WeeklyCalendar } from './WeeklyCalendar';
import { WorkspaceProgressView, WorkspaceSettingsView } from './WorkspaceTabViews';

function formatFullDateHeading(dateKey: string, fallbackLabel: string): string {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(dateKey);
  if (!match) return fallbackLabel;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function MizanWorkspace() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [selectedStopwatchTaskId, setSelectedStopwatchTaskId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem('ruvo_stopwatch_selected_task_v1') || null;
    } catch {
      return null;
    }
  });
  const [preferredSubtaskByTask, setPreferredSubtaskByTask] = useState<Record<string, string | null>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem('ruvo_stopwatch_subtask_prefs_v1');
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, string | null>) : {};
    } catch {
      return {};
    }
  });
  const handleSelectStopwatchTask = (taskId: string | null) => {
    setSelectedStopwatchTaskId(taskId);
    try {
      if (taskId) {
        window.localStorage.setItem('ruvo_stopwatch_selected_task_v1', taskId);
      } else {
        window.localStorage.removeItem('ruvo_stopwatch_selected_task_v1');
      }
    } catch {
      // Ignore storage errors
    }
  };
  const handleChangePreferredSubtask = (taskId: string, subtaskId: string | null) => {
    setPreferredSubtaskByTask((prev) => {
      const next = { ...prev, [taskId]: subtaskId };
      try {
        window.localStorage.setItem('ruvo_stopwatch_subtask_prefs_v1', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };
  const [focusedBacklogJobId, setFocusedBacklogJobId] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(false);
  const [newDayOpen, setNewDayOpen] = useState(false);
  const [newDayInitialMode, setNewDayInitialMode] = useState<NextDayMode>('manual');
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const knownUnlockedRef = useRef<Set<string> | null>(null);
  const autoLoadedBacklogKeysRef = useRef<Set<string>>(new Set());

  const {
    user,
    authLoading,
    stateExistsRef,
    dailyState,
    setDailyState,
    records,
    setRecords,
    templates,
    setTemplates,
    scheduleEvents,
    setScheduleEvents,
    mistakes,
    setMistakes,
    otherStuff,
    setOtherStuff,
    backlogJobs,
    setBacklogJobs,
    stopwatchLogs,
    setStopwatchLogs,
    selectedAvatarId,
    setSelectedAvatarId,
    selectedAvatarIdRef,
    nextFocus,
    setNextFocus,
    nextFocusRef,
    backlogPrefs,
    setBacklogPrefs,
    backlogSubjects,
    setBacklogSubjects,
    missionTemplates,
    setMissionTemplates,
    missionHistory,
    setMissionHistory,
    hydrated,
    syncError,
    setSyncError,
    flushPendingNoteSave,
    persistState,
    syncUserPreferences,
    retryCloudSync,
    handleSignIn,
    handleSignOut,
  } = useRuvoAuthAndSync();

  const canCloudSync = Boolean(user?.emailVerified);

  const showToast = useCallback((msg: string) => {
    setFeedbackMessage(msg);
  }, []);

  const recordStopwatchLog = useCallback(
    (payload: {
      action: StopwatchLogAction;
      task: StudyTask;
      recordedAtMs: number;
      focusedSec: number;
      elapsedSec: number;
      subtaskTitle?: string;
      splitSec?: number;
      loggedMinutes?: number;
      splits?: number[];
    }) => {
      const id = `swlog_${payload.recordedAtMs}_${Math.random().toString(36).slice(2, 6)}`;
      const clean = sanitizeStopwatchLogEntry(
        {
          id,
          dateKey: dailyState.dateKey,
          recordedAtMs: payload.recordedAtMs,
          action: payload.action,
          taskId: payload.task.id,
          taskTitle: payload.task.title,
          subject: normalizeSubject(payload.task.subject),
          subtaskTitle: payload.subtaskTitle,
          focusedSec: payload.focusedSec,
          elapsedSec: payload.elapsedSec,
          splitSec: payload.splitSec,
          loggedMinutes: payload.loggedMinutes,
          splits: payload.splits,
        },
        id,
        dailyState.dateKey
      );
      if (!clean) return;

      setStopwatchLogs((prev) => {
        const nextList = [clean, ...prev].slice(0, LIMITS.MAX_STOPWATCH_LOGS);
        saveLocalStopwatchLogs(nextList);
        return nextList;
      });

      if (canCloudSync && user) {
        saveStopwatchLogToCloud(user.uid, clean)
          .then(() => {
            clearLocalStopwatchLogsCopy();
          })
          .catch((err) => {
            setSyncError(formatCloudErrorMessage(err));
          });
      }
    },
    [canCloudSync, dailyState.dateKey, setStopwatchLogs, setSyncError, user]
  );

  const handleDeleteStopwatchLog = async (logId: string) => {
    const nextList = stopwatchLogs.filter((entry) => entry.id !== logId);
    setStopwatchLogs(nextList);
    saveLocalStopwatchLogs(nextList);

    if (canCloudSync && user) {
      try {
        await deleteStopwatchLogFromCloud(user.uid, logId);
        clearLocalStopwatchLogsCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }
  };

  const handleClearStopwatchLogs = async () => {
    if (stopwatchLogs.length === 0) return;
    const ids = stopwatchLogs.map((entry) => entry.id);
    setStopwatchLogs([]);
    saveLocalStopwatchLogs([]);

    if (canCloudSync && user) {
      try {
        await clearAllStopwatchLogsFromCloud(user.uid, ids);
        clearLocalStopwatchLogsCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }
    showToast('Cleared saved stopwatch history.');
  };

  const {
    codexPairing,
    codexSyncing,
    codexStatusError,
    codexStorage,
    pushCodexSnapshot,
    handleGenerateCodexPairing,
    handleRevokeCodexPairing,
  } = useCodexBridge({
    hydrated,
    user,
    dailyState,
    records,
    templates,
    scheduleEvents,
    mistakes,
    otherStuff,
    showToast,
  });

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        setDesktopSidebarCollapsed(window.localStorage.getItem('ruvo_sidebar_collapsed_v1') === '1');
      } catch {
        // Ignore storage errors gracefully
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!feedbackMessage) return;
    const timer = setTimeout(() => setFeedbackMessage(null), 5000);
    return () => clearTimeout(timer);
  }, [feedbackMessage]);

  const handleAddTask = (
    title: string,
    subject: string,
    options?: {
      includeLessonSteps?: boolean;
      templateId?: string;
      isBonus?: boolean;
      plannedMinutes?: number;
    }
  ) => {
    const clean = sanitizeMultilineTitle(title, LIMITS.MAX_TASK_TITLE_LEN);
    if (!clean) return;
    const baseId = `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const chosenTemplate = options?.templateId
      ? templates.find((t) => t.id === options.templateId)
      : undefined;

    const initialSubtasks = chosenTemplate
      ? buildSubtasksFromTemplate(chosenTemplate, baseId)
      : options?.includeLessonSteps
      ? LESSON_SUBTASK_PRESET.map((step, idx) => ({
          id: `${baseId}_sub_${idx}`,
          title: step,
          completed: false,
        }))
      : [];

    const planned = sanitizeMinutes(options?.plannedMinutes);
    const newTask: StudyTask = {
      id: baseId,
      title: clean,
      completed: false,
      subject: normalizeSubject(subject),
      subtasks: initialSubtasks,
      ...(options?.isBonus ? { isBonus: true } : {}),
      ...(planned !== undefined ? { plannedMinutes: planned } : {}),
    };
    persistState({
      ...dailyState,
      studyTasks: [...dailyState.studyTasks, newTask].slice(0, LIMITS.MAX_STUDY_TASKS),
    });
  };

  const updateNextFocusState = useCallback(
    (updater: (current: NextStudyFocusState) => NextStudyFocusState) => {
      setNextFocus((prev) => {
        const next = updater(prev);
        nextFocusRef.current = next;
        saveLocalNextFocus(next);
        syncUserPreferences({ nextFocus: next });
        return next;
      });
    },
    [setNextFocus, nextFocusRef, syncUserPreferences]
  );

  const activeNextTaskId = useMemo(
    () => sanitizeNextStudyFocus(nextFocus, dailyState.studyTasks, dailyState.dateKey).activeTaskId,
    [nextFocus, dailyState.studyTasks, dailyState.dateKey]
  );

  const handleSetNextTask = (taskId: string) => {
    updateNextFocusState((prev) =>
      setNextStudyTask(prev, taskId, dailyState.studyTasks, dailyState.dateKey)
    );
  };

  const handleDismissNextTask = (taskId: string) => {
    updateNextFocusState((prev) =>
      dismissNextStudyTask(prev, taskId, dailyState.studyTasks, dailyState.dateKey)
    );
  };

  const handleToggleTask = (id: string) => {
    const target = dailyState.studyTasks.find((t) => t.id === id);
    const becomingCompleted = Boolean(target && !target.completed);
    const now = getEventTimestampMs();
    let timedCompletedTask: StudyTask | null = null;
    let timedCompletedSnap: { focusedSec: number; elapsedSec: number } | null = null;

    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== id) return t;
      const nextCompleted = !t.completed;
      const subs = t.subtasks ?? [];
      const hasRegularSubs = subs.some((s) => !s.cancelled && !s.isBonus);
      const shouldFinishTimer =
        nextCompleted && t.timerStartedAt !== undefined && t.timerFinishedAt === undefined;
      const timedTask = shouldFinishTimer ? finishStudyTaskTimer(t, now) : t;
      if (shouldFinishTimer) {
        timedCompletedTask = timedTask;
        timedCompletedSnap = computeStudyTaskTimings(timedTask, now);
      }
      return {
        ...timedTask,
        completed: nextCompleted,
        subtasks: subs.map((s) => {
          if (s.cancelled) return { ...s, completed: false };
          if (nextCompleted && hasRegularSubs && s.isBonus) return s;
          return { ...s, completed: nextCompleted };
        }),
      };
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    const toggledTask = nextTasks.find((t) => t.id === id);
    if (toggledTask?.backlogJobId) {
      syncBacklogFromStudyTask(toggledTask);
    }
    if (
      timedCompletedTask &&
      timedCompletedSnap &&
      ((timedCompletedSnap as { focusedSec: number; elapsedSec: number }).focusedSec > 0 ||
        (timedCompletedSnap as { focusedSec: number; elapsedSec: number }).elapsedSec > 0 ||
        ((timedCompletedTask as StudyTask).focusSplits?.length ?? 0) > 0)
    ) {
      const doneTask = timedCompletedTask as StudyTask;
      const doneSnap = timedCompletedSnap as { focusedSec: number; elapsedSec: number };
      const sharedElapsedSec = Math.max(
        doneSnap.focusedSec,
        computeSharedStudySessionStats(nextTasks, now).sharedElapsedSec
      );
      recordStopwatchLog({
        action: 'finish-task',
        task: doneTask,
        recordedAtMs: now,
        focusedSec: doneSnap.focusedSec,
        elapsedSec: sharedElapsedSec,
        loggedMinutes: resolveTaskDuration(doneTask).actualMinutes,
        splits: doneTask.focusSplits,
      });
    }
    if (becomingCompleted) {
      updateNextFocusState((prev) =>
        advanceNextAfterTaskCompleted(prev, id, nextTasks, dailyState.dateKey)
      );
    }
  };

  const handleToggleTaskBonus = (id: string) => {
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== id) return t;
      if (t.isBonus) {
        const rest = { ...t };
        delete rest.isBonus;
        return rest;
      }
      return { ...t, isBonus: true };
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    const toggled = nextTasks.find((t) => t.id === id);
    if (toggled?.backlogJobId) {
      const linkedJob = backlogJobs.find((j) => j.id === toggled.backlogJobId);
      if (linkedJob) {
        const updatedJob: BacklogJob = {
          ...linkedJob,
          updatedAtMs: getEventTimestampMs(),
        };
        if (toggled.isBonus) {
          updatedJob.isBonus = true;
        } else {
          delete updatedJob.isBonus;
          if (updatedJob.priority === 'bonus') delete updatedJob.priority;
        }
        const nextBacklog = sortBacklogJobs(
          backlogJobs.map((j) => (j.id === updatedJob.id ? updatedJob : j))
        );
        setBacklogJobs(nextBacklog);
        saveLocalBacklogJobs(nextBacklog);
        void persistBacklogJob(updatedJob, false);
      }
    }
  };

  const handleUpdateTaskTiming = (
    id: string,
    timing: { plannedMinutes?: number; actualMinutes?: number }
  ) => {
    const now = getEventTimestampMs();
    const prevTask = dailyState.studyTasks.find((t) => t.id === id);
    const prevActual = sanitizeMinutes(prevTask?.actualMinutes);
    const nextActual = sanitizeMinutes(timing.actualMinutes);
    const deltaMinutes =
      nextActual !== undefined
        ? Number(((nextActual ?? 0) - (prevActual ?? 0)).toFixed(2))
        : 0;
    let adjustedTask: StudyTask | null = null;
    let appliedToFocus = false;

    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== id) return t;
      let next: StudyTask = { ...t };
      const p = sanitizeMinutes(timing.plannedMinutes);
      if (p !== undefined) next.plannedMinutes = p;
      else delete next.plannedMinutes;
      if (nextActual !== undefined) next.actualMinutes = nextActual;
      else delete next.actualMinutes;
      if (deltaMinutes !== 0 && next.timerStartedAt !== undefined) {
        const synced = adjustTaskFocusForManualMinutesDelta(next, deltaMinutes, now);
        if (synced !== next) {
          next = synced;
          appliedToFocus = true;
          adjustedTask = synced;
        }
      }
      return next;
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    if (appliedToFocus && adjustedTask) {
      const recorded = adjustedTask as StudyTask;
      if (recorded.timerFinishedAt !== undefined) {
        const snap = computeStudyTaskTimings(recorded, now);
        const sharedElapsedSec = Math.max(
          snap.focusedSec,
          computeSharedStudySessionStats(nextTasks, now).sharedElapsedSec
        );
        recordStopwatchLog({
          action: 'save-stop',
          task: recorded,
          recordedAtMs: now,
          focusedSec: snap.focusedSec,
          elapsedSec: sharedElapsedSec,
          loggedMinutes: resolveTaskDuration(recorded).actualMinutes,
          splits: recorded.focusSplits,
        });
      }
      showToast(
        `${deltaMinutes > 0 ? 'Added' : 'Adjusted'} ${Math.abs(deltaMinutes)} min ${
          deltaMinutes > 0 ? 'to' : 'on'
        } focus time.`
      );
    }
    if (nextActual !== undefined && nextActual !== prevActual) {
      updateNextFocusState((prev) =>
        noteStudyTaskActivity(prev, id, nextTasks, dailyState.dateKey)
      );
    }
    const updatedTask = nextTasks.find((t) => t.id === id);
    if (updatedTask?.backlogJobId) {
      syncBacklogFromStudyTask(updatedTask, {
        syncMetadata: true,
        clearJobEstimate: timing.plannedMinutes === undefined,
      });
    }
  };

  const handleUpdateTaskTitle = (id: string, title: string) => {
    const clean = sanitizeMultilineTitle(title, LIMITS.MAX_TASK_TITLE_LEN);
    if (!clean) return;
    const nextTasks = dailyState.studyTasks.map((t) => (t.id === id ? { ...t, title: clean } : t));
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    const updatedTask = nextTasks.find((t) => t.id === id);
    if (updatedTask?.backlogJobId) {
      syncBacklogFromStudyTask(updatedTask, { syncMetadata: true });
    }
  };

  const handleDeleteTask = (id: string) => {
    const target = dailyState.studyTasks.find((t) => t.id === id);
    if (target?.backlogJobId) {
      autoLoadedBacklogKeysRef.current.add(`${dailyState.dateKey}:${target.backlogJobId}`);
      if (backlogPrefs.unlinkBacklogOnTaskDelete) {
        const job = backlogJobs.find((j) => j.id === target.backlogJobId);
        if (job && job.linkedStudyDates.includes(dailyState.dateKey)) {
          const nextDates = job.linkedStudyDates.filter((d) => d !== dailyState.dateKey);
          const hasAnyCompletedStep = job.steps.some((s) => s.completed);
          const nextStatus =
            job.status === 'in-progress' && nextDates.length === 0 && !hasAnyCompletedStep
              ? 'backlog'
              : job.status;
          const updatedJob: BacklogJob = {
            ...job,
            linkedStudyDates: nextDates,
            status: nextStatus,
            updatedAtMs: getEventTimestampMs(),
          };
          const nextList = sortBacklogJobs(
            backlogJobs.map((j) => (j.id === updatedJob.id ? updatedJob : j))
          );
          setBacklogJobs(nextList);
          saveLocalBacklogJobs(nextList);
          void persistBacklogJob(updatedJob, false);
        }
      }
    }
    persistState({
      ...dailyState,
      studyTasks: dailyState.studyTasks.filter((t) => t.id !== id),
    });
  };

  const handleStartTaskTimer = (id: string) => {
    const now = Date.now();
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id === id) return startStudyTaskTimer(t, now);
      if (t.timerStartedAt !== undefined && t.timerFinishedAt === undefined && t.focusResumedAt !== undefined) {
        return pauseStudyTaskFocus(t, now);
      }
      return t;
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    updateNextFocusState((prev) =>
      noteStudyTaskActivity(prev, id, nextTasks, dailyState.dateKey)
    );
  };

  const handlePauseTaskFocus = (id: string) => {
    const now = Date.now();
    const nextTasks = dailyState.studyTasks.map((t) =>
      t.id === id ? pauseStudyTaskFocus(t, now) : t
    );
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
  };

  const handleResumeTaskFocus = (id: string) => {
    const now = Date.now();
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id === id) {
        return t.timerFinishedAt !== undefined
          ? continueStudyTaskFocus(t, now)
          : resumeStudyTaskFocus(t, now);
      }
      if (t.timerStartedAt !== undefined && t.timerFinishedAt === undefined && t.focusResumedAt !== undefined) {
        return pauseStudyTaskFocus(t, now);
      }
      return t;
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    updateNextFocusState((prev) =>
      noteStudyTaskActivity(prev, id, nextTasks, dailyState.dateKey)
    );
  };

  const handleContinueTaskFocus = (id: string) => {
    const now = Date.now();
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id === id) return continueStudyTaskFocus(t, now);
      if (t.timerStartedAt !== undefined && t.timerFinishedAt === undefined && t.focusResumedAt !== undefined) {
        return pauseStudyTaskFocus(t, now);
      }
      return t;
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    updateNextFocusState((prev) =>
      noteStudyTaskActivity(prev, id, nextTasks, dailyState.dateKey)
    );
  };

  const handleResetTaskTimer = (id: string, mode: 'watch' | 'time' | 'all' = 'time') => {
    if (mode === 'watch') {
      const now = getEventTimestampMs();
      const sharedBefore = computeSharedStudySessionStats(dailyState.studyTasks, now);
      // Save a safety snapshot log for every task that has watch time so Reset Watch
      // never erases today's total or focus graph—even if Save & Stop wasn't clicked first.
      for (const task of dailyState.studyTasks) {
        const snap = computeStudyTaskTimings(task, now);
        if (snap.focusedSec > 0 || (task.focusSplits?.length ?? 0) > 0) {
          const stopped =
            task.timerStartedAt !== undefined && task.timerFinishedAt === undefined
              ? stopAndSaveStudyTaskTimer(task, now)
              : task;
          const elapsedForLog = Math.max(snap.focusedSec, sharedBefore.sharedElapsedSec);
          recordStopwatchLog({
            action: 'save-stop',
            task: stopped,
            recordedAtMs: now,
            focusedSec: snap.focusedSec,
            elapsedSec: elapsedForLog,
            loggedMinutes: resolveTaskDuration(stopped).actualMinutes,
            splits: stopped.focusSplits,
          });
        }
      }
      const nextTasks = resetAllWatchTimers(dailyState.studyTasks, now);
      persistState({
        ...dailyState,
        studyTasks: nextTasks,
      });
      showToast(
        'Watch reset to 00:00. All saved focus time, logs, and graph totals were kept safely.'
      );
      return;
    }

    const target = dailyState.studyTasks.find((t) => t.id === id);
    if (!target) return;
    const resetAll = mode === 'all';
    const nextTasks = dailyState.studyTasks.map((t) =>
      t.id === id
        ? resetStudyTaskTimer(t, {
            clearLoggedTime: true,
            resetCompletion: resetAll,
          })
        : t
    );
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    if (resetAll) {
      updateNextFocusState((prev) =>
        noteStudyTaskActivity(prev, id, nextTasks, dailyState.dateKey)
      );
      showToast(
        `Reset everything (timers, splits, logged time & steps) for "${target.title.slice(0, 36)}".`
      );
    } else {
      showToast(
        `Deleted timer and logged time for "${target.title.slice(0, 40)}".`
      );
    }
  };

  const handleStopAndSaveTaskTimer = (id: string, activeSubtaskId?: string) => {
    const now = Date.now();
    let savedFocusedSec = 0;
    let savedSubject = '';
    let savedTask: StudyTask | null = null;
    let savedSubtaskTitle = '';

    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== id) return t;
      const stopped = stopAndSaveStudyTaskTimer(t, now, { activeSubtaskId });
      const snap = computeStudyTaskTimings(stopped, now);
      savedFocusedSec = snap.focusedSec;
      savedSubject = normalizeSubject(stopped.subject);
      savedTask = stopped;
      if (activeSubtaskId) {
        savedSubtaskTitle = stopped.subtasks?.find((s) => s.id === activeSubtaskId)?.title ?? '';
      }
      return stopped;
    });

    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    const sharedElapsedSec = Math.max(
      savedFocusedSec,
      computeSharedStudySessionStats(nextTasks, now).sharedElapsedSec
    );

    if (savedTask) {
      const recorded = savedTask as StudyTask;
      if (
        savedFocusedSec > 0 ||
        sharedElapsedSec > 0 ||
        (recorded.focusSplits?.length ?? 0) > 0
      ) {
        recordStopwatchLog({
          action: 'save-stop',
          task: recorded,
          recordedAtMs: now,
          focusedSec: savedFocusedSec,
          elapsedSec: sharedElapsedSec,
          subtaskTitle: savedSubtaskTitle || undefined,
          loggedMinutes: resolveTaskDuration(recorded).actualMinutes,
          splits: recorded.focusSplits,
        });
      }
    }
    if (savedSubject) {
      showToast(
        `Saved ${formatSavedStudyDuration(savedFocusedSec)} focused (${formatSavedStudyDuration(
          sharedElapsedSec
        )} elapsed) to ${savedSubject} without ending task.`
      );
    }
  };

  const handleClearSubtaskTime = (taskId: string, subtaskId: string) => {
    const targetTask = dailyState.studyTasks.find((t) => t.id === taskId);
    const targetSub = targetTask?.subtasks?.find((s) => s.id === subtaskId);
    if (!targetTask || !targetSub) return;

    const nextTasks = dailyState.studyTasks.map((t) =>
      t.id === taskId ? clearSubtaskLoggedTime(t, subtaskId) : t
    );
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    showToast(`Deleted logged time for "${targetSub.title.slice(0, 36)}".`);
  };

  const handleFinishTaskTimer = (id: string, activeSubtaskId?: string) => {
    const now = getEventTimestampMs();
    let savedFocusedSec = 0;
    let savedSubject = '';
    let finishedTask: StudyTask | null = null;
    let finishedSubtaskTitle = '';

    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== id) return t;
      const finished = finishStudyTaskTimer(t, now, { activeSubtaskId });
      const snap = computeStudyTaskTimings(finished, now);
      savedFocusedSec = snap.focusedSec;
      savedSubject = normalizeSubject(finished.subject);
      if (activeSubtaskId) {
        finishedSubtaskTitle = finished.subtasks?.find((s) => s.id === activeSubtaskId)?.title ?? '';
      }

      const subs = finished.subtasks ?? [];
      const hasRegularSubs = subs.some((s) => !s.cancelled && !s.isBonus);
      const completedVersion: StudyTask = {
        ...finished,
        subtasks: subs.map((s) => {
          if (s.cancelled) return { ...s, completed: false };
          if (hasRegularSubs && s.isBonus) return s;
          return { ...s, completed: true };
        }),
      };
      finishedTask = completedVersion;
      return completedVersion;
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    const sharedElapsedSec = Math.max(
      savedFocusedSec,
      computeSharedStudySessionStats(nextTasks, now).sharedElapsedSec
    );
    if (finishedTask) {
      const recorded = finishedTask as StudyTask;
      if (recorded.backlogJobId) {
        syncBacklogFromStudyTask(recorded);
      }
      if (
        savedFocusedSec > 0 ||
        sharedElapsedSec > 0 ||
        (recorded.focusSplits?.length ?? 0) > 0
      ) {
        recordStopwatchLog({
          action: 'finish-task',
          task: recorded,
          recordedAtMs: now,
          focusedSec: savedFocusedSec,
          elapsedSec: sharedElapsedSec,
          subtaskTitle: finishedSubtaskTitle || undefined,
          loggedMinutes: resolveTaskDuration(recorded).actualMinutes,
          splits: recorded.focusSplits,
        });
      }
    }
    updateNextFocusState((prev) =>
      advanceNextAfterTaskCompleted(prev, id, nextTasks, dailyState.dateKey)
    );
    if (savedSubject) {
      if (savedFocusedSec > 0 || sharedElapsedSec > 0) {
        showToast(
          `Saved ${formatSavedStudyDuration(savedFocusedSec)} focused (${formatSavedStudyDuration(
            sharedElapsedSec
          )} elapsed) to ${savedSubject}.`
        );
      } else {
        showToast(`Finished task in ${savedSubject}.`);
      }
    }
  };

  const handleFinishSubtaskTimer = (taskId: string, subtaskId: string) => {
    const now = Date.now();
    let subTitle = '';
    let loggedMin: number | undefined;
    let splitSec = 0;
    let completedWholeTask = false;
    let taskSubject = '';
    let updatedTask: StudyTask | null = null;
    let savedFocusedSec = 0;

    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== taskId) return t;
      const res = completeSubtaskWithFocusSplit(t, subtaskId, now);
      subTitle = res.task.subtasks?.find((s) => s.id === subtaskId)?.title ?? '';
      loggedMin = res.loggedMinutes;
      splitSec = res.splitSec;
      completedWholeTask = res.completedTask;
      taskSubject = normalizeSubject(res.task.subject);
      updatedTask = res.task;
      const snap = computeStudyTaskTimings(res.task, now);
      savedFocusedSec = snap.focusedSec;
      return res.task;
    });

    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });

    const sharedElapsedSec = Math.max(
      savedFocusedSec,
      computeSharedStudySessionStats(nextTasks, now).sharedElapsedSec
    );

    if (updatedTask) {
      const recorded = updatedTask as StudyTask;
      if (
        savedFocusedSec > 0 ||
        sharedElapsedSec > 0 ||
        splitSec > 0 ||
        (recorded.focusSplits?.length ?? 0) > 0
      ) {
        recordStopwatchLog({
          action: completedWholeTask ? 'finish-task' : 'finish-subtask',
          task: recorded,
          recordedAtMs: now,
          focusedSec: savedFocusedSec,
          elapsedSec: sharedElapsedSec,
          subtaskTitle: subTitle || undefined,
          splitSec: splitSec > 0 ? splitSec : undefined,
          loggedMinutes: completedWholeTask
            ? resolveTaskDuration(recorded).actualMinutes ?? loggedMin
            : loggedMin,
          splits: recorded.focusSplits,
        });
      }
    }

    if (completedWholeTask) {
      updateNextFocusState((prev) =>
        advanceNextAfterTaskCompleted(prev, taskId, nextTasks, dailyState.dateKey)
      );
      showToast(
        `Finished "${subTitle.slice(0, 36)}" and completed the full task in ${taskSubject}!`
      );
    } else {
      updateNextFocusState((prev) =>
        noteStudyTaskActivity(prev, taskId, nextTasks, dailyState.dateKey)
      );
      if (subTitle) {
        showToast(
          loggedMin !== undefined
            ? `Finished "${subTitle.slice(0, 36)}" (${loggedMin}m logged).`
            : `Finished "${subTitle.slice(0, 36)}".`
        );
      }
    }
  };

  const handleRecordTaskFocusSplit = (taskId: string, subtaskId?: string) => {
    const now = Date.now();
    let loggedMin: number | undefined;
    let splitSec = 0;
    let subTitle = '';
    let taskTitle = '';
    let updatedTask: StudyTask | null = null;
    let savedFocusedSec = 0;

    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== taskId) return t;
      const res = recordStudyTaskFocusSplit(t, now, { subtaskId });
      loggedMin = res.loggedMinutes;
      splitSec = res.splitSec;
      updatedTask = res.task;
      taskTitle = res.task.title;
      const snap = computeStudyTaskTimings(res.task, now);
      savedFocusedSec = snap.focusedSec;
      if (subtaskId) {
        subTitle = res.task.subtasks?.find((s) => s.id === subtaskId)?.title ?? '';
      }
      return res.task;
    });
    if (splitSec <= 0) return;

    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    const sharedElapsedSec = Math.max(
      savedFocusedSec,
      computeSharedStudySessionStats(nextTasks, now).sharedElapsedSec
    );
    if (updatedTask) {
      const recorded = updatedTask as StudyTask;
      recordStopwatchLog({
        action: 'split',
        task: recorded,
        recordedAtMs: now,
        focusedSec: savedFocusedSec,
        elapsedSec: sharedElapsedSec,
        subtaskTitle: subTitle || undefined,
        splitSec,
        loggedMinutes: loggedMin,
        splits: recorded.focusSplits,
      });
    }
    updateNextFocusState((prev) =>
      noteStudyTaskActivity(prev, taskId, nextTasks, dailyState.dateKey)
    );
    if (subtaskId && loggedMin !== undefined && subTitle) {
      showToast(`Logged ${loggedMin}m focused time to "${subTitle.slice(0, 40)}".`);
    } else if (loggedMin !== undefined && taskTitle) {
      showToast(`Marked ${loggedMin}m split on "${taskTitle.slice(0, 36)}".`);
    }
  };

  const handleAddSubtask = (
    taskId: string,
    title: string,
    options?: { isBonus?: boolean; plannedMinutes?: number }
  ) => {
    const clean = sanitizeMultilineTitle(title, LIMITS.MAX_TASK_TITLE_LEN);
    if (!clean) return;
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== taskId) return t;
      const current = t.subtasks ?? [];
      if (current.length >= LIMITS.MAX_SUBTASKS) return t;
      const planned = sanitizeMinutes(options?.plannedMinutes);
      const stepId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const newSub: StudySubtask = {
        id: stepId,
        title: clean,
        completed: false,
        ...(t.backlogJobId ? { backlogStepId: `bs_${stepId}` } : {}),
        ...(options?.isBonus ? { isBonus: true } : {}),
        ...(planned !== undefined ? { plannedMinutes: planned } : {}),
      };
      const nextSubtasks = [...current, newSub];
      return {
        ...t,
        completed: computeTaskCompletionFromSubtasks(nextSubtasks, false),
        subtasks: nextSubtasks,
      };
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    const updatedTask = nextTasks.find((t) => t.id === taskId);
    if (updatedTask?.backlogJobId) {
      syncBacklogFromStudyTask(updatedTask, { syncStructure: true, syncMetadata: true });
    }
  };

  const handleAddLessonSteps = (taskId: string) => {
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== taskId) return t;
      if ((t.subtasks ?? []).length > 0) return t;
      const ts = Date.now();
      return {
        ...t,
        completed: false,
        subtasks: LESSON_SUBTASK_PRESET.map((step, idx) => ({
          id: `sub_${ts}_${idx}`,
          title: step,
          completed: false,
          ...(t.backlogJobId ? { backlogStepId: `bs_pre_${ts}_${idx}` } : {}),
        })),
      };
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    const updatedTask = nextTasks.find((t) => t.id === taskId);
    if (updatedTask?.backlogJobId) {
      syncBacklogFromStudyTask(updatedTask, { syncStructure: true, syncMetadata: true });
    }
  };

  const handleUpdateSubtaskTitle = (taskId: string, subtaskId: string, title: string) => {
    const clean = sanitizeMultilineTitle(title, LIMITS.MAX_TASK_TITLE_LEN);
    if (!clean) return;
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== taskId) return t;
      return {
        ...t,
        subtasks: (t.subtasks ?? []).map((s) =>
          s.id === subtaskId ? { ...s, title: clean } : s
        ),
      };
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    const updatedTask = nextTasks.find((t) => t.id === taskId);
    if (updatedTask?.backlogJobId) {
      syncBacklogFromStudyTask(updatedTask, { syncMetadata: true });
    }
  };

  const handleToggleSubtaskBonus = (taskId: string, subtaskId: string) => {
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== taskId) return t;
      const nextSubtasks = (t.subtasks ?? []).map((s) => {
        if (s.id !== subtaskId) return s;
        if (s.isBonus) {
          const rest = { ...s };
          delete rest.isBonus;
          return rest;
        }
        return { ...s, isBonus: true };
      });
      return {
        ...t,
        completed: computeTaskCompletionFromSubtasks(nextSubtasks, t.completed),
        subtasks: nextSubtasks,
      };
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    const updatedTask = nextTasks.find((t) => t.id === taskId);
    if (updatedTask?.backlogJobId) {
      syncBacklogFromStudyTask(updatedTask, { syncMetadata: true });
    }
  };

  const handleUpdateSubtaskTiming = (
    taskId: string,
    subtaskId: string,
    timing: { plannedMinutes?: number; actualMinutes?: number }
  ) => {
    const now = getEventTimestampMs();
    const prevSub = dailyState.studyTasks
      .find((t) => t.id === taskId)
      ?.subtasks?.find((s) => s.id === subtaskId);
    const prevActual = sanitizeMinutes(prevSub?.actualMinutes);
    const nextActual = sanitizeMinutes(timing.actualMinutes);
    const deltaMinutes =
      nextActual !== undefined
        ? Number(((nextActual ?? 0) - (prevActual ?? 0)).toFixed(2))
        : 0;
    let adjustedTask: StudyTask | null = null;
    let appliedToFocus = false;

    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== taskId) return t;
      let nextTask: StudyTask = {
        ...t,
        subtasks: (t.subtasks ?? []).map((s) => {
          if (s.id !== subtaskId) return s;
          const next: StudySubtask = { ...s };
          const p = sanitizeMinutes(timing.plannedMinutes);
          if (p !== undefined) next.plannedMinutes = p;
          else delete next.plannedMinutes;
          if (nextActual !== undefined) next.actualMinutes = nextActual;
          else delete next.actualMinutes;
          return next;
        }),
      };
      if (deltaMinutes !== 0 && nextTask.timerStartedAt !== undefined) {
        const synced = adjustTaskFocusForManualMinutesDelta(nextTask, deltaMinutes, now);
        if (synced !== nextTask) {
          nextTask = synced;
          appliedToFocus = true;
          adjustedTask = synced;
        }
      }
      return nextTask;
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    if (appliedToFocus && adjustedTask) {
      const recorded = adjustedTask as StudyTask;
      if (recorded.timerFinishedAt !== undefined) {
        const snap = computeStudyTaskTimings(recorded, now);
        const sharedElapsedSec = Math.max(
          snap.focusedSec,
          computeSharedStudySessionStats(nextTasks, now).sharedElapsedSec
        );
        recordStopwatchLog({
          action: 'save-stop',
          task: recorded,
          recordedAtMs: now,
          focusedSec: snap.focusedSec,
          elapsedSec: sharedElapsedSec,
          subtaskTitle: prevSub?.title,
          loggedMinutes: resolveTaskDuration(recorded).actualMinutes,
          splits: recorded.focusSplits,
        });
      }
      showToast(
        `${deltaMinutes > 0 ? 'Added' : 'Adjusted'} ${Math.abs(deltaMinutes)} min ${
          deltaMinutes > 0 ? 'to' : 'on'
        } focus time.`
      );
    }
    if (nextActual !== undefined && nextActual !== prevActual) {
      updateNextFocusState((prev) =>
        noteStudyTaskActivity(prev, taskId, nextTasks, dailyState.dateKey)
      );
    }
    const updatedTask = nextTasks.find((t) => t.id === taskId);
    if (updatedTask?.backlogJobId) {
      syncBacklogFromStudyTask(updatedTask, { syncMetadata: true });
    }
  };

  const handleApplyTemplateToTask = (taskId: string, templateId: string) => {
    const tpl = templates.find((item) => item.id === templateId);
    if (!tpl) return;
    const targetTask = dailyState.studyTasks.find((t) => t.id === taskId);
    if (!targetTask) return;
    const existingCount = (targetTask.subtasks ?? []).length;
    if (existingCount >= LIMITS.MAX_SUBTASKS) {
      showToast(`Maximum of ${LIMITS.MAX_SUBTASKS} subtasks reached for this task.`);
      return;
    }
    const prefix = `tpl_${getEventTimestampMs()}_${existingCount}`;
    const rawMerged = appendTemplateSubtasks(targetTask.subtasks, tpl, prefix);
    const merged = targetTask.backlogJobId
      ? rawMerged.map((sub, idx) =>
          idx >= existingCount && !sub.backlogStepId
            ? { ...sub, backlogStepId: `bs_${sub.id}` }
            : sub
        )
      : rawMerged;
    const addedCount = merged.length - existingCount;

    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== taskId) return t;
      return {
        ...t,
        completed: computeTaskCompletionFromSubtasks(merged, t.completed),
        subtasks: merged,
      };
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });

    const updatedTask = nextTasks.find((t) => t.id === taskId);
    if (updatedTask?.backlogJobId && addedCount > 0) {
      syncBacklogFromStudyTask(updatedTask, { syncStructure: true, syncMetadata: true });
    }

    if (addedCount > 0) {
      showToast(`Added ${addedCount} ${addedCount === 1 ? 'step' : 'steps'} from "${tpl.name}".`);
    }
  };

  const openTemplatesInSettings = useCallback(() => {
    setActiveTab('settings');
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        const el = document.getElementById('settings-subtask-templates');
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    }
  }, []);

  const openStopwatchForTask = useCallback((taskId?: string) => {
    if (taskId) {
      setSelectedStopwatchTaskId(taskId);
    }
    setActiveTab('focus');
  }, []);

  const handleSaveTemplate = async (payload: {
    id?: string;
    name: string;
    subject: string;
    steps: string[];
    stepPlannedMinutes?: number[];
  }) => {
    const existing = payload.id ? templates.find((t) => t.id === payload.id) : undefined;
    const id = existing?.id ?? `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const clean = sanitizeStudyTemplate(
      {
        id,
        name: payload.name,
        subject: payload.subject,
        steps: payload.steps,
        stepPlannedMinutes: payload.stepPlannedMinutes,
        updatedAtMs: Date.now(),
      },
      id
    );
    if (!clean) return;

    const nextList = existing
      ? templates.map((t) => (t.id === clean.id ? clean : t))
      : [clean, ...templates].slice(0, LIMITS.MAX_TEMPLATES);

    setTemplates(nextList);
    saveLocalTemplates(nextList);

    if (canCloudSync && user) {
      try {
        await saveTemplateToCloud(user.uid, clean, Boolean(existing));
        clearLocalTemplatesCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }

    showToast(
      existing
        ? `Updated template "${clean.name}" (${clean.subject}).`
        : `Saved template "${clean.name}" for ${clean.subject}.`
    );
  };

  const handleDeleteTemplate = async (templateId: string) => {
    const nextList = templates.filter((t) => t.id !== templateId);
    setTemplates(nextList);
    saveLocalTemplates(nextList);

    if (canCloudSync && user) {
      try {
        await deleteTemplateFromCloud(user.uid, templateId);
        clearLocalTemplatesCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }
  };

  const handleSaveScheduleEvent = async (
    payload: Omit<WeeklyScheduleEvent, 'id' | 'updatedAtMs'>,
    existingId?: string
  ) => {
    const existing = existingId
      ? scheduleEvents.find((e) => e.id === existingId)
      : undefined;
    const id = existing?.id ?? `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const preservedOverrides =
      payload.recurrence === 'weekly'
        ? payload.overrides ?? existing?.overrides
        : undefined;
    const clean = sanitizeScheduleEvent(
      {
        ...payload,
        overrides: preservedOverrides,
        id,
        updatedAtMs: Date.now(),
      },
      id
    );
    if (!clean) return;

    const nextList = existing
      ? scheduleEvents.map((e) => (e.id === clean.id ? clean : e))
      : [...scheduleEvents, clean].slice(0, LIMITS.MAX_SCHEDULE_EVENTS);

    setScheduleEvents(nextList);
    saveLocalSchedule(nextList);

    if (canCloudSync && user) {
      try {
        await saveScheduleEventToCloud(user.uid, clean, Boolean(existing));
        clearLocalScheduleCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }

    const dayLabel =
      clean.recurrence === 'weekly'
        ? `every ${WEEKDAY_NAMES[clean.dayOfWeek]}`
        : clean.dateKey;
    showToast(
      existing
        ? `Updated "${clean.title}" (${dayLabel} at ${formatTime12h(clean.startTime)}).`
        : `Scheduled "${clean.title}" (${dayLabel} at ${formatTime12h(clean.startTime)}).`
    );
  };

  const handleSetScheduleDateOverride = async (
    eventId: string,
    targetDateKey: string,
    override: WeeklyScheduleDateOverride | null
  ) => {
    const existing = scheduleEvents.find((e) => e.id === eventId);
    if (!existing || existing.recurrence !== 'weekly') return;

    const updated = setScheduleDateOverride(existing, targetDateKey, override);
    const nextList = scheduleEvents.map((e) => (e.id === updated.id ? updated : e));
    setScheduleEvents(nextList);
    saveLocalSchedule(nextList);

    if (canCloudSync && user) {
      try {
        await saveScheduleEventToCloud(user.uid, updated, true);
        clearLocalScheduleCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }

    const [y, m, d] = targetDateKey.split('-').map(Number);
    const shortDate =
      y && m && d
        ? new Date(y, m - 1, d, 12, 0, 0).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          })
        : targetDateKey;

    if (!override) {
      showToast(`Restored "${updated.title}" on ${shortDate} to its weekly time.`);
    } else if (override.cancelled) {
      showToast(`Skipped "${updated.title}" on ${shortDate} only (other weeks unchanged).`);
    } else {
      showToast(
        `Moved "${updated.title}" on ${shortDate} only to ${formatTime12h(
          override.startTime || updated.startTime
        )} (other weeks unchanged).`
      );
    }
  };

  const handleDeleteScheduleEvent = async (eventId: string) => {
    const nextList = scheduleEvents.filter((e) => e.id !== eventId);
    setScheduleEvents(nextList);
    saveLocalSchedule(nextList);

    if (canCloudSync && user) {
      try {
        await deleteScheduleEventFromCloud(user.uid, eventId);
        clearLocalScheduleCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }
  };

  const handleSendScheduleEventToStudyPlan = (evt: WeeklyScheduleEvent) => {
    const plannedMinutes = computeScheduleDurationMinutes(evt.startTime, evt.endTime);
    handleAddTask(evt.title, evt.subject, { plannedMinutes });
    showToast(`Added "${evt.title}" to Today's Study Plan!`);
  };

  const handleSaveMistake = async (
    payload: {
      dateKey: string;
      category: MistakeCategoryId;
      subject?: string;
      mistake: string;
      lesson: string;
      avoidRepeat: string;
      resolved?: boolean;
    },
    existingId?: string
  ) => {
    const existing = existingId ? mistakes.find((m) => m.id === existingId) : undefined;
    const now = Date.now();
    const id = existing?.id ?? `mst_${now}_${Math.random().toString(36).slice(2, 6)}`;
    const createdAtMs = existing?.createdAtMs ?? now;
    const clean = sanitizeMistakeEntry(
      {
        ...payload,
        id,
        createdAtMs,
        updatedAtMs: Math.max(createdAtMs, now),
      },
      id,
      dailyState.dateKey
    );
    if (!clean) return;

    const nextList = existing
      ? mistakes.map((m) => (m.id === clean.id ? clean : m))
      : [clean, ...mistakes].slice(0, LIMITS.MAX_MISTAKES);
    setMistakes(nextList);
    saveLocalMistakes(nextList);

    if (canCloudSync && user) {
      try {
        await saveMistakeToCloud(user.uid, clean, Boolean(existing));
        clearLocalMistakesCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }

    showToast(existing ? 'Updated mistake reflection.' : 'Saved mistake reflection for the day.');
  };

  const handleToggleMistakeResolved = async (id: string) => {
    const existing = mistakes.find((m) => m.id === id);
    if (!existing) return;
    const updated: MistakeEntry = {
      ...existing,
      resolved: !existing.resolved,
      updatedAtMs: Math.max(existing.createdAtMs, Date.now()),
    };
    const nextList = mistakes.map((m) => (m.id === id ? updated : m));
    setMistakes(nextList);
    saveLocalMistakes(nextList);

    if (canCloudSync && user) {
      try {
        await saveMistakeToCloud(user.uid, updated, true);
        clearLocalMistakesCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }
  };

  const handleDeleteMistake = async (id: string) => {
    const nextList = mistakes.filter((m) => m.id !== id);
    setMistakes(nextList);
    saveLocalMistakes(nextList);

    if (canCloudSync && user) {
      try {
        await deleteMistakeFromCloud(user.uid, id);
        clearLocalMistakesCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }
  };

  const handleAddOtherStuff = async (payload: {
    title: string;
    description?: string;
    priority: OtherStuffPriority;
    dateKey: string;
    subject?: string;
  }) => {
    const now = getEventTimestampMs();
    const id = `oth_${now}_${getRandomIdSuffix()}`;
    const clean = sanitizeOtherStuffItem(
      {
        id,
        title: payload.title,
        description: payload.description,
        priority: payload.priority,
        dateKey: payload.dateKey,
        subject: payload.subject,
        completed: false,
        createdAtMs: now,
        updatedAtMs: now,
      },
      id,
      dailyState.dateKey
    );
    if (!clean) return;

    const nextList = [clean, ...otherStuff].slice(0, LIMITS.MAX_OTHER_STUFF);
    setOtherStuff(nextList);
    saveLocalOtherStuff(nextList);
    recordMissionHistorySnapshot(nextList, clean.dateKey);

    if (canCloudSync && user) {
      try {
        await saveOtherStuffToCloud(user.uid, clean, false);
        clearLocalOtherStuffCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }
  };

  const handleToggleOtherStuff = async (id: string) => {
    const existing = otherStuff.find((item) => item.id === id);
    if (!existing) return;
    const updated: OtherStuffItem = {
      ...existing,
      completed: !existing.completed,
      updatedAtMs: Math.max(existing.createdAtMs, getEventTimestampMs()),
    };
    const nextList = otherStuff.map((item) => (item.id === id ? updated : item));
    setOtherStuff(nextList);
    saveLocalOtherStuff(nextList);
    recordMissionHistorySnapshot(nextList, updated.dateKey);

    if (canCloudSync && user) {
      try {
        await saveOtherStuffToCloud(user.uid, updated, true);
        clearLocalOtherStuffCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }
  };

  const handleUpdateOtherStuff = async (
    id: string,
    patch: { title: string; description?: string; priority: OtherStuffPriority; subject?: string }
  ) => {
    const existing = otherStuff.find((item) => item.id === id);
    if (!existing) return;
    const clean = sanitizeOtherStuffItem(
      {
        ...existing,
        title: patch.title,
        description: patch.description,
        priority: patch.priority,
        subject: patch.subject !== undefined ? patch.subject : existing.subject,
        updatedAtMs: Math.max(existing.createdAtMs, Date.now()),
      },
      existing.id,
      dailyState.dateKey
    );
    if (!clean) return;
    const nextList = otherStuff.map((item) => (item.id === id ? clean : item));
    setOtherStuff(nextList);
    saveLocalOtherStuff(nextList);

    if (canCloudSync && user) {
      try {
        await saveOtherStuffToCloud(user.uid, clean, true);
        clearLocalOtherStuffCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }
  };

  const handleDeleteOtherStuff = async (id: string) => {
    const target = otherStuff.find((item) => item.id === id);
    const nextList = otherStuff.filter((item) => item.id !== id);
    setOtherStuff(nextList);
    saveLocalOtherStuff(nextList);
    recordMissionHistorySnapshot(nextList, target?.dateKey ?? dailyState.dateKey);

    if (canCloudSync && user) {
      try {
        await deleteOtherStuffFromCloud(user.uid, id);
        clearLocalOtherStuffCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }
  };

  const persistBacklogJob = useCallback(
    async (job: BacklogJob, isNew: boolean) => {
      if (canCloudSync && user) {
        try {
          await saveBacklogJobToCloud(user.uid, job, !isNew);
          clearLocalBacklogCopy();
        } catch (err) {
          setSyncError(formatCloudErrorMessage(err));
        }
      }
    },
    [canCloudSync, user, setSyncError]
  );

  const syncBacklogFromStudyTask = (
    task: StudyTask,
    options?: SyncBacklogFromStudyTaskOptions
  ) => {
    if (!task.backlogJobId) return;
    const existing = backlogJobs.find((j) => j.id === task.backlogJobId);
    if (!existing) return;
    const synced = syncBacklogJobFromStudyTask(
      existing,
      task,
      dailyState.dateKey,
      getEventTimestampMs(),
      options
    );
    const nextList = sortBacklogJobs(
      backlogJobs.map((j) => (j.id === synced.id ? synced : j))
    );
    setBacklogJobs(nextList);
    saveLocalBacklogJobs(nextList);
    void persistBacklogJob(synced, false);
  };

  const handleLinkStudyTaskToBacklogJob = (taskId: string, backlogJobId: string | null) => {
    const target = dailyState.studyTasks.find((t) => t.id === taskId);
    if (!target) return;

    const updatedTask: StudyTask = backlogJobId
      ? { ...target, backlogJobId }
      : (() => {
          const rest = { ...target };
          delete rest.backlogJobId;
          return rest;
        })();

    const nextTasks = dailyState.studyTasks.map((t) => (t.id === taskId ? updatedTask : t));
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });

    const prevJobId = target.backlogJobId;
    const now = getEventTimestampMs();

    if (!backlogJobId) {
      if (prevJobId && !nextTasks.some((t) => t.backlogJobId === prevJobId)) {
        const prevJob = backlogJobs.find((j) => j.id === prevJobId);
        if (prevJob && prevJob.linkedStudyDates.includes(dailyState.dateKey)) {
          const updatedPrevJob: BacklogJob = {
            ...prevJob,
            linkedStudyDates: prevJob.linkedStudyDates.filter((d) => d !== dailyState.dateKey),
            updatedAtMs: now,
          };
          const nextList = sortBacklogJobs(
            backlogJobs.map((j) => (j.id === updatedPrevJob.id ? updatedPrevJob : j))
          );
          setBacklogJobs(nextList);
          saveLocalBacklogJobs(nextList);
          void persistBacklogJob(updatedPrevJob, false);
        }
      }
      return;
    }

    const existing = backlogJobs.find((j) => j.id === backlogJobId);
    if (!existing) return;

    const linkedStudyDates = existing.linkedStudyDates.includes(dailyState.dateKey)
      ? existing.linkedStudyDates
      : [...existing.linkedStudyDates, dailyState.dateKey];
    const withLink: BacklogJob = {
      ...existing,
      linkedStudyDates,
      updatedAtMs: now,
    };
    const synced = updatedTask.completed
      ? syncBacklogJobFromStudyTask(withLink, updatedTask, dailyState.dateKey, now)
      : withLink;

    const nextList = sortBacklogJobs(
      backlogJobs.map((j) => {
        if (j.id === synced.id) return synced;
        if (
          prevJobId &&
          prevJobId !== synced.id &&
          j.id === prevJobId &&
          !nextTasks.some((t) => t.backlogJobId === prevJobId) &&
          j.linkedStudyDates.includes(dailyState.dateKey)
        ) {
          return {
            ...j,
            linkedStudyDates: j.linkedStudyDates.filter((d) => d !== dailyState.dateKey),
            updatedAtMs: now,
          };
        }
        return j;
      })
    );
    setBacklogJobs(nextList);
    saveLocalBacklogJobs(nextList);
    void persistBacklogJob(synced, false);
    if (prevJobId && prevJobId !== synced.id) {
      const updatedOld = nextList.find((j) => j.id === prevJobId);
      if (updatedOld && !nextTasks.some((t) => t.backlogJobId === prevJobId)) {
        void persistBacklogJob(updatedOld, false);
      }
    }
  };

  const handleCreateBacklogJob = (payload: {
    subject: string;
    lessonNumber: string;
    title: string;
    workKind?: BacklogWorkKind;
    customWorkKind?: string;
    priority?: BacklogPriority;
    isBonus?: boolean;
    estimatedMinutes?: number;
    targetDateKey?: string;
    sourceNote?: string;
    notes?: string;
    steps?: BacklogStep[];
  }): BacklogJob => {
    const now = Date.now();
    const maxOrder = backlogJobs.reduce((m, j) => Math.max(m, j.order), -1);
    const created: BacklogJob = {
      id: `bl_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      subject: normalizeSubject(payload.subject),
      lessonNumber: payload.lessonNumber.trim().slice(0, LIMITS.MAX_BACKLOG_LABEL_LEN),
      title: payload.title.trim().slice(0, LIMITS.MAX_TASK_TITLE_LEN),
      status: 'backlog',
      steps: payload.steps ?? [],
      order: maxOrder + 1,
      linkedStudyDates: [],
      createdAtMs: now,
      updatedAtMs: now,
    };
    if (payload.workKind) created.workKind = payload.workKind;
    if (payload.customWorkKind?.trim()) created.customWorkKind = payload.customWorkKind.trim();
    if (payload.priority) created.priority = payload.priority;
    if (payload.isBonus) created.isBonus = true;
    if (typeof payload.estimatedMinutes === 'number' && payload.estimatedMinutes > 0) {
      created.estimatedMinutes = payload.estimatedMinutes;
    }
    if (payload.targetDateKey && LIMITS.DATE_KEY_REGEX.test(payload.targetDateKey)) {
      created.targetDateKey = payload.targetDateKey;
    }
    if (payload.sourceNote?.trim()) {
      created.sourceNote = payload.sourceNote.trim().slice(0, LIMITS.MAX_BACKLOG_SOURCE_LEN);
    }
    if (payload.notes?.trim()) created.notes = payload.notes.trim();

    const nextList = sortBacklogJobs([...backlogJobs, created]);
    setBacklogJobs(nextList);
    saveLocalBacklogJobs(nextList);
    void persistBacklogJob(created, true);
    showToast(`Added "${created.lessonNumber ? `${created.lessonNumber} — ` : ''}${created.title}" to Backlog.`);
    return created;
  };

  const handleUpdateBacklogJob = (updated: BacklogJob) => {
    const nextList = sortBacklogJobs(
      backlogJobs.map((j) => (j.id === updated.id ? updated : j))
    );
    setBacklogJobs(nextList);
    saveLocalBacklogJobs(nextList);
    void persistBacklogJob(updated, false);

    // Mirror late Backlog edits (title, subject, bonus, estimate, steps) onto any linked Today task
    if (dailyState.studyTasks.some((t) => t.backlogJobId === updated.id)) {
      persistState({
        ...dailyState,
        studyTasks: dailyState.studyTasks.map((t) =>
          t.backlogJobId === updated.id ? syncStudyTaskFromBacklogJob(t, updated) : t
        ),
      });
    }
  };

  const handleDeleteBacklogJob = (jobId: string) => {
    const existing = backlogJobs.find((j) => j.id === jobId);
    if (existing && (existing.sourceScheduleEventId || existing.id.startsWith('bjs_'))) {
      addDismissedScheduleJobId(existing.id);
      const mergedDismissed = Array.from(
        new Set([...(backlogPrefs.dismissedScheduleJobIds ?? []), existing.id])
      ).slice(-200);
      const nextPrefs = { ...backlogPrefs, dismissedScheduleJobIds: mergedDismissed };
      setBacklogPrefs(nextPrefs);
      saveLocalBacklogPreferences(nextPrefs);
      syncUserPreferences({ backlogPrefs: nextPrefs });
    }
    const nextList = backlogJobs.filter((j) => j.id !== jobId);
    setBacklogJobs(nextList);
    saveLocalBacklogJobs(nextList);
    if (canCloudSync && user) {
      deleteBacklogJobFromCloud(user.uid, jobId)
        .then(() => clearLocalBacklogCopy())
        .catch((err) => setSyncError(formatCloudErrorMessage(err)));
    }
    showToast('Removed backlog job.');
  };

  const handleReorderBacklogJob = (jobId: string, direction: 'up' | 'down') => {
    const sorted = sortBacklogJobs(backlogJobs);
    const idx = sorted.findIndex((j) => j.id === jobId);
    if (idx < 0) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;
    const copy = [...sorted];
    const tmp = copy[idx];
    copy[idx] = copy[swapIdx];
    copy[swapIdx] = tmp;
    const reindexed = copy.map((j, i) => ({ ...j, order: i, updatedAtMs: Date.now() }));
    setBacklogJobs(reindexed);
    saveLocalBacklogJobs(reindexed);
    void persistBacklogJob(reindexed[idx], false);
    void persistBacklogJob(reindexed[swapIdx], false);
  };

  const handleAddBacklogJobsToStudyPlan = (
    jobIds: string[],
    targetDateKey: string,
    selectedStepIdsByJob?: Record<string, string[]>
  ) => {
    const byId = new Map(backlogJobs.map((j) => [j.id, j]));
    const jobsToAdd = jobIds
      .map((id) => byId.get(id))
      .filter((j): j is BacklogJob => Boolean(j));
    if (jobsToAdd.length === 0) return;

    const existingLinks = new Set(
      dailyState.studyTasks
        .map((t) => t.backlogJobId)
        .filter((id): id is string => Boolean(id))
    );

    const addedTasks: StudyTask[] = [];
    const updatedJobsMap = new Map<string, BacklogJob>();
    let addedCount = 0;

    for (const job of jobsToAdd) {
      const nextDates = job.linkedStudyDates.includes(targetDateKey)
        ? job.linkedStudyDates
        : [...job.linkedStudyDates, targetDateKey].sort();
      const updatedJob: BacklogJob = {
        ...job,
        linkedStudyDates: nextDates,
        status: job.status === 'backlog' ? 'in-progress' : job.status,
        updatedAtMs: Date.now(),
      };
      updatedJobsMap.set(job.id, updatedJob);

      if (targetDateKey === dailyState.dateKey) {
        if (!existingLinks.has(job.id)) {
          addedTasks.push(
            buildStudyTaskFromBacklogJob(job, {
              selectedStepIds: selectedStepIdsByJob?.[job.id],
            })
          );
          existingLinks.add(job.id);
          addedCount += 1;
        }
      } else {
        addedCount += 1;
      }
    }

    if (addedTasks.length > 0) {
      persistState({
        ...dailyState,
        studyTasks: [...dailyState.studyTasks, ...addedTasks],
      });
    }

    const nextJobs = sortBacklogJobs(
      backlogJobs.map((j) => updatedJobsMap.get(j.id) ?? j)
    );
    setBacklogJobs(nextJobs);
    saveLocalBacklogJobs(nextJobs);
    for (const uj of updatedJobsMap.values()) {
      void persistBacklogJob(uj, false);
    }

    if (targetDateKey === dailyState.dateKey) {
      showToast(
        addedCount > 0
          ? `Added ${addedCount} ${addedCount === 1 ? 'job' : 'jobs'} to today's Study Plan.`
          : 'Selected jobs are already in today’s Study Plan.'
      );
      setActiveTab('study');
    } else {
      showToast(
        `Scheduled ${addedCount} ${addedCount === 1 ? 'job' : 'jobs'} for ${targetDateKey}.`
      );
    }
  };

  const handleToggleAutoLoadBacklog = () => {
    const next = {
      ...backlogPrefs,
      autoLoadScheduledBacklog: !backlogPrefs.autoLoadScheduledBacklog,
    };
    setBacklogPrefs(next);
    saveLocalBacklogPreferences(next);
    syncUserPreferences({ backlogPrefs: next });
  };

  const handleToggleUnlinkBacklogOnDelete = () => {
    const next = {
      ...backlogPrefs,
      unlinkBacklogOnTaskDelete: !backlogPrefs.unlinkBacklogOnTaskDelete,
    };
    setBacklogPrefs(next);
    saveLocalBacklogPreferences(next);
    syncUserPreferences({ backlogPrefs: next });
  };

  const handleChangeBacklogSubjects = (next: BacklogSubjectPreferences) => {
    setBacklogSubjects(next);
    saveLocalBacklogSubjectPreferences(next);
    syncUserPreferences({ backlogSubjects: next });
  };

  const handleChangePaceTargetDateKey = (nextDateKey: string) => {
    const next = { ...backlogPrefs, paceTargetDateKey: nextDateKey };
    setBacklogPrefs(next);
    saveLocalBacklogPreferences(next);
    syncUserPreferences({ backlogPrefs: next });
  };

  const handleChangePaceIncludeBonus = (include: boolean) => {
    const next = { ...backlogPrefs, paceIncludeBonus: include };
    setBacklogPrefs(next);
    saveLocalBacklogPreferences(next);
    syncUserPreferences({ backlogPrefs: next });
  };

  const handleAddCustomWorkKind = (label: string) => {
    const clean = label.trim().slice(0, 48);
    if (!clean) return;
    const existing = backlogPrefs.customWorkKinds ?? [];
    if (existing.some((k) => k.toLowerCase() === clean.toLowerCase())) return;
    const next = {
      ...backlogPrefs,
      customWorkKinds: [...existing, clean].slice(0, 40),
    };
    setBacklogPrefs(next);
    saveLocalBacklogPreferences(next);
    syncUserPreferences({ backlogPrefs: next });
  };

  const handleStartScheduledBatchEarly = (batch: ForecastedBatch) => {
    const targetEvents = scheduleEvents.filter((ev) => ev.id === batch.eventId);
    const toCreate = materializeDueScheduledBacklogJobs(
      targetEvents,
      backlogJobs,
      batch.dateKey
    );
    if (toCreate.length === 0) {
      showToast('These scheduled jobs are already in Backlog.');
      return;
    }
    const merged = sortBacklogJobs([...backlogJobs, ...toCreate]);
    setBacklogJobs(merged);
    saveLocalBacklogJobs(merged);
    toCreate.forEach((job) => {
      void persistBacklogJob(job, true);
    });
    showToast(
      `Added ${toCreate.length} upcoming ${toCreate.length === 1 ? 'job' : 'jobs'} to Backlog early (won't duplicate later).`
    );
  };

  // Duplicate-safe auto-generation of Backlog jobs when a configured recurring Calendar lesson arrives.
  useEffect(() => {
    if (!hydrated || scheduleEvents.length === 0) return;
    const dismissed = new Set<string>([
      ...loadDismissedScheduleJobIds(),
      ...(backlogPrefs.dismissedScheduleJobIds ?? []),
    ]);
    const generated = materializeDueScheduledBacklogJobs(
      scheduleEvents,
      backlogJobs,
      dailyState.dateKey,
      Date.now(),
      dismissed
    );
    if (generated.length === 0) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const merged = sortBacklogJobs([...backlogJobs, ...generated]);
      setBacklogJobs(merged);
      saveLocalBacklogJobs(merged);
      generated.forEach((job) => {
        void persistBacklogJob(job, true);
      });
      showToast(
        `Added ${generated.length} scheduled lesson ${generated.length === 1 ? 'job' : 'jobs'} to Backlog.`
      );
    });
    return () => {
      cancelled = true;
    };
  }, [hydrated, scheduleEvents, backlogJobs, backlogPrefs.dismissedScheduleJobIds, dailyState.dateKey, persistBacklogJob, showToast, setBacklogJobs]);

  // Auto-load open Backlog jobs scheduled for today's Study Plan date once per day.
  useEffect(() => {
    if (!hydrated || !backlogPrefs.autoLoadScheduledBacklog || backlogJobs.length === 0) return;

    const existingLinks = new Set(
      dailyState.studyTasks
        .map((t) => t.backlogJobId)
        .filter((id): id is string => Boolean(id))
    );

    const toAdd: StudyTask[] = [];
    for (const job of backlogJobs) {
      if (job.status === 'archived' || job.status === 'done') continue;
      if (!job.linkedStudyDates.includes(dailyState.dateKey)) continue;
      const guardKey = `${dailyState.dateKey}:${job.id}`;
      if (existingLinks.has(job.id) || autoLoadedBacklogKeysRef.current.has(guardKey)) continue;
      autoLoadedBacklogKeysRef.current.add(guardKey);
      existingLinks.add(job.id);
      toAdd.push(buildStudyTaskFromBacklogJob(job));
    }

    if (toAdd.length === 0) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      persistState({
        ...dailyState,
        studyTasks: [...dailyState.studyTasks, ...toAdd],
      });
      showToast(
        `Auto-loaded ${toAdd.length} scheduled Backlog ${toAdd.length === 1 ? 'job' : 'jobs'} into today’s Study Plan.`
      );
    });
    return () => {
      cancelled = true;
    };
  }, [
    hydrated,
    backlogPrefs.autoLoadScheduledBacklog,
    backlogJobs,
    dailyState,
    persistState,
    showToast,
  ]);

  const recordMissionHistorySnapshot = (nextItems: OtherStuffItem[], dateKey: string) => {
    const stats = computeDailyMissionsStats(nextItems, dateKey);
    const next = sanitizeDailyMissionHistory([
      ...missionHistory.filter((e) => e.dateKey !== dateKey),
      { dateKey, done: stats.done, total: stats.total, pct: stats.pct },
    ]);
    setMissionHistory(next);
    saveLocalMissionHistory(next);
    syncUserPreferences({ missionHistory: next });
  };

  const handleSaveMissionRoutine = (payload: {
    name: string;
    steps: { title: string; description?: string; priority: OtherStuffPriority }[];
  }) => {
    const now = getEventTimestampMs();
    const created: MissionRoutineTemplate = {
      id: `mrt_${now.toString(36)}_${getRandomIdSuffix()}`,
      name: payload.name.trim(),
      steps: payload.steps,
      createdAtMs: now,
      updatedAtMs: now,
    };
    const next = [...missionTemplates, created];
    setMissionTemplates(next);
    saveLocalMissionTemplates(next);
    syncUserPreferences({ missionTemplates: next });
    showToast(`Saved routine "${created.name}".`);
  };

  const handleApplyMissionRoutine = async (template: MissionRoutineTemplate) => {
    const existingTitles = new Set(
      otherStuff
        .filter((i) => i.dateKey === dailyState.dateKey)
        .map((i) => i.title.trim().toLowerCase())
    );
    let added = 0;
    const nextItems = [...otherStuff];
    for (const step of template.steps) {
      const key = step.title.trim().toLowerCase();
      if (!key || existingTitles.has(key)) continue;
      existingTitles.add(key);
      const now = getEventTimestampMs();
      const item: OtherStuffItem = {
        id: `oth_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: step.title,
        description: step.description,
        subject: template.name.trim().slice(0, 48),
        completed: false,
        priority: step.priority,
        dateKey: dailyState.dateKey,
        createdAtMs: now,
        updatedAtMs: now,
      };
      nextItems.push(item);
      added += 1;
      if (canCloudSync && user) {
        try {
          await saveOtherStuffToCloud(user.uid, item, false);
        } catch (err) {
          setSyncError(formatCloudErrorMessage(err));
        }
      }
    }
    if (added === 0) {
      showToast(`"${template.name}" missions are already in today’s list.`);
      return;
    }
    const clean = sanitizeOtherStuffList(nextItems, dailyState.dateKey);
    setOtherStuff(clean);
    saveLocalOtherStuff(clean);
    recordMissionHistorySnapshot(clean, dailyState.dateKey);
    showToast(`Added ${added} ${added === 1 ? 'mission' : 'missions'} from "${template.name}".`);
  };

  const handleDeleteMissionRoutine = (templateId: string) => {
    const next = missionTemplates.filter((t) => t.id !== templateId);
    setMissionTemplates(next);
    saveLocalMissionTemplates(next);
    syncUserPreferences({ missionTemplates: next });
    showToast('Deleted routine template.');
  };

  const handleOpenBacklogJobFromStudy = (backlogJobId: string) => {
    setFocusedBacklogJobId(backlogJobId);
    setActiveTab('backlog');
  };

  const handleOpenStudyPlanTaskFromBacklog = (backlogJobId: string) => {
    setActiveTab('study');
    const match = dailyState.studyTasks.find((t) => t.backlogJobId === backlogJobId);
    if (match) {
      showToast(`Opened "${match.title}" in Study Plan.`);
    }
  };

  const handleSendScheduleEventToOtherStuff = async (
    evt: ResolvedScheduleOccurrence | WeeklyScheduleEvent
  ) => {
    const clean = buildOtherStuffFromScheduleEvent(evt, dailyState.dateKey);
    const nextList = [clean, ...otherStuff].slice(0, LIMITS.MAX_OTHER_STUFF);
    setOtherStuff(nextList);
    saveLocalOtherStuff(nextList);

    if (canCloudSync && user) {
      try {
        await saveOtherStuffToCloud(user.uid, clean, false);
        clearLocalOtherStuffCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }

    showToast(
      `Sent "${clean.title}" to Other Stuff on Overview (${clean.priority} priority kept).`
    );
  };

  const handleToggleSubtask = (taskId: string, subtaskId: string) => {
    const prevTask = dailyState.studyTasks.find((t) => t.id === taskId);
    const wasCompleted = Boolean(prevTask?.completed);
    const prevSub = prevTask?.subtasks?.find((s) => s.id === subtaskId);
    const checkingSubtask = Boolean(prevSub && !prevSub.completed);
    const now = Date.now();
    let splitLoggedSec = 0;
    let splitLoggedMin: number | undefined;
    let finishedTaskTimer = false;
    let taskForLog: StudyTask | null = null;
    let snapForLog: { focusedSec: number; elapsedSec: number } | null = null;

    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== taskId) return t;
      const nextSubtasks = (t.subtasks ?? []).map((s) =>
        s.id === subtaskId ? { ...s, completed: !s.completed, cancelled: undefined } : s
      );
      const nextCompleted = computeTaskCompletionFromSubtasks(nextSubtasks, t.completed);
      let updated: StudyTask = {
        ...t,
        completed: nextCompleted,
        subtasks: nextSubtasks,
      };
      if (checkingSubtask && t.timerStartedAt !== undefined && t.timerFinishedAt === undefined) {
        const splitResult = recordStudyTaskFocusSplit(updated, now, {
          subtaskId,
          minAutoMinutes: true,
        });
        updated = splitResult.task;
        splitLoggedSec = splitResult.splitSec;
        splitLoggedMin = splitResult.loggedMinutes;
      }
      if (
        !wasCompleted &&
        nextCompleted &&
        updated.timerStartedAt !== undefined &&
        updated.timerFinishedAt === undefined
      ) {
        updated = finishStudyTaskTimer(updated, now, { activeSubtaskId: subtaskId });
        finishedTaskTimer = true;
      }
      if (finishedTaskTimer || splitLoggedSec > 0) {
        taskForLog = updated;
        snapForLog = computeStudyTaskTimings(updated, now);
      }
      return updated;
    });

    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    const updatedSubTask = nextTasks.find((t) => t.id === taskId);
    if (updatedSubTask?.backlogJobId) {
      syncBacklogFromStudyTask(updatedSubTask);
    }

    if (taskForLog && snapForLog) {
      const recorded = taskForLog as StudyTask;
      const snap = snapForLog as { focusedSec: number; elapsedSec: number };
      const sharedElapsedSec = Math.max(
        snap.focusedSec,
        computeSharedStudySessionStats(nextTasks, now).sharedElapsedSec
      );
      if (finishedTaskTimer && (snap.focusedSec > 0 || sharedElapsedSec > 0 || (recorded.focusSplits?.length ?? 0) > 0)) {
        recordStopwatchLog({
          action: 'finish-task',
          task: recorded,
          recordedAtMs: now,
          focusedSec: snap.focusedSec,
          elapsedSec: sharedElapsedSec,
          subtaskTitle: prevSub?.title,
          splitSec: splitLoggedSec > 0 ? splitLoggedSec : undefined,
          loggedMinutes: resolveTaskDuration(recorded).actualMinutes ?? splitLoggedMin,
          splits: recorded.focusSplits,
        });
      } else if (splitLoggedSec > 0) {
        recordStopwatchLog({
          action: 'finish-subtask',
          task: recorded,
          recordedAtMs: now,
          focusedSec: snap.focusedSec,
          elapsedSec: sharedElapsedSec,
          subtaskTitle: prevSub?.title,
          splitSec: splitLoggedSec,
          loggedMinutes: splitLoggedMin,
          splits: recorded.focusSplits,
        });
      }
    }

    const updatedTask = nextTasks.find((t) => t.id === taskId);
    if (updatedTask) {
      if (!wasCompleted && updatedTask.completed) {
        updateNextFocusState((prev) =>
          advanceNextAfterTaskCompleted(prev, taskId, nextTasks, dailyState.dateKey)
        );
      } else if (checkingSubtask && !updatedTask.completed) {
        updateNextFocusState((prev) =>
          noteStudyTaskActivity(prev, taskId, nextTasks, dailyState.dateKey)
        );
      }
    }
  };

  const handleToggleCancelSubtask = (taskId: string, subtaskId: string) => {
    persistState({
      ...dailyState,
      studyTasks: dailyState.studyTasks.map((t) => {
        if (t.id !== taskId) return t;
        const nextSubtasks = (t.subtasks ?? []).map((s) => {
          if (s.id !== subtaskId) return s;
          if (s.cancelled) {
            const restored = { ...s, completed: false };
            delete restored.cancelled;
            return restored;
          }
          return { ...s, completed: false, cancelled: true };
        });
        return {
          ...t,
          completed: computeTaskCompletionFromSubtasks(nextSubtasks, t.completed),
          subtasks: nextSubtasks,
        };
      }),
    });
  };

  const handleDeleteSubtask = (taskId: string, subtaskId: string) => {
    const targetTask = dailyState.studyTasks.find((t) => t.id === taskId);
    const removedSub = targetTask?.subtasks?.find((s) => s.id === subtaskId);
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== taskId) return t;
      const nextSubtasks = (t.subtasks ?? []).filter((s) => s.id !== subtaskId);
      return {
        ...t,
        completed: computeTaskCompletionFromSubtasks(nextSubtasks, t.completed),
        subtasks: nextSubtasks,
      };
    });
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    const updatedTask = nextTasks.find((t) => t.id === taskId);
    if (updatedTask?.backlogJobId && removedSub?.backlogStepId) {
      syncBacklogFromStudyTask(updatedTask, {
        syncStructure: true,
        deletedBacklogStepId: removedSub.backlogStepId,
      });
    }
  };

  const handleReorderTask = (taskId: string, destination: 'up' | 'down' | string) => {
    const nextTasks = reorderStudyTask(dailyState.studyTasks, taskId, destination);
    if (nextTasks === dailyState.studyTasks) return;
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
  };

  const handleReorderSubtask = (
    taskId: string,
    subtaskId: string,
    destination: 'up' | 'down' | string
  ) => {
    let changed = false;
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== taskId) return t;
      const current = t.subtasks ?? [];
      const nextSubtasks = reorderStudySubtask(current, subtaskId, destination);
      if (nextSubtasks === current) return t;
      changed = true;
      return {
        ...t,
        subtasks: nextSubtasks,
      };
    });
    if (!changed) return;
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    const updatedTask = nextTasks.find((t) => t.id === taskId);
    if (updatedTask?.backlogJobId) {
      syncBacklogFromStudyTask(updatedTask, { syncStructure: true });
    }
  };

  const handleTogglePrayer = (key: PrayerKey) => {
    persistState({
      ...dailyState,
      prayers: {
        ...dailyState.prayers,
        [key]: !dailyState.prayers[key],
      },
    });
  };

  const handleTogglePhysical = () => {
    persistState({
      ...dailyState,
      physicalActivity: {
        ...dailyState.physicalActivity,
        completed: !dailyState.physicalActivity.completed,
      },
    });
  };

  const handleChangePhysicalNote = (note: string) => {
    persistState(
      {
        ...dailyState,
        physicalActivity: {
          ...dailyState.physicalActivity,
          note: sanitizeNote(note, LIMITS.MAX_NOTE_LEN),
        },
      },
      true
    );
  };

  const handleToggleVideo = () => {
    persistState({
      ...dailyState,
      reviewVideo: {
        ...dailyState.reviewVideo,
        completed: !dailyState.reviewVideo.completed,
      },
    });
  };

  const handleChangeVideoNote = (note: string) => {
    persistState(
      {
        ...dailyState,
        reviewVideo: {
          ...dailyState.reviewVideo,
          note: sanitizeNote(note, LIMITS.MAX_NOTE_LEN),
        },
      },
      true
    );
  };

  const handleChangeDayNote = (note: string) => {
    persistState(
      {
        ...dailyState,
        dayNote: sanitizeNote(note, LIMITS.MAX_DAY_NOTE_LEN),
      },
      true
    );
  };

  const handleToggleFriendsTalked = () => {
    const current = dailyState.socialConnections.talkedFiveFriends;
    const nextDone = !current.completed;
    const currentCount = sanitizeFriendCount(current.count);
    const nextCount = nextDone ? Math.max(5, currentCount) : currentCount >= 5 ? 0 : currentCount;
    persistState({
      ...dailyState,
      socialConnections: {
        ...dailyState.socialConnections,
        talkedFiveFriends: {
          ...current,
          completed: nextDone,
          count: nextCount,
        },
      },
    });
  };

  const handleChangeFriendsCount = (rawCount: number) => {
    const nextCount = sanitizeFriendCount(rawCount);
    persistState({
      ...dailyState,
      socialConnections: {
        ...dailyState.socialConnections,
        talkedFiveFriends: {
          ...dailyState.socialConnections.talkedFiveFriends,
          count: nextCount,
          completed: nextCount >= 5,
        },
      },
    });
  };

  const handleChangeFriendsTalkedNote = (note: string) => {
    persistState(
      {
        ...dailyState,
        socialConnections: {
          ...dailyState.socialConnections,
          talkedFiveFriends: {
            ...dailyState.socialConnections.talkedFiveFriends,
            note: sanitizeNote(note, LIMITS.MAX_NOTE_LEN),
          },
        },
      },
      true
    );
  };

  const handleToggleFriendsCalled = () => {
    persistState({
      ...dailyState,
      socialConnections: {
        ...dailyState.socialConnections,
        calledFriend: {
          ...dailyState.socialConnections.calledFriend,
          completed: !dailyState.socialConnections.calledFriend.completed,
        },
      },
    });
  };

  const handleChangeFriendsCalledNote = (note: string) => {
    persistState(
      {
        ...dailyState,
        socialConnections: {
          ...dailyState.socialConnections,
          calledFriend: {
            ...dailyState.socialConnections.calledFriend,
            note: sanitizeNote(note, LIMITS.MAX_NOTE_LEN),
          },
        },
      },
      true
    );
  };

  const handleConfirmNewDay = async ({
    overrideDayLabel,
    carryOverUnfinishedStudy,
    nextDayMode,
  }: {
    overrideDayLabel: string;
    carryOverUnfinishedStudy: boolean;
    nextDayMode: NextDayMode;
  }) => {
    flushPendingNoteSave();
    const { archivedRecord, nextDayState } = archiveAndResetDay(dailyState, {
      overrideDayLabel,
      carryOverUnfinishedStudy,
      nextDayMode,
    });

    const nextRecords = [...records, archivedRecord];
    setRecords(nextRecords);
    saveLocalRecords(nextRecords);
    setDailyState(nextDayState);
    saveLocalState(nextDayState);

    if (canCloudSync && user) {
      try {
        await archiveDayAtomic(
          user.uid,
          archivedRecord,
          nextDayState,
          stateExistsRef.current
        );
        stateExistsRef.current = true;
        clearLocalPhoneCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }

    setNewDayOpen(false);
    showToast(
      `Saved "${archivedRecord.dayLabel}" (${archivedRecord.overallScore}%). Now on ${nextDayState.dayLabel}.`
    );
  };

  const handleDropAndJumpToday = async ({
    carryOverUnfinishedStudy,
  }: {
    carryOverUnfinishedStudy: boolean;
  }) => {
    flushPendingNoteSave();
    const nextDayState = dropAndJumpToToday(dailyState, {
      carryOverUnfinishedStudy,
    });

    setDailyState(nextDayState);
    saveLocalState(nextDayState);

    if (canCloudSync && user) {
      try {
        await saveDailyState(user.uid, nextDayState, stateExistsRef.current);
        stateExistsRef.current = true;
        clearLocalPhoneCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }

    setNewDayOpen(false);
    showToast(`Dropped old day and jumped to Today (${nextDayState.dayLabel}).`);
  };

  const handleDeleteRecord = async (recordId: string) => {
    const next = records.filter((r) => r.id !== recordId);
    setRecords(next);
    saveLocalRecords(next);

    if (canCloudSync && user) {
      try {
        await deleteArchivedRecord(user.uid, recordId);
        clearLocalRecordsCopy();
      } catch (err) {
        setSyncError(formatCloudErrorMessage(err));
      }
    }
  };

  const summary = useMemo(() => computeDaySummary(dailyState), [dailyState]);
  const trend = useMemo(() => computeTrendAnalysis(records), [records]);
  const achievements = useMemo(
    () =>
      computeAchievements(records, dailyState, {
        backlogJobs,
        scheduleEvents,
      }),
    [records, dailyState, backlogJobs, scheduleEvents]
  );

  const unlockedPetsCount = useMemo(
    () => achievements.filter((a) => a.unlocked).length,
    [achievements]
  );
  const totalPetsCount = achievements.length;

  const equippedAvatar = useMemo(
    () => resolveEquippedAvatar(achievements, selectedAvatarId),
    [achievements, selectedAvatarId]
  );

  const userInitial = (user?.displayName?.[0] || user?.email?.[0] || 'R').toUpperCase();

  const unlockedKey = useMemo(
    () =>
      achievements
        .filter((a) => a.unlocked)
        .map((a) => a.id)
        .join(','),
    [achievements]
  );

  useEffect(() => {
    if (!hydrated) return;
    const currentSet = new Set(unlockedKey ? unlockedKey.split(',') : []);
    if (knownUnlockedRef.current === null) {
      knownUnlockedRef.current = currentSet;
      return;
    }
    const newlyUnlockedId = [...currentSet].find((id) => !knownUnlockedRef.current!.has(id));
    knownUnlockedRef.current = currentSet;
    if (newlyUnlockedId) {
      const ach = achievements.find((a) => a.id === newlyUnlockedId);
      if (ach) {
        showToast(
          `Achievement unlocked: ${ach.title}! New pet profile pic: ${ach.rewardAvatar.name}.`
        );
      }
    }
  }, [hydrated, unlockedKey, achievements, showToast]);

  const handleSelectAvatar = (avatarId: string) => {
    setSelectedAvatarId(avatarId);
    selectedAvatarIdRef.current = avatarId;
    saveSelectedAvatarId(avatarId);
    syncUserPreferences({ selectedAvatarId: avatarId });
    if (avatarId === 'default') {
      showToast('Profile pic switched back to your letter initial.');
      return;
    }
    const found = achievements.find((a) => a.rewardAvatar.id === avatarId);
    if (found) {
      showToast(`Equipped ${found.rewardAvatar.name} as your profile picture!`);
    }
  };

  const firstName = user?.displayName?.split(' ')[0];
  const greetingText = hydrated
    ? `${getTimeGreeting()}${firstName ? `, ${firstName}` : ''}`
    : 'Welcome back';
  const fullDateHeading = hydrated
    ? formatFullDateHeading(dailyState.dateKey, dailyState.dayLabel)
    : 'Today';
  const realTodayKey = hydrated ? getLocalDateKey() : dailyState.dateKey;
  const isOffRealToday = hydrated && dailyState.dateKey !== realTodayKey;

  const pageHeading =
    activeTab === 'dashboard'
      ? fullDateHeading
      : activeTab === 'study'
      ? 'Senior 3 Study Plan'
      : activeTab === 'backlog'
      ? 'Study Backlog'
      : activeTab === 'focus'
      ? 'Focus Stopwatch'
      : activeTab === 'mistakes'
      ? 'Daily Mistakes Review'
      : activeTab === 'prayers'
      ? 'Prayers, Connections & Recharge'
      : activeTab === 'progress'
      ? 'Progress & Insights'
      : activeTab === 'history'
      ? 'Schedule & History'
      : activeTab === 'logs'
      ? 'Daily Logs'
      : activeTab === 'achievements'
      ? 'Achievements & Streaks'
      : 'Workspace Settings';

  const pageSubtitle =
    activeTab === 'dashboard'
      ? user
        ? `Manual daily cycle · Saved on Firebase (${user.email}) · Local phone copy cleared on New Day`
        : 'Manual daily cycle · Saved locally on this device · Sign in to sync across devices'
      : activeTab === 'study'
      ? 'Organize Senior 3 tasks, add optional bonus shifts & durations, and save subject templates.'
      : activeTab === 'backlog'
      ? 'Keep unfinished lessons and worksheets organized by subject and add them cleanly into your Study Plan.'
      : activeTab === 'focus'
      ? 'Circular study stopwatch linked live to your active subject, task steps, Focused time, and Elapsed time.'
      : activeTab === 'mistakes'
      ? 'Capture end-of-day mistakes by category block, record lessons learned, and track what you will never repeat.'
      : activeTab === 'prayers'
      ? 'Track your five daily prayers alongside friends, physical activity, and daily review video.'
      : activeTab === 'progress'
      ? 'Track your upward curve across study blocks, five prayers, friends & connections, activity, and review videos.'
      : activeTab === 'history'
      ? 'View Weekly Lessons, Important Events, or Both across Week & Month views, track subject study hours, and export archived cycles.'
      : activeTab === 'logs'
      ? 'Review every saved day, finished and unfinished tasks, prayers, notes, and CSV exports in one organized log.'
      : activeTab === 'achievements'
      ? 'Unlock milestones automatically from your real study tasks, prayer streaks, and daily scores.'
      : 'Manage appearance, cloud sync, Codex read-only plugin, app installation, and workspace preferences.';

  return (
    <div id="top" className="min-h-screen flex bg-[#F5F7FB] dark:bg-[#080D18] transition-colors">
      <SidebarNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        overallScore={summary.overallScore}
        user={user}
        authLoading={authLoading}
        equippedAvatar={equippedAvatar}
        unlockedPetsCount={unlockedPetsCount}
        totalPetsCount={totalPetsCount}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        desktopCollapsed={desktopSidebarCollapsed}
        onToggleDesktopCollapse={() => {
          setDesktopSidebarCollapsed(true);
          try {
            window.localStorage.setItem('ruvo_sidebar_collapsed_v1', '1');
          } catch {
            // Ignore storage errors gracefully
          }
        }}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopHeader
          tasks={dailyState.studyTasks}
          records={records}
          user={user}
          authLoading={authLoading}
          equippedAvatar={equippedAvatar}
          userInitial={userInitial}
          unlockedPetsCount={unlockedPetsCount}
          totalPetsCount={totalPetsCount}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          desktopSidebarCollapsed={desktopSidebarCollapsed}
          onOpenDesktopSidebar={() => {
            setDesktopSidebarCollapsed(false);
            try {
              window.localStorage.setItem('ruvo_sidebar_collapsed_v1', '0');
            } catch {
              // Ignore storage errors gracefully
            }
          }}
          onSelectTab={setActiveTab}
          onSignIn={handleSignIn}
        />

        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              {activeTab === 'dashboard' && (
                <p className="text-xs sm:text-sm font-medium text-violet-600 dark:text-violet-300">
                  {greetingText}
                </p>
              )}
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {pageHeading}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                {pageSubtitle}
              </p>
            </div>

            {(activeTab === 'dashboard' || activeTab === 'study' || activeTab === 'prayers') && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {isOffRealToday && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewDayInitialMode('auto');
                      setNewDayOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/35 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    <span>Jump to Today</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setNewDayInitialMode('manual');
                    setNewDayOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-xl transition-colors shadow-sm whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500"
                >
                  <Sun className="w-4 h-4 text-current" aria-hidden="true" />
                  <span>Start New Day</span>
                </button>
              </div>
            )}
          </div>

          {feedbackMessage && (
            <div
              role="status"
              className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 px-4 py-3 rounded-xl text-sm flex items-center justify-between gap-4"
            >
              <span>{feedbackMessage}</span>
              <button
                type="button"
                onClick={() => setFeedbackMessage(null)}
                className="text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {syncError && (
            <div
              role="alert"
              className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 px-4 py-3 rounded-xl text-sm flex items-center justify-between gap-4"
            >
              <span>{syncError}</span>
              <div className="flex items-center gap-3 shrink-0">
                {canCloudSync && (
                  <button
                    type="button"
                    onClick={retryCloudSync}
                    className="text-xs font-semibold text-amber-900 dark:text-amber-200 underline"
                  >
                    Retry Sync
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSyncError(null)}
                  className="text-xs font-medium text-amber-900 dark:text-amber-300 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {!hydrated ? (
            <div className="space-y-5" aria-label="Loading workspace">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-28 bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl animate-pulse"
                  />
                ))}
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <div className="xl:col-span-4 h-80 bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl animate-pulse" />
                <div className="xl:col-span-4 h-80 bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl animate-pulse" />
                <div className="xl:col-span-4 h-80 bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl animate-pulse" />
              </div>
            </div>
          ) : (
            <motion.div
              key={activeTab}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.16 }}
              className="space-y-5"
            >
              {activeTab === 'dashboard' && (
                <>
                  <ScoreStrip summary={summary} prayerStreak={trend.currentPrayerStreak} />

                  <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-5 items-start">
                    <div>
                      <StudyChecklist
                        tasks={dailyState.studyTasks}
                        templates={templates}
                        nextTaskId={activeNextTaskId}
                        onSetNextTask={handleSetNextTask}
                        onDismissNextTask={handleDismissNextTask}
                        onAddTask={handleAddTask}
                        onToggleTask={handleToggleTask}
                        onToggleTaskBonus={handleToggleTaskBonus}
                        onUpdateTaskTitle={handleUpdateTaskTitle}
                        onUpdateTaskTiming={handleUpdateTaskTiming}
                        onDeleteTask={handleDeleteTask}
                        onStartTaskTimer={handleStartTaskTimer}
                        onPauseTaskFocus={handlePauseTaskFocus}
                        onResumeTaskFocus={handleResumeTaskFocus}
                        onFinishTaskTimer={handleFinishTaskTimer}
                        onStopAndSaveTaskTimer={handleStopAndSaveTaskTimer}
                        onResetTaskTimer={handleResetTaskTimer}
                        onRecordTaskFocusSplit={handleRecordTaskFocusSplit}
                        onAddSubtask={handleAddSubtask}
                        onUpdateSubtaskTitle={handleUpdateSubtaskTitle}
                        onToggleSubtaskBonus={handleToggleSubtaskBonus}
                        onUpdateSubtaskTiming={handleUpdateSubtaskTiming}
                        onAddLessonSteps={handleAddLessonSteps}
                        onApplyTemplateToTask={handleApplyTemplateToTask}
                        onToggleSubtask={handleToggleSubtask}
                        onToggleCancelSubtask={handleToggleCancelSubtask}
                        onDeleteSubtask={handleDeleteSubtask}
                        onReorderTask={handleReorderTask}
                        onReorderSubtask={handleReorderSubtask}
                        onSaveTemplate={handleSaveTemplate}
                        onDeleteTemplate={handleDeleteTemplate}
                        onOpenTemplatesInSettings={openTemplatesInSettings}
                        onOpenStopwatch={openStopwatchForTask}
                        onOpenBacklogJob={handleOpenBacklogJobFromStudy}
                        backlogJobs={backlogJobs}
                        onLinkBacklogJob={handleLinkStudyTaskToBacklogJob}
                      />
                    </div>

                    <div className="space-y-5">
                      <PrayerChecklist
                        prayers={dailyState.prayers}
                        onTogglePrayer={handleTogglePrayer}
                        onViewSchedule={() => setActiveTab('prayers')}
                      />

                      <ProgressChart
                        records={records}
                        todayState={dailyState}
                        compact
                        onOpenFullProgress={() => setActiveTab('progress')}
                      />
                    </div>
                  </div>

                  <HabitsChecklist
                    physicalActivity={dailyState.physicalActivity}
                    reviewVideo={dailyState.reviewVideo}
                    socialConnections={dailyState.socialConnections}
                    dayNote={dailyState.dayNote}
                    onTogglePhysical={handleTogglePhysical}
                    onChangePhysicalNote={handleChangePhysicalNote}
                    onToggleVideo={handleToggleVideo}
                    onChangeVideoNote={handleChangeVideoNote}
                    onToggleFriendsTalked={handleToggleFriendsTalked}
                    onChangeFriendsCount={handleChangeFriendsCount}
                    onChangeFriendsTalkedNote={handleChangeFriendsTalkedNote}
                    onToggleFriendsCalled={handleToggleFriendsCalled}
                    onChangeFriendsCalledNote={handleChangeFriendsCalledNote}
                    onChangeDayNote={handleChangeDayNote}
                  />

                  <WeeklyCalendar
                    events={scheduleEvents}
                    todayDateKey={dailyState.dateKey}
                    compact
                    onSaveEvent={handleSaveScheduleEvent}
                    onSetDateOverride={handleSetScheduleDateOverride}
                    onDeleteEvent={handleDeleteScheduleEvent}
                    onSendToStudyPlan={handleSendScheduleEventToStudyPlan}
                    onSendToOtherStuff={handleSendScheduleEventToOtherStuff}
                    onOpenFullCalendar={() => setActiveTab('history')}
                    studyTemplates={templates}
                  />

                  <OtherStuffCard
                    items={otherStuff}
                    todayDateKey={dailyState.dateKey}
                    onAddItem={handleAddOtherStuff}
                    onToggleItem={handleToggleOtherStuff}
                    onUpdateItem={handleUpdateOtherStuff}
                    onDeleteItem={handleDeleteOtherStuff}
                    routineTemplates={missionTemplates}
                    onSaveRoutineTemplate={handleSaveMissionRoutine}
                    onApplyRoutineTemplate={handleApplyMissionRoutine}
                    onDeleteRoutineTemplate={handleDeleteMissionRoutine}
                  />

                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
                    <div className="xl:col-span-6">
                      <AchievementsPanel
                        achievements={achievements}
                        equippedAvatarId={equippedAvatar?.id ?? null}
                        onSelectAvatar={handleSelectAvatar}
                        compact
                        onViewAll={() => setActiveTab('achievements')}
                      />
                    </div>
                    <div className="xl:col-span-6">
                      <StreakCalendarCard
                        currentStreak={trend.currentPrayerStreak}
                        longestStreak={trend.longestPrayerStreak}
                        todayDateKey={dailyState.dateKey}
                        bestDay={trend.bestDay}
                        records={records}
                      />
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'study' && (
                <div className="space-y-5">
                  <ScoreStrip summary={summary} prayerStreak={trend.currentPrayerStreak} />
                  <StudyChecklist
                    tasks={dailyState.studyTasks}
                    templates={templates}
                    nextTaskId={activeNextTaskId}
                    onSetNextTask={handleSetNextTask}
                    onDismissNextTask={handleDismissNextTask}
                    onAddTask={handleAddTask}
                    onToggleTask={handleToggleTask}
                    onToggleTaskBonus={handleToggleTaskBonus}
                    onUpdateTaskTitle={handleUpdateTaskTitle}
                    onUpdateTaskTiming={handleUpdateTaskTiming}
                    onDeleteTask={handleDeleteTask}
                    onStartTaskTimer={handleStartTaskTimer}
                    onPauseTaskFocus={handlePauseTaskFocus}
                    onResumeTaskFocus={handleResumeTaskFocus}
                    onContinueTaskFocus={handleContinueTaskFocus}
                    onFinishTaskTimer={handleFinishTaskTimer}
                    onStopAndSaveTaskTimer={handleStopAndSaveTaskTimer}
                    onResetTaskTimer={handleResetTaskTimer}
                    onRecordTaskFocusSplit={handleRecordTaskFocusSplit}
                    onAddSubtask={handleAddSubtask}
                    onUpdateSubtaskTitle={handleUpdateSubtaskTitle}
                    onToggleSubtaskBonus={handleToggleSubtaskBonus}
                    onUpdateSubtaskTiming={handleUpdateSubtaskTiming}
                    onAddLessonSteps={handleAddLessonSteps}
                    onApplyTemplateToTask={handleApplyTemplateToTask}
                    onToggleSubtask={handleToggleSubtask}
                    onToggleCancelSubtask={handleToggleCancelSubtask}
                    onDeleteSubtask={handleDeleteSubtask}
                    onReorderTask={handleReorderTask}
                    onReorderSubtask={handleReorderSubtask}
                    onSaveTemplate={handleSaveTemplate}
                    onDeleteTemplate={handleDeleteTemplate}
                    onOpenTemplatesInSettings={openTemplatesInSettings}
                    onOpenStopwatch={openStopwatchForTask}
                    onOpenBacklogJob={handleOpenBacklogJobFromStudy}
                    backlogJobs={backlogJobs}
                    onLinkBacklogJob={handleLinkStudyTaskToBacklogJob}
                    expandedView
                  />
                </div>
              )}

              {activeTab === 'backlog' && (
                <BacklogWorkspace
                  jobs={backlogJobs}
                  activeDateKey={dailyState.dateKey}
                  todayTasks={dailyState.studyTasks}
                  onCreateJob={handleCreateBacklogJob}
                  onUpdateJob={handleUpdateBacklogJob}
                  onDeleteJob={handleDeleteBacklogJob}
                  onReorderJob={handleReorderBacklogJob}
                  onAddJobsToStudyPlan={handleAddBacklogJobsToStudyPlan}
                  onOpenStudyPlanTask={handleOpenStudyPlanTaskFromBacklog}
                  initialSelectedJobId={focusedBacklogJobId}
                  subjectPrefs={backlogSubjects}
                  onChangeSubjectPrefs={handleChangeBacklogSubjects}
                  scheduleEvents={scheduleEvents}
                  paceTargetDateKey={backlogPrefs.paceTargetDateKey ?? ''}
                  paceIncludeBonus={Boolean(backlogPrefs.paceIncludeBonus)}
                  customWorkKinds={backlogPrefs.customWorkKinds ?? []}
                  onChangePaceTargetDateKey={handleChangePaceTargetDateKey}
                  onChangePaceIncludeBonus={handleChangePaceIncludeBonus}
                  onAddCustomWorkKind={handleAddCustomWorkKind}
                  onStartScheduledBatchEarly={handleStartScheduledBatchEarly}
                  templates={templates}
                  onOpenCalendar={() => setActiveTab('history')}
                />
              )}

              {activeTab === 'focus' && (
                <FocusStopwatchView
                  tasks={dailyState.studyTasks}
                  selectedTaskId={selectedStopwatchTaskId}
                  onSelectTask={handleSelectStopwatchTask}
                  preferredSubtaskByTask={preferredSubtaskByTask}
                  onChangePreferredSubtask={handleChangePreferredSubtask}
                  nextTaskId={activeNextTaskId}
                  onSetNextTask={handleSetNextTask}
                  onStartTaskTimer={handleStartTaskTimer}
                  onPauseTaskFocus={handlePauseTaskFocus}
                  onResumeTaskFocus={handleResumeTaskFocus}
                  onContinueTaskFocus={handleContinueTaskFocus}
                  onStopAndSaveTaskTimer={handleStopAndSaveTaskTimer}
                  onFinishTaskTimer={handleFinishTaskTimer}
                  onResetTaskTimer={handleResetTaskTimer}
                  onFinishSubtaskTimer={handleFinishSubtaskTimer}
                  onClearSubtaskTime={handleClearSubtaskTime}
                  onRecordTaskFocusSplit={handleRecordTaskFocusSplit}
                  onToggleTask={handleToggleTask}
                  onToggleSubtask={handleToggleSubtask}
                  onAddLessonSteps={handleAddLessonSteps}
                  onOpenStudyPlan={() => setActiveTab('study')}
                  stopwatchLogs={stopwatchLogs}
                  onDeleteStopwatchLog={handleDeleteStopwatchLog}
                  onClearStopwatchLogs={handleClearStopwatchLogs}
                />
              )}

              {activeTab === 'mistakes' && (
                <MistakesReview
                  mistakes={mistakes}
                  todayDateKey={dailyState.dateKey}
                  onSaveMistake={handleSaveMistake}
                  onToggleResolved={handleToggleMistakeResolved}
                  onDeleteMistake={handleDeleteMistake}
                />
              )}

              {activeTab === 'prayers' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-5">
                    <PrayerChecklist
                      prayers={dailyState.prayers}
                      onTogglePrayer={handleTogglePrayer}
                    />
                  </div>
                  <div className="lg:col-span-7">
                    <HabitsChecklist
                      physicalActivity={dailyState.physicalActivity}
                      reviewVideo={dailyState.reviewVideo}
                      socialConnections={dailyState.socialConnections}
                      dayNote={dailyState.dayNote}
                      onTogglePhysical={handleTogglePhysical}
                      onChangePhysicalNote={handleChangePhysicalNote}
                      onToggleVideo={handleToggleVideo}
                      onChangeVideoNote={handleChangeVideoNote}
                      onToggleFriendsTalked={handleToggleFriendsTalked}
                      onChangeFriendsCount={handleChangeFriendsCount}
                      onChangeFriendsTalkedNote={handleChangeFriendsTalkedNote}
                      onToggleFriendsCalled={handleToggleFriendsCalled}
                      onChangeFriendsCalledNote={handleChangeFriendsCalledNote}
                      onChangeDayNote={handleChangeDayNote}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'progress' && (
                <WorkspaceProgressView
                  trend={trend}
                  records={records}
                  dailyState={dailyState}
                  otherStuff={otherStuff}
                  missionHistory={missionHistory}
                  stopwatchLogs={stopwatchLogs}
                />
              )}

              {activeTab === 'history' && (
                <div className="space-y-5">
                  <WeeklyCalendar
                    events={scheduleEvents}
                    todayDateKey={dailyState.dateKey}
                    studyTasks={dailyState.studyTasks}
                    onToggleStudyTask={handleToggleTask}
                    onOpenStudyPlan={() => setActiveTab('study')}
                    onSaveEvent={handleSaveScheduleEvent}
                    onSetDateOverride={handleSetScheduleDateOverride}
                    onDeleteEvent={handleDeleteScheduleEvent}
                    onSendToStudyPlan={handleSendScheduleEventToStudyPlan}
                    onSendToOtherStuff={handleSendScheduleEventToOtherStuff}
                    customWorkKinds={backlogPrefs.customWorkKinds ?? []}
                    onAddCustomWorkKind={handleAddCustomWorkKind}
                    studyTemplates={templates}
                  />
                  <StreakCalendarCard
                    currentStreak={trend.currentPrayerStreak}
                    longestStreak={trend.longestPrayerStreak}
                    todayDateKey={dailyState.dateKey}
                    bestDay={trend.bestDay}
                    records={records}
                  />
                  <HistoryTable records={records} onDeleteRecord={handleDeleteRecord} />
                </div>
              )}

              {activeTab === 'logs' && (
                <DailyLogsView
                  records={records}
                  dailyState={dailyState}
                  onDeleteRecord={handleDeleteRecord}
                  onOpenStudyPlan={() => setActiveTab('study')}
                />
              )}

              {activeTab === 'achievements' && (
                <div className="space-y-5">
                  <AchievementsPanel
                    achievements={achievements}
                    equippedAvatarId={equippedAvatar?.id ?? null}
                    onSelectAvatar={handleSelectAvatar}
                  />
                  <StreakCalendarCard
                    currentStreak={trend.currentPrayerStreak}
                    longestStreak={trend.longestPrayerStreak}
                    todayDateKey={dailyState.dateKey}
                    bestDay={trend.bestDay}
                    records={records}
                  />
                </div>
              )}

              {activeTab === 'settings' && (
                <WorkspaceSettingsView
                  user={user}
                  syncError={syncError}
                  onRetrySync={retryCloudSync}
                  templates={templates}
                  codexPairing={codexPairing}
                  codexSyncing={codexSyncing}
                  codexStatusError={codexStatusError}
                  codexStorage={codexStorage}
                  onSignIn={handleSignIn}
                  onSignOut={handleSignOut}
                  onOpenCalendar={() => setActiveTab('history')}
                  onSaveTemplate={handleSaveTemplate}
                  onDeleteTemplate={handleDeleteTemplate}
                  onGenerateCodexPairing={handleGenerateCodexPairing}
                  onSyncCodexNow={() => pushCodexSnapshot(undefined, true)}
                  onRevokeCodexPairing={handleRevokeCodexPairing}
                  autoLoadScheduledBacklog={backlogPrefs.autoLoadScheduledBacklog}
                  unlinkBacklogOnTaskDelete={backlogPrefs.unlinkBacklogOnTaskDelete}
                  onToggleAutoLoadBacklog={handleToggleAutoLoadBacklog}
                  onToggleUnlinkBacklogOnDelete={handleToggleUnlinkBacklogOnDelete}
                />
              )}
            </motion.div>
          )}
        </main>
      </div>

      <NewDayDialog
        open={newDayOpen}
        currentState={dailyState}
        summary={summary}
        realTodayKey={realTodayKey}
        initialMode={newDayInitialMode}
        onClose={() => setNewDayOpen(false)}
        onConfirm={handleConfirmNewDay}
        onDropAndJumpToday={handleDropAndJumpToday}
      />

      <OfflineIndicator />
    </div>
  );
}

const getEventTimestampMs = (): number => Date.now();
const getRandomIdSuffix = (): string => Math.random().toString(36).slice(2, 6);

export function MizanApp() {
  return (
    <ErrorBoundary>
      <MizanWorkspace />
    </ErrorBoundary>
  );
}
