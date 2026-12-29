import type { PokemonType } from '../types';

export const POKEAPI_PIXEL_SPRITE_BASE =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';
export const POKEAPI_HOME_SPRITE_BASE =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/home';
const POKEAPI_POKEMON_ENDPOINT = 'https://pokeapi.co/api/v2/pokemon';

export const SPRITE_CACHE_STORAGE_KEY = 'pokerole-sprite-form-cache-v1';
export const SPRITE_CACHE_MISS_TOKEN = '__MISS__';

export interface PokemonSpriteTarget {
  dexNumber: number;
  id?: string;
  speciesId?: string;
  name?: string;
  form?: string;
  types?: readonly PokemonType[];
}

export interface SyncSpriteResolution {
  /** Ordered list of candidate image URLs (form sprite -> base pixel -> base HOME). */
  urls: string[];
  /** Normalized PokéAPI form slug when the Pokémon is an alternate form, or null for base species. */
  formSlug: string | null;
  /** True when the form is not in the static map or cache and should be queried via PokéAPI. */
  needsAsyncLookup: boolean;
  /** Resolved National Pokédex number for the base species fallback. */
  baseDexNumber: number;
}

/**
 * Static mapping of normalized PokéAPI form slugs to their dedicated numeric PokéAPI IDs.
 * Covers Mega Evolutions (including Legends Z-A), Alola, Galar, Hisui, Paldea, Gigamax,
 * Primal/Archeo, Origin, Rotom, Ogerpon, Urshifu, Calyrex, Necrozma, Zygarde, and common battle forms.
 */
