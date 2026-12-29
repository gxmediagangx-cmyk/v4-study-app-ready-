import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLegacyRepairPayload,
  buildLegacyStopwatchFocusClearPayload,
  computeStableTimestampFallback,
  findLocalItemsMissingFromCloud,
  findLocalItemsToSyncToCloud,
  findLocalRecordsMissingFromCloud,
  hasMeaningfulDailyState,
  isAutoClearableSyncErrorMessage,
  mergeDailyStatesForSignIn,
} from './cloud-merge.ts';
import { createInitialDailyState, type DailyRecord } from './daily-tracker.ts';

describe('cloud-merge helpers', () => {
  it('detects empty vs meaningful daily state accurately', () => {
    const empty = createInitialDailyState(new Date(2026, 2, 10, 9, 0, 0));
    assert.equal(hasMeaningfulDailyState(empty), false);

    const withPrayer = {
      ...empty,
      prayers: { ...empty.prayers, fajr: true },
    };
    assert.equal(hasMeaningfulDailyState(withPrayer), true);

    const withNote = {
      ...empty,
      dayNote: 'Studied electrochemistry',
    };
    assert.equal(hasMeaningfulDailyState(withNote), true);
  });

  it('uploads offline guest state when cloud has no state yet', () => {
    const now = new Date(2026, 2, 10, 12, 0, 0);
    const local = createInitialDailyState(now);
    local.studyTasks = [
      { id: 'task_1', title: 'Physics ch 4', completed: true, subject: 'Physics' },
    ];
    local.prayers.fajr = true;

    const res = mergeDailyStatesForSignIn({
      cloudState: null,
      cloudExists: false,
      localState: local,
      now,
    });

    assert.equal(res.needsCloudSave, true);
    assert.equal(res.archivedLocalRecord, null);
    assert.equal(res.mergedState.studyTasks.length, 1);
    assert.equal(res.mergedState.studyTasks[0].title, 'Physics ch 4');
    assert.equal(res.mergedState.prayers.fajr, true);
  });

  it('merges same-day offline and cloud tasks, prayers, and notes without duplicates', () => {
    const now = new Date(2026, 2, 10, 14, 0, 0);
    const cloud = createInitialDailyState(now);
    cloud.studyTasks = [
      { id: 't1', title: 'Cloud task', completed: true, subject: 'Chemistry' },
    ];
    cloud.prayers.fajr = true;
    cloud.dayNote = 'Cloud reflection';

    const local = createInitialDailyState(now);
    local.studyTasks = [
      { id: 't1', title: 'Cloud task', completed: false, subject: 'Chemistry' },
      { id: 't2', title: 'Offline task', completed: false, subject: 'Biology' },
    ];
    local.prayers.dhuhr = true;
    local.socialConnections.talkedFiveFriends.count = 6;
    local.socialConnections.talkedFiveFriends.completed = true;
    local.dayNote = 'Offline reflection';

    const res = mergeDailyStatesForSignIn({
      cloudState: cloud,
      cloudExists: true,
      localState: local,
      now,
    });

    assert.equal(res.needsCloudSave, true);
    assert.equal(res.archivedLocalRecord, null);
    assert.deepEqual(
      res.mergedState.studyTasks.map((t) => t.id),
      ['t1', 't2']
    );
    assert.equal(res.mergedState.prayers.fajr, true);
    assert.equal(res.mergedState.prayers.dhuhr, true);
    assert.equal(res.mergedState.socialConnections.talkedFiveFriends.count, 6);
    assert.ok(res.mergedState.dayNote.includes('Cloud reflection'));
    assert.ok(res.mergedState.dayNote.includes('Offline reflection'));
  });

  it('archives offline work from a different day when cloud already has meaningful state', () => {
    const localDate = new Date(2026, 2, 9, 10, 0, 0);
    const cloudDate = new Date(2026, 2, 10, 10, 0, 0);

    const cloud = createInitialDailyState(cloudDate);
    cloud.studyTasks = [{ id: 'c1', title: 'Today study', completed: false }];

    const local = createInitialDailyState(localDate);
    local.studyTasks = [{ id: 'l1', title: 'Yesterday offline study', completed: true }];

    const res = mergeDailyStatesForSignIn({
      cloudState: cloud,
      cloudExists: true,
      localState: local,
      now: cloudDate,
    });

    assert.equal(res.needsCloudSave, false);
    assert.equal(res.mergedState.dateKey, cloud.dateKey);
    assert.ok(res.archivedLocalRecord !== null);
    assert.equal(res.archivedLocalRecord?.dateKey, local.dateKey);
    assert.equal(res.archivedLocalRecord?.studyTasks[0].title, 'Yesterday offline study');
  });

  it('deduplicates missing records and caps collection headroom', () => {
    const makeRec = (id: string, dateKey: string, score: number): DailyRecord => ({
      id,
      dayLabel: dateKey,
      dateKey,
      studyCompleted: 1,
      studyTotal: 1,
      prayersCompleted: 5,
      prayersTotal: 5,
      physicalDone: true,
      videoDone: false,
      friendsTalkedDone: true,
      friendsCalledDone: false,
      overallScore: score,
      studyTasks: [],
      prayers: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
      physicalNote: '',
      videoNote: '',
      friendsTalkedNote: '',
      friendsCalledNote: '',
      dayNote: '',
      archivedAtMs: 1000,
    });

    const cloud = [makeRec('rec_1', '2026-03-01', 90)];
    const local = [
      makeRec('rec_1_dup', '2026-03-01', 90),
      makeRec('rec_2', '2026-03-02', 95),
    ];

    const missing = findLocalRecordsMissingFromCloud(local, cloud, 10);
    assert.deepEqual(
      missing.map((r) => r.id),
      ['rec_2']
    );

    const missingItems = findLocalItemsMissingFromCloud(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      [{ id: 'a' }],
      2
    );
    assert.deepEqual(
      missingItems.map((i) => i.id),
      ['b']
    );
  });

  it('extracts deterministic fallback timestamps from document IDs', () => {
    assert.equal(computeStableTimestampFallback('rec_2026-03-10_1773158400000'), 1773158400000);
    assert.equal(computeStableTimestampFallback('tpl_1773158400000_ab12'), 1773158400000);
    assert.equal(computeStableTimestampFallback('no_timestamp_here'), 0);
  });

  it('treats retainedTaskTimers as meaningful and merges same-day deleted timers keeping dropped focus', () => {
    const now = new Date(2026, 2, 10, 15, 0, 0);
    const t0 = now.getTime() - 600_000;
    const t1 = now.getTime() - 300_000;

    const retainedOnly = {
      ...createInitialDailyState(now),
      retainedTaskTimers: [
        {
          taskId: 'task_a',
          taskTitle: 'Deleted early task',
          subject: 'Physics',
          timerStartedAt: t0,
          timerFinishedAt: t1,
          focusedSec: 0,
          deletedAtMs: t1,
        },
      ],
    };
    assert.equal(hasMeaningfulDailyState(retainedOnly), true);

    const cloud = {
      ...createInitialDailyState(now),
      retainedTaskTimers: [
        {
          taskId: 'task_a',
          taskTitle: 'Deleted early task',
          subject: 'Physics',
          timerStartedAt: t0 + 60_000,
          timerFinishedAt: t1,
          focusedSec: 240,
          deletedAtMs: t1,
        },
      ],
    };
    const res = mergeDailyStatesForSignIn({
      cloudState: cloud,
      cloudExists: true,
      localState: retainedOnly,
      now,
    });
    assert.equal(res.needsCloudSave, true);
    assert.equal(res.mergedState.retainedTaskTimers?.length, 1);
    assert.equal(res.mergedState.retainedTaskTimers?.[0].timerStartedAt, t0);
    assert.equal(res.mergedState.retainedTaskTimers?.[0].focusedSec, 0);
  });

  it('merges open retainedTaskTimers by keeping timerFinishedAt omitted until stopped on either side', () => {
    const now = new Date(2026, 2, 10, 15, 30, 0);
    const t0 = now.getTime() - 900_000;
    const t1 = now.getTime() - 600_000;
    const t2 = now.getTime() - 120_000;

    const openEntry = {
      taskId: 'task_open',
      taskTitle: 'Independent elapsed',
      subject: 'Math',
      timerStartedAt: t0,
      focusedSec: 180,
      deletedAtMs: t1,
    };

    const bothOpen = mergeDailyStatesForSignIn({
      cloudState: { ...createInitialDailyState(now), retainedTaskTimers: [openEntry] },
      cloudExists: true,
      localState: { ...createInitialDailyState(now), retainedTaskTimers: [{ ...openEntry, deletedAtMs: t1 + 1000 }] },
      now,
    });
    assert.equal(bothOpen.mergedState.retainedTaskTimers?.length, 1);
    assert.equal('timerFinishedAt' in bothOpen.mergedState.retainedTaskTimers![0], false);

    const oneStopped = mergeDailyStatesForSignIn({
      cloudState: { ...createInitialDailyState(now), retainedTaskTimers: [openEntry] },
      cloudExists: true,
      localState: {
        ...createInitialDailyState(now),
        retainedTaskTimers: [{ ...openEntry, timerFinishedAt: t2, deletedAtMs: t1 }],
      },
      now,
    });
    assert.equal(oneStopped.mergedState.retainedTaskTimers?.length, 1);
    assert.equal(oneStopped.mergedState.retainedTaskTimers?.[0].timerFinishedAt, t2);
  });

  it('merges independent sharedElapsedStartedAt/sharedElapsedStoppedAt cleanly across devices', () => {
    const now = new Date(2026, 2, 10, 16, 0, 0);
    const t0 = now.getTime() - 1_200_000;
    const t1 = now.getTime() - 900_000;
    const tStop = now.getTime() - 300_000;
    const tResume = now.getTime() - 60_000;

    const elapsedOnly = {
      ...createInitialDailyState(now),
      sharedElapsedStartedAt: t0,
    };
    assert.equal(hasMeaningfulDailyState(elapsedOnly), true);

    // Explicit Save & Stop on cloud beats a stale open local copy without newer resumed work
    const stoppedWins = mergeDailyStatesForSignIn({
      cloudState: {
        ...createInitialDailyState(now),
        sharedElapsedStartedAt: t1,
        sharedElapsedStoppedAt: tStop,
      },
      cloudExists: true,
      localState: elapsedOnly,
      now,
    });
    assert.equal(stoppedWins.mergedState.sharedElapsedStartedAt, t0);
    assert.equal(stoppedWins.mergedState.sharedElapsedStoppedAt, tStop);

    // Newer active task resumed/started after stop clears sharedElapsedStoppedAt
    const newerResumeWins = mergeDailyStatesForSignIn({
      cloudState: {
        ...createInitialDailyState(now),
        sharedElapsedStartedAt: t0,
        sharedElapsedStoppedAt: tStop,
      },
      cloudExists: true,
      localState: {
        ...createInitialDailyState(now),
        sharedElapsedStartedAt: t1,
        studyTasks: [
          {
            id: 'task_new',
            title: 'Resumed offline',
            completed: false,
            timerStartedAt: tResume,
            focusResumedAt: tResume,
            focusAccumulatedSec: 0,
          },
        ],
      },
      now,
    });
    assert.equal(newerResumeWins.mergedState.sharedElapsedStartedAt, t0);
    assert.equal('sharedElapsedStoppedAt' in newerResumeWins.mergedState, false);
  });

  it('preserves unsynced local edits on existing same-day study tasks (timers, splits, labels, subtasks)', () => {
    const now = new Date(2026, 11, 25, 18, 0, 0);
    const tStart = now.getTime() - 3_600_000;
    const tResume = now.getTime() - 60_000;

    const cloud = createInitialDailyState(now);
    cloud.studyTasks = [
      {
        id: 'task_phys',
        title: 'Physics Ch 3',
        completed: false,
        subject: 'Physics',
        subtasks: [{ id: 's1', title: 'Watch lecture', completed: false, actualMinutes: 20 }],
        timerStartedAt: tStart + 120_000,
        focusAccumulatedSec: 1200,
        focusCheckpointSec: 1200,
        focusSplits: [1200],
      },
    ];

    const local = createInitialDailyState(now);
    local.studyTasks = [
      {
        id: 'task_phys',
        title: 'Physics Ch 3',
        completed: false,
        subject: 'Physics',
        subtasks: [
          { id: 's1', title: 'Watch lecture', completed: true, actualMinutes: 48 },
          { id: 's2', title: 'Solve problems', completed: false },
        ],
        timerStartedAt: tStart,
        focusAccumulatedSec: 2880,
        focusCheckpointSec: 2880,
        focusResumedAt: tResume,
        focusSplits: [1200, 1680],
        focusSplitLabels: ['Part 1', 'Part 2'],
        focusSplitSubtaskIds: ['s1', 's2'],
      },
    ];

    const res = mergeDailyStatesForSignIn({
      cloudState: cloud,
      cloudExists: true,
      localState: local,
      now,
    });

    assert.equal(res.needsCloudSave, true);
    const merged = res.mergedState.studyTasks[0];
    assert.equal(merged.timerStartedAt, tStart);
    assert.equal(merged.focusAccumulatedSec, 2880);
    assert.equal(merged.focusCheckpointSec, 2880);
    assert.equal(merged.focusResumedAt, tResume);
    assert.deepEqual(merged.focusSplits, [1200, 1680]);
    assert.deepEqual(merged.focusSplitLabels, ['Part 1', 'Part 2']);
    assert.deepEqual(merged.focusSplitSubtaskIds, ['s1', 's2']);
    assert.equal(merged.subtasks?.length, 2);
    assert.equal(merged.subtasks?.[0].completed, true);
    assert.equal(merged.subtasks?.[0].actualMinutes, 48);
    assert.equal(merged.subtasks?.[1].id, 's2');
  });

  it('finds both missing items and newer local edits on existing IDs within headroom', () => {
    const cloud = [
      { id: 'm1', updatedAtMs: 1000, label: 'old cloud' },
      { id: 'm2', updatedAtMs: 5000, label: 'newer cloud' },
    ];
    const local = [
      { id: 'm1', updatedAtMs: 2500, label: 'edited offline' },
      { id: 'm2', updatedAtMs: 2000, label: 'stale local' },
      { id: 'm3', updatedAtMs: 3000, label: 'brand new offline' },
      { id: 'm4', updatedAtMs: 4000, label: 'over cap' },
    ];

    const candidates = findLocalItemsToSyncToCloud(local, cloud, 3);
    assert.deepEqual(
      candidates.map((c) => ({ id: c.item.id, existsInCloud: c.existsInCloud })),
      [
        { id: 'm1', existsInCloud: true },
        { id: 'm3', existsInCloud: false },
      ]
    );
  });

  it('auto-clears all blocked/permission/local-check sync error banners but keeps unrelated errors', () => {
    assert.equal(
      isAutoClearableSyncErrorMessage(
        'Cloud sync was blocked by Firestore security rules (write state/current)...'
      ),
      true
    );
    assert.equal(
      isAutoClearableSyncErrorMessage(
        'Cloud sync was blocked because your Google sign-in token is not marked email-verified...'
      ),
      true
    );
    assert.equal(
      isAutoClearableSyncErrorMessage(
        'Cloud sync was blocked by an account ownership mismatch...'
      ),
      true
    );
    assert.equal(
      isAutoClearableSyncErrorMessage(
        'Cloud sync was blocked by a data check before reaching Firestore rules...'
      ),
      true
    );
    assert.equal(
      isAutoClearableSyncErrorMessage('Firebase Firestore quota was exceeded...'),
      false
    );
    assert.equal(isAutoClearableSyncErrorMessage(null), false);
  });

  it('keeps a newer meaningful offline day active and archives the older cloud day instead of rolling back', () => {
    const cloudDate = new Date(2026, 11, 25, 22, 0, 0);
    const localDate = new Date(2026, 11, 26, 8, 0, 0);

    const cloud = createInitialDailyState(cloudDate);
    cloud.studyTasks = [{ id: 'old_1', title: 'Yesterday physics', completed: true }];

    const local = createInitialDailyState(localDate);
    local.studyTasks = [{ id: 'new_1', title: 'Today math', completed: false }];

    const res = mergeDailyStatesForSignIn({
      cloudState: cloud,
      cloudExists: true,
      localState: local,
      hasLocalState: true,
      now: localDate,
    });

    assert.equal(res.needsCloudSave, true);
    assert.equal(res.mergedState.dateKey, local.dateKey);
    assert.equal(res.mergedState.studyTasks[0].title, 'Today math');
    assert.equal(res.archivedLocalRecord, null);
    assert.ok(res.archivedCloudRecord);
    assert.equal(res.archivedCloudRecord?.dateKey, cloud.dateKey);
    assert.equal(res.archivedCloudRecord?.studyTasks[0].title, 'Yesterday physics');
  });

  it('keeps an explicitly saved empty NEW day active offline instead of snapping back to yesterday on Firebase', () => {
    const cloudDate = new Date(2026, 11, 25, 22, 0, 0);
    const localDate = new Date(2026, 11, 26, 7, 30, 0);

    const cloud = createInitialDailyState(cloudDate);
    cloud.studyTasks = [{ id: 'old_1', title: 'Yesterday chemistry', completed: true }];

    const freshLocalNewDay = createInitialDailyState(localDate);

    const res = mergeDailyStatesForSignIn({
      cloudState: cloud,
      cloudExists: true,
      localState: freshLocalNewDay,
      hasLocalState: true,
      now: localDate,
    });

    assert.equal(res.needsCloudSave, true);
    assert.equal(res.mergedState.dateKey, freshLocalNewDay.dateKey);
    assert.equal(res.mergedState.studyTasks.length, 0);
    assert.ok(res.archivedCloudRecord);
    assert.equal(res.archivedCloudRecord?.dateKey, cloud.dateKey);
  });

  it('builds a legacy repair update payload that preserves omitted fields and valid timestamps', () => {
    const serverSentinel = { __type: 'serverTimestamp' };

    // Case 1: valid createdAt + valid createdAtMs -> omit createdAt so Firestore keeps exact Timestamp, preserve createdAtMs
    const keepTs = buildLegacyRepairPayload({
      existingData: {
        createdAt: { seconds: 100 },
        createdAtMs: 1700000000000,
        studyViewPrefs: { sortBy: 'subject' },
      },
      uid: 'user_123',
      createFields: {
        themeSurface: 'iron-man-mark-85',
        createdAtMs: 1799999999999,
      },
      hasValidCreatedAt: true,
      serverNow: serverSentinel,
    });
    assert.equal(keepTs.ownerId, 'user_123');
    assert.equal(keepTs.themeSurface, 'iron-man-mark-85');
    assert.equal(keepTs.updatedAt, serverSentinel);
    assert.equal('createdAt' in keepTs, false);
    assert.equal(keepTs.createdAtMs, 1700000000000);
    // Omitted existing fields are not overwritten when applied via updateDoc
    assert.equal('studyViewPrefs' in keepTs, false);

    // Case 2: missing/invalid createdAt + negative/NaN createdAtMs -> backfill createdAt and keep caller createdAtMs
    const backfillTs = buildLegacyRepairPayload({
      existingData: {
        createdAt: 'legacy-string',
        createdAtMs: -5,
      },
      uid: 'user_123',
      createFields: {
        themeSurface: 'dark',
        createdAtMs: 1799999999999,
      },
      hasValidCreatedAt: false,
      serverNow: serverSentinel,
    });
    assert.equal(backfillTs.ownerId, 'user_123');
    assert.equal(backfillTs.createdAt, serverSentinel);
    assert.equal(backfillTs.updatedAt, serverSentinel);
    assert.equal(backfillTs.createdAtMs, 1799999999999);
  });

  it('builds a legacy stopwatch focus-clear repair payload matching stopwatchLogs rules', () => {
    const serverSentinel = { __type: 'serverTimestamp' };

    const repaired = buildLegacyStopwatchFocusClearPayload({
      existingData: { createdAt: 'bad-timestamp' },
      uid: 'user_abc',
      clearSplitMeta: true,
      hasValidCreatedAt: false,
      serverNow: serverSentinel,
    });
    assert.equal(repaired.ownerId, 'user_abc');
    assert.equal(repaired.createdAt, serverSentinel);
    assert.equal('updatedAt' in repaired, false);
    assert.equal(repaired.focusedSec, 0);
    assert.equal(repaired.splitSec, 0);
    assert.equal(repaired.loggedMinutes, 0);
    assert.deepEqual(repaired.splits, []);
    assert.equal(repaired.splitName, '');
    assert.deepEqual(repaired.splitLabels, []);

    const ownerOnly = buildLegacyStopwatchFocusClearPayload({
      existingData: { createdAt: { seconds: 100 } },
      uid: 'user_abc',
      clearSplitMeta: false,
      hasValidCreatedAt: true,
      serverNow: serverSentinel,
    });
    assert.equal(ownerOnly.ownerId, 'user_abc');
    assert.equal('createdAt' in ownerOnly, false);
    assert.equal('updatedAt' in ownerOnly, false);
    assert.equal('splitName' in ownerOnly, false);
    assert.equal('splitLabels' in ownerOnly, false);
  });

  it('treats sleep entry as meaningful and merges same-day sleep preferring newer updatedAtMs', () => {
    const now = new Date(2026, 11, 29, 7, 15, 0);
    const empty = createInitialDailyState(now);
    const sleepOnly = {
      ...empty,
      sleep: { bedtime: '23:30', wakeTime: '06:30', note: 'Slept well', updatedAtMs: 5000 },
    };
    assert.equal(hasMeaningfulDailyState(sleepOnly), true);

    const cloud = {
      ...empty,
      sleep: { bedtime: '23:45', wakeTime: '06:45', note: 'Alarm on', updatedAtMs: 3000 },
    };
    const res = mergeDailyStatesForSignIn({
      cloudState: cloud,
      cloudExists: true,
      localState: sleepOnly,
      now,
    });
    assert.equal(res.needsCloudSave, true);
    assert.equal(res.mergedState.sleep?.bedtime, '23:30');
    assert.equal(res.mergedState.sleep?.wakeTime, '06:30');
    assert.ok(res.mergedState.sleep?.note.includes('Alarm on'));
    assert.ok(res.mergedState.sleep?.note.includes('Slept well'));
  });
});



