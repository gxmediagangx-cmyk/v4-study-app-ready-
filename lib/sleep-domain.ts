import {
  formatTime12h,
  LIMITS,
  WEEKDAY_SHORT_NAMES,
  type DailyRecord,
  type DailyState,
  type SleepEntry,
} from './tracker-shared.ts';

export type { SleepEntry };

export const DEFAULT_SLEEP_GOAL_MINUTES = 420; // 7h 00m
export const MIN_SLEEP_GOAL_MINUTES = 240; // 4h 00m
export const MAX_SLEEP_GOAL_MINUTES = 720; // 12h 00m
export const SLEEP_TARGET_WAKE_START_MIN = 5 * 60; // 05:00 AM (300)
export const SLEEP_TARGET_WAKE_END_MIN = 7 * 60; // 07:00 AM inclusive (420)
export const SLEEP_VERY_SHORT_MINUTES = 120; // 2h 00m
export const SLEEP_VERY_LONG_MINUTES = 900; // 15h 00m
export const MAX_SLEEP_NOTE_LEN = 200;

export type SleepWarning = 'same-time' | 'very-short' | 'very-long' | null;
export type WakeTargetStatus = 'unset' | 'hit' | 'early' | 'late';

export interface WakeTargetEvaluation {
  status: WakeTargetStatus;
  hit: boolean;
  deltaMinutes: number;
  label: string;
}

export interface SleepMetrics {
  bedtime: string;
  wakeTime: string;
  bedtimeMinutes: number | null;
  wakeMinutes: number | null;
  /** Exact duration in minutes (0..1439) when both times are valid and distinct, else null. */
  durationMinutes: number | null;
  /** Whether bedtime occurred on the previous calendar day or early morning of the same dateKey. */
  bedtimeDayOffset: 'prev' | 'same' | null;
  /** Exact resolved date+time span label, e.g. "Sun, Dec 27 · 11:30 PM → Mon, Dec 28 · 6:30 AM". */
  resolvedWindowLabel: string;
  /** Formatted duration string, e.g. "7h 00m", or "" when unavailable. */
  durationLabel: string;
  /** Target evaluation for the 05:00–07:00 AM wake-up bonus (5% of daily score). */
  wakeTarget: WakeTargetEvaluation;
  /** Sanity check warning when times are equal, < 2h, or >= 15h. */
  warning: SleepWarning;
  warningMessage: string;
}

export interface SleepDayPoint {
  id: string;
  dateKey: string;
  dayLabel: string;
  bedtime: string;
  wakeTime: string;
  note: string;
  durationMinutes: number | null;
  bedtimeDayOffset: 'prev' | 'same' | null;
  wakeMinutes: number | null;
  /** Bedtime normalized relative to 12:00 noon (00:00 -> 1440, 23:30 -> 1410, 01:30 -> 1530) for charting. */
  bedtimeChartMin: number | null;
  /** Wake time on the same chart axis relative to bedtime day (always >= bedtimeChartMin when both exist). */
  wakeChartMin: number | null;
  wakeTargetHit: boolean;
  wakeTargetStatus: WakeTargetStatus;
  warning: SleepWarning;
  isLiveToday: boolean;
}

export interface SleepAnalyticsSummary {
  totalDaysConsidered: number;
  daysWithDuration: number;
  daysWithWakeTime: number;
  avgDurationMinutes: number | null;
  avgDeltaFromGoalMinutes: number | null;
  goalMetCount: number;
  goalMetRatePct: number;
  avgBedtimeHHMM: string;
  avgWakeHHMM: string;
  earliestWakeHHMM: string;
  latestWakeHHMM: string;
  wakeTargetHitCount: number;
  wakeTargetRatePct: number;
  currentWakeStreak: number;
  longestWakeStreak: number;
}

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function createEmptySleepEntry(): SleepEntry {
  return { bedtime: '', wakeTime: '', note: '' };
}

export function sanitizeSleepTime(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return LIMITS.TIME_24H_REGEX.test(trimmed) ? trimmed : '';
}

export function sanitizeSleepNote(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, MAX_SLEEP_NOTE_LEN);
}

export function sanitizeSleepGoalMinutes(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_SLEEP_GOAL_MINUTES;
  }
  const rounded = Math.round(raw);
  return Math.max(MIN_SLEEP_GOAL_MINUTES, Math.min(MAX_SLEEP_GOAL_MINUTES, rounded));
}

