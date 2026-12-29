import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureEnAbilityDetailsLoaded,
  ensureEnDataOverlayLoaded,
  ensureEnMoveDetailsLoaded,
  ensureEnPokedexDetailsLoaded,
  ensureEnSpeciesDetailsBucketsLoaded,
  getEnDataOverlay,
  getEnDataOverlayVersion,
  getEnPokedexDetailsBucketPath,
  resetEnDataOverlayForTests,
  setEnDataOverlayForTests,
  subscribeEnDataOverlay,
} from './dataOverlay';
import {
  getLocalizedAbilityEffect,
  getLocalizedAbilityName,
  getLocalizedItemDescription,
  getLocalizedItemEffect,
  getLocalizedItemName,
  getLocalizedMoveEffect,
  getLocalizedMoveName,
  getLocalizedPokemonDisplayName,
  getLocalizedSpeciesDescription,
  getLocalizedSpeciesEvolutionInfo,
  getLocalizedSpeciesName,
} from './gameData';
import {
  ATTRIBUTE_LABELS,
  CONTEST_CATEGORY_DESCRIPTIONS,
  CONTEST_CATEGORY_LABELS,
  ITEM_CATEGORY_LABELS,
  MOVE_CATEGORY_LABELS,
  RANK_LABELS,
  SKILL_LABELS,
  STATUS_LABELS,
  TERRAIN_LABELS,
  TYPE_LABELS,
  WEATHER_LABELS,
  getLocalizedAttributeLabel,
  getLocalizedContestCategoryDescription,
  getLocalizedContestCategoryLabel,
  getLocalizedItemCategoryLabel,
  getLocalizedMoveCategoryLabel,
  getLocalizedRankLabel,
  getLocalizedSkillLabel,
  getLocalizedStatusLabel,
  getLocalizedTerrainLabel,
  getLocalizedTypeLabel,
  getLocalizedWeatherLabel,
} from './rulesLabels';

