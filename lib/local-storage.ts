'use client';

import {
  createEmptyNextStudyFocus,
  createInitialDailyState,
  DEFAULT_SLEEP_GOAL_MINUTES,
  sanitizeBacklogJobsList,
  sanitizeDailyMissionHistory,
  sanitizeDailyState,
  sanitizeMissionRoutineTemplates,
  sanitizeCoachDailyChecklistState,
  sanitizeMistakeCoachSummaries,
  sanitizeMistakesList,
  sanitizeOtherStuffList,
  sanitizeOtherStuffOrder,
  sanitizeQuestionMissions,
  sanitizeQuestionTemplates,
  sanitizeRetainedTaskTimers,
  sanitizeScheduleEvents,
  sanitizeSleepGoalMinutes,
  sanitizeStopwatchLogsList,
  sanitizeStudyTemplates,
  type BacklogJob,
  type CoachDailyChecklistState,
  type DailyMissionHistoryEntry,
  type DailyRecord,
  type DailyState,
  type MissionRoutineTemplate,
  type MistakeCoachSummary,
  type MistakeEntry,
  type NextStudyFocusState,
  type OtherStuffItem,
  type QuestionMission,
  type QuestionMissionTemplate,
  type StopwatchLogEntry,
  type StudyTemplate,
  type WeeklyScheduleEvent,
} from './daily-tracker';
import {
  DEFAULT_STUDY_VIEW_PREFERENCES,
  sanitizeStudyViewPreferences,
  type StudyViewPreferences,
} from './study-view-prefs';

const STORAGE_BACKLOG_KEY = 'ruvo_backlog_jobs_v1';
const STORAGE_BACKLOG_PREFS_KEY = 'ruvo_backlog_prefs_v1';
const STORAGE_BACKLOG_SUBJECTS_KEY = 'ruvo_backlog_subjects_v1';
const STORAGE_MISSION_TEMPLATES_KEY = 'ruvo_mission_templates_v1';
const STORAGE_MISSION_HISTORY_KEY = 'ruvo_mission_history_v1';
const STORAGE_STATE_KEY = 'ruvo_daily_state_v2';
const LEGACY_STORAGE_STATE_KEY = 'mizan_daily_state_v2';
const STORAGE_RECORDS_KEY = 'ruvo_daily_records_v2';
const LEGACY_STORAGE_RECORDS_KEY = 'mizan_daily_records_v2';
const STORAGE_TEMPLATES_KEY = 'ruvo_study_templates_v1';
const STORAGE_SCHEDULE_KEY = 'ruvo_weekly_schedule_v1';
const STORAGE_MISTAKES_KEY = 'ruvo_mistakes_v1';
const STORAGE_OTHER_STUFF_KEY = 'ruvo_other_stuff_v1';
const STORAGE_OTHER_STUFF_ORDER_KEY = 'ruvo_other_stuff_order_v1';
const STORAGE_CODEX_PAIRING_KEY = 'ruvo_codex_pairing_v1';
const STORAGE_AVATAR_KEY = 'ruvo_selected_avatar_v1';
const STORAGE_NEXT_FOCUS_KEY = 'ruvo_next_study_focus_v1';
const STORAGE_STOPWATCH_LOGS_KEY = 'ruvo_stopwatch_logs_v1';
const STORAGE_PENDING_CLEARED_STOPWATCH_LOGS_KEY = 'ruvo_pending_cleared_stopwatch_logs_v1';
const STORAGE_STOPWATCH_HISTORY_VISIBLE_KEY = 'ruvo_stopwatch_history_visible_v1';
const STORAGE_QUESTION_MISSIONS_KEY = 'ruvo_question_missions_v1';
const STORAGE_QUESTION_TEMPLATES_KEY = 'ruvo_question_templates_v1';
const STORAGE_MISTAKE_COACH_KEY = 'ruvo_mistake_coach_summaries_v1';
const STORAGE_COACH_CHECKLIST_KEY = 'ruvo_coach_checklist_state_v1';
const STORAGE_STUDY_VIEW_PREFS_KEY = 'ruvo_study_view_prefs_v1';
const STORAGE_SLEEP_GOAL_KEY = 'ruvo_sleep_goal_minutes_v1';

