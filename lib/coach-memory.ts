import {
  MISTAKE_CATEGORIES,
  type MistakeCategoryId,
} from './mistakes-domain.ts';
import { sanitizeText } from './tracker-shared.ts';

export interface CoachMemoryExam {
  id: string;
  subject: string;
  title: string;
  dateKey: string; // YYYY-MM-DD
}

export interface CoachMemoryRule {
  id: string;
  text: string;
  createdAtMs: number;
}

export interface CoachMemoryPromise {
  id: string;
  text: string;
  targetDateKey?: string;
  done: boolean;
  createdAtMs: number;
}

export interface CoachMemory {
  examDates: CoachMemoryExam[];
  toughSubjects: string[];
  rulesThatWorked: CoachMemoryRule[];
  activePromises: CoachMemoryPromise[];
  notes: string;
  targetBedtime?: string; // HH:MM (24-hour local)
  updatedAtMs: number;
}

export type CoachActionKind =
  | 'add_study_task'
  | 'log_mistake'
  | 'add_backlog_job'
  | 'save_memory_rule'
  | 'add_memory_promise'
  | 'resolve_mistake'
  | 'complete_memory_promise'
  | 'update_schedule_override';

export interface CoachActionProposal {
  id: string;
  kind: CoachActionKind;
  title: string;
  summary: string;
  targetId?: string;
  subject?: string;
  plannedMinutes?: number;
  isBonus?: boolean;
  category?: MistakeCategoryId;
  mistake?: string;
  lesson?: string;
  avoidRepeat?: string;
  notes?: string;
  targetDateKey?: string;
  startTime?: string; // HH:MM (24-hour) for update_schedule_override
  endTime?: string;   // HH:MM (24-hour) for update_schedule_override
  cancelled?: boolean; // true to skip a single occurrence on targetDateKey
  applied?: boolean;
  dismissed?: boolean;
}

export interface CoachClarifyingChoice {
  id: string;
  label: string;
  replyText: string;
}

export interface CoachClarifyingCheck {
  question: string;
  options: CoachClarifyingChoice[];
}

export const COACH_MEMORY_STORAGE_KEY = 'ruvo_coach_memory_v1';

export const COACH_MEMORY_LIMITS = {
  MAX_EXAMS: 20,
  MAX_TOUGH_SUBJECTS: 15,
  MAX_RULES: 25,
  MAX_PROMISES: 20,
  MAX_NOTES_LEN: 1200,
  MAX_ACTIONS_PER_REPLY: 8,
} as const;

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const VALID_MISTAKE_CATS = new Set<string>(MISTAKE_CATEGORIES.map((c) => c.id));
const VALID_ACTION_KINDS = new Set<string>([
  'add_study_task',
  'log_mistake',
  'add_backlog_job',
  'save_memory_rule',
  'add_memory_promise',
  'resolve_mistake',
  'complete_memory_promise',
  'update_schedule_override',
]);

function safeId(raw: unknown, prefix: string, idx: number): string {
  const cleaned = String(raw ?? '')
    .replace(/[^a-zA-Z0-9_\-]/g, '')
    .slice(0, 64);
  return cleaned || `${prefix}_${idx + 1}`;
}

function parseUtcDayMs(dateKey: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  return Date.UTC(y, mo - 1, d);
}

function daysBetweenDateKeys(fromKey: string, toKey: string): number {
  const a = parseUtcDayMs(fromKey);
  const b = parseUtcDayMs(toKey);
  if (a === null || b === null) return 0;
  return Math.round((b - a) / 86_400_000);
}

export interface ExamCountdownInfo {
  days: number;
  label: string;
  urgency: 'today' | 'soon' | 'upcoming' | 'past';
}

