import { normalizeSceneClock } from '../../engine/sceneClock';
import type {
  ManualNewDayTrainerOutcome,
  PokemonInstance,
} from '../../types';
import { normalizeRoomMapState } from './map';
import {
  normalizeArenaState,
  normalizeCampaignJournalState,
  normalizeContestState,
  normalizeExtendedCheckState,
  normalizeLiveBattleState,
  normalizeManualNewDayReport,
  normalizeManualNewDayTrainerOutcome,
  normalizeMasterRequest,
  normalizeNpcRoster,
  normalizePokemonInstance,
  normalizeRoomPlayerEntry,
} from './normalize';
import {
  isPlainObject,
  type RoomDocument,
  type RoomManualNewDayReport,
  type RoomPlayerEntry,
} from './shared';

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
    lastNewDayReport: (() => {
      const normalizedReport = normalizeManualNewDayReport(
        safeDoc.lastNewDayReport,
      );
      if (!normalizedReport) return null;
      const rawReport = safeDoc.lastNewDayReport as unknown as Record<
        string,
        unknown
      >;
      if (isPlainObject(rawReport.trainerOutcomesByPlayer)) {
        const trainerOutcomesByPlayer: Record<
          string,
          ManualNewDayTrainerOutcome
        > = {};
        for (const [pid, outcome] of Object.entries(
          rawReport.trainerOutcomesByPlayer,
        )) {
          if (isPlainObject(outcome)) {
            trainerOutcomesByPlayer[pid] =
              normalizeManualNewDayTrainerOutcome(outcome);
          }
        }
        return {
          ...normalizedReport,
          trainerOutcomesByPlayer,
        } as RoomManualNewDayReport;
      }
      return normalizedReport as RoomManualNewDayReport;
    })(),
    ...(safeDoc.sceneClock !== undefined
      ? { sceneClock: normalizeSceneClock(safeDoc.sceneClock) }
      : {}),
    ...(safeDoc.mapState !== undefined
      ? { mapState: normalizeRoomMapState(safeDoc.mapState) }
      : {}),
  };
}
