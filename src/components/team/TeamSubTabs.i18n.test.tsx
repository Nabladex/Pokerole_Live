import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

vi.mock('../../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useGameStore')>();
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

vi.mock('../../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useRoomStore')>();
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

import { normalizeTrainer } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type {
  PokemonEgg,
  PokemonInstance,
  PokemonSpecies,
  Trainer,
  TypeChart,
} from '../../types';
import { EggsDaycareSubTab } from './EggsDaycareSubTab';
import eggsDaycareSource from './EggsDaycareSubTab.tsx?raw';
import { LiveCompanionsSubTab } from './LiveCompanionsSubTab';
import liveCompanionsSource from './LiveCompanionsSubTab.tsx?raw';
import { PcBoxSubTab } from './PcBoxSubTab';
import pcBoxSource from './PcBoxSubTab.tsx?raw';
import { SquadraSubTab } from './SquadraSubTab';
import squadraSource from './SquadraSubTab.tsx?raw';
import type { TeamTabCtx } from './useTeamTabController';

const SPECIES_PIKACHU: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 3,
  attributes: {
    strength: { min: 2, max: 4 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 2, max: 4 },
    special: { min: 2, max: 4 },
    insight: { min: 2, max: 4 },
  },
  abilities: ['static'],
  suggestedRank: 'rookie',
  evolutiveStage: 'Second',
  descriptionIt: 'Pokémon Topo Elettrico.',
  evolutionInfoIt: 'Evolve con Pietratuono',
  heightM: 0.4,
  weightKg: 6.0,
  learnset: [],
};

const MOCK_TYPE_CHART = {
  Electric: {
    nameIt: 'Elettro',
    weaknesses: [],
    resistances: [],
    immunities: [],
  },
} as unknown as TypeChart;

const MOCK_DATA: GameData = {
  pokedex: [SPECIES_PIKACHU],
  speciesMap: { pikachu: SPECIES_PIKACHU },
  moves: [],
  movesMap: {},
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
  typeChart: MOCK_TYPE_CHART,
};

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'pikachu',
    nickname: 'Sparky',
    rank: 'rookie',
    abilityId: 'static',
    nature: 'Allegra',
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
      beauty: 1,
      cute: 2,
      clever: 1,
    },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 0,
      evasion: 1,
      alert: 1,
      athletic: 0,
      nature: 0,
      stealth: 0,
      charm: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    currentHp: 5,
    currentWill: 3,
    knownMoveIds: [],
    statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    happiness: 3,
    loyalty: 3,
    trainingPoints: 2,
    ...overrides,
  };
}

function makeTrainer(overrides: Partial<Trainer> = {}): Trainer {
  return normalizeTrainer({
    name: 'Ash',
    rank: 'rookie',
    badges: 2,
    inventory: { 'cibo-pokemon': 3 },
    ...overrides,
  });
}

