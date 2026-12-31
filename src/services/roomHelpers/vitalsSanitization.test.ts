import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PokemonInstance } from '../../types';
import {
  makeTestNpcTrainer,
  makeTestPokemon,
  makeTestRoomDoc,
  resetFirestoreAndAuthMocks,
  setupTransactionDoc,
} from '../firestoreTestHarness';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(async () => undefined),
  onSnapshot: vi.fn(),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: firestoreMocks.runTransaction,
    updateDoc: firestoreMocks.updateDoc,
    deleteDoc: firestoreMocks.deleteDoc,
    onSnapshot: firestoreMocks.onSnapshot,
  };
});

import {
  buildPlayerSyncFirestoreFields,
  buildPlayerSyncSubcollectionFields,
  commitRoomCombatHitResolutionTransaction,
  commitRoomCombatantSwitchTransaction,
  commitRoomMultiTargetCombatHitTransaction,
  deployRoomMultiKoReplacementsTransaction,
  syncPlayerEntry,
} from '../roomService';
import {
  restrictToBattleSafePokemonFields,
  sanitizePlayerCombatPokemon,
} from './combatValidation';
import { applyMasterUpdatePlayerPokemonInRoomDoc } from './masterEdit';
import {
  clampPokemonCombatVitals,
  normalizePokemonInstance,
  normalizeRoomDocument,
  resolvePokemonMaxHpBound,
  resolvePokemonMaxWillBound,
  syncPokemonsAcrossRoomDoc,
} from './normalize';
import {
  applyUpdatePcBoxPokemonInRoomDoc,
  updatePokemonInPcBox,
} from './players';
import type { RoomDocument, RoomPlayerEntry } from './shared';

const INVALID_NUMBERS = [
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  -5,
  -0.5,
] as const;

function makeMon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return makeTestPokemon(
    overrides.instanceId ?? 'mon-1',
    overrides.nickname ?? 'Bulba',
    overrides,
  );
}

function mergeTxUpdates(
  txUpdate: ReturnType<typeof vi.fn>,
): Record<string, unknown> {
  return Object.assign(
    {},
    ...txUpdate.mock.calls.map(
      (call) => (call[1] ?? {}) as Record<string, unknown>,
    ),
  ) as Record<string, unknown>;
}

function assertFiniteNonNegativeVitals(mon: PokemonInstance): void {
  const requiredKeys = [
    'currentHp',
    'currentWill',
    'trainingPoints',
    'happiness',
    'loyalty',
  ] as const;
  for (const key of requiredKeys) {
    const val = mon[key];
    expect(typeof val).toBe('number');
    expect(Number.isFinite(val)).toBe(true);
    expect(Number.isInteger(val)).toBe(true);
    expect(val).toBeGreaterThanOrEqual(0);
  }

  const optionalKeys = [
    'lethalDamage',
    'substituteHp',
    'iceFaceHp',
    'trappedRounds',
    'tauntedRounds',
    'encoreRounds',
    'perishSongRounds',
    'leftoversHealedTotal',
    'battleHpHealedThisRound',
    'dynamaxExtraHp',
    'rareCandyUsedCount',
  ] as const;
  for (const key of optionalKeys) {
    const val = mon[key];
    if (val !== undefined) {
      expect(typeof val).toBe('number');
      expect(Number.isFinite(val)).toBe(true);
      expect(Number.isInteger(val)).toBe(true);
      expect(val).toBeGreaterThanOrEqual(0);
    }
  }
}

