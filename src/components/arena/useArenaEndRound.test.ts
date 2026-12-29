import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import { commitLocalEndRound } from '../../store/actions/arenaActions';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  onSnapshot: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: {
    currentUser: { uid: 'master-uid' } as { uid: string } | null,
  },
  signInAnonymously: vi.fn(async () => ({ user: { uid: 'master-uid' } })),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: firestoreMocks.runTransaction,
    updateDoc: firestoreMocks.updateDoc,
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

import {
  createDefaultTurnTracker,
  resolveBattleSides,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  createClearedBattlefield,
  createEmptyArenaState,
  createPendingReactionPrompt,
  type RoomDocument,
} from '../../services/roomHelpers';
import { buildFreshRoomDocument } from '../../services/roomService';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type {
  BattlefieldState,
  PokemonInstance,
  PokemonSpecies,
  TurnTrackerState,
} from '../../types';
import {
  executeArenaEndRound,
  type UseArenaEndRoundParams,
} from './useArenaEndRound';
import { resolveCombatantTransform } from './helpers';

function makeSpecies(id: string, name: string): PokemonSpecies {
  return {
    id,
    dexNumber: 1,
    name,
    types: ['Normal'],
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 10,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: [],
    descriptionIt: '',
    learnset: [],
  };
}

function makeMon(
  instanceId: string,
  nickname: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'testmon',
    nickname,
    rank: 'starter',
    nature: 'hardy',
    abilityId: 'static',
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    trainingPoints: 0,
    skills: {},
    currentHp: 6,
    currentWill: 3,
    statuses: [],
    knownMoveIds: ['tackle'],
    happiness: 2,
    loyalty: 2,
    notes: '',
    ...overrides,
  };
}

const TEST_SPECIES = makeSpecies('testmon', 'Testmon');
const TEST_GAME_DATA = {
  speciesMap: { testmon: TEST_SPECIES },
  itemsMap: {},
} as unknown as GameData;

