import {
  MAX_OPEN_POTION_UNITS,
  MAX_POKEDEX_SPECIES,
  normalizeTrainer,
} from '../../engine/trainerNormalize';
import { compareLocalizedText } from '../../i18n/locale';
import {
  FORBIDDEN_RECORD_KEYS,
  isSafeRecordKey,
} from '../../utils/recordGuards';
import type {
  AccuracyRollResult,
  DamageRollResult,
  ReactionResult,
} from '../../engine/combat';
import type { CaptureAttemptResult } from '../../engine/capture';
import type { InitiativeRollResult } from '../../engine/dice';
import type {
  ActiveStatus,
  ArenaState,
  BattleFormat,
  BattlefieldState,
  CampaignJournalState,
  CombatLogEntry,
  ContestState,
  DefenseRuleMode,
  ExtendedCheckState,
  ManualNewDayReport,
  MasterActionRequest,
  MasterBattleOptions,
  NpcTrainer,
  OutOfRangeZone,
  PendingReactionChoice,
  PendingReactionPrompt,
  PokeBallId,
  PokedexTracker,
  PokemonEgg,
  PokemonInstance,
  RankId,
  RoomMapState,
  SceneClock,
  ScreenId,
  SocialAttributeKey,
  TargetRedirectionKind,
  TerrainId,
  Trainer,
  TrainerAgeGroup,
  TrainerBadge,
  TrainerExtraSkill,
  TrainerMilestone,
  TrainerSkillKey,
  WeatherId,
} from '../../types';

export type RoomRole = 'master' | 'player';

export type RoomConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface RoomPlayerTrainerSheet {
  concept?: string;
  ageGroup?: TrainerAgeGroup;
  nature?: string;
  currentHp?: number;
  currentWill?: number;
  statuses?: ActiveStatus[];
  strength?: number;
  dexterity?: number;
  vitality?: number;
  insight?: number;
  socialAttributes?: Record<SocialAttributeKey, number>;
  skills?: Partial<Record<TrainerSkillKey, number>>;
  throwSkill?: number;
  extraSkills?: TrainerExtraSkill[];
  milestones?: TrainerMilestone[];
  avatarUrl?: string;
  zMoveUsedToday?: boolean;
}

export interface RoomPlayerEntry {
  playerId: string;
  authUid?: string;
  trainerName: string;
  trainerRank: RankId;
  role: RoomRole;
  team: PokemonInstance[];
  pcBox?: PokemonInstance[];
  money?: number;
  inventory?: Record<string, number>;
  openPotionUnits?: Record<string, number>;
  megaCharges?: number;
  pokedex?: PokedexTracker;
  eggs?: PokemonEgg[];
  ribbons?: string[];
  badges?: number;
  badgeList?: TrainerBadge[];
  trainerSheet?: RoomPlayerTrainerSheet;
  joinedAt: number;
  updatedAt: number;
  lastPatchId: string;
}

export interface InitiativeEntry {
  refId: string;
  name: string;
  ownerName: string;
  initiative: number;
  isWild: boolean;
}

export interface RoomThrowRollResult {
  pool: number;
  dice: number[];
  successes: number;
  throwerName: string;
}

export interface RoomLiveBattleState {
  selectedMoveId: string;
  ballId: PokeBallId;
  holdBackHalf?: boolean;
  useSheerForce?: boolean;
  shieldActive?: boolean;
  extraDice?: number;
  sceneIgnoredPain?: Record<string, number>;
  attackerInit: InitiativeRollResult | null;
  defenderInit: InitiativeRollResult | null;
  accuracyResult: AccuracyRollResult | null;
  reactionResult: ReactionResult | null;
  damageResult: DamageRollResult | null;
  damageApplied: boolean;
  effectsApplied: boolean;
  throwRollResult: RoomThrowRollResult | null;
  captureResult: CaptureAttemptResult | null;
  hitResolved?: boolean;
  manualTargetIds?: string[];
  useZMoveNext?: boolean;
  lastActorName: string | null;
  updatedAt: number;
}