export interface LocalCodexPairing {
  enabled: boolean;
  keyId: string;
  readToken: string;
  syncSecret: string;
  lastSyncedIso?: string;
}

export function loadLocalState(): DailyState {
  if (typeof window === 'undefined') {
    return createInitialDailyState();
  }
  try {
    let raw = window.localStorage.getItem(STORAGE_STATE_KEY);
    if (!raw) {
      raw = window.localStorage.getItem(LEGACY_STORAGE_STATE_KEY);
      if (raw) {
        window.localStorage.setItem(STORAGE_STATE_KEY, raw);
      }
    }
    if (!raw) {
      return createInitialDailyState();
    }
    const parsed = JSON.parse(raw) as DailyState;
    return sanitizeDailyState(parsed);
  } catch {
    return createInitialDailyState();
  }
}

export function saveLocalState(state: DailyState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(sanitizeDailyState(state)));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadLocalRecords(): DailyRecord[] {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    let raw = window.localStorage.getItem(STORAGE_RECORDS_KEY);
    if (!raw) {
      raw = window.localStorage.getItem(LEGACY_STORAGE_RECORDS_KEY);
      if (raw) {
        window.localStorage.setItem(STORAGE_RECORDS_KEY, raw);
      }
    }
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as (DailyRecord & { isSample?: boolean })[])
      .filter((r) => !r.isSample)
      .map((r) => {
        const retained = sanitizeRetainedTaskTimers(r.retainedTaskTimers);
        const mapped: DailyRecord = {
          ...r,
          friendsTalkedDone: Boolean(r.friendsTalkedDone),
          friendsCalledDone: Boolean(r.friendsCalledDone),
          friendsTalkedNote: String(r.friendsTalkedNote ?? ''),
          friendsCalledNote: String(r.friendsCalledNote ?? ''),
        };
        if (retained.length > 0) {
          mapped.retainedTaskTimers = retained;
        } else {
          delete mapped.retainedTaskTimers;
        }
        return mapped;
      });
  } catch {
    return [];
  }
}

export function saveLocalRecords(records: DailyRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_RECORDS_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadLocalTemplates(): StudyTemplate[] {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_TEMPLATES_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sanitizeStudyTemplates(parsed as StudyTemplate[]);
  } catch {
    return [];
  }
}

