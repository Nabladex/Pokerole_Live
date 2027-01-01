import { calculateDerivedStats, getRankIndex } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  compareLocalizedText,
  getLocalizedAbilityName,
  getLocalizedItemName,
  getLocalizedMoveName,
  getLocalizedSpeciesName,
  getLocalizedTypeLabel,
  type AppLanguage,
} from '../../i18n';
import type {
  DefenseRuleMode,
  PokemonInstance,
  PokemonType,
  RankId,
} from '../../types';

export type PcBoxSortMode = 'default' | 'name' | 'rank' | 'hp';

export interface PcBoxFilterOptions {
  query: string;
  typeFilter: PokemonType | '';
  rankFilter: RankId | '';
  sortBy: PcBoxSortMode;
  lang: AppLanguage;
  defenseMode: DefenseRuleMode;
}

export function getPcBoxTypeOptions(
  box: readonly PokemonInstance[],
  data: GameData,
  lang: AppLanguage,
): PokemonType[] {
  const typeSet = new Set<PokemonType>(
    Object.keys(data.typeChart) as PokemonType[],
  );
  for (const pkmn of box) {
    const sp = data.speciesMap[pkmn.speciesId];
    if (!sp) continue;
    for (const type of sp.types) {
      typeSet.add(type);
    }
  }
  return Array.from(typeSet).sort((a, b) =>
    compareLocalizedText(
      getLocalizedTypeLabel(a, lang),
      getLocalizedTypeLabel(b, lang),
      lang,
    ),
  );
}

function matchesSearchQuery(
  pkmn: PokemonInstance,
  data: GameData,
  normalizedQuery: string,
  lang: AppLanguage,
): boolean {
  if (!normalizedQuery) return true;

  if (pkmn.nickname.toLowerCase().includes(normalizedQuery)) {
    return true;
  }

  const sp = data.speciesMap[pkmn.speciesId];
  if (sp) {
    if (
      sp.name.toLowerCase().includes(normalizedQuery) ||
      getLocalizedSpeciesName(sp, lang).toLowerCase().includes(normalizedQuery)
    ) {
      return true;
    }
  }

  const ability = data.abilitiesMap[pkmn.abilityId];
  if (ability) {
    if (
      ability.nameIt.toLowerCase().includes(normalizedQuery) ||
      getLocalizedAbilityName(ability, lang)
        .toLowerCase()
        .includes(normalizedQuery)
    ) {
      return true;
    }
  } else if (pkmn.abilityId.toLowerCase().includes(normalizedQuery)) {
    return true;
  }

  const heldItemId = pkmn.heldItem?.trim();
  if (heldItemId) {
    const item = data.itemsMap[heldItemId];
    if (item) {
      if (
        item.nameIt.toLowerCase().includes(normalizedQuery) ||
        getLocalizedItemName(item, lang).toLowerCase().includes(normalizedQuery)
      ) {
        return true;
      }
    } else if (heldItemId.toLowerCase().includes(normalizedQuery)) {
      return true;
    }
  }

  for (const moveId of pkmn.knownMoveIds ?? []) {
    const mv = data.movesMap[moveId];
    if (mv) {
      if (
        mv.nameIt.toLowerCase().includes(normalizedQuery) ||
        mv.name.toLowerCase().includes(normalizedQuery) ||
        getLocalizedMoveName(mv, lang).toLowerCase().includes(normalizedQuery)
      ) {
        return true;
      }
    } else if (moveId.toLowerCase().includes(normalizedQuery)) {
      return true;
    }
  }

  return false;
}

function getHpRatio(
  pkmn: PokemonInstance,
  data: GameData,
  defenseMode: DefenseRuleMode,
): { ratio: number; maxHp: number } {
  const sp = data.speciesMap[pkmn.speciesId];
  const maxHp = sp
    ? calculateDerivedStats(pkmn, sp, defenseMode).maxHp
    : Math.max(pkmn.currentHp, 0);
  if (maxHp <= 0) {
    return { ratio: 0, maxHp: 0 };
  }
  return {
    ratio: Math.min(1, Math.max(0, pkmn.currentHp / maxHp)),
    maxHp,
  };
}

export function filterAndSortPcBox(
  box: readonly PokemonInstance[],
  data: GameData,
  options: PcBoxFilterOptions,
): PokemonInstance[] {
  const normalizedQuery = options.query.trim().toLowerCase();

  const filtered = box.filter((pkmn) => {
    if (options.rankFilter && pkmn.rank !== options.rankFilter) {
      return false;
    }
    if (options.typeFilter) {
      const sp = data.speciesMap[pkmn.speciesId];
      if (!sp || !sp.types.includes(options.typeFilter)) {
        return false;
      }
    }
    return matchesSearchQuery(pkmn, data, normalizedQuery, options.lang);
  });

  if (options.sortBy === 'default') {
    return filtered;
  }

  if (options.sortBy === 'name') {
    return [...filtered].sort((a, b) =>
      compareLocalizedText(a.nickname, b.nickname, options.lang),
    );
  }

  if (options.sortBy === 'rank') {
    return [...filtered].sort((a, b) => {
      const rankDiff = getRankIndex(b.rank) - getRankIndex(a.rank);
      if (rankDiff !== 0) return rankDiff;
      return compareLocalizedText(a.nickname, b.nickname, options.lang);
    });
  }

  // options.sortBy === 'hp'
  return [...filtered].sort((a, b) => {
    const aHp = getHpRatio(a, data, options.defenseMode);
    const bHp = getHpRatio(b, data, options.defenseMode);
    if (bHp.ratio !== aHp.ratio) return bHp.ratio - aHp.ratio;
    if (bHp.maxHp !== aHp.maxHp) return bHp.maxHp - aHp.maxHp;
    return compareLocalizedText(a.nickname, b.nickname, options.lang);
  });
}
