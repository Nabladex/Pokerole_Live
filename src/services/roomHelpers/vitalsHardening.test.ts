import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PokemonInstance } from '../../types';
import {
  makeTestPokemon,
  makeTestRoomDoc,
  resetFirestoreAndAuthMocks,
} from '../firestoreTestHarness';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(async () => undefined),
  onSnapshot: vi.fn(),
  setDoc: vi.fn(async () => undefined),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  collection: vi.fn((...args: unknown[]) => ({
    type: 'collection',
    path: args.filter((a) => typeof a === 'string').join('/'),
  })),
  doc: vi.fn((...args: unknown[]) => ({
    type: 'document',
    path: args.filter((a) => typeof a === 'string').join('/'),
  })),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    collection: firestoreMocks.collection,
    doc: firestoreMocks.doc,
    getDoc: firestoreMocks.getDoc,
    getDocs: firestoreMocks.getDocs,
    runTransaction: firestoreMocks.runTransaction,
    setDoc: firestoreMocks.setDoc,
    updateDoc: firestoreMocks.updateDoc,
    deleteDoc: firestoreMocks.deleteDoc,
    onSnapshot: firestoreMocks.onSnapshot,
  };
});

vi.mock('../firebase', () => ({
  getFirebaseDb: vi.fn(() => ({ __mockDb: true })),
  getFirebaseAuth: vi.fn(() => ({ currentUser: { uid: 'uid-master' } })),
  getCurrentAuthUid: vi.fn(() => 'uid-master'),
  ensureFirebaseAuth: vi.fn(async () => 'uid-master'),
  getRoomDocRef: vi.fn((code: string) => ({
    type: 'document',
    path: `rooms/${code}`,
  })),
  isFirebaseConfigured: vi.fn(() => true),
}));

import {
  sanitizePokemonForPlayerSync,
  validateAndApplyRoomIntent,
  type RoomIntentDocument,
} from '../roomService';
import { restrictToBattleSafePokemonFields } from './combatValidation';
import {
  clampPokemonCombatVitals,
  normalizePokemonInstance,
  resolvePokemonMaxHpBound,
  resolvePokemonMaxWillBound,
  type PokemonWithOptionalCachedMaxVitals,
} from './normalize';
import {
  MAX_COMBAT_DAMAGE,
  MAX_COMBAT_ROUND,
  MAX_ICE_FACE_HP,
  MAX_POKEMON_ATTRIBUTE,
  MAX_POKEMON_DAYCARE_STAY_DAYS,
  MAX_POKEMON_DYNAMAX_EXTRA_HP,
  MAX_POKEMON_HP,
  MAX_POKEMON_RARE_CANDY_USED,
  MAX_POKEMON_SKILL,
  MAX_POKEMON_SOCIAL_ATTRIBUTE,
  MAX_POKEMON_SPECIES_BASE_HP,
  MAX_POKEMON_TRAINING_POINTS,
  MAX_POKEMON_VITAMIN_BONUS,
  MAX_POKEMON_WILL,
} from './numericGuards';

function makeMon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return makeTestPokemon(
    overrides.instanceId ?? 'mon-1',
    overrides.nickname ?? 'Bulba',
    overrides,
  );
}

