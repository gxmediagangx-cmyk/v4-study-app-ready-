import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjustTaskFocusForManualMinutesDelta,
  appendTemplateSubtasks,
  archiveAndResetDay,
  buildRetainedTaskTimer,
  buildSubtasksFromTemplate,
  computeAchievements,
  computeBacklogPacePlan,
  forecastScheduledBacklogJobs,
  getBacklogWorkKindLabel,
  getFridayToThursdayWeekBounds,
  materializeDueScheduledBacklogJobs,
  buildStudyTaskFromBacklogJob,
  syncBacklogJobFromStudyTask,
  syncStudyTaskFromBacklogJob,
  updateStudyTaskFocusSplit,
  sanitizeBacklogJob,
  computeDaySummary,
  computeRecordStudyBasePct,
  computeRecordStudyProgressPct,
  computeScheduleDurationMinutes,
  computeStudyBreakdown,
  computeStudyProgressRatio,
  computeSubtaskStats,
  computeTaskCompletionFromSubtasks,
  computeTaskProgress,
  computeTrendAnalysis,
  computeVsYesterdayDelta,
  createInitialDailyState,
  dropAndJumpToToday,
  evaluateDurationPerformance,
  formatCalendarDayFullLabel,
  formatTime12h,
  getEventsForDate,
  getMonthCalendarGrid,
  getTemplatesForSubject,
  getWeekDateDays,
  groupTemplatesBySubject,
  hasStopwatchLogFocusData,
  isSharedElapsedActive,
  LIMITS,
  mergeRetainedTaskTimers,
  reorderStudySubtask,
  reorderStudyTask,
  resolveEquippedAvatar,
  resolveNextDayDate,
  resolveTaskDuration,
  sanitizeDailyState,
  sanitizeFocusSplitsWithLabels,
  sanitizeMultilineTitle,
  sanitizeRetainedTaskTimers,
  sanitizeScheduleEvent,
  sanitizeStudyTasks,
  sanitizeStudyTemplate,
  sanitizeStudyTemplates,
  sealRetainedTaskTimers,
  shiftDateKey,
  createEmptyNextStudyFocus,
  sanitizeNextStudyFocus,
  setNextStudyTask,
  dismissNextStudyTask,
  noteStudyTaskActivity,
  advanceNextAfterTaskCompleted,
  getScheduleEventCategory,
  filterScheduleEvents,
  summarizeScheduleOccurrences,
  findUpNextScheduleEvent,
  findUpcomingImportantEvents,
  resolveScheduleEventForDate,
  setScheduleDateOverride,
  startStudyTaskTimer,
  pauseStudyTaskFocus,
  resumeStudyTaskFocus,
  continueStudyTaskFocus,
  finishStudyTaskTimer,
  stopAndSaveStudyTaskTimer,
  stripStopwatchLogFocus,
  computeStudyTaskTimings,
  computeSubtaskFocusBreakdown,
  formatSavedStudyDuration,
  formatLiveTimerClock,
  computeCurrentFocusSplitSec,
  hasIndependentSubtaskTimers,
  recordStudyTaskFocusSplit,
  switchStudyTaskSubtaskFocus,
  findActiveTimerTask,
  pickStopwatchTask,
  resolveCurrentStopwatchSubtask,
  resetStudyTaskTimer,
  resetAllWatchTimers,
  clearSubtaskLoggedTime,
  completeSubtaskWithFocusSplit,
  computeSharedStudySessionStats,
  computeSubjectTimeStats,
  computeTaskTotalFocusedSec,
  computeDayFocusFromLogs,
  sanitizeMinutes,
  splitSecondsToLoggedMinutes,
  MISTAKE_CATEGORIES,
  sanitizeMistakeEntry,
  sanitizeMistakesList,
  groupMistakesByDay,
  sanitizeOtherStuffItem,
  sanitizeOtherStuffList,
  sanitizeStopwatchLogEntry,
  sanitizeStopwatchLogsList,
  groupStopwatchLogsByDay,
  buildOtherStuffFromScheduleEvent,
  buildRuvoCodexSnapshot,
  sliceRuvoCodexSnapshot,
  type StudyTask,
  type DailyRecord,
} from './daily-tracker.ts';

test('createInitialDailyState starts clean with zero dummy items', () => {
  const state = createInitialDailyState(new Date('2026-11-24T12:00:00'));
  const summary = computeDaySummary(state);
  assert.equal(state.studyTasks.length, 0);
  assert.equal(summary.studyCompleted, 0);
  assert.equal(summary.studyTotal, 0);
  assert.equal(summary.prayersCompleted, 0);
  assert.equal(summary.habitsCompleted, 0);
  assert.equal(summary.habitsTotal, 4);
  assert.equal(summary.overallScore, 0);
});

test('computeDaySummary uses 75% Core (55% Study, 20% Prayers) and 25% Sleep & Recharge (5% Wake 5-7 AM, 8% Friends, 6% Activity, 6% Video)', () => {
  const state = createInitialDailyState(new Date('2026-11-24T12:00:00'));
  state.studyTasks = [
    { id: '1', title: 'Read Fiqh notes', completed: true },
    { id: '2', title: 'Solve 10 physics problems', completed: true },
    { id: '3', title: 'Review flashcards', completed: false },
  ];
  state.prayers = {
    fajr: true,
    dhuhr: true,
    asr: true,
    maghrib: true,
    isha: true,
  };
  state.sleep = { bedtime: '23:30', wakeTime: '06:30', note: 'Rested' };
  state.physicalActivity = { completed: true, note: 'Running' };
  state.reviewVideo = { completed: true, note: 'Done' };
  state.socialConnections = {
    talkedFiveFriends: { completed: true, note: '5 friends', count: 5 },
    calledFriend: { completed: true, note: 'Called Omar' },
  };

  const summary = computeDaySummary(state);
  assert.equal(summary.studyCompleted, 2);
  assert.equal(summary.studyTotal, 3);
  assert.equal(summary.studyPct, 67);
  assert.equal(summary.prayersCompleted, 5);
  assert.equal(summary.prayersTotal, 5);
  assert.equal(summary.habitsCompleted, 4);
  assert.equal(summary.habitsTotal, 4);
  assert.equal(summary.wakeTargetDone, true);
  assert.equal(summary.sleepDurationMinutes, 420);
  // 20 (prayers) + (2/3)*55 (36.67) + 5 (wake) + 8 (friends) + 6 (physical) + 6 (video) = 81.67 -> 82
  assert.equal(summary.overallScore, 82);
  assert.equal(summary.summaryText, '2/3 Study · 5/5 Prayers · 4/4 Recharge & Friends · Wake 5–7 AM ✓');
});

test('computeDaySummary weights sum strictly to 100% and enforce exact 05:00-07:00 AM wake boundaries', () => {
  const state = createInitialDailyState(new Date('2026-11-24T12:00:00'));
  state.studyTasks = [{ id: '1', title: 'Main task', completed: true }];
  state.prayers = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };
  state.sleep = { bedtime: '23:00', wakeTime: '05:00', note: '' };
  state.physicalActivity = { completed: true, note: '' };
  state.reviewVideo = { completed: true, note: '' };
  state.socialConnections = {
    talkedFiveFriends: { completed: true, note: '', count: 5 },
    calledFriend: { completed: true, note: '' },
  };
  assert.equal(computeDaySummary(state).overallScore, 100);

  // Study alone stays strictly 55%
  const studyOnly = createInitialDailyState(new Date('2026-11-24T12:00:00'));
  studyOnly.studyTasks = [{ id: '1', title: 'Main task', completed: true }];
  assert.equal(computeDaySummary(studyOnly).overallScore, 55);

  // Prayers alone (with uncompleted study task) = 20% (4% per prayer)
  const prayersWithTask = createInitialDailyState(new Date('2026-11-24T12:00:00'));
  prayersWithTask.studyTasks = [{ id: '1', title: 'Pending task', completed: false }];
  prayersWithTask.prayers = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };
  assert.equal(computeDaySummary(prayersWithTask).overallScore, 20);

  // Study + Prayers alone = 75% (55% + 20%)
  const coreOnly = createInitialDailyState(new Date('2026-11-24T12:00:00'));
  coreOnly.studyTasks = [{ id: '1', title: 'Main task', completed: true }];
  coreOnly.prayers = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };
  assert.equal(computeDaySummary(coreOnly).overallScore, 75);

  // Wake-up window boundaries (with an incomplete study task so denominator stays 100)
  for (const [wakeTime, expectedScore, expectedDone] of [
    ['04:59', 0, false],
    ['05:00', 5, true],
    ['07:00', 5, true],
    ['07:01', 0, false],
  ] as const) {
    const s = createInitialDailyState(new Date('2026-11-24T12:00:00'));
    s.studyTasks = [{ id: '1', title: 'Pending', completed: false }];
    s.sleep = { bedtime: '23:00', wakeTime, note: '' };
    const sum = computeDaySummary(s);
    assert.equal(sum.wakeTargetDone, expectedDone);
    assert.equal(sum.overallScore, expectedScore);
  }
});

test('computeDaySummary handles zero study tasks cleanly without NaN', () => {
  const state = createInitialDailyState(new Date('2026-11-24T12:00:00'));
  state.prayers.fajr = true;
  state.prayers.dhuhr = true;
  state.prayers.asr = true;
  state.prayers.maghrib = true;
  state.prayers.isha = true;

  const summary = computeDaySummary(state);
  assert.equal(summary.studyTotal, 0);
  assert.equal(summary.studyPct, 0);
  // 20 / 45 * 100 = 44.44 -> 44
  assert.equal(summary.overallScore, 44);
});

test('archiveAndResetDay archives current scores including socialConnections and resets cleanly', () => {
  const state = createInitialDailyState(new Date('2026-11-24T22:00:00'));
  state.studyTasks = [
    { id: 's1', title: 'Completed topic', completed: true, subject: 'Chemistry' },
    { id: 's2', title: 'Unfinished topic', completed: false, subject: 'Physics' },
  ];
  state.prayers.fajr = true;
  state.physicalActivity = { completed: true, note: 'Pushups' };
  state.socialConnections = {
    talkedFiveFriends: { completed: true, note: 'Group chat', count: 6 },
    calledFriend: { completed: false, note: '' },
  };

  const { archivedRecord, nextDayState } = archiveAndResetDay(state, {
    carryOverUnfinishedStudy: false,
    now: new Date('2026-11-25T02:30:00'),
  });

  assert.equal(archivedRecord.studyCompleted, 1);
  assert.equal(archivedRecord.studyTotal, 2);
  assert.equal(archivedRecord.prayersCompleted, 1);
  assert.equal(archivedRecord.physicalDone, true);
  assert.equal(archivedRecord.videoDone, false);
  assert.equal(archivedRecord.friendsTalkedDone, true);
  assert.equal(archivedRecord.friendsCalledDone, false);
  assert.equal(archivedRecord.friendsTalkedNote, 'Group chat');

  assert.equal(nextDayState.studyTasks.length, 0);
  assert.equal(nextDayState.prayers.fajr, false);
  assert.equal(nextDayState.physicalActivity.completed, false);
  assert.equal(nextDayState.reviewVideo.completed, false);
  assert.equal(nextDayState.socialConnections.talkedFiveFriends.completed, false);
  assert.equal(nextDayState.socialConnections.talkedFiveFriends.count, 0);
  assert.equal(nextDayState.dateKey, '2026-11-25');
});

test('archiveAndResetDay carries over unfinished study tasks with subject, bonus, durations, and subtasks preserved', () => {
  const state = createInitialDailyState(new Date('2026-11-24T22:00:00'));
  state.studyTasks = [
    { id: 's1', title: 'Finished', completed: true, subject: 'Arabic' },
    {
      id: 's2',
      title: 'Watch lesson 7',
      completed: false,
      subject: 'Chemistry',
      isBonus: true,
      plannedMinutes: 45,
      subtasks: [
        { id: 'sub1', title: 'Watch the lesson', completed: true, plannedMinutes: 25, actualMinutes: 20 },
        { id: 'sub2', title: 'Solve on it', completed: false, isBonus: true },
      ],
    },
  ];

  const { nextDayState } = archiveAndResetDay(state, {
    carryOverUnfinishedStudy: true,
    now: new Date('2026-11-25T01:00:00'),
  });

  assert.equal(nextDayState.studyTasks.length, 1);
  assert.equal(nextDayState.studyTasks[0].title, 'Watch lesson 7');
  assert.equal(nextDayState.studyTasks[0].subject, 'Chemistry');
  assert.equal(nextDayState.studyTasks[0].isBonus, true);
  assert.equal(nextDayState.studyTasks[0].plannedMinutes, 45);
  assert.equal(nextDayState.studyTasks[0].subtasks?.length, 2);
  assert.equal(nextDayState.studyTasks[0].subtasks?.[0].completed, true);
  assert.equal(nextDayState.studyTasks[0].subtasks?.[0].actualMinutes, 20);
  assert.equal(nextDayState.studyTasks[0].subtasks?.[1].isBonus, true);
  assert.equal(nextDayState.studyTasks[0].completed, false);
});

test('sanitizeDailyState enforces blueprint volumetric limits and backward-compatible subject/subtasks', () => {
  const oversizedTasks = Array.from({ length: 65 }, (_, i) => ({
    id: `id-${i}`,
    title: 'A'.repeat(250),
    completed: false,
    subject: 'S'.repeat(80),
    plannedMinutes: 5000,
    subtasks: Array.from({ length: LIMITS.MAX_SUBTASKS + 10 }, (__, j) => ({
      id: `sub-${j}`,
      title: 'B'.repeat(250),
      completed: j === 0,
      actualMinutes: -5,
    })),
  }));
  const state = createInitialDailyState(new Date('2026-11-24T12:00:00'));
  state.studyTasks = oversizedTasks;
  state.dayNote = 'N'.repeat(LIMITS.MAX_DAY_NOTE_LEN + 500);
  state.physicalActivity.note = 'P'.repeat(300);

  const sanitized = sanitizeDailyState(state);
  assert.equal(sanitized.studyTasks.length, LIMITS.MAX_STUDY_TASKS);
  assert.equal(sanitized.studyTasks[0].title.length, LIMITS.MAX_TASK_TITLE_LEN);
  assert.equal(sanitized.studyTasks[0].subject?.length, LIMITS.MAX_SUBJECT_LEN);
  assert.equal(sanitized.studyTasks[0].plannedMinutes, LIMITS.MAX_MINUTES);
  assert.equal(sanitized.studyTasks[0].subtasks?.length, LIMITS.MAX_SUBTASKS);
  assert.equal(sanitized.studyTasks[0].subtasks?.[0].actualMinutes, undefined);
  assert.equal(sanitized.dayNote.length, LIMITS.MAX_DAY_NOTE_LEN);
  assert.equal(sanitized.physicalActivity.note.length, LIMITS.MAX_NOTE_LEN);
});

test('sanitizeDailyState upgrades legacy tasks without subject, subtasks, or socialConnections cleanly', () => {
  const state = createInitialDailyState(new Date('2026-11-24T12:00:00'));
  state.studyTasks = [{ id: 'legacy_1', title: 'Old task', completed: true }];
  // Simulate legacy object missing socialConnections
  const legacyState = { ...state, socialConnections: undefined } as unknown as typeof state;
  const sanitized = sanitizeDailyState(legacyState);
  assert.equal(sanitized.studyTasks[0].subject, 'General');
  assert.deepEqual(sanitized.studyTasks[0].subtasks, []);
  assert.equal(sanitized.socialConnections.talkedFiveFriends.completed, false);
  assert.equal(sanitized.socialConnections.calledFriend.completed, false);
});

test('computeTrendAnalysis detects upward curve, current streak, and longest streak', () => {
  const base: Omit<DailyRecord, 'id' | 'dateKey' | 'dayLabel' | 'overallScore' | 'prayersCompleted' | 'archivedAtMs'> = {
    studyCompleted: 2,
    studyTotal: 3,
    prayersTotal: 5,
    physicalDone: true,
    videoDone: true,
    friendsTalkedDone: true,
    friendsCalledDone: true,
    studyTasks: [],
    prayers: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
    physicalNote: '',
    videoNote: '',
    friendsTalkedNote: '',
    friendsCalledNote: '',
    dayNote: '',
  };

  const records: DailyRecord[] = [
    { ...base, id: '1', dateKey: '2026-11-20', dayLabel: 'Nov 20', prayersCompleted: 5, overallScore: 70, archivedAtMs: 1 },
    { ...base, id: '2', dateKey: '2026-11-21', dayLabel: 'Nov 21', prayersCompleted: 5, overallScore: 75, archivedAtMs: 2 },
    { ...base, id: '3', dateKey: '2026-11-22', dayLabel: 'Nov 22', prayersCompleted: 5, overallScore: 80, archivedAtMs: 3 },
    { ...base, id: '4', dateKey: '2026-11-23', dayLabel: 'Nov 23', prayersCompleted: 5, overallScore: 85, archivedAtMs: 4 },
    { ...base, id: '5', dateKey: '2026-11-24', dayLabel: 'Nov 24', prayersCompleted: 3, overallScore: 60, archivedAtMs: 5 },
    { ...base, id: '6', dateKey: '2026-11-25', dayLabel: 'Nov 25', prayersCompleted: 5, overallScore: 95, archivedAtMs: 6 },
  ];

  const trend = computeTrendAnalysis(records);
  assert.equal(trend.totalDays, 6);
  assert.equal(trend.currentPrayerStreak, 1);
  assert.equal(trend.longestPrayerStreak, 4);
  assert.equal(trend.bestDay?.id, '6');
  assert.ok(trend.trendDelta > 0);
  assert.match(trend.trendLabel, /Upward curve/);
});

test('computeAchievements and computeVsYesterdayDelta reflect 32 milestones and unique pet rewards', () => {
  const today = createInitialDailyState(new Date('2026-11-27T18:00:00'));
  today.prayers = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };
  today.studyTasks = [
    {
      id: 't1',
      title: 'Watch lesson 7',
      completed: true,
      subject: 'Chemistry',
      subtasks: [
        { id: 's1', title: 'Watch the lesson', completed: true, plannedMinutes: 20, actualMinutes: 15 },
        { id: 's2', title: 'Solve on it', completed: true, plannedMinutes: 25, actualMinutes: 20 },
        { id: 's3', title: 'See your mistakes', completed: true, plannedMinutes: 15, actualMinutes: 12 },
        { id: 's4', title: 'Bonus summary notes', completed: true, isBonus: true },
      ],
    },
    { id: 't2', title: 'Laws of Motion', completed: true, subject: 'Physics' },
    { id: 't3', title: 'Grammar sheet', completed: true, subject: 'English' },
    { id: 't4', title: 'Nahw lesson 5', completed: true, subject: 'Arabic' },
    { id: 't5', title: 'Integration drills', completed: true, subject: 'Mathematics' },
    { id: 't6', title: 'Night shift bonus review', completed: true, isBonus: true, subject: 'Physics' },
  ];
  today.physicalActivity = { completed: true, note: '' };
  today.reviewVideo = { completed: true, note: '' };
  today.socialConnections = {
    talkedFiveFriends: { completed: true, note: '', count: 5 },
    calledFriend: { completed: true, note: '' },
  };

  const records: DailyRecord[] = [
    {
      id: 'r1',
      dayLabel: 'Nov 26, 2026',
      dateKey: '2026-11-26',
      studyCompleted: 2,
      studyTotal: 2,
      prayersCompleted: 5,
      prayersTotal: 5,
      physicalDone: false,
      videoDone: false,
      friendsTalkedDone: false,
      friendsCalledDone: false,
      overallScore: 80,
      studyTasks: [],
      prayers: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
      physicalNote: '',
      videoNote: '',
      friendsTalkedNote: '',
      friendsCalledNote: '',
      dayNote: '',
      archivedAtMs: 1,
    },
  ];

  const achievements = computeAchievements(records, today);
  assert.equal(achievements.length, 38);
  const petIds = new Set(achievements.map((a) => a.rewardAvatar.id));
  assert.equal(petIds.size, 38);
  const achIds = new Set(achievements.map((a) => a.id));
  assert.equal(achIds.size, 38);

  const byId = Object.fromEntries(achievements.map((a) => [a.id, a]));
  assert.equal(byId.first_step.unlocked, true);
  assert.equal(byId.streak_2.unlocked, true);
  assert.equal(byId.study_starter.unlocked, true);
  assert.equal(byId.lesson_master.unlocked, true);
  assert.equal(byId.all_rounder.unlocked, true);
  assert.equal(byId.polymath.unlocked, true);
  assert.equal(byId.prayer_first_day.unlocked, true);
  assert.equal(byId.peak_day.unlocked, true);
  assert.equal(byId.bonus_starter.unlocked, true);
  assert.equal(byId.beat_the_clock.unlocked, true);
  assert.equal(byId.perfect_study_day.unlocked, true);
  assert.equal(byId.full_recharge_day.unlocked, true);
  assert.equal(byId.overdrive_110.unlocked, true);
  assert.equal(byId.study_legend.unlocked, false);

  assert.ok(resolveEquippedAvatar(achievements, null));
  assert.equal(resolveEquippedAvatar(achievements, 'coco_panda')?.name, 'Coco Panda');
  assert.equal(resolveEquippedAvatar(achievements, 'sparky_fennec')?.name, 'Sparky Fennec');
  assert.notEqual(resolveEquippedAvatar(achievements, 'astra_owl')?.id, 'astra_owl');
  assert.equal(resolveEquippedAvatar(achievements, 'default'), null);

  const delta = computeVsYesterdayDelta(records, today);
  assert.ok(delta !== null && delta >= 30);
});

test('cancelled subtasks remain visible while allowing remaining completed subtasks to complete the parent task', () => {
  const subtasks = [
    { id: '1', title: 'Step 1', completed: true },
    { id: '2', title: 'Step 2', completed: true },
    { id: '3', title: 'Step 3', completed: true },
    { id: '4', title: 'Step 4', completed: true },
    { id: '5', title: 'Step 5 (optional)', completed: false, cancelled: true },
  ];
  assert.equal(computeTaskCompletionFromSubtasks(subtasks), true);

  const allCancelled = [
    { id: '1', title: 'Step 1', completed: false, cancelled: true },
    { id: '2', title: 'Step 2', completed: false, cancelled: true },
  ];
  assert.equal(computeTaskCompletionFromSubtasks(allCancelled), false);

  const state = createInitialDailyState(new Date('2026-11-27T12:00:00'));
  state.studyTasks = [
    {
      id: 't1',
      title: 'Watch lesson 7',
      completed: true,
      subject: 'Chemistry',
      subtasks: [
        { id: 's1', title: 'Watch', completed: true },
        { id: 's2', title: 'Extra sheet', completed: true, cancelled: true },
      ],
    },
  ];
  const sanitized = sanitizeDailyState(state);
  assert.equal(sanitized.studyTasks[0].subtasks?.[1].cancelled, true);
  assert.equal(sanitized.studyTasks[0].subtasks?.[1].completed, false);
});

test('reorderStudyTask and reorderStudySubtask reorder cleanly within subject and subtask lists', () => {
  const tasks = [
    { id: 'c1', title: 'Chem 1', completed: false, subject: 'Chemistry' },
    { id: 'p1', title: 'Phys 1', completed: false, subject: 'Physics' },
    { id: 'c2', title: 'Chem 2', completed: false, subject: 'Chemistry' },
    { id: 'c3', title: 'Chem 3', completed: false, subject: 'Chemistry' },
  ];

  const movedUp = reorderStudyTask(tasks, 'c3', 'up');
  assert.deepEqual(
    movedUp.filter((t) => t.subject === 'Chemistry').map((t) => t.id),
    ['c1', 'c3', 'c2']
  );

  const movedFirst = reorderStudyTask(movedUp, 'c3', 'c1');
  assert.deepEqual(
    movedFirst.filter((t) => t.subject === 'Chemistry').map((t) => t.id),
    ['c3', 'c1', 'c2']
  );

  const subtasks = [
    { id: 's1', title: 'Watch', completed: false },
    { id: 's2', title: 'Solve', completed: false },
    { id: 's3', title: 'Mistakes', completed: false },
  ];

  const subMovedFirst = reorderStudySubtask(subtasks, 's3', 's1');
  assert.deepEqual(
    subMovedFirst.map((s) => s.id),
    ['s3', 's1', 's2']
  );

  const subMovedDown = reorderStudySubtask(subMovedFirst, 's3', 'down');
  assert.deepEqual(
    subMovedDown.map((s) => s.id),
    ['s1', 's3', 's2']
  );
});

