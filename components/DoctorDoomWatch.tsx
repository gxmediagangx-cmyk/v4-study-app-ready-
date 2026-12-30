'use client';

import React, { useEffect, useRef } from 'react';
import Image from 'next/image';
import {
  computeDoomArcDashOffset,
  computeDoomContinuousSweepAngle,
  computeDoomDisplayBreath,
  computeDoomElapsedRingRatio,
  computeDoomGlassGlintAngle,
  DOCTOR_DOOM_WATCH_STYLES,
  DOOM_COLORS,
  DOOM_SOVEREIGN_COLORS,
  DOOM_SOVEREIGN_VIEWPORTS,
  DOOM_SOVEREIGN_WATCH_ASSET,
  getDoomSovereignPalette,
  type DoctorDoomWatchStyle,
  type DoomArmorDisplayState,
} from '@/lib/doctor-doom-fx';

/** Coordinate system matching /public/assets/doctor-doom-armor-bezel.png (1080x1080 -> 540x540 centered at 270,270). */
const DOOM_CX = 270;
const DOOM_CY = 270;
const DOOM_LOOP_R = 139.5;
const DOOM_LOOP_C = 2 * Math.PI * DOOM_LOOP_R;

/** Dual concentric ring circumferences for Doom Sovereign (1096x1436 native space). */
const SOV_CX = DOOM_SOVEREIGN_VIEWPORTS.dialCenterX;
const SOV_CY = DOOM_SOVEREIGN_VIEWPORTS.dialCenterY;
const SOV_OUTER_R = DOOM_SOVEREIGN_VIEWPORTS.outerFocusRadius;
const SOV_INNER_R = DOOM_SOVEREIGN_VIEWPORTS.innerElapsedRadius;
const SOV_OUTER_C = 2 * Math.PI * SOV_OUTER_R;
const SOV_INNER_C = 2 * Math.PI * SOV_INNER_R;

export interface DoctorDoomWatchSwitcherProps {
  watchStyle: DoctorDoomWatchStyle;
  onSelectStyle: (style: DoctorDoomWatchStyle) => void;
}