const STATIC_FORM_SPRITE_IDS: Readonly<Record<string, number>> = {
  // Mega Evolutions (Gen 6 & Legends Z-A)
  'venusaur-mega': 10033,
  'charizard-mega-x': 10034,
  'charizard-mega-y': 10035,
  'blastoise-mega': 10036,
  'beedrill-mega': 10090,
  'pidgeot-mega': 10073,
  'raichu-mega-x': 10304,
  'raichu-mega-y': 10305,
  'clefable-mega': 10278,
  'alakazam-mega': 10037,
  'victreebel-mega': 10279,
  'slowbro-mega': 10071,
  'gengar-mega': 10038,
  'kangaskhan-mega': 10039,
  'starmie-mega': 10280,
  'pinsir-mega': 10040,
  'gyarados-mega': 10041,
  'aerodactyl-mega': 10042,
  'dragonite-mega': 10281,
  'mewtwo-mega-x': 10043,
  'mewtwo-mega-y': 10044,
  'meganium-mega': 10282,
  'feraligatr-mega': 10283,
  'ampharos-mega': 10045,
  'steelix-mega': 10072,
  'scizor-mega': 10046,
  'heracross-mega': 10047,
  'skarmory-mega': 10284,
  'houndoom-mega': 10048,
  'tyranitar-mega': 10049,
  'sceptile-mega': 10065,
  'blaziken-mega': 10050,
  'swampert-mega': 10064,
  'gardevoir-mega': 10051,
  'sableye-mega': 10066,
  'mawile-mega': 10052,
  'aggron-mega': 10053,
  'medicham-mega': 10054,
  'manectric-mega': 10055,
  'sharpedo-mega': 10070,
  'camerupt-mega': 10087,
  'altaria-mega': 10067,
  'banette-mega': 10056,
  'chimecho-mega': 10306,
  'absol-mega': 10057,
  'absol-mega-z': 10307,
  'glalie-mega': 10074,
  'salamence-mega': 10089,
  'metagross-mega': 10076,
  'latias-mega': 10062,
  'latios-mega': 10063,
  'rayquaza-mega': 10079,
  'staraptor-mega': 10308,
  'lopunny-mega': 10088,
  'garchomp-mega': 10058,
  'garchomp-mega-z': 10309,
  'lucario-mega': 10059,
  'lucario-mega-z': 10310,
  'abomasnow-mega': 10060,
  'gallade-mega': 10068,
  'froslass-mega': 10285,
  'heatran-mega': 10311,
  'darkrai-mega': 10312,
  'emboar-mega': 10286,
  'excadrill-mega': 10287,
  'audino-mega': 10069,
  'scolipede-mega': 10288,
  'scrafty-mega': 10289,
  'eelektross-mega': 10290,
  'chandelure-mega': 10291,
  'golurk-mega': 10313,
  'chesnaught-mega': 10292,
  'delphox-mega': 10293,
  'greninja-mega': 10294,
  'pyroar-mega': 10295,
  'floette-mega': 10296,
  'meowstic-male-mega': 10314,
  'meowstic-female-mega': 10326,
  'malamar-mega': 10297,
  'barbaracle-mega': 10298,
  'dragalge-mega': 10299,
  'hawlucha-mega': 10300,
  'zygarde-mega': 10301,
  'diancie-mega': 10075,
  'crabominable-mega': 10315,
  'golisopod-mega': 10316,
  'drampa-mega': 10302,
  'magearna-mega': 10317,
  'magearna-original-mega': 10318,
  'zeraora-mega': 10319,
  'falinks-mega': 10303,
  'scovillain-mega': 10320,
  'glimmora-mega': 10321,
  'tatsugiri-curly-mega': 10322,
  'tatsugiri-droopy-mega': 10323,
  'tatsugiri-stretchy-mega': 10324,
  'baxcalibur-mega': 10325,

  // Primal / Archeo
  'kyogre-primal': 10077,
  'groudon-primal': 10078,

  // Alolan Forms
  'rattata-alola': 10091,
  'raticate-alola': 10092,
  'raichu-alola': 10100,
  'sandshrew-alola': 10101,
  'sandslash-alola': 10102,
  'vulpix-alola': 10103,
  'ninetales-alola': 10104,
  'diglett-alola': 10105,
  'dugtrio-alola': 10106,
  'meowth-alola': 10107,
  'persian-alola': 10108,
  'geodude-alola': 10109,
  'graveler-alola': 10110,
  'golem-alola': 10111,
  'grimer-alola': 10112,
  'muk-alola': 10113,
  'exeggutor-alola': 10114,
  'marowak-alola': 10115,

  // Galarian Forms
  'meowth-galar': 10161,
  'ponyta-galar': 10162,
  'rapidash-galar': 10163,
  'slowpoke-galar': 10164,
  'slowbro-galar': 10165,
  'farfetchd-galar': 10166,
  'weezing-galar': 10167,
  'mr-mime-galar': 10168,
  'articuno-galar': 10169,
  'zapdos-galar': 10170,
  'moltres-galar': 10171,
  'slowking-galar': 10172,
  'corsola-galar': 10173,
  'zigzagoon-galar': 10174,
  'linoone-galar': 10175,
  'darumaka-galar': 10176,
  'darmanitan-galar-standard': 10177,
  'darmanitan-galar-zen': 10178,
  'yamask-galar': 10179,
  'stunfisk-galar': 10180,

  // Hisuian Forms
  'growlithe-hisui': 10229,
  'arcanine-hisui': 10230,
  'voltorb-hisui': 10231,
  'electrode-hisui': 10232,
  'typhlosion-hisui': 10233,
  'qwilfish-hisui': 10234,
  'sneasel-hisui': 10235,
  'samurott-hisui': 10236,
  'lilligant-hisui': 10237,
  'basculin-white-striped': 10247,
  'zorua-hisui': 10238,
  'zoroark-hisui': 10239,
  'braviary-hisui': 10240,
  'sliggoo-hisui': 10241,
  'goodra-hisui': 10242,
  'avalugg-hisui': 10243,
  'decidueye-hisui': 10244,

  // Paldean & Kitakami Forms
  'tauros-paldea-combat-breed': 10250,
  'tauros-paldea-blaze-breed': 10251,
  'tauros-paldea-aqua-breed': 10252,
  'wooper-paldea': 10253,
  'ursaluna-bloodmoon': 10272,

  // Gigantamax / Gigamax Forms
  'venusaur-gmax': 10195,
  'charizard-gmax': 10196,
  'blastoise-gmax': 10197,
  'butterfree-gmax': 10198,
  'pikachu-gmax': 10199,
  'meowth-gmax': 10200,
  'machamp-gmax': 10201,
  'gengar-gmax': 10202,
  'kingler-gmax': 10203,
  'lapras-gmax': 10204,
  'eevee-gmax': 10205,
  'snorlax-gmax': 10206,
  'garbodor-gmax': 10207,
  'melmetal-gmax': 10208,
  'rillaboom-gmax': 10209,
  'cinderace-gmax': 10210,
  'inteleon-gmax': 10211,
  'corviknight-gmax': 10212,
  'orbeetle-gmax': 10213,
  'drednaw-gmax': 10214,
  'coalossal-gmax': 10215,
  'flapple-gmax': 10216,
  'appletun-gmax': 10217,
  'sandaconda-gmax': 10218,
  'toxtricity-amped-gmax': 10219,
  'centiskorch-gmax': 10220,
  'hatterene-gmax': 10221,
  'grimmsnarl-gmax': 10222,
  'alcremie-gmax': 10223,
  'copperajah-gmax': 10224,
  'duraludon-gmax': 10225,
  'urshifu-single-strike-gmax': 10226,
  'urshifu-rapid-strike-gmax': 10227,
  'toxtricity-low-key-gmax': 10228,

  // Notable Battle / Legendary / Gender Forms in Pokérole 3.0
  'deoxys-attack': 10001,
  'deoxys-defense': 10002,
  'deoxys-speed': 10003,
  'wormadam-sandy': 10004,
  'wormadam-trash': 10005,
  'shaymin-sky': 10006,
  'giratina-origin': 10007,
  'rotom-heat': 10008,
  'rotom-wash': 10009,
  'rotom-frost': 10010,
  'rotom-fan': 10011,
  'rotom-mow': 10012,
  'darmanitan-zen': 10017,
  'meloetta-pirouette': 10018,
  'tornadus-therian': 10019,
  'thundurus-therian': 10020,
  'landorus-therian': 10021,
  'kyurem-black': 10022,
  'kyurem-white': 10023,
  'keldeo-resolute': 10024,
  'meowstic-female': 10025,
  'aegislash-blade': 10026,
  'floette-eternal': 10061,
  'hoopa-unbound': 10086,
  'greninja-ash': 10117,
  'zygarde-10': 10181,
  'zygarde-complete': 10120,
  'oricorio-pom-pom': 10123,
  'oricorio-pau': 10124,
  'oricorio-sensu': 10125,
  'lycanroc-midnight': 10126,
  'lycanroc-dusk': 10152,
  'wishiwashi-school': 10127,
  'minior-red': 10136,
  'necrozma-dusk': 10155,
  'necrozma-dawn': 10156,
  'necrozma-ultra': 10157,
  'cramorant-gulping': 10182,
  'cramorant-gorging': 10183,
  'toxtricity-low-key': 10184,
  'eiscue-noice': 10185,
  'indeedee-female': 10186,
  'zacian-crowned': 10188,
  'zamazenta-crowned': 10189,
  'eternatus-eternamax': 10190,
  'urshifu-rapid-strike': 10191,
  'calyrex-ice': 10193,
  'calyrex-shadow': 10194,
  'dialga-origin': 10245,
  'palkia-origin': 10246,
  'basculegion-female': 10248,
  'enamorus-therian': 10249,
  'oinkologne-female': 10254,
  'palafin-hero': 10256,
  'gimmighoul-roaming': 10263,
  'ogerpon-wellspring-mask': 10273,
  'ogerpon-hearthflame-mask': 10274,
  'ogerpon-cornerstone-mask': 10275,
  'terapagos-terastal': 10276,
  'terapagos-stellar': 10277,
};

