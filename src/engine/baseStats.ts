import {
  getPainPenalization,
  getRankConfig,
  type PainPenalizationInfo,
} from './rankConfigs';
import type {
  DefenseRuleMode,
  PokemonInstance,
  PokemonSpecies,
} from '../types';

export interface BasePokemonStats {
  maxHp: number;
  maxWill: number;
  baseDefense: number;
  baseSpDefense: number;
  maxKnownMoves: number;
  pain: PainPenalizationInfo;
}

const finiteOr = (v: unknown, fb = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fb;

function normalizeBaseStatAbilityId(abilityId?: string): string {
  if (!abilityId) return '';
  const cleaned = abilityId.trim().toLowerCase();
  if (
    cleaned === 'forza-interiore' ||
    cleaned === 'inner-focus' ||
    cleaned === 'forzainteriore' ||
    cleaned === 'fuocodentro'
  ) {
    return 'forza-interiore';
  }
  if (cleaned === 'accendilotta' || cleaned === 'stance-change') {
    return 'accendilotta';
  }
  return cleaned;
}

export function calculateBaseStats(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  defenseMode: DefenseRuleMode,
  options?: {
    /** Pre-resolved effective ability ID (e.g. after Neutralizing Gas suppression in combat). */
    effectiveAbilityId?: string;
  },
): BasePokemonStats {
  const effectiveAbility =
    options?.effectiveAbilityId !== undefined
      ? normalizeBaseStatAbilityId(options.effectiveAbilityId)
      : normalizeBaseStatAbilityId(pokemon.volatileAbilityId || pokemon.abilityId);
  const rankCfg = getRankConfig(pokemon.rank);
  const alphaHpBonus = pokemon.isAlpha ? 2 : 0;
  const vitaminHpBonus = finiteOr(pokemon.vitaminHpBonus);
  const vitaminDefenseBonus = finiteOr(pokemon.vitaminDefenseBonus);
  const vitaminSpDefenseBonus = finiteOr(pokemon.vitaminSpDefenseBonus);
  const vitaminWillBonus = finiteOr(pokemon.vitaminWillBonus);

  const isBladeStance =
    effectiveAbility === 'accendilotta' && Boolean(pokemon.bladeFormeActive);
  const effectiveVitalityForDef = finiteOr(
    isBladeStance ? pokemon.attributes?.strength : pokemon.attributes?.vitality,
    1,
  );
  const effectiveInsightForDef = finiteOr(
    isBladeStance ? pokemon.attributes?.special : pokemon.attributes?.insight,
    1,
  );

  const useInsightForMaxHp =
    defenseMode === 'videogame' &&
    pokemon.option2HpAttribute === 'insight' &&
    species.attributes.insight.max > species.attributes.vitality.max;
  const maxHpAttributeValue = finiteOr(
    useInsightForMaxHp
      ? (pokemon.transformedState?.originalAttributes?.insight ??
        pokemon.attributes?.insight)
      : (pokemon.transformedState?.originalAttributes?.vitality ??
        pokemon.attributes?.vitality),
    1,
  );
  const maxHp =
    finiteOr(species.baseHp, 1) +
    maxHpAttributeValue +
    alphaHpBonus +
    vitaminHpBonus +
    rankCfg.flatStatBonus;

  const innerFocusWillBonus = effectiveAbility === 'forza-interiore' ? 1 : 0;
  const insightAttr = finiteOr(pokemon.attributes?.insight, 1);
  const maxWill =
    insightAttr +
    3 +
    rankCfg.flatStatBonus +
    vitaminWillBonus +
    innerFocusWillBonus;

  const baseDefense =
    effectiveVitalityForDef + rankCfg.flatStatBonus + vitaminDefenseBonus;
  const baseSpDefense =
    (defenseMode === 'videogame'
      ? effectiveInsightForDef
      : effectiveVitalityForDef) +
    rankCfg.flatStatBonus +
    vitaminSpDefenseBonus;

  const maxKnownMoves = insightAttr + 3;
  const pain = getPainPenalization(finiteOr(pokemon.currentHp), maxHp);

  return {
    maxHp,
    maxWill,
    baseDefense,
    baseSpDefense,
    maxKnownMoves,
    pain,
  };
}
