import {
  addDaysToDateKey,
  formatHumanDayLabel,
  getLocalDateKey,
  LIMITS,
  normalizeSubject,
  PRAYER_LIST,
  roundMinutesValue,
  sanitizeFriendCount,
  sanitizeMinutes,
  sanitizeMultilineTitle,
  sanitizeDayNote,
  sanitizeNote,
  sanitizeText,
  SCORE_WEIGHTS,
  type DailyRecord,
  type DailyState,
  type DaySummary,
  type PrayersMap,
  type RetainedDeletedTaskTimer,
  type SharedElapsedSession,
  type SocialConnectionsMap,
  type StopwatchLogEntry,
  type StudyBreakdown,
  type StudySubtask,
  type StudyTask,
  type StudyTemplate,
  type SubtaskStats,
  type TrendAnalysis,
} from './tracker-shared.ts';
import {
  computeSleepMetrics,
  sanitizeSleepEntry,
} from './sleep-domain.ts';

export function createEmptyPrayers(): PrayersMap {
  return {
    fajr: false,
    dhuhr: false,
    asr: false,
    maghrib: false,
    isha: false,
  };
}

export function createEmptySocialConnections(): SocialConnectionsMap {
  return {
    talkedFiveFriends: { completed: false, note: '', count: 0 },
    calledFriend: { completed: false, note: '' },
  };
}

export function createInitialDailyState(now: Date = new Date()): DailyState {
  return {
    dayLabel: formatHumanDayLabel(now),
    dateKey: getLocalDateKey(now),
    studyTasks: [],
    prayers: createEmptyPrayers(),
    physicalActivity: { completed: false, note: '' },
    reviewVideo: { completed: false, note: '' },
    socialConnections: createEmptySocialConnections(),
    dayNote: '',
  };
}

export function createHydrationSafeState(): DailyState {
  return {
    dayLabel: 'Today',
    dateKey: '1970-01-01',
    studyTasks: [],
    prayers: createEmptyPrayers(),
    physicalActivity: { completed: false, note: '' },
    reviewVideo: { completed: false, note: '' },
    socialConnections: createEmptySocialConnections(),
    dayNote: '',
  };
}

export function sanitizeStudySubtasks(subtasks: StudySubtask[] | undefined): StudySubtask[] {
  if (!Array.isArray(subtasks)) return [];
  return subtasks
    .slice(0, LIMITS.MAX_SUBTASKS)
    .map((sub, idx) => {
      const cleanTitle = sanitizeMultilineTitle(sub?.title ?? '', LIMITS.MAX_TASK_TITLE_LEN);
      const cleanId =
        String(sub?.id || `sub-${idx}`)
          .replace(/[^a-zA-Z0-9_\-]/g, '')
          .slice(0, LIMITS.MAX_TASK_ID_LEN) || `sub-${idx}`;
      const isCancelled = Boolean(sub?.cancelled);
      const cleanSub: StudySubtask = {
        id: cleanId,
        title: cleanTitle || 'Untitled step',
        completed: isCancelled ? false : Boolean(sub?.completed),
      };
      if (isCancelled) {
        cleanSub.cancelled = true;
      }
      if (sub?.isBonus) {
        cleanSub.isBonus = true;
      }
      const planned = sanitizeMinutes(sub?.plannedMinutes);
      if (planned !== undefined) {
        cleanSub.plannedMinutes = planned;
      }
      const actual = sanitizeMinutes(sub?.actualMinutes);
      if (actual !== undefined) {
        cleanSub.actualMinutes = actual;
      }
      const subFocusAcc = sanitizeFocusSeconds(sub?.focusAccumulatedSec);
      if (subFocusAcc !== undefined) {
        cleanSub.focusAccumulatedSec = subFocusAcc;
      }
      const subFocusResumed = sanitizeTimerEpochMs(sub?.focusResumedAt);
      if (subFocusResumed !== undefined) {
        cleanSub.focusResumedAt = subFocusResumed;
      }
      if (typeof sub?.backlogStepId === 'string') {
        const cleanStepLink = sub.backlogStepId
          .replace(/[^a-zA-Z0-9_\-]/g, '')
          .slice(0, LIMITS.MAX_TASK_ID_LEN);
        if (cleanStepLink) {
          cleanSub.backlogStepId = cleanStepLink;
        }
      }
      return cleanSub;
    });
}

export function sanitizeStudyTemplate(
  tpl: Partial<StudyTemplate> | null | undefined,
  fallbackId = 'tpl_default'
): StudyTemplate | null {
  if (!tpl || typeof tpl !== 'object') return null;
  const cleanName = sanitizeText(tpl.name ?? '', LIMITS.MAX_TEMPLATE_NAME_LEN);
  const rawSteps = Array.isArray(tpl.steps) ? tpl.steps : [];
  const rawStepMinutes = Array.isArray(tpl.stepPlannedMinutes) ? tpl.stepPlannedMinutes : [];

  const cleanSteps: string[] = [];
  const cleanMinutes: number[] = [];

  for (let i = 0; i < rawSteps.length && cleanSteps.length < LIMITS.MAX_SUBTASKS; i++) {
    const cleanStep = sanitizeText(String(rawSteps[i] ?? ''), LIMITS.MAX_TASK_TITLE_LEN);
    if (cleanStep.length > 0) {
      cleanSteps.push(cleanStep);
      cleanMinutes.push(sanitizeMinutes(rawStepMinutes[i]) ?? 0);
    }
  }

  if (!cleanName || cleanSteps.length === 0) return null;

  const cleanId =
    String(tpl.id || fallbackId)
      .replace(/[^a-zA-Z0-9_\-]/g, '')
      .slice(0, LIMITS.MAX_TASK_ID_LEN) || fallbackId;

  const hasAnyStepTarget = cleanMinutes.some((m) => m > 0);

  const sanitized: StudyTemplate = {
    id: cleanId,
    name: cleanName,
    subject: normalizeSubject(tpl.subject),
    steps: cleanSteps,
    updatedAtMs:
      typeof tpl.updatedAtMs === 'number' && Number.isFinite(tpl.updatedAtMs)
        ? tpl.updatedAtMs
        : Date.now(),
  };

  if (hasAnyStepTarget) {
    sanitized.stepPlannedMinutes = cleanMinutes;
  }

  return sanitized;
}

export function sanitizeStudyTemplates(
  templates: Partial<StudyTemplate>[] | undefined
): StudyTemplate[] {
  if (!Array.isArray(templates)) return [];
  const out: StudyTemplate[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < templates.length && out.length < LIMITS.MAX_TEMPLATES; i++) {
    const clean = sanitizeStudyTemplate(templates[i], `tpl_${i}`);
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id);
      out.push(clean);
    }
  }
  return out;
}

export function buildSubtasksFromTemplate(
  template: StudyTemplate,
  idPrefix: string
): StudySubtask[] {
  const safePrefix =
    String(idPrefix || 'task').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 40) || 'task';
  return template.steps
    .slice(0, LIMITS.MAX_SUBTASKS)
    .map((step, idx) => {
      const planned = sanitizeMinutes(template.stepPlannedMinutes?.[idx]);
      const subtask: StudySubtask = {
        id: `${safePrefix}_sub_${idx}`,
        title: sanitizeText(step, LIMITS.MAX_TASK_TITLE_LEN) || 'Untitled step',
        completed: false,
      };
      if (planned !== undefined) {
        subtask.plannedMinutes = planned;
      }
      return subtask;
    });
}

export function getTemplatesForSubject(
  templates: StudyTemplate[],
  subject: string
): StudyTemplate[] {
  const target = normalizeSubject(subject).toLowerCase();
  return templates
    .filter((t) => normalizeSubject(t.subject).toLowerCase() === target)
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export function appendTemplateSubtasks(
  existingSubtasks: StudySubtask[] | undefined,
  template: StudyTemplate,
  idPrefix: string
): StudySubtask[] {
  const existing = Array.isArray(existingSubtasks) ? existingSubtasks : [];
  if (existing.length >= LIMITS.MAX_SUBTASKS) {
    return existing.slice(0, LIMITS.MAX_SUBTASKS);
  }
  const fresh = buildSubtasksFromTemplate(template, idPrefix);
  return [...existing, ...fresh].slice(0, LIMITS.MAX_SUBTASKS);
}

export function groupTemplatesBySubject(
  templates: StudyTemplate[],
  prioritySubject?: string
): Array<{ subject: string; templates: StudyTemplate[] }> {
  const groups = new Map<string, StudyTemplate[]>();
  const sorted = [...templates].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  for (const tpl of sorted) {
    const subj = normalizeSubject(tpl.subject);
    const list = groups.get(subj);
    if (list) {
      list.push(tpl);
    } else {
      groups.set(subj, [tpl]);
    }
  }
  const entries = Array.from(groups.entries()).map(([subject, list]) => ({
    subject,
    templates: list,
  }));
  const priorityLower = prioritySubject ? normalizeSubject(prioritySubject).toLowerCase() : null;
  entries.sort((a, b) => {
    if (priorityLower) {
      const aMatch = a.subject.toLowerCase() === priorityLower;
      const bMatch = b.subject.toLowerCase() === priorityLower;
      if (aMatch && !bMatch) return -1;
      if (!aMatch && bMatch) return 1;
    }
    return a.subject.localeCompare(b.subject);
  });
  return entries;
}

export interface DurationEval {
  status: 'none' | 'target-only' | 'logged-only' | 'on-time' | 'over-time';
  bonusRatio: number;
  bonusPct: number;
  label: string;
  detail?: string;
}

export interface ResolvedTaskDuration {
  plannedMinutes?: number;
  actualMinutes?: number;
  plannedFromSubtasks: boolean;
  actualFromSubtasks: boolean;
  hasPartialSubtaskActuals: boolean;
  hasSubtaskDurationPair: boolean;
  timedSubtasksCount: number;
}

function sanitizeSummedMinutes(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return undefined;
  const rounded = roundMinutesValue(num);
  if (rounded <= 0) return undefined;
  return Math.min(LIMITS.MAX_MINUTES * LIMITS.MAX_SUBTASKS, rounded);
}

/**
 * Resolves effective target (planned) and actual durations for a study task.
 * Any non-cancelled subtasks that have plannedMinutes (or actualMinutes) are summed
 * automatically to form the main task's duration for that dimension.
 * When subtasks have plannedMinutes but only a subset have actualMinutes logged,
 * `hasPartialSubtaskActuals` is flagged so partial logged time is not mislabeled as "early".
 */
export function resolveTaskDuration(task: StudyTask): ResolvedTaskDuration {
  const activeSubs = (task.subtasks ?? []).filter((s) => !s.cancelled);

  let subPlannedSum = 0;
  let subPlannedCount = 0;
  let subActualSum = 0;
  let subActualCount = 0;
  let plannedSubsMissingActual = 0;
  let hasSubtaskDurationPair = false;
  let timedSubtasksCount = 0;

  for (const s of activeSubs) {
    const sp = sanitizeMinutes(s.plannedMinutes);
    const sa = sanitizeMinutes(s.actualMinutes);
    if (sp || sa) timedSubtasksCount++;
    if (sp) {
      subPlannedSum += sp;
      subPlannedCount++;
      if (!sa) {
        plannedSubsMissingActual++;
      } else {
        hasSubtaskDurationPair = true;
      }
    }
    if (sa) {
      subActualSum += sa;
      subActualCount++;
    }
  }

  const plannedFromSubtasks = subPlannedCount > 0;
  const actualFromSubtasks = subActualCount > 0;
  const plannedMinutes = plannedFromSubtasks
    ? roundMinutesValue(subPlannedSum)
    : sanitizeMinutes(task.plannedMinutes);
  const actualMinutes = actualFromSubtasks
    ? roundMinutesValue(subActualSum)
    : sanitizeMinutes(task.actualMinutes);

  const hasPartialSubtaskActuals =
    plannedFromSubtasks && actualFromSubtasks && plannedSubsMissingActual > 0;

  return {
    plannedMinutes,
    actualMinutes,
    plannedFromSubtasks,
    actualFromSubtasks,
    hasPartialSubtaskActuals,
    hasSubtaskDurationPair,
    timedSubtasksCount,
  };
}

export interface EvaluateDurationOptions {
  hideBonusPct?: boolean;
  partialActuals?: boolean;
  allowSummedTotal?: boolean;
}

/**
 * Evaluates optional planned vs actual time duration on a task or subtask.
 * - On time or faster (actual <= planned): +10% base boost plus up to +5% for speed margin (+10%..+15% max)
 * - Over target (actual > planned): -3% pace adjustment to encourage working faster
 * - Missing either duration or not completed yet: 0 boost (strictly optional)
 */
export function evaluateDurationPerformance(
  plannedMinutes?: number,
  actualMinutes?: number,
  completed = false,
  options?: EvaluateDurationOptions
): DurationEval {
  const normalize = options?.allowSummedTotal ? sanitizeSummedMinutes : sanitizeMinutes;
  const planned = normalize(plannedMinutes);
  const actual = normalize(actualMinutes);

  if (planned && actual) {
    if (options?.partialActuals) {
      return {
        status: 'target-only',
        bonusRatio: 0,
        bonusPct: 0,
        label: `${actual}m logged · ${planned}m goal`,
        detail: `Target ${planned}m from subtasks · ${actual}m logged so far`,
      };
    }

    const diff = roundMinutesValue(actual - planned);
    const earlyDelta = roundMinutesValue(planned - actual);
    const timingText =
      diff < 0 ? `${earlyDelta}m early` : diff === 0 ? 'On time' : `${diff}m late`;
    const detail = `Target ${planned}m · Actual ${actual}m (${timingText})`;

    if (!completed) {
      return {
        status: actual <= planned ? 'on-time' : 'over-time',
        bonusRatio: 0,
        bonusPct: 0,
        label: `${actual}m (goal ${planned}m) · ${timingText}`,
        detail,
      };
    }
    if (actual <= planned) {
      const speedMargin = (planned - actual) / planned;
      const bonusRatio = Math.min(0.15, Number((0.1 + 0.05 * speedMargin).toFixed(4)));
      const bonusPct = Math.min(15, Math.round(bonusRatio * 100));
      return {
        status: 'on-time',
        bonusRatio,
        bonusPct,
        label: options?.hideBonusPct
          ? `${actual}m (goal ${planned}m) · ${timingText}`
          : `${actual}m (goal ${planned}m) · ${timingText} (+${bonusPct}%)`,
        detail,
      };
    }
    return {
      status: 'over-time',
      bonusRatio: -0.03,
      bonusPct: -3,
      label: options?.hideBonusPct
        ? `${actual}m (goal ${planned}m) · ${timingText}`
        : `${actual}m (goal ${planned}m) · ${timingText} (-3%)`,
      detail,
    };
  }

  if (planned) {
    return {
      status: 'target-only',
      bonusRatio: 0,
      bonusPct: 0,
      label: `${planned}m target`,
      detail: `Target duration: ${planned}m`,
    };
  }

  if (actual) {
    return {
      status: 'logged-only',
      bonusRatio: 0,
      bonusPct: 0,
      label: `${actual}m spent`,
      detail: `Actual time spent: ${actual}m`,
    };
  }

  return {
    status: 'none',
    bonusRatio: 0,
    bonusPct: 0,
    label: '',
  };
}

export function computeTaskCompletionFromSubtasks(
  subtasks: StudySubtask[] | undefined,
  fallbackCompleted = false
): boolean {
  const list = subtasks ?? [];
  if (list.length === 0) return fallbackCompleted;
  const activeRegular = list.filter((s) => !s.cancelled && !s.isBonus);
  if (activeRegular.length > 0) {
    return activeRegular.every((s) => s.completed);
  }
  const activeBonus = list.filter((s) => !s.cancelled && s.isBonus);
  if (activeBonus.length === 0) return false;
  return activeBonus.every((s) => s.completed);
}

export function computeTaskBaseProgress(task: StudyTask): number {
  const subs = task.subtasks ?? [];
  if (subs.length === 0) {
    return task.completed ? 1 : 0;
  }
  const activeRegular = subs.filter((s) => !s.cancelled && !s.isBonus);
  if (activeRegular.length > 0) {
    if (task.completed) return 1;
    const done = activeRegular.filter((s) => s.completed).length;
    return done / activeRegular.length;
  }
  const activeBonus = subs.filter((s) => !s.cancelled && s.isBonus);
  if (activeBonus.length === 0) return task.completed ? 1 : 0;
  if (task.completed) return 1;
  const doneBonus = activeBonus.filter((s) => s.completed).length;
  return doneBonus / activeBonus.length;
}

export function computeTaskProgress(task: StudyTask): number {
  const subs = task.subtasks ?? [];
  const base = computeTaskBaseProgress(task);

  const activeRegular = subs.filter((s) => !s.cancelled && !s.isBonus);
  const activeBonus = subs.filter((s) => !s.cancelled && s.isBonus);

  let bonusSubBoost = 0;
  if (activeRegular.length > 0 && activeBonus.length > 0) {
    const doneBonus = activeBonus.filter((s) => s.completed).length;
    bonusSubBoost = Math.min(0.45, doneBonus * 0.15);
  }

  let subTimeBoost = 0;
  const activeSubsCount = activeRegular.length > 0 ? activeRegular.length : activeBonus.length;
  if (activeSubsCount > 0) {
    const rawSubTimeSum = subs.reduce((sum, sub) => {
      if (sub.cancelled || !sub.completed) return sum;
      return (
        sum + evaluateDurationPerformance(sub.plannedMinutes, sub.actualMinutes, true).bonusRatio
      );
    }, 0);
    subTimeBoost = rawSubTimeSum / activeSubsCount;
  }

  const resolved = resolveTaskDuration(task);
  const taskTimeBoost =
    !resolved.hasSubtaskDurationPair && !resolved.hasPartialSubtaskActuals
      ? evaluateDurationPerformance(resolved.plannedMinutes, resolved.actualMinutes, task.completed, {
          allowSummedTotal: resolved.plannedFromSubtasks || resolved.actualFromSubtasks,
        }).bonusRatio
      : 0;

  return Math.max(
    0,
    Math.min(1.5, Number((base + bonusSubBoost + subTimeBoost + taskTimeBoost).toFixed(4)))
  );
}

export function computeStudyBreakdown(tasks: StudyTask[]): StudyBreakdown {
  const regularTasks = tasks.filter((t) => !t.isBonus);
  const bonusTasks = tasks.filter((t) => Boolean(t.isBonus));

  const regularTotal = regularTasks.length;
  const regularCompleted = regularTasks.filter((t) => t.completed).length;
  const bonusTasksTotal = bonusTasks.length;
  const bonusTasksCompleted = bonusTasks.filter((t) => t.completed).length;

  let baseRatio = 0;
  let effectiveRatio = 0;
  let bonusLiftRatio = 0;
  let timeBoostRatio = 0;

  if (regularTotal > 0) {
    const baseSum = regularTasks.reduce((sum, t) => sum + computeTaskBaseProgress(t), 0);
    const effectiveSum = regularTasks.reduce((sum, t) => sum + computeTaskProgress(t), 0);
    baseRatio = baseSum / regularTotal;
    const regularAvg = effectiveSum / regularTotal;

    const bonusTaskLift = bonusTasks.reduce(
      (sum, t) => sum + computeTaskProgress(t) * 0.25,
      0
    );
    const bonusTaskBaseLift = bonusTasks.reduce(
      (sum, t) => sum + computeTaskBaseProgress(t) * 0.25,
      0
    );

    const regularSubBonusSum = regularTasks.reduce((sum, t) => {
      const subs = t.subtasks ?? [];
      const activeReg = subs.filter((s) => !s.cancelled && !s.isBonus);
      const activeBon = subs.filter((s) => !s.cancelled && s.isBonus);
      if (activeReg.length > 0 && activeBon.length > 0) {
        return sum + Math.min(0.45, activeBon.filter((s) => s.completed).length * 0.15);
      }
      return sum;
    }, 0);

    effectiveRatio = Math.max(
      0,
      Math.min(1.5, Number((regularAvg + bonusTaskLift).toFixed(4)))
    );
    const maxBonusHeadroom = Math.max(0, Number((1.5 - baseRatio).toFixed(4)));
    bonusLiftRatio = Math.min(
      maxBonusHeadroom,
      Math.max(0, Number((bonusTaskBaseLift + regularSubBonusSum / regularTotal).toFixed(4)))
    );
    timeBoostRatio = Number((effectiveRatio - baseRatio - bonusLiftRatio).toFixed(4));
  } else if (bonusTasksTotal > 0) {
    const rawBaseBonus = bonusTasks.reduce(
      (sum, t) => sum + computeTaskBaseProgress(t) * 0.25,
      0
    );
    const rawEffBonus = bonusTasks.reduce(
      (sum, t) => sum + computeTaskProgress(t) * 0.25,
      0
    );
    baseRatio = 0;
    effectiveRatio = Math.max(0, Math.min(0.5, Number(rawEffBonus.toFixed(4))));
    bonusLiftRatio = Math.min(0.5, Math.max(0, Number(rawBaseBonus.toFixed(4))));
    timeBoostRatio = Number((effectiveRatio - bonusLiftRatio).toFixed(4));
  }

  let timedCompletedOnTime = 0;
  let timedCompletedOverTime = 0;
  let totalPlannedMinutes = 0;
  let totalActualMinutes = 0;

  for (const t of tasks) {
    const resolved = resolveTaskDuration(t);
    if (resolved.plannedMinutes) totalPlannedMinutes += resolved.plannedMinutes;
    if (resolved.actualMinutes) totalActualMinutes += resolved.actualMinutes;

    if (!resolved.hasSubtaskDurationPair && !resolved.hasPartialSubtaskActuals) {
      const tEval = evaluateDurationPerformance(
        resolved.plannedMinutes,
        resolved.actualMinutes,
        t.completed,
        { allowSummedTotal: resolved.plannedFromSubtasks || resolved.actualFromSubtasks }
      );
      if (t.completed && tEval.status === 'on-time') timedCompletedOnTime++;
      if (t.completed && tEval.status === 'over-time') timedCompletedOverTime++;
    }

    for (const s of t.subtasks ?? []) {
      if (s.cancelled) continue;
      const sPlanned = sanitizeMinutes(s.plannedMinutes);
      const sActual = sanitizeMinutes(s.actualMinutes);
      const sEval = evaluateDurationPerformance(sPlanned, sActual, s.completed);
      if (s.completed && sEval.status === 'on-time') timedCompletedOnTime++;
      if (s.completed && sEval.status === 'over-time') timedCompletedOverTime++;
    }
  }

  const basePct = Math.round((baseRatio + Number.EPSILON) * 100);
  const effectivePct = Math.round((effectiveRatio + Number.EPSILON) * 100);
  const bonusLiftPct = Math.min(
    Math.max(0, 150 - basePct),
    Math.round((bonusLiftRatio + Number.EPSILON) * 100)
  );
  const timeBoostPct = effectivePct - basePct - bonusLiftPct;

  return {
    regularTotal,
    regularCompleted,
    bonusTasksTotal,
    bonusTasksCompleted,
    baseRatio,
    effectiveRatio,
    basePct,
    effectivePct,
    bonusLiftPct,
    timeBoostPct,
    timedCompletedOnTime,
    timedCompletedOverTime,
    totalPlannedMinutes: roundMinutesValue(totalPlannedMinutes),
    totalActualMinutes: roundMinutesValue(totalActualMinutes),
  };
}

export function computeStudyProgressRatio(tasks: StudyTask[]): number {
  return computeStudyBreakdown(tasks).effectiveRatio;
}

export function computeRecordStudyProgressPct(
  record: Pick<DailyRecord, 'studyCompleted' | 'studyTotal' | 'studyTasks'>
): number {
  if (Array.isArray(record.studyTasks) && record.studyTasks.length > 0) {
    return computeStudyBreakdown(record.studyTasks).effectivePct;
  }
  return record.studyTotal > 0 ? Math.round((record.studyCompleted / record.studyTotal) * 100) : 0;
}

export function computeRecordStudyBasePct(
  record: Pick<DailyRecord, 'studyCompleted' | 'studyTotal' | 'studyTasks'>
): number {
  if (Array.isArray(record.studyTasks) && record.studyTasks.length > 0) {
    return computeStudyBreakdown(record.studyTasks).basePct;
  }
  return record.studyTotal > 0 ? Math.round((record.studyCompleted / record.studyTotal) * 100) : 0;
}

export function reorderStudyTask(
  tasks: StudyTask[],
  taskId: string,
  destination: 'up' | 'down' | string
): StudyTask[] {
  const fromIdx = tasks.findIndex((t) => t.id === taskId);
  if (fromIdx === -1) return tasks;
  const subj = normalizeSubject(tasks[fromIdx].subject);

  if (destination === 'up' || destination === 'down') {
    const step = destination === 'up' ? -1 : 1;
    let targetIdx = -1;
    for (let i = fromIdx + step; i >= 0 && i < tasks.length; i += step) {
      if (normalizeSubject(tasks[i].subject) === subj) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx === -1) return tasks;
    const next = [...tasks];
    const tmp = next[fromIdx];
    next[fromIdx] = next[targetIdx];
    next[targetIdx] = tmp;
    return next;
  }

  const toIdx = tasks.findIndex((t) => t.id === destination);
  if (toIdx === -1 || toIdx === fromIdx) return tasks;
  if (normalizeSubject(tasks[toIdx].subject) !== subj) return tasks;
  const next = [...tasks];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function reorderStudySubtask(
  subtasks: StudySubtask[],
  subtaskId: string,
  destination: 'up' | 'down' | string
): StudySubtask[] {
  const fromIdx = subtasks.findIndex((s) => s.id === subtaskId);
  if (fromIdx === -1) return subtasks;

  let toIdx = -1;
  if (destination === 'up') {
    toIdx = fromIdx - 1;
  } else if (destination === 'down') {
    toIdx = fromIdx + 1;
  } else {
    toIdx = subtasks.findIndex((s) => s.id === destination);
  }

  if (toIdx < 0 || toIdx >= subtasks.length || toIdx === fromIdx) {
    return subtasks;
  }
  const next = [...subtasks];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function sanitizeTimerEpochMs(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num)) return undefined;
  const floored = Math.floor(num);
  if (floored < 1 || floored > LIMITS.MAX_TIMER_EPOCH_MS) return undefined;
  return floored;
}

export function sanitizeFocusSeconds(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num)) return undefined;
  const floored = Math.floor(num);
  if (floored < 0) return 0;
  return Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, floored);
}

