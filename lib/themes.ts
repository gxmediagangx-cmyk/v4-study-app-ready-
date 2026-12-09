export type ThemeMode = 'dark' | 'light';

export type SurfaceThemeId =
  | 'obsidian-blue'
  | 'graphite-silver'
  | 'deep-forest'
  | 'midnight-violet'
  | 'burgundy-noir'
  | 'dark-teal'
  | 'espresso-bronze'
  | 'arctic-blue'
  | 'ember-noir'
  | 'jade-shadow'
  | 'orchid-night'
  | 'rosewood-night'
  | 'deep-petrol'
  | 'golden-dusk'
  | 'cloud-white'
  | 'warm-paper'
  | 'porcelain-blue'
  | 'sage-linen'
  | 'rose-blush'
  | 'lilac-haze'
  | 'apricot-cream'
  | 'soft-lemon';

export interface SurfaceThemeOption {
  id: SurfaceThemeId;
  name: string;
  mode: ThemeMode;
  description: string;
  preview: {
    canvas: string;
    chrome: string;
    card: string;
    inner: string;
    elevated: string;
    borderSubtle: string;
    border: string;
    text: string;
    accent: string;
    onAccent: string;
  };
}

export const LEGACY_THEME_MODE_KEY = 'mizan_theme_v1' as const;

export const THEME_STORAGE_KEYS = {
  MODE: 'ruvo_theme_v1',
  SURFACE: 'ruvo_surface_theme_v1',
  LAST_DARK_SURFACE: 'ruvo_last_dark_surface_v1',
  LAST_LIGHT_SURFACE: 'ruvo_last_light_surface_v1',
} as const;

export const DEFAULT_SURFACE: SurfaceThemeId = 'obsidian-blue';
export const DEFAULT_DARK_SURFACE: SurfaceThemeId = 'obsidian-blue';
export const DEFAULT_LIGHT_SURFACE: SurfaceThemeId = 'cloud-white';

