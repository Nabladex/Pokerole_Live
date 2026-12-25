import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import abilitiesJson from '../../public/data/abilities.json';
import itemsJson from '../../public/data/items.json';
import movesJson from '../../public/data/moves.json';
import pokedexJson from '../../public/data/pokedex.json';
import typeChartJson from '../../public/data/typeChart.json';
import type { PokemonSpecies } from '../types';
import {
  arePokedexDetailsLoaded,
  ensurePokedexDetails,
  loadGameData,
  resetGameDataCache,
  type PokedexDetailsMap,
} from './useGameData';

const canonicalPokedex = pokedexJson as PokemonSpecies[];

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
  return { pokedexCore, pokedexDetails };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('useGameData split loading and ensurePokedexDetails', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetGameDataCache();
  });

  afterEach(() => {
    resetGameDataCache();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('loads pokedex-core.json with empty details and reproduces every canonical species descriptionIt and learnset after ensurePokedexDetails()', async () => {
    const { pokedexCore, pokedexDetails } = buildSplitFixtures();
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
      if (url.endsWith('data/moves.json')) {
        return jsonResponse(movesJson);
      }
      if (url.endsWith('data/typeChart.json')) {
        return jsonResponse(typeChartJson);
      }
      if (url.endsWith('data/abilities.json')) {
        return jsonResponse(abilitiesJson);
      }
      if (url.endsWith('data/items.json')) {
        return jsonResponse(itemsJson);
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const coreData = await loadGameData();

    expect(requestedUrls.some((u) => u.endsWith('data/pokedex-core.json'))).toBe(true);
    expect(requestedUrls.some((u) => u.endsWith('data/pokedex.json'))).toBe(false);
    expect(requestedUrls.some((u) => u.endsWith('data/pokedex-details.json'))).toBe(false);
    expect(arePokedexDetailsLoaded()).toBe(false);
    expect(coreData.pokedex.length).toBe(canonicalPokedex.length);
    expect(Object.keys(coreData.speciesMap).length).toBe(canonicalPokedex.length);
    expect(coreData.moves.length).toBe(movesJson.length);
    expect(coreData.abilities.length).toBe(abilitiesJson.length);
    expect(coreData.items.length).toBe(itemsJson.length);

    for (const sp of coreData.pokedex) {
      expect(sp.descriptionIt).toBe('');
      expect(sp.learnset).toEqual([]);
    }

    // Deduplicate concurrent ensurePokedexDetails calls
    const [hydratedA, hydratedB] = await Promise.all([
      ensurePokedexDetails(),
      ensurePokedexDetails(),
    ]);

    expect(hydratedA).toBe(hydratedB);
    expect(arePokedexDetailsLoaded()).toBe(true);
    expect(
      requestedUrls.filter((u) => u.endsWith('data/pokedex-details.json')).length,
    ).toBe(1);

    // Subsequent call after completion should return cached data without refetching
    const hydratedC = await ensurePokedexDetails();
    expect(hydratedC).toBe(hydratedA);
    expect(
      requestedUrls.filter((u) => u.endsWith('data/pokedex-details.json')).length,
    ).toBe(1);

    // Verify exact reproduction of every canonical species descriptionIt and learnset
    expect(hydratedA.pokedex.length).toBe(canonicalPokedex.length);
    for (const canonical of canonicalPokedex) {
      const hydrated = hydratedA.speciesMap[canonical.id];
      expect(hydrated).toBeDefined();
      expect(hydrated.descriptionIt).toBe(canonical.descriptionIt);
      expect(hydrated.learnset).toEqual(canonical.learnset);
    }
  });

  it('clears the in-flight promise on network failure so ensurePokedexDetails() retries cleanly', async () => {
    const { pokedexCore, pokedexDetails } = buildSplitFixtures();
    let detailsAttempts = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.endsWith('data/pokedex-core.json')) {
        return jsonResponse(pokedexCore);
      }
      if (url.endsWith('data/pokedex-details.json')) {
        detailsAttempts += 1;
        if (detailsAttempts === 1) {
          return new Response('Service Unavailable', { status: 503 });
        }
        return jsonResponse(pokedexDetails);
      }
      if (url.endsWith('data/moves.json')) {
        return jsonResponse(movesJson);
      }
      if (url.endsWith('data/typeChart.json')) {
        return jsonResponse(typeChartJson);
      }
      if (url.endsWith('data/abilities.json')) {
        return jsonResponse(abilitiesJson);
      }
      if (url.endsWith('data/items.json')) {
        return jsonResponse(itemsJson);
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    await loadGameData();
    await expect(ensurePokedexDetails()).rejects.toThrow('HTTP 503');
    expect(arePokedexDetailsLoaded()).toBe(false);

    const hydrated = await ensurePokedexDetails();
    expect(detailsAttempts).toBe(2);
    expect(arePokedexDetailsLoaded()).toBe(true);
    expect(hydrated.speciesMap[canonicalPokedex[0].id].learnset).toEqual(
      canonicalPokedex[0].learnset,
    );
    expect(hydrated.speciesMap[canonicalPokedex[0].id].descriptionIt).toBe(
      canonicalPokedex[0].descriptionIt,
    );
  });
});