test('computeSubtaskStats, computeDaySummary, and computeTrendAnalysis track done and skipped subtasks accurately', () => {
  const makeSubs = (prefix: string, doneCount: number, skipCount: number) =>
    Array.from({ length: 8 }, (_, i) => {
      if (i < doneCount) {
        return { id: `${prefix}_${i}`, title: `Step ${i + 1}`, completed: true };
      }
      if (i < doneCount + skipCount) {
        return { id: `${prefix}_${i}`, title: `Step ${i + 1}`, completed: false, cancelled: true };
      }
      return { id: `${prefix}_${i}`, title: `Step ${i + 1}`, completed: false };
    });

  const state = createInitialDailyState(new Date('2026-11-28T10:00:00'));
  state.studyTasks = [
    { id: 't1', title: 'Organic Chem', completed: false, subject: 'Chemistry', subtasks: makeSubs('c', 5, 2) },
    { id: 't2', title: 'Electrostatics', completed: true, subject: 'Physics', subtasks: makeSubs('p', 7, 1) },
    { id: 't3', title: 'Genetics', completed: false, subject: 'Biology', subtasks: makeSubs('b', 4, 1) },
  ];

  const stats = computeSubtaskStats(state.studyTasks);
  assert.equal(stats.total, 24);
  assert.equal(stats.completed, 16);
  assert.equal(stats.skipped, 4);
  assert.equal(stats.remaining, 4);
  assert.equal(stats.activeTotal, 20);
  assert.equal(stats.completionPct, 80);
  assert.equal(stats.skippedPct, 17);

  const summary = computeDaySummary(state);
  assert.deepEqual(summary.subtasks, stats);

  const { archivedRecord } = archiveAndResetDay(state, {
    now: new Date('2026-11-29T01:00:00'),
  });
  const trend = computeTrendAnalysis([archivedRecord]);
  assert.equal(trend.subtasks.completed, 16);
  assert.equal(trend.subtasks.skipped, 4);
  assert.equal(trend.subtasks.total, 24);
  assert.equal(trend.averageSubtaskRate, 80);
});

test('archiveAndResetDay advances +1 day in manual mode (including overnight & month rollover) and jumps to today in auto mode', () => {
  const nov30 = createInitialDailyState(new Date('2026-11-30T22:00:00'));
  nov30.studyTasks = [{ id: 's1', title: 'Organic', completed: true, subject: 'Chemistry' }];
  const manualRollover = archiveAndResetDay(nov30, {
    nextDayMode: 'manual',
    now: new Date('2026-11-30T23:45:00'),
  });
  assert.equal(manualRollover.archivedRecord.dateKey, '2026-11-30');
  assert.equal(manualRollover.nextDayState.dateKey, '2026-12-01');
  assert.equal(manualRollover.nextDayState.dayLabel, 'Dec 1, 2026');

  const nov20 = createInitialDailyState(new Date('2026-11-20T12:00:00'));
  nov20.studyTasks = [{ id: 'old', title: 'Stale task', completed: false, subject: 'Physics' }];
  const realToday = new Date('2026-11-28T06:00:00');

  assert.equal(resolveNextDayDate(nov20.dateKey, 'manual', realToday).dateKey, '2026-11-21');
  assert.equal(resolveNextDayDate(nov20.dateKey, 'auto', realToday).dateKey, '2026-11-28');

  const autoArchive = archiveAndResetDay(nov20, {
    nextDayMode: 'auto',
    now: realToday,
  });
  assert.equal(autoArchive.nextDayState.dateKey, '2026-11-28');

  const dropped = dropAndJumpToToday(nov20, { now: realToday });
  assert.equal(dropped.dateKey, '2026-11-28');
  assert.equal(dropped.dayLabel, 'Nov 28, 2026');
  assert.equal(dropped.studyTasks.length, 0);
});

test('partial subtasks contribute proportionally to Study Plan score, Overall Score, and TrendAnalysis while keeping integer studyCompleted', () => {
  const singleTaskState = createInitialDailyState(new Date('2026-11-28T12:00:00'));
  singleTaskState.studyTasks = [
    {
      id: 't1',
      title: 'Organic Chemistry Chapter 1',
      completed: false,
      subject: 'Chemistry',
      subtasks: [
        { id: 's1', title: 'Step 1', completed: true },
        { id: 's2', title: 'Step 2', completed: true },
        { id: 's3', title: 'Step 3', completed: true },
        { id: 's4', title: 'Step 4', completed: true },
        { id: 's5', title: 'Step 5', completed: false, cancelled: true },
        { id: 's6', title: 'Step 6', completed: false, cancelled: true },
        { id: 's7', title: 'Step 7', completed: false, cancelled: true },
        { id: 's8', title: 'Step 8', completed: false },
      ],
    },
  ];

  assert.equal(computeTaskProgress(singleTaskState.studyTasks[0]), 0.8);
  const singleSummary = computeDaySummary(singleTaskState);
  assert.equal(singleSummary.studyCompleted, 0);
  assert.equal(singleSummary.studyEquivalentCompleted, 0.8);
  assert.equal(singleSummary.studyPct, 80);
  // 0 prayers + 0.8 * 55 study + 0 habits = 44
  assert.equal(singleSummary.overallScore, 44);
  assert.match(singleSummary.summaryText, /^80% Study \(0\/1 full\)/);

  assert.equal(
    computeTaskProgress({
      id: 'all-skip',
      title: 'Skipped lesson',
      completed: false,
      subtasks: [
        { id: 'a1', title: 'A', completed: false, cancelled: true },
        { id: 'a2', title: 'B', completed: false, cancelled: true },
      ],
    }),
    0
  );

  const multiState = createInitialDailyState(new Date('2026-11-28T12:00:00'));
  multiState.prayers = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true }; // 20 pts
  multiState.studyTasks = [
    {
      id: 'm1',
      title: 'Physics full',
      completed: true,
      subject: 'Physics',
      subtasks: [
        { id: 'p1', title: 'Watch', completed: true },
        { id: 'p2', title: 'Solve', completed: true },
      ],
    },
    singleTaskState.studyTasks[0], // 80%
    {
      id: 'm3',
      title: 'Biology untouched',
      completed: false,
      subject: 'Biology',
      subtasks: [{ id: 'b1', title: 'Read', completed: false }],
    },
  ];

  assert.ok(Math.abs(computeStudyProgressRatio(multiState.studyTasks) - 0.6) < 0.0001);
  const multiSummary = computeDaySummary(multiState);
  assert.equal(multiSummary.studyCompleted, 1);
  assert.equal(multiSummary.studyPct, 60);
  // 20 (prayers) + 0.6 * 55 (33 study) = 53
  assert.equal(multiSummary.overallScore, 53);

  const { archivedRecord } = archiveAndResetDay(multiState, {
    now: new Date('2026-11-28T23:00:00'),
  });
  assert.equal(archivedRecord.studyCompleted, 1);
  assert.equal(Number.isInteger(archivedRecord.studyCompleted), true);
  assert.equal(archivedRecord.overallScore, 53);
  assert.equal(computeRecordStudyProgressPct(archivedRecord), 60);

  const trend = computeTrendAnalysis([archivedRecord]);
  assert.equal(trend.averageStudyRate, 60);
});

test('StudyTemplate helpers support multiple templates per subject and build clean subtasks', () => {
  const invalid = sanitizeStudyTemplate({ id: 'bad', name: 'Empty', subject: 'Arabic', steps: [] });
  assert.equal(invalid, null);

  const templates = sanitizeStudyTemplates([
    {
      id: 'tpl_ar_1',
      name: 'Arabic Lesson Standard',
      subject: 'Arabic',
      steps: ['Watch lesson', 'Solve Nahw sheet', 'Check answers', 'Memorize vocab'],
      updatedAtMs: 1000,
    },
    {
      id: 'tpl_ar_2',
      name: 'Balagha Quick Review',
      subject: 'arabic',
      steps: ['Read notes', 'Solve 20 questions'],
      updatedAtMs: 2000,
    },
    {
      id: 'tpl_chem_1',
      name: 'Organic Chem Steps',
      subject: 'Chemistry',
      steps: ['Watch', 'Equations drill'],
      updatedAtMs: 1500,
    },
  ]);

  assert.equal(templates.length, 3);
  const arabicTemplates = getTemplatesForSubject(templates, 'Arabic');
  assert.equal(arabicTemplates.length, 2);
  assert.equal(arabicTemplates[0].id, 'tpl_ar_2');
  assert.equal(arabicTemplates[1].id, 'tpl_ar_1');

  const subs = buildSubtasksFromTemplate(arabicTemplates[1], 'lesson6');
  assert.equal(subs.length, 4);
  assert.equal(subs[0].title, 'Watch lesson');
  assert.equal(subs[3].title, 'Memorize vocab');
  assert.ok(subs.every((s) => s.completed === false));
});

test('bonus tasks and bonus subtasks never penalize base plan and boost Study & Overall scores', () => {
  const state = createInitialDailyState(new Date('2026-11-29T10:00:00'));
  state.studyTasks = [
    {
      id: 'req1',
      title: 'Required Chemistry Lesson',
      completed: true,
      subject: 'Chemistry',
      subtasks: [
        { id: 'rs1', title: 'Watch video', completed: true },
        { id: 'rs2', title: 'Solve problems', completed: true },
        // Unchecked bonus subtask must NOT prevent parent task from being 100% completed!
        { id: 'bs1', title: 'Extra challenge sheet', completed: false, isBonus: true },
      ],
    },
    // Unchecked bonus task must NOT drop base plan below 100%
    {
      id: 'bon1',
      title: 'Extra night shift revision',
      completed: false,
      isBonus: true,
      subject: 'Physics',
    },
  ];

  assert.equal(
    computeTaskCompletionFromSubtasks(state.studyTasks[0].subtasks),
    true
  );
  let breakdown = computeStudyBreakdown(state.studyTasks);
  assert.equal(breakdown.basePct, 100);
  assert.equal(breakdown.effectivePct, 100);

  // Now complete both the bonus subtask and the bonus task!
  state.studyTasks[0].subtasks![2].completed = true;
  state.studyTasks[1].completed = true;

  breakdown = computeStudyBreakdown(state.studyTasks);
  assert.equal(breakdown.basePct, 100);
  assert.equal(breakdown.bonusTasksCompleted, 1);
  // +15% from bonus subtask on req1 + 25% from completed bonus task = 140%
  assert.equal(breakdown.effectivePct, 140);

  const summary = computeDaySummary(state);
  assert.equal(summary.studyBasePct, 100);
  assert.equal(summary.studyPct, 140);
  // 1.4 * 55 = 77
  assert.equal(summary.overallScore, 77);
});

test('optional planned vs actual time durations reward on-time pace more than over-time and reflect on charts', () => {
  // Missing durations remain strictly optional with 0 penalty and 0 boost
  assert.equal(evaluateDurationPerformance(undefined, undefined, true).bonusRatio, 0);
  assert.equal(evaluateDurationPerformance(40, undefined, true).status, 'target-only');
  assert.equal(evaluateDurationPerformance(undefined, 30, true).status, 'logged-only');

  // 30m taken vs 40m planned -> +11% pace boost (0.10 + 0.05 * (10/40) = 0.1125)
  const onTime = evaluateDurationPerformance(40, 30, true);
  assert.equal(onTime.status, 'on-time');
  assert.equal(onTime.bonusPct, 11);
  assert.equal(onTime.label, '30m (goal 40m) · 10m early (+11%)');

  // Extreme early finish caps strictly at +15% maximum
  const superFast = evaluateDurationPerformance(100, 1, true);
  assert.equal(superFast.status, 'on-time');
  assert.equal(superFast.bonusPct, 15);
  assert.ok(superFast.bonusRatio <= 0.15);

  const exact = evaluateDurationPerformance(40, 40, true);
  assert.equal(exact.status, 'on-time');
  assert.equal(exact.bonusPct, 10);
  assert.equal(exact.label, '40m (goal 40m) · On time (+10%)');

  // 50m taken vs 40m planned -> -3% late pace adjustment to encourage working faster
  const overTime = evaluateDurationPerformance(40, 50, true);
  assert.equal(overTime.status, 'over-time');
  assert.equal(overTime.bonusPct, -3);
  assert.equal(overTime.bonusRatio, -0.03);
  assert.equal(overTime.label, '50m (goal 40m) · 10m late (-3%)');
  assert.ok(!overTime.label.includes('/'));
  assert.ok(onTime.bonusRatio > overTime.bonusRatio);

  // Incomplete task with 16m actual vs 10m planned shows clear difference and goal without slash
  const pendingLate = evaluateDurationPerformance(10, 16, false);
  assert.equal(pendingLate.label, '16m (goal 10m) · 6m late');
  assert.ok(!pendingLate.label.includes('/'));

  // Incomplete task 40m actual vs 50m planned shows goal 50m and 10m early without slash
  const pendingEarly = evaluateDurationPerformance(50, 40, false);
  assert.equal(pendingEarly.label, '40m (goal 50m) · 10m early');
  assert.ok(!pendingEarly.label.includes('/'));

  // Verify day summary and archived record chart values reflect +11% early vs 100% plain vs -3% late
  const fastDay = createInitialDailyState(new Date('2026-11-29T10:00:00'));
  fastDay.studyTasks = [
    { id: 't1', title: 'Arabic Grammar', completed: true, plannedMinutes: 40, actualMinutes: 30 },
  ];
  const slowDay = createInitialDailyState(new Date('2026-11-29T10:00:00'));
  slowDay.studyTasks = [
    { id: 't1', title: 'Arabic Grammar', completed: true, plannedMinutes: 40, actualMinutes: 50 },
  ];
  const plainDay = createInitialDailyState(new Date('2026-11-29T10:00:00'));
  plainDay.studyTasks = [
    { id: 't1', title: 'Arabic Grammar', completed: true },
  ];

  const fastSummary = computeDaySummary(fastDay);
  const slowSummary = computeDaySummary(slowDay);
  const plainSummary = computeDaySummary(plainDay);

  assert.equal(plainSummary.studyPct, 100);
  assert.equal(slowSummary.studyPct, 97);
  assert.equal(slowSummary.studyBreakdown.timeBoostPct, -3);
  assert.equal(fastSummary.studyPct, 111);
  assert.ok(fastSummary.overallScore > plainSummary.overallScore);
  assert.ok(plainSummary.overallScore > slowSummary.overallScore);

  const { archivedRecord: fastRec } = archiveAndResetDay(fastDay);
  assert.equal(computeRecordStudyBasePct(fastRec), 100);
  assert.equal(computeRecordStudyProgressPct(fastRec), 111);

  const { archivedRecord: slowRec } = archiveAndResetDay(slowDay);
  assert.equal(computeRecordStudyBasePct(slowRec), 100);
  assert.equal(computeRecordStudyProgressPct(slowRec), 97);

  // Task progress never drops below 0% even if an incomplete task has a late completed bonus subtask
  assert.equal(
    computeTaskProgress({
      id: 't_clamp',
      title: 'Incomplete task',
      completed: false,
      subtasks: [
        { id: 'r1', title: 'Main step', completed: false },
        { id: 'b1', title: 'Bonus step', completed: true, isBonus: true, plannedMinutes: 10, actualMinutes: 20 },
      ],
    }),
    0.12
  );
  assert.equal(
    computeTaskProgress({
      id: 't_zero',
      title: 'Zero base task',
      completed: false,
      subtasks: [
        { id: 'r1', title: 'Main step', completed: false },
        { id: 'r2', title: 'Main step 2', completed: false },
        { id: 'b1', title: 'Bonus late only', completed: false, isBonus: true },
      ],
    }),
    0
  );
});

test('sanitizeMultilineTitle and sanitizeDailyState preserve intentional Enter line breaks on tasks and subtasks', () => {
  assert.equal(
    sanitizeMultilineTitle('  l6   el moaser study  ', LIMITS.MAX_TASK_TITLE_LEN),
    'l6 el moaser study'
  );
  assert.equal(
    sanitizeMultilineTitle('l6 el moaser\r\n  pages 12-18  \n\n  extra sheet ', LIMITS.MAX_TASK_TITLE_LEN),
    'l6 el moaser\npages 12-18\nextra sheet'
  );

  const day = createInitialDailyState(new Date('2026-11-29T10:00:00'));
  day.studyTasks = [
    {
      id: 't1',
      title: 'Chemistry Lesson 6\nEl Moaser Sheet',
      completed: false,
      subject: 'Chemistry',
      subtasks: [
        { id: 's1', title: 'Part A\nPages 1-4', completed: false },
      ],
    },
  ];
  const clean = sanitizeDailyState(day);
  assert.equal(clean.studyTasks[0].title, 'Chemistry Lesson 6\nEl Moaser Sheet');
  assert.equal(clean.studyTasks[0].subtasks?.[0].title, 'Part A\nPages 1-4');
});

test('Weekly Calendar helpers handle repeating weekly lessons, specific dates, 12h time, and priority sorting', () => {
  assert.equal(formatTime12h('22:00'), '10:00 PM');
  assert.equal(formatTime12h('00:05'), '12:05 AM');
  assert.equal(formatTime12h('12:30'), '12:30 PM');
  assert.equal(computeScheduleDurationMinutes('22:00', '23:30'), 90);

  // Nov 29, 2026 is a Sunday
  const week = getWeekDateDays('2026-11-29', 0);
  assert.equal(week.length, 7);
  assert.equal(week[0].dayName, 'Sunday');
  assert.equal(week[0].dateKey, '2026-11-29');
  assert.equal(week[6].dayName, 'Saturday');
  assert.equal(week[6].dateKey, '2026-12-05');

  const sundayEnglish = sanitizeScheduleEvent({
    id: 'evt_eng',
    title: 'English lesson',
    subject: 'English',
    recurrence: 'weekly',
    dayOfWeek: 0, // Sunday
    startTime: '22:00',
    endTime: '23:30',
    priority: 'high',
  });
  const sundayMorningLow = sanitizeScheduleEvent({
    id: 'evt_morn',
    title: 'Warmup Vocab',
    subject: 'English',
    recurrence: 'weekly',
    dayOfWeek: 0,
    startTime: '09:00',
    priority: 'low',
  });
  const specificDec6 = sanitizeScheduleEvent({
    id: 'evt_once',
    title: 'Physics Mock Exam',
    subject: 'Physics',
    recurrence: 'once',
    dateKey: '2026-12-06',
    startTime: '18:00',
    priority: 'high',
  });
  // Missing dateKey for 'once' event should fail sanitization cleanly
  const invalidOnce = sanitizeScheduleEvent({
    id: 'bad',
    title: 'Broken',
    recurrence: 'once',
    startTime: '10:00',
  });
  assert.equal(invalidOnce, null);

  const allEvents = [sundayEnglish!, sundayMorningLow!, specificDec6!];
  // On Sunday Nov 29 -> morning warmup (09:00) then English lesson (22:00)
  const nov29 = getEventsForDate(allEvents, '2026-11-29');
  assert.deepEqual(
    nov29.map((e) => e.id),
    ['evt_morn', 'evt_eng']
  );

  // Next Sunday Dec 6 -> weekly events STILL repeat + one-time Physics Mock Exam appears!
  const dec6 = getEventsForDate(allEvents, '2026-12-06');
  assert.deepEqual(
    dec6.map((e) => e.id),
    ['evt_morn', 'evt_once', 'evt_eng']
  );

  // Monday Nov 30 -> none of Sunday/Dec 6 events appear
  assert.equal(getEventsForDate(allEvents, '2026-11-30').length, 0);
});

test('all-skipped subtasks still respect explicit parent completion without sticking at 0%', () => {
  assert.equal(
    computeTaskProgress({
      id: 'all-skip-done',
      title: 'Lesson wrapped manually',
      completed: true,
      subtasks: [
        { id: 's1', title: 'Step A', completed: false, cancelled: true },
        { id: 's2', title: 'Step B', completed: false, cancelled: true },
      ],
    }),
    1
  );
});

test('bonus-only day preserves timeBoostRatio separately and breakdown stays within effectivePct cap', () => {
  const bonusOnly = createInitialDailyState(new Date('2026-11-29T12:00:00'));
  bonusOnly.studyTasks = [
    {
      id: 'b1',
      title: 'Extra Mock Paper',
      completed: true,
      isBonus: true,
      plannedMinutes: 40,
      actualMinutes: 30, // +11.25% pace boost on bonus task -> 1.1125 * 0.25 = 0.2781 -> 28%
    },
  ];
  const bd = computeStudyBreakdown(bonusOnly.studyTasks);
  assert.equal(bd.regularTotal, 0);
  assert.equal(bd.basePct, 0);
  assert.equal(bd.bonusLiftPct, 25);
  assert.equal(bd.timeBoostPct, 3);
  assert.equal(bd.effectivePct, 28);

  bonusOnly.prayers = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true };
  bonusOnly.sleep = { bedtime: '23:00', wakeTime: '06:00', note: '' };
  bonusOnly.physicalActivity = { completed: true, note: '' };
  bonusOnly.reviewVideo = { completed: true, note: '' };
  bonusOnly.socialConnections = {
    talkedFiveFriends: { completed: true, note: '', count: 5 },
    calledFriend: { completed: true, note: '' },
  };
  // 100% non-study + 0.2781 * 55 (15.3) = 115%
  assert.equal(computeDaySummary(bonusOnly).overallScore, 115);

  // Also test high bonus + pace cap invariant (<= 150%)
  const maxed = createInitialDailyState(new Date('2026-11-29T12:00:00'));
  maxed.studyTasks = [
    {
      id: 'r1',
      title: 'Main',
      completed: true,
      plannedMinutes: 60,
      actualMinutes: 30,
      subtasks: [
        { id: 's1', title: 'Step 1', completed: true },
        { id: 'b1', title: 'Bonus 1', completed: true, isBonus: true },
        { id: 'b2', title: 'Bonus 2', completed: true, isBonus: true },
      ],
    },
    { id: 'extra1', title: 'Extra 1', completed: true, isBonus: true },
    { id: 'extra2', title: 'Extra 2', completed: true, isBonus: true },
  ];
  const maxedBd = computeStudyBreakdown(maxed.studyTasks);
  assert.equal(maxedBd.effectivePct, 150);
  assert.ok(maxedBd.basePct + maxedBd.bonusLiftPct + maxedBd.timeBoostPct <= 151);
});

test('Connections & Recharge partial combinations map cleanly to 8% Friends + 6% Activity + 6% Video (20%) + 5% Wake 5-7 AM and sanitize counts', () => {
  const s = createInitialDailyState(new Date('2026-11-29T12:00:00'));
  // Talked 5+ (4%) + Video (6%) = 10 -> on zero-study day scaled by /45 * 100 = 22.22 -> 22%
  s.socialConnections.talkedFiveFriends = { completed: true, note: 'Texted 5 friends', count: 5 };
  s.reviewVideo = { completed: true, note: 'Recorded recap' };
  assert.equal(computeDaySummary(s).overallScore, 22);

  // Add one regular incomplete study task so denominator stays 100%: 4 + 6 = 10%
  s.studyTasks = [{ id: 'st1', title: 'Chem Ch1', completed: false }];
  assert.equal(computeDaySummary(s).overallScore, 10);

  // Add call friend (+4 -> 14%) and physical (+6 -> 20%)
  s.socialConnections.calledFriend = { completed: true, note: 'Called Ali' };
  s.physicalActivity = { completed: true, note: 'Walked 30m' };
  assert.equal(computeDaySummary(s).overallScore, 20);

  // Add wake in 5-7 AM window (+5 -> 25%)
  s.sleep = { bedtime: '23:15', wakeTime: '06:15', note: '' };
  assert.equal(computeDaySummary(s).overallScore, 25);

  // Legacy completed:true with missing count heals to count=5, and negative count clamps to 0
  const healed = sanitizeDailyState({
    ...s,
    socialConnections: {
      talkedFiveFriends: { completed: true, note: 'Ok' },
      calledFriend: { completed: true, note: 'Called' },
    },
  });
  assert.equal(healed.socialConnections.talkedFiveFriends.count, 5);

  const clamped = sanitizeDailyState({
    ...s,
    socialConnections: {
      talkedFiveFriends: { completed: false, note: '', count: -9 },
      calledFriend: { completed: false, note: '' },
    },
  });
  assert.equal(clamped.socialConnections.talkedFiveFriends.count, 0);
});

