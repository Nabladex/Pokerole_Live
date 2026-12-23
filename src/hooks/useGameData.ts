import { useCallback, useEffect, useState } from 'react';
import type {
  AbilityData,
  ItemData,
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

let cachedData: GameData | null = null;
let inflightPromise: Promise<GameData> | null = null;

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
    fetchJson<PokemonSpecies[]>('data/pokedex.json'),
    fetchJson<MoveData[]>('data/moves.json'),
    fetchJson<TypeChart>('data/typeChart.json'),
    fetchJson<AbilityData[]>('data/abilities.json'),
    fetchJson<ItemData[]>('data/items.json'),
  ])
    .then(([pokedex, moves, typeChart, abilities, items]) => {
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
      return cachedData;
    })
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}

export function useGameData(): {
  data: GameData | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
} {
  const [data, setData] = useState<GameData | null>(cachedData);
  const [loading, setLoading] = useState<boolean>(!cachedData);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<number>(0);

  const reload = useCallback(() => {
    cachedData = null;
    inflightPromise = null;
    setError(null);
    setLoading(true);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (cachedData && attempt === 0) return;
    let active = true;
    loadGameData()
      .then((loaded) => {
        if (!active) return;
        setData(loaded);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Impossibile caricare i dati.',
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  return { data, loading, error, reload };
}