/**
 * Defensive fallback National Dex overrides for legacy saved Pokémon payloads that may still
 * carry stale `dexNumber` values from earlier PDF extractions (e.g. Ultra Beasts, Beartic,
 * Mega-Sableye, Necrozma Ultra). `public/data/pokedex.json` is now authoritative for all
 * catalog entries.
 */
const POKEROLE_BASE_DEX_OVERRIDES: Readonly<Record<string, number>> = {
  'mega-sableye': 302,
  beartic: 614,
  'uc-01-parasitus': 793,
  'uc-02-expansio': 794,
  'uc-02-elegantia': 795,
  'uc-03-lumen': 796,
  'uc-04-propulsus': 797,
  'uc-04-sectio': 798,
  'uc-05-voracitas': 799,
  'necrozma-ultra': 800,
  'uc-06-viscosus': 803,
  'uc-07-aculeus': 804,
  ucstructura: 805,
  ucfragor: 806,
};

/**
 * Hyphenated or special species IDs in Pokérole 3.0 that represent the base National Dex sprite
 * rather than an alternate PokéAPI form.
 */
const BASE_SPECIES_IDS: ReadonlySet<string> = new Set([
  'charmeleon-tipo',
  'nidoran-f',
  'nidoran-m',
  'nidoran-poison',
  'kangaskhan-tipo',
  'mr-mime',
  'porygon-2',
  'porygon2',
  'ho-oh',
  'wormadam-bug-grass',
  'mime-jr',
  'porygon-z',
  'rotom-dex',
  'dialga-steel-dragon',
  'palkia-water-dragon',
  'chandelure-tipo',
  'thundurus-electric-flying',
  'landorus-ground-flying',
  'kyurem-dragon-ice',
  'keldeo-water-fight',
  'meloetta-normal-psychic',
  'aegislash-steel-ghost',
  'zygarde-50',
  'cellula-di-zygarde',
  'oricorio-fire-flying',
  'type-null',
  'jangmo-o',
  'hakamo-o',
  'kommo-o',
  'tapu-koko',
  'tapu-lele',
  'tapu-bulu',
  'tapu-fini',
  'uc-01-parasitus',
  'uc-02-expansio',
  'uc-02-elegantia',
  'uc-03-lumen',
  'uc-04-propulsus',
  'uc-04-sectio',
  'uc-05-voracitas',
  'uc-06-viscosus',
  'uc-07-aculeus',
  'ucstructura',
  'ucfragor',
  'cramorant-flying-water',
  'toxtricity-electric-poison',
  'mr-rime',
  'indeedee-876',
  'eternatus-poison-dragon',
  'urshifu-fight-dark',
  'basculegion-902',
  'enamorus-fairy-flying',
  'oinkologne-916',
  'palafin-water-dark',
  'wo-chien',
  'chien-pao',
  'ting-lu',
  'chi-yu',
]);

