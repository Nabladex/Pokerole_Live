import { beforeEach, describe, expect, it, vi } from 'vitest';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  onSnapshot: vi.fn(),
  getDocs: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: {
    currentUser: { uid: 'master-uid-1' } as { uid: string } | null,
  },
  signInAnonymously: vi.fn(async () => ({
    user: { uid: 'master-uid-1' },
  })),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: firestoreMocks.runTransaction,
    updateDoc: firestoreMocks.updateDoc,
    onSnapshot: firestoreMocks.onSnapshot,
    getDocs: firestoreMocks.getDocs,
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

import mapTabSource from '../../components/MapTab.tsx?raw';
import {
  buildFreshRoomDocument,
  patchRoomMapTokenWithSheetTransaction,
  RoomDocumentSizeLimitError,
  RoomImageBudgetLimitError,
  type LinkedMapSheetMutation,
} from '../roomService';
import {
  applyUpsertMapToken,
  createDefaultRoomMapState,
  MapAuthorizationError,
  type RoomDocument,
} from './index';
import { useRoomStore } from '../../store/useRoomStore';
import type {
  ActiveStatus,
  MapToken,
  NpcTrainer,
  PokemonInstance,
  RoomMapSecretsDocument,
} from '../../types';
import { MAX_ROOM_IMAGES_BYTES } from '../../utils/mapImage';

function getDocPath(ref: unknown): string {
  if (ref && typeof ref === 'object' && 'path' in ref) {
    return String((ref as { path: unknown }).path);
  }
  return '';
}

function makePokemon(
  instanceId: string,
  nickname: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    nickname,
    rank: 'starter',
    abilityId: 'static',
    nature: 'Hardy',
    heldItem: '',
    currentHp: 6,
    currentWill: 4,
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
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 0,
      stealth: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    knownMoveIds: [],
    statuses: [],
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    ...overrides,
  };
}

function makeNpcTrainer(id: string, name: string, team: PokemonInstance[] = []): NpcTrainer {
  return {
    id,
    name,
    title: 'Boss',
    rank: 'starter',
    team,
  };
}

function makeLinkedToken(overrides: Partial<MapToken>): MapToken {
  return {
    id: 'tok_1',
    kind: 'pokemon',
    name: 'Pikachu',
    affiliation: 'ally',
    ownerPlayerId: 'player-1',
    x: 40,
    y: 50,
    size: 1,
    currentHp: 6,
    maxHp: 6,
    currentWill: 4,
    maxWill: 4,
    movementCells: 4,
    initiative: 6,
    statuses: [],
    ...overrides,
  };
}

function setNestedField(
  target: Record<string, unknown>,
  dotPath: string,
  value: unknown,
): void {
  const parts = dotPath.split('.');
  let cur: Record<string, unknown> = target;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i];
    const next = cur[key];
    if (!next || typeof next !== 'object' || Array.isArray(next)) {
      cur[key] = {};
    } else {
      cur[key] = { ...(next as Record<string, unknown>) };
    }
    cur = cur[key] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
}

interface InMemoryRoomDb {
  roomDoc: RoomDocument;
  secretsDoc: RoomMapSecretsDocument | null;
  subcollectionPlayers: Map<string, Record<string, unknown>>;
  txUpdateCalls: Array<{ path: string; data: Record<string, unknown> }>;
  txSetCalls: Array<{ path: string; data: Record<string, unknown> }>;
}