test('resolveTaskDuration rolls up non-cancelled subtask times to parent task without double-counting totals, scores, or achievements', () => {
  // 1) Two timed subtasks (20m + 30m) + one untimed subtask -> parent resolves to 50m
  const taskTwoTimed = {
    id: 't1',
    title: 'Organic Lesson 6',
    completed: false,
    plannedMinutes: 99, // even if stale manual value existed, active subtasks take precedence
    subtasks: [
      { id: 's1', title: 'Watch lesson', completed: false, plannedMinutes: 20 },
      { id: 's2', title: 'Solve sheet', completed: false, plannedMinutes: 30 },
      { id: 's3', title: 'Quick review', completed: false },
    ],
  };
  const r1 = resolveTaskDuration(taskTwoTimed);
  assert.equal(r1.plannedMinutes, 50);
  assert.equal(r1.actualMinutes, undefined);
  assert.equal(r1.plannedFromSubtasks, true);
  assert.equal(r1.actualFromSubtasks, false);
  assert.equal(
    evaluateDurationPerformance(r1.plannedMinutes, r1.actualMinutes, false).label,
    '50m target'
  );

  // 2) Partial subtask actuals: s1 logged 15m (goal 20m), s2 still has no actual logged -> no false "early" label
  const partialTask = {
    ...taskTwoTimed,
    subtasks: [
      { id: 's1', title: 'Watch lesson', completed: true, plannedMinutes: 20, actualMinutes: 15 },
      { id: 's2', title: 'Solve sheet', completed: false, plannedMinutes: 30 },
      { id: 's3', title: 'Quick review', completed: false },
    ],
  };
  const rPartial = resolveTaskDuration(partialTask);
  assert.equal(rPartial.plannedMinutes, 50);
  assert.equal(rPartial.actualMinutes, 15);
  assert.equal(rPartial.hasPartialSubtaskActuals, true);
  assert.equal(
    evaluateDurationPerformance(rPartial.plannedMinutes, rPartial.actualMinutes, false, {
      partialActuals: rPartial.hasPartialSubtaskActuals,
    }).label,
    '15m logged · 50m goal'
  );

  // 3) Both timed subtasks logged actuals (15m + 25m = 40m vs 50m goal) -> parent shows 40m (goal 50m) · 10m early
  //    AND computeStudyBreakdown counts 50m planned & 40m actual ONCE (not 100m/80m!)
  const fullTimedTask = {
    id: 't1',
    title: 'Organic Lesson 6',
    completed: true,
    subtasks: [
      { id: 's1', title: 'Watch lesson', completed: true, plannedMinutes: 20, actualMinutes: 15 }, // +11.25%
      { id: 's2', title: 'Solve sheet', completed: true, plannedMinutes: 30, actualMinutes: 25 }, // +10.83%
    ],
  };
  const rFull = resolveTaskDuration(fullTimedTask);
  assert.equal(rFull.plannedMinutes, 50);
  assert.equal(rFull.actualMinutes, 40);
  assert.equal(rFull.hasPartialSubtaskActuals, false);
  assert.equal(rFull.hasSubtaskDurationPair, true);
  assert.equal(
    evaluateDurationPerformance(rFull.plannedMinutes, rFull.actualMinutes, true, {
      hideBonusPct: rFull.hasSubtaskDurationPair,
    }).label,
    '40m (goal 50m) · 10m early'
  );

  const bd = computeStudyBreakdown([fullTimedTask]);
  assert.equal(bd.totalPlannedMinutes, 50);
  assert.equal(bd.totalActualMinutes, 40);
  assert.equal(bd.timedCompletedOnTime, 2);
  // Progress should be 100% + ~11.04% subTimeBoost = 111% (NOT double-boosted!)
  assert.equal(bd.effectivePct, 111);

  // 4) Skipping a 30m subtask removes its 30m from parent total immediately
  const withSkipped = {
    ...fullTimedTask,
    subtasks: [
      fullTimedTask.subtasks[0],
      { ...fullTimedTask.subtasks[1], cancelled: true },
    ],
  };
  const rSkip = resolveTaskDuration(withSkipped);
  assert.equal(rSkip.plannedMinutes, 20);
  assert.equal(rSkip.actualMinutes, 15);

  // 5) Subtasks only set planned (20m + 30m = 50m), user logs actual 40m on the parent task directly
  const hybridTask = {
    id: 't_hybrid',
    title: 'Hybrid Timing',
    completed: true,
    actualMinutes: 40,
    subtasks: [
      { id: 's1', title: 'Part 1', completed: true, plannedMinutes: 20 },
      { id: 's2', title: 'Part 2', completed: true, plannedMinutes: 30 },
    ],
  };
  const rHybrid = resolveTaskDuration(hybridTask);
  assert.equal(rHybrid.plannedMinutes, 50);
  assert.equal(rHybrid.actualMinutes, 40);
  assert.equal(rHybrid.hasSubtaskDurationPair, false);
  assert.equal(computeTaskProgress(hybridTask), 1.11);
  const bdHybrid = computeStudyBreakdown([hybridTask]);
  assert.equal(bdHybrid.totalPlannedMinutes, 50);
  assert.equal(bdHybrid.totalActualMinutes, 40);
  assert.equal(bdHybrid.timedCompletedOnTime, 1);

  // 6) Large multi-subtask sum (> 1440m) preserves total for display when allowSummedTotal is set
  const bigTask = {
    id: 't_big',
    title: 'Marathon Revision',
    completed: false,
    subtasks: [
      { id: 'b1', title: 'Block 1', completed: false, plannedMinutes: 900 },
      { id: 'b2', title: 'Block 2', completed: false, plannedMinutes: 900 },
    ],
  };
  const rBig = resolveTaskDuration(bigTask);
  assert.equal(rBig.plannedMinutes, 1800);
  assert.equal(
    evaluateDurationPerformance(rBig.plannedMinutes, undefined, false, {
      allowSummedTotal: true,
    }).label,
    '1800m target'
  );
});

test('appendTemplateSubtasks appends custom set steps strictly after existing subtasks and groupTemplatesBySubject organizes sets by subject', () => {
  const existing = [
    { id: 'manual_1', title: 'Intro note', completed: true, plannedMinutes: 10 },
    { id: 'manual_2', title: 'Read summary', completed: false },
  ];
  const arabicSet1 = {
    id: 'tpl_ar_1',
    name: 'Arabic Set 1',
    subject: 'Arabic',
    steps: ['Watch Nahw video', 'Solve 20 questions'],
    updatedAtMs: 1000,
  };
  const arabicSet2 = {
    id: 'tpl_ar_2',
    name: 'Arabic Set 2',
    subject: 'Arabic',
    steps: ['Balagha drill', 'Review mistakes'],
    updatedAtMs: 2000,
  };
  const chemSet1 = {
    id: 'tpl_chem_1',
    name: 'Chemistry Lab Set',
    subject: 'Chemistry',
    steps: ['Watch organic lecture', 'Balance equations'],
    updatedAtMs: 1500,
  };

  // Appending Arabic Set 1 preserves existing subtasks in order at the front
  const afterFirstSet = appendTemplateSubtasks(existing, arabicSet1, 'run1');
  assert.equal(afterFirstSet.length, 4);
  assert.equal(afterFirstSet[0].id, 'manual_1');
  assert.equal(afterFirstSet[0].completed, true);
  assert.equal(afterFirstSet[0].plannedMinutes, 10);
  assert.equal(afterFirstSet[1].id, 'manual_2');
  assert.equal(afterFirstSet[2].title, 'Watch Nahw video');
  assert.equal(afterFirstSet[3].title, 'Solve 20 questions');
  assert.notEqual(afterFirstSet[2].id, afterFirstSet[3].id);

  // Appending a second set preserves all 4 prior subtasks and appends after them
  const afterSecondSet = appendTemplateSubtasks(afterFirstSet, arabicSet2, 'run2');
  assert.equal(afterSecondSet.length, 6);
  assert.deepEqual(
    afterSecondSet.map((s) => s.title),
    [
      'Intro note',
      'Read summary',
      'Watch Nahw video',
      'Solve 20 questions',
      'Balagha drill',
      'Review mistakes',
    ]
  );

  // Respects LIMITS.MAX_SUBTASKS without erasing existing steps
  const almostFull = Array.from({ length: LIMITS.MAX_SUBTASKS - 1 }, (_, i) => ({
    id: `ex_${i}`,
    title: `Step ${i + 1}`,
    completed: false,
  }));
  const capped = appendTemplateSubtasks(almostFull, arabicSet1, 'cap1');
  assert.equal(capped.length, LIMITS.MAX_SUBTASKS);
  assert.equal(capped[0].id, 'ex_0');
  assert.equal(capped[LIMITS.MAX_SUBTASKS - 2].id, `ex_${LIMITS.MAX_SUBTASKS - 2}`);
  assert.equal(capped[LIMITS.MAX_SUBTASKS - 1].title, 'Watch Nahw video');

  // Grouping puts priority subject first, sorts sets newest-first inside each subject, and other subjects alphabetically
  const groupedChemFirst = groupTemplatesBySubject(
    [arabicSet1, chemSet1, arabicSet2],
    'Chemistry'
  );
  assert.deepEqual(
    groupedChemFirst.map((g) => g.subject),
    ['Chemistry', 'Arabic']
  );
  assert.deepEqual(
    groupedChemFirst[1].templates.map((t) => t.id),
    ['tpl_ar_2', 'tpl_ar_1']
  );
});

