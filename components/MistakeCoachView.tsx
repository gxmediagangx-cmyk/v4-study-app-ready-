'use client';

import dynamic from 'next/dynamic';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Ban,
  BookMarked,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Eye,
  FlaskConical,
  Globe,
  LifeBuoy,
  Lightbulb,
  Loader2,
  MessageSquare,
  Pin,
  PinOff,
  Repeat,
  SlidersHorizontal,
  Sparkles,
  Square,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  buildClientClockContext,
  formatRecentAndAllTimeProgress,
} from '@/lib/coach-clock-and-balance';
import {
  COACH_REASONING_TIERS,
  computeCrossAppSignals,
  formatCrossAppSignalsDigest,
  getCoachReasoningTier,
  sanitizeCoachReasoningDepth,
  type CoachReasoningDepth,
} from '@/lib/coach-intelligence';
import { MISTAKE_COACH_SKILL_CATEGORIES } from '@/lib/mistake-coach-skills';
import {
  countCoachMemoryItems,
  createEmptyCoachMemory,
  loadLocalCoachMemory,
  saveLocalCoachMemory,
  type CoachActionProposal,
  type CoachMemory,
} from '@/lib/coach-memory';
import {
  buildPreviousSummaryContext,
  computeCoachPatternSignals,
  DEFAULT_MISTAKE_COACH_LANGUAGE,
  DEFAULT_MISTAKE_COACH_MODE,
  filterMistakesForCoach,
  formatCoachSummaryAsText,
  getMistakeCoachFocusLabel,
  getMistakeCoachLanguageSpec,
  getMistakeCoachModeSpec,
  MISTAKE_COACH_FOCUS_OPTIONS,
  MISTAKE_COACH_LANGUAGES,
  MISTAKE_COACH_MODES,
  MISTAKE_COACH_SKILLS,
  sanitizeMistakeCoachLanguage,
  sanitizeMistakeCoachSummary,
  type CoachDailyChecklistState,
  type MistakeCoachFocus,
  type MistakeCoachLanguage,
  type MistakeCoachMode,
  type MistakeCoachSkillId,
  type MistakeCoachSummary,
  type MistakeEntry,
  type RuvoCodexSnapshot,
} from '@/lib/daily-tracker';
import {
  COACH_AGENT_CLIENT_TIMEOUT_MS,
  consumeCoachResponse,
  mergeAgentSteps,
  type CoachAgentStep,
} from '@/lib/coach-agent-stream';
import { CoachAgentProgress } from './CoachAgentProgress';
import { CoachMemoryPanel } from './CoachMemoryPanel';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';

const MistakeCoachChat = dynamic(
  () => import('./MistakeCoachChat').then((m) => m.MistakeCoachChat),
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        className="flex items-center gap-2 py-8 px-2 text-xs text-slate-500 dark:text-slate-400"
      >
        <Loader2 className="w-4 h-4 animate-spin text-violet-500 shrink-0" aria-hidden="true" />
        <span>Loading coach workspace...</span>
      </div>
    ),
  }
);

type ResultLens = 'guard' | 'loops' | 'blindspots' | 'recovery' | 'rules';
type CoachWorkspaceTab = 'summary' | 'problem-solver' | 'chat';

const LANGUAGE_STORAGE_KEY = 'ruvo_mistake_coach_language_v1';
const PLAN_DEPTH_STORAGE_KEY = 'ruvo_mistake_coach_plan_depth_v1';

