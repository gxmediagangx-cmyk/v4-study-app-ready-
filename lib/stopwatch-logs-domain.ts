import {
  addDaysToDateKey,
  formatHumanDayLabel,
  getLocalDateKey,
  LIMITS,
  normalizeSubject,
  roundMinutesValue,
  sanitizeText,
  WEEKDAY_NAMES,
  type StopwatchLogAction,
  type StopwatchLogDayGroup,
  type StopwatchLogEntry,
} from './tracker-shared.ts';

export const STOPWATCH_LOG_ACTIONS: readonly StopwatchLogAction[] = [
  'save-stop',
  'finish-task',
  'finish-subtask',
  'split',
] as const;

function clampNonNegInt(raw: unknown, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(max, Math.floor(num));
}

function sanitizeSummedLogMinutes(raw: unknown): number | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return undefined;
  const rounded = roundMinutesValue(num);
  if (rounded <= 0) return undefined;
  return Math.min(LIMITS.MAX_SUMMED_MINUTES, rounded);
}

export function sanitizeStopwatchLogAction(raw: unknown): StopwatchLogAction {
  return STOPWATCH_LOG_ACTIONS.includes(raw as StopwatchLogAction)
    ? (raw as StopwatchLogAction)
    : 'save-stop';
}

export function sanitizeStopwatchLogEntry(
  raw: Partial<StopwatchLogEntry> | null | undefined,
  fallbackId = 'swlog_default',
  fallbackDateKey?: string
): StopwatchLogEntry | null {
  if (!raw || typeof raw !== 'object') return null;

  const taskId =
    String(raw.taskId || 'task')
      .replace(/[^a-zA-Z0-9_\-]/g, '')
      .slice(0, LIMITS.MAX_TASK_ID_LEN) || 'task';
  const taskTitle = sanitizeText(raw.taskTitle ?? '', LIMITS.MAX_TASK_TITLE_LEN);
  if (!taskTitle) return null;

  const id =
    String(raw.id || fallbackId)
      .replace(/[^a-zA-Z0-9_\-]/g, '')
      .slice(0, 128) || fallbackId;

  const recordedAtMs =
    typeof raw.recordedAtMs === 'number' &&
    Number.isFinite(raw.recordedAtMs) &&
    raw.recordedAtMs >= 1
      ? Math.min(LIMITS.MAX_TIMER_EPOCH_MS, Math.floor(raw.recordedAtMs))
      : Date.now();

  const resolvedFallbackKey =
    fallbackDateKey && LIMITS.DATE_KEY_REGEX.test(fallbackDateKey)
      ? fallbackDateKey
      : getLocalDateKey(new Date(recordedAtMs));
  const dateKey =
    typeof raw.dateKey === 'string' && LIMITS.DATE_KEY_REGEX.test(raw.dateKey)
      ? raw.dateKey
      : resolvedFallbackKey;

  const subject = normalizeSubject(raw.subject);
  const subtaskTitle = sanitizeText(raw.subtaskTitle ?? '', LIMITS.MAX_TASK_TITLE_LEN);
  const splitName = sanitizeText(raw.splitName ?? '', LIMITS.MAX_TASK_TITLE_LEN);
  const focusedSec = clampNonNegInt(raw.focusedSec, LIMITS.MAX_FOCUS_ACCUMULATED_SEC);
  const elapsedSec = Math.max(
    focusedSec,
    clampNonNegInt(raw.elapsedSec, LIMITS.MAX_FOCUS_ACCUMULATED_SEC)
  );
  const splitSec = clampNonNegInt(raw.splitSec, LIMITS.MAX_FOCUS_ACCUMULATED_SEC);
  const loggedMinutes = sanitizeSummedLogMinutes(raw.loggedMinutes);

  const splits: number[] = [];
  const splitLabels: string[] = [];
  const rawLabels = Array.isArray(raw.splitLabels) ? raw.splitLabels : [];
  if (Array.isArray(raw.splits)) {
    for (let i = 0; i < raw.splits.length && splits.length < LIMITS.MAX_FOCUS_SPLITS; i++) {
      const s = raw.splits[i];
      const sec = clampNonNegInt(s, LIMITS.MAX_FOCUS_ACCUMULATED_SEC);
      if (sec >= 0 && Number.isFinite(Number(s))) {
        splits.push(sec);
        const rawLabel = rawLabels[i];
        splitLabels.push(
          typeof rawLabel === 'string'
            ? sanitizeText(rawLabel, LIMITS.MAX_TASK_TITLE_LEN)
            : ''
        );
      }
    }
  }

  const clean: StopwatchLogEntry = {
    id,
    dateKey,
    recordedAtMs,
    action: sanitizeStopwatchLogAction(raw.action),
    taskId,
    taskTitle,
    subject,
    focusedSec,
    elapsedSec,
  };

  if (subtaskTitle) {
    clean.subtaskTitle = subtaskTitle;
  }
  if (splitName) {
    clean.splitName = splitName;
  }
  if (splitSec > 0) {
    clean.splitSec = splitSec;
  }
  if (loggedMinutes !== undefined) {
    clean.loggedMinutes = loggedMinutes;
  }
  if (splits.length > 0) {
    clean.splits = splits;
    if (splitLabels.some(Boolean)) {
      clean.splitLabels = splitLabels;
    }
  }

  return clean;
}

