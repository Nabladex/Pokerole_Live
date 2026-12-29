import { normalizeSceneClock } from '../../engine/sceneClock';
import type {
  PokemonInstance,
} from '../../types';
import { normalizeRoomMapState } from './map';
import {
  normalizeArenaState,
  normalizeCampaignJournalState,
  normalizeContestState,
  normalizeExtendedCheckState,
  normalizeLiveBattleState,
  normalizeMasterRequest,
  normalizeNpcRoster,
  normalizePokemonInstance,
  normalizeRoomManualNewDayReport,
  normalizeRoomPlayerEntry,
} from './normalize';
import {
  isPlainObject,
  isSafeRecordKey,
  type RoomDocument,
  type RoomPlayerEntry,
} from './shared';

export function normalizeRoomDocument(doc: RoomDocument): RoomDocument {
  const safeDoc: RoomDocument = isPlainObject(doc) ? doc : ({} as RoomDocument);
  const normalizedPlayers: Record<string, RoomPlayerEntry> = {};
  if (isPlainObject(safeDoc.players)) {
    for (const [pid, entry] of Object.entries(safeDoc.players)) {
      if (!isSafeRecordKey(pid) || !isPlainObject(entry)) continue;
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
    liveBattle: normalizeLiveBattleState(safeDoc.liveBattle),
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
    lastNewDayReport: normalizeRoomManualNewDayReport(safeDoc.lastNewDayReport),
    ...(safeDoc.sceneClock !== undefined
      ? { sceneClock: normalizeSceneClock(safeDoc.sceneClock) }
      : {}),
    ...(safeDoc.mapState !== undefined
      ? { mapState: normalizeRoomMapState(safeDoc.mapState) }
      : {}),
  };
}
