import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractInteractionText,
  formatSafeUpstreamError,
  isTimeoutError,
  sanitizeStepsForNextTurn,
  scrubSecretsFromErrorText,
} from './gemini-interactions-utils.ts';
import {
  clearGeminiPoolCooldowns,
  GEMINI_THINKING_MODELS,
  runWithGeminiKeyPool,
} from './gemini-key-pool.ts';
import {
  composeMistakeCoachChatSystemInstruction,
  composeMistakeCoachSystemInstruction,
  composeProblemSolverSystemInstruction,
  composeUltraChatCriticInstruction,
  composeUltraPlanCriticInstruction,
  DEFAULT_PROBLEM_SOLVER_SKILLS,
  sanitizeMistakePerspective,
} from './mistake-coach-skills.ts';

test('extractInteractionText combines multiple model_output text parts and skips non-text parts', () => {
  const text = extractInteractionText({
    output_text: 'only tail',
    steps: [
      { type: 'thought', signature: 'sig_1', summary: [{ type: 'text', text: 'internal' }] },
      {
        type: 'model_output',
        content: [
          { type: 'text', text: 'Part 1. ' },
          { type: 'image', data: 'ignored' },
        ],
      },
      {
        type: 'model_output',
        content: [{ type: 'text', text: 'Part 2.' }],
      },
    ],
  });
  assert.equal(text, 'Part 1. Part 2.');
});

test('extractInteractionText falls back to output_text when steps are absent or empty', () => {
  assert.equal(extractInteractionText({ output_text: '  hello world  ', steps: [] }), 'hello world');
  assert.equal(extractInteractionText({ output_text: undefined, steps: [] }), '');
  assert.equal(extractInteractionText(null), '');
});

test('sanitizeStepsForNextTurn strips unknown fields and preserves valid tool continuation steps', () => {
  const cleaned = sanitizeStepsForNextTurn([
    {
      type: 'thought',
      signature: 'sig_abc',
      extraServerField: 'drop-me',
    },
    {
      type: 'thought',
      // No signature and no summary -> should be omitted
    },
    {
      type: 'function_call',
      id: 'call_1',
      name: 'search_mistakes',
      arguments: { query: 'Physics' },
      debugInfo: { latency: 99 },
    },
    {
      type: 'model_output',
      error: { code: 0, message: 'drop' },
      content: [
        { type: 'text', text: 'Checking now.' },
        { type: 'unknown', foo: 'bar' },
      ],
    },
    {
      type: 'function_result',
      call_id: 'call_1',
      name: 'search_mistakes',
      result: { count: 2 },
    },
  ]);

  assert.equal(cleaned.length, 4);
  assert.deepEqual(cleaned[0], { type: 'thought', signature: 'sig_abc' });
  assert.deepEqual(cleaned[1], {
    type: 'function_call',
    id: 'call_1',
    name: 'search_mistakes',
    arguments: { query: 'Physics' },
  });
  assert.deepEqual(cleaned[2], {
    type: 'model_output',
    content: [{ type: 'text', text: 'Checking now.' }],
  });
  assert.deepEqual(cleaned[3], {
    type: 'function_result',
    call_id: 'call_1',
    name: 'search_mistakes',
    result: '{"count":2}',
  });
});

test('scrubSecretsFromErrorText and formatSafeUpstreamError never leak keys or bearer tokens', () => {
  const raw = 'Failed with key AIzaSyFAKEKEYVALUE0123456789abcdefghijk and Bearer secret.jwt.token';
  const scrubbed = scrubSecretsFromErrorText(raw);
  assert.ok(!scrubbed.includes('AIzaSyFAKEKEYVALUE'));
  assert.ok(!scrubbed.includes('secret.jwt.token'));
  assert.ok(scrubbed.includes('[REDACTED_KEY]'));
  assert.ok(scrubbed.includes('Bearer [REDACTED]'));

  const formatted = formatSafeUpstreamError({
    status: 400,
    name: 'ApiError',
    message: raw,
  });
  assert.ok(formatted.startsWith('HTTP 400 ApiError:'));
  assert.ok(!formatted.includes('AIzaSyFAKEKEYVALUE'));
});

test('isTimeoutError detects AbortError, TimeoutError, and deadline messages', () => {
  assert.equal(isTimeoutError({ name: 'TimeoutError', message: 'slow' }), true);
  assert.equal(isTimeoutError({ name: 'AbortError', message: 'aborted' }), true);
  assert.equal(isTimeoutError(new Error('Request timed out after 30s')), true);
  assert.equal(isTimeoutError(new Error('Invalid JSON')), false);
});