export type RoomManualNewDayReport = ManualNewDayReport & {
  trainerOutcomesByPlayer?: Record<string, ManualNewDayReport['trainerOutcome']>;
};

export interface RoomDocument {
  roomCode: string;
  hostId: string;
  masterUid?: string;
  /** Indice transazionale (max 20) degli ID giocatore presenti nella subcollection `/players/{playerId}`. */
  playerIds?: string[];
  createdAt: number;
  updatedAt: number;
  defenseMode: DefenseRuleMode;
  weather: WeatherId;
  sceneClock?: SceneClock;
  arena: ArenaState;
  wildRoster: PokemonInstance[];
  players: Record<string, RoomPlayerEntry>;
  liveBattle: RoomLiveBattleState;
  initiativeOrder?: InitiativeEntry[];
  activeTurnIndex?: number;
  hideEnemyDetails?: boolean;
  npcRoster?: NpcTrainer[];
  /** Richiesta attiva del Master (opzionale: assente nelle stanze vecchie). */
  masterRequest?: MasterActionRequest | null;
  /** v3.0.0: Prova Estesa di gruppo attiva/recente */
  extendedCheck?: ExtendedCheckState | null;
  /** v3.0.0: Diario di campagna condiviso */
  campaignJournal?: CampaignJournalState;
  /** v3.0.0: Gara Pokémon attiva */
  activeContest?: ContestState | null;
  /** v3.0.0: Ultimo report del tick manuale Nuovo Giorno */
  lastNewDayReport?: RoomManualNewDayReport | null;
  /** Mappa interattiva & tattica stile Roll20 */
  mapState?: RoomMapState;
}

export interface RoomCombatant {
  refId: string;
  ownerId: string | 'wild';
  ownerName: string;
  ownerRole?: RoomRole;
  isLocalOwner: boolean;
  pokemon: PokemonInstance;
}

const ROOM_PREFIXES = [
  'PIKA',
  'CHAR',
  'BULB',
  'SQUI',
  'EEVE',
  'GENG',
  'MEWT',
  'LUCA',
  'GARC',
  'UMBR',
  'RAYQ',
  'SNOR',
  'GYAR',
  'DRAG',
  'GARD',
  'ALAK',
] as const;

const CROCKFORD_BASE32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ROOM_CODE_RANDOM_LENGTH = 12;
const ID_RANDOM_BASE32_LENGTH = 13; // 13 * 5 = 65 bits (>= 64 bits)

function getWebCrypto(): Crypto {
  const webCrypto = globalThis.crypto;
  if (!webCrypto || typeof webCrypto.getRandomValues !== 'function') {
    throw new Error('Web Crypto API (crypto.getRandomValues) non disponibile.');
  }
  return webCrypto;
}

function randomInt(maxExclusive: number, rng?: () => number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new RangeError('maxExclusive must be a positive integer');
  }
  if (maxExclusive === 1) return 0;
  if (rng) {
    return Math.min(
      maxExclusive - 1,
      Math.max(0, Math.floor(rng() * maxExclusive)),
    );
  }
  const webCrypto = getWebCrypto();
  if (maxExclusive <= 256) {
    const limit = 256 - (256 % maxExclusive);
    const buf = new Uint8Array(1);
    for (;;) {
      webCrypto.getRandomValues(buf);
      const val = buf[0];
      if (val !== undefined && val < limit) {
        return val % maxExclusive;
      }
    }
  }
  const limit = 0x1_0000_0000 - (0x1_0000_0000 % maxExclusive);
  const buf = new Uint32Array(1);
  for (;;) {
    webCrypto.getRandomValues(buf);
    const val = buf[0];
    if (val !== undefined && val < limit) {
      return val % maxExclusive;
    }
  }
}

