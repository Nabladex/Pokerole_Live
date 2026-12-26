import { describe, expect, it } from 'vitest';

const tsxSources = import.meta.glob<string>('../**/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
});

interface ProhibitedAriaViolation {
  file: string;
  line: number;
  tag: 'span' | 'div';
  snippet: string;
}

interface LabelInNameViolation {
  file: string;
  line: number;
  tag: string;
  ariaLabel: string;
  visibleText: string;
  missingWords: string[];
}

interface UnguardedRadioGroupViolation {
  file: string;
  line: number;
  snippet: string;
}

interface NonDialogAlertDialogViolation {
  file: string;
  line: number;
  tag: string;
  snippet: string;
}

const PROHIBITED_ROLE_VALUES = new Set(['', 'generic', 'none', 'presentation']);

/**
 * Finds the closing `>` of a JSX opening tag starting at `startIndex` (right after `<tagName`),
 * respecting quoted strings, template literals, and nested `{...}` JSX expressions.
 */
function findJsxOpeningTagEnd(source: string, startIndex: number): number {
  let j = startIndex;
  let braceDepth = 0;
  let quote: '"' | "'" | '`' | null = null;

  while (j < source.length) {
    const ch = source[j];
    if (quote) {
      if (ch === '\\' && j + 1 < source.length) {
        j += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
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
      return j;
    }
    j += 1;
  }

  return -1;
}

/**
 * Strips single-line (`// ...`) and multi-line (`/* ... *\/`) comments outside strings/templates
 * while preserving newline counts so reported line numbers remain accurate.
 */
function stripCommentsPreservingLines(source: string): string {
  let out = '';
  let i = 0;
  let quote: '"' | "'" | '`' | null = null;

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < source.length) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

/**
 * Extracts static visible text inside a JSX element's children, ignoring `{...}` expressions
 * and elements marked `aria-hidden="true"`.
 */
function extractStaticVisibleText(innerJsx: string): string {
  let out = '';
  let i = 0;
  let hiddenDepth = 0;

  while (i < innerJsx.length) {
    const ch = innerJsx[i];

    if (ch === '{') {
      let depth = 1;
      let quote: '"' | "'" | '`' | null = null;
      i += 1;
      while (i < innerJsx.length && depth > 0) {
        const c = innerJsx[i];
        if (quote) {
          if (c === '\\' && i + 1 < innerJsx.length) {
            i += 2;
            continue;
          }
          if (c === quote) quote = null;
        } else if (c === '"' || c === "'" || c === '`') {
          quote = c;
        } else if (c === '{') {
          depth += 1;
        } else if (c === '}') {
          depth -= 1;
        }
        i += 1;
      }
      out += ' ';
      continue;
    }

    if (ch === '<') {
      const closeMatch = /^<\/([A-Za-z][A-Za-z0-9._-]*)\s*>/.exec(innerJsx.slice(i));
      if (closeMatch) {
        if (hiddenDepth > 0) hiddenDepth -= 1;
        i += closeMatch[0].length;
        out += ' ';
        continue;
      }

      const openMatch = /^<([A-Za-z][A-Za-z0-9._-]*)(?=[\s/>])/.exec(innerJsx.slice(i));
      if (openMatch) {
        const end = findJsxOpeningTagEnd(innerJsx, i + 1 + openMatch[1].length);
        if (end === -1) break;
        const openTag = innerJsx.slice(i, end + 1);
        const isSelfClosing = openTag.endsWith('/>');
        const isAriaHidden =
          /\baria-hidden\s*=\s*(?:"true"|'true'|\{\s*true\s*\})/.test(openTag);
        if (!isSelfClosing && (hiddenDepth > 0 || isAriaHidden)) {
          hiddenDepth += 1;
        }
        i = end + 1;
        out += ' ';
        continue;
      }
    }

    if (hiddenDepth === 0) {
      out += ch;
    }
    i += 1;
  }

  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Scans JSX source text for `<span>` and `<div>` opening tags (including multi-line tags with
 * nested `{...}` expressions, template literals, and arrow functions) that declare `aria-label`
 * or `aria-labelledby` without an explicit non-generic `role` attribute.
 */
function findProhibitedAriaLabelTags(
  source: string,
  filePath: string,
): ProhibitedAriaViolation[] {
  const cleaned = stripCommentsPreservingLines(source);
  const violations: ProhibitedAriaViolation[] = [];

  let i = 0;
  while (i < cleaned.length) {
    const ltIdx = cleaned.indexOf('<', i);
    if (ltIdx === -1) break;

    const match = /^<(span|div)(?=[\s/>])/.exec(cleaned.slice(ltIdx));
    if (!match) {
      i = ltIdx + 1;
      continue;
    }

    const tag = match[1] as 'span' | 'div';
    const j = findJsxOpeningTagEnd(cleaned, ltIdx + 1 + tag.length);
    if (j === -1) break;

    const openTag = cleaned.slice(ltIdx, j + 1);
    const hasAriaLabel = /\baria-label(?:ledby)?\s*=/.test(openTag);
    if (hasAriaLabel) {
      const roleAttrMatch = /\brole\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^}]+)\})/.exec(
        openTag,
      );
      const staticRoleValue = roleAttrMatch?.[1] ?? roleAttrMatch?.[2];
      const hasValidRole =
        roleAttrMatch !== null &&
        (staticRoleValue === undefined ||
          !PROHIBITED_ROLE_VALUES.has(staticRoleValue.trim().toLowerCase()));

      if (!hasValidRole) {
        const line = cleaned.slice(0, ltIdx).split('\n').length;
        violations.push({
          file: filePath,
          line,
          tag,
          snippet: openTag.replace(/\s+/g, ' ').slice(0, 140),
        });
      }
    }

    i = j + 1;
  }

  return violations;
}

