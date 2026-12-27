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
  getCoachReasoningTier,
  isValidCoachReadToolName,
  sanitizeCoachReasoningDepth,
  serializeToolResultSafely,
  type CoachPastChatThreadDigest,
  type CoachToolTrace,
} from '@/lib/coach-intelligence';
import {
  extractClarifyingChoices,
  extractCoachActionProposals,
  formatCoachMemoryForPrompt,
  sanitizeCoachMemory,
} from '@/lib/coach-memory';
import {
  MISTAKE_COACH_SKILLS,
  pickAutoSkillsForMessage,
  type MistakeCoachSkillId,
} from '@/lib/mistake-coach-skills';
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
  composeUltraChatCriticInstruction,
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
import {
  COACH_AGENT_SERVER_BUDGET_MS,
  compactConversationStepsForBudget,
  createCoachNdjsonResponse,
  formatElapsedMs,
  formatPoolFailureReason,
  type CoachAgentStep,
} from '@/lib/coach-agent-stream';
import { sanitizeMistakesList, type MistakeEntry } from '@/lib/mistakes-domain';

export const runtime = 'nodejs';
export const maxDuration = 300;

const MAX_REQUEST_BYTES = 4_200_000;

function summarizeToolOutput(output: unknown): string {
  if (!output || typeof output !== 'object') return 'completed';
  const obj = output as Record<string, unknown>;
  if (typeof obj.error === 'string' && obj.error.trim()) {
    return `error: ${obj.error.trim().slice(0, 100)}`;
  }
  if (typeof obj.totalMatches === 'number') {
    return `${obj.totalMatches} ${obj.totalMatches === 1 ? 'match' : 'matches'}`;
  }
  if (typeof obj.count === 'number') {
    return `${obj.count} items`;
  }
  if (Array.isArray(obj.matches)) {
    return `${obj.matches.length} ${obj.matches.length === 1 ? 'match' : 'matches'}`;
  }
  if (Array.isArray(obj.entries)) {
    return `${obj.entries.length} ${obj.entries.length === 1 ? 'entry' : 'entries'}`;
  }
  if (Array.isArray(obj.days)) {
    return `${obj.days.length} ${obj.days.length === 1 ? 'day' : 'days'}`;
  }
  if (Array.isArray(obj.items)) {
    return `${obj.items.length} ${obj.items.length === 1 ? 'item' : 'items'}`;
  }
  if (Array.isArray(obj.results)) {
    return `${obj.results.length} ${obj.results.length === 1 ? 'result' : 'results'}`;
  }
  if (typeof obj.totalMatched === 'number') {
    return `${obj.totalMatched} ${obj.totalMatched === 1 ? 'match' : 'matches'}`;
  }
  if (typeof obj.upcomingExamsCount === 'number') {
    return `${obj.upcomingExamsCount} upcoming ${obj.upcomingExamsCount === 1 ? 'exam' : 'exams'}`;
  }
  if (typeof obj.openRoutinesCount === 'number' && typeof obj.openTodosCount === 'number') {
    return `${obj.openRoutinesCount} routines, ${obj.openTodosCount} to-dos`;
  }
  if (typeof obj.avoidNotesTotal === 'number') {
    return `${obj.avoidNotesTotal} notes audited`;
  }
  if (typeof obj.splitSessionsCount === 'number') {
    const microPct = typeof obj.microSplitRatePct === 'number' ? obj.microSplitRatePct : 0;
    return `${obj.splitSessionsCount} split sessions · ${microPct}% micro`;
  }
  if (typeof obj.missingRuleCount === 'number') {
    const vague = typeof obj.vagueRuleCount === 'number' ? obj.vagueRuleCount : 0;
    return `${obj.missingRuleCount} missing rules, ${vague} vague`;
  }
  if (Array.isArray(obj.tasks)) {
    return `${obj.tasks.length} ${obj.tasks.length === 1 ? 'task' : 'tasks'}`;
  }
  const keys = Object.keys(obj);
  return keys.length > 0 ? `${keys.length} fields returned` : 'completed';
}

function isThinkingLevelRejectedError(err: unknown): boolean {
  const status = getUpstreamStatus(err);
  if (status !== 400) return false;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /thinking[_ ]?level|xhigh/i.test(msg);
}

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

const MAX_PAST_THREADS = 20;
const MAX_PAST_MESSAGES_PER_THREAD = 10;
const MAX_PAST_MESSAGE_CHARS = 400;
const MAX_PAST_TITLE_CHARS = 160;

