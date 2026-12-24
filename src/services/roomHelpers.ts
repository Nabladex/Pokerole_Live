import {
  DEFAULT_SCENE_CLOCK,
  addExtendedCheckContribution,
  advanceExtendedCheckRound,
  applyBatonPassPayload,
  applyItemToPokemon,
  applyMedicineTreatment,
  applyNonStackingStatChange,
  applyPerishSongToCombatant,
  applyPokemonCenterHeal,
  applyTransformToPokemon,
  applyVitaminToPokemon,
  awardTrainerBadge,
  awardTrainerRibbon,
  buildContestRibbonName,
  buildHatchedPokemonFromEgg,
  calculateDerivedStats,
  checkEmergencyExitTrigger,
  cleanPokemonAfterBattle,
  clearSwitchResetVolatiles,
  closeExtendedCheck,
  computeContestStandings,
  createDefaultTurnTracker,
  createExtendedCheck,
  createPokemonEgg,
  createSubstituteForPokemon,
  doesMoveBypassSubstitute,
  evolvePokemon,
  executeManualNewDayTick,
  executePokemonSwap,
  extractBatonPassPayload,
  getEffectiveAbilityId,
  isAirBalloonActive,
  isImmuneToIntimidate,
  isItemRemovableByKnockOff,
  markSpeciesCaught,
  markSpeciesSeen,
  normalizePokedexTracker,
  normalizeTrainer,
  processEndOfRoundStatuses,
  pruneExpiredRedirections,
  replaceCombatantOnSwitch,
  resolveBattleSides,
  resolveEntryAbilityApplication,
  resolveStanceChangeBeforeMove,
  resolveStatChangeWithAbilities,
  rollContestAppeal,
  rollContestIntroduction,
  runPartyRest,
  shouldRestoreIceFace,
  syncBattlefieldSides,
  tickTailwindRounds,
  tryTriggerHeldBerry,
  tryTriggerMentalHerb,
  tryTriggerWhiteHerb,
  type AccuracyRollResult,
  type BatonPassPayload,
  type CaptureAttemptResult,
  type ContestAppealInput,
  type CreateExtendedCheckInput,
  type DamageRollResult,
  type GroupRewardPayload,
  type InitiativeRollResult,
  type PostMoveEffectsResult,
  type ReactionResult,
} from '../engine';
import type {
  ActiveStatus,
  ActiveTransformation,
  ArenaState,
  BattlefieldState,
  BattleFormat,
  BattleSide,
  CampaignJournalState,
  CombatLogEntry,
  CombatantTurnEntry,
  ContestState,
  DefenseRuleMode,
  DetailedStatModifiers,
  ExtendedCheckContribution,
  ExtendedCheckState,
  GroupRestMode,
  ItemData,
  ManualNewDayOptions,
  ManualNewDayReport,
  MasterActionRequest,
  MasterActionRequestInput,
  MasterBattleOptions,
  MoveData,
  MoveTarget,
  NpcTrainer,
  OutOfRangeZone,
  PendingEntryAbilityPrompt,
  PendingReactionChoice,
  PendingReactionPrompt,
  PokeBallId,
  PokedexTracker,
  PokemonEgg,
  PokemonInstance,
  PokemonSpecies,
  PokemonTransformSnapshot,
  RankId,
  SceneClock,
  StatModifiers,
  StatusAilmentId,
  TargetRedirectionEffect,
  TargetRedirectionKind,
  TerrainId,
  Trainer,
  TrainerBadge,
  TurnTrackerState,
  WeatherId,
} from '../types';

export type RoomRole = 'master' | 'player';

export type RoomConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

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
  megaCharges?: number;
  pokedex?: PokedexTracker;
  eggs?: PokemonEgg[];
  ribbons?: string[];
  badges?: number;
  badgeList?: TrainerBadge[];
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

export function generatePlayerId(): string {
  const partA = Date.now().toString(36);
  const partB = Math.random().toString(36).slice(2, 8);
  return `plr_${partA}${partB}`.replace(/[^a-z0-9_]/g, '');
}

export function generatePatchId(): string {
  const partA = Date.now().toString(36);
  const partB = Math.random().toString(36).slice(2, 8);
  return `patch_${partA}_${partB}`;
}

export function generateRoomCode(rng: () => number = Math.random): string {
  const prefixIdx = Math.min(
    ROOM_PREFIXES.length - 1,
    Math.max(0, Math.floor(rng() * ROOM_PREFIXES.length)),
  );
  const num = Math.min(9999, Math.max(1000, Math.floor(1000 + rng() * 9000)));
  return `${ROOM_PREFIXES[prefixIdx]}-${num}`;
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
    normalized.length <= 16 &&
    /^[A-Z0-9]+(-[A-Z0-9]+)?$/.test(normalized)
  );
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeFiniteInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : 0;
}

function buildUniquePokemonInstanceId(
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
    throwRollResult: null,
    captureResult: null,
    lastActorName: null,
    updatedAt: now,
  };
}

