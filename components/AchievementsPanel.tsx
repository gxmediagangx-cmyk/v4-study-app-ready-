'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BookCheck,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Crown,
  Flame,
  Footprints,
  GraduationCap,
  HeartHandshake,
  Hourglass,
  Layers,
  ListChecks,
  Lock,
  Medal,
  Rocket,
  Sparkles,
  Star,
  Sun,
  Target,
  Timer,
  TrendingUp,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import type { Achievement } from '@/lib/daily-tracker';
import { FeatureGuideTip } from './FeatureGuideTip';
import { PetAvatar } from './PetAvatar';

type FilterTab = 'all' | 'study' | 'prayers' | 'habits_peaks';

interface AchievementsPanelProps {
  achievements: Achievement[];
  equippedAvatarId: string | null;
  onSelectAvatar: (avatarId: string) => void;
  compact?: boolean;
  onViewAll?: () => void;
}

function getAchievementIcon(id: string) {
  switch (id) {
    case 'first_step':
      return Footprints;
    case 'study_starter':
      return BookOpen;
    case 'study_sprinter_2':
      return TrendingUp;
    case 'study_scholar':
    case 'study_legend':
      return GraduationCap;
    case 'study_grinder':
      return Brain;
    case 'study_titan':
      return Crown;
    case 'study_centurion':
      return Medal;
    case 'lesson_master':
      return BookCheck;
    case 'subtask_sprinter':
      return Zap;
    case 'subtask_50':
    case 'subtask_120':
      return ListChecks;
    case 'bonus_starter':
      return Sparkles;
    case 'bonus_champion':
      return Rocket;
    case 'beat_the_clock':
      return Timer;
    case 'time_master':
      return Clock;
    case 'deep_study_hours':
    case 'marathon_study_hours':
      return Hourglass;
    case 'perfect_study_day':
      return CheckCircle2;
    case 'all_rounder':
    case 'polymath':
      return Layers;
    case 'prayer_first_day':
      return Sun;
    case 'streak_2':
    case 'streak_7':
      return Flame;
    case 'on_a_roll':
      return Star;
    case 'prayer_consistency':
      return Compass;
    case 'active_habit':
      return Activity;
    case 'social_butterfly':
      return Users;
    case 'full_recharge_day':
      return HeartHandshake;
    case 'focused_mind':
      return Target;
    case 'peak_day':
    case 'overdrive_110':
      return Trophy;
    default:
      return Award;
  }
}

function getToneClasses(tone: Achievement['tone'], unlocked: boolean) {
  if (!unlocked) {
    return {
      ring: 'bg-slate-100 dark:bg-[#14192C] border-slate-200 dark:border-[#242B45] text-slate-400 dark:text-slate-500',
      bar: 'bg-slate-300 dark:bg-slate-700',
    };
  }
  switch (tone) {
    case 'violet':
      return {
        ring: 'bg-violet-500/15 border-violet-500/40 text-violet-600 dark:text-violet-400 shadow-sm shadow-violet-500/10',
        bar: 'bg-violet-500',
      };
    case 'blue':
      return {
        ring: 'bg-blue-500/15 border-blue-500/40 text-blue-600 dark:text-blue-400 shadow-sm shadow-blue-500/10',
        bar: 'bg-blue-500',
      };
    case 'emerald':
      return {
        ring: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400 shadow-sm shadow-emerald-500/10',
        bar: 'bg-emerald-500',
      };
    case 'amber':
      return {
        ring: 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-400 shadow-sm shadow-amber-500/10',
        bar: 'bg-amber-500',
      };
    case 'fuchsia':
      return {
        ring: 'bg-fuchsia-500/15 border-fuchsia-500/40 text-fuchsia-600 dark:text-fuchsia-400 shadow-sm shadow-fuchsia-500/10',
        bar: 'bg-fuchsia-500',
      };
  }
}

