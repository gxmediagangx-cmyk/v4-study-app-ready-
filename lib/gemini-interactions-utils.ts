/**
 * Safe utilities for @google/genai Interactions API responses, multi-hop
 * stateless tool continuation, and scrubbed upstream error diagnostics.
 */

const API_KEY_PATTERN = /AIza[0-9A-Za-z_\-]{20,}/g;
const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9._\-]+/gi;

export interface InteractionStepLike {
  type?: string;
  id?: string;
  name?: string;
  arguments?: unknown;
  call_id?: string;
  is_error?: boolean;
  result?: unknown;
  signature?: string;
  summary?: unknown;
  content?: unknown;
  [key: string]: unknown;
}

export interface InteractionLike {
  output_text?: string | null;
  steps?: InteractionStepLike[] | null;
}

/**
 * Extracts ALL model text output from an interaction.
 * Unlike `interaction.output_text` alone (which only returns the last
 * consecutive text run), this collects text parts across every
 * `model_output` step and falls back to `output_text` when needed.
 */
export function extractInteractionText(interaction: InteractionLike | null | undefined): string {
  if (!interaction || typeof interaction !== 'object') return '';

  const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
  const textParts: string[] = [];

  for (const step of steps) {
    if (!step || typeof step !== 'object' || step.type !== 'model_output') continue;
    const content = Array.isArray(step.content) ? step.content : [];
    for (const part of content) {
      if (
        part &&
        typeof part === 'object' &&
        (part as { type?: unknown }).type === 'text' &&
        typeof (part as { text?: unknown }).text === 'string'
      ) {
        const piece = (part as { text: string }).text;
        if (piece.length > 0) textParts.push(piece);
      }
    }
  }

  const combined = textParts.join('').trim();
  if (combined) return combined;

  return typeof interaction.output_text === 'string' ? interaction.output_text.trim() : '';
}

function sanitizeContentParts(rawContent: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(rawContent)) return [];
  const out: Array<Record<string, unknown>> = [];
  for (const part of rawContent) {
    if (!part || typeof part !== 'object') continue;
    const obj = part as Record<string, unknown>;
    if (obj.type === 'text' && typeof obj.text === 'string') {
      out.push({ type: 'text', text: obj.text });
    }
  }
  return out;
}

/**
 * Filters raw output steps down to strictly valid Interactions API input step
 * shapes so stateless multi-hop tool loops (`store: false`) never fail with
 * 400 INVALID_ARGUMENT when echoed back on hop 2+.
 */
export function sanitizeStepsForNextTurn(
  rawSteps: ReadonlyArray<InteractionStepLike> | null | undefined
): Array<Record<string, unknown>> {
  if (!Array.isArray(rawSteps)) return [];
  const cleaned: Array<Record<string, unknown>> = [];

  for (const step of rawSteps) {
    if (!step || typeof step !== 'object' || typeof step.type !== 'string') continue;

    if (step.type === 'user_input') {
      const content = sanitizeContentParts(step.content);
      if (content.length > 0) {
        cleaned.push({ type: 'user_input', content });
      }
      continue;
    }

    if (step.type === 'model_output') {
      const content = sanitizeContentParts(step.content);
      if (content.length > 0) {
        cleaned.push({ type: 'model_output', content });
      }
      continue;
    }

    if (step.type === 'thought') {
      const thoughtStep: Record<string, unknown> = { type: 'thought' };
      if (typeof step.signature === 'string' && step.signature.length > 0) {
        thoughtStep.signature = step.signature;
      }
      if (Array.isArray(step.summary) && step.summary.length > 0) {
        const cleanSummary = sanitizeContentParts(step.summary);
        if (cleanSummary.length > 0) thoughtStep.summary = cleanSummary;
      }
      // Keep thought step only when it carries a signature or summary.
      if (thoughtStep.signature || thoughtStep.summary) {
        cleaned.push(thoughtStep);
      }
      continue;
    }

    if (step.type === 'function_call') {
      if (typeof step.id !== 'string' || !step.id || typeof step.name !== 'string' || !step.name) {
        continue;
      }
      const args =
        step.arguments && typeof step.arguments === 'object' && !Array.isArray(step.arguments)
          ? (step.arguments as Record<string, unknown>)
          : {};
      cleaned.push({
        type: 'function_call',
        id: step.id,
        name: step.name,
        arguments: args,
      });
      continue;
    }

    if (step.type === 'function_result') {
      if (typeof step.call_id !== 'string' || !step.call_id) continue;
      const resultStep: Record<string, unknown> = {
        type: 'function_result',
        call_id: step.call_id,
        result: typeof step.result === 'string' ? step.result : JSON.stringify(step.result ?? {}),
      };
      if (typeof step.name === 'string' && step.name) {
        resultStep.name = step.name;
      }
      if (step.is_error === true) {
        resultStep.is_error = true;
      }
      cleaned.push(resultStep);
    }
  }

  return cleaned;
}

export function scrubSecretsFromErrorText(raw: string): string {
  return raw
    .replace(API_KEY_PATTERN, '[REDACTED_KEY]')
    .replace(BEARER_PATTERN, 'Bearer [REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);
}

export function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name ?? '') : '';
  const code = 'code' in err ? String((err as { code?: unknown }).code ?? '') : '';
  const msg = 'message' in err ? String((err as { message?: unknown }).message ?? '') : '';
  return (
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    code === 'ETIMEDOUT' ||
    /timed?\s*out|deadline exceeded|abort/i.test(msg)
  );
}

export function formatSafeUpstreamError(err: unknown): string {
  if (!err || typeof err !== 'object') {
    return scrubSecretsFromErrorText(String(err ?? 'Unknown error'));
  }
  const obj = err as { status?: unknown; statusCode?: unknown; name?: unknown; message?: unknown };
  const status =
    typeof obj.status === 'number'
      ? obj.status
      : typeof obj.statusCode === 'number'
        ? obj.statusCode
        : null;
  const name = typeof obj.name === 'string' ? obj.name : 'Error';
  const message = typeof obj.message === 'string' ? obj.message : String(err);
  const cleanMsg = scrubSecretsFromErrorText(message);
  return `${status ? `HTTP ${status} ` : ''}${name}: ${cleanMsg}`;
}
