import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import abilitiesJson from '../../public/data/abilities.json';
import itemsJson from '../../public/data/items.json';
import movesJson from '../../public/data/moves.json';
import pokedexJson from '../../public/data/pokedex.json';
import typeChartJson from '../../public/data/typeChart.json';
import type { AbilityData, ItemData, MoveData, PokemonSpecies } from '../types';
import {
  areAbilityDetailsLoaded,
  areMoveDetailsLoaded,
  arePokedexDetailsLoaded,
  ensureAbilityDetails,
  ensureMoveDetails,
  ensurePokedexDetails,
  loadGameData,
  resetGameDataCache,
  type AbilityDetailsMap,
  type MoveDetailsMap,
  type PokedexDetailsMap,
} from './useGameData';

const canonicalPokedex = pokedexJson as PokemonSpecies[];
const canonicalMoves = movesJson as MoveData[];
const canonicalAbilities = abilitiesJson as AbilityData[];
const canonicalItems = itemsJson as ItemData[];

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
      expect(item.descriptionIt).toBe('');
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
});
