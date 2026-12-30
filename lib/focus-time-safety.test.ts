import assert from 'node:assert/strict';
import test from 'node:test';
import {
  completeSubtaskWithFocusSplit,
  computeBreakTimerState,
  computeCurrentFocusSplitSec,
  computeSharedStudySessionStats,
  computeStudyTaskTimings,
  computeSubjectTimeStats,
  computeSubtaskFocusBreakdown,
  continueStudyTaskFocus,
  finishStudyTaskTimer,
  normalizeStopwatchDialDisplayMode,
  recordStudyTaskFocusSplit,
  resolveDisplayedActualMinutes,
  resolveStopwatchDialDisplay,
  sanitizeStudyTasks,
  shouldKeepContinuousTaskDial,
  startStudyTaskTimer,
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

  // Idle task without timerStartedAt calculates into focusedSec without spawning a fake running elapsed timer
  const idle: StudyTask = { id: 'idle', title: 'Arabic', subject: 'Arabic', completed: false };
  const idleSynced = syncFocusSecondsToLoggedMinutes(idle, 25, t0);
  assert.equal(idleSynced.timerStartedAt, undefined);
  assert.equal(idleSynced.focusAccumulatedSec, 25 * 60);
  assert.equal(idleSynced.focusCheckpointSec, 25 * 60);
  assert.equal(computeStudyTaskTimings(idleSynced, t0).focusedSec, 25 * 60);
  assert.equal(computeStudyTaskTimings(idleSynced, t0).elapsedSec, 0);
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

test('unstarted task & subtask manual actualMinutes calculate into Focused time and survive sanitize & Start without double-counting', () => {
  const t0 = 1_760_000_000_000;

  // 1) Task with no stopwatch started yet: manual 25m updates focusedSec across task, subject, and shared stats
  const idleTask: StudyTask = {
    id: 'idle_task',
    title: 'Organic Chemistry',
    subject: 'Chemistry',
    completed: false,
    actualMinutes: 25,
  };
  const syncedIdle = sanitizeStudyTasks([
    syncFocusSecondsToLoggedMinutes(idleTask, 25, t0),
  ])[0];

  assert.equal(syncedIdle.timerStartedAt, undefined);
  assert.equal(syncedIdle.focusAccumulatedSec, 25 * 60);
  assert.equal(computeStudyTaskTimings(syncedIdle, t0).status, 'idle');
  assert.equal(computeStudyTaskTimings(syncedIdle, t0).focusedSec, 25 * 60);
  assert.equal(computeSubjectTimeStats([syncedIdle], t0).Chemistry?.focusedSec, 25 * 60);
  assert.equal(computeSharedStudySessionStats([syncedIdle], t0).totalFocusedSec, 25 * 60);
  assert.equal(computeSharedStudySessionStats([syncedIdle], t0).sharedElapsedSec, 0);

  // 2) Starting stopwatch later continues cleanly from 25:00 and finishing 5m later totals 30m exact (no double-count)
  const startedLater = startStudyTaskTimer(syncedIdle, t0 + 60_000);
  assert.equal(computeStudyTaskTimings(startedLater, t0 + 60_000).focusedSec, 25 * 60);
  assert.equal(computeStudyTaskTimings(startedLater, t0 + 6 * 60_000).focusedSec, 30 * 60);
  const finishedLater = finishStudyTaskTimer(startedLater, t0 + 6 * 60_000);
  assert.equal(finishedLater.actualMinutes, 30);
  assert.equal(computeStudyTaskTimings(finishedLater, t0 + 6 * 60_000).focusedSec, 30 * 60);

  // Start Fresh on a finished task still resets watch clock to 00:00
  const restartedFresh = startStudyTaskTimer(finishedLater, t0 + 10 * 60_000);
  assert.equal(computeStudyTaskTimings(restartedFresh, t0 + 10 * 60_000).focusedSec, 0);

  // 3) Unstarted task with subtasks: editing a single subtask sets that subtask's focus directly
  const idleWithSubs: StudyTask = {
    id: 'idle_subs',
    title: 'Calc Problems',
    subject: 'Mathematics',
    completed: false,
    subtasks: [
      { id: 's1', title: 'Set A', completed: false },
      { id: 's2', title: 'Set B', completed: false, actualMinutes: 15 },
    ],
  };
  const syncedSub = syncFocusSecondsToLoggedMinutes(idleWithSubs, 15, t0, 's2');
  const subBreakdown = computeSubtaskFocusBreakdown(syncedSub, t0);
  assert.equal(subBreakdown.items[0].focusSec, 0);
  assert.equal(subBreakdown.items[1].focusSec, 15 * 60);
  assert.equal(computeStudyTaskTimings(syncedSub, t0).focusedSec, 15 * 60);

  // Clearing idle task returns focusAccumulatedSec to undefined / 0 cleanly
  const clearedIdle = syncFocusSecondsToLoggedMinutes(syncedIdle, undefined, t0);
  assert.equal(clearedIdle.focusAccumulatedSec, undefined);
  assert.equal(computeStudyTaskTimings(clearedIdle, t0).focusedSec, 0);
});

test('resolveDisplayedActualMinutes surfaces stopwatch focus minutes in the Actual input field', () => {
  // Watch ran 30m before Actual was ever saved -> displays 30
  assert.equal(resolveDisplayedActualMinutes(undefined, 30 * 60), 30);
  // Previously saved 15m, watch continued to 30m -> displays 30
  assert.equal(resolveDisplayedActualMinutes(15, 30 * 60), 30);
  // Watch reset to 0 after logged 15m -> displays logged 15m
  assert.equal(resolveDisplayedActualMinutes(15, 0), 15);
  // Exact 2-decimal manual minutes matching focus seconds stays exact (12.25m = 735s)
  assert.equal(resolveDisplayedActualMinutes(12.25, 735), 12.25);
  // Nothing logged and watch at 0 -> blank (undefined)
  assert.equal(resolveDisplayedActualMinutes(undefined, 0), undefined);
});

test('resolveStopwatchDialDisplay switches cleanly between Default and Current Split for both Just a Split and Add as Subtask', () => {
  assert.equal(normalizeStopwatchDialDisplayMode(undefined), 'default');
  assert.equal(normalizeStopwatchDialDisplayMode('other'), 'default');
  assert.equal(normalizeStopwatchDialDisplayMode('split'), 'split');

  const t0 = 1_760_000_000_000;
  // 1) Task started without subtasks and focused for 15 minutes (900s)
  const started = startStudyTaskTimer(
    {
      id: 't_split_watch',
      title: 'Organic Synthesis',
      subject: 'Chemistry',
      plannedMinutes: 45,
      completed: false,
    },
    t0
  );
  const tSplit1 = t0 + 15 * 60_000;
  const splitBefore = computeCurrentFocusSplitSec(started, tSplit1);
  assert.equal(splitBefore, 900);

  // Case A: Saved as Just a Split -> new split runs for 2m 30s (150s)
  const afterJustSplit = recordStudyTaskFocusSplit(started, tSplit1, {
    splitName: 'Split 1',
    addAsSubtask: false,
  }).task;
  const tAfter1 = tSplit1 + 150_000;
  const totalAfter1 = computeStudyTaskTimings(afterJustSplit, tAfter1).focusedSec;
  const currentSplit1 = computeCurrentFocusSplitSec(afterJustSplit, tAfter1);
  assert.equal(totalAfter1, 1050);
  assert.equal(currentSplit1, 150);

  const defaultDisplay1 = resolveStopwatchDialDisplay({
    displayMode: 'default',
    taskFocusedSec: totalAfter1,
    taskPlannedSec: 45 * 60,
    taskOverTarget: false,
    currentSplitSec: currentSplit1,
    subtaskInfo: null,
  });
  assert.equal(defaultDisplay1.watchFocusSec, 1050);
  assert.equal(defaultDisplay1.watchFocusLabel, 'Focused Time');
  assert.equal(defaultDisplay1.watchPlannedSec, 45 * 60);

  const splitDisplay1 = resolveStopwatchDialDisplay({
    displayMode: 'split',
    taskFocusedSec: totalAfter1,
    taskPlannedSec: 45 * 60,
    taskOverTarget: false,
    currentSplitSec: currentSplit1,
    subtaskInfo: null,
  });
  assert.equal(splitDisplay1.isShowingCurrentSplit, true);
  assert.equal(splitDisplay1.watchFocusSec, 150);
  assert.equal(splitDisplay1.watchFocusLabel, 'Current Split');
  assert.equal(splitDisplay1.watchPlannedSec, null);
  assert.equal(splitDisplay1.watchOverTarget, false);

  // Case B: Saved as Add as Subtask at 15m -> even though a subtask now exists, Current Split mode still shows ONLY the new split starting from 00:00
  const afterAddSubtask = recordStudyTaskFocusSplit(started, tSplit1, {
    splitName: 'Part 1: Mechanisms',
    addAsSubtask: true,
  }).task;
  assert.equal(afterAddSubtask.subtasks?.length, 1);
  // Immediately at the moment of split, current split is 00:00
  assert.equal(computeCurrentFocusSplitSec(afterAddSubtask, tSplit1), 0);

  const tAfter2 = tSplit1 + 45_000; // 45s into the new split after creating the subtask
  const totalAfter2 = computeStudyTaskTimings(afterAddSubtask, tAfter2).focusedSec;
  const currentSplit2 = computeCurrentFocusSplitSec(afterAddSubtask, tAfter2);
  assert.equal(currentSplit2, 45);

  const subContext = {
    stepNumber: 1,
    focusSec: 945,
    plannedSec: 15 * 60,
    isOverTarget: true,
  };

  const splitDisplayWithSubtask = resolveStopwatchDialDisplay({
    displayMode: 'split',
    taskFocusedSec: totalAfter2,
    taskPlannedSec: 45 * 60,
    taskOverTarget: false,
    currentSplitSec: currentSplit2,
    subtaskInfo: subContext,
  });
  assert.equal(splitDisplayWithSubtask.watchFocusSec, 45);
  assert.equal(splitDisplayWithSubtask.watchFocusLabel, 'Current Split');
  assert.equal(splitDisplayWithSubtask.watchPlannedSec, null);
  assert.equal(splitDisplayWithSubtask.watchOverTarget, false);

  // Switching back to Default restores Step 1 Focus cleanly
  const backToDefault = resolveStopwatchDialDisplay({
    displayMode: 'default',
    taskFocusedSec: totalAfter2,
    taskPlannedSec: 45 * 60,
    taskOverTarget: false,
    currentSplitSec: currentSplit2,
    subtaskInfo: subContext,
  });
  assert.equal(backToDefault.watchFocusSec, 945);
  assert.equal(backToDefault.watchFocusLabel, 'Step 1 Focus');
  assert.equal(backToDefault.watchOverTarget, true);
});

test('shouldKeepContinuousTaskDial prevents main dial from resetting to 00:00 on finish task or finish subtask', () => {
  assert.equal(
    shouldKeepContinuousTaskDial({
      taskCompleted: true,
      hasSubtask: true,
      hasCompletedSubtask: true,
      hasExplicitSubtaskSelection: true,
    }),
    true
  );
  assert.equal(
    shouldKeepContinuousTaskDial({
      taskCompleted: false,
      hasSubtask: false,
      hasCompletedSubtask: false,
      hasExplicitSubtaskSelection: false,
    }),
    true
  );
  assert.equal(
    shouldKeepContinuousTaskDial({
      taskCompleted: false,
      hasSubtask: true,
      hasCompletedSubtask: true,
      hasExplicitSubtaskSelection: false,
    }),
    true
  );
  assert.equal(
    shouldKeepContinuousTaskDial({
      taskCompleted: false,
      hasSubtask: true,
      hasCompletedSubtask: true,
      hasExplicitSubtaskSelection: true,
    }),
    false
  );
  assert.equal(
    shouldKeepContinuousTaskDial({
      taskCompleted: false,
      hasSubtask: true,
      hasCompletedSubtask: false,
      hasExplicitSubtaskSelection: false,
    }),
    false
  );
});

test('finishing a subtask or full task keeps focus and elapsed time intact for Continue Focus', () => {
  const t0 = 1_760_000_000_000;
  const started = startStudyTaskTimer(
    {
      id: 't_continue_1',
      title: 'Thermodynamics Problems',
      subject: 'Physics',
      completed: false,
      subtasks: [
        { id: 's1', title: 'Part 1', completed: false },
        { id: 's2', title: 'Part 2', completed: false },
        { id: 's_bonus', title: 'Bonus', completed: false, isBonus: true },
      ],
    },
    t0,
    's1'
  );

  const afterS1 = completeSubtaskWithFocusSplit(started, 's1', t0 + 120_000);
  assert.equal(afterS1.completedTask, false);
  assert.equal(computeStudyTaskTimings(afterS1.task, t0 + 120_000).focusedSec, 120);
  assert.equal(computeStudyTaskTimings(afterS1.task, t0 + 150_000).focusedSec, 150);
  assert.equal(
    shouldKeepContinuousTaskDial({
      taskCompleted: afterS1.task.completed,
      hasSubtask: true,
      hasCompletedSubtask: true,
      hasExplicitSubtaskSelection: false,
    }),
    true
  );

  const afterS2 = completeSubtaskWithFocusSplit(afterS1.task, 's2', t0 + 180_000);
  assert.equal(afterS2.completedTask, true);
  assert.equal(afterS2.task.completed, true);
  assert.equal(computeStudyTaskTimings(afterS2.task, t0 + 180_000).focusedSec, 180);
  assert.equal(computeStudyTaskTimings(afterS2.task, t0 + 180_000).elapsedSec, 180);
  assert.equal(
    shouldKeepContinuousTaskDial({
      taskCompleted: afterS2.task.completed,
      hasSubtask: true,
      hasCompletedSubtask: true,
      hasExplicitSubtaskSelection: false,
    }),
    true
  );

  const continued = continueStudyTaskFocus(afterS2.task, t0 + 240_000);
  assert.equal(continued.completed, false);
  assert.equal(continued.timerFinishedAt, undefined);
  assert.equal(computeStudyTaskTimings(continued, t0 + 240_000).focusedSec, 180);
  assert.equal(computeStudyTaskTimings(continued, t0 + 240_000).elapsedSec, 240);
  assert.equal(computeStudyTaskTimings(continued, t0 + 270_000).focusedSec, 210);
  assert.equal(computeStudyTaskTimings(continued, t0 + 270_000).elapsedSec, 270);
});


