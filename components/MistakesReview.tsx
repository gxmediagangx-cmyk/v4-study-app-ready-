'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Layers,
  Lightbulb,
  MessageSquarePlus,
  NotebookPen,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  X,
  Zap,
} from 'lucide-react';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { DailyVoiceNotesCard } from './DailyVoiceNotesCard';
import {
  addDaysToDateKey,
  getMistakeCategoryMeta,
  groupMistakesByDay,
  LIMITS,
  MISTAKE_CATEGORIES,
  SENIOR_3_SUBJECTS,
  WEEKDAY_NAMES,
  type MistakeCategoryId,
  type MistakeEntry,
} from '@/lib/daily-tracker';

interface MistakesReviewProps {
  mistakes: MistakeEntry[];
  todayDateKey: string;
  onSaveMistake: (
    payload: {
      dateKey: string;
      category: MistakeCategoryId;
      subject?: string;
      mistake: string;
      lesson: string;
      avoidRepeat: string;
      resolved?: boolean;
    },
    existingId?: string
  ) => void;
  onToggleResolved: (id: string) => void;
  onDeleteMistake: (id: string) => void;
  dayNote?: string;
  onChangeDayNote?: (note: string) => void;
  getAuthToken?: () => Promise<string | null>;
}

const CATEGORY_ICON_MAP: Record<
  MistakeCategoryId,
  React.ComponentType<{ className?: string }>
> = {
  studying: BookOpen,
  'time-management': Clock,
  focus: Target,
  energy: Zap,
  'exam-strategy': AlertTriangle,
  planning: Layers,
  mindset: Sparkles,
  other: MessageSquarePlus,
};

const CATEGORY_TONE_CLASSES: Record<MistakeCategoryId, string> = {
  studying: 'text-violet-600 dark:text-violet-300 border-violet-500/30 bg-violet-500/10',
  'time-management': 'text-amber-600 dark:text-amber-300 border-amber-500/30 bg-amber-500/10',
  focus: 'text-sky-600 dark:text-sky-300 border-sky-500/30 bg-sky-500/10',
  energy: 'text-emerald-600 dark:text-emerald-300 border-emerald-500/30 bg-emerald-500/10',
  'exam-strategy': 'text-rose-600 dark:text-rose-300 border-rose-500/30 bg-rose-500/10',
  planning: 'text-indigo-600 dark:text-indigo-300 border-indigo-500/30 bg-indigo-500/10',
  mindset: 'text-fuchsia-600 dark:text-fuchsia-300 border-fuchsia-500/30 bg-fuchsia-500/10',
  other: 'text-slate-600 dark:text-slate-300 border-slate-400/30 bg-slate-500/10',
};

function formatDateWithWeekday(dateKey: string): { weekday: string; dateLabel: string } {
  const dt = addDaysToDateKey(dateKey, 0);
  const weekday = WEEKDAY_NAMES[dt.getDay()];
  const dateLabel = dt.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  return { weekday, dateLabel };
}

function appendSentence(current: string, addition: string): string {
  const cleanCurrent = current.trim();
  if (!cleanCurrent) return addition;
  if (cleanCurrent.toLowerCase().includes(addition.toLowerCase())) return current;
  return `${cleanCurrent}\n${addition}`;
}

