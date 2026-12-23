import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COACH_READ_TOOLS,
  computeCrossAppSignals,
  executeCoachReadTool,
  formatCrossAppSignalsDigest,
  isValidCoachReadToolName,
} from './coach-intelligence.ts';
import {
  buildRuvoCodexSnapshot,
  createEmptySocialConnections,
  createInitialDailyState,
  type DailyRecord,
  type MistakeEntry,
} from './daily-tracker.ts';

function makeRecord(overrides: Partial<DailyRecord> & { id: string; dateKey: string }): DailyRecord {
  const basePrayers = { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: false };
  return {
    dayLabel: overrides.dateKey,
    studyCompleted: 3,
    studyTotal: 4,
    prayersCompleted: 4,
    prayersTotal: 5,
    physicalDone: true,
    videoDone: true,
    friendsTalkedDone: false,
    friendsTalkedCount: 2,
    friendsCalledDone: false,
    overallScore: 78,
    studyTasks: [],
    prayers: basePrayers,
    physicalNote: '',
    videoNote: '',
    friendsTalkedNote: '',
    friendsCalledNote: '',
    dayNote: '',
    archivedAtMs: 1000,
    ...overrides,
  };
}

function makeRichSnapshot() {
  const activeState = createInitialDailyState(new Date('2026-12-22T12:00:00'));
  activeState.dateKey = '2026-12-22';
  activeState.dayLabel = 'Tuesday, Dec 22';
  activeState.dayNote = 'Slept late and rushed Physics revision';
  activeState.studyTasks = [
    {
      id: 't1',
      title: 'Physics Electrostatics',
      subject: 'Physics',
      completed: false,
      plannedMinutes: 45,
      actualMinutes: 70,
      subtasks: [
        { id: 's1', title: 'Watch lecture', completed: true, plannedMinutes: 20, actualMinutes: 30 },
        { id: 's2', title: 'Solve problems', completed: false, plannedMinutes: 25, actualMinutes: 40 },
      ],
    },
    {
      id: 't2',
      title: 'Arabic Grammar',
      subject: 'Arabic',
      completed: true,
      plannedMinutes: 30,
      actualMinutes: 25,
      subtasks: [],
    },
  ];
  activeState.socialConnections = createEmptySocialConnections();

  const records: DailyRecord[] = [
    makeRecord({
      id: 'r1',
      dateKey: '2026-12-15',
      overallScore: 88,
      prayersCompleted: 5,
      physicalDone: true,
      videoDone: true,
      studyCompleted: 4,
      studyTotal: 4,
      dayNote: 'Great energy morning',
    }),
    makeRecord({
      id: 'r2',
      dateKey: '2026-12-16', // Wednesday
      overallScore: 52,
      prayersCompleted: 2,
      physicalDone: false,
      videoDone: false,
      studyCompleted: 1,
      studyTotal: 4,
      dayNote: 'Too many lessons, felt exhausted',
      studyTasks: [
        { id: 'rt1', title: 'Long Chemistry marathon', subject: 'Chemistry', completed: false, plannedMinutes: 40, actualMinutes: 65 },
      ],
    }),
    makeRecord({
      id: 'r3',
      dateKey: '2026-12-19',
      overallScore: 82,
      prayersCompleted: 4,
      physicalDone: true,
      videoDone: true,
      studyCompleted: 3,
      studyTotal: 4,
    }),
    makeRecord({
      id: 'r4',
      dateKey: '2026-12-20',
      overallScore: 48,
      prayersCompleted: 1,
      physicalDone: false,
      videoDone: false,
      studyCompleted: 1,
      studyTotal: 5,
      dayNote: 'Phone took over the evening',
    }),
  ];

  // Include 95 mistakes to confirm search_mistakes has NO 80-item cutoff!
  const mistakes: MistakeEntry[] = [
    {
      id: 'm_phys_1',
      dateKey: '2026-12-22',
      category: 'focus',
      subject: 'Physics',
      mistake: 'مسكت الموبايل وسط الشرح',
      lesson: 'Phone breaks focus fast',
      avoidRepeat: 'Put phone outside room',
      resolved: false,
      createdAtMs: 5000,
      updatedAtMs: 5000,
    },
    {
      id: 'm_wed_1',
      dateKey: '2026-12-16',
      category: 'time-management',
      subject: 'Physics',
      mistake: 'Rushed through problems after long lesson day',
      lesson: 'Shorten review blocks on heavy days',
      avoidRepeat: 'Split into 30m chunks',
      resolved: false,
      createdAtMs: 4000,
      updatedAtMs: 4000,
    },
    {
      id: 'm_wed_2',
      dateKey: '2026-12-16',
      category: 'exam-strategy',
      subject: 'Chemistry',
      mistake: 'Forgot units on final step',
      lesson: 'Check units before boxing answer',
      avoidRepeat: 'Write SI units first',
      resolved: false,
      createdAtMs: 3900,
      updatedAtMs: 3900,
    },
    {
      id: 'm_sun_1',
      dateKey: '2026-12-20',
      category: 'focus',
      subject: 'Physics',
      mistake: 'Scrolled YouTube for 25 minutes',
      lesson: 'Keep browser tabs clean',
      avoidRepeat: 'Close browser before solving',
      resolved: false,
      createdAtMs: 3000,
      updatedAtMs: 3000,
    },
    {
      id: 'm_sun_2',
      dateKey: '2026-12-20',
      category: 'planning',
      subject: 'Arabic',
      mistake: 'Started late without task order',
      lesson: 'Write first step earlier',
      avoidRepeat: 'Pick first task the night before',
      resolved: true,
      createdAtMs: 2900,
      updatedAtMs: 2900,
    },
  ];

  // Add 90 older mistakes (oldest one holds a unique searchable needle past index 80)
  for (let i = 0; i < 90; i++) {
    mistakes.push({
      id: `m_old_${i}`,
      dateKey: '2026-12-01',
      category: 'studying',
      subject: 'Mathematics',
      mistake: i === 89 ? 'Rare needle mistake past eighty cutoff' : `Older study slip ${i}`,
      lesson: 'Review worked example',
      avoidRepeat: 'Re-solve cold',
      resolved: true,
      createdAtMs: 1000 + i,
      updatedAtMs: 1000 + i,
    });
  }

  return buildRuvoCodexSnapshot({
    dailyState: activeState,
    records,
    templates: [],
    scheduleEvents: [
      {
        id: 'ev1',
        title: 'Physics Lecture',
        subject: 'Physics',
        recurrence: 'weekly',
        dayOfWeek: 3, // Wednesday
        startTime: '14:00',
        endTime: '16:00',
        priority: 'high',
        updatedAtMs: 1000,
      },
      {
        id: 'ev2',
        title: 'Chemistry Lab',
        subject: 'Chemistry',
        recurrence: 'weekly',
        dayOfWeek: 3, // Wednesday
        startTime: '17:00',
        endTime: '19:00',
        priority: 'high',
        updatedAtMs: 1000,
      },
    ],
    mistakes,
    otherStuff: [],
    backlogJobs: [
      {
        id: 'bj1',
        subject: 'Physics',
        lessonNumber: 'Lesson 4',
        title: 'Catch up Electrostatics sheet',
        status: 'in-progress',
        priority: 'exam-bound',
        targetDateKey: '2026-12-20', // overdue relative to 2026-12-22
        estimatedMinutes: 90,
        steps: [
          { id: 'bs1', title: 'Read summary', source: 'custom', completed: true, isBonus: false, order: 0 },
          { id: 'bs2', title: 'Solve sheet', source: 'custom', completed: false, isBonus: false, order: 1 },
        ],
        order: 0,
        linkedStudyDates: [],
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
    ],
    questionMissions: [
      {
        id: 'qm1',
        title: 'Teacher Q&A Batch',
        dateKey: '2026-12-21',
        waves: [
          {
            id: 'w1',
            subject: 'Physics',
            targetCount: 10,
            sentCount: 6,
            answeredCount: 2,
            notes: [{ id: 'n1', text: 'Ask about Gauss law sign', status: 'pending' }],
          },
        ],
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
    ],
    stopwatchLogs: [
      {
        id: 'sw1',
        dateKey: '2026-12-22',
        recordedAtMs: 5000,
        action: 'save-stop',
        taskId: 't1',
        taskTitle: 'Physics Electrostatics',
        subject: 'Physics',
        focusedSec: 4200, // 70 min (marathon!)
        elapsedSec: 4500,
      },
      {
        id: 'sw2',
        dateKey: '2026-12-15',
        recordedAtMs: 4000,
        action: 'finish-task',
        taskId: 't2',
        taskTitle: 'Arabic Reading',
        subject: 'Arabic',
        focusedSec: 1800, // 30 min (normal)
        elapsedSec: 1800,
      },
    ],
    mistakeCoachSummaries: [
      {
        id: 'mcs_1',
        focus: 'all',
        language: 'both',
        title: 'Phone & Heavy Wednesday Plan',
        overview: 'Mistakes cluster on heavy days and long blocks.',
        coreInsight: 'Overlong sessions trigger rushing and phone drift.',
        dos: [{ category: 'Focus', text: 'Put phone away' }],
        donts: [{ category: 'Time', text: 'Avoid 70-min blocks' }],
        dailyChecklist: [
          {
            id: 'chk_1',
            title: 'Keep phone outside',
            when: 'Before starting',
            category: 'Focus',
            triggerPattern: 'Phone drift',
            riskLevel: 'high',
            evidence: 'Repeated across days',
          },
        ],
        mistakesAnalyzed: 5,
        unresolvedCount: 4,
        dateRangeLabel: 'Dec 15 – Dec 22, 2026',
        createdAtMs: 5000,
        updatedAtMs: 5000,
      },
    ],
    coachChecklistState: {
      pinnedSummaryId: 'mcs_1',
      dateKey: '2026-12-22',
      checkedIds: ['chk_1'],
    },
    exportedAtIso: '2026-12-22T12:00:00.000Z',
  });
}

test('computeCrossAppSignals correlates habits, marathon timers, schedule load, backlog, and day notes accurately', () => {
  const snapshot = makeRichSnapshot();
  const signals = computeCrossAppSignals(snapshot);

  assert.equal(signals.overview.archivedDaysCount, 4);
  assert.equal(signals.overview.totalMistakes, 95);
  assert.equal(signals.overview.unresolvedMistakes, 4);
  assert.equal(signals.backlog.openCount, 1);
  assert.equal(signals.backlog.examBoundCount, 1);
  assert.equal(signals.backlog.overdueCount, 1);
  assert.equal(signals.questions.activeMissions, 1);
  assert.equal(signals.questions.remainingQuestions, 8);
  assert.equal(signals.questions.waitingQuestions, 4);

  // Habits vs mistakes: low habit days (Dec 16 + Dec 20 = 4 mistakes / 2 days = 2.0/day) vs strong (Dec 15 + Dec 19 = 0/2 = 0/day)
  assert.equal(signals.habitsVsMistakes.lowHabitDays.days, 2);
  assert.equal(signals.habitsVsMistakes.lowHabitDays.mistakesPerDay, 2);
  assert.equal(signals.habitsVsMistakes.strongHabitDays.days, 2);
  assert.equal(signals.habitsVsMistakes.strongHabitDays.mistakesPerDay, 0);

  // Timer stats: 70m marathon + 30m normal => avg 50m, 1 marathon
  assert.equal(signals.timers.stopwatchSessionsCount, 2);
  assert.equal(signals.timers.avgFocusedMin, 50);
  assert.equal(signals.timers.longestSessionMin, 70);
  assert.equal(signals.timers.marathonSessionsCount, 1);
  assert.equal(signals.timers.overTimeTasksCount, 2); // Physics (70 > 45) & Chem (65 > 40)
  assert.equal(signals.timers.avgOvershootMin, 25);

  // Wednesday schedule load matches 2 weekly lessons + 2 logged mistakes
  const wed = signals.scheduleLoad.find((d) => d.weekday === 'Wednesday');
  assert.ok(wed);
  assert.equal(wed.lessonsCount, 2);
  assert.equal(wed.mistakesTotal, 2);

  // Physics has highest combined pressure (open mistakes + exam-bound backlog + open questions)
  assert.equal(signals.subjectPressure[0].subject, 'Physics');
  assert.ok(signals.dayNotesWithMistakes.length >= 2);
  assert.ok(signals.keyFindings.length >= 3);

  const digest = formatCrossAppSignalsDigest(signals);
  assert.match(digest, /Physics/);
  assert.match(digest, /low-habit days/i);
});

test('computeCrossAppSignals handles completely empty workspace safely with zero NaN', () => {
  const empty = buildRuvoCodexSnapshot({
    dailyState: createInitialDailyState(new Date('2026-12-22T12:00:00')),
    records: [],
    templates: [],
    scheduleEvents: [],
    mistakes: [],
    otherStuff: [],
  });
  const signals = computeCrossAppSignals(empty);
  assert.equal(signals.overview.totalMistakes, 0);
  assert.equal(signals.timers.avgFocusedMin, 0);
  assert.equal(signals.habitsVsMistakes.lowHabitDays.mistakesPerDay, 0);
  assert.equal(signals.subjectPressure.length, 0);
  assert.equal(Number.isNaN(signals.overview.avgScore), false);
});

test('all 8 read-only coach tools execute accurately including Arabic search and >80-item lookup', () => {
  const snapshot = makeRichSnapshot();
  assert.equal(COACH_READ_TOOLS.length, 8);
  assert.equal(isValidCoachReadToolName('search_mistakes'), true);
  assert.equal(isValidCoachReadToolName('delete_everything'), false);

  // Arabic search works
  const arRes = executeCoachReadTool(snapshot, 'search_mistakes', { query: 'الموبايل' });
  assert.equal(arRes.totalMatched, 1);

  // Searches past the old 80-item limit!
  const needleRes = executeCoachReadTool(snapshot, 'search_mistakes', { query: 'rare needle mistake' });
  assert.equal(needleRes.totalMatched, 1);

  // Day details for today and archived day and missing day
  const todayRes = executeCoachReadTool(snapshot, 'get_day_details', {});
  assert.equal(todayRes.isToday, true);
  assert.equal(todayRes.dayNote, 'Slept late and rushed Physics revision');
  const wedRes = executeCoachReadTool(snapshot, 'get_day_details', { dateKey: '2026-12-16' });
  assert.equal(wedRes.overallScore, 52);
  assert.equal((wedRes.mistakes as unknown[]).length, 2);
  const missRes = executeCoachReadTool(snapshot, 'get_day_details', { dateKey: '2025-01-01' });
  assert.equal(missRes.found, false);

  // Schedule overview
  const schedRes = executeCoachReadTool(snapshot, 'get_schedule_overview', {});
  assert.equal(schedRes.totalEvents, 2);

  // Study and timers
  const studyRes = executeCoachReadTool(snapshot, 'get_study_and_timers', {});
  assert.equal((studyRes.todayTasks as unknown[]).length, 2);

  // Backlog and questions filtered by subject
  const bqRes = executeCoachReadTool(snapshot, 'get_backlog_and_questions', { subject: 'Physics' });
  assert.equal(bqRes.openBacklogTotal, 1);
  assert.equal(bqRes.activeQuestionMissionsTotal, 1);

  // Compare two periods
  const cmpRes = executeCoachReadTool(snapshot, 'compare_periods', {
    fromA: '2026-12-15',
    toA: '2026-12-16',
    fromB: '2026-12-19',
    toB: '2026-12-22',
  });
  assert.equal((cmpRes.periodA as { daysLogged: number }).daysLogged, 2);
  assert.equal((cmpRes.periodB as { daysLogged: number }).daysLogged, 3); // Dec 19, 20 + active Dec 22

  // Saved summaries
  const sumRes = executeCoachReadTool(snapshot, 'get_saved_summaries', {});
  assert.equal(sumRes.totalSummaries, 1);
  assert.equal(sumRes.pinnedSummaryId, 'mcs_1');
  assert.equal(sumRes.checkedTodayCount, 1);

  // Cross-app insights & unknown tool guard
  const insightRes = executeCoachReadTool(snapshot, 'get_cross_app_insights', {});
  assert.ok(Array.isArray(insightRes.keyFindings));
  const unknownRes = executeCoachReadTool(snapshot, 'bad_tool', {});
  assert.ok(typeof unknownRes.error === 'string');
});

test('runtime helpers sanitize depth, format plain tool labels, truncate safely, and trim huge snapshots', async () => {
  const {
    buildCompactCoachSnapshot,
    formatToolTraceForUi,
    sanitizeCoachReasoningDepth,
    serializeToolResultSafely,
  } = await import('./coach-intelligence.ts');

  assert.equal(sanitizeCoachReasoningDepth('deep'), 'deep');
  assert.equal(sanitizeCoachReasoningDepth('fast'), 'fast');
  assert.equal(sanitizeCoachReasoningDepth('invalid'), 'fast');

  const trace1 = formatToolTraceForUi('search_mistakes', { query: 'الموبايل', subject: 'Physics', unresolvedOnly: true });
  assert.equal(trace1.label, 'Searched all mistakes');
  assert.match(trace1.detail ?? '', /Physics/);
  assert.match(trace1.detail ?? '', /open only/);

  const trace2 = formatToolTraceForUi('get_day_details', { dateKey: '2026-12-16' });
  assert.equal(trace2.label, 'Checked day log');
  assert.equal(trace2.detail, '2026-12-16');

  const big = {
    totalMatched: 50,
    entries: Array.from({ length: 50 }, (_, i) => ({ id: `e${i}`, text: 'x'.repeat(400) })),
  };
  const serialized = serializeToolResultSafely(big, 3000);
  assert.ok(serialized.length <= 3000);
  const parsed = JSON.parse(serialized) as { truncated?: boolean };
  assert.equal(parsed.truncated, true);

  const rich = makeRichSnapshot();
  rich.history.records = Array.from({ length: 120 }, (_, i) => {
    const month = Math.floor(i / 30) + 1;
    const day = (i % 28) + 1;
    return makeRecord({
      id: `rec_${i}`,
      dateKey: `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    });
  });
  const compact = buildCompactCoachSnapshot(rich);
  assert.equal(compact.history.records.length, 90);
  assert.equal(compact.history.records[0].dateKey, '2026-04-28');
  assert.ok(compact.history.records[0].dateKey >= compact.history.records[89].dateKey);
  assert.equal(compact.mistakes.entries.length, 95); // Never drops mistakes!
});

