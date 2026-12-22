import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterVisibleStudyTasks,
  moveSubjectInOrder,
  orderSubjectGroups,
  sanitizeStudyViewPreferences,
  sanitizeSubjectOrder,
} from './study-view-prefs.ts';
import type { StudyTask } from './tracker-shared.ts';

function makeTask(partial: Partial<StudyTask> & { id: string; title: string }): StudyTask {
  return {
    completed: false,
    ...partial,
  };
}

test('sanitizeSubjectOrder trims, normalizes, deduplicates case-insensitively, and caps length', () => {
  assert.deepEqual(
    sanitizeSubjectOrder([' Arabic ', 'arabic', '', 'Physics', '  ', 'Math', 'PHYSICS']),
    ['Arabic', 'Physics', 'Math']
  );
  const many = Array.from({ length: 130 }, (_, i) => `Subj ${i}`);
  assert.equal(sanitizeSubjectOrder(many).length, 100);
});

test('sanitizeStudyViewPreferences defaults showBonusTasks to true and validates types', () => {
  assert.deepEqual(sanitizeStudyViewPreferences(null), {
    subjectOrder: [],
    showBonusTasks: true,
  });
  assert.deepEqual(sanitizeStudyViewPreferences({ subjectOrder: ['Arabic'], showBonusTasks: false }), {
    subjectOrder: ['Arabic'],
    showBonusTasks: false,
  });
  assert.deepEqual(sanitizeStudyViewPreferences({ subjectOrder: 'bad', showBonusTasks: 'no' }), {
    subjectOrder: [],
    showBonusTasks: true,
  });
});

test('filterVisibleStudyTasks hides only full bonus tasks and keeps bonus subtasks visible', () => {
  const tasks: StudyTask[] = [
    makeTask({
      id: 'reg_1',
      title: 'Regular task',
      subject: 'Arabic',
      subtasks: [
        { id: 's1', title: 'Core step', completed: false },
        { id: 's2', title: 'Extra bonus step', completed: false, isBonus: true },
      ],
    }),
    makeTask({ id: 'bon_1', title: 'Full bonus task', subject: 'Physics', isBonus: true }),
  ];

  assert.equal(filterVisibleStudyTasks(tasks, true).length, 2);

  const hidden = filterVisibleStudyTasks(tasks, false);
  assert.equal(hidden.length, 1);
  assert.equal(hidden[0].id, 'reg_1');
  assert.equal(hidden[0].subtasks?.length, 2);
  assert.equal(hidden[0].subtasks?.[1].isBonus, true);
});

test('orderSubjectGroups sorts by saved order case-insensitively and preserves unknown order', () => {
  const entries: [string, string[]][] = [
    ['Math', ['m1']],
    ['Physics', ['p1']],
    ['Arabic', ['a1']],
    ['Chemistry', ['c1']],
  ];
  const sorted = orderSubjectGroups(entries, ['arabic', 'Chemistry']);
  assert.deepEqual(
    sorted.map(([subj]) => subj),
    ['Arabic', 'Chemistry', 'Math', 'Physics']
  );
});

test('moveSubjectInOrder swaps cleanly with immediate visible neighbor even with hidden subjects between', () => {
  const visible = ['Math', 'Arabic', 'Physics'];
  const savedWithHidden = ['Math', 'Biology', 'Arabic', 'Physics'];

  const movedUp = moveSubjectInOrder(visible, savedWithHidden, 'Arabic', 'up');
  assert.deepEqual(movedUp, ['Arabic', 'Biology', 'Math', 'Physics']);
  assert.deepEqual(
    orderSubjectGroups(
      visible.map((s) => [s, []]),
      movedUp
    ).map(([s]) => s),
    ['Arabic', 'Math', 'Physics']
  );

  // Moving first item up or last item down is a safe no-op
  const visibleAfter = ['Arabic', 'Math', 'Physics'];
  assert.deepEqual(moveSubjectInOrder(visibleAfter, movedUp, 'Arabic', 'up'), movedUp);
  assert.deepEqual(moveSubjectInOrder(visibleAfter, movedUp, 'Physics', 'down'), movedUp);
});
