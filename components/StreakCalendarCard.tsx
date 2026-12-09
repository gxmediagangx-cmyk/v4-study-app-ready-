'use client';

import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Crown, Flame } from 'lucide-react';
import { computeRecordStudyProgressPct, type DailyRecord } from '@/lib/daily-tracker';

interface StreakCalendarCardProps {
  currentStreak: number;
  longestStreak: number;
  todayDateKey: string;
  bestDay: DailyRecord | null;
  records: DailyRecord[];
}

function parseMonthYear(dateKey: string): { year: number; month: number } {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(dateKey);
  if (!match) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]) - 1,
  };
}

export function StreakCalendarCard({
  currentStreak,
  longestStreak,
  todayDateKey,
  bestDay,
  records,
}: StreakCalendarCardProps) {
  const initialMonth = useMemo(() => parseMonthYear(todayDateKey), [todayDateKey]);
  const [viewYear, setViewYear] = useState(initialMonth.year);
  const [viewMonth, setViewMonth] = useState(initialMonth.month);
  const [selectedRecord, setSelectedRecord] = useState<DailyRecord | null>(null);

  const recordsByDate = useMemo(() => {
    const map = new Map<string, DailyRecord>();
    for (const r of records) {
      const prev = map.get(r.dateKey);
      if (!prev || r.archivedAtMs > prev.archivedAtMs) {
        map.set(r.dateKey, r);
      }
    }
    return map;
  }, [records]);

  const monthLabel = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  }, [viewYear, viewMonth]);

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: ({ day: number; dateKey: string } | null)[] = [];
    for (let i = 0; i < firstDayWeekday; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(viewMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ day: d, dateKey: `${viewYear}-${mm}-${dd}` });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <section
      aria-label="Current streak and calendar"
      className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 flex flex-col justify-between"
    >
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
        {/* Left: Current Streak */}
        <div className="sm:col-span-5 flex flex-col justify-between gap-4 sm:border-r border-slate-100 dark:border-[#1A2036] sm:pr-4">
          <p className="font-display text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100">
            Current Streak
          </p>

          <div className="flex items-center gap-3.5">
            <div className="w-16 h-16 rounded-full border-4 border-violet-500/30 bg-violet-500/10 flex items-center justify-center shrink-0">
              <Flame className="w-7 h-7 text-violet-600 dark:text-violet-400" aria-hidden="true" />
            </div>
            <div>
              <p className="font-mono text-3xl font-bold text-slate-900 dark:text-white tabular-nums leading-none">
                {currentStreak}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                {currentStreak === 1 ? 'Day' : 'Days'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Current prayer streak
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
            <span>
              Longest streak:{' '}
              <strong className="font-mono text-slate-900 dark:text-white tabular-nums">
                {longestStreak} {longestStreak === 1 ? 'day' : 'days'}
              </strong>
            </span>
          </div>
        </div>

        {/* Right: Calendar Month Grid */}
        <div className="sm:col-span-7">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="font-display text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100">
              Calendar
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 mr-1">
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#191F34] transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next month"
                className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#191F34] transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-slate-400 dark:text-slate-500 mb-1">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
              <span key={`${d}-${i}`}>{d}</span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty-${idx}`} className="h-7" />;
              }
              const isToday = cell.dateKey === todayDateKey;
              const isBestDay = bestDay?.dateKey === cell.dateKey;
              const rec = recordsByDate.get(cell.dateKey);

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedRecord(rec ?? null)}
                  title={
                    rec
                      ? `${rec.dayLabel}: ${rec.overallScore}% (${computeRecordStudyProgressPct(rec)}% study · ${rec.studyCompleted}/${rec.studyTotal} full, ${rec.prayersCompleted}/5 prayers)`
                      : isToday
                      ? 'Today (active cycle)'
                      : cell.dateKey
                  }
                  className={`h-7 w-7 mx-auto rounded-full font-mono text-[11px] tabular-nums flex items-center justify-center transition-colors ${
                    isToday
                      ? 'bg-violet-600 text-white font-semibold shadow-sm shadow-violet-600/40'
                      : isBestDay
                      ? 'border border-emerald-500 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 font-semibold'
                      : rec
                      ? 'bg-slate-100 dark:bg-[#181E34] text-slate-800 dark:text-slate-200 hover:bg-violet-500/20'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#14192B]'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
                Best Day
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-violet-500" aria-hidden="true" />
                Today
              </span>
            </div>
            {selectedRecord && (
              <span className="font-mono text-slate-700 dark:text-slate-200 tabular-nums">
                {selectedRecord.dayLabel}: {selectedRecord.overallScore}%
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
