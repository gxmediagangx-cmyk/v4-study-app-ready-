export * from './tracker-shared.ts';
export * from './tracker-core.ts';
export * from './mistakes-domain.ts';
export * from './schedule-domain.ts';
export * from './other-stuff-domain.ts';
export * from './achievements-domain.ts';
export * from './stopwatch-logs-domain.ts';
export * from './backlog-domain.ts';
export * from './question-missions.ts';
export * from './mistake-coach.ts';
export * from './sleep-domain.ts';

import { computeAchievements } from './achievements-domain.ts';
import {
  sanitizeBacklogJobsList,
  type BacklogJob,
} from './backlog-domain.ts';
import {
  sanitizeCoachDailyChecklistState,
  sanitizeMistakeCoachSummaries,
  type CoachDailyChecklistState,
  type MistakeCoachSummary,
} from './mistake-coach.ts';
import {
  groupMistakesByDay,
  sanitizeMistakesList,
  type MistakeEntry,
  type MistakesDayGroup,
} from './mistakes-domain.ts';
import {
  computeDailyMissionsStats,
  sanitizeDailyMissionHistory,
  sanitizeMissionRoutineTemplates,
  sanitizeOtherStuffList,
  type DailyMissionHistoryEntry,
  type MissionRoutineTemplate,
  type OtherStuffItem,
} from './other-stuff-domain.ts';
import {
  computeQuestionMissionsSummary,
  sanitizeQuestionMissions,
  sanitizeQuestionTemplates,
  type QuestionMission,
  type QuestionMissionTemplate,
  type QuestionMissionsSummary,
} from './question-missions.ts';
import {
  sanitizeNextStudyFocus,
  sanitizeScheduleEvents,
  type NextStudyFocusState,
} from './schedule-domain.ts';
import { sanitizeSleepGoalMinutes } from './sleep-domain.ts';
import {
  sanitizeStopwatchLogsList,
} from './stopwatch-logs-domain.ts';
import {
  DEFAULT_STUDY_VIEW_PREFERENCES,
  sanitizeStudyViewPreferences,
  type StudyViewPreferences,
} from './study-view-prefs.ts';
import {
  computeDaySummary,
  computeTrendAnalysis,
  sanitizeDailyState,
  sanitizeStudyTemplates,
} from './tracker-core.ts';
import type {
  AchievementCategory,
  DailyRecord,
  DailyState,
  DaySummary,
  HabitEntry,
  PrayersMap,
  SleepEntry,
  SocialConnectionsMap,
  StopwatchLogEntry,
  StudyBreakdown,
  StudyTask,
  StudyTemplate,
  SubtaskStats,
  TrendAnalysis,
  WeeklyScheduleEvent,
} from './tracker-shared.ts';

/* ============================================================================
   READ-ONLY CODEX SNAPSHOT PROJECTION
   ============================================================================ */

export type CodexReadScope =
  | 'all'
  | 'overview'
  | 'study'
  | 'schedule'
  | 'mistakes'
  | 'mistake_coach'
  | 'questions'
  | 'backlog'
  | 'stopwatch'
  | 'other_stuff'
  | 'history'
  | 'templates'
  | 'preferences';

export interface CodexAchievementSummary {
  unlockedCount: number;
  totalCount: number;
  unlockedTitles: string[];
  items: Array<{
    id: string;
    title: string;
    description: string;
    category: AchievementCategory;
    unlocked: boolean;
    progress: number;
    target: number;
  }>;
}

export interface CodexBacklogPreferences {
  autoLoadScheduledBacklog: boolean;
  unlinkBacklogOnTaskDelete: boolean;
  paceTargetDateKey?: string;
  paceIncludeBonus?: boolean;
  customWorkKinds?: string[];
  dismissedScheduleJobIds?: string[];
}

export interface CodexBacklogSubjectPreferences {
  hiddenSubjects: string[];
  customSubjects: string[];
}

