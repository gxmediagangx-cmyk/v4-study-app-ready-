import { NextRequest, NextResponse } from 'next/server';
import {
  checkRateLimit,
  extractBearerToken,
  getClientIp,
  getCodexStorageStatus,
  MAX_CODEX_SNAPSHOT_BYTES,
  saveCodexSnapshotForSyncSecret,
} from '@/lib/codex-server';
import { verifyFirebaseIdToken } from '@/lib/firebase-auth-server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rate = checkRateLimit(`snap:${ip}`, 60, 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many snapshot updates. Please slow down.' },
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
  if (!syncSecret || !syncSecret.startsWith('ruvo_sync_')) {
    return NextResponse.json(
      { error: 'Unauthorized: Codex read tokens cannot modify or overwrite Ruvo snapshots.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let callerUid: string | null = null;
  const fbToken = extractBearerToken(req.headers.get('x-firebase-auth'), 8192);
  if (fbToken) {
    const verified = await verifyFirebaseIdToken(fbToken);
    if (!verified) {
      return NextResponse.json(
        { error: 'Invalid or expired Firebase authentication token.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    callerUid = verified.uid;
  }

  let rawText = '';
  try {
    rawText = await req.text();
  } catch {
    return NextResponse.json(
      { error: 'Unable to read snapshot payload.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_CODEX_SNAPSHOT_BYTES) {
    return NextResponse.json(
      { error: 'Snapshot payload exceeds the 2 MB limit.' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON snapshot payload.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const saved = await saveCodexSnapshotForSyncSecret(syncSecret, body, callerUid);
    if (!saved.ok) {
      if (saved.reason === 'storage_unavailable') {
        return NextResponse.json(
          {
            error:
              saved.message ||
              'Persistent Redis storage is not configured on this serverless deployment.',
            code: 'CODEX_STORAGE_UNAVAILABLE',
            storage: getCodexStorageStatus(),
          },
          { status: 503, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      const status = saved.reason === 'forbidden_owner' ? 403 : 401;
      const message =
        saved.reason === 'forbidden_owner'
          ? 'Sign in with the pairing owner account to update this Codex snapshot.'
          : 'Invalid or revoked pairing sync secret.';
      return NextResponse.json(
        { error: message },
        { status, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        keyId: saved.keyId,
        updatedAtIso: saved.updatedAtIso,
        readOnlyMirror: true,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Unable to persist Codex snapshot right now.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
