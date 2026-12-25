import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countCoachMemoryItems,
  createEmptyCoachMemory,
  extractClarifyingChoices,
  extractCoachActionProposals,
  formatCoachMemoryForPrompt,
  getExamCountdownLabel,
  mergeCoachMemories,
  sanitizeCoachActionProposals,
  sanitizeCoachMemory,
} from './coach-memory.ts';

test('sanitizeCoachMemory validates dates, deduplicates subjects, and computes exam countdowns', () => {
  const memory = sanitizeCoachMemory({
    examDates: [
      { id: 'e2', subject: 'Chemistry', title: 'Organic Quiz', dateKey: '2026-12-28' },
      { id: 'e1', subject: 'Physics', title: 'Midterm', dateKey: '2026-12-25' },
      { id: 'bad', subject: 'Math', title: 'Bad Date', dateKey: 'not-a-date' },
    ],
    toughSubjects: ['Physics', 'physics', 'Chemistry'],
    rulesThatWorked: [{ id: 'r1', text: 'Phone in another room during solving', createdAtMs: 100 }],
    activePromises: [
      { id: 'p1', text: 'Start studying by 4 PM', targetDateKey: '2026-12-24', done: false, createdAtMs: 100 },
      { id: 'p2', text: 'Old finished promise', done: true, createdAtMs: 50 },
    ],
    notes: 'I learn best after Maghrib.',
    targetBedtime: '23:30',
    updatedAtMs: 200,
  });

  assert.equal(memory.examDates.length, 2);
  assert.equal(memory.examDates[0].subject, 'Physics');
  assert.deepEqual(memory.toughSubjects, ['Physics', 'Chemistry']);
  assert.equal(memory.targetBedtime, '23:30');
  assert.equal(sanitizeCoachMemory({ targetBedtime: '25:99' }).targetBedtime, undefined);
  assert.equal(countCoachMemoryItems(memory), 7); // 2 exams + 2 tough + 1 rule + 1 open promise + 1 note = 7
  assert.equal(countCoachMemoryItems({ ...memory, notes: '' }), 6);

  const formatted = formatCoachMemoryForPrompt(memory, '2026-12-23');
  assert.ok(formatted.includes('in 2 days'));
  assert.ok(formatted.includes('in 5 days'));
  assert.ok(formatted.includes('Phone in another room'));
  assert.ok(formatted.includes('Start studying by 4 PM'));
  assert.ok(formatted.includes('Target bedtime: 23:30'));
  assert.ok(!formatted.includes('Old finished promise'));
});

test('getExamCountdownLabel computes accurate labels and urgencies', () => {
  assert.deepEqual(getExamCountdownLabel('2026-12-23', '2026-12-23'), {
    days: 0,
    label: 'Today',
    urgency: 'today',
  });
  assert.deepEqual(getExamCountdownLabel('2026-12-24', '2026-12-23'), {
    days: 1,
    label: 'Tomorrow',
    urgency: 'soon',
  });
  assert.deepEqual(getExamCountdownLabel('2026-12-26', '2026-12-23'), {
    days: 3,
    label: 'In 3 days',
    urgency: 'soon',
  });
  assert.deepEqual(getExamCountdownLabel('2026-12-30', '2026-12-23'), {
    days: 7,
    label: 'In 7 days',
    urgency: 'upcoming',
  });
  assert.deepEqual(getExamCountdownLabel('2026-12-21', '2026-12-23'), {
    days: -2,
    label: '2 days ago',
    urgency: 'past',
  });
  assert.equal(getExamCountdownLabel('bad', '2026-12-23'), null);
});

test('mergeCoachMemories preserves non-empty side and respects newest updatedAtMs', () => {
  const empty = createEmptyCoachMemory();
  const local = sanitizeCoachMemory({
    toughSubjects: ['Physics'],
    updatedAtMs: 500,
  });
  const olderRemote = sanitizeCoachMemory({
    toughSubjects: ['Biology'],
    updatedAtMs: 200,
  });
  const newerRemote = sanitizeCoachMemory({
    toughSubjects: ['Chemistry', 'Math'],
    updatedAtMs: 900,
  });

  assert.deepEqual(mergeCoachMemories(local, empty).toughSubjects, ['Physics']);
  assert.deepEqual(mergeCoachMemories(empty, olderRemote).toughSubjects, ['Biology']);
  assert.deepEqual(mergeCoachMemories(local, olderRemote).toughSubjects, ['Physics']);
  assert.deepEqual(mergeCoachMemories(local, newerRemote).toughSubjects, ['Chemistry', 'Math']);
});

