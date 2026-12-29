import {
  archiveAndResetDay,
  createInitialDailyState,
  LIMITS,
  mergeRetainedTaskTimers,
  sanitizeDailyState,
  sanitizeFriendCount,
  sanitizeDayNote,
  sanitizeNote,
  sanitizeSleepEntry,
  sanitizeStudyTasks,
  sanitizeTimerEpochMs,
  type DailyRecord,
  type DailyState,
  type PrayerKey,
  type SleepEntry,
  type StudySubtask,
  type StudyTask,
} from './daily-tracker.ts';

const PRAYER_KEYS: readonly PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export function computeStableTimestampFallback(docId: string): number {
  const match = /(?:^|_)(\d{10,13})(?:_|$)/.exec(docId);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed < 10_000_000_000 ? parsed * 1000 : parsed;
    }
  }
  return 0;
}

export function hasMeaningfulDailyState(state: DailyState | null | undefined): boolean {
  if (!state) return false;
  if (state.studyTasks.length > 0) return true;
  if ((state.retainedTaskTimers?.length ?? 0) > 0) return true;
  if (state.sharedElapsedStartedAt !== undefined) return true;
  if (PRAYER_KEYS.some((k) => Boolean(state.prayers?.[k]))) return true;
  if (state.physicalActivity?.completed || state.physicalActivity?.note?.trim()) return true;
  if (state.reviewVideo?.completed || state.reviewVideo?.note?.trim()) return true;
  if (
    state.socialConnections?.talkedFiveFriends?.completed ||
    (state.socialConnections?.talkedFiveFriends?.count ?? 0) > 0 ||
    state.socialConnections?.talkedFiveFriends?.note?.trim()
  ) {
    return true;
  }
  if (
    state.socialConnections?.calledFriend?.completed ||
    state.socialConnections?.calledFriend?.note?.trim()
  ) {
    return true;
  }
  if (state.sleep?.bedtime?.trim() || state.sleep?.wakeTime?.trim() || state.sleep?.note?.trim()) {
    return true;
  }
  if (state.dayNote?.trim()) return true;
  return false;
}

function mergeHabitNotes(primaryNote: string, secondaryNote: string, maxLen: number): string {
  const a = sanitizeNote(primaryNote ?? '', maxLen).trim();
  const b = sanitizeNote(secondaryNote ?? '', maxLen).trim();
  if (!a) return b;
  if (!b || a.includes(b)) return a;
  if (b.includes(a)) return b;
  return sanitizeNote(`${a} · ${b}`, maxLen);
}

function maxOptionalNumber(a: number | undefined, b: number | undefined): number | undefined {
  const validA = typeof a === 'number' && Number.isFinite(a) ? a : undefined;
  const validB = typeof b === 'number' && Number.isFinite(b) ? b : undefined;
  if (validA !== undefined && validB !== undefined) return Math.max(validA, validB);
  return validA ?? validB;
}

function mergeSameDaySubtask(cloudSub: StudySubtask, localSub: StudySubtask): StudySubtask {
  const completed = Boolean(cloudSub.completed || localSub.completed);
  const cancelled = completed ? false : Boolean(cloudSub.cancelled || localSub.cancelled);
  const actualMinutes = maxOptionalNumber(cloudSub.actualMinutes, localSub.actualMinutes);
  const plannedMinutes = cloudSub.plannedMinutes ?? localSub.plannedMinutes;
  const focusAccumulatedSec = maxOptionalNumber(
    cloudSub.focusAccumulatedSec,
    localSub.focusAccumulatedSec
  );
  const cloudResumed = sanitizeTimerEpochMs(cloudSub.focusResumedAt);
  const localResumed = sanitizeTimerEpochMs(localSub.focusResumedAt);
  const focusResumedAt =
    cloudResumed !== undefined && localResumed !== undefined
      ? Math.max(cloudResumed, localResumed)
      : cloudResumed ?? localResumed;
  const isBonus = cloudSub.isBonus || localSub.isBonus;
  const backlogStepId = cloudSub.backlogStepId ?? localSub.backlogStepId;

  const merged: StudySubtask = {
    ...cloudSub,
    completed,
  };
  if (cancelled) merged.cancelled = true;
  else delete merged.cancelled;
  if (isBonus) merged.isBonus = true;
  if (plannedMinutes !== undefined) merged.plannedMinutes = plannedMinutes;
  if (actualMinutes !== undefined) merged.actualMinutes = actualMinutes;
  if (focusAccumulatedSec !== undefined) merged.focusAccumulatedSec = focusAccumulatedSec;
  if (focusResumedAt !== undefined) merged.focusResumedAt = focusResumedAt;
  if (backlogStepId) merged.backlogStepId = backlogStepId;
  return merged;
}

