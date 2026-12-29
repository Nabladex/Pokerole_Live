import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyBattlefield } from '../../engine';
import {
  formatLocalizedTime,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import type {
  ArenaState,
  PokemonInstance,
  PokemonSpecies,
} from '../../types';
import {
  makeTestPokemon,
  makeTestRoomDoc,
  resetFirestoreAndAuthMocks,
} from '../../services/firestoreTestHarness';
import type { ArenaDerivedState } from './useArenaDerivedState';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(async (..._args: unknown[]) => undefined),
  onSnapshot: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: {
    currentUser: { uid: 'test-anon-uid' } as { uid: string } | null,
  },
  signInAnonymously: vi.fn(async () => {
    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
    return { user: { uid: 'test-anon-uid' } };
  }),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: firestoreMocks.runTransaction,
    updateDoc: firestoreMocks.updateDoc,
    setDoc: firestoreMocks.setDoc,
    onSnapshot: firestoreMocks.onSnapshot,
  };
});

vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>();
  return {
    ...actual,
    initializeAuth: () => authMocks.authInstance,
    signInAnonymously: (...args: unknown[]) =>
      authMocks.signInAnonymously(...(args as [])),
  };
});

const hookState = vi.hoisted(() => {
  const states: unknown[] = [];
  const refs: Array<{ current: unknown }> = [];
  let stateCursor = 0;
  let refCursor = 0;

  return {
    reset() {
      states.length = 0;
      refs.length = 0;
      stateCursor = 0;
      refCursor = 0;
    },
    beginRender() {
      stateCursor = 0;
      refCursor = 0;
    },
    useState<T>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
      const idx = stateCursor++;
      if (idx >= states.length) {
        states.push(
          typeof initial === 'function' ? (initial as () => T)() : initial,
        );
      }
      const setter = (next: T | ((prev: T) => T)) => {
        const prev = states[idx] as T;
        states[idx] =
          typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
      };
      return [states[idx] as T, setter];
    },
    useRef<T>(initial: T): { current: T } {
      const idx = refCursor++;
      if (idx >= refs.length) {
        refs.push({ current: initial });
      }
      return refs[idx] as { current: T };
    },
    useMemo<T>(factory: () => T): T {
      return factory();
    },
  };
});

vi.mock('react', () => ({
  useState: hookState.useState,
  useRef: hookState.useRef,
  useMemo: hookState.useMemo,
  useCallback: <T>(fn: T) => fn,
  useEffect: () => undefined,
  useSyncExternalStore: <T>(_subscribe: unknown, getSnapshot: () => T) =>
    getSnapshot(),
}));

import { useRoomStore } from '../../store/useRoomStore';
import { useArenaReactionsAndSwitch } from './useArenaReactionsAndSwitch';

const invokeArenaReactionsAndSwitch = useArenaReactionsAndSwitch;

function makeSpecies(id: string, name: string, types: PokemonSpecies['types']): PokemonSpecies {
  return {
    id,
    dexNumber: 1,
    name,
    nameIt: name,
    types,
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 4 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 4 },
      special: { min: 1, max: 4 },
      insight: { min: 1, max: 4 },
    },
    abilities: ['Blaze'],
    recommendedRank: 'starter',
    moves: [],
  } as unknown as PokemonSpecies;
}

function setupLiveRoomTxMock(
  doc: ReturnType<typeof makeTestRoomDoc>,
  mode: 'master' | 'player',
) {
  const txUpdates: Array<Record<string, unknown>> = [];
  const intentWrites: Array<Record<string, unknown>> = [];

  firestoreMocks.setDoc.mockImplementation(
    async (_ref: unknown, data: unknown) => {
      if (data && typeof data === 'object') {
        intentWrites.push(data as Record<string, unknown>);
      }
      return undefined;
    },
  );
  firestoreMocks.runTransaction.mockImplementation(
    async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        get: vi.fn(async () => ({
          exists: () => true,
          data: () => structuredClone(doc),
        })),
        set: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
          intentWrites.push(data);
        }),
        update: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
          txUpdates.push(data);
        }),
      };
      return cb(tx);
    },
  );

  useRoomStore.setState({
    roomCode: 'PIKA-4821',
    role: mode,
    playerId: mode === 'master' ? 'master-1' : 'plr_alice',
    status: 'connected',
    roomDoc: structuredClone(doc),
    errorMessage: null,
  });

  return { txUpdates, intentWrites };
}

