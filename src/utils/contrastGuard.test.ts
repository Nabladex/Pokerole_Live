import { describe, expect, it } from 'vitest';
import {
  COREBOOK_TYPE_COLORS,
  getContrastTextForHex,
} from '../components/icons/iconTypes';
import { HOTSPOT_KIND_META } from '../components/map/hotspotMeta';
import { CONTEST_CATEGORIES_META } from '../engine/contests';
import { RANK_CONFIGS } from '../engine/rankConfigs';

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

function compositeCssColorOverBg(cssColor: string, bgHex: string): string {
  const trimmed = cssColor.trim();
  if (trimmed.startsWith('#')) {
    return trimmed;
  }
  const rgbaMatch =
    /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([0-9.]+)\s*)?\)$/i.exec(
      trimmed,
    );
  if (!rgbaMatch) {
    throw new Error(`Unsupported CSS color format: ${cssColor}`);
  }
  const r = Number.parseInt(rgbaMatch[1], 10);
  const g = Number.parseInt(rgbaMatch[2], 10);
  const b = Number.parseInt(rgbaMatch[3], 10);
  const alpha = rgbaMatch[4] !== undefined ? Number.parseFloat(rgbaMatch[4]) : 1;
  const fgHex = `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  return blendHexOverBg(fgHex, bgHex, alpha);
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

const CHIP_PAIRS = [
  ['--pr-chip-crimson-bg', '--pr-accent-crimson-text'],
  ['--pr-chip-gold-bg', '--pr-accent-gold-text'],
  ['--pr-chip-emerald-bg', '--pr-accent-emerald-text'],
  ['--pr-chip-teal-bg', '--pr-accent-teal-text'],
  ['--pr-chip-sky-bg', '--pr-accent-sky-text'],
  ['--pr-chip-violet-bg', '--pr-accent-violet-text'],
] as const;

const CATEGORY_AND_STATUS_TOKENS = [
  '--pr-cat-physical',
  '--pr-cat-special',
  '--pr-cat-support',
  '--pr-status-healthy',
  '--pr-status-burn',
  '--pr-status-freeze',
  '--pr-status-paralysis',
  '--pr-status-poison',
] as const;

const STATUS_BADGE_PAIRS = [
  ['--pr-status-badge-par-bg', '--pr-status-badge-par-ink'],
  ['--pr-status-badge-bru-bg', '--pr-status-badge-bru-ink'],
  ['--pr-status-badge-vel-bg', '--pr-status-badge-vel-ink'],
  ['--pr-status-badge-son-bg', '--pr-status-badge-son-ink'],
  ['--pr-status-badge-con-bg', '--pr-status-badge-con-ink'],
] as const;

const MIGRATED_NO_OPACITY_DIMMING_FILES = [
  '../components/team/ManageMovesModal.tsx',
  '../components/map/MapSidebar.tsx',
  '../components/master/SceneClockPanel.tsx',
  '../components/arena/ArenaReactionsAndPivot.tsx',
  '../components/arena/ArenaMasterBanners.tsx',
  '../components/arena/ArenaTurnTrackerBar.tsx',
  '../components/playerArena/TurnBannerAndAlerts.tsx',
  '../components/arena/CombatantCard.tsx',
] as const;

const LEGACY_NESTED_MUTED_IN_TINTED_FILES = new Set<string>([
  '../components/PokedexDialog.tsx',
  '../components/arena/ArenaTurnTrackerBar.tsx',
  '../components/playerArena/BattlefieldHud.tsx',
  '../components/playerArena/TurnBannerAndAlerts.tsx',
  '../components/team/EditorMovesSection.tsx',
]);

const LEGACY_STACKED_TRANSLUCENT_CHIP_FILES = new Set<string>([
  '../components/arena/ArenaTurnTrackerBar.tsx',
  '../components/arena/CombatantCard.tsx',
  '../components/playerArena/BattlefieldHud.tsx',
  '../components/playerArena/TurnBannerAndAlerts.tsx',
  '../components/team/EditorMovesSection.tsx',
]);

const COMPONENT_SOURCES = import.meta.glob<string>(
  [
    '../App.tsx',
    '../components/**/*.{ts,tsx}',
    '!../components/**/*.test.ts',
    '!../components/**/*.test.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
);

const ARENA_BADGE_FILES = [
  '../components/arena/ArenaBattleHud.tsx',
  '../components/playerArena/BattlefieldHud.tsx',
  '../components/arena/MoveDisplay.tsx',
] as const;

const TINTED_CHIP_BG_RE =
  /(?:^|[\s'"`])(?:(?:hover|focus|focus-visible|active):)?(?:bg-\[var\(--pr-accent-(?:crimson|gold|emerald|teal|sky|violet)\)\]\/\d+|bg-\[var\(--pr-chip-(?:crimson|gold|emerald|teal|sky|violet)-bg\)\])/;