function pickRicherSplits(
  cloudTask: StudyTask,
  localTask: StudyTask
): Pick<StudyTask, 'focusSplits' | 'focusSplitLabels' | 'focusSplitSubtaskIds'> {
  const cloudSplits = Array.isArray(cloudTask.focusSplits) ? cloudTask.focusSplits : [];
  const localSplits = Array.isArray(localTask.focusSplits) ? localTask.focusSplits : [];
  if (cloudSplits.length === 0 && localSplits.length === 0) return {};

  const sum = (arr: number[]) => arr.reduce((acc, n) => acc + (Number.isFinite(n) ? n : 0), 0);
  const nonEmptyCount = (arr?: string[]) =>
    Array.isArray(arr) ? arr.filter((s) => typeof s === 'string' && s.trim().length > 0).length : 0;

  let chooseLocal = false;
  if (localSplits.length > cloudSplits.length) {
    chooseLocal = true;
  } else if (localSplits.length === cloudSplits.length) {
    const localSum = sum(localSplits);
    const cloudSum = sum(cloudSplits);
    if (localSum > cloudSum) {
      chooseLocal = true;
    } else if (localSum === cloudSum) {
      const localMeta =
        nonEmptyCount(localTask.focusSplitLabels) + nonEmptyCount(localTask.focusSplitSubtaskIds);
      const cloudMeta =
        nonEmptyCount(cloudTask.focusSplitLabels) + nonEmptyCount(cloudTask.focusSplitSubtaskIds);
      if (localMeta > cloudMeta) chooseLocal = true;
    }
  }

  const chosen = chooseLocal ? localTask : cloudTask;
  const fallback = chooseLocal ? cloudTask : localTask;
  const chosenSplits = chooseLocal ? localSplits : cloudSplits;
  const result: Pick<StudyTask, 'focusSplits' | 'focusSplitLabels' | 'focusSplitSubtaskIds'> = {
    focusSplits: chosenSplits,
  };
  if (
    Array.isArray(chosen.focusSplitLabels) &&
    chosen.focusSplitLabels.length === chosenSplits.length &&
    chosen.focusSplitLabels.some(Boolean)
  ) {
    result.focusSplitLabels = chosen.focusSplitLabels;
  } else if (
    Array.isArray(fallback.focusSplitLabels) &&
    fallback.focusSplitLabels.length === chosenSplits.length &&
    fallback.focusSplitLabels.some(Boolean)
  ) {
    result.focusSplitLabels = fallback.focusSplitLabels;
  }
  if (
    Array.isArray(chosen.focusSplitSubtaskIds) &&
    chosen.focusSplitSubtaskIds.length === chosenSplits.length &&
    chosen.focusSplitSubtaskIds.some(Boolean)
  ) {
    result.focusSplitSubtaskIds = chosen.focusSplitSubtaskIds;
  } else if (
    Array.isArray(fallback.focusSplitSubtaskIds) &&
    fallback.focusSplitSubtaskIds.length === chosenSplits.length &&
    fallback.focusSplitSubtaskIds.some(Boolean)
  ) {
    result.focusSplitSubtaskIds = fallback.focusSplitSubtaskIds;
  }
  return result;
}

