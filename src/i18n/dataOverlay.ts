export interface SpeciesEnOverlayEntry {
  name?: string;
  category?: string;
  dexEntry?: string;
  evolutionInfo?: string;
}

export interface MoveEnOverlayEntry {
  name?: string;
  effect?: string;
  description?: string;
}

export interface AbilityEnOverlayEntry {
  name?: string;
  effect?: string;
  description?: string;
}

export interface ItemEnOverlayEntry {
  name?: string;
  effect?: string;
  description?: string;
}

export interface GameDataEnOverlay {
  species: Record<string, SpeciesEnOverlayEntry>;
  moves: Record<string, MoveEnOverlayEntry>;
  abilities: Record<string, AbilityEnOverlayEntry>;
  items: Record<string, ItemEnOverlayEntry>;
}

const EMPTY_OVERLAY: GameDataEnOverlay = {
  species: {},
  moves: {},
  abilities: {},
  items: {},
};

const EN_POKEDEX_DETAILS_BUCKET_COUNT = 32;

let currentOverlay: GameDataEnOverlay = EMPTY_OVERLAY;
let overlayVersion = 0;
let overlayLoaded = false;
let overlayEpoch = 0;
let inflightPromise: Promise<GameDataEnOverlay> | null = null;
let pokedexDetailsLoaded = false;
let pokedexDetailsInflight: Promise<GameDataEnOverlay> | null = null;
const loadedSpeciesBuckets = new Set<number>();
const speciesBucketInflight = new Map<number, Promise<void>>();
let moveDetailsLoaded = false;
let moveDetailsInflight: Promise<GameDataEnOverlay> | null = null;
let abilityDetailsLoaded = false;
let abilityDetailsInflight: Promise<GameDataEnOverlay> | null = null;
const listeners = new Set<() => void>();

export function getEnPokedexDetailsBucketPath(bucketIndex: number): string {
  return `data/en/pokedex-details/bucket-${String(bucketIndex).padStart(2, '0')}.json`;
}

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeOverlayBucket<T extends object>(
  raw: unknown,
): Record<string, T> {
  if (Array.isArray(raw)) {
    const out: Record<string, T> = {};
    for (const item of raw) {
      if (!isPlainObject(item)) continue;
      const id = item.id;
      if (typeof id !== 'string' || id.trim().length === 0) continue;
      const copy: Record<string, unknown> = { ...item };
      delete copy.id;
      out[id] = copy as T;
    }
    return out;
  }

  if (isPlainObject(raw)) {
    const out: Record<string, T> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (isPlainObject(value)) {
        out[key] = value as T;
      }
    }
    return out;
  }

  return {};
}

function normalizeStringDetailMap(
  raw: unknown,
  nestedKey: string,
): Record<string, string> {
  if (!isPlainObject(raw)) {
    return {};
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') {
      out[key] = value;
    } else if (isPlainObject(value)) {
      const nested = value[nestedKey];
      if (typeof nested === 'string') {
        out[key] = nested;
      }
    }
  }
  return out;
}

function hasAnyEntries(overlay: GameDataEnOverlay): boolean {
  return (
    Object.keys(overlay.species).length > 0 ||
    Object.keys(overlay.moves).length > 0 ||
    Object.keys(overlay.abilities).length > 0 ||
    Object.keys(overlay.items).length > 0
  );
}

function mergeCoreBucket<T extends object>(
  existing: Record<string, T>,
  incoming: Record<string, T>,
): Record<string, T> {
  if (Object.keys(existing).length === 0) {
    return incoming;
  }
  if (Object.keys(incoming).length === 0) {
    return existing;
  }
  const merged: Record<string, T> = { ...existing };
  for (const [id, entry] of Object.entries(incoming)) {
    const prev = merged[id];
    merged[id] = prev ? { ...prev, ...entry } : entry;
  }
  return merged;
}

