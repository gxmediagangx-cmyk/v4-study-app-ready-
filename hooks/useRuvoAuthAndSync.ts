'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  FIREBASE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  googleProvider,
  testConnection,
} from '@/lib/firebase';
import {
  findLocalItemsMissingFromCloud,
  findLocalItemsToSyncToCloud,
  findLocalRecordsMissingFromCloud,
  isAutoClearableSyncErrorMessage,
  mergeDailyStatesForSignIn,
} from '@/lib/cloud-merge';
import {
  countCoachMemoryItems,
  createEmptyCoachMemory,
  loadLocalCoachMemory,
  mergeCoachMemories,
  saveLocalCoachMemory,
  sanitizeCoachMemory,
  type CoachMemory,
} from '@/lib/coach-memory';
import {
  clearStopwatchLogFocusInCloud,
  saveArchivedRecordToCloud,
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
  saveUserPreferences,
  subscribeToBacklogJobs,
  subscribeToDailyState,
  subscribeToMistakeCoachSummaries,
  subscribeToMistakeCoachThreads,
  subscribeToMistakes,
  subscribeToOtherStuff,
  subscribeToQuestionMissions,
  subscribeToQuestionTemplates,
  subscribeToRecords,
  subscribeToScheduleEvents,
  subscribeToStopwatchLogs,
  subscribeToTemplates,
  subscribeToUserPreferences,
  upsertUserProfile,
} from '@/lib/firestore-sync';
import {
  clearLocalCoachChatThreadsCopy,
  loadLocalCoachChatThreads,
  mergeCoachChatThreads,
  type MistakeCoachChatThread,
} from '@/lib/coach-chat-history';
import {
  createEmptyNextStudyFocus,
  createHydrationSafeState,
  createInitialDailyState,
  DEFAULT_SLEEP_GOAL_MINUTES,
  hasStopwatchLogFocusData,
  LIMITS,
  MISTAKE_COACH_LIMITS,
  QUESTION_MISSION_LIMITS,
  sanitizeSleepGoalMinutes,
  stripStopwatchLogFocus,
  type BacklogJob,
  type DailyMissionHistoryEntry,
  type DailyRecord,
  type DailyState,
  type MissionRoutineTemplate,
  type MistakeCoachSummary,
  type MistakeEntry,
  type NextStudyFocusState,
  type OtherStuffItem,
  type QuestionMission,
  type QuestionMissionTemplate,
  type StopwatchLogEntry,
  type StudyTemplate,
  type WeeklyScheduleEvent,
} from '@/lib/daily-tracker';
import {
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
  DEFAULT_BACKLOG_PREFERENCES,
  DEFAULT_BACKLOG_SUBJECT_PREFERENCES,
  hasStoredLocalState,
  loadLocalBacklogJobs,
  loadLocalBacklogPreferences,
  loadLocalBacklogSubjectPreferences,
  loadLocalCoachChecklistState,
  loadLocalMissionHistory,
  loadLocalMissionTemplates,
  loadLocalMistakeCoachSummaries,
  loadLocalMistakes,
  loadLocalNextFocus,
  loadLocalOtherStuff,
  loadLocalOtherStuffOrder,
  loadLocalQuestionMissions,
  loadLocalQuestionTemplates,
  loadLocalRecords,
  loadLocalSchedule,
  loadLocalSleepGoalMinutes,
  loadLocalState,
  loadLocalStopwatchLogs,
  loadLocalStudyViewPreferences,
  loadLocalTemplates,
  loadPendingClearedStopwatchLogIds,
  loadSelectedAvatarId,
  removePendingClearedStopwatchLogIds,
  saveLocalBacklogPreferences,
  saveLocalBacklogSubjectPreferences,
  saveLocalCoachChecklistState,
  saveLocalMissionHistory,
  saveLocalMissionTemplates,
  saveLocalNextFocus,
  saveLocalOtherStuffOrder,
  saveLocalSleepGoalMinutes,
  saveLocalState,
  saveLocalStudyViewPreferences,
  saveSelectedAvatarId,
  type BacklogPreferences,
  type BacklogSubjectPreferences,
} from '@/lib/local-storage';
import {
  sanitizeCoachDailyChecklistState,
  type CoachDailyChecklistState,
} from '@/lib/mistake-coach';
import {
  DEFAULT_STUDY_VIEW_PREFERENCES,
  type StudyViewPreferences,
} from '@/lib/study-view-prefs';
import type { SurfaceThemeId } from '@/lib/themes';
import {
  applySyncedThemeSurface,
  readStoredThemePreferences,
  THEME_CHANGE_EVENT,
  type ThemeChangeEventDetail,
} from '@/components/ThemeToggle';

interface ParsedFirestoreError {
  error?: string;
  operationType?: string;
  path?: string | null;
}

function parseFirestoreErrorJson(raw: string): ParsedFirestoreError | null {
  if (!raw.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(raw) as ParsedFirestoreError;
    if (parsed && typeof parsed === 'object') {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function extractTargetLabel(path?: string | null): string {
  if (!path) return 'firestore';
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'users' && parts.length >= 3) {
    return parts.slice(2, 4).join('/');
  }
  return path;
}

function isPermissionDeniedSyncError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.includes('Missing or insufficient permissions') || raw.includes('PERMISSION_DENIED');
}

export const FIRESTORE_RULES_CONSOLE_URL =
  FIREBASE_DATABASE_ID && FIREBASE_DATABASE_ID !== '(default)'
    ? `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIREBASE_DATABASE_ID}/rules`
    : `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/rules`;

export function formatCloudErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const parsed = parseFirestoreErrorJson(raw);
  const innerMessage = parsed?.error || raw;
  const target = extractTargetLabel(parsed?.path);
  const opLabel = parsed?.operationType ? `${parsed.operationType} ${target}` : target;

  if (
    isPermissionDeniedSyncError(err) ||
    innerMessage.includes('Missing or insufficient permissions') ||
    innerMessage.includes('PERMISSION_DENIED')
  ) {
    const detailIdx = innerMessage.indexOf(' | Detail: ');
    const detailText = detailIdx !== -1 ? innerMessage.slice(detailIdx + 11) : '';
    const detailSuffix = detailText ? ` (${detailText})` : '';
    const dbHint =
      FIREBASE_DATABASE_ID && FIREBASE_DATABASE_ID !== '(default)'
        ? `database "${FIREBASE_DATABASE_ID}" (NOT "(default)")`
        : `database "(default)"`;

    if (detailText.includes('verified:false')) {
      return `Cloud sync was blocked because your Google sign-in token is not marked email-verified (${opLabel})${detailSuffix}. All edits are saved locally — sign out and sign back in, then click Retry Sync.`;
    }
    if (detailText.includes('uidMatch:false') || detailText.includes('ownerOk=false')) {
      return `Cloud sync was blocked by an account ownership mismatch (${opLabel})${detailSuffix}. All edits are saved locally — sign out and sign back into the owning Google account.`;
    }
    if (detailText.includes('Local check failed:')) {
      return `Cloud sync was blocked by a data check before reaching Firestore rules (${opLabel})${detailSuffix}. All edits are saved locally.`;
    }
    return `Cloud sync was blocked by Firestore security rules (${opLabel}) on project "${FIREBASE_PROJECT_ID}" (${dbHint})${detailSuffix}. All edits are saved locally — open the Rules editor for this exact database, paste the latest firestore.rules, click Publish, then click Retry Sync.`;
  }

  if (
    innerMessage.includes('Quota exceeded') ||
    innerMessage.includes('resource-exhausted')
  ) {
    return `Firebase Firestore quota was exceeded (${opLabel}). Quota resets daily at midnight Pacific, or check billing at https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIREBASE_DATABASE_ID}/data?openUpgradeDialog=true.`;
  }

  return innerMessage || 'Failed to sync changes.';
}