function mergeSameDayStudyTask(cloudTask: StudyTask, localTask: StudyTask): StudyTask {
  const cloudSubs = Array.isArray(cloudTask.subtasks) ? cloudTask.subtasks : [];
  const localSubs = Array.isArray(localTask.subtasks) ? localTask.subtasks : [];
  const localSubById = new Map(localSubs.map((s) => [s.id, s]));
  const cloudSubIds = new Set(cloudSubs.map((s) => s.id));
  const mergedSubs = [
    ...cloudSubs.map((sub) => {
      const localMatch = localSubById.get(sub.id);
      return localMatch ? mergeSameDaySubtask(sub, localMatch) : sub;
    }),
    ...localSubs.filter((sub) => !cloudSubIds.has(sub.id)),
  ];

  const merged: StudyTask = {
    ...cloudTask,
    completed: Boolean(cloudTask.completed || localTask.completed),
    subtasks: mergedSubs,
  };
  if (cloudTask.isBonus || localTask.isBonus) merged.isBonus = true;
  const plannedMinutes = cloudTask.plannedMinutes ?? localTask.plannedMinutes;
  if (plannedMinutes !== undefined) merged.plannedMinutes = plannedMinutes;
  const actualMinutes = maxOptionalNumber(cloudTask.actualMinutes, localTask.actualMinutes);
  if (actualMinutes !== undefined) merged.actualMinutes = actualMinutes;
  const backlogJobId = cloudTask.backlogJobId ?? localTask.backlogJobId;
  if (backlogJobId) merged.backlogJobId = backlogJobId;

  const cloudStarted = sanitizeTimerEpochMs(cloudTask.timerStartedAt);
  const localStarted = sanitizeTimerEpochMs(localTask.timerStartedAt);
  const timerStartedAt =
    cloudStarted !== undefined && localStarted !== undefined
      ? Math.min(cloudStarted, localStarted)
      : cloudStarted ?? localStarted;

  const focusAccumulatedSec = maxOptionalNumber(
    cloudTask.focusAccumulatedSec,
    localTask.focusAccumulatedSec
  );
  const focusCheckpointSec = maxOptionalNumber(
    cloudTask.focusCheckpointSec,
    localTask.focusCheckpointSec
  );

  if (timerStartedAt !== undefined) {
    merged.timerStartedAt = timerStartedAt;
    if (focusAccumulatedSec !== undefined) merged.focusAccumulatedSec = focusAccumulatedSec;
    if (focusCheckpointSec !== undefined) merged.focusCheckpointSec = focusCheckpointSec;

    const splitFields = pickRicherSplits(cloudTask, localTask);
    if (splitFields.focusSplits) merged.focusSplits = splitFields.focusSplits;
    else delete merged.focusSplits;
    if (splitFields.focusSplitLabels) merged.focusSplitLabels = splitFields.focusSplitLabels;
    else delete merged.focusSplitLabels;
    if (splitFields.focusSplitSubtaskIds) {
      merged.focusSplitSubtaskIds = splitFields.focusSplitSubtaskIds;
    } else {
      delete merged.focusSplitSubtaskIds;
    }

    const cloudFinished = sanitizeTimerEpochMs(cloudTask.timerFinishedAt);
    const localFinished = sanitizeTimerEpochMs(localTask.timerFinishedAt);
    const cloudResumed = sanitizeTimerEpochMs(cloudTask.focusResumedAt);
    const localResumed = sanitizeTimerEpochMs(localTask.focusResumedAt);
    const latestFinished = maxOptionalNumber(cloudFinished, localFinished);
    const latestResumed = maxOptionalNumber(cloudResumed, localResumed);

    if (latestFinished !== undefined && (latestResumed === undefined || latestFinished >= latestResumed)) {
      merged.timerFinishedAt = Math.max(timerStartedAt, latestFinished);
      delete merged.focusResumedAt;
    } else if (latestResumed !== undefined) {
      merged.focusResumedAt = Math.max(timerStartedAt, latestResumed);
      delete merged.timerFinishedAt;
    } else {
      delete merged.timerFinishedAt;
      delete merged.focusResumedAt;
    }
  } else if (focusAccumulatedSec !== undefined && focusAccumulatedSec > 0) {
    merged.focusAccumulatedSec = focusAccumulatedSec;
    if (focusCheckpointSec !== undefined) {
      merged.focusCheckpointSec = Math.min(focusAccumulatedSec, focusCheckpointSec);
    }
  }

  return merged;
}