function mergeSpeciesDexEntries(entries: Record<string, string>): boolean {
  let changed = false;
  let nextSpecies: Record<string, SpeciesEnOverlayEntry> | null = null;
  for (const [id, dexEntry] of Object.entries(entries)) {
    const prev = currentOverlay.species[id];
    if (prev?.dexEntry === dexEntry) continue;
    if (!nextSpecies) {
      nextSpecies = { ...currentOverlay.species };
    }
    nextSpecies[id] = prev ? { ...prev, dexEntry } : { dexEntry };
    changed = true;
  }
  if (changed && nextSpecies) {
    currentOverlay = {
      ...currentOverlay,
      species: nextSpecies,
    };
  }
  return changed;
}

function mergeMoveDescriptions(entries: Record<string, string>): boolean {
  let changed = false;
  let nextMoves: Record<string, MoveEnOverlayEntry> | null = null;
  for (const [id, description] of Object.entries(entries)) {
    const prev = currentOverlay.moves[id];
    if (prev?.description === description) continue;
    if (!nextMoves) {
      nextMoves = { ...currentOverlay.moves };
    }
    nextMoves[id] = prev ? { ...prev, description } : { description };
    changed = true;
  }
  if (changed && nextMoves) {
    currentOverlay = {
      ...currentOverlay,
      moves: nextMoves,
    };
  }
  return changed;
}

function mergeAbilityDescriptions(entries: Record<string, string>): boolean {
  let changed = false;
  let nextAbilities: Record<string, AbilityEnOverlayEntry> | null = null;
  for (const [id, description] of Object.entries(entries)) {
    const prev = currentOverlay.abilities[id];
    if (prev?.description === description) continue;
    if (!nextAbilities) {
      nextAbilities = { ...currentOverlay.abilities };
    }
    nextAbilities[id] = prev ? { ...prev, description } : { description };
    changed = true;
  }
  if (changed && nextAbilities) {
    currentOverlay = {
      ...currentOverlay,
      abilities: nextAbilities,
    };
  }
  return changed;
}

async function fetchOverlayBucket<T extends object>(
  url: string,
): Promise<Record<string, T>> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return {};
    }
    const contentType = response.headers?.get?.('content-type') ?? '';
    if (contentType && contentType.includes('text/html')) {
      return {};
    }
    const parsed: unknown = await response.json();
    return normalizeOverlayBucket<T>(parsed);
  } catch {
    return {};
  }
}

async function fetchStringDetailMap(
  url: string,
  nestedKey: string,
): Promise<Record<string, string> | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return null;
    }
    const contentType = response.headers?.get?.('content-type') ?? '';
    if (contentType && contentType.includes('text/html')) {
      return null;
    }
    const parsed: unknown = await response.json();
    if (!isPlainObject(parsed)) {
      return null;
    }
    return normalizeStringDetailMap(parsed, nestedKey);
  } catch {
    return null;
  }
}

function normalizeBaseUrl(baseUrl?: string): string {
  const raw = baseUrl ?? import.meta.env.BASE_URL ?? './';
  const effective = raw.length > 0 ? raw : './';
  return effective.endsWith('/') ? effective : `${effective}/`;
}

export function getEnDataOverlay(): GameDataEnOverlay {
  return currentOverlay;
}

export function getEnDataOverlayVersion(): number {
  return overlayVersion;
}

