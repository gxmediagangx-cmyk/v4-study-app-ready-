'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  CalendarCheck2,
  Check,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  ListChecks,
  ListTodo,
  Moon,
  Pencil,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Sunrise,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import {
  addDaysToDateKey,
  BUILTIN_DAILY_ROUTINE_SECTIONS,
  formatTime12h,
  isOtherStuffDailyRoutine,
  isSectionDefaultDailyRoutine,
  LIMITS,
  type MissionRoutineTemplate,
  type OtherStuffItem,
  type OtherStuffPriority,
} from '@/lib/daily-tracker';

interface OtherStuffCardProps {
  items: OtherStuffItem[];
  todayDateKey: string;
  realTodayKey?: string;
  onAddItem: (payload: {
    title: string;
    description?: string;
    priority: OtherStuffPriority;
    dateKey: string;
    subject?: string;
    isRoutine?: boolean;
  }) => void;
  onToggleItem: (id: string) => void;
  onUpdateItem: (
    id: string,
    patch: {
      title: string;
      description?: string;
      priority: OtherStuffPriority;
      subject?: string;
      isRoutine?: boolean;
    }
  ) => void;
  onDeleteItem: (id: string) => void;
  onResetRoutines?: (targetDateKey?: string, sectionName?: string) => void;
  onClearCompletedTodos?: () => void;
  routineTemplates?: MissionRoutineTemplate[];
  onSaveRoutineTemplate?: (payload: {
    name: string;
    steps: { title: string; description?: string; priority: OtherStuffPriority }[];
  }) => void;
  onApplyRoutineTemplate?: (template: MissionRoutineTemplate) => void;
  onDeleteRoutineTemplate?: (templateId: string) => void;
}

type ViewMode = 'all' | 'routines' | 'todos' | 'sets';
type StatusFilter = 'active' | 'done' | 'all';

const ORDER_STORAGE_KEY = 'ruvo_other_stuff_order_v1';

const PRESET_PARTS = [
  ...BUILTIN_DAILY_ROUTINE_SECTIONS,
  'Errands',
] as const;

const GENERAL_PART_LABEL = 'General To-Do';

const PRIORITY_UI: Record<
  OtherStuffPriority,
  {
    label: string;
    short: string;
    dot: string;
    text: string;
    rank: number;
  }
> = {
  high: {
    label: 'High Priority',
    short: 'High',
    dot: 'bg-rose-500',
    text: 'text-rose-600 dark:text-rose-400',
    rank: 0,
  },
  medium: {
    label: 'Medium Priority',
    short: 'Medium',
    dot: 'bg-violet-500',
    text: 'text-violet-600 dark:text-violet-400',
    rank: 1,
  },
  low: {
    label: 'Low Priority',
    short: 'Low',
    dot: 'bg-sky-500',
    text: 'text-sky-600 dark:text-sky-400',
    rank: 2,
  },
  none: {
    label: 'Normal',
    short: 'Normal',
    dot: 'bg-slate-400',
    text: 'text-slate-500 dark:text-slate-400',
    rank: 3,
  },
};

function loadSavedOrder(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ORDER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function saveOrder(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(ids.slice(0, 400)));
  } catch {
    // Ignore storage errors gracefully
  }
}

