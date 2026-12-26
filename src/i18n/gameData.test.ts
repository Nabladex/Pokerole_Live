import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureEnDataOverlayLoaded,
  getEnDataOverlay,
  getEnDataOverlayVersion,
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
  it('loads map and array overlays, deduplicates concurrent calls, and notifies subscribers', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const makeRes = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      if (url.endsWith('data/en/pokedex.json')) {
        return makeRes([
          { id: 'bulbasaur', name: 'Bulbasaur', dexEntry: 'Seed Pokémon.' },
        ]);
      }
      if (url.endsWith('data/en/moves.json')) {
        return makeRes({
          tackle: { name: 'Tackle', effect: 'Physical attack.' },
        });
      }
      if (url.endsWith('data/en/abilities.json')) {
        return makeRes([{ id: 'overgrow', name: 'Overgrow' }]);
      }
      return makeRes({
        'poke-ball': { name: 'Poké Ball', effect: '4-dice seal.' },
      });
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
    expect(first).toBe(second);
    expect(getEnDataOverlay().species.bulbasaur?.name).toBe('Bulbasaur');
    expect(getEnDataOverlay().moves.tackle?.name).toBe('Tackle');
    expect(getEnDataOverlay().abilities.overgrow?.name).toBe('Overgrow');
    expect(getEnDataOverlay().items['poke-ball']?.name).toBe('Poké Ball');
    expect(getEnDataOverlayVersion()).toBe(versionBefore + 1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('tolerates 404, HTML fallback, and network errors without throwing', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('data/en/pokedex.json')) {
        return new Response('Not found', { status: 404 });
      }
      if (url.endsWith('data/en/moves.json')) {
        return new Response('<html>SPA fallback</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      }
      if (url.endsWith('data/en/abilities.json')) {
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
