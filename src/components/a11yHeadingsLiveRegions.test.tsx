import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import appSource from '../App.tsx?raw';
import evolutionModalSource from './team/EvolutionModal.tsx?raw';
import manageMovesModalSource from './team/ManageMovesModal.tsx?raw';
import mapSidebarSource from './map/MapSidebar.tsx?raw';
import masterItemRestDialogSource from './MasterItemRestDialog.tsx?raw';
import masterPlayerInspectorSource from './MasterPlayerInspectorDialog.tsx?raw';
import masterStickyHeaderSource from './master/MasterStickyHeader.tsx?raw';
import playerArenaViewSource from './PlayerArenaView.tsx?raw';
import playerSummarySheetSource from './PlayerSummarySheet.tsx?raw';
import pokedexDialogSource from './PokedexDialog.tsx?raw';
import statusMessageSource from './ui/StatusMessage.tsx?raw';

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
  const bound = Object.assign(
    <T,>(selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => T) => {
      const state = actual.useGameStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useGameStore,
  );
  return { ...actual, useGameStore: bound };
});

vi.mock('../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useRoomStore')>();
  const bound = Object.assign(
    <T,>(selector?: (state: ReturnType<typeof actual.useRoomStore.getState>) => T) => {
      const state = actual.useRoomStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useRoomStore,
  );
  return { ...actual, useRoomStore: bound };
});

import { ArenaIdleScreen } from './arena/ArenaIdleScreen';
import { ContestView } from './ContestView';
import { MapTab } from './MapTab';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { ContestState } from '../types';

/**
 * Extracts heading levels (`1`–`6`) in document order from rendered HTML.
 */
function extractHeadingLevels(html: string): number[] {
  const levels: number[] = [];
  const regex = /<h([1-6])(?:\s[^>]*)?>/gi;
  let match: RegExpExecArray | null = regex.exec(html);
  while (match) {
    levels.push(Number(match[1]));
    match = regex.exec(html);
  }
  return levels;
}

/**
 * Verifies WCAG 2.2 SC 1.3.1 heading hierarchy: starts at h1, has exactly one h1,
 * and never skips heading levels downwards (e.g. h1 -> h3).
 */
function expectValidHeadingOutline(html: string) {
  const levels = extractHeadingLevels(html);
  expect(levels.length).toBeGreaterThan(0);
  expect(levels[0]).toBe(1);
  expect(levels.filter((level) => level === 1)).toHaveLength(1);
  for (let i = 1; i < levels.length; i += 1) {
    expect(levels[i]).toBeLessThanOrEqual(levels[i - 1] + 1);
  }
}

const initialGameState = useGameStore.getState();
const initialRoomState = useRoomStore.getState();

afterEach(() => {
  useGameStore.setState(initialGameState, true);
  useRoomStore.setState(initialRoomState, true);
});