function buildSwitchFixture(params: {
  isLive: boolean;
  outgoing: PokemonInstance;
  incoming: PokemonInstance;
  defender: PokemonInstance;
}) {
  const outgoingRefId = `plr_alice:${params.outgoing.instanceId}`;
  const incomingRefId = `plr_alice:${params.incoming.instanceId}`;
  const defenderRefId = `wild:${params.defender.instanceId}`;
  const bulbaSpecies = makeSpecies('bulbasaur', 'Bulbasaur', ['Grass', 'Poison']);
  const charSpecies = makeSpecies('charmander', 'Charmander', ['Fire']);
  const ratSpecies = makeSpecies('rattata', 'Rattata', ['Normal']);

  const activeBattlefield = {
    ...createEmptyBattlefield(),
    terrain: 'none' as const,
    weatherRoundsLeft: 3,
    attackerHazards: ['stealth-rock', 'sticky-web'] as Array<
      'stealth-rock' | 'sticky-web'
    >,
    defenderHazards: [],
    allySideIds: [outgoingRefId],
    foeSideIds: [defenderRefId],
  };

  const activeTurnTracker = {
    active: true,
    freeplayPaused: false,
    round: 1,
    activeTurnRefId: outgoingRefId,
    entries: [
      {
        refId: outgoingRefId,
        ownerId: 'plr_alice',
        displayName: params.outgoing.nickname,
        side: 'players' as const,
        baseInitiative: 4,
        initiativeDie: 3,
        initiativeTotal: 7,
        actionsUsed: 1,
        switchesUsedThisRound: 0,
        turnCompleted: false,
        delayed: false,
        entityKind: 'pokemon' as const,
      },
    ],
  };

  const activeArena: ArenaState = {
    battleStatus: 'active',
    round: 1,
    attackerId: outgoingRefId,
    defenderId: defenderRefId,
    attackerActionNumber: 2,
    defenderActionNumber: 1,
    attackerModifiers: { strength: 2, dexterity: 1, special: 2 },
    defenderModifiers: {},
    attackerModifierChannels: {
      strength: { buff: 2, debuff: 0 },
      dexterity: { buff: 1, debuff: 0 },
      special: { buff: 2, debuff: 0 },
    },
    defenderModifierChannels: {},
    pendingReaction: null,
    pendingReactions: [],
    combatLog: [],
    battlefield: activeBattlefield,
    turnTracker: activeTurnTracker,
  };

  const spies = {
    setRoomAttacker: vi.fn(),
    setRoomDefender: vi.fn(),
    setRoomActionNumber: vi.fn(),
    setRoomModifier: vi.fn(),
    applyRoomMoveStatChange: vi.fn(),
    updateRoomBattlefield: vi.fn(),
    setArenaAttacker: vi.fn(),
    setArenaActionNumber: vi.fn(),
    setArenaModifier: vi.fn(),
    applyArenaMoveStatChange: vi.fn(),
    updateArenaBattlefield: vi.fn(),
    mutateCombatantPokemon: vi.fn(),
    logCombatEvent: vi.fn(),
    patchLiveBattle: vi.fn(),
    clearActivePendingReaction: vi.fn(),
    syncTurnTrackerUpdate: vi.fn(),
    enqueueDetectedEntryAbilities: vi.fn(),
    setPendingPivotSwitch: vi.fn(),
    setPostMoveAppliedForRoll: vi.fn(),
    setHitResolved: vi.fn(),
    setWillSpentForRoll: vi.fn(),
    setOverrideOutOfRange: vi.fn(),
  };

  const derived = {
    data: {
      speciesMap: {
        bulbasaur: bulbaSpecies,
        charmander: charSpecies,
        rattata: ratSpecies,
      },
      typeChart: {
        Rock: { Fire: 2 },
      },
      movesMap: {},
      itemsMap: {},
    },
    team: [params.outgoing, params.incoming],
    wildRoster: [params.defender],
    setArenaAttacker: spies.setArenaAttacker,
    setArenaDefender: vi.fn(),
    setArenaActionNumber: spies.setArenaActionNumber,
    setArenaModifier: spies.setArenaModifier,
    applyArenaMoveStatChange: spies.applyArenaMoveStatChange,
    updateArenaBattlefield: spies.updateArenaBattlefield,
    resolveArenaPendingReactionById: vi.fn(),
    clearArenaPendingReactions: vi.fn(),
    deployMultiKoReplacements: vi.fn(),
    deployNpcReplacement: vi.fn(),
    applyLocalBatonPassSwitch: vi.fn(),
    setRoomAttacker: spies.setRoomAttacker,
    setRoomDefender: spies.setRoomDefender,
    setRoomActionNumber: spies.setRoomActionNumber,
    setRoomModifier: spies.setRoomModifier,
    applyRoomMoveStatChange: spies.applyRoomMoveStatChange,
    resolveRoomPendingReactionById: vi.fn(),
    clearRoomPendingReactions: vi.fn(),
    deployRoomMultiKoReplacements: vi.fn(),
    deployRoomNpcReplacement: vi.fn(),
    commitRoomCombatantSwitch: (
      payload: Parameters<
        ReturnType<typeof useRoomStore.getState>['commitRoomCombatantSwitch']
      >[0],
    ) => useRoomStore.getState().commitRoomCombatantSwitch(payload),
    updateRoomBattlefield: spies.updateRoomBattlefield,
    applyRoomBatonPassSwitch: vi.fn(),
    isLive: params.isLive,
    roomRole: 'master',
    activeDefenseMode: 'videogame',
    activeWeather: 'none',
    activeArena,
    activeBattlefield,
    activeNpcRoster: [],
    roomCombatants: [],
    attacker: params.outgoing,
    defender: params.defender,
    attackerRefId: outgoingRefId,
    defenderRefId,
    attackerSpecies: bulbaSpecies,
    defenderSpecies: ratSpecies,
    trickRoomActive: false,
    activeTurnTracker,
    effectiveDefenderActionNumber: 1,
    setPostMoveAppliedForRoll: spies.setPostMoveAppliedForRoll,
    setHitResolved: spies.setHitResolved,
    setWillSpentForRoll: spies.setWillSpentForRoll,
    setOverrideOutOfRange: spies.setOverrideOutOfRange,
    setPendingPivotSwitch: spies.setPendingPivotSwitch,
    pendingEmergencyPivot: null,
    setPendingEmergencyPivot: vi.fn(),
    effectiveSceneIgnoredPain: false,
    effectiveAccuracyResult: null,
    effectiveReactionResult: null,
    defenderIgnoredPain: 0,
    selectedMove: null,
    clashMove: null,
    setManualTargetIds: vi.fn(),
    setMultiKoSelections: vi.fn(),
    setLastMultiHitSummary: vi.fn(),
    combatantsById: {
      [outgoingRefId]: params.outgoing,
      [incomingRefId]: params.incoming,
      [defenderRefId]: params.defender,
    },
    combatantOwnerById: {
      [outgoingRefId]: 'plr_alice',
      [incomingRefId]: 'plr_alice',
      [defenderRefId]: 'wild',
    },
    battleSides: {
      format: '1v1',
      allySideIds: [outgoingRefId],
      foeSideIds: [defenderRefId],
      allActiveIds: [outgoingRefId, defenderRefId],
    },
    clashAppliedRef: { current: false },
    setClashDamageApplied: vi.fn(),
    activePendingReactions: [],
    multiKoQueue: [],
    attackerDerived: { maxHp: 10 },
    defenderDerived: { maxHp: 10 },
    buildCombatLogEntry: (
      kind: 'damage' | 'status' | 'info',
      text: string,
      suffix = '',
    ) => ({
      id: `log-sw${suffix}`,
      timestamp: '12:00:00',
      round: 1,
      kind,
      text,
    }),
    mutateCombatantPokemon: spies.mutateCombatantPokemon,
    logCombatEvent: spies.logCombatEvent,
    patchLiveBattle: spies.patchLiveBattle,
    applyHeldBerryCheck: (pokemon: PokemonInstance) => ({
      pokemon,
      logText: undefined,
    }),
    resolveCombatantByRef: (refId: string | null) => {
      if (refId === outgoingRefId) return params.outgoing;
      if (refId === incomingRefId) return params.incoming;
      if (refId === defenderRefId) return params.defender;
      return undefined;
    },
    clearActivePendingReaction: spies.clearActivePendingReaction,
    resolveActivePendingReaction: vi.fn(),
  } as unknown as ArenaDerivedState;

  return { derived, spies, incomingRefId };
}

