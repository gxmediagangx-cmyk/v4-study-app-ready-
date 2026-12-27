/**
 * Pure horology, geometry, lighting, and palette math for the Iron Man
 * Avengers movie suit themes (Mark VII & Mark LXXXV) and 3 realistic watches.
 * Zero DOM/browser imports so it is fully unit-testable under `node:test`.
 */

export const IRON_MAN_MARK_7_ID = 'iron-man-mark-7' as const;
export const IRON_MAN_MARK_85_ID = 'iron-man-mark-85' as const;

export type IronManThemeId = typeof IRON_MAN_MARK_7_ID | typeof IRON_MAN_MARK_85_ID;
export type IronManSuitVariant = 'mark-7' | 'mark-85';
export type IronManWatchStyle = 'arc-reactor' | 'mechanical' | 'glass-hud';
export type WatchVisualState = 'idle' | 'running' | 'paused' | 'overtime' | 'saved' | 'finished';

export const IRON_MAN_STORAGE_KEYS = {
  WATCH_STYLE: 'ruvo_iron_man_watch_style_v1',
  SOUND_ENABLED: 'ruvo_iron_man_sound_v1',
} as const;

export interface IronManWatchStyleOption {
  id: IronManWatchStyle;
  label: string;
  hint: string;
}

export const IRON_MAN_WATCH_STYLES: readonly IronManWatchStyleOption[] = [
  {
    id: 'arc-reactor',
    label: 'Arc Reactor',
    hint: 'Machined bezel with stator coils & glowing optical core',
  },
  {
    id: 'mechanical',
    label: 'Mechanical',
    hint: 'Luxury chronograph with crown, pushers & 6 o’clock sub-dial',
  },
  {
    id: 'glass-hud',
    label: 'Glass HUD',
    hint: 'Ultra-thin optical reticle rings with split markers',
  },
];

export interface IronManSuitPalette {
  id: IronManThemeId;
  variant: IronManSuitVariant;
  displayName: string;
  filmLabel: string;
  canvas: string;
  card: string;
  text: string;
  armorCrimson: string;
  armorCrimsonDeep: string;
  armorGold: string;
  armorGoldBright: string;
  armorGoldMuted: string;
  arcCyan: string;
  arcCore: string;
  steelDark: string;
  steelMid: string;
  steelLight: string;
  pausedAmber: string;
  doneEmerald: string;
  ringFocusedRunning: string;
  ringFocusedRunningCore: string;
  ringFocusedPaused: string;
  ringFocusedPausedCore: string;
  ringFocusedFinished: string;
  ringFocusedFinishedCore: string;
  ringFocusedIdle: string;
  ringFocusedIdleCore: string;
  ringElapsed: string;
  ringElapsedCore: string;
  ringOuterTrack: string;
  ringInnerTrack: string;
  bezelGradientStops: readonly [string, string, string, string, string];
  reactorSegmentCount: number;
}

export const MARK_7_PALETTE: IronManSuitPalette = {
  id: IRON_MAN_MARK_7_ID,
  variant: 'mark-7',
  displayName: 'Mark VII',
  filmLabel: 'The Avengers · 2012',
  canvas: '#0B0607',
  card: '#140B0C',
  text: '#F7EFE7',
  armorCrimson: '#B91C1C',
  armorCrimsonDeep: '#5A0E12',
  armorGold: '#D4AF37',
  armorGoldBright: '#F2D675',
  armorGoldMuted: '#7F6422',
  arcCyan: '#67C7EB',
  arcCore: '#E8F9FF',
  steelDark: '#3A3E44',
  steelMid: '#7C828C',
  steelLight: '#CFD5DD',
  pausedAmber: '#F59E0B',
  doneEmerald: '#22C55E',
  ringFocusedRunning: '#007EE4',
  ringFocusedRunningCore: '#6FEFFC',
  ringFocusedPaused: '#B45309',
  ringFocusedPausedCore: '#D9771E',
  ringFocusedFinished: '#0F7B50',
  ringFocusedFinishedCore: '#21A36F',
  ringFocusedIdle: '#9E6B15',
  ringFocusedIdleCore: '#C4881F',
  ringElapsed: '#C41E2B',
  ringElapsedCore: '#E03E4B',
  ringOuterTrack: 'rgba(0, 126, 228, 0.24)',
  ringInnerTrack: 'rgba(196, 30, 43, 0.22)',
  bezelGradientStops: ['#6B5116', '#C8A333', '#F5E09B', '#B89228', '#513D11'],
  reactorSegmentCount: 10,
};

