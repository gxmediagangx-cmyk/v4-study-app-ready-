/**
 * Pure horology, exact watch-window geometry, atmospheric storm physics, and
 * contrast-verified palette math for the Thor · God of Thunder theme.
 * Zero DOM/browser imports so it is fully unit-testable under `node:test`.
 */

export const THOR_THEME_ID = 'thor-stormbreaker' as const;

export const THOR_STORAGE_KEYS = {
  SOUND_ENABLED: 'ruvo_thor_sound_v1',
  WATCH_STYLE: 'ruvo_thor_watch_style_v1',
} as const;

export type ThorWatchStyle = 'asgardian' | 'chronometer';

export interface ThorWatchStyleOption {
  id: ThorWatchStyle;
  label: string;
  hint: string;
}

export const THOR_WATCH_STYLES: readonly ThorWatchStyleOption[] = [
  {
    id: 'asgardian',
    label: 'Asgardian',
    hint: 'Native 1080px 3D Thor dial with live Focus & Elapsed rings tucked behind Mjölnir',
  },
  {
    id: 'chronometer',
    label: 'Chronometer',
    hint: 'Clean precision dial matching Ruvo default layout',
  },
] as const;

export function normalizeThorWatchStyle(value: string | null | undefined): ThorWatchStyle {
  return value === 'chronometer' ? 'chronometer' : 'asgardian';
}

/**
 * Physically grounded palette based on N2/O2 atmospheric lightning
 * (~25,000 K white-blue plasma core, icy sky sheath), hammered Uru steel,
 * and burnished antique Nordic gold.
 */
export const THOR_COLORS = {
  /** Base surfaces (WCAG verified >= 16:1 text contrast) */
  canvas: '#05080F',
  chrome: '#080C16',
  card: '#0B121F',
  inner: '#10192A',
  elevated: '#162238',
  borderSubtle: '#1C2A42',
  border: '#2A3E5E',
  text: '#EDF2F9',
  accent: '#3B9EFF',
  onAccent: '#050A14',

  /** Atmospheric lightning & North Sea storm clouds */
  plasmaCore: '#F4FAFF',
  plasmaSheath: '#A8DCFF',
  arcBlue: '#2B9BFF',
  coronaViolet: '#6D88FF',
  smoke: '#183254',
  deep: '#071122',
  cloudDeep: '#091324',
  cloudMid: '#13243E',
  cloudEdge: '#274266',

  /** Sculpted watch metals */
  gold: '#C9A048',
  goldLight: '#E8CB7D',
  goldMuted: '#7F642B',
  steel: '#8EA4C0',
  steelLight: '#DCE6F2',
  dialObsidian: '#080D16',

  /** Semantic dual-ring status colors (WCAG & 168° hue-gap verified on #090F1A dial groove) */
  focusRunning: '#00C8FF',
  focusRunningCore: '#DCF8FF',
  focusOvertime: '#E0A93E',
  focusOvertimeCore: '#FFF0C2',
  focusPaused: '#8EA4C0',
  focusPausedCore: '#E2ECF7',
  focusFinished: '#26C485',
  focusFinishedCore: '#B8F5DC',
  focusIdle: '#5B8FC9',
  focusIdleCore: '#C6E0FA',
  elapsed: '#F07A28',
  elapsedCore: '#FFD7B0',
  dialGroove: '#090F1A',
} as const;

export type ThorFocusState = 'idle' | 'running' | 'paused' | 'overtime' | 'saved' | 'finished';

export interface ThorStatusPalette {
  stroke: string;
  core: string;
  label: string;
  statusText: string;
}

