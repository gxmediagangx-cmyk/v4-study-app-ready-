import type { ClientClockContext } from './coach-clock-and-balance.ts';
import type { CoachMemory } from './coach-memory.ts';
import type { RuvoCodexSnapshot } from './daily-tracker.ts';
import { getMistakeCategoryMeta, type MistakeEntry } from './mistakes-domain.ts';
import { isMissionCompleted } from './question-missions.ts';
import { computeDaySummary } from './tracker-core.ts';
import {
  WEEKDAY_NAMES,
  type DailyRecord,
  type StudyTask,
  type WeeklyScheduleDateOverride,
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

export interface RecentDayNoteEntry {
  dateKey: string;
  isToday: boolean;
  dayLabel: string;
  overallScore: number;
  mistakesCount: number;
  unresolvedMistakesCount: number;
  dayNote: string;
  totalChars: number;
}

export interface ScheduleEventDigestItem {
  id: string;
  title: string;
  subject: string;
  recurrence: 'weekly' | 'once';
  dayOfWeek: number;
  weekday: string;
  dateKey: string | null;
  startTime: string;
  endTime: string | null;
  priority: string;
  note: string | null;
  overrides: Record<string, WeeklyScheduleDateOverride> | null;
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
  scheduleEvents: ScheduleEventDigestItem[];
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
  recentDayNotes: RecentDayNoteEntry[];
  totalDayNotesCount: number;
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
  const allDayNotes: RecentDayNoteEntry[] = [];

  for (const rec of records) {
    if (!rec.dateKey || seenDates.has(rec.dateKey)) continue;
    seenDates.add(rec.dateKey);
    const dayMistakes = mistakesByDate.get(rec.dateKey) ?? [];
    const mCount = dayMistakes.length;
    const unresolvedCount = dayMistakes.filter((m) => !m.resolved).length;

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
    if (note) {
      allDayNotes.push({
        dateKey: rec.dateKey,
        isToday: false,
        dayLabel: rec.dayLabel || rec.dateKey,
        overallScore: rec.overallScore,
        mistakesCount: mCount,
        unresolvedMistakesCount: unresolvedCount,
        dayNote: note.slice(0, 4000),
        totalChars: note.length,
      });
      if (mCount > 0) {
        dayNotesWithMistakes.push({
          dateKey: rec.dateKey,
          dayLabel: rec.dayLabel || rec.dateKey,
          overallScore: rec.overallScore,
          mistakesCount: mCount,
          unresolvedMistakesCount: unresolvedCount,
          dayNote: note.slice(0, 4000),
        });
      }
    }
  }

  // Include active day note regardless of whether mistakes were logged today.
  const activeDayMistakes = mistakesByDate.get(activeDateKey) ?? [];
  const activeNote = (snapshot.overview?.dayNote ?? '').trim();
  if (activeNote && !seenDates.has(activeDateKey)) {
    const activeUnresolved = activeDayMistakes.filter((m) => !m.resolved).length;
    allDayNotes.push({
      dateKey: activeDateKey,
      isToday: true,
      dayLabel: snapshot.dayLabel || activeDateKey,
      overallScore: snapshot.overview?.summary?.overallScore ?? 0,
      mistakesCount: activeDayMistakes.length,
      unresolvedMistakesCount: activeUnresolved,
      dayNote: activeNote.slice(0, 4000),
      totalChars: activeNote.length,
    });
    if (activeDayMistakes.length > 0) {
      dayNotesWithMistakes.push({
        dateKey: activeDateKey,
        dayLabel: snapshot.dayLabel || activeDateKey,
        overallScore: snapshot.overview?.summary?.overallScore ?? 0,
        mistakesCount: activeDayMistakes.length,
        unresolvedMistakesCount: activeUnresolved,
        dayNote: activeNote.slice(0, 4000),
      });
    }
  }

  allDayNotes.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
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

  const scheduleEvents: ScheduleEventDigestItem[] = schedule
    .map((ev) => {
      const overrideKeys = ev.overrides ? Object.keys(ev.overrides) : [];
      const cleanNote = (ev.note ?? '').replace(/\s+/g, ' ').trim();
      return {
        id: ev.id,
        title: ev.title,
        subject: normalizeSubjectKey(ev.subject),
        recurrence: ev.recurrence,
        dayOfWeek: ev.dayOfWeek,
        weekday: WEEKDAY_NAMES[ev.dayOfWeek] ?? '',
        dateKey: ev.dateKey ?? null,
        startTime: ev.startTime,
        endTime: ev.endTime ?? null,
        priority: ev.priority,
        note: cleanNote || null,
        overrides: overrideKeys.length > 0 ? ev.overrides ?? null : null,
      };
    })
    .sort((a, b) => {
      if (a.recurrence !== b.recurrence) return a.recurrence === 'weekly' ? -1 : 1;
      if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
      return a.startTime.localeCompare(b.startTime);
    });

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
    scheduleEvents,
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
    dayNotesWithMistakes: dayNotesWithMistakes.slice(0, 25),
    recentDayNotes: allDayNotes.slice(0, 60),
    totalDayNotesCount: allDayNotes.length,
    keyFindings,
  };
}

function formatScheduleOverridesBrief(
  overrides: Record<string, WeeklyScheduleDateOverride> | null,
  activeDateKey: string
): string {
  if (!overrides) return '';
  const entries = Object.entries(overrides)
    .filter(([dk]) => !activeDateKey || dk >= activeDateKey)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 5);
  if (entries.length === 0) return '';
  const parts = entries.map(([dk, ov]) => {
    if (ov.cancelled) return `${dk} cancelled`;
    if (ov.startTime) {
      return `${dk} moved to ${ov.startTime}${ov.endTime ? `-${ov.endTime}` : ''}`;
    }
    return '';
  }).filter(Boolean);
  return parts.length > 0 ? ` [overrides: ${parts.join(', ')}]` : '';
}

