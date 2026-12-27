'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { Volume2, VolumeX } from 'lucide-react';
import {
  computeArcDashOffset,
  computeBezelGlintAngle,
  computeContinuousSecondAngle,
  computePusherOffset,
  computeReactorGlowEnvelope,
  computeSubdialMinuteAngle,
  generateArcReactorSegments,
  generateRegularPolygonPoints,
  generateWatchGraduations,
  getIronManPalette,
  getIronManSuitVariant,
  IRON_MAN_RING_LAYOUTS,
  IRON_MAN_STORAGE_KEYS,
  IRON_MAN_WATCH_STYLES,
  normalizeWatchStyle,
  type IronManSuitVariant,
  type IronManWatchStyle,
  type WatchVisualState,
} from '@/lib/iron-man-fx';
import { createIronManAudioEngine, type IronManAudioEngine } from '@/lib/iron-man-audio';

const THEME_CHANGE_EVENT = 'ruvo-theme-change';

interface ThemeChangeEventDetail {
  surface?: string;
}

let sharedIronManAudio: IronManAudioEngine | null = null;

function getSharedIronManAudio(): IronManAudioEngine | null {
  if (typeof window === 'undefined') return null;
  if (!sharedIronManAudio) {
    sharedIronManAudio = createIronManAudioEngine();
  }
  return sharedIronManAudio;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReduced(mq.matches);
    Promise.resolve().then(apply);
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  return reduced;
}

/**
 * Tracks whether the active theme is Iron Man Mark VII or Mark LXXXV.
 * Distinguishes active user switches (`switchActivatedSeq`) from initial page load.
 */
export function useIronManThemeState(): {
  suitVariant: IronManSuitVariant | null;
  isIronMan: boolean;
  switchActivatedSeq: number;
} {
  const [state, setState] = useState<{
    suitVariant: IronManSuitVariant | null;
    switchActivatedSeq: number;
  }>({
    suitVariant: null,
    switchActivatedSeq: 0,
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const initial = getIronManSuitVariant(document.documentElement.getAttribute('data-surface'));
    if (initial) {
      Promise.resolve().then(() => {
        setState((prev) =>
          prev.suitVariant === initial ? prev : { suitVariant: initial, switchActivatedSeq: prev.switchActivatedSeq }
        );
      });
    }

    const onThemeChange = (event: Event) => {
      const detail = (event as CustomEvent<ThemeChangeEventDetail>).detail;
      const nextSurface = detail?.surface ?? document.documentElement.getAttribute('data-surface');
      const nextVariant = getIronManSuitVariant(nextSurface);
      setState((prev) => {
        if (nextVariant === prev.suitVariant) return prev;
        return {
          suitVariant: nextVariant,
          switchActivatedSeq: nextVariant ? prev.switchActivatedSeq + 1 : prev.switchActivatedSeq,
        };
      });
    };

    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
  }, []);

  return {
    suitVariant: state.suitVariant,
    isIronMan: state.suitVariant !== null,
    switchActivatedSeq: state.switchActivatedSeq,
  };
}

/**
 * Subtle viewport armor-seam sheen played once (~1.2s, non-blocking) strictly
 * when actively switching into an Iron Man theme. Renders zero DOM otherwise.
 */
export function IronManAmbientFX() {
  const { suitVariant, isIronMan, switchActivatedSeq } = useIronManThemeState();
  const reducedMotion = usePrefersReducedMotion();
  const [showSheen, setShowSheen] = useState(false);

  // Ensure optional watch audio shuts off immediately when leaving Iron Man themes
  useEffect(() => {
    if (!isIronMan && sharedIronManAudio) {
      sharedIronManAudio.disable();
    }
  }, [isIronMan]);

  useEffect(() => {
    if (!isIronMan || reducedMotion || switchActivatedSeq === 0) return;
    const startTimer = window.setTimeout(() => setShowSheen(true), 0);
    const endTimer = window.setTimeout(() => setShowSheen(false), 1300);
    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(endTimer);
      Promise.resolve().then(() => setShowSheen(false));
    };
  }, [isIronMan, switchActivatedSeq, reducedMotion]);

  if (!showSheen || !suitVariant) return null;

  return (
    <div
      aria-hidden="true"
      className="iron-man-intro-overlay pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      <div className="iron-man-intro-sheen" />
    </div>
  );
}

export interface IronManStopwatchDialProps {
  suitVariant: IronManSuitVariant;
  watchFocusLabel: string;
  watchFocusSec: number;
  watchFocusClockText: string;
  sharedElapsedSec: number;
  sharedElapsedClockText: string;
  focusedRatio: number;
  elapsedRatio: number;
  focusedClockSizeClass: string;
  plannedSec: number | null;
  isRunning: boolean;
  isPaused: boolean;
  isFinished: boolean;
  isSavedStopped: boolean;
  isOverTarget: boolean;
  splitCount: number;
}

const CX = 200;
const CY = 200;

const OUTER_RING_R = 148;
const OUTER_RING_C = 2 * Math.PI * OUTER_RING_R;
const INNER_RING_R = 132;
const INNER_RING_C = 2 * Math.PI * INNER_RING_R;

const HUD_OUTER_R = 152;
const HUD_OUTER_C = 2 * Math.PI * HUD_OUTER_R;
const HUD_INNER_R = 136;
const HUD_INNER_C = 2 * Math.PI * HUD_INNER_R;

const WATCH_TICKS = generateWatchGraduations(300, CX, 174);
const MECHANICAL_TICKS = generateWatchGraduations(60, CX, 152);
const HUD_TICKS = generateWatchGraduations(120, CX, 168);

const MARK_7_SEGMENTS = generateArcReactorSegments(10, 84, 114, 5.2, CX);
const MARK_85_SEGMENTS = generateArcReactorSegments(12, 86, 114, 4.4, CX);
const MARK_85_OUTER_HEX = generateRegularPolygonPoints(6, 122, CX, 0);
const MARK_85_INNER_HEX = generateRegularPolygonPoints(6, 80, CX, 30);

const SUBDIAL_CX = 200;
const SUBDIAL_CY = 278;
const SUBDIAL_R = 26;
const SUBDIAL_TICKS = generateWatchGraduations(12, SUBDIAL_CX, SUBDIAL_R - 2);

function isNearCardinalAngle(angleDeg: number, clearanceDeg = 4.2): boolean {
  const norm = ((angleDeg % 360) + 360) % 360;
  return (
    norm < clearanceDeg ||
    norm > 360 - clearanceDeg ||
    Math.abs(norm - 90) < clearanceDeg ||
    Math.abs(norm - 180) < clearanceDeg ||
    Math.abs(norm - 270) < clearanceDeg
  );
}

const CARDINAL_LABELS: Array<{ label: string; x: number; y: number }> = [
  { label: '60', x: CX, y: 36 },
  { label: '15', x: 366, y: CY + 3 },
  { label: '30', x: CX, y: 370 },
  { label: '45', x: 34, y: CY + 3 },
];

/** Coordinate system matching /public/assets/iron-man-arc-bezel.png (560x560 centered at 280,280). */
const ARC_CX = 280;
const ARC_CY = 280;
const ARC_RING = IRON_MAN_RING_LAYOUTS.arcReactor;
const ARC_OUTER_PROGRESS_R = ARC_RING.outerRadius;
const ARC_OUTER_PROGRESS_C = 2 * Math.PI * ARC_OUTER_PROGRESS_R;
const ARC_INNER_PROGRESS_R = ARC_RING.innerRadius;
const ARC_INNER_PROGRESS_C = 2 * Math.PI * ARC_INNER_PROGRESS_R;