test('Month Calendar Grid and day-stepping helpers align Sunday-Saturday cleanly across months and years', () => {
  // November 2026: Nov 1 is Sunday (dayOfWeek 0), 30 days -> 35 cells (5 full weeks)
  const novGrid = getMonthCalendarGrid('2026-11-30', 0);
  assert.equal(novGrid.monthLabel, 'November 2026');
  assert.equal(novGrid.year, 2026);
  assert.equal(novGrid.monthIndex, 10);
  assert.equal(novGrid.days.length, 35);
  assert.equal(novGrid.days[0].dateKey, '2026-11-01');
  assert.equal(novGrid.days[0].dayOfWeek, 0);
  assert.equal(novGrid.days[29].dateKey, '2026-11-30');
  assert.equal(novGrid.days[29].isCurrentMonth, true);
  assert.equal(novGrid.days[30].dateKey, '2026-12-01');
  assert.equal(novGrid.days[30].isCurrentMonth, false);

  // Next month (+1 from Nov 2026) -> December 2026 (Dec 1 is Tuesday -> 2 leading Nov days)
  const decGrid = getMonthCalendarGrid('2026-11-30', 1);
  assert.equal(decGrid.monthLabel, 'December 2026');
  assert.equal(decGrid.days[0].dateKey, '2026-11-29');
  assert.equal(decGrid.days[0].isCurrentMonth, false);
  assert.equal(decGrid.days[2].dateKey, '2026-12-01');
  assert.equal(decGrid.days[2].isCurrentMonth, true);
  assert.equal(decGrid.days.filter((d) => d.isCurrentMonth).length, 31);

  // Month needing 6 weeks: May 2026 (May 1 is Friday = 5, 31 days -> 36 -> 42 cells)
  const mayGrid = getMonthCalendarGrid('2026-05-10', 0);
  assert.equal(mayGrid.days.length, 42);

  // Day stepping across month/year boundaries
  assert.equal(shiftDateKey('2026-11-30', 1), '2026-12-01');
  assert.equal(shiftDateKey('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDateKey('2026-12-01', -1), '2026-11-30');
  assert.match(formatCalendarDayFullLabel('2026-12-05'), /Saturday.*Dec.*5.*2026/);
});

test('Next study task focus shows at most one active task, supports dismissal after skimming, and only advances within same subject', () => {
  const dateKey = '2026-12-07';
  const tasks = [
    {
      id: 'chem_1',
      title: 'Organic Lesson 1',
      subject: 'Chemistry',
      completed: false,
      subtasks: [
        { id: 'c1', title: 'Watch', completed: false },
        { id: 'c2', title: 'Solve', completed: false },
      ],
    },
    {
      id: 'chem_2',
      title: 'Organic Lesson 2',
      subject: 'Chemistry',
      completed: false,
    },
    {
      id: 'phys_1',
      title: 'Optics Lesson 1',
      subject: 'Physics',
      completed: false,
      subtasks: [
        { id: 'p1', title: 'Watch', completed: false },
        { id: 'p2', title: 'Solve', completed: false },
      ],
    },
    {
      id: 'arab_1',
      title: 'Nahw Practice',
      subject: 'Arabic',
      completed: false,
    },
  ];

  // 1. Fresh day: nothing shows Next yet (never marks all 4 subjects Next)
  let focus = createEmptyNextStudyFocus(dateKey);
  assert.equal(sanitizeNextStudyFocus(focus, tasks, dateKey).activeTaskId, null);

  // 2. User starts finishing Chemistry Lesson 1 (checks 1st subtask) -> only chem_1 becomes Next
  const chem1Started = tasks.map((t) =>
    t.id === 'chem_1'
      ? {
          ...t,
          subtasks: t.subtasks!.map((s) => (s.id === 'c1' ? { ...s, completed: true } : s)),
        }
      : t
  );
  focus = noteStudyTaskActivity(focus, 'chem_1', chem1Started, dateKey);
  assert.equal(focus.activeTaskId, 'chem_1');

  // 3. User only skimmed a part of chem_1 and dismisses Next ("changed my mind")
  focus = dismissNextStudyTask(focus, 'chem_1', chem1Started, dateKey);
  assert.equal(focus.activeTaskId, null);
  assert.deepEqual(focus.dismissedTaskIds, ['chem_1']);

  // Further activity on dismissed chem_1 does NOT force Next back on it
  focus = noteStudyTaskActivity(focus, 'chem_1', chem1Started, dateKey);
  assert.equal(focus.activeTaskId, null);

  // 4. User explicitly pins chem_1 as Next again -> clears dismissal and marks chem_1
  focus = setNextStudyTask(focus, 'chem_1', chem1Started, dateKey);
  assert.equal(focus.activeTaskId, 'chem_1');
  assert.deepEqual(focus.dismissedTaskIds, []);

  // 5. Completing chem_1 advances Next strictly to chem_2 (same subject), not Physics or Arabic
  const chem1Completed = chem1Started.map((t) =>
    t.id === 'chem_1' ? { ...t, completed: true } : t
  );
  focus = advanceNextAfterTaskCompleted(focus, 'chem_1', chem1Completed, dateKey);
  assert.equal(focus.activeTaskId, 'chem_2');

  // 6. Completing chem_2 (last Chemistry task) clears Next instead of jumping to Physics/Arabic
  const chem2Completed = chem1Completed.map((t) =>
    t.id === 'chem_2' ? { ...t, completed: true } : t
  );
  focus = advanceNextAfterTaskCompleted(focus, 'chem_2', chem2Completed, dateKey);
  assert.equal(focus.activeTaskId, null);

  // 7. New day resets Next focus cleanly
  assert.equal(sanitizeNextStudyFocus(focus, chem2Completed, '2026-12-08').activeTaskId, null);
});

test('Calendar layer filter, Focus Mode, Time Allocation, and Up Next support Weekly Lessons, Important Events, and Both', () => {
  const sampleEvents = [
    sanitizeScheduleEvent({
      id: 'lesson_phys',
      title: 'Physics Kinematics Lesson',
      subject: 'Physics',
      recurrence: 'weekly',
      dayOfWeek: 1, // Monday
      startTime: '08:00',
      endTime: '09:30', // 90m
      priority: 'medium',
    })!,
    sanitizeScheduleEvent({
      id: 'lesson_rev',
      title: 'Weekly Review',
      subject: 'General',
      recurrence: 'weekly',
      dayOfWeek: 0, // Sunday
      startTime: '18:00',
      endTime: '19:00', // 60m
      priority: 'low',
    })!,
    sanitizeScheduleEvent({
      id: 'evt_exam',
      title: 'Physics Exam Chapter 2',
      subject: 'Physics',
      recurrence: 'once',
      dateKey: '2026-12-10', // Thursday
      startTime: '20:00',
      endTime: '21:30', // 90m
      priority: 'high',
    })!,
    sanitizeScheduleEvent({
      id: 'evt_friends',
      title: 'Coffee with Friends',
      subject: 'Friends',
      recurrence: 'once',
      dateKey: '2026-12-07', // Monday
      startTime: '21:00',
      endTime: '22:00', // 60m
      priority: 'low',
    })!,
  ];

  // Category classification
  assert.equal(getScheduleEventCategory(sampleEvents[0]), 'lesson');
  assert.equal(getScheduleEventCategory(sampleEvents[2]), 'event');

  // Filtering by layer: lessons / events / both + focus mode
  assert.equal(filterScheduleEvents(sampleEvents, { layer: 'all' }).length, 4);
  assert.deepEqual(
    filterScheduleEvents(sampleEvents, { layer: 'lessons' }).map((e) => e.id),
    ['lesson_phys', 'lesson_rev']
  );
  assert.deepEqual(
    filterScheduleEvents(sampleEvents, { layer: 'events' }).map((e) => e.id),
    ['evt_exam', 'evt_friends']
  );
  // Focus mode hides low priority items when priority filter is all
  assert.deepEqual(
    filterScheduleEvents(sampleEvents, { layer: 'all', focusMode: true }).map((e) => e.id),
    ['lesson_phys', 'evt_exam']
  );

  // Active week date keys (Dec 6 Sun – Dec 12 Sat 2026)
  const weekDays = getWeekDateDays('2026-12-07', 0).map((d) => d.dateKey);

  // Summary across "Both"
  const bothSummary = summarizeScheduleOccurrences(sampleEvents, weekDays, { layer: 'all' });
  assert.equal(bothSummary.totalItems, 4);
  assert.equal(bothSummary.lessonsCount, 2);
  assert.equal(bothSummary.eventsCount, 2);
  assert.equal(bothSummary.highCount, 1);
  assert.equal(bothSummary.mediumCount, 1);
  assert.equal(bothSummary.lowCount, 2);
  assert.equal(bothSummary.totalTimedMinutes, 300);
  // Physics = 90 + 90 = 180m (60%), General = 60m (20%), Friends = 60m (20%)
  assert.equal(bothSummary.subjectBreakdown[0].subject, 'Physics');
  assert.equal(bothSummary.subjectBreakdown[0].minutes, 180);
  assert.equal(bothSummary.subjectBreakdown[0].percentage, 60);

  // Summary filtered strictly to "Important Events"
  const eventsSummary = summarizeScheduleOccurrences(sampleEvents, weekDays, { layer: 'events' });
  assert.equal(eventsSummary.totalItems, 2);
  assert.equal(eventsSummary.lessonsCount, 0);
  assert.equal(eventsSummary.eventsCount, 2);
  assert.equal(eventsSummary.totalTimedMinutes, 150);

  // Up Next on Monday 2026-12-07 at 19:30 finds 9:00 PM event today when showing Both
  const upNextMonday = findUpNextScheduleEvent(
    sampleEvents,
    '2026-12-07',
    '19:30',
    weekDays,
    { layer: 'all' }
  );
  assert.equal(upNextMonday?.event.id, 'evt_friends');
  assert.equal(upNextMonday?.isToday, true);

  // With Focus Mode ON on Monday at 19:30, skips low-priority friends outing and finds Thursday Physics Exam
  const upNextFocus = findUpNextScheduleEvent(
    sampleEvents,
    '2026-12-07',
    '19:30',
    weekDays,
    { layer: 'all', focusMode: true }
  );
  assert.equal(upNextFocus?.event.id, 'evt_exam');
  assert.equal(upNextFocus?.isToday, false);
  assert.equal(upNextFocus?.dateKey, '2026-12-10');

  // Upcoming important events list chronologically
  const upcomingImportant = findUpcomingImportantEvents(sampleEvents, '2026-12-07');
  assert.deepEqual(
    upcomingImportant.map((e) => e.id),
    ['evt_friends', 'evt_exam']
  );
});

test('StudyTemplate stepPlannedMinutes stores per-step target times and propagates plannedMinutes into applied subtasks', () => {
  const mathsTpl = sanitizeStudyTemplate({
    id: 'tpl_math_timed',
    name: 'Maths Lesson Flow',
    subject: 'Mathematics',
    steps: ['Watch concept video', 'Solve worksheet exercises', 'Review mistakes'],
    stepPlannedMinutes: [30, 45, 0],
    updatedAtMs: 5000,
  })!;

  assert.ok(mathsTpl);
  assert.deepEqual(mathsTpl.stepPlannedMinutes, [30, 45, 0]);

  const generated = buildSubtasksFromTemplate(mathsTpl, 'math1');
  assert.equal(generated.length, 3);
  assert.equal(generated[0].plannedMinutes, 30);
  assert.equal(generated[1].plannedMinutes, 45);
  assert.equal(generated[2].plannedMinutes, undefined);

  // Automatic task duration totals resolve immediately from template targets
  const resolvedBeforeActual = resolveTaskDuration({
    id: 'task_math',
    title: 'Integration Lesson 4',
    completed: false,
    subject: 'Mathematics',
    subtasks: generated,
  });
  assert.equal(resolvedBeforeActual.plannedMinutes, 75);
  assert.equal(resolvedBeforeActual.actualMinutes, undefined);

  // Logging actual minutes once studying begins updates pace cleanly
  const startedSubtasks = generated.map((s, idx) =>
    idx === 0 ? { ...s, completed: true, actualMinutes: 25 } : s
  );
  const subEval = evaluateDurationPerformance(
    startedSubtasks[0].plannedMinutes,
    startedSubtasks[0].actualMinutes,
    startedSubtasks[0].completed
  );
  assert.equal(subEval.status, 'on-time');
  assert.equal(subEval.label, '25m (goal 30m) · 5m early (+11%)');

  // If no step has a target > 0, stepPlannedMinutes is omitted for clean storage
  const untimedTpl = sanitizeStudyTemplate({
    id: 'tpl_plain',
    name: 'Plain Steps',
    subject: 'Biology',
    steps: ['Read chapter', 'Annotate'],
    stepPlannedMinutes: [0, -5],
  })!;
  assert.equal(untimedTpl.stepPlannedMinutes, undefined);
});

test('WeeklyScheduleEvent per-date overrides skip or reschedule a single week without affecting past or future weeks', () => {
  const mondayLesson = sanitizeScheduleEvent({
    id: 'weekly_math',
    title: 'Math Calculus Session',
    subject: 'Mathematics',
    recurrence: 'weekly',
    dayOfWeek: 1, // Monday
    startTime: '18:00',
    endTime: '19:30', // 90m
    priority: 'high',
    updatedAtMs: 1000,
  })!;

  // Week 1: Dec 7, Week 2: Dec 14, Week 3: Dec 21
  assert.equal(getEventsForDate([mondayLesson], '2026-12-07')[0].startTime, '18:00');
  assert.equal(getEventsForDate([mondayLesson], '2026-12-14')[0].startTime, '18:00');
  assert.equal(getEventsForDate([mondayLesson], '2026-12-21')[0].startTime, '18:00');

  // 1) Cancel ONLY Week 2 (2026-12-14)
  const skippedWeek2 = setScheduleDateOverride(mondayLesson, '2026-12-14', { cancelled: true });
  assert.equal(getEventsForDate([skippedWeek2], '2026-12-07').length, 1);
  assert.equal(getEventsForDate([skippedWeek2], '2026-12-14').length, 0);
  assert.equal(getEventsForDate([skippedWeek2], '2026-12-21').length, 1);

  // includeCancelled allows UI to show "Canceled for this week" + Restore button strictly on Dec 14
  const dec14WithCancelled = getEventsForDate([skippedWeek2], '2026-12-14', {
    includeCancelled: true,
  });
  assert.equal(dec14WithCancelled.length, 1);
  assert.equal(dec14WithCancelled[0].isCancelledForDate, true);

  // Period summary & Up Next exclude skipped Dec 14 but include Week 1 & Week 3
  const week2Summary = summarizeScheduleOccurrences([skippedWeek2], ['2026-12-14']);
  assert.equal(week2Summary.totalItems, 0);
  assert.equal(week2Summary.totalTimedMinutes, 0);

  // 2) Reschedule ONLY Week 2 (2026-12-14) from 18:00-19:30 to 20:30-21:30 (60m)
  const movedWeek2 = setScheduleDateOverride(skippedWeek2, '2026-12-14', {
    startTime: '20:30',
    endTime: '21:30',
  });
  const dec7Resolved = resolveScheduleEventForDate(movedWeek2, '2026-12-07');
  const dec14Resolved = resolveScheduleEventForDate(movedWeek2, '2026-12-14');
  const dec21Resolved = resolveScheduleEventForDate(movedWeek2, '2026-12-21');

  assert.equal(dec7Resolved.startTime, '18:00');
  assert.equal(dec7Resolved.endTime, '19:30');
  assert.equal(Boolean(dec7Resolved.isTimeOverriddenForDate), false);

  assert.equal(dec14Resolved.startTime, '20:30');
  assert.equal(dec14Resolved.endTime, '21:30');
  assert.equal(dec14Resolved.isTimeOverriddenForDate, true);
  assert.equal(dec14Resolved.baseStartTime, '18:00');

  assert.equal(dec21Resolved.startTime, '18:00');
  assert.equal(dec21Resolved.endTime, '19:30');
  assert.equal(Boolean(dec21Resolved.isTimeOverriddenForDate), false);

  // Period summary uses Dec 14 overridden duration (60m instead of 90m)
  const movedWeek2Summary = summarizeScheduleOccurrences([movedWeek2], ['2026-12-14']);
  assert.equal(movedWeek2Summary.totalTimedMinutes, 60);

  // 3) Reset Dec 14 back to regular weekly schedule
  const restored = setScheduleDateOverride(movedWeek2, '2026-12-14', null);
  assert.equal(restored.overrides, undefined);
  assert.equal(getEventsForDate([restored], '2026-12-14')[0].startTime, '18:00');
});

test('Study task dual timers track Focused time (with Pause/Resume) separately from continuous Elapsed time across reloads', () => {
  const t11_00 = Date.parse('2026-12-08T11:00:00Z');
  const t11_20 = Date.parse('2026-12-08T11:20:00Z'); // 20 min studied
  const t11_45 = Date.parse('2026-12-08T11:45:00Z'); // mid-break (app closed/reopened)
  const t12_20 = Date.parse('2026-12-08T12:20:00Z'); // resumed after 60 min break
  const t12_30 = Date.parse('2026-12-08T12:30:00Z'); // finished (+10 min focus => 30 min focus, 90 min elapsed)

  const baseTask = {
    id: 'timer_task_1',
    title: 'Solve Physics Chapter 2',
    completed: false,
    subject: 'Physics',
  };

  // Start at 11:00
  const started = startStudyTaskTimer(baseTask, t11_00);
  assert.equal(started.timerStartedAt, t11_00);
  assert.equal(started.focusResumedAt, t11_00);
  assert.equal(started.focusAccumulatedSec, 0);
  assert.equal(started.timerFinishedAt, undefined);

  // Pause focus at 11:20
  const paused = pauseStudyTaskFocus(started, t11_20);
  assert.equal(paused.focusAccumulatedSec, 20 * 60);
  assert.equal(paused.focusResumedAt, undefined);

  // Simulate closing/reopening at 11:45 during break
  const afterReloadPaused = sanitizeDailyState({
    ...createInitialDailyState(new Date('2026-12-08T11:45:00Z')),
    studyTasks: JSON.parse(JSON.stringify([paused])),
  }).studyTasks[0];

  const midBreakSnap = computeStudyTaskTimings(afterReloadPaused, t11_45);
  assert.equal(midBreakSnap.status, 'paused');
  assert.equal(midBreakSnap.focusedSec, 20 * 60);
  assert.equal(midBreakSnap.elapsedSec, 45 * 60);

  // Resume at 12:20 and Finish at 12:30
  const resumed = resumeStudyTaskFocus(afterReloadPaused, t12_20);
  assert.equal(resumed.focusResumedAt, t12_20);

  const finished = finishStudyTaskTimer(resumed, t12_30);
  assert.equal(finished.completed, true);
  assert.equal(finished.focusResumedAt, undefined);
  assert.equal(finished.timerFinishedAt, t12_30);

  const afterReloadFinished = sanitizeDailyState({
    ...createInitialDailyState(new Date('2026-12-08T12:30:00Z')),
    studyTasks: JSON.parse(JSON.stringify([finished])),
  }).studyTasks[0];

  const finalSnap = computeStudyTaskTimings(afterReloadFinished, t12_30 + 600_000);
  assert.equal(finalSnap.status, 'finished');
  assert.equal(finalSnap.focusedSec, 30 * 60);
  assert.equal(finalSnap.elapsedSec, 90 * 60);
  assert.equal(formatSavedStudyDuration(finalSnap.focusedSec), '30 min');
  assert.equal(formatSavedStudyDuration(finalSnap.elapsedSec), '1 hr 30 min');
});

test('Dual timer formatters and sanitization guard against invalid inputs and idle tasks', () => {
  assert.equal(formatSavedStudyDuration(0), '0 min');
  assert.equal(formatSavedStudyDuration(-12), '0 min');
  assert.equal(formatSavedStudyDuration(8), '8 sec');
  assert.equal(formatSavedStudyDuration(3600), '1 hr');
  assert.equal(formatSavedStudyDuration(5400), '1 hr 30 min');

  assert.equal(formatLiveTimerClock(8), '00:08');
  assert.equal(formatLiveTimerClock(1800), '30:00');
  assert.equal(formatLiveTimerClock(5400), '1:30:00');

  const malformed = sanitizeDailyState({
    ...createInitialDailyState(new Date('2026-12-08T12:00:00Z')),
    studyTasks: [
      {
        id: 'orphan_task',
        title: 'Task without start',
        completed: false,
        focusAccumulatedSec: 999,
        focusResumedAt: Date.now(),
      },
    ],
  }).studyTasks[0];

  assert.equal(malformed.timerStartedAt, undefined);
  assert.equal(malformed.focusAccumulatedSec, undefined);
  assert.equal(malformed.focusResumedAt, undefined);
  assert.deepEqual(computeStudyTaskTimings(malformed), {
    status: 'idle',
    focusedSec: 0,
    elapsedSec: 0,
  });
});

test('Focus checkmark splits track per-step focused durations, fill subtask actualMinutes, and roll up to task actual time', () => {
  const t0 = Date.parse('2026-12-08T10:00:00Z');
  const t30 = Date.parse('2026-12-08T10:30:00Z'); // 30m focused on Subtask 1
  const t45 = Date.parse('2026-12-08T10:45:00Z'); // paused 15m break
  const t65 = Date.parse('2026-12-08T11:05:00Z'); // resumed +20m focused on Subtask 2

  let task: StudyTask = {
    id: 'calc_1',
    title: 'Calculus Lesson 3',
    completed: false,
    subject: 'Mathematics',
    subtasks: [
      { id: 's1', title: 'Watch lecture', completed: false, plannedMinutes: 25 },
      { id: 's2', title: 'Solve problems', completed: false, plannedMinutes: 25 },
    ],
  };

  task = startStudyTaskTimer(task, t0);
  assert.equal(computeCurrentFocusSplitSec(task, t30), 30 * 60);

  // Checkmark 1 at 30m -> logs 30m into Subtask 1 and resets split counter
  const split1 = recordStudyTaskFocusSplit(task, t30, { subtaskId: 's1' });
  task = split1.task;
  assert.equal(split1.splitSec, 30 * 60);
  assert.equal(split1.loggedMinutes, 30);
  assert.equal(task.subtasks?.[0].actualMinutes, 30);
  assert.deepEqual(task.focusSplits, [1800]);
  assert.equal(task.focusCheckpointSec, 1800);
  assert.equal(computeCurrentFocusSplitSec(task, t30), 0);

  // 15m break paused, then 20m focused on Subtask 2
  task = pauseStudyTaskFocus(task, t30);
  task = resumeStudyTaskFocus(task, t45);
  assert.equal(computeCurrentFocusSplitSec(task, t65), 20 * 60);

  const split2 = recordStudyTaskFocusSplit(task, t65, { subtaskId: 's2' });
  task = split2.task;
  assert.equal(split2.splitSec, 20 * 60);
  assert.equal(split2.loggedMinutes, 20);
  assert.equal(task.subtasks?.[1].actualMinutes, 20);
  assert.deepEqual(task.focusSplits, [1800, 1200]);

  // Parent task duration rolls up subtasks (50m planned, 50m actual) automatically
  const rolled = resolveTaskDuration(task);
  assert.equal(rolled.plannedMinutes, 50);
  assert.equal(rolled.actualMinutes, 50);
  assert.equal(rolled.actualFromSubtasks, true);

  // Reload / sanitize preserves splits and checkpoint cleanly
  const reloaded = sanitizeDailyState({
    ...createInitialDailyState(new Date('2026-12-08T11:05:00Z')),
    studyTasks: JSON.parse(JSON.stringify([task])),
  }).studyTasks[0];
  assert.deepEqual(reloaded.focusSplits, [1800, 1200]);
  assert.equal(reloaded.focusCheckpointSec, 3000);
});

test('Decimal minutes allow 40-second splits (0.7m) and decimal inputs like 4.5m without forcing 1 minute', () => {
  assert.equal(sanitizeMinutes('0.7'), 0.7);
  assert.equal(sanitizeMinutes('4.5'), 4.5);
  assert.equal(sanitizeMinutes('4.25'), 4.25);
  assert.equal(sanitizeMinutes('0'), undefined);
  assert.equal(sanitizeMinutes('-1.5'), undefined);
  assert.equal(sanitizeMinutes(2000), 1440);

  assert.equal(splitSecondsToLoggedMinutes(40), 0.7);
  assert.equal(splitSecondsToLoggedMinutes(30), 0.5);
  assert.equal(splitSecondsToLoggedMinutes(270), 4.5);
  assert.equal(splitSecondsToLoggedMinutes(2), 0.1);
  assert.equal(splitSecondsToLoggedMinutes(1800), 30);

  const t0 = Date.parse('2026-12-08T12:00:00Z');
  const t40s = t0 + 40_000;
  let task: StudyTask = {
    id: 'decimal_1',
    title: 'Quick 40s Drill',
    completed: false,
    subject: 'Physics',
    subtasks: [
      { id: 'd1', title: 'Warmup card', completed: false, plannedMinutes: 1 },
      { id: 'd2', title: 'Deep problem', completed: false, plannedMinutes: 4.5 },
    ],
  };

  task = startStudyTaskTimer(task, t0);
  const split40 = recordStudyTaskFocusSplit(task, t40s, { subtaskId: 'd1', minAutoMinutes: true });
  task = split40.task;
  assert.equal(split40.loggedMinutes, 0.7);
  assert.equal(task.subtasks?.[0].actualMinutes, 0.7);

  // Manually log 4.5 min on second subtask
  task = {
    ...task,
    completed: true,
    subtasks: task.subtasks?.map((s) =>
      s.id === 'd2' ? { ...s, completed: true, actualMinutes: 4.5 } : { ...s, completed: true }
    ),
  };

  const rolled = resolveTaskDuration(task);
  assert.equal(rolled.plannedMinutes, 5.5);
  assert.equal(rolled.actualMinutes, 5.2);

  const evalRes = evaluateDurationPerformance(rolled.plannedMinutes, rolled.actualMinutes, true, {
    allowSummedTotal: true,
  });
  assert.equal(evalRes.status, 'on-time');
  assert.ok(evalRes.label.includes('5.2m (goal 5.5m)'));
  assert.ok(evalRes.label.includes('0.3m early'));

  // Reload / sanitize preserves decimal values cleanly
  const reloaded = sanitizeDailyState({
    ...createInitialDailyState(new Date('2026-12-08T12:05:00Z')),
    studyTasks: JSON.parse(JSON.stringify([task])),
  }).studyTasks[0];
  assert.equal(reloaded.subtasks?.[0].actualMinutes, 0.7);
  assert.equal(reloaded.subtasks?.[1].plannedMinutes, 4.5);
  assert.equal(reloaded.subtasks?.[1].actualMinutes, 4.5);
});

test('Daily Mistakes Review groups by day with weekday names, supports category blocks, and imposes no short char cutoff', () => {
  assert.ok(MISTAKE_CATEGORIES.some((c) => c.id === 'studying'));
  assert.ok(MISTAKE_CATEGORIES.some((c) => c.id === 'time-management'));
  assert.ok(LIMITS.MAX_MISTAKE_TEXT_LEN >= 10000);

  // Very long reflection (> 2,500 characters) must be preserved completely without short truncation
  const longProse = 'Today I spent too long rereading notes instead of solving problems. '.repeat(45).trim();
  assert.ok(longProse.length > 2500);

  const mondayEntry = sanitizeMistakeEntry({
    id: 'm_mon_1',
    dateKey: '2026-12-07', // Monday
    category: 'studying',
    subject: 'Physics',
    mistake: longProse,
    lesson: 'Active problem solving shows gaps immediately.',
    avoidRepeat: 'Solve at least 10 problems right after watching any physics lesson.',
    createdAtMs: 1000,
  })!;
  assert.equal(mondayEntry.mistake.length, longProse.length);
  assert.equal(mondayEntry.subject, 'Physics');

  const tuesdayEntry1 = sanitizeMistakeEntry({
    id: 'm_tue_1',
    dateKey: '2026-12-08', // Tuesday
    category: 'time-management',
    mistake: 'Break took 45 minutes instead of 10 minutes.',
    lesson: '',
    avoidRepeat: 'Set an alarm for breaks.',
    createdAtMs: 2000,
  })!;

  const tuesdayEntry2 = sanitizeMistakeEntry({
    id: 'm_tue_2',
    dateKey: '2026-12-08', // Tuesday
    category: 'focus',
    mistake: 'Checked phone notifications mid-block.',
    lesson: 'Switching context ruins momentum.',
    avoidRepeat: 'Leave phone outside the desk.',
    createdAtMs: 3000,
  })!;

  const cleanList = sanitizeMistakesList([mondayEntry, tuesdayEntry1, tuesdayEntry2]);
  const grouped = groupMistakesByDay(cleanList);

  assert.equal(grouped.length, 2);
  // Newest day first (Tuesday Dec 8)
  assert.equal(grouped[0].dateKey, '2026-12-08');
  assert.equal(grouped[0].weekdayName, 'Tuesday');
  assert.equal(grouped[0].entries.length, 2);
  assert.equal(grouped[0].entries[0].id, 'm_tue_2');
  assert.equal(grouped[0].categoryCounts['time-management'], 1);
  assert.equal(grouped[0].categoryCounts['focus'], 1);

  // Older day next (Monday Dec 7)
  assert.equal(grouped[1].dateKey, '2026-12-07');
  assert.equal(grouped[1].weekdayName, 'Monday');
  assert.equal(grouped[1].entries[0].mistake, longProse);
});

test('Other Stuff items preserve calendar priority/description when pushed and never affect Ruvo scores or calendar', () => {
  const day = createInitialDailyState(new Date('2026-12-08T12:00:00'));
  const scoreBefore = computeDaySummary(day).overallScore;

  // Manual personal item ("Doing the laundry")
  const manualErrand = sanitizeOtherStuffItem(
    {
      id: 'oth_laundry',
      title: 'Doing the laundry',
      description: 'Separate whites and hang before evening',
      priority: 'none',
      dateKey: day.dateKey,
    },
    'oth_laundry',
    day.dateKey
  )!;
  assert.equal(manualErrand.title, 'Doing the laundry');
  assert.equal(manualErrand.fromCalendar, undefined);

  // Event from Calendar pushed to Other Stuff preserves priority, title, description, subject & time
  const calEvent = sanitizeScheduleEvent({
    id: 'evt_exam_1',
    title: 'Physics Exam Chapter 2',
    subject: 'Physics',
    recurrence: 'once',
    dateKey: '2026-12-10',
    startTime: '20:00',
    endTime: '21:30',
    priority: 'high',
    note: 'Bring scientific calculator and formula sheet',
  })!;

  const pushedItem = buildOtherStuffFromScheduleEvent(calEvent, day.dateKey, 5000);
  assert.equal(pushedItem.title, 'Physics Exam Chapter 2');
  assert.equal(pushedItem.priority, 'high');
  assert.equal(pushedItem.description, 'Bring scientific calculator and formula sheet');
  assert.equal(pushedItem.subject, 'Physics');
  assert.equal(pushedItem.dateKey, '2026-12-10');
  assert.equal(pushedItem.startTime, '20:00');
  assert.equal(pushedItem.endTime, '21:30');
  assert.equal(pushedItem.fromCalendar, true);
  assert.equal(pushedItem.sourceCalendarEventId, 'evt_exam_1');

  const sorted = sanitizeOtherStuffList([manualErrand, pushedItem], day.dateKey);
  assert.equal(sorted[0].id, pushedItem.id); // high priority appears above unmarked 'none'

  // Untracked guarantee: Ruvo DailyState & Overall Score remain completely untouched
  assert.equal(computeDaySummary(day).overallScore, scoreBefore);
});

test('Read-only Codex snapshot builds full sanitized views and slices cleanly per scope', () => {
  const day = createInitialDailyState(new Date('2026-12-08T12:00:00'));
  day.studyTasks = [{ id: 't1', title: 'Organic Revision', completed: true, subject: 'Chemistry' }];
  const mistake = sanitizeMistakeEntry({
    id: 'm1',
    dateKey: day.dateKey,
    category: 'studying',
    mistake: 'Forgot balancing step',
    lesson: 'Count oxygens last',
    avoidRepeat: 'Double-check coefficients',
  })!;
  const other = sanitizeOtherStuffItem({
    id: 'o1',
    title: 'Doing the laundry',
    priority: 'low',
    dateKey: day.dateKey,
  })!;

  const snapshot = buildRuvoCodexSnapshot({
    dailyState: day,
    records: [],
    templates: [],
    scheduleEvents: [],
    mistakes: [mistake],
    otherStuff: [other],
    exportedAtIso: '2026-12-08T12:00:00.000Z',
  });

  assert.equal(snapshot.readOnly, true);
  assert.equal(snapshot.mistakes.byDay[0].weekdayName, 'Tuesday');
  assert.equal(snapshot.otherStuff.items[0].title, 'Doing the laundry');

  const mistakesSlice = sliceRuvoCodexSnapshot(snapshot, 'mistakes');
  assert.equal(mistakesSlice.readOnly, true);
  assert.equal(mistakesSlice.scope, 'mistakes');
  assert.ok('mistakes' in mistakesSlice);
  assert.equal('study' in mistakesSlice, false);

  const otherSlice = sliceRuvoCodexSnapshot(snapshot, 'other_stuff');
  assert.equal(otherSlice.readOnly, true);
  assert.equal(otherSlice.scope, 'other_stuff');
  assert.ok('otherStuff' in otherSlice);
});

test('Every MistakeCategoryDefinition provides quick-tap mistakes, lessons, and avoid rules', () => {
  assert.ok(MISTAKE_CATEGORIES.length >= 8);
  for (const cat of MISTAKE_CATEGORIES) {
    assert.ok(cat.quickMistakes.length > 0, `${cat.id} missing quickMistakes`);
    assert.ok(cat.quickLessons.length > 0, `${cat.id} missing quickLessons`);
    assert.ok(cat.quickAvoidRules.length > 0, `${cat.id} missing quickAvoidRules`);
  }
});

test('Stopwatch task & subtask resolvers prioritize running/paused timers, Next task, and active steps', () => {
  const t0 = Date.parse('2026-12-08T10:00:00Z');
  const completedTask: StudyTask = {
    id: 'done_1',
    title: 'Organic Warmup',
    completed: true,
    subject: 'Chemistry',
  };
  const pausedTask: StudyTask = pauseStudyTaskFocus(
    startStudyTaskTimer(
      {
        id: 'paused_1',
        title: 'Physics Mechanics',
        completed: false,
        subject: 'Physics',
      },
      t0
    ),
    t0 + 60_000
  );
  const runningTask: StudyTask = startStudyTaskTimer(
    {
      id: 'run_1',
      title: 'Calculus Integration',
      completed: false,
      subject: 'Mathematics',
      subtasks: [
        { id: 's1', title: 'Watch lesson', completed: true },
        { id: 's2', title: 'Cancelled bonus', completed: false, cancelled: true },
        { id: 's3', title: 'Solve sheet', completed: false, plannedMinutes: 25 },
        { id: 's4', title: 'Bonus challenge', completed: false, isBonus: true },
      ],
    },
    t0
  );
  const idleTask: StudyTask = {
    id: 'idle_1',
    title: 'Arabic Grammar',
    completed: false,
    subject: 'Arabic',
  };

  assert.equal(pickStopwatchTask([]), null);
  // Running beats paused and Next
  assert.equal(findActiveTimerTask([completedTask, pausedTask, runningTask])?.id, 'run_1');
  assert.equal(pickStopwatchTask([completedTask, pausedTask, runningTask], null, 'idle_1')?.id, 'run_1');
  // Paused beats Next when nothing is running
  assert.equal(findActiveTimerTask([completedTask, pausedTask, idleTask])?.id, 'paused_1');
  assert.equal(pickStopwatchTask([completedTask, pausedTask, idleTask], null, 'idle_1')?.id, 'paused_1');
  // Next task beats generic first incomplete when no timer is active
  assert.equal(pickStopwatchTask([completedTask, idleTask, { ...runningTask, timerStartedAt: undefined, focusResumedAt: undefined }], null, 'run_1')?.id, 'run_1');
  // Explicit preferred task overrides automatic choice
  assert.equal(pickStopwatchTask([completedTask, runningTask, idleTask], 'idle_1', 'run_1')?.id, 'idle_1');

  // Subtask resolver skips cancelled steps and picks first incomplete regular step (with 1-based active index)
  const subRes = resolveCurrentStopwatchSubtask(runningTask);
  assert.equal(subRes.totalActive, 3);
  assert.equal(subRes.completedActive, 1);
  assert.equal(subRes.subtask?.id, 's3');
  assert.equal(subRes.stepNumber, 2);

  // Preferred subtask overrides default choice when valid and not cancelled
  const pinnedBonus = resolveCurrentStopwatchSubtask(runningTask, 's4');
  assert.equal(pinnedBonus.subtask?.id, 's4');
  assert.equal(pinnedBonus.stepNumber, 3);

  // Cancelled preferred ID falls back cleanly to first incomplete regular step
  const cancelledPreferred = resolveCurrentStopwatchSubtask(runningTask, 's2');
  assert.equal(cancelledPreferred.subtask?.id, 's3');
});

test('resetStudyTaskTimer resets both focused and elapsed clocks without completing the task', () => {
  const t0 = Date.parse('2026-12-08T14:00:00Z');
  let task: StudyTask = startStudyTaskTimer(
    {
      id: 'rst_1',
      title: 'Electrochemistry Cells',
      completed: false,
      subject: 'Chemistry',
      plannedMinutes: 30,
    },
    t0
  );
  task = pauseStudyTaskFocus(task, t0 + 90_000);
  const pausedSnap = computeStudyTaskTimings(task, t0 + 150_000);
  assert.equal(pausedSnap.status, 'paused');
  assert.equal(pausedSnap.focusedSec, 90);
  assert.equal(pausedSnap.elapsedSec, 150);

  const reset = resetStudyTaskTimer(task);
  const resetSnap = computeStudyTaskTimings(reset, t0 + 200_000);
  assert.equal(reset.completed, false);
  assert.equal(reset.plannedMinutes, 30);
  assert.equal(resetSnap.status, 'idle');
  assert.equal(resetSnap.focusedSec, 0);
  assert.equal(resetSnap.elapsedSec, 0);
  assert.equal(reset.focusSplits, undefined);
});

test('completeSubtaskWithFocusSplit finishes selected subtask, logs split, and auto-finishes final task step', () => {
  const t0 = Date.parse('2026-12-08T15:00:00Z');
  let task: StudyTask = startStudyTaskTimer(
    {
      id: 'sub_fin_1',
      title: 'Wave Mechanics',
      completed: false,
      subject: 'Physics',
      subtasks: [
        { id: 'st1', title: 'Read summary', completed: false },
        { id: 'st2', title: 'Solve 10 problems', completed: false },
        { id: 'st3', title: 'Extra challenge', completed: false, isBonus: true },
      ],
    },
    t0
  );

  // User picked subtask st2 first and finished it after 2 minutes (120s)
  const firstStep = completeSubtaskWithFocusSplit(task, 'st2', t0 + 120_000);
  assert.equal(firstStep.completedTask, false);
  assert.equal(firstStep.splitSec, 120);
  assert.equal(firstStep.loggedMinutes, 2);
  assert.equal(firstStep.task.completed, false);
  assert.equal(firstStep.task.subtasks?.find((s) => s.id === 'st2')?.completed, true);
  assert.equal(firstStep.task.subtasks?.find((s) => s.id === 'st2')?.actualMinutes, 2);
  // Next resolver automatically picks remaining regular subtask st1
  assert.equal(resolveCurrentStopwatchSubtask(firstStep.task).subtask?.id, 'st1');

  // Watch continues, then user finishes st1 after another 90s (t0 + 210s) -> completes full task
  const secondStep = completeSubtaskWithFocusSplit(firstStep.task, 'st1', t0 + 210_000);
  assert.equal(secondStep.completedTask, true);
  assert.equal(secondStep.splitSec, 90);
  assert.equal(secondStep.loggedMinutes, 1.5);
  assert.equal(secondStep.task.completed, true);
  const finalSnap = computeStudyTaskTimings(secondStep.task, t0 + 300_000);
  assert.equal(finalSnap.status, 'finished');
  assert.equal(finalSnap.focusedSec, 210);
  assert.equal(finalSnap.elapsedSec, 210);
});

test('finishStudyTaskTimer without subtasks saves actualMinutes, focusedSec, elapsedSec to task and subject', () => {
  const t0 = Date.parse('2026-12-08T16:00:00Z');
  let task: StudyTask = startStudyTaskTimer(
    {
      id: 'no_sub_1',
      title: 'Organic Nomenclature Drills',
      completed: false,
      subject: 'Chemistry',
    },
    t0
  );
  // Pause for break at 3m focused, resume at 5m elapsed, finish at 8m elapsed (6m focused total)
  task = pauseStudyTaskFocus(task, t0 + 180_000);
  task = resumeStudyTaskFocus(task, t0 + 300_000);
  const finished = finishStudyTaskTimer(task, t0 + 480_000);

  assert.equal(finished.completed, true);
  assert.equal(finished.actualMinutes, 6);
  const snap = computeStudyTaskTimings(finished, t0 + 600_000);
  assert.equal(snap.status, 'finished');
  assert.equal(snap.focusedSec, 360);
  assert.equal(snap.elapsedSec, 480);

  const stats = computeSubjectTimeStats([finished], t0 + 600_000);
  assert.equal(stats.Chemistry.focusedSec, 360);
  assert.equal(stats.Chemistry.elapsedSec, 480);
  assert.equal(stats.Chemistry.loggedMinutes, 6);
});

test('resetStudyTaskTimer clearLoggedTime deletes task and subtask actualMinutes, and resetCompletion resets everything', () => {
  const t0 = Date.parse('2026-12-08T17:00:00Z');
  let task: StudyTask = startStudyTaskTimer(
    {
      id: 'rst_all_1',
      title: 'Thermodynamics Sheet',
      completed: false,
      subject: 'Physics',
      plannedMinutes: 45,
      subtasks: [
        { id: 's1', title: 'Read notes', completed: false, plannedMinutes: 15 },
        { id: 's2', title: 'Solve Q1-Q10', completed: false, plannedMinutes: 30 },
        { id: 's3', title: 'Skipped step', completed: false, cancelled: true },
      ],
    },
    t0
  );

  // Complete s1 after 2 minutes, then finish task after 3 more minutes
  task = completeSubtaskWithFocusSplit(task, 's1', t0 + 120_000).task;
  task = finishStudyTaskTimer(task, t0 + 300_000, { activeSubtaskId: 's2' });
  task = {
    ...task,
    subtasks: task.subtasks?.map((s) => (s.id === 's2' ? { ...s, completed: true } : s)),
  };

  assert.equal(task.completed, true);
  assert.equal(task.subtasks?.[0].actualMinutes, 2);
  assert.equal(task.subtasks?.[1].actualMinutes, 3);

  // Clear single subtask time
  const clearedOne = clearSubtaskLoggedTime(task, 's1');
  assert.equal(clearedOne.subtasks?.[0].actualMinutes, undefined);
  assert.equal(clearedOne.subtasks?.[1].actualMinutes, 3);

  // Delete Time (clearLoggedTime: true) deletes clocks, splits, and all actualMinutes while preserving plannedMinutes and completion
  const deletedTime = resetStudyTaskTimer(task, { clearLoggedTime: true });
  assert.equal(deletedTime.completed, true);
  assert.equal(deletedTime.plannedMinutes, 45);
  assert.equal(deletedTime.actualMinutes, undefined);
  assert.equal(deletedTime.focusSplits, undefined);
  assert.equal(deletedTime.subtasks?.[0].actualMinutes, undefined);
  assert.equal(deletedTime.subtasks?.[1].actualMinutes, undefined);
  assert.equal(computeStudyTaskTimings(deletedTime, t0 + 400_000).status, 'idle');

  // Reset Everything (clearLoggedTime + resetCompletion) resets completion too, preserving cancelled
  const resetEverything = resetStudyTaskTimer(task, {
    clearLoggedTime: true,
    resetCompletion: true,
  });
  assert.equal(resetEverything.completed, false);
  assert.equal(resetEverything.actualMinutes, undefined);
  assert.equal(resetEverything.subtasks?.[0].completed, false);
  assert.equal(resetEverything.subtasks?.[1].completed, false);
  assert.equal(resetEverything.subtasks?.[2].cancelled, true);
});

test('stopAndSaveStudyTaskTimer stops clocks and saves time without marking task completed', () => {
  const t0 = Date.parse('2026-12-08T18:00:00Z');
  const task = startStudyTaskTimer(
    {
      id: 'save_stop_1',
      title: 'Calculus Integration',
      completed: false,
      subject: 'Math',
    },
    t0
  );

  const saved = stopAndSaveStudyTaskTimer(task, t0 + 240_000);
  assert.equal(saved.completed, false);
  assert.equal(saved.actualMinutes, 4);
  const snap = computeStudyTaskTimings(saved, t0 + 500_000);
  assert.equal(snap.status, 'finished');
  assert.equal(snap.focusedSec, 240);
  assert.equal(snap.elapsedSec, 240);
});

test('Multi-session stopwatch Save & Stop -> Start Again accumulates actualMinutes and prevents double-counting', () => {
  const t0 = Date.parse('2026-12-08T19:00:00Z');
  let task: StudyTask = {
    id: 'multi_sess_1',
    title: 'Organic Revision',
    completed: false,
    subject: 'Chemistry',
  };

  // Session 1: 4 minutes focused -> Save & Stop
  task = startStudyTaskTimer(task, t0);
  task = stopAndSaveStudyTaskTimer(task, t0 + 240_000);
  assert.equal(task.completed, false);
  assert.equal(task.actualMinutes, 4);

  // Calling finishStudyTaskTimer again while already finished must not double-add 4m
  const finishedWithoutRestart = finishStudyTaskTimer(task, t0 + 300_000);
  assert.equal(finishedWithoutRestart.completed, true);
  assert.equal(finishedWithoutRestart.actualMinutes, 4);

  // Start Again -> Session 2: 2.5 minutes focused -> Save & Stop => 6.5m total
  task = startStudyTaskTimer(task, t0 + 600_000);
  task = stopAndSaveStudyTaskTimer(task, t0 + 750_000);
  assert.equal(task.actualMinutes, 6.5);
});

test('Repeating focus splits and trailing finish onto the same subtask accumulate minutes cleanly', () => {
  const t0 = Date.parse('2026-12-08T20:00:00Z');
  let task: StudyTask = startStudyTaskTimer(
    {
      id: 'sub_accum_1',
      title: 'Thermodynamics Drill',
      completed: false,
      subject: 'Physics',
      subtasks: [
        { id: 's1', title: 'Part A', completed: false },
        { id: 's2', title: 'Part B', completed: false },
      ],
    },
    t0
  );

  // Split 1: 2m logged explicitly to Part A
  task = recordStudyTaskFocusSplit(task, t0 + 120_000, { subtaskId: 's1' }).task;
  assert.equal(task.subtasks?.[0].actualMinutes, 2);

  // Split 2: another 1.5m logged explicitly to Part A => accumulates to 3.5m
  task = recordStudyTaskFocusSplit(task, t0 + 210_000, { subtaskId: 's1' }).task;
  assert.equal(task.subtasks?.[0].actualMinutes, 3.5);

  // Trailing finish targeting Part A (+1m) => accumulates to 4.5m
  task = finishStudyTaskTimer(task, t0 + 270_000, { activeSubtaskId: 's1' });
  assert.equal(task.subtasks?.[0].actualMinutes, 4.5);
});

test('Watch-only reset clears Elapsed & Focused clocks across multi-day carry-over while keeping logged minutes and completed subtasks', () => {
  const day1Start = Date.parse('2026-12-08T10:00:00Z');
  let task: StudyTask = startStudyTaskTimer(
    {
      id: 'multi_day_watch_1',
      title: 'Organic Chemistry Full Chapter',
      completed: false,
      subject: 'Chemistry',
      subtasks: [
        { id: 's1', title: 'Watch Part 1', completed: false, plannedMinutes: 20 },
        { id: 's2', title: 'Watch Part 2', completed: false, plannedMinutes: 20 },
        { id: 's3', title: 'Solve Exercises', completed: false, plannedMinutes: 30 },
        { id: 's4', title: 'Review Notes', completed: false, plannedMinutes: 15 },
      ],
    },
    day1Start
  );

  // Day 1: complete s1 (10m) and s2 (15m), then Save & Stop (unfinished task)
  task = completeSubtaskWithFocusSplit(task, 's1', day1Start + 600_000).task;
  task = completeSubtaskWithFocusSplit(task, 's2', day1Start + 1_500_000).task;
  task = stopAndSaveStudyTaskTimer(task, day1Start + 1_500_000);
  assert.equal(task.completed, false);
  assert.equal(task.subtasks?.[0].completed, true);
  assert.equal(task.subtasks?.[0].actualMinutes, 10);
  assert.equal(task.subtasks?.[1].completed, true);
  assert.equal(task.subtasks?.[1].actualMinutes, 15);
  assert.equal(resolveTaskDuration(task).actualMinutes, 25);

  // Carry over unfinished task to Day 2
  const day1State = createInitialDailyState(new Date('2026-12-08T22:00:00Z'));
  day1State.studyTasks = [task];
  const { nextDayState } = archiveAndResetDay(day1State, {
    carryOverUnfinishedStudy: true,
    now: new Date('2026-12-09T09:00:00Z'),
  });
  const day2Carried = nextDayState.studyTasks[0];
  assert.ok(day2Carried);

  // Reset Watch ONLY (clearLoggedTime: false, resetCompletion: false)
  const watchReset = resetStudyTaskTimer(day2Carried, {
    clearLoggedTime: false,
    resetCompletion: false,
  });

  // Watch clocks & active splits are reset to 00:00 (idle)
  const resetSnap = computeStudyTaskTimings(watchReset, Date.parse('2026-12-09T09:05:00Z'));
  assert.equal(resetSnap.status, 'idle');
  assert.equal(resetSnap.focusedSec, 0);
  assert.equal(resetSnap.elapsedSec, 0);
  assert.equal(watchReset.focusSplits, undefined);
  assert.equal(watchReset.focusCheckpointSec, undefined);

  // Logged minutes and completed subtasks from Day 1 stay intact!
  assert.equal(watchReset.completed, false);
  assert.equal(watchReset.subtasks?.[0].completed, true);
  assert.equal(watchReset.subtasks?.[0].actualMinutes, 10);
  assert.equal(watchReset.subtasks?.[1].completed, true);
  assert.equal(watchReset.subtasks?.[1].actualMinutes, 15);
  assert.equal(watchReset.subtasks?.[2].completed, false);
  assert.equal(resolveTaskDuration(watchReset).actualMinutes, 25);

  // Day 2: Start focus fresh from 00:00, finish remaining subtasks s3 (12m) & s4 (8m)
  const day2Start = Date.parse('2026-12-09T10:00:00Z');
  let day2Task = startStudyTaskTimer(watchReset, day2Start);
  assert.equal(computeStudyTaskTimings(day2Task, day2Start).focusedSec, 0);
  assert.equal(computeStudyTaskTimings(day2Task, day2Start).elapsedSec, 0);

  const s3Id = day2Task.subtasks![2].id;
  const s4Id = day2Task.subtasks![3].id;
  day2Task = completeSubtaskWithFocusSplit(day2Task, s3Id, day2Start + 720_000).task;
  day2Task = completeSubtaskWithFocusSplit(day2Task, s4Id, day2Start + 1_200_000).task;

  assert.equal(day2Task.completed, true);
  assert.equal(day2Task.subtasks?.[2].actualMinutes, 12);
  assert.equal(day2Task.subtasks?.[3].actualMinutes, 8);
  // Combined Day 1 (25m) + Day 2 (20m) = 45m total logged minutes!
  assert.equal(resolveTaskDuration(day2Task).actualMinutes, 45);
});

test('Stopwatch history log sanitization preserves splits, clamps elapsed >= focused, deduplicates, and groups chronologically by day', () => {
  // Missing taskTitle -> rejected
  assert.equal(sanitizeStopwatchLogEntry({ taskTitle: '   ' }), null);
  assert.equal(sanitizeStopwatchLogEntry(null), null);

  // Enforces elapsedSec >= focusedSec, valid action fallback, and preserves ordered splits
  const sanitized = sanitizeStopwatchLogEntry(
    {
      id: 'swlog bad!id',
      dateKey: 'invalid-date',
      recordedAtMs: 1_765_450_000_000,
      action: 'unknown' as never,
      taskId: 'task_math_5',
      taskTitle: 'Watch lesson 5',
      subject: 'Mathematics',
      subtaskTitle: 'study elmoaser',
      focusedSec: 2151,
      elapsedSec: 1200, // less than focused -> clamped up to focusedSec
      splitSec: 600,
      loggedMinutes: 114,
      splits: [900, 1251, -10],
    },
    'fallback_swlog',
    '2026-12-11'
  );

  assert.ok(sanitized);
  assert.equal(sanitized.id, 'swlogbadid');
  assert.equal(sanitized.dateKey, '2026-12-11');
  assert.equal(sanitized.action, 'save-stop');
  assert.equal(sanitized.focusedSec, 2151);
  assert.equal(sanitized.elapsedSec, 2151);
  assert.equal(sanitized.splitSec, 600);
  assert.equal(sanitized.loggedMinutes, 114);
  assert.deepEqual(sanitized.splits, [900, 1251, 0]);

  // List sanitization deduplicates IDs, enforces newest-day & newest-time ordering, and groups cleanly
  const list = sanitizeStopwatchLogsList(
    [
      {
        id: 'log_old_day',
        dateKey: '2026-12-10',
        recordedAtMs: 1_765_360_000_000,
        action: 'finish-task',
        taskId: 't1',
        taskTitle: 'Organic Lecture 2',
        subject: 'Chemistry',
        focusedSec: 1800,
        elapsedSec: 2400,
        loggedMinutes: 30,
        splits: [900, 900],
      },
      {
        id: 'log_dup',
        dateKey: '2026-12-11',
        recordedAtMs: 1_765_450_000_000,
        action: 'split',
        taskId: 't2',
        taskTitle: 'Watch lesson 5',
        subject: 'Mathematics',
        subtaskTitle: 'watch explanation lesson',
        focusedSec: 900,
        elapsedSec: 1200,
        splitSec: 900,
        loggedMinutes: 15,
        splits: [900],
      },
      {
        id: 'log_dup',
        dateKey: '2026-12-11',
        recordedAtMs: 1_765_455_000_000,
        action: 'save-stop',
        taskId: 't2',
        taskTitle: 'Duplicate ID should drop',
        subject: 'Mathematics',
        focusedSec: 100,
        elapsedSec: 100,
      },
      {
        id: 'log_newer',
        dateKey: '2026-12-11',
        recordedAtMs: 1_765_460_000_000,
        action: 'save-stop',
        taskId: 't2',
        taskTitle: 'Watch lesson 5',
        subject: 'Mathematics',
        subtaskTitle: 'study elmoaser',
        focusedSec: 2151,
        elapsedSec: 7553,
        loggedMinutes: 114,
        splits: [900, 1251],
      },
    ],
    '2026-12-11'
  );

  assert.equal(list.length, 3);
  assert.deepEqual(
    list.map((entry) => entry.id),
    ['log_newer', 'log_dup', 'log_old_day']
  );

  const grouped = groupStopwatchLogsByDay(list);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].dateKey, '2026-12-11');
  assert.equal(grouped[0].sessionsCount, 1);
  assert.equal(grouped[0].splitsCount, 1);
  assert.deepEqual(
    grouped[0].entries.map((e) => e.id),
    ['log_newer', 'log_dup']
  );
  assert.equal(grouped[1].dateKey, '2026-12-10');
  assert.equal(grouped[1].sessionsCount, 1);
  assert.equal(grouped[1].splitsCount, 0);
});

