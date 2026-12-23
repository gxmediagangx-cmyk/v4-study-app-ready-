import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildRuvoCodexSnapshot,
  computeDaySummary,
  createEmptySocialConnections,
  createInitialDailyState,
  LIMITS,
  sanitizeDailyState,
  sanitizeFriendCount,
  sanitizeMistakesList,
  sanitizeNote,
  sanitizeOtherStuffList,
  sanitizeScheduleEvents,
  sanitizeStudyTasks,
  sanitizeStudyTemplates,
  sliceRuvoCodexSnapshot,
  type BacklogJob,
  type CoachDailyChecklistState,
  type CodexBacklogPreferences,
  type CodexBacklogSubjectPreferences,
  type CodexReadScope,
  type DailyMissionHistoryEntry,
  type DailyRecord,
  type DailyState,
  type MissionRoutineTemplate,
  type MistakeCoachSummary,
  type MistakeEntry,
  type NextStudyFocusState,
  type OtherStuffItem,
  type QuestionMission,
  type QuestionMissionTemplate,
  type RuvoCodexSnapshot,
  type StopwatchLogEntry,
  type StudyTemplate,
  type WeeklyScheduleEvent,
} from './daily-tracker.ts';
import type { StudyViewPreferences } from './study-view-prefs.ts';

const MAX_GUEST_WORKSPACES = 50;
const MAX_AUTH_WORKSPACES = 500;
const CODEX_REDIS_TTL_SEC = 90 * 24 * 60 * 60;
const CODEX_REDIS_PREFIX = 'ruvo:codex:v1';

const VALID_SCOPES: readonly CodexReadScope[] = [
  'all',
  'overview',
  'study',
  'schedule',
  'mistakes',
  'mistake_coach',
  'questions',
  'backlog',
  'stopwatch',
  'other_stuff',
  'history',
  'templates',
  'preferences',
];

export const MAX_CODEX_SNAPSHOT_BYTES = 5 * 1024 * 1024;

export type CodexStorageBackend = 'upstash-redis' | 'local-file' | 'ephemeral-serverless';

export interface CodexStorageStatus {
  backend: CodexStorageBackend;
  persistent: boolean;
  providerLabel: string;
  reason?: string;
}

export class CodexStorageUnavailableError extends Error {
  readonly status: CodexStorageStatus;

  constructor(status: CodexStorageStatus) {
    super(
      status.reason ||
        'Persistent Codex storage is not configured on this serverless deployment.'
    );
    this.name = 'CodexStorageUnavailableError';
    this.status = status;
  }
}

interface StoredWorkspaceEntry {
  keyId: string;
  ownerUid?: string | null;
  readTokenHash: string;
  syncSecretHash: string;
  createdAtIso: string;
  updatedAtIso: string;
  snapshot: RuvoCodexSnapshot | null;
}

interface CodexStoreFile {
  version: 1;
  entries: StoredWorkspaceEntry[];
}

interface RateBucket {
  count: number;
  resetAtMs: number;
}

const rateBuckets = new Map<string, RateBucket>();
let cachedStore: CodexStoreFile | null = null;
let cachedMtimeMs = -1;
let cachedStorePath: string | null = null;

interface UpstashCredentials {
  url: string;
  token: string;
  label: string;
}

function getUpstashCredentials(): UpstashCredentials | null {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (upstashUrl && upstashToken) {
    try {
      const parsed = new URL(upstashUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return {
          url: parsed.origin + parsed.pathname.replace(/\/+$/, ''),
          token: upstashToken,
          label: 'Upstash Redis REST',
        };
      }
    } catch {
      // Invalid URL — ignore and fall through
    }
  }

  const kvUrl = process.env.KV_REST_API_URL?.trim();
  const kvToken = process.env.KV_REST_API_TOKEN?.trim();
  if (kvUrl && kvToken) {
    try {
      const parsed = new URL(kvUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return {
          url: parsed.origin + parsed.pathname.replace(/\/+$/, ''),
          token: kvToken,
          label: 'Upstash Redis REST (Vercel KV)',
        };
      }
    } catch {
      // Invalid URL — ignore and fall through
    }
  }

  return null;
}

function isRunningOnServerless(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.VERCEL_URL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME
  );
}