/**
 * Direct translations from Italian/Pokérole 3.0 species IDs to canonical PokéAPI form slugs.
 */
const POKEROLE_ID_TO_POKEAPI_SLUG: Readonly<Record<string, string>> = {
  'mega-dampa': 'drampa-mega',
  'mega-meowstic': 'meowstic-male-mega',
  'mega-tatsugiri': 'tatsugiri-curly-mega',
  archeokyogre: 'kyogre-primal',
  archeogroudon: 'groudon-primal',
  'deoxys-psychic': 'deoxys-attack',
  'deoxys-psychic-2': 'deoxys-defense',
  'deoxys-psychic-3': 'deoxys-speed',
  'wormadam-bug-ground': 'wormadam-sandy',
  'wormadam-bug-steel': 'wormadam-trash',
  'rotom-calore': 'rotom-heat',
  'rotom-lavaggio': 'rotom-wash',
  'rotom-gelo': 'rotom-frost',
  'rotom-vortice': 'rotom-fan',
  'rotom-taglio': 'rotom-mow',
  'dialga-steel-dragon-2': 'dialga-origin',
  'palkia-water-dragon-2': 'palkia-origin',
  'origin-giratina': 'giratina-origin',
  'shaymin-grass-flying': 'shaymin-sky',
  'basculin-hisui': 'basculin-white-striped',
  'darmanitan-fire-psychic': 'darmanitan-zen',
  'darmanitan-galar': 'darmanitan-galar-standard',
  'darmanitan-galar-ice-fire': 'darmanitan-galar-zen',
  'tornadus-flying': 'tornadus-therian',
  'thundurus-electric-flying-2': 'thundurus-therian',
  'landorus-ground-flying-2': 'landorus-therian',
  'kyurem-dragon-ice-2': 'kyurem-white',
  'kyurem-dragon-ice-3': 'kyurem-black',
  'keldeo-water-fight-2': 'keldeo-resolute',
  'meloetta-normal-fight': 'meloetta-pirouette',
  'greninja-morfosintonia': 'greninja-ash',
  'aegislash-steel-ghost-2': 'aegislash-blade',
  'zygarde-100': 'zygarde-complete',
  'hoopa-libero': 'hoopa-unbound',
  'oricorio-electric-flying': 'oricorio-pom-pom',
  'oricorio-psychic-flying': 'oricorio-pau',
  'oricorio-ghost-flying': 'oricorio-sensu',
  'lycanroc-rock': 'lycanroc-midnight',
  'lycanroc-rock-2': 'lycanroc-dusk',
  'wishiwashi-water': 'wishiwashi-school',
  'minior-nucleo': 'minior-red',
  'necrozma-ali-dellaurora': 'necrozma-dawn',
  'cramorant-flying-water-2': 'cramorant-gulping',
  'toxtricity-electric-poison-2': 'toxtricity-low-key',
  'eiscue-ice': 'eiscue-noice',
  indeedee: 'indeedee-female',
  'zacian-fairy-steel': 'zacian-crowned',
  'zamazenta-fight-steel': 'zamazenta-crowned',
  'eternatus-poison-dragon-2': 'eternatus-eternamax',
  'urshifu-fight-water': 'urshifu-rapid-strike',
  'calyrex-cavaliere-psychic-ice': 'calyrex-ice',
  'calyrex-cavaliere-psychic-ghost': 'calyrex-shadow',
  'ursaluna-kitakami': 'ursaluna-bloodmoon',
  basculegion: 'basculegion-female',
  'enamorus-fairy-flying-2': 'enamorus-therian',
  oinkologne: 'oinkologne-female',
  'tauros-paldea': 'tauros-paldea-combat-breed',
  'tauros-paldea-fight-fire': 'tauros-paldea-blaze-breed',
  'tauros-paldea-fight-water': 'tauros-paldea-aqua-breed',
  'palafin-water-dark-2': 'palafin-hero',
  'gimmighoul-ghost': 'gimmighoul-roaming',
  'ogerpon-grass-water': 'ogerpon-wellspring-mask',
  'ogerpon-grass-fire': 'ogerpon-hearthflame-mask',
  'ogerpon-grass-rock': 'ogerpon-cornerstone-mask',
  'terapagos-normal': 'terapagos-terastal',
  'terapagos-normal-2': 'terapagos-stellar',
};

