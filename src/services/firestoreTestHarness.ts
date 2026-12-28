import { expect, vi } from 'vitest';
import type { NpcTrainer, PokemonInstance } from '../types';
import { createEmptyLiveBattle, type RoomDocument } from './roomHelpers';

export interface FirestoreMocks {
  runTransaction: ReturnType<typeof vi.fn>;
  updateDoc: ReturnType<typeof vi.fn>;
  onSnapshot: ReturnType<typeof vi.fn>;
}

export interface AuthMocks {
  authInstance: { currentUser: { uid: string } | null };
  signInAnonymously: ReturnType<typeof vi.fn>;
}

export function createFirestoreMocks(): FirestoreMocks {
  return {
    runTransaction: vi.fn(),
    updateDoc: vi.fn(),
    onSnapshot: vi.fn(),
  };
}

export function createAuthMocks(
  initialUid: string | null = 'test-anon-uid',
): AuthMocks {
  return {
    authInstance: {
      currentUser: initialUid ? { uid: initialUid } : null,
    },
    signInAnonymously: vi.fn(async () => ({
      user: { uid: initialUid ?? 'test-anon-uid' },
    })),
  };
}

export function resetFirestoreAndAuthMocks(
  firestoreMocks: FirestoreMocks,
  authMocks?: AuthMocks,
  defaultUid: string | null = 'test-anon-uid',
): void {
  firestoreMocks.runTransaction.mockReset();
  firestoreMocks.updateDoc.mockReset();
  firestoreMocks.updateDoc.mockResolvedValue(undefined);
  firestoreMocks.onSnapshot.mockReset();
  if (authMocks) {
    authMocks.authInstance.currentUser = defaultUid ? { uid: defaultUid } : null;
    authMocks.signInAnonymously.mockReset();
    authMocks.signInAnonymously.mockImplementation(async () => ({
      user: { uid: defaultUid ?? 'test-anon-uid' },
    }));
  }
}

export interface CapturedTransaction {
  txGet: ReturnType<typeof vi.fn>;
  txSet: ReturnType<typeof vi.fn>;
  txUpdate: ReturnType<typeof vi.fn>;
  getLastRef: () => { id?: string; path?: string } | undefined;
  getLastUpdatePayload: () => Record<string, unknown> | undefined;
  getLastSetPayload: () => Record<string, unknown> | undefined;
}

export function setupTransactionDoc(
  runTransactionMock: ReturnType<typeof vi.fn>,
  docData: RoomDocument | null,
): CapturedTransaction {
  const capturedRefs: Array<{ id?: string; path?: string }> = [];
  const txGet = vi.fn(async (ref: { id?: string; path?: string }) => {
    capturedRefs.push(ref);
    if (typeof ref?.path === 'string' && ref.path.includes('/intents/')) {
      return {
        exists: () => true,
        data: () => ({ status: 'pending' }),
      };
    }
    return {
      exists: () => docData !== null,
      data: () => (docData !== null ? structuredClone(docData) : undefined),
    };
  });
  const txSet = vi.fn();
  const txUpdate = vi.fn();

  runTransactionMock.mockImplementationOnce(
    async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) =>
      callback({ get: txGet, set: txSet, update: txUpdate }),
  );

  return {
    txGet,
    txSet,
    txUpdate,
    getLastRef: () => {
      for (let i = capturedRefs.length - 1; i >= 0; i -= 1) {
        const ref = capturedRefs[i];
        if (
          typeof ref?.path !== 'string' ||
          (!ref.path.includes('/players/') &&
            !ref.path.includes('/masterPrivate/'))
        ) {
          return ref;
        }
      }
      return capturedRefs[capturedRefs.length - 1];
    },
    getLastUpdatePayload: () =>
      txUpdate.mock.calls[txUpdate.mock.calls.length - 1]?.[1] as
        | Record<string, unknown>
        | undefined,
    getLastSetPayload: () =>
      txSet.mock.calls[txSet.mock.calls.length - 1]?.[1] as
        | Record<string, unknown>
        | undefined,
  };
}

export function setupMissingRoomTransaction(
  runTransactionMock: ReturnType<typeof vi.fn>,
): CapturedTransaction {
  return setupTransactionDoc(runTransactionMock, null);
}

export function assertNoUndefinedDeep(value: unknown, path = 'root'): void {
  expect(value, `Expected no undefined at ${path}`).not.toBeUndefined();
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      assertNoUndefinedDeep(item, `${path}[${index}]`);
    });
    return;
  }
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    assertNoUndefinedDeep(entry, `${path}.${key}`);
  }
}