function getPlanDepthIcon(tierId: CoachReasoningDepth) {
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

export interface MistakeCoachViewProps {
  mistakes: MistakeEntry[];
  summaries: MistakeCoachSummary[];
  todayDateKey: string;
  coachChecklistState: CoachDailyChecklistState;
  onToggleChecklistItem: (itemId: string) => void;
  onTogglePinSummary: (summaryId: string) => void;
  onSaveSummary: (summary: MistakeCoachSummary) => void;
  onDeleteSummary: (summaryId: string) => void;
  onOpenMistakesTab: () => void;
  getAuthToken: () => Promise<string | null>;
  getCoachSnapshot?: () => RuvoCodexSnapshot;
  onApplyCoachAction?: (action: CoachActionProposal) => void | Promise<void>;
  coachMemory?: CoachMemory;
  onChangeCoachMemory?: (next: CoachMemory) => void;
  cloudSyncEnabled?: boolean;
}

function formatGeneratedTimestamp(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function formatTrendLabel(trend: string): string {
  if (trend === 'escalating') return 'Rising recently';
  if (trend === 'improving') return 'Improving';
  if (trend === 'steady') return 'Steady';
  return 'Early log';
}

function formatConfidenceLabel(level?: string): string {
  if (level === 'high') return 'High confidence';
  if (level === 'medium') return 'Medium confidence';
  return 'Low confidence';
}

function formatModeShortLabel(mode?: MistakeCoachMode): string {
  switch (mode) {
    case 'deep-audit':
      return 'Deep Check';
    case 'exam-prep':
      return 'Before an Exam';
    case 'quick-reset':
      return 'Quick Read';
    case 'tough-coach':
      return 'Honest Talk';
    default:
      return "Today's Plan";
  }
}

export function MistakeCoachView({
  mistakes,
  summaries,
  todayDateKey,
  coachChecklistState,
  onToggleChecklistItem,
  onTogglePinSummary,
  onSaveSummary,
  onDeleteSummary,
  onOpenMistakesTab,
  getAuthToken,
  getCoachSnapshot,
  onApplyCoachAction,
  coachMemory: externalCoachMemory,
  onChangeCoachMemory,
  cloudSyncEnabled = false,
}: MistakeCoachViewProps) {
  const [workspaceTab, setWorkspaceTab] = useState<CoachWorkspaceTab>('summary');
  const [focus, setFocus] = useState<MistakeCoachFocus>('all');
  const [unresolvedOnly, setUnresolvedOnly] = useState(false);
  const [mode, setMode] = useState<MistakeCoachMode>(DEFAULT_MISTAKE_COACH_MODE);
  const [language, setLanguage] = useState<MistakeCoachLanguage>(DEFAULT_MISTAKE_COACH_LANGUAGE);
  const [thinkingDepth, setThinkingDepth] = useState<CoachReasoningDepth>('high');
  const [activeSkills, setActiveSkills] = useState<MistakeCoachSkillId[]>(() => [
    ...getMistakeCoachModeSpec(DEFAULT_MISTAKE_COACH_MODE).defaultSkills,
  ]);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [planMemoryOpen, setPlanMemoryOpen] = useState(false);
  const [localFallbackMemory, setLocalFallbackMemory] = useState<CoachMemory>(() =>
    createEmptyCoachMemory()
  );
  const [signalsOpen, setSignalsOpen] = useState(false);
  const [selectedSummaryId, setSelectedSummaryId] = useState<string | null>(null);
  const [activeLens, setActiveLens] = useState<ResultLens>('guard');
  const [expandedEvidenceId, setExpandedEvidenceId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [agentSteps, setAgentSteps] = useState<CoachAgentStep[]>([]);
  const [runStatus, setRunStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [runStartedAtMs, setRunStartedAtMs] = useState<number | null>(null);
  const [runElapsedMs, setRunElapsedMs] = useState(0);
  const [runModelUsed, setRunModelUsed] = useState<string | undefined>(undefined);
  const generateAbortRef = React.useRef<AbortController | null>(null);
  const generateCanceledByUserRef = React.useRef(false);

  const effectiveMemory = externalCoachMemory ?? localFallbackMemory;
  const memoryCount = useMemo(() => countCoachMemoryItems(effectiveMemory), [effectiveMemory]);

  const handleUpdateMemory = (next: CoachMemory) => {
    if (onChangeCoachMemory) {
      onChangeCoachMemory(next);
    } else {
      setLocalFallbackMemory(next);
      saveLocalCoachMemory(next);
    }
  };

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
        if (stored) {
          setLanguage(sanitizeMistakeCoachLanguage(stored));
        }
        const storedDepth = window.localStorage.getItem(PLAN_DEPTH_STORAGE_KEY);
        if (storedDepth) {
          setThinkingDepth(sanitizeCoachReasoningDepth(storedDepth));
        }
        if (!externalCoachMemory) {
          setLocalFallbackMemory(loadLocalCoachMemory());
        }
      } catch {
        // Ignore storage errors
      }
    });
    return () => {
      cancelled = true;
    };
  }, [externalCoachMemory]);

  const handleSelectLanguage = (nextLang: MistakeCoachLanguage) => {
    setLanguage(nextLang);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLang);
    } catch {
      // Ignore storage errors
    }
  };

  const handleSelectThinkingDepth = (nextDepth: CoachReasoningDepth) => {
    setThinkingDepth(nextDepth);
    try {
      window.localStorage.setItem(PLAN_DEPTH_STORAGE_KEY, nextDepth);
    } catch {
      // Ignore storage errors
    }
  };

  const selectedModeSpec = useMemo(() => getMistakeCoachModeSpec(mode), [mode]);

  const matchingMistakes = useMemo(
    () => filterMistakesForCoach(mistakes, focus, unresolvedOnly),
    [mistakes, focus, unresolvedOnly]
  );

  const liveSignals = useMemo(
    () => computeCoachPatternSignals(matchingMistakes, todayDateKey),
    [matchingMistakes, todayDateKey]
  );

  const matchingUnresolvedCount = useMemo(
    () => matchingMistakes.filter((m) => !m.resolved).length,
    [matchingMistakes]
  );

  const activeSummary = useMemo(() => {
    if (summaries.length === 0) return null;
    if (selectedSummaryId) {
      const found = summaries.find((s) => s.id === selectedSummaryId);
      if (found) return found;
    }
    return summaries[0];
  }, [summaries, selectedSummaryId]);

  const checkedSet = useMemo(
    () =>
      new Set(
        coachChecklistState.dateKey === todayDateKey ? coachChecklistState.checkedIds : []
      ),
    [coachChecklistState.checkedIds, coachChecklistState.dateKey, todayDateKey]
  );

  const activeChecklist = useMemo(
    () => activeSummary?.dailyChecklist ?? [],
    [activeSummary]
  );
  const activeRootLoops = useMemo(
    () => activeSummary?.rootLoops ?? [],
    [activeSummary]
  );
  const activeBlindSpots = useMemo(
    () => activeSummary?.blindSpots ?? [],
    [activeSummary]
  );
  const activeRecoveryScripts = useMemo(
    () => activeSummary?.recoveryScripts ?? [],
    [activeSummary]
  );
  const activeExperiments = useMemo(
    () => activeSummary?.experiments ?? [],
    [activeSummary]
  );

  const activeChecklistCompleted = useMemo(
    () => activeChecklist.reduce((acc, item) => acc + (checkedSet.has(item.id) ? 1 : 0), 0),
    [activeChecklist, checkedSet]
  );

  const isActivePinned = Boolean(
    activeSummary && coachChecklistState.pinnedSummaryId === activeSummary.id
  );

  const availableLenses = useMemo(() => {
    if (!activeSummary) return [] as { id: ResultLens; label: string; count?: number }[];
    const list: { id: ResultLens; label: string; count?: number }[] = [];
    if (activeChecklist.length > 0) {
      list.push({ id: 'guard', label: 'Checklist', count: activeChecklist.length });
    }
    if (activeRootLoops.length > 0) {
      list.push({ id: 'loops', label: 'Repeat Habits', count: activeRootLoops.length });
    }
    if (activeBlindSpots.length > 0) {
      list.push({ id: 'blindspots', label: 'Hidden Traps', count: activeBlindSpots.length });
    }
    if (activeRecoveryScripts.length > 0 || activeExperiments.length > 0) {
      list.push({
        id: 'recovery',
        label: 'Reset & Try',
        count: activeRecoveryScripts.length + activeExperiments.length,
      });
    }
    list.push({
      id: 'rules',
      label: "Do & Don't",
      count: activeSummary.dos.length + activeSummary.donts.length,
    });
    return list;
  }, [
    activeSummary,
    activeChecklist.length,
    activeRootLoops.length,
    activeBlindSpots.length,
    activeRecoveryScripts.length,
    activeExperiments.length,
  ]);

  const effectiveLens: ResultLens = useMemo(() => {
    if (availableLenses.some((l) => l.id === activeLens)) return activeLens;
    return availableLenses[0]?.id ?? 'rules';
  }, [availableLenses, activeLens]);

  const handleSelectMode = (nextMode: MistakeCoachMode) => {
    setMode(nextMode);
    setActiveSkills([...getMistakeCoachModeSpec(nextMode).defaultSkills]);
    setErrorMessage(null);
  };

  const handleToggleSkill = (skillId: MistakeCoachSkillId) => {
    setActiveSkills((prev) => {
      if (prev.includes(skillId)) {
        if (prev.length <= 1) return prev;
        return prev.filter((id) => id !== skillId);
      }
      return [...prev, skillId];
    });
  };

  const handleResetSkillsToMode = () => {
    setActiveSkills([...getMistakeCoachModeSpec(mode).defaultSkills]);
  };

  const handleSelectAllSkills = () => {
    setActiveSkills(MISTAKE_COACH_SKILLS.map((s) => s.id));
  };

  useEffect(() => {
    return () => {
      generateAbortRef.current?.abort();
    };
  }, []);

  const handleCancelGenerate = () => {
    if (!generateAbortRef.current) return;
    generateCanceledByUserRef.current = true;
    generateAbortRef.current.abort();
  };

  const handleGenerate = async () => {
    if (generating) return;
    setErrorMessage(null);

    if (matchingMistakes.length === 0) {
      setErrorMessage(
        mistakes.length === 0
          ? 'Log at least one mistake in Mistakes Review before running an analysis.'
          : 'No mistakes match the selected filter. Switch the area or uncheck "Unresolved only".'
      );
      return;
    }

    setGenerating(true);
    const runStart = Date.now();
    setAgentSteps([]);
    setRunStatus('running');
    setRunStartedAtMs(runStart);
    setRunElapsedMs(0);
    setRunModelUsed(undefined);
    generateCanceledByUserRef.current = false;
    let activeController = new AbortController();
    generateAbortRef.current = activeController;
    let activeTimeoutId: number | null = null;
    let accumulatedSteps: CoachAgentStep[] = [];

    const resetStepAbort = () => {
      if (activeTimeoutId !== null) window.clearTimeout(activeTimeoutId);
      activeController = new AbortController();
      generateAbortRef.current = activeController;
      activeTimeoutId = window.setTimeout(
        () => activeController.abort(),
        COACH_AGENT_CLIENT_TIMEOUT_MS
      );
      return activeController.signal;
    };

    try {
      const token = await getAuthToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const previousSummary = buildPreviousSummaryContext(summaries[0]);
      const fullSnapshot = getCoachSnapshot ? getCoachSnapshot() : null;
      const crossAppDigest = fullSnapshot
        ? formatCrossAppSignalsDigest(computeCrossAppSignals(fullSnapshot))
        : '';
      const progressDigest = fullSnapshot
        ? formatRecentAndAllTimeProgress(fullSnapshot, todayDateKey)
        : '';
      const clientClock = buildClientClockContext(new Date(), effectiveMemory.targetBedtime);

      const baseBody = {
        stream: true,
        splitStep: true,
        mistakes: matchingMistakes,
        focus,
        mode,
        activeSkills,
        language,
        thinkingDepth,
        unresolvedOnly,
        todayDateKey,
        memory: effectiveMemory,
        clientClock,
        ...(progressDigest ? { progressDigest } : {}),
        ...(previousSummary ? { previousSummary } : {}),
        ...(crossAppDigest ? { crossAppDigest } : {}),
      };

      type CoachPlanResponse = {
        status?: 'done' | 'needs_critic';
        summary?: Partial<MistakeCoachSummary>;
        modelUsed?: string;
        elapsedMs?: number;
        error?: string;
      };

      const callPlanPhase = async (extra: Record<string, unknown>) => {
        const signal = resetStepAbort();
        const res = await fetch('/api/mistake-coach', {
          method: 'POST',
          headers,
          signal,
          body: JSON.stringify({ ...baseBody, ...extra }),
        });
        const outcome = await consumeCoachResponse<CoachPlanResponse>(res, {
          onStep: (_step, batchSteps) => {
            setAgentSteps(mergeAgentSteps(accumulatedSteps, batchSteps));
          },
          onHeartbeat: () => {
            setRunElapsedMs(Date.now() - runStart);
          },
        });
        accumulatedSteps = mergeAgentSteps(accumulatedSteps, outcome.steps);
        setAgentSteps(accumulatedSteps);
        setRunElapsedMs(Date.now() - runStart);
        return outcome;
      };

      const draftOutcome = await callPlanPhase({ phase: 'draft' });
      const draftData = draftOutcome.data;
      if (draftData?.modelUsed) {
        setRunModelUsed(draftData.modelUsed);
      }

      if (!draftOutcome.ok || !draftData?.summary) {
        setRunStatus('error');
        setErrorMessage(
          draftOutcome.error ||
            draftData?.error ||
            'Could not generate your analysis right now. Please try again.'
        );
        return;
      }

      let finalSummaryRaw: Partial<MistakeCoachSummary> = draftData.summary;
      let finalModelUsed = draftData.modelUsed;

      // Split Ultra Critic into its own fresh 5-minute serverless request.
      if (draftData.status === 'needs_critic') {
        try {
          const criticOutcome = await callPlanPhase({
            phase: 'critic',
            draftSummary: draftData.summary,
            ...(draftData.modelUsed ? { draftModelUsed: draftData.modelUsed } : {}),
          });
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
                label: criticOutcome.status && criticOutcome.status >= 400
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
            setAgentSteps(accumulatedSteps);
          }
        } catch (criticErr) {
          if (generateCanceledByUserRef.current) throw criticErr;
          const isTimeout = criticErr instanceof Error && criticErr.name === 'AbortError';
          const failDetail = isTimeout
            ? 'Ultra Critic timed out waiting for a response, so your validated draft was kept.'
            : criticErr instanceof Error && criticErr.message
              ? criticErr.message
              : 'Network error during Ultra Critic pass — your validated draft was kept.';
          // Graceful fallback: never discard a validated primary draft plan, but report the failure honestly.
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
          setAgentSteps(accumulatedSteps);
        }
      }

      if (finalModelUsed) {
        setRunModelUsed(finalModelUsed);
      }

      const now = Date.now();
      const rand = Math.random().toString(36).slice(2, 8);
      const id = `mcs_${now}_${rand}`;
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
        setRunStatus('error');
        setErrorMessage('The analysis came back incomplete. Please try generating again.');
        return;
      }

      setRunElapsedMs(Date.now() - runStart);
      setRunStatus('done');
      onSaveSummary(clean);
      setSelectedSummaryId(clean.id);
      setExpandedEvidenceId(null);
      setActiveLens(clean.dailyChecklist && clean.dailyChecklist.length > 0 ? 'guard' : 'rules');
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      setRunElapsedMs(Date.now() - runStart);
      setRunStatus('error');
      if (isAbort && generateCanceledByUserRef.current) {
        setErrorMessage('Stopped building your plan. Click Build my plan whenever you are ready.');
      } else if (isAbort) {
        setErrorMessage(
          'A single analysis step hit the 5-minute client limit. Check the steps above, then try Quick Read mode or retry.'
        );
      } else {
        setErrorMessage('Could not reach the analysis service. Check your connection and try again.');
      }
    } finally {
      if (activeTimeoutId !== null) window.clearTimeout(activeTimeoutId);
      if (generateAbortRef.current === activeController) generateAbortRef.current = null;
      generateCanceledByUserRef.current = false;
      setGenerating(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      setErrorMessage('Could not copy to clipboard on this browser.');
    }
  };

  const handleCopyChecklistOnly = (summary: MistakeCoachSummary) => {
    const items = summary.dailyChecklist ?? [];
    if (items.length === 0) return;
    const text = [
      `Daily Mistake Guard — ${summary.title}`,
      ...items.map((item, idx) => {
        const done = checkedSet.has(item.id) ? 'x' : ' ';
        return `${idx + 1}. [${done}] ${item.title} (${item.when}${item.ifThenCue ? ` · If: ${item.ifThenCue}` : ''})`;
      }),
    ].join('\n');
    void handleCopy(`chk_${summary.id}`, text);
  };

  const handleDelete = (summaryId: string) => {
    onDeleteSummary(summaryId);
    if (selectedSummaryId === summaryId) {
      setSelectedSummaryId(null);
    }
  };

  const hasExtraSignals =
    liveSignals.repeatAfterNotes.length > 0 ||
    liveSignals.coOccurrences.length > 0 ||
    liveSignals.subjectCategoryHotspots.length > 0;

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Top Switcher: Plan & Summary vs Solve a Problem vs Chat & Voice + Language */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Mistake Coach sections"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111629] border border-slate-200/80 dark:border-[#1E243B] rounded-xl"
        >
          <button
            type="button"
            role="tab"
            aria-selected={workspaceTab === 'summary'}
            onClick={() => setWorkspaceTab('summary')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              workspaceTab === 'summary'
                ? 'bg-white dark:bg-[#1A2138] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
            <span>Plan &amp; Summary</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspaceTab === 'problem-solver'}
            onClick={() => setWorkspaceTab('problem-solver')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              workspaceTab === 'problem-solver'
                ? 'bg-white dark:bg-[#1A2138] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
            <span>Solve a Problem</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspaceTab === 'chat'}
            onClick={() => setWorkspaceTab('chat')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              workspaceTab === 'chat'
                ? 'bg-white dark:bg-[#1A2138] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
            <span>Chat &amp; Voice</span>
          </button>
        </div>

        <div className="inline-flex items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Language</span>
          </span>
          <div
            role="radiogroup"
            aria-label="Reply language"
            className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#111629] border border-slate-200/80 dark:border-[#1E243B] rounded-lg"
          >
            {MISTAKE_COACH_LANGUAGES.map((lang) => {
              const selected = language === lang.id;
              return (
                <button
                  key={lang.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  title={lang.description}
                  onClick={() => handleSelectLanguage(lang.id)}
                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {lang.nativeLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {workspaceTab === 'problem-solver' && (
        <section
          aria-label="Solve a problem with Mistake Coach"
          className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 sm:p-6"
        >
          <MistakeCoachChat
            key="problem-solver"
            workspace="problem-solver"
            mistakes={mistakes}
            activeSummary={activeSummary}
            todayDateKey={todayDateKey}
            language={language}
            mode={mode}
            getAuthToken={getAuthToken}
            getCoachSnapshot={getCoachSnapshot}
            onApplyAction={onApplyCoachAction}
            memory={effectiveMemory}
            onChangeMemory={handleUpdateMemory}
            cloudSyncEnabled={cloudSyncEnabled}
          />
        </section>
      )}

      {workspaceTab === 'chat' && (
        <section
          aria-label="Chat with Mistake Coach"
          className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 sm:p-6"
        >
          <MistakeCoachChat
            key="chat"
            workspace="chat"
            mistakes={mistakes}
            activeSummary={activeSummary}
            todayDateKey={todayDateKey}
            language={language}
            mode={mode}
            getAuthToken={getAuthToken}
            getCoachSnapshot={getCoachSnapshot}
            onApplyAction={onApplyCoachAction}
            memory={effectiveMemory}
            onChangeMemory={handleUpdateMemory}
            cloudSyncEnabled={cloudSyncEnabled}
          />
        </section>
      )}

      {workspaceTab === 'summary' && (
        <>
      {/* Studio Control Surface */}
      <section
        aria-label="Mistake Coach controls"
        className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 sm:p-6 space-y-5"
      >
        {/* Mode Switcher + Thinking Strength */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="radiogroup"
              aria-label="Coaching mode"
              className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111629] rounded-lg w-fit max-w-full"
            >
              {MISTAKE_COACH_MODES.map((m) => {
                const selected = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={generating}
                    onClick={() => handleSelectMode(m.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/50 ${
                      selected
                        ? 'bg-white dark:bg-[#1A2138] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {formatModeShortLabel(m.id)}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hidden sm:inline">
                Thinking
              </span>
              <div
                role="radiogroup"
                aria-label="Plan thinking strength"
                className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#0B0F1A] p-0.5"
              >
                {COACH_REASONING_TIERS.map((tier) => {
                  const Icon = getPlanDepthIcon(tier.id);
                  const active = thinkingDepth === tier.id;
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
                      disabled={generating}
                      onClick={() => handleSelectThinkingDepth(tier.id)}
                      title={tier.description}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
                        active
                          ? activeClass
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{tier.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-[68ch]">
            {selectedModeSpec.shortDescription}
          </p>
        </div>

        {/* Scope + Skills Toggle + Primary Action */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-4 border-t border-slate-100 dark:border-[#1A2036]">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span>Area</span>
              <select
                value={focus}
                onChange={(e) => {
                  setFocus(e.target.value as MistakeCoachFocus);
                  setErrorMessage(null);
                }}
                disabled={generating}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#111629] text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40"
              >
                {MISTAKE_COACH_FOCUS_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none min-h-[36px]">
              <input
                type="checkbox"
                checked={unresolvedOnly}
                onChange={(e) => {
                  setUnresolvedOnly(e.target.checked);
                  setErrorMessage(null);
                }}
                disabled={generating}
                className="w-4 h-4 rounded border-slate-300 dark:border-[#323C5C] accent-violet-600"
              />
              <span>Unresolved only</span>
            </label>

            <button
              type="button"
              onClick={() => setSkillsOpen((prev) => !prev)}
              aria-expanded={skillsOpen}
              data-testid="toggle-coach-skills-btn"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#151C32] rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                Skills ({activeSkills.length}/{MISTAKE_COACH_SKILLS.length})
              </span>
              {skillsOpen ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setPlanMemoryOpen((prev) => !prev)}
              aria-expanded={planMemoryOpen}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 ${
                planMemoryOpen
                  ? 'bg-violet-500/10 text-violet-700 dark:text-violet-300'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#151C32]'
              }`}
            >
              <BookMarked className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                Memory{memoryCount > 0 ? ` (${memoryCount})` : ''}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {generating && (
              <button
                type="button"
                onClick={handleCancelGenerate}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 dark:border-[#323C5C] bg-white dark:bg-[#0B0F1A] text-slate-700 dark:text-slate-200 hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap"
              >
                <Square className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                <span>Stop</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={generating || matchingMistakes.length === 0}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  <span>Building your plan...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Build my plan</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Shared Coach Memory Editor inside Plan & Summary */}
        {planMemoryOpen && (
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-[#1E243B]">
            <CoachMemoryPanel
              memory={effectiveMemory}
              todayDateKey={todayDateKey}
              cloudSyncEnabled={cloudSyncEnabled}
              onChangeMemory={handleUpdateMemory}
              onClose={() => setPlanMemoryOpen(false)}
            />
          </div>
        )}

        {/* Collapsible 16-Skill Composer */}
        {skillsOpen && (
          <div
            data-testid="coach-skills-drawer"
            className="pt-4 border-t border-slate-100 dark:border-[#1A2036] space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Pick what the coach should look for (keep at least 1 turned on).
              </p>
              <div className="flex items-center gap-3">
                {activeSkills.length < MISTAKE_COACH_SKILLS.length && (
                  <button
                    type="button"
                    disabled={generating}
                    onClick={handleSelectAllSkills}
                    className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Select all</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={generating}
                  onClick={handleResetSkillsToMode}
                  className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-violet-600 dark:hover:text-violet-400 hover:underline disabled:opacity-50"
                >
                  Reset to {formatModeShortLabel(mode)} defaults
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {MISTAKE_COACH_SKILL_CATEGORIES.map((category) => {
                const items = MISTAKE_COACH_SKILLS.filter((s) => s.category === category.id);
                if (items.length === 0) return null;
                const selectedInCat = items.filter((s) => activeSkills.includes(s.id)).length;
                return (
                  <div key={category.id} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {category.label}
                      </p>
                      <span className="text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                        {selectedInCat}/{items.length}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-3">
                      {items.map((skill) => {
                        const isActive = activeSkills.includes(skill.id);
                        const disableUncheck = isActive && activeSkills.length <= 1;
                        return (
                          <button
                            key={skill.id}
                            type="button"
                            role="checkbox"
                            aria-checked={isActive}
                            disabled={generating || disableUncheck}
                            onClick={() => handleToggleSkill(skill.id)}
                            className={`text-left py-2.5 border-b transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 ${
                              isActive
                                ? 'border-violet-500/60'
                                : 'border-slate-200/80 dark:border-[#1E243B] opacity-70 hover:opacity-100'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                                  isActive
                                    ? 'bg-violet-600 border-violet-600 text-white'
                                    : 'border-slate-300 dark:border-[#323C5C]'
                                }`}
                              >
                                {isActive && (
                                  <Check className="w-3 h-3" strokeWidth={2.75} aria-hidden="true" />
                                )}
                              </span>
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {skill.label}
                              </span>
                            </div>
                            <p className="mt-1 pl-6 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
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

        {/* Live Pre-Analysis Signal Strip (Unboxed Real Math) */}
        <div className="pt-3 border-t border-slate-100 dark:border-[#1A2036]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {mistakes.length === 0 ? (
              <span>No mistakes logged yet in Mistakes Review.</span>
            ) : (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {matchingMistakes.length}{' '}
                  {matchingMistakes.length === 1 ? 'mistake' : 'mistakes'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{matchingUnresolvedCount} unresolved</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  {liveSignals.trendDirection === 'escalating' ? (
                    <TrendingUp className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  ) : liveSignals.trendDirection === 'improving' ? (
                    <TrendingDown className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : null}
                  <span>{formatTrendLabel(liveSignals.trendDirection)}</span>
                </span>
                {liveSignals.repeatAfterNotes.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-amber-700 dark:text-amber-400">
                      {liveSignals.repeatAfterNotes.length} repeat after note
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{formatConfidenceLabel(liveSignals.confidenceEstimate)}</span>
                {summaries.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Compares with last analysis</span>
                  </>
                )}
              </div>
            )}

            {hasExtraSignals && (
              <button
                type="button"
                onClick={() => setSignalsOpen((prev) => !prev)}
                aria-expanded={signalsOpen}
                className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline shrink-0"
              >
                <span>{signalsOpen ? 'Hide signals' : 'Detected signals'}</span>
                {signalsOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            )}
          </div>

          {signalsOpen && hasExtraSignals && (
            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-[#1A2036] grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
              {liveSignals.repeatAfterNotes.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Repeated after writing a note
                  </p>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                    {liveSignals.repeatAfterNotes.slice(0, 3).map((item, idx) => (
                      <li key={idx} dir="auto" className="leading-snug">
                        <span className="font-medium text-amber-700 dark:text-amber-400">
                          {item.category}
                          {item.subject ? ` · ${item.subject}` : ''}
                        </span>
                        <span> — slipped again on {item.laterDateKey}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {liveSignals.coOccurrences.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Co-occurring on the same day
                  </p>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                    {liveSignals.coOccurrences.slice(0, 3).map((pair, idx) => (
                      <li key={idx} className="leading-snug">
                        {pair.categoryA} + {pair.categoryB}
                        <span className="text-slate-400"> · {pair.sharedDays} days</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {liveSignals.subjectCategoryHotspots.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Subject hotspots
                  </p>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                    {liveSignals.subjectCategoryHotspots.slice(0, 3).map((cell, idx) => (
                      <li key={idx} dir="auto" className="leading-snug">
                        {cell.subject} × {cell.category}
                        <span className="text-slate-400">
                          {' '}
                          · {cell.total}x ({cell.unresolved} open)
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {runStatus !== 'idle' && (
          <CoachAgentProgress
            steps={agentSteps}
            status={runStatus}
            startedAtMs={runStartedAtMs}
            elapsedMs={runElapsedMs}
            modelUsed={runModelUsed}
            errorSummary={runStatus === 'error' ? errorMessage : null}
            connectingLabel="Connecting to Mistake Coach..."
            onStop={generating ? handleCancelGenerate : undefined}
          />
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}
      </section>

      {/* Active Analysis Workspace */}
      {activeSummary ? (
        <article
          aria-labelledby="active-coach-summary-title"
          className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-6 space-y-6"
        >
          {/* Header */}
          <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5 border-b border-slate-100 dark:border-[#1A2036]">
            <div className="min-w-0 space-y-1.5">
              <h2
                id="active-coach-summary-title"
                dir="auto"
                className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white tracking-tight leading-snug"
              >
                {activeSummary.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums leading-relaxed">
                <span>{formatModeShortLabel(activeSummary.mode)}</span>
                {activeSummary.thinkingDepth && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span
                      className={
                        activeSummary.thinkingDepth === 'ultra'
                          ? 'font-medium text-fuchsia-600 dark:text-fuchsia-400'
                          : activeSummary.thinkingDepth === 'xhigh'
                            ? 'font-medium text-indigo-600 dark:text-indigo-400'
                            : undefined
                      }
                    >
                      {getCoachReasoningTier(sanitizeCoachReasoningDepth(activeSummary.thinkingDepth)).label} thinking
                    </span>
                  </>
                )}
                <span aria-hidden="true"> · </span>
                <span>{getMistakeCoachFocusLabel(activeSummary.focus)}</span>
                <span aria-hidden="true"> · </span>
                <span>
                  {activeSummary.mistakesAnalyzed}{' '}
                  {activeSummary.mistakesAnalyzed === 1 ? 'mistake' : 'mistakes'}
                </span>
                <span aria-hidden="true"> · </span>
                <span>{activeSummary.dateRangeLabel}</span>
                {activeSummary.confidenceLevel && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{formatConfidenceLabel(activeSummary.confidenceLevel)}</span>
                  </>
                )}
                <span aria-hidden="true"> · </span>
                <span>Saved {formatGeneratedTimestamp(activeSummary.createdAtMs)}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {activeChecklist.length > 0 && (
                <button
                  type="button"
                  onClick={() => onTogglePinSummary(activeSummary.id)}
                  aria-pressed={isActivePinned}
                  data-testid="pin-coach-checklist-btn"
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 ${
                    isActivePinned
                      ? 'border-violet-500/50 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                      : 'border-slate-200 dark:border-[#242B45] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#13192D]'
                  }`}
                >
                  {isActivePinned ? (
                    <>
                      <PinOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Pinned</span>
                    </>
                  ) : (
                    <>
                      <Pin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Pin to Dashboard</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  void handleCopy(`sum_${activeSummary.id}`, formatCoachSummaryAsText(activeSummary))
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#242B45] hover:bg-slate-50 dark:hover:bg-[#13192D] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {copiedKey === `sum_${activeSummary.id}` ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Copy all</span>
                  </>
                )}
              </button>

              <ConfirmDeleteButton
                onConfirm={() => handleDelete(activeSummary.id)}
                ariaLabel={`Delete analysis ${activeSummary.title}`}
                confirmLabel="Delete"
                className="inline-flex items-center justify-center p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors"
              />
            </div>
          </header>

          {/* Core Root Diagnosis (Clean Subtle Surface, No Thick Left Bar) */}
          {(activeSummary.coreInsight || activeSummary.trendAssessment || activeSummary.overview) && (
            <div className="space-y-4">
              {activeSummary.coreInsight && (
                <div className="rounded-xl bg-violet-500/[0.06] dark:bg-violet-500/[0.09] px-5 py-4 flex items-start gap-3">
                  <Brain
                    className="w-4 h-4 mt-0.5 text-violet-600 dark:text-violet-400 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                      Core root pattern
                    </p>
                    <p
                      dir="auto"
                      className="text-sm sm:text-[15px] font-medium text-slate-900 dark:text-slate-100 leading-relaxed max-w-[74ch]"
                    >
                      {activeSummary.coreInsight}
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm leading-relaxed">
                {activeSummary.overview && (
                  <p dir="auto" className="text-slate-700 dark:text-slate-200 max-w-[68ch]">
                    {activeSummary.overview}
                  </p>
                )}
                {activeSummary.trendAssessment && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Momentum &amp; progress
                    </p>
                    <p dir="auto" className="text-slate-600 dark:text-slate-300 max-w-[68ch]">
                      {activeSummary.trendAssessment}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Segmented Result Lenses */}
          <div className="pt-2 border-t border-slate-100 dark:border-[#1A2036]">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
              <div
                role="tablist"
                aria-label="Analysis views"
                className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111629] rounded-lg"
              >
                {availableLenses.map((lens) => {
                  const selected = effectiveLens === lens.id;
                  return (
                    <button
                      key={lens.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveLens(lens.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 ${
                        selected
                          ? 'bg-white dark:bg-[#1A2138] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <span>{lens.label}</span>
                      {lens.count !== undefined && (
                        <span className="ml-1.5 font-mono text-[11px] tabular-nums opacity-65">
                          {lens.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {effectiveLens === 'guard' && activeChecklist.length > 0 && (
                  <>
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {activeChecklistCompleted}/{activeChecklist.length} checked today
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyChecklistOnly(activeSummary)}
                      className="inline-flex items-center gap-1 font-medium text-violet-600 dark:text-violet-400 hover:underline"
                    >
                      {copiedKey === `chk_${activeSummary.id}` ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy checklist</span>
                        </>
                      )}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setWorkspaceTab('chat')}
                  className="inline-flex items-center gap-1 font-medium text-violet-600 dark:text-violet-400 hover:underline"
                >
                  <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ask about this</span>
                </button>
              </div>
            </div>

            {/* Lens 1: Today's Guard Checklist */}
            {effectiveLens === 'guard' && activeChecklist.length > 0 && (
              <section data-testid="coach-daily-checklist-section" aria-label="Daily recurrence checklist">
                <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]">
                  {activeChecklist.map((item) => {
                    const isChecked = checkedSet.has(item.id);
                    const showEvidence = expandedEvidenceId === item.id;
                    return (
                      <li key={item.id} className="py-4">
                        <div className="flex items-start gap-3.5">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isChecked}
                            onClick={() => onToggleChecklistItem(item.id)}
                            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 ${
                              isChecked
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 dark:border-[#323C5C] bg-white dark:bg-[#0B0F1A] hover:border-violet-500'
                            }`}
                          >
                            {isChecked && (
                              <Check className="w-3.5 h-3.5" strokeWidth={2.75} aria-hidden="true" />
                            )}
                          </button>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] tabular-nums">
                              <span
                                className={
                                  item.riskLevel === 'high'
                                    ? 'font-semibold text-amber-700 dark:text-amber-400'
                                    : 'font-medium text-slate-600 dark:text-slate-300'
                                }
                              >
                                {item.riskLevel === 'high' ? 'High risk today' : 'Watch list'}
                                {item.recurrenceScore !== undefined
                                  ? ` · ${item.recurrenceScore}%`
                                  : ''}
                              </span>
                              <span aria-hidden="true" className="text-slate-400">·</span>
                              <span className="text-slate-600 dark:text-slate-300">{item.when}</span>
                              <span aria-hidden="true" className="text-slate-400">·</span>
                              <span className="text-slate-500 dark:text-slate-400">
                                {item.triggerPattern}
                              </span>
                            </div>

                            <p
                              dir="auto"
                              className={`text-sm sm:text-[15px] font-medium leading-snug ${
                                isChecked
                                  ? 'text-slate-400 dark:text-slate-500 line-through'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {item.title}
                            </p>

                            {(item.ifThenCue || item.firstTenSecAction) && (
                              <p
                                dir="auto"
                                className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                              >
                                {item.ifThenCue && (
                                  <>
                                    <span className="font-medium text-slate-800 dark:text-slate-200">
                                      When:{' '}
                                    </span>
                                    <span>{item.ifThenCue}</span>
                                  </>
                                )}
                                {item.ifThenCue && item.firstTenSecAction && (
                                  <span aria-hidden="true" className="mx-1.5 text-slate-400">→</span>
                                )}
                                {item.firstTenSecAction && (
                                  <>
                                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                      First step:{' '}
                                    </span>
                                    <span>{item.firstTenSecAction}</span>
                                  </>
                                )}
                              </p>
                            )}

                            {item.evidence && (
                              <div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedEvidenceId((prev) =>
                                      prev === item.id ? null : item.id
                                    )
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline"
                                >
                                  <span>{showEvidence ? 'Hide why' : 'Why this matters'}</span>
                                  {showEvidence ? (
                                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                </button>
                                {showEvidence && (
                                  <p
                                    dir="auto"
                                    className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-[70ch]"
                                  >
                                    {item.evidence}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  Checkmarks reset automatically every new day. Pin this plan to keep it visible on your Dashboard while studying.
                </p>
              </section>
            )}

            {/* Lens 2: Root Loops & Chain Reactions */}
            {effectiveLens === 'loops' && activeRootLoops.length > 0 && (
              <section aria-label="Root recurring loops" className="divide-y divide-slate-100 dark:divide-[#1A2036]">
                {activeRootLoops.map((loop, idx) => (
                  <div key={`${idx}-${loop.name}`} className="py-4 space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Repeat className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" aria-hidden="true" />
                        <h3 dir="auto" className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                          {loop.name}
                        </h3>
                      </div>
                      <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        <span
                          className={
                            loop.riskScore >= 8
                              ? 'font-semibold text-amber-700 dark:text-amber-400'
                              : 'font-medium text-slate-700 dark:text-slate-300'
                          }
                        >
                          Risk {loop.riskScore}/10
                        </span>
                        {loop.frequencyNote ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{loop.frequencyNote}</span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <p dir="auto" className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed max-w-[74ch]">
                      <span className="font-medium text-slate-500 dark:text-slate-400">Chain: </span>
                      {loop.chainReaction}
                    </p>

                    {loop.hiddenCause && (
                      <p dir="auto" className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-[72ch]">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          Hidden driver:{' '}
                        </span>
                        {loop.hiddenCause}
                      </p>
                    )}

                    {loop.affectedSubjects.length > 0 && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Subjects: {loop.affectedSubjects.join(' · ')}
                      </p>
                    )}
                  </div>
                ))}
              </section>
            )}

            {/* Lens 3: Blind Spots */}
            {effectiveLens === 'blindspots' && activeBlindSpots.length > 0 && (
              <section aria-label="Blind spots" className="divide-y divide-slate-100 dark:divide-[#1A2036]">
                {activeBlindSpots.map((spot, idx) => (
                  <div key={idx} className="py-4 space-y-2">
                    <div className="flex items-start gap-2.5">
                      <Eye className="w-4 h-4 mt-0.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                      <div className="min-w-0 space-y-1.5">
                        <p dir="auto" className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                          {spot.observation}
                        </p>
                        {spot.evidence && (
                          <p dir="auto" className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                            Evidence: {spot.evidence}
                          </p>
                        )}
                        {spot.reframe && (
                          <p dir="auto" className="text-sm text-emerald-700 dark:text-emerald-300 leading-relaxed max-w-[72ch]">
                            <span className="font-semibold">Shift: </span>
                            {spot.reframe}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </section>
            )}

            {/* Lens 4: Recovery Scripts & 48-Hour Experiments */}
            {effectiveLens === 'recovery' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {activeRecoveryScripts.length > 0 && (
                  <section aria-label="Mid-session recovery scripts">
                    <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-[#1A2036]">
                      <LifeBuoy className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Quick resets
                      </h3>
                    </div>
                    <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]">
                      {activeRecoveryScripts.map((script, idx) => (
                        <li key={idx} className="py-3.5 space-y-1.5">
                          <p dir="auto" className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            When: {script.whenSlipping}
                          </p>
                          <p dir="auto" className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                            {script.resetAction}
                          </p>
                          {script.whyItWorks && (
                            <p dir="auto" className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                              {script.whyItWorks}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {activeExperiments.length > 0 && (
                  <section aria-label="2-day tries">
                    <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-[#1A2036]">
                      <FlaskConical className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        2-day tries
                      </h3>
                    </div>
                    <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]">
                      {activeExperiments.map((exp, idx) => (
                        <li key={idx} className="py-3.5 space-y-1.5">
                          <p dir="auto" className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                            {exp.action}
                          </p>
                          {exp.hypothesis && (
                            <p dir="auto" className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                              <span className="font-medium">Why test this: </span>
                              {exp.hypothesis}
                            </p>
                          )}
                          {exp.measure && (
                            <p dir="auto" className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">
                              <span className="font-medium">Measure: </span>
                              {exp.measure}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            )}

            {/* Lens 5: Do / Don't Rules */}
            {effectiveLens === 'rules' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <section aria-labelledby="coach-dos-heading">
                  <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-[#1A2036]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    <h3 id="coach-dos-heading" className="text-sm font-semibold text-slate-900 dark:text-white">
                      Follow these
                    </h3>
                    <span className="ml-auto font-mono text-xs tabular-nums text-slate-400">
                      {activeSummary.dos.length}
                    </span>
                  </div>
                  {activeSummary.dos.length > 0 ? (
                    <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]">
                      {activeSummary.dos.map((rule, idx) => (
                        <li key={`${idx}-${rule.text.slice(0, 20)}`} className="py-3">
                          <p dir="auto" className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                            {rule.text}
                          </p>
                          <p dir="auto" className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                            <span className="font-medium text-emerald-700 dark:text-emerald-400">
                              {rule.category}
                            </span>
                            {rule.why ? (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{rule.why}</span>
                              </>
                            ) : null}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                      No specific follow rules in this analysis.
                    </p>
                  )}
                </section>

                <section aria-labelledby="coach-donts-heading">
                  <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-[#1A2036]">
                    <Ban className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                    <h3 id="coach-donts-heading" className="text-sm font-semibold text-slate-900 dark:text-white">
                      Avoid these
                    </h3>
                    <span className="ml-auto font-mono text-xs tabular-nums text-slate-400">
                      {activeSummary.donts.length}
                    </span>
                  </div>
                  {activeSummary.donts.length > 0 ? (
                    <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]">
                      {activeSummary.donts.map((rule, idx) => (
                        <li key={`${idx}-${rule.text.slice(0, 20)}`} className="py-3">
                          <p dir="auto" className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                            {rule.text}
                          </p>
                          <p dir="auto" className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                            <span className="font-medium text-rose-700 dark:text-rose-400">
                              {rule.category}
                            </span>
                            {rule.why ? (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{rule.why}</span>
                              </>
                            ) : null}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                      No specific habits to avoid in this analysis.
                    </p>
                  )}
                </section>
              </div>
            )}
          </div>
        </article>
      ) : (
        <section className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-10 text-center">
          <div className="mx-auto w-11 h-11 rounded-xl bg-slate-100 dark:bg-[#13192D] flex items-center justify-center text-violet-600 dark:text-violet-400">
            <Bot className="w-5 h-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
            {mistakes.length === 0 ? 'Add a few mistakes first' : 'Ready to build your plan'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            {mistakes.length === 0
              ? 'Mistake Coach reads your Mistakes Review log without changing it. Log a few mistakes first — or switch to Solve a Problem to discuss anything right now.'
              : 'Pick a mode above, choose your language (English, Arabic, or Both), and click Build my plan — or switch to Solve a Problem or Chat & Voice.'}
          </p>
          {mistakes.length === 0 && (
            <button
              type="button"
              onClick={onOpenMistakesTab}
              className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors"
            >
              <span>Open Mistakes Review</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </section>
      )}

      {/* Past Analyses History */}
      {summaries.length > 1 && (
        <section aria-labelledby="past-summaries-heading" className="pt-2">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-[#1E243B]">
            <h2
              id="past-summaries-heading"
              className="text-sm font-semibold text-slate-900 dark:text-white"
            >
              Saved analyses
            </h2>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {summaries.length}
            </span>
          </div>

          <ul className="divide-y divide-slate-200/80 dark:divide-[#1A2036]">
            {summaries.map((item) => {
              const isSelected = activeSummary?.id === item.id;
              const isPinned = coachChecklistState.pinnedSummaryId === item.id;
              return (
                <li
                  key={item.id}
                  className={`flex items-center justify-between gap-3 py-3 px-2.5 rounded-lg transition-colors ${
                    isSelected
                      ? 'bg-violet-500/[0.07] dark:bg-violet-500/[0.11]'
                      : 'hover:bg-slate-50 dark:hover:bg-[#0D111E]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSummaryId(item.id);
                      setExpandedEvidenceId(null);
                    }}
                    className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 rounded"
                  >
                    <p
                      dir="auto"
                      className={`text-sm font-medium truncate ${
                        isSelected
                          ? 'text-violet-700 dark:text-violet-300'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {item.title}
                      {isPinned ? (
                        <span className="ml-2 text-[11px] font-medium text-violet-600 dark:text-violet-400">
                          · Pinned
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                      <span>{formatModeShortLabel(item.mode)}</span>
                      {item.language ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{getMistakeCoachLanguageSpec(item.language).shortLabel}</span>
                        </>
                      ) : null}
                      <span aria-hidden="true"> · </span>
                      <span>{getMistakeCoachFocusLabel(item.focus)}</span>
                      <span aria-hidden="true"> · </span>
                      <span>
                        {item.mistakesAnalyzed}{' '}
                        {item.mistakesAnalyzed === 1 ? 'mistake' : 'mistakes'}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatGeneratedTimestamp(item.createdAtMs)}</span>
                    </p>
                  </button>

                  <ConfirmDeleteButton
                    onConfirm={() => handleDelete(item.id)}
                    ariaLabel={`Delete analysis ${item.title}`}
                    confirmLabel="Delete"
                    compact
                    className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-md transition-colors shrink-0"
                  />
                </li>
              );
            })}
          </ul>
        </section>
      )}
        </>
      )}
    </div>
  );
}