function canWriteLocalDataDir(): boolean {
  const dataDir = path.join(process.cwd(), '.data');
  try {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    fs.accessSync(dataDir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function getCodexStorageStatus(): CodexStorageStatus {
  const upstash = getUpstashCredentials();
  if (upstash) {
    return {
      backend: 'upstash-redis',
      persistent: true,
      providerLabel: upstash.label,
    };
  }

  const customPath = process.env.RUVO_CODEX_STORE_PATH?.trim();
  if (customPath) {
    return {
      backend: 'local-file',
      persistent: true,
      providerLabel: 'Local Disk Store',
    };
  }

  if (isRunningOnServerless()) {
    return {
      backend: 'ephemeral-serverless',
      persistent: false,
      providerLabel: 'Unconfigured Serverless Storage',
      reason:
        'Connect an Upstash Redis (or Vercel KV) database in Vercel Project -> Storage, then redeploy so Codex tokens and snapshots persist across serverless requests.',
    };
  }

  if (canWriteLocalDataDir()) {
    return {
      backend: 'local-file',
      persistent: true,
      providerLabel: 'Local Disk Store (.data)',
    };
  }

  return {
    backend: 'ephemeral-serverless',
    persistent: false,
    providerLabel: 'Read-Only Filesystem',
    reason:
      'Local storage directory is not writable and Upstash Redis is not configured.',
  };
}

function resolveStoreFilePath(): string {
  const custom = process.env.RUVO_CODEX_STORE_PATH?.trim();
  if (custom) return custom;

  const dataDir = path.join(process.cwd(), '.data');
  try {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    fs.accessSync(dataDir, fs.constants.W_OK);
    return path.join(dataDir, 'ruvo-codex-mirror-v1.json');
  } catch {
    return path.join(os.tmpdir(), 'ruvo-codex-mirror-v1.json');
  }
}

function resetLocalCacheIfPathChanged(storePath: string): void {
  if (cachedStorePath !== storePath) {
    cachedStorePath = storePath;
    cachedStore = null;
    cachedMtimeMs = -1;
  }
}

function redisEntryKey(keyId: string): string {
  return `${CODEX_REDIS_PREFIX}:entry:${keyId}`;
}

function redisReadIndexKey(readTokenHash: string): string {
  return `${CODEX_REDIS_PREFIX}:r:${readTokenHash}`;
}

function redisSyncIndexKey(syncSecretHash: string): string {
  return `${CODEX_REDIS_PREFIX}:s:${syncSecretHash}`;
}

function redisOwnerIndexKey(ownerUid: string): string {
  return `${CODEX_REDIS_PREFIX}:u:${hashTokenSha256(ownerUid)}`;
}

function parseStoredEntryJson(raw: unknown): StoredWorkspaceEntry | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredWorkspaceEntry>;
    if (
      parsed &&
      typeof parsed.keyId === 'string' &&
      typeof parsed.readTokenHash === 'string' &&
      typeof parsed.syncSecretHash === 'string'
    ) {
      return {
        keyId: parsed.keyId,
        ownerUid: typeof parsed.ownerUid === 'string' ? parsed.ownerUid : null,
        readTokenHash: parsed.readTokenHash,
        syncSecretHash: parsed.syncSecretHash,
        createdAtIso: String(parsed.createdAtIso ?? new Date().toISOString()),
        updatedAtIso: String(parsed.updatedAtIso ?? new Date().toISOString()),
        snapshot:
          parsed.snapshot && typeof parsed.snapshot === 'object'
            ? (parsed.snapshot as RuvoCodexSnapshot)
            : null,
      };
    }
  } catch {
    return null;
  }
  return null;
}

async function runUpstashPipeline(
  creds: UpstashCredentials,
  commands: (string | number)[][]
): Promise<unknown[]> {
  if (commands.length === 0) return [];
  const signal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(10000)
      : undefined;

  const res = await fetch(`${creds.url}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${creds.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
    ...(signal ? { signal } : {}),
  });

  if (!res.ok) {
    throw new Error(`Upstash Redis pipeline failed with HTTP ${res.status}.`);
  }

  const payload = (await res.json()) as Array<{ result?: unknown; error?: string }>;
  if (!Array.isArray(payload)) {
    throw new Error('Unexpected Upstash Redis pipeline response format.');
  }

  return payload.map((item) => {
    if (item && typeof item === 'object' && item.error) {
      throw new Error(`Upstash Redis error: ${String(item.error)}`);
    }
    return item?.result ?? null;
  });
}

async function fetchRedisEntryByKeyId(
  creds: UpstashCredentials,
  keyId: string | null
): Promise<StoredWorkspaceEntry | null> {
  if (!keyId) return null;
  const [raw] = await runUpstashPipeline(creds, [['GET', redisEntryKey(keyId)]]);
  return parseStoredEntryJson(raw);
}

export function getClientIp(headers: Headers): string {
  const fwd = headers.get('x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first && first.length <= 64) return first;
  }
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp && realIp.length <= 64) return realIp;
  return 'local';
}

export function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number,
  nowMs: number = Date.now()
): { allowed: boolean; retryAfterSec: number } {
  if (rateBuckets.size > 2000) {
    for (const [key, b] of rateBuckets.entries()) {
      if (b.resetAtMs <= nowMs) {
        rateBuckets.delete(key);
      }
    }
  }

  const existing = rateBuckets.get(bucketKey);
  if (!existing || existing.resetAtMs <= nowMs) {
    rateBuckets.set(bucketKey, { count: 1, resetAtMs: nowMs + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function hashTokenSha256(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function safeHashEqual(aHex: string, bHex: string): boolean {
  if (!aHex || !bHex || aHex.length !== bHex.length) return false;
  const bufA = Buffer.from(aHex, 'utf8');
  const bufB = Buffer.from(bHex, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function extractBearerToken(
  authorizationHeader: string | null,
  maxLength = 256
): string | null {
  if (!authorizationHeader) return null;
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorizationHeader.trim());
  if (!match) return null;
  const token = match[1].trim();
  if (!token || token.length > maxLength) return null;
  return token;
}

export function sanitizeCodexScope(rawScope: string | null): CodexReadScope {
  if (rawScope && (VALID_SCOPES as readonly string[]).includes(rawScope)) {
    return rawScope as CodexReadScope;
  }
  return 'all';
}

export function sanitizeBaseUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'http://localhost:3000';
    }
    return parsed.origin;
  } catch {
    return 'http://localhost:3000';
  }
}

function readStoreFromDisk(): CodexStoreFile {
  const storePath = resolveStoreFilePath();
  resetLocalCacheIfPathChanged(storePath);
  try {
    const stat = fs.statSync(storePath);
    if (cachedStore && stat.mtimeMs === cachedMtimeMs) {
      return cachedStore;
    }
    const raw = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<CodexStoreFile>;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.entries)) {
      cachedStore = {
        version: 1,
        entries: parsed.entries.filter(
          (e): e is StoredWorkspaceEntry =>
            Boolean(
              e &&
                typeof e.keyId === 'string' &&
                typeof e.readTokenHash === 'string' &&
                typeof e.syncSecretHash === 'string'
            )
        ),
      };
      cachedMtimeMs = stat.mtimeMs;
      return cachedStore;
    }
  } catch {
    // Store not created yet or unreadable — initialize fresh in memory
  }
  cachedStore = { version: 1, entries: [] };
  cachedMtimeMs = -1;
  return cachedStore;
}

function compactStoreEntries(entries: StoredWorkspaceEntry[]): StoredWorkspaceEntry[] {
  const authEntries = entries
    .filter((e) => Boolean(e.ownerUid))
    .sort((a, b) => a.updatedAtIso.localeCompare(b.updatedAtIso))
    .slice(-MAX_AUTH_WORKSPACES);

  const guestEntries = entries
    .filter((e) => !e.ownerUid)
    .sort((a, b) => a.updatedAtIso.localeCompare(b.updatedAtIso))
    .slice(-MAX_GUEST_WORKSPACES);

  return [...authEntries, ...guestEntries].sort((a, b) =>
    a.updatedAtIso.localeCompare(b.updatedAtIso)
  );
}

function writeStoreToDisk(store: CodexStoreFile): void {
  const storePath = resolveStoreFilePath();
  resetLocalCacheIfPathChanged(storePath);
  const trimmed: CodexStoreFile = {
    version: 1,
    entries: compactStoreEntries(store.entries),
  };
  try {
    fs.mkdirSync(path.dirname(storePath), { recursive: true, mode: 0o700 });
    const tmpPath = `${storePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(trimmed), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, storePath);
    const stat = fs.statSync(storePath);
    cachedStore = trimmed;
    cachedMtimeMs = stat.mtimeMs;
  } catch {
    cachedStore = trimmed;
  }
}

export async function createCodexPairingKeys(
  previousSyncSecret?: string | null,
  ownerUid?: string | null
): Promise<{
  keyId: string;
  readToken: string;
  syncSecret: string;
  createdAtIso: string;
  boundToUid: string | null;
}> {
  const status = getCodexStorageStatus();
  if (!status.persistent) {
    throw new CodexStorageUnavailableError(status);
  }

  const normalizedOwnerUid = ownerUid ? ownerUid.slice(0, 128) : null;
  const keyId = `ruvo_${crypto.randomBytes(6).toString('hex')}`;
  const readToken = `ruvo_ro_${crypto.randomBytes(24).toString('base64url')}`;
  const syncSecret = `ruvo_sync_${crypto.randomBytes(24).toString('base64url')}`;
  const nowIso = new Date().toISOString();

  const newEntry: StoredWorkspaceEntry = {
    keyId,
    ownerUid: normalizedOwnerUid,
    readTokenHash: hashTokenSha256(readToken),
    syncSecretHash: hashTokenSha256(syncSecret),
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    snapshot: null,
  };

  const upstash = getUpstashCredentials();
  if (upstash) {
    const cleanupKeys: string[] = [];
    const lookupCmds: (string | number)[][] = [];

    if (normalizedOwnerUid) {
      lookupCmds.push(['GET', redisOwnerIndexKey(normalizedOwnerUid)]);
    }
    const prevHash = previousSyncSecret ? hashTokenSha256(previousSyncSecret) : null;
    if (prevHash) {
      lookupCmds.push(['GET', redisSyncIndexKey(prevHash)]);
    }

    if (lookupCmds.length > 0) {
      const lookupResults = await runUpstashPipeline(upstash, lookupCmds);
      const oldKeyIds = new Set<string>();
      for (let i = 0; i < lookupResults.length; i++) {
        const val = lookupResults[i];
        if (typeof val === 'string' && val) {
          oldKeyIds.add(val);
        }
      }
      if (oldKeyIds.size > 0) {
        const oldEntriesRaw = await runUpstashPipeline(
          upstash,
          Array.from(oldKeyIds).map((id) => ['GET', redisEntryKey(id)])
        );
        for (const raw of oldEntriesRaw) {
          const oldEntry = parseStoredEntryJson(raw);
          if (!oldEntry) continue;
          const ownedByCurrent =
            Boolean(normalizedOwnerUid) && oldEntry.ownerUid === normalizedOwnerUid;
          const matchesPrev =
            Boolean(prevHash) &&
            safeHashEqual(oldEntry.syncSecretHash, prevHash!) &&
            (!oldEntry.ownerUid || oldEntry.ownerUid === normalizedOwnerUid);
          if (ownedByCurrent || matchesPrev) {
            cleanupKeys.push(
              redisEntryKey(oldEntry.keyId),
              redisReadIndexKey(oldEntry.readTokenHash),
              redisSyncIndexKey(oldEntry.syncSecretHash)
            );
          }
        }
      }
    }

    const writeCmds: (string | number)[][] = [];
    if (cleanupKeys.length > 0) {
      writeCmds.push(['DEL', ...Array.from(new Set(cleanupKeys))]);
    }
    writeCmds.push([
      'SET',
      redisEntryKey(keyId),
      JSON.stringify(newEntry),
      'EX',
      CODEX_REDIS_TTL_SEC,
    ]);
    writeCmds.push([
      'SET',
      redisReadIndexKey(newEntry.readTokenHash),
      keyId,
      'EX',
      CODEX_REDIS_TTL_SEC,
    ]);
    writeCmds.push([
      'SET',
      redisSyncIndexKey(newEntry.syncSecretHash),
      keyId,
      'EX',
      CODEX_REDIS_TTL_SEC,
    ]);
    if (normalizedOwnerUid) {
      writeCmds.push([
        'SET',
        redisOwnerIndexKey(normalizedOwnerUid),
        keyId,
        'EX',
        CODEX_REDIS_TTL_SEC,
      ]);
    }
    await runUpstashPipeline(upstash, writeCmds);

    return {
      keyId,
      readToken,
      syncSecret,
      createdAtIso: nowIso,
      boundToUid: normalizedOwnerUid,
    };
  }

  const store = readStoreFromDisk();
  if (normalizedOwnerUid) {
    store.entries = store.entries.filter((e) => e.ownerUid !== normalizedOwnerUid);
  }

  if (previousSyncSecret) {
    const prevHash = hashTokenSha256(previousSyncSecret);
    store.entries = store.entries.filter((e) => {
      if (!safeHashEqual(e.syncSecretHash, prevHash)) return true;
      if (e.ownerUid && e.ownerUid !== normalizedOwnerUid) return true;
      return false;
    });
  }

  store.entries.push(newEntry);
  writeStoreToDisk(store);

  return {
    keyId,
    readToken,
    syncSecret,
    createdAtIso: nowIso,
    boundToUid: normalizedOwnerUid,
  };
}

export async function revokeCodexPairingBySyncSecret(
  syncSecret: string,
  callerUid?: string | null
): Promise<boolean> {
  const status = getCodexStorageStatus();
  if (!status.persistent) {
    throw new CodexStorageUnavailableError(status);
  }

  const normalizedCallerUid = callerUid ? callerUid.slice(0, 128) : null;
  const targetHash = hashTokenSha256(syncSecret);
  const upstash = getUpstashCredentials();

  if (upstash) {
    const lookupCmds: (string | number)[][] = [['GET', redisSyncIndexKey(targetHash)]];
    if (normalizedCallerUid) {
      lookupCmds.push(['GET', redisOwnerIndexKey(normalizedCallerUid)]);
    }
    const lookupResults = await runUpstashPipeline(upstash, lookupCmds);
    const candidateIds = Array.from(
      new Set(
        lookupResults.filter((v): v is string => typeof v === 'string' && v.length > 0)
      )
    );
    if (candidateIds.length === 0) return false;

    const rawEntries = await runUpstashPipeline(
      upstash,
      candidateIds.map((id) => ['GET', redisEntryKey(id)])
    );
    const keysToDelete: string[] = [];
    let revokedAny = false;

    for (const raw of rawEntries) {
      const entry = parseStoredEntryJson(raw);
      if (!entry) continue;
      const secretMatches = safeHashEqual(entry.syncSecretHash, targetHash);
      const callerOwns = Boolean(normalizedCallerUid && entry.ownerUid === normalizedCallerUid);
      if (secretMatches) {
        if (entry.ownerUid && !callerOwns) {
          continue;
        }
        revokedAny = true;
        keysToDelete.push(
          redisEntryKey(entry.keyId),
          redisReadIndexKey(entry.readTokenHash),
          redisSyncIndexKey(entry.syncSecretHash)
        );
        if (entry.ownerUid) {
          keysToDelete.push(redisOwnerIndexKey(entry.ownerUid));
        }
      } else if (callerOwns) {
        revokedAny = true;
        keysToDelete.push(
          redisEntryKey(entry.keyId),
          redisReadIndexKey(entry.readTokenHash),
          redisSyncIndexKey(entry.syncSecretHash),
          redisOwnerIndexKey(entry.ownerUid!)
        );
      }
    }

    if (!revokedAny || keysToDelete.length === 0) {
      return false;
    }

    await runUpstashPipeline(upstash, [['DEL', ...Array.from(new Set(keysToDelete))]]);
    return true;
  }

  const store = readStoreFromDisk();
  const before = store.entries.length;
  store.entries = store.entries.filter((e) => {
    const secretMatches = safeHashEqual(e.syncSecretHash, targetHash);
    if (secretMatches) {
      if (e.ownerUid && e.ownerUid !== normalizedCallerUid) {
        return true;
      }
      return false;
    }
    if (normalizedCallerUid && e.ownerUid === normalizedCallerUid) {
      return false;
    }
    return true;
  });
  if (store.entries.length === before) {
    return false;
  }
  writeStoreToDisk(store);
  return true;
}

export function sanitizeIncomingRecords(raw: unknown, fallbackDateKey: string): DailyRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: DailyRecord[] = [];
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i];
    if (!r || typeof r !== 'object') continue;
    const rec = r as Partial<DailyRecord>;
    const cleanTasks = sanitizeStudyTasks(Array.isArray(rec.studyTasks) ? rec.studyTasks : []);
    const cleanFriendCount = sanitizeFriendCount(
      rec.friendsTalkedCount ?? (rec.friendsTalkedDone ? 5 : 0)
    );
    const cleanState = sanitizeDailyState({
      dayLabel: String(rec.dayLabel ?? ''),
      dateKey: String(rec.dateKey ?? fallbackDateKey),
      studyTasks: cleanTasks,
      retainedTaskTimers: Array.isArray(rec.retainedTaskTimers) ? rec.retainedTaskTimers : undefined,
      prayers: rec.prayers ?? createInitialDailyState().prayers,
      physicalActivity: {
        completed: Boolean(rec.physicalDone),
        note: String(rec.physicalNote ?? ''),
      },
      reviewVideo: {
        completed: Boolean(rec.videoDone),
        note: String(rec.videoNote ?? ''),
      },
      socialConnections: {
        talkedFiveFriends: {
          completed: Boolean(rec.friendsTalkedDone),
          note: String(rec.friendsTalkedNote ?? ''),
          count: cleanFriendCount,
        },
        calledFriend: {
          completed: Boolean(rec.friendsCalledDone),
          note: String(rec.friendsCalledNote ?? ''),
        },
      },
      dayNote: String(rec.dayNote ?? ''),
    });
    const summary = computeDaySummary(cleanState);
    const safeId =
      String(rec.id || `rec_${i}`)
        .replace(/[^a-zA-Z0-9_\-]/g, '')
        .slice(0, 128) || `rec_${i}`;

    out.push({
      id: safeId,
      dayLabel: cleanState.dayLabel,
      dateKey: cleanState.dateKey,
      studyCompleted: summary.studyCompleted,
      studyTotal: summary.studyTotal,
      prayersCompleted: summary.prayersCompleted,
      prayersTotal: 5,
      physicalDone: summary.physicalDone,
      videoDone: summary.videoDone,
      friendsTalkedDone: summary.friendsTalkedDone,
      friendsTalkedCount: cleanFriendCount,
      friendsCalledDone: summary.friendsCalledDone,
      overallScore: summary.overallScore,
      studyTasks: cleanState.studyTasks,
      ...(cleanState.retainedTaskTimers && cleanState.retainedTaskTimers.length > 0
        ? { retainedTaskTimers: cleanState.retainedTaskTimers }
        : {}),
      prayers: cleanState.prayers,
      physicalNote: sanitizeNote(cleanState.physicalActivity.note, LIMITS.MAX_NOTE_LEN),
      videoNote: sanitizeNote(cleanState.reviewVideo.note, LIMITS.MAX_NOTE_LEN),
      friendsTalkedNote: sanitizeNote(
        cleanState.socialConnections.talkedFiveFriends.note,
        LIMITS.MAX_NOTE_LEN
      ),
      friendsCalledNote: sanitizeNote(
        cleanState.socialConnections.calledFriend.note,
        LIMITS.MAX_NOTE_LEN
      ),
      dayNote: sanitizeNote(cleanState.dayNote, LIMITS.MAX_DAY_NOTE_LEN),
      archivedAtMs:
        typeof rec.archivedAtMs === 'number' && Number.isFinite(rec.archivedAtMs)
          ? Math.max(1, Math.floor(rec.archivedAtMs))
          : 1,
    });
  }

  // Sort newest-first before capping at 365, then return chronological ascending
  out.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
    return b.archivedAtMs - a.archivedAtMs;
  });
  return out.slice(0, 365).reverse();
}

