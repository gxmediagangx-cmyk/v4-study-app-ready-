import { sanitizeMistakeText } from './mistakes-domain.ts';
import {
  getLocalDateKey,
  LIMITS,
  normalizeScheduleTime,
  normalizeSubject,
  sanitizeText,
  type ResolvedScheduleOccurrence,
  type WeeklyScheduleEvent,
} from './tracker-shared.ts';

export type OtherStuffPriority = 'none' | 'high' | 'medium' | 'low';

export interface OtherStuffItem {
  id: string;
  title: string;
  description?: string;
  completed: boolean;
  priority: OtherStuffPriority;
  dateKey: string; // YYYY-MM-DD (manual daily errands or linked event date)
  subject?: string;
  isRoutine?: boolean; // true = daily recurring routine (resets unchecked every new day); false = one-off to-do
  startTime?: string;
  endTime?: string;
  fromCalendar?: boolean;
  sourceCalendarEventId?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export const BUILTIN_DAILY_ROUTINE_SECTIONS = [
  'Morning Routine',
  'Afternoon',
  'Night Routine',
  'Self-Care & Hair',
] as const;

const BUILTIN_ROUTINE_SECTION_SET = new Set(
  BUILTIN_DAILY_ROUTINE_SECTIONS.map((s) => s.toLowerCase())
);

export function sanitizeOtherStuffPriority(raw: unknown): OtherStuffPriority {
  if (raw === 'high' || raw === 'medium' || raw === 'low' || raw === 'none') {
    return raw;
  }
  return 'none';
}

export function sanitizeOtherStuffItem(
  raw: Partial<OtherStuffItem> | null | undefined,
  fallbackId = `oth_${Date.now()}`,
  fallbackDateKey: string = getLocalDateKey()
): OtherStuffItem | null {
  if (!raw || typeof raw !== 'object') return null;

  const title = sanitizeText(raw.title ?? '', LIMITS.MAX_TASK_TITLE_LEN);
  if (!title) return null;

  const cleanId =
    String(raw.id || fallbackId)
      .replace(/[^a-zA-Z0-9_\-]/g, '')
      .slice(0, LIMITS.MAX_TASK_ID_LEN) || fallbackId;

  const rawDateKey = typeof raw.dateKey === 'string' ? raw.dateKey.trim() : '';
  const dateKey = LIMITS.DATE_KEY_REGEX.test(rawDateKey) ? rawDateKey : fallbackDateKey;
  const description = sanitizeMistakeText(raw.description ?? '', LIMITS.MAX_OTHER_DESC_LEN);
  const subject = sanitizeText(raw.subject ?? '', LIMITS.MAX_SUBJECT_LEN);
  const startTime = normalizeScheduleTime(raw.startTime);
  const endTime = normalizeScheduleTime(raw.endTime);
  const sourceCalendarEventId = sanitizeText(
    String(raw.sourceCalendarEventId ?? '').replace(/[^a-zA-Z0-9_\-]/g, ''),
    LIMITS.MAX_TASK_ID_LEN
  );

  const now = Date.now();
  const createdAtMs =
    typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
      ? Math.max(1, Math.floor(raw.createdAtMs))
      : now;
  const updatedAtMs =
    typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
      ? Math.max(createdAtMs, Math.floor(raw.updatedAtMs))
      : createdAtMs;

  const item: OtherStuffItem = {
    id: cleanId,
    title,
    completed: Boolean(raw.completed),
    priority: sanitizeOtherStuffPriority(raw.priority),
    dateKey,
    createdAtMs,
    updatedAtMs,
  };

  if (typeof raw.isRoutine === 'boolean') item.isRoutine = raw.isRoutine;
  if (description) item.description = description;
  if (subject) item.subject = subject;
  if (startTime) item.startTime = startTime;
  if (endTime) item.endTime = endTime;
  if (raw.fromCalendar || sourceCalendarEventId) item.fromCalendar = true;
  if (sourceCalendarEventId) item.sourceCalendarEventId = sourceCalendarEventId;

  return item;
}

export function sanitizeOtherStuffList(
  rawList: Partial<OtherStuffItem>[] | undefined,
  fallbackDateKey: string = getLocalDateKey()
): OtherStuffItem[] {
  if (!Array.isArray(rawList)) return [];
  const out: OtherStuffItem[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawList.length && out.length < LIMITS.MAX_OTHER_STUFF; i++) {
    const clean = sanitizeOtherStuffItem(rawList[i], `oth_${i}`, fallbackDateKey);
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id);
      out.push(clean);
    }
  }
  const prioRank: Record<OtherStuffPriority, number> = {
    high: 0,
    medium: 1,
    low: 2,
    none: 3,
  };
  out.sort((a, b) => {
    if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
    if (prioRank[a.priority] !== prioRank[b.priority]) {
      return prioRank[a.priority] - prioRank[b.priority];
    }
    return b.createdAtMs - a.createdAtMs;
  });
  return out;
}

