export type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface PrayerDefinition {
  key: PrayerKey;
  name: string;
  arabic: string;
  subtitle: string;
}

export const PRAYER_LIST: readonly PrayerDefinition[] = [
  { key: 'fajr', name: 'Fajr', arabic: 'الفجر', subtitle: 'Dawn prayer' },
  { key: 'dhuhr', name: 'Dhuhr', arabic: 'الظهر', subtitle: 'Midday prayer' },
  { key: 'asr', name: 'Asr', arabic: 'العصر', subtitle: 'Afternoon prayer' },
  { key: 'maghrib', name: 'Maghrib', arabic: 'المغرب', subtitle: 'Sunset prayer' },
  { key: 'isha', name: 'Isha', arabic: 'العشاء', subtitle: 'Night prayer' },
] as const;

export type PrayersMap = Record<PrayerKey, boolean>;

export const SENIOR_3_SUBJECTS = [
  'Chemistry',
  'Physics',
  'Biology',
  'Mathematics',
  'Arabic',
  'English',
  'French',
  'German',
  'Geology',
  'General',
] as const;

export const LESSON_SUBTASK_PRESET = [
  'Watch the lesson',
  'Solve on it',
  'See your mistakes',
] as const;

export interface StudySubtask {
  id: string;
  title: string;
  completed: boolean;
  cancelled?: boolean;
  isBonus?: boolean;
  plannedMinutes?: number;
  actualMinutes?: number;
  /** Independent banked focus seconds for this subtask. */
  focusAccumulatedSec?: number;
  /** Epoch ms when this subtask's own focus clock was last resumed (set on at most one subtask). */
  focusResumedAt?: number;
  backlogStepId?: string;
}

export interface StudyTask {
  id: string;
  title: string;
  completed: boolean;
  subject?: string;
  subtasks?: StudySubtask[];
  isBonus?: boolean;
  plannedMinutes?: number;
  actualMinutes?: number;
  timerStartedAt?: number;
  focusAccumulatedSec?: number;
  focusResumedAt?: number;
  timerFinishedAt?: number;
  focusCheckpointSec?: number;
  focusSplits?: number[];
  /** Parallel to focusSplits: optional label for each recorded split ('' when unnamed). */
  focusSplitLabels?: string[];
  /** Parallel to focusSplits: linked StudySubtask id created from the split ('' when plain split). */
  focusSplitSubtaskIds?: string[];
  backlogJobId?: string;
}

export interface StudyTemplate {
  id: string;
  name: string;
  subject: string;
  steps: string[];
  /** Parallel to steps: 0 = no target estimate, 1..1440 = target minutes */
  stepPlannedMinutes?: number[];
  updatedAtMs: number;
}

export type SchedulePriority = 'high' | 'medium' | 'low';
export type ScheduleRecurrence = 'weekly' | 'once';

export interface WeeklyScheduleDateOverride {
  cancelled?: boolean;
  startTime?: string; // 'HH:MM' 24h override for that specific dateKey only
  endTime?: string; // 'HH:MM' 24h override for that specific dateKey only
}

export interface ScheduleBacklogJobRuleStep {
  id: string;
  title: string;
  isBonus?: boolean;
  plannedMinutes?: number;
}

export interface ScheduleBacklogJobRule {
  id: string;
  title: string;
  workKind?: string;
  customWorkKind?: string;
  priority?: 'exam-bound' | 'current' | 'normal' | 'bonus';
  isBonus?: boolean;
  estimatedMinutes?: number;
  notes?: string;
  dueOffsetDays?: number; // optional offset from the occurrence dateKey (e.g. 2 = due 2 days after lesson)
  steps?: ScheduleBacklogJobRuleStep[];
}

export interface WeeklyScheduleEvent {
  id: string;
  title: string;
  subject: string;
  recurrence: ScheduleRecurrence;
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  dateKey?: string; // 'YYYY-MM-DD' for 'once' events
  startTime: string; // 'HH:MM' 24h
  endTime?: string; // optional 'HH:MM' 24h
  priority: SchedulePriority;
  note?: string;
  /** Per-date overrides for recurring weekly lessons, keyed by 'YYYY-MM-DD' */
  overrides?: Record<string, WeeklyScheduleDateOverride>;
  /** Optional Backlog job templates auto-generated when this recurring lesson arrives */
  backlogRules?: ScheduleBacklogJobRule[];
  updatedAtMs: number;
}

