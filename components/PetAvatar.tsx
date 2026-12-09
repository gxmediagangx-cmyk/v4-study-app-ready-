'use client';

import React from 'react';
import Image from 'next/image';
import { Lock } from 'lucide-react';
import type { PetAvatarReward } from '@/lib/daily-tracker';

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface PetAvatarProps {
  avatar: PetAvatarReward | null;
  fallbackInitial?: string;
  size?: AvatarSize;
  locked?: boolean;
  equipped?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-16 h-16 text-lg',
};

function CutePetIllustration({ id }: { id: string }) {
  switch (id) {
    case 'milo_fox':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
          <defs>
            <radialGradient id="bgFox" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#3B1D5E" />
              <stop offset="100%" stopColor="#0C1024" />
            </radialGradient>
            <linearGradient id="furFox" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FB923C" />
              <stop offset="100%" stopColor="#EA580C" />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill="url(#bgFox)" />
          {/* Ears */}
          <path d="M26 52 L32 18 L54 38 Z" fill="#EA580C" />
          <path d="M94 52 L88 18 L66 38 Z" fill="#EA580C" />
          <path d="M32 45 L35 25 L48 38 Z" fill="#FED7AA" />
          <path d="M88 45 L85 25 L72 38 Z" fill="#FED7AA" />
          {/* Body */}
          <ellipse cx="60" cy="104" rx="28" ry="20" fill="url(#furFox)" />
          <ellipse cx="60" cy="105" rx="14" ry="15" fill="#FFF7ED" />
          {/* Head */}
          <ellipse cx="60" cy="64" rx="34" ry="29" fill="url(#furFox)" />
          <path d="M27 65 Q40 89 60 88 Q80 89 93 65 Q76 72 60 66 Q44 72 27 65 Z" fill="#FFF7ED" />
          {/* Eyes */}
          <circle cx="46" cy="59" r="5.5" fill="#1E1B4B" />
          <circle cx="74" cy="59" r="5.5" fill="#1E1B4B" />
          <circle cx="44" cy="57" r="2" fill="#FFFFFF" />
          <circle cx="72" cy="57" r="2" fill="#FFFFFF" />
          {/* Cheeks & Nose */}
          <ellipse cx="38" cy="69" rx="5.5" ry="3.2" fill="#FB7185" fillOpacity="0.55" />
          <ellipse cx="82" cy="69" rx="5.5" ry="3.2" fill="#FB7185" fillOpacity="0.55" />
          <ellipse cx="60" cy="70" rx="4.5" ry="3.3" fill="#1F2937" />
          <path d="M55 76 Q60 80 65 76" fill="none" stroke="#1F2937" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );

    case 'pip_duckling':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
          <defs>
            <radialGradient id="bgDuck" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#1E3A8A" />
              <stop offset="100%" stopColor="#0A0F24" />
            </radialGradient>
            <linearGradient id="furDuck" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FDE047" />
              <stop offset="100%" stopColor="#FACC15" />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill="url(#bgDuck)" />
          <circle cx="26" cy="28" r="2" fill="#93C5FD" fillOpacity="0.7" />
          <circle cx="92" cy="34" r="2.5" fill="#FDE047" fillOpacity="0.6" />
          {/* Tuft */}
          <path d="M58 28 Q54 16 62 20 Q67 14 66 28 Z" fill="#FDE047" />
          {/* Body */}
          <ellipse cx="60" cy="98" rx="30" ry="22" fill="url(#furDuck)" />
          <ellipse cx="34" cy="92" rx="10" ry="14" transform="rotate(-18 34 92)" fill="#EAB308" />
          <ellipse cx="86" cy="92" rx="10" ry="14" transform="rotate(18 86 92)" fill="#EAB308" />
          {/* Head */}
          <circle cx="60" cy="58" r="30" fill="url(#furDuck)" />
          {/* Eyes */}
          <circle cx="46" cy="54" r="5.5" fill="#1E1B4B" />
          <circle cx="74" cy="54" r="5.5" fill="#1E1B4B" />
          <circle cx="44.2" cy="52" r="2" fill="#FFFFFF" />
          <circle cx="72.2" cy="52" r="2" fill="#FFFFFF" />
          {/* Cheeks & Beak */}
          <ellipse cx="38" cy="64" rx="5.5" ry="3.2" fill="#FB7185" fillOpacity="0.55" />
          <ellipse cx="82" cy="64" rx="5.5" ry="3.2" fill="#FB7185" fillOpacity="0.55" />
          <ellipse cx="60" cy="66" rx="10" ry="5.8" fill="#FB923C" />
          <path d="M53 66 Q60 70 67 66" fill="none" stroke="#C2410C" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    case 'leo_lion':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
          <defs>
            <radialGradient id="bgLion" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#4C1D95" />
              <stop offset="100%" stopColor="#0D0F22" />
            </radialGradient>
          </defs>
          <rect width="120" height="120" fill="url(#bgLion)" />
          {/* Fluffy Mane */}
          <circle cx="60" cy="60" r="40" fill="#B45309" />
          <circle cx="34" cy="36" r="13" fill="#B45309" />
          <circle cx="86" cy="36" r="13" fill="#B45309" />
          <circle cx="25" cy="62" r="13" fill="#B45309" />
          <circle cx="95" cy="62" r="13" fill="#B45309" />
          {/* Ears */}
          <circle cx="36" cy="34" r="9" fill="#FBBF24" />
          <circle cx="84" cy="34" r="9" fill="#FBBF24" />
          <circle cx="36" cy="34" r="5" fill="#FDE68A" />
          <circle cx="84" cy="34" r="5" fill="#FDE68A" />
          {/* Face */}
          <circle cx="60" cy="62" r="27" fill="#FBBF24" />
          <ellipse cx="60" cy="72" rx="15" ry="11" fill="#FEF3C7" />
          <circle cx="48" cy="56" r="5" fill="#1E1B4B" />
          <circle cx="72" cy="56" r="5" fill="#1E1B4B" />
          <circle cx="46.3" cy="54.2" r="1.8" fill="#FFFFFF" />
          <circle cx="70.3" cy="54.2" r="1.8" fill="#FFFFFF" />
          <ellipse cx="40" cy="65" rx="4.5" ry="2.8" fill="#FB7185" fillOpacity="0.55" />
          <ellipse cx="80" cy="65" rx="4.5" ry="2.8" fill="#FB7185" fillOpacity="0.55" />
          <polygon points="55,66 65,66 60,72" fill="#78350F" />
          <path d="M54 75 Q60 79 66 75" fill="none" stroke="#78350F" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case 'noor_dove':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
          <defs>
            <radialGradient id="bgDove" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#065F46" />
              <stop offset="100%" stopColor="#090F21" />
            </radialGradient>
          </defs>
          <rect width="120" height="120" fill="url(#bgDove)" />
          <circle cx="28" cy="30" r="2" fill="#A7F3D0" fillOpacity="0.7" />
          <circle cx="92" cy="26" r="2.2" fill="#FDE68A" fillOpacity="0.8" />
          {/* Wings */}
          <ellipse cx="32" cy="76" rx="18" ry="11" transform="rotate(-25 32 76)" fill="#E2E8F0" />
          <ellipse cx="88" cy="76" rx="18" ry="11" transform="rotate(25 88 76)" fill="#E2E8F0" />
          {/* Body */}
          <ellipse cx="60" cy="86" rx="26" ry="24" fill="#F8FAFC" />
          {/* Head */}
          <circle cx="60" cy="52" r="25" fill="#FFFFFF" />
          <circle cx="49" cy="49" r="4.6" fill="#1E293B" />
          <circle cx="71" cy="49" r="4.6" fill="#1E293B" />
          <circle cx="47.5" cy="47.3" r="1.7" fill="#FFFFFF" />
          <circle cx="69.5" cy="47.3" r="1.7" fill="#FFFFFF" />
          <ellipse cx="42" cy="57" rx="4.5" ry="2.8" fill="#FDA4AF" fillOpacity="0.65" />
          <ellipse cx="78" cy="57" rx="4.5" ry="2.8" fill="#FDA4AF" fillOpacity="0.65" />
          <polygon points="56,55 64,55 60,61" fill="#FBBF24" />
          {/* Olive Leaf Sprig */}
          <path d="M58 68 Q70 76 80 70" fill="none" stroke="#10B981" strokeWidth="2.2" strokeLinecap="round" />
          <ellipse cx="75" cy="68" rx="4.5" ry="2.3" transform="rotate(-25 75 68)" fill="#34D399" />
          <ellipse cx="82" cy="72" rx="4" ry="2" transform="rotate(15 82 72)" fill="#10B981" />
        </svg>
      );

    case 'hazel_squirrel':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
          <defs>
            <radialGradient id="bgSquirrel" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#432874" />
              <stop offset="100%" stopColor="#0D1022" />
            </radialGradient>
          </defs>
          <rect width="120" height="120" fill="url(#bgSquirrel)" />
          {/* Fluffy Tail */}
          <path d="M84 95 Q110 75 102 44 Q94 26 78 44 Q72 64 78 88 Z" fill="#B45309" />
          {/* Ears */}
          <ellipse cx="40" cy="30" rx="8" ry="13" transform="rotate(-12 40 30)" fill="#D97706" />
          <ellipse cx="80" cy="30" rx="8" ry="13" transform="rotate(12 80 30)" fill="#D97706" />
          {/* Body */}
          <ellipse cx="58" cy="96" rx="24" ry="22" fill="#D97706" />
          <ellipse cx="58" cy="98" rx="14" ry="16" fill="#FEF3C7" />
          {/* Head */}
          <circle cx="58" cy="58" r="27" fill="#D97706" />
          <ellipse cx="58" cy="68" rx="19" ry="13" fill="#FEF3C7" />
          <circle cx="47" cy="54" r="5" fill="#1E1B4B" />
          <circle cx="69" cy="54" r="5" fill="#1E1B4B" />
          <circle cx="45.3" cy="52.3" r="1.8" fill="#FFFFFF" />
          <circle cx="67.3" cy="52.3" r="1.8" fill="#FFFFFF" />
          <ellipse cx="39" cy="64" rx="4.5" ry="2.8" fill="#FB7185" fillOpacity="0.55" />
          <ellipse cx="77" cy="64" rx="4.5" ry="2.8" fill="#FB7185" fillOpacity="0.55" />
          <ellipse cx="58" cy="63" rx="4" ry="3" fill="#451A03" />
          <path d="M53 69 Q58 73 63 69" fill="none" stroke="#451A03" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case 'peanut_hamster':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
          <defs>
            <radialGradient id="bgHammy" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#5B21B6" />
              <stop offset="100%" stopColor="#0D0F22" />
            </radialGradient>
          </defs>
          <rect width="120" height="120" fill="url(#bgHammy)" />
          {/* Ears */}
          <circle cx="34" cy="38" r="11" fill="#F59E0B" />
          <circle cx="86" cy="38" r="11" fill="#F59E0B" />
          <circle cx="34" cy="38" r="6" fill="#FDE68A" />
          <circle cx="86" cy="38" r="6" fill="#FDE68A" />
          {/* Chubby Body/Head */}
          <ellipse cx="60" cy="70" rx="37" ry="35" fill="#FBBF24" />
          <ellipse cx="60" cy="82" rx="28" ry="22" fill="#FFFBEB" />
          {/* Chubby Cheeks */}
          <circle cx="39" cy="71" r="9" fill="#FDA4AF" fillOpacity="0.65" />
          <circle cx="81" cy="71" r="9" fill="#FDA4AF" fillOpacity="0.65" />
          {/* Eyes */}
          <circle cx="46" cy="56" r="5.2" fill="#1E1B4B" />
          <circle cx="74" cy="56" r="5.2" fill="#1E1B4B" />
          <circle cx="44.2" cy="54.2" r="1.9" fill="#FFFFFF" />
          <circle cx="72.2" cy="54.2" r="1.9" fill="#FFFFFF" />
          {/* Nose & Tiny Teeth */}
          <ellipse cx="60" cy="64" rx="4" ry="2.8" fill="#F43F5E" />
          <path d="M54 70 Q60 74 66 70" fill="none" stroke="#78350F" strokeWidth="2" strokeLinecap="round" />
          <rect x="57.5" y="72" width="5" height="4" rx="1.5" fill="#FFFFFF" />
        </svg>
      );

    case 'olive_turtle':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
          <defs>
            <radialGradient id="bgTurtle" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#0F766E" />
              <stop offset="100%" stopColor="#081020" />
            </radialGradient>
          </defs>
          <rect width="120" height="120" fill="url(#bgTurtle)" />
          {/* Flippers */}
          <ellipse cx="26" cy="82" rx="13" ry="8" transform="rotate(-25 26 82)" fill="#34D399" />
          <ellipse cx="94" cy="82" rx="13" ry="8" transform="rotate(25 94 82)" fill="#34D399" />
          {/* Shell */}
          <ellipse cx="60" cy="88" rx="30" ry="22" fill="#059669" />
          <ellipse cx="60" cy="88" rx="19" ry="13" fill="#10B981" />
          {/* Head */}
          <circle cx="60" cy="52" r="25" fill="#6EE7B7" />
          <circle cx="48" cy="49" r="5" fill="#0F172A" />
          <circle cx="72" cy="49" r="5" fill="#0F172A" />
          <circle cx="46.3" cy="47.2" r="1.8" fill="#FFFFFF" />
          <circle cx="70.3" cy="47.2" r="1.8" fill="#FFFFFF" />
          <ellipse cx="40" cy="57" rx="4.5" ry="2.8" fill="#FB7185" fillOpacity="0.55" />
          <ellipse cx="80" cy="57" rx="4.5" ry="2.8" fill="#FB7185" fillOpacity="0.55" />
          <path d="M53 60 Q60 65 67 60" fill="none" stroke="#064E3B" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );

    case 'pingu_penguin':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
          <defs>
            <radialGradient id="bgPenguin" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#1D4ED8" />
              <stop offset="100%" stopColor="#090E20" />
            </radialGradient>
          </defs>
          <rect width="120" height="120" fill="url(#bgPenguin)" />
          {/* Body */}
          <ellipse cx="60" cy="70" rx="34" ry="38" fill="#1E293B" />
          <ellipse cx="60" cy="79" rx="24" ry="27" fill="#F8FAFC" />
          {/* White Face Heart */}
          <circle cx="49" cy="52" r="14" fill="#F8FAFC" />
          <circle cx="71" cy="52" r="14" fill="#F8FAFC" />
          {/* Scarf */}
          <rect x="33" y="74" width="54" height="10" rx="5" fill="#8B5CF6" />
          <rect x="68" y="80" width="11" height="18" rx="4" fill="#7C3AED" />
          {/* Eyes & Beak */}
          <circle cx="47" cy="51" r="4.8" fill="#0F172A" />
          <circle cx="73" cy="51" r="4.8" fill="#0F172A" />
          <circle cx="45.5" cy="49.3" r="1.7" fill="#FFFFFF" />
          <circle cx="71.5" cy="49.3" r="1.7" fill="#FFFFFF" />
          <ellipse cx="40" cy="59" rx="4.2" ry="2.5" fill="#FB7185" fillOpacity="0.65" />
          <ellipse cx="80" cy="59" rx="4.2" ry="2.5" fill="#FB7185" fillOpacity="0.65" />
          <polygon points="54,57 66,57 60,64" fill="#F59E0B" />
        </svg>
      );

    case 'koda_koala':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
          <defs>
            <radialGradient id="bgKoala" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#047857" />
              <stop offset="100%" stopColor="#0B1120" />
            </radialGradient>
          </defs>
          <rect width="120" height="120" fill="url(#bgKoala)" />
          {/* Big Fluffy Ears */}
          <circle cx="27" cy="50" r="17" fill="#94A3B8" />
          <circle cx="93" cy="50" r="17" fill="#94A3B8" />
          <circle cx="27" cy="50" r="10" fill="#E2E8F0" />
          <circle cx="93" cy="50" r="10" fill="#E2E8F0" />
          {/* Body */}
          <ellipse cx="60" cy="98" rx="25" ry="20" fill="#94A3B8" />
          <ellipse cx="60" cy="100" rx="14" ry="15" fill="#F1F5F9" />
          {/* Head */}
          <ellipse cx="60" cy="58" rx="29" ry="26" fill="#CBD5E1" />
          {/* Eyes & Big Nose */}
          <circle cx="46" cy="55" r="4.8" fill="#0F172A" />
          <circle cx="74" cy="55" r="4.8" fill="#0F172A" />
          <circle cx="44.4" cy="53.4" r="1.7" fill="#FFFFFF" />
          <circle cx="72.4" cy="53.4" r="1.7" fill="#FFFFFF" />
          <ellipse cx="38" cy="64" rx="4.5" ry="2.8" fill="#FB7185" fillOpacity="0.55" />
          <ellipse cx="82" cy="64" rx="4.5" ry="2.8" fill="#FB7185" fillOpacity="0.55" />
          <ellipse cx="60" cy="62" rx="6.5" ry="8.5" fill="#334155" />
          <path d="M55 74 Q60 77 65 74" fill="none" stroke="#334155" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );

    case 'boba_frog':
    default:
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
          <defs>
            <radialGradient id="bgFrog" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#6D28D9" />
              <stop offset="100%" stopColor="#091122" />
            </radialGradient>
          </defs>
          <rect width="120" height="120" fill="url(#bgFrog)" />
          {/* Eye Bumps */}
          <circle cx="38" cy="40" r="14" fill="#4ADE80" />
          <circle cx="82" cy="40" r="14" fill="#4ADE80" />
          {/* Body/Head */}
          <ellipse cx="60" cy="88" rx="30" ry="22" fill="#22C55E" />
          <ellipse cx="60" cy="92" rx="20" ry="15" fill="#DCFCE7" />
          <ellipse cx="60" cy="64" rx="35" ry="24" fill="#4ADE80" />
          {/* Eyes */}
          <circle cx="38" cy="40" r="7.5" fill="#FFFFFF" />
          <circle cx="82" cy="40" r="7.5" fill="#FFFFFF" />
          <circle cx="38" cy="40" r="4.8" fill="#0F172A" />
          <circle cx="82" cy="40" r="4.8" fill="#0F172A" />
          <circle cx="36.2" cy="38.2" r="1.8" fill="#FFFFFF" />
          <circle cx="80.2" cy="38.2" r="1.8" fill="#FFFFFF" />
          {/* Rosy Cheeks & Happy Smile */}
          <ellipse cx="36" cy="64" rx="6" ry="3.5" fill="#FB7185" fillOpacity="0.6" />
          <ellipse cx="84" cy="64" rx="6" ry="3.5" fill="#FB7185" fillOpacity="0.6" />
          <path d="M46 65 Q60 75 74 65" fill="none" stroke="#14532D" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
  }
}

