'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import type {
  BacklogJob,
  CoachDailyChecklistState,
  DailyMissionHistoryEntry,
  DailyRecord,
  DailyState,
  MissionRoutineTemplate,
  MistakeCoachSummary,
  MistakeEntry,
  NextStudyFocusState,
  OtherStuffItem,
  QuestionMission,
  QuestionMissionTemplate,
  StopwatchLogEntry,
  StudyTemplate,
  WeeklyScheduleEvent,
} from '@/lib/daily-tracker';
import type { StudyViewPreferences } from '@/lib/study-view-prefs';
import {
  loadLocalCodexPairing,
  saveLocalCodexPairing,
  type BacklogPreferences,
  type BacklogSubjectPreferences,
  type LocalCodexPairing,
} from '@/lib/local-storage';

export interface CodexStorageProbe {
  persistent: boolean;
  backend: string;
  providerLabel: string;
  reason?: string;
}

interface UseCodexBridgeParams {
  hydrated: boolean;
  user: User | null;
  dailyState: DailyState;
  records: DailyRecord[];
  templates: StudyTemplate[];
  scheduleEvents: WeeklyScheduleEvent[];
  mistakes: MistakeEntry[];
  otherStuff: OtherStuffItem[];
  mistakeCoachSummaries?: MistakeCoachSummary[];
  coachChecklistState?: CoachDailyChecklistState;
  questionMissions?: QuestionMission[];
  questionTemplates?: QuestionMissionTemplate[];
  backlogJobs?: BacklogJob[];
  backlogPrefs?: BacklogPreferences;
  backlogSubjects?: BacklogSubjectPreferences;
  stopwatchLogs?: StopwatchLogEntry[];
  missionTemplates?: MissionRoutineTemplate[];
  missionHistory?: DailyMissionHistoryEntry[];
  studyViewPrefs?: StudyViewPreferences;
  nextFocus?: NextStudyFocusState;
  selectedAvatarId?: string | null;
  showToast: (msg: string) => void;
}

