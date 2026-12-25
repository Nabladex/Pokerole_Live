import { useCallback, useEffect, useState } from 'react';
import type {
  AbilityData,
  ItemData,
  LearnsetEntry,
  MoveData,
  PokemonSpecies,
  TypeChart,
} from '../types';

export interface GameData {
  pokedex: PokemonSpecies[];
  speciesMap: Record<string, PokemonSpecies>;
  moves: MoveData[];
  movesMap: Record<string, MoveData>;
  typeChart: TypeChart;
  abilities: AbilityData[];
  abilitiesMap: Record<string, AbilityData>;
  items: ItemData[];
  itemsMap: Record<string, ItemData>;
}

export interface PokedexSpeciesDetails {
  descriptionIt: string;
  learnset: LearnsetEntry[];
}

export type PokedexDetailsMap = Record<string, PokedexSpeciesDetails>;
export type MoveDetailsMap = Record<string, string>;
export type AbilityDetailsMap = Record<string, string>;

type PokemonSpeciesCore = Omit<PokemonSpecies, 'descriptionIt' | 'learnset'> &
  Partial<PokedexSpeciesDetails>;
type MoveCore = Omit<MoveData, 'flavorIt'> & { flavorIt?: string };
type AbilityCore = Omit<AbilityData, 'descriptionIt'> & {
  descriptionIt?: string;
};
type ItemCore = Omit<ItemData, 'descriptionIt'> & { descriptionIt?: string };

let cachedData: GameData | null = null;
let inflightPromise: Promise<GameData> | null = null;
let detailsLoaded = false;
let detailsInflightPromise: Promise<GameData> | null = null;
let moveDetailsLoaded = false;
let moveDetailsInflightPromise: Promise<GameData> | null = null;
let abilityDetailsLoaded = false;
let abilityDetailsInflightPromise: Promise<GameData> | null = null;
const dataListeners = new Set<(next: GameData | null) => void>();

function notifyDataListeners(next: GameData | null): void {
  for (const listener of dataListeners) {
    listener(next);
  }
}

export function arePokedexDetailsLoaded(): boolean {
  return detailsLoaded;
}

export function areMoveDetailsLoaded(): boolean {
  return moveDetailsLoaded;
}

export function areAbilityDetailsLoaded(): boolean {
  return abilityDetailsLoaded;
}

export function resetGameDataCache(): void {
  cachedData = null;
  inflightPromise = null;
  detailsLoaded = false;
  detailsInflightPromise = null;
  moveDetailsLoaded = false;
  moveDetailsInflightPromise = null;
  abilityDetailsLoaded = false;
  abilityDetailsInflightPromise = null;
  notifyDataListeners(null);
}