function randomAlphabetChars(
  length: number,
  alphabet: string,
  rng?: () => number,
): string {
  if (length <= 0) return '';
  const alphabetLen = alphabet.length;
  if (alphabetLen === 0 || alphabetLen > 256) {
    throw new RangeError('alphabet length must be between 1 and 256');
  }
  if (rng) {
    let out = '';
    for (let i = 0; i < length; i += 1) {
      out += alphabet[randomInt(alphabetLen, rng)];
    }
    return out;
  }
  const webCrypto = getWebCrypto();
  const limit = 256 - (256 % alphabetLen);
  const buf = new Uint8Array(length);
  let out = '';
  while (out.length < length) {
    webCrypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && out.length < length; i += 1) {
      const value = buf[i];
      if (value !== undefined && value < limit) {
        out += alphabet[value % alphabetLen];
      }
    }
  }
  return out;
}

export function generatePlayerId(rng?: () => number): string {
  const partA = Date.now().toString(36);
  const partB = randomAlphabetChars(
    ID_RANDOM_BASE32_LENGTH,
    CROCKFORD_BASE32_ALPHABET,
    rng,
  ).toLowerCase();
  return `plr_${partA}${partB}`.replace(/[^a-z0-9_]/g, '');
}

export function generatePatchId(rng?: () => number): string {
  const partA = Date.now().toString(36);
  const partB = randomAlphabetChars(
    ID_RANDOM_BASE32_LENGTH,
    CROCKFORD_BASE32_ALPHABET,
    rng,
  ).toLowerCase();
  return `patch_${partA}_${partB}`;
}

export function generateRoomCode(rng?: () => number): string {
  const prefixIdx = randomInt(ROOM_PREFIXES.length, rng);
  const chars = randomAlphabetChars(
    ROOM_CODE_RANDOM_LENGTH,
    CROCKFORD_BASE32_ALPHABET,
    rng,
  );
  return `${ROOM_PREFIXES[prefixIdx]}-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function normalizeRoomCode(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
}

export function isValidRoomCode(code: string): boolean {
  const normalized = normalizeRoomCode(code);
  return (
    normalized.length >= 4 &&
    normalized.length <= 24 &&
    /^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(normalized)
  );
}

export function buildRoomInviteUrl(
  roomCode: string,
  baseLocation?: { origin: string; pathname: string },
): string {
  const code = normalizeRoomCode(roomCode);
  const loc =
    baseLocation ??
    (typeof window !== 'undefined' && window.location
      ? window.location
      : null);
  if (!loc || !loc.origin || loc.origin === 'null') {
    return `?room=${encodeURIComponent(code)}`;
  }
  return `${loc.origin}${loc.pathname || '/'}?room=${encodeURIComponent(code)}`;
}

export function extractRoomInviteCode(search: string): string | null {
  if (!search) return null;
  const raw = new URLSearchParams(search).get('room')?.trim();
  if (!raw || !/^[A-Za-z0-9-]+$/.test(raw)) return null;
  const normalized = normalizeRoomCode(raw);
  return isValidRoomCode(normalized) ? normalized : null;
}

/**
 * Recursively remove object keys with `undefined` values before writing to Firestore.
 * Firestore throws on `undefined` anywhere inside documents or arrays.
 */
export function stripUndefined<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = stripUndefined(v);
    }
  }
  return out as T;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sanitizeFiniteInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : 0;
}

export function sanitizePositiveInt(
  value: unknown,
  fallback = 1,
  max?: number,
): number {
  const safeMax =
    typeof max === 'number' && Number.isFinite(max)
      ? Math.max(1, Math.floor(max))
      : undefined;
  const clampUpper = (n: number): number =>
    safeMax !== undefined ? Math.min(safeMax, n) : n;
  const safeFallback =
    typeof fallback === 'number' && Number.isFinite(fallback)
      ? clampUpper(Math.max(1, Math.floor(fallback)))
      : 1;
  return typeof value === 'number' && Number.isFinite(value)
    ? clampUpper(Math.max(1, Math.floor(value)))
    : safeFallback;
}

export function buildUniquePokemonInstanceId(
  preferredId: string,
  existingIds: ReadonlySet<string>,
  now: number,
): string {
  const trimmed = typeof preferredId === 'string' ? preferredId.trim() : '';
  if (trimmed.length > 0 && !existingIds.has(trimmed)) {
    return trimmed;
  }
  const base = trimmed.length > 0 ? trimmed : 'pkmn';
  let candidate = `${base}_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  let counter = 1;
  while (existingIds.has(candidate)) {
    candidate = `${base}_${now.toString(36)}_${counter}`;
    counter += 1;
  }
  return candidate;
}