// In-memory cache + in-flight deduplication
const memoryFormCache = new Map<string, string>();
let storageHydrated = false;
const inFlightLookups = new Map<string, Promise<string | null>>();

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage ?? null;
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return null;
}

function isValidCachedSpriteValue(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed !== value) return false;
  if (trimmed === SPRITE_CACHE_MISS_TOKEN) return true;
  if (/^[1-9]\d*$/.test(trimmed)) return true;
  if (/^https:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' && parsed.hostname.length > 0;
    } catch {
      return false;
    }
  }
  return false;
}

function hydrateCacheFromStorage(): void {
  if (storageHydrated) return;
  storageHydrated = true;
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    const raw = storage.getItem(SPRITE_CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    let hadInvalid = false;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [slug, value] of Object.entries(
        parsed as Record<string, unknown>,
      )) {
        if (isValidCachedSpriteValue(value)) {
          memoryFormCache.set(slug, value);
        } else {
          hadInvalid = true;
        }
      }
      if (hadInvalid) {
        persistCacheToStorage();
      }
    }
  } catch {
    // Ignore malformed cache payloads
  }
}

function persistCacheToStorage(): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    const obj: Record<string, string> = {};
    for (const [k, v] of memoryFormCache.entries()) {
      obj[k] = v;
    }
    storage.setItem(SPRITE_CACHE_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore quota or storage errors
  }
}

export function getCachedFormSprite(formSlug: string): string | undefined {
  hydrateCacheFromStorage();
  const cached = memoryFormCache.get(formSlug);
  if (cached === undefined) return undefined;
  if (!isValidCachedSpriteValue(cached)) {
    memoryFormCache.delete(formSlug);
    persistCacheToStorage();
    return undefined;
  }
  return cached;
}

function setCachedFormSprite(formSlug: string, value: string): void {
  if (!isValidCachedSpriteValue(value)) return;
  hydrateCacheFromStorage();
  memoryFormCache.set(formSlug, value);
  persistCacheToStorage();
}