export interface DailyStateMergeResult {
  mergedState: DailyState;
  needsCloudSave: boolean;
  archivedLocalRecord: DailyRecord | null;
  archivedCloudRecord?: DailyRecord | null;
}

export function mergeDailyStatesForSignIn(params: {
  cloudState: DailyState | null;
  cloudExists: boolean;
  localState: DailyState;
  hasLocalState?: boolean;
  now?: Date;
}): DailyStateMergeResult {
  const cleanLocal = sanitizeDailyState(params.localState, params.now);
  const localMeaningful = hasMeaningfulDailyState(cleanLocal);
  const hasExplicitLocal = Boolean(params.hasLocalState);

  if (!params.cloudExists || !params.cloudState) {
    const target =
      localMeaningful || hasExplicitLocal
        ? cleanLocal
        : params.localState?.dateKey && LIMITS.DATE_KEY_REGEX.test(params.localState.dateKey)
        ? cleanLocal
        : createInitialDailyState(params.now);
    return {
      mergedState: target,
      needsCloudSave: true,
      archivedLocalRecord: null,
      archivedCloudRecord: null,
    };
  }

  const cleanCloud = sanitizeDailyState(params.cloudState, params.now);
  const cloudMeaningful = hasMeaningfulDailyState(cleanCloud);
  const localIsNewerDay = cleanLocal.dateKey > cleanCloud.dateKey;

  // Offline-first rule: if this device has an unsynced newer day (even an empty newly started day),
  // keep the local day active, push it to Firebase, and archive the older meaningful cloud day.
  if (localIsNewerDay && (localMeaningful || hasExplicitLocal)) {
    const stableTs = params.now ? params.now.getTime() : Date.now();
    const archivedCloudRecord = cloudMeaningful
      ? archiveAndResetDay(cleanCloud, {
          recordId: `rec_cloud_prev_${cleanCloud.dateKey}_${stableTs}`,
          now: params.now,
        }).archivedRecord
      : null;
    return {
      mergedState: cleanLocal,
      needsCloudSave: true,
      archivedLocalRecord: null,
      archivedCloudRecord,
    };
  }

  if (!localMeaningful) {
    return {
      mergedState: cleanCloud,
      needsCloudSave: false,
      archivedLocalRecord: null,
      archivedCloudRecord: null,
    };
  }

  if (!cloudMeaningful) {
    return {
      mergedState: cleanLocal,
      needsCloudSave: true,
      archivedLocalRecord: null,
      archivedCloudRecord: null,
    };
  }

  if (cleanCloud.dateKey === cleanLocal.dateKey) {
    const localTaskById = new Map(cleanLocal.studyTasks.map((t) => [t.id, t]));
    const cloudTaskIds = new Set(cleanCloud.studyTasks.map((t) => t.id));
    const mergedExistingTasks = cleanCloud.studyTasks.map((cloudTask) => {
      const localMatch = localTaskById.get(cloudTask.id);
      return localMatch ? mergeSameDayStudyTask(cloudTask, localMatch) : cloudTask;
    });
    const missingLocalTasks = cleanLocal.studyTasks.filter((t) => !cloudTaskIds.has(t.id));
    const mergedTasks = sanitizeStudyTasks([...mergedExistingTasks, ...missingLocalTasks]);

    const mergedPrayers = {
      fajr: cleanCloud.prayers.fajr || cleanLocal.prayers.fajr,
      dhuhr: cleanCloud.prayers.dhuhr || cleanLocal.prayers.dhuhr,
      asr: cleanCloud.prayers.asr || cleanLocal.prayers.asr,
      maghrib: cleanCloud.prayers.maghrib || cleanLocal.prayers.maghrib,
      isha: cleanCloud.prayers.isha || cleanLocal.prayers.isha,
    };

    const mergedFriendCount = Math.max(
      sanitizeFriendCount(cleanCloud.socialConnections.talkedFiveFriends.count),
      sanitizeFriendCount(cleanLocal.socialConnections.talkedFiveFriends.count)
    );

    const mergedDayNote = (() => {
      const a = cleanCloud.dayNote.trim();
      const b = cleanLocal.dayNote.trim();
      if (!a) return sanitizeDayNote(cleanLocal.dayNote);
      if (!b || a.includes(b)) return sanitizeDayNote(cleanCloud.dayNote);
      if (b.includes(a)) return sanitizeDayNote(cleanLocal.dayNote);
      return sanitizeDayNote(`${a}\n\n${b}`);
    })();

    const mergedRetainedTimers = mergeRetainedTaskTimers(
      cleanCloud.retainedTaskTimers,
      cleanLocal.retainedTaskTimers
    );

    const cloudElapsedStarted = sanitizeTimerEpochMs(cleanCloud.sharedElapsedStartedAt);
    const localElapsedStarted = sanitizeTimerEpochMs(cleanLocal.sharedElapsedStartedAt);
    const mergedElapsedStartedAt =
      cloudElapsedStarted !== undefined && localElapsedStarted !== undefined
        ? Math.min(cloudElapsedStarted, localElapsedStarted)
        : cloudElapsedStarted ?? localElapsedStarted;

    let mergedElapsedStoppedAt: number | undefined;
    if (mergedElapsedStartedAt !== undefined) {
      const cloudElapsedStopped =
        cloudElapsedStarted !== undefined
          ? sanitizeTimerEpochMs(cleanCloud.sharedElapsedStoppedAt)
          : undefined;
      const localElapsedStopped =
        localElapsedStarted !== undefined
          ? sanitizeTimerEpochMs(cleanLocal.sharedElapsedStoppedAt)
          : undefined;
      const candidateStopped =
        cloudElapsedStopped !== undefined && localElapsedStopped !== undefined
          ? Math.max(cloudElapsedStopped, localElapsedStopped)
          : cloudElapsedStopped ?? localElapsedStopped;
      if (candidateStopped !== undefined) {
        const clampedStopped = Math.max(mergedElapsedStartedAt, candidateStopped);
        const hasNewerResume = mergedTasks.some((t) => {
          const started = sanitizeTimerEpochMs(t.timerStartedAt);
          const finished = sanitizeTimerEpochMs(t.timerFinishedAt);
          if (started === undefined || finished !== undefined) return false;
          const resumed = sanitizeTimerEpochMs(t.focusResumedAt) ?? 0;
          return Math.max(started, resumed) > clampedStopped;
        });
        if (!hasNewerResume) {
          mergedElapsedStoppedAt = clampedStopped;
        }
      }
    }

    const mergedState = sanitizeDailyState(
      {
        dayLabel: cleanCloud.dayLabel || cleanLocal.dayLabel,
        dateKey: cleanCloud.dateKey,
        studyTasks: mergedTasks,
        ...(mergedRetainedTimers.length > 0 ? { retainedTaskTimers: mergedRetainedTimers } : {}),
        ...(mergedElapsedStartedAt !== undefined
          ? { sharedElapsedStartedAt: mergedElapsedStartedAt }
          : {}),
        ...(mergedElapsedStoppedAt !== undefined
          ? { sharedElapsedStoppedAt: mergedElapsedStoppedAt }
          : {}),
        prayers: mergedPrayers,
        physicalActivity: {
          completed: cleanCloud.physicalActivity.completed || cleanLocal.physicalActivity.completed,
          note: mergeHabitNotes(
            cleanCloud.physicalActivity.note,
            cleanLocal.physicalActivity.note,
            LIMITS.MAX_NOTE_LEN
          ),
        },
        reviewVideo: {
          completed: cleanCloud.reviewVideo.completed || cleanLocal.reviewVideo.completed,
          note: mergeHabitNotes(
            cleanCloud.reviewVideo.note,
            cleanLocal.reviewVideo.note,
            LIMITS.MAX_NOTE_LEN
          ),
        },
        socialConnections: {
          talkedFiveFriends: {
            completed:
              cleanCloud.socialConnections.talkedFiveFriends.completed ||
              cleanLocal.socialConnections.talkedFiveFriends.completed ||
              mergedFriendCount >= 5,
            count: mergedFriendCount,
            note: mergeHabitNotes(
              cleanCloud.socialConnections.talkedFiveFriends.note,
              cleanLocal.socialConnections.talkedFiveFriends.note,
              LIMITS.MAX_NOTE_LEN
            ),
          },
          calledFriend: {
            completed:
              cleanCloud.socialConnections.calledFriend.completed ||
              cleanLocal.socialConnections.calledFriend.completed,
            note: mergeHabitNotes(
              cleanCloud.socialConnections.calledFriend.note,
              cleanLocal.socialConnections.calledFriend.note,
              LIMITS.MAX_NOTE_LEN
            ),
          },
        },
        ...(() => {
          const cloudSleep = sanitizeSleepEntry(cleanCloud.sleep);
          const localSleep = sanitizeSleepEntry(cleanLocal.sleep);
          if (!cloudSleep && !localSleep) return {};
          if (!cloudSleep) return { sleep: localSleep };
          if (!localSleep) return { sleep: cloudSleep };
          const cloudTs = cloudSleep.updatedAtMs ?? 0;
          const localTs = localSleep.updatedAtMs ?? 0;
          const preferLocal =
            localTs !== cloudTs
              ? localTs > cloudTs
              : (localSleep.bedtime && localSleep.wakeTime && !(cloudSleep.bedtime && cloudSleep.wakeTime));
          const primary = preferLocal ? localSleep : cloudSleep;
          const secondary = preferLocal ? cloudSleep : localSleep;
          const mergedSleep: SleepEntry = {
            bedtime: primary.bedtime || secondary.bedtime,
            wakeTime: primary.wakeTime || secondary.wakeTime,
            note: mergeHabitNotes(primary.note, secondary.note, LIMITS.MAX_NOTE_LEN),
            ...(Math.max(cloudTs, localTs) > 0 ? { updatedAtMs: Math.max(cloudTs, localTs) } : {}),
          };
          const cleanMerged = sanitizeSleepEntry(mergedSleep);
          return cleanMerged ? { sleep: cleanMerged } : {};
        })(),
        dayNote: mergedDayNote,
      },
      params.now
    );

    const changed = JSON.stringify(mergedState) !== JSON.stringify(cleanCloud);
    return {
      mergedState,
      needsCloudSave: changed,
      archivedLocalRecord: null,
    };
  }

  // Both cloud and local hold meaningful work from different days:
  // Preserve cloud active day AND archive the offline local day into records so nothing is lost.
  const stableTs = params.now ? params.now.getTime() : Date.now();
  const { archivedRecord } = archiveAndResetDay(cleanLocal, {
    recordId: `rec_offline_${cleanLocal.dateKey}_${stableTs}`,
    now: params.now,
  });

  return {
    mergedState: cleanCloud,
    needsCloudSave: false,
    archivedLocalRecord: archivedRecord,
  };
}

