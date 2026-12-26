import { describe, expect, it } from 'vitest';
import helpReferenceDialogSource from './HelpReferenceDialog.tsx?raw';
import navbarSource from './Navbar.tsx?raw';
import pokedexDialogSource from './PokedexDialog.tsx?raw';
import shopBagDialogSource from './ShopBagDialog.tsx?raw';
import skillCheckDialogSource from './SkillCheckDialog.tsx?raw';
import trainerDialogSource from './TrainerDialog.tsx?raw';

function extractDialogOpeningTag(source: string): string {
  const startMatch = /<dialog\b/.exec(source);
  if (!startMatch) return '';
  let i = startMatch.index + startMatch[0].length;
  let braceDepth = 0;
  let quote: string | null = null;
  while (i < source.length) {
    const ch = source[i];
    if (quote) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
    } else if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
    } else if (ch === '>' && braceDepth === 0) {
      return source.slice(startMatch.index, i + 1);
    }
    i += 1;
  }
  return '';
}

function extractClassName(tag: string): string {
  const match = tag.match(/className="([^"]*)"/);
  return match?.[1] ?? '';
}

async function readIndexCss(): Promise<string> {
  const fsSpec: string = 'node:fs';
  const fsMod = (await import(/* @vite-ignore */ fsSpec)) as {
    readFileSync: (path: URL, encoding: string) => string;
  };
  return fsMod.readFileSync(new URL('../index.css', import.meta.url), 'utf8');
}

describe('WCAG 2.2 SC 2.4.11: Flex-column dialog shells without sticky header overlap', () => {
  const dialogCases: Array<{
    name: string;
    source: string;
    expectedMaxHeight: string;
  }> = [
    {
      name: 'PokedexDialog',
      source: pokedexDialogSource,
      expectedMaxHeight: 'max-h-[92dvh]',
    },
    {
      name: 'ShopBagDialog',
      source: shopBagDialogSource,
      expectedMaxHeight: 'max-h-[92dvh]',
    },
    {
      name: 'SkillCheckDialog',
      source: skillCheckDialogSource,
      expectedMaxHeight: 'max-h-[92dvh]',
    },
    {
      name: 'TrainerDialog',
      source: trainerDialogSource,
      expectedMaxHeight: 'max-h-[92dvh]',
    },
    {
      name: 'HelpReferenceDialog',
      source: helpReferenceDialogSource,
      expectedMaxHeight: 'max-h-[90dvh]',
    },
  ];

  for (const { name, source, expectedMaxHeight } of dialogCases) {
    it(`${name} uses a non-scrolling <dialog> shell with inner flex-column layout`, () => {
      const dialogTag = extractDialogOpeningTag(source);
      expect(dialogTag).not.toBe('');

      const dialogClasses = extractClassName(dialogTag).split(/\s+/);
      expect(dialogClasses).toContain('overflow-hidden');
      expect(dialogClasses).toContain('p-0');
      expect(dialogClasses).toContain(expectedMaxHeight);
      expect(dialogClasses).not.toContain('overflow-y-auto');
      // Never place bare `flex` directly on <dialog> as it breaks native closed hidden state
      expect(dialogClasses).not.toContain('flex');
      // Preserve backdrop click dismissal handler
      expect(dialogTag).toMatch(/onClick=\{/);

      // Inner flex-column wrapper matches dialog max-height
      expect(source).toContain(`className="flex ${expectedMaxHeight} flex-col"`);
    });

    it(`${name} uses a non-sticky shrink-0 header and independent min-h-0 flex-1 scroll body`, () => {
      expect(source).not.toMatch(/\bsticky\s+top-0\b/);
      expect(source).toMatch(/className="shrink-0\b[^"]*border-b\b/);
      expect(source).toMatch(/className="min-h-0 flex-1\b[^"]*overflow-y-auto\b/);
    });
  }
});

describe('WCAG 2.2 SC 2.4.11: Dynamic Navbar scroll-padding-top (Technique C43)', () => {
  it('Navbar measures header height via ResizeObserver and updates --pr-navbar-h with cleanup', () => {
    expect(navbarSource).toMatch(/useRef<HTMLElement>\(null\)/);
    expect(navbarSource).toMatch(/<header\s+ref=\{headerRef\}/);
    expect(navbarSource).toContain('new ResizeObserver');
    expect(navbarSource).toContain("box: 'border-box'");
    expect(navbarSource).toContain("setProperty('--pr-navbar-h'");
    expect(navbarSource).toContain('observer.disconnect()');
    expect(navbarSource).toContain("removeProperty('--pr-navbar-h')");
  });

  it('src/index.css sets scroll-padding-top on html only at desktop breakpoint (min-width: 768px)', async () => {
    const css = await readIndexCss();
    const mediaBlockMatch = css.match(
      /@media\s*\(min-width:\s*768px\)\s*\{\s*html\s*\{([^}]*)\}\s*\}/,
    );
    expect(mediaBlockMatch).not.toBeNull();
    expect(mediaBlockMatch?.[1] ?? '').toContain(
      'scroll-padding-top: calc(var(--pr-navbar-h, 6.5rem) + 0.5rem)',
    );

    // Ensure scroll-padding-top is not applied unconditionally outside the desktop media query
    const occurrences = css.match(/scroll-padding-top:/g) ?? [];
    expect(occurrences).toHaveLength(1);
  });
});