export function makeTestPokemon(
  instanceId: string,
  nickname: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'bulbasaur',
    nickname,
    rank: 'rookie',
    abilityId: 'overgrow',
    nature: 'Calma',
    isWild: false,
    attributes: {
      strength: 2,
      dexterity: 2,
      vitality: 3,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {
      brawl: 2,
      channel: 2,
    },
    currentHp: 6,
    currentWill: 5,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: ['tackle', 'vine-whip'],
    statuses: [],
    ...overrides,
  };
}

export function makeTestNpcTrainer(
  id: string,
  name: string,
  team: PokemonInstance[] = [makeTestPokemon(`${id}-p1`, `${name} Mon`, { currentHp: 6 })],
): NpcTrainer {
  return {
    id,
    name,
    title: 'Rivale',
    rank: 'rookie',
    team,
  };
}

export function makeTestRoomDoc(
  overrides: Partial<RoomDocument> = {},
): RoomDocument {
  const base: RoomDocument = {
    roomCode: 'PIKA-4821',
    hostId: 'plr_master',
    masterUid: 'test-anon-uid',
    createdAt: 1000,
    updatedAt: 1000,
    defenseMode: 'videogame',
    weather: 'none',
    arena: {
      attackerId: 'plr_alice:starter-bulbasaur',
      defenderId: 'wild:wild-rattata',
      round: 1,
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      attackerModifiers: {},
      defenderModifiers: {},
      attackerModifierChannels: {},
      defenderModifierChannels: {},
      combatLog: [],
    },
    wildRoster: [
      makeTestPokemon('wild-rattata', 'Rattata Selvatico', {
        speciesId: 'rattata',
        currentHp: 4,
        isWild: true,
      }),
    ],
    players: {
      plr_master: {
        playerId: 'plr_master',
        authUid: 'test-anon-uid',
        trainerName: 'Master Oak',
        trainerRank: 'master',
        role: 'master',
        team: [makeTestPokemon('master-mew', 'Mew', { currentHp: 8 })],
        pcBox: [],
        money: 5000,
        inventory: { potion: 3 },
        megaCharges: 10,
        pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
        eggs: [],
        ribbons: [],
        badges: 0,
        badgeList: [],
        joinedAt: 1000,
        updatedAt: 1000,
        lastPatchId: 'patch_master_1',
      },
      plr_alice: {
        playerId: 'plr_alice',
        authUid: 'alice-uid',
        trainerName: 'Alice',
        trainerRank: 'rookie',
        role: 'player',
        team: [
          makeTestPokemon('starter-bulbasaur', 'Bulba Alice', { currentHp: 6 }),
          makeTestPokemon('alice-pikachu', 'Pika Alice', {
            speciesId: 'pikachu',
            currentHp: 5,
          }),
        ],
        pcBox: [
          makeTestPokemon('box-charmander', 'Char Box', {
            speciesId: 'charmander',
            currentHp: 5,
          }),
        ],
        money: 1500,
        inventory: {
          potion: 3,
          protein: 2,
          'fire-stone': 1,
          'thunder-stone': 1,
        },
        megaCharges: 5,
        pokedex: { seenSpeciesIds: ['bulbasaur'], caughtSpeciesIds: ['bulbasaur'] },
        eggs: [],
        ribbons: [],
        badges: 0,
        badgeList: [],
        joinedAt: 1002,
        updatedAt: 1002,
        lastPatchId: 'patch_alice_1',
      },
      plr_bob: {
        playerId: 'plr_bob',
        authUid: 'bob-uid',
        trainerName: 'Bob',
        trainerRank: 'rookie',
        role: 'player',
        team: [
          makeTestPokemon('bob-squirtle', 'Squirtle Bob', {
            speciesId: 'squirtle',
            currentHp: 5,
          }),
        ],
        pcBox: [],
        money: 1000,
        inventory: { 'super-potion': 2 },
        megaCharges: 10,
        pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
        eggs: [],
        ribbons: [],
        badges: 0,
        badgeList: [],
        joinedAt: 1001,
        updatedAt: 1001,
        lastPatchId: 'patch_bob_1',
      },
    },
    liveBattle: createEmptyLiveBattle(1000),
    npcRoster: [],
    extendedCheck: null,
    activeContest: null,
    lastNewDayReport: null,
  };

  return {
    ...base,
    ...overrides,
  };
}
