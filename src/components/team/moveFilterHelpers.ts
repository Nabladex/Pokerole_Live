import {
  getLearnableMovesForRank,
  getLearnsetMoveTpCost,
  getRankIndex,
} from '../../engine';
import {
  getEnDataOverlay,
  getLocalizedMoveEffect,
  getLocalizedMoveName,
  type GameDataEnOverlay,
} from '../../i18n';
import type {
  MoveCategory,
  MoveData,
  PokemonSpecies,
  PokemonType,
  RankId,
} from '../../types';

export type MoveFilterMode = 'species' | 'all';

export interface MoveSearchIndexEntry {
  nameItLower: string;
  nameLower: string;
  nameEnLower: string;
  effectItLower: string;
  effectEnLower: string;
}

export interface MoveBaseEntry {
  move: MoveData;
  rank: RankId | null;
  unlocked: boolean;
  isCurrentRank: boolean;
  preEvolutionName?: string;
  preEvolutionStagesBack?: 1 | 2;
  search: MoveSearchIndexEntry;
}

export interface BuildMoveBaseEntriesParams {
  movesModalOpen: boolean;
  selectedPokemonRank: RankId | null;
  selectedSpecies: PokemonSpecies | undefined;
  moveMode: MoveFilterMode;
  preEvolutionSpecies: PokemonSpecies[];
  moves: readonly MoveData[];
  movesMap: Record<string, MoveData>;
  speciesLearnsetRankMap: Record<string, RankId>;
  searchIndex: ReadonlyMap<string, MoveSearchIndexEntry>;
}

export interface FilterMoveBaseEntriesParams {
  query: string;
  moveTypeFilter: PokemonType | '';
  moveCategoryFilter: MoveCategory | '';
  moveMode: MoveFilterMode;
  moveRankFilter: RankId | '';
}

function createMoveSearchEntry(
  move: MoveData,
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): MoveSearchIndexEntry {
  return {
    nameItLower: (move.nameIt ?? '').toLowerCase(),
    nameLower: (move.name ?? '').toLowerCase(),
    nameEnLower: getLocalizedMoveName(move, 'en', overlay).toLowerCase(),
    effectItLower: (move.effectIt ?? '').toLowerCase(),
    effectEnLower: getLocalizedMoveEffect(move, 'en', overlay).toLowerCase(),
  };
}

export function buildMoveSearchIndex(
  moves: readonly MoveData[],
  overlay: GameDataEnOverlay = getEnDataOverlay(),
): Map<string, MoveSearchIndexEntry> {
  const index = new Map<string, MoveSearchIndexEntry>();
  for (const move of moves) {
    index.set(move.id, createMoveSearchEntry(move, overlay));
  }
  return index;
}

function getMoveSearchEntry(
  move: MoveData,
  searchIndex: ReadonlyMap<string, MoveSearchIndexEntry>,
): MoveSearchIndexEntry {
  return searchIndex.get(move.id) ?? createMoveSearchEntry(move);
}

export function buildMoveBaseEntries({
  movesModalOpen,
  selectedPokemonRank,
  selectedSpecies,
  moveMode,
  preEvolutionSpecies,
  moves,
  movesMap,
  speciesLearnsetRankMap,
  searchIndex,
}: BuildMoveBaseEntriesParams): MoveBaseEntry[] {
  if (!movesModalOpen || !selectedPokemonRank || !selectedSpecies) {
    return [];
  }

  const baseList: MoveBaseEntry[] = [];

  if (moveMode === 'species') {
    const learnableSet = new Set(
      getLearnableMovesForRank(selectedSpecies, selectedPokemonRank),
    );
    const currentRankIdx = getRankIndex(selectedPokemonRank);
    const seenMoveIds = new Set<string>();
    const preEvoUnlockedMap = new Map<
      string,
      { preSp: PokemonSpecies; rank: RankId }
    >();

    for (const preSp of preEvolutionSpecies) {
      for (const entry of preSp.learnset) {
        if (preEvoUnlockedMap.has(entry.moveId)) continue;
        if (getRankIndex(entry.rank) > currentRankIdx) continue;
        if (!movesMap[entry.moveId]) continue;
        preEvoUnlockedMap.set(entry.moveId, { preSp, rank: entry.rank });
      }
    }

    for (const entry of selectedSpecies.learnset) {
      const move = movesMap[entry.moveId];
      if (!move) continue;
      const isUnlocked = learnableSet.has(entry.moveId);
      if (!isUnlocked && preEvoUnlockedMap.has(entry.moveId)) {
        // Unlocked earlier via a pre-evolution; will be emitted as a pre-evolution move
        continue;
      }
      seenMoveIds.add(entry.moveId);
      baseList.push({
        move,
        rank: entry.rank,
        unlocked: isUnlocked,
        isCurrentRank: entry.rank === selectedPokemonRank,
        search: getMoveSearchEntry(move, searchIndex),
      });
    }

    const rankRef = { rank: selectedPokemonRank };
    for (const [moveId, { preSp, rank: preRank }] of preEvoUnlockedMap) {
      if (seenMoveIds.has(moveId)) continue;
      const move = movesMap[moveId];
      if (!move) continue;
      seenMoveIds.add(moveId);
      const costInfo = getLearnsetMoveTpCost(rankRef, selectedSpecies, moveId, {
        preEvolutionSpecies,
      });
      baseList.push({
        move,
        rank: preRank,
        unlocked: true,
        isCurrentRank: false,
        preEvolutionName: preSp.name,
        preEvolutionStagesBack: costInfo.source === 'pre-evolution-2' ? 2 : 1,
        search: getMoveSearchEntry(move, searchIndex),
      });
    }
  } else {
    for (const move of moves) {
      const learnRank = speciesLearnsetRankMap[move.id] ?? null;
      baseList.push({
        move,
        rank: learnRank,
        unlocked: true,
        isCurrentRank: learnRank === selectedPokemonRank,
        search: getMoveSearchEntry(move, searchIndex),
      });
    }
  }

  return baseList;
}

export function filterMoveBaseEntries(
  baseEntries: MoveBaseEntry[],
  {
    query,
    moveTypeFilter,
    moveCategoryFilter,
    moveMode,
    moveRankFilter,
  }: FilterMoveBaseEntriesParams,
): MoveBaseEntry[] {
  const q = query.trim().toLowerCase();
  const hasRankFilter = moveMode === 'species' && Boolean(moveRankFilter);

  if (!q && !moveTypeFilter && !moveCategoryFilter && !hasRankFilter) {
    return baseEntries;
  }

  return baseEntries.filter((entry) => {
    if (moveTypeFilter && entry.move.type !== moveTypeFilter) return false;
    if (moveCategoryFilter && entry.move.category !== moveCategoryFilter) {
      return false;
    }
    if (hasRankFilter && entry.rank !== moveRankFilter) return false;
    if (q) {
      const {
        nameItLower,
        nameLower,
        nameEnLower,
        effectItLower,
        effectEnLower,
      } = entry.search;
      if (
        !nameItLower.includes(q) &&
        !nameLower.includes(q) &&
        !nameEnLower.includes(q) &&
        !effectItLower.includes(q) &&
        !effectEnLower.includes(q)
      ) {
        return false;
      }
    }
    return true;
  });
}