export function MistakesReview({
  mistakes,
  todayDateKey,
  onSaveMistake,
  onToggleResolved,
  onDeleteMistake,
  dayNote,
  onChangeDayNote,
  getAuthToken,
}: MistakesReviewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customDateKey, setCustomDateKey] = useState<string | null>(null);
  const [category, setCategory] = useState<MistakeCategoryId>('studying');
  const [subject, setSubject] = useState<string>('');
  const [mistakeText, setMistakeText] = useState<string>('');
  const [lessonText, setLessonText] = useState<string>('');
  const [avoidText, setAvoidText] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  const [filterCategory, setFilterCategory] = useState<MistakeCategoryId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const effectiveDateKey =
    customDateKey && LIMITS.DATE_KEY_REGEX.test(customDateKey) ? customDateKey : todayDateKey;

  const selectedCategoryMeta = useMemo(() => getMistakeCategoryMeta(category), [category]);
  const composerDateInfo = useMemo(
    () => formatDateWithWeekday(effectiveDateKey),
    [effectiveDateKey]
  );

  const stats = useMemo(() => {
    const daySet = new Set(mistakes.map((m) => m.dateKey));
    const resolvedCount = mistakes.filter((m) => m.resolved).length;
    const openCount = mistakes.length - resolvedCount;
    const catCount = new Map<MistakeCategoryId, number>();
    for (const m of mistakes) {
      catCount.set(m.category, (catCount.get(m.category) ?? 0) + 1);
    }
    let topCategory: MistakeCategoryId | null = null;
    let topCount = 0;
    for (const [k, v] of catCount.entries()) {
      if (v > topCount) {
        topCount = v;
        topCategory = k;
      }
    }
    return {
      totalEntries: mistakes.length,
      totalDays: daySet.size,
      resolvedCount,
      openCount,
      topCategoryLabel: topCategory ? getMistakeCategoryMeta(topCategory).label : 'None yet',
    };
  }, [mistakes]);

  const filteredMistakes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mistakes.filter((m) => {
      if (filterCategory !== 'all' && m.category !== filterCategory) return false;
      if (statusFilter === 'open' && m.resolved) return false;
      if (statusFilter === 'resolved' && !m.resolved) return false;
      if (q) {
        const hay = `${m.mistake} ${m.lesson} ${m.avoidRepeat} ${m.subject ?? ''} ${
          getMistakeCategoryMeta(m.category).label
        } ${m.dateKey}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mistakes, filterCategory, statusFilter, searchQuery]);

  const groupedDays = useMemo(() => groupMistakesByDay(filteredMistakes), [filteredMistakes]);

  const resetForm = () => {
    setEditingId(null);
    setCustomDateKey(null);
    setCategory('studying');
    setSubject('');
    setMistakeText('');
    setLessonText('');
    setAvoidText('');
    setFormError(null);
  };

  const startEditing = (entry: MistakeEntry) => {
    setEditingId(entry.id);
    setCustomDateKey(entry.dateKey);
    setCategory(entry.category);
    setSubject(entry.subject ?? '');
    setMistakeText(entry.mistake);
    setLessonText(entry.lesson);
    setAvoidText(entry.avoidRepeat);
    setFormError(null);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const m = mistakeText.trim();
    const l = lessonText.trim();
    const a = avoidText.trim();
    if (!m && !l && !a) {
      setFormError('Tap one of the starter blocks below or write a quick reflection before saving.');
      return;
    }
    setFormError(null);
    const existing = editingId ? mistakes.find((item) => item.id === editingId) : undefined;
    onSaveMistake(
      {
        dateKey: effectiveDateKey,
        category,
        subject: subject && subject !== 'General' ? subject : undefined,
        mistake: m || l || a,
        lesson: l,
        avoidRepeat: a,
        resolved: existing?.resolved,
      },
      editingId ?? undefined
    );
    resetForm();
  };

  return (
    <div className="space-y-5">
      {/* Top Overview Stats */}
      <section
        aria-label="Mistake review summary"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Days Reviewed</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats.totalDays}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Grouped chronologically by date
          </p>
        </div>
        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Logged Mistakes</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-violet-600 dark:text-violet-400 tabular-nums">
            {stats.totalEntries}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {stats.openCount} active · {stats.resolvedCount} corrected
          </p>
        </div>
        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Most Frequent Area</p>
          <p className="mt-1.5 text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
            {stats.topCategoryLabel}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Spot recurring bottlenecks early
          </p>
        </div>
        <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Correction Rate</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {stats.totalEntries > 0
              ? Math.round((stats.resolvedCount / stats.totalEntries) * 100)
              : 0}
            %
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {stats.resolvedCount} of {stats.totalEntries} patterns fixed
          </p>
        </div>
      </section>

      {/* Daily Notes & Voice Journal (EN / AR / Mixed) */}
      {onChangeDayNote && (
        <DailyVoiceNotesCard
          todayDateKey={todayDateKey}
          dayNote={dayNote ?? ''}
          onChangeDayNote={onChangeDayNote}
          getAuthToken={getAuthToken}
        />
      )}

      {/* End-of-Day Reflection Composer */}
      <section
        aria-labelledby="mistakes-composer-heading"
        className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <NotebookPen className="w-4 h-4 text-violet-500" aria-hidden="true" />
              <h2
                id="mistakes-composer-heading"
                className="font-display text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
              >
                {editingId ? 'Edit Daily Mistake Reflection' : 'Log End-of-Day Mistake & Lesson'}
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Pick a category block and tap quick chips to log with almost no typing — or write as long and deeply as you want.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] text-xs">
              <Calendar className="w-3.5 h-3.5 text-violet-500 shrink-0" aria-hidden="true" />
              <input
                type="date"
                value={effectiveDateKey}
                onChange={(e) => setCustomDateKey(e.target.value || null)}
                aria-label="Mistake log date"
                className="bg-transparent text-slate-900 dark:text-white font-mono text-xs focus:outline-none"
              />
            </label>
            <span className="text-xs font-semibold text-violet-600 dark:text-violet-300 px-2.5 py-1.5 rounded-lg bg-violet-500/10 border border-violet-500/20">
              {composerDateInfo.weekday} · {composerDateInfo.dateLabel}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Interactive Category Blocks */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              1. Which area was this mistake about?
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {MISTAKE_CATEGORIES.map((cat) => {
                const Icon = CATEGORY_ICON_MAP[cat.id];
                const isSelected = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    aria-pressed={isSelected}
                    className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                      isSelected
                        ? 'bg-violet-600 text-white border-violet-500 shadow-sm'
                        : 'bg-slate-50/70 dark:bg-[#111629] border-slate-200 dark:border-[#222945] text-slate-800 dark:text-slate-200 hover:border-violet-500/50'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        isSelected ? 'text-current' : 'text-violet-500'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold leading-tight">{cat.label}</p>
                      <p
                        className={`mt-1 text-[11px] leading-snug line-clamp-2 ${
                          isSelected ? 'text-white/80' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {cat.hint}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Subject Row */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              2. Optional subject tag
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSubject('')}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                  !subject
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-slate-50 dark:bg-[#111629] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45] hover:border-violet-500/40'
                }`}
              >
                General / All Day
              </button>
              {SENIOR_3_SUBJECTS.filter((s) => s !== 'General').map((subj) => {
                const active = subject === subj;
                return (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => setSubject(active ? '' : subj)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-slate-50 dark:bg-[#111629] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45] hover:border-violet-500/40'
                    }`}
                  >
                    {subj}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Quick-Tap Mistake Blocks + Freeform Long-Form Editor */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="mistake-what-happened"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  3. What happened / Mistake made
                </label>
                {mistakeText.length > 500 && (
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {mistakeText.length.toLocaleString()} chars
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {selectedCategoryMeta.quickMistakes.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => setMistakeText((prev) => appendSentence(prev, starter))}
                    className="inline-flex items-center gap-1 text-left px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-[#151B30] hover:bg-violet-500/15 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#242B45] transition-colors"
                  >
                    <Plus className="w-3 h-3 text-violet-500 shrink-0" aria-hidden="true" />
                    <span>{starter}</span>
                  </button>
                ))}
              </div>

              <textarea
                id="mistake-what-happened"
                rows={5}
                value={mistakeText}
                onChange={(e) => setMistakeText(e.target.value)}
                placeholder="Tap any starter block above, or write freely in full detail — there is no short limit here..."
                className="w-full rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-500 resize-y leading-relaxed"
              />
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="mistake-lesson"
                    className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                  >
                    <Lightbulb className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                    <span>What I learned from this</span>
                  </label>
                  {lessonText.length > 500 && (
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {lessonText.length.toLocaleString()} chars
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {selectedCategoryMeta.quickLessons.map((lesson) => (
                    <button
                      key={lesson}
                      type="button"
                      onClick={() => setLessonText((prev) => appendSentence(prev, lesson))}
                      className="inline-flex items-center gap-1 text-left px-2.5 py-1 rounded-lg text-[11px] font-medium bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/25 transition-colors"
                    >
                      <Plus className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{lesson}</span>
                    </button>
                  ))}
                </div>

                <textarea
                  id="mistake-lesson"
                  rows={3}
                  value={lessonText}
                  onChange={(e) => setLessonText(e.target.value)}
                  placeholder="Tap an insight block above or write freely — why it happened and what you learned..."
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-500 resize-y leading-relaxed"
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="mistake-avoid-repeat"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                  <span>What I will NOT repeat again</span>
                </label>

                <div className="flex flex-wrap gap-1.5">
                  {selectedCategoryMeta.quickAvoidRules.map((rule) => (
                    <button
                      key={rule}
                      type="button"
                      onClick={() => setAvoidText((prev) => appendSentence(prev, rule))}
                      className="inline-flex items-center gap-1 text-left px-2.5 py-1 rounded-lg text-[11px] font-medium bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 transition-colors"
                    >
                      <Plus className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{rule}</span>
                    </button>
                  ))}
                </div>

                <textarea
                  id="mistake-avoid-repeat"
                  rows={3}
                  value={avoidText}
                  onChange={(e) => setAvoidText(e.target.value)}
                  placeholder="Tap a quick rule above or write your personal commitment for future days..."
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-500 resize-y leading-relaxed"
                />
              </div>
            </div>
          </div>

          {formError && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{formError}</p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-[#192038]">
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#151B30] hover:bg-slate-200 dark:hover:bg-[#1E2642] rounded-xl transition-colors"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cancel Edit</span>
              </button>
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-xl transition-colors shadow-sm"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{editingId ? 'Save Updated Reflection' : 'Save Daily Mistake Log'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Filter Toolbar & Day-by-Day Log */}
      <section
        aria-labelledby="mistakes-timeline-heading"
        className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="mistakes-timeline-heading"
              className="font-display text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
            >
              Day-by-Day Mistakes &amp; Lessons Timeline
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Every day displays its weekday name, calendar date, and full reflections.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search mistakes or rules..."
                aria-label="Search mistakes log"
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#111629] border border-slate-200 dark:border-[#242B45] p-0.5 text-xs">
              {(['all', 'open', 'resolved'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`px-2.5 py-1 rounded-md font-medium capitalize transition-colors ${
                    statusFilter === status
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {status === 'resolved' ? 'Corrected' : status}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Category Filter Strip */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => setFilterCategory('all')}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
              filterCategory === 'all'
                ? 'bg-violet-600 text-white border-violet-600'
                : 'bg-slate-50 dark:bg-[#111629] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45]'
            }`}
          >
            All Categories ({mistakes.length})
          </button>
          {MISTAKE_CATEGORIES.map((cat) => {
            const count = mistakes.filter((m) => m.category === cat.id).length;
            const active = filterCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFilterCategory(active ? 'all' : cat.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-slate-50 dark:bg-[#111629] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45] hover:border-violet-500/40'
                }`}
              >
                {cat.shortLabel}
                {count > 0 ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>

        {/* Chronological Day Groups */}
        {groupedDays.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-[#242B45] bg-slate-50/45 dark:bg-[#0B0F1A] p-8 text-center">
            <NotebookPen className="w-8 h-8 text-violet-500 mx-auto mb-2.5" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {mistakes.length === 0
                ? 'No daily mistakes logged yet'
                : 'No entries match your current filter'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {mistakes.length === 0
                ? 'At the end of each day, pick a category block above to capture what went wrong, what you learned, and what you will never repeat.'
                : 'Clear the search box or switch category filters to inspect previous days.'}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {groupedDays.map((group) => {
              const isToday = group.dateKey === todayDateKey;
              return (
                <div
                  key={group.dateKey}
                  className="rounded-xl border border-slate-200 dark:border-[#222945] bg-slate-50/40 dark:bg-[#0F1424]/75 overflow-hidden"
                >
                  {/* Day Header with Weekday Name + Date */}
                  <div className="px-4 py-3 border-b border-slate-200/80 dark:border-[#1E243B] bg-white/75 dark:bg-[#12182C] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                        {group.weekdayName}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300">
                        {group.formattedDate}
                      </span>
                      {isToday && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-violet-600 text-white">
                          Today
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                      {group.entries.length}{' '}
                      {group.entries.length === 1 ? 'reflection' : 'reflections'}
                    </span>
                  </div>

                  {/* Entries for That Day */}
                  <div className="p-4 space-y-3">
                    {group.entries.map((entry) => {
                      const meta = getMistakeCategoryMeta(entry.category);
                      const Icon = CATEGORY_ICON_MAP[entry.category];
                      const tone = CATEGORY_TONE_CLASSES[entry.category];

                      return (
                        <article
                          key={entry.id}
                          className={`rounded-xl border p-4 space-y-3 transition-colors ${
                            entry.resolved
                              ? 'bg-emerald-500/[0.03] border-emerald-500/25'
                              : 'bg-white dark:bg-[#0D111E] border-slate-200 dark:border-[#1E243B]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs font-semibold ${tone}`}
                              >
                                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{meta.label}</span>
                              </span>

                              {entry.subject && (
                                <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#171E36] text-slate-700 dark:text-slate-200">
                                  {entry.subject}
                                </span>
                              )}

                              {entry.resolved && (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Corrected</span>
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onToggleResolved(entry.id)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                                  entry.resolved
                                    ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
                                    : 'text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#13192D] border-slate-200 dark:border-[#242B45] hover:border-emerald-500/40'
                                }`}
                              >
                                {entry.resolved ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                ) : (
                                  <Circle className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                                <span>{entry.resolved ? 'Fixed' : 'Mark Fixed'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => startEditing(entry)}
                                aria-label="Edit mistake entry"
                                className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-[#171E36]"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>

                              <ConfirmDeleteButton
                                onConfirm={() => onDeleteMistake(entry.id)}
                                ariaLabel="Delete mistake entry"
                                compact
                                className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg hover:bg-rose-500/10 transition-colors"
                              />
                            </div>
                          </div>

                          <div className="space-y-2.5 text-sm leading-relaxed">
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-0.5">
                                Mistake
                              </p>
                              <p className="text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words">
                                {entry.mistake}
                              </p>
                            </div>

                            {(entry.lesson || entry.avoidRepeat) && (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-[#192038]">
                                {entry.lesson && (
                                  <div className="rounded-lg bg-amber-500/[0.06] border border-amber-500/20 px-3 py-2.5">
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1 mb-1">
                                      <Lightbulb className="w-3 h-3" aria-hidden="true" />
                                      <span>Lesson Learned</span>
                                    </p>
                                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">
                                      {entry.lesson}
                                    </p>
                                  </div>
                                )}

                                {entry.avoidRepeat && (
                                  <div className="rounded-lg bg-emerald-500/[0.06] border border-emerald-500/20 px-3 py-2.5">
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1 mb-1">
                                      <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                                      <span>Won&apos;t Repeat</span>
                                    </p>
                                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">
                                      {entry.avoidRepeat}
                                    </p>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
