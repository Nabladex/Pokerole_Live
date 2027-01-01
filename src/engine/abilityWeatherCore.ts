import type { PokemonInstance, WeatherId } from '../types';
import { getOwnRecordValue } from '../utils/recordGuards';

/**
 * Maps Italian ability slugs (from public/data/abilities.json & pokedex.json)
 * and common English synonyms to the canonical IDs checked by the combat/ranks engine.
 * Preserves full backwards compatibility with English IDs used in tests and older saves.
 */
export const ABILITY_ID_ALIASES: Record<string, string> = {
  // 46 combat.ts abilities whose dataset slugs are in Italian
  adattabilita: 'adaptability',
  insettocchi: 'compound-eyes',
  pellearsa: 'dry-skin',
  spargispora: 'effect-spore',
  filtro: 'filter',
  corpodifuoco: 'flame-body',
  fuocardore: 'flash-fire',
  morbidone: 'fluffy',
  foltopelo: 'fur-coat',
  macroforza: 'huge-power',
  tuttafretta: 'hustle',
  geloscaglie: 'ice-scales',
  intrapasso: 'infiltrator',
  spineferrate: 'iron-barbs',
  ferropugno: 'iron-fist',
  levitazione: 'levitate',
  pelledura: 'marvel-scale',
  rompiforma: 'mold-breaker',
  elettrorapid: 'motor-drive',
  multisquame: 'multiscale',
  velenopunte: 'poison-point',
  velenopunto: 'poison-point',
  scudoprisma: 'prism-armor',
  forzapura: 'pure-power',
  cartavetro: 'rough-skin',
  remasabbia: 'sand-rush',
  mangiaerba: 'sap-sipper',
  leggiadro: 'serene-grace',
  affilama: 'sharpness',
  forzabruta: 'sheer-force',
  spalaneve: 'slush-rush',
  cecchino: 'sniper',
  solidroccia: 'solid-rock',
  antisuono: 'soundproof',
  acquascolo: 'storm-drain',
  ferromascella: 'strong-jaw',
  vigore: 'sturdy',
  supersorte: 'super-luck',
  nuotovelox: 'swift-swim',
  tecnico: 'technician',
  grassospesso: 'thick-fat',
  lentifume: 'tinted-lens',
  unghiedure: 'tough-claws',
  piroturbina: 'turboblaze',
  teravolt: 'teravolt',
  imprudenza: 'unaware',
  assorbivolt: 'volt-absorb',
  assorbacqua: 'water-absorb',

  // Italian synonyms for the 13 abilities already using English IDs in abilities.json
  aiutofuoco: 'blaze',
  clorofilla: 'chlorophyll',
  dentistretti: 'guts',
  sguardofermo: 'keen-eye',
  parafulmine: 'lightning-rod',
  erbaiuto: 'overgrow',
  copripioggia: 'rain-dish',
  fugafacile: 'run-away',
  solarpotere: 'solar-power',
  statico: 'static',
  intricopiedi: 'tangled-feet',
  acquaiuto: 'torrent',

  // English synonyms for Entry / Weather / Terrain abilities (canonical = Italian dataset ID)
  drizzle: 'piovischio',
  drought: 'siccita',
  'sand-stream': 'sabbiafiume',
  'sand-veil': 'sabbiavelo',
  'snow-cloak': 'mantelneve',
  'snow-warning': 'scendineve',
  intimidate: 'prepotenza',
  'electric-surge': 'elettrogenesi',
  'grassy-surge': 'erbogenesi',
  'misty-surge': 'nebbiogenesi',
  'psychic-surge': 'psicogenesi',
  pressure: 'pressione',
  frisk: 'indagine',
  'orichalcum-pulse': 'ritmo-doricalco',
  'hadron-engine': 'motore-adronico',
  'intrepid-sword': 'spada-indomita',
  'dauntless-shield': 'scudo-saldo',
  trace: 'traccia',
  imposter: 'sosia',
  'seed-sower': 'spargisemi',
  'sand-spit': 'sputasabbia',

  // alpha-2.2.S: Contact, KO & Immunity abilities
  moxie: 'arroganza',
  'poison-touch': 'velentocco',
  overcoat: 'copricapo',
  telepatia: 'telepathy',
  'no-guard': 'nullodifesa',
  'clear-body': 'corpochiaro',
  'inner-focus': 'forza-interiore',
  forzainteriore: 'forza-interiore',
  fuocodentro: 'forza-interiore',
  'white-smoke': 'fumo-bianco',
  fumobianco: 'fumo-bianco',
  fumochiaro: 'fumo-bianco',
  'hyper-cutter': 'ipertaglio',

  // alpha-2.3.S Blocco B: Passive, Defensive, Status, Form & Pivot abilities
  'wonder-guard': 'magidifesa',
  'magic-guard': 'magic-guard',
  magicscudo: 'magic-guard',
  magiscudo: 'magic-guard',
  contrary: 'inversione',
  'full-metal-body': 'metalprotezione',
  'big-pecks': 'pettinfuori',
  'mirror-armor': 'blindospecchio',
  prankster: 'burla',
  'gale-wings': 'aliraffica',
  'poison-heal': 'velencura',
  'speed-boost': 'acceleratore',
  heatproof: 'antifuoco',
  'ice-body': 'corpogelo',
  hydration: 'idratazione',
  'grass-pelt': 'peloderba',
  'surge-surfer': 'codasurf',
  'sand-force': 'silicoforza',
  'anger-shell': 'iraguscio',
  berserk: 'furore',
  justified: 'giustizia',
  bulletproof: 'antiproiettile',
  'wind-rider': 'vento-propizio',
  unburden: 'agiltecnica',
  simple: 'disinvoltura',

  // Immunities (B.3)
  insomnia: 'insonnia',
  'vital-spirit': 'spiritovivo',
  'sweet-veil': 'dolcevelo',
  limber: 'scioltezza',
  immunity: 'immunita',
  'pastel-veil': 'pastel-veil',
  pastelvelo: 'pastel-veil',
  pastovelo: 'pastel-veil',
  'own-tempo': 'mente-locale',
  'water-veil': 'idrovelo',
  'magma-armor': 'magmascudo',
  'purifying-salt': 'sale-purificante',
  purificasale: 'sale-purificante',
  'good-as-gold': 'corpo-aureo',

  // Reactive Forms & Emergency Exit (B.4)
  disguise: 'fantasmanto',
  'ice-face': 'gelofaccia',
  'stance-change': 'accendilotta',
  'wimp-out': 'fuggifuggi',
  'emergency-exit': 'passoindietro',

  // Corebook v3.0 Ability Field Context & Round Hooks
  'shadow-shield': 'spettroguardia',
  'leaf-guard': 'fogliamanto',
  'thermal-exchange': 'termoscambio',
  oblivious: 'indifferenza',
  'aroma-veil': 'aromavelo',
  'flower-veil': 'fiorvelo',
  comatose: 'sonno-assoluto',
  defiant: 'agonismo',
  competitive: 'tenacia',
  'neutralizing-gas': 'gas-reagente',
  'desolate-land': 'terra-estrema',
  'primordial-sea': 'mare-primordiale',
  'delta-stream': 'flusso-delta',
  'sticky-hold': 'antifurto',
  'quick-feet': 'piedisvelti',
  'rock-head': 'testadura',
  'water-bubble': 'bolladacqua',
  'aura-guard': 'ondascudo',
};