export function formatCrossAppSignalsDigest(signals: CrossAppSignals): string {
  const lines: string[] = [
    `FULL-APP SNAPSHOT (${signals.activeDateKey}):`,
    `- Today score: ${signals.overview.activeOverallScore}% (Study ${signals.overview.activeStudyPct}%) | Archived days: ${signals.overview.archivedDaysCount} (avg ${signals.overview.avgScore}%, avg prayers ${signals.overview.avgPrayers}/5, prayer streak ${signals.overview.currentPrayerStreak}d)`,
    `- Mistakes: ${signals.overview.totalMistakes} total (${signals.overview.unresolvedMistakes} open) | Daily notes: ${signals.totalDayNotesCount} saved | Schedule entries: ${signals.scheduleEvents.length} | Backlog: ${signals.backlog.openCount} open (${signals.backlog.examBoundCount} exam-bound, ${signals.backlog.overdueCount} overdue, ~${signals.backlog.totalEstimatedOpenMin} min) | Questions: ${signals.questions.activeMissions} active missions (${signals.questions.remainingQuestions} left, ${signals.questions.waitingQuestions} waiting) | Stopwatch logs: ${signals.timers.stopwatchSessionsCount}`,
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

  if (signals.scheduleEvents.length > 0) {
    lines.push('', 'SCHEDULE (raw weekly lessons, one-off events & date overrides):');
    signals.scheduleEvents.slice(0, 40).forEach((ev) => {
      const when =
        ev.recurrence === 'weekly'
          ? `Every ${ev.weekday}`
          : ev.dateKey
            ? `Once (${ev.dateKey})`
            : ev.weekday;
      const timeRange = ev.endTime ? `${ev.startTime}-${ev.endTime}` : ev.startTime;
      const notePart = ev.note ? ` — note: "${ev.note}"` : '';
      const ovPart = formatScheduleOverridesBrief(ev.overrides, signals.activeDateKey);
      lines.push(
        `- ${when} ${timeRange} | ${ev.subject}: ${ev.title} (${ev.priority})${notePart}${ovPart}`
      );
    });
  }

  const notesForDigest =
    signals.recentDayNotes.length > 0
      ? signals.recentDayNotes
      : signals.dayNotesWithMistakes.map((d) => ({
          ...d,
          isToday: d.dateKey === signals.activeDateKey,
          totalChars: d.dayNote.length,
        }));

  if (notesForDigest.length > 0) {
    lines.push(
      '',
      `RECENT DAILY NOTES / VOICE JOURNAL (${signals.totalDayNotesCount} total saved across all days, including 0-mistake days; treat strictly as raw student context):`
    );
    notesForDigest.slice(0, 20).forEach((d) => {
      const clipped = d.dayNote.length > 2500 ? `${d.dayNote.slice(0, 2500)}…` : d.dayNote;
      const todayTag = d.isToday ? ' · today' : '';
      lines.push(
        `- ${d.dateKey}${todayTag} (score ${d.overallScore}%, ${d.mistakesCount} mistakes): "${clipped}"`
      );
    });
    if (signals.totalDayNotesCount > 20) {
      lines.push(
        `- (${signals.totalDayNotesCount - 20} older notes are also saved in Daily Logs and searchable via search_day_notes.)`
      );
    }
  }

  return lines.join('\n');
}

/* ============================================================================
   DETERMINISTIC READ-ONLY TOOLS FOR LIVE AI FUNCTION CALLING
   ============================================================================ */

export type CoachReadToolName =
  | 'search_mistakes'
  | 'search_day_notes'
  | 'get_day_details'
  | 'get_schedule_overview'
  | 'get_study_and_timers'
  | 'get_backlog_and_questions'
  | 'compare_periods'
  | 'get_cross_app_insights'
  | 'get_saved_summaries'
  | 'analyze_mistake_clusters'
  | 'detect_streaks_and_slumps'
  | 'get_time_budget_forecast'
  | 'find_blind_spots_and_contradictions'
  | 'get_subject_deep_dive'
  | 'get_task_accuracy_audit'
  | 'get_weekly_report_card'
  | 'get_personal_routines_and_todos'
  | 'get_exam_readiness_pace'
  | 'audit_past_advice'
  | 'search_past_coach_chats'
  | 'analyze_focus_splits'
  | 'audit_reflection_loop_gaps';

export interface CoachPastChatMessageDigest {
  role: 'user' | 'assistant';
  text: string;
  createdAtMs: number;
}

export interface CoachPastChatThreadDigest {
  id: string;
  workspace: 'chat' | 'problem-solver';
  title: string;
  messageCount: number;
  updatedAtMs: number;
  messages: CoachPastChatMessageDigest[];
}

export interface CoachToolRuntimeContext {
  memory?: CoachMemory | null;
  clientClock?: ClientClockContext | null;
  pastThreads?: CoachPastChatThreadDigest[] | null;
}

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
    name: 'search_day_notes',
    description:
      'Search and read Daily Notes / Voice Journal entries across today and archived Daily Logs (including 0-mistake days) by keyword in English or Arabic or by date range.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Optional keyword to match inside Daily Notes (supports English & Arabic).',
        },
        dateFrom: { type: 'string', description: 'Optional start date YYYY-MM-DD.' },
        dateTo: { type: 'string', description: 'Optional end date YYYY-MM-DD.' },
        limit: { type: 'integer', description: 'Max notes to return (1 to 40, default 15).' },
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
      'Get the full schedule (weekly recurring lessons, one-off events, event notes, date overrides such as cancelled/moved classes, and today’s resolved occurrences) plus weekday load and mistake counts.',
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
  {
    type: 'function',
    name: 'analyze_mistake_clusters',
    description:
      'Cluster ALL mistakes across subjects, categories, and English/Arabic wording into recurring problem loops with exact counts, distinct days, resolution rates, repeat-after-note flags, and recency.',
    parameters: {
      type: 'object',
      properties: {
        subject: { type: 'string', description: 'Optional subject filter.' },
        unresolvedOnly: { type: 'boolean', description: 'If true, cluster only unresolved mistakes.' },
        minCount: { type: 'integer', description: 'Minimum cluster size to return (1 to 5, default 1).' },
      },
    },
  },
  {
    type: 'function',
    name: 'detect_streaks_and_slumps',
    description:
      'Analyze chronological daily logs to compute best/current streaks, score volatility, recovery speed after slump days, and warning signals appearing 1–2 days before low-score days.',
    parameters: {
      type: 'object',
      properties: {
        lookbackDays: { type: 'integer', description: 'Number of most recent logged days to scan (7 to 365, default 60).' },
      },
    },
  },
  {
    type: 'function',
    name: 'get_time_budget_forecast',
    description:
      'Calculate realistic remaining capacity today by comparing time left until bedtime against today’s remaining schedule events, unfinished planned tasks, and exam-bound/overdue backlog.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function',
    name: 'find_blind_spots_and_contradictions',
    description:
      'Detect gaps between stated intentions and actual execution: broken promises past due, subjects getting heavy study time with rising open mistakes, exam-bound subjects getting zero study time, and repeat-after-note patterns.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function',
    name: 'get_subject_deep_dive',
    description:
      'Build a complete single-subject dossier combining mistakes timeline, unresolved ratio, repeat-after-note count, open backlog, unanswered questions, study minutes, scheduled lessons, and matching Daily Notes.',
    parameters: {
      type: 'object',
      properties: {
        subject: { type: 'string', description: 'Subject name (English or Arabic), e.g., Physics, Chemistry, Arabic.' },
      },
      required: ['subject'],
    },
  },
  {
    type: 'function',
    name: 'get_task_accuracy_audit',
    description:
      'Compare planned vs. actual focused minutes across today and archived task trees (up to 90 days) to measure estimation bias per subject and recommend realistic time buffer multipliers.',
    parameters: {
      type: 'object',
      properties: {
        subject: { type: 'string', description: 'Optional subject filter.' },
      },
    },
  },
  {
    type: 'function',
    name: 'get_weekly_report_card',
    description:
      'Generate an exact executive scorecard comparing the last 7 days vs. the prior 7 days vs. the last 30 days across score, study completion, prayers, habits, focus hours, mistakes logged/resolved, and peak/slump weekdays.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function',
    name: 'get_personal_routines_and_todos',
    description:
      'Inspect Personal Routines & To-Do items (daily recurring routines vs. one-off errands, priorities, timed blocks, notes, and completion stats) so plans account for non-study commitments too.',
    parameters: {
      type: 'object',
      properties: {
        openOnly: { type: 'boolean', description: 'If true, return only unchecked items.' },
      },
    },
  },
  {
    type: 'function',
    name: 'get_exam_readiness_pace',
    description:
      'Combine saved upcoming exam dates from Coach Memory with open/exam-bound backlog minutes, unanswered teacher questions, and unresolved mistakes per subject to calculate realistic daily minutes needed before each exam.',
    parameters: {
      type: 'object',
      properties: {
        subject: { type: 'string', description: 'Optional subject filter (English or Arabic).' },
      },
    },
  },
  {
    type: 'function',
    name: 'audit_past_advice',
    description:
      'Evaluate what actually worked vs. what stalled: compares Coach Memory rules/promises, saved Mistake Coach plans, and subject-aware avoid-repeat notes against subsequent mistake rates and resolution outcomes.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function',
    name: 'search_past_coach_chats',
    description:
      'Search previous saved Coach Chat and Problem Solver conversations (English or Arabic) to recall prior decisions, trade-offs, plans, or advice.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional keyword to match in thread titles or messages (English or Arabic).' },
        workspace: {
          type: 'string',
          enum: ['all', 'chat', 'problem-solver'],
          description: 'Filter by workspace (default all).',
        },
        limit: { type: 'integer', description: 'Max threads to return (1 to 15, default 6).' },
      },
    },
  },
  {
    type: 'function',
    name: 'analyze_focus_splits',
    description:
      'Analyze recorded stopwatch/task focus splits across active day, archived days, and stopwatch logs to detect opening-to-late split decay, micro-split fragmentation (< 5 min), and subject split rhythm.',
    parameters: {
      type: 'object',
      properties: {
        subject: { type: 'string', description: 'Optional subject filter (case-insensitive).' },
        minSplits: {
          type: 'integer',
          description: 'Minimum number of splits per session to include (2 to 10, default 2).',
        },
      },
    },
  },
  {
    type: 'function',
    name: 'audit_reflection_loop_gaps',
    description:
      'Audit every mistake entry’s 3-part reflection loop (mistake -> lesson -> avoidRepeat) to find missing lessons/rules, vague rules lacking concrete triggers or numbers (English & Arabic), and rules broken by later mistakes.',
    parameters: {
      type: 'object',
      properties: {
        subject: { type: 'string', description: 'Optional subject filter (case-insensitive).' },
        unresolvedOnly: {
          type: 'boolean',
          description: 'When true, only audit unresolved mistakes (default false).',
        },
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

function shiftDateKey(dateKey: string, deltaDays: number): string {
  if (!DATE_KEY_RE.test(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function parseTimeToMinutes(raw: string | undefined | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(raw.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

const CLUSTER_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'was', 'were', 'not', 'but',
  'when', 'then', 'into', 'out', 'all', 'too', 'very', 'just', 'like', 'after', 'before',
  'again', 'did', 'got', 'had', 'its', 'are', 'you', 'your', 'my', 'our', 'about', 'over',
  'في', 'من', 'على', 'الى', 'إلى', 'عن', 'مع', 'كان', 'كنت', 'اللي', 'ده', 'دي', 'بس', 'مش',
  'ولا', 'او', 'أو', 'كل', 'بعد', 'قبل', 'لما', 'عشان', 'علشان', 'تاني', 'انا', 'أنا', 'هو', 'هي',
]);

function extractMeaningfulTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !CLUSTER_STOPWORDS.has(w));
}

function tokenizeMistakeForClustering(m: MistakeEntry): Set<string> {
  const combined = `${m.mistake ?? ''} ${m.lesson ?? ''} ${m.avoidRepeat ?? ''}`;
  const raw = extractMeaningfulTokens(combined);
  // Map common Arabic/English study synonyms to shared canonical keys so bilingual repeats merge.
  const out = new Set<string>();
  for (const tok of raw) {
    if (/phone|mobile|instagram|tiktok|youtube|scroll|reels|social|موبايل|تليفون|فون|ريلز|يوتيوب|انستا|تيك|سوشيال/.test(tok)) {
      out.add('phone_distraction');
    } else if (/late|delay|procrast|start|متاخر|متأخر|أجلت|تأجيل|بدأت/.test(tok)) {
      out.add('late_start');
    } else if (/rush|hurry|fast|careless|سريع|تسرع|متسرع|استعجال/.test(tok)) {
      out.add('rushing');
    } else if (/sleep|tired|exhaust|fatigue|drain|نوم|تعب|تعبان|نعس|إرهاق|مرهق/.test(tok)) {
      out.add('fatigue_sleep');
    } else if (/plan|schedule|overplan|خطه|خطة|جدول/.test(tok)) {
      out.add('planning_slip');
    } else if (/focus|distract|concentr|تركيز|تشتت|سرح/.test(tok)) {
      out.add('focus_drift');
    } else if (/solution|answer|peek|hint|حل|اجابه|إجابة/.test(tok)) {
      out.add('peeked_solution');
    } else {
      out.add(tok);
    }
  }
  return out;
}

export function executeCoachReadTool(
  snapshot: RuvoCodexSnapshot,
  name: string,
  rawArgs: unknown,
  context?: CoachToolRuntimeContext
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

    case 'search_day_notes': {
      const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
      const dateFrom =
        typeof args.dateFrom === 'string' && DATE_KEY_RE.test(args.dateFrom) ? args.dateFrom : '';
      const dateTo =
        typeof args.dateTo === 'string' && DATE_KEY_RE.test(args.dateTo) ? args.dateTo : '';
      const limit = Math.min(
        60,
        Math.max(1, typeof args.limit === 'number' && Number.isFinite(args.limit) ? Math.floor(args.limit) : 25)
      );

      const mistakesCountByDate = new Map<string, number>();
      for (const m of snapshot.mistakes?.entries ?? []) {
        if (!m.dateKey) continue;
        mistakesCountByDate.set(m.dateKey, (mistakesCountByDate.get(m.dateKey) ?? 0) + 1);
      }

      const pool: {
        dateKey: string;
        isToday: boolean;
        dayLabel: string;
        overallScore: number;
        prayersCompleted: number;
        studyCompleted: number;
        studyTotal: number;
        mistakesCount: number;
        dayNote: string;
      }[] = [];
      const seen = new Set<string>();

      const activeNote = (snapshot.overview?.dayNote ?? '').trim();
      if (activeNote && snapshot.activeDateKey) {
        seen.add(snapshot.activeDateKey);
        const s = snapshot.overview?.summary;
        pool.push({
          dateKey: snapshot.activeDateKey,
          isToday: true,
          dayLabel: snapshot.dayLabel || snapshot.activeDateKey,
          overallScore: s?.overallScore ?? 0,
          prayersCompleted: s?.prayersCompleted ?? 0,
          studyCompleted: s?.studyCompleted ?? 0,
          studyTotal: s?.studyTotal ?? 0,
          mistakesCount: mistakesCountByDate.get(snapshot.activeDateKey) ?? 0,
          dayNote: activeNote.slice(0, 20000),
        });
      }

      for (const rec of snapshot.history?.records ?? []) {
        if (!rec.dateKey || seen.has(rec.dateKey)) continue;
        const note = (rec.dayNote ?? '').trim();
        if (!note) continue;
        seen.add(rec.dateKey);
        pool.push({
          dateKey: rec.dateKey,
          isToday: false,
          dayLabel: rec.dayLabel || rec.dateKey,
          overallScore: rec.overallScore,
          prayersCompleted: rec.prayersCompleted,
          studyCompleted: rec.studyCompleted,
          studyTotal: rec.studyTotal,
          mistakesCount: mistakesCountByDate.get(rec.dateKey) ?? 0,
          dayNote: note.slice(0, 20000),
        });
      }

      const matched = pool
        .filter((entry) => {
          if (dateFrom && entry.dateKey < dateFrom) return false;
          if (dateTo && entry.dateKey > dateTo) return false;
          if (q && !`${entry.dayNote} ${entry.dayLabel} ${entry.dateKey}`.toLowerCase().includes(q)) {
            return false;
          }
          return true;
        })
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey));

      return {
        totalNotesInLog: pool.length,
        totalMatched: matched.length,
        showing: Math.min(limit, matched.length),
        entries: matched.slice(0, limit),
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
      const todayDow = getWeekdayFromDateKey(snapshot.activeDateKey);
      const todayOccurrences = (snapshot.schedule ?? [])
        .filter((ev) => {
          if (ev.recurrence === 'once') return ev.dateKey === snapshot.activeDateKey;
          return todayDow !== null && ev.dayOfWeek === todayDow;
        })
        .map((ev) => {
          const ov = ev.overrides?.[snapshot.activeDateKey];
          return {
            id: ev.id,
            title: ev.title,
            subject: ev.subject,
            startTime: ov?.startTime ?? ev.startTime,
            endTime: ov?.endTime ?? ev.endTime ?? null,
            priority: ev.priority,
            note: (ev.note ?? '').trim() || null,
            cancelledToday: Boolean(ov?.cancelled),
            movedToday: Boolean(!ov?.cancelled && ov?.startTime),
          };
        })
        .sort((a, b) => a.startTime.localeCompare(b.startTime));

      return {
        activeDateKey: snapshot.activeDateKey,
        weekdayLoad: signals.scheduleLoad,
        todayOccurrences,
        totalEvents: signals.scheduleEvents.length,
        events: signals.scheduleEvents.slice(0, 100),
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
        ...(openJobs.length === 0
          ? {
              externalPaperBacklogNote:
                'No open jobs in the in-app Backlog tab. The student usually tracks real backlog on external paper — do NOT assume nothing is overdue.',
            }
          : {}),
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

    case 'analyze_mistake_clusters': {
      const subjFilter = typeof args.subject === 'string' ? args.subject.trim().toLowerCase() : '';
      const unresolvedOnly = Boolean(args.unresolvedOnly);
      const minCount = Math.min(
        5,
        Math.max(1, typeof args.minCount === 'number' && Number.isFinite(args.minCount) ? Math.floor(args.minCount) : 1)
      );
      const filtered = (snapshot.mistakes?.entries ?? []).filter((m) => {
        if (unresolvedOnly && m.resolved) return false;
        if (subjFilter && !(m.subject ?? '').toLowerCase().includes(subjFilter)) return false;
        return true;
      });

      interface ClusterBucket {
        key: string;
        category: string;
        entries: MistakeEntry[];
        tokenCounts: Map<string, number>;
      }
      const buckets = new Map<string, ClusterBucket>();
      for (const m of filtered) {
        const tokens = tokenizeMistakeForClustering(m);
        const primaryCue = [
          'phone_distraction',
          'late_start',
          'rushing',
          'fatigue_sleep',
          'planning_slip',
          'focus_drift',
          'peeked_solution',
        ].find((t) => tokens.has(t));
        const clusterKey = primaryCue ? `cue:${primaryCue}` : `cat:${m.category}`;
        let bucket = buckets.get(clusterKey);
        if (!bucket) {
          bucket = {
            key: clusterKey,
            category: getMistakeCategoryMeta(m.category).shortLabel,
            entries: [],
            tokenCounts: new Map<string, number>(),
          };
          buckets.set(clusterKey, bucket);
        }
        bucket.entries.push(m);
        for (const tok of tokens) {
          bucket.tokenCounts.set(tok, (bucket.tokenCounts.get(tok) ?? 0) + 1);
        }
      }

      const sevenDaysAgo = shiftDateKey(snapshot.activeDateKey, -6);
      const clusters = Array.from(buckets.values())
        .filter((b) => b.entries.length >= minCount)
        .map((b) => {
          const sorted = [...b.entries].sort((a, b2) => a.dateKey.localeCompare(b2.dateKey));
          const distinctDates = Array.from(new Set(sorted.map((e) => e.dateKey)));
          const unresolved = sorted.filter((e) => !e.resolved).length;
          const recent7d = sorted.filter((e) => e.dateKey >= sevenDaysAgo).length;
          const firstWithAvoidIdx = sorted.findIndex((e) => Boolean((e.avoidRepeat ?? '').trim()));
          const repeatAfterNote =
            firstWithAvoidIdx !== -1 &&
            sorted.slice(firstWithAvoidIdx + 1).some((e) => e.dateKey > sorted[firstWithAvoidIdx].dateKey);
          const subjects = Array.from(new Set(sorted.map((e) => normalizeSubjectKey(e.subject))));
          const topKeywords = Array.from(b.tokenCounts.entries())
            .sort((a, b2) => b2[1] - a[1])
            .slice(0, 5)
            .map(([k]) => k);
          return {
            clusterKey: b.key,
            primaryCategory: b.category,
            count: sorted.length,
            unresolvedCount: unresolved,
            resolutionRatePct: Math.round(((sorted.length - unresolved) / sorted.length) * 100),
            distinctDays: distinctDates.length,
            recent7dCount: recent7d,
            repeatAfterNote,
            firstSeenDate: distinctDates[0] ?? null,
            lastSeenDate: distinctDates[distinctDates.length - 1] ?? null,
            subjects,
            topKeywords,
            sampleMistakes: sorted.slice(-3).map((e) => ({
              dateKey: e.dateKey,
              subject: normalizeSubjectKey(e.subject),
              resolved: Boolean(e.resolved),
              mistake: (e.mistake ?? '').slice(0, 180),
              avoidRepeat: (e.avoidRepeat ?? '').slice(0, 140),
            })),
          };
        })
        .sort(
          (a, b) =>
            Number(b.repeatAfterNote) - Number(a.repeatAfterNote) ||
            b.recent7dCount - a.recent7dCount ||
            b.unresolvedCount - a.unresolvedCount ||
            b.count - a.count
        );

      return {
        totalMistakesScanned: filtered.length,
        totalClusters: clusters.length,
        repeatAfterNoteClusters: clusters.filter((c) => c.repeatAfterNote).length,
        clusters: clusters.slice(0, 20),
      };
    }

    case 'detect_streaks_and_slumps': {
      const lookbackDays = Math.min(
        365,
        Math.max(7, typeof args.lookbackDays === 'number' && Number.isFinite(args.lookbackDays) ? Math.floor(args.lookbackDays) : 60)
      );
      const records = [...(snapshot.history?.records ?? [])]
        .filter((r) => r && DATE_KEY_RE.test(r.dateKey))
        .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
      const slice = records.slice(-lookbackDays);
      if (slice.length === 0) {
        return { daysAnalyzed: 0, message: 'No archived daily logs available yet for streak/slump analysis.' };
      }

      const mistakesByDate = new Map<string, number>();
      for (const m of snapshot.mistakes?.entries ?? []) {
        if (!m.dateKey) continue;
        mistakesByDate.set(m.dateKey, (mistakesByDate.get(m.dateKey) ?? 0) + 1);
      }

      const scores = slice.map((r) => r.overallScore);
      const avgScore = scores.reduce((a, b) => a + b, 0) / scores.length;
      const variance = scores.reduce((sum, s) => sum + (s - avgScore) ** 2, 0) / scores.length;
      const scoreStdDev = round1(Math.sqrt(variance));

      let bestStrongStreak = 0;
      let runStrong = 0;
      let bestPrayerStreak = 0;
      let runPrayer = 0;
      let slumpDays = 0;
      const recoveryGaps: number[] = [];
      let inSlumpIdx: number | null = null;

      let preSlumpLowPrayer = 0;
      let preSlumpLowHabit = 0;
      let preSlumpSamples = 0;
      let preSlumpHighMistakes = 0;

      const slumpDates: Array<{ dateKey: string; score: number; prayers: number; habits: number; mistakes: number }> = [];

      for (let i = 0; i < slice.length; i++) {
        const rec = slice[i];
        const isStrong = rec.overallScore >= 70;
        const isSlump = rec.overallScore < 50;
        const isPrayerFull = rec.prayersCompleted >= 5;

        if (isStrong) {
          runStrong += 1;
          bestStrongStreak = Math.max(bestStrongStreak, runStrong);
          if (inSlumpIdx !== null) {
            recoveryGaps.push(i - inSlumpIdx);
            inSlumpIdx = null;
          }
        } else {
          runStrong = 0;
        }

        if (isPrayerFull) {
          runPrayer += 1;
          bestPrayerStreak = Math.max(bestPrayerStreak, runPrayer);
        } else {
          runPrayer = 0;
        }

        if (isSlump) {
          slumpDays += 1;
          if (inSlumpIdx === null) inSlumpIdx = i;
          slumpDates.push({
            dateKey: rec.dateKey,
            score: rec.overallScore,
            prayers: rec.prayersCompleted,
            habits: countRecordHabitsDone(rec),
            mistakes: mistakesByDate.get(rec.dateKey) ?? 0,
          });
          if (i > 0) {
            const prev = slice[i - 1];
            preSlumpSamples += 1;
            if (prev.prayersCompleted < 4) preSlumpLowPrayer += 1;
            if (countRecordHabitsDone(prev) < 2) preSlumpLowHabit += 1;
            if ((mistakesByDate.get(prev.dateKey) ?? 0) >= 2) preSlumpHighMistakes += 1;
          }
        }
      }

      const currentStrongStreak = runStrong;
      const currentPrayerStreak = runPrayer;
      const avgRecoveryDays =
        recoveryGaps.length > 0
          ? round1(recoveryGaps.reduce((a, b) => a + b, 0) / recoveryGaps.length)
          : null;

      return {
        daysAnalyzed: slice.length,
        dateRange: `${slice[0].dateKey} to ${slice[slice.length - 1].dateKey}`,
        avgScore: round1(avgScore),
        scoreVolatilityStdDev: scoreStdDev,
        bestStrongStreak70Plus: bestStrongStreak,
        currentStrongStreak70Plus: currentStrongStreak,
        bestFullPrayerStreak: bestPrayerStreak,
        currentFullPrayerStreak: currentPrayerStreak,
        slumpDaysBelow50: slumpDays,
        avgDaysToRecoverFromSlump: avgRecoveryDays,
        preSlumpWarnings:
          preSlumpSamples > 0
            ? {
                daysCheckedBeforeSlump: preSlumpSamples,
                lowPrayerDayBeforePct: Math.round((preSlumpLowPrayer / preSlumpSamples) * 100),
                lowHabitDayBeforePct: Math.round((preSlumpLowHabit / preSlumpSamples) * 100),
                heavyMistakeDayBeforePct: Math.round((preSlumpHighMistakes / preSlumpSamples) * 100),
              }
            : null,
        recentSlumpDays: slumpDates.slice(-8),
      };
    }

    case 'get_time_budget_forecast': {
      const clock = context?.clientClock ?? null;
      const bedtime = clock?.targetBedtime ?? context?.memory?.targetBedtime ?? null;
      const hoursLeft =
        clock && typeof clock.hoursUntilBedtime === 'number'
          ? clock.hoursUntilBedtime
          : clock?.hoursLeftToday ?? null;
      const availableMinutes = hoursLeft !== null ? Math.round(hoursLeft * 60) : null;
      const nowMinutes = parseTimeToMinutes(clock?.time24);

      const todayDow = getWeekdayFromDateKey(snapshot.activeDateKey);
      const remainingScheduleEvents = (snapshot.schedule ?? [])
        .filter((ev) => {
          if (ev.recurrence === 'once') return ev.dateKey === snapshot.activeDateKey;
          return todayDow !== null && ev.dayOfWeek === todayDow;
        })
        .map((ev) => {
          const ov = ev.overrides?.[snapshot.activeDateKey];
          const startTime = ov?.startTime ?? ev.startTime;
          const endTime = ov?.endTime ?? ev.endTime ?? null;
          const startMin = parseTimeToMinutes(startTime);
          const endMin = parseTimeToMinutes(endTime);
          const durationMin =
            startMin !== null && endMin !== null && endMin > startMin ? endMin - startMin : 60;
          const alreadyEnded =
            nowMinutes !== null && endMin !== null ? endMin <= nowMinutes : false;
          return {
            title: ev.title,
            subject: normalizeSubjectKey(ev.subject),
            startTime,
            endTime,
            durationMin,
            cancelled: Boolean(ov?.cancelled),
            alreadyEnded,
          };
        })
        .filter((ev) => !ev.cancelled && !ev.alreadyEnded)
        .sort((a, b) => a.startTime.localeCompare(b.startTime));

      const scheduleMinutesLeft = remainingScheduleEvents.reduce((s, e) => s + e.durationMin, 0);

      const remainingTasks = (snapshot.study?.tasks ?? [])
        .filter((t) => !t.completed)
        .map((t) => {
          const planned =
            typeof t.plannedMinutes === 'number' && t.plannedMinutes > 0 ? t.plannedMinutes : 0;
          const actual = getTaskActualMinutes(t);
          const remainingMin = planned > 0 ? Math.max(5, Math.round(planned - actual)) : 25;
          return {
            title: t.title,
            subject: normalizeSubjectKey(t.subject),
            isBonus: Boolean(t.isBonus),
            plannedMin: planned || null,
            actualMin: round1(actual),
            estimatedRemainingMin: remainingMin,
          };
        });

      const coreTaskMinutesLeft = remainingTasks
        .filter((t) => !t.isBonus)
        .reduce((s, t) => s + t.estimatedRemainingMin, 0);
      const bonusTaskMinutesLeft = remainingTasks
        .filter((t) => t.isBonus)
        .reduce((s, t) => s + t.estimatedRemainingMin, 0);

      const urgentBacklog = (snapshot.backlog?.jobs ?? []).filter(
        (j) =>
          j.status !== 'done' &&
          j.status !== 'archived' &&
          (j.priority === 'exam-bound' ||
            (j.targetDateKey && DATE_KEY_RE.test(j.targetDateKey) && j.targetDateKey <= snapshot.activeDateKey))
      );
      const urgentBacklogMinutes = urgentBacklog.reduce(
        (s, j) => s + (typeof j.estimatedMinutes === 'number' && j.estimatedMinutes > 0 ? j.estimatedMinutes : 0),
        0
      );

      const committedMinutes = scheduleMinutesLeft + coreTaskMinutesLeft;
      const freeBufferMinutes = availableMinutes !== null ? availableMinutes - committedMinutes : null;
      const capacityVerdict =
        freeBufferMinutes === null
          ? 'clock_unavailable'
          : freeBufferMinutes < -30
            ? 'overloaded'
            : freeBufferMinutes < 45
              ? 'tight'
              : freeBufferMinutes < 180
                ? 'balanced'
                : 'under_capacity';

      return {
        activeDateKey: snapshot.activeDateKey,
        localTime: clock?.time24 ?? null,
        targetBedtime: bedtime,
        availableMinutesBeforeBedtime: availableMinutes,
        remainingScheduleMinutes: scheduleMinutesLeft,
        remainingCoreTaskMinutes: coreTaskMinutesLeft,
        remainingBonusTaskMinutes: bonusTaskMinutesLeft,
        urgentBacklogMinutes,
        urgentBacklogCount: urgentBacklog.length,
        ...(urgentBacklog.length === 0
          ? {
              externalPaperBacklogNote:
                'In-app urgent backlog is 0, but the student usually tracks real backlog on external paper — ask/assume gently instead of declaring the night completely empty.',
            }
          : {}),
        committedMinutes,
        freeBufferMinutes,
        overloadMinutes: freeBufferMinutes !== null && freeBufferMinutes < 0 ? Math.abs(freeBufferMinutes) : 0,
        capacityVerdict,
        remainingScheduleEvents,
        remainingTasks: remainingTasks.slice(0, 20),
      };
    }

    case 'find_blind_spots_and_contradictions': {
      const signals = computeCrossAppSignals(snapshot);
      const findings: Array<{ type: string; severity: 'high' | 'medium'; summary: string; evidence: string }> = [];

      // 1) Overdue promises in Coach Memory
      const promises = context?.memory?.activePromises ?? [];
      for (const p of promises) {
        if (!p.done && p.targetDateKey && DATE_KEY_RE.test(p.targetDateKey) && p.targetDateKey < snapshot.activeDateKey) {
          findings.push({
            type: 'overdue_promise',
            severity: 'high',
            summary: `Promise past due (${p.targetDateKey}): "${p.text}"`,
            evidence: `${diffDaysBetween(p.targetDateKey, snapshot.activeDateKey)} days past target date.`,
          });
        }
      }

      // 2) Subjects with heavy study time yet many unresolved mistakes
      for (const s of signals.subjectPressure) {
        if (s.studyMinutesLogged >= 90 && s.mistakesUnresolved >= 3) {
          findings.push({
            type: 'high_effort_low_fix_rate',
            severity: 'high',
            summary: `${s.subject} has ${s.studyMinutesLogged} min studied but ${s.mistakesUnresolved} unresolved mistakes.`,
            evidence: `Total mistakes: ${s.mistakesTotal}, open questions: ${s.unfinishedQuestions}.`,
          });
        }
        if (s.examBoundBacklogJobs > 0 && s.studyMinutesLogged === 0) {
          findings.push({
            type: 'neglected_exam_backlog',
            severity: 'high',
            summary: `${s.subject} has ${s.examBoundBacklogJobs} exam-bound backlog item(s) with 0 logged study minutes.`,
            evidence: `Open backlog jobs: ${s.openBacklogJobs}.`,
          });
        }
      }

      // 3) Repeat-after-note alerts from mistake log (subject-aware within category)
      const sortedMistakes = [...(snapshot.mistakes?.entries ?? [])].sort((a, b) =>
        a.dateKey.localeCompare(b.dateKey)
      );
      const firstAvoidByCat = new Map<
        string,
        Array<{ dateKey: string; subjectNorm: string; avoidRepeat: string }>
      >();
      const brokenWarnings: Array<{
        category: string;
        subject?: string;
        firstDate: string;
        laterDate: string;
        avoidRepeat: string;
      }> = [];
      for (const m of sortedMistakes) {
        const note = (m.avoidRepeat ?? '').trim();
        const curSubj = (m.subject ?? '').trim().toLowerCase();
        const list = firstAvoidByCat.get(m.category) ?? [];
        const matchedPrev = list.find(
          (prev) => !prev.subjectNorm || !curSubj || prev.subjectNorm === curSubj
        );
        if (matchedPrev && m.dateKey > matchedPrev.dateKey) {
          brokenWarnings.push({
            category: getMistakeCategoryMeta(m.category).shortLabel,
            ...(m.subject?.trim() ? { subject: m.subject.trim() } : {}),
            firstDate: matchedPrev.dateKey,
            laterDate: m.dateKey,
            avoidRepeat: matchedPrev.avoidRepeat.slice(0, 120),
          });
        } else if (note && !matchedPrev) {
          list.push({ dateKey: m.dateKey, subjectNorm: curSubj, avoidRepeat: note });
          firstAvoidByCat.set(m.category, list);
        }
      }
      if (brokenWarnings.length > 0) {
        findings.push({
          type: 'repeat_after_written_warning',
          severity: 'high',
          summary: `${brokenWarnings.length} mistake(s) repeated after you already wrote an "avoid repeat" note.`,
          evidence: brokenWarnings
            .slice(0, 3)
            .map(
              (w) =>
                `${w.category}${w.subject ? ` · ${w.subject}` : ''} (${w.firstDate} -> ${w.laterDate})`
            )
            .join(', '),
        });
      }

      // 4) Low habit / marathon blind spot from cross-app signals
      if (
        signals.timers.timedTasksCount >= 3 &&
        signals.timers.overTimeTasksCount / signals.timers.timedTasksCount >= 0.6
      ) {
        findings.push({
          type: 'chronic_underestimation',
          severity: 'medium',
          summary: `${signals.timers.overTimeTasksCount}/${signals.timers.timedTasksCount} timed tasks overshoot their planned time.`,
          evidence: `Average overshoot: +${signals.timers.avgOvershootMin} min.`,
        });
      }

      // 5) Overdue backlog with no active task planned today
      const todaySubjects = new Set(
        (snapshot.study?.tasks ?? []).filter((t) => !t.completed).map((t) => normalizeSubjectKey(t.subject).toLowerCase())
      );
      const overdueJobs = (snapshot.backlog?.jobs ?? []).filter(
        (j) =>
          j.status !== 'done' &&
          j.status !== 'archived' &&
          j.targetDateKey &&
          DATE_KEY_RE.test(j.targetDateKey) &&
          j.targetDateKey < snapshot.activeDateKey
      );
      const unaddressedSubjects = Array.from(
        new Set(
          overdueJobs
            .map((j) => normalizeSubjectKey(j.subject))
            .filter((s) => !todaySubjects.has(s.toLowerCase()))
        )
      );
      if (unaddressedSubjects.length > 0) {
        findings.push({
          type: 'overdue_subject_missing_today',
          severity: 'medium',
          summary: `Overdue backlog in ${unaddressedSubjects.join(', ')} has no task scheduled today.`,
          evidence: `${overdueJobs.length} total overdue backlog item(s).`,
        });
      }

      return {
        totalContradictionsFound: findings.length,
        findings,
        brokenWarningSamples: brokenWarnings.slice(0, 6),
        memoryRulesCount: context?.memory?.rulesThatWorked?.length ?? 0,
        activePromisesCount: promises.filter((p) => !p.done).length,
      };
    }

    case 'get_subject_deep_dive': {
      const subjectQuery = typeof args.subject === 'string' ? args.subject.trim() : '';
      if (!subjectQuery) {
        return { error: 'Provide a subject name (English or Arabic).' };
      }
      const qLower = subjectQuery.toLowerCase();
      const matchesSubj = (raw: string | undefined) =>
        (raw ?? '').toLowerCase().includes(qLower);

      const subjMistakes = (snapshot.mistakes?.entries ?? [])
        .filter((m) => matchesSubj(m.subject))
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
      const unresolvedMistakes = subjMistakes.filter((m) => !m.resolved);

      const subjBacklog = (snapshot.backlog?.jobs ?? []).filter(
        (j) => j.status !== 'done' && j.status !== 'archived' && matchesSubj(j.subject)
      );
      const subjWaves = (snapshot.questions?.missions ?? [])
        .filter((m) => !isMissionCompleted(m))
        .flatMap((m) =>
          (m.waves ?? [])
            .filter((w) => matchesSubj(w.subject))
            .map((w) => ({
              missionTitle: m.title,
              dateKey: m.dateKey,
              target: w.targetCount,
              sent: w.sentCount,
              answered: w.answeredCount,
              remaining: Math.max(0, w.targetCount - w.answeredCount),
            }))
        );

      const subjSchedule = (snapshot.schedule ?? []).filter((ev) => matchesSubj(ev.subject));

      let studyMinutes = 0;
      let tasksTotal = 0;
      let tasksCompleted = 0;
      const collectTasks = (tasks: StudyTask[]) => {
        for (const t of tasks) {
          if (!matchesSubj(t.subject)) continue;
          tasksTotal += 1;
          if (t.completed) tasksCompleted += 1;
          studyMinutes += getTaskActualMinutes(t);
        }
      };
      collectTasks(snapshot.study?.tasks ?? []);
      for (const rec of snapshot.history?.records ?? []) {
        if (rec.dateKey !== snapshot.activeDateKey && Array.isArray(rec.studyTasks)) {
          collectTasks(rec.studyTasks);
        }
      }

      const noteMentions: Array<{ dateKey: string; snippet: string }> = [];
      const checkNote = (dateKey: string, text: string | undefined) => {
        const clean = (text ?? '').trim();
        if (!clean) return;
        const idx = clean.toLowerCase().indexOf(qLower);
        if (idx === -1) return;
        const start = Math.max(0, idx - 120);
        const end = Math.min(clean.length, idx + 220);
        noteMentions.push({ dateKey, snippet: clean.slice(start, end) });
      };
      checkNote(snapshot.activeDateKey, snapshot.overview?.dayNote);
      for (const rec of snapshot.history?.records ?? []) {
        if (rec.dateKey !== snapshot.activeDateKey) checkNote(rec.dateKey, rec.dayNote);
      }

      const examsForSubj = (context?.memory?.examDates ?? []).filter((ex) => matchesSubj(ex.subject));

      return {
        subject: subjectQuery,
        mistakesTotal: subjMistakes.length,
        mistakesUnresolved: unresolvedMistakes.length,
        resolutionRatePct:
          subjMistakes.length > 0
            ? Math.round(((subjMistakes.length - unresolvedMistakes.length) / subjMistakes.length) * 100)
            : null,
        recentMistakes: subjMistakes.slice(0, 12).map((m) => ({
          dateKey: m.dateKey,
          category: getMistakeCategoryMeta(m.category).shortLabel,
          resolved: Boolean(m.resolved),
          mistake: m.mistake,
          avoidRepeat: m.avoidRepeat,
        })),
        openBacklogCount: subjBacklog.length,
        backlogItems: subjBacklog.slice(0, 15).map((j) => ({
          title: j.title,
          priority: j.priority ?? 'normal',
          targetDateKey: j.targetDateKey ?? null,
          estimatedMin: j.estimatedMinutes ?? null,
        })),
        openQuestionWaves: subjWaves.slice(0, 15),
        scheduledLessons: subjSchedule.map((ev) => ({
          title: ev.title,
          recurrence: ev.recurrence,
          weekday: WEEKDAY_NAMES[ev.dayOfWeek] ?? '',
          dateKey: ev.dateKey ?? null,
          startTime: ev.startTime,
          endTime: ev.endTime ?? null,
          priority: ev.priority,
        })),
        studyStats: {
          totalMinutesLogged: Math.round(studyMinutes),
          tasksTotal,
          tasksCompleted,
          completionRatePct: tasksTotal > 0 ? Math.round((tasksCompleted / tasksTotal) * 100) : null,
        },
        upcomingExams: examsForSubj,
        dailyNoteMentions: noteMentions.slice(0, 10),
      };
    }

    case 'get_task_accuracy_audit': {
      const subjFilter = typeof args.subject === 'string' ? args.subject.trim().toLowerCase() : '';
      const bySubject = new Map<
        string,
        { plannedSum: number; actualSum: number; count: number; overshoots: number; overshootSum: number }
      >();

      const auditTasks = (tasks: StudyTask[]) => {
        for (const t of tasks) {
          const subj = normalizeSubjectKey(t.subject);
          if (subjFilter && !subj.toLowerCase().includes(subjFilter)) continue;
          const planned =
            typeof t.plannedMinutes === 'number' && Number.isFinite(t.plannedMinutes) && t.plannedMinutes > 0
              ? t.plannedMinutes
              : 0;
          const actual = getTaskActualMinutes(t);
          if (planned <= 0 || actual <= 0) continue;
          const entry = bySubject.get(subj) ?? {
            plannedSum: 0,
            actualSum: 0,
            count: 0,
            overshoots: 0,
            overshootSum: 0,
          };
          entry.plannedSum += planned;
          entry.actualSum += actual;
          entry.count += 1;
          if (actual > planned) {
            entry.overshoots += 1;
            entry.overshootSum += actual - planned;
          }
          bySubject.set(subj, entry);
        }
      };

      auditTasks(snapshot.study?.tasks ?? []);
      for (const rec of snapshot.history?.records ?? []) {
        if (rec.dateKey !== snapshot.activeDateKey && Array.isArray(rec.studyTasks)) {
          auditTasks(rec.studyTasks);
        }
      }

      const subjectBreakdown = Array.from(bySubject.entries())
        .map(([subject, s]) => {
          const ratio = s.plannedSum > 0 ? s.actualSum / s.plannedSum : 1;
          return {
            subject,
            timedTasksCount: s.count,
            totalPlannedMin: Math.round(s.plannedSum),
            totalActualMin: Math.round(s.actualSum),
            overshootCount: s.overshoots,
            overshootRatePct: Math.round((s.overshoots / s.count) * 100),
            avgOvershootMin: s.overshoots > 0 ? round1(s.overshootSum / s.overshoots) : 0,
            estimationRatio: round1(ratio),
            recommendedBufferMultiplier: Math.max(1, round1(Math.min(2.5, ratio))),
          };
        })
        .sort((a, b) => b.timedTasksCount - a.timedTasksCount);

      const totals = subjectBreakdown.reduce(
        (acc, item) => ({
          tasks: acc.tasks + item.timedTasksCount,
          planned: acc.planned + item.totalPlannedMin,
          actual: acc.actual + item.totalActualMin,
          overshoots: acc.overshoots + item.overshootCount,
        }),
        { tasks: 0, planned: 0, actual: 0, overshoots: 0 }
      );

      return {
        totalTimedTasksAudited: totals.tasks,
        overallPlannedMin: totals.planned,
        overallActualMin: totals.actual,
        overallEstimationRatio: totals.planned > 0 ? round1(totals.actual / totals.planned) : null,
        overallOvershootRatePct: totals.tasks > 0 ? Math.round((totals.overshoots / totals.tasks) * 100) : null,
        subjectBreakdown,
      };
    }

    case 'get_weekly_report_card': {
      const today = snapshot.activeDateKey;
      const last7From = shiftDateKey(today, -6);
      const prev7From = shiftDateKey(today, -13);
      const prev7To = shiftDateKey(today, -7);
      const last30From = shiftDateKey(today, -29);

      const last7 = summarizePeriod(snapshot, last7From, today);
      const prev7 = summarizePeriod(snapshot, prev7From, prev7To);
      const last30 = summarizePeriod(snapshot, last30From, today);

      const swMinutesInRange = (from: string, to: string) =>
        round1(
          (snapshot.stopwatch?.logs ?? [])
            .filter((l) => l.dateKey >= from && l.dateKey <= to)
            .reduce((sum, l) => sum + Math.max(0, (l.focusedSec ?? 0) / 60), 0)
        );

      const resolvedInLast7 = (snapshot.mistakes?.entries ?? []).filter(
        (m) => m.dateKey >= last7From && m.dateKey <= today && m.resolved
      ).length;

      const signals = computeCrossAppSignals(snapshot);
      const peakDay = [...signals.scheduleLoad].sort((a, b) => a.mistakesTotal - b.mistakesTotal)[0] ?? null;
      const hardestDay = [...signals.scheduleLoad].sort((a, b) => b.mistakesTotal - a.mistakesTotal)[0] ?? null;

      return {
        activeDateKey: today,
        last7Days: {
          ...last7,
          focusedMinutesLogged: swMinutesInRange(last7From, today),
          mistakesResolved: resolvedInLast7,
        },
        prior7Days: {
          ...prev7,
          focusedMinutesLogged: swMinutesInRange(prev7From, prev7To),
        },
        last30Days: {
          ...last30,
          focusedMinutesLogged: swMinutesInRange(last30From, today),
        },
        deltaLast7VsPrior7: {
          avgScore: round1(last7.avgScore - prev7.avgScore),
          avgPrayers: round1(last7.avgPrayers - prev7.avgPrayers),
          avgStudyRatePct: round1(last7.avgStudyRatePct - prev7.avgStudyRatePct),
          mistakesPerDay: round1(last7.mistakesPerDay - prev7.mistakesPerDay),
        },
        openBacklogCount: signals.backlog.openCount,
        overdueBacklogCount: signals.backlog.overdueCount,
        unfinishedQuestions: signals.questions.remainingQuestions,
        lowestMistakeWeekday: peakDay?.weekday ?? null,
        highestMistakeWeekday: hardestDay?.weekday ?? null,
      };
    }

    case 'get_personal_routines_and_todos': {
      const openOnly = Boolean(args.openOnly);
      const os = snapshot.otherStuff;
      const items = Array.isArray(os?.items) ? os.items : [];
      const filtered = openOnly ? items.filter((item) => !item.completed) : items;

      const routines = filtered.filter((item) => item.isRoutine === true);
      const oneOffTodos = filtered.filter((item) => item.isRoutine !== true);
      const openRoutines = items.filter((item) => item.isRoutine === true && !item.completed);
      const openTodos = items.filter((item) => item.isRoutine !== true && !item.completed);
      const timedOpenItems = items
        .filter((item) => !item.completed && (item.startTime || item.endTime))
        .map((item) => ({
          title: item.title,
          type: item.isRoutine ? 'routine' : 'todo',
          priority: item.priority,
          startTime: item.startTime ?? null,
          endTime: item.endTime ?? null,
        }));

      const formatItem = (item: typeof items[number]) => ({
        id: item.id,
        title: item.title,
        completed: Boolean(item.completed),
        priority: item.priority,
        section: item.subject || null,
        dateKey: item.dateKey,
        startTime: item.startTime ?? null,
        endTime: item.endTime ?? null,
        description: item.description ? item.description.slice(0, 220) : null,
      });

      const recentHistory = [...(os?.missionHistory ?? [])]
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
        .slice(0, 7)
        .map((h) => ({
          dateKey: h.dateKey,
          done: h.done,
          total: h.total,
          pct: h.pct,
        }));

      return {
        totalItems: items.length,
        completedCount: os?.stats?.done ?? items.filter((i) => i.completed).length,
        completionPct: os?.stats?.pct ?? 0,
        openRoutinesCount: openRoutines.length,
        openTodosCount: openTodos.length,
        highPriorityOpenCount: items.filter((i) => !i.completed && i.priority === 'high').length,
        note: os?.note ? os.note.slice(0, 400) : null,
        timedOpenItems: timedOpenItems.slice(0, 15),
        routines: routines.slice(0, 25).map(formatItem),
        oneOffTodos: oneOffTodos.slice(0, 25).map(formatItem),
        recentRoutineHistory: recentHistory,
      };
    }

    case 'get_exam_readiness_pace': {
      const subjectFilter =
        typeof args.subject === 'string' ? args.subject.trim().toLowerCase() : '';
      const todayKey = snapshot.activeDateKey;
      const exams = (context?.memory?.examDates ?? [])
        .filter((e) => e.dateKey >= todayKey)
        .filter((e) =>
          subjectFilter
            ? e.subject.toLowerCase().includes(subjectFilter) ||
              e.title.toLowerCase().includes(subjectFilter)
            : true
        )
        .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

      if (exams.length === 0) {
        return {
          activeDateKey: todayKey,
          upcomingExamsCount: 0,
          message: subjectFilter
            ? `No upcoming saved exams match "${subjectFilter}". Add exam dates in Coach Memory for pace calculations.`
            : 'No upcoming exam dates are saved in Coach Memory yet.',
          exams: [],
        };
      }

      // Compute recent 14-day study minutes average so pace compares against real capacity
      const cutoff14 = shiftDateKey(todayKey, -13);
      const recentRecords = (snapshot.history?.records ?? []).filter(
        (r) => r.dateKey >= cutoff14 && r.dateKey <= todayKey
      );
      let recentMinutes = 0;
      for (const rec of recentRecords) {
        for (const t of rec.studyTasks ?? []) {
          recentMinutes += getTaskActualMinutes(t);
        }
      }
      const avgDailyStudyMinLogged =
        recentRecords.length > 0 ? round1(recentMinutes / recentRecords.length) : 0;

      const openBacklogJobs = (snapshot.backlog?.jobs ?? []).filter(
        (j) => j.status !== 'done' && j.status !== 'archived'
      );
      const activeMissions = (snapshot.questions?.missions ?? []).filter(
        (m) => !isMissionCompleted(m)
      );
      const allMistakes = snapshot.mistakes?.entries ?? [];

      const examRows = exams.map((exam) => {
        const subjLower = exam.subject.trim().toLowerCase();
        const matchesSubj = (raw: string | undefined) => {
          const val = (raw ?? '').trim().toLowerCase();
          if (!val || !subjLower || subjLower === 'general') return false;
          return val.includes(subjLower) || subjLower.includes(val);
        };

        const rawDaysLeft = diffDaysBetween(todayKey, exam.dateKey);
        const daysLeft = Math.max(0, rawDaysLeft);
        const studyDaysLeft = Math.max(1, daysLeft);

        const matchedBacklog = openBacklogJobs.filter((j) => matchesSubj(j.subject));
        const openBacklogMinutes = matchedBacklog.reduce(
          (sum, j) =>
            sum +
            (typeof j.estimatedMinutes === 'number' && j.estimatedMinutes > 0
              ? j.estimatedMinutes
              : 0),
          0
        );
        const examBoundJobs = matchedBacklog.filter((j) => j.priority === 'exam-bound').length;

        let unansweredQuestions = 0;
        let waitingQuestions = 0;
        for (const mission of activeMissions) {
          for (const wave of mission.waves ?? []) {
            if (!matchesSubj(wave.subject)) continue;
            unansweredQuestions += Math.max(0, wave.targetCount - wave.answeredCount);
            waitingQuestions += Math.max(0, wave.sentCount - wave.answeredCount);
          }
        }

        const subjMistakes = allMistakes.filter((m) => matchesSubj(m.subject));
        const unresolvedMistakes = subjMistakes.filter((m) => !m.resolved).length;
        const requiredBacklogMinPerDay =
          openBacklogMinutes > 0 ? Math.ceil(openBacklogMinutes / studyDaysLeft) : 0;

        let readinessStatus: 'critical' | 'tight' | 'on_track' | 'no_in_app_backlog' = 'on_track';
        if (openBacklogMinutes === 0 && unansweredQuestions === 0 && unresolvedMistakes === 0) {
          readinessStatus = 'no_in_app_backlog';
        } else if (
          (daysLeft <= 2 && (openBacklogMinutes >= 60 || unresolvedMistakes >= 3)) ||
          requiredBacklogMinPerDay >= 120
        ) {
          readinessStatus = 'critical';
        } else if (
          requiredBacklogMinPerDay >= 60 ||
          (daysLeft <= 5 && (examBoundJobs > 0 || unresolvedMistakes >= 2))
        ) {
          readinessStatus = 'tight';
        }

        return {
          title: exam.title,
          subject: exam.subject,
          dateKey: exam.dateKey,
          daysLeft,
          urgency: daysLeft === 0 ? 'today' : daysLeft <= 3 ? 'soon' : 'upcoming',
          openBacklogJobs: matchedBacklog.length,
          examBoundJobs,
          openBacklogMinutes,
          unansweredQuestions,
          waitingQuestions,
          unresolvedMistakes,
          requiredBacklogMinPerDay,
          readinessStatus,
          ...(matchedBacklog.length === 0
            ? {
                backlogNote:
                  'No in-app backlog logged for this subject; the student tracks backlog on external paper, so confirm workload before claiming all clear.',
              }
            : {}),
        };
      });

      return {
        activeDateKey: todayKey,
        upcomingExamsCount: examRows.length,
        avgDailyStudyMinLoggedLast14d: avgDailyStudyMinLogged,
        criticalCount: examRows.filter((r) => r.readinessStatus === 'critical').length,
        exams: examRows,
      };
    }

    case 'audit_past_advice': {
      const todayKey = snapshot.activeDateKey;
      const mistakes = snapshot.mistakes?.entries ?? [];
      const sortedMistakes = [...mistakes].sort((a, b) => a.dateKey.localeCompare(b.dateKey));

      // 1) Avoid-repeat notes: classify each category+subject as improved vs repeating
      const firstNoteMap = new Map<
        string,
        { category: string; subject: string; firstDate: string; avoidRepeat: string; repeatsAfter: number; lastRepeatDate: string | null }
      >();
      for (const m of sortedMistakes) {
        const note = (m.avoidRepeat ?? '').trim();
        const subj = (m.subject ?? '').trim() || 'General';
        const key = `${m.category}::${subj.toLowerCase()}`;
        const existing = firstNoteMap.get(key);
        if (existing && m.dateKey > existing.firstDate) {
          existing.repeatsAfter += 1;
          existing.lastRepeatDate = m.dateKey;
        } else if (!existing && note) {
          firstNoteMap.set(key, {
            category: getMistakeCategoryMeta(m.category).shortLabel,
            subject: subj,
            firstDate: m.dateKey,
            avoidRepeat: note.slice(0, 140),
            repeatsAfter: 0,
            lastRepeatDate: null,
          });
        }
      }
      const noteAudits = Array.from(firstNoteMap.values());
      const stuckWarnings = noteAudits
        .filter((n) => n.repeatsAfter > 0)
        .sort((a, b) => b.repeatsAfter - a.repeatsAfter);
      const heldWarnings = noteAudits.filter((n) => n.repeatsAfter === 0);

      // 2) Coach Memory promises scorecard
      const promises = context?.memory?.activePromises ?? [];
      const completedPromises = promises.filter((p) => p.done);
      const overduePromises = promises.filter(
        (p) => !p.done && p.targetDateKey && DATE_KEY_RE.test(p.targetDateKey) && p.targetDateKey < todayKey
      );
      const activeOpenPromises = promises.filter((p) => !p.done);

      // 3) Rules that worked age & post-creation mistake trend
      const rules = (context?.memory?.rulesThatWorked ?? []).slice(0, 15).map((r) => {
        const createdDate =
          r.createdAtMs > 10_000 ? new Date(r.createdAtMs).toISOString().slice(0, 10) : null;
        const mistakesAfterRule = createdDate
          ? mistakes.filter((m) => m.dateKey > createdDate).length
          : null;
        return {
          text: r.text,
          savedDateKey: createdDate,
          mistakesLoggedAfterDate: mistakesAfterRule,
        };
      });

      // 4) Saved Mistake Coach plans comparison
      const summaries = [...(snapshot.mistakeCoach?.summaries ?? [])].sort(
        (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
      );
      const planOutcomes = summaries.slice(0, 6).map((s) => {
        const createdDate =
          s.createdAtMs > 10_000 ? new Date(s.createdAtMs).toISOString().slice(0, 10) : null;
        const laterMistakes = createdDate
          ? mistakes.filter((m) => m.dateKey > createdDate).length
          : null;
        return {
          title: s.title,
          dateKey: createdDate,
          mistakesAtSave: s.mistakesAnalyzed,
          unresolvedAtSave: s.unresolvedCount,
          newMistakesSinceSave: laterMistakes,
          experimentsCount: Array.isArray(s.experiments) ? s.experiments.length : 0,
        };
      });

      return {
        activeDateKey: todayKey,
        promisesScorecard: {
          total: promises.length,
          completed: completedPromises.length,
          open: activeOpenPromises.length,
          overdue: overduePromises.length,
          completionRatePct:
            promises.length > 0
              ? Math.round((completedPromises.length / promises.length) * 100)
              : null,
        },
        rulesCount: rules.length,
        rules,
        avoidNotesTotal: noteAudits.length,
        avoidNotesThatHeld: heldWarnings.length,
        avoidNotesThatRepeated: stuckWarnings.length,
        heldNoteSamples: heldWarnings.slice(0, 8),
        repeatedNoteSamples: stuckWarnings.slice(0, 8),
        savedPlansCount: summaries.length,
        planOutcomes,
      };
    }

    case 'search_past_coach_chats': {
      const threads = Array.isArray(context?.pastThreads) ? context!.pastThreads! : [];
      const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
      const wsFilter =
        args.workspace === 'chat' || args.workspace === 'problem-solver'
          ? args.workspace
          : 'all';
      const limit = Math.min(
        15,
        Math.max(1, typeof args.limit === 'number' && Number.isFinite(args.limit) ? Math.floor(args.limit) : 6)
      );

      if (threads.length === 0) {
        return {
          totalThreadsAvailable: 0,
          totalMatched: 0,
          threads: [],
          message: 'No other saved Coach Chat or Problem Solver threads are available yet.',
        };
      }

      const filtered = threads
        .filter((t) => (wsFilter === 'all' ? true : t.workspace === wsFilter))
        .map((t) => {
          const titleMatches = !q || t.title.toLowerCase().includes(q);
          const matchedMessages = q
            ? t.messages.filter((m) => m.text.toLowerCase().includes(q))
            : t.messages.slice(-4);
          const matches = !q || titleMatches || matchedMessages.length > 0;
          if (!matches) return null;
          const snippets = (matchedMessages.length > 0 ? matchedMessages : t.messages.slice(-2))
            .slice(-4)
            .map((m) => ({
              role: m.role,
              excerpt: m.text.slice(0, 360),
              dateKey: m.createdAtMs > 10_000 ? new Date(m.createdAtMs).toISOString().slice(0, 10) : null,
            }));
          return {
            id: t.id,
            workspace: t.workspace,
            title: t.title,
            messageCount: t.messageCount,
            updatedAtMs: t.updatedAtMs,
            dateKey:
              t.updatedAtMs > 10_000 ? new Date(t.updatedAtMs).toISOString().slice(0, 10) : null,
            snippets,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);

      return {
        totalThreadsAvailable: threads.length,
        totalMatched: filtered.length,
        showing: Math.min(limit, filtered.length),
        threads: filtered.slice(0, limit),
      };
    }

    case 'analyze_focus_splits': {
      const subjectFilter =
        typeof args.subject === 'string' && args.subject.trim()
          ? normalizeSubjectKey(args.subject).toLowerCase()
          : '';
      const minSplits = Math.min(
        10,
        Math.max(
          2,
          typeof args.minSplits === 'number' && Number.isFinite(args.minSplits)
            ? Math.floor(args.minSplits)
            : 2
        )
      );

      interface RawSplitSession {
        key: string;
        dateKey: string;
        subject: string;
        taskTitle: string;
        splits: number[];
        labels: string[];
      }

      const byKey = new Map<string, RawSplitSession>();
      const registerSession = (candidate: RawSplitSession) => {
        const cleanSplits = candidate.splits.filter(
          (s) => typeof s === 'number' && Number.isFinite(s) && s > 0
        );
        if (cleanSplits.length === 0) return;
        const cleanLabels = candidate.labels.slice(0, cleanSplits.length);
        const existing = byKey.get(candidate.key);
        const existingNamedCount = existing ? existing.labels.filter(Boolean).length : -1;
        const nextNamedCount = cleanLabels.filter(Boolean).length;
        if (
          !existing ||
          cleanSplits.length > existing.splits.length ||
          (cleanSplits.length === existing.splits.length && nextNamedCount > existingNamedCount)
        ) {
          byKey.set(candidate.key, {
            ...candidate,
            subject: candidate.subject.trim() || 'General',
            taskTitle: candidate.taskTitle.trim().slice(0, 80) || 'Untitled task',
            splits: cleanSplits,
            labels: cleanLabels,
          });
        }
      };

      for (const task of snapshot.study?.tasks ?? []) {
        if (Array.isArray(task.focusSplits) && task.focusSplits.length > 0) {
          registerSession({
            key: `${snapshot.activeDateKey}::${task.id}`,
            dateKey: snapshot.activeDateKey,
            subject: task.subject ?? 'General',
            taskTitle: task.title,
            splits: task.focusSplits,
            labels: Array.isArray(task.focusSplitLabels) ? task.focusSplitLabels : [],
          });
        }
      }

      for (const rec of snapshot.history?.records ?? []) {
        for (const task of rec.studyTasks ?? []) {
          if (Array.isArray(task.focusSplits) && task.focusSplits.length > 0) {
            registerSession({
              key: `${rec.dateKey}::${task.id}`,
              dateKey: rec.dateKey,
              subject: task.subject ?? 'General',
              taskTitle: task.title,
              splits: task.focusSplits,
              labels: Array.isArray(task.focusSplitLabels) ? task.focusSplitLabels : [],
            });
          }
        }
      }

      for (const log of snapshot.stopwatch?.logs ?? []) {
        if (Array.isArray(log.splits) && log.splits.length > 0) {
          registerSession({
            key: `${log.dateKey}::${log.taskId || log.id}`,
            dateKey: log.dateKey,
            subject: log.subject ?? 'General',
            taskTitle: log.taskTitle,
            splits: log.splits,
            labels: Array.isArray(log.splitLabels) ? log.splitLabels : [],
          });
        }
      }

      const sessions = [...byKey.values()].filter((s) => {
        if (s.splits.length < minSplits) return false;
        if (!subjectFilter) return true;
        const sk = normalizeSubjectKey(s.subject).toLowerCase();
        return sk === subjectFilter || sk.includes(subjectFilter) || subjectFilter.includes(sk);
      });

      if (sessions.length === 0) {
        return {
          splitSessionsCount: 0,
          totalSplitsCount: 0,
          avgSplitsPerSession: 0,
          avgSplitMinutes: 0,
          microSplitCount: 0,
          microSplitRatePct: 0,
          avgOpeningSplitMin: 0,
          avgLateSplitMin: 0,
          openingToLateDropPct: 0,
          rhythmPattern: 'insufficient_data',
          bySubject: [],
          sampleSessions: [],
          message: subjectFilter
            ? `No sessions with at least ${minSplits} recorded splits matched "${subjectFilter}".`
            : `No sessions with at least ${minSplits} recorded splits are logged yet.`,
        };
      }

      let totalSplits = 0;
      let totalSplitSec = 0;
      let microSplitCount = 0;
      let openingSecSum = 0;
      let lateSecSum = 0;

      const subjectAgg = new Map<
        string,
        {
          subject: string;
          sessionsCount: number;
          totalSplits: number;
          totalSec: number;
          microCount: number;
          openingSum: number;
          lateSum: number;
        }
      >();

      const enriched = sessions.map((s) => {
        const sumSec = s.splits.reduce((acc, v) => acc + v, 0);
        const micro = s.splits.filter((v) => v < 300).length;
        const firstSec = s.splits[0];
        const lastSec = s.splits[s.splits.length - 1];
        const dropPct =
          firstSec > 0 ? Math.round(((firstSec - lastSec) / firstSec) * 100) : 0;

        totalSplits += s.splits.length;
        totalSplitSec += sumSec;
        microSplitCount += micro;
        openingSecSum += firstSec;
        lateSecSum += lastSec;

        const sk = normalizeSubjectKey(s.subject).toLowerCase() || 'general';
        const prev = subjectAgg.get(sk) ?? {
          subject: s.subject,
          sessionsCount: 0,
          totalSplits: 0,
          totalSec: 0,
          microCount: 0,
          openingSum: 0,
          lateSum: 0,
        };
        prev.sessionsCount += 1;
        prev.totalSplits += s.splits.length;
        prev.totalSec += sumSec;
        prev.microCount += micro;
        prev.openingSum += firstSec;
        prev.lateSum += lastSec;
        subjectAgg.set(sk, prev);

        return {
          dateKey: s.dateKey,
          subject: s.subject,
          taskTitle: s.taskTitle,
          splitsCount: s.splits.length,
          avgSplitMinutes: round1(sumSec / s.splits.length / 60),
          firstSplitMin: round1(firstSec / 60),
          lastSplitMin: round1(lastSec / 60),
          openingToLateDropPct: dropPct,
          microSplitCount: micro,
          labels: s.labels.filter(Boolean).slice(0, 6),
        };
      });

      const avgOpeningSplitMin = round1(openingSecSum / sessions.length / 60);
      const avgLateSplitMin = round1(lateSecSum / sessions.length / 60);
      const openingToLateDropPct =
        openingSecSum > 0
          ? Math.round(((openingSecSum - lateSecSum) / openingSecSum) * 100)
          : 0;
      const rhythmPattern =
        openingToLateDropPct <= -15
          ? 'warming_up'
          : openingToLateDropPct < 20
            ? 'steady'
            : openingToLateDropPct < 45
              ? 'fatiguing'
              : 'sharp_decay';

      const bySubject = [...subjectAgg.values()]
        .map((row) => ({
          subject: row.subject,
          sessionsCount: row.sessionsCount,
          totalSplits: row.totalSplits,
          avgSplitMinutes: round1(row.totalSec / row.totalSplits / 60),
          microSplitRatePct: Math.round((row.microCount / row.totalSplits) * 100),
          openingToLateDropPct:
            row.openingSum > 0
              ? Math.round(((row.openingSum - row.lateSum) / row.openingSum) * 100)
              : 0,
        }))
        .sort(
          (a, b) =>
            b.microSplitRatePct - a.microSplitRatePct || b.sessionsCount - a.sessionsCount
        )
        .slice(0, 8);

      const sampleSessions = [...enriched]
        .sort(
          (a, b) =>
            b.microSplitCount - a.microSplitCount ||
            b.openingToLateDropPct - a.openingToLateDropPct ||
            b.dateKey.localeCompare(a.dateKey)
        )
        .slice(0, 6);

      return {
        splitSessionsCount: sessions.length,
        totalSplitsCount: totalSplits,
        avgSplitsPerSession: round1(totalSplits / sessions.length),
        avgSplitMinutes: round1(totalSplitSec / totalSplits / 60),
        microSplitCount,
        microSplitRatePct: Math.round((microSplitCount / totalSplits) * 100),
        avgOpeningSplitMin,
        avgLateSplitMin,
        openingToLateDropPct,
        rhythmPattern,
        bySubject,
        sampleSessions,
      };
    }

    case 'audit_reflection_loop_gaps': {
      const subjectFilter =
        typeof args.subject === 'string' && args.subject.trim()
          ? normalizeSubjectKey(args.subject).toLowerCase()
          : '';
      const unresolvedOnly = Boolean(args.unresolvedOnly);

      const CONCRETE_RULE_RE =
        /\d|min(?:ute)?s?|hrs?|hour|questions?|pages?|before|after|when|if|every|first|then|stop|write|solve|test|check|lock|put|close|set|timer|قبل|بعد|لما|عندما|لو|كل|أول|اول|دقيق|ساع|سؤال|صفح|اكتب|حل|اختبر|قفل|اقفل|ابعد|توقف|مؤقت/i;
      const VAGUE_RULE_RE =
        /^(?:be more careful|be careful|focus more|focus|pay attention|try harder|study harder|do better|don't rush|dont rush|stop rushing|manage time better|no mistakes|avoid this|remember this|just focus|stay focused|concentrate|don't repeat|dont repeat|will fix|fix it|انتبه|انتبه أكثر|انتبه اكثر|ركز|ركز أكثر|ركز اكثر|ذاكر أكثر|ذاكر اكثر|حاول أكثر|ماتغلطش|مش هتكررها|متستعجلش|بلاش استعجال|خد بالك|خلي بالك|هصلحها|تمام)[\s.!؟،,]*$/i;

      const allEntries = [...(snapshot.mistakes?.entries ?? [])]
        .filter((m) => {
          if (!subjectFilter) return true;
          const sk = normalizeSubjectKey(m.subject).toLowerCase();
          return sk === subjectFilter || sk.includes(subjectFilter) || subjectFilter.includes(sk);
        })
        .sort((a, b) => {
          const cmp = String(a.dateKey ?? '').localeCompare(String(b.dateKey ?? ''));
          if (cmp !== 0) return cmp;
          return (a.createdAtMs || 0) - (b.createdAtMs || 0);
        });

      const audited = unresolvedOnly ? allEntries.filter((m) => !m.resolved) : allEntries;

      let missingLessonCount = 0;
      let missingRuleCount = 0;
      let missingBothCount = 0;
      let vagueRuleCount = 0;
      let completeLoopCount = 0;
      let brokenRulesCount = 0;

      const openLoopSamples: Array<{
        dateKey: string;
        subject: string;
        category: string;
        missing: string;
        mistakeExcerpt: string;
      }> = [];
      const vagueRuleSamples: Array<{
        dateKey: string;
        subject: string;
        category: string;
        ruleExcerpt: string;
      }> = [];
      const brokenRuleSamples: Array<{
        dateKey: string;
        repeatedOnDateKey: string;
        laterCount: number;
        subject: string;
        category: string;
        ruleExcerpt: string;
        laterMistakeExcerpt: string;
      }> = [];

      const subjectStats = new Map<
        string,
        {
          subject: string;
          audited: number;
          missingRule: number;
          vagueRule: number;
          brokenRule: number;
        }
      >();

      for (const m of audited) {
        const subjectLabel = (m.subject ?? '').trim() || 'General';
        const sk = normalizeSubjectKey(subjectLabel).toLowerCase() || 'general';
        const stat = subjectStats.get(sk) ?? {
          subject: subjectLabel,
          audited: 0,
          missingRule: 0,
          vagueRule: 0,
          brokenRule: 0,
        };
        stat.audited += 1;

        const lessonText = (m.lesson ?? '').trim();
        const ruleText = (m.avoidRepeat ?? '').trim();
        const missingLesson = lessonText.length === 0;
        const missingRule = ruleText.length === 0;

        if (missingLesson) missingLessonCount += 1;
        if (missingRule) {
          missingRuleCount += 1;
          stat.missingRule += 1;
        }
        if (missingLesson && missingRule) missingBothCount += 1;

        if ((missingLesson || missingRule) && openLoopSamples.length < 6) {
          openLoopSamples.push({
            dateKey: m.dateKey,
            subject: subjectLabel,
            category: m.category,
            missing: missingLesson && missingRule ? 'lesson_and_rule' : missingLesson ? 'lesson' : 'rule',
            mistakeExcerpt: (m.mistake ?? '').trim().slice(0, 140),
          });
        }

        const isVague =
          !missingRule &&
          (VAGUE_RULE_RE.test(ruleText) ||
            ruleText.length < 18 ||
            (!CONCRETE_RULE_RE.test(ruleText) && ruleText.split(/\s+/).filter(Boolean).length < 6));

        if (isVague) {
          vagueRuleCount += 1;
          stat.vagueRule += 1;
          if (vagueRuleSamples.length < 6) {
            vagueRuleSamples.push({
              dateKey: m.dateKey,
              subject: subjectLabel,
              category: m.category,
              ruleExcerpt: ruleText.slice(0, 140),
            });
          }
        }

        if (!missingLesson && !missingRule && !isVague) {
          completeLoopCount += 1;
        }

        if (!missingRule) {
          const mTime = m.createdAtMs || 0;
          const laterMatches = allEntries.filter(
            (other) =>
              other.id !== m.id &&
              normalizeSubjectKey(other.subject || 'General').toLowerCase() === sk &&
              other.category === m.category &&
              (other.dateKey > m.dateKey ||
                (other.dateKey === m.dateKey && (other.createdAtMs || 0) > mTime))
          );
          if (laterMatches.length > 0) {
            brokenRulesCount += 1;
            stat.brokenRule += 1;
            if (brokenRuleSamples.length < 6) {
              const latest = laterMatches[laterMatches.length - 1];
              brokenRuleSamples.push({
                dateKey: m.dateKey,
                repeatedOnDateKey: latest.dateKey,
                laterCount: laterMatches.length,
                subject: subjectLabel,
                category: m.category,
                ruleExcerpt: ruleText.slice(0, 120),
                laterMistakeExcerpt: (latest.mistake ?? '').trim().slice(0, 120),
              });
            }
          }
        }

        subjectStats.set(sk, stat);
      }

      const bySubject = [...subjectStats.values()]
        .sort(
          (a, b) =>
            b.missingRule + b.vagueRule + b.brokenRule -
              (a.missingRule + a.vagueRule + a.brokenRule) || b.audited - a.audited
        )
        .slice(0, 8);

      return {
        auditedCount: audited.length,
        completeLoopCount,
        completeLoopRatePct:
          audited.length > 0 ? Math.round((completeLoopCount / audited.length) * 100) : 0,
        missingLessonCount,
        missingRuleCount,
        missingBothCount,
        vagueRuleCount,
        brokenRulesCount,
        openLoopSamples,
        vagueRuleSamples,
        brokenRuleSamples,
        bySubject,
      };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
}

/* ============================================================================
   TOOL-LOOP RUNTIME HELPERS (PURE, TESTED)
   ============================================================================ */

export type CoachReasoningDepth = 'fast' | 'high' | 'xhigh' | 'ultra';

export interface CoachReasoningTierSpec {
  id: CoachReasoningDepth;
  label: string;
  shortLabel: string;
  description: string;
  thinkingLevel: 'medium' | 'high' | 'xhigh';
  maxToolHops: number;
  maxActionCards: number;
  perHopTimeoutMs: number;
  enableCriticPass: boolean;
}

export const COACH_REASONING_TIERS: readonly CoachReasoningTierSpec[] = [
  {
    id: 'fast',
    label: 'Fast',
    shortLabel: 'Fast',
    description: 'Balanced speed and quality with up to 3 data checks.',
    thinkingLevel: 'medium',
    maxToolHops: 3,
    maxActionCards: 4,
    perHopTimeoutMs: 90_000,
    enableCriticPass: false,
  },
  {
    id: 'high',
    label: 'High',
    shortLabel: 'High',
    description: 'Strong multi-step reasoning with up to 6 cross-app tool checks.',
    thinkingLevel: 'high',
    maxToolHops: 6,
    maxActionCards: 6,
    perHopTimeoutMs: 110_000,
    enableCriticPass: false,
  },
  {
    id: 'xhigh',
    label: 'Extra High',
    shortLabel: 'X-High',
    description: 'Native maximum thinking depth (xhigh) with up to 9 deep tool checks.',
    thinkingLevel: 'xhigh',
    maxToolHops: 9,
    maxActionCards: 8,
    perHopTimeoutMs: 140_000,
    enableCriticPass: false,
  },
  {
    id: 'ultra',
    label: 'Ultra',
    shortLabel: 'Ultra',
    description: 'Maximum xhigh reasoning, up to 12 tool checks, plus a second-pass critic that fact-checks and upgrades the final answer.',
    thinkingLevel: 'xhigh',
    maxToolHops: 12,
    maxActionCards: 8,
    perHopTimeoutMs: 150_000,
    enableCriticPass: true,
  },
] as const;

const REASONING_TIER_MAP = new Map<CoachReasoningDepth, CoachReasoningTierSpec>(
  COACH_REASONING_TIERS.map((t) => [t.id, t])
);

export interface CoachToolTrace {
  name: string;
  label: string;
  detail?: string;
}

export function sanitizeCoachReasoningDepth(raw: unknown): CoachReasoningDepth {
  if (raw === 'high' || raw === 'xhigh' || raw === 'ultra' || raw === 'fast') {
    return raw;
  }
  // Backward-compatible migration from legacy binary 'deep' mode
  if (raw === 'deep') {
    return 'high';
  }
  return 'fast';
}

export function getCoachReasoningTier(depth: CoachReasoningDepth): CoachReasoningTierSpec {
  return REASONING_TIER_MAP.get(depth) ?? COACH_REASONING_TIERS[0];
}

const TOOL_LABELS: Record<CoachReadToolName, string> = {
  search_mistakes: 'Searched all mistakes',
  search_day_notes: 'Searched daily notes',
  get_day_details: 'Checked day log',
  get_schedule_overview: 'Checked weekly schedule',
  get_study_and_timers: 'Checked study & timers',
  get_backlog_and_questions: 'Checked backlog & questions',
  compare_periods: 'Compared two date ranges',
  get_cross_app_insights: 'Checked cross-app patterns',
  get_saved_summaries: 'Checked saved plans',
  analyze_mistake_clusters: 'Clustered recurring mistakes',
  detect_streaks_and_slumps: 'Analyzed streaks & slumps',
  get_time_budget_forecast: 'Forecasted remaining capacity',
  find_blind_spots_and_contradictions: 'Audited blind spots & promises',
  get_subject_deep_dive: 'Inspected subject dossier',
  get_task_accuracy_audit: 'Audited planned vs actual time',
  get_weekly_report_card: 'Built weekly report card',
  get_personal_routines_and_todos: 'Checked routines & to-dos',
  get_exam_readiness_pace: 'Calculated exam readiness pace',
  audit_past_advice: 'Audited past advice & rules',
  search_past_coach_chats: 'Searched past coach chats',
  analyze_focus_splits: 'Analyzed focus split rhythm',
  audit_reflection_loop_gaps: 'Audited lesson-to-rule gaps',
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
  } else if (name === 'search_day_notes') {
    const parts: string[] = [];
    if (typeof args.query === 'string' && args.query.trim()) parts.push(`"${args.query.trim().slice(0, 32)}"`);
    if (typeof args.dateFrom === 'string' && args.dateFrom) parts.push(`from ${args.dateFrom}`);
    if (typeof args.dateTo === 'string' && args.dateTo) parts.push(`to ${args.dateTo}`);
    detail = parts.join(' · ');
  } else if (name === 'get_day_details') {
    detail =
      typeof args.dateKey === 'string' && DATE_KEY_RE.test(args.dateKey)
        ? args.dateKey
        : 'today';
  } else if (name === 'get_backlog_and_questions' || name === 'get_task_accuracy_audit') {
    if (typeof args.subject === 'string' && args.subject.trim()) {
      detail = args.subject.trim().slice(0, 24);
    }
  } else if (name === 'get_subject_deep_dive') {
    if (typeof args.subject === 'string' && args.subject.trim()) {
      detail = args.subject.trim().slice(0, 32);
    }
  } else if (name === 'analyze_mistake_clusters') {
    const parts: string[] = [];
    if (typeof args.subject === 'string' && args.subject.trim()) parts.push(args.subject.trim().slice(0, 24));
    if (args.unresolvedOnly) parts.push('open only');
    detail = parts.join(' · ');
  } else if (name === 'detect_streaks_and_slumps') {
    if (typeof args.lookbackDays === 'number' && Number.isFinite(args.lookbackDays)) {
      detail = `${Math.floor(args.lookbackDays)} days`;
    }
  } else if (name === 'get_exam_readiness_pace') {
    if (typeof args.subject === 'string' && args.subject.trim()) {
      detail = args.subject.trim().slice(0, 24);
    }
  } else if (name === 'get_personal_routines_and_todos') {
    if (args.openOnly) {
      detail = 'open only';
    }
  } else if (name === 'search_past_coach_chats') {
    const parts: string[] = [];
    if (typeof args.query === 'string' && args.query.trim()) parts.push(`"${args.query.trim().slice(0, 32)}"`);
    if (args.workspace === 'chat' || args.workspace === 'problem-solver') parts.push(args.workspace);
    detail = parts.join(' · ');
  } else if (name === 'analyze_focus_splits') {
    const parts: string[] = [];
    if (typeof args.subject === 'string' && args.subject.trim()) parts.push(args.subject.trim().slice(0, 24));
    if (typeof args.minSplits === 'number' && Number.isFinite(args.minSplits)) {
      parts.push(`>= ${Math.floor(args.minSplits)} splits`);
    }
    detail = parts.join(' · ');
  } else if (name === 'audit_reflection_loop_gaps') {
    const parts: string[] = [];
    if (typeof args.subject === 'string' && args.subject.trim()) parts.push(args.subject.trim().slice(0, 24));
    if (args.unresolvedOnly) parts.push('open only');
    detail = parts.join(' · ');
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
  // Keep up to 365 archived days (full year!) so Daily Notes & Voice Journal history
  // stays searchable across an entire year while shedding heavy task trees older than 90 days.
  const trimmedRecords = records.slice(0, 365).map((rec, idx) =>
    idx < 90 ? rec : { ...rec, studyTasks: [] }
  );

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

