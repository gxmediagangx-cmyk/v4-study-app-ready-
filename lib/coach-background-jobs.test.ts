import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSlimStorageCheckpoint,
  buildSplitChatRequestBody,
  COACH_JOB_MAX_AUTO_RESUMES,
  resolveNextSplitPhaseForBudget,
  shouldAutoResumeJob,
  type ChatJobCheckpoint,
  type CoachJobState,
} from './coach-background-jobs.ts';

function makeRunningJob(overrides: Partial<CoachJobState> = {}): CoachJobState {
  const now = Date.now();
  return {
    key: 'chat',
    jobId: 'cj_test_1',
    label: 'Coach Chat',
    status: 'running',
    startedAtMs: now - 5_000,
    updatedAtMs: now - 1_000,
    elapsedMs: 4_000,
    steps: [],
    requestCount: 1,
    maxRequests: 20,
    resumeAttempts: 0,
    checkpoint: {
      kind: 'chat',
      threadId: 'thread_chat_1',
      threadStorageKey: 'ruvo_mistake_coach_chat_v1',
      originalUserText: 'Help me plan',
      userMsg: {
        id: 'u1',
        role: 'user',
        text: 'Help me plan',
        language: 'en',
        viaVoice: false,
        createdAtMs: now - 5_000,
      },
      language: 'en',
      depth: 'ultra',
      baseBody: {},
      phase: 'step',
      hopIndex: 1,
      toolsUsed: [],
      seenTraceKeys: [],
      evidenceLedger: [],
      draftReply: '',
      draftCleanReply: '',
      draftActions: [],
      lastModelLabel: '',
    },
    ...overrides,
  };
}

test('shouldAutoResumeJob allows resuming a fresh running checkpoint', () => {
  const res = shouldAutoResumeJob(makeRunningJob());
  assert.equal(res.resume, true);
});

test('shouldAutoResumeJob never resumes canceled, done, or errored jobs', () => {
  assert.equal(shouldAutoResumeJob(makeRunningJob({ status: 'canceled' })).resume, false);
  assert.equal(shouldAutoResumeJob(makeRunningJob({ status: 'done' })).resume, false);
  assert.equal(shouldAutoResumeJob(makeRunningJob({ status: 'error' })).resume, false);
});

test('shouldAutoResumeJob stops looping after max resume attempts', () => {
  const res = shouldAutoResumeJob(
    makeRunningJob({ resumeAttempts: COACH_JOB_MAX_AUTO_RESUMES })
  );
  assert.equal(res.resume, false);
  assert.match(res.reason ?? '', /prevent loops/i);
});

test('shouldAutoResumeJob rejects expired jobs and truncated payloads honestly', () => {
  const expired = shouldAutoResumeJob(
    makeRunningJob({ updatedAtMs: Date.now() - 31 * 60 * 1000 })
  );
  assert.equal(expired.resume, false);
  assert.match(expired.reason ?? '', /expired/i);

  const truncated = shouldAutoResumeJob(
    makeRunningJob({ payloadTruncated: true, checkpoint: undefined })
  );
  assert.equal(truncated.resume, false);
  assert.match(truncated.reason ?? '', /too large/i);

  const overMax = shouldAutoResumeJob(
    makeRunningJob({ requestCount: 20, maxRequests: 20 })
  );
  assert.equal(overMax.resume, false);
  assert.match(overMax.reason ?? '', /maximum/i);
});

test('resolveNextSplitPhaseForBudget forces wrap instead of discarding tool steps at budget cap', () => {
  assert.equal(resolveNextSplitPhaseForBudget('step', 19, 20, true), 'step');
  assert.equal(resolveNextSplitPhaseForBudget('step', 20, 20, true), 'wrap');
  assert.equal(resolveNextSplitPhaseForBudget('step', 20, 20, false), 'step');
  assert.equal(resolveNextSplitPhaseForBudget('critic', 20, 20, true), 'critic');
});

test('buildSplitChatRequestBody strips duplicate mistakes and drops snapshot on wrap phase', () => {
  const baseBody = {
    mistakes: [{ id: 'm1' }],
    snapshot: { activeDateKey: '2026-12-25', mistakes: { entries: [{ id: 'm1' }] } },
    pastThreads: [{ id: 't1', title: 'Old chat' }],
    language: 'both',
  };
  const stepBody = buildSplitChatRequestBody({
    baseBody,
    phase: 'step',
    hopIndex: 1,
    toolsUsed: [],
    seenTraceKeys: [],
    evidenceLedger: [],
    conversationSteps: [{ type: 'user_input' }],
  });
  assert.ok('snapshot' in stepBody);
  assert.ok('pastThreads' in stepBody);
  assert.equal('mistakes' in stepBody, false);

  const wrapBody = buildSplitChatRequestBody({
    baseBody,
    phase: 'wrap',
    hopIndex: 2,
    toolsUsed: [],
    seenTraceKeys: [],
    evidenceLedger: [],
    conversationSteps: [{ type: 'user_input' }],
  });
  assert.equal('snapshot' in wrapBody, false);
  assert.equal('mistakes' in wrapBody, false);
  assert.equal('pastThreads' in wrapBody, false);
  assert.equal(wrapBody.hasToolsContext, true);
});

test('buildSlimStorageCheckpoint trims heavy history/tasks and evidence while keeping resumable context', () => {
  const job = makeRunningJob();
  const cp = job.checkpoint as ChatJobCheckpoint;
  cp.baseBody = {
    mistakes: [{ id: 'm1' }],
    pastThreads: [{ id: 't1', title: 'Old chat' }],
    snapshot: {
      activeDateKey: '2026-12-25',
      history: {
        records: Array.from({ length: 40 }, (_, i) => ({
          id: `r${i}`,
          studyTasks: [{ id: `t${i}`, title: 'Task' }],
        })),
      },
      mistakeCoach: {
        summaries: [{ id: 's1' }, { id: 's2' }, { id: 's3' }],
        chatMessages: [{ id: 'old1' }],
      },
    },
  };
  cp.evidenceLedger = Array.from({ length: 18 }, (_, i) => `ev_${i}_` + 'x'.repeat(3000));
  const slim = buildSlimStorageCheckpoint(cp) as ChatJobCheckpoint;
  const slimSnap = slim.baseBody.snapshot as {
    history: { records: Array<{ studyTasks: unknown[] }> };
    mistakeCoach: { summaries: unknown[]; chatMessages: unknown[] };
  };
  assert.equal('mistakes' in slim.baseBody, false);
  assert.equal('pastThreads' in slim.baseBody, false);
  assert.equal(slimSnap.history.records.length, 14);
  assert.equal(slimSnap.history.records[0].studyTasks.length, 0);
  assert.equal(slimSnap.mistakeCoach.summaries.length, 2);
  assert.equal(slimSnap.mistakeCoach.chatMessages.length, 0);
  assert.equal(slim.evidenceLedger.length, 10);
  assert.ok(slim.evidenceLedger[0].length <= 2000);
});