test('runWithGeminiKeyPool rotates to next key/model cleanly when first attempt times out', async () => {
  clearGeminiPoolCooldowns();
  const attempted: string[] = [];

  const out = await runWithGeminiKeyPool({
    models: GEMINI_THINKING_MODELS,
    env: { GEMINI_API_KEY: 'key_one', GEMINI_API_KEY_2: 'key_two' },
    timeoutMs: 40,
    clientFactory: () => ({}) as never,
    execute: async ({ model, keyIndex }) => {
      attempted.push(`${model}:${keyIndex}`);
      if (attempted.length === 1) {
        return new Promise<string>(() => {
          // Intentionally hang past timeoutMs
        });
      }
      return 'recovered';
    },
  });

  assert.equal(out.result, 'recovered');
  assert.deepEqual(attempted, ['gemini-helium:0', 'gemini-helium:1']);
  clearGeminiPoolCooldowns();
});

test('composeProblemSolverSystemInstruction enforces non-dogmatic trade-off reasoning across modes and languages', () => {
  assert.equal(sanitizeMistakePerspective('unknown'), 'balanced');
  assert.equal(sanitizeMistakePerspective('first-principles'), 'first-principles');
  assert.equal(sanitizeMistakePerspective('guardrails'), 'guardrails');

  const balanced = composeProblemSolverSystemInstruction({
    language: 'both',
    perspective: 'balanced',
    activeSkills: DEFAULT_PROBLEM_SOLVER_SKILLS,
    hasLiveTools: true,
  });

  assert.ok(balanced.includes('NEVER 1+1=2'));
  assert.ok(balanced.includes('HELP solve today'));
  assert.ok(balanced.includes('ENGLISH + ARABIC'));
  assert.ok(balanced.includes('search_mistakes'));
  assert.ok(balanced.includes('SKILL [CAUSE & EFFECT]'));
  assert.ok(balanced.includes('SKILL [HIDDEN TRAPS]'));
  assert.ok(balanced.includes('Flip side'));

  const firstPrinciples = composeProblemSolverSystemInstruction({
    language: 'ar',
    perspective: 'first-principles',
    activeSkills: ['exam-shield'],
    hasLiveTools: false,
  });
  assert.ok(firstPrinciples.includes('FRESH ANGLE FIRST'));
  assert.ok(firstPrinciples.includes('ARABIC ONLY'));
  assert.ok(firstPrinciples.includes('SKILL [EXAM MISTAKES]'));
  assert.ok(!firstPrinciples.includes('search_mistakes'));

  const guardrails = composeProblemSolverSystemInstruction({
    language: 'en',
    perspective: 'guardrails',
    activeSkills: [
      'resistance-decoder',
      'exam-mistake-autopsy',
      'late-night-triage',
      'spaced-revision-radar',
    ],
    hasLiveTools: true,
  });
  assert.ok(guardrails.includes('WATCH OLD TRAPS'));
  assert.ok(guardrails.includes('ENGLISH ONLY'));
  assert.ok(guardrails.includes('20 TOOLS'));
  assert.ok(guardrails.includes('SKILL [RESISTANCE DECODER]'));
  assert.ok(guardrails.includes('SKILL [EXAM MISTAKE AUTOPSY]'));
  assert.ok(guardrails.includes('SKILL [LATE-NIGHT TRIAGE]'));
  assert.ok(guardrails.includes('SKILL [SPACED REVISION RADAR]'));
});

test('all three coach prompt builders frame Daily Notes and Schedule as neutral open context', () => {
  const planPrompt = composeMistakeCoachSystemInstruction('daily-guard', ['pattern-hunter'], false, 'both');
  assert.ok(planPrompt.includes('OPEN CONTEXT RULE'));
  assert.ok(planPrompt.includes('neutral raw data'));

  const chatPrompt = composeMistakeCoachChatSystemInstruction('both', 'daily-guard', true);
  assert.ok(chatPrompt.includes('OPEN CONTEXT & FLEXIBILITY'));
  assert.ok(chatPrompt.includes('search_day_notes'));
  assert.ok(chatPrompt.includes('NOT a script'));

  const solverPrompt = composeProblemSolverSystemInstruction({
    language: 'both',
    hasLiveTools: true,
  });
  assert.ok(solverPrompt.includes('ADAPTIVE RESPONSE GUIDE'));
  assert.ok(solverPrompt.includes('open raw context'));
  assert.ok(solverPrompt.includes('search_day_notes'));
});

test('Ultra critic prompt builders enforce grounding, quality gates, and bilingual language rules', () => {
  const chatCriticAr = composeUltraChatCriticInstruction('ar');
  assert.match(chatCriticAr, /Ultra Critic/);
  assert.match(chatCriticAr, /Grounding/);
  assert.match(chatCriticAr, /ARABIC ONLY/);
  assert.match(chatCriticAr, /ruvo-actions/);

  const planCriticBoth = composeUltraPlanCriticInstruction('both');
  assert.match(planCriticBoth, /Ultra Critic/);
  assert.match(planCriticBoth, /ifThenCue/);
  assert.match(planCriticBoth, /firstTenSecAction/);
  assert.match(planCriticBoth, /ENGLISH \+ ARABIC TOGETHER/);
});