describe('Centralized vitals sanitization and boundary clamping', () => {
  beforeEach(() => {
    resetFirestoreAndAuthMocks(firestoreMocks);
  });

  describe('normalizePokemonInstance and legacy room self-healing', () => {
    it('sanitizes NaN, Infinity, -Infinity, and negative values across all 16 vitals and combat counters', () => {
      for (const bad of INVALID_NUMBERS) {
        const raw = makeMon({
          currentHp: bad,
          currentWill: bad,
          lethalDamage: bad,
          trainingPoints: bad,
          happiness: bad,
          loyalty: bad,
          substituteHp: bad,
          iceFaceHp: bad,
          trappedRounds: bad,
          tauntedRounds: bad,
          encoreRounds: bad,
          perishSongRounds: bad,
          leftoversHealedTotal: bad,
          battleHpHealedThisRound: bad,
          dynamaxExtraHp: bad,
          rareCandyUsedCount: bad,
        });

        const normalized = normalizePokemonInstance(raw);
        assertFiniteNonNegativeVitals(normalized);
        expect(normalized.currentHp).toBe(0);
        expect(normalized.currentWill).toBe(0);
        expect(normalized.lethalDamage).toBe(0);
        expect(normalized.trainingPoints).toBe(0);
        expect(normalized.happiness).toBe(0);
        expect(normalized.loyalty).toBe(0);
        expect(normalized.substituteHp).toBe(0);
        expect(normalized.iceFaceHp).toBe(0);
        expect(normalized.trappedRounds).toBe(0);
        expect(normalized.tauntedRounds).toBe(0);
        expect(normalized.encoreRounds).toBe(0);
        expect(normalized.perishSongRounds).toBe(0);
        expect(normalized.leftoversHealedTotal).toBe(0);
        expect(normalized.battleHpHealedThisRound).toBe(0);
        expect(normalized.dynamaxExtraHp).toBe(0);
        expect(normalized.rareCandyUsedCount).toBe(0);
      }
    });

    it('truncates positive floats and preserves omitted optional counters as undefined', () => {
      const raw = makeMon({
        currentHp: 5.9,
        currentWill: 3.7,
        trainingPoints: 12.4,
        happiness: 2.8,
        loyalty: 4.1,
      });
      const normalized = normalizePokemonInstance(raw);
      expect(normalized.currentHp).toBe(5);
      expect(normalized.currentWill).toBe(3);
      expect(normalized.trainingPoints).toBe(12);
      expect(normalized.happiness).toBe(2);
      expect(normalized.loyalty).toBe(4);
      expect(normalized.substituteHp).toBeUndefined();
      expect(normalized.iceFaceHp).toBeUndefined();
      expect(normalized.trappedRounds).toBeUndefined();
      expect(normalized.lethalDamage).toBeUndefined();
    });

    it('preserves high finite non-negative Master boss vitals on read while self-healing corrupt legacy room docs', () => {
      const roomDoc = makeTestRoomDoc();
      roomDoc.players.plr_alice.team[0] = makeMon({
        instanceId: 'starter-bulbasaur',
        currentHp: Number.NaN,
        currentWill: Number.NEGATIVE_INFINITY,
        substituteHp: -3,
        trappedRounds: Number.POSITIVE_INFINITY,
      });
      roomDoc.wildRoster = [
        makeMon({
          instanceId: 'boss-1',
          isWild: true,
          currentHp: 150,
          currentWill: 25,
          iceFaceHp: Number.NaN,
        }),
      ];

      const healed = normalizeRoomDocument(roomDoc);
      const aliceMon = healed.players.plr_alice.team[0];
      const bossMon = healed.wildRoster[0];

      assertFiniteNonNegativeVitals(aliceMon);
      expect(aliceMon.currentHp).toBe(0);
      expect(aliceMon.currentWill).toBe(0);
      expect(aliceMon.substituteHp).toBe(0);
      expect(aliceMon.trappedRounds).toBe(0);

      assertFiniteNonNegativeVitals(bossMon);
      expect(bossMon.currentHp).toBe(150);
      expect(bossMon.currentWill).toBe(25);
      expect(bossMon.iceFaceHp).toBe(0);
    });
  });

  describe('Shared vitals clamping helpers (resolvePokemonMaxHpBound, resolvePokemonMaxWillBound, clampPokemonCombatVitals)', () => {
    it('clamps over-max, negative, NaN, and Infinity combat vitals against derived bounds and previous state', () => {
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
        currentHp: 6,
        currentWill: 4,
      });

      const maxHp = resolvePokemonMaxHpBound(prev, prev);
      const maxWill = resolvePokemonMaxWillBound(prev, prev);
      expect(maxHp).toBe(14);
      expect(maxWill).toBe(5);

      const overMax = clampPokemonCombatVitals(prev, {
        ...prev,
        currentHp: 999,
        currentWill: 888,
      });
      expect(overMax.currentHp).toBe(maxHp);
      expect(overMax.currentWill).toBe(maxWill);

      const negative = clampPokemonCombatVitals(prev, {
        ...prev,
        currentHp: -12,
        currentWill: -4,
      });
      expect(negative.currentHp).toBe(0);
      expect(negative.currentWill).toBe(0);

      for (const nonFinite of [
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
      ]) {
        const res = clampPokemonCombatVitals(prev, {
          ...prev,
          currentHp: nonFinite,
          currentWill: nonFinite,
          substituteHp: nonFinite,
        });
        expect(res.currentHp).toBe(6);
        expect(res.currentWill).toBe(4);
        expect(res.substituteHp).toBe(0);
      }
    });

    it('preserves existing boss prev.currentHp above derived max when taking combat damage', () => {
      const bossPrev = makeMon({
        instanceId: 'boss-wild',
        isWild: true,
        rank: 'starter',
        attributes: {
          strength: 2,
          dexterity: 2,
          vitality: 2,
          special: 2,
          insight: 2,
        },
        currentHp: 80,
        currentWill: 4,
      });
      const damaged = clampPokemonCombatVitals(bossPrev, {
        ...bossPrev,
        currentHp: 72,
      });
      expect(damaged.currentHp).toBe(72);
    });
  });

  describe('Combat validation boundary (restrictToBattleSafePokemonFields & sanitizePlayerCombatPokemon)', () => {
    it('clamps non-owned active combatant vitals and sanitizes combat counters', () => {
      const prevFoe = makeMon({
        instanceId: 'wild-zubat',
        isWild: true,
        rank: 'starter',
        attributes: {
          strength: 2,
          dexterity: 2,
          vitality: 2,
          special: 2,
          insight: 2,
        },
        currentHp: 5,
        currentWill: 3,
      });
      const maxHp = resolvePokemonMaxHpBound(prevFoe, prevFoe);
      const maxWill = resolvePokemonMaxWillBound(prevFoe, prevFoe);

      const overMaxRes = restrictToBattleSafePokemonFields(prevFoe, {
        ...prevFoe,
        currentHp: 999,
        currentWill: 999,
        substituteHp: Number.NaN,
        iceFaceHp: Number.POSITIVE_INFINITY,
        trappedRounds: -3,
        tauntedRounds: Number.NEGATIVE_INFINITY,
        encoreRounds: -1,
        perishSongRounds: Number.NaN,
        leftoversHealedTotal: -4,
        battleHpHealedThisRound: Number.POSITIVE_INFINITY,
        lethalDamage: -2,
      });
      assertFiniteNonNegativeVitals(overMaxRes);
      expect(overMaxRes.currentHp).toBe(maxHp);
      expect(overMaxRes.currentWill).toBe(maxWill);
      expect(overMaxRes.substituteHp).toBe(0);
      expect(overMaxRes.iceFaceHp).toBe(0);
      expect(overMaxRes.trappedRounds).toBe(0);
      expect(overMaxRes.tauntedRounds).toBe(0);
      expect(overMaxRes.encoreRounds).toBe(0);
      expect(overMaxRes.perishSongRounds).toBe(0);
      expect(overMaxRes.leftoversHealedTotal).toBe(0);
      expect(overMaxRes.battleHpHealedThisRound).toBe(0);
      expect(overMaxRes.lethalDamage).toBe(0);

      const nanRes = restrictToBattleSafePokemonFields(prevFoe, {
        ...prevFoe,
        currentHp: Number.NaN,
        currentWill: Number.NEGATIVE_INFINITY,
      });
      expect(nanRes.currentHp).toBe(5);
      expect(nanRes.currentWill).toBe(3);
    });

    it('clamps BOTH owned and non-owned player combatants in sanitizePlayerCombatPokemon', () => {
      const roomDoc = makeTestRoomDoc();
      const ownMon = roomDoc.players.plr_alice.team[0];
      const foeMon = makeMon({
        instanceId: 'wild-foe',
        isWild: true,
        currentHp: 5,
        currentWill: 4,
      });
      roomDoc.wildRoster = [foeMon];
      roomDoc.arena.battleStatus = 'active';
      roomDoc.arena.attackerId = `plr_alice:${ownMon.instanceId}`;
      roomDoc.arena.defenderId = `wild:${foeMon.instanceId}`;

      const ctx = {
        roomDoc,
        playerId: 'plr_alice',
        role: 'player' as const,
      };

      const ownOverMax = sanitizePlayerCombatPokemon(
        ctx,
        {
          ...ownMon,
          currentHp: 500,
          currentWill: 500,
          substituteHp: Number.NaN,
        },
        `plr_alice:${ownMon.instanceId}`,
      );
      expect(ownOverMax.ok).toBe(true);
      if (ownOverMax.ok) {
        assertFiniteNonNegativeVitals(ownOverMax.pokemon);
        expect(ownOverMax.pokemon.currentHp).toBe(
          resolvePokemonMaxHpBound(ownMon, ownMon),
        );
        expect(ownOverMax.pokemon.currentWill).toBe(
          resolvePokemonMaxWillBound(ownMon, ownMon),
        );
        expect(ownOverMax.pokemon.substituteHp).toBe(0);
      }

      const ownNegativeAndNan = sanitizePlayerCombatPokemon(
        ctx,
        {
          ...ownMon,
          currentHp: -10,
          currentWill: Number.NaN,
        },
        `plr_alice:${ownMon.instanceId}`,
      );
      expect(ownNegativeAndNan.ok).toBe(true);
      if (ownNegativeAndNan.ok) {
        expect(ownNegativeAndNan.pokemon.currentHp).toBe(0);
        expect(ownNegativeAndNan.pokemon.currentWill).toBe(ownMon.currentWill);
      }

      const foeCorrupt = sanitizePlayerCombatPokemon(
        ctx,
        {
          ...foeMon,
          currentHp: Number.POSITIVE_INFINITY,
          currentWill: -9,
        },
        `wild:${foeMon.instanceId}`,
      );
      expect(foeCorrupt.ok).toBe(true);
      if (foeCorrupt.ok) {
        expect(foeCorrupt.pokemon.currentHp).toBe(foeMon.currentHp);
        expect(foeCorrupt.pokemon.currentWill).toBe(0);
      }
    });
  });

  describe('Combat write paths (syncPokemonsAcrossRoomDoc & all 4 combat transactions)', () => {
    it('syncPokemonsAcrossRoomDoc clamps team, wildRoster, and npcRoster vitals against previous state', () => {
      const roomDoc = makeTestRoomDoc();
      const playerMon = roomDoc.players.plr_alice.team[0];
      const wildMon = makeMon({
        instanceId: 'w-1',
        isWild: true,
        currentHp: 5,
        currentWill: 4,
      });
      roomDoc.wildRoster = [wildMon];
      roomDoc.npcRoster = [makeTestNpcTrainer('npc-1', 'Rival', [{ ...wildMon }])];

      const synced = syncPokemonsAcrossRoomDoc(
        roomDoc,
        [
          {
            ownerKind: 'player',
            playerId: 'plr_alice',
            pokemon: {
              ...playerMon,
              currentHp: Number.NaN,
              currentWill: -4,
              substituteHp: Number.POSITIVE_INFINITY,
            },
          },
          {
            ownerKind: 'wild_or_npc',
            pokemon: {
              ...wildMon,
              currentHp: 999,
              currentWill: Number.NEGATIVE_INFINITY,
              trappedRounds: -2,
            },
          },
        ],
        'patch-sync-1',
        123456,
      );

      const nextPlayerMon = synced.players.plr_alice.team[0];
      expect(nextPlayerMon.currentHp).toBe(playerMon.currentHp);
      expect(nextPlayerMon.currentWill).toBe(0);
      expect(nextPlayerMon.substituteHp).toBe(0);

      const nextWildMon = synced.wildRoster[0];
      expect(nextWildMon.currentHp).toBe(
        resolvePokemonMaxHpBound(wildMon, wildMon),
      );
      expect(nextWildMon.currentWill).toBe(wildMon.currentWill);
      expect(nextWildMon.trappedRounds).toBe(0);

      const nextNpcMon = synced.npcRoster[0].team[0];
      expect(nextNpcMon.currentHp).toBe(
        resolvePokemonMaxHpBound(wildMon, wildMon),
      );
      expect(nextNpcMon.currentWill).toBe(wildMon.currentWill);
    });

    it('commitRoomCombatHitResolutionTransaction clamps corrupt vitals before writing to Firestore', async () => {
      const roomDoc = makeTestRoomDoc();
      const atk = roomDoc.players.plr_alice.team[0];
      const def = makeMon({
        instanceId: 'wild-target',
        isWild: true,
        currentHp: 6,
        currentWill: 4,
      });
      roomDoc.wildRoster = [def];
      roomDoc.arena.battleStatus = 'active';
      roomDoc.arena.attackerId = `plr_alice:${atk.instanceId}`;
      roomDoc.arena.defenderId = `wild:${def.instanceId}`;

      const { txUpdate } = setupTransactionDoc(
        firestoreMocks.runTransaction,
        roomDoc,
      );

      await commitRoomCombatHitResolutionTransaction('ROOM-1', {
        attackerPokemon: {
          ...atk,
          currentHp: Number.NaN,
          currentWill: -3,
        },
        defenderPokemon: {
          ...def,
          currentHp: -10,
          currentWill: 999,
          substituteHp: Number.POSITIVE_INFINITY,
        },
      });

      const mergedUpdate = mergeTxUpdates(txUpdate);
      const writtenTeam = mergedUpdate[
        'players.plr_alice.team'
      ] as PokemonInstance[];
      const writtenWild = mergedUpdate.wildRoster as PokemonInstance[];
      expect(writtenTeam[0].currentHp).toBe(atk.currentHp);
      expect(writtenTeam[0].currentWill).toBe(0);
      expect(writtenWild[0].currentHp).toBe(0);
      expect(writtenWild[0].currentWill).toBe(
        resolvePokemonMaxWillBound(def, def),
      );
      expect(writtenWild[0].substituteHp).toBe(0);
    });

    it('commitRoomCombatantSwitchTransaction clamps corrupt outgoing/incoming vitals', async () => {
      const roomDoc = makeTestRoomDoc();
      const monA = roomDoc.players.plr_alice.team[0];
      const monB = makeMon({
        instanceId: 'mon-b',
        nickname: 'Charmander',
        currentHp: 6,
        currentWill: 4,
      });
      roomDoc.players.plr_alice.team = [monA, monB];
      roomDoc.arena.battleStatus = 'active';
      roomDoc.arena.attackerId = `plr_alice:${monA.instanceId}`;

      const { txUpdate } = setupTransactionDoc(
        firestoreMocks.runTransaction,
        roomDoc,
      );

      await commitRoomCombatantSwitchTransaction('ROOM-1', {
        side: 'attacker',
        nextRefId: `plr_alice:${monB.instanceId}`,
        outgoingRefId: `plr_alice:${monA.instanceId}`,
        updatedOutgoingPokemon: {
          ...monA,
          currentHp: Number.NEGATIVE_INFINITY,
          currentWill: Number.NaN,
        },
        updatedIncomingPokemon: {
          ...monB,
          currentHp: 500,
          currentWill: -4,
        },
      });

      const mergedUpdate = mergeTxUpdates(txUpdate);
      const writtenTeam = mergedUpdate[
        'players.plr_alice.team'
      ] as PokemonInstance[];
      assertFiniteNonNegativeVitals(writtenTeam[0]);
      assertFiniteNonNegativeVitals(writtenTeam[1]);
      expect(writtenTeam[0].currentHp).toBeLessThanOrEqual(
        resolvePokemonMaxHpBound(monA, monA),
      );
      expect(writtenTeam[0].currentWill).toBeLessThanOrEqual(
        resolvePokemonMaxWillBound(monA, monA),
      );
      expect(writtenTeam[1].currentHp).toBe(
        resolvePokemonMaxHpBound(monB, monB),
      );
      expect(writtenTeam[1].currentWill).toBe(0);
    });

    it('commitRoomMultiTargetCombatHitTransaction clamps corrupt attacker and target vitals', async () => {
      const roomDoc = makeTestRoomDoc();
      const atk = roomDoc.players.plr_alice.team[0];
      const target1 = makeMon({
        instanceId: 'wild-t1',
        isWild: true,
        currentHp: 6,
        currentWill: 4,
      });
      roomDoc.wildRoster = [target1];
      roomDoc.arena.battleStatus = 'active';
      roomDoc.arena.attackerId = `plr_alice:${atk.instanceId}`;
      roomDoc.arena.defenderId = `wild:${target1.instanceId}`;

      const { txUpdate } = setupTransactionDoc(
        firestoreMocks.runTransaction,
        roomDoc,
      );

      await commitRoomMultiTargetCombatHitTransaction('ROOM-1', {
        attackerRefId: `plr_alice:${atk.instanceId}`,
        updatedAttacker: {
          ...atk,
          currentHp: 999,
          currentWill: Number.NaN,
        },
        targetResolutions: [
          {
            targetRefId: `wild:${target1.instanceId}`,
            damageDealt: 2,
            koTriggered: false,
            updatedPokemon: {
              ...target1,
              currentHp: -20,
              currentWill: Number.POSITIVE_INFINITY,
            },
          },
        ],
        logEntries: [],
      });

      const mergedUpdate = mergeTxUpdates(txUpdate);
      const writtenTeam = mergedUpdate[
        'players.plr_alice.team'
      ] as PokemonInstance[];
      const writtenWild = mergedUpdate.wildRoster as PokemonInstance[];
      assertFiniteNonNegativeVitals(writtenTeam[0]);
      assertFiniteNonNegativeVitals(writtenWild[0]);
      expect(writtenTeam[0].currentHp).toBe(
        resolvePokemonMaxHpBound(atk, atk),
      );
      expect(writtenTeam[0].currentWill).toBeLessThanOrEqual(
        resolvePokemonMaxWillBound(atk, atk),
      );
      expect(writtenWild[0].currentHp).toBe(0);
      expect(writtenWild[0].currentWill).toBeLessThanOrEqual(
        resolvePokemonMaxWillBound(target1, target1),
      );
    });

    it('deployRoomMultiKoReplacementsTransaction clamps corrupt replacement vitals', async () => {
      const roomDoc = makeTestRoomDoc();
      const monA = roomDoc.players.plr_alice.team[0];
      const monB = makeMon({
        instanceId: 'mon-sub',
        nickname: 'Squirtle',
        currentHp: 6,
        currentWill: 4,
      });
      roomDoc.players.plr_alice.team = [monA, monB];
      roomDoc.arena.battleStatus = 'active';
      roomDoc.arena.attackerId = `plr_alice:${monA.instanceId}`;

      const { txUpdate } = setupTransactionDoc(
        firestoreMocks.runTransaction,
        roomDoc,
      );

      await deployRoomMultiKoReplacementsTransaction('ROOM-1', {
        replacements: [
          {
            replacedRefId: `plr_alice:${monA.instanceId}`,
            side: 'ally',
            replacementRefId: `plr_alice:${monB.instanceId}`,
            replacementDisplayName: monB.nickname,
            replacementBaseInitiative: 2,
            outgoingPokemon: {
              ...monA,
              currentHp: -5,
              currentWill: Number.NaN,
            },
            updatedReplacementPokemon: {
              ...monB,
              currentHp: Number.POSITIVE_INFINITY,
              currentWill: 999,
            },
          },
        ],
      });

      const mergedUpdate = mergeTxUpdates(txUpdate);
      const writtenTeam = mergedUpdate[
        'players.plr_alice.team'
      ] as PokemonInstance[];
      assertFiniteNonNegativeVitals(writtenTeam[0]);
      assertFiniteNonNegativeVitals(writtenTeam[1]);
      expect(writtenTeam[0].currentHp).toBe(0);
      expect(writtenTeam[1].currentWill).toBe(
        resolvePokemonMaxWillBound(monB, monB),
      );
    });
  });

  describe('Master direct edit (applyMasterUpdatePlayerPokemonInRoomDoc)', () => {
    it('replaces NaN, Infinity, -Infinity, and negative direct patches with safe finite values', () => {
      const roomDoc = makeTestRoomDoc();
      const mon = roomDoc.players.plr_alice.team[0];

      const nanRes = applyMasterUpdatePlayerPokemonInRoomDoc(
        roomDoc,
        'plr_alice',
        mon.instanceId,
        {
          currentHp: Number.NaN,
          currentWill: Number.POSITIVE_INFINITY,
          trainingPoints: Number.NEGATIVE_INFINITY,
          substituteHp: Number.NaN,
        },
        'team',
      );
      expect(nanRes.ok).toBe(true);
      expect(nanRes.updatedPokemon).toBeDefined();
      if (nanRes.updatedPokemon) {
        assertFiniteNonNegativeVitals(nanRes.updatedPokemon);
        expect(nanRes.updatedPokemon.currentHp).toBe(mon.currentHp);
        expect(nanRes.updatedPokemon.currentWill).toBe(mon.currentWill);
        expect(nanRes.updatedPokemon.trainingPoints).toBe(mon.trainingPoints);
        expect(nanRes.updatedPokemon.substituteHp).toBe(0);
      }

      const negRes = applyMasterUpdatePlayerPokemonInRoomDoc(
        roomDoc,
        'plr_alice',
        mon.instanceId,
        {
          currentHp: -10,
          currentWill: -4,
          trainingPoints: -99,
          happiness: -2,
          loyalty: -1,
        },
        'team',
      );
      expect(negRes.ok).toBe(true);
      expect(negRes.updatedPokemon?.currentHp).toBe(0);
      expect(negRes.updatedPokemon?.currentWill).toBe(0);
      expect(negRes.updatedPokemon?.trainingPoints).toBe(0);
      expect(negRes.updatedPokemon?.happiness).toBe(0);
      expect(negRes.updatedPokemon?.loyalty).toBe(0);
    });

    it('preserves finite non-negative Master overrides above derived max HP/Will and keeps atomicOps caps intact', () => {
      const roomDoc = makeTestRoomDoc();
      const mon = roomDoc.players.plr_alice.team[0];

      const overrideRes = applyMasterUpdatePlayerPokemonInRoomDoc(
        roomDoc,
        'plr_alice',
        mon.instanceId,
        {
          currentHp: 150,
          currentWill: 30,
          trainingPoints: 99,
        },
        'team',
      );
      expect(overrideRes.ok).toBe(true);
      expect(overrideRes.updatedPokemon?.currentHp).toBe(150);
      expect(overrideRes.updatedPokemon?.currentWill).toBe(30);
      expect(overrideRes.updatedPokemon?.trainingPoints).toBe(99);

      const atomicRes = applyMasterUpdatePlayerPokemonInRoomDoc(
        roomDoc,
        'plr_alice',
        mon.instanceId,
        {
          atomicOps: {
            hpDelta: 50,
            maxHp: 10,
            willDelta: 20,
            maxWill: 6,
            tpDelta: -100,
          },
        },
        'team',
      );
      expect(atomicRes.ok).toBe(true);
      expect(atomicRes.updatedPokemon?.currentHp).toBe(10);
      expect(atomicRes.updatedPokemon?.currentWill).toBe(6);
      expect(atomicRes.updatedPokemon?.trainingPoints).toBe(0);
    });
  });

  describe('PC Box updates (updatePokemonInPcBox & applyUpdatePcBoxPokemonInRoomDoc)', () => {
    it('normalizes NaN, Infinity, -Infinity, and negative vitals in updatePokemonInPcBox', () => {
      const boxMon = makeMon({
        instanceId: 'box-1',
        currentHp: 6,
        currentWill: 4,
      });

      const viaPatch = updatePokemonInPcBox([boxMon], 'box-1', {
        currentHp: Number.NaN,
        currentWill: Number.POSITIVE_INFINITY,
        trainingPoints: -5,
        substituteHp: Number.NEGATIVE_INFINITY,
      });
      assertFiniteNonNegativeVitals(viaPatch[0]);
      expect(viaPatch[0].currentHp).toBe(0);
      expect(viaPatch[0].currentWill).toBe(0);
      expect(viaPatch[0].trainingPoints).toBe(0);
      expect(viaPatch[0].substituteHp).toBe(0);

      const viaFn = updatePokemonInPcBox([boxMon], 'box-1', (prev) => ({
        ...prev,
        currentHp: -10,
        currentWill: Number.NaN,
        rareCandyUsedCount: -2,
      }));
      assertFiniteNonNegativeVitals(viaFn[0]);
      expect(viaFn[0].currentHp).toBe(0);
      expect(viaFn[0].currentWill).toBe(0);
      expect(viaFn[0].rareCandyUsedCount).toBe(0);
    });

    it('applyUpdatePcBoxPokemonInRoomDoc never persists invalid vitals into firestoreFields', () => {
      const roomDoc: RoomDocument = makeTestRoomDoc();
      const boxMon = makeMon({
        instanceId: 'box-2',
        currentHp: 6,
        currentWill: 4,
      });
      roomDoc.players.plr_alice.pcBox = [boxMon];

      const res = applyUpdatePcBoxPokemonInRoomDoc(
        roomDoc,
        'plr_alice',
        'box-2',
        {
          currentHp: Number.NEGATIVE_INFINITY,
          currentWill: -8,
          lethalDamage: Number.NaN,
        },
      );
      expect(res.ok).toBe(true);
      const writtenPcBox = res.firestoreFields?.[
        'players.plr_alice.pcBox'
      ] as PokemonInstance[];
      expect(writtenPcBox).toHaveLength(1);
      assertFiniteNonNegativeVitals(writtenPcBox[0]);
      expect(writtenPcBox[0].currentHp).toBe(0);
      expect(writtenPcBox[0].currentWill).toBe(0);
      expect(writtenPcBox[0].lethalDamage).toBe(0);
    });
  });

  describe('Player sync sanitization (buildPlayerSyncSubcollectionFields, buildPlayerSyncFirestoreFields, syncPlayerEntry)', () => {
    it('normalizes team, pcBox, and numeric player fields in sync payloads and skips no-op diffs', () => {
      const corruptEntry: RoomPlayerEntry = {
        playerId: 'plr_alice',
        trainerName: 'Alice',
        trainerRank: 'starter',
        role: 'player',
        team: [
          makeMon({
            instanceId: 'team-1',
            currentHp: Number.NaN,
            currentWill: -4,
            trappedRounds: Number.POSITIVE_INFINITY,
          }),
        ],
        pcBox: [
          makeMon({
            instanceId: 'pc-1',
            currentHp: Number.NEGATIVE_INFINITY,
            currentWill: Number.NaN,
          }),
        ],
        money: -500,
        megaCharges: Number.POSITIVE_INFINITY,
        badges: Number.NaN,
        inventory: {
          potion: 3,
          badNan: Number.NaN,
          badNeg: -2,
        },
        joinedAt: 1000,
        updatedAt: 2000,
        lastPatchId: 'patch-sync-corrupt',
      };

      const subFields = buildPlayerSyncSubcollectionFields(corruptEntry);
      const subTeam = subFields.team as PokemonInstance[];
      const subPcBox = subFields.pcBox as PokemonInstance[];
      assertFiniteNonNegativeVitals(subTeam[0]);
      assertFiniteNonNegativeVitals(subPcBox[0]);
      expect(subTeam[0].currentHp).toBe(0);
      expect(subTeam[0].currentWill).toBe(0);
      expect(subTeam[0].trappedRounds).toBe(0);
      expect(subPcBox[0].currentHp).toBe(0);
      expect(subPcBox[0].currentWill).toBe(0);
      expect(subFields.money).toBe(0);
      expect(subFields.megaCharges).toBeUndefined();
      expect(subFields.badges).toBe(0);
      expect(subFields.inventory).toEqual({ potion: 3, badNeg: 0 });

      const rootFields = buildPlayerSyncFirestoreFields(corruptEntry, 3000);
      const rootTeam = rootFields[
        'players.plr_alice.team'
      ] as PokemonInstance[];
      assertFiniteNonNegativeVitals(rootTeam[0]);
      expect(rootFields['players.plr_alice.money']).toBe(0);
      expect(rootFields['players.plr_alice.megaCharges']).toBeUndefined();
      expect(rootFields['players.plr_alice.badges']).toBe(0);

      const cleanEntry: RoomPlayerEntry = {
        playerId: 'plr_alice',
        trainerName: 'Alice',
        trainerRank: 'starter',
        role: 'player',
        team: [makeMon({ instanceId: 'team-1' })],
        joinedAt: 1000,
        updatedAt: 2000,
        lastPatchId: 'patch-1',
      };
      expect(buildPlayerSyncSubcollectionFields(cleanEntry, cleanEntry)).toEqual(
        {},
      );
      expect(
        buildPlayerSyncFirestoreFields(cleanEntry, 3000, cleanEntry),
      ).toEqual({});
    });

    it('syncPlayerEntry writes sanitized team, pcBox, and numeric fields to Firestore via updateDoc', async () => {
      firestoreMocks.updateDoc.mockImplementation(async () => undefined);
      const corruptEntry: RoomPlayerEntry = {
        playerId: 'plr_alice',
        trainerName: 'Alice',
        trainerRank: 'starter',
        role: 'player',
        team: [
          makeMon({
            instanceId: 'team-1',
            currentHp: Number.POSITIVE_INFINITY,
            currentWill: -2,
          }),
        ],
        pcBox: [
          makeMon({
            instanceId: 'pc-1',
            currentHp: Number.NaN,
            currentWill: Number.NEGATIVE_INFINITY,
          }),
        ],
        money: Number.NaN,
        megaCharges: -3,
        joinedAt: 1000,
        updatedAt: 2500,
        lastPatchId: 'patch-update-doc',
      };

      await syncPlayerEntry('ROOM-1', corruptEntry);

      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
      const payload = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
        string,
        unknown
      >;
      const writtenTeam = payload.team as PokemonInstance[];
      const writtenPcBox = payload.pcBox as PokemonInstance[];
      assertFiniteNonNegativeVitals(writtenTeam[0]);
      assertFiniteNonNegativeVitals(writtenPcBox[0]);
      expect(writtenTeam[0].currentHp).toBe(0);
      expect(writtenTeam[0].currentWill).toBe(0);
      expect(writtenPcBox[0].currentHp).toBe(0);
      expect(writtenPcBox[0].currentWill).toBe(0);
      expect(payload.money).toBeUndefined();
      expect(payload.megaCharges).toBe(0);
    });
  });
});
