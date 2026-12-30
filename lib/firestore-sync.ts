'use client';

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentSnapshot,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  buildLegacyRepairPayload,
  buildLegacyStopwatchFocusClearPayload,
  computeStableTimestampFallback,
} from './cloud-merge';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  computeDaySummary,
  createEmptyNextStudyFocus,
  createEmptySocialConnections,
  createInitialDailyState,
  LIMITS,
  MISTAKE_COACH_LIMITS,
  QUESTION_MISSION_LIMITS,
  sanitizeBacklogJob,
  sanitizeDailyMissionHistory,
  sanitizeDailyState,
  sanitizeFriendCount,
  sanitizeMissionRoutineTemplates,
  sanitizeCoachDailyChecklistState,
  sanitizeMistakeCoachId,
  sanitizeMistakeCoachSummary,
  sanitizeMistakeEntry,
  sanitizeDayNote,
  sanitizeNote,
  sanitizeOtherStuffItem,
  sanitizeOtherStuffOrder,
  sanitizeQuestionId,
  sanitizeQuestionMission,
  sanitizeQuestionTemplate,
  sanitizeRetainedTaskTimers,
  sanitizeScheduleEvent,
  sanitizeSleepEntry,
  sanitizeSleepGoalMinutes,
  sanitizeStopwatchLogEntry,
  sanitizeStudyTasks,
  sanitizeStudyTemplate,
  sanitizeText,
  sanitizeTimerEpochMs,
  sortBacklogJobs,
  sortQuestionMissions,
  type BacklogJob,
  type CoachDailyChecklistState,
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
} from './daily-tracker';
import { normalizeSurfaceId, type SurfaceThemeId } from './themes';
import {
  sanitizeStudyViewPreferences,
  type StudyViewPreferences,
} from './study-view-prefs';
import {
  sanitizeCoachMemory,
  type CoachMemory,
} from './coach-memory';
import {
  COACH_THREAD_LIMITS,
  compactCoachChatThreadForCloud,
  sanitizeCoachChatThread,
  type MistakeCoachChatThread,
} from './coach-chat-history';

const RECORDS_QUERY_LIMIT = 500;

function isNotFoundError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = err instanceof Error ? err.message : String(err);
  return code === 'not-found' || msg.includes('No document to update');
}

function isPermissionDeniedError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    code === 'permission-denied' ||
    msg.includes('Missing or insufficient permissions') ||
    msg.includes('PERMISSION_DENIED')
  );
}

function isValidFirestoreTimestamp(value: unknown): boolean {
  return Boolean(
    value &&
      typeof value === 'object' &&
      typeof (value as { toMillis?: unknown }).toMillis === 'function'
  );
}

function isOfflineReadError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('offline')
  );
}

async function readDocServerOrCache(
  ref: ReturnType<typeof doc>
): Promise<{ snap: DocumentSnapshot; source: 'server' | 'cache' }> {
  try {
    return { snap: await getDocFromServer(ref), source: 'server' };
  } catch (err) {
    if (isOfflineReadError(err)) {
      return { snap: await getDoc(ref), source: 'cache' };
    }
    throw err;
  }
}

async function tryRefreshAuthTokenOnce(): Promise<boolean> {
  const current = auth.currentUser;
  if (!current) return false;
  try {
    await current.getIdToken(true);
    return true;
  } catch {
    return false;
  }
}

async function diagnoseGenericRuleIssues(
  uid: string,
  ref: ReturnType<typeof doc>,
  payload?: unknown
): Promise<string> {
  let tokenInfo = 'token:none';
  if (auth.currentUser) {
    try {
      const tokenRes = await auth.currentUser.getIdTokenResult();
      const claimVerified = tokenRes.claims?.email_verified === true;
      const claimSubMatch =
        typeof tokenRes.claims?.user_id === 'string'
          ? tokenRes.claims.user_id === uid
          : tokenRes.claims?.sub === uid;
      tokenInfo = `token:{verified:${claimVerified},uidMatch:${claimSubMatch},provider:${String(tokenRes.signInProvider ?? 'unknown')}}`;
    } catch (tokErr) {
      tokenInfo = `token:err=${tokErr instanceof Error ? tokErr.message : String(tokErr)}`;
    }
  }

  let existingInfo = 'server:unchecked';
  try {
    const { snap, source } = await readDocServerOrCache(ref);
    if (!snap.exists()) {
      existingInfo = `${source}:MISSING`;
    } else {
      const raw = snap.data() ?? {};
      const ownerOk = raw.ownerId === uid;
      const createdAtTsOk = isValidFirestoreTimestamp(raw.createdAt);
      const updatedAtTsOk = isValidFirestoreTimestamp(raw.updatedAt);
      const rawKeys = Object.keys(raw).sort().join(',');
      existingInfo = `${source}:ownerOk=${ownerOk},createdAtTs=${createdAtTsOk},updatedAtTs=${updatedAtTsOk},keys=${rawKeys}`;
    }
  } catch (readErr) {
    existingInfo = `server:readErr=${readErr instanceof Error ? readErr.message : String(readErr)}`;
  }

  let payloadBytes = -1;
  if (payload !== undefined) {
    try {
      payloadBytes = new TextEncoder().encode(JSON.stringify(payload)).length;
    } catch {
      payloadBytes = -1;
    }
  }

  return `${payloadBytes >= 0 ? `bytes=${payloadBytes}, ` : ''}${tokenInfo}, ${existingInfo}`;
}

async function handleDiagnosedWriteError(
  error: unknown,
  uid: string,
  ref: ReturnType<typeof doc>,
  path: string,
  operationType: OperationType,
  payload?: unknown
): Promise<never> {
  if (isPermissionDeniedError(error)) {
    const detail = await diagnoseGenericRuleIssues(uid, ref, payload);
    const baseMsg = error instanceof Error ? error.message : String(error);
    handleFirestoreError(new Error(`${baseMsg} | Detail: ${detail}`), operationType, path);
  }
  handleFirestoreError(error, operationType, path);
}