export const SURFACE_THEMES: readonly SurfaceThemeOption[] = [
  // --- Dark Themes (14 curated dark palettes) ---
  {
    id: 'obsidian-blue',
    name: 'Obsidian Blue',
    mode: 'dark',
    description: 'Deep obsidian night with crisp cobalt blue accents',
    preview: {
      canvas: '#080D18',
      chrome: '#0B1221',
      card: '#111B2B',
      inner: '#172438',
      elevated: '#1E2E47',
      borderSubtle: '#1A273D',
      border: '#253652',
      text: '#F1F5F9',
      accent: '#3B82F6',
      onAccent: '#080D18',
    },
  },
  {
    id: 'graphite-silver',
    name: 'Graphite Silver',
    mode: 'dark',
    description: 'Matte neutral charcoal paired with cool silver accents',
    preview: {
      canvas: '#101216',
      chrome: '#14181E',
      card: '#1A2028',
      inner: '#222933',
      elevated: '#2C3542',
      borderSubtle: '#262D38',
      border: '#343D4B',
      text: '#F3F5F8',
      accent: '#A8B4C4',
      onAccent: '#101216',
    },
  },
  {
    id: 'deep-forest',
    name: 'Deep Forest',
    mode: 'dark',
    description: 'Dark botanical pine with balanced emerald accents',
    preview: {
      canvas: '#07130F',
      chrome: '#0A1A14',
      card: '#10231B',
      inner: '#152E24',
      elevated: '#1C3C2F',
      borderSubtle: '#183328',
      border: '#234739',
      text: '#ECFDF5',
      accent: '#27AE78',
      onAccent: '#07130F',
    },
  },
  {
    id: 'midnight-violet',
    name: 'Midnight Violet',
    mode: 'dark',
    description: 'Calm nocturnal plum canvas with soft iris-violet controls',
    preview: {
      canvas: '#100D1C',
      chrome: '#151125',
      card: '#1D1830',
      inner: '#26203E',
      elevated: '#312950',
      borderSubtle: '#292243',
      border: '#382F5B',
      text: '#F5F3FF',
      accent: '#8B7CF6',
      onAccent: '#100D1C',
    },
  },
  {
    id: 'burgundy-noir',
    name: 'Burgundy Noir',
    mode: 'dark',
    description: 'Velvet dark merlot paired with muted rosewood accents',
    preview: {
      canvas: '#160B12',
      chrome: '#1C0E17',
      card: '#25131D',
      inner: '#311927',
      elevated: '#402133',
      borderSubtle: '#361C2B',
      border: '#49263A',
      text: '#FFF1F5',
      accent: '#C45A78',
      onAccent: '#160B12',
    },
  },
  {
    id: 'dark-teal',
    name: 'Dark Teal',
    mode: 'dark',
    description: 'Abyssal ocean slate with refined sea-teal highlights',
    preview: {
      canvas: '#071619',
      chrome: '#0A1D21',
      card: '#10262B',
      inner: '#153339',
      elevated: '#1D4249',
      borderSubtle: '#19373D',
      border: '#244C54',
      text: '#ECFEFF',
      accent: '#26A6A1',
      onAccent: '#071619',
    },
  },
  {
    id: 'espresso-bronze',
    name: 'Espresso Bronze',
    mode: 'dark',
    description: 'Dark-roast study mahogany with warm burnished bronze',
    preview: {
      canvas: '#17100C',
      chrome: '#1D140F',
      card: '#261B15',
      inner: '#32241C',
      elevated: '#412E24',
      borderSubtle: '#37271E',
      border: '#4B3529',
      text: '#FAF3ED',
      accent: '#C18A5A',
      onAccent: '#17100C',
    },
  },
  {
    id: 'arctic-blue',
    name: 'Arctic Blue',
    mode: 'dark',
    description: 'Nordic steel night with serene glacier-blue accents',
    preview: {
      canvas: '#0B1420',
      chrome: '#0F1B2B',
      card: '#172638',
      inner: '#1E3249',
      elevated: '#27405D',
      borderSubtle: '#22364E',
      border: '#2F4A6A',
      text: '#EFF6FF',
      accent: '#7FB8E8',
      onAccent: '#0B1420',
    },
  },
  {
    id: 'ember-noir',
    name: 'Ember Noir',
    mode: 'dark',
    description: 'Smoldering dark obsidian clay paired with warm copper ember accents',
    preview: {
      canvas: '#15100D',
      chrome: '#1B1410',
      card: '#241A15',
      inner: '#2E211B',
      elevated: '#3A2A22',
      borderSubtle: '#33251E',
      border: '#463329',
      text: '#FBF3EE',
      accent: '#E28A5B',
      onAccent: '#15100D',
    },
  },
  {
    id: 'jade-shadow',
    name: 'Jade Shadow',
    mode: 'dark',
    description: 'Quiet mineral-green shadow with balanced celadon jade highlights',
    preview: {
      canvas: '#0C1512',
      chrome: '#101C18',
      card: '#17251E',
      inner: '#1E3027',
      elevated: '#273D32',
      borderSubtle: '#21362B',
      border: '#2E4A3C',
      text: '#EEFBF4',
      accent: '#65B88A',
      onAccent: '#0C1512',
    },
  },
  {
    id: 'orchid-night',
    name: 'Orchid Night',
    mode: 'dark',
    description: 'Velvet nocturnal plum accented with luminous soft orchid',
    preview: {
      canvas: '#150F18',
      chrome: '#1B1320',
      card: '#24182A',
      inner: '#2E1F36',
      elevated: '#3B2845',
      borderSubtle: '#33233C',
      border: '#463152',
      text: '#FAF4FD',
      accent: '#BD86D8',
      onAccent: '#150F18',
    },
  },
  {
    id: 'rosewood-night',
    name: 'Rosewood Night',
    mode: 'dark',
    description: 'Deep smoked mauve wood lifted by warm dusty rose controls',
    preview: {
      canvas: '#180F14',
      chrome: '#1F131A',
      card: '#291A22',
      inner: '#34212B',
      elevated: '#422B37',
      borderSubtle: '#392430',
      border: '#4E3241',
      text: '#FDF2F6',
      accent: '#DB8299',
      onAccent: '#180F14',
    },
  },
  {
    id: 'deep-petrol',
    name: 'Deep Petrol',
    mode: 'dark',
    description: 'Midnight blue-green petrol canvas with calm sea-aqua accents',
    preview: {
      canvas: '#0B1519',
      chrome: '#0F1D22',
      card: '#17262C',
      inner: '#1E3139',
      elevated: '#273F49',
      borderSubtle: '#21363E',
      border: '#2E4A55',
      text: '#EEF9FB',
      accent: '#68B9B5',
      onAccent: '#0B1519',
    },
  },
  {
    id: 'golden-dusk',
    name: 'Golden Dusk',
    mode: 'dark',
    description: 'Dark amber-umber twilight framed by burnished antique gold',
    preview: {
      canvas: '#17140C',
      chrome: '#1E1A10',
      card: '#292314',
      inner: '#352D1A',
      elevated: '#443A22',
      borderSubtle: '#3B321D',
      border: '#514529',
      text: '#FDF9EE',
      accent: '#D4B15F',
      onAccent: '#17140C',
    },
  },

  // --- Light Themes (8 clean daylight options) ---
  {
    id: 'cloud-white',
    name: 'Cloud White',
    mode: 'light',
    description: 'Crisp studio mist with pure white cards and royal blue',
    preview: {
      canvas: '#F5F7FB',
      chrome: '#FFFFFF',
      card: '#FFFFFF',
      inner: '#EEF2F8',
      elevated: '#E2E8F2',
      borderSubtle: '#E5EBF3',
      border: '#D0DAE8',
      text: '#0F172A',
      accent: '#2563EB',
      onAccent: '#FFFFFF',
    },
  },
  {
    id: 'warm-paper',
    name: 'Warm Paper',
    mode: 'light',
    description: 'Calm sun-warmed cream notebook with umber-bronze accents',
    preview: {
      canvas: '#F5F0E6',
      chrome: '#FAF6ED',
      card: '#FFF9EF',
      inner: '#F0E8D9',
      elevated: '#E5D9C3',
      borderSubtle: '#E6DCC9',
      border: '#D6C6AD',
      text: '#2B2118',
      accent: '#9A6A3A',
      onAccent: '#FFFFFF',
    },
  },
  {
    id: 'porcelain-blue',
    name: 'Porcelain Blue',
    mode: 'light',
    description: 'Breezy porcelain sky wash with crisp white cards and slate blue',
    preview: {
      canvas: '#F0F5FC',
      chrome: '#F8FBFF',
      card: '#FFFFFF',
      inner: '#E7EFF9',
      elevated: '#DCE7F5',
      borderSubtle: '#DFEAFA',
      border: '#C8D8EE',
      text: '#102033',
      accent: '#477DBB',
      onAccent: '#FFFFFF',
    },
  },
  {
    id: 'sage-linen',
    name: 'Sage Linen',
    mode: 'light',
    description: 'Botanical pale sage linen paired with crisp white surfaces',
    preview: {
      canvas: '#F1F5EF',
      chrome: '#F9FBF7',
      card: '#FFFFFF',
      inner: '#E8EFE5',
      elevated: '#DCE6D8',
      borderSubtle: '#E1E9DD',
      border: '#C9D7C4',
      text: '#162419',
      accent: '#63896B',
      onAccent: '#0D1910',
    },
  },
  {
    id: 'rose-blush',
    name: 'Rose Blush',
    mode: 'light',
    description: 'Soft rosewater tint with pure white cards and muted berry rose',
    preview: {
      canvas: '#FBF0F3',
      chrome: '#FFF8FA',
      card: '#FFFFFF',
      inner: '#F5E5EA',
      elevated: '#ECD6DD',
      borderSubtle: '#F1DFE5',
      border: '#E2C6CF',
      text: '#2C161D',
      accent: '#C16F85',
      onAccent: '#1B0B11',
    },
  },
  {
    id: 'lilac-haze',
    name: 'Lilac Haze',
    mode: 'light',
    description: 'Delicate wisteria mist with crisp white cards and iris lilac',
    preview: {
      canvas: '#F4F0FA',
      chrome: '#FAF8FD',
      card: '#FFFFFF',
      inner: '#EBE4F5',
      elevated: '#DFD5EE',
      borderSubtle: '#E5DDF1',
      border: '#CFC2E4',
      text: '#1F172E',
      accent: '#8069B2',
      onAccent: '#FFFFFF',
    },
  },
  {
    id: 'apricot-cream',
    name: 'Apricot Cream',
    mode: 'light',
    description: 'Warm peach-silk canvas with soft ivory panels and terracotta',
    preview: {
      canvas: '#FFF3E9',
      chrome: '#FFF9F3',
      card: '#FFFCF8',
      inner: '#F7E7DA',
      elevated: '#EED9C7',
      borderSubtle: '#F2E0D1',
      border: '#E2C8B3',
      text: '#2D1D12',
      accent: '#C27A4A',
      onAccent: '#1E1007',
    },
  },
  {
    id: 'soft-lemon',
    name: 'Soft Lemon',
    mode: 'light',
    description: 'Gentle chamomile sunlight with warm ivory panels and olive gold',
    preview: {
      canvas: '#F7F5E8',
      chrome: '#FCFBF2',
      card: '#FFFDF4',
      inner: '#EFEBD7',
      elevated: '#E4DFC4',
      borderSubtle: '#EAE5CE',
      border: '#D8D0B0',
      text: '#252212',
      accent: '#9A873A',
      onAccent: '#191606',
    },
  },
] as const;