function createInMemoryRoomDb(
  roomDoc: RoomDocument,
  options?: {
    secretsDoc?: RoomMapSecretsDocument | null;
    subcollectionPlayers?: Record<string, Record<string, unknown>>;
  },
): InMemoryRoomDb {
  const db: InMemoryRoomDb = {
    roomDoc: structuredClone(roomDoc),
    secretsDoc: options?.secretsDoc ? structuredClone(options.secretsDoc) : null,
    subcollectionPlayers: new Map(
      Object.entries(options?.subcollectionPlayers ?? {}).map(([k, v]) => [
        k,
        structuredClone(v),
      ]),
    ),
    txUpdateCalls: [],
    txSetCalls: [],
  };

  firestoreMocks.getDocs.mockImplementation(async () => ({
    docs: Array.from(db.subcollectionPlayers.entries()).map(([id, data]) => ({
      id,
      data: () => structuredClone(data),
    })),
  }));

  firestoreMocks.runTransaction.mockImplementation(
    async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) => {
      const stagedUpdates: Array<{ path: string; data: Record<string, unknown> }> = [];
      const stagedSets: Array<{ path: string; data: Record<string, unknown> }> = [];
      const tx = {
        get: vi.fn(async (ref: unknown) => {
          const path = getDocPath(ref);
          if (path === `rooms/${db.roomDoc.roomCode}`) {
            return {
              exists: () => true,
              data: () => structuredClone(db.roomDoc),
            };
          }
          if (path === `rooms/${db.roomDoc.roomCode}/masterPrivate/mapSecrets`) {
            return {
              exists: () => db.secretsDoc !== null,
              data: () => (db.secretsDoc ? structuredClone(db.secretsDoc) : undefined),
            };
          }
          const playerPrefix = `rooms/${db.roomDoc.roomCode}/players/`;
          if (path.startsWith(playerPrefix)) {
            const pid = path.slice(playerPrefix.length);
            const entry = db.subcollectionPlayers.get(pid);
            return {
              exists: () => entry !== undefined,
              data: () => (entry ? structuredClone(entry) : undefined),
            };
          }
          return { exists: () => false, data: () => undefined };
        }),
        update: vi.fn((ref: unknown, data: Record<string, unknown>) => {
          stagedUpdates.push({ path: getDocPath(ref), data: structuredClone(data) });
        }),
        set: vi.fn((ref: unknown, data: Record<string, unknown>) => {
          stagedSets.push({ path: getDocPath(ref), data: structuredClone(data) });
        }),
      };

      const result = await callback(tx);

      // Commit staged writes only if the transaction callback succeeded
      for (const upd of stagedUpdates) {
        db.txUpdateCalls.push(upd);
        if (upd.path === `rooms/${db.roomDoc.roomCode}`) {
          const nextRoot = structuredClone(db.roomDoc) as unknown as Record<string, unknown>;
          for (const [k, v] of Object.entries(upd.data)) {
            if (k.includes('.')) {
              setNestedField(nextRoot, k, v);
            } else {
              nextRoot[k] = v;
            }
          }
          db.roomDoc = nextRoot as unknown as RoomDocument;
        } else {
          const playerPrefix = `rooms/${db.roomDoc.roomCode}/players/`;
          if (upd.path.startsWith(playerPrefix)) {
            const pid = upd.path.slice(playerPrefix.length);
            const prev = structuredClone(db.subcollectionPlayers.get(pid) ?? {});
            for (const [k, v] of Object.entries(upd.data)) {
              if (k.includes('.')) {
                setNestedField(prev, k, v);
              } else {
                prev[k] = v;
              }
            }
            db.subcollectionPlayers.set(pid, prev);
          }
        }
      }
      for (const s of stagedSets) {
        db.txSetCalls.push(s);
        if (s.path === `rooms/${db.roomDoc.roomCode}/masterPrivate/mapSecrets`) {
          db.secretsDoc = structuredClone(s.data) as unknown as RoomMapSecretsDocument;
        } else {
          const playerPrefix = `rooms/${db.roomDoc.roomCode}/players/`;
          if (s.path.startsWith(playerPrefix)) {
            const pid = s.path.slice(playerPrefix.length);
            db.subcollectionPlayers.set(pid, structuredClone(s.data));
          }
        }
      }

      return result;
    },
  );

  return db;
}

