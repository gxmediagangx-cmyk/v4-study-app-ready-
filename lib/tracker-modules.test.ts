import test from 'node:test';
import assert from 'node:assert/strict';

import * as dailyTracker from './daily-tracker.ts';
import * as trackerShared from './tracker-shared.ts';
import * as trackerCore from './tracker-core.ts';
import * as mistakesDomain from './mistakes-domain.ts';
import * as scheduleDomain from './schedule-domain.ts';
import * as otherStuffDomain from './other-stuff-domain.ts';
import * as achievementsDomain from './achievements-domain.ts';
import * as stopwatchLogsDomain from './stopwatch-logs-domain.ts';

test('daily-tracker barrel preserves identity parity with decomposed domain modules', () => {
  assert.equal(dailyTracker.LIMITS, trackerShared.LIMITS);
  assert.equal(dailyTracker.normalizeSubject, trackerShared.normalizeSubject);
  assert.equal(dailyTracker.sanitizeDailyState, trackerCore.sanitizeDailyState);
  assert.equal(dailyTracker.computeDaySummary, trackerCore.computeDaySummary);
  assert.equal(dailyTracker.continueStudyTaskFocus, trackerCore.continueStudyTaskFocus);
  assert.equal(dailyTracker.resetAllWatchTimers, trackerCore.resetAllWatchTimers);
  assert.equal(dailyTracker.sanitizeMistakeEntry, mistakesDomain.sanitizeMistakeEntry);
  assert.equal(dailyTracker.groupMistakesByDay, mistakesDomain.groupMistakesByDay);
  assert.equal(dailyTracker.sanitizeScheduleEvent, scheduleDomain.sanitizeScheduleEvent);
  assert.equal(dailyTracker.getEventsForDate, scheduleDomain.getEventsForDate);
  assert.equal(dailyTracker.sanitizeOtherStuffItem, otherStuffDomain.sanitizeOtherStuffItem);
  assert.equal(dailyTracker.buildOtherStuffFromScheduleEvent, otherStuffDomain.buildOtherStuffFromScheduleEvent);
  assert.equal(dailyTracker.computeAchievements, achievementsDomain.computeAchievements);
  assert.equal(dailyTracker.resolveEquippedAvatar, achievementsDomain.resolveEquippedAvatar);
  assert.equal(dailyTracker.sanitizeStopwatchLogEntry, stopwatchLogsDomain.sanitizeStopwatchLogEntry);
  assert.equal(dailyTracker.sanitizeStopwatchLogsList, stopwatchLogsDomain.sanitizeStopwatchLogsList);
  assert.equal(dailyTracker.groupStopwatchLogsByDay, stopwatchLogsDomain.groupStopwatchLogsByDay);
});

test('sanitizeMistakeEntry and groupMistakesByDay validate, normalize, and group entries', () => {
  assert.equal(mistakesDomain.sanitizeMistakeEntry(null), null);
  assert.equal(
    mistakesDomain.sanitizeMistakeEntry({ mistake: '   ', lesson: '', avoidRepeat: '  ' }),
    null
  );

  const fallbackKey = '2026-04-12';
  const cleaned = mistakesDomain.sanitizeMistakeEntry(
    {
      id: 'bad id!!',
      dateKey: 'not-a-date',
      category: 'unknown-category' as never,
      subject: 'General',
      mistake: '',
      lesson: 'Always solve 10 practice questions after reading.',
      avoidRepeat: 'Start exercises right away.',
      resolved: true,
      createdAtMs: 5000,
    },
    'mst_fallback',
    fallbackKey
  );

  assert.ok(cleaned);
  assert.equal(cleaned.id, 'badid');
  assert.equal(cleaned.dateKey, fallbackKey);
  assert.equal(cleaned.category, 'other');
  assert.equal(cleaned.subject, undefined);
  assert.equal(cleaned.mistake, 'Always solve 10 practice questions after reading.');
  assert.equal(cleaned.resolved, true);

  const list = mistakesDomain.sanitizeMistakesList(
    [
      { id: 'm1', dateKey: '2026-04-10', category: 'focus', mistake: 'Checked phone', createdAtMs: 100 },
      { id: 'm1', dateKey: '2026-04-10', category: 'focus', mistake: 'Duplicate id', createdAtMs: 200 },
      { id: 'm2', dateKey: '2026-04-12', category: 'studying', mistake: 'Passive reading', createdAtMs: 300 },
      { id: 'm3', dateKey: '2026-04-12', category: 'studying', mistake: 'Skipped review', createdAtMs: 400 },
    ],
    fallbackKey
  );

  assert.equal(list.length, 3);
  const groups = mistakesDomain.groupMistakesByDay(list);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].dateKey, '2026-04-12');
  assert.equal(groups[0].categoryCounts.studying, 2);
  assert.equal(groups[0].entries[0].id, 'm3');
  assert.equal(groups[1].dateKey, '2026-04-10');
});

