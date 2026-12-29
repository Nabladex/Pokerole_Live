import { describe, expect, it } from 'vitest';
import { enMessages } from '../i18n/en';
import { itMessages } from '../i18n/it';

const tsxSources = import.meta.glob<string>('../**/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const tsSources = import.meta.glob<string>('../**/*.ts', {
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

interface ProhibitedFocusStyleViolation {
  file: string;
  line: number;
  rule: string;
  snippet: string;
}

interface DanglingTabControlsViolation {
  file: string;
  line: number;
  ariaControls: string;
  snippet: string;
}

interface UnroledLabeledSvgViolation {
  file: string;
  line: number;
  tag: string;
  snippet: string;
}

interface UnconditionalDialogCancelViolation {
  file: string;
  line: number;
  snippet: string;
}

interface RawShowModalViolation {
  file: string;
  line: number;
  snippet: string;
}

interface NonDialogModalDialogViolation {
  file: string;
  line: number;
  tag: string;
  snippet: string;
}

interface InaccessibleFileInputViolation {
  file: string;
  line: number;
  rule: 'label-wrapped-hidden-file-input' | 'sr-only-file-input';
  snippet: string;
}

interface DialogTriggerExpandedViolation {
  file: string;
  line: number;
  tag: string;
  snippet: string;
}

interface DisclosureMissingControlsViolation {
  file: string;
  line: number;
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

function extractBalancedBraces(
  source: string,
  openBraceIdx: number,
): { content: string; endIdx: number } | null {
  if (source[openBraceIdx] !== '{') return null;
  let depth = 1;
  let j = openBraceIdx + 1;
  let quote: '"' | "'" | '`' | null = null;

  while (j < source.length && depth > 0) {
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
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return { content: source.slice(openBraceIdx + 1, j), endIdx: j };
      }
    }
    j += 1;
  }

  return null;
}

