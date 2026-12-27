import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COACH_READ_TOOLS,
  computeCrossAppSignals,
  executeCoachReadTool,
  formatCrossAppSignalsDigest,
  formatToolTraceForUi,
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
        note: 'Bring Electrostatics booklet',
        overrides: {
          '2026-12-23': { startTime: '15:30', endTime: '17:30' },
        },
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
  // 0-mistake day note (2026-12-15: "Great energy morning") must be included in recentDayNotes!
  assert.ok(signals.recentDayNotes.some((d) => d.dateKey === '2026-12-15' && d.mistakesCount === 0));
  assert.equal(signals.scheduleEvents.length, 2);
  assert.ok(signals.keyFindings.length >= 3);

  const digest = formatCrossAppSignalsDigest(signals);
  assert.match(digest, /Physics/);
  assert.match(digest, /low-habit days/i);
  assert.match(digest, /Bring Electrostatics booklet/);
  assert.match(digest, /2026-12-23 moved to 15:30-17:30/);
  assert.match(digest, /Great energy morning/);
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

test('all 22 read-only coach tools execute accurately including Arabic search, day notes, schedule overrides, and >80-item lookup', () => {
  const snapshot = makeRichSnapshot();
  assert.equal(COACH_READ_TOOLS.length, 22);
  assert.equal(isValidCoachReadToolName('search_mistakes'), true);
  assert.equal(isValidCoachReadToolName('search_day_notes'), true);
  assert.equal(isValidCoachReadToolName('analyze_mistake_clusters'), true);
  assert.equal(isValidCoachReadToolName('get_weekly_report_card'), true);
  assert.equal(isValidCoachReadToolName('get_personal_routines_and_todos'), true);
  assert.equal(isValidCoachReadToolName('get_exam_readiness_pace'), true);
  assert.equal(isValidCoachReadToolName('audit_past_advice'), true);
  assert.equal(isValidCoachReadToolName('search_past_coach_chats'), true);
  assert.equal(isValidCoachReadToolName('analyze_focus_splits'), true);
  assert.equal(isValidCoachReadToolName('audit_reflection_loop_gaps'), true);
  assert.equal(isValidCoachReadToolName('delete_everything'), false);

  // Arabic search works
  const arRes = executeCoachReadTool(snapshot, 'search_mistakes', { query: 'الموبايل' });
  assert.equal(arRes.totalMatched, 1);

  // search_day_notes finds 0-mistake day notes, today's live note, and supports date range
  const allNotes = executeCoachReadTool(snapshot, 'search_day_notes', {});
  assert.equal(allNotes.totalNotesInLog, 4);
  const zeroMistakeNote = executeCoachReadTool(snapshot, 'search_day_notes', { query: 'Great energy' });
  assert.equal(zeroMistakeNote.totalMatched, 1);
  const rangeNotes = executeCoachReadTool(snapshot, 'search_day_notes', {
    dateFrom: '2026-12-16',
    dateTo: '2026-12-20',
  });
  assert.equal(rangeNotes.totalMatched, 2);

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

  // Schedule overview includes event note & overrides
  const schedRes = executeCoachReadTool(snapshot, 'get_schedule_overview', {});
  assert.equal(schedRes.totalEvents, 2);
  const schedEvents = schedRes.events as Array<{ note: string | null; overrides: Record<string, unknown> | null }>;
  assert.equal(schedEvents[0].note, 'Bring Electrostatics booklet');
  assert.ok(schedEvents[0].overrides && '2026-12-23' in schedEvents[0].overrides);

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
    getCoachReasoningTier,
    sanitizeCoachReasoningDepth,
    serializeToolResultSafely,
  } = await import('./coach-intelligence.ts');

  assert.equal(sanitizeCoachReasoningDepth('deep'), 'high');
  assert.equal(sanitizeCoachReasoningDepth('high'), 'high');
  assert.equal(sanitizeCoachReasoningDepth('xhigh'), 'xhigh');
  assert.equal(sanitizeCoachReasoningDepth('ultra'), 'ultra');
  assert.equal(sanitizeCoachReasoningDepth('fast'), 'fast');
  assert.equal(sanitizeCoachReasoningDepth('invalid'), 'fast');

  assert.equal(getCoachReasoningTier('fast').thinkingLevel, 'medium');
  assert.equal(getCoachReasoningTier('high').maxToolHops, 6);
  assert.equal(getCoachReasoningTier('xhigh').thinkingLevel, 'xhigh');
  assert.equal(getCoachReasoningTier('ultra').enableCriticPass, true);
  assert.equal(getCoachReasoningTier('ultra').maxToolHops, 12);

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
  rich.history.records = Array.from({ length: 400 }, (_, i) => {
    const dt = new Date(Date.UTC(2025, 10, 1 + i));
    const dateKey = dt.toISOString().slice(0, 10);
    return makeRecord({
      id: `rec_${i}`,
      dateKey,
      dayNote: `Day note ${i} عربي`,
      studyTasks: [{ id: `t_${i}`, title: 'Task', completed: true }],
    });
  });
  const compact = buildCompactCoachSnapshot(rich);
  assert.equal(compact.history.records.length, 365);
  assert.ok(compact.history.records[0].dateKey >= compact.history.records[364].dateKey);
  // Preserves dayNote across all 365 retained records while trimming studyTasks older than 90 days
  assert.ok(compact.history.records[364].dayNote.includes('عربي'));
  assert.equal(compact.history.records[89].studyTasks.length, 1);
  assert.equal(compact.history.records[90].studyTasks.length, 0);
  assert.equal(compact.mistakes.entries.length, 95); // Never drops mistakes!
});

