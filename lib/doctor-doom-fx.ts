export const DOCTOR_DOOM_THEME_ID = 'doctor-doom' as const;

export const DOOM_COLORS = {
  /** Blinding white-jade plasma center of a real return stroke. */
  core: '#F4FFF8',
  /** Cold ionized silver-jade sheath hugging the white core. */
  sheath: '#9EF5C4',
  /** Restrained eldritch jade for atmospheric scatter & live containment arcs. */
  emerald: '#28C76F',
  /** Deep Latverian cloak green for volumetric storm clouds. */
  deep: '#0E3824',
  /** Faint cold slate-emerald afterimage smoke. */
  smoke: '#4E7A65',
  /** Weathered antique Latverian brass/bronze. */
  gold: '#B0914F',
  /** Bright specular brass highlight. */
  goldLight: '#D8BE7A',
  /** Forged cold titanium-gunmetal. */
  steel: '#8A9B93',
  /** Cold overcast steel specular glint. */
  steelLight: '#DCE6E0',
  /** Warm ember core for rare forge ash specks. */
  emberWarm: '#C8A464',
} as const;

export type DoctorDoomWatchStyle = 'chronometer' | 'armor' | 'sovereign';

export const DOCTOR_DOOM_STORAGE_KEYS = {
  WATCH_STYLE: 'ruvo_doom_watch_style_v1',
} as const;

export interface DoctorDoomWatchStyleOption {
  id: DoctorDoomWatchStyle;
  label: string;
  hint: string;
}

export const DOCTOR_DOOM_WATCH_STYLES: readonly DoctorDoomWatchStyleOption[] = [
  {
    id: 'chronometer',
    label: 'Chronometer',
    hint: 'Forged obsidian-titanium & rotating astrolabe bezel',
  },
  {
    id: 'armor',
    label: 'Doom Armor',
    hint: 'Sculpted steel hood & emerald core sapphire dial',
  },
  {
    id: 'sovereign',
    label: 'Doom Sovereign',
    hint: 'Transparent armored hood with dual Focus & Elapsed rings',
  },
];

export const DOOM_SOVEREIGN_WATCH_ASSET = '/assets/doom-sovereign-bezel.png' as const;
/** Kept as alias for backwards compatibility with existing imports/tests. */
export const DOOM_ARMOR_WATCH_ASSET = DOOM_SOVEREIGN_WATCH_ASSET;

export const DOOM_SOVEREIGN_COLORS = {
  groove: '#080C0A',
  focusRunning: '#28E878',
  focusRunningCore: '#D4FFE6',
  focusRunningLabel: '#78FFAF',
  focusAmber: '#E5B23E',
  focusAmberCore: '#FFF2C9',
  focusAmberLabel: '#F5CB69',
  focusFinished: '#3CF08A',
  focusFinishedCore: '#DEFFEC',
  focusFinishedLabel: '#90FFC0',
  focusIdle: '#5E9B78',
  focusIdleCore: '#BFE4CD',
  focusIdleLabel: '#A9D1B9',
  elapsed: '#F27F2E',
  elapsedCore: '#FFD9B8',
  elapsedLabel: '#FFB27A',
} as const;

export interface DoomSovereignPalette {
  stroke: string;
  core: string;
  label: string;
  statusText: string;
}

export type DoomArmorDisplayState = 'idle' | 'running' | 'paused' | 'overtime' | 'finished';

export function getDoomSovereignPalette(state: DoomArmorDisplayState): DoomSovereignPalette {
  switch (state) {
    case 'running':
      return {
        stroke: DOOM_SOVEREIGN_COLORS.focusRunning,
        core: DOOM_SOVEREIGN_COLORS.focusRunningCore,
        label: DOOM_SOVEREIGN_COLORS.focusRunningLabel,
        statusText: 'Active',
      };
    case 'overtime':
      return {
        stroke: DOOM_SOVEREIGN_COLORS.focusAmber,
        core: DOOM_SOVEREIGN_COLORS.focusAmberCore,
        label: DOOM_SOVEREIGN_COLORS.focusAmberLabel,
        statusText: 'Over Target',
      };
    case 'paused':
      return {
        stroke: DOOM_SOVEREIGN_COLORS.focusAmber,
        core: DOOM_SOVEREIGN_COLORS.focusAmberCore,
        label: DOOM_SOVEREIGN_COLORS.focusAmberLabel,
        statusText: 'Paused',
      };
    case 'finished':
      return {
        stroke: DOOM_SOVEREIGN_COLORS.focusFinished,
        core: DOOM_SOVEREIGN_COLORS.focusFinishedCore,
        label: DOOM_SOVEREIGN_COLORS.focusFinishedLabel,
        statusText: 'Goal Complete',
      };
    case 'idle':
    default:
      return {
        stroke: DOOM_SOVEREIGN_COLORS.focusIdle,
        core: DOOM_SOVEREIGN_COLORS.focusIdleCore,
        label: DOOM_SOVEREIGN_COLORS.focusIdleLabel,
        statusText: 'Ready',
      };
  }
}

