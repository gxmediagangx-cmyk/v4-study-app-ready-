import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceNextAfterSubtaskCompleted,
  advanceNextAfterTaskCompleted,
  createEmptyNextStudyFocus,
  dismissNextStudyTask,
  sanitizeNextStudyFocus,
  setNextStudySubtask,
  setNextStudyTask,
} from './schedule-domain.ts';
import type { StudyTask } from './tracker-shared.ts';

const DATE_KEY = '2026-12-29';

function makeTask(partial: Partial<StudyTask> & Pick<StudyTask, 'id' | 'title'>): StudyTask {
  return {
    subject: 'Physics',
    completed: false,
    subtasks: [],
    ...partial,
  };
}

test('setNextStudyTask marks task and first open required subtask, clearing dismissal', () => {
  const tasks: StudyTask[] = [
    makeTask({
      id: 't1',
      title: 'Lesson 1',
      subtasks: [
        { id: 's1', title: 'Watch intro', completed: true },
        { id: 's2', title: 'Bonus video', completed: false, isBonus: true },
        { id: 's3', title: 'Skipped step', completed: false, cancelled: true },
        { id: 's4', title: 'Solve problems', completed: false },
      ],
    }),
  ];

  const initial = { dateKey: DATE_KEY, activeTaskId: null, activeSubtaskId: null, dismissedTaskIds: ['t1'] };
  const next = setNextStudyTask(initial, 't1', tasks, DATE_KEY);

  assert.equal(next.activeTaskId, 't1');
  assert.equal(next.activeSubtaskId, 's4');
  assert.deepEqual(next.dismissedTaskIds, []);
});

test('setNextStudyTask ignores completed tasks and clears activeSubtaskId for tasks without subtasks', () => {
  const tasks: StudyTask[] = [
    makeTask({ id: 't_done', title: 'Done task', completed: true }),
    makeTask({ id: 't_simple', title: 'Read chapter', subtasks: [] }),
  ];

  const base = setNextStudyTask(createEmptyNextStudyFocus(DATE_KEY), 't_simple', tasks, DATE_KEY);
  assert.equal(base.activeTaskId, 't_simple');
  assert.equal(base.activeSubtaskId, null);

  const afterCompletedClick = setNextStudyTask(base, 't_done', tasks, DATE_KEY);
  assert.equal(afterCompletedClick.activeTaskId, 't_simple');
});

test('setNextStudySubtask marks both parent and subtask, refusing completed or cancelled subtasks', () => {
  const tasks: StudyTask[] = [
    makeTask({
      id: 't1',
      title: 'Chemistry L2',
      subtasks: [
        { id: 's_open', title: 'Notes', completed: false },
        { id: 's_done', title: 'Quiz', completed: true },
        { id: 's_skip', title: 'Old sheet', completed: false, cancelled: true },
      ],
    }),
  ];

  const picked = setNextStudySubtask(createEmptyNextStudyFocus(DATE_KEY), 't1', 's_open', tasks, DATE_KEY);
  assert.equal(picked.activeTaskId, 't1');
  assert.equal(picked.activeSubtaskId, 's_open');

  const tryDone = setNextStudySubtask(picked, 't1', 's_done', tasks, DATE_KEY);
  assert.equal(tryDone.activeTaskId, 't1');
  assert.equal(tryDone.activeSubtaskId, 's_open');

  const trySkipped = setNextStudySubtask(picked, 't1', 's_skip', tasks, DATE_KEY);
  assert.equal(trySkipped.activeTaskId, 't1');
  assert.equal(trySkipped.activeSubtaskId, 's_open');
});