export function hasSleepData(sleep: SleepEntry | null | undefined): boolean {
  if (!sleep) return false;
  return Boolean(sleep.bedtime?.trim() || sleep.wakeTime?.trim() || sleep.note?.trim());
}

export function sanitizeSleepEntry(raw: unknown): SleepEntry | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const bedtime = sanitizeSleepTime(obj.bedtime);
  const wakeTime = sanitizeSleepTime(obj.wakeTime);
  const note = sanitizeSleepNote(obj.note);
  const rawUpdated = obj.updatedAtMs;
  const updatedAtMs =
    typeof rawUpdated === 'number' && Number.isFinite(rawUpdated) && rawUpdated > 0
      ? Math.min(LIMITS.MAX_TIMER_EPOCH_MS, Math.floor(rawUpdated))
      : undefined;

  if (!bedtime && !wakeTime && !note) return undefined;
  return {
    bedtime,
    wakeTime,
    note,
    ...(updatedAtMs !== undefined ? { updatedAtMs } : {}),
  };
}

export function parseSleepTimeMinutes(hhmm: string | null | undefined): number | null {
  if (typeof hhmm !== 'string') return null;
  const clean = hhmm.trim();
  if (!LIMITS.TIME_24H_REGEX.test(clean)) return null;
  const [hStr, mStr] = clean.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isInteger(h) || !Number.isInteger(m)) return null;
  return h * 60 + m;
}