export function sanitizeSnapshotBody(body: unknown): RuvoCodexSnapshot {
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const rawState =
    raw.dailyState && typeof raw.dailyState === 'object'
      ? (raw.dailyState as Partial<DailyState>)
      : {};
  const fallback = createInitialDailyState();
  const dailyState = sanitizeDailyState({
    dayLabel: String(rawState.dayLabel ?? fallback.dayLabel),
    dateKey: String(rawState.dateKey ?? fallback.dateKey),
    studyTasks: Array.isArray(rawState.studyTasks) ? rawState.studyTasks : [],
    retainedTaskTimers: Array.isArray(rawState.retainedTaskTimers)
      ? rawState.retainedTaskTimers
      : undefined,
    prayers: rawState.prayers ?? fallback.prayers,
    physicalActivity: rawState.physicalActivity ?? fallback.physicalActivity,
    reviewVideo: rawState.reviewVideo ?? fallback.reviewVideo,
    socialConnections: rawState.socialConnections ?? createEmptySocialConnections(),
    dayNote: String(rawState.dayNote ?? ''),
  });

  const records = sanitizeIncomingRecords(raw.records, dailyState.dateKey);
  const templates = sanitizeStudyTemplates(
    Array.isArray(raw.templates) ? (raw.templates as Partial<StudyTemplate>[]) : []
  );
  const scheduleEvents = sanitizeScheduleEvents(
    Array.isArray(raw.scheduleEvents)
      ? (raw.scheduleEvents as Partial<WeeklyScheduleEvent>[])
      : []
  );
  const mistakes = sanitizeMistakesList(
    Array.isArray(raw.mistakes) ? (raw.mistakes as Partial<MistakeEntry>[]) : [],
    dailyState.dateKey
  );
  const otherStuff = sanitizeOtherStuffList(
    Array.isArray(raw.otherStuff) ? (raw.otherStuff as Partial<OtherStuffItem>[]) : [],
    dailyState.dateKey
  );

  return buildRuvoCodexSnapshot({
    dailyState,
    records,
    templates,
    scheduleEvents,
    mistakes,
    otherStuff,
    mistakeCoachSummaries: Array.isArray(raw.mistakeCoachSummaries)
      ? (raw.mistakeCoachSummaries as MistakeCoachSummary[])
      : [],
    coachChecklistState:
      raw.coachChecklistState && typeof raw.coachChecklistState === 'object'
        ? (raw.coachChecklistState as Partial<CoachDailyChecklistState>)
        : null,
    questionMissions: Array.isArray(raw.questionMissions)
      ? (raw.questionMissions as QuestionMission[])
      : [],
    questionTemplates: Array.isArray(raw.questionTemplates)
      ? (raw.questionTemplates as QuestionMissionTemplate[])
      : [],
    backlogJobs: Array.isArray(raw.backlogJobs) ? (raw.backlogJobs as BacklogJob[]) : [],
    backlogPrefs:
      raw.backlogPrefs && typeof raw.backlogPrefs === 'object'
        ? (raw.backlogPrefs as CodexBacklogPreferences)
        : null,
    backlogSubjects:
      raw.backlogSubjects && typeof raw.backlogSubjects === 'object'
        ? (raw.backlogSubjects as CodexBacklogSubjectPreferences)
        : null,
    stopwatchLogs: Array.isArray(raw.stopwatchLogs)
      ? (raw.stopwatchLogs as StopwatchLogEntry[])
      : [],
    missionTemplates: Array.isArray(raw.missionTemplates)
      ? (raw.missionTemplates as MissionRoutineTemplate[])
      : [],
    missionHistory: Array.isArray(raw.missionHistory)
      ? (raw.missionHistory as DailyMissionHistoryEntry[])
      : [],
    studyViewPrefs:
      raw.studyViewPrefs && typeof raw.studyViewPrefs === 'object'
        ? (raw.studyViewPrefs as Partial<StudyViewPreferences>)
        : null,
    nextFocus:
      raw.nextFocus && typeof raw.nextFocus === 'object'
        ? (raw.nextFocus as Partial<NextStudyFocusState>)
        : null,
    selectedAvatarId: typeof raw.selectedAvatarId === 'string' ? raw.selectedAvatarId : null,
    exportedAtIso: new Date().toISOString(),
  });
}

