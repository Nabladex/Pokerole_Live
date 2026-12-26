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

export const POKEDEX_DETAILS_BUCKET_COUNT = 32;

export function getPokedexDetailsBucketIndex(dexNumber: number): number {
  const normalized = Number.isFinite(dexNumber) ? Math.trunc(dexNumber) : 1;
  return Math.max(
    0,
    Math.min(
      POKEDEX_DETAILS_BUCKET_COUNT - 1,
      Math.floor((Math.max(1, normalized) - 1) / 32),
    ),
  );
}

export function getPokedexDetailsBucketPath(bucketIndex: number): string {
  return `data/pokedex-details/bucket-${String(bucketIndex).padStart(2, '0')}.json`;
}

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

const speciesDetailsCache = new Map<string, PokedexSpeciesDetails>();
const loadedDetailBuckets = new Set<number>();
const bucketInflightPromises = new Map<number, Promise<PokedexDetailsMap>>();
const speciesDetailListeners = new Map<string, Set<() => void>>();
let speciesDetailsStoreRevision = 0;

function notifyDataListeners(): void {
  for (const listener of dataListeners) {
    listener();
  }
}

function notifySpeciesDetailListeners(speciesIds: Iterable<string>): void {
  const callbacks = new Set<() => void>();
  for (const id of speciesIds) {
    const listeners = speciesDetailListeners.get(id);
    if (!listeners) continue;
    for (const listener of listeners) {
      callbacks.add(listener);
    }
  }
  for (const callback of callbacks) {
    callback();
  }
}

function notifyAllSpeciesDetailListeners(): void {
  const callbacks = new Set<() => void>();
  for (const listeners of speciesDetailListeners.values()) {
    for (const listener of listeners) {
      callbacks.add(listener);
    }
  }
  for (const callback of callbacks) {
    callback();
  }
}

function subscribeSpeciesDetailsForIds(
  speciesIds: readonly string[],
  listener: () => void,
): () => void {
  if (speciesIds.length === 0) {
    return () => {};
  }
  const uniqueIds = Array.from(new Set(speciesIds.filter(Boolean)));
  for (const id of uniqueIds) {
    let listeners = speciesDetailListeners.get(id);
    if (!listeners) {
      listeners = new Set();
      speciesDetailListeners.set(id, listeners);
    }
    listeners.add(listener);
  }
  return () => {
    for (const id of uniqueIds) {
      const listeners = speciesDetailListeners.get(id);
      if (!listeners) continue;
      listeners.delete(listener);
      if (listeners.size === 0) {
        speciesDetailListeners.delete(id);
      }
    }
  };
}