export function getExamCountdownLabel(
  dateKey: string,
  todayDateKey?: string
): ExamCountdownInfo | null {
  if (!DATE_KEY_RE.test(dateKey) || !todayDateKey || !DATE_KEY_RE.test(todayDateKey)) {
    return null;
  }
  const days = daysBetweenDateKeys(todayDateKey, dateKey);
  if (days === 0) return { days, label: 'Today', urgency: 'today' };
  if (days === 1) return { days, label: 'Tomorrow', urgency: 'soon' };
  if (days > 1) {
    return {
      days,
      label: `In ${days} days`,
      urgency: days <= 3 ? 'soon' : 'upcoming',
    };
  }
  const absDays = Math.abs(days);
  return {
    days,
    label: absDays === 1 ? '1 day ago' : `${absDays} days ago`,
    urgency: 'past',
  };
}

export function createEmptyCoachMemory(): CoachMemory {
  return {
    examDates: [],
    toughSubjects: [],
    rulesThatWorked: [],
    activePromises: [],
    notes: '',
    updatedAtMs: 0,
  };
}

export function sanitizeCoachMemory(raw: unknown): CoachMemory {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyCoachMemory();
  }
  const obj = raw as Record<string, unknown>;

  const examDates: CoachMemoryExam[] = [];
  const seenExams = new Set<string>();
  if (Array.isArray(obj.examDates)) {
    for (let i = 0; i < obj.examDates.length && examDates.length < COACH_MEMORY_LIMITS.MAX_EXAMS; i++) {
      const item = obj.examDates[i];
      if (!item || typeof item !== 'object') continue;
      const e = item as Record<string, unknown>;
      const title = sanitizeText(String(e.title ?? ''), 120);
      const subject = sanitizeText(String(e.subject ?? ''), 60) || 'General';
      const dateKey = typeof e.dateKey === 'string' && DATE_KEY_RE.test(e.dateKey) ? e.dateKey : '';
      if (!title || !dateKey) continue;
      const id = safeId(e.id, 'exam', i);
      if (seenExams.has(id)) continue;
      seenExams.add(id);
      examDates.push({ id, subject, title, dateKey });
    }
  }
  examDates.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const toughSubjects: string[] = [];
  const seenTough = new Set<string>();
  if (Array.isArray(obj.toughSubjects)) {
    for (const rawSubj of obj.toughSubjects) {
      if (toughSubjects.length >= COACH_MEMORY_LIMITS.MAX_TOUGH_SUBJECTS) break;
      const clean = sanitizeText(String(rawSubj ?? ''), 60);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seenTough.has(key)) continue;
      seenTough.add(key);
      toughSubjects.push(clean);
    }
  }

  const rulesThatWorked: CoachMemoryRule[] = [];
  const seenRules = new Set<string>();
  if (Array.isArray(obj.rulesThatWorked)) {
    for (
      let i = 0;
      i < obj.rulesThatWorked.length && rulesThatWorked.length < COACH_MEMORY_LIMITS.MAX_RULES;
      i++
    ) {
      const item = obj.rulesThatWorked[i];
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const text = sanitizeText(String(r.text ?? ''), 260);
      if (!text) continue;
      const id = safeId(r.id, 'rule', i);
      if (seenRules.has(id)) continue;
      seenRules.add(id);
      const createdAtMs =
        typeof r.createdAtMs === 'number' && Number.isFinite(r.createdAtMs)
          ? Math.max(1, Math.floor(r.createdAtMs))
          : 1;
      rulesThatWorked.push({ id, text, createdAtMs });
    }
  }

  const activePromises: CoachMemoryPromise[] = [];
  const seenPromises = new Set<string>();
  if (Array.isArray(obj.activePromises)) {
    for (
      let i = 0;
      i < obj.activePromises.length && activePromises.length < COACH_MEMORY_LIMITS.MAX_PROMISES;
      i++
    ) {
      const item = obj.activePromises[i];
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      const text = sanitizeText(String(p.text ?? ''), 260);
      if (!text) continue;
      const id = safeId(p.id, 'prom', i);
      if (seenPromises.has(id)) continue;
      seenPromises.add(id);
      const targetDateKey =
        typeof p.targetDateKey === 'string' && DATE_KEY_RE.test(p.targetDateKey)
          ? p.targetDateKey
          : undefined;
      const createdAtMs =
        typeof p.createdAtMs === 'number' && Number.isFinite(p.createdAtMs)
          ? Math.max(1, Math.floor(p.createdAtMs))
          : 1;
      activePromises.push({
        id,
        text,
        ...(targetDateKey ? { targetDateKey } : {}),
        done: Boolean(p.done),
        createdAtMs,
      });
    }
  }

  const notes =
    typeof obj.notes === 'string'
      ? obj.notes.replace(/\r\n?/g, '\n').trim().slice(0, COACH_MEMORY_LIMITS.MAX_NOTES_LEN)
      : '';

  const targetBedtime =
    typeof obj.targetBedtime === 'string' && TIME_24_RE.test(obj.targetBedtime.trim())
      ? obj.targetBedtime.trim()
      : undefined;

  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? Math.max(0, Math.floor(obj.updatedAtMs))
      : 0;

  return {
    examDates,
    toughSubjects,
    rulesThatWorked,
    activePromises,
    notes,
    ...(targetBedtime ? { targetBedtime } : {}),
    updatedAtMs,
  };
}