function stripOuterParens(expr: string): string {
  let trimmed = expr.trim();
  while (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    let depth = 0;
    let quote: '"' | "'" | '`' | null = null;
    let wrapsWhole = true;
    for (let k = 0; k < trimmed.length; k += 1) {
      const ch = trimmed[k];
      if (quote) {
        if (ch === '\\' && k + 1 < trimmed.length) {
          k += 1;
          continue;
        }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '(') {
        depth += 1;
      } else if (ch === ')') {
        depth -= 1;
        if (depth === 0 && k < trimmed.length - 1) {
          wrapsWhole = false;
          break;
        }
      }
    }
    if (!wrapsWhole || depth !== 0) break;
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizeExprCondition(cond: string): string {
  return stripOuterParens(cond).replace(/\s+/g, '');
}

/**
 * Strips `${...}` interpolations from a template literal body and returns the static text.
 */
function extractTemplateStaticText(templateBody: string): string {
  let out = '';
  let i = 0;
  while (i < templateBody.length) {
    if (templateBody[i] === '\\' && i + 1 < templateBody.length) {
      out += templateBody[i + 1];
      i += 2;
      continue;
    }
    if (templateBody[i] === '$' && templateBody[i + 1] === '{') {
      const balanced = extractBalancedBraces(templateBody, i + 1);
      if (!balanced) break;
      out += ' ';
      i = balanced.endIdx + 1;
      continue;
    }
    out += templateBody[i];
    i += 1;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Resolves a string literal or template literal expression into its static text,
 * or returns `null` if the expression is not a single string/template literal.
 */
function extractStaticStringOrTemplate(rawExpr: string): string | null {
  const expr = stripOuterParens(rawExpr);
  if (expr.length < 2) return null;
  const quote = expr[0];
  if (quote !== '"' && quote !== "'" && quote !== '`') return null;

  let j = 1;
  while (j < expr.length) {
    if (expr[j] === '\\' && j + 1 < expr.length) {
      j += 2;
      continue;
    }
    if (quote === '`' && expr[j] === '$' && expr[j + 1] === '{') {
      const balanced = extractBalancedBraces(expr, j + 1);
      if (!balanced) return null;
      j = balanced.endIdx + 1;
      continue;
    }
    if (expr[j] === quote) {
      if (j !== expr.length - 1) return null;
      const body = expr.slice(1, j);
      return quote === '`'
        ? extractTemplateStaticText(body)
        : body.replace(/\s+/g, ' ').trim();
    }
    j += 1;
  }
  return null;
}

function splitTopLevelTernary(
  rawExpr: string,
): { condition: string; consequent: string; alternate: string } | null {
  const expr = stripOuterParens(rawExpr);
  let parenDepth = 0;
  let braceDepth = 0;
  let bracketDepth = 0;
  let quote: '"' | "'" | '`' | null = null;
  let questionIdx = -1;
  let nestedTernary = 0;

  for (let k = 0; k < expr.length; k += 1) {
    const ch = expr[k];
    if (quote) {
      if (ch === '\\' && k + 1 < expr.length) {
        k += 1;
        continue;
      }
      if (quote === '`' && ch === '$' && expr[k + 1] === '{') {
        const balanced = extractBalancedBraces(expr, k + 1);
        if (balanced) {
          k = balanced.endIdx;
          continue;
        }
      }
      if (ch === quote) quote = null;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
    } else if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
      if (ch === '?' && expr[k + 1] !== '?' && expr[k + 1] !== '.') {
        if (questionIdx === -1) {
          questionIdx = k;
        } else {
          nestedTernary += 1;
        }
      } else if (ch === ':' && questionIdx !== -1) {
        if (nestedTernary === 0) {
          return {
            condition: expr.slice(0, questionIdx).trim(),
            consequent: expr.slice(questionIdx + 1, k).trim(),
            alternate: expr.slice(k + 1).trim(),
          };
        }
        nestedTernary -= 1;
      }
    }
  }

  return null;
}

function splitTopLevelLogicalAnd(
  rawExpr: string,
): { condition: string; rhs: string } | null {
  const expr = stripOuterParens(rawExpr);
  let parenDepth = 0;
  let braceDepth = 0;
  let bracketDepth = 0;
  let quote: '"' | "'" | '`' | null = null;

  for (let k = 0; k < expr.length - 1; k += 1) {
    const ch = expr[k];
    if (quote) {
      if (ch === '\\' && k + 1 < expr.length) {
        k += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
    } else if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (
      parenDepth === 0 &&
      braceDepth === 0 &&
      bracketDepth === 0 &&
      ch === '&' &&
      expr[k + 1] === '&'
    ) {
      return {
        condition: expr.slice(0, k).trim(),
        rhs: expr.slice(k + 2).trim(),
      };
    }
  }

  return null;
}

function extractJsxAttributeValue(
  openTag: string,
  attrName: string,
): { kind: 'string'; value: string } | { kind: 'expr'; value: string } | null {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*`);
  const match = regex.exec(openTag);
  if (!match) return null;

  const valueStart = match.index + match[0].length;
  const first = openTag[valueStart];
  if (first === '"' || first === "'") {
    let j = valueStart + 1;
    while (j < openTag.length) {
      if (openTag[j] === '\\' && j + 1 < openTag.length) {
        j += 2;
        continue;
      }
      if (openTag[j] === first) {
        return { kind: 'string', value: openTag.slice(valueStart + 1, j) };
      }
      j += 1;
    }
    return null;
  }
  if (first === '{') {
    const balanced = extractBalancedBraces(openTag, valueStart);
    if (!balanced) return null;
    return { kind: 'expr', value: balanced.content.trim() };
  }
  return null;
}

interface AriaLabelBranch {
  condition: string | null;
  branch: 'true' | 'false' | 'always';
  text: string;
}

const I18N_DICTIONARIES: readonly Record<string, string>[] = [itMessages, enMessages];

function extractI18nCallTexts(rawExpr: string): string[] {
  const expr = stripOuterParens(rawExpr);
  const match = /^t\(\s*(['"])([^'"\\]+)\1(?:\s*,[\s\S]*)?\s*\)$/.exec(expr);
  if (!match) return [];
  const key = match[2];
  const resolved: string[] = [];
  for (const dict of I18N_DICTIONARIES) {
    const value = dict[key];
    if (typeof value === 'string') {
      const staticText = value
        .replace(/\{[^}]+\}/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (staticText.length > 0) {
        resolved.push(staticText);
      }
    }
  }
  return Array.from(new Set(resolved));
}

function extractStaticLabelTexts(rawExpr: string): string[] {
  const direct = extractStaticStringOrTemplate(rawExpr);
  if (direct !== null) {
    return [direct];
  }
  return extractI18nCallTexts(rawExpr);
}

function extractAriaLabelBranches(openTag: string): AriaLabelBranch[] {
  const attr = extractJsxAttributeValue(openTag, 'aria-label');
  if (!attr) return [];
  if (attr.kind === 'string') {
    return [{ condition: null, branch: 'always', text: attr.value }];
  }

  const directTexts = extractStaticLabelTexts(attr.value);
  if (directTexts.length > 0) {
    return directTexts.map((text) => ({
      condition: null,
      branch: 'always',
      text,
    }));
  }

  const ternary = splitTopLevelTernary(attr.value);
  if (!ternary) return [];

  const cond = normalizeExprCondition(ternary.condition);
  const branches: AriaLabelBranch[] = [];
  for (const trueText of extractStaticLabelTexts(ternary.consequent)) {
    branches.push({ condition: cond, branch: 'true', text: trueText });
  }
  for (const falseText of extractStaticLabelTexts(ternary.alternate)) {
    branches.push({ condition: cond, branch: 'false', text: falseText });
  }
  return branches;
}

function extractVisibleTextFromJsxOrLiteral(
  rawExpr: string,
  targetCondition: string | null,
  targetBranch: 'true' | 'false' | 'always',
): string[] {
  const expr = stripOuterParens(rawExpr);
  const literal = extractStaticStringOrTemplate(expr);
  if (literal !== null) {
    return [literal];
  }
  if (expr.startsWith('<')) {
    return extractStaticVisibleTextVariants(expr, targetCondition, targetBranch);
  }
  return [''];
}

/**
 * Extracts static visible text variants inside a JSX element's children,
 * inspecting conditional `{cond ? a : b}` and `{cond && a}` JSX branches while
 * ignoring `aria-hidden="true"` subtrees and dynamic identifiers.
 */
function extractStaticVisibleTextVariants(
  innerJsx: string,
  targetCondition: string | null = null,
  targetBranch: 'true' | 'false' | 'always' = 'always',
): string[] {
  let variants = [''];
  let i = 0;
  let hiddenDepth = 0;

  const appendText = (chunk: string) => {
    variants = variants.map((v) => v + chunk);
  };

  while (i < innerJsx.length) {
    const ch = innerJsx[i];

    if (ch === '{') {
      const balanced = extractBalancedBraces(innerJsx, i);
      if (!balanced) break;
      if (hiddenDepth === 0) {
        const expr = balanced.content.trim();
        const literal = extractStaticStringOrTemplate(expr);
        if (literal !== null) {
          appendText(` ${literal} `);
        } else {
          const ternary = splitTopLevelTernary(expr);
          if (ternary) {
            const cond = normalizeExprCondition(ternary.condition);
            if (targetCondition !== null && cond === targetCondition) {
              const selectedBranchExpr =
                targetBranch === 'true' ? ternary.consequent : ternary.alternate;
              const subVariants = extractVisibleTextFromJsxOrLiteral(
                selectedBranchExpr,
                targetCondition,
                targetBranch,
              );
              variants = variants.flatMap((prefix) =>
                subVariants.map((sub) => `${prefix} ${sub} `),
              );
            } else if (targetBranch === 'always') {
              const trueVars = extractVisibleTextFromJsxOrLiteral(
                ternary.consequent,
                targetCondition,
                targetBranch,
              );
              const falseVars = extractVisibleTextFromJsxOrLiteral(
                ternary.alternate,
                targetCondition,
                targetBranch,
              );
              const combined = [...trueVars, ...falseVars];
              variants = variants.flatMap((prefix) =>
                combined.map((sub) => `${prefix} ${sub} `),
              );
            } else {
              appendText(' ');
            }
          } else {
            const logicalAnd = splitTopLevelLogicalAnd(expr);
            if (logicalAnd) {
              const cond = normalizeExprCondition(logicalAnd.condition);
              const matchesTrue =
                targetCondition !== null && cond === targetCondition;
              const matchesNegated =
                targetCondition !== null &&
                (cond === `!${targetCondition}` ||
                  targetCondition === `!${cond}`);
              if (
                targetBranch === 'always' ||
                (matchesTrue && targetBranch === 'true') ||
                (matchesNegated && targetBranch === 'false')
              ) {
                const subVariants = extractVisibleTextFromJsxOrLiteral(
                  logicalAnd.rhs,
                  targetCondition,
                  targetBranch,
                );
                variants = variants.flatMap((prefix) =>
                  subVariants.map((sub) => `${prefix} ${sub} `),
                );
              } else {
                appendText(' ');
              }
            } else {
              appendText(' ');
            }
          }
        }
      }
      i = balanced.endIdx + 1;
      continue;
    }

    if (ch === '<') {
      if (innerJsx.startsWith('<>', i) || innerJsx.startsWith('</>', i)) {
        i += innerJsx.startsWith('</>', i) ? 3 : 2;
        appendText(' ');
        continue;
      }

      const closeMatch = /^<\/([A-Za-z][A-Za-z0-9._-]*)\s*>/.exec(innerJsx.slice(i));
      if (closeMatch) {
        if (hiddenDepth > 0) hiddenDepth -= 1;
        i += closeMatch[0].length;
        appendText(' ');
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
        appendText(' ');
        continue;
      }
    }

    if (hiddenDepth === 0) {
      appendText(ch);
    }
    i += 1;
  }

  return Array.from(new Set(variants.map((v) => v.replace(/\s+/g, ' ').trim())));
}

/**
 * Extracts static visible text inside a JSX element's children, ignoring `{...}` expressions
 * and elements marked `aria-hidden="true"`.
 */
function extractStaticVisibleText(innerJsx: string): string {
  return extractStaticVisibleTextVariants(innerJsx, null, 'always').join(' ').trim();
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

function normalizeLabelToken(token: string): string {
  return token.toLowerCase().replace(/\u2212/g, '-');
}

function extractLabelInNameTokens(text: string): string[] {
  return (
    text
      .toLowerCase()
      .match(
        /(?:[+\-−]?\p{Nd}+\p{L}[\p{L}\p{Nd}]*|\p{L}[\p{L}\p{Nd}]*\p{Nd}[\p{L}\p{Nd}]*|\p{L}{2,})/gu,
      ) ?? []
  );
}

/**
 * Scans `<button>` and `<MapToggleButton>` elements with a static or i18n `aria-label`
 * and verifies that visible static text (including alphanumeric shorthand tokens like `−1g`)
 * appears contiguously in the accessible name (WCAG 2.2 SC 2.5.3 Label in Name).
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

    const ariaLabelBranches = extractAriaLabelBranches(openTag);
    if (ariaLabelBranches.length > 0) {
      const innerJsx = cleaned.slice(openEnd + 1, closeIdx);
      const line = cleaned.slice(0, ltIdx).split('\n').length;

      for (const labelBranch of ariaLabelBranches) {
        const visibleVariants = extractStaticVisibleTextVariants(
          innerJsx,
          labelBranch.condition,
          labelBranch.branch,
        );
        const normalizedLabelTokens = extractLabelInNameTokens(labelBranch.text).map(
          normalizeLabelToken,
        );
        const paddedLabelPhrase = ` ${normalizedLabelTokens.join(' ')} `;

        for (const visibleText of visibleVariants) {
          const visibleTokens = extractLabelInNameTokens(visibleText);
          if (visibleTokens.length === 0) continue;

          const missingWords = visibleTokens.filter(
            (token) => !paddedLabelPhrase.includes(` ${normalizeLabelToken(token)} `),
          );
          const normalizedVisiblePhrase = visibleTokens
            .map(normalizeLabelToken)
            .join(' ');
          const hasContiguousMatch = paddedLabelPhrase.includes(
            ` ${normalizedVisiblePhrase} `,
          );

          if (missingWords.length > 0 || !hasContiguousMatch) {
            violations.push({
              file: filePath,
              line,
              tag,
              ariaLabel: labelBranch.text,
              visibleText,
              missingWords:
                missingWords.length > 0 ? missingWords : [normalizedVisiblePhrase],
            });
          }
        }
      }
    }

    i = openEnd + 1;
  }

  return violations;
}

function extractFormLabelInNameTokens(text: string): string[] {
  return (
    text
      .toLowerCase()
      .match(
        /(?:[+\-−]?\p{Nd}+\p{L}[\p{L}\p{Nd}]*|\p{L}[\p{L}\p{Nd}]*\p{Nd}[\p{L}\p{Nd}]*|\p{L}{2,}|\p{Nd}+)/gu,
      ) ?? []
  );
}

function normalizeJsxIdAttrValue(
  attr: { kind: 'string'; value: string } | { kind: 'expr'; value: string } | null,
): string | null {
  if (!attr) return null;
  if (attr.kind === 'string') {
    const trimmed = attr.value.trim();
    return trimmed.length > 0 ? `string:${trimmed}` : null;
  }
  const stripped = stripOuterParens(attr.value);
  if (
    (stripped.startsWith('"') && stripped.endsWith('"')) ||
    (stripped.startsWith("'") && stripped.endsWith("'"))
  ) {
    const literal = extractStaticStringOrTemplate(stripped);
    if (literal && literal.length > 0) {
      return `string:${literal}`;
    }
  }
  const normalized = stripped.replace(/\s+/g, '');
  return normalized.length > 0 ? `expr:${normalized}` : null;
}

/**
 * Removes `<input>`, `<select>...</select>`, and `<textarea>...</textarea>` subtrees
 * from a wrapping `<label>`'s inner JSX so nested `<option>` text is not mistaken for
 * the `<label>`'s own visible text.
 */
function stripFormControlElements(innerJsx: string): string {
  let out = '';
  let i = 0;

  while (i < innerJsx.length) {
    const ltIdx = innerJsx.indexOf('<', i);
    if (ltIdx === -1) {
      out += innerJsx.slice(i);
      break;
    }

    const match = /^<(input|select|textarea)(?=[\s/>])/.exec(innerJsx.slice(ltIdx));
    if (!match) {
      out += innerJsx.slice(i, ltIdx + 1);
      i = ltIdx + 1;
      continue;
    }

    out += innerJsx.slice(i, ltIdx);
    const tag = match[1];
    const openEnd = findJsxOpeningTagEnd(innerJsx, ltIdx + 1 + tag.length);
    if (openEnd === -1) {
      break;
    }

    const openTag = innerJsx.slice(ltIdx, openEnd + 1);
    if (openTag.endsWith('/>')) {
      out += ' ';
      i = openEnd + 1;
      continue;
    }

    const closeTag = `</${tag}>`;
    const closeIdx = innerJsx.indexOf(closeTag, openEnd + 1);
    out += ' ';
    i = closeIdx === -1 ? openEnd + 1 : closeIdx + closeTag.length;
  }

  return out;
}

interface ParsedFormLabel {
  startIdx: number;
  openEnd: number;
  closeIdx: number;
  htmlForKey: string | null;
  innerWithoutControls: string;
}

/**
 * Scans `<input>`, `<select>`, and `<textarea>` elements paired with either a wrapping
 * `<label>` or a matching `<label htmlFor="...">` and flags any `aria-label` that omits
 * or reorders visible `<label>` tokens (WCAG 2.2 SC 2.5.3 Label in Name).
 */
function findFormControlLabelInNameViolations(
  source: string,
  filePath: string,
): LabelInNameViolation[] {
  const cleaned = stripCommentsPreservingLines(source);
  const violations: LabelInNameViolation[] = [];

  const parsedLabels: ParsedFormLabel[] = [];
  const labelsByForKey = new Map<string, ParsedFormLabel[]>();

  let i = 0;
  while (i < cleaned.length) {
    const ltIdx = cleaned.indexOf('<label', i);
    if (ltIdx === -1) break;
    const afterTag = cleaned[ltIdx + 6] ?? '';
    if (!/[\s/>]/.test(afterTag)) {
      i = ltIdx + 6;
      continue;
    }

    const openEnd = findJsxOpeningTagEnd(cleaned, ltIdx + 6);
    if (openEnd === -1) break;

    const openTag = cleaned.slice(ltIdx, openEnd + 1);
    if (openTag.endsWith('/>')) {
      i = openEnd + 1;
      continue;
    }

    const closeIdx = cleaned.indexOf('</label>', openEnd + 1);
    if (closeIdx === -1) {
      i = openEnd + 1;
      continue;
    }

    const htmlForKey = normalizeJsxIdAttrValue(
      extractJsxAttributeValue(openTag, 'htmlFor'),
    );
    const innerJsx = cleaned.slice(openEnd + 1, closeIdx);
    const parsed: ParsedFormLabel = {
      startIdx: ltIdx,
      openEnd,
      closeIdx,
      htmlForKey,
      innerWithoutControls: stripFormControlElements(innerJsx),
    };
    parsedLabels.push(parsed);
    if (htmlForKey) {
      const existing = labelsByForKey.get(htmlForKey);
      if (existing) {
        existing.push(parsed);
      } else {
        labelsByForKey.set(htmlForKey, [parsed]);
      }
    }

    i = closeIdx + '</label>'.length;
  }

  let cursor = 0;
  while (cursor < cleaned.length) {
    const ltIdx = cleaned.indexOf('<', cursor);
    if (ltIdx === -1) break;

    const match = /^<(input|select|textarea)(?=[\s/>])/.exec(cleaned.slice(ltIdx));
    if (!match) {
      cursor = ltIdx + 1;
      continue;
    }

    const tag = match[1];
    const openEnd = findJsxOpeningTagEnd(cleaned, ltIdx + 1 + tag.length);
    if (openEnd === -1) break;

    const openTag = cleaned.slice(ltIdx, openEnd + 1);
    const ariaLabelBranches = extractAriaLabelBranches(openTag);

    if (ariaLabelBranches.length > 0) {
      const associatedLabels = new Map<number, ParsedFormLabel>();

      for (const label of parsedLabels) {
        if (label.openEnd < ltIdx && ltIdx < label.closeIdx) {
          associatedLabels.set(label.startIdx, label);
        }
      }

      const idKey = normalizeJsxIdAttrValue(extractJsxAttributeValue(openTag, 'id'));
      if (idKey) {
        const linkedLabels = labelsByForKey.get(idKey) ?? [];
        for (const label of linkedLabels) {
          associatedLabels.set(label.startIdx, label);
        }
      }

      if (associatedLabels.size > 0) {
        const line = cleaned.slice(0, ltIdx).split('\n').length;

        for (const label of associatedLabels.values()) {
          for (const labelBranch of ariaLabelBranches) {
            const visibleVariants = extractStaticVisibleTextVariants(
              label.innerWithoutControls,
              labelBranch.condition,
              labelBranch.branch,
            );
            const normalizedLabelTokens = extractFormLabelInNameTokens(
              labelBranch.text,
            ).map(normalizeLabelToken);
            const paddedLabelPhrase = ` ${normalizedLabelTokens.join(' ')} `;

            for (const visibleText of visibleVariants) {
              const visibleTokens = extractFormLabelInNameTokens(visibleText);
              if (visibleTokens.length === 0) continue;

              const missingWords = visibleTokens.filter(
                (token) =>
                  !paddedLabelPhrase.includes(` ${normalizeLabelToken(token)} `),
              );
              const normalizedVisiblePhrase = visibleTokens
                .map(normalizeLabelToken)
                .join(' ');
              const hasContiguousMatch = paddedLabelPhrase.includes(
                ` ${normalizedVisiblePhrase} `,
              );

              if (missingWords.length > 0 || !hasContiguousMatch) {
                violations.push({
                  file: filePath,
                  line,
                  tag,
                  ariaLabel: labelBranch.text,
                  visibleText,
                  missingWords:
                    missingWords.length > 0
                      ? missingWords
                      : [normalizedVisiblePhrase],
                });
              }
            }
          }
        }
      }
    }

    cursor = openEnd + 1;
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

/**
 * Flags any raw `.showModal(` / `?.showModal(` invocation outside `src/components/ui/useModalDialog.ts`
 * so all modal `<dialog>` elements share focus capture, restoration, Escape guards, and unmount cleanup.
 */
function findRawShowModalViolations(
  source: string,
  filePath: string,
): RawShowModalViolation[] {
  if (filePath === 'src/components/ui/useModalDialog.ts') {
    return [];
  }
  const cleaned = stripCommentsPreservingLines(source);
  const violations: RawShowModalViolation[] = [];
  const regex = /\??\.\s*showModal\s*\(/g;

  for (const match of cleaned.matchAll(regex)) {
    const idx = match.index ?? 0;
    const line = cleaned.slice(0, idx).split('\n').length;
    const lineText = (cleaned.split('\n')[line - 1] ?? '').trim();
    violations.push({
      file: filePath,
      line,
      snippet: lineText.slice(0, 140),
    });
  }

  return violations;
}

/**
 * Flags non-native modal dialog containers (e.g. `<div role="dialog" aria-modal="true">`)
 * which bypass browser top-layer focus trapping and inertness (WCAG 2.2 SC 2.4.3 / F85).
 */
function findNonDialogModalDialogViolations(
  source: string,
  filePath: string,
): NonDialogModalDialogViolation[] {
  const cleaned = stripCommentsPreservingLines(source);
  const violations: NonDialogModalDialogViolation[] = [];

  let i = 0;
  while (i < cleaned.length) {
    const ltIdx = cleaned.indexOf('<', i);
    if (ltIdx === -1) break;

    const match = /^<([A-Za-z][A-Za-z0-9._-]*)(?=[\s/>])/.exec(
      cleaned.slice(ltIdx),
    );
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
      /\brole\s*=\s*(?:"dialog"|'dialog')/.test(openTag) &&
      /\baria-modal\s*=\s*(?:"true"|'true'|\{\s*true\s*\})/.test(openTag)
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

const PROHIBITED_FOCUS_TOKEN_PATTERNS: ReadonlyArray<{
  rule: string;
  regex: RegExp;
}> = [
  {
    rule: 'focus-outline-none',
    regex: /(?<![A-Za-z0-9_-])focus(?:-visible|-within)?:outline-none(?![A-Za-z0-9_-])/g,
  },
  {
    rule: 'low-contrast-focus-color',
    regex:
      /(?<![A-Za-z0-9_-])(?:focus(?:-visible|-within)?:)?outline-\[#38b6c9\](?![A-Za-z0-9_-])/gi,
  },
  {
    rule: 'low-contrast-focus-color',
    regex:
      /(?<![A-Za-z0-9_-])focus(?:-visible|-within)?:ring-\[var\(--(?:pr-pokedex-gold|pr-accent-crimson)\)\](?:\/\d+)?(?![A-Za-z0-9_-])/g,
  },
  {
    rule: 'hardcoded-hex-focus-outline',
    regex:
      /(?<![A-Za-z0-9_-])focus(?:-visible|-within)?:outline-\[#(?!38b6c9\])[0-9a-f]{3,8}\](?:\/\d{1,3})?(?![A-Za-z0-9_-])/gi,
  },
];

const BARE_OUTLINE_NONE_REGEX = /(?<![A-Za-z0-9_:-])outline-none(?![A-Za-z0-9_-])/g;
const FOCUS_VARIANT_REGEX = /(?<![A-Za-z0-9_-])focus(?:-visible|-within)?:/;

/**
 * Scans JSX source files for prohibited focus-indicator overrides:
 * - `focus:outline-none`, `focus-visible:outline-none`, or `focus-within:outline-none`
 * - bare `outline-none` paired with focus utility classes in the same string literal or JSX tag
 * - hardcoded low-contrast focus ring colors (`outline-[#38B6C9]`,
 *   `focus*:ring-[var(--pr-pokedex-gold)]`, `focus*:ring-[var(--pr-accent-crimson)]`)
 * (WCAG 2.2 SC 1.4.11 Non-text Contrast, SC 2.4.7 Focus Visible, Failure F78).
 */
function findProhibitedFocusStyleViolations(
  source: string,
  filePath: string,
): ProhibitedFocusStyleViolation[] {
  const cleaned = stripCommentsPreservingLines(source);
  const violations: ProhibitedFocusStyleViolation[] = [];

  for (const { rule, regex } of PROHIBITED_FOCUS_TOKEN_PATTERNS) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(cleaned)) !== null) {
      const line = cleaned.slice(0, match.index).split('\n').length;
      violations.push({
        file: filePath,
        line,
        rule,
        snippet: cleaned
          .slice(Math.max(0, match.index - 30), match.index + match[0].length + 40)
          .replace(/\s+/g, ' ')
          .trim(),
      });
    }
  }

  const seenOutlineNoneOffsets = new Set<number>();
  const recordPairedOutlineNone = (segment: string, segmentStart: number) => {
    if (!FOCUS_VARIANT_REGEX.test(segment)) return;
    BARE_OUTLINE_NONE_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = BARE_OUTLINE_NONE_REGEX.exec(segment)) !== null) {
      const absIdx = segmentStart + match.index;
      if (seenOutlineNoneOffsets.has(absIdx)) continue;
      seenOutlineNoneOffsets.add(absIdx);
      const line = cleaned.slice(0, absIdx).split('\n').length;
      violations.push({
        file: filePath,
        line,
        rule: 'outline-none-with-focus',
        snippet: segment.replace(/\s+/g, ' ').trim().slice(0, 140),
      });
    }
  };

  // Pass 1: String and template literals (catches class constants outside JSX tags).
  let s = 0;
  while (s < cleaned.length) {
    const ch = cleaned[s];
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      const start = s;
      s += 1;
      while (s < cleaned.length) {
        if (cleaned[s] === '\\' && s + 1 < cleaned.length) {
          s += 2;
          continue;
        }
        if (cleaned[s] === quote) {
          s += 1;
          break;
        }
        s += 1;
      }
      recordPairedOutlineNone(cleaned.slice(start, s), start);
      continue;
    }
    s += 1;
  }

  // Pass 2: JSX opening tags (catches split class expressions on the same element).
  let i = 0;
  while (i < cleaned.length) {
    const ltIdx = cleaned.indexOf('<', i);
    if (ltIdx === -1) break;
    const match = /^<([A-Za-z][A-Za-z0-9._-]*)(?=[\s/>])/.exec(cleaned.slice(ltIdx));
    if (!match) {
      i = ltIdx + 1;
      continue;
    }
    const end = findJsxOpeningTagEnd(cleaned, ltIdx + 1 + match[1].length);
    if (end === -1) break;
    recordPairedOutlineNone(cleaned.slice(ltIdx, end + 1), ltIdx);
    i = end + 1;
  }

  return violations;
}

interface TabPanelIdRecord {
  normalizedId: string;
  templatePrefix: string | null;
}

function getTemplateStaticPrefix(expr: string): string | null {
  const trimmed = stripOuterParens(expr);
  if (!trimmed.startsWith('`') || !trimmed.endsWith('`')) return null;
  const body = trimmed.slice(1, -1);
  const lastInterpIdx = body.lastIndexOf('${');
  if (lastInterpIdx === -1) return null;
  return body.slice(0, lastInterpIdx);
}

/**
 * Checks whether a JSX element starting at `ltIdx` is directly wrapped inside a
 * conditional expression (`cond && (<div ...` or `cond ? (<div ... : ...`) rather
 * than rendered unconditionally or via `.map(...)`.
 */
function isDirectlyConditionallyMounted(cleaned: string, ltIdx: number): boolean {
  let k = ltIdx - 1;
  while (k >= 0 && (cleaned[k] === ' ' || cleaned[k] === '\t' || cleaned[k] === '\n' || cleaned[k] === '\r' || cleaned[k] === '(')) {
    k -= 1;
  }
  if (k < 0) return false;
  if (cleaned[k] === '&' && cleaned[k - 1] === '&') return true;
  if (cleaned[k] === '?' || cleaned[k] === ':') return true;
  return false;
}

/**
 * Scans JSX source files for `role="tab"` elements whose `aria-controls` ID does not
 * resolve to an unconditionally rendered `role="tabpanel"` (or a `.map(...)`-rendered
 * hidden `role="tabpanel"` placeholder) in the same component (WCAG 2.2 SC 4.1.2).
 */
function findDanglingTabControlsViolations(
  source: string,
  filePath: string,
): DanglingTabControlsViolation[] {
  const cleaned = stripCommentsPreservingLines(source);
  const violations: DanglingTabControlsViolation[] = [];
  const tabs: Array<{
    line: number;
    rawControls: string;
    normalizedControls: string;
    templatePrefix: string | null;
    snippet: string;
  }> = [];
  const mountedPanels: TabPanelIdRecord[] = [];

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
    const roleAttr = extractJsxAttributeValue(openTag, 'role');
    const roleValue = roleAttr?.kind === 'string' ? roleAttr.value.trim() : null;

    if (roleValue === 'tab') {
      const controlsAttr = extractJsxAttributeValue(openTag, 'aria-controls');
      if (controlsAttr) {
        const raw =
          controlsAttr.kind === 'string'
            ? `"${controlsAttr.value}"`
            : controlsAttr.value;
        const normalizedControls = raw.replace(/\s+/g, '');
        tabs.push({
          line: cleaned.slice(0, ltIdx).split('\n').length,
          rawControls: raw,
          normalizedControls,
          templatePrefix:
            controlsAttr.kind === 'expr'
              ? getTemplateStaticPrefix(controlsAttr.value)
              : null,
          snippet: openTag.replace(/\s+/g, ' ').slice(0, 140),
        });
      }
    } else if (roleValue === 'tabpanel') {
      const idAttr = extractJsxAttributeValue(openTag, 'id');
      if (idAttr && !isDirectlyConditionallyMounted(cleaned, ltIdx)) {
        const isTernaryId =
          idAttr.kind === 'expr' && splitTopLevelTernary(idAttr.value) !== null;
        if (!isTernaryId) {
          const raw =
            idAttr.kind === 'string' ? `"${idAttr.value}"` : idAttr.value;
          mountedPanels.push({
            normalizedId: raw.replace(/\s+/g, ''),
            templatePrefix:
              idAttr.kind === 'expr' ? getTemplateStaticPrefix(idAttr.value) : null,
          });
        }
      }
    }

    i = end + 1;
  }

  for (const tab of tabs) {
    const matched = mountedPanels.some((panel) => {
      if (panel.normalizedId === tab.normalizedControls) return true;
      if (panel.templatePrefix !== null) {
        if (tab.templatePrefix !== null && tab.templatePrefix === panel.templatePrefix) {
          return true;
        }
        // Also match static suffix template like `${base}-panel-squadra` against `${base}-panel-${tabId}`
        const trimmedTab = stripOuterParens(tab.rawControls);
        if (
          trimmedTab.startsWith('`') &&
          trimmedTab.endsWith('`') &&
          trimmedTab.slice(1, -1).startsWith(panel.templatePrefix)
        ) {
          return true;
        }
      }
      return false;
    });

    if (!matched) {
      violations.push({
        file: filePath,
        line: tab.line,
        ariaControls: tab.rawControls,
        snippet: tab.snippet,
      });
    }
  }

  return violations;
}

