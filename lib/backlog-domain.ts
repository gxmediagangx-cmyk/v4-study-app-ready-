import {
  addDaysToDateKey,
  getLocalDateKey,
  getWeekdayIndexFromDateKey,
  LIMITS,
  normalizeSubject,
  roundMinutesValue,
  sanitizeMinutes,
  sanitizeNote,
  sanitizeText,
  type StudySubtask,
  type StudyTask,
  type WeeklyScheduleEvent,
} from './tracker-shared.ts';

export type BacklogStatus = 'backlog' | 'in-progress' | 'done' | 'archived';

export type BacklogWorkKind =
  | 'new-lesson'
  | 'revision'
  | 'other'
  | 'exam-prep'
  | 'booklet'
  | 'external-solving'
  | 'mistake-review'
  | 'custom';

export type BacklogPriority = 'exam-bound' | 'current' | 'normal' | 'bonus';

export type BacklogStepSource =
  | 'explanation'
  | 'teacher-booklet'
  | 'class-sheet'
  | 'el-moaser'
  | 'tafawuq'
  | 'solving'
  | 'correction'
  | 'mistake-review'
  | 'custom';

export const BACKLOG_STATUS_OPTIONS: readonly { value: BacklogStatus; label: string }[] = [
  { value: 'backlog', label: 'Backlog' },
  { value: 'in-progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
  { value: 'archived', label: 'Archived' },
] as const;

export const BACKLOG_WORK_KIND_OPTIONS: readonly { value: BacklogWorkKind; label: string }[] = [
  { value: 'new-lesson', label: 'New Lesson' },
  { value: 'revision', label: 'Revision' },
  { value: 'other', label: 'Other' },
  { value: 'exam-prep', label: 'Exam prep' },
  { value: 'booklet', label: 'Booklet / Sheet' },
  { value: 'external-solving', label: 'External solving' },
  { value: 'mistake-review', label: 'Mistake review' },
  { value: 'custom', label: 'Custom' },
] as const;

export const BACKLOG_PRIORITY_OPTIONS: readonly { value: BacklogPriority; label: string }[] = [
  { value: 'exam-bound', label: 'Exam-bound' },
  { value: 'current', label: 'Current / New' },
  { value: 'normal', label: 'Normal backlog' },
  { value: 'bonus', label: 'Bonus' },
] as const;

export const BACKLOG_STEP_SOURCE_OPTIONS: readonly { value: BacklogStepSource; label: string }[] = [
  { value: 'explanation', label: 'Explanation' },
  { value: 'teacher-booklet', label: 'Teacher booklet' },
  { value: 'class-sheet', label: 'Class sheet' },
  { value: 'el-moaser', label: 'El Moaser' },
  { value: 'tafawuq', label: 'Tafawuq' },
  { value: 'solving', label: 'Solving' },
  { value: 'correction', label: 'Correction' },
  { value: 'mistake-review', label: 'Mistake review' },
  { value: 'custom', label: 'Custom' },
] as const;

export interface BacklogStep {
  id: string;
  title: string;
  source: BacklogStepSource;
  completed: boolean;
  isBonus: boolean;
  plannedMinutes?: number;
  actualMinutes?: number;
  order: number;
}

export interface BacklogJob {
  id: string;
  subject: string;
  lessonNumber: string;
  title: string;
  status: BacklogStatus;
  workKind?: BacklogWorkKind;
  customWorkKind?: string;
  priority?: BacklogPriority;
  isBonus?: boolean;
  targetDateKey?: string;
  estimatedMinutes?: number;
  sourceNote?: string;
  notes?: string;
  steps: BacklogStep[];
  order: number;
  linkedStudyDates: string[];
  sourceScheduleEventId?: string;
  sourceScheduleDateKey?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface BacklogSelectionSummary {
  count: number;
  knownEstimatedMinutes: number;
  unknownEstimateCount: number;
  deadlines: Array<{ jobId: string; label: string; targetDateKey: string; overdue: boolean }>;
  alreadyLinkedIds: string[];
}

export function sanitizeBacklogStatus(raw: unknown): BacklogStatus {
  if (raw === 'backlog' || raw === 'in-progress' || raw === 'done' || raw === 'archived') {
    return raw;
  }
  return 'backlog';
}

export function sanitizeBacklogWorkKind(raw: unknown): BacklogWorkKind | undefined {
  if (
    raw === 'new-lesson' ||
    raw === 'revision' ||
    raw === 'other' ||
    raw === 'exam-prep' ||
    raw === 'booklet' ||
    raw === 'external-solving' ||
    raw === 'mistake-review' ||
    raw === 'custom'
  ) {
    return raw;
  }
  return undefined;
}

export function sanitizeBacklogPriority(raw: unknown): BacklogPriority | undefined {
  if (raw === 'exam-bound' || raw === 'current' || raw === 'normal' || raw === 'bonus') {
    return raw;
  }
  return undefined;
}

export function sanitizeBacklogStepSource(raw: unknown): BacklogStepSource {
  if (
    raw === 'explanation' ||
    raw === 'teacher-booklet' ||
    raw === 'class-sheet' ||
    raw === 'el-moaser' ||
    raw === 'tafawuq' ||
    raw === 'solving' ||
    raw === 'correction' ||
    raw === 'mistake-review' ||
    raw === 'custom'
  ) {
    return raw;
  }
  return 'custom';
}

export function getBacklogStatusLabel(status: BacklogStatus): string {
  return BACKLOG_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? 'Backlog';
}

export function getBacklogWorkKindLabel(
  kind?: BacklogWorkKind,
  customWorkKind?: string
): string {
  if (kind === 'custom' && customWorkKind && customWorkKind.trim()) {
    return customWorkKind.trim();
  }
  if (!kind) return '';
  return BACKLOG_WORK_KIND_OPTIONS.find((o) => o.value === kind)?.label ?? '';
}

export function isBacklogJobBonus(job: Pick<BacklogJob, 'isBonus' | 'priority'>): boolean {
  return Boolean(job.isBonus || job.priority === 'bonus');
}

export function sanitizeCustomWorkKindsList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = sanitizeText(item, 48);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= LIMITS.MAX_CUSTOM_WORK_KINDS) break;
  }
  return out;
}