export function clearPokemonSpriteCache(): void {
  memoryFormCache.clear();
  inFlightLookups.clear();
  storageHydrated = false;
  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      storage.removeItem(SPRITE_CACHE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

function getPixelSpriteUrl(spriteId: number): string {
  return `${POKEAPI_PIXEL_SPRITE_BASE}/${spriteId}.png`;
}

function getHomeSpriteUrl(spriteId: number): string {
  return `${POKEAPI_HOME_SPRITE_BASE}/${spriteId}.png`;
}

function slugifyToken(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/♀/g, '-female')
    .replace(/♂/g, '-male')
    .replace(/['’.:]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeFormSuffix(rawForm: string): string | null {
  const cleaned = slugifyToken(rawForm)
    .replace(/^forma-|^form-|^di-/, '')
    .trim();
  if (!cleaned || cleaned === 'base' || cleaned === 'normale' || cleaned === 'normal') {
    return null;
  }

  switch (cleaned) {
    case 'mega':
      return 'mega';
    case 'mega-x':
    case 'x':
      return 'mega-x';
    case 'mega-y':
    case 'y':
      return 'mega-y';
    case 'mega-z':
    case 'z':
      return 'mega-z';
    case 'alola':
    case 'alolan':
      return 'alola';
    case 'galar':
    case 'galarian':
      return 'galar';
    case 'hisui':
    case 'hisuian':
      return 'hisui';
    case 'paldea':
    case 'paldean':
      return 'paldea';
    case 'gmax':
    case 'g-max':
    case 'gigamax':
    case 'gigantamax':
      return 'gmax';
    case 'archeo':
    case 'primal':
      return 'primal';
    case 'origin':
    case 'origine':
      return 'origin';
    default:
      return cleaned;
  }
}

function extractCleanBaseSlug(rawBase: string): string {
  let slug = slugifyToken(rawBase);
  if (slug === 'dampa') return 'drampa';
  slug = slug.replace(/-tipo$/, '');
  return slug;
}

function finalizeSpeciesFormSlug(
  baseSlug: string,
  formSuffix: string,
): string | null {
  if (!baseSlug || !formSuffix) {
    return null;
  }
  if (baseSlug === 'tauros' && formSuffix === 'paldea') {
    return 'tauros-paldea-combat-breed';
  }
  if (baseSlug === 'darmanitan' && formSuffix === 'galar') {
    return 'darmanitan-galar-standard';
  }
  if (baseSlug === 'toxtricity' && formSuffix === 'gmax') {
    return 'toxtricity-amped-gmax';
  }
  if (baseSlug === 'urshifu' && formSuffix === 'gmax') {
    return 'urshifu-single-strike-gmax';
  }
  if (baseSlug === 'meowstic' && formSuffix === 'mega') {
    return 'meowstic-male-mega';
  }
  if (baseSlug === 'tatsugiri' && formSuffix === 'mega') {
    return 'tatsugiri-curly-mega';
  }
  return `${baseSlug}-${formSuffix}`;
}

function resolveBaseDexNumber(target: PokemonSpriteTarget): number {
  const rawId = (target.id ?? target.speciesId ?? '').trim().toLowerCase();
  if (rawId && Object.hasOwn(POKEROLE_BASE_DEX_OVERRIDES, rawId)) {
    const override = POKEROLE_BASE_DEX_OVERRIDES[rawId];
    if (override !== undefined) {
      return override;
    }
  }
  const num = Math.trunc(Number(target.dexNumber));
  return Number.isFinite(num) && num > 0 ? num : 1;
}

/**
 * Normalizes a Pokérole 3.0 species or custom form descriptor into a canonical PokéAPI slug
 * (e.g. 'charizard-mega-x', 'vulpix-alola', 'growlithe-hisui', 'wooper-paldea', 'gengar-gmax').
 * Returns null if the Pokémon is a base species so `{dexNumber}.png` is used directly.
 */
export function normalizePokeApiFormSlug(
  target: PokemonSpriteTarget,
): string | null {
  const rawId = (target.id ?? target.speciesId ?? '').trim().toLowerCase();
  const rawName = (target.name ?? '').trim();
  const explicitForm = (target.form ?? '').trim();

  // 1. Explicit `form` prop takes precedence
  if (explicitForm) {
    const formSuffix = normalizeFormSuffix(explicitForm);
    if (!formSuffix) return null;

    let baseCandidate = rawId || rawName;
    baseCandidate = baseCandidate
      .replace(/^mega[-\s]+/i, '')
      .replace(/^gigamax[-\s]+|^gigantamax[-\s]+|^g-?max[-\s]+/i, '')
      .replace(/^origin[-\s]+|^archeo/i, '')
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/-(mega(-[xyz])?|alola|alolan|galar|galarian|hisui|hisuian|paldea|paldean|gmax|gigamax|primal|origin)$/i, '')
      .replace(/\s+[XYZ]$/i, '');

    let baseSlug = extractCleanBaseSlug(baseCandidate);
    if (baseSlug.endsWith(`-${formSuffix}`)) {
      baseSlug = baseSlug.slice(0, -(formSuffix.length + 1));
    }
    if (!baseSlug) return null;
    return finalizeSpeciesFormSlug(baseSlug, formSuffix);
  }

  // 2. Direct Pokérole 3.0 special form ID dictionary
  if (rawId && Object.hasOwn(POKEROLE_ID_TO_POKEAPI_SLUG, rawId)) {
    const slug = POKEROLE_ID_TO_POKEAPI_SLUG[rawId];
    if (slug !== undefined) {
      return slug;
    }
  }

  // 3. Known base species (including hyphenated base Pokémon like Ho-Oh, Porygon-Z, Paradoxes)
  if (rawId && BASE_SPECIES_IDS.has(rawId)) {
    return null;
  }

  // 4. Prefix patterns in `id`: mega-charizard-x, gigamax-gengar, gmax-pikachu, origin-giratina
  if (rawId) {
    const megaPrefix = rawId.match(/^mega-(.+?)(?:-([xyz]))?$/);
    if (megaPrefix?.[1]) {
      const base = extractCleanBaseSlug(megaPrefix[1]);
      const variant = megaPrefix[2] ? `mega-${megaPrefix[2]}` : 'mega';
      return finalizeSpeciesFormSlug(base, variant);
    }

    const gmaxPrefix = rawId.match(/^(?:gigamax|gigantamax|gmax)-(.+)$/);
    if (gmaxPrefix?.[1]) {
      return finalizeSpeciesFormSlug(extractCleanBaseSlug(gmaxPrefix[1]), 'gmax');
    }

    const originPrefix = rawId.match(/^origin-(.+)$/);
    if (originPrefix?.[1]) {
      return finalizeSpeciesFormSlug(
        extractCleanBaseSlug(originPrefix[1]),
        'origin',
      );
    }

    // Already-normalized or suffixed IDs: charizard-mega-x, vulpix-alola, gengar-gigamax, pikachu-rock-star
    const suffixMatch = rawId.match(
      /^(.+?)-(mega(?:-[xyz])?|alola|alolan|galar|galarian|hisui|hisuian|paldea|paldean|gmax|gigamax|gigantamax|primal|archeo|origin)$/,
    );
    if (suffixMatch?.[1] && suffixMatch[2]) {
      const base = extractCleanBaseSlug(suffixMatch[1]);
      const norm = normalizeFormSuffix(suffixMatch[2]);
      return norm ? finalizeSpeciesFormSlug(base, norm) : null;
    }

    if (Object.hasOwn(STATIC_FORM_SPRITE_IDS, rawId)) {
      return rawId;
    }
  }

  // 5. Name-based detection when `id` is absent or generic (e.g. "Mega-Charizard X", "Vulpix (Alola)", "Gengar (Gigamax)")
  if (rawName) {
    const megaName = rawName.match(/^Mega[-\s]+(.+?)(?:\s+([XYZ]))?$/i);
    if (megaName?.[1]) {
      const base = extractCleanBaseSlug(megaName[1]);
      const variant = megaName[2]
        ? `mega-${megaName[2].toLowerCase()}`
        : 'mega';
      return finalizeSpeciesFormSlug(base, variant);
    }

    const gmaxName = rawName.match(/^(?:Gigamax|Gigantamax|G-?Max)\s+(.+)$/i);
    if (gmaxName?.[1]) {
      return finalizeSpeciesFormSlug(extractCleanBaseSlug(gmaxName[1]), 'gmax');
    }

    const parenMatch = rawName.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (parenMatch?.[1] && parenMatch[2]) {
      const norm = normalizeFormSuffix(parenMatch[2]);
      if (
        norm &&
        (norm.startsWith('mega') ||
          norm === 'alola' ||
          norm === 'galar' ||
          norm === 'hisui' ||
          norm === 'paldea' ||
          norm === 'gmax' ||
          norm === 'primal' ||
          norm === 'origin')
      ) {
        return finalizeSpeciesFormSlug(extractCleanBaseSlug(parenMatch[1]), norm);
      }
    }
  }

  // 6. Custom hyphenated form slug not in base list (e.g. 'pikachu-rock-star', 'eevee-starter', 'zarude-dada')
  if (rawId && rawId.includes('-')) {
    const slug = slugifyToken(rawId);
    return slug || null;
  }

  return null;
}

function dedupeUrls(urls: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const u of urls) {
    if (u && !seen.has(u)) {
      seen.add(u);
      out.push(u);
    }
  }
  return out;
}

/**
 * Tier 1: Immediate synchronous sprite resolution.
 * Uses `{dexNumber}.png` (+ HOME fallback) for base species, static numeric IDs for known forms,
 * and memory/localStorage cache for previously looked-up dynamic forms.
 */
export function resolvePokemonSpriteSync(
  target: PokemonSpriteTarget,
): SyncSpriteResolution {
  const baseDexNumber = resolveBaseDexNumber(target);
  const baseUrls = [
    getPixelSpriteUrl(baseDexNumber),
    getHomeSpriteUrl(baseDexNumber),
  ];

  const formSlug = normalizePokeApiFormSlug(target);
  if (!formSlug) {
    return {
      urls: baseUrls,
      formSlug: null,
      needsAsyncLookup: false,
      baseDexNumber,
    };
  }

  // Static map hit
  const staticFormId = STATIC_FORM_SPRITE_IDS[formSlug];
  if (typeof staticFormId === 'number') {
    return {
      urls: dedupeUrls([
        getPixelSpriteUrl(staticFormId),
        getHomeSpriteUrl(staticFormId),
        ...baseUrls,
      ]),
      formSlug,
      needsAsyncLookup: false,
      baseDexNumber,
    };
  }

  // Cache hit (memory or localStorage)
  const cached = getCachedFormSprite(formSlug);
  if (cached !== undefined) {
    if (cached === SPRITE_CACHE_MISS_TOKEN) {
      return {
        urls: baseUrls,
        formSlug,
        needsAsyncLookup: false,
        baseDexNumber,
      };
    }

    const numericCached = /^\d+$/.test(cached) ? Number(cached) : null;
    const cachedUrls =
      numericCached !== null
        ? [getPixelSpriteUrl(numericCached), getHomeSpriteUrl(numericCached)]
        : [cached];

    return {
      urls: dedupeUrls([...cachedUrls, ...baseUrls]),
      formSlug,
      needsAsyncLookup: false,
      baseDexNumber,
    };
  }

  // Unmapped alternate form -> provide base fallback immediately and flag Tier 2 lookup
  return {
    urls: baseUrls,
    formSlug,
    needsAsyncLookup: true,
    baseDexNumber,
  };
}

interface PokeApiPokemonPayload {
  id?: number;
  sprites?: {
    front_default?: string | null;
    other?: {
      home?: {
        front_default?: string | null;
      };
      'official-artwork'?: {
        front_default?: string | null;
      };
    };
  };
}

/**
 * Tier 2: Lightweight asynchronous PokéAPI lookup for unmapped alternate forms.
 * Caches resolved sprite URLs (and 404 misses) in memory + localStorage so each form
 * is fetched at most once.
 */
export async function fetchPokemonFormSprite(
  formSlug: string,
  fetchImpl: typeof fetch | undefined = globalThis.fetch,
): Promise<string | null> {
  const normalized = slugifyToken(formSlug);
  if (!normalized) return null;

  const staticId = STATIC_FORM_SPRITE_IDS[normalized];
  if (typeof staticId === 'number') {
    return getPixelSpriteUrl(staticId);
  }

  const cached = getCachedFormSprite(normalized);
  if (cached !== undefined) {
    if (cached === SPRITE_CACHE_MISS_TOKEN) return null;
    return /^\d+$/.test(cached)
      ? getPixelSpriteUrl(Number(cached))
      : cached;
  }

  if (typeof fetchImpl !== 'function') {
    return null;
  }

  const existingPromise = inFlightLookups.get(normalized);
  if (existingPromise) {
    return existingPromise;
  }

  const lookupPromise = (async (): Promise<string | null> => {
    try {
      const response = await fetchImpl(
        `${POKEAPI_POKEMON_ENDPOINT}/${encodeURIComponent(normalized)}`,
        { headers: { Accept: 'application/json' } },
      );

      if (response.status === 404) {
        setCachedFormSprite(normalized, SPRITE_CACHE_MISS_TOKEN);
        return null;
      }

      if (!response.ok) {
        return null;
      }

      const payload = (await response.json()) as PokeApiPokemonPayload | null;
      const candidates: unknown[] = [
        payload?.sprites?.front_default,
        payload?.sprites?.other?.home?.front_default,
        payload?.sprites?.other?.['official-artwork']?.front_default,
        typeof payload?.id === 'number' &&
        Number.isInteger(payload.id) &&
        payload.id > 0
          ? getPixelSpriteUrl(payload.id)
          : null,
      ];
      const spriteUrl =
        candidates.find(
          (candidate): candidate is string =>
            isValidCachedSpriteValue(candidate) && /^https:\/\//i.test(candidate),
        ) ?? null;

      if (spriteUrl) {
        setCachedFormSprite(normalized, spriteUrl);
        return spriteUrl;
      }

      setCachedFormSprite(normalized, SPRITE_CACHE_MISS_TOKEN);
      return null;
    } catch {
      return null;
    } finally {
      inFlightLookups.delete(normalized);
    }
  })();

  inFlightLookups.set(normalized, lookupPromise);
  return lookupPromise;
}

/**
 * Computes a short 1-2 character stylized monogram for the type-tinted fallback badge.
 */
export function getPokemonFallbackInitials(name?: string): string {
  const cleaned = (name ?? '')
    .replace(/^(Mega|Gigamax|Gigantamax|G-?Max|Archeo)[-\s]+/i, '')
    .replace(/\([^)]*\)/g, '')
    .trim();
  if (!cleaned) return '?';
  const words = cleaned.split(/[\s-]+/).filter(Boolean);
  const firstWord = words[0];
  const secondWord = words[1];
  if (firstWord && secondWord) {
    return `${firstWord[0] ?? ''}${secondWord[0] ?? ''}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}
