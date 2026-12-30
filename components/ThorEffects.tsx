'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Volume2, VolumeX, Zap } from 'lucide-react';
import { fbm2D } from '@/lib/doctor-doom-fx';
import { createThorAudioEngine, type ThorAudioEngine } from '@/lib/thor-audio';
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
  THOR_COLORS,
  THOR_STORAGE_KEYS,
  THOR_THEME_ID,
  THOR_WATCH_STYLES,
  THOR_WATCH_WINDOWS,
  type ThorFocusState,
  type ThorLightningSegment,
  type ThorWatchStyle,
} from '@/lib/thor-fx';
import { THEME_CHANGE_EVENT, type ThemeChangeEventDetail } from './ThemeToggle';

interface StormCloud {
  x: number;
  y: number;
  vx: number;
  scaleX: number;
  scaleY: number;
  alpha: number;
  variant: 0 | 1;
}

interface RainStreak {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

interface StormMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  life: number;
  maxLife: number;
  /** 0 = distant sharp fleck, 1 = mid spark, 2 = foreground soft bokeh */
  depth: 0 | 1 | 2;
  tone: 'steel' | 'plasma' | 'gold';
  swayPhase: number;
  swayAmp: number;
  ballistic?: boolean;
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  age: number;
  life: number;
  gold?: boolean;
}

interface ImpactBloom {
  x: number;
  y: number;
  age: number;
  life: number;
  radius: number;
}

interface TremorState {
  age: number;
  duration: number;
  magnitude: number;
}

interface AmbientBolt {
  segments: ThorLightningSegment[];
  age: number;
  life: number;
  peakAlpha: number;
  tint: 'plasma' | 'gold' | 'white';
  originX: number;
  originY: number;
  scatterStrength: number;
  distant?: boolean;
  leaderRatio?: number;
}

let sharedThorAudio: ThorAudioEngine | null = null;
function getSharedThorAudio(): ThorAudioEngine | null {
  if (typeof window === 'undefined') return null;
  if (!sharedThorAudio) {
    sharedThorAudio = createThorAudioEngine();
  }
  return sharedThorAudio;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReduced(mq.matches);
    Promise.resolve().then(apply);
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, []);
  return reduced;
}

/**
 * Tracks whether the active theme is Thor · God of Thunder.
 * Uses the exact shared `THEME_CHANGE_EVENT` ('ruvo-theme-change') so clicking
 * Thor reliably fires the steel-slash reveal and opening thunder surge.
 */
export function useIsThorTheme(): {
  isThor: boolean;
  activationSeq: number;
  switchActivatedSeq: number;
} {
  const [state, setState] = useState({
    isThor: false,
    activationSeq: 0,
    switchActivatedSeq: 0,
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const initialIsThor = isThorSurface(document.documentElement.getAttribute('data-surface'));
    if (initialIsThor) {
      Promise.resolve().then(() => {
        setState((prev) =>
          prev.isThor
            ? prev
            : { isThor: true, activationSeq: prev.activationSeq + 1, switchActivatedSeq: prev.switchActivatedSeq }
        );
      });
    }

    const onThemeChange = (event: Event) => {
      const detail = (event as CustomEvent<ThemeChangeEventDetail>).detail;
      const nextSurface = detail?.surface ?? document.documentElement.getAttribute('data-surface');
      const nextIsThor = nextSurface === THOR_THEME_ID;
      setState((prev) => {
        if (nextIsThor && !prev.isThor) {
          return {
            isThor: true,
            activationSeq: prev.activationSeq + 1,
            switchActivatedSeq: prev.switchActivatedSeq + 1,
          };
        }
        if (nextIsThor === prev.isThor) return prev;
        return {
          isThor: nextIsThor,
          activationSeq: prev.activationSeq,
          switchActivatedSeq: prev.switchActivatedSeq,
        };
      });
    };

    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
  }, []);

  return state;
}

/**
 * Synthesizes realistic billowing North Sea storm cloud sprites using 4-octave FBM noise.
 * Generated once on an offscreen 160x112 canvas (~6ms) and smoothly hardware-scaled.
 */
function createStormCloudSprite(seed: number, blueTint: boolean): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const W = 160;
  const H = 112;
  const off = document.createElement('canvas');
  off.width = W;
  off.height = H;
  const ctx = off.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(W, H);
  const data = img.data;

  for (let y = 0; y < H; y++) {
    const ny = (y / (H - 1)) * 2 - 1;
    for (let x = 0; x < W; x++) {
      const nx = (x / (W - 1)) * 2 - 1;
      const dist = Math.hypot(nx * 0.96, ny * 1.15);
      const mask = Math.max(0, 1 - dist * dist);
      const n = fbm2D((x / W) * 4.1, (y / H) * 3.1, 4, seed);
      const density = Math.max(0, (n - 0.33) * 1.92) * mask * mask;
      if (density <= 0.005) continue;

      const ridge = Math.max(0, Math.min(1, n * 0.72 + (1 - ny) * 0.22));
      const idx = (y * W + x) * 4;
      if (blueTint) {
        data[idx] = Math.round(14 + ridge * 34);
        data[idx + 1] = Math.round(28 + ridge * 58);
        data[idx + 2] = Math.round(52 + ridge * 92);
      } else {
        data[idx] = Math.round(14 + ridge * 28);
        data[idx + 1] = Math.round(22 + ridge * 38);
        data[idx + 2] = Math.round(36 + ridge * 56);
      }
      data[idx + 3] = Math.min(255, Math.round(density * 168));
    }
  }

  ctx.putImageData(img, 0, 0);
  return off;
}

/**
 * Draws a tapered, stepped-leader-aware lightning segment with 3 progressive width bands.
 */
