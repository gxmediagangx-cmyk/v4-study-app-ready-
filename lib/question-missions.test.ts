import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addWaveQuestionNote,
  addWaveToMission,
  advanceWaveAnswered,
  advanceWaveSent,
  applyQuestionMissionTemplate,
  buildTemplateFromMissions,
  computeQuestionMissionsSummary,
  createQuestionMissionFromDraft,
  cycleWaveQuestionNoteStatus,
  DEFAULT_STARTER_QUESTION_TEMPLATES,
  formatMissionAgeLabel,
  formatTemplateSummary,
  getActiveWaveIndex,
  getVisibleMissionsForDay,
  getWaveStatus,
  isMissionCompleted,
  parseQuestionCountDraft,
  QUESTION_MISSION_LIMITS,
  removeWaveFromMission,
  removeWaveQuestionNote,
  rolloverQuestionMissionsForNewDay,
  sanitizeQuestionMission,
  sanitizeQuestionTemplate,
  sortQuestionMissions,
  toggleMissionDone,
  toggleQuestionSlot,
  toggleWaveDone,
  toggleWaveWaiting,
  updateWaveTargetCount,
} from './question-missions.ts';

test('multi-step missions are always open with zero locking and can be checked in any order', () => {
  const mission = createQuestionMissionFromDraft({
    id: 'qm_open_1',
    dateKey: '2026-12-19',
    waves: [
      { subject: 'Mathematics', targetCount: 3, label: 'Round 1' },
      { subject: 'Mathematics', targetCount: 3, label: 'Round 2' },
      { subject: 'Physics', targetCount: 2 },
    ],
    nowMs: 1000,
  });
  assert.ok(mission);
  assert.equal(mission.title, 'Math & Physics');
  assert.equal(getWaveStatus(mission, 0), 'to-send');
  assert.equal(getWaveStatus(mission, 1), 'to-send');
  assert.equal(getWaveStatus(mission, 2), 'to-send');

  // Step 3 (Physics) can be checked off immediately before steps 1 & 2
  let res = toggleWaveDone(mission, mission.waves[2].id, 1001);
  assert.equal(res.changed, true);
  assert.equal(res.completedMission, false);
  let cur = res.mission;
  assert.equal(getWaveStatus(cur, 2), 'completed');
  assert.equal(cur.waves[2].sentCount, 2);
  assert.equal(cur.waves[2].answeredCount, 2);
  assert.equal(getActiveWaveIndex(cur), 0);

  // Step 2 can be marked waiting directly
  res = toggleWaveWaiting(cur, cur.waves[1].id, 1002);
  assert.equal(res.changed, true);
  cur = res.mission;
  assert.equal(getWaveStatus(cur, 1), 'waiting');
  assert.equal(cur.waves[1].sentCount, 3);
  assert.equal(cur.waves[1].answeredCount, 0);

  // Toggling waiting again returns it to active
  res = toggleWaveWaiting(cur, cur.waves[1].id, 1003);
  cur = res.mission;
  assert.equal(getWaveStatus(cur, 1), 'to-send');
  assert.equal(cur.waves[1].sentCount, 0);

  // Check off entire mission at once, then uncheck
  res = toggleMissionDone(cur, 1004);
  assert.equal(res.completedMission, true);
  assert.equal(isMissionCompleted(res.mission), true);
  assert.equal(getActiveWaveIndex(res.mission), -1);

  res = toggleMissionDone(res.mission, 1005);
  assert.equal(res.completedMission, false);
  assert.equal(res.mission.waves.every((w) => w.sentCount === 0 && w.answeredCount === 0), true);
});

test('individual question checkboxes toggle cleanly and preserve explicit waiting marks', () => {
  const mission = createQuestionMissionFromDraft({
    id: 'qm_slots',
    dateKey: '2026-12-19',
    waves: [{ subject: 'Mathematics', targetCount: 3 }],
    nowMs: 1000,
  })!;
  const wid = mission.waves[0].id;

  // Click slot 0 -> 1/3 done, active (not waiting)
  let cur = toggleQuestionSlot(mission, wid, 0, 1001).mission;
  assert.equal(cur.waves[0].answeredCount, 1);
  assert.equal(cur.waves[0].sentCount, 1);
  assert.equal(getWaveStatus(cur, 0), 'to-send');

  // Click slot 2 -> jumps to 3/3 done (mission completed)
  let res = toggleQuestionSlot(cur, wid, 2, 1002);
  cur = res.mission;
  assert.equal(res.completedMission, true);
  assert.equal(cur.waves[0].answeredCount, 3);
  assert.equal(cur.waves[0].sentCount, 3);

  // Click slot 2 again -> drops to 2/3 done cleanly (not stuck in waiting)
  cur = toggleQuestionSlot(cur, wid, 2, 1003).mission;
  assert.equal(cur.waves[0].answeredCount, 2);
  assert.equal(cur.waves[0].sentCount, 2);
  assert.equal(getWaveStatus(cur, 0), 'to-send');

  // Mark waiting -> sentCount = 3, answeredCount = 2; unchecking slot 1 keeps sentCount = 3
  cur = toggleWaveWaiting(cur, wid, 1004).mission;
  assert.equal(getWaveStatus(cur, 0), 'waiting');
  cur = toggleQuestionSlot(cur, wid, 1, 1005).mission;
  assert.equal(cur.waves[0].answeredCount, 1);
  assert.equal(cur.waves[0].sentCount, 3);
  assert.equal(getWaveStatus(cur, 0), 'waiting');

  // Out-of-range slot is ignored
  assert.equal(toggleQuestionSlot(cur, wid, 5, 1006).changed, false);
  assert.equal(toggleQuestionSlot(cur, wid, -1, 1006).changed, false);
});

