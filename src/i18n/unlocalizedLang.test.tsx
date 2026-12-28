import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameData } from '../hooks/useGameData';
import type { TypeChart } from '../types';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useSyncExternalStore: <T,>(
      subscribe: (onStoreChange: () => void) => () => void,
      getSnapshot: () => T,
    ) => actual.useSyncExternalStore(subscribe, getSnapshot, getSnapshot),
  };
});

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
import { MasterTab } from '../components/MasterTab';
import { ShopBagDialog } from '../components/ShopBagDialog';
import { SkillCheckDialog } from '../components/SkillCheckDialog';
import { SpeciesPicker } from '../components/SpeciesPicker';
import { TeamTab } from '../components/TeamTab';
import { ThemeSwitch } from '../components/ThemeSwitch';
import { AddPokemonModal } from '../components/team/AddPokemonModal';
import type { TeamTabCtx } from '../components/team/useTeamTabController';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import { enMessages } from './en';
import {
  getItalianFallbackLangProps,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
  useItalianFallbackLangProps,
} from './index';
import {
  getLocalizedSubtreeLangProps,
  useLocalizedSubtreeLangProps,
} from './unlocalizedLang';

const COMPONENT_SOURCES = import.meta.glob('../components/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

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

function FallbackProbeComponent() {
  const langProps = useItalianFallbackLangProps();
  return <div {...langProps}>Contenuto italiano</div>;
}

function ResetProbeComponent() {
  const langProps = useLocalizedSubtreeLangProps();
  return <dialog {...langProps}>Localized English content</dialog>;
}

function createMinimalAddModalCtx(): TeamTabCtx {
  return {
    addDialogRef: { current: null },
    addTitleId: 'test-add-pokemon-title',
    handleAddDialogCancel: () => {},
    handleAddDialogClose: () => {},
    handleCreatePokemon: () => {},
    newAbilityId: '',
    newNickname: '',
    newRank: 'starter',
    newSpeciesId: '',
    requestCloseAddModal: () => {},
    setAddModalOpen: () => {},
    setNewAbilityId: () => {},
    setNewNickname: () => {},
    setNewRank: () => {},
    setNewSpeciesId: () => {},
  } as unknown as TeamTabCtx;
}

describe('i18n language boundary helpers and component contracts', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    setEnMessagesForTests(enMessages);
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
    resetEnMessagesForTests();
  });

  describe('getItalianFallbackLangProps / useItalianFallbackLangProps', () => {
    it('returns { lang: "it" } in "en" and { lang: undefined } in "it"', () => {
      expect(getItalianFallbackLangProps('en')).toEqual({ lang: 'it' });
      expect(getItalianFallbackLangProps('it')).toEqual({ lang: undefined });
    });

    it('emits lang="it" when setLanguage("en") is active and omits lang when setLanguage("it") is active', () => {
      setLanguage('en');
      const enHtml = renderToStaticMarkup(createElement(FallbackProbeComponent));
      expect(extractRootOpenTag(enHtml)).toContain('lang="it"');

      setLanguage('it');
      const itHtml = renderToStaticMarkup(createElement(FallbackProbeComponent));
      expect(extractRootOpenTag(itHtml)).not.toMatch(/\blang=/);
    });
  });

  describe('getLocalizedSubtreeLangProps / useLocalizedSubtreeLangProps', () => {
    it('returns { lang: "en" } in "en" and { lang: undefined } in "it"', () => {
      expect(getLocalizedSubtreeLangProps('en')).toEqual({ lang: 'en' });
      expect(getLocalizedSubtreeLangProps('it')).toEqual({ lang: undefined });
    });

    it('emits lang="en" when setLanguage("en") is active and omits lang when setLanguage("it") is active', () => {
      setLanguage('en');
      const enHtml = renderToStaticMarkup(createElement(ResetProbeComponent));
      expect(extractRootOpenTag(enHtml)).toContain('lang="en"');

      setLanguage('it');
      const itHtml = renderToStaticMarkup(createElement(ResetProbeComponent));
      expect(extractRootOpenTag(itHtml)).not.toMatch(/\blang=/);
    });
  });

  describe('localized component boundaries (must NOT emit lang="it")', () => {
    const localizedCases: Array<{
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
      {
        name: 'ShopBagDialog',
        expectedTag: 'dialog',
        render: () =>
          renderToStaticMarkup(
            createElement(ShopBagDialog, {
              open: true,
              onClose: () => {},
              data: MINIMAL_GAME_DATA,
            }),
          ),
      },
    ];

    for (const testCase of localizedCases) {
      it(`${testCase.name} does not expose lang="it" in "en" and omits lang in "it"`, () => {
        testCase.setup?.();

        setLanguage('en');
        const enHtml = testCase.render();
        const enRoot = extractRootOpenTag(enHtml);
        expect(enRoot).toMatch(new RegExp(`^<${testCase.expectedTag}\\b`));
        expect(enRoot).not.toContain('lang="it"');

        setLanguage('it');
        const itHtml = testCase.render();
        const itRoot = extractRootOpenTag(itHtml);
        expect(itRoot).toMatch(new RegExp(`^<${testCase.expectedTag}\\b`));
        expect(itRoot).not.toMatch(/\blang=/);
      });
    }

    it('ArenaTab loading Suspense fallback <output> does not emit lang="it" in "en" or "it"', () => {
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
      expect(enOutput).toMatch(/^<output\b/);
      expect(enOutput).not.toContain('lang="it"');

      setLanguage('it');
      const itHtml = renderToStaticMarkup(
        createElement(ArenaTab, { data: MINIMAL_GAME_DATA }),
      );
      const itOutput = itHtml.match(/<output\b[^>]*>/)?.[0] ?? '';
      expect(itOutput).toMatch(/^<output\b/);
      expect(itOutput).not.toMatch(/\blang=/);
    });

    it('ThemeSwitch localizes aria-label and title in "en" and "it" without lang="it"', () => {
      setLanguage('en');
      const enHtml = renderToStaticMarkup(createElement(ThemeSwitch));
      expect(enHtml).toContain('role="switch"');
      expect(enHtml).toContain(
        'aria-label="Switch between Light Mode and Dark Mode"',
      );
      expect(enHtml).toContain(
        'title="Active theme: Light Mode (click for Dark Mode)"',
      );
      expect(enHtml).not.toContain('lang="it"');

      setLanguage('it');
      const itHtml = renderToStaticMarkup(createElement(ThemeSwitch));
      expect(itHtml).toContain('role="switch"');
      expect(itHtml).toContain('aria-label="Cambia tra Light Mode e Dark Mode"');
      expect(itHtml).toContain(
        'title="Tema attivo: Light Mode (clicca per Dark Mode)"',
      );
      expect(itHtml).not.toMatch(/\blang=/);
    });

    it('AddPokemonModal resets its <dialog> language boundary to lang="en" in "en" and omits lang in "it"', () => {
      const ctx = createMinimalAddModalCtx();

      setLanguage('en');
      const enHtml = renderToStaticMarkup(
        createElement(AddPokemonModal, { ctx, data: MINIMAL_GAME_DATA }),
      );
      const enDialog = extractRootOpenTag(enHtml);
      expect(enDialog).toMatch(/^<dialog\b/);
      expect(enDialog).toContain('lang="en"');
      expect(enHtml).not.toContain('lang="it"');

      setLanguage('it');
      const itHtml = renderToStaticMarkup(
        createElement(AddPokemonModal, { ctx, data: MINIMAL_GAME_DATA }),
      );
      const itDialog = extractRootOpenTag(itHtml);
      expect(itDialog).toMatch(/^<dialog\b/);
      expect(itDialog).not.toMatch(/\blang=/);
    });
  });

  describe('unlocalized component containers (emit lang="it" in "en", omit lang in "it")', () => {
    it('MapTab emits lang="it" in "en" and omits lang in "it"', () => {
      setLanguage('en');
      const enRoot = extractRootOpenTag(
        renderToStaticMarkup(createElement(MapTab, { data: null })),
      );
      expect(enRoot).toMatch(/^<div\b/);
      expect(enRoot).toContain('lang="it"');

      setLanguage('it');
      const itRoot = extractRootOpenTag(
        renderToStaticMarkup(createElement(MapTab, { data: null })),
      );
      expect(itRoot).toMatch(/^<div\b/);
      expect(itRoot).not.toMatch(/\blang=/);
    });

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

    it('MasterTab omits lang on its localized root and emits lang="it" on active unlocalized subpanel TabPanels in "en"', () => {
      setLanguage('en');
      const enHtml = renderToStaticMarkup(
        createElement(MasterTab, { data: MINIMAL_GAME_DATA }),
      );
      expect(extractRootOpenTag(enHtml)).not.toMatch(/\blang=/);
      expect(enHtml).toMatch(
        /<div role="tabpanel"[^>]*lang="it"[^>]*>/,
      );

      setLanguage('it');
      const itHtml = renderToStaticMarkup(
        createElement(MasterTab, { data: MINIMAL_GAME_DATA }),
      );
      expect(extractRootOpenTag(itHtml)).not.toMatch(/\blang=/);
      expect(itHtml).not.toContain('lang="it"');
    });

    it('MasterTab scopes italianFallbackLangProps strictly to the 11 unlocalized subpanel TabPanels and omits it from localized Players panels', () => {
      const masterTabSource = COMPONENT_SOURCES['../components/MasterTab.tsx'];
      expect(masterTabSource).toBeDefined();

      const tabPanelOpenTags =
        masterTabSource.match(/<TabPanel\b[\s\S]*?>/g) ?? [];
      expect(tabPanelOpenTags).toHaveLength(14);

      const withFallback = tabPanelOpenTags.filter((tag) =>
        tag.includes('{...italianFallbackLangProps}'),
      );
      const withoutFallback = tabPanelOpenTags.filter(
        (tag) => !tag.includes('{...italianFallbackLangProps}'),
      );

      expect(withFallback).toHaveLength(11);
      expect(withoutFallback).toHaveLength(3);
      for (const tag of withoutFallback) {
        expect(tag).toContain('-players');
      }
    });
  });

  describe('static-audit guardrail for mixed useI18n + useItalianFallbackLangProps', () => {
    const MIXED_SHELL_ALLOWLIST = new Set([
      '../components/MasterTab.tsx',
      '../components/TeamTab.tsx',
    ]);

    it('fails if any non-allowlisted component calls both useI18n() and useItalianFallbackLangProps()', () => {
      const matchedComponents: string[] = [];

      for (const [filePath, source] of Object.entries(COMPONENT_SOURCES)) {
        if (/\.test\.(ts|tsx)$/.test(filePath)) continue;
        const callsUseI18n = /\buseI18n\s*\(/.test(source);
        const callsFallbackHook = /\buseItalianFallbackLangProps\s*\(/.test(
          source,
        );
        if (callsUseI18n && callsFallbackHook) {
          matchedComponents.push(filePath);
        }
      }

      const unexpected = matchedComponents.filter(
        (filePath) => !MIXED_SHELL_ALLOWLIST.has(filePath),
      );
      expect(unexpected).toEqual([]);

      // Ensure the allowlist stays tight as mixed shells finish migrating.
      for (const allowedPath of MIXED_SHELL_ALLOWLIST) {
        expect(matchedComponents).toContain(allowedPath);
      }
    });
  });
});
