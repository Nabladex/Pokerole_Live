import { createElement, isValidElement, type ReactNode } from 'react';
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

import { calculateDerivedStats, createEmptyBattlefield } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  getLocalizedCoverLabel,
  getLocalizedEnvChallengeEffect,
  getLocalizedEnvChallengeLabel,
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import type {
  ArenaState,
  CombatantTurnEntry,
  MoveData,
  PendingReactionPrompt,
  PokemonInstance,
  PokemonSpecies,
  TurnTrackerState,
  TypeChart,
} from '../../types';
import { ArenaBattleHud, ArenaCombatLogSection } from './ArenaBattleHud';
import { ArenaReactionsAndPivot } from './ArenaReactionsAndPivot';
import { ArenaTurnTrackerBar } from './ArenaTurnTrackerBar';
import type {
  ArenaBattleHudCtx,
  ArenaCombatLogSectionCtx,
  ArenaReactionsAndPivotCtx,
  ArenaTurnTrackerBarCtx,
} from './masterUiTypes';

function makeSpecies(
  id: string,
  name: string,
  nameIt: string,
  types: PokemonSpecies['types'],
): PokemonSpecies {
  return {
    id,
    dexNumber: id === 'pikachu' ? 25 : id === 'charmander' ? 4 : 1,
    name,
    nameIt,
    types,
    baseHp: 4,
    attributes: {
      strength: { min: 2, max: 5 },
      dexterity: { min: 3, max: 6 },
      vitality: { min: 2, max: 5 },
      special: { min: 2, max: 5 },
      insight: { min: 2, max: 5 },
    },
    abilities: ['static'],
    hiddenAbility: null,
    recommendedRank: 'starter',
    heightMeters: 0.6,
    weightKg: 8.5,
    evolutions: [],
    learnset: [],
  } as unknown as PokemonSpecies;
}

function makeMove(
  id: string,
  name: string,
  nameIt: string,
  overrides: Record<string, unknown> = {},
): MoveData {
  return {
    id,
    name,
    nameIt,
    type: 'Electric',
    category: 'Special',
    power: 3,
    accuracy1: 'Dexterity',
    accuracy2: 'Channel',
    damage1: 'Special',
    target: 'Foe',
    effect: '',
    effectIt: '',
    description: '',
    descriptionIt: '',
    ...overrides,
  } as unknown as MoveData;
}

function makePokemon(
  instanceId: string,
  speciesId: string,
  nickname: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId,
    nickname,
    rank: 'starter',
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
    },
    social: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    currentHp: 6,
    currentWill: 4,
    happiness: 2,
    loyalty: 2,
    battlesWon: 0,
    abilityId: 'static',
    nature: 'Modesta',
    knownMoveIds: ['volt-switch', 'protect'],
    statuses: [],
    heldItem: undefined,
    isWild: false,
    ...overrides,
  } as unknown as PokemonInstance;
}

const pikachuSpecies = makeSpecies('pikachu', 'Pikachu', 'Pikachu', ['Electric']);
const charmanderSpecies = makeSpecies('charmander', 'Charmander', 'Charmander', ['Fire']);
const bulbasaurSpecies = makeSpecies('bulbasaur', 'Bulbasaur', 'Bulbasaur', ['Grass']);

const voltSwitchMove = makeMove('volt-switch', 'Volt Switch', 'Invertivolt');
const solarBeamMove = makeMove('solar-beam', 'Solar Beam', 'Solarraggio', {
  type: 'Grass',
});
const digMove = makeMove('dig', 'Dig', 'Fossa', { type: 'Ground' });
const protectMove = makeMove('protect', 'Protect', 'Protezione', {
  type: 'Normal',
  category: 'Support',
});
const thunderboltMove = makeMove('thunderbolt', 'Thunderbolt', 'Fulmine');

const mockGameData: GameData = {
  pokedex: [pikachuSpecies, charmanderSpecies, bulbasaurSpecies],
  speciesMap: {
    pikachu: pikachuSpecies,
    charmander: charmanderSpecies,
    bulbasaur: bulbasaurSpecies,
  },
  moves: [voltSwitchMove, solarBeamMove, digMove, protectMove, thunderboltMove],
  movesMap: {
    'volt-switch': voltSwitchMove,
    'solar-beam': solarBeamMove,
    dig: digMove,
    protect: protectMove,
    thunderbolt: thunderboltMove,
  },
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
  typeChart: {} as TypeChart,
} as unknown as GameData;