export function useRuvoAuthAndSync() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [stateExistsInCloud, setStateExistsInCloud] = useState(false);

  const [dailyState, setDailyState] = useState<DailyState>(() => createHydrationSafeState());
  const [records, setRecords] = useState<DailyRecord[]>([]);
  const [templates, setTemplates] = useState<StudyTemplate[]>([]);
  const [scheduleEvents, setScheduleEvents] = useState<WeeklyScheduleEvent[]>([]);
  const [mistakes, setMistakes] = useState<MistakeEntry[]>([]);
  const [otherStuff, setOtherStuff] = useState<OtherStuffItem[]>([]);
  const [backlogJobs, setBacklogJobs] = useState<BacklogJob[]>([]);
  const [questionMissions, setQuestionMissions] = useState<QuestionMission[]>([]);
  const [questionTemplates, setQuestionTemplates] = useState<QuestionMissionTemplate[]>([]);
  const [mistakeCoachSummaries, setMistakeCoachSummaries] = useState<MistakeCoachSummary[]>([]);
  const [mistakeCoachThreads, setMistakeCoachThreads] = useState<MistakeCoachChatThread[]>([]);
  const [stopwatchLogs, setStopwatchLogs] = useState<StopwatchLogEntry[]>([]);
  const [selectedAvatarId, setSelectedAvatarId] = useState<string | null>(null);
  const [nextFocus, setNextFocus] = useState<NextStudyFocusState>(() =>
    createEmptyNextStudyFocus('')
  );
  const [backlogPrefs, setBacklogPrefs] = useState<BacklogPreferences>(() => ({
    ...DEFAULT_BACKLOG_PREFERENCES,
  }));
  const [backlogSubjects, setBacklogSubjects] = useState<BacklogSubjectPreferences>(() => ({
    hiddenSubjects: [],
    customSubjects: [],
  }));
  const [missionTemplates, setMissionTemplates] = useState<MissionRoutineTemplate[]>([]);
  const [missionHistory, setMissionHistory] = useState<DailyMissionHistoryEntry[]>([]);
  const [otherStuffOrder, setOtherStuffOrder] = useState<string[]>([]);
  const [studyViewPrefs, setStudyViewPrefs] = useState<StudyViewPreferences>(() => ({
    ...DEFAULT_STUDY_VIEW_PREFERENCES,
    subjectOrder: [],
  }));
  const [coachChecklistState, setCoachChecklistState] = useState<CoachDailyChecklistState>(() => ({
    pinnedSummaryId: null,
    dateKey: '',
    checkedIds: [],
  }));
  const [coachMemory, setCoachMemory] = useState<CoachMemory>(() => createEmptyCoachMemory());
  const [sleepGoalMinutes, setSleepGoalMinutes] = useState<number>(DEFAULT_SLEEP_GOAL_MINUTES);
  const [hydrated, setHydrated] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNonce, setSyncNonce] = useState(0);

  const noteDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCloudStateRef = useRef<DailyState | null>(null);
  const stateExistsRef = useRef(false);
  const prefsExistsRef = useRef(false);
  const selectedAvatarIdRef = useRef<string | null>(null);
  const nextFocusRef = useRef<NextStudyFocusState>(createEmptyNextStudyFocus(''));
  const backlogPrefsRef = useRef<BacklogPreferences>({ ...DEFAULT_BACKLOG_PREFERENCES });
  const backlogSubjectsRef = useRef<BacklogSubjectPreferences>({
    ...DEFAULT_BACKLOG_SUBJECT_PREFERENCES,
  });
  const missionTemplatesRef = useRef<MissionRoutineTemplate[]>([]);
  const missionHistoryRef = useRef<DailyMissionHistoryEntry[]>([]);
  const otherStuffOrderRef = useRef<string[]>([]);
  const studyViewPrefsRef = useRef<StudyViewPreferences>({
    ...DEFAULT_STUDY_VIEW_PREFERENCES,
    subjectOrder: [],
  });
  const coachChecklistStateRef = useRef<CoachDailyChecklistState>({
    pinnedSummaryId: null,
    dateKey: '',
    checkedIds: [],
  });
  const coachMemoryRef = useRef<CoachMemory>(createEmptyCoachMemory());
  const sleepGoalMinutesRef = useRef<number>(DEFAULT_SLEEP_GOAL_MINUTES);
  const themeSurfaceRef = useRef<SurfaceThemeId | null>(null);
  const localRevisionRef = useRef(0);
  const syncedRevisionRef = useRef(0);
  const prefsRevisionRef = useRef(0);
  const prefsSyncedRevisionRef = useRef(0);
  const stateBlockedRef = useRef(false);
  const prefsBlockedRef = useRef(false);
  const blockedTargetsRef = useRef<Set<string>>(new Set());
  const dirtyTargetsRef = useRef<Set<string>>(new Set());
  const latestDailyStateRef = useRef<DailyState>(dailyState);

  const markTargetSynced = useCallback((target: string) => {
    if (blockedTargetsRef.current.has(target)) {
      blockedTargetsRef.current.delete(target);
      if (blockedTargetsRef.current.size === 0) {
        setSyncError((prev) => (isAutoClearableSyncErrorMessage(prev) ? null : prev));
      }
    }
  }, []);

  const clearLocalIfSynced = useCallback((target: string, clearFn: () => void) => {
    if (blockedTargetsRef.current.has(target) || dirtyTargetsRef.current.has(target)) {
      return;
    }
    clearFn();
  }, []);

  const reportTargetSyncError = useCallback((target: string, err: unknown) => {
    dirtyTargetsRef.current.add(target);
    if (isPermissionDeniedSyncError(err)) {
      blockedTargetsRef.current.add(target);
    }
    setSyncError(formatCloudErrorMessage(err));
  }, []);

  useEffect(() => {
    latestDailyStateRef.current = dailyState;
  }, [dailyState]);

  useEffect(() => {
    stateExistsRef.current = stateExistsInCloud;
  }, [stateExistsInCloud]);

  useEffect(() => {
    selectedAvatarIdRef.current = selectedAvatarId;
  }, [selectedAvatarId]);

  useEffect(() => {
    nextFocusRef.current = nextFocus;
  }, [nextFocus]);

  useEffect(() => {
    backlogPrefsRef.current = backlogPrefs;
  }, [backlogPrefs]);

  useEffect(() => {
    backlogSubjectsRef.current = backlogSubjects;
  }, [backlogSubjects]);

  useEffect(() => {
    missionTemplatesRef.current = missionTemplates;
  }, [missionTemplates]);

  useEffect(() => {
    missionHistoryRef.current = missionHistory;
  }, [missionHistory]);

  useEffect(() => {
    otherStuffOrderRef.current = otherStuffOrder;
  }, [otherStuffOrder]);

  useEffect(() => {
    studyViewPrefsRef.current = studyViewPrefs;
  }, [studyViewPrefs]);

  useEffect(() => {
    coachChecklistStateRef.current = coachChecklistState;
  }, [coachChecklistState]);

  useEffect(() => {
    coachMemoryRef.current = coachMemory;
  }, [coachMemory]);

  useEffect(() => {
    sleepGoalMinutesRef.current = sleepGoalMinutes;
  }, [sleepGoalMinutes]);

  const syncUserPreferences = useCallback(
    (patch: {
      selectedAvatarId?: string | null;
      themeSurface?: SurfaceThemeId;
      nextFocus?: NextStudyFocusState;
      backlogPrefs?: BacklogPreferences;
      backlogSubjects?: BacklogSubjectPreferences;
      missionTemplates?: MissionRoutineTemplate[];
      missionHistory?: DailyMissionHistoryEntry[];
      otherStuffOrder?: string[];
      studyViewPrefs?: StudyViewPreferences;
      coachChecklistState?: CoachDailyChecklistState;
      coachMemory?: CoachMemory;
      sleepGoalMinutes?: number;
    }) => {
      if (!user || !user.emailVerified || prefsBlockedRef.current) {
        return;
      }
      if (patch.otherStuffOrder !== undefined) {
        otherStuffOrderRef.current = patch.otherStuffOrder;
      }
      if (patch.studyViewPrefs !== undefined) {
        studyViewPrefsRef.current = patch.studyViewPrefs;
      }
      if (patch.coachChecklistState !== undefined) {
        coachChecklistStateRef.current = patch.coachChecklistState;
      }
      if (patch.coachMemory !== undefined) {
        coachMemoryRef.current = sanitizeCoachMemory(patch.coachMemory);
      }
      if (patch.sleepGoalMinutes !== undefined) {
        sleepGoalMinutesRef.current = sanitizeSleepGoalMinutes(patch.sleepGoalMinutes);
      }
      const prefsRev = ++prefsRevisionRef.current;
      saveUserPreferences(
        user.uid,
        {
          selectedAvatarId:
            patch.selectedAvatarId !== undefined
              ? patch.selectedAvatarId
              : selectedAvatarIdRef.current,
          themeSurface:
            patch.themeSurface !== undefined
              ? patch.themeSurface
              : themeSurfaceRef.current ?? readStoredThemePreferences().surface,
          nextFocus:
            patch.nextFocus !== undefined ? patch.nextFocus : nextFocusRef.current,
          backlogPrefs:
            patch.backlogPrefs !== undefined ? patch.backlogPrefs : backlogPrefsRef.current,
          backlogSubjects:
            patch.backlogSubjects !== undefined
              ? patch.backlogSubjects
              : backlogSubjectsRef.current,
          missionTemplates:
            patch.missionTemplates !== undefined
              ? patch.missionTemplates
              : missionTemplatesRef.current,
          missionHistory:
            patch.missionHistory !== undefined
              ? patch.missionHistory
              : missionHistoryRef.current,
          otherStuffOrder:
            patch.otherStuffOrder !== undefined
              ? patch.otherStuffOrder
              : otherStuffOrderRef.current,
          studyViewPrefs:
            patch.studyViewPrefs !== undefined
              ? patch.studyViewPrefs
              : studyViewPrefsRef.current,
          coachChecklistState:
            patch.coachChecklistState !== undefined
              ? patch.coachChecklistState
              : coachChecklistStateRef.current,
          coachMemory:
            patch.coachMemory !== undefined
              ? sanitizeCoachMemory(patch.coachMemory)
              : coachMemoryRef.current,
          sleepGoalMinutes:
            patch.sleepGoalMinutes !== undefined
              ? sanitizeSleepGoalMinutes(patch.sleepGoalMinutes)
              : sleepGoalMinutesRef.current,
        },
        prefsExistsRef.current
      )
        .then(() => {
          prefsSyncedRevisionRef.current = Math.max(prefsSyncedRevisionRef.current, prefsRev);
          prefsExistsRef.current = true;
          if (prefsRevisionRef.current === prefsRev) {
            prefsBlockedRef.current = false;
            markTargetSynced('private/preferences');
          }
        })
        .catch((err) => {
          if (isPermissionDeniedSyncError(err)) {
            prefsBlockedRef.current = true;
          }
          reportTargetSyncError('private/preferences', err);
        });
    },
    [markTargetSynced, reportTargetSyncError, user]
  );

  useEffect(() => {
    themeSurfaceRef.current = readStoredThemePreferences().surface;
    const onThemeChange = (e: Event) => {
      const custom = e as CustomEvent<ThemeChangeEventDetail>;
      const nextSurface = custom.detail?.surface;
      if (!nextSurface) return;
      themeSurfaceRef.current = nextSurface;
      if (custom.detail?.source === 'user') {
        syncUserPreferences({ themeSurface: nextSurface });
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
  }, [syncUserPreferences]);

  useEffect(() => {
    let removeSwListener: (() => void) | undefined;
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      const onControllerChange = () => {
        if (!hadController) return;
        try {
          if (!window.sessionStorage.getItem('ruvo_sw_upgraded_v2')) {
            window.sessionStorage.setItem('ruvo_sw_upgraded_v2', '1');
            window.location.reload();
          }
        } catch {
          window.location.reload();
        }
      };
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
      removeSwListener = () =>
        navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);

      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => reg.update().catch(() => undefined))
        .catch(() => {
          // Ignore service worker registration errors in restricted previews
        });
    }
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const loadedState = loadLocalState();
      setDailyState(loadedState);
      setRecords(loadLocalRecords());
      setTemplates(loadLocalTemplates());
      setScheduleEvents(loadLocalSchedule());
      setMistakes(loadLocalMistakes());
      setOtherStuff(loadLocalOtherStuff());
      setBacklogJobs(loadLocalBacklogJobs());
      setQuestionMissions(loadLocalQuestionMissions());
      setQuestionTemplates(loadLocalQuestionTemplates());
      setMistakeCoachSummaries(loadLocalMistakeCoachSummaries());
      setMistakeCoachThreads(loadLocalCoachChatThreads());
      setStopwatchLogs(loadLocalStopwatchLogs());
      setSelectedAvatarId(loadSelectedAvatarId());
      setNextFocus(loadLocalNextFocus(loadedState.dateKey));
      setBacklogPrefs(loadLocalBacklogPreferences());
      setBacklogSubjects(loadLocalBacklogSubjectPreferences());
      setMissionTemplates(loadLocalMissionTemplates());
      setMissionHistory(loadLocalMissionHistory());
      const loadedOtherOrder = loadLocalOtherStuffOrder();
      setOtherStuffOrder(loadedOtherOrder);
      otherStuffOrderRef.current = loadedOtherOrder;
      setStudyViewPrefs(loadLocalStudyViewPreferences());
      const loadedCoachState = loadLocalCoachChecklistState(loadedState.dateKey);
      setCoachChecklistState(loadedCoachState);
      coachChecklistStateRef.current = loadedCoachState;
      const loadedCoachMemory = loadLocalCoachMemory();
      setCoachMemory(loadedCoachMemory);
      coachMemoryRef.current = loadedCoachMemory;
      const loadedSleepGoal = loadLocalSleepGoalMinutes();
      setSleepGoalMinutes(loadedSleepGoal);
      sleepGoalMinutesRef.current = loadedSleepGoal;
      setHydrated(true);
    });
    return () => {
      cancelled = true;
      if (removeSwListener) removeSwListener();
    };
  }, []);

  useEffect(() => {
    getRedirectResult(auth).catch((err) => {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setSyncError(
          `Firebase blocked sign-in because "${host}" is not in Authorized Domains. Add it in Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else if (
        code &&
        code !== 'auth/popup-closed-by-user' &&
        code !== 'auth/cancelled-popup-request'
      ) {
        setSyncError(
          `Sign-in could not be completed (${code}). Your local offline tracker remains active.`
        );
      }
    });

    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
      if (!nextUser) {
        setStateExistsInCloud(false);
        prefsExistsRef.current = false;
        setSyncError(null);
        setDailyState(loadLocalState());
        setRecords(loadLocalRecords());
        setTemplates(loadLocalTemplates());
        setScheduleEvents(loadLocalSchedule());
        setMistakes(loadLocalMistakes());
        setOtherStuff(loadLocalOtherStuff());
        setBacklogJobs(loadLocalBacklogJobs());
        setQuestionMissions(loadLocalQuestionMissions());
        setQuestionTemplates(loadLocalQuestionTemplates());
        setMistakeCoachSummaries(loadLocalMistakeCoachSummaries());
        setMistakeCoachThreads(loadLocalCoachChatThreads());
        setStopwatchLogs(loadLocalStopwatchLogs());
      } else if (!nextUser.emailVerified) {
        setSyncError(
          'Please verify your Google or email account address before syncing with Firebase. Your local offline tracker remains active.'
        );
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user || !user.emailVerified) return;

    let cancelled = false;
    stateBlockedRef.current = false;
    prefsBlockedRef.current = false;
    blockedTargetsRef.current.clear();

    testConnection(user.uid);
    upsertUserProfile(user)
      .then(() => {
        if (!cancelled) {
          markTargetSynced('private/profile');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          reportTargetSyncError('private/profile', err);
        }
      });

    let stateMerged = false;
    let recordsMerged = false;
    let templatesMerged = false;
    let scheduleMerged = false;
    let mistakesMerged = false;
    let otherStuffMerged = false;
    let backlogMerged = false;
    let questionMissionsMerged = false;
    let questionTemplatesMerged = false;
    let mistakeCoachMerged = false;
    let mistakeCoachThreadsMerged = false;
    let stopwatchLogsMerged = false;
    const attemptedClearedLogIds = new Set<string>();
    let prefsMerged = false;

    const unsubState = subscribeToDailyState(
      user.uid,
      (cloudState, exists, fromCache) => {
        if (cancelled) return;
        stateExistsRef.current = exists;
        setStateExistsInCloud(exists);

        if (!fromCache) {
          stateBlockedRef.current = false;
          markTargetSynced('state/current');
        }

        if (stateBlockedRef.current) {
          return;
        }

        if (!stateMerged && !fromCache) {
          stateMerged = true;
          const localState = loadLocalState();
          const hasLocalState = hasStoredLocalState();
          const mergeRes = mergeDailyStatesForSignIn({
            cloudState,
            cloudExists: exists,
            localState,
            hasLocalState,
          });
          const mergedRev = ++localRevisionRef.current;
          latestDailyStateRef.current = mergeRes.mergedState;
          setDailyState(mergeRes.mergedState);
          if (mergeRes.needsCloudSave) {
            dirtyTargetsRef.current.add('state/current');
            saveLocalState(mergeRes.mergedState);
            saveDailyState(user.uid, mergeRes.mergedState, exists)
              .then(() => {
                if (!cancelled) {
                  syncedRevisionRef.current = Math.max(syncedRevisionRef.current, mergedRev);
                  stateBlockedRef.current = false;
                  stateExistsRef.current = true;
                  setStateExistsInCloud(true);
                  if (localRevisionRef.current === mergedRev) {
                    dirtyTargetsRef.current.delete('state/current');
                    markTargetSynced('state/current');
                    clearLocalStateOnly();
                  }
                }
              })
              .catch((err) => {
                if (!cancelled) {
                  if (isPermissionDeniedSyncError(err)) {
                    stateBlockedRef.current = true;
                  }
                  reportTargetSyncError('state/current', err);
                }
              });
          } else {
            syncedRevisionRef.current = Math.max(syncedRevisionRef.current, mergedRev);
            if (!dirtyTargetsRef.current.has('state/current')) {
              clearLocalStateOnly();
            }
          }
          const extraArchive = mergeRes.archivedLocalRecord ?? mergeRes.archivedCloudRecord ?? null;
          if (extraArchive) {
            dirtyTargetsRef.current.add('records');
            saveArchivedRecordToCloud(user.uid, extraArchive)
              .then(() => {
                if (!cancelled) {
                  dirtyTargetsRef.current.delete('records');
                  markTargetSynced('records');
                }
              })
              .catch((err) => {
                if (!cancelled) {
                  reportTargetSyncError('records', err);
                }
              });
          }
          return;
        }

        // Never overwrite un-synced local edits or allow cache rollbacks to revert checkboxes.
        if (fromCache || localRevisionRef.current > syncedRevisionRef.current) {
          return;
        }

        if (exists && cloudState) {
          latestDailyStateRef.current = cloudState;
          setDailyState(cloudState);
        } else if (!exists) {
          const localFallback = loadLocalState();
          const fallbackRev = ++localRevisionRef.current;
          latestDailyStateRef.current = localFallback;
          setDailyState(localFallback);
          saveDailyState(user.uid, localFallback, false)
            .then(() => {
              if (!cancelled) {
                syncedRevisionRef.current = Math.max(syncedRevisionRef.current, fallbackRev);
                stateBlockedRef.current = false;
                markTargetSynced('state/current');
                stateExistsRef.current = true;
                setStateExistsInCloud(true);
                if (localRevisionRef.current === fallbackRev) {
                  clearLocalStateOnly();
                }
              }
            })
            .catch((err) => {
              if (!cancelled) {
                if (isPermissionDeniedSyncError(err)) {
                  stateBlockedRef.current = true;
                }
                reportTargetSyncError('state/current', err);
              }
            });
        }
      },
      (err) => {
        if (!cancelled) {
          if (isPermissionDeniedSyncError(err)) {
            stateBlockedRef.current = true;
          }
          reportTargetSyncError('state/current', err);
        }
      }
    );

    const unsubRecords = subscribeToRecords(
      user.uid,
      (cloudRecords, fromCache) => {
        if (cancelled) return;
        if (!fromCache) markTargetSynced('records');
        setRecords(cloudRecords);
        if (!recordsMerged && !fromCache) {
          recordsMerged = true;
          const missingRecords = findLocalRecordsMissingFromCloud(
            loadLocalRecords(),
            cloudRecords,
            365
          );
          if (missingRecords.length > 0) {
            Promise.all(
              missingRecords.map((rec) => saveArchivedRecordToCloud(user.uid, rec))
            )
              .then(() => {
                if (!cancelled) {
                  dirtyTargetsRef.current.delete('records');
                  clearLocalIfSynced('records', clearLocalRecordsCopy);
                }
              })
              .catch((err) => {
                if (!cancelled) reportTargetSyncError('records', err);
              });
          } else {
            dirtyTargetsRef.current.delete('records');
            clearLocalIfSynced('records', clearLocalRecordsCopy);
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setRecords((prev) => (prev.length > 0 ? prev : loadLocalRecords()));
          reportTargetSyncError('records', err);
        }
      }
    );

    const unsubTemplates = subscribeToTemplates(
      user.uid,
      (cloudTemplates, fromCache) => {
        if (cancelled) return;
        if (!fromCache) markTargetSynced('templates');
        setTemplates(cloudTemplates);
        if (!templatesMerged && !fromCache) {
          templatesMerged = true;
          const toSync = findLocalItemsToSyncToCloud(
            loadLocalTemplates(),
            cloudTemplates,
            LIMITS.MAX_TEMPLATES
          );
          if (toSync.length > 0) {
            Promise.all(
              toSync.map(({ item, existsInCloud }) =>
                saveTemplateToCloud(user.uid, item, existsInCloud)
              )
            )
              .then(() => {
                if (!cancelled) {
                  dirtyTargetsRef.current.delete('templates');
                  clearLocalIfSynced('templates', clearLocalTemplatesCopy);
                }
              })
              .catch((err) => {
                if (!cancelled) reportTargetSyncError('templates', err);
              });
          } else {
            clearLocalIfSynced('templates', clearLocalTemplatesCopy);
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setTemplates((prev) => (prev.length > 0 ? prev : loadLocalTemplates()));
          reportTargetSyncError('templates', err);
        }
      }
    );

    const unsubSchedule = subscribeToScheduleEvents(
      user.uid,
      (cloudEvents, fromCache) => {
        if (cancelled) return;
        if (!fromCache) markTargetSynced('schedule');
        setScheduleEvents(cloudEvents);
        if (!scheduleMerged && !fromCache) {
          scheduleMerged = true;
          const toSync = findLocalItemsToSyncToCloud(
            loadLocalSchedule(),
            cloudEvents,
            LIMITS.MAX_SCHEDULE_EVENTS
          );
          if (toSync.length > 0) {
            Promise.all(
              toSync.map(({ item, existsInCloud }) =>
                saveScheduleEventToCloud(user.uid, item, existsInCloud)
              )
            )
              .then(() => {
                if (!cancelled) {
                  dirtyTargetsRef.current.delete('schedule');
                  clearLocalIfSynced('schedule', clearLocalScheduleCopy);
                }
              })
              .catch((err) => {
                if (!cancelled) reportTargetSyncError('schedule', err);
              });
          } else {
            clearLocalIfSynced('schedule', clearLocalScheduleCopy);
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setScheduleEvents((prev) => (prev.length > 0 ? prev : loadLocalSchedule()));
          reportTargetSyncError('schedule', err);
        }
      }
    );

    const unsubMistakes = subscribeToMistakes(
      user.uid,
      (cloudMistakes, fromCache) => {
        if (cancelled) return;
        if (!fromCache) markTargetSynced('mistakes');
        setMistakes(cloudMistakes);
        if (!mistakesMerged && !fromCache) {
          mistakesMerged = true;
          const toSync = findLocalItemsToSyncToCloud(
            loadLocalMistakes(),
            cloudMistakes,
            LIMITS.MAX_MISTAKES
          );
          if (toSync.length > 0) {
            Promise.all(
              toSync.map(({ item, existsInCloud }) =>
                saveMistakeToCloud(user.uid, item, existsInCloud)
              )
            )
              .then(() => {
                if (!cancelled) {
                  dirtyTargetsRef.current.delete('mistakes');
                  clearLocalIfSynced('mistakes', clearLocalMistakesCopy);
                }
              })
              .catch((err) => {
                if (!cancelled) reportTargetSyncError('mistakes', err);
              });
          } else {
            clearLocalIfSynced('mistakes', clearLocalMistakesCopy);
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setMistakes((prev) => (prev.length > 0 ? prev : loadLocalMistakes()));
          reportTargetSyncError('mistakes', err);
        }
      }
    );

    const unsubOtherStuff = subscribeToOtherStuff(
      user.uid,
      (cloudOther, fromCache) => {
        if (cancelled) return;
        if (!fromCache) markTargetSynced('otherStuff');
        setOtherStuff(cloudOther);
        if (!otherStuffMerged && !fromCache) {
          otherStuffMerged = true;
          const toSync = findLocalItemsToSyncToCloud(
            loadLocalOtherStuff(),
            cloudOther,
            LIMITS.MAX_OTHER_STUFF
          );
          if (toSync.length > 0) {
            Promise.all(
              toSync.map(({ item, existsInCloud }) =>
                saveOtherStuffToCloud(user.uid, item, existsInCloud)
              )
            )
              .then(() => {
                if (!cancelled) {
                  dirtyTargetsRef.current.delete('otherStuff');
                  clearLocalIfSynced('otherStuff', clearLocalOtherStuffCopy);
                }
              })
              .catch((err) => {
                if (!cancelled) reportTargetSyncError('otherStuff', err);
              });
          } else {
            clearLocalIfSynced('otherStuff', clearLocalOtherStuffCopy);
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setOtherStuff((prev) => (prev.length > 0 ? prev : loadLocalOtherStuff()));
          reportTargetSyncError('otherStuff', err);
        }
      }
    );

    const unsubBacklog = subscribeToBacklogJobs(
      user.uid,
      (cloudJobs, fromCache) => {
        if (cancelled) return;
        if (!fromCache) markTargetSynced('backlog');
        setBacklogJobs(cloudJobs);
        if (!backlogMerged && !fromCache) {
          backlogMerged = true;
          const toSync = findLocalItemsToSyncToCloud(
            loadLocalBacklogJobs(),
            cloudJobs,
            LIMITS.MAX_BACKLOG_JOBS
          );
          if (toSync.length > 0) {
            Promise.all(
              toSync.map(({ item, existsInCloud }) =>
                saveBacklogJobToCloud(user.uid, item, existsInCloud)
              )
            )
              .then(() => {
                if (!cancelled) {
                  dirtyTargetsRef.current.delete('backlog');
                  clearLocalIfSynced('backlog', clearLocalBacklogCopy);
                }
              })
              .catch((err) => {
                if (!cancelled) reportTargetSyncError('backlog', err);
              });
          } else {
            clearLocalIfSynced('backlog', clearLocalBacklogCopy);
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setBacklogJobs((prev) => (prev.length > 0 ? prev : loadLocalBacklogJobs()));
          reportTargetSyncError('backlog', err);
        }
      }
    );

    const unsubQuestionMissions = subscribeToQuestionMissions(
      user.uid,
      (cloudMissions, fromCache) => {
        if (cancelled) return;
        if (!fromCache) markTargetSynced('questionMissions');
        setQuestionMissions(cloudMissions);
        if (!questionMissionsMerged && !fromCache) {
          questionMissionsMerged = true;
          const toSync = findLocalItemsToSyncToCloud(
            loadLocalQuestionMissions(),
            cloudMissions,
            QUESTION_MISSION_LIMITS.MAX_MISSIONS
          );
          if (toSync.length > 0) {
            Promise.all(
              toSync.map(({ item, existsInCloud }) =>
                saveQuestionMissionToCloud(user.uid, item, existsInCloud)
              )
            )
              .then(() => {
                if (!cancelled) {
                  dirtyTargetsRef.current.delete('questionMissions');
                  clearLocalIfSynced('questionMissions', clearLocalQuestionMissionsCopy);
                }
              })
              .catch((err) => {
                if (!cancelled) reportTargetSyncError('questionMissions', err);
              });
          } else {
            clearLocalIfSynced('questionMissions', clearLocalQuestionMissionsCopy);
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setQuestionMissions((prev) => (prev.length > 0 ? prev : loadLocalQuestionMissions()));
          reportTargetSyncError('questionMissions', err);
        }
      }
    );

    const unsubQuestionTemplates = subscribeToQuestionTemplates(
      user.uid,
      (cloudTemplates, fromCache) => {
        if (cancelled) return;
        if (!fromCache) markTargetSynced('questionTemplates');
        setQuestionTemplates(cloudTemplates);
        if (!questionTemplatesMerged && !fromCache) {
          questionTemplatesMerged = true;
          const toSync = findLocalItemsToSyncToCloud(
            loadLocalQuestionTemplates(),
            cloudTemplates,
            QUESTION_MISSION_LIMITS.MAX_TEMPLATES
          );
          if (toSync.length > 0) {
            Promise.all(
              toSync.map(({ item, existsInCloud }) =>
                saveQuestionTemplateToCloud(user.uid, item, existsInCloud)
              )
            )
              .then(() => {
                if (!cancelled) {
                  dirtyTargetsRef.current.delete('questionTemplates');
                  clearLocalIfSynced('questionTemplates', clearLocalQuestionTemplatesCopy);
                }
              })
              .catch((err) => {
                if (!cancelled) reportTargetSyncError('questionTemplates', err);
              });
          } else {
            clearLocalIfSynced('questionTemplates', clearLocalQuestionTemplatesCopy);
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setQuestionTemplates((prev) => (prev.length > 0 ? prev : loadLocalQuestionTemplates()));
          reportTargetSyncError('questionTemplates', err);
        }
      }
    );

    const unsubMistakeCoach = subscribeToMistakeCoachSummaries(
      user.uid,
      (cloudSummaries, fromCache) => {
        if (cancelled) return;
        if (!fromCache) markTargetSynced('mistakeCoachSummaries');
        setMistakeCoachSummaries(cloudSummaries);
        if (!mistakeCoachMerged && !fromCache) {
          mistakeCoachMerged = true;
          const toSync = findLocalItemsToSyncToCloud(
            loadLocalMistakeCoachSummaries(),
            cloudSummaries,
            MISTAKE_COACH_LIMITS.MAX_SUMMARIES
          );
          if (toSync.length > 0) {
            Promise.all(
              toSync.map(({ item, existsInCloud }) =>
                saveMistakeCoachSummaryToCloud(user.uid, item, existsInCloud)
              )
            )
              .then(() => {
                if (!cancelled) {
                  dirtyTargetsRef.current.delete('mistakeCoachSummaries');
                  clearLocalIfSynced('mistakeCoachSummaries', clearLocalMistakeCoachSummariesCopy);
                }
              })
              .catch((err) => {
                if (!cancelled) reportTargetSyncError('mistakeCoachSummaries', err);
              });
          } else {
            clearLocalIfSynced('mistakeCoachSummaries', clearLocalMistakeCoachSummariesCopy);
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setMistakeCoachSummaries((prev) =>
            prev.length > 0 ? prev : loadLocalMistakeCoachSummaries()
          );
          reportTargetSyncError('mistakeCoachSummaries', err);
        }
      }
    );

    const unsubMistakeCoachThreads = subscribeToMistakeCoachThreads(
      user.uid,
      (cloudThreads, fromCache) => {
        if (cancelled) return;
        if (!fromCache) markTargetSynced('mistakeCoachThreads');
        const localThreads = loadLocalCoachChatThreads();
        const combined =
          localThreads.length > 0
            ? mergeCoachChatThreads(localThreads, cloudThreads)
            : cloudThreads;
        setMistakeCoachThreads(combined);
        if (!mistakeCoachThreadsMerged && !fromCache) {
          mistakeCoachThreadsMerged = true;
          const cloudById = new Map(cloudThreads.map((t) => [t.id, t]));
          const toSync = combined.filter((t) => {
            const c = cloudById.get(t.id);
            return !c || t.updatedAtMs > c.updatedAtMs || t.messageCount > c.messageCount;
          });
          if (toSync.length > 0) {
            Promise.all(
              toSync.map((t) =>
                saveMistakeCoachThreadToCloud(user.uid, t, cloudById.has(t.id))
              )
            )
              .then(() => {
                if (!cancelled) {
                  dirtyTargetsRef.current.delete('mistakeCoachThreads');
                  clearLocalIfSynced('mistakeCoachThreads', clearLocalCoachChatThreadsCopy);
                }
              })
              .catch((err) => {
                if (!cancelled) reportTargetSyncError('mistakeCoachThreads', err);
              });
          } else {
            clearLocalIfSynced('mistakeCoachThreads', clearLocalCoachChatThreadsCopy);
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setMistakeCoachThreads((prev) =>
            prev.length > 0 ? prev : loadLocalCoachChatThreads()
          );
          reportTargetSyncError('mistakeCoachThreads', err);
        }
      }
    );

    const unsubPrefs = subscribeToUserPreferences(
      user.uid,
      (cloudPrefs, exists, fromCache) => {
        if (cancelled) return;
        prefsExistsRef.current = exists;
        if (!fromCache) {
          prefsBlockedRef.current = false;
          markTargetSynced('private/preferences');
        }

        if (!prefsMerged && !fromCache) {
          prefsMerged = true;
          if (!exists) {
            saveUserPreferences(
              user.uid,
              {
                selectedAvatarId: selectedAvatarIdRef.current,
                themeSurface: themeSurfaceRef.current ?? readStoredThemePreferences().surface,
                nextFocus: nextFocusRef.current,
                backlogPrefs: backlogPrefsRef.current,
                backlogSubjects: backlogSubjectsRef.current,
                missionTemplates: missionTemplatesRef.current,
                missionHistory: missionHistoryRef.current,
                otherStuffOrder: otherStuffOrderRef.current,
                studyViewPrefs: studyViewPrefsRef.current,
                coachChecklistState: coachChecklistStateRef.current,
                coachMemory: coachMemoryRef.current,
                sleepGoalMinutes: sleepGoalMinutesRef.current,
              },
              false
            )
              .then(() => {
                if (!cancelled) {
                  prefsExistsRef.current = true;
                  prefsBlockedRef.current = false;
                  markTargetSynced('private/preferences');
                }
              })
              .catch((err) => {
                if (!cancelled) {
                  if (isPermissionDeniedSyncError(err)) {
                    prefsBlockedRef.current = true;
                  }
                  reportTargetSyncError('private/preferences', err);
                }
              });
            return;
          }
        }

        if (exists && cloudPrefs) {
          if (cloudPrefs.selectedAvatarId !== null) {
            setSelectedAvatarId(cloudPrefs.selectedAvatarId);
            saveSelectedAvatarId(cloudPrefs.selectedAvatarId);
          }
          if (cloudPrefs.themeSurface) {
            themeSurfaceRef.current = cloudPrefs.themeSurface;
            applySyncedThemeSurface(cloudPrefs.themeSurface);
          }
          if (cloudPrefs.nextFocus.dateKey) {
            setNextFocus(cloudPrefs.nextFocus);
            saveLocalNextFocus(cloudPrefs.nextFocus);
          }
          if (cloudPrefs.backlogPrefs) {
            setBacklogPrefs(cloudPrefs.backlogPrefs);
            backlogPrefsRef.current = cloudPrefs.backlogPrefs;
            saveLocalBacklogPreferences(cloudPrefs.backlogPrefs);
          }
          if (cloudPrefs.backlogSubjects) {
            setBacklogSubjects(cloudPrefs.backlogSubjects);
            backlogSubjectsRef.current = cloudPrefs.backlogSubjects;
            saveLocalBacklogSubjectPreferences(cloudPrefs.backlogSubjects);
          }
          if (cloudPrefs.missionTemplates) {
            setMissionTemplates(cloudPrefs.missionTemplates);
            missionTemplatesRef.current = cloudPrefs.missionTemplates;
            saveLocalMissionTemplates(cloudPrefs.missionTemplates);
          }
          if (cloudPrefs.missionHistory) {
            setMissionHistory(cloudPrefs.missionHistory);
            missionHistoryRef.current = cloudPrefs.missionHistory;
            saveLocalMissionHistory(cloudPrefs.missionHistory);
          }
          if (cloudPrefs.otherStuffOrder && cloudPrefs.otherStuffOrder.length > 0) {
            setOtherStuffOrder(cloudPrefs.otherStuffOrder);
            otherStuffOrderRef.current = cloudPrefs.otherStuffOrder;
            saveLocalOtherStuffOrder(cloudPrefs.otherStuffOrder);
          } else if (!fromCache && !cloudPrefs.otherStuffOrder && otherStuffOrderRef.current.length > 0) {
            // One-time migration of legacy local-only item order into cloud preferences.
            saveUserPreferences(
              user.uid,
              {
                selectedAvatarId: selectedAvatarIdRef.current,
                themeSurface: themeSurfaceRef.current ?? readStoredThemePreferences().surface,
                nextFocus: nextFocusRef.current,
                backlogPrefs: backlogPrefsRef.current,
                backlogSubjects: backlogSubjectsRef.current,
                missionTemplates: missionTemplatesRef.current,
                missionHistory: missionHistoryRef.current,
                otherStuffOrder: otherStuffOrderRef.current,
                studyViewPrefs: studyViewPrefsRef.current,
                coachChecklistState: coachChecklistStateRef.current,
                coachMemory: coachMemoryRef.current,
                sleepGoalMinutes: sleepGoalMinutesRef.current,
              },
              true
            ).catch((err) => {
              if (!cancelled) {
                if (isPermissionDeniedSyncError(err)) {
                  prefsBlockedRef.current = true;
                }
                reportTargetSyncError('private/preferences', err);
              }
            });
          }
          if (cloudPrefs.studyViewPrefs) {
            setStudyViewPrefs(cloudPrefs.studyViewPrefs);
            studyViewPrefsRef.current = cloudPrefs.studyViewPrefs;
            saveLocalStudyViewPreferences(cloudPrefs.studyViewPrefs);
          }
          if (typeof cloudPrefs.sleepGoalMinutes === 'number') {
            const safeGoal = sanitizeSleepGoalMinutes(cloudPrefs.sleepGoalMinutes);
            setSleepGoalMinutes(safeGoal);
            sleepGoalMinutesRef.current = safeGoal;
            saveLocalSleepGoalMinutes(safeGoal);
          }
          if (cloudPrefs.coachChecklistState) {
            const activeDateKey = latestDailyStateRef.current.dateKey;
            const normalizedCoachState = sanitizeCoachDailyChecklistState(
              cloudPrefs.coachChecklistState,
              activeDateKey
            );
            setCoachChecklistState(normalizedCoachState);
            coachChecklistStateRef.current = normalizedCoachState;
            saveLocalCoachChecklistState(normalizedCoachState, activeDateKey);
          }
          if (cloudPrefs.coachMemory) {
            const mergedMemory = mergeCoachMemories(
              coachMemoryRef.current,
              cloudPrefs.coachMemory
            );
            setCoachMemory(mergedMemory);
            coachMemoryRef.current = mergedMemory;
            saveLocalCoachMemory(mergedMemory);
            if (!fromCache && mergedMemory.updatedAtMs > cloudPrefs.coachMemory.updatedAtMs) {
              saveUserPreferences(
                user.uid,
                {
                  selectedAvatarId: selectedAvatarIdRef.current,
                  themeSurface: themeSurfaceRef.current ?? readStoredThemePreferences().surface,
                  nextFocus: nextFocusRef.current,
                  backlogPrefs: backlogPrefsRef.current,
                  backlogSubjects: backlogSubjectsRef.current,
                  missionTemplates: missionTemplatesRef.current,
                  missionHistory: missionHistoryRef.current,
                  otherStuffOrder: otherStuffOrderRef.current,
                  studyViewPrefs: studyViewPrefsRef.current,
                  coachChecklistState: coachChecklistStateRef.current,
                  coachMemory: mergedMemory,
                  sleepGoalMinutes: sleepGoalMinutesRef.current,
                },
                true
              ).catch((err) => {
                if (!cancelled) {
                  if (isPermissionDeniedSyncError(err)) {
                    prefsBlockedRef.current = true;
                  }
                  reportTargetSyncError('private/preferences', err);
                }
              });
            }
          } else if (!fromCache && countCoachMemoryItems(coachMemoryRef.current) > 0) {
            // Preserve existing local Coach Memory into cloud preferences once after authoritative read.
            saveUserPreferences(
              user.uid,
              {
                selectedAvatarId: selectedAvatarIdRef.current,
                themeSurface: themeSurfaceRef.current ?? readStoredThemePreferences().surface,
                nextFocus: nextFocusRef.current,
                backlogPrefs: backlogPrefsRef.current,
                backlogSubjects: backlogSubjectsRef.current,
                missionTemplates: missionTemplatesRef.current,
                missionHistory: missionHistoryRef.current,
                otherStuffOrder: otherStuffOrderRef.current,
                studyViewPrefs: studyViewPrefsRef.current,
                coachChecklistState: coachChecklistStateRef.current,
                coachMemory: coachMemoryRef.current,
                sleepGoalMinutes: sleepGoalMinutesRef.current,
              },
              true
            ).catch((err) => {
              if (!cancelled) {
                if (isPermissionDeniedSyncError(err)) {
                  prefsBlockedRef.current = true;
                }
                reportTargetSyncError('private/preferences', err);
              }
            });
          }
        }
      },
      (err) => {
        if (!cancelled) {
          if (isPermissionDeniedSyncError(err)) {
            prefsBlockedRef.current = true;
          }
          reportTargetSyncError('private/preferences', err);
        }
      }
    );

    const unsubStopwatchLogs = subscribeToStopwatchLogs(
      user.uid,
      (cloudLogs, fromCache) => {
        if (cancelled) return;
        if (!fromCache) markTargetSynced('stopwatchLogs');
        const pendingClearedIds = loadPendingClearedStopwatchLogIds();
        const pendingClearedSet = new Set(pendingClearedIds);
        const maskedCloudLogs =
          pendingClearedSet.size > 0
            ? cloudLogs.map((entry) =>
                pendingClearedSet.has(entry.id) ? stripStopwatchLogFocus(entry) : entry
              )
            : cloudLogs;
        setStopwatchLogs(maskedCloudLogs);
        if (!stopwatchLogsMerged && !fromCache) {
          stopwatchLogsMerged = true;
          const localLogs =
            pendingClearedSet.size > 0
              ? loadLocalStopwatchLogs().map((entry) =>
                  pendingClearedSet.has(entry.id) ? stripStopwatchLogFocus(entry) : entry
                )
              : loadLocalStopwatchLogs();
          const missing = findLocalItemsMissingFromCloud(
            localLogs,
            cloudLogs,
            LIMITS.MAX_STOPWATCH_LOGS
          );
          if (missing.length > 0) {
            Promise.all(missing.map((entry) => saveStopwatchLogToCloud(user.uid, entry)))
              .then(() => {
                if (!cancelled) {
                  dirtyTargetsRef.current.delete('stopwatchLogs');
                  clearLocalIfSynced('stopwatchLogs', clearLocalStopwatchLogsCopy);
                }
              })
              .catch((err) => {
                if (!cancelled) reportTargetSyncError('stopwatchLogs', err);
              });
          } else {
            dirtyTargetsRef.current.delete('stopwatchLogs');
            clearLocalIfSynced('stopwatchLogs', clearLocalStopwatchLogsCopy);
          }
        }
        if (!fromCache && pendingClearedIds.length > 0) {
          const cloudById = new Map(cloudLogs.map((entry) => [entry.id, entry]));
          const localIdSet = new Set(loadLocalStopwatchLogs().map((entry) => entry.id));
          const resolvedIds: string[] = [];
          const toClearIds: string[] = [];
          for (const id of pendingClearedIds) {
            const cloudEntry = cloudById.get(id);
            if (!cloudEntry) {
              if (!localIdSet.has(id)) {
                resolvedIds.push(id);
              }
              continue;
            }
            if (!hasStopwatchLogFocusData(cloudEntry)) {
              resolvedIds.push(id);
            } else if (!attemptedClearedLogIds.has(id)) {
              attemptedClearedLogIds.add(id);
              toClearIds.push(id);
            }
          }
          if (resolvedIds.length > 0) {
            removePendingClearedStopwatchLogIds(resolvedIds);
          }
          for (const id of toClearIds) {
            void clearStopwatchLogFocusInCloud(user.uid, id)
              .then((cleared) => {
                if (cleared) {
                  removePendingClearedStopwatchLogIds([id]);
                }
              })
              .catch((err) => {
                if (!cancelled) reportTargetSyncError('stopwatchLogs', err);
              });
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setStopwatchLogs((prev) => (prev.length > 0 ? prev : loadLocalStopwatchLogs()));
          reportTargetSyncError('stopwatchLogs', err);
        }
      }
    );

    return () => {
      cancelled = true;
      unsubState();
      unsubRecords();
      unsubTemplates();
      unsubSchedule();
      unsubMistakes();
      unsubOtherStuff();
      unsubBacklog();
      unsubQuestionMissions();
      unsubQuestionTemplates();
      unsubMistakeCoach();
      unsubMistakeCoachThreads();
      unsubStopwatchLogs();
      unsubPrefs();
    };
  }, [clearLocalIfSynced, markTargetSynced, reportTargetSyncError, user, syncNonce]);

  const flushPendingNoteSave = useCallback(() => {
    if (noteDebounceRef.current) {
      clearTimeout(noteDebounceRef.current);
      noteDebounceRef.current = null;
      const pending = pendingCloudStateRef.current;
      pendingCloudStateRef.current = null;
      if (pending && user?.emailVerified && !stateBlockedRef.current) {
        const rev = localRevisionRef.current;
        saveDailyState(user.uid, pending, stateExistsRef.current)
          .then(() => {
            syncedRevisionRef.current = Math.max(syncedRevisionRef.current, rev);
            stateBlockedRef.current = false;
            markTargetSynced('state/current');
            stateExistsRef.current = true;
            setStateExistsInCloud(true);
          })
          .catch((err) => {
            if (isPermissionDeniedSyncError(err)) {
              stateBlockedRef.current = true;
            }
            saveLocalState(latestDailyStateRef.current);
            reportTargetSyncError('state/current', err);
          });
      }
    }
  }, [markTargetSynced, reportTargetSyncError, user]);

  useEffect(() => {
    return () => {
      if (noteDebounceRef.current) {
        clearTimeout(noteDebounceRef.current);
        noteDebounceRef.current = null;
      }
    };
  }, []);

  const persistState = useCallback(
    (nextState: DailyState, debounceCloud = false) => {
      const rev = ++localRevisionRef.current;
      latestDailyStateRef.current = nextState;
      setDailyState(nextState);
      // Always save locally right away so edits survive refreshes, offline mode, or blocked cloud rules.
      saveLocalState(nextState);
      if (!user || !user.emailVerified) {
        return;
      }

      if (noteDebounceRef.current) {
        clearTimeout(noteDebounceRef.current);
        noteDebounceRef.current = null;
      }

      if (stateBlockedRef.current) {
        pendingCloudStateRef.current = null;
        return;
      }

      const syncToCloud = () => {
        noteDebounceRef.current = null;
        pendingCloudStateRef.current = null;
        saveDailyState(user.uid, nextState, stateExistsRef.current)
          .then(() => {
            syncedRevisionRef.current = Math.max(syncedRevisionRef.current, rev);
            stateBlockedRef.current = false;
            markTargetSynced('state/current');
            stateExistsRef.current = true;
            setStateExistsInCloud(true);
            if (localRevisionRef.current === rev) {
              clearLocalStateOnly();
            }
          })
          .catch((err) => {
            if (isPermissionDeniedSyncError(err)) {
              stateBlockedRef.current = true;
            }
            saveLocalState(latestDailyStateRef.current);
            reportTargetSyncError('state/current', err);
          });
      };

      if (debounceCloud) {
        pendingCloudStateRef.current = nextState;
        noteDebounceRef.current = setTimeout(syncToCloud, 450);
      } else {
        pendingCloudStateRef.current = null;
        syncToCloud();
      }
    },
    [markTargetSynced, reportTargetSyncError, user]
  );

  const retryCloudSync = useCallback(() => {
    stateBlockedRef.current = false;
    prefsBlockedRef.current = false;
    blockedTargetsRef.current.clear();
    dirtyTargetsRef.current.clear();
    saveLocalState(latestDailyStateRef.current);
    setSyncError(null);
    setSyncNonce((n) => n + 1);
  }, []);

  const handleSignIn = useCallback(async () => {
    setSyncError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          const redirectCode = (redirectErr as { code?: string })?.code;
          setSyncError(
            `Sign-in could not be completed (${redirectCode ?? 'redirect failed'}). Your local offline tracker remains active.`
          );
          return;
        }
      }
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setSyncError(
          `Firebase blocked sign-in because "${host}" is not in Authorized Domains. Add it in Firebase Console → Authentication → Settings → Authorized domains.`
        );
        return;
      }
      setSyncError(
        `Sign-in could not be completed${code ? ` (${code})` : ''}. Your local offline tracker remains active.`
      );
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    flushPendingNoteSave();
    setSyncError(null);
    await signOut(auth);
  }, [flushPendingNoteSave]);

  return {
    user,
    authLoading,
    stateExistsInCloud,
    stateExistsRef,
    prefsExistsRef,
    cloudBlockedRef: stateBlockedRef,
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
    themeSurfaceRef,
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
  };
}