export interface RuvoCodexSnapshot {
  schemaVersion: 1;
  readOnly: true;
  exportedAtIso: string;
  activeDateKey: string;
  dayLabel: string;
  overview: {
    summary: DaySummary;
    trend: TrendAnalysis;
    achievements: CodexAchievementSummary;
    prayers: PrayersMap;
    physicalActivity: HabitEntry;
    reviewVideo: HabitEntry;
    socialConnections: SocialConnectionsMap;
    sleep?: SleepEntry;
    dayNote: string;
  };
  study: {
    tasks: StudyTask[];
    breakdown: StudyBreakdown;
    subtasks: SubtaskStats;
    viewPrefs?: StudyViewPreferences;
  };
  templates: StudyTemplate[];
  schedule: WeeklyScheduleEvent[];
  mistakes: {
    total: number;
    entries: MistakeEntry[];
    byDay: MistakesDayGroup[];
  };
  mistakeCoach: {
    total: number;
    summaries: MistakeCoachSummary[];
    pinnedSummaryId: string | null;
    checklistState: CoachDailyChecklistState;
  };
  questions: {
    total: number;
    missions: QuestionMission[];
    templates: QuestionMissionTemplate[];
    summary: QuestionMissionsSummary;
  };
  backlog: {
    total: number;
    openCount: number;
    completedCount: number;
    jobs: BacklogJob[];
    prefs: CodexBacklogPreferences;
    subjects: CodexBacklogSubjectPreferences;
  };
  stopwatch: {
    total: number;
    logs: StopwatchLogEntry[];
  };
  otherStuff: {
    note: string;
    total: number;
    stats: { done: number; total: number; pct: number };
    items: OtherStuffItem[];
    missionTemplates: MissionRoutineTemplate[];
    missionHistory: DailyMissionHistoryEntry[];
  };
  preferences: {
    studyViewPrefs: StudyViewPreferences;
    nextFocus: NextStudyFocusState | null;
    selectedAvatarId: string | null;
    backlogPrefs: CodexBacklogPreferences;
    backlogSubjects: CodexBacklogSubjectPreferences;
    sleepGoalMinutes?: number;
  };
  history: {
    totalDays: number;
    records: DailyRecord[];
  };
}

function sanitizeCodexBacklogPrefs(raw: unknown): CodexBacklogPreferences {
  const base: CodexBacklogPreferences = {
    autoLoadScheduledBacklog: false,
    unlinkBacklogOnTaskDelete: true,
    paceTargetDateKey: '',
    paceIncludeBonus: false,
    customWorkKinds: [],
    dismissedScheduleJobIds: [],
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;
  const safeStringList = (arr: unknown, maxLen: number, maxItems: number): string[] => {
    if (!Array.isArray(arr)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const v of arr) {
      if (typeof v !== 'string') continue;
      const trimmed = v.trim().slice(0, maxLen);
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      out.push(trimmed);
      if (out.length >= maxItems) break;
    }
    return out;
  };
  return {
    autoLoadScheduledBacklog: Boolean(obj.autoLoadScheduledBacklog),
    unlinkBacklogOnTaskDelete:
      typeof obj.unlinkBacklogOnTaskDelete === 'boolean' ? obj.unlinkBacklogOnTaskDelete : true,
    paceTargetDateKey:
      typeof obj.paceTargetDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.paceTargetDateKey)
        ? obj.paceTargetDateKey
        : '',
    paceIncludeBonus: Boolean(obj.paceIncludeBonus),
    customWorkKinds: safeStringList(obj.customWorkKinds, 60, 40),
    dismissedScheduleJobIds: safeStringList(obj.dismissedScheduleJobIds, 120, 200),
  };
}

function sanitizeCodexBacklogSubjects(raw: unknown): CodexBacklogSubjectPreferences {
  const safeList = (arr: unknown): string[] => {
    if (!Array.isArray(arr)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of arr) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim().slice(0, 80);
      const key = trimmed.toLowerCase();
      if (!trimmed || seen.has(key)) continue;
      seen.add(key);
      out.push(trimmed);
      if (out.length >= 100) break;
    }
    return out;
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { hiddenSubjects: [], customSubjects: [] };
  }
  const obj = raw as Record<string, unknown>;
  return {
    hiddenSubjects: safeList(obj.hiddenSubjects),
    customSubjects: safeList(obj.customSubjects),
  };
}

