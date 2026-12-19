import { LIMITS, normalizeSubject, sanitizeText } from './tracker-shared.ts';

export type QuestionNoteStatus = 'pending' | 'sent' | 'answered';

export interface QuestionNoteItem {
  id: string;
  text: string;
  status: QuestionNoteStatus;
}

export interface QuestionMissionWave {
  id: string;
  subject: string;
  targetCount: number;
  sentCount: number;
  answeredCount: number;
  label?: string;
  notes?: QuestionNoteItem[];
}

export interface QuestionMission {
  id: string;
  title: string;
  dateKey: string;
  carriedOverFromDateKey?: string;
  waves: QuestionMissionWave[];
  templateId?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface QuestionMissionWaveDraft {
  subject: string;
  targetCount: number;
  label?: string;
}

export interface QuestionMissionTemplateItem {
  title: string;
  waves: QuestionMissionWaveDraft[];
}

export interface QuestionMissionTemplate {
  id: string;
  name: string;
  missions: QuestionMissionTemplateItem[];
  createdAtMs: number;
  updatedAtMs: number;
}

export type QuestionMissionWaveStatus = 'to-send' | 'waiting' | 'completed';

export interface QuestionMissionAdvanceResult {
  mission: QuestionMission;
  changed: boolean;
  completedMission: boolean;
}

export interface QuestionMissionsRolloverResult {
  nextMissions: QuestionMission[];
  carriedOver: QuestionMission[];
  removed: QuestionMission[];
}

export interface QuestionMissionsSummary {
  totalMissions: number;
  activeMissions: number;
  toSendMissions: number;
  waitingMissions: number;
  completedMissions: number;
  olderUnfinishedCount: number;
  remainingQuestionsCount: number;
  waitingQuestionsCount: number;
  answeredQuestionsCount: number;
  totalQuestionsCount: number;
  actionableMissions: QuestionMission[];
}

export const QUESTION_MISSION_LIMITS = {
  MAX_MISSIONS: 200,
  MAX_TEMPLATES: 100,
  MAX_WAVES_PER_MISSION: 30,
  MAX_TARGET_COUNT: 200,
  MAX_NOTES_PER_WAVE: 100,
  MAX_TITLE_LEN: 160,
  MAX_WAVE_LABEL_LEN: 100,
  MAX_NOTE_LEN: 400,
  MAX_TEMPLATE_NAME_LEN: 120,
  MAX_MISSIONS_PER_TEMPLATE: 30,
  MAX_ID_LEN: 128,
} as const;

export interface StarterQuestionTemplateSuggestion {
  key: string;
  name: string;
  summary: string;
  missions: QuestionMissionTemplateItem[];
}

/**
 * Optional one-click starter ideas displayed only when the user has no saved templates yet.
 * Never auto-seeded into localStorage or Firestore on mount.
 */
export const DEFAULT_STARTER_QUESTION_TEMPLATES: readonly StarterQuestionTemplateSuggestion[] = [
  {
    key: 'starter-standard-math-physics',
    name: 'Standard Day',
    summary: '2 Math + 2 Physics',
    missions: [
      {
        title: 'Mathematics',
        waves: [{ subject: 'Mathematics', targetCount: 2 }],
      },
      {
        title: 'Physics',
        waves: [{ subject: 'Physics', targetCount: 2 }],
      },
    ],
  },
  {
    key: 'starter-math-push-chain',
    name: 'Math Push',
    summary: '3 Math → 3 Math → 2 Physics',
    missions: [
      {
        title: 'Math & Physics',
        waves: [
          { subject: 'Mathematics', targetCount: 3, label: 'Round 1' },
          { subject: 'Mathematics', targetCount: 3, label: 'Round 2' },
          { subject: 'Physics', targetCount: 2 },
        ],
      },
    ],
  },
  {
    key: 'starter-balanced-three',
    name: 'Balanced 3-Subject',
    summary: '2 Math + 2 Physics + 2 Chem',
    missions: [
      {
        title: 'Mathematics',
        waves: [{ subject: 'Mathematics', targetCount: 2 }],
      },
      {
        title: 'Physics',
        waves: [{ subject: 'Physics', targetCount: 2 }],
      },
      {
        title: 'Chemistry',
        waves: [{ subject: 'Chemistry', targetCount: 2 }],
      },
    ],
  },
] as const;

const SHORT_SUBJECT_MAP: Record<string, string> = {
  mathematics: 'Math',
  chemistry: 'Chem',
  biology: 'Bio',
  geology: 'Geo',
  english: 'Eng',
  french: 'Fr',
  german: 'De',
};

export function formatShortSubject(subject: string): string {
  const clean = normalizeSubject(subject);
  return SHORT_SUBJECT_MAP[clean.toLowerCase()] ?? clean;
}

export function sanitizeQuestionId(raw: unknown, fallback: string): string {
  const cleaned =
    typeof raw === 'string'
      ? raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, QUESTION_MISSION_LIMITS.MAX_ID_LEN)
      : '';
  if (cleaned.length >= 1) return cleaned;
  const safeFallback = fallback
    .replace(/[^a-zA-Z0-9_\-]/g, '')
    .slice(0, QUESTION_MISSION_LIMITS.MAX_ID_LEN);
  return safeFallback.length >= 1 ? safeFallback : 'qm_item';
}