/**
 * Extracts all local component names imported from `lucide-react` in a TSX source file.
 */
function extractLucideIconNames(cleaned: string): Set<string> {
  const names = new Set<string>();
  const importRegex = /import\s*\{([\s\S]*?)\}\s*from\s*['"]lucide-react['"]/g;
  let match: RegExpExecArray | null;
  while ((match = importRegex.exec(cleaned)) !== null) {
    for (const part of match[1].split(',')) {
      const trimmed = part.trim();
      if (!trimmed || trimmed.startsWith('type ')) continue;
      const asMatch = /\bas\s+([A-Za-z0-9_]+)$/.exec(trimmed);
      const localName = asMatch ? asMatch[1] : trimmed;
      if (/^[A-Za-z][A-Za-z0-9_]*$/.test(localName)) {
        names.add(localName);
      }
    }
  }
  return names;
}

/**
 * Scans `<svg>` elements and imported `lucide-react` icon tags that declare
 * `aria-label` or `aria-labelledby` without `role="img"` (WCAG 2.2 SC 1.1.1 / SC 4.1.2).
 */
function findUnroledLabeledSvgViolations(
  source: string,
  filePath: string,
): UnroledLabeledSvgViolation[] {
  const cleaned = stripCommentsPreservingLines(source);
  const targetTags = new Set<string>(['svg', ...extractLucideIconNames(cleaned)]);
  const violations: UnroledLabeledSvgViolation[] = [];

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

    if (targetTags.has(tag)) {
      const openTag = cleaned.slice(ltIdx, end + 1);
      const hasAriaLabel = /\baria-label(?:ledby)?\s*=/.test(openTag);
      if (hasAriaLabel) {
        const hasImgRole =
          /\brole\s*=\s*(?:"img"|'img'|\{\s*(?:"img"|'img')\s*\})/.test(openTag);
        if (!hasImgRole) {
          const line = cleaned.slice(0, ltIdx).split('\n').length;
          violations.push({
            file: filePath,
            line,
            tag,
            snippet: openTag.replace(/\s+/g, ' ').slice(0, 140),
          });
        }
      }
    }

    i = end + 1;
  }

  return violations;
}

