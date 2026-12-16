import {
  computeDaySummary,
  computeStudyBreakdown,
  computeTrendAnalysis,
  evaluateDurationPerformance,
  resolveTaskDuration,
} from './tracker-core.ts';
import {
  normalizeSubject,
  roundMinutesValue,
  sanitizeMinutes,
  type Achievement,
  type DailyRecord,
  type DailyState,
  type PetAvatarReward,
  type WeeklyScheduleEvent,
} from './tracker-shared.ts';
import {
  getFridayToThursdayWeekBounds,
  isBacklogJobBonus,
  type BacklogJob,
} from './backlog-domain.ts';

export interface AchievementContext {
  backlogJobs?: BacklogJob[];
  scheduleEvents?: WeeklyScheduleEvent[];
}

export function computeAchievements(
  records: DailyRecord[],
  todayState: DailyState,
  context?: AchievementContext
): Achievement[] {
  const trend = computeTrendAnalysis(records);
  const todaySummary = computeDaySummary(todayState);

  const archivedStudyDone = records.reduce((sum, r) => sum + r.studyCompleted, 0);
  const totalStudyDone = archivedStudyDone + todaySummary.studyCompleted;

  const fullPrayerDaysArchived = records.filter((r) => r.prayersCompleted === 5).length;
  const fullPrayerDaysTotal =
    fullPrayerDaysArchived + (todaySummary.prayersCompleted === 5 ? 1 : 0);

  const todayLiveStreakBonus = todaySummary.prayersCompleted === 5 ? 1 : 0;
  const effectiveLongestStreak = Math.max(
    trend.longestPrayerStreak,
    trend.currentPrayerStreak + todayLiveStreakBonus
  );

  const activeDaysWithScore70 =
    records.filter((r) => r.overallScore >= 70).length +
    (todaySummary.overallScore >= 70 ? 1 : 0);

  const bothHabitsDays =
    records.filter((r) => r.physicalDone && r.videoDone).length +
    (todaySummary.physicalDone && todaySummary.videoDone ? 1 : 0);

  const peakScore = Math.max(
    todaySummary.overallScore,
    ...records.map((r) => r.overallScore)
  );

  const allTasks = [
    ...records.flatMap((r) => r.studyTasks ?? []),
    ...todayState.studyTasks,
  ];
  const distinctSubjects = new Set(
    allTasks
      .map((t) => normalizeSubject(t.subject))
      .filter((s) => s !== 'General')
  );

  const completedMultiStepTasks = allTasks.filter((t) => {
    const subs = t.subtasks ?? [];
    const active = subs.filter((s) => !s.cancelled);
    return active.length >= 3 && active.every((s) => s.completed);
  }).length;

  const totalCompletedSubtasks = allTasks.reduce((sum, t) => {
    const doneSubs = (t.subtasks ?? []).filter((s) => !s.cancelled && s.completed).length;
    return sum + doneSubs;
  }, 0);

  const totalBonusCompleted = allTasks.reduce((sum, t) => {
    let count = t.isBonus && t.completed ? 1 : 0;
    for (const s of t.subtasks ?? []) {
      if (!s.cancelled && s.isBonus && s.completed) count++;
    }
    return sum + count;
  }, 0);

  const totalOnTimeCompleted = allTasks.reduce((sum, t) => {
    const resolved = resolveTaskDuration(t);
    let count =
      !resolved.hasSubtaskDurationPair &&
      !resolved.hasPartialSubtaskActuals &&
      t.completed &&
      evaluateDurationPerformance(resolved.plannedMinutes, resolved.actualMinutes, true, {
        allowSummedTotal: resolved.plannedFromSubtasks || resolved.actualFromSubtasks,
      }).status === 'on-time'
        ? 1
        : 0;
    for (const s of t.subtasks ?? []) {
      if (
        !s.cancelled &&
        s.completed &&
        evaluateDurationPerformance(s.plannedMinutes, s.actualMinutes, true).status === 'on-time'
      ) {
        count++;
      }
    }
    return sum + count;
  }, 0);

  const totalStudyMinutesLogged = roundMinutesValue(
    allTasks.reduce((sum, t) => {
      const resolved = resolveTaskDuration(t);
      if (resolved.actualFromSubtasks) {
        let mins = 0;
        for (const s of t.subtasks ?? []) {
          if (!s.cancelled && s.completed) {
            mins += sanitizeMinutes(s.actualMinutes) ?? 0;
          }
        }
        return sum + mins;
      }
      return sum + (t.completed ? sanitizeMinutes(t.actualMinutes) ?? 0 : 0);
    }, 0)
  );

  const archivedPerfectStudyDays = records.filter((r) => {
    if (Array.isArray(r.studyTasks) && r.studyTasks.length > 0) {
      const b = computeStudyBreakdown(r.studyTasks);
      return b.regularTotal >= 3 && b.basePct >= 100;
    }
    return r.studyTotal >= 3 && r.studyCompleted >= r.studyTotal;
  }).length;
  const todayPerfectStudy =
    todaySummary.studyBreakdown.regularTotal >= 3 && todaySummary.studyBreakdown.basePct >= 100
      ? 1
      : 0;
  const perfectStudyDays = archivedPerfectStudyDays + todayPerfectStudy;

  const fullSocialDays =
    records.filter((r) => r.friendsTalkedDone && r.friendsCalledDone).length +
    (todaySummary.friendsTalkedDone && todaySummary.friendsCalledDone ? 1 : 0);

  const fullRechargeDays =
    records.filter(
      (r) => r.physicalDone && r.videoDone && r.friendsTalkedDone && r.friendsCalledDone
    ).length + (todaySummary.habitsCompleted === 4 ? 1 : 0);

  // --- Metrics for 6 new achievements ---
  const backlogJobs = context?.backlogJobs ?? [];
  const scheduleEvents = context?.scheduleEvents ?? [];
  const doneBacklogJobsCount = backlogJobs.filter((j) => j.status === 'done').length;
  const openCoreBacklogCount = backlogJobs.filter(
    (j) =>
      j.status !== 'done' &&
      j.status !== 'archived' &&
      !isBacklogJobBonus(j)
  ).length;
  const backlogZeroUnlocked = doneBacklogJobsCount >= 1 && openCoreBacklogCount === 0;

  const studyActiveDays =
    records.filter((r) => r.studyCompleted >= 1).length +
    (todaySummary.studyCompleted >= 1 ? 1 : 0);

  const automatedLessonsCount = scheduleEvents.filter(
    (ev) => Array.isArray(ev.backlogRules) && ev.backlogRules.length > 0
  ).length;

  const socialCheckInDays =
    records.filter((r) => r.friendsTalkedDone || r.friendsCalledDone).length +
    (todaySummary.friendsTalkedDone || todaySummary.friendsCalledDone ? 1 : 0);

  // Friday–Thursday week perfect study days count
  const { startDateKey: weekStartKey, endDateKey: weekEndKey } =
    getFridayToThursdayWeekBounds(todayState.dateKey);
  const weekPerfectStudyDays =
    records.filter((r) => {
      if (r.dateKey < weekStartKey || r.dateKey > weekEndKey) return false;
      if (Array.isArray(r.studyTasks) && r.studyTasks.length > 0) {
        const b = computeStudyBreakdown(r.studyTasks);
        return b.regularTotal >= 1 && b.basePct >= 100;
      }
      return r.studyTotal >= 1 && r.studyCompleted >= r.studyTotal;
    }).length +
    (todaySummary.studyBreakdown.regularTotal >= 1 &&
    todaySummary.studyBreakdown.basePct >= 100
      ? 1
      : 0);

  const maxMinutesInSingleDay = Math.max(
    todayState.studyTasks.reduce(
      (sum, t) => sum + (t.completed ? sanitizeMinutes(t.actualMinutes) ?? 0 : 0),
      0
    ),
    ...records.map((r) =>
      (r.studyTasks ?? []).reduce(
        (sum, t) => sum + (t.completed ? sanitizeMinutes(t.actualMinutes) ?? 0 : 0),
        0
      )
    )
  );

  return [
    {
      id: 'first_step',
      title: 'First Step',
      description: 'Complete your very first study task',
      unlocked: totalStudyDone >= 1,
      progress: Math.min(1, totalStudyDone),
      target: 1,
      tone: 'violet',
      category: 'study',
      rewardAvatar: {
        id: 'mochi_cat',
        name: 'Mochi Kitten',
        species: 'Calico Kitten',
        imageSrc: '/avatars/pet_cat_mochi.jpg',
      },
    },
    {
      id: 'study_starter',
      title: 'Study Starter',
      description: 'Complete 5 study tasks',
      unlocked: totalStudyDone >= 5,
      progress: Math.min(5, totalStudyDone),
      target: 5,
      tone: 'blue',
      category: 'study',
      rewardAvatar: {
        id: 'biscuit_dog',
        name: 'Biscuit Shiba',
        species: 'Shiba Puppy',
        imageSrc: '/avatars/pet_dog_biscuit.jpg',
      },
    },
    {
      id: 'study_sprinter_2',
      title: 'Study Momentum',
      description: 'Complete 10 study tasks',
      unlocked: totalStudyDone >= 10,
      progress: Math.min(10, totalStudyDone),
      target: 10,
      tone: 'violet',
      category: 'study',
      rewardAvatar: {
        id: 'yuki_kitsune',
        name: 'Yuki Kitsune',
        species: 'Snow Fox',
        imageSrc: '/avatars/pet_kitsune_yuki.jpg',
      },
    },
    {
      id: 'study_scholar',
      title: 'Study Scholar',
      description: 'Complete 15 study tasks',
      unlocked: totalStudyDone >= 15,
      progress: Math.min(15, totalStudyDone),
      target: 15,
      tone: 'fuchsia',
      category: 'study',
      rewardAvatar: {
        id: 'pudding_bunny',
        name: 'Pudding Bunny',
        species: 'Lop Bunny',
        imageSrc: '/avatars/pet_bunny_pudding.jpg',
      },
    },
    {
      id: 'study_grinder',
      title: 'Deep Focus',
      description: 'Complete 25 study tasks',
      unlocked: totalStudyDone >= 25,
      progress: Math.min(25, totalStudyDone),
      target: 25,
      tone: 'blue',
      category: 'study',
      rewardAvatar: {
        id: 'fluff_pom',
        name: 'Fluff Pomeranian',
        species: 'Study Pom',
        imageSrc: '/avatars/pet_pom_fluff.jpg',
      },
    },
    {
      id: 'study_legend',
      title: 'Senior 3 Legend',
      description: 'Complete 40 study tasks across your journey',
      unlocked: totalStudyDone >= 40,
      progress: Math.min(40, totalStudyDone),
      target: 40,
      tone: 'violet',
      category: 'study',
      rewardAvatar: {
        id: 'astra_owl',
        name: 'Astra Owl',
        species: 'Scholar Owl',
        imageSrc: '/avatars/pet_owl_astra.jpg',
      },
    },
    {
      id: 'study_titan',
      title: 'Senior 3 Titan',
      description: 'Complete 75 study tasks',
      unlocked: totalStudyDone >= 75,
      progress: Math.min(75, totalStudyDone),
      target: 75,
      tone: 'fuchsia',
      category: 'study',
      rewardAvatar: {
        id: 'sora_husky',
        name: 'Sora Husky',
        species: 'Astro Husky',
        imageSrc: '/avatars/pet_husky_sora.jpg',
      },
    },
    {
      id: 'study_centurion',
      title: 'Century Scholar',
      description: 'Complete 100 study tasks',
      unlocked: totalStudyDone >= 100,
      progress: Math.min(100, totalStudyDone),
      target: 100,
      tone: 'amber',
      category: 'study',
      rewardAvatar: {
        id: 'ember_phoenix',
        name: 'Ember Phoenix',
        species: 'Golden Phoenix',
        imageSrc: '/avatars/pet_phoenix_ember.jpg',
      },
    },
    {
      id: 'lesson_master',
      title: 'Lesson Master',
      description: 'Finish a study task with 3+ active subtasks completed',
      unlocked: completedMultiStepTasks >= 1,
      progress: Math.min(1, completedMultiStepTasks),
      target: 1,
      tone: 'emerald',
      category: 'study',
      rewardAvatar: {
        id: 'coco_panda',
        name: 'Coco Panda',
        species: 'Baby Panda',
        imageSrc: '/avatars/pet_panda_coco.jpg',
      },
    },
    {
      id: 'subtask_sprinter',
      title: 'Step Sprinter',
      description: 'Check off 15 individual lesson subtasks',
      unlocked: totalCompletedSubtasks >= 15,
      progress: Math.min(15, totalCompletedSubtasks),
      target: 15,
      tone: 'amber',
      category: 'study',
      rewardAvatar: {
        id: 'milo_fox',
        name: 'Milo Fox',
        species: 'Red Fox Pup',
      },
    },
    {
      id: 'subtask_50',
      title: 'Step Architect',
      description: 'Check off 50 individual study subtasks',
      unlocked: totalCompletedSubtasks >= 50,
      progress: Math.min(50, totalCompletedSubtasks),
      target: 50,
      tone: 'violet',
      category: 'study',
      rewardAvatar: {
        id: 'maple_redpanda',
        name: 'Maple Red Panda',
        species: 'Scholar Red Panda',
        imageSrc: '/avatars/pet_redpanda_maple.jpg',
      },
    },
    {
      id: 'subtask_120',
      title: 'Master Planner',
      description: 'Check off 120 individual study subtasks',
      unlocked: totalCompletedSubtasks >= 120,
      progress: Math.min(120, totalCompletedSubtasks),
      target: 120,
      tone: 'blue',
      category: 'study',
      rewardAvatar: {
        id: 'pebble_otter',
        name: 'Pebble Otter',
        species: 'Sea Otter',
        imageSrc: '/avatars/pet_otter_pebble.jpg',
      },
    },
    {
      id: 'bonus_starter',
      title: 'Extra Mile',
      description: 'Complete your first bonus study task or subtask',
      unlocked: totalBonusCompleted >= 1,
      progress: Math.min(1, totalBonusCompleted),
      target: 1,
      tone: 'amber',
      category: 'study',
      rewardAvatar: {
        id: 'sparky_fennec',
        name: 'Sparky Fennec',
        species: 'Fennec Fox',
        imageSrc: '/avatars/pet_fennec_sparky.jpg',
      },
    },
    {
      id: 'bonus_champion',
      title: 'Bonus Overachiever',
      description: 'Complete 10 bonus study tasks or subtasks',
      unlocked: totalBonusCompleted >= 10,
      progress: Math.min(10, totalBonusCompleted),
      target: 10,
      tone: 'fuchsia',
      category: 'study',
      rewardAvatar: {
        id: 'lumi_unicorn',
        name: 'Lumi Unicorn',
        species: 'Cosmic Unicorn',
        imageSrc: '/avatars/pet_unicorn_lumi.jpg',
      },
    },
    {
      id: 'beat_the_clock',
      title: 'Beat the Clock',
      description: 'Finish 3 timed study items within target time',
      unlocked: totalOnTimeCompleted >= 3,
      progress: Math.min(3, totalOnTimeCompleted),
      target: 3,
      tone: 'emerald',
      category: 'study',
      rewardAvatar: {
        id: 'zoro_falcon',
        name: 'Zoro Falcon',
        species: 'Swift Falcon',
        imageSrc: '/avatars/pet_falcon_zoro.jpg',
      },
    },
    {
      id: 'time_master',
      title: 'Master of Time',
      description: 'Finish 15 timed study items within target time',
      unlocked: totalOnTimeCompleted >= 15,
      progress: Math.min(15, totalOnTimeCompleted),
      target: 15,
      tone: 'violet',
      category: 'study',
      rewardAvatar: {
        id: 'orion_lynx',
        name: 'Orion Lynx',
        species: 'Starry Lynx',
        imageSrc: '/avatars/pet_lynx_orion.jpg',
      },
    },
    {
      id: 'deep_study_hours',
      title: '5-Hour Scholar',
      description: 'Log 300 actual minutes of completed study',
      unlocked: totalStudyMinutesLogged >= 300,
      progress: Math.min(300, totalStudyMinutesLogged),
      target: 300,
      tone: 'blue',
      category: 'study',
      rewardAvatar: {
        id: 'momo_capybara',
        name: 'Momo Capybara',
        species: 'Chill Capybara',
        imageSrc: '/avatars/pet_capybara_momo.jpg',
      },
    },
    {
      id: 'marathon_study_hours',
      title: '20-Hour Marathon',
      description: 'Log 1,200 actual minutes of completed study',
      unlocked: totalStudyMinutesLogged >= 1200,
      progress: Math.min(1200, totalStudyMinutesLogged),
      target: 1200,
      tone: 'fuchsia',
      category: 'study',
      rewardAvatar: {
        id: 'kiba_wolf',
        name: 'Kiba Wolf',
        species: 'Arctic Wolf Pup',
        imageSrc: '/avatars/pet_wolf_kiba.jpg',
      },
    },
    {
      id: 'perfect_study_day',
      title: 'Clean Sweep',
      description: 'Finish 100% of a day with 3+ regular study tasks',
      unlocked: perfectStudyDays >= 1,
      progress: Math.min(1, perfectStudyDays),
      target: 1,
      tone: 'emerald',
      category: 'study',
      rewardAvatar: {
        id: 'fawn_deer',
        name: 'Willow Fawn',
        species: 'Spotted Fawn',
        imageSrc: '/avatars/pet_deer_willow.jpg',
      },
    },
    {
      id: 'all_rounder',
      title: 'Subject Explorer',
      description: 'Plan study tasks across 3 different subjects',
      unlocked: distinctSubjects.size >= 3,
      progress: Math.min(3, distinctSubjects.size),
      target: 3,
      tone: 'blue',
      category: 'study',
      rewardAvatar: {
        id: 'pip_duckling',
        name: 'Pip Duckling',
        species: 'Golden Duckling',
      },
    },
    {
      id: 'polymath',
      title: 'Senior 3 Polymath',
      description: 'Plan study tasks across 5 different subjects',
      unlocked: distinctSubjects.size >= 5,
      progress: Math.min(5, distinctSubjects.size),
      target: 5,
      tone: 'amber',
      category: 'study',
      rewardAvatar: {
        id: 'leo_lion',
        name: 'Leo Lion Cub',
        species: 'Lion Cub',
      },
    },
    {
      id: 'prayer_first_day',
      title: 'Day of Light',
      description: 'Complete all 5 daily prayers in a single day',
      unlocked: fullPrayerDaysTotal >= 1,
      progress: Math.min(1, fullPrayerDaysTotal),
      target: 1,
      tone: 'emerald',
      category: 'prayers',
      rewardAvatar: {
        id: 'noor_dove',
        name: 'Noor Dove',
        species: 'Snow Dove',
      },
    },
    {
      id: 'streak_2',
      title: '2 Day Streak',
      description: 'Pray all 5 prayers for 2 consecutive days',
      unlocked: effectiveLongestStreak >= 2,
      progress: Math.min(2, effectiveLongestStreak),
      target: 2,
      tone: 'violet',
      category: 'prayers',
      rewardAvatar: {
        id: 'hazel_squirrel',
        name: 'Hazel Squirrel',
        species: 'Acorn Squirrel',
      },
    },
    {
      id: 'on_a_roll',
      title: 'On a Roll',
      description: 'Reach a 3-day 5/5 prayer streak',
      unlocked: effectiveLongestStreak >= 3,
      progress: Math.min(3, effectiveLongestStreak),
      target: 3,
      tone: 'amber',
      category: 'prayers',
      rewardAvatar: {
        id: 'peanut_hamster',
        name: 'Peanut Hamster',
        species: 'Golden Hamster',
      },
    },
    {
      id: 'prayer_consistency',
      title: 'Prayer Consistency',
      description: 'Complete all 5 prayers on 5 total days',
      unlocked: fullPrayerDaysTotal >= 5,
      progress: Math.min(5, fullPrayerDaysTotal),
      target: 5,
      tone: 'emerald',
      category: 'prayers',
      rewardAvatar: {
        id: 'olive_turtle',
        name: 'Olive Turtle',
        species: 'Sea Turtle',
      },
    },
    {
      id: 'streak_7',
      title: 'Unbroken Week',
      description: 'Reach a 7-day 5/5 prayer streak',
      unlocked: effectiveLongestStreak >= 7,
      progress: Math.min(7, effectiveLongestStreak),
      target: 7,
      tone: 'blue',
      category: 'prayers',
      rewardAvatar: {
        id: 'pingu_penguin',
        name: 'Pingu Penguin',
        species: 'Baby Penguin',
      },
    },
    {
      id: 'active_habit',
      title: 'Active Body & Mind',
      description: 'Complete physical activity & review video on 3 days',
      unlocked: bothHabitsDays >= 3,
      progress: Math.min(3, bothHabitsDays),
      target: 3,
      tone: 'emerald',
      category: 'habits',
      rewardAvatar: {
        id: 'koda_koala',
        name: 'Koda Koala',
        species: 'Sleepy Koala',
      },
    },
    {
      id: 'social_butterfly',
      title: 'Circle of Support',
      description: 'Message 5+ friends & call a friend on 3 days',
      unlocked: fullSocialDays >= 3,
      progress: Math.min(3, fullSocialDays),
      target: 3,
      tone: 'blue',
      category: 'habits',
      rewardAvatar: {
        id: 'chirp_cockatiel',
        name: 'Chirp Cockatiel',
        species: 'Golden Cockatiel',
        imageSrc: '/avatars/pet_bird_chirp.jpg',
      },
    },
    {
      id: 'full_recharge_day',
      title: 'Full Recharge',
      description: 'Complete all 4 Connections & Recharge goals in one day',
      unlocked: fullRechargeDays >= 1,
      progress: Math.min(1, fullRechargeDays),
      target: 1,
      tone: 'emerald',
      category: 'habits',
      rewardAvatar: {
        id: 'spike_hedgehog',
        name: 'Bramble Hedgehog',
        species: 'Baby Hedgehog',
        imageSrc: '/avatars/pet_hedgehog_bramble.jpg',
      },
    },
    {
      id: 'focused_mind',
      title: 'Focused Mind',
      description: 'Finish 3 days at 70% overall score or higher',
      unlocked: activeDaysWithScore70 >= 3,
      progress: Math.min(3, activeDaysWithScore70),
      target: 3,
      tone: 'fuchsia',
      category: 'mastery',
      rewardAvatar: {
        id: 'boba_frog',
        name: 'Boba Frog',
        species: 'Happy Frog',
      },
    },
    {
      id: 'peak_day',
      title: 'Peak Day (90%+)',
      description: 'Achieve 90% or higher overall score in one day',
      unlocked: peakScore >= 90,
      progress: Math.min(90, peakScore),
      target: 90,
      tone: 'violet',
      category: 'mastery',
      rewardAvatar: {
        id: 'nova_dragon',
        name: 'Nova Dragon',
        species: 'Baby Dragon',
        imageSrc: '/avatars/pet_dragon_nova.jpg',
      },
    },
    {
      id: 'overdrive_110',
      title: 'Overdrive (110%+)',
      description: 'Reach 110% or higher overall score in a day',
      unlocked: peakScore >= 110,
      progress: Math.min(110, peakScore),
      target: 110,
      tone: 'amber',
      category: 'mastery',
      rewardAvatar: {
        id: 'valkyrie_griffin',
        name: 'Zenith Griffin',
        species: 'Cosmic Griffin',
        imageSrc: '/avatars/pet_griffin_zenith.jpg',
      },
    },
    {
      id: 'backlog_zero',
      title: 'Backlog Zero',
      description: 'Clear every open non-bonus Backlog job (after completing at least 1)',
      unlocked: backlogZeroUnlocked,
      progress: backlogZeroUnlocked ? 1 : doneBacklogJobsCount > 0 ? 0 : 0,
      target: 1,
      tone: 'emerald',
      category: 'study',
      rewardAvatar: {
        id: 'zen_shiba',
        name: 'Zen Shiba',
        species: 'Calm Shiba',
      },
    },
    {
      id: 'pace_keeper_7',
      title: 'Pace Keeper',
      description: 'Complete at least 1 study task on 7 different days',
      unlocked: studyActiveDays >= 7,
      progress: Math.min(7, studyActiveDays),
      target: 7,
      tone: 'violet',
      category: 'study',
      rewardAvatar: {
        id: 'tempo_rabbit',
        name: 'Tempo Rabbit',
        species: 'Swift Hare',
      },
    },
    {
      id: 'lesson_automator',
      title: 'Lesson Automator',
      description: 'Configure auto-add Backlog rules on 3+ weekly Calendar lessons',
      unlocked: automatedLessonsCount >= 3,
      progress: Math.min(3, automatedLessonsCount),
      target: 3,
      tone: 'blue',
      category: 'mastery',
      rewardAvatar: {
        id: 'clockwork_owl',
        name: 'Clockwork Owl',
        species: 'Clockwork Owl',
      },
    },
    {
      id: 'social_consistency_7',
      title: 'Social Consistency',
      description: 'Message or call a friend on 7 total days',
      unlocked: socialCheckInDays >= 7,
      progress: Math.min(7, socialCheckInDays),
      target: 7,
      tone: 'fuchsia',
      category: 'habits',
      rewardAvatar: {
        id: 'sunny_otter',
        name: 'Sunny Otter',
        species: 'Friendly Otter',
      },
    },
    {
      id: 'zero_skip_week',
      title: 'Zero-Skip Week',
      description: 'Finish 100% of planned regular tasks on 5 days in a Fri–Thu week',
      unlocked: weekPerfectStudyDays >= 5,
      progress: Math.min(5, weekPerfectStudyDays),
      target: 5,
      tone: 'emerald',
      category: 'mastery',
      rewardAvatar: {
        id: 'shield_badger',
        name: 'Atlas Badger',
        species: 'Steady Badger',
      },
    },
    {
      id: 'deep_focus_marathon',
      title: 'Deep Focus Marathon',
      description: 'Log 180+ completed study minutes in a single day',
      unlocked: maxMinutesInSingleDay >= 180,
      progress: Math.min(180, Math.round(maxMinutesInSingleDay)),
      target: 180,
      tone: 'amber',
      category: 'study',
      rewardAvatar: {
        id: 'solar_tiger',
        name: 'Solar Tiger',
        species: 'Focus Tiger',
      },
    },
  ];
}

export function resolveEquippedAvatar(
  achievements: Achievement[],
  selectedAvatarId: string | null
): PetAvatarReward | null {
  if (selectedAvatarId === 'default') {
    return null;
  }
  const unlocked = achievements.filter((a) => a.unlocked);
  if (unlocked.length === 0) {
    return null;
  }
  if (selectedAvatarId && selectedAvatarId !== 'auto') {
    const chosen = unlocked.find((a) => a.rewardAvatar.id === selectedAvatarId);
    if (chosen) {
      return chosen.rewardAvatar;
    }
  }
  const featured = unlocked.find((a) => Boolean(a.rewardAvatar.imageSrc));
  return (featured ?? unlocked[0]).rewardAvatar;
}
