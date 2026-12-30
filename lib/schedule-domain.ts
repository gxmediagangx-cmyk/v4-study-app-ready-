import {
  addDaysToDateKey,
  getLocalDateKey,
  getWeekdayIndexFromDateKey,
  LIMITS,
  normalizeScheduleTime,
  normalizeSubject,
  sanitizeNote,
  sanitizeText,
  WEEKDAY_NAMES,
  WEEKDAY_SHORT_NAMES,
  type ResolvedScheduleOccurrence,
  type ScheduleBacklogJobRule,
  type ScheduleBacklogJobRuleStep,
  type SchedulePriority,
  type ScheduleRecurrence,
  type StudyTask,
  type WeeklyScheduleDateOverride,
  type WeeklyScheduleEvent,
} from './tracker-shared.ts';

export interface WeekCalendarDay {
  dayOfWeek: number;
  dateKey: string;
  dayShort: string;
  dayName: string;
  dayNum: number;
  monthShort: string;
}

export function getWeekDateDays(
  anchorDateKey: string,
  weekOffset = 0
): WeekCalendarDay[] {
  const weekday = getWeekdayIndexFromDateKey(anchorDateKey);
  const sundayDate = addDaysToDateKey(anchorDateKey, -weekday + weekOffset * 7);
  const days: WeekCalendarDay[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(
      sundayDate.getFullYear(),
      sundayDate.getMonth(),
      sundayDate.getDate() + i,
      12,
      0,
      0
    );
    days.push({
      dayOfWeek: i,
      dateKey: getLocalDateKey(d),
      dayShort: WEEKDAY_SHORT_NAMES[i],
      dayName: WEEKDAY_NAMES[i],
      dayNum: d.getDate(),
      monthShort: d.toLocaleDateString('en-US', { month: 'short' }),
    });
  }
  return days;
}

export interface MonthCalendarDay extends WeekCalendarDay {
  year: number;
  isCurrentMonth: boolean;
}

export function shiftDateKey(
  dateKey: string,
  deltaDays: number,
  fallbackDate: Date = new Date()
): string {
  return getLocalDateKey(addDaysToDateKey(dateKey, deltaDays, fallbackDate));
}

export function getMonthCalendarGrid(
  anchorDateKey: string,
  monthOffset = 0,
  fallbackDate: Date = new Date()
): {
  monthLabel: string;
  year: number;
  monthIndex: number;
  days: MonthCalendarDay[];
} {
  const baseDate = addDaysToDateKey(anchorDateKey, 0, fallbackDate);
  const firstOfTargetMonth = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth() + monthOffset,
    1,
    12,
    0,
    0
  );
  const targetYear = firstOfTargetMonth.getFullYear();
  const targetMonth = firstOfTargetMonth.getMonth();
  const monthLabel = firstOfTargetMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const startWeekday = firstOfTargetMonth.getDay();
  const lastOfTargetMonth = new Date(targetYear, targetMonth + 1, 0, 12, 0, 0);
  const totalMonthDays = lastOfTargetMonth.getDate();
  const totalCells = Math.ceil((startWeekday + totalMonthDays) / 7) * 7;

  const days: MonthCalendarDay[] = [];
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(targetYear, targetMonth, 1 - startWeekday + i, 12, 0, 0);
    const dayOfWeek = d.getDay();
    days.push({
      dayOfWeek,
      dateKey: getLocalDateKey(d),
      dayShort: WEEKDAY_SHORT_NAMES[dayOfWeek],
      dayName: WEEKDAY_NAMES[dayOfWeek],
      dayNum: d.getDate(),
      monthShort: d.toLocaleDateString('en-US', { month: 'short' }),
      year: d.getFullYear(),
      isCurrentMonth: d.getFullYear() === targetYear && d.getMonth() === targetMonth,
    });
  }

  return {
    monthLabel,
    year: targetYear,
    monthIndex: targetMonth,
    days,
  };
}