export function buildRuvoCodexSnapshot(params: {
  dailyState: DailyState;
  records: DailyRecord[];
  templates: StudyTemplate[];
  scheduleEvents: WeeklyScheduleEvent[];
  mistakes: MistakeEntry[];
  otherStuff: OtherStuffItem[];
  mistakeCoachSummaries?: MistakeCoachSummary[];
  coachChecklistState?: Partial<CoachDailyChecklistState> | null;
  questionMissions?: QuestionMission[];
  questionTemplates?: QuestionMissionTemplate[];
  backlogJobs?: BacklogJob[];
  backlogPrefs?: CodexBacklogPreferences | null;
  backlogSubjects?: CodexBacklogSubjectPreferences | null;
  stopwatchLogs?: StopwatchLogEntry[];
  missionTemplates?: MissionRoutineTemplate[];
  missionHistory?: DailyMissionHistoryEntry[];
  studyViewPrefs?: Partial<StudyViewPreferences> | null;
  nextFocus?: Partial<NextStudyFocusState> | null;
  selectedAvatarId?: string | null;
  sleepGoalMinutes?: number;
  exportedAtIso?: string;
}): RuvoCodexSnapshot {
  const cleanState = sanitizeDailyState(params.dailyState);
  const summary = computeDaySummary(cleanState);
  const trend = computeTrendAnalysis(params.records);
  const computedAchievements = computeAchievements(params.records, cleanState);
  const achievements: CodexAchievementSummary = {
    unlockedCount: computedAchievements.filter((a) => a.unlocked).length,
    totalCount: computedAchievements.length,
    unlockedTitles: computedAchievements.filter((a) => a.unlocked).map((a) => a.title),
    items: computedAchievements.map((a) => ({
      id: a.id,
      title: a.title,
      description: a.description,
      category: a.category,
      unlocked: a.unlocked,
      progress: a.progress,
      target: a.target,
    })),
  };
  const cleanMistakes = sanitizeMistakesList(params.mistakes, cleanState.dateKey);
  const cleanOtherStuff = sanitizeOtherStuffList(params.otherStuff, cleanState.dateKey);
  const cleanTemplates = sanitizeStudyTemplates(params.templates);
  const cleanSchedule = sanitizeScheduleEvents(params.scheduleEvents);
  const cleanCoachSummaries = sanitizeMistakeCoachSummaries(params.mistakeCoachSummaries);
  const cleanChecklistState = sanitizeCoachDailyChecklistState(
    params.coachChecklistState ?? undefined,
    cleanState.dateKey
  );
  const cleanQuestionMissions = sanitizeQuestionMissions(params.questionMissions);
  const cleanQuestionTemplates = sanitizeQuestionTemplates(params.questionTemplates);
  const questionSummary = computeQuestionMissionsSummary(cleanQuestionMissions, cleanState.dateKey);
  const cleanBacklogJobs = sanitizeBacklogJobsList(params.backlogJobs);
  const cleanBacklogPrefs = sanitizeCodexBacklogPrefs(params.backlogPrefs);
  const cleanBacklogSubjects = sanitizeCodexBacklogSubjects(params.backlogSubjects);
  const cleanStopwatchLogs = sanitizeStopwatchLogsList(params.stopwatchLogs);
  const cleanMissionTemplates = sanitizeMissionRoutineTemplates(params.missionTemplates);
  const cleanMissionHistory = sanitizeDailyMissionHistory(params.missionHistory);
  const cleanStudyViewPrefs = sanitizeStudyViewPreferences(
    params.studyViewPrefs ?? DEFAULT_STUDY_VIEW_PREFERENCES
  );
  const cleanNextFocus = params.nextFocus
    ? sanitizeNextStudyFocus(params.nextFocus, cleanState.studyTasks, cleanState.dateKey)
    : null;
  const cleanAvatarId =
    typeof params.selectedAvatarId === 'string' && params.selectedAvatarId.trim()
      ? params.selectedAvatarId.trim().slice(0, 80)
      : null;

  const backlogCompletedCount = cleanBacklogJobs.filter((j) => j.status === 'done').length;

  return {
    schemaVersion: 1,
    readOnly: true,
    exportedAtIso: params.exportedAtIso ?? new Date().toISOString(),
    activeDateKey: cleanState.dateKey,
    dayLabel: cleanState.dayLabel,
    overview: {
      summary,
      trend,
      achievements,
      prayers: cleanState.prayers,
      physicalActivity: cleanState.physicalActivity,
      reviewVideo: cleanState.reviewVideo,
      socialConnections: cleanState.socialConnections,
      ...(cleanState.sleep ? { sleep: cleanState.sleep } : {}),
      dayNote: cleanState.dayNote,
    },
    study: {
      tasks: cleanState.studyTasks,
      breakdown: summary.studyBreakdown,
      subtasks: summary.subtasks,
      viewPrefs: cleanStudyViewPrefs,
    },
    templates: cleanTemplates,
    schedule: cleanSchedule,
    mistakes: {
      total: cleanMistakes.length,
      entries: cleanMistakes,
      byDay: groupMistakesByDay(cleanMistakes),
    },
    mistakeCoach: {
      total: cleanCoachSummaries.length,
      summaries: cleanCoachSummaries,
      pinnedSummaryId: cleanChecklistState.pinnedSummaryId,
      checklistState: cleanChecklistState,
    },
    questions: {
      total: cleanQuestionMissions.length,
      missions: cleanQuestionMissions,
      templates: cleanQuestionTemplates,
      summary: questionSummary,
    },
    backlog: {
      total: cleanBacklogJobs.length,
      openCount: cleanBacklogJobs.length - backlogCompletedCount,
      completedCount: backlogCompletedCount,
      jobs: cleanBacklogJobs,
      prefs: cleanBacklogPrefs,
      subjects: cleanBacklogSubjects,
    },
    stopwatch: {
      total: cleanStopwatchLogs.length,
      logs: cleanStopwatchLogs,
    },
    otherStuff: {
      note: 'Personal untracked daily items (excluded from Ruvo scores and calendar).',
      total: cleanOtherStuff.length,
      stats: computeDailyMissionsStats(cleanOtherStuff, cleanState.dateKey),
      items: cleanOtherStuff,
      missionTemplates: cleanMissionTemplates,
      missionHistory: cleanMissionHistory,
    },
    preferences: {
      studyViewPrefs: cleanStudyViewPrefs,
      nextFocus: cleanNextFocus,
      selectedAvatarId: cleanAvatarId,
      backlogPrefs: cleanBacklogPrefs,
      backlogSubjects: cleanBacklogSubjects,
      ...(typeof params.sleepGoalMinutes === 'number' &&
      Number.isFinite(params.sleepGoalMinutes)
        ? { sleepGoalMinutes: sanitizeSleepGoalMinutes(params.sleepGoalMinutes) }
        : {}),
    },
    history: {
      totalDays: params.records.length,
      records: params.records,
    },
  };
}