export function subscribeEnDataOverlay(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function ensureEnDataOverlayLoaded(
  baseUrl?: string,
): Promise<GameDataEnOverlay> {
  if (overlayLoaded) {
    return Promise.resolve(currentOverlay);
  }
  if (inflightPromise) {
    return inflightPromise;
  }

  const normalizedBase = normalizeBaseUrl(baseUrl);
  const requestEpoch = overlayEpoch;

  const requestPromise = Promise.allSettled([
    fetchOverlayBucket<SpeciesEnOverlayEntry>(
      `${normalizedBase}data/en/pokedex-core.json`,
    ),
    fetchOverlayBucket<MoveEnOverlayEntry>(
      `${normalizedBase}data/en/moves-core.json`,
    ),
    fetchOverlayBucket<AbilityEnOverlayEntry>(
      `${normalizedBase}data/en/abilities-core.json`,
    ),
    fetchOverlayBucket<ItemEnOverlayEntry>(
      `${normalizedBase}data/en/items-core.json`,
    ),
  ])
    .then(([speciesRes, movesRes, abilitiesRes, itemsRes]) => {
      if (overlayEpoch !== requestEpoch) {
        return currentOverlay;
      }

      const incomingCore: GameDataEnOverlay = {
        species: speciesRes.status === 'fulfilled' ? speciesRes.value : {},
        moves: movesRes.status === 'fulfilled' ? movesRes.value : {},
        abilities:
          abilitiesRes.status === 'fulfilled' ? abilitiesRes.value : {},
        items: itemsRes.status === 'fulfilled' ? itemsRes.value : {},
      };

      const changed = hasAnyEntries(incomingCore);
      currentOverlay = {
        species: mergeCoreBucket(currentOverlay.species, incomingCore.species),
        moves: mergeCoreBucket(currentOverlay.moves, incomingCore.moves),
        abilities: mergeCoreBucket(
          currentOverlay.abilities,
          incomingCore.abilities,
        ),
        items: mergeCoreBucket(currentOverlay.items, incomingCore.items),
      };
      overlayLoaded = true;

      if (changed) {
        overlayVersion += 1;
        notifyListeners();
      }
      return currentOverlay;
    })
    .finally(() => {
      if (inflightPromise === requestPromise) {
        inflightPromise = null;
      }
    });

  inflightPromise = requestPromise;
  return requestPromise;
}

function loadEnSpeciesDetailsBucket(
  bucketIndex: number,
  normalizedBase: string,
  requestEpoch: number,
): Promise<void> {
  if (pokedexDetailsLoaded || loadedSpeciesBuckets.has(bucketIndex)) {
    return Promise.resolve();
  }
  const existing = speciesBucketInflight.get(bucketIndex);
  if (existing) {
    return existing;
  }

  const bucketPromise = fetchStringDetailMap(
    `${normalizedBase}${getEnPokedexDetailsBucketPath(bucketIndex)}`,
    'dexEntry',
  )
    .then((entries) => {
      if (overlayEpoch !== requestEpoch || entries === null) {
        return;
      }
      loadedSpeciesBuckets.add(bucketIndex);
      if (mergeSpeciesDexEntries(entries)) {
        overlayVersion += 1;
        notifyListeners();
      }
    })
    .finally(() => {
      if (speciesBucketInflight.get(bucketIndex) === bucketPromise) {
        speciesBucketInflight.delete(bucketIndex);
      }
    });

  speciesBucketInflight.set(bucketIndex, bucketPromise);
  return bucketPromise;
}

export async function ensureEnSpeciesDetailsBucketsLoaded(
  bucketIndices: readonly number[],
  baseUrl?: string,
): Promise<GameDataEnOverlay> {
  if (pokedexDetailsLoaded || bucketIndices.length === 0) {
    return currentOverlay;
  }

  const normalizedBase = normalizeBaseUrl(baseUrl);
  const requestEpoch = overlayEpoch;
  const targets = new Set<number>();

  for (const rawIndex of bucketIndices) {
    if (!Number.isFinite(rawIndex)) continue;
    const index = Math.trunc(rawIndex);
    if (index < 0 || index >= EN_POKEDEX_DETAILS_BUCKET_COUNT) continue;
    if (!loadedSpeciesBuckets.has(index)) {
      targets.add(index);
    }
  }

  if (targets.size === 0) {
    return currentOverlay;
  }

  await Promise.all(
    Array.from(targets, (bucketIndex) =>
      loadEnSpeciesDetailsBucket(bucketIndex, normalizedBase, requestEpoch),
    ),
  );

  return currentOverlay;
}

export function ensureEnPokedexDetailsLoaded(
  baseUrl?: string,
): Promise<GameDataEnOverlay> {
  if (pokedexDetailsLoaded) {
    return Promise.resolve(currentOverlay);
  }
  if (pokedexDetailsInflight) {
    return pokedexDetailsInflight;
  }

  const normalizedBase = normalizeBaseUrl(baseUrl);
  const requestEpoch = overlayEpoch;

  const requestPromise = fetchStringDetailMap(
    `${normalizedBase}data/en/pokedex-details.json`,
    'dexEntry',
  )
    .then((entries) => {
      if (overlayEpoch !== requestEpoch || entries === null) {
        return currentOverlay;
      }
      pokedexDetailsLoaded = true;
      for (let i = 0; i < EN_POKEDEX_DETAILS_BUCKET_COUNT; i += 1) {
        loadedSpeciesBuckets.add(i);
      }
      if (mergeSpeciesDexEntries(entries)) {
        overlayVersion += 1;
        notifyListeners();
      }
      return currentOverlay;
    })
    .finally(() => {
      if (pokedexDetailsInflight === requestPromise) {
        pokedexDetailsInflight = null;
      }
    });

  pokedexDetailsInflight = requestPromise;
  return requestPromise;
}

export function ensureEnMoveDetailsLoaded(
  baseUrl?: string,
): Promise<GameDataEnOverlay> {
  if (moveDetailsLoaded) {
    return Promise.resolve(currentOverlay);
  }
  if (moveDetailsInflight) {
    return moveDetailsInflight;
  }

  const normalizedBase = normalizeBaseUrl(baseUrl);
  const requestEpoch = overlayEpoch;

  const requestPromise = fetchStringDetailMap(
    `${normalizedBase}data/en/moves-details.json`,
    'description',
  )
    .then((entries) => {
      if (overlayEpoch !== requestEpoch || entries === null) {
        return currentOverlay;
      }
      moveDetailsLoaded = true;
      if (mergeMoveDescriptions(entries)) {
        overlayVersion += 1;
        notifyListeners();
      }
      return currentOverlay;
    })
    .finally(() => {
      if (moveDetailsInflight === requestPromise) {
        moveDetailsInflight = null;
      }
    });

  moveDetailsInflight = requestPromise;
  return requestPromise;
}

export function ensureEnAbilityDetailsLoaded(
  baseUrl?: string,
): Promise<GameDataEnOverlay> {
  if (abilityDetailsLoaded) {
    return Promise.resolve(currentOverlay);
  }
  if (abilityDetailsInflight) {
    return abilityDetailsInflight;
  }

  const normalizedBase = normalizeBaseUrl(baseUrl);
  const requestEpoch = overlayEpoch;

  const requestPromise = fetchStringDetailMap(
    `${normalizedBase}data/en/abilities-details.json`,
    'description',
  )
    .then((entries) => {
      if (overlayEpoch !== requestEpoch || entries === null) {
        return currentOverlay;
      }
      abilityDetailsLoaded = true;
      if (mergeAbilityDescriptions(entries)) {
        overlayVersion += 1;
        notifyListeners();
      }
      return currentOverlay;
    })
    .finally(() => {
      if (abilityDetailsInflight === requestPromise) {
        abilityDetailsInflight = null;
      }
    });

  abilityDetailsInflight = requestPromise;
  return requestPromise;
}

function resetDetailLoadState(): void {
  pokedexDetailsLoaded = false;
  pokedexDetailsInflight = null;
  loadedSpeciesBuckets.clear();
  speciesBucketInflight.clear();
  moveDetailsLoaded = false;
  moveDetailsInflight = null;
  abilityDetailsLoaded = false;
  abilityDetailsInflight = null;
}

export function setEnDataOverlayForTests(
  overlay: Partial<GameDataEnOverlay>,
): void {
  overlayEpoch += 1;
  inflightPromise = null;
  resetDetailLoadState();
  currentOverlay = {
    species: overlay.species ?? {},
    moves: overlay.moves ?? {},
    abilities: overlay.abilities ?? {},
    items: overlay.items ?? {},
  };
  overlayLoaded = true;
  overlayVersion += 1;
  notifyListeners();
}

export function resetEnDataOverlayForTests(): void {
  overlayEpoch += 1;
  inflightPromise = null;
  resetDetailLoadState();
  currentOverlay = EMPTY_OVERLAY;
  overlayLoaded = false;
  overlayVersion += 1;
  notifyListeners();
}
