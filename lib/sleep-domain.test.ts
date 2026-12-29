import assert from 'node:assert/strict';
import test from 'node:test';
import { formatTime12h } from './tracker-shared.ts';
import {
  computeSleepAnalytics,
  computeSleepMetrics,
  computeWakeTargetStatus,
  DEFAULT_SLEEP_GOAL_MINUTES,
  formatSleepDuration,
  isWakeUpInTargetWindow,
  sanitizeSleepEntry,
  sanitizeSleepGoalMinutes,
  buildSleepDayPoint,
} from './sleep-domain.ts';

test('computeSleepMetrics calculates exact cross-midnight and after-midnight durations with zero errors', () => {
  // Normal overnight: 23:30 (Dec 27) -> 06:30 (Dec 28) = 7h 00m
  const overnight = computeSleepMetrics(
    { bedtime: '23:30', wakeTime: '06:30', note: '' },
    '2026-12-28'
  );
  assert.equal(overnight.durationMinutes, 420);
  assert.equal(overnight.durationLabel, '7h 00m');
  assert.equal(overnight.bedtimeDayOffset, 'prev');
  assert.equal(overnight.warning, null);
  assert.equal(overnight.wakeTarget.hit, true);
  assert.match(overnight.resolvedWindowLabel, /Sun, Dec 27 · 11:30 PM → Mon, Dec 28 · 6:30 AM/);

  // After midnight: 01:15 (Dec 28) -> 06:45 (Dec 28) = 5h 30m (NOT 29h 30m)
  const afterMidnight = computeSleepMetrics(
    { bedtime: '01:15', wakeTime: '06:45', note: '' },
    '2026-12-28'
  );
  assert.equal(afterMidnight.durationMinutes, 330);
  assert.equal(afterMidnight.durationLabel, '5h 30m');
  assert.equal(afterMidnight.bedtimeDayOffset, 'same');
  assert.equal(afterMidnight.warning, null);
  assert.match(afterMidnight.resolvedWindowLabel, /Mon, Dec 28 · 1:15 AM → Mon, Dec 28 · 6:45 AM/);

  // Exact midnight bedtime
  const midnight = computeSleepMetrics(
    { bedtime: '00:00', wakeTime: '07:00', note: '' },
    '2026-12-28'
  );
  assert.equal(midnight.durationMinutes, 420);
  assert.equal(midnight.wakeTarget.hit, true);

  // Long overnight sleep across month boundary
  const longSleep = computeSleepMetrics(
    { bedtime: '22:00', wakeTime: '11:30', note: '' },
    '2027-01-01'
  );
  assert.equal(longSleep.durationMinutes, 810);
  assert.equal(longSleep.durationLabel, '13h 30m');
  assert.equal(longSleep.bedtimeDayOffset, 'prev');
  assert.match(longSleep.resolvedWindowLabel, /Thu, Dec 31 · 10:00 PM → Fri, Jan 1 · 11:30 AM/);
});

test('computeSleepMetrics flags identical times, very short, very long, and missing bedtime safely', () => {
  const same = computeSleepMetrics({ bedtime: '07:00', wakeTime: '07:00', note: '' }, '2026-12-28');
  assert.equal(same.durationMinutes, null);
  assert.equal(same.warning, 'same-time');

  const short = computeSleepMetrics({ bedtime: '05:30', wakeTime: '06:45', note: '' }, '2026-12-28');
  assert.equal(short.durationMinutes, 75);
  assert.equal(short.warning, 'very-short');

  const tooLong = computeSleepMetrics({ bedtime: '14:00', wakeTime: '06:00', note: '' }, '2026-12-28');
  assert.equal(tooLong.durationMinutes, 960);
  assert.equal(tooLong.warning, 'very-long');

  // Wake time alone still evaluates 5-7 AM target with zero NaN
  const wakeOnly = computeSleepMetrics({ bedtime: '', wakeTime: '06:15', note: '' }, '2026-12-28');
  assert.equal(wakeOnly.durationMinutes, null);
  assert.equal(wakeOnly.durationLabel, '');
  assert.equal(wakeOnly.warning, null);
  assert.equal(wakeOnly.wakeTarget.hit, true);
});

