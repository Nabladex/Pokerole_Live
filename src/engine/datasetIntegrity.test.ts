import { describe, expect, it } from 'vitest';
import abilitiesJson from '../../public/data/abilities.json';
import itemsJson from '../../public/data/items.json';
import movesJson from '../../public/data/moves.json';
import pokedexJson from '../../public/data/pokedex.json';
import type { AbilityData, ItemData, MoveData, PokemonSpecies } from '../types';
import {
  SAFETY_GOGGLES_LEGACY_ALIASES,
  SAFETY_GOGGLES_SLUGS,
  UNIGNORABLE_BY_MOLD_BREAKER,
  isImmuneToPowderMove,
  normalizeAbilityId,
} from './abilities';
import { ABILITY_ID_ALIASES } from './abilityWeatherCore';
import {
  INNER_FOCUS_ABILITY_IDS,
  INNER_FOCUS_CANONICAL_ABILITY_IDS,
  INNER_FOCUS_LEGACY_ALIASES,
} from '../services/roomHelpers/normalize';
import {
  ALLY_SHIELD_CANONICAL_MOVE_IDS,
  ALLY_SHIELD_LEGACY_ALIASES,
  ALLY_SHIELD_MOVE_IDS,
  ENEMY_HIDDEN_DYNAMIC_CANONICAL_MOVE_IDS,
  ENEMY_HIDDEN_DYNAMIC_LEGACY_ALIASES,
  ENEMY_HIDDEN_DYNAMIC_MOVE_IDS,
  getMoveMultiTargetBadge,
} from '../components/playerArena/helpers';
import {
  CLEAR_ALL_SCREENS_CANONICAL_MOVE_IDS,
  CLEAR_ALL_SCREENS_LEGACY_ALIASES,
  CLEAR_ALL_SCREENS_MOVE_IDS,
} from '../services/roomHelpers/combatValidation';
import {
  CHARGE_CANONICAL_MOVE_IDS,
  CHARGE_LEGACY_ALIASES,
  SOLAR_CANONICAL_MOVE_IDS,
  SOLAR_LEGACY_ALIASES,
  TRAPPING_4_ROUND_CANONICAL_MOVE_IDS,
  TRAPPING_4_ROUND_LEGACY_ALIASES,
  TRAPPING_SCENE_CANONICAL_MOVE_IDS,
  TRAPPING_SCENE_LEGACY_ALIASES,
  detectTrappedRoundsFromMove,
  detectTwoTurnMove,
  evaluateTwoTurnMoveStart,
} from './combat';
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
import {
  TERRAIN_CANONICAL_MOVE_MAP,
  TERRAIN_MOVE_LEGACY_ALIASES,
  TERRAIN_MOVE_MAP,
} from './terrain';
import {
  WEATHER_CANONICAL_MOVE_MAP,
  WEATHER_MOVE_LEGACY_ALIASES,
  WEATHER_MOVE_MAP,
  detectWeatherFromMove,
} from './weather';

const canonicalAbilities = abilitiesJson as AbilityData[];
const canonicalMoves = movesJson as MoveData[];
const canonicalItems = itemsJson as ItemData[];
const canonicalPokedex = pokedexJson as PokemonSpecies[];

