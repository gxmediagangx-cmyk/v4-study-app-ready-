/**
 * Pure, edit-safe live dictation reconciliation engine + 16kHz PCM encoder.
 *
 * Design contract ("User Always Wins"):
 * 1. Once a phrase is committed into `draft`, the engine NEVER tracks, re-emits,
 *    or rewrites it. Deleting or editing committed words is permanent.
 * 2. Only the CURRENT uncommitted interim phrase occupies `[anchorStart, anchorEnd]`.
 * 3. If the user edits or deletes inside `[anchorStart, anchorEnd]` while still
 *    speaking, the engine immediately detaches that span as user-owned text and
 *    records the raw utterance words already emitted (`suppressedPrefix`). Any
 *    subsequent interim revision or final event for that SAME utterance strips
 *    that suppressed prefix so deleted words NEVER resurrect.
 * 4. Every new utterance (`finished: true` boundary) cleanly resets the
 *    per-utterance tracking so words deleted earlier can be spoken naturally
 *    again in a later sentence.
 */

export interface LiveDictationState {
  draft: string;
  /** Character start of the current unedited interim span (or insertion anchor when anchorEnd === anchorStart). */
  anchorStart: number;
  /** Character end of the current unedited interim span. */
  anchorEnd: number;
  /** Raw interim text currently rendered inside [anchorStart, anchorEnd] (empty if detached or idle). */
  activeRawInterim: string;
  /** Raw text already shown AND accepted/suppressed for the current utterance before user edited it. */
  suppressedPrefix: string;
  /** Normalized tokens of the last raw text emitted for the current utterance when user intervened. */
  suppressedWords: string[];
  /** Whether the user manually intervened inside the current utterance's active interim. */
  utteranceTouched: boolean;
  /** Whether the user typed or deleted the whole buffer / moved cursor away from the live tail. */
  anchorExplicit: boolean;
  /** Last finalized text received in this session (dedup guard against duplicate final replays). */
  lastFinalizedNormalized: string;
}

export interface LiveDictationApplyResult {
  state: LiveDictationState;
  /** Updated cursor start/end if caller wants to preserve caret cleanly. */
  selectionStart?: number;
  selectionEnd?: number;
}

