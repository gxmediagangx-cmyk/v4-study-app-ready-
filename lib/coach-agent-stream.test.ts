import assert from 'node:assert/strict';
import test from 'node:test';
import {
  consumeCoachResponse,
  formatElapsedMs,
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