test('extractCoachActionProposals strips raw JSON block and keeps only valid action cards', () => {
  const raw = [
    'Start with a short 25-minute Physics review first.',
    '',
    '```ruvo-actions',
    JSON.stringify([
      {
        kind: 'add_study_task',
        title: 'Solve 10 Kirchhoff problems',
        subject: 'Physics',
        plannedMinutes: 25,
        summary: 'Short focused block to build momentum',
      },
      {
        kind: 'log_mistake',
        title: 'Missed unit conversion',
        subject: 'Physics',
        category: 'exam-strategy',
        mistake: 'Forgot mA to A',
        lesson: 'Write units next to every number',
        avoidRepeat: 'Circle units before plugging in',
      },
      {
        kind: 'delete_everything',
        title: 'Should be rejected',
      },
      {
        kind: 'save_memory_rule',
        title: 'Keep phone outside room',
        summary: 'Worked 4 days in a row',
      },
    ]),
    '```',
  ].join('\n');

  const { cleanText, actions } = extractCoachActionProposals(raw);
  assert.equal(cleanText, 'Start with a short 25-minute Physics review first.');
  assert.equal(actions.length, 3);
  assert.equal(actions[0].kind, 'add_study_task');
  assert.equal(actions[0].plannedMinutes, 25);
  assert.equal(actions[1].kind, 'log_mistake');
  assert.equal(actions[1].category, 'exam-strategy');
  assert.equal(actions[2].kind, 'save_memory_rule');
});

test('extractCoachActionProposals ignores malformed JSON blocks gracefully', () => {
  const raw = 'Try doing 15 minutes right now.\n```ruvo-actions\n{not valid json\n```';
  const { cleanText, actions } = extractCoachActionProposals(raw);
  assert.equal(cleanText, 'Try doing 15 minutes right now.');
  assert.equal(actions.length, 0);

  const sanitized = sanitizeCoachActionProposals([
    { id: 'a1', kind: 'add_backlog_job', title: 'Finish Chapter 3', subject: 'Math', applied: true },
  ]);
  assert.equal(sanitized[0].applied, true);
});

test('sanitizeCoachActionProposals supports resolve_mistake, complete_memory_promise, and validated update_schedule_override', () => {
  const res = sanitizeCoachActionProposals([
    {
      kind: 'resolve_mistake',
      targetId: 'mk_12',
      title: 'Skipped unit conversion',
      subject: 'Physics',
      summary: 'Did not repeat for 7 days',
    },
    {
      kind: 'complete_memory_promise',
      targetId: 'prom_4',
      title: 'Sleep before midnight',
      summary: 'Kept it 3 nights straight',
    },
    {
      kind: 'update_schedule_override',
      targetId: 'ev_wed_phys',
      title: 'Physics Lecture',
      targetDateKey: '2026-12-30',
      startTime: '16:30',
      endTime: '18:00',
      notes: 'Moved by teacher',
    },
    {
      kind: 'update_schedule_override',
      title: 'Missing date should be dropped',
      startTime: '16:30',
    },
    {
      kind: 'update_schedule_override',
      title: 'No changes should be dropped',
      targetDateKey: '2026-12-30',
    },
    {
      kind: 'update_schedule_override',
      title: 'Skip Math Friday',
      targetDateKey: '2026-12-26',
      cancelled: true,
    },
  ]);

  assert.equal(res.length, 4);
  assert.equal(res[0].kind, 'resolve_mistake');
  assert.equal(res[0].targetId, 'mk_12');
  assert.equal(res[1].kind, 'complete_memory_promise');
  assert.equal(res[1].targetId, 'prom_4');
  assert.equal(res[2].kind, 'update_schedule_override');
  assert.equal(res[2].startTime, '16:30');
  assert.equal(res[2].endTime, '18:00');
  assert.equal(res[3].kind, 'update_schedule_override');
  assert.equal(res[3].cancelled, true);
});

test('extractClarifyingChoices parses valid English/Arabic options and safely ignores malformed or tiny blocks', () => {
  const validRaw = [
    'Before picking tonight’s plan:',
    '```ruvo-choices',
    JSON.stringify({
      question: 'What matters most right now? / إيه الأهم دلوقتي؟',
      options: [
        { label: 'Protect sleep (30m)', replyText: 'Keep it under 30 minutes and protect sleep.' },
        { label: 'Exam push tonight', replyText: 'Focus on the exam tomorrow night.' },
      ],
    }),
    '```',
  ].join('\n');

  const parsed = extractClarifyingChoices(validRaw);
  assert.equal(parsed.cleanText, 'Before picking tonight’s plan:');
  assert.ok(parsed.clarifyingCheck);
  assert.equal(parsed.clarifyingCheck?.options.length, 2);

  const malformed = extractClarifyingChoices('Short answer.\n```ruvo-choices\n{broken\n```');
  assert.equal(malformed.cleanText, 'Short answer.');
  assert.equal(malformed.clarifyingCheck, undefined);

  const singleOption = extractClarifyingChoices(
    'Pick one:\n```ruvo-choices\n{"question":"Only one?","options":[{"label":"Yes"}]}\n```'
  );
  assert.equal(singleOption.clarifyingCheck, undefined);
});