export const MARK_85_PALETTE: IronManSuitPalette = {
  id: IRON_MAN_MARK_85_ID,
  variant: 'mark-85',
  displayName: 'Mark LXXXV',
  filmLabel: 'Avengers: Endgame · 2019',
  canvas: '#090507',
  card: '#120A0E',
  text: '#FBF4EC',
  armorCrimson: '#DC2626',
  armorCrimsonDeep: '#621015',
  armorGold: '#EAB949',
  armorGoldBright: '#FCE193',
  armorGoldMuted: '#8B6821',
  arcCyan: '#7CE2FF',
  arcCore: '#F0FCFF',
  steelDark: '#3E4148',
  steelMid: '#868C96',
  steelLight: '#D9DFE6',
  pausedAmber: '#FBBF24',
  doneEmerald: '#34D399',
  ringFocusedRunning: '#0187F2',
  ringFocusedRunningCore: '#82F0FE',
  ringFocusedPaused: '#BD590C',
  ringFocusedPausedCore: '#E08026',
  ringFocusedFinished: '#128356',
  ringFocusedFinishedCore: '#25AD77',
  ringFocusedIdle: '#A87218',
  ringFocusedIdleCore: '#CE9124',
  ringElapsed: '#D12230',
  ringElapsedCore: '#E84654',
  ringOuterTrack: 'rgba(1, 135, 242, 0.26)',
  ringInnerTrack: 'rgba(209, 34, 48, 0.24)',
  bezelGradientStops: ['#735314', '#D9A73B', '#FFE8A3', '#C4922B', '#543C0E'],
  reactorSegmentCount: 12,
};

export function getIronManSuitVariant(surfaceId: string | null | undefined): IronManSuitVariant | null {
  if (surfaceId === IRON_MAN_MARK_7_ID) return 'mark-7';
  if (surfaceId === IRON_MAN_MARK_85_ID) return 'mark-85';
  return null;
}

export function isIronManSurface(surfaceId: string | null | undefined): boolean {
  return getIronManSuitVariant(surfaceId) !== null;
}

export function getIronManPalette(variant: IronManSuitVariant): IronManSuitPalette {
  return variant === 'mark-85' ? MARK_85_PALETTE : MARK_7_PALETTE;
}

export function normalizeWatchStyle(raw: string | null | undefined): IronManWatchStyle {
  if (raw === 'mechanical' || raw === 'glass-hud' || raw === 'arc-reactor') {
    return raw;
  }
  return 'arc-reactor';
}

export interface WatchGraduationTick {
  index: number;
  angleDeg: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isCardinal: boolean;
  isFiveSecond: boolean;
  isSecond: boolean;
  strokeWidth: number;
}

/**
 * Generates evenly spaced radial watch graduation ticks (e.g. 300 ticks for
 * 1/5-second mechanical precision, 60 for classic seconds, 120 for HUD).
 */