export function buildOtherStuffFromScheduleEvent(
  event: ResolvedScheduleOccurrence | WeeklyScheduleEvent,
  fallbackDateKey: string,
  nowMs: number = Date.now()
): OtherStuffItem {
  const occurrenceDateKey =
    ('occurrenceDateKey' in event && event.occurrenceDateKey) ||
    event.dateKey ||
    fallbackDateKey;
  const cleanDateKey = LIMITS.DATE_KEY_REGEX.test(occurrenceDateKey)
    ? occurrenceDateKey
    : fallbackDateKey;
  const rand = Math.random().toString(36).slice(2, 6);
  const item: OtherStuffItem = {
    id: `oth_cal_${Math.floor(nowMs)}_${rand}`,
    title: sanitizeText(event.title, LIMITS.MAX_TASK_TITLE_LEN) || 'Scheduled Item',
    completed: false,
    priority: sanitizeOtherStuffPriority(event.priority),
    dateKey: cleanDateKey,
    subject: normalizeSubject(event.subject),
    isRoutine: false,
    startTime: normalizeScheduleTime(event.startTime),
    endTime: normalizeScheduleTime(event.endTime),
    fromCalendar: true,
    sourceCalendarEventId: event.id,
    createdAtMs: Math.floor(nowMs),
    updatedAtMs: Math.floor(nowMs),
  };
  const desc = sanitizeMistakeText(event.note ?? '', LIMITS.MAX_OTHER_DESC_LEN);
  if (desc) {
    item.description = desc;
  }
  if (!item.startTime) delete item.startTime;
  if (!item.endTime) delete item.endTime;
  return item;
}

export function isSectionDefaultDailyRoutine(
  sectionName: string | undefined,
  routineTemplates: ReadonlyArray<{ name: string }> = []
): boolean {
  const normalized = (sectionName ?? '').trim().toLowerCase();
  if (!normalized) return false;
  if (BUILTIN_ROUTINE_SECTION_SET.has(normalized)) return true;
  if (normalized.includes('routine')) return true;
  return routineTemplates.some((tpl) => tpl.name.trim().toLowerCase() === normalized);
}

export function isOtherStuffDailyRoutine(
  item: Pick<OtherStuffItem, 'isRoutine' | 'fromCalendar' | 'subject'>,
  routineTemplates: ReadonlyArray<{ name: string }> = []
): boolean {
  if (typeof item.isRoutine === 'boolean') {
    return item.isRoutine;
  }
  if (item.fromCalendar) return false;
  return isSectionDefaultDailyRoutine(item.subject, routineTemplates);
}

export interface MissionRoutineStep {
  title: string;
  description?: string;
  priority: OtherStuffPriority;
}