export const LEGACY_SURFACE_ALIASES: Record<string, SurfaceThemeId> = {
  midnight: 'obsidian-blue',
  obsidian: 'graphite-silver',
  forest: 'deep-forest',
  dusk: 'midnight-violet',
  burgundy: 'burgundy-noir',
  ocean: 'dark-teal',
  espresso: 'espresso-bronze',
  slate: 'arctic-blue',
  daylight: 'cloud-white',
  paper: 'warm-paper',
  nordic: 'cloud-white',
  matcha: 'warm-paper',
  apricot: 'warm-paper',
  lavender: 'cloud-white',
  rosewood: 'warm-paper',
  seafoam: 'cloud-white',
};

const SURFACE_MAP = new Map<string, SurfaceThemeOption>(
  SURFACE_THEMES.map((item) => [item.id, item])
);

export const LIGHT_SURFACE_IDS: readonly SurfaceThemeId[] = SURFACE_THEMES.filter(
  (t) => t.mode === 'light'
).map((t) => t.id);

export const DARK_SURFACE_IDS: readonly SurfaceThemeId[] = SURFACE_THEMES.filter(
  (t) => t.mode === 'dark'
).map((t) => t.id);

export function normalizeSurfaceId(rawId: string | null | undefined): SurfaceThemeId | null {
  if (!rawId) return null;
  if (SURFACE_MAP.has(rawId)) return rawId as SurfaceThemeId;
  if (Object.prototype.hasOwnProperty.call(LEGACY_SURFACE_ALIASES, rawId)) {
    return LEGACY_SURFACE_ALIASES[rawId];
  }
  return null;
}