export function DoctorDoomWatchSwitcher({
  watchStyle,
  onSelectStyle,
}: DoctorDoomWatchSwitcherProps) {
  return (
    <div className="mt-4 flex flex-col items-center">
      <div
        role="radiogroup"
        aria-label="Doctor Doom watch style"
        className="inline-flex flex-wrap items-center justify-center gap-0.5 p-1 rounded-xl border border-[#2D3A34] bg-[#0B100E]"
      >
        {DOCTOR_DOOM_WATCH_STYLES.map((opt) => {
          const active = watchStyle === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`doom-watch-style-${opt.id}`}
              title={opt.hint}
              onClick={() => onSelectStyle(opt.id)}
              style={
                active
                  ? {
                      backgroundColor: '#193527',
                      color: '#E7F5EC',
                      boxShadow: 'inset 0 0 0 1px rgba(40, 199, 111, 0.48)',
                    }
                  : undefined
              }
              className={`px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'font-semibold'
                  : 'font-medium text-[#9EB0A6] hover:text-[#EAF3ED] hover:bg-white/5'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface DoctorDoomArmorWatchProps {
  watchFocusLabel: string;
  watchFocusSec: number;
  watchFocusClockText: string;
  sharedElapsedClockText: string;
  focusedRatio: number;
  focusedHoursCompleted: number;
  isRunning: boolean;
  isPaused: boolean;
  isFinished: boolean;
  isOverTarget: boolean;
}

export interface DoctorDoomSovereignWatchProps extends DoctorDoomArmorWatchProps {
  sharedElapsedSec: number;
  plannedSec?: number | null;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(false);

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
 * Restored 2nd Doctor Doom watch: round sculpted steel hood & emerald sapphire
 * dial (`/assets/doctor-doom-armor-bezel.png`) with single luminous emerald loop.
 */
export function DoctorDoomArmorWatch({
  watchFocusLabel,
  watchFocusSec,
  watchFocusClockText,
  sharedElapsedClockText,
  focusedRatio,
  focusedHoursCompleted,
  isRunning,
  isPaused,
  isFinished,
  isOverTarget,
}: DoctorDoomArmorWatchProps) {
  const reducedMotion = usePrefersReducedMotion();
  const auraRef = useRef<SVGCircleElement | null>(null);
  const loopDashOffset = computeDoomArcDashOffset(focusedRatio, DOOM_LOOP_C);

  useEffect(() => {
    if (reducedMotion || !isRunning) return;
    let rafId = 0;
    const startWall = performance.now();

    const frame = (now: number) => {
      const t = (now - startWall) / 1000;
      if (auraRef.current) {
        auraRef.current.style.opacity = String(0.72 + 0.28 * Math.sin(t * 2.1));
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning, reducedMotion]);

  const loopOuterColor = isPaused || isOverTarget ? '#D49A2A' : '#1EE868';
  const loopCoreColor = isPaused || isOverTarget ? '#FFE9B8' : '#C8FFDC';
  const labelColor = isPaused || isOverTarget ? '#E7B64C' : '#35EE78';
  const hasVisibleLoop = isRunning || isPaused || isFinished || focusedRatio > 0;

  const digitSizeClass =
    watchFocusSec >= 36000
      ? 'text-[26px] sm:text-[36px]'
      : watchFocusSec >= 3600
      ? 'text-[34px] sm:text-[46px]'
      : 'text-[44px] sm:text-[62px]';

  return (
    <div className="mt-4 w-full flex flex-col items-center">
      <div
        data-testid="doctor-doom-armor-watch"
        className="relative w-[min(340px,100%)] aspect-square sm:w-[464px] sm:h-[464px] flex items-center justify-center select-none"
      >
        <div
          aria-hidden="true"
          className="absolute -inset-14 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(28, 198, 96, 0.22) 38%, rgba(16, 118, 58, 0.08) 54%, rgba(0, 0, 0, 0) 70%)',
          }}
        />
        <div
          aria-hidden="true"
          className="absolute -inset-6 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 53%, rgba(0, 0, 0, 0.78) 46%, rgba(0, 0, 0, 0.25) 62%, rgba(0, 0, 0, 0) 75%)',
            transform: 'translateY(8px)',
          }}
        />

        <Image
          src="/assets/doctor-doom-armor-bezel.png"
          alt=""
          fill
          priority
          quality={100}
          sizes="(max-width: 640px) 700px, 1080px"
          referrerPolicy="no-referrer"
          className="z-10 object-contain pointer-events-none select-none"
        />

        <svg
          viewBox="0 0 540 540"
          shapeRendering="geometricPrecision"
          className="relative z-20 w-full h-full overflow-visible"
          role="img"
          aria-label={`Doctor Doom Armor watch showing ${watchFocusClockText} ${watchFocusLabel.toLowerCase()} and ${sharedElapsedClockText} elapsed`}
        >
          <defs>
            <radialGradient id="doom-armor-chamber-aura" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={loopOuterColor} stopOpacity="0.14" />
              <stop offset="56%" stopColor={DOOM_COLORS.emerald} stopOpacity="0.09" />
              <stop offset="88%" stopColor={DOOM_COLORS.emerald} stopOpacity="0.02" />
              <stop offset="100%" stopColor={DOOM_COLORS.emerald} stopOpacity="0" />
            </radialGradient>
          </defs>

          <circle
            ref={auraRef}
            cx={DOOM_CX}
            cy={DOOM_CY}
            r="146"
            fill="url(#doom-armor-chamber-aura)"
            style={{ opacity: isRunning ? 0.92 : isPaused ? 0.52 : 0.34, transition: 'opacity 300ms ease-out' }}
          />

          <circle
            cx={DOOM_CX}
            cy={DOOM_CY}
            r={DOOM_LOOP_R}
            fill="none"
            stroke={isPaused || isOverTarget ? 'rgba(212, 154, 42, 0.14)' : 'rgba(34, 240, 110, 0.12)'}
            strokeWidth="5.5"
          />

          {focusedHoursCompleted > 0 && (
            <circle
              cx={DOOM_CX}
              cy={DOOM_CY}
              r={DOOM_LOOP_R}
              fill="none"
              stroke={loopOuterColor}
              strokeOpacity="0.28"
              strokeWidth="5.5"
            />
          )}

          {hasVisibleLoop && (
            <circle
              cx={DOOM_CX}
              cy={DOOM_CY}
              r={DOOM_LOOP_R}
              fill="none"
              stroke={loopOuterColor}
              strokeOpacity="0.38"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={DOOM_LOOP_C}
              strokeDashoffset={loopDashOffset}
              transform={`rotate(-90 ${DOOM_CX} ${DOOM_CY})`}
              className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
            />
          )}

          <circle
            cx={DOOM_CX}
            cy={DOOM_CY}
            r={DOOM_LOOP_R}
            fill="none"
            stroke={loopOuterColor}
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeDasharray={DOOM_LOOP_C}
            strokeDashoffset={loopDashOffset}
            transform={`rotate(-90 ${DOOM_CX} ${DOOM_CY})`}
            className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
          />

          {hasVisibleLoop && (
            <circle
              cx={DOOM_CX}
              cy={DOOM_CY}
              r={DOOM_LOOP_R}
              fill="none"
              stroke={loopCoreColor}
              strokeOpacity="0.86"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeDasharray={DOOM_LOOP_C}
              strokeDashoffset={loopDashOffset}
              transform={`rotate(-90 ${DOOM_CX} ${DOOM_CY})`}
              className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
            />
          )}
        </svg>

        <div className="absolute inset-0 z-30 pointer-events-none">
          <div className="absolute left-1/2 top-[35.5%] -translate-x-1/2 -translate-y-1/2 flex items-center gap-2.5 sm:gap-3">
            <span
              aria-hidden="true"
              className="w-7 sm:w-10 h-[1px]"
              style={{
                background: 'linear-gradient(90deg, rgba(186,204,194,0) 0%, rgba(186,204,194,0.62) 100%)',
              }}
            />
            <span
              data-testid="stopwatch-focused-label"
              style={{
                color: labelColor,
                textShadow: `0 0 12px ${loopOuterColor}55, 0 1px 4px rgba(0, 0, 0, 0.9)`,
              }}
              className="text-[12px] sm:text-[15.5px] font-medium tracking-wide whitespace-nowrap"
            >
              {watchFocusLabel}
            </span>
            <span
              aria-hidden="true"
              className="w-7 sm:w-10 h-[1px]"
              style={{
                background: 'linear-gradient(270deg, rgba(186,204,194,0) 0%, rgba(186,204,194,0.62) 100%)',
              }}
            />
          </div>

          <span
            data-testid="stopwatch-focused-clock"
            style={{
              backgroundImage:
                'linear-gradient(180deg, #FFFFFF 0%, #E7EEEA 44%, #95A39B 86%, #BAC6BF 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              filter: 'drop-shadow(0 3px 10px rgba(0, 0, 0, 0.92))',
            }}
            className={`absolute left-1/2 top-[48.2%] -translate-x-1/2 -translate-y-1/2 font-mono ${digitSizeClass} font-bold tracking-[0.04em] tabular-nums leading-none whitespace-nowrap`}
          >
            {watchFocusClockText}
          </span>

          <div
            aria-hidden="true"
            className="absolute left-1/2 top-[58.4%] -translate-x-1/2 -translate-y-1/2 flex items-center gap-2.5 sm:gap-3"
          >
            <span
              className="w-10 sm:w-14 h-[1px]"
              style={{
                background: 'linear-gradient(90deg, rgba(186,204,194,0) 0%, rgba(186,204,194,0.48) 100%)',
              }}
            />
            <span
              className="w-2 h-2 sm:w-2.5 sm:h-2.5 rotate-45 block"
              style={{
                background:
                  'linear-gradient(135deg, #FFFFFF 0%, #C2CEC7 48%, #5F6D66 100%)',
                boxShadow: '0 1px 4px rgba(0, 0, 0, 0.9)',
              }}
            />
            <span
              className="w-10 sm:w-14 h-[1px]"
              style={{
                background: 'linear-gradient(270deg, rgba(186,204,194,0) 0%, rgba(186,204,194,0.48) 100%)',
              }}
            />
          </div>

          <div
            style={{
              color: '#D9E2DC',
              textShadow: '0 2px 6px rgba(0, 0, 0, 0.92)',
            }}
            className="absolute left-1/2 top-[65.4%] -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 text-[12px] sm:text-[15.5px] font-medium tracking-wide tabular-nums whitespace-nowrap"
          >
            <span>Elapsed</span>
            <span data-testid="stopwatch-elapsed-clock" className="font-semibold text-[#EDF3EF]">
              {sharedElapsedClockText}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * 3rd Doctor Doom watch: lossless transparent 1096×1436 RGBA silhouette cutout
 * (`/assets/doom-sovereign-bezel.png` — zero smoke rectangle, zero downsampling,
 * Doom's eyes, hood, crowns & metalwork completely untouched) enhanced with live
 * concentric Focus Time (Emerald/Gold) & Elapsed Time (Amber-Copper) progress
 * rings tucked cleanly behind the 12 o'clock hood and 6 o'clock medallion.
 */
export function DoctorDoomSovereignWatch({
  watchFocusLabel,
  watchFocusSec,
  watchFocusClockText,
  sharedElapsedClockText,
  sharedElapsedSec,
  plannedSec,
  focusedRatio,
  focusedHoursCompleted,
  isRunning,
  isPaused,
  isFinished,
  isOverTarget,
}: DoctorDoomSovereignWatchProps) {
  const reducedMotion = usePrefersReducedMotion();
  const watchFrameRef = useRef<HTMLDivElement | null>(null);
  const glareGradRef = useRef<SVGLinearGradientElement | null>(null);
  const sweepReticleRef = useRef<SVGGElement | null>(null);
  const mainClockRef = useRef<HTMLSpanElement | null>(null);
  const anchorSecRef = useRef(watchFocusSec);
  const anchorWallMsRef = useRef(0);
  const targetGlintDegRef = useRef(-24);
  const currentGlintDegRef = useRef(-24);
  const glintRafRef = useRef<number | null>(null);

  const watchState: DoomArmorDisplayState = isFinished
    ? 'finished'
    : isOverTarget
    ? 'overtime'
    : isPaused
    ? 'paused'
    : isRunning
    ? 'running'
    : 'idle';

  const palette = getDoomSovereignPalette(watchState);
  const elapsedRatio = computeDoomElapsedRingRatio(sharedElapsedSec, plannedSec);
  const outerOffset = computeDoomArcDashOffset(focusedRatio, SOV_OUTER_C);
  const innerOffset = computeDoomArcDashOffset(elapsedRatio, SOV_INNER_C);
  const hasVisibleFocusArc = isRunning || isPaused || isFinished || focusedRatio > 0;
  const hasVisibleElapsedArc = elapsedRatio > 0;

  useEffect(() => {
    anchorSecRef.current = watchFocusSec;
    anchorWallMsRef.current = performance.now();
  }, [watchFocusSec, isRunning]);

  // Smooth 60fps sweeping reticle + subtle optical LED breath (zero React re-renders)
  useEffect(() => {
    const restOpacity = computeDoomDisplayBreath(watchState, 0);
    if (reducedMotion || !isRunning) {
      if (sweepReticleRef.current) {
        sweepReticleRef.current.style.transform = `rotate(${computeDoomContinuousSweepAngle(watchFocusSec)}deg)`;
      }
      if (mainClockRef.current) {
        mainClockRef.current.style.opacity = String(restOpacity);
      }
      return;
    }

    let rafId = 0;
    const startWall = performance.now();
    anchorWallMsRef.current = startWall;

    const frame = (now: number) => {
      const t = (now - startWall) / 1000;
      const deltaSec = Math.min(1.08, Math.max(0, (now - anchorWallMsRef.current) / 1000));
      const smoothAngle = computeDoomContinuousSweepAngle(anchorSecRef.current + deltaSec);
      if (sweepReticleRef.current) {
        sweepReticleRef.current.style.transform = `rotate(${smoothAngle}deg)`;
      }
      if (mainClockRef.current) {
        mainClockRef.current.style.opacity = String(computeDoomDisplayBreath(watchState, t));
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [watchState, isRunning, reducedMotion, watchFocusSec]);

  // Critically damped pointer-reactive glass reflection across the wide center viewport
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
    targetGlintDegRef.current = computeDoomGlassGlintAngle(
      e.clientX,
      e.clientY,
      rect.left + rect.width * (DOOM_SOVEREIGN_VIEWPORTS.axisXPct / 100),
      rect.top + rect.height * (DOOM_SOVEREIGN_VIEWPORTS.mainClockCenterYPct / 100),
      -24
    );
    scheduleGlintStep();
  };

  const handlePointerLeave = () => {
    targetGlintDegRef.current = -24;
    if (!reducedMotion) scheduleGlintStep();
  };

  // Proportional sizing inside wide center viewport across MM:SS, H:MM:SS, HH:MM:SS
  const digitSizeClass =
    watchFocusSec >= 36000
      ? 'text-[23px] sm:text-[29px]'
      : watchFocusSec >= 3600
      ? 'text-[28px] sm:text-[36px]'
      : 'text-[38px] sm:text-[49px]';

  // Responsive step-down so even 3-digit-hour Elapsed sessions (e.g. 115:04:46) sit cleanly padded
  const elapsedTextClass =
    sharedElapsedSec >= 360000
      ? 'text-[7.5px] sm:text-[9.5px] tracking-[0.04em]'
      : sharedElapsedSec >= 36000
      ? 'text-[8.5px] sm:text-[10.5px] tracking-[0.06em]'
      : 'text-[9.5px] sm:text-[11.5px] tracking-[0.09em]';

  const initialSweepAngle = computeDoomContinuousSweepAngle(watchFocusSec);

  return (
    <div className="mt-4 w-full flex flex-col items-center">
      <div
        ref={watchFrameRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        data-testid="doctor-doom-sovereign-watch"
        data-watch-state={watchState}
        role="img"
        aria-label={`Doctor Doom Sovereign watch showing ${watchFocusClockText} ${watchFocusLabel.toLowerCase()} (${palette.statusText}) and ${sharedElapsedClockText} elapsed`}
        className="relative w-[332px] h-[435px] sm:w-[412px] sm:h-[540px] flex items-center justify-center select-none"
      >
        {/* Subtle dual-tone ambient glow floating behind transparent cutout silhouette */}
        <div
          aria-hidden="true"
          className="absolute -inset-14 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 58% 66% at 44% 46%, rgba(40, 232, 120, 0.16) 0%, rgba(12, 74, 38, 0.06) 48%, rgba(0, 0, 0, 0) 74%), radial-gradient(ellipse 52% 58% at 62% 50%, rgba(242, 127, 46, 0.10) 0%, rgba(0, 0, 0, 0) 68%)',
          }}
        />

        {/* Soft elliptical grounded shadow directly beneath transparent sculpted armor */}
        <div
          aria-hidden="true"
          className="absolute inset-8 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 70% 66% at 50% 48%, rgba(0, 0, 0, 0.72) 44%, rgba(0, 0, 0, 0.24) 68%, rgba(0, 0, 0, 0) 84%)',
            transform: 'translateY(10px)',
          }}
        />

        {/* Lossless native 1096×1436 transparent RGBA cutout — ZERO smoke rectangle, ZERO downsampling blur */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={DOOM_SOVEREIGN_WATCH_ASSET}
          width={DOOM_SOVEREIGN_VIEWPORTS.imageWidth}
          height={DOOM_SOVEREIGN_VIEWPORTS.imageHeight}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          className="relative z-10 w-full h-full object-contain pointer-events-none select-none"
        />

        {/* Dual concentric Focus & Elapsed progress rings (masked behind hood & medallion) + 3 matte bay plates */}
        <svg
          viewBox={`0 0 ${DOOM_SOVEREIGN_VIEWPORTS.imageWidth} ${DOOM_SOVEREIGN_VIEWPORTS.imageHeight}`}
          shapeRendering="geometricPrecision"
          aria-hidden="true"
          className="absolute inset-0 z-20 w-full h-full pointer-events-none"
        >
          <defs>
            {/* Conceals both progress arcs seamlessly behind Doom's sculpted hood/eyes & bottom medallion */}
            <mask id="doom-sovereign-occlusion-mask">
              <rect
                x="0"
                y="0"
                width={DOOM_SOVEREIGN_VIEWPORTS.imageWidth}
                height={DOOM_SOVEREIGN_VIEWPORTS.imageHeight}
                fill="white"
              />
              <polygon points={DOOM_SOVEREIGN_VIEWPORTS.hoodMaskPoints} fill="black" />
              <circle
                cx={DOOM_SOVEREIGN_VIEWPORTS.bottomMedallionMask.cx}
                cy={DOOM_SOVEREIGN_VIEWPORTS.bottomMedallionMask.cy}
                r={DOOM_SOVEREIGN_VIEWPORTS.bottomMedallionMask.r}
                fill="black"
              />
            </mask>

            <linearGradient id="doom-sov-bay-matte" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#121614" />
              <stop offset="50%" stopColor="#0D110F" />
              <stop offset="100%" stopColor="#0A0D0C" />
            </linearGradient>

            <linearGradient id="doom-sov-bay-glass" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#0C120F" />
              <stop offset="34%" stopColor="#050807" />
              <stop offset="100%" stopColor="#030504" />
            </linearGradient>

            <clipPath id="doom-sov-mid-clip">
              <polygon points={DOOM_SOVEREIGN_VIEWPORTS.midBayPoints} />
            </clipPath>

            <linearGradient
              ref={glareGradRef}
              id="doom-sov-mid-glare"
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
              gradientTransform="rotate(-24 0.5 0.5)"
            >
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
              <stop offset="32%" stopColor="#E6FFF0" stopOpacity="0.06" />
              <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* ==================== DUAL PROGRESS RINGS (Tucked Behind Hood & Medallion) ==================== */}
          <g mask="url(#doom-sovereign-occlusion-mask)">
            {/* Outer Focus Time Groove & Faint Track */}
            <circle
              cx={SOV_CX}
              cy={SOV_CY}
              r={SOV_OUTER_R}
              fill="none"
              stroke="rgba(8, 12, 10, 0.78)"
              strokeWidth="16"
            />
            <circle
              cx={SOV_CX}
              cy={SOV_CY}
              r={SOV_OUTER_R}
              fill="none"
              stroke={palette.stroke}
              strokeOpacity="0.16"
              strokeWidth="12"
            />

            {/* Completed full-hour underlay for open-ended Hour 79+ sessions */}
            {focusedHoursCompleted > 0 && (
              <circle
                cx={SOV_CX}
                cy={SOV_CY}
                r={SOV_OUTER_R}
                fill="none"
                stroke={palette.stroke}
                strokeOpacity="0.28"
                strokeWidth="12"
              />
            )}

            {/* Outer Focus Time soft bloom */}
            {hasVisibleFocusArc && (
              <circle
                cx={SOV_CX}
                cy={SOV_CY}
                r={SOV_OUTER_R}
                fill="none"
                stroke={palette.stroke}
                strokeOpacity="0.34"
                strokeWidth="22"
                strokeLinecap="round"
                strokeDasharray={SOV_OUTER_C}
                strokeDashoffset={outerOffset}
                transform={`rotate(-90 ${SOV_CX} ${SOV_CY})`}
                className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
              />
            )}

            {/* Outer Focus Time main arc */}
            <circle
              data-testid="doom-sovereign-focus-ring"
              cx={SOV_CX}
              cy={SOV_CY}
              r={SOV_OUTER_R}
              fill="none"
              stroke={palette.stroke}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={SOV_OUTER_C}
              strokeDashoffset={outerOffset}
              transform={`rotate(-90 ${SOV_CX} ${SOV_CY})`}
              className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
            />

            {/* Outer Focus Time bright plasma filament core */}
            {hasVisibleFocusArc && (
              <circle
                cx={SOV_CX}
                cy={SOV_CY}
                r={SOV_OUTER_R}
                fill="none"
                stroke={palette.core}
                strokeOpacity="0.90"
                strokeWidth="3.6"
                strokeLinecap="round"
                strokeDasharray={SOV_OUTER_C}
                strokeDashoffset={outerOffset}
                transform={`rotate(-90 ${SOV_CX} ${SOV_CY})`}
                className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
              />
            )}

            {/* Inner Elapsed Time Groove & Faint Track */}
            <circle
              cx={SOV_CX}
              cy={SOV_CY}
              r={SOV_INNER_R}
              fill="none"
              stroke="rgba(8, 12, 10, 0.78)"
              strokeWidth="12"
            />
            <circle
              cx={SOV_CX}
              cy={SOV_CY}
              r={SOV_INNER_R}
              fill="none"
              stroke="rgba(242, 127, 46, 0.16)"
              strokeWidth="8.5"
            />

            {/* Inner Elapsed Time soft Arcane Amber-Copper bloom */}
            {hasVisibleElapsedArc && (
              <circle
                cx={SOV_CX}
                cy={SOV_CY}
                r={SOV_INNER_R}
                fill="none"
                stroke={DOOM_SOVEREIGN_COLORS.elapsed}
                strokeOpacity="0.30"
                strokeWidth="16"
                strokeLinecap="round"
                strokeDasharray={SOV_INNER_C}
                strokeDashoffset={innerOffset}
                transform={`rotate(-90 ${SOV_CX} ${SOV_CY})`}
                className="transition-[stroke-dashoffset] duration-300 ease-out"
              />
            )}

            {/* Inner Elapsed Time crisp Arcane Amber-Copper main arc */}
            <circle
              data-testid="doom-sovereign-elapsed-ring"
              cx={SOV_CX}
              cy={SOV_CY}
              r={SOV_INNER_R}
              fill="none"
              stroke={DOOM_SOVEREIGN_COLORS.elapsed}
              strokeWidth="8.5"
              strokeLinecap="round"
              strokeDasharray={SOV_INNER_C}
              strokeDashoffset={innerOffset}
              transform={`rotate(-90 ${SOV_CX} ${SOV_CY})`}
              className="transition-[stroke-dashoffset] duration-300 ease-out"
            />

            {/* Inner Elapsed Time bright filament core */}
            {hasVisibleElapsedArc && (
              <circle
                cx={SOV_CX}
                cy={SOV_CY}
                r={SOV_INNER_R}
                fill="none"
                stroke={DOOM_SOVEREIGN_COLORS.elapsedCore}
                strokeOpacity="0.88"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeDasharray={SOV_INNER_C}
                strokeDashoffset={innerOffset}
                transform={`rotate(-90 ${SOV_CX} ${SOV_CY})`}
                className="transition-[stroke-dashoffset] duration-300 ease-out"
              />
            )}

            {/* 60fps sweeping reticle riding the outer Focus track (tucked cleanly behind hood & medallion) */}
            <g
              ref={sweepReticleRef}
              style={{
                transformOrigin: `${SOV_CX}px ${SOV_CY}px`,
                transform: `rotate(${initialSweepAngle}deg)`,
                opacity: hasVisibleFocusArc ? 1 : 0.56,
                transition: 'opacity 250ms ease-out',
              }}
            >
              <line
                x1={SOV_CX}
                y1={SOV_CY - SOV_OUTER_R - 12}
                x2={SOV_CX}
                y2={SOV_CY - SOV_OUTER_R + 12}
                stroke={palette.core}
                strokeOpacity="0.88"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <circle
                cx={SOV_CX}
                cy={SOV_CY - SOV_OUTER_R}
                r="7"
                fill={palette.core}
                stroke={palette.stroke}
                strokeWidth="3"
              />
            </g>
          </g>

          {/* ==================== 3 CALIBRATED MATTE CHAMFERED BAY PLATES ==================== */}
          <polygon
            points={DOOM_SOVEREIGN_VIEWPORTS.topBayPoints}
            fill="url(#doom-sov-bay-matte)"
            stroke="rgba(2, 4, 3, 0.9)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />

          <polygon
            points={DOOM_SOVEREIGN_VIEWPORTS.midBayPoints}
            fill="url(#doom-sov-bay-glass)"
            stroke="rgba(2, 4, 3, 0.92)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />

          <g clipPath="url(#doom-sov-mid-clip)">
            <rect x="275" y="540" width="564" height="68" fill="rgba(220, 240, 230, 0.045)" />
            <line
              x1="278"
              y1="608"
              x2="835"
              y2="608"
              stroke="rgba(200, 235, 215, 0.06)"
              strokeWidth="1.5"
            />
            <ellipse
              cx="500"
              cy="562"
              rx="310"
              ry="120"
              fill="url(#doom-sov-mid-glare)"
            />
          </g>

          <polygon
            points={DOOM_SOVEREIGN_VIEWPORTS.botBayPoints}
            fill="url(#doom-sov-bay-matte)"
            stroke="rgba(2, 4, 3, 0.9)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>

        {/* Live crisp tabular readouts seated dead-center inside the three chamfered metallic bays */}
        <div className="absolute inset-0 z-30 pointer-events-none">
          <span
            data-testid="stopwatch-focused-label"
            style={{
              left: `${DOOM_SOVEREIGN_VIEWPORTS.axisXPct}%`,
              top: `${DOOM_SOVEREIGN_VIEWPORTS.topLabelCenterYPct}%`,
              maxWidth: `${DOOM_SOVEREIGN_VIEWPORTS.topLabelMaxWidthPct}%`,
              color: isPaused || isOverTarget ? palette.label : '#D5DDD8',
              textShadow: '0 1px 4px rgba(0, 0, 0, 0.95)',
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 text-[9.5px] sm:text-[12px] font-medium uppercase tracking-[0.14em] whitespace-nowrap truncate transition-colors duration-300"
          >
            {watchFocusLabel}
          </span>

          <span
            ref={mainClockRef}
            data-testid="stopwatch-focused-clock"
            style={{
              left: `${DOOM_SOVEREIGN_VIEWPORTS.axisXPct}%`,
              top: `${DOOM_SOVEREIGN_VIEWPORTS.mainClockCenterYPct}%`,
              color: isPaused || isOverTarget ? palette.core : '#80FFB8',
              textShadow:
                isPaused || isOverTarget
                  ? '0 0 10px rgba(229, 178, 62, 0.68), 0 0 22px rgba(180, 128, 28, 0.36), 0 2px 6px rgba(0, 0, 0, 0.96)'
                  : '0 0 10px rgba(48, 240, 128, 0.72), 0 0 24px rgba(24, 196, 98, 0.42), 0 2px 6px rgba(0, 0, 0, 0.96)',
              opacity: computeDoomDisplayBreath(watchState, 0),
              transition: 'opacity 280ms ease-out, color 300ms ease-out',
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 font-mono ${digitSizeClass} font-bold tracking-[0.06em] tabular-nums antialiased leading-none whitespace-nowrap`}
          >
            {watchFocusClockText}
          </span>

          <div
            style={{
              left: `${DOOM_SOVEREIGN_VIEWPORTS.axisXPct}%`,
              top: `${DOOM_SOVEREIGN_VIEWPORTS.elapsedCenterYPct}%`,
              maxWidth: `${DOOM_SOVEREIGN_VIEWPORTS.elapsedMaxWidthPct}%`,
              textShadow: '0 1px 3px rgba(0, 0, 0, 0.96)',
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 sm:gap-1.5 font-medium tabular-nums whitespace-nowrap ${elapsedTextClass}`}
          >
            <span className="uppercase text-[#FFC89B]">Elapsed</span>
            <span
              data-testid="stopwatch-elapsed-clock"
              style={{
                color: DOOM_SOVEREIGN_COLORS.elapsedCore,
                textShadow: '0 0 8px rgba(242, 127, 46, 0.56)',
              }}
              className="font-mono font-semibold"
            >
              {sharedElapsedClockText}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