export function formatCalendarDayFullLabel(
  dateKey: string,
  fallbackDate: Date = new Date()
): string {
  const d = addDaysToDateKey(dateKey, 0, fallbackDate);
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function computeScheduleDurationMinutes(
  startTime: string,
  endTime?: string
): number | undefined {
  const s = normalizeScheduleTime(startTime);
  const e = normalizeScheduleTime(endTime);
  if (!s || !e) return undefined;
  const [sh, sm] = s.split(':').map(Number);
  const [eh, em] = e.split(':').map(Number);
  const diff = eh * 60 + em - (sh * 60 + sm);
  if (diff > 0 && diff <= LIMITS.MAX_MINUTES) {
    return diff;
  }
  return undefined;
}

export function sanitizeScheduleDateOverrides(
  raw: unknown
): Record<string, WeeklyScheduleDateOverride> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([k]) => LIMITS.DATE_KEY_REGEX.test(k.trim()))
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-LIMITS.MAX_SCHEDULE_OVERRIDES);

  const out: Record<string, WeeklyScheduleDateOverride> = {};
  for (const [rawKey, rawVal] of entries) {
    if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
    const val = rawVal as Record<string, unknown>;
    const cleanKey = rawKey.trim();
    const cancelled = Boolean(val.cancelled);
    const startTime = normalizeScheduleTime(val.startTime);
    const rawEndTime = normalizeScheduleTime(val.endTime);
    const endTime =
      startTime && rawEndTime && computeScheduleDurationMinutes(startTime, rawEndTime) !== undefined
        ? rawEndTime
        : '';

    if (cancelled) {
      out[cleanKey] = { cancelled: true };
      continue;
    }

    if (startTime) {
      const overrideObj: WeeklyScheduleDateOverride = { startTime };
      if (endTime) {
        overrideObj.endTime = endTime;
      }
      out[cleanKey] = overrideObj;
    }
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

export function sanitizeScheduleBacklogRules(
  raw: unknown
): ScheduleBacklogJobRule[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ScheduleBacklogJobRule[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < LIMITS.MAX_SCHEDULE_BACKLOG_RULES; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<ScheduleBacklogJobRule>;
    const title = sanitizeText(rec.title ?? '', LIMITS.MAX_TASK_TITLE_LEN);
    if (!title) continue;
    const id =
      String(rec.id || `rule_${i + 1}`)
        .replace(/[^a-zA-Z0-9_\-]/g, '')
        .slice(0, 32) || `rule_${i + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const rule: ScheduleBacklogJobRule = {
      id,
      title,
    };

    if (typeof rec.workKind === 'string' && rec.workKind.trim()) {
      rule.workKind = sanitizeText(rec.workKind, 40);
    }
    if (typeof rec.customWorkKind === 'string' && rec.customWorkKind.trim()) {
      rule.customWorkKind = sanitizeText(rec.customWorkKind, 60);
    }
    if (
      rec.priority === 'exam-bound' ||
      rec.priority === 'current' ||
      rec.priority === 'normal' ||
      rec.priority === 'bonus'
    ) {
      rule.priority = rec.priority;
    }
    if (rec.isBonus) {
      rule.isBonus = true;
    }
    if (
      typeof rec.estimatedMinutes === 'number' &&
      Number.isFinite(rec.estimatedMinutes) &&
      rec.estimatedMinutes > 0
    ) {
      rule.estimatedMinutes = Math.min(
        LIMITS.MAX_MINUTES,
        Math.round(rec.estimatedMinutes * 10) / 10
      );
    }
    if (typeof rec.notes === 'string' && rec.notes.trim()) {
      rule.notes = sanitizeNote(rec.notes, LIMITS.MAX_BACKLOG_NOTES_LEN).trim();
    }
    if (
      typeof rec.dueOffsetDays === 'number' &&
      Number.isFinite(rec.dueOffsetDays) &&
      rec.dueOffsetDays >= 0
    ) {
      rule.dueOffsetDays = Math.min(365, Math.floor(rec.dueOffsetDays));
    }
    if (Array.isArray(rec.steps)) {
      const steps: ScheduleBacklogJobRuleStep[] = [];
      const seenStep = new Set<string>();
      for (let j = 0; j < rec.steps.length && steps.length < LIMITS.MAX_BACKLOG_STEPS; j++) {
        const s = rec.steps[j];
        if (!s || typeof s !== 'object') continue;
        const stitle = sanitizeText(s.title ?? '', LIMITS.MAX_TASK_TITLE_LEN);
        if (!stitle) continue;
        const sid =
          String(s.id || `rstep_${j + 1}`)
            .replace(/[^a-zA-Z0-9_\-]/g, '')
            .slice(0, 32) || `rstep_${j + 1}`;
        if (seenStep.has(sid)) continue;
        seenStep.add(sid);
        const stepObj: ScheduleBacklogJobRuleStep = { id: sid, title: stitle };
        if (s.isBonus) stepObj.isBonus = true;
        if (
          typeof s.plannedMinutes === 'number' &&
          Number.isFinite(s.plannedMinutes) &&
          s.plannedMinutes > 0
        ) {
          stepObj.plannedMinutes = Math.min(
            LIMITS.MAX_MINUTES,
            Math.round(s.plannedMinutes * 10) / 10
          );
        }
        steps.push(stepObj);
      }
      if (steps.length > 0) rule.steps = steps;
    }

    out.push(rule);
  }
  return out.length > 0 ? out : undefined;
}

export function sanitizeScheduleEvent(
  raw: Partial<WeeklyScheduleEvent>,
  fallbackId = `evt_${Date.now()}`
): WeeklyScheduleEvent | null {
  const title = sanitizeText(raw.title ?? '', LIMITS.MAX_EVENT_TITLE_LEN);
  if (!title) return null;

  const cleanId =
    String(raw.id || fallbackId)
      .replace(/[^a-zA-Z0-9_\-]/g, '')
      .slice(0, LIMITS.MAX_TASK_ID_LEN) || fallbackId;

  const recurrence: ScheduleRecurrence = raw.recurrence === 'once' ? 'once' : 'weekly';
  const startTime = normalizeScheduleTime(raw.startTime) || '18:00';
  const endTime = normalizeScheduleTime(raw.endTime);

  const rawDateKey = typeof raw.dateKey === 'string' ? raw.dateKey.trim() : '';
  const validDateKey = LIMITS.DATE_KEY_REGEX.test(rawDateKey) ? rawDateKey : undefined;

  if (recurrence === 'once' && !validDateKey) {
    return null;
  }

  const dayOfWeek =
    recurrence === 'once' && validDateKey
      ? getWeekdayIndexFromDateKey(validDateKey)
      : Number.isInteger(raw.dayOfWeek) && Number(raw.dayOfWeek) >= 0 && Number(raw.dayOfWeek) <= 6
      ? Number(raw.dayOfWeek)
      : 0;

  const priority: SchedulePriority =
    raw.priority === 'high' || raw.priority === 'low' ? raw.priority : 'medium';

  const note = sanitizeNote(raw.note ?? '', LIMITS.MAX_EVENT_NOTE_LEN);
  const overrides =
    recurrence === 'weekly' ? sanitizeScheduleDateOverrides(raw.overrides) : undefined;

  const event: WeeklyScheduleEvent = {
    id: cleanId,
    title,
    subject: normalizeSubject(raw.subject),
    recurrence,
    dayOfWeek,
    startTime,
    priority,
    updatedAtMs:
      typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
        ? raw.updatedAtMs
        : Date.now(),
  };

  if (recurrence === 'once' && validDateKey) {
    event.dateKey = validDateKey;
  }
  if (endTime) {
    event.endTime = endTime;
  }
  if (note) {
    event.note = note;
  }
  const backlogRules =
    recurrence === 'weekly' ? sanitizeScheduleBacklogRules(raw.backlogRules) : undefined;
  if (overrides) {
    event.overrides = overrides;
  }
  if (backlogRules) {
    event.backlogRules = backlogRules;
  }

  return event;
}

export function sanitizeScheduleEvents(list: Partial<WeeklyScheduleEvent>[]): WeeklyScheduleEvent[] {
  const clean: WeeklyScheduleEvent[] = [];
  for (let i = 0; i < list.length && clean.length < LIMITS.MAX_SCHEDULE_EVENTS; i++) {
    const item = sanitizeScheduleEvent(list[i], `evt_${i}`);
    if (item) clean.push(item);
  }
  return clean;
}

export function resolveScheduleEventForDate(
  evt: WeeklyScheduleEvent,
  dateKey: string
): ResolvedScheduleOccurrence {
  if (evt.recurrence !== 'weekly') {
    return {
      ...evt,
      occurrenceDateKey: evt.dateKey ?? dateKey,
    };
  }
  const override = evt.overrides?.[dateKey];
  if (!override) {
    return {
      ...evt,
      occurrenceDateKey: dateKey,
      baseStartTime: evt.startTime,
      baseEndTime: evt.endTime,
    };
  }
  if (override.cancelled) {
    return {
      ...evt,
      occurrenceDateKey: dateKey,
      isCancelledForDate: true,
      baseStartTime: evt.startTime,
      baseEndTime: evt.endTime,
    };
  }
  const hasStartOverride = Boolean(normalizeScheduleTime(override.startTime));
  const resolvedStartTime = hasStartOverride ? override.startTime! : evt.startTime;
  const resolvedEndTime = hasStartOverride ? override.endTime || undefined : evt.endTime;
  const timeChanged =
    hasStartOverride &&
    (resolvedStartTime !== evt.startTime || (resolvedEndTime || '') !== (evt.endTime || ''));

  return {
    ...evt,
    startTime: resolvedStartTime,
    endTime: resolvedEndTime,
    occurrenceDateKey: dateKey,
    isTimeOverriddenForDate: timeChanged,
    baseStartTime: evt.startTime,
    baseEndTime: evt.endTime,
  };
}

export function setScheduleDateOverride(
  evt: WeeklyScheduleEvent,
  dateKey: string,
  override: WeeklyScheduleDateOverride | null
): WeeklyScheduleEvent {
  if (evt.recurrence !== 'weekly' || !LIMITS.DATE_KEY_REGEX.test(dateKey)) {
    return evt;
  }
  const currentOverrides = { ...(evt.overrides ?? {}) };
  if (!override) {
    delete currentOverrides[dateKey];
  } else if (override.cancelled) {
    currentOverrides[dateKey] = { cancelled: true };
  } else {
    const nextStart = normalizeScheduleTime(override.startTime);
    const nextEnd = normalizeScheduleTime(override.endTime);
    const sameAsBase =
      nextStart === evt.startTime && (nextEnd || '') === (evt.endTime || '');
    if (!nextStart || sameAsBase) {
      delete currentOverrides[dateKey];
    } else {
      const nextEntry: WeeklyScheduleDateOverride = { startTime: nextStart };
      if (nextEnd && computeScheduleDurationMinutes(nextStart, nextEnd) !== undefined) {
        nextEntry.endTime = nextEnd;
      }
      currentOverrides[dateKey] = nextEntry;
    }
  }

  const sanitizedOverrides = sanitizeScheduleDateOverrides(currentOverrides);
  const nextEvent: WeeklyScheduleEvent = {
    ...evt,
    updatedAtMs: Date.now(),
  };
  if (sanitizedOverrides) {
    nextEvent.overrides = sanitizedOverrides;
  } else {
    delete nextEvent.overrides;
  }
  return nextEvent;
}

const PRIORITY_RANK: Record<SchedulePriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function getEventsForDate(
  events: WeeklyScheduleEvent[],
  dateKey: string,
  options: { includeCancelled?: boolean } = {}
): ResolvedScheduleOccurrence[] {
  const { includeCancelled = false } = options;
  const weekday = getWeekdayIndexFromDateKey(dateKey);
  return events
    .filter((evt) =>
      evt.recurrence === 'once' ? evt.dateKey === dateKey : evt.dayOfWeek === weekday
    )
    .map((evt) => resolveScheduleEventForDate(evt, dateKey))
    .filter((resolved) => includeCancelled || !resolved.isCancelledForDate)
    .sort((a, b) => {
      if (a.startTime !== b.startTime) {
        return a.startTime.localeCompare(b.startTime);
      }
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    });
}

export interface NextStudyFocusState {
  dateKey: string;
  activeTaskId: string | null;
  activeSubtaskId?: string | null;
  dismissedTaskIds: string[];
}

export function createEmptyNextStudyFocus(dateKey: string): NextStudyFocusState {
  return {
    dateKey,
    activeTaskId: null,
    activeSubtaskId: null,
    dismissedTaskIds: [],
  };
}

/**
 * Picks the first incomplete, non-cancelled subtask inside a task,
 * preferring required (non-bonus) subtasks over bonus subtasks.
 */
export function pickFirstOpenSubtaskId(task: StudyTask | null | undefined): string | null {
  const subs = (task?.subtasks ?? []).filter((s) => !s.cancelled && !s.completed);
  if (subs.length === 0) return null;
  const required = subs.find((s) => !s.isBonus);
  return (required ?? subs[0]).id;
}

/**
 * Picks the next incomplete, non-cancelled subtask after `afterSubtaskId`,
 * preferring required subtasks after the current index, then wrapping to earlier
 * required subtasks, then bonus subtasks.
 */
export function pickNextOpenSubtaskAfter(
  task: StudyTask | null | undefined,
  afterSubtaskId: string
): string | null {
  const activeSubs = (task?.subtasks ?? []).filter((s) => !s.cancelled);
  if (activeSubs.length === 0) return null;
  const currentIdx = activeSubs.findIndex((s) => s.id === afterSubtaskId);
  const openSubs = activeSubs
    .map((sub, idx) => ({ sub, idx }))
    .filter(({ sub }) => !sub.completed);
  if (openSubs.length === 0) return null;

  const openRequired = openSubs.filter(({ sub }) => !sub.isBonus);
  if (openRequired.length > 0) {
    const afterReq = currentIdx >= 0 ? openRequired.find(({ idx }) => idx > currentIdx) : undefined;
    return (afterReq ?? openRequired[0]).sub.id;
  }

  const afterBonus = currentIdx >= 0 ? openSubs.find(({ idx }) => idx > currentIdx) : undefined;
  return (afterBonus ?? openSubs[0]).sub.id;
}

export function sanitizeNextStudyFocus(
  raw: Partial<NextStudyFocusState> | null | undefined,
  tasks: StudyTask[],
  dateKey: string
): NextStudyFocusState {
  if (!raw || raw.dateKey !== dateKey) {
    return createEmptyNextStudyFocus(dateKey);
  }
  const taskMap = new Map<string, StudyTask>(tasks.map((t) => [t.id, t]));
  const dismissedSet = new Set<string>();
  if (Array.isArray(raw.dismissedTaskIds)) {
    for (const id of raw.dismissedTaskIds) {
      if (typeof id === 'string' && taskMap.has(id) && dismissedSet.size < LIMITS.MAX_STUDY_TASKS) {
        dismissedSet.add(id);
      }
    }
  }
  const activeCandidate =
    typeof raw.activeTaskId === 'string' && raw.activeTaskId.length > 0 ? raw.activeTaskId : null;
  const activeTask = activeCandidate ? taskMap.get(activeCandidate) : undefined;
  const activeTaskId =
    activeTask && !activeTask.completed && !dismissedSet.has(activeTask.id)
      ? activeTask.id
      : null;

  let activeSubtaskId: string | null = null;
  if (activeTaskId && activeTask && typeof raw.activeSubtaskId === 'string' && raw.activeSubtaskId.length > 0) {
    const matchSub = (activeTask.subtasks ?? []).find(
      (s) => s.id === raw.activeSubtaskId && !s.cancelled && !s.completed
    );
    activeSubtaskId = matchSub ? matchSub.id : null;
  }

  return {
    dateKey,
    activeTaskId,
    activeSubtaskId,
    dismissedTaskIds: Array.from(dismissedSet),
  };
}

export function setNextStudyTask(
  current: NextStudyFocusState,
  taskId: string,
  tasks: StudyTask[],
  dateKey: string,
  subtaskId?: string | null
): NextStudyFocusState {
  const clean = sanitizeNextStudyFocus(current, tasks, dateKey);
  const target = tasks.find((t) => t.id === taskId);
  if (!target || target.completed) {
    return clean;
  }

  let resolvedSubtaskId: string | null = null;
  if (typeof subtaskId === 'string' && subtaskId.length > 0) {
    const validSub = (target.subtasks ?? []).find(
      (s) => s.id === subtaskId && !s.cancelled && !s.completed
    );
    resolvedSubtaskId = validSub ? validSub.id : pickFirstOpenSubtaskId(target);
  } else if (subtaskId === undefined) {
    resolvedSubtaskId = pickFirstOpenSubtaskId(target);
  }

  return {
    dateKey,
    activeTaskId: target.id,
    activeSubtaskId: resolvedSubtaskId,
    dismissedTaskIds: clean.dismissedTaskIds.filter((id) => id !== target.id),
  };
}

export function setNextStudySubtask(
  current: NextStudyFocusState,
  taskId: string,
  subtaskId: string | null,
  tasks: StudyTask[],
  dateKey: string
): NextStudyFocusState {
  const clean = sanitizeNextStudyFocus(current, tasks, dateKey);
  const target = tasks.find((t) => t.id === taskId);
  if (!target || target.completed) {
    return clean;
  }
  if (!subtaskId) {
    return {
      dateKey,
      activeTaskId: target.id,
      activeSubtaskId: null,
      dismissedTaskIds: clean.dismissedTaskIds.filter((id) => id !== target.id),
    };
  }
  const targetSub = (target.subtasks ?? []).find((s) => s.id === subtaskId);
  if (!targetSub || targetSub.cancelled || targetSub.completed) {
    // Do not mark a completed or cancelled subtask as Next; keep parent Next if incomplete.
    return clean;
  }
  return {
    dateKey,
    activeTaskId: target.id,
    activeSubtaskId: targetSub.id,
    dismissedTaskIds: clean.dismissedTaskIds.filter((id) => id !== target.id),
  };
}

export function dismissNextStudyTask(
  current: NextStudyFocusState,
  taskId: string,
  tasks: StudyTask[],
  dateKey: string
): NextStudyFocusState {
  const clean = sanitizeNextStudyFocus(current, tasks, dateKey);
  const exists = tasks.some((t) => t.id === taskId);
  const dismissedTaskIds = exists
    ? Array.from(new Set([...clean.dismissedTaskIds, taskId])).slice(0, LIMITS.MAX_STUDY_TASKS)
    : clean.dismissedTaskIds;

  return {
    dateKey,
    activeTaskId: clean.activeTaskId === taskId ? null : clean.activeTaskId,
    activeSubtaskId: clean.activeTaskId === taskId ? null : clean.activeSubtaskId ?? null,
    dismissedTaskIds,
  };
}

export function noteStudyTaskActivity(
  current: NextStudyFocusState,
  taskId: string,
  tasks: StudyTask[],
  dateKey: string
): NextStudyFocusState {
  const clean = sanitizeNextStudyFocus(current, tasks, dateKey);
  const task = tasks.find((t) => t.id === taskId);
  if (!task || task.completed) {
    return clean;
  }
  if (clean.dismissedTaskIds.includes(task.id)) {
    return clean;
  }
  const hasStartedSubtask = (task.subtasks ?? []).some((s) => !s.cancelled && s.completed);
  const hasActualTime =
    (typeof task.actualMinutes === 'number' && task.actualMinutes > 0) ||
    (task.subtasks ?? []).some(
      (s) => !s.cancelled && typeof s.actualMinutes === 'number' && s.actualMinutes > 0
    );

  if (!hasStartedSubtask && !hasActualTime) {
    return clean;
  }
  return {
    ...clean,
    activeTaskId: task.id,
    activeSubtaskId:
      clean.activeTaskId === task.id && clean.activeSubtaskId
        ? clean.activeSubtaskId
        : pickFirstOpenSubtaskId(task),
  };
}

export function advanceNextAfterSubtaskCompleted(
  current: NextStudyFocusState,
  taskId: string,
  completedSubtaskId: string,
  tasksAfterCompletion: StudyTask[],
  dateKey: string
): NextStudyFocusState {
  const task = tasksAfterCompletion.find((t) => t.id === taskId);
  if (!task) {
    return sanitizeNextStudyFocus(current, tasksAfterCompletion, dateKey);
  }
  if (task.completed) {
    return advanceNextAfterTaskCompleted(current, taskId, tasksAfterCompletion, dateKey);
  }

  const clean = sanitizeNextStudyFocus(current, tasksAfterCompletion, dateKey);
  if (clean.dismissedTaskIds.includes(taskId)) {
    return clean;
  }
  // If the user explicitly pinned another task as Next, preserve that pin.
  if (clean.activeTaskId && clean.activeTaskId !== taskId) {
    return clean;
  }

  const nextSubId = pickNextOpenSubtaskAfter(task, completedSubtaskId);
  return {
    ...clean,
    activeTaskId: taskId,
    activeSubtaskId: nextSubId,
  };
}

export function advanceNextAfterTaskCompleted(
  current: NextStudyFocusState,
  completedTaskId: string,
  tasksAfterCompletion: StudyTask[],
  dateKey: string
): NextStudyFocusState {
  const clean = sanitizeNextStudyFocus(current, tasksAfterCompletion, dateKey);
  const completedIdx = tasksAfterCompletion.findIndex((t) => t.id === completedTaskId);
  if (completedIdx === -1) {
    return clean;
  }
  const completedTask = tasksAfterCompletion[completedIdx];
  if (!completedTask.completed) {
    return clean;
  }

  // If the user explicitly focused another still-incomplete task, preserve that pin.
  if (clean.activeTaskId && clean.activeTaskId !== completedTaskId) {
    return clean;
  }

  // Only advance automatically within the SAME subject so unrelated subjects never show "Next".
  const subject = normalizeSubject(completedTask.subject);
  const sameSubjectIncomplete = tasksAfterCompletion
    .map((t, idx) => ({ task: t, idx }))
    .filter(
      ({ task }) =>
        normalizeSubject(task.subject) === subject &&
        !task.completed &&
        !task.isBonus &&
        !clean.dismissedTaskIds.includes(task.id)
    );

  const afterCurrent = sameSubjectIncomplete.find(({ idx }) => idx > completedIdx);
  const candidate = afterCurrent ?? sameSubjectIncomplete[0];

  return {
    ...clean,
    activeTaskId: candidate ? candidate.task.id : null,
    activeSubtaskId: candidate ? pickFirstOpenSubtaskId(candidate.task) : null,
  };
}

export type ScheduleCalendarLayer = 'all' | 'lessons' | 'events';
export type SchedulePriorityFilter = 'all' | SchedulePriority;

export const IMPORTANT_EVENT_TAG_PRESETS = [
  'Exam',
  'Friends',
  'Appointment',
  'Revision',
  'Personal',
] as const;

export interface ScheduleSubjectAllocation {
  subject: string;
  minutes: number;
  count: number;
  percentage: number;
}

export interface SchedulePeriodSummary {
  totalItems: number;
  lessonsCount: number;
  eventsCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  totalTimedMinutes: number;
  subjectBreakdown: ScheduleSubjectAllocation[];
}

export interface UpNextScheduleItem {
  event: WeeklyScheduleEvent;
  dateKey: string;
  isToday: boolean;
  dayShort: string;
}

export function getScheduleEventCategory(
  event: Pick<WeeklyScheduleEvent, 'recurrence'>
): 'lesson' | 'event' {
  return event.recurrence === 'weekly' ? 'lesson' : 'event';
}

export function filterScheduleEvents(
  events: WeeklyScheduleEvent[],
  options: {
    layer?: ScheduleCalendarLayer;
    priority?: SchedulePriorityFilter;
    focusMode?: boolean;
  } = {}
): WeeklyScheduleEvent[] {
  const { layer = 'all', priority = 'all', focusMode = false } = options;
  return events.filter((evt) => {
    if (layer === 'lessons' && evt.recurrence !== 'weekly') return false;
    if (layer === 'events' && evt.recurrence !== 'once') return false;
    if (priority !== 'all' && evt.priority !== priority) return false;
    if (focusMode && priority === 'all' && evt.priority === 'low') return false;
    return true;
  });
}

export function summarizeScheduleOccurrences(
  events: WeeklyScheduleEvent[],
  dateKeys: string[],
  options: {
    layer?: ScheduleCalendarLayer;
    priority?: SchedulePriorityFilter;
    focusMode?: boolean;
  } = {}
): SchedulePeriodSummary {
  const filtered = filterScheduleEvents(events, options);
  let totalItems = 0;
  let lessonsCount = 0;
  let eventsCount = 0;
  let highCount = 0;
  let mediumCount = 0;
  let lowCount = 0;
  let totalTimedMinutes = 0;

  const subjectMap = new Map<string, { minutes: number; count: number }>();

  for (const dk of dateKeys) {
    const dayEvts = getEventsForDate(filtered, dk);
    for (const evt of dayEvts) {
      totalItems += 1;
      if (evt.recurrence === 'weekly') {
        lessonsCount += 1;
      } else {
        eventsCount += 1;
      }
      if (evt.priority === 'high') highCount += 1;
      else if (evt.priority === 'medium') mediumCount += 1;
      else lowCount += 1;

      const mins = computeScheduleDurationMinutes(evt.startTime, evt.endTime) ?? 0;
      totalTimedMinutes += mins;

      const subj = normalizeSubject(evt.subject);
      const prev = subjectMap.get(subj) ?? { minutes: 0, count: 0 };
      subjectMap.set(subj, {
        minutes: prev.minutes + mins,
        count: prev.count + 1,
      });
    }
  }

  const subjectBreakdown: ScheduleSubjectAllocation[] = Array.from(subjectMap.entries())
    .map(([subject, stat]) => ({
      subject,
      minutes: stat.minutes,
      count: stat.count,
      percentage:
        totalTimedMinutes > 0
          ? Math.round((stat.minutes / totalTimedMinutes) * 100)
          : totalItems > 0
          ? Math.round((stat.count / totalItems) * 100)
          : 0,
    }))
    .sort((a, b) => {
      if (b.minutes !== a.minutes) return b.minutes - a.minutes;
      if (b.count !== a.count) return b.count - a.count;
      return a.subject.localeCompare(b.subject);
    });

  return {
    totalItems,
    lessonsCount,
    eventsCount,
    highCount,
    mediumCount,
    lowCount,
    totalTimedMinutes,
    subjectBreakdown,
  };
}

export function findUpNextScheduleEvent(
  events: WeeklyScheduleEvent[],
  todayDateKey: string,
  nowHHMM: string,
  upcomingDateKeys: string[],
  options: {
    layer?: ScheduleCalendarLayer;
    priority?: SchedulePriorityFilter;
    focusMode?: boolean;
  } = {}
): UpNextScheduleItem | null {
  const filtered = filterScheduleEvents(events, options);
  const cleanNow = normalizeScheduleTime(nowHHMM) || '00:00';

  const todayEvts = getEventsForDate(filtered, todayDateKey);
  const nextToday = todayEvts.find((evt) => evt.startTime >= cleanNow);
  if (nextToday) {
    return {
      event: nextToday,
      dateKey: todayDateKey,
      isToday: true,
      dayShort: WEEKDAY_SHORT_NAMES[getWeekdayIndexFromDateKey(todayDateKey)],
    };
  }

  const futureKeys = Array.from(new Set(upcomingDateKeys))
    .filter((dk) => dk > todayDateKey)
    .sort((a, b) => a.localeCompare(b));

  for (const dk of futureKeys) {
    const dayEvts = getEventsForDate(filtered, dk);
    if (dayEvts.length > 0) {
      return {
        event: dayEvts[0],
        dateKey: dk,
        isToday: false,
        dayShort: WEEKDAY_SHORT_NAMES[getWeekdayIndexFromDateKey(dk)],
      };
    }
  }

  return null;
}

export function findUpcomingImportantEvents(
  events: WeeklyScheduleEvent[],
  fromDateKey: string,
  limit = 6
): WeeklyScheduleEvent[] {
  return events
    .filter((evt) => evt.recurrence === 'once' && (evt.dateKey ?? '') >= fromDateKey)
    .sort((a, b) => {
      const da = a.dateKey ?? '';
      const db = b.dateKey ?? '';
      if (da !== db) return da.localeCompare(db);
      if (a.startTime !== b.startTime) return a.startTime.localeCompare(b.startTime);
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    })
    .slice(0, Math.max(0, limit));
}
