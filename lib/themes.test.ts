import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DARK_SURFACE_IDS,
  DEFAULT_DARK_SURFACE,
  DEFAULT_LIGHT_SURFACE,
  DEFAULT_SURFACE,
  getSurfaceTheme,
  isLightSurfaceId,
  LIGHT_SURFACE_IDS,
  normalizeSurfaceId,
  resolveThemePreferences,
  SURFACE_THEMES,
  toggleModeSurface,
} from './themes.ts';

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const [bright, dark] = lumA > lumB ? [lumA, lumB] : [lumB, lumA];
  return (bright + 0.05) / (dark + 0.05);
}

test('SURFACE_THEMES provides the exact 22 curated color themes (14 dark, 8 light) with Obsidian Blue default', () => {
  assert.equal(SURFACE_THEMES.length, 22);
  assert.equal(DARK_SURFACE_IDS.length, 14);
  assert.equal(LIGHT_SURFACE_IDS.length, 8);
  assert.equal(DEFAULT_SURFACE, 'obsidian-blue');
  assert.equal(DEFAULT_DARK_SURFACE, 'obsidian-blue');
  assert.equal(DEFAULT_LIGHT_SURFACE, 'cloud-white');

  const expectedHex: Record<string, { canvas: string; card: string; accent: string }> = {
    'obsidian-blue': { canvas: '#080D18', card: '#111B2B', accent: '#3B82F6' },
    'graphite-silver': { canvas: '#101216', card: '#1A2028', accent: '#A8B4C4' },
    'deep-forest': { canvas: '#07130F', card: '#10231B', accent: '#27AE78' },
    'midnight-violet': { canvas: '#100D1C', card: '#1D1830', accent: '#8B7CF6' },
    'burgundy-noir': { canvas: '#160B12', card: '#25131D', accent: '#C45A78' },
    'dark-teal': { canvas: '#071619', card: '#10262B', accent: '#26A6A1' },
    'espresso-bronze': { canvas: '#17100C', card: '#261B15', accent: '#C18A5A' },
    'arctic-blue': { canvas: '#0B1420', card: '#172638', accent: '#7FB8E8' },
    'ember-noir': { canvas: '#15100D', card: '#241A15', accent: '#E28A5B' },
    'jade-shadow': { canvas: '#0C1512', card: '#17251E', accent: '#65B88A' },
    'orchid-night': { canvas: '#150F18', card: '#24182A', accent: '#BD86D8' },
    'rosewood-night': { canvas: '#180F14', card: '#291A22', accent: '#DB8299' },
    'deep-petrol': { canvas: '#0B1519', card: '#17262C', accent: '#68B9B5' },
    'golden-dusk': { canvas: '#17140C', card: '#292314', accent: '#D4B15F' },
    'cloud-white': { canvas: '#F5F7FB', card: '#FFFFFF', accent: '#2563EB' },
    'warm-paper': { canvas: '#F5F0E6', card: '#FFF9EF', accent: '#9A6A3A' },
    'porcelain-blue': { canvas: '#F0F5FC', card: '#FFFFFF', accent: '#477DBB' },
    'sage-linen': { canvas: '#F1F5EF', card: '#FFFFFF', accent: '#63896B' },
    'rose-blush': { canvas: '#FBF0F3', card: '#FFFFFF', accent: '#C16F85' },
    'lilac-haze': { canvas: '#F4F0FA', card: '#FFFFFF', accent: '#8069B2' },
    'apricot-cream': { canvas: '#FFF3E9', card: '#FFFCF8', accent: '#C27A4A' },
    'soft-lemon': { canvas: '#F7F5E8', card: '#FFFDF4', accent: '#9A873A' },
  };

  for (const [id, spec] of Object.entries(expectedHex)) {
    const theme = getSurfaceTheme(id);
    assert.equal(theme.id, id);
    assert.equal(theme.preview.canvas.toUpperCase(), spec.canvas);
    assert.equal(theme.preview.card.toUpperCase(), spec.card);
    assert.equal(theme.preview.accent.toUpperCase(), spec.accent);
  }
});

test('Every theme meets accessible text and primary-button contrast ratios', () => {
  for (const theme of SURFACE_THEMES) {
    assert.ok(
      contrastRatio(theme.preview.text, theme.preview.canvas) >= 7,
      `${theme.id} text on canvas contrast should be >= 7`
    );
    assert.ok(
      contrastRatio(theme.preview.text, theme.preview.card) >= 7,
      `${theme.id} text on card contrast should be >= 7`
    );
    assert.ok(
      contrastRatio(theme.preview.onAccent, theme.preview.accent) >= 4.2,
      `${theme.id} button ink on accent contrast should be >= 4.2`
    );
  }
});

test('Legacy surface IDs map cleanly and fallback resolves to Obsidian Blue', () => {
  assert.equal(normalizeSurfaceId('midnight'), 'obsidian-blue');
  assert.equal(normalizeSurfaceId('obsidian'), 'graphite-silver');
  assert.equal(normalizeSurfaceId('daylight'), 'cloud-white');
  assert.equal(normalizeSurfaceId('paper'), 'warm-paper');
  assert.equal(normalizeSurfaceId('unknown-id'), null);

  assert.equal(isLightSurfaceId('cloud-white'), true);
  assert.equal(isLightSurfaceId('warm-paper'), true);
  assert.equal(isLightSurfaceId('porcelain-blue'), true);
  assert.equal(isLightSurfaceId('sage-linen'), true);
  assert.equal(isLightSurfaceId('rose-blush'), true);
  assert.equal(isLightSurfaceId('lilac-haze'), true);
  assert.equal(isLightSurfaceId('apricot-cream'), true);
  assert.equal(isLightSurfaceId('soft-lemon'), true);
  assert.equal(isLightSurfaceId('obsidian-blue'), false);
  assert.equal(isLightSurfaceId('ember-noir'), false);
  assert.equal(isLightSurfaceId('golden-dusk'), false);

  assert.deepEqual(resolveThemePreferences({}), {
    surface: 'obsidian-blue',
    mode: 'dark',
  });
  assert.deepEqual(resolveThemePreferences({ rawSurface: 'paper' }), {
    surface: 'warm-paper',
    mode: 'light',
  });
  assert.deepEqual(resolveThemePreferences({ rawSurface: 'orchid-night' }), {
    surface: 'orchid-night',
    mode: 'dark',
  });
  assert.deepEqual(resolveThemePreferences({ rawSurface: 'apricot-cream' }), {
    surface: 'apricot-cream',
    mode: 'light',
  });
  assert.deepEqual(resolveThemePreferences({ rawMode: 'light' }), {
    surface: 'cloud-white',
    mode: 'light',
  });
});

test('toggleModeSurface preserves last chosen dark and light themes across all 22 curated options', () => {
  const toLight = toggleModeSurface({
    currentMode: 'dark',
    lastDarkSurface: 'deep-forest',
    lastLightSurface: 'sage-linen',
  });
  assert.equal(toLight.id, 'sage-linen');
  assert.equal(toLight.mode, 'light');

  const backToDark = toggleModeSurface({
    currentMode: 'light',
    lastDarkSurface: 'deep-petrol',
    lastLightSurface: 'rose-blush',
  });
  assert.equal(backToDark.id, 'deep-petrol');
  assert.equal(backToDark.mode, 'dark');

  const safeFallback = toggleModeSurface({
    currentMode: 'dark',
    lastLightSurface: 'arctic-blue',
  });
  assert.equal(safeFallback.id, 'cloud-white');
});
