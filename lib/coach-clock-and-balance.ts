import { getEventsForDate } from './schedule-domain.ts';
import type { RuvoCodexSnapshot } from './daily-tracker.ts';

export type DayPeriod = 'early-morning' | 'morning' | 'afternoon' | 'evening' | 'late-night';

export interface ClientClockContext {
  dateKey: string; // YYYY-MM-DD local
  weekday: string; // e.g. Monday
  time24: string; // HH:MM
  time12: string; // e.g. 8:45 PM
  timezone: string; // e.g. Africa/Cairo
  period: DayPeriod;
  hoursLeftToday: number; // rounded to 0.5h until 24:00
  targetBedtime?: string; // HH:MM (24-hour local)
  hoursUntilBedtime?: number; // rounded to 0.5h until targetBedtime (handles post-midnight)
}

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const TIME_24_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function classifyPeriod(hour: number): DayPeriod {
  if (hour < 6) return 'early-morning';
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  if (hour < 22) return 'evening';
  return 'late-night';
}

function format12Hour(hour: number, minute: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function formatTime24To12(time24: string): string {
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return time24;
  return format12Hour(h, m);
}

/**
 * Computes rounded hours from current time24 until targetBedtime (HH:MM),
 * handling after-midnight bedtimes like 00:30 or 01:00 accurately.
 */
function computeHoursUntilBedtime(hour: number, minute: number, bedtime24: string): number {
  const nowMin = hour * 60 + minute;
  const [bhStr, bmStr] = bedtime24.split(':');
  const bedMinRaw = Number(bhStr) * 60 + Number(bmStr);
  if (!Number.isFinite(bedMinRaw)) return 0;

  let diffMin = bedMinRaw - nowMin;
  // Treat early-morning bedtimes (00:00-05:59) as tonight's bedtime when it's daytime/evening.
  if (diffMin < 0 && bedMinRaw < 6 * 60 && nowMin >= 6 * 60) {
    diffMin += 24 * 60;
  }
  if (diffMin <= 0) return 0;
  return Math.round((diffMin / 60) * 2) / 2;
}

export function buildClientClockContext(
  now: Date = new Date(),
  targetBedtime?: string
): ClientClockContext {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hour = now.getHours();
  const minute = now.getMinutes();
  const timezone = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'local';
    } catch {
      return 'local';
    }
  })();

  const minutesLeft = Math.max(0, 24 * 60 - (hour * 60 + minute));
  const hoursLeftToday = Math.round((minutesLeft / 60) * 2) / 2;
  const cleanBedtime =
    typeof targetBedtime === 'string' && TIME_24_RE.test(targetBedtime.trim())
      ? targetBedtime.trim()
      : undefined;
  const hoursUntilBedtime = cleanBedtime
    ? computeHoursUntilBedtime(hour, minute, cleanBedtime)
    : undefined;

  return {
    dateKey: `${year}-${month}-${day}`,
    weekday: WEEKDAYS[now.getDay()] ?? 'Today',
    time24: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    time12: format12Hour(hour, minute),
    timezone,
    period: classifyPeriod(hour),
    hoursLeftToday,
    ...(cleanBedtime ? { targetBedtime: cleanBedtime, hoursUntilBedtime } : {}),
  };
}

export function sanitizeClientClockContext(raw: unknown): ClientClockContext | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const dateKey =
    typeof obj.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dateKey)
      ? obj.dateKey
      : '';
  const time24 =
    typeof obj.time24 === 'string' && TIME_24_RE.test(obj.time24)
      ? obj.time24
      : '';
  if (!dateKey || !time24) return null;

  const weekday =
    typeof obj.weekday === 'string' && WEEKDAYS.includes(obj.weekday as (typeof WEEKDAYS)[number])
      ? obj.weekday
      : 'Today';
  const time12 = typeof obj.time12 === 'string' ? obj.time12.slice(0, 20) : time24;
  const timezone = typeof obj.timezone === 'string' ? obj.timezone.slice(0, 64) : 'local';
  const hour = Number(time24.slice(0, 2));
  const minute = Number(time24.slice(3, 5));
  const period = classifyPeriod(Number.isFinite(hour) ? hour : 12);
  const hoursLeftToday =
    typeof obj.hoursLeftToday === 'number' && Number.isFinite(obj.hoursLeftToday)
      ? Math.min(24, Math.max(0, Math.round(obj.hoursLeftToday * 2) / 2))
      : 6;
  const targetBedtime =
    typeof obj.targetBedtime === 'string' && TIME_24_RE.test(obj.targetBedtime.trim())
      ? obj.targetBedtime.trim()
      : undefined;
  const hoursUntilBedtime = targetBedtime
    ? computeHoursUntilBedtime(
        Number.isFinite(hour) ? hour : 12,
        Number.isFinite(minute) ? minute : 0,
        targetBedtime
      )
    : undefined;

  return {
    dateKey,
    weekday,
    time24,
    time12,
    timezone,
    period,
    hoursLeftToday,
    ...(targetBedtime ? { targetBedtime, hoursUntilBedtime } : {}),
  };
}