export const DOOM_SOVEREIGN_VIEWPORTS = {
  imageWidth: 1096,
  imageHeight: 1436,
  /** Optical vertical centerline measured across all three metallic bays. */
  axisXPct: 50.73,
  topLabelCenterYPct: 34.68,
  topLabelMaxWidthPct: 32,
  mainClockCenterYPct: 43.07,
  mainClockMaxWidthPct: 47,
  elapsedCenterYPct: 50.91,
  elapsedMaxWidthPct: 33,
  /** Dual concentric progress circles centered inside the dark armor chamber. */
  dialCenterX: 552,
  dialCenterY: 621,
  outerFocusRadius: 334,
  innerElapsedRadius: 306,
  /** Exact SVG occlusion masks tucking both circles behind Doom's hood & bottom medallion. */
  hoodMaskPoints: '420,180 692,180 678,348 612,438 500,438 434,348',
  bottomMedallionMask: { cx: 552, cy: 876, r: 116 } as const,
  /** Exact inner chamfer polygons (1096x1436 space) covering sample text while keeping chrome rims intact. */
  topBayPoints: '381,472 730,472 751,493 751,510 737,524 374,524 360,510 360,493',
  midBayPoints: '315,541 798,541 836,579 836,657 794,696 320,696 277,657 277,579',
  botBayPoints: '363,704 752,704 752,740 732,758 380,758 363,740',
  /** Vertical pixel bounds kept for automated non-overlap geometry checks. */
  topBayYRange: [472, 524] as const,
  midBayYRange: [541, 696] as const,
  botBayYRange: [704, 758] as const,
} as const;

export const DOOM_ARMOR_VIEWPORTS = DOOM_SOVEREIGN_VIEWPORTS;

/**
 * Smooth pointer-reactive glass specular glint angle across the beveled center
 * viewport, constrained gently around the default studio angle.
 */
export function computeDoomGlassGlintAngle(
  pointerX: number,
  pointerY: number,
  centerX: number,
  centerY: number,
  baseAngleDeg = -24
): number {
  if (
    !Number.isFinite(pointerX) ||
    !Number.isFinite(pointerY) ||
    !Number.isFinite(centerX) ||
    !Number.isFinite(centerY)
  ) {
    return baseAngleDeg;
  }
  const dx = pointerX - centerX;
  const dy = pointerY - centerY;
  if (dx === 0 && dy === 0) return baseAngleDeg;
  const deltaDeg = ((Math.atan2(dy, dx) * 180) / Math.PI) * 0.14;
  const clamped = Math.max(-18, Math.min(18, deltaDeg));
  return Number((baseAngleDeg + clamped).toFixed(2));
}

/**
 * Subtle optical LED breath [0.76..1.0] driven at 60fps via rAF inside the
 * center viewport without touching Doctor Doom's eyes, hood, or metal artwork.
 */
export function computeDoomDisplayBreath(
  state: DoomArmorDisplayState,
  elapsedSec: number
): number {
  const t = Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0;
  switch (state) {
    case 'running':
      return Number((0.91 + 0.09 * Math.sin(t * 2.1)).toFixed(4));
    case 'overtime':
      return Number((0.90 + 0.10 * Math.sin(t * 2.6)).toFixed(4));
    case 'finished':
      return 0.96;
    case 'paused':
      return 0.80;
    case 'idle':
    default:
      return 0.86;
  }
}

/**
 * Same-scale Elapsed Time ring ratio [0..1] for Doom Sovereign.
 * Scales against `plannedSec` when set (so breaks visibly push Elapsed ahead of Focus),
 * falling back to 60-minute cycles on open-ended sessions like Hour 79.
 */
export function computeDoomElapsedRingRatio(
  elapsedSec: number,
  plannedSec?: number | null
): number {
  if (!Number.isFinite(elapsedSec) || elapsedSec <= 0) return 0;
  if (typeof plannedSec === 'number' && Number.isFinite(plannedSec) && plannedSec > 0) {
    return Math.min(1, elapsedSec / plannedSec);
  }
  const mod = elapsedSec % 3600;
  return mod === 0 ? 1 : mod / 3600;
}