export function buildRoomCombatants(
  roomDoc: RoomDocument,
  localPlayerId: string,
): RoomCombatant[] {
  const result: RoomCombatant[] = [];
  const players = Object.values(roomDoc.players ?? {});

  players.sort((a, b) => {
    if (a.playerId === localPlayerId && b.playerId !== localPlayerId) return -1;
    if (b.playerId === localPlayerId && a.playerId !== localPlayerId) return 1;
    if (a.role === 'master' && b.role !== 'master') return -1;
    if (b.role === 'master' && a.role !== 'master') return 1;
    return a.trainerName.localeCompare(b.trainerName, 'it');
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

export function applyPokemonPatchInRoomDoc(
  roomDoc: RoomDocument,
  refId: string,
  updater: (p: PokemonInstance) => PokemonInstance,
  nextPatchId: string,
  now: number = Date.now(),
):
  | {
      target: 'player';
      playerId: string;
      updatedEntry: RoomPlayerEntry;
      updatedPokemon: PokemonInstance;
      firestoreFields?: Record<string, unknown>;
    }
  | {
      target: 'wild';
      updatedWildRoster: PokemonInstance[];
      updatedNpcRoster?: NpcTrainer[];
      updatedPokemon: PokemonInstance;
      firestoreFields?: Record<string, unknown>;
    }
  | null {
  const syncNpcRosterForPokemon = (
    patched: PokemonInstance,
  ): { updatedNpcRoster?: NpcTrainer[]; npcDirty: boolean } => {
    if (!Array.isArray(roomDoc.npcRoster)) {
      return { npcDirty: false };
    }
    let npcDirty = false;
    const updatedNpcRoster = roomDoc.npcRoster.map((npc) => {
      const npcTeam = Array.isArray(npc.team) ? npc.team : [];
      let changed = false;
      const nextNpcTeam = npcTeam.map((member) => {
        if (member.instanceId !== patched.instanceId) return member;
        changed = true;
        return patched;
      });
      if (changed) {
        npcDirty = true;
        return { ...npc, team: nextNpcTeam };
      }
      return npc;
    });
    return npcDirty ? { updatedNpcRoster, npcDirty: true } : { npcDirty: false };
  };

  const buildWildPatchResult = (
    nextWild: PokemonInstance[],
    patched: PokemonInstance,
  ) => {
    const npcSync = syncNpcRosterForPokemon(patched);
    return {
      target: 'wild' as const,
      updatedWildRoster: nextWild,
      ...(npcSync.npcDirty && npcSync.updatedNpcRoster
        ? { updatedNpcRoster: npcSync.updatedNpcRoster }
        : {}),
      updatedPokemon: patched,
      firestoreFields: stripUndefined({
        wildRoster: nextWild,
        ...(npcSync.npcDirty && npcSync.updatedNpcRoster
          ? { npcRoster: npcSync.updatedNpcRoster }
          : {}),
        updatedAt: now,
      }),
    };
  };

  const buildPlayerPatchResult = (
    entry: RoomPlayerEntry,
    nextTeam: PokemonInstance[],
    patched: PokemonInstance,
  ) => {
    const updatedEntry: RoomPlayerEntry = {
      ...entry,
      team: nextTeam,
      ...(entry.pcBox !== undefined
        ? { pcBox: Array.isArray(entry.pcBox) ? entry.pcBox : [] }
        : {}),
      updatedAt: now,
      lastPatchId: nextPatchId,
    };
    return {
      target: 'player' as const,
      playerId: entry.playerId,
      updatedPokemon: patched,
      updatedEntry,
      firestoreFields: stripUndefined({
        [`players.${entry.playerId}.team`]: nextTeam,
        [`players.${entry.playerId}.updatedAt`]: now,
        [`players.${entry.playerId}.lastPatchId`]: nextPatchId,
        updatedAt: now,
      }),
    };
  };

  const safeWildRoster = Array.isArray(roomDoc.wildRoster)
    ? roomDoc.wildRoster
    : [];

  const parsed = parseCombatantRef(refId);
  if (parsed && parsed.ownerId !== 'wild') {
    const entry = roomDoc.players?.[parsed.ownerId];
    if (!entry) return null;
    const team = Array.isArray(entry.team) ? entry.team : [];
    let updatedPokemon: PokemonInstance | null = null;
    const nextTeam = team.map((p) => {
      if (p.instanceId !== parsed.instanceId) return p;
      updatedPokemon = updater(p);
      return updatedPokemon;
    });
    if (!updatedPokemon) return null;
    return buildPlayerPatchResult(entry, nextTeam, updatedPokemon);
  }

  if (parsed && parsed.ownerId === 'wild') {
    let updatedPokemon: PokemonInstance | null = null;
    const nextWild = safeWildRoster.map((w) => {
      if (w.instanceId !== parsed.instanceId) return w;
      updatedPokemon = updater(w);
      return updatedPokemon;
    });
    if (!updatedPokemon) {
      for (const npc of Array.isArray(roomDoc.npcRoster) ? roomDoc.npcRoster : []) {
        const npcTeam = Array.isArray(npc.team) ? npc.team : [];
        const npcMatch = npcTeam.find(
          (m) => m.instanceId === parsed.instanceId,
        );
        if (npcMatch) {
          const patched = updater(npcMatch);
          return buildWildPatchResult([...safeWildRoster, patched], patched);
        }
      }
      return null;
    }
    return buildWildPatchResult(nextWild, updatedPokemon);
  }

  // Fallback bare instanceId lookup if needed
  for (const entry of Object.values(roomDoc.players ?? {})) {
    const team = Array.isArray(entry.team) ? entry.team : [];
    const match = team.find((p) => p.instanceId === refId);
    if (match) {
      let updatedPokemon: PokemonInstance | null = null;
      const nextTeam = team.map((p) => {
        if (p.instanceId !== refId) return p;
        updatedPokemon = updater(p);
        return updatedPokemon;
      });
      if (!updatedPokemon) return null;
      return buildPlayerPatchResult(entry, nextTeam, updatedPokemon);
    }
  }

  const wildMatch = safeWildRoster.find((w) => w.instanceId === refId);
  if (wildMatch) {
    let updatedPokemon: PokemonInstance | null = null;
    const nextWild = safeWildRoster.map((w) => {
      if (w.instanceId !== refId) return w;
      updatedPokemon = updater(w);
      return updatedPokemon;
    });
    if (!updatedPokemon) return null;
    return buildWildPatchResult(nextWild, updatedPokemon);
  }

  // Fallback NPC roster lookup for legacy rooms where a deployed NPC Pokémon is missing from wildRoster
  const npcTargetId = parsed?.instanceId ?? refId;
  for (const npc of Array.isArray(roomDoc.npcRoster) ? roomDoc.npcRoster : []) {
    const npcTeam = Array.isArray(npc.team) ? npc.team : [];
    const npcMatch = npcTeam.find((m) => m.instanceId === npcTargetId);
    if (npcMatch) {
      const updatedPokemon = updater(npcMatch);
      return buildWildPatchResult(
        [...safeWildRoster, updatedPokemon],
        updatedPokemon,
      );
    }
  }

  return null;
}

export const DEFAULT_MASTER_BATTLE_OPTIONS: Required<MasterBattleOptions> = {
  allowFreeTransformations: false,
  dynamaxSpotActive: false,
  hideMoveEffectiveness: false,
  freePokeballs: false,
  lockManualPokedexAdd: false,
};

export function normalizeMasterBattleOptions(
  raw?: Partial<MasterBattleOptions> | null,
): Required<MasterBattleOptions> {
  return {
    allowFreeTransformations: Boolean(raw?.allowFreeTransformations),
    dynamaxSpotActive: Boolean(raw?.dynamaxSpotActive),
    hideMoveEffectiveness: Boolean(raw?.hideMoveEffectiveness),
    freePokeballs: Boolean(raw?.freePokeballs),
    lockManualPokedexAdd: Boolean(raw?.lockManualPokedexAdd),
  };
}

const VALID_OUT_OF_RANGE_ZONES: ReadonlySet<OutOfRangeZone> = new Set([
  'sky',
  'underground',
  'underwater',
  'shadow',
]);

const VALID_WEATHER_IDS: ReadonlySet<WeatherId> = new Set([
  'none',
  'sunny',
  'rain',
  'sandstorm',
  'hail',
]);

const VALID_TERRAIN_IDS: ReadonlySet<TerrainId> = new Set([
  'none',
  'grassy',
  'electric',
  'psychic',
  'misty',
]);

export function normalizePokemonInstance(raw: PokemonInstance): PokemonInstance {
  const safeRaw: PokemonInstance = isPlainObject(raw)
    ? raw
    : ({} as PokemonInstance);

  let chargingMove: PokemonInstance['chargingMove'] = null;
  if (isPlainObject(safeRaw.chargingMove)) {
    const cm = safeRaw.chargingMove as {
      moveId?: unknown;
      moveNameIt?: unknown;
      startedRound?: unknown;
    };
    if (
      typeof cm.moveId === 'string' &&
      cm.moveId.trim().length > 0 &&
      typeof cm.moveNameIt === 'string' &&
      typeof cm.startedRound === 'number' &&
      Number.isFinite(cm.startedRound)
    ) {
      chargingMove = {
        moveId: cm.moveId,
        moveNameIt: cm.moveNameIt,
        startedRound: Math.max(1, Math.floor(cm.startedRound)),
      };
    }
  }

  let outOfRange: PokemonInstance['outOfRange'] = null;
  if (isPlainObject(safeRaw.outOfRange)) {
    const oor = safeRaw.outOfRange as {
      moveId?: unknown;
      moveNameIt?: unknown;
      zone?: unknown;
      startedRound?: unknown;
    };
    if (
      typeof oor.moveId === 'string' &&
      oor.moveId.trim().length > 0 &&
      typeof oor.moveNameIt === 'string' &&
      typeof oor.zone === 'string' &&
      VALID_OUT_OF_RANGE_ZONES.has(oor.zone as OutOfRangeZone) &&
      typeof oor.startedRound === 'number' &&
      Number.isFinite(oor.startedRound)
    ) {
      outOfRange = {
        moveId: oor.moveId,
        moveNameIt: oor.moveNameIt,
        zone: oor.zone as OutOfRangeZone,
        startedRound: Math.max(1, Math.floor(oor.startedRound)),
      };
    }
  }

  return {
    ...safeRaw,
    chargingMove,
    outOfRange,
  };
}

export function normalizePendingEntryAbility(
  raw: unknown,
): PendingEntryAbilityPrompt | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<PendingEntryAbilityPrompt>;
  if (
    typeof p.id !== 'string' ||
    !p.id.trim() ||
    typeof p.combatantRefId !== 'string' ||
    !p.combatantRefId.trim() ||
    typeof p.pokemonId !== 'string' ||
    !p.pokemonId.trim() ||
    typeof p.abilityId !== 'string' ||
    !p.abilityId.trim()
  ) {
    return null;
  }
  const validEffectKinds = new Set<PendingEntryAbilityPrompt['effectKind']>([
    'weather',
    'terrain',
    'intimidate',
    'download',
    'intrepid-sword',
    'dauntless-shield',
    'pressure',
    'frisk',
    'trace',
    'imposter',
    'orichalcum-pulse',
    'hadron-engine',
  ]);
  const effectKind =
    typeof p.effectKind === 'string' &&
    validEffectKinds.has(p.effectKind as PendingEntryAbilityPrompt['effectKind'])
      ? (p.effectKind as PendingEntryAbilityPrompt['effectKind'])
      : null;
  if (!effectKind) return null;
  const side =
    p.side === 'attacker' ||
    p.side === 'defender' ||
    p.side === 'player' ||
    p.side === 'foe'
      ? p.side
      : 'defender';
  const weather =
    typeof p.weather === 'string' && VALID_WEATHER_IDS.has(p.weather as WeatherId)
      ? (p.weather as WeatherId)
      : undefined;
  const terrain =
    typeof p.terrain === 'string' && VALID_TERRAIN_IDS.has(p.terrain as TerrainId)
      ? (p.terrain as TerrainId)
      : undefined;
  const weatherRounds =
    typeof p.weatherRounds === 'number' && Number.isFinite(p.weatherRounds)
      ? Math.max(1, Math.floor(p.weatherRounds))
      : undefined;
  const terrainRounds =
    typeof p.terrainRounds === 'number' && Number.isFinite(p.terrainRounds)
      ? Math.max(1, Math.floor(p.terrainRounds))
      : undefined;
  const statBoost =
    p.statBoost && typeof p.statBoost === 'object' ? p.statBoost : undefined;
  const copiedAbilityId =
    typeof p.copiedAbilityId === 'string' && p.copiedAbilityId.trim()
      ? p.copiedAbilityId
      : undefined;
  const revealedItemId =
    typeof p.revealedItemId === 'string' && p.revealedItemId.trim()
      ? p.revealedItemId
      : undefined;
  const targetRefId =
    typeof p.targetRefId === 'string' && p.targetRefId.trim()
      ? p.targetRefId.trim()
      : undefined;
  const targetRefIds = Array.isArray(p.targetRefIds)
    ? Array.from(
        new Set(
          p.targetRefIds
            .filter((id): id is string => typeof id === 'string')
            .map((id) => id.trim())
            .filter((id) => id.length > 0),
        ),
      )
    : [];

  return {
    id: p.id,
    combatantRefId: p.combatantRefId,
    pokemonId: p.pokemonId,
    pokemonName: typeof p.pokemonName === 'string' ? p.pokemonName : p.pokemonId,
    side,
    abilityId: p.abilityId,
    abilityNameIt:
      typeof p.abilityNameIt === 'string' ? p.abilityNameIt : p.abilityId,
    effectKind,
    summaryIt: typeof p.summaryIt === 'string' ? p.summaryIt : '',
    ...(weather !== undefined ? { weather } : {}),
    ...(weatherRounds !== undefined ? { weatherRounds } : {}),
    ...(terrain !== undefined ? { terrain } : {}),
    ...(terrainRounds !== undefined ? { terrainRounds } : {}),
    ...(statBoost !== undefined ? { statBoost } : {}),
    ...(copiedAbilityId !== undefined ? { copiedAbilityId } : {}),
    ...(revealedItemId !== undefined ? { revealedItemId } : {}),
    ...(typeof p.infoOnly === 'boolean' ? { infoOnly: p.infoOnly } : {}),
    ...(targetRefId !== undefined ? { targetRefId } : {}),
    ...(targetRefIds.length > 0 ? { targetRefIds } : {}),
  };
}

export function normalizePendingEntryAbilities(
  raw: unknown,
): PendingEntryAbilityPrompt[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PendingEntryAbilityPrompt[] = [];
  for (const item of raw) {
    const norm = normalizePendingEntryAbility(item);
    if (!norm) continue;
    const dedupeKey = `${norm.combatantRefId}::${norm.abilityId}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push(norm);
  }
  return out;
}

function normalizeTurnEntry(raw: unknown): CombatantTurnEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Partial<CombatantTurnEntry>;
  if (typeof e.refId !== 'string' || !e.refId.trim()) return null;
  const ownerId =
    typeof e.ownerId === 'string' && e.ownerId.trim().length > 0
      ? e.ownerId
      : undefined;
  const trainerId =
    typeof e.trainerId === 'string' && e.trainerId.trim().length > 0
      ? e.trainerId
      : undefined;
  const entityKind: 'pokemon' | 'trainer' =
    e.entityKind === 'trainer' ? 'trainer' : 'pokemon';
  return {
    refId: e.refId,
    ...(ownerId !== undefined ? { ownerId } : {}),
    displayName:
      typeof e.displayName === 'string' && e.displayName.length > 0
        ? e.displayName
        : e.refId,
    side: e.side === 'foes' ? 'foes' : 'players',
    baseInitiative:
      typeof e.baseInitiative === 'number' && Number.isFinite(e.baseInitiative)
        ? e.baseInitiative
        : 0,
    initiativeDie:
      typeof e.initiativeDie === 'number' && Number.isFinite(e.initiativeDie)
        ? e.initiativeDie
        : 1,
    initiativeTotal:
      typeof e.initiativeTotal === 'number' && Number.isFinite(e.initiativeTotal)
        ? e.initiativeTotal
        : 1,
    actionsUsed:
      typeof e.actionsUsed === 'number' && Number.isFinite(e.actionsUsed)
        ? Math.max(0, Math.floor(e.actionsUsed))
        : 0,
    switchesUsedThisRound:
      typeof e.switchesUsedThisRound === 'number' &&
      Number.isFinite(e.switchesUsedThisRound)
        ? Math.max(0, Math.floor(e.switchesUsedThisRound))
        : 0,
    turnCompleted: Boolean(e.turnCompleted),
    delayed: Boolean(e.delayed),
    entityKind,
    ...(trainerId !== undefined ? { trainerId } : {}),
  };
}

export function normalizeTurnTracker(
  raw: unknown,
  fallbackRound = 1,
): TurnTrackerState {
  const base = createDefaultTurnTracker(fallbackRound);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<TurnTrackerState>;
  const entries = Array.isArray(r.entries)
    ? r.entries
        .map(normalizeTurnEntry)
        .filter((e): e is CombatantTurnEntry => e !== null)
    : [];
  const round =
    typeof r.round === 'number' && Number.isFinite(r.round) && r.round >= 1
      ? Math.floor(r.round)
      : base.round;
  const activeTurnRefId =
    typeof r.activeTurnRefId === 'string' && r.activeTurnRefId.trim().length > 0
      ? r.activeTurnRefId
      : null;

  return {
    active: Boolean(r.active),
    freeplayPaused: Boolean(r.freeplayPaused),
    round,
    activeTurnRefId,
    entries,
  };
}

const VALID_REACTION_CHOICES: ReadonlySet<PendingReactionChoice> = new Set([
  'dodge',
  'clash',
  'reaction_move',
  'take_hit',
]);

export type PendingReactionExtendedChoice = NonNullable<
  PendingReactionPrompt['reactionChoice']
>;

const VALID_EXTENDED_REACTION_CHOICES = new Set<PendingReactionExtendedChoice>([
  'dodge',
  'clash',
  'reaction_move',
  'take_hit',
  'shield',
  'auto_immune',
]);

const VALID_BATTLE_FORMATS = new Set<BattleFormat>(['1v1', '2v2', 'horde']);

const VALID_REDIRECTION_KINDS = new Set<TargetRedirectionKind>([
  'follow_me',
  'rage_powder',
  'bodyguard',
]);

function normalizeStringIdArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .filter((id): id is string => typeof id === 'string')
        .map((id) => id.trim())
        .filter((id) => id.length > 0),
    ),
  );
}

function normalizeActiveRedirections(raw: unknown): TargetRedirectionEffect[] {
  if (!Array.isArray(raw)) return [];
  const result: TargetRedirectionEffect[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<TargetRedirectionEffect>;
    if (
      typeof e.refId !== 'string' ||
      !e.refId.trim() ||
      (e.side !== 'ally' && e.side !== 'foe') ||
      typeof e.kind !== 'string' ||
      !VALID_REDIRECTION_KINDS.has(e.kind as TargetRedirectionKind) ||
      typeof e.sourceLabel !== 'string' ||
      !e.sourceLabel.trim() ||
      typeof e.round !== 'number' ||
      !Number.isFinite(e.round)
    ) {
      continue;
    }
    const protectedRefId =
      typeof e.protectedRefId === 'string' && e.protectedRefId.trim().length > 0
        ? e.protectedRefId.trim()
        : undefined;
    result.push({
      refId: e.refId.trim(),
      side: e.side,
      kind: e.kind as TargetRedirectionKind,
      sourceLabel: e.sourceLabel.trim(),
      round: Math.max(1, Math.floor(e.round)),
      ...(protectedRefId !== undefined ? { protectedRefId } : {}),
    });
  }
  return result;
}

export function normalizeBattlefieldState(
  raw?: Partial<BattlefieldState> | null,
): BattlefieldState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const allySideIds = normalizeStringIdArray(raw.allySideIds);
  const foeSideIds = normalizeStringIdArray(raw.foeSideIds);
  const selectedTargetIds = normalizeStringIdArray(raw.selectedTargetIds);
  const activeRedirections = normalizeActiveRedirections(raw.activeRedirections);
  const maxSide = Math.max(allySideIds.length, foeSideIds.length);
  const battleFormat: BattleFormat =
    typeof raw.battleFormat === 'string' &&
    VALID_BATTLE_FORMATS.has(raw.battleFormat as BattleFormat)
      ? (raw.battleFormat as BattleFormat)
      : maxSide >= 3
        ? 'horde'
        : maxSide === 2
          ? '2v2'
          : '1v1';

  return {
    ...raw,
    terrain:
      typeof raw.terrain === 'string' && VALID_TERRAIN_IDS.has(raw.terrain as TerrainId)
        ? (raw.terrain as TerrainId)
        : 'none',
    attackerHazards: Array.isArray(raw.attackerHazards) ? raw.attackerHazards : [],
    defenderHazards: Array.isArray(raw.defenderHazards) ? raw.defenderHazards : [],
    attackerScreens: Array.isArray(raw.attackerScreens) ? raw.attackerScreens : [],
    defenderScreens: Array.isArray(raw.defenderScreens) ? raw.defenderScreens : [],
    battleFormat,
    allySideIds,
    foeSideIds,
    selectedTargetIds,
    activeRedirections,
    ballFetchTriggeredByRefIds: normalizeStringIdArray(raw.ballFetchTriggeredByRefIds),
  };
}

export function normalizePendingReaction(
  raw: unknown,
): PendingReactionPrompt | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PendingReactionPrompt>;
  if (
    typeof r.id !== 'string' ||
    !r.id.trim() ||
    typeof r.attackerRefId !== 'string' ||
    !r.attackerRefId.trim() ||
    typeof r.defenderRefId !== 'string' ||
    !r.defenderRefId.trim()
  ) {
    return null;
  }

  const defenderOwnerId =
    typeof r.defenderOwnerId === 'string' && r.defenderOwnerId.trim().length > 0
      ? r.defenderOwnerId
      : undefined;
  const resolvedChoice =
    typeof r.resolvedChoice === 'string' &&
    VALID_REACTION_CHOICES.has(r.resolvedChoice as PendingReactionChoice)
      ? (r.resolvedChoice as PendingReactionChoice)
      : undefined;
  const resolvedSummary =
    typeof r.resolvedSummary === 'string' && r.resolvedSummary.trim().length > 0
      ? r.resolvedSummary.trim()
      : undefined;
  const batchId =
    typeof r.batchId === 'string' && r.batchId.trim().length > 0
      ? r.batchId.trim()
      : undefined;
  const moveTarget =
    typeof r.moveTarget === 'string' && r.moveTarget.trim().length > 0
      ? (r.moveTarget.trim() as MoveTarget)
      : undefined;
  const targetIndex =
    typeof r.targetIndex === 'number' && Number.isFinite(r.targetIndex)
      ? Math.max(0, Math.floor(r.targetIndex))
      : undefined;
  const reactionChoice =
    typeof r.reactionChoice === 'string' &&
    VALID_EXTENDED_REACTION_CHOICES.has(
      r.reactionChoice as PendingReactionExtendedChoice,
    )
      ? (r.reactionChoice as PendingReactionExtendedChoice)
      : undefined;
  const reactionSuccesses =
    typeof r.reactionSuccesses === 'number' &&
    Number.isFinite(r.reactionSuccesses)
      ? Math.max(0, Math.floor(r.reactionSuccesses))
      : undefined;
  const reactionNegatedHit =
    typeof r.reactionNegatedHit === 'boolean' ? r.reactionNegatedHit : undefined;
  const reactionDamageReduction =
    typeof r.reactionDamageReduction === 'number' &&
    Number.isFinite(r.reactionDamageReduction)
      ? Math.max(0, r.reactionDamageReduction)
      : undefined;
  const reactionSummary =
    typeof r.reactionSummary === 'string' && r.reactionSummary.trim().length > 0
      ? r.reactionSummary.trim()
      : undefined;
  const redirectedFromRefId =
    typeof r.redirectedFromRefId === 'string' &&
    r.redirectedFromRefId.trim().length > 0
      ? r.redirectedFromRefId.trim()
      : undefined;

  return {
    id: r.id,
    attackerRefId: r.attackerRefId,
    attackerName: typeof r.attackerName === 'string' ? r.attackerName : '',
    defenderRefId: r.defenderRefId,
    ...(defenderOwnerId !== undefined ? { defenderOwnerId } : {}),
    defenderName: typeof r.defenderName === 'string' ? r.defenderName : '',
    moveId: typeof r.moveId === 'string' ? r.moveId : '',
    moveName: typeof r.moveName === 'string' ? r.moveName : '',
    accuracySuccesses:
      typeof r.accuracySuccesses === 'number' &&
      Number.isFinite(r.accuracySuccesses)
        ? Math.max(0, Math.floor(r.accuracySuccesses))
        : 0,
    isNeverMiss: Boolean(r.isNeverMiss),
    status:
      r.status === 'resolved' || r.status === 'dismissed'
        ? r.status
        : 'pending',
    ...(resolvedChoice !== undefined ? { resolvedChoice } : {}),
    ...(resolvedSummary !== undefined ? { resolvedSummary } : {}),
    createdAt:
      typeof r.createdAt === 'number' && Number.isFinite(r.createdAt)
        ? r.createdAt
        : 0,
    ...(batchId !== undefined ? { batchId } : {}),
    ...(moveTarget !== undefined ? { moveTarget } : {}),
    ...(targetIndex !== undefined ? { targetIndex } : {}),
    ...(reactionChoice !== undefined ? { reactionChoice } : {}),
    ...(reactionSuccesses !== undefined ? { reactionSuccesses } : {}),
    ...(reactionNegatedHit !== undefined ? { reactionNegatedHit } : {}),
    ...(reactionDamageReduction !== undefined
      ? { reactionDamageReduction }
      : {}),
    ...(reactionSummary !== undefined ? { reactionSummary } : {}),
    ...(redirectedFromRefId !== undefined ? { redirectedFromRefId } : {}),
  };
}

export function normalizePendingReactions(
  rawReactions: unknown,
  legacySingleReaction?: unknown,
): PendingReactionPrompt[] {
  const normalizedList = Array.isArray(rawReactions)
    ? rawReactions
        .map((item) => normalizePendingReaction(item))
        .filter((item): item is PendingReactionPrompt => item !== null)
    : [];
  const single = normalizePendingReaction(legacySingleReaction);
  if (normalizedList.length > 0) {
    if (single && !normalizedList.some((item) => item.id === single.id)) {
      return [...normalizedList, single];
    }
    return normalizedList;
  }
  return single ? [single] : [];
}

/** Arena vuota: nessun combattente attivo, log vuoto, modificatori azzerati. */
export function createEmptyArenaState(): ArenaState {
  return {
    attackerId: null,
    defenderId: null,
    round: 1,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    attackerModifierChannels: {},
    defenderModifierChannels: {},
    combatLog: [],
    turnTracker: createDefaultTurnTracker(1),
    pendingReaction: null,
    pendingReactions: [],
    activeNpcTrainerId: null,
    pendingEntryAbilities: [],
    ...DEFAULT_MASTER_BATTLE_OPTIONS,
  };
}

export function normalizeArenaState(
  raw?: Partial<ArenaState> | null,
): ArenaState {
  const base = createEmptyArenaState();
  if (!raw || typeof raw !== 'object') return base;
  const round = typeof raw.round === 'number' && raw.round >= 1 ? raw.round : 1;
  const activeNpcTrainerId =
    typeof raw.activeNpcTrainerId === 'string' &&
    raw.activeNpcTrainerId.trim().length > 0
      ? raw.activeNpcTrainerId
      : null;
  const pendingReaction = normalizePendingReaction(raw.pendingReaction);
  const pendingReactions = normalizePendingReactions(
    raw.pendingReactions,
    pendingReaction,
  );
  const battlefield = normalizeBattlefieldState(raw.battlefield);
  return {
    ...base,
    ...raw,
    attackerId: raw.attackerId ?? null,
    defenderId: raw.defenderId ?? null,
    round,
    attackerActionNumber:
      typeof raw.attackerActionNumber === 'number' ? raw.attackerActionNumber : 1,
    defenderActionNumber:
      typeof raw.defenderActionNumber === 'number' ? raw.defenderActionNumber : 1,
    attackerModifiers: raw.attackerModifiers ?? {},
    defenderModifiers: raw.defenderModifiers ?? {},
    attackerModifierChannels: raw.attackerModifierChannels ?? {},
    defenderModifierChannels: raw.defenderModifierChannels ?? {},
    ...(battlefield !== undefined ? { battlefield } : {}),
    combatLog: Array.isArray(raw.combatLog) ? raw.combatLog : [],
    turnTracker: normalizeTurnTracker(raw.turnTracker, round),
    pendingReaction,
    pendingReactions,
    activeNpcTrainerId,
    pendingEntryAbilities: normalizePendingEntryAbilities(
      raw.pendingEntryAbilities,
    ),
    ...normalizeMasterBattleOptions(raw),
  };
}

export function normalizePcBox(raw: unknown): PokemonInstance[] {
  return Array.isArray(raw)
    ? raw
        .filter((item): item is PokemonInstance => isPlainObject(item))
        .map(normalizePokemonInstance)
    : [];
}

export function normalizeNpcRoster(raw: unknown): NpcTrainer[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((npc): npc is NpcTrainer => isPlainObject(npc))
    .map((npc) => ({
      ...npc,
      team: Array.isArray(npc.team)
        ? npc.team
            .filter((member): member is PokemonInstance => isPlainObject(member))
            .map(normalizePokemonInstance)
        : [],
    }));
}

export function createEmptyCampaignJournal(now: number = 0): CampaignJournalState {
  return {
    pinnedSummary: '',
    objectives: [],
    entries: [],
    updatedAt: now,
  };
}

export function normalizeCampaignJournalState(
  raw?: Partial<CampaignJournalState> | null,
): CampaignJournalState {
  if (!isPlainObject(raw)) {
    return createEmptyCampaignJournal(0);
  }
  return {
    pinnedSummary: typeof raw.pinnedSummary === 'string' ? raw.pinnedSummary : '',
    objectives: Array.isArray(raw.objectives)
      ? raw.objectives.filter(
          (o) => isPlainObject(o) && typeof o.id === 'string' && typeof o.text === 'string',
        )
      : [],
    entries: Array.isArray(raw.entries)
      ? raw.entries.filter(
          (e) => isPlainObject(e) && typeof e.id === 'string' && typeof e.title === 'string',
        )
      : [],
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
  };
}

export function normalizeRoomPlayerEntry(entry: Partial<RoomPlayerEntry>): RoomPlayerEntry {
  const safeEntry: Partial<RoomPlayerEntry> = isPlainObject(entry) ? entry : {};
  const pokedex = normalizePokedexTracker(safeEntry.pokedex);
  const eggs = Array.isArray(safeEntry.eggs)
    ? safeEntry.eggs.filter((egg): egg is PokemonEgg => isPlainObject(egg))
    : [];
  const ribbons = Array.isArray(safeEntry.ribbons)
    ? safeEntry.ribbons.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
    : [];
  const badgeList = Array.isArray(safeEntry.badgeList)
    ? safeEntry.badgeList.filter(
        (b): b is TrainerBadge =>
          isPlainObject(b) && typeof b.name === 'string' && b.name.trim().length > 0,
      )
    : [];
  const badges = Math.max(
    typeof safeEntry.badges === 'number' && Number.isFinite(safeEntry.badges)
      ? Math.max(0, Math.floor(safeEntry.badges))
      : 0,
    badgeList.length,
  );
  const role: RoomRole = safeEntry.role === 'master' ? 'master' : 'player';
  return {
    ...(safeEntry as RoomPlayerEntry),
    playerId: typeof safeEntry.playerId === 'string' ? safeEntry.playerId : '',
    ...(typeof safeEntry.authUid === 'string' && safeEntry.authUid.length > 0
      ? { authUid: safeEntry.authUid }
      : {}),
    trainerName: typeof safeEntry.trainerName === 'string' ? safeEntry.trainerName : '',
    trainerRank:
      typeof safeEntry.trainerRank === 'string'
        ? (safeEntry.trainerRank as RankId)
        : 'starter',
    role,
    team: Array.isArray(safeEntry.team)
      ? safeEntry.team
          .filter((member): member is PokemonInstance => isPlainObject(member))
          .map(normalizePokemonInstance)
      : [],
    pcBox: normalizePcBox(safeEntry.pcBox),
    pokedex,
    eggs,
    ribbons,
    badges,
    badgeList,
    joinedAt:
      typeof safeEntry.joinedAt === 'number' && Number.isFinite(safeEntry.joinedAt)
        ? safeEntry.joinedAt
        : 0,
    updatedAt:
      typeof safeEntry.updatedAt === 'number' && Number.isFinite(safeEntry.updatedAt)
        ? safeEntry.updatedAt
        : 0,
    lastPatchId: typeof safeEntry.lastPatchId === 'string' ? safeEntry.lastPatchId : '',
  };
}

function normalizeExtendedCheckState(raw: unknown): ExtendedCheckState | null {
  if (!isPlainObject(raw)) return null;
  const ec = raw as Partial<ExtendedCheckState>;
  return {
    ...(ec as ExtendedCheckState),
    contributions: Array.isArray(ec.contributions) ? ec.contributions : [],
  };
}

function normalizeContestState(raw: unknown): ContestState | null {
  if (!isPlainObject(raw)) return null;
  const c = raw as Partial<ContestState>;
  return {
    ...(c as ContestState),
    participants: Array.isArray(c.participants)
      ? (c.participants.filter((p) => isPlainObject(p)) as unknown as ContestState['participants'])
      : [],
    appeals: Array.isArray(c.appeals)
      ? (c.appeals.filter((a) => isPlainObject(a)) as unknown as ContestState['appeals'])
      : [],
  };
}

export function normalizeRoomDocument(doc: RoomDocument): RoomDocument {
  const safeDoc: RoomDocument = isPlainObject(doc) ? doc : ({} as RoomDocument);
  const normalizedPlayers: Record<string, RoomPlayerEntry> = {};
  if (isPlainObject(safeDoc.players)) {
    for (const [pid, entry] of Object.entries(safeDoc.players)) {
      if (!isPlainObject(entry)) continue;
      const norm = normalizeRoomPlayerEntry(entry as unknown as RoomPlayerEntry);
      normalizedPlayers[pid] = {
        ...norm,
        playerId: norm.playerId || pid,
      };
    }
  }
  return {
    ...safeDoc,
    ...(typeof safeDoc.masterUid === 'string' && safeDoc.masterUid.length > 0
      ? { masterUid: safeDoc.masterUid }
      : {}),
    arena: normalizeArenaState(safeDoc.arena),
    wildRoster: Array.isArray(safeDoc.wildRoster)
      ? safeDoc.wildRoster
          .filter((item): item is PokemonInstance => isPlainObject(item))
          .map(normalizePokemonInstance)
      : [],
    ...(safeDoc.npcRoster !== undefined
      ? { npcRoster: normalizeNpcRoster(safeDoc.npcRoster) }
      : {}),
    ...(safeDoc.masterRequest !== undefined
      ? { masterRequest: normalizeMasterRequest(safeDoc.masterRequest) }
      : {}),
    players: normalizedPlayers,
    extendedCheck: normalizeExtendedCheckState(safeDoc.extendedCheck),
    campaignJournal: normalizeCampaignJournalState(safeDoc.campaignJournal),
    activeContest: normalizeContestState(safeDoc.activeContest),
    lastNewDayReport: isPlainObject(safeDoc.lastNewDayReport)
      ? (safeDoc.lastNewDayReport as unknown as RoomManualNewDayReport)
      : null,
  };
}

export const MAX_ACTIVE_TEAM_SIZE = 6;

export type CaughtPokemonDestination = 'added_to_team' | 'sent_to_pc';

export function addCaughtOrObtainedPokemonToLists(
  team: PokemonInstance[],
  pcBox: PokemonInstance[],
  pokemon: PokemonInstance,
): {
  destination: CaughtPokemonDestination;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
} {
  if (team.length < MAX_ACTIVE_TEAM_SIZE) {
    return {
      destination: 'added_to_team',
      team: [...team, pokemon],
      pcBox,
    };
  }
  return {
    destination: 'sent_to_pc',
    team,
    pcBox: [pokemon, ...pcBox],
  };
}

export function depositPokemonToPcBox(
  team: PokemonInstance[],
  pcBox: PokemonInstance[],
  instanceId: string,
): {
  ok: boolean;
  reason?: string;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
} {
  if (team.length <= 1) {
    return {
      ok: false,
      reason:
        'Non puoi depositare l’ultimo Pokémon della squadra (almeno 1 deve restare attivo).',
      team,
      pcBox,
    };
  }
  const found = team.find((p) => p.instanceId === instanceId);
  if (!found) {
    return {
      ok: false,
      reason: 'Pokémon non trovato in squadra.',
      team,
      pcBox,
    };
  }
  return {
    ok: true,
    team: team.filter((p) => p.instanceId !== instanceId),
    pcBox: [found, ...pcBox],
  };
}

export function withdrawPokemonFromPcBox(
  team: PokemonInstance[],
  pcBox: PokemonInstance[],
  instanceId: string,
): {
  ok: boolean;
  reason?: string;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
} {
  if (team.length >= MAX_ACTIVE_TEAM_SIZE) {
    return {
      ok: false,
      reason:
        'Squadra al completo (max 6 Pokémon): deposita prima qualcuno nel Box.',
      team,
      pcBox,
    };
  }
  const found = pcBox.find((p) => p.instanceId === instanceId);
  if (!found) {
    return {
      ok: false,
      reason: 'Pokémon non trovato nel Box PC.',
      team,
      pcBox,
    };
  }
  return {
    ok: true,
    team: [...team, found],
    pcBox: pcBox.filter((p) => p.instanceId !== instanceId),
  };
}

export function swapTeamAndPcBoxPokemon(
  team: PokemonInstance[],
  pcBox: PokemonInstance[],
  teamInstanceId: string,
  pcBoxInstanceId: string,
): {
  ok: boolean;
  reason?: string;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
} {
  const teamIdx = team.findIndex((p) => p.instanceId === teamInstanceId);
  const pcIdx = pcBox.findIndex((p) => p.instanceId === pcBoxInstanceId);
  if (teamIdx < 0 || pcIdx < 0) {
    return {
      ok: false,
      reason: 'Seleziona un Pokémon dalla squadra e uno dal Box PC.',
      team,
      pcBox,
    };
  }
  const nextTeam = [...team];
  const nextPcBox = [...pcBox];
  const fromTeam = nextTeam[teamIdx];
  const fromPc = nextPcBox[pcIdx];
  nextTeam[teamIdx] = fromPc;
  nextPcBox[pcIdx] = fromTeam;
  return {
    ok: true,
    team: nextTeam,
    pcBox: nextPcBox,
  };
}

export function removePokemonFromPcBox(
  pcBox: PokemonInstance[],
  instanceId: string,
): PokemonInstance[] {
  return pcBox.filter((p) => p.instanceId !== instanceId);
}

export function updatePokemonInPcBox(
  pcBox: PokemonInstance[],
  instanceId: string,
  updater:
    | Partial<PokemonInstance>
    | ((prev: PokemonInstance) => PokemonInstance),
): PokemonInstance[] {
  return pcBox.map((p) => {
    if (p.instanceId !== instanceId) return p;
    return typeof updater === 'function' ? updater(p) : { ...p, ...updater };
  });
}

export const ARENA_DEPLOYED_GUARD_ERROR =
  'Ritira prima il Pokémon dall’Arena attiva prima di depositarlo o scambiarlo.';

export function isPokemonDeployedInArena(
  arena: ArenaState | undefined,
  playerId: string,
  instanceId: string,
): boolean {
  if (!arena || !instanceId) return false;
  const fullRef = makeCombatantRef(playerId, instanceId);
  const matches = (ref: string | null | undefined): boolean =>
    ref === fullRef || ref === instanceId;

  if (matches(arena.attackerId) || matches(arena.defenderId)) {
    return true;
  }
  const bf = arena.battlefield;
  if (bf) {
    if (
      (Array.isArray(bf.allySideIds) && bf.allySideIds.some(matches)) ||
      (Array.isArray(bf.foeSideIds) && bf.foeSideIds.some(matches)) ||
      (Array.isArray(bf.extraAttackerIds) && bf.extraAttackerIds.some(matches)) ||
      (Array.isArray(bf.extraDefenderIds) && bf.extraDefenderIds.some(matches))
    ) {
      return true;
    }
  }
  if (
    arena.turnTracker &&
    Array.isArray(arena.turnTracker.entries) &&
    arena.turnTracker.entries.some((e) => matches(e.refId))
  ) {
    return true;
  }
  return false;
}

function realignArenaAfterSwitchOut(params: {
  arena: ArenaState;
  playerId: string;
  outgoingInstanceId: string;
  replacement?: PokemonInstance;
}): ArenaState {
  const arena = normalizeArenaState(params.arena);
  const fullOutRef = makeCombatantRef(params.playerId, params.outgoingInstanceId);
  const matchesOut = (ref: string | null | undefined): boolean =>
    ref === fullOutRef || ref === params.outgoingInstanceId;

  const replacementRef = params.replacement
    ? makeCombatantRef(params.playerId, params.replacement.instanceId)
    : null;

  const replaceOrRemoveList = (list: string[] | undefined): string[] => {
    if (!Array.isArray(list)) return [];
    const mapped = replacementRef
      ? list.map((id) => (matchesOut(id) ? replacementRef : id))
      : list.filter((id) => !matchesOut(id));
    return Array.from(new Set(mapped));
  };

  let nextAttackerId = arena.attackerId;
  let nextDefenderId = arena.defenderId;
  let resetAttackerPrimary = false;
  let resetDefenderPrimary = false;

  if (matchesOut(nextAttackerId)) {
    nextAttackerId = replacementRef;
    resetAttackerPrimary = true;
  }
  if (matchesOut(nextDefenderId)) {
    nextDefenderId = replacementRef;
    resetDefenderPrimary = true;
  }

  let nextBattlefield = arena.battlefield;
  if (nextBattlefield) {
    const prevSides = resolveBattleSides(arena);
    const nextAllies = replaceOrRemoveList(prevSides.allySideIds);
    const nextFoes = replaceOrRemoveList(prevSides.foeSideIds);
    const nextExtraAtk = replaceOrRemoveList(nextBattlefield.extraAttackerIds);
    const nextExtraDef = replaceOrRemoveList(nextBattlefield.extraDefenderIds);
    const nextSelected = replaceOrRemoveList(nextBattlefield.selectedTargetIds);
    const nextRedirections = (nextBattlefield.activeRedirections ?? []).filter(
      (r) => !matchesOut(r.refId),
    );
    const synced = syncBattlefieldSides(
      {
        ...nextBattlefield,
        extraAttackerIds: nextExtraAtk,
        extraDefenderIds: nextExtraDef,
        selectedTargetIds: nextSelected,
        activeRedirections: nextRedirections,
      },
      nextAllies,
      nextFoes,
      prevSides.format,
    );
    nextBattlefield = normalizeBattlefieldState(synced);
    if (!nextAttackerId && nextAllies.length > 0 && resetAttackerPrimary) {
      nextAttackerId = nextAllies[0];
    }
    if (!nextDefenderId && nextFoes.length > 0 && resetDefenderPrimary) {
      nextDefenderId = nextFoes[0];
    }
  }

  let nextTracker = arena.turnTracker;
  if (nextTracker) {
    const entries = Array.isArray(nextTracker.entries) ? nextTracker.entries : [];
    if (entries.some((e) => matchesOut(e.refId))) {
      if (replacementRef && params.replacement) {
        const replacementNickname = params.replacement.nickname;
        const nextEntries = entries.map((e) =>
          matchesOut(e.refId)
            ? {
                ...e,
                refId: replacementRef,
                displayName: replacementNickname,
              }
            : e,
        );
        nextTracker = {
          ...nextTracker,
          entries: nextEntries,
          activeTurnRefId: matchesOut(nextTracker.activeTurnRefId)
            ? replacementRef
            : nextTracker.activeTurnRefId,
        };
      } else {
        const nextEntries = entries.filter((e) => !matchesOut(e.refId));
        nextTracker = {
          ...nextTracker,
          entries: nextEntries,
          activeTurnRefId: matchesOut(nextTracker.activeTurnRefId)
            ? nextEntries[0]?.refId ?? null
            : nextTracker.activeTurnRefId,
        };
      }
    }
  }

  return normalizeArenaState({
    ...arena,
    attackerId: nextAttackerId,
    defenderId: nextDefenderId,
    ...(resetAttackerPrimary
      ? {
          attackerModifiers: {},
          attackerModifierChannels: {},
          attackerActionNumber: 1,
        }
      : {}),
    ...(resetDefenderPrimary
      ? {
          defenderModifiers: {},
          defenderModifierChannels: {},
          defenderActionNumber: 1,
        }
      : {}),
    ...(nextBattlefield ? { battlefield: nextBattlefield } : {}),
    ...(nextTracker ? { turnTracker: nextTracker } : {}),
  });
}

export function applyCaughtPokemonInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  pokemon: PokemonInstance,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  destination?: CaughtPokemonDestination;
  updatedEntry?: RoomPlayerEntry;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const team = Array.isArray(entry.team) ? entry.team : [];
  const pcBox = normalizePcBox(entry.pcBox);
  const existingIds = new Set<string>([
    ...team.map((p) => p.instanceId),
    ...pcBox.map((p) => p.instanceId),
  ]);
  const uniqueInstanceId = buildUniquePokemonInstanceId(
    pokemon.instanceId,
    existingIds,
    now,
  );
  const normalizedPokemon = normalizePokemonInstance({
    ...pokemon,
    instanceId: uniqueInstanceId,
    isWild: false,
  });
  const res = addCaughtOrObtainedPokemonToLists(team, pcBox, normalizedPokemon);
  const nextPokedex = markSpeciesCaught(entry.pokedex, normalizedPokemon.speciesId);
  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: res.team,
    pcBox: res.pcBox,
    pokedex: nextPokedex,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    destination: res.destination,
    updatedEntry,
    firestoreFields: stripUndefined({
      [`players.${playerId}.team`]: res.team,
      [`players.${playerId}.pcBox`]: res.pcBox,
      [`players.${playerId}.pokedex`]: nextPokedex,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export function applyDepositPokemonInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  instanceId: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  if (isPokemonDeployedInArena(normalized.arena, playerId, instanceId)) {
    return { ok: false, reason: ARENA_DEPLOYED_GUARD_ERROR };
  }
  const res = depositPokemonToPcBox(
    Array.isArray(entry.team) ? entry.team : [],
    normalizePcBox(entry.pcBox),
    instanceId,
  );
  if (!res.ok) {
    return { ok: false, reason: res.reason };
  }
  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: res.team,
    pcBox: res.pcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    updatedEntry,
    firestoreFields: stripUndefined({
      [`players.${playerId}.team`]: res.team,
      [`players.${playerId}.pcBox`]: res.pcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export function applyWithdrawPokemonInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  instanceId: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const res = withdrawPokemonFromPcBox(
    Array.isArray(entry.team) ? entry.team : [],
    normalizePcBox(entry.pcBox),
    instanceId,
  );
  if (!res.ok) {
    return { ok: false, reason: res.reason };
  }
  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: res.team,
    pcBox: res.pcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    updatedEntry,
    firestoreFields: stripUndefined({
      [`players.${playerId}.team`]: res.team,
      [`players.${playerId}.pcBox`]: res.pcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export function applySwapTeamPcBoxInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  teamInstanceId: string,
  pcBoxInstanceId: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  nextArena?: ArenaState;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const res = swapTeamAndPcBoxPokemon(
    Array.isArray(entry.team) ? entry.team : [],
    normalizePcBox(entry.pcBox),
    teamInstanceId,
    pcBoxInstanceId,
  );
  if (!res.ok) {
    return { ok: false, reason: res.reason };
  }

  const wasInArena = isPokemonDeployedInArena(
    normalized.arena,
    playerId,
    teamInstanceId,
  );
  const nextPcBox = wasInArena
    ? res.pcBox.map((p) =>
        p.instanceId === teamInstanceId ? cleanPokemonOnSwitchOut(p) : p,
      )
    : res.pcBox;
  const incomingMon = res.team.find((p) => p.instanceId === pcBoxInstanceId);
  const nextArena = wasInArena
    ? realignArenaAfterSwitchOut({
        arena: normalized.arena,
        playerId,
        outgoingInstanceId: teamInstanceId,
        replacement: incomingMon,
      })
    : undefined;

  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: res.team,
    pcBox: nextPcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    updatedEntry,
    ...(nextArena ? { nextArena } : {}),
    firestoreFields: stripUndefined({
      [`players.${playerId}.team`]: res.team,
      [`players.${playerId}.pcBox`]: nextPcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
      ...(nextArena ? { arena: nextArena } : {}),
      updatedAt: now,
    }),
  };
}

export function applyRemovePcBoxPokemonInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  instanceId: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const pcBox = normalizePcBox(entry.pcBox);
  const nextPcBox = removePokemonFromPcBox(pcBox, instanceId);
  if (nextPcBox.length === pcBox.length) {
    return { ok: false, reason: 'Pokémon non trovato nel Box PC.' };
  }
  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    pcBox: nextPcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    updatedEntry,
    firestoreFields: stripUndefined({
      [`players.${playerId}.pcBox`]: nextPcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export function applyUpdatePcBoxPokemonInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  instanceId: string,
  updater:
    | Partial<PokemonInstance>
    | ((prev: PokemonInstance) => PokemonInstance),
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const pcBox = normalizePcBox(entry.pcBox);
  if (!pcBox.some((p) => p.instanceId === instanceId)) {
    return { ok: false, reason: 'Pokémon non trovato nel Box PC.' };
  }
  const nextPcBox = updatePokemonInPcBox(pcBox, instanceId, updater);
  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    pcBox: nextPcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    updatedEntry,
    firestoreFields: stripUndefined({
      [`players.${playerId}.pcBox`]: nextPcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export const DEFAULT_ROOM_PLAYER_MONEY = 2000;

/**
 * Pure helper computing Firestore partial field updates for a Master batch
 * reward/expense (₽, +PA to active team, N× item) across 1..M room participants.
 */
export function applyGroupRewardInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerIds: string[],
  reward: GroupRewardPayload,
  patchIdFactory: () => string = generatePatchId,
  now: number = Date.now(),
): {
  affectedCount: number;
  affectedNames: string[];
  updatedEntries: Record<string, RoomPlayerEntry>;
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const moneyDelta = sanitizeFiniteInt(reward.moneyDelta);
  const tpDelta = sanitizeFiniteInt(reward.tpDelta);
  const itemQty = sanitizeFiniteInt(reward.itemQty);
  const hasMoney = moneyDelta !== 0;
  const hasTp = tpDelta !== 0;
  const hasItem = Boolean(reward.itemId && itemQty !== 0);

  const uniqueIds = Array.from(new Set(targetPlayerIds));
  const updatedEntries: Record<string, RoomPlayerEntry> = {};
  const firestoreFields: Record<string, unknown> = {};
  const affectedNames: string[] = [];

  if (!hasMoney && !hasTp && !hasItem) {
    return {
      affectedCount: 0,
      affectedNames,
      updatedEntries,
      firestoreFields,
    };
  }

  for (const pid of uniqueIds) {
    const entry = normalized.players[pid];
    if (!entry) continue;

    const patchId = patchIdFactory();
    const curMoney =
      typeof entry.money === 'number' && Number.isFinite(entry.money)
        ? entry.money
        : DEFAULT_ROOM_PLAYER_MONEY;
    const nextMoney = hasMoney ? Math.max(0, curMoney + moneyDelta) : entry.money;

    let nextInventory = entry.inventory;
    if (hasItem && reward.itemId) {
      const inv = { ...(entry.inventory ?? {}) };
      const curItemQty = sanitizeFiniteInt(inv[reward.itemId]);
      const nextQty = Math.max(0, curItemQty + itemQty);
      if (nextQty <= 0) {
        delete inv[reward.itemId];
      } else {
        inv[reward.itemId] = nextQty;
      }
      nextInventory = inv;
    }

    const nextTeam = hasTp
      ? (entry.team ?? []).map((p) => ({
          ...p,
          trainingPoints: Math.max(0, sanitizeFiniteInt(p.trainingPoints ?? 0) + tpDelta),
        }))
      : entry.team;

    const updated: RoomPlayerEntry = {
      ...entry,
      ...(nextMoney !== undefined ? { money: nextMoney } : {}),
      ...(nextInventory !== undefined ? { inventory: nextInventory } : {}),
      team: nextTeam,
      updatedAt: now,
      lastPatchId: patchId,
    };

    updatedEntries[pid] = updated;
    affectedNames.push(entry.trainerName);

    if (hasMoney) {
      firestoreFields[`players.${pid}.money`] = nextMoney;
    }
    if (hasItem) {
      firestoreFields[`players.${pid}.inventory`] = nextInventory ?? {};
    }
    if (hasTp) {
      firestoreFields[`players.${pid}.team`] = nextTeam;
    }
    firestoreFields[`players.${pid}.updatedAt`] = now;
    firestoreFields[`players.${pid}.lastPatchId`] = patchId;
  }

  if (affectedNames.length > 0) {
    firestoreFields.updatedAt = now;
  }

  return {
    affectedCount: affectedNames.length,
    affectedNames,
    updatedEntries,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

/**
 * Pure helper computing Firestore partial field updates for a Pokédollar transfer
 * between two participants in a Live Room.
 */
export function applyMoneyTransferInRoomDoc(
  roomDoc: RoomDocument,
  fromPlayerId: string,
  toPlayerId: string,
  amount: number,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  errorIt?: string;
  amount: number;
  fromNextMoney?: number;
  toNextMoney?: number;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const fromP = normalized.players[fromPlayerId];
  const toP = normalized.players[toPlayerId];
  if (!fromP || !toP || fromPlayerId === toPlayerId) {
    return {
      ok: false,
      errorIt: 'Seleziona due partecipanti diversi.',
      amount: 0,
    };
  }
  const safeAmount = Math.floor(amount);
  if (!Number.isFinite(safeAmount) || safeAmount <= 0) {
    return {
      ok: false,
      errorIt: 'Inserisci un importo valido maggiore di ₽0.',
      amount: 0,
    };
  }
  const fromCur = fromP.money ?? DEFAULT_ROOM_PLAYER_MONEY;
  const toCur = toP.money ?? DEFAULT_ROOM_PLAYER_MONEY;
  if (fromCur < safeAmount) {
    return {
      ok: false,
      errorIt: `${fromP.trainerName} non ha abbastanza Pokédollari (disp.: ₽${fromCur}).`,
      amount: 0,
    };
  }

  const fromNextMoney = fromCur - safeAmount;
  const toNextMoney = toCur + safeAmount;

  return {
    ok: true,
    amount: safeAmount,
    fromNextMoney,
    toNextMoney,
    firestoreFields: stripUndefined({
      [`players.${fromPlayerId}.money`]: fromNextMoney,
      [`players.${fromPlayerId}.updatedAt`]: now,
      [`players.${fromPlayerId}.lastPatchId`]: patchId,
      [`players.${toPlayerId}.money`]: toNextMoney,
      [`players.${toPlayerId}.updatedAt`]: now,
      [`players.${toPlayerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

/**
 * Pure helper computing Firestore partial field updates for an item quantity transfer
 * between two participants in a Live Room.
 */
export function applyItemTransferInRoomDoc(
  roomDoc: RoomDocument,
  fromPlayerId: string,
  toPlayerId: string,
  itemId: string,
  qty: number,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  errorIt?: string;
  qty: number;
  fromNextInv?: Record<string, number>;
  toNextInv?: Record<string, number>;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const fromP = normalized.players[fromPlayerId];
  const toP = normalized.players[toPlayerId];
  if (!fromP || !toP || fromPlayerId === toPlayerId) {
    return {
      ok: false,
      errorIt: 'Seleziona due partecipanti diversi.',
      qty: 0,
    };
  }
  const safeQty = Math.floor(qty);
  if (!Number.isFinite(safeQty) || safeQty <= 0) {
    return {
      ok: false,
      errorIt: 'Inserisci una quantità valida (almeno 1).',
      qty: 0,
    };
  }
  const fromInv = { ...(fromP.inventory ?? {}) };
  const owned = fromInv[itemId] ?? 0;
  if (owned < safeQty) {
    return {
      ok: false,
      errorIt: `${fromP.trainerName} non possiede abbastanza unità (disp.: ${owned}).`,
      qty: 0,
    };
  }

  fromInv[itemId] = owned - safeQty;
  if (fromInv[itemId] <= 0) {
    delete fromInv[itemId];
  }
  const toInv = { ...(toP.inventory ?? {}) };
  toInv[itemId] = (toInv[itemId] ?? 0) + safeQty;

  return {
    ok: true,
    qty: safeQty,
    fromNextInv: fromInv,
    toNextInv: toInv,
    firestoreFields: stripUndefined({
      [`players.${fromPlayerId}.inventory`]: fromInv,
      [`players.${fromPlayerId}.updatedAt`]: now,
      [`players.${fromPlayerId}.lastPatchId`]: patchId,
      [`players.${toPlayerId}.inventory`]: toInv,
      [`players.${toPlayerId}.updatedAt`]: now,
      [`players.${toPlayerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

/**
 * Pure helper computing Firestore partial field updates for an atomic Pokémon trade
 * between two participants in a Live Room, updating both teams, Pokédex entries
 * and generating fresh lastPatchId tokens for each participant.
 */
export function applyPokemonTradeInRoomDoc(
  roomDoc: RoomDocument,
  playerAId: string,
  pokemonAId: string,
  playerBId: string,
  pokemonBId: string,
  speciesMap: Record<string, PokemonSpecies>,
  patchIdFactory: () => string = generatePatchId,
  now: number = Date.now(),
): {
  ok: boolean;
  errorIt?: string;
  reason?: string;
  tradeEvoNames?: string[];
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const pA = normalized.players?.[playerAId];
  const pB = normalized.players?.[playerBId];
  if (!pA || !pB || playerAId === playerBId) {
    return {
      ok: false,
      errorIt: 'Seleziona due giocatori diversi.',
      reason: 'Seleziona due giocatori diversi.',
    };
  }
  if (
    isPokemonDeployedInArena(normalized.arena, playerAId, pokemonAId) ||
    isPokemonDeployedInArena(normalized.arena, playerBId, pokemonBId)
  ) {
    return {
      ok: false,
      errorIt: ARENA_DEPLOYED_GUARD_ERROR,
      reason: ARENA_DEPLOYED_GUARD_ERROR,
    };
  }
  const pkmnA = pA.team.find((p) => p.instanceId === pokemonAId);
  const pkmnB = pB.team.find((p) => p.instanceId === pokemonBId);
  const swap = executePokemonSwap(
    pA.team,
    pokemonAId,
    pB.team,
    pokemonBId,
    speciesMap,
  );
  if (!swap.ok) {
    return { ok: false, errorIt: swap.errorIt };
  }

  const nextPokedexA = pkmnB
    ? markSpeciesCaught(pA.pokedex, pkmnB.speciesId)
    : normalizePokedexTracker(pA.pokedex);
  const nextPokedexB = pkmnA
    ? markSpeciesCaught(pB.pokedex, pkmnA.speciesId)
    : normalizePokedexTracker(pB.pokedex);

  const patchIdA = patchIdFactory();
  let patchIdB = patchIdFactory();
  if (patchIdB === patchIdA) {
    patchIdB = `${patchIdB}_b`;
  }

  return {
    ok: true,
    tradeEvoNames: swap.tradeEvolutionTriggers.map(
      (t) => `${t.pokemon.nickname} (${t.speciesName})`,
    ),
    firestoreFields: stripUndefined({
      [`players.${playerAId}.team`]: swap.updatedTeamA,
      [`players.${playerAId}.pokedex`]: nextPokedexA,
      [`players.${playerAId}.updatedAt`]: now,
      [`players.${playerAId}.lastPatchId`]: patchIdA,
      [`players.${playerBId}.team`]: swap.updatedTeamB,
      [`players.${playerBId}.pokedex`]: nextPokedexB,
      [`players.${playerBId}.updatedAt`]: now,
      [`players.${playerBId}.lastPatchId`]: patchIdB,
      updatedAt: now,
    }),
  };
}

/**
 * Pure helper computing Firestore partial updates for a Master Group Rest
 * (Camp Rest with optional ration consumption OR Pokémon Center full medical heal).
 */
export function applyGroupRestInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerIds: string[],
  speciesMap: Record<string, PokemonSpecies>,
  defenseMode: DefenseRuleMode,
  options: { mode?: GroupRestMode; consumeFood?: boolean } = {},
  patchIdFactory: () => string = generatePatchId,
  now: number = Date.now(),
): {
  affectedCount: number;
  affectedNames: string[];
  totalFoodConsumed: number;
  updatedEntries: Record<string, RoomPlayerEntry>;
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const uniqueIds = Array.from(new Set(targetPlayerIds));
  const updatedEntries: Record<string, RoomPlayerEntry> = {};
  const firestoreFields: Record<string, unknown> = {};
  const affectedNames: string[] = [];
  let totalFoodConsumed = 0;

  for (const pid of uniqueIds) {
    const entry = normalized.players[pid];
    if (!entry) continue;

    const tempTrainer = normalizeTrainer({
      name: entry.trainerName,
      rank: entry.trainerRank,
      money: entry.money ?? DEFAULT_ROOM_PLAYER_MONEY,
      inventory: entry.inventory ?? {},
      megaCharges: entry.megaCharges ?? 10,
    });

    const restRes = runPartyRest(
      tempTrainer,
      entry.team ?? [],
      speciesMap,
      defenseMode,
      options,
    );

    totalFoodConsumed += restRes.foodConsumed;
    const patchId = patchIdFactory();
    const nextInv = restRes.updatedTrainer.inventory ?? {};
    const hasCustomInv = entry.inventory !== undefined || restRes.foodConsumed > 0;

    const updated: RoomPlayerEntry = {
      ...entry,
      team: restRes.updatedTeam,
      megaCharges: restRes.updatedTrainer.megaCharges,
      ...(hasCustomInv ? { inventory: nextInv } : {}),
      updatedAt: now,
      lastPatchId: patchId,
    };

    updatedEntries[pid] = updated;
    affectedNames.push(entry.trainerName);

    firestoreFields[`players.${pid}.team`] = restRes.updatedTeam;
    firestoreFields[`players.${pid}.megaCharges`] =
      restRes.updatedTrainer.megaCharges;
    if (hasCustomInv) {
      firestoreFields[`players.${pid}.inventory`] = nextInv;
    }
    firestoreFields[`players.${pid}.updatedAt`] = now;
    firestoreFields[`players.${pid}.lastPatchId`] = patchId;
  }

  if (affectedNames.length > 0) {
    firestoreFields.updatedAt = now;
  }

  return {
    affectedCount: affectedNames.length,
    affectedNames,
    totalFoodConsumed,
    updatedEntries,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

const MASTER_REQUEST_KIND_LABEL: Record<MasterActionRequest['kind'], string> = {
  skill_check: 'Prova abilità',
  arena_reaction: 'Reazione in Arena',
  item_or_rest: 'Oggetto/Riposo',
  switch_pokemon: 'Cambio Pokémon',
};

export function createMasterActionRequest(
  input: MasterActionRequestInput,
  now: number = Date.now(),
): MasterActionRequest {
  return {
    ...input,
    id: `mreq_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: now,
    completedBy: [],
  } as MasterActionRequest;
}

/** Normalizza una richiesta letta da Firestore (retrocompatibile: null se assente/invalida). */
export function normalizeMasterRequest(raw: unknown): MasterActionRequest | null {
  if (!isPlainObject(raw)) return null;
  const r = raw as Partial<MasterActionRequest>;
  if (
    typeof r.id !== 'string' ||
    !r.id.trim() ||
    typeof r.kind !== 'string' ||
    !Object.prototype.hasOwnProperty.call(MASTER_REQUEST_KIND_LABEL, r.kind)
  ) {
    return null;
  }
  return {
    ...(r as MasterActionRequest),
    reason: typeof r.reason === 'string' ? r.reason : '',
    targetPlayerIds:
      r.targetPlayerIds === 'all'
        ? 'all'
        : Array.isArray(r.targetPlayerIds)
          ? r.targetPlayerIds.filter((id): id is string => typeof id === 'string')
          : 'all',
    completedBy: Array.isArray(r.completedBy)
      ? r.completedBy.filter((id): id is string => typeof id === 'string')
      : [],
  };
}

export function isMasterRequestTargeting(
  request: MasterActionRequest | null | undefined,
  playerId: string,
): boolean {
  if (!request) return false;
  return (
    request.targetPlayerIds === 'all' ||
    request.targetPlayerIds.includes(playerId)
  );
}

/** True se la richiesta è aperta per il giocatore (bersaglio e non ancora completata). */
export function isMasterRequestPendingFor(
  request: MasterActionRequest | null | undefined,
  playerId: string,
): boolean {
  return (
    !!request &&
    isMasterRequestTargeting(request, playerId) &&
    !request.completedBy.includes(playerId)
  );
}

export function completeMasterActionRequest(
  request: MasterActionRequest,
  playerId: string,
): MasterActionRequest {
  if (request.completedBy.includes(playerId)) return request;
  return { ...request, completedBy: [...request.completedBy, playerId] };
}

export function formatMasterRequestLog(request: MasterActionRequest): string {
  const subject = request.subject === 'trainer' ? 'Allenatore' : 'Pokémon';
  const targets =
    request.targetPlayerIds === 'all'
      ? 'tutti'
      : `${request.targetPlayerIds.length} giocatore/i`;
  const reason = request.reason.trim();
  return `📣 Richiesta del Master — ${MASTER_REQUEST_KIND_LABEL[request.kind]} (${subject}, ${targets})${reason ? `: ${reason}` : ''}`;
}

export function formatMasterRequestCompletionLog(
  request: MasterActionRequest,
  playerName: string,
  outcome?: string,
): string {
  const detail = outcome?.trim();
  return `✅ ${playerName} ha completato "${MASTER_REQUEST_KIND_LABEL[request.kind]}"${detail ? `: ${detail}` : ''}`;
}

export function formatMasterRequestClosedLog(request: MasterActionRequest): string {
  return `🚫 Il Master ha chiuso la richiesta "${MASTER_REQUEST_KIND_LABEL[request.kind]}"`;
}

export interface CreatePendingReactionPromptInput {
  attackerRefId: string;
  attackerName: string;
  defenderRefId: string;
  defenderOwnerId?: string;
  defenderName: string;
  moveId: string;
  moveName: string;
  accuracySuccesses: number;
  isNeverMiss?: boolean;
}

export function createPendingReactionPrompt(
  input: CreatePendingReactionPromptInput,
  now: number = Date.now(),
): PendingReactionPrompt {
  return {
    id: `react_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    attackerRefId: input.attackerRefId,
    attackerName: input.attackerName,
    defenderRefId: input.defenderRefId,
    ...(input.defenderOwnerId ? { defenderOwnerId: input.defenderOwnerId } : {}),
    defenderName: input.defenderName,
    moveId: input.moveId,
    moveName: input.moveName,
    accuracySuccesses: Math.max(0, Math.floor(input.accuracySuccesses)),
    isNeverMiss: Boolean(input.isNeverMiss),
    status: 'pending',
    createdAt: now,
  };
}

export function resolvePendingReactionPrompt(
  prompt: PendingReactionPrompt,
  resolution: {
    status?: 'resolved' | 'dismissed';
    choice?: PendingReactionChoice;
    summary?: string;
  },
): PendingReactionPrompt {
  if (prompt.status !== 'pending') return prompt;
  const nextStatus = resolution.status ?? 'resolved';
  const trimmedSummary = resolution.summary?.trim();
  return {
    ...prompt,
    status: nextStatus,
    ...(resolution.choice !== undefined ? { resolvedChoice: resolution.choice } : {}),
    ...(trimmedSummary ? { resolvedSummary: trimmedSummary } : {}),
  };
}

const PENDING_REACTION_CHOICE_LABEL: Record<PendingReactionChoice, string> = {
  dodge: 'Schivata',
  clash: 'Scontro',
  reaction_move: 'Mossa di Reazione',
  take_hit: 'Incassa il colpo',
  shield: 'Mossa Scudo',
  auto_immune: 'Immune',
};

export function formatPendingReactionPromptLog(
  prompt: PendingReactionPrompt,
): string {
  const accuracyText = prompt.isNeverMiss
    ? 'colpo sicuro'
    : `${prompt.accuracySuccesses} successi`;
  return `⚡ Finestra Reazione: ${prompt.defenderName} può reagire a ${prompt.moveName} di ${prompt.attackerName} (${accuracyText})`;
}

export function formatPendingReactionResolutionLog(
  prompt: PendingReactionPrompt,
): string {
  const summary = prompt.resolvedSummary?.trim();
  if (prompt.status === 'dismissed') {
    return `🚫 Finestra reazione chiusa per ${prompt.defenderName} (${prompt.moveName})${summary ? `: ${summary}` : ''}`;
  }
  const choiceLabel = prompt.resolvedChoice
    ? PENDING_REACTION_CHOICE_LABEL[prompt.resolvedChoice]
    : 'Reazione';
  return `🛡️ ${prompt.defenderName} → ${choiceLabel} su ${prompt.moveName}${summary ? `: ${summary}` : ''}`;
}

export function formatTurnTrackerLog(params: {
  event: 'roll' | 'advance' | 'next_round' | 'freeplay' | 'delay' | 'jump';
  actorName?: string;
  round?: number;
  paused?: boolean;
}): string {
  switch (params.event) {
    case 'roll':
      return `🎲 Iniziativa Round ${params.round ?? 1} tirata${params.actorName ? ` — inizia ${params.actorName}` : ''}`;
    case 'advance':
      return params.actorName
        ? `▶️ Turno attivo: ${params.actorName}`
        : `🏁 Fine Round ${params.round ?? 1}`;
    case 'next_round':
      return `🔄 Inizio Round ${params.round ?? 1}${params.actorName ? ` — tocca a ${params.actorName}` : ''}`;
    case 'freeplay':
      return params.paused
        ? '⏸️ Gioco libero (Tracker in pausa)'
        : '▶️ Tracker turni ripreso';
    case 'delay':
      return `⏳ ${params.actorName ?? 'Combattente'} ritarda il turno`;
    case 'jump':
      return `⏭️ Turno assegnato a ${params.actorName ?? 'Combattente'}`;
  }
}

// ---------------------------------------------------------------------------
// Blocco 2.2-B: Sync cross-collezione, Risoluzione Colpo 1-tocco, Abilità
// d'ingresso, Subentro PNG e Chiusura Lotta & Ricompense.
// ---------------------------------------------------------------------------

function makeLocalLogEntry(
  round: number,
  kind: CombatLogEntry['kind'],
  text: string,
  now: number = Date.now(),
): CombatLogEntry {
  return {
    id: `log-${now}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date(now).toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    round: Math.max(1, Math.floor(round)),
    kind,
    text,
  };
}

function createClearedBattlefield(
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
  delete record.attackerTransform;
  delete record.defenderTransform;
  delete record.attackerCover;
  delete record.defenderCover;
  delete record.envChallenge;
  delete record.terrainRoundsLeft;
  delete record.screenRoundsLeft;
  delete record.attackerTailwindRounds;
  delete record.defenderTailwindRounds;
  return cleaned;
}

/**
 * Aggiorna uno o più PokemonInstance ovunque compaiano in RoomDocument:
 * `players[pid].team`, `wildRoster` e `npcRoster[].team`, mantenendo coerenti
 * eventuali copie omonime per `instanceId` tra `npcRoster` e `wildRoster`.
 */
export function syncPokemonsAcrossRoomDoc(
  roomDoc: RoomDocument,
  updatedPokemons: readonly PokemonInstance[],
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  players: Record<string, RoomPlayerEntry>;
  wildRoster: PokemonInstance[];
  npcRoster: NpcTrainer[];
  dirtyPlayerIds: string[];
  wildDirty: boolean;
  npcDirty: boolean;
  firestoreFields: Record<string, unknown>;
} {
  const byId = new Map<string, PokemonInstance>();
  for (const p of updatedPokemons) {
    if (p && typeof p.instanceId === 'string' && p.instanceId.length > 0) {
      byId.set(p.instanceId, normalizePokemonInstance(p));
    }
  }

  const players: Record<string, RoomPlayerEntry> = { ...(roomDoc.players ?? {}) };
  let wildRoster: PokemonInstance[] = Array.isArray(roomDoc.wildRoster)
    ? [...roomDoc.wildRoster]
    : [];
  let npcRoster: NpcTrainer[] = Array.isArray(roomDoc.npcRoster)
    ? roomDoc.npcRoster.map((n) => ({ ...n, team: [...(n.team ?? [])] }))
    : [];

  const dirtyPlayerIds: string[] = [];
  let wildDirty = false;
  let npcDirty = false;
  const firestoreFields: Record<string, unknown> = {};

  if (byId.size === 0) {
    return {
      players,
      wildRoster,
      npcRoster,
      dirtyPlayerIds,
      wildDirty,
      npcDirty,
      firestoreFields,
    };
  }

  for (const [pid, entry] of Object.entries(players)) {
    const team = Array.isArray(entry.team) ? entry.team : [];
    let changed = false;
    const nextTeam = team.map((member) => {
      const replacement = byId.get(member.instanceId);
      if (!replacement) return member;
      changed = true;
      return replacement;
    });
    if (changed) {
      const nextEntry: RoomPlayerEntry = {
        ...entry,
        team: nextTeam,
        updatedAt: now,
        lastPatchId: patchId,
      };
      players[pid] = nextEntry;
      dirtyPlayerIds.push(pid);
      firestoreFields[`players.${pid}.team`] = nextTeam;
      firestoreFields[`players.${pid}.updatedAt`] = now;
      firestoreFields[`players.${pid}.lastPatchId`] = patchId;
    }
  }

  wildRoster = wildRoster.map((w) => {
    const replacement = byId.get(w.instanceId);
    if (!replacement) return w;
    wildDirty = true;
    return replacement;
  });
  if (wildDirty) {
    firestoreFields.wildRoster = wildRoster;
  }

  npcRoster = npcRoster.map((npc) => {
    let changed = false;
    const nextTeam = (npc.team ?? []).map((member) => {
      const replacement = byId.get(member.instanceId);
      if (!replacement) return member;
      changed = true;
      return replacement;
    });
    if (changed) {
      npcDirty = true;
      return { ...npc, team: nextTeam };
    }
    return npc;
  });
  if (npcDirty) {
    firestoreFields.npcRoster = npcRoster;
  }

  return {
    players,
    wildRoster,
    npcRoster,
    dirtyPlayerIds,
    wildDirty,
    npcDirty,
    firestoreFields,
  };
}

export function enqueueEntryAbilityPrompts(
  queue: readonly PendingEntryAbilityPrompt[] | undefined,
  incoming: PendingEntryAbilityPrompt | readonly PendingEntryAbilityPrompt[],
): PendingEntryAbilityPrompt[] {
  const list = Array.isArray(incoming) ? incoming : [incoming];
  const current = normalizePendingEntryAbilities(queue);
  const seen = new Set(
    current.map((p) => `${p.combatantRefId}::${p.abilityId}`),
  );
  const next = [...current];
  for (const raw of list) {
    const norm = normalizePendingEntryAbility(raw);
    if (!norm) continue;
    const key = `${norm.combatantRefId}::${norm.abilityId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(norm);
  }
  return next;
}

export function dismissEntryAbilityPromptInList(
  queue: readonly PendingEntryAbilityPrompt[] | undefined,
  promptId: string,
): PendingEntryAbilityPrompt[] {
  return normalizePendingEntryAbilities(queue).filter((p) => p.id !== promptId);
}

/**
 * alpha-2.3.S: Clears volatile statuses/flags bound to active field presence
 * when a Pokémon switches out (standard switch, pivot move, NPC replacement).
 * Strictly preserves battle-long flags (`itemKnockedOff`, `itemConsumedInBattle`,
 * `disguiseBroken`, `iceFaceBroken`) until `cleanPokemonAfterBattle`.
 */
export function cleanPokemonOnSwitchOut(
  pokemon: PokemonInstance,
): PokemonInstance {
  const base = clearSwitchResetVolatiles(pokemon);
  const cleaned: PokemonInstance = {
    ...base,
    flinched: false,
    trappedRounds: 0,
    choiceLockedMoveId: null,
    chargingMove: null,
    outOfRange: null,
    isSeeded: false,
    isCursed: false,
    isInfatuated: false,
    tauntedRounds: 0,
    encoreRounds: 0,
    emergencyExitTriggered: false,
  };
  delete cleaned.volatileAbilityId;
  delete cleaned.bladeFormeActive;
  delete cleaned.lastDamageTakenThisRound;
  delete cleaned.substituteHp;
  delete cleaned.perishSongRounds;
  delete cleaned.transformedState;
  return cleaned;
}

function cloneModifierChannels(
  channels?: DetailedStatModifiers,
): DetailedStatModifiers {
  if (!channels) return {};
  const out: DetailedStatModifiers = {};
  for (const [k, v] of Object.entries(channels) as Array<
    [keyof StatModifiers, DetailedStatModifiers[keyof StatModifiers]]
  >) {
    if (v && (v.buff !== 0 || v.debuff !== 0)) {
      out[k] = { buff: v.buff, debuff: v.debuff };
    }
  }
  return out;
}

function ensureBattlefield(field?: BattlefieldState): BattlefieldState {
  return {
    terrain: 'none',
    attackerHazards: [],
    defenderHazards: [],
    attackerScreens: [],
    defenderScreens: [],
    ...(field ?? {}),
  };
}

function applyStatDeltaMapWithAbilities(params: {
  arena: ArenaState;
  targetSide: 'attacker' | 'defender';
  targetPokemon?: PokemonInstance;
  sourcePokemon?: PokemonInstance;
  changes: Partial<StatModifiers>;
  isSelfInflicted: boolean;
  logs: string[];
}): ArenaState {
  let nextArena = params.arena;
  const sourceSide: 'attacker' | 'defender' =
    params.targetSide === 'attacker' ? 'defender' : 'attacker';

  const applySingle = (
    side: 'attacker' | 'defender',
    stat: keyof StatModifiers,
    delta: number,
  ) => {
    const modKey =
      side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
    const chanKey =
      side === 'attacker'
        ? 'attackerModifierChannels'
        : 'defenderModifierChannels';
    const prevMods = { ...(nextArena[modKey] ?? {}) };
    const res = applyNonStackingStatChange(
      nextArena[chanKey],
      stat,
      delta,
      prevMods[stat] ?? 0,
    );
    prevMods[stat] = res.netValue;
    nextArena = {
      ...nextArena,
      [modKey]: prevMods,
      [chanKey]: res.next,
    };
  };

  for (const [statKey, rawDelta] of Object.entries(params.changes) as Array<
    [keyof StatModifiers, number | undefined]
  >) {
    const delta = rawDelta ?? 0;
    if (!delta) continue;
    if (params.targetPokemon) {
      const piped = resolveStatChangeWithAbilities({
        target: params.targetPokemon,
        source: params.sourcePokemon,
        stat: statKey,
        delta,
        isSelfInflicted: params.isSelfInflicted,
      });
      if (piped.reasonIt) {
        params.logs.push(piped.reasonIt);
      }
      if (piped.reflectedToSource) {
        applySingle(
          sourceSide,
          piped.reflectedToSource.stat,
          piped.reflectedToSource.delta,
        );
      }
      if (!piped.blocked && piped.effectiveDelta !== 0) {
        applySingle(params.targetSide, statKey, piped.effectiveDelta);
      }
    } else {
      applySingle(params.targetSide, statKey, delta);
    }
  }

  return nextArena;
}

function clearNegativeModifiers(
  arena: ArenaState,
  side: 'attacker' | 'defender',
  clearedChannels: Array<keyof StatModifiers>,
): ArenaState {
  if (clearedChannels.length === 0) return arena;
  const modKey =
    side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const chanKey =
    side === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';
  const nextMods: StatModifiers = { ...(arena[modKey] ?? {}) };
  const nextChannels: DetailedStatModifiers = { ...(arena[chanKey] ?? {}) };
  for (const ch of clearedChannels) {
    const prevChan = nextChannels[ch];
    if (prevChan) {
      nextChannels[ch] = {
        ...prevChan,
        debuff: 0,
      };
      nextMods[ch] = prevChan.buff;
    } else if ((nextMods[ch] ?? 0) < 0) {
      nextMods[ch] = 0;
    }
  }
  return {
    ...arena,
    [modKey]: nextMods,
    [chanKey]: nextChannels,
  };
}

export interface ApplyEntryAbilityOptions {
  isTargetImmuneToIntimidate?: boolean;
  defenderAbilityIds?: string[];
  actorPokemon?: PokemonInstance;
  opponentPokemon?: PokemonInstance;
  opponentSpecies?: PokemonSpecies;
  speciesMap?: Record<string, PokemonSpecies>;
  opponentPokemonsByRef?: Record<string, PokemonInstance>;
  targetAbilityIdsByRef?: Record<string, string[]>;
  immuneTargetRefIds?: string[];
}

export function applyEntryAbilityPromptInArena(params: {
  arena: ArenaState;
  weather: WeatherId;
  promptId: string;
  options?: ApplyEntryAbilityOptions;
  now?: number;
}): {
  applied: boolean;
  prompt: PendingEntryAbilityPrompt | null;
  nextArena: ArenaState;
  nextWeather: WeatherId;
  updatedActorPokemon?: PokemonInstance;
  updatedOpponentPokemon?: PokemonInstance;
  affectedTargetRefIds?: string[];
  immuneTargetRefIds?: string[];
  logEntry?: CombatLogEntry;
} {
  const now = params.now ?? Date.now();
  const arena = normalizeArenaState(params.arena);
  const queue = normalizePendingEntryAbilities(arena.pendingEntryAbilities);
  const prompt = queue.find((p) => p.id === params.promptId) ?? null;
  if (!prompt) {
    return {
      applied: false,
      prompt: null,
      nextArena: arena,
      nextWeather: params.weather,
    };
  }

  const nextQueue = queue.filter((p) => p.id !== params.promptId);
  let nextWeather: WeatherId = params.weather;
  let nextArena: ArenaState = {
    ...arena,
    pendingEntryAbilities: nextQueue,
  };
  let updatedActorPokemon = params.options?.actorPokemon;
  const promptTargetRef =
    prompt.targetRefId ?? normalizeStringIdArray(prompt.targetRefIds)[0];
  let updatedOpponentPokemon =
    params.options?.opponentPokemon ??
    (promptTargetRef
      ? params.options?.opponentPokemonsByRef?.[promptTargetRef]
      : undefined);

  const sides = resolveBattleSides(arena);
  const actorSide: 'attacker' | 'defender' =
    prompt.combatantRefId === arena.attackerId ||
    sides.allySideIds.includes(prompt.combatantRefId)
      ? 'attacker'
      : prompt.combatantRefId === arena.defenderId ||
          sides.foeSideIds.includes(prompt.combatantRefId)
        ? 'defender'
        : prompt.side === 'attacker' || prompt.side === 'player'
          ? 'attacker'
          : 'defender';
  const targetSide: 'attacker' | 'defender' =
    actorSide === 'attacker' ? 'defender' : 'attacker';
  const actorModKey =
    actorSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const targetModKey =
    targetSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const actorChanKey =
    actorSide === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';
  const targetChanKey =
    targetSide === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';

  const resolved = resolveEntryAbilityApplication(prompt, {
    opponent: updatedOpponentPokemon,
    opponentModifiers: arena[targetModKey],
  });

  let affectedTargetRefIds: string[] | undefined;
  let immuneTargetRefIds: string[] | undefined;
  const extraLogs: string[] = [];
  let logText = `✨ ${prompt.pokemonName} (${prompt.abilityNameIt}): ${resolved.logText || prompt.summaryIt || 'abilità d’ingresso applicata.'}`;

  if (
    (prompt.effectKind === 'weather' || prompt.effectKind === 'orichalcum-pulse') &&
    resolved.weather
  ) {
    nextWeather = resolved.weather;
    const roundsTxt = resolved.weatherRounds ? ` (${resolved.weatherRounds} round)` : '';
    logText = `🌦️ ${prompt.pokemonName} (${prompt.abilityNameIt}): meteo impostato su ${resolved.weather}${roundsTxt}.`;
    if (nextWeather === 'hail') {
      if (updatedActorPokemon && shouldRestoreIceFace(updatedActorPokemon, nextWeather)) {
        updatedActorPokemon = { ...updatedActorPokemon, iceFaceBroken: false };
      }
      if (updatedOpponentPokemon && shouldRestoreIceFace(updatedOpponentPokemon, nextWeather)) {
        updatedOpponentPokemon = { ...updatedOpponentPokemon, iceFaceBroken: false };
      }
    }
  } else if (
    (prompt.effectKind === 'terrain' || prompt.effectKind === 'hadron-engine') &&
    resolved.terrain
  ) {
    const prevField = ensureBattlefield(arena.battlefield);
    nextArena = {
      ...nextArena,
      battlefield: {
        ...prevField,
        terrain: resolved.terrain,
      },
    };
    const roundsTxt = resolved.terrainRounds ? ` (${resolved.terrainRounds} round)` : '';
    logText = `🌿 ${prompt.pokemonName} (${prompt.abilityNameIt}): campo impostato su ${resolved.terrain}${roundsTxt}.`;
  } else if (prompt.effectKind === 'intimidate') {
    const multiTargets = normalizeStringIdArray(prompt.targetRefIds);
    if (multiTargets.length >= 2) {
      const affected: string[] = [];
      const immune: string[] = [];
      const inverted: string[] = [];
      const reflected: string[] = [];
      const outcomeDetails: string[] = [];
      const immuneSet = new Set(params.options?.immuneTargetRefIds ?? []);
      const labelFor = (refId: string) =>
        params.options?.opponentPokemonsByRef?.[refId]?.nickname ?? refId;

      for (const refId of multiTargets) {
        const oppMon = params.options?.opponentPokemonsByRef?.[refId];
        const abilityIds =
          params.options?.targetAbilityIdsByRef?.[refId] ??
          (oppMon ? [getEffectiveAbilityId(oppMon)] : []);
        const autoImmune =
          abilityIds.length > 0 &&
          abilityIds.every((id) => isImmuneToIntimidate(id));
        if (immuneSet.has(refId) || autoImmune) {
          immune.push(refId);
          outcomeDetails.push(`${labelFor(refId)}: immune`);
          continue;
        }
        const evalTarget =
          oppMon ?? (abilityIds[0] ? { abilityId: abilityIds[0] } : undefined);
        if (evalTarget) {
          const piped = resolveStatChangeWithAbilities({
            target: evalTarget,
            source: updatedActorPokemon,
            stat: 'strength',
            delta: -1,
            isSelfInflicted: false,
          });
          if (piped.reflectedToSource) {
            immune.push(refId);
            reflected.push(refId);
            nextArena = applyStatDeltaMapWithAbilities({
              arena: nextArena,
              targetSide: actorSide,
              targetPokemon: updatedActorPokemon,
              sourcePokemon: oppMon,
              changes: {
                [piped.reflectedToSource.stat]: piped.reflectedToSource.delta,
              },
              isSelfInflicted: false,
              logs: extraLogs,
            });
            outcomeDetails.push(`${labelFor(refId)}: riflesso (Blindospecchio)`);
            continue;
          }
          if (piped.blocked || piped.effectiveDelta === 0) {
            immune.push(refId);
            outcomeDetails.push(
              `${labelFor(refId)}: bloccato${piped.reasonIt ? ` (${piped.reasonIt})` : ''}`,
            );
            continue;
          }
          if (piped.inverted || piped.effectiveDelta > 0) {
            affected.push(refId);
            inverted.push(refId);
            nextArena = applyStatDeltaMapWithAbilities({
              arena: nextArena,
              targetSide,
              targetPokemon: undefined,
              changes: { strength: piped.effectiveDelta },
              isSelfInflicted: false,
              logs: extraLogs,
            });
            outcomeDetails.push(
              `${labelFor(refId)}: +${piped.effectiveDelta} Forza (Inversione)`,
            );
            continue;
          }
          const effAb = getEffectiveAbilityId(evalTarget);
          if (effAb === 'agonismo' || effAb === 'defiant') {
            affected.push(refId);
            inverted.push(refId);
            nextArena = applyStatDeltaMapWithAbilities({
              arena: nextArena,
              targetSide,
              targetPokemon: undefined,
              changes: { strength: -1 },
              isSelfInflicted: false,
              logs: extraLogs,
            });
            nextArena = applyStatDeltaMapWithAbilities({
              arena: nextArena,
              targetSide,
              targetPokemon: undefined,
              changes: { strength: 2 },
              isSelfInflicted: true,
              logs: extraLogs,
            });
            outcomeDetails.push(`${labelFor(refId)}: -1 Forza -> Agonismo (+2 Forza)`);
            continue;
          }
          if (effAb === 'tenacia' || effAb === 'competitive') {
            affected.push(refId);
            inverted.push(refId);
            nextArena = applyStatDeltaMapWithAbilities({
              arena: nextArena,
              targetSide,
              targetPokemon: undefined,
              changes: { strength: -1 },
              isSelfInflicted: false,
              logs: extraLogs,
            });
            nextArena = applyStatDeltaMapWithAbilities({
              arena: nextArena,
              targetSide,
              targetPokemon: undefined,
              changes: { special: 2 },
              isSelfInflicted: true,
              logs: extraLogs,
            });
            outcomeDetails.push(`${labelFor(refId)}: -1 Forza -> Tenacia (+2 Speciale)`);
            continue;
          }
        }
        affected.push(refId);
        outcomeDetails.push(`${labelFor(refId)}: -1 Forza`);
      }

      affectedTargetRefIds = affected;
      immuneTargetRefIds = immune;

      const standardAffected = affected.filter((id) => !inverted.includes(id));
      if (standardAffected.length > 0 && resolved.opponentStatChanges) {
        nextArena = applyStatDeltaMapWithAbilities({
          arena: nextArena,
          targetSide,
          targetPokemon: undefined,
          sourcePokemon: updatedActorPokemon,
          changes: resolved.opponentStatChanges,
          isSelfInflicted: false,
          logs: extraLogs,
        });
      }

      if (affected.length === 0 && reflected.length === 0) {
        logText = `🛡️ ${prompt.pokemonName} (${prompt.abilityNameIt}): tutti i bersagli sono immuni a Prepotenza (${immune.map(labelFor).join(', ')}).`;
      } else {
        const nextStr = nextArena[targetModKey]?.strength ?? 0;
        logText = `😠 ${prompt.pokemonName} (${prompt.abilityNameIt}): ${outcomeDetails.join(' • ')} (tot. lato ${nextStr}).`;
      }
    } else {
      const opponentAbilities =
        params.options?.defenderAbilityIds ??
        (updatedOpponentPokemon ? [getEffectiveAbilityId(updatedOpponentPokemon)] : []);
      const autoImmune =
        opponentAbilities.length > 0 &&
        opponentAbilities.every((id) => isImmuneToIntimidate(id));
      const isImmune = Boolean(params.options?.isTargetImmuneToIntimidate) || autoImmune;

      if (isImmune) {
        logText = `🛡️ ${prompt.pokemonName} (${prompt.abilityNameIt}): l'avversario è immune a Prepotenza.`;
      } else if (resolved.opponentStatChanges) {
        const evalTarget =
          updatedOpponentPokemon ??
          (opponentAbilities[0] ? { abilityId: opponentAbilities[0] } : undefined);
        const piped = evalTarget
          ? resolveStatChangeWithAbilities({
              target: evalTarget,
              source: updatedActorPokemon,
              stat: 'strength',
              delta: -1,
              isSelfInflicted: false,
            })
          : null;

        nextArena = applyStatDeltaMapWithAbilities({
          arena: nextArena,
          targetSide,
          targetPokemon: updatedOpponentPokemon,
          sourcePokemon: updatedActorPokemon,
          changes: resolved.opponentStatChanges,
          isSelfInflicted: false,
          logs: extraLogs,
        });
        const nextStr = nextArena[targetModKey]?.strength ?? 0;
        const sideLabel = targetSide === 'attacker' ? 'Attaccante' : 'Difensore';
        if (piped?.reflectedToSource) {
          logText = `🛡️ ${prompt.pokemonName} (${prompt.abilityNameIt}): riduzione riflessa da Blindospecchio!`;
        } else if (piped?.blocked) {
          logText = `🛡️ ${prompt.pokemonName} (${prompt.abilityNameIt}): riduzione bloccata (${piped.reasonIt ?? 'abilità difensiva'}).`;
        } else if (piped?.inverted) {
          logText = `😠 ${prompt.pokemonName} (${prompt.abilityNameIt}): +${piped.effectiveDelta} Forza (Inversione) al lato ${sideLabel} (tot. ${nextStr}).`;
        } else {
          logText = `😠 ${prompt.pokemonName} (${prompt.abilityNameIt}): -1 Forza al lato ${sideLabel} (tot. ${nextStr}).`;
        }
      }
    }
  } else if (
    prompt.effectKind === 'download' ||
    prompt.effectKind === 'intrepid-sword' ||
    prompt.effectKind === 'dauntless-shield'
  ) {
    if (resolved.selfStatChanges) {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: actorSide,
        targetPokemon: updatedActorPokemon,
        changes: resolved.selfStatChanges,
        isSelfInflicted: true,
        logs: extraLogs,
      });
    }
  } else if (prompt.effectKind === 'pressure') {
    if (updatedOpponentPokemon && (resolved.opponentWillLoss ?? 0) > 0) {
      const loss = resolved.opponentWillLoss ?? 0;
      updatedOpponentPokemon = {
        ...updatedOpponentPokemon,
        currentWill: Math.max(0, updatedOpponentPokemon.currentWill - loss),
      };
      logText = `👁️ ${prompt.pokemonName} (${prompt.abilityNameIt}): ${updatedOpponentPokemon.nickname} perde ${loss} Volontà.`;
    }
  } else if (prompt.effectKind === 'frisk') {
    const itemId = resolved.revealedItemId ?? updatedOpponentPokemon?.heldItem;
    logText = itemId
      ? `🔍 ${prompt.pokemonName} (${prompt.abilityNameIt}): rivela lo strumento tenuto "${itemId}"!`
      : `🔍 ${prompt.pokemonName} (${prompt.abilityNameIt}): l'avversario non tiene alcuno strumento.`;
  } else if (prompt.effectKind === 'trace') {
    if (updatedActorPokemon && resolved.setVolatileAbilityId) {
      updatedActorPokemon = {
        ...updatedActorPokemon,
        volatileAbilityId: resolved.setVolatileAbilityId,
      };
      logText = `🪞 ${prompt.pokemonName} (${prompt.abilityNameIt}): copia "${resolved.setVolatileAbilityId}" (abilità volatile).`;
    }
  } else if (prompt.effectKind === 'imposter') {
    const opp = updatedOpponentPokemon;
    const oppSpecies =
      params.options?.opponentSpecies ??
      (opp && params.options?.speciesMap
        ? params.options.speciesMap[opp.speciesId]
        : undefined);
    const copiedTargetChannels = cloneModifierChannels(arena[targetChanKey]);

    if (updatedActorPokemon && opp && oppSpecies) {
      const tr = applyTransformToPokemon({
        actor: updatedActorPokemon,
        target: opp,
        targetSpecies: oppSpecies,
        targetModifiers: arena[targetModKey],
      });
      if (tr.ok) {
        updatedActorPokemon = tr.updatedActor;
        nextArena = {
          ...nextArena,
          ...(tr.copiedModifiers
            ? { [actorModKey]: { ...tr.copiedModifiers } }
            : {}),
          [actorChanKey]: copiedTargetChannels,
        };
      }
      logText = `🧬 ${prompt.pokemonName} (${prompt.abilityNameIt}): ${tr.noteIt}`;
    } else if (updatedActorPokemon && opp && !updatedActorPokemon.transformedState) {
      if ((opp.substituteHp ?? 0) > 0) {
        logText = `🧬 ${prompt.pokemonName} (${prompt.abilityNameIt}): Trasformazione fallisce: ${opp.nickname} è protetto da un Sostituto.`;
      } else if (opp.transformedState) {
        logText = `🧬 ${prompt.pokemonName} (${prompt.abilityNameIt}): Trasformazione fallisce: ${opp.nickname} è già trasformato.`;
      } else {
        const copiedAbilityId = getEffectiveAbilityId(opp) || undefined;
        const fallbackSnapshot: PokemonTransformSnapshot = {
          copiedSpeciesId: opp.speciesId,
          copiedName: opp.nickname || opp.speciesId,
          copiedTypes: opp.teraType ? [opp.teraType] : [],
          ...(copiedAbilityId ? { copiedAbilityId } : {}),
          originalSpeciesId: updatedActorPokemon.speciesId,
          originalAbilityId: updatedActorPokemon.abilityId,
          originalMoves: [...updatedActorPokemon.knownMoveIds],
          originalAttributes: { ...updatedActorPokemon.attributes },
        };
        const snapshotAttrs =
          resolved.transformSnapshot?.attributes ?? opp.attributes;
        const snapshotMoves =
          resolved.transformSnapshot?.knownMoveIds ?? opp.knownMoveIds;
        const nextVolatileAbility =
          resolved.transformSnapshot?.volatileAbilityId ?? copiedAbilityId;
        updatedActorPokemon = {
          ...updatedActorPokemon,
          speciesId: opp.speciesId,
          attributes: {
            ...snapshotAttrs,
            vitality: updatedActorPokemon.attributes.vitality,
          },
          knownMoveIds: [...snapshotMoves],
          ...(nextVolatileAbility
            ? { volatileAbilityId: nextVolatileAbility }
            : {}),
          transformedState: fallbackSnapshot,
        };
        nextArena = {
          ...nextArena,
          [actorModKey]: {
            ...(resolved.transformSnapshot?.modifiers ?? arena[targetModKey] ?? {}),
          },
          [actorChanKey]: copiedTargetChannels,
        };
        logText = `🧬 ${prompt.pokemonName} (${prompt.abilityNameIt}): si trasforma in ${fallbackSnapshot.copiedName} copiando statistiche, mosse e modificatori dell'avversario!`;
      }
    }
  }

  // Restore Ice Face if entering into hail/snow
  if (
    nextWeather === 'hail' &&
    updatedActorPokemon &&
    shouldRestoreIceFace(updatedActorPokemon, nextWeather)
  ) {
    updatedActorPokemon = { ...updatedActorPokemon, iceFaceBroken: false };
    extraLogs.push(`❄️ ${updatedActorPokemon.nickname}: Gelofaccia ripristinata dalla neve!`);
  }

  if (extraLogs.length > 0) {
    logText = `${logText} (${extraLogs.join(' • ')})`;
  }

  const logEntry = makeLocalLogEntry(nextArena.round, 'status', logText, now);
  nextArena = {
    ...nextArena,
    combatLog: [logEntry, ...(nextArena.combatLog ?? [])].slice(0, 40),
  };

  return {
    applied: true,
    prompt,
    nextArena,
    nextWeather,
    updatedActorPokemon,
    updatedOpponentPokemon,
    ...(affectedTargetRefIds !== undefined ? { affectedTargetRefIds } : {}),
    ...(immuneTargetRefIds !== undefined ? { immuneTargetRefIds } : {}),
    logEntry,
  };
}

export interface CombatHitResolutionPayload {
  attackerPokemon?: PokemonInstance;
  defenderPokemon?: PokemonInstance;
  extraUpdatedPokemons?: PokemonInstance[];
  arenaPatch?: Partial<ArenaState>;
  clearPendingReaction?: boolean;
  logEntries?: CombatLogEntry[];
  weather?: WeatherId;
  // alpha-2.3.S Blocco D: estensioni atomiche opzionali (100% retrocompatibili)
  move?: MoveData;
  netDamage?: number;
  defenderHpBeforeHit?: number;
  defenderMaxHp?: number;
  attackerMaxHp?: number;
  attackerSpecies?: PokemonSpecies;
  defenderSpecies?: PokemonSpecies;
  defenseMode?: DefenseRuleMode;
  damageResult?: Partial<
    Pick<
      DamageRollResult,
      | 'knockOffDefenderItem'
      | 'setDisguiseBroken'
      | 'setIceFaceBroken'
      | 'popDefenderAirBalloon'
      | 'consumeDefenderWeaknessPolicy'
      | 'defenderStatBoosts'
      | 'triggerDefenderPivot'
    >
  >;
  postMoveEffects?: Partial<PostMoveEffectsResult>;
  attackerStatChanges?: Partial<StatModifiers>;
  defenderStatChanges?: Partial<StatModifiers>;
  attackerSide?: 'attacker' | 'defender';
  itemsMap?: Record<string, ItemData>;
}

/**
 * Shared pure resolver for atomic combat hit resolution (local `useGameStore`
 * and live `roomHelpers.applyCombatHitResolutionInRoomDoc`).
 */
export function resolveCombatHitResolutionState(params: {
  arena: ArenaState;
  weather: WeatherId;
  payload: CombatHitResolutionPayload;
  now?: number;
}): {
  attackerPokemon?: PokemonInstance;
  defenderPokemon?: PokemonInstance;
  nextArena: ArenaState;
  nextWeather: WeatherId;
  defenderEmergencyPivotPokemonId?: string;
} {
  const now = params.now ?? Date.now();
  const payload = params.payload;
  const attackerSide: 'attacker' | 'defender' =
    payload.attackerSide ?? 'attacker';
  const defenderSide: 'attacker' | 'defender' =
    attackerSide === 'attacker' ? 'defender' : 'attacker';

  let attacker = payload.attackerPokemon
    ? { ...payload.attackerPokemon }
    : undefined;
  let defender = payload.defenderPokemon
    ? { ...payload.defenderPokemon }
    : undefined;
  let nextWeather: WeatherId = payload.weather ?? params.weather;

  const patch = payload.arenaPatch ?? {};
  let nextArena = normalizeArenaState({
    ...params.arena,
    ...patch,
    ...(payload.clearPendingReaction !== false
      ? { pendingReaction: null, pendingReactions: [] }
      : {}),
  });

  const autoNotes: string[] = [];
  const dmg = payload.damageResult;
  const post = payload.postMoveEffects;
  const netDamage = Math.max(0, payload.netDamage ?? 0);

  // 1. Accendilotta (Stance Change) pre-mossa
  if (attacker && payload.move) {
    const stance = resolveStanceChangeBeforeMove(attacker, payload.move);
    if (stance.changed) {
      attacker = {
        ...attacker,
        bladeFormeActive: stance.nextBladeFormeActive,
      };
      if (stance.logText) autoNotes.push(stance.logText);
    }
  }

  // 2. Scudi reattivi, terreno/meteo da colpo subito & boost difensivi
  if (defender) {
    if (dmg?.setDisguiseBroken) {
      defender = { ...defender, disguiseBroken: true };
    }
    if (dmg?.setIceFaceBroken) {
      defender = { ...defender, iceFaceBroken: true };
    }
    const defAb = getEffectiveAbilityId(defender);
    if (dmg && netDamage > 0 && defAb === 'spargisemi') {
      const bf = ensureBattlefield(nextArena.battlefield);
      if (bf.terrain !== 'grassy') {
        nextArena = {
          ...nextArena,
          battlefield: { ...bf, terrain: 'grassy', terrainRoundsLeft: 4 },
        };
        autoNotes.push(`🌿 ${defender.nickname} (Spargisemi): attiva Campo Erboso (4R)!`);
      }
    }
    if (dmg && netDamage > 0 && defAb === 'sputasabbia') {
      if (nextWeather !== 'sandstorm') {
        nextWeather = 'sandstorm';
        const bf = ensureBattlefield(nextArena.battlefield);
        nextArena = {
          ...nextArena,
          battlefield: { ...bf, weatherRoundsLeft: 5 },
        };
        autoNotes.push(`🏜️ ${defender.nickname} (Sputasabbia): attiva Tempesta di Sabbia (5R)!`);
      }
    }
    if (dmg?.defenderStatBoosts) {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: defenderSide,
        targetPokemon: defender,
        sourcePokemon: attacker,
        changes: dmg.defenderStatBoosts,
        isSelfInflicted: true,
        logs: autoNotes,
      });
    }
  }

  // Restore Ice Face if weather became hail/snow
  if (nextWeather === 'hail') {
    if (defender && shouldRestoreIceFace(defender, nextWeather)) {
      defender = { ...defender, iceFaceBroken: false };
      autoNotes.push(`❄️ ${defender.nickname}: Gelofaccia ripristinata!`);
    }
    if (attacker && shouldRestoreIceFace(attacker, nextWeather)) {
      attacker = { ...attacker, iceFaceBroken: false };
      autoNotes.push(`❄️ ${attacker.nickname}: Gelofaccia ripristinata!`);
    }
  }

  // 3. Tracciamento ultimo danno del Round (Contrattacco / Specchiovelo / Metalscoppio / Vendetta / Valanga)
  if (
    defender &&
    netDamage > 0 &&
    payload.move &&
    (payload.move.category === 'Physical' || payload.move.category === 'Special')
  ) {
    defender = {
      ...defender,
      lastDamageTakenThisRound: {
        amount: netDamage,
        category: payload.move.category.toLowerCase() as 'physical' | 'special',
        attackerId: attacker?.instanceId,
      },
    };
  }

  // 4. Privazione & Strumenti Tenuti Reattivi sul difensore
  if (defender) {
    if (
      dmg?.knockOffDefenderItem &&
      defender.heldItem &&
      !defender.itemKnockedOff &&
      !defender.itemConsumedInBattle &&
      isItemRemovableByKnockOff(defender.heldItem, payload.itemsMap)
    ) {
      defender = { ...defender, itemKnockedOff: true };
      autoNotes.push(
        `🥊 Privazione: ${defender.heldItem} di ${defender.nickname} è reso inattivo fino a fine lotta!`,
      );
    }
    if (
      dmg?.popDefenderAirBalloon &&
      !defender.itemKnockedOff &&
      !defender.itemConsumedInBattle &&
      isAirBalloonActive(defender, payload.itemsMap)
    ) {
      const nextDef: PokemonInstance = {
        ...defender,
        itemConsumedInBattle: true,
      };
      delete nextDef.heldItem;
      defender = nextDef;
      autoNotes.push(`🎈 Palloncino di ${defender.nickname} scoppia!`);
    }
    if (
      dmg?.consumeDefenderWeaknessPolicy &&
      defender.heldItem &&
      !defender.itemKnockedOff &&
      !defender.itemConsumedInBattle
    ) {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: defenderSide,
        targetPokemon: defender,
        changes: { strength: 2, special: 2 },
        isSelfInflicted: true,
        logs: autoNotes,
      });
      const nextDef: PokemonInstance = {
        ...defender,
        itemConsumedInBattle: true,
      };
      delete nextDef.heldItem;
      defender = nextDef;
      autoNotes.push(
        `🛡️ Vulneropolizza di ${defender.nickname}: +2 Forza, +2 Speciale (strumento consumato)!`,
      );
    }
  }

  // Valutazione preventiva Sostituto PRIMA di applicare debuff/effetti secondari al difensore
  const bypassSub = payload.move
    ? doesMoveBypassSubstitute(payload.move, attacker)
    : false;
  const defenderProtectedBySub = Boolean(
    defender && (defender.substituteHp ?? 0) > 0 && !bypassSub,
  );
  const hasNegativeStatChanges = (changes?: Partial<StatModifiers>): boolean =>
    Boolean(
      changes &&
        Object.values(changes).some((v) => typeof v === 'number' && v < 0),
    );
  let subBlockLogged = false;

  // 5. Pipeline Modificatori Statistici (Inversione / Immunità / Blindospecchio)
  if (payload.attackerStatChanges) {
    nextArena = applyStatDeltaMapWithAbilities({
      arena: nextArena,
      targetSide: attackerSide,
      targetPokemon: attacker,
      sourcePokemon: defender,
      changes: payload.attackerStatChanges,
      isSelfInflicted: true,
      logs: autoNotes,
    });
  }
  if (post?.attackerStatChanges) {
    nextArena = applyStatDeltaMapWithAbilities({
      arena: nextArena,
      targetSide: attackerSide,
      targetPokemon: attacker,
      sourcePokemon: defender,
      changes: post.attackerStatChanges,
      isSelfInflicted: true,
      logs: autoNotes,
    });
  }
  if (payload.defenderStatChanges) {
    if (
      defenderProtectedBySub &&
      (Boolean(post?.blockedBySubstitute) ||
        hasNegativeStatChanges(payload.defenderStatChanges))
    ) {
      if (defender && !subBlockLogged) {
        autoNotes.push(
          `🪆 Il Sostituto di ${defender.nickname} blocca gli effetti diretti della mossa!`,
        );
        subBlockLogged = true;
      }
    } else {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: defenderSide,
        targetPokemon: defender,
        sourcePokemon: attacker,
        changes: payload.defenderStatChanges,
        isSelfInflicted: false,
        logs: autoNotes,
      });
    }
  }
  if (post?.defenderStatBoosts) {
    if (
      defenderProtectedBySub &&
      (Boolean(post.blockedBySubstitute) ||
        hasNegativeStatChanges(post.defenderStatBoosts))
    ) {
      if (defender && !subBlockLogged) {
        autoNotes.push(
          `🪆 Il Sostituto di ${defender.nickname} blocca gli effetti diretti della mossa!`,
        );
        subBlockLogged = true;
      }
    } else {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: defenderSide,
        targetPokemon: defender,
        sourcePokemon: attacker,
        changes: post.defenderStatBoosts,
        isSelfInflicted: false,
        logs: autoNotes,
      });
    }
  }

  // 6. Pulizia & Effetti di Campo Post-Mossa
  if (post) {
    let bf = ensureBattlefield(nextArena.battlefield);
    let bfDirty = false;
    if (post.clearAttackerHazards) {
      const hzKey =
        attackerSide === 'attacker' ? 'attackerHazards' : 'defenderHazards';
      bf = { ...bf, [hzKey]: [] };
      bfDirty = true;
    }
    if (post.clearAllHazards) {
      bf = { ...bf, attackerHazards: [], defenderHazards: [] };
      bfDirty = true;
    }
    if (post.clearAllScreens) {
      bf = { ...bf, attackerScreens: [], defenderScreens: [] };
      bfDirty = true;
    }
    if (post.setAttackerTailwindRounds && post.setAttackerTailwindRounds > 0) {
      const twKey =
        attackerSide === 'attacker'
          ? 'attackerTailwindRounds'
          : 'defenderTailwindRounds';
      bf = { ...bf, [twKey]: post.setAttackerTailwindRounds };
      bfDirty = true;
      if (attacker && getEffectiveAbilityId(attacker) === 'vento-propizio') {
        nextArena = applyStatDeltaMapWithAbilities({
          arena: nextArena,
          targetSide: attackerSide,
          targetPokemon: attacker,
          changes: { strength: 1 },
          isSelfInflicted: true,
          logs: autoNotes,
        });
        autoNotes.push(`💨 ${attacker.nickname} (Vento Propizio): +1 Forza!`);
      }
    }
    if (bfDirty) {
      nextArena = { ...nextArena, battlefield: bf };
    }

    if (post.resetAllStatModifiers) {
      nextArena = {
        ...nextArena,
        attackerModifiers: {},
        attackerModifierChannels: {},
        defenderModifiers: {},
        defenderModifierChannels: {},
      };
    } else if (post.resetDefenderStatModifiers && !defenderProtectedBySub) {
      const modKey =
        defenderSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
      const chanKey =
        defenderSide === 'attacker'
          ? 'attackerModifierChannels'
          : 'defenderModifierChannels';
      nextArena = { ...nextArena, [modKey]: {}, [chanKey]: {} };
    }

    if (attacker) {
      if (post.clearAttackerTrapped) {
        attacker = { ...attacker, trappedRounds: 0 };
      }
      if (post.clearAttackerLeechSeed) {
        attacker = { ...attacker, isSeeded: false };
      }
      if (post.attackerSelfHpCost && post.attackerSelfHpCost > 0) {
        attacker = {
          ...attacker,
          currentHp: Math.max(0, attacker.currentHp - post.attackerSelfHpCost),
        };
      }
    }
    if (defender) {
      const blockedBySub =
        defenderProtectedBySub &&
        Boolean(
          post.blockedBySubstitute ||
            post.applyLeechSeedToDefender ||
            post.applyCurseToDefender,
        );
      if (blockedBySub) {
        if (!subBlockLogged) {
          autoNotes.push(
            `🪆 Il Sostituto di ${defender.nickname} blocca gli effetti diretti della mossa!`,
          );
          subBlockLogged = true;
        }
      } else {
        if (post.applyLeechSeedToDefender) {
          defender = { ...defender, isSeeded: true };
        }
        if (post.applyCurseToDefender) {
          defender = { ...defender, isCursed: true };
        }
      }
    }

    // v3.0.0 Blocco 3.0-A: Sostituto, Ultimocanto, Trasformazione
    if (post.createsSubstitute && attacker) {
      const subRes = createSubstituteForPokemon(attacker, payload.attackerMaxHp);
      attacker = subRes.updatedPokemon;
      autoNotes.push(`🪆 ${subRes.noteIt}`);
    }
    if (post.triggersPerishSong) {
      if (attacker && attacker.currentHp > 0) {
        const psA = applyPerishSongToCombatant(attacker, attacker);
        attacker = psA.updatedPokemon;
        autoNotes.push(psA.noteIt);
      }
      if (defender && defender.currentHp > 0) {
        const psD = applyPerishSongToCombatant(defender, attacker);
        defender = psD.updatedPokemon;
        autoNotes.push(psD.noteIt);
      }
    }
    if (post.triggersTransform && attacker && defender) {
      const atkModKeyT =
        attackerSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
      const defModKeyT =
        defenderSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
      const atkChanKeyT =
        attackerSide === 'attacker'
          ? 'attackerModifierChannels'
          : 'defenderModifierChannels';
      const defChanKeyT =
        defenderSide === 'attacker'
          ? 'attackerModifierChannels'
          : 'defenderModifierChannels';
      const copiedDefChannels = cloneModifierChannels(nextArena[defChanKeyT]);
      if (payload.defenderSpecies) {
        const trRes = applyTransformToPokemon({
          actor: attacker,
          target: defender,
          targetSpecies: payload.defenderSpecies,
          targetModifiers: nextArena[defModKeyT],
        });
        if (trRes.ok) {
          attacker = trRes.updatedActor;
          nextArena = {
            ...nextArena,
            ...(trRes.copiedModifiers
              ? { [atkModKeyT]: { ...trRes.copiedModifiers } }
              : {}),
            [atkChanKeyT]: copiedDefChannels,
          };
        }
        autoNotes.push(`🧬 ${trRes.noteIt}`);
      } else if (
        !attacker.transformedState &&
        !defender.transformedState &&
        (defender.substituteHp ?? 0) <= 0
      ) {
        const copiedAbilityId = getEffectiveAbilityId(defender) || undefined;
        const fallbackSnapshot: PokemonTransformSnapshot = {
          copiedSpeciesId: defender.speciesId,
          copiedName: defender.nickname || defender.speciesId,
          copiedTypes: defender.teraType ? [defender.teraType] : [],
          ...(copiedAbilityId ? { copiedAbilityId } : {}),
          originalSpeciesId: attacker.speciesId,
          originalAbilityId: attacker.abilityId,
          originalMoves: [...attacker.knownMoveIds],
          originalAttributes: { ...attacker.attributes },
        };
        attacker = {
          ...attacker,
          speciesId: defender.speciesId,
          knownMoveIds: [...defender.knownMoveIds],
          attributes: {
            ...defender.attributes,
            vitality: attacker.attributes.vitality,
          },
          ...(copiedAbilityId ? { volatileAbilityId: copiedAbilityId } : {}),
          transformedState: fallbackSnapshot,
        };
        nextArena = {
          ...nextArena,
          [atkModKeyT]: { ...(nextArena[defModKeyT] ?? {}) },
          [atkChanKeyT]: copiedDefChannels,
        };
        autoNotes.push(
          `🧬 ${attacker.nickname} si trasforma in ${fallbackSnapshot.copiedName}!`,
        );
      }
    }
  }

  // 7. Uscita d'Emergenza (Fuggifuggi / Passoindietro) PRIMA delle bacche curative
  let defenderEmergencyPivotPokemonId: string | undefined;
  if (defender && defender.currentHp > 0 && !defender.emergencyExitTriggered) {
    const resolvedDefenderMaxHp =
      payload.defenderMaxHp ??
      (payload.defenderSpecies
        ? calculateDerivedStats(
            defender,
            payload.defenderSpecies,
            payload.defenseMode ?? 'videogame',
          ).maxHp
        : undefined);
    const halfThreshold =
      resolvedDefenderMaxHp !== undefined
        ? Math.floor(resolvedDefenderMaxHp / 2)
        : undefined;
    const wasAlreadyAtOrBelowHalf =
      payload.defenderHpBeforeHit !== undefined &&
      halfThreshold !== undefined &&
      payload.defenderHpBeforeHit <= halfThreshold;
    const explicitPivot =
      Boolean(dmg?.triggerDefenderPivot) && !wasAlreadyAtOrBelowHalf;
    const evaluated =
      payload.defenderHpBeforeHit !== undefined &&
      resolvedDefenderMaxHp !== undefined
        ? checkEmergencyExitTrigger(
            defender,
            payload.defenderHpBeforeHit,
            defender.currentHp,
            resolvedDefenderMaxHp,
          )
        : { triggerDefenderPivot: false, logText: undefined };
    if (explicitPivot || evaluated.triggerDefenderPivot) {
      defender = { ...defender, emergencyExitTriggered: true };
      defenderEmergencyPivotPokemonId = defender.instanceId;
      if (evaluated.logText) autoNotes.push(evaluated.logText);
    }
  }

  // Trigger Erbachiara, Mentalerba e Bacche tenute su entrambi (post-modificatori/effetti/Uscita d'Emergenza!)
  const atkModKey =
    attackerSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const defModKey =
    defenderSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';

  if (attacker) {
    const wh = tryTriggerWhiteHerb(
      attacker,
      nextArena[atkModKey] ?? {},
      payload.itemsMap,
    );
    if (wh.triggered) {
      attacker = wh.updatedPokemon;
      nextArena = clearNegativeModifiers(
        nextArena,
        attackerSide,
        wh.clearedChannels,
      );
      if (wh.logText) autoNotes.push(wh.logText);
    }
    const mh = tryTriggerMentalHerb(attacker, payload.itemsMap);
    if (mh.triggered) {
      attacker = mh.updatedPokemon;
      if (mh.logText) autoNotes.push(mh.logText);
    }
    if (payload.attackerSpecies) {
      const br = tryTriggerHeldBerry(
        attacker,
        payload.attackerSpecies,
        payload.defenseMode ?? 'videogame',
        payload.itemsMap,
      );
      if (br.triggered) {
        attacker = br.updatedPokemon;
        if (br.logText) autoNotes.push(br.logText);
      }
    }
  }

  if (defender) {
    const wh = tryTriggerWhiteHerb(
      defender,
      nextArena[defModKey] ?? {},
      payload.itemsMap,
    );
    if (wh.triggered) {
      defender = wh.updatedPokemon;
      nextArena = clearNegativeModifiers(
        nextArena,
        defenderSide,
        wh.clearedChannels,
      );
      if (wh.logText) autoNotes.push(wh.logText);
    }
    const mh = tryTriggerMentalHerb(defender, payload.itemsMap);
    if (mh.triggered) {
      defender = mh.updatedPokemon;
      if (mh.logText) autoNotes.push(mh.logText);
    }
    if (payload.defenderSpecies) {
      const br = tryTriggerHeldBerry(
        defender,
        payload.defenderSpecies,
        payload.defenseMode ?? 'videogame',
        payload.itemsMap,
      );
      if (br.triggered) {
        defender = br.updatedPokemon;
        if (br.logText) autoNotes.push(br.logText);
      }
    }
  }

  const autoLogEntries: CombatLogEntry[] = autoNotes.map((msg) =>
    makeLocalLogEntry(nextArena.round, 'status', msg, now),
  );
  const incomingLogs = [
    ...(payload.logEntries ?? []),
    ...autoLogEntries,
  ];
  const nextCombatLog =
    incomingLogs.length > 0
      ? [...incomingLogs, ...(nextArena.combatLog ?? [])].slice(0, 40)
      : nextArena.combatLog;

  nextArena = {
    ...nextArena,
    combatLog: nextCombatLog,
  };

  return {
    attackerPokemon: attacker,
    defenderPokemon: defender,
    nextArena,
    nextWeather,
    ...(defenderEmergencyPivotPokemonId
      ? { defenderEmergencyPivotPokemonId }
      : {}),
  };
}

