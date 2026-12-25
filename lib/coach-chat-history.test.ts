import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildThreadFromMessages,
  compactCoachChatThreadForCloud,
  deriveCoachThreadTitle,
  mergeCoachChatThreads,
  sanitizeCoachChatThread,
  upsertCoachChatThread,
} from './coach-chat-history.ts';

test('deriveCoachThreadTitle picks first user message and preserves Arabic + English cleanly', () => {
  const title = deriveCoachThreadTitle([
    {
      id: 'u1',
      role: 'user',
      text: 'إيه أكتر غلطة بتتكرر معايا in Physics?\nAnd what do I do tonight?',
      createdAtMs: 1000,
    },
    {
      id: 'a1',
      role: 'assistant',
      text: 'Here is what repeats...',
      createdAtMs: 2000,
    },
  ]);
  assert.equal(title, 'إيه أكتر غلطة بتتكرر معايا in Physics? And what do I do tonight?');
});

test('sanitizeCoachChatThread drops empty threads and enforces safe defaults', () => {
  assert.equal(
    sanitizeCoachChatThread({ id: 'mct_1', workspace: 'chat', messages: [] }),
    null
  );

  const thread = sanitizeCoachChatThread({
    id: 'mct_valid_1',
    workspace: 'chat',
    messages: [
      { id: 'u1', role: 'user', text: 'Plan tonight', createdAtMs: 1000 },
      { id: 'a1', role: 'assistant', text: 'Start 25m block', createdAtMs: 2000 },
    ],
  });
  assert.ok(thread);
  assert.equal(thread.id, 'mct_valid_1');
  assert.equal(thread.title, 'Plan tonight');
  assert.equal(thread.messageCount, 2);
  assert.equal(thread.createdAtMs, 1000);
  assert.equal(thread.updatedAtMs, 2000);
});

test('mergeCoachChatThreads combines messages across devices without losing replies or action states', () => {
  const cloud = [
    buildThreadFromMessages({
      id: 'mct_1',
      workspace: 'chat',
      messages: [
        { id: 'u1', role: 'user', text: 'Help me start', createdAtMs: 1000 },
        {
          id: 'a1',
          role: 'assistant',
          text: 'Step 1',
          createdAtMs: 2000,
          actions: [
            {
              id: 'act1',
              kind: 'add_study_task',
              title: 'Do 25m Math',
              summary: 'Add a 25m focused math block',
              applied: false,
            },
          ],
        },
      ],
    })!,
  ];

  const local = [
    buildThreadFromMessages({
      id: 'mct_1',
      workspace: 'chat',
      messages: [
        { id: 'u1', role: 'user', text: 'Help me start', createdAtMs: 1000 },
        {
          id: 'a1',
          role: 'assistant',
          text: 'Step 1',
          createdAtMs: 2000,
          actions: [
            {
              id: 'act1',
              kind: 'add_study_task',
              title: 'Do 25m Math',
              summary: 'Add a 25m focused math block',
              applied: true,
            },
          ],
        },
        { id: 'u2', role: 'user', text: 'Done, what next?', createdAtMs: 3000 },
      ],
    })!,
    buildThreadFromMessages({
      id: 'mct_local_only',
      workspace: 'problem-solver',
      messages: [{ id: 'u3', role: 'user', text: 'Should I skip notes?', createdAtMs: 4000 }],
    })!,
  ];

  const merged = mergeCoachChatThreads(local, cloud);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'mct_local_only');
  assert.equal(merged[1].id, 'mct_1');
  assert.equal(merged[1].messages.length, 3);
  assert.equal(merged[1].messages[1].actions?.[0].applied, true);
});

test('upsertCoachChatThread caps threads per workspace and keeps newest first', () => {
  let list = [] as ReturnType<typeof upsertCoachChatThread>;
  for (let i = 1; i <= 35; i++) {
    const t = buildThreadFromMessages({
      id: `mct_${i}`,
      workspace: 'chat',
      messages: [{ id: `u_${i}`, role: 'user', text: `Msg ${i}`, createdAtMs: i * 1000 }],
    })!;
    list = upsertCoachChatThread(list, t);
  }
  assert.equal(list.length, 30);
  assert.equal(list[0].id, 'mct_35');
});

test('compactCoachChatThreadForCloud strips oversized agentSteps when needed', () => {
  const bigThread = buildThreadFromMessages({
    id: 'mct_big',
    workspace: 'chat',
    messages: [
      { id: 'u1', role: 'user', text: 'Analyze all', createdAtMs: 1000 },
      {
        id: 'a1',
        role: 'assistant',
        text: 'Done',
        createdAtMs: 2000,
        agentSteps: Array.from({ length: 15 }, (_, idx) => ({
          id: `s_${idx}`,
          kind: 'thinking' as const,
          label: `Step ${idx}`,
          detail: 'x'.repeat(250),
          status: 'done' as const,
          startedAtMs: 1000 + idx,
        })),
      },
    ],
  })!;

  const compacted = compactCoachChatThreadForCloud(bigThread, 1200);
  assert.equal(compacted.messages.length, 2);
  assert.equal(compacted.messages[1].agentSteps, undefined);
});
