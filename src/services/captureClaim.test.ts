import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CombatantTurnSide, PokemonInstance, PokemonSpecies } from '../types';
import {
  attemptCapture,
  createDefaultTurnTracker,
  type CaptureAttemptResult,
} from '../engine';
import {
  applyAttemptWildCaptureInRoomDoc,
  applyClaimCapturedWildInRoomDoc,
  createClearedBattlefield,
  createEmptyArenaState,
  createEmptyLiveBattle,
  makeCombatantRef,
  normalizeLiveBattleState,
  type RoomDocument,
  type RoomPlayerEntry,
} from './roomHelpers';
import { executeLocalCaptureClaim } from '../components/arena/useArenaCaptureAndEscape';
import { BattlefieldDialogueBox } from '../components/playerArena/BattlefieldHud';
import type { PlayerArenaViewProps } from '../components/playerArena/types';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(async (..._args: unknown[]) => undefined),
  onSnapshot: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: {
    currentUser: { uid: 'player-auth-uid' } as { uid: string } | null,
  },
  signInAnonymously: vi.fn(async () => ({ user: { uid: 'player-auth-uid' } })),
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

import { claimRoomCapturedWildTransaction } from './roomService';
import { useRoomStore } from '../store/useRoomStore';

const ALLOWED_PLAYER_UPDATE_TOP_LEVEL_KEYS = new Set([
  'players',
  'arena',
  'liveBattle',
  'wildRoster',
  'updatedAt',
]);

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'pikachu',
    dexNumber: 25,
    name: 'Pikachu',
    types: ['Electric'],
    baseHp: 3,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 2, max: 6 },
      vitality: { min: 1, max: 5 },
      special: { min: 2, max: 6 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['static'],
    recommendedRank: 'starter',
    weightKg: 6,
    heightM: 0.4,
    evolutions: [],
    learnset: [],
    ...overrides,
  } as unknown as PokemonSpecies;
}

function makePokemon(
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId: 'mon-1',
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'starter',
    isWild: false,
    currentHp: 5,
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
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      allure: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    social: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    abilityId: 'static',
    nature: 'Hardy',
    knownMoveIds: ['tackle'],
    statuses: [],
    happiness: 2,
    loyalty: 2,
    battles: 0,
    victories: 0,
    trainingPoints: 0,
    ...overrides,
  } as unknown as PokemonInstance;
}

function makePlayerEntry(
  overrides: Partial<RoomPlayerEntry> = {},
): RoomPlayerEntry {
  return {
    playerId: 'player-1',
    authUid: 'player-auth-uid',
    trainerName: 'Ash',
    trainerRank: 'starter',
    role: 'player',
    team: [makePokemon({ instanceId: 'ally-1', nickname: 'Charmander', speciesId: 'charmander' })],
    pcBox: [],
    money: 1500,
    inventory: { 'poke-ball': 5 },
    pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
    joinedAt: 1000,
    updatedAt: 1000,
    lastPatchId: 'init',
    ...overrides,
  };
}

function makeTurnEntry(
  refId: string,
  displayName: string,
  side: CombatantTurnSide,
  initiativeTotal: number,
) {
  return {
    refId,
    displayName,
    side,
    baseInitiative: initiativeTotal - 3,
    initiativeDie: 3,
    initiativeTotal,
    actionsUsed: 0,
    turnCompleted: false,
  };
}

function makeRoomDoc(overrides: Partial<RoomDocument> = {}): RoomDocument {
  const wild1 = makePokemon({
    instanceId: 'wild-1',
    speciesId: 'pikachu',
    nickname: 'Wild Pikachu',
    isWild: true,
    currentHp: 1,
  });
  const captureResult = attemptCapture(
    wild1,
    makeSpecies(),
    'master-ball',
    {},
    () => 0.99,
  );
  const arena = createEmptyArenaState();
  arena.attackerId = makeCombatantRef('player-1', 'ally-1');
  arena.defenderId = makeCombatantRef('wild', 'wild-1');
  arena.battlefield = {
    ...createClearedBattlefield(),
    allySideIds: [makeCombatantRef('player-1', 'ally-1')],
    foeSideIds: [makeCombatantRef('wild', 'wild-1')],
  };
  arena.turnTracker = {
    ...createDefaultTurnTracker(),
    active: true,
    activeTurnRefId: makeCombatantRef('wild', 'wild-1'),
    entries: [
      makeTurnEntry(makeCombatantRef('player-1', 'ally-1'), 'Charmander', 'players', 8),
      makeTurnEntry(makeCombatantRef('wild', 'wild-1'), 'Wild Pikachu', 'foes', 6),
    ],
  };

  return {
    roomCode: 'PIKA1234',
    hostId: 'master-1',
    masterUid: 'master-auth-uid',
    createdAt: 1000,
    updatedAt: 1000,
    defenseMode: 'videogame',
    weather: 'none',
    arena,
    wildRoster: [wild1],
    players: {
      'master-1': makePlayerEntry({
        playerId: 'master-1',
        authUid: 'master-auth-uid',
        trainerName: 'Master',
        role: 'master',
      }),
      'player-1': makePlayerEntry(),
    },
    liveBattle: {
      ...createEmptyLiveBattle(1000),
      captureResult,
    },
    ...overrides,
  };
}