export function findLocalItemsMissingFromCloud<T extends { id: string }>(
  localItems: readonly T[],
  cloudItems: readonly T[],
  maxItems: number
): T[] {
  if (localItems.length === 0) return [];
  const cloudIds = new Set(cloudItems.map((item) => item.id));
  const headroom = Math.max(0, maxItems - cloudItems.length);
  if (headroom === 0) return [];
  return localItems.filter((item) => !cloudIds.has(item.id)).slice(0, headroom);
}

export interface LocalSyncCandidate<T extends { id: string }> {
  item: T;
  existsInCloud: boolean;
}

export function findLocalItemsToSyncToCloud<T extends { id: string; updatedAtMs?: number }>(
  localItems: readonly T[],
  cloudItems: readonly T[],
  maxItems: number
): LocalSyncCandidate<T>[] {
  if (localItems.length === 0) return [];
  const cloudById = new Map(cloudItems.map((item) => [item.id, item]));
  let headroom = Math.max(0, maxItems - cloudItems.length);
  const candidates: LocalSyncCandidate<T>[] = [];

  for (const localItem of localItems) {
    const cloudMatch = cloudById.get(localItem.id);
    if (!cloudMatch) {
      if (headroom <= 0) continue;
      headroom -= 1;
      candidates.push({ item: localItem, existsInCloud: false });
      continue;
    }

    const localTs =
      typeof localItem.updatedAtMs === 'number' && Number.isFinite(localItem.updatedAtMs)
        ? localItem.updatedAtMs
        : undefined;
    const cloudTs =
      typeof cloudMatch.updatedAtMs === 'number' && Number.isFinite(cloudMatch.updatedAtMs)
        ? cloudMatch.updatedAtMs
        : undefined;
    if (localTs !== undefined && cloudTs !== undefined && localTs > cloudTs) {
      candidates.push({ item: localItem, existsInCloud: true });
    }
  }

  return candidates;
}

