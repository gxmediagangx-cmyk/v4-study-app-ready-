'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import {
  computeBezelReflectionAngle,
  computeCloudIllumination,
  computeLeaderReveal,
  computeLightningAlpha,
  computeTremorOffset,
  DOOM_COLORS,
  DOCTOR_DOOM_THEME_ID,
  fbm2D,
  generateChronometerTicks,
  generateGearTeeth,
  generateLightningBolt,
  isDoctorDoomSurface,
  type LightningBolt,
  type LightningSegment,
  type Point2D,
} from '@/lib/doctor-doom-fx';
import { createDoomAudioEngine, type DoomAudioEngine } from '@/lib/doctor-doom-audio';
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

interface AshParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  life: number;
  maxLife: number;
  /** 0 = distant sharp fleck, 1 = mid cinder, 2 = foreground soft bokeh flake */
  depth: 0 | 1 | 2;
  tone: 'ash' | 'jade' | 'brass';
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
  brass?: boolean;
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

const CHRONO_TICKS = generateChronometerTicks(120);
const GEAR_TEETH = generateGearTeeth(72, 195.5, 199.5, 0.44);
const ROMAN_CARDINALS: Array<{ label: string; angleRad: number }> = [
  { label: 'XII', angleRad: -Math.PI / 2 },
  { label: 'III', angleRad: 0 },
  { label: 'VI', angleRad: Math.PI / 2 },
  { label: 'IX', angleRad: Math.PI },
];

let sharedAudioEngine: DoomAudioEngine | null = null;
function getSharedDoomAudio(): DoomAudioEngine | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioEngine) {
    sharedAudioEngine = createDoomAudioEngine();
  }
  return sharedAudioEngine;
}

/**
 * Synthesizes a realistic billowing storm cloud sprite using 4-octave FBM noise.
 * Generated once on an offscreen 160x160 canvas (~6ms) and smoothly hardware-scaled.
 */
