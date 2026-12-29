'use client';

import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Cloud, HardDrive, LogOut, Sparkles, Trash2 } from 'lucide-react';
import {
  DEFAULT_SLEEP_GOAL_MINUTES,
  type DailyMissionHistoryEntry,
  type DailyRecord,
  type DailyState,
  type OtherStuffItem,
  type StopwatchLogEntry,
  type StudyTemplate,
  type TrendAnalysis,
} from '@/lib/daily-tracker';
import type { CodexStorageProbe } from '@/hooks/useCodexBridge';
import {
  formatStorageBytes,
  getLocalStorageUsageReport,
  type LocalCodexPairing,
  type LocalStorageUsageReport,
} from '@/lib/local-storage';
import { CodexConnectCard } from './CodexConnectCard';
import { SettingsGuidelinesCard } from './FeatureGuideTip';
import { FocusTimeInsightsCard } from './FocusTimeInsightsCard';
import { MissionsInsightsCard } from './MissionsInsightsCard';
import { ProgressChart } from './ProgressChart';
import { PWAInstallButton } from './PWAControls';
import { SleepInsightsCard } from './SleepInsightsCard';
import { SocialConnectionsInsightsCard } from './SocialConnectionsInsightsCard';
import { TemplatesManagerPanel } from './TemplateBoardModal';
import { ThemeStudioPanel, ThemeToggle, TypographyControlsPanel } from './ThemeToggle';

export type InsightsSectionId = 'overview' | 'friends' | 'missions' | 'sleep';

interface WorkspaceProgressViewProps {
  trend: TrendAnalysis;
  records: DailyRecord[];
  dailyState: DailyState;
  otherStuff?: OtherStuffItem[];
  missionHistory?: DailyMissionHistoryEntry[];
  stopwatchLogs?: StopwatchLogEntry[];
  sleepGoalMinutes?: number;
  onChangeSleepGoalMinutes?: (minutes: number) => void;
  requestedSection?: InsightsSectionId;
  requestedSectionNonce?: number;
}

