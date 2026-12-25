import {
  COACH_AGENT_CLIENT_TIMEOUT_MS,
  compactConversationStepsForBudget,
  consumeCoachResponse,
  mergeAgentSteps,
  type CoachAgentStep,
} from './coach-agent-stream.ts';
import {
  sanitizeMistakeCoachChatMessages,
  sanitizeMistakeCoachSummary,
  type MistakeCoachChatMessage,
  type MistakeCoachChatToolTrace,
  type MistakeCoachLanguage,
  type MistakeCoachSummary,
} from './daily-tracker.ts';
import type { CoachReasoningDepth } from './coach-intelligence.ts';
import type { CoachActionProposal, CoachClarifyingCheck } from './coach-memory.ts';
import type { MistakeCoachSkillId } from './mistake-coach-skills.ts';

export type CoachJobKey = 'plan' | 'chat' | 'problem-solver';
export type CoachJobStatus = 'idle' | 'running' | 'done' | 'error' | 'canceled';

export const COACH_JOB_STORAGE_PREFIX = 'ruvo_coach_bg_job_';
export const COACH_JOB_MAX_AGE_MS = 30 * 60 * 1000; // 30 minutes
export const COACH_JOB_MAX_AUTO_RESUMES = 3;
export const COACH_CHAT_MAX_SPLIT_REQUESTS = 20;
export const COACH_PLAN_MAX_SPLIT_REQUESTS = 2;

export const COACH_THREAD_STORAGE_KEYS: Record<'chat' | 'problem-solver', string> = {
  chat: 'ruvo_mistake_coach_chat_v1',
  'problem-solver': 'ruvo_mistake_coach_solver_v1',
};

export interface PlanJobCheckpoint {
  kind: 'plan';
  baseBody: Record<string, unknown>;
  phase: 'draft' | 'critic';
  draftSummary?: Partial<MistakeCoachSummary>;
  draftModelUsed?: string;
}

export interface ChatJobCheckpoint {
  kind: 'chat';
  threadId?: string;
  threadStorageKey: string;
  originalUserText: string;
  userMsg: MistakeCoachChatMessage;
  language: MistakeCoachLanguage;
  depth: CoachReasoningDepth;
  baseBody: Record<string, unknown>;
  phase: 'step' | 'wrap' | 'critic';
  hopIndex: number;
  conversationSteps?: Array<Record<string, unknown>>;
  toolsUsed: MistakeCoachChatToolTrace[];
  seenTraceKeys: string[];
  evidenceLedger: string[];
  activeThinkingLevel?: 'medium' | 'high' | 'xhigh';
  draftReply: string;
  draftCleanReply: string;
  draftActions: CoachActionProposal[];
  draftClarifyingCheck?: CoachClarifyingCheck;
  draftAutoSkills?: MistakeCoachSkillId[];
  lastModelLabel: string;
}

export type CoachJobCheckpoint = PlanJobCheckpoint | ChatJobCheckpoint;

export interface CoachJobState {
  key: CoachJobKey;
  jobId: string;
  threadId?: string;
  label: string;
  status: CoachJobStatus;
  startedAtMs: number;
  updatedAtMs: number;
  elapsedMs: number;
  steps: CoachAgentStep[];
  modelUsed?: string;
  error?: string | null;
  requestCount: number;
  maxRequests: number;
  resumeAttempts: number;
  payloadTruncated?: boolean;
  committed?: boolean;
  dismissed?: boolean;
  checkpoint?: CoachJobCheckpoint;
  /** Validated output for Plan Builder runs. */
  planResult?: MistakeCoachSummary;
  /** Validated assistant message for Chat / Problem Solver runs. */
  chatResult?: MistakeCoachChatMessage;
  /** Original prompt text returned to composer on error/cancel for Chat/Solver. */
  restoreDraftText?: string;
}

type Listener = (snapshot: Record<CoachJobKey, CoachJobState>) => void;

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

function getBrowserStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors (private browsing / SSR)
  }
  return null;
}

function getStorageKey(key: CoachJobKey): string {
  return `${COACH_JOB_STORAGE_PREFIX}${key}_v1`;
}

function makeIdleJob(key: CoachJobKey): CoachJobState {
  return {
    key,
    jobId: '',
    label:
      key === 'plan'
        ? 'Plan Builder'
        : key === 'problem-solver'
          ? 'Problem Solver'
          : 'Coach Chat',
    status: 'idle',
    startedAtMs: 0,
    updatedAtMs: 0,
    elapsedMs: 0,
    steps: [],
    requestCount: 0,
    maxRequests: key === 'plan' ? COACH_PLAN_MAX_SPLIT_REQUESTS : COACH_CHAT_MAX_SPLIT_REQUESTS,
    resumeAttempts: 0,
  };
}

function getJobLabel(key: CoachJobKey): string {
  return key === 'plan'
    ? 'Plan Builder'
    : key === 'problem-solver'
      ? 'Problem Solver'
      : 'Coach Chat';
}