function getSpeciesDetailsRevisionSnapshot(): number {
  return speciesDetailsStoreRevision;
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

export function getSpeciesDetails(
  speciesId: string,
): PokedexSpeciesDetails | undefined {
  return speciesDetailsCache.get(speciesId);
}

export function resolveSpeciesWithDetails(
  species: PokemonSpecies,
  detailsMap?: PokedexDetailsMap,
): PokemonSpecies {
  const details = detailsMap?.[species.id] ?? speciesDetailsCache.get(species.id);
  if (!details) return species;
  if (
    species.descriptionIt === details.descriptionIt &&
    species.learnset === details.learnset
  ) {
    return species;
  }
  return {
    ...species,
    descriptionIt: details.descriptionIt,
    learnset: details.learnset,
  };
}

export function areSpeciesDetailsLoaded(speciesIds: readonly string[]): boolean {
  if (detailsLoaded) return true;
  if (speciesIds.length === 0) return true;
  for (const id of speciesIds) {
    if (!id) continue;
    if (speciesDetailsCache.has(id)) continue;
    const species = cachedData?.speciesMap[id];
    if (
      species &&
      loadedDetailBuckets.has(getPokedexDetailsBucketIndex(species.dexNumber))
    ) {
      continue;
    }
    return false;
  }
  return true;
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
  speciesDetailsCache.clear();
  loadedDetailBuckets.clear();
  bucketInflightPromises.clear();
  speciesDetailsStoreRevision += 1;
  notifyDataListeners();
  notifyAllSpeciesDetailListeners();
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

async function loadSpeciesDetailsBucket(
  bucketIndex: number,
  requestEpoch: number,
): Promise<PokedexDetailsMap> {
  if (loadedDetailBuckets.has(bucketIndex)) {
    return {};
  }
  const existing = bucketInflightPromises.get(bucketIndex);
  if (existing) {
    return existing;
  }

  const bucketPromise = fetchJson<PokedexDetailsMap>(
    getPokedexDetailsBucketPath(bucketIndex),
  )
    .then((bucketMap) => {
      if (cacheEpoch !== requestEpoch) {
        return bucketMap;
      }

      const affectedIds = new Set<string>();
      for (const [speciesId, details] of Object.entries(bucketMap)) {
        speciesDetailsCache.set(speciesId, details);
        affectedIds.add(speciesId);
      }
      loadedDetailBuckets.add(bucketIndex);

      if (cachedData) {
        for (const watchedId of speciesDetailListeners.keys()) {
          const sp = cachedData.speciesMap[watchedId];
          if (
            sp &&
            getPokedexDetailsBucketIndex(sp.dexNumber) === bucketIndex
          ) {
            affectedIds.add(watchedId);
          }
        }
      }

      speciesDetailsStoreRevision += 1;
      notifySpeciesDetailListeners(affectedIds);
      return bucketMap;
    })
    .finally(() => {
      if (bucketInflightPromises.get(bucketIndex) === bucketPromise) {
        bucketInflightPromises.delete(bucketIndex);
      }
    });

  bucketInflightPromises.set(bucketIndex, bucketPromise);
  return bucketPromise;
}

export async function ensureSpeciesDetails(
  speciesIds: readonly string[],
): Promise<PokedexDetailsMap> {
  const uniqueIds = Array.from(new Set(speciesIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return {};
  }

  const requestEpoch = cacheEpoch;
  const baseData = cachedData ?? (await loadGameData());
  if (cacheEpoch !== requestEpoch) {
    return {};
  }

  const bucketsToLoad = new Set<number>();
  if (!detailsLoaded) {
    for (const id of uniqueIds) {
      if (speciesDetailsCache.has(id)) continue;
      const species = baseData.speciesMap[id];
      if (!species) continue;
      const bucketIndex = getPokedexDetailsBucketIndex(species.dexNumber);
      if (!loadedDetailBuckets.has(bucketIndex)) {
        bucketsToLoad.add(bucketIndex);
      }
    }
  }

  if (bucketsToLoad.size > 0) {
    await Promise.all(
      Array.from(bucketsToLoad, (bucketIndex) =>
        loadSpeciesDetailsBucket(bucketIndex, requestEpoch),
      ),
    );
  }

  if (cacheEpoch !== requestEpoch) {
    return {};
  }

  const resolved: PokedexDetailsMap = {};
  for (const id of uniqueIds) {
    const cached = speciesDetailsCache.get(id);
    if (cached) {
      resolved[id] = cached;
      continue;
    }
    const baseSpecies = baseData.speciesMap[id];
    if (baseSpecies && (baseSpecies.descriptionIt || baseSpecies.learnset.length > 0)) {
      resolved[id] = {
        descriptionIt: baseSpecies.descriptionIt,
        learnset: baseSpecies.learnset,
      };
    }
  }
  return resolved;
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
    for (const [speciesId, details] of Object.entries(detailsMap)) {
      speciesDetailsCache.set(speciesId, details);
    }
    for (let i = 0; i < POKEDEX_DETAILS_BUCKET_COUNT; i += 1) {
      loadedDetailBuckets.add(i);
    }
    speciesDetailsStoreRevision += 1;
    notifyDataListeners();
    notifyAllSpeciesDetailListeners();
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

export function useSpeciesDetails(
  speciesId: string | null | undefined,
): PokedexSpeciesDetails | undefined {
  const subscribe = useCallback(
    (listener: () => void) =>
      speciesId ? subscribeSpeciesDetailsForIds([speciesId], listener) : () => {},
    [speciesId],
  );
  const getSnapshot = useCallback(
    () => (speciesId ? speciesDetailsCache.get(speciesId) : undefined),
    [speciesId],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useSpeciesDetailsVersion(
  speciesIds: readonly string[],
): number {
  const speciesIdsKey = speciesIds.filter(Boolean).join('\0');
  const subscribe = useCallback(
    (listener: () => void) => {
      const ids = speciesIdsKey ? speciesIdsKey.split('\0') : [];
      return subscribeSpeciesDetailsForIds(ids, listener);
    },
    [speciesIdsKey],
  );
  return useSyncExternalStore(
    subscribe,
    getSpeciesDetailsRevisionSnapshot,
    getSpeciesDetailsRevisionSnapshot,
  );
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
