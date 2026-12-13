'use client';

import React, { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  Circle,
  Clock,
  Flag,
  ListTodo,
  Pencil,
  Plus,
  Repeat,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import {
  addDaysToDateKey,
  formatTime12h,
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
  }) => void;
  onToggleItem: (id: string) => void;
  onUpdateItem: (
    id: string,
    patch: { title: string; description?: string; priority: OtherStuffPriority }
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

const PRIORITY_UI: Record<
  OtherStuffPriority,
  {
    label: string;
    dot: string;
    text: string;
    cardBg: string;
  }
> = {
  none: {
    label: 'Regular',
    dot: 'bg-slate-400',
    text: 'text-slate-500 dark:text-slate-400',
    cardBg: 'border-slate-200 dark:border-[#1E243B] bg-slate-50/50 dark:bg-[#111629]',
  },
  high: {
    label: 'High Priority',
    dot: 'bg-rose-500',
    text: 'text-rose-600 dark:text-rose-400',
    cardBg: 'border-rose-500/35 bg-rose-500/[0.04]',
  },
  medium: {
    label: 'Medium Priority',
    dot: 'bg-violet-500',
    text: 'text-violet-600 dark:text-violet-300',
    cardBg: 'border-violet-500/30 bg-violet-500/[0.04]',
  },
  low: {
    label: 'Low Priority',
    dot: 'bg-sky-500',
    text: 'text-sky-600 dark:text-sky-400',
    cardBg: 'border-sky-500/30 bg-sky-500/[0.03]',
  },
};

function formatShortDate(dateKey: string): string {
  if (!LIMITS.DATE_KEY_REGEX.test(dateKey)) return dateKey;
  return addDaysToDateKey(dateKey, 0).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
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
  const [priority, setPriority] = useState<OtherStuffPriority>('none');
  const [customDateKey, setCustomDateKey] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [showRoutines, setShowRoutines] = useState(false);
  const [routineName, setRoutineName] = useState('');
  const [routineStepsText, setRoutineStepsText] = useState('');
  const [viewFilter, setViewFilter] = useState<'active' | 'done' | 'all'>('active');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPriority, setEditPriority] = useState<OtherStuffPriority>('none');

  const effectiveDateKey =
    customDateKey && LIMITS.DATE_KEY_REGEX.test(customDateKey) ? customDateKey : todayDateKey;

  const counts = useMemo(() => {
    const active = items.filter((i) => !i.completed).length;
    const done = items.length - active;
    return { active, done, total: items.length };
  }, [items]);

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (viewFilter === 'active') {
        return !item.completed;
      }
      if (viewFilter === 'done') {
        return item.completed;
      }
      return true;
    });
  }, [items, viewFilter]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    onAddItem({
      title: cleanTitle,
      description: description.trim() || undefined,
      priority,
      dateKey: effectiveDateKey,
    });
    setTitle('');
    setDescription('');
    setPriority('none');
    setCustomDateKey(null);
  };

  const startEdit = (item: OtherStuffItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditDesc(item.description ?? '');
    setEditPriority(item.priority);
  };

  const saveEdit = (id: string) => {
    const clean = editTitle.trim();
    if (!clean) return;
    onUpdateItem(id, {
      title: clean,
      description: editDesc.trim() || undefined,
      priority: editPriority,
    });
    setEditingId(null);
  };

  return (
    <section
      aria-labelledby="other-stuff-heading"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ListTodo className="w-4 h-4 text-violet-500" aria-hidden="true" />
            <h2
              id="other-stuff-heading"
              className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
            >
              Daily Missions (Other Stuff)
            </h2>
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
              Separate from Overall %
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Personal daily missions &amp; routine templates · Tracked in their own Insights tab without affecting Ruvo&apos;s overall score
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
            <button
              type="button"
              onClick={() => setViewFilter('active')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewFilter === 'active'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Active ({counts.active})
            </button>
            <button
              type="button"
              onClick={() => setViewFilter('done')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewFilter === 'done'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Done ({counts.done})
            </button>
            <button
              type="button"
              onClick={() => setViewFilter('all')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewFilter === 'all'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              All ({counts.total})
            </button>
          </div>
        </div>
      </div>

      {/* Reusable Daily Routine Templates Panel */}
      {showRoutines && onSaveRoutineTemplate && (
        <div className="p-3.5 rounded-xl bg-emerald-500/[0.04] border border-emerald-500/25 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              Daily Routine Templates
            </p>
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const todayTitles = items
                    .filter((i) => i.dateKey === todayDateKey)
                    .map((i) => i.title);
                  const fallbackTitles = items.map((i) => i.title);
                  const src = todayTitles.length > 0 ? todayTitles : fallbackTitles;
                  setRoutineStepsText(src.join('\n'));
                  if (!routineName.trim()) setRoutineName('Daily Routine');
                }}
                className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:underline"
              >
                Use current missions
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
            <input
              type="text"
              value={routineName}
              onChange={(e) => setRoutineName(e.target.value)}
              placeholder="Routine name (e.g. Morning Reset)"
              maxLength={LIMITS.MAX_TASK_TITLE_LEN}
              className="rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={() => {
                const name = routineName.trim();
                const steps = routineStepsText
                  .split('\n')
                  .map((l) => l.trim())
                  .filter(Boolean)
                  .map((t) => ({ title: t, priority: 'none' as OtherStuffPriority }));
                if (!name || steps.length === 0) return;
                onSaveRoutineTemplate({ name, steps });
                setRoutineName('');
                setRoutineStepsText('');
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              Save Routine
            </button>
          </div>

          <textarea
            value={routineStepsText}
            onChange={(e) => setRoutineStepsText(e.target.value)}
            rows={2}
            placeholder={'One mission per line (e.g.\nDrink water & stretch\nClean desk\nCheck tomorrow schedule)'}
            className="w-full rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
          />

          {routineTemplates.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-emerald-500/15">
              {routineTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {tpl.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tpl.steps.length} {tpl.steps.length === 1 ? 'mission' : 'missions'}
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

      {/* Add Errand Form */}
      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add other stuff for today (e.g. Doing the laundry, buy notebooks)..."
            aria-label="New other stuff item"
            maxLength={LIMITS.MAX_TASK_TITLE_LEN}
            className="flex-1 min-w-[200px] rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
          />

          <button
            type="button"
            onClick={() => setShowDetails((prev) => !prev)}
            aria-expanded={showDetails}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
              showDetails
                ? 'bg-violet-500/10 text-violet-600 dark:text-violet-300 border-violet-500/30'
                : 'bg-slate-50 dark:bg-[#111629] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Details</span>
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

        {showDetails && (
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 mr-1">
                  Priority mark:
                </span>
                {(['none', 'low', 'medium', 'high'] as const).map((prio) => {
                  const active = priority === prio;
                  const meta = PRIORITY_UI[prio];
                  return (
                    <button
                      key={prio}
                      type="button"
                      onClick={() => setPriority(prio)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-violet-600 text-white border-violet-600'
                          : 'bg-white dark:bg-[#151B30] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45]'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${active ? 'bg-white' : meta.dot}`}
                        aria-hidden="true"
                      />
                      <span>{prio === 'none' ? 'None' : meta.label.replace(' Priority', '')}</span>
                    </button>
                  );
                })}
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                <span>Day:</span>
                <input
                  type="date"
                  value={effectiveDateKey}
                  onChange={(e) => setCustomDateKey(e.target.value || null)}
                  className="rounded-lg bg-white dark:bg-[#151B30] border border-slate-200 dark:border-[#242B45] px-2 py-1 text-xs font-mono text-slate-900 dark:text-white"
                />
              </label>
            </div>

            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description or reminder details (stays out of Calendar)..."
              maxLength={LIMITS.MAX_OTHER_DESC_LEN}
              className="w-full rounded-lg bg-white dark:bg-[#151B30] border border-slate-200 dark:border-[#242B45] px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-500 resize-y"
            />
          </div>
        )}
      </form>

      {/* Items List */}
      {visibleItems.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 dark:border-[#242B45] bg-slate-50/45 dark:bg-[#0B0F1A] px-4 py-4 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span>
            {viewFilter === 'done'
              ? 'No completed items in Other Stuff yet.'
              : 'Nothing here yet. Type everyday errands above, or push any Calendar event here with its priority & notes.'}
          </span>
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {visibleItems.map((item) => {
            const pStyle = PRIORITY_UI[item.priority];
            const isEditing = editingId === item.id;

            if (isEditing) {
              return (
                <li
                  key={item.id}
                  className="rounded-xl border border-violet-500/40 bg-slate-50 dark:bg-[#12172B] p-3.5 space-y-2.5"
                >
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    maxLength={LIMITS.MAX_TASK_TITLE_LEN}
                    className="w-full rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-3 py-1.5 text-sm text-slate-900 dark:text-white"
                  />
                  <textarea
                    rows={2}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Description..."
                    maxLength={LIMITS.MAX_OTHER_DESC_LEN}
                    className="w-full rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] px-3 py-1.5 text-xs text-slate-900 dark:text-white resize-y"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {(['none', 'low', 'medium', 'high'] as const).map((prio) => (
                        <button
                          key={prio}
                          type="button"
                          onClick={() => setEditPriority(prio)}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                            editPriority === prio
                              ? 'bg-violet-600 text-white border-violet-600'
                              : 'bg-white dark:bg-[#0D111E] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45]'
                          }`}
                        >
                          {prio === 'none' ? 'None' : prio}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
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
                  </div>
                </li>
              );
            }

            return (
              <li
                key={item.id}
                className={`rounded-xl border px-3.5 py-3 flex items-start justify-between gap-2.5 transition-colors ${pStyle.cardBg}`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onToggleItem(item.id)}
                    aria-label={
                      item.completed ? `Mark "${item.title}" active` : `Complete "${item.title}"`
                    }
                    className="mt-0.5 text-slate-400 hover:text-emerald-500 shrink-0 transition-colors"
                  >
                    {item.completed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                    ) : (
                      <Circle className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p
                        className={`text-sm font-semibold break-words ${
                          item.completed
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {item.title}
                      </p>

                      {item.priority !== 'none' && (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${pStyle.text}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${pStyle.dot}`} aria-hidden="true" />
                          <Flag className="w-3 h-3" aria-hidden="true" />
                          <span>{pStyle.label.replace(' Priority', '')}</span>
                        </span>
                      )}
                    </div>

                    {item.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words leading-relaxed">
                        {item.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      {item.fromCalendar && (
                        <span className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-300 font-medium">
                          <CalendarCheck2 className="w-3 h-3" aria-hidden="true" />
                          <span>From Calendar</span>
                        </span>
                      )}
                      {item.fromCalendar && <span>·</span>}
                      <span>{formatShortDate(item.dateKey)}</span>
                      {item.startTime && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="w-3 h-3" aria-hidden="true" />
                            <span>
                              {formatTime12h(item.startTime)}
                              {item.endTime ? ` – ${formatTime12h(item.endTime)}` : ''}
                            </span>
                          </span>
                        </>
                      )}
                      {item.subject && (
                        <>
                          <span>·</span>
                          <span>{item.subject}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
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
    </section>
  );
}
