import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearCompletedOneOffTodos,
  computeDailyMissionsStats,
  computeRoutineAndTodoOverview,
  isOtherStuffDailyRoutine,
  isSectionDefaultDailyRoutine,
  mergeOtherStuffOrder,
  resetDailyRoutinesForDate,
  rolloverOtherStuffForNewDay,
  sanitizeOtherStuffItem,
  sanitizeOtherStuffOrder,
  selectNewTemplateSteps,
  sortOtherStuffByOrder,
  swapOtherStuffOrderIds,
  type MissionRoutineTemplate,
  type OtherStuffItem,
} from './other-stuff-domain.ts';

const HAIR_TEMPLATE: MissionRoutineTemplate = {
  id: 'mrt_hair',
  name: 'Hair Care',
  steps: [{ title: 'Apply hair oil', priority: 'medium' }],
  createdAtMs: 1000,
  updatedAtMs: 1000,
};

test('isOtherStuffDailyRoutine respects explicit isRoutine and infers legacy routines cleanly', () => {
  assert.equal(isSectionDefaultDailyRoutine('Morning Routine'), true);
  assert.equal(isSectionDefaultDailyRoutine('Night Routine'), true);
  assert.equal(isSectionDefaultDailyRoutine('Self-Care & Hair'), true);
  assert.equal(isSectionDefaultDailyRoutine('Afternoon'), true);
  assert.equal(isSectionDefaultDailyRoutine('Hair Care', [HAIR_TEMPLATE]), true);
  assert.equal(isSectionDefaultDailyRoutine('Errands'), false);
  assert.equal(isSectionDefaultDailyRoutine(''), false);

  const explicitTodoInMorning = sanitizeOtherStuffItem({
    id: 'oth_1',
    title: 'One-off wash brush',
    subject: 'Morning Routine',
    isRoutine: false,
    dateKey: '2026-12-23',
  })!;
  assert.equal(isOtherStuffDailyRoutine(explicitTodoInMorning), false);

  const explicitRoutineInErrands = sanitizeOtherStuffItem({
    id: 'oth_2',
    title: 'Check mailbox',
    subject: 'Errands',
    isRoutine: true,
    dateKey: '2026-12-23',
  })!;
  assert.equal(isOtherStuffDailyRoutine(explicitRoutineInErrands), true);

  const calendarItem = sanitizeOtherStuffItem({
    id: 'oth_3',
    title: 'Class',
    subject: 'Morning Routine',
    fromCalendar: true,
    dateKey: '2026-12-23',
  })!;
  assert.equal(isOtherStuffDailyRoutine(calendarItem), false);
});

