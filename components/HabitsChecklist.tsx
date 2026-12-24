'use client';

import React from 'react';
import { Dumbbell, MessageCircle, Minus, PhoneCall, Plus, Video } from 'lucide-react';
import {
  LIMITS,
  type HabitEntry,
  type SocialConnectionsMap,
} from '@/lib/daily-tracker';

interface HabitsChecklistProps {
  physicalActivity: HabitEntry;
  reviewVideo: HabitEntry;
  socialConnections: SocialConnectionsMap;
  dayNote: string;
  onTogglePhysical: () => void;
  onChangePhysicalNote: (note: string) => void;
  onToggleVideo: () => void;
  onChangeVideoNote: (note: string) => void;
  onToggleFriendsTalked: () => void;
  onChangeFriendsCount: (count: number) => void;
  onChangeFriendsTalkedNote: (note: string) => void;
  onToggleFriendsCalled: () => void;
  onChangeFriendsCalledNote: (note: string) => void;
  onChangeDayNote: (note: string) => void;
}

export function HabitsChecklist({
  physicalActivity,
  reviewVideo,
  socialConnections,
  dayNote,
  onTogglePhysical,
  onChangePhysicalNote,
  onToggleVideo,
  onChangeVideoNote,
  onToggleFriendsTalked,
  onChangeFriendsCount,
  onChangeFriendsTalkedNote,
  onToggleFriendsCalled,
  onChangeFriendsCalledNote,
  onChangeDayNote,
}: HabitsChecklistProps) {
  const talkedEntry = socialConnections.talkedFiveFriends;
  const calledEntry = socialConnections.calledFriend;
  const friendCount = talkedEntry.count ?? (talkedEntry.completed ? 5 : 0);

  const doneCount =
    (talkedEntry.completed ? 1 : 0) +
    (calledEntry.completed ? 1 : 0) +
    (physicalActivity.completed ? 1 : 0) +
    (reviewVideo.completed ? 1 : 0);

  return (
    <section
      aria-labelledby="habits-heading"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h2
            id="habits-heading"
            className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
          >
            Connections &amp; Recharge
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Stay grounded with friends, physical movement, and your daily review video (23% of daily score).
          </p>
        </div>
        <span
          data-testid="habits-done-counter"
          className="font-mono text-xs font-medium text-blue-600 dark:text-blue-400 tabular-nums shrink-0"
        >
          {doneCount}/4 done
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Message 5+ Friends */}
        <div className="p-3.5 rounded-lg bg-slate-50/70 dark:bg-[#111629] border border-slate-100 dark:border-[#1A2036] flex flex-col justify-between gap-2.5">
          <div>
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={talkedEntry.completed}
                onChange={onToggleFriendsTalked}
                aria-label="Talk to at least 5 friends today"
                className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-sky-500 cursor-pointer shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                    <MessageCircle className="w-3.5 h-3.5 text-sky-500 shrink-0" aria-hidden="true" />
                    <span>Message 5+ friends</span>
                  </span>
                </div>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  Check in &amp; text at least 5 friends
                </span>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-2.5 py-1.5 rounded-md bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45]">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Messaged
              </span>
              <div className="inline-flex items-center gap-1 shrink-0 ml-auto">
                <button
                  type="button"
                  onClick={() => onChangeFriendsCount(Math.max(0, friendCount - 1))}
                  disabled={friendCount <= 0}
                  aria-label="Decrease friends messaged count"
                  className="w-6 h-6 inline-flex items-center justify-center rounded text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#192038] disabled:opacity-35 transition-colors"
                >
                  <Minus className="w-3 h-3" aria-hidden="true" />
                </button>
                <span
                  data-testid="friends-messaged-count"
                  className={`font-mono text-xs font-semibold tabular-nums min-w-[2rem] text-center ${
                    friendCount >= 5 || talkedEntry.completed
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {friendCount}/5
                </span>
                <button
                  type="button"
                  onClick={() => onChangeFriendsCount(Math.min(LIMITS.MAX_FRIEND_COUNT, friendCount + 1))}
                  aria-label="Increase friends messaged count"
                  className="w-6 h-6 inline-flex items-center justify-center rounded text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-500/10 transition-colors"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="friends-talk-note" className="sr-only">
              Friends messaged note
            </label>
            <input
              id="friends-talk-note"
              type="text"
              value={talkedEntry.note}
              onChange={(e) => onChangeFriendsTalkedNote(e.target.value)}
              maxLength={LIMITS.MAX_NOTE_LEN}
              placeholder="Optional note (who you texted)"
              className="w-full px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45] rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        {/* Call a Friend */}
        <div className="p-3.5 rounded-lg bg-slate-50/70 dark:bg-[#111629] border border-slate-100 dark:border-[#1A2036] flex flex-col justify-between gap-2.5">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={calledEntry.completed}
              onChange={onToggleFriendsCalled}
              aria-label="Called a friend today"
              className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-indigo-500 cursor-pointer shrink-0"
            />
            <div className="flex-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                <PhoneCall className="w-3.5 h-3.5 text-indigo-500 shrink-0" aria-hidden="true" />
                <span>Call a friend</span>
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Have a real voice call to recharge
              </span>
            </div>
          </label>
          <div>
            <label htmlFor="friends-call-note" className="sr-only">
              Friend call note
            </label>
            <input
              id="friends-call-note"
              type="text"
              value={calledEntry.note}
              onChange={(e) => onChangeFriendsCalledNote(e.target.value)}
              maxLength={LIMITS.MAX_NOTE_LEN}
              placeholder="Optional note (e.g., 15m call with Karim)"
              className="w-full px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45] rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        {/* Physical Activity */}
        <div className="p-3.5 rounded-lg bg-slate-50/70 dark:bg-[#111629] border border-slate-100 dark:border-[#1A2036] flex flex-col justify-between gap-2.5">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={physicalActivity.completed}
              onChange={onTogglePhysical}
              aria-label="Did physical activity today"
              className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-blue-500 cursor-pointer shrink-0"
            />
            <div className="flex-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                <Dumbbell className="w-3.5 h-3.5 text-blue-500 shrink-0" aria-hidden="true" />
                <span>Physical activity</span>
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Exercise, walk, stretch, or train
              </span>
            </div>
          </label>
          <div>
            <label htmlFor="physical-note" className="sr-only">
              Physical activity note
            </label>
            <input
              id="physical-note"
              type="text"
              value={physicalActivity.note}
              onChange={(e) => onChangePhysicalNote(e.target.value)}
              maxLength={LIMITS.MAX_NOTE_LEN}
              placeholder="Optional note (e.g., 30 min run)"
              className="w-full px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45] rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        {/* Review Video */}
        <div className="p-3.5 rounded-lg bg-slate-50/70 dark:bg-[#111629] border border-slate-100 dark:border-[#1A2036] flex flex-col justify-between gap-2.5">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={reviewVideo.completed}
              onChange={onToggleVideo}
              aria-label="Recorded daily review video"
              className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-blue-500 cursor-pointer shrink-0"
            />
            <div className="flex-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                <Video className="w-3.5 h-3.5 text-violet-500 shrink-0" aria-hidden="true" />
                <span>Daily review video</span>
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Record or review your daily recap
              </span>
            </div>
          </label>
          <div>
            <label htmlFor="video-note" className="sr-only">
              Daily review video note
            </label>
            <input
              id="video-note"
              type="text"
              value={reviewVideo.note}
              onChange={(e) => onChangeVideoNote(e.target.value)}
              maxLength={LIMITS.MAX_NOTE_LEN}
              placeholder="Optional note (e.g., 3-min recap)"
              className="w-full px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45] rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>
      </div>

      {/* Daily Reflection Note */}
      <div className="p-3.5 rounded-lg bg-slate-50/70 dark:bg-[#111629] border border-slate-100 dark:border-[#1A2036]">
        <div className="flex items-center justify-between">
          <label
            htmlFor="daily-reflection-note"
            className="block text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100"
          >
            End-of-day note
          </label>
          <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
            {dayNote.length}/{LIMITS.MAX_DAY_NOTE_LEN}
          </span>
        </div>
        <textarea
          id="daily-reflection-note"
          dir="auto"
          rows={2}
          value={dayNote}
          onChange={(e) => onChangeDayNote(e.target.value)}
          maxLength={LIMITS.MAX_DAY_NOTE_LEN}
          placeholder="Capture a quick win, how your friend catch-up went, or reminder for tomorrow..."
          className="mt-2 w-full px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-[#242B45] rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500 resize-y"
        />
      </div>
    </section>
  );
}
