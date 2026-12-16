'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Flag,
  FolderKanban,
  ListTodo,
  Moon,
  Pencil,
  Plus,
  Repeat,
  Sparkles,
  Sun,
  Sunrise,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import {
  addDaysToDateKey,
  LIMITS,
  type MissionRoutineTemplate,
  type OtherStuffItem,
  type OtherStuffPriority,
} from '@/lib/daily-tracker';

interface OtherStuffCardProps {
  items: OtherStuffItem[];
  todayDateKey: string;
  onAddItem: (payload: {
    title: string;
    description?: string;
    priority: OtherStuffPriority;
    dateKey: string;
    subject?: string;
  }) => void;
  onToggleItem: (id: string) => void;
  onUpdateItem: (
    id: string,
    patch: { title: string; description?: string; priority: OtherStuffPriority; subject?: string }
  ) => void;
  onDeleteItem: (id: string) => void;
  routineTemplates?: MissionRoutineTemplate[];
  onSaveRoutineTemplate?: (payload: {
    name: string;
    steps: { title: string; description?: string; priority: OtherStuffPriority }[];
  }) => void;
  onApplyRoutineTemplate?: (template: MissionRoutineTemplate) => void;
  onDeleteRoutineTemplate?: (templateId: string) => void;
}

const ORDER_STORAGE_KEY = 'ruvo_other_stuff_order_v1';

const PRESET_PARTS = [
  'Morning Routine',
  'Afternoon',
  'Night Routine',
  'Self-Care & Hair',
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
    cardBg: string;
    rank: number;
  }
