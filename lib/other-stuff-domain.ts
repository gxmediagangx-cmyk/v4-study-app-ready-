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