export function minutesToHHMM(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatSleepDuration(minutes: number | null | undefined): string {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 0) {
    return '';
  }
  const rounded = Math.round(minutes);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatSignedMinutesCompact(deltaMinutes: number): string {
  const rounded = Math.round(deltaMinutes);
  const abs = Math.abs(rounded);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  const body = h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
  return rounded >= 0 ? `+${body}` : `-${body}`;
}

export function getCurrentLocalTimeHHMM(now: Date = new Date()): string {
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function formatShortDateFromKey(dateKey: string, deltaDays: number): string {
  if (!LIMITS.DATE_KEY_REGEX.test(dateKey)) {
    return deltaDays < 0 ? 'Prev night' : 'Today';
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  // Construct at local noon to stay immune to DST transitions.
  const date = new Date(y, m - 1, d + deltaDays, 12, 0, 0);
  const wk = WEEKDAY_SHORT_NAMES[date.getDay()];
  const mon = MONTH_SHORT_NAMES[date.getMonth()];
  return `${wk}, ${mon} ${date.getDate()}`;
}

export function isWakeUpInTargetWindow(wakeTime: string | null | undefined): boolean {
  const mins = parseSleepTimeMinutes(wakeTime);
  if (mins === null) return false;
  return mins >= SLEEP_TARGET_WAKE_START_MIN && mins <= SLEEP_TARGET_WAKE_END_MIN;
}

export function computeWakeTargetStatus(wakeTime: string | null | undefined): WakeTargetEvaluation {
  const mins = parseSleepTimeMinutes(wakeTime);
  if (mins === null) {
    return {
      status: 'unset',
      hit: false,
      deltaMinutes: 0,
      label: 'Target: 5:00–7:00 AM (+5% score)',
    };
  }
  if (mins >= SLEEP_TARGET_WAKE_START_MIN && mins <= SLEEP_TARGET_WAKE_END_MIN) {
    return {
      status: 'hit',
      hit: true,
      deltaMinutes: 0,
      label: 'On target (5:00–7:00 AM · +5% earned)',
    };
  }
  if (mins < SLEEP_TARGET_WAKE_START_MIN) {
    const diff = SLEEP_TARGET_WAKE_START_MIN - mins;
    return {
      status: 'early',
      hit: false,
      deltaMinutes: -diff,
      label: `${formatSleepDuration(diff)} before 5:00 AM window`,
    };
  }
  const diff = mins - SLEEP_TARGET_WAKE_END_MIN;
  return {
    status: 'late',
    hit: false,
    deltaMinutes: diff,
    label: `${formatSleepDuration(diff)} after 7:00 AM limit`,
  };
}

export function computeSleepMetrics(
  sleep: SleepEntry | null | undefined,
  dateKey: string
): SleepMetrics {
  const bedtime = sanitizeSleepTime(sleep?.bedtime);
  const wakeTime = sanitizeSleepTime(sleep?.wakeTime);
  const bedtimeMinutes = parseSleepTimeMinutes(bedtime);
  const wakeMinutes = parseSleepTimeMinutes(wakeTime);
  const wakeTarget = computeWakeTargetStatus(wakeTime);

  if (bedtimeMinutes === null || wakeMinutes === null) {
    return {
      bedtime,
      wakeTime,
      bedtimeMinutes,
      wakeMinutes,
      durationMinutes: null,
      bedtimeDayOffset: null,
      resolvedWindowLabel: '',
      durationLabel: '',
      wakeTarget,
      warning: null,
      warningMessage: '',
    };
  }

  if (bedtimeMinutes === wakeMinutes) {
    return {
      bedtime,
      wakeTime,
      bedtimeMinutes,
      wakeMinutes,
      durationMinutes: null,
      bedtimeDayOffset: null,
      resolvedWindowLabel: '',
      durationLabel: '',
      wakeTarget,
      warning: 'same-time',
      warningMessage: 'Bedtime and wake-up are identical — adjust one time to calculate duration.',
    };
  }

  // Exact modulo-1440 math handles both overnight (23:30 -> 06:30) and after-midnight (01:15 -> 06:30).
  const durationMinutes = (wakeMinutes - bedtimeMinutes + 1440) % 1440;
  const bedtimeDayOffset: 'prev' | 'same' = bedtimeMinutes > wakeMinutes ? 'prev' : 'same';
  const startDateLabel = formatShortDateFromKey(dateKey, bedtimeDayOffset === 'prev' ? -1 : 0);
  const endDateLabel = formatShortDateFromKey(dateKey, 0);
  const resolvedWindowLabel = `${startDateLabel} · ${formatTime12h(bedtime)} → ${endDateLabel} · ${formatTime12h(wakeTime)}`;

  let warning: SleepWarning = null;
  let warningMessage = '';
  if (durationMinutes < SLEEP_VERY_SHORT_MINUTES) {
    warning = 'very-short';
    warningMessage = 'Very short sleep (< 2h) — double-check AM/PM.';
  } else if (durationMinutes >= SLEEP_VERY_LONG_MINUTES) {
    warning = 'very-long';
    warningMessage = 'Very long sleep (15h+) — double-check AM/PM.';
  }

  return {
    bedtime,
    wakeTime,
    bedtimeMinutes,
    wakeMinutes,
    durationMinutes,
    bedtimeDayOffset,
    resolvedWindowLabel,
    durationLabel: formatSleepDuration(durationMinutes),
    wakeTarget,
    warning,
    warningMessage,
  };
}

/**
 * Normalizes a bedtime minute (0..1439) onto a continuous evening-to-morning axis
 * anchored at 12:00 noon (720 = 12:00 PM, 1440 = 12:00 AM, 1860 = 7:00 AM, 2160 = 12:00 PM next day).
 */
export function normalizeBedtimeToChartMin(bedMinutes: number): number {
  return bedMinutes < 720 ? bedMinutes + 1440 : bedMinutes;
}

export function buildSleepDayPoint(params: {
  id: string;
  dateKey: string;
  dayLabel: string;
  sleep: SleepEntry | null | undefined;
  isLiveToday: boolean;
}): SleepDayPoint {
  const metrics = computeSleepMetrics(params.sleep, params.dateKey);
  const bedtimeChartMin =
    metrics.bedtimeMinutes !== null ? normalizeBedtimeToChartMin(metrics.bedtimeMinutes) : null;
  const wakeChartMin =
    metrics.wakeMinutes !== null
      ? bedtimeChartMin !== null && metrics.durationMinutes !== null
        ? bedtimeChartMin + metrics.durationMinutes
        : normalizeBedtimeToChartMin(metrics.wakeMinutes)
      : null;

  return {
    id: params.id,
    dateKey: params.dateKey,
    dayLabel: params.dayLabel,
    bedtime: metrics.bedtime,
    wakeTime: metrics.wakeTime,
    note: sanitizeSleepNote(params.sleep?.note),
    durationMinutes: metrics.durationMinutes,
    bedtimeDayOffset: metrics.bedtimeDayOffset,
    wakeMinutes: metrics.wakeMinutes,
    bedtimeChartMin,
    wakeChartMin,
    wakeTargetHit: metrics.wakeTarget.hit,
    wakeTargetStatus: metrics.wakeTarget.status,
    warning: metrics.warning,
    isLiveToday: params.isLiveToday,
  };
}

export function buildSleepTimelinePoints(
  records: DailyRecord[],
  dailyState: DailyState,
  includeToday: boolean
): SleepDayPoint[] {
  const sorted = [...records].sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
    return a.archivedAtMs - b.archivedAtMs;
  });

  const points: SleepDayPoint[] = sorted.map((rec) =>
    buildSleepDayPoint({
      id: rec.id,
      dateKey: rec.dateKey,
      dayLabel: rec.dayLabel,
      sleep: rec.sleep,
      isLiveToday: false,
    })
  );

  if (includeToday) {
    points.push(
      buildSleepDayPoint({
        id: '__live_today_sleep__',
        dateKey: dailyState.dateKey,
        dayLabel: `${dailyState.dayLabel} (Today)`,
        sleep: dailyState.sleep,
        isLiveToday: true,
      })
    );
  }

  return points;
}

export function computeSleepAnalytics(
  points: SleepDayPoint[],
  goalMinutes: number = DEFAULT_SLEEP_GOAL_MINUTES
): SleepAnalyticsSummary {
  const safeGoal = sanitizeSleepGoalMinutes(goalMinutes);
  const withDuration = points.filter((p) => p.durationMinutes !== null);
  const withBedtime = points.filter((p) => p.bedtimeChartMin !== null);
  const withWake = points.filter((p) => p.wakeMinutes !== null);

  const avgDurationMinutes =
    withDuration.length > 0
      ? Math.round(
          withDuration.reduce((sum, p) => sum + (p.durationMinutes ?? 0), 0) / withDuration.length
        )
      : null;

  const avgDeltaFromGoalMinutes =
    avgDurationMinutes !== null ? avgDurationMinutes - safeGoal : null;

  const goalMetCount = withDuration.filter((p) => (p.durationMinutes ?? 0) >= safeGoal).length;
  const goalMetRatePct =
    withDuration.length > 0 ? Math.round((goalMetCount / withDuration.length) * 100) : 0;

  const avgBedtimeHHMM =
    withBedtime.length > 0
      ? minutesToHHMM(
          withBedtime.reduce((sum, p) => sum + (p.bedtimeChartMin ?? 0), 0) / withBedtime.length
        )
      : '';

  const avgWakeHHMM =
    withWake.length > 0
      ? minutesToHHMM(
          withWake.reduce((sum, p) => sum + (p.wakeMinutes ?? 0), 0) / withWake.length
        )
      : '';

  let earliestWakeHHMM = '';
  let latestWakeHHMM = '';
  if (withWake.length > 0) {
    const sortedWake = [...withWake].sort((a, b) => (a.wakeMinutes ?? 0) - (b.wakeMinutes ?? 0));
    earliestWakeHHMM = sortedWake[0].wakeTime;
    latestWakeHHMM = sortedWake[sortedWake.length - 1].wakeTime;
  }

  const wakeTargetHitCount = withWake.filter((p) => p.wakeTargetHit).length;
  const wakeTargetRatePct =
    withWake.length > 0 ? Math.round((wakeTargetHitCount / withWake.length) * 100) : 0;

  let longestWakeStreak = 0;
  let running = 0;
  for (const pt of withWake) {
    if (pt.wakeTargetHit) {
      running += 1;
      if (running > longestWakeStreak) longestWakeStreak = running;
    } else {
      running = 0;
    }
  }
  let currentWakeStreak = 0;
  for (let i = withWake.length - 1; i >= 0; i--) {
    if (withWake[i].wakeTargetHit) currentWakeStreak += 1;
    else break;
  }

  return {
    totalDaysConsidered: points.length,
    daysWithDuration: withDuration.length,
    daysWithWakeTime: withWake.length,
    avgDurationMinutes,
    avgDeltaFromGoalMinutes,
    goalMetCount,
    goalMetRatePct,
    avgBedtimeHHMM,
    avgWakeHHMM,
    earliestWakeHHMM,
    latestWakeHHMM,
    wakeTargetHitCount,
    wakeTargetRatePct,
    currentWakeStreak,
    longestWakeStreak,
  };
}
