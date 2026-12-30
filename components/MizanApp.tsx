'use client';

import dynamic from 'next/dynamic';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Loader2, RotateCcw, Sun } from 'lucide-react';
import {
  archiveDayAtomic,
  clearAllStopwatchLogsFromCloud,
  clearStopwatchLogFocusInCloud,
  deleteArchivedRecord,
  deleteBacklogJobFromCloud,
  deleteMistakeCoachSummaryFromCloud,
  deleteMistakeCoachThreadFromCloud,
  deleteMistakeFromCloud,
  deleteOtherStuffFromCloud,
  deleteQuestionMissionFromCloud,
  deleteQuestionTemplateFromCloud,
  deleteScheduleEventFromCloud,
  deleteStopwatchLogFromCloud,
  deleteTemplateFromCloud,
  saveBacklogJobToCloud,
  saveDailyState,
  saveMistakeCoachSummaryToCloud,
  saveMistakeCoachThreadToCloud,
  saveMistakeToCloud,
  saveOtherStuffToCloud,
  saveQuestionMissionToCloud,
  saveQuestionTemplateToCloud,
  saveScheduleEventToCloud,
  saveStopwatchLogToCloud,
  saveTemplateToCloud,
  syncOtherStuffChangesToCloud,
} from '@/lib/firestore-sync';
import {
  addWaveQuestionNote,
  addWaveToMission,
  adjustTaskFocusForManualMinutesDelta,
  advanceNextAfterSubtaskCompleted,
  advanceNextAfterTaskCompleted,
  advanceWaveAnswered,
  appendTemplateSubtasks,
  applyQuestionMissionTemplate,
  archiveAndResetDay,
  buildOtherStuffFromScheduleEvent,
  buildRetainedTaskTimer,
  buildStudyTaskFromBacklogJob,
  buildSubtasksFromTemplate,
  clearSubtaskLoggedTime,
  completeSubtaskWithFocusSplit,
  computeAchievements,
  computeCurrentFocusSplitSec,
  computeDayFocusFromLogs,
  computeDaySummary,
  computeScheduleDurationMinutes,
  computeSharedStudySessionStats,
  computeStudyTaskTimings,
  computeSubtaskFocusBreakdown,
  computeTaskCompletionFromSubtasks,
  computeTrendAnalysis,
  continueStudyTaskFocus,
  createQuestionMissionFromDraft,
  cycleWaveQuestionNoteStatus,
  dismissNextStudyTask,
  dropAndJumpToToday,
  finishStudyTaskTimer,
  findActiveTimerTask,
  formatSavedStudyDuration,
  formatTime12h,
  getLocalDateKey,
  hasStopwatchLogFocusData,
  isMissionCompleted,
  isSharedElapsedActive,
  LESSON_SUBTASK_PRESET,
  LIMITS,
  MISTAKE_COACH_LIMITS,
  mergeRetainedTaskTimers,
  normalizeSubject,
  noteStudyTaskActivity,
  pauseStudyTaskFocus,
  pickStopwatchTask,
  QUESTION_MISSION_LIMITS,
  recordStudyTaskFocusSplit,
  removeWaveFromMission,
  removeWaveQuestionNote,
  reorderStudySubtask,
  reorderStudyTask,
  resetAllWatchTimers,
  resetStudyTaskTimer,
  resolveCurrentStopwatchSubtask,
  resolveDisplayedActualMinutes,
  resolveEquippedAvatar,
  resolveTaskDuration,
  resumeStudyTaskFocus,
  rolloverQuestionMissionsForNewDay,
  sanitizeFriendCount,
  sanitizeMinutes,
  sanitizeMistakeEntry,
  sanitizeMultilineTitle,
  sanitizeNextStudyFocus,
  sanitizeDayNote,
  sanitizeNote,
  sanitizeOtherStuffItem,
  sanitizeQuestionTemplate,
  sanitizeScheduleEvent,
  sanitizeSleepEntry,
  sanitizeSleepGoalMinutes,
  sanitizeStopwatchLogEntry,
  sanitizeStudyTemplate,
  sanitizeText,
  sealRetainedTaskTimers,
  SENIOR_3_SUBJECTS,
  setNextStudyTask,
  setScheduleDateOverride,
  sortBacklogJobs,
  sortQuestionMissions,
  splitSecondsToLoggedMinutes,
  startStudyTaskTimer,
  stopAndSaveStudyTaskTimer,
  stripStopwatchLogFocus,
  switchStudyTaskSubtaskFocus,
  syncFocusSecondsToLoggedMinutes,
  toggleMissionDone,
  toggleQuestionSlot,
  toggleWaveDone,
  toggleWaveWaiting,
  computeDailyMissionsStats,
  clearCompletedOneOffTodos,
  isOtherStuffDailyRoutine,
  isSectionDefaultDailyRoutine,
  mergeOtherStuffOrder,
  resetDailyRoutinesForDate,
  rolloverOtherStuffForNewDay,
  sanitizeDailyMissionHistory,
  sanitizeOtherStuffList,
  sanitizeOtherStuffOrder,
  selectNewTemplateSteps,
  setNextStudySubtask,
  addDismissedScheduleJobId,
  loadDismissedScheduleJobIds,
  materializeDueScheduledBacklogJobs,
  syncBacklogJobFromStudyTask,
  syncStudyTaskFromBacklogJob,
  updateStudyTaskFocusSplit,
  updateWaveTargetCount,
  WEEKDAY_NAMES,
  type BacklogJob,
  type BacklogPriority,
  type BacklogStep,
  type BacklogWorkKind,
  type SyncBacklogFromStudyTaskOptions,
  type ForecastedBatch,
  type DailyMissionHistoryEntry,
  type DailyState,
  type MissionRoutineTemplate,
  type MistakeCategoryId,
  type MistakeCoachSummary,
  type MistakeEntry,
  type NextDayMode,
  type NextStudyFocusState,
  type OtherStuffItem,
  type OtherStuffPriority,
  type PrayerKey,
  type QuestionMission,
  type QuestionMissionTemplate,
  type QuestionMissionTemplateItem,
  type QuestionMissionWaveDraft,
  type ResolvedScheduleOccurrence,
  type StarterQuestionTemplateSuggestion,
  type SleepEntry,
  type StopwatchLogAction,
  buildRuvoCodexSnapshot,
  type StopwatchLogEntry,
  type StudySubtask,
  type StudyTask,
  type WeeklyScheduleDateOverride,
  type WeeklyScheduleEvent,
} from '@/lib/daily-tracker';
import {
  addPendingClearedStopwatchLogIds,
  clearAllSyncedLocalCopies,
  clearLocalBacklogCopy,
  clearLocalMistakeCoachSummariesCopy,
  clearLocalMistakesCopy,
  clearLocalOtherStuffCopy,
  clearLocalQuestionMissionsCopy,
  clearLocalQuestionTemplatesCopy,
  clearLocalRecordsCopy,
  clearLocalScheduleCopy,
  clearLocalStateOnly,
  clearLocalStopwatchLogsCopy,
  clearLocalTemplatesCopy,
  clearPendingClearedStopwatchLogIds,
  removePendingClearedStopwatchLogIds,
  saveLocalBacklogJobs,
  saveLocalBacklogPreferences,
  saveLocalBacklogSubjectPreferences,
  saveLocalCoachChecklistState,
  saveLocalMissionHistory,
  saveLocalMissionTemplates,
  saveLocalMistakeCoachSummaries,
  saveLocalMistakes,
  saveLocalNextFocus,
  saveLocalOtherStuff,
  saveLocalOtherStuffOrder,
  saveLocalQuestionMissions,
  saveLocalQuestionTemplates,
  saveLocalRecords,
  saveLocalSchedule,
  saveLocalSleepGoalMinutes,
  saveLocalState,
  saveLocalStopwatchLogs,
  saveLocalStudyViewPreferences,
  saveLocalTemplates,
  saveSelectedAvatarId,
  type BacklogSubjectPreferences,
} from '@/lib/local-storage';
import {
  sanitizeCoachDailyChecklistState,
  toggleCoachChecklistItem,
} from '@/lib/mistake-coach';
import { moveSubjectInOrder } from '@/lib/study-view-prefs';
import {
  saveLocalCoachMemory,
  sanitizeCoachMemory,
  type CoachActionProposal,
  type CoachMemory,
} from '@/lib/coach-memory';
import {
  clearLocalCoachChatThreadsCopy,
  removeCoachChatThread,
  saveLocalCoachChatThreads,
  upsertCoachChatThread,
  type MistakeCoachChatThread,
} from '@/lib/coach-chat-history';
import { useCodexBridge } from '@/hooks/useCodexBridge';
import {
  FIRESTORE_RULES_CONSOLE_URL,
  useRuvoAuthAndSync,
} from '@/hooks/useRuvoAuthAndSync';
import { AchievementsPanel } from './AchievementsPanel';
import { DashboardQuestionsCard } from './DashboardQuestionsCard';
import {
  ConfirmLogTimeDialog,
  type PendingLogTimeConfirmation,
} from './ConfirmLogTimeDialog';
import {
  DeleteRunningTaskDialog,
  type PendingDeleteRunningTask,
} from './DeleteRunningTaskDialog';
import {
  SwitchStopwatchDialog,
  type PendingSwitchStopwatch,
  type SwitchStopwatchAction,
} from './SwitchStopwatchDialog';
import { DoctorDoomAmbientFX } from './DoctorDoomEffects';
import { IronManAmbientFX } from './IronManStopwatch';
import { ThorAmbientFX } from './ThorEffects';
import { ErrorBoundary } from './ErrorBoundary';
import { HabitsChecklist } from './HabitsChecklist';
import {
  EditSplitDialog,
  MarkSplitDialog,
  type PendingEditSplit,
  type PendingMarkSplit,
} from './MarkSplitDialog';
import { DashboardCoachChecklistCard } from './DashboardCoachChecklistCard';
import { NewDayDialog } from './NewDayDialog';
import { OtherStuffCard } from './OtherStuffCard';
import { PrayerChecklist } from './PrayerChecklist';
import { ProgressChart } from './ProgressChart';
import { OfflineIndicator } from './PWAControls';
import { CoachBackgroundJobBar } from './CoachBackgroundJobBar';
import { ScoreStrip } from './ScoreStrip';
import { SidebarNav, type ActiveTab } from './SidebarNav';
import { SleepTrackerCard } from './SleepTrackerCard';
import { StreakCalendarCard } from './StreakCalendarCard';
import { StudyChecklist } from './StudyChecklist';
import { TopHeader } from './TopHeader';
import { WeeklyCalendar } from './WeeklyCalendar';
import type { InsightsSectionId } from './WorkspaceTabViews';