function sanitizeEpochMs(raw: unknown, fallback: number): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < 1) return Math.max(1, Math.round(fallback));
  return Math.min(LIMITS.MAX_TIMER_EPOCH_MS, Math.round(num));
}

function sanitizeDateKey(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && LIMITS.DATE_KEY_REGEX.test(raw.trim())) {
    return raw.trim();
  }
  if (LIMITS.DATE_KEY_REGEX.test(fallback)) return fallback;
  return '1970-01-01';
}

function sanitizeTargetCount(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return 1;
  return Math.max(1, Math.min(QUESTION_MISSION_LIMITS.MAX_TARGET_COUNT, Math.round(num)));
}

function sanitizeNonNegInt(raw: unknown, max: number): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(max, Math.round(num));
}

export function parseQuestionCountDraft(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 1 || num > QUESTION_MISSION_LIMITS.MAX_TARGET_COUNT) {
    return null;
  }
  return Math.round(num);
}

function sanitizeNoteStatus(raw: unknown): QuestionNoteStatus {
  if (raw === 'sent' || raw === 'answered') return raw;
  return 'pending';
}

export function sanitizeQuestionNote(
  raw: Partial<QuestionNoteItem> | null | undefined,
  fallbackId: string
): QuestionNoteItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const text = sanitizeText(String(raw.text ?? ''), QUESTION_MISSION_LIMITS.MAX_NOTE_LEN);
  if (!text) return null;
  return {
    id: sanitizeQuestionId(raw.id, fallbackId),
    text,
    status: sanitizeNoteStatus(raw.status),
  };
}

export function sanitizeQuestionWave(
  raw: Partial<QuestionMissionWave> | null | undefined,
  fallbackId: string
): QuestionMissionWave | null {
  if (!raw || typeof raw !== 'object') return null;
  const subject = normalizeSubject(typeof raw.subject === 'string' ? raw.subject : '');
  const targetCount = sanitizeTargetCount(raw.targetCount);
  const answeredCount = sanitizeNonNegInt(raw.answeredCount, targetCount);
  const sentCount = Math.max(answeredCount, sanitizeNonNegInt(raw.sentCount, targetCount));
  const label =
    typeof raw.label === 'string'
      ? sanitizeText(raw.label, QUESTION_MISSION_LIMITS.MAX_WAVE_LABEL_LEN)
      : '';

  const notes: QuestionNoteItem[] = [];
  const seenNoteIds = new Set<string>();
  if (Array.isArray(raw.notes)) {
    for (let i = 0; i < raw.notes.length && notes.length < QUESTION_MISSION_LIMITS.MAX_NOTES_PER_WAVE; i++) {
      const cleaned = sanitizeQuestionNote(raw.notes[i], `${fallbackId}_n${i + 1}`);
      if (cleaned && !seenNoteIds.has(cleaned.id)) {
        seenNoteIds.add(cleaned.id);
        notes.push(cleaned);
      }
    }
  }

  const out: QuestionMissionWave = {
    id: sanitizeQuestionId(raw.id, fallbackId),
    subject,
    targetCount,
    sentCount,
    answeredCount,
  };
  if (label) out.label = label;
  if (notes.length > 0) out.notes = notes;
  return out;
}

export function buildDefaultMissionTitle(
  waves: ReadonlyArray<{ subject: string; targetCount: number; label?: string }>
): string {
  if (waves.length === 0) return 'Question Mission';
  if (waves.length === 1) {
    const first = waves[0];
    const subj = normalizeSubject(first.subject);
    const label = first.label ? sanitizeText(first.label, QUESTION_MISSION_LIMITS.MAX_WAVE_LABEL_LEN) : '';
    return sanitizeText(
      label ? `${subj} — ${label}` : subj,
      QUESTION_MISSION_LIMITS.MAX_TITLE_LEN
    );
  }
  const uniqueSubjects: string[] = [];
  for (const w of waves) {
    const subj = normalizeSubject(w.subject);
    if (!uniqueSubjects.includes(subj)) uniqueSubjects.push(subj);
  }
  if (uniqueSubjects.length === 1) {
    return sanitizeText(
      `${uniqueSubjects[0]} (${waves.length} steps)`,
      QUESTION_MISSION_LIMITS.MAX_TITLE_LEN
    );
  }
  if (uniqueSubjects.length === 2) {
    return sanitizeText(
      `${formatShortSubject(uniqueSubjects[0])} & ${formatShortSubject(uniqueSubjects[1])}`,
      QUESTION_MISSION_LIMITS.MAX_TITLE_LEN
    );
  }
  const preview = uniqueSubjects
    .slice(0, 2)
    .map((s) => formatShortSubject(s))
    .join(', ');
  return sanitizeText(
    `${preview} +${uniqueSubjects.length - 2}`,
    QUESTION_MISSION_LIMITS.MAX_TITLE_LEN
  );
}

export function formatMissionChainSummary(
  waves: ReadonlyArray<{ subject: string; targetCount: number }>
): string {
  return waves.map((w) => `${w.targetCount} ${formatShortSubject(w.subject)}`).join(' → ');
}

