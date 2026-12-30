import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDoomArcDashOffset,
  computeDoomContinuousSweepAngle,
  computeDoomDisplayBreath,
  computeDoomElapsedRingRatio,
  computeDoomGlassGlintAngle,
  DOCTOR_DOOM_WATCH_STYLES,
  DOOM_SOVEREIGN_COLORS,
  DOOM_SOVEREIGN_VIEWPORTS,
  DOOM_SOVEREIGN_WATCH_ASSET,
  getDoomSovereignPalette,
  normalizeDoomWatchStyle,
} from './doctor-doom-fx.ts';

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(clean.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('Doctor Doom exposes three distinct watch styles with sovereign transparent cutout', () => {
  assert.equal(DOCTOR_DOOM_WATCH_STYLES.length, 3);
  assert.deepEqual(
    DOCTOR_DOOM_WATCH_STYLES.map((s) => s.id),
    ['chronometer', 'armor', 'sovereign']
  );
  assert.equal(DOOM_SOVEREIGN_WATCH_ASSET, '/assets/doom-sovereign-bezel.png');
  assert.equal(DOOM_SOVEREIGN_VIEWPORTS.imageWidth, 1096);
  assert.equal(DOOM_SOVEREIGN_VIEWPORTS.imageHeight, 1436);

  // Bays remain strictly non-overlapping below Doom's hood and above the bottom medallion
  assert.ok(DOOM_SOVEREIGN_VIEWPORTS.topBayYRange[0] >= 468);
  assert.ok(DOOM_SOVEREIGN_VIEWPORTS.topBayYRange[1] < DOOM_SOVEREIGN_VIEWPORTS.midBayYRange[0]);
  assert.ok(DOOM_SOVEREIGN_VIEWPORTS.midBayYRange[1] < DOOM_SOVEREIGN_VIEWPORTS.botBayYRange[0]);
  assert.ok(DOOM_SOVEREIGN_VIEWPORTS.botBayYRange[1] <= 764);

  // Dual concentric rings keep generous radial clearance and cover cleanly under bottom medallion mask
  const radialGap =
    DOOM_SOVEREIGN_VIEWPORTS.outerFocusRadius - DOOM_SOVEREIGN_VIEWPORTS.innerElapsedRadius;
  assert.ok(radialGap >= 24);
  assert.ok(
    DOOM_SOVEREIGN_VIEWPORTS.bottomMedallionMask.cy +
      DOOM_SOVEREIGN_VIEWPORTS.bottomMedallionMask.r >=
      DOOM_SOVEREIGN_VIEWPORTS.dialCenterY + DOOM_SOVEREIGN_VIEWPORTS.outerFocusRadius
  );
});

test('Doctor Doom sovereign palette meets high-contrast readability and plain-text status labels', () => {
  const running = getDoomSovereignPalette('running');
  const overtime = getDoomSovereignPalette('overtime');
  const paused = getDoomSovereignPalette('paused');
  const finished = getDoomSovereignPalette('finished');

  assert.ok(contrastRatio(running.stroke, DOOM_SOVEREIGN_COLORS.groove) >= 10);
  assert.ok(contrastRatio(running.core, DOOM_SOVEREIGN_COLORS.groove) >= 16);
  assert.ok(contrastRatio(overtime.stroke, DOOM_SOVEREIGN_COLORS.groove) >= 8.5);
  assert.ok(contrastRatio(DOOM_SOVEREIGN_COLORS.elapsed, DOOM_SOVEREIGN_COLORS.groove) >= 6.5);
  assert.ok(contrastRatio(DOOM_SOVEREIGN_COLORS.elapsedCore, DOOM_SOVEREIGN_COLORS.groove) >= 13);

  assert.equal(running.statusText, 'Active');
  assert.equal(paused.statusText, 'Paused');
  assert.equal(overtime.statusText, 'Over Target');
  assert.equal(finished.statusText, 'Goal Complete');
});

test('Doctor Doom watch style normalizer, dual-ring ratios, sweep angle, and glint stay bounded', () => {
  assert.equal(normalizeDoomWatchStyle('armor'), 'armor');
  assert.equal(normalizeDoomWatchStyle('sovereign'), 'sovereign');
  assert.equal(normalizeDoomWatchStyle('chronometer'), 'chronometer');
  assert.equal(normalizeDoomWatchStyle('unknown'), 'chronometer');

  assert.equal(computeDoomElapsedRingRatio(0, 60), 0);
  assert.equal(computeDoomElapsedRingRatio(30, 60), 0.5);
  assert.equal(computeDoomElapsedRingRatio(90, 60), 1);
  assert.equal(computeDoomElapsedRingRatio(1800, null), 0.5);
  assert.equal(computeDoomElapsedRingRatio(3600, null), 1);

  assert.equal(computeDoomContinuousSweepAngle(0), 0);
  assert.equal(computeDoomContinuousSweepAngle(15), 90);
  assert.equal(computeDoomContinuousSweepAngle(60), 0);

  assert.equal(computeDoomGlassGlintAngle(NaN, 10, 50, 50, -24), -24);
  const g1 = computeDoomGlassGlintAngle(900, 100, 400, 400, -24);
  const g2 = computeDoomGlassGlintAngle(50, 700, 400, 400, -24);
  assert.ok(g1 >= -42 && g1 <= -6 && g2 >= -42 && g2 <= -6 && g1 !== g2);

  for (const state of ['idle', 'running', 'paused', 'overtime', 'finished'] as const) {
    const b = computeDoomDisplayBreath(state, 1.5);
    assert.ok(b >= 0.75 && b <= 1.0);
  }

  assert.equal(computeDoomArcDashOffset(0, 500), 500);
  assert.equal(computeDoomArcDashOffset(0.5, 500), 250);
  assert.equal(computeDoomArcDashOffset(1.4, 500), 0);
  assert.equal(computeDoomArcDashOffset(-0.2, 500), 500);
});