function TabLoadingFallback({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-[#1E243B] bg-white/80 dark:bg-[#0D111E]/80 px-5 py-8 text-xs text-slate-500 dark:text-slate-400"
    >
      <Loader2 className="w-4 h-4 animate-spin text-violet-500 shrink-0" aria-hidden="true" />
      <span>Loading {label}...</span>
    </div>
  );
}

const BacklogWorkspace = dynamic(
  () => import('./BacklogWorkspace').then((m) => m.BacklogWorkspace),
  { ssr: false, loading: () => <TabLoadingFallback label="backlog" /> }
);
const DailyLogsView = dynamic(
  () => import('./DailyLogsView').then((m) => m.DailyLogsView),
  { ssr: false, loading: () => <TabLoadingFallback label="daily logs" /> }
);
const FocusStopwatchView = dynamic(
  () => import('./FocusStopwatchView').then((m) => m.FocusStopwatchView),
  { ssr: false, loading: () => <TabLoadingFallback label="focus stopwatch" /> }
);
const HistoryTable = dynamic(
  () => import('./HistoryTable').then((m) => m.HistoryTable),
  { ssr: false, loading: () => <TabLoadingFallback label="history" /> }
);
const MistakeCoachView = dynamic(
  () => import('./MistakeCoachView').then((m) => m.MistakeCoachView),
  { ssr: false, loading: () => <TabLoadingFallback label="Mistake Coach" /> }
);
const MistakesReview = dynamic(
  () => import('./MistakesReview').then((m) => m.MistakesReview),
  { ssr: false, loading: () => <TabLoadingFallback label="mistakes review" /> }
);
const QuestionMissionsView = dynamic(
  () => import('./QuestionMissionsView').then((m) => m.QuestionMissionsView),
  { ssr: false, loading: () => <TabLoadingFallback label="question missions" /> }
);
const WorkspaceProgressView = dynamic(
  () => import('./WorkspaceTabViews').then((m) => m.WorkspaceProgressView),
  { ssr: false, loading: () => <TabLoadingFallback label="insights" /> }
);
const WorkspaceSettingsView = dynamic(
  () => import('./WorkspaceTabViews').then((m) => m.WorkspaceSettingsView),
  { ssr: false, loading: () => <TabLoadingFallback label="settings" /> }
);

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
  const [requestedInsightsSection, setRequestedInsightsSection] =
    useState<InsightsSectionId>('overview');
  const [requestedInsightsSectionNonce, setRequestedInsightsSectionNonce] = useState(0);
  const [showSyncDetails, setShowSyncDetails] = useState(false);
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
  const commitSelectStopwatchTask = (taskId: string | null) => {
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
  const commitPreferredSubtaskPref = (taskId: string, subtaskId: string | null) => {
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
  const [pendingDeleteTask, setPendingDeleteTask] = useState<PendingDeleteRunningTask | null>(null);
  const [pendingSwitchStopwatch, setPendingSwitchStopwatch] =
    useState<PendingSwitchStopwatch | null>(null);
  const [pendingMarkSplit, setPendingMarkSplit] = useState<PendingMarkSplit | null>(null);
  const [pendingEditSplit, setPendingEditSplit] = useState<PendingEditSplit | null>(null);
  const [pendingLogTimeConfirm, setPendingLogTimeConfirm] =
    useState<PendingLogTimeConfirmation | null>(null);
  const [localFocusPausedAtMs, setLocalFocusPausedAtMs] = useState<number | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const knownUnlockedRef = useRef<Set<string> | null>(null);
  const autoLoadedBacklogKeysRef = useRef<Set<string>>(new Set());

  const {
    user,
    authLoading,
    stateExistsRef,
    cloudBlockedRef,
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
    questionMissions,
    setQuestionMissions,
    questionTemplates,
    setQuestionTemplates,
    mistakeCoachSummaries,
    setMistakeCoachSummaries,
    mistakeCoachThreads,
    setMistakeCoachThreads,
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
    otherStuffOrder,
    setOtherStuffOrder,
    studyViewPrefs,
    setStudyViewPrefs,
    coachChecklistState,
    setCoachChecklistState,
    coachMemory,
    setCoachMemory,
    sleepGoalMinutes,
    setSleepGoalMinutes,
    hydrated,
    syncError,
    setSyncError,
    clearLocalIfSynced,
    reportTargetSyncError,
    flushPendingNoteSave,
    persistState,
    syncUserPreferences,
    retryCloudSync,
    handleSignIn,
    handleSignOut,
  } = useRuvoAuthAndSync();

  const canCloudSync = Boolean(user?.emailVerified);
  const questionMissionsRef = useRef<QuestionMission[]>(questionMissions);
  useEffect(() => {
    questionMissionsRef.current = questionMissions;
  }, [questionMissions]);
  const questionTemplatesRef = useRef<QuestionMissionTemplate[]>(questionTemplates);
  useEffect(() => {
    questionTemplatesRef.current = questionTemplates;
  }, [questionTemplates]);
  const studyViewPrefsRef = useRef(studyViewPrefs);
  useEffect(() => {
    studyViewPrefsRef.current = studyViewPrefs;
  }, [studyViewPrefs]);
  const coachChecklistStateRef = useRef(coachChecklistState);
  useEffect(() => {
    coachChecklistStateRef.current = coachChecklistState;
  }, [coachChecklistState]);
  const mistakeCoachSummariesRef = useRef<MistakeCoachSummary[]>(mistakeCoachSummaries);
  useEffect(() => {
    mistakeCoachSummariesRef.current = mistakeCoachSummaries;
  }, [mistakeCoachSummaries]);
  const mistakeCoachThreadsRef = useRef<MistakeCoachChatThread[]>(mistakeCoachThreads);
  useEffect(() => {
    mistakeCoachThreadsRef.current = mistakeCoachThreads;
  }, [mistakeCoachThreads]);
  const otherStuffRef = useRef<OtherStuffItem[]>(otherStuff);
  useEffect(() => {
    otherStuffRef.current = otherStuff;
  }, [otherStuff]);
  const missionTemplatesRef = useRef<MissionRoutineTemplate[]>(missionTemplates);
  useEffect(() => {
    missionTemplatesRef.current = missionTemplates;
  }, [missionTemplates]);
  const missionHistoryRef = useRef<DailyMissionHistoryEntry[]>(missionHistory);
  useEffect(() => {
    missionHistoryRef.current = missionHistory;
  }, [missionHistory]);
  const otherStuffOrderRef = useRef<string[]>(otherStuffOrder);
  useEffect(() => {
    otherStuffOrderRef.current = otherStuffOrder;
  }, [otherStuffOrder]);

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
      splitName?: string;
      splitSec?: number;
      loggedMinutes?: number;
      splits?: number[];
      splitLabels?: string[];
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
          splitName: payload.splitName,
          focusedSec: payload.focusedSec,
          elapsedSec: payload.elapsedSec,
          splitSec: payload.splitSec,
          loggedMinutes: payload.loggedMinutes,
          splits: payload.splits,
          splitLabels:
            payload.splitLabels ?? (payload.splits ? payload.task.focusSplitLabels : undefined),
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
            clearLocalIfSynced('stopwatchLogs', clearLocalStopwatchLogsCopy);
          })
          .catch((err) => {
            reportTargetSyncError('stopwatchLogs', err);
          });
      }
    },
    [canCloudSync, clearLocalIfSynced, dailyState.dateKey, reportTargetSyncError, setStopwatchLogs, user]
  );

  const clearFocusFromTaskStopwatchLogs = useCallback(
    (taskId: string) => {
      const clearedIds: string[] = [];
      const clearedMetaById = new Map<string, boolean>();
      const nextList = stopwatchLogs.map((entry) => {
        if (entry.taskId === taskId && hasStopwatchLogFocusData(entry)) {
          clearedIds.push(entry.id);
          clearedMetaById.set(
            entry.id,
            Boolean(entry.splitName) || Boolean(entry.splitLabels && entry.splitLabels.length > 0)
          );
          return stripStopwatchLogFocus(entry);
        }
        return entry;
      });
      if (clearedIds.length === 0) return;

      setStopwatchLogs(nextList);
      saveLocalStopwatchLogs(nextList);
      addPendingClearedStopwatchLogIds(clearedIds);

      if (canCloudSync && user) {
        for (const id of clearedIds) {
          const clearSplitMeta = clearedMetaById.get(id) ?? false;
          void clearStopwatchLogFocusInCloud(
            user.uid,
            id,
            clearSplitMeta ? { clearSplitMeta: true } : undefined
          )
            .then((cleared) => {
              if (cleared) {
                removePendingClearedStopwatchLogIds([id]);
              }
            })
            .catch((err) => {
              reportTargetSyncError('stopwatchLogs', err);
            });
        }
      }
    },
    [canCloudSync, reportTargetSyncError, setStopwatchLogs, stopwatchLogs, user]
  );

  const handleDeleteStopwatchLog = async (logId: string) => {
    const nextList = stopwatchLogs.filter((entry) => entry.id !== logId);
    setStopwatchLogs(nextList);
    saveLocalStopwatchLogs(nextList);
    removePendingClearedStopwatchLogIds([logId]);

    if (canCloudSync && user) {
      try {
        await deleteStopwatchLogFromCloud(user.uid, logId);
        clearLocalIfSynced('stopwatchLogs', clearLocalStopwatchLogsCopy);
      } catch (err) {
        reportTargetSyncError('stopwatchLogs', err);
      }
    }
  };

  const handleClearStopwatchLogs = async () => {
    if (stopwatchLogs.length === 0) return;
    const ids = stopwatchLogs.map((entry) => entry.id);
    setStopwatchLogs([]);
    saveLocalStopwatchLogs([]);
    clearPendingClearedStopwatchLogIds();

    if (canCloudSync && user) {
      try {
        await clearAllStopwatchLogsFromCloud(user.uid, ids);
        clearLocalIfSynced('stopwatchLogs', clearLocalStopwatchLogsCopy);
      } catch (err) {
        reportTargetSyncError('stopwatchLogs', err);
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
    mistakeCoachSummaries,
    coachChecklistState,
    questionMissions,
    questionTemplates,
    backlogJobs,
    backlogPrefs,
    backlogSubjects,
    stopwatchLogs,
    missionTemplates,
    missionHistory,
    studyViewPrefs,
    nextFocus,
    selectedAvatarId,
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

  const sanitizedNextFocus = useMemo(
    () => sanitizeNextStudyFocus(nextFocus, dailyState.studyTasks, dailyState.dateKey),
    [nextFocus, dailyState.studyTasks, dailyState.dateKey]
  );
  const activeNextTaskId = sanitizedNextFocus.activeTaskId;
  const activeNextSubtaskId = sanitizedNextFocus.activeSubtaskId ?? null;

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

  const getSharedElapsedSession = (state: DailyState) => ({
    startedAt: state.sharedElapsedStartedAt,
    stoppedAt: state.sharedElapsedStoppedAt,
  });

  const buildStateWithSharedElapsed = (
    nextTasks: StudyTask[],
    now: number,
    mode: 'preserve' | 'ensure-running' | 'stop-all',
    retainedOverride?: DailyState['retainedTaskTimers']
  ): DailyState => {
    const retainedBefore = dailyState.retainedTaskTimers ?? [];
    const sessionBefore = getSharedElapsedSession(dailyState);
    const wasRunningBefore = isSharedElapsedActive(
      dailyState.studyTasks,
      retainedBefore,
      sessionBefore
    );
    const sharedBefore = computeSharedStudySessionStats(
      dailyState.studyTasks,
      now,
      retainedBefore,
      sessionBefore
    );
    const nextRetained =
      retainedOverride !== undefined
        ? retainedOverride
        : mode === 'stop-all' && retainedBefore.some((entry) => entry.timerFinishedAt === undefined)
          ? sealRetainedTaskTimers(retainedBefore, now)
          : dailyState.retainedTaskTimers;

    const nextState: DailyState = {
      ...dailyState,
      studyTasks: nextTasks,
    };
    if (nextRetained && nextRetained.length > 0) {
      nextState.retainedTaskTimers = nextRetained;
    } else {
      delete nextState.retainedTaskTimers;
    }

    if (mode === 'ensure-running') {
      nextState.sharedElapsedStartedAt =
        sharedBefore.elapsedStartedAt !== undefined
          ? Math.min(sharedBefore.elapsedStartedAt, now)
          : now;
      delete nextState.sharedElapsedStoppedAt;
    } else if (mode === 'stop-all') {
      if (sharedBefore.elapsedStartedAt !== undefined) {
        nextState.sharedElapsedStartedAt = sharedBefore.elapsedStartedAt;
        nextState.sharedElapsedStoppedAt = Math.max(sharedBefore.elapsedStartedAt, now);
      } else {
        delete nextState.sharedElapsedStartedAt;
        delete nextState.sharedElapsedStoppedAt;
      }
    } else if (wasRunningBefore) {
      nextState.sharedElapsedStartedAt = sharedBefore.elapsedStartedAt ?? now;
      delete nextState.sharedElapsedStoppedAt;
    } else if (sharedBefore.elapsedStartedAt !== undefined) {
      nextState.sharedElapsedStartedAt = sharedBefore.elapsedStartedAt;
      nextState.sharedElapsedStoppedAt =
        dailyState.sharedElapsedStoppedAt !== undefined
          ? Math.max(sharedBefore.elapsedStartedAt, dailyState.sharedElapsedStoppedAt)
          : sharedBefore.elapsedStartedAt + sharedBefore.sharedElapsedSec * 1000;
    } else {
      delete nextState.sharedElapsedStartedAt;
      delete nextState.sharedElapsedStoppedAt;
    }

    return nextState;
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
    const nextState = buildStateWithSharedElapsed(nextTasks, now, 'preserve');
    persistState(nextState);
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
        computeSharedStudySessionStats(
          nextTasks,
          now,
          nextState.retainedTaskTimers,
          getSharedElapsedSession(nextState)
        ).sharedElapsedSec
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
      const currentStopwatchTask = pickStopwatchTask(
        dailyState.studyTasks,
        selectedStopwatchTaskId,
        activeNextTaskId
      );
      if (currentStopwatchTask?.id === id) {
        commitSelectStopwatchTask(id);
        commitPreferredSubtaskPref(id, null);
      }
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

  const setFocusPausedAt = useCallback(
    (ts: number | null) => {
      setLocalFocusPausedAtMs(ts);
      if (typeof window === 'undefined') return;
      const key = `ruvo_focus_paused_at_v1:${dailyState.dateKey}`;
      try {
        if (ts === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, String(Math.round(ts)));
      } catch {
        // Ignore storage quota issues.
      }
    },
    [dailyState.dateKey]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const key = `ruvo_focus_paused_at_v1:${dailyState.dateKey}`;
    let nextVal: number | null = null;
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? Number(raw) : NaN;
      nextVal = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      nextVal = null;
    }
    const timerId = window.setTimeout(() => {
      setLocalFocusPausedAtMs(nextVal);
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [dailyState.dateKey]);

  const applyTaskTimingUpdate = (
    id: string,
    timing: { plannedMinutes?: number; actualMinutes?: number },
    syncExactFocus: boolean
  ) => {
    const now = getEventTimestampMs();
    const prevTask = dailyState.studyTasks.find((t) => t.id === id);
    if (!prevTask) return;
    const prevActual = sanitizeMinutes(prevTask.actualMinutes);
    const nextActual = sanitizeMinutes(timing.actualMinutes);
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
      if (syncExactFocus) {
        // Always pass null for parent-task edits so multi-subtask timers scale proportionally
        // to exact nextActual instead of overwriting only one subtask.
        const synced = syncFocusSecondsToLoggedMinutes(next, nextActual, now, null);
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
          computeSharedStudySessionStats(
            nextTasks,
            now,
            dailyState.retainedTaskTimers,
            getSharedElapsedSession(dailyState)
          ).sharedElapsedSec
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
        nextActual !== undefined
          ? `Focus time set to ${nextActual} min exactly.`
          : 'Logged focus time cleared.'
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

  const handleUpdateTaskTiming = (
    id: string,
    timing: { plannedMinutes?: number; actualMinutes?: number; targetOnly?: boolean }
  ) => {
    const prevTask = dailyState.studyTasks.find((t) => t.id === id);
    if (!prevTask) return;
    const prevActual = sanitizeMinutes(prevTask.actualMinutes);
    const nextActual = sanitizeMinutes(timing.actualMinutes);
    const now = getEventTimestampMs();
    const taskTiming = computeStudyTaskTimings(prevTask, now);
    const effectivePrevActual = resolveDisplayedActualMinutes(prevActual, taskTiming.focusedSec);
    if (!timing.targetOnly && nextActual !== effectivePrevActual) {
      const currentFocusSec =
        taskTiming.focusedSec > 0
          ? taskTiming.focusedSec
          : Math.round((prevActual ?? 0) * 60);
      const timedSubtaskCount = (prevTask.subtasks ?? []).filter(
        (s) => !s.cancelled && (s.focusAccumulatedSec ?? 0) > 0
      ).length;
      setPendingLogTimeConfirm({
        kind: 'task',
        taskId: id,
        targetTitle: prevTask.title,
        plannedMinutes: timing.plannedMinutes,
        currentLoggedMinutes: prevActual,
        currentFocusSec,
        nextActualMinutes: nextActual,
        hasTimer: prevTask.timerStartedAt !== undefined || taskTiming.focusedSec > 0,
        ...(timedSubtaskCount > 1 ? { timedSubtaskCount } : {}),
      });
      return;
    }
    applyTaskTimingUpdate(id, timing, false);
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

  const commitDeleteTask = (target: StudyTask, choice: 'keep' | 'delete', now: number) => {
    if (target.backlogJobId) {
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

    const hasTimer = target.timerStartedAt !== undefined;
    const keepFocus = choice === 'keep';
    const retainedBefore = dailyState.retainedTaskTimers ?? [];
    const sharedBefore = computeSharedStudySessionStats(
      dailyState.studyTasks,
      now,
      retainedBefore,
      getSharedElapsedSession(dailyState)
    );
    const targetSnap = computeStudyTaskTimings(target, now);
    const retainedEntry = buildRetainedTaskTimer(target, { keepFocus, nowMs: now });
    const nextRetained = retainedEntry
      ? mergeRetainedTaskTimers(retainedBefore, [retainedEntry])
      : retainedBefore;

    const taskTodayLogs = stopwatchLogs.filter(
      (entry) => entry.dateKey === dailyState.dateKey && entry.taskId === target.id
    );
    const hadSavedFocusHistory = stopwatchLogs.some(
      (entry) => entry.taskId === target.id && hasStopwatchLogFocusData(entry)
    );
    const maxLoggedElapsed = taskTodayLogs.reduce(
      (acc, entry) => Math.max(acc, entry.elapsedSec),
      0
    );

    if (!keepFocus) {
      clearFocusFromTaskStopwatchLogs(target.id);
      const sharedElapsedSec = sharedBefore.sharedElapsedSec;
      if (hasTimer && sharedElapsedSec > 0 && sharedElapsedSec > maxLoggedElapsed) {
        recordStopwatchLog({
          action: 'save-stop',
          task: target,
          recordedAtMs: now,
          focusedSec: 0,
          elapsedSec: sharedElapsedSec,
        });
      }
    } else if (hasTimer) {
      const sharedElapsedSec = Math.max(targetSnap.focusedSec, sharedBefore.sharedElapsedSec);
      const hasAnyTime =
        targetSnap.focusedSec > 0 ||
        sharedElapsedSec > 0 ||
        (target.focusSplits?.length ?? 0) > 0;
      const alreadyCapturedExact = taskTodayLogs.some(
        (entry) =>
          entry.focusedSec === targetSnap.focusedSec && entry.elapsedSec >= sharedElapsedSec
      );
      if (
        hasAnyTime &&
        !alreadyCapturedExact &&
        (target.timerFinishedAt === undefined || taskTodayLogs.length === 0)
      ) {
        const stopped =
          target.timerFinishedAt === undefined
            ? stopAndSaveStudyTaskTimer(target, now)
            : target;
        recordStopwatchLog({
          action: 'save-stop',
          task: stopped,
          recordedAtMs: now,
          focusedSec: targetSnap.focusedSec,
          elapsedSec: sharedElapsedSec,
          loggedMinutes: resolveTaskDuration(stopped).actualMinutes,
          splits: stopped.focusSplits,
        });
      }
    }

    const nextState = buildStateWithSharedElapsed(
      dailyState.studyTasks.filter((t) => t.id !== target.id),
      now,
      'preserve',
      nextRetained
    );
    persistState(nextState);

    if (selectedStopwatchTaskId === target.id) {
      commitSelectStopwatchTask(null);
    }
    if (hasTimer || hadSavedFocusHistory) {
      const elapsedStillRunning = isSharedElapsedActive(
        nextState.studyTasks,
        nextState.retainedTaskTimers,
        getSharedElapsedSession(nextState)
      );
      const elapsedSuffix = elapsedStillRunning
        ? ' Shared elapsed timer is still running until you press Save & Stop.'
        : '';
      showToast(
        keepFocus
          ? `Deleted task. Its elapsed and focus time were kept under its original title.${elapsedSuffix}`
          : `Deleted task and its focus time. Elapsed time was kept under its original title.${elapsedSuffix}`
      );
    }
  };

  const handleDeleteTask = (id: string) => {
    const target = dailyState.studyTasks.find((t) => t.id === id);
    if (!target) return;
    const now = getEventTimestampMs();
    const isRunning =
      target.timerStartedAt !== undefined &&
      target.timerFinishedAt === undefined &&
      target.focusResumedAt !== undefined;
    const isPaused =
      target.timerStartedAt !== undefined &&
      target.timerFinishedAt === undefined &&
      !isRunning;
    const effectiveTarget = isRunning ? pauseStudyTaskFocus(target, now) : target;
    const snap = computeStudyTaskTimings(effectiveTarget, now);
    const taskLogs = stopwatchLogs.filter((entry) => entry.taskId === id);
    const hasSavedFocusHistory = taskLogs.some((entry) => hasStopwatchLogFocusData(entry));
    const hasFocusTime =
      isRunning ||
      snap.focusedSec > 0 ||
      (target.focusSplits?.length ?? 0) > 0 ||
      hasSavedFocusHistory;

    if (hasFocusTime) {
      if (isRunning) {
        const nextTasks = dailyState.studyTasks.map((t) => (t.id === id ? effectiveTarget : t));
        persistState(buildStateWithSharedElapsed(nextTasks, now, 'preserve'));
      }
      const uniqueDateKeys = new Set(taskLogs.map((entry) => entry.dateKey));
      let savedFocusSec = 0;
      for (const dateKey of uniqueDateKeys) {
        savedFocusSec += computeDayFocusFromLogs(taskLogs, dateKey).focusedSec;
      }
      const elapsedWillKeepRunning = isSharedElapsedActive(
        dailyState.studyTasks,
        dailyState.retainedTaskTimers,
        getSharedElapsedSession(dailyState)
      );
      setPendingDeleteTask({
        taskId: effectiveTarget.id,
        taskTitle: effectiveTarget.title,
        subject: normalizeSubject(effectiveTarget.subject),
        timerState: isRunning ? 'running' : isPaused ? 'paused' : 'saved',
        focusedSec: snap.focusedSec,
        savedFocusSec,
        hasSavedFocusHistory,
        elapsedWillKeepRunning,
      });
      return;
    }
    commitDeleteTask(target, 'keep', now);
  };

  const handleConfirmDeleteRunningTask = (choice: 'keep' | 'delete') => {
    const pending = pendingDeleteTask;
    setPendingDeleteTask(null);
    if (!pending) return;
    const target = dailyState.studyTasks.find((t) => t.id === pending.taskId);
    if (!target) return;
    commitDeleteTask(target, choice, getEventTimestampMs());
  };

  const handleStartTaskTimer = (id: string) => {
    const now = Date.now();
    setFocusPausedAt(null);
    const preferredSubId = preferredSubtaskByTask[id] ?? null;
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id === id) return startStudyTaskTimer(t, now, preferredSubId);
      if (t.timerStartedAt !== undefined && t.timerFinishedAt === undefined && t.focusResumedAt !== undefined) {
        return pauseStudyTaskFocus(t, now);
      }
      return t;
    });
    persistState(buildStateWithSharedElapsed(nextTasks, now, 'ensure-running'));
    updateNextFocusState((prev) =>
      noteStudyTaskActivity(prev, id, nextTasks, dailyState.dateKey)
    );
  };

  const handlePauseTaskFocus = (id: string) => {
    const now = Date.now();
    setFocusPausedAt(now);
    const nextTasks = dailyState.studyTasks.map((t) =>
      t.id === id ? pauseStudyTaskFocus(t, now) : t
    );
    persistState(buildStateWithSharedElapsed(nextTasks, now, 'preserve'));
  };

  const handleResumeTaskFocus = (id: string) => {
    const now = Date.now();
    setFocusPausedAt(null);
    const preferredSubId = preferredSubtaskByTask[id] ?? null;
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id === id) {
        return t.timerFinishedAt !== undefined
          ? continueStudyTaskFocus(t, now, preferredSubId)
          : resumeStudyTaskFocus(t, now, preferredSubId);
      }
      if (t.timerStartedAt !== undefined && t.timerFinishedAt === undefined && t.focusResumedAt !== undefined) {
        return pauseStudyTaskFocus(t, now);
      }
      return t;
    });
    persistState(buildStateWithSharedElapsed(nextTasks, now, 'ensure-running'));
    updateNextFocusState((prev) =>
      noteStudyTaskActivity(prev, id, nextTasks, dailyState.dateKey)
    );
  };

  const handleContinueTaskFocus = (id: string) => {
    const now = Date.now();
    setFocusPausedAt(null);
    const preferredSubId = preferredSubtaskByTask[id] ?? null;
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id === id) return continueStudyTaskFocus(t, now, preferredSubId);
      if (t.timerStartedAt !== undefined && t.timerFinishedAt === undefined && t.focusResumedAt !== undefined) {
        return pauseStudyTaskFocus(t, now);
      }
      return t;
    });
    persistState(buildStateWithSharedElapsed(nextTasks, now, 'ensure-running'));
    updateNextFocusState((prev) =>
      noteStudyTaskActivity(prev, id, nextTasks, dailyState.dateKey)
    );
  };

  const handleSelectStopwatchTask = (
    taskId: string | null,
    options?: { openFocusTab?: boolean }
  ) => {
    if (!taskId) {
      commitSelectStopwatchTask(null);
      return;
    }
    const targetTask = dailyState.studyTasks.find((t) => t.id === taskId);
    const activeTask = findActiveTimerTask(dailyState.studyTasks);
    const isActiveRunning = Boolean(
      activeTask &&
        activeTask.timerStartedAt !== undefined &&
        activeTask.timerFinishedAt === undefined &&
        activeTask.focusResumedAt !== undefined
    );
    if (activeTask && isActiveRunning && activeTask.id !== taskId && targetTask) {
      const now = getEventTimestampMs();
      const subInfo = resolveCurrentStopwatchSubtask(
        activeTask,
        preferredSubtaskByTask[activeTask.id] ?? null
      );
      const activeSub =
        subInfo.subtask && !subInfo.subtask.completed && !subInfo.subtask.cancelled
          ? subInfo.subtask
          : null;
      const breakdown = computeSubtaskFocusBreakdown(
        activeTask,
        now,
        activeSub?.id ?? null
      );
      const activeSubFocus = activeSub
        ? breakdown.items.find((item) => item.id === activeSub.id)?.focusSec ??
          computeStudyTaskTimings(activeTask, now).focusedSec
        : computeStudyTaskTimings(activeTask, now).focusedSec;

      setPendingSwitchStopwatch({
        kind: 'task',
        fromTaskId: activeTask.id,
        fromTaskTitle: activeTask.title,
        fromSubject: normalizeSubject(activeTask.subject),
        fromSubtaskId: activeSub?.id ?? null,
        fromSubtaskTitle: activeSub?.title ?? null,
        fromSubtaskStepNumber: activeSub ? subInfo.stepNumber : null,
        fromFocusedSec: activeSubFocus,
        toTaskId: targetTask.id,
        toTaskTitle: targetTask.title,
        toSubject: normalizeSubject(targetTask.subject),
        toSubtaskId: null,
        toSubtaskTitle: null,
        toSubtaskStepNumber: null,
        openFocusTab: options?.openFocusTab,
      });
      return;
    }

    commitSelectStopwatchTask(taskId);
    updateNextFocusState((prev) =>
      setNextStudyTask(
        prev,
        taskId,
        dailyState.studyTasks,
        dailyState.dateKey,
        preferredSubtaskByTask[taskId] ?? undefined
      )
    );
    if (options?.openFocusTab) {
      setActiveTab('focus');
    }
  };

  const handleChangePreferredSubtask = (taskId: string, subtaskId: string | null) => {
    const target = dailyState.studyTasks.find((t) => t.id === taskId);
    const runningSubId =
      target &&
      target.timerStartedAt !== undefined &&
      target.timerFinishedAt === undefined &&
      target.focusResumedAt !== undefined
        ? (target.subtasks ?? []).find((s) => !s.cancelled && s.focusResumedAt !== undefined)
            ?.id ?? null
        : null;
    const activeSubInfo = target
      ? resolveCurrentStopwatchSubtask(
          target,
          runningSubId ?? preferredSubtaskByTask[taskId] ?? null
        )
      : { subtask: null, stepNumber: 0, totalActive: 0 };
    const prevSubtaskId =
      runningSubId ?? preferredSubtaskByTask[taskId] ?? activeSubInfo.subtask?.id ?? null;

    if (
      target &&
      subtaskId &&
      subtaskId !== prevSubtaskId &&
      target.timerStartedAt !== undefined &&
      target.timerFinishedAt === undefined &&
      target.focusResumedAt !== undefined
    ) {
      const fromSub = (target.subtasks ?? []).find(
        (s) => s.id === prevSubtaskId && !s.cancelled && !s.completed
      );
      const toSub = (target.subtasks ?? []).find((s) => s.id === subtaskId && !s.cancelled);
      if (fromSub && toSub) {
        const now = getEventTimestampMs();
        const activeList = (target.subtasks ?? []).filter((s) => !s.cancelled);
        const fromIdx = activeList.findIndex((s) => s.id === fromSub.id);
        const toIdx = activeList.findIndex((s) => s.id === toSub.id);
        const breakdown = computeSubtaskFocusBreakdown(target, now, fromSub.id);
        const fromFocusSec =
          breakdown.items.find((item) => item.id === fromSub.id)?.focusSec ??
          computeStudyTaskTimings(target, now).focusedSec;

        setPendingSwitchStopwatch({
          kind: 'subtask',
          fromTaskId: target.id,
          fromTaskTitle: target.title,
          fromSubject: normalizeSubject(target.subject),
          fromSubtaskId: fromSub.id,
          fromSubtaskTitle: fromSub.title,
          fromSubtaskStepNumber: fromIdx >= 0 ? fromIdx + 1 : 1,
          fromFocusedSec: fromFocusSec,
          toTaskId: target.id,
          toTaskTitle: target.title,
          toSubject: normalizeSubject(target.subject),
          toSubtaskId: toSub.id,
          toSubtaskTitle: toSub.title,
          toSubtaskStepNumber: toIdx >= 0 ? toIdx + 1 : 1,
        });
        return;
      }
    }

    commitPreferredSubtaskPref(taskId, subtaskId);
    updateNextFocusState((prev) =>
      setNextStudySubtask(prev, taskId, subtaskId, dailyState.studyTasks, dailyState.dateKey)
    );
    if (subtaskId && subtaskId !== prevSubtaskId) {
      if (target && target.timerStartedAt !== undefined && target.timerFinishedAt === undefined) {
        const now = getEventTimestampMs();
        const nextTasks = dailyState.studyTasks.map((t) =>
          t.id === taskId ? switchStudyTaskSubtaskFocus(t, subtaskId, now, prevSubtaskId) : t
        );
        persistState(buildStateWithSharedElapsed(nextTasks, now, 'preserve'));
      }
    }
  };

  const handleCancelSwitchStopwatch = () => {
    setPendingSwitchStopwatch(null);
  };

  const handleConfirmSwitchStopwatch = (action: SwitchStopwatchAction) => {
    const pending = pendingSwitchStopwatch;
    setPendingSwitchStopwatch(null);
    if (!pending) return;

    const now = getEventTimestampMs();

    if (pending.kind === 'subtask' && pending.toSubtaskId) {
      if (action === 'continue-and-switch') {
        commitPreferredSubtaskPref(pending.fromTaskId, pending.toSubtaskId);
        const nextTasks = dailyState.studyTasks.map((t) =>
          t.id === pending.fromTaskId
            ? switchStudyTaskSubtaskFocus(
                t,
                pending.toSubtaskId!,
                now,
                pending.fromSubtaskId
              )
            : t
        );
        persistState(buildStateWithSharedElapsed(nextTasks, now, 'preserve'));
        updateNextFocusState((prev) =>
          setNextStudySubtask(
            prev,
            pending.fromTaskId,
            pending.toSubtaskId!,
            nextTasks,
            dailyState.dateKey
          )
        );
        return;
      }

      if (action === 'pause-and-switch') {
        commitPreferredSubtaskPref(pending.fromTaskId, pending.toSubtaskId);
        const nextTasks = dailyState.studyTasks.map((t) => {
          if (t.id !== pending.fromTaskId) return t;
          const switched = switchStudyTaskSubtaskFocus(
            t,
            pending.toSubtaskId!,
            now,
            pending.fromSubtaskId
          );
          return pauseStudyTaskFocus(switched, now);
        });
        persistState(buildStateWithSharedElapsed(nextTasks, now, 'preserve'));
        updateNextFocusState((prev) =>
          setNextStudySubtask(
            prev,
            pending.fromTaskId,
            pending.toSubtaskId!,
            nextTasks,
            dailyState.dateKey
          )
        );
        showToast(
          `Paused "${(pending.fromSubtaskTitle ?? 'subtask').slice(0, 32)}" and switched to Step ${pending.toSubtaskStepNumber ?? ''}.`
        );
        return;
      }

      if (action === 'finish-and-switch' && pending.fromSubtaskId) {
        let subTitle = '';
        let loggedMin: number | undefined;
        let splitSec = 0;
        let completedWholeTask = false;
        let taskSubject = '';
        let updatedTask: StudyTask | null = null;
        let savedFocusedSec = 0;

        const nextTasks = dailyState.studyTasks.map((t) => {
          if (t.id !== pending.fromTaskId) return t;
          const res = completeSubtaskWithFocusSplit(t, pending.fromSubtaskId!, now);
          subTitle = res.task.subtasks?.find((s) => s.id === pending.fromSubtaskId)?.title ?? '';
          loggedMin = res.loggedMinutes;
          splitSec = res.splitSec;
          completedWholeTask = res.completedTask;
          taskSubject = normalizeSubject(res.task.subject);
          let nextTask = res.task;
          if (
            nextTask.timerStartedAt !== undefined &&
            nextTask.timerFinishedAt === undefined
          ) {
            nextTask = switchStudyTaskSubtaskFocus(
              nextTask,
              pending.toSubtaskId!,
              now,
              pending.fromSubtaskId
            );
            nextTask = pauseStudyTaskFocus(nextTask, now);
          }
          updatedTask = nextTask;
          savedFocusedSec = computeStudyTaskTimings(nextTask, now).focusedSec;
          return nextTask;
        });

        commitPreferredSubtaskPref(pending.fromTaskId, pending.toSubtaskId);
        const nextState = buildStateWithSharedElapsed(nextTasks, now, 'preserve');
        persistState(nextState);

        if (updatedTask) {
          const recorded = updatedTask as StudyTask;
          const sharedElapsedSec = Math.max(
            savedFocusedSec,
            computeSharedStudySessionStats(
              nextTasks,
              now,
              nextState.retainedTaskTimers,
              getSharedElapsedSession(nextState)
            ).sharedElapsedSec
          );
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
        updateNextFocusState((prev) =>
          completedWholeTask
            ? advanceNextAfterTaskCompleted(prev, pending.fromTaskId, nextTasks, dailyState.dateKey)
            : setNextStudySubtask(
                prev,
                pending.fromTaskId,
                pending.toSubtaskId!,
                nextTasks,
                dailyState.dateKey
              )
        );
        showToast(
          completedWholeTask
            ? `Finished "${subTitle.slice(0, 32)}" and completed the full task in ${taskSubject}!`
            : `Finished "${subTitle.slice(0, 32)}" and switched to Step ${pending.toSubtaskStepNumber ?? ''} (paused).`
        );
        return;
      }
    }

    if (pending.kind === 'task') {
      if (action === 'continue-and-switch') {
        commitSelectStopwatchTask(pending.toTaskId);
        updateNextFocusState((prev) =>
          setNextStudyTask(
            prev,
            pending.toTaskId,
            dailyState.studyTasks,
            dailyState.dateKey,
            preferredSubtaskByTask[pending.toTaskId] ?? undefined
          )
        );
        if (pending.openFocusTab) {
          setActiveTab('focus');
        }
        return;
      }

      if (action === 'pause-and-switch') {
        const nextTasks = dailyState.studyTasks.map((t) =>
          t.id === pending.fromTaskId ? pauseStudyTaskFocus(t, now) : t
        );
        persistState(buildStateWithSharedElapsed(nextTasks, now, 'preserve'));
        commitSelectStopwatchTask(pending.toTaskId);
        updateNextFocusState((prev) =>
          setNextStudyTask(
            prev,
            pending.toTaskId,
            nextTasks,
            dailyState.dateKey,
            preferredSubtaskByTask[pending.toTaskId] ?? undefined
          )
        );
        if (pending.openFocusTab) {
          setActiveTab('focus');
        }
        showToast(`Paused "${pending.fromTaskTitle.slice(0, 32)}" and switched stopwatch.`);
        return;
      }

      if (action === 'finish-and-switch' && pending.fromSubtaskId) {
        let subTitle = '';
        let loggedMin: number | undefined;
        let splitSec = 0;
        let completedWholeTask = false;
        let taskSubject = '';
        let updatedTask: StudyTask | null = null;
        let savedFocusedSec = 0;

        const nextTasks = dailyState.studyTasks.map((t) => {
          if (t.id !== pending.fromTaskId) return t;
          const res = completeSubtaskWithFocusSplit(t, pending.fromSubtaskId!, now);
          subTitle = res.task.subtasks?.find((s) => s.id === pending.fromSubtaskId)?.title ?? '';
          loggedMin = res.loggedMinutes;
          splitSec = res.splitSec;
          completedWholeTask = res.completedTask;
          taskSubject = normalizeSubject(res.task.subject);
          let nextTask = res.task;
          if (
            nextTask.timerStartedAt !== undefined &&
            nextTask.timerFinishedAt === undefined
          ) {
            nextTask = pauseStudyTaskFocus(nextTask, now);
          }
          updatedTask = nextTask;
          savedFocusedSec = computeStudyTaskTimings(nextTask, now).focusedSec;
          return nextTask;
        });

        commitPreferredSubtaskPref(pending.fromTaskId, null);
        const nextState = buildStateWithSharedElapsed(nextTasks, now, 'preserve');
        persistState(nextState);

        if (updatedTask) {
          const recorded = updatedTask as StudyTask;
          const sharedElapsedSec = Math.max(
            savedFocusedSec,
            computeSharedStudySessionStats(
              nextTasks,
              now,
              nextState.retainedTaskTimers,
              getSharedElapsedSession(nextState)
            ).sharedElapsedSec
          );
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
        updateNextFocusState((prev) =>
          setNextStudyTask(
            prev,
            pending.toTaskId,
            nextTasks,
            dailyState.dateKey,
            preferredSubtaskByTask[pending.toTaskId] ?? undefined
          )
        );
        commitSelectStopwatchTask(pending.toTaskId);
        if (pending.openFocusTab) {
          setActiveTab('focus');
        }
        showToast(
          completedWholeTask
            ? `Finished "${subTitle.slice(0, 32)}" and completed the task in ${taskSubject}!`
            : `Finished "${subTitle.slice(0, 32)}", paused "${pending.fromTaskTitle.slice(0, 26)}", and switched stopwatch.`
        );
      }
    }
  };

  const handleResetTaskTimer = (id: string, mode: 'watch' | 'time' | 'all' = 'time') => {
    if (mode === 'watch') {
      const now = getEventTimestampMs();
      const retainedBefore = dailyState.retainedTaskTimers ?? [];
      const sharedBefore = computeSharedStudySessionStats(
        dailyState.studyTasks,
        now,
        retainedBefore,
        getSharedElapsedSession(dailyState)
      );
      let maxSnapElapsed = 0;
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
          maxSnapElapsed = Math.max(maxSnapElapsed, elapsedForLog);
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
      if (sharedBefore.sharedElapsedSec > 0 && maxSnapElapsed < sharedBefore.sharedElapsedSec) {
        const alreadyCovered = stopwatchLogs.some(
          (entry) =>
            entry.dateKey === dailyState.dateKey &&
            entry.elapsedSec >= sharedBefore.sharedElapsedSec
        );
        if (!alreadyCovered) {
          if (retainedBefore.length > 0) {
            const anchor = retainedBefore.reduce((earliest, cur) =>
              cur.timerStartedAt < earliest.timerStartedAt ? cur : earliest
            );
            recordStopwatchLog({
              action: 'save-stop',
              task: {
                id: anchor.taskId,
                title: anchor.taskTitle,
                subject: anchor.subject,
                completed: false,
              },
              recordedAtMs: now,
              focusedSec: 0,
              elapsedSec: sharedBefore.sharedElapsedSec,
            });
          } else {
            const timedLive = dailyState.studyTasks.filter((t) => t.timerStartedAt !== undefined);
            const liveAnchor =
              timedLive.length > 0
                ? timedLive.reduce((earliest, cur) =>
                    (cur.timerStartedAt ?? Infinity) < (earliest.timerStartedAt ?? Infinity)
                      ? cur
                      : earliest
                  )
                : null;
            if (liveAnchor) {
              recordStopwatchLog({
                action: 'save-stop',
                task: liveAnchor,
                recordedAtMs: now,
                focusedSec: computeStudyTaskTimings(liveAnchor, now).focusedSec,
                elapsedSec: sharedBefore.sharedElapsedSec,
                loggedMinutes: resolveTaskDuration(liveAnchor).actualMinutes,
                splits: liveAnchor.focusSplits,
              });
            }
          }
        }
      }
      const nextTasks = resetAllWatchTimers(dailyState.studyTasks, now);
      const nextState: DailyState = {
        ...dailyState,
        studyTasks: nextTasks,
      };
      delete nextState.retainedTaskTimers;
      delete nextState.sharedElapsedStartedAt;
      delete nextState.sharedElapsedStoppedAt;
      setFocusPausedAt(null);
      persistState(nextState);
      showToast(
        'Watch reset to 00:00. All saved focus time, logs, and graph totals were kept safely.'
      );
      return;
    }

    const target = dailyState.studyTasks.find((t) => t.id === id);
    if (!target) return;
    const now = getEventTimestampMs();
    const resetAll = mode === 'all';
    const nextTasks = dailyState.studyTasks.map((t) =>
      t.id === id
        ? resetStudyTaskTimer(t, {
            clearLoggedTime: true,
            resetCompletion: resetAll,
          })
        : t
    );
    const anyPausedOrRunningLeft = nextTasks.some(
      (t) => t.timerStartedAt !== undefined && t.timerFinishedAt === undefined
    );
    if (!anyPausedOrRunningLeft) {
      setFocusPausedAt(null);
    }
    persistState(buildStateWithSharedElapsed(nextTasks, now, 'preserve'));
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
    const now = getEventTimestampMs();
    let savedFocusedSec = 0;
    let savedSubject = '';
    let savedTask: StudyTask | null = null;
    let savedSubtaskTitle = '';
    const extraStoppedTasks: Array<{ task: StudyTask; focusedSec: number }> = [];

    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id === id) {
        const stopped = stopAndSaveStudyTaskTimer(t, now, { activeSubtaskId });
        const snap = computeStudyTaskTimings(stopped, now);
        savedFocusedSec = snap.focusedSec;
        savedSubject = normalizeSubject(stopped.subject);
        savedTask = stopped;
        if (activeSubtaskId) {
          savedSubtaskTitle =
            stopped.subtasks?.find((s) => s.id === activeSubtaskId)?.title ?? '';
        }
        return stopped;
      }
      if (t.timerStartedAt !== undefined && t.timerFinishedAt === undefined) {
        const stopped = stopAndSaveStudyTaskTimer(t, now);
        const snap = computeStudyTaskTimings(stopped, now);
        extraStoppedTasks.push({ task: stopped, focusedSec: snap.focusedSec });
        return stopped;
      }
      return t;
    });

    setFocusPausedAt(null);
    const nextState = buildStateWithSharedElapsed(nextTasks, now, 'stop-all');
    persistState(nextState);
    const sharedElapsedSec = Math.max(
      savedFocusedSec,
      computeSharedStudySessionStats(
        nextTasks,
        now,
        nextState.retainedTaskTimers,
        getSharedElapsedSession(nextState)
      ).sharedElapsedSec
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
    for (const extra of extraStoppedTasks) {
      if (extra.focusedSec > 0 || (extra.task.focusSplits?.length ?? 0) > 0) {
        recordStopwatchLog({
          action: 'save-stop',
          task: extra.task,
          recordedAtMs: now,
          focusedSec: extra.focusedSec,
          elapsedSec: Math.max(extra.focusedSec, sharedElapsedSec),
          loggedMinutes: resolveTaskDuration(extra.task).actualMinutes,
          splits: extra.task.focusSplits,
        });
      }
    }
    if (savedSubject) {
      const extraSuffix =
        extraStoppedTasks.length > 0
          ? ` Also saved & stopped ${extraStoppedTasks.length} other active ${
              extraStoppedTasks.length === 1 ? 'task' : 'tasks'
            }.`
          : '';
      showToast(
        `Saved ${formatSavedStudyDuration(savedFocusedSec)} focused (${formatSavedStudyDuration(
          sharedElapsedSec
        )} elapsed) to ${savedSubject} without ending task.${extraSuffix}`
      );
    }
  };

  const commitClearSubtaskTime = (taskId: string, subtaskId: string) => {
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

  const handleClearSubtaskTime = (taskId: string, subtaskId: string) => {
    const targetTask = dailyState.studyTasks.find((t) => t.id === taskId);
    const targetSub = targetTask?.subtasks?.find((s) => s.id === subtaskId);
    if (!targetTask || !targetSub) return;

    const now = getEventTimestampMs();
    const subBreakItem = computeSubtaskFocusBreakdown(targetTask, now).items.find(
      (item) => item.id === subtaskId
    );
    const subFocusSec = subBreakItem?.focusSec ?? 0;
    const currentFocusSec =
      subFocusSec > 0
        ? subFocusSec
        : Math.round((sanitizeMinutes(targetSub.actualMinutes) ?? 0) * 60);

    setPendingLogTimeConfirm({
      kind: 'subtask',
      taskId,
      subtaskId,
      targetTitle: targetSub.title,
      currentLoggedMinutes: sanitizeMinutes(targetSub.actualMinutes),
      currentFocusSec,
      nextActualMinutes: undefined,
      hasTimer: targetTask.timerStartedAt !== undefined || subFocusSec > 0,
      actionMode: 'clear-subtask-time',
    });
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
    const anyRunningLeft = nextTasks.some(
      (t) =>
        t.timerStartedAt !== undefined &&
        t.timerFinishedAt === undefined &&
        t.focusResumedAt !== undefined
    );
    if (!anyRunningLeft) {
      setFocusPausedAt(null);
    }
    const nextState = buildStateWithSharedElapsed(nextTasks, now, 'preserve');
    persistState(nextState);
    const sharedElapsedSec = Math.max(
      savedFocusedSec,
      computeSharedStudySessionStats(
        nextTasks,
        now,
        nextState.retainedTaskTimers,
        getSharedElapsedSession(nextState)
      ).sharedElapsedSec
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
    const currentStopwatchTask = pickStopwatchTask(
      dailyState.studyTasks,
      selectedStopwatchTaskId,
      activeNextTaskId
    );
    if (currentStopwatchTask?.id === id) {
      commitSelectStopwatchTask(id);
      commitPreferredSubtaskPref(id, null);
    }
    updateNextFocusState((prev) =>
      advanceNextAfterTaskCompleted(prev, id, nextTasks, dailyState.dateKey)
    );
    if (savedSubject) {
      const elapsedSuffix = isSharedElapsedActive(
        nextState.studyTasks,
        nextState.retainedTaskTimers,
        getSharedElapsedSession(nextState)
      )
        ? ' Elapsed keeps running until Save & Stop.'
        : '';
      if (savedFocusedSec > 0 || sharedElapsedSec > 0) {
        showToast(
          `Saved ${formatSavedStudyDuration(savedFocusedSec)} focused (${formatSavedStudyDuration(
            sharedElapsedSec
          )} elapsed) to ${savedSubject}.${elapsedSuffix}`
        );
      } else {
        showToast(`Finished task in ${savedSubject}.${elapsedSuffix}`);
      }
    }
  };

  const handleStopRetainedElapsed = () => {
    const now = getEventTimestampMs();
    const retainedBefore = dailyState.retainedTaskTimers ?? [];
    if (
      !isSharedElapsedActive(
        dailyState.studyTasks,
        retainedBefore,
        getSharedElapsedSession(dailyState)
      )
    ) {
      return;
    }

    const stoppedLiveTasks: Array<{ task: StudyTask; focusedSec: number }> = [];
    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.timerStartedAt !== undefined && t.timerFinishedAt === undefined) {
        const stopped = stopAndSaveStudyTaskTimer(t, now);
        const snap = computeStudyTaskTimings(stopped, now);
        stoppedLiveTasks.push({ task: stopped, focusedSec: snap.focusedSec });
        return stopped;
      }
      return t;
    });

    const liveIds = new Set(nextTasks.map((t) => t.id));
    const detachedRetained = retainedBefore.filter((entry) => !liveIds.has(entry.taskId));
    const openRetained = detachedRetained.filter((entry) => entry.timerFinishedAt === undefined);
    const retainedPool = openRetained.length > 0 ? openRetained : detachedRetained;
    const retainedAnchor =
      retainedPool.length > 0
        ? retainedPool.reduce((earliest, cur) =>
            cur.timerStartedAt < earliest.timerStartedAt ? cur : earliest
          )
        : null;

    const nextRetained = sealRetainedTaskTimers(retainedBefore, now);
    const nextState = buildStateWithSharedElapsed(nextTasks, now, 'stop-all', nextRetained);
    persistState(nextState);

    const sharedElapsedSec = computeSharedStudySessionStats(
      nextTasks,
      now,
      nextState.retainedTaskTimers,
      getSharedElapsedSession(nextState)
    ).sharedElapsedSec;

    let maxLoggedElapsed = 0;
    for (const stopped of stoppedLiveTasks) {
      if (stopped.focusedSec > 0 || (stopped.task.focusSplits?.length ?? 0) > 0) {
        const elapsedForLog = Math.max(stopped.focusedSec, sharedElapsedSec);
        maxLoggedElapsed = Math.max(maxLoggedElapsed, elapsedForLog);
        recordStopwatchLog({
          action: 'save-stop',
          task: stopped.task,
          recordedAtMs: now,
          focusedSec: stopped.focusedSec,
          elapsedSec: elapsedForLog,
          loggedMinutes: resolveTaskDuration(stopped.task).actualMinutes,
          splits: stopped.task.focusSplits,
        });
      }
    }

    if (sharedElapsedSec > 0 && maxLoggedElapsed < sharedElapsedSec) {
      const alreadyCovered = stopwatchLogs.some(
        (entry) =>
          entry.dateKey === dailyState.dateKey && entry.elapsedSec >= sharedElapsedSec
      );
      if (!alreadyCovered) {
        if (retainedAnchor) {
          recordStopwatchLog({
            action: 'save-stop',
            task: {
              id: retainedAnchor.taskId,
              title: retainedAnchor.taskTitle,
              subject: retainedAnchor.subject,
              completed: false,
            },
            recordedAtMs: now,
            focusedSec: 0,
            elapsedSec: sharedElapsedSec,
          });
        } else {
          const timedLive = nextTasks.filter((t) => t.timerStartedAt !== undefined);
          const liveAnchor =
            timedLive.length > 0
              ? timedLive.reduce((earliest, cur) =>
                  (cur.timerStartedAt ?? Infinity) < (earliest.timerStartedAt ?? Infinity)
                    ? cur
                    : earliest
                )
              : null;
          if (liveAnchor) {
            const liveSnap = computeStudyTaskTimings(liveAnchor, now);
            recordStopwatchLog({
              action: 'save-stop',
              task: liveAnchor,
              recordedAtMs: now,
              focusedSec: liveSnap.focusedSec,
              elapsedSec: Math.max(liveSnap.focusedSec, sharedElapsedSec),
              loggedMinutes: resolveTaskDuration(liveAnchor).actualMinutes,
              splits: liveAnchor.focusSplits,
            });
          }
        }
      }
    }

    if (stoppedLiveTasks.length > 0) {
      showToast(
        `Saved & stopped shared elapsed timer (${formatSavedStudyDuration(
          sharedElapsedSec
        )}) and ${stoppedLiveTasks.length} active ${
          stoppedLiveTasks.length === 1 ? 'task' : 'tasks'
        }.`
      );
    } else if (retainedAnchor) {
      showToast(
        `Saved & stopped shared elapsed timer (${formatSavedStudyDuration(
          sharedElapsedSec
        )} elapsed) under "${retainedAnchor.taskTitle.slice(0, 36)}".`
      );
    } else {
      showToast(
        `Saved & stopped shared elapsed timer (${formatSavedStudyDuration(
          sharedElapsedSec
        )} elapsed).`
      );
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

    const nextState = buildStateWithSharedElapsed(nextTasks, now, 'preserve');
    persistState(nextState);

    const sharedElapsedSec = Math.max(
      savedFocusedSec,
      computeSharedStudySessionStats(
        nextTasks,
        now,
        nextState.retainedTaskTimers,
        getSharedElapsedSession(nextState)
      ).sharedElapsedSec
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
      const currentStopwatchTask = pickStopwatchTask(
        dailyState.studyTasks,
        selectedStopwatchTaskId,
        activeNextTaskId
      );
      if (currentStopwatchTask?.id === taskId) {
        commitSelectStopwatchTask(taskId);
      }
      commitPreferredSubtaskPref(taskId, null);
      updateNextFocusState((prev) =>
        advanceNextAfterTaskCompleted(prev, taskId, nextTasks, dailyState.dateKey)
      );
      showToast(
        `Finished "${subTitle.slice(0, 36)}" and completed the full task in ${taskSubject}!`
      );
    } else {
      const nextFocusState = advanceNextAfterSubtaskCompleted(
        nextFocusRef.current,
        taskId,
        subtaskId,
        nextTasks,
        dailyState.dateKey
      );
      updateNextFocusState(() => nextFocusState);
      if (
        preferredSubtaskByTask[taskId] === subtaskId ||
        nextFocusState.activeTaskId === taskId
      ) {
        // Clear explicit step selection so the main watch dial stays continuous on task Focused Time
        // instead of jumping back to 00:00 on the next unstarted subtask.
        commitPreferredSubtaskPref(taskId, null);
      }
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
      computeSharedStudySessionStats(
        nextTasks,
        now,
        dailyState.retainedTaskTimers,
        getSharedElapsedSession(dailyState)
      ).sharedElapsedSec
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

  const handleRequestMarkSplit = (taskId: string) => {
    const target = dailyState.studyTasks.find((t) => t.id === taskId);
    if (!target) return;
    const capturedAtMs = getEventTimestampMs();
    const snap = computeStudyTaskTimings(target, capturedAtMs);
    if (snap.status !== 'running' && snap.status !== 'paused') return;
    const splitSec = computeCurrentFocusSplitSec(target, capturedAtMs);
    if (splitSec <= 0) return;
    setPendingMarkSplit({
      taskId: target.id,
      taskTitle: target.title,
      subject: normalizeSubject(target.subject),
      capturedAtMs,
      capturedFocusedSec: snap.focusedSec,
      splitSec,
      loggedMinutes: splitSecondsToLoggedMinutes(splitSec) ?? 0.1,
      isRunning: snap.status === 'running',
      canAddSubtask: (target.subtasks?.length ?? 0) < LIMITS.MAX_SUBTASKS,
      nextSplitNumber: (target.focusSplits?.length ?? 0) + 1,
    });
  };

  const handleCancelMarkSplit = useCallback(() => {
    setPendingMarkSplit(null);
  }, []);

  const handleConfirmMarkSplit = (options: { splitName: string; addAsSubtask: boolean }) => {
    const pending = pendingMarkSplit;
    if (!pending) return;
    const cleanName = sanitizeText(options.splitName, LIMITS.MAX_TASK_TITLE_LEN);
    if (!cleanName) return;
    setPendingMarkSplit(null);

    const target = dailyState.studyTasks.find((t) => t.id === pending.taskId);
    if (!target) return;
    const saveNow = getEventTimestampMs();
    const currentSnap = computeStudyTaskTimings(target, saveNow);
    if (currentSnap.status !== 'running' && currentSnap.status !== 'paused') {
      showToast('Timer was already stopped or reset before the split was saved.');
      return;
    }

    let loggedMin: number | undefined;
    let splitSec = 0;
    let taskTitle = '';
    let updatedTask: StudyTask | null = null;
    let createdSubtask: StudySubtask | undefined;

    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== pending.taskId) return t;
      const activeSubInfo = resolveCurrentStopwatchSubtask(
        t,
        preferredSubtaskByTask[t.id] ?? null
      );
      const activeSubId =
        !options.addAsSubtask && activeSubInfo.subtask && !activeSubInfo.subtask.cancelled
          ? activeSubInfo.subtask.id
          : undefined;
      const res = recordStudyTaskFocusSplit(t, saveNow, {
        splitName: cleanName,
        addAsSubtask: options.addAsSubtask,
        subtaskId: activeSubId,
        maxFocusedSec: pending.capturedFocusedSec,
      });
      loggedMin = res.loggedMinutes;
      splitSec = res.splitSec;
      updatedTask = res.task;
      taskTitle = res.task.title;
      createdSubtask = res.createdSubtask;
      return res.task;
    });
    if (splitSec <= 0 || !updatedTask) return;

    const recorded = updatedTask as StudyTask;
    const snapAtSave = computeStudyTaskTimings(recorded, saveNow);
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    if (createdSubtask && recorded.backlogJobId) {
      syncBacklogFromStudyTask(recorded, { syncStructure: true, syncMetadata: true });
    }
    const sharedElapsedSec = Math.max(
      snapAtSave.focusedSec,
      computeSharedStudySessionStats(
        nextTasks,
        saveNow,
        dailyState.retainedTaskTimers,
        getSharedElapsedSession(dailyState)
      ).sharedElapsedSec
    );
    recordStopwatchLog({
      action: 'split',
      task: recorded,
      recordedAtMs: saveNow,
      focusedSec: snapAtSave.focusedSec,
      elapsedSec: sharedElapsedSec,
      subtaskTitle: createdSubtask ? createdSubtask.title : undefined,
      splitName: createdSubtask ? undefined : cleanName,
      splitSec,
      loggedMinutes: loggedMin,
      splits: recorded.focusSplits,
      splitLabels: recorded.focusSplitLabels,
    });
    updateNextFocusState((prev) =>
      noteStudyTaskActivity(prev, pending.taskId, nextTasks, dailyState.dateKey)
    );
    if (createdSubtask) {
      showToast(
        `Added subtask "${createdSubtask.title.slice(0, 36)}" with ${formatSavedStudyDuration(
          splitSec
        )} focused time.`
      );
    } else if (taskTitle) {
      showToast(
        `Saved split "${cleanName.slice(0, 36)}" (${formatSavedStudyDuration(
          splitSec
        )}) on "${taskTitle.slice(0, 30)}".`
      );
    }
  };

  const handleRequestEditSplit = (taskId: string, splitIndex: number) => {
    const target = dailyState.studyTasks.find((t) => t.id === taskId);
    if (!target) return;
    const splits = target.focusSplits ?? [];
    if (splitIndex < 0 || splitIndex >= splits.length) return;
    const splitSec = splits[splitIndex];
    const currentName = target.focusSplitLabels?.[splitIndex]?.trim() || '';
    const linkedId = target.focusSplitSubtaskIds?.[splitIndex]?.trim() || '';
    const linkedSub = linkedId
      ? (target.subtasks ?? []).find((s) => s.id === linkedId)
      : undefined;
    setPendingEditSplit({
      taskId: target.id,
      splitIndex,
      taskTitle: target.title,
      subject: normalizeSubject(target.subject),
      splitNumber: splitIndex + 1,
      splitSec,
      loggedMinutes: splitSecondsToLoggedMinutes(splitSec) ?? 0.1,
      currentName,
      isSubtask: Boolean(linkedSub),
      linkedSubtaskCompleted: linkedSub?.completed,
      canAddSubtask: (target.subtasks?.length ?? 0) < LIMITS.MAX_SUBTASKS,
      openedAtMs: getEventTimestampMs(),
    });
  };

  const handleCancelEditSplit = useCallback(() => {
    setPendingEditSplit(null);
  }, []);

  const handleConfirmEditSplit = (options: { splitName: string; addAsSubtask: boolean }) => {
    const pending = pendingEditSplit;
    if (!pending) return;
    const cleanName = sanitizeText(options.splitName, LIMITS.MAX_TASK_TITLE_LEN);
    if (!cleanName) return;
    setPendingEditSplit(null);

    const saveNow = getEventTimestampMs();
    let changed = false;
    let convertedToSubtask = false;
    let convertedToSplit = false;
    let createdSubtask: StudySubtask | undefined;
    let removedSubtask: StudySubtask | undefined;
    let updatedTask: StudyTask | null = null;

    const nextTasks = dailyState.studyTasks.map((t) => {
      if (t.id !== pending.taskId) return t;
      const res = updateStudyTaskFocusSplit(t, pending.splitIndex, {
        splitName: cleanName,
        asSubtask: options.addAsSubtask,
        nowMs: saveNow,
      });
      if (!res.changed) return t;
      changed = true;
      convertedToSubtask = Boolean(res.convertedToSubtask);
      convertedToSplit = Boolean(res.convertedToSplit);
      createdSubtask = res.createdSubtask;
      removedSubtask = res.removedSubtask;
      updatedTask = res.task;
      return res.task;
    });

    if (!changed || !updatedTask) return;

    const recorded = updatedTask as StudyTask;
    persistState({
      ...dailyState,
      studyTasks: nextTasks,
    });
    if (removedSubtask && preferredSubtaskByTask[pending.taskId] === removedSubtask.id) {
      handleChangePreferredSubtask(pending.taskId, null);
    }
    if (recorded.backlogJobId) {
      if (createdSubtask) {
        syncBacklogFromStudyTask(recorded, { syncStructure: true, syncMetadata: true });
      } else if (removedSubtask) {
        syncBacklogFromStudyTask(recorded, {
          syncStructure: true,
          ...(removedSubtask.backlogStepId
            ? { deletedBacklogStepId: removedSubtask.backlogStepId }
            : {}),
        });
      } else if (options.addAsSubtask) {
        syncBacklogFromStudyTask(recorded, { syncMetadata: true });
      }
    }
    if (convertedToSubtask) {
      showToast(`Converted split "${cleanName.slice(0, 36)}" into a subtask.`);
    } else if (convertedToSplit) {
      showToast(`Changed "${cleanName.slice(0, 36)}" back to a named split.`);
    } else {
      showToast(`Renamed split to "${cleanName.slice(0, 36)}".`);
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
      const nextSubtasks = (t.subtasks ?? []).map((s) =>
        s.id === subtaskId ? { ...s, title: clean } : s
      );
      const linkedIds = t.focusSplitSubtaskIds;
      if (!linkedIds?.includes(subtaskId) || !t.focusSplits?.length) {
        return {
          ...t,
          subtasks: nextSubtasks,
        };
      }
      const nextLabel = sanitizeText(clean, LIMITS.MAX_TASK_TITLE_LEN);
      const nextLabels = t.focusSplits.map((_, idx) =>
        linkedIds[idx] === subtaskId ? nextLabel : t.focusSplitLabels?.[idx] ?? ''
      );
      return {
        ...t,
        subtasks: nextSubtasks,
        ...(nextLabels.some(Boolean) ? { focusSplitLabels: nextLabels } : {}),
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

  const applySubtaskTimingUpdate = (
    taskId: string,
    subtaskId: string,
    timing: { plannedMinutes?: number; actualMinutes?: number },
    syncExactFocus: boolean
  ) => {
    const now = getEventTimestampMs();
    const prevSub = dailyState.studyTasks
      .find((t) => t.id === taskId)
      ?.subtasks?.find((s) => s.id === subtaskId);
    const prevActual = sanitizeMinutes(prevSub?.actualMinutes);
    const nextActual = sanitizeMinutes(timing.actualMinutes);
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
      if (syncExactFocus) {
        const synced = syncFocusSecondsToLoggedMinutes(
          nextTask,
          nextActual,
          now,
          subtaskId
        );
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
          computeSharedStudySessionStats(
            nextTasks,
            now,
            dailyState.retainedTaskTimers,
            getSharedElapsedSession(dailyState)
          ).sharedElapsedSec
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
        nextActual !== undefined
          ? `Focus time set to ${nextActual} min exactly.`
          : 'Logged focus time cleared.'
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

  const handleUpdateSubtaskTiming = (
    taskId: string,
    subtaskId: string,
    timing: { plannedMinutes?: number; actualMinutes?: number; targetOnly?: boolean }
  ) => {
    const parentTask = dailyState.studyTasks.find((t) => t.id === taskId);
    const prevSub = parentTask?.subtasks?.find((s) => s.id === subtaskId);
    if (!parentTask || !prevSub) return;
    const prevActual = sanitizeMinutes(prevSub.actualMinutes);
    const nextActual = sanitizeMinutes(timing.actualMinutes);
    const now = getEventTimestampMs();
    const subBreakItem = computeSubtaskFocusBreakdown(parentTask, now).items.find(
      (item) => item.id === subtaskId
    );
    const subFocusSec = subBreakItem?.focusSec ?? 0;
    const effectivePrevActual = resolveDisplayedActualMinutes(prevActual, subFocusSec);
    if (!timing.targetOnly && nextActual !== effectivePrevActual) {
      const currentFocusSec =
        subFocusSec > 0 ? subFocusSec : Math.round((prevActual ?? 0) * 60);
      setPendingLogTimeConfirm({
        kind: 'subtask',
        taskId,
        subtaskId,
        targetTitle: prevSub.title,
        plannedMinutes: timing.plannedMinutes,
        currentLoggedMinutes: prevActual,
        currentFocusSec,
        nextActualMinutes: nextActual,
        hasTimer: parentTask.timerStartedAt !== undefined || subFocusSec > 0,
      });
      return;
    }
    applySubtaskTimingUpdate(taskId, subtaskId, timing, false);
  };

  const commitConfirmedLogTime = () => {
    const pending = pendingLogTimeConfirm;
    setPendingLogTimeConfirm(null);
    if (!pending) return;
    if (pending.actionMode === 'clear-subtask-time' && pending.subtaskId) {
      commitClearSubtaskTime(pending.taskId, pending.subtaskId);
      return;
    }
    if (pending.kind === 'subtask' && pending.subtaskId) {
      applySubtaskTimingUpdate(
        pending.taskId,
        pending.subtaskId,
        {
          plannedMinutes: pending.plannedMinutes,
          actualMinutes: pending.nextActualMinutes,
        },
        true
      );
      return;
    }
    applyTaskTimingUpdate(
      pending.taskId,
      {
        plannedMinutes: pending.plannedMinutes,
        actualMinutes: pending.nextActualMinutes,
      },
      true
    );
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

  const openStopwatchForTask = (taskId?: string) => {
    if (taskId) {
      handleSelectStopwatchTask(taskId, { openFocusTab: true });
      return;
    }
    setActiveTab('focus');
  };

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
        clearLocalIfSynced('templates', clearLocalTemplatesCopy);
      } catch (err) {
        reportTargetSyncError('templates', err);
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
        clearLocalIfSynced('templates', clearLocalTemplatesCopy);
      } catch (err) {
        reportTargetSyncError('templates', err);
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
        clearLocalIfSynced('schedule', clearLocalScheduleCopy);
      } catch (err) {
        reportTargetSyncError('schedule', err);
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
        clearLocalIfSynced('schedule', clearLocalScheduleCopy);
      } catch (err) {
        reportTargetSyncError('schedule', err);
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
        clearLocalIfSynced('schedule', clearLocalScheduleCopy);
      } catch (err) {
        reportTargetSyncError('schedule', err);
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
        clearLocalIfSynced('mistakes', clearLocalMistakesCopy);
      } catch (err) {
        reportTargetSyncError('mistakes', err);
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
        clearLocalIfSynced('mistakes', clearLocalMistakesCopy);
      } catch (err) {
        reportTargetSyncError('mistakes', err);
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
        clearLocalIfSynced('mistakes', clearLocalMistakesCopy);
      } catch (err) {
        reportTargetSyncError('mistakes', err);
      }
    }
  };

  const handleAddOtherStuff = async (payload: {
    title: string;
    description?: string;
    priority: OtherStuffPriority;
    dateKey: string;
    subject?: string;
    isRoutine?: boolean;
  }) => {
    const now = getEventTimestampMs();
    const id = `oth_${now}_${getRandomIdSuffix()}`;
    const isRoutine =
      typeof payload.isRoutine === 'boolean'
        ? payload.isRoutine
        : isSectionDefaultDailyRoutine(payload.subject, missionTemplatesRef.current);
    const clean = sanitizeOtherStuffItem(
      {
        id,
        title: payload.title,
        description: payload.description,
        priority: payload.priority,
        dateKey: payload.dateKey,
        subject: payload.subject,
        isRoutine,
        completed: false,
        createdAtMs: now,
        updatedAtMs: now,
      },
      id,
      dailyState.dateKey
    );
    if (!clean) return;

    const nextList = [clean, ...otherStuff].slice(0, LIMITS.MAX_OTHER_STUFF);
    otherStuffRef.current = nextList;
    setOtherStuff(nextList);
    saveLocalOtherStuff(nextList);
    const mergedOrder = mergeOtherStuffOrder([...otherStuffOrderRef.current, clean.id], nextList);
    commitOtherStuffOrder(mergedOrder);
    recordMissionHistorySnapshot(nextList, clean.dateKey);

    if (canCloudSync && user) {
      try {
        await saveOtherStuffToCloud(user.uid, clean, false);
        clearLocalIfSynced('otherStuff', clearLocalOtherStuffCopy);
      } catch (err) {
        reportTargetSyncError('otherStuff', err);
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
    otherStuffRef.current = nextList;
    setOtherStuff(nextList);
    saveLocalOtherStuff(nextList);
    recordMissionHistorySnapshot(nextList, updated.dateKey);

    if (canCloudSync && user) {
      try {
        await saveOtherStuffToCloud(user.uid, updated, true);
        clearLocalIfSynced('otherStuff', clearLocalOtherStuffCopy);
      } catch (err) {
        reportTargetSyncError('otherStuff', err);
      }
    }
  };

  const handleUpdateOtherStuff = async (
    id: string,
    patch: {
      title: string;
      description?: string;
      priority: OtherStuffPriority;
      subject?: string;
      isRoutine?: boolean;
    }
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
        isRoutine: patch.isRoutine !== undefined ? patch.isRoutine : existing.isRoutine,
        updatedAtMs: Math.max(existing.createdAtMs, getEventTimestampMs()),
      },
      existing.id,
      dailyState.dateKey
    );
    if (!clean) return;
    const nextList = otherStuff.map((item) => (item.id === id ? clean : item));
    otherStuffRef.current = nextList;
    setOtherStuff(nextList);
    saveLocalOtherStuff(nextList);
    recordMissionHistorySnapshot(nextList, clean.dateKey);

    if (canCloudSync && user) {
      try {
        await saveOtherStuffToCloud(user.uid, clean, true);
        clearLocalIfSynced('otherStuff', clearLocalOtherStuffCopy);
      } catch (err) {
        reportTargetSyncError('otherStuff', err);
      }
    }
  };

  const handleDeleteOtherStuff = async (id: string) => {
    const target = otherStuff.find((item) => item.id === id);
    const nextList = otherStuff.filter((item) => item.id !== id);
    otherStuffRef.current = nextList;
    setOtherStuff(nextList);
    saveLocalOtherStuff(nextList);
    if (otherStuffOrderRef.current.includes(id)) {
      commitOtherStuffOrder(otherStuffOrderRef.current.filter((itemId) => itemId !== id));
    }
    recordMissionHistorySnapshot(nextList, target?.dateKey ?? dailyState.dateKey);

    if (canCloudSync && user) {
      try {
        await deleteOtherStuffFromCloud(user.uid, id);
        clearLocalIfSynced('otherStuff', clearLocalOtherStuffCopy);
      } catch (err) {
        reportTargetSyncError('otherStuff', err);
      }
    }
  };

  const persistBacklogJob = useCallback(
    async (job: BacklogJob, isNew: boolean) => {
      if (canCloudSync && user) {
        try {
          await saveBacklogJobToCloud(user.uid, job, !isNew);
          clearLocalIfSynced('backlog', clearLocalBacklogCopy);
        } catch (err) {
          reportTargetSyncError('backlog', err);
        }
      }
    },
    [canCloudSync, clearLocalIfSynced, reportTargetSyncError, user]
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
        .then(() => clearLocalIfSynced('backlog', clearLocalBacklogCopy))
        .catch((err) => reportTargetSyncError('backlog', err));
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
    targetDateKey: string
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
          addedTasks.push(buildStudyTaskFromBacklogJob(job));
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

  const commitMissionHistoryEntry = useCallback(
    (entry: DailyMissionHistoryEntry) => {
      const next = sanitizeDailyMissionHistory([
        ...missionHistoryRef.current.filter((e) => e.dateKey !== entry.dateKey),
        entry,
      ]);
      missionHistoryRef.current = next;
      setMissionHistory(next);
      saveLocalMissionHistory(next);
      syncUserPreferences({ missionHistory: next });
    },
    [setMissionHistory, syncUserPreferences]
  );

  const commitOtherStuffOrder = useCallback(
    (nextOrder: ReadonlyArray<string>) => {
      const clean = sanitizeOtherStuffOrder(nextOrder);
      otherStuffOrderRef.current = clean;
      setOtherStuffOrder(clean);
      saveLocalOtherStuffOrder(clean);
      syncUserPreferences({ otherStuffOrder: clean });
    },
    [setOtherStuffOrder, syncUserPreferences]
  );

  const recordMissionHistorySnapshot = (nextItems: OtherStuffItem[], dateKey: string) => {
    const stats = computeDailyMissionsStats(nextItems, dateKey, missionTemplatesRef.current);
    commitMissionHistoryEntry({
      dateKey,
      done: stats.done,
      total: stats.total,
      pct: stats.pct,
    });
  };

  const runOtherStuffRollover = useCallback(
    async (
      previousDateKey: string,
      nextDateKey: string,
      clearDoneTodos = true
    ): Promise<{ resetCount: number; clearedCount: number }> => {
      const result = rolloverOtherStuffForNewDay(
        otherStuffRef.current,
        previousDateKey,
        nextDateKey,
        {
          routineTemplates: missionTemplatesRef.current,
          nowMs: getEventTimestampMs(),
          clearCompletedTodos: clearDoneTodos,
        }
      );

      if (result.historyEntryToRecord) {
        commitMissionHistoryEntry(result.historyEntryToRecord);
      }

      if (!result.changed) {
        return { resetCount: 0, clearedCount: 0 };
      }

      otherStuffRef.current = result.nextItems;
      setOtherStuff(result.nextItems);
      saveLocalOtherStuff(result.nextItems);

      if (canCloudSync && user) {
        try {
          await syncOtherStuffChangesToCloud(
            user.uid,
            result.resetRoutineItems,
            result.clearedCompletedTodos.map((i) => i.id)
          );
          clearLocalIfSynced('otherStuff', clearLocalOtherStuffCopy);
        } catch (err) {
          reportTargetSyncError('otherStuff', err);
        }
      }

      return {
        resetCount: result.resetRoutineItems.length,
        clearedCount: result.clearedCompletedTodos.length,
      };
    },
    [canCloudSync, clearLocalIfSynced, commitMissionHistoryEntry, reportTargetSyncError, setOtherStuff, user]
  );

  const handleResetOtherStuffRoutines = async (
    targetDateKey?: string,
    sectionName?: string
  ) => {
    const resolvedDateKey =
      targetDateKey && LIMITS.DATE_KEY_REGEX.test(targetDateKey)
        ? targetDateKey
        : dailyState.dateKey;

    // Record existing progress for routine dates being reset before unchecking them.
    const currentItems = otherStuffRef.current;
    const dateKeysToArchive = new Set<string>();
    for (const item of currentItems) {
      if (!isOtherStuffDailyRoutine(item, missionTemplatesRef.current)) continue;
      if (sectionName && ((item.subject ?? '').trim() || 'General To-Do') !== sectionName) {
        continue;
      }
      if (item.completed) dateKeysToArchive.add(item.dateKey);
    }
    for (const dk of dateKeysToArchive) {
      recordMissionHistorySnapshot(currentItems, dk);
    }

    const { nextItems, updatedItems } = resetDailyRoutinesForDate(currentItems, resolvedDateKey, {
      sectionName,
      routineTemplates: missionTemplatesRef.current,
      nowMs: getEventTimestampMs(),
    });

    if (updatedItems.length === 0) {
      showToast(
        sectionName
          ? `"${sectionName}" steps are already reset.`
          : 'Daily routines are already reset for today.'
      );
      return;
    }

    otherStuffRef.current = nextItems;
    setOtherStuff(nextItems);
    saveLocalOtherStuff(nextItems);

    if (canCloudSync && user) {
      try {
        await syncOtherStuffChangesToCloud(user.uid, updatedItems, []);
        clearLocalIfSynced('otherStuff', clearLocalOtherStuffCopy);
      } catch (err) {
        reportTargetSyncError('otherStuff', err);
      }
    }

    showToast(
      sectionName
        ? `Reset ${updatedItems.length} ${updatedItems.length === 1 ? 'step' : 'steps'} in "${sectionName}".`
        : `Reset ${updatedItems.length} daily ${updatedItems.length === 1 ? 'routine' : 'routines'} for today.`
    );
  };

  const handleClearCompletedOtherStuffTodos = async () => {
    const { nextItems, deletedItems } = clearCompletedOneOffTodos(
      otherStuffRef.current,
      missionTemplatesRef.current
    );
    if (deletedItems.length === 0) return;

    otherStuffRef.current = nextItems;
    setOtherStuff(nextItems);
    saveLocalOtherStuff(nextItems);
    recordMissionHistorySnapshot(nextItems, dailyState.dateKey);

    if (canCloudSync && user) {
      try {
        await syncOtherStuffChangesToCloud(
          user.uid,
          [],
          deletedItems.map((i) => i.id)
        );
        clearLocalIfSynced('otherStuff', clearLocalOtherStuffCopy);
      } catch (err) {
        reportTargetSyncError('otherStuff', err);
      }
    }

    showToast(
      `Cleared ${deletedItems.length} completed ${deletedItems.length === 1 ? 'to-do' : 'to-dos'}.`
    );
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
    missionTemplatesRef.current = next;
    setMissionTemplates(next);
    saveLocalMissionTemplates(next);
    syncUserPreferences({ missionTemplates: next });
    showToast(`Saved routine "${created.name}".`);
  };

  const handleApplyMissionRoutine = async (template: MissionRoutineTemplate) => {
    const stepsToAdd = selectNewTemplateSteps(otherStuff, template, dailyState.dateKey);
    if (stepsToAdd.length === 0) {
      showToast(`"${template.name}" steps are already in today’s list.`);
      return;
    }
    const baseNow = getEventTimestampMs();
    const addedItems: OtherStuffItem[] = stepsToAdd.map((step, idx) => {
      const ts = baseNow + idx;
      return {
        id: `oth_${ts.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: step.title,
        description: step.description,
        subject: template.name.trim().slice(0, 48),
        isRoutine: true,
        completed: false,
        priority: step.priority,
        dateKey: dailyState.dateKey,
        createdAtMs: ts,
        updatedAtMs: ts,
      };
    });
    const clean = sanitizeOtherStuffList([...otherStuff, ...addedItems], dailyState.dateKey);
    otherStuffRef.current = clean;
    setOtherStuff(clean);
    saveLocalOtherStuff(clean);
    const mergedOrder = mergeOtherStuffOrder(
      [...otherStuffOrderRef.current, ...addedItems.map((i) => i.id)],
      clean
    );
    commitOtherStuffOrder(mergedOrder);
    recordMissionHistorySnapshot(clean, dailyState.dateKey);

    if (canCloudSync && user) {
      try {
        await Promise.all(addedItems.map((item) => saveOtherStuffToCloud(user.uid, item, false)));
        clearLocalIfSynced('otherStuff', clearLocalOtherStuffCopy);
      } catch (err) {
        reportTargetSyncError('otherStuff', err);
      }
    }

    showToast(
      `Added ${addedItems.length} daily routine ${addedItems.length === 1 ? 'step' : 'steps'} from "${template.name}".`
    );
  };

  const handleDeleteMissionRoutine = (templateId: string) => {
    const next = missionTemplates.filter((t) => t.id !== templateId);
    missionTemplatesRef.current = next;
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
        clearLocalIfSynced('otherStuff', clearLocalOtherStuffCopy);
      } catch (err) {
        reportTargetSyncError('otherStuff', err);
      }
    }

    showToast(
      `Sent "${clean.title}" to Daily Routines & To-Dos (${clean.priority} priority kept).`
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

    const nextState = buildStateWithSharedElapsed(nextTasks, now, 'preserve');
    persistState(nextState);
    const updatedSubTask = nextTasks.find((t) => t.id === taskId);
    if (updatedSubTask?.backlogJobId) {
      syncBacklogFromStudyTask(updatedSubTask);
    }

    if (taskForLog && snapForLog) {
      const recorded = taskForLog as StudyTask;
      const snap = snapForLog as { focusedSec: number; elapsedSec: number };
      const sharedElapsedSec = Math.max(
        snap.focusedSec,
        computeSharedStudySessionStats(
          nextTasks,
          now,
          nextState.retainedTaskTimers,
          getSharedElapsedSession(nextState)
        ).sharedElapsedSec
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
        const currentStopwatchTask = pickStopwatchTask(
          dailyState.studyTasks,
          selectedStopwatchTaskId,
          activeNextTaskId
        );
        if (currentStopwatchTask?.id === taskId) {
          commitSelectStopwatchTask(taskId);
        }
        commitPreferredSubtaskPref(taskId, null);
        updateNextFocusState((prev) =>
          advanceNextAfterTaskCompleted(prev, taskId, nextTasks, dailyState.dateKey)
        );
      } else if (checkingSubtask && !updatedTask.completed) {
        const nextFocusState = advanceNextAfterSubtaskCompleted(
          nextFocusRef.current,
          taskId,
          subtaskId,
          nextTasks,
          dailyState.dateKey
        );
        updateNextFocusState(() => nextFocusState);
        if (preferredSubtaskByTask[taskId] === subtaskId) {
          // Keep main watch dial on continuous task Focused Time instead of jumping to 00:00.
          commitPreferredSubtaskPref(taskId, null);
        }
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
      const nextTask: StudyTask = {
        ...t,
        completed: computeTaskCompletionFromSubtasks(nextSubtasks, t.completed),
        subtasks: nextSubtasks,
      };
      if (t.focusSplitSubtaskIds?.includes(subtaskId)) {
        const nextLinkedIds = t.focusSplitSubtaskIds.map((id) =>
          id === subtaskId ? '' : id
        );
        if (nextLinkedIds.some(Boolean)) {
          nextTask.focusSplitSubtaskIds = nextLinkedIds;
        } else {
          delete nextTask.focusSplitSubtaskIds;
        }
      }
      return nextTask;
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
        dayNote: sanitizeDayNote(note),
      },
      true
    );
  };

  const handleChangeSleep = (next: SleepEntry | undefined) => {
    const cleanSleep = sanitizeSleepEntry(next);
    const nextState: DailyState = { ...dailyState };
    if (cleanSleep) {
      nextState.sleep = cleanSleep;
    } else {
      delete nextState.sleep;
    }
    persistState(nextState, true);
  };

  const handleChangeSleepGoalMinutes = useCallback(
    (minutes: number) => {
      const safeGoal = sanitizeSleepGoalMinutes(minutes);
      setSleepGoalMinutes(safeGoal);
      saveLocalSleepGoalMinutes(safeGoal);
      syncUserPreferences({ sleepGoalMinutes: safeGoal });
    },
    [setSleepGoalMinutes, syncUserPreferences]
  );

  const handleOpenSleepInsights = useCallback(() => {
    setRequestedInsightsSection('sleep');
    setRequestedInsightsSectionNonce((n) => n + 1);
    setActiveTab('progress');
  }, []);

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

  const commitQuestionMissions = (nextList: QuestionMission[]) => {
    const sorted = sortQuestionMissions(nextList);
    questionMissionsRef.current = sorted;
    setQuestionMissions(sorted);
    saveLocalQuestionMissions(sorted);
  };

  const runQuestionMissionsRollover = async (nextDateKey: string): Promise<number> => {
    const { nextMissions, carriedOver, removed } = rolloverQuestionMissionsForNewDay(
      questionMissionsRef.current,
      nextDateKey,
      getEventTimestampMs()
    );
    if (removed.length > 0) {
      commitQuestionMissions(nextMissions);
      if (canCloudSync && user) {
        try {
          await Promise.all(removed.map((m) => deleteQuestionMissionFromCloud(user.uid, m.id)));
          clearLocalIfSynced('questionMissions', clearLocalQuestionMissionsCopy);
        } catch (err) {
          reportTargetSyncError('questionMissions', err);
        }
      }
    }
    return carriedOver.length;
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

    let cloudArchived = true;
    if (canCloudSync && user) {
      try {
        await archiveDayAtomic(
          user.uid,
          archivedRecord,
          nextDayState,
          stateExistsRef.current
        );
        stateExistsRef.current = true;
        cloudBlockedRef.current = false;
        clearLocalIfSynced('state/current', clearLocalStateOnly);
        clearLocalIfSynced('records', clearLocalRecordsCopy);
      } catch (err) {
        cloudArchived = false;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('Missing or insufficient permissions') ||
          msg.includes('PERMISSION_DENIED')
        ) {
          cloudBlockedRef.current = true;
        }
        reportTargetSyncError('records', err);
        reportTargetSyncError('state/current', err);
      }
    }

    const [carriedQuestions, otherStuffRollover] = await Promise.all([
      runQuestionMissionsRollover(nextDayState.dateKey),
      runOtherStuffRollover(dailyState.dateKey, nextDayState.dateKey),
    ]);
    const carriedSuffix =
      carriedQuestions > 0
        ? ` ${carriedQuestions} unfinished question ${carriedQuestions === 1 ? 'mission' : 'missions'} stayed on your list.`
        : '';
    const routineSuffix =
      otherStuffRollover.resetCount > 0
        ? ` Reset ${otherStuffRollover.resetCount} daily ${otherStuffRollover.resetCount === 1 ? 'routine' : 'routines'}.`
        : '';

    setNewDayOpen(false);
    showToast(
      cloudArchived
        ? `Saved "${archivedRecord.dayLabel}" (${archivedRecord.overallScore}%). Now on ${nextDayState.dayLabel}.${carriedSuffix}${routineSuffix}`
        : `Saved "${archivedRecord.dayLabel}" locally (cloud sync blocked). Now on ${nextDayState.dayLabel}.${carriedSuffix}${routineSuffix}`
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
        cloudBlockedRef.current = false;
        clearLocalIfSynced('state/current', clearLocalStateOnly);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('Missing or insufficient permissions') ||
          msg.includes('PERMISSION_DENIED')
        ) {
          cloudBlockedRef.current = true;
        }
        reportTargetSyncError('state/current', err);
      }
    }

    await Promise.all([
      runQuestionMissionsRollover(nextDayState.dateKey),
      runOtherStuffRollover(dailyState.dateKey, nextDayState.dateKey),
    ]);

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
        clearLocalIfSynced('records', clearLocalRecordsCopy);
      } catch (err) {
        reportTargetSyncError('records', err);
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

  const availableQuestionSubjects = useMemo(() => {
    const hidden = new Set(backlogSubjects.hiddenSubjects.map((s) => s.toLowerCase()));
    const list: string[] = [];
    const seen = new Set<string>();
    const push = (raw: string | undefined) => {
      const clean = normalizeSubject(raw);
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push(clean);
    };
    for (const s of SENIOR_3_SUBJECTS) {
      if (!hidden.has(s.toLowerCase())) push(s);
    }
    for (const s of backlogSubjects.customSubjects) push(s);
    for (const t of dailyState.studyTasks) {
      if (t.subject) push(t.subject);
    }
    for (const m of questionMissions) {
      for (const w of m.waves) push(w.subject);
    }
    return list.length > 0 ? list : [...SENIOR_3_SUBJECTS];
  }, [
    backlogSubjects.hiddenSubjects,
    backlogSubjects.customSubjects,
    dailyState.studyTasks,
    questionMissions,
  ]);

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

  const syncQuestionMissionDoc = (mission: QuestionMission, isNew: boolean) => {
    if (!canCloudSync || !user) return;
    void saveQuestionMissionToCloud(user.uid, mission, !isNew)
      .then(() => {
        clearLocalIfSynced('questionMissions', clearLocalQuestionMissionsCopy);
      })
      .catch((err) => {
        reportTargetSyncError('questionMissions', err);
      });
  };

  const notifyQuestionMissionCompleted = (
    wasDone: boolean,
    nowDone: boolean,
    title: string
  ) => {
    if (!wasDone && nowDone) {
      showToast(`Checked off "${title}".`);
    }
  };

  const handleCreateQuestionMission = (payload: {
    title: string;
    waves: QuestionMissionWaveDraft[];
  }) => {
    const current = questionMissionsRef.current;
    if (current.length >= QUESTION_MISSION_LIMITS.MAX_MISSIONS) {
      showToast(`Maximum of ${QUESTION_MISSION_LIMITS.MAX_MISSIONS} question missions reached.`);
      return;
    }
    const now = getEventTimestampMs();
    const id = `qm_${now}_${getRandomIdSuffix()}`;
    const created = createQuestionMissionFromDraft({
      id,
      title: payload.title,
      dateKey: dailyState.dateKey,
      waves: payload.waves,
      nowMs: now,
    });
    if (!created) return;
    commitQuestionMissions([...current, created]);
    syncQuestionMissionDoc(created, true);
    showToast(`Added "${created.title}".`);
  };

  const handleDeleteQuestionMission = (missionId: string) => {
    const nextList = questionMissionsRef.current.filter((m) => m.id !== missionId);
    commitQuestionMissions(nextList);
    if (canCloudSync && user) {
      void deleteQuestionMissionFromCloud(user.uid, missionId)
        .then(() => clearLocalIfSynced('questionMissions', clearLocalQuestionMissionsCopy))
        .catch((err) => reportTargetSyncError('questionMissions', err));
    }
  };

  const handleClearCompletedQuestionMissions = () => {
    const current = questionMissionsRef.current;
    const completed = current.filter((m) => isMissionCompleted(m));
    if (completed.length === 0) return;
    const remaining = current.filter((m) => !isMissionCompleted(m));
    commitQuestionMissions(remaining);
    if (canCloudSync && user) {
      void Promise.all(completed.map((m) => deleteQuestionMissionFromCloud(user.uid, m.id)))
        .then(() => clearLocalIfSynced('questionMissions', clearLocalQuestionMissionsCopy))
        .catch((err) => reportTargetSyncError('questionMissions', err));
    }
    showToast(`Cleared ${completed.length} completed ${completed.length === 1 ? 'mission' : 'missions'}.`);
  };

  const handleToggleQuestionMissionDone = (missionId: string) => {
    const current = questionMissionsRef.current;
    const target = current.find((m) => m.id === missionId);
    if (!target) return;
    const wasDone = isMissionCompleted(target);
    const res = toggleMissionDone(target, getEventTimestampMs());
    if (!res.changed) return;
    commitQuestionMissions(current.map((m) => (m.id === missionId ? res.mission : m)));
    syncQuestionMissionDoc(res.mission, false);
    notifyQuestionMissionCompleted(wasDone, res.completedMission, res.mission.title);
  };

  const handleToggleQuestionWaveDone = (missionId: string, waveId: string) => {
    const current = questionMissionsRef.current;
    const target = current.find((m) => m.id === missionId);
    if (!target) return;
    const wasDone = isMissionCompleted(target);
    const res = toggleWaveDone(target, waveId, getEventTimestampMs());
    if (!res.changed) return;
    commitQuestionMissions(current.map((m) => (m.id === missionId ? res.mission : m)));
    syncQuestionMissionDoc(res.mission, false);
    notifyQuestionMissionCompleted(wasDone, res.completedMission, res.mission.title);
  };

  const handleToggleQuestionWaveWaiting = (missionId: string, waveId: string) => {
    const current = questionMissionsRef.current;
    const target = current.find((m) => m.id === missionId);
    if (!target) return;
    const res = toggleWaveWaiting(target, waveId, getEventTimestampMs());
    if (!res.changed) return;
    commitQuestionMissions(current.map((m) => (m.id === missionId ? res.mission : m)));
    syncQuestionMissionDoc(res.mission, false);
  };

  const handleToggleQuestionSlot = (missionId: string, waveId: string, slotIndex: number) => {
    const current = questionMissionsRef.current;
    const target = current.find((m) => m.id === missionId);
    if (!target) return;
    const wasDone = isMissionCompleted(target);
    const res = toggleQuestionSlot(target, waveId, slotIndex, getEventTimestampMs());
    if (!res.changed) return;
    commitQuestionMissions(current.map((m) => (m.id === missionId ? res.mission : m)));
    syncQuestionMissionDoc(res.mission, false);
    notifyQuestionMissionCompleted(wasDone, res.completedMission, res.mission.title);
  };

  const handleAdvanceQuestionAnswered = (missionId: string, waveId: string, delta: number) => {
    const current = questionMissionsRef.current;
    const target = current.find((m) => m.id === missionId);
    if (!target) return;
    const wasDone = isMissionCompleted(target);
    const res = advanceWaveAnswered(target, waveId, delta, getEventTimestampMs());
    if (!res.changed) return;
    commitQuestionMissions(current.map((m) => (m.id === missionId ? res.mission : m)));
    syncQuestionMissionDoc(res.mission, false);
    notifyQuestionMissionCompleted(wasDone, res.completedMission, res.mission.title);
  };

  const handleUpdateQuestionWaveTarget = (
    missionId: string,
    waveId: string,
    nextTarget: number
  ) => {
    const current = questionMissionsRef.current;
    const target = current.find((m) => m.id === missionId);
    if (!target) return;
    const wasDone = isMissionCompleted(target);
    const res = updateWaveTargetCount(target, waveId, nextTarget, getEventTimestampMs());
    if (!res.changed) return;
    commitQuestionMissions(current.map((m) => (m.id === missionId ? res.mission : m)));
    syncQuestionMissionDoc(res.mission, false);
    notifyQuestionMissionCompleted(wasDone, res.completedMission, res.mission.title);
  };

  const handleAddWaveToQuestionMission = (
    missionId: string,
    draft: QuestionMissionWaveDraft
  ) => {
    const current = questionMissionsRef.current;
    const target = current.find((m) => m.id === missionId);
    if (!target) return;
    const now = getEventTimestampMs();
    const updated = addWaveToMission(
      target,
      draft,
      `qmw_${now.toString(36)}_${getRandomIdSuffix()}`,
      now
    );
    if (updated === target) return;
    commitQuestionMissions(current.map((m) => (m.id === missionId ? updated : m)));
    syncQuestionMissionDoc(updated, false);
  };

  const handleRemoveWaveFromQuestionMission = (missionId: string, waveId: string) => {
    const current = questionMissionsRef.current;
    const target = current.find((m) => m.id === missionId);
    if (!target) return;
    const updated = removeWaveFromMission(target, waveId, getEventTimestampMs());
    if (updated === target) return;
    commitQuestionMissions(current.map((m) => (m.id === missionId ? updated : m)));
    syncQuestionMissionDoc(updated, false);
  };

  const handleAddQuestionWaveNote = (missionId: string, waveId: string, text: string) => {
    const current = questionMissionsRef.current;
    const target = current.find((m) => m.id === missionId);
    if (!target) return;
    const now = getEventTimestampMs();
    const updated = addWaveQuestionNote(
      target,
      waveId,
      text,
      `qmn_${now.toString(36)}_${getRandomIdSuffix()}`,
      now
    );
    if (updated === target) return;
    commitQuestionMissions(current.map((m) => (m.id === missionId ? updated : m)));
    syncQuestionMissionDoc(updated, false);
  };

  const handleCycleQuestionWaveNote = (missionId: string, waveId: string, noteId: string) => {
    const current = questionMissionsRef.current;
    const target = current.find((m) => m.id === missionId);
    if (!target) return;
    const wasDone = isMissionCompleted(target);
    const res = cycleWaveQuestionNoteStatus(target, waveId, noteId, getEventTimestampMs(), true);
    if (!res.changed) return;
    commitQuestionMissions(current.map((m) => (m.id === missionId ? res.mission : m)));
    syncQuestionMissionDoc(res.mission, false);
    notifyQuestionMissionCompleted(wasDone, res.completedMission, res.mission.title);
  };

  const handleRemoveQuestionWaveNote = (missionId: string, waveId: string, noteId: string) => {
    const current = questionMissionsRef.current;
    const target = current.find((m) => m.id === missionId);
    if (!target) return;
    const updated = removeWaveQuestionNote(target, waveId, noteId, getEventTimestampMs());
    if (updated === target) return;
    commitQuestionMissions(current.map((m) => (m.id === missionId ? updated : m)));
    syncQuestionMissionDoc(updated, false);
  };

  const handleSaveQuestionTemplate = (name: string, items: QuestionMissionTemplateItem[]) => {
    const currentTemplates = questionTemplatesRef.current;
    if (currentTemplates.length >= QUESTION_MISSION_LIMITS.MAX_TEMPLATES) {
      showToast(`Maximum of ${QUESTION_MISSION_LIMITS.MAX_TEMPLATES} templates reached.`);
      return;
    }
    const now = getEventTimestampMs();
    const id = `qmt_${now}_${getRandomIdSuffix()}`;
    const created = sanitizeQuestionTemplate(
      { id, name, missions: items, createdAtMs: now, updatedAtMs: now },
      id,
      now
    );
    if (!created) return;
    const nextTemplates = [created, ...currentTemplates];
    questionTemplatesRef.current = nextTemplates;
    setQuestionTemplates(nextTemplates);
    saveLocalQuestionTemplates(nextTemplates);
    if (canCloudSync && user) {
      void saveQuestionTemplateToCloud(user.uid, created, false)
        .then(() => clearLocalIfSynced('questionTemplates', clearLocalQuestionTemplatesCopy))
        .catch((err) => reportTargetSyncError('questionTemplates', err));
    }
    showToast(`Saved template "${created.name}".`);
    return created;
  };

  const handleApplyQuestionTemplate = (template: {
    id?: string;
    name: string;
    missions: ReadonlyArray<QuestionMissionTemplateItem>;
  }) => {
    const current = questionMissionsRef.current;
    const headroom = QUESTION_MISSION_LIMITS.MAX_MISSIONS - current.length;
    if (headroom <= 0) {
      showToast(`Maximum of ${QUESTION_MISSION_LIMITS.MAX_MISSIONS} question missions reached.`);
      return;
    }
    const now = getEventTimestampMs();
    const created = applyQuestionMissionTemplate(
      template,
      dailyState.dateKey,
      now,
      (idx) => `qm_${now}_${idx + 1}_${getRandomIdSuffix()}`
    ).slice(0, headroom);
    if (created.length === 0) return;
    commitQuestionMissions([...current, ...created]);
    if (canCloudSync && user) {
      void Promise.all(created.map((m) => saveQuestionMissionToCloud(user.uid, m, false)))
        .then(() => clearLocalIfSynced('questionMissions', clearLocalQuestionMissionsCopy))
        .catch((err) => reportTargetSyncError('questionMissions', err));
    }
    showToast(
      `Loaded ${created.length} ${created.length === 1 ? 'mission' : 'missions'} from "${template.name}".`
    );
  };

  const handleDeleteQuestionTemplate = (templateId: string) => {
    const nextTemplates = questionTemplatesRef.current.filter((t) => t.id !== templateId);
    questionTemplatesRef.current = nextTemplates;
    setQuestionTemplates(nextTemplates);
    saveLocalQuestionTemplates(nextTemplates);
    if (canCloudSync && user) {
      void deleteQuestionTemplateFromCloud(user.uid, templateId)
        .then(() => clearLocalIfSynced('questionTemplates', clearLocalQuestionTemplatesCopy))
        .catch((err) => reportTargetSyncError('questionTemplates', err));
    }
  };

  const handleUseStarterQuestionTemplate = (
    starter: StarterQuestionTemplateSuggestion,
    alsoSave: boolean
  ) => {
    if (alsoSave) {
      const saved = handleSaveQuestionTemplate(starter.name, starter.missions);
      if (saved) {
        handleApplyQuestionTemplate(saved);
        return;
      }
    }
    handleApplyQuestionTemplate({ name: starter.name, missions: starter.missions });
  };

  const handleGetAuthToken = useCallback(async (): Promise<string | null> => {
    if (!user) return null;
    try {
      return await user.getIdToken();
    } catch {
      return null;
    }
  }, [user]);

  const handleGetCoachSnapshot = useCallback(
    () =>
      buildRuvoCodexSnapshot({
        dailyState,
        records,
        templates,
        scheduleEvents,
        mistakes,
        otherStuff,
        mistakeCoachSummaries,
        coachChecklistState,
        questionMissions,
        questionTemplates,
        backlogJobs,
        backlogPrefs,
        backlogSubjects,
        stopwatchLogs,
        missionTemplates,
        missionHistory,
        studyViewPrefs,
        nextFocus,
        selectedAvatarId,
        sleepGoalMinutes,
      }),
    [
      dailyState,
      records,
      templates,
      scheduleEvents,
      mistakes,
      otherStuff,
      mistakeCoachSummaries,
      coachChecklistState,
      questionMissions,
      questionTemplates,
      backlogJobs,
      backlogPrefs,
      backlogSubjects,
      stopwatchLogs,
      missionTemplates,
      missionHistory,
      studyViewPrefs,
      nextFocus,
      selectedAvatarId,
      sleepGoalMinutes,
    ]
  );

  const handleSaveMistakeCoachSummary = (summary: MistakeCoachSummary) => {
    const nextList = [
      summary,
      ...mistakeCoachSummariesRef.current.filter((item) => item.id !== summary.id),
    ].slice(0, MISTAKE_COACH_LIMITS.MAX_SUMMARIES);
    mistakeCoachSummariesRef.current = nextList;
    setMistakeCoachSummaries(nextList);
    saveLocalMistakeCoachSummaries(nextList);
    if (canCloudSync && user) {
      void saveMistakeCoachSummaryToCloud(user.uid, summary, false)
        .then(() => clearLocalIfSynced('mistakeCoachSummaries', clearLocalMistakeCoachSummariesCopy))
        .catch((err) => reportTargetSyncError('mistakeCoachSummaries', err));
    }
    showToast('Saved Mistake Coach summary.');
  };

  const handleDeleteMistakeCoachSummary = (summaryId: string) => {
    const nextList = mistakeCoachSummariesRef.current.filter((item) => item.id !== summaryId);
    mistakeCoachSummariesRef.current = nextList;
    setMistakeCoachSummaries(nextList);
    saveLocalMistakeCoachSummaries(nextList);
    if (canCloudSync && user) {
      void deleteMistakeCoachSummaryFromCloud(user.uid, summaryId)
        .then(() => clearLocalIfSynced('mistakeCoachSummaries', clearLocalMistakeCoachSummariesCopy))
        .catch((err) => reportTargetSyncError('mistakeCoachSummaries', err));
    }
    if (coachChecklistStateRef.current.pinnedSummaryId === summaryId) {
      const todayKey = dailyState.dateKey;
      const cleared = {
        pinnedSummaryId: null,
        dateKey: todayKey,
        checkedIds: [],
      };
      coachChecklistStateRef.current = cleared;
      setCoachChecklistState(cleared);
      saveLocalCoachChecklistState(cleared, todayKey);
      syncUserPreferences({ coachChecklistState: cleared });
    }
    showToast('Deleted Mistake Coach summary.');
  };

  const handleSaveMistakeCoachThread = useCallback(
    (thread: MistakeCoachChatThread) => {
      const existed = mistakeCoachThreadsRef.current.some((item) => item.id === thread.id);
      const nextList = upsertCoachChatThread(mistakeCoachThreadsRef.current, thread);
      mistakeCoachThreadsRef.current = nextList;
      setMistakeCoachThreads(nextList);
      saveLocalCoachChatThreads(nextList);
      if (canCloudSync && user) {
        void saveMistakeCoachThreadToCloud(user.uid, thread, existed)
          .then(() => clearLocalIfSynced('mistakeCoachThreads', clearLocalCoachChatThreadsCopy))
          .catch((err) => reportTargetSyncError('mistakeCoachThreads', err));
      }
    },
    [canCloudSync, clearLocalIfSynced, reportTargetSyncError, setMistakeCoachThreads, user]
  );

  const handleDeleteMistakeCoachThread = useCallback(
    (threadId: string) => {
      const nextList = removeCoachChatThread(mistakeCoachThreadsRef.current, threadId);
      mistakeCoachThreadsRef.current = nextList;
      setMistakeCoachThreads(nextList);
      saveLocalCoachChatThreads(nextList);
      if (canCloudSync && user) {
        void deleteMistakeCoachThreadFromCloud(user.uid, threadId)
          .then(() => clearLocalIfSynced('mistakeCoachThreads', clearLocalCoachChatThreadsCopy))
          .catch((err) => reportTargetSyncError('mistakeCoachThreads', err));
      }
    },
    [canCloudSync, clearLocalIfSynced, reportTargetSyncError, setMistakeCoachThreads, user]
  );

  const handleMoveSubject = useCallback(
    (subject: string, direction: 'up' | 'down', visibleSubjects: string[]) => {
      const prev = studyViewPrefsRef.current;
      const nextOrder = moveSubjectInOrder(
        visibleSubjects,
        prev.subjectOrder,
        subject,
        direction
      );
      const nextPrefs = {
        subjectOrder: nextOrder,
        showBonusTasks: prev.showBonusTasks,
      };
      studyViewPrefsRef.current = nextPrefs;
      setStudyViewPrefs(nextPrefs);
      saveLocalStudyViewPreferences(nextPrefs);
      syncUserPreferences({ studyViewPrefs: nextPrefs });
    },
    [setStudyViewPrefs, syncUserPreferences]
  );

  const handleToggleShowBonusTasks = useCallback(
    (nextShow: boolean) => {
      const prev = studyViewPrefsRef.current;
      const nextPrefs = {
        subjectOrder: prev.subjectOrder,
        showBonusTasks: nextShow,
      };
      studyViewPrefsRef.current = nextPrefs;
      setStudyViewPrefs(nextPrefs);
      saveLocalStudyViewPreferences(nextPrefs);
      syncUserPreferences({ studyViewPrefs: nextPrefs });
    },
    [setStudyViewPrefs, syncUserPreferences]
  );

  const handleToggleCoachChecklistItem = useCallback(
    (itemId: string) => {
      const todayKey = dailyState.dateKey;
      const nextState = toggleCoachChecklistItem(
        coachChecklistStateRef.current,
        itemId,
        todayKey
      );
      coachChecklistStateRef.current = nextState;
      setCoachChecklistState(nextState);
      saveLocalCoachChecklistState(nextState, todayKey);
      syncUserPreferences({ coachChecklistState: nextState });
    },
    [dailyState.dateKey, setCoachChecklistState, syncUserPreferences]
  );

  const handleTogglePinCoachSummary = useCallback(
    (summaryId: string) => {
      const todayKey = dailyState.dateKey;
      const base = sanitizeCoachDailyChecklistState(coachChecklistStateRef.current, todayKey);
      const isCurrentlyPinned = base.pinnedSummaryId === summaryId;
      const nextState = {
        pinnedSummaryId: isCurrentlyPinned ? null : summaryId,
        dateKey: todayKey,
        checkedIds: isCurrentlyPinned ? base.checkedIds : [],
      };
      coachChecklistStateRef.current = nextState;
      setCoachChecklistState(nextState);
      saveLocalCoachChecklistState(nextState, todayKey);
      syncUserPreferences({ coachChecklistState: nextState });
      showToast(
        isCurrentlyPinned
          ? 'Unpinned Daily Mistake Guard from Dashboard.'
          : 'Pinned Daily Mistake Guard to Dashboard.'
      );
    },
    [dailyState.dateKey, setCoachChecklistState, syncUserPreferences, showToast]
  );

  const handleChangeCoachMemory = useCallback(
    (next: CoachMemory) => {
      const clean = sanitizeCoachMemory({
        ...next,
        updatedAtMs: Date.now(),
      });
      setCoachMemory(clean);
      saveLocalCoachMemory(clean);
      syncUserPreferences({ coachMemory: clean });
    },
    [setCoachMemory, syncUserPreferences]
  );

  const pinnedCoachSummary = useMemo(() => {
    const pinnedId = coachChecklistState.pinnedSummaryId;
    if (!pinnedId) return null;
    const found = mistakeCoachSummaries.find((s) => s.id === pinnedId);
    if (!found || !found.dailyChecklist || found.dailyChecklist.length === 0) return null;
    return found;
  }, [coachChecklistState.pinnedSummaryId, mistakeCoachSummaries]);

  const activeCoachCheckedIds = useMemo(
    () =>
      coachChecklistState.dateKey === dailyState.dateKey ? coachChecklistState.checkedIds : [],
    [coachChecklistState.checkedIds, coachChecklistState.dateKey, dailyState.dateKey]
  );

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
      : activeTab === 'questions'
      ? 'Question Missions'
      : activeTab === 'mistakes'
      ? 'Daily Mistakes Review'
      : activeTab === 'mistake-coach'
      ? 'Mistake Coach'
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
      : activeTab === 'questions'
      ? 'Keep a simple checklist of questions to send, check them off anytime in any order, and reuse daily templates.'
      : activeTab === 'mistakes'
      ? 'Capture end-of-day mistakes by category block, record lessons learned, and track what you will never repeat.'
      : activeTab === 'mistake-coach'
      ? 'Generate clear Do & Don’t summaries from your logged mistakes and revisit saved reviews anytime.'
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
      <DoctorDoomAmbientFX />
      <IronManAmbientFX />
      <ThorAmbientFX />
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

          {syncError && (() => {
            const splitMarker = syncError.indexOf(' (existsInCloud=');
            const fallbackMarker = splitMarker === -1 ? syncError.indexOf(' (Local check failed:') : splitMarker;
            const tailIdx = fallbackMarker !== -1 ? syncError.indexOf('. All edits are saved locally', fallbackMarker) : -1;
            const hasDetails = fallbackMarker !== -1 && tailIdx !== -1;
            const isRulesBlocked = syncError.includes('blocked by Firestore security rules');
            const summaryText = hasDetails
              ? `${syncError.slice(0, fallbackMarker)}${syncError.slice(tailIdx)}`
              : syncError;
            const detailsText = hasDetails ? syncError.slice(fallbackMarker + 2, tailIdx - 1) : '';
            return (
              <div
                role="alert"
                className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 px-4 py-3 rounded-xl text-sm overflow-hidden"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
                    {summaryText}
                  </span>
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {isRulesBlocked && (
                      <a
                        href={FIRESTORE_RULES_CONSOLE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-amber-900 dark:text-amber-200 underline whitespace-nowrap"
                      >
                        Open Rules Editor
                      </a>
                    )}
                    {hasDetails && (
                      <button
                        type="button"
                        onClick={() => setShowSyncDetails((prev) => !prev)}
                        className="text-xs font-medium text-amber-900 dark:text-amber-300 hover:underline whitespace-nowrap"
                      >
                        {showSyncDetails ? 'Hide details' : 'Details'}
                      </button>
                    )}
                    {canCloudSync && (
                      <button
                        type="button"
                        onClick={retryCloudSync}
                        className="text-xs font-semibold text-amber-900 dark:text-amber-200 underline whitespace-nowrap"
                      >
                        Retry Sync
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowSyncDetails(false);
                        setSyncError(null);
                      }}
                      className="text-xs font-medium text-amber-900 dark:text-amber-300 hover:underline whitespace-nowrap"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
                {hasDetails && showSyncDetails && (
                  <p className="mt-2 pt-2 border-t border-amber-200/70 dark:border-amber-800/70 font-mono text-[11px] leading-relaxed text-amber-900/80 dark:text-amber-200/80 break-all whitespace-pre-wrap">
                    {detailsText}
                  </p>
                )}
              </div>
            );
          })()}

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
                        retainedTaskTimers={dailyState.retainedTaskTimers}
                        sharedElapsedStartedAt={dailyState.sharedElapsedStartedAt}
                        sharedElapsedStoppedAt={dailyState.sharedElapsedStoppedAt}
                        localFocusPausedAtMs={localFocusPausedAtMs}
                        templates={templates}
                        nextTaskId={activeNextTaskId}
                        nextSubtaskId={activeNextSubtaskId}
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
                        onStopRetainedElapsed={handleStopRetainedElapsed}
                        onResetTaskTimer={handleResetTaskTimer}
                        onRecordTaskFocusSplit={handleRecordTaskFocusSplit}
                        onRequestMarkSplit={handleRequestMarkSplit}
                        onRequestEditSplit={handleRequestEditSplit}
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
                        subjectOrder={studyViewPrefs.subjectOrder}
                        showBonusTasks={studyViewPrefs.showBonusTasks}
                        onMoveSubject={handleMoveSubject}
                        onToggleShowBonusTasks={handleToggleShowBonusTasks}
                      />
                    </div>

                    <div className="space-y-5">
                      <PrayerChecklist
                        prayers={dailyState.prayers}
                        onTogglePrayer={handleTogglePrayer}
                        onViewSchedule={() => setActiveTab('prayers')}
                      />

                      <SleepTrackerCard
                        sleep={dailyState.sleep}
                        dateKey={dailyState.dateKey}
                        sleepGoalMinutes={sleepGoalMinutes}
                        compact
                        onChangeSleep={handleChangeSleep}
                        onOpenSleepInsights={handleOpenSleepInsights}
                      />

                      <DashboardQuestionsCard
                        missions={questionMissions}
                        templates={questionTemplates}
                        todayDateKey={dailyState.dateKey}
                        onOpenQuestionsTab={() => setActiveTab('questions')}
                        onToggleMissionDone={handleToggleQuestionMissionDone}
                        onToggleWaveDone={handleToggleQuestionWaveDone}
                        onToggleWaveWaiting={handleToggleQuestionWaveWaiting}
                        onApplyTemplate={handleApplyQuestionTemplate}
                      />

                      {pinnedCoachSummary && (
                        <DashboardCoachChecklistCard
                          summary={pinnedCoachSummary}
                          checkedIds={activeCoachCheckedIds}
                          onToggleItem={handleToggleCoachChecklistItem}
                          onUnpin={() => handleTogglePinCoachSummary(pinnedCoachSummary.id)}
                          onOpenCoachTab={() => setActiveTab('mistake-coach')}
                        />
                      )}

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
                    itemOrder={otherStuffOrder}
                    onReorderOrder={commitOtherStuffOrder}
                    todayDateKey={dailyState.dateKey}
                    onAddItem={handleAddOtherStuff}
                    onToggleItem={handleToggleOtherStuff}
                    onUpdateItem={handleUpdateOtherStuff}
                    onDeleteItem={handleDeleteOtherStuff}
                    onResetRoutines={handleResetOtherStuffRoutines}
                    onClearCompletedTodos={handleClearCompletedOtherStuffTodos}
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
                    retainedTaskTimers={dailyState.retainedTaskTimers}
                    sharedElapsedStartedAt={dailyState.sharedElapsedStartedAt}
                    sharedElapsedStoppedAt={dailyState.sharedElapsedStoppedAt}
                    localFocusPausedAtMs={localFocusPausedAtMs}
                    templates={templates}
                    nextTaskId={activeNextTaskId}
                    nextSubtaskId={activeNextSubtaskId}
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
                    onStopRetainedElapsed={handleStopRetainedElapsed}
                    onResetTaskTimer={handleResetTaskTimer}
                    onRecordTaskFocusSplit={handleRecordTaskFocusSplit}
                    onRequestMarkSplit={handleRequestMarkSplit}
                    onRequestEditSplit={handleRequestEditSplit}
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
                    subjectOrder={studyViewPrefs.subjectOrder}
                    showBonusTasks={studyViewPrefs.showBonusTasks}
                    onMoveSubject={handleMoveSubject}
                    onToggleShowBonusTasks={handleToggleShowBonusTasks}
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
                  retainedTaskTimers={dailyState.retainedTaskTimers}
                  sharedElapsedStartedAt={dailyState.sharedElapsedStartedAt}
                  sharedElapsedStoppedAt={dailyState.sharedElapsedStoppedAt}
                  localFocusPausedAtMs={localFocusPausedAtMs}
                  selectedTaskId={selectedStopwatchTaskId}
                  onSelectTask={handleSelectStopwatchTask}
                  preferredSubtaskByTask={preferredSubtaskByTask}
                  onChangePreferredSubtask={handleChangePreferredSubtask}
                  nextTaskId={activeNextTaskId}
                  nextSubtaskId={activeNextSubtaskId}
                  onSetNextTask={handleSetNextTask}
                  onStartTaskTimer={handleStartTaskTimer}
                  onPauseTaskFocus={handlePauseTaskFocus}
                  onResumeTaskFocus={handleResumeTaskFocus}
                  onContinueTaskFocus={handleContinueTaskFocus}
                  onStopAndSaveTaskTimer={handleStopAndSaveTaskTimer}
                  onFinishTaskTimer={handleFinishTaskTimer}
                  onStopRetainedElapsed={handleStopRetainedElapsed}
                  onResetTaskTimer={handleResetTaskTimer}
                  onFinishSubtaskTimer={handleFinishSubtaskTimer}
                  onClearSubtaskTime={handleClearSubtaskTime}
                  onRecordTaskFocusSplit={handleRecordTaskFocusSplit}
                  onRequestMarkSplit={handleRequestMarkSplit}
                  onRequestEditSplit={handleRequestEditSplit}
                  onToggleTask={handleToggleTask}
                  onToggleSubtask={handleToggleSubtask}
                  onAddLessonSteps={handleAddLessonSteps}
                  onOpenStudyPlan={() => setActiveTab('study')}
                  stopwatchLogs={stopwatchLogs}
                  onDeleteStopwatchLog={handleDeleteStopwatchLog}
                  onClearStopwatchLogs={handleClearStopwatchLogs}
                />
              )}

              {activeTab === 'questions' && (
                <QuestionMissionsView
                  missions={questionMissions}
                  templates={questionTemplates}
                  todayDateKey={dailyState.dateKey}
                  availableSubjects={availableQuestionSubjects}
                  onCreateMission={handleCreateQuestionMission}
                  onDeleteMission={handleDeleteQuestionMission}
                  onClearCompleted={handleClearCompletedQuestionMissions}
                  onToggleMissionDone={handleToggleQuestionMissionDone}
                  onToggleWaveDone={handleToggleQuestionWaveDone}
                  onToggleWaveWaiting={handleToggleQuestionWaveWaiting}
                  onToggleQuestionSlot={handleToggleQuestionSlot}
                  onAdvanceAnswered={handleAdvanceQuestionAnswered}
                  onUpdateWaveTarget={handleUpdateQuestionWaveTarget}
                  onAddWaveToMission={handleAddWaveToQuestionMission}
                  onRemoveWaveFromMission={handleRemoveWaveFromQuestionMission}
                  onAddWaveNote={handleAddQuestionWaveNote}
                  onCycleWaveNote={handleCycleQuestionWaveNote}
                  onRemoveWaveNote={handleRemoveQuestionWaveNote}
                  onSaveTemplate={handleSaveQuestionTemplate}
                  onApplyTemplate={handleApplyQuestionTemplate}
                  onDeleteTemplate={handleDeleteQuestionTemplate}
                  onUseStarterTemplate={handleUseStarterQuestionTemplate}
                />
              )}

              {activeTab === 'mistakes' && (
                <MistakesReview
                  mistakes={mistakes}
                  todayDateKey={dailyState.dateKey}
                  onSaveMistake={handleSaveMistake}
                  onToggleResolved={handleToggleMistakeResolved}
                  onDeleteMistake={handleDeleteMistake}
                  dayNote={dailyState.dayNote}
                  onChangeDayNote={handleChangeDayNote}
                  getAuthToken={handleGetAuthToken}
                />
              )}

              {activeTab === 'mistake-coach' && (
                <MistakeCoachView
                  mistakes={mistakes}
                  summaries={mistakeCoachSummaries}
                  chatThreads={mistakeCoachThreads}
                  todayDateKey={dailyState.dateKey}
                  coachChecklistState={coachChecklistState}
                  onToggleChecklistItem={handleToggleCoachChecklistItem}
                  onTogglePinSummary={handleTogglePinCoachSummary}
                  onSaveSummary={handleSaveMistakeCoachSummary}
                  onDeleteSummary={handleDeleteMistakeCoachSummary}
                  onSaveChatThread={handleSaveMistakeCoachThread}
                  onDeleteChatThread={handleDeleteMistakeCoachThread}
                  onOpenMistakesTab={() => setActiveTab('mistakes')}
                  getAuthToken={handleGetAuthToken}
                  getCoachSnapshot={handleGetCoachSnapshot}
                  coachMemory={coachMemory}
                  onChangeCoachMemory={handleChangeCoachMemory}
                  cloudSyncEnabled={canCloudSync}
                  onApplyCoachAction={async (action: CoachActionProposal) => {
                    if (action.kind === 'add_study_task') {
                      handleAddTask(action.title, action.subject || 'General', {
                        plannedMinutes: action.plannedMinutes,
                        isBonus: action.isBonus,
                      });
                      showToast(`Added "${action.title}" to today's study plan.`);
                    } else if (action.kind === 'log_mistake') {
                      await handleSaveMistake({
                        dateKey: dailyState.dateKey,
                        category: action.category ?? 'focus',
                        subject: action.subject,
                        mistake: action.mistake || action.title,
                        lesson: action.lesson || action.summary || '',
                        avoidRepeat: action.avoidRepeat || '',
                        resolved: false,
                      });
                      showToast(`Logged mistake: "${action.title}".`);
                    } else if (action.kind === 'add_backlog_job') {
                      handleCreateBacklogJob({
                        subject: action.subject || 'General',
                        lessonNumber: '',
                        title: action.title,
                        estimatedMinutes: action.plannedMinutes,
                        notes: action.notes || action.summary,
                      });
                      showToast(`Added "${action.title}" to backlog.`);
                    } else if (action.kind === 'resolve_mistake') {
                      const needle = action.title.trim().toLowerCase();
                      const match =
                        (action.targetId
                          ? mistakes.find((m) => m.id === action.targetId && !m.resolved)
                          : undefined) ??
                        mistakes.find(
                          (m) =>
                            !m.resolved &&
                            (!action.subject ||
                              (m.subject ?? '').toLowerCase() === action.subject.toLowerCase()) &&
                            (m.mistake.toLowerCase().includes(needle) ||
                              needle.includes(m.mistake.toLowerCase()) ||
                              m.lesson.toLowerCase().includes(needle))
                        );
                      if (!match) {
                        throw new Error('Could not match an open mistake with that description.');
                      }
                      await handleToggleMistakeResolved(match.id);
                      showToast(`Marked mistake resolved: "${action.title}".`);
                    } else if (action.kind === 'update_schedule_override') {
                      if (!action.targetDateKey) {
                        throw new Error('Missing date for this schedule change.');
                      }
                      const needle = action.title.trim().toLowerCase();
                      const subjNeedle = (action.subject ?? '').trim().toLowerCase();
                      const matchEvent =
                        (action.targetId
                          ? scheduleEvents.find((e) => e.id === action.targetId && e.recurrence === 'weekly')
                          : undefined) ??
                        scheduleEvents.find(
                          (e) =>
                            e.recurrence === 'weekly' &&
                            (e.title.toLowerCase().includes(needle) ||
                              needle.includes(e.title.toLowerCase()) ||
                              (Boolean(subjNeedle) && e.subject.toLowerCase() === subjNeedle))
                        );
                      if (!matchEvent) {
                        throw new Error('Could not find a matching weekly lesson to update.');
                      }
                      await handleSetScheduleDateOverride(matchEvent.id, action.targetDateKey, {
                        ...(action.cancelled ? { cancelled: true } : {}),
                        ...(action.startTime ? { startTime: action.startTime } : {}),
                        ...(action.endTime ? { endTime: action.endTime } : {}),
                        ...(action.notes ? { note: action.notes } : {}),
                      });
                    }
                  }}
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
                  <div className="lg:col-span-7 space-y-5">
                    <SleepTrackerCard
                      sleep={dailyState.sleep}
                      dateKey={dailyState.dateKey}
                      sleepGoalMinutes={sleepGoalMinutes}
                      onChangeSleep={handleChangeSleep}
                      onOpenSleepInsights={handleOpenSleepInsights}
                    />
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
                  sleepGoalMinutes={sleepGoalMinutes}
                  onChangeSleepGoalMinutes={handleChangeSleepGoalMinutes}
                  requestedSection={requestedInsightsSection}
                  requestedSectionNonce={requestedInsightsSectionNonce}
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
                  onClearSyncedLocalData={() => {
                    clearAllSyncedLocalCopies();
                    showToast('Cleared synced local copies from this device. Your Firebase data stays safe.');
                  }}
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

      <DeleteRunningTaskDialog
        pending={pendingDeleteTask}
        onKeepFocus={() => handleConfirmDeleteRunningTask('keep')}
        onDeleteFocus={() => handleConfirmDeleteRunningTask('delete')}
        onCancel={() => setPendingDeleteTask(null)}
      />

      <SwitchStopwatchDialog
        pending={pendingSwitchStopwatch}
        onAction={handleConfirmSwitchStopwatch}
        onCancel={handleCancelSwitchStopwatch}
      />

      <MarkSplitDialog
        pending={pendingMarkSplit}
        onConfirm={handleConfirmMarkSplit}
        onCancel={handleCancelMarkSplit}
      />

      <EditSplitDialog
        pending={pendingEditSplit}
        onConfirm={handleConfirmEditSplit}
        onCancel={handleCancelEditSplit}
      />

      <ConfirmLogTimeDialog
        pending={pendingLogTimeConfirm}
        onConfirm={commitConfirmedLogTime}
        onCancel={() => setPendingLogTimeConfirm(null)}
      />

      <CoachBackgroundJobBar
        activeTab={activeTab}
        getAuthToken={handleGetAuthToken}
        onOpenCoach={() => setActiveTab('mistake-coach')}
        onCommitPlanSummary={handleSaveMistakeCoachSummary}
        onNotify={showToast}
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