test('Shared elapsed time stays identical across all subjects while per-subject focused time and global focus % sum saved, paused, and active work without double-counting or prior-day inflation', () => {
  const t0 = Date.parse('2026-12-11T09:00:00Z');

  // Subject 1 (Mathematics): 20m Save & Stop in current watch session (20m actualMinutes, watch preserved)
  let mathTask: StudyTask = startStudyTaskTimer(
    {
      id: 't_math',
      title: 'Calculus Lesson 5',
      completed: false,
      subject: 'Mathematics',
    },
    t0
  );
  mathTask = stopAndSaveStudyTaskTimer(mathTask, t0 + 20 * 60_000);
  assert.equal(mathTask.actualMinutes, 20);
  assert.equal(mathTask.completed, false);
  assert.ok(mathTask.timerFinishedAt !== undefined);

  // Subject 2 (Chemistry): Started at t0 + 20m, focused 20m, then paused without saving
  let chemTask: StudyTask = startStudyTaskTimer(
    {
      id: 't_chem',
      title: 'Organic Synthesis',
      completed: false,
      subject: 'Chemistry',
    },
    t0 + 20 * 60_000
  );
  chemTask = pauseStudyTaskFocus(chemTask, t0 + 40 * 60_000);

  // Subject 3 (Physics): Started at t0 + 50m (after 10m break), currently active for 10m -> now = t0 + 60m
  let physTask: StudyTask = startStudyTaskTimer(
    {
      id: 't_phys',
      title: 'Electromagnetism',
      completed: false,
      subject: 'Physics',
    },
    t0 + 50 * 60_000
  );

  // Subject 4 (Arabic): Untouched ready task -> shares same 60m elapsed!
  const arabicTask: StudyTask = {
    id: 't_arabic',
    title: 'Grammar Sheet',
    completed: false,
    subject: 'Arabic',
  };

  const now = t0 + 60 * 60_000;
  const tasks = [mathTask, chemTask, physTask, arabicTask];
  const shared = computeSharedStudySessionStats(tasks, now);

  // Shared elapsed = 60m (3600s) from earliest watch start t0 to now (t0 + 60m)
  assert.equal(shared.elapsedStatus, 'running');
  assert.equal(shared.sharedElapsedSec, 3600);
  // Total focused = 20m saved (1200s) + 20m paused (1200s) + 10m active (600s) = 50m (3000s)
  assert.equal(shared.totalFocusedSec, 3000);
  // Global Focus % = round(3000 / 3600 * 100) = 83%
  assert.equal(shared.focusRatioPct, 83);

  const bySubject = computeSubjectTimeStats(tasks, now);
  // Every subject has its own focused time, and ALL subjects share the exact same elapsedSec = 3600
  assert.equal(bySubject.Mathematics.focusedSec, 1200);
  assert.equal(bySubject.Mathematics.elapsedSec, 3600);
  assert.equal(bySubject.Chemistry.focusedSec, 1200);
  assert.equal(bySubject.Chemistry.elapsedSec, 3600);
  assert.equal(bySubject.Physics.focusedSec, 600);
  assert.equal(bySubject.Physics.elapsedSec, 3600);
  assert.equal(bySubject.Arabic.focusedSec, 0);
  assert.equal(bySubject.Arabic.elapsedSec, 3600);

  // Verify no double-counting when a running task already flushed a subtask split AND continues running
  let splitTask: StudyTask = startStudyTaskTimer(
    {
      id: 't_bio_split',
      title: 'Biology Chapter',
      completed: false,
      subject: 'Biology',
      subtasks: [
        { id: 'b1', title: 'Part 1', completed: false },
        { id: 'b2', title: 'Part 2', completed: false },
      ],
    },
    t0
  );
  splitTask = completeSubtaskWithFocusSplit(splitTask, 'b1', t0 + 5 * 60_000).task;
  assert.equal(computeTaskTotalFocusedSec(splitTask, t0 + 8 * 60_000), 480);

  // Verify Save & Stop (4m) -> Continue Focus (+2m) -> Save & Stop yields 6m continuous focus without double-counting
  let multiSessionTask: StudyTask = startStudyTaskTimer(
    {
      id: 't_multi',
      title: 'English Essay',
      completed: false,
      subject: 'English',
    },
    t0
  );
  multiSessionTask = stopAndSaveStudyTaskTimer(multiSessionTask, t0 + 4 * 60_000);
  assert.equal(multiSessionTask.actualMinutes, 4);
  assert.equal(multiSessionTask.timerStartedAt, t0);
  multiSessionTask = continueStudyTaskFocus(multiSessionTask, t0 + 10 * 60_000);
  assert.equal(multiSessionTask.timerStartedAt, t0);
  assert.equal(multiSessionTask.timerFinishedAt, undefined);
  assert.equal(computeTaskTotalFocusedSec(multiSessionTask, t0 + 12 * 60_000), 360);
  multiSessionTask = stopAndSaveStudyTaskTimer(multiSessionTask, t0 + 12 * 60_000);
  assert.equal(multiSessionTask.actualMinutes, 6);

  // When all started tasks finish, shared elapsed freezes cleanly at latest finished timestamp
  physTask = finishStudyTaskTimer(physTask, now);
  chemTask = finishStudyTaskTimer(chemTask, now);
  const finishedShared = computeSharedStudySessionStats([mathTask, chemTask, physTask], now + 30 * 60_000);
  assert.equal(finishedShared.elapsedStatus, 'finished');
  assert.equal(finishedShared.sharedElapsedSec, 3600);

  // Reset Watch across ALL tasks clears BOTH shared Elapsed and ALL Focused clocks to 00:00 while preserving logged minutes & completion
  const afterResetWatch = resetAllWatchTimers([mathTask, multiSessionTask, physTask]);
  const resetShared = computeSharedStudySessionStats(afterResetWatch, now + 45 * 60_000);
  assert.equal(resetShared.elapsedStatus, 'idle');
  assert.equal(resetShared.sharedElapsedSec, 0);
  assert.equal(resetShared.totalFocusedSec, 0);
  assert.equal(resetShared.focusRatioPct, null);
  assert.equal(afterResetWatch[0].actualMinutes, 20);
  assert.equal(afterResetWatch[1].actualMinutes, 6);
  assert.equal(afterResetWatch[2].completed, true);
  assert.equal(afterResetWatch[2].actualMinutes, 10);
});

test('Multi-day prior logged minutes do not inflate session focus ratio above live watch time, and splits ignore 0s and stay balanced without subtasks', () => {
  const t0 = Date.parse('2026-12-11T10:00:00Z');

  // Day 1 completed 114m on step 1; Day 2 started watch at t0 and focused 35:51 (2151s) across 2:05:53 (7553s) elapsed
  let lesson5: StudyTask = {
    id: 't_lesson5',
    title: 'watch lesson 5',
    completed: false,
    subject: 'Mathematics',
    subtasks: [
      { id: 's1', title: 'watch explanation lesson', completed: true, actualMinutes: 114 },
      { id: 's2', title: 'study elmoaser', completed: false, plannedMinutes: 35 },
    ],
  };
  lesson5 = startStudyTaskTimer(lesson5, t0);
  lesson5 = pauseStudyTaskFocus(lesson5, t0 + 2151 * 1000);

  const now = t0 + 7553 * 1000;
  const shared = computeSharedStudySessionStats([lesson5], now);
  assert.equal(shared.sharedElapsedSec, 7553);
  assert.equal(shared.totalFocusedSec, 2151);
  assert.equal(shared.focusRatioPct, 28);

  const bySubject = computeSubjectTimeStats([lesson5], now);
  assert.equal(bySubject.Mathematics.focusedSec, 2151);
  assert.equal(bySubject.Mathematics.loggedMinutes, 114);
  assert.equal(bySubject.Mathematics.elapsedSec, 7553);

  // Zero-second split should be a no-op and not push 0 into focusSplits
  let plainTask: StudyTask = startStudyTaskTimer(
    {
      id: 't_plain',
      title: 'Solve Past Paper',
      completed: false,
      subject: 'Physics',
    },
    t0
  );
  const zeroSplit = recordStudyTaskFocusSplit(plainTask, t0);
  assert.equal(zeroSplit.splitSec, 0);
  assert.equal(zeroSplit.task.focusSplits, undefined);

  // Subtask-less 3m split + 2m finish = 5m total without double-counting
  const midSplit = recordStudyTaskFocusSplit(plainTask, t0 + 3 * 60_000);
  assert.equal(midSplit.splitSec, 180);
  assert.equal(midSplit.task.actualMinutes, 3);
  assert.deepEqual(midSplit.task.focusSplits, [180]);
  plainTask = finishStudyTaskTimer(midSplit.task, t0 + 5 * 60_000);
  assert.equal(plainTask.actualMinutes, 5);
});