export function saveLocalTemplates(templates: StudyTemplate[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_TEMPLATES_KEY,
      JSON.stringify(sanitizeStudyTemplates(templates))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLocalTemplatesCopy(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_TEMPLATES_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export function loadLocalSchedule(): WeeklyScheduleEvent[] {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_SCHEDULE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sanitizeScheduleEvents(parsed as WeeklyScheduleEvent[]);
  } catch {
    return [];
  }
}

export function saveLocalSchedule(events: WeeklyScheduleEvent[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_SCHEDULE_KEY,
      JSON.stringify(sanitizeScheduleEvents(events))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLocalScheduleCopy(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_SCHEDULE_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export function loadLocalMistakes(): MistakeEntry[] {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_MISTAKES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sanitizeMistakesList(parsed as Partial<MistakeEntry>[]);
  } catch {
    return [];
  }
}

export function saveLocalMistakes(mistakes: MistakeEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_MISTAKES_KEY,
      JSON.stringify(sanitizeMistakesList(mistakes))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLocalMistakesCopy(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_MISTAKES_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export function loadLocalOtherStuff(): OtherStuffItem[] {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_OTHER_STUFF_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sanitizeOtherStuffList(parsed as Partial<OtherStuffItem>[]);
  } catch {
    return [];
  }
}

export function saveLocalOtherStuff(items: OtherStuffItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_OTHER_STUFF_KEY,
      JSON.stringify(sanitizeOtherStuffList(items))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLocalOtherStuffCopy(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_OTHER_STUFF_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export function loadLocalStopwatchLogs(): StopwatchLogEntry[] {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_STOPWATCH_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sanitizeStopwatchLogsList(parsed as Partial<StopwatchLogEntry>[]);
  } catch {
    return [];
  }
}

export function saveLocalStopwatchLogs(logs: StopwatchLogEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_STOPWATCH_LOGS_KEY,
      JSON.stringify(sanitizeStopwatchLogsList(logs))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLocalStopwatchLogsCopy(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_STOPWATCH_LOGS_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export function loadPendingClearedStopwatchLogIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_PENDING_CLEARED_STOPWATCH_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .filter((v): v is string => typeof v === 'string')
          .map((id) => id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128))
          .filter((id) => id.length > 0)
      )
    ).slice(0, 500);
  } catch {
    return [];
  }
}

function savePendingClearedStopwatchLogIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (ids.length === 0) {
      window.localStorage.removeItem(STORAGE_PENDING_CLEARED_STOPWATCH_LOGS_KEY);
    } else {
      window.localStorage.setItem(
        STORAGE_PENDING_CLEARED_STOPWATCH_LOGS_KEY,
        JSON.stringify(ids.slice(0, 500))
      );
    }
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function addPendingClearedStopwatchLogIds(ids: string[]): void {
  if (ids.length === 0) return;
  const existing = loadPendingClearedStopwatchLogIds();
  const merged = Array.from(
    new Set([
      ...existing,
      ...ids
        .map((id) => id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128))
        .filter((id) => id.length > 0),
    ])
  );
  savePendingClearedStopwatchLogIds(merged);
}

export function removePendingClearedStopwatchLogIds(ids: string[]): void {
  if (ids.length === 0) return;
  const removeSet = new Set(ids);
  const next = loadPendingClearedStopwatchLogIds().filter((id) => !removeSet.has(id));
  savePendingClearedStopwatchLogIds(next);
}

export function clearPendingClearedStopwatchLogIds(): void {
  savePendingClearedStopwatchLogIds([]);
}

export function loadStopwatchHistoryVisible(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_STOPWATCH_HISTORY_VISIBLE_KEY);
    return raw !== '0';
  } catch {
    return true;
  }
}

export function saveStopwatchHistoryVisible(visible: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_STOPWATCH_HISTORY_VISIBLE_KEY, visible ? '1' : '0');
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadLocalCodexPairing(): LocalCodexPairing | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_CODEX_PAIRING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalCodexPairing>;
    if (!parsed || typeof parsed.readToken !== 'string' || typeof parsed.syncSecret !== 'string') {
      return null;
    }
    return {
      enabled: Boolean(parsed.enabled),
      keyId: typeof parsed.keyId === 'string' ? parsed.keyId : 'default',
      readToken: parsed.readToken,
      syncSecret: parsed.syncSecret,
      lastSyncedIso: typeof parsed.lastSyncedIso === 'string' ? parsed.lastSyncedIso : undefined,
    };
  } catch {
    return null;
  }
}

export function saveLocalCodexPairing(pairing: LocalCodexPairing | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!pairing) {
      window.localStorage.removeItem(STORAGE_CODEX_PAIRING_KEY);
    } else {
      window.localStorage.setItem(STORAGE_CODEX_PAIRING_KEY, JSON.stringify(pairing));
    }
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadSelectedAvatarId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(STORAGE_AVATAR_KEY);
    return val ? val.slice(0, 64) : null;
  } catch {
    return null;
  }
}