export function applyCombatHitResolutionInRoomDoc(
  roomDoc: RoomDocument,
  payload: CombatHitResolutionPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  nextWeather: WeatherId;
  defenderEmergencyPivotPokemonId?: string;
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const resolved = resolveCombatHitResolutionState({
    arena: normalizedDoc.arena,
    weather: normalizedDoc.weather,
    payload,
    now,
  });

  const updatedList: PokemonInstance[] = [
    ...(resolved.attackerPokemon ? [resolved.attackerPokemon] : []),
    ...(resolved.defenderPokemon ? [resolved.defenderPokemon] : []),
    ...(payload.extraUpdatedPokemons ?? []),
  ];
  const syncRes = syncPokemonsAcrossRoomDoc(
    normalizedDoc,
    updatedList,
    patchId,
    now,
  );

  const firestoreFields: Record<string, unknown> = stripUndefined({
    ...syncRes.firestoreFields,
    arena: resolved.nextArena,
    ...(payload.weather !== undefined || resolved.nextWeather !== normalizedDoc.weather
      ? { weather: resolved.nextWeather }
      : {}),
    updatedAt: now,
  });

  return {
    nextArena: resolved.nextArena,
    nextWeather: resolved.nextWeather,
    ...(resolved.defenderEmergencyPivotPokemonId
      ? { defenderEmergencyPivotPokemonId: resolved.defenderEmergencyPivotPokemonId }
      : {}),
    firestoreFields,
  };
}