/**
 * Scans `<button>` and `<MapToggleButton>` elements with a static `aria-label` and verifies
 * that every static visible word inside the button appears in the accessible name
 * (WCAG 2.2 SC 2.5.3 Label in Name).
 */
function findButtonLabelInNameViolations(
  source: string,
  filePath: string,
): LabelInNameViolation[] {
  const cleaned = stripCommentsPreservingLines(source);
  const violations: LabelInNameViolation[] = [];

  let i = 0;
  while (i < cleaned.length) {
    const ltIdx = cleaned.indexOf('<', i);
    if (ltIdx === -1) break;

    const match = /^<(button|MapToggleButton)(?=[\s/>])/.exec(cleaned.slice(ltIdx));
    if (!match) {
      i = ltIdx + 1;
      continue;
    }

    const tag = match[1];
    const openEnd = findJsxOpeningTagEnd(cleaned, ltIdx + 1 + tag.length);
    if (openEnd === -1) break;

    const openTag = cleaned.slice(ltIdx, openEnd + 1);
    if (openTag.endsWith('/>')) {
      i = openEnd + 1;
      continue;
    }

    const closeTag = `</${tag}>`;
    const closeIdx = cleaned.indexOf(closeTag, openEnd + 1);
    if (closeIdx === -1) {
      i = openEnd + 1;
      continue;
    }

    const ariaLabelMatch = /\baria-label\s*=\s*(?:"([^"]+)"|'([^']+)')/.exec(openTag);
    if (ariaLabelMatch) {
      const ariaLabel = ariaLabelMatch[1] ?? ariaLabelMatch[2];
      const visibleText = extractStaticVisibleText(cleaned.slice(openEnd + 1, closeIdx));
      const visibleWords = visibleText.toLowerCase().match(/\p{L}{2,}/gu) ?? [];
      if (visibleWords.length > 0) {
        const normalizedLabel = ariaLabel.toLowerCase();
        const missingWords = visibleWords.filter(
          (word) => !normalizedLabel.includes(word),
        );
        if (missingWords.length > 0) {
          const line = cleaned.slice(0, ltIdx).split('\n').length;
          violations.push({
            file: filePath,
            line,
            tag,
            ariaLabel,
            visibleText,
            missingWords,
          });
        }
      }
    }

    i = openEnd + 1;
  }

  return violations;
}

