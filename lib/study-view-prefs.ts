import { normalizeSubject, type StudyTask } from './tracker-shared.ts';

export interface StudyViewPreferences {
  subjectOrder: string[];
  showBonusTasks: boolean;
}

export const DEFAULT_STUDY_VIEW_PREFERENCES: StudyViewPreferences = {
  subjectOrder: [],
  showBonusTasks: true,
};

export const MAX_SAVED_SUBJECT_ORDER = 100;

export function sanitizeSubjectOrder(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string' || !item.trim()) continue;
    const normalized = normalizeSubject(item);
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(normalized);
    if (out.length >= MAX_SAVED_SUBJECT_ORDER) break;
  }
  return out;
}

export function sanitizeStudyViewPreferences(raw: unknown): StudyViewPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      subjectOrder: [],
      showBonusTasks: true,
    };
  }
  const obj = raw as Record<string, unknown>;
  return {
    subjectOrder: sanitizeSubjectOrder(obj.subjectOrder),
    showBonusTasks: typeof obj.showBonusTasks === 'boolean' ? obj.showBonusTasks : true,
  };
}

/**
 * Filter study tasks for display only.
 * Hiding bonus tasks ONLY hides full tasks marked `isBonus: true`.
 * All regular tasks and ALL of their subtasks (including bonus subtasks) remain visible.
 */
export function filterVisibleStudyTasks(
  tasks: StudyTask[],
  showBonusTasks: boolean
): StudyTask[] {
  if (showBonusTasks) return tasks;
  return tasks.filter((task) => !task.isBonus);
}

/**
 * Order subject group tuples according to the user's saved `subjectOrder`.
 * Matching is case-insensitive. Subjects not listed yet preserve their original order at the end.
 */
export function orderSubjectGroups<T>(
  entries: [string, T[]][],
  subjectOrder: string[]
): [string, T[]][] {
  if (entries.length <= 1 || subjectOrder.length === 0) return entries;
  const rankMap = new Map<string, number>();
  subjectOrder.forEach((subj, idx) => {
    const key = normalizeSubject(subj).toLowerCase();
    if (!rankMap.has(key)) {
      rankMap.set(key, idx);
    }
  });
  return [...entries].sort((a, b) => {
    const rankA = rankMap.get(normalizeSubject(a[0]).toLowerCase());
    const rankB = rankMap.get(normalizeSubject(b[0]).toLowerCase());
    if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
    if (rankA !== undefined) return -1;
    if (rankB !== undefined) return 1;
    return 0;
  });
}

/**
 * Move a subject one visible step up or down relative to the currently visible subjects list,
 * while preserving the relative slots of any hidden/other subjects in `savedOrder`.
 */
export function moveSubjectInOrder(
  visibleSubjects: string[],
  savedOrder: string[],
  subject: string,
  direction: 'up' | 'down'
): string[] {
  const normalizedTarget = normalizeSubject(subject);
  const targetKey = normalizedTarget.toLowerCase();
  const visibleNormalized = sanitizeSubjectOrder(visibleSubjects);
  const visibleIdx = visibleNormalized.findIndex((s) => s.toLowerCase() === targetKey);
  if (visibleIdx === -1) return sanitizeSubjectOrder(savedOrder);

  const neighborIdx = direction === 'up' ? visibleIdx - 1 : visibleIdx + 1;
  if (neighborIdx < 0 || neighborIdx >= visibleNormalized.length) {
    return sanitizeSubjectOrder(savedOrder);
  }
  const neighborKey = visibleNormalized[neighborIdx].toLowerCase();

  // Build combined full order starting with savedOrder, appending any visible subjects not yet saved.
  const combined = sanitizeSubjectOrder([...savedOrder, ...visibleNormalized]);
  const posA = combined.findIndex((s) => s.toLowerCase() === targetKey);
  const posB = combined.findIndex((s) => s.toLowerCase() === neighborKey);
  if (posA === -1 || posB === -1) return combined;

  const next = [...combined];
  const temp = next[posA];
  next[posA] = next[posB];
  next[posB] = temp;
  return next;
}
