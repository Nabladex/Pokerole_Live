import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PokemonInstance } from '../types';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(async (..._args: unknown[]) => undefined),
  onSnapshot: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: {
    currentUser: { uid: 'alice-uid' } as { uid: string } | null,
  },
  signInAnonymously: vi.fn(async () => {
    authMocks.authInstance.currentUser = { uid: 'alice-uid' };
    return { user: { uid: 'alice-uid' } };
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

import {
  buildFreshRoomDocument,
  buildPlayerSyncSubcollectionFields,
  mergePlayerEntryThreeWay,
  patchRoomPokemonTransaction,
  RoomDocumentSizeLimitError,
  RoomImageBudgetLimitError,
  syncPlayerEntry,
} from './roomService';
import type { RoomDocument, RoomPlayerEntry } from './roomHelpers';
import { makeTestPokemon, makeTestRoomDoc } from './firestoreTestHarness';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';

interface SubcollectionMemoryStore {
  rootDoc: RoomDocument;
  subPlayers: Map<string, RoomPlayerEntry>;
  txUpdates: Array<{ path: string; fields: Record<string, unknown> }>;
  txSets: Array<{ path: string; data: Record<string, unknown> }>;
}

function applyDotFields(
  target: Record<string, unknown>,
  fields: Record<string, unknown>,
): void {
  for (const [key, value] of Object.entries(fields)) {
    if (!key.includes('.')) {
      target[key] = structuredClone(value);
      continue;
    }
    const parts = key.split('.');
    let cursor = target;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const part = parts[i];
      const next = cursor[part];
      if (!next || typeof next !== 'object' || Array.isArray(next)) {
        cursor[part] = {};
      }
      cursor = cursor[part] as Record<string, unknown>;
    }
    cursor[parts[parts.length - 1]] = structuredClone(value);
  }
}

function installSubcollectionStore(
  initialRoom: RoomDocument,
): SubcollectionMemoryStore {
  const rootDoc = structuredClone(initialRoom);
  const subPlayers = new Map<string, RoomPlayerEntry>();
  for (const [pid, entry] of Object.entries(initialRoom.players)) {
    subPlayers.set(pid, structuredClone(entry));
  }
  const txUpdates: Array<{ path: string; fields: Record<string, unknown> }> = [];
  const txSets: Array<{ path: string; data: Record<string, unknown> }> = [];

  firestoreMocks.runTransaction.mockImplementation(
    async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        get: async (ref: { path?: string }) => {
          const path = ref?.path ?? '';
          const playerMatch = path.match(/^rooms\/[^/]+\/players\/([^/]+)$/);
          if (playerMatch) {
            const pid = playerMatch[1];
            const found = subPlayers.get(pid);
            return {
              exists: () => Boolean(found),
              data: () => (found ? structuredClone(found) : undefined),
            };
          }
          if (path.match(/^rooms\/[^/]+$/)) {
            return {
              exists: () => true,
              data: () => structuredClone(rootDoc),
            };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: (ref: { path?: string }, fields: Record<string, unknown>) => {
          const path = ref?.path ?? '';
          txUpdates.push({ path, fields: structuredClone(fields) });
          const playerMatch = path.match(/^rooms\/[^/]+\/players\/([^/]+)$/);
          if (playerMatch) {
            const pid = playerMatch[1];
            const current = subPlayers.get(pid);
            if (current) {
              applyDotFields(
                current as unknown as Record<string, unknown>,
                fields,
              );
            }
            return;
          }
          applyDotFields(rootDoc as unknown as Record<string, unknown>, fields);
        },
        set: (ref: { path?: string }, data: Record<string, unknown>) => {
          const path = ref?.path ?? '';
          txSets.push({ path, data: structuredClone(data) });
          const playerMatch = path.match(/^rooms\/[^/]+\/players\/([^/]+)$/);
          if (playerMatch) {
            const pid = playerMatch[1];
            subPlayers.set(pid, structuredClone(data) as unknown as RoomPlayerEntry);
            return;
          }
          Object.assign(rootDoc, structuredClone(data));
        },
      };
      return callback(tx);
    },
  );

  return { rootDoc, subPlayers, txUpdates, txSets };
}

function makeAliceEntry(overrides: Partial<RoomPlayerEntry> = {}): RoomPlayerEntry {
  return {
    playerId: 'plr_alice',
    authUid: 'alice-uid',
    trainerName: 'Alice',
    trainerRank: 'rookie',
    role: 'player',
    team: [
      makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
        currentHp: 6,
        currentWill: 5,
      }),
      makeTestPokemon('alice-pikachu', 'Pika Alice', {
        speciesId: 'pikachu',
        currentHp: 5,
        currentWill: 4,
      }),
    ],
    pcBox: [
      makeTestPokemon('box-charmander', 'Char Box', {
        speciesId: 'charmander',
        currentHp: 5,
      }),
    ],
    money: 100,
    inventory: { potion: 2 },
    megaCharges: 2,
    pokedex: {
      seenSpeciesIds: ['bulbasaur'],
      caughtSpeciesIds: ['bulbasaur'],
    },
    eggs: [
      {
        id: 'egg-1',
        speciesId: 'eevee',
        label: 'Uovo misterioso',
        daysRemaining: 4,
        totalDays: 5,
        notes: 'Caldo',
        createdAt: 1000,
      },
    ],
    ribbons: ['ribbon-starter'],
    badges: 1,
    badgeList: [{ id: 'badge-1', name: 'Medaglia Sasso', gym: 'Plumbeopoli' }],
    trainerSheet: {
      concept: 'Ricercatrice',
      ageGroup: 'teen',
      nature: 'Calma',
      currentHp: 4,
      currentWill: 5,
      statuses: [],
      strength: 2,
      dexterity: 2,
      vitality: 2,
      insight: 3,
      socialAttributes: { tough: 1, cool: 2, beauty: 1, cute: 2, clever: 3 },
      skills: { brawl: 1, alert: 2 },
      throwSkill: 2,
      extraSkills: [{ id: 'xs-1', name: 'Erboristeria', value: 2 }],
      milestones: [{ id: 'ms-1', label: 'Primo incontro', completed: false }],
    },
    joinedAt: 1000,
    updatedAt: 1000,
    lastPatchId: 'patch-base-1',
    ...overrides,
  };
}

