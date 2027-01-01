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

import type { GameData } from '../../hooks/useGameData';
import { enMessages } from '../../i18n/en';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import type {
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';

const spies = vi.hoisted(() => ({
  calculateAccuracyPool: vi.fn(),
  calculateDamagePool: vi.fn(),
  getMoveEffectivenessPreview: vi.fn(),
  calculateCaptureParameters: vi.fn(),
  advanceTurn: vi.fn(),
  computeSelectedMoveFormulaPills: vi.fn(),
  useArenaDerivedState: vi.fn(),
}));

vi.mock('../../engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../engine')>();
  return {
    ...actual,
    calculateAccuracyPool: (...args: Parameters<typeof actual.calculateAccuracyPool>) => {
      spies.calculateAccuracyPool(...args);
      return actual.calculateAccuracyPool(...args);
    },
    calculateDamagePool: (...args: Parameters<typeof actual.calculateDamagePool>) => {
      spies.calculateDamagePool(...args);
      return actual.calculateDamagePool(...args);
    },
    getMoveEffectivenessPreview: (
      ...args: Parameters<typeof actual.getMoveEffectivenessPreview>
    ) => {
      spies.getMoveEffectivenessPreview(...args);
      return actual.getMoveEffectivenessPreview(...args);
    },
    calculateCaptureParameters: (
      ...args: Parameters<typeof actual.calculateCaptureParameters>
    ) => {
      spies.calculateCaptureParameters(...args);
      return actual.calculateCaptureParameters(...args);
    },
    advanceTurn: (...args: Parameters<typeof actual.advanceTurn>) => {
      spies.advanceTurn(...args);
      return actual.advanceTurn(...args);
    },
  };
});

vi.mock('./combatHelpers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./combatHelpers')>();
  return {
    ...actual,
    computeSelectedMoveFormulaPills: (
      ...args: Parameters<typeof actual.computeSelectedMoveFormulaPills>
    ) => {
      spies.computeSelectedMoveFormulaPills(...args);
      return actual.computeSelectedMoveFormulaPills(...args);
    },
  };
});

vi.mock('./useArenaDerivedState', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./useArenaDerivedState')>();
  return {
    ...actual,
    useArenaDerivedState: (
      ...args: Parameters<typeof actual.useArenaDerivedState>
    ) => {
      spies.useArenaDerivedState(...args);
      return actual.useArenaDerivedState(...args);
    },
  };
});

vi.mock('../../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useGameStore')>();
  const wrapped = ((selector?: (s: ReturnType<typeof actual.useGameStore.getState>) => unknown) => {
    const state = actual.useGameStore.getState();
    return selector ? selector(state) : state;
  }) as typeof actual.useGameStore;
  Object.assign(wrapped, actual.useGameStore);
  return {
    ...actual,
    useGameStore: wrapped,
  };
});

vi.mock('../../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useRoomStore')>();
  const wrapped = ((selector?: (s: ReturnType<typeof actual.useRoomStore.getState>) => unknown) => {
    const state = actual.useRoomStore.getState();
    return selector ? selector(state) : state;
  }) as typeof actual.useRoomStore;
  Object.assign(wrapped, actual.useRoomStore);
  return {
    ...actual,
    useRoomStore: wrapped,
  };
});

import arenaTabSource from '../ArenaTab.tsx?raw';
import masterArenaShellSource from './MasterArenaShell.tsx?raw';
import playerArenaShellSource from './PlayerArenaShell.tsx?raw';
import { ArenaTab } from '../ArenaTab';
import { ArenaMasterBanners } from './ArenaMasterBanners';
import { MasterArenaShell } from './MasterArenaShell';
import { PlayerArenaShell } from './PlayerArenaShell';
import type { ArenaMasterBannersCtx } from './masterUiTypes';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';

const WHOLE_ROOM_DOC_SELECTOR_RE =
  /useRoomStore\(\s*\(\s*\w+\s*\)\s*=>\s*\w+\.roomDoc\s*\)/;

function makeSpecies(id: string, nameIt: string, types: PokemonSpecies['types']): PokemonSpecies {
  return {
    id,
    dexNumber: id === 'pikachu' ? 25 : 1,
    name: nameIt,
    nameIt,
    types,
    recommendedRank: 'starter',
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 4 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 4 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 4 },
    },
    abilities: ['statico'],
    learnset: [],
  } as unknown as PokemonSpecies;
}

function makeMove(id: string, nameIt: string): MoveData {
  return {
    id,
    name: nameIt,
    nameIt,
    type: 'Electric',
    category: 'Special',
    power: 2,
    accuracyAttribute: 'dexterity',
    accuracySkill: 'channel',
    damageAttribute: 'special',
    target: 'Foe',
    priority: 0,
    effectIt: '',
    tags: [],
  } as unknown as MoveData;
}