/**
 * Smooth 60fps sweeping reticle angle [0..360) around Doom Sovereign's outer Focus ring.
 */
export function computeDoomContinuousSweepAngle(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Number((((seconds % 60) / 60) * 360).toFixed(3));
}

export function normalizeDoomWatchStyle(raw: string | null | undefined): DoctorDoomWatchStyle {
  if (raw === 'armor') return 'armor';
  if (raw === 'sovereign') return 'sovereign';
  return 'chronometer';
}

export function computeDoomArcDashOffset(ratio: number, circumference: number): number {
  const clamped = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  const safeC = Number.isFinite(circumference) && circumference > 0 ? circumference : 0;
  return Number((safeC * (1 - clamped)).toFixed(3));
}

export interface Point2D {
  x: number;
  y: number;
}

export interface LightningSegment {
  points: Point2D[];
  /** Base stroke width at the origin of this segment (tapers along its length). */
  width: number;
  /** Relative intensity multiplier in (0..1]. */
  alpha: number;
  isBranch: boolean;
  /** Branch hierarchy: 0 = main trunk, 1 = secondary fork, 2 = hair-thin twig. */
  depth: 0 | 1 | 2;
  /** Relative position [0..1] along the bolt where this segment begins. */
  startRatio: number;
}

export interface LightningBolt {
  segments: LightningSegment[];
  age: number;
  life: number;
  peakAlpha: number;
  tint: 'emerald' | 'gold' | 'white';
  /** Screen position that illuminates storm clouds behind this strike. */
  originX: number;
  originY: number;
  /** Strength of volumetric cloud scatter [0..1]. */
  scatterStrength: number;
  /** Whether this bolt sits behind the storm cloud deck (sheet lightning). */
  distant?: boolean;
  /** Fraction of bolt lifetime spent stepping downward before full return stroke. */
  leaderRatio?: number;
  /** Optional impact bloom point where the bolt strikes a bezel or edge. */
  impactPoint?: Point2D;
}

export interface LightningOptions {
  /** Number of recursive midpoint subdivisions (3–6 looks crisp and organic). */
  generations?: number;
  /** Max perpendicular displacement as a fraction of segment length. */
  jitter?: number;
  /** Probability per sampled node to fork a secondary branch. */
  branchChance?: number;
  /** Maximum branch depth (0 = trunk only, 1 = forks, 2 = forks + hair twigs). */
  maxBranchDepth?: number;
  /** Stroke width of the main trunk at its root. */
  baseWidth?: number;
  /** Optional random source in [0, 1) for deterministic testing. */
  rng?: () => number;
}

export interface ChronometerTick {
  angleRad: number;
  isCardinal: boolean;
  isMajor: boolean;
  innerOffset: number;
  outerOffset: number;
  width: number;
}

export interface GearTooth {
  angleRad: number;
  halfWidthRad: number;
  innerR: number;
  outerR: number;
}

/* -------------------------------------------------------------------------- */
/*  Deterministic 2D value noise & FBM for realistic storm cloud generation   */
/* -------------------------------------------------------------------------- */

function hash2D(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Tileable 2D smooth value noise in [0, 1].
 */
export function valueNoise2D(x: number, y: number, seed = 1337): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/**
 * Multi-octave fractional Brownian motion (FBM) in [0, 1] used to synthesize
 * photorealistic billowing storm clouds on offscreen canvases.
 */
export function fbm2D(x: number, y: number, octaves = 4, seed = 1337): number {
  const count = Math.max(1, Math.min(6, Math.round(octaves)));
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < count; i++) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return norm > 0 ? sum / norm : 0;
}

/* -------------------------------------------------------------------------- */
/*  Stepped-leader & multi-tier fractal lightning physics                     */
/* -------------------------------------------------------------------------- */

function subdivideLine(
  start: Point2D,
  end: Point2D,
  generations: number,
  jitter: number,
  rng: () => number
): Point2D[] {
  let pts: Point2D[] = [start, end];
  let displacement = Math.hypot(end.x - start.x, end.y - start.y) * jitter;

  for (let g = 0; g < generations; g++) {
    const next: Point2D[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      // Non-uniform jaggedness creates realistic stepped clustering
      const u = (rng() * 2 - 1) * (0.42 + 0.58 * Math.abs(rng() * 2 - 1));
      const offset = u * displacement;
      next.push({
        x: (a.x + b.x) * 0.5 + nx * offset,
        y: (a.y + b.y) * 0.5 + ny * offset,
      });
      next.push(b);
    }
    pts = next;
    displacement *= 0.56;
  }

  return pts;
}