export async function saveCodexSnapshotForSyncSecret(
  syncSecret: string,
  body: unknown,
  callerUid?: string | null
): Promise<
  | { ok: true; keyId: string; updatedAtIso: string }
  | {
      ok: false;
      reason: 'invalid_secret' | 'forbidden_owner' | 'storage_unavailable';
      message?: string;
    }
> {
  const status = getCodexStorageStatus();
  if (!status.persistent) {
    return {
      ok: false,
      reason: 'storage_unavailable',
      message: status.reason,
    };
  }

  const secretHash = hashTokenSha256(syncSecret);
  const upstash = getUpstashCredentials();

  if (upstash) {
    const [keyIdRaw] = await runUpstashPipeline(upstash, [
      ['GET', redisSyncIndexKey(secretHash)],
    ]);
    const keyId = typeof keyIdRaw === 'string' && keyIdRaw ? keyIdRaw : null;
    const entry = await fetchRedisEntryByKeyId(upstash, keyId);
    if (!entry || !safeHashEqual(entry.syncSecretHash, secretHash)) {
      return { ok: false, reason: 'invalid_secret' };
    }
    if (entry.ownerUid && entry.ownerUid !== callerUid) {
      return { ok: false, reason: 'forbidden_owner' };
    }

    const snapshot = sanitizeSnapshotBody(body);
    const updatedAtIso = snapshot.exportedAtIso;
    const nextEntry: StoredWorkspaceEntry = {
      ...entry,
      updatedAtIso,
      snapshot,
    };

    const cmds: (string | number)[][] = [
      ['SET', redisEntryKey(entry.keyId), JSON.stringify(nextEntry), 'EX', CODEX_REDIS_TTL_SEC],
      ['EXPIRE', redisReadIndexKey(entry.readTokenHash), CODEX_REDIS_TTL_SEC],
      ['EXPIRE', redisSyncIndexKey(entry.syncSecretHash), CODEX_REDIS_TTL_SEC],
    ];
    if (entry.ownerUid) {
      cmds.push(['EXPIRE', redisOwnerIndexKey(entry.ownerUid), CODEX_REDIS_TTL_SEC]);
    }
    await runUpstashPipeline(upstash, cmds);
    return { ok: true, keyId: entry.keyId, updatedAtIso };
  }

  const store = readStoreFromDisk();
  const idx = store.entries.findIndex((e) => safeHashEqual(e.syncSecretHash, secretHash));
  if (idx === -1) {
    return { ok: false, reason: 'invalid_secret' };
  }

  const entry = store.entries[idx];
  if (entry.ownerUid && entry.ownerUid !== callerUid) {
    return { ok: false, reason: 'forbidden_owner' };
  }

  const snapshot = sanitizeSnapshotBody(body);
  const updatedAtIso = snapshot.exportedAtIso;
  store.entries[idx] = {
    ...entry,
    updatedAtIso,
    snapshot,
  };
  writeStoreToDisk(store);
  return { ok: true, keyId: entry.keyId, updatedAtIso };
}