/**
 * Scans JSX source files for `role="radiogroup"` containers that lack roving keyboard
 * navigation hooks (`useRovingRadioGroup` / `getRadioProps`) or an explicit `onKeyDown` handler
 * (WCAG 2.2 SC 2.1.1 Keyboard).
 */
function findUnguardedRadioGroupViolations(
  source: string,
  filePath: string,
): UnguardedRadioGroupViolation[] {
  const cleaned = stripCommentsPreservingLines(source);
  const violations: UnguardedRadioGroupViolation[] = [];
  const hasRadioKeyboardNav =
    /\buseRovingRadioGroup\b/.test(cleaned) ||
    /\bgetRadioProps\b/.test(cleaned) ||
    /\bonKeyDown\s*=/.test(cleaned);

  if (hasRadioKeyboardNav) {
    return violations;
  }

  const radioGroupRegex = /\brole\s*=\s*(?:"radiogroup"|'radiogroup')/g;
  let match: RegExpExecArray | null;
  while ((match = radioGroupRegex.exec(cleaned)) !== null) {
    const line = cleaned.slice(0, match.index).split('\n').length;
    violations.push({
      file: filePath,
      line,
      snippet: cleaned
        .slice(Math.max(0, match.index - 40), match.index + 80)
        .replace(/\s+/g, ' ')
        .trim(),
    });
  }

  return violations;
}

/**
 * Scans JSX opening tags for `role="alertdialog"` rendered on non-`<dialog>` elements
 * (WCAG 2.2 SC 2.4.3 Focus Order / ARIA18).
 */
function findNonDialogAlertDialogViolations(
  source: string,
  filePath: string,
): NonDialogAlertDialogViolation[] {
  const cleaned = stripCommentsPreservingLines(source);
  const violations: NonDialogAlertDialogViolation[] = [];

  let i = 0;
  while (i < cleaned.length) {
    const ltIdx = cleaned.indexOf('<', i);
    if (ltIdx === -1) break;

    const match = /^<([A-Za-z][A-Za-z0-9._-]*)(?=[\s/>])/.exec(cleaned.slice(ltIdx));
    if (!match) {
      i = ltIdx + 1;
      continue;
    }

    const tag = match[1];
    const end = findJsxOpeningTagEnd(cleaned, ltIdx + 1 + tag.length);
    if (end === -1) break;

    const openTag = cleaned.slice(ltIdx, end + 1);
    if (
      tag !== 'dialog' &&
      /\brole\s*=\s*(?:"alertdialog"|'alertdialog')/.test(openTag)
    ) {
      const line = cleaned.slice(0, ltIdx).split('\n').length;
      violations.push({
        file: filePath,
        line,
        tag,
        snippet: openTag.replace(/\s+/g, ' ').slice(0, 140),
      });
    }

    i = end + 1;
  }

  return violations;
}