function makePokemon(
  instanceId: string,
  speciesId: string,
  nickname: string,
  isWild = false,
): PokemonInstance {
  return {
    instanceId,
    speciesId,
    nickname,
    rank: 'starter',
    isWild,
    currentHp: 6,
    currentWill: 3,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    skills: {
      brawl: 1,
      channel: 2,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 0,
      stealth: 0,
      allure: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
      crafts: 0,
      lore: 0,
      medicine: 0,
      science: 0,
    },
    social: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    knownMoveIds: ['thunder-shock'],
    statuses: [],
    heldItem: null,
    ability: 'Static',
    loyalty: 2,
    happiness: 2,
    battlesWon: 0,
    notes: '',
  } as unknown as PokemonInstance;
}

function makeGameData(): GameData {
  const pikachu = makeSpecies('pikachu', 'Pikachu', ['Electric']);
  const rattata = makeSpecies('rattata', 'Rattata', ['Normal']);
  const thunderShock = makeMove('thunder-shock', 'Tuonoshock');
  const typeChart = {
    Electric: {
      nameIt: 'Elettro',
      color: '#FACC15',
      weaknesses: ['Ground'],
      resistances: ['Electric', 'Flying', 'Steel'],
      immunities: [],
    },
    Normal: {
      nameIt: 'Normale',
      color: '#A8A29E',
      weaknesses: ['Fight'],
      resistances: [],
      immunities: ['Ghost'],
    },
  } as unknown as TypeChart;
  return {
    pokedex: [pikachu, rattata],
    moves: [thunderShock],
    abilities: [],
    items: [],
    typeChart,
    speciesMap: {
      pikachu,
      rattata,
    },
    movesMap: {
      'thunder-shock': thunderShock,
    },
    abilitiesMap: {},
    itemsMap: {},
  };
}

function seedActiveBattle(uiRole: 'player' | 'master') {
  const ally = makePokemon('pk-ally', 'pikachu', 'Sparky', false);
  const foe = makePokemon('pk-foe', 'rattata', 'Rattata Selvatico', true);
  const currentArena = useGameStore.getState().arena;
  useGameStore.setState({
    uiRole,
    team: [ally],
    wildRoster: [foe],
    arena: {
      ...currentArena,
      battleStatus: 'active',
      attackerId: ally.instanceId,
      defenderId: foe.instanceId,
      round: 1,
      turnTracker: {
        active: true,
        round: 1,
        freeplayPaused: false,
        activeTurnRefId: ally.instanceId,
        entries: [
          {
            refId: ally.instanceId,
            displayName: ally.nickname,
            side: 'players',
            entityKind: 'pokemon',
            baseInitiative: 5,
            initiativeDie: 4,
            initiativeTotal: 9,
            actionsUsed: 0,
            turnCompleted: false,
            delayed: false,
          },
          {
            refId: foe.instanceId,
            displayName: foe.nickname,
            side: 'foes',
            entityKind: 'pokemon',
            baseInitiative: 4,
            initiativeDie: 3,
            initiativeTotal: 7,
            actionsUsed: 0,
            turnCompleted: false,
            delayed: false,
          },
        ],
      },
    },
  });
}