function sanitizeOptionalSubtaskId(rawId: unknown): string {
  if (typeof rawId !== 'string') return '';
  return rawId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, LIMITS.MAX_TASK_ID_LEN);
}

export function sanitizeFocusSplitsWithLabels(
  rawSplits: unknown,
  rawLabels?: unknown,
  rawSubtaskIds?: unknown
): { splits: number[]; labels: string[]; subtaskIds: string[] } {
  if (!Array.isArray(rawSplits)) return { splits: [], labels: [], subtaskIds: [] };
  const labelsArr = Array.isArray(rawLabels) ? rawLabels : [];
  const subtaskIdsArr = Array.isArray(rawSubtaskIds) ? rawSubtaskIds : [];
  const splits: number[] = [];
  const labels: string[] = [];
  const subtaskIds: string[] = [];
  for (let i = 0; i < rawSplits.length && splits.length < LIMITS.MAX_FOCUS_SPLITS; i++) {
    const sec = sanitizeFocusSeconds(rawSplits[i]);
    if (sec !== undefined) {
      splits.push(sec);
      const rawLabel = labelsArr[i];
      labels.push(
        typeof rawLabel === 'string'
          ? sanitizeText(rawLabel, LIMITS.MAX_TASK_TITLE_LEN)
          : ''
      );
      subtaskIds.push(sanitizeOptionalSubtaskId(subtaskIdsArr[i]));
    }
  }
  return { splits, labels, subtaskIds };
}

export function sanitizeFocusSplits(raw: unknown): number[] {
  return sanitizeFocusSplitsWithLabels(raw).splits;
}

export function sanitizeStudyTasks(tasks: StudyTask[]): StudyTask[] {
  return tasks
    .slice(0, LIMITS.MAX_STUDY_TASKS)
    .map((task, idx) => {
      const cleanTitle = sanitizeMultilineTitle(task.title, LIMITS.MAX_TASK_TITLE_LEN);
      const cleanId =
        String(task.id || `task-${idx}`)
          .replace(/[^a-zA-Z0-9_\-]/g, '')
          .slice(0, LIMITS.MAX_TASK_ID_LEN) || `task-${idx}`;
      const cleanTask: StudyTask = {
        id: cleanId,
        title: cleanTitle || 'Untitled study item',
        completed: Boolean(task.completed),
        subject: normalizeSubject(task.subject),
        subtasks: sanitizeStudySubtasks(task.subtasks),
      };
      if (task.isBonus) {
        cleanTask.isBonus = true;
      }
      const planned = sanitizeMinutes(task.plannedMinutes);
      if (planned !== undefined) {
        cleanTask.plannedMinutes = planned;
      }
      const actual = sanitizeMinutes(task.actualMinutes);
      if (actual !== undefined) {
        cleanTask.actualMinutes = actual;
      }
      if (typeof task.backlogJobId === 'string') {
        const cleanJobLink = task.backlogJobId
          .replace(/[^a-zA-Z0-9_\-]/g, '')
          .slice(0, LIMITS.MAX_TASK_ID_LEN);
        if (cleanJobLink) {
          cleanTask.backlogJobId = cleanJobLink;
        }
      }
      const timerStartedAt = sanitizeTimerEpochMs(task.timerStartedAt);
      const focusAccumulatedSec = sanitizeFocusSeconds(task.focusAccumulatedSec);
      const focusCheckpointSec = sanitizeFocusSeconds(task.focusCheckpointSec);
      if (timerStartedAt !== undefined) {
        cleanTask.timerStartedAt = timerStartedAt;
        if (focusAccumulatedSec !== undefined) {
          cleanTask.focusAccumulatedSec = focusAccumulatedSec;
        }
        if (focusCheckpointSec !== undefined) {
          cleanTask.focusCheckpointSec = focusCheckpointSec;
        }
        const {
          splits: focusSplits,
          labels: focusSplitLabels,
          subtaskIds: rawFocusSplitSubtaskIds,
        } = sanitizeFocusSplitsWithLabels(
          task.focusSplits,
          task.focusSplitLabels,
          task.focusSplitSubtaskIds
        );
        if (focusSplits.length > 0) {
          cleanTask.focusSplits = focusSplits;
          if (focusSplitLabels.some(Boolean)) {
            cleanTask.focusSplitLabels = focusSplitLabels;
          }
          const validSubtaskIds = new Set((cleanTask.subtasks ?? []).map((s) => s.id));
          const focusSplitSubtaskIds = rawFocusSplitSubtaskIds.map((id) =>
            id && validSubtaskIds.has(id) ? id : ''
          );
          if (focusSplitSubtaskIds.some(Boolean)) {
            cleanTask.focusSplitSubtaskIds = focusSplitSubtaskIds;
          }
        }
        const timerFinishedAt = sanitizeTimerEpochMs(task.timerFinishedAt);
        if (timerFinishedAt !== undefined) {
          cleanTask.timerFinishedAt = Math.max(timerStartedAt, timerFinishedAt);
        } else {
          const focusResumedAt = sanitizeTimerEpochMs(task.focusResumedAt);
          if (focusResumedAt !== undefined) {
            cleanTask.focusResumedAt = Math.max(timerStartedAt, focusResumedAt);
          }
        }
      } else if (
        focusAccumulatedSec !== undefined &&
        focusAccumulatedSec > 0 &&
        (cleanTask.actualMinutes !== undefined ||
          cleanTask.subtasks?.some((s) => !s.cancelled && s.actualMinutes !== undefined))
      ) {
        cleanTask.focusAccumulatedSec = focusAccumulatedSec;
        if (focusCheckpointSec !== undefined) {
          cleanTask.focusCheckpointSec = Math.min(focusAccumulatedSec, focusCheckpointSec);
        }
      }
      return cleanTask;
    });
}

export function sanitizeSocialConnections(
  raw?: Partial<SocialConnectionsMap> | null
): SocialConnectionsMap {
  const count = sanitizeFriendCount(raw?.talkedFiveFriends?.count);
  const talkedDone = Boolean(raw?.talkedFiveFriends?.completed);
  return {
    talkedFiveFriends: {
      completed: talkedDone,
      note: sanitizeNote(raw?.talkedFiveFriends?.note ?? '', LIMITS.MAX_NOTE_LEN),
      count: talkedDone && count === 0 ? 5 : count,
    },
    calledFriend: {
      completed: Boolean(raw?.calledFriend?.completed),
      note: sanitizeNote(raw?.calledFriend?.note ?? '', LIMITS.MAX_NOTE_LEN),
    },
  };
}

export function sanitizeRetainedTaskTimers(
  raw: unknown
): RetainedDeletedTaskTimer[] {
  if (!Array.isArray(raw)) return [];
  const out: RetainedDeletedTaskTimer[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < LIMITS.MAX_RETAINED_TASK_TIMERS; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<RetainedDeletedTaskTimer>;
    const timerStartedAt = sanitizeTimerEpochMs(rec.timerStartedAt);
    if (timerStartedAt === undefined) continue;
    const taskId =
      String(rec.taskId || `deleted-${i}`)
        .replace(/[^a-zA-Z0-9_\-]/g, '')
        .slice(0, LIMITS.MAX_TASK_ID_LEN) || `deleted-${i}`;
    if (seen.has(taskId)) continue;
    const taskTitle = sanitizeText(rec.taskTitle ?? '', LIMITS.MAX_TASK_TITLE_LEN);
    if (!taskTitle) continue;
    const subject = normalizeSubject(rec.subject);
    const rawFinished = sanitizeTimerEpochMs(rec.timerFinishedAt);
    const timerFinishedAt =
      rawFinished !== undefined ? Math.max(timerStartedAt, rawFinished) : undefined;
    const rawDeleted = sanitizeTimerEpochMs(rec.deletedAtMs);
    const deletedAtMs = Math.max(timerStartedAt, rawDeleted ?? timerFinishedAt ?? timerStartedAt);
    const focusedSec = sanitizeFocusSeconds(rec.focusedSec) ?? 0;
    seen.add(taskId);
    const cleanEntry: RetainedDeletedTaskTimer = {
      taskId,
      taskTitle,
      subject,
      timerStartedAt,
      focusedSec,
      deletedAtMs,
    };
    if (timerFinishedAt !== undefined) {
      cleanEntry.timerFinishedAt = timerFinishedAt;
    }
    out.push(cleanEntry);
  }
  return out;
}

export function mergeRetainedTaskTimers(
  primary: RetainedDeletedTaskTimer[] | undefined,
  secondary: RetainedDeletedTaskTimer[] | undefined
): RetainedDeletedTaskTimer[] {
  const byId = new Map<string, RetainedDeletedTaskTimer>();
  for (const list of [sanitizeRetainedTaskTimers(primary), sanitizeRetainedTaskTimers(secondary)]) {
    for (const entry of list) {
      const existing = byId.get(entry.taskId);
      if (!existing) {
        byId.set(entry.taskId, entry);
      } else {
        const timerStartedAt = Math.min(existing.timerStartedAt, entry.timerStartedAt);
        let timerFinishedAt: number | undefined;
        if (existing.timerFinishedAt !== undefined && entry.timerFinishedAt !== undefined) {
          timerFinishedAt = Math.max(
            timerStartedAt,
            existing.timerFinishedAt,
            entry.timerFinishedAt
          );
        } else if (existing.timerFinishedAt !== undefined) {
          timerFinishedAt = Math.max(timerStartedAt, existing.timerFinishedAt);
        } else if (entry.timerFinishedAt !== undefined) {
          timerFinishedAt = Math.max(timerStartedAt, entry.timerFinishedAt);
        }
        const deletedAtMs = Math.max(timerStartedAt, existing.deletedAtMs, entry.deletedAtMs);
        // Prefer the lower focusedSec so an explicit "delete focus time" (0) wins over stale copies.
        const focusedSec = Math.min(existing.focusedSec, entry.focusedSec);
        const merged: RetainedDeletedTaskTimer = {
          taskId: existing.taskId,
          taskTitle: existing.taskTitle,
          subject: existing.subject,
          timerStartedAt,
          deletedAtMs,
          focusedSec,
        };
        if (timerFinishedAt !== undefined) {
          merged.timerFinishedAt = timerFinishedAt;
        }
        byId.set(entry.taskId, merged);
      }
    }
  }
  return Array.from(byId.values()).slice(0, LIMITS.MAX_RETAINED_TASK_TIMERS);
}

export function sealRetainedTaskTimers(
  timers: RetainedDeletedTaskTimer[] | undefined,
  nowMs: number = Date.now()
): RetainedDeletedTaskTimer[] {
  const safeNow = sanitizeTimerEpochMs(nowMs) ?? Math.floor(Date.now());
  return sanitizeRetainedTaskTimers(timers).map((entry) => {
    if (entry.timerFinishedAt !== undefined) return entry;
    return {
      ...entry,
      timerFinishedAt: Math.max(entry.timerStartedAt, safeNow),
    };
  });
}