export function loadLocalCoachMemory(): CoachMemory {
  if (typeof window === 'undefined') return createEmptyCoachMemory();
  try {
    const raw = window.localStorage.getItem(COACH_MEMORY_STORAGE_KEY);
    if (!raw) return createEmptyCoachMemory();
    return sanitizeCoachMemory(JSON.parse(raw));
  } catch {
    return createEmptyCoachMemory();
  }
}

export function saveLocalCoachMemory(memory: CoachMemory): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      COACH_MEMORY_STORAGE_KEY,
      JSON.stringify(sanitizeCoachMemory(memory))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function countCoachMemoryItems(memory: CoachMemory): number {
  return (
    memory.examDates.length +
    memory.toughSubjects.length +
    memory.rulesThatWorked.length +
    memory.activePromises.filter((p) => !p.done).length +
    (memory.notes.trim() ? 1 : 0)
  );
}

/**
 * Merges local and cloud Coach Memory safely without losing local edits on sign-in
 * or overwriting newer changes with a stale remote copy.
 */
export function mergeCoachMemories(local: CoachMemory, remote: CoachMemory): CoachMemory {
  const cleanLocal = sanitizeCoachMemory(local);
  const cleanRemote = sanitizeCoachMemory(remote);
  const localCount = countCoachMemoryItems(cleanLocal);
  const remoteCount = countCoachMemoryItems(cleanRemote);

  if (localCount === 0 && remoteCount === 0) {
    return cleanLocal.updatedAtMs >= cleanRemote.updatedAtMs ? cleanLocal : cleanRemote;
  }
  if (localCount === 0) return cleanRemote;
  if (remoteCount === 0) return cleanLocal;

  if (cleanLocal.updatedAtMs > cleanRemote.updatedAtMs) return cleanLocal;
  if (cleanRemote.updatedAtMs > cleanLocal.updatedAtMs) return cleanRemote;

  return cleanLocal;
}

