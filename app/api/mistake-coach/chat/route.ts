import { NextRequest, NextResponse } from 'next/server';
import {
  formatClockContextForPrompt,
  formatRecentAndAllTimeProgress,
  sanitizeClientClockContext,
} from '@/lib/coach-clock-and-balance';
import {
  COACH_READ_TOOLS,
  computeCrossAppSignals,
  executeCoachReadTool,
  formatCrossAppSignalsDigest,
  formatToolTraceForUi,
  isValidCoachReadToolName,
  sanitizeCoachReasoningDepth,
  serializeToolResultSafely,
  type CoachToolTrace,
} from '@/lib/coach-intelligence';
import {
  extractCoachActionProposals,
  formatCoachMemoryForPrompt,
  sanitizeCoachMemory,
} from '@/lib/coach-memory';
import {
  buildQuickIntentInstruction,
  sanitizeCoachQuickIntent,
} from '@/lib/coach-voice-intent';
import { checkRateLimit, extractBearerToken, getClientIp } from '@/lib/codex-server';
import type { RuvoCodexSnapshot } from '@/lib/daily-tracker';
import { verifyFirebaseIdToken } from '@/lib/firebase-auth-server';
import {
  extractInteractionText,
  formatSafeUpstreamError,
  isTimeoutError,
  sanitizeStepsForNextTurn,
} from '@/lib/gemini-interactions-utils';
import {
  GEMINI_THINKING_MODELS,
  getUpstreamStatus,
  isKeyAuthError,
  isQuotaError,
  parseGeminiApiKeys,
  runWithGeminiKeyPool,
  type GeminiPoolError,
} from '@/lib/gemini-key-pool';
import {
  buildMistakeCoachChatContext,
  composeMistakeCoachChatSystemInstruction,
  composeProblemSolverSystemInstruction,
  DEFAULT_PROBLEM_SOLVER_SKILLS,
  MISTAKE_COACH_CHAT_LIMITS,
  sanitizeMistakeCoachChatMessages,
  sanitizeMistakeCoachLanguage,
  sanitizeMistakeCoachMode,
  sanitizeMistakeCoachSkills,
  sanitizeMistakePerspective,
  type MistakeCoachSummary,
  type MistakeCoachWorkspace,
} from '@/lib/mistake-coach';
import { sanitizeMistakesList, type MistakeEntry } from '@/lib/mistakes-domain';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_REQUEST_BYTES = 2.5 * 1024 * 1024;

function isSameOriginAllowed(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  let originHost = '';
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  const hostHeader = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!hostHeader) return true;
  return originHost === hostHeader;
}

function isUsableSnapshot(raw: unknown): raw is RuvoCodexSnapshot {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const s = raw as Record<string, unknown>;
  return (
    typeof s.activeDateKey === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(s.activeDateKey) &&
    Boolean(s.mistakes && typeof s.mistakes === 'object') &&
    Boolean(s.history && typeof s.history === 'object') &&
    Boolean(s.overview && typeof s.overview === 'object')
  );
}

interface RawInteractionStep {
  type?: string;
  id?: string;
  name?: string;
  arguments?: unknown;
  [key: string]: unknown;
}

