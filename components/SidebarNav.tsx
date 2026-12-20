'use client';

import React, { useEffect } from 'react';
import Image from 'next/image';
import type { User } from 'firebase/auth';
import {
  Award,
  BarChart3,
  BookOpen,
  Bot,
  CalendarDays,
  Cloud,
  History,
  Layers,
  LayoutGrid,
  LogOut,
  MessageCircleQuestion,
  Moon,
  NotebookPen,
  PanelLeftClose,
  Settings,
  Timer,
  X,
} from 'lucide-react';
import type { PetAvatarReward } from '@/lib/daily-tracker';
import { PetAvatar } from './PetAvatar';

export type ActiveTab =
  | 'dashboard'
  | 'study'
  | 'backlog'
  | 'focus'
  | 'questions'
  | 'mistakes'
  | 'mistake-coach'
  | 'prayers'
  | 'progress'
  | 'history'
  | 'logs'
  | 'achievements'
  | 'settings';

interface SidebarNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  overallScore: number;
  user: User | null;
  authLoading: boolean;
  equippedAvatar: PetAvatarReward | null;
  unlockedPetsCount: number;
  totalPetsCount: number;
  onSignIn: () => void;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  desktopCollapsed?: boolean;
  onToggleDesktopCollapse?: () => void;
}

const NAV_ITEMS: { id: ActiveTab; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutGrid },
  { id: 'study', label: 'Study Plan', Icon: BookOpen },
  { id: 'backlog', label: 'Backlog', Icon: Layers },
  { id: 'focus', label: 'Stopwatch', Icon: Timer },
  { id: 'questions', label: 'Questions', Icon: MessageCircleQuestion },
  { id: 'mistakes', label: 'Mistakes Review', Icon: NotebookPen },
  { id: 'mistake-coach', label: 'Mistake Coach', Icon: Bot },
  { id: 'prayers', label: 'Prayers & Habits', Icon: Moon },
  { id: 'progress', label: 'Insights', Icon: BarChart3 },
  { id: 'history', label: 'Schedule', Icon: CalendarDays },
  { id: 'logs', label: 'Daily Logs', Icon: History },
  { id: 'achievements', label: 'Achievements', Icon: Award },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

export function SidebarNav({
  activeTab,
  onSelectTab,
  overallScore,
  user,
  authLoading,
  equippedAvatar,
  unlockedPetsCount,
  totalPetsCount,
  onSignIn,
  onSignOut,
  mobileOpen,
  onCloseMobile,
  desktopCollapsed = false,
  onToggleDesktopCollapse,
}: SidebarNavProps) {
  const ringRadius = 18;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - overallScore / 100);

  const userInitial = (user?.displayName?.[0] || user?.email?.[0] || 'R').toUpperCase();

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleSelect = (tab: ActiveTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between bg-white dark:bg-[#0B0F1B] border-r border-slate-200 dark:border-[#1A2036] p-4 w-64">
      <div>
        {/* Brand Row */}
        <div className="flex items-center justify-between gap-2 px-1 py-1 mb-5">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              handleSelect('dashboard');
            }}
            aria-label="Ruvo home"
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white group shrink-0"
          >
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#01000C] border border-[#1E243B] group-hover:border-violet-500/60 overflow-hidden p-0.5 transition-colors shrink-0">
              <Image
                src="/assets/aistudio/image_505dce8c.png"
                alt="Ruvo app logo"
                width={32}
                height={32}
                referrerPolicy="no-referrer"
                priority
                className="w-full h-full object-contain"
              />
            </span>
            <span className="tracking-widest uppercase text-base font-bold">Ruvo</span>
          </a>

          {onToggleDesktopCollapse && (
            <button
              type="button"
              onClick={onToggleDesktopCollapse}
              aria-label="Close side menu"
              title="Close side menu"
              className="hidden lg:inline-flex p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#13192D] rounded-lg transition-colors shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-md shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary navigation" className="space-y-1">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelect(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                  isActive
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#13192D]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-current' : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Daily Cycle Widget */}
        <div className="mt-6 p-3.5 rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#1E243B]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Daily Cycle</p>
          <div className="mt-3 flex items-center gap-3">
            <div className="relative w-11 h-11 shrink-0 flex items-center justify-center">
              <svg className="w-11 h-11 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
                <circle
                  cx="22"
                  cy="22"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="4"
                  className="stroke-slate-200 dark:stroke-[#1B2138]"
                />
                <circle
                  cx="22"
                  cy="22"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="stroke-violet-500 transition-[stroke-dashoffset] duration-300"
                />
              </svg>
              <span className="absolute font-mono text-[10px] font-semibold text-slate-900 dark:text-white tabular-nums">
                {overallScore}%
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">Manual</p>
              <p className="mt-0.5 text-[11px] text-emerald-600 dark:text-emerald-400 leading-tight">
                {user ? 'Data saved on Firebase' : 'Saved on this device'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom User & Pet Profile Block */}
      <div className="pt-4 mt-4 border-t border-slate-200 dark:border-[#1A2036] space-y-2.5">
        {authLoading ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 px-2">Checking session...</p>
        ) : user ? (
          <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#1E243B]">
            <button
              type="button"
              onClick={() => handleSelect('achievements')}
              title="Switch unlocked pet profile pic"
              className="flex items-center gap-2.5 min-w-0 text-left group"
            >
              <PetAvatar
                avatar={equippedAvatar}
                fallbackInitial={userInitial}
                size="sm"
                equipped={Boolean(equippedAvatar)}
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate group-hover:text-violet-600 dark:group-hover:text-violet-300 transition-colors">
                  {user.displayName || 'Ruvo User'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {equippedAvatar
                    ? `${equippedAvatar.name} · ${unlockedPetsCount}/${totalPetsCount}`
                    : user.email || 'Synced'}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#1B223B] rounded-md shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => handleSelect('achievements')}
              className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#1E243B] hover:border-violet-500/50 transition-colors text-left"
            >
              <PetAvatar
                avatar={equippedAvatar}
                fallbackInitial={userInitial}
                size="sm"
                equipped={Boolean(equippedAvatar)}
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {equippedAvatar ? equippedAvatar.name : 'Ruvo Explorer'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {unlockedPetsCount}/{totalPetsCount} pets unlocked
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={onSignIn}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl transition-colors"
            >
              <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Sign in to Sync</span>
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Permanent / Collapsible Sidebar */}
      {!desktopCollapsed && (
        <aside className="hidden lg:block shrink-0 w-64">{sidebarContent}</aside>
      )}

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation drawer"
        >
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
