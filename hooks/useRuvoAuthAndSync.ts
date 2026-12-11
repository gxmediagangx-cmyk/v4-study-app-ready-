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
import { auth, googleProvider, testConnection } from '@/lib/firebase';
import {
  findLocalItemsMissingFromCloud,
  findLocalRecordsMissingFromCloud,
  mergeDailyStatesForSignIn,
} from '@/lib/cloud-merge';
import {
  saveArchivedRecordToCloud,
  saveDailyState,
  saveMistakeToCloud,
  saveOtherStuffToCloud,
  saveScheduleEventToCloud,
  saveStopwatchLogToCloud,
  saveTemplateToCloud,
  saveUserPreferences,
  subscribeToDailyState,
  subscribeToMistakes,
  subscribeToOtherStuff,
  subscribeToRecords,
  subscribeToScheduleEvents,
  subscribeToStopwatchLogs,
  subscribeToTemplates,
  subscribeToUserPreferences,
  upsertUserProfile,
} from '@/lib/firestore-sync';
import {
  createEmptyNextStudyFocus,
  createHydrationSafeState,
  createInitialDailyState,
  LIMITS,
  type DailyRecord,
  type DailyState,
  type MistakeEntry,
  type NextStudyFocusState,
  type OtherStuffItem,
  type StopwatchLogEntry,
  type StudyTemplate,
  type WeeklyScheduleEvent,
} from '@/lib/daily-tracker';
import {
  clearLocalMistakesCopy,
  clearLocalOtherStuffCopy,
  clearLocalRecordsCopy,
  clearLocalScheduleCopy,
  clearLocalStateOnly,
  clearLocalStopwatchLogsCopy,
  clearLocalTemplatesCopy,
  loadLocalMistakes,
  loadLocalNextFocus,
  loadLocalOtherStuff,
  loadLocalRecords,
  loadLocalSchedule,
  loadLocalState,
  loadLocalStopwatchLogs,
  loadLocalTemplates,
  loadSelectedAvatarId,
  saveLocalNextFocus,
  saveLocalState,
  saveSelectedAvatarId,
} from '@/lib/local-storage';
import type { SurfaceThemeId } from '@/lib/themes';
import {
  applySyncedThemeSurface,
  readStoredThemePreferences,
  THEME_CHANGE_EVENT,
  type ThemeChangeEventDetail,
} from '@/components/ThemeToggle';

function isPermissionDeniedSyncError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.includes('Missing or insufficient permissions') || raw.includes('PERMISSION_DENIED');
}

