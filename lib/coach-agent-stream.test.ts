import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAgentFailureSummary,
  compactConversationStepsForBudget,
  consumeCoachResponse,
  createCoachNdjsonResponse,
  formatElapsedMs,
  formatPoolFailureReason,
  mergeAgentSteps,
  sanitizeCoachAgentSteps,
  upsertAgentStep,
  type CoachAgentStep,
} from './coach-agent-stream.ts';

test('formatElapsedMs renders milliseconds, seconds, and minutes cleanly', () => {
  assert.equal(formatElapsedMs(0), '1ms');
  assert.equal(formatElapsedMs(450), '450ms');
  assert.equal(formatElapsedMs(1000), '1s');
  assert.equal(formatElapsedMs(14_200), '14s');
  assert.equal(formatElapsedMs(60_000), '1m');
  assert.equal(formatElapsedMs(123_000), '2m 3s');
  assert.equal(formatElapsedMs(600_000), '10m');
});

test('upsertAgentStep updates existing step by id without duplicating', () => {
  const base: CoachAgentStep = {
    id: 'm1',
    kind: 'thinking',
    label: 'Thinking with Gemini Helium',
    status: 'running',
    startedAtMs: 1000,
  };
  const afterInsert = upsertAgentStep([], base);
  assert.equal(afterInsert.length, 1);

  const afterUpdate = upsertAgentStep(afterInsert, {
    ...base,
    label: 'Thought for 1m 7s',
    status: 'done',
    durationMs: 67_000,
  });
  assert.equal(afterUpdate.length, 1);
  assert.equal(afterUpdate[0].status, 'done');
  assert.equal(afterUpdate[0].durationMs, 67_000);
});

test('mergeAgentSteps combines multi-request steps without duplicating ids', () => {
  const a: CoachAgentStep = {
    id: 'hop0',
    kind: 'thinking',
    label: 'Hop 1 running',
    status: 'running',
    startedAtMs: 1,
  };
  const b: CoachAgentStep = {
    id: 'hop0',
    kind: 'thinking',
    label: 'Hop 1 done',
    status: 'done',
    startedAtMs: 1,
    durationMs: 500,
  };
  const c: CoachAgentStep = {
    id: 'hop1',
    kind: 'tool',
    label: 'Read schedule',
    status: 'done',
    startedAtMs: 600,
  };
  const merged = mergeAgentSteps([a], [b, c]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].label, 'Hop 1 done');
  assert.equal(merged[1].id, 'hop1');
});

test('compactConversationStepsForBudget preserves user prompt and trims older tool outputs first', () => {
  const steps = [
    { type: 'user_input', content: [{ type: 'text', text: 'Original prompt' }] },
    { type: 'function_result', call_id: 'c1', name: 'old_tool', result: 'x'.repeat(20_000) },
    { type: 'function_result', call_id: 'c2', name: 'mid_tool', result: 'y'.repeat(2_000) },
    { type: 'function_result', call_id: 'c3', name: 'new_tool', result: 'z'.repeat(2_000) },
    { type: 'function_result', call_id: 'c4', name: 'newest_tool', result: 'w'.repeat(1_000) },
    { type: 'function_result', call_id: 'c5', name: 'tail_tool', result: 'v'.repeat(1_000) },
  ];
  const compacted = compactConversationStepsForBudget(steps, 10_000);
  assert.ok(JSON.stringify(compacted).length <= 10_000);
  assert.equal(
    (compacted[0].content as Array<{ text: string }>)[0].text,
    'Original prompt'
  );
  assert.match(String(compacted[1].result), /truncated older tool output/);
  assert.equal(String(compacted[5].result).length, 1_000);
});

test('consumeCoachResponse parses chunked NDJSON stream with steps and final result', async () => {
  const encoder = new TextEncoder();
  const payload = [
    JSON.stringify({
      type: 'step',
      step: {
        id: 'prep',
        kind: 'prepare',
        label: 'Prepared 30 mistakes',
        status: 'done',
        startedAtMs: 1,
        durationMs: 4,
      },
    }),
    JSON.stringify({ type: 'heartbeat', elapsedMs: 10_000, ts: 10_001 }),
    JSON.stringify({
      type: 'result',
      data: { reply: 'Hello' },
      elapsedMs: 12_345,
      steps: [
        {
          id: 'prep',
          kind: 'prepare',
          label: 'Prepared 30 mistakes',
          status: 'done',
          startedAtMs: 1,
          durationMs: 4,
        },
      ],
    }),
  ].join('\n') + '\n';

  // Split intentionally mid-JSON line to verify buffering across chunks
  const mid = Math.floor(payload.length / 2);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(payload.slice(0, mid)));
      controller.enqueue(encoder.encode(payload.slice(mid)));
      controller.close();
    },
  });

  const seenSteps: string[] = [];
  let seenHeartbeat = 0;
  const res = new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' },
  });

  const out = await consumeCoachResponse<{ reply: string }>(res, {
    onStep: (s) => seenSteps.push(s.id),
    onHeartbeat: (ms) => {
      seenHeartbeat = ms;
    },
  });

  assert.equal(out.ok, true);
  assert.equal(out.data?.reply, 'Hello');
  assert.equal(out.elapsedMs, 12_345);
  assert.deepEqual(seenSteps, ['prep']);
  assert.equal(seenHeartbeat, 10_000);
  assert.equal(out.steps.length, 1);
});