export function formatTemplateSummary(template: {
  missions: ReadonlyArray<QuestionMissionTemplateItem>;
}): string {
  if (template.missions.length === 0) return '';
  if (template.missions.length === 1) {
    return formatMissionChainSummary(template.missions[0].waves);
  }
  return template.missions
    .map((m) =>
      m.waves.length > 1
        ? `(${formatMissionChainSummary(m.waves)})`
        : formatMissionChainSummary(m.waves)
    )
    .join(' + ');
}

export function sanitizeQuestionMission(
  raw: Partial<QuestionMission> | null | undefined,
  fallbackId: string,
  fallbackDateKey = '1970-01-01',
  fallbackNowMs = 1
): QuestionMission | null {
  if (!raw || typeof raw !== 'object') return null;
  if (!Array.isArray(raw.waves) || raw.waves.length === 0) return null;

  const id = sanitizeQuestionId(raw.id, fallbackId);
  const waves: QuestionMissionWave[] = [];
  const seenWaveIds = new Set<string>();
  for (let i = 0; i < raw.waves.length && waves.length < QUESTION_MISSION_LIMITS.MAX_WAVES_PER_MISSION; i++) {
    const cleaned = sanitizeQuestionWave(raw.waves[i], `${id}_w${i + 1}`);
    if (cleaned && !seenWaveIds.has(cleaned.id)) {
      seenWaveIds.add(cleaned.id);
      waves.push(cleaned);
    }
  }
  if (waves.length === 0) return null;

  const rawTitle = sanitizeText(String(raw.title ?? ''), QUESTION_MISSION_LIMITS.MAX_TITLE_LEN);
  const title = rawTitle || buildDefaultMissionTitle(waves);
  const dateKey = sanitizeDateKey(raw.dateKey, fallbackDateKey);
  const carriedOverFromDateKey =
    typeof raw.carriedOverFromDateKey === 'string' &&
    LIMITS.DATE_KEY_REGEX.test(raw.carriedOverFromDateKey.trim()) &&
    raw.carriedOverFromDateKey.trim() !== dateKey
      ? raw.carriedOverFromDateKey.trim()
      : undefined;
  const templateId =
    typeof raw.templateId === 'string' && raw.templateId.trim()
      ? sanitizeQuestionId(raw.templateId, '')
      : undefined;

  const createdAtMs = sanitizeEpochMs(raw.createdAtMs, fallbackNowMs);
  const updatedAtMs = Math.max(createdAtMs, sanitizeEpochMs(raw.updatedAtMs, createdAtMs));

  const out: QuestionMission = {
    id,
    title,
    dateKey,
    waves,
    createdAtMs,
    updatedAtMs,
  };
  if (carriedOverFromDateKey) out.carriedOverFromDateKey = carriedOverFromDateKey;
  if (templateId && templateId !== 'qm_item') out.templateId = templateId;
  return out;
}

export function sanitizeQuestionMissions(
  list: ReadonlyArray<Partial<QuestionMission>> | null | undefined,
  fallbackDateKey = '1970-01-01',
  fallbackNowMs = 1
): QuestionMission[] {
  if (!Array.isArray(list)) return [];
  const out: QuestionMission[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < list.length && out.length < QUESTION_MISSION_LIMITS.MAX_MISSIONS; i++) {
    const cleaned = sanitizeQuestionMission(list[i], `qm_${i + 1}`, fallbackDateKey, fallbackNowMs);
    if (cleaned && !seen.has(cleaned.id)) {
      seen.add(cleaned.id);
      out.push(cleaned);
    }
  }
  return out;
}

function sanitizeTemplateWaveDraft(
  raw: Partial<QuestionMissionWaveDraft> | null | undefined
): QuestionMissionWaveDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const subject = normalizeSubject(typeof raw.subject === 'string' ? raw.subject : '');
  const targetCount = sanitizeTargetCount(raw.targetCount);
  const label =
    typeof raw.label === 'string'
      ? sanitizeText(raw.label, QUESTION_MISSION_LIMITS.MAX_WAVE_LABEL_LEN)
      : '';
  const out: QuestionMissionWaveDraft = { subject, targetCount };
  if (label) out.label = label;
  return out;
}

function sanitizeTemplateMissionItem(
  raw: Partial<QuestionMissionTemplateItem> | null | undefined
): QuestionMissionTemplateItem | null {
  if (!raw || typeof raw !== 'object') return null;
  if (!Array.isArray(raw.waves) || raw.waves.length === 0) return null;
  const waves: QuestionMissionWaveDraft[] = [];
  for (let i = 0; i < raw.waves.length && waves.length < QUESTION_MISSION_LIMITS.MAX_WAVES_PER_MISSION; i++) {
    const cleaned = sanitizeTemplateWaveDraft(raw.waves[i]);
    if (cleaned) waves.push(cleaned);
  }
  if (waves.length === 0) return null;
  const rawTitle = sanitizeText(String(raw.title ?? ''), QUESTION_MISSION_LIMITS.MAX_TITLE_LEN);
  return {
    title: rawTitle || buildDefaultMissionTitle(waves),
    waves,
  };
}

