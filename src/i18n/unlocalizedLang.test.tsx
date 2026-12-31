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
import { CampaignJournalDialog } from '../components/CampaignJournalDialog';
import { DiceTray } from '../components/DiceTray';
import { MapTab } from '../components/MapTab';
import { MasterTab } from '../components/MasterTab';
import { PlayerArenaView } from '../components/PlayerArenaView';
import { PlayerSummarySheet } from '../components/PlayerSummarySheet';
import { RankBadge } from '../components/RankBadge';
import { ShopBagDialog } from '../components/ShopBagDialog';
import { SkillCheckDialog } from '../components/SkillCheckDialog';
import { SpeciesPicker } from '../components/SpeciesPicker';
import { TeamTab } from '../components/TeamTab';
import { ThemeSwitch } from '../components/ThemeSwitch';
import { TrainerDialog } from '../components/TrainerDialog';
import { TypeBadge } from '../components/TypeBadge';
import { BattlefieldQuickEditSheet } from '../components/arena/BattlefieldQuickEditSheet';
import { CombatantCard } from '../components/arena/CombatantCard';
import { CombatantQuickEditSheet } from '../components/arena/CombatantQuickEditSheet';
import { MasterActionsTab } from '../components/arena/MasterActionsTab';
import type {
  BattlefieldQuickEditSheetCtx,
  CombatantCardCtx,
  CombatantQuickEditSheetCtx,
  MasterActionsTabCtx,
} from '../components/arena/masterUiTypes';
import { HotspotEditorModal } from '../components/map/HotspotEditorModal';
import { HotspotPopover } from '../components/map/HotspotPopover';
import { MapCanvas } from '../components/map/MapCanvas';
import { MapEditorModal } from '../components/map/MapEditorModal';
import { MapSidebar } from '../components/map/MapSidebar';
import {
  ActionsMenuPanel,
  AdvancedOptionsDisclosure,
} from '../components/playerArena/ActionsMenuPanel';
import {
  BagMenuPanel,
  CaptureMenuPanel,
  TeamMenuPanel,
} from '../components/playerArena/BagCaptureTeamPanels';
import {
  KoPivotAlertsSection,
  ReactionAndTurnAlertsSection,
  TurnBannerTopSection,
} from '../components/playerArena/TurnBannerAndAlerts';
import type { PlayerArenaViewProps } from '../components/playerArena/types';
import type { PlayerArenaCtx } from '../components/playerArena/usePlayerArenaController';
import { AddPokemonModal } from '../components/team/AddPokemonModal';
import { EvolutionModal } from '../components/team/EvolutionModal';
import { ManageMovesModal } from '../components/team/ManageMovesModal';
import type { TeamTabCtx } from '../components/team/useTeamTabController';
import { calculateDerivedStats, normalizeTrainer } from '../engine';
import type {
  MapHotspot,
  PokemonInstance,
  PokemonSpecies,
  RoomMapScene,
} from '../types';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import { enMessages } from './en';
import {
  getItalianFallbackLangProps,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
  translate,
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

const SAMPLE_SPECIES: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  nameIt: 'Pikachu',
  types: ['Electric'],
  suggestedRank: 'starter',
  baseHp: 4,
  attributes: {
    strength: { min: 1, max: 4 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 1, max: 4 },
    special: { min: 2, max: 5 },
    insight: { min: 1, max: 4 },
  },
  abilities: ['static'],
  recommendedRank: 'starter',
  evolutionInfoIt: 'Pietratuono → Raichu',
  learnset: [],
} as unknown as PokemonSpecies;

const SAMPLE_POKEMON: PokemonInstance = {
  instanceId: 'pk-1',
  speciesId: 'pikachu',
  nickname: 'Pika',
  rank: 'starter',
  currentHp: 5,
  currentWill: 4,
  trainingPoints: 2,
  happiness: 2,
  loyalty: 2,
  attributes: {
    strength: 2,
    dexterity: 3,
    vitality: 2,
    special: 3,
    insight: 2,
  },
  socialAttributes: {
    tough: 1,
    cool: 2,
    beauty: 2,
    cute: 3,
    clever: 2,
  },
  skills: {
    brawl: 1,
    channel: 2,
    clash: 1,
    evasion: 2,
    alert: 1,
    athletic: 1,
    nature: 0,
    stealth: 1,
    charm: 1,
    etiquette: 0,
    intimidate: 0,
    perform: 1,
  },
  knownMoveIds: [],
  statuses: [],
  abilityId: 'static',
} as unknown as PokemonInstance;

const SAMPLE_GAME_DATA: GameData = {
  ...MINIMAL_GAME_DATA,
  pokedex: [SAMPLE_SPECIES],
  speciesMap: { pikachu: SAMPLE_SPECIES },
};

const SAMPLE_BATTLEFIELD = {
  weather: 'none',
  terrain: 'none',
  trickRoomTurns: 0,
  attackerHazards: [],
  defenderHazards: [],
  attackerScreens: [],
  defenderScreens: [],
  envChallenge: 'none',
  attackerCover: 'none',
  defenderCover: 'none',
  attackerSideConditions: [],
  defenderSideConditions: [],
  transformsByRefId: {},
  attackerTransform: null,
  defenderTransform: null,
};