export interface MissionRoutineTemplate {
  id: string;
  name: string;
  steps: MissionRoutineStep[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DailyMissionHistoryEntry {
  dateKey: string;
  done: number;
  total: number;
  pct: number;
}

export function sanitizeMissionRoutineTemplate(
  raw: Partial<MissionRoutineTemplate> | null | undefined,
  fallbackId = `mrt_${Date.now()}`
): MissionRoutineTemplate | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = sanitizeText(raw.name ?? '', LIMITS.MAX_TASK_TITLE_LEN);
  if (!name) return null;

  const cleanId =
    String(raw.id || fallbackId)
      .replace(/[^a-zA-Z0-9_\-]/g, '')
      .slice(0, LIMITS.MAX_TASK_ID_LEN) || fallbackId;

  const steps: MissionRoutineStep[] = [];
  if (Array.isArray(raw.steps)) {
    for (let i = 0; i < raw.steps.length && steps.length < 30; i++) {
      const s = raw.steps[i] as Partial<MissionRoutineStep> | null | undefined;
      if (!s || typeof s !== 'object') continue;
      const title = sanitizeText(s.title ?? '', LIMITS.MAX_TASK_TITLE_LEN);
      if (!title) continue;
      const desc = sanitizeMistakeText(s.description ?? '', LIMITS.MAX_OTHER_DESC_LEN);
      const step: MissionRoutineStep = {
        title,
        priority: sanitizeOtherStuffPriority(s.priority),
      };
      if (desc) step.description = desc;
      steps.push(step);
    }
  }
  if (steps.length === 0) return null;

  const now = Date.now();
  const createdAtMs =
    typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
      ? Math.max(1, Math.floor(raw.createdAtMs))
      : now;
  const updatedAtMs =
    typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
      ? Math.max(createdAtMs, Math.floor(raw.updatedAtMs))
      : createdAtMs;

  return { id: cleanId, name, steps, createdAtMs, updatedAtMs };
}

export function sanitizeMissionRoutineTemplates(
  rawList: Partial<MissionRoutineTemplate>[] | undefined
): MissionRoutineTemplate[] {
  if (!Array.isArray(rawList)) return [];
  const out: MissionRoutineTemplate[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawList.length && out.length < 30; i++) {
    const clean = sanitizeMissionRoutineTemplate(rawList[i], `mrt_${i}`);
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id);
      out.push(clean);
    }
  }
  return out;
}

export const MAX_OTHER_STUFF_ORDER = 500;

export function sanitizeOtherStuffOrder(rawOrder: unknown): string[] {
  if (!Array.isArray(rawOrder)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawOrder.length && out.length < MAX_OTHER_STUFF_ORDER; i++) {
    const raw = rawOrder[i];
    if (typeof raw !== 'string') continue;
    const clean = raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, LIMITS.MAX_TASK_ID_LEN);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function sortOtherStuffByOrder(
  items: ReadonlyArray<OtherStuffItem>,
  savedOrder: ReadonlyArray<string>
): OtherStuffItem[] {
  const prioRank: Record<OtherStuffPriority, number> = {
    high: 0,
    medium: 1,
    low: 2,
    none: 3,
  };
  const orderIndex = new Map<string, number>();
  savedOrder.forEach((id, idx) => {
    if (!orderIndex.has(id)) orderIndex.set(id, idx);
  });
  return [...items].sort((a, b) => {
    const ai = orderIndex.get(a.id);
    const bi = orderIndex.get(b.id);
    if (ai !== undefined && bi !== undefined) return ai - bi;
    if (ai !== undefined) return -1;
    if (bi !== undefined) return 1;
    const pr = prioRank[a.priority] - prioRank[b.priority];
    if (pr !== 0) return pr;
    return a.createdAtMs - b.createdAtMs;
  });
}

export function mergeOtherStuffOrder(
  savedOrder: ReadonlyArray<string>,
  items: ReadonlyArray<Pick<OtherStuffItem, 'id'>>
): string[] {
  const validIds = new Set(items.map((item) => item.id));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of savedOrder) {
    if (validIds.has(id) && !seen.has(id) && out.length < MAX_OTHER_STUFF_ORDER) {
      seen.add(id);
      out.push(id);
    }
  }
  for (const item of items) {
    if (!seen.has(item.id) && out.length < MAX_OTHER_STUFF_ORDER) {
      seen.add(item.id);
      out.push(item.id);
    }
  }
  return out;
}