describe('ArenaTab role routing, lazy shell isolation, and Master hook gating', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    setLanguage('it');
    vi.spyOn(useGameStore, 'getInitialState').mockImplementation(() =>
      useGameStore.getState(),
    );
    vi.spyOn(useRoomStore, 'getInitialState').mockImplementation(() =>
      useRoomStore.getState(),
    );
    useGameStore.getState().resetLocalSession();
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
    vi.restoreAllMocks();
  });

  it('keeps ArenaTab as a thin lazy router with strict Player/Master module isolation', () => {
    expect(WHOLE_ROOM_DOC_SELECTOR_RE.test(arenaTabSource)).toBe(false);
    expect(arenaTabSource).toMatch(/const\s+PlayerArenaShell\s*=\s*lazy\(/);
    expect(arenaTabSource).toMatch(/const\s+MasterArenaShell\s*=\s*lazy\(/);
    expect(arenaTabSource).not.toMatch(/from\s+['"]\.\/PlayerArenaView['"]/);
    expect(arenaTabSource).not.toMatch(/from\s+['"]\.\/arena\/useArenaDerivedState['"]/);
    expect(arenaTabSource).not.toMatch(/MasterFightTab|MasterSwitchTab|MasterActionsTab|MasterControlsTab/);

    expect(playerArenaShellSource).not.toMatch(/useMasterArenaDerivedState/);
    expect(playerArenaShellSource).not.toMatch(
      /ArenaMasterBanners|ArenaTurnTrackerBar|ArenaReactionsAndPivot|ArenaBattleHud|MasterFightTab|MasterSwitchTab|MasterActionsTab|MasterControlsTab/,
    );

    expect(masterArenaShellSource).not.toMatch(/PlayerArenaView/);
    expect(masterArenaShellSource).not.toMatch(/playerArena/);
  });

  it('wires PlayerArenaShell onSelectAttackerRef to handleSelectSlotAsAttacker instead of handleSwitchCombatant', () => {
    expect(playerArenaShellSource).toMatch(/\bhandleSelectSlotAsAttacker\b/);
    expect(playerArenaShellSource).toMatch(
      /onSelectAttackerRef=\{handleSelectSlotAsAttacker\}/,
    );
    expect(playerArenaShellSource).not.toMatch(
      /onSelectAttackerRef=\{[^}]*handleSwitchCombatant/,
    );
  });

  it('renders ArenaIdleScreen in idle state without executing useArenaDerivedState or any Master preview helper', () => {
    const data = makeGameData();
    useGameStore.setState((state) => ({
      ...state,
      uiRole: 'master',
      arena: {
        ...state.arena,
        battleStatus: 'idle',
      },
    }));

    const html = renderToStaticMarkup(<ArenaTab data={data} />);

    expect(html).toContain('Arena');
    expect(spies.useArenaDerivedState).not.toHaveBeenCalled();
    expect(spies.calculateAccuracyPool).not.toHaveBeenCalled();
    expect(spies.calculateDamagePool).not.toHaveBeenCalled();
    expect(spies.getMoveEffectivenessPreview).not.toHaveBeenCalled();
    expect(spies.computeSelectedMoveFormulaPills).not.toHaveBeenCalled();
    expect(spies.calculateCaptureParameters).not.toHaveBeenCalled();
    expect(spies.advanceTurn).not.toHaveBeenCalled();
  });

  it('hides Prepare Master Encounters shortcuts for local Players on idle screen while keeping 1v1, 2v2, and Horde quick-start buttons', () => {
    setEnMessagesForTests(enMessages);
    setLanguage('en');

    const data = makeGameData();
    useGameStore.setState((state) => ({
      ...state,
      uiRole: 'player',
      arena: {
        ...state.arena,
        battleStatus: 'idle',
      },
    }));

    const playerHtml = renderToStaticMarkup(<ArenaTab data={data} />);

    expect(playerHtml).toContain('New 1v1 Battle');
    expect(playerHtml).toContain('>2v2<');
    expect(playerHtml).toContain('>Horde<');
    expect(playerHtml).not.toContain('Prepare Master Encounters');
    expect(playerHtml).not.toContain('>Wild Pokémon<');
    expect(playerHtml).not.toContain('>NPC<');

    useGameStore.setState((state) => ({
      ...state,
      uiRole: 'master',
    }));

    const masterHtml = renderToStaticMarkup(<ArenaTab data={data} />);

    expect(masterHtml).toContain('Prepare Master Encounters');
    expect(masterHtml).toContain('>Wild Pokémon<');
    expect(masterHtml).toContain('>NPC<');
  });

  it('skips Master-only preview helpers during PlayerArenaShell renders', () => {
    const data = makeGameData();
    seedActiveBattle('player');

    const html = renderToStaticMarkup(<PlayerArenaShell data={data} />);

    expect(html).toContain('Sparky');
    expect(html).not.toContain('Arena Master');
    expect(spies.calculateAccuracyPool).not.toHaveBeenCalled();
    expect(spies.calculateDamagePool).not.toHaveBeenCalled();
    expect(spies.getMoveEffectivenessPreview).not.toHaveBeenCalled();
    expect(spies.computeSelectedMoveFormulaPills).not.toHaveBeenCalled();
    expect(spies.calculateCaptureParameters).not.toHaveBeenCalled();
  });

  it('computes Master-only previews and renders all four Master console tabs in MasterArenaShell', () => {
    const data = makeGameData();
    seedActiveBattle('master');

    const html = renderToStaticMarkup(<MasterArenaShell data={data} />);

    expect(html).toContain('Arena Master');
    expect(html).toContain('Lotta');
    expect(html).toContain('Cambio');
    expect(html).toContain('Azioni &amp; Cattura');
    expect(html).toContain('Campo &amp; Regole');

    expect(spies.calculateAccuracyPool).toHaveBeenCalled();
    expect(spies.calculateDamagePool).toHaveBeenCalled();
    expect(spies.getMoveEffectivenessPreview).toHaveBeenCalled();
    expect(spies.computeSelectedMoveFormulaPills).toHaveBeenCalled();
    expect(spies.calculateCaptureParameters).toHaveBeenCalled();
    expect(spies.advanceTurn).toHaveBeenCalled();
  });

  it('renders ArenaTab live idle header and MasterArenaShell controls in English when language is en', () => {
    setEnMessagesForTests(enMessages);
    setLanguage('en');

    const data = makeGameData();
    useGameStore.setState((state) => ({
      ...state,
      uiRole: 'master',
      arena: {
        ...state.arena,
        battleStatus: 'idle',
      },
    }));
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'ABCD',
      role: 'master',
      playerId: 'master-1',
      isOnline: true,
      roomDoc: {
        arena: { battleStatus: 'idle' },
        players: {},
      } as unknown as ReturnType<typeof useRoomStore.getState>['roomDoc'],
    });

    const idleHtml = renderToStaticMarkup(<ArenaTab data={data} />);
    expect(idleHtml).toContain('Live Room ABCD');
    expect(idleHtml).toContain('Connected');
    expect(idleHtml).toContain('No battle in progress');
    expect(idleHtml).toContain('New 1v1 Battle');

    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
    });
    seedActiveBattle('master');
    const shellHtml = renderToStaticMarkup(<MasterArenaShell data={data} />);
    expect(shellHtml).toContain('Master Arena');
    expect(shellHtml).toContain('Weather:');
    expect(shellHtml).not.toContain('data-reset-guard="master-header"');
    expect(shellHtml).toContain('⚔️ Fight');
    expect(shellHtml).toContain('🔄 Switch');
    expect(shellHtml).toContain('🛡️ Actions &amp; Capture');
    expect(shellHtml).toContain('⚙️ Field &amp; Rules');
    expect(shellHtml.indexOf('aria-label="Latest event and combat log"')).toBeGreaterThan(
      shellHtml.indexOf('role="tabpanel"'),
    );
  });

  it('renders ArenaMasterBanners in English with localized ability, rank, and reward labels', () => {
    setEnMessagesForTests(enMessages);
    setLanguage('en');

    const data = makeGameData();
    data.abilitiesMap = {
      prepotenza: {
        id: 'prepotenza',
        name: 'Intimidate',
        nameIt: 'Prepotenza',
        effectIt: '',
      } as unknown as GameData['abilitiesMap'][string],
    };

    const ctx = {
      data,
      trainer: { name: 'Red' },
      isLive: false,
      activeDefenseMode: 'simple',
      activeWeather: 'none',
      activeBattlefield: { terrain: 'none' },
      pendingEntryAbilities: [
        {
          id: 'entry-1',
          combatantRefId: 'pk-ally',
          pokemonId: 'pk-ally',
          pokemonName: 'Growlithe',
          side: 'attacker',
          abilityId: 'prepotenza',
          abilityNameIt: 'Prepotenza',
          effectKind: 'intimidate',
          summaryIt: 'Growlithe (Prepotenza): applica −1 Forza agli avversari.',
        },
      ],
      victoryFormOverrides: null,
      setVictoryFormOverrides: vi.fn(),
      koNpcPrompt: null,
      roomPlayersList: [],
      defaultVictoryPlayerIds: [],
      victoryCandidate: {
        key: 'vic-1',
        reasonLabel: 'All NPC Pokémon fainted',
        summary: {
          encounterKind: 'npc',
          npcRank: 'ace',
          suggestedMoney: 300,
          suggestedTrainingPoints: 2,
          grantVictory: true,
          participantPokemonIds: ['pk-ally'],
        },
      },
      dismissedVictoryKey: null,
      setDismissedVictoryKey: vi.fn(),
      setMultiKoSelections: vi.fn(),
      victoryBusy: false,
      entryAbilityBusyId: null,
      multiKoBusy: false,
      combatantsById: {},
      battleSides: { format: '1v1', allies: [], foes: [] },
      multiKoQueue: [],
      effectiveMultiKoSelections: {},
      handleApplyPendingEntryAbility: vi.fn(),
      handleDismissPendingEntryAbility: vi.fn(),
      handleDeployNpcReplacement: vi.fn(),
      handleCompleteBattleWithRewards: vi.fn(),
      handleDeployAllMultiKoReplacements: vi.fn(),
    } as unknown as ArenaMasterBannersCtx;

    const html = renderToStaticMarkup(<ArenaMasterBanners ctx={ctx} />);
    expect(html).toContain('enters the field with');
    expect(html).toContain('Intimidate');
    expect(html).toContain('applies −1 Strength (non-stacking) to active foes.');
    expect(html).toContain('Apply');
    expect(html).toContain('Dismiss');
    expect(html).toContain('Battle End &amp; Rewards');
    expect(html).toContain('NPC Rank: Ace');
    expect(html).toContain('NPC Trainer Battle');
    expect(html).toContain('+TP (Training Points)');
    expect(html).toContain('Grant Rewards &amp; End Battle');
  });
});