export function getBacklogPriorityLabel(priority?: BacklogPriority): string {
  if (!priority) return '';
  return BACKLOG_PRIORITY_OPTIONS.find((o) => o.value === priority)?.label ?? '';
}

export function getBacklogStepSourceLabel(source: BacklogStepSource): string {
  return BACKLOG_STEP_SOURCE_OPTIONS.find((o) => o.value === source)?.label ?? 'Custom';
}

export function sanitizeBacklogStep(
  raw: Partial<BacklogStep> | null | undefined,
  fallbackId: string,
  fallbackOrder: number
): BacklogStep | null {
  if (!raw || typeof raw !== 'object') return null;
  const title = sanitizeText(raw.title ?? '', LIMITS.MAX_TASK_TITLE_LEN);
  if (!title) return null;

  const id =
    String(raw.id || fallbackId)
      .replace(/[^a-zA-Z0-9_\-]/g, '')
      .slice(0, LIMITS.MAX_TASK_ID_LEN) || fallbackId;

  const step: BacklogStep = {
    id,
    title,
    source: sanitizeBacklogStepSource(raw.source),
    completed: Boolean(raw.completed),
    isBonus: Boolean(raw.isBonus),
    order:
      typeof raw.order === 'number' && Number.isFinite(raw.order)
        ? Math.max(0, Math.floor(raw.order))
        : fallbackOrder,
  };

  const planned = sanitizeMinutes(raw.plannedMinutes);
  if (planned !== undefined) step.plannedMinutes = planned;
  const actual = sanitizeMinutes(raw.actualMinutes);
  if (actual !== undefined) step.actualMinutes = actual;

  return step;
}

export function sanitizeBacklogSteps(rawSteps: Partial<BacklogStep>[] | undefined): BacklogStep[] {
  if (!Array.isArray(rawSteps)) return [];
  const out: BacklogStep[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawSteps.length && out.length < LIMITS.MAX_BACKLOG_STEPS; i++) {
    const clean = sanitizeBacklogStep(rawSteps[i], `bstep_${i + 1}`, i);
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id);
      out.push(clean);
    }
  }
  out.sort((a, b) => a.order - b.order);
  return out.map((s, idx) => ({ ...s, order: idx }));
}

export function sanitizeBacklogJob(
  raw: Partial<BacklogJob> | null | undefined,
  fallbackId = `bl_${Date.now()}`
): BacklogJob | null {
  if (!raw || typeof raw !== 'object') return null;
  const title = sanitizeText(raw.title ?? '', LIMITS.MAX_TASK_TITLE_LEN);
  if (!title) return null;

  const id =
    String(raw.id || fallbackId)
      .replace(/[^a-zA-Z0-9_\-]/g, '')
      .slice(0, LIMITS.MAX_TASK_ID_LEN) || fallbackId;

  const now = Date.now();
  const createdAtMs =
    typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
      ? Math.max(1, Math.floor(raw.createdAtMs))
      : now;
  const updatedAtMs =
    typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
      ? Math.max(createdAtMs, Math.floor(raw.updatedAtMs))
      : createdAtMs;

  const linkedDatesSet = new Set<string>();
  if (Array.isArray(raw.linkedStudyDates)) {
    for (const d of raw.linkedStudyDates) {
      if (typeof d === 'string' && LIMITS.DATE_KEY_REGEX.test(d.trim())) {
        linkedDatesSet.add(d.trim());
      }
      if (linkedDatesSet.size >= 120) break;
    }
  }

  const job: BacklogJob = {
    id,
    subject: normalizeSubject(raw.subject),
    lessonNumber: sanitizeText(raw.lessonNumber ?? '', LIMITS.MAX_BACKLOG_LABEL_LEN),
    title,
    status: sanitizeBacklogStatus(raw.status),
    steps: sanitizeBacklogSteps(raw.steps),
    order:
      typeof raw.order === 'number' && Number.isFinite(raw.order)
        ? Math.max(0, Math.floor(raw.order))
        : 0,
    linkedStudyDates: Array.from(linkedDatesSet).sort(),
    createdAtMs,
    updatedAtMs,
  };

  const workKind = sanitizeBacklogWorkKind(raw.workKind);
  if (workKind) job.workKind = workKind;

  const customWorkKind = sanitizeText(raw.customWorkKind ?? '', 60);
  if (customWorkKind) job.customWorkKind = customWorkKind;

  const priority = sanitizeBacklogPriority(raw.priority);
  if (priority) job.priority = priority;

  if (typeof raw.isBonus === 'boolean' && raw.isBonus) {
    job.isBonus = true;
  }

  const rawTarget = typeof raw.targetDateKey === 'string' ? raw.targetDateKey.trim() : '';
  if (LIMITS.DATE_KEY_REGEX.test(rawTarget)) {
    job.targetDateKey = rawTarget;
  }

  const est = sanitizeMinutes(raw.estimatedMinutes);
  if (est !== undefined) job.estimatedMinutes = est;

  const sourceNote = sanitizeText(raw.sourceNote ?? '', LIMITS.MAX_BACKLOG_SOURCE_LEN);
  if (sourceNote) job.sourceNote = sourceNote;

  const notes = sanitizeNote(raw.notes ?? '', LIMITS.MAX_BACKLOG_NOTES_LEN).trim();
  if (notes) job.notes = notes;

  const rawSourceEventId =
    typeof raw.sourceScheduleEventId === 'string'
      ? raw.sourceScheduleEventId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64)
      : '';
  if (rawSourceEventId) job.sourceScheduleEventId = rawSourceEventId;

  const rawSourceDate =
    typeof raw.sourceScheduleDateKey === 'string' ? raw.sourceScheduleDateKey.trim() : '';
  if (LIMITS.DATE_KEY_REGEX.test(rawSourceDate)) {
    job.sourceScheduleDateKey = rawSourceDate;
  }

  return job;
}

