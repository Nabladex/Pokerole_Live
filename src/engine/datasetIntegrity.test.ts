import { describe, expect, it } from 'vitest';
import itemsJson from '../../public/data/items.json';
import movesJson from '../../public/data/moves.json';
import type { ItemData, MoveData } from '../types';
import {
  SAFETY_GOGGLES_LEGACY_ALIASES,
  SAFETY_GOGGLES_SLUGS,
  isImmuneToPowderMove,
} from './abilities';
import {
  CHOICE_ITEM_IDS,
  CHOICE_ITEM_LEGACY_ALIASES,
  HELD_ITEM_EFFECTS,
  HELD_ITEM_LEGACY_ALIASES,
  getHeldItemBattleMetadata,
  getHeldItemEffect,
} from './heldItems';
import {
  BATTLE_HEAL_CAP_EXEMPT_IDS,
  BATTLE_HEAL_CAP_EXEMPT_LEGACY_ALIASES,
  NEXT_DAY_HEAL_LOCK_IDS,
} from './items';
import {
  BULLET_FALLBACK_IDS,
  MOVE_FORMULA_CANONICAL_IDS,
  PUNCH_FALLBACK_IDS,
  SOUND_FALLBACK_IDS,
  WIND_FALLBACK_ALIAS_IDS,
  WIND_FALLBACK_IDS,
  getEffectiveMoveFlags,
  getMoveFormulaSpec,
} from './moveFormulas';

const canonicalMoves = movesJson as MoveData[];
const canonicalItems = itemsJson as ItemData[];

const moveIdSet = new Set(canonicalMoves.map((move) => move.id));
const itemIdSet = new Set(canonicalItems.map((item) => item.id));

/**
 * Exhaustive key registry for `ItemData` (`src/types/data.ts`).
 * TypeScript enforces that every key of `ItemData` is present here, and the
 * test below enforces that every key present in `public/data/items.json` is
 * declared on `ItemData`.
 */
const DECLARED_ITEM_DATA_KEYS: Record<keyof ItemData, true> = {
  id: true,
  nameIt: true,
  category: true,
  price: true,
  rarity: true,
  descriptionIt: true,
  effectIt: true,
  healHp: true,
  healFull: true,
  revive: true,
  curesStatuses: true,
  curesLethal: true,
  happinessDelta: true,
  inBattleUsable: true,
  ballId: true,
  teachMoveId: true,
  heldEffect: true,
  isKeyItem: true,
  unlocksTransformation: true,
  grantsGigamax: true,
  zCrystalType: true,
  isMegaStone: true,
  isTeraCrystal: true,
  megaSpeciesId: true,
  isEvolutionStone: true,
  evolutionType: true,
  weatherRock: true,
  weatherRockBonusRounds: true,
  isHeldUsable: true,
  autoConsumeInBattle: true,
  autoTriggerCondition: true,
  vitaminAttribute: true,
  isRareCandy: true,
  tradeEvolutionItem: true,
  isSingleUse: true,
};

function findMissingIds(
  candidates: ReadonlySet<string>,
  validIds: ReadonlySet<string>,
): string[] {
  return [...candidates].filter((id) => !validIds.has(id)).sort();
}

