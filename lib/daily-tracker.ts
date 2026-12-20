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

import { computeAchievements } from './achievements-domain.ts';
import {
  groupMistakesByDay,
  sanitizeMistakesList,
  type MistakeEntry,
  type MistakesDayGroup,
} from './mistakes-domain.ts';
import {
  sanitizeOtherStuffList,
  type OtherStuffItem,
} from './other-stuff-domain.ts';
import { sanitizeScheduleEvents } from './schedule-domain.ts';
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
  SocialConnectionsMap,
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
  | 'other_stuff'
  | 'history'
  | 'templates';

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
    dayNote: string;
  };
  study: {
    tasks: StudyTask[];
    breakdown: StudyBreakdown;
    subtasks: SubtaskStats;
  };
  templates: StudyTemplate[];
  schedule: WeeklyScheduleEvent[];
  mistakes: {
    total: number;
    entries: MistakeEntry[];
    byDay: MistakesDayGroup[];
  };
  otherStuff: {
    note: string;
    total: number;
    items: OtherStuffItem[];
  };
  history: {
    totalDays: number;
    records: DailyRecord[];
  };
}

export function buildRuvoCodexSnapshot(params: {
  dailyState: DailyState;
  records: DailyRecord[];
  templates: StudyTemplate[];
  scheduleEvents: WeeklyScheduleEvent[];
  mistakes: MistakeEntry[];
  otherStuff: OtherStuffItem[];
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
      dayNote: cleanState.dayNote,
    },
    study: {
      tasks: cleanState.studyTasks,
      breakdown: summary.studyBreakdown,
      subtasks: summary.subtasks,
    },
    templates: cleanTemplates,
    schedule: cleanSchedule,
    mistakes: {
      total: cleanMistakes.length,
      entries: cleanMistakes,
      byDay: groupMistakesByDay(cleanMistakes),
    },
    otherStuff: {
      note: 'Personal untracked daily items (excluded from Ruvo scores and calendar).',
      total: cleanOtherStuff.length,
      items: cleanOtherStuff,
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
  switch (scope) {
    case 'overview':
      return {
        ...base,
        scope,
        overview: snapshot.overview,
        otherStuffCount: snapshot.otherStuff.total,
        mistakesCount: snapshot.mistakes.total,
      };
    case 'study':
      return { ...base, scope, study: snapshot.study, templates: snapshot.templates };
    case 'schedule':
      return { ...base, scope, schedule: snapshot.schedule };
    case 'mistakes':
      return { ...base, scope, mistakes: snapshot.mistakes };
    case 'other_stuff':
      return { ...base, scope, otherStuff: snapshot.otherStuff };
    case 'history':
      return { ...base, scope, history: snapshot.history, trend: snapshot.overview.trend };
    case 'templates':
      return { ...base, scope, templates: snapshot.templates };
    case 'all':
    default:
      return { ...snapshot, scope: 'all' };
  }
}
