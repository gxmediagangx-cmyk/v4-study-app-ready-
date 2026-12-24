import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyFinalTranscript,
  applyInterimTranscript,
  applyUserEditToLiveDictation,
  createLiveDictationState,
  downsampleToPcm16,
  flushOnStop,
  freezeOnCancel,
  smartJoinInsertion,
} from './live-dictation-buffer.ts';

test('live interim grows and revises smoothly in-place without duplicating words', () => {
  let state = createLiveDictationState('');
  state = applyInterimTranscript(state, 'I').state;
  assert.equal(state.draft, 'I');

  state = applyInterimTranscript(state, 'I want to see').state;
  assert.equal(state.draft, 'I want to see');

  // ASR corrects "see" -> "study"
  state = applyInterimTranscript(state, 'I want to study').state;
  assert.equal(state.draft, 'I want to study');

  // Finalize utterance
  state = applyFinalTranscript(state, 'I want to study Physics').state;
  assert.equal(state.draft, 'I want to study Physics');
  assert.equal(state.activeRawInterim, '');
  assert.equal(state.anchorStart, state.anchorEnd);
});

test('deleting committed words while speaking the next sentence NEVER brings them back', () => {
  let state = createLiveDictationState('');
  state = applyFinalTranscript(state, 'I want to study Physics today').state;
  assert.equal(state.draft, 'I want to study Physics today');

  // User deletes "today"
  state = applyUserEditToLiveDictation(state, 'I want to study Physics');
  assert.equal(state.draft, 'I want to study Physics');

  // Model starts a brand-new sentence
  state = applyInterimTranscript(state, 'and then Math').state;
  assert.equal(state.draft, 'I want to study Physics and then Math');

  state = applyFinalTranscript(state, 'and then Math').state;
  assert.equal(state.draft, 'I want to study Physics and then Math');
  assert.ok(!state.draft.includes('today'));
});

test('deleting words inside an active live interim prevents deleted words from resurrecting on revision or final', () => {
  let state = createLiveDictationState('');
  state = applyInterimTranscript(state, 'I am studying Physics right now').state;
  assert.equal(state.draft, 'I am studying Physics right now');

  // User deletes "right now" BEFORE the utterance finishes
  state = applyUserEditToLiveDictation(state, 'I am studying Physics');
  assert.equal(state.draft, 'I am studying Physics');
  assert.equal(state.utteranceTouched, true);

  // Model revises same utterance and adds new words at the end
  state = applyInterimTranscript(state, 'I am studying Physics right now and Math').state;
  assert.equal(state.draft, 'I am studying Physics and Math');
  assert.ok(!state.draft.includes('right now'));

  // Model finalizes the entire utterance — deleted words MUST stay gone!
  state = applyFinalTranscript(state, 'I am studying Physics right now and Math').state;
  assert.equal(state.draft, 'I am studying Physics and Math');
  assert.ok(!state.draft.includes('right now'));
});

test('selecting all and clearing the box while mic is live keeps box empty until NEW words are spoken', () => {
  let state = createLiveDictationState('Old note.');
  state = applyInterimTranscript(state, 'testing one two').state;
  assert.equal(state.draft, 'Old note. testing one two');

  // User presses Ctrl+A, Backspace
  state = applyUserEditToLiveDictation(state, '');
  assert.equal(state.draft, '');

  // Same utterance keeps arriving
  state = applyInterimTranscript(state, 'testing one two').state;
  assert.equal(state.draft, '');

  // New words arrive after the cleared prefix
  state = applyInterimTranscript(state, 'testing one two hello coach').state;
  assert.equal(state.draft, 'hello coach');

  state = applyFinalTranscript(state, 'testing one two hello coach').state;
  assert.equal(state.draft, 'hello coach');
});

test('typing manually before or in the middle of live text preserves manual edits and shifts anchor', () => {
  let state = createLiveDictationState('Hello ');
  state = applyInterimTranscript(state, 'world').state;
  assert.equal(state.draft, 'Hello world');

  // User inserts "dear " before "world" (index 6)
  state = applyUserEditToLiveDictation(state, 'Hello dear world');
  assert.equal(state.draft, 'Hello dear world');
  assert.equal(state.anchorStart, 11);

  state = applyInterimTranscript(state, 'world today').state;
  assert.equal(state.draft, 'Hello dear world today');
});