/**
 * Generates an organic multi-tier fractal lightning bolt (main trunk, tapered
 * secondary forks, and hair-thin tertiary twigs) using midpoint displacement.
 * Pure TypeScript so both Canvas renderers and Node unit tests share it directly.
 */
export function generateLightningBolt(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  options: LightningOptions = {}
): LightningSegment[] {
  const generations = Math.max(1, Math.min(6, options.generations ?? 5));
  const jitter = options.jitter ?? 0.24;
  const branchChance = options.branchChance ?? 0.36;
  const maxBranchDepth = Math.max(0, Math.min(2, options.maxBranchDepth ?? 2));
  const baseWidth = options.baseWidth ?? 2.0;
  const rng = options.rng ?? Math.random;

  const totalLen = Math.hypot(x2 - x1, y2 - y1);
  if (totalLen < 2) {
    return [
      {
        points: [
          { x: x1, y: y1 },
          { x: x2, y: y2 },
        ],
        width: baseWidth,
        alpha: 1,
        isBranch: false,
        depth: 0,
        startRatio: 0,
      },
    ];
  }

  const mainPoints = subdivideLine({ x: x1, y: y1 }, { x: x2, y: y2 }, generations, jitter, rng);
  const segments: LightningSegment[] = [
    {
      points: mainPoints,
      width: baseWidth,
      alpha: 1,
      isBranch: false,
      depth: 0,
      startRatio: 0,
    },
  ];

  if (maxBranchDepth > 0 && mainPoints.length > 4) {
    const baseAngle = Math.atan2(y2 - y1, x2 - x1);
    const maxBranches = 6;
    let branchCount = 0;

    for (let i = 2; i < mainPoints.length - 2 && branchCount < maxBranches; i += 2) {
      if (rng() > branchChance) continue;
      const origin = mainPoints[i];
      const originRatio = i / (mainPoints.length - 1);
      const side = rng() < 0.5 ? -1 : 1;
      const branchAngle = baseAngle + side * (0.28 + rng() * 0.66);
      const branchLen = totalLen * (0.18 + rng() * 0.3) * (1 - originRatio * 0.34);
      const endX = origin.x + Math.cos(branchAngle) * branchLen;
      const endY = origin.y + Math.sin(branchAngle) * branchLen;
      const branchPts = subdivideLine(
        origin,
        { x: endX, y: endY },
        Math.max(2, generations - 1),
        jitter * 1.18,
        rng
      );
      const branchWidth = Math.max(0.55, baseWidth * (0.52 - originRatio * 0.14));
      segments.push({
        points: branchPts,
        width: branchWidth,
        alpha: 0.78,
        isBranch: true,
        depth: 1,
        startRatio: originRatio,
      });
      branchCount++;

      // Hair-thin tertiary twigs for high-speed cinema realism
      if (maxBranchDepth >= 2 && branchPts.length > 4 && rng() < 0.66) {
        const twigIdx = Math.max(1, Math.min(branchPts.length - 2, Math.floor(branchPts.length * (0.28 + rng() * 0.42))));
        const twigOrigin = branchPts[twigIdx];
        const twigSide = rng() < 0.5 ? -1 : 1;
        const twigAngle = branchAngle + twigSide * (0.36 + rng() * 0.6);
        const twigLen = branchLen * (0.28 + rng() * 0.34);
        const twigPts = subdivideLine(
          twigOrigin,
          {
            x: twigOrigin.x + Math.cos(twigAngle) * twigLen,
            y: twigOrigin.y + Math.sin(twigAngle) * twigLen,
          },
          Math.max(2, generations - 2),
          jitter * 1.26,
          rng
        );
        segments.push({
          points: twigPts,
          width: Math.max(0.32, branchWidth * 0.52),
          alpha: 0.5,
          isBranch: true,
          depth: 2,
          startRatio: Math.min(0.94, originRatio + 0.16),
        });
      }
    }
  }

  return segments;
}

export function isDoctorDoomSurface(surfaceId: string | null | undefined): boolean {
  return surfaceId === DOCTOR_DOOM_THEME_ID;
}

/**
 * Returns the revealed fraction [0..1] of a bolt during its stepped-leader descent.
 * Reaches 1.0 when `progress >= leaderRatio` (return stroke locks instantly).
 */
