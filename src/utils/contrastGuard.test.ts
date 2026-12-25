import { describe, expect, it } from 'vitest';
import {
  COREBOOK_TYPE_COLORS,
  getContrastTextForHex,
} from '../components/icons/iconTypes';
import { CONTEST_CATEGORIES_META } from '../engine/contests';

const fsSpecifier: string = 'node:fs';
const fsModule = (await import(/* @vite-ignore */ fsSpecifier)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const indexCss = fsModule.readFileSync(
  new URL('../index.css', import.meta.url),
  'utf8',
);

type ThemeTokens = Record<string, string>;

function parseHexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexToRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function blendHexOverBg(fgHex: string, bgHex: string, alpha: number): string {
  const [r1, g1, b1] = parseHexToRgb(fgHex);
  const [r2, g2, b2] = parseHexToRgb(bgHex);
  const r = Math.round(r1 * alpha + r2 * (1 - alpha));
  const g = Math.round(g1 * alpha + g2 * (1 - alpha));
  const b = Math.round(b1 * alpha + b2 * (1 - alpha));
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function extractCssBlock(css: string, selectorRegex: RegExp): string {
  const match = selectorRegex.exec(css);
  if (!match || match.index === undefined) {
    throw new Error(
      `Could not find CSS block matching ${selectorRegex} (len=${css.length}, preview=${JSON.stringify(css.slice(0, 120))})`,
    );
  }
  const openBrace = css.indexOf('{', match.index);
  let depth = 0;
  for (let i = openBrace; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) {
        return css.slice(openBrace + 1, i);
      }
    }
  }
  throw new Error(`Unclosed CSS block matching ${selectorRegex}`);
}

function parseCustomProperties(block: string): ThemeTokens {
  const tokens: ThemeTokens = {};
  const propRegex = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let match: RegExpExecArray | null = propRegex.exec(block);
  while (match !== null) {
    tokens[match[1].trim()] = match[2].trim();
    match = propRegex.exec(block);
  }
  return tokens;
}

