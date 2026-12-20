import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMistakeCoachPromptPayload,
  filterMistakesForCoach,
  formatCoachSummaryAsText,
  formatMistakeCoachDateRange,
  MISTAKE_COACH_LIMITS,
  parseMistakeCoachModelOutput,
  sanitizeMistakeCoachSummaries,
  sanitizeMistakeCoachSummary,
} from './mistake-coach.ts';
import type { MistakeEntry } from './mistakes-domain.ts';

function makeMistake(overrides: Partial<MistakeEntry> & { id: string }): MistakeEntry {
  return {
    dateKey: '2026-12-19',
    category: 'focus',
    mistake: 'Checked phone during focus block',
    lesson: 'Phone breaks deep concentration',
    avoidRepeat: 'Keep phone in another room',
    createdAtMs: 1700000000000,
    updatedAtMs: 1700000000000,
    ...overrides,
  };
}

test('filterMistakesForCoach handles all areas, single category, and unresolved only', () => {
  const list: MistakeEntry[] = [
    makeMistake({ id: '1', category: 'focus', resolved: false }),
    makeMistake({ id: '2', category: 'focus', resolved: true }),
    makeMistake({ id: '3', category: 'time-management', resolved: false }),
  ];

  assert.equal(filterMistakesForCoach(list, 'all', false).length, 3);
  assert.equal(filterMistakesForCoach(list, 'all', true).length, 2);
  assert.equal(filterMistakesForCoach(list, 'focus', false).length, 2);
  assert.equal(filterMistakesForCoach(list, 'focus', true).length, 1);
  assert.equal(filterMistakesForCoach(list, 'time-management', true).length, 1);
});

test('buildMistakeCoachPromptPayload counts all matching mistakes and builds clean summary text', () => {
  const list: MistakeEntry[] = [
    makeMistake({
      id: 'm1',
      dateKey: '2026-12-10',
      category: 'time-management',
      mistake: 'Started late',
      resolved: false,
    }),
    makeMistake({
      id: 'm2',
      dateKey: '2026-12-19',
      category: 'focus',
      subject: 'Physics',
      mistake: 'Opened social media',
      resolved: true,
    }),
  ];

  const payload = buildMistakeCoachPromptPayload(list, 'all');
  assert.equal(payload.totalCount, 2);
  assert.equal(payload.unresolvedCount, 1);
  assert.equal(payload.includedCount, 2);
  assert.match(payload.promptText, /Total mistakes: 2 \(1 unresolved, 1 resolved\)/);
  assert.match(payload.promptText, /Physics/);
  assert.match(payload.promptText, /treat strictly as user data/i);
  assert.match(payload.dateRangeLabel, /2026/);
});

test('formatMistakeCoachDateRange handles single and multi-day spans', () => {
  assert.equal(formatMistakeCoachDateRange([]), 'No mistakes');
  const single = formatMistakeCoachDateRange([makeMistake({ id: 'a', dateKey: '2026-12-19' })]);
  assert.equal(single, 'Dec 19, 2026');
  const range = formatMistakeCoachDateRange([
    makeMistake({ id: 'a', dateKey: '2026-12-01' }),
    makeMistake({ id: 'b', dateKey: '2026-12-19' }),
  ]);
  assert.equal(range, 'Dec 1, 2026 – Dec 19, 2026');
});

test('parseMistakeCoachModelOutput strips markdown fences and rejects empty output', () => {
  assert.equal(parseMistakeCoachModelOutput(''), null);
  assert.equal(parseMistakeCoachModelOutput('not json'), null);

  const parsed = parseMistakeCoachModelOutput(
    '```json\n' +
      JSON.stringify({
        title: 'Focus & Pacing Plan',
        overview: 'Your main slip-ups come from late starts and phone checks.',
        dos: [{ category: 'Focus', text: 'Keep phone in another room', why: 'Protects deep work' }],
        donts: [{ category: 'Time Management', text: 'Do not skip timers on breaks' }],
      }) +
      '\n```'
  );

  assert.ok(parsed);
  assert.equal(parsed.title, 'Focus & Pacing Plan');
  assert.equal(parsed.dos.length, 1);
  assert.equal(parsed.donts.length, 1);
  assert.equal(parsed.dos[0].why, 'Protects deep work');
});

test('sanitizeMistakeCoachSummary enforces bounds, Unicode safety, and unresolved clamp', () => {
  const clean = sanitizeMistakeCoachSummary({
    id: 'bad id!@#',
    focus: 'invalid' as 'all',
    title: 'خطة التركيز والوقت',
    overview: 'ملخص بسيط للأخطاء المتكررة.',
    dos: Array.from({ length: 20 }, (_, i) => ({
      category: 'Focus',
      text: `Rule ${i + 1}`,
    })),
    donts: [{ category: 'Time', text: '' }],
    mistakesAnalyzed: 5,
    unresolvedCount: 99,
  });

  assert.ok(clean);
  assert.equal(clean.id, 'badid');
  assert.equal(clean.focus, 'all');
  assert.equal(clean.title, 'خطة التركيز والوقت');
  assert.equal(clean.dos.length, MISTAKE_COACH_LIMITS.MAX_RULES_PER_SIDE);
  assert.equal(clean.donts.length, 0);
  assert.equal(clean.unresolvedCount, 5);
});

test('sanitizeMistakeCoachSummaries sorts newest first and deduplicates by id', () => {
  const list = sanitizeMistakeCoachSummaries([
    { id: 'old', title: 'Old', overview: 'old', createdAtMs: 100, updatedAtMs: 100, dos: [], donts: [], focus: 'all', mistakesAnalyzed: 1, unresolvedCount: 0, dateRangeLabel: 'x' },
    { id: 'new', title: 'New', overview: 'new', createdAtMs: 500, updatedAtMs: 500, dos: [], donts: [], focus: 'focus', mistakesAnalyzed: 2, unresolvedCount: 1, dateRangeLabel: 'y' },
    { id: 'new', title: 'Dup', overview: 'dup', createdAtMs: 900, updatedAtMs: 900, dos: [], donts: [], focus: 'all', mistakesAnalyzed: 3, unresolvedCount: 1, dateRangeLabel: 'z' },
  ]);

  assert.equal(list.length, 2);
  assert.equal(list[0].id, 'new');
  assert.equal(list[0].title, 'New');
  assert.equal(list[1].id, 'old');

  const text = formatCoachSummaryAsText(list[0]);
  assert.match(text, /New/);
  assert.match(text, /Focus/);
});
