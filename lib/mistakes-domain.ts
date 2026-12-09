import {
  addDaysToDateKey,
  getLocalDateKey,
  getWeekdayIndexFromDateKey,
  LIMITS,
  sanitizeText,
  WEEKDAY_NAMES,
} from './tracker-shared.ts';

export type MistakeCategoryId =
  | 'studying'
  | 'time-management'
  | 'focus'
  | 'energy'
  | 'exam-strategy'
  | 'planning'
  | 'mindset'
  | 'other';

export interface MistakeCategoryDefinition {
  id: MistakeCategoryId;
  label: string;
  shortLabel: string;
  hint: string;
  quickMistakes: readonly string[];
  quickLessons: readonly string[];
  quickAvoidRules: readonly string[];
}

export const MISTAKE_CATEGORIES: readonly MistakeCategoryDefinition[] = [
  {
    id: 'studying',
    label: 'Studying Method',
    shortLabel: 'Studying',
    hint: 'Passive reading, skipping problem solving, or weak concept review',
    quickMistakes: [
      'Watched or read passively without solving practice problems afterward',
      'Skipped reviewing the exact mistakes from today’s exercises',
      'Moved to the next chapter before understanding the core rule',
      'Memorized steps instead of understanding why the method works',
    ],
    quickLessons: [
      'Reading feels productive, but real retention only happens when I solve questions unassisted',
      'Understanding why a rule works saves me when questions change wording',
    ],
    quickAvoidRules: [
      'Solve at least 10 practice questions right after finishing a lesson',
      'Write down every wrong question in my error notebook before moving on',
      'Test myself on a blank sheet instead of rereading notes',
    ],
  },
  {
    id: 'time-management',
    label: 'Time Management',
    shortLabel: 'Time Management',
    hint: 'Underestimated tasks, started late, or let breaks run too long',
    quickMistakes: [
      'Started my main study block much later than planned',
      'Spent way too long on a single low-impact step or detail',
      'Let a short break turn into a long unplanned pause',
      'Misjudged how many minutes a subject actually takes',
    ],
    quickLessons: [
      'Delaying the first block squeezes my best energy hours out of the schedule',
      'Unbounded breaks quietly erase an hour of focused study time',
    ],
    quickAvoidRules: [
      'Set realistic target minutes on subtasks and start the focus timer immediately',
      'Pause focus on breaks and use a 10-minute timer to return on time',
      'Tackle the hardest subject in my first study session of the day',
    ],
  },
  {
    id: 'focus',
    label: 'Focus & Distractions',
    shortLabel: 'Focus',
    hint: 'Phone checks, notifications, multitasking, or losing flow',
    quickMistakes: [
      'Kept checking my phone or social messages mid-session',
      'Switched tabs or subjects repeatedly instead of finishing one block',
      'Studied in a noisy or cluttered environment that broke concentration',
    ],
    quickLessons: [
      'Even a 30-second phone check takes minutes of deep concentration to rebuild',
      'Single-tasking one clear step finishes faster than juggling two subjects',
    ],
    quickAvoidRules: [
      'Put my phone in another room or Do Not Disturb during focus timers',
      'Finish the current pinned Next task before opening anything else',
    ],
  },
  {
    id: 'energy',
    label: 'Energy & Sleep',
    shortLabel: 'Energy & Sleep',
    hint: 'Late sleep, fatigue, skipped physical movement, or dehydration',
    quickMistakes: [
      'Stayed up too late and woke up tired for study blocks',
      'Studied while exhausted instead of taking a short restorative rest',
      'Skipped physical activity or proper breaks between heavy subjects',
    ],
    quickLessons: [
      'Two sleepy hours produce worse recall than one focused, rested hour',
      'Protecting sleep and movement directly raises tomorrow’s study speed',
    ],
    quickAvoidRules: [
      'Stop screens 30 minutes before bedtime to protect tomorrow’s focus',
      'Fit in physical movement earlier in the day to reset energy',
    ],
  },
  {
    id: 'exam-strategy',
    label: 'Exam & Practice Errors',
    shortLabel: 'Exam Strategy',
    hint: 'Rushed reading, silly calculation slips, or poor pacing',
    quickMistakes: [
      'Misread what the question actually asked because I rushed',
      'Made preventable sign/arithmetic slips under time pressure',
      'Stayed stuck too long on one hard question during practice',
    ],
    quickLessons: [
      'Speed without careful reading loses easy marks I actually knew how to solve',
      'Marking and skipping a stuck question protects time for the rest of the paper',
    ],
    quickAvoidRules: [
      'Underline key constraints and units in every question first',
      'Double-check signs and edge steps before locking final answers',
    ],
  },
  {
    id: 'planning',
    label: 'Planning & Priorities',
    shortLabel: 'Planning',
    hint: 'Overloaded day, skipped high-priority lessons, or unclear steps',
    quickMistakes: [
      'Added too many heavy tasks to one day without buffer time',
      'Ignored high-priority calendar deadlines while doing easy busywork',
      'Started studying without breaking the lesson into clear subtasks',
    ],
    quickLessons: [
      'An overloaded plan leads to avoiding the hardest priority task altogether',
      'Clear small subtasks make starting feel effortless',
    ],
    quickAvoidRules: [
      'Cap core tasks realistically and mark optional extras as Bonus',
      'Check Today’s Priorities first each morning before adding tasks',
    ],
  },
  {
    id: 'mindset',
    label: 'Mindset & Confidence',
    shortLabel: 'Mindset',
    hint: 'Procrastination from overwhelm, perfectionism, or frustration',
    quickMistakes: [
      'Delayed starting because the chapter felt too big or intimidating',
      'Let one difficult problem ruin my motivation for the rest of the day',
    ],
    quickLessons: [
      'Action creates motivation faster than waiting to feel completely ready',
      'Struggling on a hard question is where actual learning takes place',
    ],
    quickAvoidRules: [
      'Start with just 10 focused minutes on the smallest subtask to break inertia',
      'Treat difficult mistakes as diagnosis data, not failure',
    ],
  },
  {
    id: 'other',
    label: 'Other Mistake',
    shortLabel: 'Other',
    hint: 'Any other daily habit, personal, or environment lesson to keep',
    quickMistakes: [
      'Let an unexpected interruption derail the rest of my schedule',
    ],
    quickLessons: [
      'One unplanned delay does not have to cancel the rest of the day',
    ],
    quickAvoidRules: [
      'Keep a small backup recovery plan for interrupted days',
    ],
  },
] as const;

