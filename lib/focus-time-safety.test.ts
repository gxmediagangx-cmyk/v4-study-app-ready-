import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBreakTimerState,
  computeStudyTaskTimings,
  syncFocusSecondsToLoggedMinutes,
  type StudyTask,
} from './daily-tracker.ts';

test('syncFocusSecondsToLoggedMinutes replaces focus time exactly with zero +1/+2 minute drift', () => {
  const t0 = 1_760_000_000_000;
  const task: StudyTask = {
    id: 'task_1',
    title: 'Physics Lecture',
    subject: 'Physics',
    completed: false,
    timerStartedAt: t0,
    timerFinishedAt: t0 + 95 * 60_000,
    focusAccumulatedSec: 90 * 60, // 90m exact
    focusCheckpointSec: 90 * 60,
    actualMinutes: undefined, // not logged yet
  };

  // Previously adding 20m delta would turn 90m into 110m! Exact sync sets it cleanly to 20m.
  const synced = syncFocusSecondsToLoggedMinutes(task, 20, t0 + 95 * 60_000);
  assert.equal(synced.focusAccumulatedSec, 20 * 60);
  assert.equal(synced.focusCheckpointSec, 20 * 60);
  assert.equal(computeStudyTaskTimings(synced, t0 + 95 * 60_000).focusedSec, 20 * 60);

  // Idle task without timerStartedAt stays untouched
  const idle: StudyTask = { id: 'idle', title: 'Arabic', subject: 'Arabic', completed: false };
  assert.equal(syncFocusSecondsToLoggedMinutes(idle, 25, t0).timerStartedAt, undefined);
});

test('syncFocusSecondsToLoggedMinutes keeps independent subtask focus totals exact', () => {
  const t0 = 1_760_000_000_000;
  const task: StudyTask = {
    id: 'task_sub',
    title: 'Chemistry Sheet',
    subject: 'Chemistry',
    completed: false,
    timerStartedAt: t0,
    focusAccumulatedSec: 50 * 60,
    focusCheckpointSec: 50 * 60,
    subtasks: [
      { id: 's1', title: 'Watch', completed: true, focusAccumulatedSec: 30 * 60, actualMinutes: 30 },
      { id: 's2', title: 'Solve', completed: false, focusAccumulatedSec: 20 * 60, actualMinutes: 20 },
    ],
  };

  // Update s2 from 20m to 45m -> s1 stays 30m, s2 becomes EXACT 45m, parent sum = EXACT 75m
  const updated = syncFocusSecondsToLoggedMinutes(task, 45, t0 + 60 * 60_000, 's2');
  assert.equal(updated.subtasks?.[0].focusAccumulatedSec, 30 * 60);
  assert.equal(updated.subtasks?.[1].focusAccumulatedSec, 45 * 60);
  assert.equal(updated.focusAccumulatedSec, 75 * 60);
});

test('syncFocusSecondsToLoggedMinutes anchors running timer to avoid double-counting elapsed seconds', () => {
  const t0 = 1_760_000_000_000;
  const now = t0 + 15 * 60_000;
  const running: StudyTask = {
    id: 'run_1',
    title: 'Math',
    subject: 'Math',
    completed: false,
    timerStartedAt: t0,
    focusAccumulatedSec: 10 * 60,
    focusResumedAt: t0 + 10 * 60_000, // 5m live segment
  };

  const synced = syncFocusSecondsToLoggedMinutes(running, 30, now);
  assert.equal(synced.focusAccumulatedSec, 30 * 60);
  assert.equal(synced.focusResumedAt, now);
  assert.equal(computeStudyTaskTimings(synced, now).focusedSec, 30 * 60);
  assert.equal(computeStudyTaskTimings(synced, now + 60_000).focusedSec, 31 * 60);
});