test('sanitizeNextStudyFocus drops invalid or cancelled activeSubtaskId while keeping activeTaskId', () => {
  const tasks: StudyTask[] = [
    makeTask({
      id: 't1',
      title: 'Arabic L3',
      subtasks: [{ id: 's1', title: 'Grammar', completed: false, cancelled: true }],
    }),
  ];

  const clean = sanitizeNextStudyFocus(
    { dateKey: DATE_KEY, activeTaskId: 't1', activeSubtaskId: 's1', dismissedTaskIds: [] },
    tasks,
    DATE_KEY
  );
  assert.equal(clean.activeTaskId, 't1');
  assert.equal(clean.activeSubtaskId, null);

  const dismissed = dismissNextStudyTask(
    { dateKey: DATE_KEY, activeTaskId: 't1', activeSubtaskId: 's1', dismissedTaskIds: [] },
    't1',
    tasks,
    DATE_KEY
  );
  assert.equal(dismissed.activeTaskId, null);
  assert.equal(dismissed.activeSubtaskId, null);
  assert.deepEqual(dismissed.dismissedTaskIds, ['t1']);
});

test('advanceNextAfterSubtaskCompleted prefers next required subtask before bonus and wraps cleanly', () => {
  const tasksAfterFirstDone: StudyTask[] = [
    makeTask({
      id: 't1',
      title: 'Math Ch1',
      subtasks: [
        { id: 's1', title: 'Bonus warm-up', completed: false, isBonus: true },
        { id: 's2', title: 'Part A', completed: true },
        { id: 's3', title: 'Part B', completed: false },
      ],
    }),
  ];

  const step1 = advanceNextAfterSubtaskCompleted(
    { dateKey: DATE_KEY, activeTaskId: 't1', activeSubtaskId: 's2', dismissedTaskIds: [] },
    't1',
    's2',
    tasksAfterFirstDone,
    DATE_KEY
  );
  assert.equal(step1.activeTaskId, 't1');
  assert.equal(step1.activeSubtaskId, 's3');

  const tasksOnlyBonusLeft: StudyTask[] = [
    makeTask({
      id: 't1',
      title: 'Math Ch1',
      subtasks: [
        { id: 's1', title: 'Bonus warm-up', completed: false, isBonus: true },
        { id: 's2', title: 'Part A', completed: true },
        { id: 's3', title: 'Part B', completed: true },
      ],
    }),
  ];

  const step2 = advanceNextAfterSubtaskCompleted(step1, 't1', 's3', tasksOnlyBonusLeft, DATE_KEY);
  assert.equal(step2.activeTaskId, 't1');
  assert.equal(step2.activeSubtaskId, 's1');
});

test('completing last task/subtask advances to next non-bonus task in same subject and its first open subtask', () => {
  const tasks: StudyTask[] = [
    makeTask({ id: 't1', title: 'Physics L1', subject: 'Physics', completed: true }),
    makeTask({ id: 't_bonus', title: 'Physics Bonus', subject: 'Physics', isBonus: true, completed: false }),
    makeTask({ id: 't_chem', title: 'Chem L1', subject: 'Chemistry', completed: false }),
    makeTask({
      id: 't2',
      title: 'Physics L2',
      subject: 'Physics',
      completed: false,
      subtasks: [
        { id: 't2_s1', title: 'Summary', completed: false },
        { id: 't2_s2', title: 'Exercises', completed: false },
      ],
    }),
  ];

  const next = advanceNextAfterTaskCompleted(
    { dateKey: DATE_KEY, activeTaskId: 't1', activeSubtaskId: null, dismissedTaskIds: [] },
    't1',
    tasks,
    DATE_KEY
  );
  assert.equal(next.activeTaskId, 't2');
  assert.equal(next.activeSubtaskId, 't2_s1');
});

test('preserves explicitly pinned Next task when another task or subtask is completed', () => {
  const tasks: StudyTask[] = [
    makeTask({
      id: 't1',
      title: 'Physics L1',
      subtasks: [{ id: 's1', title: 'Step 1', completed: true }, { id: 's2', title: 'Step 2', completed: false }],
    }),
    makeTask({
      id: 't2',
      title: 'Physics L2',
      subtasks: [{ id: 's2_1', title: 'Pinned step', completed: false }],
    }),
  ];

  const next = advanceNextAfterSubtaskCompleted(
    { dateKey: DATE_KEY, activeTaskId: 't2', activeSubtaskId: 's2_1', dismissedTaskIds: [] },
    't1',
    's1',
    tasks,
    DATE_KEY
  );
  assert.equal(next.activeTaskId, 't2');
  assert.equal(next.activeSubtaskId, 's2_1');
});