export const VALID_MISTAKE_CATEGORY_IDS: readonly MistakeCategoryId[] = MISTAKE_CATEGORIES.map(
  (c) => c.id
);

export function getMistakeCategoryMeta(id: string): MistakeCategoryDefinition {
  return (
    MISTAKE_CATEGORIES.find((c) => c.id === id) ??
    MISTAKE_CATEGORIES[MISTAKE_CATEGORIES.length - 1]
  );
}

export interface MistakeEntry {
  id: string;
  dateKey: string; // YYYY-MM-DD
  category: MistakeCategoryId;
  subject?: string;
  mistake: string;
  lesson: string;
  avoidRepeat: string;
  resolved?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MistakesDayGroup {
  dateKey: string;
  weekdayName: string;
  formattedDate: string;
  entries: MistakeEntry[];
  categoryCounts: Partial<Record<MistakeCategoryId, number>>;
}

export function sanitizeMistakeCategory(raw: unknown): MistakeCategoryId {
  if (typeof raw === 'string' && (VALID_MISTAKE_CATEGORY_IDS as readonly string[]).includes(raw)) {
    return raw as MistakeCategoryId;
  }
  return 'other';
}

export function sanitizeMistakeText(
  value: unknown,
  maxLength: number = LIMITS.MAX_MISTAKE_TEXT_LEN
): string {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeMistakeEntry(
  raw: Partial<MistakeEntry> | null | undefined,
  fallbackId = `mst_${Date.now()}`,
  fallbackDateKey: string = getLocalDateKey()
): MistakeEntry | null {
  if (!raw || typeof raw !== 'object') return null;

  const mistake = sanitizeMistakeText(raw.mistake, LIMITS.MAX_MISTAKE_TEXT_LEN);
  const lesson = sanitizeMistakeText(raw.lesson, LIMITS.MAX_MISTAKE_TEXT_LEN);
  const avoidRepeat = sanitizeMistakeText(raw.avoidRepeat, LIMITS.MAX_MISTAKE_TEXT_LEN);

  if (!mistake && !lesson && !avoidRepeat) {
    return null;
  }

  const cleanId =
    String(raw.id || fallbackId)
      .replace(/[^a-zA-Z0-9_\-]/g, '')
      .slice(0, LIMITS.MAX_TASK_ID_LEN) || fallbackId;

  const rawDateKey = typeof raw.dateKey === 'string' ? raw.dateKey.trim() : '';
  const dateKey = LIMITS.DATE_KEY_REGEX.test(rawDateKey) ? rawDateKey : fallbackDateKey;
  const category = sanitizeMistakeCategory(raw.category);
  const cleanSubject = sanitizeText(raw.subject ?? '', LIMITS.MAX_SUBJECT_LEN);

  const now = Date.now();
  const createdAtMs =
    typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
      ? Math.max(1, Math.floor(raw.createdAtMs))
      : now;
  const updatedAtMs =
    typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
      ? Math.max(createdAtMs, Math.floor(raw.updatedAtMs))
      : createdAtMs;

  const entry: MistakeEntry = {
    id: cleanId,
    dateKey,
    category,
    mistake: mistake || lesson || avoidRepeat,
    lesson,
    avoidRepeat,
    createdAtMs,
    updatedAtMs,
  };

  if (cleanSubject && cleanSubject.toLowerCase() !== 'general') {
    entry.subject = cleanSubject;
  }
  if (raw.resolved) {
    entry.resolved = true;
  }

  return entry;
}

export function sanitizeMistakesList(
  rawList: Partial<MistakeEntry>[] | undefined,
  fallbackDateKey: string = getLocalDateKey()
): MistakeEntry[] {
  if (!Array.isArray(rawList)) return [];
  const out: MistakeEntry[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawList.length && out.length < LIMITS.MAX_MISTAKES; i++) {
    const clean = sanitizeMistakeEntry(rawList[i], `mst_${i}`, fallbackDateKey);
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id);
      out.push(clean);
    }
  }
  out.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
    return b.createdAtMs - a.createdAtMs;
  });
  return out;
}

export function groupMistakesByDay(mistakes: MistakeEntry[]): MistakesDayGroup[] {
  const byDay = new Map<string, MistakeEntry[]>();
  for (const item of mistakes) {
    const list = byDay.get(item.dateKey);
    if (list) {
      list.push(item);
    } else {
      byDay.set(item.dateKey, [item]);
    }
  }

  const sortedDateKeys = Array.from(byDay.keys()).sort((a, b) => b.localeCompare(a));
  return sortedDateKeys.map((dateKey) => {
    const entries = [...(byDay.get(dateKey) ?? [])].sort((a, b) => b.createdAtMs - a.createdAtMs);
    const weekdayName = WEEKDAY_NAMES[getWeekdayIndexFromDateKey(dateKey)];
    const d = addDaysToDateKey(dateKey, 0);
    const formattedDate = d.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
    const categoryCounts: Partial<Record<MistakeCategoryId, number>> = {};
    for (const e of entries) {
      categoryCounts[e.category] = (categoryCounts[e.category] ?? 0) + 1;
    }
    return {
      dateKey,
      weekdayName,
      formattedDate,
      entries,
      categoryCounts,
    };
  });
}