describe('WCAG 2.2 SC 1.3.1 — View h1 headings and outline', () => {
  it('ArenaIdleScreen promotes idle title to h1 for live player view without h2', () => {
    const html = renderToStaticMarkup(
      <ArenaIdleScreen
        isLive={true}
        isMaster={false}
        onStartBattle={vi.fn()}
      />,
    );

    expect(html).toContain('<h1');
    expect(html).toContain('Nessuna battaglia in corso</h1>');
    expectValidHeadingOutline(html);
  });

  it('ArenaIdleScreen promotes idle title to h1 for master/local quick-start view without h2', () => {
    const html = renderToStaticMarkup(
      <ArenaIdleScreen
        isLive={false}
        isMaster={true}
        onStartBattle={vi.fn()}
      />,
    );

    expect(html).toContain('<h1');
    expect(html).toContain('Nessuna battaglia in corso</h1>');
    expectValidHeadingOutline(html);
  });

  it('MapTab renders a visually hidden h1 ("Mappa Interattiva") above MapCanvas h2 and MapSidebar h3', () => {
    const html = renderToStaticMarkup(<MapTab data={null} />);

    expect(html).toContain('<h1 class="sr-only">Mappa Interattiva</h1>');
    expectValidHeadingOutline(html);
  });

  it('ContestView renders sr-only h1 ("Gare Pokémon") in live non-manager empty state', () => {
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'TEST01',
      role: 'player',
      playerId: 'p1',
      roomDoc: {
        activeContest: null,
        players: {},
        wildRoster: [],
        npcRoster: [],
      } as never,
    });

    const html = renderToStaticMarkup(<ContestView data={null} />);

    expect(html).toContain('<h1 class="sr-only">Gare Pokémon</h1>');
    expect(html).toContain('Nessuna Gara Pokémon in corso');
    expectValidHeadingOutline(html);
  });

  it('ContestView renders sr-only h1 ("Gare Pokémon") in manager setup state', () => {
    const html = renderToStaticMarkup(<ContestView data={null} />);

    expect(html).toContain('<h1 class="sr-only">Gare Pokémon</h1>');
    expect(html).toContain('Configura Nuova Gara');
    expectValidHeadingOutline(html);
  });

  it('ContestView renders sr-only h1 ("Gare Pokémon") in active contest state', () => {
    const activeContest: ContestState = {
      id: 'contest-1',
      title: 'Coppa Fiocco di Cuoripoli',
      category: 'beauty',
      rank: 'starter',
      phase: 'introduction',
      currentRound: 1,
      maxRounds: 3,
      crowdHype: 0,
      activeTurnIndex: 0,
      participants: [
        {
          id: 'part-1',
          refId: 'pk-1',
          name: 'Milotic',
          speciesId: 'milotic',
          ownerName: 'Lucinda',
          socialStats: { cool: 2, beauty: 4, cute: 2, clever: 2, tough: 1 },
          performSkill: 2,
          introScore: 0,
          introCompleted: false,
          appealScore: 0,
          totalScore: 0,
        },
      ],
      appeals: [],
      ribbonAwarded: false,
      updatedAt: 1000,
    };

    useGameStore.setState({ activeContest });

    const html = renderToStaticMarkup(<ContestView data={null} />);

    expect(html).toContain('<h1 class="sr-only">Gare Pokémon</h1>');
    expect(html).toContain('Coppa Fiocco di Cuoripoli');
    expectValidHeadingOutline(html);
  });

  it('PlayerArenaView declares sr-only h1 (localized playerArena.title) at its root above h2 and h3 headings', () => {
    expect(playerArenaViewSource).toContain(
      "<h1 className=\"sr-only\">{t('playerArena.title')}</h1>",
    );
    const h1Index = playerArenaViewSource.indexOf(
      "<h1 className=\"sr-only\">{t('playerArena.title')}</h1>",
    );
    const firstH2Index = playerArenaViewSource.indexOf('<h2');
    const firstH3Index = playerArenaViewSource.indexOf('<h3');
    expect(h1Index).toBeGreaterThan(-1);
    expect(firstH2Index).toBeGreaterThan(h1Index);
    expect(firstH3Index).toBeGreaterThan(firstH2Index);
  });
});

describe('WCAG 2.2 SC 4.1.3 — ARIA live-region roles in App.tsx', () => {
  it('ViewFallback exposes role="status" and aria-live="polite"', () => {
    const viewFallbackMatch = appSource.match(
      /function ViewFallback\(\)\s*\{[\s\S]*?\n\}/,
    );
    expect(viewFallbackMatch).not.toBeNull();
    const block = viewFallbackMatch![0];
    expect(block).toContain('role="status"');
    expect(block).toContain('aria-live="polite"');
    expect(block).toContain('Caricamento vista...');
  });

  it('initial database loader exposes role="status" and aria-live="polite"', () => {
    const loaderMatch = appSource.match(
      /\{effectiveUiRole !== null && !data && \(loading \|\| !error\) && \([\s\S]*?Caricamento dati ufficiali Pokérole 3\.0\.\.\.[\s\S]*?\)\}/,
    );
    expect(loaderMatch).not.toBeNull();
    const block = loaderMatch![0];
    expect(block).toContain('role="status"');
    expect(block).toContain('aria-live="polite"');
  });

  it('MasterItemRestDialog wraps both feedbackMsg slots in persistently mounted role="alert" containers', () => {
    const alertWrapperMatches = [
      ...masterItemRestDialogSource.matchAll(
        /<div\s+role="alert"[^>]*>\s*\{feedbackMsg && \(/g,
      ),
    ];
    expect(alertWrapperMatches).toHaveLength(2);
  });
});

/**
 * Finds `<button>` elements nested inside `role="alert"`, `role="status"`,
 * or `<output>` live-region containers in JSX source code.
 */
function findButtonsInsideLiveRegions(source: string): string[] {
  const violations: string[] = [];
  const openTagRegex =
    /<(div|p|span|section|aside|article|output)\b([^>]*)>/g;
  let match: RegExpExecArray | null;

  while ((match = openTagRegex.exec(source)) !== null) {
    const tag = match[1];
    const attrs = match[2];
    if (attrs.trimEnd().endsWith('/')) continue;

    const isLiveRegion =
      tag === 'output' ||
      /\brole=(?:"(?:alert|status)"|'(?:alert|status)'|\{[^}]*(?:alert|status)[^}]*\})/.test(
        attrs,
      );
    if (!isLiveRegion) continue;

    const bodyStart = match.index + match[0].length;
    const nestedTagRegex = new RegExp(`<(\\/?)${tag}\\b([^>]*)>`, 'g');
    nestedTagRegex.lastIndex = bodyStart;
    let depth = 1;
    let bodyEnd = source.length;
    let nestedMatch: RegExpExecArray | null;

    while ((nestedMatch = nestedTagRegex.exec(source)) !== null) {
      if (nestedMatch[2].trimEnd().endsWith('/')) continue;
      if (nestedMatch[1] === '/') {
        depth -= 1;
      } else {
        depth += 1;
      }
      if (depth === 0) {
        bodyEnd = nestedMatch.index;
        break;
      }
    }

    const body = source.slice(bodyStart, bodyEnd);
    if (/<button\b/.test(body)) {
      const lineNumber = source.slice(0, match.index).split('\n').length;
      violations.push(`line ${lineNumber}: <button> nested inside <${tag}> live region`);
    }
  }

  return violations;
}