export function formatCoachMemoryForPrompt(
  memory: CoachMemory,
  todayDateKey?: string
): string {
  const clean = sanitizeCoachMemory(memory);
  const lines: string[] = [];

  if (clean.examDates.length > 0) {
    const examLines = clean.examDates.map((e) => {
      const countdown = getExamCountdownLabel(e.dateKey, todayDateKey);
      if (countdown) {
        const rel =
          countdown.urgency === 'today'
            ? 'TODAY'
            : countdown.label.charAt(0).toLowerCase() + countdown.label.slice(1);
        return `- ${e.subject}: ${e.title} (${e.dateKey}, ${rel})`;
      }
      return `- ${e.subject}: ${e.title} (${e.dateKey})`;
    });
    lines.push('Upcoming exams:', ...examLines);
  }

  if (clean.toughSubjects.length > 0) {
    lines.push(`Tough subjects to watch closely: ${clean.toughSubjects.join(', ')}`);
  }

  if (clean.rulesThatWorked.length > 0) {
    lines.push(
      'Rules that worked before:',
      ...clean.rulesThatWorked.slice(-12).map((r) => `- ${r.text}`)
    );
  }

  const openPromises = clean.activePromises.filter((p) => !p.done);
  if (openPromises.length > 0) {
    lines.push(
      'Active promises to check in on:',
      ...openPromises
        .slice(-10)
        .map((p) => `- ${p.text}${p.targetDateKey ? ` (target: ${p.targetDateKey})` : ''} [id: ${p.id}]`)
    );
  }

  if (clean.targetBedtime) {
    lines.push(`Target bedtime: ${clean.targetBedtime} (avoid overloading late past this time)`);
  }

  if (clean.notes.trim()) {
    lines.push(`Student preferences / notes: ${clean.notes.trim()}`);
  }

  if (lines.length === 0) return '';
  return ['LONG-TERM COACH MEMORY (remembered preferences & commitments):', ...lines]
    .join('\n')
    .slice(0, 2200);
}

export function sanitizeCoachActionProposals(raw: unknown): CoachActionProposal[] {
  if (!Array.isArray(raw)) return [];
  const out: CoachActionProposal[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < COACH_MEMORY_LIMITS.MAX_ACTIONS_PER_REPLY; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const kindRaw = typeof obj.kind === 'string' ? obj.kind.trim() : '';
    if (!VALID_ACTION_KINDS.has(kindRaw)) continue;
    const kind = kindRaw as CoachActionKind;
    const title = sanitizeText(String(obj.title ?? ''), 160);
    if (!title) continue;

    const id = safeId(obj.id, `act_${Date.now().toString(36)}`, i);
    if (seen.has(id)) continue;
    seen.add(id);

    const subject = sanitizeText(String(obj.subject ?? ''), 60) || undefined;
    const summary =
      sanitizeText(String(obj.summary ?? ''), 240) ||
      (subject ? `${subject} · ${title}` : title);

    const proposal: CoachActionProposal = { id, kind, title, summary };
    if (subject) proposal.subject = subject;

    if (typeof obj.plannedMinutes === 'number' && Number.isFinite(obj.plannedMinutes)) {
      const m = Math.round(obj.plannedMinutes);
      if (m >= 1 && m <= 600) proposal.plannedMinutes = m;
    }
    if (typeof obj.isBonus === 'boolean') {
      proposal.isBonus = obj.isBonus;
    }
    if (typeof obj.category === 'string' && VALID_MISTAKE_CATS.has(obj.category)) {
      proposal.category = obj.category as MistakeCategoryId;
    } else if (kind === 'log_mistake') {
      proposal.category = 'focus';
    }
    if (typeof obj.mistake === 'string' && obj.mistake.trim()) {
      proposal.mistake = sanitizeText(obj.mistake, 400);
    }
    if (typeof obj.lesson === 'string' && obj.lesson.trim()) {
      proposal.lesson = sanitizeText(obj.lesson, 400);
    }
    if (typeof obj.avoidRepeat === 'string' && obj.avoidRepeat.trim()) {
      proposal.avoidRepeat = sanitizeText(obj.avoidRepeat, 400);
    }
    if (typeof obj.notes === 'string' && obj.notes.trim()) {
      proposal.notes = sanitizeText(obj.notes, 400);
    }
    const targetId =
      typeof obj.targetId === 'string' && obj.targetId.trim()
        ? obj.targetId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128)
        : undefined;
    if (targetId) proposal.targetId = targetId;

    if (typeof obj.targetDateKey === 'string' && DATE_KEY_RE.test(obj.targetDateKey)) {
      proposal.targetDateKey = obj.targetDateKey;
    }
    if (kind === 'update_schedule_override') {
      // A single-day schedule override strictly requires a valid YYYY-MM-DD date key.
      if (!proposal.targetDateKey) continue;
      if (typeof obj.startTime === 'string' && TIME_24_RE.test(obj.startTime.trim())) {
        proposal.startTime = obj.startTime.trim();
      }
      if (typeof obj.endTime === 'string' && TIME_24_RE.test(obj.endTime.trim())) {
        proposal.endTime = obj.endTime.trim();
      }
      if (typeof obj.cancelled === 'boolean') {
        proposal.cancelled = obj.cancelled;
      }
      if (!proposal.cancelled && !proposal.startTime && !proposal.endTime && !proposal.notes) {
        continue;
      }
    }
    if (obj.applied) proposal.applied = true;
    if (obj.dismissed) proposal.dismissed = true;

    out.push(proposal);
  }
  return out;
}