export function buildRetainedTaskTimer(
  task: StudyTask,
  options: { keepFocus: boolean; nowMs?: number }
): RetainedDeletedTaskTimer | null {
  const timerStartedAt = sanitizeTimerEpochMs(task.timerStartedAt);
  if (timerStartedAt === undefined) return null;
  const safeNow = sanitizeTimerEpochMs(options.nowMs) ?? Math.floor(Date.now());
  const snap = computeStudyTaskTimings(task, safeNow);
  const existingFinished = sanitizeTimerEpochMs(task.timerFinishedAt);
  const deletedAtMs = Math.max(timerStartedAt, safeNow);
  const taskId =
    String(task.id || `deleted_${safeNow}`)
      .replace(/[^a-zA-Z0-9_\-]/g, '')
      .slice(0, LIMITS.MAX_TASK_ID_LEN) || `deleted_${safeNow}`;
  const taskTitle = sanitizeText(task.title ?? '', LIMITS.MAX_TASK_TITLE_LEN) || 'Deleted task';
  const entry: RetainedDeletedTaskTimer = {
    taskId,
    taskTitle,
    subject: normalizeSubject(task.subject),
    timerStartedAt,
    focusedSec: options.keepFocus ? snap.focusedSec : 0,
    deletedAtMs,
  };
  // Preserve timerFinishedAt if the task was already stopped/finished; omit while active so
  // the shared elapsed clock continues running independently until Save & Stop or Finish.
  if (existingFinished !== undefined) {
    entry.timerFinishedAt = Math.max(timerStartedAt, existingFinished);
  }
  return entry;
}

export function sanitizeDailyState(
  state: DailyState,
  fallbackDate: Date = new Date()
): DailyState {
  const dateKey = LIMITS.DATE_KEY_REGEX.test(state.dateKey)
    ? state.dateKey
    : getLocalDateKey(fallbackDate);
  const dayLabel =
    sanitizeText(state.dayLabel, LIMITS.MAX_DAY_LABEL_LEN) || formatHumanDayLabel(fallbackDate);
  const retainedTaskTimers = sanitizeRetainedTaskTimers(state.retainedTaskTimers);

  const clean: DailyState = {
    dayLabel,
    dateKey,
    studyTasks: sanitizeStudyTasks(Array.isArray(state.studyTasks) ? state.studyTasks : []),
    prayers: {
      fajr: Boolean(state.prayers?.fajr),
      dhuhr: Boolean(state.prayers?.dhuhr),
      asr: Boolean(state.prayers?.asr),
      maghrib: Boolean(state.prayers?.maghrib),
      isha: Boolean(state.prayers?.isha),
    },
    physicalActivity: {
      completed: Boolean(state.physicalActivity?.completed),
      note: sanitizeNote(state.physicalActivity?.note ?? '', LIMITS.MAX_NOTE_LEN),
    },
    reviewVideo: {
      completed: Boolean(state.reviewVideo?.completed),
      note: sanitizeNote(state.reviewVideo?.note ?? '', LIMITS.MAX_NOTE_LEN),
    },
    socialConnections: sanitizeSocialConnections(state.socialConnections),
    dayNote: sanitizeDayNote(state.dayNote ?? ''),
  };

  if (retainedTaskTimers.length > 0) {
    clean.retainedTaskTimers = retainedTaskTimers;
  }

  const sharedElapsedStartedAt = sanitizeTimerEpochMs(state.sharedElapsedStartedAt);
  if (sharedElapsedStartedAt !== undefined) {
    clean.sharedElapsedStartedAt = sharedElapsedStartedAt;
    const rawSharedStoppedAt = sanitizeTimerEpochMs(state.sharedElapsedStoppedAt);
    if (rawSharedStoppedAt !== undefined) {
      clean.sharedElapsedStoppedAt = Math.max(sharedElapsedStartedAt, rawSharedStoppedAt);
    }
  }

  const cleanSleep = sanitizeSleepEntry(state.sleep);
  if (cleanSleep) {
    clean.sleep = cleanSleep;
  }

  return clean;
}

export function computeSubtaskStats(tasks: StudyTask[]): SubtaskStats {
  let total = 0;
  let completed = 0;
  let skipped = 0;
  let remaining = 0;
  let bonusTotal = 0;
  let bonusCompleted = 0;

  for (const task of tasks) {
    const subs = task.subtasks ?? [];
    for (const sub of subs) {
      total++;
      if (sub.isBonus && !sub.cancelled) {
        bonusTotal++;
        if (sub.completed) bonusCompleted++;
      }
      if (sub.cancelled) {
        skipped++;
      } else if (sub.completed) {
        completed++;
      } else {
        remaining++;
      }
    }
  }

  const activeTotal = completed + remaining;
  const completionPct = activeTotal > 0 ? Math.round((completed / activeTotal) * 100) : 0;
  const skippedPct = total > 0 ? Math.round((skipped / total) * 100) : 0;

  return {
    total,
    completed,
    skipped,
    remaining,
    activeTotal,
    bonusTotal,
    bonusCompleted,
    completionPct,
    skippedPct,
  };
}

export function computeDaySummary(state: DailyState): DaySummary {
  const studyTotal = state.studyTasks.length;
  const studyCompleted = state.studyTasks.filter((t) => t.completed).length;
  const studyBreakdown = computeStudyBreakdown(state.studyTasks);

  const regularTasks = state.studyTasks.filter((t) => !t.isBonus);
  const totalTaskProgress = regularTasks.reduce(
    (sum, task) => sum + computeTaskBaseProgress(task),
    0
  );
  const studyEquivalentCompleted = Number(totalTaskProgress.toFixed(2));
  const studyBasePct = studyBreakdown.basePct;
  const studyPct = studyBreakdown.effectivePct;
  const subtasks = computeSubtaskStats(state.studyTasks);

  const prayersTotal = 5;
  const prayersCompleted = PRAYER_LIST.reduce(
    (acc, p) => (state.prayers[p.key] ? acc + 1 : acc),
    0
  );
  const prayersPct = Math.round((prayersCompleted / prayersTotal) * 100);

  const physicalDone = Boolean(state.physicalActivity.completed);
  const videoDone = Boolean(state.reviewVideo.completed);
  const friendsTalkedDone = Boolean(state.socialConnections?.talkedFiveFriends?.completed);
  const friendsCalledDone = Boolean(state.socialConnections?.calledFriend?.completed);
  const habitsCompleted =
    (physicalDone ? 1 : 0) +
    (videoDone ? 1 : 0) +
    (friendsTalkedDone ? 1 : 0) +
    (friendsCalledDone ? 1 : 0);
  const habitsTotal = 4;

  const sleepMetrics = computeSleepMetrics(state.sleep, state.dateKey);
  const wakeTargetDone = sleepMetrics.wakeTarget.hit;
  const sleepDurationMinutes = sleepMetrics.durationMinutes;

  let overallScore: number;
  const nonStudyMax =
    SCORE_WEIGHTS.PRAYERS +
    SCORE_WEIGHTS.SLEEP +
    SCORE_WEIGHTS.FRIENDS_TALK +
    SCORE_WEIGHTS.FRIENDS_CALL +
    SCORE_WEIGHTS.PHYSICAL +
    SCORE_WEIGHTS.VIDEO;

  const nonStudyEarned =
    (prayersCompleted / prayersTotal) * SCORE_WEIGHTS.PRAYERS +
    (wakeTargetDone ? SCORE_WEIGHTS.SLEEP : 0) +
    (friendsTalkedDone ? SCORE_WEIGHTS.FRIENDS_TALK : 0) +
    (friendsCalledDone ? SCORE_WEIGHTS.FRIENDS_CALL : 0) +
    (physicalDone ? SCORE_WEIGHTS.PHYSICAL : 0) +
    (videoDone ? SCORE_WEIGHTS.VIDEO : 0);

  if (studyBreakdown.regularTotal > 0) {
    const weighted = studyBreakdown.effectiveRatio * SCORE_WEIGHTS.STUDY + nonStudyEarned;
    overallScore = Math.min(LIMITS.MAX_SCORE_WITH_BONUS, Math.round(weighted));
  } else {
    const scaledBase = (nonStudyEarned / nonStudyMax) * 100;
    const bonusStudyBoost = studyBreakdown.effectiveRatio * SCORE_WEIGHTS.STUDY;
    overallScore = Math.min(
      LIMITS.MAX_SCORE_WITH_BONUS,
      Math.round(scaledBase + bonusStudyBoost)
    );
  }

  const hasPartialOrBonus =
    studyPct !== (studyTotal > 0 ? Math.round((studyCompleted / studyTotal) * 100) : 0);
  const studySegment = hasPartialOrBonus
    ? `${studyPct}% Study (${studyCompleted}/${studyTotal} full)`
    : `${studyCompleted}/${studyTotal} Study`;
  const sleepSegment = wakeTargetDone
    ? ' · Wake 5–7 AM ✓'
    : sleepMetrics.durationLabel
      ? ` · ${sleepMetrics.durationLabel} sleep`
      : '';
  const summaryText = `${studySegment} · ${prayersCompleted}/5 Prayers · ${habitsCompleted}/4 Recharge & Friends${sleepSegment}`;

  return {
    studyCompleted,
    studyEquivalentCompleted,
    studyTotal,
    studyBasePct,
    studyPct,
    studyBreakdown,
    subtasks,
    prayersCompleted,
    prayersTotal,
    prayersPct,
    habitsCompleted,
    habitsTotal,
    physicalDone,
    videoDone,
    friendsTalkedDone,
    friendsCalledDone,
    wakeTargetDone,
    sleepDurationMinutes,
    overallScore,
    summaryText,
  };
}

export type NextDayMode = 'manual' | 'auto';

export function resolveNextDayDate(
  currentDateKey: string,
  mode: NextDayMode = 'manual',
  now: Date = new Date()
): { dateKey: string; dayLabel: string } {
  const target =
    mode === 'auto'
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0)
      : addDaysToDateKey(currentDateKey, 1, now);
  return {
    dateKey: getLocalDateKey(target),
    dayLabel: formatHumanDayLabel(target),
  };
}

function buildCarriedOverTasks(tasks: StudyTask[], stamp: number): StudyTask[] {
  return tasks
    .filter((t) => !t.completed)
    .map((t, idx) => {
      const carried: StudyTask = {
        id: `carry_${stamp}_${idx}`,
        title: t.title,
        completed: false,
        subject: normalizeSubject(t.subject),
        ...(t.isBonus ? { isBonus: true } : {}),
        ...(sanitizeMinutes(t.plannedMinutes) !== undefined
          ? { plannedMinutes: sanitizeMinutes(t.plannedMinutes) }
          : {}),
        ...(sanitizeMinutes(t.actualMinutes) !== undefined
          ? { actualMinutes: sanitizeMinutes(t.actualMinutes) }
          : {}),
        subtasks: sanitizeStudySubtasks(t.subtasks).map((s, sIdx) => ({
          id: `csub_${stamp}_${idx}_${sIdx}`,
          title: s.title,
          completed: s.completed,
          ...(s.cancelled ? { cancelled: true } : {}),
          ...(s.isBonus ? { isBonus: true } : {}),
          ...(s.plannedMinutes !== undefined ? { plannedMinutes: s.plannedMinutes } : {}),
          ...(s.actualMinutes !== undefined ? { actualMinutes: s.actualMinutes } : {}),
        })),
      };
      // Reset the live watch dial cleanly on Start New Day: yesterday's timer history
      // stays preserved inside archivedRecord, while carried-over tasks start fresh at 00:00.
      return carried;
    });
}

export interface ArchiveOptions {
  recordId?: string;
  overrideDayLabel?: string;
  carryOverUnfinishedStudy?: boolean;
  nextDayMode?: NextDayMode;
  now?: Date;
}

export function archiveAndResetDay(
  currentState: DailyState,
  options: ArchiveOptions = {}
): { archivedRecord: DailyRecord; nextDayState: DailyState } {
  const now = options.now ?? new Date();
  const cleanState = sanitizeDailyState(currentState, now);
  const summary = computeDaySummary(cleanState);

  const dayLabel = options.overrideDayLabel
    ? sanitizeText(options.overrideDayLabel, LIMITS.MAX_DAY_LABEL_LEN) || cleanState.dayLabel
    : cleanState.dayLabel;

  const rawId = options.recordId ?? `rec_${cleanState.dateKey}_${now.getTime()}`;
  const safeId = rawId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128) || `rec_${now.getTime()}`;

  const archivedRecord: DailyRecord = {
    id: safeId,
    dayLabel,
    dateKey: cleanState.dateKey,
    studyCompleted: summary.studyCompleted,
    studyTotal: summary.studyTotal,
    prayersCompleted: summary.prayersCompleted,
    prayersTotal: 5,
    physicalDone: summary.physicalDone,
    videoDone: summary.videoDone,
    friendsTalkedDone: summary.friendsTalkedDone,
    friendsTalkedCount: sanitizeFriendCount(cleanState.socialConnections.talkedFiveFriends.count),
    friendsCalledDone: summary.friendsCalledDone,
    overallScore: summary.overallScore,
    studyTasks: cleanState.studyTasks,
    prayers: { ...cleanState.prayers },
    physicalNote: cleanState.physicalActivity.note.trim(),
    videoNote: cleanState.reviewVideo.note.trim(),
    friendsTalkedNote: cleanState.socialConnections.talkedFiveFriends.note.trim(),
    friendsCalledNote: cleanState.socialConnections.calledFriend.note.trim(),
    dayNote: cleanState.dayNote.trim(),
    archivedAtMs: now.getTime(),
  };

  if (cleanState.retainedTaskTimers && cleanState.retainedTaskTimers.length > 0) {
    archivedRecord.retainedTaskTimers = sealRetainedTaskTimers(
      cleanState.retainedTaskTimers,
      now.getTime()
    );
  }

  if (cleanState.sleep) {
    archivedRecord.sleep = { ...cleanState.sleep };
  }

  const carriedTasks: StudyTask[] = options.carryOverUnfinishedStudy
    ? buildCarriedOverTasks(cleanState.studyTasks, now.getTime())
    : [];

  const nextDates = resolveNextDayDate(
    cleanState.dateKey,
    options.nextDayMode ?? 'manual',
    now
  );

  const nextDayState: DailyState = {
    dayLabel: nextDates.dayLabel,
    dateKey: nextDates.dateKey,
    studyTasks: carriedTasks,
    prayers: createEmptyPrayers(),
    physicalActivity: { completed: false, note: '' },
    reviewVideo: { completed: false, note: '' },
    socialConnections: createEmptySocialConnections(),
    dayNote: '',
  };

  return { archivedRecord, nextDayState };
}

export function dropAndJumpToToday(
  currentState: DailyState,
  options: { carryOverUnfinishedStudy?: boolean; now?: Date } = {}
): DailyState {
  const now = options.now ?? new Date();
  const cleanState = sanitizeDailyState(currentState, now);
  const carriedTasks = options.carryOverUnfinishedStudy
    ? buildCarriedOverTasks(cleanState.studyTasks, now.getTime())
    : [];
  const todayDates = resolveNextDayDate(cleanState.dateKey, 'auto', now);
  return {
    dayLabel: todayDates.dayLabel,
    dateKey: todayDates.dateKey,
    studyTasks: carriedTasks,
    prayers: createEmptyPrayers(),
    physicalActivity: { completed: false, note: '' },
    reviewVideo: { completed: false, note: '' },
    socialConnections: createEmptySocialConnections(),
    dayNote: '',
  };
}

export function computeTrendAnalysis(records: DailyRecord[]): TrendAnalysis {
  if (records.length === 0) {
    return {
      totalDays: 0,
      averageScore: 0,
      averagePrayers: 0,
      averageStudyRate: 0,
      averageSubtaskRate: 0,
      subtasks: computeSubtaskStats([]),
      currentPrayerStreak: 0,
      longestPrayerStreak: 0,
      bestDay: null,
      trendDelta: 0,
      trendLabel: 'Archive your first day to start the curve',
    };
  }

  const ordered = [...records].sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
    return a.archivedAtMs - b.archivedAtMs;
  });

  const totalDays = ordered.length;
  const averageScore = Math.round(
    ordered.reduce((sum, r) => sum + r.overallScore, 0) / totalDays
  );
  const averagePrayers = Number(
    (ordered.reduce((sum, r) => sum + r.prayersCompleted, 0) / totalDays).toFixed(1)
  );

  const daysWithStudy = ordered.filter(
    (r) => r.studyTotal > 0 || (Array.isArray(r.studyTasks) && r.studyTasks.length > 0)
  );
  const averageStudyRate =
    daysWithStudy.length > 0
      ? Math.round(
          daysWithStudy.reduce((sum, r) => sum + computeRecordStudyProgressPct(r), 0) /
            daysWithStudy.length
        )
      : 0;

  const subtasks = computeSubtaskStats(ordered.flatMap((r) => r.studyTasks ?? []));
  const perDaySubtaskStats = ordered
    .map((r) => computeSubtaskStats(r.studyTasks ?? []))
    .filter((s) => s.activeTotal > 0);
  const averageSubtaskRate =
    perDaySubtaskStats.length > 0
      ? Math.round(
          perDaySubtaskStats.reduce((sum, s) => sum + s.completionPct, 0) /
            perDaySubtaskStats.length
        )
      : 0;

  let currentPrayerStreak = 0;
  for (let i = ordered.length - 1; i >= 0; i--) {
    if (ordered[i].prayersCompleted === 5) {
      currentPrayerStreak++;
    } else {
      break;
    }
  }

  let longestPrayerStreak = 0;
  let runningStreak = 0;
  for (const r of ordered) {
    if (r.prayersCompleted === 5) {
      runningStreak++;
      if (runningStreak > longestPrayerStreak) {
        longestPrayerStreak = runningStreak;
      }
    } else {
      runningStreak = 0;
    }
  }

  const bestDay = ordered.reduce((best, r) =>
    r.overallScore >= best.overallScore ? r : best
  );

  let trendDelta = 0;
  if (ordered.length >= 2) {
    const split = Math.max(1, Math.floor(ordered.length / 2));
    const earlier = ordered.slice(0, ordered.length - split);
    const recent = ordered.slice(ordered.length - split);
    const earlierAvg = earlier.reduce((s, r) => s + r.overallScore, 0) / earlier.length;
    const recentAvg = recent.reduce((s, r) => s + r.overallScore, 0) / recent.length;
    trendDelta = Math.round(recentAvg - earlierAvg);
  }

  let trendLabel = 'Steady pace';
  if (ordered.length === 1) {
    trendLabel = 'Baseline recorded';
  } else if (trendDelta >= 5) {
    trendLabel = `Upward curve (+${trendDelta}% vs earlier)`;
  } else if (trendDelta > 0) {
    trendLabel = `Climbing (+${trendDelta}%)`;
  } else if (trendDelta <= -5) {
    trendLabel = `Dip of ${Math.abs(trendDelta)}% — time to bounce back`;
  } else if (trendDelta < 0) {
    trendLabel = `Slight dip (${trendDelta}%)`;
  }

  return {
    totalDays,
    averageScore,
    averagePrayers,
    averageStudyRate,
    averageSubtaskRate,
    subtasks,
    currentPrayerStreak,
    longestPrayerStreak,
    bestDay,
    trendDelta,
    trendLabel,
  };
}

