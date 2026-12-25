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
  assert.match(payload.promptText, /Total mistakes: 2 \(1 unresolved, 1 resolved, 50% resolved\)/);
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

import {
  computeCoachPatternSignals,
  sanitizeCoachDailyChecklistState,
  sanitizeMistakeCoachChecklist,
  toggleCoachChecklistItem,
} from './mistake-coach.ts';

test('computeCoachPatternSignals calculates recent 7d momentum, distinct days, and subject hotspots', () => {
  const list: MistakeEntry[] = [
    makeMistake({ id: 'a', dateKey: '2026-12-22', category: 'focus', subject: 'Physics', resolved: false }),
    makeMistake({ id: 'b', dateKey: '2026-12-20', category: 'focus', subject: 'Physics', resolved: false }),
    makeMistake({ id: 'c', dateKey: '2026-12-19', category: 'time-management', subject: 'Arabic', resolved: true }),
    makeMistake({ id: 'd', dateKey: '2026-12-01', category: 'focus', subject: 'Math', resolved: false }),
  ];

  const signals = computeCoachPatternSignals(list, '2026-12-22');
  assert.equal(signals.distinctDaysTotal, 4);
  assert.equal(signals.recent7dTotal, 3);
  assert.equal(signals.recent7dUnresolved, 2);
  assert.equal(signals.olderTotal, 1);
  assert.equal(signals.olderUnresolved, 1);
  assert.equal(signals.categorySignals[0].label, 'Focus');
  assert.equal(signals.categorySignals[0].recent7d, 2);
  assert.equal(signals.categorySignals[0].distinctDays, 3);
  assert.equal(signals.subjectSignals[0].subject, 'Physics');
  assert.equal(signals.subjectSignals[0].distinctDays, 2);

  const payload = buildMistakeCoachPromptPayload(list, 'all', '2026-12-22');
  assert.match(payload.promptText, /Reference date \(today\): 2026-12-22/);
  assert.match(payload.promptText, /Momentum: 3 logged in last 7 days/);
  assert.match(payload.promptText, /Subject recurrence hotspots:/);
  assert.match(payload.promptText, /2026-12-22 · today/);
  assert.match(payload.promptText, /2026-12-20 · 2d ago/);
});

test('sanitizeMistakeCoachChecklist prioritizes high risk, deduplicates IDs, and caps at 6', () => {
  const list = sanitizeMistakeCoachChecklist([
    { id: 'chk_1', title: 'Watch pacing', riskLevel: 'medium', when: 'While solving', triggerPattern: 'Rushing', category: 'Time Management', evidence: '2x last week' },
    { id: 'chk_1', title: 'Phone outside room', riskLevel: 'high', when: 'Before starting', triggerPattern: 'Phone drift', category: 'Focus', evidence: '4x in 3 days' },
    { id: 'chk_3', title: '', riskLevel: 'high' },
    { id: 'chk_4', title: 'Item 4', riskLevel: 'medium' },
    { id: 'chk_5', title: 'Item 5', riskLevel: 'high' },
    { id: 'chk_6', title: 'Item 6', riskLevel: 'medium' },
    { id: 'chk_7', title: 'Item 7', riskLevel: 'medium' },
    { id: 'chk_8', title: 'Item 8', riskLevel: 'medium' },
  ]);

  assert.equal(list.length, MISTAKE_COACH_LIMITS.MAX_CHECKLIST_ITEMS);
  assert.equal(list[0].riskLevel, 'high');
  assert.equal(list[1].riskLevel, 'high');
  assert.equal(list[0].title, 'Phone outside room');
  assert.notEqual(list[0].id, list[2].id);
});

test('parseMistakeCoachModelOutput preserves coreInsight and dailyChecklist', () => {
  const parsed = parseMistakeCoachModelOutput(
    JSON.stringify({
      title: 'Phone Drift & Late Start Loop',
      coreInsight: 'Unplanned starts consistently trigger phone checks within 10 minutes.',
      overview: 'Your recent unresolved slips cluster around start friction.',
      dailyChecklist: [
        {
          id: 'chk_phone',
          title: 'Before sitting down, place your phone in another room',
          when: 'Before starting',
          category: 'Focus',
          triggerPattern: 'Phone check drift',
          riskLevel: 'high',
          evidence: 'Logged 3 times across 3 different days, most recently today.',
        },
      ],
      dos: [{ category: 'Focus', text: 'Write the first subtask before opening a video' }],
      donts: [{ category: 'Focus', text: 'Do not keep social tabs open during study blocks' }],
    })
  );

  assert.ok(parsed);
  assert.equal(parsed.coreInsight, 'Unplanned starts consistently trigger phone checks within 10 minutes.');
  assert.equal(parsed.dailyChecklist.length, 1);
  assert.equal(parsed.dailyChecklist[0].riskLevel, 'high');
  assert.equal(parsed.dailyChecklist[0].when, 'Before starting');
});

