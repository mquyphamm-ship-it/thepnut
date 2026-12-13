import { describe, expect, it } from 'vitest';
import { LIGHT_PALETTE, type Palette3D } from '../../components/viewer3d/palette';
import { GHOST_STEEL_OPACITY, LIGHTS, SITE, SKY, XRAY_OPACITY, elementColor, highlightOutline, siteColors, surfaceMode, type SiteColors } from './look';

// The hover / selection tint (highlightEmissive) is gone: hover and selection are accent outlines now (BIM-20), so the
// old tint tests were replaced by the outline and palette tests below.

/** Hue (degrees), and chroma 0 … 1 (max − min of the sRGB channels) of '#rrggbb'. */
function hueChroma(hex: string): { h: number; c: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 1e-9) return { h: 0, c: 0 };
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, c: d };
}

const flat = (c: SiteColors): [string, string][] => Object.entries(c).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x, i) => [`${k}[${i}]`, x] as [string, string]) : [[k, v as string]]));

/** Machines and site decor: greys, paper and steel, with no hue of their own (the office glass is a cool grey-blue). */
const NEUTRAL: (keyof SiteColors)[] = [
  'grass', 'pad', 'gravel', 'road', 'roadLine', 'canopy', 'fencePanel', 'fencePost', 'fenceBand', 'office', 'officeTrim', 'door', 'unit',
  'yellow', 'dark', 'track', 'steel', 'counterweight', 'block2', 'tire', 'drum', 'drumBand', 'hose', 'sling', 'hook', 'worker', 'helmet', 'skin', 'trousers', 'white',
];

describe('site palettes (S1, S4)', () => {
  it('has the same keys in both themes, all #rrggbb', () => {
    expect(Object.keys(SITE.dark).sort()).toEqual(Object.keys(SITE.light).sort());
    for (const theme of [SITE.light, SITE.dark]) for (const [k, v] of flat(theme)) expect(v, k).toMatch(/^#[0-9a-f]{6}$/i);
    expect(siteColors(false)).toBe(SITE.light);
    expect(siteColors(true)).toBe(SITE.dark);
  });

  it('gives machines and decor no hue: low chroma, no lime, no khaki, no violet', () => {
    for (const theme of [SITE.light, SITE.dark]) {
      for (const key of NEUTRAL) {
        const v = theme[key];
        for (const hex of Array.isArray(v) ? v : [v as string]) {
          const { h, c } = hueChroma(hex);
          // grey, paper, steel; a sage canopy is green-grey, never lime
          expect(c, `${key} ${hex} hue ${h.toFixed(0)}`).toBeLessThan(0.12);
        }
      }
      for (const [k, hex] of flat(theme)) {
        const { h, c } = hueChroma(hex);
        expect(c > 0.06 && h > 250 && h < 335, `${k} ${hex}: violet`).toBe(false);
        // earth, plywood, the cone and the beacon are muted warm tones: no lime, khaki-green or neon
        expect(c > 0.1 && h > 55 && h < 200, `${k} ${hex}: lime / green`).toBe(false);
        expect(c, `${k} ${hex}: neon`).toBeLessThan(0.5);
      }
    }
  });

  it('keeps the concrete greys of the cap the same in both themes, and lifts the dark pit walls', () => {
    for (const k of ['concrete', 'pile', 'lean', 'column'] as const) expect(SITE.dark[k]).toBe(SITE.light[k]);
    expect(SITE.dark.pitWall).toBe('#6e665c');
    expect(SITE.dark.pitFloor).toBe('#7a7166');
    expect(SITE.light.cone).toBe('#d99a6c');
    expect(SITE.light.backdrop).toBe('#ddd6cb');
    expect(SITE.dark.backdrop).toBe('#222a33');
  });

  it('uses the page ground as the sky, and a dark slate in dark theme', () => {
    expect(SKY).toEqual({ light: '#e7ebf0', dark: '#121a23' });
  });

  it('lights the studio model softly (S2)', () => {
    expect(LIGHTS.light).toEqual({ hemi: ['#f4f7fb', '#c9ced6', 1.75], key: ['#fff8ee', 2.1], fill: ['#dfe8f5', 0.5], shadow: 0.55 });
    expect(LIGHTS.dark.key).toEqual(['#eef3fa', 1.9]);
    expect(LIGHTS.dark.fill).toEqual(['#b9c8dc', 0.45]);
    expect(LIGHTS.dark.hemi[1]).toBe('#232b35');
    expect(LIGHTS.dark.hemi[2]).toBe(1.6);
    expect(LIGHTS.dark.shadow).toBe(0.7);
    // the dark hemisphere sky is the direction's grey fallback: the bluer #c4d1e2 turned the dark ground navy
    expect(hueChroma(LIGHTS.dark.hemi[0]).c).toBeLessThan(0.1);
  });
});

describe('X-ray and ghost (S11, S3)', () => {
  it('makes concrete, soil, ground and formwork translucent at the X-ray opacities', () => {
    expect(XRAY_OPACITY).toEqual({ concrete: 0.2, soil: 0.16, ground: 0.12, formwork: 0.32 });
    const xray = { style: 'xray' as const, ghost: false };
    for (const role of ['concrete', 'soil', 'ground', 'formwork'] as const) {
      const m = surfaceMode(role, xray);
      expect(m.translucent, role).toBe(true);
      expect(m.opacity, role).toBe(XRAY_OPACITY[role]);
    }
    expect(surfaceMode('steel', xray).translucent).toBe(false);
  });

  it('fades the bars to 0.55 while the load path is drawn', () => {
    expect(GHOST_STEEL_OPACITY).toBe(0.55);
  });
});

describe('hover and selection (BIM-20)', () => {
  it('is an accent outline, 1 px on hover and 2 px when selected; nothing otherwise', () => {
    expect(highlightOutline(0)).toBeNull();
    expect(highlightOutline(1)).toEqual({ width: 1 });
    expect(highlightOutline(2)).toEqual({ width: 2 });
  });
});

/** A dark-theme palette stand-in (the real one is read from the CSS tokens at run time). */
const DARK_PALETTE: Palette3D = { ...LIGHT_PALETTE, ink: '#e3eaf2', tie: '#ff7a6e', concrete: '#2a3542' };

describe('element colours', () => {
  it('draws the nodes in ink, as the node dots of the drawings (S3)', () => {
    expect(elementColor({ category: 'node' }, LIGHT_PALETTE)).toBe(LIGHT_PALETTE.ink);
    expect(elementColor({ category: 'node' }, DARK_PALETTE, true)).toBe(DARK_PALETTE.ink);
  });

  it('keeps the drawing colours of the bars and the tie, and the theme greys of the concrete', () => {
    expect(elementColor({ category: 'tie' }, LIGHT_PALETTE)).toBe(LIGHT_PALETTE.tie);
    expect(elementColor({ category: 'bottomX' }, LIGHT_PALETTE)).toBe(LIGHT_PALETTE.bottom);
    expect(elementColor({ category: 'burstX' }, LIGHT_PALETTE)).toBe(LIGHT_PALETTE.burstL);
    expect(elementColor({ category: 'burstY' }, LIGHT_PALETTE)).toBe(LIGHT_PALETTE.burstB);
    expect(elementColor({ category: 'pile' }, LIGHT_PALETTE)).toBe(SITE.light.pile);
    expect(elementColor({ category: 'formwork' }, DARK_PALETTE, true)).toBe(SITE.dark.formwork);
  });
});