test('decrementing sent clamps answered and maintains invariant', () => {
  const mission = createQuestionMissionFromDraft({
    id: 'qm_undo',
    dateKey: '2026-12-19',
    waves: [{ subject: 'Physics', targetCount: 3 }],
    nowMs: 1000,
  })!;
  let cur = advanceWaveAnswered(mission, mission.waves[0].id, 2, 1001).mission;
  assert.equal(cur.waves[0].sentCount, 2);
  assert.equal(cur.waves[0].answeredCount, 2);

  cur = advanceWaveSent(cur, cur.waves[0].id, -1, 1002).mission;
  assert.equal(cur.waves[0].sentCount, 1);
  assert.equal(cur.waves[0].answeredCount, 1);

  const clamped = advanceWaveSent(cur, cur.waves[0].id, -5, 1003).mission;
  assert.equal(clamped.waves[0].sentCount, 0);
  assert.equal(clamped.waves[0].answeredCount, 0);
});

test('question notes can be added and cycled on any step without double-counting', () => {
  const mission = createQuestionMissionFromDraft({
    id: 'qm_notes',
    dateKey: '2026-12-19',
    waves: [
      { subject: 'Mathematics', targetCount: 2 },
      { subject: 'Physics', targetCount: 1 },
    ],
    nowMs: 1000,
  })!;
  const w1 = mission.waves[0].id;
  const w2 = mission.waves[1].id;

  // Step 2 notes can be added AND cycled immediately (no locking!)
  let cur = addWaveQuestionNote(mission, w2, 'Ask about Lenz law sign', 'n_step2', 1001);
  const step2Cycle = cycleWaveQuestionNoteStatus(cur, w2, 'n_step2', 1002);
  assert.equal(step2Cycle.changed, true);
  assert.equal(step2Cycle.mission.waves[1].notes?.[0].status, 'sent');
  assert.equal(step2Cycle.mission.waves[1].sentCount, 1);
  cur = step2Cycle.mission;

  // Add note on step 1 and cycle pending -> sent -> answered -> pending without double count
  cur = addWaveQuestionNote(cur, w1, 'سؤال عن الأعداد المركبة', 'n1', 1003);
  cur = advanceWaveSent(cur, w1, 1, 1004).mission;
  let cyc = cycleWaveQuestionNoteStatus(cur, w1, 'n1', 1005);
  cur = cyc.mission;
  assert.equal(cur.waves[0].notes?.[0].status, 'sent');
  assert.equal(cur.waves[0].sentCount, 1);

  cyc = cycleWaveQuestionNoteStatus(cur, w1, 'n1', 1006);
  cur = cyc.mission;
  assert.equal(cur.waves[0].notes?.[0].status, 'answered');
  assert.equal(cur.waves[0].answeredCount, 1);

  cyc = cycleWaveQuestionNoteStatus(cur, w1, 'n1', 1007);
  cur = cyc.mission;
  assert.equal(cur.waves[0].notes?.[0].status, 'pending');
  assert.equal(cur.waves[0].answeredCount, 0);
  assert.equal(cur.waves[0].sentCount, 0);

  cur = removeWaveQuestionNote(cur, w1, 'n1', 1008);
  assert.equal(cur.waves[0].notes, undefined);

  // Manual checkbox progress (2/2 done) is NOT wiped when an extra note is cycled back to pending
  let manual = toggleMissionDone(mission, 1010).mission;
  manual = addWaveQuestionNote(manual, w1, 'Extra note', 'n_extra', 1011);
  manual = cycleWaveQuestionNoteStatus(manual, w1, 'n_extra', 1012).mission; // sent
  manual = cycleWaveQuestionNoteStatus(manual, w1, 'n_extra', 1013).mission; // answered
  manual = cycleWaveQuestionNoteStatus(manual, w1, 'n_extra', 1014).mission; // pending
  assert.equal(manual.waves[0].answeredCount, 2);
  assert.equal(manual.waves[0].sentCount, 2);
});

