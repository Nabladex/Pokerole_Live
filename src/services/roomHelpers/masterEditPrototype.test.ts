import { describe, expect, it } from 'vitest';
import type { PokemonInstance, RankId, TrainerBadge } from '../../types';
import { applyMasterUpdatePlayerTrainerInRoomDoc } from './masterEdit';
import { PLAYER_BOUNDS, type RoomDocument } from './shared';
import {
  normalizeRoomPlayerTrainerSheet,
  resolvePokemonMaxHpBound,
  resolvePokemonMaxWillBound,
} from './normalize';

const PROTOTYPE_KEYS = ['__proto__', 'constructor', 'prototype', 'toString'] as const;

function makeRoomDoc(inventory: Record<string, number> = { 'poke-ball': 3 }): RoomDocument {
  return {
    id: 'room-proto-test',
    code: 'PROTO1',
    createdAt: 1000,
    updatedAt: 1000,
    masterId: 'master-1',
    masterName: 'Master',
    defenseMode: 'videogame',
    players: {
      'player-1': {
        playerId: 'player-1',
        trainerName: 'Ash',
        trainerRank: 'rookie',
        money: 2000,
        inventory,
        megaCharges: 10,
        team: [],
        pcBox: [],
        badges: 0,
        badgeList: [],
        updatedAt: 1000,
      },
    },
    arena: {
      status: 'idle',
      round: 1,
      combatLog: [],
    },
  } as unknown as RoomDocument;
}

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pk-1',
    speciesId: 'pikachu',
    nickname: 'Pika',
    rank: 'rookie',
    nature: 'Audace',
    abilityId: 'static',
    attributes: {
      strength: 2,
      dexterity: 2,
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
      brawl: 0,
      channel: 0,
      clash: 0,
      evasion: 0,
      alert: 0,
      athletic: 0,
      nature: 0,
      stealth: 0,
      charm: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    knownMoveIds: [],
    currentHp: 5,
    currentWill: 5,
    statuses: [],
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    ...overrides,
  };
}

describe('applyMasterUpdatePlayerTrainerInRoomDoc prototype-key hardening', () => {
  it('ignores prototype keys in inventoryDeltas (+1 and -1) without mutating inventory or writing to Firestore', () => {
    const roomDoc = makeRoomDoc({ 'poke-ball': 3 });

    const positiveDelta = applyMasterUpdatePlayerTrainerInRoomDoc(
      roomDoc,
      'player-1',
      {
        inventoryDeltas: JSON.parse(
          '{"__proto__":1,"constructor":2,"prototype":3,"toString":1}',
        ) as Record<string, number>,
      },
      'patch-pos',
      2000,
    );
    expect(positiveDelta.ok).toBe(false);
    expect(positiveDelta.firestoreFields).toBeUndefined();

    const negativeDelta = applyMasterUpdatePlayerTrainerInRoomDoc(
      roomDoc,
      'player-1',
      {
        inventoryDeltas: { toString: -1 },
      },
      'patch-neg',
      2001,
    );
    expect(negativeDelta.ok).toBe(false);
    expect(negativeDelta.firestoreFields).toBeUndefined();
    expect(roomDoc.players['player-1'].inventory).toEqual({ 'poke-ball': 3 });
  });

  it('ignores prototype keys in removeInventoryItemIds without producing a Firestore write', () => {
    const roomDoc = makeRoomDoc({ 'poke-ball': 3 });

    const removal = applyMasterUpdatePlayerTrainerInRoomDoc(
      roomDoc,
      'player-1',
      {
        removeInventoryItemIds: [...PROTOTYPE_KEYS],
      },
      'patch-rem',
      2002,
    );
    expect(removal.ok).toBe(false);
    expect(removal.firestoreFields).toBeUndefined();
    expect(roomDoc.players['player-1'].inventory).toEqual({ 'poke-ball': 3 });
  });

  it('still applies valid inventory deltas while dropping prototype keys in the same patch', () => {
    const roomDoc = makeRoomDoc({ 'poke-ball': 3 });

    const mixed = applyMasterUpdatePlayerTrainerInRoomDoc(
      roomDoc,
      'player-1',
      {
        inventoryDeltas: JSON.parse(
          '{"__proto__":5,"constructor":5,"toString":1,"poke-ball":2}',
        ) as Record<string, number>,
      },
      'patch-mixed',
      2003,
    );
    expect(mixed.ok).toBe(true);
    expect(mixed.updatedEntry?.inventory).toEqual({ 'poke-ball': 5 });
    expect(
      Object.prototype.hasOwnProperty.call(
        mixed.updatedEntry?.inventory ?? {},
        'toString',
      ),
    ).toBe(false);
  });
});