describe('useArenaEndRound atomic round transition regression tests', () => {
  beforeEach(async () => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    firestoreMocks.onSnapshot.mockReset();
    await useRoomStore.getState().leaveRoom();
    useGameStore.getState().resetLocalSession();
  });

  it('live K=2 with active turn tracker, Speed Boost dexterity delta, weather expiration, and battlefield patches runs exactly 1 runTransaction and 0 updateDoc calls', async () => {
    const atk = makeMon('atk-1', 'Ninjask', {
      abilityId: 'speed-boost',
      currentHp: 6,
      statuses: [
        { id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 },
      ],
      chargingMove: { moveId: 'solar-beam', moveNameIt: 'Solarraggio', startedRound: 1 },
    });
    const def = makeMon('def-1', 'Rattata', {
      currentHp: 5,
      statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });

    const roomDoc: RoomDocument = buildFreshRoomDocument({
      roomCode: 'LIVE2A',
      hostId: 'master-1',
      masterUid: 'master-uid',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'init',
      now: 1000,
    });
    roomDoc.weather = 'rain';
    roomDoc.players['master-1'].team = [atk];
    roomDoc.wildRoster = [def];

    const bf: BattlefieldState = {
      ...createClearedBattlefield(),
      terrain: 'electric',
      weatherRoundsLeft: 1,
      terrainRoundsLeft: 1,
      screenRoundsLeft: {
        attacker: { reflect: 1 },
        defender: { 'light-screen': 2 },
      },
      attackerTailwindRounds: 1,
      attackerScreens: ['reflect'],
      defenderScreens: ['light-screen'],
      activeRedirections: [
        {
          refId: 'master-1:atk-1',
          side: 'ally',
          kind: 'follow_me',
          sourceLabel: 'Ninjask',
          round: 1,
        },
      ],
    };

    const tracker: TurnTrackerState = {
      ...createDefaultTurnTracker(1),
      active: true,
      activeTurnRefId: 'wild:def-1',
      entries: [
        {
          refId: 'master-1:atk-1',
          displayName: 'Ninjask',
          side: 'players',
          baseInitiative: 6,
          initiativeDie: 3,
          initiativeTotal: 9,
          actionsUsed: 1,
          turnCompleted: true,
        },
        {
          refId: 'wild:def-1',
          displayName: 'Rattata',
          side: 'foes',
          baseInitiative: 3,
          initiativeDie: 2,
          initiativeTotal: 5,
          actionsUsed: 1,
          turnCompleted: true,
        },
      ],
    };

    roomDoc.arena = {
      ...createEmptyArenaState(),
      round: 1,
      attackerId: 'master-1:atk-1',
      defenderId: 'wild:def-1',
      battlefield: bf,
      turnTracker: tracker,
      pendingReaction: createPendingReactionPrompt({
        moveId: 'tackle',
        moveName: 'Azione',
        attackerRefId: 'master-1:atk-1',
        attackerName: 'Ninjask',
        defenderRefId: 'wild:def-1',
        defenderName: 'Rattata',
        accuracySuccesses: 2,
      }),
    };

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(roomDoc),
          }),
          update: txUpdate,
        }),
    );

    useGameStore.setState({
      trainer: { ...useGameStore.getState().trainer, name: 'Master' },
    });
    useRoomStore.setState({
      roomCode: 'LIVE2A',
      role: 'master',
      playerId: 'master-1',
      status: 'connected',
      roomDoc,
    });

    const onResetForNewRound = vi.fn();

    const params: UseArenaEndRoundParams = {
      data: TEST_GAME_DATA,
      activeArena: roomDoc.arena,
      activeWeather: 'rain',
      activeBattlefield: bf,
      activeDefenseMode: 'videogame',
      activeTurnTracker: tracker,
      activeTurnEntry: tracker.entries[1],
      canAdvanceCurrentTurn: true,
      trickRoomActive: false,
      attacker: atk,
      defender: def,
      attackerRefId: 'master-1:atk-1',
      defenderRefId: 'wild:def-1',
      attackerSpecies: TEST_SPECIES,
      defenderSpecies: TEST_SPECIES,
      attackerMaxHp: 6,
      defenderMaxHp: 6,
      combatantsById: {
        'master-1:atk-1': atk,
        'wild:def-1': def,
      },
      battleSides: resolveBattleSides({
        battlefield: bf,
        attackerId: 'master-1:atk-1',
        defenderId: 'wild:def-1',
      }),
      applyHeldBerryCheck: (pokemon) => ({ pokemon, logText: null }),
      commitEndRoundUnified: async (payload) => {
        const res = await useRoomStore.getState().commitRoomEndRound(payload);
        return { ok: Boolean(res) };
      },
      mutateCombatantPokemon: vi.fn(),
      patchBattlefield: vi.fn(),
      patchLiveBattle: vi.fn(),
      buildHpByRefId: (overrides) => ({
        'master-1:atk-1': overrides?.['master-1:atk-1'] ?? atk.currentHp,
        'wild:def-1': overrides?.['wild:def-1'] ?? def.currentHp,
      }),
      syncTurnTrackerUpdate: vi.fn(),
      resolveCombatantByRef: () => null,
      logCombatEvent: vi.fn(),
      onResetForNewRound,
      onResetForTurnAdvance: vi.fn(),
    };

    await executeArenaEndRound(params);

    // Core regression assertion: 1 runTransaction, 0 updateDoc, 0 legacy side-effect calls
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(txUpdate).toHaveBeenCalledTimes(1);
    expect(params.mutateCombatantPokemon).not.toHaveBeenCalled();
    expect(params.patchBattlefield).not.toHaveBeenCalled();
    expect(params.patchLiveBattle).not.toHaveBeenCalled();
    expect(params.syncTurnTrackerUpdate).not.toHaveBeenCalled();
    expect(params.logCombatEvent).not.toHaveBeenCalled();

    const written = txUpdate.mock.calls[0][1] as Record<string, unknown>;
    const nextArena = written.arena as RoomDocument['arena'];
    expect(nextArena.round).toBe(2);
    expect(nextArena.attackerModifiers.dexterity).toBe(1);
    expect(nextArena.battlefield?.terrain).toBe('none');
    expect(nextArena.battlefield?.attackerTailwindRounds).toBe(0);
    expect(nextArena.battlefield?.attackerScreens).toEqual([]);
    expect(nextArena.battlefield?.defenderScreens).toEqual(['light-screen']);
    expect(nextArena.battlefield?.activeRedirections).toEqual([]);
    expect(nextArena.pendingReaction).toBeNull();
    expect(nextArena.pendingReactions).toEqual([]);
    expect(nextArena.attackerId).toBe('master-1:atk-1');
    expect(nextArena.defenderId).toBe('wild:def-1');
    expect(written.weather).toBe('none');
    expect(written['liveBattle.hitResolved']).toBe(false);
    expect(written['liveBattle.lastActorName']).toBe('Master');

    // Verify sanitizeTwoTurnState cleared chargingMove on flinched attacker
    const savedAtk = (written['players.master-1.team'] as PokemonInstance[])[0];
    expect(savedAtk.chargingMove).toBeNull();
    expect(savedAtk.currentHp).toBe(5);
    const savedDef = (written.wildRoster as PokemonInstance[])[0];
    expect(savedDef.currentHp).toBe(3);

    // Persisted timers & UI reset
    expect(nextArena.battlefield?.weatherRoundsLeft).toBe(0);
    expect(nextArena.battlefield?.terrainRoundsLeft).toBe(0);
    expect(nextArena.battlefield?.screenRoundsLeft).toEqual({
      attacker: {},
      defender: { 'light-screen': 1 },
    });
    expect(onResetForNewRound).toHaveBeenCalledTimes(1);
  });

  it('live K=9 (4v5 horde) with inactive turn tracker syncs all 9 combatants across player teams, wildRoster, and npcRoster in 1 runTransaction and 0 updateDoc calls', async () => {
    const p1a = makeMon('p1-a', 'Ally 1', { currentHp: 6, statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }] });
    const p1b = makeMon('p1-b', 'Ally 2', { currentHp: 6, statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }] });
    const p2a = makeMon('p2-a', 'Ally 3', { currentHp: 6, statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }] });
    const p2b = makeMon('p2-b', 'Ally 4', { currentHp: 6, statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }] });
    const w1 = makeMon('w-1', 'Wild 1', { currentHp: 5, statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }] });
    const w2 = makeMon('w-2', 'Wild 2', { currentHp: 5, statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }] });
    const w3 = makeMon('w-3', 'Wild 3', { currentHp: 5, statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }] });
    const npc1 = makeMon('npc-1', 'NPC 1', { currentHp: 5, statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }] });
    const npc2 = makeMon('npc-2', 'NPC 2', { currentHp: 5, statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }] });

    const roomDoc: RoomDocument = buildFreshRoomDocument({
      roomCode: 'HORDE9',
      hostId: 'master-1',
      masterUid: 'master-uid',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'init',
      now: 1000,
    });
    roomDoc.players['master-1'].team = [p1a, p1b];
    roomDoc.players['player-2'] = {
      ...roomDoc.players['master-1'],
      playerId: 'player-2',
      role: 'player',
      trainerName: 'Brock',
      team: [p2a, p2b],
    };
    roomDoc.wildRoster = [w1, w2, w3];
    roomDoc.npcRoster = [
      { id: 'npc-tr-1', name: 'Recluta', title: 'Team Rocket', rank: 'starter', team: [npc1, npc2] },
    ];

    const bf: BattlefieldState = {
      ...createClearedBattlefield(),
      battleFormat: 'horde',
      allySideIds: ['master-1:p1-a', 'master-1:p1-b', 'player-2:p2-a', 'player-2:p2-b'],
      foeSideIds: ['wild:w-1', 'wild:w-2', 'wild:w-3', 'npc:npc-tr-1:npc-1', 'npc:npc-tr-1:npc-2'],
    };
    roomDoc.arena = {
      ...createEmptyArenaState(),
      round: 2,
      attackerId: 'master-1:p1-a',
      defenderId: 'wild:w-1',
      battlefield: bf,
      turnTracker: createDefaultTurnTracker(2), // inactive
    };

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(roomDoc),
          }),
          update: txUpdate,
        }),
    );

    useRoomStore.setState({
      roomCode: 'HORDE9',
      role: 'master',
      playerId: 'master-1',
      status: 'connected',
      roomDoc,
    });

    const combatantsById: Record<string, PokemonInstance> = {
      'master-1:p1-a': p1a,
      'master-1:p1-b': p1b,
      'player-2:p2-a': p2a,
      'player-2:p2-b': p2b,
      'wild:w-1': w1,
      'wild:w-2': w2,
      'wild:w-3': w3,
      'npc:npc-tr-1:npc-1': npc1,
      'npc:npc-tr-1:npc-2': npc2,
    };

    await executeArenaEndRound({
      data: TEST_GAME_DATA,
      activeArena: roomDoc.arena,
      activeWeather: 'none',
      activeBattlefield: bf,
      activeDefenseMode: 'videogame',
      activeTurnTracker: roomDoc.arena.turnTracker!,
      activeTurnEntry: null,
      canAdvanceCurrentTurn: true,
      trickRoomActive: false,
      attacker: p1a,
      defender: w1,
      attackerRefId: 'master-1:p1-a',
      defenderRefId: 'wild:w-1',
      attackerSpecies: TEST_SPECIES,
      defenderSpecies: TEST_SPECIES,
      attackerMaxHp: 6,
      defenderMaxHp: 6,
      combatantsById,
      battleSides: resolveBattleSides({
        battlefield: bf,
        attackerId: 'master-1:p1-a',
        defenderId: 'wild:w-1',
      }),
      applyHeldBerryCheck: (pokemon) => ({ pokemon, logText: null }),
      commitEndRoundUnified: async (payload) => {
        const res = await useRoomStore.getState().commitRoomEndRound(payload);
        return { ok: Boolean(res) };
      },
      mutateCombatantPokemon: vi.fn(),
      patchBattlefield: vi.fn(),
      patchLiveBattle: vi.fn(),
      buildHpByRefId: () => ({}),
      syncTurnTrackerUpdate: vi.fn(),
      resolveCombatantByRef: () => null,
      logCombatEvent: vi.fn(),
      onResetForNewRound: vi.fn(),
      onResetForTurnAdvance: vi.fn(),
    });

    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(txUpdate).toHaveBeenCalledTimes(1);

    const written = txUpdate.mock.calls[0][1] as Record<string, unknown>;
    expect(
      (written['players.master-1.team'] as PokemonInstance[]).map((m) => m.currentHp),
    ).toEqual([5, 5]);
    expect(
      (written['players.player-2.team'] as PokemonInstance[]).map((m) => m.currentHp),
    ).toEqual([4, 4]);
    expect(
      (written.wildRoster as PokemonInstance[]).map((m) => m.currentHp),
    ).toEqual([4, 4, 4]);
    expect(
      (written.npcRoster as Array<{ team: PokemonInstance[] }>)[0].team.map(
        (m) => m.currentHp,
      ),
    ).toEqual([3, 3]);
    const nextArena = written.arena as RoomDocument['arena'];
    expect(nextArena.round).toBe(3);
    expect(nextArena.combatLog[0].text).toContain('Fine Round 2 → Inizia Round 3.');
  });

  it('offline handleEndRound produces identical combatant HP, stat modifiers, battlefield, weather, and log through commitLocalEndRound', async () => {
    const atk = makeMon('off-atk', 'Ninjask', {
      abilityId: 'speed-boost',
      currentHp: 6,
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const def = makeMon('off-def', 'Rattata', {
      currentHp: 5,
      statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const bf: BattlefieldState = {
      ...createClearedBattlefield(),
      terrain: 'grassy',
      weatherRoundsLeft: 1,
      terrainRoundsLeft: 1,
      attackerTailwindRounds: 1,
    };

    useGameStore.setState({
      team: [atk],
      wildRoster: [def],
      weather: 'rain',
      arena: {
        ...createEmptyArenaState(),
        round: 1,
        attackerId: 'off-atk',
        defenderId: 'off-def',
        battlefield: bf,
      },
    });

    let setCalls = 0;
    const unsub = useGameStore.subscribe(() => {
      setCalls += 1;
    });
    const onResetForNewRound = vi.fn();

    try {
      await executeArenaEndRound({
        data: TEST_GAME_DATA,
        activeArena: useGameStore.getState().arena,
        activeWeather: 'rain',
        activeBattlefield: bf,
        activeDefenseMode: 'videogame',
        activeTurnTracker: useGameStore.getState().arena.turnTracker!,
        activeTurnEntry: null,
        canAdvanceCurrentTurn: true,
        trickRoomActive: false,
        attacker: atk,
        defender: def,
        attackerRefId: 'off-atk',
        defenderRefId: 'off-def',
        attackerSpecies: TEST_SPECIES,
        defenderSpecies: TEST_SPECIES,
        attackerMaxHp: 6,
        defenderMaxHp: 6,
        combatantsById: {
          'off-atk': atk,
          'off-def': def,
        },
        battleSides: resolveBattleSides({
          battlefield: bf,
          attackerId: 'off-atk',
          defenderId: 'off-def',
        }),
        applyHeldBerryCheck: (pokemon) => ({ pokemon, logText: null }),
        commitEndRoundUnified: async (payload) => {
          commitLocalEndRound(payload);
          return { ok: true };
        },
        mutateCombatantPokemon: vi.fn(),
        patchBattlefield: vi.fn(),
        patchLiveBattle: vi.fn(),
        buildHpByRefId: () => ({}),
        syncTurnTrackerUpdate: vi.fn(),
        resolveCombatantByRef: () => null,
        logCombatEvent: vi.fn(),
        onResetForNewRound,
        onResetForTurnAdvance: vi.fn(),
      });
    } finally {
      unsub();
    }

    expect(setCalls).toBe(1);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(onResetForNewRound).toHaveBeenCalledTimes(1);

    const st = useGameStore.getState();
    expect(st.weather).toBe('none');
    // burn1 (-1) + grassy terrain (+1) = 6; poison (-2) + grassy terrain (+1) = 4
    expect(st.team[0].currentHp).toBe(6);
    expect(st.wildRoster[0].currentHp).toBe(4);
    expect(st.arena.round).toBe(2);
    expect(st.arena.attackerModifiers.dexterity).toBe(1);
    expect(st.arena.battlefield?.terrain).toBe('none');
    expect(st.arena.battlefield?.weatherRoundsLeft).toBe(0);
    expect(st.arena.battlefield?.terrainRoundsLeft).toBe(0);
    expect(st.arena.battlefield?.attackerTailwindRounds).toBe(0);
    expect(st.arena.combatLog[0].text).toContain('Fine Round 1 → Inizia Round 2.');
    expect(st.arena.combatLog[0].text).toContain('Il Meteo torna normale.');
    expect(st.arena.combatLog[0].text).toContain('Il Campo svanisce.');
  });

  it('updates both primary slot transforms and transformsByRefId when primary attacker/defender Dynamax ticks or expires', async () => {
    const atk = makeMon('dyn-atk', 'Charizard', { currentHp: 12 });
    const def = makeMon('dyn-def', 'Blastoise', { currentHp: 12 });
    const bf: BattlefieldState = {
      ...createClearedBattlefield(),
      attackerTransform: { kind: 'dynamax', roundsRemaining: 1 },
      defenderTransform: { kind: 'gigamax', roundsRemaining: 2 },
      transformsByRefId: {
        'dyn-atk': { kind: 'dynamax', roundsRemaining: 1 },
        'dyn-def': { kind: 'gigamax', roundsRemaining: 2 },
      },
    };

    useGameStore.setState({
      team: [atk],
      wildRoster: [def],
      weather: 'none',
      arena: {
        ...createEmptyArenaState(),
        round: 1,
        attackerId: 'dyn-atk',
        defenderId: 'dyn-def',
        battlefield: bf,
      },
    });

    let capturedBfPatch: Partial<BattlefieldState> | undefined;
    await executeArenaEndRound({
      data: TEST_GAME_DATA,
      activeArena: useGameStore.getState().arena,
      activeWeather: 'none',
      activeBattlefield: bf,
      activeDefenseMode: 'videogame',
      activeTurnTracker: useGameStore.getState().arena.turnTracker!,
      activeTurnEntry: null,
      canAdvanceCurrentTurn: true,
      trickRoomActive: false,
      attacker: atk,
      defender: def,
      attackerRefId: 'dyn-atk',
      defenderRefId: 'dyn-def',
      attackerSpecies: TEST_SPECIES,
      defenderSpecies: TEST_SPECIES,
      attackerMaxHp: 6,
      defenderMaxHp: 6,
      combatantsById: {
        'dyn-atk': atk,
        'dyn-def': def,
      },
      battleSides: resolveBattleSides({
        battlefield: bf,
        attackerId: 'dyn-atk',
        defenderId: 'dyn-def',
      }),
      applyHeldBerryCheck: (pokemon) => ({ pokemon, logText: null }),
      commitEndRoundUnified: async (payload) => {
        capturedBfPatch = payload.battlefieldPatch;
        commitLocalEndRound(payload);
        return { ok: true };
      },
      mutateCombatantPokemon: vi.fn(),
      patchBattlefield: vi.fn(),
      patchLiveBattle: vi.fn(),
      buildHpByRefId: () => ({}),
      syncTurnTrackerUpdate: vi.fn(),
      resolveCombatantByRef: () => null,
      logCombatEvent: vi.fn(),
      onResetForNewRound: vi.fn(),
      onResetForTurnAdvance: vi.fn(),
    });

    expect(capturedBfPatch?.attackerTransform?.kind).toBe('none');
    expect(capturedBfPatch?.defenderTransform).toMatchObject({
      kind: 'gigamax',
      roundsRemaining: 1,
    });
    expect(capturedBfPatch?.transformsByRefId?.['dyn-atk']?.kind).toBe('none');
    expect(capturedBfPatch?.transformsByRefId?.['dyn-def']).toMatchObject({
      kind: 'gigamax',
      roundsRemaining: 1,
    });

    const nextBf = useGameStore.getState().arena.battlefield!;
    expect(
      resolveCombatantTransform({
        battlefield: nextBf,
        refId: 'dyn-atk',
        role: 'attacker',
        attackerRefId: 'dyn-atk',
        defenderRefId: 'dyn-def',
      })?.kind,
    ).toBe('none');
    expect(
      resolveCombatantTransform({
        battlefield: nextBf,
        refId: 'dyn-def',
        role: 'defender',
        attackerRefId: 'dyn-atk',
        defenderRefId: 'dyn-def',
      }),
    ).toMatchObject({
      kind: 'gigamax',
      roundsRemaining: 1,
    });
  });

  it('preserves untimed manual weather and screens (0 or absent timers) across end of round', async () => {
    const atk = makeMon('man-atk', 'Pikachu', { currentHp: 6 });
    const def = makeMon('man-def', 'Eevee', { currentHp: 6 });
    const bf: BattlefieldState = {
      ...createClearedBattlefield(),
      terrain: 'misty',
      attackerScreens: ['reflect'],
      defenderScreens: ['light-screen'],
    };

    useGameStore.setState({
      team: [atk],
      wildRoster: [def],
      weather: 'rain',
      arena: {
        ...createEmptyArenaState(),
        round: 1,
        attackerId: 'man-atk',
        defenderId: 'man-def',
        battlefield: bf,
      },
    });

    await executeArenaEndRound({
      data: TEST_GAME_DATA,
      activeArena: useGameStore.getState().arena,
      activeWeather: 'rain',
      activeBattlefield: bf,
      activeDefenseMode: 'videogame',
      activeTurnTracker: useGameStore.getState().arena.turnTracker!,
      activeTurnEntry: null,
      canAdvanceCurrentTurn: true,
      trickRoomActive: false,
      attacker: atk,
      defender: def,
      attackerRefId: 'man-atk',
      defenderRefId: 'man-def',
      attackerSpecies: TEST_SPECIES,
      defenderSpecies: TEST_SPECIES,
      attackerMaxHp: 6,
      defenderMaxHp: 6,
      combatantsById: {
        'man-atk': atk,
        'man-def': def,
      },
      battleSides: resolveBattleSides({
        battlefield: bf,
        attackerId: 'man-atk',
        defenderId: 'man-def',
      }),
      applyHeldBerryCheck: (pokemon) => ({ pokemon, logText: null }),
      commitEndRoundUnified: async (payload) => {
        commitLocalEndRound(payload);
        return { ok: true };
      },
      mutateCombatantPokemon: vi.fn(),
      patchBattlefield: vi.fn(),
      patchLiveBattle: vi.fn(),
      buildHpByRefId: () => ({}),
      syncTurnTrackerUpdate: vi.fn(),
      resolveCombatantByRef: () => null,
      logCombatEvent: vi.fn(),
      onResetForNewRound: vi.fn(),
      onResetForTurnAdvance: vi.fn(),
    });

    const st = useGameStore.getState();
    expect(st.weather).toBe('rain');
    expect(st.arena.battlefield?.terrain).toBe('misty');
    expect(st.arena.battlefield?.attackerScreens).toEqual(['reflect']);
    expect(st.arena.battlefield?.defenderScreens).toEqual(['light-screen']);
  });

  describe('bilingual IT and EN round-end logs', () => {
    afterEach(() => {
      resetLanguageStoreForTests();
      resetEnMessagesForTests();
    });

    it('emits localized Tailwind, weather, terrain, screen expiry, and round transition logs in IT and EN', async () => {
      for (const lang of ['it', 'en'] as const) {
        setLanguage(lang);
        setEnMessagesForTests(enMessages);

        const atk = makeMon('bi-atk', 'Pikachu', { currentHp: 6 });
        const def = makeMon('bi-def', 'Rattata', { currentHp: 6 });
        const bf: BattlefieldState = {
          ...createClearedBattlefield(),
          terrain: 'electric',
          weatherRoundsLeft: 1,
          terrainRoundsLeft: 1,
          attackerTailwindRounds: 1,
          attackerScreens: ['reflect'],
          screenRoundsLeft: {
            attacker: { reflect: 1 },
            defender: {},
          },
        };
        let committedText = '';
        await executeArenaEndRound({
          data: TEST_GAME_DATA,
          activeArena: {
            ...createEmptyArenaState(),
            round: 1,
            attackerId: 'bi-atk',
            defenderId: 'bi-def',
            battlefield: bf,
          },
          activeWeather: 'rain',
          activeBattlefield: bf,
          activeDefenseMode: 'videogame',
          activeTurnTracker: createDefaultTurnTracker(1),
          activeTurnEntry: null,
          canAdvanceCurrentTurn: true,
          trickRoomActive: false,
          attacker: atk,
          defender: def,
          attackerRefId: 'bi-atk',
          defenderRefId: 'bi-def',
          attackerSpecies: TEST_SPECIES,
          defenderSpecies: TEST_SPECIES,
          attackerMaxHp: 6,
          defenderMaxHp: 6,
          combatantsById: { 'bi-atk': atk, 'bi-def': def },
          battleSides: resolveBattleSides({
            battlefield: bf,
            attackerId: 'bi-atk',
            defenderId: 'bi-def',
          }),
          applyHeldBerryCheck: (pokemon) => ({ pokemon, logText: null }),
          commitEndRoundUnified: async (payload) => {
            committedText = payload.logEntry?.text ?? '';
            return { ok: true };
          },
          mutateCombatantPokemon: vi.fn(),
          patchBattlefield: vi.fn(),
          patchLiveBattle: vi.fn(),
          buildHpByRefId: () => ({ 'bi-atk': 6, 'bi-def': 6 }),
          syncTurnTrackerUpdate: vi.fn(),
          resolveCombatantByRef: () => null,
          logCombatEvent: vi.fn(),
          onResetForNewRound: vi.fn(),
          onResetForTurnAdvance: vi.fn(),
        });

        if (lang === 'en') {
          expect(committedText).toContain('End of Round 1 → Round 2 begins.');
          expect(committedText).toContain('Tailwind (Attacker) fades away.');
          expect(committedText).toContain('The weather returns to normal.');
          expect(committedText).toContain('The terrain fades away.');
          expect(committedText).toContain(
            'Reflect (−1 Phys.) (Attacker) fades away.',
          );
        } else {
          expect(committedText).toContain('Fine Round 1 → Inizia Round 2.');
          expect(committedText).toContain('Ventoincoda (Attaccante) svanisce.');
          expect(committedText).toContain('Il Meteo torna normale.');
          expect(committedText).toContain('Il Campo svanisce.');
          expect(committedText).toContain(
            'Riflesso (−1 Fis.) (Attaccante) svanisce.',
          );
        }
      }
    });
  });
});