test('rolloverOtherStuffForNewDay resets daily routines, archives history, clears old done to-dos, and keeps active to-dos', () => {
  const items: OtherStuffItem[] = [
    sanitizeOtherStuffItem({
      id: 'r_morning',
      title: 'Wash face & brush teeth',
      subject: 'Morning Routine',
      completed: true,
      priority: 'high',
      dateKey: '2026-12-23',
      createdAtMs: 1000,
      updatedAtMs: 2000,
    })!,
    sanitizeOtherStuffItem({
      id: 'r_night',
      title: 'Hair serum',
      subject: 'Hair Care',
      completed: false,
      priority: 'medium',
      dateKey: '2026-12-23',
      createdAtMs: 1100,
      updatedAtMs: 1100,
    })!,
    sanitizeOtherStuffItem({
      id: 'todo_done',
      title: 'Buy notebook',
      subject: 'Errands',
      completed: true,
      priority: 'low',
      dateKey: '2026-12-23',
      createdAtMs: 1200,
      updatedAtMs: 2100,
    })!,
    sanitizeOtherStuffItem({
      id: 'todo_active',
      title: 'Fix desk lamp',
      subject: '',
      completed: false,
      priority: 'high',
      dateKey: '2026-12-23',
      createdAtMs: 1300,
      updatedAtMs: 1300,
    })!,
  ];

  const firstPass = rolloverOtherStuffForNewDay(items, '2026-12-23', '2026-12-24', {
    routineTemplates: [HAIR_TEMPLATE],
    nowMs: 9000,
  });

  assert.equal(firstPass.changed, true);
  assert.deepEqual(firstPass.historyEntryToRecord, {
    dateKey: '2026-12-23',
    done: 2,
    total: 4,
    pct: 50,
  });

  assert.equal(firstPass.resetRoutineItems.length, 2);
  assert.equal(firstPass.clearedCompletedTodos.length, 1);
  assert.equal(firstPass.clearedCompletedTodos[0].id, 'todo_done');

  const morning = firstPass.nextItems.find((i) => i.id === 'r_morning')!;
  const night = firstPass.nextItems.find((i) => i.id === 'r_night')!;
  const activeTodo = firstPass.nextItems.find((i) => i.id === 'todo_active')!;

  assert.equal(morning.completed, false);
  assert.equal(morning.dateKey, '2026-12-24');
  assert.equal(morning.isRoutine, true);
  assert.equal(night.completed, false);
  assert.equal(night.dateKey, '2026-12-24');
  assert.equal(night.isRoutine, true);
  assert.equal(activeTodo.completed, false);
  assert.equal(activeTodo.dateKey, '2026-12-23'); // unfinished errand retains origin date

  // Now user checks Morning Routine ON 2026-12-24, and auto-rollover checks again for 2026-12-24:
  // it MUST remain idempotent and never uncheck items already on 2026-12-24!
  const checkedToday = firstPass.nextItems.map((i) =>
    i.id === 'r_morning' ? { ...i, completed: true, updatedAtMs: 9500 } : i
  );
  const secondPass = rolloverOtherStuffForNewDay(checkedToday, '2026-12-24', '2026-12-24', {
    routineTemplates: [HAIR_TEMPLATE],
    nowMs: 9600,
  });
  assert.equal(secondPass.changed, false);
  assert.equal(secondPass.nextItems.find((i) => i.id === 'r_morning')?.completed, true);
});

test('rolloverOtherStuffForNewDay catches stale items automatically even when previousDateKey === nextDateKey', () => {
  const staleRoutine = sanitizeOtherStuffItem({
    id: 'r_stale',
    title: 'Morning stretch',
    subject: 'Morning Routine',
    completed: true,
    isRoutine: true,
    priority: 'medium',
    dateKey: '2026-12-20',
    createdAtMs: 1000,
    updatedAtMs: 2000,
  })!;

  const res = rolloverOtherStuffForNewDay([staleRoutine], '2026-12-24', '2026-12-24', {
    nowMs: 50000,
  });

  assert.equal(res.changed, true);
  assert.deepEqual(res.historyEntryToRecord, {
    dateKey: '2026-12-20',
    done: 1,
    total: 1,
    pct: 100,
  });
  assert.equal(res.nextItems[0].completed, false);
  assert.equal(res.nextItems[0].dateKey, '2026-12-24');
});

test('resetDailyRoutinesForDate resets all routines or a single section cleanly', () => {
  const items: OtherStuffItem[] = [
    sanitizeOtherStuffItem({
      id: 'm1',
      title: 'Step M1',
      subject: 'Morning Routine',
      completed: true,
      isRoutine: true,
      dateKey: '2026-12-23',
      createdAtMs: 1000,
      updatedAtMs: 2000,
    })!,
    sanitizeOtherStuffItem({
      id: 'n1',
      title: 'Step N1',
      subject: 'Night Routine',
      completed: true,
      isRoutine: true,
      dateKey: '2026-12-23',
      createdAtMs: 1100,
      updatedAtMs: 2100,
    })!,
    sanitizeOtherStuffItem({
      id: 't1',
      title: 'One-off task',
      subject: 'Errands',
      completed: true,
      isRoutine: false,
      dateKey: '2026-12-23',
      createdAtMs: 1200,
      updatedAtMs: 2200,
    })!,
  ];

  // Single section reset only resets Morning Routine
  const sectionReset = resetDailyRoutinesForDate(items, '2026-12-24', {
    sectionName: 'Morning Routine',
    nowMs: 6000,
  });
  assert.equal(sectionReset.updatedItems.length, 1);
  assert.equal(sectionReset.nextItems.find((i) => i.id === 'm1')?.completed, false);
  assert.equal(sectionReset.nextItems.find((i) => i.id === 'n1')?.completed, true);
  assert.equal(sectionReset.nextItems.find((i) => i.id === 't1')?.completed, true);

  // Full routine reset resets m1 + n1 but leaves one-off todo t1 alone
  const fullReset = resetDailyRoutinesForDate(items, '2026-12-24', {
    nowMs: 7000,
  });
  assert.equal(fullReset.updatedItems.length, 2);
  assert.equal(fullReset.nextItems.find((i) => i.id === 'm1')?.completed, false);
  assert.equal(fullReset.nextItems.find((i) => i.id === 'n1')?.completed, false);
  assert.equal(fullReset.nextItems.find((i) => i.id === 't1')?.completed, true);
});