function makeRoomWithLinkedTokens(roomCode = 'PIKA-7777'): {
  roomDoc: RoomDocument;
  mapId: string;
} {
  const doc = buildFreshRoomDocument({
    roomCode,
    hostId: 'master-1',
    masterUid: 'master-uid-1',
    trainerName: 'Master',
    trainerRank: 'starter',
    defenseMode: 'videogame',
    patchId: 'patch-init',
    now: 1000,
  });

  const playerPika = makePokemon('pk-p1', 'Sparky', { currentHp: 6, currentWill: 4 });
  const wildEevee = makePokemon('pk-wild-1', 'Wild Eevee', { currentHp: 5, currentWill: 3 });
  const npcZubat = makePokemon('pk-npc-1', 'Boss Zubat', { currentHp: 5, currentWill: 3 });
  const npcBoss = makeNpcTrainer('npc-1', 'Giovanni', [npcZubat]);

  doc.players['player-1'] = {
    ...doc.players['master-1'],
    playerId: 'player-1',
    authUid: 'player-uid-1',
    trainerName: 'Ash',
    role: 'player',
    team: [playerPika],
    trainerSheet: {
      ...doc.players['master-1'].trainerSheet,
      currentHp: 5,
      currentWill: 4,
      statuses: [],
    },
    lastPatchId: 'patch-p1',
  };
  doc.wildRoster = [wildEevee];
  doc.npcRoster = [npcBoss];

  let mapState = createDefaultRoomMapState(1000);
  const mapId = mapState.activeMapId;
  mapState = applyUpsertMapToken(
    mapState,
    mapId,
    makeLinkedToken({
      id: 'tok_player_pkmn',
      kind: 'pokemon',
      name: 'Sparky',
      ownerPlayerId: 'player-1',
      linkedPokemonRefId: 'player-1:pk-p1',
      currentHp: 6,
      maxHp: 6,
      currentWill: 4,
      maxWill: 4,
    }),
    1000,
  );
  mapState = applyUpsertMapToken(
    mapState,
    mapId,
    makeLinkedToken({
      id: 'tok_wild_pkmn',
      kind: 'pokemon',
      name: 'Wild Eevee',
      affiliation: 'wild',
      ownerPlayerId: 'master-1',
      linkedPokemonRefId: 'wild:pk-wild-1',
      currentHp: 5,
      maxHp: 5,
      currentWill: 3,
      maxWill: 3,
    }),
    1000,
  );
  mapState = applyUpsertMapToken(
    mapState,
    mapId,
    makeLinkedToken({
      id: 'tok_npc_pkmn',
      kind: 'pokemon',
      name: 'Boss Zubat',
      affiliation: 'enemy',
      ownerPlayerId: 'npc:npc-1',
      linkedPokemonRefId: 'npc:npc-1:pk-npc-1',
      currentHp: 5,
      maxHp: 5,
      currentWill: 3,
      maxWill: 3,
    }),
    1000,
  );
  mapState = applyUpsertMapToken(
    mapState,
    mapId,
    makeLinkedToken({
      id: 'tok_player_trainer',
      kind: 'trainer',
      name: 'Ash',
      ownerPlayerId: 'player-1',
      currentHp: 5,
      maxHp: 5,
      currentWill: 4,
      maxWill: 4,
      customImageUrl: 'data:image/webp;base64,AAAA',
    }),
    1000,
  );
  mapState = applyUpsertMapToken(
    mapState,
    mapId,
    makeLinkedToken({
      id: 'tok_npc_trainer',
      kind: 'npc',
      name: 'Giovanni',
      affiliation: 'npc',
      ownerPlayerId: 'npc:npc-1',
      currentHp: 5,
      maxHp: 5,
      currentWill: 4,
      maxWill: 4,
      customImageUrl: 'data:image/webp;base64,BBBB',
    }),
    1000,
  );

  doc.mapState = mapState;
  return { roomDoc: doc, mapId };
}