export function swapOtherStuffOrderIds(
  currentSortedItems: ReadonlyArray<Pick<OtherStuffItem, 'id'>>,
  itemId: string,
  swapWithId: string
): string[] | null {
  const ids = currentSortedItems.map((i) => i.id);
  const aPos = ids.indexOf(itemId);
  const bPos = ids.indexOf(swapWithId);
  if (aPos < 0 || bPos < 0 || aPos === bPos) return null;
  const next = [...ids];
  [next[aPos], next[bPos]] = [next[bPos], next[aPos]];
  return sanitizeOtherStuffOrder(next);
}

export function selectNewTemplateSteps(
  existingItems: ReadonlyArray<Pick<OtherStuffItem, 'title' | 'subject' | 'dateKey'>>,
  template: MissionRoutineTemplate,
  targetDateKey: string
): MissionRoutineStep[] {
  const sectionKey = template.name.trim().slice(0, 48).toLowerCase();
  const existingKeys = new Set(
    existingItems
      .filter((i) => i.dateKey === targetDateKey)
      .map((i) => `${(i.subject ?? '').trim().toLowerCase()}::${i.title.trim().toLowerCase()}`)
  );
  const toAdd: MissionRoutineStep[] = [];
  for (const step of template.steps) {
    const titleKey = step.title.trim().toLowerCase();
    if (!titleKey) continue;
    const composite = `${sectionKey}::${titleKey}`;
    if (existingKeys.has(composite)) continue;
    existingKeys.add(composite);
    toAdd.push(step);
  }
  return toAdd;
}

export interface RoutineAndTodoOverview {
  routinesDone: number;
  routinesTotal: number;
  routinesPct: number;
  todosDone: number;
  todosTotal: number;
  todosActive: number;
  total: number;
  done: number;
  active: number;
  pct: number;
}

/**
 * Single shared progress calculation used by BOTH the Daily Routines & To-Dos card
 * and the Insights tab so counts and percentages always match (including carried-over
 * one-off to-dos from earlier days).
 */
export function computeRoutineAndTodoOverview(
  items: ReadonlyArray<OtherStuffItem>,
  routineTemplates: ReadonlyArray<{ name: string }> = []
): RoutineAndTodoOverview {
  let routinesTotal = 0;
  let routinesDone = 0;
  let todosTotal = 0;
  let todosDone = 0;

  for (const item of items) {
    if (isOtherStuffDailyRoutine(item, routineTemplates)) {
      routinesTotal += 1;
      if (item.completed) routinesDone += 1;
    } else {
      todosTotal += 1;
      if (item.completed) todosDone += 1;
    }
  }

  const total = routinesTotal + todosTotal;
  const done = routinesDone + todosDone;
  const active = total - done;
  const routinesPct = routinesTotal > 0 ? Math.round((routinesDone / routinesTotal) * 100) : 0;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  return {
    routinesDone,
    routinesTotal,
    routinesPct,
    todosDone,
    todosTotal,
    todosActive: todosTotal - todosDone,
    total,
    done,
    active,
    pct,
  };
}

export function computeDailyMissionsStats(
  items: OtherStuffItem[],
  dateKey?: string,
  routineTemplates: ReadonlyArray<{ name: string }> = []
): { done: number; total: number; pct: number } {
  const scoped = dateKey
    ? items.filter(
        (i) => i.dateKey === dateKey || !isOtherStuffDailyRoutine(i, routineTemplates)
      )
    : items;
  const total = scoped.length;
  const done = scoped.filter((i) => i.completed).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return { done, total, pct };
}

