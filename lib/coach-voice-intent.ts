import type { MistakeCoachLanguage } from './daily-tracker.ts';

export type CoachQuickIntent = 'plan-today' | 'to-task' | 'to-mistake';

export interface QuickSendChipSpec {
  id: CoachQuickIntent;
  label: string;
  tone: 'violet' | 'amber';
}

const VALID_INTENTS = new Set<string>(['plan-today', 'to-task', 'to-mistake']);

export function sanitizeCoachQuickIntent(raw: unknown): CoachQuickIntent | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return VALID_INTENTS.has(trimmed) ? (trimmed as CoachQuickIntent) : null;
}

/**
 * Returns a hidden instruction appended server-side to the prompt so quick-send chips
 * stay crisp and localized without polluting the student's visible chat bubble.
 */
export function buildQuickIntentInstruction(intent: CoachQuickIntent | null): string {
  switch (intent) {
    case 'plan-today':
      return 'HIDDEN QUICK ACTION INTENT: Split the student’s latest message into (1) what stays today, (2) what moves to tomorrow, and (3) the best order with short realistic mini-deadlines based on the current time and bedtime. Keep it short, clear, and respectful of prayers, habits, and fixed schedule blocks.';
    case 'to-task':
      return 'HIDDEN QUICK ACTION INTENT: Turn the student’s latest message into practical one-tap study task cards inside a ```ruvo-actions``` JSON block (kind: "add_study_task" or "add_backlog_job", with realistic plannedMinutes and subject). Keep your visible reply brief and encourage tapping the card to add it.';
    case 'to-mistake':
      return 'HIDDEN QUICK ACTION INTENT: Turn the student’s latest message into a one-tap mistake log card inside a ```ruvo-actions``` JSON block (kind: "log_mistake", with category, mistake, lesson, and avoidRepeat). Use only valid categories: studying, time-management, focus, energy, exam-strategy, planning, mindset, other.';
    default:
      return '';
  }
}

export function getQuickSendHeader(language: MistakeCoachLanguage): string {
  if (language === 'ar') return 'إرسال سريع:';
  if (language === 'both') return 'Quick send / إرسال سريع:';
  return 'Quick send:';
}

export function getQuickSendChips(language: MistakeCoachLanguage): QuickSendChipSpec[] {
  if (language === 'ar') {
    return [
      { id: 'plan-today', label: 'رتّب النهارده وبكرة', tone: 'violet' },
      { id: 'to-task', label: 'حوّلها لمهمة', tone: 'violet' },
      { id: 'to-mistake', label: 'سجّلها غلطة', tone: 'amber' },
    ];
  }
  if (language === 'both') {
    return [
      { id: 'plan-today', label: 'Plan today · رتّب يومك', tone: 'violet' },
      { id: 'to-task', label: 'Task card · مهمة', tone: 'violet' },
      { id: 'to-mistake', label: 'Log mistake · غلطة', tone: 'amber' },
    ];
  }
  return [
    { id: 'plan-today', label: 'Plan today vs. tomorrow', tone: 'violet' },
    { id: 'to-task', label: 'Turn into task', tone: 'violet' },
    { id: 'to-mistake', label: 'Log as mistake', tone: 'amber' },
  ];
}