export function computeVsYesterdayDelta(
  records: DailyRecord[],
  todayState?: DailyState
): number | null {
  if (records.length === 0) return null;
  const ordered = [...records].sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
    return a.archivedAtMs - b.archivedAtMs;
  });

  if (todayState) {
    const summary = computeDaySummary(todayState);
    const hasTodayActivity =
      summary.studyTotal > 0 || summary.prayersCompleted > 0 || summary.habitsCompleted > 0;
    if (hasTodayActivity) {
      const latestArchived = ordered[ordered.length - 1];
      return summary.overallScore - latestArchived.overallScore;
    }
  }

  if (ordered.length >= 2) {
    return ordered[ordered.length - 1].overallScore - ordered[ordered.length - 2].overallScore;
  }

  return null;
}

export type StudyTaskTimerStatus = 'idle' | 'running' | 'paused' | 'finished';

export interface StudyTaskTimingSnapshot {
  status: StudyTaskTimerStatus;
  focusedSec: number;
  elapsedSec: number;
}

export function hasIndependentSubtaskTimers(task: StudyTask): boolean {
  return (task.subtasks ?? []).some(
    (sub) =>
      !sub.cancelled &&
      (sub.focusAccumulatedSec !== undefined || sub.focusResumedAt !== undefined)
  );
}

function pickActiveSubtaskIdForTimer(
  subtasks: StudySubtask[],
  preferredSubtaskId?: string | null
): string | null {
  const activeSubs = subtasks.filter((s) => !s.cancelled);
  if (activeSubs.length === 0) return null;
  if (preferredSubtaskId) {
    const exact = activeSubs.find((s) => s.id === preferredSubtaskId);
    if (exact) return exact.id;
  }
  const nextRegular = activeSubs.find((s) => !s.completed && !s.isBonus);
  if (nextRegular) return nextRegular.id;
  const nextAny = activeSubs.find((s) => !s.completed);
  if (nextAny) return nextAny.id;
  return activeSubs[0].id;
}

function flushSubtaskTimersAtEpoch(
  subtasks: StudySubtask[],
  epoch: number
): { subtasks: StudySubtask[]; totalAccSec: number; anyHadTimer: boolean } {
  let totalAccSec = 0;
  let anyHadTimer = false;
  const nextSubtasks = subtasks.map((sub) => {
    const hasAcc = sub.focusAccumulatedSec !== undefined;
    const resumedAt = sanitizeTimerEpochMs(sub.focusResumedAt);
    if (!hasAcc && resumedAt === undefined) {
      return sub;
    }
    if (!sub.cancelled) anyHadTimer = true;
    const baseAcc = sanitizeFocusSeconds(sub.focusAccumulatedSec) ?? 0;
    const seg = resumedAt !== undefined ? Math.max(0, Math.floor((epoch - resumedAt) / 1000)) : 0;
    const nextAcc = Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, baseAcc + seg);
    if (!sub.cancelled) {
      totalAccSec = Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, totalAccSec + nextAcc);
    }
    if (resumedAt === undefined && sub.focusAccumulatedSec === nextAcc) {
      return sub;
    }
    const cleanSub: StudySubtask = {
      ...sub,
      focusAccumulatedSec: nextAcc,
    };
    delete cleanSub.focusResumedAt;
    return cleanSub;
  });
  return { subtasks: nextSubtasks, totalAccSec, anyHadTimer };
}

function sumActiveSubtaskFocusSec(subtasks: StudySubtask[], epoch?: number): number {
  let total = 0;
  for (const sub of subtasks) {
    if (sub.cancelled) continue;
    const baseAcc = sanitizeFocusSeconds(sub.focusAccumulatedSec) ?? 0;
    const resumedAt = epoch !== undefined ? sanitizeTimerEpochMs(sub.focusResumedAt) : undefined;
    const seg =
      epoch !== undefined && resumedAt !== undefined
        ? Math.max(0, Math.floor((epoch - resumedAt) / 1000))
        : 0;
    total = Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, total + baseAcc + seg);
  }
  return total;
}

export function startStudyTaskTimer(
  task: StudyTask,
  nowMs: number = Date.now(),
  activeSubtaskId?: string | null
): StudyTask {
  const epoch = sanitizeTimerEpochMs(nowMs) ?? Math.floor(Date.now());
  const wasUnstarted = sanitizeTimerEpochMs(task.timerStartedAt) === undefined;
  const rawTaskSeed = wasUnstarted ? sanitizeFocusSeconds(task.focusAccumulatedSec) ?? 0 : 0;
  const hasSubSeeds =
    wasUnstarted &&
    Boolean(
      task.subtasks?.some(
        (s) => !s.cancelled && (sanitizeFocusSeconds(s.focusAccumulatedSec) ?? 0) > 0
      )
    );
  const subSeedSum =
    wasUnstarted && task.subtasks && task.subtasks.length > 0
      ? sumActiveSubtaskFocusSec(task.subtasks)
      : 0;
  const seededFocusSec = wasUnstarted
    ? hasSubSeeds
      ? Math.max(rawTaskSeed, subSeedSum)
      : rawTaskSeed
    : 0;

  const next: StudyTask = {
    ...task,
    completed: false,
    timerStartedAt: epoch,
    focusAccumulatedSec: seededFocusSec,
    focusResumedAt: epoch,
  };
  if (seededFocusSec > 0) {
    next.focusCheckpointSec = seededFocusSec;
  } else {
    delete next.focusCheckpointSec;
  }

  if (task.subtasks && task.subtasks.length > 0) {
    const targetSubId = pickActiveSubtaskIdForTimer(task.subtasks, activeSubtaskId);
    const { map: seededSubMap } =
      seededFocusSec > 0 && !hasSubSeeds
        ? computeBalancedSubtaskFocusSeconds(
            task.subtasks,
            seededFocusSec,
            targetSubId,
            false
          )
        : { map: new Map<string, number>() };

    next.subtasks = task.subtasks.map((sub) => {
      const cleanSub: StudySubtask = { ...sub };
      delete cleanSub.focusResumedAt;
      if (sub.cancelled) {
        delete cleanSub.focusAccumulatedSec;
        return cleanSub;
      }
      if (seededFocusSec > 0) {
        const preservedSubSeed = hasSubSeeds
          ? sanitizeFocusSeconds(sub.focusAccumulatedSec) ?? 0
          : seededSubMap.get(sub.id) ?? 0;
        if (sub.id === targetSubId) {
          cleanSub.focusAccumulatedSec = preservedSubSeed;
          cleanSub.focusResumedAt = epoch;
        } else if (preservedSubSeed > 0) {
          cleanSub.focusAccumulatedSec = preservedSubSeed;
        } else {
          delete cleanSub.focusAccumulatedSec;
        }
      } else {
        if (sub.id === targetSubId) {
          cleanSub.focusAccumulatedSec = 0;
          cleanSub.focusResumedAt = epoch;
        } else {
          delete cleanSub.focusAccumulatedSec;
        }
      }
      return cleanSub;
    });
    if (seededFocusSec > 0) {
      const syncedSum = sumActiveSubtaskFocusSec(next.subtasks);
      next.focusAccumulatedSec = syncedSum;
      if (syncedSum > 0) {
        next.focusCheckpointSec = syncedSum;
      } else {
        delete next.focusCheckpointSec;
      }
    }
  }
  delete next.timerFinishedAt;
  delete next.focusSplits;
  delete next.focusSplitLabels;
  delete next.focusSplitSubtaskIds;
  return next;
}

export function pauseStudyTaskFocus(task: StudyTask, nowMs: number = Date.now()): StudyTask {
  const startedAt = sanitizeTimerEpochMs(task.timerStartedAt);
  if (startedAt === undefined || sanitizeTimerEpochMs(task.timerFinishedAt) !== undefined) {
    return task;
  }
  const resumedAt = sanitizeTimerEpochMs(task.focusResumedAt);
  if (resumedAt === undefined) {
    return task;
  }
  const epoch = sanitizeTimerEpochMs(nowMs) ?? Math.floor(Date.now());
  const baseAcc = sanitizeFocusSeconds(task.focusAccumulatedSec) ?? 0;
  const segmentSec = Math.max(0, Math.floor((epoch - resumedAt) / 1000));
  let nextAcc = Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, baseAcc + segmentSec);
  const next: StudyTask = {
    ...task,
    timerStartedAt: startedAt,
    focusAccumulatedSec: nextAcc,
  };
  if (task.subtasks && hasIndependentSubtaskTimers(task)) {
    const { map: recoveredBaseMap, rebalancedFromHolder } = computeBalancedSubtaskFocusSeconds(
      task.subtasks,
      baseAcc,
      null,
      true,
      baseAcc
    );
    const seedSubtasks = rebalancedFromHolder
      ? task.subtasks.map((sub) =>
          sub.cancelled
            ? sub
            : { ...sub, focusAccumulatedSec: recoveredBaseMap.get(sub.id) ?? 0 }
        )
      : task.subtasks;
    const anySubRunning = seedSubtasks.some(
      (sub) => !sub.cancelled && sanitizeTimerEpochMs(sub.focusResumedAt) !== undefined
    );
    const flushed = flushSubtaskTimersAtEpoch(seedSubtasks, epoch);
    if (!anySubRunning && segmentSec > 0) {
      const fallbackId = pickActiveSubtaskIdForTimer(flushed.subtasks);
      if (fallbackId) {
        flushed.subtasks = flushed.subtasks.map((sub) => {
          if (sub.id !== fallbackId || sub.cancelled) return sub;
          const prevSubAcc = sanitizeFocusSeconds(sub.focusAccumulatedSec) ?? 0;
          return {
            ...sub,
            focusAccumulatedSec: Math.min(
              LIMITS.MAX_FOCUS_ACCUMULATED_SEC,
              prevSubAcc + segmentSec
            ),
          };
        });
        flushed.totalAccSec = sumActiveSubtaskFocusSec(flushed.subtasks);
      }
    }
    next.subtasks = flushed.subtasks;
    nextAcc = Math.max(flushed.totalAccSec, 0);
    next.focusAccumulatedSec = nextAcc;
  }
  delete next.focusResumedAt;
  return next;
}

export function resumeStudyTaskFocus(
  task: StudyTask,
  nowMs: number = Date.now(),
  activeSubtaskId?: string | null
): StudyTask {
  const startedAt = sanitizeTimerEpochMs(task.timerStartedAt);
  if (startedAt === undefined || sanitizeTimerEpochMs(task.timerFinishedAt) !== undefined) {
    return task;
  }
  if (sanitizeTimerEpochMs(task.focusResumedAt) !== undefined) {
    return task;
  }
  const epoch = sanitizeTimerEpochMs(nowMs) ?? Math.floor(Date.now());
  const safeEpoch = Math.max(startedAt, epoch);
  const existingAcc = sanitizeFocusSeconds(task.focusAccumulatedSec) ?? 0;
  if (task.subtasks && task.subtasks.length > 0) {
    const hasSubTimers = hasIndependentSubtaskTimers(task);
    const targetSubId = pickActiveSubtaskIdForTimer(task.subtasks, activeSubtaskId);
    if (targetSubId) {
      const { map: recoveredBaseMap, rebalancedFromHolder } = hasSubTimers
        ? computeBalancedSubtaskFocusSeconds(task.subtasks, existingAcc, null, true, existingAcc)
        : { map: new Map<string, number>(), rebalancedFromHolder: false };
      const nextSubtasks = task.subtasks.map((sub) => {
        const cleanSub: StudySubtask = { ...sub };
        delete cleanSub.focusResumedAt;
        if (!sub.cancelled && hasSubTimers && rebalancedFromHolder) {
          cleanSub.focusAccumulatedSec = recoveredBaseMap.get(sub.id) ?? 0;
        }
        if (sub.id === targetSubId && !sub.cancelled) {
          const banked = hasSubTimers
            ? rebalancedFromHolder
              ? recoveredBaseMap.get(sub.id) ?? 0
              : sanitizeFocusSeconds(sub.focusAccumulatedSec) ?? 0
            : existingAcc;
          cleanSub.focusAccumulatedSec = banked;
          cleanSub.focusResumedAt = safeEpoch;
        }
        return cleanSub;
      });
      return {
        ...task,
        subtasks: nextSubtasks,
        timerStartedAt: startedAt,
        focusAccumulatedSec: sumActiveSubtaskFocusSec(nextSubtasks),
        focusResumedAt: safeEpoch,
      };
    }
  }
  return {
    ...task,
    timerStartedAt: startedAt,
    focusAccumulatedSec: existingAcc,
    focusResumedAt: safeEpoch,
  };
}

export function continueStudyTaskFocus(
  task: StudyTask,
  nowMs: number = Date.now(),
  activeSubtaskId?: string | null
): StudyTask {
  const startedAt = sanitizeTimerEpochMs(task.timerStartedAt);
  if (startedAt === undefined) {
    return startStudyTaskTimer(task, nowMs, activeSubtaskId);
  }
  const finishedAt = sanitizeTimerEpochMs(task.timerFinishedAt);
  if (finishedAt === undefined) {
    return resumeStudyTaskFocus(task, nowMs, activeSubtaskId);
  }
  const epoch = sanitizeTimerEpochMs(nowMs) ?? Math.floor(Date.now());
  const safeEpoch = Math.max(startedAt, epoch);
  const acc = sanitizeFocusSeconds(task.focusAccumulatedSec) ?? 0;
  const existingCheckpoint = Math.min(
    acc,
    sanitizeFocusSeconds(task.focusCheckpointSec) ?? 0
  );
  const next: StudyTask = {
    ...task,
    completed: false,
    timerStartedAt: startedAt,
    focusAccumulatedSec: acc,
    focusCheckpointSec: Math.max(acc, existingCheckpoint),
    focusResumedAt: safeEpoch,
  };
  if (task.subtasks && task.subtasks.length > 0) {
    const hasSubTimers = hasIndependentSubtaskTimers(task);
    const targetSubId = pickActiveSubtaskIdForTimer(task.subtasks, activeSubtaskId);
    if (targetSubId) {
      const { map: recoveredBaseMap, rebalancedFromHolder } = hasSubTimers
        ? computeBalancedSubtaskFocusSeconds(task.subtasks, acc, null, true, acc)
        : { map: new Map<string, number>(), rebalancedFromHolder: false };
      next.subtasks = task.subtasks.map((sub) => {
        const cleanSub: StudySubtask = { ...sub };
        delete cleanSub.focusResumedAt;
        if (!sub.cancelled && hasSubTimers && rebalancedFromHolder) {
          cleanSub.focusAccumulatedSec = recoveredBaseMap.get(sub.id) ?? 0;
        }
        if (sub.id === targetSubId && !sub.cancelled) {
          cleanSub.focusAccumulatedSec = hasSubTimers
            ? rebalancedFromHolder
              ? recoveredBaseMap.get(sub.id) ?? 0
              : sanitizeFocusSeconds(sub.focusAccumulatedSec) ?? 0
            : acc;
          cleanSub.focusResumedAt = safeEpoch;
        }
        return cleanSub;
      });
      next.focusAccumulatedSec = sumActiveSubtaskFocusSec(next.subtasks);
    }
  }
  delete next.timerFinishedAt;
  return next;
}

/**
 * Switches the active subtask on a study task while keeping every subtask's focus
 * clock strictly independent. Pauses & banks the outgoing subtask's live seconds,
 * then starts or resumes the incoming subtask from its own banked value.
 * Never modifies shared Elapsed time. Seamlessly migrates legacy tasks that did not
 * yet track per-subtask clocks by crediting prior focus to `previousSubtaskId`.
 */
/**
 * Reconciles subtask focus clocks against manually/split-logged `actualMinutes`
 * while strictly conserving total focus seconds (never double-counting or losing time).
 *
 * Handles three cases cleanly:
 * 1. Normal independent subtask timers -> leaves every subtask's clock untouched.
 * 2. Legacy upgrade (no per-subtask timers yet) -> credits each subtask's logged
 *    `actualMinutes` first (capped to `totalFocusSec`), and assigns only the leftover
 *    unattributed time to `fallbackOwnerId`.
 * 3. Skewed single-holder migration (exactly one subtask holds banked timer seconds
 *    with no `actualMinutes` of its own, while other subtasks have `actualMinutes > 0`
 *    and `0` banked timer seconds) -> transfers `min(loggedSec, remainingPool)` from
 *    that single holder to those logged subtasks so the sum stays EXACT.
 */
