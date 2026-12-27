import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeArcDashOffset,
  computeBezelGlintAngle,
  computeContinuousSecondAngle,
  computePusherOffset,
  computeReactorGlowEnvelope,
  computeRingGlowGap,
  computeSubdialMinuteAngle,
  generateArcReactorSegments,
  generateRegularPolygonPoints,
  generateWatchGraduations,
  getIronManPalette,
  getIronManSuitVariant,
  IRON_MAN_MARK_7_ID,
  IRON_MAN_MARK_85_ID,
  IRON_MAN_RING_LAYOUTS,
  isIronManSurface,
  normalizeWatchStyle,
} from './iron-man-fx.ts';

test('Iron Man suit variant detection isolates Mark VII and Mark LXXXV strictly', () => {
  assert.equal(getIronManSuitVariant(IRON_MAN_MARK_7_ID), 'mark-7');
  assert.equal(getIronManSuitVariant(IRON_MAN_MARK_85_ID), 'mark-85');
  assert.equal(getIronManSuitVariant('obsidian-blue'), null);
  assert.equal(getIronManSuitVariant('doctor-doom'), null);
  assert.equal(getIronManSuitVariant(null), null);
  assert.equal(isIronManSurface(IRON_MAN_MARK_7_ID), true);
  assert.equal(isIronManSurface(IRON_MAN_MARK_85_ID), true);
  assert.equal(isIronManSurface('cloud-white'), false);

  assert.equal(getIronManPalette('mark-7').reactorSegmentCount, 10);
  assert.equal(getIronManPalette('mark-85').reactorSegmentCount, 12);
});

test('normalizeWatchStyle supports all 3 realistic styles with safe fallback', () => {
  assert.equal(normalizeWatchStyle('arc-reactor'), 'arc-reactor');
  assert.equal(normalizeWatchStyle('mechanical'), 'mechanical');
  assert.equal(normalizeWatchStyle('glass-hud'), 'glass-hud');
  assert.equal(normalizeWatchStyle('invalid'), 'arc-reactor');
  assert.equal(normalizeWatchStyle(null), 'arc-reactor');
});

test('generateWatchGraduations emits exact 300-tick precision layout', () => {
  const ticks = generateWatchGraduations(300, 200, 174);
  assert.equal(ticks.length, 300);
  assert.equal(ticks.filter((t) => t.isCardinal).length, 4);
  assert.equal(ticks.filter((t) => t.isFiveSecond).length, 12);
  assert.equal(ticks.filter((t) => t.isSecond).length, 60);
  assert.ok(ticks.every((t) => Number.isFinite(t.x1) && Number.isFinite(t.y2)));
});

test('generateArcReactorSegments and hexagon polygon emit valid SVG geometry', () => {
  const mark7Segs = generateArcReactorSegments(10, 84, 114, 5.2, 200);
  assert.equal(mark7Segs.length, 10);
  assert.ok(mark7Segs.every((s) => s.path.startsWith('M ') && s.path.endsWith(' Z')));

  const mark85Segs = generateArcReactorSegments(12, 86, 114, 4.4, 200);
  assert.equal(mark85Segs.length, 12);

  const hex = generateRegularPolygonPoints(6, 122, 200, 0);
  assert.equal(hex.split(' ').length, 6);
});

test('sweep angles, bezel glint, pusher travel, glow envelope, and dash offsets stay bounded', () => {
  assert.equal(computeContinuousSecondAngle(0), 0);
  assert.equal(computeContinuousSecondAngle(15), 90);
  assert.equal(computeContinuousSecondAngle(30.5), 183);
  assert.equal(computeContinuousSecondAngle(60), 0);

  assert.equal(computeSubdialMinuteAngle(0, 1800), 0);
  assert.equal(computeSubdialMinuteAngle(900, 1800), 180);
  assert.equal(computeSubdialMinuteAngle(3600, 1800), 360);
  assert.equal(computeSubdialMinuteAngle(900, null), 90);

  assert.equal(computeBezelGlintAngle(100, 100, 100, 100, -34), -34);
  assert.equal(computeBezelGlintAngle(200, 100, 100, 100, -34), 0);

  assert.equal(computePusherOffset(false, 4.5), 0);
  assert.equal(computePusherOffset(true, 4.5), 4.5);

  for (const state of ['idle', 'running', 'paused', 'overtime', 'saved', 'finished'] as const) {
    const glow = computeReactorGlowEnvelope(state, 1.25);
    assert.ok(glow >= 0.15 && glow <= 1.0, `glow ${glow} out of bounds for ${state}`);
  }

  assert.equal(computeArcDashOffset(0, 1000), 1000);
  assert.equal(computeArcDashOffset(0.5, 1000), 500);
  assert.equal(computeArcDashOffset(1, 1000), 0);
  assert.equal(computeArcDashOffset(1.8, 1000), 0);
});

test('dual Focus and Elapsed ring glow halos have positive separation on both dials', () => {
  const arcGap = computeRingGlowGap(IRON_MAN_RING_LAYOUTS.arcReactor);
  const mechGap = computeRingGlowGap(IRON_MAN_RING_LAYOUTS.mechanical);
  assert.ok(arcGap > 0, `Expected positive Arc Reactor glow gap, got ${arcGap}`);
  assert.ok(mechGap > 0, `Expected positive Mechanical glow gap, got ${mechGap}`);
  assert.ok(IRON_MAN_RING_LAYOUTS.arcReactor.outerGlowWidth > IRON_MAN_RING_LAYOUTS.arcReactor.outerArcWidth);
  assert.ok(IRON_MAN_RING_LAYOUTS.mechanical.outerGlowWidth > IRON_MAN_RING_LAYOUTS.mechanical.outerArcWidth);
  assert.ok(IRON_MAN_RING_LAYOUTS.arcReactor.outerSpecularWidth > 0);
  assert.ok(IRON_MAN_RING_LAYOUTS.mechanical.outerSpecularWidth > 0);
});

