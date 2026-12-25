import {
  DEFAULT_SCENE_CLOCK,
  createDefaultTurnTracker,
  syncBattlefieldSides,
} from '../../engine';
import type {
  ArenaState,
  BattleFormat,
  CampaignJournalState,
  CombatLogEntry,
  ContestState,
  DefenseRuleMode,
  ExtendedCheckState,
  MasterBattleOptions,
  NpcTrainer,
  PendingEntryAbilityPrompt,
  PokemonInstance,
  RoomMapSecretsDocument,
  RoomMapState,
  SceneClock,
  TargetRedirectionEffect,
  TurnTrackerState,
  WeatherId,
} from '../../types';
import { mergeMapStateWithSecrets, normalizeRoomMapState } from './map';
import {
  ensureBattlefield,
} from './combatAbilities';
import {
  normalizeArenaState,
  normalizeBattlefieldState,
  normalizeCampaignJournalState,
  normalizeContestState,
  normalizeExtendedCheckState,
  normalizeMasterBattleOptions,
  normalizeNpcRoster,
  normalizePendingEntryAbilities,
  normalizePokemonInstance,
  normalizeRoomDocument,
  normalizeRoomPlayerEntry,
  normalizeTurnTracker,
} from './normalize';
import {
  VALID_WEATHER_IDS,
  createClearedBattlefield,
  createEmptyLiveBattle,
  generatePatchId,
  isPlainObject,
  makeLocalLogEntry,
  stripUndefined,
  type RoomDocument,
  type RoomManualNewDayReport,
  type RoomPlayerEntry,
} from './shared';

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
    battleStatus: 'active',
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
    mapState?: RoomMapState;
  };
}

const DANGEROUS_PLAYER_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isSafePlayerKey(key: string): boolean {
  return (
    typeof key === 'string' &&
    key.trim().length > 0 &&
    !DANGEROUS_PLAYER_KEYS.has(key) &&
    !key.includes('.')
  );
}

function stripPlayerAuthUid(entry: RoomPlayerEntry): RoomPlayerEntry {
  const sanitized: RoomPlayerEntry = { ...entry };
  delete sanitized.authUid;
  return sanitized;
}

export function exportLiveRoomSnapshotJson(
  room: RoomDocument,
  mapSecrets?: RoomMapSecretsDocument | null,
): string {
  const normalized = normalizeRoomDocument(room);
  const effectiveMapState =
    normalized.mapState !== undefined
      ? mapSecrets
        ? mergeMapStateWithSecrets(normalized.mapState, mapSecrets)
        : normalizeRoomMapState(normalized.mapState)
      : undefined;
  const arenaWithNestedOpts = normalized.arena as ArenaState & {
    masterBattleOptions?: Partial<MasterBattleOptions>;
  };
  const masterBattleOptions = normalizeMasterBattleOptions({
    ...normalized.arena,
    ...(isPlainObject(arenaWithNestedOpts.masterBattleOptions)
      ? arenaWithNestedOpts.masterBattleOptions
      : {}),
  });
  const exportedPlayers: Record<string, RoomPlayerEntry> = {};
  for (const [pid, entry] of Object.entries(normalized.players)) {
    if (!isSafePlayerKey(pid) || !isPlainObject(entry)) continue;
    exportedPlayers[pid] = stripPlayerAuthUid(entry);
  }
  const snapshot: LiveRoomCampaignSnapshot = {
    format: 'pokerole-live-room-snapshot',
    version: '3.0',
    exportedAt: Date.now(),
    sourceRoomCode: normalized.roomCode,
    roomData: {
      players: exportedPlayers,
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
      ...(effectiveMapState !== undefined
        ? { mapState: effectiveMapState }
        : {}),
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
    if (!isSafePlayerKey(pid) || !isPlainObject(entry)) continue;
    const rawEntry = entry as Partial<RoomPlayerEntry>;
    const safePlayerId =
      typeof rawEntry.playerId === 'string' && isSafePlayerKey(rawEntry.playerId)
        ? rawEntry.playerId
        : pid;
    const normalizedEntry = normalizeRoomPlayerEntry({
      ...rawEntry,
      playerId: safePlayerId,
    });
    normalizedPlayers[pid] = stripPlayerAuthUid(normalizedEntry);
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
        ...(rawRoomData.mapState !== undefined
          ? { mapState: normalizeRoomMapState(rawRoomData.mapState) }
          : {}),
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
    if (!isSafePlayerKey(pid) || !isPlainObject(entry)) continue;
    const normalizedEntry = stripPlayerAuthUid(normalizeRoomPlayerEntry(entry));
    const safePlayerId = isSafePlayerKey(normalizedEntry.playerId)
      ? normalizedEntry.playerId
      : pid;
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
      playerId: safePlayerId,
      updatedAt: now,
      lastPatchId: freshPatchId,
    };
  }

  const currentHostAuthUid =
    typeof current.players?.[current.hostId]?.authUid === 'string' &&
    current.players[current.hostId].authUid!.trim().length > 0
      ? current.players[current.hostId].authUid
      : typeof current.masterUid === 'string' && current.masterUid.trim().length > 0
        ? current.masterUid
        : undefined;

  // Anti-lockout host: garantisce che current.hostId mantenga sempre un'entry role === 'master'
  if (current.hostId && isSafePlayerKey(current.hostId)) {
    if (Object.prototype.hasOwnProperty.call(mergedPlayers, current.hostId)) {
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
          ...stripPlayerAuthUid(normalizeRoomPlayerEntry(current.players[current.hostId])),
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

    const hostEntry = stripPlayerAuthUid(mergedPlayers[current.hostId]);
    mergedPlayers[current.hostId] = {
      ...hostEntry,
      playerId: current.hostId,
      role: 'master',
      ...(currentHostAuthUid ? { authUid: currentHostAuthUid } : {}),
    };
  }

  // Invariante singolo Master: ogni partecipante diverso da current.hostId ha sempre role: 'player' e nessun authUid
  for (const [pid, entry] of Object.entries(mergedPlayers)) {
    if (pid === current.hostId) continue;
    mergedPlayers[pid] = {
      ...stripPlayerAuthUid(entry),
      role: 'player',
    };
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
    ...(data.mapState !== undefined
      ? { mapState: normalizeRoomMapState(data.mapState) }
      : {}),
    arena: normalizeArenaState({
      ...current.arena,
      ...restoredMasterBattleOptions,
      battleStatus: 'idle',
      attackerId: null,
      defenderId: null,
      round: 1,
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      attackerModifiers: {},
      defenderModifiers: {},
      attackerModifierChannels: {},
      defenderModifierChannels: {},
      modifiersByRefId: {},
      modifierChannelsByRefId: {},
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