export function makeCombatantRef(
  ownerId: string | 'wild',
  instanceId: string,
): string {
  return `${ownerId}:${instanceId}`;
}

export function parseCombatantRef(
  refId: string | null,
): { ownerId: string | 'wild'; instanceId: string } | null {
  if (!refId) return null;
  const sep = refId.indexOf(':');
  if (sep <= 0 || sep >= refId.length - 1) return null;
  const ownerId = refId.slice(0, sep);
  const instanceId = refId.slice(sep + 1);
  return {
    ownerId: ownerId === 'wild' ? 'wild' : ownerId,
    instanceId,
  };
}

export function createEmptyLiveBattle(now: number = Date.now()): RoomLiveBattleState {
  return {
    selectedMoveId: '',
    ballId: 'poke-ball',
    holdBackHalf: false,
    useSheerForce: true,
    shieldActive: false,
    extraDice: 0,
    sceneIgnoredPain: {},
    attackerInit: null,
    defenderInit: null,
    accuracyResult: null,
    reactionResult: null,
    damageResult: null,
    damageApplied: false,
    effectsApplied: false,
    hitResolved: false,
    throwRollResult: null,
    captureResult: null,
    lastActorName: null,
    updatedAt: now,
  };
}

export function buildRoomCombatants(
  roomDoc: Pick<RoomDocument, 'players' | 'wildRoster'>,
  localPlayerId: string,
): RoomCombatant[] {
  const result: RoomCombatant[] = [];
  const players = Object.values(roomDoc.players ?? {});

  players.sort((a, b) => {
    if (a.playerId === localPlayerId && b.playerId !== localPlayerId) return -1;
    if (b.playerId === localPlayerId && a.playerId !== localPlayerId) return 1;
    if (a.role === 'master' && b.role !== 'master') return -1;
    if (b.role === 'master' && a.role !== 'master') return 1;
    return compareLocalizedText(a.trainerName, b.trainerName);
  });

  for (const entry of players) {
    const isLocal = entry.playerId === localPlayerId;
    for (const pkmn of entry.team ?? []) {
      result.push({
        refId: makeCombatantRef(entry.playerId, pkmn.instanceId),
        ownerId: entry.playerId,
        ownerName: entry.trainerName,
        ownerRole: entry.role,
        isLocalOwner: isLocal,
        pokemon: pkmn,
      });
    }
  }

  for (const wild of roomDoc.wildRoster ?? []) {
    result.push({
      refId: makeCombatantRef('wild', wild.instanceId),
      ownerId: 'wild',
      ownerName: 'Selvatico',
      isLocalOwner: false,
      pokemon: wild,
    });
  }

  return result;
}

export function resolveRoomCombatant(
  combatants: RoomCombatant[],
  refId: string | null,
): RoomCombatant | null {
  if (!refId) return null;
  const exact = combatants.find((c) => c.refId === refId);
  if (exact) return exact;
  return combatants.find((c) => c.pokemon.instanceId === refId) ?? null;
}

export interface ActiveArenaCombatantEntry {
  refId: string;
  pokemon: PokemonInstance;
}