test('computeBreakTimerState tracks time since pause/stop and hides while focusing', () => {
  const t0 = 1_760_000_000_000;
  const now = t0 + 330_000; // 5m 30s later

  // No stop or pause -> not on break
  assert.equal(
    computeBreakTimerState({ tasks: [], nowMs: now }).isOnBreak,
    false
  );

  // Save & Stop sets sharedElapsedStoppedAt -> break shows 5:30 (330s)
  const stoppedState = computeBreakTimerState({
    tasks: [{ id: 'a', title: 'A', subject: 'S', completed: false, timerStartedAt: t0 - 600_000, timerFinishedAt: t0 }],
    sharedElapsedStoppedAt: t0,
    nowMs: now,
  });
  assert.equal(stoppedState.isOnBreak, true);
  assert.equal(stoppedState.breakSec, 330);

  // Pause timestamp overrides older finish timestamp
  const pausedState = computeBreakTimerState({
    tasks: [{ id: 'a', title: 'A', subject: 'S', completed: false, timerStartedAt: t0 - 600_000, timerFinishedAt: t0 - 120_000 }],
    localFocusPausedAt: t0 + 180_000, // paused 2m 30s ago
    nowMs: now,
  });
  assert.equal(pausedState.isOnBreak, true);
  assert.equal(pausedState.breakSec, 150);

  // Running task hides break timer completely
  const runningState = computeBreakTimerState({
    tasks: [{ id: 'a', title: 'A', subject: 'S', completed: false, timerStartedAt: t0, focusResumedAt: t0 }],
    sharedElapsedStoppedAt: t0 - 60_000,
    nowMs: now,
  });
  assert.equal(runningState.isOnBreak, false);
  assert.equal(runningState.breakSec, 0);
});

test('syncFocusSecondsToLoggedMinutes scales parent task across multiple timed subtasks exact to the second', () => {
  const t0 = 1_760_000_000_000;
  const now = t0 + 95 * 60_000;
  const task: StudyTask = {
    id: 'parent_multi',
    title: 'Full Physics Sheet',
    subject: 'Physics',
    completed: false,
    timerStartedAt: t0,
    timerFinishedAt: now,
    focusAccumulatedSec: 90 * 60, // 40m + 50m
    focusCheckpointSec: 90 * 60,
    subtasks: [
      { id: 's1', title: 'Part 1', completed: true, focusAccumulatedSec: 40 * 60 },
      { id: 's2', title: 'Part 2', completed: false, focusAccumulatedSec: 50 * 60 },
    ],
  };

  // Editing parent task total (subtaskId omitted/null) to 60m MUST sum to exact 60m (NOT 100m!)
  const scaled = syncFocusSecondsToLoggedMinutes(task, 60, now, null);
  const s1Sec = scaled.subtasks?.[0].focusAccumulatedSec ?? 0;
  const s2Sec = scaled.subtasks?.[1].focusAccumulatedSec ?? 0;
  assert.equal(s1Sec + s2Sec, 60 * 60);
  assert.equal(scaled.focusAccumulatedSec, 60 * 60);
  assert.ok(s2Sec > s1Sec, 'proportional ratio should keep Part 2 larger than Part 1');

  // Clearing parent task (undefined) zeroes all active subtasks cleanly
  const cleared = syncFocusSecondsToLoggedMinutes(task, undefined, now, null);
  assert.equal(cleared.subtasks?.[0].focusAccumulatedSec, 0);
  assert.equal(cleared.subtasks?.[1].focusAccumulatedSec, 0);
  assert.equal(cleared.focusAccumulatedSec, 0);
});

test('syncFocusSecondsToLoggedMinutes uses exact integer sum even with uneven subtask splits', () => {
  const t0 = 1_760_000_000_000;
  const now = t0 + 10 * 60_000;
  const task: StudyTask = {
    id: 'uneven',
    title: 'Quick Review',
    subject: 'Math',
    completed: false,
    timerStartedAt: t0,
    focusAccumulatedSec: 30,
    focusResumedAt: t0 + 30_000,
    subtasks: [
      { id: 'a', title: 'A', completed: false, focusAccumulatedSec: 10 },
      { id: 'b', title: 'B', completed: false, focusAccumulatedSec: 10 },
      { id: 'c', title: 'C', completed: false, focusAccumulatedSec: 10, focusResumedAt: t0 + 30_000 },
    ],
  };

  // Set total to 100s (1.666... min -> 1.7m = 102s) or 1.6m = 96s, test exact 101/100 remainder with 0.5m=30s -> 1.1m=66s -> 66%3=0; 1.0m=60s; 0.7m=42s; 1.67m=100s!
  const synced = syncFocusSecondsToLoggedMinutes(task, 1.67, now, null);
  const sum =
    (synced.subtasks?.[0].focusAccumulatedSec ?? 0) +
    (synced.subtasks?.[1].focusAccumulatedSec ?? 0) +
    (synced.subtasks?.[2].focusAccumulatedSec ?? 0);
  assert.equal(sum, Math.round(1.67 * 60));
  assert.equal(synced.focusAccumulatedSec, Math.round(1.67 * 60));
  assert.equal(synced.subtasks?.[2].focusResumedAt, now);
  assert.equal(synced.focusResumedAt, now);
});