export type AbilitySource =
  | string
  | Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>
  | undefined;

export interface AbilityFieldContext {
  /** Active allies in range (used by Dolcevelo, Pastelvelo, Aromavelo, Fiorvelo). */
  allies?: readonly AbilitySource[];
  /** Active opposing Pokémon on the field (used by Gas Reagente). */
  opponents?: readonly AbilitySource[];
  /** Active battlefield weather (used by Fogliamanto, etc.). */
  weather?: WeatherId;
  /** Current 1-based combat round. */
  currentRound?: number;
  /** Master override flag for soft-warning rules. */
  masterOverride?: boolean;
}

/**
 * Normalizes an ability slug (Italian or English) to its canonical engine ID.
 */
export function normalizeAbilityId(abilityId?: string): string {
  if (!abilityId) return '';
  const cleaned = abilityId.trim().toLowerCase();
  return getOwnRecordValue(ABILITY_ID_ALIASES, cleaned) ?? cleaned;
}

export function getRawEffectiveAbilityId(source?: AbilitySource): string {
  if (!source) return '';
  if (typeof source === 'string') {
    return normalizeAbilityId(source);
  }
  return normalizeAbilityId(source.volatileAbilityId || source.abilityId);
}

/**
 * Corebook v3.0 [p. 566]: Gas Reagente (neutralizing-gas) suppresses all opposing
 * abilities while on the field, except Gas Reagente itself (no Mold Breaker exemption).
 */