export function formatClockContextForPrompt(clock: ClientClockContext | null): string {
  if (!clock) return '';

  const nearBedtime =
    clock.hoursUntilBedtime !== undefined && clock.hoursUntilBedtime <= 1.0;

  const pacingHint =
    nearBedtime || clock.period === 'late-night'
      ? 'It is close to bedtime or late at night — keep any plan tiny, realistic, and protective of sleep; push heavy tasks to tomorrow.'
      : clock.period === 'evening'
        ? 'It is evening — focus on 1 to 2 highest-value remaining wins and realistic mini-deadlines before sleep.'
        : clock.period === 'afternoon'
          ? 'It is afternoon — prioritize the hardest unfinished items while energy is still available, and balance rest/prayers.'
          : clock.period === 'morning'
            ? 'It is morning — good window to pick the top priorities and set clear blocks for the day.'
            : 'It is very early morning — protect sleep and keep plans gentle unless the student is intentionally up early.';

  const timeLeftLine =
    clock.targetBedtime && clock.hoursUntilBedtime !== undefined
      ? clock.hoursUntilBedtime === 0
        ? `- Time of day: ${clock.period} (at or past target bedtime ${formatTime24To12(clock.targetBedtime)})`
        : `- Time of day: ${clock.period} (~${clock.hoursUntilBedtime}h left until target bedtime ${formatTime24To12(clock.targetBedtime)})`
      : `- Time of day: ${clock.period} (~${clock.hoursLeftToday}h left until midnight)`;

  return [
    'CURRENT LOCAL TIME & DAY:',
    `- Right now: ${clock.weekday}, ${clock.dateKey} at ${clock.time12} (${clock.time24}, ${clock.timezone})`,
    timeLeftLine,
    `- Pacing note: ${pacingHint}`,
  ].join('\n');
}

/**
 * Concise digest of today's balance, fixed schedule blocks, recent 7 days,
 * week-over-week score shift, streaks, and all-time momentum.
 */