function makeJobId(key: CoachJobKey): string {
  return `cj_${key}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// Module-level singleton state — survives ALL React tab switches & unmounts.
const jobStates: Record<CoachJobKey, CoachJobState> = {
  plan: makeIdleJob('plan'),
  chat: makeIdleJob('chat'),
  'problem-solver': makeIdleJob('problem-solver'),
};

const activeControllers: Partial<Record<CoachJobKey, AbortController>> = {};
const activeTimeouts: Partial<Record<CoachJobKey, ReturnType<typeof setTimeout>>> = {};
const activeRunGen: Record<CoachJobKey, number> = {
  plan: 0,
  chat: 0,
  'problem-solver': 0,
};
const activeLoops: Record<CoachJobKey, boolean> = {
  plan: false,
  chat: false,
  'problem-solver': false,
};

let hydratedFromStorage = false;
let resumeAttempted = false;
const listeners = new Set<Listener>();
const planCommitCallbacks = new Set<(summary: MistakeCoachSummary, job: CoachJobState) => void>();
const chatCommitCallbacks = new Set<
  (key: 'chat' | 'problem-solver', msg: MistakeCoachChatMessage, job: CoachJobState) => void
>();

function cloneSnapshot(): Record<CoachJobKey, CoachJobState> {
  return {
    plan: { ...jobStates.plan },
    chat: { ...jobStates.chat },
    'problem-solver': { ...jobStates['problem-solver'] },
  };
}

function notifyListeners() {
  const snap = cloneSnapshot();
  listeners.forEach((fn) => {
    try {
      fn(snap);
    } catch {
      // Ignore individual listener errors
    }
  });
}

function slimBaseBodyForStorage(baseBody: Record<string, unknown>): Record<string, unknown> {
  const nextBody: Record<string, unknown> = { ...baseBody };
  if ('snapshot' in nextBody && 'mistakes' in nextBody) {
    delete nextBody.mistakes;
  }
  delete nextBody.pastThreads;
  const snap = nextBody.snapshot;
  if (snap && typeof snap === 'object' && !Array.isArray(snap)) {
    const snapObj = { ...(snap as Record<string, unknown>) };
    const hist = snapObj.history;
    if (hist && typeof hist === 'object' && !Array.isArray(hist)) {
      const histObj = hist as Record<string, unknown>;
      const recs = Array.isArray(histObj.records) ? histObj.records : [];
      snapObj.history = {
        ...histObj,
        records: recs.slice(0, 14).map((r) => {
          if (!r || typeof r !== 'object' || Array.isArray(r)) return r;
          const rec = r as Record<string, unknown>;
          return { ...rec, studyTasks: [] };
        }),
      };
    }
    const mc = snapObj.mistakeCoach;
    if (mc && typeof mc === 'object' && !Array.isArray(mc)) {
      const mcObj = mc as Record<string, unknown>;
      snapObj.mistakeCoach = {
        ...mcObj,
        summaries: Array.isArray(mcObj.summaries) ? mcObj.summaries.slice(0, 2) : [],
        chatMessages: [],
      };
    }
    nextBody.snapshot = snapObj;
  }
  return nextBody;
}

/**
 * Produces a slimmed-down copy of a running job checkpoint so refresh auto-resume
 * can survive tighter browser storage quotas without discarding the checkpoint.
 */
export function buildSlimStorageCheckpoint(checkpoint: CoachJobCheckpoint): CoachJobCheckpoint {
  if (checkpoint.kind === 'plan') {
    return {
      ...checkpoint,
      baseBody: slimBaseBodyForStorage(checkpoint.baseBody),
    };
  }
  return {
    ...checkpoint,
    baseBody: slimBaseBodyForStorage(checkpoint.baseBody),
    ...(Array.isArray(checkpoint.conversationSteps)
      ? {
          conversationSteps: compactConversationStepsForBudget(
            checkpoint.conversationSteps,
            180_000
          ),
        }
      : {}),
    evidenceLedger: checkpoint.evidenceLedger.slice(-10).map((e) => e.slice(0, 2000)),
  };
}

/**
 * Resolves the next split-step phase, guaranteeing that hitting the request budget
 * mid-tool-loop wraps up using gathered steps rather than discarding progress.
 */
export function resolveNextSplitPhaseForBudget(
  phase: 'step' | 'wrap' | 'critic',
  reqCount: number,
  maxRequests: number,
  hasConversationSteps: boolean
): 'step' | 'wrap' | 'critic' {
  if (phase === 'step' && reqCount >= maxRequests && hasConversationSteps) {
    return 'wrap';
  }
  return phase;
}

/**
 * Builds the JSON request body for a single split-step Chat/Solver HTTP request,
 * omitting heavy duplicate fields (like `snapshot` during `wrap`) to stay well
 * below Vercel's 4.5 MB limit.
 */
export function buildSplitChatRequestBody(params: {
  baseBody: Record<string, unknown>;
  phase: 'step' | 'wrap' | 'critic';
  hopIndex: number;
  activeThinkingLevel?: 'medium' | 'high' | 'xhigh';
  lastModelLabel?: string;
  toolsUsed: MistakeCoachChatToolTrace[];
  seenTraceKeys: string[];
  evidenceLedger: string[];
  conversationSteps?: Array<Record<string, unknown>>;
  draftReply?: string;
}): Record<string, unknown> {
  const cleanBase: Record<string, unknown> = { ...params.baseBody };
  const hadSnapshot = Boolean(cleanBase.snapshot);
  if (hadSnapshot && 'mistakes' in cleanBase) {
    delete cleanBase.mistakes;
  }
  if (params.phase === 'wrap') {
    delete cleanBase.snapshot;
    delete cleanBase.mistakes;
    delete cleanBase.pastThreads;
  }
  return {
    ...cleanBase,
    phase: params.phase,
    hopIndex: params.hopIndex,
    ...(params.phase === 'wrap' && hadSnapshot ? { hasToolsContext: true } : {}),
    ...(params.activeThinkingLevel ? { activeThinkingLevel: params.activeThinkingLevel } : {}),
    ...(params.lastModelLabel ? { lastModelLabel: params.lastModelLabel } : {}),
    ...(params.toolsUsed.length > 0 ? { toolsUsed: params.toolsUsed } : {}),
    ...(params.seenTraceKeys.length > 0 ? { seenTraceKeys: params.seenTraceKeys } : {}),
    ...(params.evidenceLedger.length > 0 ? { evidenceLedger: params.evidenceLedger } : {}),
    ...(params.phase !== 'step' || params.hopIndex > 0
      ? {
          ...(params.conversationSteps ? { conversationSteps: params.conversationSteps } : {}),
          ...(params.phase === 'critic' && params.draftReply ? { draftReply: params.draftReply } : {}),
        }
      : {}),
  };
}

function persistJob(key: CoachJobKey, storage: StorageLike | null = getBrowserStorage()) {
  if (!storage) return;
  const state = jobStates[key];
  const sKey = getStorageKey(key);
  if (state.status === 'idle') {
    try {
      storage.removeItem(sKey);
    } catch {
      // Ignore remove errors
    }
    return;
  }

  try {
    storage.setItem(sKey, JSON.stringify(state));
    if (state.payloadTruncated) {
      state.payloadTruncated = false;
    }
  } catch {
    // First try saving a slimmed checkpoint so refresh auto-resume still works.
    if (state.status === 'running' && state.checkpoint) {
      try {
        const slimState: CoachJobState = {
          ...state,
          payloadTruncated: false,
          checkpoint: buildSlimStorageCheckpoint(state.checkpoint),
        };
        storage.setItem(sKey, JSON.stringify(slimState));
        jobStates[key] = slimState;
        return;
      } catch {
        // Fall through to metadata-only fallback below.
      }
    }

    // Quota still hit — save compact metadata + steps WITHOUT large checkpoint payload so we can report honestly on refresh.
    try {
      const compact: CoachJobState = {
        ...state,
        payloadTruncated: state.status === 'running',
        checkpoint: undefined,
      };
      storage.setItem(sKey, JSON.stringify(compact));
      jobStates[key] = { ...state, payloadTruncated: state.status === 'running' };
    } catch {
      // Ignore if storage is completely unavailable
    }
  }
}

export function hydrateCoachJobsFromStorage(
  storage: StorageLike | null = getBrowserStorage()
): Record<CoachJobKey, CoachJobState> {
  if (hydratedFromStorage || !storage) return cloneSnapshot();
  hydratedFromStorage = true;

  for (const key of ['plan', 'chat', 'problem-solver'] as const) {
    try {
      const raw = storage.getItem(getStorageKey(key));
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Partial<CoachJobState>;
      if (!parsed || typeof parsed !== 'object') continue;
      const validStatuses = new Set<CoachJobStatus>(['idle', 'running', 'done', 'error', 'canceled']);
      const status: CoachJobStatus = validStatuses.has(parsed.status as CoachJobStatus)
        ? (parsed.status as CoachJobStatus)
        : 'idle';
      if (status === 'idle') continue;

      const updatedAtMs =
        typeof parsed.updatedAtMs === 'number' && Number.isFinite(parsed.updatedAtMs)
          ? parsed.updatedAtMs
          : 0;
      const tooOld = updatedAtMs > 0 && Date.now() - updatedAtMs > COACH_JOB_MAX_AGE_MS;

      if (status === 'running' && tooOld) {
        jobStates[key] = {
          ...makeIdleJob(key),
          ...parsed,
          key,
          status: 'error',
          error: 'Previous task expired after 30 minutes of inactivity. Please start it again.',
          checkpoint: undefined,
        };
        persistJob(key, storage);
        continue;
      }

      jobStates[key] = {
        ...makeIdleJob(key),
        ...parsed,
        key,
        label: getJobLabel(key),
        status,
        steps: Array.isArray(parsed.steps) ? parsed.steps : [],
        requestCount: typeof parsed.requestCount === 'number' ? parsed.requestCount : 0,
        maxRequests:
          typeof parsed.maxRequests === 'number' && parsed.maxRequests > 0
            ? parsed.maxRequests
            : key === 'plan'
              ? COACH_PLAN_MAX_SPLIT_REQUESTS
              : COACH_CHAT_MAX_SPLIT_REQUESTS,
        resumeAttempts: typeof parsed.resumeAttempts === 'number' ? parsed.resumeAttempts : 0,
      };
    } catch {
      // Ignore malformed stored job record
    }
  }
  return cloneSnapshot();
}

export function getCoachJobsSnapshot(): Record<CoachJobKey, CoachJobState> {
  if (!hydratedFromStorage) {
    hydrateCoachJobsFromStorage();
  }
  return cloneSnapshot();
}

export function subscribeCoachJobs(listener: Listener): () => void {
  if (!hydratedFromStorage) {
    hydrateCoachJobsFromStorage();
  }
  listeners.add(listener);
  listener(cloneSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function registerPlanCommitCallback(
  cb: (summary: MistakeCoachSummary, job: CoachJobState) => void
): () => void {
  planCommitCallbacks.add(cb);
  return () => {
    planCommitCallbacks.delete(cb);
  };
}

export function registerChatCommitCallback(
  cb: (key: 'chat' | 'problem-solver', msg: MistakeCoachChatMessage, job: CoachJobState) => void
): () => void {
  chatCommitCallbacks.add(cb);
  return () => {
    chatCommitCallbacks.delete(cb);
  };
}

function updateJob(key: CoachJobKey, patch: Partial<CoachJobState>) {
  const prev = jobStates[key];
  const now = Date.now();
  jobStates[key] = {
    ...prev,
    ...patch,
    updatedAtMs: now,
    elapsedMs:
      patch.elapsedMs !== undefined
        ? patch.elapsedMs
        : prev.startedAtMs > 0
          ? Math.max(0, now - prev.startedAtMs)
          : prev.elapsedMs,
  };
  persistJob(key);
  notifyListeners();
}

/** Updates elapsed timer on heartbeat ticks without re-serializing large checkpoints to localStorage. */
function updateJobElapsedOnly(key: CoachJobKey, elapsedMs: number) {
  const prev = jobStates[key];
  if (prev.status !== 'running') return;
  jobStates[key] = {
    ...prev,
    updatedAtMs: Date.now(),
    elapsedMs: Math.max(prev.elapsedMs, elapsedMs),
  };
  notifyListeners();
}

function formatClientNetworkError(err: unknown): string {
  if (!err) return '';
  if (err instanceof Error) {
    const label = [err.name, err.message].filter(Boolean).join(': ').trim();
    return label.replace(/\s+/g, ' ').slice(0, 220);
  }
  return String(err).replace(/\s+/g, ' ').trim().slice(0, 220);
}

/** Marks any still-running step as failed when a stream terminates unexpectedly so the timeline stays honest. */
function finalizeRunningStepsOnError(
  steps: ReadonlyArray<CoachAgentStep>,
  reason: string,
  elapsedFallbackMs: number,
  nowMs: number = Date.now()
): CoachAgentStep[] {
  let changed = false;
  const cleanReason = reason.replace(/\s+/g, ' ').trim().slice(0, 180);
  const next = steps.map((step) => {
    if (step.status !== 'running') return step;
    changed = true;
    const rawDelta = step.startedAtMs > 0 ? nowMs - step.startedAtMs : 0;
    const durationMs =
      rawDelta > 0
        ? Math.max(1, elapsedFallbackMs > 0 ? Math.min(rawDelta, elapsedFallbackMs) : rawDelta)
        : Math.max(1, elapsedFallbackMs || step.durationMs || 1);
    const detailParts = [step.detail, cleanReason].filter(Boolean);
    return {
      ...step,
      status: 'failed' as const,
      durationMs,
      detail: detailParts.join(' · ').slice(0, 300),
    };
  });
  return changed ? next : steps.slice();
}

function clearActiveTimer(key: CoachJobKey) {
  const id = activeTimeouts[key];
  if (id !== undefined) {
    clearTimeout(id);
    delete activeTimeouts[key];
  }
}

function makeStepAbortSignal(key: CoachJobKey): AbortSignal {
  clearActiveTimer(key);
  const controller = new AbortController();
  activeControllers[key] = controller;
  activeTimeouts[key] = setTimeout(() => {
    controller.abort();
  }, COACH_AGENT_CLIENT_TIMEOUT_MS);
  return controller.signal;
}

function commitChatMessageToStorage(
  threadStorageKey: string,
  message: MistakeCoachChatMessage
) {
  const storage = getBrowserStorage();
  if (!storage) return;
  try {
    const raw = storage.getItem(threadStorageKey);
    const existing = raw ? sanitizeMistakeCoachChatMessages(JSON.parse(raw)) : [];
    if (existing.some((m) => m.id === message.id)) return;
    const next = sanitizeMistakeCoachChatMessages([...existing, message]);
    storage.setItem(threadStorageKey, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

function removeUserMessageFromStorage(threadStorageKey: string, userMsgId: string) {
  const storage = getBrowserStorage();
  if (!storage) return;
  try {
    const raw = storage.getItem(threadStorageKey);
    if (!raw) return;
    const existing = sanitizeMistakeCoachChatMessages(JSON.parse(raw));
    const filtered = existing.filter((m) => m.id !== userMsgId);
    storage.setItem(threadStorageKey, JSON.stringify(filtered));
  } catch {
    // Ignore storage errors
  }
}

export function shouldAutoResumeJob(
  state: CoachJobState,
  nowMs: number = Date.now()
): { resume: boolean; reason?: string } {
  if (state.status !== 'running') return { resume: false };
  if (state.updatedAtMs > 0 && nowMs - state.updatedAtMs > COACH_JOB_MAX_AGE_MS) {
    return {
      resume: false,
      reason: 'Previous task expired after 30 minutes of inactivity. Please start it again.',
    };
  }
  if (state.resumeAttempts >= COACH_JOB_MAX_AUTO_RESUMES) {
    return {
      resume: false,
      reason: `Stopped auto-resuming after ${COACH_JOB_MAX_AUTO_RESUMES} page refreshes to prevent loops. You can restart it manually.`,
    };
  }
  if (state.requestCount >= state.maxRequests) {
    return {
      resume: false,
      reason: 'Reached the maximum number of split steps for this run. Please start a fresh request.',
    };
  }
  if (state.payloadTruncated || !state.checkpoint) {
    return {
      resume: false,
      reason:
        'Could not auto-resume after refresh because this task context was too large for browser storage. Please run it again.',
    };
  }
  return { resume: true };
}

export function cancelCoachJob(key: CoachJobKey) {
  const current = jobStates[key];
  if (current.status !== 'running') return;

  // Increment generation BEFORE aborting so late promises can never overwrite canceled state.
  activeRunGen[key] += 1;
  activeLoops[key] = false;
  clearActiveTimer(key);

  const now = Date.now();
  const canceledStep: CoachAgentStep = {
    id: `job_canceled_${now}`,
    kind: 'error',
    label: 'Canceled by user — task terminated',
    detail: 'Stopped immediately and cleared auto-resume so it will not restart on refresh.',
    status: 'failed',
    startedAtMs: now,
    durationMs: 1,
  };

  const restoreDraft =
    current.checkpoint?.kind === 'chat' ? current.checkpoint.originalUserText : undefined;
  const userMsgId =
    current.checkpoint?.kind === 'chat' ? current.checkpoint.userMsg.id : undefined;
  const threadKey =
    current.checkpoint?.kind === 'chat' ? current.checkpoint.threadStorageKey : undefined;

  if (threadKey && userMsgId) {
    removeUserMessageFromStorage(threadKey, userMsgId);
  }

  const elapsed = Math.max(0, now - (current.startedAtMs || now));
  const finalizedSteps = finalizeRunningStepsOnError(
    current.steps,
    'Stopped by user before completion',
    elapsed,
    now
  );

  // Persist canceled state BEFORE aborting the network socket.
  updateJob(key, {
    status: 'canceled',
    error: 'Stopped and canceled. Click Generate or Send whenever you are ready to run again.',
    steps: mergeAgentSteps(finalizedSteps, [canceledStep]),
    elapsedMs: elapsed,
    checkpoint: undefined,
    payloadTruncated: false,
    ...(restoreDraft ? { restoreDraftText: restoreDraft } : {}),
  });

  const controller = activeControllers[key];
  delete activeControllers[key];
  try {
    controller?.abort();
  } catch {
    // Ignore abort errors
  }
}

export function dismissCoachJob(key: CoachJobKey) {
  if (jobStates[key].status === 'running') return;
  jobStates[key] = makeIdleJob(key);
  persistJob(key);
  notifyListeners();
}

export function markCoachJobCommitted(key: CoachJobKey, jobId: string) {
  if (jobStates[key].jobId !== jobId || jobStates[key].committed) return;
  updateJob(key, { committed: true });
}

type PlanApiResponse = {
  status?: 'done' | 'needs_critic';
  summary?: Partial<MistakeCoachSummary>;
  modelUsed?: string;
  elapsedMs?: number;
  error?: string;
};

type ChatApiResponse = {
  nextAction?: 'continue_hop' | 'wrap' | 'critic' | 'done';
  nextHopIndex?: number;
  conversationSteps?: Array<Record<string, unknown>>;
  seenTraceKeys?: string[];
  evidenceLedger?: string[];
  activeThinkingLevel?: 'medium' | 'high' | 'xhigh';
  draftReply?: string;
  draftCleanReply?: string;
  draftActions?: CoachActionProposal[];
  reply?: string;
  actions?: CoachActionProposal[];
  clarifyingCheck?: CoachClarifyingCheck;
  autoSkills?: MistakeCoachSkillId[];
  error?: string;
  depth?: CoachReasoningDepth;
  modelUsed?: string;
  toolsUsed?: MistakeCoachChatToolTrace[];
  elapsedMs?: number;
  agentSteps?: CoachAgentStep[];
};

async function runPlanJobLoop(
  gen: number,
  getAuthToken: () => Promise<string | null>
): Promise<void> {
  const key: CoachJobKey = 'plan';
  if (activeLoops[key]) return;
  activeLoops[key] = true;

  const isStale = () => activeRunGen[key] !== gen || jobStates[key].status !== 'running';

  try {
    const token = await getAuthToken();
    if (isStale()) return;

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const initialJob = jobStates[key];
    const cp = initialJob.checkpoint;
    if (!cp || cp.kind !== 'plan') {
      updateJob(key, {
        status: 'error',
        error: 'Plan checkpoint was missing. Please start a fresh analysis.',
        checkpoint: undefined,
      });
      return;
    }

    let accumulatedSteps = initialJob.steps.slice();
    let finalSummaryRaw: Partial<MistakeCoachSummary> | undefined = cp.draftSummary;
    let finalModelUsed = cp.draftModelUsed ?? initialJob.modelUsed;
    let currentPhase: 'draft' | 'critic' = cp.phase;
    let reqCount = initialJob.requestCount;
    const runStart = initialJob.startedAtMs || Date.now();

    const callPlanPhase = async (extra: Record<string, unknown>) => {
      reqCount += 1;
      updateJob(key, { requestCount: reqCount });
      const signal = makeStepAbortSignal(key);
      const res = await fetch('/api/mistake-coach', {
        method: 'POST',
        headers,
        signal,
        body: JSON.stringify({ ...cp.baseBody, ...extra }),
      });
      const outcome = await consumeCoachResponse<PlanApiResponse>(res, {
        onStep: (_step, batchSteps) => {
          if (isStale()) return;
          updateJob(key, {
            steps: mergeAgentSteps(accumulatedSteps, batchSteps),
            elapsedMs: Date.now() - runStart,
          });
        },
        onHeartbeat: () => {
          if (isStale()) return;
          updateJobElapsedOnly(key, Date.now() - runStart);
        },
      });
      if (isStale()) return null;
      accumulatedSteps = mergeAgentSteps(accumulatedSteps, outcome.steps);
      updateJob(key, { steps: accumulatedSteps, elapsedMs: Date.now() - runStart });
      return outcome;
    };

    if (currentPhase === 'draft' || !finalSummaryRaw) {
      const draftOutcome = await callPlanPhase({ phase: 'draft' });
      if (!draftOutcome || isStale()) return;

      const draftData = draftOutcome.data;
      if (draftData?.modelUsed) {
        finalModelUsed = draftData.modelUsed;
        updateJob(key, { modelUsed: finalModelUsed });
      }

      if (!draftOutcome.ok || !draftData?.summary) {
        const failMsg =
          draftOutcome.error ||
          draftData?.error ||
          'Could not generate your analysis right now. Please try again.';
        const elapsed = Date.now() - runStart;
        updateJob(key, {
          status: 'error',
          error: failMsg,
          steps: finalizeRunningStepsOnError(accumulatedSteps, failMsg, elapsed),
          elapsedMs: elapsed,
          checkpoint: undefined,
        });
        return;
      }

      finalSummaryRaw = draftData.summary;
      if (draftData.status === 'needs_critic') {
        currentPhase = 'critic';
        updateJob(key, {
          checkpoint: {
            ...cp,
            phase: 'critic',
            draftSummary: finalSummaryRaw,
            ...(finalModelUsed ? { draftModelUsed: finalModelUsed } : {}),
          },
        });
      } else {
        currentPhase = 'draft'; // Done after draft
      }
    }

    if (currentPhase === 'critic' && finalSummaryRaw) {
      try {
        const criticOutcome = await callPlanPhase({
          phase: 'critic',
          draftSummary: finalSummaryRaw,
          ...(finalModelUsed ? { draftModelUsed: finalModelUsed } : {}),
        });
        if (!criticOutcome || isStale()) return;

        if (criticOutcome.ok && criticOutcome.data?.summary) {
          finalSummaryRaw = criticOutcome.data.summary;
          if (criticOutcome.data.modelUsed) {
            finalModelUsed = criticOutcome.data.modelUsed;
          }
        } else {
          const failDetail =
            criticOutcome.error ||
            criticOutcome.data?.error ||
            'The critic step did not return an updated plan, so your validated draft was kept.';
          accumulatedSteps = mergeAgentSteps(accumulatedSteps, [
            {
              id: 'ultra_plan_critic',
              kind: 'error',
              label:
                criticOutcome.status && criticOutcome.status >= 400
                  ? `Ultra Critic failed (HTTP ${criticOutcome.status}) — kept verified draft plan`
                  : 'Ultra Critic failed — kept verified draft plan',
              detail: failDetail,
              status: 'failed',
              startedAtMs: Date.now(),
              durationMs: 1,
              ...(criticOutcome.status && criticOutcome.status >= 400
                ? { errorCode: criticOutcome.status }
                : {}),
            },
          ]);
          updateJob(key, { steps: accumulatedSteps });
        }
      } catch (criticErr) {
        if (isStale()) return;
        const isTimeout = criticErr instanceof Error && criticErr.name === 'AbortError';
        const failDetail = isTimeout
          ? 'Ultra Critic timed out waiting for a response, so your validated draft was kept.'
          : criticErr instanceof Error && criticErr.message
            ? criticErr.message
            : 'Network error during Ultra Critic pass — your validated draft was kept.';
        accumulatedSteps = mergeAgentSteps(accumulatedSteps, [
          {
            id: 'ultra_plan_critic',
            kind: 'error',
            label: isTimeout
              ? 'Ultra Critic timed out — kept verified draft plan'
              : 'Ultra Critic failed — kept verified draft plan',
            detail: failDetail,
            status: 'failed',
            startedAtMs: Date.now(),
            durationMs: 1,
          },
        ]);
        updateJob(key, { steps: accumulatedSteps });
      }
    }

    if (isStale()) return;
    if (!finalSummaryRaw) {
      updateJob(key, {
        status: 'error',
        error: 'The analysis came back incomplete. Please try generating again.',
        checkpoint: undefined,
      });
      return;
    }

    const now = Date.now();
    const id = `mcs_${now}_${Math.random().toString(36).slice(2, 8)}`;
    const clean = sanitizeMistakeCoachSummary(
      {
        ...finalSummaryRaw,
        id,
        createdAtMs: now,
        updatedAtMs: now,
      },
      id,
      now
    );

    if (!clean) {
      updateJob(key, {
        status: 'error',
        error: 'The analysis came back incomplete. Please try generating again.',
        checkpoint: undefined,
      });
      return;
    }

    const finishedJob: CoachJobState = {
      ...jobStates[key],
      status: 'done',
      elapsedMs: Date.now() - runStart,
      modelUsed: finalModelUsed,
      steps: accumulatedSteps,
      planResult: clean,
      error: null,
      checkpoint: undefined,
      committed: false,
      payloadTruncated: false,
    };
    jobStates[key] = finishedJob;
    persistJob(key);
    notifyListeners();

    // Commit immediately to app state even if user is on a different tab.
    planCommitCallbacks.forEach((cb) => {
      try {
        cb(clean, finishedJob);
      } catch {
        // Ignore callback errors
      }
    });
  } catch (err) {
    if (isStale()) return;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const rawDetail = formatClientNetworkError(err);
    const msg = isAbort
      ? 'A single analysis step hit the 5-minute client limit. Check the steps above, then try Quick Read mode or retry.'
      : rawDetail
        ? `Connection dropped during analysis (${rawDetail}). Check the steps above and try again.`
        : 'Could not reach the analysis service. Check your connection and try again.';
    const elapsed = Math.max(0, Date.now() - (jobStates[key].startedAtMs || Date.now()));
    updateJob(key, {
      status: 'error',
      error: msg,
      steps: finalizeRunningStepsOnError(jobStates[key].steps, msg, elapsed),
      elapsedMs: elapsed,
      checkpoint: undefined,
      payloadTruncated: false,
    });
  } finally {
    if (activeRunGen[key] === gen) {
      clearActiveTimer(key);
      delete activeControllers[key];
      activeLoops[key] = false;
    }
  }
}

async function runChatJobLoop(
  key: 'chat' | 'problem-solver',
  gen: number,
  getAuthToken: () => Promise<string | null>
): Promise<void> {
  if (activeLoops[key]) return;
  activeLoops[key] = true;

  const isStale = () => activeRunGen[key] !== gen || jobStates[key].status !== 'running';

  try {
    const token = await getAuthToken();
    if (isStale()) return;

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const initialJob = jobStates[key];
    const cp = initialJob.checkpoint;
    if (!cp || cp.kind !== 'chat') {
      updateJob(key, {
        status: 'error',
        error: 'Conversation checkpoint was missing. Please resend your message.',
        checkpoint: undefined,
      });
      return;
    }

    let phase: 'step' | 'wrap' | 'critic' = cp.phase;
    let hopIndex = cp.hopIndex;
    let conversationSteps = cp.conversationSteps;
    let toolsUsed = cp.toolsUsed.slice();
    let seenTraceKeys = cp.seenTraceKeys.slice();
    let evidenceLedger = cp.evidenceLedger.slice();
    let activeThinkingLevel = cp.activeThinkingLevel;
    let draftReply = cp.draftReply;
    let draftCleanReply = cp.draftCleanReply;
    let draftActions = cp.draftActions.slice();
    let draftClarifyingCheck = cp.draftClarifyingCheck;
    let draftAutoSkills = cp.draftAutoSkills ? cp.draftAutoSkills.slice() : undefined;
    let lastModelLabel = cp.lastModelLabel;
    let accumulatedSteps = initialJob.steps.slice();
    let reqCount = initialJob.requestCount;
    const runStart = initialJob.startedAtMs || cp.userMsg.createdAtMs || Date.now();
    let finalPayload: ChatApiResponse | null = null;

    while (reqCount < COACH_CHAT_MAX_SPLIT_REQUESTS) {
      if (isStale()) return;
      reqCount += 1;
      phase = resolveNextSplitPhaseForBudget(
        phase,
        reqCount,
        COACH_CHAT_MAX_SPLIT_REQUESTS,
        Boolean(conversationSteps && conversationSteps.length > 0)
      );

      const saveCheckpoint = () => {
        updateJob(key, {
          requestCount: reqCount,
          modelUsed: lastModelLabel || undefined,
          steps: accumulatedSteps,
          elapsedMs: Date.now() - runStart,
          checkpoint: {
            ...cp,
            phase,
            hopIndex,
            conversationSteps,
            toolsUsed,
            seenTraceKeys,
            evidenceLedger,
            activeThinkingLevel,
            draftReply,
            draftCleanReply,
            draftActions,
            ...(draftClarifyingCheck ? { draftClarifyingCheck } : {}),
            ...(draftAutoSkills && draftAutoSkills.length > 0 ? { draftAutoSkills } : {}),
            lastModelLabel,
          },
        });
      };

      saveCheckpoint();
      const signal = makeStepAbortSignal(key);
      const requestBody = buildSplitChatRequestBody({
        baseBody: cp.baseBody,
        phase,
        hopIndex,
        activeThinkingLevel,
        lastModelLabel,
        toolsUsed,
        seenTraceKeys,
        evidenceLedger,
        conversationSteps,
        draftReply,
      });

      let outcome;
      try {
        const res = await fetch('/api/mistake-coach/chat', {
          method: 'POST',
          headers,
          signal,
          body: JSON.stringify(requestBody),
        });
        outcome = await consumeCoachResponse<ChatApiResponse>(res, {
          onStep: (_step, batchSteps) => {
            if (isStale()) return;
            updateJob(key, {
              steps: mergeAgentSteps(accumulatedSteps, batchSteps),
              elapsedMs: Date.now() - runStart,
            });
          },
          onHeartbeat: () => {
            if (isStale()) return;
            updateJobElapsedOnly(key, Date.now() - runStart);
          },
        });
      } catch (stepErr) {
        if (isStale()) return;
        if (phase === 'critic' && draftReply.trim()) {
          const isTimeout = stepErr instanceof Error && stepErr.name === 'AbortError';
          const failDetail = isTimeout
            ? 'Ultra Critic timed out waiting for a response, so your verified draft reply was kept.'
            : stepErr instanceof Error && stepErr.message
              ? stepErr.message
              : 'Network error during Ultra Critic pass — your verified draft reply was kept.';
          accumulatedSteps = mergeAgentSteps(accumulatedSteps, [
            {
              id: 'ultra_critic',
              kind: 'error',
              label: isTimeout
                ? 'Ultra Critic timed out — kept verified draft reply'
                : 'Ultra Critic failed — kept verified draft reply',
              detail: failDetail,
              status: 'failed',
              startedAtMs: Date.now(),
              durationMs: 1,
            },
          ]);
          finalPayload = {
            nextAction: 'done',
            reply: draftCleanReply || draftReply,
            actions: draftActions,
            ...(draftClarifyingCheck ? { clarifyingCheck: draftClarifyingCheck } : {}),
            ...(draftAutoSkills && draftAutoSkills.length > 0 ? { autoSkills: draftAutoSkills } : {}),
            depth: cp.depth,
            modelUsed: lastModelLabel,
            toolsUsed,
            agentSteps: accumulatedSteps,
          };
          break;
        }
        throw stepErr;
      }

      if (isStale()) return;
      accumulatedSteps = mergeAgentSteps(accumulatedSteps, outcome.steps);
      updateJob(key, { steps: accumulatedSteps, elapsedMs: Date.now() - runStart });

      const data = outcome.data;
      if (!outcome.ok || !data) {
        if (phase === 'critic' && draftReply.trim()) {
          const failDetail =
            outcome.error ||
            data?.error ||
            'The critic step did not return an updated reply, so your verified draft reply was kept.';
          accumulatedSteps = mergeAgentSteps(accumulatedSteps, [
            {
              id: 'ultra_critic',
              kind: 'error',
              label:
                outcome.status && outcome.status >= 400
                  ? `Ultra Critic failed (HTTP ${outcome.status}) — kept verified draft reply`
                  : 'Ultra Critic failed — kept verified draft reply',
              detail: failDetail,
              status: 'failed',
              startedAtMs: Date.now(),
              durationMs: 1,
              ...(outcome.status && outcome.status >= 400 ? { errorCode: outcome.status } : {}),
            },
          ]);
          finalPayload = {
            nextAction: 'done',
            reply: draftCleanReply || draftReply,
            actions: draftActions,
            ...(draftClarifyingCheck ? { clarifyingCheck: draftClarifyingCheck } : {}),
            ...(draftAutoSkills && draftAutoSkills.length > 0 ? { autoSkills: draftAutoSkills } : {}),
            depth: cp.depth,
            modelUsed: lastModelLabel,
            toolsUsed,
            agentSteps: accumulatedSteps,
          };
          break;
        }

        const failMsg =
          outcome.error || data?.error || 'Could not get a reply right now. Please try again.';
        const elapsed = Date.now() - runStart;
        removeUserMessageFromStorage(cp.threadStorageKey, cp.userMsg.id);
        updateJob(key, {
          status: 'error',
          error: failMsg,
          steps: finalizeRunningStepsOnError(accumulatedSteps, failMsg, elapsed),
          elapsedMs: elapsed,
          restoreDraftText: cp.originalUserText,
          checkpoint: undefined,
          payloadTruncated: false,
        });
        return;
      }

      if (data.activeThinkingLevel) activeThinkingLevel = data.activeThinkingLevel;
      if (typeof data.modelUsed === 'string' && data.modelUsed) lastModelLabel = data.modelUsed;
      if (Array.isArray(data.toolsUsed)) toolsUsed = data.toolsUsed;
      if (Array.isArray(data.seenTraceKeys)) seenTraceKeys = data.seenTraceKeys;
      if (Array.isArray(data.evidenceLedger)) evidenceLedger = data.evidenceLedger;

      if (data.nextAction === 'continue_hop' && Array.isArray(data.conversationSteps)) {
        phase = 'step';
        hopIndex = typeof data.nextHopIndex === 'number' ? data.nextHopIndex : hopIndex + 1;
        conversationSteps = data.conversationSteps;
        saveCheckpoint();
        continue;
      }

      if (data.nextAction === 'wrap' && Array.isArray(data.conversationSteps)) {
        phase = 'wrap';
        conversationSteps = data.conversationSteps;
        saveCheckpoint();
        continue;
      }

      if (
        data.nextAction === 'critic' &&
        typeof data.draftReply === 'string' &&
        data.draftReply.trim()
      ) {
        phase = 'critic';
        draftReply = data.draftReply;
        draftCleanReply =
          typeof data.draftCleanReply === 'string' && data.draftCleanReply.trim()
            ? data.draftCleanReply
            : data.draftReply;
        draftActions = Array.isArray(data.draftActions) ? data.draftActions : [];
        draftClarifyingCheck = data.clarifyingCheck;
        draftAutoSkills =
          Array.isArray(data.autoSkills) && data.autoSkills.length > 0
            ? data.autoSkills.slice()
            : undefined;
        conversationSteps = undefined;
        saveCheckpoint();
        continue;
      }

      finalPayload = data;
      break;
    }

    if (isStale()) return;
    const finalElapsed = Date.now() - runStart;
    if (!finalPayload?.reply) {
      removeUserMessageFromStorage(cp.threadStorageKey, cp.userMsg.id);
      updateJob(key, {
        status: 'error',
        error: 'The coach stopped before finishing a reply. Check the steps above and resend.',
        steps: accumulatedSteps,
        restoreDraftText: cp.originalUserText,
        checkpoint: undefined,
        payloadTruncated: false,
      });
      return;
    }

    const now = Date.now();
    const assistantMsg: MistakeCoachChatMessage = {
      id: `mcc_${now}_${Math.random().toString(36).slice(2, 7)}`,
      role: 'assistant',
      text: finalPayload.reply,
      language: cp.language,
      viaVoice: false,
      createdAtMs: now,
      depth: finalPayload.depth ?? cp.depth,
      ...(typeof finalPayload.modelUsed === 'string'
        ? { modelUsed: finalPayload.modelUsed }
        : lastModelLabel
          ? { modelUsed: lastModelLabel }
          : {}),
      toolsUsed: Array.isArray(finalPayload.toolsUsed) ? finalPayload.toolsUsed : toolsUsed,
      ...(Array.isArray(finalPayload.actions) && finalPayload.actions.length > 0
        ? { actions: finalPayload.actions }
        : {}),
      ...(finalPayload.clarifyingCheck ? { clarifyingCheck: finalPayload.clarifyingCheck } : {}),
      ...(Array.isArray(finalPayload.autoSkills) && finalPayload.autoSkills.length > 0
        ? { autoSkills: finalPayload.autoSkills }
        : {}),
      agentSteps:
        accumulatedSteps.length > 0
          ? accumulatedSteps
          : Array.isArray(finalPayload.agentSteps)
            ? finalPayload.agentSteps
            : [],
      elapsedMs: finalElapsed,
    };

    // Always persist straight to the thread storage even if the user switched tabs or closed the panel!
    commitChatMessageToStorage(cp.threadStorageKey, assistantMsg);

    const finishedJob: CoachJobState = {
      ...jobStates[key],
      status: 'done',
      elapsedMs: finalElapsed,
      modelUsed: assistantMsg.modelUsed,
      steps: accumulatedSteps,
      chatResult: assistantMsg,
      error: null,
      checkpoint: undefined,
      committed: false,
      payloadTruncated: false,
    };
    jobStates[key] = finishedJob;
    persistJob(key);
    notifyListeners();

    chatCommitCallbacks.forEach((cb) => {
      try {
        cb(key, assistantMsg, finishedJob);
      } catch {
        // Ignore callback errors
      }
    });
  } catch (err) {
    if (isStale()) return;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const rawDetail = formatClientNetworkError(err);
    const cp = jobStates[key].checkpoint;
    if (cp?.kind === 'chat') {
      removeUserMessageFromStorage(cp.threadStorageKey, cp.userMsg.id);
    }
    const msg = isAbort
      ? 'A single coach step hit the 5-minute client limit. Check the steps above, then try Fast mode or resend.'
      : rawDetail
        ? `Connection dropped while waiting for a reply (${rawDetail}). Check the steps above and try again.`
        : 'Could not connect right now. Check your internet and try again.';
    const elapsed = Math.max(0, Date.now() - (jobStates[key].startedAtMs || Date.now()));
    updateJob(key, {
      status: 'error',
      error: msg,
      steps: finalizeRunningStepsOnError(jobStates[key].steps, msg, elapsed),
      elapsedMs: elapsed,
      restoreDraftText: cp?.kind === 'chat' ? cp.originalUserText : undefined,
      checkpoint: undefined,
      payloadTruncated: false,
    });
  } finally {
    if (activeRunGen[key] === gen) {
      clearActiveTimer(key);
      delete activeControllers[key];
      activeLoops[key] = false;
    }
  }
}

export function startCoachPlanJob(
  baseBody: Record<string, unknown>,
  getAuthToken: () => Promise<string | null>
): string {
  // Cancel any stale running plan job cleanly first.
  if (jobStates.plan.status === 'running') {
    cancelCoachJob('plan');
  }
  const gen = ++activeRunGen.plan;
  const now = Date.now();
  const jobId = makeJobId('plan');
  jobStates.plan = {
    key: 'plan',
    jobId,
    label: getJobLabel('plan'),
    status: 'running',
    startedAtMs: now,
    updatedAtMs: now,
    elapsedMs: 0,
    steps: [],
    requestCount: 0,
    maxRequests: COACH_PLAN_MAX_SPLIT_REQUESTS,
    resumeAttempts: 0,
    committed: false,
    dismissed: false,
    checkpoint: {
      kind: 'plan',
      baseBody,
      phase: 'draft',
    },
  };
  persistJob('plan');
  notifyListeners();
  void runPlanJobLoop(gen, getAuthToken);
  return jobId;
}

export function startCoachChatJob(
  key: 'chat' | 'problem-solver',
  params: {
    threadId?: string;
    baseBody: Record<string, unknown>;
    userMsg: MistakeCoachChatMessage;
    originalUserText: string;
    language: MistakeCoachLanguage;
    depth: CoachReasoningDepth;
  },
  getAuthToken: () => Promise<string | null>
): string {
  if (jobStates[key].status === 'running') {
    cancelCoachJob(key);
  }
  const threadStorageKey = COACH_THREAD_STORAGE_KEYS[key];
  commitChatMessageToStorage(threadStorageKey, params.userMsg);

  const gen = ++activeRunGen[key];
  const now = params.userMsg.createdAtMs || Date.now();
  const jobId = makeJobId(key);
  jobStates[key] = {
    key,
    jobId,
    ...(params.threadId ? { threadId: params.threadId } : {}),
    label: getJobLabel(key),
    status: 'running',
    startedAtMs: now,
    updatedAtMs: now,
    elapsedMs: 0,
    steps: [],
    requestCount: 0,
    maxRequests: COACH_CHAT_MAX_SPLIT_REQUESTS,
    resumeAttempts: 0,
    committed: false,
    dismissed: false,
    checkpoint: {
      kind: 'chat',
      ...(params.threadId ? { threadId: params.threadId } : {}),
      threadStorageKey,
      originalUserText: params.originalUserText,
      userMsg: params.userMsg,
      language: params.language,
      depth: params.depth,
      baseBody: params.baseBody,
      phase: 'step',
      hopIndex: 0,
      toolsUsed: [],
      seenTraceKeys: [],
      evidenceLedger: [],
      draftReply: '',
      draftCleanReply: '',
      draftActions: [],
      lastModelLabel: '',
    },
  };
  persistJob(key);
  notifyListeners();
  void runChatJobLoop(key, gen, getAuthToken);
  return jobId;
}

/**
 * Called once after app hydration/refresh. Safely resumes any in-progress
 * background AI task from its exact saved split-step checkpoint without loops.
 */
export function resumePendingCoachJobs(getAuthToken: () => Promise<string | null>): void {
  if (resumeAttempted) return;
  resumeAttempted = true;
  if (!hydratedFromStorage) {
    hydrateCoachJobsFromStorage();
  }

  for (const key of ['plan', 'chat', 'problem-solver'] as const) {
    if (activeLoops[key]) continue;
    const state = jobStates[key];
    if (state.status !== 'running') continue;

    const decision = shouldAutoResumeJob(state);
    if (!decision.resume) {
      updateJob(key, {
        status: 'error',
        error: decision.reason || 'Previous run could not be resumed after refresh.',
        checkpoint: undefined,
        payloadTruncated: false,
      });
      continue;
    }

    const cp = state.checkpoint!;
    const resumePhaseLabel =
      cp.kind === 'plan'
        ? cp.phase === 'critic'
          ? 'Ultra Critic pass'
          : 'draft plan'
        : cp.phase === 'critic'
          ? 'Ultra Critic pass'
          : cp.phase === 'wrap'
            ? 'final reply wrap-up'
            : `tool hop #${cp.hopIndex + 1}`;

    const resumeStep: CoachAgentStep = {
      id: `resumed_${state.resumeAttempts + 1}`,
      kind: 'prepare',
      label: `Resumed after refresh · Continuing from ${resumePhaseLabel}`,
      detail: `Attempt ${state.resumeAttempts + 1}/${COACH_JOB_MAX_AUTO_RESUMES} (saved progress preserved)`,
      status: 'done',
      startedAtMs: Date.now(),
      durationMs: 1,
    };

    const gen = ++activeRunGen[key];
    updateJob(key, {
      resumeAttempts: state.resumeAttempts + 1,
      steps: mergeAgentSteps(state.steps, [resumeStep]),
    });

    if (key === 'plan') {
      void runPlanJobLoop(gen, getAuthToken);
    } else {
      void runChatJobLoop(key, gen, getAuthToken);
    }
  }
}