function createFbmCloudSprite(seed: number, jadeTint: boolean): HTMLCanvasElement | null {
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
      const density = Math.max(0, (n - 0.34) * 1.9) * mask * mask;
      if (density <= 0.005) continue;

      // Subtle top-lit shading so cloud tops catch cold sky light and undersides stay dark
      const ridge = Math.max(0, Math.min(1, n * 0.72 + (1 - ny) * 0.22));
      const idx = (y * W + x) * 4;
      if (jadeTint) {
        data[idx] = Math.round(12 + ridge * 30);
        data[idx + 1] = Math.round(28 + ridge * 58);
        data[idx + 2] = Math.round(22 + ridge * 38);
      } else {
        data[idx] = Math.round(16 + ridge * 34);
        data[idx + 1] = Math.round(22 + ridge * 38);
        data[idx + 2] = Math.round(21 + ridge * 35);
      }
      data[idx + 3] = Math.min(255, Math.round(density * 165));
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
  seg: LightningSegment,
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
    const progress = (startIdx / (n - 1));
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

function drawRealisticBolt(ctx: CanvasRenderingContext2D, bolt: LightningBolt) {
  const normAge = bolt.age / bolt.life;
  const env = computeLightningAlpha(normAge) * bolt.peakAlpha;
  if (env <= 0.008) return;

  const reveal = computeLeaderReveal(normAge, bolt.leaderRatio ?? 0.085);
  const isGold = bolt.tint === 'gold';
  const isWhite = bolt.tint === 'white';
  const outerGlow = isGold ? DOOM_COLORS.gold : isWhite ? DOOM_COLORS.smoke : DOOM_COLORS.emerald;
  const sheath = isGold ? DOOM_COLORS.goldLight : isWhite ? '#D6ECE0' : DOOM_COLORS.sheath;
  const distantScale = bolt.distant ? 0.54 : 1;

  // Ionized ozone smoke afterglow lingers behind main trunk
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
      drawTaperedStroke(ctx, seg, DOOM_COLORS.smoke, 4.1, smokeFactor, 20, DOOM_COLORS.deep, 1);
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
        DOOM_COLORS.core,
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

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  return reduced;
}

/**
 * Tracks whether the active app theme is Doctor Doom.
 * Distinguishes live user switches (`switchActivatedSeq`) from initial page hydration.
 */
export function useIsDoctorDoomTheme(): {
  isDoom: boolean;
  activationSeq: number;
  switchActivatedSeq: number;
} {
  const [state, setState] = useState({
    isDoom: false,
    activationSeq: 0,
    switchActivatedSeq: 0,
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const initialIsDoom = isDoctorDoomSurface(document.documentElement.getAttribute('data-surface'));
    if (initialIsDoom) {
      Promise.resolve().then(() => {
        setState((prev) =>
          prev.isDoom ? prev : { isDoom: true, activationSeq: prev.activationSeq + 1, switchActivatedSeq: prev.switchActivatedSeq }
        );
      });
    }

    const onThemeChange = (event: Event) => {
      const detail = (event as CustomEvent<ThemeChangeEventDetail>).detail;
      const nextSurface = detail?.surface ?? document.documentElement.getAttribute('data-surface');
      const nextIsDoom = nextSurface === DOCTOR_DOOM_THEME_ID;
      setState((prev) => {
        if (nextIsDoom && !prev.isDoom) {
          return {
            isDoom: true,
            activationSeq: prev.activationSeq + 1,
            switchActivatedSeq: prev.switchActivatedSeq + 1,
          };
        }
        if (nextIsDoom === prev.isDoom) return prev;
        return { isDoom: nextIsDoom, activationSeq: prev.activationSeq, switchActivatedSeq: prev.switchActivatedSeq };
      });
    };

    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
  }, []);

  return state;
}

/**
 * Sovereign Citadel full-viewport Doctor Doom atmosphere:
 * - True multi-octave FBM volumetric storm clouds (2 parallax depth layers)
 * - Directional internal cloud illumination synced to lightning strikes
 * - Cold slanted Latverian drizzle catching lightning flashes
 * - Stepped-leader 3-tier lightning with restrike flicker, ozone smoke, impact blooms & micro-tremor
 * - Interactive button-rim electrostatic discharges + multi-depth bokeh embers
 * - Monumental 2s "LATVERIA" steel-slash intro when switching into the theme
 * - Optional opt-in procedural Web Audio thunder/hum toggle (strictly OFF by default)
 * Renders zero DOM when any other theme is active.
 */
export function DoctorDoomAmbientFX() {
  const { isDoom, activationSeq, switchActivatedSeq } = useIsDoctorDoomTheme();
  const reducedMotion = usePrefersReducedMotion();
  const mistCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const boltCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const triggerSurgeRef = useRef<(() => void) | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [audioOn, setAudioOn] = useState(false);

  // Shut off audio cleanly when leaving Doctor Doom
  useEffect(() => {
    if (!isDoom && sharedAudioEngine) {
      sharedAudioEngine.disable();
      Promise.resolve().then(() => setAudioOn(false));
    }
  }, [isDoom]);

  const handleToggleAudio = () => {
    const engine = getSharedDoomAudio();
    if (!engine) return;
    if (audioOn) {
      engine.disable();
      setAudioOn(false);
    } else {
      const ok = engine.enable();
      setAudioOn(ok);
      if (ok) {
        engine.playThunder(0.55);
      }
    }
  };

  // Monumental "LATVERIA" intro sequence strictly on active switch into Doctor Doom
  useEffect(() => {
    if (!isDoom || reducedMotion || switchActivatedSeq === 0) return;
    const startTimer = window.setTimeout(() => setShowIntro(true), 0);
    const endTimer = window.setTimeout(() => setShowIntro(false), 2150);
    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(endTimer);
      Promise.resolve().then(() => setShowIntro(false));
    };
  }, [isDoom, switchActivatedSeq, reducedMotion]);

  useEffect(() => {
    if (isDoom && !reducedMotion && activationSeq > 0) {
      const timer = window.setTimeout(() => {
        triggerSurgeRef.current?.();
      }, 65);
      return () => window.clearTimeout(timer);
    }
  }, [isDoom, activationSeq, reducedMotion]);

  useEffect(() => {
    if (!isDoom || reducedMotion) return;
    const mistCanvas = mistCanvasRef.current;
    const boltCanvas = boltCanvasRef.current;
    if (!mistCanvas || !boltCanvas) return;
    const mCtx = mistCanvas.getContext('2d');
    const bCtx = boltCanvas.getContext('2d');
    if (!mCtx || !bCtx) return;

    const tremorTarget = document.querySelector<HTMLElement>('#top main');

    // Multi-octave FBM volumetric storm cloud textures (generated once)
    const cloudSlate = createFbmCloudSprite(2027, false);
    const cloudJade = createFbmCloudSprite(7331, true);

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
      { x: width * 0.12, y: height * 0.08, vx: 9, scaleX: 5.2, scaleY: 3.1, alpha: 0.72, variant: 0 },
      { x: width * 0.48, y: height * 0.04, vx: 6, scaleX: 6.2, scaleY: 3.4, alpha: 0.62, variant: 1 },
      { x: width * 0.86, y: height * 0.12, vx: 11, scaleX: 5.4, scaleY: 3.0, alpha: 0.68, variant: 1 },
      { x: width * 0.18, y: height * 0.94, vx: 7, scaleX: 5.4, scaleY: 2.8, alpha: 0.56, variant: 1 },
      { x: width * 0.82, y: height * 0.95, vx: 8.5, scaleX: 5.6, scaleY: 2.9, alpha: 0.52, variant: 0 },
    ];

    // Subtle slanted cold Latverian drizzle streaks
    const rain: RainStreak[] = Array.from({ length: 42 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      len: 14 + Math.random() * 20,
      speed: 440 + Math.random() * 260,
      alpha: 0.035 + Math.random() * 0.045,
    }));

    const bolts: LightningBolt[] = [];
    const particles: AshParticle[] = [];
    const waves: ShockwaveRing[] = [];
    const blooms: ImpactBloom[] = [];
    let tremor: TremorState | null = null;
    let nextStrikeIn = 3.2 + Math.random() * 2.8;
    let nextSheetIn = 6.2 + Math.random() * 4.5;

    const triggerTremor = (magnitude: number, duration = 0.24) => {
      if (!tremorTarget) return;
      tremor = { age: 0, duration, magnitude };
    };

    const spawnAsh = (edgeOnly = true, customX?: number, customY?: number, ballistic = false) => {
      if (particles.length > 72) return;
      const depthRoll = Math.random();
      const depth: 0 | 1 | 2 = ballistic ? 1 : depthRoll < 0.45 ? 0 : depthRoll < 0.84 ? 1 : 2;
      let x = customX ?? Math.random() * width;
      if (customX === undefined && edgeOnly) {
        const leftSide = Math.random() < 0.5;
        x = leftSide ? Math.random() * width * 0.28 : width * 0.72 + Math.random() * width * 0.28;
      }
      const y = customY ?? (ballistic ? height * 0.5 : height * (0.18 + Math.random() * 0.88));
      const speed = ballistic
        ? 55 + Math.random() * 155
        : depth === 0
        ? 8 + Math.random() * 11
        : depth === 1
        ? 14 + Math.random() * 16
        : 22 + Math.random() * 18;
      const angle = ballistic ? Math.random() * Math.PI * 2 : -Math.PI * 0.5 + (Math.random() - 0.5) * 0.42;
      const toneRoll = Math.random();
      const tone: 'ash' | 'jade' | 'brass' = ballistic
        ? toneRoll < 0.65
          ? 'jade'
          : 'brass'
        : toneRoll < 0.5
        ? 'ash'
        : toneRoll < 0.84
        ? 'jade'
        : 'brass';

      particles.push({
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
          ? 0.92
          : depth === 0
          ? 0.2 + Math.random() * 0.22
          : depth === 1
          ? 0.25 + Math.random() * 0.25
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
        segments: generateLightningBolt(
          originX,
          -14,
          originX + (Math.random() - 0.5) * width * 0.3,
          height * (0.2 + Math.random() * 0.18),
          { generations: 5, jitter: 0.28, branchChance: 0.45, maxBranchDepth: 2, baseWidth: 2.0 }
        ),
        age: 0,
        life: 0.68 + Math.random() * 0.24,
        peakAlpha: 0.62,
        tint: 'emerald',
        originX,
        originY,
        scatterStrength: 0.42,
        distant: true,
        leaderRatio: 0.06,
      });
      sharedAudioEngine?.playThunder(0.32);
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

      const isHeavy = Math.random() < 0.32;
      bolts.push({
        segments: generateLightningBolt(x1, y1, x2, y2, {
          generations: 5,
          jitter: 0.26,
          branchChance: isHeavy ? 0.56 : 0.4,
          maxBranchDepth: 2,
          baseWidth: isHeavy ? 2.6 : 1.85,
        }),
        age: 0,
        life: isHeavy ? 0.78 : 0.56 + Math.random() * 0.18,
        peakAlpha: isHeavy ? 0.96 : 0.76,
        tint: 'emerald',
        originX: (x1 + x2) * 0.5,
        originY: Math.max(0, Math.min(y1, y2) + 32),
        scatterStrength: isHeavy ? 0.52 : 0.28,
        leaderRatio: 0.09,
        impactPoint: { x: x2, y: y2 },
      });

      blooms.push({
        x: x2,
        y: y2,
        age: 0,
        life: isHeavy ? 0.52 : 0.34,
        radius: isHeavy ? 72 : 44,
      });

      const sparkCount = isHeavy ? 12 : 6;
      for (let i = 0; i < sparkCount; i++) {
        spawnAsh(false, x2 + (Math.random() - 0.5) * 24, y2 + (Math.random() - 0.5) * 24, true);
      }
      if (isHeavy) {
        triggerTremor(1.85, 0.24);
        sharedAudioEngine?.playArcCrackle(0.7);
        sharedAudioEngine?.playThunder(0.88);
      } else {
        sharedAudioEngine?.playThunder(0.42);
      }
    };

    const spawnActivationStorm = () => {
      const cx = width * 0.5;
      const cy = height * 0.4;

      bolts.push({
        segments: generateLightningBolt(width * 0.72, -18, cx, cy, {
          generations: 6,
          jitter: 0.25,
          branchChance: 0.58,
          maxBranchDepth: 2,
          baseWidth: 2.9,
        }),
        age: 0,
        life: 1.05,
        peakAlpha: 1,
        tint: 'emerald',
        originX: width * 0.62,
        originY: height * 0.14,
        scatterStrength: 0.64,
        leaderRatio: 0.11,
        impactPoint: { x: cx, y: cy },
      });
      bolts.push({
        segments: generateLightningBolt(width * 0.18, -18, width * 0.3, height * 0.46, {
          generations: 5,
          jitter: 0.27,
          branchChance: 0.48,
          maxBranchDepth: 2,
          baseWidth: 2.1,
        }),
        age: 0,
        life: 0.86,
        peakAlpha: 0.78,
        tint: 'emerald',
        originX: width * 0.22,
        originY: height * 0.1,
        scatterStrength: 0.38,
        distant: true,
        leaderRatio: 0.08,
      });
      blooms.push({ x: cx, y: cy, age: 0, life: 0.65, radius: 110 });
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
        brass: true,
      });
      for (let i = 0; i < 20; i++) {
        spawnAsh(false, cx + (Math.random() - 0.5) * 60, cy + (Math.random() - 0.5) * 60, true);
      }
      triggerTremor(2.2, 0.3);
      sharedAudioEngine?.playArcCrackle(0.95);
      sharedAudioEngine?.playThunder(1.0);
    };

    triggerSurgeRef.current = spawnActivationStorm;

    for (let i = 0; i < 26; i++) {
      spawnAsh(true, undefined, Math.random() * height);
    }

    const onPointerDown = (e: PointerEvent) => {
      if (document.hidden) return;
      const target = e.target as HTMLElement | null;
      const btn = target?.closest('button, [role="button"], a') as HTMLElement | null;
      if (!btn || btn.getAttribute('data-doom-audio-toggle') === 'true') return;

      const rect = btn.getBoundingClientRect();
      const ox = e.clientX;
      const oy = e.clientY;
      // Snap two crisp micro-filaments out toward the nearest button corners
      const edgeX = Math.random() < 0.5 ? rect.left : rect.right;
      const edgeY = rect.top + Math.random() * rect.height;
      bolts.push({
        segments: generateLightningBolt(ox, oy, edgeX, edgeY, {
          generations: 3,
          jitter: 0.34,
          branchChance: 0.42,
          maxBranchDepth: 1,
          baseWidth: 1.15,
        }),
        age: 0,
        life: 0.24,
        peakAlpha: 0.82,
        tint: 'emerald',
        originX: ox,
        originY: oy,
        scatterStrength: 0.08,
        leaderRatio: 0.03,
      });
      for (let i = 0; i < 5; i++) {
        spawnAsh(false, ox, oy, true);
      }
      sharedAudioEngine?.playClickSpark();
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
          const offset = computeTremorOffset(tremor.age, tremor.duration, tremor.magnitude);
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
        nextStrikeIn = 5.8 + Math.random() * 5.4;
      }
      nextSheetIn -= dt;
      if (nextSheetIn <= 0) {
        spawnSheetLightning();
        nextSheetIn = 8.0 + Math.random() * 6.0;
      }

      if (particles.length < 30 && Math.random() < dt * 3.4) {
        spawnAsh(true);
      }

      // Compute peak instantaneous sky flash to subtly brighten rain streaks
      let peakSkyFlash = 0;
      for (const b of bolts) {
        const s = computeCloudIllumination(b.age / b.life) * b.scatterStrength;
        if (s > peakSkyFlash) peakSkyFlash = s;
      }

      // --- Layer 1: FBM Volumetric Storm Clouds + Directional Illumination + Sheet Lightning ---
      mCtx.clearRect(0, 0, width, height);

      for (const cloud of clouds) {
        cloud.x += cloud.vx * dt;
        const drawW = 160 * cloud.scaleX;
        const drawH = 112 * cloud.scaleY;
        if (cloud.x - drawW * 0.5 > width + 60) {
          cloud.x = -drawW * 0.5 - 40;
        }
        const sprite = cloud.variant === 1 ? cloudJade : cloudSlate;
        if (!sprite) continue;
        mCtx.save();
        mCtx.globalAlpha = cloud.alpha;
        mCtx.drawImage(sprite, cloud.x - drawW * 0.5, cloud.y - drawH * 0.5, drawW, drawH);
        mCtx.restore();
      }

      // Directional internal cloud illumination synced to lightning strikes
      for (const b of bolts) {
        const scatter = computeCloudIllumination(b.age / b.life) * b.scatterStrength;
        if (scatter <= 0.008) continue;
        const rad = Math.max(width, height) * (b.distant ? 0.58 : 0.46);
        const grad = mCtx.createRadialGradient(b.originX, b.originY, 0, b.originX, b.originY, rad);
        grad.addColorStop(0, `rgba(148, 238, 186, ${scatter * 0.36})`);
        grad.addColorStop(0.32, `rgba(38, 168, 102, ${scatter * 0.16})`);
        grad.addColorStop(1, 'rgba(10, 32, 22, 0)');
        mCtx.fillStyle = grad;
        mCtx.fillRect(0, 0, width, height);
      }

      for (const b of bolts) {
        if (b.distant) drawRealisticBolt(mCtx, b);
      }

      // --- Layer 2: Rain, Foreground Lightning, Impact Blooms & Bokeh Ash ---
      bCtx.clearRect(0, 0, width, height);

      // Slanted Latverian drizzle catching lightning flashes
      bCtx.save();
      bCtx.lineCap = 'round';
      bCtx.lineWidth = 0.85;
      const rainBoost = 1 + peakSkyFlash * 3.8;
      bCtx.strokeStyle = peakSkyFlash > 0.12 ? 'rgba(158, 245, 196, 0.9)' : 'rgba(138, 155, 147, 0.8)';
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

      // Pressure waves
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
        bCtx.strokeStyle = w.brass ? DOOM_COLORS.goldLight : DOOM_COLORS.sheath;
        bCtx.globalAlpha = (1 - t) * (w.brass ? 0.24 : 0.2);
        bCtx.lineWidth = Math.max(0.6, 1.8 * (1 - t));
        bCtx.beginPath();
        bCtx.arc(w.x, w.y, r, 0, Math.PI * 2);
        bCtx.stroke();
        bCtx.restore();
      }

      // Scorched hot impact blooms where strikes hit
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
        grad.addColorStop(0, `rgba(244, 255, 248, ${env * 0.45})`);
        grad.addColorStop(0.28, `rgba(60, 224, 134, ${env * 0.24})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        bCtx.fillStyle = grad;
        bCtx.beginPath();
        bCtx.arc(bl.x, bl.y, bl.radius * (0.5 + t * 0.6), 0, Math.PI * 2);
        bCtx.fill();
      }

      // Multi-depth bokeh embers & cold ash
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.maxLife || p.y < -30 || p.x < -40 || p.x > width + 40) {
          particles.splice(i, 1);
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
          p.tone === 'brass'
            ? DOOM_COLORS.emberWarm
            : p.tone === 'jade'
            ? DOOM_COLORS.sheath
            : '#8D9E95';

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
          if (p.tone === 'jade' || p.ballistic) {
            bCtx.shadowColor = p.tone === 'brass' ? DOOM_COLORS.gold : DOOM_COLORS.emerald;
            bCtx.shadowBlur = p.ballistic ? 8 : 5;
          }
          bCtx.beginPath();
          bCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          bCtx.fill();
        }
        bCtx.restore();
      }

      // Foreground stepped-leader bolts
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.age += dt;
        if (b.age >= b.life) {
          bolts.splice(i, 1);
          continue;
        }
        if (!b.distant) drawRealisticBolt(bCtx, b);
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
  }, [isDoom, reducedMotion]);

  if (!isDoom) return null;

  return (
    <>
      {/* Cinema lens vignette framing the forged-iron workspace */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[2]"
        style={{
          background:
            'radial-gradient(ellipse 84% 78% at 50% 42%, transparent 46%, rgba(2, 4, 3, 0.62) 100%)',
        }}
      />

      {/* Volumetric FBM storm cloud deck & directional illumination */}
      {!reducedMotion && (
        <canvas
          ref={mistCanvasRef}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[3] w-full h-full"
        />
      )}

      {/* Subtle forged-iron & antique-brass hairline corner brackets */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-3 z-[22] opacity-45 hidden sm:block">
        <span className="absolute top-0 left-0 w-5 h-5 border-t border-l border-[#8A9B93]/40" />
        <span className="absolute top-0 right-0 w-5 h-5 border-t border-r border-[#B0914F]/45" />
        <span className="absolute bottom-0 left-0 w-5 h-5 border-b border-l border-[#B0914F]/40" />
        <span className="absolute bottom-0 right-0 w-5 h-5 border-b border-r border-[#8A9B93]/40" />
      </div>

      {/* Foreground stepped-leader lightning, drizzle, impact blooms & bokeh ash */}
      {!reducedMotion && (
        <canvas
          ref={boltCanvasRef}
          aria-hidden="true"
          data-testid="doctor-doom-ambient-canvas"
          className="pointer-events-none fixed inset-0 z-[25] w-full h-full mix-blend-screen"
        />
      )}

      {/* Monumental "LATVERIA" steel-slash reveal when switching into Doctor Doom */}
      {isDoom && showIntro && (
        <div
          aria-hidden="true"
          data-testid="doctor-doom-intro-overlay"
          className="doom-intro-overlay pointer-events-none fixed inset-0 z-[60] overflow-hidden flex items-center justify-center"
        >
          <div className="doom-intro-slash" />
          <div className="doom-intro-wordmark font-mono text-xs sm:text-sm tracking-[0.75em] pl-[0.75em] uppercase text-[#D8BE7A]">
            LATVERIA
          </div>
        </div>
      )}
      {/* Discreet opt-in mute/unmute storm audio toggle (strictly OFF by default) */}
      <button
        type="button"
        data-doom-audio-toggle="true"
        onClick={handleToggleAudio}
        aria-pressed={audioOn}
        aria-label={audioOn ? 'Mute Doctor Doom storm sound' : 'Unmute Doctor Doom storm sound'}
        title={audioOn ? 'Sound on — click to mute' : 'Muted — click to enable storm sound'}
        className="fixed bottom-4 right-4 z-[40] inline-flex items-center gap-1.5 rounded-lg border border-[#2D3A34] bg-[#0C100E]/90 backdrop-blur-sm px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-[0.16em] text-[#9EB0A6] hover:border-[#B0914F]/60 hover:text-[#D8BE7A] shadow-[0_8px_24px_rgba(0,0,0,0.55)] transition-colors cursor-pointer"
      >
        {audioOn ? (
          <Volume2 className="w-3.5 h-3.5 text-[#28C76F]" aria-hidden="true" />
        ) : (
          <VolumeX className="w-3.5 h-3.5 text-[#8A9B93]" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">{audioOn ? 'Mute Sound' : 'Sound Off'}</span>
      </button>
    </>
  );
}

interface DoctorDoomStopwatchFXProps {
  isRunning: boolean;
  isPaused: boolean;
  isFinished: boolean;
  isSavedStopped: boolean;
  focusedRatio: number;
  secondSweepAngle: number;
  splitCount: number;
}

/**
 * Museum-grade machined obsidian-titanium & antique-brass Latverian Chronometer:
 * - Cursor-reactive anisotropic brushed-steel bezel sheen
 * - Rotating machined 72-tooth brass astrolabe gear ring
 * - Engraved Roman cardinal markers (XII, III, VI, IX) & 120 precision graduations
 * - Curved sapphire-glass dome reflection
 * - Interactive Tesla corona arcs reaching toward hovered bezel edges
 * - Persistent engraved brass notch scars for every marked split
 * - High-voltage Tesla discharge + ballistic sparks on state transitions
 */
export function DoctorDoomStopwatchFX({
  isRunning,
  isPaused,
  isFinished,
  isSavedStopped,
  focusedRatio,
  secondSweepAngle,
  splitCount,
}: DoctorDoomStopwatchFXProps) {
  const { isDoom } = useIsDoctorDoomTheme();
  const reducedMotion = usePrefersReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean; inside: boolean }>({
    x: 0,
    y: 0,
    active: false,
    inside: false,
  });
  const splitAnglesRef = useRef<number[]>([]);
  const stateRef = useRef({
    isRunning,
    isPaused,
    isFinished,
    isSavedStopped,
    focusedRatio,
    secondSweepAngle,
  });
  const burstRef = useRef<((intensity?: number) => void) | null>(null);
  const redrawStaticRef = useRef<(() => void) | null>(null);
  const prevStatusRef = useRef<string>('');
  const prevSplitCountRef = useRef<number>(splitCount);

  useEffect(() => {
    stateRef.current = {
      isRunning,
      isPaused,
      isFinished,
      isSavedStopped,
      focusedRatio,
      secondSweepAngle,
    };
    sharedAudioEngine?.setAmbientIntensity(isRunning ? 0.72 : isPaused ? 0.36 : 0.45);
  }, [isRunning, isPaused, isFinished, isSavedStopped, focusedRatio, secondSweepAngle]);

  useEffect(() => {
    const status = isRunning
      ? 'running'
      : isPaused
      ? 'paused'
      : isFinished
      ? 'finished'
      : isSavedStopped
      ? 'saved'
      : 'idle';
    if (isDoom && prevStatusRef.current && prevStatusRef.current !== status) {
      burstRef.current?.(status === 'running' || status === 'finished' ? 1 : 0.65);
    }
    if (reducedMotion) {
      redrawStaticRef.current?.();
    }
    prevStatusRef.current = status;
  }, [isDoom, isRunning, isPaused, isFinished, isSavedStopped, reducedMotion]);

  useEffect(() => {
    if (isDoom && splitCount > prevSplitCountRef.current) {
      // Stamp an engraved brass notch at the exact split angle on the bezel
      const angle = ((stateRef.current.secondSweepAngle - 90) * Math.PI) / 180;
      const next = [...splitAnglesRef.current, angle].slice(-12);
      splitAnglesRef.current = next;
      burstRef.current?.(0.95);
    } else if (splitCount === 0) {
      splitAnglesRef.current = [];
    }
    if (reducedMotion) {
      redrawStaticRef.current?.();
    }
    prevSplitCountRef.current = splitCount;
  }, [isDoom, splitCount, reducedMotion]);

  useEffect(() => {
    if (!isDoom) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const SIZE = 440;
    const C = SIZE / 2;
    const OUTER_RING_R = 143; // exact match to SVG 360-viewBox OUTER_RADIUS=140
    const TICK_R = 169;
    const BEZEL_R = 188;
    const VERNIER_R = 205;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bolts: LightningBolt[] = [];
    const sparks: AshParticle[] = [];
    const waves: ShockwaveRing[] = [];
    let nextArcIn = 1.6;
    let nextCoronaIn = 0.22;
    let nextCursorArcIn = 0.35;
    let idleSheenAngle = -0.6;
    let currentSheenAngle = -0.6;
    let gearAngle = 0;
    let vernierAngle = 0;

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      pointerRef.current = {
        x: e.clientX,
        y: e.clientY,
        active: true,
        inside: Math.hypot(dx, dy) <= rect.width * 0.62,
      };
    };

    const drawChronometerChassis = (curRunning: boolean, curPaused: boolean) => {
      // Subtle recessed obsidian watch chamber
      const faceGrad = ctx.createRadialGradient(C, C, 32, C, C, BEZEL_R + 14);
      faceGrad.addColorStop(0, curRunning ? 'rgba(18, 60, 40, 0.2)' : 'rgba(10, 20, 16, 0.12)');
      faceGrad.addColorStop(0.68, 'rgba(5, 8, 7, 0.1)');
      faceGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = faceGrad;
      ctx.beginPath();
      ctx.arc(C, C, BEZEL_R + 14, 0, Math.PI * 2);
      ctx.fill();

      // Rotating machined 72-tooth antique-brass astrolabe gear ring
      ctx.save();
      ctx.translate(C, C);
      ctx.rotate(gearAngle);
      ctx.fillStyle = curRunning ? 'rgba(176, 145, 79, 0.34)' : 'rgba(176, 145, 79, 0.18)';
      for (const tooth of GEAR_TEETH) {
        const a0 = tooth.angleRad - tooth.halfWidthRad;
        const a1 = tooth.angleRad + tooth.halfWidthRad;
        ctx.beginPath();
        ctx.arc(0, 0, tooth.innerR, a0, a1);
        ctx.arc(0, 0, tooth.outerR, a1, a0, true);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Heavy brushed gunmetal-titanium bezel band
      ctx.save();
      ctx.beginPath();
      ctx.arc(C, C, BEZEL_R, 0, Math.PI * 2);
      ctx.lineWidth = 14;
      ctx.strokeStyle = 'rgba(17, 22, 20, 0.94)';
      ctx.stroke();

      // Precision chamfered steel & brass rim edges
      ctx.beginPath();
      ctx.arc(C, C, BEZEL_R - 7, 0, Math.PI * 2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(182, 198, 190, 0.25)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(C, C, BEZEL_R + 7, 0, Math.PI * 2);
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = 'rgba(176, 145, 79, 0.32)';
      ctx.stroke();

      // Cursor-reactive anisotropic brushed-steel specular sheen
      for (const offset of [0, Math.PI]) {
        const a = currentSheenAngle + offset;
        ctx.beginPath();
        ctx.arc(C, C, BEZEL_R, a - 0.62, a + 0.62);
        ctx.lineWidth = 12;
        const gx = C + Math.cos(a) * BEZEL_R;
        const gy = C + Math.sin(a) * BEZEL_R;
        const sg = ctx.createRadialGradient(gx, gy, 2, gx, gy, 108);
        sg.addColorStop(0, 'rgba(220, 230, 224, 0.22)');
        sg.addColorStop(0.5, 'rgba(148, 166, 158, 0.06)');
        sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.strokeStyle = sg;
        ctx.stroke();
      }
      ctx.restore();

      // Engraved Roman cardinal numerals (XII, III, VI, IX) on the brass/titanium bezel
      ctx.save();
      ctx.font = '600 9px ui-serif, Georgia, Cambria, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const card of ROMAN_CARDINALS) {
        const rx = C + Math.cos(card.angleRad) * BEZEL_R;
        const ry = C + Math.sin(card.angleRad) * BEZEL_R;
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(card.angleRad + Math.PI / 2);
        ctx.fillStyle = curPaused ? 'rgba(216, 190, 122, 0.92)' : 'rgba(216, 190, 122, 0.78)';
        ctx.fillText(card.label, 0, 0);
        ctx.restore();
      }
      ctx.restore();

      // Four diagonal slotted forged-titanium bezel screws
      for (let i = 0; i < 4; i++) {
        const a = Math.PI * 0.25 + i * Math.PI * 0.5;
        const rx = C + Math.cos(a) * BEZEL_R;
        const ry = C + Math.sin(a) * BEZEL_R;
        ctx.save();
        ctx.fillStyle = '#252D2A';
        ctx.strokeStyle = 'rgba(176, 145, 79, 0.52)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.arc(rx, ry, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(rx - 2.2, ry - 1.1);
        ctx.lineTo(rx + 2.2, ry + 1.1);
        ctx.strokeStyle = 'rgba(5, 7, 6, 0.9)';
        ctx.lineWidth = 0.95;
        ctx.stroke();
        ctx.restore();
      }

      // 120 precision engraved degree graduations
      ctx.save();
      for (const tick of CHRONO_TICKS) {
        const cos = Math.cos(tick.angleRad);
        const sin = Math.sin(tick.angleRad);
        const r1 = TICK_R + tick.innerOffset;
        const r2 = TICK_R + tick.outerOffset;
        ctx.beginPath();
        ctx.moveTo(C + cos * r1, C + sin * r1);
        ctx.lineTo(C + cos * r2, C + sin * r2);
        ctx.lineWidth = tick.width;
        ctx.strokeStyle = tick.isCardinal
          ? 'rgba(196, 165, 90, 0.76)'
          : tick.isMajor
          ? 'rgba(166, 184, 174, 0.5)'
          : 'rgba(138, 155, 147, 0.2)';
        ctx.stroke();
      }
      ctx.restore();

      // Persistent engraved antique-brass split notches around the dial
      for (const a of splitAnglesRef.current) {
        ctx.save();
        const x1 = C + Math.cos(a) * (OUTER_RING_R + 4);
        const y1 = C + Math.sin(a) * (OUTER_RING_R + 4);
        const x2 = C + Math.cos(a) * (TICK_R + 6);
        const y2 = C + Math.sin(a) * (TICK_R + 6);
        ctx.strokeStyle = DOOM_COLORS.goldLight;
        ctx.shadowColor = DOOM_COLORS.gold;
        ctx.shadowBlur = 5;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
      }

      // Ultra-fine counter-rotating outer vernier arcs
      ctx.save();
      ctx.lineWidth = 0.85;
      ctx.strokeStyle = curRunning ? 'rgba(62, 200, 120, 0.36)' : 'rgba(138, 155, 147, 0.16)';
      for (let i = 0; i < 4; i++) {
        const a = vernierAngle + (i * Math.PI * 2) / 4;
        ctx.beginPath();
        ctx.arc(C, C, VERNIER_R, a, a + 0.54);
        ctx.stroke();
      }
      ctx.restore();

      // Subtle curved sapphire-glass dome reflection over the watch face
      ctx.save();
      ctx.beginPath();
      ctx.arc(C, C, BEZEL_R - 8, -Math.PI * 0.82, -Math.PI * 0.18);
      ctx.strokeStyle = 'rgba(220, 236, 228, 0.09)';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      const dome = ctx.createLinearGradient(C - 130, C - 130, C + 90, C + 90);
      dome.addColorStop(0, 'rgba(220, 234, 226, 0.055)');
      dome.addColorStop(0.28, 'rgba(220, 234, 226, 0.0)');
      dome.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = dome;
      ctx.beginPath();
      ctx.arc(C, C, BEZEL_R - 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const spawnBurst = (intensity = 1) => {
      waves.push({
        x: C,
        y: C,
        radius: 94,
        maxRadius: VERNIER_R + 12,
        age: 0,
        life: 0.55,
      });
      waves.push({
        x: C,
        y: C,
        radius: OUTER_RING_R,
        maxRadius: BEZEL_R + 4,
        age: 0,
        life: 0.44,
        brass: true,
      });
      const sparkCount = Math.round(16 * intensity);
      for (let i = 0; i < sparkCount; i++) {
        const a = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.24;
        const speed = 75 + Math.random() * 155 * intensity;
        sparks.push({
          x: C + Math.cos(a) * OUTER_RING_R,
          y: C + Math.sin(a) * OUTER_RING_R,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          r: 0.8 + Math.random() * 1.25,
          alpha: 0.96,
          life: 0,
          maxLife: 0.32 + Math.random() * 0.3,
          depth: 1,
          tone: i % 3 === 0 ? 'brass' : 'jade',
          swayPhase: 0,
          swayAmp: 0,
          ballistic: true,
        });
      }
      const forkCount = intensity > 0.8 ? 4 : 2;
      for (let i = 0; i < forkCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const x1 = C + Math.cos(a) * (OUTER_RING_R - 4);
        const y1 = C + Math.sin(a) * (OUTER_RING_R - 4);
        const x2 = C + Math.cos(a + (Math.random() - 0.5) * 0.44) * (BEZEL_R + 6);
        const y2 = C + Math.sin(a + (Math.random() - 0.5) * 0.44) * (BEZEL_R + 6);
        bolts.push({
          segments: generateLightningBolt(x1, y1, x2, y2, {
            generations: 4,
            jitter: 0.28,
            branchChance: 0.5,
            maxBranchDepth: 2,
            baseWidth: 1.65,
          }),
          age: 0,
          life: 0.44,
          peakAlpha: 0.98,
          tint: i === 0 ? 'white' : 'emerald',
          originX: x2,
          originY: y2,
          scatterStrength: 0.22,
          leaderRatio: 0.04,
        });
      }
      sharedAudioEngine?.playArcCrackle(0.65 * intensity);
    };

    if (reducedMotion) {
      const redraw = () => {
        ctx.clearRect(0, 0, SIZE, SIZE);
        drawChronometerChassis(stateRef.current.isRunning, stateRef.current.isPaused);
      };
      redrawStaticRef.current = redraw;
      redraw();
      return () => {
        redrawStaticRef.current = null;
        burstRef.current = null;
      };
    }

    burstRef.current = spawnBurst;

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

      const cur = stateRef.current;
      ctx.clearRect(0, 0, SIZE, SIZE);

      idleSheenAngle += dt * (cur.isRunning ? 0.28 : 0.08);
      gearAngle += dt * (cur.isRunning ? 0.14 : 0.025);
      vernierAngle -= dt * (cur.isRunning ? 0.2 : 0.03);

      // Smooth cursor-reactive specular reflection angle
      let targetSheen = idleSheenAngle;
      let cursorAngle: number | null = null;
      if (pointerRef.current.active) {
        const rect = canvas.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        targetSheen = computeBezelReflectionAngle(
          pointerRef.current.x,
          pointerRef.current.y,
          cx,
          cy,
          idleSheenAngle
        );
        cursorAngle = targetSheen;
      }
      // Shortest angular interpolation
      let deltaA = targetSheen - currentSheenAngle;
      while (deltaA > Math.PI) deltaA -= Math.PI * 2;
      while (deltaA < -Math.PI) deltaA += Math.PI * 2;
      currentSheenAngle += deltaA * Math.min(1, dt * 4.5);

      drawChronometerChassis(cur.isRunning, cur.isPaused);

      // Soft physical light reflection cast from the active sweep head onto the brushed bezel
      if (cur.isRunning) {
        const sweepRad = ((cur.secondSweepAngle - 90) * Math.PI) / 180;
        const hx = C + Math.cos(sweepRad) * BEZEL_R;
        const hy = C + Math.sin(sweepRad) * BEZEL_R;
        const pool = ctx.createRadialGradient(hx, hy, 2, hx, hy, 50);
        pool.addColorStop(0, 'rgba(138, 244, 184, 0.38)');
        pool.addColorStop(0.48, 'rgba(40, 199, 111, 0.13)');
        pool.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = pool;
        ctx.beginPath();
        ctx.arc(hx, hy, 50, 0, Math.PI * 2);
        ctx.fill();
      }

      // Interactive plasma globe arcs reaching toward your cursor when hovering active dial
      nextCursorArcIn -= dt;
      if (cur.isRunning && pointerRef.current.inside && cursorAngle !== null && nextCursorArcIn <= 0) {
        const spread = (Math.random() - 0.5) * 0.3;
        const x1 = C + Math.cos(cursorAngle + spread) * OUTER_RING_R;
        const y1 = C + Math.sin(cursorAngle + spread) * OUTER_RING_R;
        const x2 = C + Math.cos(cursorAngle) * (BEZEL_R - 2);
        const y2 = C + Math.sin(cursorAngle) * (BEZEL_R - 2);
        bolts.push({
          segments: generateLightningBolt(x1, y1, x2, y2, {
            generations: 4,
            jitter: 0.3,
            branchChance: 0.38,
            maxBranchDepth: 1,
            baseWidth: 1.25,
          }),
          age: 0,
          life: 0.24,
          peakAlpha: 0.88,
          tint: 'white',
          originX: x2,
          originY: y2,
          scatterStrength: 0.12,
          leaderRatio: 0.03,
        });
        nextCursorArcIn = 0.28 + Math.random() * 0.28;
      }

      // Physical corona filaments crawling around the live outer progress ring
      nextCoronaIn -= dt;
      if (cur.isRunning && nextCoronaIn <= 0) {
        const headRad = cur.focusedRatio * Math.PI * 2 - Math.PI / 2;
        const sweepRad = ((cur.secondSweepAngle - 90) * Math.PI) / 180;
        const anchor = Math.random() < 0.6 ? sweepRad : headRad;
        const a1 = anchor - 0.13 - Math.random() * 0.16;
        const a2 = anchor + 0.13 + Math.random() * 0.16;
        const r1 = OUTER_RING_R + (Math.random() - 0.5) * 10;
        const r2 = OUTER_RING_R + (Math.random() - 0.5) * 14;
        bolts.push({
          segments: generateLightningBolt(
            C + Math.cos(a1) * r1,
            C + Math.sin(a1) * r1,
            C + Math.cos(a2) * r2,
            C + Math.sin(a2) * r2,
            { generations: 4, jitter: 0.3, branchChance: 0.36, maxBranchDepth: 1, baseWidth: 1.25 }
          ),
          age: 0,
          life: 0.24 + Math.random() * 0.12,
          peakAlpha: 0.92,
          tint: 'emerald',
          originX: C + Math.cos(anchor) * r1,
          originY: C + Math.sin(anchor) * r1,
          scatterStrength: 0.12,
          leaderRatio: 0.04,
        });
        nextCoronaIn = 0.24 + Math.random() * 0.34;
      }

      // Occasional high-voltage jump arc between brass rivets
      nextArcIn -= dt;
      if (nextArcIn <= 0) {
        const a1 = Math.random() * Math.PI * 2;
        const span = 0.44 + Math.random() * 0.72;
        const a2 = a1 + (Math.random() < 0.5 ? span : -span);
        const r1 = cur.isRunning ? OUTER_RING_R + 18 : BEZEL_R - 6;
        const r2 = BEZEL_R - 5;
        bolts.push({
          segments: generateLightningBolt(
            C + Math.cos(a1) * r1,
            C + Math.sin(a1) * r1,
            C + Math.cos(a2) * r2,
            C + Math.sin(a2) * r2,
            {
              generations: 5,
              jitter: 0.26,
              branchChance: cur.isRunning ? 0.48 : 0.26,
              maxBranchDepth: 2,
              baseWidth: cur.isRunning ? 1.6 : 1.05,
            }
          ),
          age: 0,
          life: cur.isRunning ? 0.44 : 0.34,
          peakAlpha: cur.isRunning ? 0.94 : 0.46,
          tint: Math.random() < 0.18 ? 'gold' : 'emerald',
          originX: C + Math.cos((a1 + a2) * 0.5) * r1,
          originY: C + Math.sin((a1 + a2) * 0.5) * r1,
          scatterStrength: 0.16,
          leaderRatio: 0.05,
        });
        nextArcIn = cur.isRunning
          ? 2.6 + Math.random() * 2.4
          : cur.isPaused
          ? 5.8 + Math.random() * 3.8
          : 4.8 + Math.random() * 3.4;
      }

      // Tungsten-white sparks trailing the sweeping hand
      if (cur.isRunning && sparks.length < 24 && Math.random() < dt * 7.5) {
        const sweepRad = ((cur.secondSweepAngle - 90) * Math.PI) / 180;
        sparks.push({
          x: C + Math.cos(sweepRad) * TICK_R,
          y: C + Math.sin(sweepRad) * TICK_R,
          vx: (Math.random() - 0.5) * 36,
          vy: (Math.random() - 0.5) * 36,
          r: 0.75 + Math.random() * 1.1,
          alpha: 0.88,
          life: 0,
          maxLife: 0.28 + Math.random() * 0.24,
          depth: 1,
          tone: Math.random() < 0.28 ? 'brass' : 'jade',
          swayPhase: 0,
          swayAmp: 0,
          ballistic: true,
        });
      }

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
        ctx.save();
        ctx.strokeStyle = w.brass ? DOOM_COLORS.goldLight : DOOM_COLORS.sheath;
        ctx.globalAlpha = (1 - t) * (w.brass ? 0.48 : 0.65);
        ctx.lineWidth = Math.max(0.6, 2.2 * (1 - t));
        ctx.beginPath();
        ctx.arc(w.x, w.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        const t = p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = p.alpha * (1 - t);
        ctx.fillStyle = p.tone === 'brass' ? DOOM_COLORS.goldLight : DOOM_COLORS.core;
        ctx.shadowColor = p.tone === 'brass' ? DOOM_COLORS.gold : DOOM_COLORS.emerald;
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1 - t * 0.4), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.age += dt;
        if (b.age >= b.life) {
          bolts.splice(i, 1);
          continue;
        }
        drawRealisticBolt(ctx, b);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    rafId = window.requestAnimationFrame(frame);
    return () => {
      burstRef.current = null;
      window.removeEventListener('pointermove', onPointerMove);
      window.cancelAnimationFrame(rafId);
    };
  }, [isDoom, reducedMotion]);

  if (!isDoom) return null;

  const engraving = isRunning
    ? 'LATVERIA · ACTIVE'
    : isPaused
    ? 'STASIS HOLD'
    : isFinished
    ? 'SEALED'
    : isSavedStopped
    ? 'ARCHIVED'
    : 'LATVERIA';

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        data-testid="doctor-doom-stopwatch-fx"
        className="pointer-events-none absolute -inset-7 sm:-inset-9 w-[calc(100%+3.5rem)] h-[calc(100%+3.5rem)] sm:w-[calc(100%+4.5rem)] sm:h-[calc(100%+4.5rem)]"
      />

      {/* Restrained engraved pewter/brass dial inscription */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-[22%] left-1/2 -translate-x-1/2 text-[9px] font-mono font-medium tracking-[0.26em] whitespace-nowrap uppercase ${
          isRunning
            ? 'text-[#B8D8C6]/90'
            : isPaused
            ? 'text-[#C4A55A]/80'
            : 'text-[#8A9B93]/65'
        }`}
      >
        {engraving}
      </span>
    </>
  );
}
