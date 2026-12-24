import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COACH_JOB_MAX_AUTO_RESUMES,
  shouldAutoResumeJob,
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
    maxRequests: 18,
    resumeAttempts: 0,
    checkpoint: {
      kind: 'chat',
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
    makeRunningJob({ requestCount: 18, maxRequests: 18 })
  );
  assert.equal(overMax.resume, false);
  assert.match(overMax.reason ?? '', /maximum/i);
});
