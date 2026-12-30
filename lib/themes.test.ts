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
  normalizeFontScale,
  normalizeFontWeight,
  normalizeSurfaceId,
  resolveThemePreferences,
  resolveTypographyPreferences,
  SURFACE_THEMES,
  toggleModeSurface,
} from './themes.ts';
import {
  computeBezelReflectionAngle,
  computeCloudIllumination,
  computeLeaderReveal,
  computeLightningAlpha,
  computeTremorOffset,
  DOCTOR_DOOM_THEME_ID,
  fbm2D,
  generateChronometerTicks,
  generateGearTeeth,
  generateLightningBolt,
  isDoctorDoomSurface,
  normalizeDoomWatchStyle,
  computeDoomArcDashOffset,
} from './doctor-doom-fx.ts';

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

test('SURFACE_THEMES provides all 67 curated color themes (54 dark, 13 light) with Obsidian Blue default', () => {
  assert.equal(SURFACE_THEMES.length, 67);
  assert.equal(DARK_SURFACE_IDS.length, 54);
  assert.equal(LIGHT_SURFACE_IDS.length, 13);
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
    'championship-gold': { canvas: '#0B0B0E', card: '#121217', accent: '#D4B26F' },
    'knockout-crimson': { canvas: '#0D090B', card: '#161013', accent: '#F43F5E' },
    'venom-emerald': { canvas: '#080D0B', card: '#0F1714', accent: '#10B981' },
    'cyber-cobalt': { canvas: '#080C11', card: '#0F151E', accent: '#38BDF8' },
    'phantom-violet': { canvas: '#0B0811', card: '#14101D', accent: '#A855F7' },
    'volcanic-blaze': { canvas: '#0E0A08', card: '#17120F', accent: '#F97316' },
    'arctic-mint': { canvas: '#080D0E', card: '#0F1719', accent: '#14B8A6' },
    'tokyo-neon-rose': { canvas: '#0D080C', card: '#171015', accent: '#EC4899' },
    'titanium-monochrome': { canvas: '#09090B', card: '#121215', accent: '#E4E4E7' },
    'volt-acid-lime': { canvas: '#0A0D07', card: '#12170E', accent: '#A3E635' },
    'royal-sapphire': { canvas: '#070B14', card: '#0F1728', accent: '#2563EB' },
    'solar-amber': { canvas: '#0E0B06', card: '#18130A', accent: '#F59E0B' },
    'synthwave-fuchsia': { canvas: '#0E0712', card: '#180D1F', accent: '#D946EF' },
    'hyper-cyan': { canvas: '#060D10', card: '#0C181D', accent: '#06B6D4' },
    'shadow-indigo': { canvas: '#080812', card: '#101020', accent: '#6366F1' },
    'molten-magma': { canvas: '#0F0808', card: '#190E0E', accent: '#EF4444' },
    'neon-coral': { canvas: '#0F070A', card: '#1A0D13', accent: '#FF5376' },
    'electric-mint': { canvas: '#060E0A', card: '#0C1912', accent: '#0DF2A9' },
    'laser-canary': { canvas: '#0E0D06', card: '#19170B', accent: '#FFEA00' },
    'sahara-sand': { canvas: '#0D0B09', card: '#171410', accent: '#E0A96D' },
    'tactical-olive': { canvas: '#0A0D07', card: '#12180E', accent: '#84CC16' },
    'nordic-slate': { canvas: '#080A0D', card: '#10141A', accent: '#94A3B8' },
    'velvet-ruby': { canvas: '#0D0608', card: '#180B10', accent: '#BE123C' },
    'antique-bronze': { canvas: '#0D0906', card: '#17110C', accent: '#C78D52' },
    'imperial-jade': { canvas: '#060D0A', card: '#0C1914', accent: '#059669' },
    'astral-lilac': { canvas: '#0A0810', card: '#13101C', accent: '#B794F4' },
    'doctor-doom': { canvas: '#050706', card: '#0C100E', accent: '#28C76F' },
    'iron-man-mark-7': { canvas: '#0B0607', card: '#140B0C', accent: '#D4AF37' },
    'iron-man-mark-85': { canvas: '#090507', card: '#120A0E', accent: '#EAB949' },
    'thor-stormbreaker': { canvas: '#05080F', card: '#0B121F', accent: '#3B9EFF' },
    'cloud-white': { canvas: '#F5F7FB', card: '#FFFFFF', accent: '#2563EB' },
    'warm-paper': { canvas: '#F5F0E6', card: '#FFF9EF', accent: '#9A6A3A' },
    'porcelain-blue': { canvas: '#F0F5FC', card: '#FFFFFF', accent: '#477DBB' },
    'sage-linen': { canvas: '#F1F5EF', card: '#FFFFFF', accent: '#63896B' },
    'rose-blush': { canvas: '#FBF0F3', card: '#FFFFFF', accent: '#C16F85' },
    'lilac-haze': { canvas: '#F4F0FA', card: '#FFFFFF', accent: '#8069B2' },
    'apricot-cream': { canvas: '#FFF3E9', card: '#FFFCF8', accent: '#C27A4A' },
    'soft-lemon': { canvas: '#F7F5E8', card: '#FFFDF4', accent: '#9A873A' },
    // 10 Eye Comfort Dark
    'slate-ivory': { canvas: '#14171B', card: '#1E2228', accent: '#7AA8E8' },
    'charcoal-sage': { canvas: '#141816', card: '#1D2320', accent: '#82BA9B' },
    'cocoa-linen': { canvas: '#1A1614', card: '#25201D', accent: '#C99E76' },
    'nord-dusk': { canvas: '#1B1F27', card: '#242A35', accent: '#81A1C1' },
    'matcha-slate': { canvas: '#151916', card: '#1F2520', accent: '#96B87A' },
    'mist-cobalt': { canvas: '#121720', card: '#1B2230', accent: '#6DA2DC' },
    'plum-dusk': { canvas: '#19141C', card: '#231C28', accent: '#B392C9' },
    'moss-stone': { canvas: '#161A17', card: '#202521', accent: '#8EA88E' },
    'sandstone-night': { canvas: '#191612', card: '#24201A', accent: '#CFA96E' },
    'harbor-teal': { canvas: '#12191C', card: '#1B2428', accent: '#6CB2B8' },
    // 5 Eye Comfort Light Matte Paper
    'alabaster-ink': { canvas: '#F3F4F6', card: '#FBFBFD', accent: '#2F66B8' },
    'oatmeal-serif': { canvas: '#F2ECE1', card: '#FAF6EE', accent: '#7E5F3E' },
    'mist-eucalyptus': { canvas: '#ECF2EE', card: '#F6FAF7', accent: '#3D7557' },
    'horizon-paper': { canvas: '#EDF2F8', card: '#F7FAFD', accent: '#35649C' },
    'chalk-lavender': { canvas: '#F1EEF6', card: '#F9F7FC', accent: '#655299' },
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
  assert.equal(isLightSurfaceId('championship-gold'), false);
  assert.equal(isLightSurfaceId('astral-lilac'), false);

  assert.deepEqual(resolveThemePreferences({}), {
    surface: 'obsidian-blue',
    mode: 'dark',
  });
  assert.deepEqual(resolveThemePreferences({ rawSurface: 'paper' }), {
    surface: 'warm-paper',
    mode: 'light',
  });
  assert.deepEqual(resolveThemePreferences({ rawSurface: 'championship-gold' }), {
    surface: 'championship-gold',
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

test('toggleModeSurface preserves last chosen dark and light themes across all 48 curated options', () => {
  const toLight = toggleModeSurface({
    currentMode: 'dark',
    lastDarkSurface: 'championship-gold',
    lastLightSurface: 'sage-linen',
  });
  assert.equal(toLight.id, 'sage-linen');
  assert.equal(toLight.mode, 'light');

  const backToDark = toggleModeSurface({
    currentMode: 'light',
    lastDarkSurface: 'electric-mint',
    lastLightSurface: 'rose-blush',
  });
  assert.equal(backToDark.id, 'electric-mint');
  assert.equal(backToDark.mode, 'dark');

  const safeFallback = toggleModeSurface({
    currentMode: 'dark',
    lastLightSurface: 'arctic-blue',
  });
  assert.equal(safeFallback.id, 'cloud-white');
});

test('Typography preference normalizers validate scale and weight cleanly', () => {
  assert.equal(normalizeFontScale('comfortable'), 'comfortable');
  assert.equal(normalizeFontScale('large'), 'large');
  assert.equal(normalizeFontScale('huge'), 'default');
  assert.equal(normalizeFontScale(null), 'default');

  assert.equal(normalizeFontWeight('medium'), 'medium');
  assert.equal(normalizeFontWeight('bold'), 'bold');
  assert.equal(normalizeFontWeight('ultra'), 'default');
  assert.equal(normalizeFontWeight(undefined), 'default');

  assert.deepEqual(
    resolveTypographyPreferences({ rawScale: 'large', rawWeight: 'bold' }),
    { scale: 'large', weight: 'bold' }
  );
  assert.deepEqual(resolveTypographyPreferences({}), {
    scale: 'default',
    weight: 'default',
  });
});

test('Doctor Doom lightning generator produces valid branching bolts and flicker envelope', () => {
  assert.equal(isDoctorDoomSurface(DOCTOR_DOOM_THEME_ID), true);
  assert.equal(isDoctorDoomSurface('obsidian-blue'), false);
  assert.equal(isDoctorDoomSurface(null), false);

  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const segments = generateLightningBolt(10, 20, 210, 180, {
    generations: 4,
    branchChance: 0.9,
    baseWidth: 2.2,
    rng,
  });
  assert.ok(segments.length >= 2, 'should emit main bolt and at least one branch');
  const main = segments[0];
  assert.equal(main.isBranch, false);
  assert.equal(main.points[0].x, 10);
  assert.equal(main.points[0].y, 20);
  assert.equal(main.points[main.points.length - 1].x, 210);
  assert.equal(main.points[main.points.length - 1].y, 180);
  for (const seg of segments) {
    assert.ok(seg.points.length >= 2);
    for (const pt of seg.points) {
      assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y));
    }
  }

  // Stepped-leader reveal climbs monotonically and locks at 1.0
  assert.equal(computeLeaderReveal(0, 0.1), 0);
  assert.ok(computeLeaderReveal(0.05, 0.1) > 0 && computeLeaderReveal(0.05, 0.1) < 1);
  assert.equal(computeLeaderReveal(0.1, 0.1), 1);
  assert.equal(computeLeaderReveal(0.8, 0.1), 1);

  // Flicker & cloud scatter stay bounded within [0, 1] and fade to exact 0
  for (const t of [-0.1, 0, 0.05, 0.1, 0.18, 0.27, 0.5, 0.85, 1, 1.2]) {
    const a = computeLightningAlpha(t);
    assert.ok(a >= 0 && a <= 1, `alpha ${a} out of range for t=${t}`);
    const c = computeCloudIllumination(t);
    assert.ok(c >= 0 && c <= 1, `cloud scatter ${c} out of range for t=${t}`);
  }
  assert.equal(computeLightningAlpha(0), 0);
  assert.equal(computeLightningAlpha(1), 0);
  assert.ok(computeLightningAlpha(0.06) > 0.9);
  assert.ok(computeLightningAlpha(0.28) > computeLightningAlpha(0.21));
  assert.equal(computeCloudIllumination(0), 0);
  assert.equal(computeCloudIllumination(1), 0);

  // FBM storm noise stays deterministic and bounded in [0, 1]
  const n1 = fbm2D(1.3, 2.7, 4, 2027);
  const n2 = fbm2D(1.3, 2.7, 4, 2027);
  assert.equal(n1, n2);
  assert.ok(n1 >= 0 && n1 <= 1);

  // Damped tremor decays smoothly to exact origin
  assert.deepEqual(computeTremorOffset(0, 0.25, 2), { x: 0, y: 0 });
  assert.deepEqual(computeTremorOffset(0.25, 0.25, 2), { x: 0, y: 0 });
  const mid = computeTremorOffset(0.05, 0.25, 2);
  assert.ok(Math.hypot(mid.x, mid.y) > 0 && Math.hypot(mid.x, mid.y) <= 2.5);

  // Multi-tier branching carries depth metadata
  assert.ok(segments.some((s) => s.depth === 0));
  assert.ok(segments.some((s) => s.depth === 1));

  // Chronometer engraved graduations, gear teeth, and bezel specular angle
  const ticks = generateChronometerTicks(120);
  assert.equal(ticks.length, 120);
  assert.equal(ticks.filter((t) => t.isCardinal).length, 4);
  assert.equal(ticks.filter((t) => t.isMajor).length, 8);

  const teeth = generateGearTeeth(72, 195, 199);
  assert.equal(teeth.length, 72);
  assert.ok(teeth[0].outerR > teeth[0].innerR);

  assert.equal(computeBezelReflectionAngle(100, 100, 100, 100, 1.25), 1.25);
  assert.ok(Math.abs(computeBezelReflectionAngle(200, 100, 100, 100, 1.25)) < 1e-6);

  assert.equal(normalizeDoomWatchStyle('chronometer'), 'chronometer');
  assert.equal(normalizeDoomWatchStyle('armor'), 'armor');
  assert.equal(normalizeDoomWatchStyle('sovereign'), 'sovereign');
  assert.equal(normalizeDoomWatchStyle('invalid'), 'chronometer');
  assert.equal(normalizeDoomWatchStyle(null), 'chronometer');

  assert.equal(computeDoomArcDashOffset(0, 1000), 1000);
  assert.equal(computeDoomArcDashOffset(0.42, 1000), 580);
  assert.equal(computeDoomArcDashOffset(1, 1000), 0);
  assert.equal(computeDoomArcDashOffset(1.4, 1000), 0);
});
