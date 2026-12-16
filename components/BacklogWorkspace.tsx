'use client';

import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  BookMarked,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  Layers,
  ListChecks,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_BACKLOG_SUBJECT_PREFERENCES,
  loadLocalBacklogSubjectPreferences,
  saveLocalBacklogSubjectPreferences,
  type BacklogSubjectPreferences,
} from '@/lib/local-storage';
import {
  areBacklogRequiredStepsDone,
  BACKLOG_PRIORITY_OPTIONS,
  BACKLOG_STATUS_OPTIONS,
  BACKLOG_STEP_SOURCE_OPTIONS,
  BACKLOG_WORK_KIND_OPTIONS,
  computeBacklogSelectionSummary,
  formatBacklogMinutes,
  getBacklogJobDisplayTitle,
  getBacklogJobStepCounts,
  getBacklogPriorityLabel,
  getBacklogStatusLabel,
  getBacklogStepSourceLabel,
  getBacklogWorkKindLabel,
  isBacklogJobBonus,
  isBacklogJobOverdue,
  resolveBacklogJobEstimateMinutes,
  SENIOR_3_SUBJECTS,
  sortBacklogJobs,
  type BacklogJob,
  type BacklogPriority,
  type BacklogStatus,
  type BacklogStep,
  type BacklogStepSource,
  type BacklogWorkKind,
  type ForecastedBatch,
  type StudyTask,
  type StudyTemplate,
  type WeeklyScheduleEvent,
} from '@/lib/daily-tracker';
import { BacklogCreatePanel } from './BacklogCreatePanel';
import { BacklogPaceSection } from './BacklogPaceSection';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { DecimalMinutesInput } from './DecimalMinutesInput';
import { FeatureGuideTip } from './FeatureGuideTip';
import { getSubjectIcon } from './subject-icons';

interface BacklogWorkspaceProps {
  jobs: BacklogJob[];
  activeDateKey: string;
  todayTasks: StudyTask[];
  onCreateJob: (payload: {
    subject: string;
    lessonNumber: string;
    title: string;
    workKind?: BacklogWorkKind;
    customWorkKind?: string;
    priority?: BacklogPriority;
    isBonus?: boolean;
    estimatedMinutes?: number;
    targetDateKey?: string;
    sourceNote?: string;
    notes?: string;
    steps?: BacklogStep[];
  }) => BacklogJob;
  onUpdateJob: (job: BacklogJob) => void;
  onDeleteJob: (jobId: string) => void;
  onReorderJob: (jobId: string, direction: 'up' | 'down') => void;
  onAddJobsToStudyPlan: (
    jobIds: string[],
    targetDateKey: string,
    selectedStepIdsByJob?: Record<string, string[]>
  ) => void;
  onOpenStudyPlanTask: (backlogJobId: string) => void;
  initialSelectedJobId?: string | null;
  subjectPrefs?: BacklogSubjectPreferences;
  onChangeSubjectPrefs?: (next: BacklogSubjectPreferences) => void;
  scheduleEvents?: WeeklyScheduleEvent[];
  paceTargetDateKey?: string;
  paceIncludeBonus?: boolean;
  customWorkKinds?: string[];
  onChangePaceTargetDateKey?: (next: string) => void;
  onChangePaceIncludeBonus?: (next: boolean) => void;
  onAddCustomWorkKind?: (label: string) => void;
  onStartScheduledBatchEarly?: (batch: ForecastedBatch) => void;
  templates?: StudyTemplate[];
  onOpenCalendar?: () => void;
}

type StatusFilter = 'active' | 'overdue' | BacklogStatus | 'all';
type ScheduleFilter = 'all' | 'scheduled' | 'unscheduled';

const getNowMs = (): number => Date.now();

function getPriorityTone(priority?: BacklogPriority): string {
  switch (priority) {
    case 'exam-bound':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
    case 'current':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';
    case 'bonus':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30';
    case 'normal':
    default:
      return 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20';
  }
}

function getStatusTone(status: BacklogStatus): string {
  switch (status) {
    case 'in-progress':
      return 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30';
    case 'done':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'archived':
      return 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/25';
    case 'backlog':
    default:
      return 'bg-slate-100 dark:bg-[#151B30] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45]';
  }
}