export function useCodexBridge({
  hydrated,
  user,
  dailyState,
  records,
  templates,
  scheduleEvents,
  mistakes,
  otherStuff,
  mistakeCoachSummaries = [],
  coachChecklistState,
  questionMissions = [],
  questionTemplates = [],
  backlogJobs = [],
  backlogPrefs,
  backlogSubjects,
  stopwatchLogs = [],
  missionTemplates = [],
  missionHistory = [],
  studyViewPrefs,
  nextFocus,
  selectedAvatarId = null,
  showToast,
}: UseCodexBridgeParams) {
  const [codexPairing, setCodexPairing] = useState<LocalCodexPairing | null>(null);
  const [codexSyncing, setCodexSyncing] = useState(false);
  const [codexStatusError, setCodexStatusError] = useState<string | null>(null);
  const [codexStorage, setCodexStorage] = useState<CodexStorageProbe | null>(null);
  const codexSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        setCodexPairing(loadLocalCodexPairing());
      }
    });
    fetch('/api/codex/pair', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const probe = (await res.json()) as CodexStorageProbe;
        if (!cancelled && typeof probe?.persistent === 'boolean') {
          setCodexStorage(probe);
        }
      })
      .catch(() => {
        // Ignore offline storage probe failure
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const codexEnabled = Boolean(hydrated && codexPairing?.enabled && codexPairing.syncSecret);
  const codexSyncSecret = codexPairing?.syncSecret ?? '';
  const codexKeyId = codexPairing?.keyId ?? '';
  const codexPayloadJson = useMemo(
    () =>
      JSON.stringify({
        dailyState,
        records,
        templates,
        scheduleEvents,
        mistakes,
        otherStuff,
        mistakeCoachSummaries,
        coachChecklistState: coachChecklistState ?? null,
        questionMissions,
        questionTemplates,
        backlogJobs,
        backlogPrefs: backlogPrefs ?? null,
        backlogSubjects: backlogSubjects ?? null,
        stopwatchLogs,
        missionTemplates,
        missionHistory,
        studyViewPrefs: studyViewPrefs ?? null,
        nextFocus: nextFocus ?? null,
        selectedAvatarId,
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
    ]
  );
  const codexSnapshotJson = codexEnabled ? codexPayloadJson : '';

  const userUid = user?.uid ?? null;
  const userVerified = Boolean(user?.emailVerified);

  const getFirebaseAuthHeader = useCallback(async (): Promise<Record<string, string>> => {
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.emailVerified) return {};
    try {
      const idToken = await activeUser.getIdToken();
      return idToken ? { 'X-Firebase-Auth': `Bearer ${idToken}` } : {};
    } catch {
      return {};
    }
  }, []);

  const applyServerError = useCallback(async (res: Response): Promise<string> => {
    let parsed: { error?: string; storage?: CodexStorageProbe } | null = null;
    try {
      parsed = (await res.json()) as { error?: string; storage?: CodexStorageProbe };
    } catch {
      parsed = null;
    }

    if (res.status === 503) {
      if (parsed?.storage) {
        setCodexStorage(parsed.storage);
      }
      const msg =
        parsed?.error ||
        'Persistent Redis storage is not configured on this deployment yet. Connect Upstash Redis in Vercel Project -> Storage and redeploy.';
      setCodexStatusError(msg);
      return msg;
    }

    if (res.status === 401 || res.status === 403) {
      const msg =
        'This Codex key is no longer active on the server (or belongs to another account). Click Rotate Key to reconnect.';
      setCodexStatusError(msg);
      return msg;
    }

    return parsed?.error || `Codex sync returned HTTP ${res.status}.`;
  }, []);

  const pushCodexSnapshot = useCallback(
    async (pairingOverride?: LocalCodexPairing | null, manual = false) => {
      const activePairing = pairingOverride ?? codexPairing;
      if (!activePairing?.enabled || !activePairing.syncSecret) return;
      const bodyStr = codexPayloadJson;
      setCodexSyncing(true);
      try {
        const fbHeader = await getFirebaseAuthHeader();
        const res = await fetch('/api/codex/snapshot', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${activePairing.syncSecret}`,
            'Content-Type': 'application/json',
            ...fbHeader,
          },
          body: bodyStr,
        });
        if (res.ok) {
          const data = (await res.json()) as { updatedAtIso?: string };
          setCodexStatusError(null);
          setCodexPairing((prev) => {
            if (!prev || prev.syncSecret !== activePairing.syncSecret) return prev;
            const next = {
              ...prev,
              lastSyncedIso: data.updatedAtIso ?? new Date().toISOString(),
            };
            saveLocalCodexPairing(next);
            return next;
          });
        } else {
          const errMsg = await applyServerError(res);
          if (manual) {
            showToast(errMsg);
          }
        }
      } catch {
        if (manual) {
          showToast('Unable to reach Codex mirror while offline.');
        }
      } finally {
        setCodexSyncing(false);
      }
    },
    [
      codexPairing,
      codexPayloadJson,
      getFirebaseAuthHeader,
      applyServerError,
      showToast,
    ]
  );

  useEffect(() => {
    if (!codexEnabled || !codexSyncSecret || !codexSnapshotJson) return;
    if (codexStorage && !codexStorage.persistent) return;
    let cancelled = false;
    if (codexSyncTimerRef.current) {
      clearTimeout(codexSyncTimerRef.current);
    }
    codexSyncTimerRef.current = setTimeout(() => {
      (async () => {
        setCodexSyncing(true);
        try {
          const fbHeader = await getFirebaseAuthHeader();
          if (cancelled) return;
          const res = await fetch('/api/codex/snapshot', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${codexSyncSecret}`,
              'Content-Type': 'application/json',
              ...fbHeader,
            },
            body: codexSnapshotJson,
          });
          if (cancelled) return;
          if (!res.ok) {
            await applyServerError(res);
            return;
          }
          setCodexStatusError(null);
          const data = (await res.json()) as { updatedAtIso?: string };
          setCodexPairing((prev) => {
            if (!prev || prev.syncSecret !== codexSyncSecret) return prev;
            const next = {
              ...prev,
              lastSyncedIso: data.updatedAtIso ?? new Date().toISOString(),
            };
            saveLocalCodexPairing(next);
            return next;
          });
        } catch {
          // Ignore offline sync failures gracefully
        } finally {
          if (!cancelled) setCodexSyncing(false);
        }
      })();
    }, 600);
    return () => {
      cancelled = true;
      if (codexSyncTimerRef.current) {
        clearTimeout(codexSyncTimerRef.current);
        codexSyncTimerRef.current = null;
      }
    };
  }, [
    codexEnabled,
    codexKeyId,
    codexSyncSecret,
    codexSnapshotJson,
    codexStorage,
    userUid,
    userVerified,
    getFirebaseAuthHeader,
    applyServerError,
  ]);

  const handleGenerateCodexPairing = useCallback(async () => {
    try {
      const fbHeader = await getFirebaseAuthHeader();
      const res = await fetch('/api/codex/pair', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...fbHeader,
        },
        body: JSON.stringify({
          previousSyncSecret: codexPairing?.syncSecret ?? undefined,
        }),
      });
      if (!res.ok) {
        if (res.status === 429) {
          showToast('Too many key requests. Wait a moment and try again.');
          return;
        }
        const errMsg = await applyServerError(res);
        showToast(errMsg || 'Unable to generate Codex read-only token right now.');
        return;
      }
      const created = (await res.json()) as {
        keyId: string;
        readToken: string;
        syncSecret: string;
        storage?: CodexStorageProbe;
      };
      if (created.storage) {
        setCodexStorage(created.storage);
      }
      const nextPairing: LocalCodexPairing = {
        enabled: true,
        keyId: created.keyId,
        readToken: created.readToken,
        syncSecret: created.syncSecret,
        lastSyncedIso: new Date().toISOString(),
      };
      setCodexStatusError(null);
      setCodexPairing(nextPairing);
      saveLocalCodexPairing(nextPairing);
      await pushCodexSnapshot(nextPairing);
      showToast('Read-only Codex access key generated and synced.');
    } catch {
      showToast('Unable to generate Codex read-only token right now.');
    }
  }, [codexPairing, getFirebaseAuthHeader, applyServerError, pushCodexSnapshot, showToast]);

  const handleRevokeCodexPairing = useCallback(async () => {
    if (codexPairing?.syncSecret) {
      try {
        const fbHeader = await getFirebaseAuthHeader();
        await fetch('/api/codex/pair', {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${codexPairing.syncSecret}`,
            ...fbHeader,
          },
        });
      } catch {
        // Ignore network errors while disconnecting locally
      }
    }
    setCodexStatusError(null);
    setCodexPairing(null);
    saveLocalCodexPairing(null);
    showToast('Codex read-only access disconnected and token revoked.');
  }, [codexPairing, getFirebaseAuthHeader, showToast]);

  return {
    codexPairing,
    codexSyncing,
    codexStatusError,
    codexStorage,
    pushCodexSnapshot,
    handleGenerateCodexPairing,
    handleRevokeCodexPairing,
  };
}
