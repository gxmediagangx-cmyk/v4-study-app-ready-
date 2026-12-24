import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampUtf8Bytes,
  getUtf8ByteLength,
  LIMITS,
  sanitizeDayNote,
} from './tracker-shared.ts';
import { archiveAndResetDay, createInitialDailyState, sanitizeDailyState } from './tracker-core.ts';

test('getUtf8ByteLength matches TextEncoder for English, Arabic, mixed, and emojis', () => {
  const samples = [
    '',
    'Hello world!',
    'النهارده ذاكرت فيزياء وحليت ٣٠ سؤال',
    'Started Physics at 5pm بس كنت تعبان شوية 🔥🚀',
  ];
  const encoder = new TextEncoder();
  for (const s of samples) {
    assert.equal(getUtf8ByteLength(s), encoder.encode(s).length);
  }
});

test('clampUtf8Bytes never splits surrogate pairs or exceeds byte budget', () => {
  const emoji = '🔥'; // 4 UTF-8 bytes
  assert.equal(clampUtf8Bytes(`${emoji}${emoji}${emoji}`, 10), `${emoji}${emoji}`);
  assert.equal(getUtf8ByteLength(clampUtf8Bytes(`${emoji}${emoji}${emoji}`, 10)), 8);

  const arabic = 'مذاكرة '; // 2 bytes per Arabic char + 1 byte space = 13 bytes
  const clamped = clampUtf8Bytes(arabic.repeat(20), 50);
  assert.ok(getUtf8ByteLength(clamped) <= 50);
  // Must remain valid UTF-8 round-trip
  assert.equal(Buffer.from(clamped, 'utf8').toString('utf8'), clamped);
});

test('sanitizeDayNote keeps long English/Arabic yap notes and stays under Firestore 40000-byte rule', () => {
  const longMixed = 'النهارده كان يوم طويل جداً وذاكرت Physics & Math. '.repeat(600);
  const cleaned = sanitizeDayNote(longMixed);
  assert.ok(cleaned.length > 5000, 'Should preserve long notes well past old 1500-char limit');
  assert.ok(cleaned.length <= LIMITS.MAX_DAY_NOTE_LEN);
  assert.ok(getUtf8ByteLength(cleaned) <= LIMITS.MAX_DAY_NOTE_BYTES);
  assert.ok(getUtf8ByteLength(cleaned) <= 40000);
});

test('sanitizeDayNote handles CRLF normalization and archives intact into DailyRecord', () => {
  const note = 'Morning check-in\r\n[2:30 PM] ذاكرت كيمياء ساعة كاملة\r\nFelt focused';
  const state = createInitialDailyState(new Date('2026-12-24T12:00:00Z'));
  state.dayNote = note;

  const clean = sanitizeDailyState(state);
  assert.equal(clean.dayNote, note.replace(/\r\n?/g, '\n'));

  const { archivedRecord } = archiveAndResetDay(clean, {
    now: new Date('2026-12-24T23:00:00Z'),
  });
  assert.equal(archivedRecord.dayNote, clean.dayNote);
});

test('pure Arabic note exceeding 39000 UTF-8 bytes is trimmed cleanly without breaking rules', () => {
  const hugeArabic = 'أ'.repeat(25000); // 50,000 bytes
  const cleaned = sanitizeDayNote(hugeArabic);
  assert.equal(cleaned.length, 19500);
  assert.equal(getUtf8ByteLength(cleaned), 39000);
});