export function sanitizeQuestionTemplate(
  raw: Partial<QuestionMissionTemplate> | null | undefined,
  fallbackId: string,
  fallbackNowMs = 1
): QuestionMissionTemplate | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = sanitizeText(String(raw.name ?? ''), QUESTION_MISSION_LIMITS.MAX_TEMPLATE_NAME_LEN);
  if (!name) return null;
  if (!Array.isArray(raw.missions) || raw.missions.length === 0) return null;

  const missions: QuestionMissionTemplateItem[] = [];
  for (
    let i = 0;
    i < raw.missions.length && missions.length < QUESTION_MISSION_LIMITS.MAX_MISSIONS_PER_TEMPLATE;
    i++
  ) {
    const cleaned = sanitizeTemplateMissionItem(raw.missions[i]);
    if (cleaned) missions.push(cleaned);
  }
  if (missions.length === 0) return null;

  const createdAtMs = sanitizeEpochMs(raw.createdAtMs, fallbackNowMs);
  const updatedAtMs = Math.max(createdAtMs, sanitizeEpochMs(raw.updatedAtMs, createdAtMs));

  return {
    id: sanitizeQuestionId(raw.id, fallbackId),
    name,
    missions,
    createdAtMs,
    updatedAtMs,
  };
}

export function sanitizeQuestionTemplates(
  list: ReadonlyArray<Partial<QuestionMissionTemplate>> | null | undefined,
  fallbackNowMs = 1
): QuestionMissionTemplate[] {
  if (!Array.isArray(list)) return [];
  const out: QuestionMissionTemplate[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < list.length && out.length < QUESTION_MISSION_LIMITS.MAX_TEMPLATES; i++) {
    const cleaned = sanitizeQuestionTemplate(list[i], `qmt_${i + 1}`, fallbackNowMs);
    if (cleaned && !seen.has(cleaned.id)) {
      seen.add(cleaned.id);
      out.push(cleaned);
    }
  }
  return out.sort((a, b) => b.updatedAtMs - a.updatedAtMs || a.id.localeCompare(b.id));
}

export function getActiveWaveIndex(mission: QuestionMission): number {
  return mission.waves.findIndex((w) => w.answeredCount < w.targetCount);
}

export function isMissionCompleted(mission: QuestionMission): boolean {
  return mission.waves.length > 0 && mission.waves.every((w) => w.answeredCount >= w.targetCount);
}

export function getWaveStatus(
  mission: QuestionMission,
  waveIndex: number
): QuestionMissionWaveStatus {
  const wave = mission.waves[waveIndex];
  if (!wave || wave.answeredCount >= wave.targetCount) return 'completed';
  if (wave.sentCount > wave.answeredCount) return 'waiting';
  return 'to-send';
}

export function hasWaitingForAnswer(mission: QuestionMission): boolean {
  return mission.waves.some((w) => w.sentCount > w.answeredCount);
}

export function getMissionOriginDateKey(mission: {
  dateKey: string;
  carriedOverFromDateKey?: string;
}): string {
  if (
    mission.carriedOverFromDateKey &&
    LIMITS.DATE_KEY_REGEX.test(mission.carriedOverFromDateKey) &&
    mission.carriedOverFromDateKey < mission.dateKey
  ) {
    return mission.carriedOverFromDateKey;
  }
  return mission.dateKey;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function parseDateKeyUtcMs(dateKey: string): { ms: number; year: number; month: number; day: number } | null {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return { ms: Date.UTC(year, month - 1, day), year, month, day };
}

export function formatMissionAgeLabel(
  dateKey: string,
  todayDateKey: string,
  carriedOverFromDateKey?: string
): string {
  const originKey = getMissionOriginDateKey({ dateKey, carriedOverFromDateKey });
  if (originKey === todayDateKey) return 'Today';
  const origin = parseDateKeyUtcMs(originKey);
  const today = parseDateKeyUtcMs(todayDateKey);
  if (!origin || !today) return originKey;
  const diffDays = Math.round((today.ms - origin.ms) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays > 1 && diffDays <= 6) return `${diffDays}d ago`;
  const monthName = SHORT_MONTHS[origin.month - 1] ?? String(origin.month);
  if (origin.year !== today.year) {
    return `${monthName} ${origin.day}, ${origin.year}`;
  }
  return `${monthName} ${origin.day}`;
}

export function getMissionTotals(mission: QuestionMission) {
  let target = 0;
  let sent = 0;
  let answered = 0;
  let waiting = 0;
  let completedWaves = 0;
  for (const w of mission.waves) {
    target += w.targetCount;
    sent += w.sentCount;
    answered += w.answeredCount;
    waiting += Math.max(0, w.sentCount - w.answeredCount);
    if (w.answeredCount >= w.targetCount) completedWaves += 1;
  }
  return { target, sent, answered, waiting, completedWaves, totalWaves: mission.waves.length };
}

export function sortQuestionMissions(missions: ReadonlyArray<QuestionMission>): QuestionMission[] {
  const rank = (m: QuestionMission): number => {
    if (isMissionCompleted(m)) return 2; // done last
    if (m.waves.every((w) => w.sentCount >= w.targetCount)) return 1; // purely waiting
    return 0; // active (still has questions to send)
  };
  return [...missions].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    if (ra === 2) {
      // Completed: most recently checked off first
      if (a.updatedAtMs !== b.updatedAtMs) return b.updatedAtMs - a.updatedAtMs;
      return b.createdAtMs - a.createdAtMs || a.id.localeCompare(b.id);
    }
    // Active & waiting: oldest first so forgotten items stay visible
    if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
    return a.id.localeCompare(b.id);
  });
}