export function generateWatchGraduations(
  count: number,
  center: number,
  outerRadius: number
): WatchGraduationTick[] {
  const safeCount = Math.max(12, Math.floor(count));
  const stepPerCardinal = safeCount / 4;
  const stepPerFiveSec = safeCount / 12;
  const stepPerSecond = safeCount / 60;
  const ticks: WatchGraduationTick[] = [];

  for (let i = 0; i < safeCount; i++) {
    const angleDeg = (i / safeCount) * 360;
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    const isCardinal = Number.isInteger(stepPerCardinal) && i % stepPerCardinal === 0;
    const isFiveSecond = Number.isInteger(stepPerFiveSec) && i % stepPerFiveSec === 0;
    const isSecond = Number.isInteger(stepPerSecond) && i % stepPerSecond === 0;

    const length = isCardinal ? 13 : isFiveSecond ? 10 : isSecond ? 6.5 : 3.5;
    const innerRadius = outerRadius - length;
    const strokeWidth = isCardinal ? 2.1 : isFiveSecond ? 1.5 : isSecond ? 1.0 : 0.65;

    ticks.push({
      index: i,
      angleDeg,
      x1: Number((center + Math.cos(rad) * innerRadius).toFixed(2)),
      y1: Number((center + Math.sin(rad) * innerRadius).toFixed(2)),
      x2: Number((center + Math.cos(rad) * outerRadius).toFixed(2)),
      y2: Number((center + Math.sin(rad) * outerRadius).toFixed(2)),
      isCardinal,
      isFiveSecond,
      isSecond,
      strokeWidth,
    });
  }

  return ticks;
}

export interface ArcReactorSegment {
  index: number;
  startAngleDeg: number;
  endAngleDeg: number;
  path: string;
}

/**
 * Generates an SVG closed annular sector path centered at (cx, cy).
 */
