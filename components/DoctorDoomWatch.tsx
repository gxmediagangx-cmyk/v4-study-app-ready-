'use client';

import React, { useEffect, useRef } from 'react';
import Image from 'next/image';
import {
  computeDoomArcDashOffset,
  DOCTOR_DOOM_WATCH_STYLES,
  DOOM_COLORS,
  type DoctorDoomWatchStyle,
} from '@/lib/doctor-doom-fx';

/** Coordinate system matching /public/assets/doctor-doom-armor-bezel.png (1080x1080 -> 540x540 centered at 270,270). */
const DOOM_CX = 270;
const DOOM_CY = 270;
const DOOM_LOOP_R = 139.5;
const DOOM_LOOP_C = 2 * Math.PI * DOOM_LOOP_R;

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
        className="inline-flex items-center gap-0.5 p-1 rounded-xl border border-[#2D3A34] bg-[#0B100E]"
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
              className={`px-3 py-1.5 rounded-lg text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
        className="relative w-[348px] h-[348px] sm:w-[464px] sm:h-[464px] flex items-center justify-center select-none"
      >
        {/* Subtle Latverian emerald aura & grounded shadow beneath the sculpted steel armor bezel */}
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

        {/* Ultra-sharp 2x 1080x1080 photorealistic Doctor Doom steel hood & emerald sapphire watch */}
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

        {/* Live Focused Time Emerald Loop */}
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

          {/* Subtle recessed chamber breathing luminance */}
          <circle
            ref={auraRef}
            cx={DOOM_CX}
            cy={DOOM_CY}
            r="146"
            fill="url(#doom-armor-chamber-aura)"
            style={{ opacity: isRunning ? 0.92 : isPaused ? 0.52 : 0.34, transition: 'opacity 300ms ease-out' }}
          />

          {/* Subtle recessed sapphire track for Focused Time loop */}
          <circle
            cx={DOOM_CX}
            cy={DOOM_CY}
            r={DOOM_LOOP_R}
            fill="none"
            stroke={isPaused || isOverTarget ? 'rgba(212, 154, 42, 0.14)' : 'rgba(34, 240, 110, 0.12)'}
            strokeWidth="5.5"
          />

          {/* Completed hour full-ring underlay when past 60m on open tasks */}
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

          {/* Soft emerald outer bloom halo along Focused Time loop */}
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

          {/* Crisp Focused Time emerald loop arc */}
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

          {/* Luminous inner filament core matching the bright emerald plasma arc */}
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

        {/* Exact Sapphire Dial Center UI matching reference typography, divider lines, metallic digits & diamond ornament */}
        <div className="absolute inset-0 z-30 pointer-events-none">
          {/* Top hairline-flanked Focused Time label */}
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

          {/* Brushed Metallic Silver Main Clock */}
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

          {/* Faceted silver diamond ornament flanked by thin receding divider lines */}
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

          {/* Crisp Silver Elapsed Readout */}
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
