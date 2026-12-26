import { describe, expect, it } from 'vitest';
import itemsData from '../../../public/data/items.json';
import movesData from '../../../public/data/moves.json';
import pokedexData from '../../../public/data/pokedex.json';
import {
  calculateDerivedStats,
  createPokemonFromSpecies,
  getInventoryCount,
  normalizeTrainer,
} from '../index';
import {
  formatItemStockLabel,
  getOpenPotionUnits,
  hasUsableItemStock,
  sanitizeOpenPotionUnits,
} from '../items';
import {
  createEmptyArenaState,
  normalizeRoomPlayerEntry,
} from '../../services/roomHelpers/normalize';
import { applyBagItemInRoomDoc } from '../../services/roomHelpers/progression';
import {
  buildSyntheticTrainerFromRoomPlayer,
  createEmptyLiveBattle,
  type RoomDocument,
  type RoomPlayerEntry,
} from '../../services/roomHelpers/shared';
import type { ItemData, MoveData, PokemonSpecies } from '../../types';

const speciesMap = Object.fromEntries(
  (pokedexData as PokemonSpecies[]).map((s) => [s.id, s]),
);
const movesMap = Object.fromEntries(
  (movesData as MoveData[]).map((m) => [m.id, m]),
);
const itemsMap = Object.fromEntries(
  (itemsData as ItemData[]).map((i) => [i.id, i]),
);