export function saveSelectedAvatarId(avatarId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!avatarId) {
      window.localStorage.removeItem(STORAGE_AVATAR_KEY);
    } else {
      window.localStorage.setItem(STORAGE_AVATAR_KEY, avatarId.slice(0, 64));
    }
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadLocalNextFocus(dateKey: string): NextStudyFocusState {
  if (typeof window === 'undefined') {
    return createEmptyNextStudyFocus(dateKey);
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_NEXT_FOCUS_KEY);
    if (!raw) return createEmptyNextStudyFocus(dateKey);
    const parsed = JSON.parse(raw) as Partial<NextStudyFocusState>;
    if (!parsed || parsed.dateKey !== dateKey) {
      return createEmptyNextStudyFocus(dateKey);
    }
    return {
      dateKey,
      activeTaskId: typeof parsed.activeTaskId === 'string' ? parsed.activeTaskId : null,
      activeSubtaskId:
        typeof parsed.activeSubtaskId === 'string' && parsed.activeSubtaskId.length > 0
          ? parsed.activeSubtaskId
          : null,
      dismissedTaskIds: Array.isArray(parsed.dismissedTaskIds)
        ? parsed.dismissedTaskIds.filter((x): x is string => typeof x === 'string')
        : [],
    };
  } catch {
    return createEmptyNextStudyFocus(dateKey);
  }
}

export function saveLocalNextFocus(focus: NextStudyFocusState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_NEXT_FOCUS_KEY, JSON.stringify(focus));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLocalStateOnly(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_STATE_KEY);
    window.localStorage.removeItem(LEGACY_STORAGE_STATE_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export function clearLocalRecordsCopy(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_RECORDS_KEY);
    window.localStorage.removeItem(LEGACY_STORAGE_RECORDS_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export function loadLocalBacklogJobs(): BacklogJob[] {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_BACKLOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sanitizeBacklogJobsList(parsed as Partial<BacklogJob>[]);
  } catch {
    return [];
  }
}

export function saveLocalBacklogJobs(jobs: BacklogJob[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_BACKLOG_KEY,
      JSON.stringify(sanitizeBacklogJobsList(jobs))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLocalBacklogCopy(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_BACKLOG_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export interface BacklogPreferences {
  autoLoadScheduledBacklog: boolean;
  unlinkBacklogOnTaskDelete: boolean;
  paceTargetDateKey?: string;
  paceIncludeBonus?: boolean;
  customWorkKinds?: string[];
  dismissedScheduleJobIds?: string[];
}

export const DEFAULT_BACKLOG_PREFERENCES: BacklogPreferences = {
  autoLoadScheduledBacklog: false,
  unlinkBacklogOnTaskDelete: true,
  paceTargetDateKey: '',
  paceIncludeBonus: false,
  customWorkKinds: [],
  dismissedScheduleJobIds: [],
};

export function loadLocalBacklogPreferences(): BacklogPreferences {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_BACKLOG_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_BACKLOG_PREFS_KEY);
    if (!raw) return { ...DEFAULT_BACKLOG_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<BacklogPreferences> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_BACKLOG_PREFERENCES };
    }
    const paceTargetDateKey =
      typeof parsed.paceTargetDateKey === 'string' &&
      /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(parsed.paceTargetDateKey.trim())
        ? parsed.paceTargetDateKey.trim()
        : '';
    const customWorkKinds = Array.isArray(parsed.customWorkKinds)
      ? Array.from(
          new Set(
            parsed.customWorkKinds
              .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
              .map((k) => k.trim().slice(0, 48))
          )
        ).slice(0, 40)
      : [];
    return {
      autoLoadScheduledBacklog:
        typeof parsed.autoLoadScheduledBacklog === 'boolean'
          ? parsed.autoLoadScheduledBacklog
          : false,
      unlinkBacklogOnTaskDelete:
        typeof parsed.unlinkBacklogOnTaskDelete === 'boolean'
          ? parsed.unlinkBacklogOnTaskDelete
          : true,
      paceTargetDateKey,
      paceIncludeBonus: Boolean(parsed.paceIncludeBonus),
      customWorkKinds,
      dismissedScheduleJobIds: Array.isArray(parsed.dismissedScheduleJobIds)
        ? Array.from(
            new Set(
              parsed.dismissedScheduleJobIds
                .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                .map((id) => id.trim().slice(0, 128))
            )
          ).slice(-200)
        : [],
    };
  } catch {
    return { ...DEFAULT_BACKLOG_PREFERENCES };
  }
}

export function saveLocalBacklogPreferences(prefs: BacklogPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_BACKLOG_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadLocalMissionTemplates(): MissionRoutineTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_MISSION_TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sanitizeMissionRoutineTemplates(parsed as Partial<MissionRoutineTemplate>[]);
  } catch {
    return [];
  }
}