function makeHudCtx(overrides: Partial<ArenaBattleHudCtx> = {}): ArenaBattleHudCtx {
  const atk = makePokemon('atk-1', 'pikachu', 'Pikachu', {
    statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
  });
  const def = makePokemon('def-1', 'bulbasaur', 'Bulbasaur', { isWild: true });
  const battlefield = {
    ...createEmptyBattlefield(),
    battleFormat: '1v1' as const,
    allySideIds: ['atk-1'],
    foeSideIds: ['def-1'],
    terrain: 'electric' as const,
    terrainStartedRound: 1,
    defenderCover: 'half' as const,
    envChallenge: 'fog-darkness' as const,
  };
  const arena: ArenaState = {
    battleStatus: 'active',
    round: 2,
    attackerId: 'atk-1',
    defenderId: 'def-1',
    attackerModifiers: {
      strength: 2,
      accuracy: -1,
      spDefense: -2,
    },
    defenderModifiers: {},
    attackerModifierChannels: {},
    defenderModifierChannels: {},
    modifiersByRefId: {
      'atk-1': {
        strength: 2,
        accuracy: -1,
        spDefense: -2,
      },
    },
    modifierChannelsByRefId: {},
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    combatLog: [
      {
        id: 'log-1',
        round: 2,
        timestamp: '12:00:00',
        kind: 'info',
        text: 'Pikachu usa Fulmine (5 successi)',
      },
    ],
    battlefield,
  };

  return {
    data: mockGameData,
    trainer: {
      name: 'Ash',
      rank: 'starter',
      money: 1500,
      badges: 0,
      inventory: {},
      megaCharges: 0,
    },
    isLive: false,
    activeDefenseMode: 'tabletop',
    activeWeather: 'rain',
    activeArena: arena,
    activeBattlefield: battlefield,
    activeNpcRoster: [],
    npcByPokemonId: new Map(),
    roomCombatants: [],
    roomCombatantByRefId: new Map(),
    attacker: atk,
    defender: def,
    attackerRefId: 'atk-1',
    defenderRefId: 'def-1',
    attackerSpecies: pikachuSpecies,
    defenderSpecies: bulbasaurSpecies,
    combatantsById: {
      'atk-1': atk,
      'def-1': def,
    },
    battleSides: {
      format: '1v1',
      allySideIds: ['atk-1'],
      foeSideIds: ['def-1'],
      allActiveIds: ['atk-1', 'def-1'],
    },
    activeTurnTracker: {
      active: true,
      round: 2,
      entries: [],
      activeTurnRefId: null,
      freeplayPaused: false,
    },
    activeTurnEntry: null,
    activeRedirections: [],
    resolvedMoveTargets: {
      targetRefIds: ['def-1'],
      isMultiTarget: false,
      rankMaxTargets: 1,
      overRankCap: false,
      redirectionNotes: [],
    },
    attackerDerived: calculateDerivedStats(atk, pikachuSpecies, 'tabletop'),
    defenderDerived: calculateDerivedStats(def, bulbasaurSpecies, 'tabletop'),
    trickRoomActive: true,
    terrainRoundsLeft: 4,
    addAllyRefId: '',
    setAddAllyRefId: vi.fn(),
    addFoeRefId: '',
    setAddFoeRefId: vi.fn(),
    allyBenchCandidates: [],
    foeBenchCandidates: [],
    setArenaModifier: vi.fn(),
    setRoomModifier: vi.fn(async () => undefined),
    resetArenaModifiers: vi.fn(),
    resetRoomModifiers: vi.fn(async () => undefined),
    mutateCombatantPokemon: vi.fn(),
    logCombatEvent: vi.fn(),
    applyHeldBerryCheck: (pokemon: PokemonInstance) => ({
      pokemon,
      consumed: false,
      logText: '',
    }),
    handleChangeBattleFormat: vi.fn(),
    handleAddSlotToSide: vi.fn(),
    handleRemoveSlotFromSide: vi.fn(),
    handleSelectSlotAsAttacker: vi.fn(),
    handleToggleManualTarget: vi.fn(),
    showCombatLogDrawer: true,
    setShowCombatLogDrawer: vi.fn(),
    clearCombatLog: vi.fn(),
    clearRoomLog: vi.fn(),
    ...overrides,
  } as unknown as ArenaBattleHudCtx;
}

