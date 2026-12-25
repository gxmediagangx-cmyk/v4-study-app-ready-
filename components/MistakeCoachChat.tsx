'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Brain,
  CalendarClock,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Cpu,
  History,
  Layers,
  ListPlus,
  Loader2,
  Maximize2,
  MessageSquare,
  MessageSquarePlus,
  Mic,
  Minimize2,
  Pencil,
  RotateCcw,
  SearchCheck,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  Target,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { buildClientClockContext } from '@/lib/coach-clock-and-balance';
import {
  buildCompactCoachSnapshot,
  COACH_REASONING_TIERS,
  getCoachReasoningTier,
  sanitizeCoachReasoningDepth,
  type CoachReasoningDepth,
} from '@/lib/coach-intelligence';
import {
  MISTAKE_COACH_SKILL_CATEGORIES,
  MISTAKE_COACH_SKILLS,
} from '@/lib/mistake-coach-skills';
import {
  countCoachMemoryItems,
  createEmptyCoachMemory,
  loadLocalCoachMemory,
  saveLocalCoachMemory,
  type CoachActionKind,
  type CoachActionProposal,
  type CoachMemory,
} from '@/lib/coach-memory';
import {
  getQuickSendChips,
  getQuickSendHeader,
  type CoachQuickIntent,
} from '@/lib/coach-voice-intent';
import { CoachMemoryPanel } from './CoachMemoryPanel';
import {
  DEFAULT_MISTAKE_PERSPECTIVE,
  DEFAULT_PROBLEM_SOLVER_SKILLS,
  sanitizeMistakeCoachChatMessages,
  sanitizeMistakeCoachSkills,
  sanitizeMistakePerspective,
  type MistakeCoachChatMessage,
  type MistakeCoachChatToolTrace,
  type MistakeCoachLanguage,
  type MistakeCoachMode,
  type MistakeCoachSkillId,
  type MistakeCoachSummary,
  type MistakeCoachWorkspace,
  type MistakeEntry,
  type MistakePerspectiveMode,
  type RuvoCodexSnapshot,
} from '@/lib/daily-tracker';
import {
  MISTAKE_CATEGORIES,
  type MistakeCategoryId,
} from '@/lib/mistakes-domain';
import {
  MIC_DISTANCE_OPTIONS,
  useFarFieldDictation,
  type MicDistanceMode,
} from '@/hooks/useFarFieldDictation';
import { type CoachAgentStep } from '@/lib/coach-agent-stream';
import {
  cancelCoachJob,
  dismissCoachJob,
  markCoachJobCommitted,
  registerChatCommitCallback,
  startCoachChatJob,
  subscribeCoachJobs,
  type CoachJobState,
} from '@/lib/coach-background-jobs';
import { CoachAgentProgress } from './CoachAgentProgress';
import { ProblemSolverControls } from './ProblemSolverControls';
import { BilingualText } from './BilingualText';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import {
  buildThreadFromMessages,
  filterThreadsByWorkspace,
  formatChatThreadTimestamp,
  loadLocalActiveChatThreadId,
  loadLocalCoachChatThreads,
  makeCoachChatThreadId,
  removeCoachChatThread,
  saveLocalActiveChatThreadId,
  saveLocalCoachChatThreads,
  upsertCoachChatThread,
  type MistakeCoachChatThread,
} from '@/lib/coach-chat-history';

const CHAT_STORAGE_KEY = 'ruvo_mistake_coach_chat_v1';
const SOLVER_STORAGE_KEY = 'ruvo_mistake_coach_solver_v1';
const MIC_DISTANCE_STORAGE_KEY = 'ruvo_mistake_coach_mic_distance_v1';
const DEPTH_STORAGE_KEY = 'ruvo_mistake_coach_depth_v1';
const SOLVER_DEPTH_STORAGE_KEY = 'ruvo_mistake_coach_solver_depth_v1';
const SOLVER_PERSPECTIVE_STORAGE_KEY = 'ruvo_mistake_coach_solver_perspective_v1';
const SOLVER_SKILLS_STORAGE_KEY = 'ruvo_mistake_coach_solver_skills_v1';
const CHAT_SKILLS_STORAGE_KEY = 'ruvo_mistake_coach_chat_skills_v1';

function getDepthIcon(tierId: CoachReasoningDepth) {
  switch (tierId) {
    case 'fast':
      return Zap;
    case 'high':
      return Brain;
    case 'xhigh':
      return Cpu;
    case 'ultra':
      return Sparkles;
  }
}

export interface MistakeCoachChatProps {
  workspace?: MistakeCoachWorkspace;
  mistakes: MistakeEntry[];
  activeSummary: MistakeCoachSummary | null;
  todayDateKey: string;
  language: MistakeCoachLanguage;
  mode: MistakeCoachMode;
  getAuthToken: () => Promise<string | null>;
  getCoachSnapshot?: () => RuvoCodexSnapshot;
  onApplyAction?: (action: CoachActionProposal) => void | Promise<void>;
  memory?: CoachMemory;
  onChangeMemory?: (next: CoachMemory) => void;
  cloudSyncEnabled?: boolean;
  threads?: MistakeCoachChatThread[];
  onSaveThread?: (thread: MistakeCoachChatThread) => void;
  onDeleteThread?: (threadId: string) => void;
}

