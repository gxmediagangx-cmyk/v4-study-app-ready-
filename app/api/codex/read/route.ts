import { NextRequest, NextResponse } from 'next/server';
import {
  checkRateLimit,
  extractBearerToken,
  getClientIp,
  getCodexStorageStatus,
  readCodexSnapshotForReadToken,
  sanitizeCodexScope,
} from '@/lib/codex-server';

export const runtime = 'nodejs';

function methodNotAllowedResponse() {
  return NextResponse.json(
    {
      error: 'Read-only Codex endpoint: write, edit, and delete operations are permanently disabled.',
      readOnly: true,
    },
    {
      status: 405,
      headers: {
        Allow: 'GET',
        'Cache-Control': 'no-store',
        'X-Ruvo-Access': 'read-only',
      },
    }
  );
}

export async function GET(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rate = checkRateLimit(`read:${ip}`, 120, 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many read requests.' },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'X-Ruvo-Access': 'read-only',
          'Retry-After': String(rate.retryAfterSec),
        },
      }
    );
  }

  const token = extractBearerToken(req.headers.get('authorization'));
  if (!token) {
    return NextResponse.json(
      { error: 'Missing Authorization: Bearer <readToken> header.' },
      { status: 401, headers: { 'Cache-Control': 'no-store', 'X-Ruvo-Access': 'read-only' } }
    );
  }

  // Strictly block sync secrets from being used on the Codex reader endpoint
  if (token.startsWith('ruvo_sync_')) {
    return NextResponse.json(
      { error: 'Use your ruvo_ro_ read-only token for Codex read access.' },
      { status: 403, headers: { 'Cache-Control': 'no-store', 'X-Ruvo-Access': 'read-only' } }
    );
  }

  try {
    const scope = sanitizeCodexScope(req.nextUrl.searchParams.get('scope'));
    const result = await readCodexSnapshotForReadToken(token, scope);
    if (!result.ok) {
      if (result.reason === 'storage_unavailable') {
        return NextResponse.json(
          {
            error:
              result.message ||
              'Persistent Redis storage is not configured on this serverless deployment.',
            code: 'CODEX_STORAGE_UNAVAILABLE',
            storage: getCodexStorageStatus(),
          },
          { status: 503, headers: { 'Cache-Control': 'no-store', 'X-Ruvo-Access': 'read-only' } }
        );
      }
      return NextResponse.json(
        { error: 'Invalid or revoked read-only Codex token.' },
        { status: 401, headers: { 'Cache-Control': 'no-store', 'X-Ruvo-Access': 'read-only' } }
      );
    }

    return NextResponse.json(
      {
        ...result.data,
        synced: result.synced,
        access: 'read-only',
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
          'X-Ruvo-Access': 'read-only',
        },
      }
    );
  } catch {
    return NextResponse.json(
      { error: 'Unable to read Codex snapshot right now.' },
      { status: 500, headers: { 'Cache-Control': 'no-store', 'X-Ruvo-Access': 'read-only' } }
    );
  }
}

export async function POST() {
  return methodNotAllowedResponse();
}

export async function PUT() {
  return methodNotAllowedResponse();
}

export async function PATCH() {
  return methodNotAllowedResponse();
}

export async function DELETE() {
  return methodNotAllowedResponse();
}
