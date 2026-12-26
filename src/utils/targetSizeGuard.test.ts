import { describe, expect, it } from 'vitest';
import appSource from '../App.tsx?raw';
import navbarSource from '../components/Navbar.tsx?raw';
import corebookSymbolsSource from '../components/icons/CorebookSymbols.tsx?raw';
import trainerDialogSource from '../components/TrainerDialog.tsx?raw';
import battlefieldHudSource from '../components/playerArena/BattlefieldHud.tsx?raw';
import actionsMenuPanelSource from '../components/playerArena/ActionsMenuPanel.tsx?raw';
import bagCaptureTeamPanelsSource from '../components/playerArena/BagCaptureTeamPanels.tsx?raw';
import checkboxFieldSource from '../components/ui/CheckboxField.tsx?raw';

const fsSpecifier: string = 'node:fs';
const fsModule = (await import(/* @vite-ignore */ fsSpecifier)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const indexCss = fsModule.readFileSync(
  new URL('../index.css', import.meta.url),
  'utf8',
);

const tsxSources = import.meta.glob<string>('../{App,components/**/*}.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
});

interface ButtonViolation {
  file: string;
  line: number;
  className: string;
}

const SAFE_TARGET_HEIGHT_RE =
  /\b(pr-target-min|pr-btn-primary|pr-btn-secondary|pr-btn-ghost|pr-btn-compact|min-h-(6|7|8|9|10|11|12|\[2[4-9]px\]|\[[3-9]\dpx\])|h-(6|7|8|9|10|11|12|\[2[4-9]px\]|\[[3-9]\dpx\])|py-(1\.5|2|2\.5|3|4|5|6)|p-(1\.5|2|2\.5|3|4|5|6))\b/;

const SAFE_SELECT_HEIGHT_RE =
  /\b(pr-input|pr-target-min|min-h-(6|7|8|9|10|11|12|\[2[4-9]px\]|\[[3-9]\dpx\])|h-(6|7|8|9|10|11|12|\[2[4-9]px\]|\[[3-9]\dpx\])|py-(1\.5|2|2\.5|3|4|5|6)|p-(1\.5|2|2\.5|3|4|5|6))\b/;

const SAFE_CHECKBOX_LABEL_RE =
  /\b(pr-checkbox-row|pr-target-min|min-h-(6|7|8|9|10|11|12|\[2[4-9]px\]|\[[3-9]\dpx\])|h-(6|7|8|9|10|11|12|\[2[4-9]px\]|\[[3-9]\dpx\])|py-(1\.5|2|2\.5|3|4|5|6)|p-(1\.5|2|2\.5|3|4|5|6))\b/;

const EXPLICIT_UNDERSIZED_RE = /\b(h-(2|2\.5|3|3\.5|4|5)|w-(2|2\.5|3|3\.5|4|5))\b/;
const EXPLICIT_UNDERSIZED_HEIGHT_RE = /\bh-(2|2\.5|3|3\.5|4|5)\b/;

const SKIP_FILES = new Set([
  '../components/ui/IconButton.tsx',
  '../components/map/MapToggleButton.tsx',
  '../components/PlayerArenaView.tsx',
]);

const SKIP_CHECKBOX_FILES = new Set(['../components/ui/CheckboxField.tsx']);

function findTagEnd(source: string, startIdx: number): number {
  let j = startIdx;
  let braceDepth = 0;
  let quote: '"' | "'" | '`' | null = null;

  while (j < source.length) {
    const ch = source[j];
    if (quote) {
      if (ch === '\\' && j + 1 < source.length) {
        j += 2;
        continue;
      }
      if (ch === quote) quote = null;
      j += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
    } else if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
    } else if (ch === '>' && braceDepth === 0) {
      break;
    }
    j += 1;
  }

  return j;
}

function extractClassNameAttr(openTag: string): string {
  const clsMatch =
    /\bclassName\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([\s\S]*?)\}(?=\s+[a-zA-Z_-]+=|\s*\/?>))/.exec(
      openTag,
    );
  return (clsMatch?.[1] ?? clsMatch?.[2] ?? clsMatch?.[3] ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCssRuleBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  return match?.[1] ?? '';
}

