import { GoogleGenAI } from '@google/genai';

/**
 * Free-tier thinking/text models ordered strictly strongest first.
 * Paid-only models (neon/carbon/argon) are intentionally excluded.
 */
export const GEMINI_THINKING_MODELS = [
  'gemini-helium',
  'gemini-4-hydrogen',
] as const;

/**
 * Voice transcription stays isolated on the dedicated transcribe model so
 * audio clips never spend Helium or Hydrogen thinking quota.
 */
export const GEMINI_TRANSCRIBE_MODELS = [
  'gemini-3.5-transcribe',
] as const;

export type GeminiModelName =
  | (typeof GEMINI_THINKING_MODELS)[number]
  | (typeof GEMINI_TRANSCRIBE_MODELS)[number];

export interface GeminiSlot {
  keyIndex: number;
  apiKey: string;
  model: string;
  coolingDown: boolean;
  cooldownUntilMs: number;
}

export interface GeminiPoolError extends Error {
  status?: number;
  allQuotaExhausted?: boolean;
  noKeysConfigured?: boolean;
  timedOut?: boolean;
}

const MINUTE_QUOTA_COOLDOWN_MS = 60 * 1000;
const DAILY_QUOTA_COOLDOWN_MS = 10 * 60 * 1000;
const INVALID_KEY_COOLDOWN_MS = 5 * 60 * 1000;

const slotCooldowns = new Map<string, number>();
const invalidKeyCooldowns = new Map<string, number>();
const clientCache = new Map<string, GoogleGenAI>();

export function getGeminiModelLabel(model: string): string {
  switch (model) {
    case 'gemini-helium':
      return 'Gemini Helium';
    case 'gemini-4-hydrogen':
      return 'Gemini 4 Hydrogen';
    case 'gemini-3.5-transcribe':
      return 'Gemini 3.5 Transcribe';
    default:
      return model;
  }
}

/**
 * Collects distinct non-empty API keys from server env vars in order:
 * GEMINI_API_KEY, GEMINI_API_KEY_2..5, and optional comma-separated GEMINI_API_KEYS.
 */
export function parseGeminiApiKeys(
  env: Record<string, string | undefined> = process.env
): string[] {
  const candidates: string[] = [];
  const numberedNames = ['GEMINI_API_KEY'];
  for (let i = 2; i <= 20; i++) {
    numberedNames.push(`GEMINI_API_KEY_${i}`);
  }

  for (const name of numberedNames) {
    const val = env[name]?.trim();
    if (val) candidates.push(val);
  }

  const listVal = env.GEMINI_API_KEYS?.trim();
  if (listVal) {
    for (const part of listVal.split(/[\n,;]+/)) {
      const cleaned = part.trim();
      if (cleaned) candidates.push(cleaned);
    }
  }

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const key of candidates) {
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(key);
  }
  return deduped;
}