export function saveLocalMissionTemplates(templates: MissionRoutineTemplate[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_MISSION_TEMPLATES_KEY,
      JSON.stringify(sanitizeMissionRoutineTemplates(templates))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadLocalMissionHistory(): DailyMissionHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_MISSION_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sanitizeDailyMissionHistory(parsed as Partial<DailyMissionHistoryEntry>[]);
  } catch {
    return [];
  }
}

export function saveLocalMissionHistory(entries: DailyMissionHistoryEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_MISSION_HISTORY_KEY,
      JSON.stringify(sanitizeDailyMissionHistory(entries))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadLocalOtherStuffOrder(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_OTHER_STUFF_ORDER_KEY);
    if (!raw) return [];
    return sanitizeOtherStuffOrder(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveLocalOtherStuffOrder(order: ReadonlyArray<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_OTHER_STUFF_ORDER_KEY,
      JSON.stringify(sanitizeOtherStuffOrder(order))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export interface BacklogSubjectPreferences {
  hiddenSubjects: string[];
  customSubjects: string[];
}

export const DEFAULT_BACKLOG_SUBJECT_PREFERENCES: BacklogSubjectPreferences = {
  hiddenSubjects: [],
  customSubjects: [],
};

export function loadLocalBacklogSubjectPreferences(): BacklogSubjectPreferences {
  if (typeof window === 'undefined') {
    return { hiddenSubjects: [], customSubjects: [] };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_BACKLOG_SUBJECTS_KEY);
    if (!raw) return { hiddenSubjects: [], customSubjects: [] };
    const parsed = JSON.parse(raw) as Partial<BacklogSubjectPreferences> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { hiddenSubjects: [], customSubjects: [] };
    }
    const hiddenSubjects = Array.isArray(parsed.hiddenSubjects)
      ? parsed.hiddenSubjects.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : [];
    const customSubjects = Array.isArray(parsed.customSubjects)
      ? parsed.customSubjects.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : [];
    return {
      hiddenSubjects: Array.from(new Set(hiddenSubjects)),
      customSubjects: Array.from(new Set(customSubjects)),
    };
  } catch {
    return { hiddenSubjects: [], customSubjects: [] };
  }
}

export function saveLocalBacklogSubjectPreferences(prefs: BacklogSubjectPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_BACKLOG_SUBJECTS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLocalPhoneCopy(): void {
  clearLocalStateOnly();
  clearLocalRecordsCopy();
}

export function loadLocalQuestionMissions(): QuestionMission[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_QUESTION_MISSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sanitizeQuestionMissions(parsed as Partial<QuestionMission>[]);
  } catch {
    return [];
  }
}

export function saveLocalQuestionMissions(missions: QuestionMission[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_QUESTION_MISSIONS_KEY,
      JSON.stringify(sanitizeQuestionMissions(missions))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLocalQuestionMissionsCopy(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_QUESTION_MISSIONS_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export function loadLocalQuestionTemplates(): QuestionMissionTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_QUESTION_TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sanitizeQuestionTemplates(parsed as Partial<QuestionMissionTemplate>[]);
  } catch {
    return [];
  }
}

export function saveLocalQuestionTemplates(templates: QuestionMissionTemplate[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_QUESTION_TEMPLATES_KEY,
      JSON.stringify(sanitizeQuestionTemplates(templates))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLocalQuestionTemplatesCopy(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_QUESTION_TEMPLATES_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export function loadLocalMistakeCoachSummaries(): MistakeCoachSummary[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_MISTAKE_COACH_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sanitizeMistakeCoachSummaries(parsed as Partial<MistakeCoachSummary>[]);
  } catch {
    return [];
  }
}

export function saveLocalMistakeCoachSummaries(summaries: MistakeCoachSummary[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_MISTAKE_COACH_KEY,
      JSON.stringify(sanitizeMistakeCoachSummaries(summaries))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearLocalMistakeCoachSummariesCopy(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_MISTAKE_COACH_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

export function loadLocalStudyViewPreferences(): StudyViewPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_STUDY_VIEW_PREFERENCES, subjectOrder: [] };
  try {
    const raw = window.localStorage.getItem(STORAGE_STUDY_VIEW_PREFS_KEY);
    if (!raw) return { ...DEFAULT_STUDY_VIEW_PREFERENCES, subjectOrder: [] };
    return sanitizeStudyViewPreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_STUDY_VIEW_PREFERENCES, subjectOrder: [] };
  }
}

export function saveLocalStudyViewPreferences(prefs: StudyViewPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_STUDY_VIEW_PREFS_KEY,
      JSON.stringify(sanitizeStudyViewPreferences(prefs))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadLocalCoachChecklistState(todayDateKey: string): CoachDailyChecklistState {
  if (typeof window === 'undefined') {
    return { pinnedSummaryId: null, dateKey: todayDateKey, checkedIds: [] };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_COACH_CHECKLIST_KEY);
    if (!raw) return { pinnedSummaryId: null, dateKey: todayDateKey, checkedIds: [] };
    return sanitizeCoachDailyChecklistState(JSON.parse(raw), todayDateKey);
  } catch {
    return { pinnedSummaryId: null, dateKey: todayDateKey, checkedIds: [] };
  }
}

export function saveLocalCoachChecklistState(
  state: CoachDailyChecklistState,
  todayDateKey: string
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_COACH_CHECKLIST_KEY,
      JSON.stringify(sanitizeCoachDailyChecklistState(state, todayDateKey))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function hasStoredLocalState(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.localStorage.getItem(STORAGE_STATE_KEY) !== null ||
      window.localStorage.getItem(LEGACY_STORAGE_STATE_KEY) !== null
    );
  } catch {
    return false;
  }
}

export interface LocalStorageCategoryUsage {
  id: string;
  label: string;
  bytes: number;
  keys: string[];
}

export interface LocalStorageUsageReport {
  totalBytes: number;
  syncedCopyBytes: number;
  preferenceBytes: number;
  estimatedQuotaBytes: number;
  percentOfQuota: number;
  keyCount: number;
  categories: LocalStorageCategoryUsage[];
}

const SYNCED_LOCAL_DATA_KEYS: ReadonlyArray<{
  id: string;
  label: string;
  keys: readonly string[];
}> = [
  { id: 'state', label: 'Active Day', keys: [STORAGE_STATE_KEY, LEGACY_STORAGE_STATE_KEY] },
  { id: 'records', label: 'Archived Days', keys: [STORAGE_RECORDS_KEY, LEGACY_STORAGE_RECORDS_KEY] },
  { id: 'templates', label: 'Study Templates', keys: [STORAGE_TEMPLATES_KEY] },
  { id: 'schedule', label: 'Weekly Schedule', keys: [STORAGE_SCHEDULE_KEY] },
  { id: 'mistakes', label: 'Mistakes Log', keys: [STORAGE_MISTAKES_KEY] },
  { id: 'otherStuff', label: 'Other Stuff', keys: [STORAGE_OTHER_STUFF_KEY] },
  { id: 'backlog', label: 'Backlog Jobs', keys: [STORAGE_BACKLOG_KEY] },
  { id: 'stopwatchLogs', label: 'Stopwatch Logs', keys: [STORAGE_STOPWATCH_LOGS_KEY] },
  { id: 'questionMissions', label: 'Question Missions', keys: [STORAGE_QUESTION_MISSIONS_KEY] },
  { id: 'questionTemplates', label: 'Question Templates', keys: [STORAGE_QUESTION_TEMPLATES_KEY] },
  { id: 'mistakeCoachSummaries', label: 'Coach Summaries', keys: [STORAGE_MISTAKE_COACH_KEY] },
  { id: 'coachChatThreads', label: 'Coach Chat History', keys: ['ruvo_mistake_coach_threads_v1'] },
];

const ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024;

function utf8ByteLength(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  return str.length;
}

export function getLocalStorageUsageReport(): LocalStorageUsageReport {
  if (typeof window === 'undefined') {
    return {
      totalBytes: 0,
      syncedCopyBytes: 0,
      preferenceBytes: 0,
      estimatedQuotaBytes: ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES,
      percentOfQuota: 0,
      keyCount: 0,
      categories: [],
    };
  }

  try {
    const syncedKeySet = new Set<string>();
    const categories: LocalStorageCategoryUsage[] = [];
    let syncedCopyBytes = 0;

    for (const def of SYNCED_LOCAL_DATA_KEYS) {
      let categoryBytes = 0;
      const presentKeys: string[] = [];
      for (const k of def.keys) {
        syncedKeySet.add(k);
        const val = window.localStorage.getItem(k);
        if (val !== null) {
          categoryBytes += utf8ByteLength(k) + utf8ByteLength(val);
          presentKeys.push(k);
        }
      }
      if (categoryBytes > 0) {
        syncedCopyBytes += categoryBytes;
        categories.push({
          id: def.id,
          label: def.label,
          bytes: categoryBytes,
          keys: presentKeys,
        });
      }
    }

    let totalBytes = 0;
    let keyCount = 0;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (!k.startsWith('ruvo_') && !k.startsWith('mizan_')) continue;
      const val = window.localStorage.getItem(k) ?? '';
      totalBytes += utf8ByteLength(k) + utf8ByteLength(val);
      keyCount += 1;
    }

    const preferenceBytes = Math.max(0, totalBytes - syncedCopyBytes);
    const percentOfQuota = Math.min(
      100,
      Number(((totalBytes / ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES) * 100).toFixed(2))
    );

    return {
      totalBytes,
      syncedCopyBytes,
      preferenceBytes,
      estimatedQuotaBytes: ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES,
      percentOfQuota,
      keyCount,
      categories,
    };
  } catch {
    return {
      totalBytes: 0,
      syncedCopyBytes: 0,
      preferenceBytes: 0,
      estimatedQuotaBytes: ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES,
      percentOfQuota: 0,
      keyCount: 0,
      categories: [],
    };
  }
}

export function clearAllSyncedLocalCopies(options?: { keepStateAndRecords?: boolean }): void {
  if (typeof window === 'undefined') return;
  try {
    for (const def of SYNCED_LOCAL_DATA_KEYS) {
      if (options?.keepStateAndRecords && (def.id === 'state' || def.id === 'records')) {
        continue;
      }
      for (const k of def.keys) {
        window.localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage errors gracefully
  }
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function loadLocalSleepGoalMinutes(): number {
  if (typeof window === 'undefined') return DEFAULT_SLEEP_GOAL_MINUTES;
  try {
    const raw = window.localStorage.getItem(STORAGE_SLEEP_GOAL_KEY);
    if (!raw) return DEFAULT_SLEEP_GOAL_MINUTES;
    return sanitizeSleepGoalMinutes(Number(raw));
  } catch {
    return DEFAULT_SLEEP_GOAL_MINUTES;
  }
}

export function saveLocalSleepGoalMinutes(minutes: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_SLEEP_GOAL_KEY,
      String(sanitizeSleepGoalMinutes(minutes))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}