export function sanitizeBacklogJobsList(rawList: Partial<BacklogJob>[] | undefined): BacklogJob[] {
  if (!Array.isArray(rawList)) return [];
  const out: BacklogJob[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawList.length && out.length < LIMITS.MAX_BACKLOG_JOBS; i++) {
    const clean = sanitizeBacklogJob(rawList[i], `bl_${i + 1}`);
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id);
      out.push(clean);
    }
  }
  return sortBacklogJobs(out);
}

/** Natural alphanumeric compare so L3, L4a, L4b, L10 stay in lesson order. */
export function compareLessonLabels(a: string, b: string): number {
  const cleanA = a.trim();
  const cleanB = b.trim();
  if (!cleanA && !cleanB) return 0;
  if (!cleanA) return 1;
  if (!cleanB) return -1;
  return cleanA.localeCompare(cleanB, undefined, { numeric: true, sensitivity: 'base' });
}

export function sortBacklogJobs(jobs: BacklogJob[]): BacklogJob[] {
  return [...jobs].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    const labelDiff = compareLessonLabels(a.lessonNumber, b.lessonNumber);
    if (labelDiff !== 0) return labelDiff;
    return a.createdAtMs - b.createdAtMs;
  });
}

export function getBacklogJobDisplayTitle(job: Pick<BacklogJob, 'lessonNumber' | 'title'>): string {
  return job.lessonNumber ? `${job.lessonNumber} — ${job.title}` : job.title;
}

export function getBacklogJobStepCounts(job: Pick<BacklogJob, 'steps'>): {
  total: number;
  requiredTotal: number;
  requiredDone: number;
  bonusTotal: number;
  bonusDone: number;
} {
  let requiredTotal = 0;
  let requiredDone = 0;
  let bonusTotal = 0;
  let bonusDone = 0;
  for (const s of job.steps) {
    if (s.isBonus) {
      bonusTotal += 1;
      if (s.completed) bonusDone += 1;
    } else {
      requiredTotal += 1;
      if (s.completed) requiredDone += 1;
    }
  }
  return {
    total: job.steps.length,
    requiredTotal,
    requiredDone,
    bonusTotal,
    bonusDone,
  };
}

/** Required steps govern completion; bonus steps never block finishing a job. */
export function areBacklogRequiredStepsDone(job: Pick<BacklogJob, 'steps'>): boolean {
  const required = job.steps.filter((s) => !s.isBonus);
  if (required.length === 0) return true;
  return required.every((s) => s.completed);
}

/** Returns job's known focus estimate, summing step estimates only if no explicit job estimate exists. */
export function resolveBacklogJobEstimateMinutes(
  job: Pick<BacklogJob, 'estimatedMinutes' | 'steps'>
): number | undefined {
  if (typeof job.estimatedMinutes === 'number' && job.estimatedMinutes > 0) {
    return job.estimatedMinutes;
  }
  let sum = 0;
  let any = false;
  for (const s of job.steps) {
    if (typeof s.plannedMinutes === 'number' && s.plannedMinutes > 0) {
      sum += s.plannedMinutes;
      any = true;
    }
  }
  return any ? roundMinutesValue(sum) : undefined;
}

export function isBacklogJobOverdue(
  job: Pick<BacklogJob, 'targetDateKey' | 'status'>,
  todayDateKey: string
): boolean {
  if (!job.targetDateKey) return false;
  if (job.status === 'done' || job.status === 'archived') return false;
  return job.targetDateKey < todayDateKey;
}

export function computeBacklogSelectionSummary(
  selectedJobs: BacklogJob[],
  targetDateKey: string,
  todayDateKey: string,
  tasksOnTargetDate: StudyTask[] = []
): BacklogSelectionSummary {
  let knownEstimatedMinutes = 0;
  let unknownEstimateCount = 0;
  const deadlines: BacklogSelectionSummary['deadlines'] = [];
  const alreadyLinkedIds: string[] = [];

  const linkedTaskJobIds = new Set(
    tasksOnTargetDate
      .map((t) => t.backlogJobId)
      .filter((id): id is string => Boolean(id))
  );

  for (const job of selectedJobs) {
    const est = resolveBacklogJobEstimateMinutes(job);
    if (est !== undefined) {
      knownEstimatedMinutes += est;
    } else {
      unknownEstimateCount += 1;
    }
    if (job.targetDateKey) {
      deadlines.push({
        jobId: job.id,
        label: job.lessonNumber || job.title,
        targetDateKey: job.targetDateKey,
        overdue: isBacklogJobOverdue(job, todayDateKey),
      });
    }
    if (
      job.linkedStudyDates.includes(targetDateKey) ||
      linkedTaskJobIds.has(job.id)
    ) {
      alreadyLinkedIds.push(job.id);
    }
  }

  return {
    count: selectedJobs.length,
    knownEstimatedMinutes: roundMinutesValue(knownEstimatedMinutes),
    unknownEstimateCount,
    deadlines,
    alreadyLinkedIds,
  };
}

