'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

    const frame = (now: number) => {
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
      rafId = requestAnimationFrame(frame);
    };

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
  const initialSecondAngle = computeContinuousSecondAngle(watchFocusSec);
  const initialSubdialAngle = computeSubdialMinuteAngle(watchFocusSec, plannedSec);

  const primaryAccentHex = isFinished
    ? palette.doneEmerald
    : isOverTarget || isPaused
    ? palette.pausedAmber
    : isRunning
    ? palette.arcCyan
    : palette.armorGold;

  const primaryCoreHex = isFinished
    ? '#DDFCEF'
    : isOverTarget || isPaused
    ? '#FFF4D4'
    : isRunning
    ? palette.arcCore
    : palette.armorGoldBright;

  const outerOffset = computeArcDashOffset(focusedRatio, OUTER_RING_C);
  const innerOffset = computeArcDashOffset(elapsedRatio, INNER_RING_C);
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
        className="relative mt-3 w-[320px] h-[320px] sm:w-[404px] sm:h-[404px] flex items-center justify-center select-none"
      >
        {/* Lightweight grounded depth shadow (zero CSS drop-shadow rasterizer overhead) */}
        <div
          aria-hidden="true"
          className="absolute inset-4 rounded-full pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 54%, rgba(0,0,0,0.68) 58%, rgba(0,0,0,0.22) 74%, rgba(0,0,0,0) 86%)',
            transform: 'translateY(10px) scale(1.04)',
          }}
        />

        <svg
          viewBox="-14 -14 428 428"
          className="relative z-10 w-full h-full"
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
              <circle cx={CX} cy={CY} r="172" />
            </clipPath>
          </defs>

          {/* Chronograph Lugs, Knurled Crown & Mechanical Pushers */}
          {watchStyle === 'mechanical' && (
            <g aria-hidden="true">
              {/* Top & Bottom Chamfered Armor Lugs */}
              <path
                d="M150,24 L162,0 L238,0 L250,24 Z"
                fill={`url(#im-case-crimson-${suitVariant})`}
                stroke={palette.armorGoldMuted}
                strokeWidth="1"
              />
              <path d="M162,0 L166,18 L234,18 L238,0" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
              <path
                d="M150,376 L162,400 L238,400 L250,376 Z"
                fill={`url(#im-case-crimson-${suitVariant})`}
                stroke={palette.armorGoldMuted}
                strokeWidth="1"
              />
              <path d="M162,400 L166,382 L234,382 L238,400" fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth="1" />

              {/* 2 o'clock pusher (Start / Pause) */}
              <g
                style={{
                  transform: `translate(${-topPusherTravel * 0.85}px, ${topPusherTravel * 0.52}px)`,
                  transition: 'transform 130ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <rect
                  x="358"
                  y="99"
                  width="20"
                  height="16"
                  rx="3"
                  transform="rotate(30 358 107)"
                  fill={`url(#im-bezel-gold-${suitVariant})`}
                  stroke="#1C1408"
                  strokeWidth="1"
                />
                <rect
                  x="375"
                  y="95"
                  width="7"
                  height="24"
                  rx="2.5"
                  transform="rotate(30 358 107)"
                  fill={`url(#im-bezel-steel-${suitVariant})`}
                  stroke="#1C1408"
                  strokeWidth="1"
                />
              </g>

              {/* 3 o'clock knurled crown */}
              <g>
                <rect
                  x="384"
                  y="186"
                  width="13"
                  height="28"
                  rx="3"
                  fill={`url(#im-bezel-gold-${suitVariant})`}
                  stroke="#1C1408"
                  strokeWidth="1"
                />
                {[191, 196, 201, 206, 211].map((y) => (
                  <line key={y} x1="386" y1={y} x2="395" y2={y} stroke="#2E2208" strokeWidth="1" />
                ))}
              </g>

              {/* 4 o'clock pusher (Split / Finish) */}
              <g
                style={{
                  transform: `translate(${-bottomPusherTravel * 0.85}px, ${-bottomPusherTravel * 0.52}px)`,
                  transition: 'transform 130ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <rect
                  x="358"
                  y="285"
                  width="20"
                  height="16"
                  rx="3"
                  transform="rotate(-30 358 293)"
                  fill={`url(#im-bezel-gold-${suitVariant})`}
                  stroke="#1C1408"
                  strokeWidth="1"
                />
                <rect
                  x="375"
                  y="281"
                  width="7"
                  height="24"
                  rx="2.5"
                  transform="rotate(-30 358 293)"
                  fill={`url(#im-bezel-steel-${suitVariant})`}
                  stroke="#1C1408"
                  strokeWidth="1"
                />
              </g>
            </g>
          )}

          {/* Outer Armor Case Shell */}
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

          {/* Subtle Cardinal Minute Numerals in clean apertures on Arc Reactor & Glass HUD */}
          {watchStyle !== 'mechanical' && (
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
                  fillOpacity={watchStyle === 'glass-hud' ? '0.78' : '0.88'}
                >
                  {item.label}
                </text>
              ))}
            </g>
          )}

          {/* ==================== STYLE 1: ARC-REACTOR CHRONOGRAPH ==================== */}
          {watchStyle === 'arc-reactor' && (
            <g>
              {/* Outer 300-tick precision tachymeter graduations (clean apertures at 60/15/30/45) */}
              <g aria-hidden="true">
                {WATCH_TICKS.filter((tick) => !isNearCardinalAngle(tick.angleDeg, 4.2)).map((tick) => (
                  <line
                    key={tick.index}
                    x1={tick.x1}
                    y1={tick.y1}
                    x2={tick.x2}
                    y2={tick.y2}
                    strokeWidth={tick.strokeWidth}
                    strokeLinecap="round"
                    stroke={
                      tick.isFiveSecond
                        ? palette.armorGold
                        : tick.isSecond
                        ? 'rgba(212, 217, 224, 0.44)'
                        : 'rgba(183, 167, 155, 0.16)'
                    }
                  />
                ))}
              </g>

              {/* Outer Focused Progress Track + Soft Optical Bloom Layer + Crisp Core Arc */}
              <circle cx={CX} cy={CY} r={OUTER_RING_R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="9" />
              {(isRunning || isFinished) && focusedRatio > 0 && (
                <circle
                  cx={CX}
                  cy={CY}
                  r={OUTER_RING_R}
                  fill="none"
                  stroke={primaryAccentHex}
                  strokeOpacity="0.28"
                  strokeWidth="15"
                  strokeLinecap="round"
                  strokeDasharray={OUTER_RING_C}
                  strokeDashoffset={outerOffset}
                  transform={`rotate(-90 ${CX} ${CY})`}
                  className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
                />
              )}
              <circle
                cx={CX}
                cy={CY}
                r={OUTER_RING_R}
                fill="none"
                stroke={primaryAccentHex}
                strokeWidth="8.5"
                strokeLinecap="round"
                strokeDasharray={OUTER_RING_C}
                strokeDashoffset={outerOffset}
                transform={`rotate(-90 ${CX} ${CY})`}
                className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
              />

              {/* Inner Elapsed Progress Track & Arc */}
              <circle cx={CX} cy={CY} r={INNER_RING_R} fill="none" stroke="rgba(255,255,255,0.055)" strokeWidth="3.5" />
              <circle
                cx={CX}
                cy={CY}
                r={INNER_RING_R}
                fill="none"
                stroke={palette.armorGold}
                strokeOpacity="0.74"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={INNER_RING_C}
                strokeDashoffset={innerOffset}
                transform={`rotate(-90 ${CX} ${CY})`}
                className="transition-[stroke-dashoffset] duration-300 ease-out"
              />

              {/* Mark LXXXV faceted nanotech housing vs Mark VII circular turbine housing */}
              {suitVariant === 'mark-85' ? (
                <g aria-hidden="true">
                  <polygon
                    points={MARK_85_OUTER_HEX}
                    fill="#0D080A"
                    stroke={palette.armorGoldMuted}
                    strokeWidth="1.5"
                  />
                  <polygon
                    points={MARK_85_INNER_HEX}
                    fill="#080507"
                    stroke={primaryAccentHex}
                    strokeOpacity={0.3 + 0.35 * baseGlow}
                    strokeWidth="1.2"
                  />
                </g>
              ) : (
                <circle
                  cx={CX}
                  cy={CY}
                  r="120"
                  fill="#0B0708"
                  stroke={palette.armorGoldMuted}
                  strokeWidth="1.2"
                  strokeOpacity="0.72"
                />
              )}

              {/* Radial palladium / brass stator coil segments with subtle inner illumination */}
              <g aria-hidden="true">
                {reactorSegments.map((seg) => (
                  <path
                    key={seg.index}
                    d={seg.path}
                    fill={isRunning ? '#10181F' : '#160E10'}
                    stroke={isRunning ? primaryAccentHex : palette.armorGoldMuted}
                    strokeOpacity={isRunning ? 0.56 : 0.36}
                    strokeWidth="1.1"
                  />
                ))}
              </g>

              {/* Micro brass mounting rivets around turbine housing */}
              <g aria-hidden="true">
                {rivetPositions.map((pt, i) => (
                  <circle
                    key={i}
                    cx={pt.x}
                    cy={pt.y}
                    r="1.9"
                    fill={palette.armorGoldBright}
                    fillOpacity="0.65"
                    stroke="#1D1206"
                    strokeWidth="0.6"
                  />
                ))}
              </g>

              {/* Recessed matte dark center aperture for razor-sharp numeric legibility */}
              <circle
                cx={CX}
                cy={CY}
                r="82"
                fill="#090507"
                fillOpacity="0.92"
                stroke={primaryAccentHex}
                strokeOpacity={0.34 + 0.34 * baseGlow}
                strokeWidth="1.6"
              />
              <circle cx={CX} cy={CY} r="76" fill="none" stroke="rgba(255,255,255,0.065)" strokeWidth="1" />

              {/* Sweeping brushed-metal chronograph seconds hand (zero-re-render ref) */}
              <g
                ref={secondHandRef}
                aria-hidden="true"
                style={{
                  transform: `rotate(${initialSecondAngle}deg)`,
                  transformOrigin: `${CX}px ${CY}px`,
                }}
              >
                <line
                  x1={CX}
                  y1={CY - 122}
                  x2={CX}
                  y2={CY - 168}
                  stroke={palette.steelLight}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <circle
                  cx={CX}
                  cy={CY - OUTER_RING_R}
                  r="4.2"
                  fill={primaryCoreHex}
                  stroke={primaryAccentHex}
                  strokeWidth="1.6"
                />
              </g>
            </g>
          )}

          {/* ==================== STYLE 2: MECHANICAL LUXURY WATCH ==================== */}
          {watchStyle === 'mechanical' && (
            <g>
              {/* Subtle guilloché concentric sunray grooves + quiet matte center halo */}
              <g aria-hidden="true" stroke="rgba(234, 185, 73, 0.032)" strokeWidth="0.7" fill="none">
                {[160, 146, 132, 118, 104].map((r) => (
                  <circle key={r} cx={CX} cy={CY} r={r} />
                ))}
              </g>
              <circle aria-hidden="true" cx={CX} cy={CY - 12} r="76" fill="#090507" fillOpacity="0.6" />

              {/* Inner railroad minute track */}
              <circle cx={CX} cy={CY} r="158" fill="none" stroke="rgba(247, 239, 231, 0.14)" strokeWidth="0.8" />
              <circle cx={CX} cy={CY} r="150" fill="none" stroke="rgba(247, 239, 231, 0.14)" strokeWidth="0.8" />

              {/* Applied metallic gold baton hour/second indices */}
              <g aria-hidden="true">
                {MECHANICAL_TICKS.map((tick) =>
                  tick.isFiveSecond ? (
                    <rect
                      key={tick.index}
                      x={CX - (tick.isCardinal ? 2.6 : 1.7)}
                      y={CY - 166}
                      width={tick.isCardinal ? 5.2 : 3.4}
                      height={tick.isCardinal ? 16 : 12}
                      rx="1"
                      fill={`url(#im-bezel-gold-${suitVariant})`}
                      stroke="#1D1206"
                      strokeWidth="0.5"
                      transform={`rotate(${tick.angleDeg} ${CX} ${CY})`}
                    />
                  ) : (
                    <line
                      key={tick.index}
                      x1={tick.x1}
                      y1={tick.y1}
                      x2={tick.x2}
                      y2={tick.y2}
                      stroke="rgba(247, 239, 231, 0.34)"
                      strokeWidth="1"
                    />
                  )
                )}
              </g>

              {/* Subtle recessed bezel-edge goal arc */}
              <circle
                cx={CX}
                cy={CY}
                r={INNER_RING_R}
                fill="none"
                stroke={primaryAccentHex}
                strokeOpacity="0.22"
                strokeWidth="2.5"
              />
              <circle
                cx={CX}
                cy={CY}
                r={INNER_RING_R}
                fill="none"
                stroke={primaryAccentHex}
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeDasharray={INNER_RING_C}
                strokeDashoffset={computeArcDashOffset(focusedRatio, INNER_RING_C)}
                transform={`rotate(-90 ${CX} ${CY})`}
                className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
              />

              {/* Elapsed accent micro-arc */}
              <circle
                cx={CX}
                cy={CY}
                r="142"
                fill="none"
                stroke={palette.armorGold}
                strokeOpacity="0.58"
                strokeWidth="1.6"
                strokeDasharray={2 * Math.PI * 142}
                strokeDashoffset={computeArcDashOffset(elapsedRatio, 2 * Math.PI * 142)}
                transform={`rotate(-90 ${CX} ${CY})`}
                className="transition-[stroke-dashoffset] duration-300 ease-out"
              />

              {/* Recessed 6 o'clock Chronograph Sub-Dial (tracks Task Goal or 60m register) */}
              <g aria-hidden="true">
                <circle
                  cx={SUBDIAL_CX}
                  cy={SUBDIAL_CY}
                  r={SUBDIAL_R}
                  fill="#0A0607"
                  stroke={palette.armorGoldMuted}
                  strokeWidth="1.3"
                />
                <circle
                  cx={SUBDIAL_CX}
                  cy={SUBDIAL_CY}
                  r={SUBDIAL_R - 2}
                  fill="none"
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth="0.6"
                />
                {SUBDIAL_TICKS.map((t) => (
                  <line
                    key={t.index}
                    x1={t.x1}
                    y1={t.y1}
                    x2={t.x2}
                    y2={t.y2}
                    stroke={t.isCardinal ? palette.armorGoldBright : 'rgba(247,239,231,0.42)'}
                    strokeWidth={t.isCardinal ? 1.4 : 0.7}
                  />
                ))}
                <text
                  x={SUBDIAL_CX}
                  y={SUBDIAL_CY + 14}
                  fontSize="5.2"
                  fontFamily="ui-sans-serif, system-ui, sans-serif"
                  letterSpacing="0.08em"
                  textAnchor="middle"
                  fill="#B7A79B"
                >
                  {plannedSec ? 'GOAL' : 'MIN'}
                </text>
                <g
                  ref={subdialHandRef}
                  style={{
                    transform: `rotate(${initialSubdialAngle}deg)`,
                    transformOrigin: `${SUBDIAL_CX}px ${SUBDIAL_CY}px`,
                  }}
                >
                  <line
                    x1={SUBDIAL_CX}
                    y1={SUBDIAL_CY + 5}
                    x2={SUBDIAL_CX}
                    y2={SUBDIAL_CY - SUBDIAL_R + 5}
                    stroke={palette.armorGoldBright}
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </g>
                <circle cx={SUBDIAL_CX} cy={SUBDIAL_CY} r="2.6" fill={palette.armorGold} />
              </g>

              {/* Razor-thin sweeping mechanical seconds hand (zero-re-render ref) */}
              <g
                ref={secondHandRef}
                aria-hidden="true"
                style={{
                  transform: `rotate(${initialSecondAngle}deg)`,
                  transformOrigin: `${CX}px ${CY}px`,
                }}
              >
                <line
                  x1={CX}
                  y1={CY - 102}
                  x2={CX}
                  y2={CY - 166}
                  stroke={palette.armorGoldBright}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx={CX} cy={CY - 152} r="3.4" fill={primaryCoreHex} stroke={primaryAccentHex} strokeWidth="1" />
                <polygon
                  points={`${CX - 2.6},${CY - 102} ${CX},${CY - 116} ${CX + 2.6},${CY - 102}`}
                  fill={palette.armorCrimson}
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

              {/* Outer Focused Telemetry Arc + Soft Layered Bloom */}
              <circle cx={CX} cy={CY} r={HUD_OUTER_R} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="4" />
              {(isRunning || isFinished) && focusedRatio > 0 && (
                <circle
                  cx={CX}
                  cy={CY}
                  r={HUD_OUTER_R}
                  fill="none"
                  stroke={primaryAccentHex}
                  strokeOpacity="0.28"
                  strokeWidth="10"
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
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={HUD_OUTER_C}
                strokeDashoffset={hudOuterOffset}
                transform={`rotate(-90 ${CX} ${CY})`}
                className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
              />

              {/* Inner Elapsed Telemetry Arc */}
              <circle cx={CX} cy={CY} r={HUD_INNER_R} fill="none" stroke="rgba(255,255,255,0.045)" strokeWidth="2" />
              <circle
                cx={CX}
                cy={CY}
                r={HUD_INNER_R}
                fill="none"
                stroke={palette.armorGold}
                strokeWidth="2"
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
                  transform: `rotate(${initialSecondAngle}deg)`,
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

          {/* Curved Domed Sapphire Crystal Glare (subtle top-left sheen over every style) */}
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
        </svg>

        {/* Crisp Tabular Center Readout (always readable, zero jitter) */}
        <div
          className={`absolute inset-0 z-20 flex flex-col items-center justify-center text-center px-12 pointer-events-none ${
            watchStyle === 'mechanical' ? '-translate-y-4 sm:-translate-y-5' : ''
          }`}
        >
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
      </div>
    </div>
  );
}