export function sliceRuvoCodexSnapshot(
  snapshot: RuvoCodexSnapshot,
  scope: CodexReadScope = 'all'
): Record<string, unknown> {
  const base = {
    schemaVersion: snapshot.schemaVersion,
    readOnly: true as const,
    exportedAtIso: snapshot.exportedAtIso,
    activeDateKey: snapshot.activeDateKey,
    dayLabel: snapshot.dayLabel,
  };
  const emptyCoach = {
    total: 0,
    summaries: [],
    pinnedSummaryId: null,
    checklistState: {
      pinnedSummaryId: null,
      dateKey: snapshot.activeDateKey,
      checkedIds: [],
    },
  };
  const emptyQuestions = {
    total: 0,
    missions: [],
    templates: [],
    summary: computeQuestionMissionsSummary([], snapshot.activeDateKey),
  };
  const emptyBacklog = {
    total: 0,
    openCount: 0,
    completedCount: 0,
    jobs: [],
    prefs: sanitizeCodexBacklogPrefs(null),
    subjects: sanitizeCodexBacklogSubjects(null),
  };
  const emptyStopwatch = { total: 0, logs: [] };
  const emptyPrefs = {
    studyViewPrefs: { ...DEFAULT_STUDY_VIEW_PREFERENCES },
    nextFocus: null,
    selectedAvatarId: null,
    backlogPrefs: sanitizeCodexBacklogPrefs(null),
    backlogSubjects: sanitizeCodexBacklogSubjects(null),
  };

  switch (scope) {
    case 'overview':
      return {
        ...base,
        scope,
        overview: snapshot.overview,
        otherStuffCount: snapshot.otherStuff.total,
        mistakesCount: snapshot.mistakes.total,
        mistakeCoachCount: snapshot.mistakeCoach?.total ?? 0,
        questionsCount: snapshot.questions?.total ?? 0,
        backlogOpenCount: snapshot.backlog?.openCount ?? 0,
        stopwatchLogsCount: snapshot.stopwatch?.total ?? 0,
      };
    case 'study':
      return { ...base, scope, study: snapshot.study, templates: snapshot.templates };
    case 'schedule':
      return { ...base, scope, schedule: snapshot.schedule };
    case 'mistakes':
      return {
        ...base,
        scope,
        mistakes: snapshot.mistakes,
        mistakeCoach: snapshot.mistakeCoach ?? emptyCoach,
      };
    case 'mistake_coach':
      return {
        ...base,
        scope,
        mistakeCoach: snapshot.mistakeCoach ?? emptyCoach,
      };
    case 'questions':
      return { ...base, scope, questions: snapshot.questions ?? emptyQuestions };
    case 'backlog':
      return { ...base, scope, backlog: snapshot.backlog ?? emptyBacklog };
    case 'stopwatch':
      return { ...base, scope, stopwatch: snapshot.stopwatch ?? emptyStopwatch };
    case 'other_stuff':
      return { ...base, scope, otherStuff: snapshot.otherStuff };
    case 'history':
      return { ...base, scope, history: snapshot.history, trend: snapshot.overview.trend };
    case 'templates':
      return {
        ...base,
        scope,
        templates: snapshot.templates,
        questionTemplates: snapshot.questions?.templates ?? [],
        missionTemplates: snapshot.otherStuff?.missionTemplates ?? [],
      };
    case 'preferences':
      return { ...base, scope, preferences: snapshot.preferences ?? emptyPrefs };
    case 'all':
    default:
      return { ...snapshot, scope: 'all' };
  }
}
