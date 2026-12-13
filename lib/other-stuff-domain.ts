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
  startTime?: string;
  endTime?: string;
  fromCalendar?: boolean;
  sourceCalendarEventId?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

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

export function computeDailyMissionsStats(
  items: OtherStuffItem[],
  dateKey?: string
): { done: number; total: number; pct: number } {
  const scoped = dateKey ? items.filter((i) => i.dateKey === dateKey) : items;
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