export function computeLeaderReveal(progress: number, leaderRatio = 0.09): number {
  const p = Math.max(0, Math.min(1, progress));
  if (leaderRatio <= 0 || p >= leaderRatio) return 1;
  // Slightly accelerating descent like an electrostatic leader seeking ground
  const t = p / leaderRatio;
  return Math.min(1, t * (0.35 + 0.65 * t));
}

/**
 * Physically inspired return-stroke envelope [0..1]:
 * faint leader descent, blinding main flash, brief ionization dip,
 * secondary restrike spike, then smooth exponential afterglow fade reaching exact 0 at progress >= 1.
 */
export function computeLightningAlpha(progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0 || p >= 1) return 0;
  if (p < 0.06) return p / 0.06;
  if (p < 0.14) return 1 - ((p - 0.06) / 0.08) * 0.12;
  if (p < 0.21) return 0.88 - ((p - 0.14) / 0.07) * 0.56;
  if (p < 0.29) return 0.32 + ((p - 0.21) / 0.08) * 0.56;
  const fade = 1 - (p - 0.29) / 0.71;
  return Math.max(0, fade * fade * fade * 0.88);
}

/**
 * Softer, broader volumetric scatter envelope for storm clouds lit from within
 * by a strike (lingers slightly longer than the core arc like real cloud diffusion).
 */
export function computeCloudIllumination(progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0 || p >= 1) return 0;
  if (p < 0.08) return (p / 0.08) * 0.95;
  if (p < 0.22) return 0.95 - ((p - 0.08) / 0.14) * 0.45;
  if (p < 0.31) return 0.5 + ((p - 0.22) / 0.09) * 0.36;
  const fade = 1 - (p - 0.31) / 0.69;
  return Math.max(0, fade * fade * 0.86);
}

/**
 * Computes damped micro-tremor offset in pixels for rare heavy thunder strikes.
 * Bounded and smoothly decays to exact 0 by age >= duration.
 */
export function computeTremorOffset(
  age: number,
  duration: number,
  magnitude: number
): Point2D {
  if (duration <= 0 || age <= 0 || age >= duration || magnitude <= 0) {
    return { x: 0, y: 0 };
  }
  const t = age / duration;
  const decay = (1 - t) * (1 - t);
  const x = Math.sin(age * 92) * magnitude * decay;
  const y = Math.cos(age * 74 + 0.8) * magnitude * 0.72 * decay;
  return { x, y };
}

/**
 * Generates precision engraved graduation ticks for the machined Latverian chronometer bezel.
 */
export function generateChronometerTicks(count = 120): ChronometerTick[] {
  const safeCount = Math.max(12, Math.min(240, Math.round(count)));
  const ticks: ChronometerTick[] = [];
  for (let i = 0; i < safeCount; i++) {
    const angleRad = (i / safeCount) * Math.PI * 2 - Math.PI / 2;
    const isCardinal = i % Math.round(safeCount / 4) === 0;
    const isMajor = !isCardinal && i % Math.round(safeCount / 12) === 0;
    ticks.push({
      angleRad,
      isCardinal,
      isMajor,
      innerOffset: isCardinal ? -9 : isMajor ? -5 : -2.5,
      outerOffset: isCardinal ? 5.5 : isMajor ? 3 : 1.5,
      width: isCardinal ? 1.5 : isMajor ? 1.0 : 0.65,
    });
  }
  return ticks;
}

/**
 * Generates precision machined gear teeth for the rotating antique-brass astrolabe ring.
 */
export function generateGearTeeth(
  count: number,
  innerR: number,
  outerR: number,
  dutyRatio = 0.42
): GearTooth[] {
  const safeCount = Math.max(8, Math.min(180, Math.round(count)));
  const step = (Math.PI * 2) / safeCount;
  const halfWidthRad = step * Math.max(0.15, Math.min(0.45, dutyRatio * 0.5));
  const teeth: GearTooth[] = [];
  for (let i = 0; i < safeCount; i++) {
    teeth.push({
      angleRad: i * step,
      halfWidthRad,
      innerR,
      outerR,
    });
  }
  return teeth;
}

/**
 * Computes the anisotropic brushed-metal specular reflection angle facing the pointer,
 * falling back cleanly to `idleAngle` when the pointer is directly centered.
 */
export function computeBezelReflectionAngle(
  cursorX: number,
  cursorY: number,
  centerX: number,
  centerY: number,
  idleAngle: number
): number {
  const dx = cursorX - centerX;
  const dy = cursorY - centerY;
  if (Math.hypot(dx, dy) < 8) return idleAngle;
  return Math.atan2(dy, dx);
}