async function fetchJson<T>(relativePath: string): Promise<T> {
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const response = await fetch(`${normalizedBase}${relativePath}`);
  if (!response.ok) {
    throw new Error(`Errore caricamento ${relativePath}: HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function loadGameData(): Promise<GameData> {
  if (cachedData) return cachedData;
  if (inflightPromise) return inflightPromise;

  inflightPromise = Promise.all([
    fetchJson<PokemonSpeciesCore[]>('data/pokedex-core.json'),
    fetchJson<MoveCore[]>('data/moves-core.json'),
    fetchJson<TypeChart>('data/typeChart.json'),
    fetchJson<AbilityCore[]>('data/abilities-core.json'),
    fetchJson<ItemCore[]>('data/items-core.json'),
  ])
    .then(([pokedexCore, movesCore, typeChart, abilitiesCore, itemsCore]) => {
      const pokedex: PokemonSpecies[] = pokedexCore.map((s) => ({
        ...s,
        descriptionIt: s.descriptionIt ?? '',
        learnset: s.learnset ?? [],
      }));
      const moves: MoveData[] = movesCore.map((m) => ({
        ...m,
      }));
      const abilities: AbilityData[] = abilitiesCore.map((a) => ({
        ...a,
        descriptionIt: a.descriptionIt ?? '',
      }));
      const items: ItemData[] = itemsCore.map((it) => ({
        ...it,
        descriptionIt: it.descriptionIt ?? '',
      }));
      const speciesMap = Object.fromEntries(
        pokedex.map((s) => [s.id, s]),
      ) as Record<string, PokemonSpecies>;
      const movesMap = Object.fromEntries(
        moves.map((m) => [m.id, m]),
      ) as Record<string, MoveData>;
      const abilitiesMap = Object.fromEntries(
        abilities.map((a) => [a.id, a]),
      ) as Record<string, AbilityData>;
      const itemsMap = Object.fromEntries(
        items.map((it) => [it.id, it]),
      ) as Record<string, ItemData>;

      cachedData = {
        pokedex,
        speciesMap,
        moves,
        movesMap,
        typeChart,
        abilities,
        abilitiesMap,
        items,
        itemsMap,
      };
      notifyDataListeners(cachedData);
      return cachedData;
    })
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}

export async function ensurePokedexDetails(): Promise<GameData> {
  if (cachedData && detailsLoaded) return cachedData;
  if (detailsInflightPromise) return detailsInflightPromise;

  detailsInflightPromise = (async () => {
    const baseData = cachedData ?? (await loadGameData());
    if (detailsLoaded && cachedData) return cachedData;

    const detailsMap = await fetchJson<PokedexDetailsMap>(
      'data/pokedex-details.json',
    );
    const latestData = cachedData ?? baseData;
    const hydratedPokedex: PokemonSpecies[] = latestData.pokedex.map(
      (species) => {
        const details = detailsMap[species.id];
        return {
          ...species,
          descriptionIt: details?.descriptionIt ?? species.descriptionIt ?? '',
          learnset: details?.learnset ?? species.learnset ?? [],
        };
      },
    );
    const hydratedSpeciesMap = Object.fromEntries(
      hydratedPokedex.map((s) => [s.id, s]),
    ) as Record<string, PokemonSpecies>;

    cachedData = {
      ...latestData,
      pokedex: hydratedPokedex,
      speciesMap: hydratedSpeciesMap,
    };
    detailsLoaded = true;
    notifyDataListeners(cachedData);
    return cachedData;
  })().finally(() => {
    detailsInflightPromise = null;
  });

  return detailsInflightPromise;
}

export async function ensureMoveDetails(): Promise<GameData> {
  if (cachedData && moveDetailsLoaded) return cachedData;
  if (moveDetailsInflightPromise) return moveDetailsInflightPromise;

  moveDetailsInflightPromise = (async () => {
    const baseData = cachedData ?? (await loadGameData());
    if (moveDetailsLoaded && cachedData) return cachedData;

    const detailsMap = await fetchJson<MoveDetailsMap>(
      'data/moves-details.json',
    );
    const latestData = cachedData ?? baseData;
    const hydratedMoves: MoveData[] = latestData.moves.map((move) => {
      const flavorIt = detailsMap[move.id];
      return flavorIt !== undefined ? { ...move, flavorIt } : move;
    });
    const hydratedMovesMap = Object.fromEntries(
      hydratedMoves.map((m) => [m.id, m]),
    ) as Record<string, MoveData>;

    cachedData = {
      ...latestData,
      moves: hydratedMoves,
      movesMap: hydratedMovesMap,
    };
    moveDetailsLoaded = true;
    notifyDataListeners(cachedData);
    return cachedData;
  })().finally(() => {
    moveDetailsInflightPromise = null;
  });

  return moveDetailsInflightPromise;
}

export async function ensureAbilityDetails(): Promise<GameData> {
  if (cachedData && abilityDetailsLoaded) return cachedData;
  if (abilityDetailsInflightPromise) return abilityDetailsInflightPromise;

  abilityDetailsInflightPromise = (async () => {
    const baseData = cachedData ?? (await loadGameData());
    if (abilityDetailsLoaded && cachedData) return cachedData;

    const detailsMap = await fetchJson<AbilityDetailsMap>(
      'data/abilities-details.json',
    );
    const latestData = cachedData ?? baseData;
    const hydratedAbilities: AbilityData[] = latestData.abilities.map(
      (ability) => ({
        ...ability,
        descriptionIt: detailsMap[ability.id] ?? ability.descriptionIt ?? '',
      }),
    );
    const hydratedAbilitiesMap = Object.fromEntries(
      hydratedAbilities.map((a) => [a.id, a]),
    ) as Record<string, AbilityData>;

    cachedData = {
      ...latestData,
      abilities: hydratedAbilities,
      abilitiesMap: hydratedAbilitiesMap,
    };
    abilityDetailsLoaded = true;
    notifyDataListeners(cachedData);
    return cachedData;
  })().finally(() => {
    abilityDetailsInflightPromise = null;
  });

  return abilityDetailsInflightPromise;
}

export function useGameData(enabled = true): {
  data: GameData | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
} {
  const [data, setData] = useState<GameData | null>(cachedData);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<number>(0);

  useEffect(() => {
    const listener = (next: GameData | null) => {
      setData(next);
      if (next) {
        setError(null);
      }
    };
    dataListeners.add(listener);
    return () => {
      dataListeners.delete(listener);
    };
  }, []);

  const reload = useCallback(() => {
    resetGameDataCache();
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (cachedData && attempt === 0) return;
    let active = true;
    loadGameData()
      .then((loaded) => {
        if (!active) return;
        setData(loaded);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Impossibile caricare i dati.',
        );
      });
    return () => {
      active = false;
    };
  }, [enabled, attempt]);

  const effectiveData = data ?? cachedData;
  const loading = Boolean(enabled && !effectiveData && !error);

  return { data: effectiveData, loading, error, reload };
}
