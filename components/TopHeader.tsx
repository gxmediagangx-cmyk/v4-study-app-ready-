'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { BarChart3, BookOpen, CalendarDays, Cloud, Menu, PanelLeftOpen, Search, X } from 'lucide-react';
import {
  normalizeSubject,
  type DailyRecord,
  type PetAvatarReward,
  type StudyTask,
} from '@/lib/daily-tracker';
import { PetAvatar } from './PetAvatar';
import { PWAInstallButton } from './PWAControls';
import { ThemePickerPopover, ThemeToggle } from './ThemeToggle';
import type { ActiveTab } from './SidebarNav';

interface TopHeaderProps {
  tasks: StudyTask[];
  records: DailyRecord[];
  user: User | null;
  authLoading: boolean;
  equippedAvatar: PetAvatarReward | null;
  userInitial: string;
  unlockedPetsCount: number;
  totalPetsCount: number;
  onOpenMobileNav: () => void;
  desktopSidebarCollapsed?: boolean;
  onOpenDesktopSidebar?: () => void;
  onSelectTab: (tab: ActiveTab) => void;
  onSignIn: () => void;
}

export function TopHeader({
  tasks,
  records,
  user,
  authLoading,
  equippedAvatar,
  userInitial,
  unlockedPetsCount,
  totalPetsCount,
  onOpenMobileNav,
  desktopSidebarCollapsed = false,
  onOpenDesktopSidebar,
  onSelectTab,
  onSignIn,
}: TopHeaderProps) {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setFocused(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { matchingTasks: [], matchingRecords: [] };

    const matchingTasks = tasks
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          normalizeSubject(t.subject).toLowerCase().includes(q) ||
          (t.subtasks ?? []).some((s) => s.title.toLowerCase().includes(q))
      )
      .slice(0, 5);

    const matchingRecords = records
      .filter(
        (r) =>
          r.dayLabel.toLowerCase().includes(q) ||
          r.dateKey.includes(q) ||
          r.dayNote.toLowerCase().includes(q)
      )
      .slice(-4)
      .reverse();

    return { matchingTasks, matchingRecords };
  }, [query, tasks, records]);

  const showDropdown = focused && query.trim().length > 0;
  const hasMatches =
    searchResults.matchingTasks.length > 0 || searchResults.matchingRecords.length > 0;

  return (
    <header className="relative z-30 h-16 border-b border-slate-200 dark:border-[#1A2036] bg-white/90 dark:bg-[#0B0F1B]/90 backdrop-blur px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0">
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-[#1E243B] bg-white dark:bg-[#111629] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#171D35] shrink-0"
        >
          <Menu className="w-4 h-4" />
        </button>

        {desktopSidebarCollapsed && onOpenDesktopSidebar && (
          <button
            type="button"
            onClick={onOpenDesktopSidebar}
            aria-label="Open side menu"
            title="Open side menu"
            className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-[#1E243B] bg-white dark:bg-[#111629] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#171D35] shrink-0 transition-colors"
          >
            <PanelLeftOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Menu</span>
          </button>
        )}

        {/* Working Global Search */}
        <div ref={wrapperRef} className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="global-workspace-search" className="sr-only">
            Search tasks, subjects, or records
          </label>
          <input
            ref={inputRef}
            id="global-workspace-search"
            type="search"
            value={query}
            onFocus={() => setFocused(true)}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks or days..."
            className="w-full pl-9 pr-14 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#111629] border border-slate-200 dark:border-[#1E243B] rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-slate-400 dark:text-slate-500 bg-white dark:bg-[#171D34] border border-slate-200 dark:border-[#242B45] rounded absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
              Ctrl K
            </kbd>
          )}

          {showDropdown && (
            <div className="absolute left-0 right-0 mt-1.5 z-40 rounded-xl bg-white dark:bg-[#0E1322] border border-slate-200 dark:border-[#242B45] shadow-xl p-2 space-y-1">
              {!hasMatches ? (
                <p className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                  No tasks or archived days match &ldquo;{query}&rdquo;.
                </p>
              ) : (
                <>
                  {searchResults.matchingTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        onSelectTab('study');
                        setFocused(false);
                        setQuery('');
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-xs hover:bg-slate-100 dark:hover:bg-[#171D34] transition-colors"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <BookOpen className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                        <span className="truncate text-slate-900 dark:text-slate-100 font-medium">
                          {t.title}
                        </span>
                      </span>
                      <span className="text-[11px] text-violet-600 dark:text-violet-400 shrink-0">
                        {normalizeSubject(t.subject)}
                      </span>
                    </button>
                  ))}
                  {searchResults.matchingRecords.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        onSelectTab('history');
                        setFocused(false);
                        setQuery('');
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-xs hover:bg-slate-100 dark:hover:bg-[#171D34] transition-colors"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <CalendarDays className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className="truncate text-slate-900 dark:text-slate-100 font-medium">
                          {r.dayLabel}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 shrink-0">
                        {r.overallScore}%
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right Utility Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onSelectTab('progress')}
          aria-label="Open insights analytics"
          title="Open Insights"
          className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-[#1E243B] bg-white dark:bg-[#111629] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#171D35] transition-colors"
        >
          <BarChart3 className="w-4 h-4" aria-hidden="true" />
        </button>

        <ThemeToggle compact />
        <ThemePickerPopover />
        <PWAInstallButton />

        <button
          type="button"
          onClick={() => onSelectTab('achievements')}
          aria-label="Open pet profile pictures and achievements"
          title={
            equippedAvatar
              ? `Equipped: ${equippedAvatar.name} · Click to switch pets`
              : `Pets unlocked: ${unlockedPetsCount}/${totalPetsCount}`
          }
          className="inline-flex items-center gap-2 pl-1 pr-1 sm:pr-2.5 py-1 rounded-full border border-slate-200 dark:border-[#242B45] bg-white dark:bg-[#111629] hover:border-violet-500/60 transition-colors shrink-0"
        >
          <PetAvatar
            avatar={equippedAvatar}
            fallbackInitial={userInitial}
            size="xs"
            equipped={Boolean(equippedAvatar)}
          />
          <span className="hidden md:inline text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
            {equippedAvatar ? equippedAvatar.name.split(' ')[0] : `${unlockedPetsCount}/${totalPetsCount} Pets`}
          </span>
        </button>

        {!authLoading && !user && (
          <button
            type="button"
            onClick={onSignIn}
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Sign in</span>
          </button>
        )}
      </div>
    </header>
  );
}