const moveIdSet = new Set(canonicalMoves.map((move) => move.id));
const itemIdSet = new Set(canonicalItems.map((item) => item.id));
const normalizedAbilityIdSet = new Set(
  canonicalAbilities.map((ability) => normalizeAbilityId(ability.id)),
);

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
  it('resolves every canonical move slug in fallback, formula, weather, terrain, and trapping sets against public/data/moves.json', () => {
    expect(findMissingIds(SOUND_FALLBACK_IDS, moveIdSet)).toEqual([]);
    expect(findMissingIds(PUNCH_FALLBACK_IDS, moveIdSet)).toEqual([]);
    expect(findMissingIds(BULLET_FALLBACK_IDS, moveIdSet)).toEqual([]);
    expect(findMissingIds(WIND_FALLBACK_IDS, moveIdSet)).toEqual([]);
    expect(findMissingIds(MOVE_FORMULA_CANONICAL_IDS, moveIdSet)).toEqual([]);
    expect(
      findMissingIds(new Set(Object.keys(WEATHER_CANONICAL_MOVE_MAP)), moveIdSet),
    ).toEqual([]);
    expect(
      findMissingIds(new Set(Object.keys(TERRAIN_CANONICAL_MOVE_MAP)), moveIdSet),
    ).toEqual([]);
    expect(findMissingIds(TRAPPING_4_ROUND_CANONICAL_MOVE_IDS, moveIdSet)).toEqual(
      [],
    );
    expect(findMissingIds(TRAPPING_SCENE_CANONICAL_MOVE_IDS, moveIdSet)).toEqual(
      [],
    );
    expect(findMissingIds(CLEAR_ALL_SCREENS_CANONICAL_MOVE_IDS, moveIdSet)).toEqual(
      [],
    );
    expect(findMissingIds(ALLY_SHIELD_CANONICAL_MOVE_IDS, moveIdSet)).toEqual(
      [],
    );
    expect(
      findMissingIds(ENEMY_HIDDEN_DYNAMIC_CANONICAL_MOVE_IDS, moveIdSet),
    ).toEqual([]);
    expect(findMissingIds(CHARGE_CANONICAL_MOVE_IDS, moveIdSet)).toEqual([]);
    expect(findMissingIds(SOLAR_CANONICAL_MOVE_IDS, moveIdSet)).toEqual([]);
  });

  it('resolves every entry in UNIGNORABLE_BY_MOLD_BREAKER and INNER_FOCUS_CANONICAL_ABILITY_IDS against public/data/abilities.json (via normalizeAbilityId)', () => {
    expect(
      findMissingIds(UNIGNORABLE_BY_MOLD_BREAKER, normalizedAbilityIdSet),
    ).toEqual([]);
    const rawAbilityIdSet = new Set(canonicalAbilities.map((a) => a.id));
    expect(
      findMissingIds(INNER_FOCUS_CANONICAL_ABILITY_IDS, rawAbilityIdSet),
    ).toEqual([]);
    expect(
      [...INNER_FOCUS_LEGACY_ALIASES].filter((id) => rawAbilityIdSet.has(id)),
    ).toEqual([]);
    for (const id of INNER_FOCUS_ABILITY_IDS) {
      expect(normalizeAbilityId(id), `normalizeAbilityId(${id})`).toBe(
        'forza-interiore',
      );
    }
    const engineInnerFocusAliases = Object.entries(ABILITY_ID_ALIASES)
      .filter(([, target]) => target === 'forza-interiore')
      .map(([alias]) => alias)
      .sort();
    expect([...INNER_FOCUS_LEGACY_ALIASES].sort()).toEqual(
      engineInnerFocusAliases,
    );
  });

  it('covers all 6 weather moves from public/data/moves.json in WEATHER_CANONICAL_MOVE_MAP', () => {
    const datasetWeatherMoves = canonicalMoves.filter((move) =>
      /attiva (?:il )?meteo/i.test(move.effectIt ?? ''),
    );
    const datasetWeatherIds = datasetWeatherMoves.map((move) => move.id).sort();

    expect(datasetWeatherIds.length).toBe(6);
    expect(Object.keys(WEATHER_CANONICAL_MOVE_MAP).sort()).toEqual(
      datasetWeatherIds,
    );

    for (const move of datasetWeatherMoves) {
      expect(
        detectWeatherFromMove(move),
        `detectWeatherFromMove(${move.id})`,
      ).toBe(WEATHER_CANONICAL_MOVE_MAP[move.id]);
    }
  });

  it('covers all 9 4-round trapping moves from public/data/moves.json and excludes infestazione (Population Bomb)', () => {
    const dataset4RoundTrappingMoves = canonicalMoves.filter((move) => {
      const txt = (move.effectIt ?? '').toLowerCase();
      return /\bblocca\b/.test(txt) && txt.includes('durata 4 round');
    });
    const dataset4RoundTrappingIds = dataset4RoundTrappingMoves
      .map((move) => move.id)
      .sort();

    expect(dataset4RoundTrappingIds.length).toBe(9);
    expect([...TRAPPING_4_ROUND_CANONICAL_MOVE_IDS].sort()).toEqual(
      dataset4RoundTrappingIds,
    );

    for (const move of dataset4RoundTrappingMoves) {
      expect(
        detectTrappedRoundsFromMove(move),
        `detectTrappedRoundsFromMove(${move.id})`,
      ).toBe(4);
    }

    const populationBomb = canonicalMoves.find(
      (move) => move.id === 'infestazione',
    );
    expect(populationBomb).toBeDefined();
    expect(TRAPPING_4_ROUND_CANONICAL_MOVE_IDS.has('infestazione')).toBe(false);
    expect(TRAPPING_4_ROUND_LEGACY_ALIASES.has('infestazione')).toBe(false);
    expect(detectTrappedRoundsFromMove(populationBomb!)).toBe(0);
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

    // Bi-directional parity: every item with heldEffect in public/data/items.json
    // must be present in HELD_ITEM_EFFECTS with an identical effect object and
    // resolve via getHeldItemEffect(id) without itemsMap.
    const datasetHeldEffectItems = canonicalItems.filter(
      (item) => item.heldEffect !== undefined,
    );
    const datasetHeldEffectIds = datasetHeldEffectItems
      .map((item) => item.id)
      .sort();
    expect(datasetHeldEffectIds.length).toBe(111);
    expect([...canonicalHeldItemIds].sort()).toEqual(datasetHeldEffectIds);
    for (const item of datasetHeldEffectItems) {
      expect(
        HELD_ITEM_EFFECTS[item.id],
        `HELD_ITEM_EFFECTS missing or mismatched for ${item.id}`,
      ).toEqual(item.heldEffect);
      expect(
        getHeldItemEffect(item.id),
        `getHeldItemEffect(${item.id}) without itemsMap`,
      ).toEqual(item.heldEffect);
    }
    expect(getHeldItemEffect('teracristallo')).toEqual({ isTeraCrystal: true });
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

    // Disjointness of weather, terrain, and trapping legacy aliases from both
    // their canonical tables and unrelated canonical move IDs in moves.json
    const weatherLegacyKeys = Object.keys(WEATHER_MOVE_LEGACY_ALIASES);
    expect(
      weatherLegacyKeys.filter((id) => id in WEATHER_CANONICAL_MOVE_MAP),
    ).toEqual([]);
    expect(weatherLegacyKeys.filter((id) => moveIdSet.has(id))).toEqual([]);

    const terrainLegacyKeys = Object.keys(TERRAIN_MOVE_LEGACY_ALIASES);
    expect(
      terrainLegacyKeys.filter((id) => id in TERRAIN_CANONICAL_MOVE_MAP),
    ).toEqual([]);
    expect(terrainLegacyKeys.filter((id) => moveIdSet.has(id))).toEqual([]);

    expect(
      [...TRAPPING_4_ROUND_LEGACY_ALIASES].filter((id) =>
        TRAPPING_4_ROUND_CANONICAL_MOVE_IDS.has(id),
      ),
    ).toEqual([]);
    expect(
      [...TRAPPING_4_ROUND_LEGACY_ALIASES].filter((id) => moveIdSet.has(id)),
    ).toEqual([]);

    expect(
      [...TRAPPING_SCENE_LEGACY_ALIASES].filter((id) =>
        TRAPPING_SCENE_CANONICAL_MOVE_IDS.has(id),
      ),
    ).toEqual([]);
    expect(
      [...TRAPPING_SCENE_LEGACY_ALIASES].filter((id) => moveIdSet.has(id)),
    ).toEqual([]);

    expect(
      [...CLEAR_ALL_SCREENS_LEGACY_ALIASES].filter((id) =>
        CLEAR_ALL_SCREENS_CANONICAL_MOVE_IDS.has(id),
      ),
    ).toEqual([]);
    expect(
      [...CLEAR_ALL_SCREENS_LEGACY_ALIASES].filter((id) => moveIdSet.has(id)),
    ).toEqual([]);

    expect(
      [...ALLY_SHIELD_LEGACY_ALIASES].filter((id) =>
        ALLY_SHIELD_CANONICAL_MOVE_IDS.has(id),
      ),
    ).toEqual([]);
    expect(
      [...ALLY_SHIELD_LEGACY_ALIASES].filter((id) => moveIdSet.has(id)),
    ).toEqual([]);

    expect(
      [...ENEMY_HIDDEN_DYNAMIC_LEGACY_ALIASES].filter((id) =>
        ENEMY_HIDDEN_DYNAMIC_CANONICAL_MOVE_IDS.has(id),
      ),
    ).toEqual([]);
    expect(
      [...ENEMY_HIDDEN_DYNAMIC_LEGACY_ALIASES].filter((id) => moveIdSet.has(id)),
    ).toEqual([]);

    expect(
      [...CHARGE_LEGACY_ALIASES].filter((id) => CHARGE_CANONICAL_MOVE_IDS.has(id)),
    ).toEqual([]);
    expect(
      [...CHARGE_LEGACY_ALIASES].filter((id) => moveIdSet.has(id)),
    ).toEqual([]);

    expect(
      [...SOLAR_LEGACY_ALIASES].filter((id) => SOLAR_CANONICAL_MOVE_IDS.has(id)),
    ).toEqual([]);
    expect(
      [...SOLAR_LEGACY_ALIASES].filter((id) => moveIdSet.has(id)),
    ).toEqual([]);

    // Backward-compatible runtime matching
    for (const [alias, expectedWeather] of Object.entries(
      WEATHER_MOVE_LEGACY_ALIASES,
    )) {
      expect(WEATHER_MOVE_MAP[alias]).toBe(expectedWeather);
      expect(
        detectWeatherFromMove({ id: alias, effectIt: '' } as MoveData),
      ).toBe(expectedWeather);
    }
    for (const [alias, expectedTerrain] of Object.entries(
      TERRAIN_MOVE_LEGACY_ALIASES,
    )) {
      expect(TERRAIN_MOVE_MAP[alias]).toBe(expectedTerrain);
    }
    for (const alias of TRAPPING_4_ROUND_LEGACY_ALIASES) {
      expect(
        detectTrappedRoundsFromMove({ id: alias, effectIt: '' } as MoveData),
      ).toBe(4);
    }
    for (const alias of TRAPPING_SCENE_LEGACY_ALIASES) {
      expect(
        detectTrappedRoundsFromMove({ id: alias, effectIt: '' } as MoveData),
      ).toBe(99);
    }
    for (const alias of CLEAR_ALL_SCREENS_LEGACY_ALIASES) {
      expect(
        CLEAR_ALL_SCREENS_MOVE_IDS.has(alias),
        `CLEAR_ALL_SCREENS_MOVE_IDS.has(${alias})`,
      ).toBe(true);
    }
    for (const alias of ALLY_SHIELD_LEGACY_ALIASES) {
      expect(
        ALLY_SHIELD_MOVE_IDS.has(alias),
        `ALLY_SHIELD_MOVE_IDS.has(${alias})`,
      ).toBe(true);
      expect(
        getMoveMultiTargetBadge(
          { id: alias, target: 'self' } as MoveData,
          'it',
        )?.label,
        `getMoveMultiTargetBadge(${alias})`,
      ).toContain('Scudo Alleato');
    }
    for (const alias of ENEMY_HIDDEN_DYNAMIC_LEGACY_ALIASES) {
      expect(
        ENEMY_HIDDEN_DYNAMIC_MOVE_IDS.has(alias),
        `ENEMY_HIDDEN_DYNAMIC_MOVE_IDS.has(${alias})`,
      ).toBe(true);
    }
    for (const alias of CHARGE_LEGACY_ALIASES) {
      expect(
        detectTwoTurnMove({ id: alias, nameIt: '', effectIt: '' }),
        `detectTwoTurnMove(${alias})`,
      ).toEqual({ kind: 'charge' });
    }
    for (const alias of SOLAR_LEGACY_ALIASES) {
      expect(
        evaluateTwoTurnMoveStart({
          move: { id: alias, nameIt: '', effectIt: '' },
          weather: 'sunny',
        }).skipCharge,
        `evaluateTwoTurnMoveStart(${alias}, sunny)`,
      ).toBe(true);
    }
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

  it('validates canonical evolvesTo targets across all 478 non-mega First/Second species in public/data/pokedex.json', () => {
    const STAGE_ORDER: Record<PokemonSpecies['evolutiveStage'], number> = {
      First: 0,
      Second: 1,
      Final: 2,
      Unknown: 2,
    };
    const REGIONAL_SUFFIXES = ['-alola', '-galar', '-hisui', '-paldea'] as const;
    const getRegion = (id: string): string | null =>
      REGIONAL_SUFFIXES.find((suffix) => id.endsWith(suffix)) ?? null;

    const byId = new Map(canonicalPokedex.map((sp) => [sp.id, sp]));
    const nonMegaByDex = new Map<number, PokemonSpecies[]>();
    for (const sp of canonicalPokedex) {
      if (sp.id.startsWith('mega-')) continue;
      const group = nonMegaByDex.get(sp.dexNumber) ?? [];
      group.push(sp);
      nonMegaByDex.set(sp.dexNumber, group);
    }

    const evolvingSpecies = canonicalPokedex.filter(
      (sp) =>
        !sp.id.startsWith('mega-') &&
        (sp.evolutiveStage === 'First' || sp.evolutiveStage === 'Second'),
    );
    expect(evolvingSpecies).toHaveLength(478);

    // vibrava must be Second stage with intermediate evolutionInfoIt
    const vibrava = byId.get('vibrava');
    expect(vibrava?.evolutiveStage).toBe('Second');
    expect(vibrava?.evolutionInfoIt).toContain('Intermedio');

    // Final-stage poliwrath, vaporeon, jolteon, flareon must have no stale "Evolve con:" text
    for (const finalId of ['poliwrath', 'vaporeon', 'jolteon', 'flareon']) {
      const sp = byId.get(finalId);
      expect(sp?.evolutiveStage, `${finalId} stage`).toBe('Final');
      expect(sp?.evolutionInfoIt, `${finalId} evolutionInfoIt`).not.toContain(
        'Evolve con:',
      );
    }

    // Track which targets receive base-species edges to verify regional-exclusive consistency
    const baseTargetedIds = new Set<string>();
    for (const sp of evolvingSpecies) {
      if (getRegion(sp.id) === null && Array.isArray(sp.evolvesTo)) {
        for (const tid of sp.evolvesTo) {
          baseTargetedIds.add(tid);
        }
      }
    }

    for (const sp of canonicalPokedex) {
      const isEvolving =
        !sp.id.startsWith('mega-') &&
        (sp.evolutiveStage === 'First' || sp.evolutiveStage === 'Second');

      if (!isEvolving) {
        expect(
          sp.evolvesTo ?? [],
          `non-evolving species ${sp.id} must not declare evolvesTo targets`,
        ).toEqual([]);
        continue;
      }

      expect(
        Array.isArray(sp.evolvesTo) && sp.evolvesTo.length > 0,
        `${sp.id} must declare non-empty evolvesTo`,
      ).toBe(true);
      const targets = sp.evolvesTo ?? [];
      expect(
        new Set(targets).size,
        `${sp.id} must not have duplicate evolvesTo entries`,
      ).toBe(targets.length);

      const spRegion = getRegion(sp.id);
      const hasRegionalCounterpart =
        spRegion === null &&
        (nonMegaByDex.get(sp.dexNumber) ?? []).some(
          (sibling) => getRegion(sibling.id) !== null,
        );

      for (const targetId of targets) {
        const target = byId.get(targetId);
        expect(target, `${sp.id} -> ${targetId} must exist in pokedex.json`).toBeDefined();
        if (!target) continue;

        expect(target.id, `${sp.id} must not evolve into itself`).not.toBe(sp.id);
        expect(
          target.id.startsWith('mega-'),
          `${sp.id} -> ${targetId} must not target a Mega form`,
        ).toBe(false);
        expect(
          STAGE_ORDER[target.evolutiveStage],
          `${sp.id} (${sp.evolutiveStage}) -> ${targetId} (${target.evolutiveStage}) must strictly advance stage`,
        ).toBeGreaterThan(STAGE_ORDER[sp.evolutiveStage]);

        const targetRegion = getRegion(target.id);
        if (spRegion !== null) {
          // Regional forms must never target a different region or a base form that also has a base pre-evolution
          if (targetRegion !== null) {
            expect(
              targetRegion,
              `regional form ${sp.id} must match target region on ${targetId}`,
            ).toBe(spRegion);
          } else {
            expect(
              baseTargetedIds.has(target.id),
              `regional form ${sp.id} must not leak into base-targeted species ${targetId}`,
            ).toBe(false);
            const targetDexSiblings = nonMegaByDex.get(target.dexNumber) ?? [];
            expect(
              targetDexSiblings.some((s) => getRegion(s.id) === spRegion),
              `regional form ${sp.id} must not target base ${targetId} when a ${spRegion} form exists`,
            ).toBe(false);
          }
        } else if (hasRegionalCounterpart) {
          // Base forms that have a regional counterpart at the same dex number must not leak into regional targets
          expect(
            targetRegion,
            `base form ${sp.id} with regional counterpart must not target regional ${targetId}`,
          ).toBeNull();
        }
      }
    }
  });
});