export function sanitizeDailyMissionHistory(
  rawList: Partial<DailyMissionHistoryEntry>[] | undefined
): DailyMissionHistoryEntry[] {
  if (!Array.isArray(rawList)) return [];
  const byDate = new Map<string, DailyMissionHistoryEntry>();
  for (let i = 0; i < rawList.length; i++) {
    const e = rawList[i];
    if (!e || typeof e !== 'object') continue;
    const dk = typeof e.dateKey === 'string' ? e.dateKey.trim() : '';
    if (!LIMITS.DATE_KEY_REGEX.test(dk)) continue;
    const total =
      typeof e.total === 'number' && Number.isFinite(e.total) ? Math.max(0, Math.floor(e.total)) : 0;
    const done =
      typeof e.done === 'number' && Number.isFinite(e.done)
        ? Math.min(total, Math.max(0, Math.floor(e.done)))
        : 0;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    byDate.set(dk, { dateKey: dk, done, total, pct });
  }
  return Array.from(byDate.values())
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .slice(-180);
}

export interface OtherStuffRolloverResult {
  nextItems: OtherStuffItem[];
  resetRoutineItems: OtherStuffItem[];
  clearedCompletedTodos: OtherStuffItem[];
  historyEntryToRecord: DailyMissionHistoryEntry | null;
  changed: boolean;
}

/**
 * Idempotent new-day rollover for Personal Routines & To-Do items:
 * - Snapshots prior day's missionHistory stats (when stale items exist before `nextDateKey`).
 * - Daily routines (`isOtherStuffDailyRoutine(item)` === true) whose `dateKey < nextDateKey`
 *   automatically reset to `completed: false` with `dateKey: nextDateKey` and `isRoutine: true`.
 * - Completed one-off to-dos from prior days (`completed && dateKey < nextDateKey`) are cleared
 *   so yesterday's finished errands don't pile up forever (unless `clearCompletedTodos === false`).
 * - Unfinished one-off to-dos stay intact with their original `dateKey` so nothing gets lost.
 * - Items already at `item.dateKey >= nextDateKey` are never touched, making repeated calls idempotent.
 */
export function rolloverOtherStuffForNewDay(
  items: ReadonlyArray<OtherStuffItem>,
  previousDateKey: string,
  nextDateKey: string,
  options: {
    routineTemplates?: ReadonlyArray<{ name: string }>;
    nowMs?: number;
    clearCompletedTodos?: boolean;
  } = {}
): OtherStuffRolloverResult {
  const cleanNextKey = typeof nextDateKey === 'string' ? nextDateKey.trim() : '';
  if (!LIMITS.DATE_KEY_REGEX.test(cleanNextKey)) {
    return {
      nextItems: [...items],
      resetRoutineItems: [],
      clearedCompletedTodos: [],
      historyEntryToRecord: null,
      changed: false,
    };
  }

  const nowMs =
    typeof options.nowMs === 'number' && Number.isFinite(options.nowMs)
      ? Math.max(1, Math.floor(options.nowMs))
      : Date.now();
  const clearCompletedTodos = options.clearCompletedTodos !== false;
  const routineTemplates = options.routineTemplates ?? [];

  // Snapshot stats for the day we're leaving (if it actually had items) before resetting anything.
  let historyDateKey =
    typeof previousDateKey === 'string' &&
    LIMITS.DATE_KEY_REGEX.test(previousDateKey.trim()) &&
    previousDateKey.trim() < cleanNextKey
      ? previousDateKey.trim()
      : '';

  if (!historyDateKey) {
    let newestStaleDate = '';
    for (const item of items) {
      if (LIMITS.DATE_KEY_REGEX.test(item.dateKey) && item.dateKey < cleanNextKey) {
        if (!newestStaleDate || item.dateKey > newestStaleDate) {
          newestStaleDate = item.dateKey;
        }
      }
    }
    historyDateKey = newestStaleDate;
  }

  let historyEntryToRecord: DailyMissionHistoryEntry | null = null;
  if (historyDateKey) {
    const prevDayItems = items.filter((i) => i.dateKey === historyDateKey);
    if (prevDayItems.length > 0) {
      const stats = computeDailyMissionsStats(prevDayItems, historyDateKey);
      historyEntryToRecord = {
        dateKey: historyDateKey,
        done: stats.done,
        total: stats.total,
        pct: stats.pct,
      };
    }
  }

  const nextItems: OtherStuffItem[] = [];
  const resetRoutineItems: OtherStuffItem[] = [];
  const clearedCompletedTodos: OtherStuffItem[] = [];

  for (const item of items) {
    const isRoutine = isOtherStuffDailyRoutine(item, routineTemplates);
    const isBeforeNextDay =
      LIMITS.DATE_KEY_REGEX.test(item.dateKey) && item.dateKey < cleanNextKey;

    if (isRoutine) {
      if (isBeforeNextDay) {
        const resetItem: OtherStuffItem = {
          ...item,
          completed: false,
          dateKey: cleanNextKey,
          isRoutine: true,
          updatedAtMs: Math.max(item.createdAtMs, item.updatedAtMs, nowMs),
        };
        nextItems.push(resetItem);
        resetRoutineItems.push(resetItem);
      } else {
        nextItems.push(item);
      }
      continue;
    }

    // One-off to-do item
    if (clearCompletedTodos && item.completed && isBeforeNextDay) {
      clearedCompletedTodos.push(item);
      continue;
    }

    nextItems.push(item);
  }

  const changed = resetRoutineItems.length > 0 || clearedCompletedTodos.length > 0;
  return {
    nextItems: changed ? sanitizeOtherStuffList(nextItems, cleanNextKey) : [...items],
    resetRoutineItems,
    clearedCompletedTodos,
    historyEntryToRecord,
    changed,
  };
}