test('parseQuestionCountDraft handles empty, invalid, and out-of-range inputs cleanly', () => {
  assert.equal(parseQuestionCountDraft(''), null);
  assert.equal(parseQuestionCountDraft('   '), null);
  assert.equal(parseQuestionCountDraft('0'), null);
  assert.equal(parseQuestionCountDraft('-2'), null);
  assert.equal(parseQuestionCountDraft('2.5'), null);
  assert.equal(parseQuestionCountDraft('abc'), null);
  assert.equal(parseQuestionCountDraft(String(QUESTION_MISSION_LIMITS.MAX_TARGET_COUNT + 1)), null);
  assert.equal(parseQuestionCountDraft('1'), 1);
  assert.equal(parseQuestionCountDraft(' 12 '), 12);
  assert.equal(parseQuestionCountDraft(String(QUESTION_MISSION_LIMITS.MAX_TARGET_COUNT)), QUESTION_MISSION_LIMITS.MAX_TARGET_COUNT);
});

test('templates support parallel and multi-step missions with fresh counts', () => {
  const starter = DEFAULT_STARTER_QUESTION_TEMPLATES[0];
  const created = applyQuestionMissionTemplate(
    { id: 'tpl_std', missions: starter.missions },
    '2026-12-19',
    5000,
    (i) => `qm_apply_${i}`
  );
  assert.equal(created.length, 2);
  assert.equal(created[0].waves[0].subject, 'Mathematics');
  assert.equal(created[1].waves[0].subject, 'Physics');

  const progressed = toggleMissionDone(created[0], 5100).mission;
  const tpl = buildTemplateFromMissions('My Daily', [progressed, created[1]], 5200, 'tpl_my');
  assert.ok(tpl);
  assert.equal(formatTemplateSummary(tpl), '2 Math + 2 Physics');

  const reapplied = applyQuestionMissionTemplate(tpl, '2026-12-20', 6000);
  assert.equal(reapplied.length, 2);
  assert.equal(reapplied[0].waves[0].sentCount, 0);
  assert.equal(reapplied[0].waves[0].answeredCount, 0);
});

test('new-day rollover preserves all unfinished and completed missions with original dates', () => {
  const waitingOldBase = createQuestionMissionFromDraft({
    id: 'qm_wait',
    dateKey: '2026-12-18',
    waves: [
      { subject: 'Mathematics', targetCount: 3 },
      { subject: 'Physics', targetCount: 2 },
    ],
    nowMs: 100,
  })!;
  const waitingOld = toggleWaveWaiting(waitingOldBase, waitingOldBase.waves[0].id, 110).mission;

  const unsentOld = createQuestionMissionFromDraft({
    id: 'qm_unsent',
    dateKey: '2026-12-17',
    waves: [{ subject: 'Chemistry', targetCount: 2 }],
    nowMs: 120,
  })!;

  const completedOldBase = createQuestionMissionFromDraft({
    id: 'qm_done',
    dateKey: '2026-12-16',
    waves: [{ subject: 'Arabic', targetCount: 1 }],
    nowMs: 130,
  })!;
  const completedOld = toggleMissionDone(completedOldBase, 140).mission;

  const alreadyToday = createQuestionMissionFromDraft({
    id: 'qm_today',
    dateKey: '2026-12-19',
    waves: [{ subject: 'Biology', targetCount: 2 }],
    nowMs: 150,
  })!;

  const all = [waitingOld, unsentOld, completedOld, alreadyToday];
  const rollover = rolloverQuestionMissionsForNewDay(all, '2026-12-19', 2000);

  // Nothing is wiped; original dates are preserved so user can track across days
  assert.equal(rollover.removed.length, 0);
  assert.equal(rollover.nextMissions.length, 4);
  assert.equal(
    rollover.carriedOver.map((m) => m.id).sort().join(','),
    'qm_unsent,qm_wait'
  );
  assert.equal(rollover.nextMissions.find((m) => m.id === 'qm_unsent')?.dateKey, '2026-12-17');
  assert.equal(getVisibleMissionsForDay(all, '2026-12-19').length, 4);

  // Age labels reflect original date accurately
  assert.equal(formatMissionAgeLabel('2026-12-19', '2026-12-19'), 'Today');
  assert.equal(formatMissionAgeLabel('2026-12-18', '2026-12-19'), 'Yesterday');
  assert.equal(formatMissionAgeLabel('2026-12-16', '2026-12-19'), '3d ago');
  assert.equal(formatMissionAgeLabel('2026-12-10', '2026-12-19'), 'Dec 10');
});