export interface ResolvedScheduleOccurrence extends WeeklyScheduleEvent {
  occurrenceDateKey?: string;
  isCancelledForDate?: boolean;
  isTimeOverriddenForDate?: boolean;
  baseStartTime?: string;
  baseEndTime?: string;
}

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const WEEKDAY_SHORT_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface HabitEntry {
  completed: boolean;
  note: string;
}

export interface FriendHabitEntry extends HabitEntry {
  count?: number;
}

export interface SocialConnectionsMap {
  talkedFiveFriends: FriendHabitEntry;
  calledFriend: HabitEntry;
}

export interface RetainedDeletedTaskTimer {
  taskId: string;
  taskTitle: string;
  subject: string;
  timerStartedAt: number;
  timerFinishedAt?: number;
  focusedSec: number;
  deletedAtMs: number;
}

export interface SharedElapsedSession {
  startedAt?: number;
  stoppedAt?: number;
}

export interface SleepEntry {
  /** Previous night's bedtime in 24h 'HH:MM' format, or '' when unset. */
  bedtime: string;
  /** Today's wake-up time in 24h 'HH:MM' format, or '' when unset. */
  wakeTime: string;
  /** Optional short note about sleep quality or interruptions. */
  note: string;
  /** Optional client timestamp in epoch ms for multi-device conflict resolution. */
  updatedAtMs?: number;
}

export interface DailyState {
  dayLabel: string;
  dateKey: string;
  studyTasks: StudyTask[];
  retainedTaskTimers?: RetainedDeletedTaskTimer[];
  sharedElapsedStartedAt?: number;
  sharedElapsedStoppedAt?: number;
  prayers: PrayersMap;
  physicalActivity: HabitEntry;
  reviewVideo: HabitEntry;
  socialConnections: SocialConnectionsMap;
  sleep?: SleepEntry;
  dayNote: string;
}

export interface DailyRecord {
  id: string;
  dayLabel: string;
  dateKey: string;
  studyCompleted: number;
  studyTotal: number;
  prayersCompleted: number;
  prayersTotal: number;
  physicalDone: boolean;
  videoDone: boolean;
  friendsTalkedDone: boolean;
  friendsTalkedCount?: number;
  friendsCalledDone: boolean;
  overallScore: number;
  studyTasks: StudyTask[];
  retainedTaskTimers?: RetainedDeletedTaskTimer[];
  prayers: PrayersMap;
  physicalNote: string;
  videoNote: string;
  friendsTalkedNote: string;
  friendsCalledNote: string;
  sleep?: SleepEntry;
  dayNote: string;
  archivedAtMs: number;
}

export interface SubtaskStats {
  total: number;
  completed: number;
  skipped: number;
  remaining: number;
  activeTotal: number;
  bonusTotal: number;
  bonusCompleted: number;
  completionPct: number;
  skippedPct: number;
}

export interface StudyBreakdown {
  regularTotal: number;
  regularCompleted: number;
  bonusTasksTotal: number;
  bonusTasksCompleted: number;
  baseRatio: number;
  effectiveRatio: number;
  basePct: number;
  effectivePct: number;
  bonusLiftPct: number;
  timeBoostPct: number;
  timedCompletedOnTime: number;
  timedCompletedOverTime: number;
  totalPlannedMinutes: number;
  totalActualMinutes: number;
}

export interface DaySummary {
  studyCompleted: number;
  studyEquivalentCompleted: number;
  studyTotal: number;
  studyBasePct: number;
  studyPct: number;
  studyBreakdown: StudyBreakdown;
  subtasks: SubtaskStats;
  prayersCompleted: number;
  prayersTotal: number;
  prayersPct: number;
  habitsCompleted: number;
  habitsTotal: number;
  physicalDone: boolean;
  videoDone: boolean;
  friendsTalkedDone: boolean;
  friendsCalledDone: boolean;
  wakeTargetDone: boolean;
  sleepDurationMinutes: number | null;
  overallScore: number;
  summaryText: string;
}

