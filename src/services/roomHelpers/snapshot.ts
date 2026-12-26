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
    !key.includes('.') &&
    !key.includes('/')
  );
}

export function stripSnapshotPlayerAuthUid(entry: RoomPlayerEntry): RoomPlayerEntry {
  const sanitized: RoomPlayerEntry = { ...entry };
  delete sanitized.authUid;
  return sanitized;
}

function lookupCachedMapAssetDataUrl(
  mapAssetsById:
    | Readonly<Record<string, string>>
    | ReadonlyMap<string, string>
    | null
    | undefined,
  assetId: string | undefined,
): string | undefined {
  if (!mapAssetsById || !assetId) return undefined;
  const raw =
    mapAssetsById instanceof Map
      ? mapAssetsById.get(assetId)
      : Object.prototype.hasOwnProperty.call(mapAssetsById, assetId)
        ? (mapAssetsById as Readonly<Record<string, string>>)[assetId]
        : undefined;
  return typeof raw === 'string' && /^data:image\//i.test(raw)
    ? raw
    : undefined;
}

export function exportLiveRoomSnapshotJson(
  room: RoomDocument,
  mapSecrets?: RoomMapSecretsDocument | null,
  mapAssetsById?:
    | Readonly<Record<string, string>>
    | ReadonlyMap<string, string>
    | null,
): string {
  const normalized = normalizeRoomDocument(room);
  const mergedMapState =
    normalized.mapState !== undefined
      ? mapSecrets
        ? mergeMapStateWithSecrets(normalized.mapState, mapSecrets)
        : normalizeRoomMapState(normalized.mapState)
      : undefined;
  const effectiveMapState: RoomMapState | undefined =
    mergedMapState !== undefined
      ? {
          ...mergedMapState,
          maps: mergedMapState.maps.map((scene) => {
            if (
              scene.backgroundKind !== 'image' ||
              scene.imageUrl ||
              !scene.imageAssetId
            ) {
              return scene;
            }
            const cachedDataUrl = lookupCachedMapAssetDataUrl(
              mapAssetsById,
              scene.imageAssetId,
            );
            if (!cachedDataUrl) return scene;
            const inlinedScene = {
              ...scene,
              imageUrl: cachedDataUrl,
            };
            delete inlinedScene.imageAssetId;
            return inlinedScene;
          }),
        }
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