/**
 * Finds unroled dynamic error `<p>` elements (e.g. `{someError && (<p ...` or
 * `<p>{someError}</p>`) that bypass `StatusMessage` or explicit live-region roles.
 */
function findUnroledDynamicErrorParagraphs(source: string): string[] {
  const violations: string[] = [];
  const conditionalErrorParagraphRegex =
    /\{[^{}]*(?<!!)\b[a-zA-Z0-9_]*Error\b[^{}]*&&\s*\(\s*<p\b([^>]*)>/g;
  let match: RegExpExecArray | null;

  while ((match = conditionalErrorParagraphRegex.exec(source)) !== null) {
    const attrs = match[1];
    if (!/\brole="alert"|\baria-live=/.test(attrs)) {
      const lineNumber = source.slice(0, match.index).split('\n').length;
      violations.push(`line ${lineNumber}: conditional error <p> without live-region role`);
    }
  }

  const directErrorParagraphRegex =
    /<p\b([^>]*)>\s*\{[a-zA-Z0-9_]*Error(?:\.message)?\}\s*<\/p>/g;
  while ((match = directErrorParagraphRegex.exec(source)) !== null) {
    const attrs = match[1];
    if (!/\brole="alert"|\baria-live=/.test(attrs)) {
      const lineNumber = source.slice(0, match.index).split('\n').length;
      violations.push(`line ${lineNumber}: plain error <p> without live-region role`);
    }
  }

  return violations;
}

describe('WCAG 2.2 SC 4.1.3 — StatusMessage migration static guardrails', () => {
  const migratedComponents: Array<{ name: string; source: string }> = [
    { name: 'StatusMessage.tsx', source: statusMessageSource },
    { name: 'MapSidebar.tsx', source: mapSidebarSource },
    { name: 'PokedexDialog.tsx', source: pokedexDialogSource },
    { name: 'EvolutionModal.tsx', source: evolutionModalSource },
    { name: 'PlayerSummarySheet.tsx', source: playerSummarySheetSource },
    { name: 'ManageMovesModal.tsx', source: manageMovesModalSource },
    {
      name: 'MasterPlayerInspectorDialog.tsx',
      source: masterPlayerInspectorSource,
    },
    { name: 'MasterStickyHeader.tsx', source: masterStickyHeaderSource },
  ];

  it('rejects <button> elements nested inside role="alert", role="status", or <output> containers', () => {
    expect(
      findButtonsInsideLiveRegions(
        '<div role="alert"><span>Errore</span><button type="button">Chiudi</button></div>',
      ),
    ).toHaveLength(1);
    expect(
      findButtonsInsideLiveRegions(
        '<output aria-live="polite"><span>Avviso</span><button type="button">OK</button></output>',
      ),
    ).toHaveLength(1);

    for (const component of migratedComponents) {
      expect(
        findButtonsInsideLiveRegions(component.source),
        `${component.name} must not nest <button> inside live regions`,
      ).toEqual([]);
    }
  });

  it('rejects unroled dynamic error <p> elements across all migrated components', () => {
    expect(
      findUnroledDynamicErrorParagraphs(
        '{avatarError && (<p className="text-red-500">{avatarError.message}</p>)}',
      ).length,
    ).toBeGreaterThan(0);
    expect(
      findUnroledDynamicErrorParagraphs('<p>{detailsError}</p>'),
    ).toHaveLength(1);

    for (const component of migratedComponents) {
      expect(
        findUnroledDynamicErrorParagraphs(component.source),
        `${component.name} must not render unroled dynamic error <p> elements`,
      ).toEqual([]);
    }
  });
});