/**
 * Scans native `<dialog>` opening tags for inline `onCancel` handlers that call
 * `preventDefault()` unconditionally, which blocks native `dialog.close()` and focus
 * restoration on Escape (WCAG 2.2 SC 2.4.3 / F85).
 * Permits `role="alertdialog"` (`ConfirmAlertDialog.tsx`) and conditionally guarded
 * cancel handlers (e.g. `if (busy) e.preventDefault()`).
 */
function findUnconditionalDialogCancelPreventDefaultViolations(
  source: string,
  filePath: string,
): UnconditionalDialogCancelViolation[] {
  const cleaned = stripCommentsPreservingLines(source);
  const violations: UnconditionalDialogCancelViolation[] = [];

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

    if (tag === 'dialog') {
      const openTag = cleaned.slice(ltIdx, end + 1);
      const isAlertDialog =
        /\brole\s*=\s*(?:"alertdialog"|'alertdialog'|\{\s*(?:"alertdialog"|'alertdialog')\s*\})/.test(
          openTag,
        );
      if (!isAlertDialog) {
        const onCancelAttr = extractJsxAttributeValue(openTag, 'onCancel');
        if (onCancelAttr?.kind === 'expr') {
          const expr = onCancelAttr.value;
          const preventMatch = /\bpreventDefault\s*\(/.exec(expr);
          if (preventMatch) {
            const beforePrevent = expr.slice(0, preventMatch.index);
            const isConditionallyGuarded =
              /\bif\s*\(/.test(beforePrevent) ||
              /&&/.test(beforePrevent) ||
              /(?<!\?)\?(?![.?])/.test(beforePrevent);
            if (!isConditionallyGuarded) {
              const line = cleaned.slice(0, ltIdx).split('\n').length;
              violations.push({
                file: filePath,
                line,
                snippet: openTag.replace(/\s+/g, ' ').slice(0, 140),
              });
            }
          }
        }
      }
    }

    i = end + 1;
  }

  return violations;
}

function isFileInputTag(openTag: string): boolean {
  const typeAttr = extractJsxAttributeValue(openTag, 'type');
  if (!typeAttr) return false;
  if (typeAttr.kind === 'string') {
    return typeAttr.value.trim().toLowerCase() === 'file';
  }
  const resolved = extractStaticStringOrTemplate(typeAttr.value);
  return resolved?.trim().toLowerCase() === 'file';
}

function hasClassToken(openTag: string, token: string): boolean {
  const classAttr = extractJsxAttributeValue(openTag, 'className');
  if (!classAttr) return false;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tokenRegex = new RegExp(`(?:^|[\\s"'\`])${escaped}(?=$|[\\s"'\`])`);
  return tokenRegex.test(classAttr.value);
}

/**
 * Scans JSX source text for two inaccessible file-input anti-patterns:
 * 1. `<input type="file" className="... sr-only ..." />` (leaves an obscured 1x1px tab stop; WCAG 2.2 SC 2.4.7 / 2.4.11 / 2.4.3).
 * 2. `<label> ... <input type="file" className="... hidden ..." /> ... </label>` (unreachable by keyboard; WCAG 2.2 SC 2.1.1).
 */
function findInaccessibleFileInputViolations(
  source: string,
  filePath: string,
): InaccessibleFileInputViolation[] {
  const cleaned = stripCommentsPreservingLines(source);
  const violations: InaccessibleFileInputViolation[] = [];

  // Pass 1: Reject any `sr-only` file input anywhere in JSX.
  let i = 0;
  while (i < cleaned.length) {
    const ltIdx = cleaned.indexOf('<input', i);
    if (ltIdx === -1) break;
    const afterTag = cleaned[ltIdx + 6] ?? '';
    if (!/[\s/>]/.test(afterTag)) {
      i = ltIdx + 6;
      continue;
    }

    const end = findJsxOpeningTagEnd(cleaned, ltIdx + 6);
    if (end === -1) break;

    const openTag = cleaned.slice(ltIdx, end + 1);
    if (isFileInputTag(openTag) && hasClassToken(openTag, 'sr-only')) {
      const line = cleaned.slice(0, ltIdx).split('\n').length;
      violations.push({
        file: filePath,
        line,
        rule: 'sr-only-file-input',
        snippet: openTag.replace(/\s+/g, ' ').slice(0, 140),
      });
    }

    i = end + 1;
  }

  // Pass 2: Reject any `<label>` wrapping a `hidden` (or `sr-only`) file input.
  let l = 0;
  while (l < cleaned.length) {
    const ltIdx = cleaned.indexOf('<label', l);
    if (ltIdx === -1) break;
    const afterTag = cleaned[ltIdx + 6] ?? '';
    if (!/[\s/>]/.test(afterTag)) {
      l = ltIdx + 6;
      continue;
    }

    const openEnd = findJsxOpeningTagEnd(cleaned, ltIdx + 6);
    if (openEnd === -1) break;
    const labelOpenTag = cleaned.slice(ltIdx, openEnd + 1);
    if (labelOpenTag.endsWith('/>')) {
      l = openEnd + 1;
      continue;
    }

    const closeIdx = cleaned.indexOf('</label>', openEnd + 1);
    if (closeIdx === -1) break;

    const innerBody = cleaned.slice(openEnd + 1, closeIdx);
    let innerPos = 0;
    while (innerPos < innerBody.length) {
      const inputIdx = innerBody.indexOf('<input', innerPos);
      if (inputIdx === -1) break;
      const afterInput = innerBody[inputIdx + 6] ?? '';
      if (!/[\s/>]/.test(afterInput)) {
        innerPos = inputIdx + 6;
        continue;
      }

      const inputEnd = findJsxOpeningTagEnd(innerBody, inputIdx + 6);
      if (inputEnd === -1) break;
      const inputTag = innerBody.slice(inputIdx, inputEnd + 1);
      if (
        isFileInputTag(inputTag) &&
        (hasClassToken(inputTag, 'hidden') || hasClassToken(inputTag, 'sr-only'))
      ) {
        const line = cleaned.slice(0, ltIdx).split('\n').length;
        violations.push({
          file: filePath,
          line,
          rule: 'label-wrapped-hidden-file-input',
          snippet: `${labelOpenTag} ... ${inputTag}`.replace(/\s+/g, ' ').slice(0, 140),
        });
      }

      innerPos = inputEnd + 1;
    }

    l = closeIdx + '</label>'.length;
  }

  return violations;
}

/**
 * Scans JSX source text for modal dialog triggers that combine `aria-haspopup="dialog"`
 * with `aria-expanded` (WCAG 2.2 SC 4.1.2 / G108). Modal dialog triggers open a separate
 * modal layer rather than expanding an inline region, so `aria-expanded` causes inaccurate
 * screen reader state announcements.
 */
function findDialogTriggerWithExpandedViolations(
  source: string,
  filePath: string,
): DialogTriggerExpandedViolation[] {
  const cleaned = stripCommentsPreservingLines(source);
  const violations: DialogTriggerExpandedViolation[] = [];
  const tagStartRe = /<([A-Za-z][A-Za-z0-9._-]*)(?=[\s/>])/g;

  let match: RegExpExecArray | null;
  while ((match = tagStartRe.exec(cleaned)) !== null) {
    const tag = match[1] ?? '';
    const startIdx = match.index;
    const endIdx = findJsxOpeningTagEnd(cleaned, startIdx + tag.length + 1);
    if (endIdx === -1) break;

    const openTag = cleaned.slice(startIdx, endIdx + 1);
    const hasPopup = extractJsxAttributeValue(openTag, 'aria-haspopup');
    const hasExpanded = extractJsxAttributeValue(openTag, 'aria-expanded');
    if (
      hasPopup &&
      hasPopup.value.trim().replace(/^['"`]|['"`]$/g, '') === 'dialog' &&
      hasExpanded
    ) {
      const line = cleaned.slice(0, startIdx).split('\n').length;
      violations.push({
        file: filePath,
        line,
        tag,
        snippet: openTag.replace(/\s+/g, ' ').slice(0, 140),
      });
    }

    tagStartRe.lastIndex = endIdx + 1;
  }

  return violations;
}

const POPUP_TRIGGER_HASPOPUP_VALUES = new Set([
  'dialog',
  'menu',
  'listbox',
  'tree',
  'grid',
]);

/**
 * Scans JSX source text for `<button>` inline disclosure triggers that set `aria-expanded`
 * without a corresponding `aria-controls` attribute (WCAG 2.2 SC 4.1.2).
 * Popup triggers (`aria-haspopup="menu"|"listbox"|"tree"|"grid"|"dialog"`) are excluded
 * here (`aria-haspopup="dialog"` + `aria-expanded` is enforced separately).
 */
function findDisclosureMissingAriaControlsViolations(
  source: string,
  filePath: string,
): DisclosureMissingControlsViolation[] {
  const cleaned = stripCommentsPreservingLines(source);
  const violations: DisclosureMissingControlsViolation[] = [];

  let i = 0;
  while (i < cleaned.length) {
    const ltIdx = cleaned.indexOf('<button', i);
    if (ltIdx === -1) break;
    const afterTag = cleaned[ltIdx + 7] ?? '';
    if (!/[\s/>]/.test(afterTag)) {
      i = ltIdx + 7;
      continue;
    }

    const endIdx = findJsxOpeningTagEnd(cleaned, ltIdx + 7);
    if (endIdx === -1) break;

    const openTag = cleaned.slice(ltIdx, endIdx + 1);
    const hasExpanded = extractJsxAttributeValue(openTag, 'aria-expanded');
    if (hasExpanded) {
      const hasPopup = extractJsxAttributeValue(openTag, 'aria-haspopup');
      const popupKind = hasPopup
        ? hasPopup.value.trim().replace(/^['"`]|['"`]$/g, '')
        : '';
      const hasControls = extractJsxAttributeValue(openTag, 'aria-controls');
      if (!POPUP_TRIGGER_HASPOPUP_VALUES.has(popupKind) && !hasControls) {
        const line = cleaned.slice(0, ltIdx).split('\n').length;
        violations.push({
          file: filePath,
          line,
          snippet: openTag.replace(/\s+/g, ' ').slice(0, 140),
        });
      }
    }

    i = endIdx + 1;
  }

  return violations;
}

/**
 * Per-file ratchet for pre-existing inline disclosures outside the current batch that
 * have not yet wired `aria-controls`. Any file not listed here (including all newly
 * added or remediated components) must have 0 violations.
 */
const LEGACY_DISCLOSURE_MISSING_CONTROLS_CAP: Readonly<Record<string, number>> =
  {
    'src/components/MasterPlayerInspectorDialog.tsx': 1,
    'src/components/MasterTab.tsx': 5,
    'src/components/PlayerArenaView.tsx': 5,
    'src/components/ShopBagDialog.tsx': 2,
    'src/components/TeamTab.tsx': 1,
    'src/components/arena/MasterFightTab.tsx': 1,
    'src/components/master/PlayersRewardsPanel.tsx': 1,
    'src/components/master/SceneClockPanel.tsx': 1,
    'src/components/master/SceneExtendedPanel.tsx': 1,
    'src/components/playerArena/BattlefieldHud.tsx': 1,
    'src/components/team/EditorIdentitySection.tsx': 1,
    'src/components/team/EditorMovesSection.tsx': 1,
    'src/components/team/EditorProgressionSection.tsx': 1,
    'src/components/team/EditorStatsSection.tsx': 1,
    'src/components/team/EggsDaycareSubTab.tsx': 1,
  };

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

  it('flags dynamic template-literal and ternary aria-label mismatches with conditional button children', () => {
    const fixture = `
      export function BadDynamicLabelInName({ isAdded, name, pkmn }: { isAdded: boolean; name: string; pkmn: { nickname: string } }) {
        return (
          <>
            <button
              type="button"
              aria-label={isAdded ? \`Rimuovi \${name} dalla Gara\` : \`Aggiungi \${name} alla Gara\`}
            >
              {isAdded ? (
                <>
                  <Check aria-hidden="true" />
                  Aggiunto
                </>
              ) : (
                <>
                  <Plus aria-hidden="true" />
                  Aggiungi
                </>
              )}
            </button>
            <button type="button" aria-label={\`Ripristina PS al massimo per \${pkmn.nickname}\`}>
              Full
            </button>
          </>
        );
      }
    `;

    const violations = findButtonLabelInNameViolations(fixture, 'BadDynamicLabelInName.tsx');
    expect(violations).toHaveLength(2);
    expect(violations[0].missingWords).toEqual(['aggiunto']);
    expect(violations[1].missingWords).toEqual(['full']);
  });

  it('allows dynamic template-literal/ternary aria-labels that include visible words and ignores symbol-only buttons', () => {
    const fixture = `
      export function GoodDynamicLabelInName({
        isAdded,
        isDeleteArmed,
        name,
        pkmn,
      }: {
        isAdded: boolean;
        isDeleteArmed: boolean;
        name: string;
        pkmn: { nickname: string };
      }) {
        return (
          <>
            <button
              type="button"
              aria-label={isAdded ? \`Aggiunto: rimuovi \${name} dalla Gara\` : \`Aggiungi \${name} alla Gara\`}
            >
              {isAdded ? (
                <>
                  <Check aria-hidden="true" />
                  Aggiunto
                </>
              ) : (
                <>
                  <Plus aria-hidden="true" />
                  Aggiungi
                </>
              )}
            </button>
            <button type="button" aria-label={\`Full: ripristina PS al massimo per \${pkmn.nickname}\`}>
              Full
            </button>
            <button
              type="button"
              aria-label={isDeleteArmed ? \`Conferma rimozione di \${pkmn.nickname}\` : \`Rimuovi \${pkmn.nickname}\`}
            >
              <Trash2 aria-hidden="true" />
              {isDeleteArmed && <span>Conferma?</span>}
            </button>
            <button type="button" aria-label={\`Aumenta 1 PS a \${pkmn.nickname}\`}>
              +1
            </button>
            <button type="button" aria-label={\`Riduci 1 PS a \${pkmn.nickname}\`}>
              −1
            </button>
            <button type="button" aria-label="Chiudi">
              ×
            </button>
          </>
        );
      }
    `;

    expect(findButtonLabelInNameViolations(fixture, 'GoodDynamicLabelInName.tsx')).toEqual([]);
    expect(extractStaticVisibleText('<span>Full</span><span aria-hidden="true">×</span>')).toBe('Full');
  });

  it('flags i18n t() and ternary t() aria-label mismatches across both Italian and English locales', () => {
    const fixture = `
      export function BadI18nLabelInName({ isIt, t }: { isIt: boolean; t: (k: string) => string }) {
        return (
          <>
            <button type="button" aria-label={t('common.close')}>
              <span>Esci</span>
            </button>
            <button
              type="button"
              aria-label={isIt ? t('common.save') : t('common.cancel')}
            >
              {isIt ? <span>Conferma</span> : <span>Indietro</span>}
            </button>
          </>
        );
      }
    `;

    const violations = findButtonLabelInNameViolations(fixture, 'BadI18nLabelInName.tsx');
    // 2 locales for common.close + 2 locales for common.save + 2 locales for common.cancel
    expect(violations).toHaveLength(6);
    expect(violations.some((v) => v.ariaLabel === itMessages['common.close'])).toBe(true);
    expect(violations.some((v) => v.ariaLabel === enMessages['common.close'])).toBe(true);
    expect(violations.some((v) => v.ariaLabel === itMessages['common.save'])).toBe(true);
    expect(violations.some((v) => v.ariaLabel === enMessages['common.save'])).toBe(true);
    expect(violations.some((v) => v.ariaLabel === itMessages['common.cancel'])).toBe(true);
    expect(violations.some((v) => v.ariaLabel === enMessages['common.cancel'])).toBe(true);
  });

  it('flags missing alphanumeric shorthand tokens like −1g and non-contiguous visible labels while allowing matching labels', () => {
    const badFixture = `
      export function BadShorthandAndOrder() {
        return (
          <>
            <button
              type="button"
              aria-label="Indietro di 1 giorno (solo orologio, nessun effetto meccanico)"
            >
              −1g (solo orologio)
            </button>
            <button type="button" aria-label="Cambia lingua: EN poi IT">
              <span>IT</span>
              <span aria-hidden="true">/</span>
              <span>EN</span>
            </button>
          </>
        );
      }
    `;

    const badViolations = findButtonLabelInNameViolations(
      badFixture,
      'BadShorthandAndOrder.tsx',
    );
    expect(badViolations).toHaveLength(2);
    expect(badViolations[0].missingWords).toEqual(['−1g']);
    expect(badViolations[1].missingWords).toEqual(['it en']);

    const goodFixture = `
      export function GoodShorthandAndOrder() {
        return (
          <>
            <button
              type="button"
              aria-label="−1g (solo orologio): indietro di 1 giorno, nessun effetto meccanico"
            >
              −1g (solo orologio)
            </button>
            <button type="button" aria-label="IT EN: Cambia lingua tra italiano e inglese">
              <span>IT</span>
              <span aria-hidden="true">/</span>
              <span>EN</span>
            </button>
          </>
        );
      }
    `;

    expect(
      findButtonLabelInNameViolations(goodFixture, 'GoodShorthandAndOrder.tsx'),
    ).toEqual([]);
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

  it('flags wrapped <label> and htmlFor Label-in-Name mismatches on <input>, <select>, and <textarea>', () => {
    const fixture = `
      export function BadFormControls() {
        return (
          <form>
            <label>
              Sfida Ambientale (p. 95)
              <select aria-label="Sfida Ambientale">
                <option value="none">Nessuna</option>
              </select>
            </label>
            <label htmlFor="npc-nickname">Soprannome (opzionale)</label>
            <input id="npc-nickname" type="text" aria-label="Soprannome Pokémon PNG" />
            <label>
              <span>Mod:</span>
              <input type="number" aria-label="Modificatore dadi prova" />
            </label>
            <label htmlFor="scene-notes">Note della scena</label>
            <textarea id="scene-notes" aria-label="Scena: note principali" />
            <label htmlFor="reorder-notes">Note scena</label>
            <textarea id="reorder-notes" aria-label="Scena note principali" />
          </form>
        );
      }
    `;

    const violations = findFormControlLabelInNameViolations(
      fixture,
      'BadFormControls.tsx',
    );
    expect(violations).toHaveLength(5);
    expect(violations.map((v) => v.tag)).toEqual([
      'select',
      'input',
      'input',
      'textarea',
      'textarea',
    ]);
    expect(violations[0].missingWords).toEqual(['95']);
    expect(violations[1].missingWords).toEqual(['opzionale']);
    expect(violations[2].missingWords).toEqual(['mod']);
    expect(violations[3].missingWords).toEqual(['della']);
    expect(violations[4].missingWords).toEqual(['note scena']);
  });

  it('allows form controls without overriding aria-label, compliant G208 names, and unlabeled controls', () => {
    const fixture = `
      export function GoodFormControls() {
        return (
          <form>
            <label>
              Sfida Ambientale (p. 95)
              <select>
                <option value="none">Nessuna</option>
              </select>
            </label>
            <label htmlFor="npc-rank">Rango</label>
            <select id="npc-rank" aria-label="Rango Pokémon PNG">
              <option value="starter">Starter</option>
            </select>
            <label>
              <span>Mod:</span>
              <input type="number" aria-describedby="mod-hint" />
            </label>
            <span id="mod-hint" className="sr-only">Modificatore dadi prova</span>
            <label htmlFor="scene-notes">Note scena</label>
            <textarea id="scene-notes" aria-label="Note scena (Master)" />
            <input type="search" aria-label="Cerca Pokémon" />
          </form>
        );
      }
    `;

    expect(
      findFormControlLabelInNameViolations(fixture, 'GoodFormControls.tsx'),
    ).toEqual([]);
  });

  it('ensures no production .tsx file under src/ has a form-control label-in-name mismatch', () => {
    const allViolations: LabelInNameViolation[] = [];
    for (const [relativePath, source] of Object.entries(tsxSources)) {
      if (relativePath.endsWith('.test.tsx')) continue;
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      allViolations.push(
        ...findFormControlLabelInNameViolations(source, normalizedPath),
      );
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

describe('Static JSX focus indicator guardrail (WCAG 2.2 SC 1.4.11 / SC 2.4.7 / F78)', () => {
  it('flags outline-none focus overrides and hardcoded low-contrast focus ring colors', () => {
    const fixture = `
      const MAP_FOCUS = 'focus-visible:outline-2 focus-visible:outline-[#38B6C9]';
      const PAIRED_CONST = 'outline-none focus-visible:ring-2';

      export function BadFocusControls() {
        return (
          <div>
            <button type="button" className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pr-pokedex-gold)]">
              Tema
            </button>
            <button type="button" className="focus-visible:ring-2 focus-visible:ring-[var(--pr-accent-crimson)]">
              Specie
            </button>
            <input className="focus:outline-none focus:ring-2" />
            <select className="outline-none focus:border-[var(--pr-accent-gold)]" />
            <button type="button" className={[ 'outline-none', 'focus:ring-2' ].join(' ')}>
              Split
            </button>
          </div>
        );
      }
    `;

    const violations = findProhibitedFocusStyleViolations(fixture, 'BadFocusControls.tsx');
    expect(violations.map((v) => v.rule)).toEqual([
      'focus-outline-none',
      'focus-outline-none',
      'low-contrast-focus-color',
      'low-contrast-focus-color',
      'low-contrast-focus-color',
      'outline-none-with-focus',
      'outline-none-with-focus',
      'outline-none-with-focus',
    ]);
  });

  it('allows global :focus-visible inheritance, .pr-focus-ring, compliant white outline, border accents, and non-focus rings', () => {
    const fixture = `
      export function GoodFocusControls() {
        return (
          <div className="pr-focus-ring" tabIndex={0} role="application">
            <button type="button" className="pr-target-min pr-focus-ring">
              Mappa
            </button>
            <button type="button" className="bg-[#267D73] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white">
              ×
            </button>
            <select className="focus:border-[var(--pr-accent-emerald)]" />
            <div className="ring-2 ring-[var(--pr-pokedex-gold)]/55">Evidenziato</div>
            <div className="ring-1 ring-[var(--pr-accent-crimson)]/50">Attivo</div>
          </div>
        );
      }
    `;

    expect(findProhibitedFocusStyleViolations(fixture, 'GoodFocusControls.tsx')).toEqual([]);
  });

  it('flags arbitrary hardcoded hex focus outlines (focus*:outline-[#...]) so controls inherit the global C40 focus ring', () => {
    const fixture = `
      export function BadHexFocusControls() {
        return (
          <div>
            <button type="button" className="pr-attr-bar focus-visible:outline-2 focus-visible:outline-[#F9EAC7]">
              Forza
            </button>
            <button type="button" className="bg-[var(--pr-surface)] focus-visible:outline-[#B82525]">
              Allenatore
            </button>
            <input className="focus:outline-[#123456]" />
            <div className="focus-within:outline-[#abcdef]/80" />
          </div>
        );
      }
    `;

    const violations = findProhibitedFocusStyleViolations(
      fixture,
      'BadHexFocusControls.tsx',
    );
    expect(violations.map((v) => v.rule)).toEqual([
      'hardcoded-hex-focus-outline',
      'hardcoded-hex-focus-outline',
      'hardcoded-hex-focus-outline',
      'hardcoded-hex-focus-outline',
    ]);
  });

  it('ensures no production .tsx file under src/ overrides focus indicators with outline-none or low-contrast colors', () => {
    const allViolations: ProhibitedFocusStyleViolation[] = [];
    for (const [relativePath, source] of Object.entries(tsxSources)) {
      if (relativePath.endsWith('.test.tsx')) continue;
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      allViolations.push(...findProhibitedFocusStyleViolations(source, normalizedPath));
    }

    expect(
      allViolations,
      allViolations
        .map((v) => `${v.file}:${v.line} [${v.rule}] -> ${v.snippet}`)
        .join('\n'),
    ).toEqual([]);
  });
});

describe('Static JSX tablist aria-controls guardrail (WCAG 2.2 SC 4.1.2)', () => {
  it('flags role="tab" elements whose aria-controls target is unmounted or rendered with a ternary ID', () => {
    const conditionalFixture = `
      export function BadConditionalTabs({ tab, prefix }: { tab: 'a' | 'b'; prefix: string }) {
        return (
          <div>
            <div role="tablist" aria-label="Sezioni">
              <button type="button" role="tab" aria-controls={\`\${prefix}-panel-a\`}>A</button>
              <button type="button" role="tab" aria-controls={\`\${prefix}-panel-b\`}>B</button>
            </div>
            {tab === 'a' && (
              <div role="tabpanel" id={\`\${prefix}-panel-a\`}>Contenuto A</div>
            )}
            {tab === 'b' && (
              <div role="tabpanel" id={\`\${prefix}-panel-b\`}>Contenuto B</div>
            )}
          </div>
        );
      }
    `;

    const ternaryPanelFixture = `
      export function BadTernaryPanel({ tab, panelA, panelB }: { tab: 'a' | 'b'; panelA: string; panelB: string }) {
        return (
          <div>
            <div role="tablist" aria-label="Sezioni">
              <button type="button" role="tab" aria-controls={panelA}>A</button>
              <button type="button" role="tab" aria-controls={panelB}>B</button>
            </div>
            <div role="tabpanel" id={tab === 'a' ? panelA : panelB}>Contenuto</div>
          </div>
        );
      }
    `;

    expect(findDanglingTabControlsViolations(conditionalFixture, 'BadConditionalTabs.tsx')).toHaveLength(2);
    expect(findDanglingTabControlsViolations(ternaryPanelFixture, 'BadTernaryPanel.tsx')).toHaveLength(2);
  });

  it('allows role="tab" elements paired with unconditionally rendered or hidden .map tabpanels', () => {
    const fixture = `
      export function GoodTabs({ activeTab, baseId }: { activeTab: 'a' | 'b'; baseId: string }) {
        const tabs = ['a', 'b'] as const;
        return (
          <div>
            <div role="tablist" aria-label="Sezioni">
              <button type="button" role="tab" aria-controls={\`\${baseId}-panel-a\`}>A</button>
              <button type="button" role="tab" aria-controls={\`\${baseId}-panel-b\`}>B</button>
            </div>
            <div role="tabpanel" id={\`\${baseId}-panel-\${activeTab}\`}>Attivo</div>
            {tabs
              .filter((t) => t !== activeTab)
              .map((t) => (
                <div key={t} role="tabpanel" id={\`\${baseId}-panel-\${t}\`} hidden />
              ))}
          </div>
        );
      }
    `;

    expect(findDanglingTabControlsViolations(fixture, 'GoodTabs.tsx')).toEqual([]);
  });

  it('ensures no production .tsx file under src/ leaves role="tab" aria-controls dangling', () => {
    const allViolations: DanglingTabControlsViolation[] = [];
    for (const [relativePath, source] of Object.entries(tsxSources)) {
      if (relativePath.endsWith('.test.tsx')) continue;
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      allViolations.push(...findDanglingTabControlsViolations(source, normalizedPath));
    }

    expect(
      allViolations,
      allViolations
        .map((v) => `${v.file}:${v.line} aria-controls=${v.ariaControls} -> ${v.snippet}`)
        .join('\n'),
    ).toEqual([]);
  });
});

describe('Static JSX labeled SVG / Lucide icon guardrail (WCAG 2.2 SC 1.1.1 / SC 4.1.2)', () => {
  it('flags <svg> and imported lucide-react icons that set aria-label or aria-labelledby without role="img"', () => {
    const fixture = `
      import { EyeOff, Shield as ShieldIcon } from 'lucide-react';

      export function BadSvgIcons() {
        return (
          <div>
            <EyeOff className="h-3 w-3" aria-label="Nascosto ai giocatori" />
            <ShieldIcon aria-labelledby="shield-title" />
            <svg viewBox="0 0 16 16" aria-label="Stemma" />
          </div>
        );
      }
    `;

    const violations = findUnroledLabeledSvgViolations(fixture, 'BadSvgIcons.tsx');
    expect(violations).toHaveLength(3);
    expect(violations.map((v) => v.tag)).toEqual(['EyeOff', 'ShieldIcon', 'svg']);
  });

  it('allows labeled <svg>/Lucide icons with role="img" and decorative aria-hidden icons', () => {
    const fixture = `
      import { EyeOff, Shield } from 'lucide-react';

      export function GoodSvgIcons() {
        return (
          <div>
            <EyeOff className="h-3 w-3" role="img" aria-label="Nascosto ai giocatori" />
            <Shield className="h-3 w-3" aria-hidden="true" />
            <svg viewBox="0 0 16 16" role="img" aria-label="Stemma" />
            <svg viewBox="0 0 16 16" aria-hidden="true" />
          </div>
        );
      }
    `;

    expect(findUnroledLabeledSvgViolations(fixture, 'GoodSvgIcons.tsx')).toEqual([]);
  });

  it('ensures no production .tsx file under src/ labels an <svg> or Lucide icon without role="img"', () => {
    const allViolations: UnroledLabeledSvgViolation[] = [];
    for (const [relativePath, source] of Object.entries(tsxSources)) {
      if (relativePath.endsWith('.test.tsx')) continue;
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      allViolations.push(...findUnroledLabeledSvgViolations(source, normalizedPath));
    }

    expect(
      allViolations,
      allViolations
        .map((v) => `${v.file}:${v.line} <${v.tag}> -> ${v.snippet}`)
        .join('\n'),
    ).toEqual([]);
  });
});

describe('Static JSX modal <dialog> onCancel guardrail (WCAG 2.2 SC 2.4.3 / F85)', () => {
  it('flags standard <dialog> elements with unconditional onCancel preventDefault()', () => {
    const fixture = `
      export function BadDialogs({ onClose, busy }: { onClose: () => void; busy: boolean }) {
        return (
          <>
            <dialog
              onCancel={(e) => {
                e.preventDefault();
                onClose();
              }}
            />
            <dialog onCancel={(e) => e?.preventDefault()} />
            <dialog
              onCancel={(e) => {
                e.preventDefault();
                if (!busy) onClose();
              }}
            />
          </>
        );
      }
    `;

    const violations = findUnconditionalDialogCancelPreventDefaultViolations(
      fixture,
      'BadDialogs.tsx',
    );
    expect(violations).toHaveLength(3);
  });

  it('permits role="alertdialog", busy-guarded onCancel handlers, and delegated useModalDialog handlers', () => {
    const fixture = `
      export function GoodDialogs({
        busy,
        handleCancel,
        onCancel,
      }: {
        busy: boolean;
        handleCancel: () => void;
        onCancel: () => void;
      }) {
        return (
          <>
            <dialog
              role="alertdialog"
              onCancel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!busy) onCancel();
              }}
            />
            <dialog
              onCancel={(e) => {
                if (busy) e.preventDefault();
              }}
            />
            <dialog onCancel={(e) => busy && e.preventDefault()} />
            <dialog onCancel={(e) => (busy ? e.preventDefault() : undefined)} />
            <dialog onCancel={handleCancel} />
          </>
        );
      }
    `;

    expect(
      findUnconditionalDialogCancelPreventDefaultViolations(
        fixture,
        'GoodDialogs.tsx',
      ),
    ).toEqual([]);
  });

  it('ensures no production .tsx file under src/ blocks native Escape on a standard <dialog> unconditionally', () => {
    const allViolations: UnconditionalDialogCancelViolation[] = [];
    for (const [relativePath, source] of Object.entries(tsxSources)) {
      if (relativePath.endsWith('.test.tsx')) continue;
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      allViolations.push(
        ...findUnconditionalDialogCancelPreventDefaultViolations(
          source,
          normalizedPath,
        ),
      );
    }

    expect(
      allViolations,
      allViolations.map((v) => `${v.file}:${v.line} -> ${v.snippet}`).join('\n'),
    ).toEqual([]);
  });
});

describe('Static modal dialog unification guardrail (useModalDialog / WCAG 2.2 SC 2.4.3)', () => {
  it('flags raw .showModal() calls outside src/components/ui/useModalDialog.ts', () => {
    const fixture = `
      export function openDialog(ref: { current: HTMLDialogElement | null }) {
        ref.current?.showModal();
        if (ref.current) {
          ref.current.showModal();
        }
      }
    `;

    expect(
      findRawShowModalViolations(fixture, 'src/components/BadModal.tsx'),
    ).toHaveLength(2);
    expect(
      findRawShowModalViolations(fixture, 'src/components/ui/useModalDialog.ts'),
    ).toEqual([]);
  });

  it('ignores .showModal() mentions inside comments', () => {
    const fixture = `
      // Uses useModalDialog instead of dialog.showModal()
      /* Never call ref.current.showModal() directly */
      export const ok = true;
    `;

    expect(
      findRawShowModalViolations(fixture, 'src/components/GoodModal.tsx'),
    ).toEqual([]);
  });

  it('ensures no production .ts or .tsx file under src/ calls .showModal() outside useModalDialog.ts', () => {
    const allViolations: RawShowModalViolation[] = [];
    const allSources: Array<[string, string]> = [
      ...Object.entries(tsSources),
      ...Object.entries(tsxSources),
    ];

    for (const [relativePath, source] of allSources) {
      if (
        relativePath.endsWith('.test.ts') ||
        relativePath.endsWith('.test.tsx') ||
        relativePath.endsWith('.d.ts')
      ) {
        continue;
      }
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      allViolations.push(...findRawShowModalViolations(source, normalizedPath));
    }

    expect(
      allViolations,
      allViolations.map((v) => `${v.file}:${v.line} -> ${v.snippet}`).join('\n'),
    ).toEqual([]);
  });

  it('flags non-native modal dialog divs (<div role="dialog" aria-modal="true">)', () => {
    const fixture = `
      export function BadCustomDialog() {
        return (
          <div role="dialog" aria-modal="true" aria-labelledby="t">
            <h2 id="t">Custom</h2>
          </div>
        );
      }
    `;

    const violations = findNonDialogModalDialogViolations(
      fixture,
      'src/components/BadCustomDialog.tsx',
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]?.tag).toBe('div');
  });

  it('permits native <dialog> elements', () => {
    const fixture = `
      export function GoodNativeDialog() {
        return (
          <dialog role="dialog" aria-labelledby="t">
            <h2 id="t">Native</h2>
          </dialog>
        );
      }
    `;

    expect(
      findNonDialogModalDialogViolations(
        fixture,
        'src/components/GoodNativeDialog.tsx',
      ),
    ).toEqual([]);
  });

  it('ensures no production .tsx file under src/ renders <div role="dialog" aria-modal="true">', () => {
    const allViolations: NonDialogModalDialogViolation[] = [];
    for (const [relativePath, source] of Object.entries(tsxSources)) {
      if (relativePath.endsWith('.test.tsx')) continue;
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      allViolations.push(
        ...findNonDialogModalDialogViolations(source, normalizedPath),
      );
    }

    expect(
      allViolations,
      allViolations
        .map((v) => `${v.file}:${v.line} <${v.tag}> -> ${v.snippet}`)
        .join('\n'),
    ).toEqual([]);
  });
});

describe('Static JSX file input accessibility guardrail (WCAG 2.2 SC 2.1.1 / SC 2.4.7 / SC 2.4.11)', () => {
  it('flags <label>-wrapped hidden file inputs and sr-only file inputs', () => {
    const fixture = `
      export function BadFileInputs({ onChange }: { onChange: () => void }) {
        return (
          <div>
            <label className="pr-btn-secondary cursor-pointer">
              <span>Importa</span>
              <input type="file" accept=".json" className="hidden" onChange={onChange} />
            </label>
            <input
              type="file"
              accept="application/json"
              className="sr-only"
              onChange={onChange}
            />
            <input
              type={'file'}
              className={\`sr-only pointer-events-none\`}
              onChange={onChange}
            />
          </div>
        );
      }
    `;

    const violations = findInaccessibleFileInputViolations(
      fixture,
      'src/components/BadFileInputs.tsx',
    );
    expect(violations.map((v) => v.rule)).toEqual([
      'sr-only-file-input',
      'sr-only-file-input',
      'label-wrapped-hidden-file-input',
    ]);
  });

  it('permits FileUploadButton and hidden programmatic file inputs outside <label>', () => {
    const fixture = `
      export function GoodFileInputs({ onChange }: { onChange: () => void }) {
        return (
          <div>
            <button type="button">Carica</button>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
              onChange={onChange}
            />
            <label>
              <span>File visibile</span>
              <input type="file" onChange={onChange} />
            </label>
          </div>
        );
      }
    `;

    expect(
      findInaccessibleFileInputViolations(
        fixture,
        'src/components/GoodFileInputs.tsx',
      ),
    ).toEqual([]);
  });

  it('ensures no production .tsx file under src/ wraps a hidden file input in <label> or uses sr-only on type="file"', () => {
    const allViolations: InaccessibleFileInputViolation[] = [];
    for (const [relativePath, source] of Object.entries(tsxSources)) {
      if (relativePath.endsWith('.test.tsx')) continue;
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      allViolations.push(
        ...findInaccessibleFileInputViolations(source, normalizedPath),
      );
    }

    expect(
      allViolations,
      allViolations
        .map((v) => `${v.file}:${v.line} [${v.rule}] -> ${v.snippet}`)
        .join('\n'),
    ).toEqual([]);
  });
});

describe('Static JSX modal dialog trigger & inline disclosure guardrail (WCAG 2.2 SC 4.1.2)', () => {
  it('flags modal triggers that combine aria-haspopup="dialog" with aria-expanded', () => {
    const fixture = `
      export function BadDialogTriggers({ open }: { open: boolean }) {
        return (
          <div>
            <button type="button" aria-haspopup="dialog" aria-expanded={open}>
              Modifica campo
            </button>
            <button type="button" aria-haspopup={'dialog'} aria-expanded={false}>
              Altro dialog
            </button>
          </div>
        );
      }
    `;

    const violations = findDialogTriggerWithExpandedViolations(
      fixture,
      'src/components/BadDialogTriggers.tsx',
    );
    expect(violations).toHaveLength(2);
    expect(violations[0]?.tag).toBe('button');
  });

  it('permits modal triggers with aria-haspopup="dialog" and without aria-expanded', () => {
    const fixture = `
      export function GoodDialogTriggers({ menuOpen }: { menuOpen: boolean }) {
        return (
          <div>
            <button type="button" aria-haspopup="dialog">
              Modifica campo
            </button>
            <button type="button" aria-haspopup="menu" aria-expanded={menuOpen}>
              Menu
            </button>
          </div>
        );
      }
    `;

    expect(
      findDialogTriggerWithExpandedViolations(
        fixture,
        'src/components/GoodDialogTriggers.tsx',
      ),
    ).toEqual([]);
  });

  it('ensures no production .tsx file under src/ combines aria-haspopup="dialog" with aria-expanded', () => {
    const allViolations: DialogTriggerExpandedViolation[] = [];
    for (const [relativePath, source] of Object.entries(tsxSources)) {
      if (relativePath.endsWith('.test.tsx')) continue;
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      allViolations.push(
        ...findDialogTriggerWithExpandedViolations(source, normalizedPath),
      );
    }

    expect(
      allViolations,
      allViolations
        .map((v) => `${v.file}:${v.line} <${v.tag}> -> ${v.snippet}`)
        .join('\n'),
    ).toEqual([]);
  });

  it('flags inline disclosure buttons that set aria-expanded without aria-controls', () => {
    const fixture = `
      export function BadDisclosures({ open }: { open: boolean }) {
        return (
          <div>
            <button type="button" aria-expanded={open}>
              Mostra dettagli
            </button>
            <button type="button" aria-expanded={open ? true : false}>
              Sostituisci mossa
            </button>
          </div>
        );
      }
    `;

    const violations = findDisclosureMissingAriaControlsViolations(
      fixture,
      'src/components/BadDisclosures.tsx',
    );
    expect(violations).toHaveLength(2);
  });

  it('permits inline disclosure buttons that pair aria-expanded with conditional aria-controls', () => {
    const fixture = `
      export function GoodDisclosures({ open }: { open: boolean }) {
        return (
          <div>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={open ? 'details-panel' : undefined}
            >
              Mostra dettagli
            </button>
            <button type="button" aria-haspopup="menu" aria-expanded={open}>
              Azioni
            </button>
          </div>
        );
      }
    `;

    expect(
      findDisclosureMissingAriaControlsViolations(
        fixture,
        'src/components/GoodDisclosures.tsx',
      ),
    ).toEqual([]);
  });

  it('ensures no new or remediated production .tsx file under src/ sets aria-expanded on an inline disclosure without aria-controls', () => {
    const unallowedViolations: DisclosureMissingControlsViolation[] = [];
    for (const [relativePath, source] of Object.entries(tsxSources)) {
      if (relativePath.endsWith('.test.tsx')) continue;
      const normalizedPath = relativePath.replace(/^\.\.\//, 'src/');
      const violations = findDisclosureMissingAriaControlsViolations(
        source,
        normalizedPath,
      );
      const allowedCap =
        LEGACY_DISCLOSURE_MISSING_CONTROLS_CAP[normalizedPath] ?? 0;
      if (violations.length > allowedCap) {
        unallowedViolations.push(...violations.slice(allowedCap));
      }
    }

    expect(
      unallowedViolations,
      unallowedViolations
        .map((v) => `${v.file}:${v.line} -> ${v.snippet}`)
        .join('\n'),
    ).toEqual([]);
  });
});