export function getVisibleMissionsForDay(
  missions: ReadonlyArray<QuestionMission>,
  _activeDateKey?: string
): QuestionMission[] {
  void _activeDateKey;
  return sortQuestionMissions(missions);
}

export function toggleWaveDone(
  mission: QuestionMission,
  waveId: string,
  nowMs: number
): QuestionMissionAdvanceResult {
  const idx = mission.waves.findIndex((w) => w.id === waveId);
  if (idx === -1) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }
  const wave = mission.waves[idx];
  const isDone = wave.answeredCount >= wave.targetCount;
  const nextSent = isDone ? 0 : wave.targetCount;
  const nextAnswered = isDone ? 0 : wave.targetCount;
  const nextWaves = mission.waves.map((w, i) =>
    i === idx ? { ...w, sentCount: nextSent, answeredCount: nextAnswered } : w
  );
  const nextMission: QuestionMission = {
    ...mission,
    waves: nextWaves,
    updatedAtMs: Math.max(mission.updatedAtMs, Math.round(nowMs)),
  };
  return {
    mission: nextMission,
    changed: true,
    completedMission: isMissionCompleted(nextMission),
  };
}

export function toggleWaveWaiting(
  mission: QuestionMission,
  waveId: string,
  nowMs: number
): QuestionMissionAdvanceResult {
  const idx = mission.waves.findIndex((w) => w.id === waveId);
  if (idx === -1) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }
  const wave = mission.waves[idx];
  if (wave.answeredCount >= wave.targetCount) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }
  const isWaiting = wave.sentCount > wave.answeredCount;
  const nextSent = isWaiting ? wave.answeredCount : wave.targetCount;
  if (nextSent === wave.sentCount) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }
  const nextWaves = mission.waves.map((w, i) =>
    i === idx ? { ...w, sentCount: nextSent } : w
  );
  const nextMission: QuestionMission = {
    ...mission,
    waves: nextWaves,
    updatedAtMs: Math.max(mission.updatedAtMs, Math.round(nowMs)),
  };
  return {
    mission: nextMission,
    changed: true,
    completedMission: isMissionCompleted(nextMission),
  };
}

export function toggleMissionDone(
  mission: QuestionMission,
  nowMs: number
): QuestionMissionAdvanceResult {
  if (mission.waves.length === 0) {
    return { mission, changed: false, completedMission: false };
  }
  const wasDone = isMissionCompleted(mission);
  const nextWaves = mission.waves.map((w) => ({
    ...w,
    sentCount: wasDone ? 0 : w.targetCount,
    answeredCount: wasDone ? 0 : w.targetCount,
  }));
  const nextMission: QuestionMission = {
    ...mission,
    waves: nextWaves,
    updatedAtMs: Math.max(mission.updatedAtMs, Math.round(nowMs)),
  };
  return {
    mission: nextMission,
    changed: true,
    completedMission: !wasDone,
  };
}

export function toggleQuestionSlot(
  mission: QuestionMission,
  waveId: string,
  slotIndex: number,
  nowMs: number
): QuestionMissionAdvanceResult {
  const idx = mission.waves.findIndex((w) => w.id === waveId);
  if (idx === -1 || !Number.isInteger(slotIndex) || slotIndex < 0) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }
  const wave = mission.waves[idx];
  if (slotIndex >= wave.targetCount) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }
  let nextAnswered: number;
  let nextSent: number;
  if (slotIndex < wave.answeredCount) {
    nextAnswered = slotIndex;
    // Keep any explicit waiting mark above answeredCount; otherwise uncheck cleanly to active.
    nextSent = wave.sentCount === wave.answeredCount ? slotIndex : Math.max(slotIndex, wave.sentCount);
  } else {
    nextAnswered = Math.min(wave.targetCount, slotIndex + 1);
    nextSent = Math.max(wave.sentCount, nextAnswered);
  }
  if (nextAnswered === wave.answeredCount && nextSent === wave.sentCount) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }
  const nextWaves = mission.waves.map((w, i) =>
    i === idx ? { ...w, sentCount: nextSent, answeredCount: nextAnswered } : w
  );
  const nextMission: QuestionMission = {
    ...mission,
    waves: nextWaves,
    updatedAtMs: Math.max(mission.updatedAtMs, Math.round(nowMs)),
  };
  return {
    mission: nextMission,
    changed: true,
    completedMission: isMissionCompleted(nextMission),
  };
}

