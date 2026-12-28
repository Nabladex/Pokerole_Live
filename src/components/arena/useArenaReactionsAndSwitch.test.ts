import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyBattlefield } from '../../engine';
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
});