describe('Transactional field-aware merge in syncPlayerEntry and liveRoomRuntime', () => {
  beforeEach(() => {
    firestoreMocks.runTransaction.mockReset();
    // Keep updateDoc as a bare spy without a mock implementation so syncPlayerEntry
    // executes its transactional runTransaction path rather than legacy updateDoc mocks.
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.onSnapshot.mockReset();
    authMocks.authInstance.currentUser = { uid: 'alice-uid' };
  });

  afterEach(async () => {
    vi.useRealTimers();
    await useRoomStore.getState().leaveRoom();
  });

  it('preserves Master combat HP damage from patchRoomPokemonTransaction when syncPlayerEntry concurrently renames Pokemon #2', async () => {
    const baseAlice = makeAliceEntry();
    const room = makeTestRoomDoc({
      roomCode: 'INTG-1001',
      players: {
        plr_master: makeTestRoomDoc().players.plr_master,
        plr_alice: structuredClone(baseAlice),
      },
    });
    const store = installSubcollectionStore(room);

    // 1) Master deals 4 HP damage to Pokemon #1 (6 -> 2) via patchRoomPokemonTransaction
    await patchRoomPokemonTransaction(
      'INTG-1001',
      'plr_alice:starter-bulbasaur',
      (mon) => ({ ...mon, currentHp: mon.currentHp - 4 }),
      'patch-master-dmg-1',
    );
    expect(store.subPlayers.get('plr_alice')?.team[0].currentHp).toBe(2);
    expect(store.subPlayers.get('plr_alice')?.lastPatchId).toBe(
      'patch-master-dmg-1',
    );

    // 2) Concurrently, Alice renames Pokemon #2 using her stale baseline (Pokemon #1 still HP 6)
    const staleLocalEntry: RoomPlayerEntry = {
      ...structuredClone(baseAlice),
      team: baseAlice.team.map((mon) =>
        mon.instanceId === 'alice-pikachu'
          ? { ...mon, nickname: 'Sparky' }
          : structuredClone(mon),
      ),
      updatedAt: 2000,
      lastPatchId: 'patch-alice-rename-2',
    };

    const committed = await syncPlayerEntry(
      'INTG-1001',
      staleLocalEntry,
      baseAlice,
      room,
      { expectedLastPatchId: baseAlice.lastPatchId },
    );

    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(committed).toBeDefined();
    expect(committed?.team[0].currentHp).toBe(2);
    expect(committed?.team[1].nickname).toBe('Sparky');

    const persisted = store.subPlayers.get('plr_alice');
    expect(persisted?.team[0].currentHp).toBe(2);
    expect(persisted?.team[1].nickname).toBe('Sparky');
    expect(persisted?.lastPatchId).toBe('patch-alice-rename-2');

    // Non-Master write stays strictly on /rooms/{code}/players/{playerId}
    const lastWrite = store.txUpdates[store.txUpdates.length - 1];
    expect(lastWrite.path).toBe('rooms/INTG-1001/players/plr_alice');
    expect(Object.keys(lastWrite.fields).sort()).toEqual([
      'lastPatchId',
      'team',
      'updatedAt',
    ]);
  });

  it('commits only changed fields on fast path when server lastPatchId matches expectedLastPatchId', async () => {
    const baseAlice = makeAliceEntry();
    const room = makeTestRoomDoc({
      roomCode: 'INTG-1002',
      players: {
        plr_master: makeTestRoomDoc().players.plr_master,
        plr_alice: structuredClone(baseAlice),
      },
    });
    const store = installSubcollectionStore(room);

    const localEntry: RoomPlayerEntry = {
      ...structuredClone(baseAlice),
      trainerName: 'Alice Campionessa',
      updatedAt: 2000,
      lastPatchId: 'patch-alice-fast-1',
    };

    const committed = await syncPlayerEntry(
      'INTG-1002',
      localEntry,
      baseAlice,
      room,
      { expectedLastPatchId: 'patch-base-1' },
    );

    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(store.txUpdates).toHaveLength(1);
    expect(store.txUpdates[0].path).toBe('rooms/INTG-1002/players/plr_alice');
    expect(Object.keys(store.txUpdates[0].fields).sort()).toEqual([
      'lastPatchId',
      'trainerName',
      'updatedAt',
    ]);
    expect(committed?.trainerName).toBe('Alice Campionessa');
    expect(committed?.lastPatchId).toBe('patch-alice-fast-1');
  });

  it('prioritizes server combat vitals while keeping local non-combat edits when both sides edit the same Pokemon', () => {
    const base = makeAliceEntry();
    const remote: RoomPlayerEntry = {
      ...structuredClone(base),
      team: [
        {
          ...structuredClone(base.team[0]),
          currentHp: 1,
          currentWill: 2,
          statuses: [{ id: 'burn1', roundsElapsed: 1, treatmentSuccesses: 0 }],
          flinched: true,
          vitaminBoosts: { strength: 1 },
        },
        structuredClone(base.team[1]),
      ],
      lastPatchId: 'patch-master-combat',
      updatedAt: 1500,
    };
    const local: RoomPlayerEntry = {
      ...structuredClone(base),
      team: [
        {
          ...structuredClone(base.team[0]),
          nickname: 'Bulba Eroe',
          notes: 'Preferisce Baccarancia',
          currentHp: 5, // stale/conflicting local HP edit
          currentWill: 4,
          statuses: [],
        },
        structuredClone(base.team[1]),
      ],
      lastPatchId: 'patch-local-edit',
      updatedAt: 2000,
    };

    const merged = mergePlayerEntryThreeWay(base, local, remote);
    const mergedBulba = merged.team[0];

    expect(mergedBulba.nickname).toBe('Bulba Eroe');
    expect(mergedBulba.notes).toBe('Preferisce Baccarancia');
    expect(mergedBulba.currentHp).toBe(1);
    expect(mergedBulba.currentWill).toBe(2);
    expect(mergedBulba.statuses).toEqual([
      { id: 'burn1', roundsElapsed: 1, treatmentSuccesses: 0 },
    ]);
    expect(mergedBulba.flinched).toBe(true);
    expect(mergedBulba.vitaminBoosts).toEqual({ strength: 1 });
  });

  it('merges team, pcBox, inventory, money, megaCharges, badges, pokedex, eggs, ribbons, badgeList, and trainerSheet when server lastPatchId advances', async () => {
    const base = makeAliceEntry();
    const giftedTeamMon: PokemonInstance = makeTestPokemon(
      'gift-eevee',
      'Eevee Regalo',
      { speciesId: 'eevee', currentHp: 5 },
    );
    const giftedBoxMon: PokemonInstance = makeTestPokemon(
      'gift-squirtle',
      'Squirtle Box',
      { speciesId: 'squirtle', currentHp: 5 },
    );

    const remote: RoomPlayerEntry = {
      ...structuredClone(base),
      team: [
        { ...structuredClone(base.team[0]), currentHp: 3 },
        structuredClone(base.team[1]),
        giftedTeamMon,
      ],
      pcBox: [...structuredClone(base.pcBox ?? []), giftedBoxMon],
      money: 250, // Master awarded +150
      inventory: { potion: 4, superpotion: 3 }, // Master added +2 potion, +3 superpotion
      megaCharges: 5, // Master added +3
      badges: 3, // Master awarded +2
      pokedex: {
        seenSpeciesIds: ['bulbasaur', 'mew'],
        caughtSpeciesIds: ['bulbasaur'],
      },
      eggs: [
        { ...structuredClone(base.eggs![0]), daysRemaining: 2 },
        {
          id: 'egg-2',
          speciesId: 'togepi',
          label: 'Uovo Master',
          daysRemaining: 5,
          totalDays: 5,
          createdAt: 1500,
        },
      ],
      ribbons: ['ribbon-starter', 'ribbon-master-cup'],
      badgeList: [
        ...structuredClone(base.badgeList ?? []),
        { id: 'badge-2', name: 'Medaglia Cascata', gym: 'Celestopoli' },
      ],
      trainerSheet: {
        ...structuredClone(base.trainerSheet!),
        currentHp: 2,
        currentWill: 3,
        statuses: [{ id: 'poison', roundsElapsed: 2, treatmentSuccesses: 0 }],
        skills: { brawl: 1, alert: 4 },
      },
      updatedAt: 1500,
      lastPatchId: 'patch-master-rewards',
    };

    const room = makeTestRoomDoc({
      roomCode: 'INTG-1003',
      players: {
        plr_master: makeTestRoomDoc().players.plr_master,
        plr_alice: structuredClone(remote),
      },
    });
    const store = installSubcollectionStore(room);

    // Player edits every field relative to base before learning about Master's rewards
    const local: RoomPlayerEntry = {
      ...structuredClone(base),
      team: [
        structuredClone(base.team[0]),
        { ...structuredClone(base.team[1]), nickname: 'Volt' },
      ],
      pcBox: [
        { ...structuredClone(base.pcBox![0]), notes: 'Pronto per evoluzione' },
      ],
      money: 70, // Player spent 30 (-30 delta)
      inventory: { potion: 1, pokeball: 5 }, // Player used 1 potion (-1 delta) and bought 5 pokeballs
      megaCharges: 1, // Player spent 1 (-1 delta)
      badges: 2, // Player added 1 (+1 delta)
      pokedex: {
        seenSpeciesIds: ['bulbasaur', 'eevee'],
        caughtSpeciesIds: ['bulbasaur', 'eevee'],
      },
      eggs: [
        {
          ...structuredClone(base.eggs![0]),
          daysRemaining: 4,
          notes: 'Si sta muovendo',
        },
      ],
      ribbons: ['ribbon-starter', 'ribbon-contest'],
      badgeList: [
        ...structuredClone(base.badgeList ?? []),
        { id: 'badge-local', name: 'Medaglia Locale' },
      ],
      trainerSheet: {
        ...structuredClone(base.trainerSheet!),
        concept: 'Allenatrice Esperta',
        currentHp: 4, // stale local HP
        skills: { brawl: 3, alert: 2 },
        milestones: [
          ...structuredClone(base.trainerSheet!.milestones!),
          { id: 'ms-2', label: 'Cattura Eevee', completed: true },
        ],
      },
      updatedAt: 2000,
      lastPatchId: 'patch-alice-bulk-merge',
    };

    const committed = await syncPlayerEntry('INTG-1003', local, base, room, {
      expectedLastPatchId: base.lastPatchId,
    });

    expect(committed).toBeDefined();
    // Team: HP damage on #1, rename on #2, gifted Eevee preserved
    expect(committed?.team.map((m) => m.instanceId)).toEqual([
      'starter-bulbasaur',
      'alice-pikachu',
      'gift-eevee',
    ]);
    expect(committed?.team[0].currentHp).toBe(3);
    expect(committed?.team[1].nickname).toBe('Volt');

    // pcBox: local notes + Master gift preserved
    expect(committed?.pcBox?.map((m) => m.instanceId)).toEqual([
      'box-charmander',
      'gift-squirtle',
    ]);
    expect(committed?.pcBox?.[0].notes).toBe('Pronto per evoluzione');

    // Numeric deltas
    expect(committed?.money).toBe(220); // 250 + (70 - 100)
    expect(committed?.megaCharges).toBe(4); // 5 + (1 - 2)
    expect(committed?.badges).toBe(4); // 3 + (2 - 1)

    // Inventory per-key delta
    expect(committed?.inventory).toEqual({
      potion: 3, // 4 + (1 - 2)
      superpotion: 3,
      pokeball: 5,
    });

    // Pokedex set merge
    expect(committed?.pokedex?.seenSpeciesIds).toEqual(
      expect.arrayContaining(['bulbasaur', 'mew', 'eevee']),
    );
    expect(committed?.pokedex?.caughtSpeciesIds).toEqual(
      expect.arrayContaining(['bulbasaur', 'eevee']),
    );

    // Eggs: Master daysRemaining priority + local notes + Master gifted egg
    expect(committed?.eggs?.map((e) => e.id)).toEqual(['egg-1', 'egg-2']);
    expect(committed?.eggs?.[0].daysRemaining).toBe(2);
    expect(committed?.eggs?.[0].notes).toBe('Si sta muovendo');

    // Ribbons & badgeList
    expect(committed?.ribbons).toEqual(
      expect.arrayContaining([
        'ribbon-starter',
        'ribbon-master-cup',
        'ribbon-contest',
      ]),
    );
    expect(committed?.badgeList?.map((b) => b.id)).toEqual([
      'badge-1',
      'badge-local',
      'badge-2',
    ]);

    // Trainer sheet: server vitals win, per-key skills & milestones merged
    expect(committed?.trainerSheet?.concept).toBe('Allenatrice Esperta');
    expect(committed?.trainerSheet?.currentHp).toBe(2);
    expect(committed?.trainerSheet?.currentWill).toBe(3);
    expect(committed?.trainerSheet?.statuses).toEqual([
      { id: 'poison', roundsElapsed: 2, treatmentSuccesses: 0 },
    ]);
    expect(committed?.trainerSheet?.skills).toEqual({ brawl: 3, alert: 4 });
    expect(committed?.trainerSheet?.milestones?.map((m) => m.id)).toEqual([
      'ms-1',
      'ms-2',
    ]);

    // Persisted subcollection doc matches committed merged entry
    expect(store.subPlayers.get('plr_alice')?.money).toBe(220);
  });

  it('never emits unchanged pokedex or eggs keys on merge (respects isManualPokedexAddLocked in firestore.rules)', async () => {
    const base = makeAliceEntry();
    const remote: RoomPlayerEntry = {
      ...structuredClone(base),
      pokedex: {
        seenSpeciesIds: ['bulbasaur', 'pikachu', 'mewtwo'],
        caughtSpeciesIds: ['bulbasaur', 'pikachu'],
      },
      eggs: [
        ...structuredClone(base.eggs!),
        {
          id: 'egg-master-locked',
          label: 'Uovo Master',
          daysRemaining: 6,
          totalDays: 6,
          createdAt: 1800,
        },
      ],
      lastPatchId: 'patch-master-dex-egg',
      updatedAt: 1800,
    };

    const room = makeTestRoomDoc({
      roomCode: 'INTG-1004',
      players: {
        plr_master: makeTestRoomDoc().players.plr_master,
        plr_alice: structuredClone(remote),
      },
    });
    const store = installSubcollectionStore(room);

    // Player edits only trainerName; pokedex and eggs are untouched locally
    const local: RoomPlayerEntry = {
      ...structuredClone(base),
      trainerName: 'Alice Lock Safe',
      updatedAt: 2200,
      lastPatchId: 'patch-alice-name-only',
    };

    const committed = await syncPlayerEntry('INTG-1004', local, base, room, {
      expectedLastPatchId: base.lastPatchId,
    });

    expect(store.txUpdates).toHaveLength(1);
    const writtenFields = store.txUpdates[0].fields;
    expect(writtenFields.trainerName).toBe('Alice Lock Safe');
    expect('pokedex' in writtenFields).toBe(false);
    expect('eggs' in writtenFields).toBe(false);
    expect('role' in writtenFields).toBe(false);
    expect('playerId' in writtenFields).toBe(false);
    expect('authUid' in writtenFields).toBe(false);
    expect('joinedAt' in writtenFields).toBe(false);

    // Returned entry still carries Master's updated pokedex & eggs
    expect(committed?.pokedex?.seenSpeciesIds).toContain('mewtwo');
    expect(committed?.eggs?.map((e) => e.id)).toContain('egg-master-locked');
  });

  it('enforces assertRoomDocumentWithinLimit and assertRoomImagesWithinLimit on the merged entry before tx.update', async () => {
    const base = makeAliceEntry();
    // Remote has large ribbons (~550 KB) that alone are under 950 KB
    const remote: RoomPlayerEntry = {
      ...structuredClone(base),
      ribbons: ['R'.repeat(550_000)],
      lastPatchId: 'patch-remote-large',
      updatedAt: 1500,
    };
    const room = makeTestRoomDoc({
      roomCode: 'INTG-1005',
      players: {
        plr_master: makeTestRoomDoc().players.plr_master,
        plr_alice: structuredClone(remote),
      },
    });
    const store = installSubcollectionStore(room);

    // Local adds another ~500 KB ribbon (under 950 KB alone, but merged > 950 KB)
    const localOversizedDoc: RoomPlayerEntry = {
      ...structuredClone(base),
      ribbons: [...(base.ribbons ?? []), 'L'.repeat(500_000)],
      updatedAt: 2000,
      lastPatchId: 'patch-local-big-ribbon',
    };

    await expect(
      syncPlayerEntry('INTG-1005', localOversizedDoc, base, room, {
        expectedLastPatchId: base.lastPatchId,
      }),
    ).rejects.toBeInstanceOf(RoomDocumentSizeLimitError);
    expect(store.txUpdates).toHaveLength(0);

    // Image budget check on oversized avatarUrl
    const localOversizedImg: RoomPlayerEntry = {
      ...structuredClone(base),
      trainerSheet: {
        ...structuredClone(base.trainerSheet!),
        avatarUrl: `data:image/webp;base64,${'A'.repeat(560_000)}`,
      },
      updatedAt: 2100,
      lastPatchId: 'patch-local-big-img',
    };

    await expect(
      syncPlayerEntry('INTG-1005', localOversizedImg, base, room, {
        expectedLastPatchId: base.lastPatchId,
      }),
    ).rejects.toBeInstanceOf(RoomImageBudgetLimitError);
    expect(store.txUpdates).toHaveLength(0);
  });

  it('reconciles useGameStore immediately after flushPendingSync commits a merged player entry', async () => {
    vi.useFakeTimers();
    const roomCode = 'INTG-2001';
    const baseDoc = buildFreshRoomDocument({
      roomCode,
      hostId: 'plr_master',
      masterUid: 'master-uid',
      trainerName: 'Master Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'patch-init',
      now: 1000,
    });
    const aliceId = 'plr_alice-uid';
    const initialAlice = makeAliceEntry({
      playerId: aliceId,
      authUid: 'alice-uid',
      lastPatchId: 'patch-alice-init',
    });
    baseDoc.players[aliceId] = structuredClone(initialAlice);

    const store = installSubcollectionStore(baseDoc);

    let rootOnNext: ((snap: unknown) => void) | null = null;
    firestoreMocks.onSnapshot.mockImplementation(
      (
        ref: { type?: string },
        _opts: unknown,
        onNext: (snap: unknown) => void,
      ) => {
        if (ref?.type !== 'collection') {
          rootOnNext = onNext;
        }
        return vi.fn();
      },
    );

    useRoomStore.setState({
      playerId: aliceId,
      isOnline: true,
    });

    const joined = await useRoomStore
      .getState()
      .joinRoom(roomCode, 'Alice');
    expect(joined).toBe(true);

    // Hydrate initial snapshot into useRoomStore and useGameStore
    rootOnNext!({
      exists: () => true,
      data: () => structuredClone(store.rootDoc),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    await Promise.resolve();
    expect(useRoomStore.getState().hasHydratedRemoteSelf).toBe(true);
    expect(useGameStore.getState().team[0].currentHp).toBe(6);

    // Player renames Pokemon #2 locally (marks `team` dirty and starts debounce)
    useGameStore.setState((state) => ({
      team: state.team.map((mon) =>
        mon.instanceId === 'alice-pikachu'
          ? { ...mon, nickname: 'Sparky Live' }
          : mon,
      ),
    }));

    // Before debounce flushes, Master deals 4 HP damage to Pokemon #1 (6 -> 2)
    // and gifts a superpotion in server subcollection
    await patchRoomPokemonTransaction(
      roomCode,
      `${aliceId}:starter-bulbasaur`,
      (mon) => ({ ...mon, currentHp: mon.currentHp - 4 }),
      'patch-master-arena-hit',
    );
    const serverAlice = store.subPlayers.get(aliceId)!;
    serverAlice.inventory = { potion: 2, superpotion: 1 };
    serverAlice.team.push(
      makeTestPokemon('gift-lapras', 'Lapras Master', {
        speciesId: 'lapras',
        currentHp: 7,
      }),
    );

    // Flush local sync -> runs transactional 3-way merge and reconciles useGameStore immediately
    const flushRes = await useRoomStore.getState().flushPendingSync();
    expect(flushRes).toEqual({ ok: true });
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // Without waiting for any additional snapshot or user edit, useGameStore immediately reflects:
    // - Master's combat HP damage on Pokemon #1 (6 -> 2)
    // - Player's rename on Pokemon #2 ('Sparky Live')
    // - Master's gifted Pokemon ('gift-lapras')
    // - Master's inventory reward ('superpotion': 1)
    const gameAfter = useGameStore.getState();
    expect(gameAfter.team.map((m) => m.instanceId)).toEqual([
      'starter-bulbasaur',
      'alice-pikachu',
      'gift-lapras',
    ]);
    expect(gameAfter.team[0].currentHp).toBe(2);
    expect(gameAfter.team[1].nickname).toBe('Sparky Live');
    expect(gameAfter.trainer.inventory).toEqual({ potion: 2, superpotion: 1 });

    // Server subcollection doc also has the merged state
    const persisted = store.subPlayers.get(aliceId)!;
    expect(persisted.team[0].currentHp).toBe(2);
    expect(persisted.team[1].nickname).toBe('Sparky Live');
    expect(persisted.team[2].instanceId).toBe('gift-lapras');
  });

  it('reconciles concurrent deposit (team -> pcBox) when Master updates combat stats in team without cloning', async () => {
    const base = makeAliceEntry();
    const remote: RoomPlayerEntry = {
      ...structuredClone(base),
      team: [
        {
          ...structuredClone(base.team[0]),
          currentHp: 2,
          currentWill: 1,
          statuses: [{ id: 'burn1', roundsElapsed: 1, treatmentSuccesses: 0 }],
          flinched: true,
        },
        structuredClone(base.team[1]),
      ],
      updatedAt: 1500,
      lastPatchId: 'patch-master-deposit-hit',
    };

    // Player deposits Bulbasaur (team -> pcBox) and updates its notes locally
    const depositedBulba: PokemonInstance = {
      ...structuredClone(base.team[0]),
      notes: 'Riposo nel box',
    };
    const local: RoomPlayerEntry = {
      ...structuredClone(base),
      team: [structuredClone(base.team[1])],
      pcBox: [...structuredClone(base.pcBox ?? []), depositedBulba],
      updatedAt: 2000,
      lastPatchId: 'patch-alice-deposit',
    };

    // Direct 3-way merge check
    const merged = mergePlayerEntryThreeWay(base, local, remote);
    expect(merged.team.map((m) => m.instanceId)).toEqual(['alice-pikachu']);
    expect(merged.pcBox?.map((m) => m.instanceId)).toEqual([
      'box-charmander',
      'starter-bulbasaur',
    ]);
    const mergedBulba = merged.pcBox?.find(
      (m) => m.instanceId === 'starter-bulbasaur',
    );
    expect(mergedBulba?.currentHp).toBe(2);
    expect(mergedBulba?.currentWill).toBe(1);
    expect(mergedBulba?.statuses).toEqual([
      { id: 'burn1', roundsElapsed: 1, treatmentSuccesses: 0 },
    ]);
    expect(mergedBulba?.flinched).toBe(true);
    expect(mergedBulba?.notes).toBe('Riposo nel box');

    // Transactional syncPlayerEntry check
    const room = makeTestRoomDoc({
      roomCode: 'INTG-3001',
      players: {
        plr_master: makeTestRoomDoc().players.plr_master,
        plr_alice: structuredClone(remote),
      },
    });
    const store = installSubcollectionStore(room);

    const committed = await syncPlayerEntry('INTG-3001', local, base, room, {
      expectedLastPatchId: base.lastPatchId,
    });
    expect(committed?.team.map((m) => m.instanceId)).toEqual(['alice-pikachu']);
    expect(committed?.pcBox?.map((m) => m.instanceId)).toEqual([
      'box-charmander',
      'starter-bulbasaur',
    ]);
    const persisted = store.subPlayers.get('plr_alice')!;
    expect(persisted.team.map((m) => m.instanceId)).toEqual(['alice-pikachu']);
    expect(persisted.pcBox?.map((m) => m.instanceId)).toEqual([
      'box-charmander',
      'starter-bulbasaur',
    ]);
    expect(persisted.pcBox?.[1].currentHp).toBe(2);
    expect(persisted.pcBox?.[1].notes).toBe('Riposo nel box');
  });

  it('reconciles concurrent withdraw (pcBox -> team) when Master edits Pokemon in pcBox without cloning', async () => {
    const base = makeAliceEntry();
    const remote: RoomPlayerEntry = {
      ...structuredClone(base),
      pcBox: [
        {
          ...structuredClone(base.pcBox![0]),
          currentHp: 3,
          statuses: [{ id: 'poison', roundsElapsed: 2, treatmentSuccesses: 0 }],
        },
      ],
      updatedAt: 1500,
      lastPatchId: 'patch-master-pcbox-edit',
    };

    // Player withdraws Charmander (pcBox -> team) and renames it locally
    const withdrawnChar: PokemonInstance = {
      ...structuredClone(base.pcBox![0]),
      nickname: 'Fiamma',
    };
    const local: RoomPlayerEntry = {
      ...structuredClone(base),
      team: [...structuredClone(base.team), withdrawnChar],
      pcBox: [],
      updatedAt: 2000,
      lastPatchId: 'patch-alice-withdraw',
    };

    const room = makeTestRoomDoc({
      roomCode: 'INTG-3002',
      players: {
        plr_master: makeTestRoomDoc().players.plr_master,
        plr_alice: structuredClone(remote),
      },
    });
    const store = installSubcollectionStore(room);

    const committed = await syncPlayerEntry('INTG-3002', local, base, room, {
      expectedLastPatchId: base.lastPatchId,
    });

    expect(committed?.team.map((m) => m.instanceId)).toEqual([
      'starter-bulbasaur',
      'alice-pikachu',
      'box-charmander',
    ]);
    expect(committed?.pcBox).toEqual([]);
    const mergedChar = committed?.team.find(
      (m) => m.instanceId === 'box-charmander',
    );
    expect(mergedChar?.nickname).toBe('Fiamma');
    expect(mergedChar?.currentHp).toBe(3);
    expect(mergedChar?.statuses).toEqual([
      { id: 'poison', roundsElapsed: 2, treatmentSuccesses: 0 },
    ]);

    const persisted = store.subPlayers.get('plr_alice')!;
    expect(persisted.team.map((m) => m.instanceId)).toEqual([
      'starter-bulbasaur',
      'alice-pikachu',
      'box-charmander',
    ]);
    expect(persisted.pcBox).toEqual([]);
  });

  it('reconciles concurrent swap on a full 6-Pokemon team without duplicating or overflowing', () => {
    const teamSix: PokemonInstance[] = [
      makeTestPokemon('mon-1', 'Mon 1', { currentHp: 6 }),
      makeTestPokemon('mon-2', 'Mon 2', { currentHp: 6 }),
      makeTestPokemon('mon-3', 'Mon 3', { currentHp: 6 }),
      makeTestPokemon('mon-4', 'Mon 4', { currentHp: 6 }),
      makeTestPokemon('mon-5', 'Mon 5', { currentHp: 6 }),
      makeTestPokemon('mon-6', 'Mon 6', { currentHp: 6 }),
    ];
    const boxOne = makeTestPokemon('box-1', 'Box 1', { currentHp: 5 });
    const base = makeAliceEntry({ team: teamSix, pcBox: [boxOne] });

    // Master edits both mon-6 in team and box-1 in pcBox
    const remote: RoomPlayerEntry = {
      ...structuredClone(base),
      team: teamSix.map((m) =>
        m.instanceId === 'mon-6' ? { ...structuredClone(m), currentHp: 1 } : structuredClone(m),
      ),
      pcBox: [{ ...structuredClone(boxOne), currentHp: 2 }],
      updatedAt: 1500,
      lastPatchId: 'patch-master-swap-conflict',
    };

    // Player swaps mon-6 (team -> pcBox) with box-1 (pcBox -> team)
    const local: RoomPlayerEntry = {
      ...structuredClone(base),
      team: [
        ...structuredClone(teamSix.slice(0, 5)),
        { ...structuredClone(boxOne), nickname: 'Box 1 Attivo' },
      ],
      pcBox: [{ ...structuredClone(teamSix[5]), notes: 'In panchina' }],
      updatedAt: 2000,
      lastPatchId: 'patch-alice-swap',
    };

    const merged = mergePlayerEntryThreeWay(base, local, remote);
    expect(merged.team).toHaveLength(6);
    expect(merged.team.map((m) => m.instanceId)).toEqual([
      'mon-1',
      'mon-2',
      'mon-3',
      'mon-4',
      'mon-5',
      'box-1',
    ]);
    expect(merged.pcBox?.map((m) => m.instanceId)).toEqual(['mon-6']);
    expect(merged.team[5].currentHp).toBe(2);
    expect(merged.team[5].nickname).toBe('Box 1 Attivo');
    expect(merged.pcBox?.[0].currentHp).toBe(1);
    expect(merged.pcBox?.[0].notes).toBe('In panchina');
  });

  it('keeps a single merged Pokemon in team when both sides independently add the same instanceId to team and pcBox', () => {
    const base = makeAliceEntry();
    const localAdded = makeTestPokemon('shared-new-1', 'Eevee Locale', {
      speciesId: 'eevee',
      currentHp: 5,
      notes: 'Note locali',
    });
    const remoteAdded = makeTestPokemon('shared-new-1', 'Eevee Master', {
      speciesId: 'eevee',
      currentHp: 2,
      statuses: [{ id: 'burn1', roundsElapsed: 1, treatmentSuccesses: 0 }],
    });

    const local: RoomPlayerEntry = {
      ...structuredClone(base),
      pcBox: [...structuredClone(base.pcBox ?? []), localAdded],
      updatedAt: 2000,
      lastPatchId: 'patch-local-indep-add',
    };
    const remote: RoomPlayerEntry = {
      ...structuredClone(base),
      team: [...structuredClone(base.team), remoteAdded],
      updatedAt: 1500,
      lastPatchId: 'patch-remote-indep-add',
    };

    const merged = mergePlayerEntryThreeWay(base, local, remote);
    expect(merged.team.map((m) => m.instanceId)).toContain('shared-new-1');
    expect(merged.pcBox?.map((m) => m.instanceId)).not.toContain('shared-new-1');
    const mergedNew = merged.team.find((m) => m.instanceId === 'shared-new-1');
    expect(mergedNew?.currentHp).toBe(2);
    expect(mergedNew?.statuses).toEqual([
      { id: 'burn1', roundsElapsed: 1, treatmentSuccesses: 0 },
    ]);
    expect(mergedNew?.notes).toBe('Note locali');
  });

  it('caps merged team at 6 Pokemon and spills 7th Pokemon to pcBox on concurrent additions to a 5-Pokemon team', async () => {
    const fiveTeam: PokemonInstance[] = [
      makeTestPokemon('mon-1', 'Mon 1'),
      makeTestPokemon('mon-2', 'Mon 2'),
      makeTestPokemon('mon-3', 'Mon 3'),
      makeTestPokemon('mon-4', 'Mon 4'),
      makeTestPokemon('mon-5', 'Mon 5'),
    ];
    const base = makeAliceEntry({
      team: fiveTeam,
      pcBox: [makeTestPokemon('box-0', 'Box 0')],
    });

    const masterGift = makeTestPokemon('mon-remote-6', 'Master Gift', {
      speciesId: 'eevee',
      currentHp: 5,
    });
    const localCatch = makeTestPokemon('mon-local-6', 'Local Catch', {
      speciesId: 'squirtle',
      currentHp: 5,
    });

    const remote: RoomPlayerEntry = {
      ...structuredClone(base),
      team: [...structuredClone(fiveTeam), masterGift],
      updatedAt: 1500,
      lastPatchId: 'patch-master-gift-6',
    };
    const local: RoomPlayerEntry = {
      ...structuredClone(base),
      team: [...structuredClone(fiveTeam), localCatch],
      updatedAt: 2000,
      lastPatchId: 'patch-alice-catch-6',
    };

    const room = makeTestRoomDoc({
      roomCode: 'INTG-3003',
      players: {
        plr_master: makeTestRoomDoc().players.plr_master,
        plr_alice: structuredClone(remote),
      },
    });
    const store = installSubcollectionStore(room);

    const committed = await syncPlayerEntry('INTG-3003', local, base, room, {
      expectedLastPatchId: base.lastPatchId,
    });

    expect(committed?.team).toHaveLength(6);
    expect(committed?.team.map((m) => m.instanceId)).toEqual([
      'mon-1',
      'mon-2',
      'mon-3',
      'mon-4',
      'mon-5',
      'mon-local-6',
    ]);
    expect(committed?.pcBox?.map((m) => m.instanceId)).toEqual([
      'box-0',
      'mon-remote-6',
    ]);

    const persisted = store.subPlayers.get('plr_alice')!;
    expect(persisted.team).toHaveLength(6);
    expect(persisted.pcBox?.map((m) => m.instanceId)).toEqual([
      'box-0',
      'mon-remote-6',
    ]);
  });

  it('defensively deduplicates cross-list instanceIds and enforces 6-Pokemon team cap in sanitizePlayerFieldsForSync', () => {
    const duplicateMon = makeTestPokemon('dup-1', 'Dup Team');
    const oversizedTeam = [
      duplicateMon,
      makeTestPokemon('t-2', 'T2'),
      makeTestPokemon('t-3', 'T3'),
      makeTestPokemon('t-4', 'T4'),
      makeTestPokemon('t-5', 'T5'),
      makeTestPokemon('t-6', 'T6'),
      makeTestPokemon('t-7', 'T7 Overflow'),
    ];
    const entry = makeAliceEntry({
      team: oversizedTeam,
      pcBox: [
        makeTestPokemon('dup-1', 'Dup Box Copy'),
        makeTestPokemon('box-keep', 'Box Keep'),
      ],
    });

    const fields = buildPlayerSyncSubcollectionFields(entry, null);
    const sanitizedTeam = fields.team as PokemonInstance[];
    const sanitizedPcBox = fields.pcBox as PokemonInstance[];

    expect(sanitizedTeam).toHaveLength(6);
    expect(sanitizedTeam.map((m) => m.instanceId)).toEqual([
      'dup-1',
      't-2',
      't-3',
      't-4',
      't-5',
      't-6',
    ]);
    expect(sanitizedPcBox.map((m) => m.instanceId)).toEqual([
      'box-keep',
      't-7',
    ]);
  });

  it('returns finite clamped numbers when mergePlayerEntryThreeWay receives NaN in money, megaCharges, or badges', () => {
    const base = makeAliceEntry({
      money: 100,
      megaCharges: 2,
      badges: 1,
    });
    const remoteDiverged: RoomPlayerEntry = {
      ...structuredClone(base),
      money: 250,
      megaCharges: 4,
      badges: 3,
      updatedAt: 1500,
      lastPatchId: 'patch-remote-stats',
    };
    const localCorrupted: RoomPlayerEntry = {
      ...structuredClone(base),
      money: Number.NaN,
      megaCharges: Number.NaN,
      badges: Number.NaN,
      updatedAt: Number.NaN,
      lastPatchId: 'patch-local-nan',
    };

    const mergedDiverged = mergePlayerEntryThreeWay(
      base,
      localCorrupted,
      remoteDiverged,
    );
    expect(Number.isFinite(mergedDiverged.money)).toBe(true);
    expect(mergedDiverged.money).toBe(250);
    expect(Number.isFinite(mergedDiverged.megaCharges)).toBe(true);
    expect(mergedDiverged.megaCharges).toBe(4);
    expect(Number.isFinite(mergedDiverged.badges)).toBe(true);
    expect(mergedDiverged.badges).toBe(3);
    expect(Number.isFinite(mergedDiverged.updatedAt)).toBe(true);

    // Even when remote matches base (fast-path candidate), NaN local inputs must not leak
    const mergedSameRemote = mergePlayerEntryThreeWay(
      base,
      localCorrupted,
      structuredClone(base),
    );
    expect(mergedSameRemote.money).toBe(100);
    expect(mergedSameRemote.megaCharges).toBe(2);
    expect(mergedSameRemote.badges).toBe(1);

    // When both local and remote are non-finite, fall back cleanly to minValue (0)
    const remoteAlsoCorrupted: RoomPlayerEntry = {
      ...structuredClone(base),
      money: Number.NaN,
      megaCharges: Number.POSITIVE_INFINITY,
      badges: Number.NaN,
    };
    const mergedBothCorrupted = mergePlayerEntryThreeWay(
      base,
      localCorrupted,
      remoteAlsoCorrupted,
    );
    expect(mergedBothCorrupted.money).toBe(0);
    expect(mergedBothCorrupted.megaCharges).toBe(0);
    expect(mergedBothCorrupted.badges).toBe(0);
  });

  it('sanitizes previousSnapshot in syncPlayerEntry so non-finite base inventory quantities do not drop valid items', async () => {
    const baseCorrupted: Partial<RoomPlayerEntry> = {
      ...makeAliceEntry(),
      inventory: {
        potion: Number.NaN,
        superpotion: Number.POSITIVE_INFINITY,
      },
      lastPatchId: 'patch-base-nan-inv',
    };

    const remote: RoomPlayerEntry = {
      ...makeAliceEntry(),
      inventory: { potion: 4, superpotion: 2, pokeball: 5 },
      updatedAt: 1500,
      lastPatchId: 'patch-master-inv',
    };
    const local: RoomPlayerEntry = {
      ...makeAliceEntry(),
      inventory: { potion: 3, pokeball: 1 },
      updatedAt: 2000,
      lastPatchId: 'patch-alice-inv',
    };

    const room = makeTestRoomDoc({
      roomCode: 'INTG-3004',
      players: {
        plr_master: makeTestRoomDoc().players.plr_master,
        plr_alice: structuredClone(remote),
      },
    });
    const store = installSubcollectionStore(room);

    const committed = await syncPlayerEntry(
      'INTG-3004',
      local,
      baseCorrupted,
      room,
      { expectedLastPatchId: baseCorrupted.lastPatchId },
    );

    expect(committed).toBeDefined();
    expect(committed?.inventory).toEqual({
      potion: 7, // sanitized base omits NaN -> 0, so 4 + (3 - 0)
      superpotion: 2, // untouched locally -> remote preserved
      pokeball: 6, // 5 + (1 - 0)
    });
    for (const qty of Object.values(committed?.inventory ?? {})) {
      expect(Number.isFinite(qty)).toBe(true);
    }
    expect(store.subPlayers.get('plr_alice')?.inventory).toEqual({
      potion: 7,
      superpotion: 2,
      pokeball: 6,
    });
  });

  it('clamps numeric scalars and caps collection sizes in sanitizePlayerFieldsForSync', () => {
    const oversizedInventory = Object.fromEntries(
      Array.from({ length: 320 }, (_, i) => [`item-${i}`, i === 0 ? 9999999999 : 2]),
    );
    const oversizedTeam = Array.from({ length: 15 }, (_, i) =>
      makeTestPokemon(`team-${i}`, `Team ${i}`),
    );
    const oversizedPcBox = Array.from({ length: 310 }, (_, i) =>
      makeTestPokemon(`box-${i}`, `Box ${i}`),
    );
    const oversizedEggs = Array.from({ length: 70 }, (_, i) => ({
      id: `egg-${i}`,
      label: `Uovo ${i}`,
      totalDays: 5,
      daysRemaining: 3,
      createdAt: 1000 + i,
    }));
    const oversizedRibbons = Array.from({ length: 110 }, (_, i) => `Fiocco ${i}`);
    const oversizedBadgeList = Array.from({ length: 110 }, (_, i) => ({
      id: `badge-${i}`,
      name: `Medaglia ${i}`,
    }));

    const entry = makeAliceEntry({
      money: 5_000_000_000,
      megaCharges: 99,
      badges: 250,
      team: oversizedTeam,
      pcBox: oversizedPcBox,
      inventory: oversizedInventory,
      eggs: oversizedEggs,
      ribbons: oversizedRibbons,
      badgeList: oversizedBadgeList,
    });

    const fields = buildPlayerSyncSubcollectionFields(entry, null);
    expect(fields.money).toBe(999_999_999);
    expect(fields.megaCharges).toBe(10);
    expect(fields.badges).toBe(100);
    expect((fields.team as PokemonInstance[]).length).toBe(6);
    expect((fields.pcBox as PokemonInstance[]).length).toBe(300);
    expect(Object.keys(fields.inventory as Record<string, number>).length).toBe(300);
    expect((fields.eggs as unknown[]).length).toBe(60);
    expect((fields.ribbons as unknown[]).length).toBe(100);
    expect((fields.badgeList as unknown[]).length).toBe(100);

    // Without pcBox in payload, team still caps at 12 (Firestore rule parity)
    const teamOnlyEntry = makeAliceEntry({
      team: oversizedTeam,
      pcBox: undefined,
    });
    const teamOnlyFields = buildPlayerSyncSubcollectionFields(teamOnlyEntry, null);
    expect((teamOnlyFields.team as PokemonInstance[]).length).toBe(12);
  });

  it('guards Infinity and enforces upper bounds in mergePlayerEntryThreeWay for scalars and inventory', () => {
    const base = makeAliceEntry({
      money: 1000,
      megaCharges: 3,
      badges: 2,
      inventory: { potion: 2, 'poke-ball': 5 },
    });
    const remote: RoomPlayerEntry = {
      ...structuredClone(base),
      money: 2000,
      megaCharges: 5,
      badges: 4,
      inventory: { potion: 4, 'poke-ball': 5, antidote: 3 },
      updatedAt: 1500,
      lastPatchId: 'patch-remote-inf',
    };
    const localInf: RoomPlayerEntry = {
      ...structuredClone(base),
      money: Number.POSITIVE_INFINITY,
      megaCharges: Number.NEGATIVE_INFINITY,
      badges: Number.POSITIVE_INFINITY,
      inventory: {
        potion: Number.POSITIVE_INFINITY,
        'poke-ball': Number.NaN,
        superpotion: 2,
      },
      updatedAt: 2000,
      lastPatchId: 'patch-local-inf',
    };

    const merged = mergePlayerEntryThreeWay(base, localInf, remote);
    expect(merged.money).toBe(2000);
    expect(merged.megaCharges).toBe(5);
    expect(merged.badges).toBe(4);
    expect(merged.inventory).toEqual({
      potion: 4,
      'poke-ball': 5,
      antidote: 3,
      superpotion: 2,
    });
    for (const qty of Object.values(merged.inventory ?? {})) {
      expect(Number.isFinite(qty)).toBe(true);
    }

    // Non-conflicting branch (remote === base) still enforces upper bounds
    const localOverCap: RoomPlayerEntry = {
      ...structuredClone(base),
      money: 2_000_000_000,
      megaCharges: 50,
      badges: 150,
      inventory: Object.fromEntries(
        Array.from({ length: 315 }, (_, i) => [`inv-${i}`, 1]),
      ),
      updatedAt: 2100,
      lastPatchId: 'patch-local-cap',
    };
    const mergedOverCap = mergePlayerEntryThreeWay(
      base,
      localOverCap,
      structuredClone(base),
    );
    expect(mergedOverCap.money).toBe(999_999_999);
    expect(mergedOverCap.megaCharges).toBe(10);
    expect(mergedOverCap.badges).toBe(100);
    expect(Object.keys(mergedOverCap.inventory ?? {}).length).toBe(300);
  });

  it('enforces Firestore bounds for openPotionUnits, pokedex, trainerName, trainerRank, timestamps, and lastPatchId in mergePlayerEntryThreeWay and sync payloads', () => {
    const base = makeAliceEntry({
      trainerName: 'Alice',
      trainerRank: 'standard',
      openPotionUnits: { pozione: 1 },
      pokedex: { seenSpeciesIds: ['pikachu'], caughtSpeciesIds: ['pikachu'] },
      joinedAt: 1000,
      updatedAt: 1000,
      lastPatchId: 'patch-base',
    });

    const remote: RoomPlayerEntry = {
      ...structuredClone(base),
      openPotionUnits: Object.fromEntries(
        Array.from({ length: 20 }, (_, i) => [`remote-pot-${i}`, 2]),
      ),
      pokedex: {
        seenSpeciesIds: Array.from({ length: 900 }, (_, i) => `remote-seen-${i}`),
        caughtSpeciesIds: Array.from({ length: 800 }, (_, i) => `remote-caught-${i}`),
      },
      joinedAt: -50,
      updatedAt: -10,
      lastPatchId: 'patch-remote',
    };

    const local: RoomPlayerEntry = {
      ...structuredClone(base),
      trainerName: `  ${'N'.repeat(110)}  `,
      trainerRank: 'invalid-rank' as unknown as 'starter',
      openPotionUnits: Object.fromEntries(
        Array.from({ length: 25 }, (_, i) => [`  local-pot-${i}  `, 3]),
      ),
      pokedex: {
        seenSpeciesIds: Array.from({ length: 900 }, (_, i) => `local-seen-${i}`),
        caughtSpeciesIds: Array.from({ length: 900 }, (_, i) => `local-caught-${i}`),
      },
      joinedAt: -999,
      updatedAt: -20,
      lastPatchId: 'l'.repeat(200),
    };

    const merged = mergePlayerEntryThreeWay(base, local, remote);
    expect(merged.trainerName).toBe('N'.repeat(80));
    expect(merged.trainerRank).toBe('standard');
    expect(Object.keys(merged.openPotionUnits ?? {}).length).toBeLessThanOrEqual(32);
    expect(Object.keys(merged.openPotionUnits ?? {}).every((k) => k === k.trim())).toBe(true);
    expect(merged.pokedex?.caughtSpeciesIds).toHaveLength(1500);
    expect(merged.pokedex?.seenSpeciesIds).toHaveLength(1500);
    const mergedSeenSet = new Set(merged.pokedex?.seenSpeciesIds ?? []);
    for (const caughtId of merged.pokedex?.caughtSpeciesIds ?? []) {
      expect(mergedSeenSet.has(caughtId)).toBe(true);
    }
    expect(merged.joinedAt).toBe(0);
    expect(merged.updatedAt).toBeGreaterThanOrEqual(0);
    expect(merged.lastPatchId).toHaveLength(128);

    // Sync payload sanitization also bounds malformed fields directly
    const syncFields = buildPlayerSyncSubcollectionFields(
      {
        ...local,
        trainerName: '   ',
        trainerRank: 'not-real' as unknown as 'starter',
      },
      null,
    );
    expect(syncFields.trainerName).toBe('Allenatore');
    expect(syncFields.trainerRank).toBe('starter');
    expect(syncFields.updatedAt).toBe(0);
    expect((syncFields.lastPatchId as string).length).toBe(128);
    expect(
      Object.keys((syncFields.openPotionUnits as Record<string, number>) ?? {}).length,
    ).toBeLessThanOrEqual(32);
    expect(
      (syncFields.pokedex as { seenSpeciesIds: string[]; caughtSpeciesIds: string[] })
        .seenSpeciesIds.length,
    ).toBeLessThanOrEqual(1500);
    expect(
      (syncFields.pokedex as { seenSpeciesIds: string[]; caughtSpeciesIds: string[] })
        .caughtSpeciesIds.length,
    ).toBeLessThanOrEqual(1500);
  });
});