export interface TrendAnalysis {
  totalDays: number;
  averageScore: number;
  averagePrayers: number;
  averageStudyRate: number;
  averageSubtaskRate: number;
  subtasks: SubtaskStats;
  currentPrayerStreak: number;
  longestPrayerStreak: number;
  bestDay: DailyRecord | null;
  trendDelta: number;
  trendLabel: string;
}

export type StopwatchLogAction =
  | 'save-stop'
  | 'finish-task'
  | 'finish-subtask'
  | 'split';

export interface StopwatchLogEntry {
  id: string;
  dateKey: string; // 'YYYY-MM-DD'
  recordedAtMs: number;
  action: StopwatchLogAction;
  taskId: string;
  taskTitle: string;
  subject: string;
  subtaskTitle?: string;
  splitName?: string;
  focusedSec: number;
  elapsedSec: number;
  splitSec?: number;
  loggedMinutes?: number;
  splits?: number[];
  /** Parallel to splits: optional label for each recorded split ('' when unnamed). */
  splitLabels?: string[];
}

export interface StopwatchLogDayGroup {
  dateKey: string;
  dayLabel: string;
  weekdayName: string;
  entries: StopwatchLogEntry[];
  sessionsCount: number;
  splitsCount: number;
}

export type AchievementCategory = 'study' | 'prayers' | 'habits' | 'mastery';

export interface PetAvatarReward {
  id: string;
  name: string;
  species: string;
  imageSrc?: string;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progress: number;
  target: number;
  tone: 'violet' | 'blue' | 'emerald' | 'amber' | 'fuchsia';
  category: AchievementCategory;
  rewardAvatar: PetAvatarReward;
}

// Blueprint-synchronized volumetric limits
export const LIMITS = {
  MAX_STUDY_TASKS: 50,
  MAX_SUBTASKS: 100,
  MAX_TEMPLATES: 40,
  MAX_TEMPLATE_NAME_LEN: 80,
  MAX_SCHEDULE_EVENTS: 100,
  MAX_SCHEDULE_OVERRIDES: 60,
  MAX_EVENT_TITLE_LEN: 120,
  MAX_EVENT_NOTE_LEN: 200,
  MAX_TASK_ID_LEN: 64,
  MAX_TASK_TITLE_LEN: 200,
  MAX_SUBJECT_LEN: 48,
  MAX_NOTE_LEN: 200,
  MAX_DAY_NOTE_LEN: 20000,
  MAX_DAY_NOTE_BYTES: 39000,
  MAX_DAY_LABEL_LEN: 64,
  MAX_MINUTES: 1440,
  MAX_SUMMED_MINUTES: 144000,
  MAX_TIMER_EPOCH_MS: 9_999_999_999_999,
  MAX_FOCUS_ACCUMULATED_SEC: 604_800,
  MAX_FOCUS_SPLITS: 100,
  MAX_RETAINED_TASK_TIMERS: 50,
  MAX_STOPWATCH_LOGS: 250,
  MAX_FRIEND_COUNT: 50,
  MAX_SCORE_WITH_BONUS: 150,
  MAX_MISTAKES: 250,
  MAX_MISTAKE_TEXT_LEN: 20000,
  MAX_OTHER_STUFF: 120,
  MAX_OTHER_DESC_LEN: 2000,
  MAX_BACKLOG_JOBS: 300,
  MAX_BACKLOG_STEPS: 60,
  MAX_BACKLOG_LABEL_LEN: 40,
  MAX_BACKLOG_SOURCE_LEN: 200,
  MAX_BACKLOG_NOTES_LEN: 4000,
  MAX_SCHEDULE_BACKLOG_RULES: 20,
  MAX_CUSTOM_WORK_KINDS: 40,
  DATE_KEY_REGEX: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  TIME_24H_REGEX: /^([01][0-9]|2[0-3]):[0-5][0-9]$/,
  RECORD_ID_REGEX: /^[a-zA-Z0-9_\-]+$/,
} as const;