async function writeOwnedDocument(
  ref: ReturnType<typeof doc>,
  uid: string,
  createFields: Record<string, unknown>,
  updateFields: Record<string, unknown>,
  existsInCloud: boolean
): Promise<void> {
  const createPayload = {
    ownerId: uid,
    ...createFields,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const updatePayload = {
    ...updateFields,
    updatedAt: serverTimestamp(),
  };

  const repairLegacyDocument = async (
    raw: Record<string, unknown>,
    hasValidCreatedAt: boolean
  ): Promise<void> => {
    const repairPayload = buildLegacyRepairPayload({
      existingData: raw,
      uid,
      createFields,
      hasValidCreatedAt,
      serverNow: serverTimestamp(),
    });
    try {
      await updateDoc(ref, repairPayload);
    } catch (repairErr) {
      if (isNotFoundError(repairErr)) {
        await setDoc(ref, createPayload);
        return;
      }
      throw repairErr;
    }
  };

  if (existsInCloud) {
    try {
      await updateDoc(ref, updatePayload);
      return;
    } catch (updateErr) {
      if (isNotFoundError(updateErr)) {
        await setDoc(ref, createPayload);
        return;
      }
      if (isPermissionDeniedError(updateErr)) {
        const refreshed = await tryRefreshAuthTokenOnce();
        if (refreshed) {
          try {
            await updateDoc(ref, updatePayload);
            return;
          } catch (retryErr) {
            if (isNotFoundError(retryErr)) {
              await setDoc(ref, createPayload);
              return;
            }
            if (!isPermissionDeniedError(retryErr)) {
              throw retryErr;
            }
          }
        }
        const { snap } = await readDocServerOrCache(ref);
        if (!snap.exists()) {
          await setDoc(ref, createPayload);
          return;
        }
        const raw = snap.data() ?? {};
        const hasValidCreatedAt = isValidFirestoreTimestamp(raw.createdAt);
        if (!raw.ownerId || !hasValidCreatedAt) {
          await repairLegacyDocument(raw, hasValidCreatedAt);
          return;
        }
      }
      throw updateErr;
    }
  }

  const { snap: existingSnap } = await readDocServerOrCache(ref);
  if (existingSnap.exists()) {
    const raw = existingSnap.data() ?? {};
    const hasValidCreatedAt = isValidFirestoreTimestamp(raw.createdAt);
    if (!raw.ownerId || !hasValidCreatedAt) {
      await repairLegacyDocument(raw, hasValidCreatedAt);
      return;
    }
    await updateDoc(ref, updatePayload);
    return;
  }
  await setDoc(ref, createPayload);
}

function serializeDailyStatePayload(uid: string, state: DailyState) {
  const clean = sanitizeDailyState(state);
  return {
    ownerId: uid,
    dayLabel: clean.dayLabel,
    dateKey: clean.dateKey,
    studyTasks: clean.studyTasks,
    retainedTaskTimers: clean.retainedTaskTimers ?? [],
    sharedElapsedStartedAt: clean.sharedElapsedStartedAt ?? 0,
    sharedElapsedStoppedAt: clean.sharedElapsedStoppedAt ?? 0,
    prayers: clean.prayers,
    physicalActivity: clean.physicalActivity,
    reviewVideo: clean.reviewVideo,
    socialConnections: clean.socialConnections,
    // Always write explicit sleep map so clearing today's sleep removes stale cloud values across devices.
    sleep: clean.sleep ?? { bedtime: '', wakeTime: '', note: '' },
    dayNote: clean.dayNote,
  };
}

function serializeRecordCreatePayload(uid: string, archivedRecord: DailyRecord) {
  const exactCount = sanitizeFriendCount(
    archivedRecord.friendsTalkedCount ?? (archivedRecord.friendsTalkedDone ? 5 : 0)
  );
  const cleanArchiveState = sanitizeDailyState({
    dayLabel: archivedRecord.dayLabel,
    dateKey: archivedRecord.dateKey,
    studyTasks: archivedRecord.studyTasks,
    retainedTaskTimers: archivedRecord.retainedTaskTimers,
    prayers: archivedRecord.prayers,
    physicalActivity: {
      completed: archivedRecord.physicalDone,
      note: archivedRecord.physicalNote,
    },
    reviewVideo: {
      completed: archivedRecord.videoDone,
      note: archivedRecord.videoNote,
    },
    socialConnections: {
      talkedFiveFriends: {
        completed: archivedRecord.friendsTalkedDone,
        note: archivedRecord.friendsTalkedNote,
        count: exactCount,
      },
      calledFriend: {
        completed: archivedRecord.friendsCalledDone,
        note: archivedRecord.friendsCalledNote,
      },
    },
    ...(archivedRecord.sleep ? { sleep: archivedRecord.sleep } : {}),
    dayNote: archivedRecord.dayNote,
  });
  const summary = computeDaySummary(cleanArchiveState);

  return {
    ownerId: uid,
    dayLabel: cleanArchiveState.dayLabel,
    dateKey: cleanArchiveState.dateKey,
    studyCompleted: summary.studyCompleted,
    studyTotal: summary.studyTotal,
    prayersCompleted: summary.prayersCompleted,
    prayersTotal: 5,
    physicalDone: summary.physicalDone,
    videoDone: summary.videoDone,
    friendsTalkedDone: summary.friendsTalkedDone,
    friendsTalkedCount: exactCount,
    friendsCalledDone: summary.friendsCalledDone,
    overallScore: summary.overallScore,
    studyTasks: cleanArchiveState.studyTasks,
    ...(cleanArchiveState.retainedTaskTimers && cleanArchiveState.retainedTaskTimers.length > 0
      ? { retainedTaskTimers: cleanArchiveState.retainedTaskTimers }
      : {}),
    prayers: cleanArchiveState.prayers,
    physicalNote: sanitizeNote(cleanArchiveState.physicalActivity.note, LIMITS.MAX_NOTE_LEN),
    videoNote: sanitizeNote(cleanArchiveState.reviewVideo.note, LIMITS.MAX_NOTE_LEN),
    friendsTalkedNote: sanitizeNote(
      cleanArchiveState.socialConnections.talkedFiveFriends.note,
      LIMITS.MAX_NOTE_LEN
    ),
    friendsCalledNote: sanitizeNote(
      cleanArchiveState.socialConnections.calledFriend.note,
      LIMITS.MAX_NOTE_LEN
    ),
    ...(cleanArchiveState.sleep ? { sleep: cleanArchiveState.sleep } : {}),
    dayNote: sanitizeDayNote(cleanArchiveState.dayNote),
    archivedAt: serverTimestamp(),
  };
}

export interface CloudUserPreferences {
  selectedAvatarId: string | null;
  themeSurface: SurfaceThemeId | null;
  nextFocus: NextStudyFocusState;
  backlogPrefs?: {
    autoLoadScheduledBacklog: boolean;
    unlinkBacklogOnTaskDelete: boolean;
    paceTargetDateKey?: string;
    paceIncludeBonus?: boolean;
    customWorkKinds?: string[];
    dismissedScheduleJobIds?: string[];
  };
  backlogSubjects?: {
    hiddenSubjects: string[];
    customSubjects: string[];
  };
  missionTemplates?: MissionRoutineTemplate[];
  missionHistory?: DailyMissionHistoryEntry[];
  otherStuffOrder?: string[];
  studyViewPrefs?: StudyViewPreferences;
  coachChecklistState?: CoachDailyChecklistState;
  coachMemory?: CoachMemory;
  sleepGoalMinutes?: number;
}

export async function upsertUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}/private/profile`;
  const ref = doc(db, 'users', user.uid, 'private', 'profile');
  const displayName = sanitizeText(user.displayName ?? 'Ruvo User', 120) || 'Ruvo User';
  const email = sanitizeText(user.email ?? '', 200);
  const mutableFields = { displayName, email };

  try {
    const writeProfile = async () => {
      const { snap } = await readDocServerOrCache(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: user.uid,
          displayName,
          email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const raw = snap.data() ?? {};
        const hasValidCreatedAt = isValidFirestoreTimestamp(raw.createdAt);
        if (!raw.ownerId || !hasValidCreatedAt) {
          await setDoc(ref, {
            ownerId: user.uid,
            displayName,
            email,
            createdAt: hasValidCreatedAt ? raw.createdAt : serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            displayName,
            email,
            updatedAt: serverTimestamp(),
          });
        }
      }
    };

    try {
      await writeProfile();
    } catch (err) {
      if (isPermissionDeniedError(err) && (await tryRefreshAuthTokenOnce())) {
        await writeProfile();
        return;
      }
      throw err;
    }
  } catch (error) {
    await handleDiagnosedWriteError(error, user.uid, ref, path, OperationType.WRITE, mutableFields);
  }
}

export function subscribeToUserPreferences(
  uid: string,
  onData: (prefs: CloudUserPreferences | null, exists: boolean, fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/private/preferences`;
  const ref = doc(db, 'users', uid, 'private', 'preferences');

  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null, false, snapshot.metadata.fromCache);
        return;
      }
      const raw = snapshot.data();
      const rawAvatar =
        typeof raw.selectedAvatarId === 'string' && raw.selectedAvatarId.trim()
          ? raw.selectedAvatarId.trim().slice(0, 64)
          : null;
      const rawSurface =
        typeof raw.themeSurface === 'string' ? normalizeSurfaceId(raw.themeSurface) : null;
      const rawFocus =
        raw.nextFocus && typeof raw.nextFocus === 'object'
          ? (raw.nextFocus as Partial<NextStudyFocusState>)
          : undefined;
      const dateKey =
        rawFocus?.dateKey && LIMITS.DATE_KEY_REGEX.test(rawFocus.dateKey)
          ? rawFocus.dateKey
          : '';
      const nextFocus: NextStudyFocusState = dateKey
        ? {
            dateKey,
            activeTaskId:
              typeof rawFocus?.activeTaskId === 'string' && rawFocus.activeTaskId
                ? rawFocus.activeTaskId.slice(0, LIMITS.MAX_TASK_ID_LEN)
                : null,
            activeSubtaskId:
              typeof rawFocus?.activeSubtaskId === 'string' && rawFocus.activeSubtaskId
                ? rawFocus.activeSubtaskId.slice(0, LIMITS.MAX_TASK_ID_LEN)
                : null,
            dismissedTaskIds: Array.isArray(rawFocus?.dismissedTaskIds)
              ? rawFocus.dismissedTaskIds
                  .filter((id): id is string => typeof id === 'string' && id.length > 0)
                  .slice(0, LIMITS.MAX_STUDY_TASKS)
              : [],
          }
        : createEmptyNextStudyFocus('');

      const rawBacklogPrefs =
        raw.backlogPrefs && typeof raw.backlogPrefs === 'object'
          ? (raw.backlogPrefs as Record<string, unknown>)
          : null;
      const backlogPrefs = rawBacklogPrefs
        ? {
            autoLoadScheduledBacklog:
              typeof rawBacklogPrefs.autoLoadScheduledBacklog === 'boolean'
                ? rawBacklogPrefs.autoLoadScheduledBacklog
                : true,
            unlinkBacklogOnTaskDelete:
              typeof rawBacklogPrefs.unlinkBacklogOnTaskDelete === 'boolean'
                ? rawBacklogPrefs.unlinkBacklogOnTaskDelete
                : true,
            paceTargetDateKey:
              typeof rawBacklogPrefs.paceTargetDateKey === 'string' &&
              LIMITS.DATE_KEY_REGEX.test(rawBacklogPrefs.paceTargetDateKey.trim())
                ? rawBacklogPrefs.paceTargetDateKey.trim()
                : '',
            paceIncludeBonus: Boolean(rawBacklogPrefs.paceIncludeBonus),
            customWorkKinds: Array.isArray(rawBacklogPrefs.customWorkKinds)
              ? Array.from(
                  new Set(
                    rawBacklogPrefs.customWorkKinds
                      .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
                      .map((k) => k.trim().slice(0, 48))
                  )
                ).slice(0, 40)
              : [],
            dismissedScheduleJobIds: Array.isArray(rawBacklogPrefs.dismissedScheduleJobIds)
              ? Array.from(
                  new Set(
                    rawBacklogPrefs.dismissedScheduleJobIds
                      .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                      .map((id) => id.trim().slice(0, 128))
                  )
                ).slice(-200)
              : [],
          }
        : undefined;

      const rawBacklogSubjects =
        raw.backlogSubjects && typeof raw.backlogSubjects === 'object'
          ? (raw.backlogSubjects as Record<string, unknown>)
          : null;
      const backlogSubjects = rawBacklogSubjects
        ? {
            hiddenSubjects: Array.isArray(rawBacklogSubjects.hiddenSubjects)
              ? Array.from(
                  new Set(
                    rawBacklogSubjects.hiddenSubjects
                      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                      .map((s) => s.trim().slice(0, LIMITS.MAX_SUBJECT_LEN))
                  )
                ).slice(0, 100)
              : [],
            customSubjects: Array.isArray(rawBacklogSubjects.customSubjects)
              ? Array.from(
                  new Set(
                    rawBacklogSubjects.customSubjects
                      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                      .map((s) => s.trim().slice(0, LIMITS.MAX_SUBJECT_LEN))
                  )
                ).slice(0, 100)
              : [],
          }
        : undefined;

      const missionTemplates = Array.isArray(raw.missionTemplates)
        ? sanitizeMissionRoutineTemplates(raw.missionTemplates as Partial<MissionRoutineTemplate>[])
        : undefined;

      const missionHistory = Array.isArray(raw.missionHistory)
        ? sanitizeDailyMissionHistory(raw.missionHistory as Partial<DailyMissionHistoryEntry>[])
        : undefined;

      const otherStuffOrder = Array.isArray(raw.otherStuffOrder)
        ? sanitizeOtherStuffOrder(raw.otherStuffOrder)
        : undefined;

      const studyViewPrefs =
        raw.studyViewPrefs && typeof raw.studyViewPrefs === 'object'
          ? sanitizeStudyViewPreferences(raw.studyViewPrefs)
          : undefined;

      const coachChecklistState =
        raw.coachChecklistState && typeof raw.coachChecklistState === 'object'
          ? sanitizeCoachDailyChecklistState(raw.coachChecklistState, '')
          : undefined;

      const coachMemory =
        raw.coachMemory && typeof raw.coachMemory === 'object'
          ? sanitizeCoachMemory(raw.coachMemory)
          : undefined;

      const sleepGoalMinutes =
        typeof raw.sleepGoalMinutes === 'number' && Number.isFinite(raw.sleepGoalMinutes)
          ? sanitizeSleepGoalMinutes(raw.sleepGoalMinutes)
          : undefined;

      onData(
        {
          selectedAvatarId: rawAvatar,
          themeSurface: rawSurface,
          nextFocus,
          ...(backlogPrefs ? { backlogPrefs } : {}),
          ...(backlogSubjects ? { backlogSubjects } : {}),
          ...(missionTemplates ? { missionTemplates } : {}),
          ...(missionHistory ? { missionHistory } : {}),
          ...(otherStuffOrder ? { otherStuffOrder } : {}),
          ...(studyViewPrefs ? { studyViewPrefs } : {}),
          ...(coachChecklistState ? { coachChecklistState } : {}),
          ...(coachMemory ? { coachMemory } : {}),
          ...(sleepGoalMinutes !== undefined ? { sleepGoalMinutes } : {}),
        },
        true,
        snapshot.metadata.fromCache
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveUserPreferences(
  uid: string,
  prefs: CloudUserPreferences,
  existsInCloud: boolean
): Promise<void> {
  const path = `users/${uid}/private/preferences`;
  const ref = doc(db, 'users', uid, 'private', 'preferences');
  const normalizedSurface = normalizeSurfaceId(prefs.themeSurface) ?? '';
  const mutableFields: Record<string, unknown> = {
    selectedAvatarId: prefs.selectedAvatarId ? prefs.selectedAvatarId.slice(0, 64) : '',
    themeSurface: normalizedSurface,
    nextFocus: {
      dateKey:
        prefs.nextFocus.dateKey && LIMITS.DATE_KEY_REGEX.test(prefs.nextFocus.dateKey)
          ? prefs.nextFocus.dateKey
          : '',
      activeTaskId: prefs.nextFocus.activeTaskId
        ? prefs.nextFocus.activeTaskId.slice(0, LIMITS.MAX_TASK_ID_LEN)
        : '',
      activeSubtaskId: prefs.nextFocus.activeSubtaskId
        ? prefs.nextFocus.activeSubtaskId.slice(0, LIMITS.MAX_TASK_ID_LEN)
        : '',
      dismissedTaskIds: (prefs.nextFocus.dismissedTaskIds ?? [])
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
        .slice(0, LIMITS.MAX_STUDY_TASKS),
    },
  };

  if (prefs.backlogPrefs) {
    mutableFields.backlogPrefs = {
      autoLoadScheduledBacklog: Boolean(prefs.backlogPrefs.autoLoadScheduledBacklog),
      unlinkBacklogOnTaskDelete: Boolean(prefs.backlogPrefs.unlinkBacklogOnTaskDelete),
      paceTargetDateKey:
        typeof prefs.backlogPrefs.paceTargetDateKey === 'string' &&
        LIMITS.DATE_KEY_REGEX.test(prefs.backlogPrefs.paceTargetDateKey.trim())
          ? prefs.backlogPrefs.paceTargetDateKey.trim()
          : '',
      paceIncludeBonus: Boolean(prefs.backlogPrefs.paceIncludeBonus),
      customWorkKinds: Array.isArray(prefs.backlogPrefs.customWorkKinds)
        ? Array.from(
            new Set(
              prefs.backlogPrefs.customWorkKinds
                .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
                .map((k) => k.trim().slice(0, 48))
            )
          ).slice(0, 40)
        : [],
      dismissedScheduleJobIds: Array.isArray(prefs.backlogPrefs.dismissedScheduleJobIds)
        ? Array.from(
            new Set(
              prefs.backlogPrefs.dismissedScheduleJobIds
                .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                .map((id) => id.trim().slice(0, 128))
            )
          ).slice(-200)
        : [],
    };
  }
  if (prefs.backlogSubjects) {
    mutableFields.backlogSubjects = {
      hiddenSubjects: Array.from(new Set(prefs.backlogSubjects.hiddenSubjects)).slice(0, 100),
      customSubjects: Array.from(new Set(prefs.backlogSubjects.customSubjects)).slice(0, 100),
    };
  }
  if (prefs.missionTemplates) {
    mutableFields.missionTemplates = sanitizeMissionRoutineTemplates(prefs.missionTemplates).slice(
      0,
      40
    );
  }
  if (prefs.missionHistory) {
    mutableFields.missionHistory = sanitizeDailyMissionHistory(prefs.missionHistory).slice(-365);
  }
  if (prefs.otherStuffOrder) {
    mutableFields.otherStuffOrder = sanitizeOtherStuffOrder(prefs.otherStuffOrder);
  }
  if (prefs.studyViewPrefs) {
    mutableFields.studyViewPrefs = sanitizeStudyViewPreferences(prefs.studyViewPrefs);
  }
  if (prefs.coachChecklistState) {
    mutableFields.coachChecklistState = sanitizeCoachDailyChecklistState(
      prefs.coachChecklistState,
      prefs.coachChecklistState.dateKey
    );
  }
  if (prefs.coachMemory) {
    mutableFields.coachMemory = sanitizeCoachMemory(prefs.coachMemory);
  }
  if (typeof prefs.sleepGoalMinutes === 'number' && Number.isFinite(prefs.sleepGoalMinutes)) {
    mutableFields.sleepGoalMinutes = sanitizeSleepGoalMinutes(prefs.sleepGoalMinutes);
  }

  try {
    await writeOwnedDocument(ref, uid, mutableFields, mutableFields, existsInCloud);
  } catch (error) {
    await handleDiagnosedWriteError(error, uid, ref, path, OperationType.WRITE, mutableFields);
  }
}

export function subscribeToDailyState(
  uid: string,
  onData: (state: DailyState | null, exists: boolean, fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/state/current`;
  const ref = doc(db, 'users', uid, 'state', 'current');

  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null, false, snapshot.metadata.fromCache);
        return;
      }
      const raw = snapshot.data();
      const parsed = sanitizeDailyState({
        dayLabel: String(raw.dayLabel ?? ''),
        dateKey: String(raw.dateKey ?? ''),
        studyTasks: Array.isArray(raw.studyTasks) ? raw.studyTasks : [],
        retainedTaskTimers: Array.isArray(raw.retainedTaskTimers)
          ? raw.retainedTaskTimers
          : undefined,
        sharedElapsedStartedAt: sanitizeTimerEpochMs(raw.sharedElapsedStartedAt),
        sharedElapsedStoppedAt: sanitizeTimerEpochMs(raw.sharedElapsedStoppedAt),
        prayers: raw.prayers ?? createInitialDailyState().prayers,
        physicalActivity: raw.physicalActivity ?? { completed: false, note: '' },
        reviewVideo: raw.reviewVideo ?? { completed: false, note: '' },
        socialConnections: raw.socialConnections ?? createEmptySocialConnections(),
        sleep: sanitizeSleepEntry(raw.sleep),
        dayNote: String(raw.dayNote ?? ''),
      });
      onData(parsed, true, snapshot.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

async function diagnoseDailyStateRuleIssues(
  uid: string,
  ref: ReturnType<typeof doc>,
  payload: ReturnType<typeof serializeDailyStatePayload>
): Promise<string> {
  const issues: string[] = [];
  const isValidId = (s: unknown) =>
    typeof s === 'string' && s.length >= 1 && s.length <= 128 && /^[a-zA-Z0-9_\-]+$/.test(s);
  const utf8Len = (s: unknown) =>
    typeof s === 'string' ? new TextEncoder().encode(s).length : -1;
  const isNumInRange = (v: unknown, min: number, max: number, gt = false) =>
    typeof v === 'number' && Number.isFinite(v) && (gt ? v > min : v >= min) && v <= max;
  const checkMapKeys = (
    label: string,
    obj: unknown,
    required: string[],
    allowed: string[],
    strictAllowed = true
  ) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      issues.push(`${label} not map`);
      return false;
    }
    const keys = Object.keys(obj as Record<string, unknown>);
    for (const r of required) {
      if (!keys.includes(r)) issues.push(`${label} missing "${r}"`);
    }
    if (strictAllowed) {
      for (const k of keys) {
        if (!allowed.includes(k)) issues.push(`${label} extra "${k}"`);
      }
    }
    return true;
  };

  if (!isValidId(uid)) issues.push(`invalid uid`);
  if (typeof payload.dayLabel !== 'string' || utf8Len(payload.dayLabel) > 1024) {
    issues.push(`dayLabel bytes=${utf8Len(payload.dayLabel)}`);
  }
  if (typeof payload.dateKey !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(payload.dateKey)) {
    issues.push(`dateKey="${String(payload.dateKey)}"`);
  }
  if (typeof payload.dayNote !== 'string' || utf8Len(payload.dayNote) > 100000) {
    issues.push(`dayNote bytes=${utf8Len(payload.dayNote)}`);
  }

  // Prayers (required keys only; extra optional keys allowed by rules)
  if (checkMapKeys('prayers', payload.prayers, ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'], ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'], false)) {
    for (const k of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const) {
      if (typeof payload.prayers[k] !== 'boolean') issues.push(`prayers.${k} not bool`);
    }
  }
  // Habits
  if (checkMapKeys('physicalActivity', payload.physicalActivity, ['completed', 'note'], ['completed', 'note'], false)) {
    if (typeof payload.physicalActivity.completed !== 'boolean') issues.push('physicalActivity.completed');
    if (typeof payload.physicalActivity.note !== 'string' || utf8Len(payload.physicalActivity.note) > 2000) {
      issues.push(`physicalActivity.note bytes=${utf8Len(payload.physicalActivity.note)}`);
    }
  }
  if (checkMapKeys('reviewVideo', payload.reviewVideo, ['completed', 'note'], ['completed', 'note'], false)) {
    if (typeof payload.reviewVideo.completed !== 'boolean') issues.push('reviewVideo.completed');
    if (typeof payload.reviewVideo.note !== 'string' || utf8Len(payload.reviewVideo.note) > 2000) {
      issues.push(`reviewVideo.note bytes=${utf8Len(payload.reviewVideo.note)}`);
    }
  }
  // Social
  if (checkMapKeys('socialConnections', payload.socialConnections, ['talkedFiveFriends', 'calledFriend'], ['talkedFiveFriends', 'calledFriend'], false)) {
    const t5 = payload.socialConnections.talkedFiveFriends;
    if (checkMapKeys('talkedFiveFriends', t5, ['completed', 'note'], ['completed', 'note', 'count'], false)) {
      if (typeof t5.completed !== 'boolean') issues.push('talkedFiveFriends.completed');
      if (typeof t5.note !== 'string' || utf8Len(t5.note) > 2000) {
        issues.push(`talkedFiveFriends.note bytes=${utf8Len(t5.note)}`);
      }
      if (t5.count !== undefined && (typeof t5.count !== 'number' || !Number.isFinite(t5.count) || t5.count < 0)) {
        issues.push(`talkedFiveFriends.count=${String(t5.count)}`);
      }
    }
    const cf = payload.socialConnections.calledFriend;
    if (checkMapKeys('calledFriend', cf, ['completed', 'note'], ['completed', 'note'], false)) {
      if (typeof cf.completed !== 'boolean') issues.push('calledFriend.completed');
      if (typeof cf.note !== 'string' || utf8Len(cf.note) > 2000) {
        issues.push(`calledFriend.note bytes=${utf8Len(cf.note)}`);
      }
    }
  }

  if (!Array.isArray(payload.studyTasks)) {
    issues.push(`studyTasks not array`);
  } else {
    if (payload.studyTasks.length > 250) {
      issues.push(`studyTasks.length=${payload.studyTasks.length}>250`);
    }
    const t0 = payload.studyTasks[0];
    if (t0) {
      checkMapKeys('tasks[0]', t0, ['id', 'title', 'completed'], [], false);
      if (typeof t0.id !== 'string' || t0.id.length < 1 || t0.id.length > 128) issues.push(`tasks[0].id="${String(t0.id)}"`);
      if (typeof t0.title !== 'string' || utf8Len(t0.title) > 1000) issues.push(`tasks[0].title bytes=${utf8Len(t0.title)}`);
      if (typeof t0.completed !== 'boolean') issues.push(`tasks[0].completed`);
      if (t0.focusSplits !== undefined && (!Array.isArray(t0.focusSplits) || t0.focusSplits.length > 500)) {
        issues.push(`tasks[0].focusSplits len=${Array.isArray(t0.focusSplits) ? t0.focusSplits.length : -1}`);
      }
      if (t0.focusSplitLabels !== undefined && (!Array.isArray(t0.focusSplitLabels) || t0.focusSplitLabels.length > 500)) {
        issues.push(`tasks[0].focusSplitLabels len`);
      }
    }
  }

  if (
    payload.sharedElapsedStartedAt !== undefined &&
    !isNumInRange(payload.sharedElapsedStartedAt, 0, Number.MAX_SAFE_INTEGER)
  ) {
    issues.push(`sharedElapsedStartedAt=${String(payload.sharedElapsedStartedAt)}`);
  }
  if (
    payload.sharedElapsedStoppedAt !== undefined &&
    !isNumInRange(payload.sharedElapsedStoppedAt, 0, Number.MAX_SAFE_INTEGER)
  ) {
    issues.push(`sharedElapsedStoppedAt=${String(payload.sharedElapsedStoppedAt)}`);
  }
  if (Array.isArray(payload.retainedTaskTimers) && payload.retainedTaskTimers.length > 250) {
    issues.push(`retainedTaskTimers.length=${payload.retainedTaskTimers.length}>250`);
  }

  let tokenInfo = 'token:none';
  if (auth.currentUser) {
    try {
      const tokenRes = await auth.currentUser.getIdTokenResult();
      const claimVerified = tokenRes.claims?.email_verified === true;
      const claimSubMatch =
        typeof tokenRes.claims?.user_id === 'string'
          ? tokenRes.claims.user_id === uid
          : tokenRes.claims?.sub === uid;
      tokenInfo = `token:{verified:${claimVerified},uidMatch:${claimSubMatch},provider:${String(tokenRes.signInProvider ?? 'unknown')}}`;
    } catch (tokErr) {
      tokenInfo = `token:err=${tokErr instanceof Error ? tokErr.message : String(tokErr)}`;
    }
  }

  let existingInfo = 'server:unchecked';
  try {
    const { snap, source } = await readDocServerOrCache(ref);
    if (!snap.exists()) {
      existingInfo = `${source}:MISSING`;
    } else {
      const raw = snap.data() ?? {};
      const rawKeys = Object.keys(raw).sort().join(',');
      const allowedTop = new Set([
        'ownerId', 'dayLabel', 'dateKey', 'studyTasks', 'retainedTaskTimers',
        'sharedElapsedStartedAt', 'sharedElapsedStoppedAt', 'prayers',
        'physicalActivity', 'reviewVideo', 'socialConnections', 'dayNote', 'createdAt', 'updatedAt',
      ]);
      const extraKeys = Object.keys(raw).filter((k) => !allowedTop.has(k));
      const ownerOk = raw.ownerId === uid;
      const createdAtTsOk = isValidFirestoreTimestamp(raw.createdAt);
      const updatedAtTsOk = isValidFirestoreTimestamp(raw.updatedAt);
      existingInfo = `${source}:ownerOk=${ownerOk},createdAtTs=${createdAtTsOk},updatedAtTs=${updatedAtTsOk}${extraKeys.length ? `,extra=[${extraKeys.join(',')}]` : ''},keys=${rawKeys}`;
    }
  } catch (readErr) {
    existingInfo = `server:readErr=${readErr instanceof Error ? readErr.message : String(readErr)}`;
  }

  let payloadBytes = -1;
  try {
    payloadBytes = new TextEncoder().encode(JSON.stringify(payload)).length;
  } catch {
    payloadBytes = -1;
  }

  if (issues.length > 0) {
    return `Local check failed: ${issues.join(', ')} (bytes=${payloadBytes}) | ${tokenInfo} | ${existingInfo}`;
  }
  const t0 = payload.studyTasks[0];
  const r0 = payload.retainedTaskTimers?.[0];
  const t0Vals = t0
    ? `t0={started:${String(t0.timerStartedAt)},acc:${String(t0.focusAccumulatedSec)},resumed:${String(t0.focusResumedAt)},finished:${String(t0.timerFinishedAt)},ckpt:${String(t0.focusCheckpointSec)},splits:${Array.isArray(t0.focusSplits) ? `${t0.focusSplits.length}(s0=${String(t0.focusSplits[0])})` : '-'}}`
    : 't0=none';
  const r0Vals = r0
    ? `r0={started:${String(r0.timerStartedAt)},finished:${String(r0.timerFinishedAt)},focused:${String(r0.focusedSec)},deleted:${String(r0.deletedAtMs)},titleBytes:${utf8Len(r0.taskTitle)},subjBytes:${utf8Len(r0.subject)}}`
    : 'r0=none';
  const retCount = Array.isArray(payload.retainedTaskTimers) ? payload.retainedTaskTimers.length : 0;
  return `ALL local checks passed (bytes=${payloadBytes},tasks=${payload.studyTasks.length},retained=${retCount},dateKey=${payload.dateKey},dayLabelBytes=${utf8Len(payload.dayLabel)},dayNoteBytes=${utf8Len(payload.dayNote)},sharedStart=${String(payload.sharedElapsedStartedAt)},sharedStop=${String(payload.sharedElapsedStoppedAt)}); ${t0Vals}, ${r0Vals}, ${tokenInfo}, ${existingInfo}`;
}

export async function saveDailyState(
  uid: string,
  state: DailyState,
  existsInCloud: boolean
): Promise<void> {
  const path = `users/${uid}/state/current`;
  const ref = doc(db, 'users', uid, 'state', 'current');
  const payload = serializeDailyStatePayload(uid, state);
  const mutableFields = {
    dayLabel: payload.dayLabel,
    dateKey: payload.dateKey,
    studyTasks: payload.studyTasks,
    retainedTaskTimers: payload.retainedTaskTimers,
    sharedElapsedStartedAt: payload.sharedElapsedStartedAt,
    sharedElapsedStoppedAt: payload.sharedElapsedStoppedAt,
    prayers: payload.prayers,
    physicalActivity: payload.physicalActivity,
    reviewVideo: payload.reviewVideo,
    socialConnections: payload.socialConnections,
    dayNote: payload.dayNote,
  };

  try {
    await writeOwnedDocument(ref, uid, mutableFields, mutableFields, existsInCloud);
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      const detail = await diagnoseDailyStateRuleIssues(uid, ref, payload);
      const baseMsg = error instanceof Error ? error.message : String(error);
      handleFirestoreError(
        new Error(`${baseMsg} | Detail: existsInCloud=${existsInCloud}, ${detail}`),
        OperationType.WRITE,
        path
      );
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeToRecords(
  uid: string,
  onData: (records: DailyRecord[], fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/records`;
  const q = query(
    collection(db, 'users', uid, 'records'),
    where('ownerId', '==', uid),
    limit(RECORDS_QUERY_LIMIT)
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const list: DailyRecord[] = snapshot.docs.map((d) => {
        const raw = d.data();
        const ts = raw.archivedAt as Timestamp | undefined;
        const archivedAtMs =
          ts && typeof ts.toMillis === 'function'
            ? ts.toMillis()
            : computeStableTimestampFallback(d.id);
        const friendsTalkedDone = Boolean(raw.friendsTalkedDone);
        const friendsTalkedCount =
          typeof raw.friendsTalkedCount === 'number'
            ? sanitizeFriendCount(raw.friendsTalkedCount)
            : friendsTalkedDone
            ? 5
            : 0;
        return {
          id: d.id,
          dayLabel: String(raw.dayLabel ?? ''),
          dateKey: String(raw.dateKey ?? ''),
          studyCompleted: Number(raw.studyCompleted ?? 0),
          studyTotal: Number(raw.studyTotal ?? 0),
          prayersCompleted: Number(raw.prayersCompleted ?? 0),
          prayersTotal: Number(raw.prayersTotal ?? 5),
          physicalDone: Boolean(raw.physicalDone),
          videoDone: Boolean(raw.videoDone),
          friendsTalkedDone,
          friendsTalkedCount,
          friendsCalledDone: Boolean(raw.friendsCalledDone),
          overallScore: Number(raw.overallScore ?? 0),
          studyTasks: sanitizeStudyTasks(Array.isArray(raw.studyTasks) ? raw.studyTasks : []),
          ...(() => {
            const retained = sanitizeRetainedTaskTimers(
              Array.isArray(raw.retainedTaskTimers) ? raw.retainedTaskTimers : []
            );
            return retained.length > 0 ? { retainedTaskTimers: retained } : {};
          })(),
          prayers: raw.prayers ?? createInitialDailyState().prayers,
          physicalNote: String(raw.physicalNote ?? ''),
          videoNote: String(raw.videoNote ?? ''),
          friendsTalkedNote: String(raw.friendsTalkedNote ?? ''),
          friendsCalledNote: String(raw.friendsCalledNote ?? ''),
          ...(() => {
            const sleep = sanitizeSleepEntry(raw.sleep);
            return sleep ? { sleep } : {};
          })(),
          dayNote: String(raw.dayNote ?? ''),
          archivedAtMs,
        };
      });
      list.sort((a, b) => {
        if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
        return a.archivedAtMs - b.archivedAtMs;
      });
      onData(list, snapshot.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveArchivedRecordToCloud(
  uid: string,
  archivedRecord: DailyRecord
): Promise<void> {
  const safeRecordId =
    archivedRecord.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128) ||
    `rec_${Date.now()}`;
  const recordPath = `users/${uid}/records/${safeRecordId}`;
  const recordRef = doc(db, 'users', uid, 'records', safeRecordId);
  const payload = serializeRecordCreatePayload(uid, archivedRecord);
  try {
    const writeRecord = async () => {
      const { snap: existing } = await readDocServerOrCache(recordRef);
      if (existing.exists()) {
        return;
      }
      await setDoc(recordRef, payload);
    };

    try {
      await writeRecord();
    } catch (err) {
      if (isPermissionDeniedError(err) && (await tryRefreshAuthTokenOnce())) {
        await writeRecord();
        return;
      }
      throw err;
    }
  } catch (error) {
    await handleDiagnosedWriteError(error, uid, recordRef, recordPath, OperationType.WRITE, {
      ...payload,
      archivedAt: 'serverTimestamp',
    });
  }
}

export async function archiveDayAtomic(
  uid: string,
  archivedRecord: DailyRecord,
  nextDayState: DailyState,
  stateExistsInCloud: boolean
): Promise<void> {
  const safeRecordId =
    archivedRecord.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128) ||
    `rec_${Date.now()}`;
  const recordPath = `users/${uid}/records/${safeRecordId}`;
  const statePath = `users/${uid}/state/current`;
  const stateRef = doc(db, 'users', uid, 'state', 'current');
  const recordRef = doc(db, 'users', uid, 'records', safeRecordId);

  const nextPayload = serializeDailyStatePayload(uid, nextDayState);

  const commitArchiveBatch = async () => {
    const { snap: stateSnap } = await readDocServerOrCache(stateRef);
    const stateRaw = stateSnap.exists() ? (stateSnap.data() ?? null) : null;
    const hasValidCreatedAt = isValidFirestoreTimestamp(stateRaw?.createdAt);
    const canUpdateExistingState = Boolean(
      stateSnap.exists() && stateRaw?.ownerId && hasValidCreatedAt
    );
    const { snap: recordSnap } = await readDocServerOrCache(recordRef);
    const batch = writeBatch(db);
    if (!recordSnap.exists()) {
      batch.set(recordRef, serializeRecordCreatePayload(uid, archivedRecord));
    }

    if (!canUpdateExistingState) {
      batch.set(stateRef, {
        ...nextPayload,
        createdAt: hasValidCreatedAt ? stateRaw?.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(stateRef, {
        dayLabel: nextPayload.dayLabel,
        dateKey: nextPayload.dateKey,
        studyTasks: nextPayload.studyTasks,
        retainedTaskTimers: nextPayload.retainedTaskTimers,
        sharedElapsedStartedAt: nextPayload.sharedElapsedStartedAt,
        sharedElapsedStoppedAt: nextPayload.sharedElapsedStoppedAt,
        prayers: nextPayload.prayers,
        physicalActivity: nextPayload.physicalActivity,
        reviewVideo: nextPayload.reviewVideo,
        socialConnections: nextPayload.socialConnections,
        dayNote: nextPayload.dayNote,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  };

  try {
    await commitArchiveBatch();
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      const refreshed = await tryRefreshAuthTokenOnce();
      if (refreshed) {
        try {
          await commitArchiveBatch();
          return;
        } catch (retryError) {
          if (!isPermissionDeniedError(retryError)) {
            handleFirestoreError(retryError, OperationType.WRITE, `${recordPath} + ${statePath}`);
          }
        }
      }
      const detail = await diagnoseDailyStateRuleIssues(uid, stateRef, nextPayload);
      const baseMsg = error instanceof Error ? error.message : String(error);
      handleFirestoreError(
        new Error(`${baseMsg} | Detail: archive=true, stateExistsInCloud=${stateExistsInCloud}, ${detail}`),
        OperationType.WRITE,
        `${recordPath} + ${statePath}`
      );
    }
    handleFirestoreError(error, OperationType.WRITE, `${recordPath} + ${statePath}`);
  }
}

export async function deleteArchivedRecord(uid: string, recordId: string): Promise<void> {
  const safeId = recordId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  const path = `users/${uid}/records/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'records', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToTemplates(
  uid: string,
  onData: (templates: StudyTemplate[], fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/templates`;
  const q = query(
    collection(db, 'users', uid, 'templates'),
    where('ownerId', '==', uid),
    limit(LIMITS.MAX_TEMPLATES)
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const list: StudyTemplate[] = [];
      for (const d of snapshot.docs) {
        const raw = d.data();
        const ts = raw.updatedAt as Timestamp | undefined;
        const updatedAtMs =
          ts && typeof ts.toMillis === 'function'
            ? ts.toMillis()
            : computeStableTimestampFallback(d.id);
        const parsed = sanitizeStudyTemplate(
          {
            id: d.id,
            name: String(raw.name ?? ''),
            subject: String(raw.subject ?? ''),
            steps: Array.isArray(raw.steps) ? raw.steps.map(String) : [],
            stepPlannedMinutes: Array.isArray(raw.stepPlannedMinutes)
              ? raw.stepPlannedMinutes.map((n: unknown) => Number(n ?? 0))
              : undefined,
            updatedAtMs,
          },
          d.id
        );
        if (parsed) {
          list.push(parsed);
        }
      }
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list, snapshot.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveTemplateToCloud(
  uid: string,
  template: StudyTemplate,
  existsInCloud: boolean
): Promise<void> {
  const clean = sanitizeStudyTemplate(template, template.id);
  if (!clean) return;
  const safeId = clean.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128) || `tpl_${Date.now()}`;
  const path = `users/${uid}/templates/${safeId}`;
  const ref = doc(db, 'users', uid, 'templates', safeId);

  const createFields: Record<string, unknown> = {
    name: clean.name,
    subject: clean.subject,
    steps: clean.steps,
  };
  if (clean.stepPlannedMinutes && clean.stepPlannedMinutes.length > 0) {
    createFields.stepPlannedMinutes = clean.stepPlannedMinutes;
  }

  const updateFields = {
    name: clean.name,
    subject: clean.subject,
    steps: clean.steps,
    stepPlannedMinutes: clean.stepPlannedMinutes ?? [],
  };

  try {
    await writeOwnedDocument(ref, uid, createFields, updateFields, existsInCloud);
  } catch (error) {
    await handleDiagnosedWriteError(error, uid, ref, path, OperationType.WRITE, updateFields);
  }
}

export async function deleteTemplateFromCloud(uid: string, templateId: string): Promise<void> {
  const safeId = templateId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safeId) return;
  const path = `users/${uid}/templates/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'templates', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToScheduleEvents(
  uid: string,
  onData: (events: WeeklyScheduleEvent[], fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/schedule`;
  const q = query(
    collection(db, 'users', uid, 'schedule'),
    where('ownerId', '==', uid),
    limit(LIMITS.MAX_SCHEDULE_EVENTS)
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const list: WeeklyScheduleEvent[] = [];
      for (const d of snapshot.docs) {
        const raw = d.data();
        const ts = raw.updatedAt as Timestamp | undefined;
        const updatedAtMs =
          ts && typeof ts.toMillis === 'function'
            ? ts.toMillis()
            : computeStableTimestampFallback(d.id);
        const parsed = sanitizeScheduleEvent(
          {
            id: d.id,
            title: String(raw.title ?? ''),
            subject: String(raw.subject ?? ''),
            recurrence: raw.recurrence === 'once' ? 'once' : 'weekly',
            dayOfWeek: Number(raw.dayOfWeek ?? 0),
            dateKey: String(raw.dateKey ?? ''),
            startTime: String(raw.startTime ?? ''),
            endTime: String(raw.endTime ?? ''),
            priority:
              raw.priority === 'high' || raw.priority === 'low' ? raw.priority : 'medium',
            note: String(raw.note ?? ''),
            overrides: raw.overrides,
            backlogRules: Array.isArray(raw.backlogRules) ? raw.backlogRules : undefined,
            updatedAtMs,
          },
          d.id
        );
        if (parsed) {
          list.push(parsed);
        }
      }
      onData(list, snapshot.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveScheduleEventToCloud(
  uid: string,
  event: WeeklyScheduleEvent,
  existsInCloud: boolean
): Promise<void> {
  const clean = sanitizeScheduleEvent(event, event.id);
  if (!clean) return;
  const safeId = clean.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128) || `evt_${Date.now()}`;
  const path = `users/${uid}/schedule/${safeId}`;
  const ref = doc(db, 'users', uid, 'schedule', safeId);

  const basePayload = {
    title: clean.title,
    subject: clean.subject,
    recurrence: clean.recurrence,
    dayOfWeek: clean.dayOfWeek,
    dateKey: clean.dateKey ?? '',
    startTime: clean.startTime,
    endTime: clean.endTime ?? '',
    priority: clean.priority,
    note: clean.note ?? '',
  };

  const createFields = {
    ...basePayload,
    ...(clean.overrides ? { overrides: clean.overrides } : {}),
    ...(clean.backlogRules && clean.backlogRules.length > 0
      ? { backlogRules: clean.backlogRules }
      : {}),
  };

  const updateFields = {
    ...basePayload,
    overrides: clean.overrides ?? {},
    backlogRules: clean.backlogRules ?? [],
  };

  try {
    await writeOwnedDocument(ref, uid, createFields, updateFields, existsInCloud);
  } catch (error) {
    await handleDiagnosedWriteError(error, uid, ref, path, OperationType.WRITE, updateFields);
  }
}

export async function deleteScheduleEventFromCloud(uid: string, eventId: string): Promise<void> {
  const safeId = eventId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safeId) return;
  const path = `users/${uid}/schedule/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'schedule', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToMistakes(
  uid: string,
  onData: (mistakes: MistakeEntry[], fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/mistakes`;
  const q = query(
    collection(db, 'users', uid, 'mistakes'),
    where('ownerId', '==', uid),
    limit(LIMITS.MAX_MISTAKES)
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const list: MistakeEntry[] = [];
      for (const d of snapshot.docs) {
        const raw = d.data();
        const tsCreated = raw.createdAt as Timestamp | undefined;
        const tsUpdated = raw.updatedAt as Timestamp | undefined;
        const fallbackMs = computeStableTimestampFallback(d.id);
        const createdAtMs =
          typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
            ? raw.createdAtMs
            : tsCreated && typeof tsCreated.toMillis === 'function'
              ? tsCreated.toMillis()
              : fallbackMs;
        const updatedAtMs =
          typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
            ? raw.updatedAtMs
            : tsUpdated && typeof tsUpdated.toMillis === 'function'
              ? tsUpdated.toMillis()
              : createdAtMs;

        const parsed = sanitizeMistakeEntry(
          {
            id: d.id,
            dateKey: String(raw.dateKey ?? ''),
            category: raw.category,
            subject: typeof raw.subject === 'string' && raw.subject.trim() ? raw.subject : undefined,
            mistake: String(raw.mistake ?? ''),
            lesson: String(raw.lesson ?? ''),
            avoidRepeat: String(raw.avoidRepeat ?? ''),
            resolved: Boolean(raw.resolved),
            createdAtMs,
            updatedAtMs,
          },
          d.id
        );
        if (parsed) {
          list.push(parsed);
        }
      }
      list.sort((a, b) => {
        if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
        return b.createdAtMs - a.createdAtMs;
      });
      onData(list, snapshot.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveMistakeToCloud(
  uid: string,
  entry: MistakeEntry,
  existsInCloud: boolean
): Promise<void> {
  const clean = sanitizeMistakeEntry(entry, entry.id);
  if (!clean) return;
  const safeId = clean.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128) || `mst_${Date.now()}`;
  const path = `users/${uid}/mistakes/${safeId}`;
  const ref = doc(db, 'users', uid, 'mistakes', safeId);

  const mutableFields = {
    dateKey: clean.dateKey,
    category: clean.category,
    subject: clean.subject ?? '',
    mistake: clean.mistake,
    lesson: clean.lesson,
    avoidRepeat: clean.avoidRepeat,
    resolved: Boolean(clean.resolved),
    updatedAtMs: clean.updatedAtMs,
  };

  const createFields = {
    ...mutableFields,
    createdAtMs: clean.createdAtMs,
  };

  try {
    await writeOwnedDocument(ref, uid, createFields, mutableFields, existsInCloud);
  } catch (error) {
    await handleDiagnosedWriteError(error, uid, ref, path, OperationType.WRITE, mutableFields);
  }
}

export async function deleteMistakeFromCloud(uid: string, mistakeId: string): Promise<void> {
  const safeId = mistakeId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safeId) return;
  const path = `users/${uid}/mistakes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'mistakes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToOtherStuff(
  uid: string,
  onData: (items: OtherStuffItem[], fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/otherStuff`;
  const q = query(
    collection(db, 'users', uid, 'otherStuff'),
    where('ownerId', '==', uid),
    limit(LIMITS.MAX_OTHER_STUFF)
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const list: OtherStuffItem[] = [];
      for (const d of snapshot.docs) {
        const raw = d.data();
        const tsCreated = raw.createdAt as Timestamp | undefined;
        const tsUpdated = raw.updatedAt as Timestamp | undefined;
        const fallbackMs = computeStableTimestampFallback(d.id);
        const createdAtMs =
          typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
            ? raw.createdAtMs
            : tsCreated && typeof tsCreated.toMillis === 'function'
              ? tsCreated.toMillis()
              : fallbackMs;
        const updatedAtMs =
          typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
            ? raw.updatedAtMs
            : tsUpdated && typeof tsUpdated.toMillis === 'function'
              ? tsUpdated.toMillis()
              : createdAtMs;

        const parsed = sanitizeOtherStuffItem(
          {
            id: d.id,
            title: String(raw.title ?? ''),
            description: String(raw.description ?? ''),
            completed: Boolean(raw.completed),
            priority: raw.priority,
            dateKey: String(raw.dateKey ?? ''),
            subject: String(raw.subject ?? ''),
            ...(typeof raw.isRoutine === 'boolean' ? { isRoutine: raw.isRoutine } : {}),
            startTime: String(raw.startTime ?? ''),
            endTime: String(raw.endTime ?? ''),
            fromCalendar: Boolean(raw.fromCalendar),
            sourceCalendarEventId: String(raw.sourceCalendarEventId ?? ''),
            createdAtMs,
            updatedAtMs,
          },
          d.id
        );
        if (parsed) {
          list.push(parsed);
        }
      }
      const prioRank: Record<OtherStuffItem['priority'], number> = {
        high: 0,
        medium: 1,
        low: 2,
        none: 3,
      };
      list.sort((a, b) => {
        if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
        if (prioRank[a.priority] !== prioRank[b.priority]) {
          return prioRank[a.priority] - prioRank[b.priority];
        }
        return b.createdAtMs - a.createdAtMs;
      });
      onData(list, snapshot.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveOtherStuffToCloud(
  uid: string,
  item: OtherStuffItem,
  existsInCloud: boolean
): Promise<void> {
  const clean = sanitizeOtherStuffItem(item, item.id);
  if (!clean) return;
  const safeId = clean.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128) || `oth_${Date.now()}`;
  const path = `users/${uid}/otherStuff/${safeId}`;
  const ref = doc(db, 'users', uid, 'otherStuff', safeId);

  const mutableFields: Record<string, unknown> = {
    title: clean.title,
    description: clean.description ?? '',
    completed: Boolean(clean.completed),
    priority: clean.priority,
    dateKey: clean.dateKey,
    subject: clean.subject ?? '',
    startTime: clean.startTime ?? '',
    endTime: clean.endTime ?? '',
    fromCalendar: Boolean(clean.fromCalendar),
    sourceCalendarEventId: clean.sourceCalendarEventId ?? '',
    updatedAtMs: clean.updatedAtMs,
  };
  if (typeof clean.isRoutine === 'boolean') {
    mutableFields.isRoutine = clean.isRoutine;
  }

  const createFields = {
    ...mutableFields,
    createdAtMs: clean.createdAtMs,
  };

  try {
    await writeOwnedDocument(ref, uid, createFields, mutableFields, existsInCloud);
  } catch (error) {
    await handleDiagnosedWriteError(error, uid, ref, path, OperationType.WRITE, mutableFields);
  }
}

export async function deleteOtherStuffFromCloud(uid: string, itemId: string): Promise<void> {
  const safeId = itemId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safeId) return;
  const path = `users/${uid}/otherStuff/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'otherStuff', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncOtherStuffChangesToCloud(
  uid: string,
  updatedItems: ReadonlyArray<OtherStuffItem>,
  deletedItemIds: ReadonlyArray<string>
): Promise<void> {
  const tasks: Promise<void>[] = [];
  for (const item of updatedItems) {
    tasks.push(saveOtherStuffToCloud(uid, item, true));
  }
  for (const id of deletedItemIds) {
    tasks.push(deleteOtherStuffFromCloud(uid, id));
  }
  if (tasks.length === 0) return;
  await Promise.all(tasks);
}

export function subscribeToStopwatchLogs(
  uid: string,
  onData: (logs: StopwatchLogEntry[], fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/stopwatchLogs`;
  const q = query(
    collection(db, 'users', uid, 'stopwatchLogs'),
    where('ownerId', '==', uid),
    limit(LIMITS.MAX_STOPWATCH_LOGS)
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const list: StopwatchLogEntry[] = [];
      for (const d of snapshot.docs) {
        const raw = d.data();
        const tsCreated = raw.createdAt as Timestamp | undefined;
        const fallbackMs = computeStableTimestampFallback(d.id);
        const recordedAtMs =
          typeof raw.recordedAtMs === 'number' && Number.isFinite(raw.recordedAtMs)
            ? raw.recordedAtMs
            : tsCreated && typeof tsCreated.toMillis === 'function'
              ? tsCreated.toMillis()
              : fallbackMs;

        const parsed = sanitizeStopwatchLogEntry(
          {
            id: d.id,
            dateKey: String(raw.dateKey ?? ''),
            recordedAtMs,
            action: raw.action,
            taskId: String(raw.taskId ?? ''),
            taskTitle: String(raw.taskTitle ?? ''),
            subject: String(raw.subject ?? ''),
            subtaskTitle:
              typeof raw.subtaskTitle === 'string' && raw.subtaskTitle.trim()
                ? raw.subtaskTitle
                : undefined,
            splitName:
              typeof raw.splitName === 'string' && raw.splitName.trim()
                ? raw.splitName
                : undefined,
            focusedSec: Number(raw.focusedSec ?? 0),
            elapsedSec: Number(raw.elapsedSec ?? 0),
            splitSec: Number(raw.splitSec ?? 0),
            loggedMinutes: Number(raw.loggedMinutes ?? 0),
            splits: Array.isArray(raw.splits) ? raw.splits.map((n: unknown) => Number(n ?? 0)) : [],
            splitLabels: Array.isArray(raw.splitLabels)
              ? raw.splitLabels.map((l: unknown) => (typeof l === 'string' ? l : ''))
              : undefined,
          },
          d.id
        );
        if (parsed) {
          list.push(parsed);
        }
      }
      list.sort((a, b) => {
        if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
        return b.recordedAtMs - a.recordedAtMs;
      });
      onData(list, snapshot.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveStopwatchLogToCloud(
  uid: string,
  entry: StopwatchLogEntry
): Promise<void> {
  const clean = sanitizeStopwatchLogEntry(entry, entry.id);
  if (!clean) return;
  const safeId =
    clean.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128) || `swlog_${Date.now()}`;
  const path = `users/${uid}/stopwatchLogs/${safeId}`;
  const ref = doc(db, 'users', uid, 'stopwatchLogs', safeId);

  const payload = {
    ownerId: uid,
    dateKey: clean.dateKey,
    recordedAtMs: clean.recordedAtMs,
    action: clean.action,
    taskId: clean.taskId,
    taskTitle: clean.taskTitle,
    subject: clean.subject,
    subtaskTitle: clean.subtaskTitle ?? '',
    ...(clean.splitName ? { splitName: clean.splitName } : {}),
    focusedSec: clean.focusedSec,
    elapsedSec: clean.elapsedSec,
    splitSec: clean.splitSec ?? 0,
    loggedMinutes: clean.loggedMinutes ?? 0,
    splits: clean.splits ?? [],
    ...(clean.splitLabels && clean.splitLabels.some(Boolean)
      ? { splitLabels: clean.splitLabels }
      : {}),
  };

  try {
    const writeLog = async () => {
      const { snap: existing } = await readDocServerOrCache(ref);
      if (existing.exists()) {
        return;
      }
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    };

    try {
      await writeLog();
    } catch (err) {
      if (isPermissionDeniedError(err) && (await tryRefreshAuthTokenOnce())) {
        await writeLog();
        return;
      }
      throw err;
    }
  } catch (error) {
    await handleDiagnosedWriteError(error, uid, ref, path, OperationType.WRITE, payload);
  }
}

export async function clearStopwatchLogFocusInCloud(
  uid: string,
  logId: string,
  options?: { clearSplitMeta?: boolean }
): Promise<boolean> {
  const safeId = logId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safeId) return true;
  const path = `users/${uid}/stopwatchLogs/${safeId}`;
  const ref = doc(db, 'users', uid, 'stopwatchLogs', safeId);
  const updatePayload = {
    focusedSec: 0,
    splitSec: 0,
    loggedMinutes: 0,
    splits: [],
    ...(options?.clearSplitMeta ? { splitName: '', splitLabels: [] } : {}),
  };

  const tryRepairLegacyLog = async (): Promise<boolean | 'not-legacy'> => {
    const { snap } = await readDocServerOrCache(ref);
    if (!snap.exists()) {
      return false;
    }
    const raw = snap.data() ?? {};
    const hasValidCreatedAt = isValidFirestoreTimestamp(raw.createdAt);
    if (raw.ownerId && hasValidCreatedAt) {
      return 'not-legacy';
    }
    const repairPayload = buildLegacyStopwatchFocusClearPayload({
      existingData: raw,
      uid,
      clearSplitMeta: options?.clearSplitMeta,
      hasValidCreatedAt,
      serverNow: serverTimestamp(),
    });
    try {
      await updateDoc(ref, repairPayload);
      return true;
    } catch (repairErr) {
      if (isNotFoundError(repairErr)) {
        return false;
      }
      throw repairErr;
    }
  };

  try {
    await updateDoc(ref, updatePayload);
    return true;
  } catch (error) {
    if (isNotFoundError(error)) {
      return false;
    }
    if (isPermissionDeniedError(error)) {
      let lastError: unknown = error;
      if (await tryRefreshAuthTokenOnce()) {
        try {
          await updateDoc(ref, updatePayload);
          return true;
        } catch (retryErr) {
          if (isNotFoundError(retryErr)) return false;
          if (!isPermissionDeniedError(retryErr)) {
            await handleDiagnosedWriteError(retryErr, uid, ref, path, OperationType.UPDATE, updatePayload);
          }
          lastError = retryErr;
        }
      }
      try {
        const repaired = await tryRepairLegacyLog();
        if (repaired !== 'not-legacy') {
          return repaired;
        }
      } catch (repairErr) {
        await handleDiagnosedWriteError(repairErr, uid, ref, path, OperationType.UPDATE, updatePayload);
      }
      await handleDiagnosedWriteError(lastError, uid, ref, path, OperationType.UPDATE, updatePayload);
    }
    await handleDiagnosedWriteError(error, uid, ref, path, OperationType.UPDATE, updatePayload);
    return false;
  }
}

export async function deleteStopwatchLogFromCloud(uid: string, logId: string): Promise<void> {
  const safeId = logId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safeId) return;
  const path = `users/${uid}/stopwatchLogs/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'stopwatchLogs', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearAllStopwatchLogsFromCloud(
  uid: string,
  logIds: string[]
): Promise<void> {
  const safeIds = Array.from(
    new Set(
      logIds
        .map((id) => id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128))
        .filter((id) => id.length > 0)
    )
  );
  if (safeIds.length === 0) return;

  const path = `users/${uid}/stopwatchLogs`;
  try {
    for (let i = 0; i < safeIds.length; i += 450) {
      const batch = writeBatch(db);
      for (const safeId of safeIds.slice(i, i + 450)) {
        batch.delete(doc(db, 'users', uid, 'stopwatchLogs', safeId));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToBacklogJobs(
  uid: string,
  onData: (jobs: BacklogJob[], fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/backlog`;
  const q = query(
    collection(db, 'users', uid, 'backlog'),
    where('ownerId', '==', uid),
    limit(LIMITS.MAX_BACKLOG_JOBS)
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const list: BacklogJob[] = [];
      for (const d of snapshot.docs) {
        const raw = d.data();
        const tsCreated = raw.createdAt as Timestamp | undefined;
        const tsUpdated = raw.updatedAt as Timestamp | undefined;
        const fallbackMs = computeStableTimestampFallback(d.id);
        const createdAtMs =
          typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
            ? raw.createdAtMs
            : tsCreated && typeof tsCreated.toMillis === 'function'
              ? tsCreated.toMillis()
              : fallbackMs;
        const updatedAtMs =
          typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
            ? raw.updatedAtMs
            : tsUpdated && typeof tsUpdated.toMillis === 'function'
              ? tsUpdated.toMillis()
              : createdAtMs;

        const parsed = sanitizeBacklogJob(
          {
            id: d.id,
            subject: typeof raw.subject === 'string' ? raw.subject : undefined,
            lessonNumber: typeof raw.lessonNumber === 'string' ? raw.lessonNumber : '',
            title: typeof raw.title === 'string' ? raw.title : '',
            status: raw.status,
            workKind: raw.workKind,
            customWorkKind:
              typeof raw.customWorkKind === 'string' ? raw.customWorkKind : undefined,
            priority: raw.priority,
            isBonus: typeof raw.isBonus === 'boolean' ? raw.isBonus : undefined,
            targetDateKey: typeof raw.targetDateKey === 'string' ? raw.targetDateKey : undefined,
            estimatedMinutes:
              typeof raw.estimatedMinutes === 'number' ? raw.estimatedMinutes : undefined,
            sourceNote: typeof raw.sourceNote === 'string' ? raw.sourceNote : undefined,
            notes: typeof raw.notes === 'string' ? raw.notes : undefined,
            steps: Array.isArray(raw.steps) ? raw.steps : [],
            order: typeof raw.order === 'number' ? raw.order : 0,
            linkedStudyDates: Array.isArray(raw.linkedStudyDates) ? raw.linkedStudyDates : [],
            sourceScheduleEventId:
              typeof raw.sourceScheduleEventId === 'string'
                ? raw.sourceScheduleEventId
                : undefined,
            sourceScheduleDateKey:
              typeof raw.sourceScheduleDateKey === 'string'
                ? raw.sourceScheduleDateKey
                : undefined,
            createdAtMs,
            updatedAtMs,
          },
          d.id
        );
        if (parsed) {
          list.push(parsed);
        }
      }
      onData(sortBacklogJobs(list), snapshot.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveBacklogJobToCloud(
  uid: string,
  job: BacklogJob,
  existsInCloud: boolean
): Promise<void> {
  const clean = sanitizeBacklogJob(job, job.id);
  if (!clean) return;
  const safeId =
    clean.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128) || `bl_${Date.now()}`;
  const path = `users/${uid}/backlog/${safeId}`;
  const ref = doc(db, 'users', uid, 'backlog', safeId);

  const payload: Record<string, unknown> = {
    subject: clean.subject,
    lessonNumber: clean.lessonNumber,
    title: clean.title,
    status: clean.status,
    workKind: clean.workKind ?? '',
    customWorkKind: clean.customWorkKind ?? '',
    priority: clean.priority ?? '',
    isBonus: Boolean(clean.isBonus),
    targetDateKey: clean.targetDateKey ?? '',
    estimatedMinutes: clean.estimatedMinutes ?? 0,
    sourceNote: clean.sourceNote ?? '',
    notes: clean.notes ?? '',
    sourceScheduleEventId: clean.sourceScheduleEventId ?? '',
    sourceScheduleDateKey: clean.sourceScheduleDateKey ?? '',
    steps: clean.steps.map((s) => {
      const stepOut: Record<string, unknown> = {
        id: s.id,
        title: s.title,
        source: s.source,
        completed: s.completed,
        isBonus: s.isBonus,
        order: s.order,
      };
      if (s.plannedMinutes !== undefined) stepOut.plannedMinutes = s.plannedMinutes;
      if (s.actualMinutes !== undefined) stepOut.actualMinutes = s.actualMinutes;
      return stepOut;
    }),
    order: clean.order,
    linkedStudyDates: clean.linkedStudyDates,
    updatedAtMs: clean.updatedAtMs,
  };

  try {
    await writeOwnedDocument(
      ref,
      uid,
      { ...payload, createdAtMs: clean.createdAtMs },
      payload,
      existsInCloud
    );
  } catch (error) {
    await handleDiagnosedWriteError(error, uid, ref, path, OperationType.WRITE, payload);
  }
}

export async function deleteBacklogJobFromCloud(uid: string, jobId: string): Promise<void> {
  const safeId = jobId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safeId) return;
  const path = `users/${uid}/backlog/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'backlog', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToQuestionMissions(
  uid: string,
  onData: (missions: QuestionMission[], fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/questionMissions`;
  const q = query(
    collection(db, 'users', uid, 'questionMissions'),
    where('ownerId', '==', uid),
    limit(QUESTION_MISSION_LIMITS.MAX_MISSIONS)
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const list: QuestionMission[] = [];
      for (const d of snapshot.docs) {
        const raw = d.data();
        const tsCreated = raw.createdAt as Timestamp | undefined;
        const tsUpdated = raw.updatedAt as Timestamp | undefined;
        const fallbackMs = computeStableTimestampFallback(d.id);
        const createdAtMs =
          typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
            ? raw.createdAtMs
            : tsCreated && typeof tsCreated.toMillis === 'function'
              ? tsCreated.toMillis()
              : fallbackMs;
        const updatedAtMs =
          typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
            ? raw.updatedAtMs
            : tsUpdated && typeof tsUpdated.toMillis === 'function'
              ? tsUpdated.toMillis()
              : createdAtMs;

        const parsed = sanitizeQuestionMission(
          {
            id: d.id,
            title: typeof raw.title === 'string' ? raw.title : '',
            dateKey: typeof raw.dateKey === 'string' ? raw.dateKey : '',
            carriedOverFromDateKey:
              typeof raw.carriedOverFromDateKey === 'string' && raw.carriedOverFromDateKey
                ? raw.carriedOverFromDateKey
                : undefined,
            templateId:
              typeof raw.templateId === 'string' && raw.templateId ? raw.templateId : undefined,
            waves: Array.isArray(raw.waves) ? raw.waves : [],
            createdAtMs,
            updatedAtMs,
          },
          d.id,
          typeof raw.dateKey === 'string' ? raw.dateKey : '1970-01-01',
          createdAtMs
        );
        if (parsed) {
          list.push(parsed);
        }
      }
      onData(sortQuestionMissions(list), snapshot.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveQuestionMissionToCloud(
  uid: string,
  mission: QuestionMission,
  existsInCloud: boolean
): Promise<void> {
  const clean = sanitizeQuestionMission(mission, mission.id, mission.dateKey, mission.createdAtMs);
  if (!clean) return;
  const safeId = sanitizeQuestionId(clean.id, `qm_${Date.now()}`);
  const path = `users/${uid}/questionMissions/${safeId}`;
  const ref = doc(db, 'users', uid, 'questionMissions', safeId);

  const payload: Record<string, unknown> = {
    title: clean.title,
    dateKey: clean.dateKey,
    carriedOverFromDateKey: clean.carriedOverFromDateKey ?? '',
    templateId: clean.templateId ?? '',
    waves: clean.waves.map((w) => {
      const waveOut: Record<string, unknown> = {
        id: w.id,
        subject: w.subject,
        targetCount: w.targetCount,
        sentCount: w.sentCount,
        answeredCount: w.answeredCount,
      };
      if (w.label) waveOut.label = w.label;
      if (w.notes && w.notes.length > 0) {
        waveOut.notes = w.notes.map((n) => ({
          id: n.id,
          text: n.text,
          status: n.status,
        }));
      }
      return waveOut;
    }),
    updatedAtMs: clean.updatedAtMs,
  };

  try {
    await writeOwnedDocument(
      ref,
      uid,
      { ...payload, createdAtMs: clean.createdAtMs },
      payload,
      existsInCloud
    );
  } catch (error) {
    await handleDiagnosedWriteError(error, uid, ref, path, OperationType.WRITE, payload);
  }
}

export async function deleteQuestionMissionFromCloud(
  uid: string,
  missionId: string
): Promise<void> {
  const safeId = missionId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safeId) return;
  const path = `users/${uid}/questionMissions/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'questionMissions', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToQuestionTemplates(
  uid: string,
  onData: (templates: QuestionMissionTemplate[], fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/questionTemplates`;
  const q = query(
    collection(db, 'users', uid, 'questionTemplates'),
    where('ownerId', '==', uid),
    limit(QUESTION_MISSION_LIMITS.MAX_TEMPLATES)
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const list: QuestionMissionTemplate[] = [];
      for (const d of snapshot.docs) {
        const raw = d.data();
        const tsCreated = raw.createdAt as Timestamp | undefined;
        const tsUpdated = raw.updatedAt as Timestamp | undefined;
        const fallbackMs = computeStableTimestampFallback(d.id);
        const createdAtMs =
          typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
            ? raw.createdAtMs
            : tsCreated && typeof tsCreated.toMillis === 'function'
              ? tsCreated.toMillis()
              : fallbackMs;
        const updatedAtMs =
          typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
            ? raw.updatedAtMs
            : tsUpdated && typeof tsUpdated.toMillis === 'function'
              ? tsUpdated.toMillis()
              : createdAtMs;

        const parsed = sanitizeQuestionTemplate(
          {
            id: d.id,
            name: typeof raw.name === 'string' ? raw.name : '',
            missions: Array.isArray(raw.missions) ? raw.missions : [],
            createdAtMs,
            updatedAtMs,
          },
          d.id,
          createdAtMs
        );
        if (parsed) {
          list.push(parsed);
        }
      }
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs || a.id.localeCompare(b.id));
      onData(list, snapshot.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveQuestionTemplateToCloud(
  uid: string,
  template: QuestionMissionTemplate,
  existsInCloud: boolean
): Promise<void> {
  const clean = sanitizeQuestionTemplate(template, template.id, template.createdAtMs);
  if (!clean) return;
  const safeId = sanitizeQuestionId(clean.id, `qmt_${Date.now()}`);
  const path = `users/${uid}/questionTemplates/${safeId}`;
  const ref = doc(db, 'users', uid, 'questionTemplates', safeId);

  const payload: Record<string, unknown> = {
    name: clean.name,
    missions: clean.missions.map((item) => ({
      title: item.title,
      waves: item.waves.map((w) => {
        const waveOut: Record<string, unknown> = {
          subject: w.subject,
          targetCount: w.targetCount,
        };
        if (w.label) waveOut.label = w.label;
        return waveOut;
      }),
    })),
    updatedAtMs: clean.updatedAtMs,
  };

  try {
    await writeOwnedDocument(
      ref,
      uid,
      { ...payload, createdAtMs: clean.createdAtMs },
      payload,
      existsInCloud
    );
  } catch (error) {
    await handleDiagnosedWriteError(error, uid, ref, path, OperationType.WRITE, payload);
  }
}

export async function deleteQuestionTemplateFromCloud(
  uid: string,
  templateId: string
): Promise<void> {
  const safeId = templateId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safeId) return;
  const path = `users/${uid}/questionTemplates/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'questionTemplates', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToMistakeCoachSummaries(
  uid: string,
  onData: (summaries: MistakeCoachSummary[], fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/mistakeCoachSummaries`;
  const q = query(
    collection(db, 'users', uid, 'mistakeCoachSummaries'),
    where('ownerId', '==', uid),
    limit(MISTAKE_COACH_LIMITS.MAX_SUMMARIES)
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const list: MistakeCoachSummary[] = [];
      for (const d of snapshot.docs) {
        const raw = d.data();
        const tsCreated = raw.createdAt as Timestamp | undefined;
        const tsUpdated = raw.updatedAt as Timestamp | undefined;
        const fallbackMs = computeStableTimestampFallback(d.id);
        const createdAtMs =
          typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
            ? raw.createdAtMs
            : tsCreated && typeof tsCreated.toMillis === 'function'
              ? tsCreated.toMillis()
              : fallbackMs;
        const updatedAtMs =
          typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
            ? raw.updatedAtMs
            : tsUpdated && typeof tsUpdated.toMillis === 'function'
              ? tsUpdated.toMillis()
              : createdAtMs;

        const parsed = sanitizeMistakeCoachSummary(
          {
            id: d.id,
            focus: raw.focus,
            ...(raw.mode ? { mode: raw.mode } : {}),
            ...(Array.isArray(raw.activeSkills) ? { activeSkills: raw.activeSkills } : {}),
            ...(raw.language ? { language: raw.language } : {}),
            ...(raw.confidenceLevel ? { confidenceLevel: raw.confidenceLevel } : {}),
            title: raw.title,
            overview: raw.overview,
            ...(raw.coreInsight ? { coreInsight: raw.coreInsight } : {}),
            ...(raw.trendAssessment ? { trendAssessment: raw.trendAssessment } : {}),
            ...(Array.isArray(raw.rootLoops) ? { rootLoops: raw.rootLoops } : {}),
            ...(Array.isArray(raw.dailyChecklist) ? { dailyChecklist: raw.dailyChecklist } : {}),
            ...(Array.isArray(raw.blindSpots) ? { blindSpots: raw.blindSpots } : {}),
            ...(Array.isArray(raw.recoveryScripts) ? { recoveryScripts: raw.recoveryScripts } : {}),
            ...(Array.isArray(raw.experiments) ? { experiments: raw.experiments } : {}),
            dos: raw.dos,
            donts: raw.donts,
            mistakesAnalyzed: raw.mistakesAnalyzed,
            unresolvedCount: raw.unresolvedCount,
            dateRangeLabel: raw.dateRangeLabel,
            createdAtMs,
            updatedAtMs,
          },
          d.id,
          createdAtMs
        );
        if (parsed) {
          list.push(parsed);
        }
      }
      list.sort((a, b) => b.createdAtMs - a.createdAtMs || a.id.localeCompare(b.id));
      onData(list, snapshot.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveMistakeCoachSummaryToCloud(
  uid: string,
  summary: MistakeCoachSummary,
  existsInCloud: boolean
): Promise<void> {
  const clean = sanitizeMistakeCoachSummary(summary, summary.id, summary.createdAtMs);
  if (!clean) return;
  const safeId = sanitizeMistakeCoachId(clean.id, `mcs_${Date.now()}`);
  const path = `users/${uid}/mistakeCoachSummaries/${safeId}`;
  const ref = doc(db, 'users', uid, 'mistakeCoachSummaries', safeId);

  const mapRule = (rule: { category: string; text: string; why?: string }) => {
    const out: Record<string, unknown> = {
      category: rule.category,
      text: rule.text,
    };
    if (rule.why) out.why = rule.why;
    return out;
  };

  const payload: Record<string, unknown> = {
    focus: clean.focus,
    ...(clean.mode ? { mode: clean.mode } : {}),
    ...(clean.activeSkills && clean.activeSkills.length > 0
      ? { activeSkills: clean.activeSkills }
      : {}),
    ...(clean.language ? { language: clean.language } : {}),
    ...(clean.confidenceLevel ? { confidenceLevel: clean.confidenceLevel } : {}),
    title: clean.title,
    overview: clean.overview,
    ...(clean.coreInsight ? { coreInsight: clean.coreInsight } : {}),
    ...(clean.trendAssessment ? { trendAssessment: clean.trendAssessment } : {}),
    ...(clean.rootLoops && clean.rootLoops.length > 0 ? { rootLoops: clean.rootLoops } : {}),
    ...(clean.dailyChecklist && clean.dailyChecklist.length > 0
      ? {
          dailyChecklist: clean.dailyChecklist.map((item) => ({
            id: item.id,
            title: item.title,
            when: item.when,
            category: item.category,
            triggerPattern: item.triggerPattern,
            riskLevel: item.riskLevel,
            evidence: item.evidence,
            ...(item.ifThenCue ? { ifThenCue: item.ifThenCue } : {}),
            ...(item.firstTenSecAction ? { firstTenSecAction: item.firstTenSecAction } : {}),
            ...(item.recurrenceScore !== undefined
              ? { recurrenceScore: item.recurrenceScore }
              : {}),
          })),
        }
      : {}),
    ...(clean.blindSpots && clean.blindSpots.length > 0 ? { blindSpots: clean.blindSpots } : {}),
    ...(clean.recoveryScripts && clean.recoveryScripts.length > 0
      ? { recoveryScripts: clean.recoveryScripts }
      : {}),
    ...(clean.experiments && clean.experiments.length > 0 ? { experiments: clean.experiments } : {}),
    dos: clean.dos.map(mapRule),
    donts: clean.donts.map(mapRule),
    mistakesAnalyzed: clean.mistakesAnalyzed,
    unresolvedCount: clean.unresolvedCount,
    dateRangeLabel: clean.dateRangeLabel,
    updatedAtMs: clean.updatedAtMs,
  };

  try {
    await writeOwnedDocument(
      ref,
      uid,
      { ...payload, createdAtMs: clean.createdAtMs },
      payload,
      existsInCloud
    );
  } catch (error) {
    await handleDiagnosedWriteError(error, uid, ref, path, OperationType.WRITE, payload);
  }
}

export async function deleteMistakeCoachSummaryFromCloud(
  uid: string,
  summaryId: string
): Promise<void> {
  const safeId = summaryId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safeId) return;
  const path = `users/${uid}/mistakeCoachSummaries/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'mistakeCoachSummaries', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToMistakeCoachThreads(
  uid: string,
  onData: (threads: MistakeCoachChatThread[], fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/mistakeCoachThreads`;
  const q = query(
    collection(db, 'users', uid, 'mistakeCoachThreads'),
    where('ownerId', '==', uid),
    limit(COACH_THREAD_LIMITS.MAX_THREADS)
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const list: MistakeCoachChatThread[] = [];
      for (const d of snapshot.docs) {
        const raw = d.data();
        const tsCreated = raw.createdAt as Timestamp | undefined;
        const tsUpdated = raw.updatedAt as Timestamp | undefined;
        const fallbackMs = computeStableTimestampFallback(d.id) || Date.now();
        const createdAtMs =
          typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
            ? raw.createdAtMs
            : tsCreated && typeof tsCreated.toMillis === 'function'
              ? tsCreated.toMillis()
              : fallbackMs;
        const updatedAtMs =
          typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
            ? raw.updatedAtMs
            : tsUpdated && typeof tsUpdated.toMillis === 'function'
              ? tsUpdated.toMillis()
              : createdAtMs;

        const parsed = sanitizeCoachChatThread(
          {
            id: d.id,
            workspace: raw.workspace,
            title: raw.title,
            messages: raw.messages,
            messageCount: raw.messageCount,
            createdAtMs,
            updatedAtMs,
          },
          d.id,
          createdAtMs
        );
        if (parsed) {
          list.push(parsed);
        }
      }
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs || a.id.localeCompare(b.id));
      onData(list, snapshot.metadata.fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveMistakeCoachThreadToCloud(
  uid: string,
  thread: MistakeCoachChatThread,
  existsInCloud: boolean
): Promise<void> {
  const clean = sanitizeCoachChatThread(thread, thread.id, thread.createdAtMs);
  if (!clean) return;
  const compacted = compactCoachChatThreadForCloud(clean);
  const safeId = sanitizeMistakeCoachId(compacted.id, `mct_${Date.now()}`);
  const path = `users/${uid}/mistakeCoachThreads/${safeId}`;
  const ref = doc(db, 'users', uid, 'mistakeCoachThreads', safeId);

  const payload: Record<string, unknown> = {
    workspace: compacted.workspace,
    title: compacted.title,
    messages: compacted.messages,
    messageCount: compacted.messages.length,
    updatedAtMs: compacted.updatedAtMs,
  };

  try {
    await writeOwnedDocument(
      ref,
      uid,
      { ...payload, createdAtMs: compacted.createdAtMs },
      payload,
      existsInCloud
    );
  } catch (error) {
    await handleDiagnosedWriteError(error, uid, ref, path, OperationType.WRITE, payload);
  }
}

export async function deleteMistakeCoachThreadFromCloud(
  uid: string,
  threadId: string
): Promise<void> {
  const safeId = threadId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
  if (!safeId) return;
  const path = `users/${uid}/mistakeCoachThreads/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'mistakeCoachThreads', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