test('Start New Day resets carried-over watches, Reset Watch auto-flushes active time, and logs recover graph totals', () => {
  const t0 = Date.parse('2026-12-14T10:00:00Z');
  const activeTask = startStudyTaskTimer(
    {
      id: 't_chem',
      title: 'Organic L1',
      completed: false,
      subject: 'Chemistry',
    },
    t0
  );

  // 1) Reset Watch on a running task auto-commits its unsaved focus minutes before zeroing the dial
  const afterReset = resetAllWatchTimers([activeTask], t0 + 15 * 60_000);
  assert.equal(afterReset[0].actualMinutes, 15);
  assert.equal(afterReset[0].timerStartedAt, undefined);
  assert.equal(afterReset[0].focusAccumulatedSec, undefined);
  assert.equal(computeSharedStudySessionStats(afterReset, t0 + 20 * 60_000).totalFocusedSec, 0);

  // 2) archiveAndResetDay archives full watch history while carried-over tasks start fresh at 00:00
  const stoppedTask = stopAndSaveStudyTaskTimer(activeTask, t0 + 25 * 60_000);
  const state = createInitialDailyState(new Date('2026-12-14T12:00:00Z'));
  state.studyTasks = [stoppedTask];
  const { archivedRecord, nextDayState } = archiveAndResetDay(state, {
    carryOverUnfinishedStudy: true,
    nextDayMode: 'manual',
    now: new Date('2026-12-14T22:00:00Z'),
  });
  assert.equal(archivedRecord.studyTasks[0].timerStartedAt, t0);
  assert.equal(archivedRecord.studyTasks[0].focusAccumulatedSec, 1500);
  assert.equal(nextDayState.studyTasks.length, 1);
  assert.equal(nextDayState.studyTasks[0].timerStartedAt, undefined);
  assert.equal(nextDayState.studyTasks[0].focusAccumulatedSec, undefined);
  assert.equal(nextDayState.studyTasks[0].focusResumedAt, undefined);
  assert.equal(nextDayState.studyTasks[0].timerFinishedAt, undefined);
  assert.equal(nextDayState.studyTasks[0].actualMinutes, 25);

  // 3) computeDayFocusFromLogs recovers saved focus & elapsed totals without double-counting repeated saves for the same task
  const logStats = computeDayFocusFromLogs(
    [
      {
        id: 'log_1',
        dateKey: '2026-12-14',
        recordedAtMs: t0 + 10 * 60_000,
        action: 'save-stop',
        taskId: 't_chem',
        taskTitle: 'Organic L1',
        subject: 'Chemistry',
        focusedSec: 600,
        elapsedSec: 900,
      },
      {
        id: 'log_2',
        dateKey: '2026-12-14',
        recordedAtMs: t0 + 30 * 60_000,
        action: 'save-stop',
        taskId: 't_chem',
        taskTitle: 'Organic L1',
        subject: 'Chemistry',
        focusedSec: 1500,
        elapsedSec: 1800,
      },
      {
        id: 'log_3',
        dateKey: '2026-12-14',
        recordedAtMs: t0 + 40 * 60_000,
        action: 'finish-task',
        taskId: 't_math',
        taskTitle: 'Calculus Ch1',
        subject: 'Mathematics',
        focusedSec: 900,
        elapsedSec: 2400,
      },
      {
        id: 'log_other_day',
        dateKey: '2026-12-13',
        recordedAtMs: t0 - 86_400_000,
        action: 'finish-task',
        taskId: 't_old',
        taskTitle: 'Old Task',
        subject: 'Physics',
        focusedSec: 3600,
        elapsedSec: 3600,
      },
    ],
    '2026-12-14'
  );
  assert.equal(logStats.focusedSec, 2400); // max(600, 1500) + 900
  assert.equal(logStats.elapsedSec, 2400); // max(900, 1800, 2400)

  // 4) Reset between two sessions on the same task sums BOTH focused waves while keeping elapsed as max
  const resetWaveStats = computeDayFocusFromLogs(
    [
      // Passed intentionally out of order to verify chronological sorting
      {
        id: 'w2_shorter',
        dateKey: '2026-12-14',
        recordedAtMs: t0 + 180 * 60_000,
        action: 'save-stop',
        taskId: 't_chem',
        taskTitle: 'Organic L1',
        subject: 'Chemistry',
        focusedSec: 1800,
        elapsedSec: 2100,
      },
      {
        id: 'w1_peak',
        dateKey: '2026-12-14',
        recordedAtMs: t0 + 60 * 60_000,
        action: 'save-stop',
        taskId: 't_chem',
        taskTitle: 'Organic L1',
        subject: 'Chemistry',
        focusedSec: 3600,
        elapsedSec: 4200,
      },
      {
        id: 'w1_mid',
        dateKey: '2026-12-14',
        recordedAtMs: t0 + 30 * 60_000,
        action: 'save-stop',
        taskId: 't_chem',
        taskTitle: 'Organic L1',
        subject: 'Chemistry',
        focusedSec: 1200,
        elapsedSec: 1500,
      },
      // Task where Session 2 has higher focusedSec (2400 > 1800) but LOWER elapsedSec (2500 < 3600)
      {
        id: 'm1',
        dateKey: '2026-12-14',
        recordedAtMs: t0 + 90 * 60_000,
        action: 'save-stop',
        taskId: 't_math',
        taskTitle: 'Calculus',
        subject: 'Mathematics',
        focusedSec: 1800,
        elapsedSec: 3600,
      },
      {
        id: 'm2',
        dateKey: '2026-12-14',
        recordedAtMs: t0 + 240 * 60_000,
        action: 'save-stop',
        taskId: 't_math',
        taskTitle: 'Calculus',
        subject: 'Mathematics',
        focusedSec: 2400,
        elapsedSec: 2500,
      },
    ],
    '2026-12-14'
  );
  // Chemistry: 3600 (wave 1 peak) + 1800 (wave 2) = 5400
  // Math:      1800 (wave 1)      + 2400 (wave 2) = 4200
  // Total focused = 9600s; elapsed = max(4200, 2100, 3600, 2500, 9600) = 9600s (never summed)
  assert.equal(resetWaveStats.focusedSec, 9600);
  assert.equal(resetWaveStats.elapsedSec, 9600);
});

test('adjustTaskFocusForManualMinutesDelta adds forgotten minutes to live/finished watch without double-counting', () => {
  const t0 = Date.parse('2026-12-14T10:20:00Z');
  const now1030 = t0 + 10 * 60_000;

  // 1) Idle task (no watch started) is untouched
  const idleTask = { id: 't_idle', title: 'Old task', completed: false, subject: 'Chemistry' };
  assert.equal(adjustTaskFocusForManualMinutesDelta(idleTask, 20, now1030).timerStartedAt, undefined);

  // 2) Active watch: forgot to start for 20m, started at 10:20, now 10:30 (10m live), user logs +20m
  const running = startStudyTaskTimer({ id: 't_live', title: 'Organic L2', completed: false, subject: 'Chemistry' }, t0);
  const adjusted = adjustTaskFocusForManualMinutesDelta({ ...running, actualMinutes: 20 }, 20, now1030);
  const liveSnap = computeStudyTaskTimings(adjusted, now1030);
  assert.equal(liveSnap.focusedSec, 1800); // 20m manual + 10m live = 30m
  assert.equal(liveSnap.elapsedSec, 1800); // startedAt shifted 20m earlier so elapsed >= focused
  assert.equal(adjusted.focusCheckpointSec, 1200);

  // Pressing Save & Stop immediately at 10:30 must NOT double-count the +20m manual addition
  const stopped = stopAndSaveStudyTaskTimer(adjusted, now1030);
  assert.equal(stopped.actualMinutes, 30);
  assert.equal(computeStudyTaskTimings(stopped, now1030).focusedSec, 1800);

  // 3) Typo revert (-20m) cleanly brings focused time & startedAt back to 10m
  const reverted = adjustTaskFocusForManualMinutesDelta({ ...adjusted, actualMinutes: 0 }, -20, now1030);
  const revertedSnap = computeStudyTaskTimings(reverted, now1030);
  assert.equal(revertedSnap.focusedSec, 600);
  assert.equal(revertedSnap.elapsedSec, 600);

  // 4) Already-finished watch edited +20m updates focusedSec and keeps elapsed >= focused
  const finished = stopAndSaveStudyTaskTimer(running, t0 + 40 * 60_000);
  assert.equal(computeStudyTaskTimings(finished, t0 + 40 * 60_000).focusedSec, 2400);
  const finishedEdited = adjustTaskFocusForManualMinutesDelta(finished, 20, t0 + 40 * 60_000);
  const finSnap = computeStudyTaskTimings(finishedEdited, t0 + 40 * 60_000);
  assert.equal(finSnap.focusedSec, 3600);
  assert.ok(finSnap.elapsedSec >= finSnap.focusedSec);
});

test('Backlog Pace Calculator, Friday-Thursday week bounds, Calendar lesson forecasting, duplicate-safe generation, and custom job types', () => {
  // 1) Friday-Thursday week bounds for Tue 2026-12-15 -> Fri 2026-12-11 .. Thu 2026-12-17
  const tueBounds = getFridayToThursdayWeekBounds('2026-12-15');
  assert.equal(tueBounds.startDateKey, '2026-12-11');
  assert.equal(tueBounds.endDateKey, '2026-12-17');

  // Friday starts its own week
  const friBounds = getFridayToThursdayWeekBounds('2026-12-18');
  assert.equal(friBounds.startDateKey, '2026-12-18');
  assert.equal(friBounds.endDateKey, '2026-12-24');

  // 2) Recurring Chemistry lesson on Fridays (dayOfWeek = 5) generates 2 separate jobs (1 regular + 1 bonus)
  const chemLesson = sanitizeScheduleEvent({
    id: 'evt_chem_fri',
    title: 'Chemistry Weekly Lesson',
    subject: 'Chemistry',
    recurrence: 'weekly',
    dayOfWeek: 5, // Friday
    startTime: '18:00',
    priority: 'high',
    backlogRules: [
      {
        id: 'r_watch',
        title: 'Watch & summarize lesson',
        workKind: 'new-lesson',
        estimatedMinutes: 60,
        steps: [{ id: 'st1', title: 'Watch lecture' }],
      },
      {
        id: 'r_extra',
        title: 'Hard bonus sheet',
        workKind: 'custom',
        customWorkKind: 'Challenge',
        isBonus: true,
        estimatedMinutes: 30,
      },
    ],
  });
  assert.ok(chemLesson);
  assert.equal(chemLesson.backlogRules?.length, 2);

  // 3) Forecasting skips cancelled single-week occurrence
  const cancelledFri = {
    ...chemLesson,
    overrides: { '2026-12-18': { cancelled: true } },
  };
  const forecastsWithCancel = forecastScheduledBacklogJobs(
    [cancelledFri],
    [],
    '2026-12-15',
    '2026-12-25'
  );
  // Only Dec 25 remains (Dec 18 was cancelled)
  assert.equal(forecastsWithCancel.length, 2);
  assert.ok(forecastsWithCancel.every((f) => f.dateKey === '2026-12-25'));

  // 4) materializeDueScheduledBacklogJobs does NOT generate future dates prematurely
  const premature = materializeDueScheduledBacklogJobs([chemLesson], [], '2026-12-15');
  assert.equal(premature.length, 0);

  // On arrival Friday Dec 18, generates both jobs with blank due dates by default
  const generated = materializeDueScheduledBacklogJobs([chemLesson], [], '2026-12-18', 1000);
  assert.equal(generated.length, 2);
  assert.equal(generated[0].targetDateKey, undefined);
  assert.equal(generated[1].isBonus, true);
  assert.equal(getBacklogWorkKindLabel(generated[1].workKind, generated[1].customWorkKind), 'Challenge');

  // Calling again (refresh/sync) produces ZERO duplicates
  const duplicateCheck = materializeDueScheduledBacklogJobs([chemLesson], generated, '2026-12-18', 2000);
  assert.equal(duplicateCheck.length, 0);

  // 5) Pace Calculator counts current open + future incoming, excludes bonus by default, and replaces forecasts once materialized
  const baseOpen = Array.from({ length: 5 }, (_, idx) =>
    sanitizeBacklogJob({
      id: `open_${idx}`,
      subject: 'Physics',
      title: `Open task ${idx + 1}`,
      status: 'backlog',
      estimatedMinutes: 60,
      steps: [],
    })!
  );
  const bonusOpen = sanitizeBacklogJob({
    id: 'open_bonus',
    subject: 'English',
    title: 'Optional novel chapter',
    status: 'backlog',
    isBonus: true,
    estimatedMinutes: 45,
    steps: [],
  })!;

  const planExcl = computeBacklogPacePlan(
    [...baseOpen, bonusOpen],
    [chemLesson],
    '2026-12-15',
    '2026-12-24', // 10 days inclusive (includes Fri Dec 18)
    { includeBonus: false }
  );
  assert.equal(planExcl.openCount, 5);
  assert.equal(planExcl.incomingCount, 1); // only non-bonus rule on Dec 18
  assert.equal(planExcl.totalProjectedCount, 6);
  assert.equal(planExcl.bonusExcludedOpenCount, 1);
  assert.equal(planExcl.bonusExcludedIncomingCount, 1);
  assert.equal(planExcl.daysAvailable, 10);
  assert.equal(planExcl.jobsPerDay, 0.6);
  assert.ok(planExcl.milestones.some((m) => m.dateKey === '2026-12-18'));

  const planIncl = computeBacklogPacePlan(
    [...baseOpen, bonusOpen],
    [chemLesson],
    '2026-12-15',
    '2026-12-24',
    { includeBonus: true }
  );
  assert.equal(planIncl.openCount, 6);
  assert.equal(planIncl.incomingCount, 2);
  assert.equal(planIncl.totalProjectedCount, 8);

  // After Friday Dec 18 materializes, Dec 18 is NOT double-counted in incoming
  const planAfterArrival = computeBacklogPacePlan(
    [...baseOpen, ...generated],
    [chemLesson],
    '2026-12-18',
    '2026-12-24',
    { includeBonus: false }
  );
  assert.equal(planAfterArrival.openCount, 6); // 5 Physics + 1 arrived Chemistry regular
  assert.equal(planAfterArrival.incomingCount, 0); // no double-counting Dec 18
});

test('Two-way Backlog <-> Study Plan sync mirrors metadata, clearing minutes, new steps, reorders, and deletes', () => {
  const job = {
    id: 'bl_sync_1',
    subject: 'Chemistry',
    lessonNumber: 'L4',
    title: 'Organic Reactions',
    status: 'backlog' as const,
    estimatedMinutes: 60,
    steps: [
      { id: 'bs_1', title: 'Watch explanation', source: 'explanation' as const, completed: false, isBonus: false, plannedMinutes: 25, order: 0 },
      { id: 'bs_2', title: 'Solve El Moaser', source: 'el-moaser' as const, completed: false, isBonus: false, plannedMinutes: 35, order: 1 },
    ],
    order: 0,
    linkedStudyDates: ['2026-12-16'],
    createdAtMs: 1000,
    updatedAtMs: 1000,
  };

  // Initial Study Plan task built from Backlog job
  let task = buildStudyTaskFromBacklogJob(job, { nowMs: 2000 });
  assert.equal(task.title, 'L4 — Organic Reactions');
  assert.equal(task.plannedMinutes, 60);
  assert.equal(task.subtasks?.length, 2);

  // Study Plan edits: rename task (keeping L4 — prefix), toggle bonus, rename step 1, clear step 1 minutes,
  // add a new linked step, reorder steps
  task = {
    ...task,
    title: 'L4 — Organic Reactions Revised',
    isBonus: true,
    plannedMinutes: 40,
    subtasks: [
      task.subtasks![1],
      { ...task.subtasks![0], title: 'Watch explanation v2', plannedMinutes: undefined, isBonus: true },
      { id: 'sub_new', backlogStepId: 'bs_new_3', title: 'Summary notes', completed: false, plannedMinutes: 15 },
    ],
  };

  const syncedJob = syncBacklogJobFromStudyTask(job, task, '2026-12-16', 3000, {
    syncMetadata: true,
    syncStructure: true,
  });
  assert.equal(syncedJob.title, 'Organic Reactions Revised');
  assert.equal(syncedJob.isBonus, true);
  assert.equal(syncedJob.estimatedMinutes, 40);
  assert.deepEqual(
    syncedJob.steps.map((s) => s.id),
    ['bs_2', 'bs_1', 'bs_new_3']
  );
  assert.equal(syncedJob.steps[1].title, 'Watch explanation v2');
  assert.equal(syncedJob.steps[1].isBonus, true);
  assert.equal(syncedJob.steps[1].plannedMinutes, undefined);
  assert.equal(syncedJob.steps[0].source, 'el-moaser'); // original source preserved
  assert.equal(syncedJob.steps[2].plannedMinutes, 15);

  // Delete step bs_2 from Study Plan -> removed in Backlog too
  const afterDeleteTask = {
    ...task,
    subtasks: task.subtasks!.filter((s) => s.backlogStepId !== 'bs_2'),
  };
  const jobAfterDelete = syncBacklogJobFromStudyTask(syncedJob, afterDeleteTask, '2026-12-16', 4000, {
    syncStructure: true,
    deletedBacklogStepId: 'bs_2',
  });
  assert.deepEqual(
    jobAfterDelete.steps.map((s) => s.id),
    ['bs_1', 'bs_new_3']
  );

  // Backlog -> Study Plan clearing minutes actually removes plannedMinutes on linked task & step
  const clearedJob = {
    ...jobAfterDelete,
    estimatedMinutes: undefined,
    steps: jobAfterDelete.steps.map((s) => ({ ...s, plannedMinutes: undefined })),
  };
  const syncedTask = syncStudyTaskFromBacklogJob(afterDeleteTask, clearedJob);
  assert.equal(syncedTask.plannedMinutes, undefined);
  assert.equal(syncedTask.subtasks?.find((s) => s.backlogStepId === 'bs_new_3')?.plannedMinutes, undefined);
});

test('Deleted task timers preserve shared elapsed start time, task identity, and optional focus removal', () => {
  const t0 = 1_770_000_000_000;
  const t1 = t0 + 300_000; // +5 min
  const t2 = t0 + 600_000; // +10 min
  const t3 = t0 + 900_000; // +15 min

  let taskA = startStudyTaskTimer(
    { id: 'task_a', title: 'Organic Mechanisms', completed: false, subject: 'Chemistry' },
    t0
  );
  taskA = pauseStudyTaskFocus(taskA, t1); // 300s focus
  const taskB = startStudyTaskTimer(
    { id: 'task_b', title: 'Wave Optics', completed: false, subject: 'Physics' },
    t1
  );

  // 1. Deleting Task A while keeping focus preserves earliest start time, identity, and subject totals
  const retainedKeep = buildRetainedTaskTimer(taskA, { keepFocus: true, nowMs: t2 });
  assert.ok(retainedKeep);
  assert.equal(retainedKeep.taskId, 'task_a');
  assert.equal(retainedKeep.taskTitle, 'Organic Mechanisms');
  assert.equal(retainedKeep.subject, 'Chemistry');
  assert.equal(retainedKeep.timerStartedAt, t0);
  assert.equal(retainedKeep.focusedSec, 300);
  assert.equal(retainedKeep.timerFinishedAt, undefined);
  assert.equal('timerFinishedAt' in retainedKeep, false);

  const sharedKeep = computeSharedStudySessionStats([taskB], t2, [retainedKeep]);
  assert.equal(sharedKeep.elapsedStartedAt, t0);
  assert.equal(sharedKeep.sharedElapsedSec, 600);
  assert.equal(sharedKeep.totalFocusedSec, 600);
  assert.equal(sharedKeep.elapsedStatus, 'running');

  const subjectStatsKeep = computeSubjectTimeStats([taskB], t2, [retainedKeep]);
  assert.equal(subjectStatsKeep.Chemistry?.focusedSec, 300);
  assert.equal(subjectStatsKeep.Physics?.focusedSec, 300);

  // Live task with same ID is not double-counted against retained anchor
  const noDoubleCount = computeSharedStudySessionStats([taskA, taskB], t2, [retainedKeep]);
  assert.equal(noDoubleCount.totalFocusedSec, 600);

  // 2. Deleting Task A while dropping focus preserves shared elapsed start time without counting its focus
  const retainedDrop = buildRetainedTaskTimer(taskA, { keepFocus: false, nowMs: t2 });
  assert.ok(retainedDrop);
  assert.equal(retainedDrop.focusedSec, 0);
  assert.equal(retainedDrop.timerStartedAt, t0);
  assert.equal('timerFinishedAt' in retainedDrop, false);
  const sharedDrop = computeSharedStudySessionStats([taskB], t2, [retainedDrop]);
  assert.equal(sharedDrop.elapsedStartedAt, t0);
  assert.equal(sharedDrop.sharedElapsedSec, 600);
  assert.equal(sharedDrop.totalFocusedSec, 300);

  // 3. Deleting the sole active task keeps shared elapsed running independently until sealed
  const soleRunning = computeSharedStudySessionStats([], t3, [retainedKeep]);
  assert.equal(soleRunning.elapsedStartedAt, t0);
  assert.equal(soleRunning.sharedElapsedSec, 900);
  assert.equal(soleRunning.elapsedStatus, 'paused');
  assert.equal(soleRunning.totalFocusedSec, 300);

  // Sealing via Save & Stop / Finish stops the independent shared elapsed clock
  const sealed = sealRetainedTaskTimers([retainedKeep], t3);
  assert.equal(sealed[0].timerFinishedAt, t3);
  const soleSealed = computeSharedStudySessionStats([], t3 + 300_000, sealed);
  assert.equal(soleSealed.sharedElapsedSec, 900);
  assert.equal(soleSealed.elapsedStatus, 'finished');

  // Deleting an already-finished/saved task preserves its timerFinishedAt and stays frozen
  const savedTaskA = stopAndSaveStudyTaskTimer(taskA, t1);
  const retainedSaved = buildRetainedTaskTimer(savedTaskA, { keepFocus: true, nowMs: t2 });
  assert.ok(retainedSaved);
  assert.equal(retainedSaved.timerFinishedAt, t1);
  const savedFrozen = computeSharedStudySessionStats([], t3, [retainedSaved]);
  assert.equal(savedFrozen.sharedElapsedSec, 300);
  assert.equal(savedFrozen.elapsedStatus, 'finished');

  const taskC = startStudyTaskTimer(
    { id: 'task_c', title: 'Integration Practice', completed: false, subject: 'Math' },
    t2 + 60_000
  );
  const resumedShared = computeSharedStudySessionStats([taskC], t3, [retainedKeep]);
  assert.equal(resumedShared.elapsedStartedAt, t0);
  assert.equal(resumedShared.sharedElapsedSec, 900);
  assert.equal(resumedShared.elapsedStatus, 'running');

  // 4. Stripping focus from a combined stopwatch log preserves elapsed time and original identity
  const combinedLog = {
    id: 'swlog_1',
    dateKey: '2026-12-17',
    recordedAtMs: t1,
    action: 'save-stop' as const,
    taskId: 'task_a',
    taskTitle: 'Organic Mechanisms',
    subject: 'Chemistry',
    subtaskTitle: 'Part 1',
    focusedSec: 300,
    elapsedSec: 420,
    splitSec: 120,
    loggedMinutes: 5,
    splits: [120, 180],
  };
  assert.equal(hasStopwatchLogFocusData(combinedLog), true);
  const stripped = stripStopwatchLogFocus(combinedLog);
  assert.equal(hasStopwatchLogFocusData(stripped), false);
  assert.equal(stripped.focusedSec, 0);
  assert.equal(stripped.elapsedSec, 420);
  assert.equal(stripped.taskId, 'task_a');
  assert.equal(stripped.taskTitle, 'Organic Mechanisms');
  assert.equal(stripped.subject, 'Chemistry');
  assert.equal(stripped.splitSec, undefined);
  assert.equal(stripped.loggedMinutes, undefined);
  assert.equal(stripped.splits, undefined);

  const dayFromLogs = computeDayFocusFromLogs([stripped], '2026-12-17');
  assert.equal(dayFromLogs.focusedSec, 0);
  assert.equal(dayFromLogs.elapsedSec, 420);

  // Keeping focus on deletion and later recording an elapsed-only stop log does not double-count focus
  const dayWithRetainedStop = computeDayFocusFromLogs(
    [
      { ...combinedLog, id: 'swlog_keep', recordedAtMs: t1, focusedSec: 300, elapsedSec: 300 },
      {
        id: 'swlog_stop',
        dateKey: '2026-12-17',
        recordedAtMs: t3,
        action: 'save-stop' as const,
        taskId: 'task_a',
        taskTitle: 'Organic Mechanisms',
        subject: 'Chemistry',
        focusedSec: 0,
        elapsedSec: 900,
      },
    ],
    '2026-12-17'
  );
  assert.equal(dayWithRetainedStop.focusedSec, 300);
  assert.equal(dayWithRetainedStop.elapsedSec, 900);

  // 5. Merge (0 focus wins, earliest start wins, open omits timerFinishedAt, stopped wins), sanitize, archive, and dropAndJumpToToday
  const mergedOpen = mergeRetainedTaskTimers([retainedKeep], [retainedDrop]);
  assert.equal(mergedOpen.length, 1);
  assert.equal(mergedOpen[0].focusedSec, 0);
  assert.equal(mergedOpen[0].timerStartedAt, t0);
  assert.equal('timerFinishedAt' in mergedOpen[0], false);

  const mergedStopped = mergeRetainedTaskTimers(
    [retainedKeep],
    [{ ...retainedDrop, timerFinishedAt: t2 }]
  );
  assert.equal(mergedStopped.length, 1);
  assert.equal(mergedStopped[0].focusedSec, 0);
  assert.equal(mergedStopped[0].timerFinishedAt, t2);

  assert.equal(sanitizeRetainedTaskTimers([{ ...retainedKeep, timerStartedAt: 0 }]).length, 0);

  const emptySanitized = sanitizeDailyState(
    { ...createInitialDailyState(new Date(t2)), retainedTaskTimers: [] },
    new Date(t2)
  );
  assert.equal('retainedTaskTimers' in emptySanitized, false);

  const dayWithRetained = sanitizeDailyState(
    {
      ...createInitialDailyState(new Date(t2)),
      dateKey: '2026-12-17',
      studyTasks: [taskB],
      retainedTaskTimers: [retainedKeep],
    },
    new Date(t2)
  );
  const { archivedRecord, nextDayState } = archiveAndResetDay(dayWithRetained, {
    now: new Date(t2),
  });
  assert.equal(archivedRecord.retainedTaskTimers?.length, 1);
  assert.equal(archivedRecord.retainedTaskTimers?.[0].taskId, 'task_a');
  assert.equal(archivedRecord.retainedTaskTimers?.[0].timerFinishedAt, t2);
  assert.equal('retainedTaskTimers' in nextDayState, false);

  const dropped = dropAndJumpToToday(dayWithRetained, { now: new Date(t2) });
  assert.equal('retainedTaskTimers' in dropped, false);
});