export function collectActiveArenaCombatants(
  arena: Pick<ArenaState, 'attackerId' | 'defenderId' | 'battlefield'>,
  combatants: RoomCombatant[],
  options?: {
    updatedPokemons?: readonly PokemonInstance[];
    excludeRefIds?: ReadonlySet<string>;
    livingOnly?: boolean;
  },
): ActiveArenaCombatantEntry[] {
  const bf = arena.battlefield;
  const ids = new Set<string>();
  const add = (id?: string | null) => {
    if (id && !options?.excludeRefIds?.has(id)) ids.add(id);
  };
  add(arena.attackerId);
  add(arena.defenderId);
  for (const list of [
    bf?.allySideIds,
    bf?.foeSideIds,
    bf?.extraAttackerIds,
    bf?.extraDefenderIds,
  ]) {
    if (list) for (const id of list) add(id);
  }
  const byId = new Map<string, PokemonInstance>();
  if (options?.updatedPokemons) {
    for (const p of options.updatedPokemons) byId.set(p.instanceId, p);
  }
  const out: ActiveArenaCombatantEntry[] = [];
  const seen = new Set<string>();
  for (const refId of ids) {
    const base = resolveRoomCombatant(combatants, refId)?.pokemon;
    const instId = base?.instanceId ?? parseCombatantRef(refId)?.instanceId ?? refId;
    const mon = byId.get(instId) ?? base;
    if (!mon || seen.has(mon.instanceId)) continue;
    if (options?.livingOnly && mon.currentHp <= 0) continue;
    seen.add(mon.instanceId);
    out.push({ refId, pokemon: mon });
  }
  return out;
}

export const DEFAULT_MASTER_BATTLE_OPTIONS: Required<MasterBattleOptions> = {
  allowFreeTransformations: false,
  dynamaxSpotActive: false,
  hideMoveEffectiveness: false,
  freePokeballs: false,
  lockManualPokedexAdd: false,
};

const strSet = <T extends string>(s: string): Set<T> =>
  new Set<T>(s.split(' ') as T[]);

export const VALID_OUT_OF_RANGE_ZONES: ReadonlySet<OutOfRangeZone> = strSet(
  'sky underground underwater shadow',
);

export const VALID_WEATHER_IDS: ReadonlySet<WeatherId> = strSet(
  'none sunny rain sandstorm hail snow harsh-sunlight heavy-rain strong-winds',
);

export const VALID_TERRAIN_IDS: ReadonlySet<TerrainId> = strSet(
  'none grassy electric psychic misty',
);

export const VALID_SCREEN_IDS: ReadonlySet<ScreenId> = strSet(
  'reflect light-screen aurora-veil',
);

export const VALID_REACTION_CHOICES: ReadonlySet<PendingReactionChoice> = strSet(
  'dodge clash reaction_move take_hit',
);

export type PendingReactionExtendedChoice = NonNullable<
  PendingReactionPrompt['reactionChoice']
>;

export const VALID_EXTENDED_REACTION_CHOICES = strSet<PendingReactionExtendedChoice>(
  'dodge clash reaction_move take_hit shield auto_immune',
);

export const VALID_BATTLE_FORMATS = strSet<BattleFormat>('1v1 2v2 horde');

export const VALID_REDIRECTION_KINDS = strSet<TargetRedirectionKind>(
  'follow_me rage_powder bodyguard',
);

export const MAX_ACTIVE_TEAM_SIZE = 6;

export const ARENA_DEPLOYED_GUARD_ERROR =
  'Ritira prima il Pokémon dall’Arena attiva prima di depositarlo o scambiarlo.';

export const DEFAULT_ROOM_PLAYER_MONEY = 2000;

export const MASTER_REQUEST_KIND_LABEL: Record<MasterActionRequest['kind'], string> = {
  skill_check: 'Prova abilità',
  arena_reaction: 'Reazione in Arena',
  item_or_rest: 'Oggetto/Riposo',
  switch_pokemon: 'Cambio Pokémon',
};