export function formatCloudErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (isPermissionDeniedSyncError(err)) {
    return 'Cloud sync was blocked by Firestore security rules. All your checkboxes and edits are saving locally — click Retry Sync once the latest firestore.rules are published.';
  }
  return raw || 'Failed to sync changes.';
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
  const [stopwatchLogs, setStopwatchLogs] = useState<StopwatchLogEntry[]>([]);
  const [selectedAvatarId, setSelectedAvatarId] = useState<string | null>(null);
  const [nextFocus, setNextFocus] = useState<NextStudyFocusState>(() =>
    createEmptyNextStudyFocus('')
  );
  const [hydrated, setHydrated] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNonce, setSyncNonce] = useState(0);

  const noteDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCloudStateRef = useRef<DailyState | null>(null);
  const stateExistsRef = useRef(false);
  const prefsExistsRef = useRef(false);
  const selectedAvatarIdRef = useRef<string | null>(null);
  const nextFocusRef = useRef<NextStudyFocusState>(createEmptyNextStudyFocus(''));
  const themeSurfaceRef = useRef<SurfaceThemeId | null>(null);
  const localRevisionRef = useRef(0);
  const syncedRevisionRef = useRef(0);
  const cloudBlockedRef = useRef(false);
  const latestDailyStateRef = useRef<DailyState>(dailyState);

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

  const syncUserPreferences = useCallback(
    (patch: {
      selectedAvatarId?: string | null;
      themeSurface?: SurfaceThemeId;
      nextFocus?: NextStudyFocusState;
    }) => {
      if (!user || !user.emailVerified || cloudBlockedRef.current) {
        return;
      }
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
        },
        prefsExistsRef.current
      )
        .then(() => {
          prefsExistsRef.current = true;
          setSyncError((prev) =>
            prev && prev.includes('Firestore security rules') ? null : prev
          );
        })
        .catch((err) => {
          if (isPermissionDeniedSyncError(err)) {
            cloudBlockedRef.current = true;
          }
          setSyncError(formatCloudErrorMessage(err));
        });
    },
    [user]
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
      setStopwatchLogs(loadLocalStopwatchLogs());
      setSelectedAvatarId(loadSelectedAvatarId());
      setNextFocus(loadLocalNextFocus(loadedState.dateKey));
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
    testConnection(user.uid);
    upsertUserProfile(user).catch((err) => {
      if (!cancelled) {
        if (isPermissionDeniedSyncError(err)) {
          cloudBlockedRef.current = true;
        }
        setSyncError(formatCloudErrorMessage(err));
      }
    });

    let stateMerged = false;
    let recordsMerged = false;
    let templatesMerged = false;
    let scheduleMerged = false;
    let mistakesMerged = false;
    let otherStuffMerged = false;
    let stopwatchLogsMerged = false;
    let prefsMerged = false;

    const unsubState = subscribeToDailyState(
      user.uid,
      (cloudState, exists, fromCache) => {
        if (cancelled) return;
        stateExistsRef.current = exists;
        setStateExistsInCloud(exists);

        if (cloudBlockedRef.current) {
          return;
        }

        if (!stateMerged && !fromCache) {
          stateMerged = true;
          const localState = loadLocalState();
          const mergeRes = mergeDailyStatesForSignIn({
            cloudState,
            cloudExists: exists,
            localState,
          });
          const mergedRev = ++localRevisionRef.current;
          latestDailyStateRef.current = mergeRes.mergedState;
          setDailyState(mergeRes.mergedState);
          if (mergeRes.needsCloudSave) {
            saveLocalState(mergeRes.mergedState);
            saveDailyState(user.uid, mergeRes.mergedState, exists)
              .then(() => {
                if (!cancelled) {
                  syncedRevisionRef.current = Math.max(syncedRevisionRef.current, mergedRev);
                  cloudBlockedRef.current = false;
                  stateExistsRef.current = true;
                  setStateExistsInCloud(true);
                  if (localRevisionRef.current === mergedRev) {
                    clearLocalStateOnly();
                  }
                }
              })
              .catch((err) => {
                if (!cancelled) {
                  if (isPermissionDeniedSyncError(err)) {
                    cloudBlockedRef.current = true;
                  }
                  setSyncError(formatCloudErrorMessage(err));
                }
              });
          } else {
            syncedRevisionRef.current = Math.max(syncedRevisionRef.current, mergedRev);
            clearLocalStateOnly();
          }
          if (mergeRes.archivedLocalRecord) {
            saveArchivedRecordToCloud(user.uid, mergeRes.archivedLocalRecord).catch((err) => {
              if (!cancelled) {
                if (isPermissionDeniedSyncError(err)) {
                  cloudBlockedRef.current = true;
                }
                setSyncError(formatCloudErrorMessage(err));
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
                cloudBlockedRef.current = false;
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
                  cloudBlockedRef.current = true;
                }
                setSyncError(formatCloudErrorMessage(err));
              }
            });
        }
      },
      (err) => {
        if (!cancelled) {
          if (isPermissionDeniedSyncError(err)) {
            cloudBlockedRef.current = true;
          }
          setSyncError(formatCloudErrorMessage(err));
        }
      }
    );

    const unsubRecords = subscribeToRecords(
      user.uid,
      (cloudRecords, fromCache) => {
        if (cancelled) return;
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
                if (!cancelled) clearLocalRecordsCopy();
              })
              .catch((err) => {
                if (!cancelled) setSyncError(formatCloudErrorMessage(err));
              });
          } else {
            clearLocalRecordsCopy();
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setRecords((prev) => (prev.length > 0 ? prev : loadLocalRecords()));
          setSyncError(formatCloudErrorMessage(err));
        }
      }
    );

    const unsubTemplates = subscribeToTemplates(
      user.uid,
      (cloudTemplates, fromCache) => {
        if (cancelled) return;
        setTemplates(cloudTemplates);
        if (!templatesMerged && !fromCache) {
          templatesMerged = true;
          const missing = findLocalItemsMissingFromCloud(
            loadLocalTemplates(),
            cloudTemplates,
            LIMITS.MAX_TEMPLATES
          );
          if (missing.length > 0) {
            Promise.all(missing.map((tpl) => saveTemplateToCloud(user.uid, tpl, false)))
              .then(() => {
                if (!cancelled) clearLocalTemplatesCopy();
              })
              .catch((err) => {
                if (!cancelled) setSyncError(formatCloudErrorMessage(err));
              });
          } else {
            clearLocalTemplatesCopy();
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setTemplates((prev) => (prev.length > 0 ? prev : loadLocalTemplates()));
          setSyncError(formatCloudErrorMessage(err));
        }
      }
    );

    const unsubSchedule = subscribeToScheduleEvents(
      user.uid,
      (cloudEvents, fromCache) => {
        if (cancelled) return;
        setScheduleEvents(cloudEvents);
        if (!scheduleMerged && !fromCache) {
          scheduleMerged = true;
          const missing = findLocalItemsMissingFromCloud(
            loadLocalSchedule(),
            cloudEvents,
            LIMITS.MAX_SCHEDULE_EVENTS
          );
          if (missing.length > 0) {
            Promise.all(missing.map((evt) => saveScheduleEventToCloud(user.uid, evt, false)))
              .then(() => {
                if (!cancelled) clearLocalScheduleCopy();
              })
              .catch((err) => {
                if (!cancelled) setSyncError(formatCloudErrorMessage(err));
              });
          } else {
            clearLocalScheduleCopy();
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setScheduleEvents((prev) => (prev.length > 0 ? prev : loadLocalSchedule()));
          setSyncError(formatCloudErrorMessage(err));
        }
      }
    );

    const unsubMistakes = subscribeToMistakes(
      user.uid,
      (cloudMistakes, fromCache) => {
        if (cancelled) return;
        setMistakes(cloudMistakes);
        if (!mistakesMerged && !fromCache) {
          mistakesMerged = true;
          const missing = findLocalItemsMissingFromCloud(
            loadLocalMistakes(),
            cloudMistakes,
            LIMITS.MAX_MISTAKES
          );
          if (missing.length > 0) {
            Promise.all(missing.map((entry) => saveMistakeToCloud(user.uid, entry, false)))
              .then(() => {
                if (!cancelled) clearLocalMistakesCopy();
              })
              .catch((err) => {
                if (!cancelled) setSyncError(formatCloudErrorMessage(err));
              });
          } else {
            clearLocalMistakesCopy();
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setMistakes((prev) => (prev.length > 0 ? prev : loadLocalMistakes()));
          setSyncError(formatCloudErrorMessage(err));
        }
      }
    );

    const unsubOtherStuff = subscribeToOtherStuff(
      user.uid,
      (cloudOther, fromCache) => {
        if (cancelled) return;
        setOtherStuff(cloudOther);
        if (!otherStuffMerged && !fromCache) {
          otherStuffMerged = true;
          const missing = findLocalItemsMissingFromCloud(
            loadLocalOtherStuff(),
            cloudOther,
            LIMITS.MAX_OTHER_STUFF
          );
          if (missing.length > 0) {
            Promise.all(missing.map((item) => saveOtherStuffToCloud(user.uid, item, false)))
              .then(() => {
                if (!cancelled) clearLocalOtherStuffCopy();
              })
              .catch((err) => {
                if (!cancelled) setSyncError(formatCloudErrorMessage(err));
              });
          } else {
            clearLocalOtherStuffCopy();
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setOtherStuff((prev) => (prev.length > 0 ? prev : loadLocalOtherStuff()));
          setSyncError(formatCloudErrorMessage(err));
        }
      }
    );

    const unsubPrefs = subscribeToUserPreferences(
      user.uid,
      (cloudPrefs, exists, fromCache) => {
        if (cancelled) return;
        prefsExistsRef.current = exists;

        if (!prefsMerged && !fromCache) {
          prefsMerged = true;
          if (!exists) {
            saveUserPreferences(
              user.uid,
              {
                selectedAvatarId: selectedAvatarIdRef.current,
                themeSurface: themeSurfaceRef.current ?? readStoredThemePreferences().surface,
                nextFocus: nextFocusRef.current,
              },
              false
            )
              .then(() => {
                if (!cancelled) prefsExistsRef.current = true;
              })
              .catch((err) => {
                if (!cancelled) setSyncError(formatCloudErrorMessage(err));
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
        }
      },
      (err) => {
        if (!cancelled) setSyncError(formatCloudErrorMessage(err));
      }
    );

    const unsubStopwatchLogs = subscribeToStopwatchLogs(
      user.uid,
      (cloudLogs, fromCache) => {
        if (cancelled) return;
        setStopwatchLogs(cloudLogs);
        if (!stopwatchLogsMerged && !fromCache) {
          stopwatchLogsMerged = true;
          const missing = findLocalItemsMissingFromCloud(
            loadLocalStopwatchLogs(),
            cloudLogs,
            LIMITS.MAX_STOPWATCH_LOGS
          );
          if (missing.length > 0) {
            Promise.all(missing.map((entry) => saveStopwatchLogToCloud(user.uid, entry)))
              .then(() => {
                if (!cancelled) clearLocalStopwatchLogsCopy();
              })
              .catch((err) => {
                if (!cancelled) setSyncError(formatCloudErrorMessage(err));
              });
          } else {
            clearLocalStopwatchLogsCopy();
          }
        }
      },
      (err) => {
        if (!cancelled) {
          setStopwatchLogs((prev) => (prev.length > 0 ? prev : loadLocalStopwatchLogs()));
          setSyncError(formatCloudErrorMessage(err));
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
      unsubStopwatchLogs();
      unsubPrefs();
    };
  }, [user, syncNonce]);

  const flushPendingNoteSave = useCallback(() => {
    if (noteDebounceRef.current) {
      clearTimeout(noteDebounceRef.current);
      noteDebounceRef.current = null;
      const pending = pendingCloudStateRef.current;
      pendingCloudStateRef.current = null;
      if (pending && user?.emailVerified && !cloudBlockedRef.current) {
        const rev = localRevisionRef.current;
        saveDailyState(user.uid, pending, stateExistsRef.current)
          .then(() => {
            syncedRevisionRef.current = Math.max(syncedRevisionRef.current, rev);
            cloudBlockedRef.current = false;
            stateExistsRef.current = true;
            setStateExistsInCloud(true);
          })
          .catch((err) => {
            if (isPermissionDeniedSyncError(err)) {
              cloudBlockedRef.current = true;
            }
            saveLocalState(latestDailyStateRef.current);
            setSyncError(formatCloudErrorMessage(err));
          });
      }
    }
  }, [user]);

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

      if (cloudBlockedRef.current) {
        pendingCloudStateRef.current = null;
        return;
      }

      const syncToCloud = () => {
        noteDebounceRef.current = null;
        pendingCloudStateRef.current = null;
        saveDailyState(user.uid, nextState, stateExistsRef.current)
          .then(() => {
            syncedRevisionRef.current = Math.max(syncedRevisionRef.current, rev);
            cloudBlockedRef.current = false;
            stateExistsRef.current = true;
            setStateExistsInCloud(true);
            if (localRevisionRef.current === rev) {
              clearLocalStateOnly();
            }
            setSyncError((prev) =>
              prev && prev.includes('Firestore security rules') ? null : prev
            );
          })
          .catch((err) => {
            if (isPermissionDeniedSyncError(err)) {
              cloudBlockedRef.current = true;
            }
            saveLocalState(latestDailyStateRef.current);
            setSyncError(formatCloudErrorMessage(err));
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
    [user]
  );

  const retryCloudSync = useCallback(() => {
    cloudBlockedRef.current = false;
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
    stopwatchLogs,
    setStopwatchLogs,
    selectedAvatarId,
    setSelectedAvatarId,
    selectedAvatarIdRef,
    nextFocus,
    setNextFocus,
    nextFocusRef,
    themeSurfaceRef,
    hydrated,
    syncError,
    setSyncError,
    flushPendingNoteSave,
    persistState,
    syncUserPreferences,
    retryCloudSync,
    handleSignIn,
    handleSignOut,
  };
}