test('Arabic + English mixed code-switching preserves spacing and never duplicates replays', () => {
  let state = createLiveDictationState('');
  state = applyFinalTranscript(state, 'كنت بذاكر Physics').state;
  assert.equal(state.draft, 'كنت بذاكر Physics');

  // Duplicate final replay is ignored
  state = applyFinalTranscript(state, 'كنت بذاكر Physics').state;
  assert.equal(state.draft, 'كنت بذاكر Physics');

  // Next Arabic utterance joins cleanly with one space
  state = applyFinalTranscript(state, 'وبعدين فتحت الموبايل؟').state;
  assert.equal(state.draft, 'كنت بذاكر Physics وبعدين فتحت الموبايل؟');

  // Punctuation does not receive a leading space
  const punct = smartJoinInsertion('Hello world', '?', '');
  assert.equal(punct.text, '?');
});

test('flushOnStop keeps visible interim words while freezeOnCancel drops only unedited interim', () => {
  let s1 = createLiveDictationState('Committed');
  s1 = applyInterimTranscript(s1, 'last words').state;
  s1 = flushOnStop(s1);
  assert.equal(s1.draft, 'Committed last words');

  let s2 = createLiveDictationState('Committed');
  s2 = applyInterimTranscript(s2, 'mistake words').state;
  s2 = freezeOnCancel(s2);
  assert.equal(s2.draft, 'Committed');

  // If user edited inside the interim, Cancel keeps their edited text!
  let s3 = createLiveDictationState('Committed');
  s3 = applyInterimTranscript(s3, 'keep this').state;
  s3 = applyUserEditToLiveDictation(s3, 'Committed kept');
  s3 = freezeOnCancel(s3);
  assert.equal(s3.draft, 'Committed kept');
});

test('downsampleToPcm16 produces valid 16kHz little-endian PCM16 bytes', () => {
  const input = new Float32Array(4800); // 100ms at 48kHz
  for (let i = 0; i < input.length; i++) {
    input[i] = Math.sin((2 * Math.PI * 440 * i) / 48000);
  }
  const pcm = downsampleToPcm16(input, 48000, 16000);
  assert.equal(pcm.byteLength, 1600 * 2); // 100ms at 16kHz, 2 bytes/sample
  const view = new DataView(pcm.buffer);
  let nonZero = 0;
  for (let i = 0; i < 1600; i++) {
    if (view.getInt16(i * 2, true) !== 0) nonZero += 1;
  }
  assert.ok(nonZero > 1000);
});

test('two consecutive deletions inside the same utterance keep BOTH deleted sections gone', () => {
  let state = createLiveDictationState('');
  state = applyInterimTranscript(state, 'I want to study').state;
  assert.equal(state.draft, 'I want to study');

  // First deletion: remove "study"
  state = applyUserEditToLiveDictation(state, 'I want to');
  state = applyInterimTranscript(state, 'I want to study math hard').state;
  assert.equal(state.draft, 'I want to math hard');

  // Second deletion inside the same utterance: remove "hard"
  state = applyUserEditToLiveDictation(state, 'I want to math');
  state = applyFinalTranscript(state, 'I want to study math hard today').state;
  assert.equal(state.draft, 'I want to math today');
  assert.ok(!state.draft.includes('study'));
  assert.ok(!state.draft.includes('hard'));
});

test('minor ASR re-spelling of already-deleted words does not resurrect them', () => {
  let state = createLiveDictationState('');
  state = applyInterimTranscript(state, 'I am studing physics now').state;
  // User deletes "now"
  state = applyUserEditToLiveDictation(state, 'I am studing physics');

  // ASR fixes "studing" -> "studying" while appending "tomorrow"
  state = applyInterimTranscript(state, 'I am studying physics now tomorrow').state;
  assert.equal(state.draft, 'I am studing physics tomorrow');

  // Final confirms the corrected spelling + new words
  state = applyFinalTranscript(state, 'I am studying physics now tomorrow').state;
  assert.equal(state.draft, 'I am studing physics tomorrow');
});

test('caret stays pinned at earlier manual edit position while new live words arrive at the end', () => {
  let state = createLiveDictationState('Note: ');
  state = applyInterimTranscript(state, 'first').state;
  assert.equal(state.draft, 'Note: first');

  // User clicks after "Note" (index 4) while new live words keep arriving
  const interimRes = applyInterimTranscript(state, 'first second third', 4, 4);
  state = interimRes.state;
  assert.equal(state.draft, 'Note: first second third');
  assert.equal(interimRes.selectionStart, 4);
  assert.equal(interimRes.selectionEnd, 4);

  const finalRes = applyFinalTranscript(state, 'first second third done', 4, 4);
  assert.equal(finalRes.state.draft, 'Note: first second third done');
  assert.equal(finalRes.selectionStart, 4);
  assert.equal(finalRes.selectionEnd, 4);
});

