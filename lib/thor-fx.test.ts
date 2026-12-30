import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeThorArcDashOffset,
  computeThorCloudIllumination,
  computeThorContinuousSweepAngle,
  computeThorCrystalGlintAngle,
  computeThorElapsedRingRatio,
  computeThorLeaderReveal,
  computeThorLightningAlpha,
  computeThorSapphireBreath,
  computeThorTremorOffset,
  generateThorLightningBolt,
  getThorStatusPalette,
  isThorSurface,
  normalizeThorWatchStyle,
  THOR_COLORS,
  THOR_THEME_ID,
  THOR_WATCH_STYLES,
  THOR_WATCH_WINDOWS,
} from './thor-fx.ts';

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(clean.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const [hi, lo] = [relativeLuminance(hexA), relativeLuminance(hexB)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

test('isThorSurface recognizes only thor-stormbreaker theme id', () => {
  assert.equal(isThorSurface(THOR_THEME_ID), true);
  assert.equal(isThorSurface('doctor-doom'), false);
  assert.equal(isThorSurface('iron-man-mark-85'), false);
  assert.equal(isThorSurface(null), false);
});

test('Thor watch styles and exact 3D recessed window anchors stay calibrated', () => {
  assert.equal(THOR_WATCH_STYLES.length, 2);
  assert.equal(normalizeThorWatchStyle('chronometer'), 'chronometer');
  assert.equal(normalizeThorWatchStyle('asgardian'), 'asgardian');
  assert.equal(normalizeThorWatchStyle('unknown'), 'asgardian');
  assert.equal(normalizeThorWatchStyle(null), 'asgardian');

  assert.equal(THOR_WATCH_WINDOWS.imageWidth, 1080);
  assert.equal(THOR_WATCH_WINDOWS.imageHeight, 1080);
  assert.ok(THOR_WATCH_WINDOWS.topLabelCenterYPct < THOR_WATCH_WINDOWS.mainClockCenterYPct);
  assert.ok(THOR_WATCH_WINDOWS.mainClockCenterYPct < THOR_WATCH_WINDOWS.elapsedCenterYPct);
  assert.ok(THOR_WATCH_WINDOWS.axisXPct > 45 && THOR_WATCH_WINDOWS.axisXPct < 54);
  assert.ok(THOR_WATCH_WINDOWS.innerElapsedRadius < THOR_WATCH_WINDOWS.outerFocusRadius);
  assert.ok(THOR_WATCH_WINDOWS.outerFocusRadius < THOR_WATCH_WINDOWS.crystalRadius);
  assert.ok(
    THOR_WATCH_WINDOWS.outerFocusRadius - THOR_WATCH_WINDOWS.innerElapsedRadius >= 24,
    'Focus and Elapsed rings must maintain clean dark radial separation'
  );
  assert.ok(
    THOR_WATCH_WINDOWS.mjolnirMaskY + THOR_WATCH_WINDOWS.mjolnirMaskRadius >=
      THOR_WATCH_WINDOWS.crystalCenterY + THOR_WATCH_WINDOWS.outerFocusRadius,
    'Mjolnir mask must fully conceal the bottom of the outer Focus arc'
  );

  // Arc & continuous sweep math
  const circ = 2 * Math.PI * THOR_WATCH_WINDOWS.outerFocusRadius;
  assert.equal(computeThorArcDashOffset(0, circ), Number(circ.toFixed(3)));
  assert.equal(computeThorArcDashOffset(1, circ), 0);
  assert.equal(computeThorArcDashOffset(1.4, circ), 0);
  assert.equal(computeThorArcDashOffset(-0.2, circ), Number(circ.toFixed(3)));
  assert.equal(computeThorArcDashOffset(NaN, circ), Number(circ.toFixed(3)));
  assert.equal(computeThorContinuousSweepAngle(0), 0);
  assert.equal(computeThorContinuousSweepAngle(15), 90);
  assert.equal(computeThorContinuousSweepAngle(60), 0);
  assert.equal(computeThorContinuousSweepAngle(-15), 270);
  assert.equal(computeThorContinuousSweepAngle(NaN), 0);
});

test('Thor status palette exposes accessible contrast and explicit plain-text states', () => {
  const running = getThorStatusPalette('running');
  const paused = getThorStatusPalette('paused');
  const overtime = getThorStatusPalette('overtime');
  const finished = getThorStatusPalette('finished');

  assert.ok(contrastRatio(running.label, THOR_COLORS.dialObsidian) >= 12);
  assert.ok(contrastRatio(paused.label, THOR_COLORS.dialObsidian) >= 12);
  assert.ok(contrastRatio(overtime.label, THOR_COLORS.dialObsidian) >= 12);
  assert.ok(contrastRatio(finished.label, THOR_COLORS.dialObsidian) >= 12);

  // Verify Focus (Stormbreaker Cyan) & Elapsed (Solar Forge Orange) contrast on dial groove
  assert.ok(contrastRatio(running.stroke, THOR_COLORS.dialGroove) >= 9);
  assert.ok(contrastRatio(running.core, THOR_COLORS.dialGroove) >= 16);
  assert.ok(contrastRatio(THOR_COLORS.elapsed, THOR_COLORS.dialGroove) >= 6.5);
  assert.ok(contrastRatio(THOR_COLORS.elapsedCore, THOR_COLORS.dialGroove) >= 13);

  assert.equal(running.statusText, 'Active');
  assert.equal(paused.statusText, 'Paused');
  assert.equal(overtime.statusText, 'Over Target');
  assert.equal(finished.statusText, 'Goal Complete');
});

test('Thor stepped-leader lightning, cloud illumination, and tremor physics stay bounded', () => {
  let seed = 109;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const segments = generateThorLightningBolt(40, 10, 160, 420, {
    generations: 4,
    branchChance: 0.9,
    baseWidth: 1.9,
    rng,
  });
  assert.ok(segments.length >= 2);
  assert.equal(segments[0].depth, 0);
  assert.ok(segments.some((s) => s.depth === 1));

  assert.equal(computeThorLeaderReveal(0, 0.08), 0);
  assert.equal(computeThorLeaderReveal(0.08, 0.08), 1);

  for (const t of [-0.2, 0, 0.04, 0.1, 0.18, 0.27, 0.6, 1, 1.4]) {
    const a = computeThorLightningAlpha(t);
    const c = computeThorCloudIllumination(t);
    assert.ok(a >= 0 && a <= 1);
    assert.ok(c >= 0 && c <= 1);
  }
  assert.equal(computeThorLightningAlpha(0), 0);
  assert.equal(computeThorLightningAlpha(1), 0);
  assert.equal(computeThorCloudIllumination(0), 0);
  assert.equal(computeThorCloudIllumination(1), 0);

  assert.deepEqual(computeThorTremorOffset(0, 0.24, 2), { x: 0, y: 0 });
  assert.deepEqual(computeThorTremorOffset(0.24, 0.24, 2), { x: 0, y: 0 });
  assert.deepEqual(computeThorTremorOffset(-0.1, 0.24, 2), { x: 0, y: 0 });
  const mid = computeThorTremorOffset(0.06, 0.24, 2);
  assert.ok(Math.abs(mid.x) <= 2 && Math.abs(mid.y) <= 2);
  assert.ok(mid.x !== 0 || mid.y !== 0);

  assert.equal(computeThorCrystalGlintAngle(NaN, 100, 50, 50, -32), -32);
  const g1 = computeThorCrystalGlintAngle(400, 120, 200, 200, -32);
  const g2 = computeThorCrystalGlintAngle(20, 320, 200, 200, -32);
  assert.ok(g1 >= -54 && g1 <= -10 && g2 >= -54 && g2 <= -10 && g1 !== g2);

  for (const state of ['idle', 'running', 'paused', 'overtime', 'saved', 'finished'] as const) {
    const b = computeThorSapphireBreath(state, 1.25);
    assert.ok(b >= 0.3 && b <= 1);
  }

  assert.equal(computeThorElapsedRingRatio(0, 60), 0);
  assert.equal(computeThorElapsedRingRatio(30, 60), 0.5);
  assert.equal(computeThorElapsedRingRatio(76, 60), 1);
  assert.equal(computeThorElapsedRingRatio(1800, null), 0.5);
  assert.equal(computeThorElapsedRingRatio(3600, null), 1);
});