function getActionMeta(kind: CoachActionKind): {
  label: string;
  applyLabel: string;
  Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  toneClass: string;
} {
  switch (kind) {
    case 'add_study_task':
      return {
        label: 'Study Task',
        applyLabel: 'Add Task',
        Icon: ListPlus,
        toneClass: 'text-violet-600 dark:text-violet-400',
      };
    case 'log_mistake':
      return {
        label: 'Mistake Log',
        applyLabel: 'Log Mistake',
        Icon: ShieldAlert,
        toneClass: 'text-amber-600 dark:text-amber-400',
      };
    case 'add_backlog_job':
      return {
        label: 'Backlog Item',
        applyLabel: 'Add to Backlog',
        Icon: Layers,
        toneClass: 'text-sky-600 dark:text-sky-400',
      };
    case 'save_memory_rule':
      return {
        label: 'Coach Memory Rule',
        applyLabel: 'Save Rule',
        Icon: BookMarked,
        toneClass: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'add_memory_promise':
      return {
        label: 'Promise',
        applyLabel: 'Track Promise',
        Icon: Target,
        toneClass: 'text-rose-600 dark:text-rose-400',
      };
    case 'resolve_mistake':
      return {
        label: 'Resolve Mistake',
        applyLabel: 'Mark Resolved',
        Icon: CheckCircle2,
        toneClass: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'complete_memory_promise':
      return {
        label: 'Promise Check-In',
        applyLabel: 'Mark Done',
        Icon: CheckCheck,
        toneClass: 'text-teal-600 dark:text-teal-400',
      };
    case 'update_schedule_override':
      return {
        label: 'Schedule Change (1 Day)',
        applyLabel: 'Apply Change',
        Icon: CalendarClock,
        toneClass: 'text-amber-600 dark:text-amber-400',
      };
  }
}

function getNowMs(): number {
  return Date.now();
}

function createChatMessage(
  role: 'user' | 'assistant',
  text: string,
  language: MistakeCoachLanguage,
  viaVoice = false,
  extras?: {
    depth?: CoachReasoningDepth;
    modelUsed?: string;
    toolsUsed?: MistakeCoachChatToolTrace[];
    actions?: CoachActionProposal[];
    agentSteps?: CoachAgentStep[];
    elapsedMs?: number;
  }
): MistakeCoachChatMessage {
  const now = Date.now();
  const suffix = Math.random().toString(36).slice(2, 6);
  return {
    id: `${role === 'user' ? 'u' : 'a'}_${now}_${suffix}`,
    role,
    text,
    createdAtMs: now,
    language,
    ...(viaVoice ? { viaVoice: true } : {}),
    ...(extras?.depth ? { depth: extras.depth } : {}),
    ...(extras?.modelUsed ? { modelUsed: extras.modelUsed } : {}),
    ...(extras?.toolsUsed && extras.toolsUsed.length > 0 ? { toolsUsed: extras.toolsUsed } : {}),
    ...(extras?.actions && extras.actions.length > 0 ? { actions: extras.actions } : {}),
    ...(extras?.agentSteps && extras.agentSteps.length > 0 ? { agentSteps: extras.agentSteps } : {}),
    ...(typeof extras?.elapsedMs === 'number' && extras.elapsedMs >= 0
      ? { elapsedMs: extras.elapsedMs }
      : {}),
  };
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getStarterPrompts(
  language: MistakeCoachLanguage,
  workspace: MistakeCoachWorkspace
): string[] {
  if (workspace === 'problem-solver') {
    if (language === 'ar') {
      return [
        'أنا واقف في درس صعب ومش فاهمه — أسيبه وأبص على الحل دلوقتي ولا أعافر فيه أكتر؟ فكر معايا من الناحيتين.',
        'خطتي بتبوظ كل يوم لنفس السبب — إيه الحل الحقيقي؟ وهل في "غلطة" قديمة ممكن تكون هي الحل الصح النهارده؟',
        'وقتي ضيق النهارده وعندي حاجتين مهمين عكس بعض — رتبلي الاختيارات بالمميزات والعيوب.',
      ];
    }
    if (language === 'both') {
      return [
        'I’m stuck on a tough lesson — should I peek at the solution now or keep pushing? Weigh both sides, including when a past mistake might actually be the smart move here.',
        'My plan keeps breaking for the same reason — help me rethink the real cause, not just repeat an old rule. / خطتي بتبوظ كل يوم لنفس السبب.',
        'I have limited time today and two competing priorities — lay out my options, trade-offs, and best move.',
      ];
    }
    return [
      'I’m stuck on a tough lesson — should I peek at the solution now or keep pushing? Weigh both sides, including when a past mistake might actually be the smart move here.',
      'My plan keeps breaking for the same reason — help me rethink the real cause instead of just repeating an old rule.',
      'I have limited time today and two competing priorities — lay out my options, trade-offs, and best move.',
    ];
  }

  if (language === 'ar') {
    return [
      'على حسب الوقت دلوقتي، إيه أخلصه النهارده وإيه أأجله لبكرة وبأي ترتيب؟',
      'إيه أكتر غلطة بتتكرر معايا وازاي أوقفها النهارده؟',
      'أنا زهقت ومش قادر أبدأ — أديني ديدلاين قصير وخطوة صغيرة دلوقتي.',
    ];
  }
  if (language === 'both') {
    return [
      'Based on the time right now, what should stay today vs. move to tomorrow, and in what order? / إيه أخلصه النهارده وإيه أأجله لبكرة؟',
      'What mistake keeps repeating most, and how do I stop it today? / إيه أكتر غلطة بتتكرر معايا؟',
      'I feel bored and stuck — give me short deadlines and 1 tiny step to start.',
    ];
  }
  return [
    'Based on the time right now, what should stay today vs. move to tomorrow, and in what order?',
    'What mistake keeps repeating most, and how do I stop it today?',
    'I feel bored and stuck — give me short deadlines and 1 tiny step to start.',
  ];
}

export function MistakeCoachChat({
  workspace = 'chat',
  mistakes,
  activeSummary,
  todayDateKey,
  language,
  mode,
  getAuthToken,
  getCoachSnapshot,
  onApplyAction,
  memory: externalMemory,
  onChangeMemory,
  cloudSyncEnabled = false,
  threads: externalThreads,
  onSaveThread,
  onDeleteThread,
}: MistakeCoachChatProps) {
  const isProblemSolver = workspace === 'problem-solver';
  const jobKey: 'chat' | 'problem-solver' = isProblemSolver ? 'problem-solver' : 'chat';
  const threadStorageKey = isProblemSolver ? SOLVER_STORAGE_KEY : CHAT_STORAGE_KEY;
  const depthStorageKey = isProblemSolver ? SOLVER_DEPTH_STORAGE_KEY : DEPTH_STORAGE_KEY;

  const [messages, setMessages] = useState<MistakeCoachChatMessage[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [activeThreadId, setActiveThreadId] = useState<string>(() =>
    makeCoachChatThreadId(workspace)
  );
  const [localFallbackThreads, setLocalFallbackThreads] = useState<MistakeCoachChatThread[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastFailedRequest, setLastFailedRequest] = useState<{
    text: string;
    viaVoice: boolean;
    intent?: CoachQuickIntent;
  } | null>(null);
  const [liveSteps, setLiveSteps] = useState<CoachAgentStep[]>([]);
  const [liveStartedAtMs, setLiveStartedAtMs] = useState<number | null>(null);
  const [liveElapsedMs, setLiveElapsedMs] = useState(0);
  const [failedRunSteps, setFailedRunSteps] = useState<CoachAgentStep[]>([]);
  const [failedRunElapsedMs, setFailedRunElapsedMs] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedTracesId, setExpandedTracesId] = useState<string | null>(null);
  const [depth, setDepth] = useState<CoachReasoningDepth>(isProblemSolver ? 'high' : 'fast');
  const [perspective, setPerspective] = useState<MistakePerspectiveMode>(
    DEFAULT_MISTAKE_PERSPECTIVE
  );
  const [solverSkills, setSolverSkills] = useState<MistakeCoachSkillId[]>([
    ...DEFAULT_PROBLEM_SOLVER_SKILLS,
  ]);
  const [solverSkillsOpen, setSolverSkillsOpen] = useState(false);
  const [chatSkills, setChatSkills] = useState<MistakeCoachSkillId[]>([]);
  const [chatSkillsOpen, setChatSkillsOpen] = useState(false);
  const [localFallbackMemory, setLocalFallbackMemory] = useState<CoachMemory>(() =>
    createEmptyCoachMemory()
  );
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [distanceMode, setDistanceMode] = useState<MicDistanceMode>('far');
  const [autoSendVoice, setAutoSendVoice] = useState(false);
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [applyingIds, setApplyingIds] = useState<Record<string, boolean>>({});
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});
  const [editingActionKey, setEditingActionKey] = useState<string | null>(null);
  const [actionDraft, setActionDraft] = useState<CoachActionProposal | null>(null);
  const applyingRef = useRef<Set<string>>(new Set());
  const lastInputWasVoiceRef = useRef(false);
  const lastIntentRef = useRef<CoachQuickIntent | undefined>(undefined);
  const restoredJobIdRef = useRef('');
  const pendingUserMsgIdRef = useRef<string | null>(null);
  const activeThreadIdRef = useRef<string>(activeThreadId);
  const activeThreadCreatedAtRef = useRef<number>(0);
  const lastSavedSignatureRef = useRef<string>('');
  const explicitNewChatRef = useRef(false);
  const initialCloudAdoptedRef = useRef(false);

  useEffect(() => {
    activeThreadIdRef.current = activeThreadId;
  }, [activeThreadId]);
  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const draftRef = useRef('');
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useLayoutEffect(() => {
    const pending = pendingSelectionRef.current;
    if (!pending) return;
    pendingSelectionRef.current = null;
    const el = textareaRef.current;
    if (!el || document.activeElement !== el) return;
    const len = el.value.length;
    const start = Math.max(0, Math.min(len, pending.start));
    const end = Math.max(start, Math.min(len, pending.end));
    try {
      el.setSelectionRange(start, end);
    } catch {
      // Ignore selection range errors on unsupported inputs
    }
  }, [draft]);

  const memory = externalMemory ?? localFallbackMemory;
  const allThreads = externalThreads ?? localFallbackThreads;
  const workspaceThreads = useMemo(
    () => filterThreadsByWorkspace(allThreads, workspace),
    [allThreads, workspace]
  );

  const persistThreadRecord = React.useCallback(
    (thread: MistakeCoachChatThread) => {
      if (onSaveThread) {
        onSaveThread(thread);
      } else {
        setLocalFallbackThreads((prev) => {
          const next = upsertCoachChatThread(prev, thread);
          saveLocalCoachChatThreads(next);
          return next;
        });
      }
    },
    [onSaveThread]
  );

  const removeThreadRecord = React.useCallback(
    (threadId: string) => {
      if (onDeleteThread) {
        onDeleteThread(threadId);
      } else {
        setLocalFallbackThreads((prev) => {
          const next = removeCoachChatThread(prev, threadId);
          saveLocalCoachChatThreads(next);
          return next;
        });
      }
    },
    [onDeleteThread]
  );

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const localThreadsList = !externalThreads ? loadLocalCoachChatThreads() : [];
        if (!externalThreads) {
          setLocalFallbackThreads(localThreadsList);
        }
        const effectiveThreads = filterThreadsByWorkspace(
          externalThreads ?? localThreadsList,
          workspace
        );

        const savedActiveId = loadLocalActiveChatThreadId(workspace);
        const rawChat = window.localStorage.getItem(threadStorageKey);
        const parsedRawChat = rawChat
          ? sanitizeMistakeCoachChatMessages(JSON.parse(rawChat))
          : [];

        if (parsedRawChat.length > 0) {
          const resolvedId = savedActiveId || makeCoachChatThreadId(workspace);
          const matched = effectiveThreads.find((t) => t.id === resolvedId);
          activeThreadCreatedAtRef.current =
            matched?.createdAtMs ?? parsedRawChat[0]?.createdAtMs ?? Date.now();
          setActiveThreadId(resolvedId);
          saveLocalActiveChatThreadId(workspace, resolvedId);
          // Only mark already-saved if the exact message set is already inside effectiveThreads
          if (matched && matched.messages.length >= parsedRawChat.length) {
            lastSavedSignatureRef.current = `${resolvedId}:${JSON.stringify(parsedRawChat)}`;
          }
          setMessages(parsedRawChat);
        } else if (savedActiveId) {
          const matched = effectiveThreads.find((t) => t.id === savedActiveId);
          if (matched) {
            activeThreadCreatedAtRef.current = matched.createdAtMs;
            lastSavedSignatureRef.current = `${matched.id}:${JSON.stringify(matched.messages)}`;
            setActiveThreadId(matched.id);
            setMessages(matched.messages);
            window.localStorage.setItem(threadStorageKey, JSON.stringify(matched.messages));
          } else {
            setActiveThreadId(savedActiveId);
          }
        } else if (effectiveThreads.length > 0) {
          const latest = effectiveThreads[0];
          activeThreadCreatedAtRef.current = latest.createdAtMs;
          lastSavedSignatureRef.current = `${latest.id}:${JSON.stringify(latest.messages)}`;
          setActiveThreadId(latest.id);
          saveLocalActiveChatThreadId(workspace, latest.id);
          setMessages(latest.messages);
          window.localStorage.setItem(threadStorageKey, JSON.stringify(latest.messages));
        }

        const rawDist = window.localStorage.getItem(MIC_DISTANCE_STORAGE_KEY);
        if (rawDist === 'normal' || rawDist === 'far' || rawDist === 'very_far') {
          setDistanceMode(rawDist);
        }
        const rawDepth = window.localStorage.getItem(depthStorageKey);
        if (rawDepth) {
          setDepth(sanitizeCoachReasoningDepth(rawDepth));
        }
        if (isProblemSolver) {
          const rawPerspective = window.localStorage.getItem(SOLVER_PERSPECTIVE_STORAGE_KEY);
          if (rawPerspective) {
            setPerspective(sanitizeMistakePerspective(rawPerspective));
          }
          const rawSkills = window.localStorage.getItem(SOLVER_SKILLS_STORAGE_KEY);
          if (rawSkills) {
            const parsedSkills = JSON.parse(rawSkills);
            if (Array.isArray(parsedSkills) && parsedSkills.length > 0) {
              setSolverSkills(sanitizeMistakeCoachSkills(parsedSkills));
            }
          }
        } else {
          const rawChatSkills = window.localStorage.getItem(CHAT_SKILLS_STORAGE_KEY);
          if (rawChatSkills) {
            const parsedSkills = JSON.parse(rawChatSkills);
            if (Array.isArray(parsedSkills) && parsedSkills.length > 0) {
              setChatSkills(sanitizeMistakeCoachSkills(parsedSkills));
            }
          }
        }
        if (!externalMemory) {
          setLocalFallbackMemory(loadLocalCoachMemory());
        }
      } catch {
        // Ignore storage errors
      }
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, [externalMemory, externalThreads, threadStorageKey, depthStorageKey, isProblemSolver, workspace]);

  // If cloud threads arrive asynchronously after initial hydration while view is empty,
  // auto-load the saved/most recent conversation unless user explicitly started a fresh chat.
  useEffect(() => {
    if (!hydrated || initialCloudAdoptedRef.current || explicitNewChatRef.current) return;
    if (messages.length > 0 || sending || draftRef.current.trim().length > 0) return;
    if (workspaceThreads.length === 0) return;

    const savedActiveId = loadLocalActiveChatThreadId(workspace);
    const target =
      (savedActiveId ? workspaceThreads.find((t) => t.id === savedActiveId) : undefined) ??
      workspaceThreads[0];
    if (!target) return;

    let cancelled = false;
    initialCloudAdoptedRef.current = true;
    queueMicrotask(() => {
      if (cancelled) return;
      activeThreadCreatedAtRef.current = target.createdAtMs;
      lastSavedSignatureRef.current = `${target.id}:${JSON.stringify(target.messages)}`;
      setActiveThreadId(target.id);
      saveLocalActiveChatThreadId(workspace, target.id);
      setMessages(target.messages);
      try {
        window.localStorage.setItem(threadStorageKey, JSON.stringify(target.messages));
      } catch {
        // Ignore storage errors
      }
    });
    return () => {
      cancelled = true;
    };
  }, [hydrated, messages.length, sending, threadStorageKey, workspace, workspaceThreads]);

  const handleUpdateMemory = (next: CoachMemory) => {
    if (onChangeMemory) {
      onChangeMemory(next);
    } else {
      setLocalFallbackMemory(next);
      saveLocalCoachMemory(next);
    }
  };

  const memoryCount = useMemo(() => countCoachMemoryItems(memory), [memory]);

  const startEditingAction = (msgId: string, action: CoachActionProposal) => {
    const key = `${msgId}:${action.id}`;
    if (editingActionKey === key) {
      setEditingActionKey(null);
      setActionDraft(null);
      return;
    }
    setEditingActionKey(key);
    setActionDraft({ ...action });
    setActionErrors((prev) => {
      if (!prev[key]) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };

  const handleApplyProposal = async (msgId: string, rawAction: CoachActionProposal) => {
    const key = `${msgId}:${rawAction.id}`;
    if (rawAction.applied || applyingRef.current.has(key)) return;

    const actionToApply =
      editingActionKey === key && actionDraft
        ? { ...rawAction, ...actionDraft, title: actionDraft.title.trim() || rawAction.title }
        : rawAction;

    if (!actionToApply.title.trim()) {
      setActionErrors((prev) => ({ ...prev, [key]: 'Please enter a short title first.' }));
      return;
    }

    applyingRef.current.add(key);
    setApplyingIds((prev) => ({ ...prev, [key]: true }));
    setActionErrors((prev) => {
      if (!prev[key]) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });

    try {
      if (actionToApply.kind === 'save_memory_rule') {
        const next: CoachMemory = {
          ...memory,
          rulesThatWorked: [
            ...memory.rulesThatWorked,
            {
              id: `rule_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
              text: actionToApply.title,
              createdAtMs: Date.now(),
            },
          ],
          updatedAtMs: Date.now(),
        };
        handleUpdateMemory(next);
      } else if (actionToApply.kind === 'add_memory_promise') {
        const next: CoachMemory = {
          ...memory,
          activePromises: [
            ...memory.activePromises,
            {
              id: `prom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
              text: actionToApply.title,
              ...(actionToApply.targetDateKey ? { targetDateKey: actionToApply.targetDateKey } : {}),
              done: false,
              createdAtMs: Date.now(),
            },
          ],
          updatedAtMs: Date.now(),
        };
        handleUpdateMemory(next);
      } else if (actionToApply.kind === 'complete_memory_promise') {
        const needle = actionToApply.title.trim().toLowerCase();
        const match =
          (actionToApply.targetId
            ? memory.activePromises.find((p) => p.id === actionToApply.targetId && !p.done)
            : undefined) ??
          memory.activePromises.find(
            (p) =>
              !p.done &&
              (p.text.toLowerCase().includes(needle) || needle.includes(p.text.toLowerCase()))
          );
        if (!match) {
          throw new Error('Could not find that open promise in Coach Memory.');
        }
        const next: CoachMemory = {
          ...memory,
          activePromises: memory.activePromises.map((p) =>
            p.id === match.id ? { ...p, done: true } : p
          ),
          updatedAtMs: Date.now(),
        };
        handleUpdateMemory(next);
      } else if (onApplyAction) {
        await onApplyAction(actionToApply);
      } else {
        return;
      }

      if (editingActionKey === key) {
        setEditingActionKey(null);
        setActionDraft(null);
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id !== msgId || !m.actions
            ? m
            : {
                ...m,
                actions: m.actions.map((a) =>
                  a.id === rawAction.id
                    ? { ...actionToApply, applied: true, dismissed: false }
                    : a
                ),
              }
        )
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Could not save this right now. Please try again.';
      setActionErrors((prev) => ({ ...prev, [key]: msg }));
    } finally {
      applyingRef.current.delete(key);
      setApplyingIds((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }
  };

  const handleDismissProposal = (msgId: string, actionId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id !== msgId || !m.actions
          ? m
          : {
              ...m,
              actions: m.actions.map((a) =>
                a.id === actionId ? { ...a, dismissed: true } : a
              ),
            }
      )
    );
  };

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(threadStorageKey, JSON.stringify(messages));
    } catch {
      // Ignore quota errors
    }
    if (messages.length === 0) return;

    const sig = `${activeThreadId}:${JSON.stringify(messages)}`;
    if (sig === lastSavedSignatureRef.current) return;
    lastSavedSignatureRef.current = sig;

    const built = buildThreadFromMessages({
      id: activeThreadId,
      workspace,
      messages,
      existingCreatedAtMs: activeThreadCreatedAtRef.current || undefined,
    });
    if (built) {
      activeThreadCreatedAtRef.current = built.createdAtMs;
      saveLocalActiveChatThreadId(workspace, built.id);
      persistThreadRecord(built);
    }
  }, [messages, hydrated, threadStorageKey, activeThreadId, workspace, persistThreadRecord]);

  useEffect(() => {
    if (messages.length > 0 || sending) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length, sending]);

  // Subscribe to persistent background Chat / Problem Solver job (survives tab switches & refreshes).
  useEffect(() => {
    const matchesCurrentThread = (job: CoachJobState) => {
      const jobThreadId =
        job.threadId ?? (job.checkpoint?.kind === 'chat' ? job.checkpoint.threadId : undefined);
      return !jobThreadId || jobThreadId === activeThreadIdRef.current;
    };

    const syncJob = (job: CoachJobState) => {
      if (job.status === 'idle') {
        setSending(false);
        return;
      }
      if (job.status === 'running') {
        setSending(true);
        setChatError(null);
        setLastFailedRequest(null);
        setFailedRunSteps([]);
        setFailedRunElapsedMs(0);
        setLiveSteps(job.steps);
        setLiveStartedAtMs(job.startedAtMs || null);
        setLiveElapsedMs(job.elapsedMs);
        // Ensure the user's message stays visible in its originating thread even right after refresh.
        if (job.checkpoint?.kind === 'chat' && matchesCurrentThread(job)) {
          const pendingUserMsg = job.checkpoint.userMsg;
          pendingUserMsgIdRef.current = pendingUserMsg.id;
          setMessages((prev) =>
            prev.some((m) => m.id === pendingUserMsg.id)
              ? prev
              : sanitizeMistakeCoachChatMessages([...prev, pendingUserMsg])
          );
        }
      } else if (job.status === 'done') {
        pendingUserMsgIdRef.current = null;
        setSending(false);
        setChatError(null);
        setLastFailedRequest(null);
        setFailedRunSteps([]);
        setFailedRunElapsedMs(0);
        const resultMsg = job.chatResult;
        if (resultMsg && matchesCurrentThread(job)) {
          setMessages((prev) =>
            prev.some((m) => m.id === resultMsg.id)
              ? prev
              : sanitizeMistakeCoachChatMessages([...prev, resultMsg])
          );
          if (!job.committed) {
            markCoachJobCommitted(jobKey, job.jobId);
          }
        }
      } else if (job.status === 'error' || job.status === 'canceled') {
        const rolledBackId = pendingUserMsgIdRef.current;
        pendingUserMsgIdRef.current = null;
        if (rolledBackId && matchesCurrentThread(job)) {
          setMessages((prev) =>
            prev.some((m) => m.id === rolledBackId)
              ? prev.filter((m) => m.id !== rolledBackId)
              : prev
          );
        }
        setSending(false);
        setFailedRunSteps(job.steps);
        setFailedRunElapsedMs(job.elapsedMs);
        setChatError(
          job.error ||
            (job.status === 'canceled'
              ? 'Stopped and canceled. Your message is back in the box whenever you want to send it.'
              : 'Could not get a reply right now. Please try again.')
        );
        if (job.restoreDraftText) {
          setLastFailedRequest({
            text: job.restoreDraftText,
            viaVoice: false,
            intent: lastIntentRef.current,
          });
        }
        if (job.restoreDraftText && restoredJobIdRef.current !== job.jobId) {
          restoredJobIdRef.current = job.jobId;
          if (!draftRef.current.trim()) {
            draftRef.current = job.restoreDraftText;
            setDraft(job.restoreDraftText);
          }
        }
      }
    };

    const unsub = subscribeCoachJobs((snapshot) => {
      syncJob(snapshot[jobKey]);
    });
    const unsubCommit = registerChatCommitCallback((key, msg, job) => {
      if (key !== jobKey || !matchesCurrentThread(job)) return;
      setMessages((prev) =>
        prev.some((m) => m.id === msg.id)
          ? prev
          : sanitizeMistakeCoachChatMessages([...prev, msg])
      );
      if (!job.committed) {
        markCoachJobCommitted(jobKey, job.jobId);
      }
    });
    return () => {
      unsub();
      unsubCommit();
    };
  }, [jobKey]);

  const handleStopSending = () => {
    cancelCoachJob(jobKey);
  };

  const sendMessage = (
    rawText: string,
    viaVoice = false,
    intent?: CoachQuickIntent
  ) => {
    const clean = rawText.trim();
    if (!clean || sending) return;

    setChatError(null);
    setLastFailedRequest(null);
    setFailedRunSteps([]);
    setFailedRunElapsedMs(0);
    lastIntentRef.current = intent;
    const userMsg = createChatMessage('user', clean, language, viaVoice);

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    draftRef.current = '';
    setDraft('');
    lastInputWasVoiceRef.current = false;

    const snapshotPayload = getCoachSnapshot
      ? buildCompactCoachSnapshot(getCoachSnapshot())
      : undefined;

    const pastThreads = allThreads
      .filter((t) => t.id !== activeThreadId && t.messages.length > 0)
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0))
      .slice(0, 20)
      .map((t) => ({
        id: t.id,
        workspace: t.workspace,
        title: t.title.slice(0, 160),
        messageCount: t.messageCount,
        updatedAtMs: t.updatedAtMs,
        messages: t.messages.slice(-10).map((m) => ({
          role: m.role,
          text: m.text.slice(0, 400),
          createdAtMs: m.createdAtMs,
        })),
      }));

    const baseBody = {
      stream: true,
      splitStep: true,
      workspace,
      messages: nextHistory,
      ...(snapshotPayload ? { snapshot: snapshotPayload } : { mistakes }),
      activeSummary,
      todayDateKey,
      language,
      mode,
      depth,
      ...(isProblemSolver
        ? {
            perspective,
            activeSkills: solverSkills,
          }
        : chatSkills.length > 0
          ? { activeSkills: chatSkills }
          : {}),
      memory,
      clientClock: buildClientClockContext(new Date(), memory.targetBedtime),
      ...(pastThreads.length > 0 ? { pastThreads } : {}),
      ...(intent ? { intent } : {}),
    };

    startCoachChatJob(
      jobKey,
      {
        threadId: activeThreadId,
        baseBody,
        userMsg,
        originalUserText: clean,
        language,
        depth,
      },
      getAuthToken
    );
  };

  const dictation = useFarFieldDictation({
    languageHint: language,
    distanceMode,
    getAuthToken,
    getInitialDraft: () => {
      const el = textareaRef.current;
      const focused = el !== null && document.activeElement === el;
      return {
        text: draftRef.current,
        selectionStart: focused ? el.selectionStart : undefined,
        selectionEnd: focused ? el.selectionEnd : undefined,
      };
    },
    getSelection: () => {
      const el = textareaRef.current;
      if (!el || document.activeElement !== el) return undefined;
      return { start: el.selectionStart, end: el.selectionEnd };
    },
    onLiveDraftChange: (nextDraft, selectionStart, selectionEnd) => {
      lastInputWasVoiceRef.current = true;
      draftRef.current = nextDraft;
      if (typeof selectionStart === 'number' && typeof selectionEnd === 'number') {
        pendingSelectionRef.current = { start: selectionStart, end: selectionEnd };
      }
      setDraft(nextDraft);
    },
    onLiveComplete: (finalDraft, startedFromEmpty) => {
      lastInputWasVoiceRef.current = true;
      if (autoSendVoice && startedFromEmpty && finalDraft.trim()) {
        void sendMessage(finalDraft, true);
      }
    },
    onTranscript: (text) => {
      if (autoSendVoice && !draftRef.current.trim()) {
        void sendMessage(text, true);
      } else {
        lastInputWasVoiceRef.current = true;
        const next = draftRef.current.trim() ? `${draftRef.current.trim()} ${text}` : text;
        draftRef.current = next;
        setDraft(next);
        textareaRef.current?.focus();
      }
    },
  });

  const handleSelectDistance = (next: MicDistanceMode) => {
    setDistanceMode(next);
    try {
      window.localStorage.setItem(MIC_DISTANCE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const handleSelectDepth = (next: CoachReasoningDepth) => {
    setDepth(next);
    try {
      window.localStorage.setItem(depthStorageKey, next);
    } catch {
      // Ignore storage errors
    }
  };

  const handleSelectPerspective = (next: MistakePerspectiveMode) => {
    setPerspective(next);
    try {
      window.localStorage.setItem(SOLVER_PERSPECTIVE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleSolverSkill = (skillId: MistakeCoachSkillId) => {
    setSolverSkills((prev) => {
      const next = prev.includes(skillId)
        ? prev.length <= 1
          ? prev
          : prev.filter((id) => id !== skillId)
        : [...prev, skillId];
      try {
        window.localStorage.setItem(SOLVER_SKILLS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleResetSolverSkills = () => {
    const next = [...DEFAULT_PROBLEM_SOLVER_SKILLS];
    setSolverSkills(next);
    try {
      window.localStorage.setItem(SOLVER_SKILLS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const handleSelectAllSolverSkills = () => {
    const next = MISTAKE_COACH_SKILLS.map((s) => s.id);
    setSolverSkills(next);
    try {
      window.localStorage.setItem(SOLVER_SKILLS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleChatSkill = (skillId: MistakeCoachSkillId) => {
    setChatSkills((prev) => {
      const next = prev.includes(skillId)
        ? prev.filter((id) => id !== skillId)
        : [...prev, skillId];
      try {
        if (next.length === 0) {
          window.localStorage.removeItem(CHAT_SKILLS_STORAGE_KEY);
        } else {
          window.localStorage.setItem(CHAT_SKILLS_STORAGE_KEY, JSON.stringify(next));
        }
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleSelectAllChatSkills = () => {
    const next = MISTAKE_COACH_SKILLS.map((s) => s.id);
    setChatSkills(next);
    try {
      window.localStorage.setItem(CHAT_SKILLS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const handleClearChatSkills = () => {
    setChatSkills([]);
    try {
      window.localStorage.removeItem(CHAT_SKILLS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleStartNewChat = () => {
    if (sending) return;
    explicitNewChatRef.current = true;
    const freshId = makeCoachChatThreadId(workspace);
    activeThreadCreatedAtRef.current = Date.now();
    lastSavedSignatureRef.current = `${freshId}:[]`;
    setActiveThreadId(freshId);
    saveLocalActiveChatThreadId(workspace, freshId);
    setMessages([]);
    setChatError(null);
    setFailedRunSteps([]);
    setFailedRunElapsedMs(0);
    setHistoryOpen(false);
    try {
      window.localStorage.removeItem(threadStorageKey);
    } catch {
      // Ignore storage errors
    }
  };

  const handleSelectHistoryThread = (thread: MistakeCoachChatThread) => {
    if (sending) return;
    explicitNewChatRef.current = false;
    activeThreadCreatedAtRef.current = thread.createdAtMs;
    lastSavedSignatureRef.current = `${thread.id}:${JSON.stringify(thread.messages)}`;
    setActiveThreadId(thread.id);
    saveLocalActiveChatThreadId(workspace, thread.id);
    setMessages(thread.messages);
    setChatError(null);
    setFailedRunSteps([]);
    setFailedRunElapsedMs(0);
    setHistoryOpen(false);
    try {
      window.localStorage.setItem(threadStorageKey, JSON.stringify(thread.messages));
    } catch {
      // Ignore storage errors
    }
  };

  const handleDeleteHistoryThread = (threadId: string) => {
    removeThreadRecord(threadId);
    if (threadId === activeThreadId) {
      explicitNewChatRef.current = true;
      const freshId = makeCoachChatThreadId(workspace);
      activeThreadCreatedAtRef.current = Date.now();
      lastSavedSignatureRef.current = `${freshId}:[]`;
      setActiveThreadId(freshId);
      saveLocalActiveChatThreadId(workspace, freshId);
      setMessages([]);
      setChatError(null);
      try {
        window.localStorage.removeItem(threadStorageKey);
      } catch {
        // Ignore storage errors
      }
    }
  };

  const starterPrompts = useMemo(
    () => getStarterPrompts(language, workspace),
    [language, workspace]
  );
  const selectedDistanceSpec =
    MIC_DISTANCE_OPTIONS.find((o) => o.id === distanceMode) ?? MIC_DISTANCE_OPTIONS[1];

  return (
    <div className="space-y-4">
      {/* Header + Mic distance control */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#1A2036]">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {isProblemSolver ? 'Solve a Problem' : 'Chat with your Coach'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isProblemSolver
              ? 'Think through tough problems with options, trade-offs, and your mistakes as smart clues — not strict bans.'
              : 'Type or talk in English, Arabic, or mix both in the same sentence.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="radiogroup"
            aria-label="Thinking strength"
            className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A] p-0.5"
          >
            {COACH_REASONING_TIERS.map((tier) => {
              const Icon = getDepthIcon(tier.id);
              const active = depth === tier.id;
              const activeClass =
                tier.id === 'ultra'
                  ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-sm'
                  : tier.id === 'xhigh'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : tier.id === 'high'
                      ? 'bg-violet-600 text-white shadow-sm'
                      : 'bg-white dark:bg-[#1A2138] text-slate-900 dark:text-white shadow-sm';
              return (
                <button
                  key={tier.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={sending}
                  onClick={() => handleSelectDepth(tier.id)}
                  title={tier.description}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? activeClass
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  } disabled:opacity-50`}
                >
                  <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{tier.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A] p-0.5">
            {MIC_DISTANCE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectDistance(opt.id)}
                disabled={dictation.status !== 'idle'}
                title={opt.hint}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  distanceMode === opt.id
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                } disabled:opacity-50`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {!isProblemSolver && (
            <button
              type="button"
              onClick={() => setChatSkillsOpen((prev) => !prev)}
              aria-expanded={chatSkillsOpen}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap ${
                chatSkillsOpen || chatSkills.length > 0
                  ? 'border-violet-500/50 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                  : 'border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A] text-slate-600 dark:text-slate-300 hover:border-violet-400/50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="tabular-nums">
                Skills{chatSkills.length > 0 ? ` (${chatSkills.length}/${MISTAKE_COACH_SKILLS.length})` : ''}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMemoryOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
              memoryOpen
                ? 'border-violet-500/50 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                : 'border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A] text-slate-600 dark:text-slate-300 hover:border-violet-400/50'
            }`}
          >
            <BookMarked className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Memory{memoryCount > 0 ? ` (${memoryCount})` : ''}</span>
          </button>

          <button
            type="button"
            onClick={() => setHistoryOpen((prev) => !prev)}
            aria-expanded={historyOpen}
            data-testid="coach-chat-history-btn"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap ${
              historyOpen
                ? 'border-violet-500/50 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                : 'border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A] text-slate-600 dark:text-slate-300 hover:border-violet-400/50'
            }`}
          >
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="tabular-nums">
              History{workspaceThreads.length > 0 ? ` (${workspaceThreads.length})` : ''}
            </span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              disabled={sending}
              onClick={handleStartNewChat}
              data-testid="coach-new-chat-btn"
              title="Save this chat to History and start a fresh conversation"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-violet-400/50 hover:text-violet-700 dark:hover:text-violet-300 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New chat</span>
            </button>
          )}
        </div>
      </div>

      {!isProblemSolver && chatSkillsOpen && (
        <div className="pb-3 border-b border-slate-100 dark:border-[#1A2036] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {chatSkills.length === 0
                ? 'Auto mode — select specific skills below to steer the coach.'
                : `${chatSkills.length}/${MISTAKE_COACH_SKILLS.length} thinking skills active in Chat & Voice`}
            </span>
            <div className="flex items-center gap-3">
              {chatSkills.length < MISTAKE_COACH_SKILLS.length && (
                <button
                  type="button"
                  disabled={sending}
                  onClick={handleSelectAllChatSkills}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-600 dark:text-violet-400 hover:underline disabled:opacity-50"
                >
                  <Check className="w-3 h-3" aria-hidden="true" />
                  <span>Select all</span>
                </button>
              )}
              {chatSkills.length > 0 && (
                <button
                  type="button"
                  disabled={sending}
                  onClick={handleClearChatSkills}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400 hover:underline disabled:opacity-50"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Auto (mode default)</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {MISTAKE_COACH_SKILL_CATEGORIES.map((category) => {
              const items = MISTAKE_COACH_SKILLS.filter((s) => s.category === category.id);
              if (items.length === 0) return null;
              return (
                <div key={category.id} className="space-y-1.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {category.label}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2">
                    {items.map((skill) => {
                      const checked = chatSkills.includes(skill.id);
                      return (
                        <button
                          key={skill.id}
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          disabled={sending}
                          onClick={() => handleToggleChatSkill(skill.id)}
                          className={`text-left px-3 py-2 rounded-lg border transition-colors disabled:opacity-50 ${
                            checked
                              ? 'border-violet-500/60 bg-violet-500/[0.08] dark:bg-violet-500/[0.12] text-slate-900 dark:text-white'
                              : 'border-slate-200 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#0B0F1A] text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-[#323C5C]'
                          }`}
                        >
                          <p className="text-[11px] font-semibold leading-snug">{skill.label}</p>
                          <p className="mt-0.5 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                            {skill.shortDescription}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {isProblemSolver && (
        <ProblemSolverControls
          perspective={perspective}
          onChangePerspective={handleSelectPerspective}
          activeSkills={solverSkills}
          onToggleSkill={handleToggleSolverSkill}
          onSelectAllSkills={handleSelectAllSolverSkills}
          onResetSkills={handleResetSolverSkills}
          skillsOpen={solverSkillsOpen}
          onToggleSkillsOpen={() => setSolverSkillsOpen((prev) => !prev)}
          disabled={sending}
        />
      )}

      {memoryOpen && (
        <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-[#1E243B]">
          <CoachMemoryPanel
            memory={memory}
            todayDateKey={todayDateKey}
            cloudSyncEnabled={cloudSyncEnabled}
            onChangeMemory={handleUpdateMemory}
            onClose={() => setMemoryOpen(false)}
          />
        </div>
      )}

      {historyOpen && (
        <section
          aria-label="Conversation history"
          data-testid="coach-chat-history-panel"
          className="rounded-xl border border-slate-200 dark:border-[#1E243B] bg-slate-50/70 dark:bg-[#0B0F1A] p-3.5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-[#1E243B]">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" aria-hidden="true" />
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                {isProblemSolver ? 'Past Problem-Solving Chats' : 'Chat History'}
              </h4>
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                ({workspaceThreads.length})
              </span>
            </div>
            <div className="flex items-center gap-2">
              {messages.length > 0 && (
                <button
                  type="button"
                  disabled={sending}
                  onClick={handleStartNewChat}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold transition-colors disabled:opacity-50"
                >
                  <MessageSquarePlus className="w-3 h-3" aria-hidden="true" />
                  <span>New chat</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                aria-label="Close history panel"
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-[#171E34] transition-colors"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {workspaceThreads.length === 0 ? (
            <p className="py-3 text-xs text-slate-500 dark:text-slate-400">
              No saved chats yet. Your conversations are automatically saved here after you send a message.
            </p>
          ) : (
            <ul className="max-h-64 overflow-y-auto divide-y divide-slate-200/70 dark:divide-[#1A2036]">
              {workspaceThreads.map((thread) => {
                const isActiveThread = thread.id === activeThreadId && messages.length > 0;
                return (
                  <li
                    key={thread.id}
                    className={`flex items-center justify-between gap-2.5 py-2 px-2 rounded-lg transition-colors ${
                      isActiveThread
                        ? 'bg-violet-500/[0.08] dark:bg-violet-500/[0.12]'
                        : 'hover:bg-white dark:hover:bg-[#12172A]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => handleSelectHistoryThread(thread)}
                      className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 rounded disabled:opacity-50"
                    >
                      <BilingualText
                        variant="compact"
                        text={thread.title}
                        className={`text-xs font-medium ${
                          isActiveThread
                            ? 'text-violet-700 dark:text-violet-300'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      />
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                          {formatChatThreadTimestamp(thread.updatedAtMs)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {thread.messageCount} {thread.messageCount === 1 ? 'message' : 'messages'}
                        </span>
                        {isActiveThread && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-violet-600 dark:text-violet-400">
                              Open
                            </span>
                          </>
                        )}
                      </p>
                    </button>
                    <ConfirmDeleteButton
                      onConfirm={() => handleDeleteHistoryThread(thread.id)}
                      ariaLabel={`Delete conversation ${thread.title}`}
                      confirmLabel="Delete"
                      compact
                      className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-md transition-colors shrink-0"
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Messages area */}
      <div className="min-h-[220px] max-h-[420px] overflow-y-auto space-y-3 pr-1">
        {messages.length === 0 ? (
          <div className="py-5 space-y-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {getCoachSnapshot
                ? `Connected to your full Ruvo data (mistakes, study plan, timers, schedule, backlog, questions, habits & saved plans). Try asking:`
                : activeSummary
                  ? `Connected to "${activeSummary.title}" and ${mistakes.length} logged ${mistakes.length === 1 ? 'mistake' : 'mistakes'}. Try asking:`
                  : `Connected to ${mistakes.length} logged ${mistakes.length === 1 ? 'mistake' : 'mistakes'}. Try asking:`}
            </p>
            <div className="flex flex-col gap-2">
              {starterPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt, false)}
                  disabled={sending}
                  className="text-left px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A] hover:border-violet-400 dark:hover:border-violet-500/60 text-xs text-slate-700 dark:text-slate-200 transition-colors"
                >
                  <BilingualText variant="compact" text={prompt} />
                </button>
              ))}
            </div>

            {workspaceThreads.length > 0 && !historyOpen && (
              <div className="pt-3 border-t border-slate-100 dark:border-[#1A2036] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Recent conversations
                  </p>
                  {workspaceThreads.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setHistoryOpen(true)}
                      className="text-[11px] font-medium text-violet-600 dark:text-violet-400 hover:underline"
                    >
                      Show all ({workspaceThreads.length})
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  {workspaceThreads.slice(0, 3).map((thread) => (
                    <button
                      key={thread.id}
                      type="button"
                      disabled={sending}
                      onClick={() => handleSelectHistoryThread(thread)}
                      className="flex items-start justify-between gap-3 px-3 py-2 rounded-lg border border-slate-200/80 dark:border-[#222943] bg-white/70 dark:bg-[#0F1526] hover:border-violet-400 dark:hover:border-violet-500/60 text-left transition-colors"
                    >
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <MessageSquare className="w-3.5 h-3.5 mt-0.5 text-violet-500 shrink-0" aria-hidden="true" />
                        <BilingualText
                          variant="compact"
                          text={thread.title}
                          className="min-w-0 flex-1 text-xs font-medium text-slate-800 dark:text-slate-200"
                        />
                      </div>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0 mt-0.5">
                        {formatChatThreadTimestamp(thread.updatedAtMs)} · {thread.messageCount}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`rounded-xl break-words ${
                    isUser
                      ? 'max-w-[90%] sm:max-w-[78%] px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed bg-violet-600 text-white'
                      : 'max-w-[95%] sm:max-w-[88%] px-4 py-3 text-[13px] sm:text-sm leading-relaxed bg-slate-100 dark:bg-[#12172A] text-slate-800 dark:text-slate-100 border border-slate-200/80 dark:border-[#222943]'
                  }`}
                >
                  {!isUser && msg.agentSteps && msg.agentSteps.length > 0 && (
                    <CoachAgentProgress
                      steps={msg.agentSteps}
                      status="done"
                      elapsedMs={msg.elapsedMs}
                      modelUsed={msg.modelUsed}
                      compact
                      className="mb-2.5 pb-2 border-b border-slate-200/70 dark:border-[#242B45]"
                    />
                  )}
                  <BilingualText
                    text={msg.text}
                    tone={isUser ? 'inverted' : 'default'}
                  />
                  <div
                    className={`mt-1.5 flex items-center gap-2 text-[10px] ${
                      isUser ? 'opacity-75 justify-end' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {msg.viaVoice && (
                      <span className="inline-flex items-center gap-0.5">
                        <Mic className="w-2.5 h-2.5" aria-hidden="true" />
                        <span>Voice</span>
                      </span>
                    )}
                    {!isUser && msg.toolsUsed && msg.toolsUsed.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTracesId((prev) => (prev === msg.id ? null : msg.id))
                        }
                        className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400 hover:underline transition-colors"
                      >
                        <SearchCheck className="w-3 h-3" aria-hidden="true" />
                        <span>What I checked ({msg.toolsUsed.length})</span>
                        {expandedTracesId === msg.id ? (
                          <ChevronUp className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-3 h-3" aria-hidden="true" />
                        )}
                      </button>
                    )}
                    {!isUser && msg.depth && msg.depth !== 'fast' && (() => {
                      const normalized = sanitizeCoachReasoningDepth(msg.depth);
                      const tier = getCoachReasoningTier(normalized);
                      const TierIcon = getDepthIcon(normalized);
                      const badgeTone =
                        normalized === 'ultra'
                          ? 'text-fuchsia-600 dark:text-fuchsia-400 font-medium'
                          : normalized === 'xhigh'
                            ? 'text-indigo-600 dark:text-indigo-400 font-medium'
                            : 'text-slate-400 dark:text-slate-500';
                      return (
                        <span className={`inline-flex items-center gap-0.5 ${badgeTone}`}>
                          <TierIcon className="w-2.5 h-2.5" aria-hidden="true" />
                          <span>{tier.shortLabel}</span>
                        </span>
                      );
                    })()}
                    {!isUser && msg.modelUsed && (
                      <span className="text-slate-400 dark:text-slate-500">
                        {msg.modelUsed}
                      </span>
                    )}
                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg.id, msg.text)}
                        className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-500" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  {!isUser &&
                    expandedTracesId === msg.id &&
                    msg.toolsUsed &&
                    msg.toolsUsed.length > 0 && (
                      <ul
                        dir="ltr"
                        className="mt-2 pt-2 border-t border-slate-200/70 dark:border-[#242B45] space-y-1 text-[11px] text-slate-600 dark:text-slate-300"
                      >
                        {msg.toolsUsed.map((trace, idx) => (
                          <li key={`${trace.name}_${idx}`} className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              {trace.label}
                            </span>
                            {trace.detail && (
                              <span className="text-slate-400 dark:text-slate-500">
                                ({trace.detail})
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  {!isUser &&
                    msg.actions &&
                    msg.actions.some((a) => !a.dismissed) && (
                      <div dir="ltr" className="mt-2.5 pt-2.5 border-t border-slate-200/70 dark:border-[#242B45] space-y-2">
                        {msg.actions
                          .filter((a) => !a.dismissed)
                          .map((action) => {
                            const meta = getActionMeta(action.kind);
                            const Icon = meta.Icon;
                            const actionKey = `${msg.id}:${action.id}`;
                            const isApplying = Boolean(applyingIds[actionKey]);
                            const actionError = actionErrors[actionKey];
                            const isEditing = editingActionKey === actionKey && actionDraft !== null;
                            const isExternal =
                              action.kind !== 'save_memory_rule' &&
                              action.kind !== 'add_memory_promise' &&
                              action.kind !== 'complete_memory_promise';
                            const canApply = !isExternal || Boolean(onApplyAction);
                            const canEdit =
                              !action.applied &&
                              canApply &&
                              (action.kind === 'add_study_task' ||
                                action.kind === 'add_backlog_job' ||
                                action.kind === 'log_mistake');
                            const appliedLabel =
                              action.kind === 'resolve_mistake'
                                ? 'Resolved'
                                : action.kind === 'complete_memory_promise'
                                  ? 'Done'
                                  : action.kind === 'update_schedule_override'
                                    ? 'Updated'
                                    : 'Added';
                            return (
                              <div
                                key={action.id}
                                className="rounded-lg border border-slate-200 dark:border-[#262E4D] bg-white dark:bg-[#0D111E] px-3 py-2 text-[11px] space-y-2"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex items-start gap-1.5">
                                      <Icon className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${meta.toneClass}`} aria-hidden={true} />
                                      <BilingualText
                                        variant="compact"
                                        text={action.title}
                                        className="font-semibold text-slate-900 dark:text-white min-w-0 flex-1"
                                      />
                                    </div>
                                    <p className="text-slate-500 dark:text-slate-400" dir="ltr">
                                      {meta.label}
                                      {action.subject ? ` · ${action.subject}` : ''}
                                      {action.plannedMinutes ? ` · ${action.plannedMinutes} min` : ''}
                                      {action.targetDateKey ? ` · ${action.targetDateKey}` : ''}
                                      {action.kind === 'update_schedule_override'
                                        ? action.cancelled
                                          ? ' · Skip this date'
                                          : action.startTime || action.endTime
                                            ? ` · ${action.startTime || '?'}${action.endTime ? `–${action.endTime}` : ''}`
                                            : ''
                                        : ''}
                                    </p>
                                    {action.summary && action.summary !== action.title && (
                                      <BilingualText
                                        variant="compact"
                                        text={action.summary}
                                        className="text-slate-500 dark:text-slate-400"
                                      />
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {action.applied ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
                                        <Check className="w-3 h-3" aria-hidden="true" />
                                        {appliedLabel}
                                      </span>
                                    ) : (
                                      <>
                                        {canEdit && (
                                          <button
                                            type="button"
                                            disabled={isApplying}
                                            onClick={() => startEditingAction(msg.id, action)}
                                            aria-label={isEditing ? 'Close edit' : 'Edit before saving'}
                                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md transition-colors disabled:opacity-50 ${
                                              isEditing
                                                ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                                                : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#171E34]'
                                            }`}
                                          >
                                            <Pencil className="w-3 h-3" aria-hidden="true" />
                                            <span>{isEditing ? 'Close' : 'Edit'}</span>
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          disabled={isApplying}
                                          onClick={() => handleDismissProposal(msg.id, action.id)}
                                          className="px-2 py-1 rounded-md text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#171E34] transition-colors disabled:opacity-50"
                                        >
                                          Skip
                                        </button>
                                        {canApply && (
                                          <button
                                            type="button"
                                            disabled={isApplying}
                                            onClick={() => void handleApplyProposal(msg.id, action)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-violet-600 hover:bg-violet-500 text-white font-semibold transition-colors disabled:opacity-60"
                                          >
                                            {isApplying && (
                                              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                                            )}
                                            <span>{isApplying ? 'Saving...' : meta.applyLabel}</span>
                                          </button>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>

                                {isEditing && actionDraft && (
                                  <div className="pt-2 border-t border-slate-100 dark:border-[#1E243B] space-y-2">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      <label className="block space-y-0.5">
                                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                          Title
                                        </span>
                                        <input
                                          type="text"
                                          dir="auto"
                                          value={actionDraft.title}
                                          onChange={(e) =>
                                            setActionDraft({ ...actionDraft, title: e.target.value })
                                          }
                                          className="w-full rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2 py-1 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                                        />
                                      </label>
                                      <label className="block space-y-0.5">
                                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                          Subject
                                        </span>
                                        <input
                                          type="text"
                                          dir="auto"
                                          value={actionDraft.subject ?? ''}
                                          onChange={(e) =>
                                            setActionDraft({
                                              ...actionDraft,
                                              subject: e.target.value || undefined,
                                            })
                                          }
                                          placeholder="General"
                                          className="w-full rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2 py-1 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                                        />
                                      </label>
                                    </div>

                                    {(action.kind === 'add_study_task' || action.kind === 'add_backlog_job') && (
                                      <label className="block space-y-0.5 sm:w-40">
                                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                          Planned minutes
                                        </span>
                                        <input
                                          type="number"
                                          min={1}
                                          max={600}
                                          value={actionDraft.plannedMinutes ?? ''}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            const num = val ? Math.round(Number(val)) : undefined;
                                            setActionDraft({
                                              ...actionDraft,
                                              plannedMinutes:
                                                num && Number.isFinite(num) && num >= 1 && num <= 600
                                                  ? num
                                                  : undefined,
                                            });
                                          }}
                                          placeholder="Optional"
                                          className="w-full rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2 py-1 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                                        />
                                      </label>
                                    )}

                                    {action.kind === 'log_mistake' && (
                                      <div className="space-y-2">
                                        <label className="block space-y-0.5 sm:w-48">
                                          <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                            Area
                                          </span>
                                          <select
                                            value={actionDraft.category ?? 'focus'}
                                            onChange={(e) =>
                                              setActionDraft({
                                                ...actionDraft,
                                                category: e.target.value as MistakeCategoryId,
                                              })
                                            }
                                            className="w-full rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2 py-1 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                                          >
                                            {MISTAKE_CATEGORIES.map((cat) => (
                                              <option key={cat.id} value={cat.id}>
                                                {cat.label}
                                              </option>
                                            ))}
                                          </select>
                                        </label>
                                        <label className="block space-y-0.5">
                                          <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                            What happened
                                          </span>
                                          <textarea
                                            rows={2}
                                            dir="auto"
                                            value={actionDraft.mistake ?? actionDraft.title}
                                            onChange={(e) =>
                                              setActionDraft({ ...actionDraft, mistake: e.target.value })
                                            }
                                            className="w-full rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2 py-1 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500 resize-none"
                                          />
                                        </label>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                          <label className="block space-y-0.5">
                                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                              Lesson
                                            </span>
                                            <input
                                              type="text"
                                              dir="auto"
                                              value={actionDraft.lesson ?? ''}
                                              onChange={(e) =>
                                                setActionDraft({ ...actionDraft, lesson: e.target.value })
                                              }
                                              className="w-full rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2 py-1 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                                            />
                                          </label>
                                          <label className="block space-y-0.5">
                                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                              How to avoid next time
                                            </span>
                                            <input
                                              type="text"
                                              dir="auto"
                                              value={actionDraft.avoidRepeat ?? ''}
                                              onChange={(e) =>
                                                setActionDraft({
                                                  ...actionDraft,
                                                  avoidRepeat: e.target.value,
                                                })
                                              }
                                              className="w-full rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2 py-1 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                                            />
                                          </label>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {actionError && (
                                  <p role="alert" className="text-[11px] text-rose-600 dark:text-rose-400">
                                    {actionError}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                      </div>
                    )}
                  {!isUser && msg.clarifyingCheck && (
                    <div
                      dir="ltr"
                      className="mt-2.5 pt-2.5 border-t border-slate-200/70 dark:border-[#242B45] space-y-2"
                    >
                      <BilingualText
                        variant="compact"
                        text={msg.clarifyingCheck.question}
                        className="text-[11px] font-semibold text-slate-800 dark:text-slate-200"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {msg.clarifyingCheck.options.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={sending}
                            onClick={() => sendMessage(opt.replyText, false)}
                            className="text-left px-3 py-1.5 rounded-lg border border-violet-500/40 bg-violet-500/[0.06] hover:bg-violet-500/[0.14] text-[11px] font-medium text-violet-800 dark:text-violet-200 transition-colors disabled:opacity-50"
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {!isUser && msg.autoSkills && msg.autoSkills.length > 0 && (
                    <p
                      dir="ltr"
                      className="mt-2 text-[10px] text-slate-400 dark:text-slate-500"
                    >
                      Auto-picked:{' '}
                      {msg.autoSkills
                        .map((id) => MISTAKE_COACH_SKILLS.find((s) => s.id === id)?.label ?? id)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex justify-start">
            <div className="w-full max-w-[92%] sm:max-w-[82%] rounded-xl px-3.5 py-2.5 bg-slate-100 dark:bg-[#12172A] border border-slate-200/80 dark:border-[#222943]">
              <CoachAgentProgress
                steps={liveSteps}
                status="running"
                startedAtMs={liveStartedAtMs}
                elapsedMs={liveElapsedMs}
                connectingLabel="Connecting to Mistake Coach..."
                onStop={handleStopSending}
                compact
              />
            </div>
          </div>
        )}
        {!sending && chatError && failedRunSteps.length > 0 && (
          <div className="flex justify-start">
            <div className="w-full max-w-[92%] sm:max-w-[82%] rounded-xl px-3.5 py-2.5 bg-rose-500/5 border border-rose-500/25">
              <CoachAgentProgress
                steps={failedRunSteps}
                status="error"
                elapsedMs={failedRunElapsedMs}
                errorSummary={chatError}
                compact
              />
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Live connecting / recording bar */}
      {dictation.status === 'connecting' && (
        <div className="p-3 rounded-xl bg-violet-500/10 border border-violet-500/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-violet-700 dark:text-violet-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
            <span>Starting live mic...</span>
          </div>
          <button
            type="button"
            onClick={dictation.cancel}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-[#141A30] hover:bg-white transition-colors"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cancel</span>
          </button>
        </div>
      )}

      {dictation.status === 'recording' && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                {dictation.mode === 'live' ? 'Live · Listening' : 'Listening'} ({selectedDistanceSpec.label} mic · {formatDuration(dictation.elapsedSec)})
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Volume2 className="w-3 h-3 text-rose-500 shrink-0" aria-hidden="true" />
                <div className="w-32 sm:w-44 h-1.5 rounded-full bg-rose-500/20 overflow-hidden">
                  <div
                    className="h-full bg-rose-500 transition-[width] duration-75"
                    style={{ width: `${Math.max(4, dictation.levelPct)}%` }}
                  />
                </div>
                {dictation.mode === 'live' && (
                  <span className="text-[11px] text-rose-700/80 dark:text-rose-200/80">
                    Edit or delete any word while speaking — your changes stay put.
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={dictation.cancel}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-[#141A30] hover:bg-white transition-colors whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={dictation.stop}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 transition-colors whitespace-nowrap"
            >
              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>{dictation.mode === 'live' ? 'Stop' : 'Stop & Write'}</span>
            </button>
          </div>
        </div>
      )}

      {dictation.status === 'transcribing' && (
        <div className="p-3 rounded-xl bg-violet-500/10 border border-violet-500/25 flex items-center gap-2 text-xs text-violet-700 dark:text-violet-300">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          <span>Writing down what you said (Arabic + English)...</span>
        </div>
      )}

      {dictation.fallbackNotice && !dictation.errorMessage && (
        <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
          <span>{dictation.fallbackNotice}</span>
          <button
            type="button"
            onClick={dictation.clearError}
            className="text-amber-600 hover:text-amber-800 dark:text-amber-300 dark:hover:text-amber-100 shrink-0"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {dictation.voiceStepStatus !== 'idle' && dictation.voiceSteps.length > 0 && (
        <CoachAgentProgress
          steps={dictation.voiceSteps}
          status={dictation.voiceStepStatus}
          startedAtMs={dictation.voiceStepStartedAtMs}
          elapsedMs={dictation.voiceStepElapsedMs}
          modelUsed={dictation.voiceStepModelUsed}
          errorSummary={dictation.voiceStepErrorSummary}
          connectingLabel="Starting microphone..."
          defaultOpen={dictation.voiceStepStatus !== 'done'}
          compact
        />
      )}

      {(dictation.errorMessage || chatError) && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 flex flex-wrap items-start gap-2 text-xs text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="flex-1 min-w-[160px]" dir="auto">
            {dictation.errorMessage || chatError}
          </span>
          {dictation.errorMessage && dictation.canRetry && (
            <button
              type="button"
              disabled={dictation.status !== 'idle' || sending}
              onClick={() => void dictation.retry()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold transition-colors disabled:opacity-50 shrink-0"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
          {!dictation.errorMessage && chatError && lastFailedRequest && (
            <button
              type="button"
              disabled={sending}
              onClick={() => {
                const target = lastFailedRequest;
                const retryText = draftRef.current.trim() || target.text;
                void sendMessage(retryText, target.viaVoice, target.intent);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold transition-colors disabled:opacity-50 shrink-0"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              dictation.clearError();
              setChatError(null);
              setLastFailedRequest(null);
              dismissCoachJob(jobKey);
            }}
            className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-200 shrink-0"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(draft, lastInputWasVoiceRef.current);
        }}
        className="space-y-2"
      >
        {draft.trim().length > 0 && dictation.status === 'idle' && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]" dir="auto">
            <span className="text-slate-400 dark:text-slate-500 mr-0.5">
              {getQuickSendHeader(language)}
            </span>
            {getQuickSendChips(language).map((chip) => (
              <button
                key={chip.id}
                type="button"
                disabled={sending}
                onClick={() =>
                  void sendMessage(draft, lastInputWasVoiceRef.current, chip.id)
                }
                className={`px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0D1322] text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-50 ${
                  chip.tone === 'amber'
                    ? 'hover:border-amber-400/60'
                    : 'hover:border-violet-400/60'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
        <div
          className={
            composerExpanded
              ? 'flex flex-col gap-2'
              : 'flex items-end gap-2'
          }
        >
          <textarea
            ref={textareaRef}
            id={`coach-composer-${jobKey}`}
            dir="auto"
            rows={composerExpanded ? 11 : 3}
            value={draft}
            onChange={(e) => {
              const nextValue = e.target.value;
              lastInputWasVoiceRef.current = dictation.status === 'recording';
              draftRef.current = nextValue;
              dictation.notifyUserEdit(nextValue, e.target.selectionStart, e.target.selectionEnd);
              setDraft(nextValue);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && dictation.status === 'idle') {
                e.preventDefault();
                void sendMessage(draft, lastInputWasVoiceRef.current);
              }
            }}
            placeholder={
              isProblemSolver
                ? language === 'ar'
                  ? 'اشرح المشكلة اللي بتواجهك أو الاختيارات اللي محتار بينها...'
                  : 'Describe the problem you are stuck on or the decision you are weighing (EN / عربي)...'
                : language === 'ar'
                  ? 'اكتب سؤالك أو اضغط الميكروفون وتكلم...'
                  : 'Ask anything or tap Talk to speak (EN / عربي)...'
            }
            className={`resize-y rounded-xl border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A] px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500/40 ${
              composerExpanded
                ? 'w-full min-h-[240px] max-h-[65vh]'
                : 'flex-1 min-h-[68px] max-h-[240px]'
            }`}
          />

          <div
            className={
              composerExpanded
                ? 'flex flex-wrap items-center justify-between gap-2'
                : 'flex items-end gap-2 shrink-0'
            }
          >
            {composerExpanded && (
              <button
                type="button"
                onClick={() => {
                  setComposerExpanded(false);
                  textareaRef.current?.focus();
                }}
                aria-expanded={true}
                aria-controls={`coach-composer-${jobKey}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#242B45] bg-slate-100 dark:bg-[#151B30] hover:border-violet-400/60 hover:text-slate-900 dark:hover:text-white text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
              >
                <Minimize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Collapse field</span>
              </button>
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => {
                  if (dictation.status === 'recording' || dictation.status === 'connecting') {
                    dictation.stop();
                  } else if (dictation.status === 'idle') {
                    void dictation.start();
                  }
                }}
                disabled={dictation.status === 'transcribing' || sending}
                title={selectedDistanceSpec.hint}
                aria-label={
                  dictation.status === 'recording' || dictation.status === 'connecting'
                    ? 'Stop voice dictation'
                    : 'Start live voice dictation'
                }
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
                  dictation.status === 'recording'
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : dictation.status === 'connecting'
                      ? 'bg-violet-600 hover:bg-violet-500 text-white'
                      : 'bg-slate-100 dark:bg-[#151B30] hover:bg-violet-500/15 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#242B45]'
                }`}
              >
                {dictation.status === 'recording' ? (
                  <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                ) : dictation.status === 'connecting' ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Mic className="w-4 h-4" aria-hidden="true" />
                )}
                <span className={composerExpanded ? 'inline' : 'hidden sm:inline'}>
                  {dictation.status === 'recording'
                    ? 'Stop'
                    : dictation.status === 'connecting'
                      ? 'Cancel'
                      : 'Talk'}
                </span>
              </button>

              {sending ? (
                <button
                  type="button"
                  onClick={handleStopSending}
                  aria-label="Cancel and terminate task"
                  className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 transition-colors"
                >
                  <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                  <span className={composerExpanded ? 'inline' : 'hidden sm:inline'}>Cancel</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!draft.trim() || dictation.status !== 'idle'}
                  aria-label="Send message"
                  className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className={composerExpanded ? 'inline' : 'hidden sm:inline'}>Send</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-2.5">
            {!composerExpanded && (
              <button
                type="button"
                onClick={() => {
                  setComposerExpanded(true);
                  const el = textareaRef.current;
                  el?.focus();
                  window.requestAnimationFrame(() => {
                    el?.closest('form')?.scrollIntoView({ behavior: 'smooth', block: 'end' });
                  });
                }}
                aria-expanded={false}
                aria-controls={`coach-composer-${jobKey}`}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-100/80 dark:bg-[#151B30] hover:border-violet-400/60 hover:text-slate-800 dark:hover:text-slate-100 text-slate-600 dark:text-slate-300 font-medium transition-colors"
              >
                <Maximize2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Expand field</span>
              </button>
            )}
            <span>Mic range: {selectedDistanceSpec.hint}.</span>
          </div>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoSendVoice}
              onChange={(e) => setAutoSendVoice(e.target.checked)}
              className="rounded border-slate-300 dark:border-[#323C5C] text-violet-600 focus:ring-violet-500/40"
            />
            <span>Auto-send after speaking</span>
          </label>
        </div>
      </form>
    </div>
  );
}