test('long English/Arabic daily notes past 12k chars are preserved in digest and search_day_notes', () => {
  const snapshot = makeRichSnapshot();
  const longNote = 'النهارده ذاكرت فيزياء وكيمياء وكنت مبسوط جدا بالتقدم. '.repeat(280); // ~14,840 chars
  snapshot.overview.dayNote = longNote;
  const signals = computeCrossAppSignals(snapshot);
  const todayEntry = signals.recentDayNotes.find((d) => d.isToday);
  assert.ok(todayEntry);
  assert.ok(todayEntry.dayNote.length > 2000, 'Must preserve long note in signals');

  const toolRes = executeCoachReadTool(snapshot, 'search_day_notes', { query: 'فيزياء' });
  assert.equal(toolRes.totalMatched, 1);
  const first = (toolRes.entries as Array<{ dayNote: string }>)[0];
  assert.equal(first.dayNote, longNote.trim());
  assert.ok(first.dayNote.length > 12000, 'Must not truncate at 12,000 chars');
});

test('all 7 new analytical coach tools return grounded diagnostic metrics', () => {
  const snapshot = makeRichSnapshot();

  // 1) analyze_mistake_clusters
  const clusters = executeCoachReadTool(snapshot, 'analyze_mistake_clusters', {
    subject: 'Physics',
    unresolvedOnly: true,
  });
  assert.equal(clusters.totalMistakesScanned, 3);
  assert.ok((clusters.totalClusters as number) >= 1);
  assert.ok(Array.isArray(clusters.clusters));

  // 2) detect_streaks_and_slumps
  const streaks = executeCoachReadTool(snapshot, 'detect_streaks_and_slumps', {
    lookbackDays: 30,
  });
  assert.equal(streaks.daysAnalyzed, 4);
  assert.equal(streaks.slumpDaysBelow50, 1); // Dec 20 (score 48)
  assert.equal(streaks.bestStrongStreak70Plus, 1);
  assert.ok(streaks.preSlumpWarnings !== null);

  // 3) get_time_budget_forecast with runtime clock & memory
  const forecast = executeCoachReadTool(
    snapshot,
    'get_time_budget_forecast',
    {},
    {
      clientClock: {
        dateKey: '2026-12-22',
        weekday: 'Tuesday',
        time24: '18:00',
        time12: '6:00 PM',
        timezone: 'Africa/Cairo',
        period: 'evening',
        hoursLeftToday: 6,
        targetBedtime: '23:00',
        hoursUntilBedtime: 5,
      },
      memory: {
        rulesThatWorked: [{ id: 'r1', text: 'Phone in hallway', createdAtMs: 1 }],
        activePromises: [
          { id: 'p1', text: 'Finish Gauss sheet', targetDateKey: '2026-12-20', done: false, createdAtMs: 1 },
        ],
        examDates: [
          { id: 'e1', subject: 'Physics', title: 'Electrostatics Quiz', dateKey: '2026-12-25' },
        ],
        toughSubjects: ['Physics'],
        notes: '',
        targetBedtime: '23:00',
        updatedAtMs: 1,
      },
    }
  );
  assert.equal(forecast.availableMinutesBeforeBedtime, 300);
  assert.equal(forecast.urgentBacklogCount, 1);
  assert.equal(forecast.capacityVerdict, 'under_capacity');

  // 4) find_blind_spots_and_contradictions detects overdue promise & repeat-after-note
  const blindSpots = executeCoachReadTool(
    snapshot,
    'find_blind_spots_and_contradictions',
    {},
    {
      memory: {
        rulesThatWorked: [],
        activePromises: [
          { id: 'p1', text: 'Finish Gauss sheet', targetDateKey: '2026-12-20', done: false, createdAtMs: 1 },
        ],
        examDates: [],
        toughSubjects: [],
        notes: '',
        updatedAtMs: 1,
      },
    }
  );
  assert.ok((blindSpots.totalContradictionsFound as number) >= 2);
  const findings = blindSpots.findings as Array<{ type: string }>;
  assert.ok(findings.some((f) => f.type === 'overdue_promise'));
  assert.ok(findings.some((f) => f.type === 'repeat_after_written_warning'));

  // 5) get_subject_deep_dive
  const phys = executeCoachReadTool(
    snapshot,
    'get_subject_deep_dive',
    { subject: 'Physics' },
    {
      memory: {
        rulesThatWorked: [],
        activePromises: [],
        examDates: [
          { id: 'e1', subject: 'Physics', title: 'Electrostatics Quiz', dateKey: '2026-12-25' },
        ],
        toughSubjects: [],
        notes: '',
        updatedAtMs: 1,
      },
    }
  );
  assert.equal(phys.mistakesTotal, 3);
  assert.equal(phys.mistakesUnresolved, 3);
  assert.equal(phys.openBacklogCount, 1);
  assert.equal((phys.upcomingExams as unknown[]).length, 1);
  assert.ok((phys.dailyNoteMentions as unknown[]).length >= 1);

  const missingSubj = executeCoachReadTool(snapshot, 'get_subject_deep_dive', {});
  assert.ok(typeof missingSubj.error === 'string');

  // 6) get_task_accuracy_audit
  const audit = executeCoachReadTool(snapshot, 'get_task_accuracy_audit', {});
  assert.equal(audit.totalTimedTasksAudited, 3);
  assert.ok((audit.overallEstimationRatio as number) > 1);
  const physAudit = executeCoachReadTool(snapshot, 'get_task_accuracy_audit', { subject: 'Physics' });
  assert.equal(physAudit.totalTimedTasksAudited, 1);

  // 7) get_weekly_report_card
  const card = executeCoachReadTool(snapshot, 'get_weekly_report_card', {});
  assert.equal(card.activeDateKey, '2026-12-22');
  assert.equal(card.openBacklogCount, 1);
  assert.equal(card.overdueBacklogCount, 1);
  assert.equal(card.unfinishedQuestions, 8);
  assert.ok(typeof (card.last7Days as { avgScore: number }).avgScore === 'number');
  assert.ok(typeof (card.deltaLast7VsPrior7 as { avgScore: number }).avgScore === 'number');
});