function findUndersizedButtons(
  source: string,
  filePath: string,
): ButtonViolation[] {
  const violations: ButtonViolation[] = [];
  let i = 0;

  while (i < source.length) {
    const ltIdx = source.indexOf('<button', i);
    if (ltIdx === -1) break;
    const afterTag = source[ltIdx + 7] ?? '';
    if (!/[\s/>]/.test(afterTag)) {
      i = ltIdx + 7;
      continue;
    }

    let j = ltIdx + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;

    while (j < source.length) {
      const ch = source[j];
      if (quote) {
        if (ch === '\\' && j + 1 < source.length) {
          j += 2;
          continue;
        }
        if (ch === quote) quote = null;
        j += 1;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth += 1;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        break;
      }
      j += 1;
    }

    const openTag = source.slice(ltIdx, j + 1);
    const clsMatch =
      /\bclassName\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([\s\S]*?)\}(?=\s+[a-zA-Z_-]+=|\s*\/?>))/.exec(
        openTag,
      );
    const cls = (clsMatch?.[1] ?? clsMatch?.[2] ?? clsMatch?.[3] ?? '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!SAFE_TARGET_HEIGHT_RE.test(cls) || EXPLICIT_UNDERSIZED_RE.test(cls)) {
      const line = source.slice(0, ltIdx).split('\n').length;
      violations.push({
        file: filePath,
        line,
        className: cls.slice(0, 120),
      });
    }

    i = j + 1;
  }

  return violations;
}

function findUndersizedSelects(
  source: string,
  filePath: string,
): ButtonViolation[] {
  const violations: ButtonViolation[] = [];
  let i = 0;

  while (i < source.length) {
    const ltIdx = source.indexOf('<select', i);
    if (ltIdx === -1) break;
    const afterTag = source[ltIdx + 7] ?? '';
    if (!/[\s/>]/.test(afterTag)) {
      i = ltIdx + 7;
      continue;
    }

    const j = findTagEnd(source, ltIdx + 7);
    const openTag = source.slice(ltIdx, j + 1);
    const cls = extractClassNameAttr(openTag);

    if (
      !SAFE_SELECT_HEIGHT_RE.test(cls) ||
      EXPLICIT_UNDERSIZED_HEIGHT_RE.test(cls)
    ) {
      const line = source.slice(0, ltIdx).split('\n').length;
      violations.push({
        file: filePath,
        line,
        className: cls.slice(0, 120),
      });
    }

    i = j + 1;
  }

  return violations;
}

function findUndersizedCheckboxesAndRadios(
  source: string,
  filePath: string,
): ButtonViolation[] {
  const violations: ButtonViolation[] = [];
  let i = 0;

  while (i < source.length) {
    const ltIdx = source.indexOf('<input', i);
    if (ltIdx === -1) break;
    const afterTag = source[ltIdx + 6] ?? '';
    if (!/[\s/>]/.test(afterTag)) {
      i = ltIdx + 6;
      continue;
    }

    const j = findTagEnd(source, ltIdx + 6);
    const openTag = source.slice(ltIdx, j + 1);
    const typeMatch = /\btype\s*=\s*(?:"(checkbox|radio)"|'(checkbox|radio)')/.exec(
      openTag,
    );

    if (typeMatch) {
      const inputType = typeMatch[1] ?? typeMatch[2];
      const lookbackStart = Math.max(0, ltIdx - 600);
      const before = source.slice(lookbackStart, ltIdx);
      const lastLabelOpen = before.lastIndexOf('<label');
      const lastLabelClose = before.lastIndexOf('</label>');

      let labelCls: string | null = null;
      if (lastLabelOpen !== -1 && lastLabelOpen > lastLabelClose) {
        const labelStart = lookbackStart + lastLabelOpen;
        const labelEnd = findTagEnd(source, labelStart + 6);
        const labelTag = source.slice(labelStart, labelEnd + 1);
        labelCls = extractClassNameAttr(labelTag);
      }

      const inputCls = extractClassNameAttr(openTag);
      const hasSafeLabel =
        labelCls !== null && SAFE_CHECKBOX_LABEL_RE.test(labelCls);
      const hasSafeInput = SAFE_CHECKBOX_LABEL_RE.test(inputCls);

      if (!hasSafeLabel && !hasSafeInput) {
        const line = source.slice(0, ltIdx).split('\n').length;
        violations.push({
          file: filePath,
          line,
          className: `[${inputType}] label=${labelCls ?? '(none)'} input=${inputCls}`.slice(
            0,
            120,
          ),
        });
      }
    }

    i = j + 1;
  }

  return violations;
}

