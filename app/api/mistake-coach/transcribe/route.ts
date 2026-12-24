import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, extractBearerToken, getClientIp } from '@/lib/codex-server';
import { verifyFirebaseIdToken } from '@/lib/firebase-auth-server';
import {
  extractInteractionText,
  formatSafeUpstreamError,
  isTimeoutError,
} from '@/lib/gemini-interactions-utils';
import {
  GEMINI_TRANSCRIBE_MODELS,
  getUpstreamStatus,
  isKeyAuthError,
  isQuotaError,
  parseGeminiApiKeys,
  runWithGeminiKeyPool,
  type GeminiPoolError,
} from '@/lib/gemini-key-pool';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_REQUEST_BYTES = 14 * 1024 * 1024; // ~10 MB audio binary after base64 encoding
const MAX_AUDIO_BASE64_LEN = 13_500_000;

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/aac',
  'audio/m4a',
  'audio/x-m4a',
  'audio/flac',
]);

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

function normalizeAudioMime(rawMime: unknown): string {
  if (typeof rawMime !== 'string') return 'audio/webm';
  const base = rawMime.split(';')[0]?.trim().toLowerCase() ?? '';
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/x-wav') return 'audio/wav';
  if (base === 'audio/mp3') return 'audio/mpeg';
  if (ALLOWED_AUDIO_MIMES.has(base)) return base;
  return 'audio/webm';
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

  const rate = checkRateLimit(`mistake-coach-transcribe:${callerKey}`, 20, 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many voice clips right now. Wait a moment and try again.' },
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
          'Voice dictation needs GEMINI_API_KEY in your Vercel Environment Variables (or hosting secrets).',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let rawBody = '';
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json(
      { error: 'Could not read your audio clip.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (Buffer.byteLength(rawBody, 'utf8') > MAX_REQUEST_BYTES) {
    return NextResponse.json(
      { error: 'Recording is too long. Please keep each voice clip under 5 minutes.' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: { audioBase64?: unknown; mimeType?: unknown; languageHint?: unknown; farField?: unknown };
  try {
    body = JSON.parse(rawBody) as {
      audioBase64?: unknown;
      mimeType?: unknown;
      languageHint?: unknown;
      farField?: unknown;
    };
  } catch {
    return NextResponse.json(
      { error: 'Invalid audio request.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const rawBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
  const cleanedBase64 = rawBase64.replace(/^data:[^;]+;base64,/, '');
  if (!cleanedBase64 || cleanedBase64.length < 32) {
    return NextResponse.json(
      { error: 'No audio was captured. Please try speaking again.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  if (cleanedBase64.length > MAX_AUDIO_BASE64_LEN) {
    return NextResponse.json(
      { error: 'Audio clip is too large. Please try a shorter recording.' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  if (!/^[A-Za-z0-9+/=\s]+$/.test(cleanedBase64)) {
    return NextResponse.json(
      { error: 'Audio format was not valid.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const mimeType = normalizeAudioMime(body.mimeType);
  const languageHint =
    body.languageHint === 'ar' || body.languageHint === 'en' || body.languageHint === 'both'
      ? body.languageHint
      : 'both';
  const farField = Boolean(body.farField);

  const hintText =
    languageHint === 'ar'
      ? 'The speaker is primarily speaking Arabic (including Egyptian Arabic or Modern Standard Arabic), and may still drop in English words or study terms.'
      : languageHint === 'en'
        ? 'The speaker is primarily speaking English, and may still drop in Arabic words or phrases.'
        : 'The speaker freely switches between English and Arabic (including Egyptian Arabic) — sometimes even mid-sentence.';

  const transcribePrompt = [
    'Transcribe this voice recording verbatim.',
    hintText,
    'CRITICAL RULES:',
    '- Keep every English word in English script and every Arabic word in Arabic script exactly as spoken.',
    '- Do NOT translate Arabic to English or English to Arabic.',
    '- Preserve mid-sentence code-switching naturally (for example: "كنت بذاكر Physics وبعدين I checked my phone").',
    farField
      ? '- This audio may be recorded from FAR AWAY with quiet voice or room echo/background noise. Listen carefully and recover faint speech accurately without inventing words that were not spoken.'
      : '- Listen carefully for natural pauses and punctuation.',
    '- Output ONLY the clean transcript text with zero labels, quotes, timestamps, or commentary.',
    '- If there is genuinely no clear speech (only silence or noise), return an empty string.',
  ].join('\n');

  try {
    const deadlineMs = Date.now() + 50_000;
    const pooled = await runWithGeminiKeyPool({
      models: GEMINI_TRANSCRIBE_MODELS,
      apiVersion: 'v1beta',
      timeoutMs: 30_000,
      deadlineMs,
      signal: req.signal,
      maxAttempts: 4,
      execute: async ({ ai, model, signal, attemptTimeoutMs }) =>
        ai.interactions.create(
          {
            model,
            input: [
              { type: 'audio', data: cleanedBase64, mime_type: mimeType },
              { type: 'text', text: transcribePrompt },
            ],
            store: false,
          },
          {
            signal,
            ...(attemptTimeoutMs ? { timeout_ms: attemptTimeoutMs } : {}),
          }
        ),
    });

    const transcript = extractInteractionText(pooled.result);
    return NextResponse.json(
      { text: transcript },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const poolErr = err as GeminiPoolError;
    const status = getUpstreamStatus(err);
    console.error('[mistake-coach-transcribe] request failed:', formatSafeUpstreamError(err));
    if (poolErr.noKeysConfigured) {
      return NextResponse.json(
        {
          error:
            'Voice dictation needs GEMINI_API_KEY in your Vercel Environment Variables (or hosting secrets).',
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (poolErr.timedOut || isTimeoutError(err) || status === 504) {
      return NextResponse.json(
        { error: 'Voice clip took too long to transcribe. Tap Retry or try a shorter clip.' },
        { status: 504, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (poolErr.allQuotaExhausted || isQuotaError(err) || status === 429) {
      return NextResponse.json(
        { error: 'Voice quota limit reached across your configured keys right now. Please try again shortly.' },
        { status: 429, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (isKeyAuthError(err) || status === 401 || status === 403 || status === 400) {
      return NextResponse.json(
        {
          error:
            'Could not transcribe audio right now. Check your GEMINI_API_KEY variables in Vercel.',
        },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { error: 'Unable to transcribe your voice clip right now. Please try again.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