test('find_blind_spots_and_contradictions scopes repeat-after-note checks by subject', () => {
  const activeState = createInitialDailyState(new Date('2026-12-22T12:00:00'));
  activeState.dateKey = '2026-12-22';
  const baseMistakes: MistakeEntry[] = [
    {
      id: 'm1',
      dateKey: '2026-12-10',
      category: 'studying',
      subject: 'Physics',
      mistake: 'Skipped derivations',
      lesson: 'Derive formulas first',
      avoidRepeat: 'Write steps before plugging numbers',
      resolved: false,
      createdAtMs: 1000,
      updatedAtMs: 1000,
    },
    {
      id: 'm2',
      dateKey: '2026-12-15',
      category: 'studying',
      subject: 'Arabic',
      mistake: 'Rushed grammar parsing',
      lesson: 'Read full sentence',
      avoidRepeat: 'Underline verb subject first',
      resolved: false,
      createdAtMs: 2000,
      updatedAtMs: 2000,
    },
  ];

  const distinctSubjectsSnap = buildRuvoCodexSnapshot({
    dailyState: activeState,
    records: [],
    templates: [],
    scheduleEvents: [],
    mistakes: baseMistakes,
    otherStuff: [],
  });
  const distinctRes = executeCoachReadTool(
    distinctSubjectsSnap,
    'find_blind_spots_and_contradictions',
    {}
  );
  const distinctFindings = distinctRes.findings as Array<{ type: string }>;
  assert.equal(
    distinctFindings.some((f) => f.type === 'repeat_after_written_warning'),
    false
  );

  // Repeating in the same subject (Physics -> Physics) MUST still trigger!
  const sameSubjectSnap = buildRuvoCodexSnapshot({
    dailyState: activeState,
    records: [],
    templates: [],
    scheduleEvents: [],
    mistakes: [
      ...baseMistakes,
      {
        id: 'm3',
        dateKey: '2026-12-18',
        category: 'studying',
        subject: 'Physics',
        mistake: 'Plugged numbers without deriving again',
        lesson: 'Still skipping derivation',
        avoidRepeat: '',
        resolved: false,
        createdAtMs: 3000,
        updatedAtMs: 3000,
      },
    ],
    otherStuff: [],
  });
  const sameRes = executeCoachReadTool(
    sameSubjectSnap,
    'find_blind_spots_and_contradictions',
    {}
  );
  const sameFindings = sameRes.findings as Array<{ type: string; evidence?: string }>;
  const repeatFinding = sameFindings.find((f) => f.type === 'repeat_after_written_warning');
  assert.ok(repeatFinding);
  assert.match(repeatFinding.evidence ?? '', /Physics/);
});

