export type ThemeMode = 'dark' | 'light';

export type ThemeCategory =
  | 'eye-comfort'
  | 'signature'
  | 'cyber-neon'
  | 'tactical-earth'
  | 'royale-cosmic'
  | 'classic-dark'
  | 'light';

export const THEME_CATEGORY_LABELS: Record<ThemeCategory, string> = {
  'eye-comfort': 'Eye Comfort (Dark)',
  'classic-dark': 'Classic Dark',
  signature: 'Signature Dark',
  'cyber-neon': 'Cyber & Neon',
  'tactical-earth': 'Tactical & Earth',
  'royale-cosmic': 'Royale, Luxury & Cosmic',
  light: 'Light Themes',
};

export type SurfaceThemeId =
  // Classic Dark (14 existing)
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
  // Signature Dark (16 new)
  | 'championship-gold'
  | 'knockout-crimson'
  | 'venom-emerald'
  | 'cyber-cobalt'
  | 'phantom-violet'
  | 'volcanic-blaze'
  | 'arctic-mint'
  | 'tokyo-neon-rose'
  | 'titanium-monochrome'
  | 'volt-acid-lime'
  | 'royal-sapphire'
  | 'solar-amber'
  | 'synthwave-fuchsia'
  | 'hyper-cyan'
  | 'shadow-indigo'
  | 'molten-magma'
  // Cyber & Neon (3 new)
  | 'neon-coral'
  | 'electric-mint'
  | 'laser-canary'
  // Tactical & Earth (3 new)
  | 'sahara-sand'
  | 'tactical-olive'
  | 'nordic-slate'
  // Royale, Luxury & Cosmic (4 new)
  | 'velvet-ruby'
  | 'antique-bronze'
  | 'imperial-jade'
  | 'astral-lilac'
  | 'doctor-doom'
  | 'iron-man-mark-7'
  | 'iron-man-mark-85'
  | 'thor-stormbreaker'
  // Light (13 total: 8 existing + 5 eye-comfort matte paper)
  | 'cloud-white'
  | 'warm-paper'
  | 'porcelain-blue'
  | 'sage-linen'
  | 'rose-blush'
  | 'lilac-haze'
  | 'apricot-cream'
  | 'soft-lemon'
  // Eye Comfort Dark (10 new)
  | 'slate-ivory'
  | 'charcoal-sage'
  | 'cocoa-linen'
  | 'nord-dusk'
  | 'matcha-slate'
  | 'mist-cobalt'
  | 'plum-dusk'
  | 'moss-stone'
  | 'sandstone-night'
  | 'harbor-teal'
  // Eye Comfort Light / Matte Paper (5 new)
  | 'alabaster-ink'
  | 'oatmeal-serif'
  | 'mist-eucalyptus'
  | 'horizon-paper'
  | 'chalk-lavender';