afterEach(() => {
  resetEnDataOverlayForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('gameData localization helpers', () => {
  const species = {
    id: 'bulbasaur',
    name: 'Bulbasaur',
    descriptionIt: 'Porta un seme sulla schiena.',
    evolutionInfoIt: 'Stadio Evolutivo: Base. Tempo di Evoluzione: Medio.',
  };
  const move = {
    id: 'abbagliante',
    name: 'Abbagliante',
    nameIt: 'Abbagliante',
    effectIt: 'Bersaglio Singolo. Riduce la Difesa Speciale.',
  };
  const ability = {
    id: 'acceleratore',
    name: 'Acceleratore',
    nameIt: 'Acceleratore',
    effectIt: 'Aumenta la Destrezza alla fine del round.',
    descriptionIt: 'Diventa sempre più veloce.',
  };
  const item = {
    id: 'great-ball',
    nameIt: 'Mega Ball',
    effectIt: 'Sigillo da 6 dadi.',
    descriptionIt: 'Una sfera più robusta.',
  };

  it('returns Italian values in IT mode', () => {
    expect(getLocalizedSpeciesName(species, 'it')).toBe('Bulbasaur');
    expect(getLocalizedSpeciesDescription(species, 'it')).toBe(
      'Porta un seme sulla schiena.',
    );
    expect(getLocalizedSpeciesEvolutionInfo(species, 'it')).toBe(
      'Stadio Evolutivo: Base. Tempo di Evoluzione: Medio.',
    );
    expect(getLocalizedMoveName(move, 'it')).toBe('Abbagliante');
    expect(getLocalizedMoveEffect(move, 'it')).toBe(
      'Bersaglio Singolo. Riduce la Difesa Speciale.',
    );
    expect(getLocalizedAbilityName(ability, 'it')).toBe('Acceleratore');
    expect(getLocalizedAbilityEffect(ability, 'it')).toBe(
      'Aumenta la Destrezza alla fine del round.',
    );
    expect(getLocalizedItemName(item, 'it')).toBe('Mega Ball');
    expect(getLocalizedItemEffect(item, 'it')).toBe('Sigillo da 6 dadi.');
    expect(getLocalizedItemDescription(item, 'it')).toBe(
      'Una sfera più robusta.',
    );
  });

  it('uses EN overlay values when available in EN mode', () => {
    setEnDataOverlayForTests({
      species: {
        bulbasaur: {
          name: 'Bulbasaur (EN)',
          dexEntry: 'It carries a seed on its back.',
          evolutionInfo: 'Evolutive Stage: First. Evolution Time: Medium.',
        },
      },
      moves: {
        abbagliante: {
          name: 'Luster Purge',
          effect: 'Single Target. Lowers Special Defense.',
        },
      },
      abilities: {
        acceleratore: {
          name: 'Speed Boost',
          effect: 'Raises Dexterity at the end of the round.',
        },
      },
      items: {
        'great-ball': {
          name: 'Great Ball',
          description: 'A sturdier barrier protects the seal.',
          effect: '6 dice seal.',
        },
      },
    });

    expect(getLocalizedSpeciesName(species, 'en')).toBe('Bulbasaur (EN)');
    expect(getLocalizedSpeciesDescription(species, 'en')).toBe(
      'It carries a seed on its back.',
    );
    expect(getLocalizedSpeciesEvolutionInfo(species, 'en')).toBe(
      'Evolutive Stage: First. Evolution Time: Medium.',
    );
    expect(getLocalizedMoveName(move, 'en')).toBe('Luster Purge');
    expect(getLocalizedMoveEffect(move, 'en')).toBe(
      'Single Target. Lowers Special Defense.',
    );
    expect(getLocalizedAbilityName(ability, 'en')).toBe('Speed Boost');
    expect(getLocalizedAbilityEffect(ability, 'en')).toBe(
      'Raises Dexterity at the end of the round.',
    );
    expect(getLocalizedItemName(item, 'en')).toBe('Great Ball');
    expect(getLocalizedItemEffect(item, 'en')).toBe('6 dice seal.');
    expect(getLocalizedItemDescription(item, 'en')).toBe(
      'A sturdier barrier protects the seal.',
    );
  });

  it('falls back cleanly to IT / base fields when EN overlay is empty or partial', () => {
    setEnDataOverlayForTests({
      moves: {
        abbagliante: {
          name: '   ',
        },
      },
    });

    expect(getLocalizedSpeciesName(species, 'en')).toBe('Bulbasaur');
    expect(getLocalizedSpeciesDescription(species, 'en')).toBe(
      'Porta un seme sulla schiena.',
    );
    expect(getLocalizedSpeciesEvolutionInfo(species, 'en')).toBe(
      'Stadio Evolutivo: Base. Tempo di Evoluzione: Medio.',
    );
    expect(getLocalizedMoveName(move, 'en')).toBe('Abbagliante');
    expect(getLocalizedMoveEffect(move, 'en')).toBe(
      'Bersaglio Singolo. Riduce la Difesa Speciale.',
    );
    expect(getLocalizedAbilityName(ability, 'en')).toBe('Acceleratore');
    expect(getLocalizedAbilityEffect(ability, 'en')).toBe(
      'Aumenta la Destrezza alla fine del round.',
    );
    expect(getLocalizedItemName(item, 'en')).toBe('Mega Ball');
    expect(getLocalizedItemEffect(item, 'en')).toBe('Sigillo da 6 dadi.');
    expect(getLocalizedItemDescription(item, 'en')).toBe(
      'Una sfera più robusta.',
    );
  });

  it('handles null/undefined entities without returning undefined', () => {
    expect(getLocalizedSpeciesName(null, 'en')).toBe('');
    expect(getLocalizedSpeciesDescription(undefined, 'it')).toBe('');
    expect(getLocalizedSpeciesEvolutionInfo(null, 'en')).toBe('');
    expect(getLocalizedMoveName(null, 'en')).toBe('');
    expect(getLocalizedMoveEffect(undefined, 'en')).toBe('');
    expect(getLocalizedAbilityName(null, 'it')).toBe('');
    expect(getLocalizedAbilityEffect(undefined, 'en')).toBe('');
    expect(getLocalizedItemName(null, 'en')).toBe('');
    expect(getLocalizedItemEffect(undefined, 'it')).toBe('');
    expect(getLocalizedItemDescription(null, 'en')).toBe('');
  });

  it('resolves pokemon display name preferring nickname, then localized species, then speciesId', () => {
    setEnDataOverlayForTests({
      species: {
        bulbasaur: { name: 'Bulbasaur EN' },
      },
    });

    expect(
      getLocalizedPokemonDisplayName(
        { nickname: '  Sprout  ', speciesId: 'bulbasaur' },
        species,
        'en',
      ),
    ).toBe('Sprout');
    expect(
      getLocalizedPokemonDisplayName(
        { nickname: '   ', speciesId: 'bulbasaur' },
        species,
        'en',
      ),
    ).toBe('Bulbasaur EN');
    expect(
      getLocalizedPokemonDisplayName(
        { nickname: null, speciesId: 'bulbasaur' },
        null,
        'en',
      ),
    ).toBe('Bulbasaur EN');
    expect(
      getLocalizedPokemonDisplayName({ speciesId: 'missingno' }, null, 'it'),
    ).toBe('missingno');
  });
});

describe('ensureEnDataOverlayLoaded', () => {
  it('loads split *-core.json map and array overlays, deduplicates concurrent calls, and notifies subscribers', async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      requestedUrls.push(url);
      const makeRes = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      if (url.endsWith('data/en/pokedex-core.json')) {
        return makeRes([
          {
            id: 'bulbasaur',
            name: 'Bulbasaur',
            evolutionInfo: 'Evolutive Stage: First.',
          },
        ]);
      }
      if (url.endsWith('data/en/moves-core.json')) {
        return makeRes({
          tackle: { name: 'Tackle', effect: 'Physical attack.' },
        });
      }
      if (url.endsWith('data/en/abilities-core.json')) {
        return makeRes([
          { id: 'overgrow', name: 'Overgrow', effect: 'Boosts Grass moves.' },
        ]);
      }
      if (url.endsWith('data/en/items-core.json')) {
        return makeRes({
          'poke-ball': { name: 'Poké Ball', effect: '4-dice seal.' },
        });
      }
      return new Response('Not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const listener = vi.fn();
    const unsubscribe = subscribeEnDataOverlay(listener);
    const versionBefore = getEnDataOverlayVersion();

    const [first, second] = await Promise.all([
      ensureEnDataOverlayLoaded('/app/'),
      ensureEnDataOverlayLoaded('/app/'),
    ]);
    await ensureEnDataOverlayLoaded('/app/');

    unsubscribe();

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(requestedUrls.sort()).toEqual([
      '/app/data/en/abilities-core.json',
      '/app/data/en/items-core.json',
      '/app/data/en/moves-core.json',
      '/app/data/en/pokedex-core.json',
    ]);
    expect(first).toBe(second);
    expect(getEnDataOverlay().species.bulbasaur?.name).toBe('Bulbasaur');
    expect(getEnDataOverlay().species.bulbasaur?.evolutionInfo).toBe(
      'Evolutive Stage: First.',
    );
    expect(getEnDataOverlay().moves.tackle?.name).toBe('Tackle');
    expect(getEnDataOverlay().abilities.overgrow?.name).toBe('Overgrow');
    expect(getEnDataOverlay().items['poke-ball']?.name).toBe('Poké Ball');
    expect(getEnDataOverlayVersion()).toBe(versionBefore + 1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('tolerates 404, HTML fallback, and network errors without throwing', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('data/en/pokedex-core.json')) {
        return new Response('Not found', { status: 404 });
      }
      if (url.endsWith('data/en/moves-core.json')) {
        return new Response('<html>SPA fallback</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      }
      if (url.endsWith('data/en/abilities-core.json')) {
        throw new Error('Network failure');
      }
      return new Response(JSON.stringify(['invalid-not-an-object-entry']), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const listener = vi.fn();
    const unsubscribe = subscribeEnDataOverlay(listener);

    const result = await ensureEnDataOverlayLoaded('./');
    unsubscribe();

    expect(result).toEqual({
      species: {},
      moves: {},
      abilities: {},
      items: {},
    });
    expect(listener).not.toHaveBeenCalled();
  });

  it('lazily loads English species buckets, move details, ability details, and full pokedex details with deduplication and core preservation', async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      requestedUrls.push(url);
      const makeRes = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      if (url.endsWith('data/en/pokedex-core.json')) {
        return makeRes({
          bulbasaur: {
            name: 'Bulbasaur',
            evolutionInfo: 'Evolutive Stage: First.',
          },
          pikachu: { name: 'Pikachu' },
        });
      }
      if (url.endsWith('data/en/moves-core.json')) {
        return makeRes({
          tackle: { name: 'Tackle', effect: 'Physical attack.' },
        });
      }
      if (url.endsWith('data/en/abilities-core.json')) {
        return makeRes({
          overgrow: { name: 'Overgrow', effect: 'Boosts Grass moves.' },
        });
      }
      if (url.endsWith('data/en/items-core.json')) {
        return makeRes({
          'poke-ball': { name: 'Poké Ball', effect: '4-dice seal.' },
        });
      }
      if (url.endsWith(getEnPokedexDetailsBucketPath(0))) {
        return makeRes({
          bulbasaur: 'It carries a seed on its back.',
        });
      }
      if (url.endsWith('data/en/moves-details.json')) {
        return makeRes({
          tackle: 'Charges at the foe with full body weight.',
        });
      }
      if (url.endsWith('data/en/abilities-details.json')) {
        return makeRes({
          overgrow: 'Plants flourish when in a pinch.',
        });
      }
      if (url.endsWith('data/en/pokedex-details.json')) {
        return makeRes({
          bulbasaur: 'It carries a seed on its back.',
          pikachu: 'Stores electricity in its cheeks.',
        });
      }
      return new Response('Not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await ensureEnDataOverlayLoaded('/app/');

    const listener = vi.fn();
    const unsubscribe = subscribeEnDataOverlay(listener);

    // Deduplicate concurrent bucket loads
    await Promise.all([
      ensureEnSpeciesDetailsBucketsLoaded([0], '/app/'),
      ensureEnSpeciesDetailsBucketsLoaded([0], '/app/'),
    ]);
    await ensureEnSpeciesDetailsBucketsLoaded([0], '/app/');

    expect(
      requestedUrls.filter((u) => u.endsWith(getEnPokedexDetailsBucketPath(0)))
        .length,
    ).toBe(1);
    expect(getEnDataOverlay().species.bulbasaur).toEqual({
      name: 'Bulbasaur',
      evolutionInfo: 'Evolutive Stage: First.',
      dexEntry: 'It carries a seed on its back.',
    });
    expect(listener).toHaveBeenCalledTimes(1);

    // Deduplicate concurrent move detail loads
    await Promise.all([
      ensureEnMoveDetailsLoaded('/app/'),
      ensureEnMoveDetailsLoaded('/app/'),
    ]);
    await ensureEnMoveDetailsLoaded('/app/');
    expect(
      requestedUrls.filter((u) => u.endsWith('data/en/moves-details.json'))
        .length,
    ).toBe(1);
    expect(getEnDataOverlay().moves.tackle).toEqual({
      name: 'Tackle',
      effect: 'Physical attack.',
      description: 'Charges at the foe with full body weight.',
    });
    expect(listener).toHaveBeenCalledTimes(2);

    // Deduplicate concurrent ability detail loads
    await Promise.all([
      ensureEnAbilityDetailsLoaded('/app/'),
      ensureEnAbilityDetailsLoaded('/app/'),
    ]);
    await ensureEnAbilityDetailsLoaded('/app/');
    expect(
      requestedUrls.filter((u) => u.endsWith('data/en/abilities-details.json'))
        .length,
    ).toBe(1);
    expect(getEnDataOverlay().abilities.overgrow).toEqual({
      name: 'Overgrow',
      effect: 'Boosts Grass moves.',
      description: 'Plants flourish when in a pinch.',
    });
    expect(listener).toHaveBeenCalledTimes(3);

    // Full pokedex details hydrates remaining species and marks all buckets loaded
    await ensureEnPokedexDetailsLoaded('/app/');
    await ensureEnSpeciesDetailsBucketsLoaded([5], '/app/');
    expect(
      requestedUrls.filter((u) => u.endsWith(getEnPokedexDetailsBucketPath(5)))
        .length,
    ).toBe(0);
    expect(getEnDataOverlay().species.pikachu?.dexEntry).toBe(
      'Stores electricity in its cheeks.',
    );
    expect(listener).toHaveBeenCalledTimes(4);

    unsubscribe();
  });

  it('retries failed EN detail fetches cleanly and discards stale results after resetEnDataOverlayForTests()', async () => {
    let bucketAttempts = 0;
    let resolveStale!: (res: Response) => void;
    const stalePromise = new Promise<Response>((resolve) => {
      resolveStale = resolve;
    });

    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith(getEnPokedexDetailsBucketPath(0))) {
        bucketAttempts += 1;
        if (bucketAttempts === 1) {
          return new Response('Service Unavailable', { status: 503 });
        }
        if (bucketAttempts === 2) {
          return new Response(
            JSON.stringify({ bulbasaur: 'Recovered EN entry.' }),
            {
              status: 200,
              headers: { 'content-type': 'application/json' },
            },
          );
        }
        return stalePromise;
      }
      return new Response('Not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    // First attempt fails (503) without throwing and does not mark bucket loaded
    await ensureEnSpeciesDetailsBucketsLoaded([0], '/app/');
    expect(getEnDataOverlay().species.bulbasaur).toBeUndefined();

    // Second attempt retries and succeeds
    await ensureEnSpeciesDetailsBucketsLoaded([0], '/app/');
    expect(bucketAttempts).toBe(2);
    expect(getEnDataOverlay().species.bulbasaur?.dexEntry).toBe(
      'Recovered EN entry.',
    );

    // Reset while a third fetch is in flight -> stale completion is discarded
    resetEnDataOverlayForTests();
    const inflight = ensureEnSpeciesDetailsBucketsLoaded([0], '/app/');
    resetEnDataOverlayForTests();
    resolveStale(
      new Response(JSON.stringify({ bulbasaur: 'STALE' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    await inflight;
    expect(getEnDataOverlay().species.bulbasaur).toBeUndefined();
  });
});

describe('rulesLabels', () => {
  it('provides non-empty IT and EN labels for every canonical map entry', () => {
    const allMaps = [
      TYPE_LABELS,
      RANK_LABELS,
      ATTRIBUTE_LABELS,
      SKILL_LABELS,
      STATUS_LABELS,
      MOVE_CATEGORY_LABELS,
      CONTEST_CATEGORY_LABELS,
      CONTEST_CATEGORY_DESCRIPTIONS,
      WEATHER_LABELS,
      TERRAIN_LABELS,
      ITEM_CATEGORY_LABELS,
    ];

    for (const map of allMaps) {
      const entries = Object.entries(map);
      expect(entries.length).toBeGreaterThan(0);
      for (const [, value] of entries) {
        expect(value.it.trim().length).toBeGreaterThan(0);
        expect(value.en.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('returns accurate canonical IT and EN labels for key rules terms', () => {
    expect(Object.keys(TYPE_LABELS)).toHaveLength(18);
    expect(getLocalizedTypeLabel('Fight', 'it')).toBe('Lotta');
    expect(getLocalizedTypeLabel('Fight', 'en')).toBe('Fighting');

    expect(getLocalizedRankLabel('rookie', 'it')).toBe('Principiante');
    expect(getLocalizedRankLabel('rookie', 'en')).toBe('Rookie');
    expect(getLocalizedRankLabel('champion', 'it')).toBe('Campione');
    expect(getLocalizedRankLabel('champion', 'en')).toBe('Champion');

    expect(getLocalizedAttributeLabel('insight', 'it')).toBe('Percezione');
    expect(getLocalizedAttributeLabel('insight', 'en')).toBe('Insight');

    expect(getLocalizedSkillLabel('charm', 'it')).toBe('Fascino');
    expect(getLocalizedSkillLabel('charm', 'en')).toBe('Allure');

    expect(getLocalizedStatusLabel('burn2', 'it')).toBe('Bruciatura 2°');
    expect(getLocalizedStatusLabel('burn2', 'en')).toBe('Burn 2');

    expect(getLocalizedMoveCategoryLabel('Physical', 'it')).toBe('Fisica');
    expect(getLocalizedMoveCategoryLabel('Physical', 'en')).toBe('Physical');

    expect(getLocalizedContestCategoryLabel('tough', 'it')).toBe('Grinta');
    expect(getLocalizedContestCategoryLabel('tough', 'en')).toBe('Tough');
    expect(getLocalizedContestCategoryDescription('cool', 'en')).toContain(
      'crowd',
    );

    expect(getLocalizedWeatherLabel('hail', 'it')).toBe('Bufera');
    expect(getLocalizedWeatherLabel('hail', 'en')).toBe('Hail');

    expect(getLocalizedTerrainLabel('misty', 'it')).toBe('Campo Nebbioso');
    expect(getLocalizedTerrainLabel('misty', 'en')).toBe('Misty Terrain');

    expect(getLocalizedItemCategoryLabel('berry', 'it')).toBe('Bacche');
    expect(getLocalizedItemCategoryLabel('berry', 'en')).toBe('Berries');
  });

  it('defensively falls back to raw key for unknown values', () => {
    expect(getLocalizedTypeLabel('UnknownType', 'en')).toBe('UnknownType');
    expect(getLocalizedRankLabel('mythic', 'it')).toBe('mythic');
    expect(getLocalizedAttributeLabel('luck', 'en')).toBe('luck');
    expect(getLocalizedSkillLabel('cooking', 'it')).toBe('cooking');
    expect(getLocalizedStatusLabel('frostbite', 'en')).toBe('frostbite');
    expect(getLocalizedMoveCategoryLabel('Other', 'it')).toBe('Other');
    expect(getLocalizedContestCategoryLabel('spicy', 'en')).toBe('spicy');
    expect(getLocalizedWeatherLabel('fog', 'it')).toBe('fog');
    expect(getLocalizedTerrainLabel('lava', 'en')).toBe('lava');
    expect(getLocalizedItemCategoryLabel('fossil', 'it')).toBe('fossil');
  });
});
