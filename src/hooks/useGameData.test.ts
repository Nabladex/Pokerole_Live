import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import abilitiesJson from '../../public/data/abilities.json';
import itemsJson from '../../public/data/items.json';
import movesJson from '../../public/data/moves.json';
import pokedexJson from '../../public/data/pokedex.json';
import typeChartJson from '../../public/data/typeChart.json';
import type { AbilityData, ItemData, MoveData, PokemonSpecies } from '../types';
import { SAFETY_GOGGLES_SLUGS } from '../engine/abilities';
import { CHOICE_ITEM_IDS } from '../engine/heldItems';
import {
  BATTLE_HEAL_CAP_EXEMPT_IDS,
  NEXT_DAY_HEAL_LOCK_IDS,
} from '../engine/items';
import {
  BULLET_FALLBACK_IDS,
  MOVE_FORMULA_CANONICAL_IDS,
  PUNCH_FALLBACK_IDS,
  SOUND_FALLBACK_IDS,
  WIND_FALLBACK_IDS,
} from '../engine/moveFormulas';

interface HookStateCell {
  kind: 'state';
  value: unknown;
}

interface HookCallbackCell {
  kind: 'callback';
  fn: unknown;
  deps: readonly unknown[] | undefined;
}

interface HookEffectCell {
  kind: 'effect';
  create: () => void | (() => void);
  deps: readonly unknown[] | undefined;
  cleanup?: () => void;
  pending: boolean;
}

interface HookSyncStoreCell {
  kind: 'syncStore';
  subscribe: (onStoreChange: () => void) => () => void;
  getSnapshot: () => unknown;
  renderedSnapshot: unknown;
  unsubscribe?: () => void;
  subscribed: boolean;
}

type HookCell =
  | HookStateCell
  | HookCallbackCell
  | HookEffectCell
  | HookSyncStoreCell;

interface HookRunnerInstance {
  cells: HookCell[];
  cursor: number;
  unmounted: boolean;
  scheduleRerender: () => void;
}

const hookRuntime = vi.hoisted(() => ({
  current: null as HookRunnerInstance | null,
}));

function depsEqual(
  prev: readonly unknown[] | undefined,
  next: readonly unknown[] | undefined,
): boolean {
  if (!prev || !next || prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    if (!Object.is(prev[i], next[i])) return false;
  }
  return true;
}

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState<T>(initialState: T | (() => T)) {
      const runner = hookRuntime.current;
      if (!runner) return actual.useState(initialState);
      const index = runner.cursor;
      runner.cursor += 1;
      let cell = runner.cells[index] as HookStateCell | undefined;
      if (!cell) {
        const value =
          typeof initialState === 'function'
            ? (initialState as () => T)()
            : initialState;
        cell = { kind: 'state', value };
        runner.cells[index] = cell;
      }
      const setState = (next: T | ((prev: T) => T)) => {
        if (runner.unmounted) return;
        const resolved =
          typeof next === 'function'
            ? (next as (prev: T) => T)(cell.value as T)
            : next;
        if (!Object.is(cell.value, resolved)) {
          cell.value = resolved;
          runner.scheduleRerender();
        }
      };
      return [cell.value as T, setState] as const;
    },
    useCallback<T extends (...args: never[]) => unknown>(
      fn: T,
      deps: readonly unknown[],
    ): T {
      const runner = hookRuntime.current;
      if (!runner) return actual.useCallback(fn, deps);
      const index = runner.cursor;
      runner.cursor += 1;
      const existing = runner.cells[index] as HookCallbackCell | undefined;
      if (!existing || !depsEqual(existing.deps, deps)) {
        runner.cells[index] = { kind: 'callback', fn, deps };
        return fn;
      }
      return existing.fn as T;
    },
    useEffect(create: () => void | (() => void), deps?: readonly unknown[]) {
      const runner = hookRuntime.current;
      if (!runner) return actual.useEffect(create, deps);
      const index = runner.cursor;
      runner.cursor += 1;
      const existing = runner.cells[index] as HookEffectCell | undefined;
      if (!existing) {
        runner.cells[index] = {
          kind: 'effect',
          create,
          deps,
          pending: true,
        };
      } else if (deps === undefined || !depsEqual(existing.deps, deps)) {
        existing.create = create;
        existing.deps = deps;
        existing.pending = true;
      }
    },
    useSyncExternalStore<T>(
      subscribe: (onStoreChange: () => void) => () => void,
      getSnapshot: () => T,
      getServerSnapshot?: () => T,
    ): T {
      const runner = hookRuntime.current;
      if (!runner) {
        return actual.useSyncExternalStore(
          subscribe,
          getSnapshot,
          getServerSnapshot,
        );
      }
      const index = runner.cursor;
      runner.cursor += 1;
      const snapshot = getSnapshot();
      const existing = runner.cells[index] as HookSyncStoreCell | undefined;
      if (!existing) {
        runner.cells[index] = {
          kind: 'syncStore',
          subscribe,
          getSnapshot,
          renderedSnapshot: snapshot,
          subscribed: false,
        };
      } else {
        if (existing.subscribe !== subscribe && existing.subscribed) {
          existing.unsubscribe?.();
          existing.subscribed = false;
        }
        existing.subscribe = subscribe;
        existing.getSnapshot = getSnapshot;
        existing.renderedSnapshot = snapshot;
      }
      return snapshot;
    },
  };
});

import {
  getEnDataOverlay,
  getEnPokedexDetailsBucketPath,
  resetEnDataOverlayForTests,
} from '../i18n/dataOverlay';
import {
  resetLanguageStoreForTests,
  setLanguage,
} from '../i18n/store';
import {
  POKEDEX_DETAILS_BUCKET_COUNT,
  areAbilityDetailsLoaded,
  areMoveDetailsLoaded,
  arePokedexDetailsLoaded,
  areSpeciesDetailsLoaded,
  ensureAbilityDetails,
  ensureMoveDetails,
  ensurePokedexDetails,
  ensureSpeciesDetails,
  getPokedexDetailsBucketIndex,
  getPokedexDetailsBucketPath,
  getSpeciesDetails,
  loadGameData,
  resetGameDataCache,
  resolveSpeciesWithDetails,
  useGameData,
  useSpeciesDetails,
  useSpeciesDetailsVersion,
  type AbilityDetailsMap,
  type MoveDetailsMap,
  type PokedexDetailsMap,
} from './useGameData';

const canonicalPokedex = pokedexJson as PokemonSpecies[];
const canonicalMoves = movesJson as MoveData[];
const canonicalAbilities = abilitiesJson as AbilityData[];
const canonicalItems = itemsJson as ItemData[];

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(turns = 6): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await Promise.resolve();
  }
}

function createUseGameDataHarness(initialEnabled = true) {
  let enabled = initialEnabled;
  let latestResult: ReturnType<typeof useGameData> | null = null;
  let rendering = false;
  let rerenderQueued = false;

  const runner: HookRunnerInstance = {
    cells: [],
    cursor: 0,
    unmounted: false,
    scheduleRerender: () => {
      if (runner.unmounted) return;
      if (rendering) {
        rerenderQueued = true;
        return;
      }
      renderAndCommit();
    },
  };

  function HarnessComponent(): ReturnType<typeof useGameData> {
    return useGameData(enabled);
  }

  const renderOnly = (): ReturnType<typeof useGameData> => {
    rendering = true;
    runner.cursor = 0;
    hookRuntime.current = runner;
    try {
      latestResult = HarnessComponent();
    } finally {
      hookRuntime.current = null;
      rendering = false;
    }
    return latestResult;
  };

  const commitEffects = (): void => {
    let needsSyncRerender = false;
    for (const cell of runner.cells) {
      if (cell.kind === 'syncStore') {
        if (!cell.subscribed) {
          cell.subscribed = true;
          cell.unsubscribe = cell.subscribe(() => {
            if (runner.unmounted) return;
            const nextSnapshot = cell.getSnapshot();
            if (!Object.is(nextSnapshot, cell.renderedSnapshot)) {
              runner.scheduleRerender();
            }
          });
        }
        if (!Object.is(cell.getSnapshot(), cell.renderedSnapshot)) {
          needsSyncRerender = true;
        }
      }
    }
    if (needsSyncRerender && !runner.unmounted) {
      renderAndCommit();
      return;
    }
    for (const cell of runner.cells) {
      if (cell.kind === 'effect' && cell.pending) {
        cell.pending = false;
        cell.cleanup?.();
        const cleanup = cell.create();
        cell.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
      }
    }
    if (rerenderQueued && !runner.unmounted) {
      rerenderQueued = false;
      renderAndCommit();
    }
  };

  const renderAndCommit = (): ReturnType<typeof useGameData> => {
    renderOnly();
    commitEffects();
    return latestResult as ReturnType<typeof useGameData>;
  };

  return {
    get current(): ReturnType<typeof useGameData> {
      if (!latestResult) {
        throw new Error('Harness has not rendered yet');
      }
      return latestResult;
    },
    mount: () => renderAndCommit(),
    renderOnly,
    commitEffects,
    rerender: (nextEnabled: boolean) => {
      enabled = nextEnabled;
      return renderAndCommit();
    },
    unmount: () => {
      runner.unmounted = true;
      for (const cell of runner.cells) {
        if (cell.kind === 'syncStore') {
          cell.unsubscribe?.();
          cell.subscribed = false;
        } else if (cell.kind === 'effect') {
          cell.cleanup?.();
          cell.cleanup = undefined;
        }
      }
    },
  };
}