test('Named Mark Split keeps name and time paired, optionally adds incomplete subtask, preserves timer, and counts time once', () => {
  const t0 = Date.parse('2026-12-17T08:00:00Z');
  const baseTask: StudyTask = {
    id: 'task_split',
    title: 'Organic Chemistry',
    subject: 'Chemistry',
    completed: false,
    backlogJobId: 'job_1',
  };

  // 1) Named split without subtask on a running task with no subtasks (including 15s delay while typing)
  const running = startStudyTaskTimer(baseTask, t0);
  const tPress1 = t0 + 300_000;
  const tConfirm1 = t0 + 315_000;
  const res1 = recordStudyTaskFocusSplit(running, tConfirm1, {
    splitName: '  Reading intro  ',
    addAsSubtask: false,
    maxFocusedSec: 300,
  });
  assert.equal(res1.splitSec, 300);
  assert.equal(res1.loggedMinutes, 5);
  assert.equal(res1.createdSubtask, undefined);
  assert.equal(res1.task.subtasks, undefined);
  assert.deepEqual(res1.task.focusSplits, [300]);
  assert.deepEqual(res1.task.focusSplitLabels, ['Reading intro']);
  assert.equal(res1.task.actualMinutes, 5);
  assert.equal(res1.task.focusCheckpointSec, 300);
  assert.equal(res1.task.timerStartedAt, running.timerStartedAt);
  assert.equal(res1.task.focusAccumulatedSec, running.focusAccumulatedSec);
  assert.equal(res1.task.focusResumedAt, running.focusResumedAt);
  assert.equal(res1.task.timerFinishedAt, running.timerFinishedAt);
  assert.equal(computeCurrentFocusSplitSec(res1.task, tConfirm1), 15);
  assert.equal(computeStudyTaskTimings(res1.task, tConfirm1).focusedSec, 315);

  // 2) Add split as an incomplete subtask on a fresh running task (counts time only once)
  const freshRunning = startStudyTaskTimer({ ...baseTask, id: 'task_sub_split' }, t0);
  const resSub = recordStudyTaskFocusSplit(freshRunning, t0 + 300_000, {
    splitName: 'Practice set A',
    addAsSubtask: true,
    newSubtaskId: 'sub_split_1',
    maxFocusedSec: 300,
  });
  assert.equal(resSub.splitSec, 300);
  assert.equal(resSub.loggedMinutes, 5);
  assert.ok(resSub.createdSubtask);
  assert.equal(resSub.createdSubtask.id, 'sub_split_1');
  assert.equal(resSub.createdSubtask.title, 'Practice set A');
  assert.equal(resSub.createdSubtask.completed, false);
  assert.equal(resSub.createdSubtask.actualMinutes, 5);
  assert.equal(resSub.createdSubtask.backlogStepId, 'bs_sub_split_1');
  assert.equal(resSub.task.completed, false);
  assert.equal(resSub.task.actualMinutes, undefined);
  assert.equal(resolveTaskDuration(resSub.task).actualMinutes, 5);
  assert.deepEqual(resSub.task.focusSplits, [300]);
  assert.deepEqual(resSub.task.focusSplitLabels, ['Practice set A']);
  assert.equal(computeStudyTaskTimings(resSub.task, t0 + 600_000).focusedSec, 600);

  // 3) Named split WITHOUT adding as subtask when task already has subtasks must NOT mutate existing subtasks
  const resNamedOnly = recordStudyTaskFocusSplit(resSub.task, t0 + 480_000, {
    splitName: 'Quick review',
    addAsSubtask: false,
    maxFocusedSec: 480,
  });
  assert.equal(resNamedOnly.splitSec, 180);
  assert.equal(resNamedOnly.createdSubtask, undefined);
  assert.equal(resNamedOnly.task.subtasks?.length, 1);
  assert.equal(resNamedOnly.task.subtasks?.[0].actualMinutes, 5);
  assert.deepEqual(resNamedOnly.task.focusSplits, [300, 180]);
  assert.deepEqual(resNamedOnly.task.focusSplitLabels, ['Practice set A', 'Quick review']);
  assert.equal(resNamedOnly.task.focusCheckpointSec, 480);

  // 4) Adding a second split as a subtask on a paused task does not resume, reset, or finish the timer
  const paused = pauseStudyTaskFocus(resNamedOnly.task, t0 + 600_000);
  const resPaused = recordStudyTaskFocusSplit(paused, t0 + 620_000, {
    splitName: 'Error log',
    addAsSubtask: true,
    newSubtaskId: 'sub_split_2',
    maxFocusedSec: 600,
  });
  assert.equal(resPaused.splitSec, 120);
  assert.equal(resPaused.task.focusResumedAt, undefined);
  assert.equal(resPaused.task.timerFinishedAt, undefined);
  assert.equal(resPaused.task.focusAccumulatedSec, 600);
  assert.equal(resPaused.task.subtasks?.length, 2);
  assert.equal(resPaused.task.subtasks?.[1].completed, false);
  assert.equal(resPaused.task.subtasks?.[1].actualMinutes, 2);
  assert.equal(resolveTaskDuration(resPaused.task).actualMinutes, 7);

  // 5) Trailing unnamed split on stopAndSave keeps focusSplitLabels aligned
  const resumed = resumeStudyTaskFocus(resPaused.task, t0 + 700_000);
  const stopped = stopAndSaveStudyTaskTimer(resumed, t0 + 790_000);
  assert.deepEqual(stopped.focusSplits, [300, 180, 120, 90]);
  assert.deepEqual(stopped.focusSplitLabels, ['Practice set A', 'Quick review', 'Error log', '']);

  // 6) Unnamed-only split omits focusSplitLabels; overflow beyond MAX_FOCUS_SPLITS stays aligned (UTF-8 / emoji safe)
  const unnamedRes = recordStudyTaskFocusSplit(running, tPress1);
  assert.equal('focusSplitLabels' in unnamedRes.task, false);

  const manySplits = Array.from({ length: LIMITS.MAX_FOCUS_SPLITS }, (_, i) => i + 10);
  const manyLabels = Array.from({ length: LIMITS.MAX_FOCUS_SPLITS }, (_, i) => `Step ${i + 1}`);
  const fullTask: StudyTask = {
    ...startStudyTaskTimer({ ...baseTask, id: 'task_full' }, t0),
    focusSplits: manySplits,
    focusSplitLabels: manyLabels,
    focusCheckpointSec: 1000,
    focusAccumulatedSec: 1000,
  };
  const overflowRes = recordStudyTaskFocusSplit(fullTask, t0 + 60_000, {
    splitName: 'مراجعة نهائية ✅',
  });
  assert.equal(overflowRes.task.focusSplits?.length, LIMITS.MAX_FOCUS_SPLITS);
  assert.equal(overflowRes.task.focusSplitLabels?.length, LIMITS.MAX_FOCUS_SPLITS);
  assert.equal(overflowRes.task.focusSplits?.[0], 11);
  assert.equal(overflowRes.task.focusSplitLabels?.[0], 'Step 2');
  assert.equal(overflowRes.task.focusSplits?.[LIMITS.MAX_FOCUS_SPLITS - 1], 60);
  assert.equal(overflowRes.task.focusSplitLabels?.[LIMITS.MAX_FOCUS_SPLITS - 1], 'مراجعة نهائية ✅');

  // 7) sanitizeStudyTasks / sanitizeFocusSplitsWithLabels drop invalid (non-finite) split/label pairs without shifting; start/reset clear labels
  const paired = sanitizeFocusSplitsWithLabels(
    [120, Number.NaN, 240, null, 60],
    ['First', 'Drop me', 'Second', 'Drop 2', '']
  );
  assert.deepEqual(paired, {
    splits: [120, 240, 60],
    labels: ['First', 'Second', ''],
    subtaskIds: ['', '', ''],
  });

  const [sanitizedTask] = sanitizeStudyTasks([
    {
      ...baseTask,
      timerStartedAt: t0,
      focusSplits: [120, Number.NaN, 240],
      focusSplitLabels: ['First', 'Drop me', 'Second'],
    },
  ]);
  assert.deepEqual(sanitizedTask.focusSplits, [120, 240]);
  assert.deepEqual(sanitizedTask.focusSplitLabels, ['First', 'Second']);

  const [sanitizedEmptyLabels] = sanitizeStudyTasks([
    {
      ...baseTask,
      timerStartedAt: t0,
      focusSplits: [120],
      focusSplitLabels: ['   '],
    },
  ]);
  assert.equal('focusSplitLabels' in sanitizedEmptyLabels, false);

  const restarted = startStudyTaskTimer(sanitizedTask, t0 + 900_000);
  assert.equal('focusSplitLabels' in restarted, false);
  const reset = resetStudyTaskTimer(sanitizedTask);
  assert.equal('focusSplitLabels' in reset, false);

  // 8) Stopwatch log sanitization preserves splitName & paired splitLabels, omits when empty, and stripStopwatchLogFocus removes both
  const logWithMeta = sanitizeStopwatchLogEntry({
    id: 'log_split_1',
    dateKey: '2026-12-17',
    recordedAtMs: tConfirm1,
    action: 'split',
    taskId: 'task_split',
    taskTitle: 'Organic Chemistry',
    subject: 'Chemistry',
    focusedSec: 315,
    elapsedSec: 400,
    splitName: '  Reading intro  ',
    splitSec: 300,
    loggedMinutes: 5,
    splits: [300, Number.NaN, 180],
    splitLabels: ['Reading intro', 'Dropped', ''],
    subtaskTitle: 'Existing sub',
  });
  assert.ok(logWithMeta);
  assert.equal(logWithMeta.splitName, 'Reading intro');
  assert.deepEqual(logWithMeta.splits, [300, 180]);
  assert.deepEqual(logWithMeta.splitLabels, ['Reading intro', '']);

  const logNoSplits = sanitizeStopwatchLogEntry({
    id: 'log_split_2',
    dateKey: '2026-12-17',
    recordedAtMs: tConfirm1,
    action: 'split',
    taskId: 'task_split',
    taskTitle: 'Organic Chemistry',
    focusedSec: 300,
    elapsedSec: 300,
    splits: [],
    splitLabels: ['Orphan'],
  });
  assert.ok(logNoSplits);
  assert.equal('splitLabels' in logNoSplits, false);
  assert.equal('splitName' in logNoSplits, false);

  const strippedLog = stripStopwatchLogFocus(logWithMeta);
  assert.equal(strippedLog.focusedSec, 0);
  assert.equal(strippedLog.elapsedSec, 400);
  assert.equal(strippedLog.subtaskTitle, 'Existing sub');
  assert.equal('splitName' in strippedLog, false);
  assert.equal('splitLabels' in strippedLog, false);
  assert.equal('splits' in strippedLog, false);
  assert.equal('splitSec' in strippedLog, false);
  assert.equal('loggedMinutes' in strippedLog, false);
});

test('independent shared elapsed session keeps running across finish, delete, and reset-time until Save & Stop', () => {
  const t0 = 1_765_000_000_000;
  const t1 = t0 + 180_000; // +3m
  const t2 = t0 + 420_000; // +7m
  const t3 = t0 + 600_000; // +10m (Save & Stop)
  const t4 = t0 + 900_000; // +15m (later check)

  const baseTask: StudyTask = {
    id: 'task_solo',
    title: 'Electrochemistry',
    completed: false,
    subject: 'Chemistry',
  };
  const started = startStudyTaskTimer(baseTask, t0);
  const runningSession = { startedAt: t0 };

  assert.equal(isSharedElapsedActive([started], [], runningSession), true);

  // Finishing the sole task ends its focus timer, but independent shared elapsed keeps ticking
  const finished = finishStudyTaskTimer(started, t1);
  assert.equal(isSharedElapsedActive([finished], [], runningSession), true);
  const afterFinish = computeSharedStudySessionStats([finished], t2, [], runningSession);
  assert.equal(afterFinish.elapsedStartedAt, t0);
  assert.equal(afterFinish.sharedElapsedSec, 420);
  assert.equal(afterFinish.totalFocusedSec, 180);
  assert.equal(afterFinish.elapsedStatus, 'paused');

  const subjAfterFinish = computeSubjectTimeStats([finished], t2, [], runningSession);
  assert.equal(subjAfterFinish['Chemistry'].elapsedSec, 420);
  assert.equal(subjAfterFinish['Chemistry'].focusedSec, 180);

  // Deleting the sole task (keep or drop focus) preserves original identity and keeps elapsed running
  const retainedKeep = buildRetainedTaskTimer(finished, { keepFocus: true, nowMs: t2 });
  assert.ok(retainedKeep);
  assert.equal(isSharedElapsedActive([], [retainedKeep], runningSession), true);
  const afterDeleteKeep = computeSharedStudySessionStats([], t3, [retainedKeep], runningSession);
  assert.equal(afterDeleteKeep.sharedElapsedSec, 600);
  assert.equal(afterDeleteKeep.totalFocusedSec, 180);

  const retainedDrop = buildRetainedTaskTimer(finished, { keepFocus: false, nowMs: t2 });
  assert.ok(retainedDrop);
  assert.equal(retainedDrop.focusedSec, 0);
  assert.equal(retainedDrop.taskTitle, 'Electrochemistry');
  assert.equal(retainedDrop.subject, 'Chemistry');
  const afterDeleteDrop = computeSharedStudySessionStats([], t3, [retainedDrop], runningSession);
  assert.equal(afterDeleteDrop.sharedElapsedSec, 600);
  assert.equal(afterDeleteDrop.totalFocusedSec, 0);

  // Clearing a single task's time (Delete Time / Reset Everything) keeps elapsed running via session
  const clearedTask = resetStudyTaskTimer(started, { clearLoggedTime: true, resetCompletion: false });
  assert.equal(clearedTask.timerStartedAt, undefined);
  assert.equal(isSharedElapsedActive([clearedTask], [], runningSession), true);
  const afterClear = computeSharedStudySessionStats([clearedTask], t2, [], runningSession);
  assert.equal(afterClear.sharedElapsedSec, 420);
  assert.equal(afterClear.totalFocusedSec, 0);

  // Save & Stop sets sharedElapsedStoppedAt and freezes elapsed even when tasks/retained ended earlier
  const stoppedSession = { startedAt: t0, stoppedAt: t3 };
  assert.equal(isSharedElapsedActive([], [retainedKeep], stoppedSession), false);
  const afterStop = computeSharedStudySessionStats([], t4, [retainedKeep], stoppedSession);
  assert.equal(afterStop.sharedElapsedSec, 600);
  assert.equal(afterStop.elapsedStatus, 'finished');
  assert.equal(afterStop.totalFocusedSec, 180);

  // Stopping with a previously paused task also stopped freezes elapsed
  const pausedA = pauseStudyTaskFocus(started, t1);
  const taskB = startStudyTaskTimer(
    { id: 'task_b', title: 'Optics', completed: false, subject: 'Physics' },
    t1
  );
  const stoppedA = stopAndSaveStudyTaskTimer(pausedA, t3);
  const stoppedB = stopAndSaveStudyTaskTimer(taskB, t3);
  assert.equal(isSharedElapsedActive([stoppedA, stoppedB], [], stoppedSession), false);
  const bothStopped = computeSharedStudySessionStats([stoppedA, stoppedB], t4, [], stoppedSession);
  assert.equal(bothStopped.sharedElapsedSec, 600);
  assert.equal(bothStopped.elapsedStatus, 'finished');

  // sanitizeDailyState drops 0/invalid start, drops orphan stop, and clamps stop >= start
  const baseDate = new Date(2026, 11, 17, 12, 0, 0);
  const cleanZero = sanitizeDailyState(
    {
      ...createInitialDailyState(baseDate),
      sharedElapsedStartedAt: 0,
      sharedElapsedStoppedAt: t3,
    },
    baseDate
  );
  assert.equal('sharedElapsedStartedAt' in cleanZero, false);
  assert.equal('sharedElapsedStoppedAt' in cleanZero, false);

  const cleanClamped = sanitizeDailyState(
    {
      ...createInitialDailyState(baseDate),
      sharedElapsedStartedAt: t2,
      sharedElapsedStoppedAt: t1,
    },
    baseDate
  );
  assert.equal(cleanClamped.sharedElapsedStartedAt, t2);
  assert.equal(cleanClamped.sharedElapsedStoppedAt, t2);

  // archiveAndResetDay and dropAndJumpToToday clear shared elapsed fields on nextDayState
  const activeState = {
    ...createInitialDailyState(baseDate),
    sharedElapsedStartedAt: t0,
    sharedElapsedStoppedAt: t3,
  };
  const { nextDayState } = archiveAndResetDay(activeState, { now: baseDate });
  assert.equal('sharedElapsedStartedAt' in nextDayState, false);
  assert.equal('sharedElapsedStoppedAt' in nextDayState, false);

  const jumpedState = dropAndJumpToToday(activeState, { now: baseDate });
  assert.equal('sharedElapsedStartedAt' in jumpedState, false);
  assert.equal('sharedElapsedStoppedAt' in jumpedState, false);
});