function makeTurnTrackerCtx(
  overrides: Partial<ArenaTurnTrackerBarCtx> = {},
): ArenaTurnTrackerBarCtx {
  const atk = makePokemon('atk-1', 'pikachu', 'Pikachu', {
    chargingMove: {
      moveId: 'solar-beam',
      moveNameIt: 'Solarraggio',
      startedRound: 2,
    },
  });
  const def = makePokemon('def-1', 'bulbasaur', 'Bulbasaur', {
    isWild: true,
    outOfRange: {
      zone: 'underground',
      moveId: 'dig',
      moveNameIt: 'Fossa',
      startedRound: 2,
    },
  });
  const activeEntry: CombatantTurnEntry = {
    refId: 'atk-1',
    displayName: 'Pikachu',
    side: 'ally',
    baseInitiative: 4,
    initiativeDie: 6,
    initiativeTotal: 12,
    actionsUsed: 1,
    hasActedThisRound: false,
    delayed: false,
    isTrainer: false,
  } as unknown as CombatantTurnEntry;
  const foeEntry: CombatantTurnEntry = {
    refId: 'def-1',
    displayName: 'Bulbasaur',
    side: 'foe',
    baseInitiative: 3,
    initiativeDie: 5,
    initiativeTotal: 8,
    actionsUsed: 0,
    hasActedThisRound: false,
    delayed: false,
    isTrainer: false,
  } as unknown as CombatantTurnEntry;
  const tracker: TurnTrackerState = {
    active: true,
    round: 2,
    activeTurnRefId: 'atk-1',
    entries: [activeEntry, foeEntry],
    freeplayPaused: false,
  };
  const battlefield = createEmptyBattlefield();

  return {
    data: mockGameData,
    trainer: {
      name: 'Ash',
      rank: 'starter',
      money: 1500,
      badges: 0,
      inventory: {},
      megaCharges: 0,
    },
    isLive: false,
    activeDefenseMode: 'tabletop',
    activeArena: {
      battleStatus: 'active',
      round: 2,
      attackerId: 'atk-1',
      defenderId: 'def-1',
      attackerModifiers: {},
      defenderModifiers: {},
      attackerModifierChannels: {},
      defenderModifierChannels: {},
      modifiersByRefId: {},
      modifierChannelsByRefId: {},
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      combatLog: [],
      battlefield,
    },
    activeBattlefield: battlefield,
    activeNpcRoster: [],
    roomCombatants: [],
    allLocalCombatants: [atk, def],
    attacker: atk,
    defender: def,
    attackerRefId: 'atk-1',
    defenderRefId: 'def-1',
    attackerSpecies: pikachuSpecies,
    defenderSpecies: bulbasaurSpecies,
    activeTurnTracker: tracker,
    isTrackerAutoCounting: true,
    sortedTurnEntries: [activeEntry, foeEntry],
    activeTurnEntry: activeEntry,
    attackerTurnEntry: activeEntry,
    activeNpcTrainer: null,
    roomPlayersList: [],
    canAdvanceCurrentTurn: true,
    scheduleBannerScroll: vi.fn(),
    resolveTrainerEntryHp: vi.fn(() => null),
    resolveCombatantByRef: vi.fn((refId: string) => (refId === 'atk-1' ? atk : def)),
    handleStartBattleRollInitiatives: vi.fn(),
    addCombatantRefId: '',
    setAddCombatantRefId: vi.fn(),
    switchLimitWarning: 'Limite cambi raggiunto per questo round.',
    setSwitchLimitWarning: vi.fn(),
    hpByRefId: new Map([
      ['atk-1', { current: 6, max: 6 }],
      ['def-1', { current: 6, max: 6 }],
    ]),
    nextTurnPreview: {
      entry: foeEntry,
      isNewRound: false,
    },
    handleToggleTrickRoom: vi.fn(),
    handleToggleFreeplayPause: vi.fn(),
    handleAddCombatantToTracker: vi.fn(),
    handleRemoveCombatantFromTracker: vi.fn(),
    handleAdjustTrackerActions: vi.fn(),
    handleDelayActiveTurn: vi.fn(),
    handleJumpToTurn: vi.fn(),
    handleCompleteTurn: vi.fn(),
    handleConsumeBlockingStatusAndAdvance: vi.fn(),
    handleEndRound: vi.fn(),
    handleResolveHitOneTap: vi.fn(),
    handleSelectSlotAsAttacker: vi.fn(),
    setMasterArenaTab: vi.fn(),
    resolveMasterOwnerLabel: vi.fn(() => 'Ash'),
    selectedMove: thunderboltMove,
    resolveHitBusy: false,
    masterTurnBanner: {
      phase: 'active_turn',
      tone: 'action_you',
      actionRequiredByMe: true,
      masterCanOverride: false,
      headlineIt: 'Turno di Pikachu — scegli mossa',
      subtextIt: 'Azione 1 disponibile nel Round 2.',
      actorRefId: 'atk-1',
      actorName: 'Pikachu',
      ownerLabel: 'Ash',
      actionsUsed: 1,
      maxActions: 5,
      actionPenaltyDice: 1,
      nextActionRequiredSuccesses: 2,
      needsAttackerSync: false,
      isMyControlledActor: true,
      primaryReactionPromptId: null,
    },
    masterBannerTone: {
      container: 'border-amber-500 bg-amber-950/30 text-amber-200',
      badge: 'bg-amber-500/20 text-amber-200',
      cta: 'bg-amber-500 text-black',
    },
    trickRoomActive: false,
    ...overrides,
  } as unknown as ArenaTurnTrackerBarCtx;
}