test('sanitizeOtherStuffItem, sorting, and calendar event conversion respect limits', () => {
  assert.equal(otherStuffDomain.sanitizeOtherStuffItem({ title: '   ' }), null);

  const oversizedTitle = 'x'.repeat(trackerShared.LIMITS.MAX_TASK_TITLE_LEN + 50);
  const clamped = otherStuffDomain.sanitizeOtherStuffItem(
    {
      id: 'item_1',
      title: oversizedTitle,
      priority: 'invalid' as never,
      dateKey: 'invalid-date',
    },
    'fallback',
    '2026-04-12'
  );
  assert.ok(clamped);
  assert.equal(clamped.title.length, trackerShared.LIMITS.MAX_TASK_TITLE_LEN);
  assert.equal(clamped.priority, 'none');
  assert.equal(clamped.dateKey, '2026-04-12');

  const sorted = otherStuffDomain.sanitizeOtherStuffList(
    [
      { id: 'done_high', title: 'Done high', priority: 'high', completed: true, createdAtMs: 999 },
      { id: 'open_low', title: 'Open low', priority: 'low', completed: false, createdAtMs: 500 },
      { id: 'open_high', title: 'Open high', priority: 'high', completed: false, createdAtMs: 100 },
    ],
    '2026-04-12'
  );

  assert.deepEqual(
    sorted.map((item) => item.id),
    ['open_high', 'open_low', 'done_high']
  );

  const fromEvent = otherStuffDomain.buildOtherStuffFromScheduleEvent(
    {
      id: 'evt_bio',
      title: 'Biology Mock Review',
      subject: 'Biology',
      priority: 'medium',
      recurrence: 'once',
      dateKey: '2026-04-15',
      dayOfWeek: 3,
      startTime: '16:30',
      endTime: '18:00',
      note: 'Bring flashcards',
      updatedAtMs: 1000,
    },
    '2026-04-12',
    123456
  );

  assert.equal(fromEvent.fromCalendar, true);
  assert.equal(fromEvent.sourceCalendarEventId, 'evt_bio');
  assert.equal(fromEvent.dateKey, '2026-04-15');
  assert.equal(fromEvent.subject, 'Biology');
  assert.equal(fromEvent.description, 'Bring flashcards');
});

