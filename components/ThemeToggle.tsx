'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Moon, Palette, RotateCcw, Sun, Type, Watch, Zap } from 'lucide-react';
import {
  DARK_THEME_CATEGORY_ORDER,
  DEFAULT_FONT_SCALE,
  DEFAULT_FONT_WEIGHT,
  DEFAULT_SURFACE,
  FONT_SCALE_OPTIONS,
  FONT_WEIGHT_OPTIONS,
  getSurfaceTheme,
  LEGACY_THEME_MODE_KEY,
  normalizeSurfaceId,
  resolveThemePreferences,
  resolveTypographyPreferences,
  SURFACE_THEMES,
  THEME_CATEGORY_LABELS,
  THEME_STORAGE_KEYS,
  toggleModeSurface,
  TYPOGRAPHY_STORAGE_KEYS,
  type FontScaleId,
  type FontWeightId,
  type SurfaceThemeId,
  type SurfaceThemeOption,
  type ThemeCategory,
  type ThemePreferences,
  type TypographyPreferences,
} from '@/lib/themes';

export const THEME_CHANGE_EVENT = 'ruvo-theme-change';

export interface ThemeChangeEventDetail extends ThemePreferences {
  source?: 'user' | 'cloud';
}

export function readStoredThemePreferences(): ThemePreferences {
  if (typeof window === 'undefined') {
    return { surface: DEFAULT_SURFACE, mode: 'dark' };
  }
  try {
    return resolveThemePreferences({
      rawMode:
        window.localStorage.getItem(THEME_STORAGE_KEYS.MODE) ??
        window.localStorage.getItem(LEGACY_THEME_MODE_KEY),
      rawSurface: window.localStorage.getItem(THEME_STORAGE_KEYS.SURFACE),
    });
  } catch {
    return { surface: DEFAULT_SURFACE, mode: 'dark' };
  }
}

function applyThemeToDocument(prefs: ThemePreferences) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (prefs.mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.setAttribute('data-surface', prefs.surface);
}

function persistAndBroadcastTheme(
  prefs: ThemePreferences,
  source: 'user' | 'cloud' = 'user'
) {
  applyThemeToDocument(prefs);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEYS.MODE, prefs.mode);
    window.localStorage.setItem(THEME_STORAGE_KEYS.SURFACE, prefs.surface);
    if (prefs.mode === 'dark') {
      window.localStorage.setItem(THEME_STORAGE_KEYS.LAST_DARK_SURFACE, prefs.surface);
    } else {
      window.localStorage.setItem(THEME_STORAGE_KEYS.LAST_LIGHT_SURFACE, prefs.surface);
    }
  } catch {
    // Ignore storage errors
  }
  const detail: ThemeChangeEventDetail = { ...prefs, source };
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail }));
}

export function applySyncedThemeSurface(rawSurface: string | null | undefined): void {
  const normalized = normalizeSurfaceId(rawSurface);
  if (!normalized || typeof window === 'undefined') return;
  const surf = getSurfaceTheme(normalized);
  const current = readStoredThemePreferences();
  if (current.surface === surf.id && current.mode === surf.mode) return;
  persistAndBroadcastTheme({ surface: surf.id, mode: surf.mode }, 'cloud');
}

function useThemePreferences() {
  const [prefs, setPrefs] = useState<ThemePreferences>({
    surface: DEFAULT_SURFACE,
    mode: 'dark',
  });

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const initial = readStoredThemePreferences();
      applyThemeToDocument(initial);
      setPrefs(initial);
    });

    const onThemeChange = (e: Event) => {
      const custom = e as CustomEvent<ThemeChangeEventDetail>;
      if (custom.detail) {
        setPrefs({ surface: custom.detail.surface, mode: custom.detail.mode });
      } else {
        setPrefs(readStoredThemePreferences());
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => {
      cancelled = true;
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
    };
  }, []);

  const selectSurface = (surfaceId: SurfaceThemeId) => {
    const surf = getSurfaceTheme(surfaceId);
    const next: ThemePreferences = {
      surface: surf.id,
      mode: surf.mode,
    };
    setPrefs(next);
    persistAndBroadcastTheme(next, 'user');
  };

  const toggleLightDark = () => {
    let lastDark: string | null = null;
    let lastLight: string | null = null;
    try {
      lastDark = window.localStorage.getItem(THEME_STORAGE_KEYS.LAST_DARK_SURFACE);
      lastLight = window.localStorage.getItem(THEME_STORAGE_KEYS.LAST_LIGHT_SURFACE);
    } catch {
      // Ignore storage errors
    }
    const targetSurf = toggleModeSurface({
      currentMode: prefs.mode,
      lastDarkSurface: lastDark,
      lastLightSurface: lastLight,
    });
    const next: ThemePreferences = {
      surface: targetSurf.id,
      mode: targetSurf.mode,
    };
    setPrefs(next);
    persistAndBroadcastTheme(next, 'user');
  };

  const resetDefault = () => {
    const next: ThemePreferences = {
      surface: DEFAULT_SURFACE,
      mode: 'dark',
    };
    setPrefs(next);
    persistAndBroadcastTheme(next, 'user');
  };

  return { prefs, selectSurface, toggleLightDark, resetDefault };
}