/** Coordinate system matching /public/assets/iron-man-mechanical-watch.png (1024x1024 centered at 512,512). */
const MECH_CX = 512;
const MECH_CY = 512;
const MECH_RING = IRON_MAN_RING_LAYOUTS.mechanical;
const MECH_OUTER_PROGRESS_R = MECH_RING.outerRadius;
const MECH_OUTER_PROGRESS_C = 2 * Math.PI * MECH_OUTER_PROGRESS_R;
const MECH_INNER_PROGRESS_R = MECH_RING.innerRadius;
const MECH_INNER_PROGRESS_C = 2 * Math.PI * MECH_INNER_PROGRESS_R;

function generateRivetPositions(count: number, radius: number, center = CX): Array<{ x: number; y: number }> {
  const rivets: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    const rad = ((i * (360 / count) - 90) * Math.PI) / 180;
    rivets.push({
      x: Number((center + Math.cos(rad) * radius).toFixed(2)),
      y: Number((center + Math.sin(rad) * radius).toFixed(2)),
    });
  }
  return rivets;
}

const MARK_7_RIVETS = generateRivetPositions(10, 119.5, CX);
const MARK_85_RIVETS = generateRivetPositions(6, 122, CX);

export function IronManStopwatchDial({
  suitVariant,
  watchFocusLabel,
  watchFocusSec,
  watchFocusClockText,
  sharedElapsedClockText,
  focusedRatio,
  elapsedRatio,
  focusedClockSizeClass,
  plannedSec,
  isRunning,
  isPaused,
  isFinished,
  isSavedStopped,
  isOverTarget,
  splitCount,
}: IronManStopwatchDialProps) {
  const palette = getIronManPalette(suitVariant);
  const reducedMotion = usePrefersReducedMotion();

  const [watchStyle, setWatchStyle] = useState<IronManWatchStyle>('arc-reactor');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [glintAngleDeg, setGlintAngleDeg] = useState(-34);
  const [pusherPressed, setPusherPressed] = useState<'top' | 'bottom' | null>(null);

  const dialContainerRef = useRef<HTMLDivElement | null>(null);
  const secondHandRef = useRef<SVGGElement | null>(null);
  const subdialHandRef = useRef<SVGGElement | null>(null);
  const auraCircleRef = useRef<SVGCircleElement | null>(null);

  const anchorWallMsRef = useRef<number>(0);
  const anchorSecRef = useRef<number>(watchFocusSec);
  const plannedSecRef = useRef<number | null>(plannedSec);
  const prevRunningRef = useRef<boolean>(isRunning);
  const prevPausedRef = useRef<boolean>(isPaused);
  const prevFinishedRef = useRef<boolean>(isFinished);
  const prevSplitCountRef = useRef<number>(splitCount);
  const lastTickSecRef = useRef<number>(watchFocusSec);
  const glintRafRef = useRef<number | null>(null);
  const pendingGlintRef = useRef<number>(-34);

  useEffect(() => {
    plannedSecRef.current = plannedSec;
  }, [plannedSec]);

  // Hydrate persisted watch style (sound always starts strictly OFF per browser autoplay & UX safety)
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(IRON_MAN_STORAGE_KEYS.WATCH_STYLE);
      if (saved) {
        Promise.resolve().then(() => setWatchStyle(normalizeWatchStyle(saved)));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleSelectStyle = useCallback((next: IronManWatchStyle) => {
    setWatchStyle(next);
    try {
      window.localStorage.setItem(IRON_MAN_STORAGE_KEYS.WATCH_STYLE, next);
    } catch {
      // Ignore storage errors
    }
    const engine = getSharedIronManAudio();
    if (engine?.isEnabled()) {
      engine.playPusherClick('pause');
    }
  }, []);

  const handleToggleSound = useCallback(() => {
    const engine = getSharedIronManAudio();
    if (!engine) return;
    setSoundEnabled((prev) => {
      if (prev) {
        engine.disable();
        return false;
      }
      const ok = engine.enable();
      if (ok) {
        engine.playPusherClick('start');
      }
      return ok;
    });
  }, []);

  // Re-anchor sub-second sweep whenever the integer watch second changes
  useEffect(() => {
    anchorWallMsRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
    anchorSecRef.current = watchFocusSec;
    if (!isRunning || reducedMotion) {
      const secAngle = computeContinuousSecondAngle(watchFocusSec);
      const subAngle = computeSubdialMinuteAngle(watchFocusSec, plannedSecRef.current);
      if (secondHandRef.current) {
        secondHandRef.current.style.transform = `rotate(${secAngle}deg)`;
      }
      if (subdialHandRef.current) {
        subdialHandRef.current.style.transform = `rotate(${subAngle}deg)`;
      }
    }
  }, [watchFocusSec, isRunning, reducedMotion, watchStyle]);

  // Zero-re-render 60fps sweeping hand + gentle breathing luminance directly on SVG DOM nodes
  useEffect(() => {
    if (reducedMotion || !isRunning) return;
    let rafId = 0;
    const startWall = performance.now();

    const applyFrame = (now: number) => {
      const deltaSec = Math.min(1.08, Math.max(0, (now - anchorWallMsRef.current) / 1000));
      const smoothSec = anchorSecRef.current + deltaSec;
      const secAngle = computeContinuousSecondAngle(smoothSec);
      if (secondHandRef.current) {
        secondHandRef.current.style.transform = `rotate(${secAngle}deg)`;
      }
      if (subdialHandRef.current) {
        const subAngle = computeSubdialMinuteAngle(smoothSec, plannedSecRef.current);
        subdialHandRef.current.style.transform = `rotate(${subAngle}deg)`;
      }
      if (auraCircleRef.current) {
        const breath = computeReactorGlowEnvelope('running', (now - startWall) / 1000);
        auraCircleRef.current.style.opacity = String(0.65 + 0.35 * breath);
      }
    };

    const frame = (now: number) => {
      applyFrame(now);
      rafId = requestAnimationFrame(frame);
    };

    // Apply immediately on mount, resume, or watch-style switch so the hand never flashes at 0deg
    applyFrame(startWall);
    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning, reducedMotion, watchStyle]);

  // Physical pusher depression feedback + optional sound cues on real timer state transitions
  useEffect(() => {
    const engine = getSharedIronManAudio();
    let timerId: number | null = null;

    if (isRunning && !prevRunningRef.current) {
      Promise.resolve().then(() => setPusherPressed('top'));
      timerId = window.setTimeout(() => setPusherPressed(null), 190);
      if (soundEnabled) engine?.playPusherClick('start');
    } else if (isPaused && !prevPausedRef.current) {
      Promise.resolve().then(() => setPusherPressed('top'));
      timerId = window.setTimeout(() => setPusherPressed(null), 190);
      if (soundEnabled) engine?.playPusherClick('pause');
    } else if (isFinished && !prevFinishedRef.current) {
      Promise.resolve().then(() => setPusherPressed('bottom'));
      timerId = window.setTimeout(() => setPusherPressed(null), 220);
      if (soundEnabled) engine?.playGoalChime();
    }

    if (splitCount > prevSplitCountRef.current) {
      Promise.resolve().then(() => setPusherPressed('bottom'));
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => setPusherPressed(null), 190);
      if (soundEnabled) engine?.playSplitSnap();
    }

    prevRunningRef.current = isRunning;
    prevPausedRef.current = isPaused;
    prevFinishedRef.current = isFinished;
    prevSplitCountRef.current = splitCount;

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [isRunning, isPaused, isFinished, splitCount, soundEnabled]);

  // Optional quiet escapement tick (Mechanical style) & faint ambient reactor hum (Arc Reactor style)
  useEffect(() => {
    const engine = getSharedIronManAudio();
    if (!engine) return;
    engine.setHumActive(soundEnabled && isRunning && watchStyle === 'arc-reactor');
  }, [soundEnabled, isRunning, watchStyle]);

  useEffect(() => {
    if (soundEnabled && isRunning && watchStyle === 'mechanical' && watchFocusSec !== lastTickSecRef.current) {
      getSharedIronManAudio()?.playEscapementTick(true);
    }
    lastTickSecRef.current = watchFocusSec;
  }, [watchFocusSec, soundEnabled, isRunning, watchStyle]);

  useEffect(() => {
    return () => {
      if (glintRafRef.current !== null) cancelAnimationFrame(glintRafRef.current);
      sharedIronManAudio?.setHumActive(false);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || !dialContainerRef.current) return;
    const rect = dialContainerRef.current.getBoundingClientRect();
    pendingGlintRef.current = computeBezelGlintAngle(
      e.clientX,
      e.clientY,
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
      -34
    );
    if (glintRafRef.current === null) {
      glintRafRef.current = requestAnimationFrame(() => {
        glintRafRef.current = null;
        setGlintAngleDeg(pendingGlintRef.current);
      });
    }
  };

  const handlePointerLeave = () => {
    pendingGlintRef.current = -34;
    setGlintAngleDeg(-34);
  };

  const visualState: WatchVisualState = isFinished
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

  const baseGlow = computeReactorGlowEnvelope(visualState, 0);
  const initialSubdialAngle = computeSubdialMinuteAngle(watchFocusSec, plannedSec);

  const primaryAccentHex = isFinished
    ? palette.ringFocusedFinished
    : isOverTarget || isPaused
    ? palette.ringFocusedPaused
    : isRunning
    ? palette.ringFocusedRunning
    : palette.ringFocusedIdle;

  const primaryCoreHex = isFinished
    ? palette.ringFocusedFinishedCore
    : isOverTarget || isPaused
    ? palette.ringFocusedPausedCore
    : isRunning
    ? palette.ringFocusedRunningCore
    : palette.ringFocusedIdleCore;

  const outerOffset = computeArcDashOffset(focusedRatio, ARC_OUTER_PROGRESS_C);
  const innerOffset = computeArcDashOffset(elapsedRatio, ARC_INNER_PROGRESS_C);
  const mechOuterOffset = computeArcDashOffset(focusedRatio, MECH_OUTER_PROGRESS_C);
  const mechInnerOffset = computeArcDashOffset(elapsedRatio, MECH_INNER_PROGRESS_C);
  const hudOuterOffset = computeArcDashOffset(focusedRatio, HUD_OUTER_C);
  const hudInnerOffset = computeArcDashOffset(elapsedRatio, HUD_INNER_C);

  const topPusherTravel = computePusherOffset(pusherPressed === 'top', 4.5);
  const bottomPusherTravel = computePusherOffset(pusherPressed === 'bottom', 4.5);

  const reactorSegments = suitVariant === 'mark-85' ? MARK_85_SEGMENTS : MARK_7_SEGMENTS;
  const rivetPositions = suitVariant === 'mark-85' ? MARK_85_RIVETS : MARK_7_RIVETS;
  const activeStyleMeta = IRON_MAN_WATCH_STYLES.find((s) => s.id === watchStyle) ?? IRON_MAN_WATCH_STYLES[0];

  const splitMarkers = useMemo(() => {
    const capped = Math.min(24, Math.max(0, splitCount));
    return Array.from({ length: capped }, (_, idx) => ((idx + 1) / (capped + 1)) * 360);
  }, [splitCount]);

  return (
    <div className="mt-5 w-full flex flex-col items-center">
      {/* Compact Watch Style Switcher + Optional Sound Control */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <div
          role="radiogroup"
          aria-label="Realistic watch style"
          className="inline-flex items-center gap-0.5 p-1 rounded-xl border border-[#3D2125] bg-[#120A0C]"
        >
          {IRON_MAN_WATCH_STYLES.map((opt) => {
            const active = watchStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`iron-watch-style-${opt.id}`}
                title={opt.hint}
                onClick={() => handleSelectStyle(opt.id)}
                style={active ? { backgroundColor: palette.armorGold, color: palette.canvas } : undefined}
                className={`px-3 py-1.5 rounded-lg text-xs transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'font-semibold'
                    : 'font-medium text-[#C8B8AD] hover:text-[#FBF4EC] hover:bg-white/5'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleToggleSound}
          aria-pressed={soundEnabled}
          data-testid="iron-watch-sound-toggle"
          title={soundEnabled ? 'Mute mechanical watch sounds' : 'Enable subtle mechanical watch sounds'}
          style={
            soundEnabled
              ? {
                  borderColor: `${palette.arcCyan}80`,
                  backgroundColor: `${palette.arcCyan}1F`,
                }
              : undefined
          }
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            soundEnabled
              ? 'text-[#E8F9FF]'
              : 'border-[#3D2125] bg-[#120A0C] text-[#B7A79B] hover:text-[#FBF4EC]'
          }`}
        >
          {soundEnabled ? (
            <Volume2 className="w-3.5 h-3.5" style={{ color: palette.arcCyan }} aria-hidden="true" />
          ) : (
            <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{soundEnabled ? 'Sound On' : 'Sound Off'}</span>
        </button>
      </div>

      {/* Quiet unboxed suit metadata */}
      <p className="mt-2 text-[11px] text-[#B7A79B] flex flex-wrap items-center justify-center gap-1.5">
        <span className="font-medium" style={{ color: palette.armorGoldBright }}>
          {palette.displayName}
        </span>
        <span aria-hidden="true">·</span>
        <span>{palette.filmLabel}</span>
        <span aria-hidden="true">·</span>
        <span>{activeStyleMeta.label}</span>
      </p>

      {/* Realistic Watch Assembly */}
      <div
        ref={dialContainerRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        data-testid="iron-man-watch-dial"
        data-watch-style={watchStyle}
        data-suit-variant={suitVariant}
        className={`relative flex items-center justify-center select-none ${
          watchStyle === 'arc-reactor'
            ? 'mt-3 w-[348px] h-[348px] sm:w-[464px] sm:h-[464px]'
            : watchStyle === 'mechanical'
            ? '-mt-6 sm:-mt-10 w-[368px] h-[368px] sm:w-[512px] sm:h-[512px]'
            : 'mt-3 w-[320px] h-[320px] sm:w-[404px] sm:h-[404px]'
        }`}
      >
        {/* Lightweight grounded depth shadow + crimson/cyan side rim glow for Arc Reactor */}
        {watchStyle === 'arc-reactor' ? (
          <>
            <div
              aria-hidden="true"
              className="absolute -inset-20 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 31% 52%, rgba(205, 24, 38, 0.30) 0%, rgba(145, 16, 26, 0.12) 26%, rgba(0,0,0,0) 52%), radial-gradient(circle at 69% 54%, rgba(56, 189, 255, 0.24) 0%, rgba(28, 120, 210, 0.09) 26%, rgba(0,0,0,0) 52%)',
              }}
            />
            <div
              aria-hidden="true"
              className="absolute -inset-8 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 50% 53%, rgba(0,0,0,0.68) 44%, rgba(0,0,0,0.22) 60%, rgba(0,0,0,0) 74%)',
                transform: 'translateY(8px)',
              }}
            />
            {/* Photorealistic 3D Iron Man Arc Reactor bezel & dark sapphire dial (1120x1120 sharpened Retina asset) */}
            <Image
              src="/assets/iron-man-arc-bezel.png"
              alt=""
              fill
              priority
              quality={100}
              sizes="(max-width: 640px) 700px, 1120px"
              referrerPolicy="no-referrer"
              className="z-10 object-contain pointer-events-none select-none"
            />
          </>
        ) : watchStyle === 'mechanical' ? (
          <>
            <div
              aria-hidden="true"
              className="absolute -inset-16 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 28% 52%, rgba(190, 26, 36, 0.24) 0%, rgba(130, 14, 24, 0.09) 28%, rgba(0,0,0,0) 54%), radial-gradient(circle at 72% 52%, rgba(226, 174, 72, 0.16) 0%, rgba(160, 112, 32, 0.05) 28%, rgba(0,0,0,0) 54%)',
              }}
            />
            <div
              aria-hidden="true"
              className="absolute inset-8 rounded-full pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 50% 56%, rgba(0,0,0,0.72) 48%, rgba(0,0,0,0.24) 66%, rgba(0,0,0,0) 80%)',
                transform: 'translateY(12px)',
              }}
            />
            {/* Ultra-sharp native 1024x1024 photorealistic 3D Mechanical Tourbillon watch */}
            <Image
              src="/assets/iron-man-mechanical-watch.png"
              alt=""
              fill
              priority
              quality={100}
              sizes="(max-width: 640px) 740px, 1024px"
              referrerPolicy="no-referrer"
              className="z-10 object-contain pointer-events-none select-none"
            />
          </>
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-4 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 50% 54%, rgba(0,0,0,0.68) 58%, rgba(0,0,0,0.22) 74%, rgba(0,0,0,0) 86%)',
              transform: 'translateY(10px) scale(1.04)',
            }}
          />
        )}

        <svg
          viewBox={
            watchStyle === 'arc-reactor'
              ? '0 0 560 560'
              : watchStyle === 'mechanical'
              ? '0 0 1024 1024'
              : '-14 -14 428 428'
          }
          shapeRendering={watchStyle !== 'glass-hud' ? 'geometricPrecision' : undefined}
          className={
            watchStyle === 'arc-reactor' || watchStyle === 'mechanical'
              ? 'relative z-20 w-full h-full overflow-visible'
              : 'relative z-10 w-full h-full overflow-visible'
          }
          role="img"
          aria-label={`${palette.displayName} ${activeStyleMeta.label} showing ${watchFocusClockText} ${watchFocusLabel.toLowerCase()} and ${sharedElapsedClockText} elapsed`}
        >
          <defs>
            {/* Outer machined gold bezel */}
            <linearGradient
              id={`im-bezel-gold-${suitVariant}`}
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
              gradientTransform={`rotate(${glintAngleDeg} 0.5 0.5)`}
            >
              <stop offset="0%" stopColor={palette.bezelGradientStops[0]} />
              <stop offset="22%" stopColor={palette.bezelGradientStops[1]} />
              <stop offset="48%" stopColor={palette.bezelGradientStops[2]} />
              <stop offset="72%" stopColor={palette.bezelGradientStops[3]} />
              <stop offset="100%" stopColor={palette.bezelGradientStops[4]} />
            </linearGradient>

            {/* Brushed steel inner flange */}
            <linearGradient
              id={`im-bezel-steel-${suitVariant}`}
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
              gradientTransform={`rotate(${glintAngleDeg + 22} 0.5 0.5)`}
            >
              <stop offset="0%" stopColor={palette.steelDark} />
              <stop offset="28%" stopColor={palette.steelMid} />
              <stop offset="48%" stopColor={palette.steelLight} />
              <stop offset="68%" stopColor={palette.steelMid} />
              <stop offset="100%" stopColor={palette.steelDark} />
            </linearGradient>

            {/* Deep crimson armor case edge */}
            <linearGradient id={`im-case-crimson-${suitVariant}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={palette.armorCrimson} />
              <stop offset="46%" stopColor={palette.armorCrimsonDeep} />
              <stop offset="100%" stopColor="#1A0608" />
            </linearGradient>

            {/* Recessed dial plate radial depth */}
            <radialGradient id={`im-dial-plate-${suitVariant}`} cx="50%" cy="42%" r="58%">
              <stop offset="0%" stopColor="#1B1215" />
              <stop offset="56%" stopColor="#0E080A" />
              <stop offset="100%" stopColor="#050304" />
            </radialGradient>

            {/* Controlled reactor chamber radial glow (zero feGaussianBlur cost) */}
            <radialGradient id={`im-reactor-aura-${suitVariant}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={primaryCoreHex} stopOpacity="0.22" />
              <stop offset="44%" stopColor={primaryAccentHex} stopOpacity="0.14" />
              <stop offset="78%" stopColor={primaryAccentHex} stopOpacity="0.035" />
              <stop offset="100%" stopColor={primaryAccentHex} stopOpacity="0" />
            </radialGradient>

            {/* Domed sapphire crystal reflection */}
            <linearGradient id={`im-sapphire-glare-${suitVariant}`} x1="12%" y1="8%" x2="72%" y2="70%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
              <stop offset="28%" stopColor="#EAF7FF" stopOpacity="0.055" />
              <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>

            {/* Clip path for crystal glare inside bezel */}
            <clipPath id={`im-crystal-clip-${suitVariant}`}>
              <circle cx={CX} cy={CY} r={watchStyle === 'arc-reactor' ? 156 : 172} />
            </clipPath>

            {/* Photorealistic 3D Arc Reactor overlay gradients & core occlusion mask */}
            <radialGradient id={`im-arc-live-aura-${suitVariant}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={primaryCoreHex} stopOpacity="0.16" />
              <stop offset="48%" stopColor={primaryAccentHex} stopOpacity="0.11" />
              <stop offset="82%" stopColor={primaryAccentHex} stopOpacity="0.03" />
              <stop offset="100%" stopColor={primaryAccentHex} stopOpacity="0" />
            </radialGradient>

            <linearGradient id={`im-arc-bracket-gold-${suitVariant}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FBE59E" />
              <stop offset="32%" stopColor="#D7A744" />
              <stop offset="68%" stopColor="#B8862B" />
              <stop offset="100%" stopColor="#6D4B16" />
            </linearGradient>

            <linearGradient id={`im-arc-bracket-hi-${suitVariant}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="rgba(255, 248, 214, 0.65)" />
              <stop offset="50%" stopColor="rgba(215, 167, 68, 0.15)" />
              <stop offset="100%" stopColor="rgba(255, 232, 168, 0.5)" />
            </linearGradient>

            {/* Keeps the glowing 3D cyan triangular Arc Reactor core at 6 o'clock shining cleanly in front of the arcs */}
            <mask id={`im-arc-core-mask-${suitVariant}`}>
              <rect x="0" y="0" width="560" height="560" fill="white" />
              <polygon points="247,382 313,382 280,432" fill="black" />
              <rect x="256" y="424" width="48" height="20" rx="5" fill="black" />
            </mask>

            {/* Photorealistic 3D Mechanical Watch overlay gradients & hourglass sub-dial occlusion mask */}
            <radialGradient id={`im-mech-live-aura-${suitVariant}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={primaryCoreHex} stopOpacity="0.11" />
              <stop offset="52%" stopColor={primaryAccentHex} stopOpacity="0.08" />
              <stop offset="86%" stopColor={primaryAccentHex} stopOpacity="0.02" />
              <stop offset="100%" stopColor={primaryAccentHex} stopOpacity="0" />
            </radialGradient>

            <linearGradient id={`im-mech-gold-frame-${suitVariant}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FDE6A8" />
              <stop offset="28%" stopColor="#D6A54B" />
              <stop offset="68%" stopColor="#9A6D22" />
              <stop offset="100%" stopColor="#5B3B0E" />
            </linearGradient>

            <linearGradient id={`im-mech-gold-hi-${suitVariant}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="rgba(255, 246, 206, 0.72)" />
              <stop offset="50%" stopColor="rgba(214, 165, 75, 0.14)" />
              <stop offset="100%" stopColor="rgba(255, 232, 166, 0.56)" />
            </linearGradient>

            {/* Keeps the 6 o'clock hourglass sub-dial bezel shining cleanly in front of the live progress rings */}
            <mask id={`im-mech-subdial-mask-${suitVariant}`}>
              <rect x="0" y="0" width="1024" height="1024" fill="white" />
              <circle cx="516" cy="717" r="65" fill="black" />
            </mask>
          </defs>

          {/* Outer Armor Case Shell (strictly Glass HUD — Arc Reactor & Mechanical use photorealistic 3D assets) */}
          {watchStyle === 'glass-hud' && (
            <>
              <circle
                cx={CX}
                cy={CY}
                r="192"
                fill={watchStyle === 'glass-hud' ? '#0C080A' : `url(#im-case-crimson-${suitVariant})`}
                stroke={palette.armorGoldMuted}
                strokeWidth="1.2"
              />

              {/* Primary Machined Gold Bezel */}
              <circle
                cx={CX}
                cy={CY}
                r="186"
                fill="none"
                stroke={`url(#im-bezel-gold-${suitVariant})`}
                strokeWidth={watchStyle === 'glass-hud' ? 3 : 8}
              />

              {/* Fine Machined Outer Lip Highlight */}
              <circle
                cx={CX}
                cy={CY}
                r="190"
                fill="none"
                stroke="rgba(255,245,214,0.16)"
                strokeWidth="0.8"
              />

              {/* Brushed Steel Inner Bezel Ring */}
              <circle
                cx={CX}
                cy={CY}
                r="177"
                fill={`url(#im-dial-plate-${suitVariant})`}
                stroke={`url(#im-bezel-steel-${suitVariant})`}
                strokeWidth={watchStyle === 'glass-hud' ? 2 : 5}
              />

              {/* Subtle Recessed Luminance Chamber */}
              <circle
                ref={auraCircleRef}
                cx={CX}
                cy={CY}
                r="168"
                fill={`url(#im-reactor-aura-${suitVariant})`}
                style={{ opacity: baseGlow, transition: 'opacity 300ms ease-out' }}
              />
            </>
          )}

          {/* Subtle Cardinal Minute Numerals strictly on Glass HUD */}
          {watchStyle === 'glass-hud' && (
            <g
              aria-hidden="true"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              fontSize="8.5"
              fontWeight="600"
              textAnchor="middle"
            >
              {CARDINAL_LABELS.map((item) => (
                <text
                  key={item.label}
                  x={item.x}
                  y={item.y}
                  fill={palette.armorGoldBright}
                  fillOpacity="0.78"
                >
                  {item.label}
                </text>
              ))}
            </g>
          )}

          {/* ==================== STYLE 1: PHOTOREALISTIC 3D ARC REACTOR OVERLAY ==================== */}
          {watchStyle === 'arc-reactor' && (
            <g>
              {/* Soft breathing chamber luminance behind live arcs (zero-re-render ref) */}
              <circle
                ref={auraCircleRef}
                cx={ARC_CX}
                cy={ARC_CY}
                r="164"
                fill={`url(#im-arc-live-aura-${suitVariant})`}
                style={{ opacity: baseGlow, transition: 'opacity 300ms ease-out' }}
              />

              {/* Subtle 12 o'clock origin tick on inner track */}
              <line
                x1={ARC_CX}
                y1={ARC_CY - ARC_OUTER_PROGRESS_R - 7}
                x2={ARC_CX}
                y2={ARC_CY - ARC_INNER_PROGRESS_R + 5}
                stroke="rgba(255, 240, 198, 0.36)"
                strokeWidth="1.2"
                strokeLinecap="round"
                aria-hidden="true"
              />

              {/* ====== DUAL PROGRESS ARCS (Outer Thick Focus + Inner Thin Gold Elapsed) ====== */}
              <g mask={`url(#im-arc-core-mask-${suitVariant})`}>
                {/* Outer Focused Time Track */}
                <circle
                  cx={ARC_CX}
                  cy={ARC_CY}
                  r={ARC_OUTER_PROGRESS_R}
                  fill="none"
                  stroke={palette.ringOuterTrack}
                  strokeWidth={ARC_RING.outerArcWidth}
                />
                {/* Outer Focused Time Rich Depth Glow (trimmed for clean gap above Elapsed ring) */}
                {(isRunning || isFinished || focusedRatio > 0) && (
                  <circle
                    cx={ARC_CX}
                    cy={ARC_CY}
                    r={ARC_OUTER_PROGRESS_R}
                    fill="none"
                    stroke={primaryAccentHex}
                    strokeOpacity="0.46"
                    strokeWidth={ARC_RING.outerGlowWidth}
                    strokeLinecap="round"
                    strokeDasharray={ARC_OUTER_PROGRESS_C}
                    strokeDashoffset={outerOffset}
                    transform={`rotate(-90 ${ARC_CX} ${ARC_CY})`}
                    className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
                  />
                )}
                {/* Outer Focused Time Bold Progress Arc */}
                <circle
                  cx={ARC_CX}
                  cy={ARC_CY}
                  r={ARC_OUTER_PROGRESS_R}
                  fill="none"
                  stroke={primaryAccentHex}
                  strokeWidth={ARC_RING.outerArcWidth}
                  strokeLinecap="round"
                  strokeDasharray={ARC_OUTER_PROGRESS_C}
                  strokeDashoffset={outerOffset}
                  transform={`rotate(-90 ${ARC_CX} ${ARC_CY})`}
                  className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
                />
                {/* Crisp inner filament core */}
                {(isRunning || isFinished || focusedRatio > 0) && (
                  <circle
                    cx={ARC_CX}
                    cy={ARC_CY}
                    r={ARC_OUTER_PROGRESS_R}
                    fill="none"
                    stroke={primaryCoreHex}
                    strokeOpacity="0.9"
                    strokeWidth={ARC_RING.outerCoreWidth}
                    strokeLinecap="round"
                    strokeDasharray={ARC_OUTER_PROGRESS_C}
                    strokeDashoffset={outerOffset}
                    transform={`rotate(-90 ${ARC_CX} ${ARC_CY})`}
                    className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
                  />
                )}
                {/* Subtle bright specular core filament on running blue Focus ring */}
                {isRunning && focusedRatio > 0 && (
                  <circle
                    cx={ARC_CX}
                    cy={ARC_CY}
                    r={ARC_OUTER_PROGRESS_R}
                    fill="none"
                    stroke="#E6FBFF"
                    strokeOpacity="0.62"
                    strokeWidth={ARC_RING.outerSpecularWidth}
                    strokeLinecap="round"
                    strokeDasharray={ARC_OUTER_PROGRESS_C}
                    strokeDashoffset={outerOffset}
                    transform={`rotate(-90 ${ARC_CX} ${ARC_CY})`}
                    className="transition-[stroke-dashoffset] duration-300 ease-out"
                  />
                )}

                {/* Inner Elapsed Time Track */}
                <circle
                  cx={ARC_CX}
                  cy={ARC_CY}
                  r={ARC_INNER_PROGRESS_R}
                  fill="none"
                  stroke={palette.ringInnerTrack}
                  strokeWidth={ARC_RING.innerArcWidth}
                />
                {/* Inner Elapsed Time Depth Bloom (trimmed for clean gap below Focus ring) */}
                {elapsedRatio > 0 && (
                  <circle
                    cx={ARC_CX}
                    cy={ARC_CY}
                    r={ARC_INNER_PROGRESS_R}
                    fill="none"
                    stroke={palette.ringElapsed}
                    strokeOpacity="0.42"
                    strokeWidth={ARC_RING.innerGlowWidth}
                    strokeLinecap="round"
                    strokeDasharray={ARC_INNER_PROGRESS_C}
                    strokeDashoffset={innerOffset}
                    transform={`rotate(-90 ${ARC_CX} ${ARC_CY})`}
                    className="transition-[stroke-dashoffset] duration-300 ease-out"
                  />
                )}
                {/* Inner Elapsed Time Bold Deep Crimson Arc */}
                <circle
                  cx={ARC_CX}
                  cy={ARC_CY}
                  r={ARC_INNER_PROGRESS_R}
                  fill="none"
                  stroke={palette.ringElapsed}
                  strokeOpacity="0.98"
                  strokeWidth={ARC_RING.innerArcWidth}
                  strokeLinecap="round"
                  strokeDasharray={ARC_INNER_PROGRESS_C}
                  strokeDashoffset={innerOffset}
                  transform={`rotate(-90 ${ARC_CX} ${ARC_CY})`}
                  className="transition-[stroke-dashoffset] duration-300 ease-out"
                />
                {/* Crisp subtle crimson inner filament */}
                {elapsedRatio > 0 && (
                  <circle
                    cx={ARC_CX}
                    cy={ARC_CY}
                    r={ARC_INNER_PROGRESS_R}
                    fill="none"
                    stroke={palette.ringElapsedCore}
                    strokeOpacity="0.72"
                    strokeWidth={ARC_RING.innerCoreWidth}
                    strokeLinecap="round"
                    strokeDasharray={ARC_INNER_PROGRESS_C}
                    strokeDashoffset={innerOffset}
                    transform={`rotate(-90 ${ARC_CX} ${ARC_CY})`}
                    className="transition-[stroke-dashoffset] duration-300 ease-out"
                  />
                )}
              </g>

              {/* Sweeping precision reticle indicator dot on outer arc track (zero-re-render ref) */}
              <g
                ref={secondHandRef}
                aria-hidden="true"
                style={{
                  transformOrigin: `${ARC_CX}px ${ARC_CY}px`,
                  opacity: isRunning || isPaused || isFinished || focusedRatio > 0 ? 1 : 0.52,
                }}
              >
                <line
                  x1={ARC_CX}
                  y1={ARC_CY - ARC_OUTER_PROGRESS_R - 8}
                  x2={ARC_CX}
                  y2={ARC_CY - ARC_OUTER_PROGRESS_R + 8}
                  stroke={primaryCoreHex}
                  strokeOpacity="0.82"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <circle
                  cx={ARC_CX}
                  cy={ARC_CY - ARC_OUTER_PROGRESS_R}
                  r="4.2"
                  fill={primaryCoreHex}
                  stroke={primaryAccentHex}
                  strokeWidth="2"
                />
              </g>

              {/* Chamfered brushed-gold readout bracket matching the exact reference design */}
              <g aria-hidden="true" fill="none">
                <polygon
                  points="158,244 176,227 384,227 402,244 402,290 384,307 176,307 158,290"
                  fill="rgba(5, 9, 15, 0.48)"
                  stroke={`url(#im-arc-bracket-gold-${suitVariant})`}
                  strokeWidth="2.8"
                  strokeLinejoin="round"
                />
                <path
                  d="M 166,247 L 179,235 L 381,235 L 394,247 M 394,287 L 381,299 L 179,299 L 166,287"
                  stroke={`url(#im-arc-bracket-hi-${suitVariant})`}
                  strokeWidth="1.1"
                />
                {/* Crisp metallic left/right bevel accents */}
                <path d="M 160,247 L 160,287" stroke="#F8E29D" strokeOpacity="0.55" strokeWidth="1.2" />
                <path d="M 400,247 L 400,287" stroke="#F8E29D" strokeOpacity="0.55" strokeWidth="1.2" />
              </g>

              {/* Chamfered brushed-gold hexagonal badge for Elapsed clock (widened for HH:MM:SS) */}
              <g aria-hidden="true">
                <polygon
                  points="180,334 196,319 364,319 380,334 364,349 196,349"
                  fill="rgba(6, 10, 18, 0.78)"
                  stroke={`url(#im-arc-bracket-gold-${suitVariant})`}
                  strokeWidth="1.9"
                  strokeLinejoin="round"
                />
                <polygon
                  points="185,334 198,322 362,322 375,334 362,346 198,346"
                  fill="none"
                  stroke="rgba(255, 240, 186, 0.2)"
                  strokeWidth="0.8"
                />
              </g>
            </g>
          )}

          {/* ==================== STYLE 2: PHOTOREALISTIC 3D MECHANICAL TOURBILLON ==================== */}
          {watchStyle === 'mechanical' && (
            <g>
              {/* Soft breathing chamber glow behind live progress arcs (zero-re-render ref) */}
              <circle
                ref={auraCircleRef}
                cx={MECH_CX}
                cy={MECH_CY}
                r="280"
                fill={`url(#im-mech-live-aura-${suitVariant})`}
                style={{ opacity: baseGlow, transition: 'opacity 300ms ease-out' }}
              />

              {/* Subtle 12 o'clock origin tick right above inner progress track */}
              <line
                x1={MECH_CX}
                y1={MECH_CY - MECH_OUTER_PROGRESS_R - 9}
                x2={MECH_CX}
                y2={MECH_CY - MECH_INNER_PROGRESS_R + 7}
                stroke="rgba(255, 240, 198, 0.45)"
                strokeWidth="2.2"
                strokeLinecap="round"
                aria-hidden="true"
              />

              {/* ====== DUAL PROGRESS RINGS (Outer Thick Focus + Inner Thin Gold Elapsed, tucked behind 6h hourglass) ====== */}
              <g mask={`url(#im-mech-subdial-mask-${suitVariant})`}>
                {/* Outer Focused Time Track */}
                <circle
                  cx={MECH_CX}
                  cy={MECH_CY}
                  r={MECH_OUTER_PROGRESS_R}
                  fill="none"
                  stroke={palette.ringOuterTrack}
                  strokeWidth={MECH_RING.outerArcWidth}
                />
                {/* Outer Focused Time Rich Depth Glow (trimmed for clean gap above Elapsed ring) */}
                {(isRunning || isFinished || focusedRatio > 0) && (
                  <circle
                    cx={MECH_CX}
                    cy={MECH_CY}
                    r={MECH_OUTER_PROGRESS_R}
                    fill="none"
                    stroke={primaryAccentHex}
                    strokeOpacity="0.46"
                    strokeWidth={MECH_RING.outerGlowWidth}
                    strokeLinecap="round"
                    strokeDasharray={MECH_OUTER_PROGRESS_C}
                    strokeDashoffset={mechOuterOffset}
                    transform={`rotate(-90 ${MECH_CX} ${MECH_CY})`}
                    className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
                  />
                )}
                {/* Outer Focused Time Bold Progress Arc */}
                <circle
                  cx={MECH_CX}
                  cy={MECH_CY}
                  r={MECH_OUTER_PROGRESS_R}
                  fill="none"
                  stroke={primaryAccentHex}
                  strokeWidth={MECH_RING.outerArcWidth}
                  strokeLinecap="round"
                  strokeDasharray={MECH_OUTER_PROGRESS_C}
                  strokeDashoffset={mechOuterOffset}
                  transform={`rotate(-90 ${MECH_CX} ${MECH_CY})`}
                  className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
                />
                {/* Crisp inner filament core */}
                {(isRunning || isFinished || focusedRatio > 0) && (
                  <circle
                    cx={MECH_CX}
                    cy={MECH_CY}
                    r={MECH_OUTER_PROGRESS_R}
                    fill="none"
                    stroke={primaryCoreHex}
                    strokeOpacity="0.9"
                    strokeWidth={MECH_RING.outerCoreWidth}
                    strokeLinecap="round"
                    strokeDasharray={MECH_OUTER_PROGRESS_C}
                    strokeDashoffset={mechOuterOffset}
                    transform={`rotate(-90 ${MECH_CX} ${MECH_CY})`}
                    className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
                  />
                )}
                {/* Subtle bright specular core filament on running blue Focus ring */}
                {isRunning && focusedRatio > 0 && (
                  <circle
                    cx={MECH_CX}
                    cy={MECH_CY}
                    r={MECH_OUTER_PROGRESS_R}
                    fill="none"
                    stroke="#E6FBFF"
                    strokeOpacity="0.62"
                    strokeWidth={MECH_RING.outerSpecularWidth}
                    strokeLinecap="round"
                    strokeDasharray={MECH_OUTER_PROGRESS_C}
                    strokeDashoffset={mechOuterOffset}
                    transform={`rotate(-90 ${MECH_CX} ${MECH_CY})`}
                    className="transition-[stroke-dashoffset] duration-300 ease-out"
                  />
                )}

                {/* Inner Elapsed Time Track */}
                <circle
                  cx={MECH_CX}
                  cy={MECH_CY}
                  r={MECH_INNER_PROGRESS_R}
                  fill="none"
                  stroke={palette.ringInnerTrack}
                  strokeWidth={MECH_RING.innerArcWidth}
                />
                {/* Inner Elapsed Time Depth Bloom (trimmed for clean gap below Focus ring) */}
                {elapsedRatio > 0 && (
                  <circle
                    cx={MECH_CX}
                    cy={MECH_CY}
                    r={MECH_INNER_PROGRESS_R}
                    fill="none"
                    stroke={palette.ringElapsed}
                    strokeOpacity="0.42"
                    strokeWidth={MECH_RING.innerGlowWidth}
                    strokeLinecap="round"
                    strokeDasharray={MECH_INNER_PROGRESS_C}
                    strokeDashoffset={mechInnerOffset}
                    transform={`rotate(-90 ${MECH_CX} ${MECH_CY})`}
                    className="transition-[stroke-dashoffset] duration-300 ease-out"
                  />
                )}
                {/* Inner Elapsed Time Bold Deep Crimson Arc */}
                <circle
                  cx={MECH_CX}
                  cy={MECH_CY}
                  r={MECH_INNER_PROGRESS_R}
                  fill="none"
                  stroke={palette.ringElapsed}
                  strokeOpacity="0.98"
                  strokeWidth={MECH_RING.innerArcWidth}
                  strokeLinecap="round"
                  strokeDasharray={MECH_INNER_PROGRESS_C}
                  strokeDashoffset={mechInnerOffset}
                  transform={`rotate(-90 ${MECH_CX} ${MECH_CY})`}
                  className="transition-[stroke-dashoffset] duration-300 ease-out"
                />
                {/* Crisp subtle crimson inner filament */}
                {elapsedRatio > 0 && (
                  <circle
                    cx={MECH_CX}
                    cy={MECH_CY}
                    r={MECH_INNER_PROGRESS_R}
                    fill="none"
                    stroke={palette.ringElapsedCore}
                    strokeOpacity="0.72"
                    strokeWidth={MECH_RING.innerCoreWidth}
                    strokeLinecap="round"
                    strokeDasharray={MECH_INNER_PROGRESS_C}
                    strokeDashoffset={mechInnerOffset}
                    transform={`rotate(-90 ${MECH_CX} ${MECH_CY})`}
                    className="transition-[stroke-dashoffset] duration-300 ease-out"
                  />
                )}
              </g>

              {/* Sweeping precision reticle riding outer arc (zero-re-render ref) */}
              <g
                ref={secondHandRef}
                aria-hidden="true"
                style={{
                  transformOrigin: `${MECH_CX}px ${MECH_CY}px`,
                  opacity: isRunning || isPaused || isFinished || focusedRatio > 0 ? 1 : 0.54,
                }}
              >
                <line
                  x1={MECH_CX}
                  y1={MECH_CY - MECH_OUTER_PROGRESS_R - 12}
                  x2={MECH_CX}
                  y2={MECH_CY - MECH_OUTER_PROGRESS_R + 12}
                  stroke={primaryCoreHex}
                  strokeOpacity="0.86"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <circle
                  cx={MECH_CX}
                  cy={MECH_CY - MECH_OUTER_PROGRESS_R}
                  r="6.6"
                  fill={primaryCoreHex}
                  stroke={primaryAccentHex}
                  strokeWidth="3"
                />
              </g>

              {/* Machined brushed-gold chamfered frame around main live readout matching the reference watch */}
              <g aria-hidden="true" fill="none">
                <polygon
                  points="324,487 352,461 672,461 700,487 700,555 672,581 352,581 324,555"
                  fill="rgba(8, 7, 7, 0.72)"
                  stroke={`url(#im-mech-gold-frame-${suitVariant})`}
                  strokeWidth="4.2"
                  strokeLinejoin="round"
                />
                <path
                  d="M 336,491 L 357,472 L 667,472 L 688,491 M 688,551 L 667,570 L 357,570 L 336,551"
                  stroke={`url(#im-mech-gold-hi-${suitVariant})`}
                  strokeWidth="1.6"
                />
              </g>

              {/* Subtle chamfered brushed-gold badge framing Elapsed readout (widened for HH:MM:SS) */}
              <g aria-hidden="true">
                <polygon
                  points="352,612 370,593 654,593 672,612 654,631 370,631"
                  fill="rgba(9, 8, 8, 0.84)"
                  stroke={`url(#im-mech-gold-frame-${suitVariant})`}
                  strokeWidth="2.8"
                  strokeLinejoin="round"
                />
              </g>
            </g>
          )}

          {/* ==================== STYLE 3: BRUSHED-GLASS HUD DIAL ==================== */}
          {watchStyle === 'glass-hud' && (
            <g>
              {/* Optical hairline crosshairs */}
              <g aria-hidden="true" stroke={palette.arcCyan} strokeOpacity="0.18" strokeWidth="0.9">
                <line x1={CX} y1="36" x2={CX} y2="66" />
                <line x1={CX} y1="334" x2={CX} y2="364" />
                <line x1="36" y1={CY} x2="66" y2={CY} />
                <line x1="334" y1={CY} x2="364" y2={CY} />
              </g>

              {/* Concentric faint optical range rings */}
              <circle cx={CX} cy={CY} r="108" fill="none" stroke={palette.arcCyan} strokeOpacity="0.06" strokeWidth="0.8" />
              <circle
                cx={CX}
                cy={CY}
                r="122"
                fill="none"
                stroke="rgba(255,255,255,0.045)"
                strokeWidth="0.8"
                strokeDasharray="3 5"
              />

              {/* Fine optical degree graduations (clean apertures at 60/15/30/45) */}
              <g aria-hidden="true">
                {HUD_TICKS.filter((tick) => !isNearCardinalAngle(tick.angleDeg, 4.2)).map((tick) => (
                  <line
                    key={tick.index}
                    x1={tick.x1}
                    y1={tick.y1}
                    x2={tick.x2}
                    y2={tick.y2}
                    strokeWidth={tick.isFiveSecond ? 1.6 : 0.7}
                    stroke={
                      tick.isFiveSecond
                        ? 'rgba(247, 239, 231, 0.55)'
                        : 'rgba(183, 167, 155, 0.2)'
                    }
                  />
                ))}
              </g>

              {/* Outer Focused Telemetry Arc + Rich Depth Bloom */}
              <circle cx={CX} cy={CY} r={HUD_OUTER_R} fill="none" stroke={palette.ringOuterTrack} strokeWidth="5" />
              {(isRunning || isFinished) && focusedRatio > 0 && (
                <circle
                  cx={CX}
                  cy={CY}
                  r={HUD_OUTER_R}
                  fill="none"
                  stroke={primaryAccentHex}
                  strokeOpacity="0.42"
                  strokeWidth="11"
                  strokeLinecap="round"
                  strokeDasharray={HUD_OUTER_C}
                  strokeDashoffset={hudOuterOffset}
                  transform={`rotate(-90 ${CX} ${CY})`}
                  className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
                />
              )}
              <circle
                cx={CX}
                cy={CY}
                r={HUD_OUTER_R}
                fill="none"
                stroke={primaryAccentHex}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={HUD_OUTER_C}
                strokeDashoffset={hudOuterOffset}
                transform={`rotate(-90 ${CX} ${CY})`}
                className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
              />

              {/* Inner Elapsed Telemetry Arc */}
              <circle cx={CX} cy={CY} r={HUD_INNER_R} fill="none" stroke={palette.ringInnerTrack} strokeWidth="2.8" />
              <circle
                cx={CX}
                cy={CY}
                r={HUD_INNER_R}
                fill="none"
                stroke={palette.ringElapsed}
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeDasharray={HUD_INNER_C}
                strokeDashoffset={hudInnerOffset}
                transform={`rotate(-90 ${CX} ${CY})`}
                className="transition-[stroke-dashoffset] duration-300 ease-out"
              />

              {/* Real recorded split markers etched around optical track */}
              {splitMarkers.map((angle, idx) => (
                <line
                  key={`split-${idx}`}
                  x1={CX}
                  y1={CY - HUD_OUTER_R - 7}
                  x2={CX}
                  y2={CY - HUD_OUTER_R + 7}
                  stroke={palette.armorGoldBright}
                  strokeWidth="1.6"
                  transform={`rotate(${angle} ${CX} ${CY})`}
                />
              ))}

              {/* Precision glass framing corner brackets around readout */}
              <g aria-hidden="true" stroke={primaryAccentHex} strokeOpacity="0.48" strokeWidth="1.2" fill="none">
                <path d="M108,162 L108,150 L122,150" />
                <path d="M292,162 L292,150 L278,150" />
                <path d="M108,238 L108,250 L122,250" />
                <path d="M292,238 L292,250 L278,250" />
              </g>

              {/* Floating optical reticle needle (zero-re-render ref) */}
              <g
                ref={secondHandRef}
                aria-hidden="true"
                style={{
                  transformOrigin: `${CX}px ${CY}px`,
                }}
              >
                <line
                  x1={CX}
                  y1={CY - HUD_OUTER_R - 12}
                  x2={CX}
                  y2={CY - HUD_OUTER_R + 5}
                  stroke={primaryCoreHex}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx={CX} cy={CY - HUD_OUTER_R} r="3.8" fill={primaryAccentHex} />
              </g>
            </g>
          )}

          {/* Curved Domed Sapphire Crystal Glare (subtle top-left sheen strictly on Glass HUD) */}
          {watchStyle === 'glass-hud' && (
            <g clipPath={`url(#im-crystal-clip-${suitVariant})`} aria-hidden="true" className="pointer-events-none">
              <ellipse
                cx={CX - 48}
                cy={CY - 78}
                rx="185"
                ry="120"
                fill={`url(#im-sapphire-glare-${suitVariant})`}
                transform={`rotate(${glintAngleDeg * 0.25} ${CX} ${CY})`}
              />
            </g>
          )}
        </svg>

        {/* Crisp Tabular Center Readout (aligned inside chamfered brackets on Arc Reactor & Mechanical) */}
        {watchStyle === 'arc-reactor' ? (
          <div className="absolute inset-0 z-30 pointer-events-none">
            <span
              data-testid="stopwatch-focused-label"
              className="absolute left-1/2 -translate-x-1/2 top-[35.5%] text-[12px] sm:text-[15px] font-medium tracking-wide text-[#CBD6E2] whitespace-nowrap"
            >
              {watchFocusLabel}
            </span>
            <span
              data-testid="stopwatch-focused-clock"
              style={{
                color: '#F7EEDB',
                textShadow: `0 2px 14px rgba(0, 0, 0, 0.94), 0 0 20px ${primaryAccentHex}33`,
              }}
              className={`absolute left-1/2 top-[47.7%] -translate-x-1/2 -translate-y-1/2 font-mono ${focusedClockSizeClass} font-bold tracking-wider tabular-nums leading-none whitespace-nowrap`}
            >
              {watchFocusClockText}
            </span>
            <div
              style={{ color: palette.armorGoldBright }}
              className="absolute left-1/2 top-[59.7%] -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 text-[11px] sm:text-[14px] font-mono tabular-nums whitespace-nowrap"
            >
              <span className="font-medium">Elapsed</span>
              <span data-testid="stopwatch-elapsed-clock" className="font-bold">
                {sharedElapsedClockText}
              </span>
            </div>
          </div>
        ) : watchStyle === 'mechanical' ? (
          <div className="absolute inset-0 z-30 pointer-events-none">
            <span
              data-testid="stopwatch-focused-label"
              className="absolute left-1/2 -translate-x-1/2 top-[41.3%] -translate-y-1/2 text-[9px] sm:text-[12px] font-semibold uppercase tracking-[0.14em] text-[#EED394] whitespace-nowrap"
            >
              {watchFocusLabel}
            </span>
            <span
              data-testid="stopwatch-focused-clock"
              style={{
                color: '#F9E29E',
                textShadow: `0 2px 14px rgba(0, 0, 0, 0.95), 0 0 22px rgba(234, 185, 73, 0.28)`,
              }}
              className={`absolute left-1/2 top-[50.9%] -translate-x-1/2 -translate-y-1/2 font-mono ${focusedClockSizeClass} font-bold tracking-wider tabular-nums leading-none whitespace-nowrap`}
            >
              {watchFocusClockText}
            </span>
            <div
              style={{ color: '#E9BE66' }}
              className="absolute left-1/2 top-[59.8%] -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 text-[9.5px] sm:text-[12.5px] font-mono tabular-nums whitespace-nowrap"
            >
              <span className="font-medium">Elapsed</span>
              <span data-testid="stopwatch-elapsed-clock" className="font-bold">
                {sharedElapsedClockText}
              </span>
            </div>
          </div>
        ) : (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center px-12 pointer-events-none">
            <span
              data-testid="stopwatch-focused-label"
              className="text-[11px] font-medium tracking-wide text-[#B7A79B]"
            >
              {watchFocusLabel}
            </span>
            <span
              data-testid="stopwatch-focused-clock"
              style={{
                color: palette.text,
                textShadow: `0 2px 10px rgba(0, 0, 0, 0.9), 0 0 18px ${primaryAccentHex}33`,
              }}
              className={`mt-1 font-mono ${focusedClockSizeClass} font-bold tracking-tight tabular-nums leading-none`}
            >
              {watchFocusClockText}
            </span>

            <div
              style={{ color: palette.armorGoldBright }}
              className="mt-2.5 flex items-center gap-1.5 text-xs font-mono tabular-nums"
            >
              <span>Elapsed</span>
              <span data-testid="stopwatch-elapsed-clock" className="font-semibold">
                {sharedElapsedClockText}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
