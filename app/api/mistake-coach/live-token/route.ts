import { NextRequest, NextResponse } from 'next/server';
import { Modality } from '@google/genai';
import {
  createCoachNdjsonResponse,
  formatElapsedMs,
  formatPoolFailureReason,
} from '@/lib/coach-agent-stream';
import { checkRateLimit, extractBearerToken, getClientIp } from '@/lib/codex-server';
import { verifyFirebaseIdToken } from '@/lib/firebase-auth-server';
import { formatSafeUpstreamError } from '@/lib/gemini-interactions-utils';
import {
  getUpstreamStatus,
  isKeyAuthError,
  isQuotaError,
  parseGeminiApiKeys,
  runWithGeminiKeyPool,
  type GeminiPoolError,
} from '@/lib/gemini-key-pool';

export const runtime = 'nodejs';
export const maxDuration = 30;

const LIVE_TRANSCRIBE_MODELS = ['gemini-3.5-transcribe-live'] as const;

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

function mapLiveTokenError(err: unknown): { status: number; message: string } {
  const poolErr = err as GeminiPoolError;
  const status = getUpstreamStatus(err);
  if (poolErr.noKeysConfigured) {
    return {
      status: 503,
      message: 'Live voice requires GEMINI_API_KEY configured on the server.',
    };
  }
  if (poolErr.allQuotaExhausted || isQuotaError(err) || status === 429) {
    return {
      status: 429,
      message: 'Live voice quota limit reached right now.',
    };
  }
  if (isKeyAuthError(err) || status === 401 || status === 403) {
    return {
      status: 502,
      message: 'Could not authenticate live voice session.',
    };
  }
  return {
    status: 502,
    message: 'Live transcription unavailable right now.',
  };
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

  const rate = checkRateLimit(`mistake-coach-live-token:${callerKey}`, 20, 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many live voice sessions started. Wait a moment and retry.' },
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
      { error: 'Live voice requires GEMINI_API_KEY configured on the server.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: { languageHint?: unknown; stream?: unknown } = {};
  try {
    const raw = await req.text();
    if (raw.trim()) body = JSON.parse(raw) as { languageHint?: unknown; stream?: unknown };
  } catch {
    body = {};
  }

  const wantsStream = body.stream === true;
  const languageHint =
    body.languageHint === 'ar' || body.languageHint === 'en' || body.languageHint === 'both'
      ? body.languageHint
      : 'both';

  // Auto-detect supports English + Arabic code-switching natively when languageCodes is empty.
  const languageCodes: string[] =
    languageHint === 'en' ? ['en-US'] : languageHint === 'ar' ? ['ar-EG'] : [];

  const now = Date.now();
  const expireTime = new Date(now + 10 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(now + 2 * 60 * 1000).toISOString();

  if (!wantsStream) {
    try {
      const deadlineMs = Date.now() + 22_000;
      const pooled = await runWithGeminiKeyPool({
        models: LIVE_TRANSCRIBE_MODELS,
        apiVersion: 'v1alpha',
        timeoutMs: 12_000,
        deadlineMs,
        signal: req.signal,
        maxAttempts: 3,
        execute: async ({ ai, model }) =>
          ai.authTokens.create({
            config: {
              uses: 1,
              expireTime,
              newSessionExpireTime,
              liveConnectConstraints: {
                model,
                config: {
                  responseModalities: [Modality.TEXT],
                  inputAudioTranscription: {
                    languageCodes,
                  },
                },
              },
            },
          }),
      });

      const tokenName = pooled.result.name;
      if (!tokenName) {
        return NextResponse.json(
          { error: 'Could not start live transcription right now.' },
          { status: 502, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      return NextResponse.json(
        {
          token: tokenName,
          model: LIVE_TRANSCRIBE_MODELS[0],
          apiVersion: 'v1alpha',
          languageCodes,
          expireTime,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    } catch (err) {
      console.error('[mistake-coach-live-token] failed:', formatSafeUpstreamError(err));
      const mapped = mapLiveTokenError(err);
      return NextResponse.json(
        { error: mapped.message },
        { status: mapped.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  return createCoachNdjsonResponse<{
    token: string;
    model: string;
    apiVersion: string;
    languageCodes: string[];
    expireTime: string;
  }>(req.signal, async (ctx) => {
    const attemptStartTimes = new Map<string, number>();
    const prepStart = Date.now();
    ctx.emitStep({
      id: 'prepare_live_token',
      kind: 'prepare',
      label: 'Requesting live voice session token',
      detail: `Language: ${languageHint === 'both' ? 'Auto (Arabic + English)' : languageHint.toUpperCase()}`,
      status: 'done',
      startedAtMs: prepStart,
      durationMs: 1,
    });

    try {
      const deadlineMs = Date.now() + 22_000;
      const pooled = await runWithGeminiKeyPool({
        models: LIVE_TRANSCRIBE_MODELS,
        apiVersion: 'v1alpha',
        timeoutMs: 12_000,
        deadlineMs,
        signal: ctx.signal,
        maxAttempts: 3,
        onEvent: (event) => {
          const stepId = `live_token_att${event.attempt}`;
          const keySlot = event.keyIndex + 1;
          if (event.type === 'attempt_start') {
            const t = Date.now();
            attemptStartTimes.set(stepId, t);
            ctx.emitStep({
              id: stepId,
              kind: 'model',
              label: `Connecting ${event.modelLabel} · Key #${keySlot}`,
              detail: [
                `Attempt ${event.attempt}/${event.totalSlots}`,
                event.coolingDown ? 'cooling-down slot' : undefined,
                event.timeoutMs ? `timeout ${formatElapsedMs(event.timeoutMs)}` : undefined,
              ]
                .filter(Boolean)
                .join(' · '),
              status: 'running',
              startedAtMs: t,
              modelLabel: event.modelLabel,
              keySlot,
            });
          } else if (event.type === 'attempt_success') {
            ctx.emitStep({
              id: stepId,
              kind: 'model',
              label: `Live voice token ready in ${formatElapsedMs(event.durationMs)}`,
              detail: `${event.modelLabel} · Key #${keySlot}`,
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
        execute: async ({ ai, model }) =>
          ai.authTokens.create({
            config: {
              uses: 1,
              expireTime,
              newSessionExpireTime,
              liveConnectConstraints: {
                model,
                config: {
                  responseModalities: [Modality.TEXT],
                  inputAudioTranscription: {
                    languageCodes,
                  },
                },
              },
            },
          }),
      });

      const tokenName = pooled.result.name;
      if (!tokenName) {
        const msg = 'Could not start live transcription right now.';
        ctx.emitStep({
          id: 'live_token_empty',
          kind: 'error',
          label: 'Live token missing from server response (HTTP 502)',
          detail: msg,
          status: 'failed',
          startedAtMs: Date.now(),
          errorCode: 502,
        });
        ctx.fail(502, msg);
        return;
      }

      ctx.succeed({
        token: tokenName,
        model: LIVE_TRANSCRIBE_MODELS[0],
        apiVersion: 'v1alpha',
        languageCodes,
        expireTime,
      });
    } catch (err) {
      console.error('[mistake-coach-live-token] failed:', formatSafeUpstreamError(err));
      const mapped = mapLiveTokenError(err);
      ctx.emitStep({
        id: 'live_token_failed',
        kind: 'error',
        label: `Live voice setup failed (HTTP ${mapped.status})`,
        detail: mapped.message,
        status: 'failed',
        startedAtMs: Date.now(),
        errorCode: mapped.status,
      });
      ctx.fail(mapped.status, mapped.message);
    }
  });
}
