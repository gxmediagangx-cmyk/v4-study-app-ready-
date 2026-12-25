import assert from 'node:assert/strict';
import test from 'node:test';
import type { GoogleGenAI } from '@google/genai';
import {
  buildCandidateSlots,
  clearGeminiPoolCooldowns,
  GEMINI_THINKING_MODELS,
  GEMINI_TRANSCRIBE_MODELS,
  getGeminiModelLabel,
  parseGeminiApiKeys,
  runWithGeminiKeyPool,
  type GeminiPoolError,
} from './gemini-key-pool.ts';

function fakeClientFactory(apiKey: string): GoogleGenAI {
  return { __fakeKey: apiKey } as unknown as GoogleGenAI;
}

test('parseGeminiApiKeys reads numbered (up to 20) and comma-separated keys in order and deduplicates', () => {
  const keys = parseGeminiApiKeys({
    GEMINI_API_KEY: ' key_one ',
    GEMINI_API_KEY_2: 'key_two',
    GEMINI_API_KEY_3: 'key_one', // duplicate
    GEMINI_API_KEY_6: 'key_six',
    GEMINI_API_KEY_20: 'key_twenty',
    GEMINI_API_KEYS: 'key_three, key_two\nkey_four',
  });
  assert.deepEqual(keys, ['key_one', 'key_two', 'key_six', 'key_twenty', 'key_three', 'key_four']);
});

test('strongest-model-first loop tries Helium across ALL keys before Hydrogen', async () => {
  clearGeminiPoolCooldowns();
  const env = {
    GEMINI_API_KEY: 'k1',
    GEMINI_API_KEY_2: 'k2',
    GEMINI_API_KEY_3: 'k3',
  };

  const slots = buildCandidateSlots(
    ['k1', 'k2', 'k3'],
    GEMINI_THINKING_MODELS,
    1000
  );
  assert.deepEqual(
    slots.map((s) => `${s.model}:${s.keyIndex}`),
    [
      'gemini-helium:0',
      'gemini-helium:1',
      'gemini-helium:2',
      'gemini-4-hydrogen:0',
      'gemini-4-hydrogen:1',
      'gemini-4-hydrogen:2',
    ]
  );

  // All 3 Helium keys hit 429 -> should rotate k1->k2->k3 on Helium, then succeed on k1 Hydrogen!
  const calls: string[] = [];
  const res = await runWithGeminiKeyPool({
    models: GEMINI_THINKING_MODELS,
    env,
    clientFactory: fakeClientFactory,
    execute: async ({ model, keyIndex }) => {
      calls.push(`${model}:${keyIndex}`);
      if (model === 'gemini-helium') {
        const err = new Error('RESOURCE_EXHAUSTED: quota exceeded per day') as GeminiPoolError;
        err.status = 429;
        throw err;
      }
      return `ok-${model}-${keyIndex}`;
    },
  });

  assert.deepEqual(calls, [
    'gemini-helium:0',
    'gemini-helium:1',
    'gemini-helium:2',
    'gemini-4-hydrogen:0',
  ]);
  assert.equal(res.result, 'ok-gemini-4-hydrogen-0');
  assert.equal(res.modelLabel, 'Gemini 4 Hydrogen');

  // Next call should skip the cooled-down Helium keys and go straight to Hydrogen!
  const secondCalls: string[] = [];
  const res2 = await runWithGeminiKeyPool({
    models: GEMINI_THINKING_MODELS,
    env,
    clientFactory: fakeClientFactory,
    execute: async ({ model, keyIndex }) => {
      secondCalls.push(`${model}:${keyIndex}`);
      return 'fast-backup';
    },
  });
  assert.deepEqual(secondCalls, ['gemini-4-hydrogen:0']);
  assert.equal(res2.result, 'fast-backup');
  clearGeminiPoolCooldowns();
});

test('invalid key (401/403) is skipped across all models immediately', async () => {
  clearGeminiPoolCooldowns();
  const calls: string[] = [];
  const res = await runWithGeminiKeyPool({
    models: GEMINI_THINKING_MODELS,
    env: { GEMINI_API_KEY: 'bad_key', GEMINI_API_KEY_2: 'good_key' },
    clientFactory: fakeClientFactory,
    execute: async ({ model, keyIndex }) => {
      calls.push(`${model}:${keyIndex}`);
      if (keyIndex === 0) {
        const err = new Error('API_KEY_INVALID') as GeminiPoolError;
        err.status = 401;
        throw err;
      }
      return 'recovered';
    },
  });

  assert.deepEqual(calls, ['gemini-helium:0', 'gemini-helium:1']);
  assert.equal(res.model, 'gemini-helium');
  assert.equal(res.keyIndex, 1);
  assert.equal(res.result, 'recovered');
  clearGeminiPoolCooldowns();
});