// Overall score base weights (sum = 100):
// Study (55%) + Prayers (20%) = 75% core focus
// Early Wake-Up 5-7 AM (5%) + Friends (8%) + Physical Activity (6%) + Review Video (6%) = 25% sleep & recharge
export const SCORE_WEIGHTS = {
  STUDY: 55,
  PRAYERS: 20,
  SLEEP: 5,
  FRIENDS_TALK: 4,
  FRIENDS_CALL: 4,
  PHYSICAL: 6,
  VIDEO: 6,
} as const;

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatHumanDayLabel(date: Date = new Date()): string {
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function addDaysToDateKey(
  dateKey: string,
  deltaDays: number,
  fallbackDate: Date = new Date()
): Date {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(dateKey);
  if (!match) {
    const d = new Date(
      fallbackDate.getFullYear(),
      fallbackDate.getMonth(),
      fallbackDate.getDate(),
      12,
      0,
      0
    );
    d.setDate(d.getDate() + deltaDays);
    return d;
  }
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0);
  d.setDate(d.getDate() + deltaDays);
  return d;
}

export function getWeekdayIndexFromDateKey(
  dateKey: string,
  fallbackDate: Date = new Date()
): number {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(dateKey);
  if (!match) return fallbackDate.getDay();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0).getDay();
}

export function normalizeScheduleTime(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!LIMITS.TIME_24H_REGEX.test(trimmed)) return '';
  return trimmed;
}

export function formatTime12h(time24: string): string {
  const clean = normalizeScheduleTime(time24);
  if (!clean) return time24;
  const [hhStr, mmStr] = clean.split(':');
  const hh = Number(hhStr);
  const period = hh >= 12 ? 'PM' : 'AM';
  const hour12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${hour12}:${mmStr} ${period}`;
}

export function sanitizeText(value: string, maxLength: number): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function sanitizeMultilineTitle(value: string, maxLength: number): string {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n')
    .slice(0, maxLength);
}

export function sanitizeNote(value: string, maxLength: number): string {
  return String(value ?? '').slice(0, maxLength);
}

/**
 * Returns the exact UTF-8 byte length of a string (pure JS, works in Node & browser).
 * Firestore rules count string.size() in UTF-8 bytes (Arabic ≈ 2 bytes/char, emoji = 4).
 */
export function getUtf8ByteLength(value: string): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      // Surrogate pair (4 UTF-8 bytes)
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/**
 * Truncates a string cleanly on Unicode code-point boundaries so its UTF-8 byte length
 * never exceeds maxBytes.
 */
export function clampUtf8Bytes(value: string, maxBytes: number): string {
  if (maxBytes <= 0 || !value) return '';
  let bytes = 0;
  let i = 0;
  while (i < value.length) {
    const code = value.charCodeAt(i);
    let charBytes = 3;
    let step = 1;
    if (code <= 0x7f) {
      charBytes = 1;
    } else if (code <= 0x7ff) {
      charBytes = 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 >= value.length) break; // Drop lone trailing high surrogate
      charBytes = 4;
      step = 2;
    }
    if (bytes + charBytes > maxBytes) break;
    bytes += charBytes;
    i += step;
  }
  return value.slice(0, i);
}

/**
 * Sanitizes a daily note / yap journal entry safely for both English and Arabic text,
 * enforcing both the character cap and the Firestore UTF-8 byte limit.
 */
export function sanitizeDayNote(value: unknown): string {
  const str = String(value ?? '').replace(/\r\n?/g, '\n');
  const charClamped = str.slice(0, LIMITS.MAX_DAY_NOTE_LEN);
  return clampUtf8Bytes(charClamped, LIMITS.MAX_DAY_NOTE_BYTES);
}

export function normalizeSubject(subject?: string): string {
  const clean = sanitizeText(subject ?? '', LIMITS.MAX_SUBJECT_LEN);
  return clean || 'General';
}

export function roundMinutesValue(num: number): number {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function sanitizeMinutes(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return undefined;
  const rounded = roundMinutesValue(num);
  if (rounded <= 0) return undefined;
  return Math.min(LIMITS.MAX_MINUTES, rounded);
}

export function sanitizeFriendCount(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(LIMITS.MAX_FRIEND_COUNT, Math.round(num));
}