export function advanceWaveSent(
  mission: QuestionMission,
  waveId: string,
  delta: number,
  nowMs: number
): QuestionMissionAdvanceResult {
  const idx = mission.waves.findIndex((w) => w.id === waveId);
  if (idx === -1 || !Number.isFinite(delta) || delta === 0) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }

  const wave = mission.waves[idx];
  const step = Math.trunc(delta);
  const nextSent = Math.max(0, Math.min(wave.targetCount, wave.sentCount + step));
  const nextAnswered = Math.min(wave.answeredCount, nextSent);
  if (nextSent === wave.sentCount && nextAnswered === wave.answeredCount) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }

  const nextWaves = mission.waves.map((w, i) =>
    i === idx ? { ...w, sentCount: nextSent, answeredCount: nextAnswered } : w
  );
  const nextMission: QuestionMission = {
    ...mission,
    waves: nextWaves,
    updatedAtMs: Math.max(mission.updatedAtMs, Math.round(nowMs)),
  };
  return {
    mission: nextMission,
    changed: true,
    completedMission: isMissionCompleted(nextMission),
  };
}

export function advanceWaveAnswered(
  mission: QuestionMission,
  waveId: string,
  delta: number,
  nowMs: number
): QuestionMissionAdvanceResult {
  const idx = mission.waves.findIndex((w) => w.id === waveId);
  if (idx === -1 || !Number.isFinite(delta) || delta === 0) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }

  const wave = mission.waves[idx];
  const step = Math.trunc(delta);
  const nextAnswered = Math.max(0, Math.min(wave.targetCount, wave.answeredCount + step));
  // Auto-bump sentCount when marking done directly so answeredCount <= sentCount holds.
  const nextSent = Math.min(wave.targetCount, Math.max(wave.sentCount, nextAnswered));
  if (nextAnswered === wave.answeredCount && nextSent === wave.sentCount) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }

  const nextWaves = mission.waves.map((w, i) =>
    i === idx ? { ...w, sentCount: nextSent, answeredCount: nextAnswered } : w
  );
  const nextMission: QuestionMission = {
    ...mission,
    waves: nextWaves,
    updatedAtMs: Math.max(mission.updatedAtMs, Math.round(nowMs)),
  };

  return {
    mission: nextMission,
    changed: true,
    completedMission: isMissionCompleted(nextMission),
  };
}

export function updateWaveTargetCount(
  mission: QuestionMission,
  waveId: string,
  nextTargetRaw: number,
  nowMs: number
): QuestionMissionAdvanceResult {
  const idx = mission.waves.findIndex((w) => w.id === waveId);
  if (idx === -1) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }
  const wave = mission.waves[idx];
  const nextTarget = sanitizeTargetCount(nextTargetRaw);
  const nextSent = Math.min(wave.sentCount, nextTarget);
  const nextAnswered = Math.min(wave.answeredCount, nextSent);
  if (
    nextTarget === wave.targetCount &&
    nextSent === wave.sentCount &&
    nextAnswered === wave.answeredCount
  ) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }

  const nextWaves = mission.waves.map((w, i) =>
    i === idx ? { ...w, targetCount: nextTarget, sentCount: nextSent, answeredCount: nextAnswered } : w
  );
  const nextMission: QuestionMission = {
    ...mission,
    waves: nextWaves,
    updatedAtMs: Math.max(mission.updatedAtMs, Math.round(nowMs)),
  };

  return {
    mission: nextMission,
    changed: true,
    completedMission: isMissionCompleted(nextMission),
  };
}

export function addWaveToMission(
  mission: QuestionMission,
  draft: QuestionMissionWaveDraft,
  waveId: string,
  nowMs: number
): QuestionMission {
  if (mission.waves.length >= QUESTION_MISSION_LIMITS.MAX_WAVES_PER_MISSION) {
    return mission;
  }
  const cleanWave = sanitizeQuestionWave(
    {
      id: waveId,
      subject: draft.subject,
      targetCount: draft.targetCount,
      label: draft.label,
      sentCount: 0,
      answeredCount: 0,
    },
    `${mission.id}_w${mission.waves.length + 1}`
  );
  if (!cleanWave) return mission;
  return {
    ...mission,
    waves: [...mission.waves, cleanWave],
    updatedAtMs: Math.max(mission.updatedAtMs, Math.round(nowMs)),
  };
}

export function removeWaveFromMission(
  mission: QuestionMission,
  waveId: string,
  nowMs: number
): QuestionMission {
  if (mission.waves.length <= 1) return mission;
  const nextWaves = mission.waves.filter((w) => w.id !== waveId);
  if (nextWaves.length === mission.waves.length) return mission;
  return {
    ...mission,
    waves: nextWaves,
    updatedAtMs: Math.max(mission.updatedAtMs, Math.round(nowMs)),
  };
}

export function addWaveQuestionNote(
  mission: QuestionMission,
  waveId: string,
  text: string,
  noteId: string,
  nowMs: number
): QuestionMission {
  const idx = mission.waves.findIndex((w) => w.id === waveId);
  if (idx === -1) return mission;
  const wave = mission.waves[idx];
  const existingNotes = wave.notes ?? [];
  if (existingNotes.length >= QUESTION_MISSION_LIMITS.MAX_NOTES_PER_WAVE) return mission;
  const cleanNote = sanitizeQuestionNote(
    { id: noteId, text, status: 'pending' },
    `${wave.id}_n${existingNotes.length + 1}`
  );
  if (!cleanNote) return mission;
  const nextWaves = mission.waves.map((w, i) =>
    i === idx ? { ...w, notes: [...existingNotes, cleanNote] } : w
  );
  return {
    ...mission,
    waves: nextWaves,
    updatedAtMs: Math.max(mission.updatedAtMs, Math.round(nowMs)),
  };
}