export function isAutoClearableSyncErrorMessage(message: string | null): boolean {
  if (!message) return false;
  return (
    message.includes('Cloud sync was blocked') ||
    message.includes('Firestore security rules') ||
    message.includes('not marked email-verified') ||
    message.includes('account ownership mismatch') ||
    message.includes('data check before reaching Firestore rules')
  );
}

export function findLocalRecordsMissingFromCloud(
  localRecords: readonly DailyRecord[],
  cloudRecords: readonly DailyRecord[],
  maxItems = 365
): DailyRecord[] {
  if (localRecords.length === 0) return [];
  const cloudIds = new Set(cloudRecords.map((r) => r.id));
  const cloudSignatures = new Set(
    cloudRecords.map(
      (r) => `${r.dateKey}|${r.dayLabel}|${r.overallScore}|${r.studyTotal}|${r.prayersCompleted}`
    )
  );
  const headroom = Math.max(0, maxItems - cloudRecords.length);
  if (headroom === 0) return [];
  const missing: DailyRecord[] = [];
  for (const rec of localRecords) {
    if (missing.length >= headroom) break;
    if (cloudIds.has(rec.id)) continue;
    const sig = `${rec.dateKey}|${rec.dayLabel}|${rec.overallScore}|${rec.studyTotal}|${rec.prayersCompleted}`;
    if (cloudSignatures.has(sig)) continue;
    cloudSignatures.add(sig);
    missing.push(rec);
  }
  return missing;
}