describe('Static JSX ARIA guardrail (WCAG 2.2 SC 4.1.2 / ARIA 1.2)', () => {
  it('flags unroled <span> and <div> elements with aria-label or aria-labelledby', () => {
    const fixture = `
      export function BadFixture({ value, max, onClick }: { value: number; max: number; onClick: () => void }) {
        return (
          <div
            className="card"
            onClick={() => value > 0 && onClick()}
            aria-label={\`Valore \${value} su \${max}\`}
          >
            <span aria-label="Solo etichetta" />
            <span role="presentation" aria-labelledby="heading-id">Test</span>
            <div role="generic" aria-label="Generic role">Generic</div>
          </div>
        );
      }
    `;

    const violations = findProhibitedAriaLabelTags(fixture, 'BadFixture.tsx');
    expect(violations).toHaveLength(4);
    expect(violations.map((v) => v.tag)).toEqual(['div', 'span', 'span', 'div']);
  });

  it('allows roled <span>/<div> elements, semantic landmarks, and unlabelled generic elements', () => {
    const fixture = `
      export function GoodFixture({ value, max }: { value: number; max: number }) {
        return (
          <section aria-label="Scheda Pokémon">
            <div role="group" aria-label="Trasformazioni disponibili">
              <span role="img" aria-label={\`\${value} su \${max}\`}>
                <span aria-hidden="true">●</span>
              </span>
              <span className="sr-only">Stato attivo</span>
              <div className="plain-wrapper">Contenuto</div>
            </div>
          </section>
        );
      }
    `;

    expect(findProhibitedAriaLabelTags(fixture, 'GoodFixture.tsx')).toEqual([]);
  });

  it('ensures no .tsx file under src/ places aria-label or aria-labelledby on an unroled <span> or <div>', () => {
    const entries = Object.entries(tsxSources);
    expect(entries.length).toBeGreaterThan(20);

    const allViolations: ProhibitedAriaViolation[] = [];
    for (const [relativePath, source] of entries) {
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      allViolations.push(...findProhibitedAriaLabelTags(source, normalizedPath));
    }

    expect(
      allViolations,
      allViolations
        .map((v) => `${v.file}:${v.line} <${v.tag}> -> ${v.snippet}`)
        .join('\n'),
    ).toEqual([]);
  });
});

describe('Static JSX Label in Name guardrail (WCAG 2.2 SC 2.5.3)', () => {
  it('flags buttons whose static aria-label omits visible static label text', () => {
    const fixture = `
      export function BadLabelInName() {
        return (
          <>
            <MapToggleButton pressed={false} aria-label="Sposta mappa">
              <Hand aria-hidden="true" />
              <span className="hidden sm:inline">Mano</span>
            </MapToggleButton>
            <button type="button" aria-label="Chiudi finestra">
              <span>Esci</span>
            </button>
          </>
        );
      }
    `;

    const violations = findButtonLabelInNameViolations(fixture, 'BadLabelInName.tsx');
    expect(violations).toHaveLength(2);
    expect(violations[0].missingWords).toEqual(['mano']);
    expect(violations[1].missingWords).toEqual(['esci']);
  });

  it('allows buttons whose aria-label includes visible text and ignores icon-only or aria-hidden text', () => {
    const fixture = `
      export function GoodLabelInName() {
        return (
          <>
            <MapToggleButton pressed={false} aria-label="Mano (sposta mappa)">
              <Hand aria-hidden="true" />
              <span className="hidden sm:inline">Mano</span>
            </MapToggleButton>
            <button type="button" aria-label="Chiudi pannello">
              <span aria-hidden="true">×</span>
            </button>
            <button type="button" aria-label="Riduci zoom">
              <ZoomOut aria-hidden="true" />
            </button>
          </>
        );
      }
    `;

    expect(findButtonLabelInNameViolations(fixture, 'GoodLabelInName.tsx')).toEqual([]);
  });

  it('ensures no production .tsx file under src/ has a button label-in-name mismatch', () => {
    const allViolations: LabelInNameViolation[] = [];
    for (const [relativePath, source] of Object.entries(tsxSources)) {
      if (relativePath.endsWith('.test.tsx')) continue;
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      allViolations.push(...findButtonLabelInNameViolations(source, normalizedPath));
    }

    expect(
      allViolations,
      allViolations
        .map(
          (v) =>
            `${v.file}:${v.line} <${v.tag}> aria-label="${v.ariaLabel}" omits [${v.missingWords.join(', ')}] from "${v.visibleText}"`,
        )
        .join('\n'),
    ).toEqual([]);
  });
});