function computeBalancedSubtaskFocusSeconds(
  subtasks: StudySubtask[],
  totalFocusSec: number,
  fallbackOwnerId: string | null,
  hasSubTimers: boolean,
  taskFocusAccSec?: number
): { map: Map<string, number>; rebalancedFromHolder: boolean } {
  const activeSubs = subtasks.filter((s) => !s.cancelled);
  const map = new Map<string, number>();
  let sumBanked = 0;
  for (const sub of activeSubs) {
    const banked = sanitizeFocusSeconds(sub.focusAccumulatedSec) ?? 0;
    map.set(sub.id, banked);
    sumBanked = Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, sumBanked + banked);
  }

  const getLoggedSec = (sub: StudySubtask): number => {
    const mins = sanitizeMinutes(sub.actualMinutes);
    return mins && mins > 0 ? Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, Math.round(mins * 60)) : 0;
  };

  if (!hasSubTimers) {
    // Pure legacy task: seed logged subtasks from the total pool first,
    // then assign only the remaining unattributed seconds to the owner step.
    const safeTotal = Math.max(0, Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, Math.floor(totalFocusSec)));
    let remaining = safeTotal;
    const assigned = new Map<string, number>();
    if (safeTotal > 0) {
      for (const sub of activeSubs) {
        const logged = getLoggedSec(sub);
        if (logged <= 0 || remaining <= 0) continue;
        const credit = Math.min(logged, remaining);
        assigned.set(sub.id, credit);
        remaining -= credit;
      }
      if (remaining > 0 && fallbackOwnerId && activeSubs.some((s) => s.id === fallbackOwnerId)) {
        assigned.set(fallbackOwnerId, (assigned.get(fallbackOwnerId) ?? 0) + remaining);
        remaining = 0;
      } else if (remaining > 0 && activeSubs.length > 0) {
        const firstId = activeSubs[0].id;
        assigned.set(firstId, (assigned.get(firstId) ?? 0) + remaining);
        remaining = 0;
      }
    }
    for (const sub of activeSubs) {
      map.set(sub.id, assigned.get(sub.id) ?? 0);
    }
    return { map, rebalancedFromHolder: false };
  }

  // Case 4: recover positive orphaned delta stored on task.focusAccumulatedSec
  // (created when manual subtask minutes were added before subtask-aware syncing)
  // onto under-credited subtasks whose logged actualMinutes exceed their timer.
  const safeTaskAcc =
    taskFocusAccSec !== undefined ? sanitizeFocusSeconds(taskFocusAccSec) ?? 0 : 0;
  const orphanDelta = safeTaskAcc - sumBanked;
  if (orphanDelta > 0) {
    const deficits = activeSubs
      .map((s) => ({
        id: s.id,
        deficit: Math.max(0, getLoggedSec(s) - (map.get(s.id) ?? 0)),
      }))
      .filter((d) => d.deficit > 0);
    if (deficits.length > 0) {
      let remaining = orphanDelta;
      // Prefer an exact single-subtask match first (e.g. +41m typed on Step 2)
      const exactMatch = deficits.find((d) => Math.abs(d.deficit - orphanDelta) <= 60);
      if (exactMatch) {
        const credit = Math.min(exactMatch.deficit, remaining);
        map.set(exactMatch.id, (map.get(exactMatch.id) ?? 0) + credit);
        remaining -= credit;
      }
      for (const d of deficits) {
        if (remaining <= 0) break;
        if (exactMatch && d.id === exactMatch.id) continue;
        const credit = Math.min(d.deficit, remaining);
        if (credit > 0) {
          map.set(d.id, (map.get(d.id) ?? 0) + credit);
          remaining -= credit;
        }
      }
      return { map, rebalancedFromHolder: remaining < orphanDelta };
    }
  }

  // Case 3: detect skewed single-holder legacy migration where one step absorbed
  // the entire task clock while another step(s) hold split-logged `actualMinutes`.
  const nonZeroHolders = activeSubs.filter((s) => (map.get(s.id) ?? 0) > 0);
  if (nonZeroHolders.length === 1) {
    const holder = nonZeroHolders[0];
    const holderHasLogged = getLoggedSec(holder) > 0;
    const uncreditedLoggedSubs = activeSubs.filter(
      (s) => s.id !== holder.id && (map.get(s.id) ?? 0) === 0 && getLoggedSec(s) > 0
    );
    if (!holderHasLogged && uncreditedLoggedSubs.length > 0) {
      let remaining = map.get(holder.id) ?? 0;
      const totalLoggedNeed = uncreditedLoggedSubs.reduce((sum, s) => sum + getLoggedSec(s), 0);
      // Only rebalance when the holder's banked seconds can genuinely contain the logged split(s)
      if (remaining >= totalLoggedNeed) {
        for (const sub of uncreditedLoggedSubs) {
          const credit = Math.min(getLoggedSec(sub), remaining);
          if (credit > 0) {
            map.set(sub.id, credit);
            remaining -= credit;
          }
        }
        map.set(holder.id, remaining);
        return { map, rebalancedFromHolder: true };
      }
    }
  }

  return { map, rebalancedFromHolder: false };
}

export function switchStudyTaskSubtaskFocus(
  task: StudyTask,
  nextSubtaskId: string | null | undefined,
  nowMs: number = Date.now(),
  previousSubtaskId?: string | null
): StudyTask {
  if (!nextSubtaskId || !task.subtasks || task.subtasks.length === 0) {
    return task;
  }
  const targetSub = task.subtasks.find((s) => s.id === nextSubtaskId && !s.cancelled);
  if (!targetSub) {
    return task;
  }
  const startedAt = sanitizeTimerEpochMs(task.timerStartedAt);
  const finishedAt = sanitizeTimerEpochMs(task.timerFinishedAt);
  if (startedAt === undefined || finishedAt !== undefined) {
    return task;
  }

  const epoch = sanitizeTimerEpochMs(nowMs) ?? Math.floor(Date.now());
  const safeEpoch = Math.max(startedAt, epoch);
  const isRunning = sanitizeTimerEpochMs(task.focusResumedAt) !== undefined;
  const hasSubTimers = hasIndependentSubtaskTimers(task);

  let nextSubtasks: StudySubtask[];
  if (hasSubTimers) {
    const preBaseAcc = sanitizeFocusSeconds(task.focusAccumulatedSec) ?? 0;
    const { map: recoveredBaseMap, rebalancedFromHolder: recoveredOrphan } =
      computeBalancedSubtaskFocusSeconds(
        task.subtasks,
        preBaseAcc,
        null,
        true,
        preBaseAcc
      );
    const seedSubtasks = recoveredOrphan
      ? task.subtasks.map((sub) =>
          sub.cancelled
            ? sub
            : { ...sub, focusAccumulatedSec: recoveredBaseMap.get(sub.id) ?? 0 }
        )
      : task.subtasks;
    const flushed = flushSubtaskTimersAtEpoch(seedSubtasks, safeEpoch);
    const totalBanked = sumActiveSubtaskFocusSec(flushed.subtasks);
    const { map: balancedMap, rebalancedFromHolder } = computeBalancedSubtaskFocusSeconds(
      flushed.subtasks,
      totalBanked,
      null,
      true
    );
    const shouldWriteAll = recoveredOrphan || rebalancedFromHolder;
    nextSubtasks = flushed.subtasks.map((sub) => {
      if (sub.cancelled) return sub;
      const banked = rebalancedFromHolder
        ? balancedMap.get(sub.id) ?? 0
        : sanitizeFocusSeconds(sub.focusAccumulatedSec) ?? 0;
      const cleanSub: StudySubtask = {
        ...sub,
        ...(shouldWriteAll || sub.id === nextSubtaskId
          ? { focusAccumulatedSec: banked }
          : {}),
      };
      if (sub.id === nextSubtaskId) {
        cleanSub.focusAccumulatedSec = banked;
        if (isRunning) {
          cleanSub.focusResumedAt = safeEpoch;
        } else {
          delete cleanSub.focusResumedAt;
        }
      }
      return cleanSub;
    });
  } else {
    // Seamless upgrade from a legacy task timer: credit subtasks with logged actualMinutes
    // first, and only assign the leftover unattributed time to the outgoing active step.
    const priorTaskFocus = computeStudyTaskTimings(task, safeEpoch).focusedSec;
    const ownerId =
      pickActiveSubtaskIdForTimer(task.subtasks, previousSubtaskId) ?? nextSubtaskId;
    const { map: balancedMap } = computeBalancedSubtaskFocusSeconds(
      task.subtasks,
      priorTaskFocus,
      ownerId,
      false
    );
    nextSubtasks = task.subtasks.map((sub) => {
      const cleanSub: StudySubtask = { ...sub };
      delete cleanSub.focusResumedAt;
      if (sub.cancelled) return cleanSub;
      const credited = balancedMap.get(sub.id) ?? 0;
      if (credited > 0) {
        cleanSub.focusAccumulatedSec = credited;
      } else if (sub.id === nextSubtaskId) {
        cleanSub.focusAccumulatedSec = 0;
      }
      if (isRunning && sub.id === nextSubtaskId) {
        cleanSub.focusAccumulatedSec = sanitizeFocusSeconds(cleanSub.focusAccumulatedSec) ?? 0;
        cleanSub.focusResumedAt = safeEpoch;
      }
      return cleanSub;
    });
  }

  const nextTaskAcc = sumActiveSubtaskFocusSec(nextSubtasks);
  const next: StudyTask = {
    ...task,
    subtasks: nextSubtasks,
    focusAccumulatedSec: nextTaskAcc,
  };
  if (isRunning) {
    next.focusResumedAt = safeEpoch;
  } else {
    delete next.focusResumedAt;
  }
  return next;
}

export function resetStudyTaskTimer(
  task: StudyTask,
  options?: { clearLoggedTime?: boolean; resetCompletion?: boolean }
): StudyTask {
  const next: StudyTask = { ...task };
  delete next.timerStartedAt;
  delete next.focusAccumulatedSec;
  delete next.focusResumedAt;
  delete next.timerFinishedAt;
  delete next.focusCheckpointSec;
  delete next.focusSplits;
  delete next.focusSplitLabels;
  delete next.focusSplitSubtaskIds;

  if (next.subtasks) {
    next.subtasks = next.subtasks.map((sub) => {
      const hasTimer = sub.focusAccumulatedSec !== undefined || sub.focusResumedAt !== undefined;
      const shouldClearActual = Boolean(options?.clearLoggedTime && sub.actualMinutes !== undefined);
      if (!hasTimer && !shouldClearActual) return sub;
      const cleanSub = { ...sub };
      delete cleanSub.focusAccumulatedSec;
      delete cleanSub.focusResumedAt;
      if (options?.clearLoggedTime) {
        delete cleanSub.actualMinutes;
      }
      return cleanSub;
    });
  }
  if (options?.clearLoggedTime) {
    delete next.actualMinutes;
  }

  if (options?.resetCompletion) {
    next.completed = false;
    if (next.subtasks) {
      next.subtasks = next.subtasks.map((sub) =>
        sub.cancelled ? sub : { ...sub, completed: false }
      );
    }
  }

  return next;
}

export function resetAllWatchTimers(
  tasks: StudyTask[],
  nowMs: number = Date.now()
): StudyTask[] {
  return tasks.map((task) => {
    // Auto-commit any active/paused unsaved focus minutes before resetting the watch dial
    // so accidental Reset Watch clicks never erase studied time.
    const startedAt = sanitizeTimerEpochMs(task.timerStartedAt);
    const finishedAt = sanitizeTimerEpochMs(task.timerFinishedAt);
    const committed =
      startedAt !== undefined && finishedAt === undefined
        ? stopAndSaveStudyTaskTimer(task, nowMs)
        : task;
    return resetStudyTaskTimer(committed, {
      clearLoggedTime: false,
      resetCompletion: false,
    });
  });
}

export function clearSubtaskLoggedTime(task: StudyTask, subtaskId: string): StudyTask {
  if (!task.subtasks || task.subtasks.length === 0) return task;
  let changed = false;
  const nextSubtasks = task.subtasks.map((sub) => {
    if (sub.id !== subtaskId || sub.actualMinutes === undefined) return sub;
    changed = true;
    const cleanSub = { ...sub };
    delete cleanSub.actualMinutes;
    return cleanSub;
  });
  if (!changed) return task;
  return {
    ...task,
    subtasks: nextSubtasks,
  };
}

/**
 * Adjusts a task's existing watch timer (active, paused, or finished) when the user
 * manually adds or corrects logged minutes (e.g., forgot to start the focus timer
 * for 20 minutes, started it later, and added +20 min to the task/subtask).
 *
 * - Leaves completely idle tasks (no watch started) untouched so old/carried-over
 *   tasks never spawn fake running timers.
 * - Advances focusCheckpointSec by the same delta so later Save & Stop / Finish / Split
 *   actions do NOT double-count the manually added minutes.
 * - Shifts timerStartedAt earlier by the delta (when adding) so elapsedSec >= focusedSec
 *   always remains mathematically valid.
 */
export function adjustTaskFocusForManualMinutesDelta(
  task: StudyTask,
  deltaMinutes: number,
  nowMs: number = Date.now(),
  subtaskId?: string | null
): StudyTask {
  if (!Number.isFinite(deltaMinutes) || deltaMinutes === 0) return task;
  const startedAt = sanitizeTimerEpochMs(task.timerStartedAt);
  if (startedAt === undefined) return task;

  const deltaSec = Math.round(deltaMinutes * 60);
  if (deltaSec === 0) return task;

  const baseAcc = sanitizeFocusSeconds(task.focusAccumulatedSec) ?? 0;
  const prevCheckpoint = sanitizeFocusSeconds(task.focusCheckpointSec) ?? 0;
  const finishedAt = sanitizeTimerEpochMs(task.timerFinishedAt);
  const resumedAt = sanitizeTimerEpochMs(task.focusResumedAt);
  const epoch = sanitizeTimerEpochMs(nowMs) ?? Math.floor(Date.now());

  const hasSubTimers = hasIndependentSubtaskTimers(task) && Boolean(task.subtasks?.length);
  let nextSubtasks: StudySubtask[] | undefined = task.subtasks;
  let nextAcc = baseAcc;
  let actualAppliedSec = 0;

  if (hasSubTimers && task.subtasks) {
    // First recover any previously orphaned delta on task.focusAccumulatedSec
    const { map: recoveredBaseMap, rebalancedFromHolder } = computeBalancedSubtaskFocusSeconds(
      task.subtasks,
      baseAcc,
      null,
      true,
      baseAcc
    );
    const runningSub = task.subtasks.find(
      (s) => !s.cancelled && sanitizeTimerEpochMs(s.focusResumedAt) !== undefined
    );
    const targetSubId = pickActiveSubtaskIdForTimer(
      task.subtasks,
      subtaskId ?? runningSub?.id ?? null
    );
    if (targetSubId) {
      let appliedToTarget = 0;
      nextSubtasks = task.subtasks.map((sub) => {
        if (sub.cancelled) return sub;
        const subBase = rebalancedFromHolder
          ? recoveredBaseMap.get(sub.id) ?? 0
          : sanitizeFocusSeconds(sub.focusAccumulatedSec) ?? 0;
        if (sub.id !== targetSubId) {
          return rebalancedFromHolder ? { ...sub, focusAccumulatedSec: subBase } : sub;
        }
        const nextSubAcc = Math.min(
          LIMITS.MAX_FOCUS_ACCUMULATED_SEC,
          Math.max(0, subBase + deltaSec)
        );
        appliedToTarget = nextSubAcc - subBase;
        return { ...sub, focusAccumulatedSec: nextSubAcc };
      });
      actualAppliedSec = appliedToTarget;
      nextAcc = sumActiveSubtaskFocusSec(nextSubtasks);
    }
  } else {
    nextAcc = Math.min(
      LIMITS.MAX_FOCUS_ACCUMULATED_SEC,
      Math.max(0, baseAcc + deltaSec)
    );
    actualAppliedSec = nextAcc - baseAcc;
  }

  if (actualAppliedSec === 0) return task;

  const nextCheckpoint = Math.min(
    nextAcc,
    Math.max(0, prevCheckpoint + actualAppliedSec)
  );

  // Compute reference end epoch for elapsed bounds
  const endEpoch =
    finishedAt !== undefined
      ? Math.max(startedAt, finishedAt)
      : resumedAt !== undefined
      ? Math.max(startedAt, resumedAt, epoch)
      : Math.max(startedAt, epoch);

  const liveSegSec =
    finishedAt === undefined && resumedAt !== undefined
      ? Math.max(0, Math.floor((endEpoch - resumedAt) / 1000))
      : 0;
  const nextTotalFocusedSec = nextAcc + liveSegSec;

  let nextStartedAt = startedAt - actualAppliedSec * 1000;
  // Never shift startedAt past the earliest valid timestamp or so late that elapsed < focused
  const latestAllowedStartedAt = endEpoch - nextTotalFocusedSec * 1000;
  if (nextStartedAt > latestAllowedStartedAt) {
    nextStartedAt = latestAllowedStartedAt;
  }
  if (nextStartedAt < 1_000_000_000_000) {
    nextStartedAt = startedAt;
  }
  // Ensure elapsed never exceeds the max focus cap or goes negative
  const maxElapsedMs = LIMITS.MAX_FOCUS_ACCUMULATED_SEC * 1000;
  if (endEpoch - nextStartedAt > maxElapsedMs) {
    nextStartedAt = endEpoch - maxElapsedMs;
  }

  const next: StudyTask = {
    ...task,
    ...(nextSubtasks ? { subtasks: nextSubtasks } : {}),
    timerStartedAt: Math.round(nextStartedAt),
    focusAccumulatedSec: nextAcc,
    focusCheckpointSec: nextCheckpoint,
  };

  return next;
}

function addLoggedMinutes(
  existingMinutes: number | undefined,
  deltaMinutes: number | undefined
): number | undefined {
  const delta = sanitizeMinutes(deltaMinutes);
  const base = sanitizeMinutes(existingMinutes);
  if (delta === undefined) return base;
  if (base === undefined) return delta;
  return Math.min(LIMITS.MAX_MINUTES, roundMinutesValue(base + delta));
}

function subtractLoggedMinutes(
  existingMinutes: number | undefined,
  deltaMinutes: number | undefined
): number | undefined {
  const base = sanitizeMinutes(existingMinutes);
  const delta = sanitizeMinutes(deltaMinutes);
  if (base === undefined || delta === undefined) return base;
  const remaining = roundMinutesValue(base - delta);
  return remaining > 0 ? sanitizeMinutes(remaining) : undefined;
}

