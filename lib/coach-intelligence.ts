import type { RuvoCodexSnapshot } from './daily-tracker.ts';
import { getMistakeCategoryMeta, type MistakeEntry } from './mistakes-domain.ts';
import { isMissionCompleted } from './question-missions.ts';
import { computeDaySummary } from './tracker-core.ts';
import {
  WEEKDAY_NAMES,
  type DailyRecord,
  type StudyTask,
} from './tracker-shared.ts';

/* ============================================================================
   CROSS-APP PATTERN SIGNALS (PURE, ZERO-HALLUCINATION MATH)
   ============================================================================ */

export interface DayBucketMetric {
  days: number;
  mistakesTotal: number;
  mistakesPerDay: number;
}

export interface WeekdayLoadSignal {
  dayOfWeek: number;
  weekday: string;
  lessonsCount: number;
  highPriorityLessons: number;
  mistakesTotal: number;
  mistakesUnresolved: number;
  lessonSubjects: string[];
}

export interface SubjectPressureSignal {
  subject: string;
  mistakesTotal: number;
  mistakesUnresolved: number;
  openBacklogJobs: number;
  examBoundBacklogJobs: number;
  unfinishedQuestions: number;
  waitingQuestions: number;
  studyMinutesLogged: number;
  pressureScore: number;
}

export interface DayNoteCorrelation {
  dateKey: string;
  dayLabel: string;
  overallScore: number;
  mistakesCount: number;
  unresolvedMistakesCount: number;
  dayNote: string;
}

export interface CrossAppSignals {
  activeDateKey: string;
  overview: {
    archivedDaysCount: number;
    avgScore: number;
    avgPrayers: number;
    currentPrayerStreak: number;
    activeOverallScore: number;
    activeStudyPct: number;
    totalMistakes: number;
    unresolvedMistakes: number;
    openBacklogJobs: number;
    overdueBacklogJobs: number;
    unfinishedQuestionMissions: number;
    remainingQuestionsCount: number;
    stopwatchSessionsCount: number;
  };
  habitsVsMistakes: {
    lowHabitDays: DayBucketMetric;
    strongHabitDays: DayBucketMetric;
    lowPrayerDays: DayBucketMetric;
    strongPrayerDays: DayBucketMetric;
  };
  timers: {
    stopwatchSessionsCount: number;
    avgFocusedMin: number;
    longestSessionMin: number;
    marathonSessionsCount: number; // >= 55 min
    timedTasksCount: number;
    overTimeTasksCount: number;
    avgOvershootMin: number;
    normalSessionDays: DayBucketMetric;
    marathonSessionDays: DayBucketMetric;
  };
  scheduleLoad: WeekdayLoadSignal[];
  subjectPressure: SubjectPressureSignal[];
  backlog: {
    openCount: number;
    examBoundCount: number;
    overdueCount: number;
    totalEstimatedOpenMin: number;
  };
  questions: {
    activeMissions: number;
    remainingQuestions: number;
    waitingQuestions: number;
    olderUnfinishedMissions: number;
  };
  dayNotesWithMistakes: DayNoteCorrelation[];
  keyFindings: string[];
}