describe('normalizeRoomPlayerTrainerSheet and rank bound fallbacks', () => {
  it('drops prototype and unknown ageGroup and skills keys in normalizeRoomPlayerTrainerSheet', () => {
    for (const bad of [...PROTOTYPE_KEYS, 'unknown-age']) {
      const sheet = normalizeRoomPlayerTrainerSheet({
        ageGroup: bad,
        skills: JSON.parse(
          '{"__proto__":4,"constructor":3,"prototype":2,"toString":2,"brawl":4}',
        ),
      });
      expect(sheet).toBeDefined();
      expect(sheet?.ageGroup).toBeUndefined();
      expect(sheet?.skills).toEqual({ brawl: 4 });
      expect(
        Object.prototype.hasOwnProperty.call(sheet?.skills ?? {}, 'constructor'),
      ).toBe(false);
      expect(
        Object.prototype.hasOwnProperty.call(sheet?.skills ?? {}, 'toString'),
      ).toBe(false);
    }
  });

  it('preserves prev.rank fallback in resolvePokemonMaxHpBound and resolvePokemonMaxWillBound on prototype next.rank', () => {
    const prevMaster = makePokemon({ rank: 'master' });
    const nextProto = makePokemon({ rank: 'toString' as unknown as RankId });
    const prevProto = makePokemon({ rank: 'constructor' as unknown as RankId });

    // Master grants +3 flatStatBonus; when next.rank is 'toString', prev.rank ('master') must be used.
    const hpWithPrevMaster = resolvePokemonMaxHpBound(prevMaster, nextProto);
    const hpWithBothProto = resolvePokemonMaxHpBound(prevProto, nextProto);
    expect(hpWithPrevMaster - hpWithBothProto).toBe(3);

    const willWithPrevMaster = resolvePokemonMaxWillBound(prevMaster, nextProto);
    const willWithBothProto = resolvePokemonMaxWillBound(prevProto, nextProto);
    expect(willWithPrevMaster - willWithBothProto).toBe(3);
  });

  it('normalizes trainerPatch.badgeList, drops malformed badges, trims optional gym, and enforces PLAYER_BOUNDS.badgeList cap', () => {
    const roomDoc = makeRoomDoc();
    const extraValidBadges = Array.from(
      { length: PLAYER_BOUNDS.badgeList + 5 },
      (_, idx) => ({
        id: ` b-${idx + 1} `,
        name: ` Medaglia ${idx + 1} `,
        gym: idx === 0 ? '  Palestra Plumbeopoli  ' : idx === 1 ? '   ' : undefined,
        extra: 'drop-me',
      }),
    );

    const res = applyMasterUpdatePlayerTrainerInRoomDoc(
      roomDoc,
      'player-1',
      {
        badgeList: [
          null,
          'invalid',
          { id: '', name: 'Senza ID' },
          { id: '   ', name: 'ID vuoto' },
          { id: 'no-name', name: '   ' },
          { id: 'num-name', name: 123 },
          ...extraValidBadges,
        ] as unknown as TrainerBadge[],
      },
      'patch-badges',
      2010,
    );

    expect(res.ok).toBe(true);
    const saved = res.updatedEntry?.badgeList ?? [];
    expect(saved).toHaveLength(PLAYER_BOUNDS.badgeList);
    expect(saved[0]).toEqual({
      id: 'b-1',
      name: 'Medaglia 1',
      gym: 'Palestra Plumbeopoli',
    });
    expect('extra' in saved[0]!).toBe(false);
    expect(saved[1]).toEqual({
      id: 'b-2',
      name: 'Medaglia 2',
    });
    expect('gym' in saved[1]!).toBe(false);
    expect(res.updatedEntry?.badges).toBe(PLAYER_BOUNDS.badgeList);
  });
});
