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
  const numberedNames = [
    'GEMINI_API_KEY',
    'GEMINI_API_KEY_2',
    'GEMINI_API_KEY_3',
    'GEMINI_API_KEY_4',
    'GEMINI_API_KEY_5',
  ];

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

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs?: number): Promise<T> {
  if (!timeoutMs || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err: GeminiPoolError = new Error(`Gemini request timed out after ${Math.round(timeoutMs / 1000)}s.`);
          err.name = 'TimeoutError';
          err.status = 504;
          err.timedOut = true;
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runWithGeminiKeyPool<T>(options: {
  models: ReadonlyArray<string>;
  apiVersion?: string;
  env?: Record<string, string | undefined>;
  nowMs?: () => number;
  timeoutMs?: number;
  maxAttempts?: number;
  clientFactory?: (apiKey: string, apiVersion?: string) => GoogleGenAI;
  execute: (ctx: {
    ai: GoogleGenAI;
    model: string;
    modelLabel: string;
    keyIndex: number;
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

  for (const slot of candidates) {
    if (attempts >= maxAttempts) break;
    attempts += 1;

    const ai = factory(slot.apiKey, options.apiVersion);
    const modelLabel = getGeminiModelLabel(slot.model);

    try {
      const result = await runWithTimeout(
        options.execute({
          ai,
          model: slot.model,
          modelLabel,
          keyIndex: slot.keyIndex,
        }),
        options.timeoutMs
      );
      return {
        result,
        model: slot.model,
        modelLabel,
        keyIndex: slot.keyIndex,
      };
    } catch (err) {
      lastError = err;
      const typedErr = err as GeminiPoolError;
      if (typedErr.timedOut) {
        sawTimeout = true;
        markSlotCooldown(slot.apiKey, slot.model, 15 * 1000, nowFn());
        continue;
      }

      if (isQuotaError(err)) {
        sawQuota = true;
        markSlotCooldown(
          slot.apiKey,
          slot.model,
          isDailyQuotaError(err) ? DAILY_QUOTA_COOLDOWN_MS : MINUTE_QUOTA_COOLDOWN_MS,
          nowFn()
        );
        continue;
      }

      if (isKeyAuthError(err)) {
        markKeyInvalidCooldown(slot.apiKey, INVALID_KEY_COOLDOWN_MS, nowFn());
        continue;
      }

      if (isModelUnavailableError(err)) {
        markSlotCooldown(slot.apiKey, slot.model, DAILY_QUOTA_COOLDOWN_MS, nowFn());
        continue;
      }

      if (isRetryableServerError(err)) {
        markSlotCooldown(slot.apiKey, slot.model, 15 * 1000, nowFn());
        continue;
      }

      // Non-retryable client/prompt error (e.g., malformed request payload): fail fast
      throw err;
    }
  }

  const finalErr: GeminiPoolError =
    lastError instanceof Error ? lastError : new Error('All Gemini API slots failed.');
  if (sawQuota && !sawTimeout) {
    finalErr.allQuotaExhausted = true;
    finalErr.status = 429;
  } else if (sawTimeout && !sawQuota) {
    finalErr.timedOut = true;
    finalErr.status = 504;
  }
  throw finalErr;
}
