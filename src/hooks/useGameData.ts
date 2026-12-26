import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { ensureEnDataOverlayLoaded } from '../i18n/dataOverlay';
import { getLanguage, subscribeLanguage, type AppLanguage } from '../i18n/store';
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

let cacheEpoch = 0;
let cachedData: GameData | null = null;
let inflightPromise: Promise<GameData> | null = null;
let detailsLoaded = false;
let detailsInflightPromise: Promise<GameData> | null = null;
let moveDetailsLoaded = false;
let moveDetailsInflightPromise: Promise<GameData> | null = null;
let abilityDetailsLoaded = false;
let abilityDetailsInflightPromise: Promise<GameData> | null = null;
const dataListeners = new Set<() => void>();

function notifyDataListeners(): void {
  for (const listener of dataListeners) {
    listener();
  }
}

function subscribeGameData(listener: () => void): () => void {
  dataListeners.add(listener);
  return () => {
    dataListeners.delete(listener);
  };
}

function getGameDataSnapshot(): GameData | null {
  return cachedData;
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
  cacheEpoch += 1;
  cachedData = null;
  inflightPromise = null;
  detailsLoaded = false;
  detailsInflightPromise = null;
  moveDetailsLoaded = false;
  moveDetailsInflightPromise = null;
  abilityDetailsLoaded = false;
  abilityDetailsInflightPromise = null;
  notifyDataListeners();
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

  const requestEpoch = cacheEpoch;
  const requestPromise = Promise.all([
    fetchJson<PokemonSpeciesCore[]>('data/pokedex-core.json'),
    fetchJson<MoveCore[]>('data/moves-core.json'),
    fetchJson<TypeChart>('data/typeChart.json'),
    fetchJson<AbilityCore[]>('data/abilities-core.json'),
    fetchJson<ItemData[]>('data/items-core.json'),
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

      const nextData: GameData = {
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
      if (cacheEpoch !== requestEpoch) {
        return nextData;
      }

      cachedData = nextData;
      notifyDataListeners();
      return cachedData;
    })
    .finally(() => {
      if (inflightPromise === requestPromise) {
        inflightPromise = null;
      }
    });

  inflightPromise = requestPromise;
  return requestPromise;
}

export async function ensurePokedexDetails(): Promise<GameData> {
  if (cachedData && detailsLoaded) return cachedData;
  if (detailsInflightPromise) return detailsInflightPromise;

  const requestEpoch = cacheEpoch;
  const requestPromise = (async () => {
    const baseData = cachedData ?? (await loadGameData());
    if (cacheEpoch !== requestEpoch) return baseData;
    if (detailsLoaded && cachedData) return cachedData;

    const detailsMap = await fetchJson<PokedexDetailsMap>(
      'data/pokedex-details.json',
    );
    if (cacheEpoch !== requestEpoch) return baseData;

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

    const nextData: GameData = {
      ...latestData,
      pokedex: hydratedPokedex,
      speciesMap: hydratedSpeciesMap,
    };
    if (cacheEpoch !== requestEpoch) return nextData;

    cachedData = nextData;
    detailsLoaded = true;
    notifyDataListeners();
    return cachedData;
  })().finally(() => {
    if (detailsInflightPromise === requestPromise) {
      detailsInflightPromise = null;
    }
  });

  detailsInflightPromise = requestPromise;
  return requestPromise;
}

export async function ensureMoveDetails(): Promise<GameData> {
  if (cachedData && moveDetailsLoaded) return cachedData;
  if (moveDetailsInflightPromise) return moveDetailsInflightPromise;

  const requestEpoch = cacheEpoch;
  const requestPromise = (async () => {
    const baseData = cachedData ?? (await loadGameData());
    if (cacheEpoch !== requestEpoch) return baseData;
    if (moveDetailsLoaded && cachedData) return cachedData;

    const detailsMap = await fetchJson<MoveDetailsMap>(
      'data/moves-details.json',
    );
    if (cacheEpoch !== requestEpoch) return baseData;

    const latestData = cachedData ?? baseData;
    const hydratedMoves: MoveData[] = latestData.moves.map((move) => {
      const flavorIt = detailsMap[move.id];
      return flavorIt !== undefined ? { ...move, flavorIt } : move;
    });
    const hydratedMovesMap = Object.fromEntries(
      hydratedMoves.map((m) => [m.id, m]),
    ) as Record<string, MoveData>;

    const nextData: GameData = {
      ...latestData,
      moves: hydratedMoves,
      movesMap: hydratedMovesMap,
    };
    if (cacheEpoch !== requestEpoch) return nextData;

    cachedData = nextData;
    moveDetailsLoaded = true;
    notifyDataListeners();
    return cachedData;
  })().finally(() => {
    if (moveDetailsInflightPromise === requestPromise) {
      moveDetailsInflightPromise = null;
    }
  });

  moveDetailsInflightPromise = requestPromise;
  return requestPromise;
}

export async function ensureAbilityDetails(): Promise<GameData> {
  if (cachedData && abilityDetailsLoaded) return cachedData;
  if (abilityDetailsInflightPromise) return abilityDetailsInflightPromise;

  const requestEpoch = cacheEpoch;
  const requestPromise = (async () => {
    const baseData = cachedData ?? (await loadGameData());
    if (cacheEpoch !== requestEpoch) return baseData;
    if (abilityDetailsLoaded && cachedData) return cachedData;

    const detailsMap = await fetchJson<AbilityDetailsMap>(
      'data/abilities-details.json',
    );
    if (cacheEpoch !== requestEpoch) return baseData;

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

    const nextData: GameData = {
      ...latestData,
      abilities: hydratedAbilities,
      abilitiesMap: hydratedAbilitiesMap,
    };
    if (cacheEpoch !== requestEpoch) return nextData;

    cachedData = nextData;
    abilityDetailsLoaded = true;
    notifyDataListeners();
    return cachedData;
  })().finally(() => {
    if (abilityDetailsInflightPromise === requestPromise) {
      abilityDetailsInflightPromise = null;
    }
  });

  abilityDetailsInflightPromise = requestPromise;
  return requestPromise;
}

function getServerLanguageSnapshot(): AppLanguage {
  return 'it';
}

export function useGameData(enabled = true): {
  data: GameData | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
} {
  const data = useSyncExternalStore(
    subscribeGameData,
    getGameDataSnapshot,
    getGameDataSnapshot,
  );
  const lang = useSyncExternalStore(
    subscribeLanguage,
    getLanguage,
    getServerLanguageSnapshot,
  );
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<number>(0);

  const reload = useCallback(() => {
    resetGameDataCache();
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (lang === 'en') {
      void ensureEnDataOverlayLoaded();
    }
  }, [lang]);

  useEffect(() => {
    if (!enabled) return;
    if (cachedData && attempt === 0) return;
    let active = true;
    loadGameData()
      .then(() => {
        if (!active) return;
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

  const effectiveError = data ? null : error;
  const loading = Boolean(enabled && !data && !effectiveError);

  return { data, loading, error: effectiveError, reload };
}