export function cycleWaveQuestionNoteStatus(
  mission: QuestionMission,
  waveId: string,
  noteId: string,
  nowMs: number,
  syncCounts = true
): QuestionMissionAdvanceResult {
  const idx = mission.waves.findIndex((w) => w.id === waveId);
  if (idx === -1) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }
  const wave = mission.waves[idx];
  const notes = wave.notes ?? [];
  const targetNote = notes.find((n) => n.id === noteId);
  if (!targetNote) {
    return { mission, changed: false, completedMission: isMissionCompleted(mission) };
  }

  const nextStatus: QuestionNoteStatus =
    targetNote.status === 'pending'
      ? 'sent'
      : targetNote.status === 'sent'
        ? 'answered'
        : 'pending';

  const prevSentOrAnsweredNotes = notes.filter(
    (n) => n.status === 'sent' || n.status === 'answered'
  ).length;
  const prevAnsweredNotes = notes.filter((n) => n.status === 'answered').length;

  const nextNotes = notes.map((n) => (n.id === noteId ? { ...n, status: nextStatus } : n));
  let nextSent = wave.sentCount;
  let nextAnswered = wave.answeredCount;

  if (syncCounts) {
    const sentOrAnsweredNotes = nextNotes.filter(
      (n) => n.status === 'sent' || n.status === 'answered'
    ).length;
    const answeredNotes = nextNotes.filter((n) => n.status === 'answered').length;
    if (nextStatus === 'sent') {
      nextSent = Math.min(wave.targetCount, Math.max(wave.sentCount, sentOrAnsweredNotes));
    } else if (nextStatus === 'answered') {
      nextAnswered = Math.min(wave.targetCount, Math.max(wave.answeredCount, answeredNotes));
      nextSent = Math.min(wave.targetCount, Math.max(wave.sentCount, nextAnswered, sentOrAnsweredNotes));
    } else {
      // Only ease counts back down when the notes were actually driving that count,
      // so manual checkbox progress isn't accidentally wiped.
      if (wave.answeredCount > 0 && wave.answeredCount <= prevAnsweredNotes) {
        nextAnswered = Math.max(0, wave.answeredCount - 1);
      }
      if (wave.sentCount > nextAnswered && wave.sentCount <= prevSentOrAnsweredNotes) {
        nextSent = Math.max(nextAnswered, wave.sentCount - 1);
      } else {
        nextSent = Math.max(nextAnswered, nextSent);
      }
    }
  }

  const nextWaves = mission.waves.map((w, i) =>
    i === idx
      ? { ...w, notes: nextNotes, sentCount: nextSent, answeredCount: nextAnswered }
      : w
  );
  const nextMission: QuestionMission = {
    ...mission,
    waves: nextWaves,
    updatedAtMs: Math.max(mission.updatedAtMs, Math.round(nowMs)),
  };

  return {
    mission: nextMission,
    changed: true,
    completedMission: isMissionCompleted(nextMission),
  };
}

export function removeWaveQuestionNote(
  mission: QuestionMission,
  waveId: string,
  noteId: string,
  nowMs: number
): QuestionMission {
  const idx = mission.waves.findIndex((w) => w.id === waveId);
  if (idx === -1) return mission;
  const wave = mission.waves[idx];
  const existingNotes = wave.notes ?? [];
  const nextNotes = existingNotes.filter((n) => n.id !== noteId);
  if (nextNotes.length === existingNotes.length) return mission;
  const nextWaves = mission.waves.map((w, i) => {
    if (i !== idx) return w;
    const copy: QuestionMissionWave = {
      id: w.id,
      subject: w.subject,
      targetCount: w.targetCount,
      sentCount: w.sentCount,
      answeredCount: w.answeredCount,
    };
    if (w.label) copy.label = w.label;
    if (nextNotes.length > 0) copy.notes = nextNotes;
    return copy;
  });
  return {
    ...mission,
    waves: nextWaves,
    updatedAtMs: Math.max(mission.updatedAtMs, Math.round(nowMs)),
  };
}

export function createQuestionMissionFromDraft(params: {
  id: string;
  title?: string;
  dateKey: string;
  waves: ReadonlyArray<QuestionMissionWaveDraft>;
  templateId?: string;
  nowMs: number;
}): QuestionMission | null {
  const now = sanitizeEpochMs(params.nowMs, 1);
  const safeId = sanitizeQuestionId(params.id, `qm_${now}`);
  return sanitizeQuestionMission(
    {
      id: safeId,
      title: params.title ?? '',
      dateKey: params.dateKey,
      templateId: params.templateId,
      waves: params.waves.map((w, i) => ({
        id: `${safeId}_w${i + 1}`,
        subject: w.subject,
        targetCount: w.targetCount,
        sentCount: 0,
        answeredCount: 0,
        label: w.label,
      })),
      createdAtMs: now,
      updatedAtMs: now,
    },
    safeId,
    params.dateKey,
    now
  );
}