function formatShortDate(dateKey: string): string {
  if (!LIMITS.DATE_KEY_REGEX.test(dateKey)) return dateKey;
  return addDaysToDateKey(dateKey, 0).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function getPartIcon(partName: string) {
  const lower = partName.toLowerCase();
  if (lower.includes('morning')) return Sunrise;
  if (lower.includes('afternoon')) return Sun;
  if (lower.includes('night') || lower.includes('evening')) return Moon;
  if (lower.includes('hair') || lower.includes('care') || lower.includes('skin')) return Sparkles;
  if (lower === GENERAL_PART_LABEL.toLowerCase() || lower === 'errands') return ListChecks;
  return FolderKanban;
}

interface DraftRoutineStep {
  id: string;
  title: string;
  priority: OtherStuffPriority;
}

function makeDraftStepId(): string {
  return `rs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
}

export function OtherStuffCard({
  items,
  todayDateKey,
  realTodayKey,
  onAddItem,
  onToggleItem,
  onUpdateItem,
  onDeleteItem,
  onResetRoutines,
  onClearCompletedTodos,
  routineTemplates = [],
  onSaveRoutineTemplate,
  onApplyRoutineTemplate,
  onDeleteRoutineTemplate,
}: OtherStuffCardProps) {
  // Primary composer state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<OtherStuffPriority>('medium');
  const [selectedPart, setSelectedPart] = useState<string>('Morning Routine');
  const [customPartDraft, setCustomPartDraft] = useState('');
  const [draftIsRoutine, setDraftIsRoutine] = useState(true);
  const [showNotes, setShowNotes] = useState(false);

  // Navigation & filter state
  const [viewMode, setViewMode] = useState<ViewMode>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [itemOrder, setItemOrder] = useState<string[]>(() => loadSavedOrder());
  const [collapsedParts, setCollapsedParts] = useState<Record<string, boolean>>({});

  // Saved routine template builder state
  const [routineName, setRoutineName] = useState('');
  const [routineStepTitle, setRoutineStepTitle] = useState('');
  const [routineStepPriority, setRoutineStepPriority] = useState<OtherStuffPriority>('medium');
  const [routineSteps, setRoutineSteps] = useState<DraftRoutineStep[]>([]);

  // Inline item edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPriority, setEditPriority] = useState<OtherStuffPriority>('none');
  const [editPart, setEditPart] = useState<string>('');
  const [editIsRoutine, setEditIsRoutine] = useState<boolean>(true);

  const availableParts = useMemo(() => {
    const set = new Set<string>(PRESET_PARTS);
    for (const tpl of routineTemplates) {
      const clean = tpl.name.trim();
      if (clean) set.add(clean);
    }
    for (const item of items) {
      const clean = (item.subject ?? '').trim();
      if (clean) set.add(clean);
    }
    return Array.from(set);
  }, [items, routineTemplates]);

  const counts = useMemo(() => {
    let routinesTotal = 0;
    let routinesDone = 0;
    let todosTotal = 0;
    let todosDone = 0;

    for (const item of items) {
      const isRoutine = isOtherStuffDailyRoutine(item, routineTemplates);
      if (isRoutine) {
        routinesTotal += 1;
        if (item.completed) routinesDone += 1;
      } else {
        todosTotal += 1;
        if (item.completed) todosDone += 1;
      }
    }

    const total = items.length;
    const done = routinesDone + todosDone;
    const active = total - done;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    return {
      total,
      done,
      active,
      pct,
      routinesTotal,
      routinesDone,
      todosTotal,
      todosDone,
      todosActive: todosTotal - todosDone,
    };
  }, [items, routineTemplates]);

  const hasNewRealCalendarDay = Boolean(
    realTodayKey &&
      LIMITS.DATE_KEY_REGEX.test(realTodayKey) &&
      realTodayKey > todayDateKey &&
      counts.routinesDone > 0
  );

  const sortedItems = useMemo(() => {
    const orderIndex = new Map<string, number>();
    itemOrder.forEach((id, idx) => orderIndex.set(id, idx));
    return [...items].sort((a, b) => {
      const ai = orderIndex.get(a.id);
      const bi = orderIndex.get(b.id);
      if (ai !== undefined && bi !== undefined) return ai - bi;
      if (ai !== undefined) return -1;
      if (bi !== undefined) return 1;
      const pr = PRIORITY_UI[a.priority].rank - PRIORITY_UI[b.priority].rank;
      if (pr !== 0) return pr;
      return a.createdAtMs - b.createdAtMs;
    });
  }, [items, itemOrder]);

  const modeScopedItems = useMemo(() => {
    return sortedItems.filter((item) => {
      const isRoutine = isOtherStuffDailyRoutine(item, routineTemplates);
      if (viewMode === 'routines') return isRoutine;
      if (viewMode === 'todos') return !isRoutine;
      return true;
    });
  }, [sortedItems, viewMode, routineTemplates]);

  const scopedCounts = useMemo(() => {
    const done = modeScopedItems.filter((i) => i.completed).length;
    const total = modeScopedItems.length;
    return {
      active: total - done,
      done,
      total,
    };
  }, [modeScopedItems]);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return modeScopedItems.filter((item) => {
      if (statusFilter === 'active' && item.completed) return false;
      if (statusFilter === 'done' && !item.completed) return false;
      if (q) {
        const hay = `${item.title} ${item.description ?? ''} ${item.subject ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [modeScopedItems, statusFilter, searchQuery]);

  const groupedSections = useMemo(() => {
    const map = new Map<string, OtherStuffItem[]>();
    for (const item of visibleItems) {
      const key = (item.subject ?? '').trim() || GENERAL_PART_LABEL;
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    const presetRank = new Map<string, number>(PRESET_PARTS.map((name, idx) => [name, idx]));
    return Array.from(map.entries())
      .map(([name, sectionItems]) => {
        const allInPart = modeScopedItems.filter(
          (i) => ((i.subject ?? '').trim() || GENERAL_PART_LABEL) === name
        );
        const doneCount = allInPart.filter((i) => i.completed).length;
        const routineCount = allInPart.filter((i) =>
          isOtherStuffDailyRoutine(i, routineTemplates)
        ).length;
        return {
          name,
          items: sectionItems,
          doneCount,
          totalCount: allInPart.length,
          hasRoutines: routineCount > 0,
        };
      })
      .sort((a, b) => {
        const ra = presetRank.get(a.name) ?? (a.name === GENERAL_PART_LABEL ? 999 : 50);
        const rb = presetRank.get(b.name) ?? (b.name === GENERAL_PART_LABEL ? 999 : 50);
        if (ra !== rb) return ra - rb;
        return a.name.localeCompare(b.name);
      });
  }, [visibleItems, modeScopedItems, routineTemplates]);

  const handleSelectMode = (nextMode: ViewMode) => {
    setViewMode(nextMode);
    if (nextMode === 'routines') {
      setDraftIsRoutine(true);
      if (selectedPart === 'Errands' || selectedPart === GENERAL_PART_LABEL) {
        setSelectedPart('Morning Routine');
      }
    } else if (nextMode === 'todos') {
      setDraftIsRoutine(false);
      if (isSectionDefaultDailyRoutine(selectedPart, routineTemplates)) {
        setSelectedPart(GENERAL_PART_LABEL);
      }
    }
  };

  const handleChangeSelectedPart = (nextPart: string) => {
    setSelectedPart(nextPart);
    if (nextPart === '__custom__') return;
    setDraftIsRoutine(isSectionDefaultDailyRoutine(nextPart, routineTemplates));
  };

  const moveItemInSection = (sectionItems: OtherStuffItem[], itemId: string, direction: -1 | 1) => {
    const idx = sectionItems.findIndex((i) => i.id === itemId);
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sectionItems.length) return;

    const currentIds = sortedItems.map((i) => i.id);
    const aPos = currentIds.indexOf(sectionItems[idx].id);
    const bPos = currentIds.indexOf(sectionItems[swapIdx].id);
    if (aPos < 0 || bPos < 0) return;

    const nextIds = [...currentIds];
    [nextIds[aPos], nextIds[bPos]] = [nextIds[bPos], nextIds[aPos]];
    setItemOrder(nextIds);
    saveOrder(nextIds);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const finalPart =
      selectedPart === '__custom__'
        ? customPartDraft.trim().slice(0, 48)
        : selectedPart === GENERAL_PART_LABEL
        ? ''
        : selectedPart;
    onAddItem({
      title: cleanTitle,
      description: description.trim() || undefined,
      priority,
      dateKey: todayDateKey,
      subject: finalPart || undefined,
      isRoutine: draftIsRoutine,
    });
    setTitle('');
    setDescription('');
    setShowNotes(false);
    if (selectedPart === '__custom__' && finalPart) {
      setSelectedPart(finalPart);
      setCustomPartDraft('');
    }
  };

  const startEdit = (item: OtherStuffItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditDesc(item.description ?? '');
    setEditPriority(item.priority);
    setEditPart((item.subject ?? '').trim());
    setEditIsRoutine(isOtherStuffDailyRoutine(item, routineTemplates));
  };

  const saveEdit = (id: string) => {
    const clean = editTitle.trim();
    if (!clean) return;
    onUpdateItem(id, {
      title: clean,
      description: editDesc.trim() || undefined,
      priority: editPriority,
      subject: editPart.trim().slice(0, 48),
      isRoutine: editIsRoutine,
    });
    setEditingId(null);
  };

  const handleAddRoutineStep = () => {
    const clean = routineStepTitle.trim();
    if (!clean) return;
    setRoutineSteps((prev) => [
      ...prev,
      { id: makeDraftStepId(), title: clean, priority: routineStepPriority },
    ]);
    setRoutineStepTitle('');
  };

  const moveRoutineStep = (id: string, dir: -1 | 1) => {
    setRoutineSteps((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      const swapIdx = idx + dir;
      if (idx < 0 || swapIdx < 0 || swapIdx >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[swapIdx]] = [copy[swapIdx], copy[idx]];
      return copy;
    });
  };

  const handleSaveSectionAsRoutine = (sectionName: string) => {
    if (!onSaveRoutineTemplate) return;
    const allInPart = sortedItems.filter(
      (i) => ((i.subject ?? '').trim() || GENERAL_PART_LABEL) === sectionName
    );
    if (allInPart.length === 0) return;
    onSaveRoutineTemplate({
      name: sectionName === GENERAL_PART_LABEL ? 'Daily Routine' : sectionName,
      steps: allInPart.map((item) => ({
        title: item.title,
        ...(item.description ? { description: item.description } : {}),
        priority: item.priority,
      })),
    });
  };

  return (
    <section
      aria-labelledby="other-stuff-heading"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl overflow-hidden"
    >
      {/* Top Header + Mode Tabs */}
      <div className="px-4 sm:px-5 pt-4 pb-3.5 border-b border-slate-100 dark:border-[#1A2036] space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ListTodo className="w-4 h-4 text-violet-500 shrink-0" aria-hidden="true" />
              <h2
                id="other-stuff-heading"
                className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
              >
                Personal Routines &amp; To-Do List
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {counts.routinesTotal > 0 ? (
                <span>
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {counts.routinesDone}/{counts.routinesTotal}
                  </span>{' '}
                  daily {counts.routinesTotal === 1 ? 'routine' : 'routines'}
                </span>
              ) : (
                <span>No daily routines yet</span>
              )}
              <span aria-hidden="true"> · </span>
              <span>
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {counts.todosActive}
                </span>{' '}
                to-do {counts.todosActive === 1 ? 'item' : 'items'} left
              </span>
              <span aria-hidden="true"> · </span>
              <span className="text-emerald-600 dark:text-emerald-400">
                Routines auto-reset each new day
              </span>
            </p>
          </div>

          {/* Primary View Mode Switch */}
          <div
            role="tablist"
            aria-label="Personal list view"
            className="inline-flex flex-wrap items-center rounded-lg bg-slate-100 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] p-0.5 text-xs"
          >
            {(
              [
                { id: 'all', label: `All (${counts.total})` },
                { id: 'routines', label: `Routines (${counts.routinesTotal})` },
                { id: 'todos', label: `To-Do (${counts.todosTotal})` },
                ...(onSaveRoutineTemplate
                  ? [{ id: 'sets' as const, label: `Saved Sets (${routineTemplates.length})` }]
                  : []),
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={viewMode === tab.id}
                onClick={() => handleSelectMode(tab.id)}
                className={`px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  viewMode === tab.id
                    ? tab.id === 'sets'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-violet-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Clean Integrated Progress Track */}
        {counts.total > 0 && (
          <div className="flex items-center gap-2.5">
            <div
              className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-[#151B31] overflow-hidden"
              role="progressbar"
              aria-valuenow={counts.pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Personal routines and to-do completion"
            >
              <div
                className={`h-full transition-all duration-300 ${
                  counts.pct === 100 ? 'bg-emerald-500' : 'bg-violet-500'
                }`}
                style={{ width: `${counts.pct}%` }}
              />
            </div>
            <span className="font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
              {counts.done}/{counts.total} ({counts.pct}%)
            </span>
          </div>
        )}
      </div>

      {/* Real Calendar Midnight Notice (appears only when calendar date advanced ahead of active day & completed routines remain) */}
      {hasNewRealCalendarDay && onResetRoutines && (
        <div className="px-4 sm:px-5 py-2.5 bg-amber-500/[0.07] border-b border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
          <p className="text-amber-800 dark:text-amber-200">
            It&apos;s already <span className="font-semibold">{formatShortDate(realTodayKey!)}</span>{' '}
            while your checklist is on{' '}
            <span className="font-medium">{formatShortDate(todayDateKey)}</span>.
          </p>
          <button
            type="button"
            onClick={() => onResetRoutines(realTodayKey)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Routines for Today</span>
          </button>
        </div>
      )}

      {viewMode === 'sets' && onSaveRoutineTemplate ? (
        /* Saved Routine Templates View */
        <div className="divide-y divide-slate-100 dark:divide-[#1A2036]">
          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  Saved Daily Routine Sets
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Apply a routine set to add all its steps cleanly. Added steps repeat automatically every new day.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline"
              >
                Back to checklist
              </button>
            </div>

            {routineTemplates.length === 0 ? (
              <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                No saved routine sets yet. Build one below or click <strong>Save set</strong> on any checklist section.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-[#1A2036] border-t border-slate-100 dark:border-[#1A2036]">
                {routineTemplates.map((tpl) => (
                  <li
                    key={tpl.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p dir="auto" className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {tpl.name}
                      </p>
                      <p dir="auto" className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                        <span className="font-mono tabular-nums">{tpl.steps.length}</span>{' '}
                        {tpl.steps.length === 1 ? 'step' : 'steps'}
                        {tpl.steps.length > 0 &&
                          ` · ${tpl.steps
                            .slice(0, 4)
                            .map((s) => s.title)
                            .join(', ')}${tpl.steps.length > 4 ? '…' : ''}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {onApplyRoutineTemplate && (
                        <button
                          type="button"
                          onClick={() => {
                            onApplyRoutineTemplate(tpl);
                            setViewMode('all');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Add to Today</span>
                        </button>
                      )}
                      {onDeleteRoutineTemplate && (
                        <ConfirmDeleteButton
                          onConfirm={() => onDeleteRoutineTemplate(tpl.id)}
                          label="Delete"
                          ariaLabel={`Delete routine ${tpl.name}`}
                          confirmAriaLabel={`Confirm delete routine ${tpl.name}`}
                          className="px-2.5 py-1.5 rounded-lg text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                          confirmClassName="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white"
                          cancelClassName="px-2.5 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-[#171E36] text-slate-600 dark:text-slate-300"
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Create Routine Set Form */}
          <div className="p-4 sm:p-5 bg-slate-50/50 dark:bg-[#0B0F1A]/60 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Create a New Routine Set
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
              <input
                type="text"
                dir="auto"
                value={routineName}
                onChange={(e) => setRoutineName(e.target.value)}
                placeholder="Routine name (e.g., Hair Care, Morning Routine, Sleep Reset)"
                maxLength={LIMITS.MAX_TASK_TITLE_LEN}
                className="min-h-[38px] rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-3 py-1.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                disabled={!routineName.trim() || routineSteps.length === 0}
                onClick={() => {
                  const name = routineName.trim();
                  if (!name || routineSteps.length === 0) return;
                  onSaveRoutineTemplate({
                    name,
                    steps: routineSteps.map((s) => ({ title: s.title, priority: s.priority })),
                  });
                  setRoutineName('');
                  setRoutineSteps([]);
                  setRoutineStepTitle('');
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                Save Routine Set
              </button>
            </div>

            {routineSteps.length > 0 && (
              <ul className="divide-y divide-slate-200/70 dark:divide-[#1E243B] border border-slate-200 dark:border-[#1E243B] rounded-lg bg-white dark:bg-[#0D111E]">
                {routineSteps.map((st, idx) => (
                  <li key={st.id} className="flex items-center gap-2 px-3 py-2 text-xs">
                    <span className="font-mono text-[11px] text-slate-400 w-5 shrink-0 tabular-nums">
                      {idx + 1}.
                    </span>
                    <span dir="auto" className="flex-1 min-w-0 truncate text-slate-900 dark:text-white font-medium">
                      {st.title}
                    </span>
                    <select
                      value={st.priority}
                      onChange={(e) => {
                        const nextP = e.target.value as OtherStuffPriority;
                        setRoutineSteps((prev) =>
                          prev.map((row) => (row.id === st.id ? { ...row, priority: nextP } : row))
                        );
                      }}
                      aria-label={`Priority for step ${st.title}`}
                      className="rounded-md bg-slate-50 dark:bg-[#141A30] border border-slate-200 dark:border-[#242B45] px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200"
                    >
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                      <option value="none">Normal</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => moveRoutineStep(st.id, -1)}
                      disabled={idx === 0}
                      aria-label="Move step up"
                      className="w-7 h-7 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveRoutineStep(st.id, 1)}
                      disabled={idx === routineSteps.length - 1}
                      aria-label="Move step down"
                      className="w-7 h-7 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRoutineSteps((prev) => prev.filter((row) => row.id !== st.id))
                      }
                      aria-label={`Remove step ${st.title}`}
                      className="w-7 h-7 inline-flex items-center justify-center text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <input
                type="text"
                dir="auto"
                value={routineStepTitle}
                onChange={(e) => setRoutineStepTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddRoutineStep();
                  }
                }}
                placeholder="Add step in order (e.g., Cleanser, Hair oil, Prep bag)..."
                maxLength={LIMITS.MAX_TASK_TITLE_LEN}
                className="flex-1 min-w-[200px] min-h-[38px] rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
              <select
                value={routineStepPriority}
                onChange={(e) => setRoutineStepPriority(e.target.value as OtherStuffPriority)}
                aria-label="New routine step priority"
                className="min-h-[38px] rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
                <option value="none">Normal</option>
              </select>
              <button
                type="button"
                onClick={handleAddRoutineStep}
                disabled={!routineStepTitle.trim()}
                className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 disabled:opacity-40 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-semibold whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Step</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Main Checklist + Quick-Add View */
        <div>
          {/* Streamlined Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-4 sm:px-5 border-b border-slate-100 dark:border-[#1A2036] space-y-2.5"
          >
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <input
                type="text"
                dir="auto"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  draftIsRoutine
                    ? 'Add daily routine step (resets unchecked tomorrow)...'
                    : 'Add a one-off to-do or errand...'
                }
                aria-label="New routine or to-do item"
                maxLength={LIMITS.MAX_TASK_TITLE_LEN}
                className="flex-1 min-w-[200px] min-h-[42px] rounded-lg bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
              />
              <button
                type="submit"
                disabled={!title.trim()}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>{draftIsRoutine ? 'Add Routine' : 'Add To-Do'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {/* Explicit Repeat Mode Switch */}
                <div
                  role="group"
                  aria-label="Item frequency"
                  className="inline-flex rounded-lg bg-slate-100 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] p-0.5 text-[11px]"
                >
                  <button
                    type="button"
                    aria-pressed={draftIsRoutine}
                    onClick={() => setDraftIsRoutine(true)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                      draftIsRoutine
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Repeat className="w-3 h-3" aria-hidden="true" />
                    <span>Daily Routine</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={!draftIsRoutine}
                    onClick={() => setDraftIsRoutine(false)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                      !draftIsRoutine
                        ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <ListChecks className="w-3 h-3" aria-hidden="true" />
                    <span>One-Off To-Do</span>
                  </button>
                </div>

                <select
                  value={selectedPart}
                  onChange={(e) => handleChangeSelectedPart(e.target.value)}
                  aria-label="Section or part"
                  className="min-h-[32px] rounded-lg bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-violet-500"
                >
                  {availableParts.map((part) => (
                    <option key={part} value={part}>
                      {part}
                    </option>
                  ))}
                  <option value={GENERAL_PART_LABEL}>{GENERAL_PART_LABEL}</option>
                  <option value="__custom__">+ New section…</option>
                </select>

                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as OtherStuffPriority)}
                  aria-label="Item priority"
                  className="min-h-[32px] rounded-lg bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-violet-500"
                >
                  <option value="high">High priority</option>
                  <option value="medium">Medium priority</option>
                  <option value="low">Low priority</option>
                  <option value="none">Normal priority</option>
                </select>

                <button
                  type="button"
                  onClick={() => setShowNotes((v) => !v)}
                  className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    showNotes
                      ? 'bg-violet-500/10 text-violet-600 dark:text-violet-300 border-violet-500/30'
                      : 'bg-slate-50 dark:bg-[#111629] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45]'
                  }`}
                >
                  {showNotes ? 'Hide Note' : '+ Note'}
                </button>
              </div>
            </div>

            {selectedPart === '__custom__' && (
              <input
                type="text"
                dir="auto"
                value={customPartDraft}
                onChange={(e) => setCustomPartDraft(e.target.value)}
                placeholder="New section name (e.g., Skincare, Gym Prep, Desk Reset)..."
                maxLength={48}
                className="w-full sm:max-w-xs min-h-[36px] rounded-lg bg-slate-50 dark:bg-[#101526] border border-violet-500/40 px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
              />
            )}

            {showNotes && (
              <textarea
                rows={2}
                dir="auto"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional note or details..."
                maxLength={LIMITS.MAX_OTHER_DESC_LEN}
                className="w-full rounded-lg bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-500 resize-y"
              />
            )}
          </form>

          {/* Secondary Toolbar: Active/Done/All Filter + Search + Batch Reset/Clear Actions */}
          {items.length > 0 && (
            <div className="px-4 sm:px-5 py-2.5 bg-slate-50/55 dark:bg-[#0B0F1A]/60 border-b border-slate-100 dark:border-[#1A2036] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-white dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] p-0.5 text-[11px]">
                  {(['active', 'done', 'all'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setStatusFilter(tab)}
                      className={`px-2.5 py-1 rounded-md font-medium capitalize transition-colors tabular-nums ${
                        statusFilter === tab
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {tab === 'active'
                        ? `Active (${scopedCounts.active})`
                        : tab === 'done'
                        ? `Done (${scopedCounts.done})`
                        : `All (${scopedCounts.total})`}
                    </button>
                  ))}
                </div>

                {modeScopedItems.length > 5 && (
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      dir="auto"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter list..."
                      aria-label="Filter personal routines and to-dos"
                      className="min-h-[30px] pl-7 pr-2.5 py-1 rounded-lg bg-white dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500 w-36 sm:w-44"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onResetRoutines && counts.routinesDone > 0 && (
                  <button
                    type="button"
                    onClick={() => onResetRoutines(todayDateKey)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset routines ({counts.routinesDone})</span>
                  </button>
                )}
                {onClearCompletedTodos && counts.todosDone > 0 && (
                  <button
                    type="button"
                    onClick={onClearCompletedTodos}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#171E36] transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                    <span>Clear done to-dos ({counts.todosDone})</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Checklist Body */}
          {groupedSections.length === 0 ? (
            <div className="px-4 sm:px-5 py-8 text-center space-y-1.5">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {searchQuery.trim()
                  ? 'No items match your filter.'
                  : statusFilter === 'done'
                  ? 'Nothing completed here yet.'
                  : statusFilter === 'active' && modeScopedItems.length > 0
                  ? viewMode === 'routines'
                    ? 'All daily routines are completed for today.'
                    : 'All active items are checked off.'
                  : viewMode === 'routines'
                  ? 'No daily routines added yet.'
                  : viewMode === 'todos'
                  ? 'No one-off to-dos added yet.'
                  : 'Your personal routines and to-do list is empty.'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {statusFilter === 'active' && modeScopedItems.length > 0 ? (
                  <>
                    Switch to <strong>Done</strong> or <strong>All</strong> to review checked steps, or{' '}
                    {onResetRoutines && counts.routinesDone > 0
                      ? 'reset your routines anytime.'
                      : 'they will reset automatically on your next new day.'}
                  </>
                ) : (
                  <>
                    Use <strong>Daily Routine</strong> for habits that reset automatically every new day, and{' '}
                    <strong>One-Off To-Do</strong> for single errands.
                  </>
                )}
              </p>
            </div>
          ) : (
            <div>
              {groupedSections.map((section) => {
                const PartIcon = getPartIcon(section.name);
                const isCollapsed = Boolean(collapsedParts[section.name]);

                return (
                  <div key={section.name}>
                    {/* Clean Section Header Band (no nested box borders) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 bg-slate-50/85 dark:bg-[#111629]/80 border-b border-slate-100 dark:border-[#1A2036]">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedParts((prev) => ({
                            ...prev,
                            [section.name]: !prev[section.name],
                          }))
                        }
                        className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:text-violet-600 dark:hover:text-violet-300 transition-colors"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        )}
                        <PartIcon className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
                        <span dir="auto">{section.name}</span>
                        <span className="font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                          {section.doneCount}/{section.totalCount}
                        </span>
                      </button>

                      <div className="flex items-center gap-2">
                        {onResetRoutines && section.doneCount > 0 && section.hasRoutines && (
                          <button
                            type="button"
                            onClick={() => onResetRoutines(todayDateKey, section.name)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-[#1A2038] transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            <span>Reset</span>
                          </button>
                        )}
                        {onSaveRoutineTemplate && section.totalCount > 0 && (
                          <button
                            type="button"
                            onClick={() => handleSaveSectionAsRoutine(section.name)}
                            title={`Save "${section.name}" as a reusable routine set`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 transition-colors"
                          >
                            <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Save set</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {!isCollapsed && (
                      <ul className="divide-y divide-slate-100 dark:divide-[#1A2036]">
                        {section.items.map((item, idx) => {
                          const pStyle = PRIORITY_UI[item.priority];
                          const isEditing = editingId === item.id;
                          const isRoutine = isOtherStuffDailyRoutine(item, routineTemplates);

                          if (isEditing) {
                            return (
                              <li
                                key={item.id}
                                className="px-4 sm:px-5 py-3.5 bg-slate-50/70 dark:bg-[#11172B] space-y-2.5"
                              >
                                <input
                                  type="text"
                                  dir="auto"
                                  value={editTitle}
                                  onChange={(e) => setEditTitle(e.target.value)}
                                  maxLength={LIMITS.MAX_TASK_TITLE_LEN}
                                  className="w-full min-h-[38px] rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-3 py-1.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                                />
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                  <select
                                    value={editPart || GENERAL_PART_LABEL}
                                    onChange={(e) =>
                                      setEditPart(
                                        e.target.value === GENERAL_PART_LABEL ? '' : e.target.value
                                      )
                                    }
                                    aria-label="Edit section"
                                    className="min-h-[36px] rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                                  >
                                    {availableParts.map((part) => (
                                      <option key={part} value={part}>
                                        {part}
                                      </option>
                                    ))}
                                    <option value={GENERAL_PART_LABEL}>{GENERAL_PART_LABEL}</option>
                                  </select>
                                  <select
                                    value={editPriority}
                                    onChange={(e) =>
                                      setEditPriority(e.target.value as OtherStuffPriority)
                                    }
                                    aria-label="Edit priority"
                                    className="min-h-[36px] rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                                  >
                                    <option value="high">High priority</option>
                                    <option value="medium">Medium priority</option>
                                    <option value="low">Low priority</option>
                                    <option value="none">Normal priority</option>
                                  </select>
                                  <select
                                    value={editIsRoutine ? 'routine' : 'todo'}
                                    onChange={(e) => setEditIsRoutine(e.target.value === 'routine')}
                                    aria-label="Edit frequency"
                                    className="min-h-[36px] rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                                  >
                                    <option value="routine">Daily Routine (resets daily)</option>
                                    <option value="todo">One-Off To-Do</option>
                                  </select>
                                </div>
                                <textarea
                                  rows={2}
                                  dir="auto"
                                  value={editDesc}
                                  onChange={(e) => setEditDesc(e.target.value)}
                                  placeholder="Optional note..."
                                  maxLength={LIMITS.MAX_OTHER_DESC_LEN}
                                  className="w-full rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-3 py-1.5 text-xs text-slate-900 dark:text-white resize-y"
                                />
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingId(null)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    <span>Cancel</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => saveEdit(item.id)}
                                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg"
                                  >
                                    Save
                                  </button>
                                </div>
                              </li>
                            );
                          }

                          return (
                            <li
                              key={item.id}
                              className="px-4 sm:px-5 py-3 flex items-start justify-between gap-2.5 hover:bg-slate-50/70 dark:hover:bg-[#12182B]/65 transition-colors"
                            >
                              <div className="flex items-start gap-2 min-w-0 flex-1">
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={item.completed}
                                  onClick={() => onToggleItem(item.id)}
                                  aria-label={
                                    item.completed
                                      ? `Mark "${item.title}" active`
                                      : `Complete "${item.title}"`
                                  }
                                  className="w-8 h-8 -ml-1.5 -mt-1 flex items-center justify-center shrink-0 rounded-lg hover:bg-emerald-500/10 transition-colors"
                                >
                                  <span
                                    className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors ${
                                      item.completed
                                        ? 'bg-emerald-600 border-emerald-600 text-white'
                                        : 'border-slate-300 dark:border-[#344066] bg-white dark:bg-[#0B0F1A]'
                                    }`}
                                  >
                                    {item.completed && (
                                      <Check className="w-3 h-3" strokeWidth={2.75} aria-hidden="true" />
                                    )}
                                  </span>
                                </button>

                                <div className="min-w-0 flex-1 pt-0.5 space-y-1">
                                  <p
                                    dir="auto"
                                    className={`text-sm font-medium break-words leading-snug ${
                                      item.completed
                                        ? 'line-through text-slate-400 dark:text-slate-500'
                                        : 'text-slate-900 dark:text-white'
                                    }`}
                                  >
                                    {item.title}
                                  </p>

                                  {item.description && (
                                    <p
                                      dir="auto"
                                      className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words"
                                    >
                                      {item.description}
                                    </p>
                                  )}

                                  {/* Unboxed quiet metadata line */}
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                    {item.priority !== 'none' && (
                                      <span className={`inline-flex items-center gap-1 font-medium ${pStyle.text}`}>
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${pStyle.dot}`}
                                          aria-hidden="true"
                                        />
                                        <span>{pStyle.short}</span>
                                      </span>
                                    )}
                                    {item.priority !== 'none' && <span aria-hidden="true">·</span>}
                                    <span className={isRoutine ? 'text-emerald-600 dark:text-emerald-400 font-medium' : ''}>
                                      {isRoutine ? 'Daily routine' : 'One-off'}
                                    </span>
                                    {item.fromCalendar && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-300 font-medium">
                                          <CalendarCheck2 className="w-3 h-3" aria-hidden="true" />
                                          <span>
                                            Calendar
                                            {item.startTime ? ` ${formatTime12h(item.startTime)}` : ''}
                                          </span>
                                        </span>
                                      </>
                                    )}
                                    {!isRoutine && item.dateKey !== todayDateKey && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>From {formatShortDate(item.dateKey)}</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => moveItemInSection(section.items, item.id, -1)}
                                  disabled={idx === 0}
                                  aria-label={`Move ${item.title} up`}
                                  title="Move up"
                                  className="w-8 h-8 inline-flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-25 rounded-lg transition-colors"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveItemInSection(section.items, item.id, 1)}
                                  disabled={idx === section.items.length - 1}
                                  aria-label={`Move ${item.title} down`}
                                  title="Move down"
                                  className="w-8 h-8 inline-flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-25 rounded-lg transition-colors"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEdit(item)}
                                  aria-label={`Edit ${item.title}`}
                                  className="w-8 h-8 inline-flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <ConfirmDeleteButton
                                  onConfirm={() => onDeleteItem(item.id)}
                                  ariaLabel={`Delete ${item.title}`}
                                  compact
                                />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