export function finishStudyTaskTimer(
  task: StudyTask,
  nowMs: number = Date.now(),
  options?: { activeSubtaskId?: string; completeTask?: boolean }
): StudyTask {
  const shouldComplete = options?.completeTask ?? true;
  const epoch = sanitizeTimerEpochMs(nowMs) ?? Math.floor(Date.now());
  const startedAt = sanitizeTimerEpochMs(task.timerStartedAt);
  if (startedAt === undefined) {
    return shouldComplete
      ? {
          ...task,
          completed: true,
        }
      : task;
  }
  const existingFinishedAt = sanitizeTimerEpochMs(task.timerFinishedAt);
  if (existingFinishedAt !== undefined) {
    return shouldComplete && !task.completed
      ? {
          ...task,
          completed: true,
        }
      : task;
  }
  const baseAcc = sanitizeFocusSeconds(task.focusAccumulatedSec) ?? 0;
  const resumedAt = sanitizeTimerEpochMs(task.focusResumedAt);
  const segmentSec =
    resumedAt !== undefined ? Math.max(0, Math.floor((epoch - resumedAt) / 1000)) : 0;
  let finalFocusSec = Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, baseAcc + segmentSec);
  const finishedAt = Math.max(startedAt, epoch);

  let flushedSubtasks = task.subtasks;
  if (task.subtasks && hasIndependentSubtaskTimers(task)) {
    const flushed = flushSubtaskTimersAtEpoch(task.subtasks, finishedAt);
    flushedSubtasks = flushed.subtasks;
    finalFocusSec = flushed.totalAccSec;
  }

  const next: StudyTask = {
    ...task,
    ...(flushedSubtasks ? { subtasks: flushedSubtasks } : {}),
    completed: shouldComplete ? true : task.completed,
    timerStartedAt: startedAt,
    focusAccumulatedSec: finalFocusSec,
    timerFinishedAt: finishedAt,
  };
  delete next.focusResumedAt;

  const activeSubs = (task.subtasks ?? []).filter((s) => !s.cancelled);
  if (activeSubs.length === 0) {
    const prevCheckpoint = Math.min(
      finalFocusSec,
      sanitizeFocusSeconds(task.focusCheckpointSec) ?? 0
    );
    const trailingFocusSec = Math.max(0, finalFocusSec - prevCheckpoint);
    next.focusCheckpointSec = finalFocusSec;
    const loggedTaskMinutes = splitSecondsToLoggedMinutes(trailingFocusSec);
    const totalMinutes = addLoggedMinutes(task.actualMinutes, loggedTaskMinutes);
    if (totalMinutes !== undefined) {
      next.actualMinutes = totalMinutes;
    }
    return next;
  }

  const prevCheckpoint = Math.min(
    finalFocusSec,
    sanitizeFocusSeconds(task.focusCheckpointSec) ?? 0
  );
  const trailingSplitSec = Math.max(0, finalFocusSec - prevCheckpoint);
  if (trailingSplitSec > 0) {
    const {
      splits: existingSplits,
      labels: existingLabels,
      subtaskIds: existingSubtaskIds,
    } = sanitizeFocusSplitsWithLabels(
      task.focusSplits,
      task.focusSplitLabels,
      task.focusSplitSubtaskIds
    );
    next.focusSplits = [...existingSplits, trailingSplitSec].slice(-LIMITS.MAX_FOCUS_SPLITS);
    const nextLabels = [...existingLabels, ''].slice(-LIMITS.MAX_FOCUS_SPLITS);
    if (nextLabels.some(Boolean)) {
      next.focusSplitLabels = nextLabels;
    } else {
      delete next.focusSplitLabels;
    }
    const nextSubtaskIds = [...existingSubtaskIds, ''].slice(-LIMITS.MAX_FOCUS_SPLITS);
    if (nextSubtaskIds.some(Boolean)) {
      next.focusSplitSubtaskIds = nextSubtaskIds;
    } else {
      delete next.focusSplitSubtaskIds;
    }
    next.focusCheckpointSec = finalFocusSec;

    const trailingMinutes = splitSecondsToLoggedMinutes(trailingSplitSec);
    if (trailingMinutes !== undefined && next.subtasks) {
      const targetSub =
        (options?.activeSubtaskId
          ? activeSubs.find((s) => s.id === options.activeSubtaskId && !s.completed)
          : undefined) ??
        (options?.activeSubtaskId
          ? activeSubs.find((s) => s.id === options.activeSubtaskId)
          : undefined) ??
        activeSubs.find((s) => !s.completed && !s.isBonus) ??
        activeSubs.find((s) => !s.completed);
      if (targetSub) {
        next.subtasks = next.subtasks.map((sub) => {
          if (sub.id !== targetSub.id) return sub;
          const totalSubMinutes = addLoggedMinutes(sub.actualMinutes, trailingMinutes);
          return totalSubMinutes !== undefined ? { ...sub, actualMinutes: totalSubMinutes } : sub;
        });
      }
    }
  }

  return next;
}

export function stopAndSaveStudyTaskTimer(
  task: StudyTask,
  nowMs: number = Date.now(),
  options?: { activeSubtaskId?: string }
): StudyTask {
  return finishStudyTaskTimer(task, nowMs, {
    activeSubtaskId: options?.activeSubtaskId,
    completeTask: false,
  });
}

export function computeStudyTaskTimings(
  task: StudyTask,
  nowMs: number = Date.now()
): StudyTaskTimingSnapshot {
  const startedAt = sanitizeTimerEpochMs(task.timerStartedAt);
  if (startedAt === undefined) {
    const rawBaseAcc = sanitizeFocusSeconds(task.focusAccumulatedSec) ?? 0;
    const subAccSum =
      task.subtasks && task.subtasks.length > 0
        ? sumActiveSubtaskFocusSec(task.subtasks)
        : 0;
    const idleFocusedSec = Math.min(
      LIMITS.MAX_FOCUS_ACCUMULATED_SEC,
      hasIndependentSubtaskTimers(task) ? Math.max(subAccSum, rawBaseAcc) : rawBaseAcc
    );
    return { status: 'idle', focusedSec: idleFocusedSec, elapsedSec: 0 };
  }
  const finishedAt = sanitizeTimerEpochMs(task.timerFinishedAt);
  const baseAcc = sanitizeFocusSeconds(task.focusAccumulatedSec) ?? 0;
  if (finishedAt !== undefined) {
    const elapsedSec = Math.max(0, Math.floor((finishedAt - startedAt) / 1000));
    return {
      status: 'finished',
      focusedSec: Math.min(baseAcc, LIMITS.MAX_FOCUS_ACCUMULATED_SEC),
      elapsedSec,
    };
  }

  const epoch = sanitizeTimerEpochMs(nowMs) ?? Math.floor(Date.now());
  const elapsedSec = Math.max(0, Math.floor((epoch - startedAt) / 1000));
  const hasSubTimers = hasIndependentSubtaskTimers(task);
  const resumedAt = sanitizeTimerEpochMs(task.focusResumedAt);
  if (hasSubTimers && task.subtasks) {
    const { map: balancedBaseMap } = computeBalancedSubtaskFocusSeconds(
      task.subtasks,
      baseAcc,
      null,
      true,
      baseAcc
    );
    const anySubRunning =
      resumedAt !== undefined &&
      task.subtasks.some((s) => !s.cancelled && sanitizeTimerEpochMs(s.focusResumedAt) !== undefined);
    const fallbackRunningSubId =
      resumedAt !== undefined && !anySubRunning
        ? pickActiveSubtaskIdForTimer(task.subtasks)
        : null;
    let balancedTotal = 0;
    for (const sub of task.subtasks) {
      if (sub.cancelled) continue;
      const subBase = balancedBaseMap.get(sub.id) ?? sanitizeFocusSeconds(sub.focusAccumulatedSec) ?? 0;
      const explicitSubResumed =
        resumedAt !== undefined ? sanitizeTimerEpochMs(sub.focusResumedAt) : undefined;
      const effectiveSubResumed =
        explicitSubResumed !== undefined
          ? explicitSubResumed
          : fallbackRunningSubId === sub.id
          ? resumedAt
          : undefined;
      const seg =
        effectiveSubResumed !== undefined
          ? Math.max(0, Math.floor((epoch - effectiveSubResumed) / 1000))
          : 0;
      balancedTotal = Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, balancedTotal + subBase + seg);
    }
    return {
      status: resumedAt !== undefined ? 'running' : 'paused',
      focusedSec: balancedTotal,
      elapsedSec,
    };
  }
  if (resumedAt !== undefined) {
    const focusedSec = Math.min(
      LIMITS.MAX_FOCUS_ACCUMULATED_SEC,
      baseAcc + Math.max(0, Math.floor((epoch - resumedAt) / 1000))
    );
    return {
      status: 'running',
      focusedSec,
      elapsedSec,
    };
  }

  return {
    status: 'paused',
    focusedSec: baseAcc,
    elapsedSec,
  };
}

export interface SubtaskFocusBreakdownItem {
  id: string;
  /** Live stopwatch focus seconds on this subtask (always ticks when running, never clamped). */
  focusSec: number;
  /** Total goal progress seconds: max(focusSec, logged actualMinutes * 60), zero double-counting. */
  progressSec: number;
  /** Manually/split-logged seconds from actualMinutes (0 when unset). */
  loggedSec: number;
  plannedSec: number | null;
  remainingSec: number | null;
  overSec: number;
  isRunning: boolean;
}

export interface SubtaskFocusBreakdown {
  hasIndependentTimers: boolean;
  /** Sum of live stopwatch focus seconds across active subtasks (matches computeStudyTaskTimings). */
  totalFocusSec: number;
  /** Sum of goal progress seconds across active subtasks (includes logged actualMinutes via max). */
  totalProgressSec: number;
  totalPlannedSec: number | null;
  remainingSec: number | null;
  overSec: number;
  items: SubtaskFocusBreakdownItem[];
}

/**
 * Computes each non-cancelled subtask's independent live focus seconds alongside
 * its goal progress (including logged actualMinutes via max, never double-counting),
 * summed total, and remaining target time across the entire task.
 */
export function computeSubtaskFocusBreakdown(
  task: StudyTask,
  nowMs: number = Date.now(),
  fallbackActiveSubtaskId?: string | null
): SubtaskFocusBreakdown {
  const activeSubs = (task.subtasks ?? []).filter((s) => !s.cancelled);
  const timing = computeStudyTaskTimings(task, nowMs);
  const hasSubTimers = hasIndependentSubtaskTimers(task);
  const epoch = sanitizeTimerEpochMs(nowMs) ?? Math.floor(Date.now());
  const taskResumedAt = sanitizeTimerEpochMs(task.focusResumedAt);
  const resolvedFallbackId = pickActiveSubtaskIdForTimer(
    task.subtasks ?? [],
    fallbackActiveSubtaskId
  );
  const anySubExplicitlyRunning =
    hasSubTimers &&
    timing.status === 'running' &&
    activeSubs.some((s) => sanitizeTimerEpochMs(s.focusResumedAt) !== undefined);
  const fallbackRunningSubId =
    hasSubTimers && timing.status === 'running' && !anySubExplicitlyRunning
      ? resolvedFallbackId
      : null;

  // Balance logged `actualMinutes` cleanly with zero double-counting:
  // - If the task has timer seconds, strictly conserve `timing.focusedSec`
  //   (and recover any orphaned manual delta stored on `task.focusAccumulatedSec`).
  const hasAnyTimerFocus = timing.focusedSec > 0 || hasSubTimers;
  const { map: balancedBankedMap } = hasAnyTimerFocus
    ? computeBalancedSubtaskFocusSeconds(
        task.subtasks ?? [],
        timing.focusedSec,
        !hasSubTimers ? resolvedFallbackId : null,
        hasSubTimers,
        sanitizeFocusSeconds(task.focusAccumulatedSec) ?? 0
      )
    : { map: new Map<string, number>() };

  let totalFocusSec = 0;
  let totalProgressSec = 0;
  let totalPlannedSec = 0;
  let anyPlanned = false;

  const items: SubtaskFocusBreakdownItem[] = activeSubs.map((sub) => {
    const explicitSubResumed = sanitizeTimerEpochMs(sub.focusResumedAt);
    const effectiveSubResumed =
      explicitSubResumed !== undefined
        ? explicitSubResumed
        : fallbackRunningSubId === sub.id
        ? taskResumedAt
        : undefined;
    const isRunning =
      timing.status === 'running' &&
      (hasSubTimers ? effectiveSubResumed !== undefined : sub.id === resolvedFallbackId);
    const loggedMin = sanitizeMinutes(sub.actualMinutes);
    const loggedSec =
      loggedMin && loggedMin > 0
        ? Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, Math.round(loggedMin * 60))
        : 0;
    let focusSec: number;
    if (hasSubTimers) {
      const base = balancedBankedMap.get(sub.id) ?? sanitizeFocusSeconds(sub.focusAccumulatedSec) ?? 0;
      const seg =
        timing.status === 'running' && effectiveSubResumed !== undefined
          ? Math.max(0, Math.floor((epoch - effectiveSubResumed) / 1000))
          : 0;
      focusSec = Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, base + seg);
    } else if (timing.focusedSec > 0) {
      focusSec = balancedBankedMap.get(sub.id) ?? 0;
    } else {
      focusSec = 0;
    }
    // Keep `focusSec` strictly un-clamped so the live watch ticks every single second.
    // Track goal progress separately as max(focusSec, loggedSec) so prior/manual logged
    // minutes count toward the target without double-counting or freezing the watch.
    const progressSec = Math.max(focusSec, loggedSec);

    const plannedMin = sanitizeMinutes(sub.plannedMinutes);
    const plannedSec = plannedMin && plannedMin > 0 ? Math.round(plannedMin * 60) : null;
    if (plannedSec !== null) {
      anyPlanned = true;
      totalPlannedSec += plannedSec;
    }
    totalFocusSec = Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, totalFocusSec + focusSec);
    totalProgressSec = Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, totalProgressSec + progressSec);
    return {
      id: sub.id,
      focusSec,
      progressSec,
      loggedSec,
      plannedSec,
      remainingSec: plannedSec !== null ? Math.max(0, plannedSec - progressSec) : null,
      overSec: plannedSec !== null && progressSec > plannedSec ? progressSec - plannedSec : 0,
      isRunning,
    };
  });

  const finalPlannedSec = anyPlanned ? totalPlannedSec : null;
  return {
    hasIndependentTimers: hasSubTimers,
    totalFocusSec,
    totalProgressSec,
    totalPlannedSec: finalPlannedSec,
    remainingSec:
      finalPlannedSec !== null ? Math.max(0, finalPlannedSec - totalProgressSec) : null,
    overSec:
      finalPlannedSec !== null && totalProgressSec > finalPlannedSec
        ? totalProgressSec - finalPlannedSec
        : 0,
    items,
  };
}

export function computeTaskTotalFocusedSec(
  task: StudyTask,
  nowMs: number = Date.now()
): number {
  return computeStudyTaskTimings(task, nowMs).focusedSec;
}

export interface SharedStudySessionStats {
  elapsedStatus: StudyTaskTimerStatus;
  elapsedStartedAt?: number;
  sharedElapsedSec: number;
  totalFocusedSec: number;
  focusRatioPct: number | null;
}

export function isSharedElapsedActive(
  tasks: StudyTask[],
  retainedTimers: RetainedDeletedTaskTimer[] = [],
  session?: SharedElapsedSession
): boolean {
  const liveTaskIds = new Set<string>();
  for (const task of tasks) {
    liveTaskIds.add(task.id);
    if (
      sanitizeTimerEpochMs(task.timerStartedAt) !== undefined &&
      sanitizeTimerEpochMs(task.timerFinishedAt) === undefined
    ) {
      return true;
    }
  }
  for (const entry of retainedTimers) {
    if (!entry || liveTaskIds.has(entry.taskId)) continue;
    if (
      sanitizeTimerEpochMs(entry.timerStartedAt) !== undefined &&
      sanitizeTimerEpochMs(entry.timerFinishedAt) === undefined
    ) {
      return true;
    }
  }
  const sessionStartedAt = sanitizeTimerEpochMs(session?.startedAt);
  const sessionStoppedAt = sanitizeTimerEpochMs(session?.stoppedAt);
  return sessionStartedAt !== undefined && sessionStoppedAt === undefined;
}

export function computeSharedStudySessionStats(
  tasks: StudyTask[],
  nowMs: number = Date.now(),
  retainedTimers: RetainedDeletedTaskTimer[] = [],
  session?: SharedElapsedSession
): SharedStudySessionStats {
  let earliestStartedAt: number | undefined;
  let latestFinishedAt: number | undefined;
  let latestResumedAt = 0;
  let hasActive = false;
  let hasRunning = false;
  let totalFocusedSec = 0;
  const liveTaskIds = new Set<string>();

  for (const task of tasks) {
    liveTaskIds.add(task.id);
    totalFocusedSec += computeTaskTotalFocusedSec(task, nowMs);
    const startedAt = sanitizeTimerEpochMs(task.timerStartedAt);
    if (startedAt === undefined) continue;

    earliestStartedAt =
      earliestStartedAt === undefined ? startedAt : Math.min(earliestStartedAt, startedAt);

    const finishedAt = sanitizeTimerEpochMs(task.timerFinishedAt);
    if (finishedAt === undefined) {
      hasActive = true;
      const resumedAt = sanitizeTimerEpochMs(task.focusResumedAt);
      if (resumedAt !== undefined) {
        hasRunning = true;
        latestResumedAt = Math.max(latestResumedAt, resumedAt);
      }
    } else {
      latestFinishedAt =
        latestFinishedAt === undefined ? finishedAt : Math.max(latestFinishedAt, finishedAt);
    }
  }

  for (const entry of retainedTimers) {
    if (!entry || liveTaskIds.has(entry.taskId)) continue;
    totalFocusedSec += sanitizeFocusSeconds(entry.focusedSec) ?? 0;
    const startedAt = sanitizeTimerEpochMs(entry.timerStartedAt);
    if (startedAt === undefined) continue;

    earliestStartedAt =
      earliestStartedAt === undefined ? startedAt : Math.min(earliestStartedAt, startedAt);

    const rawFinished = sanitizeTimerEpochMs(entry.timerFinishedAt);
    if (rawFinished === undefined) {
      hasActive = true;
    } else {
      const finishedAt = Math.max(startedAt, rawFinished);
      latestFinishedAt =
        latestFinishedAt === undefined ? finishedAt : Math.max(latestFinishedAt, finishedAt);
    }
  }

  const sessionStartedAt = sanitizeTimerEpochMs(session?.startedAt);
  if (sessionStartedAt !== undefined) {
    earliestStartedAt =
      earliestStartedAt === undefined
        ? sessionStartedAt
        : Math.min(earliestStartedAt, sessionStartedAt);
    const rawSessionStopped = sanitizeTimerEpochMs(session?.stoppedAt);
    if (rawSessionStopped === undefined) {
      hasActive = true;
    } else {
      const stoppedAt = Math.max(sessionStartedAt, rawSessionStopped);
      latestFinishedAt =
        latestFinishedAt === undefined ? stoppedAt : Math.max(latestFinishedAt, stoppedAt);
    }
  }

  if (earliestStartedAt === undefined) {
    return {
      elapsedStatus: 'idle',
      sharedElapsedSec: 0,
      totalFocusedSec,
      focusRatioPct: null,
    };
  }

  let sharedElapsedSec = 0;
  let elapsedStatus: StudyTaskTimerStatus = 'paused';

  if (hasActive) {
    const rawNow = sanitizeTimerEpochMs(nowMs) ?? Math.floor(Date.now());
    const epoch = Math.max(rawNow, earliestStartedAt, latestResumedAt);
    sharedElapsedSec = Math.min(
      LIMITS.MAX_FOCUS_ACCUMULATED_SEC,
      Math.max(0, Math.floor((epoch - earliestStartedAt) / 1000))
    );
    elapsedStatus = hasRunning ? 'running' : 'paused';
  } else {
    const endEpoch = Math.max(earliestStartedAt, latestFinishedAt ?? earliestStartedAt);
    sharedElapsedSec = Math.min(
      LIMITS.MAX_FOCUS_ACCUMULATED_SEC,
      Math.max(0, Math.floor((endEpoch - earliestStartedAt) / 1000))
    );
    elapsedStatus = 'finished';
  }

  const focusRatioPct =
    sharedElapsedSec > 0
      ? Math.min(100, Math.round((totalFocusedSec / sharedElapsedSec) * 100))
      : null;

  return {
    elapsedStatus,
    elapsedStartedAt: earliestStartedAt,
    sharedElapsedSec,
    totalFocusedSec,
    focusRatioPct,
  };
}