function sanitizeIncomingPastThreads(raw: unknown): CoachPastChatThreadDigest[] {
  if (!Array.isArray(raw)) return [];
  const out: CoachPastChatThreadDigest[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const t = item as Record<string, unknown>;
    const id = typeof t.id === 'string' ? t.id.trim().slice(0, 128) : '';
    const title = typeof t.title === 'string' ? t.title.trim().slice(0, MAX_PAST_TITLE_CHARS) : '';
    if (!id || !title) continue;
    const workspace: MistakeCoachWorkspace =
      t.workspace === 'problem-solver' ? 'problem-solver' : 'chat';
    const rawMessages = Array.isArray(t.messages) ? t.messages : [];
    const messages = rawMessages
      .slice(-MAX_PAST_MESSAGES_PER_THREAD)
      .map((m) => {
        if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
        const msg = m as Record<string, unknown>;
        const role = msg.role === 'assistant' ? 'assistant' : msg.role === 'user' ? 'user' : null;
        const text =
          typeof msg.text === 'string' ? msg.text.trim().slice(0, MAX_PAST_MESSAGE_CHARS) : '';
        if (!role || !text) return null;
        const createdAtMs =
          typeof msg.createdAtMs === 'number' && Number.isFinite(msg.createdAtMs)
            ? Math.max(0, Math.floor(msg.createdAtMs))
            : 0;
        return { role, text, createdAtMs } as const;
      })
      .filter((m): m is NonNullable<typeof m> => m !== null);
    if (messages.length === 0) continue;
    const updatedAtMs =
      typeof t.updatedAtMs === 'number' && Number.isFinite(t.updatedAtMs)
        ? Math.max(0, Math.floor(t.updatedAtMs))
        : 0;
    const messageCount =
      typeof t.messageCount === 'number' && Number.isFinite(t.messageCount)
        ? Math.max(messages.length, Math.floor(t.messageCount))
        : messages.length;
    out.push({
      id,
      workspace,
      title,
      messageCount,
      updatedAtMs,
      messages,
    });
    if (out.length >= MAX_PAST_THREADS) break;
  }
  return out;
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

  const rate = checkRateLimit(`mistake-coach-chat:${callerKey}`, 60, 60 * 1000);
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
    stream?: unknown;
    splitStep?: unknown;
    phase?: unknown;
    hopIndex?: unknown;
    conversationSteps?: unknown;
    toolsUsed?: unknown;
    seenTraceKeys?: unknown;
    evidenceLedger?: unknown;
    activeThinkingLevel?: unknown;
    draftReply?: unknown;
    lastModelLabel?: unknown;
    hasToolsContext?: unknown;
    pastThreads?: unknown;
  };
  try {
    body = JSON.parse(rawBody) as typeof body;
  } catch {
    return NextResponse.json(
      { error: 'Invalid chat request.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  const wantsStream = body.stream === true;
  const splitStep = body.splitStep === true;
  const phase: 'step' | 'wrap' | 'critic' =
    body.phase === 'wrap' || body.phase === 'critic' ? body.phase : 'step';
  const hopIndex =
    typeof body.hopIndex === 'number' && Number.isFinite(body.hopIndex)
      ? Math.max(0, Math.min(20, Math.floor(body.hopIndex)))
      : 0;
  const isContinuationCall = splitStep && (phase !== 'step' || hopIndex > 0);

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
  const hasManualSkills = Array.isArray(body.activeSkills) && body.activeSkills.length > 0;
  const depth = sanitizeCoachReasoningDepth(body.depth);
  const tier = getCoachReasoningTier(depth);
  const thinkingLevel = tier.thinkingLevel;
  const maxToolHops = tier.maxToolHops;

  const snapshot = isUsableSnapshot(body.snapshot) ? body.snapshot : null;
  const hasLiveTools =
    Boolean(snapshot) || (splitStep && phase === 'wrap' && body.hasToolsContext === true);
  const skipHeavyPromptContext = splitStep && phase === 'wrap';

  const todayDateKey =
    snapshot?.activeDateKey ||
    (typeof body.todayDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.todayDateKey)
      ? body.todayDateKey
      : undefined);

  const cleanMistakes = skipHeavyPromptContext
    ? []
    : snapshot
      ? snapshot.mistakes.entries ?? []
      : Array.isArray(body.mistakes)
        ? sanitizeMistakesList(body.mistakes as Partial<MistakeEntry>[])
        : [];

  const activeSummary =
    body.activeSummary && typeof body.activeSummary === 'object'
      ? (body.activeSummary as Partial<MistakeCoachSummary>)
      : snapshot?.mistakeCoach?.summaries?.[0] ?? null;

  const baseContext = skipHeavyPromptContext
    ? ''
    : buildMistakeCoachChatContext({
        mistakes: cleanMistakes,
        activeSummary,
        todayDateKey,
        language,
      });

  const crossAppDigest =
    !skipHeavyPromptContext && snapshot
      ? formatCrossAppSignalsDigest(computeCrossAppSignals(snapshot))
      : '';

  const cleanMemory = sanitizeCoachMemory(body.memory);
  const memoryDigest = skipHeavyPromptContext
    ? ''
    : formatCoachMemoryForPrompt(cleanMemory, todayDateKey);

  const rawClock = sanitizeClientClockContext(body.clientClock);
  const resolvedClock =
    rawClock && !rawClock.targetBedtime && cleanMemory.targetBedtime
      ? sanitizeClientClockContext({ ...rawClock, targetBedtime: cleanMemory.targetBedtime })
      : rawClock;
  const clockDigest = skipHeavyPromptContext ? '' : formatClockContextForPrompt(resolvedClock);
  const pastThreads = skipHeavyPromptContext ? [] : sanitizeIncomingPastThreads(body.pastThreads);
  const toolRuntimeContext = {
    memory: cleanMemory,
    clientClock: resolvedClock,
    pastThreads,
  };

  const progressDigest =
    !skipHeavyPromptContext && snapshot
      ? formatRecentAndAllTimeProgress(snapshot, todayDateKey)
      : '';

  const localHour = resolvedClock?.time24
    ? Number.parseInt(resolvedClock.time24.slice(0, 2), 10)
    : null;
  const autoSkillPick =
    workspace === 'chat' && !hasManualSkills
      ? pickAutoSkillsForMessage({
          message: messages[messages.length - 1].text,
          localHour: Number.isFinite(localHour) ? localHour : null,
          hoursUntilBedtime: resolvedClock?.hoursUntilBedtime ?? null,
          hasUpcomingExam: cleanMemory.examDates.length > 0,
        })
      : null;
  const activeSkills: MistakeCoachSkillId[] | undefined =
    workspace === 'problem-solver'
      ? sanitizeMistakeCoachSkills(
          hasManualSkills ? body.activeSkills : DEFAULT_PROBLEM_SOLVER_SKILLS
        )
      : hasManualSkills
        ? sanitizeMistakeCoachSkills(body.activeSkills, mode)
        : autoSkillPick?.skills;
  const autoSelectedSkills = autoSkillPick?.skills ?? [];

  const systemInstruction =
    workspace === 'problem-solver'
      ? composeProblemSolverSystemInstruction({
          language,
          activeSkills,
          perspective,
          hasLiveTools,
        })
      : composeMistakeCoachChatSystemInstruction(language, mode, hasLiveTools, activeSkills);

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

  const executeChat = async (ctx: {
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

    const makePoolListener = (stage: string, labelPrefix: string) => {
      const startTimes = new Map<string, number>();
      return (event: {
        type: 'attempt_start' | 'attempt_success' | 'attempt_retry' | 'attempt_error';
        attempt: number;
        totalSlots?: number;
        modelLabel: string;
        keyIndex: number;
        coolingDown?: boolean;
        timeoutMs?: number;
        durationMs?: number;
        reason?: string;
        statusCode?: number | null;
        message?: string;
      }) => {
        const stepId = `model_${stage}_att${event.attempt}`;
        const keySlot = event.keyIndex + 1;
        if (event.type === 'attempt_start') {
          const now = Date.now();
          startTimes.set(stepId, now);
          ctx.emitStep({
            id: stepId,
            kind: 'thinking',
            label: `${labelPrefix} · ${event.modelLabel} · Key #${keySlot}`,
            detail: [
              `Level: ${thinkingLevel}`,
              `Attempt ${event.attempt}/${event.totalSlots ?? maxAttempts}`,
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
          const dur = event.durationMs ?? 0;
          ctx.emitStep({
            id: stepId,
            kind: 'thinking',
            label: `${labelPrefix} · Thought for ${formatElapsedMs(dur)}`,
            detail: `${event.modelLabel} · Key #${keySlot}`,
            status: 'done',
            startedAtMs: startTimes.get(stepId) ?? Date.now() - dur,
            durationMs: dur,
            modelLabel: event.modelLabel,
            keySlot,
          });
        } else if (event.type === 'attempt_retry') {
          const dur = event.durationMs ?? 0;
          ctx.emitStep({
            id: stepId,
            kind: 'retry',
            label: `${event.modelLabel} · Key #${keySlot} ${formatPoolFailureReason(event.reason ?? '', event.statusCode ?? null)}`,
            detail: `${event.message ?? ''} — trying next slot`.trim(),
            status: 'retrying',
            startedAtMs: startTimes.get(stepId) ?? Date.now() - dur,
            durationMs: dur,
            modelLabel: event.modelLabel,
            keySlot,
            ...(event.statusCode ? { errorCode: event.statusCode } : {}),
          });
        } else if (event.type === 'attempt_error') {
          const dur = event.durationMs ?? 0;
          ctx.emitStep({
            id: stepId,
            kind: 'error',
            label: `${event.modelLabel} · Key #${keySlot} ${formatPoolFailureReason(event.reason ?? '', event.statusCode ?? null)}`,
            detail: event.message,
            status: 'failed',
            startedAtMs: startTimes.get(stepId) ?? Date.now() - dur,
            durationMs: dur,
            modelLabel: event.modelLabel,
            keySlot,
            ...(event.statusCode ? { errorCode: event.statusCode } : {}),
          });
        }
      };
    };

    const contextExtras: string[] = [];
    if (snapshot) contextExtras.push('full Ruvo snapshot');
    if (memoryDigest) contextExtras.push('coach memory');
    if (progressDigest) contextExtras.push('progress history');
    if (crossAppDigest) contextExtras.push('cross-app signals');

    if (!isContinuationCall) {
      ctx.emitStep({
        id: 'prepare_context',
        kind: 'prepare',
        label: snapshot
          ? `Connected to full Ruvo data (${cleanMistakes.length} mistakes)`
          : `Loaded ${cleanMistakes.length} ${cleanMistakes.length === 1 ? 'mistake' : 'mistakes'}`,
        detail: [
          workspace === 'problem-solver' ? 'Solve a Problem' : 'Chat',
          `Depth: ${depth}`,
          `Keys configured: ${configuredKeyCount}`,
          ...(contextExtras.length > 0 ? [`Context: ${contextExtras.join(', ')}`] : []),
        ].join(' · '),
        status: 'done',
        startedAtMs: ctx.startedAtMs,
        durationMs: Math.max(1, Date.now() - ctx.startedAtMs),
      });
    }

    try {
      const requestedActiveLevel =
        body.activeThinkingLevel === 'medium' ||
        body.activeThinkingLevel === 'high' ||
        body.activeThinkingLevel === 'xhigh'
          ? body.activeThinkingLevel
          : thinkingLevel;
      let activeThinkingLevel: 'medium' | 'high' | 'xhigh' = requestedActiveLevel;

      const runInteractionWithThinkingGuard = async (
        stage: string,
        labelPrefix: string,
        timeoutMs: number,
        inputPayload: unknown,
        includeTools: boolean,
        overrideSys?: string,
        preferredLevel?: 'medium' | 'high' | 'xhigh'
      ) => {
        let levelToUse = preferredLevel ?? activeThinkingLevel;
        const doCall = (lvl: 'medium' | 'high' | 'xhigh') =>
          runWithGeminiKeyPool({
            models: GEMINI_THINKING_MODELS,
            timeoutMs,
            deadlineMs,
            signal: ctx.signal,
            maxAttempts,
            onEvent: makePoolListener(stage, labelPrefix),
            execute: async ({ ai, model, signal, attemptTimeoutMs }) =>
              ai.interactions.create(
                {
                  model,
                  system_instruction: overrideSys ?? systemInstruction,
                  input: inputPayload as Parameters<typeof ai.interactions.create>[0]['input'],
                  ...(includeTools
                    ? {
                        tools: COACH_READ_TOOLS as unknown as Parameters<
                          typeof ai.interactions.create
                        >[0]['tools'],
                      }
                    : {}),
                  generation_config: {
                    thinking_level: lvl,
                  },
                  store: false,
                },
                {
                  signal,
                  ...(attemptTimeoutMs ? { timeout_ms: attemptTimeoutMs } : {}),
                }
              ),
          });
        try {
          return await doCall(levelToUse);
        } catch (err) {
          if (!ctx.signal.aborted && levelToUse === 'xhigh' && isThinkingLevelRejectedError(err)) {
            levelToUse = 'high';
            activeThinkingLevel = 'high';
            ctx.emitStep({
              id: `downgrade_${stage}`,
              kind: 'retry',
              label: 'xhigh unavailable on this key — continuing at high depth',
              status: 'retrying',
              startedAtMs: Date.now(),
              errorCode: 400,
            });
            return doCall('high');
          }
          throw err;
        }
      };

      const runUltraCriticPass = async (
        draftText: string,
        evidenceLedger: string[]
      ): Promise<{ text: string; modelLabel?: string }> => {
        if (!tier.enableCriticPass || ctx.signal.aborted) return { text: draftText };
        const remainingMs = deadlineMs - Date.now();
        if (remainingMs < 35_000) {
          ctx.emitStep({
            id: 'ultra_critic',
            kind: 'retry',
            label: 'Ultra Critic skipped (low time left) — kept verified draft reply',
            detail: `Only ${formatElapsedMs(Math.max(0, remainingMs))} remained in the step budget.`,
            status: 'retrying',
            startedAtMs: Date.now(),
            durationMs: 1,
          });
          return { text: draftText };
        }

        const criticStart = Date.now();
        ctx.emitStep({
          id: 'ultra_critic',
          kind: 'validate',
          label: 'Ultra Critic · Verifying claims, time fit & trade-offs',
          detail: evidenceLedger.length > 0 ? `${evidenceLedger.length} tool evidence logs reviewed` : 'Auditing draft against snapshot',
          status: 'running',
          startedAtMs: criticStart,
        });

        try {
          const criticInput = [
            'ORIGINAL REQUEST & CONTEXT:',
            inputPrompt.slice(0, 50_000),
            ...(evidenceLedger.length > 0
              ? ['', 'TOOL EVIDENCE GATHERED:', evidenceLedger.join('\n\n').slice(0, 40_000)]
              : []),
            '',
            'DRAFT REPLY TO AUDIT & UPGRADE:',
            draftText,
          ].join('\n');

          const criticLevel: 'high' | 'xhigh' = remainingMs > 120_000 ? activeThinkingLevel === 'xhigh' ? 'xhigh' : 'high' : 'high';
          const criticPooled = await runInteractionWithThinkingGuard(
            'ultra_critic',
            'Ultra Critic',
            Math.min(180_000, Math.max(30_000, remainingMs - 10_000)),
            criticInput,
            false,
            composeUltraChatCriticInstruction(language),
            criticLevel
          );
          const refined = extractInteractionText(criticPooled.result);
          if (refined) {
            ctx.emitStep({
              id: 'ultra_critic',
              kind: 'validate',
              label: `Ultra Critic · Verified & refined (${formatElapsedMs(Date.now() - criticStart)})`,
              status: 'done',
              startedAtMs: criticStart,
              durationMs: Math.max(1, Date.now() - criticStart),
              modelLabel: criticPooled.modelLabel,
            });
            return { text: refined, modelLabel: criticPooled.modelLabel };
          }
          ctx.emitStep({
            id: 'ultra_critic',
            kind: 'retry',
            label: 'Ultra Critic returned empty output — kept verified draft reply',
            detail: 'The critic response had no text, so your verified primary reply was preserved.',
            status: 'retrying',
            startedAtMs: criticStart,
            durationMs: Math.max(1, Date.now() - criticStart),
            modelLabel: criticPooled.modelLabel,
          });
          return { text: draftText };
        } catch (criticErr) {
          const statusCode = getUpstreamStatus(criticErr);
          const detail = formatSafeUpstreamError(criticErr);
          ctx.emitStep({
            id: 'ultra_critic',
            kind: 'error',
            label: statusCode
              ? `Ultra Critic failed (HTTP ${statusCode}) — kept verified draft reply`
              : 'Ultra Critic failed — kept verified draft reply',
            detail: detail || 'The critic pass could not finish, so your verified primary reply was preserved.',
            status: 'failed',
            startedAtMs: criticStart,
            durationMs: Math.max(1, Date.now() - criticStart),
            ...(statusCode ? { errorCode: statusCode } : {}),
          });
          return { text: draftText };
        }
      };

      const sanitizeIncomingToolsUsed = (raw: unknown): CoachToolTrace[] => {
        if (!Array.isArray(raw)) return [];
        const out: CoachToolTrace[] = [];
        for (const item of raw) {
          if (!item || typeof item !== 'object') continue;
          const t = item as Partial<CoachToolTrace>;
          if (typeof t.name !== 'string' || typeof t.label !== 'string') continue;
          out.push({
            name: t.name.slice(0, 80),
            label: t.label.slice(0, 140),
            ...(typeof t.detail === 'string' ? { detail: t.detail.slice(0, 200) } : {}),
          });
          if (out.length >= 24) break;
        }
        return out;
      };

      const sanitizeIncomingStringList = (raw: unknown, maxItems: number, maxLen: number): string[] => {
        if (!Array.isArray(raw)) return [];
        const out: string[] = [];
        for (const item of raw) {
          if (typeof item !== 'string') continue;
          out.push(item.slice(0, maxLen));
          if (out.length >= maxItems) break;
        }
        return out;
      };

      const finalizeReplyPayload = (
        replyRaw: string,
        finalModel: string,
        finalTools: CoachToolTrace[]
      ) => {
        const { cleanText: textWithoutActions, actions } = extractCoachActionProposals(replyRaw);
        const { cleanText, clarifyingCheck } = extractClarifyingChoices(textWithoutActions);
        if (actions.length > 0) {
          ctx.emitStep({
            id: 'extract_actions',
            kind: 'validate',
            label: `Prepared ${actions.length} suggested ${actions.length === 1 ? 'action' : 'actions'}`,
            status: 'done',
            startedAtMs: Date.now(),
            durationMs: 1,
          });
        }
        if (clarifyingCheck) {
          ctx.emitStep({
            id: 'extract_choices',
            kind: 'validate',
            label: `Added quick clarifying check (${clarifyingCheck.options.length} choices)`,
            status: 'done',
            startedAtMs: Date.now(),
            durationMs: 1,
          });
        }
        ctx.succeed({
          ...(splitStep ? { nextAction: 'done' as const } : {}),
          reply: cleanText,
          actions,
          ...(clarifyingCheck ? { clarifyingCheck } : {}),
          ...(autoSelectedSkills.length > 0 ? { autoSkills: autoSelectedSkills } : {}),
          language,
          depth,
          workspace,
          ...(workspace === 'problem-solver' ? { perspective } : {}),
          toolsUsed: finalTools,
          modelUsed: finalModel,
          elapsedMs: Date.now() - ctx.startedAtMs,
          agentSteps: ctx.getSteps(),
        });
      };

      const buildCriticHandoffPayload = (
        rawDraft: string,
        evidence: string[],
        finalTools: CoachToolTrace[],
        modelLabel: string
      ) => {
        const extracted = extractCoachActionProposals(rawDraft);
        const choicesExtracted = extractClarifyingChoices(extracted.cleanText);
        return {
          nextAction: 'critic' as const,
          draftReply: rawDraft,
          draftCleanReply: choicesExtracted.cleanText,
          draftActions: extracted.actions,
          ...(choicesExtracted.clarifyingCheck
            ? { clarifyingCheck: choicesExtracted.clarifyingCheck }
            : {}),
          ...(autoSelectedSkills.length > 0 ? { autoSkills: autoSelectedSkills } : {}),
          evidenceLedger: evidence,
          toolsUsed: finalTools,
          activeThinkingLevel,
          modelUsed: modelLabel,
          elapsedMs: Date.now() - ctx.startedAtMs,
        };
      };

      if (hopIndex === 0 && phase === 'step' && autoSelectedSkills.length > 0) {
        const labelList = autoSelectedSkills
          .map((id) => MISTAKE_COACH_SKILLS.find((s) => s.id === id)?.label ?? id)
          .join(', ');
        ctx.emitStep({
          id: 'auto_skills_selected',
          kind: 'validate',
          label: `Auto-selected skills: ${labelList}`,
          detail: autoSkillPick
            ? autoSelectedSkills
                .map((id) => autoSkillPick.reasons[id])
                .filter(Boolean)
                .join(' · ')
            : undefined,
          status: 'done',
          startedAtMs: Date.now(),
          durationMs: 1,
        });
      }

      const incomingToolsUsed = sanitizeIncomingToolsUsed(body.toolsUsed);
      const incomingSeenKeys = sanitizeIncomingStringList(body.seenTraceKeys, 48, 280);
      const incomingEvidence = sanitizeIncomingStringList(body.evidenceLedger, 20, 4800);
      const incomingModelLabel =
        typeof body.lastModelLabel === 'string' ? body.lastModelLabel.slice(0, 80) : '';

      // Split-step Critic phase: gets its own fresh 5-minute request budget.
      if (splitStep && phase === 'critic') {
        const draftReply = typeof body.draftReply === 'string' ? body.draftReply : '';
        if (!draftReply.trim()) {
          ctx.fail(400, 'Missing draft reply for the critic pass.');
          return;
        }
        const criticized = await runUltraCriticPass(draftReply, incomingEvidence);
        finalizeReplyPayload(
          criticized.text,
          criticized.modelLabel || incomingModelLabel,
          incomingToolsUsed
        );
        return;
      }

      // Split-step Wrap phase: runs no-tools final writeup with its own fresh budget.
      if (splitStep && phase === 'wrap') {
        const incomingSteps = Array.isArray(body.conversationSteps)
          ? (body.conversationSteps.filter(
              (s): s is Record<string, unknown> => Boolean(s && typeof s === 'object' && !Array.isArray(s))
            ) as Array<Record<string, unknown>>)
          : [];
        if (incomingSteps.length === 0) {
          ctx.fail(400, 'Missing conversation state for final reply step.');
          return;
        }
        ctx.emitStep({
          id: 'wrap_notice',
          kind: 'validate',
          label: 'Finished reading data — writing final reply',
          status: 'done',
          startedAtMs: Date.now(),
          durationMs: 1,
        });
        const wrapSteps = [
          ...incomingSteps,
          {
            type: 'user_input',
            content: [
              {
                type: 'text',
                text: 'You have finished checking the student’s data. Now give a clear, helpful, well-grounded final reply in the requested language using the facts you already gathered.',
              },
            ],
          },
        ];
        const wrapPooled = await runInteractionWithThinkingGuard(
          'wrap',
          'Final reply',
          200_000,
          wrapSteps,
          false
        );
        const wrappedReply = extractInteractionText(wrapPooled.result);
        if (!wrappedReply) {
          ctx.fail(502, 'The coach returned an empty reply. Please try asking again.');
          return;
        }
        if (tier.enableCriticPass) {
          ctx.succeed(
            buildCriticHandoffPayload(
              wrappedReply,
              incomingEvidence,
              incomingToolsUsed,
              wrapPooled.modelLabel
            )
          );
          return;
        }
        finalizeReplyPayload(wrappedReply, wrapPooled.modelLabel, incomingToolsUsed);
        return;
      }

      if (!snapshot) {
        const pooled = await runInteractionWithThinkingGuard(
          'single',
          workspace === 'problem-solver' ? 'Reasoning' : 'Thinking',
          tier.perHopTimeoutMs,
          inputPrompt,
          false
        );

        let rawReply = extractInteractionText(pooled.result);
        let usedModel = pooled.modelLabel;
        if (!rawReply) {
          ctx.fail(502, 'The coach returned an empty reply. Please try asking again.');
          return;
        }
        if (splitStep && tier.enableCriticPass) {
          ctx.succeed(buildCriticHandoffPayload(rawReply, [], [], usedModel));
          return;
        }
        if (tier.enableCriticPass) {
          const criticized = await runUltraCriticPass(rawReply, []);
          rawReply = criticized.text;
          if (criticized.modelLabel) usedModel = criticized.modelLabel;
        }
        finalizeReplyPayload(rawReply, usedModel, []);
        return;
      }

      // Multi-hop stateless function calling (store: false lets any hop rotate keys/models seamlessly!)
      const toolsUsed: CoachToolTrace[] = splitStep ? incomingToolsUsed.slice() : [];
      const seenTraceKeys = new Set<string>(splitStep ? incomingSeenKeys : []);
      const evidenceLedger: string[] = splitStep ? incomingEvidence.slice() : [];
      const initialConversationSteps: Array<Record<string, unknown>> =
        splitStep &&
        hopIndex > 0 &&
        Array.isArray(body.conversationSteps) &&
        body.conversationSteps.length > 0
          ? body.conversationSteps.filter(
              (s): s is Record<string, unknown> => Boolean(s && typeof s === 'object' && !Array.isArray(s))
            )
          : [
              {
                type: 'user_input',
                content: [{ type: 'text', text: inputPrompt }],
              },
            ];
      const conversationSteps = initialConversationSteps;

      let finalReply = '';
      let lastModelLabel = incomingModelLabel;
      const startHop = splitStep ? hopIndex : 0;
      const endHop = splitStep ? Math.min(maxToolHops, hopIndex + 1) : maxToolHops;

      for (let hop = startHop; hop < endHop; hop++) {
        if (ctx.signal.aborted) return;
        const hopLabel = hop === 0 ? `Thinking (${tier.shortLabel})` : `Step ${hop + 1}`;
        const pooled = await runInteractionWithThinkingGuard(
          `hop${hop}`,
          hopLabel,
          splitStep ? Math.min(240_000, Math.max(tier.perHopTimeoutMs, 180_000)) : tier.perHopTimeoutMs,
          conversationSteps,
          true
        );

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
        for (let callIdx = 0; callIdx < functionCalls.length; callIdx++) {
          const call = functionCalls[callIdx];
          const trace = formatToolTraceForUi(call.name, call.arguments);
          const toolStepId = `tool_hop${hop}_${callIdx}`;
          const toolStart = Date.now();
          const isValid = isValidCoachReadToolName(call.name);

          ctx.emitStep({
            id: toolStepId,
            kind: 'tool',
            label: trace.label,
            detail: trace.detail,
            status: 'running',
            startedAtMs: toolStart,
          });

          const output = isValid
            ? executeCoachReadTool(snapshot, call.name, call.arguments, toolRuntimeContext)
            : { error: `Unknown tool: ${call.name}` };
          const toolDuration = Math.max(1, Date.now() - toolStart);
          const outSummary = summarizeToolOutput(output);
          const hasToolErr =
            Boolean(output && typeof output === 'object' && 'error' in (output as Record<string, unknown>));

          ctx.emitStep({
            id: toolStepId,
            kind: 'tool',
            label: trace.label,
            detail: [trace.detail, outSummary].filter(Boolean).join(' · '),
            status: hasToolErr ? 'failed' : 'done',
            startedAtMs: toolStart,
            durationMs: toolDuration,
          });

          const traceKey = `${trace.name}|${trace.detail ?? ''}`;
          if (!seenTraceKeys.has(traceKey) && toolsUsed.length < 24) {
            seenTraceKeys.add(traceKey);
            toolsUsed.push(trace);
          }

          const serialized = serializeToolResultSafely(output, splitStep ? 30000 : 40000);
          if (tier.enableCriticPass) {
            const entry = `[${call.name} ${trace.detail ? `(${trace.detail})` : ''}]\n${serialized.slice(0, 4500)}`;
            if (evidenceLedger.length < 20) {
              evidenceLedger.push(entry);
            } else {
              // Preserve earliest anchor + newest tool evidence when >20 calls occur across Ultra hops.
              evidenceLedger.splice(4, 1);
              evidenceLedger.push(entry);
            }
          }

          resultSteps.push({
            type: 'function_result',
            call_id: call.id,
            name: call.name,
            result: serialized,
          });
        }

        const safeReturnedSteps = sanitizeStepsForNextTurn(steps);
        conversationSteps.push(...safeReturnedSteps, ...resultSteps);

        if (splitStep) {
          const compacted = compactConversationStepsForBudget(conversationSteps);
          if (hop + 1 < maxToolHops) {
            ctx.succeed({
              nextAction: 'continue_hop' as const,
              nextHopIndex: hop + 1,
              conversationSteps: compacted,
              toolsUsed,
              seenTraceKeys: Array.from(seenTraceKeys),
              evidenceLedger,
              activeThinkingLevel,
              modelUsed: lastModelLabel,
              elapsedMs: Date.now() - ctx.startedAtMs,
            });
            return;
          }
          ctx.succeed({
            nextAction: 'wrap' as const,
            conversationSteps: compacted,
            toolsUsed,
            seenTraceKeys: Array.from(seenTraceKeys),
            evidenceLedger,
            activeThinkingLevel,
            modelUsed: lastModelLabel,
            elapsedMs: Date.now() - ctx.startedAtMs,
          });
          return;
        }
      }

      if (splitStep) {
        if (!finalReply) {
          ctx.fail(502, 'The coach returned an empty reply. Please try asking again.');
          return;
        }
        if (tier.enableCriticPass) {
          ctx.succeed(
            buildCriticHandoffPayload(finalReply, evidenceLedger, toolsUsed, lastModelLabel)
          );
          return;
        }
        finalizeReplyPayload(finalReply, lastModelLabel, toolsUsed);
        return;
      }

      // Wrap-up turn without tools if the model finished its last hop still calling tools (single-request mode)
      if (!finalReply) {
        if (ctx.signal.aborted) return;
        ctx.emitStep({
          id: 'wrap_notice',
          kind: 'validate',
          label: 'Finished reading data — writing final reply',
          status: 'done',
          startedAtMs: Date.now(),
          durationMs: 1,
        });
        conversationSteps.push({
          type: 'user_input',
          content: [
            {
              type: 'text',
              text: 'You have finished checking the student’s data. Now give a clear, helpful, well-grounded final reply in the requested language using the facts you already gathered.',
            },
          ],
        });
        const wrapPooled = await runInteractionWithThinkingGuard(
          'wrap',
          'Final reply',
          180_000,
          conversationSteps,
          false
        );
        lastModelLabel = wrapPooled.modelLabel;
        finalReply = extractInteractionText(wrapPooled.result);
      }

      if (!finalReply) {
        ctx.fail(502, 'The coach returned an empty reply. Please try asking again.');
        return;
      }

      if (tier.enableCriticPass) {
        const criticized = await runUltraCriticPass(finalReply, evidenceLedger);
        finalReply = criticized.text;
        if (criticized.modelLabel) lastModelLabel = criticized.modelLabel;
      }

      finalizeReplyPayload(finalReply, lastModelLabel, toolsUsed);
    } catch (err) {
      if (ctx.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        return;
      }
      const poolErr = err as GeminiPoolError;
      const status = getUpstreamStatus(err);
      console.error(`[mistake-coach-chat:${workspace}] request failed:`, formatSafeUpstreamError(err));
      if (poolErr.noKeysConfigured) {
        ctx.fail(
          503,
          'Mistake Coach Chat needs GEMINI_API_KEY in your Vercel Environment Variables (or hosting secrets).'
        );
        return;
      }
      if (poolErr.allQuotaExhausted && poolErr.timedOut) {
        ctx.fail(
          status === 429 ? 429 : 504,
          'Some Gemini keys hit their limit while remaining slots timed out. Check the steps above, wait a moment, or retry in Fast mode.'
        );
        return;
      }
      if (poolErr.timedOut || isTimeoutError(err) || status === 504) {
        ctx.fail(
          504,
          'The coach hit the 5-minute timeout limit across the available slots. Check the steps below, then try Fast mode or resend your message.'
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
          'Gemini rejected the conversation step format. Try clearing old chat messages or retrying.'
        );
        return;
      }
      ctx.fail(502, 'Unable to send your message right now. Please try again.');
    }
  };

  if (wantsStream) {
    return createCoachNdjsonResponse(req.signal, executeChat);
  }

  let jsonStatus = 200;
  let jsonBody: Record<string, unknown> = {};
  await executeChat({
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