describe('Static JSX radiogroup keyboard navigation guardrail (WCAG 2.2 SC 2.1.1)', () => {
  it('flags role="radiogroup" containers without roving keyboard navigation hooks or onKeyDown', () => {
    const fixture = `
      export function BadRadioGroup() {
        return (
          <div role="radiogroup" aria-label="Mosse">
            <button type="button" role="radio" aria-checked={true}>Azione</button>
            <button type="button" role="radio" aria-checked={false}>Braciere</button>
          </div>
        );
      }
    `;

    const violations = findUnguardedRadioGroupViolations(fixture, 'BadRadioGroup.tsx');
    expect(violations).toHaveLength(1);
  });

  it('allows role="radiogroup" containers wired with useRovingRadioGroup or onKeyDown', () => {
    const hookFixture = `
      export function GoodHookRadioGroup() {
        const group = useRovingRadioGroup({ items: ['a', 'b'], selectedValue: 'a', onSelect: () => {} });
        return (
          <div role="radiogroup" aria-label="Mosse">
            <button type="button" {...group.getRadioProps('a')}>A</button>
          </div>
        );
      }
    `;
    const handlerFixture = `
      export function GoodHandlerRadioGroup() {
        return (
          <div role="radiogroup" aria-label="Mosse" onKeyDown={() => {}}>
            <button type="button" role="radio" aria-checked={true}>A</button>
          </div>
        );
      }
    `;

    expect(findUnguardedRadioGroupViolations(hookFixture, 'GoodHook.tsx')).toEqual([]);
    expect(findUnguardedRadioGroupViolations(handlerFixture, 'GoodHandler.tsx')).toEqual([]);
  });

  it('ensures every role="radiogroup" in src/ has keyboard navigation support', () => {
    const allViolations: UnguardedRadioGroupViolation[] = [];
    for (const [relativePath, source] of Object.entries(tsxSources)) {
      if (relativePath.endsWith('.test.tsx')) continue;
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      allViolations.push(...findUnguardedRadioGroupViolations(source, normalizedPath));
    }

    expect(
      allViolations,
      allViolations.map((v) => `${v.file}:${v.line} -> ${v.snippet}`).join('\n'),
    ).toEqual([]);
  });
});

describe('Static JSX native alertdialog guardrail (WCAG 2.2 SC 2.4.3 / ARIA18)', () => {
  it('flags role="alertdialog" rendered on non-<dialog> elements', () => {
    const fixture = `
      export function BadAlertDialog() {
        return (
          <div role="alertdialog" aria-labelledby="conflict-title">
            <h3 id="conflict-title">Conflitto</h3>
          </div>
        );
      }
    `;

    const violations = findNonDialogAlertDialogViolations(fixture, 'BadAlertDialog.tsx');
    expect(violations).toHaveLength(1);
    expect(violations[0].tag).toBe('div');
  });

  it('allows role="alertdialog" on native <dialog> elements', () => {
    const fixture = `
      export function GoodAlertDialog() {
        return (
          <dialog role="alertdialog" aria-modal="true" aria-labelledby="t" aria-describedby="d">
            <h3 id="t">Conferma</h3>
            <p id="d">Descrizione</p>
          </dialog>
        );
      }
    `;

    expect(findNonDialogAlertDialogViolations(fixture, 'GoodAlertDialog.tsx')).toEqual([]);
  });

  it('ensures no .tsx file under src/ renders role="alertdialog" on a non-<dialog> element', () => {
    const allViolations: NonDialogAlertDialogViolation[] = [];
    for (const [relativePath, source] of Object.entries(tsxSources)) {
      if (relativePath.endsWith('.test.tsx')) continue;
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      allViolations.push(...findNonDialogAlertDialogViolations(source, normalizedPath));
    }

    expect(
      allViolations,
      allViolations
        .map((v) => `${v.file}:${v.line} <${v.tag}> -> ${v.snippet}`)
        .join('\n'),
    ).toEqual([]);
  });
});