test('coach daily checklist state toggles cleanly and auto-resets on a new day', () => {
  const day1 = sanitizeCoachDailyChecklistState(
    { pinnedSummaryId: 'mcs_1', dateKey: '2026-12-21', checkedIds: ['chk_a'] },
    '2026-12-21'
  );
  assert.deepEqual(day1.checkedIds, ['chk_a']);

  const toggledOn = toggleCoachChecklistItem(day1, 'chk_b', '2026-12-21');
  assert.deepEqual(toggledOn.checkedIds, ['chk_a', 'chk_b']);

  const toggledOff = toggleCoachChecklistItem(toggledOn, 'chk_a', '2026-12-21');
  assert.deepEqual(toggledOff.checkedIds, ['chk_b']);

  // Advancing to a new local day preserves pinnedSummaryId but clears yesterday's checkmarks.
  const day2 = sanitizeCoachDailyChecklistState(toggledOff, '2026-12-22');
  assert.equal(day2.pinnedSummaryId, 'mcs_1');
  assert.equal(day2.dateKey, '2026-12-22');
  assert.deepEqual(day2.checkedIds, []);
});

import {
  composeMistakeCoachSystemInstruction,
  composeProblemSolverSystemInstruction,
  MISTAKE_COACH_MODES,
  MISTAKE_COACH_SKILL_CATEGORIES,
  MISTAKE_COACH_SKILLS,
  pickAutoSkillsForMessage,
  sanitizeMistakeCoachMode,
  sanitizeMistakeCoachSkills,
} from './mistake-coach-skills.ts';
import {
  buildPreviousSummaryContext,
  extractRecurringTerms,
} from './mistake-coach.ts';

test('coaching modes and skills sanitize safely and compose rich multi-skill prompts', () => {
  assert.equal(MISTAKE_COACH_MODES.length, 5);
  assert.equal(MISTAKE_COACH_SKILLS.length, 20);
  assert.equal(MISTAKE_COACH_SKILL_CATEGORIES.length, 4);
  for (const cat of MISTAKE_COACH_SKILL_CATEGORIES) {
    const inCat = MISTAKE_COACH_SKILLS.filter((s) => s.category === cat.id);
    assert.equal(inCat.length, 5, `Category ${cat.id} must have 5 balanced skills`);
  }
  assert.equal(sanitizeMistakeCoachMode('unknown-mode'), 'daily-guard');
  assert.equal(sanitizeMistakeCoachMode('exam-prep'), 'exam-prep');

  const skills = sanitizeMistakeCoachSkills([
    'exam-shield',
    'bad-skill',
    'exam-shield',
    'blind-spot-finder',
    'resistance-decoder',
    'exam-mistake-autopsy',
    'late-night-triage',
    'spaced-revision-radar',
  ]);
  assert.deepEqual(skills, [
    'exam-shield',
    'blind-spot-finder',
    'resistance-decoder',
    'exam-mistake-autopsy',
    'late-night-triage',
    'spaced-revision-radar',
  ]);

  const prompt = composeMistakeCoachSystemInstruction('exam-prep', skills, true, 'both');
  assert.match(prompt, /BEFORE AN EXAM/);
  assert.match(prompt, /SKILL \[EXAM MISTAKES\]/);
  assert.match(prompt, /SKILL \[HIDDEN TRAPS\]/);
  assert.match(prompt, /SKILL \[RESISTANCE DECODER\]/);
  assert.match(prompt, /SKILL \[EXAM MISTAKE AUTOPSY\]/);
  assert.match(prompt, /SKILL \[LATE-NIGHT TRIAGE\]/);
  assert.match(prompt, /SKILL \[SPACED REVISION RADAR\]/);
  assert.match(prompt, /PROGRESS CHECK/);
  assert.match(prompt, /ENGLISH \+ ARABIC TOGETHER/);
});

