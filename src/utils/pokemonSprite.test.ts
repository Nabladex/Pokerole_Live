import { beforeEach, describe, expect, it, vi } from 'vitest';
import pokedexData from '../../public/data/pokedex.json';
import type { PokemonSpecies } from '../types';
import {
  POKEAPI_HOME_SPRITE_BASE,
  POKEAPI_PIXEL_SPRITE_BASE,
  SPRITE_CACHE_MISS_TOKEN,
  SPRITE_CACHE_STORAGE_KEY,
  clearPokemonSpriteCache,
  fetchPokemonFormSprite,
  getCachedFormSprite,
  getPokemonFallbackInitials,
  normalizePokeApiFormSlug,
  resolvePokemonSpriteSync,
} from './pokemonSprite';

describe('pokemonSprite resolution, form mapping, cache & fallback chain', () => {
  beforeEach(() => {
    clearPokemonSpriteCache();
  });

  it('resolves base species synchronously to pixel and HOME fallback URLs without async lookup', () => {
    const pikachu = resolvePokemonSpriteSync({
      dexNumber: 25,
      id: 'pikachu',
      name: 'Pikachu',
    });

    expect(pikachu.formSlug).toBeNull();
    expect(pikachu.needsAsyncLookup).toBe(false);
    expect(pikachu.baseDexNumber).toBe(25);
    expect(pikachu.urls).toEqual([
      `${POKEAPI_PIXEL_SPRITE_BASE}/25.png`,
      `${POKEAPI_HOME_SPRITE_BASE}/25.png`,
    ]);

    // Hyphenated base species must stay base species (no false-positive form lookup)
    for (const base of [
      { dexNumber: 250, id: 'ho-oh', name: 'Ho-oh' },
      { dexNumber: 474, id: 'porygon-z', name: 'Porygon-Z' },
      { dexNumber: 122, id: 'mr-mime', name: 'Mr. Mime' },
      { dexNumber: 1002, id: 'chien-pao', name: 'Chien-Pao' },
    ]) {
      const res = resolvePokemonSpriteSync(base);
      expect(res.formSlug).toBeNull();
      expect(res.needsAsyncLookup).toBe(false);
      expect(res.urls[0]).toBe(`${POKEAPI_PIXEL_SPRITE_BASE}/${base.dexNumber}.png`);
    }
  });

  it('normalizes Mega, Alola, Galar, Hisui, Paldea, Gigamax and Italian Pokérole form slugs', () => {
    expect(
      normalizePokeApiFormSlug({
        dexNumber: 6,
        id: 'mega-charizard-x',
        name: 'Mega-Charizard X',
      }),
    ).toBe('charizard-mega-x');

    expect(
      normalizePokeApiFormSlug({
        dexNumber: 6,
        name: 'Charizard',
        form: 'Mega Y',
      }),
    ).toBe('charizard-mega-y');

    expect(
      normalizePokeApiFormSlug({
        dexNumber: 37,
        id: 'vulpix-alola',
        name: 'Vulpix (Alola)',
      }),
    ).toBe('vulpix-alola');

    expect(
      normalizePokeApiFormSlug({
        dexNumber: 83,
        id: 'farfetchd-galar',
        name: "Farfetch'd (Galar)",
      }),
    ).toBe('farfetchd-galar');

    expect(
      normalizePokeApiFormSlug({
        dexNumber: 58,
        id: 'growlithe-hisui',
        name: 'Growlithe (Hisui)',
      }),
    ).toBe('growlithe-hisui');

    expect(
      normalizePokeApiFormSlug({
        dexNumber: 194,
        id: 'wooper-paldea',
        name: 'Wooper (Paldea)',
      }),
    ).toBe('wooper-paldea');

    expect(
      normalizePokeApiFormSlug({
        dexNumber: 94,
        name: 'Gengar',
        form: 'Gigamax',
      }),
    ).toBe('gengar-gmax');

    expect(
      normalizePokeApiFormSlug({
        dexNumber: 479,
        id: 'rotom-calore',
        name: 'Rotom Calore',
      }),
    ).toBe('rotom-heat');

    expect(
      normalizePokeApiFormSlug({
        dexNumber: 1017,
        id: 'ogerpon-grass-fire',
        name: 'Ogerpon (Grass/Fire)',
      }),
    ).toBe('ogerpon-hearthflame-mask');
  });

  it('builds complete fallback URL chain (form sprite -> form HOME -> base pixel -> base HOME) for static forms', () => {
    const megaCharX = resolvePokemonSpriteSync({
      dexNumber: 6,
      id: 'mega-charizard-x',
      name: 'Mega-Charizard X',
    });

    expect(megaCharX.formSlug).toBe('charizard-mega-x');
    expect(megaCharX.needsAsyncLookup).toBe(false);
    expect(megaCharX.urls).toEqual([
      `${POKEAPI_PIXEL_SPRITE_BASE}/10034.png`,
      `${POKEAPI_HOME_SPRITE_BASE}/10034.png`,
      `${POKEAPI_PIXEL_SPRITE_BASE}/6.png`,
      `${POKEAPI_HOME_SPRITE_BASE}/6.png`,
    ]);

    const alolanSandshrew = resolvePokemonSpriteSync({
      dexNumber: 27,
      id: 'sandshrew-alola',
      name: 'Sandshrew (Alola)',
    });
    expect(alolanSandshrew.urls[0]).toBe(`${POKEAPI_PIXEL_SPRITE_BASE}/10101.png`);
    expect(alolanSandshrew.urls[2]).toBe(`${POKEAPI_PIXEL_SPRITE_BASE}/27.png`);
  });

  it('performs Tier-2 PokéAPI lookup for unmapped forms, caches in memory/localStorage, and avoids duplicate requests', async () => {
    const fakeStorage = new Map<string, string>();
    const storageStub: Storage = {
      get length() {
        return fakeStorage.size;
      },
      clear: () => fakeStorage.clear(),
      getItem: (k: string) => fakeStorage.get(k) ?? null,
      key: (i: number) => Array.from(fakeStorage.keys())[i] ?? null,
      removeItem: (k: string) => {
        fakeStorage.delete(k);
      },
      setItem: (k: string, v: string) => {
        fakeStorage.set(k, v);
      },
    };
    vi.stubGlobal('localStorage', storageStub);
    clearPokemonSpriteCache();

    const target = {
      dexNumber: 25,
      id: 'pikachu-rock-star',
      name: 'Pikachu',
      form: 'Rock Star',
    };

    const initialSync = resolvePokemonSpriteSync(target);
    expect(initialSync.formSlug).toBe('pikachu-rock-star');
    expect(initialSync.needsAsyncLookup).toBe(true);
    expect(initialSync.urls[0]).toBe(`${POKEAPI_PIXEL_SPRITE_BASE}/25.png`);

    const resolvedUrl = `${POKEAPI_PIXEL_SPRITE_BASE}/10080.png`;
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: 10080,
        sprites: { front_default: resolvedUrl },
      }),
    });

    const [firstCall, concurrentCall] = await Promise.all([
      fetchPokemonFormSprite('pikachu-rock-star', mockFetch as unknown as typeof fetch),
      fetchPokemonFormSprite('pikachu-rock-star', mockFetch as unknown as typeof fetch),
    ]);

    expect(firstCall).toBe(resolvedUrl);
    expect(concurrentCall).toBe(resolvedUrl);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Subsequent calls hit cache without invoking fetch
    const cachedCall = await fetchPokemonFormSprite(
      'pikachu-rock-star',
      mockFetch as unknown as typeof fetch,
    );
    expect(cachedCall).toBe(resolvedUrl);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Sync resolution now immediately returns the cached form URL ahead of base fallbacks
    const afterSync = resolvePokemonSpriteSync(target);
    expect(afterSync.needsAsyncLookup).toBe(false);
    expect(afterSync.urls).toEqual([
      resolvedUrl,
      `${POKEAPI_PIXEL_SPRITE_BASE}/25.png`,
      `${POKEAPI_HOME_SPRITE_BASE}/25.png`,
    ]);

    // Verify persistence in localStorage
    const persistedJson = JSON.parse(
      fakeStorage.get(SPRITE_CACHE_STORAGE_KEY) ?? '{}',
    ) as Record<string, string>;
    expect(persistedJson['pikachu-rock-star']).toBe(resolvedUrl);

    vi.unstubAllGlobals();
  });

  it('negatively caches 404 unmapped forms so failed lookups fall back cleanly to base sprite without refetching', async () => {
    const mock404Fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({}),
    });

    const first = await fetchPokemonFormSprite(
      'bulbasaur-nonexistent-form',
      mock404Fetch as unknown as typeof fetch,
    );
    expect(first).toBeNull();
    expect(getCachedFormSprite('bulbasaur-nonexistent-form')).toBe(
      SPRITE_CACHE_MISS_TOKEN,
    );

    const second = await fetchPokemonFormSprite(
      'bulbasaur-nonexistent-form',
      mock404Fetch as unknown as typeof fetch,
    );
    expect(second).toBeNull();
    expect(mock404Fetch).toHaveBeenCalledTimes(1);

    const syncAfterMiss = resolvePokemonSpriteSync({
      dexNumber: 1,
      id: 'bulbasaur-nonexistent-form',
      name: 'Bulbasaur',
    });
    expect(syncAfterMiss.needsAsyncLookup).toBe(false);
    expect(syncAfterMiss.urls).toEqual([
      `${POKEAPI_PIXEL_SPRITE_BASE}/1.png`,
      `${POKEAPI_HOME_SPRITE_BASE}/1.png`,
    ]);
  });

  it('computes clean fallback monograms and resolves valid URL chains for every species in pokedex.json', () => {
    expect(getPokemonFallbackInitials('Bulbasaur')).toBe('BU');
    expect(getPokemonFallbackInitials('Mega-Charizard X')).toBe('CX');
    expect(getPokemonFallbackInitials('Mr. Mime (Galar)')).toBe('MM');
    expect(getPokemonFallbackInitials('')).toBe('?');

    const pokedex = pokedexData as unknown as PokemonSpecies[];
    expect(pokedex.length).toBeGreaterThan(1000);

    for (const sp of pokedex) {
      const res = resolvePokemonSpriteSync(sp);
      expect(res.urls.length).toBeGreaterThanOrEqual(2);
      expect(res.baseDexNumber).toBeGreaterThan(0);
      expect(res.needsAsyncLookup).toBe(false);
    }
  });
});

