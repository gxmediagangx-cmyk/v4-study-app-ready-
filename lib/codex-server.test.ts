import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  checkRateLimit,
  CodexStorageUnavailableError,
  createCodexPairingKeys,
  getCodexStorageStatus,
  readCodexSnapshotForReadToken,
  revokeCodexPairingBySyncSecret,
  sanitizeIncomingRecords,
  saveCodexSnapshotForSyncSecret,
} from './codex-server.ts';

describe('codex-server security & sanitization', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ruvo-codex-test-'));
  const storePath = path.join(tmpDir, 'codex-store.json');
  const prevStoreEnv = process.env.RUVO_CODEX_STORE_PATH;
  const prevReadTokenEnv = process.env.RUVO_CODEX_READONLY_TOKEN;
  const prevUpstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevUpstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const prevKvUrl = process.env.KV_REST_API_URL;
  const prevKvToken = process.env.KV_REST_API_TOKEN;
  const prevVercel = process.env.VERCEL;

  before(() => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.VERCEL;
    process.env.RUVO_CODEX_STORE_PATH = storePath;
  });

  after(() => {
    if (prevStoreEnv === undefined) delete process.env.RUVO_CODEX_STORE_PATH;
    else process.env.RUVO_CODEX_STORE_PATH = prevStoreEnv;
    if (prevReadTokenEnv === undefined) delete process.env.RUVO_CODEX_READONLY_TOKEN;
    else process.env.RUVO_CODEX_READONLY_TOKEN = prevReadTokenEnv;
    if (prevUpstashUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = prevUpstashUrl;
    if (prevUpstashToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = prevUpstashToken;
    if (prevKvUrl === undefined) delete process.env.KV_REST_API_URL;
    else process.env.KV_REST_API_URL = prevKvUrl;
    if (prevKvToken === undefined) delete process.env.KV_REST_API_TOKEN;
    else process.env.KV_REST_API_TOKEN = prevKvToken;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('isolates owner-bound pairings from cross-user overwrite and revocation', async () => {
    const userAKeys = await createCodexPairingKeys(null, 'uid_user_a');
    assert.equal(userAKeys.boundToUid, 'uid_user_a');

    // User B or unauthenticated caller cannot overwrite User A's snapshot
    const forbidden = await saveCodexSnapshotForSyncSecret(
      userAKeys.syncSecret,
      { dailyState: { dayLabel: 'Hijack', dateKey: '2026-03-10' } },
      'uid_user_b'
    );
    assert.deepEqual(forbidden, { ok: false, reason: 'forbidden_owner' });

    const forbiddenAnon = await saveCodexSnapshotForSyncSecret(
      userAKeys.syncSecret,
      { dailyState: { dayLabel: 'Hijack', dateKey: '2026-03-10' } },
      null
    );
    assert.deepEqual(forbiddenAnon, { ok: false, reason: 'forbidden_owner' });

    // Owner A succeeds
    const okSave = await saveCodexSnapshotForSyncSecret(
      userAKeys.syncSecret,
      {
        dailyState: {
          dayLabel: 'Mar 10, 2026',
          dateKey: '2026-03-10',
          dayNote: 'Owner A private note',
        },
      },
      'uid_user_a'
    );
    assert.equal(okSave.ok, true);

    // User B cannot revoke User A's pairing
    assert.equal(await revokeCodexPairingBySyncSecret(userAKeys.syncSecret, 'uid_user_b'), false);

    // Read token still reads Owner A's snapshot
    const readRes = await readCodexSnapshotForReadToken(userAKeys.readToken, 'overview');
    assert.equal(readRes.ok, true);
    if (readRes.ok) {
      assert.equal(readRes.synced, true);
      const overview = readRes.data.overview as { dayNote?: string };
      assert.equal(overview.dayNote, 'Owner A private note');
    }

    // Owner A can revoke cleanly
    assert.equal(await revokeCodexPairingBySyncSecret(userAKeys.syncSecret, 'uid_user_a'), true);
  });

  it('never leaks paired user snapshots via RUVO_CODEX_READONLY_TOKEN', async () => {
    const userKeys = await createCodexPairingKeys(null, 'uid_private_user');
    await saveCodexSnapshotForSyncSecret(
      userKeys.syncSecret,
      {
        dailyState: {
          dayLabel: 'Mar 11, 2026',
          dateKey: '2026-03-11',
          dayNote: 'Secret study log',
        },
      },
      'uid_private_user'
    );

    process.env.RUVO_CODEX_READONLY_TOKEN = 'env_static_test_token_12345';
    const envRead = await readCodexSnapshotForReadToken('env_static_test_token_12345', 'overview');
    assert.equal(envRead.ok, true);
    if (envRead.ok) {
      assert.equal(envRead.synced, false);
      const overview = envRead.data.overview as { dayNote?: string };
      assert.equal(overview.dayNote, '');
    }
  });

  it('rejects pairing/reads loudly when serverless deployment lacks Upstash Redis', async () => {
    delete process.env.RUVO_CODEX_STORE_PATH;
    delete process.env.RUVO_CODEX_READONLY_TOKEN;
    process.env.VERCEL = '1';
    try {
      const status = getCodexStorageStatus();
      assert.equal(status.backend, 'ephemeral-serverless');
      assert.equal(status.persistent, false);

      await assert.rejects(
        () => createCodexPairingKeys(null, 'uid_vercel'),
        (err: unknown) => err instanceof CodexStorageUnavailableError
      );

      const readRes = await readCodexSnapshotForReadToken('ruvo_ro_missing', 'overview');
      assert.equal(readRes.ok, false);
      if (!readRes.ok) {
        assert.equal(readRes.reason, 'storage_unavailable');
      }
    } finally {
      delete process.env.VERCEL;
      process.env.RUVO_CODEX_STORE_PATH = storePath;
    }
  });

  it('persists pairings and snapshots across Upstash Redis REST /pipeline', async () => {
    const kv = new Map<string, string>();
    const server = http.createServer((req, res) => {
      if (req.url !== '/pipeline' || req.method !== 'POST') {
        res.statusCode = 404;
        res.end();
        return;
      }
      if (req.headers.authorization !== 'Bearer test_upstash_secret') {
        res.statusCode = 401;
        res.end(JSON.stringify({ error: 'Unauthorized' }));
        return;
      }
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const commands = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown[][];
        const results = commands.map((cmd) => {
          const op = String(cmd[0] ?? '').toUpperCase();
          if (op === 'GET') {
            return { result: kv.get(String(cmd[1])) ?? null };
          }
          if (op === 'SET') {
            kv.set(String(cmd[1]), String(cmd[2]));
            return { result: 'OK' };
          }
          if (op === 'EXPIRE') {
            return { result: kv.has(String(cmd[1])) ? 1 : 0 };
          }
          if (op === 'DEL') {
            let deleted = 0;
            for (const k of cmd.slice(1)) {
              if (kv.delete(String(k))) deleted += 1;
            }
            return { result: deleted };
          }
          return { error: `Unsupported command ${op}` };
        });
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(results));
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;

    delete process.env.RUVO_CODEX_STORE_PATH;
    process.env.VERCEL = '1';
    process.env.UPSTASH_REDIS_REST_URL = `http://127.0.0.1:${port}`;
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test_upstash_secret';

    try {
      const status = getCodexStorageStatus();
      assert.equal(status.backend, 'upstash-redis');
      assert.equal(status.persistent, true);

      const keys = await createCodexPairingKeys(null, 'uid_redis_owner');
      const saveRes = await saveCodexSnapshotForSyncSecret(
        keys.syncSecret,
        {
          dailyState: {
            dayLabel: 'Mar 12, 2026',
            dateKey: '2026-03-12',
            dayNote: 'Persisted in Upstash Redis',
          },
        },
        'uid_redis_owner'
      );
      assert.equal(saveRes.ok, true);

      const readRes = await readCodexSnapshotForReadToken(keys.readToken, 'overview');
      assert.equal(readRes.ok, true);
      if (readRes.ok) {
        assert.equal(readRes.synced, true);
        const overview = readRes.data.overview as { dayNote?: string };
        assert.equal(overview.dayNote, 'Persisted in Upstash Redis');
      }

      const forbiddenSave = await saveCodexSnapshotForSyncSecret(
        keys.syncSecret,
        { dailyState: { dayLabel: 'Hijack', dateKey: '2026-03-12' } },
        'uid_other'
      );
      assert.deepEqual(forbiddenSave, { ok: false, reason: 'forbidden_owner' });

      assert.equal(await revokeCodexPairingBySyncSecret(keys.syncSecret, 'uid_redis_owner'), true);
      assert.equal(kv.size, 0);

      const afterRevoke = await readCodexSnapshotForReadToken(keys.readToken, 'overview');
      assert.equal(afterRevoke.ok, false);
    } finally {
      delete process.env.VERCEL;
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
      process.env.RUVO_CODEX_STORE_PATH = storePath;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('keeps the newest 365 records chronologically and preserves friendsTalkedCount', () => {
    const rawRecords = Array.from({ length: 370 }, (_, idx) => {
      const dayNum = idx + 1;
      const year = 2025 + Math.floor(dayNum / 366);
      const month = String((idx % 12) + 1).padStart(2, '0');
      const day = String((idx % 28) + 1).padStart(2, '0');
      return {
        id: `rec_${idx}`,
        dayLabel: `Day ${idx}`,
        dateKey: `${year}-${month}-${day}`,
        archivedAtMs: 1_700_000_000_000 + idx * 1000,
        friendsTalkedDone: false,
        friendsTalkedCount: 3,
      };
    });
    // Make record 369 explicitly the newest dateKey
    rawRecords[369].dateKey = '2027-01-01';
    rawRecords[0].dateKey = '2024-01-01';

    const sanitized = sanitizeIncomingRecords(rawRecords, '2026-03-10');
    assert.equal(sanitized.length, 365);
    assert.equal(sanitized[sanitized.length - 1].id, 'rec_369');
    assert.equal(sanitized[0].friendsTalkedCount, 3);
    assert.equal(sanitized.some((r) => r.id === 'rec_0'), false);
  });

  it('enforces sliding-window rate limits cleanly', () => {
    const key = `test_bucket_${Date.now()}`;
    assert.equal(checkRateLimit(key, 2, 10_000, 1000).allowed, true);
    assert.equal(checkRateLimit(key, 2, 10_000, 2000).allowed, true);
    const blocked = checkRateLimit(key, 2, 10_000, 3000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);
    assert.equal(checkRateLimit(key, 2, 10_000, 12_000).allowed, true);
  });

  it('renders MCP bridge script with --test self-check and HTML login-gate detection', async () => {
    const { renderCodexMcpScript } = await import('./codex-server.ts');
    const script = renderCodexMcpScript('https://example.com');
    assert.ok(script.includes('--test'));
    assert.ok(script.includes('accounts.google.com'));
    assert.ok(script.includes('503'));
    assert.ok(script.includes('ruvo_get_mistakes'));
  });
});