test('clearCompletedOneOffTodos removes only completed one-off tasks', () => {
  const items: OtherStuffItem[] = [
    sanitizeOtherStuffItem({
      id: 'r1',
      title: 'Daily skincare',
      subject: 'Self-Care & Hair',
      completed: true,
      isRoutine: true,
      dateKey: '2026-12-24',
      createdAtMs: 1000,
      updatedAtMs: 2000,
    })!,
    sanitizeOtherStuffItem({
      id: 't_done',
      title: 'Print notes',
      subject: 'Errands',
      completed: true,
      isRoutine: false,
      dateKey: '2026-12-24',
      createdAtMs: 1100,
      updatedAtMs: 2100,
    })!,
    sanitizeOtherStuffItem({
      id: 't_open',
      title: 'Call dentist',
      subject: '',
      completed: false,
      isRoutine: false,
      dateKey: '2026-12-24',
      createdAtMs: 1200,
      updatedAtMs: 1200,
    })!,
  ];

  const { nextItems, deletedItems } = clearCompletedOneOffTodos(items);
  assert.equal(deletedItems.length, 1);
  assert.equal(deletedItems[0].id, 't_done');
  assert.equal(nextItems.length, 2);
  assert.ok(nextItems.some((i) => i.id === 'r1'));
  assert.ok(nextItems.some((i) => i.id === 't_open'));
});

test('resetDailyRoutinesForDate with sectionName spares one-off to-dos in the same section', () => {
  const items: OtherStuffItem[] = [
    sanitizeOtherStuffItem({
      id: 'm_routine',
      title: 'Wash face',
      subject: 'Morning Routine',
      completed: true,
      isRoutine: true,
      dateKey: '2026-12-23',
      createdAtMs: 1000,
      updatedAtMs: 2000,
    })!,
    sanitizeOtherStuffItem({
      id: 'm_todo',
      title: 'Buy toothpaste once',
      subject: 'Morning Routine',
      completed: true,
      isRoutine: false,
      dateKey: '2026-12-23',
      createdAtMs: 1100,
      updatedAtMs: 2100,
    })!,
  ];

  const { nextItems, updatedItems } = resetDailyRoutinesForDate(items, '2026-12-24', {
    sectionName: 'Morning Routine',
    nowMs: 9000,
  });

  assert.equal(updatedItems.length, 1);
  assert.equal(updatedItems[0].id, 'm_routine');
  assert.equal(nextItems.find((i) => i.id === 'm_routine')?.completed, false);
  assert.equal(nextItems.find((i) => i.id === 'm_todo')?.completed, true);
  assert.equal(nextItems.find((i) => i.id === 'm_todo')?.isRoutine, false);
});

