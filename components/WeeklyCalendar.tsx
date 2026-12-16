'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Ban,
  BookOpen,
  BookPlus,
  Calendar,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Eye,
  Flag,
  Layers,
  ListPlus,
  Maximize2,
  Pencil,
  PieChart,
  Plus,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import {
  computeScheduleDurationMinutes,
  filterScheduleEvents,
  findUpcomingImportantEvents,
  findUpNextScheduleEvent,
  formatCalendarDayFullLabel,
  formatTime12h,
  getEventsForDate,
  getMonthCalendarGrid,
  getWeekDateDays,
  getWeekdayIndexFromDateKey,
  IMPORTANT_EVENT_TAG_PRESETS,
  LIMITS,
  resolveScheduleEventForDate,
  SENIOR_3_SUBJECTS,
  shiftDateKey,
  summarizeScheduleOccurrences,
  WEEKDAY_NAMES,
  WEEKDAY_SHORT_NAMES,
  type ResolvedScheduleOccurrence,
  type ScheduleCalendarLayer,
  type SchedulePriority,
  type SchedulePriorityFilter,
  type ScheduleBacklogJobRule,
  type ScheduleRecurrence,
  type StudyTask,
  type StudyTemplate,
  type WeeklyScheduleDateOverride,
  type WeeklyScheduleEvent,
} from '@/lib/daily-tracker';
import { ScheduleBacklogRulesEditor } from './ScheduleBacklogRulesEditor';

interface WeeklyCalendarProps {
  events: WeeklyScheduleEvent[];
  todayDateKey: string;
  compact?: boolean;
  studyTasks?: StudyTask[];
  onToggleStudyTask?: (taskId: string) => void;
  onOpenStudyPlan?: () => void;
  onSaveEvent: (
    payload: Omit<WeeklyScheduleEvent, 'id' | 'updatedAtMs'>,
    existingId?: string
  ) => void;
  onSetDateOverride?: (
    eventId: string,
    dateKey: string,
    override: WeeklyScheduleDateOverride | null
  ) => void;
  onDeleteEvent: (eventId: string) => void;
  onSendToStudyPlan?: (event: WeeklyScheduleEvent) => void;
  onSendToOtherStuff?: (event: ResolvedScheduleOccurrence | WeeklyScheduleEvent) => void;
  onOpenFullCalendar?: () => void;
  customWorkKinds?: string[];
  onAddCustomWorkKind?: (label: string) => void;
  studyTemplates?: StudyTemplate[];
}

type CalendarViewMode = 'week' | 'month';

const CALENDAR_LAYER_STORAGE_KEY = 'ruvo_calendar_layer_v1';

const LAYER_OPTIONS: {
  id: ScheduleCalendarLayer;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'all',
    label: 'Both Calendars',
    shortLabel: 'Both',
    description: 'Weekly lessons + important events together',
  },
  {
    id: 'lessons',
    label: 'Weekly Lessons',
    shortLabel: 'Weekly Lessons',
    description: 'Repeating weekly classes & study blocks',
  },
  {
    id: 'events',
    label: 'Important Events',
    shortLabel: 'Important Events',
    description: 'Exams, appointments & outings with friends',
  },
];

const PRIORITY_STYLES: Record<
  SchedulePriority,
  {
    label: string;
    shortLabel: string;
    dot: string;
    text: string;
    pill: string;
    cardBorder: string;
  }
> = {
  high: {
    label: 'High Priority',
    shortLabel: 'High',
    dot: 'bg-rose-500',
    text: 'text-rose-600 dark:text-rose-400',
    pill: 'bg-rose-500/10 text-rose-600 dark:text-rose-300 border-rose-500/25',
    cardBorder: 'border-rose-500/35 bg-rose-500/[0.04] dark:bg-rose-500/[0.06]',
  },
  medium: {
    label: 'Medium Priority',
    shortLabel: 'Med',
    dot: 'bg-violet-500',
    text: 'text-violet-600 dark:text-violet-300',
    pill: 'bg-violet-500/10 text-violet-600 dark:text-violet-300 border-violet-500/25',
    cardBorder: 'border-slate-200 dark:border-[#252D4A] bg-slate-50/75 dark:bg-[#12172B]/85',
  },
  low: {
    label: 'Low Priority',
    shortLabel: 'Low',
    dot: 'bg-sky-500',
    text: 'text-sky-600 dark:text-sky-400',
    pill: 'bg-sky-500/10 text-sky-600 dark:text-sky-300 border-sky-500/25',
    cardBorder: 'border-slate-200/80 dark:border-[#1E243B] bg-slate-50/45 dark:bg-[#0F1424]/75',
  },
};

const DONUT_COLORS = [
  '#8b5cf6',
  '#06b6d4',
  '#10b981',
  '#f59e0b',
  '#f43f5e',
  '#6366f1',
];

const QUICK_EVENT_TAGS = ['Exam', 'Appointment', 'Friends', 'Physics', 'Chemistry', 'Mathematics'];