> = {
  high: {
    label: 'High Priority',
    short: 'High',
    dot: 'bg-rose-500',
    text: 'text-rose-600 dark:text-rose-400',
    cardBg: 'border-rose-500/35 bg-rose-500/[0.04]',
    rank: 0,
  },
  medium: {
    label: 'Medium Priority',
    short: 'Medium',
    dot: 'bg-violet-500',
    text: 'text-violet-600 dark:text-violet-300',
    cardBg: 'border-violet-500/30 bg-violet-500/[0.04]',
    rank: 1,
  },
  low: {
    label: 'Low Priority',
    short: 'Low',
    dot: 'bg-sky-500',
    text: 'text-sky-600 dark:text-sky-400',
    cardBg: 'border-sky-500/30 bg-sky-500/[0.03]',
    rank: 2,
  },
  none: {
    label: 'No Priority',
    short: 'None',
    dot: 'bg-slate-400',
    text: 'text-slate-500 dark:text-slate-400',
    cardBg: 'border-slate-200 dark:border-[#1E243B] bg-slate-50/50 dark:bg-[#111629]',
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
  onAddItem,
  onToggleItem,
  onUpdateItem,
  onDeleteItem,
  routineTemplates = [],
  onSaveRoutineTemplate,
  onApplyRoutineTemplate,
  onDeleteRoutineTemplate,
}: OtherStuffCardProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<OtherStuffPriority>('medium');
  const [selectedPart, setSelectedPart] = useState<string>('Morning Routine');
  const [customPartDraft, setCustomPartDraft] = useState('');
  const [showNotes, setShowNotes] = useState(false);

  const [itemOrder, setItemOrder] = useState<string[]>(() => loadSavedOrder());
  const [collapsedParts, setCollapsedParts] = useState<Record<string, boolean>>({});
  const [viewFilter, setViewFilter] = useState<'active' | 'done' | 'all'>('active');

  // Structured Routine Builder state
  const [showRoutines, setShowRoutines] = useState(false);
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

  const availableParts = useMemo(() => {
    const set = new Set<string>(PRESET_PARTS);
    for (const item of items) {
      const clean = (item.subject ?? '').trim();
      if (clean) set.add(clean);
    }
    return Array.from(set);
  }, [items]);

  const counts = useMemo(() => {
    const active = items.filter((i) => !i.completed).length;
    const done = items.length - active;
    return { active, done, total: items.length };
  }, [items]);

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

  const visibleItems = useMemo(() => {
    return sortedItems.filter((item) => {
      if (viewFilter === 'active') return !item.completed;
      if (viewFilter === 'done') return item.completed;
      return true;
    });
  }, [sortedItems, viewFilter]);

  const groupedSections = useMemo(() => {
    const map = new Map<string, OtherStuffItem[]>();
    for (const item of visibleItems) {
      const key = (item.subject ?? '').trim() || GENERAL_PART_LABEL;
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    const presetRank = new Map<string, number>(
      PRESET_PARTS.map((name, idx) => [name, idx])
    );
    return Array.from(map.entries())
      .map(([name, sectionItems]) => {
        const allInPart = sortedItems.filter(
          (i) => ((i.subject ?? '').trim() || GENERAL_PART_LABEL) === name
        );
        const doneCount = allInPart.filter((i) => i.completed).length;
        return { name, items: sectionItems, doneCount, totalCount: allInPart.length };
      })
      .sort((a, b) => {
        const ra = presetRank.get(a.name) ?? (a.name === GENERAL_PART_LABEL ? 999 : 50);
        const rb = presetRank.get(b.name) ?? (b.name === GENERAL_PART_LABEL ? 999 : 50);
        if (ra !== rb) return ra - rb;
        return a.name.localeCompare(b.name);
      });
  }, [visibleItems, sortedItems]);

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
  };

  const saveEdit = (id: string) => {
    const clean = editTitle.trim();
    if (!clean) return;
    onUpdateItem(id, {
      title: clean,
      description: editDesc.trim() || undefined,
      priority: editPriority,
      subject: editPart.trim().slice(0, 48),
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
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ListTodo className="w-4 h-4 text-violet-500" aria-hidden="true" />
            <h2
              id="other-stuff-heading"
              className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
            >
              Personal Routines &amp; To-Do List
            </h2>
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
              Separate from Overall %
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Organize your day into parts like Morning, Hair Care, Night, or Errands — reorder steps &amp; save them as reusable routines
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSaveRoutineTemplate && (
            <button
              type="button"
              onClick={() => setShowRoutines((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                showRoutines
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : 'bg-slate-100 dark:bg-[#111629] border-slate-200 dark:border-[#242B45] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#18203A]'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Routines ({routineTemplates.length})</span>
            </button>
          )}
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] p-0.5 text-xs">
            {(['active', 'done', 'all'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setViewFilter(tab)}
                className={`px-2.5 py-1 rounded-md font-medium capitalize transition-colors ${
                  viewFilter === tab
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {tab === 'active'
                  ? `Active (${counts.active})`
                  : tab === 'done'
                  ? `Done (${counts.done})`
                  : `All (${counts.total})`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Structured Routine Builder */}
      {showRoutines && onSaveRoutineTemplate && (
        <div className="p-4 rounded-xl bg-emerald-500/[0.04] border border-emerald-500/25 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Build a Reusable Routine
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Add steps in order with priorities (e.g., Hair Care, Morning Routine, Night Routine). When applied, all steps go into their own section.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowRoutines(false)}
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              aria-label="Close routines panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
            <input
              type="text"
              value={routineName}
              onChange={(e) => setRoutineName(e.target.value)}
              placeholder="Routine name (e.g. Hair Care, Morning Routine, Night Routine)"
              maxLength={LIMITS.MAX_TASK_TITLE_LEN}
              className="rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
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
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-semibold transition-colors"
            >
              Save Routine
            </button>
          </div>

          {/* Step rows in builder */}
          {routineSteps.length > 0 && (
            <div className="space-y-1.5">
              {routineSteps.map((st, idx) => (
                <div
                  key={st.id}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] text-xs"
                >
                  <span className="font-mono text-[11px] text-slate-400 w-4 shrink-0 tabular-nums">
                    {idx + 1}.
                  </span>
                  <span className="flex-1 min-w-0 truncate text-slate-900 dark:text-white font-medium">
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
                    className="rounded-md bg-slate-50 dark:bg-[#141A30] border border-slate-200 dark:border-[#242B45] px-1.5 py-0.5 text-[11px] text-slate-700 dark:text-slate-200"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                    <option value="none">None</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => moveRoutineStep(st.id, -1)}
                    disabled={idx === 0}
                    aria-label="Move step up"
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveRoutineStep(st.id, 1)}
                    disabled={idx === routineSteps.length - 1}
                    aria-label="Move step down"
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRoutineSteps((prev) => prev.filter((row) => row.id !== st.id))
                    }
                    aria-label={`Remove step ${st.title}`}
                    className="p-1 text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Add step row */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              type="text"
              value={routineStepTitle}
              onChange={(e) => setRoutineStepTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddRoutineStep();
                }
              }}
              placeholder="Add a step (e.g., Shampoo, Conditioner, Apply oil)..."
              maxLength={LIMITS.MAX_TASK_TITLE_LEN}
              className="flex-1 min-w-[180px] rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            />
            <select
              value={routineStepPriority}
              onChange={(e) => setRoutineStepPriority(e.target.value as OtherStuffPriority)}
              aria-label="New routine step priority"
              className="rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
              <option value="none">None</option>
            </select>
            <button
              type="button"
              onClick={handleAddRoutineStep}
              disabled={!routineStepTitle.trim()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 disabled:opacity-40 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-semibold whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Step</span>
            </button>
          </div>

          {/* Saved Routines List */}
          {routineTemplates.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-emerald-500/15">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Saved Routines
              </p>
              {routineTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {tpl.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tpl.steps.length} {tpl.steps.length === 1 ? 'step' : 'steps'}
                      {tpl.steps.slice(0, 3).length > 0 &&
                        ` · ${tpl.steps
                          .slice(0, 3)
                          .map((s) => s.title)
                          .join(', ')}${tpl.steps.length > 3 ? '…' : ''}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onApplyRoutineTemplate && (
                      <button
                        type="button"
                        onClick={() => onApplyRoutineTemplate(tpl)}
                        className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold"
                      >
                        Add to Today
                      </button>
                    )}
                    {onDeleteRoutineTemplate && (
                      <ConfirmDeleteButton
                        onConfirm={() => onDeleteRoutineTemplate(tpl.id)}
                        label="Delete"
                        ariaLabel={`Delete routine ${tpl.name}`}
                        confirmAriaLabel={`Confirm delete routine ${tpl.name}`}
                        className="px-2 py-1 rounded-md text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                        confirmClassName="px-2 py-1 rounded-md text-[11px] font-semibold bg-rose-600 text-white"
                        cancelClassName="px-2 py-1 rounded-md text-[11px] bg-slate-100 dark:bg-[#171E36] text-slate-600 dark:text-slate-300"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Organized Add Bar */}
      <form onSubmit={handleSubmit} className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a to-do step (e.g., Wash face, Apply hair oil, Pick up laundry)..."
            aria-label="New routine or to-do item"
            maxLength={LIMITS.MAX_TASK_TITLE_LEN}
            className="flex-1 min-w-[200px] rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
          />

          <select
            value={selectedPart}
            onChange={(e) => setSelectedPart(e.target.value)}
            aria-label="Section or part"
            className="rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-violet-500"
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
            className="rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-violet-500"
          >
            <option value="high">High priority</option>
            <option value="medium">Medium priority</option>
            <option value="low">Low priority</option>
            <option value="none">No priority</option>
          </select>

          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            className={`px-2.5 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
              showNotes
                ? 'bg-violet-500/10 text-violet-600 dark:text-violet-300 border-violet-500/30'
                : 'bg-slate-50 dark:bg-[#111629] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45]'
            }`}
          >
            Notes
          </button>

          <button
            type="submit"
            disabled={!title.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-45 rounded-xl transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>

        {selectedPart === '__custom__' && (
          <input
            type="text"
            value={customPartDraft}
            onChange={(e) => setCustomPartDraft(e.target.value)}
            placeholder="New section name (e.g., Hair Care, Skincare, Gym Prep)..."
            maxLength={48}
            className="w-full sm:max-w-xs rounded-lg bg-slate-50 dark:bg-[#101526] border border-violet-500/40 px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
          />
        )}

        {showNotes && (
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional note or reminder..."
            maxLength={LIMITS.MAX_OTHER_DESC_LEN}
            className="w-full rounded-lg bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-500 resize-y"
          />
        )}
      </form>

      {/* Grouped Sections */}
      {groupedSections.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 dark:border-[#242B45] bg-slate-50/45 dark:bg-[#0B0F1A] px-4 py-5 text-xs text-slate-500 dark:text-slate-400 space-y-1">
          <p className="font-medium text-slate-700 dark:text-slate-200">
            {viewFilter === 'done' ? 'No completed steps yet.' : 'Your personal list is empty.'}
          </p>
          <p>
            Pick a section above (like <strong>Morning Routine</strong>, <strong>Self-Care &amp; Hair</strong>, or <strong>Night Routine</strong>), choose a priority, and add steps in order. You can save any section as a reusable routine anytime.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {groupedSections.map((section) => {
            const PartIcon = getPartIcon(section.name);
            const isCollapsed = Boolean(collapsedParts[section.name]);

            return (
              <div
                key={section.name}
                className="rounded-xl border border-slate-200 dark:border-[#1E243B] bg-slate-50/40 dark:bg-[#0B0F1D] overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-100/60 dark:bg-[#11172A]/80 border-b border-slate-200/70 dark:border-[#1E243B]/80">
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
                    <span>{section.name}</span>
                    <span className="font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                      {section.doneCount}/{section.totalCount}
                    </span>
                  </button>

                  {onSaveRoutineTemplate && section.totalCount > 0 && (
                    <button
                      type="button"
                      onClick={() => handleSaveSectionAsRoutine(section.name)}
                      title={`Save "${section.name}" as a reusable routine template`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 transition-colors"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Save as Routine</span>
                    </button>
                  )}
                </div>

                {!isCollapsed && (
                  <ul className="p-2.5 space-y-2">
                    {section.items.map((item, idx) => {
                      const pStyle = PRIORITY_UI[item.priority];
                      const isEditing = editingId === item.id;

                      if (isEditing) {
                        return (
                          <li
                            key={item.id}
                            className="rounded-xl border border-violet-500/40 bg-white dark:bg-[#12172B] p-3 space-y-2"
                          >
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              maxLength={LIMITS.MAX_TASK_TITLE_LEN}
                              className="w-full rounded-lg bg-slate-50 dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-3 py-1.5 text-sm text-slate-900 dark:text-white"
                            />
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <select
                                value={editPart || GENERAL_PART_LABEL}
                                onChange={(e) =>
                                  setEditPart(
                                    e.target.value === GENERAL_PART_LABEL ? '' : e.target.value
                                  )
                                }
                                className="rounded-lg bg-slate-50 dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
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
                                className="rounded-lg bg-slate-50 dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                              >
                                <option value="high">High priority</option>
                                <option value="medium">Medium priority</option>
                                <option value="low">Low priority</option>
                                <option value="none">No priority</option>
                              </select>
                            </div>
                            <textarea
                              rows={2}
                              value={editDesc}
                              onChange={(e) => setEditDesc(e.target.value)}
                              placeholder="Optional note..."
                              maxLength={LIMITS.MAX_OTHER_DESC_LEN}
                              className="w-full rounded-lg bg-slate-50 dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-3 py-1.5 text-xs text-slate-900 dark:text-white resize-y"
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                              >
                                <X className="w-3 h-3" />
                                <span>Cancel</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => saveEdit(item.id)}
                                className="px-3 py-1 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg"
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
                          className={`rounded-xl border px-3 py-2.5 flex items-start justify-between gap-2.5 transition-colors ${pStyle.cardBg}`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => onToggleItem(item.id)}
                              aria-label={
                                item.completed
                                  ? `Mark "${item.title}" active`
                                  : `Complete "${item.title}"`
                              }
                              className="mt-0.5 text-slate-400 hover:text-emerald-500 shrink-0 transition-colors"
                            >
                              {item.completed ? (
                                <CheckCircle2
                                  className="w-4 h-4 text-emerald-500"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Circle className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>

                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`text-sm font-medium break-words ${
                                    item.completed
                                      ? 'line-through text-slate-400 dark:text-slate-500'
                                      : 'text-slate-900 dark:text-white'
                                  }`}
                                >
                                  {item.title}
                                </span>
                                {item.priority !== 'none' && (
                                  <span
                                    className={`inline-flex items-center gap-1 text-[11px] font-semibold ${pStyle.text}`}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${pStyle.dot}`}
                                      aria-hidden="true"
                                    />
                                    <Flag className="w-3 h-3" aria-hidden="true" />
                                    <span>{pStyle.short}</span>
                                  </span>
                                )}
                              </div>

                              {item.description && (
                                <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words">
                                  {item.description}
                                </p>
                              )}

                              {(item.fromCalendar || item.dateKey !== todayDateKey) && (
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                                  {item.fromCalendar && (
                                    <span className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-300 font-medium">
                                      <CalendarCheck2 className="w-3 h-3" aria-hidden="true" />
                                      <span>From Calendar</span>
                                    </span>
                                  )}
                                  {item.dateKey !== todayDateKey && (
                                    <span>{formatShortDate(item.dateKey)}</span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => moveItemInSection(section.items, item.id, -1)}
                              disabled={idx === 0}
                              aria-label={`Move ${item.title} up`}
                              title="Move up"
                              className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-25 rounded-md transition-colors"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveItemInSection(section.items, item.id, 1)}
                              disabled={idx === section.items.length - 1}
                              aria-label={`Move ${item.title} down`}
                              title="Move down"
                              className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-25 rounded-md transition-colors"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              aria-label={`Edit ${item.title}`}
                              className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-md transition-colors"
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
    </section>
  );
}
