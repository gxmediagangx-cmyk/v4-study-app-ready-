import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, extractBearerToken, getClientIp } from '@/lib/codex-server';
import { verifyFirebaseIdToken } from '@/lib/firebase-auth-server';
import {
  extractInteractionText,
  formatSafeUpstreamError,
  isTimeoutError,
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
  buildMistakeCoachPromptPayload,
  filterMistakesForCoach,
  parseMistakeCoachModelOutput,
  sanitizeMistakeCoachFocus,
  sanitizeMistakeCoachMode,
  sanitizeMistakeCoachSkills,
  sanitizePreviousCoachSummaryContext,
} from '@/lib/mistake-coach';
import {
  formatClockContextForPrompt,
  sanitizeClientClockContext,
} from '@/lib/coach-clock-and-balance';
import {
  formatCoachMemoryForPrompt,
  sanitizeCoachMemory,
} from '@/lib/coach-memory';
import {
  composeMistakeCoachSystemInstruction,
  composeUltraPlanCriticInstruction,
  sanitizeMistakeCoachLanguage,
} from '@/lib/mistake-coach-skills';
import {
  getCoachReasoningTier,
  sanitizeCoachReasoningDepth,
} from '@/lib/coach-intelligence';
import {
  COACH_AGENT_SERVER_BUDGET_MS,
  createCoachNdjsonResponse,
  formatElapsedMs,
  type CoachAgentStep,
} from '@/lib/coach-agent-stream';
import { sanitizeMistakesList, type MistakeEntry } from '@/lib/mistakes-domain';

export const runtime = 'nodejs';
export const maxDuration = 300;

const MAX_REQUEST_BYTES = 3 * 1024 * 1024;

function formatPoolFailureReason(reason: string, statusCode: number | null): string {
  const code = statusCode ? `HTTP ${statusCode}` : '';
  switch (reason) {
    case 'timeout':
      return code ? `timed out (${code})` : 'timed out';
    case 'daily_quota':
      return code ? `daily quota reached (${code})` : 'daily quota reached';
    case 'quota':
      return code ? `rate limit (${code})` : 'rate limit';
    case 'auth':
      return code ? `key rejected (${code})` : 'key rejected';
    case 'model_unavailable':
      return code ? `model unavailable (${code})` : 'model unavailable';
    case 'server_error':
      return code ? `server error (${code})` : 'server error';
    case 'aborted':
      return 'stopped';
    default:
      return code ? `rejected (${code})` : 'rejected';
  }
}