test('get_personal_routines_and_todos separates routines from one-off to-dos and honors openOnly', () => {
  const activeState = createInitialDailyState(new Date('2026-12-22T12:00:00'));
  const snapshot = buildRuvoCodexSnapshot({
    dailyState: activeState,
    records: [],
    templates: [],
    scheduleEvents: [],
    mistakes: [],
    otherStuff: [
      {
        id: 'os1',
        title: 'Morning stretch',
        completed: false,
        priority: 'high',
        dateKey: '2026-12-22',
        isRoutine: true,
        startTime: '07:30',
        endTime: '07:45',
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
      {
        id: 'os2',
        title: 'Vitamin D',
        completed: true,
        priority: 'medium',
        dateKey: '2026-12-22',
        isRoutine: true,
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
      {
        id: 'os3',
        title: 'Renew library card',
        completed: false,
        priority: 'low',
        dateKey: '2026-12-22',
        isRoutine: false,
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
    ],
    missionHistory: [{ dateKey: '2026-12-21', done: 3, total: 4, pct: 75 }],
  });

  const allRes = executeCoachReadTool(snapshot, 'get_personal_routines_and_todos', {});
  assert.equal(allRes.totalItems, 3);
  assert.equal(allRes.openRoutinesCount, 1);
  assert.equal(allRes.openTodosCount, 1);
  assert.equal(allRes.highPriorityOpenCount, 1);
  assert.equal((allRes.routines as unknown[]).length, 2);
  assert.equal((allRes.oneOffTodos as unknown[]).length, 1);
  assert.equal((allRes.timedOpenItems as unknown[]).length, 1);
  assert.deepEqual(allRes.recentRoutineHistory, [
    { dateKey: '2026-12-21', done: 3, total: 4, pct: 75 },
  ]);

  const openRes = executeCoachReadTool(snapshot, 'get_personal_routines_and_todos', {
    openOnly: true,
  });
  assert.equal((openRes.routines as unknown[]).length, 1);
  assert.equal((openRes.oneOffTodos as unknown[]).length, 1);
});

test('get_exam_readiness_pace calculates backlog pace and handles missing exams cleanly', () => {
  const snapshot = makeRichSnapshot();

  const noExams = executeCoachReadTool(snapshot, 'get_exam_readiness_pace', {}, {
    memory: {
      rulesThatWorked: [],
      activePromises: [],
      examDates: [],
      toughSubjects: [],
      notes: '',
      updatedAtMs: 1000,
    },
  });
  assert.equal(noExams.upcomingExamsCount, 0);
  assert.deepEqual(noExams.exams, []);

  const withExams = executeCoachReadTool(
    snapshot,
    'get_exam_readiness_pace',
    {},
    {
      memory: {
        rulesThatWorked: [],
        activePromises: [],
        toughSubjects: [],
        notes: '',
        updatedAtMs: 1000,
        examDates: [
          {
            id: 'ex1',
            title: 'Physics Midterm',
            subject: 'Physics',
            dateKey: '2026-12-24',
          },
          {
            id: 'ex2',
            title: 'Old Quiz',
            subject: 'Math',
            dateKey: '2026-12-10',
          },
        ],
      },
    }
  );
  assert.equal(withExams.upcomingExamsCount, 1);
  const rows = withExams.exams as Array<{
    subject: string;
    daysLeft: number;
    openBacklogJobs: number;
    examBoundJobs: number;
    readinessStatus: string;
  }>;
  assert.equal(rows[0].subject, 'Physics');
  assert.equal(rows[0].daysLeft, 2);
  assert.equal(rows[0].openBacklogJobs, 1);
  assert.equal(rows[0].examBoundJobs, 1);
  assert.ok(['tight', 'critical'].includes(rows[0].readinessStatus));

  const filteredMiss = executeCoachReadTool(
    snapshot,
    'get_exam_readiness_pace',
    { subject: 'Biology' },
    {
      memory: {
        rulesThatWorked: [],
        activePromises: [],
        toughSubjects: [],
        notes: '',
        updatedAtMs: 1000,
        examDates: [
          {
            id: 'ex1',
            title: 'Physics Midterm',
            subject: 'Physics',
            dateKey: '2026-12-24',
          },
        ],
      },
    }
  );
  assert.equal(filteredMiss.upcomingExamsCount, 0);
});

test('audit_past_advice distinguishes held vs repeated avoid-repeat notes and scores promises', () => {
  const activeState = createInitialDailyState(new Date('2026-12-22T12:00:00'));
  const snapshot = buildRuvoCodexSnapshot({
    dailyState: activeState,
    records: [],
    templates: [],
    scheduleEvents: [],
    mistakes: [
      {
        id: 'm1',
        dateKey: '2026-12-10',
        category: 'studying',
        subject: 'Physics',
        mistake: 'Skipped derivation',
        lesson: 'Derive first',
        avoidRepeat: 'Write formula first',
        resolved: false,
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
      {
        id: 'm2',
        dateKey: '2026-12-15',
        category: 'studying',
        subject: 'Physics',
        mistake: 'Skipped derivation again',
        lesson: 'Use checklist',
        avoidRepeat: '',
        resolved: false,
        createdAtMs: 2000,
        updatedAtMs: 2000,
      },
      {
        id: 'm3',
        dateKey: '2026-12-12',
        category: 'focus',
        subject: 'Arabic',
        mistake: 'Checked phone',
        lesson: 'Keep phone away',
        avoidRepeat: 'Put phone in drawer',
        resolved: true,
        createdAtMs: 1500,
        updatedAtMs: 1500,
      },
    ],
    otherStuff: [],
  });

  const audit = executeCoachReadTool(
    snapshot,
    'audit_past_advice',
    {},
    {
      memory: {
        toughSubjects: [],
        notes: '',
        updatedAtMs: 2000,
        rulesThatWorked: [
          {
            id: 'r1',
            text: 'No phone before first block',
            createdAtMs: new Date('2026-12-11T10:00:00Z').getTime(),
          },
        ],
        activePromises: [
          {
            id: 'p1',
            text: 'Finish wave sheet',
            done: true,
            createdAtMs: 1000,
          },
          {
            id: 'p2',
            text: 'Sleep before midnight',
            targetDateKey: '2026-12-20',
            done: false,
            createdAtMs: 2000,
          },
        ],
        examDates: [],
      },
    }
  );

  assert.equal(audit.avoidNotesTotal, 2);
  assert.equal(audit.avoidNotesThatHeld, 1);
  assert.equal(audit.avoidNotesThatRepeated, 1);
  const scorecard = audit.promisesScorecard as {
    total: number;
    completed: number;
    open: number;
    overdue: number;
    completionRatePct: number;
  };
  assert.equal(scorecard.total, 2);
  assert.equal(scorecard.completed, 1);
  assert.equal(scorecard.open, 1);
  assert.equal(scorecard.overdue, 1);
  assert.equal(scorecard.completionRatePct, 50);
  assert.equal(audit.rulesCount, 1);
});

test('search_past_coach_chats searches English & Arabic threads, filters by workspace, and handles empty list', () => {
  const activeState = createInitialDailyState(new Date('2026-12-22T12:00:00'));
  const snapshot = buildRuvoCodexSnapshot({
    dailyState: activeState,
    records: [],
    templates: [],
    scheduleEvents: [],
    mistakes: [],
    otherStuff: [],
  });

  const emptyRes = executeCoachReadTool(snapshot, 'search_past_coach_chats', {}, { pastThreads: [] });
  assert.equal(emptyRes.totalThreadsAvailable, 0);
  assert.equal(emptyRes.totalMatched, 0);

  const pastThreads = [
    {
      id: 't1',
      workspace: 'chat' as const,
      title: 'خطة الفيزياء المسائية',
      messageCount: 2,
      updatedAtMs: 200000,
      messages: [
        { role: 'user' as const, text: 'أذاكر قوانين نيوتن إزاي النهارده؟', createdAtMs: 199000 },
        { role: 'assistant' as const, text: 'Start with 20 minutes of worked examples.', createdAtMs: 200000 },
      ],
    },
    {
      id: 't2',
      workspace: 'problem-solver' as const,
      title: 'Overrunning math blocks',
      messageCount: 2,
      updatedAtMs: 300000,
      messages: [
        { role: 'user' as const, text: 'My calculus blocks keep slipping past midnight', createdAtMs: 299000 },
        { role: 'assistant' as const, text: 'Cap each block at 35 minutes with a hard alarm.', createdAtMs: 300000 },
      ],
    },
  ];

  const arMatch = executeCoachReadTool(
    snapshot,
    'search_past_coach_chats',
    { query: 'نيوتن' },
    { pastThreads }
  );
  assert.equal(arMatch.totalMatched, 1);
  assert.equal((arMatch.threads as Array<{ id: string }>)[0].id, 't1');

  const wsMatch = executeCoachReadTool(
    snapshot,
    'search_past_coach_chats',
    { workspace: 'problem-solver' },
    { pastThreads }
  );
  assert.equal(wsMatch.totalMatched, 1);
  assert.equal((wsMatch.threads as Array<{ id: string }>)[0].id, 't2');
});

test('get_schedule_overview exposes event ids and empty backlog tools add external-paper cautions', () => {
  const activeState = createInitialDailyState(new Date('2026-12-22T12:00:00')); // Tuesday = 2
  const snapshot = buildRuvoCodexSnapshot({
    dailyState: activeState,
    records: [],
    templates: [],
    scheduleEvents: [
      {
        id: 'ev_phys_1',
        title: 'Physics Lecture',
        subject: 'Physics',
        recurrence: 'weekly',
        dayOfWeek: 2,
        dateKey: '',
        startTime: '17:00',
        endTime: '18:30',
        priority: 'high',
        note: '',
        updatedAtMs: 1000,
      },
    ],
    mistakes: [],
    otherStuff: [],
  });

  const sched = executeCoachReadTool(snapshot, 'get_schedule_overview', {});
  assert.equal((sched.todayOccurrences as Array<{ id: string }>)[0]?.id, 'ev_phys_1');
  assert.equal((sched.events as Array<{ id: string }>)[0]?.id, 'ev_phys_1');

  const bq = executeCoachReadTool(snapshot, 'get_backlog_and_questions', {});
  assert.equal(bq.openBacklogTotal, 0);
  assert.match(String(bq.externalPaperBacklogNote ?? ''), /external paper/i);

  const forecast = executeCoachReadTool(snapshot, 'get_time_budget_forecast', {});
  assert.equal(forecast.urgentBacklogCount, 0);
  assert.match(String(forecast.externalPaperBacklogNote ?? ''), /external paper/i);

  const exam = executeCoachReadTool(
    snapshot,
    'get_exam_readiness_pace',
    {},
    {
      memory: {
        toughSubjects: [],
        rulesThatWorked: [],
        activePromises: [],
        notes: '',
        updatedAtMs: 1000,
        examDates: [{ id: 'ex1', title: 'Chemistry Quiz', subject: 'Chemistry', dateKey: '2026-12-26' }],
      },
    }
  );
  const rows = exam.exams as Array<{ readinessStatus: string; backlogNote?: string }>;
  assert.equal(rows[0]?.readinessStatus, 'no_in_app_backlog');
  assert.match(rows[0]?.backlogNote ?? '', /external paper/i);
});

test('analyze_focus_splits detects opening-to-late decay, micro-splits, deduplication, and empty data', () => {
  const activeState = createInitialDailyState(new Date('2026-12-27T12:00:00'));
  activeState.studyTasks = [
    {
      id: 't_phys_decay',
      title: 'Physics Problems',
      subject: 'Physics',
      completed: false,
      timerStartedAt: 1_766_000_000_000,
      focusSplits: [1500, 900, 240], // 25m -> 15m -> 4m (1 micro split, 84% drop)
      focusSplitLabels: ['Warmup', 'Laws', 'Stopped early'],
    },
    {
      id: 't_chem_single',
      title: 'Chemistry Notes',
      subject: 'Chemistry',
      completed: false,
      timerStartedAt: 1_766_000_000_000,
      focusSplits: [600], // ignored by minSplits=2
    },
  ];
  const snapshot = buildRuvoCodexSnapshot({
    dailyState: activeState,
    records: [],
    templates: [],
    scheduleEvents: [],
    mistakes: [],
    otherStuff: [],
    stopwatchLogs: [
      // Duplicate of active task with shorter splits -> task version should win
      {
        id: 'sw_dup',
        dateKey: activeState.dateKey,
        recordedAtMs: 2000,
        action: 'split',
        taskId: 't_phys_decay',
        taskTitle: 'Physics Problems',
        subject: 'Physics',
        focusedSec: 1500,
        elapsedSec: 1500,
        splits: [1500],
      },
      {
        id: 'sw_math_micro',
        dateKey: '2026-12-26',
        recordedAtMs: 1500,
        action: 'save-stop',
        taskId: 't_math_1',
        taskTitle: 'Calculus Drills',
        subject: 'Mathematics',
        focusedSec: 1200,
        elapsedSec: 1200,
        splits: [900, 180, 120], // 2 micro splits
      },
    ],
  });

  const all = executeCoachReadTool(snapshot, 'analyze_focus_splits', {});
  assert.equal(all.splitSessionsCount, 2);
  assert.equal(all.totalSplitsCount, 6);
  assert.equal(all.microSplitCount, 3);
  assert.equal(all.microSplitRatePct, 50);
  assert.equal(all.rhythmPattern, 'sharp_decay');

  const physOnly = executeCoachReadTool(snapshot, 'analyze_focus_splits', { subject: 'physics' });
  assert.equal(physOnly.splitSessionsCount, 1);
  assert.equal(physOnly.openingToLateDropPct, 84);

  const emptySnapshot = buildRuvoCodexSnapshot({
    dailyState: createInitialDailyState(new Date('2026-12-27T12:00:00')),
    records: [],
    templates: [],
    scheduleEvents: [],
    mistakes: [],
    otherStuff: [],
  });
  const empty = executeCoachReadTool(emptySnapshot, 'analyze_focus_splits', {});
  assert.equal(empty.splitSessionsCount, 0);
  assert.equal(empty.rhythmPattern, 'insufficient_data');
});

test('audit_reflection_loop_gaps flags missing lessons/rules, vague EN/AR rules, and broken rules', () => {
  const snapshot = buildRuvoCodexSnapshot({
    dailyState: createInitialDailyState(new Date('2026-12-27T12:00:00')),
    records: [],
    templates: [],
    scheduleEvents: [],
    otherStuff: [],
    mistakes: [
      {
        id: 'm1',
        dateKey: '2026-12-20',
        category: 'focus',
        subject: 'Physics',
        mistake: 'Rushed through Newton problems',
        lesson: 'Slow down on free body diagrams',
        avoidRepeat: 'Solve 10 questions with a 15 min timer before closing Physics',
        resolved: false,
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
      {
        id: 'm2',
        dateKey: '2026-12-21',
        category: 'focus',
        subject: 'Physics',
        mistake: 'Checked phone mid-session again',
        lesson: 'Need phone away',
        avoidRepeat: 'Be careful',
        resolved: false,
        createdAtMs: 2000,
        updatedAtMs: 2000,
      },
      {
        id: 'm3',
        dateKey: '2026-12-22',
        category: 'planning',
        subject: 'Chemistry',
        mistake: 'اتأخرت في بداية المذاكرة',
        lesson: '',
        avoidRepeat: 'انتبه أكثر',
        resolved: false,
        createdAtMs: 3000,
        updatedAtMs: 3000,
      },
      {
        id: 'm4',
        dateKey: '2026-12-23',
        category: 'planning',
        subject: 'Arabic',
        mistake: 'Skipped error notebook review',
        lesson: '',
        avoidRepeat: '',
        resolved: true,
        createdAtMs: 4000,
        updatedAtMs: 4000,
      },
    ],
  });

  const fullAudit = executeCoachReadTool(snapshot, 'audit_reflection_loop_gaps', {});
  assert.equal(fullAudit.auditedCount, 4);
  assert.equal(fullAudit.missingLessonCount, 2);
  assert.equal(fullAudit.missingRuleCount, 1);
  assert.equal(fullAudit.missingBothCount, 1);
  assert.equal(fullAudit.vagueRuleCount, 2); // 'Be careful' + 'انتبه أكثر'
  assert.equal(fullAudit.completeLoopCount, 1); // m1 only
  assert.equal(fullAudit.brokenRulesCount, 1); // m1 rule broken by m2 in Physics/focus

  const openOnly = executeCoachReadTool(snapshot, 'audit_reflection_loop_gaps', {
    unresolvedOnly: true,
  });
  assert.equal(openOnly.auditedCount, 3);
  assert.equal(openOnly.missingRuleCount, 0);

  const trace = formatToolTraceForUi('audit_reflection_loop_gaps', {
    subject: 'Physics',
    unresolvedOnly: true,
  });
  assert.equal(trace.detail, 'Physics · open only');
});