export function applyEnqueueEntryAbilityPromptsInRoomDoc(
  roomDoc: RoomDocument,
  incoming: PendingEntryAbilityPrompt | readonly PendingEntryAbilityPrompt[],
  now: number = Date.now(),
): {
  nextQueue: PendingEntryAbilityPrompt[];
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const nextQueue = enqueueEntryAbilityPrompts(
    normalizedDoc.arena.pendingEntryAbilities,
    incoming,
  );
  return {
    nextQueue,
    firestoreFields: stripUndefined({
      'arena.pendingEntryAbilities': nextQueue,
      updatedAt: now,
    }),
  };
}

export function applyDismissEntryAbilityPromptInRoomDoc(
  roomDoc: RoomDocument,
  promptId: string,
  now: number = Date.now(),
): {
  nextQueue: PendingEntryAbilityPrompt[];
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const nextQueue = dismissEntryAbilityPromptInList(
    normalizedDoc.arena.pendingEntryAbilities,
    promptId,
  );
  return {
    nextQueue,
    firestoreFields: stripUndefined({
      'arena.pendingEntryAbilities': nextQueue,
      updatedAt: now,
    }),
  };
}

export function applyEntryAbilityPromptInRoomDoc(
  roomDoc: RoomDocument,
  promptId: string,
  options?: ApplyEntryAbilityOptions,
  now: number = Date.now(),
): {
  applied: boolean;
  prompt: PendingEntryAbilityPrompt | null;
  nextArena: ArenaState;
  nextWeather: WeatherId;
  updatedActorPokemon?: PokemonInstance;
  updatedOpponentPokemon?: PokemonInstance;
  affectedTargetRefIds?: string[];
  immuneTargetRefIds?: string[];
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const prompt = (normalizedDoc.arena.pendingEntryAbilities ?? []).find(
    (p) => p.id === promptId,
  );

  let resolvedOptions: ApplyEntryAbilityOptions = { ...(options ?? {}) };
  if (prompt) {
    const sides = resolveBattleSides(normalizedDoc.arena);
    const isActorAttacker =
      prompt.combatantRefId === normalizedDoc.arena.attackerId ||
      sides.allySideIds.includes(prompt.combatantRefId)
        ? true
        : prompt.combatantRefId === normalizedDoc.arena.defenderId ||
            sides.foeSideIds.includes(prompt.combatantRefId)
          ? false
          : prompt.side === 'attacker' || prompt.side === 'player';
    const primaryActorRef = isActorAttacker
      ? normalizedDoc.arena.attackerId
      : normalizedDoc.arena.defenderId;
    const primaryTargetRef = isActorAttacker
      ? normalizedDoc.arena.defenderId
      : normalizedDoc.arena.attackerId;
    const multiTargets = normalizeStringIdArray(prompt.targetRefIds);
    const actorRef = prompt.combatantRefId || primaryActorRef;
    const targetRef = prompt.targetRefId || multiTargets[0] || primaryTargetRef;
    const combatants = buildRoomCombatants(normalizedDoc, '');
    if (!resolvedOptions.actorPokemon) {
      const actor =
        (actorRef ? resolveRoomCombatant(combatants, actorRef) : null) ??
        (primaryActorRef && primaryActorRef !== actorRef
          ? resolveRoomCombatant(combatants, primaryActorRef)
          : null);
      if (actor) resolvedOptions.actorPokemon = actor.pokemon;
    }
    if (!resolvedOptions.opponentPokemon) {
      const opp =
        (targetRef ? resolveRoomCombatant(combatants, targetRef) : null) ??
        (primaryTargetRef && primaryTargetRef !== targetRef
          ? resolveRoomCombatant(combatants, primaryTargetRef)
          : null);
      if (opp) resolvedOptions.opponentPokemon = opp.pokemon;
    }
    if (
      !resolvedOptions.opponentSpecies &&
      resolvedOptions.speciesMap &&
      resolvedOptions.opponentPokemon
    ) {
      resolvedOptions.opponentSpecies =
        resolvedOptions.speciesMap[resolvedOptions.opponentPokemon.speciesId];
    }
    if (prompt.effectKind === 'intimidate' && multiTargets.length >= 2) {
      const opponentPokemonsByRef: Record<string, PokemonInstance> = {
        ...(resolvedOptions.opponentPokemonsByRef ?? {}),
      };
      const targetAbilityIdsByRef: Record<string, string[]> = {
        ...(resolvedOptions.targetAbilityIdsByRef ?? {}),
      };
      for (const refId of multiTargets) {
        if (!opponentPokemonsByRef[refId]) {
          const found = resolveRoomCombatant(combatants, refId);
          if (found) opponentPokemonsByRef[refId] = found.pokemon;
        }
        if (!targetAbilityIdsByRef[refId] && opponentPokemonsByRef[refId]) {
          targetAbilityIdsByRef[refId] = [
            getEffectiveAbilityId(opponentPokemonsByRef[refId]),
          ];
        }
      }
      resolvedOptions = {
        ...resolvedOptions,
        opponentPokemonsByRef,
        targetAbilityIdsByRef,
      };
    } else if (
      prompt.effectKind === 'intimidate' &&
      resolvedOptions.isTargetImmuneToIntimidate === undefined &&
      resolvedOptions.defenderAbilityIds === undefined &&
      resolvedOptions.opponentPokemon
    ) {
      resolvedOptions.defenderAbilityIds = [
        getEffectiveAbilityId(resolvedOptions.opponentPokemon),
      ];
    }
  }

  const res = applyEntryAbilityPromptInArena({
    arena: normalizedDoc.arena,
    weather: normalizedDoc.weather,
    promptId,
    options: resolvedOptions,
    now,
  });

  if (!res.applied) {
    return {
      applied: false,
      prompt: null,
      nextArena: res.nextArena,
      nextWeather: res.nextWeather,
      firestoreFields: {},
    };
  }

  const updatedList: PokemonInstance[] = [];
  if (
    res.updatedActorPokemon &&
    res.updatedActorPokemon !== resolvedOptions.actorPokemon
  ) {
    updatedList.push(res.updatedActorPokemon);
  }
  if (
    res.updatedOpponentPokemon &&
    res.updatedOpponentPokemon !== resolvedOptions.opponentPokemon
  ) {
    updatedList.push(res.updatedOpponentPokemon);
  }
  const syncRes =
    updatedList.length > 0
      ? syncPokemonsAcrossRoomDoc(
          normalizedDoc,
          updatedList,
          generatePatchId(),
          now,
        )
      : { firestoreFields: {} };

  return {
    applied: true,
    prompt: res.prompt,
    nextArena: res.nextArena,
    nextWeather: res.nextWeather,
    updatedActorPokemon: res.updatedActorPokemon,
    updatedOpponentPokemon: res.updatedOpponentPokemon,
    ...(res.affectedTargetRefIds !== undefined
      ? { affectedTargetRefIds: res.affectedTargetRefIds }
      : {}),
    ...(res.immuneTargetRefIds !== undefined
      ? { immuneTargetRefIds: res.immuneTargetRefIds }
      : {}),
    firestoreFields: stripUndefined({
      ...syncRes.firestoreFields,
      arena: res.nextArena,
      weather: res.nextWeather,
      updatedAt: now,
    }),
  };
}

export interface DeployNpcReplacementPayload {
  npcTrainerId: string;
  nextPokemonId: string;
  slot: 'attacker' | 'defender';
  replacedCombatantRefId?: string;
  updatedNextPokemon?: PokemonInstance;
  newTurnEntry?: CombatantTurnEntry;
  arenaPatch?: Partial<ArenaState>;
  entryAbilityPrompt?: PendingEntryAbilityPrompt | null;
  logEntries?: CombatLogEntry[];
}