function makeBaseCtx(overrides: Record<string, unknown> = {}): TeamTabCtx {
  const pkmn = makePokemon();
  return {
    activeArenaInstanceIds: new Set<string>(),
    activeDefenseMode: 'standard',
    addEggFormOpen: false,
    appendCombatLog: vi.fn(),
    appendRoomLog: vi.fn(),
    blockedOverrideStatusId: null,
    box: [],
    campRestBusy: false,
    centerBusy: false,
    centerIncludePcBox: false,
    centerRechargeKeyStone: false,
    clearDeleteConfirmTimer: vi.fn(),
    confirmReleaseBoxId: null,
    consumeCampFood: true,
    daycareDays: 2,
    daycareDaysDraft: '2',
    derived: {
      maxHp: 5,
      maxWill: 4,
      defense: 2,
      spDefense: 2,
      initiative: 3,
      evasionPool: 4,
      clashPool: 3,
    },
    effectiveSubTab: 'squadra',
    eggBusy: false,
    eggLabel: '',
    eggNotes: '',
    eggNotice: null,
    eggSpeciesId: '',
    eggSpeciesPickerOpen: false,
    eggTotalDaysDraft: '5',
    eggs: [],
    eggsSectionRef: { current: null },
    evolutionReadinessById: {},
    handleAddEgg: vi.fn(),
    handleAdjustEggDays: vi.fn(),
    handleApplyStatus: vi.fn(),
    handleCampRest: vi.fn(),
    handleDepositToBox: vi.fn(),
    handleExecuteHatch: vi.fn(),
    handleOpenAddModal: vi.fn(),
    handleOpenEvolveModal: vi.fn(),
    handleOpenMovesModal: vi.fn(),
    handlePokemonCenterHeal: vi.fn(),
    handleReleaseFromBox: vi.fn(),
    handleRemoveEgg: vi.fn(),
    handleRemoveStatus: vi.fn(),
    handleStartHatchEgg: vi.fn(),
    handleSwapWithBox: vi.fn(),
    handleWithdrawFromBox: vi.fn(),
    hatchSpeciesId: 'pikachu',
    hatchingEggId: null,
    injuredPokemonCount: 1,
    isArenaIdleForLivePlayer: true,
    isEditMode: false,
    isEggsPanelOpen: true,
    isLive: false,
    isLiveNonMaster: false,
    isMasterControl: false,
    isPokedexAddLocked: false,
    isSelectedInArena: false,
    normalizedTrainer: makeTrainer(),
    outOfCombatNotice: null,
    pcBoxBusy: false,
    readyEggsCount: 0,
    roomCode: 'ROOM42',
    roomPlayerId: 'self-player',
    roomRole: 'master',
    selectedEvolutionReadiness: null,
    selectedPokemon: pkmn,
    selectedSpecies: SPECIES_PIKACHU,
    sendPokemonToArenaAsAttacker: vi.fn(),
    setActiveSubTab: vi.fn(),
    setActiveTab: vi.fn(),
    setAddEggFormOpen: vi.fn(),
    setArmedDeleteScopeKey: vi.fn(),
    setCenterIncludePcBox: vi.fn(),
    setCenterRechargeKeyStone: vi.fn(),
    setConfirmReleaseBoxId: vi.fn(),
    setConsumeCampFood: vi.fn(),
    setDaycareDays: vi.fn(),
    setDaycareDaysDraft: vi.fn(),
    setEggLabel: vi.fn(),
    setEggNotes: vi.fn(),
    setEggNotice: vi.fn(),
    setEggSpeciesId: vi.fn(),
    setEggSpeciesPickerOpen: vi.fn(),
    setEggTotalDays: vi.fn(),
    setEggTotalDaysDraft: vi.fn(),
    setEggsPanelOpen: vi.fn(),
    setEvolveModalOpen: vi.fn(),
    setHatchSpeciesId: vi.fn(),
    setHatchingEggId: vi.fn(),
    setIsEditMode: vi.fn(),
    setMovesModalOpen: vi.fn(),
    setOutOfCombatNotice: vi.fn(),
    setRankUpBanner: vi.fn(),
    setRoomAttacker: vi.fn(),
    setRoomDefender: vi.fn(),
    setRoomDialogOpen: vi.fn(),
    setSelectedTeamId: vi.fn(),
    setStatusFeedback: vi.fn(),
    setSwapTargetBoxId: vi.fn(),
    setTrainerDialogOpen: vi.fn(),
    setTrainAttr: vi.fn(),
    setTrainDifficulty: vi.fn(),
    setTrainSkill: vi.fn(),
    setTrainTrainerAttr: vi.fn(),
    setTrainTrainerSkill: vi.fn(),
    spending: { skillLimit: 2 },
    statusFeedback: null,
    swapTargetBoxId: null,
    team: [pkmn],
    trainAttr: 'strength',
    trainDifficulty: 2,
    trainSkill: 'brawl',
    trainTrainerAttr: 'clever',
    trainTrainerSkill: 'none',
    uiRole: 'player',
    updatePokemon: vi.fn(),
    updateTrainer: vi.fn(),
    ...overrides,
  } as unknown as TeamTabCtx;
}