const MARATHON_MIN_THRESHOLD = 55;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function getWeekdayFromDateKey(dateKey: string): number | null {
  if (!DATE_KEY_RE.test(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt.getDay();
}

function diffDaysBetween(startKey: string, endKey: string): number {
  if (!DATE_KEY_RE.test(startKey) || !DATE_KEY_RE.test(endKey)) return 0;
  const [y1, m1, d1] = startKey.split('-').map(Number);
  const [y2, m2, d2] = endKey.split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.round((b - a) / 86_400_000);
}

function countRecordHabitsDone(rec: DailyRecord): number {
  let count = 0;
  if (rec.physicalDone) count += 1;
  if (rec.videoDone) count += 1;
  if (rec.friendsTalkedDone) count += 1;
  if (rec.friendsCalledDone) count += 1;
  return count;
}

function getTaskActualMinutes(task: StudyTask): number {
  if (typeof task.actualMinutes === 'number' && Number.isFinite(task.actualMinutes) && task.actualMinutes > 0) {
    return task.actualMinutes;
  }
  if (typeof task.focusAccumulatedSec === 'number' && Number.isFinite(task.focusAccumulatedSec) && task.focusAccumulatedSec > 0) {
    return task.focusAccumulatedSec / 60;
  }
  return 0;
}

function makeBucket(days: number, mistakesTotal: number): DayBucketMetric {
  return {
    days,
    mistakesTotal,
    mistakesPerDay: days > 0 ? round1(mistakesTotal / days) : 0,
  };
}

function normalizeSubjectKey(raw: string | undefined): string {
  const clean = (raw ?? '').replace(/\s+/g, ' ').trim();
  return clean || 'General';
}

export function computeCrossAppSignals(snapshot: RuvoCodexSnapshot): CrossAppSignals {
  const activeDateKey = snapshot.activeDateKey;
  const mistakes = snapshot.mistakes?.entries ?? [];
  const records = snapshot.history?.records ?? [];
  const schedule = snapshot.schedule ?? [];
  const activeTasks = snapshot.study?.tasks ?? [];
  const backlogJobs = snapshot.backlog?.jobs ?? [];
  const questionMissions = snapshot.questions?.missions ?? [];
  const stopwatchLogs = snapshot.stopwatch?.logs ?? [];

  // Map mistakes by dateKey for exact cross-table joins
  const mistakesByDate = new Map<string, MistakeEntry[]>();
  for (const m of mistakes) {
    if (!m.dateKey) continue;
    const list = mistakesByDate.get(m.dateKey);
    if (list) list.push(m);
    else mistakesByDate.set(m.dateKey, [m]);
  }

  // 1) Habits & Prayers vs. Mistakes across archived days + active day (if habits/mistakes exist)
  let lowHabitDays = 0;
  let lowHabitMistakes = 0;
  let strongHabitDays = 0;
  let strongHabitMistakes = 0;
  let lowPrayerDays = 0;
  let lowPrayerMistakes = 0;
  let strongPrayerDays = 0;
  let strongPrayerMistakes = 0;

  const seenDates = new Set<string>();
  const dayNotesWithMistakes: DayNoteCorrelation[] = [];

  for (const rec of records) {
    if (!rec.dateKey || seenDates.has(rec.dateKey)) continue;
    seenDates.add(rec.dateKey);
    const dayMistakes = mistakesByDate.get(rec.dateKey) ?? [];
    const mCount = dayMistakes.length;

    const habitsDone = countRecordHabitsDone(rec);
    if (habitsDone < 2) {
      lowHabitDays += 1;
      lowHabitMistakes += mCount;
    } else {
      strongHabitDays += 1;
      strongHabitMistakes += mCount;
    }

    if (rec.prayersCompleted < 4) {
      lowPrayerDays += 1;
      lowPrayerMistakes += mCount;
    } else {
      strongPrayerDays += 1;
      strongPrayerMistakes += mCount;
    }

    const note = (rec.dayNote ?? '').trim();
    if (note && mCount > 0) {
      dayNotesWithMistakes.push({
        dateKey: rec.dateKey,
        dayLabel: rec.dayLabel || rec.dateKey,
        overallScore: rec.overallScore,
        mistakesCount: mCount,
        unresolvedMistakesCount: dayMistakes.filter((m) => !m.resolved).length,
        dayNote: note.slice(0, 320),
      });
    }
  }

  // Include active day note if it isn't archived yet and has mistakes
  const activeDayMistakes = mistakesByDate.get(activeDateKey) ?? [];
  const activeNote = (snapshot.overview?.dayNote ?? '').trim();
  if (activeNote && activeDayMistakes.length > 0 && !seenDates.has(activeDateKey)) {
    dayNotesWithMistakes.push({
      dateKey: activeDateKey,
      dayLabel: snapshot.dayLabel || activeDateKey,
      overallScore: snapshot.overview?.summary?.overallScore ?? 0,
      mistakesCount: activeDayMistakes.length,
      unresolvedMistakesCount: activeDayMistakes.filter((m) => !m.resolved).length,
      dayNote: activeNote.slice(0, 320),
    });
  }

  dayNotesWithMistakes.sort((a, b) => b.dateKey.localeCompare(a.dateKey));

  // 2) Focus timers & marathon session length vs. mistakes
  const sessionMinutesList: number[] = [];
  const maxSessionByDate = new Map<string, number>();

  for (const log of stopwatchLogs) {
    const min =
      typeof log.focusedSec === 'number' && Number.isFinite(log.focusedSec) && log.focusedSec > 0
        ? log.focusedSec / 60
        : typeof log.loggedMinutes === 'number' && Number.isFinite(log.loggedMinutes) && log.loggedMinutes > 0
          ? log.loggedMinutes
          : 0;
    if (min < 1) continue;
    sessionMinutesList.push(min);
    if (log.dateKey) {
      const prev = maxSessionByDate.get(log.dateKey) ?? 0;
      if (min > prev) maxSessionByDate.set(log.dateKey, min);
    }
  }

  let timedTasksCount = 0;
  let overTimeTasksCount = 0;
  let overshootTotalMin = 0;
  const studyMinutesBySubject = new Map<string, number>();

  const inspectTasksForDate = (tasks: StudyTask[], dateKey: string) => {
    for (const task of tasks) {
      const actualMin = getTaskActualMinutes(task);
      if (actualMin > 0) {
        const subj = normalizeSubjectKey(task.subject);
        studyMinutesBySubject.set(subj, (studyMinutesBySubject.get(subj) ?? 0) + actualMin);
        if (dateKey && !maxSessionByDate.has(dateKey)) {
          maxSessionByDate.set(dateKey, actualMin);
        } else if (dateKey) {
          const prev = maxSessionByDate.get(dateKey) ?? 0;
          if (actualMin > prev) maxSessionByDate.set(dateKey, actualMin);
        }
      }
      if (
        typeof task.plannedMinutes === 'number' &&
        task.plannedMinutes > 0 &&
        actualMin > 0
      ) {
        timedTasksCount += 1;
        if (actualMin > task.plannedMinutes) {
          overTimeTasksCount += 1;
          overshootTotalMin += actualMin - task.plannedMinutes;
        }
      }
    }
  };

  inspectTasksForDate(activeTasks, activeDateKey);
  for (const rec of records) {
    if (rec.dateKey !== activeDateKey && Array.isArray(rec.studyTasks)) {
      inspectTasksForDate(rec.studyTasks, rec.dateKey);
    }
  }

  let marathonDays = 0;
  let marathonMistakes = 0;
  let normalSessionDays = 0;
  let normalSessionMistakes = 0;
  for (const [dk, maxMin] of maxSessionByDate.entries()) {
    const mCount = (mistakesByDate.get(dk) ?? []).length;
    if (maxMin >= MARATHON_MIN_THRESHOLD) {
      marathonDays += 1;
      marathonMistakes += mCount;
    } else {
      normalSessionDays += 1;
      normalSessionMistakes += mCount;
    }
  }

  const avgFocusedMin =
    sessionMinutesList.length > 0
      ? round1(sessionMinutesList.reduce((a, b) => a + b, 0) / sessionMinutesList.length)
      : 0;
  const longestSessionMin =
    sessionMinutesList.length > 0 ? round1(Math.max(...sessionMinutesList)) : 0;
  const marathonSessionsCount = sessionMinutesList.filter((m) => m >= MARATHON_MIN_THRESHOLD).length;
  const avgOvershootMin =
    overTimeTasksCount > 0 ? round1(overshootTotalMin / overTimeTasksCount) : 0;

  // 3) Weekly Schedule Load vs. Weekday Mistakes
  const scheduleLoad: WeekdayLoadSignal[] = WEEKDAY_NAMES.map((weekday, dayOfWeek) => ({
    dayOfWeek,
    weekday,
    lessonsCount: 0,
    highPriorityLessons: 0,
    mistakesTotal: 0,
    mistakesUnresolved: 0,
    lessonSubjects: [],
  }));

  for (const ev of schedule) {
    if (ev.recurrence === 'weekly' && ev.dayOfWeek >= 0 && ev.dayOfWeek <= 6) {
      const slot = scheduleLoad[ev.dayOfWeek];
      slot.lessonsCount += 1;
      if (ev.priority === 'high') slot.highPriorityLessons += 1;
      const subj = normalizeSubjectKey(ev.subject);
      if (!slot.lessonSubjects.includes(subj)) slot.lessonSubjects.push(subj);
    }
  }

  for (const m of mistakes) {
    const dow = getWeekdayFromDateKey(m.dateKey);
    if (dow !== null && scheduleLoad[dow]) {
      scheduleLoad[dow].mistakesTotal += 1;
      if (!m.resolved) scheduleLoad[dow].mistakesUnresolved += 1;
    }
  }

  // 4) Backlog & Question Missions Pressure
  const openBacklog = backlogJobs.filter((j) => j.status !== 'done' && j.status !== 'archived');
  let examBoundBacklogCount = 0;
  let overdueBacklogCount = 0;
  let totalEstimatedOpenMin = 0;

  for (const job of openBacklog) {
    if (job.priority === 'exam-bound') examBoundBacklogCount += 1;
    if (job.targetDateKey && DATE_KEY_RE.test(job.targetDateKey) && job.targetDateKey < activeDateKey) {
      overdueBacklogCount += 1;
    }
    if (typeof job.estimatedMinutes === 'number' && Number.isFinite(job.estimatedMinutes) && job.estimatedMinutes > 0) {
      totalEstimatedOpenMin += job.estimatedMinutes;
    }
  }

  const questionSummary = snapshot.questions?.summary ?? {
    activeMissions: 0,
    remainingQuestionsCount: 0,
    waitingQuestionsCount: 0,
    olderUnfinishedCount: 0,
  };

  // 5) Unified Subject Pressure Index
  const subjectMap = new Map<string, SubjectPressureSignal>();
  const ensureSubject = (raw: string | undefined): SubjectPressureSignal => {
    const display = normalizeSubjectKey(raw);
    const key = display.toLowerCase();
    let entry = subjectMap.get(key);
    if (!entry) {
      entry = {
        subject: display,
        mistakesTotal: 0,
        mistakesUnresolved: 0,
        openBacklogJobs: 0,
        examBoundBacklogJobs: 0,
        unfinishedQuestions: 0,
        waitingQuestions: 0,
        studyMinutesLogged: 0,
        pressureScore: 0,
      };
      subjectMap.set(key, entry);
    }
    return entry;
  };

  for (const m of mistakes) {
    const s = ensureSubject(m.subject);
    s.mistakesTotal += 1;
    if (!m.resolved) s.mistakesUnresolved += 1;
  }
  for (const job of openBacklog) {
    const s = ensureSubject(job.subject);
    s.openBacklogJobs += 1;
    if (job.priority === 'exam-bound') s.examBoundBacklogJobs += 1;
  }
  for (const mission of questionMissions) {
    if (isMissionCompleted(mission)) continue;
    for (const wave of mission.waves ?? []) {
      const remaining = Math.max(0, wave.targetCount - wave.answeredCount);
      const waiting = Math.max(0, wave.sentCount - wave.answeredCount);
      if (remaining > 0 || waiting > 0) {
        const s = ensureSubject(wave.subject);
        s.unfinishedQuestions += remaining;
        s.waitingQuestions += waiting;
      }
    }
  }
  for (const [subj, min] of studyMinutesBySubject.entries()) {
    const s = ensureSubject(subj);
    s.studyMinutesLogged = Math.round(min);
  }

  const subjectPressure = Array.from(subjectMap.values())
    .map((s) => ({
      ...s,
      pressureScore:
        s.mistakesUnresolved * 15 +
        Math.min(40, s.mistakesTotal * 4) +
        s.examBoundBacklogJobs * 14 +
        s.openBacklogJobs * 6 +
        Math.min(30, s.unfinishedQuestions * 2),
    }))
    .filter(
      (s) =>
        s.mistakesTotal > 0 ||
        s.openBacklogJobs > 0 ||
        s.unfinishedQuestions > 0 ||
        s.studyMinutesLogged > 0
    )
    .sort((a, b) => b.pressureScore - a.pressureScore || b.mistakesTotal - a.mistakesTotal);

  // 6) Deterministic plain-language key findings (strictly grounded in real data)
  const keyFindings: string[] = [];

  if (lowHabitDays >= 2 && strongHabitDays >= 2) {
    const lowAvg = round1(lowHabitMistakes / lowHabitDays);
    const strongAvg = round1(strongHabitMistakes / strongHabitDays);
    if (lowAvg >= strongAvg + 0.4) {
      keyFindings.push(
        `On low-habit days (<2 habits done), mistakes average ${lowAvg}/day vs ${strongAvg}/day on strong-habit days.`
      );
    }
  }

  if (marathonDays >= 1 && normalSessionDays >= 1) {
    const mAvg = round1(marathonMistakes / marathonDays);
    const nAvg = round1(normalSessionMistakes / normalSessionDays);
    if (mAvg >= nAvg + 0.4) {
      keyFindings.push(
        `On days with long study blocks (${MARATHON_MIN_THRESHOLD}+ min), mistakes average ${mAvg}/day vs ${nAvg}/day on shorter blocks.`
      );
    }
  }

  if (timedTasksCount >= 2 && overTimeTasksCount > 0) {
    const overPct = Math.round((overTimeTasksCount / timedTasksCount) * 100);
    keyFindings.push(
      `${overTimeTasksCount}/${timedTasksCount} timed tasks (${overPct}%) went over their target time by an average of ${avgOvershootMin} min.`
    );
  }

  const heaviestWithMistakes = [...scheduleLoad]
    .filter((d) => d.lessonsCount >= 2 && d.mistakesTotal > 0)
    .sort((a, b) => b.mistakesTotal - a.mistakesTotal || b.lessonsCount - a.lessonsCount)[0];
  if (heaviestWithMistakes) {
    keyFindings.push(
      `${heaviestWithMistakes.weekday} is a pressure day: ${heaviestWithMistakes.lessonsCount} weekly lessons and ${heaviestWithMistakes.mistakesTotal} logged mistakes (${heaviestWithMistakes.mistakesUnresolved} still open).`
    );
  }

  const topSubject = subjectPressure[0];
  if (topSubject && topSubject.pressureScore >= 15) {
    const parts: string[] = [];
    if (topSubject.mistakesUnresolved > 0) parts.push(`${topSubject.mistakesUnresolved} open mistakes`);
    if (topSubject.openBacklogJobs > 0) parts.push(`${topSubject.openBacklogJobs} backlog items`);
    if (topSubject.unfinishedQuestions > 0) parts.push(`${topSubject.unfinishedQuestions} open questions`);
    if (parts.length > 0) {
      keyFindings.push(`Highest pressure subject right now: ${topSubject.subject} (${parts.join(', ')}).`);
    }
  }

  if (overdueBacklogCount > 0) {
    keyFindings.push(
      `${overdueBacklogCount} open backlog ${overdueBacklogCount === 1 ? 'item is' : 'items are'} past target date.`
    );
  }

  return {
    activeDateKey,
    overview: {
      archivedDaysCount: records.length,
      avgScore: snapshot.overview?.trend?.averageScore ?? 0,
      avgPrayers: snapshot.overview?.trend?.averagePrayers ?? 0,
      currentPrayerStreak: snapshot.overview?.trend?.currentPrayerStreak ?? 0,
      activeOverallScore: snapshot.overview?.summary?.overallScore ?? 0,
      activeStudyPct: snapshot.overview?.summary?.studyPct ?? 0,
      totalMistakes: mistakes.length,
      unresolvedMistakes: mistakes.filter((m) => !m.resolved).length,
      openBacklogJobs: openBacklog.length,
      overdueBacklogJobs: overdueBacklogCount,
      unfinishedQuestionMissions: questionSummary.activeMissions,
      remainingQuestionsCount: questionSummary.remainingQuestionsCount,
      stopwatchSessionsCount: stopwatchLogs.length,
    },
    habitsVsMistakes: {
      lowHabitDays: makeBucket(lowHabitDays, lowHabitMistakes),
      strongHabitDays: makeBucket(strongHabitDays, strongHabitMistakes),
      lowPrayerDays: makeBucket(lowPrayerDays, lowPrayerMistakes),
      strongPrayerDays: makeBucket(strongPrayerDays, strongPrayerMistakes),
    },
    timers: {
      stopwatchSessionsCount: stopwatchLogs.length,
      avgFocusedMin,
      longestSessionMin,
      marathonSessionsCount,
      timedTasksCount,
      overTimeTasksCount,
      avgOvershootMin,
      normalSessionDays: makeBucket(normalSessionDays, normalSessionMistakes),
      marathonSessionDays: makeBucket(marathonDays, marathonMistakes),
    },
    scheduleLoad,
    subjectPressure,
    backlog: {
      openCount: openBacklog.length,
      examBoundCount: examBoundBacklogCount,
      overdueCount: overdueBacklogCount,
      totalEstimatedOpenMin: Math.round(totalEstimatedOpenMin),
    },
    questions: {
      activeMissions: questionSummary.activeMissions,
      remainingQuestions: questionSummary.remainingQuestionsCount,
      waitingQuestions: questionSummary.waitingQuestionsCount,
      olderUnfinishedMissions: questionSummary.olderUnfinishedCount,
    },
    dayNotesWithMistakes: dayNotesWithMistakes.slice(0, 10),
    keyFindings,
  };
}

export function formatCrossAppSignalsDigest(signals: CrossAppSignals): string {
  const lines: string[] = [
    `FULL-APP SNAPSHOT (${signals.activeDateKey}):`,
    `- Today score: ${signals.overview.activeOverallScore}% (Study ${signals.overview.activeStudyPct}%) | Archived days: ${signals.overview.archivedDaysCount} (avg ${signals.overview.avgScore}%, avg prayers ${signals.overview.avgPrayers}/5, prayer streak ${signals.overview.currentPrayerStreak}d)`,
    `- Mistakes: ${signals.overview.totalMistakes} total (${signals.overview.unresolvedMistakes} open) | Backlog: ${signals.backlog.openCount} open (${signals.backlog.examBoundCount} exam-bound, ${signals.backlog.overdueCount} overdue, ~${signals.backlog.totalEstimatedOpenMin} min) | Questions: ${signals.questions.activeMissions} active missions (${signals.questions.remainingQuestions} left, ${signals.questions.waitingQuestions} waiting) | Stopwatch logs: ${signals.timers.stopwatchSessionsCount}`,
  ];

  if (signals.keyFindings.length > 0) {
    lines.push('', 'CROSS-APP CONNECTIONS (computed directly from real records):');
    signals.keyFindings.forEach((f) => lines.push(`- ${f}`));
  }

  if (signals.subjectPressure.length > 0) {
    lines.push('', 'SUBJECT PRESSURE RANKING:');
    signals.subjectPressure.slice(0, 6).forEach((s) => {
      lines.push(
        `- ${s.subject}: ${s.mistakesTotal} mistakes (${s.mistakesUnresolved} open), ${s.openBacklogJobs} backlog, ${s.unfinishedQuestions} open Qs, ${s.studyMinutesLogged} min studied`
      );
    });
  }

  if (signals.dayNotesWithMistakes.length > 0) {
    lines.push('', 'DAY NOTES ON DAYS WITH MISTAKES:');
    signals.dayNotesWithMistakes.slice(0, 5).forEach((d) => {
      lines.push(
        `- ${d.dateKey} (score ${d.overallScore}%, ${d.mistakesCount} mistakes): "${d.dayNote}"`
      );
    });
  }

  return lines.join('\n');
}

/* ============================================================================
   DETERMINISTIC READ-ONLY TOOLS FOR LIVE AI FUNCTION CALLING
   ============================================================================ */

export type CoachReadToolName =
  | 'search_mistakes'
  | 'get_day_details'
  | 'get_schedule_overview'
  | 'get_study_and_timers'
  | 'get_backlog_and_questions'
  | 'compare_periods'
  | 'get_cross_app_insights'
  | 'get_saved_summaries';

export interface CoachReadToolDeclaration {
  type: 'function';
  name: CoachReadToolName;
  description: string;
  parameters: Record<string, unknown>;
}

export const COACH_READ_TOOLS: readonly CoachReadToolDeclaration[] = [
  {
    type: 'function',
    name: 'search_mistakes',
    description:
      'Search ALL logged mistakes (no limit) by keyword in English or Arabic, subject, category, date range, or open/unresolved status.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional keyword to match in mistake, lesson, or avoid-repeat note (supports English & Arabic).' },
        subject: { type: 'string', description: 'Optional subject filter, e.g., Physics, Arabic, Chemistry.' },
        category: { type: 'string', description: 'Optional category id or name, e.g., focus, time-management, exam-strategy.' },
        dateFrom: { type: 'string', description: 'Optional start date YYYY-MM-DD.' },
        dateTo: { type: 'string', description: 'Optional end date YYYY-MM-DD.' },
        unresolvedOnly: { type: 'boolean', description: 'If true, return only unresolved mistakes.' },
        limit: { type: 'integer', description: 'Max entries to return (1 to 60, default 25).' },
      },
    },
  },
  {
    type: 'function',
    name: 'get_day_details',
    description:
      'Inspect everything that happened on a specific date (today or archived): overall score, prayers, habits, day note, study tasks with planned vs actual minutes, mistakes, and stopwatch sessions.',
    parameters: {
      type: 'object',
      properties: {
        dateKey: { type: 'string', description: 'Date in YYYY-MM-DD format. Omit to inspect today.' },
      },
    },
  },
  {
    type: 'function',
    name: 'get_schedule_overview',
    description:
      'Get the weekly lesson schedule grouped by day of week (Sunday to Saturday), highlighting overloaded days and how many mistakes happen on each weekday.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function',
    name: 'get_study_and_timers',
    description:
      'Inspect today’s study plan tasks, subtasks, planned vs actual minutes, subject order, bonus task toggle, and stopwatch session statistics (average length, marathon blocks, overshoots).',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function',
    name: 'get_backlog_and_questions',
    description:
      'Inspect open backlog jobs (exam-bound, overdue, estimated minutes, steps left) and unfinished Question Missions (remaining/waiting counts and pending notes).',
    parameters: {
      type: 'object',
      properties: {
        subject: { type: 'string', description: 'Optional subject filter.' },
      },
    },
  },
  {
    type: 'function',
    name: 'compare_periods',
    description:
      'Run exact math comparing two date ranges (Period A vs Period B) on average score, prayers, study completion, and logged mistakes.',
    parameters: {
      type: 'object',
      properties: {
        fromA: { type: 'string', description: 'Period A start date YYYY-MM-DD.' },
        toA: { type: 'string', description: 'Period A end date YYYY-MM-DD.' },
        fromB: { type: 'string', description: 'Period B start date YYYY-MM-DD.' },
        toB: { type: 'string', description: 'Period B end date YYYY-MM-DD.' },
      },
      required: ['fromA', 'toA', 'fromB', 'toB'],
    },
  },
  {
    type: 'function',
    name: 'get_cross_app_insights',
    description:
      'Return pre-computed cross-app correlations connecting mistakes to habits, prayers, marathon sessions, timer overshoots, weekday schedule load, subject pressure, and day notes.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function',
    name: 'get_saved_summaries',
    description:
      'Read all saved Mistake Coach AI summaries, plus which checklist is pinned today and how many items are checked.',
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'integer', description: 'Max summaries to return (1 to 15, default 5).' },
      },
    },
  },
] as const;

