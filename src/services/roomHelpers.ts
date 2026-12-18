import {
  createDefaultTurnTracker,
  normalizeTrainer,
  runPartyRest,
  type AccuracyRollResult,
  type CaptureAttemptResult,
  type DamageRollResult,
  type GroupRewardPayload,
  type InitiativeRollResult,
  type ReactionResult,
} from '../engine';
import type {
  ArenaState,
  CombatantTurnEntry,
  DefenseRuleMode,
  GroupRestMode,
  MasterActionRequest,
  MasterActionRequestInput,
  MasterBattleOptions,
  NpcTrainer,
  PendingReactionChoice,
  PendingReactionPrompt,
  PokeBallId,
  PokemonInstance,
  PokemonSpecies,
  RankId,
  SceneClock,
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
  trainerName: string;
  trainerRank: RankId;
  role: RoomRole;
  team: PokemonInstance[];
  pcBox?: PokemonInstance[];
  money?: number;
  inventory?: Record<string, number>;
  megaCharges?: number;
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
  lastActorName: string | null;
  updatedAt: number;
}

export interface RoomDocument {
  roomCode: string;
  hostId: string;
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
    }
  | {
      target: 'wild';
      updatedWildRoster: PokemonInstance[];
      updatedPokemon: PokemonInstance;
    }
  | null {
  const parsed = parseCombatantRef(refId);
  if (parsed && parsed.ownerId !== 'wild') {
    const entry = roomDoc.players?.[parsed.ownerId];
    if (!entry) return null;
    let updatedPokemon: PokemonInstance | null = null;
    const nextTeam = entry.team.map((p) => {
      if (p.instanceId !== parsed.instanceId) return p;
      updatedPokemon = updater(p);
      return updatedPokemon;
    });
    if (!updatedPokemon) return null;
    return {
      target: 'player',
      playerId: entry.playerId,
      updatedPokemon,
      updatedEntry: {
        ...entry,
        team: nextTeam,
        updatedAt: now,
        lastPatchId: nextPatchId,
      },
    };
  }

  if (parsed && parsed.ownerId === 'wild') {
    let updatedPokemon: PokemonInstance | null = null;
    const nextWild = (roomDoc.wildRoster ?? []).map((w) => {
      if (w.instanceId !== parsed.instanceId) return w;
      updatedPokemon = updater(w);
      return updatedPokemon;
    });
    if (!updatedPokemon) return null;
    return {
      target: 'wild',
      updatedWildRoster: nextWild,
      updatedPokemon,
    };
  }

  // Fallback bare instanceId lookup if needed
  for (const entry of Object.values(roomDoc.players ?? {})) {
    const match = entry.team.find((p) => p.instanceId === refId);
    if (match) {
      let updatedPokemon: PokemonInstance | null = null;
      const nextTeam = entry.team.map((p) => {
        if (p.instanceId !== refId) return p;
        updatedPokemon = updater(p);
        return updatedPokemon;
      });
      if (!updatedPokemon) return null;
      return {
        target: 'player',
        playerId: entry.playerId,
        updatedPokemon,
        updatedEntry: {
          ...entry,
          team: nextTeam,
          updatedAt: now,
          lastPatchId: nextPatchId,
        },
      };
    }
  }

  const wildMatch = (roomDoc.wildRoster ?? []).find((w) => w.instanceId === refId);
  if (wildMatch) {
    let updatedPokemon: PokemonInstance | null = null;
    const nextWild = roomDoc.wildRoster.map((w) => {
      if (w.instanceId !== refId) return w;
      updatedPokemon = updater(w);
      return updatedPokemon;
    });
    if (!updatedPokemon) return null;
    return {
      target: 'wild',
      updatedWildRoster: nextWild,
      updatedPokemon,
    };
  }

  return null;
}

export const DEFAULT_MASTER_BATTLE_OPTIONS: Required<MasterBattleOptions> = {
  allowFreeTransformations: false,
  dynamaxSpotActive: false,
  hideMoveEffectiveness: false,
  freePokeballs: false,
};

export function normalizeMasterBattleOptions(
  raw?: Partial<MasterBattleOptions> | null,
): Required<MasterBattleOptions> {
  return {
    allowFreeTransformations: Boolean(raw?.allowFreeTransformations),
    dynamaxSpotActive: Boolean(raw?.dynamaxSpotActive),
    hideMoveEffectiveness: Boolean(raw?.hideMoveEffectiveness),
    freePokeballs: Boolean(raw?.freePokeballs),
  };
}

function normalizeTurnEntry(raw: unknown): CombatantTurnEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Partial<CombatantTurnEntry>;
  if (typeof e.refId !== 'string' || !e.refId.trim()) return null;
  const ownerId =
    typeof e.ownerId === 'string' && e.ownerId.trim().length > 0
      ? e.ownerId
      : undefined;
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
  };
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
    ...DEFAULT_MASTER_BATTLE_OPTIONS,
  };
}

export function normalizeArenaState(
  raw?: Partial<ArenaState> | null,
): ArenaState {
  const base = createEmptyArenaState();
  if (!raw || typeof raw !== 'object') return base;
  const round = typeof raw.round === 'number' && raw.round >= 1 ? raw.round : 1;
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
    combatLog: Array.isArray(raw.combatLog) ? raw.combatLog : [],
    turnTracker: normalizeTurnTracker(raw.turnTracker, round),
    pendingReaction: normalizePendingReaction(raw.pendingReaction),
    ...normalizeMasterBattleOptions(raw),
  };
}