const LIGHT_TOKENS = parseCustomProperties(
  extractCssBlock(indexCss, /:root,\s*:root\[data-theme=["']?light["']?\]\s*\{/),
);
const DARK_TOKENS = parseCustomProperties(
  extractCssBlock(indexCss, /:root\[data-theme=["']?dark["']?\]\s*\{/),
);

const SURFACES = [
  '--pr-bg',
  '--pr-bg-elevated',
  '--pr-surface',
  '--pr-surface-alt',
  '--pr-surface-inset',
] as const;

const ACCENT_PAIRS = [
  ['--pr-accent-crimson', '--pr-on-crimson', '--pr-accent-crimson-text'],
  ['--pr-accent-gold', '--pr-on-gold', '--pr-accent-gold-text'],
  ['--pr-accent-emerald', '--pr-on-emerald', '--pr-accent-emerald-text'],
  ['--pr-accent-teal', '--pr-on-teal', '--pr-accent-teal-text'],
  ['--pr-accent-sky', '--pr-on-sky', '--pr-accent-sky-text'],
  ['--pr-accent-violet', '--pr-on-violet', '--pr-accent-violet-text'],
] as const;

const LEGACY_ALIASES = [
  '--bg-canvas',
  '--bg-surface',
  '--bg-elevated',
  '--bg-inset',
  '--border-subtle',
  '--border-strong',
  '--text-primary',
  '--text-secondary',
  '--text-muted',
  '--accent-crimson',
  '--accent-crimson-hover',
  '--accent-amber',
  '--accent-emerald',
  '--accent-sky',
] as const;

describe('WCAG 2.2 AA color contrast guardrails', () => {
  it('guarantees >= 4.5:1 contrast for all 18 Pokémon types via getContrastTextForHex', () => {
    const entries = Object.entries(COREBOOK_TYPE_COLORS);
    expect(entries).toHaveLength(18);

    for (const [typeName, bgHex] of entries) {
      const ink = getContrastTextForHex(bgHex);
      expect(['#FFFFFF', '#111110']).toContain(ink);
      const ratio = contrastRatio(ink, bgHex);
      expect(
        ratio,
        `TypeBadge ${typeName} (${ink} on ${bgHex}) has contrast ${ratio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(4.5);
    }

    // Regression check for Flying (#6880B8): dark ink #111110 achieves 4.83:1 vs white 3.91:1
    expect(getContrastTextForHex(COREBOOK_TYPE_COLORS.Flying)).toBe('#111110');
  });

  for (const [themeName, tokens] of [
    ['light', LIGHT_TOKENS],
    ['dark', DARK_TOKENS],
  ] as const) {
    describe(`${themeName} theme tokens`, () => {
      it('meets WCAG 2.2 SC 1.4.3 (>= 4.5:1) for text tokens on all surfaces', () => {
        const textTokens = [
          '--pr-text',
          '--pr-text-muted',
          '--pr-text-subtle',
        ] as const;

        for (const textToken of textTokens) {
          const fg = tokens[textToken];
          expect(fg, `Missing ${textToken} in ${themeName}`).toBeDefined();
          for (const surfaceToken of SURFACES) {
            const bg = tokens[surfaceToken];
            expect(bg, `Missing ${surfaceToken} in ${themeName}`).toBeDefined();
            const ratio = contrastRatio(fg, bg);
            expect(
              ratio,
              `${themeName} ${textToken} (${fg}) on ${surfaceToken} (${bg}) = ${ratio.toFixed(2)}:1`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
      });

      it('meets WCAG 2.2 SC 1.4.3 (>= 4.5:1) for all solid accent fills with paired --pr-on-* ink and crimson hover/white ink', () => {
        expect(tokens['--pr-on-accent']).toBe('#ffffff');
        expect(tokens['--pr-on-crimson']).toBe('#ffffff');

        const crimsonHover = tokens['--pr-accent-crimson-hover'];
        expect(crimsonHover, `Missing --pr-accent-crimson-hover in ${themeName}`).toBeDefined();
        const hoverRatio = contrastRatio(tokens['--pr-on-crimson'], crimsonHover);
        expect(
          hoverRatio,
          `${themeName} --pr-on-crimson (#ffffff) on --pr-accent-crimson-hover (${crimsonHover}) = ${hoverRatio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(4.5);

        for (const [accentToken, onToken, textToken] of ACCENT_PAIRS) {
          const accentHex = tokens[accentToken];
          const onHex = tokens[onToken];
          const textHex = tokens[textToken];
          expect(accentHex, `Missing ${accentToken} in ${themeName}`).toBeDefined();
          expect(onHex, `Missing ${onToken} in ${themeName}`).toBeDefined();
          expect(textHex, `Missing ${textToken} in ${themeName}`).toBeDefined();

          const fillRatio = contrastRatio(onHex, accentHex);
          expect(
            fillRatio,
            `${themeName} ${onToken} (${onHex}) on ${accentToken} (${accentHex}) = ${fillRatio.toFixed(2)}:1`,
          ).toBeGreaterThanOrEqual(4.5);

          for (const surfaceToken of SURFACES) {
            const bg = tokens[surfaceToken];
            const textRatio = contrastRatio(textHex, bg);
            expect(
              textRatio,
              `${themeName} ${textToken} (${textHex}) on ${surfaceToken} (${bg}) = ${textRatio.toFixed(2)}:1`,
            ).toBeGreaterThanOrEqual(4.5);
          }

          for (const chipSurface of ['--pr-surface', '--pr-surface-inset'] as const) {
            const tintedBg = blendHexOverBg(accentHex, tokens[chipSurface], 0.18);
            const chipRatio = contrastRatio(textHex, tintedBg);
            expect(
              chipRatio,
              `${themeName} ${textToken} (${textHex}) on 18% ${accentToken} tint over ${chipSurface} (${tintedBg}) = ${chipRatio.toFixed(2)}:1`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
      });

      it('meets WCAG 2.2 SC 1.4.3 (>= 4.5:1) for all five CONTEST_CATEGORIES_META foreground tokens on surfaces and tinted chips', () => {
        const categories = Object.values(CONTEST_CATEGORIES_META);
        expect(categories).toHaveLength(5);

        for (const meta of categories) {
          const cssVarName = `--pr-contest-${meta.id}-text`;
          const cssValue = tokens[cssVarName];
          const expectedHex = themeName === 'light' ? meta.textColorLight : meta.textColorDark;
          expect(meta.textColorVar).toBe(`var(${cssVarName})`);
          expect(cssValue, `Missing ${cssVarName} in ${themeName}`).toBe(expectedHex);

          for (const surfaceToken of SURFACES) {
            const bg = tokens[surfaceToken];
            const ratio = contrastRatio(expectedHex, bg);
            expect(
              ratio,
              `${themeName} contest ${meta.labelIt} (${expectedHex}) on ${surfaceToken} (${bg}) = ${ratio.toFixed(2)}:1`,
            ).toBeGreaterThanOrEqual(4.5);
          }

          for (const chipSurface of ['--pr-surface', '--pr-surface-inset'] as const) {
            const tintedBg = blendHexOverBg(meta.color, tokens[chipSurface], 0.14);
            const chipRatio = contrastRatio(expectedHex, tintedBg);
            expect(
              chipRatio,
              `${themeName} contest ${meta.labelIt} (${expectedHex}) on tinted chip over ${chipSurface} (${tintedBg}) = ${chipRatio.toFixed(2)}:1`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
      });

      it('meets WCAG 2.2 SC 1.4.11 (>= 3.0:1) for --pr-focus-ring and StatDots tokens on all surfaces', () => {
        const nonTextTokens = [
          '--pr-focus-ring',
          '--pr-dot-limit',
          '--pr-dot-filled',
          '--pr-dot-bonus',
          '--pr-dot-penalty',
        ] as const;

        for (const token of nonTextTokens) {
          const color = tokens[token];
          expect(color, `Missing ${token} in ${themeName}`).toBeDefined();
          for (const surfaceToken of SURFACES) {
            const bg = tokens[surfaceToken];
            const ratio = contrastRatio(color, bg);
            expect(
              ratio,
              `${themeName} ${token} (${color}) on ${surfaceToken} (${bg}) = ${ratio.toFixed(2)}:1`,
            ).toBeGreaterThanOrEqual(3.0);
          }
        }

        // Empty dot border (--pr-dot-limit) must also contrast >= 3:1 against its interior (--pr-dot-empty)
        const dotEmpty = tokens['--pr-dot-empty'];
        const dotLimit = tokens['--pr-dot-limit'];
        expect(dotEmpty, `Missing --pr-dot-empty in ${themeName}`).toBeDefined();
        const interiorRatio = contrastRatio(dotLimit, dotEmpty);
        expect(
          interiorRatio,
          `${themeName} --pr-dot-limit (${dotLimit}) vs --pr-dot-empty (${dotEmpty}) = ${interiorRatio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(3.0);
      });

      it('meets WCAG 2.2 SC 1.4.3 (>= 4.5:1) for fixed dark header subtitle token --pr-on-dark-muted on #3C3C3B', () => {
        const darkMuted = tokens['--pr-on-dark-muted'];
        expect(darkMuted, `Missing --pr-on-dark-muted in ${themeName}`).toBeDefined();
        const ratio = contrastRatio(darkMuted, '#3C3C3B');
        expect(ratio).toBeGreaterThanOrEqual(4.5);
      });
    });
  }

  it('uses --pr-focus-ring for global :focus-visible, --pr-on-crimson for .pr-btn-primary, and preserves legacy CSS aliases', () => {
    expect(indexCss).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--pr-focus-ring\);/);
    expect(indexCss).toMatch(/\.pr-btn-primary\s*\{[^}]*color:\s*var\(--pr-on-crimson\);/);
    for (const alias of LEGACY_ALIASES) {
      expect(LIGHT_TOKENS[alias], `Missing legacy alias ${alias}`).toBeDefined();
    }
  });
});