export function formatBacklogMinutes(minutes?: number): string {
  if (minutes === undefined || minutes <= 0) return 'No estimate';
  const rounded = roundMinutesValue(minutes);
  if (rounded >= 60) {
    const hrs = Math.floor(rounded / 60);
    const rem = Math.round(rounded - hrs * 60);
    return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
  }
  return `${rounded}m`;
}

export function buildStudyTaskFromBacklogJob(
  job: BacklogJob,
  options?: {
    selectedStepIds?: string[];
    nowMs?: number;
  }
): StudyTask {
  const nowMs = options?.nowMs ?? Date.now();
  const rand = Math.random().toString(36).slice(2, 6);
  const selectedIds = options?.selectedStepIds ? new Set(options.selectedStepIds) : null;

  const stepsToInclude = selectedIds
    ? job.steps.filter((s) => selectedIds.has(s.id))
    : job.steps;

  const subtasks: StudySubtask[] = stepsToInclude.map((step) => {
    const sub: StudySubtask = {
      id: `sub_${step.id}_${rand}`,
      title: step.title,
      completed: step.completed,
      backlogStepId: step.id,
    };
    if (step.isBonus) sub.isBonus = true;
    if (step.plannedMinutes !== undefined) sub.plannedMinutes = step.plannedMinutes;
    if (step.actualMinutes !== undefined) sub.actualMinutes = step.actualMinutes;
    return sub;
  });

  const stepPlannedSum = stepsToInclude.reduce(
    (sum, s) => sum + (s.plannedMinutes ?? 0),
    0
  );
  const plannedMinutes =
    selectedIds && stepPlannedSum > 0
      ? roundMinutesValue(stepPlannedSum)
      : resolveBacklogJobEstimateMinutes(job);

  const task: StudyTask = {
    id: `task_bl_${job.id}_${Math.floor(nowMs).toString(36)}_${rand}`,
    title: getBacklogJobDisplayTitle(job),
    completed: selectedIds
      ? stepsToInclude.length > 0 &&
        stepsToInclude.every((s) => s.isBonus || s.completed)
      : areBacklogRequiredStepsDone(job) && job.status === 'done',
    subject: normalizeSubject(job.subject),
    subtasks,
    backlogJobId: job.id,
  };

  if (isBacklogJobBonus(job)) {
    task.isBonus = true;
  }
  if (plannedMinutes !== undefined && plannedMinutes > 0) {
    task.plannedMinutes = plannedMinutes;
  }

  return task;
}

export interface SyncBacklogFromStudyTaskOptions {
  /** Mirror task title, bonus flag, and explicit plannedMinutes back to the Backlog job. */
  syncMetadata?: boolean;
  /** Explicitly clear job.estimatedMinutes when task.plannedMinutes is undefined. */
  clearJobEstimate?: boolean;
  /** Add newly created subtasks (with backlogStepId) and reorder Backlog steps to match Study Plan. */
  syncStructure?: boolean;
  /** Remove a specific Backlog step ID when deleted from the Study Plan task. */
  deletedBacklogStepId?: string;
}

/**
 * Syncs completion, focused minutes, and (when requested) metadata & subtask edits
 * from a linked Study Plan task back onto the source Backlog job.
 * Partial progress keeps the job 'in-progress'; it only becomes 'done' when all required steps are complete.
 */
