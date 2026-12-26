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

let currentOverlay: GameDataEnOverlay = EMPTY_OVERLAY;
let overlayVersion = 0;
let overlayLoaded = false;
let overlayEpoch = 0;
let inflightPromise: Promise<GameDataEnOverlay> | null = null;
const listeners = new Set<() => void>();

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

function hasAnyEntries(overlay: GameDataEnOverlay): boolean {
  return (
    Object.keys(overlay.species).length > 0 ||
    Object.keys(overlay.moves).length > 0 ||
    Object.keys(overlay.abilities).length > 0 ||
    Object.keys(overlay.items).length > 0
  );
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
      `${normalizedBase}data/en/pokedex.json`,
    ),
    fetchOverlayBucket<MoveEnOverlayEntry>(
      `${normalizedBase}data/en/moves.json`,
    ),
    fetchOverlayBucket<AbilityEnOverlayEntry>(
      `${normalizedBase}data/en/abilities.json`,
    ),
    fetchOverlayBucket<ItemEnOverlayEntry>(
      `${normalizedBase}data/en/items.json`,
    ),
  ])
    .then(([speciesRes, movesRes, abilitiesRes, itemsRes]) => {
      if (overlayEpoch !== requestEpoch) {
        return currentOverlay;
      }

      const nextOverlay: GameDataEnOverlay = {
        species: speciesRes.status === 'fulfilled' ? speciesRes.value : {},
        moves: movesRes.status === 'fulfilled' ? movesRes.value : {},
        abilities:
          abilitiesRes.status === 'fulfilled' ? abilitiesRes.value : {},
        items: itemsRes.status === 'fulfilled' ? itemsRes.value : {},
      };

      const changed =
        hasAnyEntries(nextOverlay) || hasAnyEntries(currentOverlay);
      currentOverlay = nextOverlay;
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

export function setEnDataOverlayForTests(
  overlay: Partial<GameDataEnOverlay>,
): void {
  overlayEpoch += 1;
  inflightPromise = null;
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
  currentOverlay = EMPTY_OVERLAY;
  overlayLoaded = false;
  overlayVersion += 1;
  notifyListeners();
}