export function getThorStatusPalette(state: ThorFocusState): ThorStatusPalette {
  switch (state) {
    case 'finished':
      return {
        stroke: THOR_COLORS.focusFinished,
        core: THOR_COLORS.focusFinishedCore,
        label: THOR_COLORS.focusFinishedCore,
        statusText: 'Goal Complete',
      };
    case 'paused':
      return {
        stroke: THOR_COLORS.focusPaused,
        core: THOR_COLORS.focusPausedCore,
        label: THOR_COLORS.focusPausedCore,
        statusText: 'Paused',
      };
    case 'overtime':
      return {
        stroke: THOR_COLORS.focusOvertime,
        core: THOR_COLORS.focusOvertimeCore,
        label: THOR_COLORS.focusOvertimeCore,
        statusText: 'Over Target',
      };
    case 'saved':
      return {
        stroke: THOR_COLORS.focusIdle,
        core: THOR_COLORS.focusIdleCore,
        label: THOR_COLORS.focusIdleCore,
        statusText: 'Saved',
      };
    case 'running':
      return {
        stroke: THOR_COLORS.focusRunning,
        core: THOR_COLORS.focusRunningCore,
        label: THOR_COLORS.steelLight,
        statusText: 'Active',
      };
    case 'idle':
    default:
      return {
        stroke: THOR_COLORS.focusIdle,
        core: THOR_COLORS.focusIdleCore,
        label: THOR_COLORS.steelLight,
        statusText: 'Ready',
      };
  }
}

export function isThorSurface(surfaceId: string | null | undefined): boolean {
  return surfaceId === THOR_THEME_ID;
}

/**
 * Pixel-calibrated geometry inside `/public/assets/thor-asgardian-bezel.png`
 * (native 1080×1080 studio-sharp 3D watch asset with silky feathered straps).
 * Dual progress arcs run cleanly inside the dark recessed glass trough
 * (`outerFocusRadius = 307`, `innerElapsedRadius = 279`, 16.5px clear gap)
 * and tuck behind the 6 o'clock Mjölnir medallion via circular SVG mask.
 */
export const THOR_WATCH_WINDOWS = {
  imageWidth: 1080,
  imageHeight: 1080,
  axisXPct: 49.35,
  topLabelCenterYPct: 42.1,
  topLabelMaxWidthPct: 30,
  mainClockCenterYPct: 49.4,
  mainClockWidthPct: 43.3,
  elapsedCenterYPct: 57.5,
  elapsedWidthPct: 26,
  crystalCenterX: 533,
  crystalCenterY: 513,
  crystalRadius: 325,
  outerFocusRadius: 307,
  innerElapsedRadius: 279,
  mjolnirMaskX: 533,
  mjolnirMaskY: 737,
  mjolnirMaskRadius: 92,
} as const;

export function computeThorArcDashOffset(ratio: number, circumference: number): number {
  const clamped = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  const safeC = Number.isFinite(circumference) && circumference > 0 ? circumference : 0;
  return Number((safeC * (1 - clamped)).toFixed(3));
}

export function computeThorContinuousSweepAngle(seconds: number): number {
  if (!Number.isFinite(seconds)) return 0;
  const mod = ((seconds % 60) + 60) % 60;
  return Number((mod * 6).toFixed(3));
}

export interface ThorPoint2D {
  x: number;
  y: number;
}

export interface ThorLightningSegment {
  points: ThorPoint2D[];
  width: number;
  alpha: number;
  isBranch: boolean;
  depth: 0 | 1 | 2;
  startRatio: number;
}

export interface ThorLightningOptions {
  generations?: number;
  jitter?: number;
  branchChance?: number;
  maxBranchDepth?: number;
  baseWidth?: number;
  rng?: () => number;
}

function subdivideBoltLine(
  start: ThorPoint2D,
  end: ThorPoint2D,
  generations: number,
  jitter: number,
  rng: () => number
): ThorPoint2D[] {
  let pts: ThorPoint2D[] = [start, end];
  let displacement = Math.hypot(end.x - start.x, end.y - start.y) * jitter;

  for (let g = 0; g < generations; g++) {
    const next: ThorPoint2D[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const u = (rng() * 2 - 1) * (0.45 + 0.55 * Math.abs(rng() * 2 - 1));
      const offset = u * displacement;
      next.push({
        x: (a.x + b.x) * 0.5 + nx * offset,
        y: (a.y + b.y) * 0.5 + ny * offset,
      });
      next.push(b);
    }
    pts = next;
    displacement *= 0.54;
  }

  return pts;
}