export function syncBacklogJobFromStudyTask(
  job: BacklogJob,
  task: StudyTask,
  studyDateKey: string,
  nowMs: number = Date.now(),
  options?: SyncBacklogFromStudyTaskOptions
): BacklogJob {
  const stepMap = new Map<string, StudySubtask>();
  const orderedLinkedSubIds: string[] = [];
  for (const sub of task.subtasks ?? []) {
    if (sub.backlogStepId) {
      stepMap.set(sub.backlogStepId, sub);
      orderedLinkedSubIds.push(sub.backlogStepId);
    }
  }

  const deletedId = options?.deletedBacklogStepId;
  const updatedExistingById = new Map<string, BacklogStep>();
  for (const step of job.steps) {
    if (deletedId && step.id === deletedId) continue;
    const linked = stepMap.get(step.id);
    if (!linked) {
      updatedExistingById.set(step.id, step);
      continue;
    }
    const nextStep: BacklogStep = {
      ...step,
      title: options?.syncMetadata ? linked.title : step.title,
      completed: Boolean(linked.completed),
      isBonus: options?.syncMetadata ? Boolean(linked.isBonus) : step.isBonus,
    };
    if (options?.syncMetadata) {
      if (linked.plannedMinutes !== undefined && linked.plannedMinutes > 0) {
        nextStep.plannedMinutes = linked.plannedMinutes;
      } else {
        delete nextStep.plannedMinutes;
      }
    }
    if (linked.actualMinutes !== undefined && linked.actualMinutes > 0) {
      nextStep.actualMinutes = Math.max(step.actualMinutes ?? 0, linked.actualMinutes);
    }
    updatedExistingById.set(step.id, nextStep);
  }

  let nextSteps: BacklogStep[];
  if (options?.syncStructure) {
    const usedIds = new Set<string>();
    const reordered: BacklogStep[] = [];
    for (const stepId of orderedLinkedSubIds) {
      if (deletedId && stepId === deletedId) continue;
      if (usedIds.has(stepId)) continue;
      const existing = updatedExistingById.get(stepId);
      if (existing) {
        reordered.push(existing);
        usedIds.add(stepId);
      } else {
        const sub = stepMap.get(stepId)!;
        const created: BacklogStep = {
          id: stepId,
          title: sub.title,
          source: 'custom',
          completed: Boolean(sub.completed),
          isBonus: Boolean(sub.isBonus),
          order: reordered.length,
        };
        if (sub.plannedMinutes !== undefined && sub.plannedMinutes > 0) {
          created.plannedMinutes = sub.plannedMinutes;
        }
        if (sub.actualMinutes !== undefined && sub.actualMinutes > 0) {
          created.actualMinutes = sub.actualMinutes;
        }
        reordered.push(created);
        usedIds.add(stepId);
      }
    }
    // Keep any Backlog steps that aren't currently shown on today's Study Plan task (unless explicitly deleted)
    for (const step of job.steps) {
      if (deletedId && step.id === deletedId) continue;
      if (!usedIds.has(step.id)) {
        const kept = updatedExistingById.get(step.id);
        if (kept) reordered.push(kept);
      }
    }
    nextSteps = reordered.map((s, idx) => ({ ...s, order: idx }));
  } else {
    nextSteps = Array.from(updatedExistingById.values()).map((s, idx) => ({ ...s, order: idx }));
  }

  const hasLinkedSubtasks = stepMap.size > 0 || (options?.syncStructure && nextSteps.length > 0);
  const required = nextSteps.filter((s) => !s.isBonus);
  const allRequiredDone =
    required.length > 0
      ? required.every((s) => s.completed)
      : Boolean(task.completed);

  const anyProgress =
    Boolean(task.completed) ||
    nextSteps.some((s) => s.completed || (s.actualMinutes ?? 0) > 0) ||
    (task.actualMinutes ?? 0) > 0;

  let nextStatus: BacklogStatus = job.status;
  if (job.status !== 'archived') {
    if (hasLinkedSubtasks) {
      if (allRequiredDone) {
        nextStatus = 'done';
      } else if (anyProgress) {
        nextStatus = 'in-progress';
      } else {
        nextStatus = 'backlog';
      }
    } else if (task.completed) {
      nextStatus = 'done';
    } else if (anyProgress) {
      nextStatus = 'in-progress';
    } else {
      nextStatus = 'backlog';
    }
  }

  const nextLinkedDates = job.linkedStudyDates.includes(studyDateKey)
    ? job.linkedStudyDates
    : [...job.linkedStudyDates, studyDateKey].sort();

  const updatedJob: BacklogJob = {
    ...job,
    steps: nextSteps,
    status: nextStatus,
    linkedStudyDates: nextLinkedDates,
    updatedAtMs: Math.max(job.updatedAtMs, Math.floor(nowMs)),
  };

  if (options?.syncMetadata) {
    const prefix = job.lessonNumber ? `${job.lessonNumber} — ` : '';
    const rawTitle = task.title.trim();
    if (rawTitle) {
      updatedJob.title =
        prefix && rawTitle.startsWith(prefix) ? rawTitle.slice(prefix.length).trim() || rawTitle : rawTitle;
    }
    if (task.isBonus) {
      updatedJob.isBonus = true;
    } else {
      delete updatedJob.isBonus;
      if (updatedJob.priority === 'bonus') delete updatedJob.priority;
    }
    if (task.plannedMinutes !== undefined && task.plannedMinutes > 0) {
      updatedJob.estimatedMinutes = task.plannedMinutes;
    } else if (options.clearJobEstimate) {
      delete updatedJob.estimatedMinutes;
    }
  }

  return updatedJob;
}

// --- Friday-Thursday Week, Scheduled Lesson Forecast, Materializer & Pace Calculator ---

export function getFridayToThursdayWeekBounds(anchorDateKey: string): {
  startDateKey: string;
  endDateKey: string;
} {
  const weekday = getWeekdayIndexFromDateKey(anchorDateKey); // 0=Sun..6=Sat
  const daysSinceFriday = (weekday - 5 + 7) % 7;
  const start = addDaysToDateKey(anchorDateKey, -daysSinceFriday);
  const end = addDaysToDateKey(getLocalDateKey(start), 6);
  return {
    startDateKey: getLocalDateKey(start),
    endDateKey: getLocalDateKey(end),
  };
}

export function diffDateKeysInDays(fromDateKey: string, toDateKey: string): number {
  const a = addDaysToDateKey(fromDateKey, 0);
  const b = addDaysToDateKey(toDateKey, 0);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}

function stableShortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/** Deterministic ID so refreshing or syncing across devices can never create duplicate jobs for the same lesson occurrence & rule. */
export function buildDeterministicScheduleJobId(
  eventId: string,
  dateKey: string,
  ruleId: string
): string {
  const cleanDate = dateKey.replace(/-/g, '');
  const hash = stableShortHash(`${eventId}::${dateKey}::${ruleId}`);
  const safeEvt = eventId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'evt';
  const safeRule = ruleId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10) || 'rule';
  return `bl_sch_${safeEvt}_${cleanDate}_${safeRule}_${hash}`.slice(0, LIMITS.MAX_TASK_ID_LEN);
}

export interface ForecastedBacklogJob {
  deterministicId: string;
  dateKey: string;
  eventId: string;
  eventTitle: string;
  subject: string;
  ruleId: string;
  title: string;
  workKind?: BacklogWorkKind;
  customWorkKind?: string;
  priority?: BacklogPriority;
  isBonus: boolean;
  estimatedMinutes?: number;
  notes?: string;
  dueDateKey?: string;
  stepsCount: number;
}

export interface ForecastedBatch {
  dateKey: string;
  eventId: string;
  eventTitle: string;
  subject: string;
  jobs: ForecastedBacklogJob[];
  totalMinutes: number;
}

export const DISMISSED_SCHEDULE_JOB_IDS_KEY = 'ruvo_dismissed_sched_jobs_v1';

export function loadDismissedScheduleJobIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(DISMISSED_SCHEDULE_JOB_IDS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string' && v.length > 0));
  } catch {
    return new Set();
  }
}

export function addDismissedScheduleJobId(jobId: string): Set<string> {
  const next = loadDismissedScheduleJobIds();
  if (!jobId) return next;
  next.add(jobId);
  const capped = Array.from(next).slice(-400);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DISMISSED_SCHEDULE_JOB_IDS_KEY, JSON.stringify(capped));
    } catch {
      // Ignore storage quota issues.
    }
  }
  return new Set(capped);
}

function normalizeJobTitleKey(subject: string, title: string): string {
  return `${normalizeSubject(subject).toLowerCase()}::${title.trim().replace(/\s+/g, ' ').toLowerCase()}`;
}

export function forecastScheduledBacklogJobs(
  events: WeeklyScheduleEvent[],
  existingJobs: BacklogJob[],
  fromDateKey: string,
  toDateKey: string,
  dismissedJobIds?: ReadonlySet<string>
): ForecastedBacklogJob[] {
  if (
    !LIMITS.DATE_KEY_REGEX.test(fromDateKey) ||
    !LIMITS.DATE_KEY_REGEX.test(toDateKey) ||
    toDateKey < fromDateKey
  ) {
    return [];
  }

  const eventsWithRules = events.filter(
    (e) => e.recurrence === 'weekly' && Array.isArray(e.backlogRules) && e.backlogRules.length > 0
  );
  if (eventsWithRules.length === 0) return [];

  const existingIds = new Set(existingJobs.map((j) => j.id));
  const existingSameDayTitleKeysByDate = new Map<string, Set<string>>();
  for (const j of existingJobs) {
    if (j.status === 'archived') continue;
    const key = normalizeJobTitleKey(j.subject, j.title);
    for (const dkCandidate of [j.sourceScheduleDateKey, j.targetDateKey]) {
      if (!dkCandidate || !LIMITS.DATE_KEY_REGEX.test(dkCandidate)) continue;
      let bucket = existingSameDayTitleKeysByDate.get(dkCandidate);
      if (!bucket) {
        bucket = new Set<string>();
        existingSameDayTitleKeysByDate.set(dkCandidate, bucket);
      }
      bucket.add(key);
    }
  }
  const totalDays = Math.min(365, Math.max(0, diffDateKeysInDays(fromDateKey, toDateKey)));
  const out: ForecastedBacklogJob[] = [];

  for (let offset = 0; offset <= totalDays; offset++) {
    const dk = getLocalDateKey(addDaysToDateKey(fromDateKey, offset));
    const weekday = getWeekdayIndexFromDateKey(dk);
    const sameDayKeys = existingSameDayTitleKeysByDate.get(dk);
    for (const evt of eventsWithRules) {
      if (evt.dayOfWeek !== weekday) continue;
      if (evt.overrides?.[dk]?.cancelled) continue;
      for (const rule of evt.backlogRules ?? []) {
        if (!rule.title || !rule.title.trim()) continue;
        const detId = buildDeterministicScheduleJobId(evt.id, dk, rule.id);
        const titleKey = normalizeJobTitleKey(evt.subject, rule.title);
        if (existingIds.has(detId) || dismissedJobIds?.has(detId) || sameDayKeys?.has(titleKey)) {
          continue;
        }
        const dueDateKey =
          typeof rule.dueOffsetDays === 'number' && rule.dueOffsetDays >= 0
            ? getLocalDateKey(addDaysToDateKey(dk, rule.dueOffsetDays))
            : undefined;
        const ruleStepMinutes = (rule.steps ?? []).reduce(
          (sum, s) => sum + (typeof s.plannedMinutes === 'number' && s.plannedMinutes > 0 ? s.plannedMinutes : 0),
          0
        );
        const estimatedMinutes =
          typeof rule.estimatedMinutes === 'number' && rule.estimatedMinutes > 0
            ? rule.estimatedMinutes
            : ruleStepMinutes > 0
            ? roundMinutesValue(ruleStepMinutes)
            : undefined;
        out.push({
          deterministicId: detId,
          dateKey: dk,
          eventId: evt.id,
          eventTitle: evt.title,
          subject: normalizeSubject(evt.subject),
          ruleId: rule.id,
          title: rule.title,
          workKind: sanitizeBacklogWorkKind(rule.workKind),
          customWorkKind: rule.customWorkKind,
          priority: sanitizeBacklogPriority(rule.priority),
          isBonus: Boolean(rule.isBonus || rule.priority === 'bonus'),
          estimatedMinutes,
          notes: rule.notes,
          dueDateKey,
          stepsCount: rule.steps?.length ?? 0,
        });
      }
    }
  }
  return out;
}