test('computeCoachPatternSignals detects co-occurrences, repeat-after-note alerts, trend direction, and bilingual recurring terms', () => {
  const list: MistakeEntry[] = [
    makeMistake({
      id: 'm1',
      dateKey: '2026-12-10',
      category: 'focus',
      subject: 'Physics',
      mistake: 'مشكلة الموبايل أثناء المذاكرة',
      avoidRepeat: 'Put phone in another room',
      resolved: false,
    }),
    makeMistake({
      id: 'm2',
      dateKey: '2026-12-18',
      category: 'focus',
      subject: 'Physics',
      mistake: 'مسكت الموبايل تاني في الفيزياء',
      avoidRepeat: 'Leave phone away',
      resolved: false,
    }),
    makeMistake({
      id: 'm3',
      dateKey: '2026-12-18',
      category: 'time-management',
      subject: 'Physics',
      mistake: 'Started block 25 min late',
      resolved: false,
    }),
    makeMistake({
      id: 'm4',
      dateKey: '2026-12-20',
      category: 'focus',
      subject: 'Physics',
      mistake: 'Phone distractions mid session',
      resolved: false,
    }),
    makeMistake({
      id: 'm5',
      dateKey: '2026-12-20',
      category: 'time-management',
      subject: 'Physics',
      mistake: 'Rushed final problems late',
      resolved: false,
    }),
  ];

  const signals = computeCoachPatternSignals(list, '2026-12-22');
  assert.equal(signals.trendDirection, 'escalating');
  assert.equal(signals.confidenceEstimate, 'medium');
  assert.ok(signals.oldestUnresolvedDays >= 12);
  assert.ok(signals.coOccurrences.some((p) => p.sharedDays === 2));
  assert.ok(signals.repeatAfterNotes.length >= 1);
  assert.ok(signals.subjectCategoryHotspots.some((h) => h.subject === 'Physics' && h.total >= 2));

  const terms = extractRecurringTerms(list);
  assert.ok(terms.some((t) => t.term === 'الموبايل' && t.distinctDays >= 2));
  assert.ok(terms.some((t) => t.term === 'phone' && t.distinctDays >= 2));

  const prev = buildPreviousSummaryContext({
    id: 'mcs_prev',
    focus: 'all',
    title: 'Prior Loop Check',
    overview: 'Old overview',
    coreInsight: 'Late starts lead to phone checks',
    dailyChecklist: [
      {
        id: 'chk_1',
        title: 'Start on time',
        when: 'Before starting',
        category: 'Focus',
        triggerPattern: 'Late start drift',
        riskLevel: 'high',
        evidence: '3x',
      },
    ],
    dos: [],
    donts: [],
    mistakesAnalyzed: 3,
    unresolvedCount: 2,
    dateRangeLabel: 'Dec 1 – Dec 10',
    createdAtMs: 100,
    updatedAtMs: 100,
  });

  const payload = buildMistakeCoachPromptPayload(list, 'all', '2026-12-22', {
    mode: 'deep-audit',
    previousSummary: prev,
  });
  assert.match(payload.promptText, /Deep Check/);
  assert.match(payload.promptText, /Same-day category co-occurrences/);
  assert.match(payload.promptText, /Repeat-after-note alerts/);
  assert.match(payload.promptText, /Previous coaching analysis/);
  assert.match(payload.promptText, /Prior Loop Check/);
  assert.match(payload.promptText, /الموبايل/);
});