function drawTaperedStroke(
  ctx: CanvasRenderingContext2D,
  seg: ThorLightningSegment,
  strokeStyle: string,
  widthScale: number,
  alpha: number,
  shadowBlur: number,
  shadowColor: string,
  revealRatio: number
) {
  const pts = seg.points;
  const n = pts.length;
  if (n < 2 || alpha <= 0.004 || revealRatio <= seg.startRatio) return;

  const localReveal = seg.isBranch
    ? Math.max(0, Math.min(1, (revealRatio - seg.startRatio) / Math.max(0.08, 1 - seg.startRatio)))
    : revealRatio;
  const visibleMaxIdx = Math.max(1, Math.floor((n - 1) * localReveal));
  if (visibleMaxIdx < 1) return;

  ctx.strokeStyle = strokeStyle;
  ctx.shadowColor = shadowColor;
  ctx.shadowBlur = shadowBlur;

  const bands = 3;
  for (let b = 0; b < bands; b++) {
    const startIdx = Math.floor((b / bands) * visibleMaxIdx);
    const endIdx = Math.min(visibleMaxIdx, Math.ceil(((b + 1) / bands) * visibleMaxIdx));
    if (endIdx <= startIdx) continue;
    const progress = startIdx / (n - 1);
    const taper = seg.isBranch ? 1 - progress * 0.74 : 1 - progress * 0.5;
    const bandAlpha = alpha * (seg.isBranch ? 1 - progress * 0.34 : 1 - progress * 0.14);

    ctx.beginPath();
    ctx.moveTo(pts[startIdx].x, pts[startIdx].y);
    for (let i = startIdx + 1; i <= endIdx; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.lineWidth = Math.max(0.3, seg.width * widthScale * taper);
    ctx.globalAlpha = bandAlpha;
    ctx.stroke();
  }
}

function drawRealisticThorBolt(ctx: CanvasRenderingContext2D, bolt: AmbientBolt) {
  const normAge = bolt.age / bolt.life;
  const env = computeThorLightningAlpha(normAge) * bolt.peakAlpha;
  if (env <= 0.008) return;

  const reveal = computeThorLeaderReveal(normAge, bolt.leaderRatio ?? 0.085);
  const isGold = bolt.tint === 'gold';
  const isWhite = bolt.tint === 'white';
  const outerGlow = isGold ? THOR_COLORS.gold : isWhite ? THOR_COLORS.smoke : THOR_COLORS.arcBlue;
  const sheath = isGold ? THOR_COLORS.goldLight : isWhite ? '#E2EFFD' : THOR_COLORS.plasmaSheath;
  const distantScale = bolt.distant ? 0.54 : 1;

  const smokeFactor =
    normAge > 0.22 && reveal >= 0.99
      ? Math.max(0, 1 - (normAge - 0.22) / 0.78) * 0.24 * bolt.peakAlpha
      : 0;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const seg of bolt.segments) {
    if (seg.points.length < 2) continue;
    const segAlpha = env * seg.alpha * distantScale;

    if (smokeFactor > 0.01 && seg.depth === 0 && !bolt.distant) {
      drawTaperedStroke(ctx, seg, THOR_COLORS.smoke, 4.1, smokeFactor, 20, THOR_COLORS.deep, 1);
    }

    drawTaperedStroke(
      ctx,
      seg,
      outerGlow,
      bolt.distant ? 3.4 : 2.6,
      segAlpha * (bolt.distant ? 0.3 : 0.36),
      bolt.distant ? 24 : seg.depth === 0 ? 18 : seg.depth === 1 ? 10 : 5,
      outerGlow,
      reveal
    );

    drawTaperedStroke(
      ctx,
      seg,
      sheath,
      1.18,
      segAlpha * 0.74,
      seg.depth === 0 ? 8 : 4,
      sheath,
      reveal
    );

    if (!bolt.distant) {
      drawTaperedStroke(
        ctx,
        seg,
        THOR_COLORS.plasmaCore,
        0.52,
        Math.min(1, segAlpha * 1.06),
        0,
        'transparent',
        reveal
      );
    }
  }

  ctx.restore();
}

/**
 * Full-viewport Thor · God of Thunder atmosphere matching Doctor Doom's layered architecture:
 * - z-[2]  Cinema lens vignette framing the entire workspace
 * - z-[3]  Volumetric FBM North Sea storm cloud deck + directional flash illumination + distant bolts
 * - z-[22] Forged Uru-steel & antique-gold hairline viewport corner brackets (desktop)
 * - z-[25] mix-blend-screen foreground canvas: slanted drizzle catching flashes, stepped-leader
 *          lightning with ozone smoke & restrike flicker, impact blooms, pressure waves, bokeh
 *          sparks, and click-reactive electrostatic arcs across every button/card/div on the site
 * - Subtle #top main micro-tremor on close heavy strikes (auto-cleared when dialogs open)
 * - z-[40] Quiet opt-in Web Audio thunder/rain toggle (strictly OFF by default)
 * - z-[60] Monumental "THOR · ASGARDIAN STORM" steel-slash intro on user switch
 */