describe('Vitals clamping, combat sanitization, and non-owned transform hardening', () => {
  beforeEach(() => {
    resetFirestoreAndAuthMocks(firestoreMocks);
  });

  it('ignores caller-supplied maxHp/maxWill, strips them, and clamps inflated transformed vitality', () => {
    const prev = makeMon({
      instanceId: 'p-1',
      rank: 'starter',
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 2,
        special: 2,
        insight: 2,
      },
      currentHp: 8,
      currentWill: 4,
    });

    const tampered = {
      ...prev,
      maxHp: 999999,
      maxWill: 999999,
      currentHp: 999999,
      currentWill: 999999,
      transformedState: {
        copiedSpeciesId: 'snorlax',
        copiedName: 'Snorlax',
        copiedTypes: ['Normal'],
        originalSpeciesId: 'bulbasaur',
        originalAbilityId: 'overgrow',
        originalMoves: ['tackle'],
        originalAttributes: {
          strength: 2,
          dexterity: 2,
          vitality: 999999,
          special: 2,
          insight: 2,
        },
        originalBaseHp: 999999,
      },
    } as PokemonWithOptionalCachedMaxVitals;

    const clamped = clampPokemonCombatVitals(prev, tampered);
    expect('maxHp' in clamped).toBe(false);
    expect('maxWill' in clamped).toBe(false);

    // Derived max HP with vitality capped at MAX_POKEMON_ATTRIBUTE (20): 12 + 20 = 32
    expect(clamped.currentHp).toBe(
      MAX_POKEMON_SPECIES_BASE_HP + MAX_POKEMON_ATTRIBUTE,
    );
    // Derived max Will with insight 2: 2 + 3 = 5
    expect(clamped.currentWill).toBe(5);
    expect(clamped.transformedState?.originalAttributes.vitality).toBe(
      MAX_POKEMON_ATTRIBUTE,
    );
    expect(clamped.transformedState?.originalBaseHp).toBe(
      MAX_POKEMON_SPECIES_BASE_HP,
    );
  });

  it('caps inflated prev.currentHp fallback while preserving legitimate Master/Champion/Alpha/Vitamin/Dynamax ceilings', () => {
    const inflatedPrev = makeMon({
      rank: 'starter',
      currentHp: 999999,
    });
    expect(resolvePokemonMaxHpBound(inflatedPrev, inflatedPrev)).toBe(
      MAX_POKEMON_HP,
    );
    expect(
      resolvePokemonMaxHpBound(inflatedPrev, inflatedPrev, {
        includePrevHpFallback: false,
      }),
    ).toBe(MAX_POKEMON_SPECIES_BASE_HP + inflatedPrev.attributes.vitality);

    const championAlpha = makeMon({
      rank: 'champion',
      isAlpha: true,
      abilityId: 'forza-interiore',
      attributes: {
        strength: 5,
        dexterity: 5,
        vitality: 10,
        special: 5,
        insight: 8,
      },
      vitaminHpBonus: 4,
      vitaminWillBonus: 2,
      dynamaxExtraHp: 12,
      currentHp: 40,
      currentWill: 15,
    });
    // 12 (base) + 10 (vit) + 2 (alpha) + 4 (vitamin) + 3 (champion flat) + 12 (gigamax) = 43
    expect(resolvePokemonMaxHpBound(championAlpha, championAlpha)).toBe(43);
    // 8 (insight) + 3 + 3 (champion flat) + 2 (vitamin) + 1 (inner focus) = 17
    expect(resolvePokemonMaxWillBound(championAlpha, championAlpha)).toBe(17);

    // Huge vitamin and dynamax values are capped
    const cappedBonuses = makeMon({
      rank: 'master',
      attributes: {
        strength: 1,
        dexterity: 1,
        vitality: 5,
        special: 1,
        insight: 5,
      },
      vitaminHpBonus: 99999,
      vitaminWillBonus: 99999,
      dynamaxExtraHp: 99999,
      currentHp: 10,
      currentWill: 5,
    });
    expect(resolvePokemonMaxHpBound(cappedBonuses, cappedBonuses)).toBe(
      MAX_POKEMON_SPECIES_BASE_HP +
        5 +
        MAX_POKEMON_VITAMIN_BONUS +
        3 +
        MAX_POKEMON_DYNAMAX_EXTRA_HP,
    );
    expect(resolvePokemonMaxWillBound(cappedBonuses, cappedBonuses)).toBe(
      5 + 3 + 3 + MAX_POKEMON_VITAMIN_BONUS,
    );
  });

  it('normalizes NaN, Infinity, negative, and huge numbers across all stats, counters, iceFaceHailRounds, lastDamageTakenThisRound, and transformedState', () => {
    const huge = normalizePokemonInstance({
      ...makeMon(),
      maxHp: 99999,
      maxWill: 99999,
      currentHp: 999999,
      currentWill: 999999,
      trainingPoints: 999999,
      attributes: {
        strength: 999,
        dexterity: Number.POSITIVE_INFINITY,
        vitality: Number.NaN,
        special: -5,
        insight: 500,
      },
      socialAttributes: {
        tough: 999,
        cool: -2,
        beauty: Number.NaN,
        cute: Number.POSITIVE_INFINITY,
        clever: 4,
      },
      skills: {
        brawl: 999,
        evasion: -4,
        clash: Number.NaN,
        alert: Number.POSITIVE_INFINITY,
      },
      lethalDamage: 99999,
      substituteHp: 99999,
      iceFaceHp: 99999,
      iceFaceHailRounds: 99999,
      trappedRounds: 99999,
      tauntedRounds: 99999,
      encoreRounds: 99999,
      perishSongRounds: 99999,
      leftoversHealedTotal: 99999,
      battleHpHealedThisRound: 99999,
      dynamaxExtraHp: 99999,
      rareCandyUsedCount: 99999,
      vitaminHpBonus: 99999,
      vitaminDefenseBonus: 99999,
      vitaminSpDefenseBonus: 99999,
      vitaminWillBonus: 99999,
      daycareStayDays: 999999,
      lastDamageTakenThisRound: {
        amount: Number.POSITIVE_INFINITY,
        damagePoolRolled: 999999,
        category: 'physical',
        attackerId: '  foe-1  ',
      },
      transformedState: {
        copiedSpeciesId: 'charizard',
        copiedName: 'Charizard',
        copiedTypes: ['Fire', 'Flying'],
        originalSpeciesId: 'ditto',
        originalAbilityId: 'imposter',
        originalMoves: ['transform'],
        originalAttributes: {
          strength: 999,
          dexterity: -3,
          vitality: Number.POSITIVE_INFINITY,
          special: Number.NaN,
          insight: 42,
        },
        originalBaseHp: 99999,
      },
    } as PokemonWithOptionalCachedMaxVitals);

    expect('maxHp' in huge).toBe(false);
    expect('maxWill' in huge).toBe(false);
    expect(huge.currentHp).toBe(MAX_POKEMON_HP);
    expect(huge.currentWill).toBe(MAX_POKEMON_WILL);
    expect(huge.trainingPoints).toBe(MAX_POKEMON_TRAINING_POINTS);
    expect(huge.attributes).toEqual({
      strength: MAX_POKEMON_ATTRIBUTE,
      dexterity: 1,
      vitality: 1,
      special: 0,
      insight: MAX_POKEMON_ATTRIBUTE,
    });
    expect(huge.socialAttributes).toEqual({
      tough: MAX_POKEMON_SOCIAL_ATTRIBUTE,
      cool: 0,
      beauty: 1,
      cute: 1,
      clever: 4,
    });
    expect(huge.skills).toEqual({
      brawl: MAX_POKEMON_SKILL,
      evasion: 0,
      clash: 0,
      alert: 0,
    });
    expect(huge.lethalDamage).toBe(MAX_COMBAT_DAMAGE);
    expect(huge.substituteHp).toBe(MAX_COMBAT_DAMAGE);
    expect(huge.iceFaceHp).toBe(MAX_ICE_FACE_HP);
    expect(huge.iceFaceHailRounds).toBe(MAX_COMBAT_ROUND);
    expect(huge.trappedRounds).toBe(MAX_COMBAT_ROUND);
    expect(huge.tauntedRounds).toBe(MAX_COMBAT_ROUND);
    expect(huge.encoreRounds).toBe(MAX_COMBAT_ROUND);
    expect(huge.perishSongRounds).toBe(MAX_COMBAT_ROUND);
    expect(huge.leftoversHealedTotal).toBe(MAX_COMBAT_DAMAGE);
    expect(huge.battleHpHealedThisRound).toBe(MAX_COMBAT_DAMAGE);
    expect(huge.dynamaxExtraHp).toBe(MAX_POKEMON_DYNAMAX_EXTRA_HP);
    expect(huge.rareCandyUsedCount).toBe(MAX_POKEMON_RARE_CANDY_USED);
    expect(huge.vitaminHpBonus).toBe(MAX_POKEMON_VITAMIN_BONUS);
    expect(huge.vitaminDefenseBonus).toBe(MAX_POKEMON_VITAMIN_BONUS);
    expect(huge.vitaminSpDefenseBonus).toBe(MAX_POKEMON_VITAMIN_BONUS);
    expect(huge.vitaminWillBonus).toBe(MAX_POKEMON_VITAMIN_BONUS);
    expect(huge.daycareStayDays).toBe(MAX_POKEMON_DAYCARE_STAY_DAYS);
    expect(huge.lastDamageTakenThisRound).toEqual({
      amount: 0,
      damagePoolRolled: MAX_COMBAT_DAMAGE,
      category: 'physical',
      attackerId: 'foe-1',
    });
    expect(huge.transformedState?.originalAttributes).toEqual({
      strength: MAX_POKEMON_ATTRIBUTE,
      dexterity: 0,
      vitality: 1,
      special: 1,
      insight: MAX_POKEMON_ATTRIBUTE,
    });
    expect(huge.transformedState?.originalBaseHp).toBe(
      MAX_POKEMON_SPECIES_BASE_HP,
    );

    // Invalid lastDamageTakenThisRound category is dropped
    const badLastDamage = normalizePokemonInstance({
      ...makeMon(),
      iceFaceHailRounds: Number.NaN,
      lastDamageTakenThisRound: {
        amount: 5,
        category: 'invalid' as 'physical',
      },
    });
    expect(badLastDamage.iceFaceHailRounds).toBe(0);
    expect(badLastDamage.lastDamageTakenThisRound).toBeUndefined();
  });

  it('prevents non-owned restrictToBattleSafePokemonFields and arena_patch_pokemon from inflating opponent transformedState.originalAttributes', async () => {
    const opponent = makeMon({
      instanceId: 'foe-1',
      speciesId: 'charmander',
      abilityId: 'blaze',
      rank: 'starter',
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 2,
        special: 2,
        insight: 2,
      },
      currentHp: 6,
      currentWill: 4,
    });

    const restricted = restrictToBattleSafePokemonFields(opponent, {
      ...opponent,
      currentHp: 999,
      transformedState: {
        copiedSpeciesId: 'snorlax',
        copiedName: 'Snorlax',
        copiedTypes: ['Normal'],
        originalSpeciesId: 'mewtwo',
        originalAbilityId: 'pressure',
        originalMoves: ['psychic'],
        originalAttributes: {
          strength: 20,
          dexterity: 20,
          vitality: 999999,
          special: 20,
          insight: 20,
        },
        originalBaseHp: 999999,
      },
    });
    // Pinned to opponent's true vitality (2) -> max HP is 12 + 2 = 14, NOT 12 + 20 = 32
    expect(restricted.currentHp).toBe(14);
    expect(restricted.transformedState?.originalAttributes.vitality).toBe(2);
    expect(restricted.transformedState?.originalSpeciesId).toBe('charmander');
    expect(restricted.transformedState?.originalAbilityId).toBe('blaze');
    expect(restricted.transformedState?.originalBaseHp).toBeUndefined();

    // End-to-end arena_patch_pokemon intent from non-owner player-1 targeting player-2's active Pokemon
    const p1Mon = makeMon({ instanceId: 'p1-mon' });
    const roomDoc = makeTestRoomDoc({
      hostId: 'master-host',
      masterUid: 'uid-master',
      players: {
        'master-host': {
          playerId: 'master-host',
          authUid: 'uid-master',
          trainerName: 'Oak',
          trainerRank: 'master',
          role: 'master',
          team: [],
          joinedAt: 1,
          updatedAt: 1,
          lastPatchId: 'init',
        },
        'player-1': {
          playerId: 'player-1',
          authUid: 'uid-p1',
          trainerName: 'Ash',
          trainerRank: 'starter',
          role: 'player',
          team: [p1Mon],
          joinedAt: 1,
          updatedAt: 1,
          lastPatchId: 'init',
        },
        'player-2': {
          playerId: 'player-2',
          authUid: 'uid-p2',
          trainerName: 'Gary',
          trainerRank: 'starter',
          role: 'player',
          team: [opponent],
          joinedAt: 1,
          updatedAt: 1,
          lastPatchId: 'init',
        },
      },
      arena: {
        battleStatus: 'active',
        round: 1,
        attackerId: 'player-1:p1-mon',
        defenderId: 'player-2:foe-1',
        attackerActionNumber: 1,
        defenderActionNumber: 1,
        attackerModifiers: {},
        defenderModifiers: {},
        combatLog: [],
      },
    });
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    const txGet = vi.fn(async (ref: { path?: string }) => {
      const path = ref?.path ?? '';
      if (path.includes('/intents/')) {
        return { exists: () => true, data: () => ({ status: 'pending' }) };
      }
      const playerMatch = path.match(/\/players\/([^/]+)$/);
      if (playerMatch) {
        const entry = roomDoc.players[playerMatch[1]];
        return {
          exists: () => Boolean(entry),
          data: () => (entry ? structuredClone(entry) : undefined),
        };
      }
      return {
        exists: () => true,
        data: () => structuredClone(roomDoc),
      };
    });
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) =>
        callback({ get: txGet, set: txSet, update: txUpdate }),
    );

    const intent: RoomIntentDocument = {
      id: 'intent-patch-transform-1',
      playerId: 'player-1',
      authUid: 'uid-p1',
      kind: 'arena_patch_pokemon',
      payload: {
        refId: 'player-2:foe-1',
        patch: {
          currentHp: 999,
          maxHp: 999999,
          transformedState: {
            copiedSpeciesId: 'snorlax',
            copiedName: 'Snorlax',
            copiedTypes: ['Normal'],
            originalSpeciesId: 'mewtwo',
            originalAbilityId: 'pressure',
            originalMoves: ['psychic'],
            originalAttributes: {
              strength: 20,
              dexterity: 20,
              vitality: 999999,
              special: 20,
              insight: 20,
            },
            originalBaseHp: 999999,
          },
        },
      },
      status: 'pending',
      createdAt: 1000,
    };

    const result = await validateAndApplyRoomIntent('ROOM-1', intent, roomDoc);
    expect(result).toEqual({ ok: true });

    const updates = Object.assign(
      {},
      ...txUpdate.mock.calls.map(
        (call) => (call[1] ?? {}) as Record<string, unknown>,
      ),
    ) as Record<string, unknown>;
    const updatedTeam = (updates['players.player-2.team'] ??
      updates.team) as PokemonInstance[];
    expect(Array.isArray(updatedTeam)).toBe(true);
    const updatedFoe = updatedTeam.find((m) => m.instanceId === 'foe-1')!;
    expect(updatedFoe).toBeDefined();
    expect('maxHp' in updatedFoe).toBe(false);
    expect(updatedFoe.currentHp).toBe(14);
    expect(updatedFoe.transformedState?.originalAttributes.vitality).toBe(2);
    expect(updatedFoe.transformedState?.originalBaseHp).toBeUndefined();
  });

  it('sanitizePokemonForPlayerSync strips maxHp/maxWill and clamps currentHp/currentWill to derived bounds', () => {
    const raw = {
      ...makeMon({
        rank: 'starter',
        attributes: {
          strength: 2,
          dexterity: 2,
          vitality: 2,
          special: 2,
          insight: 2,
        },
        currentHp: 9999,
        currentWill: 9999,
      }),
      maxHp: 999999,
      maxWill: 999999,
    } as PokemonWithOptionalCachedMaxVitals;

    const synced = sanitizePokemonForPlayerSync(raw);
    expect('maxHp' in synced).toBe(false);
    expect('maxWill' in synced).toBe(false);
    // Starter + vitality 2 => maxHp 14, insight 2 => maxWill 5
    expect(synced.currentHp).toBe(14);
    expect(synced.currentWill).toBe(5);
  });
});