function formatDurationChip(mins: number | undefined): string | null {
  if (!mins || mins <= 0) return null;
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

function formatDateShort(dateKey?: string): string {
  if (!dateKey || !LIMITS.DATE_KEY_REGEX.test(dateKey)) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatCompactTimeRange(startTime: string, endTime?: string): string {
  const startLabel = formatTime12h(startTime);
  if (!endTime) return startLabel;
  const endLabel = formatTime12h(endTime);
  const startSuffix = startLabel.slice(-2);
  const endSuffix = endLabel.slice(-2);
  if (startSuffix === endSuffix && (startSuffix === 'AM' || startSuffix === 'PM')) {
    return `${startLabel.slice(0, -3)}–${endLabel}`;
  }
  return `${startLabel}–${endLabel}`;
}

function readStoredLayer(): ScheduleCalendarLayer {
  if (typeof window === 'undefined') return 'all';
  try {
    const raw = window.localStorage.getItem(CALENDAR_LAYER_STORAGE_KEY);
    if (raw === 'lessons' || raw === 'events' || raw === 'all') return raw;
  } catch {
    // Ignore storage access errors gracefully
  }
  return 'all';
}

function getCurrentHHMM(): string {
  if (typeof window === 'undefined') return '00:00';
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function WeeklyCalendar({
  events,
  todayDateKey,
  compact = false,
  studyTasks = [],
  onToggleStudyTask,
  onOpenStudyPlan,
  onSaveEvent,
  onSetDateOverride,
  onDeleteEvent,
  onSendToStudyPlan,
  onSendToOtherStuff,
  onOpenFullCalendar,
  customWorkKinds = [],
  onAddCustomWorkKind,
  studyTemplates = [],
}: WeeklyCalendarProps) {
  const [calendarLayer, setCalendarLayer] = useState<ScheduleCalendarLayer>(() => readStoredLayer());
  const [priorityFilter, setPriorityFilter] = useState<SchedulePriorityFilter>('all');
  const [focusMode, setFocusMode] = useState(false);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);
  const [expandedDayKey, setExpandedDayKey] = useState<string | null>(null);
  const [nowHHMM, setNowHHMM] = useState<string>(() => getCurrentHHMM());

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingContextDateKey, setEditingContextDateKey] = useState<string | null>(null);
  const [editScope, setEditScope] = useState<'single' | 'series'>('series');

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<string>('English');
  const [customSubject, setCustomSubject] = useState('');
  const [recurrence, setRecurrence] = useState<ScheduleRecurrence>('weekly');
  const [dayOfWeek, setDayOfWeek] = useState<number>(() =>
    getWeekdayIndexFromDateKey(todayDateKey)
  );
  const [dateKey, setDateKey] = useState<string>(todayDateKey);
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('');
  const [priority, setPriority] = useState<SchedulePriority>('high');
  const [note, setNote] = useState('');
  const [backlogRules, setBacklogRules] = useState<ScheduleBacklogJobRule[]>([]);
  const [formError, setFormError] = useState('');

  // Keep Up Next time clock synced every minute on the client
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowHHMM(getCurrentHHMM());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const handleSelectLayer = (nextLayer: ScheduleCalendarLayer) => {
    setCalendarLayer(nextLayer);
    try {
      window.localStorage.setItem(CALENDAR_LAYER_STORAGE_KEY, nextLayer);
    } catch {
      // Ignore storage access errors
    }
  };

  useEffect(() => {
    if (!expandedDayKey) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !modalOpen) {
        setExpandedDayKey(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [expandedDayKey, modalOpen]);

  const weekDays = useMemo(
    () => getWeekDateDays(todayDateKey, weekOffset),
    [todayDateKey, weekOffset]
  );

  const monthGrid = useMemo(
    () => getMonthCalendarGrid(todayDateKey, monthOffset),
    [todayDateKey, monthOffset]
  );

  const weekRangeLabel = useMemo(() => {
    const first = weekDays[0];
    const last = weekDays[6];
    if (!first || !last) return '';
    if (first.monthShort === last.monthShort) {
      return `${first.monthShort} ${first.dayNum} – ${last.dayNum}`;
    }
    return `${first.monthShort} ${first.dayNum} – ${last.monthShort} ${last.dayNum}`;
  }, [weekDays]);

  const filterOptions = useMemo(
    () => ({
      layer: calendarLayer,
      priority: priorityFilter,
      focusMode,
    }),
    [calendarLayer, priorityFilter, focusMode]
  );

  const visibleEvents = useMemo(
    () => filterScheduleEvents(events, filterOptions),
    [events, filterOptions]
  );

  const todayAllEvents = useMemo(
    () => getEventsForDate(events, todayDateKey),
    [events, todayDateKey]
  );

  const todayFilteredWithCancelled = useMemo(
    () => getEventsForDate(visibleEvents, todayDateKey, { includeCancelled: true }),
    [visibleEvents, todayDateKey]
  );

  const todayFilteredEvents = useMemo(
    () => todayFilteredWithCancelled.filter((e) => !e.isCancelledForDate),
    [todayFilteredWithCancelled]
  );

  const todaySkippedLessons = useMemo(
    () => todayFilteredWithCancelled.filter((e) => e.isCancelledForDate),
    [todayFilteredWithCancelled]
  );

  const expandedDayWithCancelled = useMemo(
    () =>
      expandedDayKey
        ? getEventsForDate(visibleEvents, expandedDayKey, { includeCancelled: true })
        : [],
    [visibleEvents, expandedDayKey]
  );

  const expandedDayEvents = useMemo(
    () => expandedDayWithCancelled.filter((e) => !e.isCancelledForDate),
    [expandedDayWithCancelled]
  );

  const expandedDaySkippedLessons = useMemo(
    () => expandedDayWithCancelled.filter((e) => e.isCancelledForDate),
    [expandedDayWithCancelled]
  );

  const expandedDayAllCount = useMemo(
    () => (expandedDayKey ? getEventsForDate(events, expandedDayKey).length : 0),
    [events, expandedDayKey]
  );

  const activePeriodDateKeys = useMemo(() => {
    if (viewMode === 'month') {
      return monthGrid.days.filter((d) => d.isCurrentMonth).map((d) => d.dateKey);
    }
    return weekDays.map((d) => d.dateKey);
  }, [viewMode, monthGrid.days, weekDays]);

  const periodSummary = useMemo(
    () => summarizeScheduleOccurrences(events, activePeriodDateKeys, filterOptions),
    [events, activePeriodDateKeys, filterOptions]
  );

  const currentWeekKeys = useMemo(
    () => getWeekDateDays(todayDateKey, 0).map((d) => d.dateKey),
    [todayDateKey]
  );

  const upNextItem = useMemo(
    () =>
      findUpNextScheduleEvent(
        events,
        todayDateKey,
        nowHHMM,
        compact ? currentWeekKeys : Array.from(new Set([...currentWeekKeys, ...activePeriodDateKeys])),
        filterOptions
      ),
    [events, todayDateKey, nowHHMM, compact, currentWeekKeys, activePeriodDateKeys, filterOptions]
  );

  const upcomingImportantEvents = useMemo(
    () => findUpcomingImportantEvents(events, todayDateKey, 3),
    [events, todayDateKey]
  );

  const totalWeeklyLessonsCount = useMemo(
    () => events.filter((e) => e.recurrence === 'weekly').length,
    [events]
  );
  const totalImportantEventsCount = useMemo(
    () => events.filter((e) => e.recurrence === 'once').length,
    [events]
  );

  const todayLessonsCount = useMemo(
    () => todayAllEvents.filter((e) => e.recurrence === 'weekly').length,
    [todayAllEvents]
  );
  const todayImportantCount = useMemo(
    () => todayAllEvents.filter((e) => e.recurrence === 'once').length,
    [todayAllEvents]
  );

  const sortedStudyTasks = useMemo(() => {
    const list = [...studyTasks];
    list.sort((a, b) => Number(a.completed) - Number(b.completed));
    return list;
  }, [studyTasks]);

  const editingMasterEvent = useMemo(
    () => (editingId ? events.find((e) => e.id === editingId) ?? null : null),
    [events, editingId]
  );

  const openCreateModal = (
    presetWeekday?: number,
    presetDateKey?: string,
    presetRecurrence?: ScheduleRecurrence
  ) => {
    const resolvedRecurrence: ScheduleRecurrence =
      presetRecurrence ?? (calendarLayer === 'events' ? 'once' : 'weekly');
    const targetDay =
      typeof presetWeekday === 'number'
        ? presetWeekday
        : getWeekdayIndexFromDateKey(todayDateKey);
    const targetDate = presetDateKey || todayDateKey;
    setEditingId(null);
    setEditingContextDateKey(null);
    setEditScope('series');
    setTitle('');
    setSubject(resolvedRecurrence === 'once' ? 'Exam' : 'English');
    setCustomSubject('');
    setRecurrence(resolvedRecurrence);
    setDayOfWeek(targetDay);
    setDateKey(targetDate);
    setStartTime(resolvedRecurrence === 'once' ? '20:00' : '18:00');
    setEndTime('');
    setPriority(resolvedRecurrence === 'once' ? 'high' : 'medium');
    setNote('');
    setBacklogRules([]);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (evt: ResolvedScheduleOccurrence, contextDateKey?: string) => {
    const master = events.find((e) => e.id === evt.id) ?? evt;
    const isPresetSubject =
      (SENIOR_3_SUBJECTS as readonly string[]).includes(master.subject) ||
      (IMPORTANT_EVENT_TAG_PRESETS as readonly string[]).includes(master.subject);
    const ctxDate =
      master.recurrence === 'weekly' && onSetDateOverride
        ? contextDateKey || evt.occurrenceDateKey || null
        : null;
    const defaultScope: 'single' | 'series' = ctxDate ? 'single' : 'series';
    const resolvedForCtx = ctxDate ? resolveScheduleEventForDate(master, ctxDate) : evt;

    setEditingId(master.id);
    setEditingContextDateKey(ctxDate);
    setEditScope(defaultScope);
    setTitle(master.title);
    setSubject(isPresetSubject ? master.subject : 'Other');
    setCustomSubject(isPresetSubject ? '' : master.subject);
    setRecurrence(master.recurrence);
    setDayOfWeek(master.dayOfWeek);
    setDateKey(master.dateKey || ctxDate || todayDateKey);
    setStartTime(defaultScope === 'single' ? resolvedForCtx.startTime : master.startTime);
    setEndTime(
      defaultScope === 'single' ? resolvedForCtx.endTime || '' : master.endTime || ''
    );
    setPriority(master.priority);
    setNote(master.note || '');
    setBacklogRules(master.backlogRules ? [...master.backlogRules] : []);
    setFormError('');
    setModalOpen(true);
  };

  const handleSwitchEditScope = (nextScope: 'single' | 'series') => {
    setEditScope(nextScope);
    setFormError('');
    if (!editingMasterEvent) return;
    if (nextScope === 'single' && editingContextDateKey) {
      const resolved = resolveScheduleEventForDate(editingMasterEvent, editingContextDateKey);
      setStartTime(resolved.startTime);
      setEndTime(resolved.endTime || '');
    } else {
      setStartTime(editingMasterEvent.startTime);
      setEndTime(editingMasterEvent.endTime || '');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (
      editingId &&
      editingMasterEvent?.recurrence === 'weekly' &&
      editingContextDateKey &&
      editScope === 'single' &&
      onSetDateOverride
    ) {
      if (
        endTime.trim() &&
        computeScheduleDurationMinutes(startTime, endTime.trim()) === undefined
      ) {
        setFormError('End time must be later than start time.');
        return;
      }
      onSetDateOverride(editingId, editingContextDateKey, {
        startTime: startTime || editingMasterEvent.startTime,
        endTime: endTime.trim() || undefined,
      });
      setModalOpen(false);
      return;
    }

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Please enter a lesson or event title.');
      return;
    }
    if (recurrence === 'once' && !LIMITS.DATE_KEY_REGEX.test(dateKey)) {
      setFormError('Please pick a valid date for an important event.');
      return;
    }
    if (endTime.trim() && computeScheduleDurationMinutes(startTime, endTime.trim()) === undefined) {
      setFormError('End time must be later than start time.');
      return;
    }
    const resolvedSubject =
      subject === 'Other' ? customSubject.trim() || 'General' : subject;

    onSaveEvent(
      {
        title: cleanTitle,
        subject: resolvedSubject,
        recurrence,
        dayOfWeek:
          recurrence === 'once' ? getWeekdayIndexFromDateKey(dateKey) : dayOfWeek,
        dateKey: recurrence === 'once' ? dateKey : undefined,
        startTime: startTime || '18:00',
        endTime: endTime.trim() || undefined,
        priority,
        note: note.trim() || undefined,
        overrides: recurrence === 'weekly' ? editingMasterEvent?.overrides : undefined,
        backlogRules:
          recurrence === 'weekly'
            ? backlogRules.filter((r) => r.title.trim().length > 0)
            : undefined,
      },
      editingId ?? undefined
    );
    setModalOpen(false);
  };

  const liveEndDurationText = formatDurationChip(
    endTime.trim() ? computeScheduleDurationMinutes(startTime, endTime.trim()) : undefined
  );

  // Build donut ring segments for Time Allocation
  const donutSegments = useMemo(() => {
    const slices = periodSummary.subjectBreakdown.slice(0, 6);
    const totalVal = slices.reduce(
      (sum, s) => sum + (periodSummary.totalTimedMinutes > 0 ? s.minutes : s.count),
      0
    );
    if (totalVal <= 0) return [];
    const radius = 32;
    const circumference = 2 * Math.PI * radius;
    let accumulatedPct = 0;
    return slices.map((slice, idx) => {
      const weight =
        (periodSummary.totalTimedMinutes > 0 ? slice.minutes : slice.count) / totalVal;
      const dashLen = weight * circumference;
      const offset = -accumulatedPct * circumference;
      accumulatedPct += weight;
      return {
        subject: slice.subject,
        minutes: slice.minutes,
        count: slice.count,
        percentage: slice.percentage,
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
        dashArray: `${Math.max(2, dashLen)} ${circumference}`,
        dashOffset: offset,
      };
    });
  }, [periodSummary.subjectBreakdown, periodSummary.totalTimedMinutes]);

  const renderCalendarLayerTabs = (
    counts: { all: number; lessons: number; events: number },
    size: 'sm' | 'md' = 'md'
  ) => (
    <div
      role="group"
      aria-label="Calendar layer filter"
      className="inline-flex flex-wrap items-center rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#12172A] p-0.5 gap-0.5"
    >
      {LAYER_OPTIONS.map((opt) => {
        const active = calendarLayer === opt.id;
        const count =
          opt.id === 'all' ? counts.all : opt.id === 'lessons' ? counts.lessons : counts.events;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => handleSelectLayer(opt.id)}
            aria-pressed={active}
            title={opt.description}
            className={`inline-flex items-center gap-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
              size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
            } ${
              active
                ? 'bg-violet-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {opt.id === 'all' ? (
              <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : opt.id === 'lessons' ? (
              <Repeat className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <CalendarCheck2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{opt.shortLabel}</span>
            <span
              className={`font-mono text-[10px] px-1.5 py-0.2 rounded ${
                active
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200/80 dark:bg-[#192038] text-slate-600 dark:text-slate-400'
              }`}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );

  const renderPriorityFilterBar = (compactBar = false) => (
    <div
      className={`flex flex-wrap items-center justify-between gap-2.5 ${
        compactBar
          ? ''
          : 'pt-4 mt-4 border-t border-slate-100 dark:border-[#192038]'
      }`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
          <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
          Show:
        </span>
        {(
          [
            { id: 'all', label: compactBar ? 'All' : 'All Priorities', dot: '' },
            { id: 'high', label: compactBar ? 'High' : 'High Priority', dot: 'bg-rose-500' },
            { id: 'medium', label: compactBar ? 'Med' : 'Medium Priority', dot: 'bg-violet-500' },
            { id: 'low', label: compactBar ? 'Low' : 'Low Priority', dot: 'bg-sky-500' },
          ] as const
        ).map((item) => {
          const active = priorityFilter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setPriorityFilter(item.id)}
              aria-pressed={active}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                active
                  ? 'bg-violet-600/15 text-violet-700 dark:text-violet-200 border-violet-500/40'
                  : 'bg-slate-50 dark:bg-[#12172B] text-slate-600 dark:text-slate-400 border-slate-200 dark:border-[#222944] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.dot && (
                <span className={`w-1.5 h-1.5 rounded-full ${item.dot}`} aria-hidden="true" />
              )}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => setFocusMode((prev) => !prev)}
        aria-pressed={focusMode}
        title="Hide low-priority items so only high & medium priorities remain visible"
        className={`inline-flex items-center gap-2 px-3 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
          focusMode
            ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
            : 'bg-slate-50 dark:bg-[#12172B] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45] hover:border-violet-500/40'
        }`}
      >
        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Focus Mode</span>
        <span
          className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
            focusMode
              ? 'bg-current/15 text-current font-bold'
              : 'bg-slate-200/80 dark:bg-[#192038] text-slate-500 dark:text-slate-400'
          }`}
        >
          {focusMode ? 'ON' : 'OFF'}
        </span>
      </button>
    </div>
  );

  const canEditSingleWeek = Boolean(
    editingId &&
      editingMasterEvent?.recurrence === 'weekly' &&
      editingContextDateKey &&
      onSetDateOverride
  );
  const isSingleDateScope = canEditSingleWeek && editScope === 'single';
  const existingDateOverride =
    canEditSingleWeek && editingContextDateKey
      ? editingMasterEvent?.overrides?.[editingContextDateKey]
      : undefined;

  const modalNode = modalOpen ? (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setModalOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setModalOpen(false);
        }
      }}
    >
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#242B45] rounded-2xl shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3
              id="schedule-modal-title"
              className="font-display text-base font-bold text-slate-900 dark:text-white"
            >
              {editingId
                ? isSingleDateScope
                  ? `Edit ${formatDateShort(editingContextDateKey ?? undefined)} Only`
                  : 'Edit Calendar Item'
                : recurrence === 'weekly'
                ? 'Add Weekly Lesson'
                : 'Add Important Event'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isSingleDateScope
                ? 'Change time or skip just this single date. Other weeks stay unchanged.'
                : recurrence === 'weekly'
                ? 'Repeats every week inside Weekly Lessons & Both calendars.'
                : 'Scheduled on a specific date inside Important Events & Both calendars.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            aria-label="Close schedule modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {canEditSingleWeek && editingContextDateKey && editingMasterEvent && (
            <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.05] p-2.5 space-y-2">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                Apply Changes To
              </span>
              <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Edit scope">
                <button
                  type="button"
                  onClick={() => handleSwitchEditScope('single')}
                  aria-pressed={editScope === 'single'}
                  className={`px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                    editScope === 'single'
                      ? 'bg-violet-600 text-white border-violet-600'
                      : 'bg-white dark:bg-[#0D111E] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45]'
                  }`}
                >
                  Only {formatDateShort(editingContextDateKey)}
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchEditScope('series')}
                  aria-pressed={editScope === 'series'}
                  className={`px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                    editScope === 'series'
                      ? 'bg-violet-600 text-white border-violet-600'
                      : 'bg-white dark:bg-[#0D111E] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45]'
                  }`}
                >
                  Every {WEEKDAY_NAMES[editingMasterEvent.dayOfWeek]}
                </button>
              </div>
            </div>
          )}

          {isSingleDateScope && editingContextDateKey && editingMasterEvent ? (
            <>
              <div className="rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#12172B] px-3 py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {editingMasterEvent.title}
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-600 dark:text-violet-300 shrink-0">
                    {editingMasterEvent.subject}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Regular weekly time:{' '}
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {formatTime12h(editingMasterEvent.startTime)}
                    {editingMasterEvent.endTime
                      ? ` – ${formatTime12h(editingMasterEvent.endTime)}`
                      : ''}
                  </span>{' '}
                  (every {WEEKDAY_NAMES[editingMasterEvent.dayOfWeek]})
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="schedule-start-time"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    New Start ({formatTime12h(startTime)})
                  </label>
                  <input
                    id="schedule-start-time"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="schedule-end-time"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    New End{' '}
                    {liveEndDurationText ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        ({liveEndDurationText})
                      </span>
                    ) : (
                      '(optional)'
                    )}
                  </label>
                  <input
                    id="schedule-end-time"
                    type="time"
                    value={endTime}
                    onChange={(e) => {
                      setEndTime(e.target.value);
                      if (formError) setFormError('');
                    }}
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onSetDateOverride?.(editingMasterEvent.id, editingContextDateKey, {
                      cancelled: true,
                    });
                    setModalOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-lg transition-colors"
                >
                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Skip {formatDateShort(editingContextDateKey)} only</span>
                </button>

                {existingDateOverride && (
                  <button
                    type="button"
                    onClick={() => {
                      onSetDateOverride?.(editingMasterEvent.id, editingContextDateKey, null);
                      setModalOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#161C33] hover:bg-slate-200 dark:hover:bg-[#1E2642] border border-slate-200 dark:border-[#242B45] rounded-lg transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reset to weekly time</span>
                  </button>
                )}
              </div>

              {formError && <p className="text-xs font-medium text-rose-500">{formError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-[#1E243B]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#151B30] hover:bg-slate-200 dark:hover:bg-[#1E2642] rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors"
                >
                  Save {formatDateShort(editingContextDateKey)} Time
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Calendar Type
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRecurrence('weekly');
                      if (!editingId && subject === 'Exam') setSubject('English');
                    }}
                    aria-pressed={recurrence === 'weekly'}
                    className={`flex flex-col items-center justify-center gap-0.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                      recurrence === 'weekly'
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-slate-50 dark:bg-[#12172B] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Weekly Lesson</span>
                    </span>
                    <span className="text-[10px] font-normal opacity-80">Every week</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRecurrence('once');
                      if (!editingId && subject === 'English') setSubject('Exam');
                    }}
                    aria-pressed={recurrence === 'once'}
                    className={`flex flex-col items-center justify-center gap-0.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                      recurrence === 'once'
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-slate-50 dark:bg-[#12172B] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Important Event</span>
                    </span>
                    <span className="text-[10px] font-normal opacity-80">Exam, Friends, Date</span>
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="schedule-title-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Title
                </label>
                <input
                  id="schedule-title-input"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (formError) setFormError('');
                  }}
                  maxLength={LIMITS.MAX_EVENT_TITLE_LEN}
                  placeholder={
                    recurrence === 'weekly'
                      ? 'e.g., English lesson with Mr. Karim'
                      : 'e.g., Physics Exam Ch. 2 / Hangout with Friends'
                  }
                  autoFocus
                  className="w-full px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {recurrence === 'weekly' ? (
                  <div>
                    <label
                      htmlFor="schedule-day-select"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Day of Week
                    </label>
                    <select
                      id="schedule-day-select"
                      value={dayOfWeek}
                      onChange={(e) => setDayOfWeek(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
                    >
                      {WEEKDAY_NAMES.map((name, idx) => (
                        <option key={name} value={idx}>
                          Every {name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="schedule-date-input"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Event Date
                    </label>
                    <input
                      id="schedule-date-input"
                      type="date"
                      value={dateKey}
                      onChange={(e) => setDateKey(e.target.value)}
                      className="w-full px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="schedule-priority-select"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Priority
                  </label>
                  <select
                    id="schedule-priority-select"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as SchedulePriority)}
                    className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
                  >
                    <option value="high">High Priority</option>
                    <option value="medium">Medium Priority</option>
                    <option value="low">Low Priority</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="schedule-start-time"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Start Time ({formatTime12h(startTime)})
                  </label>
                  <input
                    id="schedule-start-time"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="schedule-end-time"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    End Time{' '}
                    {liveEndDurationText ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        ({liveEndDurationText})
                      </span>
                    ) : (
                      '(for Time Chart)'
                    )}
                  </label>
                  <input
                    id="schedule-end-time"
                    type="time"
                    value={endTime}
                    onChange={(e) => {
                      setEndTime(e.target.value);
                      if (formError) setFormError('');
                    }}
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              {recurrence === 'once' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-0.5">
                    Quick tag:
                  </span>
                  {QUICK_EVENT_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setSubject(tag)}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors ${
                        subject === tag
                          ? 'bg-violet-600 text-white border-violet-600'
                          : 'bg-slate-50 dark:bg-[#12172B] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45] hover:border-violet-500/40'
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="schedule-subject-select"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Subject / Tag
                  </label>
                  <select
                    id="schedule-subject-select"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
                  >
                    <optgroup label="Important Event Tags">
                      {IMPORTANT_EVENT_TAG_PRESETS.map((tag) => (
                        <option key={tag} value={tag}>
                          {tag}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Senior 3 Subjects">
                      {SENIOR_3_SUBJECTS.map((subj) => (
                        <option key={subj} value={subj}>
                          {subj}
                        </option>
                      ))}
                    </optgroup>
                    <option value="Other">Other (custom)</option>
                  </select>
                </div>

                {subject === 'Other' ? (
                  <div>
                    <label
                      htmlFor="schedule-custom-subject"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Custom Tag
                    </label>
                    <input
                      id="schedule-custom-subject"
                      type="text"
                      value={customSubject}
                      onChange={(e) => setCustomSubject(e.target.value)}
                      maxLength={LIMITS.MAX_SUBJECT_LEN}
                      placeholder="e.g., Lab, Revision"
                      className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
                    />
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="schedule-note-input"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Note (optional)
                    </label>
                    <input
                      id="schedule-note-input"
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={LIMITS.MAX_EVENT_NOTE_LEN}
                      placeholder="Room, location, chapter..."
                      className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
                    />
                  </div>
                )}
              </div>

              {subject === 'Other' && (
                <div>
                  <label
                    htmlFor="schedule-note-extra"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Note (optional)
                  </label>
                  <input
                    id="schedule-note-extra"
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={LIMITS.MAX_EVENT_NOTE_LEN}
                    placeholder="Room, link, or reminder..."
                    className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] rounded-lg focus:outline-none focus:border-violet-500"
                  />
                </div>
              )}

              {recurrence === 'weekly' && editScope === 'series' && (
                <ScheduleBacklogRulesEditor
                  rules={backlogRules}
                  onChange={setBacklogRules}
                  customWorkKinds={customWorkKinds}
                  onAddCustomWorkKind={onAddCustomWorkKind}
                  studyTemplates={studyTemplates}
                  subject={subject}
                />
              )}

              {formError && <p className="text-xs font-medium text-rose-500">{formError}</p>}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#1E243B]">
                {editingId ? (
                  <ConfirmDeleteButton
                    onConfirm={() => {
                      onDeleteEvent(editingId);
                      setModalOpen(false);
                    }}
                    ariaLabel="Delete schedule event"
                    label="Delete"
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                  />
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#151B30] hover:bg-slate-200 dark:hover:bg-[#1E2642] rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors"
                  >
                    {editingId ? 'Save Changes' : 'Add to Calendar'}
                  </button>
                </div>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  ) : null;

  const dayPreviewNode = expandedDayKey
    ? (() => {
        const previewWeekdayIdx = getWeekdayIndexFromDateKey(expandedDayKey);
        const previewWeekdayName = WEEKDAY_NAMES[previewWeekdayIdx];
        const previewFullLabel = formatCalendarDayFullLabel(expandedDayKey);
        const isPreviewToday = expandedDayKey === todayDateKey;
        const previewAllDayEvents = getEventsForDate(events, expandedDayKey);
        const previewCounts = {
          all: previewAllDayEvents.length,
          lessons: previewAllDayEvents.filter((e) => e.recurrence === 'weekly').length,
          events: previewAllDayEvents.filter((e) => e.recurrence === 'once').length,
        };
        const previewWeeklyCount = expandedDayEvents.filter(
          (e) => e.recurrence === 'weekly'
        ).length;
        const previewOnceCount = expandedDayEvents.filter(
          (e) => e.recurrence === 'once'
        ).length;
        const previewHighCount = expandedDayEvents.filter(
          (e) => e.priority === 'high'
        ).length;
        const previewTotalMins = expandedDayEvents.reduce(
          (sum, evt) => sum + (computeScheduleDurationMinutes(evt.startTime, evt.endTime) ?? 0),
          0
        );
        const previewTotalDurationText = formatDurationChip(previewTotalMins);

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center sm:p-4 lg:p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="day-preview-heading"
            onClick={(e) => {
              if (e.target === e.currentTarget) setExpandedDayKey(null);
            }}
          >
            <div className="w-full h-full sm:max-w-5xl sm:h-[92vh] bg-white dark:bg-[#0B0F1C] sm:rounded-2xl border-0 sm:border border-slate-200 dark:border-[#242B45] shadow-2xl flex flex-col overflow-hidden">
              <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-[#1E243B] bg-slate-50/80 dark:bg-[#0E1324] flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-violet-600/15 text-violet-600 dark:text-violet-300 border border-violet-500/25 shrink-0">
                      <CalendarDays className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <h3
                      id="day-preview-heading"
                      className="font-display text-base sm:text-xl font-bold text-slate-900 dark:text-white"
                    >
                      {previewFullLabel}
                    </h3>
                    {isPreviewToday && (
                      <span className="text-[11px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-md bg-violet-600 text-white">
                        Today
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Showing{' '}
                    {calendarLayer === 'all'
                      ? 'both Weekly Lessons & Important Events'
                      : calendarLayer === 'lessons'
                      ? 'Weekly Lessons only'
                      : 'Important Events only'}{' '}
                    for {previewWeekdayName}.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#242B45] bg-white dark:bg-[#12172B] p-0.5">
                    <button
                      type="button"
                      onClick={() => setExpandedDayKey(shiftDateKey(expandedDayKey, -1))}
                      aria-label="Previous day"
                      className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-md"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedDayKey(todayDateKey)}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-violet-600 dark:hover:text-violet-300"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedDayKey(shiftDateKey(expandedDayKey, 1))}
                      aria-label="Next day"
                      className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-md"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => openCreateModal(previewWeekdayIdx, expandedDayKey, 'weekly')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-violet-700 dark:text-violet-200 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/25 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>+ Lesson</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openCreateModal(previewWeekdayIdx, expandedDayKey, 'once')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>+ Important Event</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExpandedDayKey(null)}
                    aria-label="Close day preview"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#161C32] hover:bg-slate-200 dark:hover:bg-[#1F2744] rounded-lg transition-colors"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Close</span>
                  </button>
                </div>
              </div>

              {/* Filter & Summary Bar inside Day Preview */}
              <div className="px-4 sm:px-6 py-2.5 border-b border-slate-200/70 dark:border-[#192038] bg-slate-50/50 dark:bg-[#0D1220] flex flex-wrap items-center justify-between gap-2 text-xs">
                {renderCalendarLayerTabs(previewCounts, 'sm')}

                <div className="flex flex-wrap items-center gap-2">
                  {expandedDayEvents.length > 0 && (
                    <>
                      <span className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-300 font-medium">
                        <Repeat className="w-3 h-3" aria-hidden="true" />
                        {previewWeeklyCount} lessons
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300 font-medium">
                        <CalendarCheck2 className="w-3 h-3" aria-hidden="true" />
                        {previewOnceCount} events
                      </span>
                      {previewHighCount > 0 && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
                            <Flag className="w-3 h-3" aria-hidden="true" />
                            {previewHighCount} high
                          </span>
                        </>
                      )}
                      {previewTotalDurationText && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="inline-flex items-center gap-1 font-mono text-slate-600 dark:text-slate-300">
                            <Clock className="w-3 h-3 text-slate-400" aria-hidden="true" />
                            {previewTotalDurationText}
                          </span>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Full-screen Day Items Body */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                {expandedDayEvents.length === 0 && expandedDaySkippedLessons.length === 0 ? (
                  <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center border border-dashed border-slate-200 dark:border-[#242B45] rounded-2xl p-6 bg-slate-50/40 dark:bg-[#0E1322]/60">
                    <div className="w-12 h-12 rounded-2xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-500 mb-3">
                      <Calendar className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      {expandedDayAllCount > 0
                        ? `No items match current filter on ${previewWeekdayName}`
                        : `Nothing scheduled for ${previewWeekdayName} yet`}
                    </h4>
                    <p className="mt-1 max-w-md text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      {expandedDayAllCount > 0
                        ? 'Switch to "Both" or reset Priority/Focus filters to view hidden items.'
                        : `Add repeating weekly lessons for every ${previewWeekdayName} or important events (exams, outings, appointments) on ${previewFullLabel}.`}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      {expandedDayAllCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectLayer('all');
                            setPriorityFilter('all');
                            setFocusMode(false);
                          }}
                          className="px-3.5 py-2 text-xs font-semibold text-violet-600 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 rounded-lg transition-colors"
                        >
                          Show Both &amp; Clear Filters
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          openCreateModal(
                            previewWeekdayIdx,
                            expandedDayKey,
                            calendarLayer === 'events' ? 'once' : 'weekly'
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        <span>Add to {previewWeekdayName}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {expandedDayEvents.map((evt) => {
                      const style = PRIORITY_STYLES[evt.priority];
                      const mins = computeScheduleDurationMinutes(evt.startTime, evt.endTime);
                      const durationText = formatDurationChip(mins);

                      return (
                        <div
                          key={evt.id}
                          className={`rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${style.cardBorder}`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-5 min-w-0 flex-1">
                            <div className="sm:w-44 shrink-0">
                              <div className="inline-flex items-center gap-1.5 font-mono text-sm sm:text-base font-bold text-slate-900 dark:text-white tabular-nums">
                                <Clock className="w-4 h-4 text-violet-500 shrink-0" aria-hidden="true" />
                                <span>{formatTime12h(evt.startTime)}</span>
                              </div>
                              {evt.endTime && (
                                <p className="mt-0.5 pl-5.5 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                  until {formatTime12h(evt.endTime)}
                                  {durationText ? ` (${durationText})` : ''}
                                </p>
                              )}
                              {evt.isTimeOverriddenForDate && evt.baseStartTime && (
                                <p className="mt-1 pl-5.5 text-[11px] font-medium text-amber-600 dark:text-amber-300">
                                  Moved for {formatDateShort(expandedDayKey)} · regularly{' '}
                                  {formatTime12h(evt.baseStartTime)}
                                </p>
                              )}
                            </div>

                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-semibold ${style.pill}`}
                                >
                                  <Flag className="w-3 h-3" aria-hidden="true" />
                                  {style.label}
                                </span>

                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-[#171E36] text-slate-700 dark:text-slate-200 font-medium">
                                  {evt.subject}
                                </span>

                                {evt.recurrence === 'weekly' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/10 text-violet-600 dark:text-violet-300 border border-violet-500/20 font-medium">
                                    <Repeat className="w-3 h-3" aria-hidden="true" />
                                    Weekly Lesson
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25 font-medium">
                                    <CalendarCheck2 className="w-3 h-3" aria-hidden="true" />
                                    Important Event
                                  </span>
                                )}

                                {evt.isTimeOverriddenForDate && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-semibold">
                                    This week only
                                  </span>
                                )}
                              </div>

                              <h4 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white break-words">
                                {evt.title}
                              </h4>

                              {evt.note && (
                                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                                  {evt.note}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200/60 dark:border-[#1E243B]">
                            {onSendToStudyPlan && (
                              <button
                                type="button"
                                onClick={() => onSendToStudyPlan(evt)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 rounded-lg transition-colors whitespace-nowrap"
                              >
                                <BookPlus className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>To Study Plan</span>
                              </button>
                            )}
                            {onSendToOtherStuff && (
                              <button
                                type="button"
                                onClick={() => onSendToOtherStuff(evt)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/25 rounded-lg transition-colors whitespace-nowrap"
                              >
                                <ListPlus className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>To Other Stuff</span>
                              </button>
                            )}
                            {evt.recurrence === 'weekly' && onSetDateOverride && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSetDateOverride(evt.id, expandedDayKey, { cancelled: true })
                                }
                                aria-label={`Skip ${evt.title} on ${formatDateShort(expandedDayKey)} only`}
                                title="Cancel/skip only this week (keeps all other weeks)"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 rounded-lg transition-colors"
                              >
                                <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Skip this week</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(evt, expandedDayKey)}
                              aria-label={`Edit ${evt.title}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-[#151B30] hover:bg-slate-100 dark:hover:bg-[#1E2642] border border-slate-200 dark:border-[#242B45] rounded-lg transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            <ConfirmDeleteButton
                              onConfirm={() => onDeleteEvent(evt.id)}
                              ariaLabel={`Delete ${evt.title}`}
                              label="Delete"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 border border-rose-500/20 rounded-lg transition-colors"
                            />
                          </div>
                        </div>
                      );
                    })}

                    {expandedDaySkippedLessons.length > 0 && (
                      <div className="pt-2 space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                          Skipped on {formatDateShort(expandedDayKey)} Only (Other Weeks Active)
                        </p>
                        {expandedDaySkippedLessons.map((evt) => (
                          <div
                            key={`${evt.id}_skipped`}
                            className="rounded-xl border border-dashed border-amber-500/35 bg-amber-500/[0.04] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold line-through text-slate-500 dark:text-slate-400">
                                {evt.title}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {evt.subject} · Regular weekly time:{' '}
                                {formatTime12h(evt.baseStartTime || evt.startTime)}
                              </p>
                            </div>
                            {onSetDateOverride && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSetDateOverride(evt.id, expandedDayKey, null)
                                }
                                aria-label={`Restore ${evt.title} on ${formatDateShort(expandedDayKey)}`}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-lg transition-colors"
                              >
                                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Restore for {formatDateShort(expandedDayKey)}</span>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()
    : null;

  /* ==========================================================================
     DAILY / DASHBOARD OVERVIEW LANDING VIEW (compact = true)
     ========================================================================== */
  if (compact) {
    const todayWeekdayIdx = getWeekdayIndexFromDateKey(todayDateKey);
    const todayWeekdayName = WEEKDAY_NAMES[todayWeekdayIdx];

    return (
      <>
        <section
          aria-labelledby="today-schedule-heading"
          className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-violet-500" aria-hidden="true" />
                <h2
                  id="today-schedule-heading"
                  className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
                >
                  Today&apos;s Priorities &amp; Weekly Schedule
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {todayWeekdayName} ·{' '}
                {todayAllEvents.length > 0
                  ? `${todayLessonsCount} weekly lesson${todayLessonsCount === 1 ? '' : 's'} · ${todayImportantCount} important event${todayImportantCount === 1 ? '' : 's'}`
                  : 'No lessons or important events scheduled for today yet'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openCreateModal(todayWeekdayIdx, todayDateKey, 'weekly')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-200 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/25 rounded-lg transition-colors whitespace-nowrap"
              >
                <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
                <span>+ Weekly Lesson</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateModal(todayWeekdayIdx, todayDateKey, 'once')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>+ Important Event</span>
              </button>
              <button
                type="button"
                onClick={() => setExpandedDayKey(todayDateKey)}
                aria-label="Expand today's schedule full screen"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#13182B] hover:bg-slate-200 dark:hover:bg-[#1B223B] rounded-lg transition-colors whitespace-nowrap"
              >
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Expand Day</span>
              </button>
              {onOpenFullCalendar && (
                <button
                  type="button"
                  onClick={onOpenFullCalendar}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-violet-600 dark:text-violet-400 hover:bg-violet-500/10 rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>Open Schedule</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* 3-Calendar Switcher + Priority Filter */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-[#192038]">
            {renderCalendarLayerTabs(
              {
                all: todayAllEvents.length,
                lessons: todayLessonsCount,
                events: todayImportantCount,
              },
              'sm'
            )}
            {renderPriorityFilterBar(true)}
          </div>

          {/* Up Next Highlight on Today's View */}
          {upNextItem && (
            <div className="rounded-lg border border-violet-500/30 bg-violet-500/[0.05] dark:bg-violet-500/[0.08] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-violet-600 text-white">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  Up Next
                </span>
                <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {upNextItem.isToday ? 'Today' : upNextItem.dayShort} ·{' '}
                  {formatTime12h(upNextItem.event.startTime)}
                </span>
                <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {upNextItem.event.title}
                </span>
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                    PRIORITY_STYLES[upNextItem.event.priority].pill
                  }`}
                >
                  {PRIORITY_STYLES[upNextItem.event.priority].shortLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExpandedDayKey(upNextItem.dateKey)}
                className="text-xs font-semibold text-violet-600 dark:text-violet-300 hover:underline whitespace-nowrap"
              >
                View Day Details
              </button>
            </div>
          )}

          {/* Filtered Today Cards or Contextual Empty State */}
          {todayFilteredEvents.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {todayFilteredEvents.map((evt) => {
                const style = PRIORITY_STYLES[evt.priority];
                const mins = computeScheduleDurationMinutes(evt.startTime, evt.endTime);
                const durationChip = formatDurationChip(mins);
                const isLesson = evt.recurrence === 'weekly';
                return (
                  <div
                    key={evt.id}
                    className={`rounded-lg border px-3 py-2.5 flex items-start justify-between gap-2.5 ${style.cardBorder}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                        <span className={`w-2 h-2 rounded-full ${style.dot}`} aria-hidden="true" />
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                          {formatTime12h(evt.startTime)}
                          {evt.endTime ? ` – ${formatTime12h(evt.endTime)}` : ''}
                        </span>
                        {durationChip && (
                          <span className="text-[10px] font-mono text-slate-400">
                            ({durationChip})
                          </span>
                        )}
                        <span className="text-slate-400">·</span>
                        <span className={`font-medium ${style.text}`}>{evt.subject}</span>
                      </div>

                      <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white break-words">
                          {evt.title}
                        </p>
                        {isLesson ? (
                          <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.2 rounded bg-violet-500/10 text-violet-600 dark:text-violet-300 font-medium">
                            <Repeat className="w-2.5 h-2.5" aria-hidden="true" />
                            Lesson
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 font-medium">
                            <CalendarCheck2 className="w-2.5 h-2.5" aria-hidden="true" />
                            Event
                          </span>
                        )}
                        {evt.isTimeOverriddenForDate && (
                          <span
                            title={`Time changed for today only · Regularly ${formatTime12h(
                              evt.baseStartTime || evt.startTime
                            )}`}
                            className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          >
                            Moved today
                          </span>
                        )}
                      </div>

                      {evt.note && (
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {evt.note}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {onSendToStudyPlan && (
                        <button
                          type="button"
                          onClick={() => onSendToStudyPlan(evt)}
                          title={`Add "${evt.title}"${mins ? ` (${mins}m)` : ''} to Today's Study Plan`}
                          aria-label={`Add ${evt.title} to today's study plan`}
                          className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 rounded-md transition-colors"
                        >
                          <BookPlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onSendToOtherStuff && (
                        <button
                          type="button"
                          onClick={() => onSendToOtherStuff(evt)}
                          title={`Send "${evt.title}" to Other Stuff (keeps priority & note)`}
                          aria-label={`Send ${evt.title} to Other Stuff`}
                          className="p-1.5 text-violet-600 dark:text-violet-400 hover:bg-violet-500/15 rounded-md transition-colors"
                        >
                          <ListPlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isLesson && onSetDateOverride && (
                        <button
                          type="button"
                          onClick={() =>
                            onSetDateOverride(evt.id, todayDateKey, { cancelled: true })
                          }
                          aria-label={`Skip ${evt.title} today only`}
                          title="Skip today only (keeps other weeks)"
                          className="p-1.5 text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-500/10 rounded-md transition-colors"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(evt, todayDateKey)}
                        aria-label={`Edit ${evt.title}`}
                        className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-white rounded-md transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-200 dark:border-[#242B45] bg-slate-50/45 dark:bg-[#0B0F1A] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {todayAllEvents.length > 0
                  ? `No items match ${
                      calendarLayer === 'lessons'
                        ? 'Weekly Lessons'
                        : calendarLayer === 'events'
                        ? 'Important Events'
                        : 'selected priorities'
                    } for today.`
                  : 'Add weekly repeating lessons or important dates (exams, appointments, outings) to track today.'}
              </span>
              <div className="flex items-center gap-2">
                {todayAllEvents.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectLayer('all');
                      setPriorityFilter('all');
                      setFocusMode(false);
                    }}
                    className="font-semibold text-violet-600 dark:text-violet-300 hover:underline"
                  >
                    Show Both
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    openCreateModal(
                      todayWeekdayIdx,
                      todayDateKey,
                      calendarLayer === 'events' ? 'once' : 'weekly'
                    )
                  }
                  className="font-semibold text-violet-600 dark:text-violet-300 hover:underline"
                >
                  + Add for {todayWeekdayName}
                </button>
              </div>
            </div>
          )}

          {todaySkippedLessons.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                Skipped today:
              </span>
              {todaySkippedLessons.map((evt) => (
                <div
                  key={`${evt.id}_today_skip`}
                  className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-dashed border-amber-500/35 bg-amber-500/[0.04] text-[11px]"
                >
                  <span className="line-through text-slate-500 dark:text-slate-400">
                    {evt.title}
                  </span>
                  {onSetDateOverride && (
                    <button
                      type="button"
                      onClick={() => onSetDateOverride(evt.id, todayDateKey, null)}
                      aria-label={`Restore ${evt.title} for today`}
                      className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Restore</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
        {dayPreviewNode}
        {modalNode}
      </>
    );
  }

  /* ==========================================================================
     FULL SCHEDULE TAB VIEW (Week & Month Planner + Real Study Insights)
     ========================================================================== */
  const totalDonutWeightText =
    periodSummary.totalTimedMinutes > 0
      ? formatDurationChip(periodSummary.totalTimedMinutes) ?? '0m'
      : `${periodSummary.totalItems}`;

  return (
    <>
      <section
        aria-labelledby="weekly-calendar-heading"
        className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4 sm:p-5 space-y-5"
      >
        {/* Planner Toolbar */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-[#192038]">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-violet-600/15 text-violet-600 dark:text-violet-300 border border-violet-500/25 shrink-0">
                <CalendarDays className="w-4 h-4" aria-hidden="true" />
              </span>
              <h2
                id="weekly-calendar-heading"
                className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white"
              >
                {viewMode === 'month' ? 'Monthly Study Planner' : 'Weekly Study Planner'}
              </h2>
              <span className="font-mono text-xs px-2.5 py-0.5 rounded-md bg-violet-500/10 text-violet-600 dark:text-violet-300 border border-violet-500/25">
                {viewMode === 'month' ? monthGrid.monthLabel : weekRangeLabel}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Switch seamlessly between Both Calendars, Weekly Lessons, and Important Events across Week &amp; Month views.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 3-Calendar Switcher */}
            {renderCalendarLayerTabs({
              all: events.length,
              lessons: totalWeeklyLessonsCount,
              events: totalImportantEventsCount,
            })}

            {/* Week / Month Toggle */}
            <div
              role="group"
              aria-label="Calendar view mode"
              className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#12172A] p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode('week')}
                aria-pressed={viewMode === 'week'}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  viewMode === 'week'
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Week</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('month')}
                aria-pressed={viewMode === 'month'}
                aria-label="Expand to month view"
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  viewMode === 'month'
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Month</span>
              </button>
            </div>

            {/* Period Navigation */}
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#12172A] p-0.5">
              <button
                type="button"
                onClick={() =>
                  viewMode === 'month'
                    ? setMonthOffset((m) => m - 1)
                    : setWeekOffset((w) => w - 1)
                }
                aria-label={viewMode === 'month' ? 'Previous month' : 'Previous week'}
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-md"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => (viewMode === 'month' ? setMonthOffset(0) : setWeekOffset(0))}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-violet-600 dark:hover:text-violet-300 whitespace-nowrap"
              >
                {viewMode === 'month' ? 'This Month' : 'This Week'}
              </button>
              <button
                type="button"
                onClick={() =>
                  viewMode === 'month'
                    ? setMonthOffset((m) => m + 1)
                    : setWeekOffset((w) => w + 1)
                }
                aria-label={viewMode === 'month' ? 'Next month' : 'Next week'}
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-md"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Create Buttons */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openCreateModal(undefined, todayDateKey, 'weekly')}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-violet-700 dark:text-violet-200 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/25 rounded-lg transition-colors whitespace-nowrap"
              >
                <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
                <span>+ Lesson</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateModal(undefined, todayDateKey, 'once')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Event</span>
              </button>
            </div>
          </div>
        </div>

        {/* Study-Supporting Studio Summary Cards (100% Real Data, Zero Weather) */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {/* Card 1: Period Overview */}
          <div className="rounded-xl border border-slate-200 dark:border-[#1E243B] bg-slate-50/60 dark:bg-[#101526] p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {viewMode === 'month' ? 'Monthly Overview' : 'Weekly Overview'}
              </span>
              <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                {periodSummary.totalItems} shown
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-[#1E243B] p-2 text-center">
                <p className="font-mono text-lg font-bold text-rose-500 tabular-nums">
                  {periodSummary.highCount}
                </p>
                <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  High Prio
                </p>
              </div>
              <div className="rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-[#1E243B] p-2 text-center">
                <p className="font-mono text-lg font-bold text-violet-500 tabular-nums">
                  {periodSummary.mediumCount}
                </p>
                <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  Med Prio
                </p>
              </div>
              <div className="rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-[#1E243B] p-2 text-center">
                <p className="font-mono text-lg font-bold text-sky-500 tabular-nums">
                  {periodSummary.lessonsCount}/{periodSummary.eventsCount}
                </p>
                <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  Les / Evt
                </p>
              </div>
            </div>
          </div>

          {/* Card 2: Up Next */}
          <div className="rounded-xl border border-slate-200 dark:border-[#1E243B] bg-slate-50/60 dark:bg-[#101526] p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Clock className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
                <span>Up Next</span>
              </span>
              {upNextItem && (
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                    PRIORITY_STYLES[upNextItem.event.priority].pill
                  }`}
                >
                  {PRIORITY_STYLES[upNextItem.event.priority].shortLabel}
                </span>
              )}
            </div>

            {upNextItem ? (
              <div className="mt-2.5 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-mono font-semibold text-violet-600 dark:text-violet-300">
                    {upNextItem.isToday ? 'Today' : `${upNextItem.dayShort} · ${formatDateShort(upNextItem.dateKey)}`},{' '}
                    {formatTime12h(upNextItem.event.startTime)}
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white truncate">
                    {upNextItem.event.title}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {upNextItem.event.subject} ·{' '}
                    {upNextItem.event.recurrence === 'weekly' ? 'Weekly Lesson' : 'Important Event'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedDayKey(upNextItem.dateKey)}
                  className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#151B30] hover:bg-slate-100 dark:hover:bg-[#1E2642] border border-slate-200 dark:border-[#242B45] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  View Details
                </button>
              </div>
            ) : (
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No upcoming items matching filter.
                </p>
                <button
                  type="button"
                  onClick={() => openCreateModal(undefined, todayDateKey, 'once')}
                  className="text-xs font-semibold text-violet-600 dark:text-violet-300 hover:underline whitespace-nowrap"
                >
                  + Schedule
                </button>
              </div>
            )}
          </div>

          {/* Card 3: Subject Time Allocation Donut */}
          <div className="rounded-xl border border-slate-200 dark:border-[#1E243B] bg-slate-50/60 dark:bg-[#101526] p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <PieChart className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
                <span>Time Allocation</span>
              </span>
              <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                {periodSummary.totalTimedMinutes > 0 ? 'Timed hours' : 'By count'}
              </span>
            </div>

            {donutSegments.length > 0 ? (
              <div className="mt-2.5 flex items-center gap-3">
                <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                  <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                    <circle
                      cx="40"
                      cy="40"
                      r="32"
                      fill="none"
                      strokeWidth="8"
                      className="stroke-slate-200 dark:stroke-[#1B2138]"
                    />
                    {donutSegments.map((seg) => (
                      <circle
                        key={seg.subject}
                        cx="40"
                        cy="40"
                        r="32"
                        fill="none"
                        strokeWidth="8"
                        stroke={seg.color}
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                      />
                    ))}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                      {totalDonutWeightText}
                    </span>
                    <span className="text-[9px] text-slate-400">
                      {periodSummary.totalTimedMinutes > 0 ? 'Total' : 'Items'}
                    </span>
                  </div>
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  {donutSegments.slice(0, 4).map((seg) => (
                    <div key={seg.subject} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: seg.color }}
                          aria-hidden="true"
                        />
                        <span className="text-slate-700 dark:text-slate-200 font-medium truncate">
                          {seg.subject}
                        </span>
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                        {seg.minutes > 0 ? formatDurationChip(seg.minutes) : `${seg.count}×`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Add lessons or events with start &amp; end times to track study time per subject.
              </p>
            )}
          </div>

          {/* Card 4: Important Events or Weekly Lessons Roster (respects active calendar layer) */}
          <div className="rounded-xl border border-slate-200 dark:border-[#1E243B] bg-slate-50/60 dark:bg-[#101526] p-3.5 flex flex-col justify-between">
            {calendarLayer === 'lessons' ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Repeat className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
                    <span>Weekly Lessons</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => openCreateModal(undefined, todayDateKey, 'weekly')}
                    className="text-[11px] font-semibold text-violet-600 dark:text-violet-300 hover:underline"
                  >
                    + New
                  </button>
                </div>

                {visibleEvents.length > 0 ? (
                  <div className="mt-2 space-y-1.5">
                    {visibleEvents.slice(0, 3).map((evt) => (
                      <button
                        key={evt.id}
                        type="button"
                        onClick={() => openEditModal(evt)}
                        className="w-full text-left flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-white dark:bg-[#0D111E] border border-slate-200/70 dark:border-[#1E243B] hover:border-violet-500/40 transition-colors"
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${PRIORITY_STYLES[evt.priority].dot}`}
                            aria-hidden="true"
                          />
                          <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {evt.title}
                          </span>
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                          {WEEKDAY_SHORT_NAMES[evt.dayOfWeek]}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No repeating weekly lessons match the current filter.
                    </p>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <CalendarCheck2 className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                    <span>Important Events</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => openCreateModal(undefined, todayDateKey, 'once')}
                    className="text-[11px] font-semibold text-violet-600 dark:text-violet-300 hover:underline"
                  >
                    + New
                  </button>
                </div>

                {upcomingImportantEvents.filter((evt) =>
                  priorityFilter === 'all'
                    ? !focusMode || evt.priority !== 'low'
                    : evt.priority === priorityFilter
                ).length > 0 ? (
                  <div className="mt-2 space-y-1.5">
                    {upcomingImportantEvents
                      .filter((evt) =>
                        priorityFilter === 'all'
                          ? !focusMode || evt.priority !== 'low'
                          : evt.priority === priorityFilter
                      )
                      .slice(0, 3)
                      .map((evt) => (
                        <button
                          key={evt.id}
                          type="button"
                          onClick={() => setExpandedDayKey(evt.dateKey || todayDateKey)}
                          className="w-full text-left flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-white dark:bg-[#0D111E] border border-slate-200/70 dark:border-[#1E243B] hover:border-violet-500/40 transition-colors"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${PRIORITY_STYLES[evt.priority].dot}`}
                              aria-hidden="true"
                            />
                            <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {evt.title}
                            </span>
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                            {formatDateShort(evt.dateKey)}
                          </span>
                        </button>
                      ))}
                  </div>
                ) : (
                  <div className="mt-2.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No upcoming exams, appointments, or outings match the current filter.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* MAIN WEEK OR MONTH CALENDAR */}
        {viewMode === 'week' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
            {weekDays.map((day) => {
              const isToday = day.dateKey === todayDateKey;
              const dayWithCancelled = getEventsForDate(visibleEvents, day.dateKey, {
                includeCancelled: true,
              });
              const dayEvents = dayWithCancelled.filter((e) => !e.isCancelledForDate);
              const skippedDayLessons = dayWithCancelled.filter((e) => e.isCancelledForDate);
              const dayTotalMins = dayEvents.reduce(
                (sum, evt) => sum + (computeScheduleDurationMinutes(evt.startTime, evt.endTime) ?? 0),
                0
              );
              const dayDurationLabel = formatDurationChip(dayTotalMins);

              return (
                <div
                  key={day.dateKey}
                  className={`rounded-xl border p-3 flex flex-col min-h-[240px] transition-colors ${
                    isToday
                      ? 'border-violet-500/70 bg-violet-500/[0.05] dark:bg-violet-500/[0.08] shadow-xs'
                      : 'border-slate-200 dark:border-[#1E243B] bg-slate-50/45 dark:bg-[#0B0F1A]'
                  }`}
                >
                  {/* Day Header */}
                  <div className="pb-2.5 border-b border-slate-200/70 dark:border-[#1A2036] space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span
                          className={`text-xs font-bold uppercase tracking-wide ${
                            isToday
                              ? 'text-violet-600 dark:text-violet-300'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {day.dayShort}
                        </span>
                        {isToday && (
                          <span className="text-[9px] font-bold uppercase tracking-wide px-1 py-0.5 rounded bg-violet-600 text-white shrink-0 leading-none">
                            Today
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setExpandedDayKey(day.dateKey)}
                          aria-label={`Expand ${day.dayName}, ${day.monthShort} ${day.dayNum} full screen`}
                          title={`Expand ${day.dayName} full screen`}
                          className="p-0.5 rounded-md text-slate-400 hover:text-violet-600 dark:hover:text-violet-300 hover:bg-violet-500/10 transition-colors"
                        >
                          <Maximize2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openCreateModal(day.dayOfWeek, day.dateKey)}
                          aria-label={`Add event on ${day.dayName}`}
                          title={`Add lesson or event on ${day.dayName}`}
                          className="p-0.5 rounded-md text-slate-400 hover:text-violet-600 dark:hover:text-violet-300 hover:bg-violet-500/10 transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {day.monthShort} {day.dayNum}
                        {dayDurationLabel ? ` · ${dayDurationLabel}` : ''}
                      </p>
                      {dayEvents.length > 0 && (
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-200/80 dark:bg-[#171E36] text-slate-600 dark:text-slate-300 shrink-0">
                          {dayEvents.length}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Day Events */}
                  <div className="mt-2.5 space-y-2 flex-1">
                    {dayEvents.length === 0 && skippedDayLessons.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => openCreateModal(day.dayOfWeek, day.dateKey)}
                        className="w-full h-24 rounded-lg border border-dashed border-slate-200/80 dark:border-[#1D243C] flex flex-col items-center justify-center text-[11px] text-slate-400 dark:text-slate-500 hover:text-violet-600 dark:hover:text-violet-300 hover:border-violet-500/40 transition-colors"
                      >
                        <span>Free day</span>
                        <span className="mt-0.5 text-[10px] opacity-80">+ Add item</span>
                      </button>
                    ) : (
                      <>
                        {dayEvents.map((evt) => {
                          const style = PRIORITY_STYLES[evt.priority];
                          const mins = computeScheduleDurationMinutes(evt.startTime, evt.endTime);
                          const durationChip = formatDurationChip(mins);
                          const isLesson = evt.recurrence === 'weekly';

                          return (
                            <div
                              key={evt.id}
                              className={`group rounded-lg border p-2.5 space-y-1.5 ${style.cardBorder}`}
                            >
                              <div className="flex items-center justify-between gap-1 flex-wrap">
                                <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-slate-800 dark:text-slate-100 tabular-nums whitespace-nowrap">
                                  <Clock className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                                  <span>{formatCompactTimeRange(evt.startTime, evt.endTime)}</span>
                                </span>
                                {evt.isTimeOverriddenForDate && (
                                  <span
                                    title={`Time changed for ${day.monthShort} ${day.dayNum} only · Regularly ${formatTime12h(
                                      evt.baseStartTime || evt.startTime
                                    )}`}
                                    className="text-[9px] font-semibold px-1 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25"
                                  >
                                    Moved
                                  </span>
                                )}
                              </div>

                              <p className="text-xs font-semibold text-slate-900 dark:text-white leading-snug break-words">
                                {evt.title}
                              </p>

                              <div className="flex items-center justify-between gap-1 text-[10px] flex-wrap">
                                <span className="font-medium text-slate-500 dark:text-slate-400 truncate">
                                  {evt.subject}
                                  {durationChip ? ` · ${durationChip}` : ''}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    title={
                                      isLesson
                                        ? `Weekly Lesson · Repeats every ${day.dayName}`
                                        : `Important Event · ${evt.dateKey}`
                                    }
                                    className={`inline-flex items-center gap-0.5 text-[10px] px-1 py-0.2 rounded font-semibold ${
                                      isLesson
                                        ? 'bg-violet-500/10 text-violet-600 dark:text-violet-300'
                                        : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                    }`}
                                  >
                                    {isLesson ? (
                                      <>
                                        <Repeat className="w-2.5 h-2.5" aria-hidden="true" />
                                        <span>Lesson</span>
                                      </>
                                    ) : (
                                      <>
                                        <CalendarCheck2 className="w-2.5 h-2.5" aria-hidden="true" />
                                        <span>Event</span>
                                      </>
                                    )}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-0.5 font-semibold shrink-0 ${style.text}`}
                                  >
                                    <Flag className="w-2.5 h-2.5" aria-hidden="true" />
                                    {style.shortLabel}
                                  </span>
                                </div>
                              </div>

                              {evt.note && (
                                <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                                  {evt.note}
                                </p>
                              )}

                              <div className="pt-1.5 flex flex-wrap items-center justify-between gap-1 border-t border-slate-200/60 dark:border-[#1E243B]">
                                <div className="flex items-center gap-2">
                                  {onSendToStudyPlan && (
                                    <button
                                      type="button"
                                      onClick={() => onSendToStudyPlan(evt)}
                                      title={`Send "${evt.title}"${mins ? ` (${mins}m)` : ''} to Today's Study Plan`}
                                      className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
                                    >
                                      <BookPlus className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      <span>To Study</span>
                                    </button>
                                  )}
                                  {onSendToOtherStuff && (
                                    <button
                                      type="button"
                                      onClick={() => onSendToOtherStuff(evt)}
                                      title={`Send "${evt.title}" to Other Stuff (keeps priority & note)`}
                                      className="inline-flex items-center gap-1 text-[10px] font-medium text-violet-600 dark:text-violet-300 hover:underline whitespace-nowrap shrink-0"
                                    >
                                      <ListPlus className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      <span>To Other</span>
                                    </button>
                                  )}
                                </div>
                                <div className="flex items-center gap-0.5 ml-auto shrink-0">
                                  {isLesson && onSetDateOverride && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSetDateOverride(evt.id, day.dateKey, { cancelled: true })
                                      }
                                      aria-label={`Skip ${evt.title} on ${day.monthShort} ${day.dayNum} only`}
                                      title={`Skip ${day.monthShort} ${day.dayNum} only (keeps other weeks)`}
                                      className="p-0.5 text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 rounded"
                                    >
                                      <Ban className="w-3 h-3" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(evt, day.dateKey)}
                                    aria-label={`Edit ${evt.title} on ${day.monthShort} ${day.dayNum}`}
                                    className="p-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-white rounded"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                  <ConfirmDeleteButton
                                    onConfirm={() => onDeleteEvent(evt.id)}
                                    ariaLabel={`Delete ${evt.title}`}
                                    iconClassName="w-3 h-3"
                                    compact
                                    className="p-0.5 text-slate-400 hover:text-rose-500 rounded transition-colors"
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        {skippedDayLessons.map((evt) => (
                          <div
                            key={`${evt.id}_skipped`}
                            className="rounded-lg border border-dashed border-amber-500/35 bg-amber-500/[0.04] px-2.5 py-2 space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400 whitespace-nowrap">
                                Skipped this week
                              </span>
                              {onSetDateOverride && (
                                <button
                                  type="button"
                                  onClick={() => onSetDateOverride(evt.id, day.dateKey, null)}
                                  aria-label={`Restore ${evt.title} on ${day.monthShort} ${day.dayNum}`}
                                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                                  <span>Restore</span>
                                </button>
                              )}
                            </div>
                            <p className="text-[11px] font-medium line-through text-slate-500 dark:text-slate-400 break-words">
                              {evt.title}
                            </p>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* MONTH VIEW */
          <div>
            <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-1.5 text-center">
              {WEEKDAY_SHORT_NAMES.map((name) => (
                <div
                  key={name}
                  className="py-1 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                >
                  {name}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {monthGrid.days.map((day) => {
                const isToday = day.dateKey === todayDateKey;
                const dayEvents = getEventsForDate(visibleEvents, day.dateKey);
                const visibleSlice = dayEvents.slice(0, 3);
                const overflowCount = Math.max(0, dayEvents.length - visibleSlice.length);

                return (
                  <div
                    key={day.dateKey}
                    className={`rounded-lg sm:rounded-xl border p-1.5 sm:p-2 min-h-[72px] sm:min-h-[126px] flex flex-col justify-between transition-colors ${
                      isToday
                        ? 'border-violet-500/80 bg-violet-500/[0.06] dark:bg-violet-500/[0.10]'
                        : day.isCurrentMonth
                        ? 'border-slate-200 dark:border-[#1E243B] bg-slate-50/45 dark:bg-[#0B0F1A]'
                        : 'border-slate-200/50 dark:border-[#161B2E] bg-slate-100/40 dark:bg-[#080B14] opacity-55'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => setExpandedDayKey(day.dateKey)}
                        aria-label={`Expand ${day.dayName}, ${day.monthShort} ${day.dayNum} full screen (${dayEvents.length} items)`}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs font-mono font-bold transition-colors ${
                          isToday
                            ? 'bg-violet-600 text-white'
                            : 'text-slate-800 dark:text-slate-200 hover:bg-violet-500/15 hover:text-violet-600 dark:hover:text-violet-300'
                        }`}
                      >
                        <span>{day.dayNum}</span>
                      </button>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => setExpandedDayKey(day.dateKey)}
                          aria-label={`Preview ${day.monthShort} ${day.dayNum}`}
                          title="Expand day full screen"
                          className="hidden sm:inline-flex p-1 rounded text-slate-400 hover:text-violet-600 dark:hover:text-violet-300 hover:bg-violet-500/10 transition-colors"
                        >
                          <Maximize2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openCreateModal(day.dayOfWeek, day.dateKey)}
                          aria-label={`Add event on ${day.monthShort} ${day.dayNum}`}
                          title={`Add item on ${day.monthShort} ${day.dayNum}`}
                          className="hidden sm:inline-flex p-1 rounded text-slate-400 hover:text-violet-600 dark:hover:text-violet-300 hover:bg-violet-500/10 transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* Mobile compact priority dots */}
                    <div className="sm:hidden mt-1.5 flex items-center justify-between gap-1">
                      {dayEvents.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setExpandedDayKey(day.dateKey)}
                          aria-label={`View ${dayEvents.length} scheduled items on ${day.monthShort} ${day.dayNum}`}
                          className="w-full flex items-center justify-between gap-1 px-1 py-0.5 rounded bg-violet-500/10"
                        >
                          <span className="flex items-center gap-0.5">
                            {dayEvents.slice(0, 3).map((evt) => (
                              <span
                                key={evt.id}
                                className={`w-1.5 h-1.5 rounded-full ${PRIORITY_STYLES[evt.priority].dot}`}
                              />
                            ))}
                          </span>
                          <span className="text-[9px] font-mono font-semibold text-violet-600 dark:text-violet-300">
                            {dayEvents.length}
                          </span>
                        </button>
                      ) : (
                        <span className="h-3" />
                      )}
                    </div>

                    {/* Desktop/tablet compact event chips */}
                    <div className="hidden sm:flex flex-col gap-1 mt-1.5 flex-1">
                      {visibleSlice.map((evt) => {
                        const style = PRIORITY_STYLES[evt.priority];
                        const isLesson = evt.recurrence === 'weekly';
                        return (
                          <button
                            key={evt.id}
                            type="button"
                            onClick={() => setExpandedDayKey(day.dateKey)}
                            title={
                              evt.isTimeOverriddenForDate
                                ? `${evt.title} · Moved to ${formatTime12h(evt.startTime)} for this week only`
                                : evt.title
                            }
                            className={`w-full text-left px-1.5 py-1 rounded border text-[10px] leading-tight truncate flex items-center gap-1 hover:brightness-110 transition-all ${style.cardBorder}`}
                          >
                            {isLesson ? (
                              <Repeat className="w-2.5 h-2.5 shrink-0 text-violet-500" aria-hidden="true" />
                            ) : (
                              <CalendarCheck2 className="w-2.5 h-2.5 shrink-0 text-amber-500" aria-hidden="true" />
                            )}
                            <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                              {formatTime12h(evt.startTime).replace(':00 ', '')}
                            </span>
                            {evt.isTimeOverriddenForDate && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span className="truncate font-medium text-slate-900 dark:text-white">
                              {evt.title}
                            </span>
                          </button>
                        );
                      })}
                      {overflowCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setExpandedDayKey(day.dateKey)}
                          className="text-[10px] font-semibold text-violet-600 dark:text-violet-300 hover:underline text-left px-1"
                        >
                          +{overflowCount} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Bottom Priority Filter & Focus Mode Bar */}
        {renderPriorityFilterBar(false)}

        {/* Mini Month Jump Calendar & Real Study Plan Tasks Strip */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-slate-100 dark:border-[#192038]">
          {/* Mini Month Navigator */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E243B] bg-slate-50/60 dark:bg-[#101526] p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                {monthGrid.monthLabel}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setMonthOffset((m) => m - 1)}
                  aria-label="Mini calendar previous month"
                  className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setMonthOffset(0)}
                  className="px-1.5 py-0.5 text-[10px] font-semibold text-violet-600 dark:text-violet-300 hover:underline"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setMonthOffset((m) => m + 1)}
                  aria-label="Mini calendar next month"
                  className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-400 mb-1">
              {WEEKDAY_SHORT_NAMES.map((d) => (
                <span key={d}>{d[0]}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {monthGrid.days.map((d) => {
                const isToday = d.dateKey === todayDateKey;
                const dayCount = getEventsForDate(visibleEvents, d.dateKey).length;
                return (
                  <button
                    key={d.dateKey}
                    type="button"
                    onClick={() => setExpandedDayKey(d.dateKey)}
                    title={`${d.monthShort} ${d.dayNum} · ${dayCount} scheduled item${dayCount === 1 ? '' : 's'}`}
                    className={`relative h-8 rounded-md text-[11px] font-mono flex flex-col items-center justify-center gap-0.5 transition-colors ${
                      isToday
                        ? 'bg-violet-600 text-white font-bold'
                        : d.isCurrentMonth
                        ? 'text-slate-700 dark:text-slate-200 hover:bg-violet-500/15'
                        : 'text-slate-400 dark:text-slate-600 opacity-55 hover:bg-slate-200/40 dark:hover:bg-[#192038]'
                    }`}
                  >
                    <span className="leading-none">{d.dayNum}</span>
                    {dayCount > 0 && !isToday && (
                      <span
                        className="w-1 h-1 rounded-full bg-violet-500"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Study Plan Tasks Companion */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E243B] bg-slate-50/60 dark:bg-[#101526] p-3.5 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Today&apos;s Study Plan Tasks
                </span>
              </div>
              {onOpenStudyPlan && (
                <button
                  type="button"
                  onClick={onOpenStudyPlan}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-600 dark:text-violet-300 hover:underline"
                >
                  <span>Open Study Plan</span>
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>

            {sortedStudyTasks.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-3 rounded-lg border border-dashed border-slate-200 dark:border-[#242B45]">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No study tasks added for today yet. Send any scheduled lesson here or add directly in Study Plan.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                {sortedStudyTasks.slice(0, 6).map((task) => (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg bg-white dark:bg-[#0D111E] border border-slate-200/80 dark:border-[#1E243B]"
                  >
                    <button
                      type="button"
                      onClick={() => onToggleStudyTask?.(task.id)}
                      disabled={!onToggleStudyTask}
                      aria-label={`Toggle ${task.title}`}
                      className="flex items-center gap-2 min-w-0 text-left flex-1"
                    >
                      {task.completed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-400 hover:text-violet-500 shrink-0" aria-hidden="true" />
                      )}
                      <span
                        className={`text-xs font-medium truncate ${
                          task.completed
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {task.title}
                      </span>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {task.subject && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#171E36] text-slate-600 dark:text-slate-300">
                          {task.subject}
                        </span>
                      )}
                      {task.plannedMinutes && (
                        <span className="text-[10px] font-mono text-slate-400">
                          {task.plannedMinutes}m
                        </span>
                      )}
                    </div>
                  </div>
                ))}
                {sortedStudyTasks.length > 6 && (
                  <p className="text-[11px] text-center text-slate-400 pt-1">
                    +{sortedStudyTasks.length - 6} more tasks in Study Plan
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {dayPreviewNode}
      {modalNode}
    </>
  );
}