function ThemeSwatchPreview({
  theme,
  compact = false,
}: {
  theme: SurfaceThemeOption;
  compact?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      style={{
        backgroundColor: theme.preview.canvas,
        borderColor:
          theme.id === 'doctor-doom'
            ? '#B0914F'
            : theme.id === 'thor-stormbreaker'
            ? '#C9A048'
            : theme.id === 'iron-man-mark-7'
            ? '#D4AF37'
            : theme.id === 'iron-man-mark-85'
            ? '#EAB949'
            : theme.preview.border,
        boxShadow:
          theme.id === 'doctor-doom'
            ? '0 0 10px rgba(40, 199, 111, 0.16), inset 0 0 0 1px rgba(176, 145, 79, 0.22)'
            : theme.id === 'thor-stormbreaker'
            ? '0 0 10px rgba(43, 155, 255, 0.22), inset 0 0 0 1px rgba(201, 160, 72, 0.3)'
            : theme.id === 'iron-man-mark-7' || theme.id === 'iron-man-mark-85'
            ? '0 0 10px rgba(212, 175, 55, 0.18), inset 0 0 0 1px rgba(185, 28, 28, 0.28)'
            : undefined,
      }}
      className={`${
        compact ? 'w-9 h-9 p-1' : 'w-12 h-11 p-1.5'
      } rounded-lg border shrink-0 flex flex-col justify-between gap-1`}
    >
      <span
        style={{ backgroundColor: theme.preview.card, borderColor: theme.preview.border }}
        className="w-full flex-1 rounded-xs border flex items-center px-1 gap-1"
      >
        <span
          style={{ backgroundColor: theme.preview.text, opacity: 0.72 }}
          className="flex-1 h-1 rounded-full"
        />
        <span
          style={{ backgroundColor: theme.preview.accent }}
          className="w-2.5 h-2 rounded-xs shrink-0"
        />
      </span>
      <span className="flex items-center gap-1">
        <span
          style={{ backgroundColor: theme.preview.canvas, borderColor: theme.preview.border }}
          className="w-2 h-1.5 rounded-xs border"
        />
        <span
          style={{ backgroundColor: theme.preview.card }}
          className="w-2 h-1.5 rounded-xs"
        />
        <span
          style={{ backgroundColor: theme.preview.accent }}
          className="flex-1 h-1.5 rounded-xs"
        />
      </span>
    </span>
  );
}

interface ThemeToggleProps {
  compact?: boolean;
}

export function ThemeToggle({ compact = false }: ThemeToggleProps) {
  const { prefs, toggleLightDark } = useThemePreferences();
  const isDark = prefs.mode === 'dark';

  return (
    <button
      type="button"
      onClick={toggleLightDark}
      aria-pressed={isDark}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className={`inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-[#1E243B] bg-white dark:bg-[#111629] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#171D35] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 ${
        compact ? 'w-9 h-9 p-0' : 'px-3 py-2 text-xs sm:text-sm font-medium'
      }`}
    >
      {isDark ? (
        <>
          <Sun className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          {!compact && <span>Light</span>}
        </>
      ) : (
        <>
          <Moon className="w-4 h-4 text-violet-600 shrink-0" aria-hidden="true" />
          {!compact && <span>Dark</span>}
        </>
      )}
    </button>
  );
}

export const TYPOGRAPHY_CHANGE_EVENT = 'ruvo-typography-change';

function readStoredTypographyPreferences(): TypographyPreferences {
  if (typeof window === 'undefined') {
    return { scale: DEFAULT_FONT_SCALE, weight: DEFAULT_FONT_WEIGHT };
  }
  try {
    return resolveTypographyPreferences({
      rawScale: window.localStorage.getItem(TYPOGRAPHY_STORAGE_KEYS.SCALE),
      rawWeight: window.localStorage.getItem(TYPOGRAPHY_STORAGE_KEYS.WEIGHT),
    });
  } catch {
    return { scale: DEFAULT_FONT_SCALE, weight: DEFAULT_FONT_WEIGHT };
  }
}

