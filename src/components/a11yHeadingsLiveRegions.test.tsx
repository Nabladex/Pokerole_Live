import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import appSource from '../App.tsx?raw';
import masterItemRestDialogSource from './MasterItemRestDialog.tsx?raw';
import playerArenaViewSource from './PlayerArenaView.tsx?raw';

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

  it('PlayerArenaView declares sr-only h1 ("Arena di Battaglia") at its root above h2 and h3 headings', () => {
    expect(playerArenaViewSource).toContain(
      '<h1 className="sr-only">Arena di Battaglia</h1>',
    );
    const h1Index = playerArenaViewSource.indexOf(
      '<h1 className="sr-only">Arena di Battaglia</h1>',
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