export function formatRecentAndAllTimeProgress(
  snapshot: RuvoCodexSnapshot,
  activeDateKeyOverride?: string
): string {
  const records = [...(snapshot.history?.records ?? [])]
    .filter((r) => r && typeof r.dateKey === 'string')
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey));

  const lines: string[] = [];

  // Today's life-balance snapshot
  const s = snapshot.overview?.summary;
  const prayers = snapshot.overview?.prayers;
  const prayerDone = prayers
    ? Object.values(prayers).filter(Boolean).length
    : s?.prayersCompleted ?? 0;
  const phys = snapshot.overview?.physicalActivity?.completed ? 'done' : 'not yet';
  const vid = snapshot.overview?.reviewVideo?.completed ? 'done' : 'not yet';
  const talked = snapshot.overview?.socialConnections?.talkedFiveFriends?.completed
    ? 'done'
    : 'not yet';
  const called = snapshot.overview?.socialConnections?.calledFriend?.completed ? 'done' : 'not yet';

  lines.push('TODAY BALANCE SNAPSHOT:');
  if (s) {
    lines.push(
      `- Score: ${Math.round(s.overallScore)}% | Study: ${s.studyCompleted}/${s.studyTotal} tasks | Prayers: ${prayerDone}/5 | Movement: ${phys} | Review video: ${vid} | Friends talked: ${talked} | Called friend: ${called}`
    );
  }

  // Today's fixed schedule occurrences (prevents overlapping suggestions)
  const targetDateKey =
    activeDateKeyOverride && /^\d{4}-\d{2}-\d{2}$/.test(activeDateKeyOverride)
      ? activeDateKeyOverride
      : snapshot.activeDateKey;
  if (targetDateKey && Array.isArray(snapshot.schedule) && snapshot.schedule.length > 0) {
    const todaysEvents = getEventsForDate(snapshot.schedule, targetDateKey);
    if (todaysEvents.length > 0) {
      lines.push(`TODAY'S FIXED SCHEDULE (${targetDateKey}):`);
      for (const evt of todaysEvents.slice(0, 10)) {
        const subjectPart = evt.subject ? ` · ${evt.subject}` : '';
        lines.push(`- ${evt.startTime}–${evt.endTime}: ${evt.title}${subjectPart} (${evt.priority})`);
      }
    }
  }

  const trend = snapshot.overview?.trend;
  if (trend && (trend.currentPrayerStreak > 0 || trend.longestPrayerStreak > 0)) {
    lines.push(
      `- Prayer streak: ${trend.currentPrayerStreak} day${trend.currentPrayerStreak === 1 ? '' : 's'} current (best: ${trend.longestPrayerStreak})`
    );
  }

  if (records.length === 0) {
    lines.push('RECENT & ALL-TIME HISTORY: No archived previous days yet (still early).');
    return lines.join('\n');
  }

  // Recent 7 archived days
  const recent7 = records.slice(0, 7);
  lines.push(`LAST ${recent7.length} ARCHIVED DAYS (newest first):`);
  for (const r of recent7) {
    const score = Math.round(r.overallScore ?? 0);
    const habits: string[] = [];
    if (r.physicalDone) habits.push('move');
    if (r.videoDone) habits.push('video');
    if (r.friendsTalkedDone) habits.push('talked');
    if (r.friendsCalledDone) habits.push('called');
    lines.push(
      `- ${r.dateKey}: ${score}% | study ${r.studyCompleted}/${r.studyTotal} | prayers ${r.prayersCompleted}/${r.prayersTotal}${habits.length > 0 ? ` | habits: ${habits.join(', ')}` : ' | no extra habits'}`
    );
  }

  // Week-over-week comparison (when enough history exists)
  const avgLast7 = Math.round(
    recent7.reduce((sum, r) => sum + (r.overallScore ?? 0), 0) / recent7.length
  );
  const prev7 = records.slice(7, 14);
  if (prev7.length >= 3) {
    const avgPrev7 = Math.round(
      prev7.reduce((sum, r) => sum + (r.overallScore ?? 0), 0) / prev7.length
    );
    const delta = avgLast7 - avgPrev7;
    const sign = delta > 0 ? '+' : '';
    lines.push(
      `- Week-over-week: last ${recent7.length}d avg ${avgLast7}% vs previous ${prev7.length}d avg ${avgPrev7}% (${sign}${delta} pts)`
    );
  } else {
    lines.push(`- Recent ${recent7.length}-day avg score: ${avgLast7}%`);
  }

  // All-time stats
  const totalDays = records.length;
  const avgScore = Math.round(
    records.reduce((sum, r) => sum + (r.overallScore ?? 0), 0) / totalDays
  );
  const bestDay = records.reduce((best, r) =>
    (r.overallScore ?? 0) > (best.overallScore ?? 0) ? r : best
  );
  const fullPrayerDays = records.filter(
    (r) => (r.prayersTotal ?? 5) > 0 && r.prayersCompleted >= (r.prayersTotal ?? 5)
  ).length;
  const moveDays = records.filter((r) => r.physicalDone).length;

  lines.push('ALL-TIME MOMENTUM:');
  lines.push(
    `- ${totalDays} archived days | avg score: ${avgScore}% | best day: ${bestDay.dateKey} (${Math.round(bestDay.overallScore ?? 0)}%) | full 5/5 prayers: ${fullPrayerDays}/${totalDays} days | movement: ${moveDays}/${totalDays} days`
  );

  return lines.join('\n');
}