function buildSplitFixtures() {
  const pokedexCore = canonicalPokedex.map(
    ({ descriptionIt: _desc, learnset: _learnset, ...core }) => core,
  );
  const pokedexDetails: PokedexDetailsMap = Object.fromEntries(
    canonicalPokedex.map((sp) => [
      sp.id,
      {
        descriptionIt: sp.descriptionIt,
        learnset: sp.learnset,
      },
    ]),
  );
  const movesCore = canonicalMoves.map(({ flavorIt: _flavor, ...core }) => core);
  const movesDetails: MoveDetailsMap = Object.fromEntries(
    canonicalMoves
      .filter((move) => move.flavorIt !== undefined)
      .map((move) => [move.id, move.flavorIt as string]),
  );
  const abilitiesCore = canonicalAbilities.map(
    ({ descriptionIt: _desc, ...core }) => core,
  );
  const abilitiesDetails: AbilityDetailsMap = Object.fromEntries(
    canonicalAbilities.map((ab) => [ab.id, ab.descriptionIt]),
  );
  const itemsCore = canonicalItems.map(
    ({ descriptionIt: _desc, ...core }) => core,
  );
  return {
    pokedexCore,
    pokedexDetails,
    movesCore,
    movesDetails,
    abilitiesCore,
    abilitiesDetails,
    itemsCore,
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('useGameData split loading and lazy detail loaders', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetGameDataCache();
  });

  afterEach(() => {
    resetGameDataCache();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('loads core JSON payloads without narrative details and reproduces canonical details after ensurePokedexDetails(), ensureMoveDetails(), and ensureAbilityDetails()', async () => {
    const {
      pokedexCore,
      pokedexDetails,
      movesCore,
      movesDetails,
      abilitiesCore,
      abilitiesDetails,
      itemsCore,
    } = buildSplitFixtures();
    const requestedUrls: string[] = [];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      requestedUrls.push(url);

      if (url.endsWith('data/pokedex-core.json')) {
        return jsonResponse(pokedexCore);
      }
      if (url.endsWith('data/pokedex-details.json')) {
        return jsonResponse(pokedexDetails);
      }
      if (url.endsWith('data/moves-core.json')) {
        return jsonResponse(movesCore);
      }
      if (url.endsWith('data/moves-details.json')) {
        return jsonResponse(movesDetails);
      }
      if (url.endsWith('data/typeChart.json')) {
        return jsonResponse(typeChartJson);
      }
      if (url.endsWith('data/abilities-core.json')) {
        return jsonResponse(abilitiesCore);
      }
      if (url.endsWith('data/abilities-details.json')) {
        return jsonResponse(abilitiesDetails);
      }
      if (url.endsWith('data/items-core.json')) {
        return jsonResponse(itemsCore);
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const coreData = await loadGameData();

    expect(requestedUrls.some((u) => u.endsWith('data/pokedex-core.json'))).toBe(true);
    expect(requestedUrls.some((u) => u.endsWith('data/moves-core.json'))).toBe(true);
    expect(requestedUrls.some((u) => u.endsWith('data/abilities-core.json'))).toBe(true);
    expect(requestedUrls.some((u) => u.endsWith('data/items-core.json'))).toBe(true);
    expect(requestedUrls.some((u) => u.endsWith('data/typeChart.json'))).toBe(true);
    expect(requestedUrls.some((u) => u.endsWith('data/pokedex.json'))).toBe(false);
    expect(requestedUrls.some((u) => u.endsWith('data/moves.json'))).toBe(false);
    expect(requestedUrls.some((u) => u.endsWith('data/abilities.json'))).toBe(false);
    expect(requestedUrls.some((u) => u.endsWith('data/items.json'))).toBe(false);
    expect(requestedUrls.some((u) => u.endsWith('data/pokedex-details.json'))).toBe(false);
    expect(requestedUrls.some((u) => u.endsWith('data/moves-details.json'))).toBe(false);
    expect(requestedUrls.some((u) => u.endsWith('data/abilities-details.json'))).toBe(false);
    expect(arePokedexDetailsLoaded()).toBe(false);
    expect(areMoveDetailsLoaded()).toBe(false);
    expect(areAbilityDetailsLoaded()).toBe(false);
    expect(coreData.pokedex.length).toBe(canonicalPokedex.length);
    expect(Object.keys(coreData.speciesMap).length).toBe(canonicalPokedex.length);
    expect(coreData.moves.length).toBe(canonicalMoves.length);
    expect(coreData.abilities.length).toBe(canonicalAbilities.length);
    expect(coreData.items.length).toBe(canonicalItems.length);

    for (const sp of coreData.pokedex) {
      expect(sp.descriptionIt).toBe('');
      expect(sp.learnset).toEqual([]);
    }
    for (const mv of coreData.moves) {
      expect(mv.flavorIt).toBeUndefined();
    }
    for (const ab of coreData.abilities) {
      expect(ab.descriptionIt).toBe('');
    }
    for (const item of coreData.items) {
      expect('descriptionIt' in item).toBe(false);
    }

    // Deduplicate concurrent ensurePokedexDetails calls
    const [hydratedA, hydratedB] = await Promise.all([
      ensurePokedexDetails(),
      ensurePokedexDetails(),
    ]);

    expect(hydratedA).toBe(hydratedB);
    expect(arePokedexDetailsLoaded()).toBe(true);
    expect(areMoveDetailsLoaded()).toBe(false);
    expect(areAbilityDetailsLoaded()).toBe(false);
    expect(
      requestedUrls.filter((u) => u.endsWith('data/pokedex-details.json')).length,
    ).toBe(1);

    // Subsequent call after completion should return cached data without refetching
    const hydratedC = await ensurePokedexDetails();
    expect(hydratedC).toBe(hydratedA);
    expect(
      requestedUrls.filter((u) => u.endsWith('data/pokedex-details.json')).length,
    ).toBe(1);

    // Deduplicate concurrent ensureMoveDetails calls without fetching abilities-details.json
    const [movesHydratedA, movesHydratedB] = await Promise.all([
      ensureMoveDetails(),
      ensureMoveDetails(),
    ]);
    expect(movesHydratedA).toBe(movesHydratedB);
    expect(areMoveDetailsLoaded()).toBe(true);
    expect(areAbilityDetailsLoaded()).toBe(false);
    expect(
      requestedUrls.filter((u) => u.endsWith('data/moves-details.json')).length,
    ).toBe(1);
    expect(
      requestedUrls.filter((u) => u.endsWith('data/abilities-details.json')).length,
    ).toBe(0);
    const movesHydratedC = await ensureMoveDetails();
    expect(movesHydratedC).toBe(movesHydratedA);
    expect(
      requestedUrls.filter((u) => u.endsWith('data/moves-details.json')).length,
    ).toBe(1);

    // Deduplicate concurrent ensureAbilityDetails calls
    const [abilitiesHydratedA, abilitiesHydratedB] = await Promise.all([
      ensureAbilityDetails(),
      ensureAbilityDetails(),
    ]);
    expect(abilitiesHydratedA).toBe(abilitiesHydratedB);
    expect(areAbilityDetailsLoaded()).toBe(true);
    expect(
      requestedUrls.filter((u) => u.endsWith('data/abilities-details.json')).length,
    ).toBe(1);
    const abilitiesHydratedC = await ensureAbilityDetails();
    expect(abilitiesHydratedC).toBe(abilitiesHydratedA);
    expect(
      requestedUrls.filter((u) => u.endsWith('data/abilities-details.json')).length,
    ).toBe(1);

    // Verify exact reproduction of every canonical species, move, and ability record
    expect(abilitiesHydratedA.pokedex.length).toBe(canonicalPokedex.length);
    for (const canonical of canonicalPokedex) {
      const hydrated = abilitiesHydratedA.speciesMap[canonical.id];
      expect(hydrated).toBeDefined();
      expect(hydrated.descriptionIt).toBe(canonical.descriptionIt);
      expect(hydrated.learnset).toEqual(canonical.learnset);
    }
    expect(abilitiesHydratedA.moves.length).toBe(canonicalMoves.length);
    for (const canonical of canonicalMoves) {
      const hydrated = abilitiesHydratedA.movesMap[canonical.id];
      expect(hydrated).toBeDefined();
      expect(hydrated.flavorIt).toBe(canonical.flavorIt);
      expect(hydrated.effectIt).toBe(canonical.effectIt);
    }
    expect(abilitiesHydratedA.abilities.length).toBe(canonicalAbilities.length);
    for (const canonical of canonicalAbilities) {
      const hydrated = abilitiesHydratedA.abilitiesMap[canonical.id];
      expect(hydrated).toBeDefined();
      expect(hydrated.descriptionIt).toBe(canonical.descriptionIt);
      expect(hydrated.effectIt).toBe(canonical.effectIt);
    }
  });

  it('clears the in-flight promise on network failure so ensurePokedexDetails(), ensureMoveDetails(), and ensureAbilityDetails() retry cleanly', async () => {
    const {
      pokedexCore,
      pokedexDetails,
      movesCore,
      movesDetails,
      abilitiesCore,
      abilitiesDetails,
      itemsCore,
    } = buildSplitFixtures();
    let pokedexDetailsAttempts = 0;
    let moveDetailsAttempts = 0;
    let abilityDetailsAttempts = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.endsWith('data/pokedex-core.json')) {
        return jsonResponse(pokedexCore);
      }
      if (url.endsWith('data/pokedex-details.json')) {
        pokedexDetailsAttempts += 1;
        if (pokedexDetailsAttempts === 1) {
          return new Response('Service Unavailable', { status: 503 });
        }
        return jsonResponse(pokedexDetails);
      }
      if (url.endsWith('data/moves-core.json')) {
        return jsonResponse(movesCore);
      }
      if (url.endsWith('data/moves-details.json')) {
        moveDetailsAttempts += 1;
        if (moveDetailsAttempts === 1) {
          return new Response('Service Unavailable', { status: 503 });
        }
        return jsonResponse(movesDetails);
      }
      if (url.endsWith('data/typeChart.json')) {
        return jsonResponse(typeChartJson);
      }
      if (url.endsWith('data/abilities-core.json')) {
        return jsonResponse(abilitiesCore);
      }
      if (url.endsWith('data/abilities-details.json')) {
        abilityDetailsAttempts += 1;
        if (abilityDetailsAttempts === 1) {
          return new Response('Service Unavailable', { status: 503 });
        }
        return jsonResponse(abilitiesDetails);
      }
      if (url.endsWith('data/items-core.json')) {
        return jsonResponse(itemsCore);
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    await loadGameData();

    await expect(ensurePokedexDetails()).rejects.toThrow('HTTP 503');
    expect(arePokedexDetailsLoaded()).toBe(false);
    const hydratedPokedex = await ensurePokedexDetails();
    expect(pokedexDetailsAttempts).toBe(2);
    expect(arePokedexDetailsLoaded()).toBe(true);
    expect(hydratedPokedex.speciesMap[canonicalPokedex[0].id].learnset).toEqual(
      canonicalPokedex[0].learnset,
    );
    expect(hydratedPokedex.speciesMap[canonicalPokedex[0].id].descriptionIt).toBe(
      canonicalPokedex[0].descriptionIt,
    );

    await expect(ensureMoveDetails()).rejects.toThrow('HTTP 503');
    expect(areMoveDetailsLoaded()).toBe(false);
    const hydratedMoves = await ensureMoveDetails();
    expect(moveDetailsAttempts).toBe(2);
    expect(areMoveDetailsLoaded()).toBe(true);
    const sampleMoveWithFlavor = canonicalMoves.find((m) => Boolean(m.flavorIt))!;
    expect(hydratedMoves.movesMap[sampleMoveWithFlavor.id].flavorIt).toBe(
      sampleMoveWithFlavor.flavorIt,
    );

    await expect(ensureAbilityDetails()).rejects.toThrow('HTTP 503');
    expect(areAbilityDetailsLoaded()).toBe(false);
    const hydratedAbilities = await ensureAbilityDetails();
    expect(abilityDetailsAttempts).toBe(2);
    expect(areAbilityDetailsLoaded()).toBe(true);
    expect(hydratedAbilities.abilitiesMap[canonicalAbilities[0].id].descriptionIt).toBe(
      canonicalAbilities[0].descriptionIt,
    );
  });

  it('preserves all hydrated domains when ensurePokedexDetails(), ensureMoveDetails(), and ensureAbilityDetails() run concurrently', async () => {
    const {
      pokedexCore,
      pokedexDetails,
      movesCore,
      movesDetails,
      abilitiesCore,
      abilitiesDetails,
      itemsCore,
    } = buildSplitFixtures();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('data/pokedex-core.json')) return jsonResponse(pokedexCore);
      if (url.endsWith('data/pokedex-details.json')) return jsonResponse(pokedexDetails);
      if (url.endsWith('data/moves-core.json')) return jsonResponse(movesCore);
      if (url.endsWith('data/moves-details.json')) return jsonResponse(movesDetails);
      if (url.endsWith('data/typeChart.json')) return jsonResponse(typeChartJson);
      if (url.endsWith('data/abilities-core.json')) return jsonResponse(abilitiesCore);
      if (url.endsWith('data/abilities-details.json')) return jsonResponse(abilitiesDetails);
      if (url.endsWith('data/items-core.json')) return jsonResponse(itemsCore);
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    await loadGameData();
    await Promise.all([
      ensurePokedexDetails(),
      ensureMoveDetails(),
      ensureAbilityDetails(),
    ]);

    const finalData = await loadGameData();
    const sampleMoveWithFlavor = canonicalMoves.find((m) => Boolean(m.flavorIt))!;
    expect(finalData.speciesMap[canonicalPokedex[0].id].descriptionIt).toBe(
      canonicalPokedex[0].descriptionIt,
    );
    expect(finalData.movesMap[sampleMoveWithFlavor.id].flavorIt).toBe(
      sampleMoveWithFlavor.flavorIt,
    );
    expect(finalData.abilitiesMap[canonicalAbilities[0].id].descriptionIt).toBe(
      canonicalAbilities[0].descriptionIt,
    );
  });

  it('splits narrative fields out of core payloads in buildSplitDataPayloads()', async () => {
    const urlSpecifier: string = 'node:url';
    const viteConfigSpecifier: string = '../../vite.config.ts';
    const { fileURLToPath } = (await import(/* @vite-ignore */ urlSpecifier)) as {
      fileURLToPath: (url: URL) => string;
    };
    const { buildSplitDataPayloads } = (await import(
      /* @vite-ignore */ viteConfigSpecifier
    )) as {
      buildSplitDataPayloads: (publicDataDir: string) => Record<string, string>;
    };

    const publicDataDir = fileURLToPath(
      new URL('../../public/data', import.meta.url),
    );
    const payloads = buildSplitDataPayloads(publicDataDir);

    expect(payloads['pokedex.json']).toBeUndefined();
    expect(payloads['moves.json']).toBeUndefined();
    expect(payloads['abilities.json']).toBeUndefined();
    expect(payloads['items.json']).toBeUndefined();

    const movesCore = JSON.parse(payloads['moves-core.json']) as Array<
      Record<string, unknown>
    >;
    const movesDetails = JSON.parse(
      payloads['moves-details.json'],
    ) as MoveDetailsMap;
    const abilitiesCore = JSON.parse(payloads['abilities-core.json']) as Array<
      Record<string, unknown>
    >;
    const abilitiesDetails = JSON.parse(
      payloads['abilities-details.json'],
    ) as AbilityDetailsMap;
    const itemsCore = JSON.parse(payloads['items-core.json']) as Array<
      Record<string, unknown>
    >;

    expect(movesCore.length).toBe(canonicalMoves.length);
    for (const move of movesCore) {
      expect('flavorIt' in move).toBe(false);
      expect(typeof move.effectIt).toBe('string');
    }
    for (const canonical of canonicalMoves) {
      expect(movesDetails[canonical.id]).toBe(canonical.flavorIt);
    }

    expect(abilitiesCore.length).toBe(canonicalAbilities.length);
    for (const ability of abilitiesCore) {
      expect('descriptionIt' in ability).toBe(false);
      expect(typeof ability.effectIt).toBe('string');
    }
    for (const canonical of canonicalAbilities) {
      expect(abilitiesDetails[canonical.id]).toBe(canonical.descriptionIt);
    }

    expect(itemsCore.length).toBe(canonicalItems.length);
    for (const item of itemsCore) {
      expect('descriptionIt' in item).toBe(false);
    }
  });

  it('discards stale loadGameData() results after resetGameDataCache() and does not clobber a newer reload', async () => {
    const {
      pokedexCore,
      movesCore,
      abilitiesCore,
      itemsCore,
    } = buildSplitFixtures();

    const firstPokedexDeferred = createDeferred<Response>();
    const secondPokedexDeferred = createDeferred<Response>();
    let pokedexCoreFetches = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('data/pokedex-core.json')) {
        pokedexCoreFetches += 1;
        if (pokedexCoreFetches === 1) return firstPokedexDeferred.promise;
        if (pokedexCoreFetches === 2) return secondPokedexDeferred.promise;
        return jsonResponse(pokedexCore);
      }
      if (url.endsWith('data/moves-core.json')) return jsonResponse(movesCore);
      if (url.endsWith('data/typeChart.json')) return jsonResponse(typeChartJson);
      if (url.endsWith('data/abilities-core.json')) return jsonResponse(abilitiesCore);
      if (url.endsWith('data/items-core.json')) return jsonResponse(itemsCore);
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    // Case 1: resetGameDataCache() while loadGameData() is in flight without a newer reload
    const staleOnlyPromise = loadGameData();
    resetGameDataCache();

    firstPokedexDeferred.resolve(
      jsonResponse([{ ...pokedexCore[0], name: 'StaleSpecies' }]),
    );
    await staleOnlyPromise;
    await flushMicrotasks();

    const observer = createUseGameDataHarness(false);
    expect(observer.mount().data).toBeNull();
    expect(arePokedexDetailsLoaded()).toBe(false);
    expect(areMoveDetailsLoaded()).toBe(false);
    expect(areAbilityDetailsLoaded()).toBe(false);

    // Case 2: resetGameDataCache() followed immediately by a new loadGameData()
    const stalePromise2 = loadGameData();
    expect(pokedexCoreFetches).toBe(2);

    const thirdPokedexDeferred = createDeferred<Response>();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('data/pokedex-core.json')) {
        pokedexCoreFetches += 1;
        return thirdPokedexDeferred.promise;
      }
      if (url.endsWith('data/moves-core.json')) return jsonResponse(movesCore);
      if (url.endsWith('data/typeChart.json')) return jsonResponse(typeChartJson);
      if (url.endsWith('data/abilities-core.json')) return jsonResponse(abilitiesCore);
      if (url.endsWith('data/items-core.json')) return jsonResponse(itemsCore);
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    resetGameDataCache();
    const freshPromise = loadGameData();
    expect(pokedexCoreFetches).toBe(3);

    // Earlier stale promise finishes while freshPromise is still in flight
    secondPokedexDeferred.resolve(
      jsonResponse([{ ...pokedexCore[0], name: 'StaleSecond' }]),
    );
    await stalePromise2;
    await flushMicrotasks();

    // Cache must still be empty and freshPromise must remain the active inflight slot
    expect(observer.current.data).toBeNull();
    const deduplicatedFreshPromise = loadGameData();
    expect(pokedexCoreFetches).toBe(3);

    thirdPokedexDeferred.resolve(
      jsonResponse([{ ...pokedexCore[0], name: 'FreshSpecies' }]),
    );
    const [freshA, freshB] = await Promise.all([
      freshPromise,
      deduplicatedFreshPromise,
    ]);
    expect(freshA).toBe(freshB);
    expect(freshA.pokedex[0].name).toBe('FreshSpecies');
    expect(observer.current.data?.pokedex[0].name).toBe('FreshSpecies');
    observer.unmount();
  });

  it('discards stale detail fetches on resetGameDataCache() and preserves newer detail promises', async () => {
    const {
      pokedexCore,
      pokedexDetails,
      movesCore,
      movesDetails,
      abilitiesCore,
      abilitiesDetails,
      itemsCore,
    } = buildSplitFixtures();

    const stalePokedexDetails = createDeferred<Response>();
    const staleMoveDetails = createDeferred<Response>();
    const staleAbilityDetails = createDeferred<Response>();
    const freshPokedexDetails = createDeferred<Response>();
    const freshMoveDetails = createDeferred<Response>();
    const freshAbilityDetails = createDeferred<Response>();

    let pokedexDetailFetches = 0;
    let moveDetailFetches = 0;
    let abilityDetailFetches = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('data/pokedex-core.json')) return jsonResponse(pokedexCore);
      if (url.endsWith('data/moves-core.json')) return jsonResponse(movesCore);
      if (url.endsWith('data/typeChart.json')) return jsonResponse(typeChartJson);
      if (url.endsWith('data/abilities-core.json')) return jsonResponse(abilitiesCore);
      if (url.endsWith('data/items-core.json')) return jsonResponse(itemsCore);
      if (url.endsWith('data/pokedex-details.json')) {
        pokedexDetailFetches += 1;
        return pokedexDetailFetches === 1
          ? stalePokedexDetails.promise
          : freshPokedexDetails.promise;
      }
      if (url.endsWith('data/moves-details.json')) {
        moveDetailFetches += 1;
        return moveDetailFetches === 1
          ? staleMoveDetails.promise
          : freshMoveDetails.promise;
      }
      if (url.endsWith('data/abilities-details.json')) {
        abilityDetailFetches += 1;
        return abilityDetailFetches === 1
          ? staleAbilityDetails.promise
          : freshAbilityDetails.promise;
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    await loadGameData();
    const stalePokedexPromise = ensurePokedexDetails();
    const staleMovePromise = ensureMoveDetails();
    const staleAbilityPromise = ensureAbilityDetails();
    await flushMicrotasks();

    // Reset while all three detail fetches are in flight
    resetGameDataCache();

    // Start fresh core + detail fetches right after reset
    await loadGameData();
    const freshPokedexPromise = ensurePokedexDetails();
    const freshMovePromise = ensureMoveDetails();
    const freshAbilityPromise = ensureAbilityDetails();
    await flushMicrotasks();

    expect(pokedexDetailFetches).toBe(2);
    expect(moveDetailFetches).toBe(2);
    expect(abilityDetailFetches).toBe(2);

    // Resolve stale detail fetches while fresh ones are still pending
    stalePokedexDetails.resolve(jsonResponse(pokedexDetails));
    staleMoveDetails.resolve(jsonResponse(movesDetails));
    staleAbilityDetails.resolve(jsonResponse(abilitiesDetails));
    await Promise.all([stalePokedexPromise, staleMovePromise, staleAbilityPromise]);
    await flushMicrotasks();

    // Stale completions must not flip detail flags or clear the newer inflight promises
    expect(arePokedexDetailsLoaded()).toBe(false);
    expect(areMoveDetailsLoaded()).toBe(false);
    expect(areAbilityDetailsLoaded()).toBe(false);

    const dedupPokedex = ensurePokedexDetails();
    const dedupMove = ensureMoveDetails();
    const dedupAbility = ensureAbilityDetails();
    expect(pokedexDetailFetches).toBe(2);
    expect(moveDetailFetches).toBe(2);
    expect(abilityDetailFetches).toBe(2);

    // Now resolve fresh detail fetches
    freshPokedexDetails.resolve(jsonResponse(pokedexDetails));
    freshMoveDetails.resolve(jsonResponse(movesDetails));
    freshAbilityDetails.resolve(jsonResponse(abilitiesDetails));
    await Promise.all([
      freshPokedexPromise,
      freshMovePromise,
      freshAbilityPromise,
      dedupPokedex,
      dedupMove,
      dedupAbility,
    ]);

    expect(arePokedexDetailsLoaded()).toBe(true);
    expect(areMoveDetailsLoaded()).toBe(true);
    expect(areAbilityDetailsLoaded()).toBe(true);

    // Also verify reset without a subsequent reload leaves cache null and flags false
    const trailingPokedexDeferred = createDeferred<Response>();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('data/pokedex-core.json')) return jsonResponse(pokedexCore);
      if (url.endsWith('data/moves-core.json')) return jsonResponse(movesCore);
      if (url.endsWith('data/typeChart.json')) return jsonResponse(typeChartJson);
      if (url.endsWith('data/abilities-core.json')) return jsonResponse(abilitiesCore);
      if (url.endsWith('data/items-core.json')) return jsonResponse(itemsCore);
      if (url.endsWith('data/pokedex-details.json')) {
        return trailingPokedexDeferred.promise;
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    resetGameDataCache();
    await loadGameData();
    const abandonedDetailsPromise = ensurePokedexDetails();
    await flushMicrotasks();
    resetGameDataCache();

    trailingPokedexDeferred.resolve(jsonResponse(pokedexDetails));
    await abandonedDetailsPromise;
    await flushMicrotasks();

    const observer = createUseGameDataHarness(false);
    expect(observer.mount().data).toBeNull();
    expect(arePokedexDetailsLoaded()).toBe(false);
    expect(areMoveDetailsLoaded()).toBe(false);
    expect(areAbilityDetailsLoaded()).toBe(false);
    observer.unmount();
  });

  it('useGameData respects enabled=false, loads initial data, recovers from error via reload(), and syncs pre-effect hydration', async () => {
    const {
      pokedexCore,
      pokedexDetails,
      movesCore,
      movesDetails,
      abilitiesCore,
      abilitiesDetails,
      itemsCore,
    } = buildSplitFixtures();

    let failCoreLoad = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('data/pokedex-core.json')) {
        if (failCoreLoad) {
          return new Response('Service Unavailable', { status: 503 });
        }
        return jsonResponse(pokedexCore);
      }
      if (url.endsWith('data/pokedex-details.json')) {
        return jsonResponse(pokedexDetails);
      }
      if (url.endsWith('data/moves-core.json')) return jsonResponse(movesCore);
      if (url.endsWith('data/moves-details.json')) return jsonResponse(movesDetails);
      if (url.endsWith('data/typeChart.json')) return jsonResponse(typeChartJson);
      if (url.endsWith('data/abilities-core.json')) return jsonResponse(abilitiesCore);
      if (url.endsWith('data/abilities-details.json')) {
        return jsonResponse(abilitiesDetails);
      }
      if (url.endsWith('data/items-core.json')) return jsonResponse(itemsCore);
      return new Response('Not found', { status: 404 });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    // 1. enabled=false: does not fetch and is not loading
    const disabledHarness = createUseGameDataHarness(false);
    const disabledState = disabledHarness.mount();
    expect(disabledState.data).toBeNull();
    expect(disabledState.loading).toBe(false);
    expect(disabledState.error).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    disabledHarness.unmount();

    // 2. Initial load with enabled=true
    const loadHarness = createUseGameDataHarness(true);
    const initialState = loadHarness.mount();
    expect(initialState.data).toBeNull();
    expect(initialState.loading).toBe(true);
    expect(initialState.error).toBeNull();

    await vi.waitFor(() => {
      expect(loadHarness.current.loading).toBe(false);
    });
    expect(loadHarness.current.error).toBeNull();
    expect(loadHarness.current.data?.pokedex.length).toBe(canonicalPokedex.length);
    expect('descriptionIt' in (loadHarness.current.data?.items[0] ?? {})).toBe(false);
    loadHarness.unmount();

    // 3. Failure and reload()
    resetGameDataCache();
    failCoreLoad = true;
    const retryHarness = createUseGameDataHarness(true);
    retryHarness.mount();

    await vi.waitFor(() => {
      expect(retryHarness.current.error).toContain('HTTP 503');
    });
    expect(retryHarness.current.data).toBeNull();
    expect(retryHarness.current.loading).toBe(false);

    failCoreLoad = false;
    retryHarness.current.reload();
    expect(retryHarness.current.data).toBeNull();
    expect(retryHarness.current.error).toBeNull();
    expect(retryHarness.current.loading).toBe(true);

    await vi.waitFor(() => {
      expect(retryHarness.current.loading).toBe(false);
    });
    expect(retryHarness.current.error).toBeNull();
    expect(retryHarness.current.data?.pokedex.length).toBe(canonicalPokedex.length);
    retryHarness.unmount();

    // 4. Pre-effect hydration sync via useSyncExternalStore
    resetGameDataCache();
    await loadGameData();

    const hydrationHarness = createUseGameDataHarness(true);
    const preCommitState = hydrationHarness.renderOnly();
    expect(preCommitState.data?.speciesMap[canonicalPokedex[0].id].descriptionIt).toBe('');

    // Hydrate details BEFORE effects/subscription commit
    await ensurePokedexDetails();

    // Commit subscribes and reconciles the changed external snapshot synchronously
    hydrationHarness.commitEffects();
    expect(
      hydrationHarness.current.data?.speciesMap[canonicalPokedex[0].id].descriptionIt,
    ).toBe(canonicalPokedex[0].descriptionIt);
    expect(
      hydrationHarness.current.data?.speciesMap[canonicalPokedex[0].id].learnset,
    ).toEqual(canonicalPokedex[0].learnset);

    // Post-mount hydration continues to update the hook via subscription
    const sampleMoveWithFlavor = canonicalMoves.find((m) => Boolean(m.flavorIt))!;
    await ensureMoveDetails();
    expect(
      hydrationHarness.current.data?.movesMap[sampleMoveWithFlavor.id].flavorIt,
    ).toBe(sampleMoveWithFlavor.flavorIt);

    await ensureAbilityDetails();
    expect(
      hydrationHarness.current.data?.abilitiesMap[canonicalAbilities[0].id].descriptionIt,
    ).toBe(canonicalAbilities[0].descriptionIt);

    hydrationHarness.unmount();
  });

  it('emits 32 deterministic dex-number buckets in buildSplitDataPayloads() within gzip budget and covering all species', async () => {
    const urlSpecifier: string = 'node:url';
    const zlibSpecifier: string = 'node:zlib';
    const viteConfigSpecifier: string = '../../vite.config.ts';
    const { fileURLToPath } = (await import(/* @vite-ignore */ urlSpecifier)) as {
      fileURLToPath: (url: URL) => string;
    };
    const { gzipSync } = (await import(/* @vite-ignore */ zlibSpecifier)) as {
      gzipSync: (buf: string) => Uint8Array;
    };
    const {
      buildSplitDataPayloads,
      getPokedexDetailsBucketFilename,
      POKEDEX_DETAILS_BUCKET_COUNT: configBucketCount,
    } = (await import(/* @vite-ignore */ viteConfigSpecifier)) as {
      buildSplitDataPayloads: (publicDataDir: string) => Record<string, string>;
      getPokedexDetailsBucketFilename: (bucketIndex: number) => string;
      POKEDEX_DETAILS_BUCKET_COUNT: number;
    };

    expect(configBucketCount).toBe(POKEDEX_DETAILS_BUCKET_COUNT);

    const publicDataDir = fileURLToPath(
      new URL('../../public/data', import.meta.url),
    );
    const payloads = buildSplitDataPayloads(publicDataDir);

    const bucketMaps: PokedexDetailsMap[] = [];
    let maxGzipBytes = 0;
    let totalGzipBytes = 0;

    for (let i = 0; i < POKEDEX_DETAILS_BUCKET_COUNT; i += 1) {
      const filename = getPokedexDetailsBucketFilename(i);
      const raw = payloads[filename];
      expect(typeof raw).toBe('string');
      const parsed = JSON.parse(raw) as PokedexDetailsMap;
      expect(Object.keys(parsed).length).toBeGreaterThan(0);
      bucketMaps.push(parsed);

      const gzipBytes = gzipSync(raw).length;
      totalGzipBytes += gzipBytes;
      if (gzipBytes > maxGzipBytes) {
        maxGzipBytes = gzipBytes;
      }
    }

    // Max bucket gzip <= 9 KiB and average <= 8 KiB (>= 95% reduction vs monolithic ~211.6 KiB gzip)
    expect(maxGzipBytes).toBeLessThanOrEqual(9 * 1024);
    expect(totalGzipBytes / POKEDEX_DETAILS_BUCKET_COUNT).toBeLessThanOrEqual(
      8 * 1024,
    );

    const monolithicGzipBytes = gzipSync(payloads['pokedex-details.json']).length;
    const avgBucketGzipBytes = totalGzipBytes / POKEDEX_DETAILS_BUCKET_COUNT;
    expect(1 - avgBucketGzipBytes / monolithicGzipBytes).toBeGreaterThan(0.95);

    for (const canonical of canonicalPokedex) {
      const bucketIdx = getPokedexDetailsBucketIndex(canonical.dexNumber);
      const entry = bucketMaps[bucketIdx][canonical.id];
      expect(entry).toBeDefined();
      expect(entry.descriptionIt).toBe(canonical.descriptionIt);
      expect(entry.learnset).toEqual(canonical.learnset);
    }
  });

  it('ensureSpeciesDetails() fetches only target buckets, deduplicates concurrent calls, preserves cachedData identity, and notifies only matching subscribers', async () => {
    const {
      pokedexCore,
      movesCore,
      abilitiesCore,
      itemsCore,
    } = buildSplitFixtures();

    const buckets: PokedexDetailsMap[] = Array.from(
      { length: POKEDEX_DETAILS_BUCKET_COUNT },
      () => ({}),
    );
    for (const sp of canonicalPokedex) {
      const idx = getPokedexDetailsBucketIndex(sp.dexNumber);
      buckets[idx][sp.id] = {
        descriptionIt: sp.descriptionIt,
        learnset: sp.learnset,
      };
    }

    const bulbasaur = canonicalPokedex.find((s) => s.dexNumber === 1)!;
    const ivysaur = canonicalPokedex.find((s) => s.dexNumber === 2)!;
    const farSpecies = canonicalPokedex.find((s) => s.dexNumber >= 500)!;
    const bucketA = getPokedexDetailsBucketIndex(bulbasaur.dexNumber);
    const bucketB = getPokedexDetailsBucketIndex(farSpecies.dexNumber);
    expect(bucketA).toBe(getPokedexDetailsBucketIndex(ivysaur.dexNumber));
    expect(bucketA).not.toBe(bucketB);

    const requestedUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      requestedUrls.push(url);
      if (url.endsWith('data/pokedex-core.json')) return jsonResponse(pokedexCore);
      if (url.endsWith('data/moves-core.json')) return jsonResponse(movesCore);
      if (url.endsWith('data/typeChart.json')) return jsonResponse(typeChartJson);
      if (url.endsWith('data/abilities-core.json')) return jsonResponse(abilitiesCore);
      if (url.endsWith('data/items-core.json')) return jsonResponse(itemsCore);
      const bucketMatch = url.match(/data\/pokedex-details\/bucket-(\d{2})\.json$/);
      if (bucketMatch) {
        return jsonResponse(buckets[Number(bucketMatch[1])]);
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const coreData = await loadGameData();
    const corePokedexRef = coreData.pokedex;
    const coreSpeciesMapRef = coreData.speciesMap;

    // Mount a root useGameData subscriber + two isolated species subscribers
    const rootHarness = createUseGameDataHarness(true);
    rootHarness.mount();
    const rootDataBefore = rootHarness.current.data;

    let watchedARenders = 0;
    let watchedBRenders = 0;
    let watchedVersionRenders = 0;

    function createSpeciesWatcher(speciesId: string, onRender: () => void) {
      let latest: ReturnType<typeof useSpeciesDetails> = undefined;
      const runner: HookRunnerInstance = {
        cells: [],
        cursor: 0,
        unmounted: false,
        scheduleRerender: () => {
          if (runner.unmounted) return;
          renderAndCommit();
        },
      };
      function WatcherComponent() {
        onRender();
        return useSpeciesDetails(speciesId);
      }
      const renderAndCommit = () => {
        runner.cursor = 0;
        hookRuntime.current = runner;
        try {
          latest = WatcherComponent();
        } finally {
          hookRuntime.current = null;
        }
        for (const cell of runner.cells) {
          if (cell.kind === 'syncStore' && !cell.subscribed) {
            cell.subscribed = true;
            cell.unsubscribe = cell.subscribe(() => {
              if (runner.unmounted) return;
              if (!Object.is(cell.getSnapshot(), cell.renderedSnapshot)) {
                runner.scheduleRerender();
              }
            });
          }
        }
        return latest;
      };
      return {
        get current() {
          return latest;
        },
        mount: renderAndCommit,
        unmount: () => {
          runner.unmounted = true;
          for (const cell of runner.cells) {
            if (cell.kind === 'syncStore') cell.unsubscribe?.();
          }
        },
      };
    }

    function createVersionWatcher(speciesIds: readonly string[], onRender: () => void) {
      let latest = 0;
      const runner: HookRunnerInstance = {
        cells: [],
        cursor: 0,
        unmounted: false,
        scheduleRerender: () => {
          if (runner.unmounted) return;
          renderAndCommit();
        },
      };
      function VersionComponent() {
        onRender();
        return useSpeciesDetailsVersion(speciesIds);
      }
      const renderAndCommit = () => {
        runner.cursor = 0;
        hookRuntime.current = runner;
        try {
          latest = VersionComponent();
        } finally {
          hookRuntime.current = null;
        }
        for (const cell of runner.cells) {
          if (cell.kind === 'syncStore' && !cell.subscribed) {
            cell.subscribed = true;
            cell.unsubscribe = cell.subscribe(() => {
              if (runner.unmounted) return;
              if (!Object.is(cell.getSnapshot(), cell.renderedSnapshot)) {
                runner.scheduleRerender();
              }
            });
          }
        }
        return latest;
      };
      return {
        get current() {
          return latest;
        },
        mount: renderAndCommit,
        unmount: () => {
          runner.unmounted = true;
          for (const cell of runner.cells) {
            if (cell.kind === 'syncStore') cell.unsubscribe?.();
          }
        },
      };
    }

    const watcherA = createSpeciesWatcher(bulbasaur.id, () => {
      watchedARenders += 1;
    });
    const watcherB = createSpeciesWatcher(farSpecies.id, () => {
      watchedBRenders += 1;
    });
    const versionWatcherA = createVersionWatcher([bulbasaur.id, ivysaur.id], () => {
      watchedVersionRenders += 1;
    });

    watcherA.mount();
    watcherB.mount();
    versionWatcherA.mount();
    expect(watchedARenders).toBe(1);
    expect(watchedBRenders).toBe(1);
    expect(watchedVersionRenders).toBe(1);
    expect(areSpeciesDetailsLoaded([bulbasaur.id])).toBe(false);

    // Concurrent calls for two species in the same bucket trigger only 1 bucket fetch
    const [resA, resB] = await Promise.all([
      ensureSpeciesDetails([bulbasaur.id]),
      ensureSpeciesDetails([ivysaur.id]),
    ]);

    expect(resA[bulbasaur.id]?.descriptionIt).toBe(bulbasaur.descriptionIt);
    expect(resA[bulbasaur.id]?.learnset).toEqual(bulbasaur.learnset);
    expect(resB[ivysaur.id]?.learnset).toEqual(ivysaur.learnset);
    expect(areSpeciesDetailsLoaded([bulbasaur.id, ivysaur.id])).toBe(true);
    expect(areSpeciesDetailsLoaded([farSpecies.id])).toBe(false);
    expect(getSpeciesDetails(bulbasaur.id)?.descriptionIt).toBe(
      bulbasaur.descriptionIt,
    );
    expect(
      resolveSpeciesWithDetails(coreData.speciesMap[bulbasaur.id]).learnset,
    ).toEqual(bulbasaur.learnset);

    // Never fetched monolithic pokedex-details.json; fetched bucketA exactly once
    expect(
      requestedUrls.some((u) => u.endsWith('data/pokedex-details.json')),
    ).toBe(false);
    expect(
      requestedUrls.filter((u) => u.endsWith(getPokedexDetailsBucketPath(bucketA)))
        .length,
    ).toBe(1);

    // Subsequent call for already-loaded bucket triggers zero additional fetches
    await ensureSpeciesDetails([bulbasaur.id, ivysaur.id]);
    expect(
      requestedUrls.filter((u) => u.endsWith(getPokedexDetailsBucketPath(bucketA)))
        .length,
    ).toBe(1);

    // cachedData, pokedex, and speciesMap references are completely unchanged
    const afterData = await loadGameData();
    expect(afterData).toBe(coreData);
    expect(afterData.pokedex).toBe(corePokedexRef);
    expect(afterData.speciesMap).toBe(coreSpeciesMapRef);
    expect(rootHarness.current.data).toBe(rootDataBefore);

    // Only watcherA and versionWatcherA re-rendered; watcherB (different bucket) did NOT
    expect(watchedARenders).toBe(2);
    expect(watchedVersionRenders).toBe(2);
    expect(watchedBRenders).toBe(1);
    expect(watcherA.current?.descriptionIt).toBe(bulbasaur.descriptionIt);
    expect(watcherB.current).toBeUndefined();

    watcherA.unmount();
    watcherB.unmount();
    versionWatcherA.unmount();
    rootHarness.unmount();
  });

  it('retries failed bucket fetches cleanly and discards stale bucket fetches after resetGameDataCache()', async () => {
    const {
      pokedexCore,
      movesCore,
      abilitiesCore,
      itemsCore,
    } = buildSplitFixtures();

    const bulbasaur = canonicalPokedex.find((s) => s.dexNumber === 1)!;
    const bucketIndex = getPokedexDetailsBucketIndex(bulbasaur.dexNumber);
    const bucketPath = getPokedexDetailsBucketPath(bucketIndex);
    const bucketPayload: PokedexDetailsMap = {
      [bulbasaur.id]: {
        descriptionIt: bulbasaur.descriptionIt,
        learnset: bulbasaur.learnset,
      },
    };

    let attempts = 0;
    const staleDeferred = createDeferred<Response>();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('data/pokedex-core.json')) return jsonResponse(pokedexCore);
      if (url.endsWith('data/moves-core.json')) return jsonResponse(movesCore);
      if (url.endsWith('data/typeChart.json')) return jsonResponse(typeChartJson);
      if (url.endsWith('data/abilities-core.json')) return jsonResponse(abilitiesCore);
      if (url.endsWith('data/items-core.json')) return jsonResponse(itemsCore);
      if (url.endsWith(bucketPath)) {
        attempts += 1;
        if (attempts === 1) {
          return new Response('Service Unavailable', { status: 503 });
        }
        if (attempts === 2) {
          return jsonResponse(bucketPayload);
        }
        if (attempts === 3) {
          return staleDeferred.promise;
        }
        return jsonResponse(bucketPayload);
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    await loadGameData();

    // 1. Network failure clears in-flight promise and retries cleanly
    await expect(ensureSpeciesDetails([bulbasaur.id])).rejects.toThrow('HTTP 503');
    expect(areSpeciesDetailsLoaded([bulbasaur.id])).toBe(false);

    const recovered = await ensureSpeciesDetails([bulbasaur.id]);
    expect(attempts).toBe(2);
    expect(areSpeciesDetailsLoaded([bulbasaur.id])).toBe(true);
    expect(recovered[bulbasaur.id]?.descriptionIt).toBe(bulbasaur.descriptionIt);

    // 2. Stale bucket completion after resetGameDataCache() is discarded
    resetGameDataCache();
    expect(areSpeciesDetailsLoaded([bulbasaur.id])).toBe(false);
    expect(getSpeciesDetails(bulbasaur.id)).toBeUndefined();

    await loadGameData();
    const stalePromise = ensureSpeciesDetails([bulbasaur.id]);
    await flushMicrotasks();

    resetGameDataCache();
    staleDeferred.resolve(
      jsonResponse({
        [bulbasaur.id]: {
          descriptionIt: 'STALE',
          learnset: [],
        },
      }),
    );
    await stalePromise;
    await flushMicrotasks();

    expect(getSpeciesDetails(bulbasaur.id)).toBeUndefined();
    expect(areSpeciesDetailsLoaded([bulbasaur.id])).toBe(false);
  });

  it('resolves all canonical engine fallback slug sets against public/data JSON datasets', () => {
    const moveIds = new Set(canonicalMoves.map((move) => move.id));
    const itemIds = new Set(canonicalItems.map((item) => item.id));

    for (const moveSet of [
      SOUND_FALLBACK_IDS,
      PUNCH_FALLBACK_IDS,
      BULLET_FALLBACK_IDS,
      WIND_FALLBACK_IDS,
      MOVE_FORMULA_CANONICAL_IDS,
    ]) {
      const missing = [...moveSet].filter((id) => !moveIds.has(id));
      expect(missing).toEqual([]);
    }

    for (const itemSet of [
      CHOICE_ITEM_IDS,
      BATTLE_HEAL_CAP_EXEMPT_IDS,
      NEXT_DAY_HEAL_LOCK_IDS,
      SAFETY_GOGGLES_SLUGS,
    ]) {
      const missing = [...itemSet].filter((id) => !itemIds.has(id));
      expect(missing).toEqual([]);
    }

    for (const item of canonicalItems) {
      expect(typeof item.descriptionIt).toBe('string');
      expect((item.descriptionIt ?? '').length).toBeGreaterThan(0);
    }
  });

  it('gates EN overlay loading on enabled=false and fetches only 4 data/en/*-core.json files when enabled=true in EN mode', async () => {
    resetEnDataOverlayForTests();
    setLanguage('en');

    const {
      pokedexCore,
      movesCore,
      abilitiesCore,
      itemsCore,
    } = buildSplitFixtures();
    const requestedUrls: string[] = [];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      requestedUrls.push(url);
      if (url.endsWith('data/pokedex-core.json')) return jsonResponse(pokedexCore);
      if (url.endsWith('data/moves-core.json')) return jsonResponse(movesCore);
      if (url.endsWith('data/typeChart.json')) return jsonResponse(typeChartJson);
      if (url.endsWith('data/abilities-core.json')) return jsonResponse(abilitiesCore);
      if (url.endsWith('data/items-core.json')) return jsonResponse(itemsCore);
      if (url.endsWith('data/en/pokedex-core.json')) {
        return jsonResponse({
          bulbasaur: {
            name: 'Bulbasaur',
            evolutionInfo: 'Evolutive Stage: First.',
          },
        });
      }
      if (url.endsWith('data/en/moves-core.json')) {
        return jsonResponse({
          abbagliante: { name: 'Luster Purge', effect: 'Single Target.' },
        });
      }
      if (url.endsWith('data/en/abilities-core.json')) {
        return jsonResponse({
          acceleratore: { name: 'Speed Boost', effect: 'Raises Dexterity.' },
        });
      }
      if (url.endsWith('data/en/items-core.json')) {
        return jsonResponse({
          'poke-ball': { name: 'Poké Ball', effect: '4 dice seal.' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    try {
      // 1. WelcomeRoleScreen: enabled=false with lang='en' must trigger zero data/en/ requests
      const welcomeHarness = createUseGameDataHarness(false);
      welcomeHarness.mount();
      await flushMicrotasks();
      expect(requestedUrls.filter((u) => u.includes('data/en/'))).toEqual([]);
      welcomeHarness.unmount();

      // 2. Active session: enabled=true with lang='en' fetches only the 4 data/en/*-core.json files
      const activeHarness = createUseGameDataHarness(true);
      activeHarness.mount();
      await vi.waitFor(() => {
        expect(activeHarness.current.loading).toBe(false);
      });
      await flushMicrotasks();

      const enUrls = requestedUrls.filter((u) => u.includes('data/en/'));
      expect(enUrls.length).toBe(4);
      expect(enUrls.some((u) => u.endsWith('data/en/pokedex-core.json'))).toBe(true);
      expect(enUrls.some((u) => u.endsWith('data/en/moves-core.json'))).toBe(true);
      expect(enUrls.some((u) => u.endsWith('data/en/abilities-core.json'))).toBe(true);
      expect(enUrls.some((u) => u.endsWith('data/en/items-core.json'))).toBe(true);
      expect(enUrls.some((u) => u.includes('details'))).toBe(false);
      expect(getEnDataOverlay().species.bulbasaur?.evolutionInfo).toBe(
        'Evolutive Stage: First.',
      );
      expect(getEnDataOverlay().species.bulbasaur?.dexEntry).toBeUndefined();
      activeHarness.unmount();
    } finally {
      resetEnDataOverlayForTests();
      resetLanguageStoreForTests();
    }
  });

  it('fetches matching EN bucket, move, and ability details in parallel in EN mode and backfills already-loaded IT detail domains when switching IT -> EN', async () => {
    resetEnDataOverlayForTests();
    setLanguage('it');

    const {
      pokedexCore,
      movesCore,
      movesDetails,
      abilitiesCore,
      abilitiesDetails,
      itemsCore,
    } = buildSplitFixtures();

    const bulbasaur = canonicalPokedex.find((s) => s.dexNumber === 1)!;
    const bucketIdx = getPokedexDetailsBucketIndex(bulbasaur.dexNumber);
    const itBucketPath = getPokedexDetailsBucketPath(bucketIdx);
    const enBucketPath = getEnPokedexDetailsBucketPath(bucketIdx);
    const requestedUrls: string[] = [];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      requestedUrls.push(url);
      if (url.endsWith('data/pokedex-core.json')) return jsonResponse(pokedexCore);
      if (url.endsWith('data/moves-core.json')) return jsonResponse(movesCore);
      if (url.endsWith('data/moves-details.json')) return jsonResponse(movesDetails);
      if (url.endsWith('data/typeChart.json')) return jsonResponse(typeChartJson);
      if (url.endsWith('data/abilities-core.json')) return jsonResponse(abilitiesCore);
      if (url.endsWith('data/abilities-details.json')) return jsonResponse(abilitiesDetails);
      if (url.endsWith('data/items-core.json')) return jsonResponse(itemsCore);
      if (url.endsWith(itBucketPath)) {
        return jsonResponse({
          [bulbasaur.id]: {
            descriptionIt: bulbasaur.descriptionIt,
            learnset: bulbasaur.learnset,
          },
        });
      }
      if (url.endsWith('data/en/pokedex-core.json')) {
        return jsonResponse({
          [bulbasaur.id]: {
            name: 'Bulbasaur',
            evolutionInfo: 'Evolutive Stage: First.',
          },
        });
      }
      if (url.endsWith('data/en/moves-core.json')) {
        return jsonResponse({
          abbagliante: { name: 'Luster Purge', effect: 'Single Target.' },
        });
      }
      if (url.endsWith('data/en/abilities-core.json')) {
        return jsonResponse({
          acceleratore: { name: 'Speed Boost', effect: 'Raises Dexterity.' },
        });
      }
      if (url.endsWith('data/en/items-core.json')) {
        return jsonResponse({
          'poke-ball': { name: 'Poké Ball', effect: '4 dice seal.' },
        });
      }
      if (url.endsWith(enBucketPath)) {
        return jsonResponse({
          [bulbasaur.id]: 'It carries a seed on its back.',
        });
      }
      if (url.endsWith('data/en/moves-details.json')) {
        return jsonResponse({
          abbagliante: 'Blinding light beam.',
        });
      }
      if (url.endsWith('data/en/abilities-details.json')) {
        return jsonResponse({
          acceleratore: 'Gets faster every round.',
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    try {
      // 1. Mount in IT mode and load species bucket, move details, and ability details
      const harness = createUseGameDataHarness(true);
      harness.mount();
      await vi.waitFor(() => {
        expect(harness.current.loading).toBe(false);
      });

      await ensureSpeciesDetails([bulbasaur.id]);
      await ensureMoveDetails();
      await ensureAbilityDetails();

      // Zero EN requests while in IT mode
      expect(requestedUrls.filter((u) => u.includes('data/en/'))).toEqual([]);

      // 2. Switch from IT to EN mid-session -> automatically hydrates core + already-loaded detail domains
      setLanguage('en');
      await vi.waitFor(() => {
        expect(getEnDataOverlay().species[bulbasaur.id]?.dexEntry).toBe(
          'It carries a seed on its back.',
        );
        expect(getEnDataOverlay().moves.abbagliante?.description).toBe(
          'Blinding light beam.',
        );
        expect(getEnDataOverlay().abilities.acceleratore?.description).toBe(
          'Gets faster every round.',
        );
      });

      expect(
        requestedUrls.filter((u) => u.endsWith(enBucketPath)).length,
      ).toBe(1);
      expect(
        requestedUrls.filter((u) => u.endsWith('data/en/moves-details.json'))
          .length,
      ).toBe(1);
      expect(
        requestedUrls.filter((u) =>
          u.endsWith('data/en/abilities-details.json'),
        ).length,
      ).toBe(1);
      expect(
        requestedUrls.some((u) => u.endsWith('data/en/pokedex-details.json')),
      ).toBe(false);

      // 3. Direct calls in EN mode from a fresh cache load EN detail files in parallel and deduplicate
      harness.unmount();
      resetGameDataCache();
      resetEnDataOverlayForTests();
      requestedUrls.length = 0;

      await loadGameData();
      await Promise.all([
        ensureSpeciesDetails([bulbasaur.id]),
        ensureSpeciesDetails([bulbasaur.id]),
      ]);
      await Promise.all([ensureMoveDetails(), ensureMoveDetails()]);
      await Promise.all([ensureAbilityDetails(), ensureAbilityDetails()]);

      expect(
        requestedUrls.filter((u) => u.endsWith(enBucketPath)).length,
      ).toBe(1);
      expect(
        requestedUrls.filter((u) => u.endsWith('data/en/moves-details.json'))
          .length,
      ).toBe(1);
      expect(
        requestedUrls.filter((u) =>
          u.endsWith('data/en/abilities-details.json'),
        ).length,
      ).toBe(1);
      expect(getEnDataOverlay().species[bulbasaur.id]?.dexEntry).toBe(
        'It carries a seed on its back.',
      );
      expect(getEnDataOverlay().moves.abbagliante?.description).toBe(
        'Blinding light beam.',
      );
      expect(getEnDataOverlay().abilities.acceleratore?.description).toBe(
        'Gets faster every round.',
      );
    } finally {
      resetEnDataOverlayForTests();
      resetLanguageStoreForTests();
    }
  });

  it('splits public/data/en/*.json in buildSplitDataPayloads() into compact core, details, and 32 buckets and validates them in check-eager-bundle.mjs', async () => {
    const fsSpecifier: string = 'node:fs';
    const osSpecifier: string = 'node:os';
    const pathSpecifier: string = 'node:path';
    const urlSpecifier: string = 'node:url';
    const zlibSpecifier: string = 'node:zlib';
    const viteConfigSpecifier: string = '../../vite.config.ts';
    const checkerSpecifier: string = '../../scripts/check-eager-bundle.mjs';

    const fs = (await import(/* @vite-ignore */ fsSpecifier)) as {
      mkdirSync: (p: string, opts?: { recursive?: boolean }) => void;
      mkdtempSync: (prefix: string) => string;
      rmSync: (p: string, opts?: { recursive?: boolean; force?: boolean }) => void;
      unlinkSync: (p: string) => void;
      writeFileSync: (p: string, data: string, encoding?: 'utf8') => void;
    };
    const os = (await import(/* @vite-ignore */ osSpecifier)) as {
      tmpdir: () => string;
    };
    const path = (await import(/* @vite-ignore */ pathSpecifier)) as {
      dirname: (p: string) => string;
      join: (...paths: string[]) => string;
    };
    const { fileURLToPath } = (await import(/* @vite-ignore */ urlSpecifier)) as {
      fileURLToPath: (url: URL) => string;
    };
    const { gzipSync } = (await import(/* @vite-ignore */ zlibSpecifier)) as {
      gzipSync: (buf: string) => Uint8Array;
    };
    const {
      buildSplitDataPayloads,
      getEnPokedexDetailsBucketFilename,
    } = (await import(/* @vite-ignore */ viteConfigSpecifier)) as {
      buildSplitDataPayloads: (publicDataDir: string) => Record<string, string>;
      getEnPokedexDetailsBucketFilename: (bucketIndex: number) => string;
    };
    const checker = (await import(/* @vite-ignore */ checkerSpecifier)) as {
      REQUIRED_EN_SPLIT_DATA_FILES: string[];
      FORBIDDEN_RAW_EN_DATA_FILES: string[];
      checkBuildIntegrity: (
        distDir: string,
        options?: { requireEnOverlay?: boolean },
      ) => { ok: boolean; errors: string[]; summary: string };
    };

    const publicDataDir = fileURLToPath(
      new URL('../../public/data', import.meta.url),
    );
    const payloads = buildSplitDataPayloads(publicDataDir);

    // Raw EN source files must not be emitted; items-details.json is intentionally omitted
    expect(payloads['en/pokedex.json']).toBeUndefined();
    expect(payloads['en/moves.json']).toBeUndefined();
    expect(payloads['en/abilities.json']).toBeUndefined();
    expect(payloads['en/items.json']).toBeUndefined();
    expect(payloads['en/items-details.json']).toBeUndefined();

    // Verify core EN payloads strip lazy narrative fields while keeping startup fields
    const enPokedexCore = JSON.parse(payloads['en/pokedex-core.json'] ?? '{}') as Record<
      string,
      Record<string, unknown>
    >;
    const enMovesCore = JSON.parse(payloads['en/moves-core.json'] ?? '{}') as Record<
      string,
      Record<string, unknown>
    >;
    const enAbilitiesCore = JSON.parse(
      payloads['en/abilities-core.json'] ?? '{}',
    ) as Record<string, Record<string, unknown>>;
    const enItemsCore = JSON.parse(payloads['en/items-core.json'] ?? '{}') as Record<
      string,
      Record<string, unknown>
    >;

    expect(Object.keys(enPokedexCore).length).toBeGreaterThan(0);
    for (const entry of Object.values(enPokedexCore)) {
      expect('dexEntry' in entry).toBe(false);
    }
    expect(enPokedexCore.bulbasaur?.evolutionInfo).toBeTruthy();

    for (const entry of Object.values(enMovesCore)) {
      expect('description' in entry).toBe(false);
    }
    for (const entry of Object.values(enAbilitiesCore)) {
      expect('description' in entry).toBe(false);
    }
    for (const entry of Object.values(enItemsCore)) {
      expect('description' in entry).toBe(false);
    }

    // Verify all 32 EN buckets are non-empty and compact
    let maxEnBucketGzip = 0;
    for (let i = 0; i < POKEDEX_DETAILS_BUCKET_COUNT; i += 1) {
      const raw = payloads[getEnPokedexDetailsBucketFilename(i)];
      expect(typeof raw).toBe('string');
      const parsed = JSON.parse(raw ?? '{}') as Record<string, string>;
      expect(Object.keys(parsed).length).toBeGreaterThan(0);
      const gz = gzipSync(raw ?? '').length;
      if (gz > maxEnBucketGzip) maxEnBucketGzip = gz;
    }
    expect(maxEnBucketGzip).toBeLessThanOrEqual(6 * 1024);

    // Verify check-eager-bundle.mjs passes with split EN outputs and fails on leftover raw EN files
    const tempDist = fs.mkdtempSync(path.join(os.tmpdir(), 'pokerole-en-split-'));
    try {
      const assetsDir = path.join(tempDist, 'assets');
      const dataDir = path.join(tempDist, 'data');
      fs.mkdirSync(assetsDir, { recursive: true });
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(
        path.join(tempDist, 'index.html'),
        '<!doctype html><html><head><script type="module" src="./assets/index-test.js"></script><link rel="stylesheet" href="./assets/index-test.css" /></head></html>',
        'utf8',
      );
      fs.writeFileSync(path.join(assetsDir, 'index-test.js'), 'console.log(1);', 'utf8');
      fs.writeFileSync(path.join(assetsDir, 'index-test.css'), 'body{}', 'utf8');

      for (const [relFile, content] of Object.entries(payloads)) {
        const target = path.join(dataDir, relFile);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content, 'utf8');
      }

      const okRes = checker.checkBuildIntegrity(tempDist, {
        requireEnOverlay: true,
      });
      expect(okRes.ok).toBe(true);
      expect(okRes.summary).toContain(
        `${checker.REQUIRED_EN_SPLIT_DATA_FILES.length} split EN JSON files`,
      );

      // Leftover raw dist/data/en/pokedex.json must fail checkBuildIntegrity
      fs.writeFileSync(
        path.join(dataDir, 'en', 'pokedex.json'),
        '{"bulbasaur":{"dexEntry":"raw"}}',
        'utf8',
      );
      const rawFail = checker.checkBuildIntegrity(tempDist, {
        requireEnOverlay: true,
      });
      expect(rawFail.ok).toBe(false);
      expect(rawFail.errors.join('\n')).toContain('data/en/pokedex.json');
      fs.unlinkSync(path.join(dataDir, 'en', 'pokedex.json'));

      // Missing split EN bucket must fail checkBuildIntegrity
      fs.unlinkSync(path.join(dataDir, 'en', 'pokedex-details', 'bucket-00.json'));
      const missingFail = checker.checkBuildIntegrity(tempDist, {
        requireEnOverlay: true,
      });
      expect(missingFail.ok).toBe(false);
      expect(missingFail.errors.join('\n')).toContain(
        'data/en/pokedex-details/bucket-00.json',
      );
    } finally {
      fs.rmSync(tempDist, { recursive: true, force: true });
    }
  });
});