export function PetAvatar({
  avatar,
  fallbackInitial = 'R',
  size = 'md',
  locked = false,
  equipped = false,
  className = '',
}: PetAvatarProps) {
  const sizeCls = SIZE_CLASSES[size];
  const ringCls = equipped
    ? 'ring-2 ring-emerald-400 ring-offset-2 ring-offset-white dark:ring-offset-[#0D111E]'
    : 'border border-slate-200 dark:border-[#2A3358]';

  if (!avatar) {
    return (
      <span
        className={`relative inline-flex items-center justify-center rounded-full bg-violet-600 text-white font-bold shrink-0 overflow-hidden select-none ${sizeCls} ${ringCls} ${className}`}
      >
        {fallbackInitial}
      </span>
    );
  }

  return (
    <span
      className={`relative inline-flex items-center justify-center rounded-full bg-[#0F1326] shrink-0 overflow-hidden select-none ${sizeCls} ${ringCls} ${
        locked ? 'grayscale opacity-55' : ''
      } ${className}`}
    >
      {avatar.imageSrc ? (
        <Image
          src={avatar.imageSrc}
          alt={avatar.name}
          fill
          sizes="64px"
          referrerPolicy="no-referrer"
          className="object-cover scale-[1.14]"
        />
      ) : (
        <CutePetIllustration id={avatar.id} />
      )}

      {locked && (
        <span className="absolute inset-0 bg-slate-950/45 flex items-center justify-center">
          <Lock className="w-3.5 h-3.5 text-slate-200" aria-hidden="true" />
        </span>
      )}
    </span>
  );
}