describe('useArenaReactionsAndSwitch atomic live combatant switch', () => {
  beforeEach(() => {
    hookState.reset();
    resetFirestoreAndAuthMocks(firestoreMocks);
  });

  it('pivot handleSwitchCombatant (3 saved modifiers + Stealth Rock + Sticky Web) executes 1 runTransaction in Master mode and 1 submitRoomIntent in player mode', async () => {
    const outgoing = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
      speciesId: 'bulbasaur',
      flinched: true,
      choiceLockedMoveId: 'tackle',
      substituteHp: 2,
    });
    const incoming = makeTestPokemon('bench-charmander', 'Charmander', {
      speciesId: 'charmander',
      currentHp: 10,
    });
    const defender = makeTestPokemon('wild-rattata', 'Rattata', {
      speciesId: 'rattata',
      currentHp: 10,
    });

    const doc = makeTestRoomDoc();
    doc.players['plr_alice'].team = [outgoing, incoming];
    doc.arena.battleStatus = 'active';
    doc.arena.attackerId = 'plr_alice:starter-bulbasaur';
    doc.arena.defenderId = 'wild:wild-rattata';
    doc.arena.battlefield = {
      ...createEmptyBattlefield(),
      weatherRoundsLeft: 3,
      attackerHazards: ['stealth-rock', 'sticky-web'],
      allySideIds: ['plr_alice:starter-bulbasaur'],
      foeSideIds: ['wild:wild-rattata'],
    };

    const pivotOptions = {
      isPivot: true,
      passesStatBoosts: true,
      savedActionNumber: 2,
      savedModifiers: { strength: 2, dexterity: 1, special: 2 },
      savedInit: { baseInitiative: 4, rolledDie: 3, total: 7 } as never,
      pivotMoveNameIt: 'Invertivolt',
    };

    // 1. Master mode: exactly 1 runTransaction
    const masterMock = setupLiveRoomTxMock(doc, 'master');
    hookState.beginRender();
    const {
      derived: masterDerived,
      spies: masterSpies,
      incomingRefId,
    } = buildSwitchFixture({
      isLive: true,
      outgoing,
      incoming,
      defender,
    });
    const { handleSwitchCombatant: masterSwitch } = invokeArenaReactionsAndSwitch({
      derived: masterDerived,
      setSwitchLimitWarning: vi.fn(),
      buildTurnCombatantInput: () => ({
        refId: incomingRefId,
        ownerId: 'plr_alice',
        displayName: 'Charmander',
        side: 'players',
        baseInitiative: 4,
      }),
      syncTurnTrackerUpdate: masterSpies.syncTurnTrackerUpdate,
      incrementCombatantActions: vi.fn(),
      enqueueDetectedEntryAbilities: masterSpies.enqueueDetectedEntryAbilities,
    });

    await masterSwitch('attacker', incomingRefId, pivotOptions);

    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(masterMock.txUpdates).toHaveLength(1);
    expect(masterSpies.setRoomAttacker).not.toHaveBeenCalled();
    expect(masterSpies.updateRoomBattlefield).not.toHaveBeenCalled();
    expect(masterSpies.syncTurnTrackerUpdate).not.toHaveBeenCalled();
    expect(masterSpies.setRoomActionNumber).not.toHaveBeenCalled();
    expect(masterSpies.setRoomModifier).not.toHaveBeenCalled();
    expect(masterSpies.applyRoomMoveStatChange).not.toHaveBeenCalled();
    expect(masterSpies.mutateCombatantPokemon).not.toHaveBeenCalled();
    expect(masterSpies.logCombatEvent).not.toHaveBeenCalled();

    const updatedArena = masterMock.txUpdates[0].arena as ArenaState;
    expect(updatedArena.attackerId).toBe(incomingRefId);
    expect(updatedArena.attackerActionNumber).toBe(2);
    expect(updatedArena.attackerModifiers).toEqual({
      strength: 2,
      dexterity: 0,
      special: 2,
    });
    expect(updatedArena.battlefield?.allySideIds).toEqual([incomingRefId]);
    expect(updatedArena.battlefield?.weatherRoundsLeft).toBe(3);
    expect(masterMock.txUpdates[0]['liveBattle.attackerInit']).toEqual({
      baseInitiative: 4,
      rolledDie: 3,
      total: 7,
    });
    expect(updatedArena.combatLog.some((l) => l.text.includes('Cambio Pivot'))).toBe(
      true,
    );

    // 2. Player mode: exactly 1 submitRoomIntent
    firestoreMocks.runTransaction.mockClear();
    const playerMock = setupLiveRoomTxMock(doc, 'player');
    hookState.beginRender();
    const { derived: playerDerived, spies: playerSpies } = buildSwitchFixture({
      isLive: true,
      outgoing,
      incoming,
      defender,
    });
    const { handleSwitchCombatant: playerSwitch } = invokeArenaReactionsAndSwitch({
      derived: playerDerived,
      setSwitchLimitWarning: vi.fn(),
      buildTurnCombatantInput: () => ({
        refId: incomingRefId,
        ownerId: 'plr_alice',
        displayName: 'Charmander',
        side: 'players',
        baseInitiative: 4,
      }),
      syncTurnTrackerUpdate: playerSpies.syncTurnTrackerUpdate,
      incrementCombatantActions: vi.fn(),
      enqueueDetectedEntryAbilities: playerSpies.enqueueDetectedEntryAbilities,
    });

    await playerSwitch('attacker', incomingRefId, pivotOptions);

    expect(playerMock.intentWrites).toHaveLength(1);
    expect(playerMock.intentWrites[0].kind).toBe('arena_switch_combatant');
    expect(playerSpies.setRoomAttacker).not.toHaveBeenCalled();
    expect(playerSpies.setRoomModifier).not.toHaveBeenCalled();
  });

  it('preserves offline local behavior when isLive is false', async () => {
    const outgoing = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
      speciesId: 'bulbasaur',
      flinched: true,
    });
    const incoming = makeTestPokemon('bench-charmander', 'Charmander', {
      speciesId: 'charmander',
      currentHp: 10,
    });
    const defender = makeTestPokemon('wild-rattata', 'Rattata', {
      speciesId: 'rattata',
      currentHp: 10,
    });

    hookState.beginRender();
    const { derived, spies, incomingRefId } = buildSwitchFixture({
      isLive: false,
      outgoing,
      incoming,
      defender,
    });
    const { handleSwitchCombatant } = invokeArenaReactionsAndSwitch({
      derived,
      setSwitchLimitWarning: vi.fn(),
      buildTurnCombatantInput: () => ({
        refId: incomingRefId,
        ownerId: 'plr_alice',
        displayName: 'Charmander',
        side: 'players',
        baseInitiative: 4,
      }),
      syncTurnTrackerUpdate: spies.syncTurnTrackerUpdate,
      incrementCombatantActions: vi.fn(),
      enqueueDetectedEntryAbilities: spies.enqueueDetectedEntryAbilities,
    });

    await handleSwitchCombatant('attacker', incomingRefId, {
      isPivot: true,
      passesStatBoosts: true,
      savedActionNumber: 2,
      savedModifiers: { strength: 2 },
    });

    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(spies.setArenaAttacker).toHaveBeenCalledWith(incomingRefId);
    expect(spies.setArenaActionNumber).toHaveBeenCalledWith('attacker', 2);
    expect(spies.setArenaModifier).toHaveBeenCalledWith('attacker', 'strength', 2);
    expect(spies.applyArenaMoveStatChange).toHaveBeenCalledWith(
      'attacker',
      'dexterity',
      -1,
    );
  });

  it('aborts local roll resets, pivot clear, and entry abilities when live switch commit returns null', async () => {
    const outgoing = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
      speciesId: 'bulbasaur',
      flinched: true,
    });
    const incoming = makeTestPokemon('bench-charmander', 'Charmander', {
      speciesId: 'charmander',
      currentHp: 10,
    });
    const defender = makeTestPokemon('wild-rattata', 'Rattata', {
      speciesId: 'rattata',
      currentHp: 10,
    });

    hookState.beginRender();
    const { derived, spies, incomingRefId } = buildSwitchFixture({
      isLive: true,
      outgoing,
      incoming,
      defender,
    });
    const commitRoomCombatantSwitch = vi.fn(async () => null);
    derived.commitRoomCombatantSwitch = commitRoomCombatantSwitch;

    const setSwitchLimitWarning = vi.fn();
    const { handleSwitchCombatant } = invokeArenaReactionsAndSwitch({
      derived,
      setSwitchLimitWarning,
      buildTurnCombatantInput: () => ({
        refId: incomingRefId,
        ownerId: 'plr_alice',
        displayName: 'Charmander',
        side: 'players',
        baseInitiative: 4,
      }),
      syncTurnTrackerUpdate: spies.syncTurnTrackerUpdate,
      incrementCombatantActions: vi.fn(),
      enqueueDetectedEntryAbilities: spies.enqueueDetectedEntryAbilities,
    });

    await handleSwitchCombatant('attacker', incomingRefId, {
      isPivot: true,
      passesStatBoosts: true,
      savedActionNumber: 2,
      savedModifiers: { strength: 2 },
    });

    expect(commitRoomCombatantSwitch).toHaveBeenCalledTimes(1);
    expect(spies.setPendingPivotSwitch).not.toHaveBeenCalled();
    expect(spies.setPostMoveAppliedForRoll).not.toHaveBeenCalled();
    expect(spies.setHitResolved).not.toHaveBeenCalled();
    expect(spies.setWillSpentForRoll).not.toHaveBeenCalled();
    expect(spies.setOverrideOutOfRange).not.toHaveBeenCalled();
    expect(setSwitchLimitWarning).not.toHaveBeenCalled();
    expect(spies.enqueueDetectedEntryAbilities).not.toHaveBeenCalled();
  });

  it('propagates shield additional-effect negation for bodyguard, truccodifesa, and reaction-scoped anticipo, and blocks flinched defenders', () => {
    const attacker = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
      speciesId: 'bulbasaur',
    });
    const incoming = makeTestPokemon('bench-charmander', 'Charmander', {
      speciesId: 'charmander',
    });
    const defender = makeTestPokemon('wild-rattata', 'Rattata', {
      speciesId: 'rattata',
      currentHp: 10,
      attributes: {
        strength: 3,
        dexterity: 4,
        vitality: 3,
        special: 3,
        insight: 5,
      },
      skills: { alert: 4, evasion: 3 },
    });

    const normalIncomingMove = {
      id: 'fulmine',
      name: 'Thunderbolt',
      nameIt: 'Fulmine',
      type: 'Electric' as const,
      category: 'Special' as const,
      power: 3,
      accuracyAttributes: ['dexterity' as const],
      accuracySkills: ['channel' as const],
      target: 'single' as const,
      effectIt: '1 Dado Opportunità di Paralisi.',
      flavorIt: '',
    };
    const reactionIncomingMove = {
      ...normalIncomingMove,
      id: 'attacco-rapido',
      name: 'Quick Attack',
      nameIt: 'Attacco Rapido',
      reaction: 1,
    };
    const bodyguardMove = {
      id: 'bodyguard',
      name: 'Wide Guard',
      nameIt: 'Bodyguard',
      type: 'Rock' as const,
      category: 'Support' as const,
      power: 0,
      accuracyAttributes: ['insight' as const],
      accuracySkills: ['alert' as const],
      target: 'allies' as const,
      isShield: true,
      shieldReduction: 3,
      reaction: 3,
      effectIt: 'Tipo Scudo. Nega gli Effetti Aggiuntivi.',
      flavorIt: '',
    };
    const truccodifesaMove = {
      ...bodyguardMove,
      id: 'truccodifesa',
      name: 'Crafty Shield',
      nameIt: 'Truccodifesa',
      type: 'Fairy' as const,
      shieldReduction: undefined,
    };
    const anticipoMove = {
      ...bodyguardMove,
      id: 'anticipo',
      name: 'Quick Guard',
      nameIt: 'Anticipo',
      type: 'Fight' as const,
    };

    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.95);
    try {
      hookState.beginRender();
      const { derived } = buildSwitchFixture({
        isLive: false,
        outgoing: attacker,
        incoming,
        defender,
      });
      derived.data.movesMap = {
        ...derived.data.movesMap,
        fulmine: normalIncomingMove,
        'attacco-rapido': reactionIncomingMove,
        bodyguard: bodyguardMove,
        truccodifesa: truccodifesaMove,
        anticipo: anticipoMove,
      };
      const resolveArenaPendingReactionById = vi.fn();
      const logCombatEvent = vi.fn();
      derived.resolveArenaPendingReactionById = resolveArenaPendingReactionById;
      derived.logCombatEvent = logCombatEvent;

      const { handlePlayerResolvePendingReactionById } =
        invokeArenaReactionsAndSwitch({
          derived,
          setSwitchLimitWarning: vi.fn(),
          buildTurnCombatantInput: () => ({
            refId: derived.defenderRefId ?? 'wild:wild-rattata',
            displayName: 'Rattata',
            side: 'foes',
            baseInitiative: 4,
          }),
          syncTurnTrackerUpdate: vi.fn(),
          incrementCombatantActions: vi.fn(),
          enqueueDetectedEntryAbilities: vi.fn(),
        });

      const basePrompt = {
        id: 'prompt-1',
        attackerRefId: derived.attackerRefId ?? 'player:plr_alice:starter-bulbasaur',
        attackerName: 'Bulba Alice',
        defenderRefId: derived.defenderRefId ?? 'wild:wild-rattata',
        defenderName: 'Rattata',
        moveId: 'fulmine',
        moveName: 'Fulmine',
        accuracySuccesses: 2,
        status: 'pending' as const,
        createdAt: Date.now(),
      };

      // Bodyguard negates additional effects on normal incoming move
      handlePlayerResolvePendingReactionById(
        basePrompt,
        'reaction_move',
        bodyguardMove,
      );
      expect(resolveArenaPendingReactionById).toHaveBeenLastCalledWith(
        expect.objectContaining({
          choice: 'shield',
          reactionDamageReduction: 3,
          summary: expect.stringContaining('Nega effetti agg.'),
        }),
      );

      // Truccodifesa negates additional effects with 0 damage reduction
      handlePlayerResolvePendingReactionById(
        basePrompt,
        'reaction_move',
        truccodifesaMove,
      );
      expect(resolveArenaPendingReactionById).toHaveBeenLastCalledWith(
        expect.objectContaining({
          choice: 'shield',
          reactionDamageReduction: 0,
          summary: expect.stringContaining('Nega effetti agg.'),
        }),
      );

      // Anticipo against normal move does NOT negate additional effects
      handlePlayerResolvePendingReactionById(
        basePrompt,
        'reaction_move',
        anticipoMove,
      );
      expect(resolveArenaPendingReactionById).toHaveBeenLastCalledWith(
        expect.objectContaining({
          choice: 'shield',
          summary: expect.not.stringContaining('Nega effetti agg.'),
        }),
      );

      // Anticipo against reaction move DOES negate additional effects
      handlePlayerResolvePendingReactionById(
        {
          ...basePrompt,
          moveId: 'attacco-rapido',
          moveName: 'Attacco Rapido',
        },
        'reaction_move',
        anticipoMove,
      );
      expect(resolveArenaPendingReactionById).toHaveBeenLastCalledWith(
        expect.objectContaining({
          choice: 'shield',
          summary: expect.stringContaining('Nega effetti agg.'),
        }),
      );

      // Flinched defender is blocked from using reaction moves unless masterOverride is set
      hookState.beginRender();
      derived.defender = { ...defender, flinched: true, flinchedThisRound: true };
      const { handleUseDefenderReactionMove: handleFlinchedReactionMove } =
        invokeArenaReactionsAndSwitch({
          derived,
          setSwitchLimitWarning: vi.fn(),
          buildTurnCombatantInput: () => ({
            refId: derived.defenderRefId ?? 'wild:wild-rattata',
            displayName: 'Rattata',
            side: 'foes',
            baseInitiative: 4,
          }),
          syncTurnTrackerUpdate: vi.fn(),
          incrementCombatantActions: vi.fn(),
          enqueueDetectedEntryAbilities: vi.fn(),
        });
      const blockedMsg = handleFlinchedReactionMove(bodyguardMove);
      expect(blockedMsg).toContain('[p. 89, p. 91]');

      const overriddenMsg = handleFlinchedReactionMove(bodyguardMove, {
        masterOverride: true,
      });
      expect(overriddenMsg).toContain('Override Master');
    } finally {
      randomSpy.mockRestore();
    }
  });

  describe('bilingual IT and EN localization', () => {
    afterEach(() => {
      resetLanguageStoreForTests();
      resetEnMessagesForTests();
    });

    it('emits localized NPC send-out logs with formatLocalizedTime timestamps, reaction summaries, and parallel queue clears in IT and EN', async () => {
      const fixedNow = Date.UTC(2026, 5, 15, 14, 5, 9);
      const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(fixedNow);
      try {
        for (const lang of ['it', 'en'] as const) {
          setLanguage(lang);
          setEnMessagesForTests(enMessages);
          hookState.reset();

          const outgoing = makeTestPokemon('starter-bulbasaur', 'Bulba', {
            speciesId: 'bulbasaur',
            currentHp: 6,
          });
          const incoming = makeTestPokemon('bench-charmander', 'Char', {
            speciesId: 'charmander',
            currentHp: 6,
          });
          const defender = makeTestPokemon('wild-rattata', 'Rattata', {
            speciesId: 'rattata',
            isWild: true,
            currentHp: 6,
            flinched: true,
          });
          const { derived } = buildSwitchFixture({
            isLive: false,
            outgoing,
            incoming,
            defender,
          });
          const deployNpcReplacement = vi.fn();
          const resolveArenaPendingReactionById = vi.fn();
          const clearArenaPendingReactions = vi.fn();
          derived.deployNpcReplacement = deployNpcReplacement;
          derived.resolveArenaPendingReactionById =
            resolveArenaPendingReactionById;
          derived.clearArenaPendingReactions = clearArenaPendingReactions;

          hookState.beginRender();
          const hook = invokeArenaReactionsAndSwitch({
            derived,
            setSwitchLimitWarning: vi.fn(),
            buildTurnCombatantInput: () => null,
            syncTurnTrackerUpdate: vi.fn(),
            incrementCombatantActions: vi.fn(),
            enqueueDetectedEntryAbilities: vi.fn(),
          });

          await hook.handleDeployNpcReplacement(
            {
              id: 'npc-1',
              name: 'Brock',
              title: 'Gym Leader',
              rank: 'starter',
              team: [incoming],
            },
            incoming,
            'defender',
          );
          const npcPayload = deployNpcReplacement.mock.calls[0]?.[0] as {
            logEntries: Array<{ timestamp: string; text: string }>;
          };
          const expectedTs = formatLocalizedTime(
            fixedNow,
            { hour: '2-digit', minute: '2-digit', second: '2-digit' },
            lang,
          );
          expect(npcPayload.logEntries[0]?.timestamp).toBe(expectedTs);
          expect(npcPayload.logEntries[0]?.text).toContain(
            lang === 'en'
              ? 'Brock sends out Char'
              : 'Brock manda in campo Char',
          );

          hook.handleQuickResolveParallelReaction(
            {
              id: 'p-1',
              attackerRefId: derived.attackerRefId ?? 'atk',
              attackerName: 'Bulba',
              defenderRefId: derived.defenderRefId ?? 'def',
              defenderName: 'Rattata',
              moveId: 'tackle',
              moveName: 'Tackle',
              accuracySuccesses: 2,
              status: 'pending',
              createdAt: fixedNow,
            },
            'take_hit',
          );
          expect(resolveArenaPendingReactionById).toHaveBeenLastCalledWith(
            expect.objectContaining({
              summary: lang === 'en' ? 'Take the hit' : 'Incassa il colpo',
              logEntry: expect.objectContaining({
                text:
                  lang === 'en'
                    ? 'Rattata takes the hit.'
                    : 'Rattata incassa il colpo.',
              }),
            }),
          );

          hook.handleClearParallelReactions();
          expect(clearArenaPendingReactions).toHaveBeenLastCalledWith(
            undefined,
            expect.objectContaining({
              text:
                lang === 'en'
                  ? 'Parallel reaction queue cleared by Master.'
                  : 'Coda reazioni parallele ripulita dal Master.',
            }),
          );

          const protectMove = {
            id: 'protect',
            name: 'Protect',
            nameIt: 'Protezione',
            type: 'Normal' as const,
            category: 'Support' as const,
            power: 0,
            accuracyAttributes: ['vitality'] as const,
            accuracySkills: ['alert'] as const,
            target: 'self' as const,
            isShield: true,
            shieldReduction: 3,
            effectIt: '',
            flavorIt: '',
          } as unknown as Parameters<
            typeof hook.handleUseDefenderReactionMove
          >[0];
          const blockedText = hook.handleUseDefenderReactionMove(protectMove);
          expect(blockedText).toContain(
            lang === 'en'
              ? 'Rattata is flinching and cannot use Protect'
              : 'Rattata sta tentennando e non può usare Protezione',
          );
        }
      } finally {
        nowSpy.mockRestore();
      }
    });
  });
});