export function deployNpcReplacementInRoomDoc(
  roomDoc: RoomDocument,
  payload: DeployNpcReplacementPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  nextArena?: ArenaState;
  nextPokemon?: PokemonInstance;
  firestoreFields?: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const npcRoster = normalizedDoc.npcRoster ?? [];
  const npcTrainer = npcRoster.find((n) => n.id === payload.npcTrainerId);
  if (!npcTrainer) {
    return { ok: false, reason: 'Allenatore PNG non trovato.' };
  }
  const member = npcTrainer.team.find(
    (p) => p.instanceId === payload.nextPokemonId,
  );
  if (!member) {
    return {
      ok: false,
      reason: 'Pokémon non trovato nella squadra dell’Allenatore PNG.',
    };
  }

  const nextPokemon = normalizePokemonInstance(
    payload.updatedNextPokemon ?? cleanPokemonOnSwitchOut(member),
  );
  const toSync: PokemonInstance[] = [nextPokemon];
  if (payload.replacedCombatantRefId) {
    const combatants = buildRoomCombatants(normalizedDoc, '');
    const outgoing = resolveRoomCombatant(
      combatants,
      payload.replacedCombatantRefId,
    );
    if (outgoing && outgoing.pokemon.instanceId !== nextPokemon.instanceId) {
      toSync.push(cleanPokemonOnSwitchOut(outgoing.pokemon));
    }
  }
  const syncRes = syncPokemonsAcrossRoomDoc(
    normalizedDoc,
    toSync,
    patchId,
    now,
  );

  const slotRef = makeCombatantRef('wild', nextPokemon.instanceId);
  const prevSides = resolveBattleSides(normalizedDoc.arena);
  let allySideIds = [...prevSides.allySideIds];
  let foeSideIds = [...prevSides.foeSideIds];
  const outgoingRef =
    payload.replacedCombatantRefId ??
    (payload.slot === 'attacker'
      ? normalizedDoc.arena.attackerId
      : normalizedDoc.arena.defenderId);
  if (payload.slot === 'attacker') {
    if (outgoingRef) {
      const idx = allySideIds.indexOf(outgoingRef);
      if (idx !== -1) {
        allySideIds[idx] = slotRef;
      } else {
        allySideIds = allySideIds.filter((id) => id !== outgoingRef);
        if (!allySideIds.includes(slotRef)) allySideIds.unshift(slotRef);
      }
    } else if (!allySideIds.includes(slotRef)) {
      allySideIds.unshift(slotRef);
    }
    foeSideIds = outgoingRef
      ? foeSideIds.filter((id) => id !== outgoingRef)
      : foeSideIds;
  } else {
    if (outgoingRef) {
      const idx = foeSideIds.indexOf(outgoingRef);
      if (idx !== -1) {
        foeSideIds[idx] = slotRef;
      } else {
        foeSideIds = foeSideIds.filter((id) => id !== outgoingRef);
        if (!foeSideIds.includes(slotRef)) foeSideIds.unshift(slotRef);
      }
    } else if (!foeSideIds.includes(slotRef)) {
      foeSideIds.unshift(slotRef);
    }
    allySideIds = outgoingRef
      ? allySideIds.filter((id) => id !== outgoingRef)
      : allySideIds;
  }
  const syncedBattlefield = normalizeBattlefieldState(
    syncBattlefieldSides(
      ensureBattlefield(
        payload.arenaPatch?.battlefield ?? normalizedDoc.arena.battlefield,
      ),
      allySideIds,
      foeSideIds,
      prevSides.format,
    ),
  );

  const baseArena: ArenaState = {
    ...normalizedDoc.arena,
    ...(payload.arenaPatch ?? {}),
    ...(syncedBattlefield ? { battlefield: syncedBattlefield } : {}),
    activeNpcTrainerId: payload.npcTrainerId,
    ...(payload.slot === 'attacker'
      ? {
          attackerId: slotRef,
          attackerModifiers: {},
          attackerModifierChannels: {},
          attackerActionNumber: 1,
        }
      : {
          defenderId: slotRef,
          defenderModifiers: {},
          defenderModifierChannels: {},
          defenderActionNumber: 1,
        }),
  };

  let nextTracker = normalizeTurnTracker(baseArena.turnTracker, baseArena.round);
  if (nextTracker.active || payload.newTurnEntry) {
    const entries = [...nextTracker.entries];
    const replaceIdx = payload.replacedCombatantRefId
      ? entries.findIndex((e) => e.refId === payload.replacedCombatantRefId)
      : -1;

    if (payload.newTurnEntry) {
      const normalizedNew = normalizeTurnEntry(payload.newTurnEntry);
      if (normalizedNew) {
        if (replaceIdx >= 0) {
          entries[replaceIdx] = normalizedNew;
          if (nextTracker.activeTurnRefId === payload.replacedCombatantRefId) {
            nextTracker = { ...nextTracker, activeTurnRefId: normalizedNew.refId };
          }
        } else {
          const existingIdx = entries.findIndex(
            (e) => e.refId === normalizedNew.refId,
          );
          if (existingIdx >= 0) {
            entries[existingIdx] = normalizedNew;
          } else {
            entries.push(normalizedNew);
          }
        }
        nextTracker = { ...nextTracker, entries };
      }
    } else if (replaceIdx >= 0) {
      entries[replaceIdx] = {
        ...entries[replaceIdx],
        refId: slotRef,
        displayName: nextPokemon.nickname,
        entityKind: 'pokemon',
      };
      nextTracker = {
        ...nextTracker,
        entries,
        activeTurnRefId:
          nextTracker.activeTurnRefId === payload.replacedCombatantRefId
            ? slotRef
            : nextTracker.activeTurnRefId,
      };
    }
  }

  const nextQueue = payload.entryAbilityPrompt
    ? enqueueEntryAbilityPrompts(
        baseArena.pendingEntryAbilities,
        payload.entryAbilityPrompt,
      )
    : normalizePendingEntryAbilities(baseArena.pendingEntryAbilities);

  const defaultLog = makeLocalLogEntry(
    baseArena.round,
    'info',
    `🔄 ${npcTrainer.name} manda in campo ${nextPokemon.nickname}!`,
    now,
  );
  const incomingLogs =
    payload.logEntries && payload.logEntries.length > 0
      ? payload.logEntries
      : [defaultLog];

  const nextArena = normalizeArenaState({
    ...baseArena,
    turnTracker: nextTracker,
    pendingEntryAbilities: nextQueue,
    combatLog: [...incomingLogs, ...(baseArena.combatLog ?? [])].slice(0, 40),
  });

  // Garantisce che il Pokémon PNG schierato in Arena sia sempre presente in wildRoster
  // (così buildRoomCombatants, danni, stati e azioni del Master lo trovano sempre).
  const currentWild = syncRes.wildRoster;
  const alreadyInWild = currentWild.some(
    (w) => w.instanceId === nextPokemon.instanceId,
  );
  const nextWildRoster = alreadyInWild
    ? currentWild
    : [...currentWild, nextPokemon];

  return {
    ok: true,
    nextPokemon,
    nextArena,
    firestoreFields: stripUndefined({
      ...syncRes.firestoreFields,
      wildRoster: nextWildRoster,
      updatedAt: now,
      arena: nextArena,
    }),
  };
}

export interface CompleteBattleWithRewardsPayload {
  grantRewards: boolean;
  moneyDelta?: number;
  trainingPointsDelta?: number;
  grantVictory?: boolean;
  targetPlayerIds?: string[];
  participantPokemonIds?: string[];
  cleanArena: boolean;
  logMessage?: string;
}

export function completeBattleWithRewardsInRoomDoc(
  roomDoc: RoomDocument,
  payload: CompleteBattleWithRewardsPayload,
  patchIdFactory: () => string = generatePatchId,
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  nextWeather: WeatherId;
  affectedPlayerIds: string[];
  updatedPokemonCount: number;
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const firestoreFields: Record<string, unknown> = { updatedAt: now };
  const targetPlayerIds = Array.isArray(payload.targetPlayerIds)
    ? Array.from(new Set(payload.targetPlayerIds))
    : Object.keys(normalizedDoc.players ?? {});
  const targetSet = new Set(targetPlayerIds);
  const hasExplicitParticipants = Array.isArray(payload.participantPokemonIds);
  const participantSet = new Set(
    (payload.participantPokemonIds ?? []).filter(Boolean),
  );
  const moneyDelta = sanitizeFiniteInt(payload.moneyDelta);
  const tpDelta = sanitizeFiniteInt(payload.trainingPointsDelta);

  const affectedPlayerIds: string[] = [];
  let updatedPokemonCount = 0;

  for (const [pid, entry] of Object.entries(normalizedDoc.players ?? {})) {
    const isTarget = targetSet.has(pid);
    let playerDirty = false;
    let nextMoney = entry.money ?? DEFAULT_ROOM_PLAYER_MONEY;
    let nextTeam = Array.isArray(entry.team) ? entry.team : [];

    if (payload.grantRewards && isTarget && moneyDelta !== 0) {
      nextMoney = Math.max(0, nextMoney + moneyDelta);
      playerDirty = true;
    }

    nextTeam = nextTeam.map((pkmn) => {
      let updated = pkmn;
      let changed = false;

      if (
        payload.grantRewards &&
        isTarget &&
        tpDelta !== 0 &&
        (!hasExplicitParticipants || participantSet.has(pkmn.instanceId))
      ) {
        updated = {
          ...updated,
          trainingPoints: Math.max(
            0,
            sanitizeFiniteInt(updated.trainingPoints ?? 0) + tpDelta,
          ),
        };
        changed = true;
        updatedPokemonCount += 1;
      }

      if (payload.cleanArena) {
        updated = cleanPokemonAfterBattle(updated);
        changed = true;
      }

      if (changed) playerDirty = true;
      return updated;
    });

    if (playerDirty) {
      affectedPlayerIds.push(pid);
      firestoreFields[`players.${pid}.team`] = nextTeam;
      if (payload.grantRewards && isTarget && moneyDelta !== 0) {
        firestoreFields[`players.${pid}.money`] = nextMoney;
      }
      firestoreFields[`players.${pid}.updatedAt`] = now;
      firestoreFields[`players.${pid}.lastPatchId`] = patchIdFactory();
    }
  }

  let nextArena = normalizedDoc.arena;
  let nextWeather: WeatherId = normalizedDoc.weather;

  if (payload.cleanArena) {
    const cleanedWild = (normalizedDoc.wildRoster ?? []).map(
      cleanPokemonAfterBattle,
    );
    firestoreFields.wildRoster = cleanedWild;

    if (normalizedDoc.npcRoster !== undefined) {
      const cleanedNpc = normalizedDoc.npcRoster.map((npc) => ({
        ...npc,
        team: (npc.team ?? []).map(cleanPokemonAfterBattle),
      }));
      firestoreFields.npcRoster = cleanedNpc;
    }

    nextWeather = 'none';
    firestoreFields.weather = 'none';

    nextArena = {
      ...nextArena,
      round: 1,
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      attackerModifiers: {},
      defenderModifiers: {},
      attackerModifierChannels: {},
      defenderModifierChannels: {},
      battlefield: createClearedBattlefield(nextArena.battlefield),
      turnTracker: createDefaultTurnTracker(1),
      pendingReaction: null,
      pendingReactions: [],
      pendingEntryAbilities: [],
      activeNpcTrainerId: null,
    };
  }

  const rewardParts: string[] = [];
  if (payload.grantRewards) {
    if (moneyDelta !== 0) rewardParts.push(`₽${moneyDelta > 0 ? `+${moneyDelta}` : moneyDelta}`);
    if (tpDelta !== 0) rewardParts.push(`${tpDelta > 0 ? `+${tpDelta}` : tpDelta} PA`);
    if (payload.grantVictory) {
      rewardParts.push('Vittoria registrata nel diario/log di lotta (+1 Vittoria)');
    }
  }
  const summaryText =
    payload.logMessage?.trim() ||
    `🏁 Fine lotta${rewardParts.length > 0 ? ` — Ricompense: ${rewardParts.join(', ')}` : ''}${payload.cleanArena ? ' (Arena ripulita)' : ''}.`;
  const logEntry = makeLocalLogEntry(nextArena.round, 'round', summaryText, now);
  nextArena = {
    ...nextArena,
    combatLog: [logEntry, ...(nextArena.combatLog ?? [])].slice(0, 40),
  };

  firestoreFields.arena = nextArena;

  return {
    nextArena,
    nextWeather,
    affectedPlayerIds,
    updatedPokemonCount,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

// ---------------------------------------------------------------------------
// alpha-2.3.S Blocco D: End-of-Round Tick, Vitamine & Evoluzioni Atomiche
// ---------------------------------------------------------------------------

export interface EndOfRoundTickResult {
  nextArena: ArenaState;
  updatedAttacker?: PokemonInstance;
  updatedDefender?: PokemonInstance;
  events: string[];
}

/**
 * Pure End-of-Round helper shared by stores and ArenaTab (Blocco 2.3-E):
 * - decrements Tailwind counters (`tickTailwindRounds`)
 * - clears `lastDamageTakenThisRound` on active combatants
 * - runs `processEndOfRoundStatuses` (Idratazione, Velencura, Corpogelo,
 *   Acceleratore, Parassiseme + opponent heal, Avanzi, Fangopece, meteo/campo)
 */
export function applyEndOfRoundTickInArena(params: {
  arena: ArenaState;
  weather: WeatherId;
  attacker?: PokemonInstance;
  defender?: PokemonInstance;
  attackerSpecies?: PokemonSpecies;
  defenderSpecies?: PokemonSpecies;
  attackerMaxHp?: number;
  defenderMaxHp?: number;
  defenseMode?: DefenseRuleMode;
  attackerTransform?: ActiveTransformation;
  defenderTransform?: ActiveTransformation;
  itemsMap?: Record<string, ItemData>;
  advanceRound?: boolean;
  rng?: () => number;
  now?: number;
}): EndOfRoundTickResult {
  const now = params.now ?? Date.now();
  const defenseMode = params.defenseMode ?? 'videogame';
  let nextArena = normalizeArenaState(params.arena);
  const closingRound = nextArena.round;
  const events: string[] = [];

  const resolveLeechSeedMaxHp = (
    beneficiary: PokemonInstance,
    explicitMaxHp?: number,
    species?: PokemonSpecies,
    activeTransform?: ActiveTransformation,
  ): number => {
    if (
      typeof explicitMaxHp === 'number' &&
      Number.isFinite(explicitMaxHp) &&
      explicitMaxHp > 0
    ) {
      return Math.floor(explicitMaxHp);
    }
    if (species) {
      const derivedMax = calculateDerivedStats(
        beneficiary,
        species,
        defenseMode,
      ).maxHp;
      const dynamaxBonus =
        activeTransform &&
        (activeTransform.kind === 'dynamax' ||
          activeTransform.kind === 'gigamax')
          ? activeTransform.dynamaxHpBonus ?? 0
          : 0;
      return Math.max(1, derivedMax + dynamaxBonus);
    }
    return Math.max(1, beneficiary.currentHp);
  };

  if (nextArena.battlefield) {
    nextArena = {
      ...nextArena,
      battlefield: tickTailwindRounds(nextArena.battlefield),
    };
  }

  let updatedAttacker = params.attacker ? { ...params.attacker } : undefined;
  let updatedDefender = params.defender ? { ...params.defender } : undefined;

  if (updatedAttacker) {
    const res = processEndOfRoundStatuses(
      updatedAttacker,
      params.attackerSpecies,
      defenseMode,
      {
        weather: params.weather,
        terrain: nextArena.battlefield?.terrain,
        rng: params.rng,
        activeTransform: params.attackerTransform,
        itemsMap: params.itemsMap,
      },
    );
    const nextAtk: PokemonInstance = { ...res.updatedPokemon };
    delete nextAtk.lastDamageTakenThisRound;
    updatedAttacker = nextAtk;
    events.push(...res.events);
    if (res.speedBoostTriggered) {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: 'attacker',
        targetPokemon: updatedAttacker,
        changes: { dexterity: 1 },
        isSelfInflicted: true,
        logs: events,
      });
    }
    if ((res.leechSeedHealForOpponent ?? 0) > 0 && updatedDefender && updatedDefender.currentHp > 0) {
      const cap = resolveLeechSeedMaxHp(
        updatedDefender,
        params.defenderMaxHp,
        params.defenderSpecies,
        params.defenderTransform,
      );
      updatedDefender = {
        ...updatedDefender,
        currentHp: Math.min(cap, updatedDefender.currentHp + (res.leechSeedHealForOpponent ?? 0)),
      };
    }
  }

  if (updatedDefender) {
    const res = processEndOfRoundStatuses(
      updatedDefender,
      params.defenderSpecies,
      defenseMode,
      {
        weather: params.weather,
        terrain: nextArena.battlefield?.terrain,
        rng: params.rng,
        activeTransform: params.defenderTransform,
        itemsMap: params.itemsMap,
      },
    );
    const nextDef: PokemonInstance = { ...res.updatedPokemon };
    delete nextDef.lastDamageTakenThisRound;
    updatedDefender = nextDef;
    events.push(...res.events);
    if (res.speedBoostTriggered) {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: 'defender',
        targetPokemon: updatedDefender,
        changes: { dexterity: 1 },
        isSelfInflicted: true,
        logs: events,
      });
    }
    if ((res.leechSeedHealForOpponent ?? 0) > 0 && updatedAttacker && updatedAttacker.currentHp > 0) {
      const cap = resolveLeechSeedMaxHp(
        updatedAttacker,
        params.attackerMaxHp,
        params.attackerSpecies,
        params.attackerTransform,
      );
      updatedAttacker = {
        ...updatedAttacker,
        currentHp: Math.min(cap, updatedAttacker.currentHp + (res.leechSeedHealForOpponent ?? 0)),
      };
    }
  }

  if (params.advanceRound !== false) {
    const nextRound = nextArena.round + 1;
    nextArena = {
      ...nextArena,
      round: nextRound,
      ...(nextArena.battlefield
        ? {
            battlefield: {
              ...nextArena.battlefield,
              activeRedirections: pruneExpiredRedirections(
                nextArena.battlefield.activeRedirections,
                nextRound,
              ),
            },
          }
        : {}),
    };
  }

  if (events.length > 0) {
    const logEntries = events.map((msg) =>
      makeLocalLogEntry(closingRound, 'round', msg, now),
    );
    nextArena = {
      ...nextArena,
      combatLog: [...logEntries, ...(nextArena.combatLog ?? [])].slice(0, 40),
    };
  }

  return {
    nextArena,
    updatedAttacker,
    updatedDefender,
    events,
  };
}

export interface RoomVitaminPayload {
  targetPlayerId: string;
  pokemonId: string;
  item: ItemData;
  species: PokemonSpecies;
  defenseMode: DefenseRuleMode;
  allowMasterOverride?: boolean;
  consumeFromBag?: boolean;
}