describe('multi-dose potion openPotionUnits sanitization, availability helpers, and room helpers', () => {
  it('sanitizes openPotionUnits in normalizeTrainer and omits the field when empty or absent', () => {
    const legacy = normalizeTrainer({ name: 'Rosso', inventory: { pozione: 2 } });
    expect('openPotionUnits' in legacy).toBe(false);
    expect(legacy.openPotionUnits).toBeUndefined();

    const valid = normalizeTrainer({
      name: 'Blu',
      inventory: { superpozione: 0 },
      openPotionUnits: {
        superpozione: 2,
        iperpozione: 0,
        negative: -3,
        fractional: 1.5,
        nanVal: Number.NaN,
        infVal: Number.POSITIVE_INFINITY,
        '   ': 2,
      },
    });
    expect(valid.openPotionUnits).toEqual({ superpozione: 2 });

    const allInvalid = normalizeTrainer({
      name: 'Verde',
      openPotionUnits: { superpozione: 0, iperpozione: -1 },
    });
    expect('openPotionUnits' in allInvalid).toBe(false);
    expect(allInvalid.openPotionUnits).toBeUndefined();
  });

  it('treats open multi-dose bottles as usable stock even when closed inventory is 0', () => {
    const trainer = normalizeTrainer({
      inventory: { superpozione: 0, iperpozione: 1, pozione: 0, antidoto: 0 },
      openPotionUnits: { superpozione: 2, iperpozione: 11, pozione: 1, antidoto: 2 },
    });

    expect(getOpenPotionUnits(trainer, 'pozione')).toBe(1);
    expect(hasUsableItemStock(trainer, 'pozione')).toBe(true);
    expect(formatItemStockLabel(trainer, 'pozione')).toBe('1/2u aperta');

    expect(getOpenPotionUnits(trainer, 'superpozione')).toBe(2);
    expect(hasUsableItemStock(trainer, 'superpozione')).toBe(true);
    expect(formatItemStockLabel(trainer, 'superpozione')).toBe('2/4u aperta');

    expect(getOpenPotionUnits(trainer, 'iperpozione')).toBe(11);
    expect(hasUsableItemStock(trainer, 'iperpozione')).toBe(true);
    expect(formatItemStockLabel(trainer, 'iperpozione')).toBe('×1 • 11/14u');

    // Non-multi-dose items ignore openPotionUnits
    expect(getOpenPotionUnits(trainer, 'antidoto')).toBe(0);
    expect(hasUsableItemStock(trainer, 'antidoto')).toBe(false);
    expect(formatItemStockLabel(trainer, 'antidoto')).toBe('×0');

    expect(sanitizeOpenPotionUnits(null)).toBeUndefined();
    expect(sanitizeOpenPotionUnits([1, 2])).toBeUndefined();
  });

  it('preserves openPotionUnits in normalizeRoomPlayerEntry and buildSyntheticTrainerFromRoomPlayer', () => {
    const legacyEntry = normalizeRoomPlayerEntry({
      playerId: 'p1',
      trainerName: 'Ash',
      trainerRank: 'rookie',
      role: 'player',
      team: [],
      inventory: { superpozione: 1 },
    });
    expect('openPotionUnits' in legacyEntry).toBe(false);
    expect(buildSyntheticTrainerFromRoomPlayer(legacyEntry).openPotionUnits).toBeUndefined();

    const richEntry = normalizeRoomPlayerEntry({
      playerId: 'p2',
      trainerName: 'Misty',
      trainerRank: 'standard',
      role: 'player',
      team: [],
      inventory: { superpozione: 0 },
      openPotionUnits: { superpozione: 2, iperpozione: 0 },
    });
    expect(richEntry.openPotionUnits).toEqual({ superpozione: 2 });

    const synthetic = buildSyntheticTrainerFromRoomPlayer(richEntry);
    expect(synthetic.openPotionUnits).toEqual({ superpozione: 2 });
    expect(hasUsableItemStock(synthetic, 'superpozione')).toBe(true);
  });

  it('persists and clears openPotionUnits through applyBagItemInRoomDoc', () => {
    const sp = speciesMap.snorlax ?? speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const mon = createPokemonFromSpecies(sp, 'ace', movesMap);
    const derived = calculateDerivedStats(mon, sp, 'videogame');
    expect(derived.maxHp).toBeGreaterThanOrEqual(8);

    const player: RoomPlayerEntry = {
      playerId: 'p1',
      trainerName: 'Brock',
      trainerRank: 'ace',
      role: 'player',
      team: [{ ...mon, currentHp: derived.maxHp - 2 }],
      inventory: { superpozione: 1 },
      joinedAt: 100,
      updatedAt: 100,
      lastPatchId: 'init',
    };

    const roomDoc: RoomDocument = {
      roomCode: 'TEST01',
      hostId: 'master-1',
      defenseMode: 'videogame',
      weather: 'none',
      createdAt: 100,
      updatedAt: 100,
      players: { p1: player },
      wildRoster: [],
      npcRoster: [],
      arena: createEmptyArenaState(),
      liveBattle: createEmptyLiveBattle(),
    };

    // 1st use: heals 2 HP out of 4u Superpozione -> 0 closed, 2 open units persisted
    const first = applyBagItemInRoomDoc(
      roomDoc,
      {
        actorPlayerId: 'p1',
        targetRefId: mon.instanceId,
        targetSpecies: sp,
        item: itemsMap.superpozione,
        defenseMode: 'videogame',
        inBattle: false,
        consumeFromBag: true,
      },
      'patch-1',
      200,
    );
    expect(first.ok).toBe(true);
    expect(first.updatedInventory?.superpozione).toBeUndefined();
    expect(first.firestoreFields?.['players.p1.openPotionUnits']).toEqual({
      superpozione: 2,
    });

    // 2nd use: consumes remaining 2 open units with 0 closed bottles -> clears openPotionUnits with {}
    const secondDoc: RoomDocument = {
      ...roomDoc,
      players: {
        p1: {
          ...player,
          team: [{ ...mon, currentHp: derived.maxHp - 2 }],
          inventory: first.updatedInventory ?? {},
          openPotionUnits: { superpozione: 2 },
        },
      },
    };
    const second = applyBagItemInRoomDoc(
      secondDoc,
      {
        actorPlayerId: 'p1',
        targetRefId: mon.instanceId,
        targetSpecies: sp,
        item: itemsMap.superpozione,
        defenseMode: 'videogame',
        inBattle: false,
        consumeFromBag: true,
      },
      'patch-2',
      300,
    );
    expect(second.ok).toBe(true);
    expect(getInventoryCount(normalizeTrainer({ inventory: second.updatedInventory }), 'superpozione')).toBe(0);
    expect(second.firestoreFields?.['players.p1.openPotionUnits']).toEqual({});

    // Normalizing the cleared room player entry removes empty openPotionUnits cleanly
    const normalizedAfterClear = normalizeRoomPlayerEntry({
      ...secondDoc.players.p1,
      openPotionUnits: second.firestoreFields?.['players.p1.openPotionUnits'] as Record<string, number>,
    });
    expect(normalizedAfterClear.openPotionUnits).toBeUndefined();
  });
});