test('buildRuvoCodexSnapshot and sliceRuvoCodexSnapshot project every CodexReadScope cleanly', () => {
  const initialState = trackerCore.createInitialDailyState(new Date('2026-04-12T12:00:00'));
  const snapshot = dailyTracker.buildRuvoCodexSnapshot({
    dailyState: initialState,
    records: [],
    templates: [],
    scheduleEvents: [
      {
        id: 'evt_phys',
        title: 'Physics Lecture',
        subject: 'Physics',
        priority: 'high',
        recurrence: 'weekly',
        dayOfWeek: 0,
        startTime: '09:00',
        endTime: '10:30',
        updatedAtMs: 1000,
      },
    ],
    mistakes: [
      {
        id: 'mst_1',
        dateKey: '2026-04-12',
        category: 'exam-strategy',
        mistake: 'Skipped units check',
        lesson: 'Verify SI units first',
        avoidRepeat: 'Write units next to formula',
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
    ],
    otherStuff: [
      {
        id: 'oth_1',
        title: 'Buy notebook',
        completed: false,
        priority: 'low',
        dateKey: '2026-04-12',
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
    ],
    mistakeCoachSummaries: [
      {
        id: 'mcs_1',
        focus: 'all',
        language: 'both',
        title: 'Phone Drift Plan / خطة الموبايل',
        overview: 'Main repeat issue is phone checking.',
        dos: [{ category: 'Focus', text: 'Put phone outside the room' }],
        donts: [{ category: 'Focus', text: 'Keep social tabs closed' }],
        mistakesAnalyzed: 1,
        unresolvedCount: 1,
        dateRangeLabel: 'Apr 12, 2026',
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
    ],
    coachChecklistState: {
      pinnedSummaryId: 'mcs_1',
      dateKey: '2026-04-12',
      checkedIds: ['chk_1'],
    },
    studyViewPrefs: {
      subjectOrder: ['Arabic', 'Physics'],
      showBonusTasks: false,
    },
    selectedAvatarId: 'doom',
    exportedAtIso: '2026-04-12T10:00:00.000Z',
  });

  assert.equal(snapshot.readOnly, true);
  assert.equal(snapshot.activeDateKey, '2026-04-12');
  assert.equal(snapshot.mistakes.total, 1);
  assert.equal(snapshot.mistakeCoach.total, 1);
  assert.equal(snapshot.mistakeCoach.pinnedSummaryId, 'mcs_1');
  assert.equal(snapshot.mistakeCoach.summaries[0].language, 'both');
  assert.equal(snapshot.preferences.studyViewPrefs.showBonusTasks, false);
  assert.deepEqual(snapshot.preferences.studyViewPrefs.subjectOrder, ['Arabic', 'Physics']);
  assert.equal(snapshot.otherStuff.total, 1);
  assert.equal(snapshot.schedule.length, 1);
  assert.ok(snapshot.overview.achievements.totalCount > 0);
  assert.equal(snapshot.overview.achievements.unlockedCount, 0);

  const scopes: dailyTracker.CodexReadScope[] = [
    'all',
    'overview',
    'study',
    'schedule',
    'mistakes',
    'mistake_coach',
    'questions',
    'backlog',
    'stopwatch',
    'other_stuff',
    'history',
    'templates',
    'preferences',
  ];

  for (const scope of scopes) {
    const sliced = dailyTracker.sliceRuvoCodexSnapshot(snapshot, scope);
    assert.equal(sliced.scope, scope);
    assert.equal(sliced.readOnly, true);
    assert.equal(sliced.exportedAtIso, '2026-04-12T10:00:00.000Z');
  }

  const overviewSlice = dailyTracker.sliceRuvoCodexSnapshot(snapshot, 'overview');
  assert.equal(overviewSlice.mistakesCount, 1);
  assert.equal(overviewSlice.mistakeCoachCount, 1);
  assert.equal(overviewSlice.otherStuffCount, 1);
  assert.equal('schedule' in overviewSlice, false);

  const coachSlice = dailyTracker.sliceRuvoCodexSnapshot(snapshot, 'mistake_coach');
  assert.equal((coachSlice.mistakeCoach as { total: number }).total, 1);

  const allSlice = dailyTracker.sliceRuvoCodexSnapshot(snapshot, 'all');
  assert.equal((allSlice.mistakeCoach as { total: number }).total, 1);
  assert.ok('questions' in allSlice);
  assert.ok('backlog' in allSlice);
  assert.ok('stopwatch' in allSlice);
  assert.ok('preferences' in allSlice);
});