test('parseMistakeCoachModelOutput preserves v3 rootLoops, blindSpots, recoveryScripts, experiments, and checklist cues', () => {
  const parsed = parseMistakeCoachModelOutput(
    JSON.stringify({
      title: 'Start Friction Chain',
      confidenceLevel: 'medium',
      coreInsight: 'Late starts reliably cause rushing and phone checks.',
      trendAssessment: 'Focus slips rose from 1 last week to 3 this week.',
      overview: 'Your core leak is the first 5 minutes of every block.',
      rootLoops: [
        {
          name: 'Late Start Panic',
          frequencyNote: '3x in 4 days',
          chainReaction: 'Delay start -> panic -> skip plan -> rush',
          hiddenCause: 'Unclear first micro-step',
          affectedSubjects: ['Physics'],
          riskScore: 9,
        },
      ],
      dailyChecklist: [
        {
          id: 'chk_a',
          title: 'Write step 1 before sitting down',
          when: 'Before starting',
          ifThenCue: 'Right when opening my desk lamp',
          firstTenSecAction: 'Write one tiny line on paper',
          category: 'Focus',
          triggerPattern: 'Late start drift',
          riskLevel: 'high',
          recurrenceScore: 92,
          evidence: 'Repeated 3x across 2 days',
        },
        {
          id: 'chk_b',
          title: 'Leave phone out of reach',
          when: 'Before starting',
          category: 'Focus',
          triggerPattern: 'Phone drift',
          riskLevel: 'high',
          recurrenceScore: 98,
          evidence: 'Repeated after writing a note to avoid',
        },
      ],
      blindSpots: [
        {
          observation: 'Re-reading feels productive while avoiding hard problems',
          evidence: '2 unresolved Physics slips',
          reframe: 'Close notes after 5 minutes and test recall',
        },
      ],
      recoveryScripts: [
        {
          whenSlipping: 'Catching myself reaching for phone',
          resetAction: 'Place phone face down outside room and write 1 question number',
          whyItWorks: 'Adds physical friction and restores momentum',
        },
      ],
      experiments: [
        {
          hypothesis: 'Phone outside room cuts breaks in half',
          action: 'Study 2 blocks with phone in another room',
          measure: 'Zero unplanned checks during both blocks',
        },
      ],
      dos: [{ category: 'Focus', text: 'Define step 1 before starting timer' }],
      donts: [{ category: 'Focus', text: 'Do not keep phone on desk' }],
    })
  );

  assert.ok(parsed);
  assert.equal(parsed.confidenceLevel, 'medium');
  assert.equal(parsed.rootLoops.length, 1);
  assert.equal(parsed.rootLoops[0].riskScore, 9);
  // Higher recurrenceScore sorts first within high-risk tier.
  assert.equal(parsed.dailyChecklist[0].id, 'chk_b');
  assert.equal(parsed.dailyChecklist[1].ifThenCue, 'Right when opening my desk lamp');
  assert.equal(parsed.blindSpots.length, 1);
  assert.equal(parsed.recoveryScripts.length, 1);
  assert.equal(parsed.experiments.length, 1);
});

import {
  buildMistakeCoachChatContext,
  composeMistakeCoachChatSystemInstruction,
  MISTAKE_COACH_LANGUAGES,
  sanitizeMistakeCoachChatMessages,
  sanitizeMistakeCoachLanguage,
} from './mistake-coach.ts';

test('bilingual language sanitization and chat system instructions support EN, AR, and Both', () => {
  assert.equal(MISTAKE_COACH_LANGUAGES.length, 3);
  assert.equal(sanitizeMistakeCoachLanguage('invalid'), 'both');
  assert.equal(sanitizeMistakeCoachLanguage('ar'), 'ar');
  assert.equal(sanitizeMistakeCoachLanguage('en'), 'en');
  assert.equal(sanitizeMistakeCoachLanguage('both'), 'both');

  const arChat = composeMistakeCoachChatSystemInstruction('ar', 'exam-prep');
  assert.match(arChat, /ARABIC ONLY/);
  assert.match(arChat, /Before an Exam/);

  const bothChat = composeMistakeCoachChatSystemInstruction('both', 'daily-guard');
  assert.match(bothChat, /ENGLISH \+ ARABIC TOGETHER/);
  assert.match(bothChat, /mid-sentence|same sentence/i);

  const enSummaryPrompt = composeMistakeCoachSystemInstruction('quick-reset', ['pattern-hunter'], false, 'en');
  assert.match(enSummaryPrompt, /ENGLISH ONLY/);
  assert.match(enSummaryPrompt, /QUICK READ/);
});