function slotKey(apiKey: string, model: string): string {
  // Never store full raw keys in error text; use simple non-reversible fingerprint for Map key.
  let hash = 2166136261;
  for (let i = 0; i < apiKey.length; i++) {
    hash ^= apiKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${(hash >>> 0).toString(36)}:${model}`;
}

function keyFingerprint(apiKey: string): string {
  let hash = 2166136261;
  for (let i = 0; i < apiKey.length; i++) {
    hash ^= apiKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function getUpstreamStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const candidate = err as { status?: unknown; statusCode?: unknown };
  if (typeof candidate.status === 'number') return candidate.status;
  if (typeof candidate.statusCode === 'number') return candidate.statusCode;
  return null;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string') {
    return (err as { message: string }).message;
  }
  return String(err ?? '');
}

export function isQuotaError(err: unknown): boolean {
  const status = getUpstreamStatus(err);
  if (status === 429) return true;
  const msg = getErrorMessage(err);
  return /RESOURCE_EXHAUSTED|quota|rate[- ]?limit/i.test(msg);
}

export function isDailyQuotaError(err: unknown): boolean {
  const msg = getErrorMessage(err);
  return /per[- ]?day|daily|requestsperday/i.test(msg);
}

export function isKeyAuthError(err: unknown): boolean {
  const status = getUpstreamStatus(err);
  if (status === 401 || status === 403) return true;
  const msg = getErrorMessage(err);
  return /API_KEY_INVALID|invalid api key|permission[- ]?denied/i.test(msg);
}

export function isModelUnavailableError(err: unknown): boolean {
  const status = getUpstreamStatus(err);
  if (status === 404) return true;
  const msg = getErrorMessage(err);
  return /model.*not found|unsupported model/i.test(msg);
}

export function isPoolTimeoutError(err: unknown): boolean {
  if (err && typeof err === 'object' && 'timedOut' in err && (err as { timedOut?: unknown }).timedOut === true) {
    return true;
  }
  const status = getUpstreamStatus(err);
  if (status === 504 || status === 408) return true;
  const msg = getErrorMessage(err);
  return /timeout|timed\s*out|deadline[-_ ]?exceeded|ETIMEDOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT/i.test(
    msg
  );
}

export function isRetryableServerError(err: unknown): boolean {
  const status = getUpstreamStatus(err);
  if (status === 500 || status === 502 || status === 503 || status === 504) return true;
  const msg = getErrorMessage(err);
  return /timeout|timed\s*out|network|ECONNRESET|ETIMEDOUT|overloaded|unavailable/i.test(msg);
}

export function markSlotCooldown(
  apiKey: string,
  model: string,
  durationMs: number,
  nowMs = Date.now()
): void {
  slotCooldowns.set(slotKey(apiKey, model), nowMs + Math.max(1000, durationMs));
}

export function markKeyInvalidCooldown(
  apiKey: string,
  durationMs = INVALID_KEY_COOLDOWN_MS,
  nowMs = Date.now()
): void {
  invalidKeyCooldowns.set(keyFingerprint(apiKey), nowMs + Math.max(1000, durationMs));
}

export function clearGeminiPoolCooldowns(): void {
  slotCooldowns.clear();
  invalidKeyCooldowns.clear();
}

/**
 * Returns candidates ordered STRICTLY strongest-model-first across ALL keys:
 * (key1, helium) -> (key2, helium) -> (key3, helium) -> (key1, hydrogen) -> ...
 * Healthy slots always come before cooling-down slots (cooling slots still stay
 * at the tail ordered by earliest expiry so a brief burst never deadlocks).
 */
export function buildCandidateSlots(
  keys: ReadonlyArray<string>,
  models: ReadonlyArray<string>,
  nowMs = Date.now()
): GeminiSlot[] {
  const healthy: GeminiSlot[] = [];
  const cooling: GeminiSlot[] = [];

  for (const model of models) {
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex++) {
      const apiKey = keys[keyIndex];
      const keyCoolUntil = invalidKeyCooldowns.get(keyFingerprint(apiKey)) ?? 0;
      const modelCoolUntil = slotCooldowns.get(slotKey(apiKey, model)) ?? 0;
      const cooldownUntilMs = Math.max(keyCoolUntil, modelCoolUntil);
      const isCooling = cooldownUntilMs > nowMs;

      const slot: GeminiSlot = {
        keyIndex,
        apiKey,
        model,
        coolingDown: isCooling,
        cooldownUntilMs,
      };
      if (isCooling) cooling.push(slot);
      else healthy.push(slot);
    }
  }

  // Keep cooling fallback ordered by model strength first, then soonest expiry
  cooling.sort((a, b) => {
    const modelDiff = models.indexOf(a.model) - models.indexOf(b.model);
    if (modelDiff !== 0) return modelDiff;
    return a.cooldownUntilMs - b.cooldownUntilMs;
  });

  return [...healthy, ...cooling];
}

function getOrCreateClient(apiKey: string, apiVersion?: string): GoogleGenAI {
  const cacheKey = `${keyFingerprint(apiKey)}:${apiVersion || 'default'}`;
  const existing = clientCache.get(cacheKey);
  if (existing) return existing;

  const client = new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  clientCache.set(cacheKey, client);
  return client;
}

export type GeminiPoolFailureReason =
  | 'timeout'
  | 'quota'
  | 'daily_quota'
  | 'auth'
  | 'model_unavailable'
  | 'server_error'
  | 'aborted'
  | 'client_error';

export type GeminiPoolEvent =
  | {
      type: 'attempt_start';
      attempt: number;
      totalSlots: number;
      model: string;
      modelLabel: string;
      keyIndex: number;
      coolingDown: boolean;
      timeoutMs?: number;
    }
  | {
      type: 'attempt_success';
      attempt: number;
      model: string;
      modelLabel: string;
      keyIndex: number;
      durationMs: number;
    }
  | {
      type: 'attempt_retry';
      attempt: number;
      model: string;
      modelLabel: string;
      keyIndex: number;
      durationMs: number;
      reason: GeminiPoolFailureReason;
      statusCode: number | null;
      message: string;
    }
  | {
      type: 'attempt_error';
      attempt: number;
      model: string;
      modelLabel: string;
      keyIndex: number;
      durationMs: number;
      reason: GeminiPoolFailureReason;
      statusCode: number | null;
      message: string;
    };

async function runWithTimeout<T>(
  promiseFactory: (attemptSignal: AbortSignal) => Promise<T>,
  timeoutMs?: number,
  parentSignal?: AbortSignal
): Promise<T> {
  const attemptController = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let onParentAbort: (() => void) | null = null;

  try {
    return await new Promise<T>((resolve, reject) => {
      let settled = false;
      const settleResolve = (val: T) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      const settleReject = (err: unknown) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      if (parentSignal) {
        if (parentSignal.aborted) {
          const abortErr: GeminiPoolError = new Error('Request canceled.');
          abortErr.name = 'AbortError';
          attemptController.abort();
          settleReject(abortErr);
          return;
        }
        onParentAbort = () => {
          const abortErr: GeminiPoolError = new Error('Request canceled.');
          abortErr.name = 'AbortError';
          attemptController.abort();
          settleReject(abortErr);
        };
        parentSignal.addEventListener('abort', onParentAbort, { once: true });
      }

      if (timeoutMs && Number.isFinite(timeoutMs) && timeoutMs > 0) {
        timer = setTimeout(() => {
          const err: GeminiPoolError = new Error(
            `Gemini request timed out after ${Math.round(timeoutMs / 1000)}s.`
          );
          err.name = 'TimeoutError';
          err.status = 504;
          err.timedOut = true;
          attemptController.abort(err);
          settleReject(err);
        }, timeoutMs);
      }

      Promise.resolve()
        .then(() => promiseFactory(attemptController.signal))
        .then(settleResolve, settleReject);
    });
  } finally {
    if (timer) clearTimeout(timer);
    if (parentSignal && onParentAbort) {
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  }
}

export async function runWithGeminiKeyPool<T>(options: {
  models: ReadonlyArray<string>;
  apiVersion?: string;
  env?: Record<string, string | undefined>;
  nowMs?: () => number;
  timeoutMs?: number;
  deadlineMs?: number;
  signal?: AbortSignal;
  maxAttempts?: number;
  onEvent?: (event: GeminiPoolEvent) => void;
  clientFactory?: (apiKey: string, apiVersion?: string) => GoogleGenAI;
  execute: (ctx: {
    ai: GoogleGenAI;
    model: string;
    modelLabel: string;
    keyIndex: number;
    signal: AbortSignal;
    attemptTimeoutMs?: number;
  }) => Promise<T>;
}): Promise<{ result: T; model: string; modelLabel: string; keyIndex: number }> {
  const keys = parseGeminiApiKeys(options.env);
  if (keys.length === 0) {
    const err: GeminiPoolError = new Error('No Gemini API keys configured.');
    err.status = 503;
    err.noKeysConfigured = true;
    throw err;
  }

  const nowFn = options.nowMs ?? Date.now;
  const factory = options.clientFactory ?? getOrCreateClient;
  const candidates = buildCandidateSlots(keys, options.models, nowFn());

  let lastError: unknown = null;
  let sawQuota = false;
  let sawTimeout = false;
  let attempts = 0;
  // Cap attempts to avoid very long hangs if someone configures many dead slots
  const attemptCap =
    typeof options.maxAttempts === 'number' && options.maxAttempts > 0
      ? Math.floor(options.maxAttempts)
      : 10;
  const maxAttempts = Math.min(candidates.length, attemptCap);

  const safeMsg = (err: unknown): string =>
    getErrorMessage(err)
      .replace(/AIza[0-9A-Za-z_\-]{20,}/g, '[REDACTED_KEY]')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);

  for (const slot of candidates) {
    if (attempts >= maxAttempts) break;
    if (options.signal?.aborted) {
      const abortErr: GeminiPoolError = new Error('Request canceled.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

    let attemptTimeoutMs = options.timeoutMs;
    if (typeof options.deadlineMs === 'number' && Number.isFinite(options.deadlineMs)) {
      const remainingMs = options.deadlineMs - nowFn();
      if (remainingMs < 2000) {
        sawTimeout = true;
        if (!lastError) {
          const timeoutErr: GeminiPoolError = new Error('Agent time budget reached before starting next attempt.');
          timeoutErr.name = 'TimeoutError';
          timeoutErr.status = 504;
          timeoutErr.timedOut = true;
          lastError = timeoutErr;
        }
        break;
      }
      attemptTimeoutMs =
        typeof options.timeoutMs === 'number' && options.timeoutMs > 0
          ? Math.min(options.timeoutMs, remainingMs)
          : remainingMs;
    }

    attempts += 1;

    const ai = factory(slot.apiKey, options.apiVersion);
    const modelLabel = getGeminiModelLabel(slot.model);
    const attemptStartMs = nowFn();

    options.onEvent?.({
      type: 'attempt_start',
      attempt: attempts,
      totalSlots: maxAttempts,
      model: slot.model,
      modelLabel,
      keyIndex: slot.keyIndex,
      coolingDown: slot.coolingDown,
      ...(attemptTimeoutMs ? { timeoutMs: attemptTimeoutMs } : {}),
    });

    try {
      const result = await runWithTimeout(
        (attemptSignal) =>
          options.execute({
            ai,
            model: slot.model,
            modelLabel,
            keyIndex: slot.keyIndex,
            signal: attemptSignal,
            attemptTimeoutMs,
          }),
        attemptTimeoutMs,
        options.signal
      );
      options.onEvent?.({
        type: 'attempt_success',
        attempt: attempts,
        model: slot.model,
        modelLabel,
        keyIndex: slot.keyIndex,
        durationMs: Math.max(0, nowFn() - attemptStartMs),
      });
      return {
        result,
        model: slot.model,
        modelLabel,
        keyIndex: slot.keyIndex,
      };
    } catch (err) {
      lastError = err;
      const typedErr = err as GeminiPoolError;
      const durationMs = Math.max(0, nowFn() - attemptStartMs);
      const statusCode = getUpstreamStatus(err);

      if (options.signal?.aborted || typedErr.name === 'AbortError') {
        options.onEvent?.({
          type: 'attempt_error',
          attempt: attempts,
          model: slot.model,
          modelLabel,
          keyIndex: slot.keyIndex,
          durationMs,
          reason: 'aborted',
          statusCode,
          message: 'Stopped by user.',
        });
        throw err;
      }

      if (isPoolTimeoutError(err)) {
        sawTimeout = true;
        markSlotCooldown(slot.apiKey, slot.model, 15 * 1000, nowFn());
        options.onEvent?.({
          type: 'attempt_retry',
          attempt: attempts,
          model: slot.model,
          modelLabel,
          keyIndex: slot.keyIndex,
          durationMs,
          reason: 'timeout',
          statusCode: statusCode ?? 504,
          message: safeMsg(err) || 'Timed out waiting for model reply.',
        });
        continue;
      }

      if (isQuotaError(err)) {
        sawQuota = true;
        const daily = isDailyQuotaError(err);
        markSlotCooldown(
          slot.apiKey,
          slot.model,
          daily ? DAILY_QUOTA_COOLDOWN_MS : MINUTE_QUOTA_COOLDOWN_MS,
          nowFn()
        );
        options.onEvent?.({
          type: 'attempt_retry',
          attempt: attempts,
          model: slot.model,
          modelLabel,
          keyIndex: slot.keyIndex,
          durationMs,
          reason: daily ? 'daily_quota' : 'quota',
          statusCode: statusCode ?? 429,
          message: safeMsg(err) || 'Rate limit reached.',
        });
        continue;
      }

      if (isKeyAuthError(err)) {
        markKeyInvalidCooldown(slot.apiKey, INVALID_KEY_COOLDOWN_MS, nowFn());
        options.onEvent?.({
          type: 'attempt_retry',
          attempt: attempts,
          model: slot.model,
          modelLabel,
          keyIndex: slot.keyIndex,
          durationMs,
          reason: 'auth',
          statusCode: statusCode ?? 401,
          message: safeMsg(err) || 'API key rejected.',
        });
        continue;
      }

      if (isModelUnavailableError(err)) {
        markSlotCooldown(slot.apiKey, slot.model, DAILY_QUOTA_COOLDOWN_MS, nowFn());
        options.onEvent?.({
          type: 'attempt_retry',
          attempt: attempts,
          model: slot.model,
          modelLabel,
          keyIndex: slot.keyIndex,
          durationMs,
          reason: 'model_unavailable',
          statusCode: statusCode ?? 404,
          message: safeMsg(err) || 'Model unavailable on this key.',
        });
        continue;
      }

      if (isRetryableServerError(err)) {
        markSlotCooldown(slot.apiKey, slot.model, 15 * 1000, nowFn());
        options.onEvent?.({
          type: 'attempt_retry',
          attempt: attempts,
          model: slot.model,
          modelLabel,
          keyIndex: slot.keyIndex,
          durationMs,
          reason: 'server_error',
          statusCode: statusCode ?? 503,
          message: safeMsg(err) || 'Temporary upstream server error.',
        });
        continue;
      }

      // Non-retryable client/prompt error (e.g., malformed request payload): fail fast
      options.onEvent?.({
        type: 'attempt_error',
        attempt: attempts,
        model: slot.model,
        modelLabel,
        keyIndex: slot.keyIndex,
        durationMs,
        reason: 'client_error',
        statusCode,
        message: safeMsg(err) || 'Request rejected by Gemini.',
      });
      throw err;
    }
  }

  const finalErr: GeminiPoolError =
    lastError instanceof Error ? lastError : new Error('All Gemini API slots failed.');
  if (sawQuota) {
    finalErr.allQuotaExhausted = true;
  }
  if (sawTimeout) {
    finalErr.timedOut = true;
  }
  if (sawQuota && sawTimeout) {
    finalErr.status = isPoolTimeoutError(lastError) ? 504 : 429;
  } else if (sawQuota) {
    finalErr.status = 429;
  } else if (sawTimeout) {
    finalErr.status = 504;
  }
  throw finalErr;
}