export function groupForecastsIntoBatches(
  forecasts: ForecastedBacklogJob[]
): ForecastedBatch[] {
  const map = new Map<string, ForecastedBatch>();
  for (const f of forecasts) {
    const key = `${f.dateKey}::${f.eventId}`;
    const existing = map.get(key);
    if (existing) {
      existing.jobs.push(f);
      existing.totalMinutes = roundMinutesValue(
        existing.totalMinutes + (f.estimatedMinutes ?? 0)
      );
    } else {
      map.set(key, {
        dateKey: f.dateKey,
        eventId: f.eventId,
        eventTitle: f.eventTitle,
        subject: f.subject,
        jobs: [f],
        totalMinutes: roundMinutesValue(f.estimatedMinutes ?? 0),
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
    return a.subject.localeCompare(b.subject);
  });
}

/**
 * Generates real BacklogJob entries ONLY for lessons whose scheduled date equals activeDateKey
 * (never generating future dates prematurely) and never duplicating existing deterministic IDs.
 */
export function materializeDueScheduledBacklogJobs(
  events: WeeklyScheduleEvent[],
  existingJobs: BacklogJob[],
  activeDateKey: string,
  nowMs: number = Date.now(),
  dismissedJobIds?: ReadonlySet<string>
): BacklogJob[] {
  if (!LIMITS.DATE_KEY_REGEX.test(activeDateKey)) return [];
  const eventsWithRules = events.filter(
    (e) => e.recurrence === 'weekly' && Array.isArray(e.backlogRules) && e.backlogRules.length > 0
  );
  if (eventsWithRules.length === 0) return [];

  const existingIds = new Set(existingJobs.map((j) => j.id));
  // Guard against manual duplicates for the same lesson/day (same subject + normalized title + date)
  const existingSameDayTitleKeys = new Set(
    existingJobs
      .filter(
        (j) =>
          j.status !== 'archived' &&
          (j.sourceScheduleDateKey === activeDateKey || j.targetDateKey === activeDateKey)
      )
      .map((j) => normalizeJobTitleKey(j.subject, j.title))
  );
  const weekday = getWeekdayIndexFromDateKey(activeDateKey);
  let nextOrder = existingJobs.reduce((m, j) => Math.max(m, j.order), -1) + 1;
  const created: BacklogJob[] = [];

  for (const evt of eventsWithRules) {
    if (evt.dayOfWeek !== weekday) continue;
    if (evt.overrides?.[activeDateKey]?.cancelled) continue;
    for (const rule of evt.backlogRules ?? []) {
      if (!rule.title || !rule.title.trim()) continue;
      const detId = buildDeterministicScheduleJobId(evt.id, activeDateKey, rule.id);
      const titleKey = normalizeJobTitleKey(evt.subject, rule.title);
      if (
        existingIds.has(detId) ||
        dismissedJobIds?.has(detId) ||
        existingSameDayTitleKeys.has(titleKey)
      ) {
        continue;
      }
      existingIds.add(detId);
      existingSameDayTitleKeys.add(titleKey);

      const steps: BacklogStep[] = (rule.steps ?? []).map((s, idx) => {
        const st: BacklogStep = {
          id: `${detId}_s${idx + 1}`.slice(0, LIMITS.MAX_TASK_ID_LEN),
          title: s.title,
          source: 'custom',
          completed: false,
          isBonus: Boolean(s.isBonus),
          order: idx,
        };
        if (typeof s.plannedMinutes === 'number' && s.plannedMinutes > 0) {
          st.plannedMinutes = s.plannedMinutes;
        }
        return st;
      });

      const dueDateKey =
        typeof rule.dueOffsetDays === 'number' && rule.dueOffsetDays >= 0
          ? getLocalDateKey(addDaysToDateKey(activeDateKey, rule.dueOffsetDays))
          : undefined;

      const job: BacklogJob = {
        id: detId,
        subject: normalizeSubject(evt.subject),
        lessonNumber: '',
        title: rule.title,
        status: 'backlog',
        steps,
        order: nextOrder++,
        linkedStudyDates: [],
        sourceScheduleEventId: evt.id,
        sourceScheduleDateKey: activeDateKey,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };

      const wk = sanitizeBacklogWorkKind(rule.workKind);
      if (wk) job.workKind = wk;
      if (rule.customWorkKind) job.customWorkKind = rule.customWorkKind;
      const prio = sanitizeBacklogPriority(rule.priority);
      if (prio) job.priority = prio;
      if (rule.isBonus || rule.priority === 'bonus') job.isBonus = true;
      if (typeof rule.estimatedMinutes === 'number' && rule.estimatedMinutes > 0) {
        job.estimatedMinutes = rule.estimatedMinutes;
      }
      if (rule.notes) job.notes = rule.notes;
      if (dueDateKey) job.targetDateKey = dueDateKey;

      created.push(job);
    }
  }

  return created;
}

export interface BacklogPaceMilestone {
  dateKey: string;
  label: string;
  incomingCount: number;
  finishBeforeCount: number;
  isFinal?: boolean;
}

export interface BacklogPacePlan {
  openCount: number;
  incomingCount: number;
  totalProjectedCount: number;
  bonusExcludedOpenCount: number;
  bonusExcludedIncomingCount: number;
  daysAvailable: number;
  jobsPerDay: number;
  totalEstimatedMinutes: number;
  minutesPerDay: number;
  unknownEstimateCount: number;
  milestones: BacklogPaceMilestone[];
  incomingForecasts: ForecastedBacklogJob[];
}

export function computeBacklogPacePlan(
  jobs: BacklogJob[],
  events: WeeklyScheduleEvent[],
  activeDateKey: string,
  targetDateKey: string,
  options?: { includeBonus?: boolean }
): BacklogPacePlan {
  const includeBonus = Boolean(options?.includeBonus);
  const effectiveTarget =
    LIMITS.DATE_KEY_REGEX.test(targetDateKey) && targetDateKey >= activeDateKey
      ? targetDateKey
      : activeDateKey;

  const daysAvailable = Math.max(1, diffDateKeysInDays(activeDateKey, effectiveTarget) + 1);

  const allOpen = jobs.filter((j) => j.status === 'backlog' || j.status === 'in-progress');
  let bonusExcludedOpenCount = 0;
  const openJobs = allOpen.filter((j) => {
    if (!includeBonus && isBacklogJobBonus(j)) {
      bonusExcludedOpenCount += 1;
      return false;
    }
    return true;
  });

  const allIncoming = forecastScheduledBacklogJobs(events, jobs, activeDateKey, effectiveTarget);
  let bonusExcludedIncomingCount = 0;
  const incomingForecasts = allIncoming.filter((f) => {
    if (!includeBonus && f.isBonus) {
      bonusExcludedIncomingCount += 1;
      return false;
    }
    return true;
  });

  const openCount = openJobs.length;
  const incomingCount = incomingForecasts.length;
  const totalProjectedCount = openCount + incomingCount;
  const jobsPerDay = Math.round((totalProjectedCount / daysAvailable) * 10) / 10;

  let totalEstimatedMinutes = 0;
  let unknownEstimateCount = 0;

  for (const j of openJobs) {
    const est = resolveBacklogJobEstimateMinutes(j);
    if (est !== undefined && est > 0) totalEstimatedMinutes += est;
    else unknownEstimateCount += 1;
  }
  for (const f of incomingForecasts) {
    if (f.estimatedMinutes !== undefined && f.estimatedMinutes > 0) {
      totalEstimatedMinutes += f.estimatedMinutes;
    } else {
      unknownEstimateCount += 1;
    }
  }
  totalEstimatedMinutes = roundMinutesValue(totalEstimatedMinutes);
  const minutesPerDay = roundMinutesValue(totalEstimatedMinutes / daysAvailable);

  const milestones: BacklogPaceMilestone[] = [];
  const batchesByDate = new Map<string, { count: number; subjects: Set<string> }>();
  for (const f of incomingForecasts) {
    if (f.dateKey === activeDateKey) continue;
    const entry = batchesByDate.get(f.dateKey) ?? { count: 0, subjects: new Set<string>() };
    entry.count += 1;
    entry.subjects.add(f.subject);
    batchesByDate.set(f.dateKey, entry);
  }

  const sortedBatchDates = Array.from(batchesByDate.keys()).sort();
  let availablePool = openCount;
  for (const dk of sortedBatchDates) {
    const batch = batchesByDate.get(dk)!;
    const daysBeforeBatch = Math.max(1, diffDateKeysInDays(activeDateKey, dk));
    const targetByThen = Math.min(
      totalProjectedCount,
      Math.max(0, Math.round(daysBeforeBatch * (totalProjectedCount / daysAvailable)))
    );
    const subjLabel = Array.from(batch.subjects).slice(0, 2).join(', ');
    milestones.push({
      dateKey: dk,
      label: `${subjLabel} (+${batch.count})`,
      incomingCount: batch.count,
      finishBeforeCount: Math.min(totalProjectedCount, Math.max(targetByThen, 0)),
    });
    availablePool += batch.count;
  }

  if (totalProjectedCount > 0 || milestones.length === 0) {
    milestones.push({
      dateKey: effectiveTarget,
      label: 'All backlog clear',
      incomingCount: 0,
      finishBeforeCount: Math.max(totalProjectedCount, availablePool - incomingCount + incomingCount),
      isFinal: true,
    });
  }

  return {
    openCount,
    incomingCount,
    totalProjectedCount,
    bonusExcludedOpenCount,
    bonusExcludedIncomingCount,
    daysAvailable,
    jobsPerDay,
    totalEstimatedMinutes,
    minutesPerDay,
    unknownEstimateCount,
    milestones,
    incomingForecasts,
  };
}

/**
 * Mirrors late Backlog edits (title, subject, bonus flag, estimate, and added/renamed steps)
 * onto an already-linked Study Plan task without resetting timers, actual minutes, or progress.
 */
export function syncStudyTaskFromBacklogJob(
  task: StudyTask,
  job: BacklogJob
): StudyTask {
  const next: StudyTask = {
    ...task,
    title: getBacklogJobDisplayTitle(job),
    subject: normalizeSubject(job.subject),
    completed: job.status === 'done' ? true : job.status === 'archived' ? task.completed : false,
  };

  if (isBacklogJobBonus(job)) {
    next.isBonus = true;
  } else {
    delete next.isBonus;
  }

  const est = resolveBacklogJobEstimateMinutes(job);
  if (est !== undefined && est > 0) {
    next.plannedMinutes = est;
  } else {
    delete next.plannedMinutes;
  }

  const existingSubs = task.subtasks ?? [];
  const existingByStepId = new Map<string, StudySubtask>();
  for (const sub of existingSubs) {
    if (sub.backlogStepId) existingByStepId.set(sub.backlogStepId, sub);
  }

  const syncedSteps: StudySubtask[] = job.steps.map((step) => {
    const prev = existingByStepId.get(step.id);
    if (prev) {
      const updatedSub: StudySubtask = {
        ...prev,
        title: step.title,
        completed: step.completed,
      };
      if (step.isBonus) updatedSub.isBonus = true;
      else delete updatedSub.isBonus;
      if (step.plannedMinutes !== undefined && step.plannedMinutes > 0) {
        updatedSub.plannedMinutes = step.plannedMinutes;
      } else {
        delete updatedSub.plannedMinutes;
      }
      return updatedSub;
    }
    const createdSub: StudySubtask = {
      id: `sub_${step.id}_${Math.random().toString(36).slice(2, 6)}`,
      title: step.title,
      completed: step.completed,
      backlogStepId: step.id,
    };
    if (step.isBonus) createdSub.isBonus = true;
    if (step.plannedMinutes !== undefined) createdSub.plannedMinutes = step.plannedMinutes;
    return createdSub;
  });

  // Preserve any custom ad-hoc subtasks created directly on Today (without backlogStepId)
  const adHocSubs = existingSubs.filter((s) => !s.backlogStepId);
  if (job.steps.length > 0 || adHocSubs.length > 0) {
    next.subtasks = [...syncedSteps, ...adHocSubs];
  }

  return next;
}