function makeReactionsCtx(
  overrides: Partial<ArenaReactionsAndPivotCtx> = {},
): ArenaReactionsAndPivotCtx {
  const atk = makePokemon('atk-1', 'pikachu', 'Pikachu');
  const bench = makePokemon('atk-2', 'charmander', 'Charmander');
  const def = makePokemon('def-1', 'bulbasaur', 'Bulbasaur', {
    isWild: true,
    knownMoveIds: ['protect'],
  });
  const parallelPrompt1: PendingReactionPrompt = {
    id: 'pr-1',
    attackerRefId: 'atk-1',
    attackerName: 'Pikachu',
    defenderRefId: 'def-1',
    defenderName: 'Bulbasaur',
    defenderOwnerId: 'wild',
    moveId: 'thunderbolt',
    moveName: 'Fulmine',
    accuracySuccesses: 3,
    isNeverMiss: false,
    status: 'resolved',
    reactionChoice: 'clash',
    reactionNegatedHit: false,
    reactionSummary: 'Scontro perso per 1 successo',
    createdAt: 1700000000000,
  };
  const parallelPrompt2: PendingReactionPrompt = {
    id: 'pr-2',
    attackerRefId: 'atk-1',
    attackerName: 'Pikachu',
    defenderRefId: 'def-2',
    defenderName: 'Zubat',
    defenderOwnerId: 'wild',
    moveId: 'thunderbolt',
    moveName: 'Fulmine',
    accuracySuccesses: 3,
    isNeverMiss: false,
    status: 'pending',
    createdAt: 1700000000001,
  };

  return {
    data: mockGameData,
    roomPlayerId: 'master',
    isLive: false,
    activeArena: {
      battleStatus: 'active',
      round: 2,
      attackerId: 'atk-1',
      defenderId: 'def-1',
      attackerModifiers: {},
      defenderModifiers: {},
      attackerModifierChannels: {},
      defenderModifierChannels: {},
      modifiersByRefId: {},
      modifierChannelsByRefId: {},
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      combatLog: [],
      battlefield: createEmptyBattlefield(),
    },
    activeBattlefield: createEmptyBattlefield(),
    groupedRoomCombatants: [],
    groupedLocalCombatants: [
      { key: 'team', label: 'Team', items: [atk, bench] },
    ],
    attacker: atk,
    defender: def,
    attackerSpecies: pikachuSpecies,
    combatDisobedienceInfo: {
      required: true,
      disobedienceLevel: 2,
      difficulty: 2,
      reasonIt: 'Lealtà insufficiente per il rango attuale.',
    },
    effectiveReactionResult: null,
    selectedMove: voltSwitchMove,
    pendingPivotSwitch: {
      side: 'attacker',
      fromRefId: 'atk-1',
      fromNickname: 'Pikachu',
      moveNameIt: 'Invertivolt',
      passesStatBoosts: false,
      savedActionNumber: 2,
      savedModifiers: {},
      savedInit: null,
      isBatonPass: true,
      batonPassPayload: {
        statModifiers: { strength: 1 },
        summaryNotesIt: ['Trasferisce +1 Forza e Sostituto'],
      },
      outgoingPokemonId: 'atk-1',
    },
    setPendingPivotSwitch: vi.fn(),
    pendingEmergencyPivot: null,
    setPendingEmergencyPivot: vi.fn(),
    resolveHitBusy: false,
    battleSides: {
      format: '2v2',
      allySideIds: ['atk-1'],
      foeSideIds: ['def-1', 'def-2'],
      allActiveIds: ['atk-1', 'def-1', 'def-2'],
    },
    activePendingReactions: [parallelPrompt1, parallelPrompt2],
    defenderDerived: calculateDerivedStats(def, bulbasaurSpecies, 'tabletop'),
    emergencyPivotCandidates: [],
    resolveActivePendingReaction: vi.fn(),
    handleQuickResolveParallelReaction: vi.fn(),
    handleClearParallelReactions: vi.fn(),
    handleSwitchCombatant: vi.fn(),
    handleCompleteEmergencyPivot: vi.fn(),
    handleReaction: vi.fn(),
    handleUseDefenderReactionMove: vi.fn(),
    handleRollCombatDisobedience: vi.fn(),
    isMasterViewAdmin: true,
    isMasterPromptDefenderNpcOrWild: vi.fn(() => true),
    resolveMasterOwnerLabel: vi.fn(() => 'Selvatico'),
    ...overrides,
  } as unknown as ArenaReactionsAndPivotCtx;
}