describe('Team sub-tabs bilingual i18n (IT / EN)', () => {
  const initialRoomState = useRoomStore.getState();
  const initialGameState = useGameStore.getState();

  beforeEach(() => {
    resetLanguageStoreForTests();
    setEnMessagesForTests(enMessages);
    useRoomStore.setState(initialRoomState, true);
    useGameStore.setState(initialGameState, true);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    useRoomStore.setState(initialRoomState, true);
    useGameStore.setState(initialGameState, true);
  });

  describe('SquadraSubTab', () => {
    it('renders localized empty roster, trainer card, status tooltips, PlayerSummarySheet attrs, and edit mode controls in IT and EN', () => {
      const emptyCtx = makeBaseCtx({
        team: [],
        selectedPokemon: null,
        selectedSpecies: null,
      });

      setLanguage('it');
      const itEmpty = renderToStaticMarkup(
        createElement(SquadraSubTab, { ctx: emptyCtx, data: MOCK_DATA }),
      );
      expect(itEmpty).toContain('aria-label="Elenco squadra attiva"');
      expect(itEmpty).toContain('Scegli Primo Pokémon');
      expect(itEmpty).toContain('Entra in una Stanza Live');

      setLanguage('en');
      const enEmpty = renderToStaticMarkup(
        createElement(SquadraSubTab, { ctx: emptyCtx, data: MOCK_DATA }),
      );
      expect(enEmpty).toContain('aria-label="Active team roster"');
      expect(enEmpty).toContain('Choose First Pokémon');
      expect(enEmpty).toContain('Join a Live Room');

      const activeCtx = makeBaseCtx();

      setLanguage('it');
      const itActive = renderToStaticMarkup(
        createElement(SquadraSubTab, { ctx: activeCtx, data: MOCK_DATA }),
      );
      expect(itActive).toContain('Apri scheda Allenatore Ash');
      expect(itActive).toContain('2 Medaglie');
      expect(itActive).toContain('<title>Bruciatura 1°</title>');
      expect(itActive).toContain('Forza');
      expect(itActive).toContain('Attendi che il Master avvii una battaglia');

      setLanguage('en');
      const enActive = renderToStaticMarkup(
        createElement(SquadraSubTab, { ctx: activeCtx, data: MOCK_DATA }),
      );
      expect(enActive).toContain('Open Trainer sheet for Ash');
      expect(enActive).toContain('2 Badges');
      expect(enActive).toContain('HP 5/5');
      expect(enActive).toContain('<title>Burn 1</title>');
      expect(enActive).toContain('Strength');
      expect(enActive).toContain('Wait for the Master to start a battle');

      const editCtx = makeBaseCtx({ isEditMode: true });
      const enEdit = renderToStaticMarkup(
        createElement(SquadraSubTab, { ctx: editCtx, data: MOCK_DATA }),
      );
      expect(enEdit).toContain('Edit Mode: Sparky');
      expect(enEdit).toContain('Done Editing');
    });
  });

  describe('PcBoxSubTab', () => {
    it('renders localized empty box, withdraw, swap picker, and release confirmation in IT and EN', () => {
      const emptyCtx = makeBaseCtx({ effectiveSubTab: 'box', box: [] });

      setLanguage('it');
      const itEmpty = renderToStaticMarkup(
        createElement(PcBoxSubTab, { ctx: emptyCtx, data: MOCK_DATA }),
      );
      expect(itEmpty).toContain('aria-label="Box PC Pokémon"');
      expect(itEmpty).toContain('Torna alla Squadra');

      setLanguage('en');
      const enEmpty = renderToStaticMarkup(
        createElement(PcBoxSubTab, { ctx: emptyCtx, data: MOCK_DATA }),
      );
      expect(enEmpty).toContain('aria-label="Pokémon PC Box"');
      expect(enEmpty).toContain('PC Box (0)');
      expect(enEmpty).toContain('Back to Team');

      const boxed = makePokemon({ instanceId: 'box-1', nickname: 'Volt' });
      const fullTeam = Array.from({ length: 6 }, (_, i) =>
        makePokemon({ instanceId: `t-${i}`, nickname: `P${i}` }),
      );
      const swapCtx = makeBaseCtx({
        effectiveSubTab: 'box',
        box: [boxed],
        team: fullTeam,
        swapTargetBoxId: 'box-1',
      });

      const enSwap = renderToStaticMarkup(
        createElement(PcBoxSubTab, { ctx: swapCtx, data: MOCK_DATA }),
      );
      expect(enSwap).toContain('Team full (6/6)');
      expect(enSwap).toContain('Swap with:');
      expect(enSwap).toContain('Cancel');

      const releaseCtx = makeBaseCtx({
        effectiveSubTab: 'box',
        box: [boxed],
        confirmReleaseBoxId: 'box-1',
      });
      const enRelease = renderToStaticMarkup(
        createElement(PcBoxSubTab, { ctx: releaseCtx, data: MOCK_DATA }),
      );
      expect(enRelease).toContain('Release Volt?');
      expect(enRelease).toContain('Confirm');
    });
  });

  describe('LiveCompanionsSubTab', () => {
    it('renders localized live room copy, status tooltips, arena actions, and sorts trainer names with active locale collation', () => {
      const ctx = makeBaseCtx({
        effectiveSubTab: 'compagni',
        isLive: true,
        roomCode: 'LIVE77',
        roomPlayerId: 'self-player',
        roomRole: 'master',
      });

      useRoomStore.setState({
        roomDoc: {
          players: {
            'self-player': {
              playerId: 'self-player',
              trainerName: 'Self',
              role: 'master',
              trainerRank: 'rookie',
              team: [],
            },
            'p-zoe': {
              playerId: 'p-zoe',
              trainerName: 'Zoe',
              role: 'player',
              trainerRank: 'rookie',
              team: [
                makePokemon({
                  instanceId: 'z1',
                  nickname: 'Zap',
                  statuses: [
                    { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
                  ],
                }),
              ],
            },
            'p-anna': {
              playerId: 'p-anna',
              trainerName: 'Anna',
              role: 'player',
              trainerRank: 'standard',
              team: [],
            },
            'p-master': {
              playerId: 'p-master',
              trainerName: 'Zelda',
              role: 'master',
              trainerRank: 'ace',
              team: [],
            },
          },
        } as never,
      });

      setLanguage('it');
      const itHtml = renderToStaticMarkup(
        createElement(LiveCompanionsSubTab, { ctx, data: MOCK_DATA }),
      );
      expect(itHtml).toContain('Squadre nella Stanza Live (LIVE77)');
      expect(itHtml).toContain('3 altri partecipanti');
      expect(itHtml).toContain('Giocatore');
      expect(itHtml).toContain('<title>Paralisi</title>');
      expect(itHtml).toContain('Attaccante');
      expect(itHtml).toContain('Difensore');

      setLanguage('en');
      const enHtml = renderToStaticMarkup(
        createElement(LiveCompanionsSubTab, { ctx, data: MOCK_DATA }),
      );
      expect(enHtml).toContain('Teams in Live Room (LIVE77)');
      expect(enHtml).toContain('3 other participants');
      expect(enHtml).toContain('Player');
      expect(enHtml).toContain('No Pokémon on the team right now.');
      expect(enHtml).toContain('<title>Paralysis</title>');
      expect(enHtml).toContain('Attacker');
      expect(enHtml).toContain('Defender');

      // Master comes first, then players sorted alphabetically via compareLocalizedText
      const zeldaIdx = enHtml.indexOf('Zelda');
      const annaIdx = enHtml.indexOf('Anna');
      const zoeIdx = enHtml.indexOf('Zoe');
      expect(zeldaIdx).toBeGreaterThan(-1);
      expect(annaIdx).toBeGreaterThan(zeldaIdx);
      expect(zoeIdx).toBeGreaterThan(annaIdx);
    });
  });

  describe('EggsDaycareSubTab', () => {
    it('renders localized eggs panel, add form, and out-of-combat attribute/skill dropdowns in IT and EN', () => {
      const egg: PokemonEgg = {
        id: 'egg-1',
        label: 'Golden Egg',
        speciesId: 'pikachu',
        totalDays: 5,
        daysRemaining: 2,
        notes: 'Warm shell',
        createdAt: 1700000000000,
      };
      const ctx = makeBaseCtx({
        effectiveSubTab: 'uova',
        eggs: [egg],
        addEggFormOpen: true,
        isEggsPanelOpen: true,
      });

      setLanguage('it');
      const itHtml = renderToStaticMarkup(
        createElement(EggsDaycareSubTab, { ctx, data: MOCK_DATA }),
      );
      expect(itHtml).toContain('Uova Pokémon (1)');
      expect(itHtml).toContain('Nuovo Uovo Pokémon');
      expect(itHtml).toContain('⏳ 2 giorni alla schiusa');
      expect(itHtml).toContain('Sessione di Allenamento (p. 109)');
      expect(itHtml).toContain('All.: Acume');
      expect(itHtml).toContain('All.: Rissa');
      expect(itHtml).toContain('All.: Nessuna');
      expect(itHtml).toContain('Ritira dopo 2g');

      setLanguage('en');
      const enHtml = renderToStaticMarkup(
        createElement(EggsDaycareSubTab, { ctx, data: MOCK_DATA }),
      );
      expect(enHtml).toContain('Pokémon Eggs (1)');
      expect(enHtml).toContain('New Pokémon Egg');
      expect(enHtml).toContain('⏳ 2 days until hatch');
      expect(enHtml).toContain('3/5d');
      expect(enHtml).toContain('Hatch!');
      expect(enHtml).toContain('Training Session (p. 109)');
      expect(enHtml).toContain('Strength');
      expect(enHtml).toContain('Brawl');
      expect(enHtml).toContain('Tr.: Clever');
      expect(enHtml).toContain('Tr.: Brawl');
      expect(enHtml).toContain('Tr.: None');
      expect(enHtml).toContain('Difficulty 2 (+2 succ. TP bonus)');
      expect(enHtml).toContain('Train Sparky (+TP / Bond)');
      expect(enHtml).toContain('Rest / Camp (pp. 110–112)');
      expect(enHtml).toContain('Pick up after 2d');
    });
  });

  describe('static guardrails across all four sub-tabs', () => {
    it('omits frozen Italian maps and hardcoded Italian localeCompare', () => {
      const subTabs = [
        ['SquadraSubTab.tsx', squadraSource],
        ['PcBoxSubTab.tsx', pcBoxSource],
        ['LiveCompanionsSubTab.tsx', liveCompanionsSource],
        ['EggsDaycareSubTab.tsx', eggsDaycareSource],
      ] as const;

      for (const [name, src] of subTabs) {
        expect(src, `${name} must call useI18n()`).toMatch(/\buseI18n\s*\(/);
        expect(src, `${name} must not use STATUS_LABELS_IT`).not.toContain(
          'STATUS_LABELS_IT',
        );
        expect(src, `${name} must not use TRAINER_ATTR_LABELS_IT`).not.toContain(
          'TRAINER_ATTR_LABELS_IT',
        );
        expect(src, `${name} must not import PHYSICAL_ATTRS`).not.toMatch(
          /\bPHYSICAL_ATTRS\b/,
        );
        expect(src, `${name} must not import SOCIAL_ATTRS`).not.toMatch(
          /\bSOCIAL_ATTRS\b/,
        );
        expect(src, `${name} must not import SKILL_GROUPS`).not.toMatch(
          /\bSKILL_GROUPS\b/,
        );
        expect(src, `${name} must not hardcode localeCompare(..., 'it')`).not.toMatch(
          /localeCompare\s*\([^)]*['"]it['"]/,
        );
      }

      expect(liveCompanionsSource).toContain('compareLocalizedText(');
    });
  });
});