export const PENDING_REACTION_CHOICE_LABEL: Record<PendingReactionChoice, string> = {
  dodge: 'Schivata',
  clash: 'Scontro',
  reaction_move: 'Mossa di Reazione',
  take_hit: 'Incassa il colpo',
  shield: 'Mossa Scudo',
  auto_immune: 'Immune',
};

export function makeLocalLogEntry(
  round: number,
  kind: CombatLogEntry['kind'],
  text: string,
  now: number = Date.now(),
): CombatLogEntry {
  return {
    id: `log-${now}-${Math.random().toString(36).slice(2, 6)}`,
    // Keep deterministic 24-hour 'it-IT' HH:MM:SS formatting so shared room
    // CombatLogEntry.timestamp strings stay consistent across mixed-locale clients.
    timestamp: new Date(now).toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    round: sanitizePositiveInt(round, 1),
    kind,
    text,
  };
}

export function createClearedBattlefield(
  prev?: BattlefieldState,
): BattlefieldState {
  const cleaned: BattlefieldState = {
    ...(isPlainObject(prev) ? prev : {}),
    terrain: 'none',
    attackerHazards: [],
    defenderHazards: [],
    attackerScreens: [],
    defenderScreens: [],
    battleFormat: '1v1',
    allySideIds: [],
    foeSideIds: [],
    extraAttackerIds: [],
    extraDefenderIds: [],
    attackerChargingMoveId: null,
    defenderChargingMoveId: null,
    attackerMustRecharge: false,
    defenderMustRecharge: false,
    selectedTargetIds: [],
    activeRedirections: [],
    ballFetchTriggeredByRefIds: [],
  };
  const record = cleaned as unknown as Record<string, unknown>;
  for (const k of 'attackerTransform defenderTransform transformsByRefId mustRechargeByRefId dynamaxUsedInBattle dynamaxUsedByTrainerId teraUsedInBattle teraUsedByTrainerId zMoveUsedInBattle zMoveUsedByTrainerId attackerCover defenderCover envChallenge weatherRoundsLeft extremeWeatherOwnerId terrainRoundsLeft grassyTerrainOwnerSide screenRoundsLeft attackerTailwindRounds defenderTailwindRounds trickRoomActive'.split(' ')) {
    delete record[k];
  }
  return cleaned;
}

export const REACTION_ACTION_CONSUMING_CHOICES = strSet<PendingReactionExtendedChoice>(
  'dodge clash reaction_move shield',
);

export const EXTENDED_REACTION_CHOICE_LABEL: Record<
  PendingReactionExtendedChoice,
  string
> = {
  dodge: 'Schivata',
  clash: 'Scontro',
  reaction_move: 'Mossa di Reazione',
  take_hit: 'Incassa il colpo',
  shield: 'Scudo',
  auto_immune: 'Immunità automatica',
};

export function extractTrainerSheetFromTrainer(
  trainer: Trainer,
): RoomPlayerTrainerSheet {
  return {
    concept: trainer.concept,
    ageGroup: trainer.ageGroup,
    nature: trainer.nature,
    currentHp: trainer.currentHp,
    currentWill: trainer.currentWill,
    statuses: trainer.statuses,
    strength: trainer.strength,
    dexterity: trainer.dexterity,
    vitality: trainer.vitality,
    insight: trainer.insight,
    socialAttributes: trainer.socialAttributes,
    skills: trainer.skills,
    throwSkill: trainer.throwSkill,
    extraSkills: trainer.extraSkills,
    milestones: trainer.milestones,
    avatarUrl: trainer.avatarUrl,
    ...(trainer.zMoveUsedToday ? { zMoveUsedToday: true } : {}),
  };
}