export function hasStopwatchLogFocusData(entry: StopwatchLogEntry): boolean {
  return (
    entry.focusedSec > 0 ||
    (entry.splitSec !== undefined && entry.splitSec > 0) ||
    (entry.loggedMinutes !== undefined && entry.loggedMinutes > 0) ||
    (Array.isArray(entry.splits) && entry.splits.length > 0)
  );
}

export function stripStopwatchLogFocus(entry: StopwatchLogEntry): StopwatchLogEntry {
  const clean: StopwatchLogEntry = {
    id: entry.id,
    dateKey: entry.dateKey,
    recordedAtMs: entry.recordedAtMs,
    action: entry.action,
    taskId: entry.taskId,
    taskTitle: entry.taskTitle,
    subject: entry.subject,
    focusedSec: 0,
    elapsedSec: clampNonNegInt(entry.elapsedSec, LIMITS.MAX_FOCUS_ACCUMULATED_SEC),
  };
  if (entry.subtaskTitle) {
    clean.subtaskTitle = entry.subtaskTitle;
  }
  return clean;
}

export function sanitizeStopwatchLogsList(
  entries: Partial<StopwatchLogEntry>[] | undefined,
  fallbackDateKey?: string
): StopwatchLogEntry[] {
  if (!Array.isArray(entries)) return [];
  const out: StopwatchLogEntry[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < entries.length && out.length < LIMITS.MAX_STOPWATCH_LOGS; i++) {
    const clean = sanitizeStopwatchLogEntry(entries[i], `swlog_${i}`, fallbackDateKey);
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id);
      out.push(clean);
    }
  }
  out.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
    return b.recordedAtMs - a.recordedAtMs;
  });
  return out;
}

export function groupStopwatchLogsByDay(
  entries: StopwatchLogEntry[]
): StopwatchLogDayGroup[] {
  const map = new Map<string, StopwatchLogEntry[]>();
  const sorted = [...entries].sort((a, b) => {
    if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
    return b.recordedAtMs - a.recordedAtMs;
  });

  for (const item of sorted) {
    const list = map.get(item.dateKey);
    if (list) {
      list.push(item);
    } else {
      map.set(item.dateKey, [item]);
    }
  }

  return Array.from(map.entries()).map(([dateKey, dayEntries]) => {
    const d = addDaysToDateKey(dateKey, 0);
    const weekdayName = WEEKDAY_NAMES[d.getDay()] ?? 'Day';
    const dayLabel = formatHumanDayLabel(d);
    let sessionsCount = 0;
    let splitsCount = 0;
    for (const entry of dayEntries) {
      if (entry.action === 'split' || entry.action === 'finish-subtask') {
        splitsCount++;
      } else {
        sessionsCount++;
      }
    }
    return {
      dateKey,
      dayLabel,
      weekdayName,
      entries: dayEntries,
      sessionsCount,
      splitsCount,
    };
  });
}