const NO_SPACE_BEFORE_RE = /^[\s.,!?;:)\]}"'،؛؟٪…]/;
const NO_SPACE_AFTER_RE = /[\s(\[{"'«]$/;

export function createLiveDictationState(initialDraft = '', cursor?: number): LiveDictationState {
  const safeCursor =
    typeof cursor === 'number' && Number.isFinite(cursor)
      ? Math.max(0, Math.min(initialDraft.length, Math.floor(cursor)))
      : initialDraft.length;
  return {
    draft: initialDraft,
    anchorStart: safeCursor,
    anchorEnd: safeCursor,
    activeRawInterim: '',
    suppressedPrefix: '',
    suppressedWords: [],
    utteranceTouched: false,
    anchorExplicit: typeof cursor === 'number' && cursor < initialDraft.length,
    lastFinalizedNormalized: '',
  };
}

function normalizeForCompare(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function tokenizeWords(text: string): string[] {
  const cleaned = normalizeForCompare(text);
  if (!cleaned) return [];
  return cleaned.split(' ');
}

function wordKey(word: string): string {
  return word.toLowerCase().replace(/^[.,!?;:()"'«»،؛؟]+|[.,!?;:()"'«»،؛؟]+$/g, '');
}

/**
 * Joins `before`, `insert`, and `after` with natural English/Arabic spacing
 * without doubling spaces or putting spaces before punctuation.
 */
export function smartJoinInsertion(
  before: string,
  insertRaw: string,
  after: string
): { text: string; leadSpace: string; trailSpace: string } {
  const insert = insertRaw.replace(/\s+/g, ' ').trim();
  if (!insert) {
    return { text: '', leadSpace: '', trailSpace: '' };
  }

  let leadSpace = '';
  if (
    before.length > 0 &&
    !NO_SPACE_AFTER_RE.test(before) &&
    !before.endsWith('\n') &&
    !NO_SPACE_BEFORE_RE.test(insert)
  ) {
    leadSpace = ' ';
  }

  let trailSpace = '';
  if (
    after.length > 0 &&
    !after.startsWith('\n') &&
    !NO_SPACE_BEFORE_RE.test(after) &&
    !NO_SPACE_AFTER_RE.test(insert)
  ) {
    trailSpace = ' ';
  }

  return {
    text: `${leadSpace}${insert}${trailSpace}`,
    leadSpace,
    trailSpace,
  };
}

/**
 * Strips any words at the start of `incomingRaw` that overlap with `suppressedWords`
 * (the raw utterance words the model had already sent when the user edited/deleted).
 * Uses fuzzy word-prefix matching so minor ASR corrections inside already-deleted
 * words (e.g., "studing" -> "studying") still stay suppressed!
 */
export function stripSuppressedUtterancePrefix(
  incomingRaw: string,
  suppressedPrefix: string,
  suppressedWords: ReadonlyArray<string>
): string {
  const incomingNorm = normalizeForCompare(incomingRaw);
  if (!incomingNorm) return '';

  const prefixNorm = normalizeForCompare(suppressedPrefix);
  if (!prefixNorm && suppressedWords.length === 0) return incomingNorm;

  // Fast path: exact normalized string prefix match
  if (prefixNorm && incomingNorm.startsWith(prefixNorm)) {
    return incomingNorm.slice(prefixNorm.length).trimStart();
  }

  const inWords = tokenizeWords(incomingNorm);
  const supWords = suppressedWords.length > 0 ? suppressedWords : tokenizeWords(prefixNorm);
  if (supWords.length === 0) return incomingNorm;

  // Walk the overlapping prefix while allowing minor ASR re-tokenization of the last 1-2 words
  let matched = 0;
  const maxCheck = Math.min(inWords.length, supWords.length);
  for (let i = 0; i < maxCheck; i++) {
    const a = wordKey(inWords[i]);
    const b = wordKey(supWords[i]);
    if (a && b && a === b) {
      matched = i + 1;
    } else if (i === matched && matched > 0 && i < supWords.length - 1) {
      // One word got re-spelled inside a previously emitted utterance prefix — look ahead 1 word
      const nextA = wordKey(inWords[i + 1] ?? '');
      const nextB = wordKey(supWords[i + 1] ?? '');
      if (nextA && nextB && nextA === nextB) {
        matched = i + 2;
        i += 1;
      } else {
        break;
      }
    } else {
      break;
    }
  }

  if (matched > 0) {
    // If incoming is shorter or equal to the suppressed length and matches the prefix, nothing new was spoken.
    if (matched >= inWords.length) return '';
    return inWords.slice(matched).join(' ').trim();
  }

  // If the ASR rewrote early words completely while staying within the same length,
  // suppress re-emitting old text until the utterance actually grows past what the user cleared.
  if (inWords.length <= supWords.length) {
    return '';
  }

  return inWords.slice(supWords.length).join(' ').trim();
}

/**
 * Computes the minimal prefix/suffix diff between `prev` and `next` to find where
 * a user edit started and what the length delta was.
 */
function computeEditBounds(
  prev: string,
  next: string
): { start: number; prevEnd: number; nextEnd: number; delta: number } {
  let start = 0;
  const minLen = Math.min(prev.length, next.length);
  while (start < minLen && prev.charCodeAt(start) === next.charCodeAt(start)) {
    start += 1;
  }

  let prevEnd = prev.length;
  let nextEnd = next.length;
  while (
    prevEnd > start &&
    nextEnd > start &&
    prev.charCodeAt(prevEnd - 1) === next.charCodeAt(nextEnd - 1)
  ) {
    prevEnd -= 1;
    nextEnd -= 1;
  }

  return {
    start,
    prevEnd,
    nextEnd,
    delta: next.length - prev.length,
  };
}

/**
 * Must be called on EVERY user textarea `onChange` while dictation is active.
 * Guarantees user edits/deletions ALWAYS win.
 */
export function applyUserEditToLiveDictation(
  state: LiveDictationState,
  nextDraft: string,
  selectionStart?: number,
  selectionEnd?: number
): LiveDictationState {
  if (nextDraft === state.draft) {
    return state;
  }

  const edit = computeEditBounds(state.draft, nextDraft);
  const hasActiveInterim = state.anchorEnd > state.anchorStart && state.activeRawInterim.length > 0;

  // Case 1: User selected/cleared everything (or nearly everything)
  if (nextDraft.length === 0) {
    const rawToSuppress = hasActiveInterim
      ? state.suppressedPrefix
        ? `${state.suppressedPrefix} ${state.activeRawInterim}`.trim()
        : state.activeRawInterim
      : state.suppressedPrefix;
    return {
      draft: '',
      anchorStart: 0,
      anchorEnd: 0,
      activeRawInterim: '',
      suppressedPrefix: rawToSuppress,
      suppressedWords: tokenizeWords(rawToSuppress),
      utteranceTouched: hasActiveInterim || state.utteranceTouched,
      anchorExplicit: false,
      lastFinalizedNormalized: '',
    };
  }

  // Case 2: Edit happened strictly BEFORE the active anchor -> shift anchor cleanly!
  if (edit.prevEnd <= state.anchorStart) {
    return {
      ...state,
      draft: nextDraft,
      anchorStart: Math.max(0, state.anchorStart + edit.delta),
      anchorEnd: Math.max(0, state.anchorEnd + edit.delta),
    };
  }

  // Case 3: Edit happened strictly AFTER the active anchor -> anchor untouched!
  if (edit.start >= state.anchorEnd) {
    return {
      ...state,
      draft: nextDraft,
    };
  }

  // Case 4: Edit touched INSIDE the active uncommitted interim span!
  // Detach the span as user-owned text immediately and tombstone the raw interim
  // so subsequent revisions/finalizations never resurrect deleted words.
  const combinedSuppressed = state.suppressedPrefix
    ? `${state.suppressedPrefix} ${state.activeRawInterim}`.trim()
    : state.activeRawInterim;

  // Next spoken words should keep flowing from the end of the detached span (or where the user deleted to)
  const newAnchor =
    edit.nextEnd >= state.anchorStart
      ? Math.min(nextDraft.length, Math.max(state.anchorStart, state.anchorEnd + edit.delta))
      : Math.min(nextDraft.length, edit.nextEnd);

  const safeSel =
    typeof selectionStart === 'number' &&
    typeof selectionEnd === 'number' &&
    selectionStart === selectionEnd
      ? Math.max(0, Math.min(nextDraft.length, selectionStart))
      : newAnchor;

  return {
    draft: nextDraft,
    anchorStart: newAnchor,
    anchorEnd: newAnchor,
    activeRawInterim: '',
    suppressedPrefix: combinedSuppressed,
    suppressedWords: tokenizeWords(combinedSuppressed),
    utteranceTouched: true,
    anchorExplicit: safeSel < nextDraft.length ? state.anchorExplicit : false,
    lastFinalizedNormalized: state.lastFinalizedNormalized,
  };
}

/**
 * Call when the user explicitly moves the cursor while NOT typing (optional).
 * Keeps active dictation from jumping backward when the user clicks earlier text
 * to fix a typo while still speaking.
 */
export function applyCaretMoveToLiveDictation(
  state: LiveDictationState,
  selectionStart: number,
  selectionEnd: number
): LiveDictationState {
  // Only re-anchor if there is no active interim and the user collapsed the caret
  if (state.anchorEnd > state.anchorStart) return state;
  if (selectionStart !== selectionEnd) return state;
  const clamped = Math.max(0, Math.min(state.draft.length, Math.floor(selectionStart)));
  if (clamped === state.anchorStart) return state;
  // Keep anchor at the dictation tail if the user just clicked earlier to inspect/fix a word;
  // they'll type there and `applyUserEditToLiveDictation` shifts the anchor accurately.
  return state;
}

/**
 * Applies a low-latency interim transcript update (`interimInputTranscription`).
 */
export function applyInterimTranscript(
  state: LiveDictationState,
  rawInterim: string,
  caretStart?: number,
  caretEnd?: number
): LiveDictationApplyResult {
  const incoming = normalizeForCompare(rawInterim);
  if (!incoming) {
    return { state, selectionStart: caretStart, selectionEnd: caretEnd };
  }

  // Filter out words the user already deleted/edited in this utterance
  const effective = state.utteranceTouched
    ? stripSuppressedUtterancePrefix(incoming, state.suppressedPrefix, state.suppressedWords)
    : incoming;

  if (!effective) {
    // Nothing brand-new after what the user deleted — leave user's draft untouched!
    return { state, selectionStart: caretStart, selectionEnd: caretEnd };
  }

  // No-op if identical interim is already rendered
  if (state.activeRawInterim === effective && state.anchorEnd > state.anchorStart) {
    return { state, selectionStart: caretStart, selectionEnd: caretEnd };
  }

  const safeStart = Math.max(0, Math.min(state.draft.length, state.anchorStart));
  const safeEnd = Math.max(safeStart, Math.min(state.draft.length, state.anchorEnd));
  const before = state.draft.slice(0, safeStart);
  const after = state.draft.slice(safeEnd);

  const joined = smartJoinInsertion(before, effective, after);
  if (!joined.text) {
    return { state, selectionStart: caretStart, selectionEnd: caretEnd };
  }

  const nextDraft = `${before}${joined.text}${after}`;
  const newAnchorEnd = safeStart + joined.text.length;
  const delta = nextDraft.length - state.draft.length;

  let nextSelStart = caretStart;
  let nextSelEnd = caretEnd;
  if (typeof caretStart === 'number' && typeof caretEnd === 'number') {
    if (caretStart >= safeEnd) {
      nextSelStart = Math.max(0, Math.min(nextDraft.length, caretStart + delta));
      nextSelEnd = Math.max(0, Math.min(nextDraft.length, caretEnd + delta));
    } else if (caretStart > safeStart) {
      nextSelStart = Math.min(newAnchorEnd, nextDraft.length);
      nextSelEnd = nextSelStart;
    }
  }

  return {
    state: {
      ...state,
      draft: nextDraft,
      anchorStart: safeStart,
      anchorEnd: newAnchorEnd,
      activeRawInterim: effective,
    },
    selectionStart: nextSelStart,
    selectionEnd: nextSelEnd,
  };
}

/**
 * Applies a finalized transcript segment (`inputTranscription`).
 * Immediately commits the words into user-owned `draft` and clears the interim
 * anchor so future user deletions/edits are 100% permanent.
 */
export function applyFinalTranscript(
  state: LiveDictationState,
  rawFinal: string,
  caretStart?: number,
  caretEnd?: number
): LiveDictationApplyResult {
  const incoming = normalizeForCompare(rawFinal);
  if (!incoming) {
    return {
      state: {
        ...state,
        anchorStart: state.anchorEnd,
        activeRawInterim: '',
        suppressedPrefix: '',
        suppressedWords: [],
        utteranceTouched: false,
      },
      selectionStart: caretStart,
      selectionEnd: caretEnd,
    };
  }

  // Deduplicate exact replay of the immediately preceding final segment
  if (incoming === state.lastFinalizedNormalized && state.activeRawInterim === '') {
    return {
      state: {
        ...state,
        suppressedPrefix: '',
        suppressedWords: [],
        utteranceTouched: false,
      },
      selectionStart: caretStart,
      selectionEnd: caretEnd,
    };
  }

  const effective = state.utteranceTouched
    ? stripSuppressedUtterancePrefix(incoming, state.suppressedPrefix, state.suppressedWords)
    : incoming;

  const safeStart = Math.max(0, Math.min(state.draft.length, state.anchorStart));
  const safeEnd = Math.max(safeStart, Math.min(state.draft.length, state.anchorEnd));
  const before = state.draft.slice(0, safeStart);
  const after = state.draft.slice(safeEnd);

  // If the user deleted everything from this utterance, remove any leftover unedited interim
  // and cleanly advance to a fresh utterance epoch!
  if (!effective) {
    const nextDraft = `${before}${after}`;
    const delta = nextDraft.length - state.draft.length;
    return {
      state: {
        draft: nextDraft,
        anchorStart: safeStart,
        anchorEnd: safeStart,
        activeRawInterim: '',
        suppressedPrefix: '',
        suppressedWords: [],
        utteranceTouched: false,
        anchorExplicit: state.anchorExplicit,
        lastFinalizedNormalized: incoming,
      },
      selectionStart:
        typeof caretStart === 'number' && caretStart >= safeEnd
          ? Math.max(0, caretStart + delta)
          : caretStart,
      selectionEnd:
        typeof caretEnd === 'number' && caretEnd >= safeEnd
          ? Math.max(0, caretEnd + delta)
          : caretEnd,
    };
  }

  const joined = smartJoinInsertion(before, effective, after);
  const nextDraft = `${before}${joined.text}${after}`;
  const commitEnd = safeStart + joined.text.length;
  const delta = nextDraft.length - state.draft.length;

  let nextSelStart = caretStart;
  let nextSelEnd = caretEnd;
  if (typeof caretStart === 'number' && typeof caretEnd === 'number') {
    if (caretStart >= safeEnd) {
      nextSelStart = Math.max(0, Math.min(nextDraft.length, caretStart + delta));
      nextSelEnd = Math.max(0, Math.min(nextDraft.length, caretEnd + delta));
    } else if (caretStart > safeStart) {
      nextSelStart = commitEnd;
      nextSelEnd = commitEnd;
    }
  }

  return {
    state: {
      draft: nextDraft,
      anchorStart: commitEnd,
      anchorEnd: commitEnd,
      activeRawInterim: '',
      suppressedPrefix: '',
      suppressedWords: [],
      utteranceTouched: false,
      anchorExplicit: state.anchorExplicit,
      lastFinalizedNormalized: incoming,
    },
    selectionStart: nextSelStart,
    selectionEnd: nextSelEnd,
  };
}

/**
 * Called when the user clicks Stop: commits whatever unedited interim words are
 * already visible so the last 1–2 spoken words are never dropped.
 */
export function flushOnStop(state: LiveDictationState): LiveDictationState {
  const commitEnd = Math.max(0, Math.min(state.draft.length, state.anchorEnd));
  return {
    ...state,
    anchorStart: commitEnd,
    anchorEnd: commitEnd,
    activeRawInterim: '',
    suppressedPrefix: '',
    suppressedWords: [],
    utteranceTouched: false,
  };
}

/**
 * Called when the user clicks Cancel: drops only the unedited active interim
 * while preserving every word the user already typed, edited, or finalized.
 */
export function freezeOnCancel(state: LiveDictationState): LiveDictationState {
  if (state.anchorEnd > state.anchorStart && state.activeRawInterim.length > 0 && !state.utteranceTouched) {
    const safeStart = Math.max(0, Math.min(state.draft.length, state.anchorStart));
    const safeEnd = Math.max(safeStart, Math.min(state.draft.length, state.anchorEnd));
    const nextDraft = `${state.draft.slice(0, safeStart)}${state.draft.slice(safeEnd)}`;
    return {
      ...state,
      draft: nextDraft,
      anchorStart: safeStart,
      anchorEnd: safeStart,
      activeRawInterim: '',
      suppressedPrefix: '',
      suppressedWords: [],
      utteranceTouched: false,
    };
  }
  return flushOnStop(state);
}

/**
 * Downsamples Float32 mono audio samples from `inputSampleRate` (e.g. 48000)
 * to 16kHz 16-bit little-endian PCM bytes suitable for Gemini Live API.
 */
export function downsampleToPcm16(
  samples: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): Uint8Array {
  if (samples.length === 0 || inputSampleRate <= 0 || targetSampleRate <= 0) {
    return new Uint8Array(0);
  }

  let resampled: Float32Array;
  if (Math.round(inputSampleRate) === targetSampleRate) {
    resampled = samples;
  } else {
    const ratio = inputSampleRate / targetSampleRate;
    const outLength = Math.max(1, Math.floor(samples.length / ratio));
    resampled = new Float32Array(outLength);
    let offsetResult = 0;
    let offsetBuffer = 0;
    while (offsetResult < outLength) {
      const nextOffsetBuffer = Math.min(samples.length, Math.round((offsetResult + 1) * ratio));
      let accum = 0;
      let count = 0;
      for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
        accum += samples[i];
        count += 1;
      }
      resampled[offsetResult] = count > 0 ? accum / count : 0;
      offsetResult += 1;
      offsetBuffer = nextOffsetBuffer;
    }
  }

  const out = new Uint8Array(resampled.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < resampled.length; i++) {
    const clamped = Math.max(-1, Math.min(1, resampled[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(i * 2, int16, true);
  }
  return out;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}
