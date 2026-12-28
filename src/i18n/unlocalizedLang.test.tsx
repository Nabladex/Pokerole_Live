import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameData } from '../hooks/useGameData';
import type { TypeChart } from '../types';
import {
  getItalianFallbackLangProps,
  resetLanguageStoreForTests,
  setLanguage,
  useItalianFallbackLangProps,
} from './index';

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => T,
    ) => {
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
    <T,>(
      selector?: (state: ReturnType<typeof actual.useRoomStore.getState>) => T,
    ) => {
      const state = actual.useRoomStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useRoomStore,
  );
  return { ...actual, useRoomStore: bound };
});

import { ArenaTab } from '../components/ArenaTab';
import { MapTab } from '../components/MapTab';
import { SkillCheckDialog } from '../components/SkillCheckDialog';
import { SpeciesPicker } from '../components/SpeciesPicker';
import { TeamTab } from '../components/TeamTab';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';

const MINIMAL_GAME_DATA: GameData = {
  pokedex: [],
  speciesMap: {},
  moves: [],
  movesMap: {},
  typeChart: {} as TypeChart,
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
};

const initialGameState = useGameStore.getState();

function extractRootOpenTag(html: string): string {
  const withoutPreloads = html.replace(/^(?:<link\b[^>]*\/?>)+/i, '');
  const match = withoutPreloads.match(/^<[a-z]+[^>]*>/i);
  return match ? match[0] : '';
}

function ProbeComponent() {
  const langProps = useItalianFallbackLangProps();
  return <div {...langProps}>Contenuto italiano</div>;
}

describe('Italian fallback lang helper and hook', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    useGameStore.setState(initialGameState, true);
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: 'player-1',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
    });
  });

  afterEach(() => {
    resetLanguageStoreForTests();
  });

  describe('getItalianFallbackLangProps', () => {
    it('returns { lang: "it" } when active locale is "en"', () => {
      expect(getItalianFallbackLangProps('en')).toEqual({ lang: 'it' });
    });

    it('returns { lang: undefined } when active locale is "it"', () => {
      expect(getItalianFallbackLangProps('it')).toEqual({ lang: undefined });
    });
  });

  describe('useItalianFallbackLangProps', () => {
    it('emits lang="it" when setLanguage("en") is active and omits lang when setLanguage("it") is active', () => {
      setLanguage('en');
      const enHtml = renderToStaticMarkup(createElement(ProbeComponent));
      expect(extractRootOpenTag(enHtml)).toContain('lang="it"');

      setLanguage('it');
      const itHtml = renderToStaticMarkup(createElement(ProbeComponent));
      expect(extractRootOpenTag(itHtml)).not.toMatch(/\blang=/);
    });
  });

  describe('unlocalized component root containers', () => {
    const cases: Array<{
      name: string;
      expectedTag: string;
      setup?: () => void;
      render: () => string;
    }> = [
      {
        name: 'ArenaTab (idle branch)',
        expectedTag: 'div',
        render: () =>
          renderToStaticMarkup(
            createElement(ArenaTab, { data: MINIMAL_GAME_DATA }),
          ),
      },
      {
        name: 'ArenaTab (active battle wrapper + Suspense fallback)',
        expectedTag: 'div',
        setup: () => {
          useGameStore.setState({
            arena: {
              ...useGameStore.getState().arena,
              battleStatus: 'active',
            },
          });
        },
        render: () =>
          renderToStaticMarkup(
            createElement(ArenaTab, { data: MINIMAL_GAME_DATA }),
          ),
      },
      {
        name: 'MapTab',
        expectedTag: 'div',
        render: () =>
          renderToStaticMarkup(createElement(MapTab, { data: null })),
      },
      {
        name: 'SkillCheckDialog',
        expectedTag: 'dialog',
        render: () =>
          renderToStaticMarkup(
            createElement(SkillCheckDialog, {
              open: true,
              onClose: () => {},
              data: null,
            }),
          ),
      },
      {
        name: 'SpeciesPicker',
        expectedTag: 'div',
        render: () =>
          renderToStaticMarkup(
            createElement(SpeciesPicker, {
              pokedex: [],
              typeChart: {} as TypeChart,
              selectedSpeciesId: '',
              onSelect: () => {},
              idPrefix: 'test-species',
            }),
          ),
      },
    ];

    for (const testCase of cases) {
      it(`${testCase.name} emits lang="it" in "en" and omits lang in "it"`, () => {
        testCase.setup?.();

        setLanguage('en');
        const enHtml = testCase.render();
        const enRoot = extractRootOpenTag(enHtml);
        expect(enRoot).toMatch(new RegExp(`^<${testCase.expectedTag}\\b`));
        expect(enRoot).toContain('lang="it"');

        setLanguage('it');
        const itHtml = testCase.render();
        const itRoot = extractRootOpenTag(itHtml);
        expect(itRoot).toMatch(new RegExp(`^<${testCase.expectedTag}\\b`));
        expect(itRoot).not.toMatch(/\blang=/);
      });
    }

    it('TeamTab omits lang on its localized root and scopes lang="it" to unmigrated sub-tabs in "en"', () => {
      setLanguage('en');
      const enHtml = renderToStaticMarkup(
        createElement(TeamTab, { data: MINIMAL_GAME_DATA }),
      );
      expect(extractRootOpenTag(enHtml)).not.toMatch(/\blang=/);
      expect(enHtml).toContain('<div lang="it" class="space-y-6">');

      setLanguage('it');
      const itHtml = renderToStaticMarkup(
        createElement(TeamTab, { data: MINIMAL_GAME_DATA }),
      );
      expect(extractRootOpenTag(itHtml)).not.toMatch(/\blang=/);
      expect(itHtml).not.toContain('lang="it"');
    });

    it('ArenaTab loading Suspense fallback <output> emits lang="it" in "en" and omits lang in "it"', () => {
      useGameStore.setState({
        arena: {
          ...useGameStore.getState().arena,
          battleStatus: 'active',
        },
      });

      setLanguage('en');
      const enHtml = renderToStaticMarkup(
        createElement(ArenaTab, { data: MINIMAL_GAME_DATA }),
      );
      const enOutput = enHtml.match(/<output\b[^>]*>/)?.[0] ?? '';
      expect(enOutput).toContain('lang="it"');

      setLanguage('it');
      const itHtml = renderToStaticMarkup(
        createElement(ArenaTab, { data: MINIMAL_GAME_DATA }),
      );
      const itOutput = itHtml.match(/<output\b[^>]*>/)?.[0] ?? '';
      expect(itOutput).toMatch(/^<output\b/);
      expect(itOutput).not.toMatch(/\blang=/);
    });
  });
});
