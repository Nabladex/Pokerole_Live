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

const PROHIBITED_ROLE_VALUES = new Set(['', 'generic', 'none', 'presentation']);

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
    let j = ltIdx + 1 + tag.length;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;

    while (j < cleaned.length) {
      const ch = cleaned[j];
      if (quote) {
        if (ch === '\\' && j + 1 < cleaned.length) {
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
        break;
      }
      j += 1;
    }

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
