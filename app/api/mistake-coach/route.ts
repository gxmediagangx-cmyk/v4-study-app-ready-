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
  sanitizeMistakeCoachLanguage,
} from '@/lib/mistake-coach-skills';
import { sanitizeMistakesList, type MistakeEntry } from '@/lib/mistakes-domain';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_REQUEST_BYTES = 512 * 1024;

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

  const rate = checkRateLimit(`mistake-coach:${callerKey}`, 10, 60 * 1000);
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
    previousSummary?: unknown;
    crossAppDigest?: unknown;
    memory?: unknown;
    clientClock?: unknown;
    progressDigest?: unknown;
  };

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
      ? obj.crossAppDigest.replace(/\r\n/g, '\n').trim().slice(0, 4500)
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
      ? `CROSS-APP CONTEXT (real data across the whole app — connect habits, timers, schedule, backlog, questions, and day notes to the mistakes above):\n${crossAppDigest}`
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

  let rawText = '';
  let modelUsed = '';

  const preferredThinkingLevel: 'low' | 'medium' | 'high' =
    mode === 'quick-reset'
      ? 'low'
      : mode === 'deep-audit'
        ? 'high'
        : 'medium';

  const runSummaryAttempt = async (level: 'low' | 'medium' | 'high', timeoutMs: number) => {
    const pooled = await runWithGeminiKeyPool({
      models: GEMINI_THINKING_MODELS,
      timeoutMs,
      maxAttempts: 4,
      execute: async ({ ai, model }) =>
        ai.interactions.create({
          model,
          system_instruction: systemInstruction,
          input: finalPromptInput,
          generation_config: {
            thinking_level: level,
          },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: SUMMARY_SCHEMA,
          },
        }),
    });
    return {
      text: extractInteractionText(pooled.result),
      modelLabel: pooled.modelLabel,
    };
  };

  try {
    let attemptResult: { text: string; modelLabel: string };
    try {
      attemptResult = await runSummaryAttempt(
        preferredThinkingLevel,
        preferredThinkingLevel === 'high' ? 42_000 : 38_000
      );
    } catch (firstErr) {
      const firstPoolErr = firstErr as GeminiPoolError;
      if (
        preferredThinkingLevel === 'high' &&
        (firstPoolErr.timedOut || isTimeoutError(firstErr))
      ) {
        console.warn('[mistake-coach] high thinking timed out, retrying at medium');
        attemptResult = await runSummaryAttempt('medium', 34_000);
      } else {
        throw firstErr;
      }
    }
    rawText = attemptResult.text;
    modelUsed = attemptResult.modelLabel;
  } catch (err) {
    const poolErr = err as GeminiPoolError;
    const status = getUpstreamStatus(err);
    console.error('[mistake-coach] request failed:', formatSafeUpstreamError(err));
    if (poolErr.noKeysConfigured) {
      return NextResponse.json(
        {
          error:
            'Mistake Coach is not configured yet. Add GEMINI_API_KEY in your Vercel Environment Variables (or hosting secrets) and redeploy.',
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (poolErr.timedOut || isTimeoutError(err) || status === 504) {
      return NextResponse.json(
        {
          error:
            'Building your plan took too long this time. Try Quick Read mode, English only, or click retry.',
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
            'Gemini rejected the summary request format. Try switching area filter or mode and retry.',
        },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { error: 'Unable to generate your summary right now. Please try again.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const parsed = parseMistakeCoachModelOutput(rawText);
  if (!parsed) {
    return NextResponse.json(
      { error: 'The summary came back incomplete. Please try generating again.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    {
      modelUsed,
      summary: {
        focus,
        mode,
        activeSkills,
        language,
        confidenceLevel: parsed.confidenceLevel ?? payload.confidenceEstimate,
        title: parsed.title,
        overview: parsed.overview,
        ...(parsed.coreInsight ? { coreInsight: parsed.coreInsight } : {}),
        ...(parsed.trendAssessment ? { trendAssessment: parsed.trendAssessment } : {}),
        ...(parsed.rootLoops.length > 0 ? { rootLoops: parsed.rootLoops } : {}),
        ...(parsed.dailyChecklist.length > 0 ? { dailyChecklist: parsed.dailyChecklist } : {}),
        ...(parsed.blindSpots.length > 0 ? { blindSpots: parsed.blindSpots } : {}),
        ...(parsed.recoveryScripts.length > 0 ? { recoveryScripts: parsed.recoveryScripts } : {}),
        ...(parsed.experiments.length > 0 ? { experiments: parsed.experiments } : {}),
        dos: parsed.dos,
        donts: parsed.donts,
        mistakesAnalyzed: payload.totalCount,
        unresolvedCount: payload.unresolvedCount,
        dateRangeLabel: payload.dateRangeLabel,
      },
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
