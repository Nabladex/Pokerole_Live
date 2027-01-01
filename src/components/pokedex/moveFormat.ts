import {
  getLocalizedAttributeLabel,
  getLocalizedMoveTargetLabel,
  getLocalizedSkillLabel,
  type AppLanguage,
  type TranslationKey,
  type TranslationParams,
} from '../../i18n';
import type { MoveData, PokemonType, TypeChart } from '../../types';
import { POKEMON_TYPES } from './constants';

export interface PokedexTypeEffectivenessResult {
  modifier: -2 | -1 | 0 | 1 | 2;
  immune: boolean;
}

/**
 * Pure Pokérole Corebook v3.0 additive type effectiveness calculation over `TypeChart`.
 * Mirrors `getTypeEffectiveness(moveType, defenderTypes, typeChart)` from `src/engine/combat.ts`
 * without pulling the heavy `engine-combat` chunk into `PokedexDialog`'s static closure.
 */
export function calculateAdditiveTypeEffectiveness(
  moveType: PokemonType,
  defenderTypes: readonly PokemonType[],
  typeChart: TypeChart,
): PokedexTypeEffectivenessResult {
  let total = 0;
  for (const defType of defenderTypes) {
    const entry = typeChart[defType];
    if (!entry) continue;
    if (entry.immunities.includes(moveType)) {
      return { modifier: 0, immune: true };
    }
    if (entry.weaknesses.includes(moveType)) {
      total += 1;
    }
    if (entry.resistances.includes(moveType)) {
      total -= 1;
    }
  }
  const clamped = Math.max(-2, Math.min(2, total)) as -2 | -1 | 0 | 1 | 2;
  return { modifier: clamped, immune: false };
}

export type TranslateFn = (
  key: TranslationKey,
  params?: TranslationParams,
) => string;

export function formatAccuracyPool(
  move: MoveData,
  lang: AppLanguage,
  t: TranslateFn,
): string {
  if (move.neverMiss && (!move.accuracyAttributes?.length && !move.accuracySkills?.length)) {
    return t('pokedex.move.autoHit');
  }
  const attrs = Array.isArray(move.accuracyAttributes)
    ? move.accuracyAttributes.map((attr) => getLocalizedAttributeLabel(attr, lang))
    : [];
  const skills = Array.isArray(move.accuracySkills)
    ? move.accuracySkills.map((skill) => getLocalizedSkillLabel(skill, lang))
    : [];

  const parts: string[] = [];
  if (attrs.length > 0) {
    parts.push(attrs.join(' / '));
  }
  if (skills.length > 0) {
    parts.push(skills.join(' / '));
  }
  if (move.accuracyMode === 'missing_social') {
    parts.push(t('pokedex.move.missingSocial'));
  }

  if (parts.length === 0) {
    return move.neverMiss ? t('pokedex.move.autoHit') : '—';
  }
  const base = parts.join(' + ');
  if (typeof move.lowAccuracy === 'number' && move.lowAccuracy > 0) {
    return `${base} (-${move.lowAccuracy})`;
  }
  return base;
}

export function formatDamagePool(
  move: MoveData,
  lang: AppLanguage,
  t: TranslateFn,
): string {
  const power = typeof move.power === 'number' ? move.power : 0;
  const dmgAttrs = Array.isArray(move.damageAttributes)
    ? move.damageAttributes.map((attr) => getLocalizedAttributeLabel(attr, lang))
    : [];

  if (move.category === 'Support' && power === 0 && dmgAttrs.length === 0) {
    return '—';
  }

  if (dmgAttrs.length > 0) {
    return `${dmgAttrs.join(' / ')} + ${power} (${t('pokedex.move.powerShort', { power })})`;
  }
  if (power > 0) {
    return `${power} (${t('pokedex.move.powerShort', { power })})`;
  }
  return '—';
}

export function formatMoveTarget(move: MoveData, lang: AppLanguage): string {
  if (!move.target) return '—';
  try {
    return getLocalizedMoveTargetLabel(move.target, lang) || String(move.target);
  } catch {
    return String(move.target);
  }
}