export async function readCodexSnapshotForReadToken(
  readToken: string,
  scope: CodexReadScope
): Promise<
  | { ok: true; keyId: string; synced: boolean; data: Record<string, unknown> }
  | { ok: false; reason: 'invalid_token' | 'storage_unavailable'; message?: string }
> {
  const tokenHash = hashTokenSha256(readToken);
  const status = getCodexStorageStatus();

  if (!status.persistent) {
    const envToken = process.env.RUVO_CODEX_READONLY_TOKEN?.trim();
    if (envToken && safeHashEqual(tokenHash, hashTokenSha256(envToken))) {
      const emptySnapshot = sanitizeSnapshotBody({});
      return {
        ok: true,
        keyId: 'env_readonly',
        synced: false,
        data: sliceRuvoCodexSnapshot(emptySnapshot, scope),
      };
    }
    return {
      ok: false,
      reason: 'storage_unavailable',
      message: status.reason,
    };
  }

  const upstash = getUpstashCredentials();
  if (upstash) {
    const [keyIdRaw] = await runUpstashPipeline(upstash, [
      ['GET', redisReadIndexKey(tokenHash)],
    ]);
    const keyId = typeof keyIdRaw === 'string' && keyIdRaw ? keyIdRaw : null;
    const matched = await fetchRedisEntryByKeyId(upstash, keyId);
    if (matched && safeHashEqual(matched.readTokenHash, tokenHash)) {
      const snapshot = matched.snapshot ?? sanitizeSnapshotBody({});
      return {
        ok: true,
        keyId: matched.keyId,
        synced: matched.snapshot !== null,
        data: sliceRuvoCodexSnapshot(snapshot, scope),
      };
    }

    const envToken = process.env.RUVO_CODEX_READONLY_TOKEN?.trim();
    if (envToken && safeHashEqual(tokenHash, hashTokenSha256(envToken))) {
      const envSlot = await fetchRedisEntryByKeyId(upstash, 'env_readonly');
      const snapshot = envSlot?.snapshot ?? sanitizeSnapshotBody({});
      return {
        ok: true,
        keyId: 'env_readonly',
        synced: Boolean(envSlot?.snapshot),
        data: sliceRuvoCodexSnapshot(snapshot, scope),
      };
    }

    return { ok: false, reason: 'invalid_token' };
  }

  const store = readStoreFromDisk();
  const matched = store.entries.find((e) => safeHashEqual(e.readTokenHash, tokenHash));
  if (matched) {
    const snapshot = matched.snapshot ?? sanitizeSnapshotBody({});
    return {
      ok: true,
      keyId: matched.keyId,
      synced: matched.snapshot !== null,
      data: sliceRuvoCodexSnapshot(snapshot, scope),
    };
  }

  // Optional static env read-only token is isolated strictly to a dedicated env slot
  // (or an empty read-only scaffold) and never leaks any user's paired workspace.
  const envToken = process.env.RUVO_CODEX_READONLY_TOKEN?.trim();
  if (envToken && safeHashEqual(tokenHash, hashTokenSha256(envToken))) {
    const envSlot = store.entries.find((e) => e.keyId === 'env_readonly');
    const snapshot = envSlot?.snapshot ?? sanitizeSnapshotBody({});
    return {
      ok: true,
      keyId: 'env_readonly',
      synced: Boolean(envSlot?.snapshot),
      data: sliceRuvoCodexSnapshot(snapshot, scope),
    };
  }

  return { ok: false, reason: 'invalid_token' };
}