export interface SurfaceThemeOption {
  id: SurfaceThemeId;
  name: string;
  mode: ThemeMode;
  category: ThemeCategory;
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

export type FontScaleId = 'default' | 'comfortable' | 'large';
export type FontWeightId = 'default' | 'medium' | 'bold';

export const TYPOGRAPHY_STORAGE_KEYS = {
  SCALE: 'ruvo_font_scale_v1',
  WEIGHT: 'ruvo_font_weight_v1',
} as const;

export const DEFAULT_FONT_SCALE: FontScaleId = 'default';
export const DEFAULT_FONT_WEIGHT: FontWeightId = 'default';

export interface TypographyOption<T extends string> {
  id: T;
  label: string;
  description: string;
}

export const FONT_SCALE_OPTIONS: readonly TypographyOption<FontScaleId>[] = [
  { id: 'default', label: 'Standard', description: 'Compact 100% layout scale' },
  { id: 'comfortable', label: 'Larger', description: 'Comfortable 106% text size' },
  { id: 'large', label: 'XL', description: 'Extra-readable 112.5% text size' },
] as const;

export const FONT_WEIGHT_OPTIONS: readonly TypographyOption<FontWeightId>[] = [
  { id: 'default', label: 'Regular', description: 'Balanced default font weights' },
  { id: 'medium', label: 'Crisp', description: 'Slightly stronger medium emphasis' },
  { id: 'bold', label: 'Bold', description: 'Bolder high-contrast readability' },
] as const;

export interface TypographyPreferences {
  scale: FontScaleId;
  weight: FontWeightId;
}

export function normalizeFontScale(raw: string | null | undefined): FontScaleId {
  if (raw === 'comfortable' || raw === 'large') return raw;
  return 'default';
}

export function normalizeFontWeight(raw: string | null | undefined): FontWeightId {
  if (raw === 'medium' || raw === 'bold') return raw;
  return 'default';
}

export function resolveTypographyPreferences(params: {
  rawScale?: string | null;
  rawWeight?: string | null;
}): TypographyPreferences {
  return {
    scale: normalizeFontScale(params.rawScale),
    weight: normalizeFontWeight(params.rawWeight),
  };
}

export const SURFACE_THEMES: readonly SurfaceThemeOption[] = [
  // --- Classic Dark Themes (14 existing) ---
  {
    id: 'obsidian-blue',
    name: 'Obsidian Blue',
    mode: 'dark',
    category: 'classic-dark',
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
    category: 'classic-dark',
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
    category: 'classic-dark',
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
    category: 'classic-dark',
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
    category: 'classic-dark',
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
    category: 'classic-dark',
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
    category: 'classic-dark',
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
    category: 'classic-dark',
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
    category: 'classic-dark',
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
    category: 'classic-dark',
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
    category: 'classic-dark',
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
    category: 'classic-dark',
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
    category: 'classic-dark',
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
    category: 'classic-dark',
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

  // --- Signature Dark Themes (16 new) ---
  {
    id: 'championship-gold',
    name: 'Championship Gold',
    mode: 'dark',
    category: 'signature',
    description: 'Jet obsidian charcoal paired with refined champagne gold',
    preview: {
      canvas: '#0B0B0E',
      chrome: '#0F0F13',
      card: '#121217',
      inner: '#14141A',
      elevated: '#181820',
      borderSubtle: '#1E1E27',
      border: '#2B2B38',
      text: '#F7F5EE',
      accent: '#D4B26F',
      onAccent: '#0B0B0E',
    },
  },
  {
    id: 'knockout-crimson',
    name: 'Knockout Crimson',
    mode: 'dark',
    category: 'signature',
    description: 'Smoked dark rose-black canvas ignited by electric crimson',
    preview: {
      canvas: '#0D090B',
      chrome: '#120C0F',
      card: '#161013',
      inner: '#1A1216',
      elevated: '#22171C',
      borderSubtle: '#281B21',
      border: '#39252E',
      text: '#FFF1F3',
      accent: '#F43F5E',
      onAccent: '#0D090B',
    },
  },
  {
    id: 'venom-emerald',
    name: 'Venom Emerald',
    mode: 'dark',
    category: 'signature',
    description: 'Stealth dark jade base charged with sharp emerald highlights',
    preview: {
      canvas: '#080D0B',
      chrome: '#0C1310',
      card: '#0F1714',
      inner: '#121C18',
      elevated: '#17241F',
      borderSubtle: '#1C2C26',
      border: '#273D34',
      text: '#ECFDF5',
      accent: '#10B981',
      onAccent: '#080D0B',
    },
  },
  {
    id: 'cyber-cobalt',
    name: 'Cyber Cobalt',
    mode: 'dark',
    category: 'signature',
    description: 'Midnight blue-black cockpit lit with crisp sky-cobalt cyan',
    preview: {
      canvas: '#080C11',
      chrome: '#0B1118',
      card: '#0F151E',
      inner: '#121924',
      elevated: '#17202E',
      borderSubtle: '#1C2738',
      border: '#28384F',
      text: '#F0F9FF',
      accent: '#38BDF8',
      onAccent: '#080C11',
    },
  },
  {
    id: 'phantom-violet',
    name: 'Phantom Violet',
    mode: 'dark',
    category: 'signature',
    description: 'Deep shadow plum with luminous electric phantom violet',
    preview: {
      canvas: '#0B0811',
      chrome: '#100C18',
      card: '#14101D',
      inner: '#181324',
      elevated: '#1F192E',
      borderSubtle: '#261E38',
      border: '#362A4F',
      text: '#F5F3FF',
      accent: '#A855F7',
      onAccent: '#0B0811',
    },
  },
  {
    id: 'volcanic-blaze',
    name: 'Volcanic Blaze',
    mode: 'dark',
    category: 'signature',
    description: 'Dark volcanic soot warmed by crisp blaze orange controls',
    preview: {
      canvas: '#0E0A08',
      chrome: '#130E0B',
      card: '#17120F',
      inner: '#1C1512',
      elevated: '#241B17',
      borderSubtle: '#2B211C',
      border: '#3D2E27',
      text: '#FFF7ED',
      accent: '#F97316',
      onAccent: '#0E0A08',
    },
  },
  {
    id: 'arctic-mint',
    name: 'Arctic Mint',
    mode: 'dark',
    category: 'signature',
    description: 'Crisp glacier obsidian balanced with cool arctic mint-teal',
    preview: {
      canvas: '#080D0E',
      chrome: '#0C1214',
      card: '#0F1719',
      inner: '#121C1E',
      elevated: '#172326',
      borderSubtle: '#1D2B2F',
      border: '#283C41',
      text: '#F0FDFA',
      accent: '#14B8A6',
      onAccent: '#080D0E',
    },
  },
  {
    id: 'tokyo-neon-rose',
    name: 'Tokyo Neon Rose',
    mode: 'dark',
    category: 'signature',
    description: 'After-hours dark plum-charcoal with vibrant Tokyo neon rose',
    preview: {
      canvas: '#0D080C',
      chrome: '#120C11',
      card: '#171015',
      inner: '#1C131A',
      elevated: '#241821',
      borderSubtle: '#2B1D28',
      border: '#3D2838',
      text: '#FDF2F8',
      accent: '#EC4899',
      onAccent: '#0D080C',
    },
  },
  {
    id: 'titanium-monochrome',
    name: 'Titanium Monochrome',
    mode: 'dark',
    category: 'signature',
    description: 'Pure studio carbon with razor-sharp titanium silver accents',
    preview: {
      canvas: '#09090B',
      chrome: '#0E0E11',
      card: '#121215',
      inner: '#16161A',
      elevated: '#1C1C21',
      borderSubtle: '#232329',
      border: '#31313A',
      text: '#FAFAFA',
      accent: '#E4E4E7',
      onAccent: '#09090B',
    },
  },
  {
    id: 'volt-acid-lime',
    name: 'Volt Acid Lime',
    mode: 'dark',
    category: 'signature',
    description: 'Dark olive-carbon canvas sparked by high-energy acid lime',
    preview: {
      canvas: '#0A0D07',
      chrome: '#0E120A',
      card: '#12170E',
      inner: '#161C11',
      elevated: '#1C2416',
      borderSubtle: '#232C1B',
      border: '#313E26',
      text: '#F7FEE7',
      accent: '#A3E635',
      onAccent: '#0A0D07',
    },
  },
  {
    id: 'royal-sapphire',
    name: 'Royal Sapphire',
    mode: 'dark',
    category: 'signature',
    description: 'Deep sapphire velvet night anchored by bold royal blue',
    preview: {
      canvas: '#070B14',
      chrome: '#0B111E',
      card: '#0F1728',
      inner: '#131D33',
      elevated: '#1A2742',
      borderSubtle: '#203052',
      border: '#2B406D',
      text: '#EFF6FF',
      accent: '#2563EB',
      onAccent: '#FFFFFF',
    },
  },
  {
    id: 'solar-amber',
    name: 'Solar Amber',
    mode: 'dark',
    category: 'signature',
    description: 'Warm dark espresso-charcoal illuminated by crisp solar amber',
    preview: {
      canvas: '#0E0B06',
      chrome: '#130F08',
      card: '#18130A',
      inner: '#1E180D',
      elevated: '#261F11',
      borderSubtle: '#2E2615',
      border: '#41351D',
      text: '#FFFBEB',
      accent: '#F59E0B',
      onAccent: '#0E0B06',
    },
  },
  {
    id: 'synthwave-fuchsia',
    name: 'Synthwave Fuchsia',
    mode: 'dark',
    category: 'signature',
    description: 'Retro-modern dark violet void with glowing synthwave fuchsia',
    preview: {
      canvas: '#0E0712',
      chrome: '#130A19',
      card: '#180D1F',
      inner: '#1F1128',
      elevated: '#271633',
      borderSubtle: '#301B3F',
      border: '#432558',
      text: '#FDF4FF',
      accent: '#D946EF',
      onAccent: '#0E0712',
    },
  },
  {
    id: 'hyper-cyan',
    name: 'Hyper Cyan',
    mode: 'dark',
    category: 'signature',
    description: 'Abyssal deep-sea slate cut through with electric hyper cyan',
    preview: {
      canvas: '#060D10',
      chrome: '#091216',
      card: '#0C181D',
      inner: '#101F26',
      elevated: '#142730',
      borderSubtle: '#19313C',
      border: '#234453',
      text: '#ECFEFF',
      accent: '#06B6D4',
      onAccent: '#060D10',
    },
  },
  {
    id: 'shadow-indigo',
    name: 'Shadow Indigo',
    mode: 'dark',
    category: 'signature',
    description: 'Deep nocturnal indigo with refined electric indigo highlights',
    preview: {
      canvas: '#080812',
      chrome: '#0C0C19',
      card: '#101020',
      inner: '#141428',
      elevated: '#1A1A33',
      borderSubtle: '#20203F',
      border: '#2D2D57',
      text: '#EEF2FF',
      accent: '#6366F1',
      onAccent: '#080812',
    },
  },
  {
    id: 'molten-magma',
    name: 'Molten Magma',
    mode: 'dark',
    category: 'signature',
    description: 'Dark volcanic iron backdrop powered by sharp molten red',
    preview: {
      canvas: '#0F0808',
      chrome: '#140B0B',
      card: '#190E0E',
      inner: '#201212',
      elevated: '#291818',
      borderSubtle: '#321D1D',
      border: '#462828',
      text: '#FEF2F2',
      accent: '#EF4444',
      onAccent: '#0F0808',
    },
  },

  // --- Cyber & Neon (3 new) ---
  {
    id: 'neon-coral',
    name: 'Neon Coral',
    mode: 'dark',
    category: 'cyber-neon',
    description: 'Dark berry-noir canvas lifted by vibrant neon coral',
    preview: {
      canvas: '#0F070A',
      chrome: '#150A0E',
      card: '#1A0D13',
      inner: '#201118',
      elevated: '#29161F',
      borderSubtle: '#321B26',
      border: '#462535',
      text: '#FFF1F4',
      accent: '#FF5376',
      onAccent: '#0F070A',
    },
  },
  {
    id: 'electric-mint',
    name: 'Electric Mint',
    mode: 'dark',
    category: 'cyber-neon',
    description: 'Ultra-dark emerald slate accented with crisp electric mint',
    preview: {
      canvas: '#060E0A',
      chrome: '#09140E',
      card: '#0C1912',
      inner: '#102018',
      elevated: '#15291F',
      borderSubtle: '#1A3226',
      border: '#254635',
      text: '#ECFDF6',
      accent: '#0DF2A9',
      onAccent: '#060E0A',
    },
  },
  {
    id: 'laser-canary',
    name: 'Laser Canary',
    mode: 'dark',
    category: 'cyber-neon',
    description: 'Dark matte obsidian lit by high-contrast laser canary yellow',
    preview: {
      canvas: '#0E0D06',
      chrome: '#141209',
      card: '#19170B',
      inner: '#201E0E',
      elevated: '#282512',
      borderSubtle: '#312E16',
      border: '#45401F',
      text: '#FEFCE8',
      accent: '#FFEA00',
      onAccent: '#0E0D06',
    },
  },

  // --- Tactical & Earth (3 new) ---
  {
    id: 'sahara-sand',
    name: 'Sahara Sand',
    mode: 'dark',
    category: 'tactical-earth',
    description: 'Grounded dark umber base warmed by sunlit Sahara sand',
    preview: {
      canvas: '#0D0B09',
      chrome: '#120F0D',
      card: '#171410',
      inner: '#1E1A15',
      elevated: '#26211B',
      borderSubtle: '#2F2921',
      border: '#42392E',
      text: '#FAF6F0',
      accent: '#E0A96D',
      onAccent: '#0D0B09',
    },
  },
  {
    id: 'tactical-olive',
    name: 'Tactical Olive',
    mode: 'dark',
    category: 'tactical-earth',
    description: 'Field-ready dark forest charcoal with crisp tactical olive',
    preview: {
      canvas: '#0A0D07',
      chrome: '#0E130A',
      card: '#12180E',
      inner: '#172012',
      elevated: '#1E2918',
      borderSubtle: '#25321D',
      border: '#344629',
      text: '#F7FEE7',
      accent: '#84CC16',
      onAccent: '#0A0D07',
    },
  },
  {
    id: 'nordic-slate',
    name: 'Nordic Slate',
    mode: 'dark',
    category: 'tactical-earth',
    description: 'Minimalist dark fjord slate with cool frosted silver-blue',
    preview: {
      canvas: '#080A0D',
      chrome: '#0C0F14',
      card: '#10141A',
      inner: '#141A22',
      elevated: '#1A222C',
      borderSubtle: '#202A37',
      border: '#2D3B4D',
      text: '#F1F5F9',
      accent: '#94A3B8',
      onAccent: '#080A0D',
    },
  },

  // --- Royale, Luxury & Cosmic (4 new) ---
  {
    id: 'velvet-ruby',
    name: 'Velvet Ruby',
    mode: 'dark',
    category: 'royale-cosmic',
    description: 'Opulent dark garnet velvet finished with royal ruby rose',
    preview: {
      canvas: '#0D0608',
      chrome: '#13090C',
      card: '#180B10',
      inner: '#200E15',
      elevated: '#29121B',
      borderSubtle: '#321621',
      border: '#461F2E',
      text: '#FFF1F4',
      accent: '#BE123C',
      onAccent: '#FFFFFF',
    },
  },
  {
    id: 'antique-bronze',
    name: 'Antique Bronze',
    mode: 'dark',
    category: 'royale-cosmic',
    description: 'Rich espresso walnut dark base paired with antique bronze',
    preview: {
      canvas: '#0D0906',
      chrome: '#120D09',
      card: '#17110C',
      inner: '#1E1610',
      elevated: '#261C14',
      borderSubtle: '#2F2319',
      border: '#423123',
      text: '#FAF3EB',
      accent: '#C78D52',
      onAccent: '#0D0906',
    },
  },
  {
    id: 'imperial-jade',
    name: 'Imperial Jade',
    mode: 'dark',
    category: 'royale-cosmic',
    description: 'Deep malachite obsidian accented with rich imperial jade',
    preview: {
      canvas: '#060D0A',
      chrome: '#09130F',
      card: '#0C1914',
      inner: '#10201A',
      elevated: '#152922',
      borderSubtle: '#1A332A',
      border: '#24473A',
      text: '#ECFDF5',
      accent: '#059669',
      onAccent: '#060D0A',
    },
  },
  {
    id: 'astral-lilac',
    name: 'Astral Lilac',
    mode: 'dark',
    category: 'royale-cosmic',
    description: 'Cosmic midnight amethyst framed with luminous astral lilac',
    preview: {
      canvas: '#0A0810',
      chrome: '#0F0C16',
      card: '#13101C',
      inner: '#181424',
      elevated: '#1F1A2E',
      borderSubtle: '#262038',
      border: '#352D4F',
      text: '#F5F3FF',
      accent: '#B794F4',
      onAccent: '#0A0810',
    },
  },
  {
    id: 'doctor-doom',
    name: 'Doctor Doom',
    mode: 'dark',
    category: 'royale-cosmic',
    description: 'Forged Latverian iron, FBM storm clouds, stepped lightning & titanium chronometer',
    preview: {
      canvas: '#050706',
      chrome: '#080B0A',
      card: '#0C100E',
      inner: '#111714',
      elevated: '#171F1B',
      borderSubtle: '#1E2723',
      border: '#2D3A34',
      text: '#E9EFEA',
      accent: '#28C76F',
      onAccent: '#041009',
    },
  },
  {
    id: 'iron-man-mark-7',
    name: 'Iron Man · Mark VII',
    mode: 'dark',
    category: 'royale-cosmic',
    description: 'The Avengers (2012) hot-rod crimson, brushed brass gold & circular arc-reactor watches',
    preview: {
      canvas: '#0B0607',
      chrome: '#0F0809',
      card: '#140B0C',
      inner: '#1C1012',
      elevated: '#261518',
      borderSubtle: '#2C181B',
      border: '#3F2227',
      text: '#F7EFE7',
      accent: '#D4AF37',
      onAccent: '#0B0607',
    },
  },
  {
    id: 'iron-man-mark-85',
    name: 'Iron Man · Mark LXXXV',
    mode: 'dark',
    category: 'royale-cosmic',
    description: 'Avengers: Endgame (2019) deep oxblood, warm metallic gold & hexagonal nano watches',
    preview: {
      canvas: '#090507',
      chrome: '#0D070A',
      card: '#120A0E',
      inner: '#1A0F14',
      elevated: '#24141B',
      borderSubtle: '#2A1720',
      border: '#3E212D',
      text: '#FBF4EC',
      accent: '#EAB949',
      onAccent: '#090507',
    },
  },
  {
    id: 'thor-stormbreaker',
    name: 'Thor · God of Thunder',
    mode: 'dark',
    category: 'royale-cosmic',
    description: 'Hammered Uru steel, burnished gold, maritime storm clouds & dual-ring Stormbreaker watch',
    preview: {
      canvas: '#05080F',
      chrome: '#080C16',
      card: '#0B121F',
      inner: '#10192A',
      elevated: '#162238',
      borderSubtle: '#1C2A42',
      border: '#2A3E5E',
      text: '#EDF2F9',
      accent: '#3B9EFF',
      onAccent: '#050A14',
    },
  },

  // --- Light Themes (8 clean daylight options) ---
  {
    id: 'cloud-white',
    name: 'Cloud White',
    mode: 'light',
    category: 'light',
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
    category: 'light',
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
    category: 'light',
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
    category: 'light',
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
    category: 'light',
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
    category: 'light',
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
    category: 'light',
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
    category: 'light',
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
  // --- Eye Comfort Dark (10 new, calibrated low-strain contrast & muted accents) ---
  {
    id: 'slate-ivory',
    name: 'Slate Ivory',
    mode: 'dark',
    category: 'eye-comfort',
    description: 'Soft dark slate with ivory ink and calm sky-blue accents',
    preview: {
      canvas: '#14171B',
      chrome: '#181C21',
      card: '#1E2228',
      inner: '#252A32',
      elevated: '#2E343E',
      borderSubtle: '#282E36',
      border: '#373F4A',
      text: '#E4E7EC',
      accent: '#7AA8E8',
      onAccent: '#11161D',
    },
  },
  {
    id: 'charcoal-sage',
    name: 'Charcoal Sage',
    mode: 'dark',
    category: 'eye-comfort',
    description: 'Low-glare green charcoal with soft eucalyptus sage accents',
    preview: {
      canvas: '#141816',
      chrome: '#181D1A',
      card: '#1D2320',
      inner: '#242C28',
      elevated: '#2D3631',
      borderSubtle: '#27302B',
      border: '#36423B',
      text: '#E3E9E5',
      accent: '#82BA9B',
      onAccent: '#101814',
    },
  },
  {
    id: 'cocoa-linen',
    name: 'Cocoa Linen',
    mode: 'dark',
    category: 'eye-comfort',
    description: 'Warm low-blue-light espresso charcoal with oat linen ink',
    preview: {
      canvas: '#1A1614',
      chrome: '#1F1B18',
      card: '#25201D',
      inner: '#2E2824',
      elevated: '#38312C',
      borderSubtle: '#322B27',
      border: '#423933',
      text: '#EFE9E3',
      accent: '#C99E76',
      onAccent: '#1A120B',
    },
  },
  {
    id: 'nord-dusk',
    name: 'Nord Dusk',
    mode: 'dark',
    category: 'eye-comfort',
    description: 'Ergonomic Arctic blue-gray designed for long study hours',
    preview: {
      canvas: '#1B1F27',
      chrome: '#1F242D',
      card: '#242A35',
      inner: '#2C3340',
      elevated: '#353E4D',
      borderSubtle: '#2F3746',
      border: '#3E485B',
      text: '#E5E9F0',
      accent: '#81A1C1',
      onAccent: '#141820',
    },
  },
  {
    id: 'matcha-slate',
    name: 'Matcha Slate',
    mode: 'dark',
    category: 'eye-comfort',
    description: 'Soothing muted olive slate with calm green-tea accents',
    preview: {
      canvas: '#151916',
      chrome: '#191E1A',
      card: '#1F2520',
      inner: '#262E28',
      elevated: '#2F3831',
      borderSubtle: '#2A322B',
      border: '#39443B',
      text: '#E5ECE4',
      accent: '#96B87A',
      onAccent: '#131A0E',
    },
  },
  {
    id: 'mist-cobalt',
    name: 'Mist Cobalt',
    mode: 'dark',
    category: 'eye-comfort',
    description: 'Soft navy slate paired with readable desaturated steel blue',
    preview: {
      canvas: '#121720',
      chrome: '#161C27',
      card: '#1B2230',
      inner: '#222B3C',
      elevated: '#2B364B',
      borderSubtle: '#252F42',
      border: '#34415A',
      text: '#E2E8F2',
      accent: '#6DA2DC',
      onAccent: '#0E1520',
    },
  },
  {
    id: 'plum-dusk',
    name: 'Plum Dusk',
    mode: 'dark',
    category: 'eye-comfort',
    description: 'Velvet dark mauve with muted lavender for calm focus',
    preview: {
      canvas: '#19141C',
      chrome: '#1E1822',
      card: '#231C28',
      inner: '#2C2332',
      elevated: '#362B3E',
      borderSubtle: '#302636',
      border: '#41334A',
      text: '#EDE7F0',
      accent: '#B392C9',
      onAccent: '#18101E',
    },
  },
  {
    id: 'moss-stone',
    name: 'Moss Stone',
    mode: 'dark',
    category: 'eye-comfort',
    description: 'Neutral mossy stone gray with subtle herbal green accents',
    preview: {
      canvas: '#161A17',
      chrome: '#1A1F1B',
      card: '#202521',
      inner: '#272E28',
      elevated: '#303832',
      borderSubtle: '#2A312B',
      border: '#39433B',
      text: '#E6EAE6',
      accent: '#8EA88E',
      onAccent: '#111811',
    },
  },
  {
    id: 'sandstone-night',
    name: 'Sandstone Night',
    mode: 'dark',
    category: 'eye-comfort',
    description: 'Gentle sepia charcoal with warm amber sandstone highlights',
    preview: {
      canvas: '#191612',
      chrome: '#1E1A15',
      card: '#24201A',
      inner: '#2D2720',
      elevated: '#373027',
      borderSubtle: '#312B23',
      border: '#42392F',
      text: '#F0EAE0',
      accent: '#CFA96E',
      onAccent: '#1B1408',
    },
  },
  {
    id: 'harbor-teal',
    name: 'Harbor Teal',
    mode: 'dark',
    category: 'eye-comfort',
    description: 'Tranquil slate ocean with easy-to-read sea-glass teal',
    preview: {
      canvas: '#12191C',
      chrome: '#161E22',
      card: '#1B2428',
      inner: '#222E33',
      elevated: '#2B3940',
      borderSubtle: '#263338',
      border: '#34454C',
      text: '#E2ECEF',
      accent: '#6CB2B8',
      onAccent: '#0D181A',
    },
  },
  // --- Eye Comfort Light / Matte Paper (5 new, soft non-glaring daylight palettes) ---
  {
    id: 'alabaster-ink',
    name: 'Alabaster Ink',
    mode: 'light',
    category: 'light',
    description: 'Matte textbook alabaster with crisp charcoal ink and blue accent',
    preview: {
      canvas: '#F3F4F6',
      chrome: '#F8F9FB',
      card: '#FBFBFD',
      inner: '#E8EBF0',
      elevated: '#DCE1E8',
      borderSubtle: '#E2E6EC',
      border: '#CBD2DC',
      text: '#1F2937',
      accent: '#2F66B8',
      onAccent: '#F8FAFC',
    },
  },
  {
    id: 'oatmeal-serif',
    name: 'Oatmeal Reading',
    mode: 'light',
    category: 'light',
    description: 'Warm e-reader oatmeal paper with deep walnut reading ink',
    preview: {
      canvas: '#F2ECE1',
      chrome: '#F7F3EA',
      card: '#FAF6EE',
      inner: '#E7DFD0',
      elevated: '#DBD0BC',
      borderSubtle: '#E2D9C8',
      border: '#CFC3AD',
      text: '#2E261E',
      accent: '#7E5F3E',
      onAccent: '#FBF8F3',
    },
  },
  {
    id: 'mist-eucalyptus',
    name: 'Mist Eucalyptus',
    mode: 'light',
    category: 'light',
    description: 'Soft green-tinted matte page for calm daytime focus',
    preview: {
      canvas: '#ECF2EE',
      chrome: '#F2F7F4',
      card: '#F6FAF7',
      inner: '#DFE8E2',
      elevated: '#D0DDD5',
      borderSubtle: '#D9E3DD',
      border: '#C1D1C7',
      text: '#1F2D25',
      accent: '#3D7557',
      onAccent: '#F4FAF6',
    },
  },
  {
    id: 'horizon-paper',
    name: 'Horizon Paper',
    mode: 'light',
    category: 'light',
    description: 'Cool daylight sky paper with deep navy ink and steel blue',
    preview: {
      canvas: '#EDF2F8',
      chrome: '#F3F7FB',
      card: '#F7FAFD',
      inner: '#E0E8F1',
      elevated: '#D1DCE9',
      borderSubtle: '#D9E2ED',
      border: '#C2CFDF',
      text: '#1C2736',
      accent: '#35649C',
      onAccent: '#F4F8FC',
    },
  },
  {
    id: 'chalk-lavender',
    name: 'Chalk Lavender',
    mode: 'light',
    category: 'light',
    description: 'Gentle cool lavender paper with crisp plum-charcoal text',
    preview: {
      canvas: '#F1EEF6',
      chrome: '#F6F4FA',
      card: '#F9F7FC',
      inner: '#E5E0EE',
      elevated: '#D7D0E4',
      borderSubtle: '#DFD9EA',
      border: '#C9C0D8',
      text: '#262033',
      accent: '#655299',
      onAccent: '#F7F5FB',
    },
  },
] as const;

export const DARK_THEME_CATEGORY_ORDER: readonly ThemeCategory[] = [
  'eye-comfort',
  'classic-dark',
  'signature',
  'cyber-neon',
  'tactical-earth',
  'royale-cosmic',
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