describe('Wave 3 — Blocco 3A: sprite cache validation (P9-N02)', () => {
  beforeEach(() => {
    clearPokemonSpriteCache();
  });

  it('discards corrupt or unsafe localStorage sprite cache entries while preserving valid ones', () => {
    const fakeStorage = new Map<string, string>();
    fakeStorage.set(
      SPRITE_CACHE_STORAGE_KEY,
      JSON.stringify({
        'pikachu-corrupt-js': 'javascript:alert(1)',
        'pikachu-corrupt-http': 'http://example.com/sprite.png',
        'pikachu-corrupt-text': 'not-a-valid-sprite',
        'pikachu-corrupt-zero': '0',
        'pikachu-valid-id': '10080',
        'pikachu-valid-url': `${POKEAPI_PIXEL_SPRITE_BASE}/10081.png`,
        'pikachu-valid-miss': SPRITE_CACHE_MISS_TOKEN,
      }),
    );
    const storageStub: Storage = {
      get length() {
        return fakeStorage.size;
      },
      clear: () => fakeStorage.clear(),
      getItem: (k: string) => fakeStorage.get(k) ?? null,
      key: (i: number) => Array.from(fakeStorage.keys())[i] ?? null,
      removeItem: (k: string) => {
        fakeStorage.delete(k);
      },
      setItem: (k: string, v: string) => {
        fakeStorage.set(k, v);
      },
    };
    vi.stubGlobal('localStorage', storageStub);
    try {
      expect(getCachedFormSprite('pikachu-corrupt-js')).toBeUndefined();
      expect(getCachedFormSprite('pikachu-corrupt-http')).toBeUndefined();
      expect(getCachedFormSprite('pikachu-corrupt-text')).toBeUndefined();
      expect(getCachedFormSprite('pikachu-corrupt-zero')).toBeUndefined();

      expect(getCachedFormSprite('pikachu-valid-id')).toBe('10080');
      expect(getCachedFormSprite('pikachu-valid-url')).toBe(
        `${POKEAPI_PIXEL_SPRITE_BASE}/10081.png`,
      );
      expect(getCachedFormSprite('pikachu-valid-miss')).toBe(
        SPRITE_CACHE_MISS_TOKEN,
      );

      const syncAfterPurge = resolvePokemonSpriteSync({
        dexNumber: 25,
        id: 'pikachu-corrupt-js',
        name: 'Pikachu',
      });
      expect(syncAfterPurge.needsAsyncLookup).toBe(true);
    } finally {
      clearPokemonSpriteCache();
      vi.unstubAllGlobals();
    }
  });

  it('re-fetches form sprite via PokéAPI when localStorage contains an invalid cached value', async () => {
    const fakeStorage = new Map<string, string>();
    fakeStorage.set(
      SPRITE_CACHE_STORAGE_KEY,
      JSON.stringify({
        'pikachu-pop-star': 'data:text/html,<script>alert(1)</script>',
      }),
    );
    const storageStub: Storage = {
      get length() {
        return fakeStorage.size;
      },
      clear: () => fakeStorage.clear(),
      getItem: (k: string) => fakeStorage.get(k) ?? null,
      key: (i: number) => Array.from(fakeStorage.keys())[i] ?? null,
      removeItem: (k: string) => {
        fakeStorage.delete(k);
      },
      setItem: (k: string, v: string) => {
        fakeStorage.set(k, v);
      },
    };
    vi.stubGlobal('localStorage', storageStub);
    try {
      const resolvedUrl = `${POKEAPI_PIXEL_SPRITE_BASE}/10082.png`;
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          id: 10082,
          sprites: { front_default: resolvedUrl },
        }),
      });

      const url = await fetchPokemonFormSprite(
        'pikachu-pop-star',
        mockFetch as unknown as typeof fetch,
      );
      expect(url).toBe(resolvedUrl);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(getCachedFormSprite('pikachu-pop-star')).toBe(resolvedUrl);
    } finally {
      clearPokemonSpriteCache();
      vi.unstubAllGlobals();
    }
  });

  it('ignores inherited Object.prototype keys such as toString and constructor in sprite lookups', () => {
    for (const protoKey of [
      'toString',
      'constructor',
      'valueOf',
      'hasOwnProperty',
      '__proto__',
    ]) {
      expect(
        normalizePokeApiFormSlug({
          dexNumber: 25,
          id: protoKey,
          name: 'Pikachu',
        }),
      ).toBeNull();

      const resolved = resolvePokemonSpriteSync({
        dexNumber: 25,
        id: protoKey,
        name: 'Pikachu',
      });
      expect(resolved.formSlug).toBeNull();
      expect(resolved.baseDexNumber).toBe(25);
      expect(resolved.urls).toEqual([
        `${POKEAPI_PIXEL_SPRITE_BASE}/25.png`,
        `${POKEAPI_HOME_SPRITE_BASE}/25.png`,
      ]);
    }
  });

  it('returns null instead of empty or malformed slugs for punctuation-only IDs and names', () => {
    const malformedTargets = [
      { dexNumber: 6, id: 'mega----', name: 'Charizard' },
      { dexNumber: 6, id: '----mega', name: 'Charizard' },
      { dexNumber: 94, id: 'gigamax-!!!', name: 'Gengar' },
      { dexNumber: 487, id: 'origin-...', name: 'Giratina' },
      { dexNumber: 25, id: '---', name: 'Pikachu' },
      { dexNumber: 25, id: '!@#-...', name: 'Pikachu' },
      { dexNumber: 6, id: '', name: 'Mega ---' },
      { dexNumber: 94, id: '', name: 'Gigamax !!!' },
      { dexNumber: 37, id: '', name: '... (Alola)' },
    ];
    for (const target of malformedTargets) {
      expect(normalizePokeApiFormSlug(target)).toBeNull();
    }
  });

  it('validates sprite URLs with fallback and requires positive integer payload.id in fetchPokemonFormSprite', async () => {
    const homeUrl = `${POKEAPI_HOME_SPRITE_BASE}/10099.png`;
    const fallbackFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: 10099,
        sprites: {
          front_default: 'javascript:alert(1)',
          other: {
            home: { front_default: homeUrl },
          },
        },
      }),
    });

    const fellBack = await fetchPokemonFormSprite(
      'pikachu-bad-front-default',
      fallbackFetch as unknown as typeof fetch,
    );
    expect(fellBack).toBe(homeUrl);
    expect(getCachedFormSprite('pikachu-bad-front-default')).toBe(homeUrl);

    // Rejects non-HTTPS, non-URL cache sentinels, and non-integer payload IDs
    for (const [slug, payload] of [
      [
        'pikachu-float-id',
        { id: 100.5, sprites: { front_default: 'http://example.com/a.png' } },
      ],
      [
        'pikachu-inf-id',
        { id: Number.POSITIVE_INFINITY, sprites: { front_default: '__none__' } },
      ],
      [
        'pikachu-digit-url',
        { id: -5, sprites: { front_default: '10082' } },
      ],
      [
        'pikachu-zero-id',
        { id: 0, sprites: { front_default: 'data:image/png;base64,AAAA' } },
      ],
    ] as const) {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => payload,
      });
      const result = await fetchPokemonFormSprite(
        slug,
        mockFetch as unknown as typeof fetch,
      );
      expect(result).toBeNull();
      expect(getCachedFormSprite(slug)).toBe(SPRITE_CACHE_MISS_TOKEN);
    }

    // Falls back to positive integer payload.id pixel sprite URL when sprite URLs are invalid
    const intFallbackFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: 10123,
        sprites: {
          front_default: 'http://insecure.example.com/10123.png',
        },
      }),
    });
    const intUrl = await fetchPokemonFormSprite(
      'pikachu-int-fallback',
      intFallbackFetch as unknown as typeof fetch,
    );
    expect(intUrl).toBe(`${POKEAPI_PIXEL_SPRITE_BASE}/10123.png`);
    expect(getCachedFormSprite('pikachu-int-fallback')).toBe(
      `${POKEAPI_PIXEL_SPRITE_BASE}/10123.png`,
    );
  });
});