function findElementInTree(
  node: ReactNode,
  predicate: (el: { type: unknown; props: Record<string, unknown> }) => boolean,
): { type: unknown; props: Record<string, unknown> } | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElementInTree(child, predicate);
      if (found) return found;
    }
    return null;
  }
  if (isValidElement(node)) {
    const props = (node.props ?? {}) as Record<string, unknown>;
    const candidate = { type: node.type, props };
    if (predicate(candidate)) return candidate;
    return findElementInTree(props.children as ReactNode, predicate);
  }
  return null;
}

describe('Master Arena HUD, Turn Tracker & Reactions/Pivot i18n', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
    setLanguage('it');
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
  });

  describe('ArenaBattleHud & ArenaCombatLogSection', () => {
    it('renders localized EN HUD labels, statuses, weather, terrain, cover, env challenge, and stat chips without lang="it"', () => {
      setLanguage('en');
      const ctx = makeHudCtx();
      const html = renderToStaticMarkup(createElement(ArenaBattleHud, { ctx }));

      expect(html).toContain('BATTLEFIELD');
      expect(html).toContain('HP');
      expect(html).toContain('Will');
      expect(html).toContain('Paralysis');
      expect(html).toContain('Weather: Rain');
      expect(html).toContain('Terrain: Electric Terrain (4R)');
      expect(html).toContain(getLocalizedCoverLabel('half', 'en'));
      expect(html).toContain(
        getLocalizedEnvChallengeLabel('fog-darkness', 'en'),
      );
      expect(html).toContain(
        `title="${getLocalizedEnvChallengeEffect('fog-darkness', 'en')}"`,
      );
      expect(html).not.toContain('Riparo 1/2');
      expect(html).toContain('STR +2');
      expect(html).toContain('ACC -1');
      expect(html).toContain('SP.D -2');
      expect(html).not.toContain('lang="it"');

      const logCtx: ArenaCombatLogSectionCtx = {
        isLive: false,
        activeArena: ctx.activeArena,
        showCombatLogDrawer: true,
        setShowCombatLogDrawer: vi.fn(),
        clearCombatLog: vi.fn(),
        clearRoomLog: vi.fn(),
      };
      const logHtml = renderToStaticMarkup(
        createElement(ArenaCombatLogSection, { ctx: logCtx }),
      );
      expect(logHtml).toContain('Log &amp; Dice (1)');
      expect(logHtml).toContain('Latest event and combat log');
    });

    it('preserves Italian HUD labels without lang="it" fallback attributes in IT mode', () => {
      setLanguage('it');
      const ctx = makeHudCtx();
      const html = renderToStaticMarkup(createElement(ArenaBattleHud, { ctx }));

      expect(html).toContain('CAMPO DI LOTTA');
      expect(html).toContain('PS');
      expect(html).toContain('PV');
      expect(html).toContain('Paralisi');
      expect(html).toContain('Meteo: Pioggia');
      expect(html).toContain('Campo: Campo Elettrico (4R)');
      expect(html).toContain(getLocalizedCoverLabel('half', 'it'));
      expect(html).toContain(
        getLocalizedEnvChallengeLabel('fog-darkness', 'it'),
      );
      expect(html).toContain('FOR +2');
      expect(html).toContain('PREC -1');
      expect(html).toContain('DIF.S -2');
      expect(html).not.toContain('lang="it"');
    });
  });

  describe('ArenaTurnTrackerBar', () => {
    it('renders EN turn tracker labels, localized banner, and localized charging/out-of-range moves without lang="it"', () => {
      setLanguage('en');
      const ctx = makeTurnTrackerCtx({
        switchLimitWarning:
          '⚠️ Switch #3 this Round for Pikachu (exceeds 2 free switches per Round — non-blocking note).',
      });
      const html = renderToStaticMarkup(
        createElement(ArenaTurnTrackerBar, { ctx }),
      );

      expect(html).toContain('Turn Control');
      expect(html).toContain('Next:');
      expect(html).toContain('Close Round (R2)');
      expect(html).toContain('Turn tools');
      expect(html).toContain('Solar Beam');
      expect(html).toContain('Dig');
      expect(html).toContain("It&#x27;s Pikachu&#x27;s turn (Round 2)");
      expect(html).toContain('Actions used: 1/5');
      expect(html).toContain('Action diff. 2 successes');
      expect(html).not.toContain('Turno di Pikachu — scegli mossa');
      expect(html).not.toContain('lang="it"');
    });

    it('renders IT turn tracker labels and Italian move names without lang="it" attributes', () => {
      setLanguage('it');
      const ctx = makeTurnTrackerCtx();
      const html = renderToStaticMarkup(
        createElement(ArenaTurnTrackerBar, { ctx }),
      );

      expect(html).toContain('Regia Turno');
      expect(html).toContain('Dopo:');
      expect(html).toContain('Chiudi Round (R2)');
      expect(html).toContain('Strumenti turno');
      expect(html).toContain('Solarraggio');
      expect(html).toContain('Fossa');
      expect(html).not.toContain('lang="it"');
    });
  });

  describe('ArenaReactionsAndPivot', () => {
    it('renders EN parallel reactions, localized pivot move name, reaction outcome, and Baton Pass notes without lang="it"', () => {
      setLanguage('en');
      const ctx = makeReactionsCtx();
      const html = renderToStaticMarkup(
        createElement(ArenaReactionsAndPivot, { ctx }),
      );

      expect(html).toContain('Parallel Reactions (1/2 resolved)');
      expect(html).toContain('Thunderbolt');
      expect(html).toContain('Dodge');
      expect(html).toContain('Shield');
      expect(html).toContain('Take Hit');
      expect(html).toContain('Pending Pivot Switch (Volt Switch) — Pikachu');
      expect(html).toContain('Baton Pass');
      expect(html).toContain('Clash failed');
      expect(html).toContain('Transferred stat boosts (Strength +1)');
      expect(html).not.toContain('Scontro perso per 1 successo');
      expect(html).not.toContain('Trasferisce +1 Forza e Sostituto');
      expect(html).not.toContain('lang="it"');
    });

    it('renders IT reaction & pivot labels without lang="it" attributes', () => {
      setLanguage('it');
      const ctx = makeReactionsCtx();
      const html = renderToStaticMarkup(
        createElement(ArenaReactionsAndPivot, { ctx }),
      );

      expect(html).toContain('Reazioni in Parallelo (1/2 risolte)');
      expect(html).toContain('Fulmine');
      expect(html).toContain('Cambio Pivot pendente (Invertivolt) — Pikachu');
      expect(html).not.toContain('lang="it"');
    });

    it('preserves canonical pivotMoveNameIt in handleSwitchCombatant payload when switching in EN locale', () => {
      setLanguage('en');
      const handleSwitchCombatant = vi.fn();
      const ctx = makeReactionsCtx({ handleSwitchCombatant });

      const innerComponent = (
        ArenaReactionsAndPivot as unknown as {
          type: (props: { ctx: ArenaReactionsAndPivotCtx }) => ReactNode;
        }
      ).type;
      let capturedTree: ReactNode = null;
      const Capture = () => {
        capturedTree = innerComponent({ ctx });
        return null;
      };
      renderToStaticMarkup(createElement(Capture));

      const pivotSelect = findElementInTree(
        capturedTree,
        (el) =>
          el.type === 'select' &&
          el.props['aria-label'] === 'Choose Pivot replacement',
      );
      expect(pivotSelect).not.toBeNull();
      const onChange = pivotSelect!.props.onChange as (e: {
        target: { value: string };
      }) => void;
      onChange({ target: { value: 'atk-2' } });

      expect(handleSwitchCombatant).toHaveBeenCalledTimes(1);
      expect(handleSwitchCombatant).toHaveBeenCalledWith(
        'attacker',
        'atk-2',
        expect.objectContaining({
          isPivot: true,
          pivotMoveNameIt: 'Invertivolt',
        }),
      );
    });
  });
});