export function buildSyntheticTrainerFromRoomPlayer(entry: RoomPlayerEntry): Trainer {
  const sheet = entry.trainerSheet;
  const mergedSkills =
    sheet?.skills !== undefined
      ? {
          ...sheet.skills,
          ...(typeof sheet.throwSkill === 'number' &&
          sheet.skills.throw === undefined
            ? { throw: sheet.throwSkill }
            : {}),
        }
      : undefined;
  const normalized = normalizeTrainer({
    ...(sheet ?? {}),
    ...(mergedSkills !== undefined ? { skills: mergedSkills } : {}),
    name: entry.trainerName,
    rank: entry.trainerRank,
    money: entry.money ?? DEFAULT_ROOM_PLAYER_MONEY,
    inventory: entry.inventory ?? {},
    ...(entry.openPotionUnits !== undefined
      ? { openPotionUnits: entry.openPotionUnits }
      : {}),
    megaCharges: entry.megaCharges ?? 10,
    pcBox: entry.pcBox ?? [],
    pokedex: entry.pokedex,
    eggs: entry.eggs,
    ribbons: entry.ribbons,
    badges: entry.badges ?? 0,
    badgeList: entry.badgeList ?? [],
  });
  return {
    ...normalized,
    zMoveUsedToday: Boolean(sheet?.zMoveUsedToday),
  };
}

export const VALID_CONTEST_PHASES: ReadonlySet<ContestState['phase']> = strSet(
  'setup introduction appeal results',
);

export const MAX_ROOM_PLAYER_IDS = 20;
export const MAX_ROOM_PLAYER_ID_LENGTH = 128;

export function isSafeRoomPlayerIndexId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= MAX_ROOM_PLAYER_ID_LENGTH &&
    isSafeRecordKey(value) &&
    !value.includes('.') &&
    !value.includes('/')
  );
}

export function sanitizeRoomPlayerIds(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object' || !(Symbol.iterator in raw)) {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw as Iterable<unknown>) {
    if (!isSafeRoomPlayerIndexId(item) || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
    if (out.length >= MAX_ROOM_PLAYER_IDS) break;
  }
  return out;
}

export function mergeRoomPlayerIds(
  existing: unknown,
  addIds: Iterable<unknown>,
): string[] {
  const out = sanitizeRoomPlayerIds(existing);
  if (out.length >= MAX_ROOM_PLAYER_IDS) return out;
  const seen = new Set(out);
  for (const item of addIds) {
    if (!isSafeRoomPlayerIndexId(item) || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
    if (out.length >= MAX_ROOM_PLAYER_IDS) break;
  }
  return out;
}

export function areStringArraysEqual(
  a: readonly string[],
  b: readonly string[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export const MAX_ROOM_PLAYER_MONEY = 999_999_999;
const MAX_ROOM_PLAYER_MEGA_CHARGES = 10;
export const DEFAULT_ROOM_PLAYER_NAME = 'Allenatore';
export const DEFAULT_ROOM_PLAYER_RANK: RankId = 'starter';

const VALID_PLAYER_TRAINER_RANKS = [
  'starter',
  'rookie',
  'standard',
  'advanced',
  'expert',
  'ace',
  'master',
  'champion',
] as const satisfies readonly RankId[];

const VALID_PLAYER_TRAINER_RANK_SET: ReadonlySet<string> = new Set(
  VALID_PLAYER_TRAINER_RANKS,
);

export const PLAYER_BOUNDS = {
  money: MAX_ROOM_PLAYER_MONEY,
  megaCharges: MAX_ROOM_PLAYER_MEGA_CHARGES,
  badges: 100,
  team: 12,
  pcBox: 300,
  inventory: 300,
  openPotionUnits: MAX_OPEN_POTION_UNITS,
  pokedexSpecies: MAX_POKEDEX_SPECIES,
  eggs: 60,
  ribbons: 100,
  badgeList: 100,
  trainerSheet: 32,
  trainerNameMin: 1,
  trainerNameMax: 80,
  lastPatchId: 128,
  trainerRanks: VALID_PLAYER_TRAINER_RANKS,
  bond: 5,
} as const;

export function isValidPlayerTrainerRank(rank: unknown): rank is RankId {
  return typeof rank === 'string' && VALID_PLAYER_TRAINER_RANK_SET.has(rank);
}

export function sanitizePlayerTrainerRank(
  rank: unknown,
  fallback: RankId = DEFAULT_ROOM_PLAYER_RANK,
): RankId {
  return isValidPlayerTrainerRank(rank) ? rank : fallback;
}

export function sanitizePlayerTrainerName(
  name: unknown,
  fallback = DEFAULT_ROOM_PLAYER_NAME,
): string {
  if (typeof name === 'string') {
    const trimmed = name.trim().slice(0, PLAYER_BOUNDS.trainerNameMax);
    if (trimmed.length >= PLAYER_BOUNDS.trainerNameMin) {
      return trimmed;
    }
  }
  const cleanFallback = fallback.trim().slice(0, PLAYER_BOUNDS.trainerNameMax);
  return cleanFallback.length >= PLAYER_BOUNDS.trainerNameMin
    ? cleanFallback
    : DEFAULT_ROOM_PLAYER_NAME;
}

export function sanitizePlayerLastPatchId(patchId: unknown): string {
  return typeof patchId === 'string'
    ? patchId.slice(0, PLAYER_BOUNDS.lastPatchId)
    : '';
}

export function sanitizePlayerTimestamp(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, value);
  }
  return typeof fallback === 'number' && Number.isFinite(fallback)
    ? Math.max(0, fallback)
    : 0;
}

export const NPC_ROSTER_BOUNDS = {
  roster: 100,
  team: 12,
} as const;

export { FORBIDDEN_RECORD_KEYS, isSafeRecordKey };

export function clampNonNegativeBoundedInt(
  value: unknown,
  max = Infinity,
  fallback = 0,
): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(max, Math.floor(value)))
    : fallback;
}