test('transcription pool stays strictly on gemini-3.5-transcribe and never uses Helium/Hydrogen', async () => {
  clearGeminiPoolCooldowns();
  assert.deepEqual([...GEMINI_TRANSCRIBE_MODELS], ['gemini-3.5-transcribe']);
  assert.equal(getGeminiModelLabel('gemini-3.5-transcribe'), 'Gemini 3.5 Transcribe');

  const modelsSeen: string[] = [];
  const res = await runWithGeminiKeyPool({
    models: GEMINI_TRANSCRIBE_MODELS,
    apiVersion: 'v1beta',
    env: { GEMINI_API_KEY: 'k1', GEMINI_API_KEY_2: 'k2' },
    clientFactory: fakeClientFactory,
    execute: async ({ model, keyIndex }) => {
      modelsSeen.push(`${model}:${keyIndex}`);
      if (keyIndex === 0) {
        const err = new Error('rate limit') as GeminiPoolError;
        err.status = 429;
        throw err;
      }
      return 'transcript ok';
    },
  });
  assert.deepEqual(modelsSeen, ['gemini-3.5-transcribe:0', 'gemini-3.5-transcribe:1']);
  assert.equal(res.result, 'transcript ok');
  clearGeminiPoolCooldowns();
});

test('surfaces allQuotaExhausted when every key and model hits 429, and stops fast on 400', async () => {
  clearGeminiPoolCooldowns();
  await assert.rejects(
    () =>
      runWithGeminiKeyPool({
        models: GEMINI_THINKING_MODELS,
        env: { GEMINI_API_KEY: 'k1' },
        clientFactory: fakeClientFactory,
        execute: async () => {
          const err = new Error('quota exceeded') as GeminiPoolError;
          err.status = 429;
          throw err;
        },
      }),
    (err: GeminiPoolError) => err.allQuotaExhausted === true && err.status === 429
  );

  clearGeminiPoolCooldowns();
  let badReqAttempts = 0;
  await assert.rejects(
    () =>
      runWithGeminiKeyPool({
        models: GEMINI_THINKING_MODELS,
        env: { GEMINI_API_KEY: 'k1', GEMINI_API_KEY_2: 'k2' },
        clientFactory: fakeClientFactory,
        execute: async () => {
          badReqAttempts += 1;
          const err = new Error('Malformed JSON schema') as GeminiPoolError;
          err.status = 400;
          throw err;
        },
      }),
    (err: GeminiPoolError) => err.status === 400
  );
  assert.equal(badReqAttempts, 1);
  clearGeminiPoolCooldowns();
});

test('noKeysConfigured error is thrown cleanly when env has zero keys', async () => {
  await assert.rejects(
    () =>
      runWithGeminiKeyPool({
        models: GEMINI_THINKING_MODELS,
        env: {},
        execute: async () => 'never',
      }),
    (err: GeminiPoolError) => err.noKeysConfigured === true && err.status === 503
  );
});

test('mixed quota exhaustion and timeouts across keys preserve both diagnostic flags', async () => {
  clearGeminiPoolCooldowns();
  await assert.rejects(
    () =>
      runWithGeminiKeyPool({
        models: ['gemini-helium'],
        env: { GEMINI_API_KEY: 'k1', GEMINI_API_KEY_2: 'k2' },
        clientFactory: fakeClientFactory,
        execute: async ({ keyIndex }) => {
          if (keyIndex === 0) {
            const err = new Error('quota exceeded') as GeminiPoolError;
            err.status = 429;
            throw err;
          }
          const timeoutErr = new Error('Request timed out') as GeminiPoolError;
          timeoutErr.status = 504;
          throw timeoutErr;
        },
      }),
    (err: GeminiPoolError) =>
      err.allQuotaExhausted === true && err.timedOut === true && err.status === 504
  );
  clearGeminiPoolCooldowns();
});