describe('Dataset integrity — engine canonical slugs vs public/data/*.json', () => {
  it('resolves every canonical move slug in fallback and formula sets against public/data/moves.json', () => {
    expect(findMissingIds(SOUND_FALLBACK_IDS, moveIdSet)).toEqual([]);
    expect(findMissingIds(PUNCH_FALLBACK_IDS, moveIdSet)).toEqual([]);
    expect(findMissingIds(BULLET_FALLBACK_IDS, moveIdSet)).toEqual([]);
    expect(findMissingIds(WIND_FALLBACK_IDS, moveIdSet)).toEqual([]);
    expect(findMissingIds(MOVE_FORMULA_CANONICAL_IDS, moveIdSet)).toEqual([]);
  });

  it('covers all 33 isSound moves from public/data/moves.json in SOUND_FALLBACK_IDS', () => {
    const datasetSoundIds = canonicalMoves
      .filter((move) => move.isSound)
      .map((move) => move.id)
      .sort();

    expect(datasetSoundIds.length).toBe(33);
    expect([...SOUND_FALLBACK_IDS].sort()).toEqual(datasetSoundIds);
  });

  it('covers all 19 isWind moves from public/data/moves.json in WIND_FALLBACK_IDS', () => {
    const datasetWindIds = canonicalMoves
      .filter((move) => move.isWind)
      .map((move) => move.id)
      .sort();

    expect(datasetWindIds.length).toBe(19);
    expect([...WIND_FALLBACK_IDS].sort()).toEqual(datasetWindIds);
  });

  it('covers all isPunch and isBullet moves from public/data/moves.json in fallback sets', () => {
    const datasetPunchIds = canonicalMoves
      .filter((move) => move.isPunch)
      .map((move) => move.id)
      .sort();
    const datasetBulletIds = canonicalMoves
      .filter((move) => move.isBullet)
      .map((move) => move.id)
      .sort();

    expect([...PUNCH_FALLBACK_IDS].sort()).toEqual(datasetPunchIds);
    expect([...BULLET_FALLBACK_IDS].sort()).toEqual(datasetBulletIds);
  });

  it('resolves every canonical item slug in engine lookup sets against public/data/items.json', () => {
    expect(findMissingIds(CHOICE_ITEM_IDS, itemIdSet)).toEqual([]);
    expect(findMissingIds(BATTLE_HEAL_CAP_EXEMPT_IDS, itemIdSet)).toEqual([]);
    expect(findMissingIds(NEXT_DAY_HEAL_LOCK_IDS, itemIdSet)).toEqual([]);
    expect(findMissingIds(SAFETY_GOGGLES_SLUGS, itemIdSet)).toEqual([]);

    const canonicalHeldItemIds = new Set(
      Object.keys(HELD_ITEM_EFFECTS).filter(
        (id) => !HELD_ITEM_LEGACY_ALIASES.has(id),
      ),
    );
    expect(findMissingIds(canonicalHeldItemIds, itemIdSet)).toEqual([]);

    const itemsById = new Map(canonicalItems.map((item) => [item.id, item]));
    for (const id of canonicalHeldItemIds) {
      expect(
        itemsById.get(id)?.heldEffect,
        `heldEffect mismatch for ${id}`,
      ).toEqual(HELD_ITEM_EFFECTS[id]);
    }
  });

  it('keeps legacy and English alias sets isolated from canonical sets while preserving backward compatibility', () => {
    // Disjointness from canonical sets
    expect(
      [...WIND_FALLBACK_ALIAS_IDS].filter((id) => WIND_FALLBACK_IDS.has(id)),
    ).toEqual([]);
    expect(
      [...CHOICE_ITEM_LEGACY_ALIASES].filter((id) => CHOICE_ITEM_IDS.has(id)),
    ).toEqual([]);
    expect(
      [...BATTLE_HEAL_CAP_EXEMPT_LEGACY_ALIASES].filter((id) =>
        BATTLE_HEAL_CAP_EXEMPT_IDS.has(id),
      ),
    ).toEqual([]);
    expect(
      [...SAFETY_GOGGLES_LEGACY_ALIASES].filter((id) =>
        SAFETY_GOGGLES_SLUGS.has(id),
      ),
    ).toEqual([]);
    expect(
      [...HELD_ITEM_LEGACY_ALIASES].filter((id) => itemIdSet.has(id)),
    ).toEqual([]);

    // Backward-compatible runtime matching
    for (const alias of HELD_ITEM_LEGACY_ALIASES) {
      expect(HELD_ITEM_EFFECTS[alias], `missing legacy alias ${alias}`).toBeDefined();
      expect(getHeldItemEffect(alias), `getHeldItemEffect(${alias})`).toBeDefined();
    }
    for (const alias of WIND_FALLBACK_ALIAS_IDS) {
      expect(getEffectiveMoveFlags({ id: alias }).isWind).toBe(true);
    }

    for (const alias of CHOICE_ITEM_LEGACY_ALIASES) {
      expect(getHeldItemBattleMetadata(alias).isChoiceItem).toBe(true);
    }

    for (const alias of SAFETY_GOGGLES_LEGACY_ALIASES) {
      expect(
        isImmuneToPowderMove(
          { abilityId: '', heldItem: alias },
          { types: ['Normal'] },
        ),
      ).toBe(true);
    }

    expect(getMoveFormulaSpec('elettrobolla')?.id).toBe('energisfera');
    expect(getMoveFormulaSpec('parassiseme')?.id).toBe('leech-seed');
    expect(BATTLE_HEAL_CAP_EXEMPT_LEGACY_ALIASES.has('cura-completa')).toBe(
      true,
    );
  });

  it('declares every key present in public/data/items.json on ItemData (including descriptionIt)', () => {
    const declaredKeys = new Set(Object.keys(DECLARED_ITEM_DATA_KEYS));
    const undeclaredKeys = new Set<string>();

    for (const rawItem of itemsJson as Record<string, unknown>[]) {
      for (const key of Object.keys(rawItem)) {
        if (!declaredKeys.has(key)) {
          undeclaredKeys.add(key);
        }
      }
      expect(typeof rawItem.descriptionIt).toBe('string');
      expect((rawItem.descriptionIt as string).trim().length).toBeGreaterThan(0);
    }

    expect([...undeclaredKeys].sort()).toEqual([]);
  });
});
