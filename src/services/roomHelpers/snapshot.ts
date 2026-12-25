import type {
  ArenaState,
  CampaignJournalState,
  CombatLogEntry,
  ContestState,
  DefenseRuleMode,
  ExtendedCheckState,
  MasterBattleOptions,
  NpcTrainer,
  PokemonInstance,
  RoomMapSecretsDocument,
  RoomMapState,
  SceneClock,
  WeatherId,
} from '../../types';
import {
  mergeMapStateWithSecrets,
  normalizeRoomMapState,
} from './map';
import {
  normalizeCampaignJournalState,
  normalizeMasterBattleOptions,
  normalizeRoomDocument,
} from './normalize';
import {
  isPlainObject,
  type RoomDocument,
  type RoomManualNewDayReport,
  type RoomPlayerEntry,
} from './shared';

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

export function isSafeSnapshotPlayerKey(key: string): boolean {
  return (
    typeof key === 'string' &&
    key.trim().length > 0 &&
    !DANGEROUS_PLAYER_KEYS.has(key) &&
    !key.includes('.')
  );
}

export function stripSnapshotPlayerAuthUid(entry: RoomPlayerEntry): RoomPlayerEntry {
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
    if (!isSafeSnapshotPlayerKey(pid) || !isPlainObject(entry)) continue;
    exportedPlayers[pid] = stripSnapshotPlayerAuthUid(entry);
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