const VALID_TOOL_NAMES = new Set<string>(COACH_READ_TOOLS.map((t) => t.name));

export function isValidCoachReadToolName(name: string): name is CoachReadToolName {
  return VALID_TOOL_NAMES.has(name);
}

function summarizePeriod(
  snapshot: RuvoCodexSnapshot,
  from: string,
  to: string
): {
  from: string;
  to: string;
  daysLogged: number;
  avgScore: number;
  avgPrayers: number;
  avgStudyRatePct: number;
  mistakesTotal: number;
  mistakesUnresolved: number;
  mistakesPerDay: number;
} {
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  const records = (snapshot.history?.records ?? []).filter(
    (r) => r.dateKey >= start && r.dateKey <= end
  );

  // Include active day in range if not already in archived records
  const hasActive = records.some((r) => r.dateKey === snapshot.activeDateKey);
  const includeActive =
    !hasActive &&
    snapshot.activeDateKey >= start &&
    snapshot.activeDateKey <= end &&
    Boolean(snapshot.overview?.summary);

  const scores = records.map((r) => r.overallScore);
  const prayers = records.map((r) => r.prayersCompleted);
  const studyRates = records
    .filter((r) => r.studyTotal > 0)
    .map((r) => (r.studyCompleted / r.studyTotal) * 100);

  if (includeActive) {
    scores.push(snapshot.overview.summary.overallScore);
    prayers.push(snapshot.overview.summary.prayersCompleted);
    if (snapshot.overview.summary.studyTotal > 0) {
      studyRates.push(snapshot.overview.summary.studyPct);
    }
  }

  const daysLogged = scores.length;
  const periodMistakes = (snapshot.mistakes?.entries ?? []).filter(
    (m) => m.dateKey >= start && m.dateKey <= end
  );
  const spanDays = Math.max(1, diffDaysBetween(start, end) + 1);

  return {
    from: start,
    to: end,
    daysLogged,
    avgScore: daysLogged > 0 ? round1(scores.reduce((a, b) => a + b, 0) / daysLogged) : 0,
    avgPrayers: daysLogged > 0 ? round1(prayers.reduce((a, b) => a + b, 0) / daysLogged) : 0,
    avgStudyRatePct:
      studyRates.length > 0 ? round1(studyRates.reduce((a, b) => a + b, 0) / studyRates.length) : 0,
    mistakesTotal: periodMistakes.length,
    mistakesUnresolved: periodMistakes.filter((m) => !m.resolved).length,
    mistakesPerDay: round1(periodMistakes.length / (daysLogged > 0 ? daysLogged : spanDays)),
  };
}

