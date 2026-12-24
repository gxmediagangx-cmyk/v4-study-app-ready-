import { NextRequest, NextResponse } from 'next/server';
import { Modality } from '@google/genai';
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

  let body: { languageHint?: unknown } = {};
  try {
    const raw = await req.text();
    if (raw.trim()) body = JSON.parse(raw) as { languageHint?: unknown };
  } catch {
    body = {};
  }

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
    const poolErr = err as GeminiPoolError;
    const status = getUpstreamStatus(err);
    console.error('[mistake-coach-live-token] failed:', formatSafeUpstreamError(err));
    if (poolErr.noKeysConfigured) {
      return NextResponse.json(
        { error: 'Live voice requires GEMINI_API_KEY configured on the server.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (poolErr.allQuotaExhausted || isQuotaError(err) || status === 429) {
      return NextResponse.json(
        { error: 'Live voice quota limit reached right now.' },
        { status: 429, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (isKeyAuthError(err) || status === 401 || status === 403) {
      return NextResponse.json(
        { error: 'Could not authenticate live voice session.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { error: 'Live transcription unavailable right now.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