export function getMoveSpecialTags(move: MoveData, t: TranslateFn): string[] {
  const tags: string[] = [];
  if (move.alwaysCritical) tags.push(t('pokedex.move.tag.alwaysCrit'));
  else if (move.highCritical) tags.push(t('pokedex.move.tag.highCrit'));
  if (move.neverMiss) tags.push(t('pokedex.move.tag.neverMiss'));
  if (typeof move.lowAccuracy === 'number' && move.lowAccuracy > 0) {
    tags.push(t('pokedex.move.tag.lowAccuracy', { value: move.lowAccuracy }));
  }
  if (typeof move.reaction === 'number' && move.reaction > 0) {
    tags.push(t('pokedex.move.tag.reaction', { value: move.reaction }));
  }
  if (typeof move.lateReaction === 'number' && move.lateReaction > 0) {
    tags.push(t('pokedex.move.tag.lateReaction', { value: move.lateReaction }));
  }
  if (move.isRanged) tags.push(t('pokedex.move.tag.ranged'));
  if (move.isBite) tags.push(t('pokedex.move.tag.bite'));
  if (move.isCutter) tags.push(t('pokedex.move.tag.cutter'));
  if (move.isSound) tags.push(t('pokedex.move.tag.sound'));
  if (move.isPunch) tags.push(t('pokedex.move.tag.punch'));
  if (move.isBullet) tags.push(t('pokedex.move.tag.bullet'));
  if (move.isPowder) tags.push(t('pokedex.move.tag.powder'));
  if (move.isWind) tags.push(t('pokedex.move.tag.wind'));
  if (move.isLethal) tags.push(t('pokedex.move.tag.lethal'));
  if (move.isShield) tags.push(t('pokedex.move.tag.shield'));
  if (typeof move.healHp === 'number' && move.healHp > 0) {
    tags.push(t('pokedex.move.tag.heal', { value: move.healHp }));
  }
  if (move.costsWillPoint) tags.push(t('pokedex.move.tag.willCost'));
  return tags;
}

export interface DefensiveMatchupBuckets {
  doubleWeak: PokemonType[];
  weak: PokemonType[];
  resist: PokemonType[];
  doubleResist: PokemonType[];
  immune: PokemonType[];
}

export function computeDefensiveMatchups(
  defenderTypes: readonly PokemonType[],
  typeChart: TypeChart,
): DefensiveMatchupBuckets {
  const buckets: DefensiveMatchupBuckets = {
    doubleWeak: [],
    weak: [],
    resist: [],
    doubleResist: [],
    immune: [],
  };
  const defList = defenderTypes.filter((type) => Boolean(typeChart[type]));
  if (defList.length === 0) return buckets;

  for (const atkType of POKEMON_TYPES) {
    const res = calculateAdditiveTypeEffectiveness(atkType, defList, typeChart);
    if (res.immune) {
      buckets.immune.push(atkType);
    } else if (res.modifier === 2) {
      buckets.doubleWeak.push(atkType);
    } else if (res.modifier === 1) {
      buckets.weak.push(atkType);
    } else if (res.modifier === -1) {
      buckets.resist.push(atkType);
    } else if (res.modifier === -2) {
      buckets.doubleResist.push(atkType);
    }
  }
  return buckets;
}

export interface OffensiveMatchupBuckets {
  superEffective: PokemonType[];
  notVeryEffective: PokemonType[];
  noEffect: PokemonType[];
}

export function computeOffensiveMatchups(
  attackingType: PokemonType,
  typeChart: TypeChart,
): OffensiveMatchupBuckets {
  const buckets: OffensiveMatchupBuckets = {
    superEffective: [],
    notVeryEffective: [],
    noEffect: [],
  };
  for (const defType of POKEMON_TYPES) {
    if (!typeChart[defType]) continue;
    const res = calculateAdditiveTypeEffectiveness(
      attackingType,
      [defType],
      typeChart,
    );
    if (res.immune) {
      buckets.noEffect.push(defType);
    } else if (res.modifier > 0) {
      buckets.superEffective.push(defType);
    } else if (res.modifier < 0) {
      buckets.notVeryEffective.push(defType);
    }
  }
  return buckets;
}
