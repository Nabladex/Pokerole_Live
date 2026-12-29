import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyBattlefield, type DamageRollResult } from '../../engine';
import {
  DEFAULT_ONE_TAP_HIT_CHECKLIST,
  type ArenaState,
  type MoveData,
  type PokemonInstance,
  type PokemonSpecies,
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
  };
});

vi.mock('react', () => ({
  useState: hookState.useState,
  useRef: hookState.useRef,
}));

import { useRoomStore } from '../../store/useRoomStore';
import { useArenaCombatResolution } from './useArenaCombatResolution';

const invokeArenaCombatResolution = useArenaCombatResolution;

function makeSpecies(id: string, name: string, types: PokemonSpecies['types']): PokemonSpecies {
  return {
    id,
    dexNumber: 25,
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
    abilities: ['Static'],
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

function buildDerivedFixture(params: {
  isLive: boolean;
  attacker: PokemonInstance;
  defender: PokemonInstance;
  extraCombatants?: Record<string, PokemonInstance>;
  move: MoveData;
  damageResult?: DamageRollResult | null;
}) {
  const attackerRefId = `plr_alice:${params.attacker.instanceId}`;
  const defenderRefId = `wild:${params.defender.instanceId}`;
  const attackerSpecies = makeSpecies('pikachu', 'Pikachu', ['Electric']);
  const defenderSpecies = makeSpecies('rattata', 'Rattata', ['Normal']);
  const extraIds = Object.keys(params.extraCombatants ?? {});

  const activeBattlefield = {
    ...createEmptyBattlefield(),
    terrain: 'none' as const,
    weatherRoundsLeft: 4,
    attackerTailwindRounds: 2,
    allySideIds: [attackerRefId, ...extraIds],
    foeSideIds: [defenderRefId],
  };

  const activeArena: ArenaState = {
    battleStatus: 'active',
    round: 1,
    attackerId: attackerRefId,
    defenderId: defenderRefId,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    attackerModifierChannels: {},
    defenderModifierChannels: {},
    pendingReaction: null,
    pendingReactions: [],
    combatLog: [],
    battlefield: activeBattlefield,
  };

  const spies = {
    applyArenaMoveStatChange: vi.fn((_side, _stat, delta: number) => ({
      changed: true,
      netValue: delta,
      buff: delta > 0 ? delta : 0,
      debuff: delta < 0 ? delta : 0,
    })),
    applyRoomMoveStatChange: vi.fn(),
    resetRoomModifiers: vi.fn(),
    setRoomModifiersBatch: vi.fn(),
    mutateCombatantPokemon: vi.fn(),
    logCombatEvent: vi.fn(),
    applyWeatherChangeUnified: vi.fn(),
    patchBattlefield: vi.fn(),
    patchLiveBattle: vi.fn(),
    clearActivePendingReaction: vi.fn(),
    setPostMoveAppliedForRoll: vi.fn(),
    setWillSpentForRoll: vi.fn(),
    setPendingPivotSwitch: vi.fn(),
  };

  const derived = {
    data: {
      itemsMap: {},
      movesMap: {},
      speciesMap: { pikachu: attackerSpecies, rattata: defenderSpecies },
      typeChart: {},
    },
    setArenaModifier: vi.fn(),
    applyArenaMoveStatChange: spies.applyArenaMoveStatChange,
    resetArenaModifiers: vi.fn(),
    updateArenaBattlefield: vi.fn(),
    setArenaPendingReaction: vi.fn(),
    setArenaPendingReactions: vi.fn(),
    appendCombatLog: vi.fn(),
    setRoomModifiersBatch: spies.setRoomModifiersBatch,
    applyRoomMoveStatChange: spies.applyRoomMoveStatChange,
    resetRoomModifiers: spies.resetRoomModifiers,
    setRoomPendingReaction: vi.fn(),
    setRoomPendingReactions: vi.fn(),
    updateRoomBattlefield: vi.fn(),
    isLive: params.isLive,
    activeDefenseMode: 'videogame',
    activeWeather: 'none',
    activeArena,
    activeBattlefield,
    patchBattlefield: spies.patchBattlefield,
    defenderCombatant: { refId: defenderRefId, pokemon: params.defender },
    attacker: params.attacker,
    defender: params.defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    activeTurnTracker: {
      active: false,
      freeplayPaused: false,
      round: 1,
      activeTurnRefId: null,
      entries: [],
    },
    isTrackerAutoCounting: false,
    attackerTurnEntry: undefined,
    effectiveAttackerActionNumber: 1,
    postMoveAppliedForRoll: false,
    setPostMoveAppliedForRoll: spies.setPostMoveAppliedForRoll,
    setHitResolved: vi.fn(),
    willSpentForRoll: true,
    setWillSpentForRoll: spies.setWillSpentForRoll,
    skipTwoTurnCharge: false,
    overrideOutOfRange: false,
    setPendingPivotSwitch: spies.setPendingPivotSwitch,
    useZMoveNext: false,
    setUseZMoveNext: vi.fn(),
    effectiveHoldBackHalf: false,
    effectiveShieldActive: false,
    effectiveExtraDice: 0,
    effectiveAttackerInit: null,
    effectiveAccuracyResult: null,
    effectiveReactionResult: null,
    effectiveDamageResult: params.damageResult ?? null,
    effectiveDamageApplied: false,
    effectiveEffectsApplied: false,
    attackerIgnoredPain: 0,
    selectedMove: params.move,
    manualTargetIds: undefined,
    setActionIncrementedForRoll: vi.fn(),
    setLastMultiHitSummary: vi.fn(),
    combatantsById: {
      [attackerRefId]: params.attacker,
      [defenderRefId]: params.defender,
      ...(params.extraCombatants ?? {}),
    },
    combatantOwnerById: {
      [attackerRefId]: 'plr_alice',
      [defenderRefId]: 'wild',
    },
    battleSides: {
      format: '2v2',
      allySideIds: [attackerRefId, ...extraIds],
      foeSideIds: [defenderRefId],
      allActiveIds: [attackerRefId, ...extraIds, defenderRefId],
    },
    clashAppliedRef: { current: false },
    setClashDamageApplied: vi.fn(),
    activeRedirections: [],
    attackerDerived: { maxHp: 10 },
    buildCombatLogEntry: (
      kind: 'damage' | 'status' | 'info',
      text: string,
      suffix = '',
    ) => ({
      id: `log-1${suffix}`,
      timestamp: '12:00:00',
      round: 1,
      kind,
      text,
    }),
    commitHitResolutionUnified: async (
      payload: Parameters<
        ReturnType<typeof useRoomStore.getState>['commitRoomCombatHitResolution']
      >[0],
    ) => {
      const res = await useRoomStore
        .getState()
        .commitRoomCombatHitResolution(payload);
      return { ok: Boolean(res) };
    },
    mutateCombatantPokemon: spies.mutateCombatantPokemon,
    logCombatEvent: spies.logCombatEvent,
    applyWeatherChangeUnified: spies.applyWeatherChangeUnified,
    patchLiveBattle: spies.patchLiveBattle,
    applyHeldBerryCheck: (pokemon: PokemonInstance) => ({
      pokemon,
      logText: undefined,
    }),
    clearActivePendingReaction: spies.clearActivePendingReaction,
  } as unknown as ArenaDerivedState;

  return { derived, spies };
}

describe('useArenaCombatResolution atomic live transactions', () => {
  beforeEach(() => {
    hookState.reset();
    resetFirestoreAndAuthMocks(firestoreMocks);
  });

  it('handleApplyMoveEffects (3 stat changes + post-move terrain) executes 1 runTransaction in Master mode and 1 submitRoomIntent in player mode', async () => {
    const attacker = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
      currentHp: 10,
    });
    const defender = makeTestPokemon('wild-rattata', 'Rattata Selvatico', {
      currentHp: 10,
    });
    const doc = makeTestRoomDoc();
    doc.arena.battleStatus = 'active';
    doc.arena.attackerId = 'plr_alice:starter-bulbasaur';
    doc.arena.defenderId = 'wild:wild-rattata';
    doc.arena.battlefield = {
      ...createEmptyBattlefield(),
      weatherRoundsLeft: 4,
      attackerTailwindRounds: 2,
    };

    const move = {
      id: 'electric-terrain',
      name: 'Electric Terrain',
      nameIt: 'Campo Elettrico',
      type: 'Electric',
      category: 'Support',
      power: 0,
      accuracyAttribute: 'Insight',
      accuracySkill: 'Nature',
      damageAttribute: 'None',
      target: 'Battlefield',
      effect: 'Sets Electric Terrain.',
      statChanges: [
        { target: 'self', stat: 'strength', delta: 1 },
        { target: 'self', stat: 'special', delta: 2 },
        { target: 'foe', stat: 'defense', delta: -1 },
      ],
    } as unknown as MoveData;

    // 1. Master mode: exactly 1 runTransaction
    const masterMock = setupLiveRoomTxMock(doc, 'master');
    hookState.beginRender();
    const { derived: masterDerived, spies: masterSpies } = buildDerivedFixture({
      isLive: true,
      attacker,
      defender,
      move,
    });
    const { handleApplyMoveEffects: masterApplyEffects } =
      invokeArenaCombatResolution({
        derived: masterDerived,
        incrementCombatantActions: vi.fn(),
      });

    await masterApplyEffects();

    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(masterMock.txUpdates).toHaveLength(1);
    expect(masterSpies.applyRoomMoveStatChange).not.toHaveBeenCalled();
    expect(masterSpies.patchBattlefield).not.toHaveBeenCalled();
    expect(masterSpies.patchLiveBattle).not.toHaveBeenCalled();
    expect(masterSpies.logCombatEvent).not.toHaveBeenCalled();

    const updatedArena = masterMock.txUpdates[0].arena as ArenaState;
    expect(updatedArena.attackerModifiers).toEqual({ strength: 1, special: 2 });
    expect(updatedArena.defenderModifiers).toEqual({ defense: -1 });
    expect(updatedArena.battlefield?.terrain).toBe('electric');
    expect(updatedArena.battlefield?.weatherRoundsLeft).toBe(4);
    expect(updatedArena.battlefield?.attackerTailwindRounds).toBe(2);
    expect(masterMock.txUpdates[0]['liveBattle.effectsApplied']).toBe(true);
    expect(updatedArena.combatLog[0].text).toContain('Forza ora +1');
    expect(updatedArena.combatLog[0].text).toContain('Speciale ora +2');
    expect(updatedArena.combatLog[0].text).toContain('Difesa ora -1');

    // 2. Player mode: exactly 1 submitRoomIntent
    firestoreMocks.runTransaction.mockClear();
    const playerMock = setupLiveRoomTxMock(doc, 'player');
    hookState.beginRender();
    const { derived: playerDerived, spies: playerSpies } = buildDerivedFixture({
      isLive: true,
      attacker,
      defender,
      move,
    });
    const { handleApplyMoveEffects: playerApplyEffects } =
      invokeArenaCombatResolution({
        derived: playerDerived,
        incrementCombatantActions: vi.fn(),
      });

    await playerApplyEffects();

    expect(playerMock.intentWrites).toHaveLength(1);
    expect(playerMock.intentWrites[0].kind).toBe('arena_commit_combat_hit');
    expect(playerSpies.applyRoomMoveStatChange).not.toHaveBeenCalled();
    expect(playerSpies.patchLiveBattle).not.toHaveBeenCalled();
  });

  it('handleApplyDamage (with recoil + Perish Song extra combatant) executes 1 runTransaction in Master mode and 1 submitRoomIntent in player mode', async () => {
    const attacker = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
      currentHp: 10,
    });
    const defender = makeTestPokemon('wild-rattata', 'Rattata Selvatico', {
      currentHp: 10,
    });
    const extraAlly = makeTestPokemon('ally-2', 'Charmander', {
      currentHp: 10,
    });

    const doc = makeTestRoomDoc();
    doc.players['plr_alice'].team = [attacker, extraAlly];
    doc.arena.battleStatus = 'active';
    doc.arena.attackerId = 'plr_alice:starter-bulbasaur';
    doc.arena.defenderId = 'wild:wild-rattata';
    doc.arena.battlefield = {
      ...createEmptyBattlefield(),
      allySideIds: ['plr_alice:starter-bulbasaur', 'plr_alice:ally-2'],
      foeSideIds: ['wild:wild-rattata'],
    };

    const move = {
      id: 'perish-song',
      name: 'Perish Song',
      nameIt: 'Ultimocanto',
      type: 'Normal',
      category: 'Special',
      power: 2,
      accuracyAttribute: 'Insight',
      accuracySkill: 'Perform',
      damageAttribute: 'Special',
      target: 'All',
      effect: 'Perish Song.',
    } as unknown as MoveData;

    const damageResult = {
      finalDamage: 3,
      lifeOrbRecoilToAttacker: 1,
      chanceResults: [],
      formulaSummaryText: '3 danni',
    } as unknown as DamageRollResult;

    // 1. Master mode: exactly 1 runTransaction
    const masterMock = setupLiveRoomTxMock(doc, 'master');
    hookState.beginRender();
    const { derived: masterDerived, spies: masterSpies } = buildDerivedFixture({
      isLive: true,
      attacker,
      defender,
      extraCombatants: { 'plr_alice:ally-2': extraAlly },
      move,
      damageResult,
    });
    const { handleApplyDamage: masterApplyDamage } =
      invokeArenaCombatResolution({
        derived: masterDerived,
        incrementCombatantActions: vi.fn(),
      });

    masterApplyDamage();
    await vi.waitFor(() => {
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    });

    expect(masterMock.txUpdates).toHaveLength(1);
    expect(masterSpies.mutateCombatantPokemon).not.toHaveBeenCalled();
    expect(masterSpies.patchLiveBattle).not.toHaveBeenCalled();
    expect(masterSpies.clearActivePendingReaction).not.toHaveBeenCalled();
    expect(masterSpies.logCombatEvent).not.toHaveBeenCalled();
    expect(masterMock.txUpdates[0]['liveBattle.damageApplied']).toBe(true);

    // 2. Player mode: exactly 1 submitRoomIntent
    firestoreMocks.runTransaction.mockClear();
    const playerMock = setupLiveRoomTxMock(doc, 'player');
    hookState.beginRender();
    const { derived: playerDerived } = buildDerivedFixture({
      isLive: true,
      attacker,
      defender,
      extraCombatants: { 'plr_alice:ally-2': extraAlly },
      move,
      damageResult,
    });
    const { handleApplyDamage: playerApplyDamage } =
      invokeArenaCombatResolution({
        derived: playerDerived,
        incrementCombatantActions: vi.fn(),
      });

    playerApplyDamage();
    await vi.waitFor(() => {
      expect(playerMock.intentWrites).toHaveLength(1);
    });
    expect(playerMock.intentWrites[0].kind).toBe('arena_commit_combat_hit');
  });

  it('preserves offline local behavior when isLive is false', async () => {
    const attacker = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
      currentHp: 10,
    });
    const defender = makeTestPokemon('wild-rattata', 'Rattata Selvatico', {
      currentHp: 10,
    });
    const move = {
      id: 'swords-dance',
      name: 'Swords Dance',
      nameIt: 'Danzaspada',
      type: 'Normal',
      category: 'Support',
      power: 0,
      accuracyAttribute: 'Dexterity',
      accuracySkill: 'Perform',
      damageAttribute: 'None',
      target: 'Self',
      effect: 'Raises Strength by 2.',
      statChanges: [{ target: 'self', stat: 'strength', delta: 2 }],
    } as unknown as MoveData;

    hookState.beginRender();
    const { derived, spies } = buildDerivedFixture({
      isLive: false,
      attacker,
      defender,
      move,
    });
    const { handleApplyMoveEffects } = invokeArenaCombatResolution({
      derived,
      incrementCombatantActions: vi.fn(),
    });

    await handleApplyMoveEffects();

    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(spies.applyArenaMoveStatChange).toHaveBeenCalledWith(
      'attacker',
      'strength',
      2,
    );
    expect(spies.patchLiveBattle).toHaveBeenCalledWith({ effectsApplied: true });
    expect(spies.logCombatEvent).toHaveBeenCalledTimes(1);
  });

  it('handleApplyDamage gates pendingPivotSwitch and postMoveAppliedForRoll on commitRes.ok and applies them on retry', async () => {
    const attacker = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
      currentHp: 10,
    });
    const defender = makeTestPokemon('wild-rattata', 'Rattata Selvatico', {
      currentHp: 10,
    });
    const move = {
      id: 'u-turn',
      name: 'U-Turn',
      nameIt: 'Retromarcia',
      type: 'Bug',
      category: 'Physical',
      power: 3,
      accuracyAttribute: 'Dexterity',
      accuracySkill: 'Brawl',
      damageAttribute: 'Strength',
      target: 'Foe',
      effect: 'User switches out after dealing damage.',
    } as unknown as MoveData;
    const damageResult = {
      finalDamage: 3,
      chanceResults: [],
      formulaSummaryText: '3 danni',
    } as unknown as DamageRollResult;

    hookState.beginRender();
    const { derived, spies } = buildDerivedFixture({
      isLive: true,
      attacker,
      defender,
      move,
      damageResult,
    });
    const commitHitResolutionUnified = vi
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true });
    derived.commitHitResolutionUnified = commitHitResolutionUnified;

    const { handleApplyDamage } = invokeArenaCombatResolution({
      derived,
      incrementCombatantActions: vi.fn(),
    });

    // First attempt fails: no phantom pivot banner and postMoveAppliedForRoll stays false
    await handleApplyDamage();
    expect(commitHitResolutionUnified).toHaveBeenCalledTimes(1);
    expect(spies.setPendingPivotSwitch).not.toHaveBeenCalled();
    expect(spies.setPostMoveAppliedForRoll).not.toHaveBeenCalled();

    // Retry succeeds: pivot banner and postMoveAppliedForRoll(true) apply cleanly
    await handleApplyDamage();
    expect(commitHitResolutionUnified).toHaveBeenCalledTimes(2);
    expect(spies.setPendingPivotSwitch).toHaveBeenCalledTimes(1);
    expect(spies.setPendingPivotSwitch).toHaveBeenCalledWith(
      expect.objectContaining({
        side: 'attacker',
        fromRefId: 'plr_alice:starter-bulbasaur',
        moveNameIt: 'Retromarcia',
      }),
    );
    expect(spies.setPostMoveAppliedForRoll).toHaveBeenCalledTimes(1);
    expect(spies.setPostMoveAppliedForRoll).toHaveBeenCalledWith(true);
  });

  it('handleApplyMoveEffects gates pendingPivotSwitch and postMoveAppliedForRoll on commitRes.ok and applies them on retry', async () => {
    const attacker = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
      currentHp: 10,
    });
    const defender = makeTestPokemon('wild-rattata', 'Rattata Selvatico', {
      currentHp: 10,
    });
    const move = {
      id: 'baton-pass',
      name: 'Baton Pass',
      nameIt: 'Staffetta',
      type: 'Normal',
      category: 'Support',
      power: 0,
      accuracyAttribute: 'Dexterity',
      accuracySkill: 'Perform',
      damageAttribute: 'None',
      target: 'Self',
      effect: 'User switches out passing stat changes.',
    } as unknown as MoveData;

    hookState.beginRender();
    const { derived, spies } = buildDerivedFixture({
      isLive: true,
      attacker,
      defender,
      move,
    });
    const commitHitResolutionUnified = vi
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true });
    derived.commitHitResolutionUnified = commitHitResolutionUnified;

    const { handleApplyMoveEffects } = invokeArenaCombatResolution({
      derived,
      incrementCombatantActions: vi.fn(),
    });

    // First attempt fails
    await handleApplyMoveEffects();
    expect(commitHitResolutionUnified).toHaveBeenCalledTimes(1);
    expect(spies.setPendingPivotSwitch).not.toHaveBeenCalled();
    expect(spies.setPostMoveAppliedForRoll).not.toHaveBeenCalled();

    // Retry succeeds
    await handleApplyMoveEffects();
    expect(commitHitResolutionUnified).toHaveBeenCalledTimes(2);
    expect(spies.setPendingPivotSwitch).toHaveBeenCalledTimes(1);
    expect(spies.setPendingPivotSwitch).toHaveBeenCalledWith(
      expect.objectContaining({
        side: 'attacker',
        fromRefId: 'plr_alice:starter-bulbasaur',
        moveNameIt: 'Staffetta',
        isBatonPass: true,
      }),
    );
    expect(spies.setPostMoveAppliedForRoll).toHaveBeenCalledTimes(1);
    expect(spies.setPostMoveAppliedForRoll).toHaveBeenCalledWith(true);
  });

  it('handleRollAccuracy (two-turn move) gates postMoveAppliedForRoll and patchLiveBattle on commitRes.ok', async () => {
    const attacker = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
      currentHp: 10,
    });
    const defender = makeTestPokemon('wild-rattata', 'Rattata Selvatico', {
      currentHp: 10,
    });
    const move = {
      id: 'dig',
      name: 'Dig',
      nameIt: 'Fossa',
      type: 'Ground',
      category: 'Physical',
      power: 3,
      accuracyAttribute: 'Dexterity',
      accuracySkill: 'Brawl',
      damageAttribute: 'Strength',
      target: 'Foe',
      effect: 'Underground on turn 1, attacks on turn 2.',
    } as unknown as MoveData;

    hookState.beginRender();
    const { derived, spies } = buildDerivedFixture({
      isLive: true,
      attacker,
      defender,
      move,
    });
    const commitHitResolutionUnified = vi
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true });
    derived.commitHitResolutionUnified = commitHitResolutionUnified;

    const { handleRollAccuracy } = invokeArenaCombatResolution({
      derived,
      incrementCombatantActions: vi.fn(),
    });

    // Failed Turn-1 commit must not clear postMoveAppliedForRoll or patch liveBattle
    await handleRollAccuracy(false);
    expect(commitHitResolutionUnified).toHaveBeenCalledTimes(1);
    expect(spies.setPostMoveAppliedForRoll).not.toHaveBeenCalled();
    expect(spies.patchLiveBattle).not.toHaveBeenCalled();

    // Successful Turn-1 commit clears postMoveAppliedForRoll and patches liveBattle
    await handleRollAccuracy(false);
    expect(commitHitResolutionUnified).toHaveBeenCalledTimes(2);
    expect(spies.setPostMoveAppliedForRoll).toHaveBeenCalledWith(false);
    expect(spies.patchLiveBattle).toHaveBeenCalledWith(
      expect.objectContaining({
        selectedMoveId: 'dig',
        damageApplied: false,
        effectsApplied: false,
        hitResolved: false,
      }),
    );
  });

  it('does not leak Disabled move override across early returns (missing target / Out-of-Range) or misses', async () => {
    const attacker = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
      currentHp: 10,
      statuses: [
        {
          id: 'disabled',
          disabledMoveId: 'tackle',
          roundsElapsed: 0,
          treatmentSuccesses: 0,
        },
      ],
    });
    const outOfRangeDefender = makeTestPokemon('wild-rattata', 'Rattata Selvatico', {
      currentHp: 10,
      outOfRange: {
        moveId: 'dig',
        moveNameIt: 'Fossa',
        zone: 'underground',
        startedRound: 1,
      },
    });
    const normalDefender = makeTestPokemon('wild-rattata', 'Rattata Selvatico', {
      currentHp: 10,
    });
    const tackleMove = {
      id: 'tackle',
      name: 'Tackle',
      nameIt: 'Azione',
      type: 'Normal',
      category: 'Physical',
      power: 2,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['brawl'],
      damageAttributes: ['strength'],
      target: 'foe',
      effect: '',
    } as unknown as MoveData;

    // 1. Early return on Out-of-Range with overrideDisabledMove: true must not authorize a subsequent un-overridden roll
    hookState.beginRender();
    const oorFixture = buildDerivedFixture({
      isLive: false,
      attacker,
      defender: outOfRangeDefender,
      move: tackleMove,
    });
    const oorHook = invokeArenaCombatResolution({
      derived: oorFixture.derived,
      incrementCombatantActions: vi.fn(),
    });
    await oorHook.handleRollAccuracy(false, { overrideDisabledMove: true });
    expect(oorFixture.spies.patchLiveBattle).toHaveBeenCalledWith(
      expect.objectContaining({ accuracyResult: null }),
    );

    hookState.beginRender();
    const nextFixture = buildDerivedFixture({
      isLive: false,
      attacker,
      defender: normalDefender,
      move: tackleMove,
    });
    const nextHook = invokeArenaCombatResolution({
      derived: nextFixture.derived,
      incrementCombatantActions: vi.fn(),
    });
    await nextHook.handleRollAccuracy(false);
    expect(nextFixture.spies.patchLiveBattle).not.toHaveBeenCalled();
    expect(nextFixture.spies.logCombatEvent).toHaveBeenCalledWith(
      'status',
      expect.stringContaining('Inibizione'),
    );

    // 2. Missed accuracy roll with overrideDisabledMove: true clears override so subsequent un-overridden calls are blocked
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.0);
    try {
      hookState.beginRender();
      const missFixture = buildDerivedFixture({
        isLive: false,
        attacker,
        defender: normalDefender,
        move: tackleMove,
      });
      const missHook = invokeArenaCombatResolution({
        derived: missFixture.derived,
        incrementCombatantActions: vi.fn(),
      });
      await missHook.handleRollAccuracy(false, { overrideDisabledMove: true });
      expect(missFixture.spies.patchLiveBattle).toHaveBeenCalledWith(
        expect.objectContaining({
          accuracyResult: expect.objectContaining({ hit: false }),
        }),
      );

      // Follow-up un-overridden roll must still be blocked
      missFixture.spies.patchLiveBattle.mockClear();
      missFixture.spies.logCombatEvent.mockClear();
      await missHook.handleRollAccuracy(false);
      expect(missFixture.spies.patchLiveBattle).not.toHaveBeenCalled();
      expect(missFixture.spies.logCombatEvent).toHaveBeenCalledWith(
        'status',
        expect.stringContaining('Inibizione'),
      );
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('propagates explicit Disabled move override from a successful accuracy roll to handleResolveHitOneTap and clears it after completion', async () => {
    const attacker = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
      currentHp: 10,
      statuses: [
        {
          id: 'disabled',
          disabledMoveId: 'swift',
          roundsElapsed: 0,
          treatmentSuccesses: 0,
        },
      ],
    });
    const defender = makeTestPokemon('wild-rattata', 'Rattata Selvatico', {
      currentHp: 10,
    });
    const swiftMove = {
      id: 'swift',
      name: 'Swift',
      nameIt: 'Comete',
      type: 'Normal',
      category: 'Special',
      power: 2,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['channel'],
      damageAttributes: ['special'],
      target: 'foe',
      neverMiss: true,
      effect: '',
    } as unknown as MoveData;

    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.95);
    try {
      hookState.beginRender();
      const { derived, spies } = buildDerivedFixture({
        isLive: false,
        attacker,
        defender,
        move: swiftMove,
      });
      derived.commitHitResolutionUnified = vi.fn(async () => ({ ok: true }));

      const hook = invokeArenaCombatResolution({
        derived,
        incrementCombatantActions: vi.fn(),
      });

      // Authorized accuracy roll hits
      await hook.handleRollAccuracy(false, { overrideDisabledMove: true });
      expect(spies.patchLiveBattle).toHaveBeenCalledWith(
        expect.objectContaining({
          accuracyResult: expect.objectContaining({ hit: true }),
        }),
      );
      const rolledAccuracy = spies.patchLiveBattle.mock.calls[0]?.[0]
        ?.accuracyResult;
      expect(rolledAccuracy?.hit).toBe(true);

      // Re-render hook with the accuracy result written by patchLiveBattle
      derived.effectiveAccuracyResult = rolledAccuracy;
      derived.activePendingReactions = [];
      derived.hitChecklist = DEFAULT_ONE_TAP_HIT_CHECKLIST;
      derived.setPendingEmergencyPivot = vi.fn();
      derived.battleSides = {
        ...derived.battleSides,
        format: '1v1',
      };
      hookState.beginRender();
      const postRollHook = invokeArenaCombatResolution({
        derived,
        incrementCombatantActions: vi.fn(),
      });

      // One-tap hit resolution consumes the explicit override bound to this roll
      await postRollHook.handleResolveHitOneTap();
      expect(derived.commitHitResolutionUnified).toHaveBeenCalledTimes(1);

      // Subsequent un-overridden one-tap hit resolution is blocked because the override was cleared
      spies.logCombatEvent.mockClear();
      await postRollHook.handleResolveHitOneTap();
      expect(derived.commitHitResolutionUnified).toHaveBeenCalledTimes(1);
      expect(spies.logCombatEvent).toHaveBeenCalledWith(
        'status',
        expect.stringContaining('Inibizione'),
      );
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('sets isNeverMiss: true on pending reaction prompt for Bora in Hail/Snow and false in clear or negated weather', async () => {
    const boraMove = {
      id: 'bora',
      name: 'Bora',
      nameIt: 'Bora',
      type: 'Ice',
      category: 'Special',
      power: 5,
      lowAccuracy: 2,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['channel'],
      damageAttributes: ['special'],
      target: 'allFoes',
      effectIt: '',
    } as unknown as MoveData;

    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    try {
      // Hail -> isNeverMiss: true
      const attacker = makeTestPokemon('starter-bulbasaur', 'Articuno', {
        currentHp: 10,
      });
      const defender = makeTestPokemon('wild-rattata', 'Pidgeot', {
        currentHp: 10,
      });
      hookState.beginRender();
      const hailFixture = buildDerivedFixture({
        isLive: false,
        attacker,
        defender,
        move: boraMove,
      });
      hailFixture.derived.activeWeather = 'hail';
      const hailHook = invokeArenaCombatResolution({
        derived: hailFixture.derived,
        incrementCombatantActions: vi.fn(),
      });
      await hailHook.handleRollAccuracy(false);
      expect(hailFixture.derived.setArenaPendingReactions).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            moveId: 'bora',
            isNeverMiss: true,
          }),
        ],
        expect.anything(),
      );

      // Clear weather -> isNeverMiss: false
      hookState.beginRender();
      const clearFixture = buildDerivedFixture({
        isLive: false,
        attacker,
        defender,
        move: boraMove,
      });
      clearFixture.derived.activeWeather = 'none';
      const clearHook = invokeArenaCombatResolution({
        derived: clearFixture.derived,
        incrementCombatantActions: vi.fn(),
      });
      await clearHook.handleRollAccuracy(false);
      expect(clearFixture.derived.setArenaPendingReactions).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            moveId: 'bora',
            isNeverMiss: false,
          }),
        ],
        expect.anything(),
      );

      // Weather negated by Air Lock -> isNeverMiss: false
      const airLockDef = makeTestPokemon('wild-rattata', 'Rayquaza', {
        currentHp: 10,
        abilityId: 'air-lock',
      });
      hookState.beginRender();
      const negatedFixture = buildDerivedFixture({
        isLive: false,
        attacker,
        defender: airLockDef,
        move: boraMove,
      });
      negatedFixture.derived.activeWeather = 'snow';
      const negatedHook = invokeArenaCombatResolution({
        derived: negatedFixture.derived,
        incrementCombatantActions: vi.fn(),
      });
      await negatedHook.handleRollAccuracy(false);
      expect(
        negatedFixture.derived.setArenaPendingReactions,
      ).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            moveId: 'bora',
            isNeverMiss: false,
          }),
        ],
        expect.anything(),
      );
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('randomizes move targets across all active non-KO combatants under shattered-world unless Master Override is active', async () => {
    const attacker = makeTestPokemon('p1-atk', 'Pikachu', { currentHp: 10 });
    const defender = makeTestPokemon('foe-1', 'Rattata', { currentHp: 10 });
    const ally = makeTestPokemon('p1-ally', 'Eevee', { currentHp: 10 });
    const koFoe = makeTestPokemon('foe-ko', 'Zubat', { currentHp: 0 });
    const move: MoveData = {
      id: 'tackle',
      name: 'Tackle',
      nameIt: 'Azione',
      type: 'Normal',
      category: 'Physical',
      power: 2,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['brawl'],
      damageAttributes: ['strength'],
      target: 'single',
      priority: 0,
      descriptionIt: '',
      effectIt: '',
      effectTags: [],
      addedEffectChanceDice: 0,
      costsWillPoint: false,
      neverMiss: true,
    } as unknown as MoveData;

    // Random selects index 2 ('p1-ally') among non-KO active combatants ['p1-atk', 'foe-1', 'p1-ally']
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.8);
    try {
      hookState.reset();
      hookState.beginRender();
      const fixture = buildDerivedFixture({
        isLive: false,
        attacker,
        defender,
        move,
      });
      fixture.derived.activeBattlefield = {
        ...createEmptyBattlefield(),
        envChallenge: 'shattered-world',
      };
      const attackerRefId = fixture.derived.attackerRefId!;
      const defenderRefId = fixture.derived.defenderRefId!;
      fixture.derived.battleSides = {
        format: '2v2',
        allySideIds: [attackerRefId, 'p1-ally'],
        foeSideIds: [defenderRefId, 'foe-ko'],
        allActiveIds: [attackerRefId, defenderRefId, 'p1-ally', 'foe-ko'],
      };
      fixture.derived.combatantsById = {
        [attackerRefId]: attacker,
        [defenderRefId]: defender,
        'p1-ally': ally,
        'foe-ko': koFoe,
      };
      fixture.derived.combatantOwnerById = {
        [attackerRefId]: 'player-1',
        [defenderRefId]: 'wild',
        'p1-ally': 'player-1',
        'foe-ko': 'wild',
      };
      fixture.derived.masterBattleOptions = {
        ...fixture.derived.masterBattleOptions,
        allowFreeTransformations: false,
      };

      const hook = invokeArenaCombatResolution({
        derived: fixture.derived,
        incrementCombatantActions: vi.fn(),
      });
      await hook.handleRollAccuracy(false);

      expect(fixture.derived.logCombatEvent).toHaveBeenCalledWith(
        'info',
        expect.stringContaining('Mondo Infranto'),
      );
      expect(fixture.derived.logCombatEvent).toHaveBeenCalledWith(
        'info',
        expect.stringContaining('Eevee'),
      );
      expect(fixture.derived.setArenaPendingReactions).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            defenderRefId: 'p1-ally',
            defenderName: 'Eevee',
          }),
        ],
        expect.anything(),
      );

      // With Master Override (allowFreeTransformations: true), manual target defenderRefId is preserved
      hookState.reset();
      hookState.beginRender();
      const overrideFixture = buildDerivedFixture({
        isLive: false,
        attacker,
        defender,
        move,
      });
      const overrideAttackerRefId = overrideFixture.derived.attackerRefId!;
      const overrideDefenderRefId = overrideFixture.derived.defenderRefId!;
      overrideFixture.derived.activeBattlefield = {
        ...createEmptyBattlefield(),
        envChallenge: 'shattered-world',
      };
      overrideFixture.derived.battleSides = {
        format: '2v2',
        allySideIds: [overrideAttackerRefId, 'p1-ally'],
        foeSideIds: [overrideDefenderRefId, 'foe-ko'],
        allActiveIds: [
          overrideAttackerRefId,
          overrideDefenderRefId,
          'p1-ally',
          'foe-ko',
        ],
      };
      overrideFixture.derived.combatantsById = {
        [overrideAttackerRefId]: attacker,
        [overrideDefenderRefId]: defender,
        'p1-ally': ally,
        'foe-ko': koFoe,
      };
      overrideFixture.derived.combatantOwnerById = {
        [overrideAttackerRefId]: 'player-1',
        [overrideDefenderRefId]: 'wild',
        'p1-ally': 'player-1',
        'foe-ko': 'wild',
      };
      overrideFixture.derived.masterBattleOptions = {
        ...overrideFixture.derived.masterBattleOptions,
        allowFreeTransformations: true,
      };

      const overrideHook = invokeArenaCombatResolution({
        derived: overrideFixture.derived,
        incrementCombatantActions: vi.fn(),
      });
      await overrideHook.handleRollAccuracy(false);

      expect(overrideFixture.derived.logCombatEvent).toHaveBeenCalledWith(
        'info',
        expect.stringContaining('Override Master'),
      );
      expect(
        overrideFixture.derived.setArenaPendingReactions,
      ).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            defenderRefId: overrideDefenderRefId,
            defenderName: 'Rattata',
          }),
        ],
        expect.anything(),
      );
    } finally {
      randomSpy.mockRestore();
    }
  });
});