export function normalizePcBox(raw: unknown): PokemonInstance[] {
  return Array.isArray(raw) ? (raw as PokemonInstance[]) : [];
}

export function normalizeRoomPlayerEntry(entry: RoomPlayerEntry): RoomPlayerEntry {
  return {
    ...entry,
    team: Array.isArray(entry.team) ? entry.team : [],
    pcBox: normalizePcBox(entry.pcBox),
  };
}

export function normalizeRoomDocument(doc: RoomDocument): RoomDocument {
  const normalizedPlayers: Record<string, RoomPlayerEntry> = {};
  for (const [pid, entry] of Object.entries(doc.players ?? {})) {
    normalizedPlayers[pid] = normalizeRoomPlayerEntry(entry);
  }
  return {
    ...doc,
    arena: normalizeArenaState(doc.arena),
    wildRoster: Array.isArray(doc.wildRoster) ? doc.wildRoster : [],
    players: normalizedPlayers,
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
  const entry = roomDoc.players?.[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const team = Array.isArray(entry.team) ? entry.team : [];
  const pcBox = normalizePcBox(entry.pcBox);
  const res = addCaughtOrObtainedPokemonToLists(team, pcBox, pokemon);
  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: res.team,
    pcBox: res.pcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    destination: res.destination,
    updatedEntry,
    firestoreFields: {
      [`players.${playerId}.team`]: res.team,
      [`players.${playerId}.pcBox`]: res.pcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
    },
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
  const entry = roomDoc.players?.[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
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
    firestoreFields: {
      [`players.${playerId}.team`]: res.team,
      [`players.${playerId}.pcBox`]: res.pcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
    },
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
  const entry = roomDoc.players?.[playerId];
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
    firestoreFields: {
      [`players.${playerId}.team`]: res.team,
      [`players.${playerId}.pcBox`]: res.pcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
    },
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
  firestoreFields?: Record<string, unknown>;
} {
  const entry = roomDoc.players?.[playerId];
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
    firestoreFields: {
      [`players.${playerId}.team`]: res.team,
      [`players.${playerId}.pcBox`]: res.pcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
    },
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
  const entry = roomDoc.players?.[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const pcBox = normalizePcBox(entry.pcBox);
  const nextPcBox = removePokemonFromPcBox(pcBox, instanceId);
  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    pcBox: nextPcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    updatedEntry,
    firestoreFields: {
      [`players.${playerId}.pcBox`]: nextPcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
    },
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
  const entry = roomDoc.players?.[playerId];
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
    firestoreFields: {
      [`players.${playerId}.pcBox`]: nextPcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
    },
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
  const moneyDelta = Math.trunc(reward.moneyDelta ?? 0);
  const tpDelta = Math.trunc(reward.tpDelta ?? 0);
  const itemQty = Math.trunc(reward.itemQty ?? 0);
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
    const entry = roomDoc.players?.[pid];
    if (!entry) continue;

    const patchId = patchIdFactory();
    const curMoney = entry.money ?? DEFAULT_ROOM_PLAYER_MONEY;
    const nextMoney = hasMoney ? Math.max(0, curMoney + moneyDelta) : entry.money;

    let nextInventory = entry.inventory;
    if (hasItem && reward.itemId) {
      const inv = { ...(entry.inventory ?? {}) };
      const nextQty = Math.max(0, (inv[reward.itemId] ?? 0) + itemQty);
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
          trainingPoints: Math.max(0, p.trainingPoints + tpDelta),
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

  return {
    affectedCount: affectedNames.length,
    affectedNames,
    updatedEntries,
    firestoreFields,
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
  const fromP = roomDoc.players?.[fromPlayerId];
  const toP = roomDoc.players?.[toPlayerId];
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
    firestoreFields: {
      [`players.${fromPlayerId}.money`]: fromNextMoney,
      [`players.${fromPlayerId}.updatedAt`]: now,
      [`players.${fromPlayerId}.lastPatchId`]: patchId,
      [`players.${toPlayerId}.money`]: toNextMoney,
      [`players.${toPlayerId}.updatedAt`]: now,
      [`players.${toPlayerId}.lastPatchId`]: patchId,
    },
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
  const fromP = roomDoc.players?.[fromPlayerId];
  const toP = roomDoc.players?.[toPlayerId];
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
    firestoreFields: {
      [`players.${fromPlayerId}.inventory`]: fromInv,
      [`players.${fromPlayerId}.updatedAt`]: now,
      [`players.${fromPlayerId}.lastPatchId`]: patchId,
      [`players.${toPlayerId}.inventory`]: toInv,
      [`players.${toPlayerId}.updatedAt`]: now,
      [`players.${toPlayerId}.lastPatchId`]: patchId,
    },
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
  const uniqueIds = Array.from(new Set(targetPlayerIds));
  const updatedEntries: Record<string, RoomPlayerEntry> = {};
  const firestoreFields: Record<string, unknown> = {};
  const affectedNames: string[] = [];
  let totalFoodConsumed = 0;

  for (const pid of uniqueIds) {
    const entry = roomDoc.players?.[pid];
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

  return {
    affectedCount: affectedNames.length,
    affectedNames,
    totalFoodConsumed,
    updatedEntries,
    firestoreFields,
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
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<MasterActionRequest>;
  if (typeof r.id !== 'string' || typeof r.kind !== 'string') return null;
  return {
    ...(r as MasterActionRequest),
    targetPlayerIds:
      r.targetPlayerIds === 'all' || Array.isArray(r.targetPlayerIds)
        ? r.targetPlayerIds
        : 'all',
    completedBy: Array.isArray(r.completedBy) ? r.completedBy : [],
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