export function describeAnnularSector(
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
  startAngleDeg: number,
  endAngleDeg: number
): string {
  const startRad = ((startAngleDeg - 90) * Math.PI) / 180;
  const endRad = ((endAngleDeg - 90) * Math.PI) / 180;

  const x1 = cx + Math.cos(startRad) * outerRadius;
  const y1 = cy + Math.sin(startRad) * outerRadius;
  const x2 = cx + Math.cos(endRad) * outerRadius;
  const y2 = cy + Math.sin(endRad) * outerRadius;
  const x3 = cx + Math.cos(endRad) * innerRadius;
  const y3 = cy + Math.sin(endRad) * innerRadius;
  const x4 = cx + Math.cos(startRad) * innerRadius;
  const y4 = cy + Math.sin(startRad) * innerRadius;
  const largeArc = endAngleDeg - startAngleDeg > 180 ? 1 : 0;

  return [
    `M ${x1.toFixed(2)} ${y1.toFixed(2)}`,
    `A ${outerRadius.toFixed(2)} ${outerRadius.toFixed(2)} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    `L ${x3.toFixed(2)} ${y3.toFixed(2)}`,
    `A ${innerRadius.toFixed(2)} ${innerRadius.toFixed(2)} 0 ${largeArc} 0 ${x4.toFixed(2)} ${y4.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function generateArcReactorSegments(
  count: number,
  innerRadius: number,
  outerRadius: number,
  gapDeg: number,
  center: number
): ArcReactorSegment[] {
  const safeCount = Math.max(3, Math.floor(count));
  const sliceDeg = 360 / safeCount;
  const safeGap = Math.min(sliceDeg * 0.45, Math.max(1, gapDeg));
  const segments: ArcReactorSegment[] = [];

  for (let i = 0; i < safeCount; i++) {
    const startAngleDeg = i * sliceDeg + safeGap / 2;
    const endAngleDeg = (i + 1) * sliceDeg - safeGap / 2;
    segments.push({
      index: i,
      startAngleDeg,
      endAngleDeg,
      path: describeAnnularSector(center, center, innerRadius, outerRadius, startAngleDeg, endAngleDeg),
    });
  }
  return segments;
}

/**
 * Generates vertices for a crisp regular polygon (used for Mark LXXXV faceted housing).
 */
export function generateRegularPolygonPoints(
  sides: number,
  radius: number,
  center: number,
  rotationOffsetDeg = 0
): string {
  const safeSides = Math.max(3, Math.floor(sides));
  const pts: string[] = [];
  for (let i = 0; i < safeSides; i++) {
    const angleRad = (((i * 360) / safeSides - 90 + rotationOffsetDeg) * Math.PI) / 180;
    pts.push(`${(center + Math.cos(angleRad) * radius).toFixed(2)},${(center + Math.sin(angleRad) * radius).toFixed(2)}`);
  }
  return pts.join(' ');
}

/**
 * Continuous mechanical second sweep angle (6° per second, fractional safe).
 */
export function computeContinuousSecondAngle(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return (seconds % 60) * 6;
}

/**
 * Sub-dial angle tracking progress toward a task goal (if set) or 60-minute register.
 */
export function computeSubdialMinuteAngle(focusedSec: number, plannedSec: number | null | undefined): number {
  if (!Number.isFinite(focusedSec) || focusedSec <= 0) return 0;
  if (plannedSec && Number.isFinite(plannedSec) && plannedSec > 0) {
    return Math.min(1, focusedSec / plannedSec) * 360;
  }
  return ((focusedSec / 60) % 60) * 6;
}

/**
 * Pointer-reactive metallic bezel specular highlight angle in degrees.
 */
export function computeBezelGlintAngle(
  pointerX: number,
  pointerY: number,
  centerX: number,
  centerY: number,
  fallbackDeg = -34
): number {
  const dx = pointerX - centerX;
  const dy = pointerY - centerY;
  if (Math.hypot(dx, dy) < 8) return fallbackDeg;
  return Number(((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(2));
}

export function computePusherOffset(isPressed: boolean, maxTravelPx = 4.5): number {
  return isPressed ? Math.max(0, maxTravelPx) : 0;
}

/**
 * Subtle reactor/optical chamber luminance envelope bounded strictly in [0.15, 1.0].
 */
export function computeReactorGlowEnvelope(state: WatchVisualState, elapsedAnimSec: number): number {
  const t = Number.isFinite(elapsedAnimSec) ? Math.max(0, elapsedAnimSec) : 0;
  switch (state) {
    case 'running':
      return Number((0.76 + 0.16 * Math.sin(t * 2.1)).toFixed(3));
    case 'finished':
      return Number((0.85 + 0.08 * Math.sin(t * 1.4)).toFixed(3));
    case 'overtime':
      return Number((0.68 + 0.18 * Math.sin(t * 3.0)).toFixed(3));
    case 'paused':
      return 0.42;
    case 'saved':
      return 0.5;
    case 'idle':
    default:
      return 0.24;
  }
}

export function computeArcDashOffset(ratio: number, circumference: number): number {
  const clamped = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  const safeC = Number.isFinite(circumference) && circumference > 0 ? circumference : 0;
  return Number((safeC * (1 - clamped)).toFixed(3));
}

export interface DualRingLayout {
  outerRadius: number;
  innerRadius: number;
  outerGlowWidth: number;
  outerArcWidth: number;
  outerCoreWidth: number;
  outerSpecularWidth: number;
  innerGlowWidth: number;
  innerArcWidth: number;
  innerCoreWidth: number;
}

/**
 * Dual Focus/Elapsed ring layouts tuned so the outer blue glow and inner red
 * glow leave a crisp positive air gap on both Iron Man dials without drifting
 * off the machined bezel artwork.
 */
export const IRON_MAN_RING_LAYOUTS = {
  arcReactor: {
    outerRadius: 147,
    innerRadius: 136,
    outerGlowWidth: 12.4,
    outerArcWidth: 8.5,
    outerCoreWidth: 2.8,
    outerSpecularWidth: 1.25,
    innerGlowWidth: 6.8,
    innerArcWidth: 4.2,
    innerCoreWidth: 1.4,
  },
  mechanical: {
    outerRadius: 272,
    innerRadius: 254,
    outerGlowWidth: 19.6,
    outerArcWidth: 13,
    outerCoreWidth: 4.2,
    outerSpecularWidth: 1.9,
    innerGlowWidth: 10.4,
    innerArcWidth: 6.4,
    innerCoreWidth: 2.1,
  },
} as const satisfies Record<'arcReactor' | 'mechanical', DualRingLayout>;

/**
 * Returns the pixel/viewBox clearance between the inner edge of the outer glow
 * halo and the outer edge of the inner glow halo. Positive values mean zero overlap.
 */
export function computeRingGlowGap(layout: DualRingLayout): number {
  const centerGap = layout.outerRadius - layout.innerRadius;
  const combinedHalfGlow = layout.outerGlowWidth / 2 + layout.innerGlowWidth / 2;
  return Number((centerGap - combinedHalfGlow).toFixed(3));
}