const ACTION_BLOCK_RE = /```ruvo-actions\s*([\s\S]*?)```/gi;

/**
 * Extracts and sanitizes any optional ```ruvo-actions [...] ``` block from the coach reply,
 * returning clean visible prose plus safe one-tap action cards.
 */
export function extractCoachActionProposals(rawText: string): {
  cleanText: string;
  actions: CoachActionProposal[];
} {
  const input = String(rawText ?? '');
  const collected: unknown[] = [];

  const stripped = input.replace(ACTION_BLOCK_RE, (_match, jsonBody: string) => {
    try {
      const parsed = JSON.parse(String(jsonBody ?? '').trim()) as unknown;
      if (Array.isArray(parsed)) {
        collected.push(...parsed);
      } else if (parsed && typeof parsed === 'object') {
        collected.push(parsed);
      }
    } catch {
      // Malformed JSON block is stripped silently without breaking the prose reply.
    }
    return '';
  });

  const cleanText = stripped.replace(/\n{3,}/g, '\n\n').trim();
  const actions = sanitizeCoachActionProposals(collected);
  return {
    cleanText: cleanText || input.trim(),
    actions,
  };
}

const CHOICES_BLOCK_RE = /```ruvo-choices\s*([\s\S]*?)```/gi;

export function sanitizeClarifyingCheck(raw: unknown): CoachClarifyingCheck | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const question = sanitizeText(String(obj.question ?? ''), 200);
  if (!question || !Array.isArray(obj.options)) return undefined;

  const options: CoachClarifyingChoice[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < obj.options.length && options.length < 4; i++) {
    const item = obj.options[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const opt = item as Record<string, unknown>;
    const label = sanitizeText(String(opt.label ?? ''), 64);
    const replyText = sanitizeText(String(opt.replyText ?? opt.label ?? ''), 240);
    if (!label || !replyText) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({
      id: safeId(opt.id, `opt_${i + 1}`, i),
      label,
      replyText,
    });
  }
  if (options.length < 2) return undefined;
  return { question, options };
}

/**
 * Extracts an optional ```ruvo-choices {...} ``` block from Problem Solver output
 * so missing critical facts turn into crisp tappable reply buttons instead of guesses.
 */
export function extractClarifyingChoices(rawText: string): {
  cleanText: string;
  clarifyingCheck?: CoachClarifyingCheck;
} {
  const input = String(rawText ?? '');
  let found: CoachClarifyingCheck | undefined;

  const stripped = input.replace(CHOICES_BLOCK_RE, (_match, jsonBody: string) => {
    if (!found) {
      try {
        const parsed = JSON.parse(String(jsonBody ?? '').trim()) as unknown;
        found = sanitizeClarifyingCheck(parsed);
      } catch {
        // Ignore malformed choice blocks silently without breaking the prose reply.
      }
    }
    return '';
  });

  const cleanText = stripped.replace(/\n{3,}/g, '\n\n').trim();
  return {
    cleanText: cleanText || input.trim(),
    ...(found ? { clarifyingCheck: found } : {}),
  };
}