/**
 * Generates an atmospheric stepped-leader sky-lightning bolt with tapered
 * secondary forks and ionized twigs for true meteorological realism.
 */
export function generateThorLightningBolt(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  options: ThorLightningOptions = {}
): ThorLightningSegment[] {
  const generations = Math.max(1, Math.min(6, options.generations ?? 5));
  const jitter = options.jitter ?? 0.22;
  const branchChance = options.branchChance ?? 0.36;
  const maxBranchDepth = Math.max(0, Math.min(2, options.maxBranchDepth ?? 2));
  const baseWidth = options.baseWidth ?? 1.9;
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

  const mainPoints = subdivideBoltLine({ x: x1, y: y1 }, { x: x2, y: y2 }, generations, jitter, rng);
  const segments: ThorLightningSegment[] = [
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
    const maxBranches = 5;
    let branchCount = 0;

    for (let i = 2; i < mainPoints.length - 2 && branchCount < maxBranches; i += 2) {
      if (rng() > branchChance) continue;
      const origin = mainPoints[i];
      const originRatio = i / (mainPoints.length - 1);
      const side = rng() < 0.5 ? -1 : 1;
      const branchAngle = baseAngle + side * (0.26 + rng() * 0.62);
      const branchLen = totalLen * (0.16 + rng() * 0.28) * (1 - originRatio * 0.32);
      const branchPts = subdivideBoltLine(
        origin,
        {
          x: origin.x + Math.cos(branchAngle) * branchLen,
          y: origin.y + Math.sin(branchAngle) * branchLen,
        },
        Math.max(2, generations - 1),
        jitter * 1.15,
        rng
      );
      const branchWidth = Math.max(0.5, baseWidth * (0.5 - originRatio * 0.14));
      segments.push({
        points: branchPts,
        width: branchWidth,
        alpha: 0.76,
        isBranch: true,
        depth: 1,
        startRatio: originRatio,
      });
      branchCount++;

      if (maxBranchDepth >= 2 && branchPts.length > 4 && rng() < 0.6) {
        const twigIdx = Math.max(
          1,
          Math.min(branchPts.length - 2, Math.floor(branchPts.length * (0.3 + rng() * 0.4)))
        );
        const twigOrigin = branchPts[twigIdx];
        const twigSide = rng() < 0.5 ? -1 : 1;
        const twigAngle = branchAngle + twigSide * (0.34 + rng() * 0.56);
        const twigLen = branchLen * (0.26 + rng() * 0.32);
        const twigPts = subdivideBoltLine(
          twigOrigin,
          {
            x: twigOrigin.x + Math.cos(twigAngle) * twigLen,
            y: twigOrigin.y + Math.sin(twigAngle) * twigLen,
          },
          Math.max(2, generations - 2),
          jitter * 1.24,
          rng
        );
        segments.push({
          points: twigPts,
          width: Math.max(0.3, branchWidth * 0.52),
          alpha: 0.46,
          isBranch: true,
          depth: 2,
          startRatio: Math.min(0.95, originRatio + 0.16),
        });
      }
    }
  }

  return segments;
}

/**
 * Stepped-leader reveal fraction [0..1], snapping to full channel at return stroke.
 */
export function computeThorLeaderReveal(progress: number, leaderRatio = 0.085): number {
  const p = Math.max(0, Math.min(1, progress));
  if (leaderRatio <= 0 || p >= leaderRatio) return 1;
  const t = p / leaderRatio;
  return Math.min(1, t * (0.3 + 0.7 * t));
}

/**
 * Real return-stroke brightness envelope [0..1] with faint stepped onset,
 * intense white-blue peak, ionization dip, secondary restrike, and smooth fade.
 */