export function BacklogWorkspace({
  jobs,
  activeDateKey,
  todayTasks,
  onCreateJob,
  onUpdateJob,
  onDeleteJob,
  onReorderJob,
  onAddJobsToStudyPlan,
  onOpenStudyPlanTask,
  initialSelectedJobId = null,
  subjectPrefs: controlledSubjectPrefs,
  onChangeSubjectPrefs,
  scheduleEvents = [],
  paceTargetDateKey = '',
  paceIncludeBonus = false,
  customWorkKinds = [],
  onChangePaceTargetDateKey,
  onChangePaceIncludeBonus,
  onAddCustomWorkKind,
  onStartScheduledBatchEarly,
  templates = [],
  onOpenCalendar,
}: BacklogWorkspaceProps) {
  const [subjectFilter, setSubjectFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedJobId, setSelectedJobId] = useState<string | null>(initialSelectedJobId);
  const [inlineStepJobId, setInlineStepJobId] = useState<string | null>(null);
  const [inlineStepDraft, setInlineStepDraft] = useState('');
  const [rightPanelMode, setRightPanelMode] = useState<'details' | 'create'>('details');
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);

  const [localPaceTargetDateKey, setLocalPaceTargetDateKey] = useState(paceTargetDateKey);
  const [localPaceIncludeBonus, setLocalPaceIncludeBonus] = useState(paceIncludeBonus);
  const [localCustomWorkKinds, setLocalCustomWorkKinds] = useState<string[]>(customWorkKinds);

  const activePaceTargetDateKey = onChangePaceTargetDateKey
    ? paceTargetDateKey
    : localPaceTargetDateKey;
  const activePaceIncludeBonus = onChangePaceIncludeBonus
    ? paceIncludeBonus
    : localPaceIncludeBonus;
  const activeCustomWorkKinds = onAddCustomWorkKind
    ? customWorkKinds
    : localCustomWorkKinds;

  const handleSetPaceTargetDateKey = (next: string) => {
    if (onChangePaceTargetDateKey) onChangePaceTargetDateKey(next);
    else setLocalPaceTargetDateKey(next);
  };
  const handleSetPaceIncludeBonus = (next: boolean) => {
    if (onChangePaceIncludeBonus) onChangePaceIncludeBonus(next);
    else setLocalPaceIncludeBonus(next);
  };
  const handleAddCustomKind = (label: string) => {
    const clean = label.trim();
    if (!clean) return;
    if (onAddCustomWorkKind) {
      onAddCustomWorkKind(clean);
    } else {
      setLocalCustomWorkKinds((prev) =>
        prev.some((k) => k.toLowerCase() === clean.toLowerCase())
          ? prev
          : [...prev, clean]
      );
    }
  };

  const [checkedJobIds, setCheckedJobIds] = useState<string[]>([]);
  const [targetDateKey, setTargetDateKey] = useState(activeDateKey);
  const [selectedStepIdsByJob, setSelectedStepIdsByJob] = useState<Record<string, string[]>>({});

  // New step form inside details panel
  const [newStepTitle, setNewStepTitle] = useState('');
  const [newStepSource, setNewStepSource] = useState<BacklogStepSource>('explanation');
  const [newStepIsBonus, setNewStepIsBonus] = useState(false);
  const [newStepMinutes, setNewStepMinutes] = useState<number | undefined>(undefined);

  // Subject customization (hide/show default subjects + add custom subjects)
  const [localSubjectPrefs, setLocalSubjectPrefs] = useState<BacklogSubjectPreferences>(() =>
    typeof window === 'undefined'
      ? { ...DEFAULT_BACKLOG_SUBJECT_PREFERENCES }
      : loadLocalBacklogSubjectPreferences()
  );
  const subjectPrefs = controlledSubjectPrefs ?? localSubjectPrefs;
  const [showManageSubjects, setShowManageSubjects] = useState(false);
  const [newCustomSubject, setNewCustomSubject] = useState('');

  const orderedJobs = useMemo(() => sortBacklogJobs(jobs), [jobs]);

  const linkedJobIdsOnTargetDate = useMemo(() => {
    const set = new Set<string>();
    if (targetDateKey === activeDateKey) {
      for (const t of todayTasks) {
        if (t.backlogJobId) set.add(t.backlogJobId);
      }
    }
    for (const j of orderedJobs) {
      if (j.linkedStudyDates.includes(targetDateKey)) {
        set.add(j.id);
      }
    }
    return set;
  }, [orderedJobs, todayTasks, targetDateKey, activeDateKey]);

  const subjectCounts = useMemo(() => {
    const map = new Map<string, number>();
    let openTotal = 0;
    let overdueTotal = 0;
    let doneTotal = 0;
    let archivedTotal = 0;
    for (const j of orderedJobs) {
      if (j.status === 'done') {
        doneTotal += 1;
        continue;
      }
      if (j.status === 'archived') {
        archivedTotal += 1;
        continue;
      }
      openTotal += 1;
      if (isBacklogJobOverdue(j, activeDateKey)) overdueTotal += 1;
      map.set(j.subject, (map.get(j.subject) ?? 0) + 1);
    }
    return { map, openTotal, overdueTotal, doneTotal, archivedTotal };
  }, [orderedJobs, activeDateKey]);

  const allKnownSubjects = useMemo(() => {
    const list = new Set<string>(SENIOR_3_SUBJECTS);
    for (const s of subjectPrefs.customSubjects) list.add(s);
    for (const j of orderedJobs) list.add(j.subject);
    return Array.from(list);
  }, [subjectPrefs.customSubjects, orderedJobs]);

  const hiddenSubjectSet = useMemo(
    () => new Set<string>(subjectPrefs.hiddenSubjects),
    [subjectPrefs.hiddenSubjects]
  );

  const availableSubjects = useMemo(() => {
    const visible = allKnownSubjects.filter((s) => !hiddenSubjectSet.has(s));
    return visible.length > 0 ? visible : allKnownSubjects.slice(0, 1);
  }, [allKnownSubjects, hiddenSubjectSet]);

  const updateSubjectPrefs = (next: BacklogSubjectPreferences) => {
    if (onChangeSubjectPrefs) {
      onChangeSubjectPrefs(next);
    } else {
      setLocalSubjectPrefs(next);
      saveLocalBacklogSubjectPreferences(next);
    }
  };

  const toggleSubjectVisibility = (subj: string) => {
    const isHidden = hiddenSubjectSet.has(subj);
    const nextHidden = isHidden
      ? subjectPrefs.hiddenSubjects.filter((s) => s !== subj)
      : [...subjectPrefs.hiddenSubjects, subj];
    // Ensure at least one subject stays visible
    if (!isHidden && nextHidden.length >= allKnownSubjects.length) return;
    updateSubjectPrefs({ ...subjectPrefs, hiddenSubjects: nextHidden });
    if (!isHidden && subjectFilter === subj) {
      setSubjectFilter('All');
    }
  };

  const handleAddCustomSubject = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newCustomSubject.trim();
    if (!cleaned) return;
    const matchExisting = allKnownSubjects.find(
      (s) => s.toLowerCase() === cleaned.toLowerCase()
    );
    if (matchExisting) {
      // If it was hidden, just unhide it!
      if (hiddenSubjectSet.has(matchExisting)) {
        updateSubjectPrefs({
          ...subjectPrefs,
          hiddenSubjects: subjectPrefs.hiddenSubjects.filter((s) => s !== matchExisting),
        });
      }
      setNewCustomSubject('');
      return;
    }
    updateSubjectPrefs({
      hiddenSubjects: subjectPrefs.hiddenSubjects.filter((s) => s !== cleaned),
      customSubjects: [...subjectPrefs.customSubjects, cleaned],
    });
    setNewCustomSubject('');
  };

  const handleRemoveCustomSubject = (subj: string) => {
    const nextCustom = subjectPrefs.customSubjects.filter((s) => s !== subj);
    const nextHidden = subjectPrefs.hiddenSubjects.filter((s) => s !== subj);
    updateSubjectPrefs({ customSubjects: nextCustom, hiddenSubjects: nextHidden });
    if (subjectFilter === subj) setSubjectFilter('All');
  };

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orderedJobs.filter((j) => {
      if (subjectFilter !== 'All' && j.subject !== subjectFilter) return false;

      if (statusFilter === 'active') {
        if (j.status === 'done' || j.status === 'archived') return false;
      } else if (statusFilter === 'overdue') {
        if (!isBacklogJobOverdue(j, activeDateKey)) return false;
      } else if (statusFilter !== 'all') {
        if (j.status !== statusFilter) return false;
      }

      if (priorityFilter !== 'all' && j.priority !== priorityFilter) return false;

      const isScheduled =
        j.linkedStudyDates.length > 0 ||
        todayTasks.some((t) => t.backlogJobId === j.id);
      if (scheduleFilter === 'scheduled' && !isScheduled) return false;
      if (scheduleFilter === 'unscheduled' && isScheduled) return false;

      if (q) {
        const haystack = [
          j.subject,
          j.lessonNumber,
          j.title,
          j.sourceNote ?? '',
          j.notes ?? '',
          ...j.steps.map((s) => `${s.title} ${getBacklogStepSourceLabel(s.source)}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    orderedJobs,
    subjectFilter,
    statusFilter,
    priorityFilter,
    scheduleFilter,
    searchQuery,
    activeDateKey,
    todayTasks,
  ]);

  const selectedJob = useMemo(() => {
    if (selectedJobId) {
      const found = orderedJobs.find((j) => j.id === selectedJobId);
      if (found) return found;
    }
    return filteredJobs[0] ?? null;
  }, [orderedJobs, selectedJobId, filteredJobs]);

  const checkedJobs = useMemo(() => {
    const byId = new Map(orderedJobs.map((j) => [j.id, j]));
    return checkedJobIds.map((id) => byId.get(id)).filter((j): j is BacklogJob => Boolean(j));
  }, [orderedJobs, checkedJobIds]);

  const selectionSummary = useMemo(
    () =>
      computeBacklogSelectionSummary(
        checkedJobs,
        targetDateKey,
        activeDateKey,
        targetDateKey === activeDateKey ? todayTasks : []
      ),
    [checkedJobs, targetDateKey, activeDateKey, todayTasks]
  );

  const groupedSteps = useMemo(() => {
    if (!selectedJob) return [];
    const groups = new Map<BacklogStepSource, BacklogStep[]>();
    for (const step of selectedJob.steps) {
      const list = groups.get(step.source) ?? [];
      list.push(step);
      groups.set(step.source, list);
    }
    return Array.from(groups.entries());
  }, [selectedJob]);

  const toggleCheckedJob = (jobId: string) => {
    setCheckedJobIds((prev) =>
      prev.includes(jobId) ? prev.filter((id) => id !== jobId) : [...prev, jobId]
    );
  };

  const handleAddSelectedToPlan = () => {
    if (checkedJobs.length === 0) return;
    const unlinkedIds = checkedJobs
      .filter((j) => !selectionSummary.alreadyLinkedIds.includes(j.id))
      .map((j) => j.id);
    if (unlinkedIds.length === 0) {
      // All selected jobs already exist on target date — open first one
      if (checkedJobs[0] && targetDateKey === activeDateKey) {
        onOpenStudyPlanTask(checkedJobs[0].id);
      }
      return;
    }
    onAddJobsToStudyPlan(unlinkedIds, targetDateKey, selectedStepIdsByJob);
    setCheckedJobIds([]);
  };

  const handleAddSingleStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJob || !newStepTitle.trim()) return;
    const step: BacklogStep = {
      id: `bs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      title: newStepTitle.trim(),
      source: newStepSource,
      completed: false,
      isBonus: newStepIsBonus,
      order: selectedJob.steps.length,
    };
    if (newStepMinutes !== undefined && newStepMinutes > 0) {
      step.plannedMinutes = newStepMinutes;
    }
    onUpdateJob({
      ...selectedJob,
      steps: [...selectedJob.steps, step],
      updatedAtMs: Date.now(),
    });
    setNewStepTitle('');
    setNewStepMinutes(undefined);
    setNewStepIsBonus(false);
  };

  const updateStepInSelected = (stepId: string, updater: (step: BacklogStep) => BacklogStep) => {
    if (!selectedJob) return;
    const nextSteps = selectedJob.steps.map((s) => (s.id === stepId ? updater(s) : s));
    let nextStatus = selectedJob.status;
    if (nextStatus !== 'archived') {
      const req = nextSteps.filter((s) => !s.isBonus);
      if (req.length > 0 && req.every((s) => s.completed)) {
        nextStatus = 'done';
      } else if (nextSteps.some((s) => s.completed)) {
        nextStatus = 'in-progress';
      } else if (nextStatus === 'done') {
        nextStatus = 'backlog';
      }
    }
    onUpdateJob({
      ...selectedJob,
      steps: nextSteps,
      status: nextStatus,
      updatedAtMs: getNowMs(),
    });
  };

  const moveStepInSelected = (stepId: string, direction: 'up' | 'down') => {
    if (!selectedJob) return;
    const idx = selectedJob.steps.findIndex((s) => s.id === stepId);
    if (idx < 0) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= selectedJob.steps.length) return;
    const next = [...selectedJob.steps];
    const tmp = next[idx];
    next[idx] = next[swapIdx];
    next[swapIdx] = tmp;
    onUpdateJob({
      ...selectedJob,
      steps: next.map((s, i) => ({ ...s, order: i })),
      updatedAtMs: Date.now(),
    });
  };

  const toggleStepPlanSelection = (jobId: string, stepId: string) => {
    setSelectedStepIdsByJob((prev) => {
      const cur = prev[jobId] ?? [];
      const next = cur.includes(stepId)
        ? cur.filter((id) => id !== stepId)
        : [...cur, stepId];
      return { ...prev, [jobId]: next };
    });
  };

  const renderDetailsPanel = (job: BacklogJob, isMobileSheet = false) => {
    const stepCounts = getBacklogJobStepCounts(job);
    const est = resolveBacklogJobEstimateMinutes(job);
    const isLinkedTarget = linkedJobIdsOnTargetDate.has(job.id);
    const reqDone = areBacklogRequiredStepsDone(job);
    const selectedStepsForThisJob = selectedStepIdsByJob[job.id] ?? [];

    return (
      <div className="flex flex-col h-full">
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-[#1E243B]">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">
              {job.subject}
              {job.lessonNumber ? ` · ${job.lessonNumber}` : ''}
            </p>
            <h3 className="mt-0.5 text-sm sm:text-base font-semibold text-slate-900 dark:text-white leading-snug">
              {job.title}
            </h3>
          </div>
          {isMobileSheet && (
            <button
              type="button"
              onClick={() => setMobileDetailsOpen(false)}
              aria-label="Close job details"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#171E36]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="mt-3 space-y-3 overflow-y-auto pr-0.5">
          {/* Primary Action: Add to Study Plan or Open Existing */}
          <div className="flex flex-wrap items-center gap-2">
            {isLinkedTarget ? (
              <button
                type="button"
                onClick={() => {
                  if (targetDateKey === activeDateKey) {
                    onOpenStudyPlanTask(job.id);
                  }
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {targetDateKey === activeDateKey
                    ? 'Open in Study Plan'
                    : `Already on ${targetDateKey.slice(5)}`}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  onAddJobsToStudyPlan(
                    [job.id],
                    targetDateKey,
                    selectedStepsForThisJob.length > 0
                      ? { [job.id]: selectedStepsForThisJob }
                      : undefined
                  )
                }
                className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-violet-600 text-white hover:bg-violet-500 transition-colors"
              >
                <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {selectedStepsForThisJob.length > 0
                    ? `Add ${selectedStepsForThisJob.length} steps to ${targetDateKey === activeDateKey ? 'Today' : targetDateKey.slice(5)}`
                    : `Add to ${targetDateKey === activeDateKey ? 'Today' : targetDateKey.slice(5)}`}
                </span>
              </button>
            )}
          </div>

          {/* Core Editable Metadata */}
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Label / #
              </span>
              <input
                type="text"
                value={job.lessonNumber}
                onChange={(e) =>
                  onUpdateJob({ ...job, lessonNumber: e.target.value, updatedAtMs: Date.now() })
                }
                placeholder="e.g. L3, L4a"
                className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Subject
              </span>
              <select
                value={job.subject}
                onChange={(e) =>
                  onUpdateJob({ ...job, subject: e.target.value, updatedAtMs: Date.now() })
                }
                className="mt-1 w-full px-2 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
              >
                {availableSubjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Title
            </span>
            <input
              type="text"
              value={job.title}
              onChange={(e) =>
                onUpdateJob({ ...job, title: e.target.value, updatedAtMs: Date.now() })
              }
              className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Status
              </span>
              <select
                value={job.status}
                onChange={(e) => {
                  const next = e.target.value as BacklogStatus;
                  if (next === 'done' && !reqDone) return;
                  onUpdateJob({ ...job, status: next, updatedAtMs: Date.now() });
                }}
                className="mt-1 w-full px-2 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
              >
                {BACKLOG_STATUS_OPTIONS.map((o) => (
                  <option
                    key={o.value}
                    value={o.value}
                    disabled={o.value === 'done' && !reqDone}
                  >
                    {o.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Priority label
              </span>
              <select
                value={job.priority === 'bonus' ? '' : job.priority ?? ''}
                onChange={(e) => {
                  const val = e.target.value as BacklogPriority | '';
                  const next: BacklogJob = { ...job, updatedAtMs: Date.now() };
                  if (val) next.priority = val;
                  else delete next.priority;
                  onUpdateJob(next);
                }}
                className="mt-1 w-full px-2 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
              >
                <option value="">No priority</option>
                {BACKLOG_PRIORITY_OPTIONS.filter((o) => o.value !== 'bonus').map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button
            type="button"
            onClick={() => {
              const currentlyBonus = isBacklogJobBonus(job);
              const next: BacklogJob = { ...job, updatedAtMs: Date.now() };
              if (currentlyBonus) {
                delete next.isBonus;
                if (next.priority === 'bonus') delete next.priority;
              } else {
                next.isBonus = true;
              }
              onUpdateJob(next);
            }}
            aria-pressed={isBacklogJobBonus(job)}
            className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              isBacklogJobBonus(job)
                ? 'bg-purple-500/15 border-purple-500/45 text-purple-600 dark:text-purple-200'
                : 'bg-slate-50 dark:bg-[#13182B] border-slate-200 dark:border-[#242B45] text-slate-600 dark:text-slate-300 hover:border-purple-500/40'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isBacklogJobBonus(job) ? 'Bonus Job (click to make regular)' : 'Mark as Bonus Job'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Job type
              </span>
              <select
                value={
                  job.workKind === 'custom' && job.customWorkKind
                    ? `custom:${job.customWorkKind}`
                    : job.workKind ?? ''
                }
                onChange={(e) => {
                  const val = e.target.value;
                  const next: BacklogJob = { ...job, updatedAtMs: Date.now() };
                  if (val.startsWith('custom:')) {
                    next.workKind = 'custom';
                    next.customWorkKind = val.slice(7);
                  } else if (val) {
                    next.workKind = val as BacklogWorkKind;
                    delete next.customWorkKind;
                  } else {
                    delete next.workKind;
                    delete next.customWorkKind;
                  }
                  onUpdateJob(next);
                }}
                className="mt-1 w-full px-2 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
              >
                <option value="">Optional</option>
                {BACKLOG_WORK_KIND_OPTIONS.filter((o) => o.value !== 'custom').map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
                {activeCustomWorkKinds.map((ck) => (
                  <option key={ck} value={`custom:${ck}`}>
                    {ck}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Focus est. (min)
                {job.estimatedMinutes === undefined && est !== undefined && (
                  <span className="ml-1 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                    ({formatBacklogMinutes(est)} auto)
                  </span>
                )}
              </span>
              <div className="mt-1">
                <DecimalMinutesInput
                  value={job.estimatedMinutes}
                  onCommit={(val) => {
                    const next: BacklogJob = { ...job, updatedAtMs: Date.now() };
                    if (val !== undefined && val > 0) next.estimatedMinutes = val;
                    else delete next.estimatedMinutes;
                    onUpdateJob(next);
                  }}
                  placeholder={est !== undefined ? `${est} (from steps)` : 'Unknown'}
                  ariaLabel="Estimated focused minutes"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white font-mono focus:outline-none focus:border-violet-500"
                />
              </div>
            </label>
          </div>

          <label className="block">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Target finish deadline (not study date)
            </span>
            <input
              type="date"
              value={job.targetDateKey ?? ''}
              onChange={(e) => {
                const next: BacklogJob = { ...job, updatedAtMs: Date.now() };
                if (e.target.value) next.targetDateKey = e.target.value;
                else delete next.targetDateKey;
                onUpdateJob(next);
              }}
              className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white font-mono focus:outline-none focus:border-violet-500"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Source &amp; question range
            </span>
            <input
              type="text"
              value={job.sourceNote ?? ''}
              onChange={(e) => {
                const next: BacklogJob = { ...job, updatedAtMs: Date.now() };
                if (e.target.value) next.sourceNote = e.target.value;
                else delete next.sourceNote;
                onUpdateJob(next);
              }}
              placeholder="e.g. El Moaser L4 Q51–100"
              className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Notes
            </span>
            <textarea
              rows={2}
              value={job.notes ?? ''}
              onChange={(e) => {
                const next: BacklogJob = { ...job, updatedAtMs: Date.now() };
                if (e.target.value) next.notes = e.target.value;
                else delete next.notes;
                onUpdateJob(next);
              }}
              placeholder="What's left, links, tricky parts..."
              className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white focus:outline-none focus:border-violet-500 resize-y"
            />
          </label>

          {/* Checklist grouped by source */}
          <div className="pt-3 border-t border-slate-200 dark:border-[#1E243B]">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                <ListChecks className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
                Checklist ({stepCounts.requiredDone}/{stepCounts.requiredTotal} req
                {stepCounts.bonusTotal > 0 ? ` · ${stepCounts.bonusDone}/${stepCounts.bonusTotal} bonus` : ''})
              </span>
              <div className="flex items-center gap-2">
                {templates.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      const tplId = e.target.value;
                      if (!tplId) return;
                      const tpl = templates.find((t) => t.id === tplId);
                      if (!tpl) return;
                      const baseOrder = job.steps.reduce((m, s) => Math.max(m, s.order), -1) + 1;
                      const appended: BacklogStep[] = tpl.steps
                        .map((stTitle, idx) => {
                          const mins = tpl.stepPlannedMinutes?.[idx];
                          const step: BacklogStep = {
                            id: `bst_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
                            title: stTitle,
                            source: 'custom',
                            completed: false,
                            isBonus: false,
                            order: baseOrder + idx,
                          };
                          if (typeof mins === 'number' && mins > 0) {
                            step.plannedMinutes = mins;
                          }
                          return step;
                        })
                        .filter((item) => item.title.trim().length > 0);
                      if (appended.length > 0) {
                        onUpdateJob({
                          ...job,
                          steps: [...job.steps, ...appended],
                          updatedAtMs: Date.now(),
                        });
                      }
                    }}
                    aria-label="Apply subtask template to this Backlog job"
                    className="max-w-[165px] px-2 py-0.5 text-[11px] font-medium text-violet-600 dark:text-violet-300 bg-violet-500/10 border border-violet-500/25 rounded-md focus:outline-none focus:border-violet-500 cursor-pointer"
                  >
                    <option value="">+ Use template…</option>
                    {templates
                      .slice()
                      .sort((a, b) => {
                        const aMatch = a.subject === job.subject ? 0 : 1;
                        const bMatch = b.subject === job.subject ? 0 : 1;
                        if (aMatch !== bMatch) return aMatch - bMatch;
                        return a.name.localeCompare(b.name);
                      })
                      .map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name} ({tpl.steps.length})
                        </option>
                      ))}
                  </select>
                )}
                {est !== undefined && (
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatBacklogMinutes(est)}
                  </span>
                )}
              </div>
            </div>

            {!reqDone && job.steps.length > 0 && (
              <p className="mb-2 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1.5">
                Required steps stay open until checked off. Bonus steps never block completion.
              </p>
            )}

            {groupedSteps.length > 0 && (
              <div className="space-y-2.5 mb-3">
                {groupedSteps.map(([source, steps]) => (
                  <div key={source} className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {getBacklogStepSourceLabel(source)}
                    </p>
                    {steps.map((step) => {
                      return (
                        <div
                          key={step.id}
                          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs ${
                            step.completed
                              ? 'border-emerald-500/20 bg-emerald-500/[0.04]'
                              : 'border-slate-200 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#13182B]/70'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              updateStepInSelected(step.id, (s) => ({
                                ...s,
                                completed: !s.completed,
                              }))
                            }
                            aria-label={`Mark "${step.title}" ${step.completed ? 'open' : 'done'}`}
                            className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                              step.completed
                                ? 'bg-emerald-500 border-emerald-500 text-white'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {step.completed && <Check className="w-3 h-3" />}
                          </button>
                          <span
                            className={`flex-1 min-w-0 truncate ${
                              step.completed
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {step.title}
                          </span>
                          <label
                            className="inline-flex items-center gap-0.5 shrink-0 font-mono text-[10px] text-slate-500 dark:text-slate-400"
                            title="Target minutes for this step"
                          >
                            <DecimalMinutesInput
                              value={step.plannedMinutes}
                              onCommit={(nextVal) =>
                                updateStepInSelected(step.id, (s) => {
                                  const updatedStep: BacklogStep = { ...s };
                                  if (nextVal !== undefined && nextVal > 0) {
                                    updatedStep.plannedMinutes = nextVal;
                                  } else {
                                    delete updatedStep.plannedMinutes;
                                  }
                                  return updatedStep;
                                })
                              }
                              placeholder="—"
                              ariaLabel={`Target minutes for step "${step.title}"`}
                              className={`w-12 px-1 py-0.5 text-right text-[10px] font-mono rounded border focus:outline-none focus:border-violet-500 tabular-nums ${
                                typeof step.plannedMinutes === 'number' && step.plannedMinutes > 0
                                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-white dark:bg-[#0E1324] border-slate-200 dark:border-[#2A3250] text-slate-500 dark:text-slate-400'
                              }`}
                            />
                            <span>m</span>
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              updateStepInSelected(step.id, (s) => ({
                                ...s,
                                isBonus: !s.isBonus,
                              }))
                            }
                            title="Toggle Required vs Bonus"
                            className={`px-1.5 py-0.5 text-[10px] font-medium rounded border shrink-0 ${
                              step.isBonus
                                ? 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                : 'border-slate-200 dark:border-[#2A3250] text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {step.isBonus ? 'Bonus' : 'Req'}
                          </button>
                          <div className="flex items-center shrink-0">
                            <button
                              type="button"
                              onClick={() => moveStepInSelected(step.id, 'up')}
                              aria-label="Move step up"
                              className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveStepInSelected(step.id, 'down')}
                              aria-label="Move step down"
                              className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateJob({
                                  ...job,
                                  steps: job.steps
                                    .filter((s) => s.id !== step.id)
                                    .map((s, i) => ({ ...s, order: i })),
                                  updatedAtMs: Date.now(),
                                })
                              }
                              aria-label={`Remove step "${step.title}"`}
                              className="p-0.5 text-slate-400 hover:text-rose-500"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddSingleStep} className="space-y-1.5">
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newStepTitle}
                  onChange={(e) => setNewStepTitle(e.target.value)}
                  placeholder="Add step (e.g. Solve Q51–100)"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-violet-600 text-white hover:bg-slate-800 dark:hover:bg-violet-500 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={newStepSource}
                  onChange={(e) => setNewStepSource(e.target.value as BacklogStepSource)}
                  className="px-2 py-1 text-[11px] rounded-md bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-700 dark:text-slate-200"
                >
                  {BACKLOG_STEP_SOURCE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <div className="w-20">
                  <DecimalMinutesInput
                    value={newStepMinutes}
                    onCommit={setNewStepMinutes}
                    placeholder="Est m"
                    ariaLabel="Step estimated minutes"
                    className="w-full px-2 py-1 text-[11px] rounded-md bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-700 dark:text-slate-200 font-mono"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setNewStepIsBonus((b) => !b)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border ${
                    newStepIsBonus
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 dark:border-[#242B45] text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {newStepIsBonus ? 'Bonus step' : 'Required step'}
                </button>
              </div>
            </form>
          </div>

          {/* Archive / Restore / Delete */}
          <div className="pt-3 border-t border-slate-200 dark:border-[#1E243B] flex flex-wrap items-center justify-between gap-2">
            {job.status === 'archived' ? (
              <button
                type="button"
                onClick={() =>
                  onUpdateJob({
                    ...job,
                    status: areBacklogRequiredStepsDone(job) && job.steps.length > 0 ? 'done' : 'backlog',
                    updatedAtMs: Date.now(),
                  })
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restore
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  onUpdateJob({ ...job, status: 'archived', updatedAtMs: Date.now() })
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#242B45] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#171E36]"
              >
                <Archive className="w-3.5 h-3.5" />
                Archive
              </button>
            )}

            <ConfirmDeleteButton
              label="Delete"
              confirmLabel="Confirm"
              ariaLabel={`Delete backlog job ${getBacklogJobDisplayTitle(job)}`}
              confirmAriaLabel={`Confirm delete backlog job ${getBacklogJobDisplayTitle(job)}`}
              onConfirm={() => {
                onDeleteJob(job.id);
                setCheckedJobIds((prev) => prev.filter((id) => id !== job.id));
                setMobileDetailsOpen(false);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/30"
              confirmClassName="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 text-white"
              cancelClassName="inline-flex items-center px-2 py-1.5 text-xs rounded-lg bg-slate-100 dark:bg-[#171E36] text-slate-600 dark:text-slate-300"
            />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 pb-24">
      {/* Compact Summary Strip (page title is rendered by shell header) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          <Layers className="w-4 h-4 text-violet-500 dark:text-violet-400 shrink-0" aria-hidden="true" />
          <span>
            Source of truth for unfinished Senior 3 work. Pick jobs and link them into your Study Plan without duplicating progress.
          </span>
        </p>

        <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
          <button
            type="button"
            onClick={() => setShowManageSubjects((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-sans text-xs font-medium transition-colors ${
              showManageSubjects
                ? 'bg-violet-600 text-white border-violet-500'
                : 'border-slate-200 dark:border-[#1E243B] bg-white dark:bg-[#0D111E] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#151B30]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Subjects</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'done' ? 'active' : 'done'))
            }
            data-testid="backlog-history-toggle"
            title="Show completed Backlog jobs (kept safe, never deleted)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-sans text-xs font-medium transition-colors ${
              statusFilter === 'done'
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'border-slate-200 dark:border-[#1E243B] bg-white dark:bg-[#0D111E] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#151B30]'
            }`}
          >
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            <span>History</span>
            <span className="font-mono text-[11px] tabular-nums opacity-85">
              {subjectCounts.doneTotal}
            </span>
          </button>
          <span className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#1E243B] bg-white dark:bg-[#0D111E] text-slate-700 dark:text-slate-200">
            {subjectCounts.openTotal} open
          </span>
          {subjectCounts.overdueTotal > 0 && (
            <span className="px-2.5 py-1 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold">
              {subjectCounts.overdueTotal} overdue
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setRightPanelMode('create');
              setMobileDetailsOpen(true);
            }}
            data-testid="backlog-open-create"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-sans text-xs font-semibold shadow-sm transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {/* Backlog Pace Calculator + Coming This Week (Fri-Thu) */}
      <BacklogPaceSection
        jobs={jobs}
        scheduleEvents={scheduleEvents}
        activeDateKey={activeDateKey}
        targetDateKey={activePaceTargetDateKey}
        includeBonus={activePaceIncludeBonus}
        onChangeTargetDateKey={handleSetPaceTargetDateKey}
        onChangeIncludeBonus={handleSetPaceIncludeBonus}
        onStartScheduledBatchEarly={onStartScheduledBatchEarly}
        onOpenCalendar={onOpenCalendar}
      />

      {/* Manage Visible & Custom Subjects Drawer */}
      {showManageSubjects && (
        <section
          aria-label="Manage Backlog subjects"
          className="bg-white dark:bg-[#0D111E] border border-violet-500/30 rounded-xl p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-white">
                Customize Subjects
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hide subjects you don&apos;t study or add your own. Hiding a subject never deletes
                saved jobs. Synced to your account across devices.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowManageSubjects(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#151B30]"
              aria-label="Close subjects settings"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleAddCustomSubject} className="flex flex-wrap sm:flex-nowrap gap-2">
            <input
              type="text"
              value={newCustomSubject}
              onChange={(e) => setNewCustomSubject(e.target.value)}
              placeholder="Add custom subject (e.g. Philosophy, Statistics, History)..."
              maxLength={40}
              className="flex-1 min-w-[200px] rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Subject
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {allKnownSubjects.map((subj) => {
              const hidden = hiddenSubjectSet.has(subj);
              const isCustom = subjectPrefs.customSubjects.includes(subj);
              return (
                <div
                  key={subj}
                  className={`inline-flex items-center gap-1 rounded-lg border text-xs transition-colors ${
                    hidden
                      ? 'bg-slate-100/70 dark:bg-[#111524] border-slate-200 dark:border-[#1E243B] text-slate-400 dark:text-slate-500'
                      : 'bg-violet-500/10 border-violet-500/30 text-violet-700 dark:text-violet-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSubjectVisibility(subj)}
                    aria-pressed={!hidden}
                    title={hidden ? `Show ${subj}` : `Hide ${subj}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium"
                  >
                    {hidden ? (
                      <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className={hidden ? 'line-through' : ''}>{subj}</span>
                  </button>
                  {isCustom && (
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomSubject(subj)}
                      aria-label={`Remove custom subject ${subj}`}
                      title={`Remove custom subject ${subj}`}
                      className="pr-2 py-1.5 text-slate-400 hover:text-rose-500 transition-colors"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Main 2-Column Layout (Details & Add Task open in a roomy slide-over drawer) */}
      <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] gap-4 items-start">
        {/* Left Subject Rail (Desktop) */}
        <aside className="hidden lg:flex flex-col gap-1 bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-2.5">
          <button
            type="button"
            onClick={() => {
              setSubjectFilter('All');
              setStatusFilter('active');
            }}
            className={`flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
              subjectFilter === 'All' && statusFilter === 'active'
                ? 'bg-violet-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#151B30]'
            }`}
          >
            <span className="flex flex-col items-start leading-tight">
              <span>All Open</span>
              <span className="text-[10px] font-normal opacity-75">Not done yet</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums opacity-85">
              {subjectCounts.openTotal}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('overdue')}
            title="Open jobs whose due date has already passed"
            className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              statusFilter === 'overdue'
                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#151B30]'
            }`}
          >
            <span className="flex flex-col items-start leading-tight">
              <span>Overdue</span>
              <span className="text-[10px] font-normal opacity-75">Past due date</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums">
              {subjectCounts.overdueTotal}
            </span>
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-[#1A2036]" />
          <p className="px-2.5 pt-0.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Subjects
          </p>

          {availableSubjects.map((subj) => {
            const count = subjectCounts.map.get(subj) ?? 0;
            const { Icon: SubjectIcon, color: subjectColor } = getSubjectIcon(subj);
            const active = subjectFilter === subj;
            return (
              <button
                key={subj}
                type="button"
                onClick={() => {
                  setSubjectFilter(subj);
                  if (statusFilter === 'overdue') setStatusFilter('active');
                }}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#151B30]'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <SubjectIcon
                    className={`w-3.5 h-3.5 shrink-0 ${active ? '' : subjectColor}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{subj}</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums opacity-75">{count}</span>
              </button>
            );
          })}

          <div className="my-1 border-t border-slate-100 dark:border-[#1A2036]" />
          <p className="px-2.5 pt-0.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            History
          </p>

          <button
            type="button"
            onClick={() => setStatusFilter('done')}
            className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              statusFilter === 'done'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#151B30]'
            }`}
          >
            <span>Done</span>
            <span className="font-mono text-[11px] tabular-nums">{subjectCounts.doneTotal}</span>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('archived')}
            className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              statusFilter === 'archived'
                ? 'bg-slate-500/20 text-slate-800 dark:text-slate-200'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#151B30]'
            }`}
          >
            <span>Archived</span>
            <span className="font-mono text-[11px] tabular-nums">
              {subjectCounts.archivedTotal}
            </span>
          </button>
        </aside>

        {/* Center Searchable & Ordered List */}
        <section className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-3.5 sm:p-4 space-y-3 min-w-0">
          {/* Search & Simple Filters */}
          <div className="space-y-2">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search lesson, source, or question range..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-3 gap-2">
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                aria-label="Filter by subject"
                className="lg:hidden px-2 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-700 dark:text-slate-200"
              >
                <option value="All">All subjects</option>
                {availableSubjects.map((s) => (
                  <option key={s} value={s}>
                    {s} ({subjectCounts.map.get(s) ?? 0})
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                aria-label="Filter by status"
                className="px-2 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-700 dark:text-slate-200"
              >
                <option value="active">Open</option>
                <option value="overdue">Overdue</option>
                <option value="backlog">Backlog</option>
                <option value="in-progress">In progress</option>
                <option value="done">Done</option>
                <option value="archived">Archived</option>
                <option value="all">All statuses</option>
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                aria-label="Filter by priority"
                className="px-2 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-700 dark:text-slate-200"
              >
                <option value="all">Any priority</option>
                {BACKLOG_PRIORITY_OPTIONS.filter((o) => o.value !== 'bonus').map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>

              <select
                value={scheduleFilter}
                onChange={(e) => setScheduleFilter(e.target.value as ScheduleFilter)}
                aria-label="Filter by scheduled state"
                className="px-2 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-700 dark:text-slate-200"
              >
                <option value="all">Any date</option>
                <option value="scheduled">Has date</option>
                <option value="unscheduled">No date</option>
              </select>
            </div>
          </div>

          {/* Job Rows */}
          {filteredJobs.length === 0 ? (
            <div className="py-10 px-4 border border-dashed border-slate-200 dark:border-[#242B45] rounded-xl text-center">
              <BookMarked className="w-6 h-6 mx-auto text-slate-400 mb-2" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No matching backlog jobs
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Click <span className="font-semibold text-violet-500">+ Add Task</span> to add lessons like Chemistry L3/L4a, Organic L1–2 revision, Arabic lesson segments, or Maths Ch1 revision bundles.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {filteredJobs.map((job) => {
                const isSelected = selectedJob?.id === job.id;
                const isChecked = checkedJobIds.includes(job.id);
                const est = resolveBacklogJobEstimateMinutes(job);
                const overdue = isBacklogJobOverdue(job, activeDateKey);
                const isLinkedTarget = linkedJobIdsOnTargetDate.has(job.id);
                const stepCounts = getBacklogJobStepCounts(job);

                return (
                  <div key={job.id}>
                  <div
                    className={`group flex items-start sm:items-center gap-2.5 px-3 py-2.5 rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-violet-500/60 bg-violet-500/[0.06]'
                        : 'border-slate-200/80 dark:border-[#1E243B] bg-slate-50/40 dark:bg-[#111629] hover:border-slate-300 dark:hover:border-[#2B3354]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleCheckedJob(job.id)}
                      aria-label={`Select ${getBacklogJobDisplayTitle(job)}`}
                      className="mt-0.5 sm:mt-0 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-violet-600 focus:ring-violet-500 shrink-0"
                    />

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedJobId(job.id);
                        setRightPanelMode('details');
                        setMobileDetailsOpen(true);
                      }}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                          {getBacklogJobDisplayTitle(job)}
                        </span>
                        {subjectFilter === 'All' && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                            {job.subject}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${getStatusTone(job.status)}`}>
                          {getBacklogStatusLabel(job.status)}
                        </span>
                        {job.workKind && (
                          <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300">
                            {getBacklogWorkKindLabel(job.workKind, job.customWorkKind)}
                          </span>
                        )}
                        {isBacklogJobBonus(job) && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-purple-500/35 bg-purple-500/10 text-purple-600 dark:text-purple-300 text-[10px] font-medium">
                            <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                            Bonus
                          </span>
                        )}
                        {job.priority && job.priority !== 'bonus' && (
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${getPriorityTone(job.priority)}`}>
                            {getBacklogPriorityLabel(job.priority)}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] tabular-nums">
                          <Clock className="w-3 h-3 opacity-70" aria-hidden="true" />
                          {formatBacklogMinutes(est)}
                        </span>
                        {job.targetDateKey && (
                          <span
                            className={`font-mono text-[10px] tabular-nums ${
                              overdue
                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Due {job.targetDateKey.slice(5)}
                            {overdue ? ' (overdue)' : ''}
                          </span>
                        )}
                        {stepCounts.total > 0 && (
                          <span className="font-mono text-[10px] tabular-nums">
                            {stepCounts.requiredDone}/{stepCounts.requiredTotal} req
                          </span>
                        )}
                        {job.linkedStudyDates.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            {job.linkedStudyDates.slice(-1)[0].slice(5)}
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onReorderJob(job.id, 'up')}
                        aria-label={`Move ${job.title} up`}
                        className="hidden sm:inline-flex p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onReorderJob(job.id, 'down')}
                        aria-label={`Move ${job.title} down`}
                        className="hidden sm:inline-flex p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (inlineStepJobId === job.id) {
                            setInlineStepJobId(null);
                            setInlineStepDraft('');
                          } else {
                            setInlineStepJobId(job.id);
                            setInlineStepDraft('');
                          }
                        }}
                        aria-label={`Quick add step to ${job.title}`}
                        title="Add a quick subtask inline"
                        className={`hidden sm:inline-flex items-center gap-0.5 px-1.5 py-1 text-[10px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                          inlineStepJobId === job.id
                            ? 'bg-violet-500/20 border-violet-500/40 text-violet-700 dark:text-violet-200'
                            : 'bg-slate-100/70 dark:bg-white/[0.04] border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:border-violet-500/40 hover:text-violet-600 dark:hover:text-violet-300'
                        }`}
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                        <span>Step</span>
                      </button>

                      {isLinkedTarget ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (targetDateKey === activeDateKey) onOpenStudyPlanTask(job.id);
                          }}
                          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 whitespace-nowrap"
                        >
                          Open
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onAddJobsToStudyPlan([job.id], targetDateKey)}
                          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-slate-900 dark:bg-violet-600/20 text-white dark:text-violet-300 border border-transparent dark:border-violet-500/30 hover:bg-violet-600 hover:text-white whitespace-nowrap transition-colors"
                        >
                          Add
                        </button>
                      )}
                    </div>
                  </div>
                  {inlineStepJobId === job.id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const clean = inlineStepDraft.trim();
                        if (!clean) return;
                        const nextStep: BacklogStep = {
                          id: `bstep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                          title: clean,
                          source: 'custom',
                          completed: false,
                          isBonus: false,
                          order: job.steps.length,
                        };
                        onUpdateJob({
                          ...job,
                          steps: [...job.steps, nextStep],
                          updatedAtMs: getNowMs(),
                        });
                        setInlineStepDraft('');
                        setInlineStepJobId(null);
                      }}
                      className="mt-1 mb-1 ml-9 mr-2 flex items-center gap-1.5 rounded-lg border border-violet-500/30 bg-violet-500/[0.06] px-2.5 py-1.5"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={inlineStepDraft}
                        onChange={(e) => setInlineStepDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setInlineStepJobId(null);
                            setInlineStepDraft('');
                          }
                        }}
                        placeholder="Quick subtask title (Enter to save)..."
                        className="flex-1 min-w-0 bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                      />
                      <FeatureGuideTip guideId="inline-step" align="right" />
                      <button
                        type="submit"
                        className="px-2 py-0.5 text-[11px] font-semibold rounded bg-violet-600 text-white hover:bg-violet-500 shrink-0"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInlineStepJobId(null);
                          setInlineStepDraft('');
                        }}
                        className="px-1.5 py-0.5 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                      >
                        Cancel
                      </button>
                    </form>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Responsive Slide-Over Drawer (Bottom sheet on mobile, spacious right panel on desktop) */}
      {mobileDetailsOpen && (rightPanelMode === 'create' || selectedJob) && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center lg:items-stretch lg:justify-end bg-slate-950/55 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={rightPanelMode === 'create' ? 'Add new backlog task' : 'Backlog job details'}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setMobileDetailsOpen(false);
            }
          }}
        >
          <div className="w-full max-h-[88vh] lg:max-h-none lg:h-full lg:w-[460px] lg:max-w-[92vw] bg-white dark:bg-[#0D111E] border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-[#1E243B] rounded-t-2xl lg:rounded-none lg:rounded-l-2xl shadow-2xl p-4 sm:p-5 overflow-y-auto">
            {rightPanelMode === 'create' ? (
              <BacklogCreatePanel
                subjects={availableSubjects}
                initialSubject={subjectFilter !== 'All' ? subjectFilter : availableSubjects[0] || 'Chemistry'}
                customWorkKinds={activeCustomWorkKinds}
                studyTemplates={templates}
                onAddCustomWorkKind={handleAddCustomKind}
                onSubmit={(payload) => {
                  const created = onCreateJob({
                    subject: payload.subject,
                    lessonNumber: payload.lessonNumber ?? '',
                    title: payload.title,
                    workKind: payload.workKind,
                    customWorkKind: payload.customWorkKind,
                    priority: payload.priority,
                    isBonus: payload.isBonus,
                    estimatedMinutes: payload.estimatedMinutes,
                    targetDateKey: payload.targetDateKey,
                    sourceNote: payload.sourceNote,
                    notes: payload.notes,
                    steps: payload.steps,
                  });
                  setSelectedJobId(created.id);
                  setRightPanelMode('details');
                  setMobileDetailsOpen(false);
                }}
                onCancel={() => {
                  setRightPanelMode('details');
                  setMobileDetailsOpen(false);
                }}
              />
            ) : selectedJob ? (
              renderDetailsPanel(selectedJob, true)
            ) : null}
          </div>
        </div>
      )}

      {/* Sticky Fast Planning Bar (appears when jobs are checked) */}
      {checkedJobs.length > 0 && (
        <div
          data-testid="backlog-selection-bar"
          className="fixed bottom-4 left-4 right-4 lg:left-[272px] z-40 rounded-xl border border-violet-500/40 bg-white/95 dark:bg-[#0E1324]/95 backdrop-blur-md shadow-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="font-semibold text-slate-900 dark:text-white">
              Selected: {selectionSummary.count} {selectionSummary.count === 1 ? 'job' : 'jobs'}
            </span>
            <span className="font-mono text-violet-700 dark:text-violet-300 tabular-nums">
              {selectionSummary.knownEstimatedMinutes > 0
                ? `${formatBacklogMinutes(selectionSummary.knownEstimatedMinutes)} known`
                : '0m known'}
            </span>
            {selectionSummary.unknownEstimateCount > 0 && (
              <span className="font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                {selectionSummary.unknownEstimateCount} unknown
              </span>
            )}
            {selectionSummary.deadlines.length > 0 && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Deadlines:{' '}
                {selectionSummary.deadlines
                  .slice(0, 3)
                  .map((d) => `${d.label} (${d.targetDateKey.slice(5)})`)
                  .join(', ')}
                {selectionSummary.deadlines.length > 3
                  ? ` +${selectionSummary.deadlines.length - 3}`
                  : ''}
              </span>
            )}
            {selectionSummary.alreadyLinkedIds.length > 0 && (
              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                {selectionSummary.alreadyLinkedIds.length} already linked on{' '}
                {targetDateKey === activeDateKey ? 'Today' : targetDateKey.slice(5)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={targetDateKey}
              onChange={(e) => {
                if (e.target.value) setTargetDateKey(e.target.value);
              }}
              aria-label="Study plan date"
              className="px-2 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#13182B] border border-slate-200 dark:border-[#242B45] text-slate-900 dark:text-white font-mono"
            />
            <button
              type="button"
              onClick={handleAddSelectedToPlan}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-violet-600 text-white hover:bg-violet-500 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {checkedJobs.length === 4 && selectionSummary.alreadyLinkedIds.length === 0
                  ? 'Add 4 selected'
                  : 'Add selected to Study Plan'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setCheckedJobIds([])}
              className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white"
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