export function applyVitaminInRoomDoc(
  roomDoc: RoomDocument,
  payload: RoomVitaminPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  messageIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
  firestoreFields?: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const player = normalizedDoc.players[payload.targetPlayerId];
  if (!player) {
    return { ok: false, messageIt: 'Giocatore non trovato nella Stanza.' };
  }
  const pokemon = player.team.find((p) => p.instanceId === payload.pokemonId);
  if (!pokemon) {
    return { ok: false, messageIt: 'Pokémon non trovato nella squadra del giocatore.' };
  }

  const trainerView: Trainer = normalizeTrainer({
    name: player.trainerName,
    rank: player.trainerRank,
    money: player.money ?? DEFAULT_ROOM_PLAYER_MONEY,
    inventory: { ...(player.inventory ?? {}) },
  });

  const res = applyVitaminToPokemon(
    trainerView,
    pokemon,
    payload.species,
    payload.item,
    payload.defenseMode,
    {
      consumeFromBag: payload.consumeFromBag ?? true,
      allowMasterOverride: payload.allowMasterOverride ?? false,
    },
  );
  if (!res.ok) {
    return { ok: false, messageIt: res.messageIt };
  }

  const nextTeam = player.team.map((p) =>
    p.instanceId === payload.pokemonId ? res.updatedPokemon : p,
  );
  const nextInventory = { ...(res.updatedTrainer.inventory ?? {}) };
  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    `💊 ${res.messageIt}`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalizedDoc.arena,
    combatLog: [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    ok: true,
    messageIt: res.messageIt,
    updatedPokemon: res.updatedPokemon,
    updatedInventory: nextInventory,
    firestoreFields: stripUndefined({
      [`players.${payload.targetPlayerId}.team`]: nextTeam,
      [`players.${payload.targetPlayerId}.inventory`]: nextInventory,
      [`players.${payload.targetPlayerId}.updatedAt`]: now,
      [`players.${payload.targetPlayerId}.lastPatchId`]: patchId,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export interface RoomMedicineTreatmentPayload {
  actorPlayerId: string;
  targetPlayerId: string;
  pokemonId: string;
  targetMaxHp: number;
  successes: number;
  mode: 'lethal' | 'status' | 'hp';
  consumedItemId?: string;
  allowMasterOverride?: boolean;
  isReviveItem?: boolean;
}

export function applyMedicineTreatmentInRoomDoc(
  roomDoc: RoomDocument,
  payload: RoomMedicineTreatmentPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  summaryIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
  firestoreFields?: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const targetPlayer = normalizedDoc.players[payload.targetPlayerId];
  const actorPlayer = normalizedDoc.players[payload.actorPlayerId];
  if (!targetPlayer || !actorPlayer) {
    return { ok: false, summaryIt: 'Giocatore non trovato nella Stanza.' };
  }
  const pokemon = targetPlayer.team.find((p) => p.instanceId === payload.pokemonId);
  if (!pokemon) {
    return {
      ok: false,
      summaryIt: 'Pokémon non trovato nella squadra del giocatore.',
    };
  }

  const actorInventory: Record<string, number> = {
    ...(actorPlayer.inventory ?? {}),
  };

  const res = applyMedicineTreatment({
    targetPokemon: pokemon,
    targetMaxHp: payload.targetMaxHp,
    successes: payload.successes,
    mode: payload.mode,
    ...(payload.consumedItemId ? { consumedItemId: payload.consumedItemId } : {}),
    trainerInventory: actorInventory,
    allowMasterOverride: Boolean(payload.allowMasterOverride),
    ...(payload.isReviveItem !== undefined
      ? { isReviveItem: payload.isReviveItem }
      : {}),
  });

  if (!res.ok) {
    return { ok: false, summaryIt: res.summaryIt };
  }

  const nextTeam = targetPlayer.team.map((p) =>
    p.instanceId === payload.pokemonId ? res.updatedPokemon : p,
  );
  const nextInventory = res.updatedInventory
    ? { ...res.updatedInventory }
    : actorInventory;
  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    payload.mode === 'status' ? 'status' : 'info',
    res.summaryIt,
    now,
  );
  const nextArena: ArenaState = {
    ...normalizedDoc.arena,
    combatLog: [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40),
  };

  const fields: Record<string, unknown> = {
    [`players.${payload.targetPlayerId}.team`]: nextTeam,
    [`players.${payload.targetPlayerId}.updatedAt`]: now,
    [`players.${payload.targetPlayerId}.lastPatchId`]: patchId,
    arena: nextArena,
    updatedAt: now,
  };

  if (payload.consumedItemId) {
    fields[`players.${payload.actorPlayerId}.inventory`] = nextInventory;
    if (payload.actorPlayerId !== payload.targetPlayerId) {
      fields[`players.${payload.actorPlayerId}.updatedAt`] = now;
      fields[`players.${payload.actorPlayerId}.lastPatchId`] = patchId;
    }
  }

  return {
    ok: true,
    summaryIt: res.summaryIt,
    updatedPokemon: res.updatedPokemon,
    ...(payload.consumedItemId ? { updatedInventory: nextInventory } : {}),
    firestoreFields: stripUndefined(fields),
  };
}

export interface RoomBagItemPayload {
  actorPlayerId: string;
  targetRefId: string;
  item: ItemData;
  targetSpecies: PokemonSpecies;
  defenseMode: DefenseRuleMode;
  inBattle?: boolean;
  consumeFromBag?: boolean;
}

export function applyBagItemInRoomDoc(
  roomDoc: RoomDocument,
  payload: RoomBagItemPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  messageIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
  firestoreFields?: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const actorPlayer = normalizedDoc.players[payload.actorPlayerId];
  if (!actorPlayer) {
    return { ok: false, messageIt: 'Giocatore non trovato nella Stanza.' };
  }

  let targetKind: 'player' | 'wild' | 'npc' | null = null;
  let targetPlayerId: string | null = null;
  let targetNpcId: string | null = null;
  let targetPokemon: PokemonInstance | undefined;

  for (const [pid, entry] of Object.entries(normalizedDoc.players)) {
    const found = entry.team.find((p) => p.instanceId === payload.targetRefId);
    if (found) {
      targetKind = 'player';
      targetPlayerId = pid;
      targetPokemon = found;
      break;
    }
  }
  if (!targetPokemon) {
    const wildFound = normalizedDoc.wildRoster.find(
      (p) => p.instanceId === payload.targetRefId,
    );
    if (wildFound) {
      targetKind = 'wild';
      targetPokemon = wildFound;
    }
  }
  if (!targetPokemon) {
    for (const npc of normalizedDoc.npcRoster ?? []) {
      const npcFound = npc.team.find((p) => p.instanceId === payload.targetRefId);
      if (npcFound) {
        targetKind = 'npc';
        targetNpcId = npc.id;
        targetPokemon = npcFound;
        break;
      }
    }
  }

  if (!targetPokemon || !targetKind) {
    return { ok: false, messageIt: 'Pokémon bersaglio non trovato nella Stanza.' };
  }

  const fakeTrainer: Trainer = normalizeTrainer({
    name: actorPlayer.trainerName,
    ageGroup: 'adult',
    rank: actorPlayer.trainerRank,
    nature: '',
    concept: '',
    dexterity: 1,
    strength: 1,
    vitality: 1,
    insight: 1,
    throwSkill: 1,
    money: actorPlayer.money ?? 0,
    badges: actorPlayer.badges ?? 0,
    inventory: { ...(actorPlayer.inventory ?? {}) },
  });

  const res = applyItemToPokemon(
    fakeTrainer,
    targetPokemon,
    payload.targetSpecies,
    payload.item,
    payload.defenseMode,
    {
      inBattle: payload.inBattle ?? true,
      consumeFromBag: payload.consumeFromBag ?? true,
    },
  );
  if (!res.ok) {
    return { ok: false, messageIt: res.messageIt };
  }

  const nextInventory: Record<string, number> = {
    ...(res.updatedTrainer.inventory ?? {}),
  };
  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    res.messageIt,
    now,
  );
  const nextCombatLog = [
    logEntry,
    ...(normalizedDoc.arena.combatLog ?? []),
  ].slice(0, 40);

  const fields: Record<string, unknown> = {
    [`players.${payload.actorPlayerId}.inventory`]: nextInventory,
    [`players.${payload.actorPlayerId}.updatedAt`]: now,
    [`players.${payload.actorPlayerId}.lastPatchId`]: patchId,
    'arena.combatLog': nextCombatLog,
    updatedAt: now,
  };

  if (targetKind === 'player' && targetPlayerId) {
    const owner = normalizedDoc.players[targetPlayerId];
    fields[`players.${targetPlayerId}.team`] = owner.team.map((p) =>
      p.instanceId === payload.targetRefId ? res.updatedPokemon : p,
    );
    fields[`players.${targetPlayerId}.updatedAt`] = now;
    fields[`players.${targetPlayerId}.lastPatchId`] = patchId;
  } else if (targetKind === 'wild') {
    fields.wildRoster = normalizedDoc.wildRoster.map((p) =>
      p.instanceId === payload.targetRefId ? res.updatedPokemon : p,
    );
  } else if (targetKind === 'npc' && targetNpcId) {
    fields.npcRoster = (normalizedDoc.npcRoster ?? []).map((npc) =>
      npc.id === targetNpcId
        ? {
            ...npc,
            team: npc.team.map((p) =>
              p.instanceId === payload.targetRefId ? res.updatedPokemon : p,
            ),
          }
        : npc,
    );
  }

  return {
    ok: true,
    messageIt: res.messageIt,
    updatedPokemon: res.updatedPokemon,
    updatedInventory: nextInventory,
    firestoreFields: stripUndefined(fields),
  };
}

export interface RoomEvolutionPayload {
  targetPlayerId: string;
  pokemonId: string;
  oldSpecies: PokemonSpecies;
  newSpecies: PokemonSpecies;
  defenseMode: DefenseRuleMode;
  tpCost?: number;
  freeRetrain?: boolean;
  keepNickname?: boolean;
  consumeHeldItem?: boolean;
  consumeInventoryItemId?: string | null;
}

export function applyEvolutionInRoomDoc(
  roomDoc: RoomDocument,
  payload: RoomEvolutionPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  messageIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
  firestoreFields?: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const player = normalizedDoc.players[payload.targetPlayerId];
  if (!player) {
    return { ok: false, messageIt: 'Giocatore non trovato nella Stanza.' };
  }
  const pokemon = player.team.find((p) => p.instanceId === payload.pokemonId);
  if (!pokemon) {
    return { ok: false, messageIt: 'Pokémon non trovato nella squadra del giocatore.' };
  }

  const nextInventory = { ...(player.inventory ?? {}) };
  if (payload.consumeInventoryItemId) {
    const curCount = nextInventory[payload.consumeInventoryItemId] ?? 0;
    if (curCount <= 0) {
      return {
        ok: false,
        messageIt: `Strumento evolutivo mancante nello Zaino (${payload.consumeInventoryItemId}).`,
      };
    }
    if (curCount > 1) {
      nextInventory[payload.consumeInventoryItemId] = curCount - 1;
    } else {
      delete nextInventory[payload.consumeInventoryItemId];
    }
  }

  const evo = evolvePokemon(
    pokemon,
    payload.oldSpecies,
    payload.newSpecies,
    payload.defenseMode,
    {
      tpCost: payload.tpCost,
      freeRetrain: payload.freeRetrain,
      keepNickname: payload.keepNickname,
    },
  );

  const nextPokemon: PokemonInstance = { ...evo.updatedPokemon };
  const heldItemConsumed = Boolean(payload.consumeHeldItem && nextPokemon.heldItem);
  if (heldItemConsumed) {
    delete nextPokemon.heldItem;
  }

  const nextTeam = player.team.map((p) =>
    p.instanceId === payload.pokemonId ? nextPokemon : p,
  );
  const nextPokedex = markSpeciesCaught(player.pokedex, payload.newSpecies.id);
  const consumedParts: string[] = [];
  if (heldItemConsumed) {
    consumedParts.push('strumento tenuto consumato');
  }
  if (payload.consumeInventoryItemId) {
    consumedParts.push(`consumato ${payload.consumeInventoryItemId} dallo Zaino`);
  }
  const consumedNote =
    consumedParts.length > 0 ? ` (${consumedParts.join(', ')})` : '';
  const messageIt = `${pokemon.nickname} si è evoluto in ${payload.newSpecies.name}!${consumedNote}`;
  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    `✨ ${messageIt}`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalizedDoc.arena,
    combatLog: [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    ok: true,
    messageIt,
    updatedPokemon: nextPokemon,
    updatedInventory: nextInventory,
    firestoreFields: stripUndefined({
      [`players.${payload.targetPlayerId}.team`]: nextTeam,
      [`players.${payload.targetPlayerId}.pokedex`]: nextPokedex,
      ...(payload.consumeInventoryItemId
        ? { [`players.${payload.targetPlayerId}.inventory`]: nextInventory }
        : {}),
      [`players.${payload.targetPlayerId}.updatedAt`]: now,
      [`players.${payload.targetPlayerId}.lastPatchId`]: patchId,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

// ---------------------------------------------------------------------------
// Blocco 2.4-B: Coda pendingReactions[] parallela, Schieramenti 2v2/Orde,
// Risoluzione Atomica Multi-Bersaglio & Subentro Coordinato Multi-KO.
// ---------------------------------------------------------------------------

const REACTION_ACTION_CONSUMING_CHOICES = new Set<PendingReactionExtendedChoice>([
  'dodge',
  'clash',
  'reaction_move',
  'shield',
]);

const EXTENDED_REACTION_CHOICE_LABEL: Record<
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

function incrementTurnTrackerActionsForRef(
  tracker: TurnTrackerState | undefined,
  refId: string,
  delta: number,
): { nextTracker: TurnTrackerState | undefined; incremented: boolean } {
  if (!tracker || !refId || delta <= 0) {
    return { nextTracker: tracker, incremented: false };
  }
  let incremented = false;
  const nextEntries = tracker.entries.map((entry) => {
    if (entry.refId !== refId) return entry;
    incremented = true;
    return {
      ...entry,
      actionsUsed: Math.max(0, (entry.actionsUsed ?? 0) + Math.floor(delta)),
    };
  });
  return {
    nextTracker: incremented ? { ...tracker, entries: nextEntries } : tracker,
    incremented,
  };
}

export interface CreatePendingReactionBatchTarget {
  defenderRefId: string;
  defenderOwnerId?: string;
  defenderName: string;
  redirectedFromRefId?: string;
}

export interface CreatePendingReactionBatchInput {
  batchId?: string;
  attackerRefId: string;
  attackerName: string;
  moveId: string;
  moveName: string;
  moveTarget?: MoveTarget;
  accuracySuccesses: number;
  isNeverMiss?: boolean;
  targets: CreatePendingReactionBatchTarget[];
}

export function createPendingReactionBatch(
  input: CreatePendingReactionBatchInput,
  now: number = Date.now(),
): {
  batchId: string;
  prompts: PendingReactionPrompt[];
  primaryPrompt: PendingReactionPrompt | null;
} {
  const batchId =
    input.batchId && input.batchId.trim().length > 0
      ? input.batchId.trim()
      : `batch_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const prompts: PendingReactionPrompt[] = input.targets.map((target, idx) => ({
    id: `react_${now.toString(36)}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
    batchId,
    attackerRefId: input.attackerRefId,
    attackerName: input.attackerName,
    defenderRefId: target.defenderRefId,
    ...(target.defenderOwnerId ? { defenderOwnerId: target.defenderOwnerId } : {}),
    defenderName: target.defenderName,
    moveId: input.moveId,
    moveName: input.moveName,
    ...(input.moveTarget ? { moveTarget: input.moveTarget } : {}),
    targetIndex: idx,
    accuracySuccesses: Math.max(0, Math.floor(input.accuracySuccesses)),
    isNeverMiss: Boolean(input.isNeverMiss),
    status: 'pending',
    createdAt: now,
    ...(target.redirectedFromRefId
      ? { redirectedFromRefId: target.redirectedFromRefId }
      : {}),
  }));

  return {
    batchId,
    prompts,
    primaryPrompt: prompts[0] ?? null,
  };
}

export function applySetPendingReactionsInArena(
  arena: ArenaState,
  prompts: readonly PendingReactionPrompt[],
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
  now: number = Date.now(),
): ArenaState {
  const normalizedArena = normalizeArenaState(arena);
  const normalizedPrompts = normalizePendingReactions(prompts);
  let nextLog = normalizedArena.combatLog ?? [];
  if (logEntry) {
    const entry =
      'id' in logEntry && 'timestamp' in logEntry
        ? logEntry
        : makeLocalLogEntry(normalizedArena.round, logEntry.kind, logEntry.text, now);
    nextLog = [entry, ...nextLog].slice(0, 40);
  }
  return {
    ...normalizedArena,
    pendingReactions: normalizedPrompts,
    pendingReaction: normalizedPrompts[0] ?? null,
    combatLog: nextLog,
  };
}

export function applySetPendingReactionsInRoomDoc(
  roomDoc: RoomDocument,
  prompts: readonly PendingReactionPrompt[],
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const nextArena = applySetPendingReactionsInArena(
    normalizedDoc.arena,
    prompts,
    logEntry,
    now,
  );
  const firestoreFields: Record<string, unknown> = {
    'arena.pendingReactions': nextArena.pendingReactions ?? [],
    'arena.pendingReaction': nextArena.pendingReaction ?? null,
    updatedAt: now,
  };
  if (logEntry) {
    firestoreFields['arena.combatLog'] = nextArena.combatLog;
  }
  return {
    nextArena,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export interface ResolvePendingReactionByIdInput {
  promptId?: string;
  batchId?: string;
  defenderRefId?: string;
  status?: 'resolved' | 'dismissed';
  choice?: PendingReactionExtendedChoice;
  reactionSuccesses?: number;
  reactionNegatedHit?: boolean;
  reactionDamageReduction?: number;
  summary?: string;
  incrementActionOnReaction?: boolean;
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string };
}

export function resolvePendingReactionByIdInArena(params: {
  arena: ArenaState;
  resolution: ResolvePendingReactionByIdInput;
  now?: number;
}): {
  updated: boolean;
  prompt: PendingReactionPrompt | null;
  nextArena: ArenaState;
  actionIncremented: boolean;
  logEntry?: CombatLogEntry;
} {
  const now = params.now ?? Date.now();
  const arena = normalizeArenaState(params.arena);
  const queue = normalizePendingReactions(
    arena.pendingReactions,
    arena.pendingReaction,
  );
  const { resolution } = params;

  const targetIndex = queue.findIndex((p) => {
    if (resolution.promptId && p.id === resolution.promptId) return true;
    if (
      !resolution.promptId &&
      resolution.defenderRefId &&
      p.defenderRefId === resolution.defenderRefId
    ) {
      return resolution.batchId ? p.batchId === resolution.batchId : true;
    }
    return false;
  });

  if (targetIndex === -1) {
    return {
      updated: false,
      prompt: null,
      nextArena: arena,
      actionIncremented: false,
    };
  }

  const current = queue[targetIndex];
  if (current.status !== 'pending') {
    return {
      updated: false,
      prompt: current,
      nextArena: arena,
      actionIncremented: false,
    };
  }

  const nextStatus = resolution.status ?? 'resolved';
  const trimmedSummary = resolution.summary?.trim();
  const legacyChoice =
    resolution.choice && VALID_REACTION_CHOICES.has(resolution.choice as PendingReactionChoice)
      ? (resolution.choice as PendingReactionChoice)
      : undefined;

  const updatedPrompt: PendingReactionPrompt = {
    ...current,
    status: nextStatus,
    ...(legacyChoice !== undefined ? { resolvedChoice: legacyChoice } : {}),
    ...(resolution.choice !== undefined ? { reactionChoice: resolution.choice } : {}),
    ...(resolution.reactionSuccesses !== undefined &&
    Number.isFinite(resolution.reactionSuccesses)
      ? { reactionSuccesses: Math.max(0, Math.floor(resolution.reactionSuccesses)) }
      : {}),
    ...(resolution.reactionNegatedHit !== undefined
      ? { reactionNegatedHit: resolution.reactionNegatedHit }
      : {}),
    ...(resolution.reactionDamageReduction !== undefined &&
    Number.isFinite(resolution.reactionDamageReduction)
      ? { reactionDamageReduction: Math.max(0, resolution.reactionDamageReduction) }
      : {}),
    ...(trimmedSummary
      ? { resolvedSummary: trimmedSummary, reactionSummary: trimmedSummary }
      : {}),
  };

  const nextQueue = queue.map((item, idx) =>
    idx === targetIndex ? updatedPrompt : item,
  );
  const finalQueue =
    nextStatus === 'dismissed'
      ? nextQueue.filter((item) => item.id !== updatedPrompt.id)
      : nextQueue;

  const shouldIncrementAction =
    Boolean(resolution.incrementActionOnReaction) &&
    nextStatus === 'resolved' &&
    resolution.choice !== undefined &&
    REACTION_ACTION_CONSUMING_CHOICES.has(resolution.choice);

  const trackerRes = shouldIncrementAction
    ? incrementTurnTrackerActionsForRef(
        arena.turnTracker,
        updatedPrompt.defenderRefId,
        1,
      )
    : { nextTracker: arena.turnTracker, incremented: false };

  let nextPendingSingle: PendingReactionPrompt | null = arena.pendingReaction ?? null;
  if (
    !nextPendingSingle ||
    nextPendingSingle.id === updatedPrompt.id ||
    nextPendingSingle.status !== 'pending'
  ) {
    nextPendingSingle = finalQueue.find((p) => p.status === 'pending') ?? null;
  }

  const autoLogText =
    nextStatus === 'dismissed'
      ? `🚫 Finestra reazione chiusa per ${updatedPrompt.defenderName} (${updatedPrompt.moveName})${trimmedSummary ? `: ${trimmedSummary}` : ''}`
      : `🛡️ ${updatedPrompt.defenderName} → ${resolution.choice ? EXTENDED_REACTION_CHOICE_LABEL[resolution.choice] : 'Reazione'} su ${updatedPrompt.moveName}${trimmedSummary ? `: ${trimmedSummary}` : ''}`;

  const logEntry: CombatLogEntry = resolution.logEntry
    ? 'id' in resolution.logEntry && 'timestamp' in resolution.logEntry
      ? resolution.logEntry
      : makeLocalLogEntry(
          arena.round,
          resolution.logEntry.kind,
          resolution.logEntry.text,
          now,
        )
    : makeLocalLogEntry(arena.round, 'reaction', autoLogText, now);

  const nextArena: ArenaState = {
    ...arena,
    pendingReactions: finalQueue,
    pendingReaction: nextPendingSingle,
    ...(trackerRes.nextTracker ? { turnTracker: trackerRes.nextTracker } : {}),
    combatLog: [logEntry, ...(arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    updated: true,
    prompt: updatedPrompt,
    nextArena,
    actionIncremented: trackerRes.incremented,
    logEntry,
  };
}

export function applyResolvePendingReactionByIdInRoomDoc(
  roomDoc: RoomDocument,
  resolution: ResolvePendingReactionByIdInput,
  now: number = Date.now(),
): {
  updated: boolean;
  prompt: PendingReactionPrompt | null;
  nextArena: ArenaState;
  actionIncremented: boolean;
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const res = resolvePendingReactionByIdInArena({
    arena: normalizedDoc.arena,
    resolution,
    now,
  });
  if (!res.updated) {
    return {
      updated: false,
      prompt: res.prompt,
      nextArena: res.nextArena,
      actionIncremented: false,
      firestoreFields: {},
    };
  }
  const fields: Record<string, unknown> = {
    'arena.pendingReactions': res.nextArena.pendingReactions ?? [],
    'arena.pendingReaction': res.nextArena.pendingReaction ?? null,
    'arena.combatLog': res.nextArena.combatLog,
    updatedAt: now,
  };
  if (res.actionIncremented && res.nextArena.turnTracker) {
    fields['arena.turnTracker'] = res.nextArena.turnTracker;
  }
  return {
    updated: true,
    prompt: res.prompt,
    nextArena: res.nextArena,
    actionIncremented: res.actionIncremented,
    firestoreFields: stripUndefined(fields),
  };
}

export function clearPendingReactionBatchInArena(
  arena: ArenaState,
  batchId?: string,
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
  now: number = Date.now(),
): ArenaState {
  const normalizedArena = normalizeArenaState(arena);
  const currentQueue = normalizePendingReactions(
    normalizedArena.pendingReactions,
    normalizedArena.pendingReaction,
  );
  const nextQueue = batchId
    ? currentQueue.filter((p) => p.batchId !== batchId)
    : [];
  const nextSingle = batchId
    ? normalizedArena.pendingReaction?.batchId === batchId
      ? nextQueue.find((p) => p.status === 'pending') ?? null
      : normalizedArena.pendingReaction ?? null
    : null;
  let nextLog = normalizedArena.combatLog ?? [];
  if (logEntry) {
    const entry =
      'id' in logEntry && 'timestamp' in logEntry
        ? logEntry
        : makeLocalLogEntry(normalizedArena.round, logEntry.kind, logEntry.text, now);
    nextLog = [entry, ...nextLog].slice(0, 40);
  }
  return {
    ...normalizedArena,
    pendingReactions: nextQueue,
    pendingReaction: nextSingle,
    combatLog: nextLog,
  };
}

export function applyClearPendingReactionBatchInRoomDoc(
  roomDoc: RoomDocument,
  batchId?: string,
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const nextArena = clearPendingReactionBatchInArena(
    normalizedDoc.arena,
    batchId,
    logEntry,
    now,
  );
  const fields: Record<string, unknown> = {
    'arena.pendingReactions': nextArena.pendingReactions ?? [],
    'arena.pendingReaction': nextArena.pendingReaction ?? null,
    updatedAt: now,
  };
  if (logEntry) {
    fields['arena.combatLog'] = nextArena.combatLog;
  }
  return {
    nextArena,
    firestoreFields: stripUndefined(fields),
  };
}

// --- Deduplica batch wildRoster (P7-C04) ---

export function mergeWildRosterBatch(
  prevWild: readonly PokemonInstance[],
  incoming: readonly PokemonInstance[],
  maxSize: number = 15,
): PokemonInstance[] {
  const dedupedIncoming: PokemonInstance[] = [];
  const incomingIndexById = new Map<string, number>();
  for (const pkmn of incoming) {
    if (!pkmn || typeof pkmn.instanceId !== 'string' || !pkmn.instanceId.trim()) {
      continue;
    }
    const existingIdx = incomingIndexById.get(pkmn.instanceId);
    if (existingIdx !== undefined) {
      dedupedIncoming[existingIdx] = pkmn;
    } else {
      incomingIndexById.set(pkmn.instanceId, dedupedIncoming.length);
      dedupedIncoming.push(pkmn);
    }
  }

  const seenIds = new Set(incomingIndexById.keys());
  const remainingPrev: PokemonInstance[] = [];
  for (const pkmn of prevWild) {
    if (!pkmn || typeof pkmn.instanceId !== 'string' || !pkmn.instanceId.trim()) {
      continue;
    }
    if (seenIds.has(pkmn.instanceId)) continue;
    seenIds.add(pkmn.instanceId);
    remainingPrev.push(pkmn);
  }

  const limit = Math.max(maxSize, dedupedIncoming.length);
  return [...dedupedIncoming, ...remainingPrev].slice(0, limit);
}

// --- Schieramenti 2v2 / Orde ---

export interface BattleFormationPayload {
  allySideIds: string[];
  foeSideIds: string[];
  battleFormat?: BattleFormat;
  selectedTargetIds?: string[];
  activeRedirections?: TargetRedirectionEffect[];
  attackerId?: string | null;
  defenderId?: string | null;
  activeNpcTrainerId?: string | null;
  turnTracker?: TurnTrackerState;
  pendingEntryAbilities?: PendingEntryAbilityPrompt[];
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string };
}

export function applyBattleFormationInArena(
  arena: ArenaState,
  payload: BattleFormationPayload,
  now: number = Date.now(),
): ArenaState {
  const normalizedArena = normalizeArenaState(arena);
  const syncedBattlefield = syncBattlefieldSides(
    ensureBattlefield(normalizedArena.battlefield),
    payload.allySideIds,
    payload.foeSideIds,
    payload.battleFormat,
  );
  const nextBattlefield = normalizeBattlefieldState({
    ...syncedBattlefield,
    ...(payload.selectedTargetIds !== undefined
      ? { selectedTargetIds: payload.selectedTargetIds }
      : {}),
    ...(payload.activeRedirections !== undefined
      ? { activeRedirections: payload.activeRedirections }
      : {}),
  });

  const nextAllies = nextBattlefield?.allySideIds ?? [];
  const nextFoes = nextBattlefield?.foeSideIds ?? [];
  const nextAttackerId =
    payload.attackerId !== undefined
      ? payload.attackerId
      : nextAllies[0] ?? null;
  const nextDefenderId =
    payload.defenderId !== undefined
      ? payload.defenderId
      : nextFoes[0] ?? null;

  let nextLog = normalizedArena.combatLog ?? [];
  if (payload.logEntry) {
    const entry =
      'id' in payload.logEntry && 'timestamp' in payload.logEntry
        ? payload.logEntry
        : makeLocalLogEntry(
            normalizedArena.round,
            payload.logEntry.kind,
            payload.logEntry.text,
            now,
          );
    nextLog = [entry, ...nextLog].slice(0, 40);
  }

  return {
    ...normalizedArena,
    attackerId: nextAttackerId,
    defenderId: nextDefenderId,
    ...(payload.activeNpcTrainerId !== undefined
      ? { activeNpcTrainerId: payload.activeNpcTrainerId ?? null }
      : {}),
    ...(nextBattlefield ? { battlefield: nextBattlefield } : {}),
    ...(payload.turnTracker
      ? { turnTracker: normalizeTurnTracker(payload.turnTracker, normalizedArena.round) }
      : {}),
    ...(payload.pendingEntryAbilities
      ? {
          pendingEntryAbilities: normalizePendingEntryAbilities(
            payload.pendingEntryAbilities,
          ),
        }
      : {}),
    combatLog: nextLog,
  };
}

export function applyBattleFormationInRoomDoc(
  roomDoc: RoomDocument,
  payload: BattleFormationPayload,
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const nextArena = applyBattleFormationInArena(normalizedDoc.arena, payload, now);
  return {
    nextArena,
    firestoreFields: stripUndefined({
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

// --- Risoluzione Atomica Multi-Bersaglio 1-Tocco ---

export interface MultiTargetResolutionEntry {
  targetRefId: string;
  targetOwnerId?: string;
  updatedPokemon?: PokemonInstance;
  statModifiers?: StatModifiers;
  damageDealt: number;
  koTriggered: boolean;
  dodgedOrBlocked?: boolean;
  absorbedByAbility?: boolean;
  abilityBoostSummary?: string;
}

export interface MultiTargetCombatHitPayload {
  attackerRefId: string;
  attackerOwnerId?: string;
  attackerPatch?: Partial<PokemonInstance>;
  updatedAttacker?: PokemonInstance;
  attackerStatModifiers?: StatModifiers;
  targetResolutions: MultiTargetResolutionEntry[];
  moxieStacksGained?: number;
  battlefieldPatch?: Partial<BattlefieldState>;
  clearReactionBatchId?: string;
  incrementAttackerActions?: number;
  logEntries: CombatLogEntry[];
}

export function applyMultiTargetCombatHitInArena(params: {
  arena: ArenaState;
  payload: MultiTargetCombatHitPayload;
  existingAttacker?: PokemonInstance;
  now?: number;
}): {
  nextArena: ArenaState;
  updatedAttacker?: PokemonInstance;
  updatedTargets: PokemonInstance[];
} {
  const now = params.now ?? Date.now();
  const { payload } = params;
  let nextArena = normalizeArenaState(params.arena);

  // Determine real combat side for attackerRefId (supports defender/foe attackers in 1v1/2v2/Horde)
  const sides = resolveBattleSides(nextArena);
  const attackerRef = payload.attackerRefId;
  const attackerSide: 'attacker' | 'defender' =
    attackerRef === nextArena.defenderId ||
    (attackerRef !== nextArena.attackerId &&
      !sides.allySideIds.includes(attackerRef) &&
      sides.foeSideIds.includes(attackerRef))
      ? 'defender'
      : 'attacker';
  const actorModKey =
    attackerSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const actorChanKey =
    attackerSide === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';

  const clampAndBuildChannels = (
    rawMods: StatModifiers,
  ): { mods: StatModifiers; channels: DetailedStatModifiers } => {
    const mods: StatModifiers = {};
    const channels: DetailedStatModifiers = {};
    for (const [k, v] of Object.entries(rawMods) as Array<
      [keyof StatModifiers, number | undefined]
    >) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      const clamped = Math.max(-3, Math.min(3, Math.trunc(v)));
      mods[k] = clamped;
      channels[k] = {
        buff: Math.max(0, clamped),
        debuff: Math.max(0, -clamped),
      };
    }
    return { mods, channels };
  };

  // Attacker pokemon patch
  let updatedAttacker: PokemonInstance | undefined;
  if (payload.updatedAttacker) {
    updatedAttacker = normalizePokemonInstance(payload.updatedAttacker);
  } else if (payload.attackerPatch && params.existingAttacker) {
    updatedAttacker = normalizePokemonInstance({
      ...params.existingAttacker,
      ...payload.attackerPatch,
    });
  }

  // Attacker stat modifiers & Moxie stack via non-stacking Pokérole channels on real side
  if (payload.attackerStatModifiers) {
    const built = clampAndBuildChannels(payload.attackerStatModifiers);
    nextArena = {
      ...nextArena,
      [actorModKey]: built.mods,
      [actorChanKey]: built.channels,
    };
  } else if (payload.moxieStacksGained && payload.moxieStacksGained > 0) {
    const stacks = Math.floor(payload.moxieStacksGained);
    nextArena = applyStatDeltaMapWithAbilities({
      arena: nextArena,
      targetSide: attackerSide,
      targetPokemon: updatedAttacker ?? params.existingAttacker,
      changes: { strength: stacks },
      isSelfInflicted: true,
      logs: [],
    });
  }

  // Collect updated target pokemons and sync matching primary slot modifiers & channels
  const updatedTargets: PokemonInstance[] = [];
  for (const target of payload.targetResolutions) {
    if (target.updatedPokemon) {
      updatedTargets.push(normalizePokemonInstance(target.updatedPokemon));
    }
    if (
      target.statModifiers &&
      (target.targetRefId === nextArena.defenderId ||
        target.targetRefId === nextArena.attackerId)
    ) {
      const targetSide: 'attacker' | 'defender' =
        target.targetRefId === nextArena.attackerId ? 'attacker' : 'defender';
      const targetModKey =
        targetSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
      const targetChanKey =
        targetSide === 'attacker'
          ? 'attackerModifierChannels'
          : 'defenderModifierChannels';
      const built = clampAndBuildChannels(target.statModifiers);
      nextArena = {
        ...nextArena,
        [targetModKey]: built.mods,
        [targetChanKey]: built.channels,
      };
    }
  }

  // Single battlefield patch for the whole batch
  if (payload.battlefieldPatch) {
    const mergedField = normalizeBattlefieldState({
      ...ensureBattlefield(nextArena.battlefield),
      ...payload.battlefieldPatch,
    });
    if (mergedField) {
      nextArena = {
        ...nextArena,
        battlefield: mergedField,
      };
    }
  }

  // Clear pendingReactions batch if requested
  if (payload.clearReactionBatchId !== undefined) {
    nextArena = clearPendingReactionBatchInArena(
      nextArena,
      payload.clearReactionBatchId,
      undefined,
      now,
    );
  }

  // Increment attacker actionsUsed in turnTracker ONCE for the whole multi-target move
  if (payload.incrementAttackerActions && payload.incrementAttackerActions > 0) {
    const trackerRes = incrementTurnTrackerActionsForRef(
      nextArena.turnTracker,
      payload.attackerRefId,
      payload.incrementAttackerActions,
    );
    if (trackerRes.nextTracker) {
      nextArena = {
        ...nextArena,
        turnTracker: trackerRes.nextTracker,
      };
    }
  }

  // Prepend log entries
  if (payload.logEntries.length > 0) {
    nextArena = {
      ...nextArena,
      combatLog: [...payload.logEntries, ...(nextArena.combatLog ?? [])].slice(0, 40),
    };
  }

  return {
    nextArena,
    ...(updatedAttacker ? { updatedAttacker } : {}),
    updatedTargets,
  };
}

export function applyMultiTargetCombatHitInRoomDoc(
  roomDoc: RoomDocument,
  payload: MultiTargetCombatHitPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  updatedAttacker?: PokemonInstance;
  updatedTargets: PokemonInstance[];
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const combatants = buildRoomCombatants(normalizedDoc, '');
  const existingAttacker = resolveRoomCombatant(
    combatants,
    payload.attackerRefId,
  )?.pokemon;

  const res = applyMultiTargetCombatHitInArena({
    arena: normalizedDoc.arena,
    payload,
    existingAttacker,
    now,
  });

  const pokemonsToSync: PokemonInstance[] = [];
  if (res.updatedAttacker) pokemonsToSync.push(res.updatedAttacker);
  pokemonsToSync.push(...res.updatedTargets);

  const syncRes =
    pokemonsToSync.length > 0
      ? syncPokemonsAcrossRoomDoc(normalizedDoc, pokemonsToSync, patchId, now)
      : { firestoreFields: {} };

  return {
    nextArena: res.nextArena,
    ...(res.updatedAttacker ? { updatedAttacker: res.updatedAttacker } : {}),
    updatedTargets: res.updatedTargets,
    firestoreFields: stripUndefined({
      ...syncRes.firestoreFields,
      arena: res.nextArena,
      updatedAt: now,
    }),
  };
}

// --- Subentro Coordinato Multi-KO 1-Clic ---

export interface MultiKoReplacementEntry {
  side: BattleSide;
  replacedRefId: string;
  replacementRefId: string;
  replacementDisplayName: string;
  replacementBaseInitiative: number;
  replacementOwnerId?: string;
  isPivot?: boolean;
  outgoingPokemon?: PokemonInstance;
  updatedReplacementPokemon?: PokemonInstance;
}

export interface MultiKoReplacementsPayload {
  replacements: MultiKoReplacementEntry[];
  entryAbilityPrompts?: PendingEntryAbilityPrompt[];
  logEntries?: CombatLogEntry[];
  trickRoomActive?: boolean;
}

export function applyMultiKoReplacementsInArena(
  arena: ArenaState,
  payload: MultiKoReplacementsPayload,
): {
  nextArena: ArenaState;
  updatedPokemons: PokemonInstance[];
} {
  const normalizedArena = normalizeArenaState(arena);
  const sides = resolveBattleSides(normalizedArena);
  let allySideIds = [...sides.allySideIds];
  let foeSideIds = [...sides.foeSideIds];
  let nextAttackerId = normalizedArena.attackerId;
  let nextDefenderId = normalizedArena.defenderId;
  let resetAttackerPrimary = false;
  let resetDefenderPrimary = false;
  let nextTracker: TurnTrackerState = normalizedArena.turnTracker
    ? normalizeTurnTracker(normalizedArena.turnTracker, normalizedArena.round)
    : createDefaultTurnTracker(normalizedArena.round);
  const updatedPokemons: PokemonInstance[] = [];
  const replacedToReplacement = new Map<string, string>();
  const replacementIds = new Set(
    payload.replacements.map((r) => r.replacementRefId),
  );

  for (const rep of payload.replacements) {
    replacedToReplacement.set(rep.replacedRefId, rep.replacementRefId);
    if (rep.side === 'ally') {
      const idx = allySideIds.indexOf(rep.replacedRefId);
      if (idx !== -1) {
        allySideIds[idx] = rep.replacementRefId;
      } else if (!allySideIds.includes(rep.replacementRefId)) {
        allySideIds.push(rep.replacementRefId);
      }
      if (nextAttackerId === rep.replacedRefId) {
        nextAttackerId = rep.replacementRefId;
        resetAttackerPrimary = true;
      }
      if (nextDefenderId === rep.replacedRefId) {
        nextDefenderId = null;
        resetDefenderPrimary = true;
      }
    } else {
      const idx = foeSideIds.indexOf(rep.replacedRefId);
      if (idx !== -1) {
        foeSideIds[idx] = rep.replacementRefId;
      } else if (!foeSideIds.includes(rep.replacementRefId)) {
        foeSideIds.push(rep.replacementRefId);
      }
      if (nextDefenderId === rep.replacedRefId) {
        nextDefenderId = rep.replacementRefId;
        resetDefenderPrimary = true;
      }
      if (nextAttackerId === rep.replacedRefId) {
        nextAttackerId = null;
        resetAttackerPrimary = true;
      }
    }

    const switchRes = replaceCombatantOnSwitch(
      nextTracker,
      rep.replacedRefId,
      {
        refId: rep.replacementRefId,
        displayName: rep.replacementDisplayName,
        baseInitiative: rep.replacementBaseInitiative,
        side: rep.side === 'ally' ? 'players' : 'foes',
        ...(rep.replacementOwnerId ? { ownerId: rep.replacementOwnerId } : {}),
      },
      {
        isPivot: Boolean(rep.isPivot),
        trickRoomActive: payload.trickRoomActive,
      },
    );
    nextTracker = switchRes.tracker;

    if (rep.outgoingPokemon) {
      updatedPokemons.push(cleanPokemonOnSwitchOut(rep.outgoingPokemon));
    }
    if (rep.updatedReplacementPokemon) {
      updatedPokemons.push(normalizePokemonInstance(rep.updatedReplacementPokemon));
    }
  }

  // Purge any obsolete replacedRefId lingering across sides, primary slots, redirections, and tracker
  const obsoleteReplacedSet = new Set(
    Array.from(replacedToReplacement.keys()).filter(
      (id) => !replacementIds.has(id),
    ),
  );
  allySideIds = Array.from(
    new Set(allySideIds.filter((id) => !obsoleteReplacedSet.has(id))),
  );
  foeSideIds = Array.from(
    new Set(foeSideIds.filter((id) => !obsoleteReplacedSet.has(id))),
  );

  if (nextAttackerId && obsoleteReplacedSet.has(nextAttackerId)) {
    nextAttackerId = allySideIds[0] ?? null;
    resetAttackerPrimary = true;
  }
  if (nextDefenderId && obsoleteReplacedSet.has(nextDefenderId)) {
    nextDefenderId = foeSideIds[0] ?? null;
    resetDefenderPrimary = true;
  }
  const resolvedAttackerId = nextAttackerId ?? allySideIds[0] ?? null;
  const resolvedDefenderId = nextDefenderId ?? foeSideIds[0] ?? null;
  if (resolvedAttackerId !== normalizedArena.attackerId) {
    resetAttackerPrimary = true;
  }
  if (resolvedDefenderId !== normalizedArena.defenderId) {
    resetDefenderPrimary = true;
  }

  if (obsoleteReplacedSet.size > 0) {
    const cleanedEntries = nextTracker.entries.filter(
      (entry) => !obsoleteReplacedSet.has(entry.refId),
    );
    const nextActiveTurnRefId =
      nextTracker.activeTurnRefId &&
      obsoleteReplacedSet.has(nextTracker.activeTurnRefId)
        ? replacedToReplacement.get(nextTracker.activeTurnRefId) ??
          cleanedEntries[0]?.refId ??
          null
        : nextTracker.activeTurnRefId;
    nextTracker = {
      ...nextTracker,
      entries: cleanedEntries,
      activeTurnRefId: nextActiveTurnRefId,
    };
  }

  const prevBattlefield = ensureBattlefield(normalizedArena.battlefield);
  const cleanedSelectedTargets = (prevBattlefield.selectedTargetIds ?? []).map(
    (id) => replacedToReplacement.get(id) ?? id,
  );
  const cleanedRedirections = (prevBattlefield.activeRedirections ?? []).filter(
    (r) => !obsoleteReplacedSet.has(r.refId),
  );
  const syncedBattlefield = normalizeBattlefieldState(
    syncBattlefieldSides(
      {
        ...prevBattlefield,
        selectedTargetIds: cleanedSelectedTargets,
        activeRedirections: cleanedRedirections,
      },
      allySideIds,
      foeSideIds,
      sides.format,
    ),
  );

  const nextEntryQueue = payload.entryAbilityPrompts?.length
    ? enqueueEntryAbilityPrompts(
        normalizedArena.pendingEntryAbilities,
        payload.entryAbilityPrompts,
      )
    : normalizedArena.pendingEntryAbilities ?? [];

  const nextLog = payload.logEntries?.length
    ? [...payload.logEntries, ...(normalizedArena.combatLog ?? [])].slice(0, 40)
    : normalizedArena.combatLog ?? [];

  const nextArena: ArenaState = {
    ...normalizedArena,
    attackerId: resolvedAttackerId,
    defenderId: resolvedDefenderId,
    ...(resetAttackerPrimary
      ? {
          attackerModifiers: {},
          attackerModifierChannels: {},
          attackerActionNumber: 1,
        }
      : {}),
    ...(resetDefenderPrimary
      ? {
          defenderModifiers: {},
          defenderModifierChannels: {},
          defenderActionNumber: 1,
        }
      : {}),
    ...(syncedBattlefield ? { battlefield: syncedBattlefield } : {}),
    turnTracker: nextTracker,
    pendingEntryAbilities: nextEntryQueue,
    combatLog: nextLog,
  };

  return {
    nextArena,
    updatedPokemons,
  };
}

export function deployMultiKoReplacementsInRoomDoc(
  roomDoc: RoomDocument,
  payload: MultiKoReplacementsPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  updatedPokemons: PokemonInstance[];
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const res = applyMultiKoReplacementsInArena(normalizedDoc.arena, payload);
  const combatants = buildRoomCombatants(normalizedDoc, '');

  const findNpcPokemonByRef = (refId: string): PokemonInstance | undefined => {
    const parsed = parseCombatantRef(refId);
    const targetId = parsed?.instanceId ?? refId;
    for (const npc of normalizedDoc.npcRoster ?? []) {
      const found = (npc.team ?? []).find((m) => m.instanceId === targetId);
      if (found) return found;
    }
    return undefined;
  };

  const incomingInstanceIds = new Set<string>();
  const npcReplacementsToEnsureInWild: PokemonInstance[] = [];
  const outgoingCleaned: PokemonInstance[] = [];

  for (const rep of payload.replacements) {
    const parsedRep = parseCombatantRef(rep.replacementRefId);
    const repInstanceId =
      rep.updatedReplacementPokemon?.instanceId ??
      parsedRep?.instanceId ??
      rep.replacementRefId;
    incomingInstanceIds.add(repInstanceId);

    const npcMon = findNpcPokemonByRef(rep.replacementRefId);
    if (npcMon) {
      const canonicalIncoming = normalizePokemonInstance(
        rep.updatedReplacementPokemon ?? cleanPokemonOnSwitchOut(npcMon),
      );
      npcReplacementsToEnsureInWild.push(canonicalIncoming);
    }
  }

  for (const rep of payload.replacements) {
    const outgoingMon =
      rep.outgoingPokemon ??
      resolveRoomCombatant(combatants, rep.replacedRefId)?.pokemon ??
      findNpcPokemonByRef(rep.replacedRefId);
    if (outgoingMon && !incomingInstanceIds.has(outgoingMon.instanceId)) {
      outgoingCleaned.push(cleanPokemonOnSwitchOut(outgoingMon));
    }
  }

  const combinedById = new Map<string, PokemonInstance>();
  for (const p of outgoingCleaned) {
    combinedById.set(p.instanceId, p);
  }
  for (const p of npcReplacementsToEnsureInWild) {
    combinedById.set(p.instanceId, p);
  }
  for (const p of res.updatedPokemons) {
    combinedById.set(p.instanceId, p);
  }
  const allUpdatedPokemons = Array.from(combinedById.values());

  const syncRes =
    allUpdatedPokemons.length > 0
      ? syncPokemonsAcrossRoomDoc(
          normalizedDoc,
          allUpdatedPokemons,
          patchId,
          now,
        )
      : {
          wildRoster: normalizedDoc.wildRoster,
          firestoreFields: {} as Record<string, unknown>,
        };

  const nextWildRoster = [...syncRes.wildRoster];
  let wildAddedFromNpc = false;
  for (const npcIncoming of npcReplacementsToEnsureInWild) {
    if (!nextWildRoster.some((w) => w.instanceId === npcIncoming.instanceId)) {
      nextWildRoster.push(npcIncoming);
      wildAddedFromNpc = true;
    }
  }

  return {
    nextArena: res.nextArena,
    updatedPokemons: allUpdatedPokemons,
    firestoreFields: stripUndefined({
      ...syncRes.firestoreFields,
      ...(wildAddedFromNpc ? { wildRoster: nextWildRoster } : {}),
      arena: res.nextArena,
      updatedAt: now,
    }),
  };
}

// ---------------------------------------------------------------------------
// v3.0.0 Blocco 3.0-C: Staffetta, Raccattapalle, Campagna, Gare & Snapshot
// ---------------------------------------------------------------------------

function buildSyntheticTrainerFromRoomPlayer(entry: RoomPlayerEntry): Trainer {
  return normalizeTrainer({
    name: entry.trainerName,
    rank: entry.trainerRank,
    money: entry.money ?? DEFAULT_ROOM_PLAYER_MONEY,
    inventory: entry.inventory ?? {},
    megaCharges: entry.megaCharges ?? 10,
    pcBox: entry.pcBox ?? [],
    pokedex: entry.pokedex,
    eggs: entry.eggs,
    ribbons: entry.ribbons,
    badges: entry.badges ?? 0,
    badgeList: entry.badgeList ?? [],
  });
}

export function applyBatonPassSwitchInArena(params: {
  arena: ArenaState;
  side: 'attacker' | 'defender';
  outgoingPokemon: PokemonInstance;
  incomingPokemon: PokemonInstance;
  incomingRefId: string;
  batonPassPayload?: BatonPassPayload;
  now?: number;
}): {
  nextArena: ArenaState;
  updatedOutgoing: PokemonInstance;
  updatedIncoming: PokemonInstance;
  payload: BatonPassPayload;
  logEntry: CombatLogEntry;
} {
  const now = params.now ?? Date.now();
  const arena = normalizeArenaState(params.arena);
  const modKey =
    params.side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const chanKey =
    params.side === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';
  const idKey = params.side === 'attacker' ? 'attackerId' : 'defenderId';
  const actionKey =
    params.side === 'attacker' ? 'attackerActionNumber' : 'defenderActionNumber';
  const outgoingRefId = arena[idKey];

  const payload =
    params.batonPassPayload ??
    extractBatonPassPayload(
      params.outgoingPokemon,
      arena[modKey] ?? {},
      arena[chanKey],
    );

  const applied = applyBatonPassPayload(params.incomingPokemon, payload);
  const cleanedOutgoing = cleanPokemonOnSwitchOut(params.outgoingPokemon);
  const logEntry = makeLocalLogEntry(
    arena.round,
    'status',
    `🔁 ${applied.logNotesIt.join(' ')}`,
    now,
  );

  let nextTracker = arena.turnTracker;
  if (arena.turnTracker?.active && outgoingRefId) {
    const parsedIn = parseCombatantRef(params.incomingRefId);
    const incomingBaseInitiative =
      (params.incomingPokemon.attributes.dexterity ?? 1) +
      (params.incomingPokemon.skills?.alert ?? 0);
    const switchRes = replaceCombatantOnSwitch(
      arena.turnTracker,
      outgoingRefId,
      {
        refId: params.incomingRefId,
        displayName: params.incomingPokemon.nickname,
        baseInitiative: incomingBaseInitiative,
        side: params.side === 'attacker' ? 'players' : 'foes',
        ...(parsedIn && parsedIn.ownerId !== 'wild'
          ? { ownerId: parsedIn.ownerId }
          : {}),
      },
      { isPivot: true },
    );
    nextTracker = switchRes.tracker;
  }

  const sides = resolveBattleSides(arena);
  let allySideIds = [...sides.allySideIds];
  let foeSideIds = [...sides.foeSideIds];
  if (params.side === 'attacker') {
    if (outgoingRefId && allySideIds.includes(outgoingRefId)) {
      allySideIds = allySideIds.map((id) =>
        id === outgoingRefId ? params.incomingRefId : id,
      );
    } else if (!allySideIds.includes(params.incomingRefId)) {
      allySideIds = [params.incomingRefId, ...allySideIds];
    }
  } else {
    if (outgoingRefId && foeSideIds.includes(outgoingRefId)) {
      foeSideIds = foeSideIds.map((id) =>
        id === outgoingRefId ? params.incomingRefId : id,
      );
    } else if (!foeSideIds.includes(params.incomingRefId)) {
      foeSideIds = [params.incomingRefId, ...foeSideIds];
    }
  }
  const nextBattlefield = normalizeBattlefieldState(
    syncBattlefieldSides(
      ensureBattlefield(arena.battlefield),
      allySideIds,
      foeSideIds,
      sides.format,
    ),
  );

  const nextArena: ArenaState = {
    ...arena,
    [idKey]: params.incomingRefId,
    [actionKey]: 1,
    [modKey]: applied.nextModifiers,
    ...(applied.nextModifierChannels
      ? { [chanKey]: applied.nextModifierChannels }
      : { [chanKey]: {} }),
    ...(nextBattlefield ? { battlefield: nextBattlefield } : {}),
    ...(nextTracker ? { turnTracker: nextTracker } : {}),
    combatLog: [logEntry, ...(arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    nextArena,
    updatedOutgoing: cleanedOutgoing,
    updatedIncoming: applied.updatedPokemon,
    payload,
    logEntry,
  };
}

export function recordBallFetchInArena(
  arena: ArenaState,
  refId: string,
): ArenaState {
  const normalized = normalizeArenaState(arena);
  const bf = ensureBattlefield(normalized.battlefield);
  const existing = normalizeStringIdArray(bf.ballFetchTriggeredByRefIds);
  if (!refId.trim() || existing.includes(refId)) {
    return normalized;
  }
  return {
    ...normalized,
    battlefield: {
      ...bf,
      ballFetchTriggeredByRefIds: [...existing, refId],
    },
  };
}

export function applyPokedexMarkInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string | 'all',
  marks: { seenSpeciesIds?: readonly string[]; caughtSpeciesIds?: readonly string[] },
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  updatedPlayerIds: string[];
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const playerIds =
    targetPlayerId === 'all'
      ? Object.keys(normalized.players)
      : normalized.players[targetPlayerId]
        ? [targetPlayerId]
        : [];

  const firestoreFields: Record<string, unknown> = {};
  const seen = marks.seenSpeciesIds ?? [];
  const caught = marks.caughtSpeciesIds ?? [];

  for (const pid of playerIds) {
    const entry = normalized.players[pid];
    let nextDex = normalizePokedexTracker(entry.pokedex);
    if (seen.length > 0) {
      nextDex = markSpeciesSeen(nextDex, seen);
    }
    if (caught.length > 0) {
      nextDex = markSpeciesCaught(nextDex, caught);
    }
    firestoreFields[`players.${pid}.pokedex`] = nextDex;
    firestoreFields[`players.${pid}.updatedAt`] = now;
    firestoreFields[`players.${pid}.lastPatchId`] = patchId;
  }

  if (playerIds.length > 0) {
    firestoreFields.updatedAt = now;
  }

  return {
    updatedPlayerIds: playerIds,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export function applyAwardBadgeInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  badgeName: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  added: boolean;
  totalBadges: number;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[targetPlayerId];
  if (!entry) return { ok: false, added: false, totalBadges: 0 };

  const res = awardTrainerBadge(buildSyntheticTrainerFromRoomPlayer(entry), badgeName);
  const logEntry = res.added
    ? makeLocalLogEntry(
        normalized.arena.round,
        'info',
        `🏅 ${entry.trainerName} ottiene la Medaglia: ${badgeName.trim()}!`,
        now,
      )
    : undefined;
  const nextArena = logEntry
    ? {
        ...normalized.arena,
        combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
      }
    : normalized.arena;

  return {
    ok: true,
    added: res.added,
    totalBadges: res.totalBadges,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.badges`]: res.totalBadges,
      [`players.${targetPlayerId}.badgeList`]: res.trainer.badgeList ?? [],
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      ...(logEntry ? { arena: nextArena } : {}),
      updatedAt: now,
    }),
  };
}

export function applyAwardRibbonInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  ribbonName: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  added: boolean;
  totalRibbons: number;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[targetPlayerId];
  if (!entry) return { ok: false, added: false, totalRibbons: 0 };

  const res = awardTrainerRibbon(buildSyntheticTrainerFromRoomPlayer(entry), ribbonName);
  const logEntry = res.added
    ? makeLocalLogEntry(
        normalized.arena.round,
        'info',
        `🎀 ${entry.trainerName} conquista il Fiocco: ${ribbonName.trim()}!`,
        now,
      )
    : undefined;
  const nextArena = logEntry
    ? {
        ...normalized.arena,
        combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
      }
    : normalized.arena;

  return {
    ok: true,
    added: res.added,
    totalRibbons: res.totalRibbons,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.ribbons`]: res.trainer.ribbons ?? [],
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      ...(logEntry ? { arena: nextArena } : {}),
      updatedAt: now,
    }),
  };
}

export function applyStartExtendedCheckInRoomDoc(
  roomDoc: RoomDocument,
  input: CreateExtendedCheckInput,
  now: number = Date.now(),
): {
  extendedCheck: ExtendedCheckState;
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const extendedCheck = createExtendedCheck({ ...input, now });
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🧭 Nuova Prova Estesa: "${extendedCheck.title}" (0/${extendedCheck.targetSuccesses} successi).`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };
  return {
    extendedCheck,
    firestoreFields: stripUndefined({
      extendedCheck,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyExtendedCheckContributionInRoomDoc(
  roomDoc: RoomDocument,
  contribution: Omit<ExtendedCheckContribution, 'id' | 'round' | 'timestamp'> & {
    id?: string;
    round?: number;
    timestamp?: number;
  },
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  extendedCheck: ExtendedCheckState | null;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  if (!normalized.extendedCheck) {
    return { ok: false, extendedCheck: null };
  }
  if (normalized.extendedCheck.status !== 'active') {
    return {
      ok: false,
      reason: 'La Prova Estesa è già conclusa.',
      extendedCheck: normalized.extendedCheck,
    };
  }
  const safeSuccesses = Math.max(0, sanitizeFiniteInt(contribution.successes));
  const safeDiceRolled = Math.max(0, sanitizeFiniteInt(contribution.diceRolled));
  const safeRound =
    contribution.round !== undefined
      ? Math.max(1, sanitizeFiniteInt(contribution.round))
      : undefined;
  const extendedCheck = addExtendedCheckContribution(normalized.extendedCheck, {
    ...contribution,
    successes: safeSuccesses,
    diceRolled: safeDiceRolled,
    ...(safeRound !== undefined ? { round: safeRound } : {}),
    timestamp: contribution.timestamp ?? now,
  });
  const outcomeNote =
    extendedCheck.status === 'succeeded' && normalized.extendedCheck.status === 'active'
      ? ' ✅ Obiettivo raggiunto!'
      : '';
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🧭 ${contribution.actorName} contribuisce +${safeSuccesses} successi a "${extendedCheck.title}" (${extendedCheck.currentSuccesses}/${extendedCheck.targetSuccesses}).${outcomeNote}`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };
  return {
    ok: true,
    extendedCheck,
    firestoreFields: stripUndefined({
      extendedCheck,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyAdvanceExtendedCheckRoundInRoomDoc(
  roomDoc: RoomDocument,
  now: number = Date.now(),
): {
  ok: boolean;
  extendedCheck: ExtendedCheckState | null;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  if (!normalized.extendedCheck) {
    return { ok: false, extendedCheck: null };
  }
  const extendedCheck = advanceExtendedCheckRound(normalized.extendedCheck, now);
  const failNote =
    extendedCheck.status === 'failed' && normalized.extendedCheck.status === 'active'
      ? ' ❌ Tempo scaduto!'
      : '';
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🧭 Prova Estesa "${extendedCheck.title}": Round ${extendedCheck.currentRound}.${failNote}`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };
  return {
    ok: true,
    extendedCheck,
    firestoreFields: stripUndefined({
      extendedCheck,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyCloseExtendedCheckInRoomDoc(
  roomDoc: RoomDocument,
  forcedStatus?: 'succeeded' | 'failed',
  now: number = Date.now(),
): {
  ok: boolean;
  extendedCheck: ExtendedCheckState | null;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  if (!normalized.extendedCheck) {
    return { ok: false, extendedCheck: null };
  }
  const extendedCheck = closeExtendedCheck(normalized.extendedCheck, forcedStatus, now);
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🧭 Prova Estesa "${extendedCheck.title}" chiusa: ${extendedCheck.status === 'succeeded' ? 'Successo' : 'Fallimento'}.`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };
  return {
    ok: true,
    extendedCheck,
    firestoreFields: stripUndefined({
      extendedCheck,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyManualNewDayTickInRoomDoc(
  roomDoc: RoomDocument,
  payload: {
    targetPlayerIds: readonly string[];
    options: ManualNewDayOptions;
    speciesMap: Record<string, PokemonSpecies>;
    itemsMap?: Record<string, ItemData>;
    daycareIdsByPlayer?: Record<string, string[]>;
    rng?: () => number;
  },
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  applied: boolean;
  report: RoomManualNewDayReport;
  updatedPlayerIds: string[];
  nextSceneClock: SceneClock;
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const opts = payload.options;
  const safeDays = sanitizeFiniteInt(opts.days);
  const prevClock: SceneClock = normalized.sceneClock ?? {
    ...DEFAULT_SCENE_CLOCK,
  };
  const emptyOutcome: ManualNewDayReport['trainerOutcome'] = {
    trainerName: '',
    restApplied: false,
    keyStoneRecharged: false,
    rationsConsumed: 0,
    lethalHealedCount: 0,
    honeyGatherPokedollars: 0,
    pickupFinds: [],
    daycarePaByPokemonId: {},
    readyToHatchEggIds: [],
    regeneratorHealedByPokemonId: {},
    warningsIt: [],
  };

  if (safeDays <= 0) {
    return {
      applied: false,
      report: {
        daysAdvanced: 0,
        summaryLinesIt: ['Nessun giorno avanzato (days <= 0).'],
        readyToHatchEggIds: [],
        pickupFinds: [],
        honeyGatherPokedollars: 0,
        daycarePaByPokemonId: {},
        rationsConsumed: 0,
        warningsIt: [],
        trainerOutcome: emptyOutcome,
        trainerOutcomesByPlayer: {},
      },
      updatedPlayerIds: [],
      nextSceneClock: prevClock,
      firestoreFields: {},
    };
  }

  const nextSceneClock: SceneClock = {
    ...prevClock,
    day: prevClock.day + safeDays,
  };

  const firestoreFields: Record<string, unknown> = {
    sceneClock: nextSceneClock,
    updatedAt: now,
  };
  const summaryLinesIt: string[] = [];
  const warningsIt: string[] = [];
  const readyToHatchEggIds: string[] = [];
  const pickupFinds: ManualNewDayReport['pickupFinds'] = [];
  const daycarePaByPokemonId: Record<string, number> = {};
  const trainerOutcomesByPlayer: Record<
    string,
    ManualNewDayReport['trainerOutcome']
  > = {};
  let honeyGatherPokedollars = 0;
  let rationsConsumed = 0;
  let lastOutcome: ManualNewDayReport['trainerOutcome'] = emptyOutcome;

  const uniqueTargetPlayerIds = Array.from(new Set(payload.targetPlayerIds));
  const updatedPlayerIds: string[] = [];
  for (const pid of uniqueTargetPlayerIds) {
    const entry = normalized.players[pid];
    if (!entry) continue;
    const tick = executeManualNewDayTick({
      trainer: buildSyntheticTrainerFromRoomPlayer(entry),
      team: entry.team,
      pcBox: entry.pcBox ?? [],
      daycareIds: payload.daycareIdsByPlayer?.[pid] ?? [],
      speciesMap: payload.speciesMap,
      itemsMap: payload.itemsMap,
      defenseMode: normalized.defenseMode,
      options: { ...opts, days: safeDays },
      rng: payload.rng,
    });
    updatedPlayerIds.push(pid);
    firestoreFields[`players.${pid}.team`] = tick.team;
    firestoreFields[`players.${pid}.pcBox`] = tick.pcBox;
    firestoreFields[`players.${pid}.money`] = tick.trainer.money;
    firestoreFields[`players.${pid}.inventory`] = tick.trainer.inventory ?? {};
    firestoreFields[`players.${pid}.megaCharges`] = tick.trainer.megaCharges ?? 10;
    firestoreFields[`players.${pid}.eggs`] = tick.trainer.eggs ?? [];
    firestoreFields[`players.${pid}.updatedAt`] = now;
    firestoreFields[`players.${pid}.lastPatchId`] = patchId;

    honeyGatherPokedollars += tick.report.honeyGatherPokedollars;
    rationsConsumed += tick.report.rationsConsumed;
    readyToHatchEggIds.push(...tick.report.readyToHatchEggIds);
    pickupFinds.push(...tick.report.pickupFinds);
    Object.assign(daycarePaByPokemonId, tick.report.daycarePaByPokemonId);
    warningsIt.push(...tick.report.warningsIt.map((w) => `[${entry.trainerName}] ${w}`));
    summaryLinesIt.push(
      `${entry.trainerName}: ${tick.report.summaryLinesIt.join(' • ')}`,
    );
    trainerOutcomesByPlayer[pid] = tick.report.trainerOutcome;
    lastOutcome = tick.report.trainerOutcome;
  }

  const report: RoomManualNewDayReport = {
    daysAdvanced: safeDays,
    summaryLinesIt:
      summaryLinesIt.length > 0
        ? summaryLinesIt
        : [`Avanzato di ${safeDays} giorn${safeDays === 1 ? 'o' : 'i'}.`],
    readyToHatchEggIds,
    pickupFinds,
    honeyGatherPokedollars,
    daycarePaByPokemonId,
    rationsConsumed,
    warningsIt,
    trainerOutcome: lastOutcome,
    trainerOutcomesByPlayer,
  };

  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🌅 Giorno ${nextSceneClock.day}: ${report.summaryLinesIt.join(' | ')}`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };

  firestoreFields.lastNewDayReport = report;
  firestoreFields.arena = nextArena;

  return {
    applied: true,
    report,
    updatedPlayerIds,
    nextSceneClock,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export function applyAddEggInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  input: { speciesId?: string; label: string; totalDays?: number; notes?: string },
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  egg?: PokemonEgg;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[targetPlayerId];
  if (!entry) return { ok: false };
  const egg = createPokemonEgg({ ...input, now });
  const nextEggs = [...(entry.eggs ?? []), egg];
  return {
    ok: true,
    egg,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.eggs`]: nextEggs,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export function applyRemoveEggInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  eggId: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[targetPlayerId];
  if (!entry) return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  const prevEggs = entry.eggs ?? [];
  const nextEggs = prevEggs.filter((e) => e.id !== eggId);
  if (nextEggs.length === prevEggs.length) {
    return { ok: false, reason: 'Uovo non trovato.' };
  }
  return {
    ok: true,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.eggs`]: nextEggs,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export function applyAdjustEggDaysInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  eggId: string,
  delta: number,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  egg?: PokemonEgg;
  reason?: string;
  firestoreFields?: Record<string, unknown>;
} {
  if (!Number.isFinite(delta)) {
    return { ok: false, reason: 'Variazione giorni non valida.' };
  }
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[targetPlayerId];
  if (!entry) return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  const prevEggs = entry.eggs ?? [];
  let updatedEgg: PokemonEgg | undefined;
  const safeDelta = Math.trunc(delta);
  const nextEggs = prevEggs.map((egg) => {
    if (egg.id !== eggId) return egg;
    const nextDays = Math.min(60, Math.max(0, egg.daysRemaining + safeDelta));
    const nextTotal = Math.min(60, Math.max(egg.totalDays, nextDays, 1));
    updatedEgg = {
      ...egg,
      daysRemaining: nextDays,
      totalDays: nextTotal,
    };
    return updatedEgg;
  });
  if (!updatedEgg) {
    return { ok: false, reason: 'Uovo non trovato.' };
  }
  return {
    ok: true,
    egg: updatedEgg,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.eggs`]: nextEggs,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export function applyHatchEggInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  eggId: string,
  species: PokemonSpecies,
  movesMap?: Record<string, MoveData>,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  destination?: CaughtPokemonDestination;
  hatchedPokemon?: PokemonInstance;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[targetPlayerId];
  if (!entry) return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  const egg = (entry.eggs ?? []).find((e) => e.id === eggId);
  if (!egg) return { ok: false, reason: 'Uovo non trovato.' };

  const hatched = buildHatchedPokemonFromEgg(egg, species, {
    defenseMode: normalized.defenseMode,
    movesMap,
  });
  const listRes = addCaughtOrObtainedPokemonToLists(
    entry.team,
    entry.pcBox ?? [],
    hatched,
  );
  const nextEggs = (entry.eggs ?? []).filter((e) => e.id !== eggId);
  const nextPokedex = markSpeciesCaught(entry.pokedex, species.id);
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🥚 L'uovo di ${entry.trainerName} si è schiuso: è nato ${hatched.nickname} (${species.name})!`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    ok: true,
    destination: listRes.destination,
    hatchedPokemon: hatched,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.eggs`]: nextEggs,
      [`players.${targetPlayerId}.team`]: listRes.team,
      [`players.${targetPlayerId}.pcBox`]: listRes.pcBox,
      [`players.${targetPlayerId}.pokedex`]: nextPokedex,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyPokemonCenterHealInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerIds: readonly string[],
  options: {
    speciesMap: Record<string, PokemonSpecies>;
    includePcBox?: boolean;
    rechargeKeyStone?: boolean;
  },
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  healedPlayerIds: string[];
  totalHealedCount: number;
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const firestoreFields: Record<string, unknown> = { updatedAt: now };
  const healedPlayerIds: string[] = [];
  let totalHealedCount = 0;

  const uniqueTargetPlayerIds = Array.from(new Set(targetPlayerIds));
  for (const pid of uniqueTargetPlayerIds) {
    const entry = normalized.players[pid];
    if (!entry) continue;
    const res = applyPokemonCenterHeal({
      trainer: buildSyntheticTrainerFromRoomPlayer(entry),
      team: entry.team,
      pcBox: entry.pcBox ?? [],
      speciesMap: options.speciesMap,
      defenseMode: normalized.defenseMode,
      includePcBox: options.includePcBox,
      rechargeKeyStone: options.rechargeKeyStone,
    });
    healedPlayerIds.push(pid);
    totalHealedCount += res.healedCount;
    const playerPatchId =
      patchId && patchId !== entry.lastPatchId ? patchId : generatePatchId();
    firestoreFields[`players.${pid}.team`] = res.team;
    firestoreFields[`players.${pid}.pcBox`] = res.pcBox;
    firestoreFields[`players.${pid}.megaCharges`] = res.trainer.megaCharges ?? 10;
    firestoreFields[`players.${pid}.updatedAt`] = now;
    firestoreFields[`players.${pid}.lastPatchId`] = playerPatchId;
  }

  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🏥 Centro Pokémon: curati ${totalHealedCount} Pokémon per ${healedPlayerIds.length} allenator${healedPlayerIds.length === 1 ? 'e' : 'i'}.`,
    now,
  );
  firestoreFields.arena = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    healedPlayerIds,
    totalHealedCount,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export function applyCampaignJournalInRoomDoc(
  _roomDoc: RoomDocument,
  journal: CampaignJournalState,
  now: number = Date.now(),
): {
  campaignJournal: CampaignJournalState;
  firestoreFields: Record<string, unknown>;
} {
  const campaignJournal: CampaignJournalState = {
    ...normalizeCampaignJournalState(journal),
    updatedAt: now,
  };
  return {
    campaignJournal,
    firestoreFields: stripUndefined({
      campaignJournal,
      updatedAt: now,
    }),
  };
}

const VALID_CONTEST_PHASES: ReadonlySet<ContestState['phase']> = new Set([
  'setup',
  'introduction',
  'appeal',
  'results',
]);

export function applyContestStateInRoomDoc(
  _roomDoc: RoomDocument,
  contest: ContestState | null,
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  activeContest: ContestState | null;
  firestoreFields?: Record<string, unknown>;
} {
  if (contest === null) {
    return {
      ok: true,
      activeContest: null,
      firestoreFields: stripUndefined({
        activeContest: null,
        updatedAt: now,
      }),
    };
  }
  if (!Array.isArray(contest.participants) || contest.participants.length === 0) {
    return {
      ok: false,
      reason: 'La Gara richiede almeno 1 partecipante.',
      activeContest: null,
    };
  }
  if (!VALID_CONTEST_PHASES.has(contest.phase)) {
    return {
      ok: false,
      reason: 'Fase Gara non valida.',
      activeContest: null,
    };
  }
  const boundedTurnIndex = Math.max(
    0,
    Math.min(
      contest.participants.length - 1,
      Number.isFinite(contest.activeTurnIndex)
        ? Math.trunc(contest.activeTurnIndex)
        : 0,
    ),
  );
  const next: ContestState = {
    ...contest,
    activeTurnIndex: boundedTurnIndex,
    updatedAt: now,
  };
  return {
    ok: true,
    activeContest: next,
    firestoreFields: stripUndefined({
      activeContest: next,
      updatedAt: now,
    }),
  };
}

export function applyContestIntroInRoomDoc(
  roomDoc: RoomDocument,
  participantId: string,
  options: { bonusDice?: number; advancePhaseWhenAllDone?: boolean; rng?: () => number } = {},
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  activeContest: ContestState | null;
  summaryIt?: string;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const current = normalized.activeContest;
  if (!current) {
    return {
      ok: false,
      reason: 'Nessuna Gara attiva nella stanza.',
      activeContest: null,
    };
  }
  if (current.phase !== 'introduction') {
    return {
      ok: false,
      reason: 'La Gara non è nella fase Introduzione.',
      activeContest: current,
    };
  }
  if (!Array.isArray(current.participants) || current.participants.length === 0) {
    return {
      ok: false,
      reason: 'Nessun partecipante registrato nella Gara.',
      activeContest: current,
    };
  }
  const targetParticipant = current.participants.find((p) => p.id === participantId);
  if (!targetParticipant) {
    return {
      ok: false,
      reason: 'Partecipante non trovato nella Gara.',
      activeContest: current,
    };
  }
  if (targetParticipant.introCompleted) {
    return {
      ok: false,
      reason: `${targetParticipant.name} ha già completato l'Introduzione.`,
      activeContest: current,
    };
  }
  let res: ReturnType<typeof rollContestIntroduction>;
  try {
    res = rollContestIntroduction(current, participantId, {
      ...options,
      now,
    });
  } catch (err) {
    return {
      ok: false,
      reason:
        err instanceof Error
          ? err.message
          : 'Impossibile eseguire il tiro di introduzione della Gara.',
      activeContest: current,
    };
  }
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    res.summaryIt,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };
  return {
    ok: true,
    activeContest: res.contest,
    summaryIt: res.summaryIt,
    firestoreFields: stripUndefined({
      activeContest: res.contest,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyContestAppealInRoomDoc(
  roomDoc: RoomDocument,
  input: ContestAppealInput,
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  activeContest: ContestState | null;
  finished?: boolean;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const current = normalized.activeContest;
  if (!current) {
    return {
      ok: false,
      reason: 'Nessuna Gara attiva nella stanza.',
      activeContest: null,
    };
  }
  if (current.phase !== 'appeal') {
    return {
      ok: false,
      reason:
        current.phase === 'results'
          ? 'La Gara è già conclusa: non è possibile registrare altri appelli.'
          : 'La Gara non è nella fase Esibizione.',
      activeContest: current,
    };
  }
  if (!Array.isArray(current.participants) || current.participants.length === 0) {
    return {
      ok: false,
      reason: 'Nessun partecipante registrato nella Gara.',
      activeContest: current,
    };
  }
  const alreadyPerformedThisRound = current.appeals.some(
    (entry) =>
      entry.round === current.currentRound &&
      entry.participantId === input.participantId,
  );
  if (alreadyPerformedThisRound) {
    return {
      ok: false,
      reason: 'Questo partecipante si è già esibito nel round corrente.',
      activeContest: current,
    };
  }
  let res: ReturnType<typeof rollContestAppeal>;
  try {
    res = rollContestAppeal(current, { ...input, now });
  } catch (err) {
    return {
      ok: false,
      reason:
        err instanceof Error
          ? err.message
          : 'Impossibile eseguire il turno di esibizione della Gara.',
      activeContest: current,
    };
  }
  if (res.ok === false) {
    return {
      ok: false,
      reason:
        res.errorIt ??
        'Impossibile eseguire il turno di esibizione della Gara.',
      activeContest: current,
    };
  }

  // P8-C13: riconcilia l'avanzamento del turno/round rispetto ai partecipanti già esibiti nel round corrente
  let finalContest: ContestState = res.contest;
  let finalFinished = res.finished;
  const performedAfter = new Set(
    finalContest.appeals
      .filter((entry) => entry.round === current.currentRound)
      .map((entry) => entry.participantId),
  );
  const remainingIndices: number[] = [];
  finalContest.participants.forEach((p, idx) => {
    if (!performedAfter.has(p.id)) {
      remainingIndices.push(idx);
    }
  });

  if (remainingIndices.length > 0) {
    const preferredNext =
      remainingIndices.find((idx) => idx >= finalContest.activeTurnIndex) ??
      remainingIndices[0];
    if (
      finalContest.phase === 'results' ||
      finalContest.currentRound !== current.currentRound
    ) {
      const restContest: ContestState = { ...finalContest };
      delete restContest.winnerParticipantId;
      delete restContest.awardedRibbonName;
      finalContest = {
        ...restContest,
        phase: 'appeal',
        currentRound: current.currentRound,
        activeTurnIndex: preferredNext,
        updatedAt: now,
      };
      finalFinished = false;
    } else if (finalContest.activeTurnIndex !== preferredNext) {
      finalContest = {
        ...finalContest,
        activeTurnIndex: preferredNext,
        updatedAt: now,
      };
    }
  } else if (
    finalContest.phase === 'appeal' &&
    finalContest.currentRound === current.currentRound
  ) {
    if (current.currentRound >= current.maxRounds) {
      const standings = computeContestStandings(finalContest);
      const winnerId = standings[0]?.id;
      const ribbonName = buildContestRibbonName(
        finalContest.title,
        finalContest.category,
        finalContest.rank,
      );
      finalContest = {
        ...finalContest,
        phase: 'results',
        activeTurnIndex: 0,
        ...(winnerId ? { winnerParticipantId: winnerId } : {}),
        awardedRibbonName: ribbonName,
        updatedAt: now,
      };
      finalFinished = true;
    } else {
      finalContest = {
        ...finalContest,
        currentRound: current.currentRound + 1,
        activeTurnIndex: 0,
        updatedAt: now,
      };
    }
  }

  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🎀 ${res.entry.noteIt}`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };
  return {
    ok: true,
    activeContest: finalContest,
    finished: finalFinished,
    firestoreFields: stripUndefined({
      activeContest: finalContest,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyAwardContestRibbonInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId?: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  ribbonName?: string;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const contest = normalized.activeContest;
  if (!contest || !Array.isArray(contest.participants)) {
    return { ok: false, reason: 'Nessuna Gara attiva nella stanza.' };
  }
  if (contest.phase !== 'results') {
    return {
      ok: false,
      reason: 'Il Fiocco può essere consegnato solo nella fase Premiazione.',
    };
  }
  if (contest.ribbonAwarded) {
    return {
      ok: false,
      reason: 'Il Fiocco di questa Gara è già stato consegnato.',
    };
  }
  const winner =
    contest.participants.find((p) => p.id === contest.winnerParticipantId) ??
    computeContestStandings(contest)[0];
  // P8-C11: winner.ownerPlayerId (se presente e valido) ha sempre priorità su eventuali target manuali
  const winnerPid =
    winner?.ownerPlayerId && normalized.players[winner.ownerPlayerId]
      ? winner.ownerPlayerId
      : undefined;
  const pid = winnerPid ?? targetPlayerId;
  if (!pid || !normalized.players[pid]) {
    return {
      ok: false,
      reason: 'Nessun giocatore destinatario valido selezionato per il Fiocco.',
    };
  }

  const ribbonName =
    contest.awardedRibbonName ||
    buildContestRibbonName(contest.title, contest.category, contest.rank);
  const badgeRes = applyAwardRibbonInRoomDoc(normalized, pid, ribbonName, patchId, now);
  const nextContest: ContestState = {
    ...contest,
    awardedRibbonName: ribbonName,
    ribbonAwarded: true,
    updatedAt: now,
  };
  return {
    ok: true,
    ribbonName,
    firestoreFields: stripUndefined({
      ...(badgeRes.firestoreFields ?? {}),
      activeContest: nextContest,
      updatedAt: now,
    }),
  };
}

// --- Export / Import Snapshot JSON della Stanza Live ---

export interface LiveRoomCampaignSnapshot {
  format: 'pokerole-live-room-snapshot';
  version: '3.0';
  exportedAt: number;
  sourceRoomCode: string;
  roomData: {
    players: Record<string, RoomPlayerEntry>;
    wildRoster: PokemonInstance[];
    npcRoster?: NpcTrainer[];
    sceneClock?: SceneClock;
    campaignJournal: CampaignJournalState;
    extendedCheck: ExtendedCheckState | null;
    activeContest: ContestState | null;
    combatLog: CombatLogEntry[];
    defenseMode?: DefenseRuleMode;
    weather?: WeatherId;
    hideEnemyDetails?: boolean;
    lastNewDayReport?: RoomManualNewDayReport | null;
    masterBattleOptions?: MasterBattleOptions;
  };
}

export function exportLiveRoomSnapshotJson(room: RoomDocument): string {
  const normalized = normalizeRoomDocument(room);
  const arenaWithNestedOpts = normalized.arena as ArenaState & {
    masterBattleOptions?: Partial<MasterBattleOptions>;
  };
  const masterBattleOptions = normalizeMasterBattleOptions({
    ...normalized.arena,
    ...(isPlainObject(arenaWithNestedOpts.masterBattleOptions)
      ? arenaWithNestedOpts.masterBattleOptions
      : {}),
  });
  const snapshot: LiveRoomCampaignSnapshot = {
    format: 'pokerole-live-room-snapshot',
    version: '3.0',
    exportedAt: Date.now(),
    sourceRoomCode: normalized.roomCode,
    roomData: {
      players: normalized.players,
      wildRoster: normalized.wildRoster,
      ...(normalized.npcRoster !== undefined
        ? { npcRoster: normalized.npcRoster }
        : {}),
      ...(normalized.sceneClock ? { sceneClock: normalized.sceneClock } : {}),
      campaignJournal: normalizeCampaignJournalState(normalized.campaignJournal),
      extendedCheck: normalized.extendedCheck ?? null,
      activeContest: normalized.activeContest ?? null,
      combatLog: normalized.arena.combatLog ?? [],
      defenseMode: normalized.defenseMode,
      weather: normalized.weather,
      hideEnemyDetails: Boolean(normalized.hideEnemyDetails),
      lastNewDayReport: normalized.lastNewDayReport ?? null,
      masterBattleOptions,
    },
  };
  return JSON.stringify(snapshot, null, 2);
}

export function parseLiveRoomSnapshotJson(
  rawJson: string,
): { ok: true; snapshot: LiveRoomCampaignSnapshot } | { ok: false; error: string } {
  if (!rawJson || typeof rawJson !== 'string') {
    return { ok: false, error: 'Contenuto JSON vuoto o non valido.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'JSON malformato: impossibile analizzare lo snapshot.' };
  }
  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Formato snapshot non valido.' };
  }
  const obj = parsed as Partial<LiveRoomCampaignSnapshot>;
  if (obj.format !== 'pokerole-live-room-snapshot') {
    return { ok: false, error: 'Formato file non riconosciuto (atteso pokerole-live-room-snapshot).' };
  }
  if (obj.version !== '3.0') {
    return { ok: false, error: `Versione snapshot non supportata: ${String(obj.version)}.` };
  }
  if (!isPlainObject(obj.roomData) || !isPlainObject(obj.roomData.players)) {
    return { ok: false, error: 'Dati giocatori mancanti nello snapshot.' };
  }
  const normalizedPlayers: Record<string, RoomPlayerEntry> = {};
  for (const [pid, entry] of Object.entries(obj.roomData.players)) {
    if (!isPlainObject(entry)) continue;
    const rawEntry = entry as Partial<RoomPlayerEntry>;
    const safePlayerId =
      typeof rawEntry.playerId === 'string' && rawEntry.playerId.trim().length > 0
        ? rawEntry.playerId
        : pid;
    normalizedPlayers[pid] = normalizeRoomPlayerEntry({
      ...rawEntry,
      playerId: safePlayerId,
    });
  }
  const rawRoomData = obj.roomData;
  const defenseMode =
    rawRoomData.defenseMode === 'videogame' || rawRoomData.defenseMode === 'tabletop'
      ? rawRoomData.defenseMode
      : undefined;
  const weather =
    typeof rawRoomData.weather === 'string' &&
    VALID_WEATHER_IDS.has(rawRoomData.weather as WeatherId)
      ? (rawRoomData.weather as WeatherId)
      : undefined;
  const hideEnemyDetails =
    typeof rawRoomData.hideEnemyDetails === 'boolean'
      ? rawRoomData.hideEnemyDetails
      : undefined;
  const hasLastNewDayReport =
    rawRoomData.lastNewDayReport === null ||
    isPlainObject(rawRoomData.lastNewDayReport);
  const masterBattleOptions = isPlainObject(rawRoomData.masterBattleOptions)
    ? normalizeMasterBattleOptions(
        rawRoomData.masterBattleOptions as Partial<MasterBattleOptions>,
      )
    : undefined;
  return {
    ok: true,
    snapshot: {
      format: 'pokerole-live-room-snapshot',
      version: '3.0',
      exportedAt:
        typeof obj.exportedAt === 'number' && Number.isFinite(obj.exportedAt)
          ? obj.exportedAt
          : Date.now(),
      sourceRoomCode: typeof obj.sourceRoomCode === 'string' ? obj.sourceRoomCode : '',
      roomData: {
        players: normalizedPlayers,
        wildRoster: Array.isArray(rawRoomData.wildRoster)
          ? rawRoomData.wildRoster
              .filter(isPlainObject)
              .map((p) => normalizePokemonInstance(p as unknown as PokemonInstance))
          : [],
        ...(rawRoomData.npcRoster !== undefined
          ? { npcRoster: normalizeNpcRoster(rawRoomData.npcRoster) }
          : {}),
        ...(isPlainObject(rawRoomData.sceneClock)
          ? {
              sceneClock: {
                ...DEFAULT_SCENE_CLOCK,
                ...(rawRoomData.sceneClock as Partial<SceneClock>),
              },
            }
          : {}),
        campaignJournal: normalizeCampaignJournalState(rawRoomData.campaignJournal),
        extendedCheck: normalizeExtendedCheckState(rawRoomData.extendedCheck),
        activeContest: normalizeContestState(rawRoomData.activeContest),
        combatLog: Array.isArray(rawRoomData.combatLog)
          ? rawRoomData.combatLog.filter(isPlainObject) as unknown as CombatLogEntry[]
          : [],
        ...(defenseMode !== undefined ? { defenseMode } : {}),
        ...(weather !== undefined ? { weather } : {}),
        ...(hideEnemyDetails !== undefined ? { hideEnemyDetails } : {}),
        ...(hasLastNewDayReport
          ? {
              lastNewDayReport:
                rawRoomData.lastNewDayReport as RoomManualNewDayReport | null,
            }
          : {}),
        ...(masterBattleOptions !== undefined ? { masterBattleOptions } : {}),
      },
    },
  };
}

export function mergeSnapshotIntoRoomDoc(
  currentRoom: RoomDocument,
  snapshot: LiveRoomCampaignSnapshot,
  now: number = Date.now(),
): RoomDocument {
  const current = normalizeRoomDocument(currentRoom);
  const data = snapshot.roomData;
  const mergedPlayers: Record<string, RoomPlayerEntry> = {};
  for (const [pid, entry] of Object.entries(data.players ?? {})) {
    if (!isPlainObject(entry)) continue;
    const normalizedEntry = normalizeRoomPlayerEntry(entry);
    const prevRemotePatchId = current.players?.[pid]?.lastPatchId;
    let freshPatchId = generatePatchId();
    if (
      freshPatchId === normalizedEntry.lastPatchId ||
      freshPatchId === prevRemotePatchId
    ) {
      freshPatchId = `${freshPatchId}_restore`;
    }
    mergedPlayers[pid] = {
      ...normalizedEntry,
      updatedAt: now,
      lastPatchId: freshPatchId,
    };
  }

  // Anti-lockout host: garantisce che current.hostId mantenga sempre un'entry role === 'master'
  if (current.hostId) {
    if (mergedPlayers[current.hostId]) {
      mergedPlayers[current.hostId] = {
        ...mergedPlayers[current.hostId],
        playerId: current.hostId,
        role: 'master',
      };
    } else {
      const snapshotMasterKey = Object.keys(mergedPlayers).find(
        (pid) => mergedPlayers[pid]?.role === 'master',
      );
      if (snapshotMasterKey) {
        const remappedMaster = mergedPlayers[snapshotMasterKey];
        delete mergedPlayers[snapshotMasterKey];
        mergedPlayers[current.hostId] = {
          ...remappedMaster,
          playerId: current.hostId,
          role: 'master',
          updatedAt: now,
        };
      } else if (current.players?.[current.hostId]) {
        mergedPlayers[current.hostId] = {
          ...normalizeRoomPlayerEntry(current.players[current.hostId]),
          playerId: current.hostId,
          role: 'master',
          updatedAt: now,
          lastPatchId: `${generatePatchId()}_host`,
        };
      } else {
        mergedPlayers[current.hostId] = normalizeRoomPlayerEntry({
          playerId: current.hostId,
          trainerName: 'Master',
          trainerRank: 'starter',
          role: 'master',
          team: [],
          joinedAt: now,
          updatedAt: now,
          lastPatchId: `${generatePatchId()}_host`,
        });
      }
    }
  }

  const restoredWildRoster = Array.isArray(data.wildRoster)
    ? data.wildRoster
        .filter(isPlainObject)
        .map((p) => normalizePokemonInstance(p as unknown as PokemonInstance))
    : [];
  const restoredNpcRoster =
    data.npcRoster !== undefined ? normalizeNpcRoster(data.npcRoster) : [];
  const restoredSceneClock: SceneClock = isPlainObject(data.sceneClock)
    ? { ...DEFAULT_SCENE_CLOCK, ...data.sceneClock }
    : { ...DEFAULT_SCENE_CLOCK };
  const restoredDefenseMode: DefenseRuleMode =
    data.defenseMode === 'videogame' || data.defenseMode === 'tabletop'
      ? data.defenseMode
      : current.defenseMode;
  const restoredWeather: WeatherId =
    typeof data.weather === 'string' && VALID_WEATHER_IDS.has(data.weather)
      ? data.weather
      : current.weather;
  const restoredHideEnemyDetails =
    typeof data.hideEnemyDetails === 'boolean'
      ? data.hideEnemyDetails
      : Boolean(current.hideEnemyDetails);
  const restoredLastNewDayReport: RoomManualNewDayReport | null = isPlainObject(
    data.lastNewDayReport,
  )
    ? data.lastNewDayReport
    : null;
  const restoredMasterBattleOptions = isPlainObject(data.masterBattleOptions)
    ? normalizeMasterBattleOptions(data.masterBattleOptions)
    : normalizeMasterBattleOptions(current.arena);

  const validCombatantRefs = new Set<string>();
  for (const [pid, entry] of Object.entries(mergedPlayers)) {
    for (const pkmn of entry.team) {
      validCombatantRefs.add(makeCombatantRef(pid, pkmn.instanceId));
      validCombatantRefs.add(pkmn.instanceId);
    }
  }
  for (const wild of restoredWildRoster) {
    validCombatantRefs.add(makeCombatantRef('wild', wild.instanceId));
    validCombatantRefs.add(wild.instanceId);
  }

  const safeAttackerId =
    current.arena.attackerId && validCombatantRefs.has(current.arena.attackerId)
      ? current.arena.attackerId
      : null;
  const safeDefenderId =
    current.arena.defenderId && validCombatantRefs.has(current.arena.defenderId)
      ? current.arena.defenderId
      : null;

  const mergedDoc: RoomDocument = {
    ...current,
    roomCode: current.roomCode,
    hostId: current.hostId,
    createdAt: current.createdAt,
    updatedAt: now,
    defenseMode: restoredDefenseMode,
    weather: restoredWeather,
    hideEnemyDetails: restoredHideEnemyDetails,
    players: mergedPlayers,
    wildRoster: restoredWildRoster,
    npcRoster: restoredNpcRoster,
    sceneClock: restoredSceneClock,
    masterRequest: null,
    lastNewDayReport: restoredLastNewDayReport,
    liveBattle: createEmptyLiveBattle(now),
    campaignJournal: normalizeCampaignJournalState(data.campaignJournal),
    extendedCheck: normalizeExtendedCheckState(data.extendedCheck),
    activeContest: normalizeContestState(data.activeContest),
    arena: normalizeArenaState({
      ...current.arena,
      ...restoredMasterBattleOptions,
      attackerId: safeAttackerId,
      defenderId: safeDefenderId,
      round: 1,
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      attackerModifiers: {},
      defenderModifiers: {},
      attackerModifierChannels: {},
      defenderModifierChannels: {},
      battlefield: createClearedBattlefield(current.arena.battlefield),
      turnTracker: createDefaultTurnTracker(1),
      pendingReaction: null,
      pendingReactions: [],
      pendingEntryAbilities: [],
      activeNpcTrainerId: null,
      combatLog: Array.isArray(data.combatLog) ? data.combatLog : current.arena.combatLog,
    }),
  };

  delete mergedDoc.initiativeOrder;
  delete mergedDoc.activeTurnIndex;

  return stripUndefined(mergedDoc);
}

// ---------------------------------------------------------------------------
// Blocco 3.1-A: Regalo Pokémon, Modifica Master su Giocatori & Anti-Duplicati
// ---------------------------------------------------------------------------

export type GiftPokemonDestination = 'added_to_team' | 'sent_to_pc';

export interface ApplyGiftPokemonResult {
  ok: boolean;
  reason?: string;
  destination?: GiftPokemonDestination;
  updatedEntry?: RoomPlayerEntry;
  logEntry?: CombatLogEntry;
  firestoreFields?: Record<string, unknown>;
}

/**
 * Consegna un Pokémon dal Master a un giocatore in stanza:
 * - se team.length < 6 -> inserito in `team` (`added_to_team`)
 * - altrimenti -> inserito in `pcBox` (`sent_to_pc`)
 * Segna la specie come catturata nel Pokédex del destinatario e aggiunge log.
 */
export function applyGiftPokemonInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  pokemon: PokemonInstance,
  options?: { sourceLabel?: string; giftedByLabel?: string },
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): ApplyGiftPokemonResult {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const entry = normalizedDoc.players[targetPlayerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore destinatario non trovato nella stanza.' };
  }

  const team = Array.isArray(entry.team) ? entry.team : [];
  const pcBox = normalizePcBox(entry.pcBox);
  const existingIds = new Set<string>([
    ...team.map((p) => p.instanceId),
    ...pcBox.map((p) => p.instanceId),
  ]);
  const normalizedPkmn = normalizePokemonInstance({
    ...pokemon,
    instanceId: buildUniquePokemonInstanceId(pokemon.instanceId, existingIds, now),
    isWild: false,
  });
  const res = addCaughtOrObtainedPokemonToLists(team, pcBox, normalizedPkmn);
  const destination: GiftPokemonDestination = res.destination;
  const nextPokedex = markSpeciesCaught(entry.pokedex, normalizedPkmn.speciesId);

  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: res.team,
    pcBox: res.pcBox,
    pokedex: nextPokedex,
    updatedAt: now,
    lastPatchId: patchId,
  };

  const destLabel = destination === 'added_to_team' ? 'in Squadra' : 'nel Box PC';
  const sender = options?.giftedByLabel?.trim() || 'Il Master';
  const sourceSuffix = options?.sourceLabel?.trim()
    ? ` (${options.sourceLabel.trim()})`
    : '';
  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    `🎁 ${sender} ha consegnato ${normalizedPkmn.nickname} a ${entry.trainerName} (${destLabel})${sourceSuffix}.`,
    now,
  );
  const nextCombatLog = [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40);

  return {
    ok: true,
    destination,
    updatedEntry,
    logEntry,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.team`]: res.team,
      [`players.${targetPlayerId}.pcBox`]: res.pcBox,
      [`players.${targetPlayerId}.pokedex`]: nextPokedex,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      'arena.combatLog': nextCombatLog,
      updatedAt: now,
    }),
  };
}

export const MAX_ROOM_PLAYER_MONEY = 999_999_999;
const MAX_ROOM_PLAYER_MEGA_CHARGES = 10;

export type MasterPlayerPokemonLocation = 'team' | 'pcBox';

export interface MasterPlayerPokemonAtomicOps {
  toggleStatusId?: StatusAilmentId;
  clearStatuses?: boolean;
  hpDelta?: number;
  maxHp?: number;
  willDelta?: number;
  maxWill?: number;
  tpDelta?: number;
  clearHeldItem?: boolean;
  clearNotes?: boolean;
}

export type MasterPlayerPokemonPatch = Partial<PokemonInstance> & {
  atomicOps?: MasterPlayerPokemonAtomicOps;
};

export interface MasterMovePlayerPokemonOptions {
  blockIfDeployedInArena?: boolean;
}

export interface ApplyMasterPlayerEditResult {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  updatedPokemon?: PokemonInstance;
  logEntry?: CombatLogEntry;
  firestoreFields?: Record<string, unknown>;
}

/**
 * Permette al Master di aggiornare un Pokémon nella squadra o nel Box PC di un giocatore.
 */
export function applyMasterUpdatePlayerPokemonInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  pokemonId: string,
  patch: MasterPlayerPokemonPatch,
  location: MasterPlayerPokemonLocation,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): ApplyMasterPlayerEditResult {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const entry = normalizedDoc.players[targetPlayerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }

  const list =
    location === 'team'
      ? Array.isArray(entry.team)
        ? entry.team
        : []
      : normalizePcBox(entry.pcBox);

  const atomicOps =
    isPlainObject(patch) && isPlainObject(patch.atomicOps)
      ? (patch.atomicOps as MasterPlayerPokemonAtomicOps)
      : undefined;

  const cleanedPatch: Record<string, unknown> = {};
  if (isPlainObject(patch)) {
    for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
      if (k === 'atomicOps') continue;
      if (v !== undefined) {
        cleanedPatch[k] = v;
      }
    }
  }
  const shouldClearHeldItem =
    Boolean(atomicOps?.clearHeldItem) ||
    ('heldItem' in cleanedPatch &&
      (cleanedPatch.heldItem === '' || cleanedPatch.heldItem === null));
  if (shouldClearHeldItem) {
    delete cleanedPatch.heldItem;
  }
  const shouldClearNotes =
    Boolean(atomicOps?.clearNotes) ||
    ('notes' in cleanedPatch &&
      (cleanedPatch.notes === '' || cleanedPatch.notes === null));
  if (shouldClearNotes) {
    delete cleanedPatch.notes;
  }

  let updatedPokemon: PokemonInstance | null = null;
  const nextList = list.map((member) => {
    if (member.instanceId !== pokemonId) return member;
    const merged: PokemonInstance = {
      ...member,
      ...(cleanedPatch as Partial<PokemonInstance>),
      instanceId: member.instanceId,
    };

    if (atomicOps) {
      if (atomicOps.clearStatuses) {
        merged.statuses = [];
      } else if (typeof atomicOps.toggleStatusId === 'string') {
        const prevStatuses: ActiveStatus[] = Array.isArray(merged.statuses)
          ? merged.statuses
          : [];
        const statusId = atomicOps.toggleStatusId;
        const exists = prevStatuses.some((s) => s.id === statusId);
        merged.statuses = exists
          ? prevStatuses.filter((s) => s.id !== statusId)
          : [
              ...prevStatuses,
              { id: statusId, roundsElapsed: 0, treatmentSuccesses: 0 },
            ];
      }

      if (typeof atomicOps.hpDelta === 'number' && Number.isFinite(atomicOps.hpDelta)) {
        const prevHp = sanitizeFiniteInt(merged.currentHp);
        const rawHp = prevHp + Math.trunc(atomicOps.hpDelta);
        const maxHpCap =
          typeof atomicOps.maxHp === 'number' && Number.isFinite(atomicOps.maxHp)
            ? Math.max(0, Math.trunc(atomicOps.maxHp))
            : undefined;
        merged.currentHp =
          maxHpCap !== undefined
            ? Math.min(maxHpCap, Math.max(0, rawHp))
            : Math.max(0, rawHp);
      }

      if (typeof atomicOps.willDelta === 'number' && Number.isFinite(atomicOps.willDelta)) {
        const prevWill = sanitizeFiniteInt(merged.currentWill);
        const rawWill = prevWill + Math.trunc(atomicOps.willDelta);
        const maxWillCap =
          typeof atomicOps.maxWill === 'number' && Number.isFinite(atomicOps.maxWill)
            ? Math.max(0, Math.trunc(atomicOps.maxWill))
            : undefined;
        merged.currentWill =
          maxWillCap !== undefined
            ? Math.min(maxWillCap, Math.max(0, rawWill))
            : Math.max(0, rawWill);
      }

      if (typeof atomicOps.tpDelta === 'number' && Number.isFinite(atomicOps.tpDelta)) {
        const prevTp = Math.max(0, sanitizeFiniteInt(merged.trainingPoints));
        merged.trainingPoints = Math.max(0, prevTp + Math.trunc(atomicOps.tpDelta));
      }
    }

    if (shouldClearHeldItem) {
      delete merged.heldItem;
    }
    if (shouldClearNotes) {
      delete merged.notes;
    }
    updatedPokemon = normalizePokemonInstance(merged);
    return updatedPokemon;
  });

  if (!updatedPokemon) {
    return {
      ok: false,
      reason:
        location === 'team'
          ? 'Pokémon non trovato nella squadra del giocatore.'
          : 'Pokémon non trovato nel Box PC del giocatore.',
    };
  }

  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    ...(location === 'team' ? { team: nextList } : { pcBox: nextList }),
    updatedAt: now,
    lastPatchId: patchId,
  };

  const whereLabel = location === 'team' ? 'Squadra' : 'Box PC';
  const pkmnName = (updatedPokemon as PokemonInstance).nickname;
  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    `🛠️ Il Master ha aggiornato ${pkmnName} di ${entry.trainerName} (${whereLabel}).`,
    now,
  );
  const nextCombatLog = [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40);

  return {
    ok: true,
    updatedEntry,
    updatedPokemon,
    logEntry,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.${location}`]: nextList,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      'arena.combatLog': nextCombatLog,
      updatedAt: now,
    }),
  };
}

/**
 * Permette al Master di spostare un Pokémon di un giocatore tra Squadra e Box PC
 * rispettando le guardie canoniche (min. 1 in squadra, max 6 in squadra).
 * Se `options.blockIfDeployedInArena` è attivo, rifiuta lo spostamento `to_pc`
 * di un Pokémon schierato in Arena con messaggio esplicito; altrimenti mantiene
 * il riallineamento atomico dell'Arena per retrocompatibilità.
 */
export function applyMasterMovePlayerPokemonInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  pokemonId: string,
  direction: 'to_pc' | 'to_team',
  patchId: string = generatePatchId(),
  now: number = Date.now(),
  options?: MasterMovePlayerPokemonOptions,
): ApplyMasterPlayerEditResult {
  const normalizedDoc = normalizeRoomDocument(roomDoc);

  if (direction === 'to_team') {
    const res = applyWithdrawPokemonInRoomDoc(
      normalizedDoc,
      targetPlayerId,
      pokemonId,
      patchId,
      now,
    );
    if (!res.ok || !res.updatedEntry || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    const movedPokemon = res.updatedEntry.team.find(
      (p) => p.instanceId === pokemonId,
    );
    const logEntry = makeLocalLogEntry(
      normalizedDoc.arena.round,
      'info',
      `🛠️ Il Master ha spostato ${movedPokemon?.nickname ?? 'un Pokémon'} di ${res.updatedEntry.trainerName} in Squadra.`,
      now,
    );
    const nextCombatLog = [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40);
    return {
      ok: true,
      updatedEntry: res.updatedEntry,
      updatedPokemon: movedPokemon,
      logEntry,
      firestoreFields: stripUndefined({
        ...res.firestoreFields,
        'arena.combatLog': nextCombatLog,
        updatedAt: now,
      }),
    };
  }

  const entry = normalizedDoc.players[targetPlayerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const wasDeployedInArena = isPokemonDeployedInArena(
    normalizedDoc.arena,
    targetPlayerId,
    pokemonId,
  );
  if (wasDeployedInArena && options?.blockIfDeployedInArena) {
    return { ok: false, reason: ARENA_DEPLOYED_GUARD_ERROR };
  }

  const team = Array.isArray(entry.team) ? entry.team : [];
  const pcBox = normalizePcBox(entry.pcBox);
  const depositRes = depositPokemonToPcBox(team, pcBox, pokemonId);
  if (!depositRes.ok) {
    return { ok: false, reason: depositRes.reason };
  }

  const nextPcBox = wasDeployedInArena
    ? depositRes.pcBox.map((p) =>
        p.instanceId === pokemonId ? cleanPokemonOnSwitchOut(p) : p,
      )
    : depositRes.pcBox;
  const movedPokemon = nextPcBox.find((p) => p.instanceId === pokemonId);

  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: depositRes.team,
    pcBox: nextPcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };

  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    `🛠️ Il Master ha spostato ${movedPokemon?.nickname ?? 'un Pokémon'} di ${updatedEntry.trainerName} nel Box PC.`,
    now,
  );

  if (wasDeployedInArena) {
    const realigned = realignArenaAfterSwitchOut({
      arena: normalizedDoc.arena,
      playerId: targetPlayerId,
      outgoingInstanceId: pokemonId,
    });
    const nextArena: ArenaState = {
      ...realigned,
      combatLog: [logEntry, ...(realigned.combatLog ?? [])].slice(0, 40),
    };
    return {
      ok: true,
      updatedEntry,
      updatedPokemon: movedPokemon,
      logEntry,
      firestoreFields: stripUndefined({
        [`players.${targetPlayerId}.team`]: depositRes.team,
        [`players.${targetPlayerId}.pcBox`]: nextPcBox,
        [`players.${targetPlayerId}.updatedAt`]: now,
        [`players.${targetPlayerId}.lastPatchId`]: patchId,
        arena: nextArena,
        updatedAt: now,
      }),
    };
  }

  const nextCombatLog = [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40);
  return {
    ok: true,
    updatedEntry,
    updatedPokemon: movedPokemon,
    logEntry,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.team`]: depositRes.team,
      [`players.${targetPlayerId}.pcBox`]: nextPcBox,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      'arena.combatLog': nextCombatLog,
      updatedAt: now,
    }),
  };
}

export type MasterPlayerTrainerPatch = Partial<
  Pick<
    RoomPlayerEntry,
    | 'trainerName'
    | 'trainerRank'
    | 'money'
    | 'inventory'
    | 'megaCharges'
    | 'pokedex'
    | 'eggs'
    | 'ribbons'
    | 'badges'
    | 'badgeList'
  >
> & {
  moneyDelta?: number;
  megaChargesDelta?: number;
  inventoryDeltas?: Record<string, number>;
  removeInventoryItemIds?: string[];
  addBadge?: TrainerBadge;
  removeBadgeId?: string;
  addRibbon?: string;
  removeRibbon?: { name: string; index?: number };
  removeEggId?: string;
};

/**
 * Permette al Master di aggiornare i campi della scheda Allenatore di un giocatore.
 * Supporta sia patch espliciti (retrocompatibili) sia operazioni atomiche su collezioni
 * e contatori per preservare le modifiche concorrenti del Giocatore.
 */
export function applyMasterUpdatePlayerTrainerInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  trainerPatch: MasterPlayerTrainerPatch,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  logEntry?: CombatLogEntry;
  firestoreFields?: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const entry = normalizedDoc.players[targetPlayerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }

  const allowedFields: Record<string, unknown> = {};
  const nextEntry: RoomPlayerEntry = { ...entry };
  let badgeTouched = false;

  const assign = <K extends keyof Pick<
    RoomPlayerEntry,
    | 'trainerName'
    | 'trainerRank'
    | 'money'
    | 'inventory'
    | 'megaCharges'
    | 'pokedex'
    | 'eggs'
    | 'ribbons'
    | 'badges'
    | 'badgeList'
  >>(
    key: K,
    value: RoomPlayerEntry[K],
  ) => {
    if (value === undefined) return;
    (nextEntry as unknown as Record<string, unknown>)[key] = value;
    allowedFields[`players.${targetPlayerId}.${String(key)}`] = value;
  };

  if (typeof trainerPatch.trainerName === 'string') {
    const trimmedName = trainerPatch.trainerName.trim();
    if (trimmedName.length > 0) {
      assign('trainerName', trimmedName);
    }
  }
  if (
    typeof trainerPatch.trainerRank === 'string' &&
    trainerPatch.trainerRank.trim().length > 0
  ) {
    assign('trainerRank', trainerPatch.trainerRank);
  }
  if (trainerPatch.money !== undefined) {
    assign(
      'money',
      Math.min(MAX_ROOM_PLAYER_MONEY, Math.max(0, sanitizeFiniteInt(trainerPatch.money))),
    );
  } else if (
    typeof trainerPatch.moneyDelta === 'number' &&
    Number.isFinite(trainerPatch.moneyDelta) &&
    Math.trunc(trainerPatch.moneyDelta) !== 0
  ) {
    const baseMoney = Math.min(
      MAX_ROOM_PLAYER_MONEY,
      Math.max(
        0,
        sanitizeFiniteInt(entry.money ?? DEFAULT_ROOM_PLAYER_MONEY),
      ),
    );
    const nextMoney = Math.min(
      MAX_ROOM_PLAYER_MONEY,
      Math.max(0, baseMoney + Math.trunc(trainerPatch.moneyDelta)),
    );
    assign('money', nextMoney);
  }

  if (isPlainObject(trainerPatch.inventory)) {
    const cleanInv: Record<string, number> = {};
    for (const [itemId, qty] of Object.entries(trainerPatch.inventory)) {
      const safeQty = sanitizeFiniteInt(qty);
      if (itemId.trim().length > 0 && safeQty > 0) {
        cleanInv[itemId] = safeQty;
      }
    }
    assign('inventory', cleanInv);
  } else if (
    isPlainObject(trainerPatch.inventoryDeltas) ||
    (Array.isArray(trainerPatch.removeInventoryItemIds) &&
      trainerPatch.removeInventoryItemIds.length > 0)
  ) {
    const cleanInv: Record<string, number> = {};
    if (isPlainObject(entry.inventory)) {
      for (const [itemId, qty] of Object.entries(entry.inventory)) {
        const safeQty = sanitizeFiniteInt(qty);
        if (itemId.trim().length > 0 && safeQty > 0) {
          cleanInv[itemId] = safeQty;
        }
      }
    }
    let invChanged = false;
    if (isPlainObject(trainerPatch.inventoryDeltas)) {
      for (const [itemId, rawDelta] of Object.entries(trainerPatch.inventoryDeltas)) {
        const cleanId = itemId.trim();
        if (!cleanId || typeof rawDelta !== 'number' || !Number.isFinite(rawDelta)) {
          continue;
        }
        const delta = Math.trunc(rawDelta);
        if (delta === 0) continue;
        const prevQty = cleanInv[cleanId] ?? 0;
        const nextQty = prevQty + delta;
        if (nextQty <= 0) {
          if (cleanId in cleanInv) {
            delete cleanInv[cleanId];
            invChanged = true;
          }
        } else {
          cleanInv[cleanId] = nextQty;
          invChanged = true;
        }
      }
    }
    if (Array.isArray(trainerPatch.removeInventoryItemIds)) {
      for (const rawId of trainerPatch.removeInventoryItemIds) {
        if (typeof rawId !== 'string') continue;
        const cleanId = rawId.trim();
        if (cleanId && cleanId in cleanInv) {
          delete cleanInv[cleanId];
          invChanged = true;
        }
      }
    }
    if (invChanged) {
      assign('inventory', cleanInv);
    }
  }

  if (trainerPatch.megaCharges !== undefined) {
    assign(
      'megaCharges',
      Math.min(
        MAX_ROOM_PLAYER_MEGA_CHARGES,
        Math.max(0, sanitizeFiniteInt(trainerPatch.megaCharges)),
      ),
    );
  } else if (
    typeof trainerPatch.megaChargesDelta === 'number' &&
    Number.isFinite(trainerPatch.megaChargesDelta) &&
    Math.trunc(trainerPatch.megaChargesDelta) !== 0
  ) {
    const baseCharges = Math.min(
      MAX_ROOM_PLAYER_MEGA_CHARGES,
      Math.max(
        0,
        sanitizeFiniteInt(entry.megaCharges ?? MAX_ROOM_PLAYER_MEGA_CHARGES),
      ),
    );
    const nextCharges = Math.min(
      MAX_ROOM_PLAYER_MEGA_CHARGES,
      Math.max(0, baseCharges + Math.trunc(trainerPatch.megaChargesDelta)),
    );
    assign('megaCharges', nextCharges);
  }

  if (isPlainObject(trainerPatch.pokedex)) {
    assign('pokedex', normalizePokedexTracker(trainerPatch.pokedex));
  }

  if (Array.isArray(trainerPatch.eggs)) {
    assign(
      'eggs',
      trainerPatch.eggs.filter(isPlainObject) as unknown as PokemonEgg[],
    );
  } else if (
    typeof trainerPatch.removeEggId === 'string' &&
    trainerPatch.removeEggId.trim().length > 0
  ) {
    const prevEggs = Array.isArray(entry.eggs) ? entry.eggs : [];
    const nextEggs = prevEggs.filter((e) => e.id !== trainerPatch.removeEggId);
    if (nextEggs.length !== prevEggs.length) {
      assign('eggs', nextEggs);
    }
  }

  if (Array.isArray(trainerPatch.ribbons)) {
    assign(
      'ribbons',
      trainerPatch.ribbons
        .filter((r): r is string => typeof r === 'string')
        .map((r) => r.trim())
        .filter((r) => r.length > 0),
    );
  } else if (
    typeof trainerPatch.addRibbon === 'string' &&
    trainerPatch.addRibbon.trim().length > 0
  ) {
    const prevRibbons = Array.isArray(entry.ribbons) ? entry.ribbons : [];
    assign('ribbons', [...prevRibbons, trainerPatch.addRibbon.trim()]);
  } else if (
    isPlainObject(trainerPatch.removeRibbon) &&
    typeof trainerPatch.removeRibbon.name === 'string'
  ) {
    const prevRibbons = Array.isArray(entry.ribbons) ? entry.ribbons : [];
    const targetName = trainerPatch.removeRibbon.name;
    const targetIdx = trainerPatch.removeRibbon.index;
    let removeAt = -1;
    if (
      typeof targetIdx === 'number' &&
      Number.isInteger(targetIdx) &&
      targetIdx >= 0 &&
      targetIdx < prevRibbons.length &&
      prevRibbons[targetIdx] === targetName
    ) {
      removeAt = targetIdx;
    } else {
      removeAt = prevRibbons.indexOf(targetName);
    }
    if (removeAt >= 0) {
      assign(
        'ribbons',
        prevRibbons.filter((_, i) => i !== removeAt),
      );
    }
  }

  if (Array.isArray(trainerPatch.badgeList)) {
    assign(
      'badgeList',
      trainerPatch.badgeList.filter(isPlainObject) as unknown as TrainerBadge[],
    );
    badgeTouched = true;
  } else if (
    isPlainObject(trainerPatch.addBadge) &&
    typeof trainerPatch.addBadge.name === 'string' &&
    trainerPatch.addBadge.name.trim().length > 0
  ) {
    const prevList = Array.isArray(entry.badgeList) ? entry.badgeList : [];
    const prevCount = Math.max(
      sanitizeFiniteInt(entry.badges ?? 0),
      prevList.length,
    );
    const badgeId =
      typeof trainerPatch.addBadge.id === 'string' &&
      trainerPatch.addBadge.id.trim().length > 0
        ? trainerPatch.addBadge.id.trim()
        : `badge-${now}-${Math.random().toString(36).slice(2, 5)}`;
    const cleanGym =
      typeof trainerPatch.addBadge.gym === 'string' &&
      trainerPatch.addBadge.gym.trim().length > 0
        ? trainerPatch.addBadge.gym.trim()
        : undefined;
    const nextBadge: TrainerBadge = {
      id: badgeId,
      name: trainerPatch.addBadge.name.trim(),
      ...(cleanGym !== undefined ? { gym: cleanGym } : {}),
    };
    const nextList = [...prevList, nextBadge];
    assign('badgeList', nextList);
    assign('badges', Math.max(prevCount + 1, nextList.length));
    badgeTouched = true;
  } else if (
    typeof trainerPatch.removeBadgeId === 'string' &&
    trainerPatch.removeBadgeId.trim().length > 0
  ) {
    const prevList = Array.isArray(entry.badgeList) ? entry.badgeList : [];
    const prevCount = Math.max(
      sanitizeFiniteInt(entry.badges ?? 0),
      prevList.length,
    );
    const nextList = prevList.filter((b) => b.id !== trainerPatch.removeBadgeId);
    if (nextList.length !== prevList.length) {
      assign('badgeList', nextList);
      assign('badges', Math.max(nextList.length, prevCount - 1));
      badgeTouched = true;
    }
  }

  if (trainerPatch.badges !== undefined) {
    assign('badges', Math.max(0, sanitizeFiniteInt(trainerPatch.badges)));
    badgeTouched = true;
  }

  const effectiveBadgeListLen = Array.isArray(nextEntry.badgeList)
    ? nextEntry.badgeList.length
    : 0;
  const currentBadges = Math.max(0, sanitizeFiniteInt(nextEntry.badges ?? 0));
  if (badgeTouched && currentBadges < effectiveBadgeListLen) {
    assign('badges', effectiveBadgeListLen);
  }

  if (Object.keys(allowedFields).length === 0) {
    return { ok: false, reason: 'Nessuna modifica da applicare.' };
  }

  nextEntry.updatedAt = now;
  nextEntry.lastPatchId = patchId;

  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    `🛠️ Il Master ha aggiornato la scheda Allenatore di ${nextEntry.trainerName}.`,
    now,
  );
  const nextCombatLog = [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40);

  return {
    ok: true,
    updatedEntry: nextEntry,
    logEntry,
    firestoreFields: stripUndefined({
      ...allowedFields,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      'arena.combatLog': nextCombatLog,
      updatedAt: now,
    }),
  };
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