test('consumeCoachResponse reports real HTTP status on non-JSON proxy failure (e.g. HTML 504)', async () => {
  const res = new Response('<html>Gateway Timeout</html>', {
    status: 504,
    headers: { 'Content-Type': 'text/html' },
  });
  const out = await consumeCoachResponse(res);
  assert.equal(out.ok, false);
  assert.equal(out.status, 504);
  assert.match(out.error ?? '', /504/);
});

test('consumeCoachResponse preserves failed step trace if stream terminates mid-run', async () => {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          JSON.stringify({
            type: 'step',
            step: {
              id: 'k1',
              kind: 'retry',
              label: 'Gemini Helium (Key #1) hit rate limit (429)',
              status: 'retrying',
              startedAtMs: 100,
              errorCode: 429,
            },
          }) + '\n'
        )
      );
      controller.close();
    },
  });
  const res = new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'application/x-ndjson' },
  });
  const out = await consumeCoachResponse(res);
  assert.equal(out.ok, false);
  assert.equal(out.steps.length, 1);
  assert.equal(out.steps[0].errorCode, 429);
});

test('sanitizeCoachAgentSteps filters invalid entries and caps length', () => {
  const clean = sanitizeCoachAgentSteps([
    null,
    { id: 'a', label: '', status: 'done' },
    { id: 'b', kind: 'tool', label: 'Searched mistakes', status: 'done', durationMs: 12 },
    { id: 'b', kind: 'tool', label: 'Duplicate id', status: 'done' },
  ]);
  assert.equal(clean.length, 1);
  assert.equal(clean[0].id, 'b');
  assert.equal(clean[0].label, 'Searched mistakes');
});

test('formatPoolFailureReason maps failure reasons and HTTP status codes honestly', () => {
  assert.equal(formatPoolFailureReason('timeout', 504), 'timed out (HTTP 504)');
  assert.equal(formatPoolFailureReason('quota', 429), 'rate limit (HTTP 429)');
  assert.equal(formatPoolFailureReason('daily_quota', null), 'daily quota reached');
  assert.equal(formatPoolFailureReason('auth', 401), 'key rejected (HTTP 401)');
  assert.equal(formatPoolFailureReason('aborted', null), 'stopped');
});

test('buildAgentFailureSummary returns null on clean runs and honest summary on failures', () => {
  const cleanSteps: CoachAgentStep[] = [
    {
      id: 's1',
      kind: 'thinking',
      label: 'Thought for 2s',
      status: 'done',
      startedAtMs: 1,
      durationMs: 2000,
    },
  ];
  assert.equal(buildAgentFailureSummary(cleanSteps), null);

  const failedSteps: CoachAgentStep[] = [
    {
      id: 'r1',
      kind: 'retry',
      label: 'Gemini 3.5 Transcribe · Key #1 rate limit (HTTP 429)',
      detail: 'Quota exceeded — trying next slot',
      status: 'retrying',
      startedAtMs: 1,
      errorCode: 429,
    },
    {
      id: 'f1',
      kind: 'error',
      label: 'Gemini 3.5 Transcribe · Key #2 timed out (HTTP 504)',
      detail: 'Request exceeded 30s timeout',
      status: 'failed',
      startedAtMs: 2,
      errorCode: 504,
    },
  ];
  const summary = buildAgentFailureSummary(failedSteps, 'Voice clip took too long to transcribe.');
  assert.ok(summary);
  assert.equal(summary.failedCount, 1);
  assert.equal(summary.retryCount, 1);
  assert.equal(summary.errorCode, 504);
  assert.match(summary.headline, /timed out/i);
  assert.equal(summary.reason, 'Voice clip took too long to transcribe.');
});

test('createCoachNdjsonResponse omits HTTP/2-forbidden Connection header', async () => {
  const res = createCoachNdjsonResponse<{ ok: boolean }>(undefined, async (ctx) => {
    ctx.succeed({ ok: true });
  });
  assert.equal(res.headers.get('connection'), null);
  assert.equal(res.headers.get('x-accel-buffering'), 'no');
  assert.match(res.headers.get('content-type') ?? '', /application\/x-ndjson/);
  const consumed = await consumeCoachResponse<{ ok: boolean }>(res);
  assert.equal(consumed.ok, true);
  assert.equal(consumed.data?.ok, true);
});

test('consumeCoachResponse catches mid-stream read errors with real detail and steps', async () => {
  const encoder = new TextEncoder();
  let errored = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          JSON.stringify({
            type: 'step',
            step: {
              id: 'm1',
              kind: 'thinking',
              label: 'Thinking with Gemini Helium · Key #1',
              status: 'running',
              startedAtMs: 10,
            },
          }) + '\n'
        )
      );
    },
    pull(controller) {
      if (!errored) {
        errored = true;
        controller.error(new TypeError('ERR_HTTP2_PROTOCOL_ERROR'));
      }
    },
  });
  const res = new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' },
  });
  const out = await consumeCoachResponse(res);
  assert.equal(out.ok, false);
  assert.equal(out.status, 0);
  assert.equal(out.steps.length, 1);
  assert.equal(out.steps[0].id, 'm1');
  assert.match(out.error ?? '', /ERR_HTTP2_PROTOCOL_ERROR/);
});
