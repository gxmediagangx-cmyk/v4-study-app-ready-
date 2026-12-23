'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Layers,
  ListPlus,
  Loader2,
  Mic,
  Pencil,
  RotateCcw,
  SearchCheck,
  Send,
  ShieldAlert,
  Square,
  Target,
  Trash2,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { buildClientClockContext } from '@/lib/coach-clock-and-balance';
import {
  buildCompactCoachSnapshot,
  type CoachReasoningDepth,
} from '@/lib/coach-intelligence';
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
  sanitizeMistakeCoachChatMessages,
  type MistakeCoachChatMessage,
  type MistakeCoachChatToolTrace,
  type MistakeCoachLanguage,
  type MistakeCoachMode,
  type MistakeCoachSummary,
  type MistakeEntry,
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

const CHAT_STORAGE_KEY = 'ruvo_mistake_coach_chat_v1';
const MIC_DISTANCE_STORAGE_KEY = 'ruvo_mistake_coach_mic_distance_v1';
const DEPTH_STORAGE_KEY = 'ruvo_mistake_coach_depth_v1';

export interface MistakeCoachChatProps {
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
  }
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
  };
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getStarterPrompts(language: MistakeCoachLanguage): string[] {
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
}: MistakeCoachChatProps) {
  const [messages, setMessages] = useState<MistakeCoachChatMessage[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedTracesId, setExpandedTracesId] = useState<string | null>(null);
  const [depth, setDepth] = useState<CoachReasoningDepth>('fast');
  const [localFallbackMemory, setLocalFallbackMemory] = useState<CoachMemory>(() =>
    createEmptyCoachMemory()
  );
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [distanceMode, setDistanceMode] = useState<MicDistanceMode>('far');
  const [autoSendVoice, setAutoSendVoice] = useState(false);
  const [applyingIds, setApplyingIds] = useState<Record<string, boolean>>({});
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});
  const [editingActionKey, setEditingActionKey] = useState<string | null>(null);
  const [actionDraft, setActionDraft] = useState<CoachActionProposal | null>(null);
  const applyingRef = useRef<Set<string>>(new Set());
  const lastInputWasVoiceRef = useRef(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const memory = externalMemory ?? localFallbackMemory;

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const rawChat = window.localStorage.getItem(CHAT_STORAGE_KEY);
        if (rawChat) {
          setMessages(sanitizeMistakeCoachChatMessages(JSON.parse(rawChat)));
        }
        const rawDist = window.localStorage.getItem(MIC_DISTANCE_STORAGE_KEY);
        if (rawDist === 'normal' || rawDist === 'far' || rawDist === 'very_far') {
          setDistanceMode(rawDist);
        }
        const rawDepth = window.localStorage.getItem(DEPTH_STORAGE_KEY);
        if (rawDepth === 'fast' || rawDepth === 'deep') {
          setDepth(rawDepth);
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
  }, [externalMemory]);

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
      window.localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages));
    } catch {
      // Ignore quota errors
    }
  }, [messages, hydrated]);

  useEffect(() => {
    if (messages.length > 0 || sending) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length, sending]);

  const sendMessage = async (
    rawText: string,
    viaVoice = false,
    intent?: CoachQuickIntent
  ) => {
    const clean = rawText.trim();
    if (!clean || sending) return;

    setChatError(null);
    const userMsg = createChatMessage('user', clean, language, viaVoice);

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setDraft('');
    lastInputWasVoiceRef.current = false;
    setSending(true);

    try {
      const token = await getAuthToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const snapshotPayload = getCoachSnapshot
        ? buildCompactCoachSnapshot(getCoachSnapshot())
        : undefined;

      const res = await fetch('/api/mistake-coach/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          messages: nextHistory,
          mistakes,
          activeSummary,
          todayDateKey,
          language,
          mode,
          depth,
          memory,
          clientClock: buildClientClockContext(new Date(), memory.targetBedtime),
          ...(intent ? { intent } : {}),
          ...(snapshotPayload ? { snapshot: snapshotPayload } : {}),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        reply?: string;
        actions?: CoachActionProposal[];
        error?: string;
        depth?: CoachReasoningDepth;
        modelUsed?: string;
        toolsUsed?: MistakeCoachChatToolTrace[];
      };

      if (!res.ok || !data.reply) {
        setChatError(data.error || 'Could not get a reply right now. Please try again.');
        setDraft(clean);
        setMessages(messages);
        return;
      }

      const assistantMsg = createChatMessage('assistant', data.reply, language, false, {
        depth: data.depth ?? depth,
        modelUsed: typeof data.modelUsed === 'string' ? data.modelUsed : undefined,
        toolsUsed: Array.isArray(data.toolsUsed) ? data.toolsUsed : [],
        actions: Array.isArray(data.actions) ? data.actions : [],
      });
      setMessages((prev) => sanitizeMistakeCoachChatMessages([...prev, assistantMsg]));
    } catch {
      setChatError('Could not connect right now. Check your internet and try again.');
      setDraft(clean);
      setMessages(messages);
    } finally {
      setSending(false);
    }
  };

  const dictation = useFarFieldDictation({
    languageHint: language,
    distanceMode,
    getAuthToken,
    onTranscript: (text) => {
      if (autoSendVoice && !draft.trim()) {
        void sendMessage(text, true);
      } else {
        lastInputWasVoiceRef.current = true;
        setDraft((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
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
      window.localStorage.setItem(DEPTH_STORAGE_KEY, next);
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

  const handleClearChat = () => {
    setMessages([]);
    setChatError(null);
    try {
      window.localStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const starterPrompts = useMemo(() => getStarterPrompts(language), [language]);
  const selectedDistanceSpec =
    MIC_DISTANCE_OPTIONS.find((o) => o.id === distanceMode) ?? MIC_DISTANCE_OPTIONS[1];

  return (
    <div className="space-y-4">
      {/* Header + Mic distance control */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#1A2036]">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Chat with your Coach
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Type or talk in English, Arabic, or mix both in the same sentence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="radiogroup"
            aria-label="Thinking depth"
            className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A] p-0.5"
          >
            <button
              type="button"
              role="radio"
              aria-checked={depth === 'fast'}
              disabled={sending}
              onClick={() => handleSelectDepth('fast')}
              title="Quick reply with up to 3 data checks."
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                depth === 'fast'
                  ? 'bg-white dark:bg-[#1A2138] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              } disabled:opacity-50`}
            >
              <Zap className="w-3 h-3" aria-hidden="true" />
              <span>Fast</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={depth === 'deep'}
              disabled={sending}
              onClick={() => handleSelectDepth('deep')}
              title="Thinks harder and runs up to 5 cross-app data checks."
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                depth === 'deep'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              } disabled:opacity-50`}
            >
              <Brain className="w-3 h-3" aria-hidden="true" />
              <span>Deep Think</span>
            </button>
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

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-[#141A30] transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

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

      {/* Messages area */}
      <div className="min-h-[220px] max-h-[420px] overflow-y-auto space-y-3 pr-1">
        {messages.length === 0 ? (
          <div className="py-5 space-y-3">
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
                  dir="auto"
                  onClick={() => void sendMessage(prompt, false)}
                  disabled={sending}
                  className="text-left px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A] hover:border-violet-400 dark:hover:border-violet-500/60 text-xs text-slate-700 dark:text-slate-200 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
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
                  className={`max-w-[92%] sm:max-w-[82%] rounded-xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                    isUser
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 dark:bg-[#12172A] text-slate-800 dark:text-slate-100 border border-slate-200/80 dark:border-[#222943]'
                  }`}
                  dir="auto"
                >
                  <p>{msg.text}</p>
                  <div
                    className={`mt-1.5 flex items-center gap-2 text-[10px] ${
                      isUser ? 'text-violet-100/80 justify-end' : 'text-slate-400 dark:text-slate-500'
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
                    {!isUser && msg.depth === 'deep' && (
                      <span className="inline-flex items-center gap-0.5 text-slate-400 dark:text-slate-500">
                        <Brain className="w-2.5 h-2.5" aria-hidden="true" />
                        <span>Deep</span>
                      </span>
                    )}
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
                              action.kind !== 'add_memory_promise';
                            const canApply = !isExternal || Boolean(onApplyAction);
                            const canEdit =
                              !action.applied &&
                              canApply &&
                              (action.kind === 'add_study_task' ||
                                action.kind === 'add_backlog_job' ||
                                action.kind === 'log_mistake');
                            return (
                              <div
                                key={action.id}
                                className="rounded-lg border border-slate-200 dark:border-[#262E4D] bg-white dark:bg-[#0D111E] px-3 py-2 text-[11px] space-y-2"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="flex items-center gap-1.5">
                                      <Icon className={`w-3.5 h-3.5 shrink-0 ${meta.toneClass}`} aria-hidden={true} />
                                      <span className="font-semibold text-slate-900 dark:text-white truncate" dir="auto">
                                        {action.title}
                                      </span>
                                    </div>
                                    <p className="text-slate-500 dark:text-slate-400 truncate" dir="auto">
                                      {meta.label}
                                      {action.subject ? ` · ${action.subject}` : ''}
                                      {action.plannedMinutes ? ` · ${action.plannedMinutes} min` : ''}
                                      {action.summary && action.summary !== action.title ? ` — ${action.summary}` : ''}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {action.applied ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
                                        <Check className="w-3 h-3" aria-hidden="true" />
                                        Added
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
                </div>
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#12172A] border border-slate-200/80 dark:border-[#222943] text-xs text-slate-600 dark:text-slate-300">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-500" aria-hidden="true" />
              <span>
                {getCoachSnapshot
                  ? depth === 'deep'
                    ? 'Checking your data & thinking deeply...'
                    : 'Checking your data...'
                  : 'Thinking...'}
              </span>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Live recording bar */}
      {dictation.status === 'recording' && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                Listening ({selectedDistanceSpec.label} mic · {formatDuration(dictation.elapsedSec)})
              </p>
              <div className="flex items-center gap-2">
                <Volume2 className="w-3 h-3 text-rose-500 shrink-0" aria-hidden="true" />
                <div className="w-36 sm:w-48 h-1.5 rounded-full bg-rose-500/20 overflow-hidden">
                  <div
                    className="h-full bg-rose-500 transition-[width] duration-75"
                    style={{ width: `${Math.max(4, dictation.levelPct)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={dictation.cancel}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-[#141A30] hover:bg-white transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={dictation.stop}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 transition-colors"
            >
              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>Stop &amp; Write</span>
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
          <button
            type="button"
            onClick={() => {
              dictation.clearError();
              setChatError(null);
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
        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            dir="auto"
            rows={2}
            value={draft}
            onChange={(e) => {
              lastInputWasVoiceRef.current = false;
              setDraft(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(draft, lastInputWasVoiceRef.current);
              }
            }}
            placeholder={
              language === 'ar'
                ? 'اكتب سؤالك أو اضغط الميكروفون وتكلم...'
                : 'Ask anything or tap Talk to speak (EN / عربي)...'
            }
            className="flex-1 resize-none rounded-xl border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A] px-3.5 py-2.5 text-xs sm:text-[13px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500/40"
          />

          <button
            type="button"
            onClick={() => {
              if (dictation.status === 'recording') {
                dictation.stop();
              } else if (dictation.status === 'idle') {
                void dictation.start();
              }
            }}
            disabled={dictation.status === 'transcribing' || sending}
            title={selectedDistanceSpec.hint}
            aria-label={dictation.status === 'recording' ? 'Stop voice dictation' : 'Start voice dictation'}
            className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 ${
              dictation.status === 'recording'
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-slate-100 dark:bg-[#151B30] hover:bg-violet-500/15 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#242B45]'
            }`}
          >
            {dictation.status === 'recording' ? (
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            ) : (
              <Mic className="w-4 h-4" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {dictation.status === 'recording' ? 'Stop' : 'Talk'}
            </span>
          </button>

          <button
            type="submit"
            disabled={!draft.trim() || sending || dictation.status !== 'idle'}
            aria-label="Send message"
            className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 transition-colors"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>Mic range: {selectedDistanceSpec.hint}.</span>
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