test('updateStudyTaskFocusSplit renames and converts splits <-> subtasks repeatedly without double-counting', () => {
  const t0 = 1_760_000_000_000;
  const baseTask = startStudyTaskTimer(
    {
      id: 'task_edit_split',
      title: 'Organic Chemistry',
      subject: 'Chemistry',
      completed: false,
      subtasks: [],
    },
    t0
  );

  // Record a 3-minute plain named split
  const afterSplit1 = recordStudyTaskFocusSplit(baseTask, t0 + 180_000, {
    splitName: 'Reading',
  });
  assert.equal(afterSplit1.splitSec, 180);
  assert.equal(afterSplit1.task.actualMinutes, 3);
  assert.equal('focusSplitSubtaskIds' in afterSplit1.task, false);

  // 1) Rename plain split (split -> split): timer and minutes stay identical
  const renamedPlain = updateStudyTaskFocusSplit(afterSplit1.task, 0, {
    splitName: 'Reading Intro',
    asSubtask: false,
    nowMs: t0 + 185_000,
  });
  assert.equal(renamedPlain.changed, true);
  assert.equal(renamedPlain.convertedToSubtask, undefined);
  assert.equal(renamedPlain.convertedToSplit, undefined);
  assert.deepEqual(renamedPlain.task.focusSplitLabels, ['Reading Intro']);
  assert.deepEqual(renamedPlain.task.focusSplits, [180]);
  assert.equal(renamedPlain.task.actualMinutes, 3);
  assert.equal(renamedPlain.task.focusResumedAt, t0);
  assert.equal(renamedPlain.task.focusCheckpointSec, 180);
  assert.equal(resolveTaskDuration(renamedPlain.task).actualMinutes, 3);

  // No-op when name and mode are unchanged
  const noOp = updateStudyTaskFocusSplit(renamedPlain.task, 0, {
    splitName: 'Reading Intro',
    asSubtask: false,
  });
  assert.equal(noOp.changed, false);
  assert.equal(noOp.task, renamedPlain.task);

  // 2) Promote plain split to incomplete subtask (split -> subtask)
  const promoted = updateStudyTaskFocusSplit(renamedPlain.task, 0, {
    splitName: 'Reading Ch 1',
    asSubtask: true,
    nowMs: t0 + 190_000,
    newSubtaskId: 'sub_promoted_1',
  });
  assert.equal(promoted.changed, true);
  assert.equal(promoted.convertedToSubtask, true);
  assert.equal(promoted.createdSubtask?.id, 'sub_promoted_1');
  assert.equal(promoted.createdSubtask?.title, 'Reading Ch 1');
  assert.equal(promoted.createdSubtask?.completed, false);
  assert.equal(promoted.createdSubtask?.actualMinutes, 3);
  assert.deepEqual(promoted.task.focusSplitSubtaskIds, ['sub_promoted_1']);
  assert.deepEqual(promoted.task.focusSplitLabels, ['Reading Ch 1']);
  assert.equal('actualMinutes' in promoted.task, false);
  assert.equal(resolveTaskDuration(promoted.task).actualMinutes, 3);
  assert.equal(promoted.task.focusResumedAt, t0);

  // 3) Rename linked subtask (subtask -> subtask)
  const renamedSub = updateStudyTaskFocusSplit(promoted.task, 0, {
    splitName: 'مراجعة الفصل ١ ✅',
    asSubtask: true,
  });
  assert.equal(renamedSub.changed, true);
  assert.equal(renamedSub.convertedToSubtask, undefined);
  assert.equal(renamedSub.convertedToSplit, undefined);
  assert.equal(renamedSub.task.subtasks?.[0]?.title, 'مراجعة الفصل ١ ✅');
  assert.deepEqual(renamedSub.task.focusSplitLabels, ['مراجعة الفصل ١ ✅']);
  assert.deepEqual(renamedSub.task.focusSplitSubtaskIds, ['sub_promoted_1']);
  assert.equal(resolveTaskDuration(renamedSub.task).actualMinutes, 3);

  // 4) Demote linked subtask back to plain split (subtask -> split)
  const demoted = updateStudyTaskFocusSplit(renamedSub.task, 0, {
    splitName: 'Quick Intro',
    asSubtask: false,
  });
  assert.equal(demoted.changed, true);
  assert.equal(demoted.convertedToSplit, true);
  assert.equal(demoted.removedSubtask?.id, 'sub_promoted_1');
  assert.equal(demoted.task.subtasks?.length, 0);
  assert.equal('focusSplitSubtaskIds' in demoted.task, false);
  assert.deepEqual(demoted.task.focusSplitLabels, ['Quick Intro']);
  assert.equal(demoted.task.actualMinutes, 3);
  assert.equal(resolveTaskDuration(demoted.task).actualMinutes, 3);

  // 5) Promote again (proves repeatable editing works)
  const rePromoted = updateStudyTaskFocusSplit(demoted.task, 0, {
    splitName: 'Back to Subtask',
    asSubtask: true,
    newSubtaskId: 'sub_promoted_2',
  });
  assert.equal(rePromoted.changed, true);
  assert.equal(rePromoted.convertedToSubtask, true);
  assert.deepEqual(rePromoted.task.focusSplitSubtaskIds, ['sub_promoted_2']);
  assert.equal(rePromoted.task.subtasks?.length, 1);
  assert.equal(resolveTaskDuration(rePromoted.task).actualMinutes, 3);

  // 6) Two-split symmetric toggle never drops or double-counts minutes
  const twoSplitA = recordStudyTaskFocusSplit(baseTask, t0 + 180_000, { splitName: 'Part A' });
  const twoSplitB = recordStudyTaskFocusSplit(twoSplitA.task, t0 + 300_000, { splitName: 'Part B' });
  assert.equal(twoSplitB.task.actualMinutes, 5);
  const p1 = updateStudyTaskFocusSplit(twoSplitB.task, 0, {
    splitName: 'Part A',
    asSubtask: true,
    newSubtaskId: 's_a',
  }).task;
  const p2 = updateStudyTaskFocusSplit(p1, 1, {
    splitName: 'Part B',
    asSubtask: true,
    newSubtaskId: 's_b',
  }).task;
  assert.equal(resolveTaskDuration(p2).actualMinutes, 5);
  assert.equal('actualMinutes' in p2, false);
  const d1 = updateStudyTaskFocusSplit(p2, 0, { splitName: 'Part A', asSubtask: false }).task;
  const d2 = updateStudyTaskFocusSplit(d1, 1, { splitName: 'Part B', asSubtask: false }).task;
  assert.equal(d2.subtasks?.length, 0);
  assert.equal(d2.actualMinutes, 5);
  assert.equal(resolveTaskDuration(d2).actualMinutes, 5);

  // 7) Pre-existing manual subtask passed via subtaskId is NOT linked as created-from-split
  const manualTask = startStudyTaskTimer(
    {
      id: 'task_manual',
      title: 'Physics',
      subject: 'Physics',
      completed: false,
      subtasks: [{ id: 'manual_sub', title: 'Watch lecture', completed: false }],
    },
    t0
  );
  const loggedManual = recordStudyTaskFocusSplit(manualTask, t0 + 120_000, {
    subtaskId: 'manual_sub',
  });
  assert.equal('focusSplitSubtaskIds' in loggedManual.task, false);
  const editedManualSplit = updateStudyTaskFocusSplit(loggedManual.task, 0, {
    splitName: 'Lecture note',
    asSubtask: false,
  });
  assert.equal(editedManualSplit.task.subtasks?.length, 1);

  // 8) MAX_SUBTASKS prevents creating a new subtask, while renaming an existing linked subtask still succeeds
  const fullSubtasks = Array.from({ length: LIMITS.MAX_SUBTASKS }, (_, i) => ({
    id: `full_${i}`,
    title: `Step ${i}`,
    completed: false,
  }));
  const fullTask = {
    ...afterSplit1.task,
    subtasks: fullSubtasks,
    focusSplitSubtaskIds: ['full_0'],
  };
  const renameFullLinked = updateStudyTaskFocusSplit(fullTask, 0, {
    splitName: 'Renamed linked at cap',
    asSubtask: true,
  });
  assert.equal(renameFullLinked.changed, true);
  assert.equal(renameFullLinked.task.subtasks?.length, LIMITS.MAX_SUBTASKS);
  assert.equal(renameFullLinked.task.subtasks?.[0]?.title, 'Renamed linked at cap');

  const fullUnlinked = {
    ...afterSplit1.task,
    subtasks: fullSubtasks,
  };
  const tryPromoteAtCap = updateStudyTaskFocusSplit(fullUnlinked, 0, {
    splitName: 'Blocked promote',
    asSubtask: true,
  });
  assert.equal(tryPromoteAtCap.convertedToSubtask, undefined);
  assert.equal(tryPromoteAtCap.task.subtasks?.length, LIMITS.MAX_SUBTASKS);
  assert.deepEqual(tryPromoteAtCap.task.focusSplitLabels, ['Blocked promote']);

  // 9) recordStudyTaskFocusSplit with addAsSubtask links ID; sanitizeStudyTasks drops dangling IDs; start/reset clear links
  const directSub = recordStudyTaskFocusSplit(baseTask, t0 + 60_000, {
    splitName: 'Direct',
    addAsSubtask: true,
    newSubtaskId: 'sub_direct',
  });
  assert.deepEqual(directSub.task.focusSplitSubtaskIds, ['sub_direct']);
  const [sanitizedWithDangling] = sanitizeStudyTasks([
    {
      ...directSub.task,
      focusSplits: [60, Number.NaN, 30],
      focusSplitLabels: ['Direct', 'Bad', 'Second'],
      focusSplitSubtaskIds: ['sub_direct', 'drop_me', 'missing_sub'],
    },
  ]);
  assert.deepEqual(sanitizedWithDangling.focusSplits, [60, 30]);
  assert.deepEqual(sanitizedWithDangling.focusSplitLabels, ['Direct', 'Second']);
  assert.deepEqual(sanitizedWithDangling.focusSplitSubtaskIds, ['sub_direct', '']);
  assert.equal('focusSplitSubtaskIds' in startStudyTaskTimer(directSub.task, t0 + 70_000), false);
  assert.equal('focusSplitSubtaskIds' in resetStudyTaskTimer(directSub.task), false);
});

test('independent per-subtask focus timers track each subtask separately and roll up to full task total and remaining target', () => {
  const t0 = 1_760_100_000_000;
  const baseTask = {
    id: 'task_sub_timers',
    title: 'Physics Lesson 3',
    subject: 'Physics',
    completed: false,
    subtasks: [
      { id: 'sub_a', title: 'Watch lesson', completed: false, plannedMinutes: 20 },
      { id: 'sub_b', title: 'Solve problems', completed: false, plannedMinutes: 10 },
      { id: 'sub_c', title: 'Review mistakes', completed: false, plannedMinutes: 5 },
    ],
  };

  // Start on Subtask A
  const started = startStudyTaskTimer(baseTask, t0, 'sub_a');
  assert.equal(hasIndependentSubtaskTimers(started), true);
  assert.equal(started.subtasks?.[0]?.focusResumedAt, t0);
  assert.equal(started.subtasks?.[1]?.focusResumedAt, undefined);

  // Study 120s on A, then switch to B -> A keeps 120s, B starts at 0s
  const t1 = t0 + 120_000;
  const switchedToB = switchStudyTaskSubtaskFocus(started, 'sub_b', t1, 'sub_a');
  assert.equal(switchedToB.subtasks?.[0]?.focusAccumulatedSec, 120);
  assert.equal(switchedToB.subtasks?.[0]?.focusResumedAt, undefined);
  assert.equal(switchedToB.subtasks?.[1]?.focusAccumulatedSec, 0);
  assert.equal(switchedToB.subtasks?.[1]?.focusResumedAt, t1);
  assert.equal(computeStudyTaskTimings(switchedToB, t1).focusedSec, 120);

  // Study 60s on B -> B is 60s, A is still 120s, C is 0s, full task total is 180s
  const t2 = t1 + 60_000;
  const breakAtT2 = computeSubtaskFocusBreakdown(switchedToB, t2, 'sub_b');
  assert.equal(breakAtT2.items[0].focusSec, 120);
  assert.equal(breakAtT2.items[0].isRunning, false);
  assert.equal(breakAtT2.items[1].focusSec, 60);
  assert.equal(breakAtT2.items[1].isRunning, true);
  assert.equal(breakAtT2.items[2].focusSec, 0);
  assert.equal(breakAtT2.totalFocusSec, 180);
  assert.equal(breakAtT2.totalPlannedSec, 35 * 60);
  assert.equal(breakAtT2.remainingSec, 35 * 60 - 180);
  assert.equal(computeStudyTaskTimings(switchedToB, t2).focusedSec, 180);

  // Switch back to A -> B banks 60s, A resumes from 120s (does NOT reset or jump to 180s)
  const switchedBackToA = switchStudyTaskSubtaskFocus(switchedToB, 'sub_a', t2, 'sub_b');
  const t3 = t2 + 30_000;
  const breakAtT3 = computeSubtaskFocusBreakdown(switchedBackToA, t3, 'sub_a');
  assert.equal(breakAtT3.items[0].focusSec, 150);
  assert.equal(breakAtT3.items[0].isRunning, true);
  assert.equal(breakAtT3.items[1].focusSec, 60);
  assert.equal(breakAtT3.items[1].isRunning, false);
  assert.equal(breakAtT3.items[2].focusSec, 0);
  assert.equal(breakAtT3.totalFocusSec, 210);
  assert.equal(computeStudyTaskTimings(switchedBackToA, t3).focusedSec, 210);

  // Pause & Resume keeps every subtask's banked seconds and resumes only the active subtask
  const paused = pauseStudyTaskFocus(switchedBackToA, t3);
  assert.equal(paused.subtasks?.[0]?.focusAccumulatedSec, 150);
  assert.equal(paused.subtasks?.[0]?.focusResumedAt, undefined);
  assert.equal(paused.subtasks?.[1]?.focusAccumulatedSec, 60);
  assert.equal(paused.focusAccumulatedSec, 210);
  const t4 = t3 + 60_000;
  assert.equal(computeStudyTaskTimings(paused, t4).focusedSec, 210);
  const resumedC = resumeStudyTaskFocus(paused, t4, 'sub_c');
  const t5 = t4 + 45_000;
  const breakAtT5 = computeSubtaskFocusBreakdown(resumedC, t5, 'sub_c');
  assert.equal(breakAtT5.items[0].focusSec, 150);
  assert.equal(breakAtT5.items[1].focusSec, 60);
  assert.equal(breakAtT5.items[2].focusSec, 45);
  assert.equal(breakAtT5.totalFocusSec, 255);
  assert.equal(computeStudyTaskTimings(resumedC, t5).focusedSec, 255);

  // Elapsed time stays untouched at t5 - t0 = 315s throughout all subtask switches and pauses
  assert.equal(computeStudyTaskTimings(resumedC, t5).elapsedSec, 315);

  // sanitizeStudyTasks preserves independent per-subtask focus fields
  const [sanitized] = sanitizeStudyTasks([resumedC]);
  assert.equal(sanitized.subtasks?.[0]?.focusAccumulatedSec, 150);
  assert.equal(sanitized.subtasks?.[1]?.focusAccumulatedSec, 60);
  assert.equal(sanitized.subtasks?.[2]?.focusResumedAt, t4);

  // Seamless legacy migration: task without per-subtask fields credits prior focus to outgoing subtask
  const legacyTask = {
    ...baseTask,
    timerStartedAt: t0,
    focusAccumulatedSec: 90,
    focusResumedAt: t0,
  };
  assert.equal(hasIndependentSubtaskTimers(legacyTask), false);
  const migrated = switchStudyTaskSubtaskFocus(legacyTask, 'sub_b', t0 + 30_000, 'sub_a');
  assert.equal(hasIndependentSubtaskTimers(migrated), true);
  assert.equal(migrated.subtasks?.[0]?.focusAccumulatedSec, 120);
  assert.equal(migrated.subtasks?.[1]?.focusAccumulatedSec, 0);
  assert.equal(migrated.subtasks?.[1]?.focusResumedAt, t0 + 30_000);
  assert.equal(computeStudyTaskTimings(migrated, t0 + 50_000).focusedSec, 140);

  // resetStudyTaskTimer clears per-subtask focus timer fields too
  const cleared = resetStudyTaskTimer(resumedC);
  assert.equal(hasIndependentSubtaskTimers(cleared), false);
  assert.equal(cleared.subtasks?.[0]?.focusAccumulatedSec, undefined);
  assert.equal(cleared.subtasks?.[2]?.focusResumedAt, undefined);
});

test('logged actualMinutes on unfinished subtasks sync into focus breakdown without double-counting', () => {
  const t0 = 1_765_000_000_000;
  // Exact screenshot scenario: Step 1 has 82.3m logged (4938s) on an 85m goal,
  // while skewed legacy migration placed all 1:39:44 (5984s) on Step 3 (90m goal).
  const skewedTask: StudyTask = {
    id: 'task_complex',
    title: 'complex numbers part 1',
    subject: 'Math',
    completed: false,
    timerStartedAt: t0,
    focusAccumulatedSec: 5984,
    subtasks: [
      { id: 's1', title: 'study elmoaser', completed: false, plannedMinutes: 85, actualMinutes: 82.3, focusAccumulatedSec: 0 },
      { id: 's2', title: 'quick look', completed: false, plannedMinutes: 15 },
      { id: 's3', title: 'solve homework', completed: false, plannedMinutes: 90, focusAccumulatedSec: 5984 },
      { id: 's4', title: 'analyze mistakes', completed: false, plannedMinutes: 60 },
    ],
  };

  // Breakdown immediately rebalances without touching total seconds (exact 5984s!)
  const b = computeSubtaskFocusBreakdown(skewedTask, t0 + 10_000, 's1');
  assert.equal(b.totalFocusSec, 5984);
  assert.equal(computeStudyTaskTimings(skewedTask, t0 + 10_000).focusedSec, 5984);
  const s1 = b.items.find((i) => i.id === 's1')!;
  const s3 = b.items.find((i) => i.id === 's3')!;
  assert.equal(s1.focusSec, 4938);
  assert.equal(s1.remainingSec, 5100 - 4938); // 162s left (2.7m) instead of 1h 25m!
  assert.equal(s1.overSec, 0);
  assert.equal(s3.focusSec, 1046);
  assert.equal(s3.remainingSec, 5400 - 1046); // no longer falsely +9m over!
  assert.equal(s3.overSec, 0);
  assert.equal(b.totalPlannedSec, 250 * 60);
  assert.equal(b.remainingSec, 250 * 60 - 5984);

  // Switching persists the balanced clocks permanently while conserving total seconds
  const persisted = switchStudyTaskSubtaskFocus(skewedTask, 's2', t0 + 20_000, 's1');
  assert.equal(persisted.subtasks?.[0]?.focusAccumulatedSec, 4938);
  assert.equal(persisted.subtasks?.[2]?.focusAccumulatedSec, 1046);
  assert.equal(persisted.focusAccumulatedSec, 5984);

  // Pure legacy task upgrade with logged actualMinutes on Step 1 credits Step 1 first
  const legacyLogged: StudyTask = {
    id: 'task_legacy_logged',
    title: 'complex legacy',
    subject: 'Math',
    completed: false,
    timerStartedAt: t0,
    focusAccumulatedSec: 5984,
    subtasks: [
      { id: 's1', title: 'study elmoaser', completed: false, plannedMinutes: 85, actualMinutes: 82.3 },
      { id: 's3', title: 'solve homework', completed: false, plannedMinutes: 90 },
    ],
  };
  const upgraded = switchStudyTaskSubtaskFocus(legacyLogged, 's3', t0 + 5_000, 's3');
  assert.equal(upgraded.subtasks?.[0]?.focusAccumulatedSec, 4938);
  assert.equal(upgraded.subtasks?.[1]?.focusAccumulatedSec, 1046);
  assert.equal(upgraded.focusAccumulatedSec, 5984);

  // Manual actualMinutes with NO stopwatch timer still reflects in breakdown without touching timer stats
  const manualOnly: StudyTask = {
    id: 'task_manual',
    title: 'manual task',
    subject: 'Math',
    completed: false,
    subtasks: [
      { id: 'm1', title: 'part 1', completed: false, plannedMinutes: 60, actualMinutes: 45 },
    ],
  };
  const mb = computeSubtaskFocusBreakdown(manualOnly, t0, 'm1');
  assert.equal(mb.items[0].focusSec, 0);
  assert.equal(mb.items[0].progressSec, 2700);
  assert.equal(mb.items[0].remainingSec, 900);
  assert.equal(computeStudyTaskTimings(manualOnly, t0).focusedSec, 0);

  // Recording a split onto a pre-existing manual subtask logs actualMinutes without
  // marking it as created-from-split (so editing the split never deletes the manual subtask)
  const splitTask = startStudyTaskTimer(
    {
      id: 'task_split_link',
      title: 'split link',
      subject: 'Math',
      completed: false,
      subtasks: [{ id: 'st1', title: 'step 1', completed: false, plannedMinutes: 30 }],
    },
    t0
  );
  const splitRes = recordStudyTaskFocusSplit(splitTask, t0 + 120_000, {
    subtaskId: 'st1',
    splitName: 'part a',
    addAsSubtask: false,
  });
  assert.equal('focusSplitSubtaskIds' in splitRes.task, false);
  assert.equal(splitRes.task.subtasks?.[0]?.actualMinutes, 2);
  const splitBreakdown = computeSubtaskFocusBreakdown(splitRes.task, t0 + 120_000, 'st1');
  assert.equal(splitBreakdown.items[0].focusSec, 120);
  assert.equal(splitBreakdown.items[0].remainingSec, 1800 - 120);
});

test('manual minutes typed on a subtask update that subtask timer directly and recover orphaned task delta (bgdd scenario)', () => {
  const t0 = 1_765_000_000_000;
  // Active multi-subtask task matching bgdd screenshot
  const bgddBase: StudyTask = {
    id: 'task_bgdd',
    title: 'bgdd',
    subject: 'Chemistry',
    completed: false,
    timerStartedAt: t0,
    focusAccumulatedSec: 15 + 0 + 584, // 599s banked across s1 & s3
    focusResumedAt: t0 + 100_000,
    subtasks: [
      { id: 's1', title: 'xccscs', completed: false, plannedMinutes: 47, actualMinutes: 0.6, focusAccumulatedSec: 15 },
      { id: 's2', title: 'czccvsc', completed: false, plannedMinutes: 80, focusAccumulatedSec: 0, focusResumedAt: t0 + 100_000 },
      { id: 's3', title: 'cccvvvvvvv', completed: false, plannedMinutes: 79, focusAccumulatedSec: 584 },
    ],
  };
  const now = t0 + 140_000; // 40s running on s2

  // 1) New manual edit (+41m on s2) applies directly to s2's independent focus timer
  const with41 = adjustTaskFocusForManualMinutesDelta(
    {
      ...bgddBase,
      subtasks: bgddBase.subtasks!.map((s) => (s.id === 's2' ? { ...s, actualMinutes: 41 } : s)),
    },
    41,
    now,
    's2'
  );
  assert.equal(with41.subtasks?.[1]?.focusAccumulatedSec, 2460);
  assert.equal(with41.focusAccumulatedSec, 599 + 2460);
  assert.equal(computeStudyTaskTimings(with41, now).focusedSec, 599 + 2460 + 40);
  const bNew = computeSubtaskFocusBreakdown(with41, now, 's2');
  const s2New = bNew.items.find((i) => i.id === 's2')!;
  assert.equal(s2New.focusSec, 2500); // 41:40!
  assert.equal(s2New.remainingSec, 4800 - 2500); // 38m 20s left of 80m!

  // 2) Already-corrupted saved task (old buggy code added +41m ONLY to task.focusAccumulatedSec)
  const orphaned: StudyTask = {
    ...bgddBase,
    focusAccumulatedSec: 599 + 2460,
    subtasks: bgddBase.subtasks!.map((s) => (s.id === 's2' ? { ...s, actualMinutes: 41 } : s)),
  };
  assert.equal(computeStudyTaskTimings(orphaned, now).focusedSec, 599 + 2460 + 40);
  const bOrphan = computeSubtaskFocusBreakdown(orphaned, now, 's2');
  assert.equal(bOrphan.items.find((i) => i.id === 's2')!.focusSec, 2500);
  assert.equal(bOrphan.items.find((i) => i.id === 's2')!.remainingSec, 4800 - 2500);
  // Pause permanently saves recovered +41m onto s2 instead of wiping it!
  const paused = pauseStudyTaskFocus(orphaned, now);
  assert.equal(paused.subtasks?.[1]?.focusAccumulatedSec, 2500);
  assert.equal(paused.focusAccumulatedSec, 599 + 2500);

  // 3) Even if orphanDelta was already wiped to 0, focusSec keeps ticking every second
  //    (NEVER freezes behind logged actualMinutes), while progressSec uses max(timer, logged)
  const wipedOrphan: StudyTask = {
    ...bgddBase,
    focusAccumulatedSec: 599,
    subtasks: bgddBase.subtasks!.map((s) => (s.id === 's2' ? { ...s, actualMinutes: 41 } : s)),
  };
  const bWiped = computeSubtaskFocusBreakdown(wipedOrphan, now, 's2');
  const bWipedNext = computeSubtaskFocusBreakdown(wipedOrphan, now + 5_000, 's2');
  assert.equal(bWiped.items.find((i) => i.id === 's2')!.focusSec, 40);
  assert.equal(bWipedNext.items.find((i) => i.id === 's2')!.focusSec, 45); // ticks live!
  assert.equal(bWiped.items.find((i) => i.id === 's2')!.progressSec, 2460); // 41:00
  assert.equal(bWiped.items.find((i) => i.id === 's2')!.remainingSec, 4800 - 2460); // 39 min left!
  assert.equal(computeStudyTaskTimings(wipedOrphan, now).focusedSec, 639);
  assert.equal(bWiped.totalFocusSec, 639);

  // 4) Subtask with 15s banked and 0.6m (36s) logged still ticks 15 -> 16 -> 17 (never stuck at 00:36)
  const s1Running: StudyTask = {
    ...bgddBase,
    focusResumedAt: now,
    subtasks: [
      { id: 's1', title: 'xccscs', completed: false, plannedMinutes: 47, actualMinutes: 0.6, focusAccumulatedSec: 15, focusResumedAt: now },
      { id: 's2', title: 'czccvsc', completed: false, plannedMinutes: 80, actualMinutes: 41, focusAccumulatedSec: 40 },
      { id: 's3', title: 'cccvvvvvvv', completed: false, plannedMinutes: 79, focusAccumulatedSec: 584 },
    ],
  };
  assert.equal(computeSubtaskFocusBreakdown(s1Running, now, 's1').items[0].focusSec, 15);
  assert.equal(computeSubtaskFocusBreakdown(s1Running, now + 1_000, 's1').items[0].focusSec, 16);
  assert.equal(computeSubtaskFocusBreakdown(s1Running, now + 2_000, 's1').items[0].focusSec, 17);
  assert.equal(computeSubtaskFocusBreakdown(s1Running, now + 2_000, 's1').items[0].progressSec, 36);

  // 5) resolveCurrentStopwatchSubtask picks the actively running subtask when no preference is set,
  //    while still honoring an explicit preferredSubtaskId override
  assert.equal(resolveCurrentStopwatchSubtask(bgddBase, null).subtask?.id, 's2');
  assert.equal(resolveCurrentStopwatchSubtask(s1Running, null).subtask?.id, 's1');
  assert.equal(resolveCurrentStopwatchSubtask(bgddBase, 's1').subtask?.id, 's1');

  // 6) Running task with independent timers but missing sub.focusResumedAt falls back to task.focusResumedAt
  const missingSubResumed: StudyTask = {
    ...bgddBase,
    focusResumedAt: now,
    subtasks: [
      { id: 's1', title: 'xccscs', completed: false, plannedMinutes: 47, focusAccumulatedSec: 15 },
      { id: 's2', title: 'czccvsc', completed: false, plannedMinutes: 80, focusAccumulatedSec: 40 },
    ],
  };
  assert.equal(computeStudyTaskTimings(missingSubResumed, now + 7_000).focusedSec, 62);
  assert.equal(computeSubtaskFocusBreakdown(missingSubResumed, now + 7_000, 's1').items[0].focusSec, 22);
  const pausedMissing = pauseStudyTaskFocus(missingSubResumed, now + 7_000);
  assert.equal(pausedMissing.focusAccumulatedSec, 62);
});















