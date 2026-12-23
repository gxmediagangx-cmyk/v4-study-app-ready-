import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildQuickIntentInstruction,
  getQuickSendChips,
  getQuickSendHeader,
  sanitizeCoachQuickIntent,
} from './coach-voice-intent.ts';

test('sanitizeCoachQuickIntent accepts only known quick-send intents', () => {
  assert.equal(sanitizeCoachQuickIntent('plan-today'), 'plan-today');
  assert.equal(sanitizeCoachQuickIntent('to-task'), 'to-task');
  assert.equal(sanitizeCoachQuickIntent('to-mistake'), 'to-mistake');
  assert.equal(sanitizeCoachQuickIntent('delete-all'), null);
  assert.equal(sanitizeCoachQuickIntent(undefined), null);
});

test('buildQuickIntentInstruction produces clean server-side guidance per intent', () => {
  assert.ok(buildQuickIntentInstruction('plan-today').includes('what stays today'));
  assert.ok(buildQuickIntentInstruction('to-task').includes('add_study_task'));
  assert.ok(buildQuickIntentInstruction('to-mistake').includes('exam-strategy'));
  assert.equal(buildQuickIntentInstruction(null), '');
});

test('getQuickSendChips and header localize cleanly for EN, AR, and Both', () => {
  assert.equal(getQuickSendHeader('en'), 'Quick send:');
  assert.equal(getQuickSendHeader('ar'), 'إرسال سريع:');
  assert.ok(getQuickSendHeader('both').includes('إرسال سريع'));

  const arChips = getQuickSendChips('ar');
  assert.equal(arChips.length, 3);
  assert.ok(arChips.some((c) => c.label.includes('النهارده')));
  assert.ok(arChips.every((c) => !/[a-zA-Z]/.test(c.label)));
});
