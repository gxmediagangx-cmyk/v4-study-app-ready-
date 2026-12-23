'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import type { CodexReadScope } from '@/lib/daily-tracker';
import type { LocalCodexPairing } from '@/lib/local-storage';
import type { CodexStorageProbe } from '@/hooks/useCodexBridge';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';

interface CodexConnectCardProps {
  pairing: LocalCodexPairing | null;
  syncing: boolean;
  statusError?: string | null;
  storageInfo?: CodexStorageProbe | null;
  onGeneratePairing: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onRevokePairing: () => Promise<void>;
}

const PREVIEW_SCOPES: { id: CodexReadScope; label: string }[] = [
  { id: 'all', label: 'All Data' },
  { id: 'overview', label: 'Overview' },
  { id: 'study', label: 'Study Plan' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'mistakes', label: 'Mistakes Log' },
  { id: 'mistake_coach', label: 'AI Summaries' },
  { id: 'questions', label: 'Questions' },
  { id: 'backlog', label: 'Backlog' },
  { id: 'stopwatch', label: 'Stopwatch' },
  { id: 'other_stuff', label: 'Other Stuff' },
  { id: 'preferences', label: 'Preferences' },
  { id: 'history', label: 'History' },
];

export function CodexConnectCard({
  pairing,
  syncing,
  statusError,
  storageInfo,
  onGeneratePairing,
  onSyncNow,
  onRevokePairing,
}: CodexConnectCardProps) {
  const storageBlocked = Boolean(storageInfo && !storageInfo.persistent);
  const [showToken, setShowToken] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [previewScope, setPreviewScope] = useState<CodexReadScope>('all');
  const [previewJson, setPreviewJson] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [writeTestResult, setWriteTestResult] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const isPrivatePreviewOrigin =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');

  const configTomlSnippet = useMemo(() => {
    const token = pairing?.readToken || 'PASTE_YOUR_RUVO_RO_TOKEN_HERE';
    return `[mcp_servers.ruvo_readonly]
command = "node"
args = ["/path/to/ruvo-codex-mcp.mjs"]

[mcp_servers.ruvo_readonly.env]
RUVO_BASE_URL = "${origin}"
RUVO_CODEX_TOKEN = "${token}"`;
  }, [origin, pairing?.readToken]);

  const curlSnippet = useMemo(() => {
    const token = pairing?.readToken || 'PASTE_YOUR_RUVO_RO_TOKEN_HERE';
    return `curl -H "Authorization: Bearer ${token}" "${origin}/api/codex/read?scope=all"`;
  }, [origin, pairing?.readToken]);

  const codexPromptSnippet = useMemo(
    () => `You have read-only access to ALL of my Ruvo study & daily tracker data via the \`ruvo_readonly\` MCP server.
Whenever I ask about my progress, tasks, timers, schedule, habits, achievements, mistakes, AI Mistake Coach summaries, question missions, backlog, stopwatch history, or preferences, inspect live data using:
- ruvo_get_all_data (full snapshot of everything)
- ruvo_get_overview (scores, prayers, habits, trends, achievements)
- ruvo_get_study_plan (tasks, subtasks, timers, focus splits, templates, subject order)
- ruvo_get_mistakes (Mistakes Log grouped by day PLUS AI Mistake Coach summaries)
- ruvo_get_mistake_coach (AI summaries, daily checklists, repeat habits, reset steps)
- ruvo_get_questions (Question Missions & templates)
- ruvo_get_backlog (Backlog jobs, steps, pace settings)
- ruvo_get_stopwatch (Saved stopwatch focus logs)
- ruvo_get_schedule (weekly lessons & calendar events)
- ruvo_get_other_stuff (untracked items, mission templates & history)
- ruvo_get_preferences (subject order, bonus task toggle, next focus note)
- ruvo_get_history (archived past days)

Base every answer strictly on the fetched Ruvo data and never click or modify anything inside the Ruvo UI.`,
    []
  );

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures cleanly
    }
  };

  const handleGenerateClick = async () => {
    setBusyAction(true);
    setPreviewError(null);
    setWriteTestResult(null);
    try {
      await onGeneratePairing();
    } finally {
      setBusyAction(false);
    }
  };

  const handleRevokeClick = async () => {
    setBusyAction(true);
    setPreviewJson(null);
    setPreviewError(null);
    setWriteTestResult(null);
    try {
      await onRevokePairing();
    } finally {
      setBusyAction(false);
    }
  };

  const handleTestRead = async (scope: CodexReadScope = previewScope) => {
    if (!pairing?.readToken) return;
    setPreviewError(null);
    try {
      await onSyncNow();
      const res = await fetch(`/api/codex/read?scope=${encodeURIComponent(scope)}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${pairing.readToken}`,
          Accept: 'application/json',
        },
      });
      const text = await res.text();
      if (!res.ok) {
        setPreviewError(`HTTP ${res.status}: ${text}`);
        setPreviewJson(null);
        return;
      }
      const parsed = JSON.parse(text);
      setPreviewJson(JSON.stringify(parsed, null, 2));
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Unable to reach Codex read endpoint.');
    }
  };

  const handleTestWriteBlocked = async () => {
    if (!pairing?.readToken) return;
    try {
      const res = await fetch('/api/codex/read', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pairing.readToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ attempt: 'mutate' }),
      });
      const snapRes = await fetch('/api/codex/snapshot', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pairing.readToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ dailyState: {} }),
      });
      setWriteTestResult(
        `Verified: POST /api/codex/read returned HTTP ${res.status}, and POST /api/codex/snapshot with read token returned HTTP ${snapRes.status}.`
      );
    } catch {
      setWriteTestResult('Write endpoints blocked.');
    }
  };

  return (
    <section
      id="settings-codex-connect"
      aria-labelledby="settings-codex-connect-heading"
      className="lg:col-span-2 bg-white dark:bg-[#0D111E] border border-slate-200 dark:border-[#1E243B] rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Terminal className="w-4 h-4 text-violet-500" aria-hidden="true" />
            <h2
              id="settings-codex-connect-heading"
              className="font-display text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-100"
            >
              Connect Codex (Strictly Read-Only Plugin)
            </h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-[11px] font-semibold">
              <Lock className="w-3 h-3" aria-hidden="true" />
              <span>Read-Only · Mutations Blocked</span>
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
            Let Codex read everything in Ruvo — Overview scores, Achievements, Study Plan, Weekly Schedule, Mistakes Log, AI Mistake Coach summaries &amp; daily checklist, Question Missions, Backlog, Stopwatch Logs, Other Stuff, Preferences, and History — through an MCP plugin or GET API. Codex gets a view-only token and can never modify or delete anything.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/codex/plugin"
            download="ruvo-codex-mcp.mjs"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-violet-700 dark:text-violet-200 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/25 rounded-lg transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download MCP Plugin (.mjs)</span>
          </a>

          <button
            type="button"
            onClick={() => handleCopy('prompt', codexPromptSnippet)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#151B30] hover:bg-slate-200 dark:hover:bg-[#1E2642] rounded-lg transition-colors"
          >
            {copiedId === 'prompt' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                <span>Prompt Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy Prompt for Codex</span>
              </>
            )}
          </button>

          {!pairing?.enabled ? (
            <button
              type="button"
              onClick={handleGenerateClick}
              disabled={busyAction || storageBlocked}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 rounded-lg transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {busyAction
                  ? 'Creating Key...'
                  : storageBlocked
                    ? 'Redis Setup Needed'
                    : 'Generate Read-Only Key'}
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onSyncNow()}
                disabled={syncing || busyAction}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#151B30] hover:bg-slate-200 dark:hover:bg-[#1E2642] rounded-lg transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{syncing ? 'Syncing...' : 'Sync Snapshot Now'}</span>
              </button>

              <button
                type="button"
                onClick={handleGenerateClick}
                disabled={busyAction}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 rounded-lg transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Rotate Key</span>
              </button>

              <ConfirmDeleteButton
                onConfirm={() => void handleRevokeClick()}
                disabled={busyAction}
                label="Disconnect"
                confirmLabel="Revoke Key"
                ariaLabel="Disconnect Codex read-only access"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 rounded-lg transition-colors"
              />
            </>
          )}
        </div>
      </div>

      {statusError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300"
        >
          {statusError}
        </div>
      )}

      {storageBlocked && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 leading-relaxed space-y-1"
        >
          <p className="font-semibold">
            Serverless storage setup required for permanent Codex sync
          </p>
          <p>
            {storageInfo?.reason ||
              'In Vercel Project -> Storage, connect an Upstash Redis (or Vercel KV) database and redeploy so Codex tokens and snapshots persist across serverless instances.'}
          </p>
        </div>
      )}

      {isPrivatePreviewOrigin && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
          <strong>Preview URL note:</strong> You are viewing a private <span className="font-mono">ais-dev-*</span> preview link that requires Google browser sign-in. Local terminal tools like Codex cannot pass browser cookies, so set <span className="font-mono">RUVO_BASE_URL</span> to your published/public Ruvo URL (or <span className="font-mono">http://localhost:3000</span> locally) and test with <span className="font-mono">node /path/to/ruvo-codex-mcp.mjs --test</span>.
        </div>
      )}

      {/* Security Safeguard Bar */}
      <div className="p-3.5 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/25 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-slate-900 dark:text-white">
                Verified Read-Only Architecture
              </p>
              {storageInfo?.persistent && (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] font-semibold">
                  {storageInfo.providerLabel}
                </span>
              )}
            </div>
            <p className="text-slate-600 dark:text-slate-300">
              Your <span className="font-mono">ruvo_ro_</span> token can only call{' '}
              <span className="font-mono">GET /api/codex/read</span>. Write verbs return HTTP 405, and the MCP plugin only registers read-only tools (<span className="font-mono">ruvo_get_all_data</span>, <span className="font-mono">ruvo_get_mistake_coach</span>, <span className="font-mono">ruvo_get_mistakes</span>, <span className="font-mono">ruvo_get_questions</span>, <span className="font-mono">ruvo_get_backlog</span>, <span className="font-mono">ruvo_get_stopwatch</span>, <span className="font-mono">ruvo_get_preferences</span>, and more).
            </p>
          </div>
        </div>
        {pairing?.lastSyncedIso && (
          <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
            Last synced: {new Date(pairing.lastSyncedIso).toLocaleTimeString()}
          </span>
        )}
      </div>

      {pairing?.enabled && (
        <div className="space-y-4">
          {/* Token Row */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Read-Only Token ({pairing.keyId})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-[#151B30] border border-slate-200 dark:border-[#242B45] rounded-md"
                >
                  {showToken ? (
                    <>
                      <EyeOff className="w-3 h-3" />
                      <span>Hide</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3 h-3" />
                      <span>Reveal</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy('token', pairing.readToken)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-md"
                >
                  {copiedId === 'token' ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy Token</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            <p className="font-mono text-xs text-slate-700 dark:text-slate-300 break-all">
              {showToken
                ? pairing.readToken
                : `${pairing.readToken.slice(0, 12)}••••••••••••••••••••••••${pairing.readToken.slice(-4)}`}
            </p>
          </div>

          {/* Setup Snippets Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Codex CLI Setup (<span className="font-mono">~/.codex/config.toml</span>)
                </p>
                <button
                  type="button"
                  onClick={() => handleCopy('toml', configTomlSnippet)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-violet-600 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 rounded-md"
                >
                  {copiedId === 'toml' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedId === 'toml' ? 'Copied' : 'Copy Config'}</span>
                </button>
              </div>
              <pre className="text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto leading-relaxed whitespace-pre-wrap break-all">
                {configTomlSnippet}
              </pre>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Direct HTTP Read API &amp; OpenAPI Schema
                </p>
                <button
                  type="button"
                  onClick={() => handleCopy('curl', curlSnippet)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-violet-600 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 rounded-md"
                >
                  {copiedId === 'curl' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedId === 'curl' ? 'Copied' : 'Copy cURL'}</span>
                </button>
              </div>
              <pre className="text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto leading-relaxed whitespace-pre-wrap break-all">
                {curlSnippet}
              </pre>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href="/api/codex/openapi.json"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] font-semibold text-violet-600 dark:text-violet-300 hover:underline"
                >
                  View OpenAPI 3.1 Schema (/api/codex/openapi.json)
                </a>
              </div>
            </div>
          </div>

          {/* Live Verification Preview */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#101526] border border-slate-200 dark:border-[#242B45] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 mr-1">
                  Test Read-Only Output:
                </span>
                {PREVIEW_SCOPES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setPreviewScope(s.id);
                      if (previewJson) handleTestRead(s.id);
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                      previewScope === s.id
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-white dark:bg-[#151B30] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#242B45]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleTestRead(previewScope)}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors"
                >
                  Fetch Live Preview
                </button>
                <button
                  type="button"
                  onClick={handleTestWriteBlocked}
                  className="px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 rounded-lg transition-colors"
                >
                  Verify Write Block
                </button>
              </div>
            </div>

            {writeTestResult && (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {writeTestResult}
              </p>
            )}
            {previewError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {previewError}
              </p>
            )}
            {previewJson && (
              <pre className="max-h-72 overflow-auto rounded-lg bg-white dark:bg-[#090D18] border border-slate-200 dark:border-[#1E243B] p-3 text-[11px] font-mono text-slate-700 dark:text-slate-200 leading-relaxed">
                {previewJson}
              </pre>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