export function renderCodexMcpScript(defaultBaseUrl: string): string {
  const safeBase = sanitizeBaseUrl(defaultBaseUrl);
  return `#!/usr/bin/env node
/**
 * Ruvo Read-Only MCP Server for Codex
 * -----------------------------------
 * Strictly read-only bridge: every tool exposes readOnlyHint=true and performs
 * HTTP GET requests only against /api/codex/read. Write/mutation tools do not exist.
 *
 * Environment variables:
 *   RUVO_BASE_URL    (default: ${safeBase})
 *   RUVO_CODEX_TOKEN (required: ruvo_ro_... read-only token from Ruvo Settings)
 */

const BASE_URL = (process.env.RUVO_BASE_URL || ${JSON.stringify(safeBase)}).replace(/\\/+$/, '');
const READ_TOKEN = (process.env.RUVO_CODEX_TOKEN || '').trim();

const TOOLS = [
  {
    name: 'ruvo_get_overview',
    scope: 'overview',
    description:
      'Read-only summary of today\\'s Ruvo progress score, five daily prayers, habits, social connections, day note, and trend analysis.',
  },
  {
    name: 'ruvo_get_study_plan',
    scope: 'study',
    description:
      'Read-only list of today\\'s study tasks, subtasks, target/actual minutes, dual timers, breakdown, and reusable templates.',
  },
  {
    name: 'ruvo_get_schedule',
    scope: 'schedule',
    description:
      'Read-only weekly lessons, specific-date calendar events, priorities, and per-date cancellation/time overrides.',
  },
  {
    name: 'ruvo_get_mistakes',
    scope: 'mistakes',
    description:
      'Read-only end-of-day Mistakes Review entries grouped by weekday and date, including categories, lessons, avoid-repeat rules, AND Mistake Coach AI summaries.',
  },
  {
    name: 'ruvo_get_mistake_coach',
    scope: 'mistake_coach',
    description:
      'Read-only Mistake Coach AI summaries (English/Arabic/Both), daily checklist items, repeating habit loops, hidden traps, quick reset steps, and pinned checklist state.',
  },
  {
    name: 'ruvo_get_questions',
    scope: 'questions',
    description:
      'Read-only Question Missions, reusable question templates, progress counts, waves, and notes.',
  },
  {
    name: 'ruvo_get_backlog',
    scope: 'backlog',
    description:
      'Read-only Backlog jobs, steps, open/completed counts, pace preferences, and subject preferences.',
  },
  {
    name: 'ruvo_get_stopwatch',
    scope: 'stopwatch',
    description:
      'Read-only saved focus stopwatch history logs, task/subtask splits, and recorded minutes.',
  },
  {
    name: 'ruvo_get_other_stuff',
    scope: 'other_stuff',
    description:
      'Read-only untracked Other Stuff items, daily mission stats, mission templates, and mission history (separate from Ruvo scores).',
  },
  {
    name: 'ruvo_get_preferences',
    scope: 'preferences',
    description:
      'Read-only Study Plan subject order, bonus task toggle, next focus note, avatar id, and backlog settings.',
  },
  {
    name: 'ruvo_get_history',
    scope: 'history',
    description: 'Read-only archived daily records and historical progress trend metrics.',
  },
  {
    name: 'ruvo_get_all_data',
    scope: 'all',
    description:
      'Read-only complete snapshot of ALL Ruvo data: overview, study plan, templates, schedule, mistakes, Mistake Coach AI summaries & checklist, question missions, backlog, stopwatch logs, other stuff & missions, preferences, and history.',
  },
].map((t) => ({
  ...t,
  inputSchema: {
    type: 'object',
    properties: {},
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
}));

const SCOPE_BY_TOOL = new Map(TOOLS.map((t) => [t.name, t.scope]));
let usesContentLengthFraming = false;

function writeMessage(msg) {
  const payload = JSON.stringify(msg);
  if (usesContentLengthFraming) {
    const bytes = Buffer.byteLength(payload, 'utf8');
    process.stdout.write(\`Content-Length: \${bytes}\\r\\n\\r\\n\${payload}\`);
  } else {
    process.stdout.write(payload + '\\n');
  }
}

async function fetchRuvoReadOnly(scope) {
  if (!READ_TOKEN) {
    throw new Error(
      'RUVO_CODEX_TOKEN is not set. Copy your read-only token from Ruvo Settings -> Connect Codex.'
    );
  }
  const url = \`\${BASE_URL}/api/codex/read?scope=\${encodeURIComponent(scope)}\`;
  const signal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(15000)
      : undefined;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: \`Bearer \${READ_TOKEN}\`,
      Accept: 'application/json',
    },
    ...(signal ? { signal } : {}),
  });
  const contentType = String(res.headers.get('content-type') || '').toLowerCase();
  const finalUrl = String(res.url || '');
  const text = await res.text();
  if (
    finalUrl.includes('accounts.google.com') ||
    contentType.includes('text/html') ||
    text.trimStart().startsWith('<')
  ) {
    throw new Error(
      \`RUVO_BASE_URL (\${BASE_URL}) returned an HTML login/proxy page instead of Ruvo JSON. Private AI Studio preview links (ais-dev-*) require browser Google sign-in; point RUVO_BASE_URL to your public/published Ruvo URL or local http://localhost:3000.\`
    );
  }
  if (!res.ok) {
    if (res.status === 503) {
      throw new Error(
        \`Ruvo server storage is not configured yet (HTTP 503): \${text}\`
      );
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        \`Ruvo rejected the read-only token (HTTP \${res.status}): \${text}. Click Rotate Key or Sync Snapshot Now in Ruvo Settings -> Connect Codex.\`
      );
    }
    throw new Error(\`Ruvo read failed (HTTP \${res.status}): \${text}\`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(\`Ruvo returned invalid JSON from \${url}.\`);
  }
}

async function runSelfTest() {
  try {
    const data = await fetchRuvoReadOnly('overview');
    const summary = data?.overview?.summary || {};
    console.log(
      JSON.stringify(
        {
          ok: true,
          readOnly: true,
          baseUrl: BASE_URL,
          synced: Boolean(data?.synced),
          activeDateKey: data?.activeDateKey || null,
          dayLabel: data?.dayLabel || null,
          overallScore: summary.overallScore ?? null,
          studyTasks: summary.studyTotal ?? null,
          mistakesCount: data?.mistakesCount ?? null,
          unlockedAchievements: data?.overview?.achievements?.unlockedCount ?? null,
        },
        null,
        2
      )
    );
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

async function handleRpc(req) {
  if (!req || typeof req !== 'object') return;
  const { id, method, params } = req;

  // Notifications have no id
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === 'initialize') {
      writeMessage({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion:
            typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: {
            name: 'ruvo-readonly-codex',
            version: '1.0.0',
          },
        },
      });
      return;
    }

    if (method === 'ping') {
      writeMessage({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      writeMessage({
        jsonrpc: '2.0',
        id,
        result: {
          tools: TOOLS.map(({ name, description, inputSchema, annotations }) => ({
            name,
            description,
            inputSchema,
            annotations,
          })),
        },
      });
      return;
    }

    if (method === 'tools/call') {
      const toolName = String(params?.name || '');
      const scope = SCOPE_BY_TOOL.get(toolName);
      if (!scope) {
        writeMessage({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32601,
            message: \`Unsupported or disabled tool "\${toolName}". Ruvo Codex integration is strictly read-only.\`,
          },
        });
        return;
      }
      const data = await fetchRuvoReadOnly(scope);
      writeMessage({
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(data, null, 2),
            },
          ],
        },
      });
      return;
    }

    writeMessage({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: \`Method not found: \${String(method)}\` },
    });
  } catch (err) {
    writeMessage({
      jsonrpc: '2.0',
      id,
      result: {
        isError: true,
        content: [
          {
            type: 'text',
            text: err instanceof Error ? err.message : String(err),
          },
        ],
      },
    });
  }
}

if (process.argv.includes('--test') || process.env.RUVO_CODEX_CHECK === '1') {
  runSelfTest();
} else {
  let buffer = Buffer.alloc(0);

  process.stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length > 0) {
      const asStr = buffer.toString('utf8');
      if (asStr.startsWith('Content-Length:')) {
        usesContentLengthFraming = true;
        const headerEnd = buffer.indexOf('\\r\\n\\r\\n');
        if (headerEnd === -1) return;
        const header = buffer.slice(0, headerEnd).toString('utf8');
        const lenMatch = /Content-Length:\\s*(\\d+)/i.exec(header);
        if (!lenMatch) {
          buffer = buffer.slice(headerEnd + 4);
          continue;
        }
        const len = Number(lenMatch[1]);
        const bodyStart = headerEnd + 4;
        if (buffer.length < bodyStart + len) return;
        const jsonStr = buffer.slice(bodyStart, bodyStart + len).toString('utf8');
        buffer = buffer.slice(bodyStart + len);
        try {
          handleRpc(JSON.parse(jsonStr));
        } catch {
          // Ignore malformed frame
        }
        continue;
      }

      const nlIdx = buffer.indexOf('\\n');
      if (nlIdx === -1) return;
      const line = buffer.slice(0, nlIdx).toString('utf8').trim();
      buffer = buffer.slice(nlIdx + 1);
      if (!line) continue;
      try {
        handleRpc(JSON.parse(line));
      } catch {
        // Ignore malformed line
      }
    }
  });
}
`;
}