export function WorkspaceProgressView({
  trend,
  records,
  dailyState,
  otherStuff = [],
  missionHistory = [],
  stopwatchLogs = [],
  sleepGoalMinutes = DEFAULT_SLEEP_GOAL_MINUTES,
  onChangeSleepGoalMinutes,
  requestedSection,
  requestedSectionNonce = 0,
}: WorkspaceProgressViewProps) {
  const [insightsSection, setInsightsSection] = useState<InsightsSectionId>(
    requestedSection ?? 'overview'
  );
  const [appliedNonce, setAppliedNonce] = useState<number>(requestedSectionNonce);

  if (requestedSection && requestedSectionNonce > 0 && requestedSectionNonce !== appliedNonce) {
    setAppliedNonce(requestedSectionNonce);
    setInsightsSection(requestedSection);
  }

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Insights sections"
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={insightsSection === 'overview'}
          onClick={() => setInsightsSection('overview')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            insightsSection === 'overview'
              ? 'bg-violet-500 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#151B30]'
          }`}
        >
          Overview &amp; Study
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={insightsSection === 'sleep'}
          onClick={() => setInsightsSection('sleep')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            insightsSection === 'sleep'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#151B30]'
          }`}
        >
          Sleep
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={insightsSection === 'friends'}
          onClick={() => setInsightsSection('friends')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            insightsSection === 'friends'
              ? 'bg-violet-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#151B30]'
          }`}
        >
          Friends Connections
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={insightsSection === 'missions'}
          onClick={() => setInsightsSection('missions')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            insightsSection === 'missions'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#151B30]'
          }`}
        >
          Daily Missions
        </button>
      </div>

      {insightsSection === 'sleep' ? (
        <SleepInsightsCard
          records={records}
          dailyState={dailyState}
          sleepGoalMinutes={sleepGoalMinutes}
          onChangeSleepGoalMinutes={onChangeSleepGoalMinutes ?? (() => {})}
        />
      ) : insightsSection === 'missions' ? (
        <MissionsInsightsCard
          items={otherStuff}
          history={missionHistory}
          todayDateKey={dailyState.dateKey}
        />
      ) : insightsSection === 'friends' ? (
        <SocialConnectionsInsightsCard records={records} dailyState={dailyState} />
      ) : (
        <>
          <section aria-label="Long-term averages" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Days Recorded
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {trend.totalDays}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Archived daily cycles
              </p>
            </div>
            <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Average Score
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-violet-600 dark:text-violet-400 tabular-nums">
                {trend.averageScore}%
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{trend.trendLabel}</p>
            </div>
            <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Prayers Average
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {trend.averagePrayers}/5
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {trend.currentPrayerStreak}d current · {trend.longestPrayerStreak}d best
              </p>
            </div>
            <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Study Completion
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {trend.averageStudyRate}%
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {trend.subtasks.total > 0
                  ? `Subtasks: ${trend.subtasks.completed} done · ${trend.subtasks.skipped} skipped`
                  : 'Planned tasks completed'}
              </p>
            </div>
          </section>

          <FocusTimeInsightsCard
            records={records}
            dailyState={dailyState}
            stopwatchLogs={stopwatchLogs}
          />

          <ProgressChart records={records} todayState={dailyState} />

          <div className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 text-sm text-slate-600 dark:text-slate-400">
            <h3 className="font-display font-semibold text-slate-900 dark:text-white">
              How your daily score is calculated
            </h3>
            <p className="mt-1.5 leading-relaxed">
              <strong>75% Core Focus:</strong> <strong>55% Study Plan</strong> +{' '}
              <strong>20% Five Prayers</strong> (4% per prayer).{' '}
              <strong>25% Sleep, Connections &amp; Recharge:</strong>{' '}
              <strong>5% Wake-Up Window</strong> (waking between 5:00 AM and 7:00 AM),{' '}
              <strong>8% Friends</strong> (4% messaging 5+ friends + 4% calling a friend),{' '}
              <strong>6% Physical Activity</strong>, and <strong>6% Daily Review Video</strong>.
              Optional time targets give +10% on time and up to +15% maximum when completed early
              (or -3% when finished late to encourage working faster), while Bonus tasks and Bonus
              subtasks add extra lift on top of your base plan without penalizing you if skipped.
              Daily Missions (Other Stuff) are tracked separately and never affect this score.
              Archived historical records keep their original saved scores.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

interface WorkspaceSettingsViewProps {
  user: User | null;
  syncError?: string | null;
  onRetrySync?: () => void;
  templates: StudyTemplate[];
  codexPairing: LocalCodexPairing | null;
  codexSyncing: boolean;
  codexStatusError?: string | null;
  codexStorage?: CodexStorageProbe | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenCalendar: () => void;
  onSaveTemplate: (payload: {
    id?: string;
    name: string;
    subject: string;
    steps: string[];
    stepPlannedMinutes?: number[];
  }) => Promise<void> | void;
  onDeleteTemplate: (templateId: string) => Promise<void> | void;
  onGenerateCodexPairing: () => Promise<void>;
  onSyncCodexNow: () => Promise<void>;
  onRevokeCodexPairing: () => Promise<void>;
  autoLoadScheduledBacklog?: boolean;
  unlinkBacklogOnTaskDelete?: boolean;
  onToggleAutoLoadBacklog?: () => void;
  onToggleUnlinkBacklogOnDelete?: () => void;
  onClearSyncedLocalData?: () => void;
}

export function WorkspaceSettingsView({
  user,
  syncError,
  onRetrySync,
  templates,
  codexPairing,
  codexSyncing,
  codexStatusError,
  codexStorage,
  onSignIn,
  onSignOut,
  onOpenCalendar,
  onSaveTemplate,
  onDeleteTemplate,
  onGenerateCodexPairing,
  onSyncCodexNow,
  onRevokeCodexPairing,
  autoLoadScheduledBacklog = true,
  unlinkBacklogOnTaskDelete = true,
  onToggleAutoLoadBacklog,
  onToggleUnlinkBacklogOnDelete,
  onClearSyncedLocalData,
}: WorkspaceSettingsViewProps) {
  const [storageReport, setStorageReport] = useState<LocalStorageUsageReport | null>(null);
  const [confirmClearLocal, setConfirmClearLocal] = useState(false);

  const refreshStorageReport = () => {
    setStorageReport(getLocalStorageUsageReport());
  };

  useEffect(() => {
    setStorageReport(getLocalStorageUsageReport());
  }, [syncError, user]);

  const canClearSyncedLocal = Boolean(
    user &&
      user.emailVerified &&
      !syncError &&
      onClearSyncedLocalData &&
      storageReport &&
      storageReport.syncedCopyBytes > 0
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <section className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-4">
        <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100">
          Cloud Sync &amp; Account
        </h2>
        {user ? (
          <div className="space-y-3">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45]">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {user.displayName || 'Ruvo User'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
              {syncError ? (
                <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
                  Local-first mode active ({syncError})
                </p>
              ) : !user.emailVerified ? (
                <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
                  Email verification required before Firebase sync
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                  Connected to Firebase Firestore
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {syncError && onRetrySync && (
                <button
                  type="button"
                  onClick={onRetrySync}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 rounded-lg transition-colors"
                >
                  Retry Firebase Sync
                </button>
              )}
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#161C33] hover:bg-slate-200 dark:hover:bg-[#1E2644] rounded-lg transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Currently running offline on this device. Sign in with Google to sync your daily
              checklist and archived records to Firebase.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors"
            >
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign in to Sync</span>
            </button>
          </div>
        )}
      </section>

      <section className="bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-emerald-500" aria-hidden="true" />
            <span>Local Offline Storage</span>
          </h2>
          <button
            type="button"
            onClick={refreshStorageReport}
            className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
          >
            Refresh
          </button>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Edits save locally first so offline changes always take priority. Once synced to
          Firebase, temporary local copies are automatically removed.
        </p>

        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Estimated local size
            </span>
            <span className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
              {storageReport ? formatStorageBytes(storageReport.totalBytes) : '—'}{' '}
              <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                / ~5 MB
              </span>
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#1E2644] overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${Math.min(100, Math.max(storageReport && storageReport.totalBytes > 0 ? 2 : 0, storageReport?.percentOfQuota ?? 0))}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Synced copies:{' '}
              <strong className="text-slate-700 dark:text-slate-200 tabular-nums">
                {storageReport ? formatStorageBytes(storageReport.syncedCopyBytes) : '0 B'}
              </strong>
            </span>
            <span>
              Settings &amp; prefs:{' '}
              <strong className="text-slate-700 dark:text-slate-200 tabular-nums">
                {storageReport ? formatStorageBytes(storageReport.preferenceBytes) : '0 B'}
              </strong>
            </span>
          </div>
          {storageReport && storageReport.categories.length > 0 && (
            <div className="pt-2 border-t border-slate-200/70 dark:border-[#242B45] flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
              {storageReport.categories.map((cat) => (
                <span key={cat.id} className="tabular-nums">
                  {cat.label}: {formatStorageBytes(cat.bytes)}
                </span>
              ))}
            </div>
          )}
        </div>

        {confirmClearLocal ? (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 space-y-2.5">
            <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
              Delete cached local data copies from this device? Your synced data stays safe on
              Firebase and remains open in the app.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearSyncedLocalData?.();
                  setConfirmClearLocal(false);
                  refreshStorageReport();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 rounded-md transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Confirm Delete</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearLocal(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-200/70 dark:bg-[#1E2644] hover:bg-slate-200 dark:hover:bg-[#283258] rounded-md transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={!canClearSyncedLocal}
              onClick={() => setConfirmClearLocal(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-[#161C33] hover:bg-slate-200 dark:hover:bg-[#1E2644] border-slate-200 dark:border-[#242B45]"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Synced Local Data</span>
            </button>
            {!user || !user.emailVerified ? (
              <span className="text-[11px] text-amber-600 dark:text-amber-400">
                Sign in first to protect offline edits
              </span>
            ) : syncError ? (
              <span className="text-[11px] text-amber-600 dark:text-amber-400">
                Locked while sync has pending errors
              </span>
            ) : storageReport && storageReport.syncedCopyBytes === 0 ? (
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                Clean — all data migrated to Firebase
              </span>
            ) : null}
          </div>
        )}
      </section>

      <section className="lg:col-span-2 bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100">
            Themes, Colors, Font &amp; App Install
          </h2>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <PWAInstallButton />
          </div>
        </div>

        <TypographyControlsPanel />

        <ThemeStudioPanel />

        <div className="p-3.5 rounded-lg bg-violet-500/5 border border-violet-500/20 text-xs text-slate-600 dark:text-slate-300 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-violet-500 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">
                Weekly &amp; Monthly Priority Calendar Active
              </p>
              <p className="mt-0.5 text-slate-500 dark:text-slate-400 leading-relaxed">
                Schedule repeating weekly lessons or specific dates, expand any day full screen, and
                send items to Today&apos;s Study Plan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenCalendar}
            className="px-2.5 py-1.5 text-[11px] font-semibold text-violet-600 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 rounded-md whitespace-nowrap shrink-0"
          >
            Open Calendar
          </button>
        </div>
      </section>

      <section
        id="settings-subtask-templates"
        aria-labelledby="settings-subtask-templates-heading"
        className="lg:col-span-2 bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-4"
      >
        <div className="space-y-1">
          <h2
            id="settings-subtask-templates-heading"
            className="font-display text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
          >
            Custom Subtask Templates
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Save multiple reusable custom subtask sets per subject (for example, Arabic Set 1,
            Arabic Set 2, or Chemistry sets). When picking a set inside any main task, its steps
            append after any subtasks you already wrote.
          </p>
        </div>
        <TemplatesManagerPanel
          templates={templates}
          onSaveTemplate={onSaveTemplate}
          onDeleteTemplate={onDeleteTemplate}
        />
      </section>

      {onToggleAutoLoadBacklog && onToggleUnlinkBacklogOnDelete && (
        <section
          id="settings-backlog-preferences"
          aria-labelledby="settings-backlog-preferences-heading"
          className="lg:col-span-2 bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-4"
        >
          <div className="space-y-1">
            <h2
              id="settings-backlog-preferences-heading"
              className="font-display text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
            >
              Backlog &amp; Study Plan Linking
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Control how scheduled Backlog jobs connect to your daily Study Plan. Synced to your
              Firebase account across phone, tablet, and computer (with instant offline fallback).
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-[#1A2036]">
            <div className="flex items-start justify-between gap-4 py-3 first:pt-0">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Auto-load scheduled Backlog jobs
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Automatically add Backlog jobs scheduled for today&apos;s date into your Study
                  Plan when you open that day (never duplicates tasks already on the list).
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoLoadScheduledBacklog}
                aria-label="Auto-load scheduled Backlog jobs"
                onClick={onToggleAutoLoadBacklog}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                  autoLoadScheduledBacklog
                    ? 'bg-emerald-600 border-emerald-500'
                    : 'bg-slate-200 dark:bg-[#1A2036] border-slate-300 dark:border-[#2B3350]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    autoLoadScheduledBacklog ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-start justify-between gap-4 py-3 last:pb-0">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Unlink Backlog date when deleting a task
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  When you delete a linked task from today&apos;s Study Plan, remove today&apos;s
                  date tag from the Backlog job while keeping all your job details and progress.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={unlinkBacklogOnTaskDelete}
                aria-label="Unlink Backlog date when deleting a task"
                onClick={onToggleUnlinkBacklogOnDelete}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                  unlinkBacklogOnTaskDelete
                    ? 'bg-emerald-600 border-emerald-500'
                    : 'bg-slate-200 dark:bg-[#1A2036] border-slate-300 dark:border-[#2B3350]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    unlinkBacklogOnTaskDelete ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        </section>
      )}

      <SettingsGuidelinesCard />

      <CodexConnectCard
        pairing={codexPairing}
        syncing={codexSyncing}
        statusError={codexStatusError}
        storageInfo={codexStorage}
        onGeneratePairing={onGenerateCodexPairing}
        onSyncNow={onSyncCodexNow}
        onRevokePairing={onRevokeCodexPairing}
      />
    </div>
  );
}