/**
 * Builds a top-level repair payload for `updateDoc` when a legacy document is
 * missing `ownerId` or a valid Firestore Timestamp `createdAt`.
 * Using `updateDoc` with this payload preserves omitted optional top-level
 * fields (e.g. `studyViewPrefs`, `coachMemory`, `coachChecklistState`) while
 * still replacing any map fields explicitly included in `createFields`.
 */
export function buildLegacyRepairPayload(params: {
  existingData: Record<string, unknown>;
  uid: string;
  createFields: Record<string, unknown>;
  hasValidCreatedAt: boolean;
  serverNow: unknown;
}): Record<string, unknown> {
  const { existingData, uid, createFields, hasValidCreatedAt, serverNow } = params;
  const payload: Record<string, unknown> = {
    ...createFields,
    ownerId: uid,
    updatedAt: serverNow,
  };
  if (!hasValidCreatedAt) {
    payload.createdAt = serverNow;
  }
  if (
    typeof existingData.createdAtMs === 'number' &&
    Number.isFinite(existingData.createdAtMs) &&
    existingData.createdAtMs >= 0
  ) {
    payload.createdAtMs = existingData.createdAtMs;
  }
  return payload;
}

/**
 * Builds a repair payload for clearing focus fields on a legacy
 * `stopwatchLogs` document missing `ownerId` or a valid Firestore Timestamp
 * `createdAt`. Intentionally omits `updatedAt` to match the `stopwatchLogs`
 * schema and rules.
 */
export function buildLegacyStopwatchFocusClearPayload(params: {
  existingData: Record<string, unknown>;
  uid: string;
  clearSplitMeta?: boolean;
  hasValidCreatedAt: boolean;
  serverNow: unknown;
}): Record<string, unknown> {
  const { existingData, uid, clearSplitMeta, hasValidCreatedAt, serverNow } = params;
  const payload: Record<string, unknown> = {
    focusedSec: 0,
    splitSec: 0,
    loggedMinutes: 0,
    splits: [],
    ...(clearSplitMeta ? { splitName: '', splitLabels: [] } : {}),
  };
  if (!existingData.ownerId) {
    payload.ownerId = uid;
  }
  if (!hasValidCreatedAt) {
    payload.createdAt = serverNow;
  }
  return payload;
}