test('sanitizeMistakeCoachChatMessages preserves bilingual voice messages and drops invalid rows', () => {
  const list = sanitizeMistakeCoachChatMessages([
    { id: 'm1', role: 'user', text: 'كنت بذاكر Physics وبعدين I got distracted', language: 'both', viaVoice: true, createdAtMs: 100 },
    { id: 'm1', role: 'assistant', text: 'Duplicate id should be skipped', createdAtMs: 110 },
    { id: 'm2', role: 'system', text: 'Invalid role should be skipped', createdAtMs: 120 },
    { id: 'm3', role: 'assistant', text: '   ', createdAtMs: 130 },
    { id: 'm4', role: 'assistant', text: 'Try leaving your phone outside the room. / سيب الموبايل بره الأوضة.', language: 'both', createdAtMs: 140 },
  ]);

  assert.equal(list.length, 2);
  assert.equal(list[0].viaVoice, true);
  assert.equal(list[0].language, 'both');
  assert.equal(list[1].role, 'assistant');

  const context = buildMistakeCoachChatContext({
    mistakes: [makeMistake({ id: 'mk1', subject: 'Physics', mistake: 'Opened phone during lecture' })],
    activeSummary: {
      id: 'mcs_active',
      title: 'Phone Loop',
      overview: 'Phone checks break study blocks.',
      dos: [{ category: 'Focus', text: 'Put phone away' }],
      donts: [],
      mistakesAnalyzed: 1,
      unresolvedCount: 1,
      dateRangeLabel: 'Dec 19, 2026',
      focus: 'focus',
    },
    todayDateKey: '2026-12-19',
    language: 'both',
  });
  assert.match(context, /Phone Loop/);
  assert.match(context, /Opened phone during lecture/);
  assert.match(context, /English \+ Arabic/i);
});

test('pickAutoSkillsForMessage chooses sharp bilingual skills from text and local clock context', () => {
  const late = pickAutoSkillsForMessage({
    message: 'I am exhausted, what stays tonight?',
    localHour: 23,
    hoursUntilBedtime: 1,
  });
  assert.ok(late.skills.includes('late-night-triage'));
  assert.ok(late.skills.includes('resistance-decoder') || late.skills.includes('if-then-architect'));

  const arExam = pickAutoSkillsForMessage({
    message: 'عندي امتحان فيزياء بكرة ونسيت أراجع الغلطات القديمة',
    localHour: 15,
  });
  assert.ok(arExam.skills.includes('exam-mistake-autopsy'));
  assert.ok(arExam.skills.includes('spaced-revision-radar'));

  const stalling = pickAutoSkillsForMessage({
    message: 'مش قادر أبدأ وبمسك الموبايل وبسمع موسيقى',
    localHour: 14,
  });
  assert.ok(stalling.skills.includes('resistance-decoder'));

  const francoTired = pickAutoSkillsForMessage({
    message: 't3ban w zeh2t msh 3aref abda2',
    localHour: 16,
  });
  assert.ok(francoTired.skills.includes('late-night-triage'));
  assert.ok(francoTired.skills.includes('resistance-decoder'));

  const fallback = pickAutoSkillsForMessage({
    message: 'hey',
    localHour: 12,
  });
  assert.deepEqual(fallback.skills, ['pattern-hunter', 'if-then-architect']);
});

test('chat and problem-solver prompts handle tired short prompts and external-paper backlog, and messages preserve clarifyingCheck & autoSkills', () => {
  const chatPrompt = composeMistakeCoachChatSystemInstruction('both', 'daily-guard', true);
  assert.match(chatPrompt, /EXTERNAL PAPER/);
  assert.match(chatPrompt, /exhausted|tired/i);
  assert.match(chatPrompt, /targetId/);

  const solverPrompt = composeProblemSolverSystemInstruction({
    language: 'both',
    hasLiveTools: true,
  });
  assert.match(solverPrompt, /EXTERNAL PAPER/);
  assert.match(solverPrompt, /ruvo-choices/);
  assert.match(solverPrompt, /targetId/);

  const sanitized = sanitizeMistakeCoachChatMessages([
    {
      id: 'ms1',
      role: 'assistant',
      text: 'Quick choice:',
      createdAtMs: 500,
      autoSkills: ['late-night-triage', 'resistance-decoder'],
      clarifyingCheck: {
        question: 'Stop soon or push?',
        options: [
          { id: 'o1', label: 'Stop soon', replyText: 'Stop soon and sleep.' },
          { id: 'o2', label: 'Push 25m', replyText: 'Give me one 25m block.' },
        ],
      },
    },
  ]);
  assert.equal(sanitized.length, 1);
  assert.deepEqual(sanitized[0].autoSkills, ['late-night-triage', 'resistance-decoder']);
  assert.equal(sanitized[0].clarifyingCheck?.options.length, 2);
});

