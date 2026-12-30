import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import mapCanvasSource from './map/MapCanvas.tsx?raw';
import masterArenaShellSource from './arena/MasterArenaShell.tsx?raw';
import {
  FINITE_PULSE_CLASS,
  StatusDotIndicator,
} from './icons/CorebookSymbols';

const fsSpecifier: string = 'node:fs';
const fsModule = (await import(/* @vite-ignore */ fsSpecifier)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const indexCssSource = fsModule.readFileSync(
  new URL('../index.css', import.meta.url),
  'utf8',
);

const srcSources = import.meta.glob<string>('../**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/**
 * Explicit allowlist for blocking preload indicators (WCAG 2.2 SC 2.2.2 Note 4).
 * Values specify the exact maximum permitted occurrences per file.
 */
const ANIMATE_PULSE_ALLOWLIST: Record<string, number> = {
  // Blocking preload PokeballIcon indicators in ViewFallback and initial database loader
  'src/App.tsx': 2,
  // Blocking preload PokeballIcon indicator in ArenaViewFallback
  'src/components/ArenaTab.tsx': 1,
};

describe('WCAG 2.2 SC 2.2.2 & SC 2.3.3 — Bounded live indicators & reduced motion', () => {
  it('blocks any unguarded animate-pulse, animate-ping, animate-bounce, or custom spinner animation classes across src/', () => {
    const violations: string[] = [];
    const pulseCountsByFile: Record<string, number> = {};

    for (const [globKey, source] of Object.entries(srcSources)) {
      if (/\.test\.(ts|tsx)$/.test(globKey)) continue;
      const relPath = globKey.startsWith('../')
        ? globKey.replace(/^\.\.\//, 'src/')
        : globKey.replace(/^\.\//, 'src/components/');
      const lines = source.split(/\r?\n/);

      lines.forEach((line, index) => {
        const lineNo = index + 1;

        if (/\banimate-bounce\b/.test(line)) {
          violations.push(`${relPath}:${lineNo} uses unguarded animate-bounce`);
        }

        if (/\banimate-ping\b/.test(line) && !/\bmotion-reduce:animate-none\b/.test(line)) {
          violations.push(
            `${relPath}:${lineNo} uses animate-ping without motion-reduce:animate-none`,
          );
        }

        if (/\banimate-pulse\b/.test(line)) {
          pulseCountsByFile[relPath] = (pulseCountsByFile[relPath] ?? 0) + 1;
        }

        if (
          /(?<!motion-safe:)\banimate-(?:spin-[\w-]+|\[[^\]]+\])/.test(line) &&
          !/\bmotion-reduce:animate-none\b/.test(line)
        ) {
          violations.push(
            `${relPath}:${lineNo} uses custom animation class that bypasses src/index.css reduced-motion rules without motion-reduce:animate-none`,
          );
        }
      });
    }

    for (const [relPath, count] of Object.entries(pulseCountsByFile)) {
      const allowed = ANIMATE_PULSE_ALLOWLIST[relPath] ?? 0;
      if (count > allowed) {
        violations.push(
          `${relPath} has ${count} animate-pulse occurrence(s), exceeding allowlist (${allowed})`,
        );
      }
    }

    expect(violations).toEqual([]);
  });

  it('defines finite <5s pulse (.pr-pulse-once) and global prefers-reduced-motion rules in src/index.css', () => {
    expect(indexCssSource).toContain('@keyframes pr-finite-pulse');
    expect(indexCssSource).toContain('.pr-pulse-once');

    const finitePulseBlock = indexCssSource.match(
      /\.pr-pulse-once\s*\{[\s\S]*?\n\}/,
    );
    expect(finitePulseBlock).not.toBeNull();
    expect(finitePulseBlock![0]).toContain('prefers-reduced-motion: no-preference');

    const animMatch = finitePulseBlock![0].match(
      /animation:\s*pr-finite-pulse\s+([\d.]+)s\s+[\w-]+\s+(\d+)\s*;/,
    );
    expect(animMatch).not.toBeNull();
    const totalSeconds = Number(animMatch![1]) * Number(animMatch![2]);
    expect(totalSeconds).toBeGreaterThan(0);
    expect(totalSeconds).toBeLessThan(5);

    const reducedMotionBlock = indexCssSource.match(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\n\}/,
    );
    expect(reducedMotionBlock).not.toBeNull();
    const block = reducedMotionBlock![0];
    expect(block).toContain('.animate-pulse');
    expect(block).toContain('.animate-ping');
    expect(block).toContain('.animate-bounce');
    expect(block).toContain('.animate-spin');
    expect(block).toContain('.pr-pulse-once');
    expect(block).toContain('animation: none !important;');
    expect(block).toContain('transition-duration:');

    const animationNoneRule = block.match(
      /([^{}]+)\{\s*animation:\s*none\s*!important;\s*\}/,
    );
    expect(animationNoneRule).not.toBeNull();
    expect(animationNoneRule![1]).toContain('.animate-spin');
  });

  it('StatusDotIndicator renders static by default, supports finite pulse, and preserves aria-hidden + sr-only label', () => {
    const staticHtml = renderToStaticMarkup(
      <StatusDotIndicator
        label="Battaglia in corso"
        dotClassName="inline-flex h-2 w-2 rounded-full bg-[#E04646] ring-2 ring-[#E04646]/45"
      />,
    );
    expect(staticHtml).toContain('aria-hidden="true"');
    expect(staticHtml).toContain('<span class="sr-only"> (Battaglia in corso)</span>');
    expect(staticHtml).not.toContain('animate-pulse');
    expect(staticHtml).not.toContain(FINITE_PULSE_CLASS);

    const pulsedHtml = renderToStaticMarkup(
      <StatusDotIndicator
        pulse
        dotClassName="inline-flex h-2 w-2 rounded-full bg-[#4ADE80] ring-2 ring-[#4ADE80]/40"
      />,
    );
    expect(pulsedHtml).toContain('aria-hidden="true"');
    expect(pulsedHtml).toContain(FINITE_PULSE_CLASS);
    expect(pulsedHtml).not.toContain('animate-pulse');
    expect(pulsedHtml).not.toContain('sr-only');
  });

  it('MapCanvas guards animate-ping with motion-reduce:animate-none and keeps the 4.5s window', () => {
    expect(mapCanvasSource).toContain('animate-ping motion-reduce:animate-none');
    expect(mapCanvasSource).toContain('4500 - (Date.now() - ping.createdAt)');
  });

  it('MasterArenaShell uses finite pr-pulse-once instead of animate-pulse on the connected Radio icon', () => {
    expect(masterArenaShellSource).not.toMatch(/\banimate-pulse\b/);
    expect(masterArenaShellSource).toMatch(
      /<Radio[\s\S]*?className="[^"]*\bpr-pulse-once\b[^"]*"[\s\S]*?aria-hidden="true"/,
    );
  });
});