export function executeCoachReadTool(
  snapshot: RuvoCodexSnapshot,
  name: string,
  rawArgs: unknown
): Record<string, unknown> {
  const args =
    rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
      ? (rawArgs as Record<string, unknown>)
      : {};

  switch (name) {
    case 'search_mistakes': {
      const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
      const subjFilter = typeof args.subject === 'string' ? args.subject.trim().toLowerCase() : '';
      const catFilter = typeof args.category === 'string' ? args.category.trim().toLowerCase() : '';
      const dateFrom =
        typeof args.dateFrom === 'string' && DATE_KEY_RE.test(args.dateFrom) ? args.dateFrom : '';
      const dateTo =
        typeof args.dateTo === 'string' && DATE_KEY_RE.test(args.dateTo) ? args.dateTo : '';
      const unresolvedOnly = Boolean(args.unresolvedOnly);
      const limit = Math.min(
        60,
        Math.max(1, typeof args.limit === 'number' && Number.isFinite(args.limit) ? Math.floor(args.limit) : 25)
      );

      const all = snapshot.mistakes?.entries ?? [];
      const matched = all.filter((m) => {
        if (unresolvedOnly && m.resolved) return false;
        if (dateFrom && m.dateKey < dateFrom) return false;
        if (dateTo && m.dateKey > dateTo) return false;
        if (subjFilter && !(m.subject ?? '').toLowerCase().includes(subjFilter)) return false;
        if (catFilter) {
          const meta = getMistakeCategoryMeta(m.category);
          if (
            !m.category.toLowerCase().includes(catFilter) &&
            !meta.shortLabel.toLowerCase().includes(catFilter) &&
            !meta.label.toLowerCase().includes(catFilter)
          ) {
            return false;
          }
        }
        if (q) {
          const haystack = [m.mistake, m.lesson, m.avoidRepeat, m.subject]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      });

      const sorted = [...matched].sort(
        (a, b) => b.dateKey.localeCompare(a.dateKey) || b.createdAtMs - a.createdAtMs
      );

      return {
        totalMatched: sorted.length,
        totalInLog: all.length,
        unresolvedMatched: sorted.filter((m) => !m.resolved).length,
        showing: Math.min(limit, sorted.length),
        entries: sorted.slice(0, limit).map((m) => ({
          id: m.id,
          dateKey: m.dateKey,
          category: getMistakeCategoryMeta(m.category).shortLabel,
          subject: m.subject || 'General',
          resolved: Boolean(m.resolved),
          mistake: m.mistake,
          lesson: m.lesson,
          avoidRepeat: m.avoidRepeat,
        })),
      };
    }

    case 'get_day_details': {
      const requested =
        typeof args.dateKey === 'string' && DATE_KEY_RE.test(args.dateKey)
          ? args.dateKey
          : snapshot.activeDateKey;

      const mistakesOnDay = (snapshot.mistakes?.entries ?? [])
        .filter((m) => m.dateKey === requested)
        .map((m) => ({
          category: getMistakeCategoryMeta(m.category).shortLabel,
          subject: m.subject || 'General',
          resolved: Boolean(m.resolved),
          mistake: m.mistake,
          avoidRepeat: m.avoidRepeat,
        }));

      const stopwatchOnDay = (snapshot.stopwatch?.logs ?? [])
        .filter((l) => l.dateKey === requested)
        .map((l) => ({
          subject: l.subject,
          taskTitle: l.taskTitle,
          subtaskTitle: l.subtaskTitle || undefined,
          focusedMin: round1(l.focusedSec / 60),
          action: l.action,
        }));

      if (requested === snapshot.activeDateKey) {
        const summary = snapshot.overview?.summary;
        return {
          dateKey: requested,
          isToday: true,
          dayLabel: snapshot.dayLabel,
          overallScore: summary?.overallScore ?? 0,
          studyPct: summary?.studyPct ?? 0,
          prayersCompleted: summary?.prayersCompleted ?? 0,
          habitsCompleted: summary?.habitsCompleted ?? 0,
          dayNote: snapshot.overview?.dayNote || '',
          tasks: (snapshot.study?.tasks ?? []).map((t) => ({
            title: t.title,
            subject: t.subject || 'General',
            completed: t.completed,
            isBonus: Boolean(t.isBonus),
            plannedMin: t.plannedMinutes ?? null,
            actualMin: round1(getTaskActualMinutes(t)),
            subtasksDone: (t.subtasks ?? []).filter((s) => s.completed).length,
            subtasksTotal: (t.subtasks ?? []).length,
          })),
          mistakes: mistakesOnDay,
          stopwatchSessions: stopwatchOnDay,
        };
      }

      const rec = (snapshot.history?.records ?? []).find((r) => r.dateKey === requested);
      if (!rec) {
        return {
          dateKey: requested,
          found: false,
          message: `No archived day record found for ${requested}.`,
          mistakes: mistakesOnDay,
          stopwatchSessions: stopwatchOnDay,
        };
      }

      const computed = computeDaySummary({
        dayLabel: rec.dayLabel,
        dateKey: rec.dateKey,
        studyTasks: rec.studyTasks ?? [],
        prayers: rec.prayers,
        physicalActivity: { completed: rec.physicalDone, note: rec.physicalNote },
        reviewVideo: { completed: rec.videoDone, note: rec.videoNote },
        socialConnections: {
          talkedFiveFriends: {
            completed: rec.friendsTalkedDone,
            note: rec.friendsTalkedNote,
            count: rec.friendsTalkedCount,
          },
          calledFriend: { completed: rec.friendsCalledDone, note: rec.friendsCalledNote },
        },
        dayNote: rec.dayNote,
      });

      return {
        dateKey: rec.dateKey,
        isToday: false,
        dayLabel: rec.dayLabel,
        overallScore: rec.overallScore,
        studyCompleted: rec.studyCompleted,
        studyTotal: rec.studyTotal,
        studyPct: computed.studyPct,
        prayersCompleted: rec.prayersCompleted,
        habitsCompleted: countRecordHabitsDone(rec),
        physicalDone: rec.physicalDone,
        videoDone: rec.videoDone,
        friendsTalkedDone: rec.friendsTalkedDone,
        friendsCalledDone: rec.friendsCalledDone,
        dayNote: rec.dayNote || '',
        tasks: (rec.studyTasks ?? []).map((t) => ({
          title: t.title,
          subject: t.subject || 'General',
          completed: t.completed,
          isBonus: Boolean(t.isBonus),
          plannedMin: t.plannedMinutes ?? null,
          actualMin: round1(getTaskActualMinutes(t)),
        })),
        mistakes: mistakesOnDay,
        stopwatchSessions: stopwatchOnDay,
      };
    }

    case 'get_schedule_overview': {
      const signals = computeCrossAppSignals(snapshot);
      const events = (snapshot.schedule ?? []).map((ev) => ({
        title: ev.title,
        subject: ev.subject,
        recurrence: ev.recurrence,
        weekday: WEEKDAY_NAMES[ev.dayOfWeek] ?? '',
        dateKey: ev.dateKey ?? null,
        startTime: ev.startTime,
        endTime: ev.endTime ?? null,
        priority: ev.priority,
      }));
      return {
        weekdayLoad: signals.scheduleLoad,
        totalEvents: events.length,
        events: events.slice(0, 50),
      };
    }

    case 'get_study_and_timers': {
      const signals = computeCrossAppSignals(snapshot);
      return {
        activeDateKey: snapshot.activeDateKey,
        studyBreakdown: snapshot.study?.breakdown,
        subtasks: snapshot.study?.subtasks,
        subjectOrder: snapshot.preferences?.studyViewPrefs?.subjectOrder ?? [],
        showBonusTasks: snapshot.preferences?.studyViewPrefs?.showBonusTasks ?? true,
        timerStats: signals.timers,
        todayTasks: (snapshot.study?.tasks ?? []).map((t) => ({
          title: t.title,
          subject: t.subject || 'General',
          completed: t.completed,
          isBonus: Boolean(t.isBonus),
          plannedMin: t.plannedMinutes ?? null,
          actualMin: round1(getTaskActualMinutes(t)),
          subtasks: (t.subtasks ?? []).map((s) => ({
            title: s.title,
            completed: s.completed,
            skipped: Boolean(s.cancelled),
            isBonus: Boolean(s.isBonus),
            plannedMin: s.plannedMinutes ?? null,
            actualMin: s.actualMinutes ?? null,
          })),
        })),
        recentStopwatchLogs: (snapshot.stopwatch?.logs ?? []).slice(0, 20).map((l) => ({
          dateKey: l.dateKey,
          subject: l.subject,
          taskTitle: l.taskTitle,
          subtaskTitle: l.subtaskTitle || undefined,
          focusedMin: round1(l.focusedSec / 60),
          action: l.action,
        })),
      };
    }

    case 'get_backlog_and_questions': {
      const subjFilter = typeof args.subject === 'string' ? args.subject.trim().toLowerCase() : '';
      const openJobs = (snapshot.backlog?.jobs ?? [])
        .filter((j) => j.status !== 'done' && j.status !== 'archived')
        .filter((j) => !subjFilter || j.subject.toLowerCase().includes(subjFilter));

      const activeMissions = (snapshot.questions?.missions ?? [])
        .filter((m) => !isMissionCompleted(m))
        .filter(
          (m) =>
            !subjFilter ||
            (m.waves ?? []).some((w) => w.subject.toLowerCase().includes(subjFilter))
        );

      return {
        openBacklogTotal: openJobs.length,
        backlogJobs: openJobs.slice(0, 30).map((j) => ({
          title: j.title,
          subject: j.subject,
          lessonNumber: j.lessonNumber,
          status: j.status,
          priority: j.priority ?? 'normal',
          targetDateKey: j.targetDateKey ?? null,
          overdue: Boolean(
            j.targetDateKey && DATE_KEY_RE.test(j.targetDateKey) && j.targetDateKey < snapshot.activeDateKey
          ),
          estimatedMin: j.estimatedMinutes ?? null,
          stepsDone: j.steps.filter((s) => s.completed).length,
          stepsTotal: j.steps.length,
        })),
        activeQuestionMissionsTotal: activeMissions.length,
        questionMissions: activeMissions.slice(0, 25).map((m) => ({
          title: m.title,
          dateKey: m.dateKey,
          carriedOverFrom: m.carriedOverFromDateKey ?? null,
          waves: m.waves.map((w) => ({
            subject: w.subject,
            target: w.targetCount,
            sent: w.sentCount,
            answered: w.answeredCount,
            pendingNotes: (w.notes ?? [])
              .filter((n) => n.status !== 'answered')
              .slice(0, 5)
              .map((n) => `${n.status}: ${n.text}`),
          })),
        })),
      };
    }

    case 'compare_periods': {
      const fromA = typeof args.fromA === 'string' && DATE_KEY_RE.test(args.fromA) ? args.fromA : '';
      const toA = typeof args.toA === 'string' && DATE_KEY_RE.test(args.toA) ? args.toA : '';
      const fromB = typeof args.fromB === 'string' && DATE_KEY_RE.test(args.fromB) ? args.fromB : '';
      const toB = typeof args.toB === 'string' && DATE_KEY_RE.test(args.toB) ? args.toB : '';
      if (!fromA || !toA || !fromB || !toB) {
        return { error: 'Provide valid YYYY-MM-DD values for fromA, toA, fromB, and toB.' };
      }
      const periodA = summarizePeriod(snapshot, fromA, toA);
      const periodB = summarizePeriod(snapshot, fromB, toB);
      return {
        periodA,
        periodB,
        deltaBMinusA: {
          avgScore: round1(periodB.avgScore - periodA.avgScore),
          avgPrayers: round1(periodB.avgPrayers - periodA.avgPrayers),
          avgStudyRatePct: round1(periodB.avgStudyRatePct - periodA.avgStudyRatePct),
          mistakesTotal: periodB.mistakesTotal - periodA.mistakesTotal,
          mistakesPerDay: round1(periodB.mistakesPerDay - periodA.mistakesPerDay),
        },
      };
    }

    case 'get_cross_app_insights': {
      return computeCrossAppSignals(snapshot) as unknown as Record<string, unknown>;
    }

    case 'get_saved_summaries': {
      const limit = Math.min(
        15,
        Math.max(1, typeof args.limit === 'number' && Number.isFinite(args.limit) ? Math.floor(args.limit) : 5)
      );
      const summaries = snapshot.mistakeCoach?.summaries ?? [];
      const checklistState = snapshot.mistakeCoach?.checklistState;
      return {
        totalSummaries: summaries.length,
        pinnedSummaryId: snapshot.mistakeCoach?.pinnedSummaryId ?? null,
        checkedTodayCount:
          checklistState?.dateKey === snapshot.activeDateKey
            ? checklistState.checkedIds.length
            : 0,
        summaries: summaries.slice(0, limit).map((s) => ({
          id: s.id,
          title: s.title,
          mode: s.mode ?? 'daily-guard',
          language: s.language ?? 'en',
          dateRangeLabel: s.dateRangeLabel,
          coreInsight: s.coreInsight ?? null,
          trendAssessment: s.trendAssessment ?? null,
          mistakesAnalyzed: s.mistakesAnalyzed,
          unresolvedCount: s.unresolvedCount,
          checklistCount: (s.dailyChecklist ?? []).length,
        })),
      };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
}

/* ============================================================================
   TOOL-LOOP RUNTIME HELPERS (PURE, TESTED)
   ============================================================================ */

export type CoachReasoningDepth = 'fast' | 'deep';

export interface CoachToolTrace {
  name: string;
  label: string;
  detail?: string;
}

export function sanitizeCoachReasoningDepth(raw: unknown): CoachReasoningDepth {
  return raw === 'deep' ? 'deep' : 'fast';
}

const TOOL_LABELS: Record<CoachReadToolName, string> = {
  search_mistakes: 'Searched all mistakes',
  get_day_details: 'Checked day log',
  get_schedule_overview: 'Checked weekly schedule',
  get_study_and_timers: 'Checked study & timers',
  get_backlog_and_questions: 'Checked backlog & questions',
  compare_periods: 'Compared two date ranges',
  get_cross_app_insights: 'Checked cross-app patterns',
  get_saved_summaries: 'Checked saved plans',
};

export function formatToolTraceForUi(name: string, rawArgs: unknown): CoachToolTrace {
  const args =
    rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
      ? (rawArgs as Record<string, unknown>)
      : {};
  const label = isValidCoachReadToolName(name) ? TOOL_LABELS[name] : 'Checked app data';

  let detail = '';
  if (name === 'search_mistakes') {
    const parts: string[] = [];
    if (typeof args.query === 'string' && args.query.trim()) parts.push(`"${args.query.trim().slice(0, 32)}"`);
    if (typeof args.subject === 'string' && args.subject.trim()) parts.push(args.subject.trim().slice(0, 24));
    if (args.unresolvedOnly) parts.push('open only');
    if (typeof args.dateFrom === 'string' && args.dateFrom) parts.push(`from ${args.dateFrom}`);
    detail = parts.join(' · ');
  } else if (name === 'get_day_details') {
    detail =
      typeof args.dateKey === 'string' && DATE_KEY_RE.test(args.dateKey)
        ? args.dateKey
        : 'today';
  } else if (name === 'get_backlog_and_questions') {
    if (typeof args.subject === 'string' && args.subject.trim()) {
      detail = args.subject.trim().slice(0, 24);
    }
  } else if (name === 'compare_periods') {
    if (
      typeof args.fromA === 'string' &&
      typeof args.toA === 'string' &&
      typeof args.fromB === 'string' &&
      typeof args.toB === 'string'
    ) {
      detail = `${args.fromA}..${args.toA} vs ${args.fromB}..${args.toB}`;
    }
  }

  return detail ? { name, label, detail: detail.slice(0, 80) } : { name, label };
}

export function serializeToolResultSafely(
  result: Record<string, unknown>,
  maxChars = 14000
): string {
  const full = JSON.stringify(result);
  if (full.length <= maxChars) return full;

  // Trim any array fields proportionally so JSON stays valid and informative
  const trimmed: Record<string, unknown> = { ...result, truncated: true };
  for (const [key, val] of Object.entries(trimmed)) {
    if (Array.isArray(val) && val.length > 10) {
      trimmed[key] = val.slice(0, Math.max(8, Math.floor(val.length / 2)));
    }
  }
  const second = JSON.stringify(trimmed);
  if (second.length <= maxChars) return second;

  // Hard fallback: keep scalar keys + first 4 items of arrays
  const compact: Record<string, unknown> = { truncated: true };
  for (const [key, val] of Object.entries(result)) {
    if (Array.isArray(val)) compact[key] = val.slice(0, 4);
    else if (typeof val !== 'object' || val === null) compact[key] = val;
  }
  return JSON.stringify(compact).slice(0, maxChars);
}

/**
 * Keeps full mistake log, summaries, active day, schedule, backlog, and questions intact
 * while trimming very old archived days and stopwatch entries if a user has years of logs.
 */
export function buildCompactCoachSnapshot(snapshot: RuvoCodexSnapshot): RuvoCodexSnapshot {
  const records = [...(snapshot.history?.records ?? [])]
    .filter((r) => r && typeof r.dateKey === 'string')
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  const trimmedRecords = records.length > 90 ? records.slice(0, 90) : records;

  const swLogs = [...(snapshot.stopwatch?.logs ?? [])].sort(
    (a, b) => (b.recordedAtMs || 0) - (a.recordedAtMs || 0)
  );
  const trimmedLogs = swLogs.length > 120 ? swLogs.slice(0, 120) : swLogs;

  const isMissionComplete = (m: RuvoCodexSnapshot['questions']['missions'][number]) =>
    m.waves.length > 0 && m.waves.every((w) => w.answeredCount >= w.targetCount);
  const questionMissions = [...(snapshot.questions?.missions ?? [])].sort((a, b) => {
    const aDone = isMissionComplete(a) ? 1 : 0;
    const bDone = isMissionComplete(b) ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    const dateCmp = String(b.dateKey ?? '').localeCompare(String(a.dateKey ?? ''));
    if (dateCmp !== 0) return dateCmp;
    return (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0);
  });
  const trimmedMissions = questionMissions.length > 60 ? questionMissions.slice(0, 60) : questionMissions;

  return {
    ...snapshot,
    history: {
      ...snapshot.history,
      records: trimmedRecords,
    },
    stopwatch: snapshot.stopwatch
      ? {
          ...snapshot.stopwatch,
          logs: trimmedLogs,
        }
      : snapshot.stopwatch,
    questions: snapshot.questions
      ? {
          ...snapshot.questions,
          missions: trimmedMissions,
        }
      : snapshot.questions,
  };
}

