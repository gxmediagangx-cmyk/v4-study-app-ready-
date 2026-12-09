'use client';

import React from 'react';
import { CalendarDays, Check, Moon, Sun, Sunrise, Sunset } from 'lucide-react';
import { PRAYER_LIST, type PrayerKey, type PrayersMap } from '@/lib/daily-tracker';

interface PrayerChecklistProps {
  prayers: PrayersMap;
  onTogglePrayer: (key: PrayerKey) => void;
  onViewSchedule?: () => void;
}

function getPrayerIcon(key: PrayerKey) {
  switch (key) {
    case 'fajr':
      return Sunrise;
    case 'dhuhr':
      return Sun;
    case 'asr':
      return Sun;
    case 'maghrib':
      return Sunset;
    case 'isha':
      return Moon;
  }
}

export function PrayerChecklist({
  prayers,
  onTogglePrayer,
  onViewSchedule,
}: PrayerChecklistProps) {
  const completedCount = PRAYER_LIST.reduce(
    (acc, p) => (prayers[p.key] ? acc + 1 : acc),
    0
  );
  const nextPrayerKey = PRAYER_LIST.find((p) => !prayers[p.key])?.key;

  return (
    <section
      aria-labelledby="prayers-heading"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 flex flex-col justify-between"
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2
            id="prayers-heading"
            className="font-display text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100 whitespace-nowrap"
          >
            Today&apos;s Prayers
          </h2>
          <span
            className={`font-mono text-xs font-medium tabular-nums shrink-0 whitespace-nowrap ${
              completedCount === 5
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-violet-600 dark:text-violet-400'
            }`}
          >
            {completedCount} of 5 completed
          </span>
        </div>

        <ul className="mt-4 divide-y divide-slate-100 dark:divide-[#1A2036]" aria-label="Five daily prayers">
          {PRAYER_LIST.map((prayer) => {
            const checked = Boolean(prayers[prayer.key]);
            const isNext = !checked && prayer.key === nextPrayerKey;
            const Icon = getPrayerIcon(prayer.key);

            return (
              <li key={prayer.key}>
                <label
                  className={`flex items-center justify-between gap-3 py-3 px-2.5 -mx-2.5 rounded-lg cursor-pointer transition-colors ${
                    checked
                      ? 'bg-emerald-500/8 dark:bg-emerald-500/10'
                      : isNext
                      ? 'bg-violet-500/8 dark:bg-violet-500/10'
                      : 'hover:bg-slate-50 dark:hover:bg-[#13182B]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onTogglePrayer(prayer.key)}
                      aria-label={`${prayer.name} prayer`}
                      className="sr-only"
                    />
                    <span
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : isNext
                          ? 'border-violet-500 bg-violet-500/10'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                      aria-hidden="true"
                    >
                      {checked && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>

                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                        checked
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-slate-100 dark:bg-[#171D34] text-slate-500 dark:text-slate-400'
                      }`}
                      aria-hidden="true"
                    >
                      <Icon className="w-4 h-4" />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-medium ${
                            checked
                              ? 'text-emerald-900 dark:text-emerald-200'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {prayer.name}
                        </span>
                        {isNext && (
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">
                            Next
                          </span>
                        )}
                      </div>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        {prayer.subtitle}
                      </span>
                    </div>
                  </div>

                  <span
                    lang="ar"
                    dir="rtl"
                    className={`text-base font-medium shrink-0 ${
                      checked
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {prayer.arabic}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>

      {onViewSchedule && (
        <button
          type="button"
          onClick={onViewSchedule}
          className="mt-4 w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#13182B] hover:bg-slate-100 dark:hover:bg-[#1A213A] border border-slate-200 dark:border-[#242B45] rounded-lg transition-colors"
        >
          <CalendarDays className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
          <span>Open Prayers &amp; Habits View</span>
        </button>
      )}
    </section>
  );
}
