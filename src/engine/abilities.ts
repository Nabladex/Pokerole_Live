import type {
  ActiveTransformation,
  BattlefieldState,
  EnvChallengeId,
  ItemData,
  MoveData,
  PendingEntryAbilityPrompt,
  PokemonInstance,
  PokemonSpecies,
  PokemonTransformSnapshot,
  PokemonType,
  RankId,
  StatModifiers,
  StatusAilmentId,
  TerrainId,
  WeatherId,
} from '../types';
import { getOwnRecordValue } from '../utils/recordGuards';
import { getWeatherRockBonusRounds } from './heldItems';
import { RANK_CONFIGS } from './ranks';
import {
  canOverwriteWeather,
  resolvePokemonFieldContext,
  type ResolvedPokemonFieldContext,
  type WeatherContextPokemon,
} from './weather';

/**
 * Maps Italian ability slugs (from public/data/abilities.json & pokedex.json)
 * and common English synonyms to the canonical IDs checked by the combat/ranks engine.
 * Preserves full backwards compatibility with English IDs used in tests and older saves.
 */
const ABILITY_ID_ALIASES: Record<string, string> = {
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

export interface BattleResolutionContextInput {
  /** All active Pokémon currently on the battlefield (1v1, 2v2, or horde). */
  activePokemon?: readonly (WeatherContextPokemon | null | undefined)[];
  /** Fallback active Pokémon list used when `activePokemon` is omitted. */
  fallbackActivePokemon?: readonly (WeatherContextPokemon | null | undefined)[];
  /** Optional explicit AbilityFieldContext override / base context. */
  fieldContext?: AbilityFieldContext;
  /** Held items lookup map for grounding/contact/survival/weather items. */
  itemsMap?: Record<string, ItemData>;
  /** Raw battlefield weather before per-subject weather negation. */
  weather?: WeatherId;
  /** Active battlefield terrain. */
  terrain?: TerrainId;
  /** Active environmental challenge (e.g. Campo Minato). */
  envChallenge?: EnvChallengeId;
  /** Active transformation on the attacker, when applicable. */
  attackerTransform?: ActiveTransformation | null;
  /** Active transformation on the defender, when applicable. */
  defenderTransform?: ActiveTransformation | null;
  /** Active transformation on a single subject (e.g. switch-in or status target). */
  activeTransform?: ActiveTransformation | null;
  /** Master free-override flag for soft-warning rules. */
  masterOverride?: boolean;
}

/**
 * Immutable shared battlefield context carrier for internal engine resolution.
 * Preserves strict per-subject perspective separation (e.g. attacker vs defender
 * opposing Gas Reagente and effective weather) while preventing omitted
 * `fieldContext`, `itemsMap`, `activePokemon`, transforms, or `masterOverride`.
 */
export interface BattleResolutionContext {
  readonly activePokemon: readonly WeatherContextPokemon[];
  readonly itemsMap?: Record<string, ItemData>;
  readonly weather?: WeatherId;
  readonly terrain?: TerrainId;
  readonly envChallenge?: EnvChallengeId;
  readonly attackerTransform?: ActiveTransformation | null;
  readonly defenderTransform?: ActiveTransformation | null;
  readonly activeTransform?: ActiveTransformation | null;
  readonly masterOverride?: boolean;
  readonly baseFieldContext?: AbilityFieldContext;
  /** Resolves full weather + ability field context for a specific subject Pokémon. */
  readonly resolveSubject: (
    subject?: WeatherContextPokemon | null,
    subjectFieldContext?: AbilityFieldContext,
  ) => ResolvedPokemonFieldContext;
  /** Resolves the perspective-specific AbilityFieldContext for a specific subject Pokémon. */
  readonly forSubject: (
    subject?: WeatherContextPokemon | null,
    subjectFieldContext?: AbilityFieldContext,
  ) => AbilityFieldContext | undefined;
}

/**
 * Builds an immutable `BattleResolutionContext` carrier from battlefield inputs.
 */
export function createBattleResolutionContext(
  input: BattleResolutionContextInput = {},
): BattleResolutionContext {
  const rawActive = input.activePokemon ?? input.fallbackActivePokemon ?? [];
  const activePokemon = Object.freeze(
    rawActive.filter(
      (mon): mon is WeatherContextPokemon => mon !== null && mon !== undefined,
    ),
  );
  const weather = input.weather ?? input.fieldContext?.weather;
  const masterOverride =
    input.masterOverride ?? input.fieldContext?.masterOverride;
  const itemsMap = input.itemsMap;
  const baseFieldContext = input.fieldContext;

  const resolveSubject = (
    subject?: WeatherContextPokemon | null,
    subjectFieldContext?: AbilityFieldContext,
  ): ResolvedPokemonFieldContext =>
    resolvePokemonFieldContext({
      subject: subject ?? undefined,
      activePokemon: activePokemon.length > 0 ? activePokemon : undefined,
      weather,
      itemsMap,
      masterOverride,
      fieldContext: subjectFieldContext,
    });

  const forSubject = (
    subject?: WeatherContextPokemon | null,
    subjectFieldContext?: AbilityFieldContext,
  ): AbilityFieldContext | undefined =>
    resolveSubject(subject, subjectFieldContext).fieldContext;

  return Object.freeze({
    activePokemon,
    itemsMap,
    weather,
    terrain: input.terrain,
    envChallenge: input.envChallenge,
    attackerTransform: input.attackerTransform,
    defenderTransform: input.defenderTransform,
    activeTransform: input.activeTransform,
    masterOverride,
    baseFieldContext,
    resolveSubject,
    forSubject,
  });
}

/**
 * Additive, optional round-tracking fields stored on Pokémon instances without
 * requiring a breaking schema migration in saved games or Firestore rooms.
 */
export interface AbilityRoundTrackingFields {
  stanceLockedRound?: number;
  iceFaceHailRounds?: number;
  defiantTriggered?: boolean;
  competitiveTriggered?: boolean;
}

export type AbilityTrackedPokemon = PokemonInstance & AbilityRoundTrackingFields;

/**
 * Additive, optional extreme weather owner tracking on BattlefieldState.
 */
export interface ExtremeWeatherTrackingFields {
  extremeWeatherOwnerId?: string | null;
}

export type ExtremeWeatherBattlefieldState = BattlefieldState &
  ExtremeWeatherTrackingFields;

/**
 * Normalizes an ability slug (Italian or English) to its canonical engine ID.
 */
export function normalizeAbilityId(abilityId?: string): string {
  if (!abilityId) return '';
  const cleaned = abilityId.trim().toLowerCase();
  return getOwnRecordValue(ABILITY_ID_ALIASES, cleaned) ?? cleaned;
}

function getRawEffectiveAbilityId(source?: AbilitySource): string {
  if (!source) return '';
  if (typeof source === 'string') {
    return normalizeAbilityId(source);
  }
  return normalizeAbilityId(source.volatileAbilityId || source.abilityId);
}

export const UNIGNORABLE_BY_MOLD_BREAKER = new Set([
  'metalprotezione',
  'fantasmanto',
  'gelofaccia',
  'accendilotta',
  'prism-armor',
  'spettroguardia',
]);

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

/**
 * Returns the defender's effective ability ID after accounting for opposing
 * Gas Reagente (suppresses all abilities except Gas Reagente itself per Corebook [p. 566])
 * and Rompiforma / Teravolt / Piroturbina according to the requested bypass scope:
 * - `'damage-immunity'`: bypassed by Rompiforma, Teravolt, and Piroturbina.
 * - `'full-effect'` (default): bypassed only by Teravolt and Piroturbina.
 * Abilities in `UNIGNORABLE_BY_MOLD_BREAKER` (e.g. Metalprotezione, Fantasmanto,
 * Gelofaccia, Accendilotta, Scudoprisma, Spettroguardia) are exempt only from
 * Mold Breaker / Teravolt / Piroturbina bypass checks.
 */
export function getDefenderEffectiveAbilityForAttack(
  attacker?: AbilitySource,
  defender?: AbilitySource,
  scope: AbilityBypassScope = 'full-effect',
  fieldContext?: AbilityFieldContext,
  attackerFieldContext?: AbilityFieldContext,
): string {
  const rawDefAb = getRawEffectiveAbilityId(defender);
  if (!rawDefAb) return '';
  if (
    rawDefAb !== 'gas-reagente' &&
    (getRawEffectiveAbilityId(attacker) === 'gas-reagente' ||
      isAbilitySuppressedByNeutralizingGas(rawDefAb, fieldContext))
  ) {
    return '';
  }
  if (UNIGNORABLE_BY_MOLD_BREAKER.has(rawDefAb)) {
    return rawDefAb;
  }
  const effectiveAttackerFieldCtx: AbilityFieldContext | undefined =
    attackerFieldContext ??
    (rawDefAb === 'gas-reagente'
      ? { opponents: [defender] }
      : fieldContext?.opponents?.some(
            (opp) =>
              opp !== attacker &&
              getRawEffectiveAbilityId(opp) === 'gas-reagente',
          )
        ? { opponents: fieldContext.opponents.filter((opp) => opp !== attacker) }
        : undefined);
  const bypasses =
    scope === 'damage-immunity'
      ? isDamageImmunityBypassAbility(attacker, effectiveAttackerFieldCtx)
      : isFullEffectBypassAbility(attacker, effectiveAttackerFieldCtx);
  if (bypasses) {
    return '';
  }
  return rawDefAb;
}

export type EntryAbilityActionKind =
  | 'weather'
  | 'terrain'
  | 'intimidate'
  | 'download'
  | 'intrepid-sword'
  | 'dauntless-shield'
  | 'pressure'
  | 'frisk'
  | 'trace'
  | 'imposter';

export interface EntryAbilityPrompt {
  canonicalId: string;
  nameIt: string;
  buttonLabelIt: string;
  descriptionIt: string;
  kind: EntryAbilityActionKind;
  weather?: WeatherId;
  terrain?: TerrainId;
}

const ENTRY_ABILITY_PROMPTS: Record<string, EntryAbilityPrompt> = {
  piovischio: {
    canonicalId: 'piovischio',
    nameIt: 'Piovischio',
    buttonLabelIt: 'Attiva Pioggia',
    descriptionIt: 'Imposta il Meteo su Pioggia.',
    kind: 'weather',
    weather: 'rain',
  },
  siccita: {
    canonicalId: 'siccita',
    nameIt: 'Siccità',
    buttonLabelIt: 'Attiva Sole Cocente',
    descriptionIt: 'Imposta il Meteo su Sole Cocente.',
    kind: 'weather',
    weather: 'sunny',
  },
  'ritmo-doricalco': {
    canonicalId: 'ritmo-doricalco',
    nameIt: "Ritmo d'Oricalco",
    buttonLabelIt: 'Attiva Sole Cocente',
    descriptionIt: 'Imposta il Meteo su Sole Cocente (+2 Forza sotto Sole).',
    kind: 'weather',
    weather: 'sunny',
  },
  sabbiafiume: {
    canonicalId: 'sabbiafiume',
    nameIt: 'Sabbiafiume',
    buttonLabelIt: 'Attiva Tempesta di Sabbia',
    descriptionIt: 'Imposta il Meteo su Tempesta di Sabbia.',
    kind: 'weather',
    weather: 'sandstorm',
  },
  scendineve: {
    canonicalId: 'scendineve',
    nameIt: 'Scendineve',
    buttonLabelIt: 'Attiva Grandine / Neve',
    descriptionIt: 'Imposta il Meteo su Grandine / Neve.',
    kind: 'weather',
    weather: 'hail',
  },
  'terra-estrema': {
    canonicalId: 'terra-estrema',
    nameIt: 'Terra Estrema',
    buttonLabelIt: 'Attiva Meteo Desertico',
    descriptionIt:
      'Attiva automaticamente il Meteo Desertico finché il Pokémon resta in campo.',
    kind: 'weather',
    weather: 'harsh-sunlight',
  },
  'mare-primordiale': {
    canonicalId: 'mare-primordiale',
    nameIt: 'Mare Primordiale',
    buttonLabelIt: 'Attiva Meteo Temporale',
    descriptionIt:
      'Attiva automaticamente il Meteo Temporale finché il Pokémon resta in campo.',
    kind: 'weather',
    weather: 'heavy-rain',
  },
  'flusso-delta': {
    canonicalId: 'flusso-delta',
    nameIt: 'Flusso Delta',
    buttonLabelIt: 'Attiva Vento Misterioso',
    descriptionIt:
      'Attiva automaticamente il Meteo Vento Misterioso finché il Pokémon resta in campo.',
    kind: 'weather',
    weather: 'strong-winds',
  },
  elettrogenesi: {
    canonicalId: 'elettrogenesi',
    nameIt: 'Elettrogenesi',
    buttonLabelIt: 'Attiva Campo Elettrico',
    descriptionIt: 'Imposta il Campo su Campo Elettrico.',
    kind: 'terrain',
    terrain: 'electric',
  },
  'motore-adronico': {
    canonicalId: 'motore-adronico',
    nameIt: 'Motore Adronico',
    buttonLabelIt: 'Attiva Campo Elettrico',
    descriptionIt: 'Imposta il Campo su Campo Elettrico (+2 Speciale in Campo Elettrico).',
    kind: 'terrain',
    terrain: 'electric',
  },
  erbogenesi: {
    canonicalId: 'erbogenesi',
    nameIt: 'Erbogenesi',
    buttonLabelIt: 'Attiva Campo Erboso',
    descriptionIt: 'Imposta il Campo su Campo Erboso.',
    kind: 'terrain',
    terrain: 'grassy',
  },
  nebbiogenesi: {
    canonicalId: 'nebbiogenesi',
    nameIt: 'Nebbiogenesi',
    buttonLabelIt: 'Attiva Campo Nebbioso',
    descriptionIt: 'Imposta il Campo su Campo Nebbioso.',
    kind: 'terrain',
    terrain: 'misty',
  },
  psicogenesi: {
    canonicalId: 'psicogenesi',
    nameIt: 'Psicogenesi',
    buttonLabelIt: 'Attiva Campo Psichico',
    descriptionIt: 'Imposta il Campo su Campo Psichico.',
    kind: 'terrain',
    terrain: 'psychic',
  },
  prepotenza: {
    canonicalId: 'prepotenza',
    nameIt: 'Prepotenza',
    buttonLabelIt: 'Applica −1 Forza Nemico',
    descriptionIt: "Riduce di 1 la Forza dell'avversario in campo.",
    kind: 'intimidate',
  },
  download: {
    canonicalId: 'download',
    nameIt: 'Download',
    buttonLabelIt: 'Applica +1 For/Spe',
    descriptionIt:
      "Aumenta di +1 Forza o Speciale in base alla difesa minore dell'avversario.",
    kind: 'download',
  },
  'spada-indomita': {
    canonicalId: 'spada-indomita',
    nameIt: 'Spada Indomita',
    buttonLabelIt: 'Applica +2 Forza',
    descriptionIt: 'Aumenta di +2 la Forza entrando in campo.',
    kind: 'intrepid-sword',
  },
  'scudo-saldo': {
    canonicalId: 'scudo-saldo',
    nameIt: 'Scudo Saldo',
    buttonLabelIt: 'Applica +2 Difesa',
    descriptionIt: 'Aumenta di +2 la Difesa entrando in campo.',
    kind: 'dauntless-shield',
  },
  pressione: {
    canonicalId: 'pressione',
    nameIt: 'Pressione',
    buttonLabelIt: 'Dimezza PV Nemico',
    descriptionIt:
      "Fa spendere metà (arr. per eccesso) dei PV rimanenti all'avversario.",
    kind: 'pressure',
  },
  indagine: {
    canonicalId: 'indagine',
    nameIt: 'Indagine',
    buttonLabelIt: 'Rivela Strumento Nemico',
    descriptionIt: "Rivela lo Strumento Tenuto dall'avversario nel Combat Log.",
    kind: 'frisk',
  },
  traccia: {
    canonicalId: 'traccia',
    nameIt: 'Traccia',
    buttonLabelIt: 'Copia Abilità Nemico',
    descriptionIt: "Copia l'abilità effettiva dell'avversario come volatile.",
    kind: 'trace',
  },
  sosia: {
    canonicalId: 'sosia',
    nameIt: 'Sosia',
    buttonLabelIt: 'Attiva Trasformazione',
    descriptionIt:
      "Copia statistiche, mosse e modificatori dell'avversario (senza sovrascrivere PS/specie permanenti).",
    kind: 'imposter',
  },
};

const INTIMIDATE_IMMUNE_ABILITIES = [
  'corpochiaro',
  'forza-interiore',
  'fumo-bianco',
  'metalprotezione',
  'ipertaglio',
];

export function isImmuneToIntimidate(source?: AbilitySource): boolean {
  if (!source) return false;
  return hasAbility(source, ...INTIMIDATE_IMMUNE_ABILITIES);
}

/**
 * Abilities that cannot be copied by Traccia / Trace.
 */
const NON_TRACEABLE_ABILITIES: ReadonlySet<string> = new Set([
  'accendilotta',
  'fantasmanto',
  'gelofaccia',
  'sosia',
  'traccia',
  'magidifesa',
  'spada-indomita',
  'scudo-saldo',
  'metalprotezione',
  'ritmo-doricalco',
  'motore-adronico',
]);

function canCopyAbilityWithTrace(abilityId?: string): boolean {
  const norm = normalizeAbilityId(abilityId);
  if (!norm) return false;
  return !NON_TRACEABLE_ABILITIES.has(norm);
}

const ENTRY_ABILITY_BASE_ROUNDS = 4;

const WEATHER_LABELS_IT: Record<WeatherId, string> = {
  none: 'Nessuno',
  sunny: 'Sole Cocente',
  rain: 'Pioggia',
  sandstorm: 'Tempesta di Sabbia',
  hail: 'Bufera',
  snow: 'Neve',
  'harsh-sunlight': 'Desertico',
  'heavy-rain': 'Temporale',
  'strong-winds': 'Vento Misterioso',
};

const TERRAIN_ENTRY_LABELS_IT: Record<TerrainId, string> = {
  none: 'Nessuno',
  electric: 'Campo Elettrico',
  grassy: 'Campo Erboso',
  psychic: 'Campo Psichico',
  misty: 'Campo Nebbioso',
};

export interface DetectEntryAbilityInput {
  combatantRefId: string;
  pokemonId: string;
  pokemonName: string;
  side: 'attacker' | 'defender' | 'player' | 'foe';
  abilityId?: string;
  volatileAbilityId?: string;
  heldItemId?: string;
  currentWeather?: WeatherId;
  currentTerrain?: TerrainId;
  opponentAbilityIds?: string[];
  /** Effective Defense vs Sp.Defense of the opponent for Download. */
  opponentEffectiveDefense?: number;
  opponentEffectiveSpDefense?: number;
  /** Opponent held item info for Frisk / Indagine. */
  opponentHeldItem?: string;
  opponentItemKnockedOff?: boolean;
  /** Optional opponent ability ID (e.g. Antifurto / Sticky Hold) for Frisk steal check. */
  opponentAbilityId?: string;
  /** Optional flag indicating whether the entering Pokémon already holds an item (defaults to Boolean(heldItemId)). */
  actorHasHeldItem?: boolean;
  /** Optional item catalog map for unstealable item detection. */
  itemsMap?: Record<string, ItemData>;
  /** Opponent current Will points for Pressione / Pressure. */
  opponentCurrentWill?: number;
  /** Optional target refId & state flags for Sosia (Imposter). */
  opponentRefId?: string;
  opponentHasSubstitute?: boolean;
  opponentIsTransformed?: boolean;
  promptId?: string;
  masterOverride?: boolean;
}

const DETECTABLE_ENTRY_ABILITIES = new Set([
  'piovischio',
  'siccita',
  'ritmo-doricalco',
  'sabbiafiume',
  'scendineve',
  'terra-estrema',
  'mare-primordiale',
  'flusso-delta',
  'elettrogenesi',
  'motore-adronico',
  'erbogenesi',
  'psicogenesi',
  'nebbiogenesi',
  'prepotenza',
  'download',
  'spada-indomita',
  'scudo-saldo',
  'pressione',
  'indagine',
  'traccia',
  'sosia',
]);

const TIMERLESS_WEATHER_ENTRY_ABILITIES = new Set([
  'siccita',
  'piovischio',
  'sabbiafiume',
  'terra-estrema',
  'mare-primordiale',
  'flusso-delta',
]);

const EXTREME_WEATHER_BY_ABILITY: Readonly<Record<string, WeatherId>> = {
  'terra-estrema': 'harsh-sunlight',
  'mare-primordiale': 'heavy-rain',
  'flusso-delta': 'strong-winds',
};

export interface ExtremeWeatherSwitchOutResult {
  shouldClearWeather: boolean;
  nextWeather: WeatherId;
  nextOwnerId: string | null;
  logText?: string;
}

/**
 * Corebook v3.0 [p. 564, 572, 593]:
 * Terra Estrema (Desertico), Mare Primordiale (Temporale), and Flusso Delta
 * (Vento Misterioso) end automatically when their owner leaves the field,
 * unless another active Pokémon on the field has the same ability or Master override is set.
 */
export function resolveExtremeWeatherOnSwitchOut(params: {
  leavingPokemon?: AbilitySource & { instanceId?: string; nickname?: string };
  leavingCombatantRefId?: string;
  currentWeather?: WeatherId;
  extremeWeatherOwnerId?: string | null;
  remainingActivePokemons?: readonly (AbilitySource & {
    instanceId?: string;
    combatantRefId?: string;
  })[];
  masterOverride?: boolean;
}): ExtremeWeatherSwitchOutResult {
  const currentWeather = params.currentWeather ?? 'none';
  if (
    currentWeather !== 'harsh-sunlight' &&
    currentWeather !== 'heavy-rain' &&
    currentWeather !== 'strong-winds'
  ) {
    return {
      shouldClearWeather: false,
      nextWeather: currentWeather,
      nextOwnerId: params.extremeWeatherOwnerId ?? null,
    };
  }

  const leavingAb = getRawEffectiveAbilityId(params.leavingPokemon);
  const leavingInstanceId =
    typeof params.leavingPokemon === 'object' && params.leavingPokemon
      ? params.leavingPokemon.instanceId
      : undefined;
  const leavingName =
    typeof params.leavingPokemon === 'object' && params.leavingPokemon?.nickname
      ? params.leavingPokemon.nickname
      : 'Il Pokémon';

  const ownerMatches =
    Boolean(params.extremeWeatherOwnerId) &&
    (params.extremeWeatherOwnerId === params.leavingCombatantRefId ||
      (leavingInstanceId !== undefined &&
        params.extremeWeatherOwnerId === leavingInstanceId));
  const abilityMatches =
    EXTREME_WEATHER_BY_ABILITY[leavingAb] === currentWeather;

  if (!ownerMatches && !abilityMatches) {
    return {
      shouldClearWeather: false,
      nextWeather: currentWeather,
      nextOwnerId: params.extremeWeatherOwnerId ?? null,
    };
  }

  // Check if another remaining active Pokémon sustains the same extreme weather
  const replacementOwner = (params.remainingActivePokemons ?? []).find((mon) => {
    const monId = typeof mon === 'object' && mon ? mon.instanceId : undefined;
    if (leavingInstanceId && monId && monId === leavingInstanceId) {
      return false;
    }
    return EXTREME_WEATHER_BY_ABILITY[getRawEffectiveAbilityId(mon)] === currentWeather;
  });

  if (replacementOwner) {
    const nextOwnerId =
      typeof replacementOwner === 'object' && replacementOwner
        ? (replacementOwner.combatantRefId ?? replacementOwner.instanceId ?? null)
        : null;
    return {
      shouldClearWeather: false,
      nextWeather: currentWeather,
      nextOwnerId,
    };
  }

  if (params.masterOverride) {
    return {
      shouldClearWeather: false,
      nextWeather: currentWeather,
      nextOwnerId: null,
      logText: `Override Master: ${WEATHER_LABELS_IT[currentWeather]} mantenuto nonostante l'uscita di ${leavingName}.`,
    };
  }

  return {
    shouldClearWeather: true,
    nextWeather: 'none',
    nextOwnerId: null,
    logText: `${leavingName} lascia il campo: l'effetto Meteo ${WEATHER_LABELS_IT[currentWeather]} termina!`,
  };
}

/**
 * Corebook v3.0 [p. 568]: Checks whether a revealed held item can be stolen by Indagine (Frisk),
 * respecting Antifurto (Sticky Hold) and unstealable items (Mega Stones, Tera Crystals, Z-Crystals).
 */
export function canStealItemWithFrisk(
  heldItemId?: string,
  opponentAbility?: AbilitySource,
  itemsMap?: Record<string, ItemData>,
): { canSteal: boolean; reasonIt?: string } {
  if (!heldItemId) {
    return { canSteal: false, reasonIt: "L'avversario non tiene alcuno Strumento." };
  }
  if (opponentAbility && hasAbility(opponentAbility, 'antifurto', 'sticky-hold')) {
    return {
      canSteal: false,
      reasonIt: 'Antifurto impedisce il furto dello Strumento.',
    };
  }
  const id = heldItemId.trim().toLowerCase();
  const item = getOwnRecordValue(itemsMap, heldItemId);
  if (
    item?.isMegaStone ||
    item?.isTeraCrystal ||
    item?.zCrystalType ||
    id.includes('megapietra') ||
    id.includes('teracristallo') ||
    id.endsWith('-z')
  ) {
    return {
      canSteal: false,
      reasonIt: `${heldItemId} non può essere rubato.`,
    };
  }
  return { canSteal: true };
}

/**
 * Detects Entry Abilities (Weather, Terrain, Prepotenza, Download, Spada Indomita,
 * Scudo Saldo, Pressione, Indagine, Traccia, Sosia, Ritmo d'Oricalco, Motore Adronico).
 */
export function detectEntryAbilityPrompt(
  input: DetectEntryAbilityInput,
): PendingEntryAbilityPrompt | null {
  const norm = getEffectiveAbilityId({
    abilityId: input.abilityId ?? '',
    volatileAbilityId: input.volatileAbilityId,
  });
  if (!norm || !DETECTABLE_ENTRY_ABILITIES.has(norm)) return null;

  const basePrompt = getOwnRecordValue(ENTRY_ABILITY_PROMPTS, norm);
  if (!basePrompt) return null;

  const id =
    input.promptId ??
    `entry-${norm}-${input.combatantRefId}-${input.pokemonId}`;

  const base = {
    id,
    combatantRefId: input.combatantRefId,
    pokemonId: input.pokemonId,
    pokemonName: input.pokemonName,
    side: input.side,
    abilityId: norm,
    abilityNameIt: basePrompt.nameIt,
  };
  const prefix = `${input.pokemonName} (${basePrompt.nameIt}): `;

  if (basePrompt.kind === 'weather' && basePrompt.weather) {
    if (input.currentWeather && input.currentWeather === basePrompt.weather) {
      return null;
    }
    const overwriteCheck = canOverwriteWeather(
      input.currentWeather,
      basePrompt.weather,
      { masterOverride: input.masterOverride },
    );
    if (!overwriteCheck.allowed) {
      return null;
    }
    const weatherLabel = WEATHER_LABELS_IT[basePrompt.weather];
    const effectKind =
      norm === 'ritmo-doricalco' ? 'orichalcum-pulse' : 'weather';
    if (TIMERLESS_WEATHER_ENTRY_ABILITIES.has(norm)) {
      return {
        ...base,
        effectKind,
        weather: basePrompt.weather,
        summaryIt: `${prefix}attiva ${weatherLabel} (termina quando il Pokémon lascia il campo).`,
      };
    }
    const bonusRounds = getWeatherRockBonusRounds(
      input.heldItemId,
      basePrompt.weather,
    );
    const weatherRounds = ENTRY_ABILITY_BASE_ROUNDS + bonusRounds;
    const rockNote =
      bonusRounds > 0 ? ` (+${bonusRounds} da Roccia Meteo)` : '';
    return {
      ...base,
      effectKind,
      weather: basePrompt.weather,
      weatherRounds,
      summaryIt: `${prefix}attiva ${weatherLabel} per ${weatherRounds} round${rockNote}.`,
    };
  }

  if (basePrompt.kind === 'terrain' && basePrompt.terrain) {
    if (input.currentTerrain && input.currentTerrain === basePrompt.terrain) {
      return null;
    }
    const terrainLabel = TERRAIN_ENTRY_LABELS_IT[basePrompt.terrain];
    const effectKind =
      norm === 'motore-adronico' ? 'hadron-engine' : 'terrain';
    return {
      ...base,
      effectKind,
      terrain: basePrompt.terrain,
      terrainRounds: ENTRY_ABILITY_BASE_ROUNDS,
      summaryIt: `${prefix}attiva ${terrainLabel} per ${ENTRY_ABILITY_BASE_ROUNDS} round.`,
    };
  }

  if (basePrompt.kind === 'intimidate') {
    const opponents = input.opponentAbilityIds ?? [];
    const allImmune =
      opponents.length > 0 && opponents.every((ab) => isImmuneToIntimidate(ab));
    return {
      ...base,
      effectKind: 'intimidate',
      summaryIt: allImmune
        ? `${prefix}gli avversari attivi sono immuni a Prepotenza.`
        : `${prefix}applica −1 Forza (non cumulabile) agli avversari attivi.`,
    };
  }

  if (basePrompt.kind === 'download') {
    const def = input.opponentEffectiveDefense;
    const spDef = input.opponentEffectiveSpDefense;
    const boostStat: keyof StatModifiers =
      def !== undefined && spDef !== undefined && def < spDef
        ? 'strength'
        : 'special';
    const boostLabel = boostStat === 'strength' ? 'Forza' : 'Speciale';
    return {
      ...base,
      effectKind: 'download',
      statBoost: { [boostStat]: 1 },
      summaryIt: `${prefix}aumenta +1 ${boostLabel}.`,
    };
  }

  if (basePrompt.kind === 'intrepid-sword') {
    return {
      ...base,
      effectKind: 'intrepid-sword',
      statBoost: { strength: 2 },
      summaryIt: `${prefix}aumenta +2 Forza.`,
    };
  }

  if (basePrompt.kind === 'dauntless-shield') {
    return {
      ...base,
      effectKind: 'dauntless-shield',
      statBoost: { defense: 2 },
      summaryIt: `${prefix}aumenta +2 Difesa.`,
    };
  }

  if (basePrompt.kind === 'pressure') {
    const willCost =
      input.opponentCurrentWill !== undefined && input.opponentCurrentWill > 0
        ? Math.ceil(input.opponentCurrentWill / 2)
        : undefined;
    return {
      ...base,
      effectKind: 'pressure',
      summaryIt:
        willCost !== undefined
          ? `${prefix}l'avversario spende ${willCost} PV (metà per eccesso).`
          : `${prefix}gli avversari spendono metà (arr. per eccesso) dei PV rimanenti.`,
    };
  }

  if (basePrompt.kind === 'frisk') {
    const hasItem = Boolean(input.opponentHeldItem) && !input.opponentItemKnockedOff;
    const revealedItemId = hasItem ? input.opponentHeldItem : undefined;
    const actorHasItem = Boolean(input.actorHasHeldItem ?? input.heldItemId);
    const stealCheck = revealedItemId
      ? canStealItemWithFrisk(
          revealedItemId,
          input.opponentAbilityId,
          input.itemsMap,
        )
      : { canSteal: false };
    const canSteal = Boolean(revealedItemId) && !actorHasItem && stealCheck.canSteal;
    const summaryIt = revealedItemId
      ? canSteal
        ? `${prefix}rivela lo Strumento dell'avversario: ${revealedItemId} (senza strumento tenuto: può rubarlo!).`
        : !actorHasItem && stealCheck.reasonIt
          ? `${prefix}rivela lo Strumento dell'avversario: ${revealedItemId} (${stealCheck.reasonIt}).`
          : `${prefix}rivela lo Strumento dell'avversario: ${revealedItemId}.`
      : input.opponentItemKnockedOff
        ? `${prefix}lo Strumento dell'avversario è già stato rimosso.`
        : `${prefix}l'avversario non tiene alcuno Strumento.`;
    return {
      ...base,
      effectKind: 'frisk',
      revealedItemId,
      infoOnly: !canSteal,
      summaryIt,
    };
  }

  if (basePrompt.kind === 'trace') {
    const opponents = input.opponentAbilityIds ?? [];
    const copyable = opponents.find((ab) => canCopyAbilityWithTrace(ab));
    const copiedAbilityId = copyable ? normalizeAbilityId(copyable) : undefined;
    return {
      ...base,
      effectKind: 'trace',
      copiedAbilityId,
      summaryIt: copiedAbilityId
        ? `${prefix}copia l'abilità ${copiedAbilityId}.`
        : `${prefix}nessuna abilità avversaria copiabile.`,
    };
  }

  if (basePrompt.kind === 'imposter') {
    if (input.opponentHasSubstitute || input.opponentIsTransformed) {
      return null;
    }
    return {
      ...base,
      effectKind: 'imposter',
      ...(input.opponentRefId ? { targetRefId: input.opponentRefId } : {}),
      summaryIt: `${prefix}si trasforma copiando statistiche, mosse e modificatori dell'avversario.`,
    };
  }

  return null;
}

export interface EntryAbilityApplicationResult {
  weather?: WeatherId;
  weatherRounds?: number;
  extremeWeatherOwnerId?: string | null;
  terrain?: TerrainId;
  terrainRounds?: number;
  selfStatChanges?: Partial<StatModifiers>;
  opponentStatChanges?: Partial<StatModifiers>;
  opponentWillLoss?: number;
  setVolatileAbilityId?: string;
  revealedItemId?: string;
  stolenItemId?: string;
  transformSnapshot?: {
    attributes: PokemonInstance['attributes'];
    knownMoveIds: string[];
    volatileAbilityId?: string;
    modifiers?: StatModifiers;
    transformedState?: PokemonTransformSnapshot;
  };
  transformedState?: PokemonTransformSnapshot;
  updatedActor?: PokemonInstance;
  updatedOpponent?: PokemonInstance;
  logText: string;
}

const IMPOSTER_TRANSFORM_MOVE_IDS = new Set(['trasformazione', 'transform']);

/**
 * Pure helper ready for store integration (Blocco 2.3-D): computes the exact
 * mechanical payload of applying a detected `PendingEntryAbilityPrompt`.
 */
export function resolveEntryAbilityApplication(
  prompt: PendingEntryAbilityPrompt,
  options?: {
    actor?: PokemonInstance;
    actorSpecies?: PokemonSpecies;
    opponent?: PokemonInstance;
    opponentSpecies?: PokemonSpecies;
    opponentModifiers?: StatModifiers;
    stealItem?: boolean;
    itemsMap?: Record<string, ItemData>;
    masterOverride?: boolean;
  },
): EntryAbilityApplicationResult {
  const actor = options?.actor;
  const opponent = options?.opponent;
  switch (prompt.effectKind) {
    case 'weather':
    case 'orichalcum-pulse': {
      const isExtremeAbility = Boolean(
        EXTREME_WEATHER_BY_ABILITY[normalizeAbilityId(prompt.abilityId)],
      );
      return {
        weather: prompt.weather,
        weatherRounds: prompt.weatherRounds,
        ...(isExtremeAbility
          ? { extremeWeatherOwnerId: prompt.combatantRefId || prompt.pokemonId }
          : { extremeWeatherOwnerId: null }),
        logText: prompt.summaryIt,
      };
    }
    case 'terrain':
    case 'hadron-engine':
      return {
        terrain: prompt.terrain,
        terrainRounds: prompt.terrainRounds,
        logText: prompt.summaryIt,
      };
    case 'intimidate': {
      const isMultiTargetPrompt =
        Array.isArray(prompt.targetRefIds) && prompt.targetRefIds.length >= 2;
      if (opponent && !isMultiTargetPrompt) {
        if ((opponent.substituteHp ?? 0) > 0) {
          return {
            logText: `${prompt.pokemonName} (${prompt.abilityNameIt}): ${opponent.nickname} è protetto da un Sostituto ed è immune a Prepotenza.`,
          };
        }
        if (isImmuneToIntimidate(opponent)) {
          return {
            logText: `${prompt.pokemonName} (${prompt.abilityNameIt}): ${opponent.nickname} è immune a Prepotenza.`,
          };
        }
      }
      return {
        opponentStatChanges: { strength: -1 },
        logText: prompt.summaryIt,
      };
    }
    case 'download':
    case 'intrepid-sword':
    case 'dauntless-shield':
      return {
        selfStatChanges: prompt.statBoost,
        logText: prompt.summaryIt,
      };
    case 'pressure': {
      const willLoss =
        opponent && opponent.currentWill > 0
          ? Math.ceil(opponent.currentWill / 2)
          : 0;
      return {
        opponentWillLoss: willLoss,
        logText: prompt.summaryIt,
      };
    }
    case 'frisk': {
      const targetItemId =
        prompt.revealedItemId ??
        (opponent && !opponent.itemKnockedOff && !opponent.itemConsumedInBattle
          ? opponent.heldItem
          : undefined);
      if (!options?.stealItem) {
        return {
          revealedItemId: targetItemId,
          logText: prompt.summaryIt,
        };
      }
      if (!targetItemId) {
        return {
          logText: `${prompt.pokemonName} (${prompt.abilityNameIt}): nessuno Strumento da rubare.`,
        };
      }
      const actorHasActiveItem = Boolean(
        actor?.heldItem && !actor.itemKnockedOff && !actor.itemConsumedInBattle,
      );
      if (actorHasActiveItem && !options.masterOverride) {
        return {
          revealedItemId: targetItemId,
          logText: `${prompt.pokemonName} (${prompt.abilityNameIt}): rivela ${targetItemId}, ma tiene già uno Strumento e non può rubarlo.`,
        };
      }
      const stealCheck = canStealItemWithFrisk(
        targetItemId,
        opponent,
        options.itemsMap,
      );
      if (!stealCheck.canSteal && !options.masterOverride) {
        return {
          revealedItemId: targetItemId,
          logText: `${prompt.pokemonName} (${prompt.abilityNameIt}): rivela ${targetItemId}, ma il furto è bloccato (${stealCheck.reasonIt}).`,
        };
      }
      const updatedActor: PokemonInstance | undefined = actor
        ? {
            ...actor,
            heldItem: targetItemId,
            itemKnockedOff: false,
            itemConsumedInBattle: false,
          }
        : undefined;
      let updatedOpponent: PokemonInstance | undefined;
      if (opponent) {
        const nextOpp: PokemonInstance = { ...opponent };
        delete nextOpp.heldItem;
        updatedOpponent = nextOpp;
      }
      const overrideNote =
        options.masterOverride && (actorHasActiveItem || !stealCheck.canSteal)
          ? ' (Override Master)'
          : '';
      return {
        revealedItemId: targetItemId,
        stolenItemId: targetItemId,
        ...(updatedActor ? { updatedActor } : {}),
        ...(updatedOpponent ? { updatedOpponent } : {}),
        logText: `${prompt.pokemonName} (${prompt.abilityNameIt}): rivela e ruba ${targetItemId}${opponent ? ` da ${opponent.nickname}` : ''}!${overrideNote}`,
      };
    }
    case 'trace':
      return {
        setVolatileAbilityId: prompt.copiedAbilityId,
        logText: prompt.summaryIt,
      };
    case 'imposter': {
      if (!opponent) {
        return { logText: prompt.summaryIt };
      }
      if (actor?.transformedState) {
        return {
          logText: `${prompt.pokemonName} (${prompt.abilityNameIt}): già trasformato in ${actor.transformedState.copiedName}.`,
        };
      }
      if ((opponent.substituteHp ?? 0) > 0) {
        return {
          logText: `${prompt.pokemonName} (${prompt.abilityNameIt}): Trasformazione fallisce perché ${opponent.nickname} è protetto da un Sostituto.`,
        };
      }
      if (opponent.transformedState) {
        return {
          logText: `${prompt.pokemonName} (${prompt.abilityNameIt}): Trasformazione fallisce perché ${opponent.nickname} è già trasformato.`,
        };
      }

      const oppAbility = getEffectiveAbilityId(opponent);
      const copiedAbilityId = canCopyAbilityWithTrace(oppAbility)
        ? oppAbility
        : undefined;
      const oppSpecies = options?.opponentSpecies;
      const actorSpecies = options?.actorSpecies;

      const copiedAttributes: PokemonInstance['attributes'] = {
        ...opponent.attributes,
        ...(actor ? { vitality: actor.attributes.vitality } : {}),
      };

      const copiedMoves = [...opponent.knownMoveIds];
      if (
        actor &&
        !copiedMoves.some((m) =>
          IMPOSTER_TRANSFORM_MOVE_IDS.has(m.trim().toLowerCase()),
        )
      ) {
        const ownTransform = actor.knownMoveIds.find((m) =>
          IMPOSTER_TRANSFORM_MOVE_IDS.has(m.trim().toLowerCase()),
        );
        if (ownTransform) {
          copiedMoves.push(ownTransform);
        }
      }

      const transformedState: PokemonTransformSnapshot = {
        copiedSpeciesId: opponent.speciesId,
        copiedName: oppSpecies?.name || opponent.nickname || opponent.speciesId,
        copiedTypes: oppSpecies ? [...oppSpecies.types] : [],
        ...(copiedAbilityId ? { copiedAbilityId } : {}),
        originalSpeciesId: actor ? actor.speciesId : prompt.pokemonId,
        ...(actorSpecies ? { originalBaseHp: actorSpecies.baseHp } : {}),
        originalAbilityId: actor ? actor.abilityId : prompt.abilityId,
        originalMoves: actor ? [...actor.knownMoveIds] : [],
        originalAttributes: actor
          ? { ...actor.attributes }
          : { ...opponent.attributes },
      };

      const transformSnapshot: NonNullable<
        EntryAbilityApplicationResult['transformSnapshot']
      > = {
        attributes: copiedAttributes,
        knownMoveIds: copiedMoves,
        ...(copiedAbilityId ? { volatileAbilityId: copiedAbilityId } : {}),
        ...(options?.opponentModifiers
          ? { modifiers: { ...options.opponentModifiers } }
          : {}),
        transformedState,
      };

      let updatedActor: PokemonInstance | undefined;
      if (actor) {
        const nextActor: PokemonInstance = {
          ...actor,
          attributes: copiedAttributes,
          knownMoveIds: copiedMoves,
          transformedState,
        };
        if (copiedAbilityId) {
          nextActor.volatileAbilityId = copiedAbilityId;
        } else {
          delete nextActor.volatileAbilityId;
        }
        updatedActor = nextActor;
      }

      return {
        transformSnapshot,
        transformedState,
        ...(updatedActor ? { updatedActor } : {}),
        logText: prompt.summaryIt,
      };
    }
    default:
      return { logText: prompt.summaryIt };
  }
}

// =============================================================================
// Famiglia B.2 — Passive, Indirect Damage, Stat Pipeline & Priority Reactions
// =============================================================================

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

export interface StatChangeWithAbilitiesInput {
  target: AbilitySource & Partial<AbilityRoundTrackingFields>;
  source?: AbilitySource;
  stat: keyof StatModifiers;
  delta: number;
  isSelfInflicted: boolean;
  fieldContext?: AbilityFieldContext;
  defiantTriggered?: boolean;
  competitiveTriggered?: boolean;
}

export interface StatChangeWithAbilitiesResult {
  effectiveDelta: number;
  blocked: boolean;
  inverted: boolean;
  reflectedToSource?: {
    stat: keyof StatModifiers;
    delta: number;
  };
  reactiveStatBoost?: {
    stat: keyof StatModifiers;
    delta: number;
    abilityId: 'agonismo' | 'tenacia';
    markFlag: 'defiantTriggered' | 'competitiveTriggered';
  };
  reasonIt?: string;
}

/**
 * Resolves a stat modifier delta through defensive/reactive abilities:
 * - Inversione (contrary): flips delta (+ <-> -).
 * - Disinvoltura (simple): adds +1 to positive deltas and -1 to negative deltas.
 * - Corpochiaro (clear-body): blocks all opponent stat changes (both increases and drops).
 * - Fumo Bianco (fumo-bianco / fumochiaro),
 *   Metalprotezione (metalprotezione, NOT ignored by Mold Breaker): block opponent reductions.
 * - Fiorvelo (fiorvelo): blocks opponent stat reductions on self and active allies.
 * - Ipertaglio (ipertaglio): blocks opponent Strength reductions.
 * - Pettinfuori (pettinfuori) [p. 579]: blocks ALL Defense reductions (including self-inflicted).
 * - Sguardofermo (keen-eye): blocks opponent Accuracy reductions.
 * - Blindospecchio (blindospecchio): blocks opponent reduction and reflects it to attacker.
 * - Agonismo (agonismo) [p. 553]: +2 Strength once per battle on first stat reduction.
 * - Tenacia (tenacia) [p. 592]: +2 Special once per battle on first opponent stat reduction.
 */
export function resolveStatChangeWithAbilities(
  input: StatChangeWithAbilitiesInput,
): StatChangeWithAbilitiesResult {
  const { target, source, stat, isSelfInflicted, fieldContext } = input;
  const delta = input.delta;
  if (delta === 0) {
    return { effectiveDelta: 0, blocked: false, inverted: false };
  }

  const targetAb = getEffectiveAbilityId(target, fieldContext);
  const effectiveTargetAb = isSelfInflicted
    ? targetAb
    : getDefenderEffectiveAbilityForAttack(
        source,
        target,
        'full-effect',
        fieldContext,
      );

  if (effectiveTargetAb === 'inversione') {
    const invertedDelta = -delta;
    return {
      effectiveDelta: invertedDelta,
      blocked: false,
      inverted: true,
      reasonIt: 'Inversione inverte la modifica statistica.',
    };
  }

  if (effectiveTargetAb === 'disinvoltura') {
    const amplifiedDelta = delta > 0 ? delta + 1 : delta - 1;
    return {
      effectiveDelta: amplifiedDelta,
      blocked: false,
      inverted: false,
      reasonIt: `Disinvoltura amplifica la modifica statistica (${delta > 0 ? '+1' : '-1'} extra).`,
    };
  }

  if (!isSelfInflicted && effectiveTargetAb === 'corpochiaro') {
    return {
      effectiveDelta: 0,
      blocked: true,
      inverted: false,
      reasonIt: 'Modifica statistica avversaria bloccata da Corpochiaro.',
    };
  }

  // Corebook v3.0 [p. 579]: Pettinfuori blocks ALL Defense reductions (including self-inflicted)
  if (delta < 0 && stat === 'defense' && effectiveTargetAb === 'pettinfuori') {
    return {
      effectiveDelta: 0,
      blocked: true,
      inverted: false,
      reasonIt: 'Pettinfuori impedisce la riduzione della Difesa.',
    };
  }

  if (!isSelfInflicted && delta < 0) {
    if (effectiveTargetAb === 'blindospecchio') {
      return {
        effectiveDelta: 0,
        blocked: true,
        inverted: false,
        reflectedToSource: { stat, delta },
        reasonIt: "Blindospecchio riflette la riduzione sull'attaccante!",
      };
    }

    if (
      effectiveTargetAb === 'fumo-bianco' ||
      effectiveTargetAb === 'metalprotezione'
    ) {
      return {
        effectiveDelta: 0,
        blocked: true,
        inverted: false,
        reasonIt: `Riduzione bloccata da ${
          effectiveTargetAb === 'metalprotezione'
            ? 'Metalprotezione'
            : 'Fumochiaro'
        }.`,
      };
    }

    // Corebook v3.0 [p. 564]: Fiorvelo protects self and active allies from non-self-inflicted stat drops
    const hasFlowerVeilProtection =
      effectiveTargetAb === 'fiorvelo' ||
      Boolean(
        fieldContext?.allies?.some(
          (ally) =>
            getDefenderEffectiveAbilityForAttack(
              source,
              ally,
              'full-effect',
              fieldContext,
            ) === 'fiorvelo',
        ),
      );
    if (hasFlowerVeilProtection) {
      return {
        effectiveDelta: 0,
        blocked: true,
        inverted: false,
        reasonIt:
          effectiveTargetAb === 'fiorvelo'
            ? 'Fiorvelo impedisce la riduzione delle statistiche.'
            : 'Fiorvelo di un alleato impedisce la riduzione delle statistiche.',
      };
    }

    if (stat === 'strength' && effectiveTargetAb === 'ipertaglio') {
      return {
        effectiveDelta: 0,
        blocked: true,
        inverted: false,
        reasonIt: 'Ipertaglio impedisce la riduzione della Forza.',
      };
    }
    if (stat === 'accuracy' && effectiveTargetAb === 'keen-eye') {
      return {
        effectiveDelta: 0,
        blocked: true,
        inverted: false,
        reasonIt: 'Sguardofermo impedisce la riduzione della Precisione.',
      };
    }
  }

  // Reactive counterplay abilities when a stat reduction is actually applied (delta < 0)
  if (delta < 0) {
    const targetObj =
      typeof target === 'object' && target !== null ? target : undefined;
    const alreadyDefiant = Boolean(
      input.defiantTriggered ?? targetObj?.defiantTriggered,
    );
    const alreadyCompetitive = Boolean(
      input.competitiveTriggered ?? targetObj?.competitiveTriggered,
    );

    if (effectiveTargetAb === 'agonismo' && !alreadyDefiant) {
      return {
        effectiveDelta: delta,
        blocked: false,
        inverted: false,
        reactiveStatBoost: {
          stat: 'strength',
          delta: 2,
          abilityId: 'agonismo',
          markFlag: 'defiantTriggered',
        },
        reasonIt: 'Agonismo si attiva: +2 Forza (una volta per lotta)!',
      };
    }

    if (
      !isSelfInflicted &&
      effectiveTargetAb === 'tenacia' &&
      !alreadyCompetitive
    ) {
      return {
        effectiveDelta: delta,
        blocked: false,
        inverted: false,
        reactiveStatBoost: {
          stat: 'special',
          delta: 2,
          abilityId: 'tenacia',
          markFlag: 'competitiveTriggered',
        },
        reasonIt: 'Tenacia si attiva: +2 Speciale (una volta per lotta)!',
      };
    }
  }

  return {
    effectiveDelta: delta,
    blocked: false,
    inverted: false,
  };
}

export interface PriorityReactionCheckResult {
  canReact: boolean;
  abilityId?: 'burla' | 'aliraffica';
  itemId?: 'stolascelta';
  reactionPriority?: number;
  targetImmune?: boolean;
  reasonIt?: string;
}

/**
 * Checks whether a move gains Priority Reaction from Stolascelta (Reazione 5 on
 * the chosen move), Burla (Reazione 1 on Support), or Aliraffica (Reazione 1 on
 * Flying).
 */
export function canUseMoveAsPriorityReaction(
  pokemon: Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId' | 'currentHp'> &
    Partial<
      Pick<
        PokemonInstance,
        'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle' | 'choiceLockedMoveId'
      >
    > & {
      maxHp?: number;
    },
  move: Pick<MoveData, 'category' | 'type'> & Partial<Pick<MoveData, 'id'>>,
  _targetTypes?: readonly PokemonType[],
  fieldContext?: AbilityFieldContext,
): PriorityReactionCheckResult {
  if (
    pokemon.heldItem &&
    !pokemon.itemKnockedOff &&
    !pokemon.itemConsumedInBattle &&
    pokemon.heldItem.trim().toLowerCase() === 'stolascelta' &&
    pokemon.choiceLockedMoveId &&
    move.id &&
    move.id === pokemon.choiceLockedMoveId
  ) {
    return {
      canReact: true,
      itemId: 'stolascelta',
      reactionPriority: 5,
      reasonIt: 'Stolascelta: la mossa scelta ottiene Reazione 5.',
    };
  }
  const ab = getEffectiveAbilityId(pokemon, fieldContext);
  if (ab === 'burla' && move.category === 'Support') {
    return {
      canReact: true,
      abilityId: 'burla',
      reactionPriority: 1,
      reasonIt: 'Burla: la mossa di Supporto ottiene Reazione 1.',
    };
  }
  if (ab === 'aliraffica' && move.type === 'Flying') {
    return {
      canReact: true,
      abilityId: 'aliraffica',
      reactionPriority: 1,
      reasonIt: 'Aliraffica: la mossa di Tipo Volante ottiene Reazione 1.',
    };
  }
  return { canReact: false };
}

// =============================================================================
// Famiglia B.3 — Status & Flinch Immunities
// =============================================================================

export type MentalLockEffectId =
  | 'taunt'
  | 'torment'
  | 'spite'
  | 'attract'
  | 'disable'
  | 'encore'
  | 'heal-block';

export type StatusOrVolatileId =
  | StatusAilmentId
  | 'flinched'
  | MentalLockEffectId;

export interface StatusImmunityResult {
  immune: boolean;
  abilityId?: string;
  grantedByAlly?: boolean;
  reasonIt?: string;
}

const PRIMARY_STATUS_SET: ReadonlySet<string> = new Set([
  'burn1',
  'burn2',
  'burn3',
  'paralysis',
  'poison',
  'badlyPoisoned',
  'sleep',
  'frozen',
]);

const ALL_STATUS_AILMENT_SET: ReadonlySet<string> = new Set([
  'burn1',
  'burn2',
  'burn3',
  'paralysis',
  'poison',
  'badlyPoisoned',
  'sleep',
  'confusion',
  'frozen',
  'infatuation',
  'disabled',
]);

const AROMA_VEIL_BLOCKED_SET: ReadonlySet<string> = new Set([
  'infatuation',
  'disabled',
  'taunt',
  'torment',
  'spite',
  'attract',
  'disable',
  'encore',
  'heal-block',
]);

/**
 * Corebook v3.0 [p. 588]: Sonno Assoluto (comatose) treats the holder as always
 * afflicted by Sleep without sleep penalties and immune to all other statuses.
 */
export function isComatoseAbilityActive(
  source?: AbilitySource,
  fieldContext?: AbilityFieldContext,
): boolean {
  return getEffectiveAbilityId(source, fieldContext) === 'sonno-assoluto';
}

/**
 * Centralized ability-based status / volatile / mental-lock immunity check (Corebook 3.0 ITA).
 * Respects Mold Breaker / Teravolt / Turboblaze, Gas Reagente, weather, and active ally auras
 * when `options` / `fieldContext` are supplied.
 */
export function checkStatusImmunityByAbility(
  target: AbilitySource,
  statusOrVolatile: StatusOrVolatileId,
  options?: {
    attackerAbility?: AbilitySource;
    weather?: WeatherId;
    isSelfInflicted?: boolean;
    fieldContext?: AbilityFieldContext;
  },
): StatusImmunityResult {
  const fieldContext = options?.fieldContext;
  const resolveAb = (source: AbilitySource): string =>
    options?.attackerAbility
      ? getDefenderEffectiveAbilityForAttack(
          options.attackerAbility,
          source,
          'full-effect',
          fieldContext,
        )
      : getEffectiveAbilityId(source, fieldContext);

  const ab = resolveAb(target);
  const allyAbilities = (fieldContext?.allies ?? []).map((ally) =>
    resolveAb(ally),
  );
  const hasSelfOrAllyAbility = (
    canonicalId: string,
  ): { matched: boolean; fromAlly: boolean } => {
    if (ab === canonicalId) return { matched: true, fromAlly: false };
    if (allyAbilities.includes(canonicalId)) {
      return { matched: true, fromAlly: true };
    }
    return { matched: false, fromAlly: false };
  };

  // Corebook v3.0 [p. 588]: Sonno Assoluto — always asleep without penalties, immune to all other statuses
  if (ab === 'sonno-assoluto' && ALL_STATUS_AILMENT_SET.has(statusOrVolatile)) {
    return {
      immune: true,
      abilityId: ab,
      reasonIt:
        'Sonno Assoluto rende immune a tutti i Problemi e le Condizioni di Stato (sempre addormentato senza penalità).',
    };
  }

  // Corebook v3.0 [p. 564]: Fogliamanto — blocks new status problems/conditions while Sunny weather is active
  const effectiveWeather = options?.weather ?? fieldContext?.weather;
  if (
    ab === 'fogliamanto' &&
    (effectiveWeather === 'sunny' || effectiveWeather === 'harsh-sunlight') &&
    ALL_STATUS_AILMENT_SET.has(statusOrVolatile)
  ) {
    return {
      immune: true,
      abilityId: ab,
      reasonIt:
        'Fogliamanto impedisce nuovi Problemi o Condizioni di Stato sotto Sole Cocente.',
    };
  }

  if (ab === 'sale-purificante' && PRIMARY_STATUS_SET.has(statusOrVolatile)) {
    return {
      immune: true,
      abilityId: ab,
      reasonIt: 'Sale Purificante rende immune ai Problemi di Stato.',
    };
  }

  // Corebook v3.0 [p. 564]: Fiorvelo — self and active allies immune to non-self-inflicted status problems
  if (!options?.isSelfInflicted && PRIMARY_STATUS_SET.has(statusOrVolatile)) {
    const flowerVeil = hasSelfOrAllyAbility('fiorvelo');
    if (flowerVeil.matched) {
      return {
        immune: true,
        abilityId: 'fiorvelo',
        ...(flowerVeil.fromAlly ? { grantedByAlly: true } : {}),
        reasonIt: flowerVeil.fromAlly
          ? 'Fiorvelo di un alleato rende immune ai Problemi di Stato.'
          : 'Fiorvelo rende immune ai Problemi di Stato.',
      };
    }
  }

  if (statusOrVolatile === 'flinched' && ab === 'forza-interiore') {
    return {
      immune: true,
      abilityId: ab,
      reasonIt: 'Forza Interiore impedisce il Tentennamento.',
    };
  }

  if (statusOrVolatile === 'sleep') {
    if (ab === 'insonnia' || ab === 'spiritovivo') {
      return {
        immune: true,
        abilityId: ab,
        reasonIt: `Immune al Sonno (${ab === 'insonnia' ? 'Insonnia' : 'Spiritovivo'}).`,
      };
    }
    // Corebook v3.0 [p. 562]: Dolcevelo protects self and active allies from Sleep
    const sweetVeil = hasSelfOrAllyAbility('dolcevelo');
    if (sweetVeil.matched) {
      return {
        immune: true,
        abilityId: 'dolcevelo',
        ...(sweetVeil.fromAlly ? { grantedByAlly: true } : {}),
        reasonIt: sweetVeil.fromAlly
          ? 'Immune al Sonno (Dolcevelo di un alleato).'
          : 'Immune al Sonno (Dolcevelo).',
      };
    }
  }

  if (statusOrVolatile === 'paralysis' && ab === 'scioltezza') {
    return {
      immune: true,
      abilityId: ab,
      reasonIt: 'Scioltezza rende immune alla Paralisi.',
    };
  }

  if (statusOrVolatile === 'poison' || statusOrVolatile === 'badlyPoisoned') {
    if (ab === 'immunita') {
      return {
        immune: true,
        abilityId: ab,
        reasonIt: 'Immune al Veleno (Immunità).',
      };
    }
    // Corebook v3.0 [p. 578]: Pastelvelo protects self and active allies from Poison & Badly Poisoned
    const pastelVeil = hasSelfOrAllyAbility('pastel-veil');
    if (pastelVeil.matched) {
      return {
        immune: true,
        abilityId: 'pastel-veil',
        ...(pastelVeil.fromAlly ? { grantedByAlly: true } : {}),
        reasonIt: pastelVeil.fromAlly
          ? 'Immune al Veleno (Pastelvelo di un alleato).'
          : 'Immune al Veleno (Pastelvelo).',
      };
    }
  }

  if (statusOrVolatile === 'confusion' && ab === 'mente-locale') {
    return {
      immune: true,
      abilityId: ab,
      reasonIt: 'Mente Locale rende immune alla Confusione.',
    };
  }

  if (
    (statusOrVolatile === 'burn1' ||
      statusOrVolatile === 'burn2' ||
      statusOrVolatile === 'burn3') &&
    (ab === 'idrovelo' || ab === 'termoscambio')
  ) {
    return {
      immune: true,
      abilityId: ab,
      reasonIt:
        ab === 'termoscambio'
          ? 'Termoscambio rende immune alle Bruciature di ogni Grado.'
          : 'Idrovelo rende immune alla Bruciatura.',
    };
  }

  if (statusOrVolatile === 'frozen' && ab === 'magmascudo') {
    return {
      immune: true,
      abilityId: ab,
      reasonIt: 'Magmascudo rende immune al Congelamento.',
    };
  }

  // Corebook v3.0 [p. 569]: Indifferenza blocks Infatuation / Attract
  if (
    (statusOrVolatile === 'infatuation' || statusOrVolatile === 'attract') &&
    ab === 'indifferenza'
  ) {
    return {
      immune: true,
      abilityId: ab,
      reasonIt: "Indifferenza rende immune allo Stato Infatuazione.",
    };
  }

  // Corebook v3.0 [p. 555]: Aromavelo protects self and active allies from Infatuation and mental locks
  if (AROMA_VEIL_BLOCKED_SET.has(statusOrVolatile)) {
    const aromaVeil = hasSelfOrAllyAbility('aromavelo');
    if (aromaVeil.matched) {
      return {
        immune: true,
        abilityId: 'aromavelo',
        ...(aromaVeil.fromAlly ? { grantedByAlly: true } : {}),
        reasonIt: aromaVeil.fromAlly
          ? 'Aromavelo di un alleato protegge da Infatuazione ed effetti di blocco mentale.'
          : 'Aromavelo protegge da Infatuazione ed effetti di blocco mentale.',
      };
    }
  }

  return { immune: false };
}

// =============================================================================
// Famiglia B.4 — Reactive Shields, Stance Change & Emergency Exit
// =============================================================================

const ICE_FACE_MAX_HP = 2;

/**
 * Corebook v3.0 [p. 565, 571]: Macroforza (huge-power) and Forzapura (pure-power)
 * grant +1 Strength for Starter through Advanced ranks, and +2 for Expert through Champion.
 */
export function getPowerAbilityStrengthBonus(rank: RankId): number {
  const tier = RANK_CONFIGS[rank]?.tier ?? 1;
  return tier >= RANK_CONFIGS.expert.tier ? 2 : 1;
}

export interface PostRollAbilityDamageInput {
  attacker?: AbilitySource;
  defender?: AbilitySource;
  moveCategory: MoveData['category'];
  effectiveMoveType: PokemonType;
  defenderCurrentHp?: number;
  defenderMaxHp?: number;
  fieldContext?: AbilityFieldContext;
}

export interface PostRollAbilityDamageResult {
  delta: number;
  tags: string[];
}

/**
 * Corebook v3.0 [p. 555-589]: resolves flat post-roll final-damage modifiers
 * from defensive abilities (respecting Mold Breaker & Gas Reagente via getDefenderEffectiveAbilityForAttack).
 *
 * - Foltopelo (fur-coat) [p. 564]: -2 final damage on Physical moves.
 * - Geloscaglie (ice-scales) [p. 566]: -2 final damage on Special moves.
 * - Morbidone (fluffy) [p. 574]: -2 final damage on all Physical moves (including ranged)
 *   and +2 final damage on Fire moves.
 * - Grassospesso (thick-fat) [p. 567]: -1 final damage on Fire and Ice moves.
 * - Multisquame (multiscale) [p. 575]: -1 final damage at full HP on Physical/Special moves.
 * - Spettroguardia (spettroguardia) [p. 589]: -2 final damage at full HP on Physical/Special moves (unignorable).
 * - Antifuoco (antifuoco) [p. 555]: -2 final damage on Fire moves.
 * - Pellearsa (dry-skin) [p. 578]: +1 final damage on Fire moves.
 * - Sale Purificante (sale-purificante) [p. 585]: -3 final damage on Ghost moves.
 */
export function resolvePostRollAbilityDamageModifiers(
  input: PostRollAbilityDamageInput,
): PostRollAbilityDamageResult {
  const defAb = getDefenderEffectiveAbilityForAttack(
    input.attacker,
    input.defender,
    'full-effect',
    input.fieldContext,
  );
  if (!defAb) {
    return { delta: 0, tags: [] };
  }

  let delta = 0;
  const tags: string[] = [];
  const isPhysical = input.moveCategory === 'Physical';
  const isSpecial = input.moveCategory === 'Special';
  const moveType = input.effectiveMoveType;
  const isFullHp =
    input.defenderMaxHp !== undefined &&
    input.defenderMaxHp > 0 &&
    input.defenderCurrentHp !== undefined &&
    input.defenderCurrentHp >= input.defenderMaxHp;

  if (defAb === 'fur-coat' && isPhysical) {
    delta -= 2;
    tags.push('(−2 Foltopelo)');
  } else if (defAb === 'ice-scales' && isSpecial) {
    delta -= 2;
    tags.push('(−2 Geloscaglie)');
  } else if (defAb === 'fluffy') {
    if (isPhysical) {
      delta -= 2;
      tags.push('(−2 Morbidone)');
    }
    if (moveType === 'Fire') {
      delta += 2;
      tags.push('(+2 Morbidone Fuoco)');
    }
  } else if (
    defAb === 'thick-fat' &&
    (moveType === 'Fire' || moveType === 'Ice')
  ) {
    delta -= 1;
    tags.push('(−1 Grassospesso)');
  } else if (defAb === 'multiscale' && (isPhysical || isSpecial) && isFullHp) {
    delta -= 1;
    tags.push('(−1 Multisquame)');
  } else if (
    defAb === 'spettroguardia' &&
    (isPhysical || isSpecial) &&
    isFullHp
  ) {
    delta -= 2;
    tags.push('(−2 Spettroguardia)');
  } else if (defAb === 'antifuoco' && moveType === 'Fire') {
    delta -= 2;
    tags.push('(−2 Antifuoco)');
  } else if (defAb === 'dry-skin' && moveType === 'Fire') {
    delta += 1;
    tags.push('(+1 Pellearsa)');
  } else if (defAb === 'sale-purificante' && moveType === 'Ghost') {
    delta -= 3;
    tags.push('(−3 Sale Purificante)');
  }

  return { delta, tags };
}

export interface IceFaceShieldDamageResult {
  triggered: boolean;
  absorbedDamage: number;
  overflowDamage: number;
  remainingShieldHp: number;
  broken: boolean;
  logText?: string;
}

/**
 * Corebook v3.0 [p. 566]: Gelofaccia (ice-face) grants 2 Extra HP in Forma Gelofaccia
 * against Physical and Special damaging moves. Absorbs up to the remaining shield HP,
 * passes overflow damage to regular HP, and switches to Forma Scioglifaccia when shield HP reaches 0.
 */
export function resolveIceFaceShieldDamage(
  defender: Pick<
    PokemonInstance,
    'nickname' | 'abilityId' | 'volatileAbilityId' | 'iceFaceBroken' | 'iceFaceHp'
  >,
  incomingDamage: number,
  moveCategory: MoveData['category'],
  attacker?: AbilitySource,
  fieldContext?: AbilityFieldContext,
): IceFaceShieldDamageResult {
  const currentShieldHp = defender.iceFaceBroken
    ? 0
    : Math.max(0, defender.iceFaceHp ?? ICE_FACE_MAX_HP);
  const defAb = getDefenderEffectiveAbilityForAttack(
    attacker,
    defender,
    'full-effect',
    fieldContext,
  );

  if (
    defAb !== 'gelofaccia' ||
    (moveCategory !== 'Physical' && moveCategory !== 'Special') ||
    incomingDamage <= 0 ||
    currentShieldHp <= 0
  ) {
    return {
      triggered: false,
      absorbedDamage: 0,
      overflowDamage: Math.max(0, incomingDamage),
      remainingShieldHp: currentShieldHp,
      broken: Boolean(defender.iceFaceBroken) || currentShieldHp <= 0,
    };
  }

  const absorbedDamage = Math.min(currentShieldHp, incomingDamage);
  const overflowDamage = Math.max(0, incomingDamage - absorbedDamage);
  const remainingShieldHp = currentShieldHp - absorbedDamage;
  const broken = remainingShieldHp <= 0;

  const logText = broken
    ? overflowDamage > 0
      ? `Gelofaccia (${defender.nickname}): assorbe ${absorbedDamage} danni, si spezza (Forma Scioglifaccia) e passano ${overflowDamage} danni!`
      : `Gelofaccia (${defender.nickname}): assorbe ${absorbedDamage} danni e si spezza (Forma Scioglifaccia)!`
    : `Gelofaccia (${defender.nickname}): assorbe ${absorbedDamage} danni (${remainingShieldHp} PS ghiaccio rimasti)!`;

  return {
    triggered: true,
    absorbedDamage,
    overflowDamage,
    remainingShieldHp,
    broken,
    logText,
  };
}

/**
 * Corebook v3.0 [p. 566]: Returns true ONLY if a Pokémon with broken Gelofaccia
 * (Forma Scioglifaccia, `iceFaceBroken: true`) has stayed one full round under
 * Hail (`hail`) or Snow (`snow`). Never restores on partial 1-HP chip damage
 * or immediate weather activation.
 */
export function shouldRestoreIceFace(
  pokemon: Pick<
    PokemonInstance,
    'abilityId' | 'volatileAbilityId' | 'iceFaceBroken' | 'iceFaceHp'
  > &
    Partial<Pick<AbilityRoundTrackingFields, 'iceFaceHailRounds'>>,
  weather?: WeatherId,
  options?: { completedFullRoundInWeather?: boolean },
): boolean {
  const fullRoundComplete =
    Boolean(options?.completedFullRoundInWeather) ||
    (pokemon.iceFaceHailRounds ?? 0) >= 1;
  return (
    hasAbility(pokemon, 'gelofaccia', 'ice-face') &&
    Boolean(pokemon.iceFaceBroken) &&
    (weather === 'hail' || weather === 'snow') &&
    fullRoundComplete
  );
}

/**
 * Corebook v3.0 [p. 566]: End-of-round progression for Gelofaccia (ice-face).
 * Restores Forma Gelofaccia (2 shield HP) only when `iceFaceBroken` is true
 * and the Pokémon completes a full round under `hail` or `snow`.
 */
export function advanceIceFaceEndOfRound<T extends AbilityTrackedPokemon>(
  pokemon: T,
  weather?: WeatherId,
): { updatedPokemon: T; restored: boolean; eventIt?: string } {
  if (!hasAbility(pokemon, 'gelofaccia', 'ice-face')) {
    return { updatedPokemon: pokemon, restored: false };
  }
  if (!pokemon.iceFaceBroken) {
    if (pokemon.iceFaceHailRounds !== undefined) {
      const cleaned = { ...pokemon };
      delete cleaned.iceFaceHailRounds;
      return { updatedPokemon: cleaned, restored: false };
    }
    return { updatedPokemon: pokemon, restored: false };
  }
  if (weather !== 'hail' && weather !== 'snow') {
    if (pokemon.iceFaceHailRounds !== undefined) {
      const reset = { ...pokemon };
      delete reset.iceFaceHailRounds;
      return { updatedPokemon: reset, restored: false };
    }
    return { updatedPokemon: pokemon, restored: false };
  }
  const nextRounds = (pokemon.iceFaceHailRounds ?? 0) + 1;
  if (nextRounds >= 2) {
    const restoredMon: T = {
      ...pokemon,
      iceFaceBroken: false,
      iceFaceHp: ICE_FACE_MAX_HP,
    };
    delete restoredMon.iceFaceHailRounds;
    return {
      updatedPokemon: restoredMon,
      restored: true,
      eventIt: `❄️ ${pokemon.nickname}: Gelofaccia ripristinata dopo un Round intero sotto ${weather === 'snow' ? 'Neve' : 'Bufera'}!`,
    };
  }
  return {
    updatedPokemon: { ...pokemon, iceFaceHailRounds: nextRounds },
    restored: false,
  };
}

export interface StanceChangeResult {
  changed: boolean;
  nextBladeFormeActive?: boolean;
  allowed: boolean;
  mismatched?: boolean;
  overriddenByMaster?: boolean;
  warningIt?: string;
  logText?: string;
}

/**
 * Corebook v3.0 [p. 552]: Records Aegislash's chosen Accendilotta forme at the
 * start of the round (`stanceLockedRound`).
 */
export function lockStanceForRound<T extends AbilityTrackedPokemon>(
  pokemon: T,
  bladeFormeActive: boolean,
  round: number,
): { updatedPokemon: T; logText?: string } {
  if (!hasAbility(pokemon, 'accendilotta', 'stance-change')) {
    return { updatedPokemon: pokemon };
  }
  const updatedPokemon: T = {
    ...pokemon,
    bladeFormeActive,
    stanceLockedRound: round,
  };
  const formeLabel = bladeFormeActive ? 'Forma Spada' : 'Forma Scudo';
  return {
    updatedPokemon,
    logText: `${pokemon.nickname} (Accendilotta) sceglie ${formeLabel} per il Round ${round}!`,
  };
}

/**
 * Corebook v3.0 [p. 552]: Accendilotta (stance-change) locks Aegislash's forme
 * at the start of the round. Does NOT automatically toggle forme mid-round.
 * - In Forma Spada: only Physical or Special moves are allowed.
 * - In Forma Scudo: only Support moves are allowed.
 * Returns a soft warning on mismatch and honors `masterOverride` for roleplay exceptions.
 */
export function resolveStanceChangeBeforeMove(
  attacker: Pick<
    PokemonInstance,
    'nickname' | 'abilityId' | 'volatileAbilityId' | 'bladeFormeActive'
  > &
    Partial<Pick<AbilityRoundTrackingFields, 'stanceLockedRound'>>,
  move: Pick<MoveData, 'id' | 'nameIt' | 'category'>,
  options?: { currentRound?: number; masterOverride?: boolean },
): StanceChangeResult {
  if (!hasAbility(attacker, 'accendilotta', 'stance-change')) {
    return {
      changed: false,
      nextBladeFormeActive: attacker.bladeFormeActive,
      allowed: true,
    };
  }

  const isBlade = Boolean(attacker.bladeFormeActive);
  const isSupport = move.category === 'Support';
  const isAttack = move.category === 'Physical' || move.category === 'Special';
  const mismatched = (isBlade && isSupport) || (!isBlade && isAttack);

  if (!mismatched) {
    return {
      changed: false,
      nextBladeFormeActive: attacker.bladeFormeActive,
      allowed: true,
      mismatched: false,
    };
  }

  const formeLabel = isBlade ? 'Forma Spada' : 'Forma Scudo';
  const allowedLabel = isBlade ? 'Mosse Fisiche o Speciali' : 'Mosse di Supporto';
  const roundNote =
    attacker.stanceLockedRound !== undefined
      ? ` (bloccata al Round ${attacker.stanceLockedRound})`
      : options?.currentRound !== undefined
        ? ` (Round ${options.currentRound})`
        : '';

  if (options?.masterOverride) {
    const warningIt = `⚠️ Override Master: ${attacker.nickname} (Accendilotta, ${formeLabel}${roundNote}) usa ${move.nameIt} nonostante il vincolo di forma.`;
    return {
      changed: false,
      nextBladeFormeActive: attacker.bladeFormeActive,
      allowed: true,
      mismatched: true,
      overriddenByMaster: true,
      warningIt,
      logText: warningIt,
    };
  }

  const warningIt = `⚠️ ${attacker.nickname} (Accendilotta): in ${formeLabel}${roundNote} può usare solo ${allowedLabel} — scegli la Forma all'inizio del Round o usa Override Master.`;
  return {
    changed: false,
    nextBladeFormeActive: attacker.bladeFormeActive,
    allowed: false,
    mismatched: true,
    warningIt,
    logText: warningIt,
  };
}

export interface EmergencyExitResult {
  triggerDefenderPivot: boolean;
  abilityNameIt?: string;
  logText?: string;
}

/**
 * Fuggifuggi (wimp-out) & Passoindietro (emergency-exit): triggers every time HP drops
 * from strictly above 50% maxHp to <= 50% maxHp (while still > 0) (Corebook v3.0 p. 565, 577).
 */
export function checkEmergencyExitTrigger(
  defender: Pick<
    PokemonInstance,
    'nickname' | 'abilityId' | 'volatileAbilityId' | 'emergencyExitTriggered'
  >,
  hpBefore: number,
  hpAfter: number,
  maxHp: number,
  fieldContext?: AbilityFieldContext,
): EmergencyExitResult {
  const ab = getEffectiveAbilityId(defender, fieldContext);
  if (ab !== 'fuggifuggi' && ab !== 'passoindietro') {
    return { triggerDefenderPivot: false };
  }
  const threshold = Math.floor(maxHp / 2);
  if (hpBefore > threshold && hpAfter > 0 && hpAfter <= threshold) {
    const abilityNameIt = ab === 'fuggifuggi' ? 'Fuggifuggi' : 'Passoindietro';
    return {
      triggerDefenderPivot: true,
      abilityNameIt,
      logText: `${defender.nickname} (${abilityNameIt}) scende sotto il 50% PS e si ritira per far entrare un alleato!`,
    };
  }
  return { triggerDefenderPivot: false };
}

/**
 * alpha-2.4.S: Checks whether a Pokémon has Telepatia / Telepathy, which
 * grants immunity to allies' area/multi-target damaging moves.
 */
export function hasTelepathyAbility(source?: AbilitySource): boolean {
  if (!source) return false;
  return hasAbility(source, 'telepathy', 'telepatia');
}

/**
 * alpha-2.4.S: Returns the redirecting absorption ability triggered by the move type,
 * if any ('lightning-rod' for Electric, 'storm-drain' for Water).
 */
export function getTypeRedirectAbility(
  source?: AbilitySource,
  moveType?: PokemonType | null,
): 'lightning-rod' | 'storm-drain' | null {
  if (!source || !moveType) return null;
  if (moveType === 'Electric' && hasAbility(source, 'lightning-rod', 'parafulmine')) {
    return 'lightning-rod';
  }
  if (moveType === 'Water' && hasAbility(source, 'storm-drain', 'acquascolo')) {
    return 'storm-drain';
  }
  return null;
}

export const SAFETY_GOGGLES_SLUGS = new Set(['visierantisabbia']);

/**
 * Legacy and English aliases for Safety Goggles preserved for backward
 * compatibility with older saved rooms and unit tests. Canonical dataset IDs
 * live in `SAFETY_GOGGLES_SLUGS`.
 */
export const SAFETY_GOGGLES_LEGACY_ALIASES = new Set([
  'visierafiltrante',
  'safety-goggles',
  'safety_goggles',
]);

export interface PowderImmunityOptions {
  activeTransform?:
    | ActiveTransformation
    | { kind?: string; teraType?: PokemonType }
    | null;
  attacker?: AbilitySource | null;
  fieldContext?: AbilityFieldContext;
}

/**
 * alpha-2.4.S: Checks whether a Pokémon is immune to powder/spore moves
 * (Grass type or active Tera Grass, Copricapo / Overcoat ability respecting
 * Mold Breaker and Gas Reagente, or Visierafiltrante / Safety Goggles).
 */
export function isImmuneToPowderMove(
  pokemon?: Pick<
    PokemonInstance,
    'abilityId' | 'volatileAbilityId' | 'heldItem' | 'itemKnockedOff' | 'itemConsumedInBattle' | 'teraType'
  > | null,
  species?: { types?: readonly string[] } | null,
  options?: PowderImmunityOptions,
): boolean {
  if (!pokemon && !species) return false;
  const transform = options?.activeTransform;
  const activeTeraType =
    transform &&
    (transform.kind === 'terastallize' || transform.kind === 'tera') &&
    transform.teraType
      ? transform.teraType
      : undefined;
  const activeTypes: readonly string[] = activeTeraType
    ? [activeTeraType]
    : (species?.types ?? []);
  if (activeTypes.includes('Grass')) {
    return true;
  }
  if (pokemon) {
    const effectiveDefenderAbility = options?.attacker
      ? getDefenderEffectiveAbilityForAttack(
          options.attacker,
          pokemon,
          'full-effect',
          options.fieldContext,
        )
      : getEffectiveAbilityId(pokemon, options?.fieldContext);
    if (effectiveDefenderAbility === 'copricapo') {
      return true;
    }
  }
  if (
    pokemon?.heldItem &&
    !pokemon.itemKnockedOff &&
    !pokemon.itemConsumedInBattle
  ) {
    const itemSlug = pokemon.heldItem.trim().toLowerCase();
    if (
      SAFETY_GOGGLES_SLUGS.has(itemSlug) ||
      SAFETY_GOGGLES_LEGACY_ALIASES.has(itemSlug)
    ) {
      return true;
    }
  }
  return false;
}

