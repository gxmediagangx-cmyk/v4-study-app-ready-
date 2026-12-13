import {
  LIMITS,
  normalizeSubject,
  roundMinutesValue,
  sanitizeMinutes,
  sanitizeNote,
  sanitizeText,
  type StudySubtask,
  type StudyTask,
} from './tracker-shared.ts';

export type BacklogStatus = 'backlog' | 'in-progress' | 'done' | 'archived';

export type BacklogWorkKind =
  | 'new-lesson'
  | 'revision'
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
  { value: 'new-lesson', label: 'New lesson' },
  { value: 'revision', label: 'Revision' },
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
  priority?: BacklogPriority;
  targetDateKey?: string;
  estimatedMinutes?: number;
  sourceNote?: string;
  notes?: string;
  steps: BacklogStep[];
  order: number;
  linkedStudyDates: string[];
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

export function getBacklogWorkKindLabel(kind?: BacklogWorkKind): string {
  if (!kind) return '';
  return BACKLOG_WORK_KIND_OPTIONS.find((o) => o.value === kind)?.label ?? '';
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

  const priority = sanitizeBacklogPriority(raw.priority);
  if (priority) job.priority = priority;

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

  if (job.priority === 'bonus') {
    task.isBonus = true;
  }
  if (plannedMinutes !== undefined && plannedMinutes > 0) {
    task.plannedMinutes = plannedMinutes;
  }

  return task;
}

/**
 * Syncs completion and focused minutes from a linked Study Plan task back onto the source Backlog job.
 * Partial progress keeps the job 'in-progress'; it only becomes 'done' when all required steps are complete.
 */
export function syncBacklogJobFromStudyTask(
  job: BacklogJob,
  task: StudyTask,
  studyDateKey: string,
  nowMs: number = Date.now()
): BacklogJob {
  const stepMap = new Map<string, StudySubtask>();
  for (const sub of task.subtasks ?? []) {
    if (sub.backlogStepId) {
      stepMap.set(sub.backlogStepId, sub);
    }
  }

  const nextSteps = job.steps.map((step) => {
    const linked = stepMap.get(step.id);
    if (!linked) return step;
    const nextStep: BacklogStep = {
      ...step,
      completed: Boolean(linked.completed),
    };
    if (linked.actualMinutes !== undefined && linked.actualMinutes > 0) {
      nextStep.actualMinutes = Math.max(step.actualMinutes ?? 0, linked.actualMinutes);
    }
    return nextStep;
  });

  const hasLinkedSubtasks = stepMap.size > 0;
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

  return {
    ...job,
    steps: nextSteps,
    status: nextStatus,
    linkedStudyDates: nextLinkedDates,
    updatedAtMs: Math.max(job.updatedAtMs, Math.floor(nowMs)),
  };
}