export interface SubjectTimeStats {
  focusedSec: number;
  elapsedSec: number;
  loggedMinutes: number;
}

export function computeSubjectTimeStats(
  tasks: StudyTask[],
  nowMs: number = Date.now(),
  retainedTimers: RetainedDeletedTaskTimer[] = [],
  session?: SharedElapsedSession
): Record<string, SubjectTimeStats> {
  const shared = computeSharedStudySessionStats(tasks, nowMs, retainedTimers, session);
  const out: Record<string, SubjectTimeStats> = {};
  const liveTaskIds = new Set<string>();
  for (const task of tasks) {
    liveTaskIds.add(task.id);
    const subj = normalizeSubject(task.subject);
    if (!out[subj]) {
      out[subj] = { focusedSec: 0, elapsedSec: shared.sharedElapsedSec, loggedMinutes: 0 };
    }
    out[subj].focusedSec += computeTaskTotalFocusedSec(task, nowMs);
    const resolved = resolveTaskDuration(task);
    if (resolved.actualMinutes !== undefined) {
      out[subj].loggedMinutes = roundMinutesValue(
        out[subj].loggedMinutes + resolved.actualMinutes
      );
    }
  }
  for (const entry of retainedTimers) {
    if (!entry || liveTaskIds.has(entry.taskId)) continue;
    const focusedSec = sanitizeFocusSeconds(entry.focusedSec) ?? 0;
    if (focusedSec <= 0) continue;
    const subj = normalizeSubject(entry.subject);
    if (!out[subj]) {
      out[subj] = { focusedSec: 0, elapsedSec: shared.sharedElapsedSec, loggedMinutes: 0 };
    }
    out[subj].focusedSec += focusedSec;
  }
  return out;
}

export function computeDayFocusFromLogs(
  logs: StopwatchLogEntry[],
  dateKey: string
): { focusedSec: number; elapsedSec: number } {
  if (!logs || logs.length === 0 || !dateKey) {
    return { focusedSec: 0, elapsedSec: 0 };
  }

  const dayEntries = logs
    .filter((entry) => Boolean(entry) && entry.dateKey === dateKey)
    .sort((a, b) => (a.recordedAtMs || 0) - (b.recordedAtMs || 0));

  if (dayEntries.length === 0) {
    return { focusedSec: 0, elapsedSec: 0 };
  }

  // Group chronologically per task into "session waves":
  // - If focusedSec or elapsedSec drops below the current wave's peak, the watch was reset,
  //   so we bank the previous wave's peak focusedSec and start a fresh wave.
  // - If focusedSec and elapsedSec keep growing (Save & Stop -> Continue Focus, splits, duplicates),
  //   it's the same wave, so we only take its peak (never double-counting).
  interface TaskWaveState {
    bankedFocusedSec: number;
    waveMaxFocusedSec: number;
    waveMaxElapsedSec: number;
  }

  const perTask = new Map<string, TaskWaveState>();
  let maxElapsedSec = 0;

  for (const entry of dayEntries) {
    const fSec = sanitizeFocusSeconds(entry.focusedSec) ?? 0;
    const eSec = sanitizeFocusSeconds(entry.elapsedSec) ?? 0;
    if (eSec > maxElapsedSec) maxElapsedSec = eSec;
    if (fSec <= 0 && eSec <= 0) continue;

    const key = entry.taskId || entry.taskTitle || entry.id;
    const state = perTask.get(key);
    if (!state) {
      perTask.set(key, {
        bankedFocusedSec: 0,
        waveMaxFocusedSec: fSec,
        waveMaxElapsedSec: eSec,
      });
      continue;
    }

    const watchResetDetected =
      fSec < state.waveMaxFocusedSec || eSec < state.waveMaxElapsedSec;
    if (watchResetDetected) {
      state.bankedFocusedSec += state.waveMaxFocusedSec;
      state.waveMaxFocusedSec = fSec;
      state.waveMaxElapsedSec = eSec;
    } else {
      state.waveMaxFocusedSec = Math.max(state.waveMaxFocusedSec, fSec);
      state.waveMaxElapsedSec = Math.max(state.waveMaxElapsedSec, eSec);
    }
  }

  let focusedSec = 0;
  for (const state of perTask.values()) {
    focusedSec += state.bankedFocusedSec + state.waveMaxFocusedSec;
  }

  return {
    focusedSec: Math.min(86_400, focusedSec),
    // Elapsed time is NEVER summed across tasks/waves — take the daily maximum,
    // and ensure elapsed >= focused so focus ratio stays logically within 0-100%.
    elapsedSec: Math.min(86_400, Math.max(maxElapsedSec, focusedSec)),
  };
}

export function formatSavedStudyDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  if (safe === 0) return '0 min';
  if (safe < 60) return `${safe} sec`;
  const totalMins = Math.floor(safe / 60);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs > 0 && mins > 0) return `${hrs} hr ${mins} min`;
  if (hrs > 0) return `${hrs} hr`;
  return `${mins} min`;
}

export function formatLiveTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function splitSecondsToLoggedMinutes(splitSeconds: number): number | undefined {
  if (!Number.isFinite(splitSeconds) || splitSeconds <= 0) return undefined;
  const tenths = Math.round((splitSeconds / 60) * 10) / 10;
  return Math.min(LIMITS.MAX_MINUTES, Math.max(0.1, tenths));
}

export function computeCurrentFocusSplitSec(
  task: StudyTask,
  nowMs: number = Date.now()
): number {
  const snap = computeStudyTaskTimings(task, nowMs);
  if (snap.status !== 'running' && snap.status !== 'paused') {
    return 0;
  }
  const checkpoint = Math.min(
    snap.focusedSec,
    sanitizeFocusSeconds(task.focusCheckpointSec) ?? 0
  );
  return Math.max(0, snap.focusedSec - checkpoint);
}

export function recordStudyTaskFocusSplit(
  task: StudyTask,
  nowMs: number = Date.now(),
  options?: {
    subtaskId?: string;
    minAutoMinutes?: boolean;
    splitName?: string;
    addAsSubtask?: boolean;
    newSubtaskId?: string;
    maxFocusedSec?: number;
  }
): { task: StudyTask; splitSec: number; loggedMinutes?: number; createdSubtask?: StudySubtask } {
  const snap = computeStudyTaskTimings(task, nowMs);
  if (snap.status !== 'running' && snap.status !== 'paused') {
    return { task, splitSec: 0 };
  }
  const prevCheckpoint = Math.min(
    snap.focusedSec,
    sanitizeFocusSeconds(task.focusCheckpointSec) ?? 0
  );
  const effectiveFocusedSec =
    options?.maxFocusedSec !== undefined && Number.isFinite(options.maxFocusedSec)
      ? Math.min(snap.focusedSec, Math.max(prevCheckpoint, Math.floor(options.maxFocusedSec)))
      : snap.focusedSec;
  const splitSec = Math.max(0, effectiveFocusedSec - prevCheckpoint);
  if (splitSec <= 0) {
    return { task, splitSec: 0 };
  }
  const cleanSplitName = options?.splitName
    ? sanitizeText(options.splitName, LIMITS.MAX_TASK_TITLE_LEN)
    : '';
  const {
    splits: existingSplits,
    labels: existingLabels,
    subtaskIds: existingSubtaskIds,
  } = sanitizeFocusSplitsWithLabels(
    task.focusSplits,
    task.focusSplitLabels,
    task.focusSplitSubtaskIds
  );
  const nextSplits = [...existingSplits, splitSec].slice(-LIMITS.MAX_FOCUS_SPLITS);
  const nextLabels = [...existingLabels, cleanSplitName].slice(-LIMITS.MAX_FOCUS_SPLITS);
  const rawLoggedMinutes = splitSecondsToLoggedMinutes(splitSec);

  let nextSubtasks = task.subtasks;
  let loggedMinutes = rawLoggedMinutes;
  const hasActiveSubs = (task.subtasks ?? []).some((s) => !s.cancelled);
  let nextTaskActual = task.actualMinutes;
  let nextCompleted = task.completed;
  let createdSubtask: StudySubtask | undefined;

  if (
    options?.addAsSubtask &&
    cleanSplitName &&
    (task.subtasks ?? []).length < LIMITS.MAX_SUBTASKS
  ) {
    const rawStepId = options.newSubtaskId
      ? String(options.newSubtaskId).replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, LIMITS.MAX_TASK_ID_LEN)
      : '';
    const stepId =
      rawStepId || `sub_${Math.floor(nowMs)}_${Math.random().toString(36).slice(2, 6)}`;
    const newSub: StudySubtask = {
      id: stepId,
      title: cleanSplitName,
      completed: false,
      ...(task.backlogJobId ? { backlogStepId: `bs_${stepId}` } : {}),
      ...(rawLoggedMinutes !== undefined ? { actualMinutes: rawLoggedMinutes } : {}),
    };
    nextSubtasks = [...(task.subtasks ?? []), newSub];
    createdSubtask = newSub;
    nextCompleted = computeTaskCompletionFromSubtasks(nextSubtasks, false);
  } else if (options?.subtaskId && nextSubtasks && rawLoggedMinutes !== undefined) {
    let appliedToSubtask = false;
    nextSubtasks = nextSubtasks.map((sub) => {
      if (sub.id !== options.subtaskId || sub.cancelled) return sub;
      if (options.minAutoMinutes && splitSec < 30) return sub;
      if (options.minAutoMinutes && sub.actualMinutes !== undefined) return sub;
      const nextActual = options.minAutoMinutes
        ? rawLoggedMinutes
        : addLoggedMinutes(sub.actualMinutes, rawLoggedMinutes);
      if (nextActual !== undefined) {
        appliedToSubtask = true;
        return {
          ...sub,
          actualMinutes: nextActual,
        };
      }
      return sub;
    });
    if (options.minAutoMinutes && !appliedToSubtask) {
      loggedMinutes = undefined;
    }
  } else if (!options?.subtaskId && !hasActiveSubs && rawLoggedMinutes !== undefined) {
    nextTaskActual = addLoggedMinutes(task.actualMinutes, rawLoggedMinutes);
  }

  const nextTask: StudyTask = {
    ...task,
    completed: nextCompleted,
    ...(nextSubtasks ? { subtasks: nextSubtasks } : {}),
    ...(nextTaskActual !== undefined ? { actualMinutes: nextTaskActual } : {}),
    focusCheckpointSec: effectiveFocusedSec,
    focusSplits: nextSplits,
  };
  if (nextLabels.some(Boolean)) {
    nextTask.focusSplitLabels = nextLabels;
  } else {
    delete nextTask.focusSplitLabels;
  }
  const nextSubtaskIds = [
    ...existingSubtaskIds,
    createdSubtask ? createdSubtask.id : '',
  ].slice(-LIMITS.MAX_FOCUS_SPLITS);
  if (nextSubtaskIds.some(Boolean)) {
    nextTask.focusSplitSubtaskIds = nextSubtaskIds;
  } else {
    delete nextTask.focusSplitSubtaskIds;
  }

  return {
    task: nextTask,
    splitSec,
    loggedMinutes,
    ...(createdSubtask ? { createdSubtask } : {}),
  };
}

export function updateStudyTaskFocusSplit(
  task: StudyTask,
  splitIndex: number,
  options: {
    splitName: string;
    asSubtask: boolean;
    nowMs?: number;
    newSubtaskId?: string;
  }
): {
  task: StudyTask;
  changed: boolean;
  convertedToSubtask?: boolean;
  convertedToSplit?: boolean;
  createdSubtask?: StudySubtask;
  removedSubtask?: StudySubtask;
} {
  if (!Number.isInteger(splitIndex) || splitIndex < 0) {
    return { task, changed: false };
  }
  const { splits, labels, subtaskIds } = sanitizeFocusSplitsWithLabels(
    task.focusSplits,
    task.focusSplitLabels,
    task.focusSplitSubtaskIds
  );
  if (splitIndex >= splits.length) {
    return { task, changed: false };
  }
  const cleanName = sanitizeText(options.splitName, LIMITS.MAX_TASK_TITLE_LEN);
  if (!cleanName) {
    return { task, changed: false };
  }

  const nowMs = options.nowMs ?? Date.now();
  const splitSec = splits[splitIndex];
  const splitMin = splitSecondsToLoggedMinutes(splitSec);
  const existingSubtasks = task.subtasks ?? [];
  const rawLinkedId = subtaskIds[splitIndex] || '';
  const linkedSubtask = rawLinkedId
    ? existingSubtasks.find((s) => s.id === rawLinkedId)
    : undefined;
  const isCurrentlySubtask = Boolean(linkedSubtask);
  const wantsSubtask = Boolean(options.asSubtask);

  const nextLabels = [...labels];
  nextLabels[splitIndex] = cleanName;
  const nextSubtaskIds = [...subtaskIds];
  if (!isCurrentlySubtask && rawLinkedId) {
    nextSubtaskIds[splitIndex] = '';
  }

  let nextSubtasks = task.subtasks;
  let nextTaskActual = task.actualMinutes;
  let nextCompleted = task.completed;
  let convertedToSubtask = false;
  let convertedToSplit = false;
  let createdSubtask: StudySubtask | undefined;
  let removedSubtask: StudySubtask | undefined;
  let changed = (labels[splitIndex] || '') !== cleanName || (!isCurrentlySubtask && Boolean(rawLinkedId));

  if (!isCurrentlySubtask && wantsSubtask) {
    if (existingSubtasks.length < LIMITS.MAX_SUBTASKS) {
      const rawStepId = sanitizeOptionalSubtaskId(options.newSubtaskId);
      const stepId =
        rawStepId || `sub_${Math.floor(nowMs)}_${Math.random().toString(36).slice(2, 6)}`;
      const newSub: StudySubtask = {
        id: stepId,
        title: cleanName,
        completed: false,
        ...(task.backlogJobId ? { backlogStepId: `bs_${stepId}` } : {}),
        ...(splitMin !== undefined ? { actualMinutes: splitMin } : {}),
      };
      nextSubtasks = [...existingSubtasks, newSub];
      nextSubtaskIds[splitIndex] = stepId;
      nextTaskActual = subtractLoggedMinutes(task.actualMinutes, splitMin);
      nextCompleted = computeTaskCompletionFromSubtasks(nextSubtasks, task.completed);
      createdSubtask = newSub;
      convertedToSubtask = true;
      changed = true;
    }
  } else if (isCurrentlySubtask && !wantsSubtask && linkedSubtask) {
    removedSubtask = linkedSubtask;
    nextSubtasks = existingSubtasks.filter((s) => s.id !== linkedSubtask.id);
    nextSubtaskIds[splitIndex] = '';
    const restoredMin = linkedSubtask.actualMinutes ?? splitMin;
    nextTaskActual = addLoggedMinutes(task.actualMinutes, restoredMin);
    nextCompleted = computeTaskCompletionFromSubtasks(nextSubtasks, task.completed);
    convertedToSplit = true;
    changed = true;
  } else if (isCurrentlySubtask && wantsSubtask && linkedSubtask) {
    if (linkedSubtask.title !== cleanName) {
      nextSubtasks = existingSubtasks.map((s) =>
        s.id === linkedSubtask.id ? { ...s, title: cleanName } : s
      );
      changed = true;
    }
  }

  if (!changed) {
    return { task, changed: false };
  }

  const nextTask: StudyTask = {
    ...task,
    completed: nextCompleted,
    ...(nextSubtasks !== undefined ? { subtasks: nextSubtasks } : {}),
    focusSplits: splits,
  };
  if (nextTaskActual !== undefined) {
    nextTask.actualMinutes = nextTaskActual;
  } else {
    delete nextTask.actualMinutes;
  }
  if (nextLabels.some(Boolean)) {
    nextTask.focusSplitLabels = nextLabels;
  } else {
    delete nextTask.focusSplitLabels;
  }
  if (nextSubtaskIds.some(Boolean)) {
    nextTask.focusSplitSubtaskIds = nextSubtaskIds;
  } else {
    delete nextTask.focusSplitSubtaskIds;
  }

  return {
    task: nextTask,
    changed: true,
    ...(convertedToSubtask ? { convertedToSubtask: true } : {}),
    ...(convertedToSplit ? { convertedToSplit: true } : {}),
    ...(createdSubtask ? { createdSubtask } : {}),
    ...(removedSubtask ? { removedSubtask } : {}),
  };
}

export function completeSubtaskWithFocusSplit(
  task: StudyTask,
  subtaskId: string,
  nowMs: number = Date.now()
): { task: StudyTask; splitSec: number; loggedMinutes?: number; completedTask: boolean } {
  const targetSub = (task.subtasks ?? []).find((s) => s.id === subtaskId);
  if (!targetSub || targetSub.cancelled) {
    return { task, splitSec: 0, completedTask: task.completed };
  }

  let updated: StudyTask = {
    ...task,
    subtasks: (task.subtasks ?? []).map((sub) => {
      if (sub.id !== subtaskId) return sub;
      const nextSub: StudySubtask = { ...sub, completed: true };
      delete nextSub.cancelled;
      return nextSub;
    }),
  };

  let splitSec = 0;
  let loggedMinutes: number | undefined;
  const timing = computeStudyTaskTimings(updated, nowMs);
  if (timing.status === 'running' || timing.status === 'paused') {
    const pendingSplit = computeCurrentFocusSplitSec(updated, nowMs);
    if (pendingSplit > 0) {
      const splitRes = recordStudyTaskFocusSplit(updated, nowMs, { subtaskId });
      updated = splitRes.task;
      splitSec = splitRes.splitSec;
      loggedMinutes = splitRes.loggedMinutes;
    }
  }

  const nextCompleted = computeTaskCompletionFromSubtasks(updated.subtasks, updated.completed);
  updated = {
    ...updated,
    completed: nextCompleted,
  };

  const completedTask = !task.completed && nextCompleted;
  if (
    completedTask &&
    updated.timerStartedAt !== undefined &&
    updated.timerFinishedAt === undefined
  ) {
    updated = finishStudyTaskTimer(updated, nowMs, { activeSubtaskId: subtaskId });
  } else if (
    updated.timerStartedAt !== undefined &&
    updated.timerFinishedAt === undefined &&
    updated.focusResumedAt !== undefined &&
    updated.subtasks &&
    updated.subtasks.length > 0
  ) {
    // Bank completed subtask's timer and hand live clock to the next incomplete subtask
    const nextIncomplete = updated.subtasks.find((s) => !s.cancelled && !s.completed);
    if (nextIncomplete) {
      updated = switchStudyTaskSubtaskFocus(updated, nextIncomplete.id, nowMs, subtaskId);
    }
  }

  return {
    task: updated,
    splitSec,
    loggedMinutes,
    completedTask,
  };
}