export function buildCodexOpenApiSpec(baseUrl: string): Record<string, unknown> {
  const safeBase = sanitizeBaseUrl(baseUrl);
  return {
    openapi: '3.1.0',
    info: {
      title: 'Ruvo Read-Only Codex Connector API',
      version: '1.0.0',
      description:
        'Strictly read-only GET endpoint allowing Codex to inspect ALL Ruvo data: study tasks, schedule, mistakes review, Mistake Coach AI summaries & daily checklist, question missions, backlog jobs, stopwatch logs, other stuff & missions, preferences, overview scores, and archived history. All write operations are disabled.',
    },
    servers: [{ url: safeBase }],
    security: [{ bearerAuth: [] }],
    paths: {
      '/api/codex/read': {
        get: {
          operationId: 'readRuvoData',
          summary: 'Read Ruvo workspace data (strictly read-only)',
          parameters: [
            {
              name: 'scope',
              in: 'query',
              required: false,
              description: 'Slice of Ruvo data to return.',
              schema: {
                type: 'string',
                enum: VALID_SCOPES,
                default: 'all',
              },
            },
          ],
          responses: {
            '200': {
              description: 'Sanitized read-only Ruvo data snapshot.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                  },
                },
              },
            },
            '401': {
              description: 'Missing or invalid read-only Bearer token.',
            },
            '503': {
              description: 'Persistent Redis storage is not configured on serverless deployment.',
            },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'Read-only Ruvo Codex token (ruvo_ro_...).',
        },
      },
    },
  };
}
