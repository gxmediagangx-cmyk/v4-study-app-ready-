import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildClientClockContext,
  formatClockContextForPrompt,
  formatRecentAndAllTimeProgress,
  sanitizeClientClockContext,
} from './coach-clock-and-balance.ts';
import type { RuvoCodexSnapshot } from './daily-tracker.ts';

test('buildClientClockContext and sanitizeClientClockContext capture local time and late-night pacing', () => {
  const lateNight = new Date(2026, 11, 23, 22, 30, 0); // 10:30 PM local
  const ctx = buildClientClockContext(lateNight);
  assert.equal(ctx.dateKey, '2026-12-23');
  assert.equal(ctx.time24, '22:30');
  assert.equal(ctx.time12, '10:30 PM');
  assert.equal(ctx.period, 'late-night');
  assert.equal(ctx.hoursLeftToday, 1.5);

  const sanitized = sanitizeClientClockContext(ctx);
  assert.ok(sanitized);
  const prompt = formatClockContextForPrompt(sanitized);
  assert.ok(prompt.includes('10:30 PM'));
  assert.ok(prompt.includes('late at night'));
  assert.ok(prompt.includes('protect'));

  assert.equal(sanitizeClientClockContext({ dateKey: 'bad', time24: '99:99' }), null);
});

test('buildClientClockContext handles target bedtime including after-midnight bedtimes', () => {
  const evening = new Date(2026, 11, 23, 21, 0, 0); // 9:00 PM
  const beforeMidnightBed = buildClientClockContext(evening, '22:00');
  assert.equal(beforeMidnightBed.hoursUntilBedtime, 1);
  const nearBedPrompt = formatClockContextForPrompt(beforeMidnightBed);
  assert.ok(nearBedPrompt.includes('until target bedtime 10:00 PM'));
  assert.ok(nearBedPrompt.includes('protect'));

  const postMidnightBed = buildClientClockContext(evening, '00:30');
  assert.equal(postMidnightBed.hoursUntilBedtime, 3.5);
  const postMidnightPrompt = formatClockContextForPrompt(postMidnightBed);
  assert.ok(postMidnightPrompt.includes('~3.5h left until target bedtime 12:30 AM'));
});

test('formatRecentAndAllTimeProgress includes today schedule, prayer streak, and week-over-week delta', () => {
  const records = Array.from({ length: 14 }, (_, i) => {
    const day = 22 - i;
    const isLastWeek = i < 7;
    return {
      dateKey: `2026-12-${String(day).padStart(2, '0')}`,
      overallScore: isLastWeek ? 80 : 60,
      studyCompleted: isLastWeek ? 4 : 3,
      studyTotal: 5,
      prayersCompleted: isLastWeek ? 5 : 3,
      prayersTotal: 5,
      physicalDone: isLastWeek,
      videoDone: false,
      friendsTalkedDone: isLastWeek,
      friendsCalledDone: false,
    };
  });

  const snapshot = {
    activeDateKey: '2026-12-23',
    schedule: [
      {
        id: 'evt_1',
        title: 'Physics Tutoring',
        subject: 'Physics',
        recurrence: 'once',
        dateKey: '2026-12-23',
        dayOfWeek: 3,
        startTime: '17:00',
        endTime: '19:00',
        priority: 'high',
        notes: '',
        overrides: {},
      },
    ],
    overview: {
      summary: {
        overallScore: 78,
        studyCompleted: 3,
        studyTotal: 5,
        prayersCompleted: 4,
      },
      trend: {
        currentPrayerStreak: 7,
        longestPrayerStreak: 12,
      },
      prayers: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: false },
      physicalActivity: { completed: true, note: '' },
      reviewVideo: { completed: false, note: '' },
      socialConnections: {
        talkedFiveFriends: { completed: false, note: '', count: 2 },
        calledFriend: { completed: true, note: '' },
      },
    },
    history: {
      totalDays: 14,
      records,
    },
  } as unknown as RuvoCodexSnapshot;

  const text = formatRecentAndAllTimeProgress(snapshot, '2026-12-23');
  assert.ok(text.includes('Score: 78%'));
  assert.ok(text.includes('Prayers: 4/5'));
  assert.ok(text.includes('Movement: done'));
  assert.ok(text.includes("TODAY'S FIXED SCHEDULE (2026-12-23):"));
  assert.ok(text.includes('17:00–19:00: Physics Tutoring'));
  assert.ok(text.includes('Prayer streak: 7 days current (best: 12)'));
  assert.ok(text.includes('Week-over-week: last 7d avg 80% vs previous 7d avg 60% (+20 pts)'));
  assert.ok(text.includes('avg score: 70%'));
  assert.ok(text.includes('full 5/5 prayers: 7/14 days'));
});