export function findActiveTimerTask(tasks: StudyTask[]): StudyTask | null {
  let firstPaused: StudyTask | null = null;
  for (const task of tasks) {
    const startedAt = sanitizeTimerEpochMs(task.timerStartedAt);
    if (startedAt === undefined || sanitizeTimerEpochMs(task.timerFinishedAt) !== undefined) {
      continue;
    }
    if (sanitizeTimerEpochMs(task.focusResumedAt) !== undefined) {
      return task;
    }
    if (!firstPaused) {
      firstPaused = task;
    }
  }
  return firstPaused;
}

export function pickStopwatchTask(
  tasks: StudyTask[],
  preferredTaskId?: string | null,
  nextTaskId?: string | null
): StudyTask | null {
  if (tasks.length === 0) return null;
  if (preferredTaskId) {
    const preferred = tasks.find((t) => t.id === preferredTaskId);
    if (preferred) return preferred;
  }
  const activeTimer = findActiveTimerTask(tasks);
  if (activeTimer) return activeTimer;
  if (nextTaskId) {
    const nextTask = tasks.find((t) => t.id === nextTaskId && !t.completed);
    if (nextTask) return nextTask;
  }
  const firstIncomplete = tasks.find((t) => !t.completed);
  return firstIncomplete ?? tasks[0] ?? null;
}

export interface StopwatchSubtaskResolution {
  subtask: StudySubtask | null;
  stepNumber: number;
  totalActive: number;
  completedActive: number;
}

export function resolveCurrentStopwatchSubtask(
  task: StudyTask | null,
  preferredSubtaskId?: string | null
): StopwatchSubtaskResolution {
  if (!task) {
    return { subtask: null, stepNumber: 0, totalActive: 0, completedActive: 0 };
  }
  const activeSubs = (task.subtasks ?? []).filter((s) => !s.cancelled);
  const totalActive = activeSubs.length;
  const completedActive = activeSubs.filter((s) => s.completed).length;

  if (totalActive === 0) {
    return { subtask: null, stepNumber: 0, totalActive: 0, completedActive: 0 };
  }

  let selectedIdx = -1;
  if (preferredSubtaskId) {
    selectedIdx = activeSubs.findIndex((s) => s.id === preferredSubtaskId);
  }
  const isTaskRunning =
    sanitizeTimerEpochMs(task.timerStartedAt) !== undefined &&
    sanitizeTimerEpochMs(task.timerFinishedAt) === undefined &&
    sanitizeTimerEpochMs(task.focusResumedAt) !== undefined;
  if (selectedIdx === -1 && isTaskRunning) {
    selectedIdx = activeSubs.findIndex((s) => sanitizeTimerEpochMs(s.focusResumedAt) !== undefined);
  }
  if (selectedIdx === -1) {
    selectedIdx = activeSubs.findIndex((s) => !s.completed && !s.isBonus);
  }
  if (selectedIdx === -1) {
    selectedIdx = activeSubs.findIndex((s) => !s.completed);
  }

  if (selectedIdx === -1) {
    return { subtask: null, stepNumber: 0, totalActive, completedActive };
  }

  return {
    subtask: activeSubs[selectedIdx],
    stepNumber: selectedIdx + 1,
    totalActive,
    completedActive,
  };
}

/**
 * Resolves what should appear in the `Actual (min)` input field so tracked
 * stopwatch focus time is visible right in the field (and stays exact when
 * manually logged minutes match the current focus seconds).
 */
export function resolveDisplayedActualMinutes(
  loggedActualMinutes: number | undefined,
  focusedSec: number
): number | undefined {
  const cleanLogged = sanitizeMinutes(loggedActualMinutes);
  const safeFocusSec = sanitizeFocusSeconds(focusedSec) ?? 0;
  if (safeFocusSec <= 0) {
    return cleanLogged;
  }
  if (cleanLogged !== undefined && Math.round(cleanLogged * 60) === safeFocusSec) {
    return cleanLogged;
  }
  return splitSecondsToLoggedMinutes(safeFocusSec) ?? cleanLogged;
}

/**
 * Sets focus time to match an explicitly logged `actualMinutes` value EXACTLY
 * (`Math.round(nextActualMinutes * 60)` seconds) instead of adding a drifted delta.
 * Works both when the stopwatch is already active/finished and before the stopwatch
 * has started (`timerStartedAt === undefined`), and keeps independent per-subtask
 * focus totals synchronized cleanly.
 */
export function syncFocusSecondsToLoggedMinutes(
  task: StudyTask,
  nextActualMinutes: number | undefined,
  nowMs: number = Date.now(),
  subtaskId?: string | null
): StudyTask {
  const startedAt = sanitizeTimerEpochMs(task.timerStartedAt);
  const targetMinutes = sanitizeMinutes(nextActualMinutes);
  const targetSec =
    targetMinutes !== undefined
      ? Math.min(LIMITS.MAX_FOCUS_ACCUMULATED_SEC, Math.max(0, Math.round(targetMinutes * 60)))
      : 0;

  const finishedAt = sanitizeTimerEpochMs(task.timerFinishedAt);
  const resumedAt = sanitizeTimerEpochMs(task.focusResumedAt);
  const epoch = sanitizeTimerEpochMs(nowMs) ?? Math.floor(Date.now());

  const activeSubtasks = (task.subtasks ?? []).filter((s) => !s.cancelled);
  const hasSubTimers = hasIndependentSubtaskTimers(task) && activeSubtasks.length > 0;
  const shouldSyncSubtasks =
    activeSubtasks.length > 0 && (hasSubTimers || Boolean(subtaskId));
  let nextSubtasks: StudySubtask[] | undefined = task.subtasks;
  let nextAcc = targetSec;

  if (shouldSyncSubtasks && task.subtasks) {
    if (subtaskId) {
      const targetSubId = pickActiveSubtaskIdForTimer(task.subtasks, subtaskId);
      if (!targetSubId) return task;

      const baseTaskAcc = sanitizeFocusSeconds(task.focusAccumulatedSec) ?? 0;
      const { map: legacySeedMap } =
        !hasSubTimers && baseTaskAcc > 0
          ? computeBalancedSubtaskFocusSeconds(task.subtasks, baseTaskAcc, targetSubId, false)
          : { map: new Map<string, number>() };
      const anySubResumed =
        startedAt !== undefined &&
        resumedAt !== undefined &&
        finishedAt === undefined &&
        task.subtasks.some(
          (s) => !s.cancelled && sanitizeTimerEpochMs(s.focusResumedAt) !== undefined
        );

      nextSubtasks = task.subtasks.map((sub) => {
        if (sub.cancelled) return sub;
        const seededOther = !hasSubTimers ? legacySeedMap.get(sub.id) : undefined;
        if (sub.id !== targetSubId) {
          if (seededOther !== undefined && seededOther > 0) {
            return { ...sub, focusAccumulatedSec: seededOther };
          }
          return sub;
        }
        const cleanSub: StudySubtask = { ...sub };
        if (startedAt === undefined && targetSec === 0) {
          delete cleanSub.focusAccumulatedSec;
        } else {
          cleanSub.focusAccumulatedSec = targetSec;
        }
        // If this subtask is actively ticking right now (or fallback running), anchor at `epoch`
        // so previously elapsed segment seconds are not double-counted on top of targetSec.
        if (
          sanitizeTimerEpochMs(sub.focusResumedAt) !== undefined ||
          (startedAt !== undefined &&
            resumedAt !== undefined &&
            finishedAt === undefined &&
            !anySubResumed &&
            sub.id === pickActiveSubtaskIdForTimer(task.subtasks ?? [], targetSubId))
        ) {
          cleanSub.focusResumedAt = epoch;
        }
        return cleanSub;
      });
    } else {
      const activeIndices: number[] = [];
      const activeBaseSec: number[] = [];
      for (let i = 0; i < task.subtasks.length; i++) {
        const sub = task.subtasks[i];
        if (sub.cancelled) continue;
        activeIndices.push(i);
        activeBaseSec.push(Math.max(0, Math.round(sub.focusAccumulatedSec ?? 0)));
      }
      const currentSum = activeBaseSec.reduce((a, b) => a + b, 0);

      if (activeIndices.length === 0) {
        return task;
      }

      if (targetSec === 0) {
        nextSubtasks = task.subtasks.map((sub) => {
          if (sub.cancelled) return sub;
          const cleanSub: StudySubtask = { ...sub };
          if (startedAt === undefined) {
            delete cleanSub.focusAccumulatedSec;
          } else {
            cleanSub.focusAccumulatedSec = 0;
          }
          if (sanitizeTimerEpochMs(sub.focusResumedAt) !== undefined) {
            cleanSub.focusResumedAt = epoch;
          }
          return cleanSub;
        });
      } else if (currentSum <= 0) {
        const targetSubId = pickActiveSubtaskIdForTimer(task.subtasks, null);
        if (!targetSubId) return task;
        nextSubtasks = task.subtasks.map((sub) => {
          if (sub.cancelled || sub.id !== targetSubId) return sub;
          const cleanSub: StudySubtask = { ...sub, focusAccumulatedSec: targetSec };
          if (sanitizeTimerEpochMs(sub.focusResumedAt) !== undefined) {
            cleanSub.focusResumedAt = epoch;
          }
          return cleanSub;
        });
      } else {
        // Largest-remainder scaling guarantees exact integer sum === targetSec.
        const allocations = activeBaseSec.map((sec, idx) => {
          const exact = (sec / currentSum) * targetSec;
          const floored = Math.floor(exact);
          return { idx, floored, frac: exact - floored };
        });
        let remainder = targetSec - allocations.reduce((s, a) => s + a.floored, 0);
        const byFrac = [...allocations].sort((a, b) => b.frac - a.frac);
        for (let k = 0; k < byFrac.length && remainder > 0; k++) {
          byFrac[k].floored += 1;
          remainder -= 1;
        }
        const scaledByTaskIndex = new Map<number, number>();
        for (const alloc of allocations) {
          scaledByTaskIndex.set(activeIndices[alloc.idx], alloc.floored);
        }
        nextSubtasks = task.subtasks.map((sub, i) => {
          if (sub.cancelled || !scaledByTaskIndex.has(i)) return sub;
          const cleanSub: StudySubtask = {
            ...sub,
            focusAccumulatedSec: scaledByTaskIndex.get(i) ?? 0,
          };
          if (sanitizeTimerEpochMs(sub.focusResumedAt) !== undefined) {
            cleanSub.focusResumedAt = epoch;
          }
          return cleanSub;
        });
      }
    }
    nextAcc = sumActiveSubtaskFocusSec(nextSubtasks);
  }

  if (startedAt === undefined) {
    const next: StudyTask = {
      ...task,
      ...(nextSubtasks ? { subtasks: nextSubtasks } : {}),
    };
    if (nextAcc > 0) {
      next.focusAccumulatedSec = nextAcc;
      next.focusCheckpointSec = nextAcc;
    } else {
      delete next.focusAccumulatedSec;
      delete next.focusCheckpointSec;
    }
    return next;
  }

  const nextTaskResumedAt = resumedAt !== undefined && finishedAt === undefined ? epoch : resumedAt;
  const endEpoch =
    finishedAt !== undefined
      ? Math.max(startedAt, finishedAt)
      : Math.max(startedAt, nextTaskResumedAt ?? startedAt, epoch);

  let nextStartedAt = startedAt;
  const latestAllowedStartedAt = endEpoch - nextAcc * 1000;
  if (nextStartedAt > latestAllowedStartedAt) {
    nextStartedAt = latestAllowedStartedAt;
  }
  const maxElapsedMs = LIMITS.MAX_FOCUS_ACCUMULATED_SEC * 1000;
  if (endEpoch - nextStartedAt > maxElapsedMs) {
    nextStartedAt = endEpoch - maxElapsedMs;
  }

  const next: StudyTask = {
    ...task,
    ...(nextSubtasks ? { subtasks: nextSubtasks } : {}),
    timerStartedAt: Math.round(nextStartedAt),
    focusAccumulatedSec: nextAcc,
    focusCheckpointSec: nextAcc,
  };
  if (nextTaskResumedAt !== undefined && finishedAt === undefined) {
    next.focusResumedAt = nextTaskResumedAt;
  }
  return next;
}

export interface BreakTimerState {
  isOnBreak: boolean;
  stoppedAtMs: number | null;
  breakSec: number;
}

/**
 * Computes live elapsed break time since the user stopped or paused focusing.
 * Hidden whenever any task is actively running.
 */
export function computeBreakTimerState(params: {
  tasks: ReadonlyArray<StudyTask>;
  retainedTaskTimers?: ReadonlyArray<RetainedDeletedTaskTimer>;
  sharedElapsedStoppedAt?: number;
  localFocusPausedAt?: number | null;
  nowMs?: number;
}): BreakTimerState {
  const {
    tasks,
    retainedTaskTimers = [],
    sharedElapsedStoppedAt,
    localFocusPausedAt,
    nowMs = Date.now(),
  } = params;

  const anyRunning = tasks.some(
    (t) =>
      sanitizeTimerEpochMs(t.timerStartedAt) !== undefined &&
      sanitizeTimerEpochMs(t.timerFinishedAt) === undefined &&
      sanitizeTimerEpochMs(t.focusResumedAt) !== undefined
  );
  if (anyRunning) {
    return { isOnBreak: false, stoppedAtMs: null, breakSec: 0 };
  }

  let latestStopMs = 0;
  const consider = (ts: unknown) => {
    const clean = sanitizeTimerEpochMs(ts);
    if (clean !== undefined && clean > latestStopMs) {
      latestStopMs = clean;
    }
  };

  consider(sharedElapsedStoppedAt);
  consider(localFocusPausedAt);
  for (const t of tasks) {
    consider(t.timerFinishedAt);
  }
  for (const r of retainedTaskTimers) {
    consider(r.timerFinishedAt);
  }

  if (latestStopMs <= 0) {
    return { isOnBreak: false, stoppedAtMs: null, breakSec: 0 };
  }

  const safeNow = sanitizeTimerEpochMs(nowMs) ?? Math.floor(Date.now());
  const breakSec = Math.max(0, Math.floor((safeNow - latestStopMs) / 1000));
  return {
    isOnBreak: true,
    stoppedAtMs: latestStopMs,
    breakSec,
  };
}

export type StopwatchDialDisplayMode = 'default' | 'split';

export function normalizeStopwatchDialDisplayMode(raw: unknown): StopwatchDialDisplayMode {
  return raw === 'split' ? 'split' : 'default';
}

export interface StopwatchDialDisplayParams {
  displayMode: StopwatchDialDisplayMode;
  taskFocusedSec: number;
  taskPlannedSec: number | null;
  taskOverTarget: boolean;
  currentSplitSec: number;
  subtaskInfo?: {
    stepNumber: number;
    focusSec: number;
    plannedSec: number | null;
    isOverTarget: boolean;
  } | null;
}

export interface StopwatchDialDisplayResult {
  mode: StopwatchDialDisplayMode;
  isShowingCurrentSplit: boolean;
  watchFocusSec: number;
  watchPlannedSec: number | null;
  watchOverTarget: boolean;
  watchFocusLabel: string;
  ringKeyPrefix: 'Current Split' | 'Focused';
}

/**
 * Pure presentation resolver for the main circular watch dial.
 * Keeps underlying task/subtask/split timers completely intact while letting
 * users switch the main clock between Default (task or active step) and
 * Current Split (time elapsed since the previous split checkpoint, regardless
 * of whether splits were saved as Just a Split or Add as Subtask).
 */
export function resolveStopwatchDialDisplay(
  params: StopwatchDialDisplayParams
): StopwatchDialDisplayResult {
  const mode = normalizeStopwatchDialDisplayMode(params.displayMode);

  if (mode === 'split') {
    const safeSplitSec = Math.max(
      0,
      Math.floor(Number.isFinite(params.currentSplitSec) ? params.currentSplitSec : 0)
    );
    return {
      mode: 'split',
      isShowingCurrentSplit: true,
      watchFocusSec: safeSplitSec,
      watchPlannedSec: null,
      watchOverTarget: false,
      watchFocusLabel: 'Current Split',
      ringKeyPrefix: 'Current Split',
    };
  }

  if (params.subtaskInfo) {
    const safeSubSec = Math.max(
      0,
      Math.floor(
        Number.isFinite(params.subtaskInfo.focusSec) ? params.subtaskInfo.focusSec : 0
      )
    );
    return {
      mode: 'default',
      isShowingCurrentSplit: false,
      watchFocusSec: safeSubSec,
      watchPlannedSec: params.subtaskInfo.plannedSec,
      watchOverTarget: params.subtaskInfo.isOverTarget,
      watchFocusLabel: `Step ${params.subtaskInfo.stepNumber} Focus`,
      ringKeyPrefix: 'Focused',
    };
  }

  const safeTaskSec = Math.max(
    0,
    Math.floor(Number.isFinite(params.taskFocusedSec) ? params.taskFocusedSec : 0)
  );
  return {
    mode: 'default',
    isShowingCurrentSplit: false,
    watchFocusSec: safeTaskSec,
    watchPlannedSec: params.taskPlannedSec,
    watchOverTarget: params.taskOverTarget,
    watchFocusLabel: 'Focused Time',
    ringKeyPrefix: 'Focused',
  };
}

export interface StopwatchMainDialContext {
  taskCompleted: boolean;
  hasSubtask: boolean;
  hasCompletedSubtask: boolean;
  hasExplicitSubtaskSelection: boolean;
}

/**
 * Prevents the main circular watch dial from dropping back to 00:00 when a
 * task or subtask is finished:
 * - Completed tasks always display full task Focused Time (never an unstarted Bonus step).
 * - After any subtask is finished (with no explicit step clicked), the main dial
 *   stays on continuous task Focused Time while each step keeps tracking independently.
 * - Clicking a subtask row explicitly focuses that step's clock on the dial.
 */
export function shouldKeepContinuousTaskDial(params: StopwatchMainDialContext): boolean {
  if (params.taskCompleted) return true;
  if (!params.hasSubtask) return true;
  if (params.hasCompletedSubtask && !params.hasExplicitSubtaskSelection) return true;
  return false;
}