export function ThorAmbientFX() {
  const { isThor, activationSeq, switchActivatedSeq } = useIsThorTheme();
  const reducedMotion = usePrefersReducedMotion();
  const mistCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const boltCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const triggerSurgeRef = useRef<(() => void) | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);

  // Cleanly stop audio when leaving Thor
  useEffect(() => {
    if (!isThor && sharedThorAudio) {
      sharedThorAudio.disable();
      Promise.resolve().then(() => setSoundEnabled(false));
    }
  }, [isThor]);

  // Monumental intro reveal strictly on user theme switch into Thor
  useEffect(() => {
    if (!isThor || reducedMotion || switchActivatedSeq === 0) return;
    const startTimer = window.setTimeout(() => setShowIntro(true), 0);
    const endTimer = window.setTimeout(() => setShowIntro(false), 2150);
    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(endTimer);
      Promise.resolve().then(() => setShowIntro(false));
    };
  }, [isThor, switchActivatedSeq, reducedMotion]);

  // Opening storm surge whenever Thor activates
  useEffect(() => {
    if (isThor && !reducedMotion && activationSeq > 0) {
      const timer = window.setTimeout(() => {
        triggerSurgeRef.current?.();
      }, 65);
      return () => window.clearTimeout(timer);
    }
  }, [isThor, activationSeq, reducedMotion]);

  useEffect(() => {
    if (!isThor || reducedMotion) return;
    const mistCanvas = mistCanvasRef.current;
    const boltCanvas = boltCanvasRef.current;
    if (!mistCanvas || !boltCanvas) return;
    const mCtx = mistCanvas.getContext('2d');
    const bCtx = boltCanvas.getContext('2d');
    if (!mCtx || !bCtx) return;

    const tremorTarget = document.querySelector<HTMLElement>('#top main');

    const cloudSlate = createStormCloudSprite(4109, false);
    const cloudBlue = createStormCloudSprite(8821, true);

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);

      mistCanvas.width = Math.max(1, Math.floor(width * dpr));
      mistCanvas.height = Math.max(1, Math.floor(height * dpr));
      mCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      boltCanvas.width = Math.max(1, Math.floor(width * dpr));
      boltCanvas.height = Math.max(1, Math.floor(height * dpr));
      bCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const clouds: StormCloud[] = [
      { x: width * 0.14, y: height * 0.08, vx: 9.2, scaleX: 5.4, scaleY: 3.1, alpha: 0.72, variant: 0 },
      { x: width * 0.5, y: height * 0.04, vx: 6.1, scaleX: 6.3, scaleY: 3.4, alpha: 0.62, variant: 1 },
      { x: width * 0.86, y: height * 0.12, vx: 11.2, scaleX: 5.5, scaleY: 3.0, alpha: 0.68, variant: 1 },
      { x: width * 0.18, y: height * 0.94, vx: 7.2, scaleX: 5.4, scaleY: 2.8, alpha: 0.58, variant: 1 },
      { x: width * 0.82, y: height * 0.95, vx: 8.6, scaleX: 5.6, scaleY: 2.9, alpha: 0.54, variant: 0 },
    ];

    // Subtle slanted cold North Sea drizzle catching lightning flashes
    const rain: RainStreak[] = Array.from({ length: 44 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      len: 14 + Math.random() * 20,
      speed: 450 + Math.random() * 270,
      alpha: 0.036 + Math.random() * 0.048,
    }));

    const bolts: AmbientBolt[] = [];
    const motes: StormMote[] = [];
    const waves: ShockwaveRing[] = [];
    const blooms: ImpactBloom[] = [];
    let tremor: TremorState | null = null;
    let nextStrikeIn = 3.0 + Math.random() * 2.8;
    let nextSheetIn = 6.0 + Math.random() * 4.4;

    const triggerTremor = (magnitude: number, duration = 0.24) => {
      if (!tremorTarget) return;
      tremor = { age: 0, duration, magnitude };
    };

    const spawnMote = (edgeOnly = true, customX?: number, customY?: number, ballistic = false) => {
      if (motes.length > 74) return;
      const depthRoll = Math.random();
      const depth: 0 | 1 | 2 = ballistic ? 1 : depthRoll < 0.45 ? 0 : depthRoll < 0.84 ? 1 : 2;
      let x = customX ?? Math.random() * width;
      if (customX === undefined && edgeOnly) {
        const leftSide = Math.random() < 0.5;
        x = leftSide ? Math.random() * width * 0.28 : width * 0.72 + Math.random() * width * 0.28;
      }
      const y = customY ?? (ballistic ? height * 0.5 : height * (0.16 + Math.random() * 0.88));
      const speed = ballistic
        ? 58 + Math.random() * 165
        : depth === 0
        ? 8 + Math.random() * 11
        : depth === 1
        ? 14 + Math.random() * 16
        : 22 + Math.random() * 18;
      const angle = ballistic ? Math.random() * Math.PI * 2 : -Math.PI * 0.5 + (Math.random() - 0.5) * 0.42;
      const toneRoll = Math.random();
      const tone: 'steel' | 'plasma' | 'gold' = ballistic
        ? toneRoll < 0.72
          ? 'plasma'
          : 'gold'
        : toneRoll < 0.48
        ? 'steel'
        : toneRoll < 0.84
        ? 'plasma'
        : 'gold';

      motes.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: ballistic
          ? 0.9 + Math.random() * 1.4
          : depth === 0
          ? 0.6 + Math.random() * 0.65
          : depth === 1
          ? 1.0 + Math.random() * 1.25
          : 3.4 + Math.random() * 4.2,
        alpha: ballistic
          ? 0.94
          : depth === 0
          ? 0.2 + Math.random() * 0.22
          : depth === 1
          ? 0.24 + Math.random() * 0.24
          : 0.08 + Math.random() * 0.08,
        life: 0,
        maxLife: ballistic ? 0.3 + Math.random() * 0.28 : 5.5 + Math.random() * 6.5,
        depth,
        tone,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: depth === 2 ? 16 : depth === 1 ? 9 : 4,
        ballistic,
      });
    };

    const spawnSheetLightning = () => {
      const originX = width * (0.14 + Math.random() * 0.72);
      const originY = height * (0.02 + Math.random() * 0.16);
      bolts.push({
        segments: generateThorLightningBolt(
          originX,
          -14,
          originX + (Math.random() - 0.5) * width * 0.3,
          height * (0.2 + Math.random() * 0.18),
          { generations: 5, jitter: 0.28, branchChance: 0.45, maxBranchDepth: 2, baseWidth: 2.0 }
        ),
        age: 0,
        life: 0.68 + Math.random() * 0.24,
        peakAlpha: 0.62,
        tint: 'plasma',
        originX,
        originY,
        scatterStrength: 0.44,
        distant: true,
        leaderRatio: 0.06,
      });
      sharedThorAudio?.playThunder(0.32);
    };

    const spawnAtmosphericStrike = () => {
      const pattern = Math.floor(Math.random() * 3);
      let x1 = 0;
      let y1 = -16;
      let x2 = 0;
      let y2 = 0;
      if (pattern === 0) {
        x1 = width * (0.74 + Math.random() * 0.22);
        x2 = width * (0.62 + Math.random() * 0.3);
        y2 = height * (0.34 + Math.random() * 0.3);
      } else if (pattern === 1) {
        x1 = width * (0.03 + Math.random() * 0.16);
        x2 = width * (0.06 + Math.random() * 0.22);
        y2 = height * (0.36 + Math.random() * 0.3);
      } else {
        x1 = width + 12;
        y1 = height * (0.5 + Math.random() * 0.26);
        x2 = width * (0.68 + Math.random() * 0.22);
        y2 = height * (0.72 + Math.random() * 0.22);
      }

      const isHeavy = Math.random() < 0.34;
      bolts.push({
        segments: generateThorLightningBolt(x1, y1, x2, y2, {
          generations: 5,
          jitter: 0.26,
          branchChance: isHeavy ? 0.56 : 0.4,
          maxBranchDepth: 2,
          baseWidth: isHeavy ? 2.6 : 1.85,
        }),
        age: 0,
        life: isHeavy ? 0.78 : 0.56 + Math.random() * 0.18,
        peakAlpha: isHeavy ? 0.96 : 0.78,
        tint: 'plasma',
        originX: (x1 + x2) * 0.5,
        originY: Math.max(0, Math.min(y1, y2) + 32),
        scatterStrength: isHeavy ? 0.54 : 0.3,
        leaderRatio: 0.09,
      });

      blooms.push({
        x: x2,
        y: y2,
        age: 0,
        life: isHeavy ? 0.52 : 0.34,
        radius: isHeavy ? 74 : 46,
      });

      const sparkCount = isHeavy ? 12 : 6;
      for (let i = 0; i < sparkCount; i++) {
        spawnMote(false, x2 + (Math.random() - 0.5) * 24, y2 + (Math.random() - 0.5) * 24, true);
      }
      if (isHeavy) {
        triggerTremor(1.85, 0.24);
        sharedThorAudio?.playSplitSnap(0.7);
        sharedThorAudio?.playThunder(0.88);
      } else {
        sharedThorAudio?.playThunder(0.42);
      }
    };

    const spawnActivationStorm = () => {
      const cx = width * 0.5;
      const cy = height * 0.4;

      bolts.push({
        segments: generateThorLightningBolt(width * 0.72, -18, cx, cy, {
          generations: 6,
          jitter: 0.25,
          branchChance: 0.58,
          maxBranchDepth: 2,
          baseWidth: 2.9,
        }),
        age: 0,
        life: 1.05,
        peakAlpha: 1,
        tint: 'plasma',
        originX: width * 0.62,
        originY: height * 0.14,
        scatterStrength: 0.64,
        leaderRatio: 0.11,
      });
      bolts.push({
        segments: generateThorLightningBolt(width * 0.18, -18, width * 0.3, height * 0.46, {
          generations: 5,
          jitter: 0.27,
          branchChance: 0.48,
          maxBranchDepth: 2,
          baseWidth: 2.1,
        }),
        age: 0,
        life: 0.86,
        peakAlpha: 0.78,
        tint: 'plasma',
        originX: width * 0.22,
        originY: height * 0.1,
        scatterStrength: 0.38,
        distant: true,
        leaderRatio: 0.08,
      });
      blooms.push({ x: cx, y: cy, age: 0, life: 0.65, radius: 112 });
      waves.push({
        x: cx,
        y: cy,
        radius: 18,
        maxRadius: Math.hypot(width, height) * 0.48,
        age: 0,
        life: 0.92,
      });
      waves.push({
        x: cx,
        y: cy,
        radius: 12,
        maxRadius: Math.hypot(width, height) * 0.28,
        age: 0,
        life: 0.72,
        gold: true,
      });
      for (let i = 0; i < 20; i++) {
        spawnMote(false, cx + (Math.random() - 0.5) * 60, cy + (Math.random() - 0.5) * 60, true);
      }
      triggerTremor(2.15, 0.3);
      sharedThorAudio?.playSplitSnap(0.9);
      sharedThorAudio?.playThunder(1.0);
    };

    triggerSurgeRef.current = spawnActivationStorm;

    for (let i = 0; i < 26; i++) {
      spawnMote(true, undefined, Math.random() * height);
    }

    // Click-reactive electrostatic micro-arcs, pressure ripple & sparks across ANY clicked button/card/div
    const onPointerDown = (e: PointerEvent) => {
      if (document.hidden) return;
      const target = e.target;
      if (!(target instanceof Element)) return;
      const interactive = target.closest('button, [role="button"], a') as HTMLElement | null;
      if (!interactive || interactive.getAttribute('data-thor-audio-toggle') === 'true') return;

      const rect = interactive.getBoundingClientRect();
      const ox = e.clientX;
      const oy = e.clientY;
      const edgeX = Math.random() < 0.5 ? rect.left : rect.right;
      const edgeY = rect.top + Math.random() * rect.height;
      bolts.push({
        segments: generateThorLightningBolt(ox, oy, edgeX, edgeY, {
          generations: 3,
          jitter: 0.34,
          branchChance: 0.42,
          maxBranchDepth: 1,
          baseWidth: 1.15,
        }),
        age: 0,
        life: 0.25,
        peakAlpha: 0.85,
        tint: 'plasma',
        originX: ox,
        originY: oy,
        scatterStrength: 0.09,
        leaderRatio: 0.03,
      });
      waves.push({
        x: ox,
        y: oy,
        radius: 6,
        maxRadius: 46,
        age: 0,
        life: 0.38,
      });
      for (let i = 0; i < 5; i++) {
        spawnMote(false, ox, oy, true);
      }
      sharedThorAudio?.playClickSpark();
    };

    let rafId = 0;
    let lastTs = performance.now();

    const frame = (ts: number) => {
      rafId = window.requestAnimationFrame(frame);
      if (document.hidden) {
        lastTs = ts;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      if (tremor && tremorTarget) {
        if (document.querySelector('[role="dialog"]')) {
          tremorTarget.style.transform = '';
          tremor = null;
        } else {
          tremor.age += dt;
          const offset = computeThorTremorOffset(tremor.age, tremor.duration, tremor.magnitude);
          if (offset.x === 0 && offset.y === 0) {
            tremorTarget.style.transform = '';
            tremor = null;
          } else {
            tremorTarget.style.transform = `translate3d(${offset.x.toFixed(2)}px, ${offset.y.toFixed(2)}px, 0)`;
          }
        }
      }

      nextStrikeIn -= dt;
      if (nextStrikeIn <= 0) {
        spawnAtmosphericStrike();
        nextStrikeIn = 5.6 + Math.random() * 5.2;
      }
      nextSheetIn -= dt;
      if (nextSheetIn <= 0) {
        spawnSheetLightning();
        nextSheetIn = 7.8 + Math.random() * 5.8;
      }

      if (motes.length < 30 && Math.random() < dt * 3.4) {
        spawnMote(true);
      }

      let peakSkyFlash = 0;
      for (const b of bolts) {
        const s = computeThorCloudIllumination(b.age / b.life) * b.scatterStrength;
        if (s > peakSkyFlash) peakSkyFlash = s;
      }

      // --- Layer 1 (z-[3]): Volumetric FBM Storm Clouds + Directional Flash Illumination + Sheet Lightning ---
      mCtx.clearRect(0, 0, width, height);

      for (const cloud of clouds) {
        cloud.x += cloud.vx * dt;
        const drawW = 160 * cloud.scaleX;
        const drawH = 112 * cloud.scaleY;
        if (cloud.x - drawW * 0.5 > width + 60) {
          cloud.x = -drawW * 0.5 - 40;
        }
        const sprite = cloud.variant === 1 ? cloudBlue : cloudSlate;
        if (!sprite) continue;
        mCtx.save();
        mCtx.globalAlpha = cloud.alpha;
        mCtx.drawImage(sprite, cloud.x - drawW * 0.5, cloud.y - drawH * 0.5, drawW, drawH);
        mCtx.restore();
      }

      for (const b of bolts) {
        const scatter = computeThorCloudIllumination(b.age / b.life) * b.scatterStrength;
        if (scatter <= 0.008) continue;
        const rad = Math.max(width, height) * (b.distant ? 0.58 : 0.46);
        const grad = mCtx.createRadialGradient(b.originX, b.originY, 0, b.originX, b.originY, rad);
        grad.addColorStop(0, `rgba(168, 220, 255, ${scatter * 0.38})`);
        grad.addColorStop(0.32, `rgba(43, 155, 255, ${scatter * 0.17})`);
        grad.addColorStop(1, 'rgba(7, 17, 34, 0)');
        mCtx.fillStyle = grad;
        mCtx.fillRect(0, 0, width, height);
      }

      for (const b of bolts) {
        if (b.distant) drawRealisticThorBolt(mCtx, b);
      }

      // --- Layer 2 (z-[25] mix-blend-screen): Rain, Pressure Waves, Impact Blooms, Bokeh Sparks & Foreground Bolts ---
      bCtx.clearRect(0, 0, width, height);

      bCtx.save();
      bCtx.lineCap = 'round';
      bCtx.lineWidth = 0.85;
      const rainBoost = 1 + peakSkyFlash * 3.8;
      bCtx.strokeStyle =
        peakSkyFlash > 0.12 ? 'rgba(184, 230, 255, 0.92)' : 'rgba(142, 164, 192, 0.8)';
      for (const drop of rain) {
        drop.x -= drop.speed * 0.18 * dt;
        drop.y += drop.speed * dt;
        if (drop.y > height + 30 || drop.x < -30) {
          drop.x = Math.random() * (width + 180);
          drop.y = -20 - Math.random() * 60;
        }
        bCtx.globalAlpha = Math.min(0.28, drop.alpha * rainBoost);
        bCtx.beginPath();
        bCtx.moveTo(drop.x, drop.y);
        bCtx.lineTo(drop.x - drop.len * 0.18, drop.y + drop.len);
        bCtx.stroke();
      }
      bCtx.restore();

      for (let i = waves.length - 1; i >= 0; i--) {
        const w = waves[i];
        w.age += dt;
        if (w.age >= w.life) {
          waves.splice(i, 1);
          continue;
        }
        const t = w.age / w.life;
        const eased = 1 - (1 - t) * (1 - t) * (1 - t);
        const r = w.radius + (w.maxRadius - w.radius) * eased;
        bCtx.save();
        bCtx.strokeStyle = w.gold ? THOR_COLORS.goldLight : THOR_COLORS.plasmaSheath;
        bCtx.globalAlpha = (1 - t) * (w.gold ? 0.24 : 0.22);
        bCtx.lineWidth = Math.max(0.6, 1.8 * (1 - t));
        bCtx.beginPath();
        bCtx.arc(w.x, w.y, r, 0, Math.PI * 2);
        bCtx.stroke();
        bCtx.restore();
      }

      for (let i = blooms.length - 1; i >= 0; i--) {
        const bl = blooms[i];
        bl.age += dt;
        if (bl.age >= bl.life) {
          blooms.splice(i, 1);
          continue;
        }
        const t = bl.age / bl.life;
        const env = (1 - t) * (1 - t);
        const grad = bCtx.createRadialGradient(bl.x, bl.y, 0, bl.x, bl.y, bl.radius * (0.5 + t * 0.6));
        grad.addColorStop(0, `rgba(244, 250, 255, ${env * 0.46})`);
        grad.addColorStop(0.28, `rgba(43, 155, 255, ${env * 0.26})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        bCtx.fillStyle = grad;
        bCtx.beginPath();
        bCtx.arc(bl.x, bl.y, bl.radius * (0.5 + t * 0.6), 0, Math.PI * 2);
        bCtx.fill();
      }

      for (let i = motes.length - 1; i >= 0; i--) {
        const p = motes[i];
        p.life += dt;
        if (p.life >= p.maxLife || p.y < -30 || p.x < -40 || p.x > width + 40) {
          motes.splice(i, 1);
          continue;
        }
        if (p.ballistic) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= 0.94;
          p.vy = p.vy * 0.94 + 42 * dt;
        } else {
          p.x += (p.vx + Math.sin(ts * 0.0009 + p.swayPhase) * p.swayAmp) * dt;
          p.y += p.vy * dt;
        }
        const t = p.life / p.maxLife;
        const env = p.ballistic ? 1 - t : Math.sin(Math.min(1, t) * Math.PI);
        const fill =
          p.tone === 'gold'
            ? THOR_COLORS.goldLight
            : p.tone === 'plasma'
            ? THOR_COLORS.plasmaSheath
            : THOR_COLORS.steel;

        bCtx.save();
        bCtx.globalAlpha = p.alpha * env;
        if (p.depth === 2) {
          const g = bCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 2);
          g.addColorStop(0, fill);
          g.addColorStop(0.5, fill);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          bCtx.fillStyle = g;
          bCtx.beginPath();
          bCtx.arc(p.x, p.y, p.r * 2, 0, Math.PI * 2);
          bCtx.fill();
        } else {
          bCtx.fillStyle = fill;
          if (p.tone === 'plasma' || p.ballistic) {
            bCtx.shadowColor = p.tone === 'gold' ? THOR_COLORS.gold : THOR_COLORS.arcBlue;
            bCtx.shadowBlur = p.ballistic ? 8 : 5;
          }
          bCtx.beginPath();
          bCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          bCtx.fill();
        }
        bCtx.restore();
      }

      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.age += dt;
        if (b.age >= b.life) {
          bolts.splice(i, 1);
          continue;
        }
        if (!b.distant) drawRealisticThorBolt(bCtx, b);
      }
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    rafId = window.requestAnimationFrame(frame);

    return () => {
      triggerSurgeRef.current = null;
      if (tremorTarget) tremorTarget.style.transform = '';
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [isThor, reducedMotion]);

  if (!isThor) return null;

  const handleToggleAudio = () => {
    const engine = getSharedThorAudio();
    if (!engine) return;
    if (soundEnabled) {
      engine.disable();
      setSoundEnabled(false);
      try {
        window.localStorage.setItem(THOR_STORAGE_KEYS.SOUND_ENABLED, 'false');
      } catch {
        // ignore
      }
    } else {
      const ok = engine.enable();
      if (ok) {
        setSoundEnabled(true);
        engine.playThunder(0.5);
        try {
          window.localStorage.setItem(THOR_STORAGE_KEYS.SOUND_ENABLED, 'true');
        } catch {
          // ignore
        }
      }
    }
  };

  return (
    <>
      {/* Cinema lens vignette framing the forged Uru-steel workspace */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[2]"
        style={{
          background:
            'radial-gradient(ellipse 84% 78% at 50% 42%, transparent 46%, rgba(2, 5, 11, 0.64) 100%)',
        }}
      />

      {/* Volumetric FBM North Sea storm cloud deck & directional flash illumination */}
      {!reducedMotion && (
        <canvas
          ref={mistCanvasRef}
          aria-hidden="true"
          data-testid="thor-cloud-canvas"
          className="pointer-events-none fixed inset-0 z-[3] w-full h-full"
        />
      )}

      {/* Subtle forged-steel & antique-gold hairline viewport corner brackets */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-3 z-[22] opacity-50 hidden sm:block">
        <span className="absolute top-0 left-0 w-5 h-5 border-t border-l border-[#8EA4C0]/45" />
        <span className="absolute top-0 right-0 w-5 h-5 border-t border-r border-[#C9A048]/50" />
        <span className="absolute bottom-0 left-0 w-5 h-5 border-b border-l border-[#C9A048]/45" />
        <span className="absolute bottom-0 right-0 w-5 h-5 border-b border-r border-[#8EA4C0]/45" />
      </div>

      {/* Foreground stepped-leader lightning, slanted drizzle, impact blooms, pressure waves & click sparks */}
      {!reducedMotion && (
        <canvas
          ref={boltCanvasRef}
          aria-hidden="true"
          data-testid="thor-ambient-canvas"
          className="pointer-events-none fixed inset-0 z-[25] w-full h-full mix-blend-screen"
        />
      )}

      {/* Monumental "THOR · ASGARDIAN STORM" steel-slash reveal when switching into Thor */}
      {showIntro && (
        <div
          aria-hidden="true"
          data-testid="thor-intro-overlay"
          className="thor-intro-overlay pointer-events-none fixed inset-0 z-[60] overflow-hidden flex items-center justify-center"
        >
          <div className="thor-intro-slash" />
          <div className="thor-intro-wordmark font-mono text-xs sm:text-sm tracking-[0.72em] pl-[0.72em] uppercase text-[#E8CB7D]">
            THOR · ASGARDIAN STORM
          </div>
        </div>
      )}

      {/* Discreet opt-in mute/unmute storm audio toggle (strictly OFF by default) */}
      <button
        type="button"
        data-thor-audio-toggle="true"
        aria-pressed={soundEnabled}
        aria-label={soundEnabled ? 'Mute Thor storm sound' : 'Unmute Thor storm sound'}
        title={soundEnabled ? 'Sound on — click to mute' : 'Muted — click to enable storm sound'}
        onClick={handleToggleAudio}
        className="fixed bottom-4 right-4 z-[40] inline-flex items-center gap-1.5 rounded-lg border border-[#2A3E5E] bg-[#080C16]/90 backdrop-blur-sm px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-[0.16em] text-[#9EB4CF] hover:border-[#C9A048]/60 hover:text-[#E8CB7D] shadow-[0_8px_24px_rgba(0,0,0,0.55)] transition-colors cursor-pointer"
      >
        {soundEnabled ? (
          <Volume2 className="w-3.5 h-3.5 text-[#3B9EFF]" aria-hidden="true" />
        ) : (
          <VolumeX className="w-3.5 h-3.5 text-[#8EA4C0]" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">{soundEnabled ? 'Mute Sound' : 'Sound Off'}</span>
      </button>
    </>
  );
}

export interface ThorWatchSwitcherProps {
  watchStyle: ThorWatchStyle;
  onSelectStyle: (style: ThorWatchStyle) => void;
}

export function ThorWatchSwitcher({ watchStyle, onSelectStyle }: ThorWatchSwitcherProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Thor watch style"
      className="inline-flex items-center gap-0.5 p-1 rounded-xl border border-[#2A3E5E] bg-[#080C16]"
    >
      {THOR_WATCH_STYLES.map((opt) => {
        const active = watchStyle === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            data-testid={`thor-watch-style-${opt.id}`}
            title={opt.hint}
            onClick={() => onSelectStyle(opt.id)}
            style={
              active
                ? {
                    backgroundColor: '#0E2444',
                    color: '#EDF2F9',
                    boxShadow:
                      'inset 0 0 0 1px rgba(43, 155, 255, 0.72), 0 0 14px rgba(43, 155, 255, 0.28)',
                  }
                : undefined
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all duration-200 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'font-semibold'
                : 'font-medium text-[#9EB4CF] hover:text-[#EDF2F9] hover:bg-white/5'
            }`}
          >
            {opt.id === 'asgardian' && (
              <Zap
                className={`w-3.5 h-3.5 shrink-0 transition-colors duration-200 ${
                  active ? 'text-[#5DB6FF]' : 'text-[#5B8FC9]'
                }`}
                aria-hidden="true"
              />
            )}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface ThorWatchProps {
  watchFocusLabel: string;
  watchFocusSec: number;
  watchFocusClockText: string;
  sharedElapsedClockText: string;
  sharedElapsedSec?: number;
  plannedSec?: number | null;
  focusedRatio: number;
  elapsedRatio: number;
  focusedHoursCompleted: number;
  isRunning: boolean;
  isPaused: boolean;
  isFinished: boolean;
  isSavedStopped: boolean;
  isOverTarget: boolean;
}

const THOR_DIAL_CX = THOR_WATCH_WINDOWS.crystalCenterX;
const THOR_DIAL_CY = THOR_WATCH_WINDOWS.crystalCenterY;
const THOR_OUTER_R = THOR_WATCH_WINDOWS.outerFocusRadius;
const THOR_INNER_R = THOR_WATCH_WINDOWS.innerElapsedRadius;
const THOR_OUTER_C = 2 * Math.PI * THOR_OUTER_R;
const THOR_INNER_C = 2 * Math.PI * THOR_INNER_R;

/**
 * Native 1080×1080 studio-sharp 3D Thor watch (`/assets/thor-asgardian-bezel.png`)
 * with unobstructed 60fps dual progress arcs (Stormbreaker Cyan Focus Time +
 * Solar Forge Orange Elapsed Time) tucked seamlessly behind the 6 o'clock
 * Mjölnir medallion, critically damped sapphire crystal glare, and crisp
 * metallic silver-ice tabular readouts.
 */
export function ThorWatch({
  watchFocusLabel,
  watchFocusSec,
  watchFocusClockText,
  sharedElapsedClockText,
  sharedElapsedSec,
  plannedSec,
  focusedRatio,
  elapsedRatio,
  focusedHoursCompleted,
  isRunning,
  isPaused,
  isFinished,
  isSavedStopped,
  isOverTarget,
}: ThorWatchProps) {
  const reducedMotion = usePrefersReducedMotion();
  const watchFrameRef = useRef<HTMLDivElement | null>(null);
  const auraBackdropRef = useRef<HTMLDivElement | null>(null);
  const glareGradRef = useRef<SVGLinearGradientElement | null>(null);
  const crystalLuminanceRef = useRef<SVGCircleElement | null>(null);
  const sweepReticleRef = useRef<SVGGElement | null>(null);
  const anchorSecRef = useRef(watchFocusSec);
  const anchorWallMsRef = useRef(0);
  const targetGlintDegRef = useRef(-32);
  const currentGlintDegRef = useRef(-32);
  const glintRafRef = useRef<number | null>(null);

  const watchState: ThorFocusState = isFinished
    ? 'finished'
    : isOverTarget
    ? 'overtime'
    : isPaused
    ? 'paused'
    : isRunning
    ? 'running'
    : isSavedStopped
    ? 'saved'
    : 'idle';

  const statusPalette = getThorStatusPalette(watchState);
  const effectiveElapsedRatio =
    typeof sharedElapsedSec === 'number'
      ? computeThorElapsedRingRatio(sharedElapsedSec, plannedSec)
      : elapsedRatio;
  const outerOffset = computeThorArcDashOffset(focusedRatio, THOR_OUTER_C);
  const innerOffset = computeThorArcDashOffset(effectiveElapsedRatio, THOR_INNER_C);
  const hasVisibleFocusArc = isRunning || isPaused || isFinished || focusedRatio > 0;
  const hasVisibleElapsedArc = effectiveElapsedRatio > 0;

  useEffect(() => {
    anchorSecRef.current = watchFocusSec;
    anchorWallMsRef.current = performance.now();
  }, [watchFocusSec, isRunning]);

  // Smooth 60fps sweeping reticle + subtle optical sapphire breath (zero React re-renders)
  useEffect(() => {
    if (reducedMotion || !isRunning) {
      if (sweepReticleRef.current) {
        const restAngle = computeThorContinuousSweepAngle(watchFocusSec);
        sweepReticleRef.current.style.transform = `rotate(${restAngle}deg)`;
      }
      if (crystalLuminanceRef.current) {
        crystalLuminanceRef.current.style.opacity = String(
          computeThorSapphireBreath(watchState, 0)
        );
      }
      if (auraBackdropRef.current) {
        auraBackdropRef.current.style.opacity = watchState === 'paused' ? '0.68' : '0.86';
      }
      return;
    }

    let rafId = 0;
    const startMs = performance.now();
    anchorWallMsRef.current = startMs;

    const tick = (now: number) => {
      const elapsedSec = (now - startMs) / 1000;
      const deltaSec = Math.min(1.08, Math.max(0, (now - anchorWallMsRef.current) / 1000));
      const smoothSec = anchorSecRef.current + deltaSec;
      const sweepAngle = computeThorContinuousSweepAngle(smoothSec);
      const breath = computeThorSapphireBreath(watchState, elapsedSec);

      if (sweepReticleRef.current) {
        sweepReticleRef.current.style.transform = `rotate(${sweepAngle}deg)`;
      }
      if (crystalLuminanceRef.current) {
        crystalLuminanceRef.current.style.opacity = breath.toFixed(4);
      }
      if (auraBackdropRef.current) {
        auraBackdropRef.current.style.opacity = (0.78 + 0.22 * breath).toFixed(4);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [watchState, isRunning, reducedMotion, watchFocusSec]);

  // Critically damped pointer-glare loop so sapphire lens highlights glide like oiled glass
  useEffect(() => {
    return () => {
      if (glintRafRef.current !== null) cancelAnimationFrame(glintRafRef.current);
    };
  }, []);

  const scheduleGlintStep = () => {
    if (glintRafRef.current !== null) return;
    const step = () => {
      const diff = targetGlintDegRef.current - currentGlintDegRef.current;
      if (Math.abs(diff) < 0.08) {
        currentGlintDegRef.current = targetGlintDegRef.current;
        if (glareGradRef.current) {
          glareGradRef.current.setAttribute(
            'gradientTransform',
            `rotate(${currentGlintDegRef.current.toFixed(2)} 0.5 0.5)`
          );
        }
        glintRafRef.current = null;
        return;
      }
      currentGlintDegRef.current += diff * 0.16;
      if (glareGradRef.current) {
        glareGradRef.current.setAttribute(
          'gradientTransform',
          `rotate(${currentGlintDegRef.current.toFixed(2)} 0.5 0.5)`
        );
      }
      glintRafRef.current = requestAnimationFrame(step);
    };
    glintRafRef.current = requestAnimationFrame(step);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || !watchFrameRef.current) return;
    const rect = watchFrameRef.current.getBoundingClientRect();
    targetGlintDegRef.current = computeThorCrystalGlintAngle(
      e.clientX,
      e.clientY,
      rect.left + rect.width * (THOR_DIAL_CX / 1080),
      rect.top + rect.height * (THOR_DIAL_CY / 1080),
      -32
    );
    scheduleGlintStep();
  };

  const handlePointerLeave = () => {
    targetGlintDegRef.current = -32;
    if (!reducedMotion) scheduleGlintStep();
  };

  // Crisp proportional scaling inside the chamfered obsidian clock plate across MM:SS, H:MM:SS, HH:MM:SS
  const digitSizeClass =
    watchFocusSec >= 36000
      ? 'text-[27px] sm:text-[37px]'
      : watchFocusSec >= 3600
      ? 'text-[32px] sm:text-[44px]'
      : 'text-[40px] sm:text-[54px]';

  const initialSweepAngle = computeThorContinuousSweepAngle(watchFocusSec);

  return (
    <div className="mt-4 w-full flex flex-col items-center">
      <p className="mb-1 text-[11px] text-[#9EB4CF] flex flex-wrap items-center justify-center gap-1.5">
        <span className="font-medium text-[#E8CB7D]">Thor · God of Thunder</span>
        <span aria-hidden="true">·</span>
        <span>Asgardian Storm Edition</span>
      </p>

      <div
        ref={watchFrameRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        data-testid="thor-watch"
        data-watch-state={watchState}
        role="img"
        aria-label={`Thor watch showing ${watchFocusClockText} ${watchFocusLabel.toLowerCase()} (${statusPalette.statusText}) and ${sharedElapsedClockText} elapsed`}
        className="relative -mt-1 sm:-mt-2 w-[min(340px,100%)] aspect-square sm:w-[488px] sm:h-[488px] flex items-center justify-center select-none"
      >
        {/* Atmospheric dual-tone rim depth matching left antique-gold bezel & right Stormbreaker cyan */}
        <div
          ref={auraBackdropRef}
          aria-hidden="true"
          className="absolute -inset-16 pointer-events-none transition-opacity duration-500 ease-out"
          style={{
            opacity: watchState === 'paused' ? 0.68 : 0.86,
            background:
              'radial-gradient(circle at 28% 48%, rgba(201, 160, 72, 0.16) 0%, rgba(127, 100, 43, 0.06) 27%, rgba(0, 0, 0, 0) 53%), radial-gradient(circle at 72% 48%, rgba(0, 200, 255, 0.20) 0%, rgba(24, 50, 84, 0.08) 28%, rgba(0, 0, 0, 0) 54%)',
          }}
        />

        {/* Soft elliptical grounded shadow directly beneath the 3D watch */}
        <div
          aria-hidden="true"
          className="absolute inset-6 rounded-full pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 68% 72% at 49% 52%, rgba(0, 0, 0, 0.78) 44%, rgba(0, 0, 0, 0.26) 64%, rgba(0, 0, 0, 0) 80%)',
            transform: 'translateY(10px)',
          }}
        />

        {/* Native 1080×1080 studio-sharp 3D Thor watch chassis with silky feathered straps */}
        <Image
          src="/assets/thor-asgardian-bezel.png"
          alt=""
          fill
          priority
          quality={100}
          sizes="(max-width: 640px) 740px, 1080px"
          referrerPolicy="no-referrer"
          className="z-10 object-contain pointer-events-none select-none"
        />

        {/* Precision dual progress arcs, Mjölnir occlusion mask, sweeping reticle, chamfered readout plates & sapphire glare */}
        <svg
          viewBox="0 0 1080 1080"
          shapeRendering="geometricPrecision"
          aria-hidden="true"
          className="absolute inset-0 z-20 w-full h-full pointer-events-none"
        >
          <defs>
            {/* Conceals both progress arcs seamlessly behind the 6 o'clock 3D Mjölnir medallion */}
            <mask id="thor-mjolnir-mask">
              <rect x="0" y="0" width="1080" height="1080" fill="white" />
              <circle
                cx={THOR_WATCH_WINDOWS.mjolnirMaskX}
                cy={THOR_WATCH_WINDOWS.mjolnirMaskY}
                r={THOR_WATCH_WINDOWS.mjolnirMaskRadius}
                fill="black"
              />
            </mask>

            <clipPath id="thor-sapphire-crystal-clip">
              <circle
                cx={THOR_DIAL_CX}
                cy={THOR_DIAL_CY}
                r={THOR_WATCH_WINDOWS.crystalRadius}
              />
            </clipPath>

            <linearGradient
              ref={glareGradRef}
              id="thor-sapphire-glare-grad"
              x1="10%"
              y1="6%"
              x2="74%"
              y2="72%"
              gradientTransform="rotate(-32 0.5 0.5)"
            >
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.12" />
              <stop offset="28%" stopColor="#E4F6FF" stopOpacity="0.042" />
              <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>

            <radialGradient id="thor-sapphire-depth-grad" cx="50%" cy="48%" r="50%">
              <stop offset="0%" stopColor={statusPalette.stroke} stopOpacity="0.14" />
              <stop offset="52%" stopColor={statusPalette.stroke} stopOpacity="0.05" />
              <stop offset="100%" stopColor="#05080F" stopOpacity="0" />
            </radialGradient>

            <linearGradient id="thor-frame-gold-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F4DA92" />
              <stop offset="34%" stopColor="#C9A048" />
              <stop offset="72%" stopColor="#8F6E2A" />
              <stop offset="100%" stopColor="#5C4416" />
            </linearGradient>

            <linearGradient id="thor-frame-orange-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(240, 122, 40, 0.34)" />
              <stop offset="50%" stopColor="rgba(255, 215, 176, 0.62)" />
              <stop offset="100%" stopColor="rgba(240, 122, 40, 0.34)" />
            </linearGradient>
          </defs>

          {/* Subtle chamber luminance breathing inside glass */}
          <g clipPath="url(#thor-sapphire-crystal-clip)">
            <circle
              ref={crystalLuminanceRef}
              cx={THOR_DIAL_CX}
              cy={THOR_DIAL_CY}
              r="268"
              fill="url(#thor-sapphire-depth-grad)"
              style={{ opacity: computeThorSapphireBreath(watchState, 0), transition: 'opacity 300ms ease-out' }}
            />
          </g>

          {/* 12 o'clock crisp origin tick */}
          <line
            x1={THOR_DIAL_CX}
            y1={THOR_DIAL_CY - THOR_OUTER_R - 12}
            x2={THOR_DIAL_CX}
            y2={THOR_DIAL_CY - THOR_INNER_R + 10}
            stroke="rgba(232, 203, 125, 0.5)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />

          {/* ==================== DUAL PROGRESS RINGS (Tucked Behind Mjölnir) ==================== */}
          <g mask="url(#thor-mjolnir-mask)">
            {/* Outer Focus Time Track */}
            <circle
              cx={THOR_DIAL_CX}
              cy={THOR_DIAL_CY}
              r={THOR_OUTER_R}
              fill="none"
              stroke="rgba(9, 15, 26, 0.72)"
              strokeWidth="17"
            />
            <circle
              cx={THOR_DIAL_CX}
              cy={THOR_DIAL_CY}
              r={THOR_OUTER_R}
              fill="none"
              stroke="rgba(0, 200, 255, 0.16)"
              strokeWidth="13.5"
            />

            {/* Completed full-hour underlay for sessions past 60m */}
            {focusedHoursCompleted > 0 && (
              <circle
                cx={THOR_DIAL_CX}
                cy={THOR_DIAL_CY}
                r={THOR_OUTER_R}
                fill="none"
                stroke={statusPalette.stroke}
                strokeOpacity="0.28"
                strokeWidth="13.5"
              />
            )}

            {/* Outer Focus Time soft plasma bloom */}
            {hasVisibleFocusArc && (
              <circle
                cx={THOR_DIAL_CX}
                cy={THOR_DIAL_CY}
                r={THOR_OUTER_R}
                fill="none"
                stroke={statusPalette.stroke}
                strokeOpacity="0.34"
                strokeWidth="26"
                strokeLinecap="round"
                strokeDasharray={THOR_OUTER_C}
                strokeDashoffset={outerOffset}
                transform={`rotate(-90 ${THOR_DIAL_CX} ${THOR_DIAL_CY})`}
                className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
              />
            )}

            {/* Outer Focus Time crisp main arc */}
            <circle
              data-testid="thor-focus-ring"
              cx={THOR_DIAL_CX}
              cy={THOR_DIAL_CY}
              r={THOR_OUTER_R}
              fill="none"
              stroke={statusPalette.stroke}
              strokeWidth="13.5"
              strokeLinecap="round"
              strokeDasharray={THOR_OUTER_C}
              strokeDashoffset={outerOffset}
              transform={`rotate(-90 ${THOR_DIAL_CX} ${THOR_DIAL_CY})`}
              className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
            />

            {/* Outer Focus Time bright plasma filament core */}
            {hasVisibleFocusArc && (
              <circle
                cx={THOR_DIAL_CX}
                cy={THOR_DIAL_CY}
                r={THOR_OUTER_R}
                fill="none"
                stroke={statusPalette.core}
                strokeOpacity="0.92"
                strokeWidth="4.2"
                strokeLinecap="round"
                strokeDasharray={THOR_OUTER_C}
                strokeDashoffset={outerOffset}
                transform={`rotate(-90 ${THOR_DIAL_CX} ${THOR_DIAL_CY})`}
                className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
              />
            )}

            {/* Inner Elapsed Time Track */}
            <circle
              cx={THOR_DIAL_CX}
              cy={THOR_DIAL_CY}
              r={THOR_INNER_R}
              fill="none"
              stroke="rgba(9, 15, 26, 0.72)"
              strokeWidth="12"
            />
            <circle
              cx={THOR_DIAL_CX}
              cy={THOR_DIAL_CY}
              r={THOR_INNER_R}
              fill="none"
              stroke="rgba(240, 122, 40, 0.16)"
              strokeWidth="8.5"
            />

            {/* Inner Elapsed Time soft forge bloom */}
            {hasVisibleElapsedArc && (
              <circle
                cx={THOR_DIAL_CX}
                cy={THOR_DIAL_CY}
                r={THOR_INNER_R}
                fill="none"
                stroke={THOR_COLORS.elapsed}
                strokeOpacity="0.30"
                strokeWidth="18"
                strokeLinecap="round"
                strokeDasharray={THOR_INNER_C}
                strokeDashoffset={innerOffset}
                transform={`rotate(-90 ${THOR_DIAL_CX} ${THOR_DIAL_CY})`}
                className="transition-[stroke-dashoffset] duration-300 ease-out"
              />
            )}

            {/* Inner Elapsed Time crisp Solar Forge Orange arc */}
            <circle
              data-testid="thor-elapsed-ring"
              cx={THOR_DIAL_CX}
              cy={THOR_DIAL_CY}
              r={THOR_INNER_R}
              fill="none"
              stroke={THOR_COLORS.elapsed}
              strokeWidth="8.5"
              strokeLinecap="round"
              strokeDasharray={THOR_INNER_C}
              strokeDashoffset={innerOffset}
              transform={`rotate(-90 ${THOR_DIAL_CX} ${THOR_DIAL_CY})`}
              className="transition-[stroke-dashoffset] duration-300 ease-out"
            />

            {/* Inner Elapsed Time luminous core filament */}
            {hasVisibleElapsedArc && (
              <circle
                cx={THOR_DIAL_CX}
                cy={THOR_DIAL_CY}
                r={THOR_INNER_R}
                fill="none"
                stroke={THOR_COLORS.elapsedCore}
                strokeOpacity="0.88"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeDasharray={THOR_INNER_C}
                strokeDashoffset={innerOffset}
                transform={`rotate(-90 ${THOR_DIAL_CX} ${THOR_DIAL_CY})`}
                className="transition-[stroke-dashoffset] duration-300 ease-out"
              />
            )}
            {/* 60fps sweeping precision reticle riding the outer Focus track (tucked behind Mjölnir, zero React re-renders) */}
            <g
              ref={sweepReticleRef}
              style={{
                transformOrigin: `${THOR_DIAL_CX}px ${THOR_DIAL_CY}px`,
                transform: `rotate(${initialSweepAngle}deg)`,
                opacity: hasVisibleFocusArc ? 1 : 0.56,
                transition: 'opacity 250ms ease-out',
              }}
            >
              <line
                x1={THOR_DIAL_CX}
                y1={THOR_DIAL_CY - THOR_OUTER_R - 13}
                x2={THOR_DIAL_CX}
                y2={THOR_DIAL_CY - THOR_OUTER_R + 13}
                stroke={statusPalette.core}
                strokeOpacity="0.88"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <circle
                cx={THOR_DIAL_CX}
                cy={THOR_DIAL_CY - THOR_OUTER_R}
                r="7.5"
                fill={statusPalette.core}
                stroke={statusPalette.stroke}
                strokeWidth="3.2"
              />
            </g>
          </g>

          {/* Sleek chamfered obsidian & antique-gold frame behind main clock */}
          <polygon
            points="300,492 324,472 742,472 766,492 766,570 742,590 324,590 300,570"
            fill="rgba(5, 9, 16, 0.72)"
            stroke="url(#thor-frame-gold-grad)"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path
            d="M 314,496 L 330,482 L 736,482 L 752,496 M 752,566 L 736,580 L 330,580 L 314,566"
            fill="none"
            stroke="rgba(244, 218, 146, 0.24)"
            strokeWidth="1.2"
          />

          {/* Compact chamfered Solar Forge Orange-rimmed badge behind Elapsed readout */}
          <polygon
            points="382,621 398,602 668,602 684,621 668,640 398,640"
            fill="rgba(6, 10, 18, 0.80)"
            stroke="url(#thor-frame-orange-grad)"
            strokeWidth="2"
            strokeLinejoin="round"
          />

          {/* Domed oiled sapphire crystal specular reflection */}
          <g clipPath="url(#thor-sapphire-crystal-clip)">
            <ellipse
              cx={THOR_DIAL_CX - 70}
              cy={THOR_DIAL_CY - 88}
              rx="300"
              ry="208"
              fill="url(#thor-sapphire-glare-grad)"
            />
          </g>
        </svg>

        {/* Crisp live silver-ice tabular readouts aligned dead-center on the chamfered plates */}
        <div className="absolute inset-0 z-30 pointer-events-none">
          {/* Upper Focus label just below Stormbreaker's wooden handle tip */}
          <span
            data-testid="stopwatch-focused-label"
            style={{
              left: `${THOR_WATCH_WINDOWS.axisXPct}%`,
              top: `${THOR_WATCH_WINDOWS.topLabelCenterYPct}%`,
              maxWidth: `${THOR_WATCH_WINDOWS.topLabelMaxWidthPct}%`,
              color: statusPalette.label,
              textShadow: `0 0 12px ${statusPalette.stroke}55, 0 2px 6px rgba(0, 0, 0, 0.96)`,
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 text-[10px] sm:text-[12.5px] font-semibold uppercase tracking-[0.14em] whitespace-nowrap truncate transition-[opacity,color] duration-300 ease-out ${
              isPaused ? 'opacity-85' : 'opacity-100'
            }`}
          >
            {watchFocusLabel}
          </span>

          {/* Main digital silver-ice clock inside chamfered obsidian/gold plate */}
          <span
            data-testid="stopwatch-focused-clock"
            style={{
              left: `${THOR_WATCH_WINDOWS.axisXPct}%`,
              top: `${THOR_WATCH_WINDOWS.mainClockCenterYPct}%`,
              backgroundImage:
                'linear-gradient(180deg, #F8FCFF 0%, #DCEBF9 48%, #9BB5D0 90%, #BDD1E5 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              filter: isRunning
                ? 'drop-shadow(0 2px 8px rgba(0, 0, 0, 0.95)) drop-shadow(0 0 14px rgba(0, 200, 255, 0.24))'
                : 'drop-shadow(0 2px 8px rgba(0, 0, 0, 0.95))',
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 font-mono ${digitSizeClass} font-bold tracking-[0.05em] tabular-nums antialiased leading-none whitespace-nowrap transition-[opacity,filter] duration-300 ease-out ${
              isPaused ? 'opacity-85' : 'opacity-100'
            }`}
          >
            {watchFocusClockText}
          </span>

          {/* Compact Elapsed readout inside Solar Forge Orange-rimmed badge */}
          <div
            style={{
              left: `${THOR_WATCH_WINDOWS.axisXPct}%`,
              top: `${THOR_WATCH_WINDOWS.elapsedCenterYPct}%`,
              textShadow: '0 1px 4px rgba(0, 0, 0, 0.96)',
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 text-[10.5px] sm:text-[13px] font-medium tracking-[0.04em] tabular-nums whitespace-nowrap text-[#FFD7B0] transition-opacity duration-300 ease-out ${
              isPaused ? 'opacity-85' : 'opacity-100'
            }`}
          >
            <span className="text-[#F5B073]">Elapsed</span>
            <span data-testid="stopwatch-elapsed-clock" className="font-semibold text-[#FFF0DF]">
              {sharedElapsedClockText}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