test('computeRoutineAndTodoOverview matches computeDailyMissionsStats including carried-over to-dos', () => {
  const items: OtherStuffItem[] = [
    sanitizeOtherStuffItem({
      id: 'r1',
      title: 'Stretch',
      subject: 'Morning Routine',
      completed: true,
      isRoutine: true,
      dateKey: '2026-12-24',
      createdAtMs: 1000,
      updatedAtMs: 2000,
    })!,
    sanitizeOtherStuffItem({
      id: 'r2',
      title: 'Read 10 mins',
      subject: 'Night Routine',
      completed: false,
      isRoutine: true,
      dateKey: '2026-12-24',
      createdAtMs: 1100,
      updatedAtMs: 1100,
    })!,
    sanitizeOtherStuffItem({
      id: 't_old',
      title: 'Fix charger cable',
      subject: 'Errands',
      completed: false,
      isRoutine: false,
      dateKey: '2026-12-20',
      createdAtMs: 900,
      updatedAtMs: 900,
    })!,
  ];

  const overview = computeRoutineAndTodoOverview(items);
  const stats = computeDailyMissionsStats(items, '2026-12-24');

  assert.equal(overview.routinesDone, 1);
  assert.equal(overview.routinesTotal, 2);
  assert.equal(overview.routinesPct, 50);
  assert.equal(overview.todosActive, 1);
  assert.equal(overview.done, stats.done);
  assert.equal(overview.total, stats.total);
  assert.equal(overview.pct, stats.pct);
});

test('cloud order helpers sanitize, sort, merge deleted/new IDs, and swap cleanly', () => {
  assert.deepEqual(sanitizeOtherStuffOrder(['a', 'a', 'bad id!', 'b', '']), ['a', 'badid', 'b']);

  const items: OtherStuffItem[] = [
    sanitizeOtherStuffItem({
      id: 'a',
      title: 'غسل الوجه 💧',
      completed: false,
      priority: 'low',
      dateKey: '2026-12-24',
      createdAtMs: 1000,
      updatedAtMs: 1000,
    })!,
    sanitizeOtherStuffItem({
      id: 'b',
      title: 'Brush teeth',
      completed: false,
      priority: 'high',
      dateKey: '2026-12-24',
      createdAtMs: 2000,
      updatedAtMs: 2000,
    })!,
    sanitizeOtherStuffItem({
      id: 'c',
      title: 'Drink water',
      completed: false,
      priority: 'medium',
      dateKey: '2026-12-24',
      createdAtMs: 3000,
      updatedAtMs: 3000,
    })!,
  ];

  const merged = mergeOtherStuffOrder(['c', 'deleted_id', 'a'], items);
  assert.deepEqual(merged, ['c', 'a', 'b']);

  const sorted = sortOtherStuffByOrder(items, merged);
  assert.deepEqual(sorted.map((i) => i.id), ['c', 'a', 'b']);

  const swapped = swapOtherStuffOrderIds(sorted, 'a', 'c');
  assert.deepEqual(swapped, ['a', 'c', 'b']);
  assert.equal(swapOtherStuffOrderIds(sorted, 'a', 'a'), null);
});

test('selectNewTemplateSteps deduplicates by section + title and preserves step order', () => {
  const existing: OtherStuffItem[] = [
    sanitizeOtherStuffItem({
      id: 'e1',
      title: 'Rinse',
      subject: 'Morning Routine',
      completed: false,
      dateKey: '2026-12-24',
      createdAtMs: 1000,
      updatedAtMs: 1000,
    })!,
    sanitizeOtherStuffItem({
      id: 'e2',
      title: 'Step 1',
      subject: 'Hair Care',
      completed: false,
      dateKey: '2026-12-24',
      createdAtMs: 1001,
      updatedAtMs: 1001,
    })!,
  ];

  const tpl: MissionRoutineTemplate = {
    id: 'tpl_hair',
    name: 'Hair Care',
    steps: [
      { title: 'Step 1', priority: 'medium' }, // duplicate in same section -> skip
      { title: 'Rinse', priority: 'high' }, // same title in DIFFERENT section -> include!
      { title: 'Serum', priority: 'low' },
    ],
    createdAtMs: 1000,
    updatedAtMs: 1000,
  };

  const toAdd = selectNewTemplateSteps(existing, tpl, '2026-12-24');
  assert.deepEqual(toAdd.map((s) => s.title), ['Rinse', 'Serum']);
});