const SUMMARY_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Short, sharp headline naming the real underlying pattern (4 to 8 words).',
    },
    confidenceLevel: {
      type: 'string',
      enum: ['low', 'medium', 'high'],
      description:
        'Calibrated confidence based strictly on sample size and distinct days: low (1-3 entries or 1 day), medium (4-10 across 2+ days), high (11+ across 4+ days).',
    },
    coreInsight: {
      type: 'string',
      description:
        'One incisive sentence diagnosing the single deepest root cause or chain reaction connecting the student’s most frequent/recent mistakes.',
    },
    trendAssessment: {
      type: 'string',
      description:
        'Honest 1 to 2 sentence assessment of momentum (escalating / steady / improving / early log) grounded strictly in the metrics and prior analysis if provided.',
    },
    overview: {
      type: 'string',
      description:
        'A calm, direct 2 to 3 sentence diagnosis separating active recurring patterns from resolved or one-off slips.',
    },
    rootLoops: {
      type: 'array',
      description:
        '1 to 5 underlying recurring loops connecting semantically similar mistakes across days, subjects, or wording.',
      items: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'Short loop label (3 to 6 words).',
          },
          frequencyNote: {
            type: 'string',
            description: 'Grounded count/day/recency note strictly matching input data.',
          },
          chainReaction: {
            type: 'string',
            description: 'Domino sequence from trigger -> reaction -> slip -> consequence.',
          },
          hiddenCause: {
            type: 'string',
            description: 'Deeper psychological, planning, or environmental driver.',
          },
          affectedSubjects: {
            type: 'array',
            items: { type: 'string' },
            description: 'Subjects where this loop appeared (empty if general).',
          },
          riskScore: {
            type: 'integer',
            description: 'Recurrence risk from 1 (low) to 10 (very likely to repeat today).',
          },
        },
        required: ['name', 'frequencyNote', 'chainReaction', 'hiddenCause', 'riskScore'],
      },
    },
    dailyChecklist: {
      type: 'array',
      description:
        '3 to 6 high-leverage daily recurrence prevention checks ordered from highest recurrenceScore to lowest. NEVER pick random individual mistakes — only target patterns likely to repeat today.',
      items: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            description: 'Short unique slug such as chk_phone_guard or chk_first_step.',
          },
          title: {
            type: 'string',
            description: 'Concrete, checkable prevention action for today (not vague advice).',
          },
          when: {
            type: 'string',
            description:
              'Exact trigger moment today: e.g., Before starting, During study, While solving, When energy drops, or Before closing the day.',
          },
          ifThenCue: {
            type: 'string',
            description: 'Observable moment/trigger ("When I feel X / right before Y...").',
          },
          firstTenSecAction: {
            type: 'string',
            description: 'Smallest physical action executable in under 10 seconds.',
          },
          category: {
            type: 'string',
            description: 'Short category label matching the root pattern.',
          },
          triggerPattern: {
            type: 'string',
            description: 'Short 3 to 6 word label naming the recurring loop being prevented.',
          },
          riskLevel: {
            type: 'string',
            enum: ['high', 'medium'],
            description:
              'high = likely to recur today (repeated across days, recent 7d, unresolved, or repeat-after-note). medium = worth watching before it turns into a streak.',
          },
          recurrenceScore: {
            type: 'integer',
            description: 'Estimated daily recurrence likelihood from 1 to 100.',
          },
          evidence: {
            type: 'string',
            description:
              'Concise grounded reasoning citing real counts, distinct days, recency, subjects, or repeat-after-note alerts from the log.',
          },
        },
        required: [
          'id',
          'title',
          'when',
          'ifThenCue',
          'firstTenSecAction',
          'category',
          'triggerPattern',
          'riskLevel',
          'recurrenceScore',
          'evidence',
        ],
      },
    },
    blindSpots: {
      type: 'array',
      description: '1 to 4 subtle traps, excuses, or avoidance patterns the student may be missing.',
      items: {
        type: 'object',
        properties: {
          observation: {
            type: 'string',
            description: 'Direct, calm statement of the blind spot.',
          },
          evidence: {
            type: 'string',
            description: 'Grounded signal from the mistake log supporting this.',
          },
          reframe: {
            type: 'string',
            description: 'Practical mental shift or replacement rule.',
          },
        },
        required: ['observation', 'evidence', 'reframe'],
      },
    },
    recoveryScripts: {
      type: 'array',
      description: '1 to 4 crisp 60–120 second recovery scripts for when a slip starts happening mid-session.',
      items: {
        type: 'object',
        properties: {
          whenSlipping: {
            type: 'string',
            description: 'Exact early warning signal that the loop just started.',
          },
          resetAction: {
            type: 'string',
            description: 'Concrete 1–2 minute physical reset to get back on track.',
          },
          whyItWorks: {
            type: 'string',
            description: 'Short explanation of why this interrupts the spiral.',
          },
        },
        required: ['whenSlipping', 'resetAction', 'whyItWorks'],
      },
    },
    experiments: {
      type: 'array',
      description: '1 to 3 small 48-hour behavioral experiments to test whether a fix works.',
      items: {
        type: 'object',
        properties: {
          hypothesis: {
            type: 'string',
            description: 'What we expect to improve if we change one variable.',
          },
          action: {
            type: 'string',
            description: 'Exact 48-hour test action.',
          },
          measure: {
            type: 'string',
            description: 'Simple measurable proof of success.',
          },
        },
        required: ['hypothesis', 'action', 'measure'],
      },
    },
    dos: {
      type: 'array',
      description: 'Concrete, practical long-term habits to follow (3 to 6 items, ordered by impact).',
      items: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            description: 'Short category label such as Focus, Time Management, Studying, Energy, Exam Strategy, Planning, or Mindset.',
          },
          text: {
            type: 'string',
            description: 'One clear, actionable rule to follow.',
          },
          why: {
            type: 'string',
            description: 'Brief one-line reason grounded in the logged mistakes.',
          },
        },
        required: ['category', 'text'],
      },
    },
    donts: {
      type: 'array',
      description: 'Specific traps or habits to stop doing (3 to 6 items, ordered by impact).',
      items: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            description: 'Short category label matching the pattern.',
          },
          text: {
            type: 'string',
            description: 'One clear, specific habit or trap to avoid.',
          },
          why: {
            type: 'string',
            description: 'Brief one-line reason grounded in the logged mistakes.',
          },
        },
        required: ['category', 'text'],
      },
    },
  },
  required: [
    'title',
    'confidenceLevel',
    'coreInsight',
    'trendAssessment',
    'overview',
    'rootLoops',
    'dailyChecklist',
    'blindSpots',
    'recoveryScripts',
    'experiments',
    'dos',
    'donts',
  ],
};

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

  const rate = checkRateLimit(`mistake-coach:${callerKey}`, 20, 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Please wait a moment before generating another summary.' },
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
          'Mistake Coach is not configured yet. Add GEMINI_API_KEY in your Vercel Environment Variables (or hosting secrets) and redeploy.',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let rawBody = '';
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json(
      { error: 'Could not read your request.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (Buffer.byteLength(rawBody, 'utf8') > MAX_REQUEST_BYTES) {
    return NextResponse.json(
      { error: 'Mistake log is too large for a single summary. Try filtering by area.' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: 'Invalid request payload.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json(
      { error: 'Invalid request payload.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const obj = body as {
    mistakes?: unknown;
    focus?: unknown;
    unresolvedOnly?: unknown;
    todayDateKey?: unknown;
    mode?: unknown;
    activeSkills?: unknown;
    language?: unknown;
    thinkingDepth?: unknown;
    previousSummary?: unknown;
    crossAppDigest?: unknown;
    memory?: unknown;
    clientClock?: unknown;
    progressDigest?: unknown;
    stream?: unknown;
    splitStep?: unknown;
    phase?: unknown;
    draftSummary?: unknown;
    draftModelUsed?: unknown;
  };
  const wantsStream = obj.stream === true;
  const splitStep = obj.splitStep === true;
  const phase: 'draft' | 'critic' = obj.phase === 'critic' ? 'critic' : 'draft';

  if (!Array.isArray(obj.mistakes)) {
    return NextResponse.json(
      { error: 'No mistakes list provided.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const focus = sanitizeMistakeCoachFocus(obj.focus);
  const mode = sanitizeMistakeCoachMode(obj.mode);
  const activeSkills = sanitizeMistakeCoachSkills(obj.activeSkills, mode);
  const language = sanitizeMistakeCoachLanguage(obj.language);
  const unresolvedOnly = Boolean(obj.unresolvedOnly);
  const todayDateKey =
    typeof obj.todayDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.todayDateKey)
      ? obj.todayDateKey
      : undefined;
  const previousSummary = sanitizePreviousCoachSummaryContext(obj.previousSummary);

  const cleanMistakes = sanitizeMistakesList(obj.mistakes as Partial<MistakeEntry>[]);
  const matching = filterMistakesForCoach(cleanMistakes, focus, unresolvedOnly);

  if (matching.length === 0) {
    return NextResponse.json(
      { error: 'No matching mistakes found to summarize. Try switching the filter or adding a mistake first.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const payload = buildMistakeCoachPromptPayload(matching, focus, todayDateKey, {
    mode,
    activeSkills,
    previousSummary,
  });
  const crossAppDigest =
    typeof obj.crossAppDigest === 'string'
      ? obj.crossAppDigest.replace(/\r\n/g, '\n').trim().slice(0, 60000)
      : '';
  const cleanMemory = sanitizeCoachMemory(obj.memory);
  const memoryDigest = formatCoachMemoryForPrompt(cleanMemory, todayDateKey);
  const rawClock = sanitizeClientClockContext(obj.clientClock);
  const clockDigest = formatClockContextForPrompt(
    rawClock && !rawClock.targetBedtime && cleanMemory.targetBedtime
      ? sanitizeClientClockContext({ ...rawClock, targetBedtime: cleanMemory.targetBedtime })
      : rawClock
  );
  const progressDigest =
    typeof obj.progressDigest === 'string'
      ? obj.progressDigest.replace(/\r\n/g, '\n').trim().slice(0, 3000)
      : '';
  const finalPromptInput = [
    clockDigest,
    payload.promptText,
    memoryDigest,
    progressDigest,
    crossAppDigest
      ? `CROSS-APP DATA (neutral raw records across the app — schedule, daily notes/voice journal, habits, timers, backlog, questions; use your judgment to draw on what is genuinely relevant and never force connections):\n${crossAppDigest}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  const systemInstruction = composeMistakeCoachSystemInstruction(
    mode,
    activeSkills,
    Boolean(previousSummary),
    language
  );

  const requestedDepth =
    obj.thinkingDepth !== undefined
      ? sanitizeCoachReasoningDepth(obj.thinkingDepth)
      : mode === 'quick-reset'
        ? 'fast'
        : mode === 'deep-audit'
          ? 'xhigh'
          : 'high';
  const tier = getCoachReasoningTier(requestedDepth);
  const preferredThinkingLevel: 'low' | 'medium' | 'high' | 'xhigh' =
    obj.thinkingDepth === undefined && mode === 'quick-reset'
      ? 'low'
      : tier.thinkingLevel;

  const isThinkingRejected = (err: unknown): boolean => {
    const status = getUpstreamStatus(err);
    if (status !== 400) return false;
    const msg = err instanceof Error ? err.message : String(err ?? '');
    return /thinking[_ ]?level|xhigh/i.test(msg);
  };

  const executeAnalysis = async (ctx: {
    emitStep: (step: CoachAgentStep) => void;
    getSteps: () => CoachAgentStep[];
    succeed: (data: Record<string, unknown>) => void;
    fail: (status: number, error: string) => void;
    signal: AbortSignal;
    startedAtMs: number;
  }) => {
    const deadlineMs = ctx.startedAtMs + COACH_AGENT_SERVER_BUDGET_MS;
    const configuredKeyCount = parseGeminiApiKeys().length;
    const maxAttempts = Math.min(40, Math.max(4, configuredKeyCount * GEMINI_THINKING_MODELS.length));

    const contextExtras: string[] = [];
    if (crossAppDigest) contextExtras.push('cross-app signals');
    if (memoryDigest) contextExtras.push('coach memory');
    if (progressDigest) contextExtras.push('progress history');
    if (previousSummary) contextExtras.push('prior summary');

    if (!(splitStep && phase === 'critic')) {
      ctx.emitStep({
        id: 'prepare_context',
        kind: 'prepare',
        label: `Loaded ${payload.totalCount} ${payload.totalCount === 1 ? 'mistake' : 'mistakes'} (${payload.unresolvedCount} open)`,
        detail: [
          `Mode: ${mode}`,
          `Thinking: ${preferredThinkingLevel}`,
          `Keys configured: ${configuredKeyCount}`,
          ...(contextExtras.length > 0 ? [`Context: ${contextExtras.join(', ')}`] : []),
        ].join(' · '),
        status: 'done',
        startedAtMs: ctx.startedAtMs,
        durationMs: Math.max(1, Date.now() - ctx.startedAtMs),
      });
    }

    const runSummaryAttempt = async (
      stage: string,
      level: 'low' | 'medium' | 'high' | 'xhigh',
      perAttemptTimeoutMs: number,
      overrideSystem?: string,
      overrideInput?: string
    ) => {
      const attemptStartTimes = new Map<string, number>();

      const pooled = await runWithGeminiKeyPool({
        models: GEMINI_THINKING_MODELS,
        timeoutMs: perAttemptTimeoutMs,
        deadlineMs,
        signal: ctx.signal,
        maxAttempts,
        onEvent: (event) => {
          const stepId = `model_${stage}_att${event.attempt}`;
          const keySlot = event.keyIndex + 1;
          if (event.type === 'attempt_start') {
            const now = Date.now();
            attemptStartTimes.set(stepId, now);
            ctx.emitStep({
              id: stepId,
              kind: 'thinking',
              label: `Thinking with ${event.modelLabel} · Key #${keySlot}`,
              detail: [
                `Level: ${level}`,
                `Attempt ${event.attempt}/${event.totalSlots}`,
                event.coolingDown ? 'cooling-down slot' : undefined,
                event.timeoutMs ? `timeout ${formatElapsedMs(event.timeoutMs)}` : undefined,
              ]
                .filter(Boolean)
                .join(' · '),
              status: 'running',
              startedAtMs: now,
              modelLabel: event.modelLabel,
              keySlot,
            });
          } else if (event.type === 'attempt_success') {
            ctx.emitStep({
              id: stepId,
              kind: 'thinking',
              label: `Thought for ${formatElapsedMs(event.durationMs)} · ${event.modelLabel}`,
              detail: `Key #${keySlot} · Level: ${level}`,
              status: 'done',
              startedAtMs: attemptStartTimes.get(stepId) ?? Date.now() - event.durationMs,
              durationMs: event.durationMs,
              modelLabel: event.modelLabel,
              keySlot,
            });
          } else if (event.type === 'attempt_retry') {
            ctx.emitStep({
              id: stepId,
              kind: 'retry',
              label: `${event.modelLabel} · Key #${keySlot} ${formatPoolFailureReason(event.reason, event.statusCode)}`,
              detail: `${event.message} — trying next slot`,
              status: 'retrying',
              startedAtMs: attemptStartTimes.get(stepId) ?? Date.now() - event.durationMs,
              durationMs: event.durationMs,
              modelLabel: event.modelLabel,
              keySlot,
              ...(event.statusCode ? { errorCode: event.statusCode } : {}),
            });
          } else if (event.type === 'attempt_error') {
            ctx.emitStep({
              id: stepId,
              kind: 'error',
              label: `${event.modelLabel} · Key #${keySlot} ${formatPoolFailureReason(event.reason, event.statusCode)}`,
              detail: event.message,
              status: 'failed',
              startedAtMs: attemptStartTimes.get(stepId) ?? Date.now() - event.durationMs,
              durationMs: event.durationMs,
              modelLabel: event.modelLabel,
              keySlot,
              ...(event.statusCode ? { errorCode: event.statusCode } : {}),
            });
          }
        },
        execute: async ({ ai, model, signal, attemptTimeoutMs }) =>
          ai.interactions.create(
            {
              model,
              system_instruction: overrideSystem ?? systemInstruction,
              input: overrideInput ?? finalPromptInput,
              generation_config: {
                thinking_level: level,
              },
              store: false,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: SUMMARY_SCHEMA,
              },
            },
            {
              signal,
              ...(attemptTimeoutMs ? { timeout_ms: attemptTimeoutMs } : {}),
            }
          ),
      });
      return {
        text: extractInteractionText(pooled.result),
        modelLabel: pooled.modelLabel,
      };
    };

    let rawText = '';
    let modelUsed =
      typeof obj.draftModelUsed === 'string' && obj.draftModelUsed.trim()
        ? obj.draftModelUsed.trim().slice(0, 80)
        : '';

    const runUltraCriticPhase = async (
      draftInput: ReturnType<typeof parseMistakeCoachModelOutput> extends infer T ? NonNullable<T> : never,
      startingModel: string
    ) => {
      let currentParsed = draftInput;
      let currentModel = startingModel;
      const criticStart = Date.now();
      ctx.emitStep({
        id: 'ultra_plan_critic',
        kind: 'validate',
        label: 'Ultra Critic · Auditing & upgrading structured plan',
        status: 'running',
        startedAtMs: criticStart,
      });
      try {
        const criticInput = [
          'ORIGINAL STUDENT DATA:',
          finalPromptInput,
          '',
          'DRAFT JSON PLAN TO AUDIT & UPGRADE:',
          JSON.stringify(draftInput),
        ].join('\n');
        const criticLevel: 'high' | 'xhigh' =
          deadlineMs - Date.now() > 140_000 ? 'xhigh' : 'high';
        const refinedRes = await runSummaryAttempt(
          'ultra_critic',
          criticLevel,
          Math.min(200_000, Math.max(30_000, deadlineMs - Date.now() - 10_000)),
          composeUltraPlanCriticInstruction(language),
          criticInput
        );
        const refinedParsed = parseMistakeCoachModelOutput(refinedRes.text);
        if (refinedParsed) {
          currentParsed = refinedParsed;
          currentModel = refinedRes.modelLabel;
          ctx.emitStep({
            id: 'ultra_plan_critic',
            kind: 'validate',
            label: `Ultra Critic · Upgraded plan (${formatElapsedMs(Date.now() - criticStart)})`,
            status: 'done',
            startedAtMs: criticStart,
            durationMs: Math.max(1, Date.now() - criticStart),
            modelLabel: refinedRes.modelLabel,
          });
        } else {
          ctx.emitStep({
            id: 'ultra_plan_critic',
            kind: 'retry',
            label: 'Ultra Critic returned incomplete JSON — kept verified draft plan',
            detail: 'Validation rejected the critic output, so your validated primary plan was preserved.',
            status: 'retrying',
            startedAtMs: criticStart,
            durationMs: Math.max(1, Date.now() - criticStart),
            modelLabel: refinedRes.modelLabel,
          });
        }
      } catch (criticErr) {
        const statusCode = getUpstreamStatus(criticErr);
        const detail = formatSafeUpstreamError(criticErr);
        ctx.emitStep({
          id: 'ultra_plan_critic',
          kind: 'error',
          label: statusCode
            ? `Ultra Critic failed (HTTP ${statusCode}) — kept verified draft plan`
            : 'Ultra Critic failed — kept verified draft plan',
          detail: detail || 'The critic pass could not finish, so your validated primary plan was preserved.',
          status: 'failed',
          startedAtMs: criticStart,
          durationMs: Math.max(1, Date.now() - criticStart),
          ...(statusCode ? { errorCode: statusCode } : {}),
        });
      }
      return { parsed: currentParsed, modelUsed: currentModel };
    };

    const buildSummaryResponsePayload = (
      finalParsed: NonNullable<ReturnType<typeof parseMistakeCoachModelOutput>>,
      finalModel: string,
      status?: 'done' | 'needs_critic'
    ) => ({
      ...(status ? { status } : {}),
      modelUsed: finalModel,
      elapsedMs: Date.now() - ctx.startedAtMs,
      summary: {
        focus,
        mode,
        activeSkills,
        language,
        thinkingDepth: requestedDepth,
        confidenceLevel: finalParsed.confidenceLevel ?? payload.confidenceEstimate,
        title: finalParsed.title,
        overview: finalParsed.overview,
        ...(finalParsed.coreInsight ? { coreInsight: finalParsed.coreInsight } : {}),
        ...(finalParsed.trendAssessment ? { trendAssessment: finalParsed.trendAssessment } : {}),
        ...(finalParsed.rootLoops.length > 0 ? { rootLoops: finalParsed.rootLoops } : {}),
        ...(finalParsed.dailyChecklist.length > 0 ? { dailyChecklist: finalParsed.dailyChecklist } : {}),
        ...(finalParsed.blindSpots.length > 0 ? { blindSpots: finalParsed.blindSpots } : {}),
        ...(finalParsed.recoveryScripts.length > 0 ? { recoveryScripts: finalParsed.recoveryScripts } : {}),
        ...(finalParsed.experiments.length > 0 ? { experiments: finalParsed.experiments } : {}),
        dos: finalParsed.dos,
        donts: finalParsed.donts,
        mistakesAnalyzed: payload.totalCount,
        unresolvedCount: payload.unresolvedCount,
        dateRangeLabel: payload.dateRangeLabel,
      },
    });

    if (splitStep && phase === 'critic') {
      const incomingDraft = parseMistakeCoachModelOutput(
        typeof obj.draftSummary === 'string'
          ? obj.draftSummary
          : JSON.stringify(obj.draftSummary ?? {})
      );
      if (!incomingDraft) {
        ctx.fail(400, 'Missing valid draft plan for the critic pass.');
        return;
      }
      const criticOutcome = await runUltraCriticPhase(incomingDraft, modelUsed);
      ctx.emitStep({
        id: 'validate_summary',
        kind: 'validate',
        label: `Validated plan (${criticOutcome.parsed.dailyChecklist.length} checks · ${criticOutcome.parsed.rootLoops.length} loops · ${criticOutcome.parsed.dos.length + criticOutcome.parsed.donts.length} rules)`,
        status: 'done',
        startedAtMs: Date.now(),
        durationMs: 1,
        modelLabel: criticOutcome.modelUsed,
      });
      ctx.succeed(buildSummaryResponsePayload(criticOutcome.parsed, criticOutcome.modelUsed, 'done'));
      return;
    }

    try {
      let attemptResult: { text: string; modelLabel: string };
      try {
        attemptResult = await runSummaryAttempt(
          'primary',
          preferredThinkingLevel,
          preferredThinkingLevel === 'low' ? 150_000 : tier.perHopTimeoutMs
        );
      } catch (firstErr) {
        if (ctx.signal.aborted) throw firstErr;
        const firstPoolErr = firstErr as GeminiPoolError;
        const remainingMs = deadlineMs - Date.now();
        if (preferredThinkingLevel === 'xhigh' && isThinkingRejected(firstErr)) {
          ctx.emitStep({
            id: 'downgrade_xhigh',
            kind: 'retry',
            label: 'xhigh unavailable on this key — retrying at high depth',
            status: 'retrying',
            startedAtMs: Date.now(),
            errorCode: 400,
          });
          attemptResult = await runSummaryAttempt('fallback_high', 'high', 220_000);
        } else if (
          preferredThinkingLevel === 'xhigh' &&
          (firstPoolErr.timedOut || isTimeoutError(firstErr)) &&
          remainingMs > 25_000
        ) {
          ctx.emitStep({
            id: 'fallback_high',
            kind: 'retry',
            label: 'Extra High thinking hit timeout — retrying at high depth',
            detail: `Time remaining: ${formatElapsedMs(remainingMs)}`,
            status: 'retrying',
            startedAtMs: Date.now(),
            errorCode: 504,
          });
          attemptResult = await runSummaryAttempt('fallback_high', 'high', Math.min(200_000, remainingMs - 5_000));
        } else if (
          preferredThinkingLevel === 'high' &&
          (firstPoolErr.timedOut || isTimeoutError(firstErr)) &&
          remainingMs > 20_000
        ) {
          console.warn('[mistake-coach] high thinking timed out, retrying at medium');
          ctx.emitStep({
            id: 'fallback_medium',
            kind: 'retry',
            label: 'High thinking hit timeout — retrying at medium depth',
            detail: `Time remaining: ${formatElapsedMs(remainingMs)}`,
            status: 'retrying',
            startedAtMs: Date.now(),
            errorCode: 504,
          });
          attemptResult = await runSummaryAttempt('fallback_medium', 'medium', Math.min(180_000, remainingMs - 5_000));
        } else {
          throw firstErr;
        }
      }
      rawText = attemptResult.text;
      modelUsed = attemptResult.modelLabel;
    } catch (err) {
      if (ctx.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        return;
      }
      const poolErr = err as GeminiPoolError;
      const status = getUpstreamStatus(err);
      console.error('[mistake-coach] request failed:', formatSafeUpstreamError(err));
      if (poolErr.noKeysConfigured) {
        ctx.fail(
          503,
          'Mistake Coach is not configured yet. Add GEMINI_API_KEY in your Vercel Environment Variables (or hosting secrets) and redeploy.'
        );
        return;
      }
      if (poolErr.timedOut || isTimeoutError(err) || status === 504) {
        ctx.fail(
          504,
          'Building your plan hit the 5-minute timeout limit across the available slots. Check the steps below, then try Quick Read mode or retry.'
        );
        return;
      }
      if (poolErr.allQuotaExhausted || isQuotaError(err) || status === 429) {
        ctx.fail(
          429,
          'All configured Gemini keys hit their limit on Helium and Hydrogen right now. Please try again shortly.'
        );
        return;
      }
      if (isKeyAuthError(err) || status === 401 || status === 403) {
        ctx.fail(
          502,
          'Could not connect to Gemini. Please verify your GEMINI_API_KEY variables in Vercel.'
        );
        return;
      }
      if (status === 400) {
        ctx.fail(
          502,
          'Gemini rejected the summary request format. Try switching area filter or mode and retry.'
        );
        return;
      }
      ctx.fail(502, 'Unable to generate your summary right now. Please try again.');
      return;
    }

    const validateStart = Date.now();
    ctx.emitStep({
      id: 'validate_summary',
      kind: 'validate',
      label: 'Validating structured plan output',
      status: 'running',
      startedAtMs: validateStart,
      modelLabel: modelUsed,
    });

    let parsed = parseMistakeCoachModelOutput(rawText);
    if (!parsed) {
      ctx.emitStep({
        id: 'validate_summary',
        kind: 'validate',
        label: 'Summary response could not be parsed',
        detail: 'Model output was empty or invalid JSON.',
        status: 'failed',
        startedAtMs: validateStart,
        durationMs: Math.max(1, Date.now() - validateStart),
        modelLabel: modelUsed,
        errorCode: 502,
      });
      ctx.fail(502, 'The summary came back incomplete. Please try generating again.');
      return;
    }

    if (splitStep && tier.enableCriticPass) {
      ctx.emitStep({
        id: 'validate_summary',
        kind: 'validate',
        label: `Draft validated (${parsed.dailyChecklist.length} checks · ${parsed.rootLoops.length} loops · ${parsed.dos.length + parsed.donts.length} rules) — starting Ultra Critic`,
        status: 'done',
        startedAtMs: validateStart,
        durationMs: Math.max(1, Date.now() - validateStart),
        modelLabel: modelUsed,
      });
      ctx.succeed(buildSummaryResponsePayload(parsed, modelUsed, 'needs_critic'));
      return;
    }

    if (tier.enableCriticPass && !ctx.signal.aborted && deadlineMs - Date.now() > 35_000) {
      const criticOutcome = await runUltraCriticPhase(parsed, modelUsed);
      parsed = criticOutcome.parsed;
      modelUsed = criticOutcome.modelUsed;
    }

    ctx.emitStep({
      id: 'validate_summary',
      kind: 'validate',
      label: `Validated plan (${parsed.dailyChecklist.length} checks · ${parsed.rootLoops.length} loops · ${parsed.dos.length + parsed.donts.length} rules)`,
      status: 'done',
      startedAtMs: validateStart,
      durationMs: Math.max(1, Date.now() - validateStart),
      modelLabel: modelUsed,
    });

    ctx.succeed(buildSummaryResponsePayload(parsed, modelUsed, splitStep ? 'done' : undefined));
  };

  if (wantsStream) {
    return createCoachNdjsonResponse(req.signal, executeAnalysis);
  }

  let jsonStatus = 200;
  let jsonBody: Record<string, unknown> = {};
  await executeAnalysis({
    emitStep: () => {},
    getSteps: () => [],
    succeed: (data) => {
      jsonStatus = 200;
      jsonBody = data;
    },
    fail: (status, error) => {
      jsonStatus = status;
      jsonBody = { error };
    },
    signal: req.signal,
    startedAtMs: Date.now(),
  });
  return NextResponse.json(jsonBody, {
    status: jsonStatus,
    headers: { 'Cache-Control': 'no-store' },
  });
}
