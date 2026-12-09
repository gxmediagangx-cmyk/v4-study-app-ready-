import { NextRequest, NextResponse } from 'next/server';
import {
  checkRateLimit,
  CodexStorageUnavailableError,
  createCodexPairingKeys,
  extractBearerToken,
  getClientIp,
  getCodexStorageStatus,
  revokeCodexPairingBySyncSecret,
} from '@/lib/codex-server';
import { verifyFirebaseIdToken } from '@/lib/firebase-auth-server';

export const runtime = 'nodejs';

async function resolveVerifiedCallerUid(
  req: NextRequest
): Promise<{ uid: string | null; invalidAuth: boolean }> {
  const fbToken = extractBearerToken(req.headers.get('x-firebase-auth'), 8192);
  if (!fbToken) {
    return { uid: null, invalidAuth: false };
  }
  const verified = await verifyFirebaseIdToken(fbToken);
  if (!verified) {
    return { uid: null, invalidAuth: true };
  }
  return { uid: verified.uid, invalidAuth: false };
}

export async function GET() {
  const storage = getCodexStorageStatus();
  return NextResponse.json(
    {
      persistent: storage.persistent,
      backend: storage.backend,
      providerLabel: storage.providerLabel,
      ...(storage.reason ? { reason: storage.reason } : {}),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rate = checkRateLimit(`pair:${ip}`, 15, 10 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many pairing requests. Please wait a moment and try again.' },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': String(rate.retryAfterSec),
        },
      }
    );
  }

  const authCheck = await resolveVerifiedCallerUid(req);
  if (authCheck.invalidAuth) {
    return NextResponse.json(
      { error: 'Invalid or expired Firebase authentication token.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const storage = getCodexStorageStatus();
  if (!storage.persistent) {
    return NextResponse.json(
      {
        error:
          storage.reason ||
          'Persistent Redis storage is not configured on this serverless deployment.',
        code: 'CODEX_STORAGE_UNAVAILABLE',
        storage,
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    let previousSyncSecret: string | null = null;
    try {
      const body = (await req.json()) as { previousSyncSecret?: unknown };
      if (body && typeof body.previousSyncSecret === 'string') {
        previousSyncSecret = body.previousSyncSecret.trim().slice(0, 256) || null;
      }
    } catch {
      // Optional JSON body
    }

    const keys = await createCodexPairingKeys(previousSyncSecret, authCheck.uid);
    return NextResponse.json(
      {
        keyId: keys.keyId,
        readToken: keys.readToken,
        syncSecret: keys.syncSecret,
        createdAtIso: keys.createdAtIso,
        readOnly: true,
        ownerBound: Boolean(keys.boundToUid),
        storage,
      },
      {
        status: 201,
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err) {
    if (err instanceof CodexStorageUnavailableError) {
      return NextResponse.json(
        {
          error: err.message,
          code: 'CODEX_STORAGE_UNAVAILABLE',
          storage: err.status,
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { error: 'Unable to initialize Codex pairing.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rate = checkRateLimit(`pair_del:${ip}`, 20, 10 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many revoke requests.' },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': String(rate.retryAfterSec),
        },
      }
    );
  }

  const syncSecret = extractBearerToken(req.headers.get('authorization'));
  if (!syncSecret) {
    return NextResponse.json(
      { error: 'Missing sync authorization token.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const authCheck = await resolveVerifiedCallerUid(req);
  if (authCheck.invalidAuth) {
    return NextResponse.json(
      { error: 'Invalid or expired Firebase authentication token.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const revoked = await revokeCodexPairingBySyncSecret(syncSecret, authCheck.uid);
    if (!revoked) {
      return NextResponse.json(
        { error: 'Pairing not found or already revoked.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { revoked: true },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    if (err instanceof CodexStorageUnavailableError) {
      return NextResponse.json(
        {
          error: err.message,
          code: 'CODEX_STORAGE_UNAVAILABLE',
          storage: err.status,
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { error: 'Unable to revoke Codex pairing.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