describe('WCAG 2.2 SC 2.5.8 Target Size (Minimum) guardrails', () => {
  it('defines 24x24px target-size primitives and 24px minimums in src/index.css', () => {
    const targetMin = extractCssRuleBlock(indexCss, '.pr-target-min');
    expect(targetMin).toMatch(/min-height:\s*24px/);
    expect(targetMin).toMatch(/min-width:\s*24px/);

    const checkboxRow = extractCssRuleBlock(indexCss, '.pr-checkbox-row');
    expect(checkboxRow).toMatch(/min-height:\s*24px/);

    const btnCompact = extractCssRuleBlock(indexCss, '.pr-btn-compact');
    expect(btnCompact).toMatch(/min-height:\s*24px/);
    expect(btnCompact).toMatch(/min-width:\s*24px/);

    for (const selector of [
      '.pr-btn-primary',
      '.pr-btn-secondary',
      '.pr-btn-ghost',
      '.pr-input',
    ]) {
      const block = extractCssRuleBlock(indexCss, selector);
      expect(block, `${selector} must enforce min-height: 24px`).toMatch(
        /min-height:\s*24px/,
      );
    }
  });

  it('gives interactive StatDots 24x24px flex hit areas with gap-0 while keeping visual dot spans compact', () => {
    expect(corebookSymbolsSource).toContain('min-h-6 min-w-6');
    expect(corebookSymbolsSource).toContain("xs: 'h-2 w-2'");
    expect(corebookSymbolsSource).toContain("sm: 'h-2.5 w-2.5'");
    expect(corebookSymbolsSource).toContain("md: 'h-3 w-3'");
    expect(corebookSymbolsSource).toMatch(/isInteractive\s*\?\s*'gap-0'\s*:\s*'gap-1'/);
    expect(trainerDialogSource).toContain('min-w-[7.5rem]');
    expect(trainerDialogSource).not.toContain('min-w-[4.5rem]');
  });

  it('enforces >= 24px height on global chrome controls and Player Arena checkbox labels', () => {
    const defenseSelectMatch = /id="defense-rule-select"[\s\S]*?className="([^"]*)"/.exec(
      navbarSource,
    );
    expect(defenseSelectMatch?.[1] ?? '').toMatch(/\bmin-h-6\b/);

    const privacyBtnMatch = /onClick=\{\(\) => setPrivacyOpen\(true\)\}[\s\S]*?className="([^"]*)"/.exec(
      appSource,
    );
    expect(privacyBtnMatch?.[1] ?? '').toMatch(/\b(min-h-6|pr-target-min)\b/);

    expect(battlefieldHudSource).toMatch(/<label className="flex min-h-6 items-center gap-2">/);
    expect(actionsMenuPanelSource).toMatch(/<label className="flex min-h-10 items-center gap-2">/);
    expect(bagCaptureTeamPanelsSource).toMatch(
      /<label className="inline-flex min-h-6 items-center gap-1\.5">/,
    );
  });

  it('has zero undersized <button> controls across src/App.tsx and src/components/**/*.tsx', () => {
    const violations: ButtonViolation[] = [];

    for (const [filePath, source] of Object.entries(tsxSources)) {
      if (filePath.endsWith('.test.tsx') || SKIP_FILES.has(filePath)) {
        continue;
      }
      violations.push(...findUndersizedButtons(source, filePath));
    }

    expect(
      violations,
      `Found ${violations.length} button(s) missing a >=24px target-size class:\n${violations
        .map((v) => `  ${v.file}:${v.line} -> ${v.className}`)
        .join('\n')}`,
    ).toEqual([]);
  });

  it('has zero undersized <select> controls across src/App.tsx and src/components/**/*.tsx', () => {
    const violations: ButtonViolation[] = [];

    for (const [filePath, source] of Object.entries(tsxSources)) {
      if (filePath.endsWith('.test.tsx')) {
        continue;
      }
      violations.push(...findUndersizedSelects(source, filePath));
    }

    expect(
      violations,
      `Found ${violations.length} <select> control(s) missing a >=24px target-size class:\n${violations
        .map((v) => `  ${v.file}:${v.line} -> ${v.className}`)
        .join('\n')}`,
    ).toEqual([]);
  });

  it('has zero undersized <input type="checkbox"> or <input type="radio"> controls across src/App.tsx and src/components/**/*.tsx', () => {
    expect(checkboxFieldSource).toContain('pr-checkbox-row min-h-6');

    const violations: ButtonViolation[] = [];

    for (const [filePath, source] of Object.entries(tsxSources)) {
      if (filePath.endsWith('.test.tsx') || SKIP_CHECKBOX_FILES.has(filePath)) {
        continue;
      }
      violations.push(...findUndersizedCheckboxesAndRadios(source, filePath));
    }

    expect(
      violations,
      `Found ${violations.length} checkbox/radio control(s) missing CheckboxField or a >=24px label class:\n${violations
        .map((v) => `  ${v.file}:${v.line} -> ${v.className}`)
        .join('\n')}`,
    ).toEqual([]);
  });
});
