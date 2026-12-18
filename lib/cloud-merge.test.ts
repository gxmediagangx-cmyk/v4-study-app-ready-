import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStableTimestampFallback,
  findLocalItemsMissingFromCloud,
  findLocalRecordsMissingFromCloud,
  hasMeaningfulDailyState,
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
});