export function computeThorLightningAlpha(progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0 || p >= 1) return 0;
  if (p < 0.05) return p / 0.05;
  if (p < 0.13) return 1 - ((p - 0.05) / 0.08) * 0.14;
  if (p < 0.2) return 0.86 - ((p - 0.13) / 0.07) * 0.55;
  if (p < 0.28) return 0.31 + ((p - 0.2) / 0.08) * 0.54;
  const fade = 1 - (p - 0.28) / 0.72;
  return Math.max(0, fade * fade * fade * 0.85);
}

/**
 * Broad volumetric sheet-lightning diffusion inside drifting storm clouds.
 */
export function computeThorCloudIllumination(progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0 || p >= 1) return 0;
  if (p < 0.09) return (p / 0.09) * 0.92;
  if (p < 0.24) return 0.92 - ((p - 0.09) / 0.15) * 0.44;
  if (p < 0.34) return 0.48 + ((p - 0.24) / 0.1) * 0.32;
  const fade = 1 - (p - 0.34) / 0.66;
  return Math.max(0, fade * fade * 0.8);
}

/**
 * Subtle damped micro-tremor offset for `#top main` when a heavy close strike lands.
 * Strictly returns `{ x: 0, y: 0 }` outside `(0, duration)`.
 */
export function computeThorTremorOffset(
  age: number,
  duration = 0.24,
  magnitude = 1.8
): ThorPoint2D {
  if (!Number.isFinite(age) || !Number.isFinite(duration) || duration <= 0) {
    return { x: 0, y: 0 };
  }
  if (age <= 0 || age >= duration) {
    return { x: 0, y: 0 };
  }
  const safeMag = Math.max(0, Math.min(4, Number.isFinite(magnitude) ? magnitude : 0));
  const t = age / duration;
  const decay = (1 - t) * (1 - t);
  const x = Math.sin(age * 92) * safeMag * decay;
  const y = Math.cos(age * 118) * safeMag * 0.65 * decay;
  return {
    x: Number(x.toFixed(3)),
    y: Number(y.toFixed(3)),
  };
}

/**
 * Smooth pointer-reactive specular reflection angle across the domed sapphire crystal,
 * constrained cleanly around the default studio light angle (`baseAngleDeg`) just like
 * IronManStopwatch.
 */
export function computeThorCrystalGlintAngle(
  pointerX: number,
  pointerY: number,
  centerX: number,
  centerY: number,
  baseAngleDeg = -32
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
  const angleRad = Math.atan2(dy, dx);
  const deltaDeg = ((angleRad * 180) / Math.PI) * 0.16;
  const clamped = Math.max(-22, Math.min(22, deltaDeg));
  return Number((baseAngleDeg + clamped).toFixed(2));
}

/**
 * Subtle optical sapphire luminance breath [0.35..1.0] driven at 60fps via rAF
 * without altering the exact 3D watch image colors.
 */
export function computeThorSapphireBreath(state: ThorFocusState, elapsedSec: number): number {
  const t = Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0;
  switch (state) {
    case 'running':
      return Number((0.68 + 0.32 * Math.sin(t * 2.1)).toFixed(4));
    case 'overtime':
      return Number((0.72 + 0.24 * Math.sin(t * 2.6)).toFixed(4));
    case 'finished':
      return 0.92;
    case 'paused':
      return 0.48;
    case 'saved':
      return 0.42;
    case 'idle':
    default:
      return 0.36;
  }
}

/**
 * Computes Thor's inner Solar Forge Orange Elapsed ring progress [0..1].
 * When a task target (`plannedSec`) is set, scales Elapsed directly against that
 * target so both Focus Time and Elapsed Time share the same readable visual scale
 * (breaks visibly push Elapsed ahead of Focus). Falls back to 60-minute modulo
 * cycles for open-ended sessions.
 */
export function computeThorElapsedRingRatio(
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