export function resetDailyRoutinesForDate(
  items: ReadonlyArray<OtherStuffItem>,
  targetDateKey: string,
  options: {
    sectionName?: string;
    routineTemplates?: ReadonlyArray<{ name: string }>;
    nowMs?: number;
  } = {}
): {
  nextItems: OtherStuffItem[];
  updatedItems: OtherStuffItem[];
} {
  const cleanTargetKey = LIMITS.DATE_KEY_REGEX.test(targetDateKey)
    ? targetDateKey
    : getLocalDateKey();
  const nowMs =
    typeof options.nowMs === 'number' && Number.isFinite(options.nowMs)
      ? Math.max(1, Math.floor(options.nowMs))
      : Date.now();
  const routineTemplates = options.routineTemplates ?? [];
  const targetSection = options.sectionName?.trim();

  const updatedItems: OtherStuffItem[] = [];
  const nextItems = items.map((item) => {
    const isRoutine = isOtherStuffDailyRoutine(item, routineTemplates);
    if (!isRoutine) return item;

    const itemSection = (item.subject ?? '').trim() || 'General To-Do';
    if (targetSection && itemSection !== targetSection) return item;

    const needsReset =
      item.completed ||
      item.dateKey !== cleanTargetKey ||
      typeof item.isRoutine !== 'boolean';

    if (!needsReset) return item;

    const updated: OtherStuffItem = {
      ...item,
      completed: false,
      dateKey: cleanTargetKey,
      isRoutine: true,
      updatedAtMs: Math.max(item.createdAtMs, item.updatedAtMs, nowMs),
    };
    updatedItems.push(updated);
    return updated;
  });

  return {
    nextItems: updatedItems.length > 0 ? sanitizeOtherStuffList(nextItems, cleanTargetKey) : [...items],
    updatedItems,
  };
}

export function clearCompletedOneOffTodos(
  items: ReadonlyArray<OtherStuffItem>,
  routineTemplates: ReadonlyArray<{ name: string }> = []
): {
  nextItems: OtherStuffItem[];
  deletedItems: OtherStuffItem[];
} {
  const nextItems: OtherStuffItem[] = [];
  const deletedItems: OtherStuffItem[] = [];
  for (const item of items) {
    if (item.completed && !isOtherStuffDailyRoutine(item, routineTemplates)) {
      deletedItems.push(item);
    } else {
      nextItems.push(item);
    }
  }
  return { nextItems, deletedItems };
}