const TRANSLUCENT_TINTED_BG_RE =
  /(?:^|[\s'"`])bg-\[var\(--pr-accent-(?:crimson|gold|emerald|teal|sky|violet)\)\]\/\d+/;
const OPAQUE_CHIP_BG_RE =
  /(?:^|[\s'"`])bg-\[var\(--pr-chip-(?:crimson|gold|emerald|teal|sky|violet)-bg\)\]/;
const STATIC_TINTED_CONTAINER_BG_RE =
  /(?:^|[\s'"`])(?:bg-\[var\(--pr-accent-(?:crimson|gold|emerald|teal|sky|violet)\)\]\/\d+|bg-\[var\(--pr-chip-(?:crimson|gold|emerald|teal|sky|violet)-bg\)\])/;
const TEXT_MUTED_FG_RE =
  /(?:^|[\s'"`])text-\[var\(--pr-text-muted\)\]/;
const NON_TEXT_ACCENT_FG_RE =
  /(?:^|[\s'"`])text-\[var\(--pr-accent-(?:crimson|gold|emerald|teal|sky|violet)\)\]/;
const HOVER_OPACITY_DIMMING_RE =
  /(?:^|[\s'"`])hover:opacity-(?:[0-9]|[1-9][0-9])(?=$|[\s'"`},)])/;
const TRANSLUCENT_ACCENT_TEXT_RE =
  /(?:^|[\s'"`])((?:[a-z0-9-]+:)*text-\[var\(--pr-accent-(?:crimson|gold|emerald|teal|sky|violet)(?:-text)?\)\]\/\d{1,3})(?=$|[\s'"`},)])/g;
const SOLID_ACCENT_BG_RE =
  /(?:^|[\s'"`])(?:[a-z0-9-]+:)*bg-\[var\(--pr-accent-(?:crimson|gold|emerald|teal|sky|violet)\)\](?!\/)(?=$|[\s'"`},)])/;
const INLINE_COLOR_MIX_TINTED_BG_RE =
  /\bbackground(?:Color)?\s*:\s*[^,}]*(?:color-mix\([^)]*--pr-accent-(?:crimson|gold|emerald|teal|sky|violet)[^)]*\)|var\(--pr-chip-(?:crimson|gold|emerald|teal|sky|violet)-bg\))/;
const INLINE_RAW_ACCENT_COLOR_RE =
  /(?:^|[{,\s])color\s*:\s*['"`]var\(--pr-accent-(?:crimson|gold|emerald|teal|sky|violet)\)['"`]/;
const NON_TEXT_CRIMSON_FG_RE =
  /(?:^|[\s'"`])text-\[var\(--pr-accent-crimson\)\]/;
const HARDCODED_SOLID_HEX_BG_RE =
  /(?:^|[\s'"`])bg-\[(#[0-9a-fA-F]{3,6})\](?!\/)/g;
const PRIMARY_BG_RE =
  /(?:^|[\s'"`])(?:[a-z0-9-]+:)*bg-\[var\(--pr-primary\)\](?:\/\d{1,3})?(?=$|[\s'"`},)])/;
const TEXT_WHITE_RE =
  /(?:^|[\s'"`])(?:[a-z0-9-]+:)*text-white(?:\/\d{1,3})?(?=$|[\s'"`},)])/;
const SECONDARY_BTN_CLASS_RE =
  /(?:^|[\s'"`])pr-btn-secondary(?=$|[\s'"`},)])/;
const HARDCODED_HEX_TEXT_RE =
  /(?:^|[\s'"`])(?:[a-z0-9-]+:)*text-\[#[0-9a-fA-F]{3,8}\](?:\/\d{1,3})?(?=$|[\s'"`},)])/;
const HARDCODED_ARENA_BADGE_RE =
  /(?:^|[\s'"`])(?:(?:border|bg|text)-\[#(?:1E6B40|B82525)\](?:\/\d+)?|text-\[var\(--pr-pokedex-red\)\])/i;
const RAW_TAILWIND_PALETTE_RE =
  /(?:^|[\s'"`])((?:(?:hover|focus|focus-visible|active|disabled|group-hover|dark|sm|md|lg|xl|2xl|peer-checked|checked|open|aria-selected):)*(?:bg|text|border|ring|accent|from|to|via|divide|outline|decoration|shadow|placeholder|fill|stroke)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950)(?:\/\d{1,3})?)(?=$|[\s'"`},)])/g;
const INACTIVE_TOGGLE_OPACITY_RE =
  /\binactiveClassName\s*=\s*(["'`])(?:(?:(?!\1).)*\s)?opacity-(?:[0-9]|[1-9][0-9])(?=$|[\s"'`}])/;
const NON_DISABLED_OPACITY_DIMMING_RE =
  /(?:^|[\s'"`])(opacity-(?:[0-9]|[1-9][0-9]))(?=$|[\s'"`},)])/g;
const HARDCODED_HEX_BG_WITH_OPTIONAL_ALPHA_RE =
  /(?:^|[\s'"`])(?:[a-z0-9-]+:)*bg-\[(#[0-9a-fA-F]{3,6})\](?:\/(\d{1,3}))?(?=$|[\s'"`},)])/g;
const ADAPTIVE_TEXT_TOKEN_RE =
  /(?:^|[\s'"`])(?:[a-z0-9-]+:)*text-\[var\(--pr-(?:text(?:-[a-z0-9-]+)?|accent-[a-z0-9-]+-text)\)\](?:\/\d{1,3})?(?=$|[\s'"`},)])/;
const SEMANTIC_SURFACE_BG_RE =
  /(?:^|[\s'"`])(?:[a-z0-9-]+:)*bg-\[var\(--pr-(?:bg|bg-elevated|surface|surface-alt|surface-hover|surface-inset|container|container-high)\)\](?:\/\d{1,3})?(?=$|[\s'"`},)])/;
const HARDCODED_FOCUS_OUTLINE_HEX_RE =
  /(?:^|[\s'"`])(focus-visible:outline-\[#[0-9a-fA-F]{3,8}\](?:\/\d{1,3})?)(?=$|[\s'"`},)])/g;
const FIXED_DARK_CRIMSON_PANEL_RE =
  /(?:^|[\s'"`])(?:pr-pokedex-chassis|pr-skill-panel)(?=$|[\s'"`},)])/;
const THEME_SURFACE_RESET_RE =
  /(?:^|[\s'"`])(?:pr-paper-surface|pr-pokedex-screen)(?=$|[\s'"`},)])/;
const PR_ATTR_BAR_CLASS_RE =
  /(?:^|[\s'"`])pr-attr-bar(?=$|[\s'"`},)])/;
const HOVER_BRIGHTNESS_110_RE =
  /(?:^|[\s'"`])hover:brightness-110(?=$|[\s'"`},)])/;
const SOLID_LIGHT_ACCENT_HOVER_BG_RE =
  /(?:^|[\s'"`])hover:bg-\[var\(--pr-accent-(?:teal|gold|emerald|sky|violet)\)\](?!\/)(?=$|[\s'"`},)])/;
const HOVER_TEXT_WHITE_RE =
  /(?:^|[\s'"`])hover:text-white(?:\/\d{1,3})?(?=$|[\s'"`},)])/;

function findNonTextTintedChipViolations(source: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, idx) => {
    if (TINTED_CHIP_BG_RE.test(line) && NON_TEXT_ACCENT_FG_RE.test(line)) {
      violations.push(`L${idx + 1}: ${line.trim()}`);
    }
  });
  return violations;
}

function findRawAccentHoverOpacityViolations(source: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, idx) => {
    if (NON_TEXT_ACCENT_FG_RE.test(line) && HOVER_OPACITY_DIMMING_RE.test(line)) {
      violations.push(`L${idx + 1}: ${line.trim()}`);
    }
  });
  return violations;
}

function findTranslucentAccentTextViolations(source: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, idx) => {
    TRANSLUCENT_ACCENT_TEXT_RE.lastIndex = 0;
    const hits: string[] = [];
    let match = TRANSLUCENT_ACCENT_TEXT_RE.exec(line);
    while (match !== null) {
      hits.push(match[1]);
      match = TRANSLUCENT_ACCENT_TEXT_RE.exec(line);
    }
    if (hits.length > 0) {
      violations.push(`L${idx + 1}: [${hits.join(', ')}] ${line.trim()}`);
    }
  });
  return violations;
}

function findNestedNonTextTintedChipViolations(source: string): string[] {
  const violations: string[] = [];
  const stack: Array<{ tagName: string; tintedLine: number | null }> = [];
  let line = 1;
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }

    if (ch === '<') {
      if (source[i + 1] === '/') {
        const closeMatch = /^<\/([A-Za-z][A-Za-z0-9._-]*)\s*>/.exec(
          source.slice(i),
        );
        if (closeMatch) {
          const closeTagName = closeMatch[1];
          for (let s = stack.length - 1; s >= 0; s--) {
            if (stack[s].tagName === closeTagName) {
              stack.length = s;
              break;
            }
          }
          i += closeMatch[0].length;
          continue;
        }
      }

      const prevChar = i > 0 ? source[i - 1] : '';
      const isGenericPrefix = /[A-Za-z0-9_$]/.test(prevChar);
      if (!isGenericPrefix) {
        const openMatch = /^<([A-Za-z][A-Za-z0-9._-]*)(?=[\s/>])/.exec(
          source.slice(i),
        );
        if (openMatch) {
          const tagName = openMatch[1];
          const startLine = line;
          const tagStart = i;
          i += openMatch[0].length;

          let braceDepth = 0;
          let quote: "'" | '"' | '`' | null = null;
          let closed = false;

          while (i < source.length) {
            const c = source[i];
            if (c === '\n') {
              line++;
              i++;
              continue;
            }
            if (quote !== null) {
              if (c === '\\') {
                i += 2;
                continue;
              }
              if (c === quote) {
                quote = null;
              }
              i++;
              continue;
            }
            if (c === "'" || c === '"' || c === '`') {
              quote = c;
              i++;
              continue;
            }
            if (c === '{') {
              braceDepth++;
              i++;
              continue;
            }
            if (c === '}' && braceDepth > 0) {
              braceDepth--;
              i++;
              continue;
            }
            if (c === '>' && braceDepth === 0) {
              i++;
              closed = true;
              break;
            }
            i++;
          }

          if (closed) {
            const tagSource = source.slice(tagStart, i);
            const selfClosing = /\/\s*>$/.test(tagSource);
            const classNameVal =
              extractNamedJsxAttributeValue(tagSource, 'className') ?? '';
            const ownTinted = TINTED_CHIP_BG_RE.test(classNameVal);
            const resetsBg =
              SEMANTIC_SURFACE_BG_RE.test(classNameVal) ||
              SOLID_ACCENT_BG_RE.test(classNameVal);
            const parentTinted =
              stack.length > 0 ? stack[stack.length - 1].tintedLine : null;
            const effectiveTinted = ownTinted
              ? startLine
              : resetsBg
                ? null
                : parentTinted;
            const isDecorativeIcon =
              /\baria-hidden\s*=\s*(?:"true"|'true'|\{\s*true\s*\})/.test(
                tagSource,
              );

            if (
              effectiveTinted !== null &&
              NON_TEXT_ACCENT_FG_RE.test(classNameVal) &&
              !isDecorativeIcon
            ) {
              violations.push(
                `L${startLine} (<${tagName}> inside tinted chip L${effectiveTinted}): ${classNameVal.replace(/\s+/g, ' ').trim()}`,
              );
            }

            if (!selfClosing) {
              stack.push({ tagName, tintedLine: effectiveTinted });
            }
            continue;
          }
        }
      }
    }

    i++;
  }

  return violations;
}

function findNestedMutedTextInTintedContainerViolations(
  source: string,
): string[] {
  const violations: string[] = [];
  const stack: Array<{ tagName: string; tintedLine: number | null }> = [];
  let line = 1;
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }

    if (ch === '<') {
      if (source[i + 1] === '/') {
        const closeMatch = /^<\/([A-Za-z][A-Za-z0-9._-]*)\s*>/.exec(
          source.slice(i),
        );
        if (closeMatch) {
          const closeTagName = closeMatch[1];
          for (let s = stack.length - 1; s >= 0; s--) {
            if (stack[s].tagName === closeTagName) {
              stack.length = s;
              break;
            }
          }
          i += closeMatch[0].length;
          continue;
        }
      }

      const prevChar = i > 0 ? source[i - 1] : '';
      const isGenericPrefix = /[A-Za-z0-9_$]/.test(prevChar);
      if (!isGenericPrefix) {
        const openMatch = /^<([A-Za-z][A-Za-z0-9._-]*)(?=[\s/>])/.exec(
          source.slice(i),
        );
        if (openMatch) {
          const tagName = openMatch[1];
          const startLine = line;
          const tagStart = i;
          i += openMatch[0].length;

          let braceDepth = 0;
          let quote: "'" | '"' | '`' | null = null;
          let closed = false;

          while (i < source.length) {
            const c = source[i];
            if (c === '\n') {
              line++;
              i++;
              continue;
            }
            if (quote !== null) {
              if (c === '\\') {
                i += 2;
                continue;
              }
              if (c === quote) quote = null;
              i++;
              continue;
            }
            if (c === "'" || c === '"' || c === '`') {
              quote = c;
              i++;
              continue;
            }
            if (c === '{') {
              braceDepth++;
              i++;
              continue;
            }
            if (c === '}' && braceDepth > 0) {
              braceDepth--;
              i++;
              continue;
            }
            if (c === '>' && braceDepth === 0) {
              i++;
              closed = true;
              break;
            }
            i++;
          }

          if (closed) {
            const tagSource = source.slice(tagStart, i);
            const selfClosing = /\/\s*>$/.test(tagSource);
            const classNameVal =
              extractNamedJsxAttributeValue(tagSource, 'className') ?? '';
            const ownTranslucentTint = TRANSLUCENT_TINTED_BG_RE.test(classNameVal);
            const resetsBg =
              SEMANTIC_SURFACE_BG_RE.test(classNameVal) ||
              SOLID_ACCENT_BG_RE.test(classNameVal) ||
              OPAQUE_CHIP_BG_RE.test(classNameVal);
            const parentTinted =
              stack.length > 0 ? stack[stack.length - 1].tintedLine : null;
            const effectiveTinted = ownTranslucentTint
              ? startLine
              : resetsBg
                ? null
                : parentTinted;
            const isDecorativeIcon =
              /\baria-hidden\s*=\s*(?:"true"|'true'|\{\s*true\s*\})/.test(
                tagSource,
              );

            if (
              parentTinted !== null &&
              !resetsBg &&
              TEXT_MUTED_FG_RE.test(classNameVal) &&
              !isDecorativeIcon
            ) {
              violations.push(
                `L${startLine} (<${tagName}> inside tinted container L${parentTinted}): ${classNameVal.replace(/\s+/g, ' ').trim()}`,
              );
            }

            if (!selfClosing) {
              stack.push({ tagName, tintedLine: effectiveTinted });
            }
            continue;
          }
        }
      }
    }

    i++;
  }

  return violations;
}

function findStackedTranslucentTintedChipViolations(source: string): string[] {
  const violations: string[] = [];
  const stack: Array<{ tagName: string; tintedLine: number | null }> = [];
  let line = 1;
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }

    if (ch === '<') {
      if (source[i + 1] === '/') {
        const closeMatch = /^<\/([A-Za-z][A-Za-z0-9._-]*)\s*>/.exec(
          source.slice(i),
        );
        if (closeMatch) {
          const closeTagName = closeMatch[1];
          for (let s = stack.length - 1; s >= 0; s--) {
            if (stack[s].tagName === closeTagName) {
              stack.length = s;
              break;
            }
          }
          i += closeMatch[0].length;
          continue;
        }
      }

      const prevChar = i > 0 ? source[i - 1] : '';
      const isGenericPrefix = /[A-Za-z0-9_$]/.test(prevChar);
      if (!isGenericPrefix) {
        const openMatch = /^<([A-Za-z][A-Za-z0-9._-]*)(?=[\s/>])/.exec(
          source.slice(i),
        );
        if (openMatch) {
          const tagName = openMatch[1];
          const startLine = line;
          const tagStart = i;
          i += openMatch[0].length;

          let braceDepth = 0;
          let quote: "'" | '"' | '`' | null = null;
          let closed = false;

          while (i < source.length) {
            const c = source[i];
            if (c === '\n') {
              line++;
              i++;
              continue;
            }
            if (quote !== null) {
              if (c === '\\') {
                i += 2;
                continue;
              }
              if (c === quote) quote = null;
              i++;
              continue;
            }
            if (c === "'" || c === '"' || c === '`') {
              quote = c;
              i++;
              continue;
            }
            if (c === '{') {
              braceDepth++;
              i++;
              continue;
            }
            if (c === '}' && braceDepth > 0) {
              braceDepth--;
              i++;
              continue;
            }
            if (c === '>' && braceDepth === 0) {
              i++;
              closed = true;
              break;
            }
            i++;
          }

          if (closed) {
            const tagSource = source.slice(tagStart, i);
            const selfClosing = /\/\s*>$/.test(tagSource);
            const classNameVal =
              extractNamedJsxAttributeValue(tagSource, 'className') ?? '';
            const ownTranslucentTint = TRANSLUCENT_TINTED_BG_RE.test(classNameVal);
            const ownAnyTint = STATIC_TINTED_CONTAINER_BG_RE.test(classNameVal);
            const resetsBg =
              SEMANTIC_SURFACE_BG_RE.test(classNameVal) ||
              SOLID_ACCENT_BG_RE.test(classNameVal);
            const parentTinted =
              stack.length > 0 ? stack[stack.length - 1].tintedLine : null;
            const effectiveTinted = ownAnyTint
              ? startLine
              : resetsBg
                ? null
                : parentTinted;

            if (parentTinted !== null && ownTranslucentTint && !resetsBg) {
              violations.push(
                `L${startLine} (<${tagName}> translucent tint stacked inside L${parentTinted}): ${classNameVal.replace(/\s+/g, ' ').trim()}`,
              );
            }

            if (!selfClosing) {
              stack.push({ tagName, tintedLine: effectiveTinted });
            }
            continue;
          }
        }
      }
    }

    i++;
  }

  return violations;
}

function findInlineColorMixTintedChipViolations(source: string): string[] {
  const violations: string[] = [];
  const objectLiteralRe = /\{[^{}]*\}/g;
  let match = objectLiteralRe.exec(source);
  while (match !== null) {
    const block = match[0];
    if (
      INLINE_COLOR_MIX_TINTED_BG_RE.test(block) &&
      INLINE_RAW_ACCENT_COLOR_RE.test(block)
    ) {
      const lineNumber = source.slice(0, match.index).split('\n').length;
      const snippet = block.replace(/\s+/g, ' ').trim();
      violations.push(`L${lineNumber}: ${snippet}`);
    }
    match = objectLiteralRe.exec(source);
  }
  return violations;
}

function findNonTextCrimsonViolations(source: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, idx) => {
    if (NON_TEXT_CRIMSON_FG_RE.test(line)) {
      violations.push(`L${idx + 1}: ${line.trim()}`);
    }
  });
  return violations;
}

function findHardcodedWhiteOnHexViolations(source: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, idx) => {
    if (!/\btext-white\b/.test(line)) return;
    HARDCODED_SOLID_HEX_BG_RE.lastIndex = 0;
    let match = HARDCODED_SOLID_HEX_BG_RE.exec(line);
    while (match !== null) {
      const hex = match[1];
      const ratio = contrastRatio('#FFFFFF', hex);
      if (ratio < 4.5) {
        violations.push(
          `L${idx + 1}: bg-[${hex}] + text-white = ${ratio.toFixed(2)}:1`,
        );
      }
      match = HARDCODED_SOLID_HEX_BG_RE.exec(line);
    }
  });
  return violations;
}

function findWhiteOnPrimaryViolations(source: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, idx) => {
    if (PRIMARY_BG_RE.test(line) && TEXT_WHITE_RE.test(line)) {
      violations.push(`L${idx + 1}: ${line.trim()}`);
    }
  });
  return violations;
}

function findSecondaryButtonHardcodedHexTextViolations(source: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, idx) => {
    if (SECONDARY_BTN_CLASS_RE.test(line) && HARDCODED_HEX_TEXT_RE.test(line)) {
      violations.push(`L${idx + 1}: ${line.trim()}`);
    }
  });
  return violations;
}

function findHardcodedArenaBadgeViolations(source: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, idx) => {
    if (HARDCODED_ARENA_BADGE_RE.test(line)) {
      violations.push(`L${idx + 1}: ${line.trim()}`);
    }
  });
  return violations;
}

function findRawTailwindPaletteViolations(source: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, idx) => {
    RAW_TAILWIND_PALETTE_RE.lastIndex = 0;
    const hits: string[] = [];
    let match = RAW_TAILWIND_PALETTE_RE.exec(line);
    while (match !== null) {
      hits.push(match[1]);
      match = RAW_TAILWIND_PALETTE_RE.exec(line);
    }
    if (hits.length > 0) {
      violations.push(`L${idx + 1}: [${hits.join(', ')}] ${line.trim()}`);
    }
  });
  return violations;
}

function findInactiveToggleOpacityViolations(source: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, idx) => {
    if (INACTIVE_TOGGLE_OPACITY_RE.test(line)) {
      violations.push(`L${idx + 1}: ${line.trim()}`);
    }
  });
  return violations;
}

function findNonDisabledOpacityDimmingViolations(source: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, idx) => {
    NON_DISABLED_OPACITY_DIMMING_RE.lastIndex = 0;
    const hits: string[] = [];
    let match = NON_DISABLED_OPACITY_DIMMING_RE.exec(line);
    while (match !== null) {
      hits.push(match[1]);
      match = NON_DISABLED_OPACITY_DIMMING_RE.exec(line);
    }
    if (hits.length > 0) {
      violations.push(`L${idx + 1}: [${hits.join(', ')}] ${line.trim()}`);
    }
  });
  return violations;
}

interface LightHexBgMatch {
  hex: string;
  alphaSuffix: string;
  ratio: number;
  line: number;
}

function extractHardcodedLightHexBg(
  tagSource: string,
  line: number,
): LightHexBgMatch | null {
  const darkSurface = DARK_TOKENS['--pr-surface'];
  const darkText = DARK_TOKENS['--pr-text'];
  HARDCODED_HEX_BG_WITH_OPTIONAL_ALPHA_RE.lastIndex = 0;
  let match = HARDCODED_HEX_BG_WITH_OPTIONAL_ALPHA_RE.exec(tagSource);
  while (match !== null) {
    const hex = match[1];
    const alphaRaw = match[2];
    const alpha =
      alphaRaw !== undefined
        ? Math.min(100, Number.parseInt(alphaRaw, 10)) / 100
        : 1;
    const effectiveBg = blendHexOverBg(hex, darkSurface, alpha);
    const ratio = contrastRatio(darkText, effectiveBg);
    if (ratio < 4.5) {
      return {
        hex,
        alphaSuffix: alphaRaw !== undefined ? `/${alphaRaw}` : '',
        ratio,
        line,
      };
    }
    match = HARDCODED_HEX_BG_WITH_OPTIONAL_ALPHA_RE.exec(tagSource);
  }
  return null;
}

function extractNamedJsxAttributeValue(
  tagSource: string,
  attrName: string,
): string | null {
  const attrRe = new RegExp(`\\b${attrName}\\s*=\\s*`);
  const match = attrRe.exec(tagSource);
  if (!match) return null;

  let pos = match.index + match[0].length;
  const open = tagSource[pos];
  if (open === '"' || open === "'") {
    const start = pos + 1;
    pos++;
    while (pos < tagSource.length) {
      if (tagSource[pos] === '\\') {
        pos += 2;
        continue;
      }
      if (tagSource[pos] === open) {
        return tagSource.slice(start, pos);
      }
      pos++;
    }
    return null;
  }

  if (open === '{') {
    const start = pos + 1;
    let depth = 1;
    let quote: "'" | '"' | '`' | null = null;
    pos++;
    while (pos < tagSource.length && depth > 0) {
      const c = tagSource[pos];
      if (quote !== null) {
        if (c === '\\') {
          pos += 2;
          continue;
        }
        if (c === quote) quote = null;
        pos++;
        continue;
      }
      if (c === "'" || c === '"' || c === '`') {
        quote = c;
        pos++;
        continue;
      }
      if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) {
          return tagSource.slice(start, pos);
        }
      }
      pos++;
    }
  }

  return null;
}

function findHardcodedLightHexWithAdaptiveTextViolations(
  source: string,
): string[] {
  const violations: string[] = [];
  const stack: Array<{ tagName: string; lightHexBg: LightHexBgMatch | null }> =
    [];
  let line = 1;
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }

    if (ch === '<') {
      // Closing JSX tag: </TagName>
      if (source[i + 1] === '/') {
        const closeMatch = /^<\/([A-Za-z][A-Za-z0-9._-]*)\s*>/.exec(
          source.slice(i),
        );
        if (closeMatch) {
          const closeTagName = closeMatch[1];
          for (let s = stack.length - 1; s >= 0; s--) {
            if (stack[s].tagName === closeTagName) {
              stack.length = s;
              break;
            }
          }
          i += closeMatch[0].length;
          continue;
        }
      }

      // Opening JSX tag: <TagName ...> (avoid TS generics like fn<Type> or comparisons)
      const prevChar = i > 0 ? source[i - 1] : '';
      const isGenericPrefix = /[A-Za-z0-9_$]/.test(prevChar);
      if (!isGenericPrefix) {
        const openMatch = /^<([A-Za-z][A-Za-z0-9._-]*)(?=[\s/>])/.exec(
          source.slice(i),
        );
        if (openMatch) {
          const tagName = openMatch[1];
          const startLine = line;
          const tagStart = i;
          i += openMatch[0].length;

          let braceDepth = 0;
          let quote: "'" | '"' | '`' | null = null;
          let closed = false;

          while (i < source.length) {
            const c = source[i];
            if (c === '\n') {
              line++;
              i++;
              continue;
            }
            if (quote !== null) {
              if (c === '\\') {
                i += 2;
                continue;
              }
              if (c === quote) {
                quote = null;
              }
              i++;
              continue;
            }
            if (c === "'" || c === '"' || c === '`') {
              quote = c;
              i++;
              continue;
            }
            if (c === '{') {
              braceDepth++;
              i++;
              continue;
            }
            if (c === '}' && braceDepth > 0) {
              braceDepth--;
              i++;
              continue;
            }
            if (c === '>' && braceDepth === 0) {
              i++;
              closed = true;
              break;
            }
            i++;
          }

          if (closed) {
            const tagSource = source.slice(tagStart, i);
            const selfClosing = /\/\s*>$/.test(tagSource);
            const classNameVal =
              extractNamedJsxAttributeValue(tagSource, 'className') ?? '';
            const ownLightHexBg = extractHardcodedLightHexBg(
              classNameVal,
              startLine,
            );
            const resetsSurface = SEMANTIC_SURFACE_BG_RE.test(classNameVal);
            const hasAdaptiveText = ADAPTIVE_TEXT_TOKEN_RE.test(classNameVal);
            const parentLightHexBg =
              stack.length > 0 ? stack[stack.length - 1].lightHexBg : null;
            const effectiveLightHexBg =
              ownLightHexBg ?? (resetsSurface ? null : parentLightHexBg);

            if (effectiveLightHexBg !== null && hasAdaptiveText) {
              violations.push(
                `L${startLine}: bg-[${effectiveLightHexBg.hex}${effectiveLightHexBg.alphaSuffix}] (L${effectiveLightHexBg.line}, dark --pr-text ${effectiveLightHexBg.ratio.toFixed(2)}:1) + adaptive text token`,
              );
            }

            // Check mutually exclusive state class props independently
            for (const stateProp of [
              'activeClassName',
              'inactiveClassName',
            ] as const) {
              const propVal = extractNamedJsxAttributeValue(
                tagSource,
                stateProp,
              );
              if (!propVal) continue;
              const propLightHexBg = extractHardcodedLightHexBg(
                propVal,
                startLine,
              );
              if (propLightHexBg !== null && ADAPTIVE_TEXT_TOKEN_RE.test(propVal)) {
                violations.push(
                  `L${startLine}: ${stateProp} bg-[${propLightHexBg.hex}${propLightHexBg.alphaSuffix}] (dark --pr-text ${propLightHexBg.ratio.toFixed(2)}:1) + adaptive text token`,
                );
              }
            }

            if (!selfClosing) {
              stack.push({ tagName, lightHexBg: effectiveLightHexBg });
            }
            continue;
          }
        }
      }
    }

    i++;
  }

  return violations;
}

function extractCssProperty(block: string, propertyName: string): string {
  const propRe = new RegExp(
    `(?:^|[;\\s])${propertyName}\\s*:\\s*([^;]+);`,
    'i',
  );
  const match = propRe.exec(block);
  if (!match) {
    throw new Error(
      `Could not find CSS property ${propertyName} in block: ${block.trim()}`,
    );
  }
  return match[1].trim();
}

function findHardcodedFocusOutlineViolations(source: string): string[] {
  const violations: string[] = [];
  const stack: Array<{ tagName: string; inFixedCrimsonPanel: boolean }> = [];
  let line = 1;
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }

    if (ch === '<') {
      if (source[i + 1] === '/') {
        const closeMatch = /^<\/([A-Za-z][A-Za-z0-9._-]*)\s*>/.exec(
          source.slice(i),
        );
        if (closeMatch) {
          const closeTagName = closeMatch[1];
          for (let s = stack.length - 1; s >= 0; s--) {
            if (stack[s].tagName === closeTagName) {
              stack.length = s;
              break;
            }
          }
          i += closeMatch[0].length;
          continue;
        }
      }

      const prevChar = i > 0 ? source[i - 1] : '';
      const isGenericPrefix = /[A-Za-z0-9_$]/.test(prevChar);
      if (!isGenericPrefix) {
        const openMatch = /^<([A-Za-z][A-Za-z0-9._-]*)(?=[\s/>])/.exec(
          source.slice(i),
        );
        if (openMatch) {
          const tagName = openMatch[1];
          const startLine = line;
          const tagStart = i;
          i += openMatch[0].length;

          let braceDepth = 0;
          let quote: "'" | '"' | '`' | null = null;
          let closed = false;

          while (i < source.length) {
            const c = source[i];
            if (c === '\n') {
              line++;
              i++;
              continue;
            }
            if (quote !== null) {
              if (c === '\\') {
                i += 2;
                continue;
              }
              if (c === quote) quote = null;
              i++;
              continue;
            }
            if (c === "'" || c === '"' || c === '`') {
              quote = c;
              i++;
              continue;
            }
            if (c === '{') {
              braceDepth++;
              i++;
              continue;
            }
            if (c === '}' && braceDepth > 0) {
              braceDepth--;
              i++;
              continue;
            }
            if (c === '>' && braceDepth === 0) {
              i++;
              closed = true;
              break;
            }
            i++;
          }

          if (closed) {
            const tagSource = source.slice(tagStart, i);
            const selfClosing = /\/\s*>$/.test(tagSource);
            const classNameVal =
              extractNamedJsxAttributeValue(tagSource, 'className') ?? '';
            const parentInCrimson =
              stack.length > 0
                ? stack[stack.length - 1].inFixedCrimsonPanel
                : false;
            const startsCrimsonPanel =
              FIXED_DARK_CRIMSON_PANEL_RE.test(classNameVal);
            const resetsToThemeSurface =
              SEMANTIC_SURFACE_BG_RE.test(classNameVal) ||
              THEME_SURFACE_RESET_RE.test(classNameVal);
            const effectiveInCrimson = startsCrimsonPanel
              ? true
              : resetsToThemeSurface
                ? false
                : parentInCrimson;

            if (!effectiveInCrimson && classNameVal) {
              const matches = [
                ...classNameVal.matchAll(HARDCODED_FOCUS_OUTLINE_HEX_RE),
              ];
              for (const match of matches) {
                violations.push(`L${startLine}: ${match[1]}`);
              }
            }

            if (!selfClosing) {
              stack.push({ tagName, inFixedCrimsonPanel: effectiveInCrimson });
            }
            continue;
          }
        }
      }
    }

    i++;
  }

  return violations;
}

function findAttrBarBrightnessHoverViolations(source: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((lineText, idx) => {
    if (
      PR_ATTR_BAR_CLASS_RE.test(lineText) &&
      HOVER_BRIGHTNESS_110_RE.test(lineText)
    ) {
      violations.push(`L${idx + 1}: ${lineText.trim()}`);
    }
  });
  return violations;
}

function findLightAccentHoverWhiteTextViolations(source: string): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((lineText, idx) => {
    if (
      SOLID_LIGHT_ACCENT_HOVER_BG_RE.test(lineText) &&
      HOVER_TEXT_WHITE_RE.test(lineText)
    ) {
      violations.push(`L${idx + 1}: ${lineText.trim()}`);
    }
  });
  return violations;
}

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

      it('meets WCAG 2.2 SC 1.4.3 (>= 4.5:1) for --pr-on-primary on --pr-primary', () => {
        const primaryBg = tokens['--pr-primary'];
        const onPrimary = tokens['--pr-on-primary'];
        expect(primaryBg, `Missing --pr-primary in ${themeName}`).toBeDefined();
        expect(onPrimary, `Missing --pr-on-primary in ${themeName}`).toBeDefined();
        const ratio = contrastRatio(onPrimary, primaryBg);
        expect(
          ratio,
          `${themeName} --pr-on-primary (${onPrimary}) on --pr-primary (${primaryBg}) = ${ratio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(4.5);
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

      it('meets WCAG 2.2 SC 1.4.11 (>= 3.0:1) and AA (>= 4.5:1) for all eight RANK_CONFIGS icon tokens on surfaces and tinted badges', () => {
        const ranks = Object.values(RANK_CONFIGS);
        expect(ranks).toHaveLength(8);

        for (const cfg of ranks) {
          const cssVarName = `--pr-rank-${cfg.id}-icon`;
          const cssValue = tokens[cssVarName];
          const expectedHex = themeName === 'light' ? cfg.iconColorLight : cfg.iconColorDark;
          expect(cfg.iconColorVar).toBe(`var(${cssVarName})`);
          expect(cssValue, `Missing ${cssVarName} in ${themeName}`).toBe(expectedHex);

          for (const surfaceToken of SURFACES) {
            const bg = tokens[surfaceToken];
            const ratio = contrastRatio(expectedHex, bg);
            expect(
              ratio,
              `${themeName} rank ${cfg.id} (${expectedHex}) on ${surfaceToken} (${bg}) = ${ratio.toFixed(2)}:1`,
            ).toBeGreaterThanOrEqual(4.5);
          }

          for (const badgeSurface of ['--pr-surface', '--pr-surface-inset'] as const) {
            const tintedBg = blendHexOverBg(cfg.color, tokens[badgeSurface], 0.16);
            const badgeRatio = contrastRatio(expectedHex, tintedBg);
            expect(
              badgeRatio,
              `${themeName} rank ${cfg.id} (${expectedHex}) on 16% tinted badge over ${badgeSurface} (${tintedBg}) = ${badgeRatio.toFixed(2)}:1`,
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

      it('meets WCAG 2.2 SC 1.4.3 (>= 4.5:1) for opaque --pr-chip-*-bg tokens paired with --pr-accent-*-text, --pr-text, and --pr-text-muted, and for --pr-text over tinted surfaces', () => {
        const textHex = tokens['--pr-text'];
        const textMutedHex = tokens['--pr-text-muted'];
        for (const [chipBgToken, accentTextToken] of CHIP_PAIRS) {
          const chipBg = tokens[chipBgToken];
          const accentTextHex = tokens[accentTextToken];
          expect(chipBg, `Missing ${chipBgToken} in ${themeName}`).toBeDefined();
          expect(
            chipBg,
            `${themeName} ${chipBgToken} (${chipBg}) must be an opaque hex color to prevent stacked translucency contrast loss`,
          ).toMatch(/^#[0-9a-f]{6}$/i);
          expect(accentTextHex, `Missing ${accentTextToken} in ${themeName}`).toBeDefined();

          for (const surfaceToken of ['--pr-surface', '--pr-surface-alt', '--pr-surface-inset'] as const) {
            const surfaceHex = tokens[surfaceToken];
            const composited = compositeCssColorOverBg(chipBg, surfaceHex);
            const ratio = contrastRatio(accentTextHex, composited);
            expect(
              ratio,
              `${themeName} ${accentTextToken} (${accentTextHex}) on ${chipBgToken} over ${surfaceToken} (${composited}) = ${ratio.toFixed(2)}:1`,
            ).toBeGreaterThanOrEqual(4.5);
          }

          const primaryRatio = contrastRatio(textHex, chipBg);
          expect(
            primaryRatio,
            `${themeName} --pr-text (${textHex}) on ${chipBgToken} (${chipBg}) = ${primaryRatio.toFixed(2)}:1`,
          ).toBeGreaterThanOrEqual(4.5);

          const mutedRatio = contrastRatio(textMutedHex, chipBg);
          expect(
            mutedRatio,
            `${themeName} --pr-text-muted (${textMutedHex}) on ${chipBgToken} (${chipBg}) = ${mutedRatio.toFixed(2)}:1`,
          ).toBeGreaterThanOrEqual(4.5);
        }

        for (const [accentToken] of ACCENT_PAIRS) {
          const accentHex = tokens[accentToken];
          for (const chipSurface of ['--pr-surface', '--pr-surface-inset'] as const) {
            const tintedBg = blendHexOverBg(accentHex, tokens[chipSurface], 0.18);
            const textOnTintRatio = contrastRatio(textHex, tintedBg);
            expect(
              textOnTintRatio,
              `${themeName} --pr-text (${textHex}) on 18% ${accentToken} tint over ${chipSurface} (${tintedBg}) = ${textOnTintRatio.toFixed(2)}:1`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
      });

      it('meets WCAG 2.2 SC 1.4.11 (>= 3.0:1) for --pr-border-input against --pr-surface-inset', () => {
        const borderInput = tokens['--pr-border-input'];
        const surfaceInset = tokens['--pr-surface-inset'];
        expect(borderInput, `Missing --pr-border-input in ${themeName}`).toBeDefined();
        expect(surfaceInset, `Missing --pr-surface-inset in ${themeName}`).toBeDefined();
        const ratio = contrastRatio(borderInput, surfaceInset);
        expect(
          ratio,
          `${themeName} --pr-border-input (${borderInput}) vs --pr-surface-inset (${surfaceInset}) = ${ratio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(3.0);
      });

      it('meets WCAG 2.2 SC 1.4.11 (>= 3.0:1) for --pr-border-strong across all surfaces', () => {
        const borderStrong = tokens['--pr-border-strong'];
        expect(borderStrong, `Missing --pr-border-strong in ${themeName}`).toBeDefined();
        for (const surfaceToken of SURFACES) {
          const bg = tokens[surfaceToken];
          expect(bg, `Missing ${surfaceToken} in ${themeName}`).toBeDefined();
          const ratio = contrastRatio(borderStrong, bg);
          expect(
            ratio,
            `${themeName} --pr-border-strong (${borderStrong}) on ${surfaceToken} (${bg}) = ${ratio.toFixed(2)}:1`,
          ).toBeGreaterThanOrEqual(3.0);
        }
      });

      it('meets WCAG 2.2 SC 1.4.11 (>= 3.0:1) for all --pr-cat-* and --pr-status-* tokens across all surfaces, >= 4.5:1 in dark mode, and >= 4.5:1 for --pr-on-emerald on --pr-status-healthy', () => {
        for (const token of CATEGORY_AND_STATUS_TOKENS) {
          const color = tokens[token];
          expect(color, `Missing ${token} in ${themeName}`).toBeDefined();
          for (const surfaceToken of SURFACES) {
            const bg = tokens[surfaceToken];
            expect(bg, `Missing ${surfaceToken} in ${themeName}`).toBeDefined();
            const ratio = contrastRatio(color, bg);
            expect(
              ratio,
              `${themeName} ${token} (${color}) on ${surfaceToken} (${bg}) = ${ratio.toFixed(2)}:1`,
            ).toBeGreaterThanOrEqual(3.0);
            if (themeName === 'dark') {
              expect(
                ratio,
                `dark ${token} (${color}) on ${surfaceToken} (${bg}) = ${ratio.toFixed(2)}:1`,
              ).toBeGreaterThanOrEqual(4.5);
            }
          }
          if (themeName === 'dark') {
            const darkInkRatio = contrastRatio('#111110', color);
            expect(
              darkInkRatio,
              `dark ink (#111110) on ${token} (${color}) = ${darkInkRatio.toFixed(2)}:1`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }

        const healthyBg = tokens['--pr-status-healthy'];
        const onEmerald = tokens['--pr-on-emerald'];
        expect(healthyBg, `Missing --pr-status-healthy in ${themeName}`).toBeDefined();
        expect(onEmerald, `Missing --pr-on-emerald in ${themeName}`).toBeDefined();
        const healthyInkRatio = contrastRatio(onEmerald, healthyBg);
        expect(
          healthyInkRatio,
          `${themeName} --pr-on-emerald (${onEmerald}) on --pr-status-healthy (${healthyBg}) = ${healthyInkRatio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(4.5);
      });

      it('meets WCAG 2.2 SC 1.4.3 (>= 4.5:1) for fixed dark header subtitle token --pr-on-dark-muted on #3C3C3B', () => {
        const darkMuted = tokens['--pr-on-dark-muted'];
        expect(darkMuted, `Missing --pr-on-dark-muted in ${themeName}`).toBeDefined();
        const ratio = contrastRatio(darkMuted, '#3C3C3B');
        expect(ratio).toBeGreaterThanOrEqual(4.5);
      });

      it('meets WCAG 2.2 SC 1.4.3 (>= 4.5:1) for --pr-text on --pr-pokedex-cream', () => {
        const textHex = tokens['--pr-text'];
        const creamHex = tokens['--pr-pokedex-cream'];
        expect(textHex, `Missing --pr-text in ${themeName}`).toBeDefined();
        expect(creamHex, `Missing --pr-pokedex-cream in ${themeName}`).toBeDefined();
        const ratio = contrastRatio(textHex, creamHex);
        expect(
          ratio,
          `${themeName} --pr-text (${textHex}) on --pr-pokedex-cream (${creamHex}) = ${ratio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(4.5);
      });

      it('meets WCAG 2.2 SC 1.4.3 (>= 4.5:1) for --pr-accent-crimson-text on .pr-btn-secondary resting (--pr-surface-alt) and hover (--pr-surface-hover) surfaces', () => {
        const crimsonText = tokens['--pr-accent-crimson-text'];
        expect(crimsonText, `Missing --pr-accent-crimson-text in ${themeName}`).toBeDefined();
        for (const surfaceToken of ['--pr-surface-alt', '--pr-surface-hover'] as const) {
          const bg = tokens[surfaceToken];
          expect(bg, `Missing ${surfaceToken} in ${themeName}`).toBeDefined();
          const ratio = contrastRatio(crimsonText, bg);
          expect(
            ratio,
            `${themeName} --pr-accent-crimson-text (${crimsonText}) on ${surfaceToken} (${bg}) = ${ratio.toFixed(2)}:1`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      });

      it('meets WCAG 2.2 SC 1.4.3 (>= 4.5:1) for all --pr-status-badge-* active/inactive pairs and SC 1.4.11 (>= 3.0:1) for inactive toggle borders', () => {
        for (const [bgToken, inkToken] of STATUS_BADGE_PAIRS) {
          const bg = tokens[bgToken];
          const ink = tokens[inkToken];
          expect(bg, `Missing ${bgToken} in ${themeName}`).toBeDefined();
          expect(ink, `Missing ${inkToken} in ${themeName}`).toBeDefined();
          const ratio = contrastRatio(ink, bg);
          expect(
            ratio,
            `${themeName} ${inkToken} (${ink}) on ${bgToken} (${bg}) = ${ratio.toFixed(2)}:1`,
          ).toBeGreaterThanOrEqual(4.5);
        }

        const inactiveBg = tokens['--pr-status-badge-inactive-bg'];
        const inactiveInk = tokens['--pr-status-badge-inactive-ink'];
        const inactiveBorder = tokens['--pr-status-badge-inactive-border'];
        expect(inactiveBg, `Missing --pr-status-badge-inactive-bg in ${themeName}`).toBeDefined();
        expect(inactiveInk, `Missing --pr-status-badge-inactive-ink in ${themeName}`).toBeDefined();
        expect(inactiveBorder, `Missing --pr-status-badge-inactive-border in ${themeName}`).toBeDefined();

        const inactiveTextRatio = contrastRatio(inactiveInk, inactiveBg);
        expect(
          inactiveTextRatio,
          `${themeName} --pr-status-badge-inactive-ink (${inactiveInk}) on --pr-status-badge-inactive-bg (${inactiveBg}) = ${inactiveTextRatio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(4.5);

        for (const surfaceToken of [
          '--pr-status-badge-inactive-bg',
          '--pr-surface',
          '--pr-surface-alt',
          '--pr-surface-inset',
        ] as const) {
          const surfaceHex = tokens[surfaceToken];
          expect(surfaceHex, `Missing ${surfaceToken} in ${themeName}`).toBeDefined();
          const borderRatio = contrastRatio(inactiveBorder, surfaceHex);
          expect(
            borderRatio,
            `${themeName} --pr-status-badge-inactive-border (${inactiveBorder}) against ${surfaceToken} (${surfaceHex}) = ${borderRatio.toFixed(2)}:1`,
          ).toBeGreaterThanOrEqual(3.0);
        }
      });
    });
  }

  it('guarantees >= 4.5:1 header text and >= 3.0:1 icon contrast for all HOTSPOT_KIND_META entries', () => {
    const entries = Object.entries(HOTSPOT_KIND_META);
    expect(entries).toHaveLength(7);

    for (const [kind, meta] of entries) {
      expect(meta.inkColor).toBe(getContrastTextForHex(meta.color));
      const ratio = contrastRatio(meta.inkColor, meta.color);
      expect(
        ratio,
        `HOTSPOT_KIND_META.${kind} (${meta.inkColor} on ${meta.color}) = ${ratio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(4.5);
    }

    // Regression check for shop (#D99B26): dark ink #111110 achieves 7.80:1 vs white 2.42:1
    expect(HOTSPOT_KIND_META.shop.inkColor).toBe('#111110');
  });

  it('uses --pr-focus-ring for global :focus-visible, --pr-border-input for .pr-input, --pr-on-crimson for .pr-btn-primary, and preserves forced-colors & legacy CSS aliases', () => {
    expect(indexCss).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--pr-focus-ring\);/);
    expect(indexCss).toMatch(/\.pr-input\s*\{[^}]*border:\s*1px solid var\(--pr-border-input\);/);
    expect(indexCss).toMatch(/@media\s*\(forced-colors:\s*active\)\s*\{[^}]*\.pr-input:focus-visible/);
    expect(indexCss).toMatch(/\.pr-btn-primary\s*\{[^}]*color:\s*var\(--pr-on-crimson\);/);
    for (const alias of LEGACY_ALIASES) {
      expect(LIGHT_TOKENS[alias], `Missing legacy alias ${alias}`).toBeDefined();
    }
  });

  it('declares @custom-variant dark bound to [data-theme="dark"] after @import "tailwindcss" in src/index.css', () => {
    expect(indexCss).toMatch(
      /@import\s+["']tailwindcss["'];\s*@custom-variant\s+dark\s+\(&:\s*where\(\[data-theme=["']dark["']\],\s*\[data-theme=["']dark["']\]\s*\*\)\);/,
    );
  });

  it('blocks non-text crimson labels, uncalibrated hardcoded bg-[#...] + text-white, and hardcoded text-[#...] on pr-btn-secondary across all TS/TSX files', () => {
    const crimsonViolations: string[] = [];
    const whiteOnHexViolations: string[] = [];
    const secondaryBtnHexTextViolations: string[] = [];

    for (const [filePath, source] of Object.entries(COMPONENT_SOURCES)) {
      for (const hit of findNonTextCrimsonViolations(source)) {
        crimsonViolations.push(`${filePath} ${hit}`);
      }
      for (const hit of findHardcodedWhiteOnHexViolations(source)) {
        whiteOnHexViolations.push(`${filePath} ${hit}`);
      }
      for (const hit of findSecondaryButtonHardcodedHexTextViolations(source)) {
        secondaryBtnHexTextViolations.push(`${filePath} ${hit}`);
      }
    }

    expect(
      crimsonViolations,
      `Found non-text --pr-accent-crimson foreground usage:\n${crimsonViolations.join('\n')}`,
    ).toEqual([]);
    expect(
      whiteOnHexViolations,
      `Found hardcoded bg-[#...] + text-white with < 4.5:1 contrast:\n${whiteOnHexViolations.join('\n')}`,
    ).toEqual([]);
    expect(
      secondaryBtnHexTextViolations,
      `Found hardcoded text-[#...] override on pr-btn-secondary:\n${secondaryBtnHexTextViolations.join('\n')}`,
    ).toEqual([]);
  });

  it('blocks non-text accent foregrounds on tinted chip backgrounds, translucent accent text, nested muted text on tinted containers, stacked translucent chips, and translucent white labels across all app and component TS/TSX files', () => {
    const chipViolations: string[] = [];
    const inlineColorMixViolations: string[] = [];
    const translucentAccentViolations: string[] = [];
    const nestedTintedChipViolations: string[] = [];
    const nestedMutedInTintedViolations: string[] = [];
    const stackedTranslucentChipViolations: string[] = [];

    for (const [filePath, source] of Object.entries(COMPONENT_SOURCES)) {
      for (const hit of findNonTextTintedChipViolations(source)) {
        chipViolations.push(`${filePath} ${hit}`);
      }
      for (const hit of findInlineColorMixTintedChipViolations(source)) {
        inlineColorMixViolations.push(`${filePath} ${hit}`);
      }
      for (const hit of findTranslucentAccentTextViolations(source)) {
        translucentAccentViolations.push(`${filePath} ${hit}`);
      }
      for (const hit of findNestedNonTextTintedChipViolations(source)) {
        nestedTintedChipViolations.push(`${filePath} ${hit}`);
      }
      if (!LEGACY_NESTED_MUTED_IN_TINTED_FILES.has(filePath)) {
        for (const hit of findNestedMutedTextInTintedContainerViolations(source)) {
          nestedMutedInTintedViolations.push(`${filePath} ${hit}`);
        }
      }
      if (!LEGACY_STACKED_TRANSLUCENT_CHIP_FILES.has(filePath)) {
        for (const hit of findStackedTranslucentTintedChipViolations(source)) {
          stackedTranslucentChipViolations.push(`${filePath} ${hit}`);
        }
      }
    }

    expect(
      chipViolations,
      `Found non-text accent foreground on tinted chip background:\n${chipViolations.join('\n')}`,
    ).toEqual([]);
    expect(
      inlineColorMixViolations,
      `Found inline color-mix or tinted chip background paired with raw --pr-accent-* foreground:\n${inlineColorMixViolations.join('\n')}`,
    ).toEqual([]);
    expect(
      translucentAccentViolations,
      `Found translucent --pr-accent-* text (use opaque --pr-accent-*-text instead):\n${translucentAccentViolations.join('\n')}`,
    ).toEqual([]);
    expect(
      nestedTintedChipViolations,
      `Found raw --pr-accent-* foreground on child element inside tinted chip container:\n${nestedTintedChipViolations.join('\n')}`,
    ).toEqual([]);
    expect(
      nestedMutedInTintedViolations,
      `Found --pr-text-muted nested inside translucent tinted container (use --pr-text or --pr-accent-*-text instead):\n${nestedMutedInTintedViolations.join('\n')}`,
    ).toEqual([]);
    expect(
      stackedTranslucentChipViolations,
      `Found translucent tinted chip stacked inside tinted container (use opaque --pr-chip-*-bg or --pr-surface instead):\n${stackedTranslucentChipViolations.join('\n')}`,
    ).toEqual([]);
    expect(COMPONENT_SOURCES['../components/SkillCheckDialog.tsx']).not.toContain('text-white/85');
    expect(COMPONENT_SOURCES['../components/map/HotspotPopover.tsx']).not.toContain('text-white/85');
    expect(COMPONENT_SOURCES['../components/TeamTab.tsx']).not.toContain('bg-white/20');
    expect(COMPONENT_SOURCES['../components/DiceTray.tsx']).toContain("var(--pr-on-emerald)");
    expect(COMPONENT_SOURCES['../components/DiceTray.tsx']).not.toContain("'#FFFFFF'");
  });

  it('blocks hardcoded #1E6B40/#B82525 badge classes and text-[var(--pr-pokedex-red)] in Arena HUD and MoveDisplay', () => {
    const arenaBadgeViolations: string[] = [];

    for (const filePath of ARENA_BADGE_FILES) {
      const source = COMPONENT_SOURCES[filePath];
      expect(source, `Expected TSX source for ${filePath}`).toBeDefined();
      for (const hit of findHardcodedArenaBadgeViolations(source)) {
        arenaBadgeViolations.push(`${filePath} ${hit}`);
      }
    }

    expect(
      arenaBadgeViolations,
      `Found hardcoded Arena badge hex/pokedex-red text usage:\n${arenaBadgeViolations.join('\n')}`,
    ).toEqual([]);
  });

  it('blocks raw Tailwind palette color classes across all app and component TS/TSX files', () => {
    const rawPaletteViolations: string[] = [];

    for (const [filePath, source] of Object.entries(COMPONENT_SOURCES)) {
      for (const hit of findRawTailwindPaletteViolations(source)) {
        rawPaletteViolations.push(`${filePath} ${hit}`);
      }
    }

    expect(
      rawPaletteViolations,
      `Found raw Tailwind palette color utilities instead of --pr-* semantic tokens:\n${rawPaletteViolations.join('\n')}`,
    ).toEqual([]);
  });

  it('blocks bg-[var(--pr-primary)] paired with hardcoded text-white across all app and component TS/TSX files', () => {
    const whiteOnPrimaryViolations: string[] = [];

    for (const [filePath, source] of Object.entries(COMPONENT_SOURCES)) {
      for (const hit of findWhiteOnPrimaryViolations(source)) {
        whiteOnPrimaryViolations.push(`${filePath} ${hit}`);
      }
    }

    expect(
      whiteOnPrimaryViolations,
      `Found bg-[var(--pr-primary)] paired with hardcoded text-white (use text-[var(--pr-on-primary)] instead):\n${whiteOnPrimaryViolations.join('\n')}`,
    ).toEqual([]);
  });

  it('blocks inactiveClassName opacity dimming across all app and component TS/TSX files and non-disabled opacity dimming in migrated components', () => {
    const inactiveToggleOpacityViolations: string[] = [];
    const rawAccentHoverOpacityViolations: string[] = [];
    const migratedOpacityDimmingViolations: string[] = [];

    for (const [filePath, source] of Object.entries(COMPONENT_SOURCES)) {
      for (const hit of findInactiveToggleOpacityViolations(source)) {
        inactiveToggleOpacityViolations.push(`${filePath} ${hit}`);
      }
      for (const hit of findRawAccentHoverOpacityViolations(source)) {
        rawAccentHoverOpacityViolations.push(`${filePath} ${hit}`);
      }
    }

    for (const filePath of MIGRATED_NO_OPACITY_DIMMING_FILES) {
      const source = COMPONENT_SOURCES[filePath];
      expect(source, `Expected TSX source for ${filePath}`).toBeDefined();
      for (const hit of findNonDisabledOpacityDimmingViolations(source)) {
        migratedOpacityDimmingViolations.push(`${filePath} ${hit}`);
      }
    }

    expect(
      inactiveToggleOpacityViolations,
      `Found inactiveClassName using opacity-* dimming instead of semantic surface/border tokens:\n${inactiveToggleOpacityViolations.join('\n')}`,
    ).toEqual([]);
    expect(
      rawAccentHoverOpacityViolations,
      `Found raw --pr-accent-* foreground paired with hover:opacity-* dimming:\n${rawAccentHoverOpacityViolations.join('\n')}`,
    ).toEqual([]);
    expect(
      migratedOpacityDimmingViolations,
      `Found non-disabled opacity-* dimming in migrated components:\n${migratedOpacityDimmingViolations.join('\n')}`,
    ).toEqual([]);

    const mapCanvasSource = COMPONENT_SOURCES['../components/map/MapCanvas.tsx'];
    expect(mapCanvasSource).not.toContain('hover:opacity-80');

    const mapSidebarSource = COMPONENT_SOURCES['../components/map/MapSidebar.tsx'];
    expect(mapSidebarSource).not.toContain('#D9531E');
    expect(mapSidebarSource).not.toContain('ring-[#232323]');
    expect(mapSidebarSource).toContain('--pr-status-badge-bru-bg');
    expect(mapSidebarSource).toContain('--pr-status-badge-inactive-bg');

    const manageMovesSource = COMPONENT_SOURCES['../components/team/ManageMovesModal.tsx'];
    expect(manageMovesSource).not.toContain('bg-[var(--pr-surface-inset)]/55');
    expect(manageMovesSource).toContain(
      'border-dashed border-[var(--pr-border)] bg-[var(--pr-surface-alt)]',
    );
  });

  it('blocks hardcoded light hex backgrounds paired with theme-adaptive text tokens and ensures MapCanvas overlays pass WCAG 2.2 AA in light and dark themes', () => {
    const mixedThemeOverlayViolations: string[] = [];

    for (const [filePath, source] of Object.entries(COMPONENT_SOURCES)) {
      for (const hit of findHardcodedLightHexWithAdaptiveTextViolations(source)) {
        mixedThemeOverlayViolations.push(`${filePath} ${hit}`);
      }
    }

    expect(
      mixedThemeOverlayViolations,
      `Found hardcoded light hex background paired with theme-adaptive text token:\n${mixedThemeOverlayViolations.join('\n')}`,
    ).toEqual([]);

    const mapCanvasSource = COMPONENT_SOURCES['../components/map/MapCanvas.tsx'];
    expect(mapCanvasSource).toContain('bg-[var(--pr-surface)]/95');
    expect(mapCanvasSource).toContain('bg-[var(--pr-surface)]/90');
    expect(mapCanvasSource).toContain('text-[var(--pr-accent-teal-text)]');
    expect(mapCanvasSource).not.toContain('bg-[#EAE7DC]/95');
    expect(mapCanvasSource).not.toContain('bg-[#EAE7DC]/90');
    expect(mapCanvasSource).not.toContain('text-[#267D73]');

    for (const [themeName, tokens] of [
      ['light', LIGHT_TOKENS],
      ['dark', DARK_TOKENS],
    ] as const) {
      const errorOverlayBg = blendHexOverBg(tokens['--pr-surface'], '#EAE7DC', 0.95);
      const loadingOverlayBg = blendHexOverBg(tokens['--pr-surface'], '#EAE7DC', 0.9);

      expect(
        contrastRatio(tokens['--pr-text'], errorOverlayBg),
        `${themeName} error overlay text contrast`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(tokens['--pr-accent-crimson-text'], errorOverlayBg),
        `${themeName} error overlay icon contrast`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        contrastRatio(tokens['--pr-text-muted'], loadingOverlayBg),
        `${themeName} loading overlay text contrast`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(tokens['--pr-accent-teal-text'], loadingOverlayBg),
        `${themeName} loading overlay spinner contrast`,
      ).toBeGreaterThanOrEqual(3.0);
    }
  });

  it('blocks hardcoded focus-visible:outline-[#...] on theme-surface components and hover:brightness-110 on .pr-attr-bar while verifying button.pr-attr-bar:hover contrast in both themes', () => {
    const focusOutlineViolations: string[] = [];
    const attrBarHoverViolations: string[] = [];

    for (const [filePath, source] of Object.entries(COMPONENT_SOURCES)) {
      for (const hit of findHardcodedFocusOutlineViolations(source)) {
        focusOutlineViolations.push(`${filePath} ${hit}`);
      }
      for (const hit of findAttrBarBrightnessHoverViolations(source)) {
        attrBarHoverViolations.push(`${filePath} ${hit}`);
      }
    }

    expect(
      focusOutlineViolations,
      `Found hardcoded focus-visible:outline-[#...] on theme-surface component (inherit global --pr-focus-ring instead):\n${focusOutlineViolations.join('\n')}`,
    ).toEqual([]);
    expect(
      attrBarHoverViolations,
      `Found hover:brightness-110 on .pr-attr-bar (use darkened button.pr-attr-bar:hover background in src/index.css instead):\n${attrBarHoverViolations.join('\n')}`,
    ).toEqual([]);

    const lightAttrHoverBlock = extractCssBlock(
      indexCss,
      /(?:^|\n)\s*button\.pr-attr-bar:hover\s*\{/,
    );
    const darkAttrHoverBlock = extractCssBlock(
      indexCss,
      /:root\[data-theme=["']?dark["']?\]\s+button\.pr-attr-bar:hover\s*\{/,
    );
    const lightAttrHoverBg = extractCssProperty(
      lightAttrHoverBlock,
      'background-color',
    );
    const darkAttrHoverBg = extractCssProperty(
      darkAttrHoverBlock,
      'background-color',
    );

    expect(
      contrastRatio('#ffffff', lightAttrHoverBg),
      `light button.pr-attr-bar:hover (${lightAttrHoverBg}) white text contrast`,
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio('#ffffff', darkAttrHoverBg),
      `dark button.pr-attr-bar:hover (${darkAttrHoverBg}) white text contrast`,
    ).toBeGreaterThanOrEqual(4.5);

    for (const [themeName, tokens] of [
      ['light', LIGHT_TOKENS],
      ['dark', DARK_TOKENS],
    ] as const) {
      expect(
        contrastRatio(tokens['--pr-focus-ring'], tokens['--pr-surface']),
        `${themeName} --pr-focus-ring on --pr-surface`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        contrastRatio(tokens['--pr-focus-ring'], tokens['--pr-bg']),
        `${themeName} --pr-focus-ring on --pr-bg`,
      ).toBeGreaterThanOrEqual(3.0);
    }

    expect(indexCss).toContain('@media (forced-colors: active)');
  });

  it('blocks solid dark-mode light-accent hover backgrounds paired with hover:text-white and verifies migrated battle-bag gold pills', () => {
    const hoverWhiteViolations: string[] = [];

    for (const [filePath, source] of Object.entries(COMPONENT_SOURCES)) {
      for (const hit of findLightAccentHoverWhiteTextViolations(source)) {
        hoverWhiteViolations.push(`${filePath} ${hit}`);
      }
    }

    expect(
      hoverWhiteViolations,
      `Found solid dark-mode light-accent hover background paired with hover:text-white (use paired --pr-on-* hover text instead):\n${hoverWhiteViolations.join('\n')}`,
    ).toEqual([]);

    const trainerDialogSource = COMPONENT_SOURCES['../components/TrainerDialog.tsx'];
    expect(trainerDialogSource).toContain(
      'hover:bg-[var(--pr-accent-teal)] hover:text-[var(--pr-on-teal)]',
    );
    expect(trainerDialogSource).not.toContain(
      'hover:bg-[var(--pr-accent-teal)] hover:text-white',
    );

    const masterActionsSource =
      COMPONENT_SOURCES['../components/arena/MasterActionsTab.tsx'];
    expect(masterActionsSource).toContain(
      "border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-text)]",
    );

    const bagCaptureSource =
      COMPONENT_SOURCES['../components/playerArena/BagCaptureTeamPanels.tsx'];
    expect(bagCaptureSource).toContain(
      "border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-text)]",
    );
    expect(bagCaptureSource).not.toContain(
      "border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/16",
    );
  });

  it('uses semantic teal tokens on MapTab quick upload FileUploadButton and passes WCAG 2.2 AA contrast in light and dark themes', () => {
    const mapTabSource = COMPONENT_SOURCES['../components/MapTab.tsx'];
    expect(mapTabSource, 'Expected TSX source for ../components/MapTab.tsx').toBeDefined();

    const uploadButtonMatch = mapTabSource.match(
      /<FileUploadButton\b(?:[^<]|<Upload\b[^>]*\/>)*?\/>/,
    );
    expect(
      uploadButtonMatch,
      'Expected quick map upload <FileUploadButton ... /> in src/components/MapTab.tsx',
    ).not.toBeNull();

    const uploadButtonJsx = uploadButtonMatch![0];
    expect(uploadButtonJsx).not.toMatch(/#267D73/i);
    expect(uploadButtonJsx).not.toContain('text-[var(--pr-accent-teal)]');
    expect(uploadButtonJsx).toContain('text-[var(--pr-accent-teal-text)]');
    expect(uploadButtonJsx).toContain('border-[var(--pr-accent-teal)]');
    expect(uploadButtonJsx).toContain('bg-[var(--pr-chip-teal-bg)]');
    expect(uploadButtonJsx).toContain('hover:bg-[var(--pr-accent-teal)]/22');

    for (const [themeName, tokens] of [
      ['light', LIGHT_TOKENS],
      ['dark', DARK_TOKENS],
    ] as const) {
      const tealText = tokens['--pr-accent-teal-text'];
      const tealAccent = tokens['--pr-accent-teal'];
      const chipTealBg = tokens['--pr-chip-teal-bg'];
      const surfaceBg = tokens['--pr-surface'];
      const primaryText = tokens['--pr-text'];

      const restingIconRatio = contrastRatio(tealText, chipTealBg);
      expect(
        restingIconRatio,
        `${themeName} upload icon --pr-accent-teal-text (${tealText}) on --pr-chip-teal-bg (${chipTealBg}) = ${restingIconRatio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(4.5);

      const borderRatio = contrastRatio(tealAccent, surfaceBg);
      expect(
        borderRatio,
        `${themeName} upload border --pr-accent-teal (${tealAccent}) on --pr-surface (${surfaceBg}) = ${borderRatio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(3.0);

      const hoverBg = blendHexOverBg(tealAccent, surfaceBg, 0.22);
      const hoverIconRatio = contrastRatio(tealText, hoverBg);
      expect(
        hoverIconRatio,
        `${themeName} upload icon --pr-accent-teal-text (${tealText}) on 22% hover tint (${hoverBg}) = ${hoverIconRatio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(4.5);

      const hoverTextRatio = contrastRatio(primaryText, hoverBg);
      expect(
        hoverTextRatio,
        `${themeName} upload label --pr-text (${primaryText}) on 22% hover tint (${hoverBg}) = ${hoverTextRatio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('catches deliberate regressions in static TSX contrast scanners', () => {
    expect(
      findNonTextTintedChipViolations(
        '<span className="bg-[var(--pr-accent-emerald)]/15 text-[var(--pr-accent-emerald)]">Bad</span>',
      ),
    ).toHaveLength(1);
    expect(
      findNonTextTintedChipViolations(
        '<span className="bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald)]">Bad</span>',
      ),
    ).toHaveLength(1);
    expect(
      findNonTextTintedChipViolations(
        '<button className="bg-[var(--pr-surface-inset)] text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/20">Bad Hover</button>',
      ),
    ).toHaveLength(1);
    expect(
      findNonTextTintedChipViolations(
        '<button className="bg-[var(--pr-surface-inset)] text-[var(--pr-accent-sky)] focus-visible:bg-[var(--pr-accent-sky)]/25">Bad Focus</button>',
      ),
    ).toHaveLength(1);
    expect(
      findNonTextTintedChipViolations(
        '<button className="bg-[var(--pr-surface-inset)] text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/20">Good Hover</button>',
      ),
    ).toHaveLength(0);
    expect(
      findRawAccentHoverOpacityViolations(
        '<summary className="cursor-pointer font-bold text-[var(--pr-accent-gold)] hover:opacity-90">Bad</summary>',
      ),
    ).toHaveLength(1);
    expect(
      findRawAccentHoverOpacityViolations(
        '<button className="font-semibold text-[var(--pr-accent-sky)] hover:opacity-80">Bad</button>',
      ),
    ).toHaveLength(1);
    expect(
      findRawAccentHoverOpacityViolations(
        '<button className="bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)] hover:opacity-90">Good Solid</button>',
      ),
    ).toHaveLength(0);
    expect(
      findRawAccentHoverOpacityViolations(
        '<button className="font-semibold text-[var(--pr-accent-sky-text)] transition-colors hover:underline">Good</button>',
      ),
    ).toHaveLength(0);
    expect(
      findTranslucentAccentTextViolations(
        '<p className="text-[11px] text-[var(--pr-accent-sky)]/85">Bad</p>',
      ),
    ).toHaveLength(1);
    expect(
      findTranslucentAccentTextViolations(
        '<p className="text-[11px] text-[var(--pr-accent-emerald-text)]/80">Bad</p>',
      ),
    ).toHaveLength(1);
    expect(
      findTranslucentAccentTextViolations(
        '<p className="text-[11px] text-[var(--pr-accent-sky-text)]">Good</p>',
      ),
    ).toHaveLength(0);
    expect(
      findNestedNonTextTintedChipViolations(
        `<section className="bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]">
          <h2 className="font-bold text-[var(--pr-accent-emerald)]">Bad Heading</h2>
          <p className="text-[11px] text-[var(--pr-accent-emerald)]/80">Bad Subtitle</p>
        </section>`,
      ),
    ).toHaveLength(2);
    expect(
      findNestedNonTextTintedChipViolations(
        `<section className="bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]">
          <Shield className="h-4 w-4 text-[var(--pr-accent-sky)]" aria-hidden="true" />
          <div className="font-bold text-[var(--pr-accent-sky-text)]">Good Heading</div>
          <button className="bg-[var(--pr-surface-inset)] text-[var(--pr-accent-sky)]">Reset Surface</button>
        </section>`,
      ),
    ).toHaveLength(0);
    expect(
      findNestedMutedTextInTintedContainerViolations(
        `<button className="bg-[var(--pr-accent-gold)]/16 text-[var(--pr-text)]">
          <span className="text-[var(--pr-text-muted)]">(12 PS)</span>
        </button>`,
      ),
    ).toHaveLength(1);
    expect(
      findNestedMutedTextInTintedContainerViolations(
        `<button className="bg-[var(--pr-accent-gold)]/16 text-[var(--pr-text)]">
          <span>(12 PS)</span>
          <span className="bg-[var(--pr-surface)] text-[var(--pr-text-muted)]">Reset</span>
        </button>`,
      ),
    ).toHaveLength(0);
    expect(
      findStackedTranslucentTintedChipViolations(
        `<div className="bg-[var(--pr-accent-gold)]/10">
          <span className="bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson-text)]">KO</span>
        </div>`,
      ),
    ).toHaveLength(1);
    expect(
      findStackedTranslucentTintedChipViolations(
        `<div className="bg-[var(--pr-accent-gold)]/10">
          <span className="bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]">Player</span>
          <button className="bg-[var(--pr-surface)] text-[var(--pr-accent-gold-text)]">Roll</button>
        </div>`,
      ),
    ).toHaveLength(0);
    expect(
      findInlineColorMixTintedChipViolations(
        `<span style={{ backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 18%, transparent)', color: 'var(--pr-accent-gold)' }}>Bad</span>`,
      ),
    ).toHaveLength(1);
    expect(
      findInlineColorMixTintedChipViolations(
        `<span style={{ backgroundColor: 'var(--pr-chip-gold-bg)', color: 'var(--pr-accent-gold)' }}>Bad</span>`,
      ),
    ).toHaveLength(1);
    expect(
      findInlineColorMixTintedChipViolations(
        `<span style={{ backgroundColor: 'var(--pr-chip-gold-bg)', color: 'var(--pr-accent-gold-text)' }}>Good</span>`,
      ),
    ).toHaveLength(0);
    expect(
      findNonTextCrimsonViolations(
        '<span className="bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson)]">Bad</span>',
      ),
    ).toHaveLength(1);
    expect(
      findHardcodedWhiteOnHexViolations(
        '<button className="bg-[#649E36] text-white">Bad</button>',
      ),
    ).toHaveLength(1);
    expect(
      findHardcodedWhiteOnHexViolations(
        '<div className="bg-[#D99B26] text-white">Bad</div>',
      ),
    ).toHaveLength(1);
    expect(
      findHardcodedArenaBadgeViolations(
        '<span className="border-[#1E6B40] bg-[#1E6B40]/14 text-[#1E6B40]">1</span>',
      ),
    ).toHaveLength(1);
    expect(
      findHardcodedArenaBadgeViolations(
        '<span className="border-[#B82525]/50 bg-[#B82525]/12 text-[#B82525]">1</span>',
      ),
    ).toHaveLength(1);
    expect(
      findHardcodedArenaBadgeViolations(
        '<span className="bg-[#B82525]/15 text-[var(--pr-pokedex-red)]">Prec -2</span>',
      ),
    ).toHaveLength(1);
    expect(
      findHardcodedArenaBadgeViolations(
        '<span className="bg-[#232323]/60 text-[#F9EAC7]">Header Pill</span>',
      ),
    ).toHaveLength(0);
    expect(
      findHardcodedArenaBadgeViolations(
        'className="shadow-md ring-2 ring-[var(--pr-pokedex-red)]/30"',
      ),
    ).toHaveLength(0);
    expect(
      findRawTailwindPaletteViolations(
        '<span className="border-amber-400/60 bg-amber-500/15 text-[var(--pr-accent-gold-text)]">Bad</span>',
      ),
    ).toHaveLength(1);
    expect(
      findRawTailwindPaletteViolations(
        '<button className="bg-amber-400 text-slate-950 hover:bg-amber-300">Bad</button>',
      ),
    ).toHaveLength(1);
    expect(
      findRawTailwindPaletteViolations(
        '<input type="checkbox" className="h-4 w-4 accent-emerald-500" />',
      ),
    ).toHaveLength(1);
    expect(
      findRawTailwindPaletteViolations(
        '<div className="bg-gradient-to-r from-indigo-500 via-purple-500 to-sky-500 ring-red-500/40" />',
      ),
    ).toHaveLength(1);
    expect(
      findRawTailwindPaletteViolations(
        '<button className="bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)] hover:opacity-90">Good</button>',
      ),
    ).toHaveLength(0);
    expect(
      findRawTailwindPaletteViolations(
        '<header className="bg-black/40 text-white border-white/20">Dark Hardware Header</header>',
      ),
    ).toHaveLength(0);
    expect(
      findRawTailwindPaletteViolations(
        '<input type="checkbox" className="h-4 w-4 accent-[var(--pr-accent-emerald)]" />',
      ),
    ).toHaveLength(0);
    expect(
      findWhiteOnPrimaryViolations(
        '<span className="rounded bg-[var(--pr-primary)] px-1 py-0.5 text-[11px] font-bold text-white">IT</span>',
      ),
    ).toHaveLength(1);
    expect(
      findWhiteOnPrimaryViolations(
        '<span className="text-white font-bold bg-[var(--pr-primary)]">EN</span>',
      ),
    ).toHaveLength(1);
    expect(
      findWhiteOnPrimaryViolations(
        '<span className="rounded bg-[var(--pr-primary)] px-1 py-0.5 text-[11px] font-bold text-[var(--pr-on-primary)]">IT</span>',
      ),
    ).toHaveLength(0);
    expect(
      findWhiteOnPrimaryViolations(
        '<header className="bg-[#3C3C3B] text-white">Dark Header</header>',
      ),
    ).toHaveLength(0);
    expect(
      findSecondaryButtonHardcodedHexTextViolations(
        '<button className="pr-btn-secondary border-[var(--pr-accent-crimson)]/40 px-2.5 py-1 text-xs text-[#FCA5A5]">Reset</button>',
      ),
    ).toHaveLength(1);
    expect(
      findSecondaryButtonHardcodedHexTextViolations(
        '<button className="pr-btn-secondary hover:text-[#FCA5A5]">Reset</button>',
      ),
    ).toHaveLength(1);
    expect(
      findSecondaryButtonHardcodedHexTextViolations(
        '<button className="pr-btn-secondary border-[var(--pr-accent-crimson)]/40 px-2.5 py-1 text-xs text-[var(--pr-accent-crimson-text)]">Reset</button>',
      ),
    ).toHaveLength(0);
    expect(
      findSecondaryButtonHardcodedHexTextViolations(
        '<span className="font-bold text-[#FCA5A5]">• Room Error</span>',
      ),
    ).toHaveLength(0);
    expect(
      findInactiveToggleOpacityViolations(
        '<MapToggleButton inactiveClassName="opacity-60 hover:opacity-100" />',
      ),
    ).toHaveLength(1);
    expect(
      findInactiveToggleOpacityViolations(
        '<MapToggleButton inactiveClassName="opacity-75" />',
      ),
    ).toHaveLength(1);
    expect(
      findInactiveToggleOpacityViolations(
        '<MapToggleButton inactiveClassName="border border-[var(--pr-status-badge-inactive-border)] bg-[var(--pr-status-badge-inactive-bg)]" />',
      ),
    ).toHaveLength(0);
    expect(
      findNonDisabledOpacityDimmingViolations(
        `<div className="border-[var(--pr-border)] bg-[var(--pr-surface-inset)]/55 opacity-60">Locked</div>`,
      ),
    ).toHaveLength(1);
    expect(
      findNonDisabledOpacityDimmingViolations(
        '<button className="disabled:opacity-40 hover:opacity-90 opacity-100 transition-opacity">Ok</button>',
      ),
    ).toHaveLength(0);
    expect(
      findHardcodedLightHexWithAdaptiveTextViolations(
        `<div className="absolute inset-0 bg-[#EAE7DC]/95">
          <AlertTriangle className="text-[var(--pr-accent-crimson-text)]" />
          <p className="text-[var(--pr-text)]">Errore</p>
        </div>`,
      ),
    ).toHaveLength(2);
    expect(
      findHardcodedLightHexWithAdaptiveTextViolations(
        `<div className="bg-[#EAE7DC]/90 text-[var(--pr-text-muted)]">Caricamento…</div>`,
      ),
    ).toHaveLength(1);
    expect(
      findHardcodedLightHexWithAdaptiveTextViolations(
        `<div className="absolute inset-0 bg-[#EAE7DC]/90">
          <p className="text-[var(--pr-text-muted)]">Caricamento…</p>
        </div>`,
      ),
    ).toHaveLength(1);
    expect(
      findHardcodedLightHexWithAdaptiveTextViolations(
        `<div className="bg-[#EAE7DC]">
          <div className="bg-[var(--pr-surface)]/95">
            <p className="text-[var(--pr-text)]">Good overlay</p>
          </div>
        </div>`,
      ),
    ).toHaveLength(0);
    expect(
      findHardcodedLightHexWithAdaptiveTextViolations(
        `<button className="bg-[#38B6C9]/15 text-[var(--pr-text)]">Low-alpha tint</button>`,
      ),
    ).toHaveLength(0);
    expect(
      findHardcodedLightHexWithAdaptiveTextViolations(
        `<MapToggleButton activeClassName="bg-[#267D73] text-white" inactiveClassName="bg-[var(--pr-surface)] text-[var(--pr-text)]">Toggle</MapToggleButton>`,
      ),
    ).toHaveLength(0);
    expect(
      findHardcodedFocusOutlineViolations(
        `<div className="pr-paper-surface bg-[var(--pr-surface)]"><button className="pr-social-bar focus-visible:outline-2 focus-visible:outline-[#F9EAC7]">Social</button></div>`,
      ),
    ).toHaveLength(1);
    expect(
      findHardcodedFocusOutlineViolations(
        `<button className="bg-[var(--pr-surface)] focus-visible:outline-2 focus-visible:outline-[#B82525]">Trainer</button>`,
      ),
    ).toHaveLength(1);
    expect(
      findHardcodedFocusOutlineViolations(
        `<div className="pr-pokedex-chassis"><button className="pr-attr-bar focus-visible:outline-2 focus-visible:outline-[#F9EAC7]">Forza</button></div>`,
      ),
    ).toHaveLength(0);
    expect(
      findHardcodedFocusOutlineViolations(
        `<div className="pr-skill-panel"><button className="hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#F9EAC7]">Lotta</button></div>`,
      ),
    ).toHaveLength(0);
    expect(
      findHardcodedFocusOutlineViolations(
        `<div className="pr-pokedex-chassis"><div className="pr-pokedex-screen"><button className="focus-visible:outline-[#F9EAC7]">Screen</button></div></div>`,
      ),
    ).toHaveLength(1);
    expect(
      findAttrBarBrightnessHoverViolations(
        `<button className="pr-attr-bar hover:brightness-110">Forza</button>`,
      ),
    ).toHaveLength(1);
    expect(
      findAttrBarBrightnessHoverViolations(
        `<button className="pr-attr-bar">Forza</button>`,
      ),
    ).toHaveLength(0);
    expect(
      findLightAccentHoverWhiteTextViolations(
        `<button className="hover:bg-[var(--pr-accent-teal)] hover:text-white">Roll</button>`,
      ),
    ).toHaveLength(1);
    expect(
      findLightAccentHoverWhiteTextViolations(
        `<button className="hover:bg-[var(--pr-accent-gold)] hover:text-white">Gold</button>`,
      ),
    ).toHaveLength(1);
    expect(
      findLightAccentHoverWhiteTextViolations(
        `<button className="hover:bg-[var(--pr-accent-emerald)] hover:text-white">Emerald</button>`,
      ),
    ).toHaveLength(1);
    expect(
      findLightAccentHoverWhiteTextViolations(
        `<button className="hover:bg-[var(--pr-accent-sky)] hover:text-white">Sky</button>`,
      ),
    ).toHaveLength(1);
    expect(
      findLightAccentHoverWhiteTextViolations(
        `<button className="hover:bg-[var(--pr-accent-violet)] hover:text-white">Violet</button>`,
      ),
    ).toHaveLength(1);
    expect(
      findLightAccentHoverWhiteTextViolations(
        `<button className="hover:bg-[var(--pr-accent-teal)] hover:text-[var(--pr-on-teal)]">Good Roll</button>`,
      ),
    ).toHaveLength(0);
    expect(
      findLightAccentHoverWhiteTextViolations(
        `<button className="hover:bg-[var(--pr-accent-crimson)] hover:text-white">Crimson</button>`,
      ),
    ).toHaveLength(0);
    expect(
      findNestedMutedTextInTintedContainerViolations(
        `<button className="border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-text)]">
          <span className="text-[var(--pr-accent-gold-text)]">(12 PS)</span>
        </button>`,
      ),
    ).toHaveLength(0);
  });
});