test('rollover prunes oldest completed missions first only when over MAX_MISSIONS', () => {
  const list = [];
  for (let i = 0; i < QUESTION_MISSION_LIMITS.MAX_MISSIONS; i++) {
    list.push(
      createQuestionMissionFromDraft({
        id: `active_${i}`,
        dateKey: '2026-12-18',
        waves: [{ subject: 'Mathematics', targetCount: 1 }],
        nowMs: 1000 + i,
      })!
    );
  }
  const oldestDone = toggleMissionDone(
    createQuestionMissionFromDraft({
      id: 'done_oldest',
      dateKey: '2026-12-10',
      waves: [{ subject: 'Physics', targetCount: 1 }],
      nowMs: 100,
    })!,
    200
  ).mission;
  const newerDone = toggleMissionDone(
    createQuestionMissionFromDraft({
      id: 'done_newer',
      dateKey: '2026-12-15',
      waves: [{ subject: 'Physics', targetCount: 1 }],
      nowMs: 500,
    })!,
    600
  ).mission;

  const rollover = rolloverQuestionMissionsForNewDay(
    [...list, newerDone, oldestDone],
    '2026-12-19',
    9000
  );
  assert.equal(rollover.nextMissions.length, QUESTION_MISSION_LIMITS.MAX_MISSIONS);
  assert.deepEqual(
    rollover.removed.map((m) => m.id).sort(),
    ['done_newer', 'done_oldest']
  );
});

test('sorting puts active first (oldest first), purely waiting second, and done last (newest first)', () => {
  const activeOld = createQuestionMissionFromDraft({
    id: 'a_old',
    dateKey: '2026-12-18',
    waves: [{ subject: 'Math', targetCount: 2 }],
    nowMs: 100,
  })!;
  const activeNew = createQuestionMissionFromDraft({
    id: 'a_new',
    dateKey: '2026-12-19',
    waves: [{ subject: 'Math', targetCount: 2 }],
    nowMs: 200,
  })!;
  const waiting = toggleWaveWaiting(
    createQuestionMissionFromDraft({
      id: 'w_1',
      dateKey: '2026-12-17',
      waves: [{ subject: 'Physics', targetCount: 2 }],
      nowMs: 50,
    })!,
    'w_1_w1',
    150
  ).mission;
  const doneEarlier = toggleMissionDone(
    createQuestionMissionFromDraft({
      id: 'd_1',
      dateKey: '2026-12-18',
      waves: [{ subject: 'Arabic', targetCount: 1 }],
      nowMs: 300,
    })!,
    400
  ).mission;
  const doneLater = toggleMissionDone(
    createQuestionMissionFromDraft({
      id: 'd_2',
      dateKey: '2026-12-19',
      waves: [{ subject: 'Arabic', targetCount: 1 }],
      nowMs: 350,
    })!,
    900
  ).mission;

  const sorted = sortQuestionMissions([doneEarlier, waiting, activeNew, doneLater, activeOld]);
  assert.deepEqual(
    sorted.map((m) => m.id),
    ['a_old', 'a_new', 'w_1', 'd_2', 'd_1']
  );

  const summary = computeQuestionMissionsSummary(sorted, '2026-12-19');
  assert.equal(summary.totalMissions, 5);
  assert.equal(summary.activeMissions, 3);
  assert.equal(summary.toSendMissions, 2);
  assert.equal(summary.waitingMissions, 1);
  assert.equal(summary.completedMissions, 2);
  assert.equal(summary.olderUnfinishedCount, 2);
});

test('editing steps (add, remove, target resize) and Unicode sanitization behave safely', () => {
  const base = sanitizeQuestionMission(
    {
      id: 'bad id!@#',
      title: 'أسئلة الرياضيات 🔥',
      dateKey: '2026-12-19',
      waves: [{ id: 'w1', subject: 'رياضيات', targetCount: 4, sentCount: 99, answeredCount: 10 }],
      createdAtMs: 500,
      updatedAtMs: 400,
    },
    'fallback',
    '2026-12-19',
    500
  );
  assert.ok(base);
  assert.equal(base.id, 'badid');
  assert.equal(base.waves[0].sentCount, 4);
  assert.equal(base.waves[0].answeredCount, 4);
  assert.equal(base.updatedAtMs, 500);

  // Cannot remove the only step
  assert.equal(removeWaveFromMission(base, 'w1', 600).waves.length, 1);

  let cur = addWaveToMission(base, { subject: 'Physics', targetCount: 5 }, 'w2', 601);
  assert.equal(cur.waves.length, 2);
  cur = updateWaveTargetCount(cur, 'w2', 2, 602).mission;
  assert.equal(cur.waves[1].targetCount, 2);
  cur = removeWaveFromMission(cur, 'w2', 603);
  assert.equal(cur.waves.length, 1);

  assert.equal(sanitizeQuestionTemplate({ name: '   ', missions: [] }, 't1'), null);
});