export async function POST(req: NextRequest) {
  if (!isSameOriginAllowed(req)) {
    return NextResponse.json(
      { error: 'Cross-origin request blocked.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let callerKey = getClientIp(req.headers);
  const authToken = extractBearerToken(req.headers.get('authorization'), 8192);
  if (authToken) {
    const verified = await verifyFirebaseIdToken(authToken);
    if (!verified) {
      return NextResponse.json(
        { error: 'Your sign-in session expired. Please sign in again and retry.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    callerKey = `uid:${verified.uid}`;
  }

  const rate = checkRateLimit(`mistake-coach-chat:${callerKey}`, 25, 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Please wait a moment before sending another message.' },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': String(rate.retryAfterSec),
        },
      }
    );
  }

  if (parseGeminiApiKeys().length === 0) {
    return NextResponse.json(
      {
        error:
          'Mistake Coach Chat needs GEMINI_API_KEY in your Vercel Environment Variables (or hosting secrets).',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let rawBody = '';
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json(
      { error: 'Could not read your message.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (Buffer.byteLength(rawBody, 'utf8') > MAX_REQUEST_BYTES) {
    return NextResponse.json(
      { error: 'Your data bundle is too large for one message. Try clearing old chat history and retrying.' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: {
    messages?: unknown;
    mistakes?: unknown;
    activeSummary?: unknown;
    todayDateKey?: unknown;
    language?: unknown;
    mode?: unknown;
    depth?: unknown;
    snapshot?: unknown;
    memory?: unknown;
    clientClock?: unknown;
    intent?: unknown;
    workspace?: unknown;
    perspective?: unknown;
    activeSkills?: unknown;
  };
  try {
    body = JSON.parse(rawBody) as typeof body;
  } catch {
    return NextResponse.json(
      { error: 'Invalid chat request.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const messages = sanitizeMistakeCoachChatMessages(body.messages);
  if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
    return NextResponse.json(
      { error: 'Please type or dictate a message first.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const workspace: MistakeCoachWorkspace =
    body.workspace === 'problem-solver' ? 'problem-solver' : 'chat';
  const language = sanitizeMistakeCoachLanguage(body.language);
  const mode = sanitizeMistakeCoachMode(body.mode);
  const perspective = sanitizeMistakePerspective(body.perspective);
  const activeSkills =
    workspace === 'problem-solver'
      ? sanitizeMistakeCoachSkills(
          Array.isArray(body.activeSkills) && body.activeSkills.length > 0
            ? body.activeSkills
            : DEFAULT_PROBLEM_SOLVER_SKILLS
        )
      : sanitizeMistakeCoachSkills(body.activeSkills, mode);
  const depth = sanitizeCoachReasoningDepth(body.depth);
  const thinkingLevel = depth === 'deep' ? 'high' : 'medium';
  const maxToolHops = depth === 'deep' ? 5 : 3;

  const snapshot = isUsableSnapshot(body.snapshot) ? body.snapshot : null;
  const hasLiveTools = Boolean(snapshot);

  const todayDateKey =
    snapshot?.activeDateKey ||
    (typeof body.todayDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.todayDateKey)
      ? body.todayDateKey
      : undefined);

  const cleanMistakes = snapshot
    ? snapshot.mistakes.entries ?? []
    : Array.isArray(body.mistakes)
      ? sanitizeMistakesList(body.mistakes as Partial<MistakeEntry>[])
      : [];

  const activeSummary =
    body.activeSummary && typeof body.activeSummary === 'object'
      ? (body.activeSummary as Partial<MistakeCoachSummary>)
      : snapshot?.mistakeCoach?.summaries?.[0] ?? null;

  const baseContext = buildMistakeCoachChatContext({
    mistakes: cleanMistakes,
    activeSummary,
    todayDateKey,
    language,
  });

  const crossAppDigest = snapshot
    ? formatCrossAppSignalsDigest(computeCrossAppSignals(snapshot))
    : '';

  const cleanMemory = sanitizeCoachMemory(body.memory);
  const memoryDigest = formatCoachMemoryForPrompt(cleanMemory, todayDateKey);

  const rawClock = sanitizeClientClockContext(body.clientClock);
  const clockDigest = formatClockContextForPrompt(
    rawClock && !rawClock.targetBedtime && cleanMemory.targetBedtime
      ? sanitizeClientClockContext({ ...rawClock, targetBedtime: cleanMemory.targetBedtime })
      : rawClock
  );

  const progressDigest = snapshot
    ? formatRecentAndAllTimeProgress(snapshot, todayDateKey)
    : '';

  const systemInstruction =
    workspace === 'problem-solver'
      ? composeProblemSolverSystemInstruction({
          language,
          activeSkills,
          perspective,
          hasLiveTools,
        })
      : composeMistakeCoachChatSystemInstruction(language, mode, hasLiveTools);

  const recentMessages = messages.slice(-MISTAKE_COACH_CHAT_LIMITS.MAX_PROMPT_MESSAGES);
  const conversationTranscript = recentMessages
    .map((m) => `${m.role === 'user' ? 'Student' : 'Coach'}: ${m.text}`)
    .join('\n\n');

  const quickIntentInstruction = buildQuickIntentInstruction(
    sanitizeCoachQuickIntent(body.intent)
  );

  const inputPrompt = [
    clockDigest ? `${clockDigest}\n` : '',
    memoryDigest ? `${memoryDigest}\n` : '',
    progressDigest ? `${progressDigest}\n` : '',
    crossAppDigest ? `${crossAppDigest}\n` : '',
    baseContext,
    '',
    'RECENT CONVERSATION:',
    conversationTranscript,
    quickIntentInstruction ? `\n${quickIntentInstruction}` : '',
    '',
    'Reply directly to the Student’s latest message above.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    if (!snapshot) {
      const pooled = await runWithGeminiKeyPool({
        models: GEMINI_THINKING_MODELS,
        timeoutMs: workspace === 'problem-solver' ? 48_000 : 36_000,
        maxAttempts: 2,
        execute: async ({ ai, model }) =>
          ai.interactions.create({
            model,
            system_instruction: systemInstruction,
            input: inputPrompt,
            generation_config: {
              thinking_level: thinkingLevel,
            },
            store: false,
          }),
      });

      const rawReply = extractInteractionText(pooled.result);
      if (!rawReply) {
        return NextResponse.json(
          { error: 'The coach returned an empty reply. Please try asking again.' },
          { status: 502, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      const { cleanText, actions } = extractCoachActionProposals(rawReply);

      return NextResponse.json(
        {
          reply: cleanText,
          actions,
          language,
          depth,
          workspace,
          ...(workspace === 'problem-solver' ? { perspective } : {}),
          toolsUsed: [],
          modelUsed: pooled.modelLabel,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // Multi-hop stateless function calling (store: false lets any hop rotate keys/models seamlessly!)
    const toolsUsed: CoachToolTrace[] = [];
    const seenTraceKeys = new Set<string>();
    const conversationSteps: Array<Record<string, unknown>> = [
      {
        type: 'user_input',
        content: [{ type: 'text', text: inputPrompt }],
      },
    ];

    let finalReply = '';
    let lastModelLabel = '';

    for (let hop = 0; hop < maxToolHops; hop++) {
      const pooled = await runWithGeminiKeyPool({
        models: GEMINI_THINKING_MODELS,
        timeoutMs: 32_000,
        maxAttempts: 4,
        execute: async ({ ai, model }) =>
          ai.interactions.create({
            model,
            system_instruction: systemInstruction,
            input: conversationSteps as unknown as Parameters<
              typeof ai.interactions.create
            >[0]['input'],
            tools: COACH_READ_TOOLS as unknown as Parameters<
              typeof ai.interactions.create
            >[0]['tools'],
            generation_config: {
              thinking_level: thinkingLevel,
            },
            store: false,
          }),
      });

      lastModelLabel = pooled.modelLabel;
      const interaction = pooled.result;
      const steps = (interaction.steps ?? []) as unknown as RawInteractionStep[];
      const functionCalls = steps.filter(
        (step): step is RawInteractionStep & { id: string; name: string } =>
          step.type === 'function_call' &&
          typeof step.id === 'string' &&
          typeof step.name === 'string'
      );

      if (functionCalls.length === 0) {
        finalReply = extractInteractionText(interaction);
        break;
      }

      const resultSteps: Array<Record<string, unknown>> = [];
      for (const call of functionCalls) {
        const output = isValidCoachReadToolName(call.name)
          ? executeCoachReadTool(snapshot, call.name, call.arguments)
          : { error: `Unknown tool: ${call.name}` };

        const trace = formatToolTraceForUi(call.name, call.arguments);
        const traceKey = `${trace.name}|${trace.detail ?? ''}`;
        if (!seenTraceKeys.has(traceKey) && toolsUsed.length < 10) {
          seenTraceKeys.add(traceKey);
          toolsUsed.push(trace);
        }

        resultSteps.push({
          type: 'function_result',
          call_id: call.id,
          name: call.name,
          result: serializeToolResultSafely(output),
        });
      }

      const safeReturnedSteps = sanitizeStepsForNextTurn(steps);
      conversationSteps.push(...safeReturnedSteps, ...resultSteps);
    }

    // Wrap-up turn without tools if the model finished its last hop still calling tools
    if (!finalReply) {
      conversationSteps.push({
        type: 'user_input',
        content: [
          {
            type: 'text',
            text: 'You have finished checking the student’s data. Now give a clear, helpful, well-grounded final reply in the requested language using the facts you already gathered.',
          },
        ],
      });
      const wrapPooled = await runWithGeminiKeyPool({
        models: GEMINI_THINKING_MODELS,
        timeoutMs: 32_000,
        maxAttempts: 4,
        execute: async ({ ai, model }) =>
          ai.interactions.create({
            model,
            system_instruction: systemInstruction,
            input: conversationSteps as unknown as Parameters<
              typeof ai.interactions.create
            >[0]['input'],
            generation_config: {
              thinking_level: thinkingLevel,
            },
            store: false,
          }),
      });
      lastModelLabel = wrapPooled.modelLabel;
      finalReply = extractInteractionText(wrapPooled.result);
    }

    if (!finalReply) {
      return NextResponse.json(
        { error: 'The coach returned an empty reply. Please try asking again.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const { cleanText, actions } = extractCoachActionProposals(finalReply);

    return NextResponse.json(
      {
        reply: cleanText,
        actions,
        language,
        depth,
        workspace,
        ...(workspace === 'problem-solver' ? { perspective } : {}),
        toolsUsed,
        modelUsed: lastModelLabel,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const poolErr = err as GeminiPoolError;
    const status = getUpstreamStatus(err);
    console.error(`[mistake-coach-chat:${workspace}] request failed:`, formatSafeUpstreamError(err));
    if (poolErr.noKeysConfigured) {
      return NextResponse.json(
        {
          error:
            'Mistake Coach Chat needs GEMINI_API_KEY in your Vercel Environment Variables (or hosting secrets).',
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (poolErr.timedOut || isTimeoutError(err) || status === 504) {
      return NextResponse.json(
        {
          error:
            'The coach took too long to respond this time. Try Fast mode or resend your message.',
        },
        { status: 504, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (poolErr.allQuotaExhausted || isQuotaError(err) || status === 429) {
      return NextResponse.json(
        {
          error:
            'All configured Gemini keys hit their limit on Helium and Hydrogen right now. Please try again shortly.',
        },
        { status: 429, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (isKeyAuthError(err) || status === 401 || status === 403) {
      return NextResponse.json(
        {
          error:
            'Could not connect to Gemini. Please verify your GEMINI_API_KEY variables in Vercel.',
        },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (status === 400) {
      return NextResponse.json(
        {
          error:
            'Gemini rejected the conversation step format. Try clearing old chat messages or retrying.',
        },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { error: 'Unable to send your message right now. Please try again.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
