export type CoachAgentStepStatus = 'running' | 'done' | 'retrying' | 'failed';

export type CoachAgentStepKind =
  | 'prepare'
  | 'model'
  | 'thinking'
  | 'tool'
  | 'retry'
  | 'validate'
  | 'error'
  | 'done';

export interface CoachAgentStep {
  id: string;
  kind: CoachAgentStepKind;
  label: string;
  detail?: string;
  status: CoachAgentStepStatus;
  startedAtMs: number;
  durationMs?: number;
  modelLabel?: string;
  keySlot?: number;
  errorCode?: number;
}

export type CoachAgentStreamEvent<TResult = unknown> =
  | { type: 'step'; step: CoachAgentStep }
  | { type: 'heartbeat'; elapsedMs: number; ts: number }
  | { type: 'result'; data: TResult; elapsedMs: number; steps: CoachAgentStep[] }
  | {
      type: 'error';
      status: number;
      error: string;
      elapsedMs: number;
      steps: CoachAgentStep[];
    };

export const COACH_AGENT_MAX_DURATION_SEC = 300; // 5 minutes (Vercel Hobby max)
export const COACH_AGENT_SERVER_BUDGET_MS = 280_000; // 4m 40s (leaves 20s to flush error/result cleanly)
export const COACH_AGENT_CLIENT_TIMEOUT_MS = 310_000; // 5m 10s
export const COACH_AGENT_HEARTBEAT_MS = 5_000;
/** Keeps split-step continuation payloads comfortably under Vercel's 4.5 MB body cap. */
export const COACH_MAX_STEP_TRANSFER_BYTES = 2_400_000;

export const COACH_AGENT_STEP_LIMITS = {
  MAX_STEPS: 120,
  MAX_LABEL_LEN: 180,
  MAX_DETAIL_LEN: 300,
} as const;

const VALID_STATUSES = new Set<CoachAgentStepStatus>(['running', 'done', 'retrying', 'failed']);
const VALID_KINDS = new Set<CoachAgentStepKind>([
  'prepare',
  'model',
  'thinking',
  'tool',
  'retry',
  'validate',
  'error',
  'done',
]);