describe('Atomic combined map + linked sheet transaction', () => {
  beforeEach(async () => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    firestoreMocks.onSnapshot.mockReset();
    firestoreMocks.getDocs.mockReset();
    authMocks.authInstance.currentUser = { uid: 'master-uid-1' };

    await useRoomStore.getState().leaveRoom();
    useRoomStore.setState({
      playerId: 'master-1',
      roomCode: null,
      role: null,
      status: 'disconnected',
      roomDoc: null,
      errorMessage: null,
    });
  });

  describe('patchRoomMapTokenWithSheetTransaction (service)', () => {
    it('commits linked player Pokémon map token + team sheet in a single transaction (legacy root doc)', async () => {
      const { roomDoc, mapId } = makeRoomWithLinkedTokens();
      const db = createInMemoryRoomDb(roomDoc);

      const res = await patchRoomMapTokenWithSheetTransaction(
        'PIKA-7777',
        mapId,
        'tok_player_pkmn',
        { currentHp: 4, maxHp: 6 },
        { kind: 'pokemon', refId: 'player-1:pk-p1', patch: { currentHp: 4 } },
        { role: 'master', playerId: 'master-1' },
      );

      expect(res.ok).toBe(true);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(db.txUpdateCalls).toHaveLength(1);
      expect(db.txUpdateCalls[0].path).toBe('rooms/PIKA-7777');

      const token = db.roomDoc.mapState!.maps
        .find((m) => m.id === mapId)!
        .tokens.find((t) => t.id === 'tok_player_pkmn')!;
      expect(token.currentHp).toBe(4);
      expect(db.roomDoc.players['player-1'].team[0].currentHp).toBe(4);
    });

    it('commits linked player Pokémon stored in subcollection in a single runTransaction call', async () => {
      const { roomDoc, mapId } = makeRoomWithLinkedTokens();
      const subPlayer = structuredClone(roomDoc.players['player-1']);
      delete roomDoc.players['player-1'];
      const db = createInMemoryRoomDb(roomDoc, {
        subcollectionPlayers: {
          'player-1': subPlayer as unknown as Record<string, unknown>,
        },
      });

      const res = await patchRoomMapTokenWithSheetTransaction(
        'PIKA-7777',
        mapId,
        'tok_player_pkmn',
        { currentWill: 2, maxWill: 4 },
        { kind: 'pokemon', refId: 'player-1:pk-p1', patch: { currentWill: 2 } },
        { role: 'master', playerId: 'master-1' },
      );

      expect(res.ok).toBe(true);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      const token = db.roomDoc.mapState!.maps
        .find((m) => m.id === mapId)!
        .tokens.find((t) => t.id === 'tok_player_pkmn')!;
      expect(token.currentWill).toBe(2);
      const updatedSub = db.subcollectionPlayers.get('player-1') as {
        team: PokemonInstance[];
      };
      expect(updatedSub.team[0].currentWill).toBe(2);
    });

    it('commits linked wild Pokémon map token + wildRoster in a single transaction', async () => {
      const { roomDoc, mapId } = makeRoomWithLinkedTokens();
      const db = createInMemoryRoomDb(roomDoc);

      const burnStatus: ActiveStatus = {
        id: 'burn1',
        roundsElapsed: 0,
        treatmentSuccesses: 0,
      };
      const res = await patchRoomMapTokenWithSheetTransaction(
        'PIKA-7777',
        mapId,
        'tok_wild_pkmn',
        { statuses: ['BRN'] },
        {
          kind: 'pokemon',
          refId: 'wild:pk-wild-1',
          patch: { statuses: [burnStatus] },
        },
        { role: 'master', playerId: 'master-1' },
      );

      expect(res.ok).toBe(true);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(db.txUpdateCalls).toHaveLength(1);
      const token = db.roomDoc.mapState!.maps
        .find((m) => m.id === mapId)!
        .tokens.find((t) => t.id === 'tok_wild_pkmn')!;
      expect(token.statuses).toEqual(['BRN']);
      expect(db.roomDoc.wildRoster[0].statuses).toEqual([burnStatus]);
    });

    it('commits linked player Trainer map token + trainerSheet atomically (including avatar clearing customImageUrl)', async () => {
      const { roomDoc, mapId } = makeRoomWithLinkedTokens();
      const db = createInMemoryRoomDb(roomDoc);
      const nextAvatar = 'data:image/webp;base64,CCCC';

      const res = await patchRoomMapTokenWithSheetTransaction(
        'PIKA-7777',
        mapId,
        'tok_player_trainer',
        { customImageUrl: undefined },
        {
          kind: 'player_trainer',
          targetPlayerId: 'player-1',
          trainerPatch: { trainerSheetPatch: { avatarUrl: nextAvatar } },
        },
        { role: 'master', playerId: 'master-1' },
      );

      expect(res.ok).toBe(true);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(db.txUpdateCalls).toHaveLength(1);
      const token = db.roomDoc.mapState!.maps
        .find((m) => m.id === mapId)!
        .tokens.find((t) => t.id === 'tok_player_trainer')!;
      expect(token.customImageUrl).toBeUndefined();
      expect(db.roomDoc.players['player-1'].trainerSheet?.avatarUrl).toBe(
        nextAvatar,
      );
    });

    it('commits linked NPC trainer and NPC team Pokémon in a single transaction', async () => {
      const { roomDoc, mapId } = makeRoomWithLinkedTokens();
      const db = createInMemoryRoomDb(roomDoc);

      const pkmnRes = await patchRoomMapTokenWithSheetTransaction(
        'PIKA-7777',
        mapId,
        'tok_npc_pkmn',
        { currentHp: 3, maxHp: 5 },
        {
          kind: 'npc_pokemon',
          npcId: 'npc-1',
          instanceId: 'pk-npc-1',
          patch: { currentHp: 3 },
        },
        { role: 'master', playerId: 'master-1' },
      );

      expect(pkmnRes.ok).toBe(true);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(db.txUpdateCalls).toHaveLength(1);
      expect(db.roomDoc.npcRoster![0].team[0].currentHp).toBe(3);

      const updatedNpc: NpcTrainer = {
        ...db.roomDoc.npcRoster![0],
        avatarUrl: 'data:image/webp;base64,DDDD',
      };
      const npcRes = await patchRoomMapTokenWithSheetTransaction(
        'PIKA-7777',
        mapId,
        'tok_npc_trainer',
        { customImageUrl: undefined },
        { kind: 'npc_trainer', npc: updatedNpc },
        { role: 'master', playerId: 'master-1' },
      );

      expect(npcRes.ok).toBe(true);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(2);
      expect(db.txUpdateCalls).toHaveLength(2);
      expect(db.roomDoc.npcRoster![0].avatarUrl).toBe(
        'data:image/webp;base64,DDDD',
      );
      const npcToken = db.roomDoc.mapState!.maps
        .find((m) => m.id === mapId)!
        .tokens.find((t) => t.id === 'tok_npc_trainer')!;
      expect(npcToken.customImageUrl).toBeUndefined();
    });

    it('preserves masterPrivate/mapSecrets hidden tokens during composite linked edits', async () => {
      const { roomDoc, mapId } = makeRoomWithLinkedTokens();
      const hiddenToken = makeLinkedToken({
        id: 'tok_hidden_boss',
        name: 'Hidden Boss',
        hiddenFromPlayers: true,
        customImageUrl: 'data:image/webp;base64,EEEE',
      });
      const secretsDoc: RoomMapSecretsDocument = {
        version: 1,
        updatedAt: 1000,
        scenes: {
          [mapId]: {
            hiddenTokens: { [hiddenToken.id]: hiddenToken },
            hiddenHotspots: {},
            hotspotGmNotes: {},
          },
        },
      };
      const db = createInMemoryRoomDb(roomDoc, { secretsDoc });

      const res = await patchRoomMapTokenWithSheetTransaction(
        'PIKA-7777',
        mapId,
        'tok_player_pkmn',
        { currentHp: 5, maxHp: 6 },
        { kind: 'pokemon', refId: 'player-1:pk-p1', patch: { currentHp: 5 } },
        { role: 'master', playerId: 'master-1' },
      );

      expect(res.ok).toBe(true);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      // Hidden token remains isolated in mapSecrets and absent from public mapState
      const publicTokens = db.roomDoc.mapState!.maps.find((m) => m.id === mapId)!.tokens;
      expect(publicTokens.some((t) => t.id === 'tok_hidden_boss')).toBe(false);
      expect(db.secretsDoc?.scenes[mapId]?.hiddenTokens?.tok_hidden_boss?.id).toBe(
        'tok_hidden_boss',
      );
      // Full merged return includes the hidden token
      expect(
        res.mapState!.maps
          .find((m) => m.id === mapId)!
          .tokens.some((t) => t.id === 'tok_hidden_boss'),
      ).toBe(true);
    });

    it('rejects non-master actors before opening a transaction', async () => {
      await expect(
        patchRoomMapTokenWithSheetTransaction(
          'PIKA-7777',
          'map_bosco_smeraldo',
          'tok_player_pkmn',
          { currentHp: 3, maxHp: 6 },
          { kind: 'pokemon', refId: 'player-1:pk-p1', patch: { currentHp: 3 } },
          { role: 'player', playerId: 'player-1' },
        ),
      ).rejects.toThrow(MapAuthorizationError);
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    });

    it('leaves both mapState and linked sheet unchanged on simulated transaction failure, size-limit error, or image-budget error', async () => {
      const { roomDoc, mapId } = makeRoomWithLinkedTokens();
      const db = createInMemoryRoomDb(roomDoc);

      // 1) Simulated Firestore transaction failure
      firestoreMocks.runTransaction.mockRejectedValueOnce(
        new Error('simulated-tx-abort'),
      );
      await expect(
        patchRoomMapTokenWithSheetTransaction(
          'PIKA-7777',
          mapId,
          'tok_player_pkmn',
          { currentHp: 1, maxHp: 6 },
          { kind: 'pokemon', refId: 'player-1:pk-p1', patch: { currentHp: 1 } },
          { role: 'master', playerId: 'master-1' },
        ),
      ).rejects.toThrow('simulated-tx-abort');
      expect(
        db.roomDoc.mapState!.maps
          .find((m) => m.id === mapId)!
          .tokens.find((t) => t.id === 'tok_player_pkmn')!.currentHp,
      ).toBe(6);
      expect(db.roomDoc.players['player-1'].team[0].currentHp).toBe(6);

      // 2) Document size-limit error leaves both mapState and linked sheet unchanged
      db.roomDoc.npcRoster = Array.from({ length: 10 }, (_, i) =>
        makeNpcTrainer(`npc-pad-${i}`, `Pad NPC ${i} ${'X'.repeat(110_000)}`, [
          makePokemon(`pad-pk-${i}`, `Pad Mon ${i}`),
        ]),
      );
      await expect(
        patchRoomMapTokenWithSheetTransaction(
          'PIKA-7777',
          mapId,
          'tok_player_pkmn',
          { currentHp: 2, maxHp: 6 },
          { kind: 'pokemon', refId: 'player-1:pk-p1', patch: { currentHp: 2 } },
          { role: 'master', playerId: 'master-1' },
        ),
      ).rejects.toThrow(RoomDocumentSizeLimitError);
      expect(db.txUpdateCalls).toHaveLength(0);
      expect(
        db.roomDoc.mapState!.maps
          .find((m) => m.id === mapId)!
          .tokens.find((t) => t.id === 'tok_player_pkmn')!.currentHp,
      ).toBe(6);
      expect(db.roomDoc.players['player-1'].team[0].currentHp).toBe(6);

      // 3) Image budget limit error leaves both mapState and linked sheet unchanged
      const { roomDoc: freshDoc, mapId: freshMapId } = makeRoomWithLinkedTokens();
      freshDoc.mapState!.maps[0].backgroundKind = 'image';
      freshDoc.mapState!.maps[0].imageUrl = `data:image/webp;base64,${'A'.repeat(MAX_ROOM_IMAGES_BYTES - 10_000)}`;
      const extraAvatar15k = `data:image/webp;base64,${'C'.repeat(15_000)}`;
      const freshDb = createInMemoryRoomDb(freshDoc);
      const oversizedNpc: NpcTrainer = {
        ...freshDoc.npcRoster![0],
        avatarUrl: extraAvatar15k,
      };
      await expect(
        patchRoomMapTokenWithSheetTransaction(
          'PIKA-7777',
          freshMapId,
          'tok_npc_trainer',
          { customImageUrl: undefined },
          { kind: 'npc_trainer', npc: oversizedNpc },
          { role: 'master', playerId: 'master-1' },
        ),
      ).rejects.toThrow(RoomImageBudgetLimitError);
      expect(freshDb.txUpdateCalls).toHaveLength(0);
      expect(
        freshDb.roomDoc.mapState!.maps
          .find((m) => m.id === freshMapId)!
          .tokens.find((t) => t.id === 'tok_npc_trainer')!.customImageUrl,
      ).toBe('data:image/webp;base64,BBBB');
      expect(freshDb.roomDoc.npcRoster![0].avatarUrl).toBeUndefined();
    });
  });

  describe('useRoomStore.patchRoomMapTokenWithSheet (C = 4 rapid edits per handler)', () => {
    it('executes runTransaction exactly C = 4 times (1 per edit) across all 5 linked edit types', async () => {
      const { roomDoc, mapId } = makeRoomWithLinkedTokens();
      const db = createInMemoryRoomDb(roomDoc);

      useRoomStore.setState({
        playerId: 'master-1',
        roomCode: 'PIKA-7777',
        role: 'master',
        status: 'connected',
        roomDoc: db.roomDoc,
        errorMessage: null,
      });

      const C = 4;

      // 1. HP adjustments (C = 4 rapid calls)
      firestoreMocks.runTransaction.mockClear();
      for (let i = 1; i <= C; i += 1) {
        const nextHp = 6 - i;
        const res = await useRoomStore
          .getState()
          .patchRoomMapTokenWithSheet(
            mapId,
            'tok_player_pkmn',
            { currentHp: nextHp, maxHp: 6 },
            { kind: 'pokemon', refId: 'player-1:pk-p1', patch: { currentHp: nextHp } },
          );
        expect(res.ok).toBe(true);
      }
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(C);
      expect(db.roomDoc.players['player-1'].team[0].currentHp).toBe(2);

      // 2. Will adjustments (C = 4 rapid calls)
      firestoreMocks.runTransaction.mockClear();
      for (let i = 1; i <= C; i += 1) {
        const nextWill = 4 - i;
        const res = await useRoomStore
          .getState()
          .patchRoomMapTokenWithSheet(
            mapId,
            'tok_player_trainer',
            { currentWill: nextWill, maxWill: 4 },
            {
              kind: 'player_trainer',
              targetPlayerId: 'player-1',
              trainerPatch: { trainerSheetPatch: { currentWill: nextWill } },
            },
          );
        expect(res.ok).toBe(true);
      }
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(C);
      expect(db.roomDoc.players['player-1'].trainerSheet?.currentWill).toBe(0);

      // 3. Status toggles (C = 4 rapid calls)
      firestoreMocks.runTransaction.mockClear();
      const burn1: ActiveStatus = {
        id: 'burn1',
        roundsElapsed: 0,
        treatmentSuccesses: 0,
      };
      const paralysis: ActiveStatus = {
        id: 'paralysis',
        roundsElapsed: 0,
        treatmentSuccesses: 0,
      };
      const statusSteps: Array<{ codes: string[]; statuses: ActiveStatus[] }> = [
        { codes: ['BRN'], statuses: [burn1] },
        { codes: ['BRN', 'PAR'], statuses: [burn1, paralysis] },
        { codes: ['PAR'], statuses: [paralysis] },
        { codes: [], statuses: [] },
      ];
      for (const step of statusSteps) {
        const res = await useRoomStore
          .getState()
          .patchRoomMapTokenWithSheet(
            mapId,
            'tok_wild_pkmn',
            { statuses: step.codes },
            {
              kind: 'pokemon',
              refId: 'wild:pk-wild-1',
              patch: { statuses: step.statuses },
            },
          );
        expect(res.ok).toBe(true);
      }
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(C);
      expect(db.roomDoc.wildRoster[0].statuses).toEqual([]);

      // 4. Clear statuses (C = 4 rapid calls)
      firestoreMocks.runTransaction.mockClear();
      for (let i = 0; i < C; i += 1) {
        const res = await useRoomStore
          .getState()
          .patchRoomMapTokenWithSheet(
            mapId,
            'tok_npc_pkmn',
            { statuses: [] },
            {
              kind: 'npc_pokemon',
              npcId: 'npc-1',
              instanceId: 'pk-npc-1',
              patch: { statuses: [] },
            },
          );
        expect(res.ok).toBe(true);
      }
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(C);

      // 5. Avatar uploads clearing customImageUrl (C = 4 rapid calls)
      firestoreMocks.runTransaction.mockClear();
      for (let i = 1; i <= C; i += 1) {
        const avatar = `data:image/webp;base64,AAA${i}`;
        const mutation: LinkedMapSheetMutation = {
          kind: 'npc_trainer',
          npc: { ...db.roomDoc.npcRoster![0], avatarUrl: avatar },
        };
        const res = await useRoomStore
          .getState()
          .patchRoomMapTokenWithSheet(
            mapId,
            'tok_npc_trainer',
            { customImageUrl: undefined },
            mutation,
          );
        expect(res.ok).toBe(true);
      }
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(C);
      expect(db.roomDoc.npcRoster![0].avatarUrl).toBe('data:image/webp;base64,AAA4');
    });

    it('blocks non-master callers without invoking runTransaction', async () => {
      const { roomDoc, mapId } = makeRoomWithLinkedTokens();
      useRoomStore.setState({
        playerId: 'player-1',
        roomCode: 'PIKA-7777',
        role: 'player',
        status: 'connected',
        roomDoc,
        errorMessage: null,
      });

      const res = await useRoomStore
        .getState()
        .patchRoomMapTokenWithSheet(
          mapId,
          'tok_player_pkmn',
          { currentHp: 3, maxHp: 6 },
          { kind: 'pokemon', refId: 'player-1:pk-p1', patch: { currentHp: 3 } },
        );

      expect(res.ok).toBe(false);
      expect(res.reason).toBeTruthy();
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    });
  });

  describe('MapTab linked token handlers wiring', () => {
    it('routes all five linked token handlers through patchRoomMapTokenWithSheet in live Master mode', () => {
      const handlers = [
        'handleAdjustTokenHp',
        'handleAdjustTokenWill',
        'handleToggleTokenStatus',
        'handleClearTokenStatuses',
        'handleUploadTokenAvatar',
      ];
      for (const name of handlers) {
        const start = mapTabSource.indexOf(`const ${name} =`);
        expect(start, `Missing handler ${name} in MapTab.tsx`).toBeGreaterThan(-1);
        const nextHandlerStart = mapTabSource.indexOf('\n  const handle', start + 20);
        const body = mapTabSource.slice(
          start,
          nextHandlerStart > -1 ? nextHandlerStart : start + 4000,
        );
        expect(
          body,
          `${name} must invoke patchRoomMapTokenWithSheet`,
        ).toContain('patchRoomMapTokenWithSheet(');
      }
    });
  });
});