const SAMPLE_MAP_SCENE: RoomMapScene = {
  id: 'map-1',
  name: 'Pallet Town',
  mode: 'tactical',
  gridCols: 10,
  gridRows: 10,
  showGrid: true,
  fogEnabled: false,
  fogCells: [],
  terrain: {},
  tokens: [],
  hotspots: [],
  updatedAt: 0,
} as unknown as RoomMapScene;

const SAMPLE_HOTSPOT: MapHotspot = {
  id: 'hs-1',
  label: 'Poké Mart',
  kind: 'shop',
  x: 50,
  y: 50,
  description: 'Supplies',
  hiddenFromPlayers: false,
} as unknown as MapHotspot;

function createMinimalPlayerArenaProps(): PlayerArenaViewProps {
  const trainer = normalizeTrainer(initialGameState.trainer);
  return {
    data: SAMPLE_GAME_DATA,
    trainer,
    isLive: false,
    isMaster: false,
    attacker: SAMPLE_POKEMON,
    attackerSpecies: SAMPLE_SPECIES,
    attackerRefId: 'pk-1',
    defender: SAMPLE_POKEMON,
    defenderSpecies: SAMPLE_SPECIES,
    defenderRefId: 'wild:pk-2',
    combatantsById: { 'pk-1': SAMPLE_POKEMON },
    groupedCombatants: [],
    groups: [],
    ownTeam: [],
    arena: {
      ...initialGameState.arena,
      battlefield: SAMPLE_BATTLEFIELD,
    },
    selectedMoveId: '',
    onSelectMove: () => {},
    ballId: 'pokeball',
    onSelectBall: () => {},
    masterBattleOptions: {
      freePokeballs: false,
      hideEnemyDetails: false,
      allowPlayerSwitch: true,
      allowPlayerCapture: true,
      allowPlayerBag: true,
    },
    weather: 'none',
    terrain: 'none',
    battlefield: {
      weather: 'none',
      terrain: 'none',
      trickRoomTurns: 0,
      attackerHazards: [],
      defenderHazards: [],
      attackerScreens: [],
      defenderScreens: [],
      envChallenge: 'none',
    },
    combatLog: [],
    onReaction: () => {},
    onSelectCombatant: () => {},
    onRollMove: () => {},
    onThrowBall: () => {},
    onUseBagItem: () => {},
    onSpendWill: () => {},
    victoryBanner: {
      reasonLabel: 'Vittoria di prova',
      summary: {
        suggestedMoney: 100,
        suggestedTrainingPoints: 1,
      },
    },
    lastMultiTargetSummary: {
      moveName: 'Fulmine',
      moxieGain: 0,
      rows: [
        {
          targetName: 'Rattata',
          damage: 2,
          hit: true,
          ko: false,
        },
      ],
    },
    pendingEmergencyPivot: {
      fromRefId: 'pk-1',
      fromNickname: 'Pika',
      side: 'attacker',
    },
  } as unknown as PlayerArenaViewProps;
}