export function formatElapsedMs(ms: number): string {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  if (safe < 1000) {
    return `${Math.max(1, Math.round(safe))}ms`;
  }
  const totalSec = Math.floor(safe / 1000);
  if (totalSec < 60) {
    return `${totalSec}s`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function sanitizeCoachAgentStep(raw: unknown, fallbackIdx = 0): CoachAgentStep | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim().slice(0, 80)
      : `step_${fallbackIdx + 1}`;
  const kindRaw = typeof obj.kind === 'string' ? obj.kind : '';
  const kind: CoachAgentStepKind = VALID_KINDS.has(kindRaw as CoachAgentStepKind)
    ? (kindRaw as CoachAgentStepKind)
    : 'model';
  const statusRaw = typeof obj.status === 'string' ? obj.status : '';
  const status: CoachAgentStepStatus = VALID_STATUSES.has(statusRaw as CoachAgentStepStatus)
    ? (statusRaw as CoachAgentStepStatus)
    : 'done';
  const label =
    typeof obj.label === 'string'
      ? obj.label.replace(/\s+/g, ' ').trim().slice(0, COACH_AGENT_STEP_LIMITS.MAX_LABEL_LEN)
      : '';
  if (!label) return null;

  const detail =
    typeof obj.detail === 'string' && obj.detail.trim()
      ? obj.detail.replace(/\s+/g, ' ').trim().slice(0, COACH_AGENT_STEP_LIMITS.MAX_DETAIL_LEN)
      : undefined;
  const startedAtMs =
    typeof obj.startedAtMs === 'number' && Number.isFinite(obj.startedAtMs)
      ? Math.max(0, Math.floor(obj.startedAtMs))
      : Date.now();
  const durationMs =
    typeof obj.durationMs === 'number' && Number.isFinite(obj.durationMs)
      ? Math.max(0, Math.round(obj.durationMs))
      : undefined;
  const modelLabel =
    typeof obj.modelLabel === 'string' && obj.modelLabel.trim()
      ? obj.modelLabel.trim().slice(0, 48)
      : undefined;
  const keySlot =
    typeof obj.keySlot === 'number' && Number.isFinite(obj.keySlot) && obj.keySlot >= 1
      ? Math.floor(obj.keySlot)
      : undefined;
  const errorCode =
    typeof obj.errorCode === 'number' && Number.isFinite(obj.errorCode) && obj.errorCode >= 100
      ? Math.floor(obj.errorCode)
      : undefined;

  return {
    id,
    kind,
    label,
    ...(detail ? { detail } : {}),
    status,
    startedAtMs,
    ...(durationMs !== undefined ? { durationMs } : {}),
    ...(modelLabel ? { modelLabel } : {}),
    ...(keySlot !== undefined ? { keySlot } : {}),
    ...(errorCode !== undefined ? { errorCode } : {}),
  };
}

export function sanitizeCoachAgentSteps(raw: unknown): CoachAgentStep[] {
  if (!Array.isArray(raw)) return [];
  const out: CoachAgentStep[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < COACH_AGENT_STEP_LIMITS.MAX_STEPS; i++) {
    const step = sanitizeCoachAgentStep(raw[i], i);
    if (!step || seen.has(step.id)) continue;
    seen.add(step.id);
    out.push(step);
  }
  return out;
}

export function upsertAgentStep(
  list: ReadonlyArray<CoachAgentStep>,
  incoming: CoachAgentStep
): CoachAgentStep[] {
  const idx = list.findIndex((s) => s.id === incoming.id);
  if (idx === -1) {
    if (list.length >= COACH_AGENT_STEP_LIMITS.MAX_STEPS) {
      return [...list.slice(0, COACH_AGENT_STEP_LIMITS.MAX_STEPS - 1), incoming];
    }
    return [...list, incoming];
  }
  const next = list.slice();
  next[idx] = { ...next[idx], ...incoming };
  return next;
}

/**
 * Merges a new batch of steps (e.g. from a chained split-step request) into an
 * accumulated timeline without duplicating step ids.
 */
export function mergeAgentSteps(
  existing: ReadonlyArray<CoachAgentStep>,
  incoming: ReadonlyArray<CoachAgentStep>
): CoachAgentStep[] {
  let out = existing.slice();
  for (const step of incoming) {
    out = upsertAgentStep(out, step);
  }
  return out;
}

/**
 * Formats a Gemini key-pool failure reason and optional HTTP status code into
 * a short, honest, plain-English label shared across all AI API routes.
 */
export function formatPoolFailureReason(reason: string, statusCode: number | null): string {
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

export interface AgentFailureSummary {
  headline: string;
  reason: string;
  failedCount: number;
  retryCount: number;
  errorCode?: number;
}

/**
 * Derives an honest, factual failure/issue summary strictly from recorded step
 * data and an optional real error message. Never fabricates details.
 */
export function buildAgentFailureSummary(
  steps: ReadonlyArray<CoachAgentStep>,
  explicitError?: string | null
): AgentFailureSummary | null {
  const failedSteps = steps.filter((s) => s.status === 'failed' || s.kind === 'error');
  const retrySteps = steps.filter((s) => s.status === 'retrying' || s.kind === 'retry');
  const cleanExplicit = typeof explicitError === 'string' ? explicitError.trim() : '';

  if (failedSteps.length === 0 && retrySteps.length === 0 && !cleanExplicit) {
    return null;
  }

  const lastFailed = failedSteps[failedSteps.length - 1];
  const lastRetry = retrySteps[retrySteps.length - 1];
  const primaryStep = lastFailed ?? lastRetry;
  const errorCode =
    lastFailed?.errorCode ??
    lastRetry?.errorCode ??
    [...steps].reverse().find((s) => s.errorCode)?.errorCode;

  const failedCount = failedSteps.length;
  const retryCount = retrySteps.length;

  let headline = 'Run encountered an issue';
  if (cleanExplicit && failedCount > 0) {
    headline = `Failed at: ${lastFailed.label}`;
  } else if (failedCount > 0) {
    headline =
      failedCount === 1
        ? `1 step failed: ${lastFailed.label}`
        : `${failedCount} steps failed (last: ${lastFailed.label})`;
  } else if (cleanExplicit) {
    headline = 'Run did not complete';
  } else if (retryCount > 0) {
    headline =
      retryCount === 1
        ? `Recovered after 1 retry`
        : `Recovered after ${retryCount} retries`;
  }

  const reason =
    cleanExplicit ||
    primaryStep?.detail ||
    primaryStep?.label ||
    'No further details were returned by the server.';

  return {
    headline,
    reason,
    failedCount,
    retryCount,
    ...(errorCode ? { errorCode } : {}),
  };
}

/**
 * Compacts stateless Gemini function-calling history between split-step HTTP
 * requests so the accumulated payload stays safely under Vercel's 4.5 MB body
 * limit while always preserving the original user input and latest tool turns.
 */
export function compactConversationStepsForBudget(
  steps: ReadonlyArray<Record<string, unknown>>,
  maxBytes: number = COACH_MAX_STEP_TRANSFER_BYTES
): Array<Record<string, unknown>> {
  const safeSteps = steps.map((s) => ({ ...s }));
  const byteSize = (arr: ReadonlyArray<Record<string, unknown>>): number => {
    try {
      return JSON.stringify(arr).length;
    } catch {
      return maxBytes + 1;
    }
  };
  if (byteSize(safeSteps) <= maxBytes) return safeSteps;

  // Phase 1: trim oldest function_result payloads first (keeps call structure intact).
  const keepRecentCount = 4;
  for (let i = 1; i < Math.max(1, safeSteps.length - keepRecentCount); i++) {
    const step = safeSteps[i];
    if (step.type === 'function_result' && typeof step.result === 'string' && step.result.length > 1500) {
      safeSteps[i] = {
        ...step,
        result: `${step.result.slice(0, 1200)}\n... [truncated older tool output to fit request budget]`,
      };
      if (byteSize(safeSteps) <= maxBytes) return safeSteps;
    }
  }

  // Phase 2: trim any remaining large older function_result strings even closer to the tail.
  for (let i = 1; i < safeSteps.length; i++) {
    const step = safeSteps[i];
    if (step.type === 'function_result' && typeof step.result === 'string' && step.result.length > 6000) {
      safeSteps[i] = {
        ...step,
        result: `${step.result.slice(0, 5500)}\n... [truncated to fit request budget]`,
      };
      if (byteSize(safeSteps) <= maxBytes) return safeSteps;
    }
  }

  // Phase 3: drop oversized thought text inside non-latest steps if still over budget.
  for (let i = 1; i < Math.max(1, safeSteps.length - 2); i++) {
    const step = safeSteps[i];
    if (step.type === 'thought' && typeof step.summary === 'string' && step.summary.length > 400) {
      safeSteps[i] = { ...step, summary: step.summary.slice(0, 400) };
      if (byteSize(safeSteps) <= maxBytes) return safeSteps;
    }
  }

  return safeSteps;
}

/**
 * Helper to create a real-time NDJSON progress stream for Next.js API routes.
 * Sends periodic keep-alive heartbeats so proxies do not terminate long agent runs.
 */
export function createCoachNdjsonResponse<TResult>(
  reqSignal: AbortSignal | undefined,
  runner: (ctx: {
    emitStep: (step: CoachAgentStep) => void;
    getSteps: () => CoachAgentStep[];
    succeed: (data: TResult) => void;
    fail: (status: number, error: string) => void;
    signal: AbortSignal;
    startedAtMs: number;
  }) => Promise<void>
): Response {
  const encoder = new TextEncoder();
  const startedAtMs = Date.now();
  const abortController = new AbortController();
  let steps: CoachAgentStep[] = [];
  let closed = false;

  if (reqSignal) {
    if (reqSignal.aborted) {
      abortController.abort(reqSignal.reason);
    } else {
      reqSignal.addEventListener('abort', () => abortController.abort(reqSignal.reason), {
        once: true,
      });
    }
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
      let finished = false;

      const writeEvent = (event: CoachAgentStreamEvent<TResult>) => {
        if (closed || finished) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          closed = true;
        }
      };

      const closeStream = () => {
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (closed || finished) return;
        finished = true;
        try {
          controller.close();
        } catch {
          closed = true;
        }
      };

      const emitStep = (step: CoachAgentStep) => {
        steps = upsertAgentStep(steps, step);
        writeEvent({ type: 'step', step });
      };

      const succeed = (data: TResult) => {
        writeEvent({
          type: 'result',
          data,
          elapsedMs: Date.now() - startedAtMs,
          steps,
        });
        closeStream();
      };

      const fail = (status: number, error: string) => {
        writeEvent({
          type: 'error',
          status,
          error,
          elapsedMs: Date.now() - startedAtMs,
          steps,
        });
        closeStream();
      };

      heartbeatTimer = setInterval(() => {
        if (closed || finished || abortController.signal.aborted) return;
        writeEvent({
          type: 'heartbeat',
          elapsedMs: Date.now() - startedAtMs,
          ts: Date.now(),
        });
      }, COACH_AGENT_HEARTBEAT_MS);

      abortController.signal.addEventListener(
        'abort',
        () => {
          closeStream();
        },
        { once: true }
      );

      void runner({
        emitStep,
        getSteps: () => steps.slice(),
        succeed,
        fail,
        signal: abortController.signal,
        startedAtMs,
      }).catch(() => {
        fail(502, 'The coach run stopped unexpectedly before finishing. Please try again.');
      });
    },
    cancel() {
      closed = true;
      abortController.abort();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}

export interface ConsumedNdjsonResult<TResult> {
  ok: boolean;
  status: number;
  data?: TResult;
  error?: string;
  elapsedMs: number;
  steps: CoachAgentStep[];
}

/**
 * Parses either an NDJSON live progress stream or a normal JSON response cleanly.
 * Guarantees non-JSON proxy failures (like HTML 504/502) expose the real HTTP status code.
 */
export async function consumeCoachResponse<TResult>(
  res: Response,
  callbacks?: {
    onStep?: (step: CoachAgentStep, allSteps: CoachAgentStep[]) => void;
    onHeartbeat?: (elapsedMs: number) => void;
  }
): Promise<ConsumedNdjsonResult<TResult>> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();

  // Normal JSON response (errors before streaming starts, or non-streaming caller)
  if (!contentType.includes('application/x-ndjson') || !res.body) {
    const rawText = await res.text().catch(() => '');
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }
    if (!res.ok) {
      const serverErr =
        parsed && typeof parsed.error === 'string' && parsed.error.trim()
          ? parsed.error.trim()
          : '';
      const fallback =
        res.status === 504
          ? 'The server timed out (HTTP 504). Your hosting plan may cap requests before the agent finished — check maxDuration or retry.'
          : res.status === 502 || res.status === 503
            ? `The server could not finish right now (HTTP ${res.status}). Please retry.`
            : res.status === 413
              ? 'Your request was too large (HTTP 413). Try filtering to a smaller area.'
              : `Server returned an unexpected error (HTTP ${res.status}). Please retry.`;
      return {
        ok: false,
        status: res.status,
        error: serverErr || fallback,
        elapsedMs: 0,
        steps: [],
      };
    }
    if (!parsed) {
      return {
        ok: false,
        status: res.status,
        error: `Received an incomplete response from the server (HTTP ${res.status}). Please retry.`,
        elapsedMs: 0,
        steps: [],
      };
    }
    return {
      ok: true,
      status: res.status,
      data: parsed as TResult,
      elapsedMs: 0,
      steps: [],
    };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let steps: CoachAgentStep[] = [];
  let finalResult: ConsumedNdjsonResult<TResult> | null = null;

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let event: CoachAgentStreamEvent<TResult>;
    try {
      event = JSON.parse(trimmed) as CoachAgentStreamEvent<TResult>;
    } catch {
      return;
    }
    if (event.type === 'step' && event.step) {
      const clean = sanitizeCoachAgentStep(event.step, steps.length);
      if (clean) {
        steps = upsertAgentStep(steps, clean);
        callbacks?.onStep?.(clean, steps);
      }
      return;
    }
    if (event.type === 'heartbeat') {
      callbacks?.onHeartbeat?.(event.elapsedMs);
      return;
    }
    if (event.type === 'result') {
      const mergedSteps =
        Array.isArray(event.steps) && event.steps.length > 0
          ? sanitizeCoachAgentSteps(event.steps)
          : steps;
      steps = mergedSteps;
      finalResult = {
        ok: true,
        status: 200,
        data: event.data,
        elapsedMs: event.elapsedMs,
        steps: mergedSteps,
      };
      return;
    }
    if (event.type === 'error') {
      const mergedSteps =
        Array.isArray(event.steps) && event.steps.length > 0
          ? sanitizeCoachAgentSteps(event.steps)
          : steps;
      steps = mergedSteps;
      finalResult = {
        ok: false,
        status: event.status || 502,
        error: event.error || `The agent stopped with an error (HTTP ${event.status || 502}).`,
        elapsedMs: event.elapsedMs,
        steps: mergedSteps,
      };
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nlIdx = buffer.indexOf('\n');
      while (nlIdx !== -1) {
        const line = buffer.slice(0, nlIdx);
        buffer = buffer.slice(nlIdx + 1);
        processLine(line);
        nlIdx = buffer.indexOf('\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      processLine(buffer);
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    if (finalResult) return finalResult;
    const rawDetail =
      err instanceof Error
        ? [err.name, err.message].filter(Boolean).join(': ').trim()
        : String(err ?? '').trim();
    const safeDetail = rawDetail.replace(/\s+/g, ' ').slice(0, 220);
    return {
      ok: false,
      status: 0,
      error: safeDetail
        ? `The live connection dropped mid-run (${safeDetail}). Check the steps above and retry.`
        : 'The live connection dropped before the agent finished. Check the steps above and retry.',
      elapsedMs: 0,
      steps,
    };
  }

  if (finalResult) return finalResult;

  return {
    ok: false,
    status: 502,
    error: 'The connection ended before the agent finished writing its reply. Check the steps below and retry.',
    elapsedMs: 0,
    steps,
  };
}