function applyDotPathUpdates(
  doc: RoomDocument,
  fields: Record<string, unknown>,
): RoomDocument {
  const clone = structuredClone(doc) as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(fields)) {
    const parts = key.split('.');
    let cursor = clone;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const part = parts[i];
      if (!cursor[part] || typeof cursor[part] !== 'object') {
        cursor[part] = {};
      }
      cursor = cursor[part] as Record<string, unknown>;
    }
    cursor[parts[parts.length - 1]] = structuredClone(value);
  }
  return clone as unknown as RoomDocument;
}

describe('Atomic wild capture claim and target-bound cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.authInstance.currentUser = { uid: 'player-auth-uid' };
  });

  it('populates capturedWildInstanceId and capturedWildRefId when attemptCapture succeeds', () => {
    const wild = makePokemon({
      instanceId: 'wild-pika-42',
      speciesId: 'pikachu',
      nickname: 'Wild Pikachu',
      isWild: true,
      currentHp: 1,
    });
    const species = makeSpecies();

    const masterBallRes = attemptCapture(wild, species, 'master-ball');
    expect(masterBallRes.outcome).toBe('caught');
    expect(masterBallRes.caughtPokemon).not.toBeNull();
    expect(masterBallRes.capturedWildInstanceId).toBe('wild-pika-42');
    expect(masterBallRes.capturedWildRefId).toBe('wild:wild-pika-42');

    const rollCaughtRes = attemptCapture(
      wild,
      species,
      'ultra-ball',
      {},
      () => 0.99,
    );
    expect(rollCaughtRes.outcome).toBe('caught');
    expect(rollCaughtRes.capturedWildInstanceId).toBe('wild-pika-42');
    expect(rollCaughtRes.capturedWildRefId).toBe('wild:wild-pika-42');

    const escapedRes = attemptCapture(
      makePokemon({ ...wild, currentHp: 5 }),
      species,
      'poke-ball',
      {},
      () => 0.01,
    );
    expect(escapedRes.outcome).not.toBe('caught');
    expect(escapedRes.caughtPokemon).toBeNull();
    expect(escapedRes.capturedWildInstanceId).toBeUndefined();
    expect(escapedRes.capturedWildRefId).toBeUndefined();
  });

  it('keeps normalizeLiveBattleState backward-compatible with and without captured wild IDs', () => {
    const wild = makePokemon({
      instanceId: 'wild-legacy',
      speciesId: 'pikachu',
      isWild: true,
    });
    const caught = attemptCapture(wild, makeSpecies(), 'master-ball');
    const legacyCapture: CaptureAttemptResult = { ...caught };
    delete legacyCapture.capturedWildInstanceId;
    delete legacyCapture.capturedWildRefId;

    const normalizedLegacy = normalizeLiveBattleState({
      captureResult: legacyCapture,
    });
    expect(normalizedLegacy.captureResult?.caughtPokemon).not.toBeNull();
    expect(normalizedLegacy.captureResult?.capturedWildInstanceId).toBeUndefined();
    expect(normalizedLegacy.captureResult?.capturedWildRefId).toBeUndefined();

    const normalizedModern = normalizeLiveBattleState({
      captureResult: caught,
    });
    expect(normalizedModern.captureResult?.capturedWildInstanceId).toBe(
      'wild-legacy',
    );
    expect(normalizedModern.captureResult?.capturedWildRefId).toBe(
      'wild:wild-legacy',
    );
  });

  it('atomically adds caught Pokémon for non-Master player, clears captureResult, cleans wildRoster and arena, and respects Firestore rule keys', () => {
    const roomDoc = makeRoomDoc();
    const res = applyClaimCapturedWildInRoomDoc(
      roomDoc,
      'player-1',
      {},
      'patch-claim-1',
      5000,
    );

    expect(res.ok).toBe(true);
    expect(res.destination).toBe('added_to_team');
    expect(res.updatedEntry?.team).toHaveLength(2);
    expect(res.updatedEntry?.pokedex?.caughtSpeciesIds).toContain('pikachu');
    expect(res.nextWildRoster).toHaveLength(0);
    expect(res.nextArena?.defenderId).toBeNull();
    expect(res.nextArena?.battlefield?.foeSideIds).toEqual([]);
    expect(
      res.nextArena?.turnTracker?.entries.some(
        (e) => e.refId === 'wild:wild-1',
      ),
    ).toBe(false);
    expect(res.nextArena?.turnTracker?.activeTurnRefId).toBe('player-1:ally-1');

    const fields = res.firestoreFields ?? {};
    expect(fields['liveBattle.captureResult']).toBeNull();
    expect(fields.wildRoster).toEqual([]);
    expect(fields.updatedAt).toBe(5000);

    // Ensure every top-level key is in the Firestore security rules allowlist
    for (const key of Object.keys(fields)) {
      const topLevel = key.split('.')[0];
      expect(ALLOWED_PLAYER_UPDATE_TOP_LEVEL_KEYS.has(topLevel)).toBe(true);
      expect(key).not.toContain('masterUid');
      expect(key).not.toContain('hostId');
      expect(key).not.toContain('.role');
      expect(key).not.toContain('.authUid');
    }
  });

  it('sends caught Pokémon to PC box when claiming player already has 6 Pokémon', () => {
    const fullTeam = Array.from({ length: 6 }, (_, i) =>
      makePokemon({ instanceId: `ally-${i + 1}`, nickname: `Ally ${i + 1}` }),
    );
    const roomDoc = makeRoomDoc({
      players: {
        'master-1': makePlayerEntry({
          playerId: 'master-1',
          authUid: 'master-auth-uid',
          role: 'master',
        }),
        'player-1': makePlayerEntry({ team: fullTeam, pcBox: [] }),
      },
    });

    const res = applyClaimCapturedWildInRoomDoc(roomDoc, 'player-1');
    expect(res.ok).toBe(true);
    expect(res.destination).toBe('sent_to_pc');
    expect(res.updatedEntry?.team).toHaveLength(6);
    expect(res.updatedEntry?.pcBox).toHaveLength(1);
  });

  it('rejects a second concurrent or repeated claim transaction cleanly without duplicating Pokémon or deleting another wild', async () => {
    const wild1 = makePokemon({
      instanceId: 'wild-1',
      speciesId: 'pikachu',
      nickname: 'Wild Pikachu',
      isWild: true,
    });
    const wild2 = makePokemon({
      instanceId: 'wild-2',
      speciesId: 'eevee',
      nickname: 'Wild Eevee',
      isWild: true,
    });
    const baseDoc = makeRoomDoc({ wildRoster: [wild1, wild2] });
    baseDoc.arena.battlefield = {
      ...createClearedBattlefield(),
      allySideIds: ['player-1:ally-1'],
      foeSideIds: ['wild:wild-1', 'wild:wild-2'],
    };

    let currentDoc = structuredClone(baseDoc);
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(currentDoc),
          }),
          update: (_ref: unknown, fields: Record<string, unknown>) => {
            currentDoc = applyDotPathUpdates(currentDoc, fields);
          },
        };
        return cb(tx);
      },
    );

    const first = await claimRoomCapturedWildTransaction('PIKA1234', 'player-1');
    expect(first.ok).toBe(true);
    expect(currentDoc.players['player-1'].team).toHaveLength(2);
    expect(currentDoc.liveBattle.captureResult).toBeNull();
    expect(currentDoc.wildRoster.map((w) => w.instanceId)).toEqual(['wild-2']);
    expect(currentDoc.arena.defenderId).toBe('wild:wild-2');

    // Second claim (concurrent client or after tab switch) must fail cleanly
    const second = await claimRoomCapturedWildTransaction('PIKA1234', 'player-1');
    expect(second.ok).toBe(false);
    expect(currentDoc.players['player-1'].team).toHaveLength(2);
    expect(currentDoc.wildRoster.map((w) => w.instanceId)).toEqual(['wild-2']);
    expect(currentDoc.arena.defenderId).toBe('wild:wild-2');
  });

  it('removes only the captured wild Pokémon in multi-wild battles even when defender switched before claiming', () => {
    const wild1 = makePokemon({
      instanceId: 'wild-1',
      speciesId: 'pikachu',
      nickname: 'Wild Pikachu',
      isWild: true,
    });
    const wild2 = makePokemon({
      instanceId: 'wild-2',
      speciesId: 'eevee',
      nickname: 'Wild Eevee',
      isWild: true,
    });
    const roomDoc = makeRoomDoc({ wildRoster: [wild1, wild2] });
    // User switches defender to wild-2 BEFORE claiming wild-1
    roomDoc.arena.defenderId = 'wild:wild-2';
    roomDoc.arena.attackerId = 'wild:wild-1';
    roomDoc.arena.battlefield = {
      ...createClearedBattlefield(),
      allySideIds: ['player-1:ally-1'],
      foeSideIds: ['wild:wild-1', 'wild:wild-2'],
    };
    roomDoc.arena.turnTracker = {
      ...createDefaultTurnTracker(),
      active: true,
      activeTurnRefId: 'wild:wild-2',
      entries: [
        makeTurnEntry('player-1:ally-1', 'Charmander', 'players', 8),
        makeTurnEntry('wild:wild-1', 'Wild Pikachu', 'foes', 6),
        makeTurnEntry('wild:wild-2', 'Wild Eevee', 'foes', 5),
      ],
    };

    const res = applyClaimCapturedWildInRoomDoc(roomDoc, 'player-1');
    expect(res.ok).toBe(true);
    expect(res.removedWildInstanceId).toBe('wild-1');
    expect(res.nextWildRoster?.map((w) => w.instanceId)).toEqual(['wild-2']);
    // Newly targeted defender wild-2 must remain intact
    expect(res.nextArena?.defenderId).toBe('wild:wild-2');
    // Matching attackerId wild-1 must be cleared
    expect(res.nextArena?.attackerId).toBeNull();
    expect(res.nextArena?.battlefield?.foeSideIds).toEqual(['wild:wild-2']);
    expect(res.nextArena?.turnTracker?.entries.map((e) => e.refId)).toEqual([
      'player-1:ally-1',
      'wild:wild-2',
    ]);
    expect(res.nextArena?.turnTracker?.activeTurnRefId).toBe('wild:wild-2');
  });

  it('enforces requirePlayerOwnership on claimRoomCapturedWild, preserves captureResult on failure, and keeps removeRoomWild Master-only', async () => {
    const roomDoc = makeRoomDoc();
    useRoomStore.setState({
      roomCode: 'PIKA1234',
      playerId: 'player-1',
      role: 'player',
      status: 'connected',
      roomDoc,
      errorMessage: null,
    });

    // Non-Master cannot call removeRoomWild (remains Master-only)
    const removed = await useRoomStore.getState().removeRoomWild('wild-1');
    expect(removed).toBe(false);

    // Non-Master cannot claim into another player's slot
    const wrongOwner = await useRoomStore
      .getState()
      .claimRoomCapturedWild({ targetPlayerId: 'master-1' });
    expect(wrongOwner.ok).toBe(false);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // Network failure on intent write must NOT clear captureResult
    firestoreMocks.setDoc.mockRejectedValueOnce(
      new Error('network unavailable'),
    );
    const failed = await useRoomStore.getState().claimRoomCapturedWild();
    expect(failed.ok).toBe(false);
    expect(
      useRoomStore.getState().roomDoc?.liveBattle.captureResult?.caughtPokemon,
    ).not.toBeNull();

    // Valid non-Master claim for own player submits a mediated intent, which Master validates and applies
    let storedDoc = structuredClone(roomDoc);
    let submittedIntent: unknown = null;
    firestoreMocks.setDoc.mockImplementationOnce(
      async (_ref: unknown, data: unknown) => {
        submittedIntent = data;
      },
    );
    const succeeded = await useRoomStore.getState().claimRoomCapturedWild();
    expect(succeeded.ok).toBe(true);
    expect(submittedIntent).toMatchObject({
      kind: 'claim_captured_wild',
      playerId: 'player-1',
      status: 'pending',
    });

    // Master processes the pending intent and atomically updates root roomDoc
    const { validateAndApplyRoomIntent } = await import('./roomService');
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: async (ref: { path?: string }) => {
            if (typeof ref?.path === 'string' && ref.path.includes('/intents/')) {
              return {
                exists: () => true,
                data: () => structuredClone(submittedIntent),
              };
            }
            return {
              exists: () => true,
              data: () => structuredClone(storedDoc),
            };
          },
          update: (_ref: unknown, fields: Record<string, unknown>) => {
            storedDoc = applyDotPathUpdates(storedDoc, fields);
          },
        };
        return cb(tx);
      },
    );
    const applied = await validateAndApplyRoomIntent(
      'PIKA1234',
      submittedIntent as Parameters<typeof validateAndApplyRoomIntent>[1],
      storedDoc,
    );
    expect(applied.ok).toBe(true);
    expect(storedDoc.liveBattle.captureResult).toBeNull();
    expect(storedDoc.wildRoster).toEqual([]);
  });

  it('in local mode clears captureResult via patchLiveBattle and removes only the captured wild ID even after defender switch', () => {
    const wild1 = makePokemon({
      instanceId: 'wild-1',
      speciesId: 'pikachu',
      nickname: 'Wild Pikachu',
      isWild: true,
    });
    const wild2 = makePokemon({
      instanceId: 'wild-2',
      speciesId: 'eevee',
      nickname: 'Wild Eevee',
      isWild: true,
    });
    const captureResult = attemptCapture(wild1, makeSpecies(), 'master-ball');
    const addCaughtOrObtainedPokemon = vi.fn(() => ({
      destination: 'added_to_team' as const,
    }));
    const removeWildPokemon = vi.fn();
    const updateArenaBattlefield = vi.fn();
    const syncTurnTrackerUpdate = vi.fn();
    const patchLiveBattle = vi.fn();

    const battlefield = {
      ...createClearedBattlefield(),
      allySideIds: ['ally-1'],
      foeSideIds: ['wild-1', 'wild-2'],
    };
    const tracker = {
      ...createDefaultTurnTracker(),
      active: true,
      activeTurnRefId: 'wild-2',
      entries: [
        makeTurnEntry('ally-1', 'Charmander', 'players', 8),
        makeTurnEntry('wild-1', 'Wild Pikachu', 'foes', 6),
        makeTurnEntry('wild-2', 'Wild Eevee', 'foes', 5),
      ],
    };

    const result = executeLocalCaptureClaim({
      captureResult,
      defender: wild2, // switched target before clicking claim
      defenderRefId: 'wild-2',
      activeBattlefield: battlefield,
      activeTurnTracker: tracker,
      addCaughtOrObtainedPokemon,
      removeWildPokemon,
      updateArenaBattlefield,
      syncTurnTrackerUpdate,
      patchLiveBattle,
    });

    expect(result).toEqual({
      destination: 'added_to_team',
      removedWildInstanceId: 'wild-1',
    });
    expect(removeWildPokemon).toHaveBeenCalledTimes(1);
    expect(removeWildPokemon).toHaveBeenCalledWith('wild-1');
    expect(updateArenaBattlefield).toHaveBeenCalledWith({
      foeSideIds: ['wild-2'],
    });
    expect(syncTurnTrackerUpdate).toHaveBeenCalledTimes(1);
    expect(
      syncTurnTrackerUpdate.mock.calls[0][0].tracker.entries.map(
        (e: { refId: string }) => e.refId,
      ),
    ).toEqual(['ally-1', 'wild-2']);
    expect(patchLiveBattle).toHaveBeenCalledWith({ captureResult: null });
  });

  it('rejects claiming a fabricated wild Pokémon not backed by roomDoc.wildRoster while preserving legacy fallbackWildRefId records', () => {
    const forgedWild = makePokemon({
      instanceId: 'forged-mewtwo',
      speciesId: 'mewtwo',
      nickname: 'Forged Mewtwo',
      isWild: true,
    });
    const forgedCapture = attemptCapture(
      forgedWild,
      makeSpecies({ id: 'mewtwo', name: 'Mewtwo' }),
      'master-ball',
    );
    const roomWithForgedCapture = makeRoomDoc({
      wildRoster: [],
      liveBattle: {
        ...createEmptyLiveBattle(1000),
        captureResult: forgedCapture,
      },
    });

    const forgedRes = applyClaimCapturedWildInRoomDoc(
      roomWithForgedCapture,
      'player-1',
    );
    expect(forgedRes.ok).toBe(false);
    expect(forgedRes.updatedEntry).toBeUndefined();

    // Legacy Master capture without capturedWildInstanceId/RefId still resolves via fallbackWildInstanceId when backed by wildRoster
    const roomLegacy = makeRoomDoc();
    if (roomLegacy.liveBattle.captureResult) {
      delete roomLegacy.liveBattle.captureResult.capturedWildInstanceId;
      delete roomLegacy.liveBattle.captureResult.capturedWildRefId;
    }
    const legacyRes = applyClaimCapturedWildInRoomDoc(roomLegacy, 'player-1', {
      fallbackWildInstanceId: 'wild-1',
    });
    expect(legacyRes.ok).toBe(true);
    expect(legacyRes.claimedPokemon?.speciesId).toBe('pikachu');
    expect(legacyRes.nextWildRoster).toEqual([]);
  });

  it('strips combat resolution flags on non-Master live_battle_patch across all four combat roll paths while blocking standalone hitResolved unlock', async () => {
    const roomDoc = makeRoomDoc();
    roomDoc.liveBattle.hitResolved = false;
    useRoomStore.setState({
      roomCode: 'PIKA1234',
      playerId: 'player-1',
      role: 'player',
      status: 'connected',
      roomDoc,
      errorMessage: null,
    });

    const submittedPayloads: Array<Record<string, unknown>> = [];
    firestoreMocks.setDoc.mockImplementation(
      async (_ref: unknown, data: unknown) => {
        submittedPayloads.push(data as Record<string, unknown>);
      },
    );

    const combatPatches = [
      // 1. Out-of-range miss clear
      {
        selectedMoveId: 'tackle',
        accuracyResult: null,
        reactionResult: null,
        damageResult: null,
        damageApplied: false,
        effectsApplied: false,
        hitResolved: false,
      },
      // 2. Two-turn prep move clear
      {
        selectedMoveId: 'dig',
        accuracyResult: null,
        reactionResult: null,
        damageResult: null,
        damageApplied: false,
        effectsApplied: false,
        hitResolved: false,
      },
      // 3. New accuracy roll
      {
        selectedMoveId: 'thunderbolt',
        accuracyResult: {
          pool: 4,
          dice: [5, 6, 3, 2],
          successes: 2,
          hit: true,
          isCritical: false,
          isBotch: false,
        } as never,
        reactionResult: null,
        damageResult: null,
        damageApplied: false,
        effectsApplied: false,
        hitResolved: false,
      },
      // 4. Damage roll while hitResolved is false
      {
        damageResult: {
          pool: 4,
          dice: [5, 6, 2, 1],
          successes: 2,
          finalDamage: 2,
          formulaSummaryText: '2 danni',
        } as never,
        damageApplied: false,
        effectsApplied: false,
        hitResolved: false,
      },
    ];

    for (const patch of combatPatches) {
      await useRoomStore.getState().updateRoomLiveBattle(patch);
    }

    expect(submittedPayloads).toHaveLength(4);
    for (const intentDoc of submittedPayloads) {
      expect(intentDoc.kind).toBe('live_battle_patch');
      const patchObj = (intentDoc.payload as { patch: Record<string, unknown> })
        .patch;
      expect(patchObj).not.toHaveProperty('damageApplied');
      expect(patchObj).not.toHaveProperty('effectsApplied');
      expect(patchObj).not.toHaveProperty('hitResolved');
      expect(patchObj).not.toHaveProperty('captureResult');
    }

    // Standalone hitResolved unlock when already resolved is blocked on client
    const lockedDoc = makeRoomDoc();
    lockedDoc.liveBattle.hitResolved = true;
    useRoomStore.setState({ roomDoc: lockedDoc });
    const countBefore = submittedPayloads.length;
    await useRoomStore.getState().updateRoomLiveBattle({ hitResolved: false });
    expect(submittedPayloads).toHaveLength(countBefore);
  });

  it('submits attempt_wild_capture and omits null/empty fallback fields on claim_captured_wild for non-Master players', async () => {
    const roomDoc = makeRoomDoc();
    useRoomStore.setState({
      roomCode: 'PIKA1234',
      playerId: 'player-1',
      role: 'player',
      status: 'connected',
      roomDoc,
      errorMessage: null,
    });

    const submittedIntents: Array<Record<string, unknown>> = [];
    firestoreMocks.setDoc.mockImplementation(
      async (_ref: unknown, data: unknown) => {
        submittedIntents.push(data as Record<string, unknown>);
      },
    );

    const attemptRes = await useRoomStore.getState().attemptRoomWildCapture({
      ballId: 'ultra-ball',
      defenderRefId: 'wild:wild-1',
      options: { inCave: true, isNight: false, inWater: false },
    });
    expect(attemptRes.ok).toBe(true);
    expect(submittedIntents[0]).toMatchObject({
      kind: 'attempt_wild_capture',
      playerId: 'player-1',
      status: 'pending',
      payload: {
        ballId: 'ultra-ball',
        defenderRefId: 'wild:wild-1',
        options: { inCave: true, isNight: false, inWater: false },
      },
    });

    // claimRoomCapturedWild with null fallbacks omits both keys
    const claimRes = await useRoomStore.getState().claimRoomCapturedWild({
      fallbackWildInstanceId: null,
      fallbackWildRefId: null,
    });
    expect(claimRes.ok).toBe(true);
    expect(submittedIntents[1]).toMatchObject({
      kind: 'claim_captured_wild',
      playerId: 'player-1',
      status: 'pending',
    });
    expect(submittedIntents[1].payload).toEqual({});

    // claimRoomCapturedWild with non-empty string fallbacks preserves them
    const claimWithStringsRes = await useRoomStore
      .getState()
      .claimRoomCapturedWild({
        fallbackWildInstanceId: 'wild-1',
        fallbackWildRefId: 'wild:wild-1',
      });
    expect(claimWithStringsRes.ok).toBe(true);
    expect(submittedIntents[2].payload).toEqual({
      fallbackWildInstanceId: 'wild-1',
      fallbackWildRefId: 'wild:wild-1',
    });
  });

  describe('catcher ownership enforcement on wild capture claims', () => {
    it('records catcherPlayerId on successful wild capture and omits it on failed capture', () => {
      const species = makeSpecies();
      const baseDoc = makeRoomDoc();
      baseDoc.arena.battleStatus = 'active';
      baseDoc.liveBattle.captureResult = null;
      baseDoc.arena.turnTracker = {
        ...baseDoc.arena.turnTracker!,
        activeTurnRefId: makeCombatantRef('player-1', 'ally-1'),
      };
      baseDoc.players['player-1'].inventory = { 'master-ball': 1, 'poke-ball': 2 };

      // Successful catch (Master Ball) records catcherPlayerId
      const caughtRes = applyAttemptWildCaptureInRoomDoc(
        baseDoc,
        'player-1',
        { ballId: 'master-ball', defenderRefId: 'wild:wild-1' },
        { pikachu: species },
        'patch-catch',
        2000,
        () => 0.99,
      );
      expect(caughtRes.ok).toBe(true);
      expect(caughtRes.captureResult?.outcome).toBe('caught');
      expect(caughtRes.captureResult?.caughtPokemon).not.toBeNull();
      expect(caughtRes.captureResult?.catcherPlayerId).toBe('player-1');

      // Failed catch (rolls all 1s -> escaped) does not record catcherPlayerId
      const escapedRes = applyAttemptWildCaptureInRoomDoc(
        baseDoc,
        'player-1',
        { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
        { pikachu: species },
        'patch-escape',
        2001,
        () => 0.0,
      );
      expect(escapedRes.ok).toBe(true);
      expect(escapedRes.captureResult?.caughtPokemon).toBeNull();
      expect(escapedRes.captureResult?.catcherPlayerId).toBeUndefined();
    });

    it('rejects non-catcher claims and allows the catching player to claim', () => {
      const roomDoc = makeRoomDoc();
      roomDoc.players['player-2'] = makePlayerEntry({
        playerId: 'player-2',
        authUid: 'player-2-auth-uid',
        trainerName: 'Misty',
        team: [
          makePokemon({
            instanceId: 'ally-2',
            nickname: 'Staryu',
            speciesId: 'staryu',
          }),
        ],
      });
      // Even if player-2 is an active participant in the battle, catcherPlayerId='player-1' blocks them
      roomDoc.arena.battlefield = {
        ...roomDoc.arena.battlefield!,
        allySideIds: [
          makeCombatantRef('player-1', 'ally-1'),
          makeCombatantRef('player-2', 'ally-2'),
        ],
      };
      roomDoc.liveBattle.captureResult = {
        ...roomDoc.liveBattle.captureResult!,
        capturedWildInstanceId: 'wild-1',
        capturedWildRefId: 'wild:wild-1',
        catcherPlayerId: 'player-1',
      };

      const rejected = applyClaimCapturedWildInRoomDoc(roomDoc, 'player-2', {
        allowMasterOverride: false,
      });
      expect(rejected.ok).toBe(false);
      expect(rejected.reason).toContain('Solo il giocatore che ha catturato');

      const rejectedDefault = applyClaimCapturedWildInRoomDoc(roomDoc, 'player-2');
      expect(rejectedDefault.ok).toBe(false);

      const allowed = applyClaimCapturedWildInRoomDoc(roomDoc, 'player-1', {
        allowMasterOverride: false,
      });
      expect(allowed.ok).toBe(true);
      expect(allowed.claimedPokemon?.speciesId).toBe('pikachu');
    });

    it('allows Master override claims for any target player', async () => {
      const roomDoc = makeRoomDoc();
      roomDoc.players['player-2'] = makePlayerEntry({
        playerId: 'player-2',
        authUid: 'player-2-auth-uid',
        trainerName: 'Misty',
        team: [],
      });
      roomDoc.liveBattle.captureResult = {
        ...roomDoc.liveBattle.captureResult!,
        capturedWildInstanceId: 'wild-1',
        capturedWildRefId: 'wild:wild-1',
        catcherPlayerId: 'player-1',
      };

      // Direct helper with allowMasterOverride: true succeeds for non-catcher player-2
      const directRes = applyClaimCapturedWildInRoomDoc(roomDoc, 'player-2', {
        allowMasterOverride: true,
      });
      expect(directRes.ok).toBe(true);
      expect(directRes.updatedEntry?.team).toHaveLength(1);

      // Store Master claimRoomCapturedWild path passes allowMasterOverride: true
      let storedDoc = structuredClone(roomDoc);
      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, updateFn: (tx: unknown) => Promise<unknown>) => {
          const tx = {
            get: async (ref: { path?: string }) => {
              const path = String(ref?.path ?? '');
              if (path.includes('/players/')) {
                const pid = path.split('/players/')[1];
                const player = storedDoc.players[pid];
                return { exists: () => Boolean(player), data: () => player };
              }
              return { exists: () => true, data: () => storedDoc };
            },
            update: (
              _ref: unknown,
              fields: Record<string, unknown>,
            ) => {
              storedDoc = applyDotPathUpdates(storedDoc, fields);
            },
            set: () => undefined,
          };
          return updateFn(tx);
        },
      );

      useRoomStore.setState({
        roomCode: 'PIKA1234',
        playerId: 'master-1',
        role: 'master',
        status: 'connected',
        roomDoc: storedDoc,
        errorMessage: null,
      });

      const storeRes = await useRoomStore.getState().claimRoomCapturedWild({
        targetPlayerId: 'player-2',
      });
      expect(storeRes.ok).toBe(true);
    });

    it('handles legacy payloads without catcherPlayerId (or whitespace-only) safely', () => {
      const roomDoc = makeRoomDoc();
      roomDoc.arena.battleStatus = 'active';
      roomDoc.players['bystander-1'] = makePlayerEntry({
        playerId: 'bystander-1',
        authUid: 'bystander-auth-uid',
        trainerName: 'Brock',
        team: [
          makePokemon({
            instanceId: 'bystander-mon',
            nickname: 'Onix',
            speciesId: 'onix',
          }),
        ],
      });
      // Legacy payload: catcherPlayerId absent (or whitespace-only)
      roomDoc.liveBattle.captureResult = {
        ...roomDoc.liveBattle.captureResult!,
        capturedWildInstanceId: 'wild-1',
        capturedWildRefId: 'wild:wild-1',
        catcherPlayerId: '   ',
      };

      // Active battle participant can claim
      const activeRes = applyClaimCapturedWildInRoomDoc(roomDoc, 'player-1');
      expect(activeRes.ok).toBe(true);

      // Non-participant bystander is rejected during active battle
      const bystanderRes = applyClaimCapturedWildInRoomDoc(roomDoc, 'bystander-1');
      expect(bystanderRes.ok).toBe(false);
      expect(bystanderRes.reason).toContain('partecipanti attivi');

      // Master override still allows bystander claim on legacy payload
      const overrideRes = applyClaimCapturedWildInRoomDoc(roomDoc, 'bystander-1', {
        allowMasterOverride: true,
      });
      expect(overrideRes.ok).toBe(true);

      // When battle is idle (not active), legacy payload can be claimed by a room player
      const idleDoc = structuredClone(roomDoc);
      idleDoc.arena = createEmptyArenaState();
      delete idleDoc.liveBattle.captureResult!.catcherPlayerId;
      const idleRes = applyClaimCapturedWildInRoomDoc(idleDoc, 'bystander-1');
      expect(idleRes.ok).toBe(true);
    });

    it('gates the Aggiungi alla squadra button in BattlefieldDialogueBox by catcherPlayerId', () => {
      const baseCapture = makeRoomDoc().liveBattle.captureResult!;
      const makeHudProps = (
        overrides: Partial<PlayerArenaViewProps> = {},
      ): PlayerArenaViewProps =>
        ({
          isLive: true,
          isRoomMaster: false,
          roomPlayerId: 'player-1',
          captureResult: {
            ...baseCapture,
            catcherPlayerId: 'player-1',
          },
          ballFetchMsg: null,
          reactionResult: null,
          damageResult: null,
          hitResolved: false,
          hitChecklist: undefined,
          onChangeHitChecklist: undefined,
          onResolveHitOneTap: undefined,
          onUnlockHitResolved: undefined,
          onApplyDamage: () => undefined,
          onApplyEffects: () => undefined,
          ...overrides,
        }) as unknown as PlayerArenaViewProps;

      const baseCtx = {
        setHitExceptionsOpenScope: () => undefined,
        isAddingCaught: false,
        openHistoryDialog: () => undefined,
        handleAddCaughtClick: async () => undefined,
        controlsAttacker: false,
        hitExceptionsScopeKey: 'scope',
        showHitExceptions: false,
        hit: false,
        canApplyDamage: false,
        canApplyEffects: false,
        isSelectedMoveNeverMiss: false,
        message: 'Wild Pikachu catturato!',
        allBatchReactions: [],
        primaryWaitingReaction: null,
        showGlobalReactionButtons: false,
        hasParallelReactionSummary: false,
        resolvedBatchReactionsCount: 0,
        isSupportOrZeroPowerMove: false,
      } as unknown as Parameters<typeof BattlefieldDialogueBox>[0]['ctx'];

      // Catcher sees button
      const catcherHtml = renderToStaticMarkup(
        createElement(BattlefieldDialogueBox, { p: makeHudProps(), ctx: baseCtx }),
      );
      expect(catcherHtml).toContain('Aggiungi alla squadra');

      // Other live non-Master player does NOT see button
      const otherPlayerHtml = renderToStaticMarkup(
        createElement(BattlefieldDialogueBox, {
          p: makeHudProps({ roomPlayerId: 'player-2' }),
          ctx: baseCtx,
        }),
      );
      expect(otherPlayerHtml).not.toContain('Aggiungi alla squadra');

      // Master sees button even when catcherPlayerId is another player
      const masterHtml = renderToStaticMarkup(
        createElement(BattlefieldDialogueBox, {
          p: makeHudProps({ isRoomMaster: true, roomPlayerId: 'master-1' }),
          ctx: baseCtx,
        }),
      );
      expect(masterHtml).toContain('Aggiungi alla squadra');

      // Legacy capture without catcherPlayerId shows button
      const legacyHtml = renderToStaticMarkup(
        createElement(BattlefieldDialogueBox, {
          p: makeHudProps({
            roomPlayerId: 'player-2',
            captureResult: { ...baseCapture, catcherPlayerId: undefined },
          }),
          ctx: baseCtx,
        }),
      );
      expect(legacyHtml).toContain('Aggiungi alla squadra');

      // Offline mode shows button
      const offlineHtml = renderToStaticMarkup(
        createElement(BattlefieldDialogueBox, {
          p: makeHudProps({ isLive: false, roomPlayerId: 'player-2' }),
          ctx: baseCtx,
        }),
      );
      expect(offlineHtml).toContain('Aggiungi alla squadra');
    });
  });
});