export function isLightSurfaceId(id: string | null | undefined): boolean {
  const normalized = normalizeSurfaceId(id);
  if (!normalized) return false;
  return SURFACE_MAP.get(normalized)?.mode === 'light';
}

export function getSurfaceTheme(id: string | null | undefined): SurfaceThemeOption {
  const normalized = normalizeSurfaceId(id);
  if (normalized && SURFACE_MAP.has(normalized)) {
    return SURFACE_MAP.get(normalized)!;
  }
  return SURFACE_MAP.get(DEFAULT_SURFACE)!;
}

export interface ThemePreferences {
  surface: SurfaceThemeId;
  mode: ThemeMode;
}

export function resolveThemePreferences(params: {
  rawMode?: string | null;
  rawSurface?: string | null;
}): ThemePreferences {
  const normalized = normalizeSurfaceId(params.rawSurface);
  if (normalized) {
    const surf = SURFACE_MAP.get(normalized)!;
    return {
      surface: surf.id,
      mode: surf.mode,
    };
  }
  const mode: ThemeMode = params.rawMode === 'light' ? 'light' : 'dark';
  return {
    surface: mode === 'light' ? DEFAULT_LIGHT_SURFACE : DEFAULT_DARK_SURFACE,
    mode,
  };
}

export function toggleModeSurface(params: {
  currentMode: ThemeMode;
  lastDarkSurface?: string | null;
  lastLightSurface?: string | null;
}): SurfaceThemeOption {
  if (params.currentMode === 'dark') {
    const candidate = getSurfaceTheme(params.lastLightSurface);
    return candidate.mode === 'light'
      ? candidate
      : getSurfaceTheme(DEFAULT_LIGHT_SURFACE);
  }
  const candidate = getSurfaceTheme(params.lastDarkSurface);
  return candidate.mode === 'dark'
    ? candidate
    : getSurfaceTheme(DEFAULT_DARK_SURFACE);
}