export function sanitizeBoundedInventory(
  raw: unknown,
  keepZero = false,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isPlainObject(raw)) return out;
  let n = 0;
  for (const [k, v] of Object.entries(raw)) {
    const trimmed = k.trim();
    if (!isSafeRecordKey(trimmed) || typeof v !== 'number' || !Number.isFinite(v)) {
      continue;
    }
    const q = Math.max(0, Math.floor(v));
    if (!keepZero && q <= 0) {
      continue;
    }
    const hasOwn = Object.prototype.hasOwnProperty.call(out, trimmed);
    if (!hasOwn) {
      if (n >= PLAYER_BOUNDS.inventory) break;
      n += 1;
    }
    out[trimmed] = q;
  }
  return out;
}

export interface RoomNameConflict {
  existingPlayerId: string;
  existingName: string;
  teamCount: number;
  role: RoomRole;
}

const PLACEHOLDER_TRAINER_NAMES = new Set(['alex', 'allenatore', 'giocatore']);

/**
 * Segnala nomi vuoti, troppo corti (< 2 caratteri) o placeholder generici.
 */
export function isPlaceholderTrainerName(name: string): boolean {
  const clean = name.trim();
  if (clean.length < 2) return true;
  return PLACEHOLDER_TRAINER_NAMES.has(clean.toLowerCase());
}

/**
 * Verifica se esiste già un partecipante in stanza con lo stesso nome normalizzato
 * ma con `playerId` diverso dal client locale.
 */
export function findRoomNameConflict(
  roomDoc: RoomDocument,
  trainerName: string,
  localPlayerId: string,
): RoomNameConflict | null {
  const wanted = trainerName.trim().toLowerCase();
  if (!wanted) return null;
  const players = Object.values(roomDoc.players ?? {});
  const conflict = players.find(
    (entry) =>
      entry.playerId !== localPlayerId &&
      entry.trainerName.trim().toLowerCase() === wanted,
  );
  if (!conflict) return null;
  return {
    existingPlayerId: conflict.playerId,
    existingName: conflict.trainerName,
    teamCount: Array.isArray(conflict.team) ? conflict.team.length : 0,
    role: conflict.role,
  };
}