export function applyQuestionMissionTemplate(
  template: { id?: string; missions: ReadonlyArray<QuestionMissionTemplateItem> },
  dateKey: string,
  nowMs: number,
  idFactory: (index: number) => string = (index) => `qm_${Math.round(nowMs)}_${index + 1}`
): QuestionMission[] {
  const out: QuestionMission[] = [];
  for (let i = 0; i < template.missions.length && out.length < QUESTION_MISSION_LIMITS.MAX_MISSIONS_PER_TEMPLATE; i++) {
    const item = template.missions[i];
    const created = createQuestionMissionFromDraft({
      id: idFactory(i),
      title: item.title,
      dateKey,
      waves: item.waves,
      templateId: template.id,
      nowMs: nowMs + i, // preserve template order in createdAtMs sort
    });
    if (created) out.push(created);
  }
  return out;
}

export function buildTemplateFromMissions(
  name: string,
  missions: ReadonlyArray<QuestionMission>,
  nowMs: number,
  id: string
): QuestionMissionTemplate | null {
  return sanitizeQuestionTemplate(
    {
      id,
      name,
      missions: missions.map((m) => ({
        title: m.title,
        waves: m.waves.map((w) => ({
          subject: w.subject,
          targetCount: w.targetCount,
          ...(w.label ? { label: w.label } : {}),
        })),
      })),
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    },
    id,
    nowMs
  );
}

/**
 * New-day carry-over policy for the persistent checklist:
 * - All unfinished missions (both active/to-send and waiting-for-answer) stay intact
 *   with their original `dateKey` so the user is reminded across days.
 * - Completed missions also remain intact so the user can review them over time
 *   and clear them manually with "Clear done".
 * - Only if the total exceeds `QUESTION_MISSION_LIMITS.MAX_MISSIONS` are the oldest
 *   completed missions pruned first (then oldest unfinished only if still over cap).
 */
export function rolloverQuestionMissionsForNewDay(
  missions: ReadonlyArray<QuestionMission>,
  nextDateKey: string,
  _nowMs?: number
): QuestionMissionsRolloverResult {
  void _nowMs;
  const safeNextKey = sanitizeDateKey(nextDateKey, nextDateKey);
  const removed: QuestionMission[] = [];
  let kept = [...missions];

  if (kept.length > QUESTION_MISSION_LIMITS.MAX_MISSIONS) {
    const overflow = kept.length - QUESTION_MISSION_LIMITS.MAX_MISSIONS;
    const pruneOrder = [...kept].sort((a, b) => {
      const aDone = isMissionCompleted(a) ? 0 : 1;
      const bDone = isMissionCompleted(b) ? 0 : 1;
      if (aDone !== bDone) return aDone - bDone; // drop oldest completed first
      if (a.updatedAtMs !== b.updatedAtMs) return a.updatedAtMs - b.updatedAtMs;
      return a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id);
    });
    const toRemove = new Set(pruneOrder.slice(0, overflow).map((m) => m.id));
    kept = kept.filter((m) => {
      if (toRemove.has(m.id)) {
        removed.push(m);
        return false;
      }
      return true;
    });
  }

  const nextMissions = sortQuestionMissions(kept);
  const carriedOver = nextMissions.filter(
    (m) => !isMissionCompleted(m) && getMissionOriginDateKey(m) < safeNextKey
  );

  return {
    nextMissions,
    carriedOver,
    removed,
  };
}

export function computeQuestionMissionsSummary(
  missions: ReadonlyArray<QuestionMission>,
  activeDateKey: string
): QuestionMissionsSummary {
  const visible = sortQuestionMissions(missions);
  let activeMissions = 0;
  let toSendMissions = 0;
  let waitingMissions = 0;
  let completedMissions = 0;
  let olderUnfinishedCount = 0;
  let remainingQuestionsCount = 0;
  let waitingQuestionsCount = 0;
  let answeredQuestionsCount = 0;
  let totalQuestionsCount = 0;
  const actionableMissions: QuestionMission[] = [];

  for (const mission of visible) {
    const completed = isMissionCompleted(mission);
    if (completed) {
      completedMissions += 1;
    } else {
      activeMissions += 1;
      actionableMissions.push(mission);
      if (getMissionOriginDateKey(mission) < activeDateKey) {
        olderUnfinishedCount += 1;
      }
      if (hasWaitingForAnswer(mission)) {
        waitingMissions += 1;
      } else {
        toSendMissions += 1;
      }
    }

    for (const wave of mission.waves) {
      totalQuestionsCount += wave.targetCount;
      answeredQuestionsCount += wave.answeredCount;
      waitingQuestionsCount += Math.max(0, wave.sentCount - wave.answeredCount);
      remainingQuestionsCount += Math.max(0, wave.targetCount - wave.answeredCount);
    }
  }

  return {
    totalMissions: visible.length,
    activeMissions,
    toSendMissions,
    waitingMissions,
    completedMissions,
    olderUnfinishedCount,
    remainingQuestionsCount,
    waitingQuestionsCount,
    answeredQuestionsCount,
    totalQuestionsCount,
    actionableMissions,
  };
}