function createMinimalPlayerArenaCtx(
  overrides: Record<string, unknown> = {},
): PlayerArenaCtx {
  return {
    panel: 'bag',
    setPanel: () => {},
    teamSide: 'attacker',
    setTeamSide: () => {},
    setBagTargetRefId: () => {},
    setBagFeedbackState: () => {},
    effectiveBagTargetRefId: 'pk-1',
    bagFeedbackScopeKey: 'pk-1',
    bagFeedback: null,
    bagTargetEntries: [],
    usableBagItems: [],
    isLiveNonMaster: false,
    controlsAttacker: true,
    isSelectedMoveNeverMiss: false,
    reactionMoveEntries: [],
    pain: { penalty: 0, labelIt: '' },
    canReact: true,
    hasParallelPendingReactionsToResolve: false,
    isRefOwnedByLocalPlayer: () => true,
    attackerModifiers: {
      strength: 0,
      dexterity: 0,
      vitality: 0,
      special: 0,
      insight: 0,
      accuracy: 0,
      damage: 0,
      evasion: 0,
    },
    defenderModifiers: {
      strength: 0,
      dexterity: 0,
      vitality: 0,
      special: 0,
      insight: 0,
      accuracy: 0,
      damage: 0,
      evasion: 0,
    },
    effectiveAttackerTypes: ['Electric'],
    effectiveDefenderTypes: ['Electric'],
    hasPivot: false,
    ownsPivotSource: false,
    ownsKoAttacker: false,
    isAttackerKo: false,
    isMultiBattle: false,
    playerMultiKoSlots: [],
    playerMultiKoScopeKey: '',
    effectivePlayerMultiKoSelections: {},
    hasAnyPlayerMultiKoReplacement: false,
    isLocalEmergencyPivot: true,
    emergencyPivotCandidates: [],
    evaluatedPendingReactions: [],
    pendingDefenderReactionMoves: [],
    getDefenderReactionMovesForPrompt: () => [],
    attackerPendingTwoTurn: null,
    attackerIsOutOfRange: false,
    moveRequiresTarget: true,
    hasValidTarget: true,
    masterReq: null,
    masterReqLabel: '',
    turnTracker: null,
    sortedTurnEntries: [],
    trickRoomActive: false,
    pendingEntryAbilities: [],
    turnBanner: {
      tone: 'neutral',
      badge: 'Turno',
      headline: 'Turno attivo',
      detail: '',
    },
    visibleTeamGroups: [],
    showGlobalReactionButtons: false,
    isSupportOrZeroPowerMove: false,
    isLocalTrainerTurn: true,
    hideCombatBreakdownDetails: false,
    combatantByRefId: new Map([['pk-1', SAMPLE_POKEMON]]),
    ...overrides,
  } as unknown as PlayerArenaCtx;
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

    it('TeamTab omits lang on its localized root and does not mount closed modal dialogs on initial render', () => {
      setLanguage('en');
      const enHtml = renderToStaticMarkup(
        createElement(TeamTab, { data: MINIMAL_GAME_DATA }),
      );
      expect(extractRootOpenTag(enHtml)).not.toMatch(/\blang=/);
      const enDialogs = enHtml.match(/<dialog\b[^>]*>/g) ?? [];
      expect(enDialogs).toHaveLength(0);

      setLanguage('it');
      const itHtml = renderToStaticMarkup(
        createElement(TeamTab, { data: MINIMAL_GAME_DATA }),
      );
      expect(extractRootOpenTag(itHtml)).not.toMatch(/\blang=/);
      expect(itHtml).not.toContain('lang="it"');
      expect(itHtml).not.toContain('lang="en"');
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

    it('MasterTab scopes italianFallbackLangProps strictly to the 5 unlocalized subpanel TabPanels and omits it from localized Players, Scene, and Toolkit panels', () => {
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

      expect(withFallback).toHaveLength(5);
      expect(withoutFallback).toHaveLength(9);
      for (const tag of withoutFallback) {
        expect(tag).toMatch(/-(players|scene|toolkit)/);
      }
    });
  });

  describe('nested unlocalized Italian dialogs and panels (emit lang="it" in "en", omit lang in "it")', () => {
    const trainer = normalizeTrainer(initialGameState.trainer);
    const derived = calculateDerivedStats(
      SAMPLE_POKEMON,
      SAMPLE_SPECIES,
      'videogame',
    );

    const unlocalizedCases: Array<{
      name: string;
      expectedTag: string;
      render: () => string;
    }> = [
      {
        name: 'BattlefieldQuickEditSheet',
        expectedTag: 'dialog',
        render: () =>
          renderToStaticMarkup(
            createElement(BattlefieldQuickEditSheet, {
              open: true,
              onClose: () => {},
              ctx: {
                data: SAMPLE_GAME_DATA,
                isLive: false,
                activeWeather: 'none',
                activeTerrain: 'none',
                activeBattlefield: {
                  weather: 'none',
                  terrain: 'none',
                  trickRoomTurns: 0,
                  attackerHazards: [],
                  defenderHazards: [],
                  attackerScreens: [],
                  defenderScreens: [],
                  envChallenge: 'none',
                  attackerCover: 'none',
                  defenderCover: 'none',
                  attackerSideConditions: [],
                  defenderSideConditions: [],
                },
                attacker: SAMPLE_POKEMON,
                defender: SAMPLE_POKEMON,
                attackerSpecies: SAMPLE_SPECIES,
                defenderSpecies: SAMPLE_SPECIES,
                attackerRefId: 'pk-1',
                defenderRefId: 'wild:pk-2',
                combatantsById: { 'pk-1': SAMPLE_POKEMON },
                battleSides: { attackers: ['pk-1'], defenders: [] },
                setArenaWeather: () => {},
                setArenaTerrain: () => {},
                updateArenaBattlefield: () => {},
                mutateCombatantPokemon: () => {},
                logCombatEvent: () => {},
              } as unknown as BattlefieldQuickEditSheetCtx,
            }),
          ),
      },
      {
        name: 'CombatantQuickEditSheet',
        expectedTag: 'dialog',
        render: () =>
          renderToStaticMarkup(
            createElement(CombatantQuickEditSheet, {
              refId: 'pk-1',
              onClose: () => {},
              ctx: {
                data: SAMPLE_GAME_DATA,
                trainer,
                isLive: false,
                activeDefenseMode: 'videogame',
                activeWeather: 'none',
                activeArena: initialGameState.arena,
                activeBattlefield: SAMPLE_BATTLEFIELD,
                activeNpcRoster: [],
                npcByPokemonId: new Map(),
                roomCombatants: [],
                roomCombatantByRefId: new Map(),
                attacker: SAMPLE_POKEMON,
                defender: SAMPLE_POKEMON,
                attackerRefId: 'pk-1',
                defenderRefId: 'wild:pk-2',
                combatantsById: { 'pk-1': SAMPLE_POKEMON },
                battleSides: { attackers: ['pk-1'], defenders: [] },
                mutateCombatantPokemon: () => {},
                logCombatEvent: () => {},
                applyHeldBerryCheck: () => {},
                setArenaModifier: () => {},
                resetArenaModifiers: () => {},
                setRoomModifier: () => {},
                resetRoomModifiers: () => {},
              } as unknown as CombatantQuickEditSheetCtx,
            }),
          ),
      },
      {
        name: 'MasterActionsTab',
        expectedTag: 'section',
        render: () =>
          renderToStaticMarkup(
            createElement(MasterActionsTab, {
              ctx: {
                data: SAMPLE_GAME_DATA,
                trainer,
                normalizedTrainer: trainer,
                combatantsById: { 'pk-1': SAMPLE_POKEMON },
                groupedRoomCombatants: [],
                groupedLocalCombatants: [],
                activeArena: initialGameState.arena,
                activeBattlefield: initialGameState.arena.battlefield,
                activeDefenseMode: 'videogame',
                activeWeather: 'none',
                activeTerrain: 'none',
                activeNpcRoster: [],
                isLive: false,
                isMaster: true,
                attacker: SAMPLE_POKEMON,
                attackerSpecies: SAMPLE_SPECIES,
                attackerRefId: 'pk-1',
                defender: null,
                defenderSpecies: undefined,
                defenderRefId: null,
                usableBagItems: [],
                wildCaptureOptions: [],
                resolvedCaptureTarget: null,
                resolvedCaptureTargetSpecies: undefined,
                battleSides: { attackers: ['pk-1'], defenders: [] },
                combatantSlots: [],
                turnTracker: null,
                maneuverKind: 'pokemon',
                setManeuverKind: () => {},
                maneuverId: 'grapple',
                setManeuverId: () => {},
                maneuverDice: [],
                maneuverSummary: null,
                onRunManeuver: () => {},
                onSpendWill: () => {},
                onUseReaction: () => {},
                mutateCombatantPokemon: () => {},
                logCombatEvent: () => {},
              } as unknown as MasterActionsTabCtx,
            }),
          ),
      },
      {
        name: 'CombatantCard',
        expectedTag: 'div',
        render: () =>
          renderToStaticMarkup(
            createElement(CombatantCard, {
              side: 'attacker',
              pkmn: SAMPLE_POKEMON,
              combatantRefId: 'pk-1',
              ownerLabel: 'Red',
              derived,
              initRoll: null,
              actionNumber: 1,
              modifiers: { ...initialGameState.arena.attackerModifiers },
              modifierChannels: undefined,
              ctx: {
                data: SAMPLE_GAME_DATA,
                trainer,
                normalizedTrainer: trainer,
                setArenaActionNumber: () => {},
                setArenaModifier: () => {},
                resetArenaModifiers: () => {},
                setRoomActionNumber: () => {},
                setRoomModifier: () => {},
                resetRoomModifiers: () => {},
                isLive: false,
                activeDefenseMode: 'videogame',
                activeArena: initialGameState.arena,
                activeBattlefield: SAMPLE_BATTLEFIELD,
                activeNpcRoster: [],
                groupedLocalCombatants: [],
                groupedRoomCombatants: [],
                npcByPokemonId: new Map(),
                roomCombatants: [],
                roomCombatantByRefId: new Map(),
                mutateCombatantPokemon: () => {},
                logCombatEvent: () => {},
                setInitRolls: () => {},
                applyHeldBerryCheck: () => {},
                inflictTargetSide: { attacker: 'burn1', defender: 'burn1' },
                setInflictTargetSide: () => {},
                inflictOverrideSide: { attacker: false, defender: false },
                setInflictOverrideSide: () => {},
                statusMsg: { attacker: null, defender: null },
                setStatusMsg: () => {},
              } as unknown as CombatantCardCtx,
            }),
          ),
      },
      {
        name: 'TurnBannerTopSection',
        expectedTag: 'section',
        render: () =>
          renderToStaticMarkup(
            createElement(TurnBannerTopSection, {
              p: createMinimalPlayerArenaProps(),
              ctx: createMinimalPlayerArenaCtx(),
            }),
          ),
      },
      {
        name: 'KoPivotAlertsSection',
        expectedTag: 'section',
        render: () =>
          renderToStaticMarkup(
            createElement(KoPivotAlertsSection, {
              p: createMinimalPlayerArenaProps(),
              ctx: createMinimalPlayerArenaCtx(),
            }),
          ),
      },
      {
        name: 'ReactionAndTurnAlertsSection',
        expectedTag: 'section',
        render: () =>
          renderToStaticMarkup(
            createElement(ReactionAndTurnAlertsSection, {
              p: createMinimalPlayerArenaProps(),
              ctx: createMinimalPlayerArenaCtx(),
            }),
          ),
      },
      {
        name: 'BagMenuPanel',
        expectedTag: 'div',
        render: () =>
          renderToStaticMarkup(
            createElement(BagMenuPanel, {
              p: createMinimalPlayerArenaProps(),
              ctx: createMinimalPlayerArenaCtx({ panel: 'bag' }),
            }),
          ),
      },
      {
        name: 'CaptureMenuPanel',
        expectedTag: 'div',
        render: () =>
          renderToStaticMarkup(
            createElement(CaptureMenuPanel, {
              p: createMinimalPlayerArenaProps(),
              ctx: createMinimalPlayerArenaCtx({ panel: 'capture' }),
            }),
          ),
      },
      {
        name: 'TeamMenuPanel',
        expectedTag: 'div',
        render: () =>
          renderToStaticMarkup(
            createElement(TeamMenuPanel, {
              p: createMinimalPlayerArenaProps(),
              ctx: createMinimalPlayerArenaCtx({ panel: 'team' }),
            }),
          ),
      },
      {
        name: 'ActionsMenuPanel',
        expectedTag: 'div',
        render: () =>
          renderToStaticMarkup(
            createElement(ActionsMenuPanel, {
              p: createMinimalPlayerArenaProps(),
              ctx: createMinimalPlayerArenaCtx({ panel: 'actions' }),
            }),
          ),
      },
      {
        name: 'AdvancedOptionsDisclosure',
        expectedTag: 'details',
        render: () =>
          renderToStaticMarkup(
            createElement(AdvancedOptionsDisclosure, {
              p: createMinimalPlayerArenaProps(),
              ctx: createMinimalPlayerArenaCtx(),
            }),
          ),
      },
      {
        name: 'ManageMovesModal',
        expectedTag: 'dialog',
        render: () =>
          renderToStaticMarkup(
            createElement(ManageMovesModal, {
              ctx: {
                movesDialogRef: { current: null },
                movesTitleId: 'test-moves-title',
                movesModalOpen: false,
                handleMovesDialogCancel: () => {},
                handleMovesDialogClose: () => {},
                requestCloseMovesModal: () => {},
                setMovesModalOpen: () => {},
                selectedPokemon: SAMPLE_POKEMON,
                selectedSpecies: SAMPLE_SPECIES,
                derived,
                filteredMoves: [],
                moveTypeOptions: [],
                moveVisibleCount: 20,
                moveWarnings: [],
                setOvercomeError: () => {},
                setMoveWarnings: () => {},
                updatePokemon: () => {},
              } as unknown as TeamTabCtx,
              data: SAMPLE_GAME_DATA,
            }),
          ),
      },
      {
        name: 'EvolutionModal',
        expectedTag: 'dialog',
        render: () =>
          renderToStaticMarkup(
            createElement(EvolutionModal, {
              ctx: {
                evolveDialogRef: { current: null },
                evolveTitleId: 'test-evolve-title',
                evolveBusy: false,
                handleEvolveDialogCancel: () => {},
                handleEvolveDialogClose: () => {},
                requestCloseEvolveModal: () => {},
                selectedPokemon: SAMPLE_POKEMON,
                selectedSpecies: SAMPLE_SPECIES,
                evolutionCandidates: [],
                evolutionItemStatus: null,
                selectedEvolutionReadiness: null,
                normalizedTrainer: trainer,
              } as unknown as TeamTabCtx,
              data: SAMPLE_GAME_DATA,
            }),
          ),
      },
    ];

    for (const testCase of unlocalizedCases) {
      it(`${testCase.name} emits lang="it" in "en" and omits lang in "it"`, () => {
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
  });

  describe('localized subtree reset boundaries (emit lang="en" in "en", omit lang in "it")', () => {
    const derived = calculateDerivedStats(
      SAMPLE_POKEMON,
      SAMPLE_SPECIES,
      'videogame',
    );

    const subtreeResetCases: Array<{
      name: string;
      expectedTag: string;
      render: () => string;
    }> = [
      {
        name: 'PlayerSummarySheet',
        expectedTag: 'section',
        render: () =>
          renderToStaticMarkup(
            createElement(PlayerSummarySheet, {
              data: SAMPLE_GAME_DATA,
              pokemon: SAMPLE_POKEMON,
              species: SAMPLE_SPECIES,
              derived,
              skillLimit: 2,
              physicalAttrs: [{ key: 'strength', label: 'Strength' }],
              socialAttrs: [{ key: 'cool', label: 'Cool' }],
              skillGroups: [
                { title: 'Combat', items: [{ key: 'brawl', label: 'Brawl' }] },
              ],
              onEdit: () => {},
              onSendToArena: () => {},
              onOpenSkillCheck: () => {},
            }),
          ),
      },
      {
        name: 'MapSidebar',
        expectedTag: 'aside',
        render: () =>
          renderToStaticMarkup(
            createElement(MapSidebar, {
              scene: SAMPLE_MAP_SCENE,
              isMaster: true,
              isRoomLive: false,
              hideEnemyDetails: false,
              currentPlayerId: 'player-1',
              selectedToken: null,
              activeTurnTokenId: null,
              playersForLibrary: [],
              wildRoster: [],
              npcRoster: [],
              onSelectToken: () => {},
              onPatchToken: () => {},
              onDuplicateToken: () => {},
              onAdjustTokenHp: () => {},
              onAdjustTokenWill: () => {},
              onToggleTokenStatus: () => {},
              onClearTokenStatuses: () => {},
              onUploadTokenAvatar: () => Promise.resolve(null),
              onLinkTokenToSheet: () => {},
              onOpenLinkedSheet: () => {},
              onDeleteToken: () => {},
              onAddTokenFromPokemon: () => {},
              onAddTokenFromTrainer: () => {},
              onAddGenericToken: () => {},
              onClickHotspot: () => {},
              onAddHotspot: () => {},
              onEditHotspot: () => {},
            }),
          ),
      },
      {
        name: 'HotspotPopover',
        expectedTag: 'dialog',
        render: () =>
          renderToStaticMarkup(
            createElement(HotspotPopover, {
              hotspot: SAMPLE_HOTSPOT,
              maps: [SAMPLE_MAP_SCENE],
              isMaster: true,
              onClose: () => {},
              onOpenShop: () => {},
              onNavigateMap: () => {},
              onOpenArena: () => {},
              onOpenPokecenter: () => {},
              onOpenSkillCheck: () => {},
              onEdit: () => {},
            }),
          ),
      },
      {
        name: 'MapEditorModal',
        expectedTag: 'dialog',
        render: () =>
          renderToStaticMarkup(
            createElement(MapEditorModal, {
              open: true,
              editingMap: SAMPLE_MAP_SCENE,
              allMaps: [SAMPLE_MAP_SCENE],
              isRoomLive: false,
              onClose: () => {},
              onSave: () => Promise.resolve(true),
            }),
          ),
      },
      {
        name: 'HotspotEditorModal',
        expectedTag: 'dialog',
        render: () =>
          renderToStaticMarkup(
            createElement(HotspotEditorModal, {
              open: true,
              hotspot: SAMPLE_HOTSPOT,
              initialCoords: { x: 50, y: 50 },
              maps: [SAMPLE_MAP_SCENE],
              currentMapId: SAMPLE_MAP_SCENE.id,
              npcRoster: [],
              onClose: () => {},
              onSave: () => Promise.resolve(true),
            }),
          ),
      },
      {
        name: 'MapCanvas',
        expectedTag: 'section',
        render: () =>
          renderToStaticMarkup(
            createElement(MapCanvas, {
              scene: SAMPLE_MAP_SCENE,
              isMaster: true,
              isRoomLive: false,
              hideEnemyDetails: false,
              currentPlayerId: 'player-1',
              activeTool: 'select',
              activeTerrainBrush: 'water',
              fogBrushMode: 'cover',
              selectedTokenId: null,
              activeTurnTokenId: null,
              ping: null,
              onSelectToken: () => {},
              onMoveToken: () => {},
              onClickHotspot: () => {},
              onCreateHotspotAt: () => {},
              onToggleTerrainCell: () => {},
              onToggleFogCell: () => {},
              onPatchFogCells: () => {},
              onSendPing: () => {},
              onToggleGrid: () => {},
            }),
          ),
      },
      {
        name: 'SpeciesPicker',
        expectedTag: 'div',
        render: () =>
          renderToStaticMarkup(
            createElement(SpeciesPicker, {
              pokedex: [SAMPLE_SPECIES],
              typeChart: {} as TypeChart,
              selectedSpeciesId: 'pikachu',
              onSelect: () => {},
              idPrefix: 'test-species-reset',
            }),
          ),
      },
      {
        name: 'TypeBadge',
        expectedTag: 'span',
        render: () =>
          renderToStaticMarkup(
            createElement(TypeBadge, { type: 'Electric', size: 'sm' }),
          ),
      },
      {
        name: 'RankBadge',
        expectedTag: 'span',
        render: () =>
          renderToStaticMarkup(
            createElement(RankBadge, { rank: 'starter', size: 'sm' }),
          ),
      },
      {
        name: 'DiceTray',
        expectedTag: 'div',
        render: () =>
          renderToStaticMarkup(createElement(DiceTray, { dice: [4, 6] })),
      },
    ];

    for (const testCase of subtreeResetCases) {
      it(`${testCase.name} resets its root boundary to lang="en" in "en" and omits lang in "it"`, () => {
        setLanguage('en');
        const enHtml = testCase.render();
        const enRoot = extractRootOpenTag(enHtml);
        expect(enRoot).toMatch(new RegExp(`^<${testCase.expectedTag}\\b`));
        expect(enRoot).toContain('lang="en"');

        setLanguage('it');
        const itHtml = testCase.render();
        const itRoot = extractRootOpenTag(itHtml);
        expect(itRoot).toMatch(new RegExp(`^<${testCase.expectedTag}\\b`));
        expect(itRoot).not.toMatch(/\blang=/);
      });
    }

    it('MapTab emits lang="it" on its root while nested MapCanvas and MapSidebar reset to lang="en" in "en"', () => {
      setLanguage('en');
      const enHtml = renderToStaticMarkup(createElement(MapTab, { data: null }));
      expect(extractRootOpenTag(enHtml)).toContain('lang="it"');
      expect(enHtml).toMatch(/<section\b[^>]*lang="en"[^>]*>/);
      expect(enHtml).toMatch(/<aside\b[^>]*lang="en"[^>]*>/);

      setLanguage('it');
      const itHtml = renderToStaticMarkup(createElement(MapTab, { data: null }));
      expect(itHtml).not.toContain('lang="it"');
      expect(itHtml).not.toContain('lang="en"');
    });
  });

  describe('inline Italian leak localization checks', () => {
    const derived = calculateDerivedStats(
      SAMPLE_POKEMON,
      SAMPLE_SPECIES,
      'videogame',
    );

    it('PlayerSummarySheet renders English roll tooltips and localized held-item keys in "en"', () => {
      setLanguage('en');
      const enHtml = renderToStaticMarkup(
        createElement(PlayerSummarySheet, {
          data: SAMPLE_GAME_DATA,
          pokemon: SAMPLE_POKEMON,
          species: SAMPLE_SPECIES,
          derived,
          skillLimit: 2,
          physicalAttrs: [{ key: 'strength', label: 'Strength' }],
          socialAttrs: [{ key: 'cool', label: 'Cool' }],
          skillGroups: [
            { title: 'Combat', items: [{ key: 'brawl', label: 'Brawl' }] },
          ],
          onEdit: () => {},
          onSendToArena: () => {},
          onOpenSkillCheck: () => {},
        }),
      );
      expect(enHtml).toContain('title="Roll check: Strength"');
      expect(enHtml).toContain('title="Roll check: Brawl"');
      expect(enHtml).toContain('title="Roll check: Cool"');
      expect(enHtml).not.toContain('Tira prova');
      expect(translate('summary.manageHeldItemTitle', undefined, 'en')).toBe(
        'Manage held item',
      );
      expect(translate('summary.heldItemMasterOverride', undefined, 'en')).toBe(
        'Master Override (full catalog)',
      );
    });

    it('TrainerDialog localizes quick-roll aria-label and title keys without hardcoded Italian strings', () => {
      setLanguage('en');
      const enHtml = renderToStaticMarkup(
        createElement(TrainerDialog, {
          open: true,
          onClose: () => {},
          onOpenSkillCheck: () => {},
        }),
      );
      expect(enHtml).not.toContain('Tira prova');
      const trainerDialogSource =
        COMPONENT_SOURCES['../components/TrainerDialog.tsx'] ?? '';
      expect(trainerDialogSource).toContain("t('trainer.rollCheckAria'");
      expect(trainerDialogSource).toContain("t('trainer.rollCheckTitle'");
      expect(trainerDialogSource).not.toContain('Tira prova');
      expect(
        translate('trainer.rollCheckAria', { label: 'Strength' }, 'en'),
      ).toBe('Roll check Strength');
      expect(
        translate('trainer.rollCheckTitle', { label: 'Strength' }, 'en'),
      ).toBe('Roll check: Strength');
      expect(
        translate('trainer.rollCheckAria', { label: 'Forza' }, 'it'),
      ).toBe('Tira prova Forza');
    });

    it('PlayerArenaView renders localized sr-only heading in "en" and "it"', () => {
      setLanguage('en');
      const enHtml = renderToStaticMarkup(
        createElement(PlayerArenaView, createMinimalPlayerArenaProps()),
      );
      expect(enHtml).toContain('<h1 class="sr-only">Battle Arena</h1>');

      setLanguage('it');
      const itHtml = renderToStaticMarkup(
        createElement(PlayerArenaView, createMinimalPlayerArenaProps()),
      );
      expect(itHtml).toContain('<h1 class="sr-only">Arena di Battaglia</h1>');
    });

    it('CampaignJournalDialog localizes empty-state Master journal CTA in "en" and "it"', () => {
      useGameStore.setState({
        uiRole: 'master',
        campaignJournal: {
          pinnedSummary: '',
          objectives: [],
          entries: [],
          updatedAt: 0,
        },
      });
      useRoomStore.setState({
        roomCode: null,
        status: 'disconnected',
        role: null,
        roomDoc: null,
      });

      setLanguage('en');
      const enHtml = renderToStaticMarkup(
        createElement(CampaignJournalDialog, {
          open: true,
          onClose: () => {},
        }),
      );
      expect(enHtml).toContain('Open Journal in Master Panel');
      expect(enHtml).not.toContain('Apri Diario nel Pannello Master');

      setLanguage('it');
      const itHtml = renderToStaticMarkup(
        createElement(CampaignJournalDialog, {
          open: true,
          onClose: () => {},
        }),
      );
      expect(itHtml).toContain('Apri Diario nel Pannello Master');
      expect(itHtml).not.toContain('Open Journal in Master Panel');
    });

    it('syncs document.title when switching between "en" and "it"', () => {
      const mockDocument = {
        documentElement: { lang: '' },
        title: '',
      };
      vi.stubGlobal('document', mockDocument);
      try {
        setLanguage('en');
        expect(mockDocument.documentElement.lang).toBe('en');
        expect(mockDocument.title).toBe('Pokérole 3.0 — RPG Companion');

        setLanguage('it');
        expect(mockDocument.documentElement.lang).toBe('it');
        expect(mockDocument.title).toBe('Pokérole 3.0 — Companion GdR');
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe('static-audit guardrails for language boundaries', () => {
    const MIXED_SHELL_ALLOWLIST = new Set([
      '../components/MasterTab.tsx',
    ]);

    const PURE_VISUAL_UNLOCALIZED_COMPONENTS = new Set([
      '../components/DotTrack.tsx',
      '../components/PokemonSprite.tsx',
      '../components/map/FogCanvasOverlay.tsx',
      '../components/map/MapToggleButton.tsx',
      '../components/team/CorebookStatRow.tsx',
    ]);

    // Components that are only mounted outside fallback wrappers inside mixed shells
    // (or are themselves unlocalized Italian sheets using getItalianFallbackLangProps).
    const FALLBACK_PARENT_CHILD_ALLOWLIST = new Set([
      '../components/MasterTab.tsx->../components/MasterPlayerInspectorDialog.tsx',
      '../components/MasterTab.tsx->../components/master/LiveTradeSection.tsx',
      '../components/MasterTab.tsx->../components/master/MasterStickyHeader.tsx',
      '../components/MasterTab.tsx->../components/master/PlayersGiftPanel.tsx',
      '../components/MasterTab.tsx->../components/master/PlayersRewardsPanel.tsx',
      '../components/MasterTab.tsx->../components/master/PlayersRosterPanel.tsx',
      '../components/MasterTab.tsx->../components/master/SceneClockPanel.tsx',
      '../components/MasterTab.tsx->../components/master/SceneExtendedPanel.tsx',
      '../components/MasterTab.tsx->../components/master/SceneJournalPanel.tsx',
      '../components/MasterTab.tsx->../components/master/ToolkitBackupPanel.tsx',
      '../components/MasterTab.tsx->../components/master/ToolkitGeneratorsPanel.tsx',
      '../components/MasterTab.tsx->../components/master/ToolkitRequestsPanel.tsx',
      '../components/arena/MasterActionsTab.tsx->../components/arena/MasterFightTab.tsx',
    ]);

    function normalizeRelativeImport(
      fromFile: string,
      specifier: string,
    ): string | null {
      if (!specifier.startsWith('.')) return null;
      const fromParts = fromFile.split('/').slice(0, -1);
      for (const seg of specifier.split('/')) {
        if (!seg || seg === '.') continue;
        if (seg === '..') {
          fromParts.pop();
        } else {
          fromParts.push(seg);
        }
      }
      const base = fromParts.join('/');
      for (const candidate of [`${base}.tsx`, `${base}/index.tsx`, base]) {
        if (candidate in COMPONENT_SOURCES) return candidate;
      }
      return null;
    }

    function getRenderedLocalChildren(filePath: string): string[] {
      const source = COMPONENT_SOURCES[filePath] ?? '';
      const children = new Set<string>();
      const importRegex = /import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]/g;
      let match: RegExpExecArray | null;
      while ((match = importRegex.exec(source)) !== null) {
        const importList = match[1] ?? '';
        const specifier = match[2] ?? '';
        const target = normalizeRelativeImport(filePath, specifier);
        if (!target) continue;
        for (const rawPart of importList.split(',')) {
          const part = rawPart.trim();
          if (!part || part.startsWith('type ')) continue;
          const localName = part.split(/\s+as\s+/).pop()?.trim() ?? '';
          if (
            /^[A-Z]/.test(localName) &&
            new RegExp(`<${localName}\\b`).test(source)
          ) {
            children.add(target);
          }
        }
      }
      return [...children].sort();
    }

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

    // Pre-existing unlocalized sub-sections mounted by localized parents that
    // have not yet been migrated to i18n or wrapped with fallback lang props.
    const LOCALIZED_PARENT_UNLOCALIZED_CHILD_ALLOWLIST = new Set<string>([]);

    it('fails if any localized parent mounts an unlocalized child without Italian fallback lang props', () => {
      const violations: string[] = [];

      for (const [parentPath, parentSource] of Object.entries(
        COMPONENT_SOURCES,
      )) {
        if (/\.test\.(ts|tsx)$/.test(parentPath)) continue;
        const parentIsLocalized = /\buseI18n\s*\(/.test(parentSource);
        const parentUsesFallback =
          /\b(useItalianFallbackLangProps|getItalianFallbackLangProps)\s*\(/.test(
            parentSource,
          );
        if (!parentIsLocalized || parentUsesFallback) continue;

        for (const childPath of getRenderedLocalChildren(parentPath)) {
          if (
            childPath.startsWith('../components/ui/') ||
            childPath.startsWith('../components/icons/') ||
            PURE_VISUAL_UNLOCALIZED_COMPONENTS.has(childPath)
          ) {
            continue;
          }
          const childSource = COMPONENT_SOURCES[childPath] ?? '';
          const childUsesI18n = /\buseI18n\s*\(/.test(childSource);
          const childUsesFallback =
            /\b(useItalianFallbackLangProps|getItalianFallbackLangProps)\s*\(/.test(
              childSource,
            );
          if (!childUsesI18n && !childUsesFallback) {
            const pair = `${parentPath}->${childPath}`;
            if (!LOCALIZED_PARENT_UNLOCALIZED_CHILD_ALLOWLIST.has(pair)) {
              violations.push(pair);
            }
          }
        }
      }

      expect(violations).toEqual([]);
    });

    it('fails if any fallback-wrapped parent mounts a localized child without subtree lang reset props', () => {
      const violations: string[] = [];

      for (const [parentPath, parentSource] of Object.entries(
        COMPONENT_SOURCES,
      )) {
        if (/\.test\.(ts|tsx)$/.test(parentPath)) continue;
        const parentUsesFallback =
          /\b(useItalianFallbackLangProps|getItalianFallbackLangProps)\s*\(/.test(
            parentSource,
          );
        if (!parentUsesFallback) continue;

        for (const childPath of getRenderedLocalChildren(parentPath)) {
          const childSource = COMPONENT_SOURCES[childPath] ?? '';
          const childUsesI18n = /\buseI18n\s*\(/.test(childSource);
          const childUsesFallback =
            /\b(useItalianFallbackLangProps|getItalianFallbackLangProps)\s*\(/.test(
              childSource,
            );
          const childUsesReset =
            /\b(useLocalizedSubtreeLangProps|getLocalizedSubtreeLangProps)\s*\(/.test(
              childSource,
            );
          if (childUsesI18n && !childUsesFallback && !childUsesReset) {
            const pair = `${parentPath}->${childPath}`;
            if (!FALLBACK_PARENT_CHILD_ALLOWLIST.has(pair)) {
              violations.push(pair);
            }
          }
        }
      }

      expect(violations).toEqual([]);
    });
  });
});
