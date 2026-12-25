import {
  MISTAKE_COACH_CHAT_LIMITS,
  sanitizeMistakeCoachChatMessages,
  sanitizeMistakeCoachId,
  type MistakeCoachChatMessage,
  type MistakeCoachWorkspace,
} from './mistake-coach.ts';
import { sanitizeText } from './tracker-shared.ts';

export interface MistakeCoachChatThread {
  id: string;
  workspace: MistakeCoachWorkspace;
  title: string;
  messages: MistakeCoachChatMessage[];
  messageCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export const COACH_THREAD_LIMITS = {
  MAX_THREADS: 60,
  MAX_THREADS_PER_WORKSPACE: 30,
  MAX_TITLE_LEN: 160,
  MAX_ID_LEN: 128,
} as const;

const STORAGE_THREADS_KEY = 'ruvo_mistake_coach_threads_v1';
const STORAGE_ACTIVE_CHAT_THREAD_ID_KEY = 'ruvo_mistake_coach_chat_active_id_v1';
const STORAGE_ACTIVE_SOLVER_THREAD_ID_KEY = 'ruvo_mistake_coach_solver_active_id_v1';

export function makeCoachChatThreadId(workspace: MistakeCoachWorkspace): string {
  const prefix = workspace === 'problem-solver' ? 'mct_ps' : 'mct_ch';
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function sanitizeChatThreadWorkspace(raw: unknown): MistakeCoachWorkspace {
  return raw === 'problem-solver' ? 'problem-solver' : 'chat';
}

export function deriveCoachThreadTitle(
  messages: readonly MistakeCoachChatMessage[],
  fallback = 'Coach conversation'
): string {
  const firstUser = messages.find((m) => m.role === 'user' && m.text.trim().length > 0);
  const source = firstUser?.text ?? messages[0]?.text ?? '';
  const cleaned = source
    .replace(/\r\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  if (cleaned.length <= 96) return cleaned;
  return `${cleaned.slice(0, 93).trimEnd()}...`;
}

export function sanitizeCoachChatThread(
  raw: unknown,
  fallbackId?: string,
  nowMs: number = Date.now()
): MistakeCoachChatThread | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<MistakeCoachChatThread>;
  const messages = sanitizeMistakeCoachChatMessages(obj.messages);
  if (messages.length === 0) return null;

  const workspace = sanitizeChatThreadWorkspace(obj.workspace);
  const id = sanitizeMistakeCoachId(
    obj.id,
    fallbackId || makeCoachChatThreadId(workspace)
  );
  const derivedTitle = deriveCoachThreadTitle(messages);
  const rawTitle =
    typeof obj.title === 'string'
      ? sanitizeText(obj.title.replace(/\r\n/g, ' '), COACH_THREAD_LIMITS.MAX_TITLE_LEN)
      : '';
  const title = rawTitle || derivedTitle;

  const firstMsgMs = messages[0]?.createdAtMs ?? nowMs;
  const lastMsgMs = messages[messages.length - 1]?.createdAtMs ?? firstMsgMs;

  const createdAtMs =
    typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
      ? Math.max(1, Math.floor(obj.createdAtMs))
      : firstMsgMs;
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(createdAtMs, Math.floor(obj.updatedAtMs))
      : Math.max(createdAtMs, lastMsgMs);

  return {
    id,
    workspace,
    title,
    messages,
    messageCount: messages.length,
    createdAtMs,
    updatedAtMs,
  };
}

function enforceWorkspaceThreadCaps(threads: MistakeCoachChatThread[]): MistakeCoachChatThread[] {
  const sorted = [...threads].sort(
    (a, b) => b.updatedAtMs - a.updatedAtMs || a.id.localeCompare(b.id)
  );
  const out: MistakeCoachChatThread[] = [];
  let chatCount = 0;
  let solverCount = 0;
  for (const t of sorted) {
    if (t.workspace === 'problem-solver') {
      if (solverCount >= COACH_THREAD_LIMITS.MAX_THREADS_PER_WORKSPACE) continue;
      solverCount += 1;
    } else {
      if (chatCount >= COACH_THREAD_LIMITS.MAX_THREADS_PER_WORKSPACE) continue;
      chatCount += 1;
    }
    out.push(t);
    if (out.length >= COACH_THREAD_LIMITS.MAX_THREADS) break;
  }
  return out;
}

export function sanitizeCoachChatThreadsList(rawList: unknown): MistakeCoachChatThread[] {
  if (!Array.isArray(rawList)) return [];
  const out: MistakeCoachChatThread[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawList.length; i++) {
    const clean = sanitizeCoachChatThread(rawList[i], `mct_${i}`);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    out.push(clean);
  }
  return enforceWorkspaceThreadCaps(out);
}

export function buildThreadFromMessages(params: {
  id: string;
  workspace: MistakeCoachWorkspace;
  messages: MistakeCoachChatMessage[];
  existingCreatedAtMs?: number;
  nowMs?: number;
}): MistakeCoachChatThread | null {
  const cleanMessages = sanitizeMistakeCoachChatMessages(params.messages);
  if (cleanMessages.length === 0) return null;
  const now = params.nowMs ?? Date.now();
  const createdAtMs =
    params.existingCreatedAtMs ??
    cleanMessages[0]?.createdAtMs ??
    now;
  const lastMsgMs = cleanMessages[cleanMessages.length - 1]?.createdAtMs ?? createdAtMs;
  const updatedAtMs = Math.max(createdAtMs, lastMsgMs);
  return {
    id: sanitizeMistakeCoachId(params.id, makeCoachChatThreadId(params.workspace)),
    workspace: params.workspace,
    title: deriveCoachThreadTitle(cleanMessages),
    messages: cleanMessages,
    messageCount: cleanMessages.length,
    createdAtMs,
    updatedAtMs,
  };
}

export function upsertCoachChatThread(
  list: readonly MistakeCoachChatThread[],
  thread: MistakeCoachChatThread
): MistakeCoachChatThread[] {
  const filtered = list.filter((item) => item.id !== thread.id);
  return enforceWorkspaceThreadCaps([thread, ...filtered]);
}

export function removeCoachChatThread(
  list: readonly MistakeCoachChatThread[],
  threadId: string
): MistakeCoachChatThread[] {
  return list.filter((item) => item.id !== threadId);
}

function mergeThreadMessages(
  a: readonly MistakeCoachChatMessage[],
  b: readonly MistakeCoachChatMessage[]
): MistakeCoachChatMessage[] {
  const byId = new Map<string, MistakeCoachChatMessage>();
  const mergeActions = (
    first?: MistakeCoachChatMessage['actions'],
    second?: MistakeCoachChatMessage['actions']
  ) => {
    if (!first && !second) return undefined;
    if (!first) return second;
    if (!second) return first;
    const secondById = new Map(second.map((act) => [act.id, act]));
    return first.map((act) => {
      const other = secondById.get(act.id);
      if (!other) return act;
      return {
        ...act,
        ...(other.applied || act.applied ? { applied: true, dismissed: false } : {}),
        ...(!other.applied && !act.applied && (other.dismissed || act.dismissed)
          ? { dismissed: true }
          : {}),
      };
    });
  };

  for (const m of a) {
    byId.set(m.id, m);
  }
  for (const m of b) {
    const existing = byId.get(m.id);
    if (!existing) {
      byId.set(m.id, m);
    } else {
      const mergedActions = mergeActions(existing.actions, m.actions);
      byId.set(m.id, {
        ...(m.text.length >= existing.text.length ? m : existing),
        ...(mergedActions ? { actions: mergedActions } : {}),
      });
    }
  }

  const ordered = Array.from(byId.values()).sort(
    (x, y) => x.createdAtMs - y.createdAtMs || x.id.localeCompare(y.id)
  );
  return sanitizeMistakeCoachChatMessages(
    ordered.slice(-MISTAKE_COACH_CHAT_LIMITS.MAX_MESSAGES)
  );
}

export function mergeCoachChatThreads(
  localThreads: readonly MistakeCoachChatThread[],
  cloudThreads: readonly MistakeCoachChatThread[]
): MistakeCoachChatThread[] {
  const map = new Map<string, MistakeCoachChatThread>();

  for (const cloud of cloudThreads) {
    map.set(cloud.id, cloud);
  }

  for (const local of localThreads) {
    const cloud = map.get(local.id);
    if (!cloud) {
      map.set(local.id, local);
      continue;
    }
    const mergedMessages = mergeThreadMessages(cloud.messages, local.messages);
    const updatedAtMs = Math.max(
      cloud.updatedAtMs,
      local.updatedAtMs,
      mergedMessages[mergedMessages.length - 1]?.createdAtMs ?? 0
    );
    const createdAtMs = Math.min(cloud.createdAtMs, local.createdAtMs);
    const newerTitle =
      local.updatedAtMs >= cloud.updatedAtMs ? local.title : cloud.title;

    map.set(local.id, {
      id: cloud.id,
      workspace: cloud.workspace,
      title: newerTitle || deriveCoachThreadTitle(mergedMessages),
      messages: mergedMessages,
      messageCount: mergedMessages.length,
      createdAtMs,
      updatedAtMs,
    });
  }

  return enforceWorkspaceThreadCaps(Array.from(map.values()));
}

/**
 * Ensures a serialized thread stays comfortably within Firestore's 1 MiB document cap
 * by trimming historical agent step details first only if the payload grows unexpectedly large.
 */
export function compactCoachChatThreadForCloud(
  thread: MistakeCoachChatThread,
  maxApproxBytes = 480_000
): MistakeCoachChatThread {
  const rawSize = JSON.stringify(thread).length;
  if (rawSize <= maxApproxBytes) return thread;

  const slimMessages = thread.messages.map((msg) => {
    if (!msg.agentSteps || msg.agentSteps.length === 0) return msg;
    const { agentSteps: _drop, ...rest } = msg;
    return rest;
  });

  const slimThread: MistakeCoachChatThread = {
    ...thread,
    messages: slimMessages,
    messageCount: slimMessages.length,
  };
  if (JSON.stringify(slimThread).length <= maxApproxBytes) {
    return slimThread;
  }

  // Fallback: keep newest half of messages if still oversized
  const trimmed = slimMessages.slice(-Math.max(10, Math.floor(slimMessages.length / 2)));
  return {
    ...slimThread,
    messages: trimmed,
    messageCount: trimmed.length,
  };
}

export function filterThreadsByWorkspace(
  threads: readonly MistakeCoachChatThread[],
  workspace: MistakeCoachWorkspace
): MistakeCoachChatThread[] {
  return threads
    .filter((t) => t.workspace === workspace)
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs || a.id.localeCompare(b.id));
}

export function formatChatThreadTimestamp(ms: number, nowMs: number = Date.now()): string {
  try {
    const d = new Date(ms);
    const now = new Date(nowMs);
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (sameDay) {
      return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    }
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export function loadLocalCoachChatThreads(): MistakeCoachChatThread[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_THREADS_KEY);
    if (!raw) return [];
    return sanitizeCoachChatThreadsList(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveLocalCoachChatThreads(threads: readonly MistakeCoachChatThread[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_THREADS_KEY,
      JSON.stringify(sanitizeCoachChatThreadsList(threads))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function clearLocalCoachChatThreadsCopy(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_THREADS_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadLocalActiveChatThreadId(workspace: MistakeCoachWorkspace): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const key =
      workspace === 'problem-solver'
        ? STORAGE_ACTIVE_SOLVER_THREAD_ID_KEY
        : STORAGE_ACTIVE_CHAT_THREAD_ID_KEY;
    const raw = window.localStorage.getItem(key);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function saveLocalActiveChatThreadId(
  workspace: MistakeCoachWorkspace,
  threadId: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    const key =
      workspace === 'problem-solver'
        ? STORAGE_ACTIVE_SOLVER_THREAD_ID_KEY
        : STORAGE_ACTIVE_CHAT_THREAD_ID_KEY;
    if (threadId && threadId.trim()) {
      window.localStorage.setItem(key, threadId.trim());
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}
