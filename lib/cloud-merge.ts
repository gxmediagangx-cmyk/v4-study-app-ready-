import {
  archiveAndResetDay,
  createInitialDailyState,
  LIMITS,
  mergeRetainedTaskTimers,
  sanitizeDailyState,
  sanitizeFriendCount,
  sanitizeDayNote,
  sanitizeNote,
  sanitizeStudyTasks,
  sanitizeTimerEpochMs,
  type DailyRecord,
  type DailyState,
  type PrayerKey,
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

export interface DailyStateMergeResult {
  mergedState: DailyState;
  needsCloudSave: boolean;
  archivedLocalRecord: DailyRecord | null;
}

export function mergeDailyStatesForSignIn(params: {
  cloudState: DailyState | null;
  cloudExists: boolean;
  localState: DailyState;
  now?: Date;
}): DailyStateMergeResult {
  const cleanLocal = sanitizeDailyState(params.localState, params.now);
  const localMeaningful = hasMeaningfulDailyState(cleanLocal);

  if (!params.cloudExists || !params.cloudState) {
    const target = localMeaningful
      ? cleanLocal
      : params.localState?.dateKey && LIMITS.DATE_KEY_REGEX.test(params.localState.dateKey)
      ? cleanLocal
      : createInitialDailyState(params.now);
    return {
      mergedState: target,
      needsCloudSave: true,
      archivedLocalRecord: null,
    };
  }

  const cleanCloud = sanitizeDailyState(params.cloudState, params.now);
  if (!localMeaningful) {
    return {
      mergedState: cleanCloud,
      needsCloudSave: false,
      archivedLocalRecord: null,
    };
  }

  const cloudMeaningful = hasMeaningfulDailyState(cleanCloud);
  if (!cloudMeaningful) {
    return {
      mergedState: cleanLocal,
      needsCloudSave: true,
      archivedLocalRecord: null,
    };
  }

  if (cleanCloud.dateKey === cleanLocal.dateKey) {
    const cloudTaskIds = new Set(cleanCloud.studyTasks.map((t) => t.id));
    const missingLocalTasks = cleanLocal.studyTasks.filter((t) => !cloudTaskIds.has(t.id));
    const mergedTasks = sanitizeStudyTasks([...cleanCloud.studyTasks, ...missingLocalTasks]);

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