test('isWakeUpInTargetWindow enforces exact 05:00 to 07:00 AM inclusive boundary', () => {
  assert.equal(isWakeUpInTargetWindow('04:59'), false);
  assert.equal(isWakeUpInTargetWindow('05:00'), true);
  assert.equal(isWakeUpInTargetWindow('06:30'), true);
  assert.equal(isWakeUpInTargetWindow('07:00'), true);
  assert.equal(isWakeUpInTargetWindow('07:01'), false);
  assert.equal(isWakeUpInTargetWindow(''), false);

  assert.equal(computeWakeTargetStatus('04:30').status, 'early');
  assert.equal(computeWakeTargetStatus('04:30').deltaMinutes, -30);
  assert.equal(computeWakeTargetStatus('07:12').status, 'late');
  assert.equal(computeWakeTargetStatus('07:12').deltaMinutes, 12);
});

test('computeSleepAnalytics averages cross-midnight bedtimes cleanly and tracks wake streaks', () => {
  const points = [
    buildSleepDayPoint({
      id: '1',
      dateKey: '2026-12-25',
      dayLabel: 'Dec 25',
      sleep: { bedtime: '23:30', wakeTime: '06:30', note: '' }, // 420m, hit
      isLiveToday: false,
    }),
    buildSleepDayPoint({
      id: '2',
      dateKey: '2026-12-26',
      dayLabel: 'Dec 26',
      sleep: { bedtime: '00:30', wakeTime: '08:00', note: '' }, // 450m, miss
      isLiveToday: false,
    }),
    buildSleepDayPoint({
      id: '3',
      dateKey: '2026-12-27',
      dayLabel: 'Dec 27',
      sleep: { bedtime: '23:30', wakeTime: '06:00', note: '' }, // 390m, hit
      isLiveToday: false,
    }),
    buildSleepDayPoint({
      id: '4',
      dateKey: '2026-12-28',
      dayLabel: 'Dec 28',
      sleep: { bedtime: '00:30', wakeTime: '07:00', note: '' }, // 390m, hit
      isLiveToday: true,
    }),
  ];

  const stats = computeSleepAnalytics(points, DEFAULT_SLEEP_GOAL_MINUTES);
  assert.equal(stats.daysWithDuration, 4);
  assert.equal(stats.avgDurationMinutes, 413); // (420+450+390+390)/4 = 412.5 -> 413
  assert.equal(stats.goalMetCount, 2);
  assert.equal(stats.goalMetRatePct, 50);
  // Circular bedtime mean of 23:30, 00:30, 23:30, 00:30 MUST be 00:00 (not 12:00!)
  assert.equal(stats.avgBedtimeHHMM, '00:00');
  assert.equal(stats.earliestWakeHHMM, '06:00');
  assert.equal(stats.latestWakeHHMM, '08:00');
  assert.equal(stats.wakeTargetHitCount, 3);
  assert.equal(stats.wakeTargetRatePct, 75);
  assert.equal(stats.currentWakeStreak, 2);
  assert.equal(stats.longestWakeStreak, 2);
});

test('sanitizers and formatters clamp goals and strip invalid times', () => {
  assert.equal(sanitizeSleepGoalMinutes(undefined), 420);
  assert.equal(sanitizeSleepGoalMinutes(120), 240);
  assert.equal(sanitizeSleepGoalMinutes(999), 720);
  assert.equal(sanitizeSleepGoalMinutes(450), 450);

  assert.equal(sanitizeSleepEntry({ bedtime: '', wakeTime: '', note: '   ' }), undefined);
  assert.equal(sanitizeSleepEntry({ bedtime: '25:99', wakeTime: '06:30', note: 'ok' })?.bedtime, '');
  assert.equal(formatTime12h('00:05'), '12:05 AM');
  assert.equal(formatTime12h('12:00'), '12:00 PM');
  assert.equal(formatSleepDuration(45), '45m');
});