export function AchievementsPanel({
  achievements,
  equippedAvatarId,
  onSelectAvatar,
  compact = false,
  onViewAll,
}: AchievementsPanelProps) {
  const [filter, setFilter] = useState<FilterTab>('all');

  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  const compactItems = useMemo(() => {
    const equipped = achievements.filter(
      (a) => a.unlocked && a.rewardAvatar.id === equippedAvatarId
    );
    const otherUnlocked = achievements.filter(
      (a) => a.unlocked && a.rewardAvatar.id !== equippedAvatarId
    );
    const locked = achievements.filter((a) => !a.unlocked);
    return [...equipped, ...otherUnlocked, ...locked].slice(0, 6);
  }, [achievements, equippedAvatarId]);

  const filteredAchievements = useMemo(() => {
    if (filter === 'all') return achievements;
    if (filter === 'study') return achievements.filter((a) => a.category === 'study');
    if (filter === 'prayers') return achievements.filter((a) => a.category === 'prayers');
    return achievements.filter((a) => a.category === 'habits' || a.category === 'mastery');
  }, [achievements, filter]);

  const equippedAchievement = achievements.find(
    (a) => a.unlocked && a.rewardAvatar.id === equippedAvatarId
  );

  if (compact) {
    return (
      <section
        aria-labelledby="achievements-heading"
        className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2
              id="achievements-heading"
              className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
            >
              Achievements &amp; Pets
            </h2>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {unlockedCount}/{achievements.length} unlocked
            </span>
          </div>

          {onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline whitespace-nowrap shrink-0"
            >
              View all ({achievements.length}) &amp; Pets
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {compactItems.map((ach) => {
            const isEquipped = ach.unlocked && ach.rewardAvatar.id === equippedAvatarId;
            return (
              <div
                key={ach.id}
                className={`flex flex-col items-center text-center p-3 rounded-xl border transition-colors ${
                  isEquipped
                    ? 'bg-emerald-500/8 border-emerald-500/40'
                    : ach.unlocked
                    ? 'bg-slate-50/70 dark:bg-[#111629] border-slate-200 dark:border-[#242B45]'
                    : 'bg-slate-50/40 dark:bg-[#0B0F1A] border-slate-200/70 dark:border-[#192038] opacity-75'
                }`}
              >
                <PetAvatar
                  avatar={ach.rewardAvatar}
                  size="lg"
                  locked={!ach.unlocked}
                  equipped={isEquipped}
                />
                <p className="mt-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 leading-tight line-clamp-1">
                  {ach.title}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-tight line-clamp-1">
                  {ach.rewardAvatar.name}
                </p>
                {ach.unlocked ? (
                  <button
                    type="button"
                    onClick={() => onSelectAvatar(ach.rewardAvatar.id)}
                    className={`mt-2 px-2.5 py-0.5 text-[10px] font-semibold rounded-md transition-colors ${
                      isEquipped
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-violet-500/15 text-violet-700 dark:text-violet-300 hover:bg-violet-500/25'
                    }`}
                  >
                    {isEquipped ? 'Equipped' : 'Equip Pic'}
                  </button>
                ) : (
                  <span className="mt-2 font-mono text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                    {ach.progress}/{ach.target}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cute Pet Profile Pics Showcase */}
      <section
        aria-labelledby="pet-collection-heading"
        className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <PetAvatar
              avatar={equippedAchievement?.rewardAvatar ?? null}
              fallbackInitial="R"
              size="xl"
              equipped={Boolean(equippedAchievement)}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="pet-collection-heading"
                  className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white"
                >
                  Cute Pet Profile Pics
                </h2>
                <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-violet-500/10 text-violet-600 dark:text-violet-300 border border-violet-500/25 tabular-nums">
                  {unlockedCount}/{achievements.length} unlocked
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {equippedAchievement
                  ? `Equipped: ${equippedAchievement.rewardAvatar.name} (${equippedAchievement.rewardAvatar.species})`
                  : 'Complete any achievement below to unlock your first cute pet profile picture!'}
              </p>
            </div>
          </div>

          {equippedAchievement && (
            <button
              type="button"
              onClick={() => onSelectAvatar('default')}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#13182B] hover:bg-slate-200 dark:hover:bg-[#1B223B] border border-slate-200 dark:border-[#242B45] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Use Initial Instead
            </button>
          )}
        </div>

        {/* Pet Companions Grid */}
        <div
          className="mt-5 grid grid-cols-4 sm:grid-cols-8 gap-3"
          aria-label="Unlocked pet profile pictures gallery"
        >
          {achievements.map((ach) => {
            const isEquipped = ach.unlocked && ach.rewardAvatar.id === equippedAvatarId;
            return (
              <button
                key={ach.rewardAvatar.id}
                type="button"
                disabled={!ach.unlocked}
                onClick={() => {
                  if (ach.unlocked) onSelectAvatar(ach.rewardAvatar.id);
                }}
                title={
                  ach.unlocked
                    ? `Equip ${ach.rewardAvatar.name} (Unlocked by: ${ach.title})`
                    : `Locked — Complete "${ach.title}" to unlock ${ach.rewardAvatar.name}`
                }
                aria-label={
                  ach.unlocked
                    ? `Equip ${ach.rewardAvatar.name} profile picture`
                    : `${ach.rewardAvatar.name} locked until ${ach.title}`
                }
                aria-pressed={isEquipped}
                className={`group flex flex-col items-center p-2 rounded-xl border transition-all text-center ${
                  isEquipped
                    ? 'bg-emerald-500/10 border-emerald-500/50 shadow-sm'
                    : ach.unlocked
                    ? 'bg-slate-50/70 dark:bg-[#111629] border-slate-200 dark:border-[#242B45] hover:border-violet-500/60 cursor-pointer'
                    : 'bg-slate-50/40 dark:bg-[#0B0F1A] border-slate-200/70 dark:border-[#192038] opacity-65 cursor-not-allowed'
                }`}
              >
                <div className="relative">
                  <PetAvatar
                    avatar={ach.rewardAvatar}
                    size="md"
                    locked={!ach.unlocked}
                    equipped={isEquipped}
                  />
                  {isEquipped && (
                    <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center border border-white dark:border-[#0D111E]">
                      <Check className="w-2.5 h-2.5" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <span className="mt-1.5 text-[11px] font-medium text-slate-800 dark:text-slate-200 leading-tight line-clamp-1">
                  {ach.rewardAvatar.name.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* All Achievements */}
      <section
        aria-labelledby="achievements-heading"
        className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2
              id="achievements-heading"
              className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
            >
              All Milestones ({achievements.length})
            </h2>
            <FeatureGuideTip guideId="achievements-overview" />
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {unlockedCount}/{achievements.length} completed
            </span>
          </div>

          <div
            role="group"
            aria-label="Filter achievements by category"
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#12172A] rounded-lg border border-slate-200/70 dark:border-[#1E243B]"
          >
            {(
              [
                { id: 'all', label: `All (${achievements.length})` },
                { id: 'study', label: 'Study' },
                { id: 'prayers', label: 'Prayers' },
                { id: 'habits_peaks', label: 'Habits & Peaks' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                aria-pressed={filter === tab.id}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {filteredAchievements.map((ach) => {
            const Icon = getAchievementIcon(ach.id);
            const styles = getToneClasses(ach.tone, ach.unlocked);
            const pct = Math.min(100, Math.round((ach.progress / ach.target) * 100));
            const isEquipped = ach.unlocked && ach.rewardAvatar.id === equippedAvatarId;

            return (
              <div
                key={ach.id}
                className={`p-4 rounded-xl border flex flex-col justify-between transition-colors ${
                  isEquipped
                    ? 'bg-emerald-500/5 border-emerald-500/45'
                    : ach.unlocked
                    ? 'bg-slate-50/70 dark:bg-[#111629] border-slate-200 dark:border-[#293152]'
                    : 'bg-white dark:bg-[#0B0F1A] border-slate-200/80 dark:border-[#1A2036] opacity-85'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${styles.ring}`}
                    >
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums ${
                        ach.unlocked
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {!ach.unlocked && <Lock className="w-3 h-3" aria-hidden="true" />}
                      {ach.unlocked ? 'Unlocked' : `${ach.progress}/${ach.target}`}
                    </span>
                  </div>

                  <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {ach.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {ach.description}
                  </p>
                </div>

                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-[#1A2036] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <PetAvatar
                        avatar={ach.rewardAvatar}
                        size="xs"
                        locked={!ach.unlocked}
                        equipped={isEquipped}
                      />
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate">
                          {ach.rewardAvatar.name}
                        </p>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                          {ach.unlocked ? 'Pet reward unlocked' : 'Reward pet'}
                        </p>
                      </div>
                    </div>

                    {ach.unlocked && (
                      <button
                        type="button"
                        onClick={() => onSelectAvatar(ach.rewardAvatar.id)}
                        className={`px-2 py-1 text-[10px] font-semibold rounded-md transition-colors shrink-0 ${
                          isEquipped
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-violet-600 hover:bg-violet-500 text-white'
                        }`}
                      >
                        {isEquipped ? 'Equipped' : 'Equip'}
                      </button>
                    )}
                  </div>

                  <div className="h-1.5 w-full bg-slate-100 dark:bg-[#191F34] rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-transform duration-300 origin-left ${styles.bar}`}
                      style={{ transform: `scaleX(${Math.max(0.03, pct / 100)})` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