export function isAbilitySuppressedByNeutralizingGas(
  abilityId: string,
  fieldContext?: AbilityFieldContext,
): boolean {
  const normalized = normalizeAbilityId(abilityId);
  if (!normalized || normalized === 'gas-reagente') return false;
  const opponents = fieldContext?.opponents;
  if (!opponents || opponents.length === 0) return false;
  return opponents.some((opp) => getRawEffectiveAbilityId(opp) === 'gas-reagente');
}

/**
 * Resolves the effective canonical ability ID of a Pokémon, preferring
 * `volatileAbilityId` (e.g. copied by Traccia / Trace) when present,
 * and respecting opposing Gas Reagente when `fieldContext` is supplied.
 */
export function getEffectiveAbilityId(
  source?: AbilitySource,
  fieldContext?: AbilityFieldContext,
): string {
  const ab = getRawEffectiveAbilityId(source);
  if (!ab) return '';
  if (isAbilitySuppressedByNeutralizingGas(ab, fieldContext)) {
    return '';
  }
  return ab;
}

/**
 * Checks whether a Pokémon's effective ability matches any of the target IDs (IT or EN).
 */
export function hasAbility(
  source: AbilitySource,
  ...targets: string[]
): boolean {
  const norm = getEffectiveAbilityId(source);
  if (!norm) return false;
  return targets.some((t) => norm === normalizeAbilityId(t));
}

/**
 * Magiscudo (magic-guard): immune to indirect damage (weather, entry hazards,
 * burn/poison ticks, move recoil, Life Orb, Rocky Helmet/Rough Skin/Iron Barbs,
 * Leech Seed, Ghost Curse, trapping ticks).
 */
export function isImmuneToIndirectDamage(
  source?: AbilitySource,
  fieldContext?: AbilityFieldContext,
): boolean {
  return getEffectiveAbilityId(source, fieldContext) === 'magic-guard';
}

/**
 * Corebook v3.0 ITA [p. 85, 132, 593]:
 * Magiscudo (magic-guard) and Testadura (rock-head) block Contraccolpo recoil
 * damage (from recoil moves and Assorbisfera). Respects opposing Gas Reagente
 * via `fieldContext`. Unlike `isImmuneToIndirectDamage`, Testadura does NOT
 * block contact damage (Cartavetro/Spineferrate/Bitorzolelmo), weather,
 * hazards, or status ticks.
 */
export function isImmuneToRecoilDamage(
  source?: AbilitySource,
  fieldContext?: AbilityFieldContext,
): boolean {
  const ab = getEffectiveAbilityId(source, fieldContext);
  return ab === 'magic-guard' || ab === 'testadura';
}

export type AbilityBypassScope = 'damage-immunity' | 'full-effect';

/**
 * Corebook v3.0 [p. 580, 584, 592]:
 * - Rompiforma (mold-breaker) ignores damage-blocking immunities only.
 * - Teravolt and Piroturbina (turboblaze) ignore both damage-blocking immunities
 *   and non-immunity defensive/status/stat abilities.
 * Respects opposing Gas Reagente [p. 566] when `fieldContext` is supplied.
 */
export function isDamageImmunityBypassAbility(
  source?: AbilitySource,
  fieldContext?: AbilityFieldContext,
): boolean {
  const ab = getEffectiveAbilityId(source, fieldContext);
  return ab === 'mold-breaker' || ab === 'teravolt' || ab === 'turboblaze';
}

export function isFullEffectBypassAbility(
  source?: AbilitySource,
  fieldContext?: AbilityFieldContext,
): boolean {
  const ab = getEffectiveAbilityId(source, fieldContext);
  return ab === 'teravolt' || ab === 'turboblaze';
}

export const WEATHER_ROCK_BONUS_ROUNDS = 3;

export const WEATHER_ROCK_BY_ITEM_ID: Record<string, WeatherId> = {
  rocciaumida: 'rain',
  rocciacalda: 'sunny',
  roccialiscia: 'sandstorm',
  rocciafredda: 'hail',
};

export function getWeatherRockBonusRoundsFromItemId(
  heldItemId: string | undefined,
  weather: WeatherId,
): number {
  if (!heldItemId || weather === 'none') return 0;
  const rockWeather = getOwnRecordValue(WEATHER_ROCK_BY_ITEM_ID, heldItemId);
  return rockWeather === weather ? WEATHER_ROCK_BONUS_ROUNDS : 0;
}