function applyTypographyToDocument(prefs: TypographyPreferences) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (prefs.scale === 'default') {
    root.removeAttribute('data-font-scale');
  } else {
    root.setAttribute('data-font-scale', prefs.scale);
  }
  if (prefs.weight === 'default') {
    root.removeAttribute('data-font-weight');
  } else {
    root.setAttribute('data-font-weight', prefs.weight);
  }
}

function persistAndBroadcastTypography(prefs: TypographyPreferences) {
  applyTypographyToDocument(prefs);
  try {
    window.localStorage.setItem(TYPOGRAPHY_STORAGE_KEYS.SCALE, prefs.scale);
    window.localStorage.setItem(TYPOGRAPHY_STORAGE_KEYS.WEIGHT, prefs.weight);
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(TYPOGRAPHY_CHANGE_EVENT, { detail: prefs }));
}

export function TypographyControlsPanel() {
  const [prefs, setPrefs] = useState<TypographyPreferences>({
    scale: DEFAULT_FONT_SCALE,
    weight: DEFAULT_FONT_WEIGHT,
  });

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const initial = readStoredTypographyPreferences();
      applyTypographyToDocument(initial);
      setPrefs(initial);
    });
    const onChange = (e: Event) => {
      const custom = e as CustomEvent<TypographyPreferences>;
      if (custom.detail) {
        setPrefs(custom.detail);
      } else {
        setPrefs(readStoredTypographyPreferences());
      }
    };
    window.addEventListener(TYPOGRAPHY_CHANGE_EVENT, onChange);
    return () => {
      cancelled = true;
      window.removeEventListener(TYPOGRAPHY_CHANGE_EVENT, onChange);
    };
  }, []);

  const setScale = (scale: FontScaleId) => {
    const next: TypographyPreferences = { ...prefs, scale };
    setPrefs(next);
    persistAndBroadcastTypography(next);
  };

  const setWeight = (weight: FontWeightId) => {
    const next: TypographyPreferences = { ...prefs, weight };
    setPrefs(next);
    persistAndBroadcastTypography(next);
  };

  const resetTypography = () => {
    const next: TypographyPreferences = {
      scale: DEFAULT_FONT_SCALE,
      weight: DEFAULT_FONT_WEIGHT,
    };
    setPrefs(next);
    persistAndBroadcastTypography(next);
  };

  const isModified =
    prefs.scale !== DEFAULT_FONT_SCALE || prefs.weight !== DEFAULT_FONT_WEIGHT;

  return (
    <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45] space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Type className="w-4 h-4 text-violet-500 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white leading-tight">
              Text Size &amp; Boldness
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Scales cleanly across cards, checklists, and the stopwatch.
            </p>
          </div>
        </div>
        {isModified && (
          <button
            type="button"
            onClick={resetTypography}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-[#161C33] hover:bg-slate-100 dark:hover:bg-[#1E2642] border border-slate-200 dark:border-[#2A3352] rounded-md transition-colors shrink-0"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Reset</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Font Size
          </p>
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0F1424] border border-slate-200/80 dark:border-[#242B45]">
            {FONT_SCALE_OPTIONS.map((opt) => {
              const active = prefs.scale === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScale(opt.id)}
                  aria-pressed={active}
                  title={opt.description}
                  className={`px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors ${
                    active
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Font Boldness
          </p>
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0F1424] border border-slate-200/80 dark:border-[#242B45]">
            {FONT_WEIGHT_OPTIONS.map((opt) => {
              const active = prefs.weight === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setWeight(opt.id)}
                  aria-pressed={active}
                  title={opt.description}
                  className={`px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors ${
                    active
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-300 px-3 py-2 rounded-lg bg-white/80 dark:bg-[#0F1424] border border-slate-200/70 dark:border-[#1E243B]">
        Preview: Focus 25 min on Chemistry — keep your daily streak sharp and steady.
      </p>
    </div>
  );
}

type ThemeFilterMode = 'all' | 'dark' | 'light';

const DARK_THEMES = SURFACE_THEMES.filter((t) => t.mode === 'dark');
const LIGHT_THEMES = SURFACE_THEMES.filter((t) => t.mode === 'light');
const DARK_THEME_GROUPS: { category: ThemeCategory; label: string; items: SurfaceThemeOption[] }[] =
  DARK_THEME_CATEGORY_ORDER.map((category) => ({
    category,
    label: THEME_CATEGORY_LABELS[category],
    items: DARK_THEMES.filter((t) => t.category === category),
  })).filter((g) => g.items.length > 0);

export function ThemePickerPopover() {
  const { prefs, selectSurface, resetDefault } = useThemePreferences();
  const [open, setOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<ThemeFilterMode>('all');
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const activeTheme = getSurfaceTheme(prefs.surface);

  const renderGroup = (label: string, items: readonly SurfaceThemeOption[]) => (
    <div key={label} className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label} ({items.length})
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {items.map((theme) => {
          const active = prefs.surface === theme.id;
          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => selectSurface(theme.id)}
              aria-pressed={active}
              data-theme-id={theme.id}
              title={theme.description}
              style={
                active
                  ? {
                      borderColor: theme.preview.accent,
                    }
                  : undefined
              }
              className={`group flex items-center gap-2.5 p-2 rounded-xl border text-left transition-colors ${
                theme.id === 'doctor-doom' && active
                  ? 'doom-theme-card-glow '
                  : theme.id === 'thor-stormbreaker' && active
                  ? 'thor-theme-card-glow '
                  : (theme.id === 'iron-man-mark-7' || theme.id === 'iron-man-mark-85') && active
                  ? 'iron-man-theme-card-glow '
                  : ''
              }${
                active
                  ? 'bg-violet-500/10 ring-1 ring-inset ring-violet-500/50'
                  : 'border-slate-200 dark:border-[#1E243B] hover:border-violet-500/40 bg-slate-50/70 dark:bg-[#12172B]'
              }`}
            >
              <ThemeSwatchPreview theme={theme} compact />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-xs font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                  <span>{theme.name}</span>
                  {theme.id === 'doctor-doom' && (
                    <Zap className="w-3 h-3 text-[#28C76F] shrink-0" aria-hidden="true" />
                  )}
                  {theme.id === 'thor-stormbreaker' && (
                    <Zap className="w-3 h-3 text-[#3B9EFF] shrink-0" aria-hidden="true" />
                  )}
                  {(theme.id === 'iron-man-mark-7' || theme.id === 'iron-man-mark-85') && (
                    <Watch className="w-3 h-3 text-[#67C7EB] shrink-0" aria-hidden="true" />
                  )}
                </span>
                <span className="mt-0.5 block text-[10px] text-slate-500 dark:text-slate-400">
                  {theme.id === DEFAULT_SURFACE
                    ? 'Dark · Default'
                    : theme.id === 'doctor-doom'
                    ? 'Dark · Live FX'
                    : theme.id === 'thor-stormbreaker'
                    ? 'Dark · Watch · Live FX'
                    : theme.id === 'iron-man-mark-7' || theme.id === 'iron-man-mark-85'
                    ? 'Dark · Watch FX'
                    : theme.mode === 'dark'
                    ? 'Dark'
                    : 'Light'}
                </span>
              </span>
              {active && (
                <span
                  aria-hidden="true"
                  style={{
                    backgroundColor: theme.preview.accent,
                    color: theme.preview.onAccent,
                  }}
                  className="w-4 h-4 rounded-full flex items-center justify-center shrink-0"
                >
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div ref={wrapperRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Choose background theme"
        title={`Theme: ${activeTheme.name}`}
        className={`w-9 h-9 inline-flex items-center justify-center rounded-lg border transition-colors ${
          open
            ? 'border-violet-500 bg-violet-500/15 text-violet-600 dark:text-violet-300'
            : 'border-slate-200 dark:border-[#1E243B] bg-white dark:bg-[#111629] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#171D35]'
        }`}
      >
        <Palette className="w-4 h-4" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Background theme selector"
          className="absolute right-0 mt-2 w-80 sm:w-[410px] z-50 rounded-2xl border border-slate-200 dark:border-[#242B45] bg-white dark:bg-[#0E1322] shadow-2xl p-4 space-y-3.5 max-h-[82vh] overflow-y-auto"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                Background Themes
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Active: {activeTheme.name}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#13182B] border border-slate-200/80 dark:border-[#242B45]">
                {(['all', 'dark', 'light'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilterMode(tab)}
                    className={`px-2 py-0.5 text-[10px] font-medium rounded-md capitalize transition-colors ${
                      filterMode === tab
                        ? 'bg-violet-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={resetDefault}
                title="Reset to Obsidian Blue"
                aria-label="Reset to Obsidian Blue"
                className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-md hover:bg-slate-100 dark:hover:bg-[#181E34] transition-colors"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          </div>

          {(filterMode === 'all' || filterMode === 'dark') && (
            <div className="space-y-3.5">
              {DARK_THEME_GROUPS.map((group) => renderGroup(group.label, group.items))}
            </div>
          )}
          {(filterMode === 'all' || filterMode === 'light') &&
            renderGroup('Light Themes', LIGHT_THEMES)}
        </div>
      )}
    </div>
  );
}

export function ThemeStudioPanel() {
  const { prefs, selectSurface, resetDefault } = useThemePreferences();
  const [filterMode, setFilterMode] = useState<ThemeFilterMode>('all');
  const activeTheme = getSurfaceTheme(prefs.surface);

  const renderSection = (label: string, items: readonly SurfaceThemeOption[]) => (
    <div key={label} className="space-y-2.5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label} ({items.length})
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {items.map((theme) => {
          const active = prefs.surface === theme.id;
          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => selectSurface(theme.id)}
              aria-pressed={active}
              data-theme-id={theme.id}
              style={
                active
                  ? {
                      borderColor: theme.preview.accent,
                    }
                  : undefined
              }
              className={`p-3 rounded-xl border text-left transition-colors flex items-start gap-3 ${
                theme.id === 'doctor-doom' && active
                  ? 'doom-theme-card-glow '
                  : theme.id === 'thor-stormbreaker' && active
                  ? 'thor-theme-card-glow '
                  : (theme.id === 'iron-man-mark-7' || theme.id === 'iron-man-mark-85') && active
                  ? 'iron-man-theme-card-glow '
                  : ''
              }${
                active
                  ? 'bg-violet-500/10 ring-1 ring-inset ring-violet-500/50'
                  : 'border-slate-200 dark:border-[#242B45] bg-slate-50/70 dark:bg-[#12172B] hover:border-violet-500/40'
              }`}
            >
              <ThemeSwatchPreview theme={theme} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white leading-tight truncate">
                    <span>{theme.name}</span>
                    {theme.id === 'doctor-doom' && (
                      <Zap className="w-3.5 h-3.5 text-[#28C76F] shrink-0" aria-hidden="true" />
                    )}
                    {theme.id === 'thor-stormbreaker' && (
                      <Zap className="w-3.5 h-3.5 text-[#3B9EFF] shrink-0" aria-hidden="true" />
                    )}
                    {(theme.id === 'iron-man-mark-7' || theme.id === 'iron-man-mark-85') && (
                      <Watch className="w-3.5 h-3.5 text-[#67C7EB] shrink-0" aria-hidden="true" />
                    )}
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {theme.id === DEFAULT_SURFACE && (
                      <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        Default
                      </span>
                    )}
                    {theme.id === 'doctor-doom' && !active && (
                      <span className="text-[10px] font-semibold text-[#C4A55A]">
                        Animated
                      </span>
                    )}
                    {theme.id === 'thor-stormbreaker' && !active && (
                      <span className="text-[10px] font-semibold text-[#C9A048]">
                        Watch FX
                      </span>
                    )}
                    {(theme.id === 'iron-man-mark-7' || theme.id === 'iron-man-mark-85') && !active && (
                      <span className="text-[10px] font-semibold text-[#D4AF37]">
                        Watch FX
                      </span>
                    )}
                    {active && (
                      <span
                        aria-hidden="true"
                        style={{
                          backgroundColor: theme.preview.accent,
                          color: theme.preview.onAccent,
                        }}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold"
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                        Selected
                      </span>
                    )}
                  </span>
                </span>
                <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {theme.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Active theme: <span className="font-semibold text-slate-900 dark:text-white">{activeTheme.name}</span> · {DARK_THEMES.length} dark &amp; {LIGHT_THEMES.length} light curated themes.
        </p>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#12172B] border border-slate-200 dark:border-[#242B45]">
            {(['all', 'dark', 'light'] as const).map((tab) => {
              const count =
                tab === 'all'
                  ? SURFACE_THEMES.length
                  : SURFACE_THEMES.filter((s) => s.mode === tab).length;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterMode(tab)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md capitalize transition-colors ${
                    filterMode === tab
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab} ({count})
                </button>
              );
            })}
          </div>
          {prefs.surface !== DEFAULT_SURFACE && (
            <button
              type="button"
              onClick={resetDefault}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#151B30] hover:bg-slate-200 dark:hover:bg-[#1E2642] rounded-lg transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Obsidian Blue</span>
            </button>
          )}
        </div>
      </div>

      {(filterMode === 'all' || filterMode === 'dark') && (
        <div className="space-y-4">
          {DARK_THEME_GROUPS.map((group) => renderSection(group.label, group.items))}
        </div>
      )}
      {(filterMode === 'all' || filterMode === 'light') &&
        renderSection('Light Themes', LIGHT_THEMES)}
    </div>
  );
}
