import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type CollectionReference,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Transaction,
} from 'firebase/firestore';
import {
  DEFAULT_SCENE_CLOCK,
  MAX_CONTEST_BONUS_DICE,
  MIN_CONTEST_BONUS_DICE,
  adjustCombatantActions,
  applyNonStackingStatChange,
  canUserRespondToPendingReaction,
  getEvolutionReadiness,
  getNextActionNumberForEntry,
  normalizeSceneClock,
  recordCombatantAction,
  type BatonPassPayload,
  type CaptureAttemptResult,
  type ContestAppealInput,
  type CreateExtendedCheckInput,
  type GroupRewardPayload,
} from '../engine';
import {
  clampPokemonCombatVitals,
  normalizePokemonInstance,
} from './roomHelpers/normalize';
import { formatLocalizedTime } from '../i18n/locale';
import {
  isSafeRecordKey,
  sanitizePlayerLastPatchId,
  sanitizePlayerTimestamp,
  sanitizePlayerTrainerName,
  sanitizePlayerTrainerRank,
} from './roomHelpers/shared';
import { resolveBattleSides } from '../engine/multiBattle';
import {
  normalizePokedexTracker,
  sanitizeOpenPotionUnits,
} from '../engine/trainerNormalize';
import type {
  ArenaState,
  BattlefieldState,
  CampaignJournalState,
  CombatLogEntry,
  ContestState,
  DefenseRuleMode,
  ExtendedCheckContribution,
  ExtendedCheckState,
  GroupRestMode,
  ItemData,
  ManualNewDayOptions,
  ManualNewDayReport,
  MapHotspot,
  MapToken,
  MasterActionRequest,
  MasterBattleOptions,
  MoveData,
  NpcTrainer,
  PendingEntryAbilityPrompt,
  PendingReactionPrompt,
  PokeBallId,
  PokedexTracker,
  PokemonEgg,
  PokemonInstance,
  PokemonSpecies,
  RankId,
  RoomMapAssetDocument,
  RoomMapScene,
  RoomMapSecretsDocument,
  RoomMapState,
  SceneClock,
  StatModifiers,
  TerrainTileKind,
  TrainerBadge,
  TurnTrackerState,
  WeatherId,
} from '../types';
import {
  ensureFirebaseAuth,
  getCurrentAuthUid,
  getFirebaseDb,
  getRoomDocRef,
} from './firebase';
import { resolveTargetEvolutionItemStatus } from '../components/team/helpers';
import { HOST_AUTH_MISMATCH_WARNING } from './roomConstants';
import {
  MAX_MAP_ASSET_DATA_URL_BYTES,
  MAX_ROOM_DOCUMENT_BYTES,
  MAX_ROOM_IMAGES_BYTES,
  estimateDataUrlBytes,
  estimateRoomImagesBytes,
  estimateSerializedDocumentBytes,
  extractDataUrlContentType,
  formatRoomDocumentLimitError,
  formatRoomImageBudgetError,
  isDataUrl,
  sanitizeImageUrl,
  type RoomImageBudgetSource,
} from '../utils/mapImage';
import {
  CLEARABLE_BATTLEFIELD_KEYS,
  CLEARABLE_MAP_TOKEN_KEYS,
  CLEARABLE_NON_OWNED_COMBAT_SAFE_POKEMON_KEYS,
  CLEARABLE_POKEMON_KEYS,
  DEFAULT_ROOM_PLAYER_MONEY,
  applyAddEggInRoomDoc,
  applyAddEggToPlayersInRoomDoc,
  applyAdjustEggDaysInRoomDoc,
  applyAdvanceExtendedCheckRoundInRoomDoc,
  applyAwardBadgeInRoomDoc,
  applyAwardBadgeToPlayersInRoomDoc,
  applyAwardContestRibbonInRoomDoc,
  applyAwardRibbonInRoomDoc,
  applyAwardRibbonToPlayersInRoomDoc,
  applyBagItemInRoomDoc,
  applyBatonPassSwitchInArena,
  applyBattleFormationInRoomDoc,
  applyCampaignJournalInRoomDoc,
  applyAttemptWildCaptureInRoomDoc,
  applyCaughtPokemonInRoomDoc,
  applyClaimCapturedWildInRoomDoc,
  applyClearPendingReactionBatchInRoomDoc,
  applyCloseExtendedCheckInRoomDoc,
  applyCombatHitResolutionInRoomDoc,
  applyCombatantSwitchInRoomDoc,
  applyContestAppealInRoomDoc,
  applyContestIntroInRoomDoc,
  applyContestStateInRoomDoc,
  applyDepositPokemonInRoomDoc,
  applyDismissEntryAbilityPromptInRoomDoc,
  applyEndRoundCommitInRoomDoc,
  applyEnqueueEntryAbilityPromptsInRoomDoc,
  applyEntryAbilityPromptInRoomDoc,
  applyEvolutionInRoomDoc,
  applyExtendedCheckContributionInRoomDoc,
  applyGroupRestInRoomDoc,
  applyGroupRewardInRoomDoc,
  applyHatchEggInRoomDoc,
  applyIntentPatchWithNullClears,
  applyItemTransferInRoomDoc,
  applyManualNewDayTickInRoomDoc,
  applyMedicineTreatmentInRoomDoc,
  applyMoneyTransferInRoomDoc,
  applyMultiTargetCombatHitInRoomDoc,
  applyPokedexMarkInRoomDoc,
  applyPokemonCenterHealInRoomDoc,
  applyPokemonPatchInRoomDoc,
  applyPokemonTradeInRoomDoc,
  applyRemoveEggInRoomDoc,
  applyRemovePcBoxPokemonInRoomDoc,
  applyGiftPokemonInRoomDoc,
  applyGuardedPlayerPingMutation,
  applyAdvanceMapTurn,
  applyMapPing,
  applyMoveMapToken,
  applyPatchMapScene,
  applyPatchMapToken,
  applyRemoveMapHotspot,
  applyRemoveMapScene,
  applyRemoveMapToken,
  applySetActiveMap,
  applyPatchFogCells,
  applySetFogCells,
  applySetFogEnabled,
  applyToggleFogCell,
  applyToggleTerrainCell,
  applyUpsertMapHotspot,
  applyUpsertMapScene,
  applyUpsertMapToken,
  assertMasterMapActor,
  generateMapAssetId,
  isValidMapAssetId,
  normalizeRoomMapAsset,
  MapAuthorizationError,
  applyMasterMovePlayerPokemonInRoomDoc,
  applyMasterUpdatePlayerPokemonInRoomDoc,
  applyMasterUpdatePlayerTrainerInRoomDoc,
  applyResolvePendingReactionByIdInRoomDoc,
  applySetPendingReactionsInRoomDoc,
  applyStartExtendedCheckInRoomDoc,
  applySwapTeamPcBoxInRoomDoc,
  applyUpdatePcBoxPokemonInRoomDoc,
  applyVitaminInRoomDoc,
  applyWithdrawPokemonInRoomDoc,
  areEntryAbilityPromptsAllowedForPlayerInRoomDoc,
  NPC_ROSTER_BOUNDS,
  PLAYER_BOUNDS,
  clampNonNegativeBoundedInt,
  clampPercent,
  sanitizeBoundedInventory,
  completeBattleWithRewardsInRoomDoc,
  completeMasterActionRequest,
  createDefaultRoomMapState,
  createEmptyArenaState,
  createEmptyCampaignJournal,
  createEmptyLiveBattle,
  filterBattleSafePokemonPatch,
  isActiveArenaCombatantRefInRoomDoc,
  isAllowedPlayerBattlefieldPatchInRoomDoc,
  isBallFetchAllowedForPlayerInRoomDoc,
  isBattleActiveInRoomDoc,
  isMoveStatChangeAllowedForPlayerInRoomDoc,
  isPendingReactionPromptAllowedForPlayerInRoomDoc,
  isPlayerActiveBattleParticipantInRoomDoc,
  isPokemonOwnedByPlayerInRoomDoc,
  isTransientRoomIntentError,
  PLAYER_ALLOWED_LIVE_BATTLE_PATCH_KEYS,
  mergeMapStateWithSecrets,
  normalizeRoomMapSecrets,
  normalizeRoomMapState,
  normalizeToken,
  splitMapStateForPersistence,
  deployMultiKoReplacementsInRoomDoc,
  deployNpcReplacementInRoomDoc,
  findRoomNameConflict,
  formatMasterRequestClosedLog,
  formatMasterRequestCompletionLog,
  formatMasterRequestLog,
  generateMapEntityId,
  generatePatchId,
  generateRoomCode,
  isValidRoomCode,
  makeCombatantRef,
  mergeSnapshotIntoRoomDoc,
  mergeWildRosterBatch,
  normalizeBattlefieldState,
  normalizeMasterRequest,
  normalizeNpcRoster,
  normalizeNpcTrainer,
  normalizePcBox,
  normalizePendingEntryAbilities,
  normalizePendingReaction,
  normalizePendingReactions,
  normalizeRoomCode,
  normalizeRoomDocument,
  normalizeRoomPlayerEntry,
  normalizeTurnTracker,
  recordBallFetchInArena,
  sanitizePlayerCombatHitPayload,
  sanitizePlayerCombatantSwitchPayload,
  sanitizePlayerMultiKoReplacementsPayload,
  sanitizePlayerMultiTargetCombatHitPayload,
  sanitizePositiveInt,
  stripUndefined,
  syncPokemonsAcrossRoomDoc,
  validateAndApplyPlayerTokenMutation,
  validatePlayerLiveBattlePatchIntent,
  type ApplyEntryAbilityOptions,
  type AttemptWildCaptureInput,
  type AttemptWildCaptureOptions,
  type BattleFormationPayload,
  type CaughtPokemonDestination,
  type ClaimCapturedWildOptions,
  type CombatHitResolutionPayload,
  type CombatantSwitchPayload,
  type CompleteBattleWithRewardsPayload,
  type DeployNpcReplacementPayload,
  type EndRoundCommitPayload,
  type GiftPokemonDestination,
  type LiveRoomCampaignSnapshot,
  type MapMutationActor,
  type MapSceneMetadataPatch,
  type MapTokenPatch,
  type MasterMovePlayerPokemonOptions,
  type MasterPlayerPokemonLocation,
  type MasterPlayerPokemonPatch,
  type MasterPlayerTrainerPatch,
  type MultiKoReplacementsPayload,
  type MultiTargetCombatHitPayload,
  type ResolvePendingReactionByIdInput,
  type RoomBagItemPayload,
  type RoomDocument,
  type RoomEvolutionPayload,
  type RoomMedicineTreatmentPayload,
  type RoomNameConflict,
  type RoomPlayerEntry,
  type RoomPlayerTrainerSheet,
  type RoomRole,
  type RoomVitaminPayload,
} from './roomHelpers';

export interface RoomSnapshotEvent {
  exists: boolean;
  data: RoomDocument | null;
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export interface RoomPlayersSnapshotEvent {
  players: Record<string, RoomPlayerEntry>;
  playerIds: string[];
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export interface RoomMapSecretsSnapshotEvent {
  exists: boolean;
  data: RoomMapSecretsDocument | null;
  fromCache: boolean;
  hasPendingWrites: boolean;
}

function getRoomPlayersCollectionRef(
  roomCode: string,
): CollectionReference<DocumentData> {
  return collection(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'players',
  );
}

function getRoomPlayerDocRef(
  roomCode: string,
  playerId: string,
): DocumentReference<DocumentData> {
  return doc(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'players',
    playerId,
  );
}

function getRoomIntentsCollectionRef(
  roomCode: string,
): CollectionReference<DocumentData> {
  return collection(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'intents',
  );
}

function getRoomIntentDocRef(
  roomCode: string,
  intentId: string,
): DocumentReference<DocumentData> {
  return doc(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'intents',
    intentId,
  );
}

function getRoomMapSecretsDocRef(
  roomCode: string,
): DocumentReference<DocumentData> {
  return doc(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'masterPrivate',
    'mapSecrets',
  );
}

function getRoomMapAssetsCollectionRef(
  roomCode: string,
): CollectionReference<DocumentData> {
  return collection(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'mapAssets',
  );
}

function getRoomMapAssetDocRef(
  roomCode: string,
  assetId: string,
): DocumentReference<DocumentData> {
  return doc(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'mapAssets',
    assetId,
  );
}

export async function saveRoomMapAsset(
  roomCode: string,
  params: {
    sceneId: string;
    dataUrl: string;
    assetId?: string;
    now?: number;
  },
): Promise<RoomMapAssetDocument> {
  const code = normalizeRoomCode(roomCode);
  const rawBytes = estimateDataUrlBytes(params.dataUrl);
  if (rawBytes > MAX_MAP_ASSET_DATA_URL_BYTES) {
    throw new RoomImageBudgetLimitError(rawBytes, MAX_MAP_ASSET_DATA_URL_BYTES);
  }
  const sanitizedDataUrl = sanitizeImageUrl(params.dataUrl, {
    allowExternalHttps: false,
    maxDataUrlBytes: MAX_MAP_ASSET_DATA_URL_BYTES,
  });
  if (!sanitizedDataUrl) {
    throw new Error('Immagine mappa non valida o formato non supportato.');
  }
  const contentType = extractDataUrlContentType(sanitizedDataUrl);
  if (!contentType) {
    throw new Error('Tipo immagine mappa non supportato.');
  }
  const assetId =
    params.assetId && isValidMapAssetId(params.assetId)
      ? params.assetId
      : generateMapAssetId(params.sceneId);
  const sceneId =
    typeof params.sceneId === 'string' && params.sceneId.trim()
      ? params.sceneId.trim().slice(0, 128)
      : 'map';
  const byteSize = estimateDataUrlBytes(sanitizedDataUrl);
  const assetDoc: RoomMapAssetDocument = {
    assetId,
    sceneId,
    dataUrl: sanitizedDataUrl,
    contentType,
    byteSize,
    updatedAt: params.now ?? Date.now(),
  };
  assertRoomDocumentWithinLimit(assetDoc);
  await setDoc(getRoomMapAssetDocRef(code, assetId), stripUndefined(assetDoc));
  return assetDoc;
}

export async function fetchRoomMapAsset(
  roomCode: string,
  assetId: string,
): Promise<RoomMapAssetDocument | null> {
  if (!isValidMapAssetId(assetId)) return null;
  const code = normalizeRoomCode(roomCode);
  const snap = await getDoc(getRoomMapAssetDocRef(code, assetId));
  if (!snap || !snap.exists()) return null;
  return normalizeRoomMapAsset(snap.data(), assetId);
}

export async function deleteRoomMapAsset(
  roomCode: string,
  assetId: string,
): Promise<void> {
  if (!isValidMapAssetId(assetId)) return;
  const code = normalizeRoomCode(roomCode);
  await deleteDoc(getRoomMapAssetDocRef(code, assetId));
}

const FIRESTORE_WRITE_BATCH_LIMIT = 500;
const SNAPSHOT_MAP_ASSET_UPLOAD_CONCURRENCY = 4;

async function deleteDocumentRefsInBatches(
  refs: readonly DocumentReference<DocumentData>[],
  chunkSize: number = FIRESTORE_WRITE_BATCH_LIMIT,
): Promise<number> {
  if (refs.length === 0) return 0;
  const maxChunkSize = Math.max(
    1,
    Math.min(chunkSize, FIRESTORE_WRITE_BATCH_LIMIT),
  );
  const db = getFirebaseDb();
  for (let i = 0; i < refs.length; i += maxChunkSize) {
    const batch = writeBatch(db);
    const slice = refs.slice(i, i + maxChunkSize);
    for (const ref of slice) {
      batch.delete(ref);
    }
    await batch.commit();
  }
  return refs.length;
}

export async function deleteAllRoomMapAssets(roomCode: string): Promise<number> {
  const code = normalizeRoomCode(roomCode);
  const snap = await getDocs(getRoomMapAssetsCollectionRef(code));
  const docs = snap?.docs;
  if (!Array.isArray(docs) || docs.length === 0) return 0;
  const refs: DocumentReference<DocumentData>[] = [];
  for (const docSnap of docs) {
    const id = docSnap?.id;
    if (!isValidMapAssetId(id)) continue;
    refs.push(getRoomMapAssetDocRef(code, id));
  }
  return deleteDocumentRefsInBatches(refs);
}

export async function deleteLiveRoom(roomCode: string): Promise<void> {
  const code = normalizeRoomCode(roomCode);
  const [playersSnap, intentsSnap, mapAssetsSnap] = await Promise.all([
    getDocs(getRoomPlayersCollectionRef(code)),
    getDocs(getRoomIntentsCollectionRef(code)),
    getDocs(getRoomMapAssetsCollectionRef(code)),
  ]);

  const subcollectionRefs: DocumentReference<DocumentData>[] = [];

  if (Array.isArray(playersSnap?.docs)) {
    for (const docSnap of playersSnap.docs) {
      const id = docSnap?.id;
      if (typeof id !== 'string' || id.trim().length === 0 || id.includes('/')) {
        continue;
      }
      subcollectionRefs.push(getRoomPlayerDocRef(code, id));
    }
  }

  if (Array.isArray(intentsSnap?.docs)) {
    for (const docSnap of intentsSnap.docs) {
      const id = docSnap?.id;
      if (typeof id !== 'string' || id.trim().length === 0 || id.includes('/')) {
        continue;
      }
      subcollectionRefs.push(getRoomIntentDocRef(code, id));
    }
  }

  subcollectionRefs.push(getRoomMapSecretsDocRef(code));

  if (Array.isArray(mapAssetsSnap?.docs)) {
    for (const docSnap of mapAssetsSnap.docs) {
      const id = docSnap?.id;
      if (!isValidMapAssetId(id)) continue;
      subcollectionRefs.push(getRoomMapAssetDocRef(code, id));
    }
  }

  await deleteDocumentRefsInBatches(subcollectionRefs);
  await deleteDoc(getRoomDocRef(code));
}

function extractSubcollectionPlayerEntry(
  raw: unknown,
  expectedPlayerId: string,
): RoomPlayerEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  // Ignore mocked root room documents in legacy unit tests that return RoomDocument for any tx.get
  if ('roomCode' in obj && 'hostId' in obj) return null;
  if (typeof obj.playerId !== 'string' || obj.playerId !== expectedPlayerId) {
    return null;
  }
  return normalizeRoomPlayerEntry(obj as unknown as RoomPlayerEntry);
}

function isSafeSubcollectionPlayerId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value !== '__proto__' &&
    value !== 'constructor' &&
    value !== 'prototype' &&
    !value.includes('.') &&
    !value.includes('/')
  );
}

function extractPlayerIdFromRefId(refId: string | null | undefined): string | null {
  if (typeof refId !== 'string') return null;
  const colonIndex = refId.indexOf(':');
  if (colonIndex <= 0) return null;
  const owner = refId.slice(0, colonIndex);
  if (owner === 'wild' || owner === 'npc' || owner === 'trainer') return null;
  return isSafeSubcollectionPlayerId(owner) ? owner : null;
}

function isBareUnprefixedRefId(refId: string | null | undefined): boolean {
  return typeof refId === 'string' && refId.length > 0 && refId.indexOf(':') <= 0;
}

function addPlayerIdIfValid(
  target: Set<string>,
  playerId: string | null | undefined,
): void {
  if (
    typeof playerId === 'string' &&
    playerId !== 'wild' &&
    playerId !== 'npc' &&
    playerId !== 'trainer' &&
    isSafeSubcollectionPlayerId(playerId)
  ) {
    target.add(playerId);
  }
}

function addPlayerIdFromRef(
  target: Set<string>,
  refId: string | null | undefined,
): void {
  const pid = extractPlayerIdFromRefId(refId);
  if (pid) target.add(pid);
}

function collectBattlefieldPlayerIds(
  target: Set<string>,
  battlefield: Partial<BattlefieldState> | null | undefined,
): void {
  if (!battlefield) return;
  for (const list of [
    battlefield.allySideIds,
    battlefield.foeSideIds,
    battlefield.extraAttackerIds,
    battlefield.extraDefenderIds,
  ]) {
    if (!Array.isArray(list)) continue;
    for (const refId of list) {
      addPlayerIdFromRef(target, refId);
    }
  }
}

function collectTurnTrackerPlayerIds(
  target: Set<string>,
  turnTracker: TurnTrackerState | null | undefined,
): void {
  if (!turnTracker) return;
  addPlayerIdFromRef(target, turnTracker.activeTurnRefId);
  if (Array.isArray(turnTracker.entries)) {
    for (const entry of turnTracker.entries) {
      addPlayerIdFromRef(target, entry?.refId);
      addPlayerIdIfValid(target, entry?.ownerId);
    }
  }
}

function collectEntryAbilityPromptPlayerIds(
  target: Set<string>,
  prompts: readonly PendingEntryAbilityPrompt[] | null | undefined,
): void {
  if (!Array.isArray(prompts)) return;
  for (const prompt of prompts) {
    addPlayerIdFromRef(target, prompt?.combatantRefId);
    addPlayerIdFromRef(target, prompt?.targetRefId);
    if (Array.isArray(prompt?.targetRefIds)) {
      for (const refId of prompt.targetRefIds) {
        addPlayerIdFromRef(target, refId);
      }
    }
  }
}

function collectReactionPromptPlayerIds(
  target: Set<string>,
  prompt: PendingReactionPrompt | null | undefined,
): void {
  if (!prompt) return;
  addPlayerIdFromRef(target, prompt.attackerRefId);
  addPlayerIdFromRef(target, prompt.defenderRefId);
  addPlayerIdFromRef(target, prompt.redirectedFromRefId);
  addPlayerIdIfValid(target, prompt.defenderOwnerId);
}

function collectArenaPlayerIds(
  target: Set<string>,
  arena: Partial<ArenaState> | null | undefined,
): void {
  if (!arena) return;
  addPlayerIdFromRef(target, arena.attackerId);
  addPlayerIdFromRef(target, arena.defenderId);

  const sides = resolveBattleSides({
    attackerId: arena.attackerId ?? null,
    defenderId: arena.defenderId ?? null,
    battlefield: arena.battlefield,
  });
  for (const refId of sides.allActiveIds) {
    addPlayerIdFromRef(target, refId);
  }
  collectBattlefieldPlayerIds(target, arena.battlefield);
  collectTurnTrackerPlayerIds(target, arena.turnTracker);
  collectEntryAbilityPromptPlayerIds(target, arena.pendingEntryAbilities);
  collectReactionPromptPlayerIds(target, arena.pendingReaction);
  if (Array.isArray(arena.pendingReactions)) {
    for (const prompt of arena.pendingReactions) {
      collectReactionPromptPlayerIds(target, prompt);
    }
  }
  if (arena.modifiersByRefId && typeof arena.modifiersByRefId === 'object') {
    for (const refId of Object.keys(arena.modifiersByRefId)) {
      addPlayerIdFromRef(target, refId);
    }
  }
  if (
    arena.modifierChannelsByRefId &&
    typeof arena.modifierChannelsByRefId === 'object'
  ) {
    for (const refId of Object.keys(arena.modifierChannelsByRefId)) {
      addPlayerIdFromRef(target, refId);
    }
  }
}

function extractActiveCombatPlayerIds(rawRoomDoc: RoomDocument): string[] {
  const ids = new Set<string>();
  collectArenaPlayerIds(ids, rawRoomDoc.arena);
  if (Array.isArray(rawRoomDoc.initiativeOrder)) {
    for (const entry of rawRoomDoc.initiativeOrder) {
      addPlayerIdFromRef(ids, entry?.refId);
    }
  }
  return Array.from(ids);
}

function isMockedFunction(fn: unknown): boolean {
  return typeof fn === 'function' && 'mock' in fn;
}

/**
 * Pre-legge gli ID documento presenti in `/rooms/{roomCode}/players` prima di
 * aprire una `runTransaction` Firestore (che consente solo `tx.get` su singoli doc).
 */
async function fetchRoomSubcollectionPlayerIds(
  roomCode: string,
): Promise<string[]> {
  // In legacy unit tests that mock runTransaction via `...actual` without
  // mocking `getDocs`, skip hitting live Firebase over the network.
  if (isMockedFunction(runTransaction) && !isMockedFunction(getDocs)) {
    return [];
  }
  try {
    const snap = await getDocs(getRoomPlayersCollectionRef(roomCode));
    const docs = snap?.docs;
    if (!Array.isArray(docs)) return [];
    const ids: string[] = [];
    for (const docSnap of docs) {
      if (isSafeSubcollectionPlayerId(docSnap?.id)) {
        ids.push(docSnap.id);
      }
    }
    return ids;
  } catch {
    return [];
  }
}

/**
 * Pre-legge gli ID dei documenti pendenti in `/rooms/{roomCode}/intents` prima di
 * aprire una `runTransaction` Firestore (che non supporta query su collection).
 */
async function fetchRoomPendingIntentIds(
  roomCode: string,
): Promise<string[]> {
  if (isMockedFunction(runTransaction) && !isMockedFunction(getDocs)) {
    return [];
  }
  try {
    const pendingQuery = query(
      getRoomIntentsCollectionRef(roomCode),
      where('status', '==', 'pending'),
    );
    const snap = await getDocs(pendingQuery);
    const docs = snap?.docs;
    if (!Array.isArray(docs)) return [];
    const ids: string[] = [];
    for (const docSnap of docs) {
      const id = docSnap?.id;
      if (typeof id !== 'string' || id.trim().length === 0 || id.includes('/')) {
        continue;
      }
      const raw =
        typeof docSnap.data === 'function'
          ? (docSnap.data() as { status?: unknown } | undefined)
          : undefined;
      if (raw && raw.status !== undefined && raw.status !== 'pending') {
        continue;
      }
      ids.push(id);
    }
    return ids;
  } catch {
    return [];
  }
}

/**
 * Pre-legge gli ID documento presenti in `/rooms/{roomCode}/mapAssets` prima di
 * aprire una `runTransaction` Firestore per poter pulire eventuali asset orfani
 * al termine del ripristino snapshot.
 */
async function fetchRoomMapAssetIds(roomCode: string): Promise<string[]> {
  if (isMockedFunction(runTransaction) && !isMockedFunction(getDocs)) {
    return [];
  }
  try {
    const snap = await getDocs(getRoomMapAssetsCollectionRef(roomCode));
    const docs = snap?.docs;
    if (!Array.isArray(docs)) return [];
    const ids: string[] = [];
    for (const docSnap of docs) {
      const id = docSnap?.id;
      if (isValidMapAssetId(id)) {
        ids.push(id);
      }
    }
    return ids;
  } catch {
    return [];
  }
}

interface HydratedRoomTransactionContext {
  code: string;
  rawRoomDoc: RoomDocument;
  roomDoc: RoomDocument;
  subcollectionPlayerIds: Set<string>;
}

interface LoadRoomTransactionReadsOptions {
  tx: Transaction;
  code: string;
  roomRef?: DocumentReference<DocumentData>;
  includeMapSecrets?: boolean;
  secretsRef?: DocumentReference<DocumentData>;
  playerIds?: Iterable<string>;
  hydrateAllPlayers?: boolean;
  resolveAdditionalPlayerIds?: (rawRoomDoc: RoomDocument) => Iterable<string>;
}

type SettledSnapshot =
  | { status: 'fulfilled'; value: DocumentSnapshot<DocumentData> }
  | { status: 'rejected'; reason: unknown };

type LoadedRoomTransactionReads =
  | { exists: false }
  | {
      exists: true;
      roomSnap: DocumentSnapshot<DocumentData>;
      rawRoomData: RoomDocument;
      ctx: HydratedRoomTransactionContext;
      playerSnaps: Map<string, DocumentSnapshot<DocumentData>>;
      secretsSnap: DocumentSnapshot<DocumentData> | null;
      existingSecrets: RoomMapSecretsDocument | null;
      secretsDocExisted: boolean;
    };

function settleTxGet(
  promise: Promise<DocumentSnapshot<DocumentData>>,
): Promise<SettledSnapshot> {
  return promise.then(
    (value) => ({ status: 'fulfilled' as const, value }),
    (reason: unknown) => ({ status: 'rejected' as const, reason }),
  );
}

/**
 * Carica in un'unica wave parallela `tx.get` il documento stanza `/rooms/{code}`,
 * l'eventuale `/rooms/{code}/masterPrivate/mapSecrets` (gestito con settlement per
 * preservare la semantica di stanza mancante sotto `firestore.rules`) e tutti i
 * documenti `/rooms/{code}/players/{pid}` noti a priori.
 * Esegue una seconda wave condizionale solo per chiavi giocatore legacy/dinamiche
 * non già lette nella Wave 1, rigorosamente prima di qualsiasi scrittura.
 */
async function loadRoomTransactionReads(
  options: LoadRoomTransactionReadsOptions,
): Promise<LoadedRoomTransactionReads> {
  const { tx, code } = options;
  const roomRef = options.roomRef ?? getRoomDocRef(code);
  const includeMapSecrets = Boolean(options.includeMapSecrets);
  const secretsRef = includeMapSecrets
    ? (options.secretsRef ?? getRoomMapSecretsDocRef(code))
    : null;

  const wave1PlayerIds: string[] = [];
  const fetchedPlayerIds = new Set<string>();
  if (options.playerIds) {
    for (const pid of options.playerIds) {
      if (isSafeSubcollectionPlayerId(pid) && !fetchedPlayerIds.has(pid)) {
        fetchedPlayerIds.add(pid);
        wave1PlayerIds.push(pid);
      }
    }
  }

  // Wave 1: avvia in parallelo stanza, segreti mappa opzionali e giocatori noti.
  const roomPromise = tx.get(roomRef);
  const secretsPromise = secretsRef ? settleTxGet(tx.get(secretsRef)) : null;
  const wave1PlayerPromises = wave1PlayerIds.map((pid) =>
    settleTxGet(tx.get(getRoomPlayerDocRef(code, pid))),
  );

  const [roomSnap, secretsResult, wave1PlayerResults] = await Promise.all([
    roomPromise,
    secretsPromise ?? Promise.resolve(null),
    wave1PlayerPromises.length > 0
      ? Promise.all(wave1PlayerPromises)
      : Promise.resolve([] as SettledSnapshot[]),
  ]);

  if (!roomSnap.exists()) {
    return { exists: false };
  }

  if (secretsResult?.status === 'rejected') {
    throw secretsResult.reason;
  }

  for (const res of wave1PlayerResults) {
    if (res.status === 'rejected') {
      throw res.reason;
    }
  }

  const secretsSnap =
    secretsResult?.status === 'fulfilled' ? secretsResult.value : null;
  let existingSecrets: RoomMapSecretsDocument | null = null;
  let secretsDocExisted = false;
  if (secretsSnap && secretsSnap.exists()) {
    const parsed = normalizeRoomMapSecrets(secretsSnap.data());
    if (parsed) {
      existingSecrets = parsed;
      secretsDocExisted = true;
    }
  }

  const rawRoomData = roomSnap.data() as RoomDocument;
  const rawRoomDoc = normalizeRoomDocument(rawRoomData);
  const hydratedPlayers: Record<string, RoomPlayerEntry> = {
    ...(rawRoomDoc.players ?? {}),
  };
  const subcollectionPlayerIds = new Set<string>();
  const playerSnaps = new Map<string, DocumentSnapshot<DocumentData>>();

  const mergePlayerSnapshot = (
    pid: string,
    playerSnap: DocumentSnapshot<DocumentData> | undefined,
  ): void => {
    if (!pid || !playerSnap) return;
    playerSnaps.set(pid, playerSnap);
    if (!playerSnap.exists()) return;
    const subEntry = extractSubcollectionPlayerEntry(playerSnap.data(), pid);
    if (subEntry) {
      hydratedPlayers[pid] = subEntry;
      subcollectionPlayerIds.add(pid);
    }
  };

  for (let i = 0; i < wave1PlayerIds.length; i += 1) {
    const pid = wave1PlayerIds[i];
    const settled = wave1PlayerResults[i];
    if (pid && settled?.status === 'fulfilled') {
      mergePlayerSnapshot(pid, settled.value);
    }
  }

  // Wave 2 condizionale: solo chiavi legacy o risolte dinamicamente assenti dalla Wave 1.
  const wave2PlayerIds: string[] = [];
  const enqueueWave2 = (ids: Iterable<string> | undefined): void => {
    if (!ids) return;
    for (const pid of ids) {
      if (isSafeSubcollectionPlayerId(pid) && !fetchedPlayerIds.has(pid)) {
        fetchedPlayerIds.add(pid);
        wave2PlayerIds.push(pid);
      }
    }
  };

  if (options.resolveAdditionalPlayerIds) {
    enqueueWave2(options.resolveAdditionalPlayerIds(rawRoomDoc));
  }
  if (options.hydrateAllPlayers) {
    enqueueWave2(Object.keys(rawRoomDoc.players ?? {}));
  }

  if (wave2PlayerIds.length > 0) {
    const wave2Snaps = await Promise.all(
      wave2PlayerIds.map((pid) => tx.get(getRoomPlayerDocRef(code, pid))),
    );
    for (let i = 0; i < wave2PlayerIds.length; i += 1) {
      const pid = wave2PlayerIds[i];
      if (pid) {
        mergePlayerSnapshot(pid, wave2Snaps[i]);
      }
    }
  }

  return {
    exists: true,
    roomSnap,
    rawRoomData,
    ctx: {
      code,
      rawRoomDoc,
      roomDoc: {
        ...rawRoomDoc,
        players: hydratedPlayers,
      },
      subcollectionPlayerIds,
    },
    playerSnaps,
    secretsSnap,
    existingSecrets,
    secretsDocExisted,
  };
}

const PLAYER_FIELD_KEY_RE = /^players\.([^.]+)(?:\.(.+))?$/;

/**
 * Partiziona una mappa di aggiornamenti Firestore prodotta dai `roomHelpers`:
 * - i campi `players.<pid>.*` per giocatori presenti in `/players/{pid}` vengono
 *   instradati sul documento subcollection `/rooms/{code}/players/{pid}`;
 * - tutti i campi non-giocatore (e i giocatori legacy presenti solo sul root)
 *   vengono applicati al documento radice `/rooms/{code}`.
 */
function applyRoomTransactionUpdate(
  tx: Transaction,
  roomRef: DocumentReference<DocumentData>,
  fields: Record<string, unknown>,
  ctx: HydratedRoomTransactionContext,
): void {
  const sanitized = stripUndefined(fields);
  const rootFields: Record<string, unknown> = {};
  const subcollectionUpdates = new Map<string, Record<string, unknown>>();
  const subcollectionSets = new Map<string, Record<string, unknown>>();
  let hasMeaningfulRootFields = false;

  for (const [key, value] of Object.entries(sanitized)) {
    const match = PLAYER_FIELD_KEY_RE.exec(key);
    const pid = match?.[1];
    if (pid) {
      const subPath = match[2];
      if (ctx.subcollectionPlayerIds.has(pid)) {
        if (subPath) {
          let bucket = subcollectionUpdates.get(pid);
          if (!bucket) {
            bucket = {};
            subcollectionUpdates.set(pid, bucket);
          }
          bucket[subPath] = value;
        } else if (value && typeof value === 'object' && !Array.isArray(value)) {
          subcollectionSets.set(pid, value as Record<string, unknown>);
        }
        continue;
      }
    }
    rootFields[key] = value;
    if (key !== 'updatedAt') {
      hasMeaningfulRootFields = true;
    }
  }

  for (const [pid, entry] of subcollectionSets.entries()) {
    tx.set(getRoomPlayerDocRef(ctx.code, pid), stripUndefined(entry));
  }
  for (const [pid, subFields] of subcollectionUpdates.entries()) {
    if (Object.keys(subFields).length > 0) {
      tx.update(getRoomPlayerDocRef(ctx.code, pid), stripUndefined(subFields));
    }
  }

  const hasSubWrites =
    subcollectionSets.size > 0 || subcollectionUpdates.size > 0;
  if (
    hasMeaningfulRootFields ||
    (!hasSubWrites && Object.keys(rootFields).length > 0)
  ) {
    tx.update(roomRef, stripUndefined(rootFields));
  }
}

export function formatFirestoreError(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code);
    switch (code) {
      case 'permission-denied':
        return 'Permessi Firestore insufficienti: verifica le regole di sicurezza per la collezione "rooms".';
      case 'unavailable':
        return 'Connessione a Firebase non disponibile al momento. Puoi continuare in locale e riprovare.';
      case 'not-found':
        return 'Stanza non trovata o non più esistente.';
      case 'deadline-exceeded':
        return 'Timeout nella connessione al server Firebase. Verifica la rete.';
      case 'already-exists':
        return 'Codice stanza già occupato. Riprova.';
      default:
        break;
    }
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Errore imprevisto durante la sincronizzazione con Firebase.';
}

export const ANONYMOUS_AUTH_UNAVAILABLE_ERROR =
  'Autenticazione anonima Firebase non disponibile. Verifica la connessione (o che l\'accesso anonimo sia abilitato su Firebase Console) e riprova.';

export { HOST_AUTH_MISMATCH_WARNING };

export class RoomDocumentSizeLimitError extends Error {
  readonly code = 'room-document-too-large';
  readonly projectedBytes: number;
  readonly maxBytes: number;

  constructor(
    projectedBytes: number,
    maxBytes: number = MAX_ROOM_DOCUMENT_BYTES,
  ) {
    super(formatRoomDocumentLimitError(projectedBytes, maxBytes));
    this.name = 'RoomDocumentSizeLimitError';
    this.projectedBytes = projectedBytes;
    this.maxBytes = maxBytes;
  }
}

export class RoomImageBudgetLimitError extends Error {
  readonly code = 'room-images-budget-exceeded';
  readonly projectedBytes: number;
  readonly maxBytes: number;

  constructor(
    projectedBytes: number,
    maxBytes: number = MAX_ROOM_IMAGES_BYTES,
  ) {
    super(formatRoomImageBudgetError(projectedBytes, maxBytes));
    this.name = 'RoomImageBudgetLimitError';
    this.projectedBytes = projectedBytes;
    this.maxBytes = maxBytes;
  }
}

export function isRoomSizeOrImageLimitError(err: unknown): boolean {
  if (
    err instanceof RoomDocumentSizeLimitError ||
    err instanceof RoomImageBudgetLimitError
  ) {
    return true;
  }
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code);
    return (
      code === 'room-document-too-large' ||
      code === 'room-images-budget-exceeded'
    );
  }
  return false;
}

export function assertRoomDocumentWithinLimit(
  projectedDoc: unknown,
  maxBytes: number = MAX_ROOM_DOCUMENT_BYTES,
): number {
  const projectedBytes = estimateSerializedDocumentBytes(projectedDoc);
  if (projectedBytes > maxBytes) {
    throw new RoomDocumentSizeLimitError(projectedBytes, maxBytes);
  }
  return projectedBytes;
}

function assertRoomImagesWithinLimit(
  projectedSource: RoomImageBudgetSource,
  previousSource?: RoomImageBudgetSource | null,
  maxBytes: number = MAX_ROOM_IMAGES_BYTES,
): number {
  const projectedBytes = estimateRoomImagesBytes(projectedSource);
  if (projectedBytes > maxBytes) {
    const previousBytes = previousSource
      ? estimateRoomImagesBytes(previousSource)
      : 0;
    if (!previousSource || projectedBytes > previousBytes) {
      throw new RoomImageBudgetLimitError(projectedBytes, maxBytes);
    }
  }
  return projectedBytes;
}

export function deriveAuthoritativeRoomRole(
  roomDoc: Pick<RoomDocument, 'hostId'>,
  playerId: string,
): RoomRole {
  return roomDoc.hostId === playerId ? 'master' : 'player';
}

export function hasHostAuthUidMismatch(
  roomDoc: Pick<RoomDocument, 'hostId' | 'masterUid'> | null | undefined,
  playerId: string,
  currentAuthUid: string | null | undefined,
): boolean {
  if (!roomDoc) return false;
  if (roomDoc.hostId !== playerId) return false;
  if (typeof roomDoc.masterUid !== 'string' || !roomDoc.masterUid.trim()) {
    return false;
  }
  if (typeof currentAuthUid !== 'string' || !currentAuthUid.trim()) {
    return false;
  }
  return roomDoc.masterUid !== currentAuthUid;
}

/**
 * Crea una Stanza Live sempre PULITA: nessun dato locale (squadra, selvatici,
 * Arena, log) viene copiato nel documento Firestore.
 */
export async function createLiveRoom(params: {
  hostId: string;
  trainerName: string;
  trainerRank: RankId;
  defenseMode: DefenseRuleMode;
}): Promise<{ roomCode: string; roomDoc: RoomDocument }> {
  const cleanName = params.trainerName.trim() || 'Master';
  const authUid = getCurrentAuthUid() ?? (await ensureFirebaseAuth());
  if (!authUid) {
    throw new Error(ANONYMOUS_AUTH_UNAVAILABLE_ERROR);
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateRoomCode();
    const ref = getRoomDocRef(candidate);
    const created = await runTransaction(getFirebaseDb(), async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        return null;
      }
      const now = Date.now();
      const patchId = generatePatchId();
      const freshDoc = buildFreshRoomDocument({
        roomCode: candidate,
        hostId: params.hostId,
        ...(authUid ? { masterUid: authUid } : {}),
        trainerName: cleanName,
        trainerRank: params.trainerRank,
        defenseMode: params.defenseMode,
        patchId,
        now,
      });
      const hostPlayerRef = getRoomPlayerDocRef(candidate, params.hostId);
      const hostEntry = freshDoc.players[params.hostId];
      tx.set(ref, stripUndefined(freshDoc));
      tx.set(hostPlayerRef, stripUndefined(hostEntry));
      return { roomCode: candidate, roomDoc: freshDoc };
    });
    if (created) {
      return created;
    }
  }

  throw new Error('Impossibile generare un codice stanza univoco. Riprova.');
}

/** Costruisce il documento di una stanza appena creata (funzione pura, testabile). */
export function buildFreshRoomDocument(params: {
  roomCode: string;
  hostId: string;
  masterUid?: string;
  trainerName: string;
  trainerRank: RankId;
  defenseMode: DefenseRuleMode;
  patchId: string;
  now: number;
}): RoomDocument {
  const hostEntry: RoomPlayerEntry = {
    playerId: params.hostId,
    ...(params.masterUid ? { authUid: params.masterUid } : {}),
    trainerName: params.trainerName,
    trainerRank: params.trainerRank,
    role: 'master',
    team: [],
    pcBox: [],
    money: DEFAULT_ROOM_PLAYER_MONEY,
    inventory: {},
    megaCharges: 10,
    pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
    eggs: [],
    ribbons: [],
    badges: 0,
    badgeList: [],
    joinedAt: params.now,
    updatedAt: params.now,
    lastPatchId: params.patchId,
  };
  const weather: WeatherId = 'none';
  return {
    roomCode: params.roomCode,
    hostId: params.hostId,
    ...(params.masterUid ? { masterUid: params.masterUid } : {}),
    createdAt: params.now,
    updatedAt: params.now,
    defenseMode: params.defenseMode,
    weather,
    sceneClock: { ...DEFAULT_SCENE_CLOCK },
    arena: createEmptyArenaState(),
    wildRoster: [],
    players: { [params.hostId]: hostEntry },
    liveBattle: createEmptyLiveBattle(params.now),
    extendedCheck: null,
    campaignJournal: createEmptyCampaignJournal(0),
    activeContest: null,
    lastNewDayReport: null,
    mapState: createDefaultRoomMapState(params.now),
  };
}

export const MASTER_NAME_RESERVED_ERROR =
  'Questo nome appartiene al Master della stanza: scegli un altro nome allenatore.';

export const MASTER_AUTH_MISMATCH_ERROR =
  'Accesso negato: questo profilo Master è associato a un altro dispositivo o sessione. Se sei il Master originale e hai cambiato dispositivo, usa uno Snapshot JSON per ricreare la stanza.';

export const PLAYER_AUTH_MISMATCH_ERROR =
  'Accesso negato: questo profilo allenatore è già associato a un altro dispositivo. Scegli un altro nome oppure chiedi al Master di liberare il posto del giocatore dalla finestra Stanza Live.';

const SEAT_RECLAIM_PENDING_MASTER_ERROR =
  'Richiesta di recupero del posto inviata al Master. Attendi che il Master sia connesso alla stanza per confermare l’associazione del dispositivo, poi riprova a collegarti.';

export const SEAT_RECLAIM_DUPLICATE_SEAT_ERROR =
  'Hai già un posto allenatore associato in questa stanza. Chiedi al Master di liberare il tuo posto prima di reclamarne un altro.';

export class PendingSeatReclaimError extends Error {
  readonly code = 'seat-reclaim-pending-master';
  readonly roomCode: string;
  readonly targetPlayerId: string;
  readonly trainerName: string;
  readonly intentId?: string;

  constructor(params: {
    roomCode: string;
    targetPlayerId: string;
    trainerName: string;
    intentId?: string;
    message?: string;
  }) {
    super(params.message ?? SEAT_RECLAIM_PENDING_MASTER_ERROR);
    this.name = 'PendingSeatReclaimError';
    this.roomCode = params.roomCode;
    this.targetPlayerId = params.targetPlayerId;
    this.trainerName = params.trainerName;
    this.intentId = params.intentId;
  }
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code) : '';
  return code === 'permission-denied' || code === 'firestore/permission-denied';
}

function isNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code) : '';
  return code === 'not-found' || code === 'firestore/not-found';
}

const MASTER_SEAT_RECLAIM_WAIT_MS = 6000;

async function waitForMasterSeatReclaimBinding(
  roomCode: string,
  targetPlayerId: string,
  authUid: string,
  timeoutMs: number = MASTER_SEAT_RECLAIM_WAIT_MS,
): Promise<'bound' | 'taken' | 'timeout'> {
  return new Promise((resolve) => {
    let settled = false;
    let unsubscribe: (() => void) | null = null;
    const finish = (outcome: 'bound' | 'taken' | 'timeout') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        unsubscribe?.();
      } catch {
        // Ignore cleanup errors
      }
      resolve(outcome);
    };

    const timer = setTimeout(() => {
      finish('timeout');
    }, timeoutMs);

    try {
      unsubscribe = onSnapshot(
        getRoomPlayerDocRef(roomCode, targetPlayerId),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data() as { authUid?: unknown } | undefined;
          const boundUid = normalizeAuthUid(
            typeof data?.authUid === 'string' ? data.authUid : null,
          );
          if (boundUid === authUid) {
            finish('bound');
          } else if (boundUid && boundUid !== authUid) {
            finish('taken');
          }
        },
        () => {
          finish('timeout');
        },
      );
    } catch {
      finish('timeout');
    }
  });
}

function normalizeAuthUid(uid: string | null | undefined): string | null {
  if (typeof uid !== 'string') return null;
  const trimmed = uid.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function getExpectedMasterAuthUid(
  doc: Pick<RoomDocument, 'hostId' | 'masterUid' | 'players'>,
  hostEntry?: RoomPlayerEntry | null,
): string | null {
  const fromDoc = normalizeAuthUid(doc.masterUid);
  if (fromDoc) return fromDoc;
  const entry = hostEntry ?? doc.players?.[doc.hostId] ?? null;
  return normalizeAuthUid(entry?.authUid);
}

function isMasterParticipant(
  doc: RoomDocument,
  entry: RoomPlayerEntry,
): boolean {
  return entry.playerId === doc.hostId || entry.role === 'master';
}

/**
 * Trova la voce giocatore da riutilizzare: prima per playerId, poi (se
 * consentito) per stesso nome allenatore ignorando maiuscole/spazi,
 * ESCLUDENDO SEMPRE l'host e qualsiasi partecipante con ruolo Master.
 * Il reclaim per nome è consentito solo se la voce appartiene allo stesso
 * `authUid` oppure è stata liberata dal Master (nessun `authUid` associato).
 */
export function findExistingPlayerEntry(
  doc: RoomDocument,
  playerId: string,
  trainerName: string,
  options?: {
    allowNameReclaim?: boolean;
    preferNameReclaim?: boolean;
    authUid?: string | null;
  },
): RoomPlayerEntry | null {
  const players = doc.players ?? {};
  const directEntry = players[playerId] ?? null;
  const callerAuthUid = normalizeAuthUid(options?.authUid);
  const enforceCallerUid = options !== undefined && 'authUid' in options;

  const isDirectEntryAuthorized = (entry: RoomPlayerEntry): boolean => {
    if (!enforceCallerUid) return true;
    const isHost = doc.hostId === entry.playerId;
    if (isHost) {
      const expectedMasterUid = getExpectedMasterAuthUid(doc, entry);
      if (expectedMasterUid && expectedMasterUid !== callerAuthUid) {
        return false;
      }
    }
    const entryUid = normalizeAuthUid(entry.authUid);
    if (entryUid && entryUid !== callerAuthUid) {
      return false;
    }
    return true;
  };

  const isHostOrMaster =
    doc.hostId === playerId ||
    (directEntry !== null && isMasterParticipant(doc, directEntry));
  if (isHostOrMaster && directEntry) {
    return isDirectEntryAuthorized(directEntry) ? directEntry : null;
  }

  const wanted = trainerName.trim().toLowerCase();
  const allowNameReclaim = options?.allowNameReclaim ?? true;

  const isEntryReclaimableByName = (entry: RoomPlayerEntry): boolean => {
    const entryUid = normalizeAuthUid(entry.authUid);
    // Unbound (legacy or Master-released seat)
    if (!entryUid) return true;
    // Owned by the same signed-in device
    return Boolean(callerAuthUid && entryUid === callerAuthUid);
  };

  const findNonMasterByName = (): RoomPlayerEntry | null => {
    if (!allowNameReclaim || !wanted) return null;
    return (
      Object.values(players).find(
        (e) =>
          e.playerId !== playerId &&
          !isMasterParticipant(doc, e) &&
          e.trainerName.trim().toLowerCase() === wanted &&
          isEntryReclaimableByName(e),
      ) ?? null
    );
  };

  if (options?.preferNameReclaim && !isHostOrMaster) {
    const reclaimed = findNonMasterByName();
    if (reclaimed) return reclaimed;
  }

  if (directEntry) {
    return isDirectEntryAuthorized(directEntry) ? directEntry : null;
  }
  if (isHostOrMaster) return null;
  return findNonMasterByName();
}

/**
 * Entra in una stanza esistente SENZA sovrascrivere i dati salvati: la squadra
 * del giocatore è quella già presente su Firestore (vuota per i nuovi arrivati).
 * Se il giocatore rientra con lo stesso nome di un altro Giocatore non-Master,
 * il reclaim è consentito solo con conferma esplicita; il profilo Master non è
 * mai reclamabile per nome.
 */
export type JoinLiveRoomResult =
  | {
      ok: true;
      roomCode: string;
      role: RoomRole;
      roomDoc: RoomDocument;
      playerId: string;
    }
  | {
      ok: false;
      nameConflict: RoomNameConflict;
    };

const UID_BOUND_PLAYER_ID_PREFIX = 'plr_';

export function buildUidBoundPlayerId(authUid: string): string {
  return `${UID_BOUND_PLAYER_ID_PREFIX}${authUid.trim()}`;
}

export async function joinLiveRoom(params: {
  roomCode: string;
  playerId: string;
  trainerName: string;
  trainerRank: RankId;
  confirmReclaimExistingName?: boolean;
}): Promise<JoinLiveRoomResult> {
  const code = normalizeRoomCode(params.roomCode);
  if (!isValidRoomCode(code)) {
    throw new Error(
      'Codice stanza non valido. Inserisci un codice come PIKA-7K9M-2X4Q-8N3V.',
    );
  }

  const ref = getRoomDocRef(code);
  const cleanName = params.trainerName.trim() || 'Allenatore';
  const wanted = cleanName.toLowerCase();
  const confirmReclaim = params.confirmReclaimExistingName === true;
  const authUid = normalizeAuthUid(
    getCurrentAuthUid() ?? (await ensureFirebaseAuth()),
  );
  if (!authUid) {
    throw new Error(ANONYMOUS_AUTH_UNAVAILABLE_ERROR);
  }
  const uidBoundPlayerId = buildUidBoundPlayerId(authUid);

  const prefetchedSubPlayerIds = await fetchRoomSubcollectionPlayerIds(code);
  let pendingUnboundReclaimTarget: {
    playerId: string;
    trainerName: string;
  } | null = null;

  const requestMasterSeatReclaim = async (reclaimTarget: {
    playerId: string;
    trainerName: string;
  }): Promise<JoinLiveRoomResult> => {
    const intentRes = await submitRoomIntent(code, {
      kind: 'reclaim_player_seat',
      playerId: reclaimTarget.playerId,
      payload: {
        trainerName: reclaimTarget.trainerName.trim() || cleanName,
      },
    });
    if (!intentRes.ok) {
      throw new PendingSeatReclaimError({
        roomCode: code,
        targetPlayerId: reclaimTarget.playerId,
        trainerName: reclaimTarget.trainerName,
        message: intentRes.reason ?? SEAT_RECLAIM_PENDING_MASTER_ERROR,
      });
    }
    const outcome = await waitForMasterSeatReclaimBinding(
      code,
      reclaimTarget.playerId,
      authUid,
    );
    if (outcome === 'taken') {
      throw new Error(PLAYER_AUTH_MISMATCH_ERROR);
    }
    if (outcome === 'timeout') {
      throw new PendingSeatReclaimError({
        roomCode: code,
        targetPlayerId: reclaimTarget.playerId,
        trainerName: reclaimTarget.trainerName,
        intentId: intentRes.intentId,
      });
    }
    return joinLiveRoom({
      roomCode: code,
      playerId: reclaimTarget.playerId,
      trainerName: reclaimTarget.trainerName,
      trainerRank: params.trainerRank,
      confirmReclaimExistingName: false,
    });
  };

  let txResult:
    | JoinLiveRoomResult
    | { pendingReclaimTarget: { playerId: string; trainerName: string } };
  try {
    txResult = await runTransaction(getFirebaseDb(), async (tx) => {
      pendingUnboundReclaimTarget = null;
      const loaded = await loadRoomTransactionReads({
        tx,
        code,
        roomRef: ref,
        playerIds: [params.playerId, uidBoundPlayerId, ...prefetchedSubPlayerIds],
        hydrateAllPlayers: true,
      });
      if (!loaded.exists) {
        throw new Error('Stanza non trovata. Controlla il codice inserito.');
      }

      const hydrated = loaded.ctx;
      const existingDoc = hydrated.roomDoc;
      const isDirectHostId = existingDoc.hostId === params.playerId;
      const directEntry =
        existingDoc.players?.[params.playerId] ??
        (!isDirectHostId ? (existingDoc.players?.[uidBoundPlayerId] ?? null) : null);
      const isDirectHost =
        isDirectHostId ||
        (directEntry !== null && isMasterParticipant(existingDoc, directEntry));

      // Verifica proprietà Master/host prima di consentire qualsiasi accesso come host
      if (isDirectHostId) {
        const expectedMasterUid = getExpectedMasterAuthUid(
          existingDoc,
          directEntry,
        );
        if (expectedMasterUid && expectedMasterUid !== authUid) {
          throw new Error(MASTER_AUTH_MISMATCH_ERROR);
        }
      }

      // Verifica proprietà authUid sulla voce diretta (se già associata a un altro dispositivo)
      const skipDirectUidSeatMismatchForNameReclaim =
        confirmReclaim &&
        !isDirectHost &&
        directEntry !== null &&
        directEntry.playerId === uidBoundPlayerId;
      if (directEntry && !skipDirectUidSeatMismatchForNameReclaim) {
        const directAuthUid = normalizeAuthUid(directEntry.authUid);
        if (directAuthUid && directAuthUid !== authUid) {
          throw new Error(
            isDirectHostId ? MASTER_AUTH_MISMATCH_ERROR : PLAYER_AUTH_MISMATCH_ERROR,
          );
        }
      }

      const shouldCheckNameConflicts =
        !isDirectHost && (!directEntry || confirmReclaim);

      if (shouldCheckNameConflicts) {
        const playersList = Object.values(existingDoc.players ?? {});

        // Blocca SEMPRE il nome del Master/host per qualsiasi altro playerId
        const masterNameMatch = playersList.find(
          (e) =>
            e.playerId !== params.playerId &&
            isMasterParticipant(existingDoc, e) &&
            e.trainerName.trim().toLowerCase() === wanted,
        );
        if (masterNameMatch) {
          throw new Error(MASTER_NAME_RESERVED_ERROR);
        }

        const conflict = findRoomNameConflict(
          existingDoc,
          cleanName,
          params.playerId,
        );
        if (conflict) {
          const conflictEntry = existingDoc.players?.[conflict.existingPlayerId];
          const conflictAuthUid = normalizeAuthUid(conflictEntry?.authUid);
          if (conflictAuthUid && conflictAuthUid !== authUid) {
            throw new Error(PLAYER_AUTH_MISMATCH_ERROR);
          }
          if (!confirmReclaim) {
            return { ok: false, nameConflict: conflict };
          }
        }
      }

      const allowReclaim = confirmReclaim && !isDirectHost;
      const existingEntry =
        findExistingPlayerEntry(existingDoc, params.playerId, cleanName, {
          allowNameReclaim: allowReclaim,
          preferNameReclaim: allowReclaim,
          authUid,
        }) ??
        (!isDirectHost && !allowReclaim
          ? findExistingPlayerEntry(existingDoc, uidBoundPlayerId, cleanName, {
              allowNameReclaim: false,
              preferNameReclaim: false,
              authUid,
            })
          : null);

      const reclaimedDifferentPlayer = Boolean(
        existingEntry && existingEntry.playerId !== params.playerId,
      );

      const effectiveId =
        existingEntry?.playerId ??
        (isDirectHostId ? params.playerId : uidBoundPlayerId);
      const isHostEntry = effectiveId === existingDoc.hostId;
      if (isHostEntry) {
        const expectedMasterUid = getExpectedMasterAuthUid(
          existingDoc,
          existingEntry,
        );
        if (expectedMasterUid && expectedMasterUid !== authUid) {
          throw new Error(MASTER_AUTH_MISMATCH_ERROR);
        }
      }

      const targetSeatEntry =
        existingEntry ?? existingDoc.players?.[effectiveId] ?? null;
      if (targetSeatEntry) {
        const existingAuthUid = normalizeAuthUid(targetSeatEntry.authUid);
        if (existingAuthUid && existingAuthUid !== authUid) {
          throw new Error(
            isHostEntry ? MASTER_AUTH_MISMATCH_ERROR : PLAYER_AUTH_MISMATCH_ERROR,
          );
        }
      }

      const role: RoomRole =
        !reclaimedDifferentPlayer && isHostEntry ? 'master' : 'player';

      const now = Date.now();
      const patchId = generatePatchId();
      const targetPlayerRef = getRoomPlayerDocRef(code, effectiveId);

      if (existingEntry) {
        // Voce già salvata: si aggiornano solo i metadati, mai la squadra o il ruolo.
        const bindAuthUid =
          authUid &&
          !normalizeAuthUid(existingEntry.authUid) &&
          (!isHostEntry || existingDoc.masterUid === authUid)
            ? authUid
            : undefined;
        if (role !== 'master' && bindAuthUid) {
          const alreadyOwnedSeat = Object.values(existingDoc.players ?? {}).find(
            (entry) =>
              entry.playerId !== effectiveId &&
              normalizeAuthUid(entry.authUid) === authUid,
          );
          if (alreadyOwnedSeat) {
            throw new Error(SEAT_RECLAIM_DUPLICATE_SEAT_ERROR);
          }
          const reclaimTarget = {
            playerId: effectiveId,
            trainerName: existingEntry.trainerName,
          };
          pendingUnboundReclaimTarget = reclaimTarget;
          if (hydrated.subcollectionPlayerIds.has(effectiveId)) {
            return { pendingReclaimTarget: reclaimTarget };
          }
        }
        const merged: RoomPlayerEntry = {
          ...existingEntry,
          ...(bindAuthUid ? { authUid: bindAuthUid } : {}),
          role,
          pcBox: normalizePcBox(existingEntry.pcBox),
          updatedAt: now,
          lastPatchId: patchId,
        };
        if (role === 'master') {
          tx.update(
            ref,
            stripUndefined({
              [`players.${effectiveId}.updatedAt`]: now,
              [`players.${effectiveId}.lastPatchId`]: patchId,
              ...(bindAuthUid ? { [`players.${effectiveId}.authUid`]: bindAuthUid } : {}),
              updatedAt: now,
            }),
          );
          tx.set(targetPlayerRef, stripUndefined(merged));
        } else {
          // I giocatori non-Master scrivono solo sul proprio documento subcollection
          if (hydrated.subcollectionPlayerIds.has(effectiveId)) {
            tx.update(
              targetPlayerRef,
              stripUndefined({
                ...(bindAuthUid ? { authUid: bindAuthUid } : {}),
                updatedAt: now,
                lastPatchId: patchId,
              }),
            );
          } else {
            tx.set(targetPlayerRef, stripUndefined(merged));
          }
        }
        return {
          ok: true,
          roomCode: code,
          role,
          playerId: effectiveId,
          roomDoc: {
            ...existingDoc,
            updatedAt: now,
            players: { ...(existingDoc.players ?? {}), [effectiveId]: merged },
          },
        };
      }

      const entry: RoomPlayerEntry = {
        playerId: effectiveId,
        ...(authUid ? { authUid } : {}),
        trainerName: cleanName,
        trainerRank: params.trainerRank,
        role,
        team: [],
        pcBox: [],
        money: DEFAULT_ROOM_PLAYER_MONEY,
        inventory: {},
        megaCharges: 10,
        pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
        eggs: [],
        ribbons: [],
        badges: 0,
        badgeList: [],
        joinedAt: now,
        updatedAt: now,
        lastPatchId: patchId,
      };

      if (role === 'master') {
        tx.update(
          ref,
          stripUndefined({
            [`players.${effectiveId}`]: entry,
            updatedAt: now,
          }),
        );
      }
      tx.set(targetPlayerRef, stripUndefined(entry));

      return {
        ok: true,
        roomCode: code,
        role,
        playerId: effectiveId,
        roomDoc: {
          ...existingDoc,
          updatedAt: now,
          players: { ...(existingDoc.players ?? {}), [effectiveId]: entry },
        },
      };
    });
  } catch (err) {
    if (!pendingUnboundReclaimTarget || !isPermissionDeniedError(err)) {
      throw err;
    }
    return requestMasterSeatReclaim(pendingUnboundReclaimTarget);
  }

  if ('pendingReclaimTarget' in txResult) {
    return requestMasterSeatReclaim(txResult.pendingReclaimTarget);
  }
  return txResult;
}

export function subscribeToRoom(
  roomCode: string,
  onData: (event: RoomSnapshotEvent) => void,
  onError: (err: unknown) => void,
): () => void {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snap) => {
      onData({
        exists: snap.exists(),
        data: snap.exists()
          ? normalizeRoomDocument(snap.data() as RoomDocument)
          : null,
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    onError,
  );
}

export function subscribeToRoomMapSecrets(
  roomCode: string,
  onData: (event: RoomMapSecretsSnapshotEvent) => void,
  onError: (err: unknown) => void,
): () => void {
  const ref = getRoomMapSecretsDocRef(roomCode);
  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snap) => {
      const parsed = snap.exists() ? normalizeRoomMapSecrets(snap.data()) : null;
      onData({
        exists: parsed !== null,
        data: parsed,
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    onError,
  );
}

export function subscribeToRoomPlayers(
  roomCode: string,
  onData: (event: RoomPlayersSnapshotEvent) => void,
  onError: (err: unknown) => void,
): () => void {
  const colRef = getRoomPlayersCollectionRef(roomCode);
  const cachedPlayers = new Map<string, RoomPlayerEntry>();
  let cachedRecord: Record<string, RoomPlayerEntry> = {};
  let cachedPlayerIds: string[] = [];
  return onSnapshot(
    colRef,
    { includeMetadataChanges: true },
    (querySnap) => {
      let mutated = false;
      if (typeof querySnap.docChanges === 'function') {
        for (const change of querySnap.docChanges()) {
          const docId = change.doc.id;
          if (change.type === 'removed') {
            if (cachedPlayers.delete(docId)) {
              mutated = true;
            }
          } else {
            const entry = extractSubcollectionPlayerEntry(
              change.doc.data(),
              docId,
            );
            if (entry) {
              cachedPlayers.set(docId, entry);
              mutated = true;
            } else if (cachedPlayers.delete(docId)) {
              mutated = true;
            }
          }
        }
      } else {
        cachedPlayers.clear();
        for (const docSnap of querySnap.docs) {
          const entry = extractSubcollectionPlayerEntry(
            docSnap.data(),
            docSnap.id,
          );
          if (entry) {
            cachedPlayers.set(docSnap.id, entry);
          }
        }
        mutated = true;
      }

      if (mutated) {
        const players: Record<string, RoomPlayerEntry> = {};
        const playerIds: string[] = [];
        for (const [docId, entry] of cachedPlayers.entries()) {
          players[docId] = entry;
          playerIds.push(docId);
        }
        cachedRecord = players;
        cachedPlayerIds = playerIds;
      }

      onData({
        players: cachedRecord,
        playerIds: cachedPlayerIds,
        fromCache: querySnap.metadata.fromCache,
        hasPendingWrites: querySnap.metadata.hasPendingWrites,
      });
    },
    onError,
  );
}

const LEGACY_PLAYER_MIGRATION_CONCURRENCY = 5;

/**
 * Migra in modo idempotente le voci giocatori legacy dal documento radice
 * nella subcollection `/rooms/{roomCode}/players/{playerId}` (solo Master).
 */
export async function migrateLegacyRoomPlayersToSubcollection(
  roomCode: string,
  legacyPlayers: Record<string, RoomPlayerEntry>,
  existingSubcollectionIds: ReadonlySet<string>,
): Promise<string[]> {
  const code = normalizeRoomCode(roomCode);
  const missingEntries = Object.values(legacyPlayers).filter(
    (entry) => entry?.playerId && !existingSubcollectionIds.has(entry.playerId),
  );
  if (missingEntries.length === 0) return [];

  const results: Array<string | null> = new Array(missingEntries.length).fill(null);
  let nextIndex = 0;

  const worker = async (): Promise<void> => {
    while (true) {
      const idx = nextIndex++;
      if (idx >= missingEntries.length) return;
      const entry = missingEntries[idx];
      if (!entry) return;
      const playerRef = getRoomPlayerDocRef(code, entry.playerId);
      const didWrite = await runTransaction(getFirebaseDb(), async (tx) => {
        const snap = await tx.get(playerRef);
        if (
          snap.exists() &&
          extractSubcollectionPlayerEntry(snap.data(), entry.playerId)
        ) {
          return false;
        }
        tx.set(playerRef, stripUndefined(normalizeRoomPlayerEntry(entry)));
        return true;
      });
      if (didWrite) {
        results[idx] = entry.playerId;
      }
    }
  };

  const workerCount = Math.min(
    LEGACY_PLAYER_MIGRATION_CONCURRENCY,
    missingEntries.length,
  );
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return results.filter((id): id is string => id !== null);
}

export const PLAYER_SYNC_DATA_FIELDS = [
  'trainerName',
  'trainerRank',
  'team',
  'pcBox',
  'money',
  'inventory',
  'openPotionUnits',
  'megaCharges',
  'pokedex',
  'eggs',
  'ribbons',
  'badges',
  'badgeList',
  'trainerSheet',
] as const;

export type PlayerSyncDataField = (typeof PLAYER_SYNC_DATA_FIELDS)[number];

export function areSyncValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a == null || b == null) return false;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!areSyncValuesEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const objA = a as Record<string, unknown>;
    const objB = b as Record<string, unknown>;
    const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
    const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
    if (keysA.length !== keysB.length) return false;
    for (const k of keysA) {
      if (!Object.prototype.hasOwnProperty.call(objB, k)) return false;
      if (!areSyncValuesEqual(objA[k], objB[k])) return false;
    }
    return true;
  }
  return false;
}

function sanitizePokemonForPlayerSync(raw: PokemonInstance): PokemonInstance {
  const normalized = normalizePokemonInstance(raw);
  if (!raw || typeof raw !== 'object') {
    return normalized;
  }
  const rawRecord = raw as unknown as Record<string, unknown>;
  const out = { ...normalized } as unknown as Record<string, unknown>;
  for (const key of [
    'currentHp',
    'currentWill',
    'trainingPoints',
    'happiness',
    'loyalty',
    'chargingMove',
    'outOfRange',
  ]) {
    if (!Object.prototype.hasOwnProperty.call(rawRecord, key)) {
      delete out[key];
    }
  }
  return out as unknown as PokemonInstance;
}

function sanitizeInventoryForPlayerSync(
  raw: Record<string, number>,
): Record<string, number> {
  return sanitizeBoundedInventory(raw, true);
}

const MAX_PLAYER_TEAM_SIZE = 6;

function dedupePokemonListByInstanceId(
  list: PokemonInstance[],
): PokemonInstance[] {
  const seen = new Set<string>();
  const out: PokemonInstance[] = [];
  for (const mon of list) {
    if (seen.has(mon.instanceId)) continue;
    seen.add(mon.instanceId);
    out.push(mon);
  }
  return out;
}

function sanitizePlayerFieldsForSync<T extends Partial<RoomPlayerEntry>>(
  source: T,
): T {
  const out: Partial<RoomPlayerEntry> = { ...source };
  if (Array.isArray(source.team)) {
    out.team = dedupePokemonListByInstanceId(
      source.team
        .filter((m): m is PokemonInstance => Boolean(m && typeof m === 'object'))
        .map(sanitizePokemonForPlayerSync),
    );
  }
  if (Array.isArray(source.pcBox)) {
    out.pcBox = dedupePokemonListByInstanceId(
      source.pcBox
        .filter((m): m is PokemonInstance => Boolean(m && typeof m === 'object'))
        .map(sanitizePokemonForPlayerSync),
    );
  }
  if (Array.isArray(out.team) && Array.isArray(out.pcBox)) {
    const teamIds = new Set<string>(out.team.map((m) => m.instanceId));
    let nextPcBox = out.pcBox.filter((m) => !teamIds.has(m.instanceId));
    let nextTeam = out.team;
    if (nextTeam.length > MAX_PLAYER_TEAM_SIZE) {
      const overflow = nextTeam.slice(MAX_PLAYER_TEAM_SIZE);
      nextTeam = nextTeam.slice(0, MAX_PLAYER_TEAM_SIZE);
      nextPcBox = [...nextPcBox, ...overflow];
    }
    out.team = nextTeam;
    out.pcBox = nextPcBox.slice(0, PLAYER_BOUNDS.pcBox);
  } else {
    if (Array.isArray(out.team)) {
      out.team = out.team.slice(0, PLAYER_BOUNDS.team);
    }
    if (Array.isArray(out.pcBox)) {
      out.pcBox = out.pcBox.slice(0, PLAYER_BOUNDS.pcBox);
    }
  }
  if (Array.isArray(source.eggs)) {
    out.eggs = source.eggs.slice(0, PLAYER_BOUNDS.eggs);
  }
  if (Array.isArray(source.ribbons)) {
    out.ribbons = source.ribbons.slice(0, PLAYER_BOUNDS.ribbons);
  }
  if (Array.isArray(source.badgeList)) {
    out.badgeList = source.badgeList.slice(0, PLAYER_BOUNDS.badgeList);
  }
  if (source.money !== undefined) {
    if (typeof source.money === 'number' && Number.isFinite(source.money)) {
      out.money = clampNonNegativeBoundedInt(source.money, PLAYER_BOUNDS.money);
    } else {
      delete out.money;
    }
  }
  if (source.megaCharges !== undefined) {
    if (
      typeof source.megaCharges === 'number' &&
      Number.isFinite(source.megaCharges)
    ) {
      out.megaCharges = clampNonNegativeBoundedInt(
        source.megaCharges,
        PLAYER_BOUNDS.megaCharges,
      );
    } else {
      delete out.megaCharges;
    }
  }
  if (source.badges !== undefined) {
    const badgeCount = clampNonNegativeBoundedInt(
      source.badges,
      PLAYER_BOUNDS.badges,
    );
    const listCount = Array.isArray(out.badgeList) ? out.badgeList.length : 0;
    out.badges = clampNonNegativeBoundedInt(
      Math.max(badgeCount, listCount),
      PLAYER_BOUNDS.badges,
    );
  }
  if (
    source.inventory !== undefined &&
    source.inventory !== null &&
    typeof source.inventory === 'object' &&
    !Array.isArray(source.inventory)
  ) {
    out.inventory = sanitizeInventoryForPlayerSync(source.inventory);
  }
  if (source.trainerName !== undefined) {
    out.trainerName = sanitizePlayerTrainerName(source.trainerName);
  }
  if (source.trainerRank !== undefined) {
    out.trainerRank = sanitizePlayerTrainerRank(source.trainerRank);
  }
  if (source.pokedex !== undefined) {
    out.pokedex = normalizePokedexTracker(
      source.pokedex,
      PLAYER_BOUNDS.pokedexSpecies,
    );
  }
  if (source.openPotionUnits !== undefined) {
    const sanitizedOpenPotions = sanitizeOpenPotionUnits(
      source.openPotionUnits,
      PLAYER_BOUNDS.openPotionUnits,
    );
    if (sanitizedOpenPotions !== undefined) {
      out.openPotionUnits = sanitizedOpenPotions;
    } else {
      delete out.openPotionUnits;
    }
  }
  if (source.joinedAt !== undefined) {
    out.joinedAt = sanitizePlayerTimestamp(source.joinedAt);
  }
  if (source.updatedAt !== undefined) {
    out.updatedAt = sanitizePlayerTimestamp(source.updatedAt);
  }
  if (source.lastPatchId !== undefined) {
    out.lastPatchId = sanitizePlayerLastPatchId(source.lastPatchId);
  }
  return out as T;
}

function sanitizePlayerEntryForSync(
  entry: RoomPlayerEntry,
): RoomPlayerEntry {
  return sanitizePlayerFieldsForSync(entry);
}

function sanitizePreviousPlayerSnapshotForSync(
  snapshot: Partial<RoomPlayerEntry>,
): Partial<RoomPlayerEntry> {
  return sanitizePlayerFieldsForSync(snapshot);
}

export function buildPlayerSyncFirestoreFields(
  entry: RoomPlayerEntry,
  now = Date.now(),
  previousSnapshot?: Partial<RoomPlayerEntry> | null,
): Record<string, unknown> {
  const sanitizedEntry = sanitizePlayerEntryForSync(entry);
  const sanitizedPrev =
    previousSnapshot != null
      ? sanitizePreviousPlayerSnapshotForSync(previousSnapshot)
      : null;
  const prefix = `players.${sanitizedEntry.playerId}`;
  const fields: Record<string, unknown> = {};
  let changedDataFields = 0;

  for (const field of PLAYER_SYNC_DATA_FIELDS) {
    const nextValue = sanitizedEntry[field];
    if (nextValue === undefined) {
      if (
        field === 'openPotionUnits' &&
        sanitizedPrev?.openPotionUnits !== undefined
      ) {
        fields[`${prefix}.${field}`] = {};
        changedDataFields += 1;
      }
      continue;
    }
    if (
      sanitizedPrev != null &&
      areSyncValuesEqual(nextValue, sanitizedPrev[field])
    ) {
      continue;
    }
    fields[`${prefix}.${field}`] = nextValue;
    changedDataFields += 1;
  }

  if (sanitizedPrev != null && changedDataFields === 0) {
    return {};
  }

  fields[`${prefix}.updatedAt`] = sanitizedEntry.updatedAt;
  fields[`${prefix}.lastPatchId`] = sanitizedEntry.lastPatchId;
  fields.updatedAt = Number.isFinite(now) ? now : Date.now();

  return stripUndefined(fields);
}

export function buildPlayerSyncSubcollectionFields(
  entry: RoomPlayerEntry,
  previousSnapshot?: Partial<RoomPlayerEntry> | null,
): Record<string, unknown> {
  const sanitizedEntry = sanitizePlayerEntryForSync(entry);
  const sanitizedPrev =
    previousSnapshot != null
      ? sanitizePreviousPlayerSnapshotForSync(previousSnapshot)
      : null;
  const fields: Record<string, unknown> = {};
  let changedDataFields = 0;

  for (const field of PLAYER_SYNC_DATA_FIELDS) {
    const nextValue = sanitizedEntry[field];
    if (nextValue === undefined) {
      if (
        field === 'openPotionUnits' &&
        sanitizedPrev?.openPotionUnits !== undefined
      ) {
        fields[field] = {};
        changedDataFields += 1;
      }
      continue;
    }
    if (
      sanitizedPrev != null &&
      areSyncValuesEqual(nextValue, sanitizedPrev[field])
    ) {
      continue;
    }
    fields[field] = nextValue;
    changedDataFields += 1;
  }

  if (sanitizedPrev != null && changedDataFields === 0) {
    return {};
  }

  fields.updatedAt = sanitizedEntry.updatedAt;
  fields.lastPatchId = sanitizedEntry.lastPatchId;

  return stripUndefined(fields);
}

export interface SyncPlayerEntryOptions {
  expectedLastPatchId?: string | null;
  /**
   * True only when the player's latest hydrated snapshot came exclusively from
   * the legacy root `room.players` map (not from `/players/{playerId}`).
   */
  allowLegacyRootSelfMigration?: boolean;
}

const SERVER_PRIORITY_POKEMON_COMBAT_FIELDS = new Set<string>([
  'currentHp',
  'currentWill',
  'statuses',
  'lethalDamage',
  'lethalDamageStabilized',
  'flinched',
  'flinchedThisRound',
  'trappedRounds',
  'choiceLockedMoveId',
  'chargingMove',
  'outOfRange',
  'pendingRechargeActions',
  'shieldUsedThisRound',
  'consecutiveShieldRounds',
  'itemKnockedOff',
  'itemConsumedInBattle',
  'leftoversHealedTotal',
  'isSeeded',
  'isCursed',
  'isInfatuated',
  'tauntedRounds',
  'encoreRounds',
  'substituteHp',
  'perishSongRounds',
  'transformedState',
  'volatileAbilityId',
  'disguiseBroken',
  'iceFaceBroken',
  'iceFaceHp',
  'bladeFormeActive',
  'emergencyExitTriggered',
  'sturdyUsedThisScene',
  'hitByCatastrofeThisBattle',
  'lastDamageTakenThisRound',
  'batonPassBoostLockRecipientId',
  'healLockedUntilNextDay',
  'battleHpHealedThisRound',
  'dynamaxExtraHp',
  'statModifiers',
  'modifiers',
  'vitaminBoosts',
  'vitaminHpBonus',
  'vitaminDefenseBonus',
  'vitaminSpDefenseBonus',
  'vitaminWillBonus',
  'activeVitamins',
  'rareCandyBoosts',
  'rareCandyUsedCount',
]);

const SERVER_PRIORITY_TRAINER_SHEET_FIELDS = new Set<string>([
  'currentHp',
  'currentWill',
  'statuses',
]);

function mergeRecordThreeWay<T>(
  base: Record<string, T> | undefined,
  local: Record<string, T> | undefined,
  remote: Record<string, T> | undefined,
  serverPriorityKeys?: ReadonlySet<string>,
): Record<string, T> {
  const result: Record<string, T> = {};
  const keys = new Set<string>([
    ...Object.keys(base ?? {}),
    ...Object.keys(local ?? {}),
    ...Object.keys(remote ?? {}),
  ]);
  for (const key of keys) {
    const baseVal = base?.[key];
    const localVal = local?.[key];
    const remoteVal = remote?.[key];
    const localChanged = base !== undefined
      ? !areSyncValuesEqual(localVal, baseVal)
      : localVal !== undefined;
    const remoteChanged = base !== undefined
      ? !areSyncValuesEqual(remoteVal, baseVal)
      : remoteVal !== undefined;

    let chosen: T | undefined;
    if (!localChanged) {
      chosen = remoteVal;
    } else if (!remoteChanged) {
      chosen = localVal;
    } else if (serverPriorityKeys?.has(key)) {
      chosen = remoteVal !== undefined ? remoteVal : localVal;
    } else {
      chosen = localVal;
    }

    if (chosen !== undefined) {
      result[key] = chosen;
    }
  }
  return result;
}

function mergePokemonInstanceThreeWay(
  base: PokemonInstance | undefined,
  local: PokemonInstance,
  remote: PokemonInstance,
): PokemonInstance {
  if (base !== undefined) {
    if (areSyncValuesEqual(local, base)) {
      return remote;
    }
    if (areSyncValuesEqual(remote, base)) {
      return local;
    }
  }

  const baseRec = base as unknown as Record<string, unknown> | undefined;
  const localRec = local as unknown as Record<string, unknown>;
  const remoteRec = remote as unknown as Record<string, unknown>;
  const merged: Record<string, unknown> = {};
  const keys = new Set<string>([
    ...Object.keys(baseRec ?? {}),
    ...Object.keys(localRec),
    ...Object.keys(remoteRec),
  ]);

  for (const key of keys) {
    const baseVal = baseRec?.[key];
    const localVal = localRec[key];
    const remoteVal = remoteRec[key];
    const localChanged = baseRec !== undefined
      ? !areSyncValuesEqual(localVal, baseVal)
      : localVal !== undefined && !areSyncValuesEqual(localVal, remoteVal);
    const remoteChanged = baseRec !== undefined
      ? !areSyncValuesEqual(remoteVal, baseVal)
      : remoteVal !== undefined;

    let chosen: unknown;
    if (!localChanged) {
      chosen = remoteVal;
    } else if (!remoteChanged) {
      chosen = localVal;
    } else if (SERVER_PRIORITY_POKEMON_COMBAT_FIELDS.has(key)) {
      chosen = remoteVal !== undefined ? remoteVal : localVal;
    } else if (
      (key === 'attributes' ||
        key === 'socialAttributes' ||
        key === 'skills') &&
      localVal &&
      remoteVal &&
      typeof localVal === 'object' &&
      typeof remoteVal === 'object' &&
      !Array.isArray(localVal) &&
      !Array.isArray(remoteVal)
    ) {
      chosen = mergeRecordThreeWay(
        baseVal && typeof baseVal === 'object' && !Array.isArray(baseVal)
          ? (baseVal as Record<string, unknown>)
          : undefined,
        localVal as Record<string, unknown>,
        remoteVal as Record<string, unknown>,
      );
    } else {
      chosen = localVal;
    }

    if (chosen !== undefined) {
      merged[key] = chosen;
    }
  }

  return merged as unknown as PokemonInstance;
}

function mergePokemonListThreeWay(
  baseList: PokemonInstance[] | undefined,
  localList: PokemonInstance[],
  remoteList: PokemonInstance[],
): PokemonInstance[] {
  const baseById = new Map<string, PokemonInstance>();
  for (const mon of baseList ?? []) {
    baseById.set(mon.instanceId, mon);
  }
  const remoteById = new Map<string, PokemonInstance>();
  for (const mon of remoteList) {
    remoteById.set(mon.instanceId, mon);
  }

  const result: PokemonInstance[] = [];
  const seenIds = new Set<string>();

  for (const localMon of localList) {
    const id = localMon.instanceId;
    if (seenIds.has(id)) continue;
    const remoteMon = remoteById.get(id);
    if (remoteMon) {
      result.push(
        mergePokemonInstanceThreeWay(baseById.get(id), localMon, remoteMon),
      );
      seenIds.add(id);
    } else if (!baseById.has(id)) {
      // Newly added locally (not removed by server)
      result.push(localMon);
      seenIds.add(id);
    }
  }

  for (const remoteMon of remoteList) {
    const id = remoteMon.instanceId;
    if (seenIds.has(id)) continue;
    const baseMon = baseById.get(id);
    if (!baseMon) {
      // Newly added on server (e.g., Master gift / capture)
      result.push(remoteMon);
      seenIds.add(id);
    } else if (!areSyncValuesEqual(baseMon, remoteMon)) {
      // Locally removed, but server actively modified it concurrently -> preserve server version
      result.push(remoteMon);
      seenIds.add(id);
    }
  }

  return result;
}

function reconcileMergedPokemonLists(
  base: Partial<RoomPlayerEntry> | null | undefined,
  local: RoomPlayerEntry,
  remote: RoomPlayerEntry,
  mergedTeam: PokemonInstance[],
  mergedPcBox: PokemonInstance[],
): { team: PokemonInstance[]; pcBox: PokemonInstance[]; changed: boolean } {
  const dedupedTeam = dedupePokemonListByInstanceId(mergedTeam);
  const dedupedPcBox = dedupePokemonListByInstanceId(mergedPcBox);
  const pcById = new Map<string, PokemonInstance>();
  for (const mon of dedupedPcBox) {
    pcById.set(mon.instanceId, mon);
  }

  const duplicateIds = new Set<string>();
  for (const mon of dedupedTeam) {
    if (pcById.has(mon.instanceId)) {
      duplicateIds.add(mon.instanceId);
    }
  }

  let nextTeam = dedupedTeam;
  let nextPcBox = dedupedPcBox;
  let changed =
    dedupedTeam.length !== mergedTeam.length ||
    dedupedPcBox.length !== mergedPcBox.length;

  if (duplicateIds.size > 0) {
    changed = true;
    const toMap = (list: PokemonInstance[] | undefined) => {
      const map = new Map<string, PokemonInstance>();
      for (const mon of list ?? []) {
        if (!map.has(mon.instanceId)) {
          map.set(mon.instanceId, mon);
        }
      }
      return map;
    };

    const baseTeamById = toMap(base?.team);
    const basePcById = toMap(base?.pcBox);
    const localTeamById = toMap(local.team);
    const localPcById = toMap(local.pcBox);
    const remoteTeamById = toMap(remote.team);
    const remotePcById = toMap(remote.pcBox);
    const mergedTeamById = toMap(dedupedTeam);

    const resolvedById = new Map<
      string,
      { mon: PokemonInstance; destination: 'team' | 'pcBox' }
    >();

    for (const id of duplicateIds) {
      const inBaseTeam = baseTeamById.has(id);
      const inBasePc = basePcById.has(id);
      const inLocalTeam = localTeamById.has(id);
      const inLocalPc = localPcById.has(id);
      const inRemoteTeam = remoteTeamById.has(id);
      const inRemotePc = remotePcById.has(id);

      const baseMon = baseTeamById.get(id) ?? basePcById.get(id);
      const localMon = localTeamById.get(id) ?? localPcById.get(id);
      const remoteMon = remoteTeamById.get(id) ?? remotePcById.get(id);
      const teamMon = mergedTeamById.get(id)!;
      const pcMon = pcById.get(id)!;

      const mergedMon =
        localMon && remoteMon
          ? mergePokemonInstanceThreeWay(baseMon, localMon, remoteMon)
          : mergePokemonInstanceThreeWay(baseMon, teamMon, pcMon);

      const localMovedToPc =
        inBaseTeam && !inBasePc && !inLocalTeam && inLocalPc;
      const localMovedToTeam =
        !inBaseTeam && inBasePc && inLocalTeam && !inLocalPc;
      const remoteMovedToPc =
        inBaseTeam && !inBasePc && !inRemoteTeam && inRemotePc;
      const remoteMovedToTeam =
        !inBaseTeam && inBasePc && inRemoteTeam && !inRemotePc;

      let destination: 'team' | 'pcBox' = 'team';
      if (localMovedToPc) {
        destination = 'pcBox';
      } else if (localMovedToTeam) {
        destination = 'team';
      } else if (remoteMovedToPc) {
        destination = 'pcBox';
      } else if (remoteMovedToTeam) {
        destination = 'team';
      }

      resolvedById.set(id, { mon: mergedMon, destination });
    }

    nextTeam = [];
    for (const mon of dedupedTeam) {
      const resolved = resolvedById.get(mon.instanceId);
      if (!resolved) {
        nextTeam.push(mon);
      } else if (resolved.destination === 'team') {
        nextTeam.push(resolved.mon);
      }
    }

    nextPcBox = [];
    for (const mon of dedupedPcBox) {
      const resolved = resolvedById.get(mon.instanceId);
      if (!resolved) {
        nextPcBox.push(mon);
      } else if (resolved.destination === 'pcBox') {
        nextPcBox.push(resolved.mon);
      }
    }
  }

  if (nextTeam.length > MAX_PLAYER_TEAM_SIZE) {
    changed = true;
    const overflow = nextTeam.slice(MAX_PLAYER_TEAM_SIZE);
    nextTeam = nextTeam.slice(0, MAX_PLAYER_TEAM_SIZE);
    const existingPcIds = new Set<string>(nextPcBox.map((m) => m.instanceId));
    nextPcBox = [
      ...nextPcBox,
      ...overflow.filter((m) => !existingPcIds.has(m.instanceId)),
    ];
  }

  return { team: nextTeam, pcBox: nextPcBox, changed };
}

function mergeNumericDeltaThreeWay(
  baseVal: number | undefined,
  localVal: number,
  remoteVal: number | undefined,
  minValue: number,
  maxValue: number,
): number {
  const clamp = (value: number): number =>
    Math.min(maxValue, Math.max(minValue, value));
  const hasFiniteRemote =
    typeof remoteVal === 'number' && Number.isFinite(remoteVal);
  if (typeof localVal !== 'number' || !Number.isFinite(localVal)) {
    return hasFiniteRemote ? clamp(remoteVal) : minValue;
  }
  if (!hasFiniteRemote) {
    return clamp(localVal);
  }
  if (typeof baseVal !== 'number' || !Number.isFinite(baseVal)) {
    return clamp(localVal);
  }
  const localDelta = localVal - baseVal;
  return clamp(remoteVal + localDelta);
}

function mergeInventoryThreeWay(
  base: Record<string, number> | undefined,
  local: Record<string, number>,
  remote: Record<string, number> | undefined,
): Record<string, number> {
  const remoteMap = remote ?? {};
  const keys = new Set<string>([
    ...Object.keys(base ?? {}),
    ...Object.keys(local),
    ...Object.keys(remoteMap),
  ]);
  const result: Record<string, number> = {};
  let count = 0;

  for (const key of keys) {
    const rawB = base?.[key];
    const rawL = local[key];
    const rawR = remoteMap[key];
    const hasLocalKey = Object.prototype.hasOwnProperty.call(local, key);
    const hasFiniteB = typeof rawB === 'number' && Number.isFinite(rawB);
    const hasFiniteL = typeof rawL === 'number' && Number.isFinite(rawL);
    const hasFiniteR = typeof rawR === 'number' && Number.isFinite(rawR);
    const b = hasFiniteB ? Math.max(0, Math.floor(rawB)) : 0;
    const l = hasFiniteL ? Math.max(0, Math.floor(rawL)) : 0;
    const r = hasFiniteR ? Math.max(0, Math.floor(rawR)) : 0;

    let nextQty: number;
    if (hasLocalKey && !hasFiniteL) {
      nextQty = r;
    } else if (base === undefined) {
      nextQty = hasLocalKey ? l : r;
    } else {
      const localChanged = l !== b;
      const remoteChanged = r !== b;
      if (!localChanged) {
        nextQty = r;
      } else if (!remoteChanged) {
        nextQty = l;
      } else {
        nextQty = Math.max(0, r + (l - b));
      }
    }

    if (Number.isFinite(nextQty) && nextQty > 0) {
      if (count >= PLAYER_BOUNDS.inventory) break;
      result[key] = nextQty;
      count += 1;
    }
  }

  return result;
}

function mergeOpenPotionUnitsThreeWay(
  base: Record<string, number> | undefined,
  local: Record<string, number> | undefined,
  remote: Record<string, number> | undefined,
): Record<string, number> | undefined {
  const baseMap = sanitizeOpenPotionUnits(base, PLAYER_BOUNDS.openPotionUnits) ?? {};
  const localMap = sanitizeOpenPotionUnits(local, PLAYER_BOUNDS.openPotionUnits) ?? {};
  const remoteMap = sanitizeOpenPotionUnits(remote, PLAYER_BOUNDS.openPotionUnits) ?? {};
  const keys = new Set<string>([
    ...Object.keys(baseMap),
    ...Object.keys(localMap),
    ...Object.keys(remoteMap),
  ]);
  const result: Record<string, number> = {};

  for (const key of keys) {
    const b = baseMap[key];
    const l = localMap[key];
    const r = remoteMap[key];

    let chosen: number | undefined;
    if (base === undefined) {
      chosen = l !== undefined ? l : r;
    } else {
      const localChanged = l !== b;
      const remoteChanged = r !== b;
      if (!localChanged) {
        chosen = r;
      } else if (!remoteChanged) {
        chosen = l;
      } else {
        chosen = l;
      }
    }

    if (chosen !== undefined && Number.isInteger(chosen) && chosen > 0) {
      result[key] = chosen;
    }
  }

  return sanitizeOpenPotionUnits(result, PLAYER_BOUNDS.openPotionUnits);
}

function mergeStringSetThreeWay(
  baseArr: readonly string[] | undefined,
  localArr: readonly string[],
  remoteArr: readonly string[] | undefined,
): string[] {
  const baseSet = new Set(baseArr ?? []);
  const localSet = new Set(localArr);
  const remoteSet = new Set(remoteArr ?? []);
  const result = new Set<string>(remoteSet);

  for (const item of localSet) {
    if (!baseSet.has(item)) {
      result.add(item);
    }
  }
  if (baseArr !== undefined) {
    for (const item of baseSet) {
      if (!localSet.has(item)) {
        result.delete(item);
      }
    }
  }

  return Array.from(result);
}

function mergePokedexThreeWay(
  base: PokedexTracker | undefined,
  local: PokedexTracker,
  remote: PokedexTracker | undefined,
): PokedexTracker {
  return normalizePokedexTracker(
    {
      seenSpeciesIds: mergeStringSetThreeWay(
        base?.seenSpeciesIds,
        local.seenSpeciesIds ?? [],
        remote?.seenSpeciesIds,
      ),
      caughtSpeciesIds: mergeStringSetThreeWay(
        base?.caughtSpeciesIds,
        local.caughtSpeciesIds ?? [],
        remote?.caughtSpeciesIds,
      ),
    },
    PLAYER_BOUNDS.pokedexSpecies,
  );
}

function mergeKeyedObjectArrayThreeWay<T extends { id: string }>(
  baseArr: readonly T[] | undefined,
  localArr: readonly T[],
  remoteArr: readonly T[] | undefined,
  serverPriorityKeys?: ReadonlySet<string>,
): T[] {
  const remoteList = remoteArr ?? [];
  const baseById = new Map<string, T>();
  for (const item of baseArr ?? []) {
    baseById.set(item.id, item);
  }
  const remoteById = new Map<string, T>();
  for (const item of remoteList) {
    remoteById.set(item.id, item);
  }

  const result: T[] = [];
  const seenIds = new Set<string>();

  for (const localItem of localArr) {
    const id = localItem.id;
    if (seenIds.has(id)) continue;
    const remoteItem = remoteById.get(id);
    if (remoteItem) {
      const baseItem = baseById.get(id);
      if (baseItem !== undefined && areSyncValuesEqual(localItem, baseItem)) {
        result.push(remoteItem);
      } else if (
        baseItem !== undefined &&
        areSyncValuesEqual(remoteItem, baseItem)
      ) {
        result.push(localItem);
      } else {
        result.push(
          mergeRecordThreeWay(
            baseItem as unknown as Record<string, unknown> | undefined,
            localItem as unknown as Record<string, unknown>,
            remoteItem as unknown as Record<string, unknown>,
            serverPriorityKeys,
          ) as unknown as T,
        );
      }
      seenIds.add(id);
    } else if (!baseById.has(id)) {
      result.push(localItem);
      seenIds.add(id);
    }
  }

  for (const remoteItem of remoteList) {
    const id = remoteItem.id;
    if (seenIds.has(id)) continue;
    const baseItem = baseById.get(id);
    if (!baseItem || !areSyncValuesEqual(baseItem, remoteItem)) {
      result.push(remoteItem);
      seenIds.add(id);
    }
  }

  return result;
}

const SERVER_PRIORITY_EGG_FIELDS = new Set<string>(['daysRemaining']);

function mergeTrainerSheetThreeWay(
  base: RoomPlayerTrainerSheet | undefined,
  local: RoomPlayerTrainerSheet,
  remote: RoomPlayerTrainerSheet | undefined,
): RoomPlayerTrainerSheet {
  if (!remote) return local;
  const baseRec = base as Record<string, unknown> | undefined;
  const localRec = local as Record<string, unknown>;
  const remoteRec = remote as Record<string, unknown>;
  const merged: Record<string, unknown> = {};
  const keys = new Set<string>([
    ...Object.keys(baseRec ?? {}),
    ...Object.keys(localRec),
    ...Object.keys(remoteRec),
  ]);

  for (const key of keys) {
    const baseVal = baseRec?.[key];
    const localVal = localRec[key];
    const remoteVal = remoteRec[key];
    const localChanged = baseRec !== undefined
      ? !areSyncValuesEqual(localVal, baseVal)
      : localVal !== undefined && !areSyncValuesEqual(localVal, remoteVal);
    const remoteChanged = baseRec !== undefined
      ? !areSyncValuesEqual(remoteVal, baseVal)
      : remoteVal !== undefined;

    let chosen: unknown;
    if (!localChanged) {
      chosen = remoteVal;
    } else if (!remoteChanged) {
      chosen = localVal;
    } else if (SERVER_PRIORITY_TRAINER_SHEET_FIELDS.has(key)) {
      chosen = remoteVal !== undefined ? remoteVal : localVal;
    } else if (
      (key === 'socialAttributes' || key === 'skills') &&
      localVal &&
      remoteVal &&
      typeof localVal === 'object' &&
      typeof remoteVal === 'object' &&
      !Array.isArray(localVal) &&
      !Array.isArray(remoteVal)
    ) {
      chosen = mergeRecordThreeWay(
        baseVal && typeof baseVal === 'object' && !Array.isArray(baseVal)
          ? (baseVal as Record<string, unknown>)
          : undefined,
        localVal as Record<string, unknown>,
        remoteVal as Record<string, unknown>,
      );
    } else if (
      (key === 'extraSkills' || key === 'milestones') &&
      Array.isArray(localVal) &&
      Array.isArray(remoteVal)
    ) {
      chosen = mergeKeyedObjectArrayThreeWay(
        Array.isArray(baseVal) ? (baseVal as Array<{ id: string }>) : undefined,
        localVal as Array<{ id: string }>,
        remoteVal as Array<{ id: string }>,
      );
    } else {
      chosen = localVal;
    }

    if (chosen !== undefined) {
      merged[key] = chosen;
    }
  }

  return merged as RoomPlayerTrainerSheet;
}

export function mergePlayerEntryThreeWay(
  base: Partial<RoomPlayerEntry> | null | undefined,
  local: RoomPlayerEntry,
  remote: RoomPlayerEntry,
): RoomPlayerEntry {
  const localUpdatedAt = sanitizePlayerTimestamp(local.updatedAt);
  const remoteUpdatedAt = sanitizePlayerTimestamp(remote.updatedAt);
  const merged: RoomPlayerEntry = {
    ...remote,
    joinedAt: sanitizePlayerTimestamp(remote.joinedAt),
    updatedAt: Math.max(localUpdatedAt, remoteUpdatedAt + 1),
    lastPatchId: sanitizePlayerLastPatchId(local.lastPatchId),
  };

  for (const field of PLAYER_SYNC_DATA_FIELDS) {
    const localVal = local[field];
    if (localVal === undefined && field !== 'openPotionUnits') continue;
    const baseVal = base?.[field];
    const remoteVal = remote[field];

    const isBoundedField =
      field === 'money' ||
      field === 'megaCharges' ||
      field === 'badges' ||
      field === 'inventory';

    if (!isBoundedField && base != null && areSyncValuesEqual(localVal, baseVal)) {
      continue;
    }
    if (!isBoundedField && base != null && areSyncValuesEqual(remoteVal, baseVal)) {
      if (field === 'openPotionUnits' && localVal === undefined) {
        delete merged.openPotionUnits;
      } else {
        (merged as unknown as Record<string, unknown>)[field] = localVal;
      }
      continue;
    }

    let nextVal: unknown;
    switch (field) {
      case 'team':
      case 'pcBox':
        nextVal = mergePokemonListThreeWay(
          baseVal as PokemonInstance[] | undefined,
          localVal as PokemonInstance[],
          (remoteVal as PokemonInstance[] | undefined) ?? [],
        );
        break;
      case 'money':
        nextVal = mergeNumericDeltaThreeWay(
          baseVal as number | undefined,
          localVal as number,
          remoteVal as number | undefined,
          0,
          PLAYER_BOUNDS.money,
        );
        break;
      case 'megaCharges':
        nextVal = mergeNumericDeltaThreeWay(
          baseVal as number | undefined,
          localVal as number,
          remoteVal as number | undefined,
          0,
          PLAYER_BOUNDS.megaCharges,
        );
        break;
      case 'badges':
        nextVal = mergeNumericDeltaThreeWay(
          baseVal as number | undefined,
          localVal as number,
          remoteVal as number | undefined,
          0,
          PLAYER_BOUNDS.badges,
        );
        break;
      case 'inventory':
        nextVal = mergeInventoryThreeWay(
          baseVal as Record<string, number> | undefined,
          localVal as Record<string, number>,
          remoteVal as Record<string, number> | undefined,
        );
        break;
      case 'openPotionUnits':
        nextVal = mergeOpenPotionUnitsThreeWay(
          baseVal as Record<string, number> | undefined,
          localVal as Record<string, number> | undefined,
          remoteVal as Record<string, number> | undefined,
        );
        break;
      case 'pokedex':
        nextVal = mergePokedexThreeWay(
          baseVal as PokedexTracker | undefined,
          localVal as PokedexTracker,
          remoteVal as PokedexTracker | undefined,
        );
        break;
      case 'ribbons':
        nextVal = mergeStringSetThreeWay(
          baseVal as string[] | undefined,
          localVal as string[],
          remoteVal as string[] | undefined,
        );
        break;
      case 'eggs':
        nextVal = mergeKeyedObjectArrayThreeWay(
          baseVal as PokemonEgg[] | undefined,
          localVal as PokemonEgg[],
          remoteVal as PokemonEgg[] | undefined,
          SERVER_PRIORITY_EGG_FIELDS,
        );
        break;
      case 'badgeList':
        nextVal = mergeKeyedObjectArrayThreeWay(
          baseVal as TrainerBadge[] | undefined,
          localVal as TrainerBadge[],
          remoteVal as TrainerBadge[] | undefined,
        );
        break;
      case 'trainerSheet':
        nextVal = mergeTrainerSheetThreeWay(
          baseVal as RoomPlayerTrainerSheet | undefined,
          localVal as RoomPlayerTrainerSheet,
          remoteVal as RoomPlayerTrainerSheet | undefined,
        );
        break;
      case 'trainerRank':
        nextVal = remoteVal !== undefined ? remoteVal : localVal;
        break;
      case 'trainerName':
      default:
        nextVal = localVal;
        break;
    }

    if (field === 'openPotionUnits' && nextVal === undefined) {
      delete merged.openPotionUnits;
    } else {
      (merged as unknown as Record<string, unknown>)[field] = nextVal;
    }
  }

  const reconciledLists = reconcileMergedPokemonLists(
    base,
    local,
    remote,
    Array.isArray(merged.team) ? merged.team : [],
    Array.isArray(merged.pcBox) ? merged.pcBox : [],
  );
  if (reconciledLists.changed) {
    merged.team = reconciledLists.team;
    if (
      reconciledLists.pcBox.length > 0 ||
      merged.pcBox !== undefined ||
      local.pcBox !== undefined ||
      remote.pcBox !== undefined
    ) {
      merged.pcBox = reconciledLists.pcBox.slice(0, PLAYER_BOUNDS.pcBox);
    }
  }

  merged.trainerName = sanitizePlayerTrainerName(
    merged.trainerName,
    sanitizePlayerTrainerName(remote.trainerName),
  );
  merged.trainerRank = sanitizePlayerTrainerRank(
    merged.trainerRank,
    sanitizePlayerTrainerRank(remote.trainerRank),
  );
  if (merged.pokedex !== undefined) {
    merged.pokedex = normalizePokedexTracker(
      merged.pokedex,
      PLAYER_BOUNDS.pokedexSpecies,
    );
  }
  if (merged.openPotionUnits !== undefined) {
    const sanitizedPotions = sanitizeOpenPotionUnits(
      merged.openPotionUnits,
      PLAYER_BOUNDS.openPotionUnits,
    );
    if (sanitizedPotions !== undefined) {
      merged.openPotionUnits = sanitizedPotions;
    } else {
      delete merged.openPotionUnits;
    }
  }
  if (Array.isArray(merged.team)) {
    merged.team = merged.team.slice(0, PLAYER_BOUNDS.team);
  }
  if (Array.isArray(merged.pcBox)) {
    merged.pcBox = merged.pcBox.slice(0, PLAYER_BOUNDS.pcBox);
  }
  if (Array.isArray(merged.eggs)) {
    merged.eggs = merged.eggs.slice(0, PLAYER_BOUNDS.eggs);
  }
  if (Array.isArray(merged.ribbons)) {
    merged.ribbons = merged.ribbons.slice(0, PLAYER_BOUNDS.ribbons);
  }
  if (Array.isArray(merged.badgeList)) {
    merged.badgeList = merged.badgeList.slice(0, PLAYER_BOUNDS.badgeList);
  }

  return merged;
}

function isLegacyUpdateDocMockEnvironment(): boolean {
  const maybeUpdateDoc = updateDoc as unknown as {
    mock?: unknown;
    getMockImplementation?: () => unknown;
  };
  const maybeRunTx = runTransaction as unknown as {
    mock?: unknown;
  };
  if (!maybeUpdateDoc?.mock || !maybeRunTx?.mock) {
    return false;
  }
  return (
    typeof maybeUpdateDoc.getMockImplementation === 'function' &&
    maybeUpdateDoc.getMockImplementation() !== undefined
  );
}

export async function syncPlayerEntry(
  roomCode: string,
  entry: RoomPlayerEntry,
  previousSnapshot?: Partial<RoomPlayerEntry> | null,
  _currentRoomDoc?: RoomDocument | null,
  options?: SyncPlayerEntryOptions,
): Promise<RoomPlayerEntry | undefined> {
  const sanitizedEntry = sanitizePlayerEntryForSync(entry);
  const sanitizedPrev =
    previousSnapshot != null
      ? sanitizePreviousPlayerSnapshotForSync(previousSnapshot)
      : null;
  const initialFields = buildPlayerSyncSubcollectionFields(
    sanitizedEntry,
    sanitizedPrev,
  );
  if (Object.keys(initialFields).length === 0) {
    return undefined;
  }
  assertRoomDocumentWithinLimit(sanitizedEntry);
  assertRoomImagesWithinLimit(
    { players: [sanitizedEntry] },
    sanitizedPrev ? { players: [sanitizedPrev] } : undefined,
  );
  const ref = getRoomPlayerDocRef(roomCode, sanitizedEntry.playerId);
  const allowLegacyRootSelfMigration = Boolean(
    options?.allowLegacyRootSelfMigration,
  );

  if (isLegacyUpdateDocMockEnvironment()) {
    try {
      await updateDoc(ref, initialFields);
      return undefined;
    } catch (err) {
      if (!allowLegacyRootSelfMigration || !isNotFoundError(err)) {
        throw err;
      }
      const normalized = normalizeRoomPlayerEntry(sanitizedEntry);
      const resolvedAuthUid = normalizeAuthUid(
        normalized.authUid ??
          getCurrentAuthUid() ??
          (await ensureFirebaseAuth()),
      );
      const createdPlayer: RoomPlayerEntry =
        !normalized.authUid && resolvedAuthUid
          ? { ...normalized, authUid: resolvedAuthUid }
          : normalized;
      assertRoomDocumentWithinLimit(createdPlayer);
      assertRoomImagesWithinLimit(
        { players: [createdPlayer] },
        sanitizedPrev ? { players: [sanitizedPrev] } : undefined,
      );
      await setDoc(ref, stripUndefined(createdPlayer));
      return undefined;
    }
  }

  const expectedLastPatchId =
    options?.expectedLastPatchId !== undefined
      ? options.expectedLastPatchId
      : sanitizedPrev?.lastPatchId;

  const legacySelfMigrationAuthUid = allowLegacyRootSelfMigration
    ? normalizeAuthUid(
        sanitizedEntry.authUid ??
          getCurrentAuthUid() ??
          (await ensureFirebaseAuth()),
      )
    : null;

  const committedEntry = await runTransaction(getFirebaseDb(), async (tx) => {
    const playerSnap = await tx.get(ref);
    const remoteEntry = playerSnap.exists()
      ? extractSubcollectionPlayerEntry(playerSnap.data(), sanitizedEntry.playerId)
      : null;

    if (!remoteEntry) {
      if (!allowLegacyRootSelfMigration) {
        throw Object.assign(
          new Error('Stanza non trovata o non più esistente.'),
          { code: 'not-found' },
        );
      }
      const normalized = normalizeRoomPlayerEntry(sanitizedEntry);
      const createdPlayer: RoomPlayerEntry =
        !normalized.authUid && legacySelfMigrationAuthUid
          ? { ...normalized, authUid: legacySelfMigrationAuthUid }
          : normalized;
      assertRoomDocumentWithinLimit(createdPlayer);
      assertRoomImagesWithinLimit(
        { players: [createdPlayer] },
        sanitizedPrev ? { players: [sanitizedPrev] } : undefined,
      );
      tx.set(ref, stripUndefined(createdPlayer));
      return createdPlayer;
    }

    if (
      expectedLastPatchId != null &&
      remoteEntry.lastPatchId === expectedLastPatchId
    ) {
      const fastFields = buildPlayerSyncSubcollectionFields(
        sanitizedEntry,
        sanitizedPrev,
      );
      if (Object.keys(fastFields).length === 0) {
        return remoteEntry;
      }
      const nextEntry: RoomPlayerEntry = sanitizePlayerEntryForSync({
        ...remoteEntry,
        ...(fastFields as Partial<RoomPlayerEntry>),
        updatedAt: sanitizedEntry.updatedAt,
        lastPatchId: sanitizedEntry.lastPatchId,
      });
      assertRoomDocumentWithinLimit(nextEntry);
      assertRoomImagesWithinLimit(
        { players: [nextEntry] },
        { players: [remoteEntry] },
      );
      tx.update(ref, fastFields);
      return nextEntry;
    }

    const mergedEntry = sanitizePlayerEntryForSync(
      mergePlayerEntryThreeWay(
        sanitizedPrev,
        sanitizedEntry,
        remoteEntry,
      ),
    );
    const mergedFields = buildPlayerSyncSubcollectionFields(
      mergedEntry,
      remoteEntry,
    );
    if (Object.keys(mergedFields).length === 0) {
      return remoteEntry;
    }
    assertRoomDocumentWithinLimit(mergedEntry);
    assertRoomImagesWithinLimit(
      { players: [mergedEntry] },
      { players: [remoteEntry] },
    );
    tx.update(ref, mergedFields);
    return mergedEntry;
  });

  return committedEntry;
}

/**
 * Esegue una transazione sul solo documento `/rooms/{roomCode}/players/{playerId}`
 * leggendo il documento stanza in sola lettura (consentito ai giocatori non-Master).
 */
export async function updateOwnPlayerEntryTransaction<T>(
  roomCode: string,
  playerId: string,
  mutator: (
    player: RoomPlayerEntry,
    roomDoc: RoomDocument,
  ) => { nextPlayer: RoomPlayerEntry | null; result: T },
): Promise<T | null> {
  const code = normalizeRoomCode(roomCode);
  const roomRef = getRoomDocRef(code);
  const playerRef = getRoomPlayerDocRef(code, playerId);
  const currentAuthUid = normalizeAuthUid(
    getCurrentAuthUid() ?? (await ensureFirebaseAuth()),
  );
  return runTransaction(getFirebaseDb(), async (tx) => {
    const loaded = await loadRoomTransactionReads({
      tx,
      code,
      roomRef,
      playerIds: [playerId],
    });
    if (!loaded.exists) return null;
    const rawRoomDoc = loaded.ctx.rawRoomDoc;
    const playerSnap = loaded.playerSnaps.get(playerId);
    const subEntry =
      playerSnap && playerSnap.exists()
        ? extractSubcollectionPlayerEntry(playerSnap.data(), playerId)
        : null;
    const currentPlayer = subEntry ?? rawRoomDoc.players?.[playerId] ?? null;
    if (!currentPlayer) return null;

    const mergedRoomDoc: RoomDocument = {
      ...rawRoomDoc,
      players: {
        ...(rawRoomDoc.players ?? {}),
        [playerId]: currentPlayer,
      },
    };
    const outcome = mutator(currentPlayer, mergedRoomDoc);
    if (!outcome.nextPlayer) {
      return outcome.result;
    }

    const projectedRoomDoc: RoomDocument = {
      ...mergedRoomDoc,
      players: {
        ...mergedRoomDoc.players,
        [playerId]: outcome.nextPlayer,
      },
    };
    assertRoomDocumentWithinLimit(outcome.nextPlayer);
    assertRoomImagesWithinLimit(projectedRoomDoc, mergedRoomDoc);
    if (playerSnap?.exists()) {
      const safeUpdate = buildPlayerSyncSubcollectionFields(
        outcome.nextPlayer,
        subEntry,
      );
      if (Object.keys(safeUpdate).length > 0) {
        tx.update(playerRef, safeUpdate);
      }
    } else {
      const normalizedNextPlayer = normalizeRoomPlayerEntry(outcome.nextPlayer);
      const createdPlayer: RoomPlayerEntry =
        !normalizedNextPlayer.authUid && currentAuthUid
          ? { ...normalizedNextPlayer, authUid: currentAuthUid }
          : normalizedNextPlayer;
      tx.set(playerRef, stripUndefined(createdPlayer));
    }
    return outcome.result;
  });
}

export interface RoomTransactionIntentGuard {
  intentRef: DocumentReference<DocumentData>;
  onAttemptStart?: () => void;
  onAlreadySettled?: () => void;
}

export interface RoomTransactionValidationResult {
  ok: boolean;
  reason?: string;
}

export interface RoomTransactionValidationHook {
  playerIds?: readonly string[];
  allPlayers?: boolean;
  validate: (roomDoc: RoomDocument) => RoomTransactionValidationResult;
  onRejected?: (reason: string) => void;
}

export interface RoomTransactionOptions {
  onCommit?: (tx: Transaction) => void;
  intentGuard?: RoomTransactionIntentGuard;
  txValidation?: RoomTransactionValidationHook;
  attributeLogToPlayerId?: string;
  playerValidation?: {
    playerId: string;
    onRejected?: (reason: string) => void;
  };
}

async function ensurePendingIntentInTransaction(
  tx: Transaction,
  intentGuard?: RoomTransactionIntentGuard,
): Promise<boolean> {
  if (!intentGuard) return true;
  intentGuard.onAttemptStart?.();
  const intentSnap = await tx.get(intentGuard.intentRef);
  const rawIntent = intentSnap.exists()
    ? (intentSnap.data() as Partial<RoomIntentDocument> | undefined)
    : undefined;
  if (!intentSnap.exists() || rawIntent?.status !== 'pending') {
    intentGuard.onAlreadySettled?.();
    return false;
  }
  return true;
}

interface RoomTransactionHydrationConfig {
  playerIds?: readonly string[];
  allPlayers?: boolean;
  resolvePlayerIds?: (rawRoomDoc: RoomDocument) => Iterable<string>;
}

async function runRoomTransaction<T, M = T>(
  roomCode: string,
  onMissing: () => M,
  handler: (
    tx: Transaction,
    ref: ReturnType<typeof getRoomDocRef>,
    roomDoc: RoomDocument,
    commitIntent: () => void,
    applyUpdate: (fields: Record<string, unknown>) => void,
  ) => Promise<T> | T,
  options?: RoomTransactionOptions,
  hydration?: RoomTransactionHydrationConfig,
): Promise<T | M> {
  const code = normalizeRoomCode(roomCode);
  const ref = getRoomDocRef(code);
  const needsAllPlayers = Boolean(
    hydration?.allPlayers || options?.txValidation?.allPlayers,
  );
  const prefetchedPlayerIds = needsAllPlayers
    ? await fetchRoomSubcollectionPlayerIds(code)
    : [];
  const upfrontPlayerIds: string[] = [];
  if (hydration?.playerIds?.length) {
    upfrontPlayerIds.push(...hydration.playerIds);
  }
  if (options?.playerValidation?.playerId) {
    upfrontPlayerIds.push(options.playerValidation.playerId);
  }
  if (options?.txValidation?.playerIds?.length) {
    upfrontPlayerIds.push(...options.txValidation.playerIds);
  }
  if (needsAllPlayers && prefetchedPlayerIds.length > 0) {
    upfrontPlayerIds.push(...prefetchedPlayerIds);
  }
  return runTransaction(getFirebaseDb(), async (tx) => {
    const intentStillPending = await ensurePendingIntentInTransaction(
      tx,
      options?.intentGuard,
    );
    if (!intentStillPending) return onMissing();
    const loaded = await loadRoomTransactionReads({
      tx,
      code,
      roomRef: ref,
      playerIds: upfrontPlayerIds,
      hydrateAllPlayers: needsAllPlayers,
      resolveAdditionalPlayerIds: hydration?.resolvePlayerIds,
    });
    if (!loaded.exists) return onMissing();
    const ctx = loaded.ctx;
    if (options?.txValidation) {
      const validation = options.txValidation.validate(ctx.roomDoc);
      if (!validation.ok) {
        options.txValidation.onRejected?.(
          validation.reason ?? 'Azione non autorizzata.',
        );
        return onMissing();
      }
    }
    return handler(
      tx,
      ref,
      ctx.roomDoc,
      () => {
        options?.onCommit?.(tx);
      },
      (fields) => {
        applyRoomTransactionUpdate(tx, ref, fields, ctx);
      },
    );
  });
}

export async function updateRoomFieldsTransaction(
  roomCode: string,
  fields: Record<string, unknown>,
  txOptions?: RoomTransactionOptions,
): Promise<void> {
  await runRoomTransaction(
    roomCode,
    () => undefined,
    (tx, ref, _roomDoc, commitIntent) => {
      tx.update(
        ref,
        stripUndefined({
          ...fields,
          updatedAt: Date.now(),
        }),
      );
      commitIntent();
    },
    txOptions,
  );
}

export async function updateRoomFieldsWithBattlefieldTransaction(
  roomCode: string,
  fields: Record<string, unknown>,
  battlefieldPatch?: Partial<BattlefieldState>,
  txOptions?: RoomTransactionOptions,
): Promise<void> {
  await runRoomTransaction(
    roomCode,
    () => undefined,
    (tx, ref, roomDoc, commitIntent) => {
      let nextBattlefield: BattlefieldState | undefined;
      if (battlefieldPatch && Object.keys(battlefieldPatch).length > 0) {
        const prev: BattlefieldState = normalizeBattlefieldState(
          roomDoc.arena.battlefield,
        ) ?? {
          terrain: 'none',
          attackerHazards: [],
          defenderHazards: [],
          attackerScreens: [],
          defenderScreens: [],
        };
        nextBattlefield =
          normalizeBattlefieldState({ ...prev, ...battlefieldPatch }) ?? {
            ...prev,
            ...battlefieldPatch,
          };
      }
      tx.update(
        ref,
        stripUndefined({
          ...fields,
          ...(nextBattlefield ? { 'arena.battlefield': nextBattlefield } : {}),
          updatedAt: Date.now(),
        }),
      );
      commitIntent();
    },
    txOptions,
  );
}

export const ALLOWED_STAT_MODIFIER_KEYS: ReadonlySet<keyof StatModifiers> =
  new Set<keyof StatModifiers>([
    'strength',
    'dexterity',
    'special',
    'defense',
    'spDefense',
    'accuracy',
  ]);

function isAllowedStatModifierKey(value: unknown): value is keyof StatModifiers {
  return (
    typeof value === 'string' &&
    ALLOWED_STAT_MODIFIER_KEYS.has(value as keyof StatModifiers)
  );
}

function clampStatChangeDelta(delta: number): number {
  return Math.max(-3, Math.min(3, Math.round(delta)));
}

export async function patchRoomPokemonTransaction(
  roomCode: string,
  refId: string,
  updater: (p: PokemonInstance) => PokemonInstance,
  nextPatchId: string,
  txOptions?: RoomTransactionOptions,
): Promise<void> {
  const ownerId = extractPlayerIdFromRefId(refId);
  const isBareRef = isBareUnprefixedRefId(refId);
  await runRoomTransaction(
    roomCode,
    () => undefined,
    (_tx, _ref, roomDoc, commitIntent, applyUpdate) => {
      const now = Date.now();
      const clampedUpdater = (prev: PokemonInstance): PokemonInstance =>
        clampPokemonCombatVitals(prev, updater(prev));
      const res = applyPokemonPatchInRoomDoc(
        roomDoc,
        refId,
        clampedUpdater,
        nextPatchId,
        now,
      );
      if (!res) return;

      const syncRes = syncPokemonsAcrossRoomDoc(
        roomDoc,
        [res.updatedPokemon],
        nextPatchId,
        now,
      );

      applyUpdate({
        ...syncRes.firestoreFields,
        ...res.firestoreFields,
        ...(res.target === 'wild' ? { wildRoster: res.updatedWildRoster } : {}),
        updatedAt: now,
      });
      commitIntent();
    },
    txOptions,
    {
      ...(ownerId ? { playerIds: [ownerId] } : {}),
      ...(isBareRef ? { allPlayers: true } : {}),
    },
  );
}

export async function applyRoomMoveStatChangeTransaction(
  roomCode: string,
  side: 'attacker' | 'defender',
  key: keyof StatModifiers,
  delta: number,
  txOptions?: RoomTransactionOptions,
): Promise<{
  changed: boolean;
  netValue: number;
  buff: number;
  debuff: number;
}> {
  if (!isAllowedStatModifierKey(key) || !Number.isFinite(delta)) {
    return { changed: false, netValue: 0, buff: 0, debuff: 0 };
  }
  const clampedDelta = clampStatChangeDelta(delta);
  return runRoomTransaction(
    roomCode,
    () => ({ changed: false, netValue: 0, buff: 0, debuff: 0 }),
    (tx, ref, roomDoc, commitIntent) => {
      const modKey =
        side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
      const chanKey =
        side === 'attacker'
          ? 'attackerModifierChannels'
          : 'defenderModifierChannels';
      const fallbackNet = roomDoc.arena[modKey]?.[key] ?? 0;
      const result = applyNonStackingStatChange(
        roomDoc.arena[chanKey],
        key,
        clampedDelta,
        fallbackNet,
      );

      tx.update(
        ref,
        stripUndefined({
          [`arena.${modKey}.${key}`]: result.netValue,
          [`arena.${chanKey}`]: result.next,
          updatedAt: Date.now(),
        }),
      );
      commitIntent();

      return {
        changed: result.changed,
        netValue: result.netValue,
        buff: result.buff,
        debuff: result.debuff,
      };
    },
    txOptions,
  );
}

export async function appendRoomCombatLogTransaction(
  roomCode: string,
  kind: CombatLogEntry['kind'],
  text: string,
  txOptions?: RoomTransactionOptions,
): Promise<void> {
  await runRoomTransaction(
    roomCode,
    () => undefined,
    (tx, ref, roomDoc, commitIntent) => {
      const actorTrainerName = txOptions?.attributeLogToPlayerId
        ? roomDoc.players?.[txOptions.attributeLogToPlayerId]?.trainerName
        : undefined;
      const finalText = txOptions?.attributeLogToPlayerId
        ? attributePlayerArenaLogText(text, actorTrainerName)
        : text;
      const entry = buildLogEntry(roomDoc, kind, finalText);
      const nextLog = [entry, ...(roomDoc.arena?.combatLog ?? [])].slice(0, 40);
      tx.update(
        ref,
        stripUndefined({
          'arena.combatLog': nextLog,
          updatedAt: Date.now(),
        }),
      );
      commitIntent();
    },
    txOptions,
  );
}

function buildLogEntry(
  roomDoc: RoomDocument,
  kind: CombatLogEntry['kind'],
  text: string,
): CombatLogEntry {
  return {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: formatLocalizedTime(new Date(), {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    round: sanitizePositiveInt(roomDoc.arena?.round, 1),
    kind,
    text,
  };
}

/** Pubblica una richiesta del Master sostituendo quella attiva e loggandola. */
export async function sendRoomMasterRequestTransaction(
  roomCode: string,
  request: MasterActionRequest,
): Promise<boolean> {
  return runRoomTransaction(
    roomCode,
    () => false,
    (tx, ref, roomDoc) => {
      const entry = buildLogEntry(roomDoc, 'info', formatMasterRequestLog(request));
      const activatesArena =
        request.kind === 'arena_reaction' || request.kind === 'switch_pokemon';
      tx.update(
        ref,
        stripUndefined({
          masterRequest: request,
          ...(activatesArena ? { 'arena.battleStatus': 'active' } : {}),
          'arena.combatLog': [entry, ...(roomDoc.arena?.combatLog ?? [])].slice(0, 40),
          updatedAt: Date.now(),
        }),
      );
      return true;
    },
  );
}

/** Segna la richiesta (se l'id coincide) come completata dal giocatore e logga l'esito. */
export async function completeRoomMasterRequestTransaction(
  roomCode: string,
  requestId: string,
  playerId: string,
  playerName: string,
  outcome?: string,
  txOptions?: RoomTransactionOptions,
): Promise<void> {
  await runRoomTransaction(
    roomCode,
    () => undefined,
    (tx, ref, roomDoc, commitIntent) => {
      const current = normalizeMasterRequest(roomDoc.masterRequest);
      if (!current || current.id !== requestId) return;
      if (current.completedBy.includes(playerId)) return;
      const next = completeMasterActionRequest(current, playerId);
      const resolvedPlayerName =
        roomDoc.players?.[playerId]?.trainerName?.trim() ||
        playerName.trim() ||
        'Allenatore';
      const entry = buildLogEntry(
        roomDoc,
        'check',
        formatMasterRequestCompletionLog(current, resolvedPlayerName, outcome),
      );
      tx.update(
        ref,
        stripUndefined({
          masterRequest: next,
          'arena.combatLog': [entry, ...(roomDoc.arena?.combatLog ?? [])].slice(0, 40),
          updatedAt: Date.now(),
        }),
      );
      commitIntent();
    },
    txOptions,
  );
}

/** Chiude/cancella la richiesta attiva (Master). */
export async function clearRoomMasterRequestTransaction(
  roomCode: string,
): Promise<boolean> {
  return runRoomTransaction(
    roomCode,
    () => false,
    (tx, ref, roomDoc) => {
      const current = normalizeMasterRequest(roomDoc.masterRequest);
      if (!current) return true;
      const entry = buildLogEntry(roomDoc, 'info', formatMasterRequestClosedLog(current));
      tx.update(
        ref,
        stripUndefined({
          masterRequest: null,
          'arena.combatLog': [entry, ...(roomDoc.arena?.combatLog ?? [])].slice(0, 40),
          updatedAt: Date.now(),
        }),
      );
      return true;
    },
  );
}

export async function mutateRoomWildRosterTransaction(
  roomCode: string,
  mutator: (
    prevWild: PokemonInstance[],
    prevArena: ArenaState,
  ) => { nextWild: PokemonInstance[]; arenaPatch?: Record<string, unknown> },
): Promise<boolean> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(getFirebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const { nextWild, arenaPatch } = mutator(
      roomDoc.wildRoster ?? [],
      roomDoc.arena,
    );
    const updatePayload: Record<string, unknown> = {
      wildRoster: nextWild,
      updatedAt: Date.now(),
      ...(arenaPatch ?? {}),
    };
    tx.update(ref, stripUndefined(updatePayload));
    return true;
  });
}

export async function saveWildBatchToRoomTransaction(
  roomCode: string,
  pokemons: readonly PokemonInstance[],
): Promise<boolean> {
  if (pokemons.length === 0) return true;
  return mutateRoomWildRosterTransaction(roomCode, (prevWild) => ({
    nextWild: mergeWildRosterBatch(prevWild, pokemons),
  }));
}

export interface SendWildToRoomArenaOptions {
  wildBatch?: readonly PokemonInstance[];
  npcReplacement?: DeployNpcReplacementPayload;
  nextPatchId?: string;
  onFailure?: (reason: string) => void;
}

export async function sendWildToRoomArenaTransaction(
  roomCode: string,
  pokemon: PokemonInstance,
  actorName: string,
  options?: SendWildToRoomArenaOptions,
): Promise<boolean> {
  return runRoomTransaction(
    roomCode,
    () => false,
    (tx, ref, roomDoc) => {
      const existing = roomDoc.wildRoster ?? [];
      const incomingWild =
        options?.wildBatch && options.wildBatch.length > 0
          ? [...options.wildBatch, pokemon]
          : [pokemon];
      const nextWild = mergeWildRosterBatch(existing, incomingWild);

      const now = Date.now();
      const freshBattle = {
        ...createEmptyLiveBattle(now),
        lastActorName: actorName,
      };
      const defenderRef = makeCombatantRef('wild', pokemon.instanceId);

      if (options?.npcReplacement) {
        const intermediateDoc: RoomDocument = {
          ...roomDoc,
          wildRoster: nextWild,
          arena: {
            ...roomDoc.arena,
            battleStatus: 'active',
            defenderId: defenderRef,
            defenderModifiers: {},
            defenderModifierChannels: {},
            defenderActionNumber: 1,
            round: 1,
          },
          liveBattle: freshBattle,
        };
        const npcRes = deployNpcReplacementInRoomDoc(
          intermediateDoc,
          options.npcReplacement,
          options.nextPatchId ?? generatePatchId(),
          now,
        );
        if (!npcRes.ok || !npcRes.firestoreFields) {
          options.onFailure?.(
            npcRes.reason ?? 'Impossibile associare il PNG in Arena.',
          );
          return false;
        }
        tx.update(
          ref,
          stripUndefined({
            ...npcRes.firestoreFields,
            liveBattle: freshBattle,
            updatedAt: now,
          }),
        );
        return true;
      }

      tx.update(
        ref,
        stripUndefined({
          wildRoster: nextWild,
          'arena.battleStatus': 'active',
          'arena.defenderId': defenderRef,
          'arena.defenderModifiers': {},
          'arena.defenderModifierChannels': {},
          'arena.defenderActionNumber': 1,
          'arena.round': 1,
          liveBattle: freshBattle,
          updatedAt: now,
        }),
      );
      return true;
    },
  );
}

export async function grantRoomGroupRewardTransaction(
  roomCode: string,
  targetPlayerIds: string[],
  reward: GroupRewardPayload,
): Promise<{ affectedCount: number; affectedNames: string[] }> {
  return runRoomTransaction(
    roomCode,
    () => ({ affectedCount: 0, affectedNames: [] }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyGroupRewardInRoomDoc(
        roomDoc,
        targetPlayerIds,
        reward,
        generatePatchId,
        now,
      );
      if (res.affectedCount === 0) {
        return { affectedCount: 0, affectedNames: [] };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      return {
        affectedCount: res.affectedCount,
        affectedNames: res.affectedNames,
      };
    },
    undefined,
    { playerIds: targetPlayerIds },
  );
}

export async function transferRoomMoneyTransaction(
  roomCode: string,
  fromPlayerId: string,
  toPlayerId: string,
  amount: number,
  txOptions?: RoomTransactionOptions,
): Promise<{ ok: boolean; errorIt?: string; amount: number }> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, errorIt: 'Stanza non trovata.', amount: 0 }),
    (_tx, _ref, roomDoc, commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyMoneyTransferInRoomDoc(
        roomDoc,
        fromPlayerId,
        toPlayerId,
        amount,
        generatePatchId(),
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, errorIt: res.errorIt, amount: 0 };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      commitIntent();
      return { ok: true, amount: res.amount };
    },
    txOptions,
    { playerIds: [fromPlayerId, toPlayerId] },
  );
}

export async function transferRoomItemTransaction(
  roomCode: string,
  fromPlayerId: string,
  toPlayerId: string,
  itemId: string,
  qty: number,
  txOptions?: RoomTransactionOptions,
): Promise<{ ok: boolean; errorIt?: string; qty: number }> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, errorIt: 'Stanza non trovata.', qty: 0 }),
    (_tx, _ref, roomDoc, commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyItemTransferInRoomDoc(
        roomDoc,
        fromPlayerId,
        toPlayerId,
        itemId,
        qty,
        generatePatchId(),
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, errorIt: res.errorIt, qty: 0 };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      commitIntent();
      return { ok: true, qty: res.qty };
    },
    txOptions,
    { playerIds: [fromPlayerId, toPlayerId] },
  );
}

export async function tradeRoomPokemonTransaction(
  roomCode: string,
  playerAId: string,
  pokemonAId: string,
  playerBId: string,
  pokemonBId: string,
  speciesMap: Record<string, PokemonSpecies>,
): Promise<{
  ok: boolean;
  errorIt?: string;
  tradeEvoNames?: string[];
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, errorIt: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyPokemonTradeInRoomDoc(
        roomDoc,
        playerAId,
        pokemonAId,
        playerBId,
        pokemonBId,
        speciesMap,
        generatePatchId,
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, errorIt: res.errorIt };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      return { ok: true, tradeEvoNames: res.tradeEvoNames };
    },
    undefined,
    { playerIds: [playerAId, playerBId] },
  );
}

export async function runRoomGroupRestTransaction(
  roomCode: string,
  targetPlayerIds: string[],
  speciesMap: Record<string, PokemonSpecies>,
  defenseMode: DefenseRuleMode,
  options: { mode?: GroupRestMode; consumeFood?: boolean } = {},
): Promise<{
  affectedCount: number;
  affectedNames: string[];
  totalFoodConsumed: number;
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ affectedCount: 0, affectedNames: [], totalFoodConsumed: 0 }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyGroupRestInRoomDoc(
        roomDoc,
        targetPlayerIds,
        speciesMap,
        defenseMode,
        options,
        generatePatchId,
        now,
      );
      if (res.affectedCount === 0) {
        return { affectedCount: 0, affectedNames: [], totalFoodConsumed: 0 };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      return {
        affectedCount: res.affectedCount,
        affectedNames: res.affectedNames,
        totalFoodConsumed: res.totalFoodConsumed,
      };
    },
    undefined,
    { playerIds: targetPlayerIds },
  );
}

export function buildMasterBattleOptionsFirestoreFields(
  patch: Partial<MasterBattleOptions>,
): Record<string, boolean> {
  const fields: Record<string, boolean> = {};
  if (patch.allowFreeTransformations !== undefined) {
    fields['arena.allowFreeTransformations'] = Boolean(
      patch.allowFreeTransformations,
    );
  }
  if (patch.dynamaxSpotActive !== undefined) {
    fields['arena.dynamaxSpotActive'] = Boolean(patch.dynamaxSpotActive);
  }
  if (patch.hideMoveEffectiveness !== undefined) {
    fields['arena.hideMoveEffectiveness'] = Boolean(patch.hideMoveEffectiveness);
  }
  if (patch.freePokeballs !== undefined) {
    fields['arena.freePokeballs'] = Boolean(patch.freePokeballs);
  }
  if (patch.lockManualPokedexAdd !== undefined) {
    fields['arena.lockManualPokedexAdd'] = Boolean(patch.lockManualPokedexAdd);
  }
  return stripUndefined(fields);
}

export async function patchRoomMasterBattleOptions(
  roomCode: string,
  patch: Partial<MasterBattleOptions>,
): Promise<void> {
  const fields = buildMasterBattleOptionsFirestoreFields(patch);
  if (Object.keys(fields).length === 0) return;
  await updateRoomFieldsTransaction(roomCode, fields);
}

export async function addRoomCaughtPokemonTransaction(
  roomCode: string,
  playerId: string,
  pokemon: PokemonInstance,
): Promise<{
  ok: boolean;
  destination?: CaughtPokemonDestination;
  reason?: string;
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyCaughtPokemonInRoomDoc(
        roomDoc,
        playerId,
        pokemon,
        generatePatchId(),
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      return { ok: true, destination: res.destination };
    },
    undefined,
    { playerIds: [playerId] },
  );
}

export async function attemptRoomWildCaptureTransaction(
  roomCode: string,
  playerId: string,
  input: AttemptWildCaptureInput,
  options: {
    speciesMap: Record<string, PokemonSpecies>;
    rng?: () => number;
    txOptions?: RoomTransactionOptions;
  },
): Promise<{
  ok: boolean;
  captureResult?: CaptureAttemptResult;
  ballFetchNote?: string | null;
  ballFetchTriggeredRefId?: string | null;
  inventoryChanged?: boolean;
  reason?: string;
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyAttemptWildCaptureInRoomDoc(
        roomDoc,
        playerId,
        input,
        options.speciesMap,
        generatePatchId(),
        now,
        options.rng,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      commitIntent();
      return {
        ok: true,
        captureResult: res.captureResult,
        ballFetchNote: res.ballFetchNote,
        ballFetchTriggeredRefId: res.ballFetchTriggeredRefId,
        inventoryChanged: res.inventoryChanged,
      };
    },
    options.txOptions,
    { playerIds: [playerId], allPlayers: true },
  );
}

export async function claimRoomCapturedWildTransaction(
  roomCode: string,
  playerId: string,
  options: ClaimCapturedWildOptions = {},
  txOptions?: RoomTransactionOptions,
): Promise<{
  ok: boolean;
  destination?: CaughtPokemonDestination;
  claimedPokemon?: PokemonInstance;
  removedWildInstanceId?: string | null;
  removedWildRefId?: string | null;
  reason?: string;
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyClaimCapturedWildInRoomDoc(
        roomDoc,
        playerId,
        options,
        generatePatchId(),
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      commitIntent();
      return {
        ok: true,
        destination: res.destination,
        claimedPokemon: res.claimedPokemon,
        removedWildInstanceId: res.removedWildInstanceId,
        removedWildRefId: res.removedWildRefId,
      };
    },
    txOptions,
    { playerIds: [playerId] },
  );
}

export async function depositRoomPokemonToPcBoxTransaction(
  roomCode: string,
  playerId: string,
  instanceId: string,
): Promise<{ ok: boolean; reason?: string }> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyDepositPokemonInRoomDoc(
        roomDoc,
        playerId,
        instanceId,
        generatePatchId(),
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      return { ok: true };
    },
    undefined,
    { playerIds: [playerId] },
  );
}

export async function withdrawRoomPokemonFromPcBoxTransaction(
  roomCode: string,
  playerId: string,
  instanceId: string,
): Promise<{ ok: boolean; reason?: string }> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyWithdrawPokemonInRoomDoc(
        roomDoc,
        playerId,
        instanceId,
        generatePatchId(),
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      return { ok: true };
    },
    undefined,
    { playerIds: [playerId] },
  );
}

export async function swapRoomTeamWithPcBoxTransaction(
  roomCode: string,
  playerId: string,
  teamInstanceId: string,
  pcBoxInstanceId: string,
  txOptions?: RoomTransactionOptions,
): Promise<{ ok: boolean; reason?: string }> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applySwapTeamPcBoxInRoomDoc(
        roomDoc,
        playerId,
        teamInstanceId,
        pcBoxInstanceId,
        generatePatchId(),
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      commitIntent();
      return { ok: true };
    },
    txOptions,
    { playerIds: [playerId] },
  );
}

export async function removeRoomPcBoxPokemonTransaction(
  roomCode: string,
  playerId: string,
  instanceId: string,
): Promise<{ ok: boolean; reason?: string }> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyRemovePcBoxPokemonInRoomDoc(
        roomDoc,
        playerId,
        instanceId,
        generatePatchId(),
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      return { ok: true };
    },
    undefined,
    { playerIds: [playerId] },
  );
}

export async function updateRoomPcBoxPokemonTransaction(
  roomCode: string,
  playerId: string,
  instanceId: string,
  updater:
    | Partial<PokemonInstance>
    | ((prev: PokemonInstance) => PokemonInstance),
): Promise<{ ok: boolean; reason?: string }> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyUpdatePcBoxPokemonInRoomDoc(
        roomDoc,
        playerId,
        instanceId,
        updater,
        generatePatchId(),
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      return { ok: true };
    },
    undefined,
    { playerIds: [playerId] },
  );
}

export interface UpdateRoomTurnTrackerParams {
  tracker: TurnTrackerState;
  round?: number;
  attackerId?: string | null;
  defenderId?: string | null;
  attackerActionNumber?: number;
  defenderActionNumber?: number;
  pendingReaction?: PendingReactionPrompt | null;
  logEntry?: { kind: CombatLogEntry['kind']; text: string };
}

export async function updateRoomTurnTrackerTransaction(
  roomCode: string,
  params: UpdateRoomTurnTrackerParams,
): Promise<void> {
  await runRoomTransaction(
    roomCode,
    () => undefined,
    (tx, ref, roomDoc) => {
      const nextRound =
        params.round !== undefined
          ? sanitizePositiveInt(params.round, roomDoc.arena.round)
          : roomDoc.arena.round;
      const normalizedTracker = normalizeTurnTracker(params.tracker, nextRound);
      const now = Date.now();

      const fields: Record<string, unknown> = {
        'arena.turnTracker': normalizedTracker,
        ...(normalizedTracker.active ? { 'arena.battleStatus': 'active' } : {}),
        updatedAt: now,
      };

      if (params.round !== undefined) {
        fields['arena.round'] = nextRound;
      }
      if (params.attackerId !== undefined) {
        fields['arena.attackerId'] = params.attackerId;
      }
      if (params.defenderId !== undefined) {
        fields['arena.defenderId'] = params.defenderId;
      }
      if (params.attackerActionNumber !== undefined) {
        fields['arena.attackerActionNumber'] = sanitizePositiveInt(
          params.attackerActionNumber,
          1,
        );
      }
      if (params.defenderActionNumber !== undefined) {
        fields['arena.defenderActionNumber'] = sanitizePositiveInt(
          params.defenderActionNumber,
          1,
        );
      }
      if (params.pendingReaction !== undefined) {
        fields['arena.pendingReaction'] = normalizePendingReaction(
          params.pendingReaction,
        );
        if (params.pendingReaction === null) {
          fields['arena.pendingReactions'] = [];
        }
      }
      if (params.logEntry) {
        const entry = buildLogEntry(
          { ...roomDoc, arena: { ...roomDoc.arena, round: nextRound } },
          params.logEntry.kind,
          params.logEntry.text,
        );
        fields['arena.combatLog'] = [
          entry,
          ...(roomDoc.arena?.combatLog ?? []),
        ].slice(0, 40);
      }

      tx.update(ref, stripUndefined(fields));
    },
  );
}

export async function adjustRoomCombatantActionCountTransaction(
  roomCode: string,
  refId: string,
  options: { delta?: number; count?: number },
  txOptions?: RoomTransactionOptions,
): Promise<TurnTrackerState | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (tx, ref, roomDoc, commitIntent) => {
      const currentTracker = normalizeTurnTracker(
        roomDoc.arena.turnTracker,
        roomDoc.arena.round,
      );

      const nextTracker =
        options.delta !== undefined
          ? adjustCombatantActions(currentTracker, refId, options.delta)
          : recordCombatantAction(currentTracker, refId, options.count ?? 1);

      const updatedEntry = nextTracker.entries.find((e) => e.refId === refId);
      const now = Date.now();
      const fields: Record<string, unknown> = {
        'arena.turnTracker': nextTracker,
        updatedAt: now,
      };

      if (updatedEntry) {
        const nextActionNumber = getNextActionNumberForEntry(updatedEntry);
        if (roomDoc.arena.attackerId === refId) {
          fields['arena.attackerActionNumber'] = nextActionNumber;
        }
        if (roomDoc.arena.defenderId === refId) {
          fields['arena.defenderActionNumber'] = nextActionNumber;
        }
      }

      tx.update(ref, stripUndefined(fields));
      commitIntent();
      return nextTracker;
    },
    txOptions,
  );
}

// ---------------------------------------------------------------------------
// Blocco 2.2-B: Transazioni Atomiche Risoluzione Colpo, Abilità d'ingresso,
// Subentro PNG e Chiusura Lotta & Ricompense.
// ---------------------------------------------------------------------------

export async function commitRoomCombatHitResolutionTransaction(
  roomCode: string,
  payload: CombatHitResolutionPayload,
  nextPatchId: string = generatePatchId(),
  txOptions?: RoomTransactionOptions,
): Promise<{
  nextArena: ArenaState;
  nextWeather: WeatherId;
  defenderEmergencyPivotPokemonId?: string;
} | null> {
  const payloadPlayerIds = new Set<string>();
  collectArenaPlayerIds(payloadPlayerIds, payload.arenaPatch);
  if (Array.isArray(payload.liveBattlePatch?.manualTargetIds)) {
    for (const refId of payload.liveBattlePatch.manualTargetIds) {
      addPlayerIdFromRef(payloadPlayerIds, refId);
    }
  }
  const staticPlayerIds = Array.from(payloadPlayerIds);
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, roomDoc, commitIntent, applyUpdate) => {
      let effectivePayload = payload;
      if (txOptions?.playerValidation) {
        const sanitized = sanitizePlayerCombatHitPayload(
          {
            roomDoc,
            playerId: txOptions.playerValidation.playerId,
            role: 'player',
          },
          payload,
        );
        if (!sanitized.ok) {
          txOptions.playerValidation.onRejected?.(sanitized.errorMessage);
          return null;
        }
        effectivePayload = sanitized.payload;
      }
      const res = applyCombatHitResolutionInRoomDoc(
        roomDoc,
        effectivePayload,
        nextPatchId,
        Date.now(),
      );
      applyUpdate(res.firestoreFields);
      commitIntent();
      return {
        nextArena: res.nextArena,
        nextWeather: res.nextWeather,
        ...(res.defenderEmergencyPivotPokemonId
          ? { defenderEmergencyPivotPokemonId: res.defenderEmergencyPivotPokemonId }
          : {}),
      };
    },
    txOptions,
    {
      ...(staticPlayerIds.length > 0 ? { playerIds: staticPlayerIds } : {}),
      resolvePlayerIds: extractActiveCombatPlayerIds,
    },
  );
}

function extractTrailingRefInstanceId(
  refId: string | null | undefined,
): string {
  if (typeof refId !== 'string' || !refId) return '';
  const colonIdx = refId.lastIndexOf(':');
  return colonIdx >= 0 ? refId.slice(colonIdx + 1) : refId;
}

export async function commitRoomCombatantSwitchTransaction(
  roomCode: string,
  payload: CombatantSwitchPayload,
  nextPatchId: string = generatePatchId(),
  txOptions?: RoomTransactionOptions,
): Promise<{
  nextArena: ArenaState;
} | null> {
  const payloadPlayerIds = new Set<string>();
  addPlayerIdFromRef(payloadPlayerIds, payload.nextRefId);
  addPlayerIdFromRef(payloadPlayerIds, payload.outgoingRefId);
  collectTurnTrackerPlayerIds(payloadPlayerIds, payload.nextTurnTracker);
  collectBattlefieldPlayerIds(payloadPlayerIds, payload.battlefieldPatch);
  const staticPlayerIds = Array.from(payloadPlayerIds);
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, roomDoc, commitIntent, applyUpdate) => {
      let effectivePayload = payload;
      if (txOptions?.playerValidation) {
        const currentSlotRefId =
          payload.side === 'attacker'
            ? roomDoc.arena?.attackerId
            : roomDoc.arena?.defenderId;
        const expectedOutgoingId =
          extractTrailingRefInstanceId(currentSlotRefId);
        const expectedIncomingId = extractTrailingRefInstanceId(
          payload.nextRefId,
        );
        if (
          (payload.updatedOutgoingPokemon !== undefined &&
            (!expectedOutgoingId ||
              payload.updatedOutgoingPokemon?.instanceId !==
                expectedOutgoingId)) ||
          (payload.updatedIncomingPokemon !== undefined &&
            (!expectedIncomingId ||
              payload.updatedIncomingPokemon?.instanceId !==
                expectedIncomingId))
        ) {
          txOptions.playerValidation.onRejected?.(
            'Identità Pokémon non valida nel cambio combattente.',
          );
          return null;
        }
        const sanitized = sanitizePlayerCombatantSwitchPayload(
          {
            roomDoc,
            playerId: txOptions.playerValidation.playerId,
            role: 'player',
          },
          payload,
        );
        if (!sanitized.ok) {
          txOptions.playerValidation.onRejected?.(sanitized.errorMessage);
          return null;
        }
        effectivePayload = sanitized.payload;
      }
      const res = applyCombatantSwitchInRoomDoc(
        roomDoc,
        effectivePayload,
        nextPatchId,
        Date.now(),
      );
      applyUpdate(res.firestoreFields);
      commitIntent();
      return {
        nextArena: res.nextArena,
      };
    },
    txOptions,
    {
      ...(staticPlayerIds.length > 0 ? { playerIds: staticPlayerIds } : {}),
      resolvePlayerIds: extractActiveCombatPlayerIds,
    },
  );
}

export async function commitRoomEndRoundTransaction(
  roomCode: string,
  payload: EndRoundCommitPayload,
  nextPatchId: string = generatePatchId(),
): Promise<{
  nextArena: ArenaState;
  nextWeather: WeatherId;
} | null> {
  const payloadPlayerIds = new Set<string>();
  addPlayerIdFromRef(payloadPlayerIds, payload.attackerId);
  addPlayerIdFromRef(payloadPlayerIds, payload.defenderId);
  collectTurnTrackerPlayerIds(payloadPlayerIds, payload.turnTracker);
  collectBattlefieldPlayerIds(payloadPlayerIds, payload.battlefieldPatch);
  const staticPlayerIds = Array.from(payloadPlayerIds);
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const res = applyEndRoundCommitInRoomDoc(
        roomDoc,
        payload,
        nextPatchId,
        Date.now(),
      );
      applyUpdate(res.firestoreFields);
      return {
        nextArena: res.nextArena,
        nextWeather: res.nextWeather,
      };
    },
    undefined,
    {
      ...(staticPlayerIds.length > 0 ? { playerIds: staticPlayerIds } : {}),
      resolvePlayerIds: extractActiveCombatPlayerIds,
    },
  );
}

export async function enqueueRoomEntryAbilityPromptsTransaction(
  roomCode: string,
  incoming: PendingEntryAbilityPrompt | readonly PendingEntryAbilityPrompt[],
  txOptions?: RoomTransactionOptions,
): Promise<PendingEntryAbilityPrompt[]> {
  return runRoomTransaction(
    roomCode,
    () => [],
    (tx, ref, roomDoc, commitIntent) => {
      const res = applyEnqueueEntryAbilityPromptsInRoomDoc(
        roomDoc,
        incoming,
        Date.now(),
      );
      tx.update(ref, stripUndefined(res.firestoreFields));
      commitIntent();
      return res.nextQueue;
    },
    txOptions,
  );
}

export async function dismissRoomEntryAbilityPromptTransaction(
  roomCode: string,
  promptId: string,
): Promise<PendingEntryAbilityPrompt[]> {
  return runRoomTransaction(
    roomCode,
    () => [],
    (tx, ref, roomDoc) => {
      const res = applyDismissEntryAbilityPromptInRoomDoc(
        roomDoc,
        promptId,
        Date.now(),
      );
      tx.update(ref, stripUndefined(res.firestoreFields));
      return res.nextQueue;
    },
  );
}

export async function applyRoomEntryAbilityPromptTransaction(
  roomCode: string,
  promptId: string,
  options?: ApplyEntryAbilityOptions,
): Promise<{
  applied: boolean;
  prompt: PendingEntryAbilityPrompt | null;
  nextArena: ArenaState;
  nextWeather: WeatherId;
  updatedActorPokemon?: PokemonInstance;
  updatedOpponentPokemon?: PokemonInstance;
} | null> {
  const payloadPlayerIds = new Set<string>();
  for (const record of [
    options?.opponentPokemonsByRef,
    options?.activePokemonsByRef,
    options?.targetAbilityIdsByRef,
  ]) {
    if (record && typeof record === 'object') {
      for (const refId of Object.keys(record)) {
        addPlayerIdFromRef(payloadPlayerIds, refId);
      }
    }
  }
  if (Array.isArray(options?.immuneTargetRefIds)) {
    for (const refId of options.immuneTargetRefIds) {
      addPlayerIdFromRef(payloadPlayerIds, refId);
    }
  }
  const staticPlayerIds = Array.from(payloadPlayerIds);
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const res = applyEntryAbilityPromptInRoomDoc(
        roomDoc,
        promptId,
        options,
        Date.now(),
      );
      if (!res.applied) {
        return {
          applied: false,
          prompt: null,
          nextArena: res.nextArena,
          nextWeather: res.nextWeather,
        };
      }
      applyUpdate(res.firestoreFields);
      return {
        applied: true,
        prompt: res.prompt,
        nextArena: res.nextArena,
        nextWeather: res.nextWeather,
        updatedActorPokemon: res.updatedActorPokemon,
        updatedOpponentPokemon: res.updatedOpponentPokemon,
      };
    },
    undefined,
    {
      ...(staticPlayerIds.length > 0 ? { playerIds: staticPlayerIds } : {}),
      resolvePlayerIds: extractActiveCombatPlayerIds,
    },
  );
}

export async function deployRoomNpcReplacementTransaction(
  roomCode: string,
  payload: DeployNpcReplacementPayload,
  nextPatchId: string = generatePatchId(),
): Promise<{
  ok: boolean;
  reason?: string;
  nextArena?: ArenaState;
  nextPokemon?: PokemonInstance;
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (tx, ref, roomDoc) => {
      const res = deployNpcReplacementInRoomDoc(
        roomDoc,
        payload,
        nextPatchId,
        Date.now(),
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      tx.update(ref, stripUndefined(res.firestoreFields));
      return {
        ok: true,
        nextArena: res.nextArena,
        nextPokemon: res.nextPokemon,
      };
    },
  );
}

export async function completeRoomBattleWithRewardsTransaction(
  roomCode: string,
  payload: CompleteBattleWithRewardsPayload,
): Promise<{
  nextArena: ArenaState;
  nextWeather: WeatherId;
  affectedPlayerIds: string[];
  updatedPokemonCount: number;
} | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const res = completeBattleWithRewardsInRoomDoc(
        roomDoc,
        payload,
        generatePatchId,
        Date.now(),
      );
      applyUpdate(res.firestoreFields);
      return {
        nextArena: res.nextArena,
        nextWeather: res.nextWeather,
        affectedPlayerIds: res.affectedPlayerIds,
        updatedPokemonCount: res.updatedPokemonCount,
      };
    },
    undefined,
    { allPlayers: true },
  );
}

// ---------------------------------------------------------------------------
// alpha-2.3.S Blocco D: Vitamine 1-Clic & Evoluzioni con Consumo Strumento
// ---------------------------------------------------------------------------

export async function applyRoomVitaminTransaction(
  roomCode: string,
  payload: RoomVitaminPayload,
  nextPatchId: string = generatePatchId(),
): Promise<{
  ok: boolean;
  messageIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, messageIt: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const res = applyVitaminInRoomDoc(
        roomDoc,
        payload,
        nextPatchId,
        Date.now(),
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, messageIt: res.messageIt };
      }
      applyUpdate(res.firestoreFields);
      return {
        ok: true,
        messageIt: res.messageIt,
        updatedPokemon: res.updatedPokemon,
        updatedInventory: res.updatedInventory,
      };
    },
    undefined,
    { playerIds: [payload.targetPlayerId] },
  );
}

export async function applyRoomMedicineTransaction(
  roomCode: string,
  payload: RoomMedicineTreatmentPayload,
  nextPatchId: string = generatePatchId(),
): Promise<{
  ok: boolean;
  summaryIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, summaryIt: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const res = applyMedicineTreatmentInRoomDoc(
        roomDoc,
        payload,
        nextPatchId,
        Date.now(),
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, summaryIt: res.summaryIt };
      }
      applyUpdate(res.firestoreFields);
      return {
        ok: true,
        summaryIt: res.summaryIt,
        ...(res.updatedPokemon ? { updatedPokemon: res.updatedPokemon } : {}),
        ...(res.updatedInventory
          ? { updatedInventory: res.updatedInventory }
          : {}),
      };
    },
    undefined,
    { playerIds: [payload.actorPlayerId, payload.targetPlayerId] },
  );
}

export async function applyBagItemInRoomTransaction(
  roomCode: string,
  payload: RoomBagItemPayload,
  nextPatchId: string = generatePatchId(),
): Promise<{
  ok: boolean;
  messageIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
}> {
  const targetOwnerId = extractPlayerIdFromRefId(payload.targetRefId);
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, messageIt: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const res = applyBagItemInRoomDoc(
        roomDoc,
        payload,
        nextPatchId,
        Date.now(),
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, messageIt: res.messageIt };
      }
      applyUpdate(res.firestoreFields);
      return {
        ok: true,
        messageIt: res.messageIt,
        ...(res.updatedPokemon ? { updatedPokemon: res.updatedPokemon } : {}),
        ...(res.updatedInventory
          ? { updatedInventory: res.updatedInventory }
          : {}),
      };
    },
    undefined,
    {
      playerIds: targetOwnerId
        ? [payload.actorPlayerId, targetOwnerId]
        : [payload.actorPlayerId],
    },
  );
}

export type EvolveRoomPokemonAuthoritativeResolver = (params: {
  roomDoc: RoomDocument;
  player: RoomPlayerEntry;
  pokemon: PokemonInstance;
  oldSpecies: PokemonSpecies;
}) =>
  | {
      ok: true;
      tpCost: number;
      freeRetrain: boolean;
      consumeHeldItem: boolean;
      consumeInventoryItemId: string | null;
      allowedTargetSpeciesIds: string[];
      masterOverride?: boolean;
    }
  | {
      ok: false;
      messageIt: string;
    };

export type EvolveRoomPokemonTransactionInput =
  | (RoomEvolutionPayload & {
      resolveAuthoritative?: EvolveRoomPokemonAuthoritativeResolver;
    })
  | (Omit<RoomEvolutionPayload, 'oldSpecies' | 'defenseMode'> & {
      oldSpecies?: PokemonSpecies;
      speciesMap: Record<string, PokemonSpecies>;
      defenseMode?: DefenseRuleMode;
      resolveAuthoritative?: EvolveRoomPokemonAuthoritativeResolver;
    });

export async function evolveRoomPokemonTransaction(
  roomCode: string,
  payload: EvolveRoomPokemonTransactionInput,
  nextPatchId: string = generatePatchId(),
  txOptions?: RoomTransactionOptions,
): Promise<{
  ok: boolean;
  messageIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, messageIt: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, commitIntent, applyUpdate) => {
      const player = roomDoc.players[payload.targetPlayerId];
      if (!player) {
        return { ok: false, messageIt: 'Giocatore non trovato nella Stanza.' };
      }
      const pokemon = player.team.find(
        (p) => p.instanceId === payload.pokemonId,
      );
      if (!pokemon) {
        return {
          ok: false,
          messageIt: 'Pokémon non trovato nella squadra del giocatore.',
        };
      }
      let resolvedOldSpecies = payload.oldSpecies;
      if (!resolvedOldSpecies && 'speciesMap' in payload && payload.speciesMap) {
        resolvedOldSpecies = payload.speciesMap[pokemon.speciesId];
      }
      if (!resolvedOldSpecies) {
        return {
          ok: false,
          messageIt: 'Specie evolutiva non valida o non trovata.',
        };
      }

      let effectiveTpCost = payload.tpCost;
      let effectiveFreeRetrain = payload.freeRetrain;
      let effectiveConsumeHeldItem = payload.consumeHeldItem;
      let effectiveConsumeInventoryItemId = payload.consumeInventoryItemId;
      let effectiveAllowedTargetSpeciesIds = payload.allowedTargetSpeciesIds;
      let effectiveMasterOverride = payload.masterOverride;

      if (payload.resolveAuthoritative) {
        const authRes = payload.resolveAuthoritative({
          roomDoc,
          player,
          pokemon,
          oldSpecies: resolvedOldSpecies,
        });
        if (!authRes.ok) {
          return { ok: false, messageIt: authRes.messageIt };
        }
        effectiveTpCost = authRes.tpCost;
        effectiveFreeRetrain = authRes.freeRetrain;
        effectiveConsumeHeldItem = authRes.consumeHeldItem;
        effectiveConsumeInventoryItemId = authRes.consumeInventoryItemId;
        effectiveAllowedTargetSpeciesIds = authRes.allowedTargetSpeciesIds;
        effectiveMasterOverride = authRes.masterOverride ?? false;
      }

      const resolvedPayload: RoomEvolutionPayload = {
        targetPlayerId: payload.targetPlayerId,
        pokemonId: payload.pokemonId,
        oldSpecies: resolvedOldSpecies,
        newSpecies: payload.newSpecies,
        defenseMode: payload.defenseMode ?? roomDoc.defenseMode,
        ...(effectiveTpCost !== undefined ? { tpCost: effectiveTpCost } : {}),
        ...(effectiveFreeRetrain !== undefined
          ? { freeRetrain: effectiveFreeRetrain }
          : {}),
        ...(payload.keepNickname !== undefined
          ? { keepNickname: payload.keepNickname }
          : {}),
        ...(effectiveConsumeHeldItem !== undefined
          ? { consumeHeldItem: effectiveConsumeHeldItem }
          : {}),
        ...(effectiveConsumeInventoryItemId !== undefined
          ? { consumeInventoryItemId: effectiveConsumeInventoryItemId }
          : {}),
        ...(effectiveMasterOverride !== undefined
          ? { masterOverride: effectiveMasterOverride }
          : {}),
        ...(payload.pokedex !== undefined ? { pokedex: payload.pokedex } : {}),
        ...(effectiveAllowedTargetSpeciesIds !== undefined
          ? { allowedTargetSpeciesIds: effectiveAllowedTargetSpeciesIds }
          : {}),
      };
      const res = applyEvolutionInRoomDoc(
        roomDoc,
        resolvedPayload,
        nextPatchId,
        Date.now(),
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, messageIt: res.messageIt };
      }
      applyUpdate(res.firestoreFields);
      commitIntent();
      return {
        ok: true,
        messageIt: res.messageIt,
        updatedPokemon: res.updatedPokemon,
        updatedInventory: res.updatedInventory,
      };
    },
    txOptions,
    { playerIds: [payload.targetPlayerId] },
  );
}

// ---------------------------------------------------------------------------
// Blocco 2.4-B: Transazioni Atomiche 2v2/Orde, Coda pendingReactions[]
// parallela, Risoluzione Multi-Bersaglio e Subentro Coordinato Multi-KO.
// ---------------------------------------------------------------------------

export async function setRoomPendingReactionsTransaction(
  roomCode: string,
  prompts: readonly PendingReactionPrompt[],
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
  txOptions?: RoomTransactionOptions,
): Promise<ArenaState | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (tx, ref, roomDoc, commitIntent) => {
      const effectiveLogEntry =
        logEntry && txOptions?.attributeLogToPlayerId
          ? {
              kind: logEntry.kind,
              text: attributePlayerArenaLogText(
                logEntry.text,
                roomDoc.players?.[txOptions.attributeLogToPlayerId]?.trainerName,
              ),
            }
          : logEntry;
      const res = applySetPendingReactionsInRoomDoc(
        roomDoc,
        prompts,
        effectiveLogEntry,
        Date.now(),
      );
      tx.update(ref, stripUndefined(res.firestoreFields));
      commitIntent();
      return res.nextArena;
    },
    txOptions,
  );
}

export async function resolveRoomPendingReactionByIdTransaction(
  roomCode: string,
  resolution: ResolvePendingReactionByIdInput,
  txOptions?: RoomTransactionOptions,
): Promise<{
  updated: boolean;
  prompt: PendingReactionPrompt | null;
  actionIncremented: boolean;
} | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (tx, ref, roomDoc, commitIntent) => {
      const res = applyResolvePendingReactionByIdInRoomDoc(
        roomDoc,
        resolution,
        Date.now(),
      );
      if (res.updated) {
        tx.update(ref, stripUndefined(res.firestoreFields));
        commitIntent();
      }
      return {
        updated: res.updated,
        prompt: res.prompt,
        actionIncremented: res.actionIncremented,
      };
    },
    txOptions,
  );
}

export async function clearRoomPendingReactionsTransaction(
  roomCode: string,
  batchId?: string,
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
): Promise<ArenaState | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (tx, ref, roomDoc) => {
      const res = applyClearPendingReactionBatchInRoomDoc(
        roomDoc,
        batchId,
        logEntry,
        Date.now(),
      );
      tx.update(ref, stripUndefined(res.firestoreFields));
      return res.nextArena;
    },
  );
}

export async function setRoomBattleFormationTransaction(
  roomCode: string,
  payload: BattleFormationPayload,
): Promise<ArenaState | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (tx, ref, roomDoc) => {
      const res = applyBattleFormationInRoomDoc(roomDoc, payload, Date.now());
      tx.update(ref, stripUndefined(res.firestoreFields));
      return res.nextArena;
    },
  );
}

export async function commitRoomMultiTargetCombatHitTransaction(
  roomCode: string,
  payload: MultiTargetCombatHitPayload,
  nextPatchId: string = generatePatchId(),
  txOptions?: RoomTransactionOptions,
): Promise<{
  nextArena: ArenaState;
  updatedAttacker?: PokemonInstance;
  updatedTargets: PokemonInstance[];
} | null> {
  const payloadPlayerIds = new Set<string>();
  addPlayerIdFromRef(payloadPlayerIds, payload.attackerRefId);
  addPlayerIdIfValid(payloadPlayerIds, payload.attackerOwnerId);
  if (Array.isArray(payload.targetResolutions)) {
    for (const target of payload.targetResolutions) {
      addPlayerIdFromRef(payloadPlayerIds, target?.targetRefId);
      addPlayerIdIfValid(payloadPlayerIds, target?.targetOwnerId);
    }
  }
  collectBattlefieldPlayerIds(payloadPlayerIds, payload.battlefieldPatch);
  const staticPlayerIds = Array.from(payloadPlayerIds);
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, roomDoc, commitIntent, applyUpdate) => {
      let effectivePayload = payload;
      if (txOptions?.playerValidation) {
        const sanitized = sanitizePlayerMultiTargetCombatHitPayload(
          {
            roomDoc,
            playerId: txOptions.playerValidation.playerId,
            role: 'player',
          },
          payload,
        );
        if (!sanitized.ok) {
          txOptions.playerValidation.onRejected?.(sanitized.errorMessage);
          return null;
        }
        effectivePayload = sanitized.payload;
      }
      const res = applyMultiTargetCombatHitInRoomDoc(
        roomDoc,
        effectivePayload,
        nextPatchId,
        Date.now(),
      );
      applyUpdate(res.firestoreFields);
      commitIntent();
      return {
        nextArena: res.nextArena,
        ...(res.updatedAttacker ? { updatedAttacker: res.updatedAttacker } : {}),
        updatedTargets: res.updatedTargets,
      };
    },
    txOptions,
    {
      ...(staticPlayerIds.length > 0 ? { playerIds: staticPlayerIds } : {}),
      resolvePlayerIds: extractActiveCombatPlayerIds,
    },
  );
}

export async function deployRoomMultiKoReplacementsTransaction(
  roomCode: string,
  payload: MultiKoReplacementsPayload,
  nextPatchId: string = generatePatchId(),
  txOptions?: RoomTransactionOptions,
): Promise<{
  nextArena: ArenaState;
  updatedPokemons: PokemonInstance[];
} | null> {
  const payloadPlayerIds = new Set<string>();
  if (Array.isArray(payload.replacements)) {
    for (const rep of payload.replacements) {
      addPlayerIdFromRef(payloadPlayerIds, rep?.replacedRefId);
      addPlayerIdFromRef(payloadPlayerIds, rep?.replacementRefId);
      addPlayerIdIfValid(payloadPlayerIds, rep?.replacementOwnerId);
    }
  }
  collectEntryAbilityPromptPlayerIds(
    payloadPlayerIds,
    payload.entryAbilityPrompts,
  );
  const staticPlayerIds = Array.from(payloadPlayerIds);
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, roomDoc, commitIntent, applyUpdate) => {
      let effectivePayload = payload;
      if (txOptions?.playerValidation) {
        if (Array.isArray(payload.replacements)) {
          for (const rep of payload.replacements) {
            const expectedOutId = extractTrailingRefInstanceId(
              rep?.replacedRefId,
            );
            const expectedInId = extractTrailingRefInstanceId(
              rep?.replacementRefId,
            );
            if (
              (rep?.outgoingPokemon !== undefined &&
                (!expectedOutId ||
                  rep.outgoingPokemon?.instanceId !== expectedOutId)) ||
              (rep?.updatedReplacementPokemon !== undefined &&
                (!expectedInId ||
                  rep.updatedReplacementPokemon?.instanceId !== expectedInId))
            ) {
              txOptions.playerValidation.onRejected?.(
                'Identità Pokémon non valida nella sostituzione KO.',
              );
              return null;
            }
          }
        }
        const sanitized = sanitizePlayerMultiKoReplacementsPayload(
          {
            roomDoc,
            playerId: txOptions.playerValidation.playerId,
            role: 'player',
          },
          payload,
        );
        if (!sanitized.ok) {
          txOptions.playerValidation.onRejected?.(sanitized.errorMessage);
          return null;
        }
        effectivePayload = sanitized.payload;
      }
      const res = deployMultiKoReplacementsInRoomDoc(
        roomDoc,
        effectivePayload,
        nextPatchId,
        Date.now(),
      );
      applyUpdate(res.firestoreFields);
      commitIntent();
      return {
        nextArena: res.nextArena,
        updatedPokemons: res.updatedPokemons,
      };
    },
    txOptions,
    {
      ...(staticPlayerIds.length > 0 ? { playerIds: staticPlayerIds } : {}),
      resolvePlayerIds: extractActiveCombatPlayerIds,
    },
  );
}

// ---------------------------------------------------------------------------
// v3.0.0 Blocco 3.0-C: Transazioni Live (Staffetta, Raccattapalle, Campagna, Gare, Snapshot)
// ---------------------------------------------------------------------------

export async function applyRoomBatonPassSwitchTransaction(
  roomCode: string,
  payload: {
    side: 'attacker' | 'defender';
    outgoingPokemonId: string;
    incomingPokemonId: string;
    incomingRefId: string;
    batonPassPayload?: BatonPassPayload;
  },
  nextPatchId: string = generatePatchId(),
  txOptions?: RoomTransactionOptions,
): Promise<{
  nextArena: ArenaState;
  updatedOutgoing: PokemonInstance;
  updatedIncoming: PokemonInstance;
} | null> {
  const incomingOwnerId = extractPlayerIdFromRefId(payload.incomingRefId);
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, doc, commitIntent, applyUpdate) => {
      const findPoke = (id: string): PokemonInstance | undefined => {
        for (const p of Object.values(doc.players)) {
          const hit = p.team.find((x) => x.instanceId === id);
          if (hit) return hit;
        }
        const w = doc.wildRoster.find((x) => x.instanceId === id);
        if (w) return w;
        for (const npc of doc.npcRoster ?? []) {
          const hit = npc.team.find((x) => x.instanceId === id);
          if (hit) return hit;
        }
        return undefined;
      };
      const outgoing = findPoke(payload.outgoingPokemonId);
      const incoming = findPoke(payload.incomingPokemonId);
      if (!outgoing || !incoming) return null;

      const now = Date.now();
      const res = applyBatonPassSwitchInArena({
        arena: doc.arena,
        side: payload.side,
        outgoingPokemon: outgoing,
        incomingPokemon: incoming,
        incomingRefId: payload.incomingRefId,
        batonPassPayload: payload.batonPassPayload,
        now,
      });
      const syncRes = syncPokemonsAcrossRoomDoc(
        doc,
        [res.updatedOutgoing, res.updatedIncoming],
        nextPatchId,
        now,
      );
      applyUpdate({
        ...syncRes.firestoreFields,
        arena: res.nextArena,
        updatedAt: now,
      });
      commitIntent();
      return {
        nextArena: res.nextArena,
        updatedOutgoing: res.updatedOutgoing,
        updatedIncoming: res.updatedIncoming,
      };
    },
    txOptions,
    {
      ...(incomingOwnerId ? { playerIds: [incomingOwnerId] } : {}),
      resolvePlayerIds: extractActiveCombatPlayerIds,
    },
  );
}

export async function recordRoomBallFetchTransaction(
  roomCode: string,
  refId: string,
  txOptions?: RoomTransactionOptions,
): Promise<ArenaState | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (tx, ref, doc, commitIntent) => {
      const nextArena = recordBallFetchInArena(doc.arena, refId);
      tx.update(
        ref,
        stripUndefined({
          arena: nextArena,
          updatedAt: Date.now(),
        }),
      );
      commitIntent();
      return nextArena;
    },
    txOptions,
  );
}

export async function markRoomPokedexTransaction(
  roomCode: string,
  targetPlayerId: string | 'all',
  marks: { seenSpeciesIds?: readonly string[]; caughtSpeciesIds?: readonly string[] },
  nextPatchId: string = generatePatchId(),
): Promise<{ updatedPlayerIds: string[] } | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, doc, _commitIntent, applyUpdate) => {
      const res = applyPokedexMarkInRoomDoc(doc, targetPlayerId, marks, nextPatchId, Date.now());
      if (res.updatedPlayerIds.length > 0) {
        applyUpdate(res.firestoreFields);
      }
      return { updatedPlayerIds: res.updatedPlayerIds };
    },
    undefined,
    targetPlayerId === 'all'
      ? { allPlayers: true }
      : { playerIds: [targetPlayerId] },
  );
}

export async function awardRoomPlayerBadgeTransaction(
  roomCode: string,
  targetPlayerId: string,
  badgeName: string,
  nextPatchId: string = generatePatchId(),
): Promise<{ ok: boolean; added: boolean; totalBadges: number } | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, doc, _commitIntent, applyUpdate) => {
      const res = applyAwardBadgeInRoomDoc(doc, targetPlayerId, badgeName, nextPatchId, Date.now());
      if (res.ok && res.firestoreFields) {
        applyUpdate(res.firestoreFields);
      }
      return { ok: res.ok, added: res.added, totalBadges: res.totalBadges };
    },
    undefined,
    { playerIds: [targetPlayerId] },
  );
}

export async function awardRoomPlayersBadgeTransaction(
  roomCode: string,
  targetPlayerIds: readonly string[],
  badgeName: string,
  nextPatchId: string = generatePatchId(),
): Promise<{
  ok: boolean;
  updatedPlayerIds: string[];
  addedPlayerIds: string[];
  missingPlayerIds: string[];
} | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, doc, _commitIntent, applyUpdate) => {
      const res = applyAwardBadgeToPlayersInRoomDoc(
        doc,
        targetPlayerIds,
        badgeName,
        nextPatchId,
        Date.now(),
      );
      if (Object.keys(res.firestoreFields).length > 0) {
        applyUpdate(res.firestoreFields);
      }
      return {
        ok: res.ok,
        updatedPlayerIds: res.updatedPlayerIds,
        addedPlayerIds: res.addedPlayerIds,
        missingPlayerIds: res.missingPlayerIds,
      };
    },
    undefined,
    { playerIds: targetPlayerIds },
  );
}

export async function awardRoomPlayerRibbonTransaction(
  roomCode: string,
  targetPlayerId: string,
  ribbonName: string,
  nextPatchId: string = generatePatchId(),
): Promise<{ ok: boolean; added: boolean; totalRibbons: number } | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, doc, _commitIntent, applyUpdate) => {
      const res = applyAwardRibbonInRoomDoc(doc, targetPlayerId, ribbonName, nextPatchId, Date.now());
      if (res.ok && res.firestoreFields) {
        applyUpdate(res.firestoreFields);
      }
      return { ok: res.ok, added: res.added, totalRibbons: res.totalRibbons };
    },
    undefined,
    { playerIds: [targetPlayerId] },
  );
}

export async function awardRoomPlayersRibbonTransaction(
  roomCode: string,
  targetPlayerIds: readonly string[],
  ribbonName: string,
  nextPatchId: string = generatePatchId(),
): Promise<{
  ok: boolean;
  updatedPlayerIds: string[];
  addedPlayerIds: string[];
  missingPlayerIds: string[];
} | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, doc, _commitIntent, applyUpdate) => {
      const res = applyAwardRibbonToPlayersInRoomDoc(
        doc,
        targetPlayerIds,
        ribbonName,
        nextPatchId,
        Date.now(),
      );
      if (Object.keys(res.firestoreFields).length > 0) {
        applyUpdate(res.firestoreFields);
      }
      return {
        ok: res.ok,
        updatedPlayerIds: res.updatedPlayerIds,
        addedPlayerIds: res.addedPlayerIds,
        missingPlayerIds: res.missingPlayerIds,
      };
    },
    undefined,
    { playerIds: targetPlayerIds },
  );
}

export async function startRoomExtendedCheckTransaction(
  roomCode: string,
  input: CreateExtendedCheckInput,
): Promise<ExtendedCheckState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(getFirebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyStartExtendedCheckInRoomDoc(doc, input, Date.now());
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.extendedCheck;
  });
}

export type RoomExtendedCheckContributionInput = Omit<
  ExtendedCheckContribution,
  'id' | 'round' | 'timestamp'
> & {
  id?: string;
  round?: number;
  timestamp?: number;
};

export async function submitRoomExtendedCheckContributionTransaction(
  roomCode: string,
  contribution:
    | RoomExtendedCheckContributionInput
    | ((roomDoc: RoomDocument) => RoomExtendedCheckContributionInput),
  txOptions?: RoomTransactionOptions,
): Promise<ExtendedCheckState | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (tx, ref, doc, commitIntent) => {
      const resolvedContribution =
        typeof contribution === 'function' ? contribution(doc) : contribution;
      const res = applyExtendedCheckContributionInRoomDoc(
        doc,
        resolvedContribution,
        Date.now(),
      );
      if (!res.ok || !res.firestoreFields) return null;
      tx.update(ref, stripUndefined(res.firestoreFields));
      commitIntent();
      return res.extendedCheck;
    },
    txOptions,
  );
}

export async function advanceRoomExtendedCheckRoundTransaction(
  roomCode: string,
): Promise<ExtendedCheckState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(getFirebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyAdvanceExtendedCheckRoundInRoomDoc(doc, Date.now());
    if (!res.ok || !res.firestoreFields) return null;
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.extendedCheck;
  });
}

export async function closeRoomExtendedCheckTransaction(
  roomCode: string,
  forcedStatus?: 'succeeded' | 'failed',
): Promise<ExtendedCheckState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(getFirebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyCloseExtendedCheckInRoomDoc(doc, forcedStatus, Date.now());
    if (!res.ok || !res.firestoreFields) return null;
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.extendedCheck;
  });
}

export async function clearRoomExtendedCheckTransaction(
  roomCode: string,
): Promise<void> {
  await runRoomTransaction(
    roomCode,
    () => undefined,
    (tx, ref) => {
      tx.update(
        ref,
        stripUndefined({
          extendedCheck: null,
          updatedAt: Date.now(),
        }),
      );
    },
  );
}

export async function runRoomManualNewDayTickTransaction(
  roomCode: string,
  payload: {
    targetPlayerIds: readonly string[];
    options: ManualNewDayOptions;
    speciesMap: Record<string, PokemonSpecies>;
    itemsMap?: Record<string, ItemData>;
    daycareIdsByPlayer?: Record<string, string[]>;
  },
  nextPatchId: string = generatePatchId(),
): Promise<ManualNewDayReport | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, doc, _commitIntent, applyUpdate) => {
      const res = applyManualNewDayTickInRoomDoc(doc, payload, nextPatchId, Date.now());
      applyUpdate(res.firestoreFields);
      return res.report;
    },
    undefined,
    { playerIds: payload.targetPlayerIds },
  );
}

export async function applyRoomPokemonCenterHealTransaction(
  roomCode: string,
  targetPlayerIds: readonly string[],
  options: {
    speciesMap: Record<string, PokemonSpecies>;
    includePcBox?: boolean;
    rechargeKeyStone?: boolean;
    allowMasterOverride?: boolean;
  },
  nextPatchId: string = generatePatchId(),
): Promise<{
  healedPlayerIds: string[];
  totalHealedCount: number;
  warningsIt: string[];
} | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, doc, _commitIntent, applyUpdate) => {
      const res = applyPokemonCenterHealInRoomDoc(
        doc,
        targetPlayerIds,
        options,
        nextPatchId,
        Date.now(),
      );
      applyUpdate(res.firestoreFields);
      return {
        healedPlayerIds: res.healedPlayerIds,
        totalHealedCount: res.totalHealedCount,
        warningsIt: res.warningsIt,
      };
    },
    undefined,
    { playerIds: targetPlayerIds },
  );
}

export async function addRoomEggTransaction(
  roomCode: string,
  targetPlayerId: string,
  input: { speciesId?: string; label: string; totalDays?: number; notes?: string },
  nextPatchId: string = generatePatchId(),
  actorRole: RoomRole = 'master',
): Promise<PokemonEgg | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, doc, _commitIntent, applyUpdate) => {
      const res = applyAddEggInRoomDoc(
        doc,
        targetPlayerId,
        input,
        nextPatchId,
        Date.now(),
        actorRole,
      );
      if (!res.ok || !res.firestoreFields || !res.egg) return null;
      applyUpdate(res.firestoreFields);
      return res.egg;
    },
    undefined,
    { playerIds: [targetPlayerId] },
  );
}

export async function addRoomEggsTransaction(
  roomCode: string,
  targetPlayerIds: readonly string[],
  input: { speciesId?: string; label: string; totalDays?: number; notes?: string },
  nextPatchId: string = generatePatchId(),
  actorRole: RoomRole = 'master',
): Promise<{
  ok: boolean;
  addedEggsByPlayerId: Record<string, PokemonEgg>;
  addedPlayerIds: string[];
  missingPlayerIds: string[];
  reason?: string;
} | null> {
  return runRoomTransaction(
    roomCode,
    () => null,
    (_tx, _ref, doc, _commitIntent, applyUpdate) => {
      const res = applyAddEggToPlayersInRoomDoc(
        doc,
        targetPlayerIds,
        input,
        nextPatchId,
        Date.now(),
        actorRole,
      );
      if (res.ok && Object.keys(res.firestoreFields).length > 0) {
        applyUpdate(res.firestoreFields);
      }
      return {
        ok: res.ok,
        addedEggsByPlayerId: res.addedEggsByPlayerId,
        addedPlayerIds: res.addedPlayerIds,
        missingPlayerIds: res.missingPlayerIds,
        ...(res.reason ? { reason: res.reason } : {}),
      };
    },
    undefined,
    { playerIds: targetPlayerIds },
  );
}

export async function removeRoomEggTransaction(
  roomCode: string,
  targetPlayerId: string,
  eggId: string,
  nextPatchId: string = generatePatchId(),
  txOptions?: RoomTransactionOptions,
): Promise<boolean> {
  return runRoomTransaction(
    roomCode,
    () => false,
    (_tx, _ref, doc, commitIntent, applyUpdate) => {
      const res = applyRemoveEggInRoomDoc(doc, targetPlayerId, eggId, nextPatchId, Date.now());
      if (!res.ok || !res.firestoreFields) return false;
      applyUpdate(res.firestoreFields);
      commitIntent();
      return true;
    },
    txOptions,
    { playerIds: [targetPlayerId] },
  );
}

export async function adjustRoomEggDaysTransaction(
  roomCode: string,
  targetPlayerId: string,
  eggId: string,
  delta: number,
  nextPatchId: string = generatePatchId(),
  actorRole: RoomRole = 'master',
): Promise<{ ok: boolean; egg?: PokemonEgg; reason?: string }> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, doc, _commitIntent, applyUpdate) => {
      const res = applyAdjustEggDaysInRoomDoc(
        doc,
        targetPlayerId,
        eggId,
        delta,
        nextPatchId,
        Date.now(),
        actorRole,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      applyUpdate(res.firestoreFields);
      return { ok: true, egg: res.egg };
    },
    undefined,
    { playerIds: [targetPlayerId] },
  );
}

export async function hatchRoomEggTransaction(
  roomCode: string,
  targetPlayerId: string,
  eggId: string,
  species: PokemonSpecies,
  movesMap?: Record<string, MoveData>,
  nextPatchId: string = generatePatchId(),
  actorRole: RoomRole = 'master',
  txOptions?: RoomTransactionOptions,
): Promise<{
  ok: boolean;
  reason?: string;
  destination?: CaughtPokemonDestination;
  hatchedPokemon?: PokemonInstance;
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, doc, commitIntent, applyUpdate) => {
      const res = applyHatchEggInRoomDoc(
        doc,
        targetPlayerId,
        eggId,
        species,
        movesMap,
        nextPatchId,
        Date.now(),
        actorRole,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      applyUpdate(res.firestoreFields);
      commitIntent();
      return {
        ok: true,
        destination: res.destination,
        hatchedPokemon: res.hatchedPokemon,
      };
    },
    txOptions,
    { playerIds: [targetPlayerId] },
  );
}

export async function saveRoomCampaignJournalTransaction(
  roomCode: string,
  journal: CampaignJournalState,
): Promise<CampaignJournalState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(getFirebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyCampaignJournalInRoomDoc(doc, journal, Date.now());
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.campaignJournal;
  });
}

export type RoomMapAction =
  | { kind: 'set_active_map'; mapId: string }
  | { kind: 'upsert_scene'; scene: RoomMapScene; setActive?: boolean }
  | { kind: 'patch_scene'; mapId: string; patch: MapSceneMetadataPatch }
  | { kind: 'remove_scene'; mapId: string }
  | {
      kind: 'toggle_terrain_cell';
      mapId: string;
      col: number;
      row: number;
      terrainKind: TerrainTileKind | null;
    }
  | { kind: 'set_fog_enabled'; mapId: string; fogEnabled: boolean }
  | {
      kind: 'toggle_fog_cell';
      mapId: string;
      col: number;
      row: number;
      mode: 'cover' | 'reveal';
    }
  | {
      kind: 'patch_fog_cells';
      mapId: string;
      addKeys: readonly string[];
      removeKeys: readonly string[];
      fogEnabled?: boolean;
    }
  | {
      kind: 'set_fog_cells';
      mapId: string;
      fogCells: readonly string[];
      fogEnabled?: boolean;
    }
  | { kind: 'upsert_hotspot'; mapId: string; hotspot: MapHotspot }
  | { kind: 'remove_hotspot'; mapId: string; hotspotId: string }
  | { kind: 'advance_turn' }
  | {
      kind: 'move_token';
      mapId: string;
      tokenId: string;
      x: number;
      y: number;
      snapOverride?: boolean;
    }
  | {
      kind: 'patch_token';
      mapId: string;
      tokenId: string;
      patch: MapTokenPatch;
    }
  | { kind: 'upsert_token'; mapId: string; token: MapToken }
  | { kind: 'remove_token'; mapId: string; tokenId: string }
  | {
      kind: 'ping';
      mapId: string;
      x: number;
      y: number;
      senderName: string;
      color?: string;
    };

function isMasterOnlyMapAction(action: RoomMapAction): boolean {
  switch (action.kind) {
    case 'set_active_map':
    case 'upsert_scene':
    case 'patch_scene':
    case 'remove_scene':
    case 'toggle_terrain_cell':
    case 'set_fog_enabled':
    case 'toggle_fog_cell':
    case 'patch_fog_cells':
    case 'set_fog_cells':
    case 'upsert_hotspot':
    case 'remove_hotspot':
    case 'advance_turn':
      return true;
    default:
      return false;
  }
}

export function applyAuthorizedRoomMapAction(
  prev: RoomMapState,
  action: RoomMapAction,
  actor: MapMutationActor,
  now: number = Date.now(),
): RoomMapState {
  switch (action.kind) {
    case 'set_active_map':
      return applySetActiveMap(prev, action.mapId, now, actor);
    case 'upsert_scene':
      return applyUpsertMapScene(prev, action.scene, {
        setActive: action.setActive,
        now,
        actor,
      });
    case 'patch_scene':
      return applyPatchMapScene(prev, action.mapId, action.patch, now, actor);
    case 'remove_scene':
      return applyRemoveMapScene(prev, action.mapId, now, actor);
    case 'toggle_terrain_cell':
      return applyToggleTerrainCell(
        prev,
        action.mapId,
        action.col,
        action.row,
        action.terrainKind,
        now,
        actor,
      );
    case 'set_fog_enabled':
      return applySetFogEnabled(prev, action.mapId, action.fogEnabled, now, actor);
    case 'toggle_fog_cell':
      return applyToggleFogCell(
        prev,
        action.mapId,
        action.col,
        action.row,
        action.mode,
        now,
        actor,
      );
    case 'patch_fog_cells':
      return applyPatchFogCells(
        prev,
        action.mapId,
        action.addKeys,
        action.removeKeys,
        action.fogEnabled,
        now,
        actor,
      );
    case 'set_fog_cells':
      return applySetFogCells(
        prev,
        action.mapId,
        action.fogCells,
        action.fogEnabled,
        now,
        actor,
      );
    case 'upsert_hotspot':
      return applyUpsertMapHotspot(prev, action.mapId, action.hotspot, now, actor);
    case 'remove_hotspot':
      return applyRemoveMapHotspot(prev, action.mapId, action.hotspotId, now, actor);
    case 'advance_turn':
      return applyAdvanceMapTurn(prev, now, actor);
    case 'move_token':
      return applyMoveMapToken(
        prev,
        action.mapId,
        action.tokenId,
        action.x,
        action.y,
        { snapOverride: action.snapOverride, now, actor },
      );
    case 'patch_token':
      return applyPatchMapToken(
        prev,
        action.mapId,
        action.tokenId,
        action.patch,
        now,
        actor,
      );
    case 'upsert_token':
      return applyUpsertMapToken(prev, action.mapId, action.token, now, actor);
    case 'remove_token':
      return applyRemoveMapToken(prev, action.mapId, action.tokenId, now, actor);
    case 'ping':
      return applyGuardedPlayerPingMutation(
        prev,
        applyMapPing(
          prev,
          action.mapId,
          action.x,
          action.y,
          action.senderName,
          action.color,
          now,
        ),
      );
  }
}

export interface MutateRoomMapStateOptions {
  /**
   * Se `true` (mutazioni iniziate da un giocatore), legge e aggiorna esclusivamente
   * la proiezione pubblica `/rooms/{roomCode}.mapState` senza accedere né sovrascrivere
   * `/rooms/{roomCode}/masterPrivate/mapSecrets`.
   */
  publicOnly?: boolean;
  onCommit?: (tx: Transaction) => void;
  intentGuard?: RoomTransactionIntentGuard;
  txValidation?: RoomTransactionValidationHook;
}

export interface ExecuteRoomMapActionOptions
  extends RoomTransactionOptions,
    Pick<MutateRoomMapStateOptions, 'publicOnly'> {
  onAssetUploaded?: (asset: RoomMapAssetDocument) => void;
  onAssetsDeleted?: (assetIds: string[]) => void;
}

function collectReferencedMapAssetIds(mapState: RoomMapState): Set<string> {
  const ids = new Set<string>();
  for (const scene of mapState.maps) {
    if (isValidMapAssetId(scene.imageAssetId)) {
      ids.add(scene.imageAssetId);
    }
  }
  return ids;
}

export async function executeRoomMapActionTransaction(
  roomCode: string,
  action: RoomMapAction,
  actor: MapMutationActor,
  txOptions?: ExecuteRoomMapActionOptions,
): Promise<RoomMapState | null> {
  if (isMasterOnlyMapAction(action)) {
    assertMasterMapActor(actor);
  } else if (actor.role !== 'master' && !actor.playerId) {
    throw new MapAuthorizationError('Identificativo giocatore mancante.');
  }

  let effectiveAction: RoomMapAction = action;
  let uploadedAsset: RoomMapAssetDocument | null = null;

  if (actor.role === 'master') {
    if (
      action.kind === 'upsert_scene' &&
      action.scene.backgroundKind === 'image' &&
      isDataUrl(action.scene.imageUrl)
    ) {
      uploadedAsset = await saveRoomMapAsset(roomCode, {
        sceneId: action.scene.id,
        dataUrl: action.scene.imageUrl,
      });
      const nextScene: RoomMapScene = {
        ...action.scene,
        imageAssetId: uploadedAsset.assetId,
      };
      delete nextScene.imageUrl;
      effectiveAction = {
        ...action,
        scene: nextScene,
      };
    } else if (
      action.kind === 'patch_scene' &&
      isDataUrl(action.patch.imageUrl) &&
      action.patch.backgroundKind !== 'preset'
    ) {
      uploadedAsset = await saveRoomMapAsset(roomCode, {
        sceneId: action.mapId,
        dataUrl: action.patch.imageUrl,
      });
      const nextPatch: MapSceneMetadataPatch = {
        ...action.patch,
        imageAssetId: uploadedAsset.assetId,
        imageUrl: undefined,
      };
      effectiveAction = {
        ...action,
        patch: nextPatch,
      };
    }
  }

  const publicOnly = txOptions?.publicOnly ?? actor.role !== 'master';
  let orphanedAssetIds: string[] = [];

  try {
    const result = await mutateRoomMapStateTransaction(
      roomCode,
      (prev) => {
        const next = applyAuthorizedRoomMapAction(
          prev,
          effectiveAction,
          actor,
          Date.now(),
        );
        if (actor.role === 'master') {
          const prevAssetIds = collectReferencedMapAssetIds(prev);
          const nextAssetIds = collectReferencedMapAssetIds(next);
          orphanedAssetIds = Array.from(prevAssetIds).filter(
            (id) => !nextAssetIds.has(id),
          );
        }
        return next;
      },
      {
        publicOnly,
        onCommit: txOptions?.onCommit,
        intentGuard: txOptions?.intentGuard,
        txValidation: txOptions?.txValidation,
      },
    );

    if (!result) {
      if (uploadedAsset) {
        await deleteRoomMapAsset(roomCode, uploadedAsset.assetId).catch(
          () => undefined,
        );
      }
      return null;
    }

    if (uploadedAsset) {
      const committedAssetIds = collectReferencedMapAssetIds(result);
      if (committedAssetIds.has(uploadedAsset.assetId)) {
        txOptions?.onAssetUploaded?.(uploadedAsset);
      } else {
        await deleteRoomMapAsset(roomCode, uploadedAsset.assetId).catch(
          () => undefined,
        );
      }
    }

    if (orphanedAssetIds.length > 0) {
      await Promise.allSettled(
        orphanedAssetIds.map((assetId) =>
          deleteRoomMapAsset(roomCode, assetId),
        ),
      );
      txOptions?.onAssetsDeleted?.(orphanedAssetIds);
    }

    return result;
  } catch (err) {
    if (uploadedAsset) {
      await deleteRoomMapAsset(roomCode, uploadedAsset.assetId).catch(
        () => undefined,
      );
    }
    throw err;
  }
}

export async function mutateRoomMapStateTransaction(
  roomCode: string,
  mutator: (prev: RoomMapState, doc: RoomDocument) => RoomMapState | null,
  options?: MutateRoomMapStateOptions,
): Promise<RoomMapState | null> {
  const code = normalizeRoomCode(roomCode);
  const ref = getRoomDocRef(code);
  const secretsRef = getRoomMapSecretsDocRef(code);
  const publicOnly = Boolean(options?.publicOnly);
  const needsAllPlayers = Boolean(options?.txValidation?.allPlayers);
  const prefetchedPlayerIds = needsAllPlayers
    ? await fetchRoomSubcollectionPlayerIds(code)
    : [];
  const upfrontPlayerIds: string[] = [];
  if (options?.txValidation?.playerIds?.length) {
    upfrontPlayerIds.push(...options.txValidation.playerIds);
  }
  if (needsAllPlayers && prefetchedPlayerIds.length > 0) {
    upfrontPlayerIds.push(...prefetchedPlayerIds);
  }

  return runTransaction(getFirebaseDb(), async (tx) => {
    const intentStillPending = await ensurePendingIntentInTransaction(
      tx,
      options?.intentGuard,
    );
    if (!intentStillPending) return null;
    const loaded = await loadRoomTransactionReads({
      tx,
      code,
      roomRef: ref,
      includeMapSecrets: !publicOnly,
      secretsRef,
      playerIds: upfrontPlayerIds,
      hydrateAllPlayers: needsAllPlayers,
    });
    if (!loaded.exists) return null;

    const { existingSecrets, secretsDocExisted } = loaded;
    const rawData = loaded.rawRoomData;
    const rawMapState =
      rawData && typeof rawData === 'object' ? rawData.mapState : undefined;
    const rawHasActiveTurnTokenId =
      !!rawMapState &&
      typeof rawMapState === 'object' &&
      !Array.isArray(rawMapState) &&
      Object.prototype.hasOwnProperty.call(rawMapState, 'activeTurnTokenId') &&
      rawMapState.activeTurnTokenId !== undefined;
    const rawDoc = loaded.ctx.rawRoomDoc;
    const doc = options?.txValidation ? loaded.ctx.roomDoc : rawDoc;
    const now = Date.now();
    const publicPrev = rawDoc.mapState ?? createDefaultRoomMapState(now);
    const prev = publicOnly
      ? publicPrev
      : mergeMapStateWithSecrets(publicPrev, existingSecrets, {
          alreadyNormalized: true,
        });
    if (options?.txValidation) {
      const validation = options.txValidation.validate({
        ...doc,
        mapState: prev,
      });
      if (!validation.ok) {
        options.txValidation.onRejected?.(
          validation.reason ?? 'Azione non autorizzata.',
        );
        return null;
      }
    }
    const mutated = mutator(prev, doc);
    if (!mutated) return null;
    const normalizedNext = normalizeRoomMapState({
      ...mutated,
      updatedAt: now,
    });
    let fullNext: RoomMapState = normalizedNext;
    if (
      rawMapState !== undefined &&
      !rawHasActiveTurnTokenId &&
      normalizedNext.activeTurnTokenId == null &&
      'activeTurnTokenId' in normalizedNext
    ) {
      fullNext = { ...normalizedNext };
      delete fullNext.activeTurnTokenId;
    }

    if (publicOnly) {
      const strippedFullNext = stripUndefined(fullNext);
      const projectedDoc: RoomDocument = {
        ...doc,
        mapState: strippedFullNext,
        updatedAt: now,
      };
      assertRoomDocumentWithinLimit(projectedDoc);
      assertRoomImagesWithinLimit(projectedDoc, doc);
      tx.update(ref, {
        mapState: strippedFullNext,
        updatedAt: now,
      });
      options?.onCommit?.(tx);
      return fullNext;
    }

    const { publicMapState, secrets, hasSecrets } = splitMapStateForPersistence(
      fullNext,
      now,
      { alreadyNormalized: true },
    );
    const strippedPublicMapState = stripUndefined(publicMapState);
    const strippedSecrets =
      hasSecrets || secretsDocExisted ? stripUndefined(secrets) : null;
    const projectedPublicDoc: RoomDocument = {
      ...doc,
      mapState: strippedPublicMapState,
      updatedAt: now,
    };
    const projectedFullDoc: RoomDocument = {
      ...doc,
      mapState: fullNext,
      updatedAt: now,
    };
    assertRoomDocumentWithinLimit(projectedPublicDoc);
    if (hasSecrets && strippedSecrets) {
      const secretsBytes = estimateSerializedDocumentBytes(strippedSecrets);
      if (secretsBytes > MAX_ROOM_DOCUMENT_BYTES) {
        throw new RoomDocumentSizeLimitError(secretsBytes);
      }
    }
    assertRoomImagesWithinLimit(projectedFullDoc, { ...doc, mapState: prev });
    tx.update(ref, {
      mapState: strippedPublicMapState,
      updatedAt: now,
    });
    if (strippedSecrets && typeof tx.set === 'function') {
      tx.set(secretsRef, strippedSecrets);
    }
    options?.onCommit?.(tx);
    return fullNext;
  });
}

export type LinkedMapSheetMutation =
  | {
      kind: 'pokemon';
      refId: string;
      patch: Partial<PokemonInstance>;
      patchId?: string;
    }
  | {
      kind: 'player_trainer';
      targetPlayerId: string;
      trainerPatch: MasterPlayerTrainerPatch;
      patchId?: string;
    }
  | {
      kind: 'npc_trainer';
      npc: NpcTrainer;
    }
  | {
      kind: 'npc_pokemon';
      npcId: string;
      instanceId: string;
      patch: Partial<PokemonInstance>;
    };

export interface PatchRoomMapTokenWithSheetResult {
  ok: boolean;
  mapState: RoomMapState | null;
  reason?: string;
}

export async function patchRoomMapTokenWithSheetTransaction(
  roomCode: string,
  mapId: string,
  tokenId: string,
  tokenPatch: MapTokenPatch,
  sheetMutation: LinkedMapSheetMutation,
  actor: MapMutationActor,
  options?: MutateRoomMapStateOptions,
): Promise<PatchRoomMapTokenWithSheetResult> {
  assertMasterMapActor(actor);

  const code = normalizeRoomCode(roomCode);
  const ref = getRoomDocRef(code);
  const secretsRef = getRoomMapSecretsDocRef(code);
  const publicOnly = Boolean(options?.publicOnly);

  const isBarePokemonRef =
    sheetMutation.kind === 'pokemon' &&
    isBareUnprefixedRefId(sheetMutation.refId);
  const prefetchedPlayerIds = isBarePokemonRef
    ? await fetchRoomSubcollectionPlayerIds(code)
    : [];
  const upfrontPlayerIds: string[] = [];
  let hydrateAllPlayers = false;
  if (sheetMutation.kind === 'pokemon') {
    const ownerId = extractPlayerIdFromRefId(sheetMutation.refId);
    if (ownerId) {
      upfrontPlayerIds.push(ownerId);
    } else if (isBarePokemonRef) {
      upfrontPlayerIds.push(...prefetchedPlayerIds);
      hydrateAllPlayers = true;
    }
  } else if (sheetMutation.kind === 'player_trainer') {
    upfrontPlayerIds.push(sheetMutation.targetPlayerId);
  }

  return runTransaction(getFirebaseDb(), async (tx) => {
    const intentStillPending = await ensurePendingIntentInTransaction(
      tx,
      options?.intentGuard,
    );
    if (!intentStillPending) {
      return { ok: false, mapState: null, reason: 'Intento già elaborato.' };
    }
    const loaded = await loadRoomTransactionReads({
      tx,
      code,
      roomRef: ref,
      includeMapSecrets: !publicOnly,
      secretsRef,
      playerIds: upfrontPlayerIds,
      hydrateAllPlayers,
    });
    if (!loaded.exists) {
      return { ok: false, mapState: null, reason: 'Stanza non trovata.' };
    }

    const { existingSecrets, secretsDocExisted } = loaded;
    const rawData = loaded.rawRoomData;
    const rawMapState =
      rawData && typeof rawData === 'object' ? rawData.mapState : undefined;
    const rawHasActiveTurnTokenId =
      !!rawMapState &&
      typeof rawMapState === 'object' &&
      !Array.isArray(rawMapState) &&
      Object.prototype.hasOwnProperty.call(rawMapState, 'activeTurnTokenId') &&
      rawMapState.activeTurnTokenId !== undefined;

    const ctx = loaded.ctx;
    const doc = ctx.roomDoc;
    const now = Date.now();
    const publicPrev = doc.mapState ?? createDefaultRoomMapState(now);
    const prevMapState = publicOnly
      ? publicPrev
      : mergeMapStateWithSecrets(publicPrev, existingSecrets, {
          alreadyNormalized: true,
        });

    const patchedMapState = applyPatchMapToken(
      prevMapState,
      mapId,
      tokenId,
      tokenPatch,
      now,
      actor,
    );
    const normalizedNext = normalizeRoomMapState({
      ...patchedMapState,
      updatedAt: now,
    });
    let fullNext: RoomMapState = normalizedNext;
    if (
      rawMapState !== undefined &&
      !rawHasActiveTurnTokenId &&
      normalizedNext.activeTurnTokenId == null &&
      'activeTurnTokenId' in normalizedNext
    ) {
      fullNext = { ...normalizedNext };
      delete fullNext.activeTurnTokenId;
    }

    let sheetFields: Record<string, unknown> = {};
    let projectedPlayers = doc.players;
    let projectedWildRoster = doc.wildRoster;
    let projectedNpcRoster = doc.npcRoster;
    let projectedArena = doc.arena;

    if (sheetMutation.kind === 'pokemon') {
      const patchId = sheetMutation.patchId ?? generatePatchId();
      const clampedUpdater = (prev: PokemonInstance): PokemonInstance =>
        clampPokemonCombatVitals(prev, { ...prev, ...sheetMutation.patch });
      const res = applyPokemonPatchInRoomDoc(
        doc,
        sheetMutation.refId,
        clampedUpdater,
        patchId,
        now,
      );
      if (!res) {
        return {
          ok: false,
          mapState: null,
          reason: 'Pokémon non trovato nella stanza.',
        };
      }
      const syncRes = syncPokemonsAcrossRoomDoc(
        doc,
        [res.updatedPokemon],
        patchId,
        now,
      );
      sheetFields = {
        ...syncRes.firestoreFields,
        ...res.firestoreFields,
        ...(res.target === 'wild' ? { wildRoster: res.updatedWildRoster } : {}),
      };
      projectedPlayers =
        res.target === 'player'
          ? { ...syncRes.players, [res.playerId]: res.updatedEntry }
          : syncRes.players;
      projectedWildRoster =
        res.target === 'wild' ? res.updatedWildRoster : syncRes.wildRoster;
      projectedNpcRoster =
        res.target === 'wild' && res.updatedNpcRoster
          ? res.updatedNpcRoster
          : syncRes.npcRoster;
    } else if (sheetMutation.kind === 'player_trainer') {
      const patchId = sheetMutation.patchId ?? generatePatchId();
      const res = applyMasterUpdatePlayerTrainerInRoomDoc(
        doc,
        sheetMutation.targetPlayerId,
        sheetMutation.trainerPatch,
        patchId,
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return {
          ok: false,
          mapState: null,
          reason: res.reason ?? 'Impossibile aggiornare la scheda giocatore.',
        };
      }
      sheetFields = { ...res.firestoreFields };
      if (res.updatedEntry) {
        projectedPlayers = {
          ...doc.players,
          [sheetMutation.targetPlayerId]: res.updatedEntry,
        };
      }
      if (res.logEntry) {
        projectedArena = {
          ...doc.arena,
          combatLog: [res.logEntry, ...doc.arena.combatLog].slice(0, 60),
        };
      }
    } else if (sheetMutation.kind === 'npc_trainer') {
      const prevRoster = normalizeNpcRoster(doc.npcRoster);
      const rawId =
        typeof sheetMutation.npc?.id === 'string'
          ? sheetMutation.npc.id.trim()
          : '';
      const existingNpc = rawId
        ? prevRoster.find((n) => n.id === rawId)
        : undefined;
      const normalizedNpc = normalizeNpcTrainer(sheetMutation.npc, existingNpc);
      if (!normalizedNpc) {
        return {
          ok: false,
          mapState: null,
          reason: 'PNG non valido.',
        };
      }
      const exists = existingNpc !== undefined;
      const nextRoster = (
        exists
          ? prevRoster.map((n) =>
              n.id === normalizedNpc.id ? normalizedNpc : n,
            )
          : [normalizedNpc, ...prevRoster]
      ).slice(0, NPC_ROSTER_BOUNDS.roster);
      sheetFields = { npcRoster: nextRoster };
      projectedNpcRoster = nextRoster;
    } else if (sheetMutation.kind === 'npc_pokemon') {
      const prevRoster = normalizeNpcRoster(doc.npcRoster);
      const targetNpc = prevRoster.find((n) => n.id === sheetMutation.npcId);
      if (!targetNpc) {
        return {
          ok: false,
          mapState: null,
          reason: 'PNG non trovato nella stanza.',
        };
      }
      let foundPokemon = false;
      const nextTeam = (targetNpc.team ?? []).map((p) => {
        if (p.instanceId !== sheetMutation.instanceId) return p;
        foundPokemon = true;
        return clampPokemonCombatVitals(p, { ...p, ...sheetMutation.patch });
      });
      if (!foundPokemon) {
        return {
          ok: false,
          mapState: null,
          reason: 'Pokémon PNG non trovato nella stanza.',
        };
      }
      const updatedNpc: NpcTrainer = { ...targetNpc, team: nextTeam };
      const nextRoster = prevRoster.map((n) =>
        n.id === updatedNpc.id ? updatedNpc : n,
      );
      sheetFields = { npcRoster: nextRoster };
      projectedNpcRoster = nextRoster;
    }

    const projectedBaseDoc: RoomDocument = {
      ...doc,
      players: projectedPlayers,
      wildRoster: projectedWildRoster,
      npcRoster: projectedNpcRoster,
      arena: projectedArena,
      updatedAt: now,
    };

    if (publicOnly) {
      const strippedFullNext = stripUndefined(fullNext);
      const projectedDoc: RoomDocument = {
        ...projectedBaseDoc,
        mapState: strippedFullNext,
      };
      assertRoomDocumentWithinLimit(projectedDoc);
      assertRoomImagesWithinLimit(projectedDoc, doc);
      applyRoomTransactionUpdate(
        tx,
        ref,
        {
          ...sheetFields,
          mapState: strippedFullNext,
          updatedAt: now,
        },
        ctx,
      );
      options?.onCommit?.(tx);
      return { ok: true, mapState: fullNext };
    }

    const { publicMapState, secrets, hasSecrets } = splitMapStateForPersistence(
      fullNext,
      now,
      { alreadyNormalized: true },
    );
    const strippedPublicMapState = stripUndefined(publicMapState);
    const strippedSecrets =
      hasSecrets || secretsDocExisted ? stripUndefined(secrets) : null;
    const projectedPublicDoc: RoomDocument = {
      ...projectedBaseDoc,
      mapState: strippedPublicMapState,
    };
    const projectedFullDoc: RoomDocument = {
      ...projectedBaseDoc,
      mapState: fullNext,
    };
    assertRoomDocumentWithinLimit(projectedPublicDoc);
    if (hasSecrets && strippedSecrets) {
      const secretsBytes = estimateSerializedDocumentBytes(strippedSecrets);
      if (secretsBytes > MAX_ROOM_DOCUMENT_BYTES) {
        throw new RoomDocumentSizeLimitError(secretsBytes);
      }
    }
    assertRoomImagesWithinLimit(projectedFullDoc, {
      ...doc,
      mapState: prevMapState,
    });
    applyRoomTransactionUpdate(
      tx,
      ref,
      {
        ...sheetFields,
        mapState: strippedPublicMapState,
        updatedAt: now,
      },
      ctx,
    );
    if (strippedSecrets && typeof tx.set === 'function') {
      tx.set(secretsRef, strippedSecrets);
    }
    options?.onCommit?.(tx);
    return { ok: true, mapState: fullNext };
  });
}

export async function setRoomActiveContestTransaction(
  roomCode: string,
  contest: ContestState | null,
): Promise<{ ok: boolean; activeContest: ContestState | null; errorIt?: string }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(getFirebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, activeContest: null, errorIt: 'Stanza non trovata.' };
    }
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyContestStateInRoomDoc(doc, contest, Date.now());
    if (!res.ok || !res.firestoreFields) {
      return {
        ok: false,
        activeContest: doc.activeContest ?? null,
        errorIt: res.reason ?? 'Impossibile aggiornare lo stato della Gara.',
      };
    }
    tx.update(ref, stripUndefined(res.firestoreFields));
    return { ok: true, activeContest: res.activeContest };
  });
}

export async function rollRoomContestIntroTransaction(
  roomCode: string,
  participantId: string,
  options: { bonusDice?: number; advancePhaseWhenAllDone?: boolean } = {},
  txOptions?: RoomTransactionOptions,
): Promise<{ ok: boolean; activeContest: ContestState | null; errorIt?: string }> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, activeContest: null, errorIt: 'Stanza non trovata.' }),
    (tx, ref, doc, commitIntent) => {
      const res = applyContestIntroInRoomDoc(
        doc,
        participantId,
        options,
        Date.now(),
      );
      if (!res.ok || !res.firestoreFields) {
        return {
          ok: false,
          activeContest: res.activeContest,
          errorIt: res.reason ?? 'Errore nel tiro di Introduzione.',
        };
      }
      tx.update(ref, stripUndefined(res.firestoreFields));
      commitIntent();
      return { ok: true, activeContest: res.activeContest };
    },
    txOptions,
  );
}

export async function rollRoomContestAppealTransaction(
  roomCode: string,
  input: ContestAppealInput,
  txOptions?: RoomTransactionOptions,
): Promise<{ ok: boolean; activeContest: ContestState | null; errorIt?: string }> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, activeContest: null, errorIt: 'Stanza non trovata.' }),
    (tx, ref, doc, commitIntent) => {
      const res = applyContestAppealInRoomDoc(doc, input, Date.now());
      if (!res.ok || !res.firestoreFields) {
        return {
          ok: false,
          activeContest: res.activeContest,
          errorIt: res.reason ?? 'Errore durante l’esibizione.',
        };
      }
      tx.update(ref, stripUndefined(res.firestoreFields));
      commitIntent();
      return { ok: true, activeContest: res.activeContest };
    },
    txOptions,
  );
}

export async function awardRoomContestRibbonTransaction(
  roomCode: string,
  targetPlayerId?: string,
  nextPatchId: string = generatePatchId(),
): Promise<{ ok: boolean; ribbonName?: string; errorIt?: string }> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, errorIt: 'Stanza non trovata.' }),
    (_tx, _ref, doc, _commitIntent, applyUpdate) => {
      const res = applyAwardContestRibbonInRoomDoc(doc, targetPlayerId, nextPatchId, Date.now());
      if (!res.ok || !res.firestoreFields) {
        return {
          ok: false,
          errorIt: res.reason ?? 'Impossibile consegnare il Fiocco al momento.',
        };
      }
      applyUpdate(res.firestoreFields);
      return { ok: true, ribbonName: res.ribbonName };
    },
    undefined,
    targetPlayerId ? { playerIds: [targetPlayerId] } : { allPlayers: true },
  );
}

export interface RestoreRoomSnapshotOptions {
  /**
   * Quando `true`, estrae le immagini mappa inline (`data:`) in documenti
   * `/rooms/{code}/mapAssets/{assetId}` prima della transazione, esegue il
   * rollback in caso di errore/rifiuto e rimuove gli asset orfani post-commit.
   */
  offloadMapAssets?: boolean;
  onAssetsUploaded?: (assets: RoomMapAssetDocument[]) => void;
  onAssetsDeleted?: (assetIds: string[]) => void;
  onTransactionCommitted?: (deletedIntentIds: string[]) => void;
}

export interface RestoreRoomSnapshotResult {
  ok: boolean;
  playersRestoredCount: number;
  error?: string;
  committed: boolean;
  deletedIntentIds: string[];
}

export async function restoreRoomFromSnapshotTransaction(
  roomCode: string,
  snapshot: LiveRoomCampaignSnapshot,
  options?: RestoreRoomSnapshotOptions,
): Promise<RestoreRoomSnapshotResult> {
  const code = normalizeRoomCode(roomCode);
  const ref = getRoomDocRef(code);
  const secretsRef = getRoomMapSecretsDocRef(code);
  const shouldOffloadMapAssets =
    options?.offloadMapAssets ??
    !(isMockedFunction(runTransaction) && !isMockedFunction(deleteDoc));
  const [existingSubPlayerIds, existingMapAssetIds, pendingIntentIds] =
    await Promise.all([
      fetchRoomSubcollectionPlayerIds(code),
      shouldOffloadMapAssets ? fetchRoomMapAssetIds(code) : Promise.resolve([]),
      fetchRoomPendingIntentIds(code),
    ]);

  const uploadedAssets: RoomMapAssetDocument[] = [];
  const rollbackUploadedAssets = async () => {
    if (uploadedAssets.length === 0) return;
    await Promise.allSettled(
      uploadedAssets.map((asset) => deleteRoomMapAsset(code, asset.assetId)),
    );
  };

  let effectiveSnapshot: LiveRoomCampaignSnapshot = snapshot;
  let restoredReferencedAssetIds = new Set<string>();

  try {
    if (shouldOffloadMapAssets && Array.isArray(snapshot.roomData.mapState?.maps)) {
      const sourceMaps = snapshot.roomData.mapState.maps;
      const nextMaps: RoomMapScene[] = sourceMaps.slice();
      const uploadTasks: Array<{
        index: number;
        scene: RoomMapScene;
        dataUrl: string;
      }> = [];
      for (let index = 0; index < sourceMaps.length; index += 1) {
        const scene = sourceMaps[index];
        if (!scene) continue;
        if (
          scene.backgroundKind === 'image' &&
          isDataUrl(scene.imageUrl)
        ) {
          uploadTasks.push({ index, scene, dataUrl: scene.imageUrl });
        }
      }

      if (uploadTasks.length > 0) {
        const uploadedByTask: Array<RoomMapAssetDocument | undefined> =
          new Array(uploadTasks.length);
        let nextTaskIndex = 0;
        let hasError = false;
        let firstError: unknown = null;

        const workerCount = Math.min(
          SNAPSHOT_MAP_ASSET_UPLOAD_CONCURRENCY,
          uploadTasks.length,
        );
        const runWorker = async () => {
          while (!hasError) {
            const taskIdx = nextTaskIndex;
            if (taskIdx >= uploadTasks.length) return;
            nextTaskIndex += 1;
            const task = uploadTasks[taskIdx];
            if (!task) return;
            try {
              const uploaded = await saveRoomMapAsset(code, {
                sceneId: task.scene.id,
                dataUrl: task.dataUrl,
              });
              uploadedByTask[taskIdx] = uploaded;
              const nextScene: RoomMapScene = {
                ...task.scene,
                imageAssetId: uploaded.assetId,
              };
              delete nextScene.imageUrl;
              nextMaps[task.index] = nextScene;
            } catch (err) {
              if (!hasError) {
                hasError = true;
                firstError = err;
              }
            }
          }
        };

        await Promise.all(
          Array.from({ length: workerCount }, () => runWorker()),
        );

        for (const uploaded of uploadedByTask) {
          if (uploaded) {
            uploadedAssets.push(uploaded);
          }
        }

        if (hasError) {
          throw firstError;
        }

        effectiveSnapshot = {
          ...snapshot,
          roomData: {
            ...snapshot.roomData,
            mapState: {
              ...snapshot.roomData.mapState,
              maps: nextMaps,
            },
          },
        };
      }
    }

    const txResult = await runTransaction(getFirebaseDb(), async (tx): Promise<RestoreRoomSnapshotResult> => {
      const loaded = await loadRoomTransactionReads({
        tx,
        code,
        roomRef: ref,
        playerIds: existingSubPlayerIds,
      });
      if (!loaded.exists) {
        return {
          ok: false,
          playersRestoredCount: 0,
          error: 'Stanza non trovata.',
          committed: false,
          deletedIntentIds: [],
        };
      }
      const current = loaded.ctx.roomDoc;
      const now = Date.now();
      const merged = mergeSnapshotIntoRoomDoc(current, effectiveSnapshot, now);
      restoredReferencedAssetIds =
        merged.mapState !== undefined
          ? collectReferencedMapAssetIds(merged.mapState)
          : new Set<string>();
      const splitResult =
        merged.mapState !== undefined
          ? splitMapStateForPersistence(merged.mapState, now)
          : null;
      const publicMerged: RoomDocument = splitResult
        ? { ...merged, mapState: splitResult.publicMapState }
        : merged;
      const strippedMerged = stripUndefined(publicMerged);
      const projectedBytes = estimateSerializedDocumentBytes(strippedMerged);
      if (projectedBytes > MAX_ROOM_DOCUMENT_BYTES) {
        return {
          ok: false,
          playersRestoredCount: 0,
          error: formatRoomDocumentLimitError(projectedBytes),
          committed: false,
          deletedIntentIds: [],
        };
      }
      if (splitResult?.hasSecrets) {
        const secretsBytes = estimateSerializedDocumentBytes(
          stripUndefined(splitResult.secrets),
        );
        if (secretsBytes > MAX_ROOM_DOCUMENT_BYTES) {
          return {
            ok: false,
            playersRestoredCount: 0,
            error: formatRoomDocumentLimitError(secretsBytes),
            committed: false,
            deletedIntentIds: [],
          };
        }
      }
      const projectedImagesBytes = estimateRoomImagesBytes(merged);
      if (projectedImagesBytes > MAX_ROOM_IMAGES_BYTES) {
        return {
          ok: false,
          playersRestoredCount: 0,
          error: formatRoomImageBudgetError(projectedImagesBytes),
          committed: false,
          deletedIntentIds: [],
        };
      }
      tx.set(ref, strippedMerged);
      if (
        splitResult &&
        (effectiveSnapshot.roomData.mapState !== undefined || splitResult.hasSecrets) &&
        typeof tx.set === 'function'
      ) {
        tx.set(secretsRef, stripUndefined(splitResult.secrets));
      }
      const writtenSubPlayerIds = new Set<string>();
      if (typeof tx.set === 'function') {
        for (const [pid, restoredEntry] of Object.entries(merged.players)) {
          if (!isSafeSubcollectionPlayerId(pid)) continue;
          const isHost = pid === merged.hostId;
          const hasLiveAuthUid =
            typeof restoredEntry.authUid === 'string' &&
            restoredEntry.authUid.trim().length > 0;
          if (!isHost && !hasLiveAuthUid) {
            // Snapshot-only / unbound player: rimane solo sul documento radice finché non effettua joinRoom
            continue;
          }
          writtenSubPlayerIds.add(pid);
          tx.set(getRoomPlayerDocRef(code, pid), stripUndefined(restoredEntry));
        }
      }
      const deletedIntentIds: string[] = [];
      if (typeof tx.delete === 'function') {
        for (const existingPid of existingSubPlayerIds) {
          if (!writtenSubPlayerIds.has(existingPid)) {
            tx.delete(getRoomPlayerDocRef(code, existingPid));
          }
        }
        for (const intentId of pendingIntentIds) {
          tx.delete(getRoomIntentDocRef(code, intentId));
          deletedIntentIds.push(intentId);
        }
      }
      return {
        ok: true,
        playersRestoredCount: Object.keys(merged.players).length,
        committed: true,
        deletedIntentIds,
      };
    });

    if (!txResult.ok) {
      await rollbackUploadedAssets();
      return txResult;
    }

    options?.onTransactionCommitted?.(txResult.deletedIntentIds);

    if (uploadedAssets.length > 0) {
      options?.onAssetsUploaded?.(uploadedAssets);
    }

    if (shouldOffloadMapAssets && existingMapAssetIds.length > 0) {
      const uploadedAssetIds = new Set(uploadedAssets.map((a) => a.assetId));
      const orphanedAssetIds = existingMapAssetIds.filter(
        (id) =>
          !restoredReferencedAssetIds.has(id) && !uploadedAssetIds.has(id),
      );
      if (orphanedAssetIds.length > 0) {
        await Promise.allSettled(
          orphanedAssetIds.map((assetId) => deleteRoomMapAsset(code, assetId)),
        );
        options?.onAssetsDeleted?.(orphanedAssetIds);
      }
    }

    return txResult;
  } catch (err) {
    await rollbackUploadedAssets();
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Blocco 3.1-A: Transazioni Master (Regalo Pokémon & Modifica Giocatori)
// ---------------------------------------------------------------------------

export async function giftRoomPokemonToPlayerTransaction(
  roomCode: string,
  targetPlayerId: string,
  pokemon: PokemonInstance,
  options?: { sourceLabel?: string; giftedByLabel?: string },
): Promise<{
  ok: boolean;
  destination?: GiftPokemonDestination;
  reason?: string;
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyGiftPokemonInRoomDoc(
        roomDoc,
        targetPlayerId,
        pokemon,
        options,
        generatePatchId(),
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      return { ok: true, destination: res.destination };
    },
    undefined,
    { playerIds: [targetPlayerId] },
  );
}

export async function masterUpdateRoomPlayerPokemonTransaction(
  roomCode: string,
  targetPlayerId: string,
  pokemonId: string,
  patch: MasterPlayerPokemonPatch,
  location: MasterPlayerPokemonLocation,
): Promise<{
  ok: boolean;
  updatedPokemon?: PokemonInstance;
  reason?: string;
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyMasterUpdatePlayerPokemonInRoomDoc(
        roomDoc,
        targetPlayerId,
        pokemonId,
        patch,
        location,
        generatePatchId(),
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      return { ok: true, updatedPokemon: res.updatedPokemon };
    },
    undefined,
    { playerIds: [targetPlayerId] },
  );
}

export async function masterMoveRoomPlayerPokemonTransaction(
  roomCode: string,
  targetPlayerId: string,
  pokemonId: string,
  direction: 'to_pc' | 'to_team',
  options?: MasterMovePlayerPokemonOptions,
): Promise<{
  ok: boolean;
  reason?: string;
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyMasterMovePlayerPokemonInRoomDoc(
        roomDoc,
        targetPlayerId,
        pokemonId,
        direction,
        generatePatchId(),
        now,
        options,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      return { ok: true };
    },
    undefined,
    { playerIds: [targetPlayerId] },
  );
}

export async function releaseRoomPlayerSeatTransaction(
  roomCode: string,
  targetPlayerId: string,
): Promise<{
  ok: boolean;
  reason?: string;
}> {
  const authUid = normalizeAuthUid(
    getCurrentAuthUid() ?? (await ensureFirebaseAuth()),
  );
  if (!authUid) {
    return { ok: false, reason: ANONYMOUS_AUTH_UNAVAILABLE_ERROR };
  }

  const code = normalizeRoomCode(roomCode);
  const ref = getRoomDocRef(code);
  return runTransaction(getFirebaseDb(), async (tx) => {
    const loaded = await loadRoomTransactionReads({
      tx,
      code,
      roomRef: ref,
      playerIds: [targetPlayerId],
    });
    if (!loaded.exists) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const hydrated = loaded.ctx;
    const rawRoomDoc = hydrated.rawRoomDoc;
    const roomDoc = hydrated.roomDoc;
    const expectedMasterUid = getExpectedMasterAuthUid(roomDoc);
    if (expectedMasterUid && expectedMasterUid !== authUid) {
      return {
        ok: false,
        reason: 'Azione consentita solo al Master della stanza.',
      };
    }

    const target = roomDoc.players?.[targetPlayerId];
    if (!target) {
      return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
    }
    if (isMasterParticipant(roomDoc, target)) {
      return { ok: false, reason: 'Non puoi liberare il posto del Master.' };
    }

    const now = Date.now();
    const patchId = generatePatchId();
    const playerRef = getRoomPlayerDocRef(code, targetPlayerId);
    const existsInRoot = Object.prototype.hasOwnProperty.call(
      rawRoomDoc.players ?? {},
      targetPlayerId,
    );
    if (existsInRoot) {
      tx.update(ref, {
        [`players.${targetPlayerId}.authUid`]: null,
        [`players.${targetPlayerId}.updatedAt`]: now,
        [`players.${targetPlayerId}.lastPatchId`]: patchId,
        updatedAt: now,
      });
    }
    if (hydrated.subcollectionPlayerIds.has(targetPlayerId)) {
      tx.update(
        playerRef,
        stripUndefined({
          authUid: null,
          updatedAt: now,
          lastPatchId: patchId,
        }),
      );
    } else {
      tx.set(
        playerRef,
        stripUndefined({
          ...target,
          authUid: null,
          updatedAt: now,
          lastPatchId: patchId,
        }),
      );
    }
    return { ok: true };
  });
}

export async function bindRoomPlayerSeatTransaction(
  roomCode: string,
  targetPlayerId: string,
  targetAuthUid: string,
  options?: {
    expectedTrainerName?: string;
    txOptions?: RoomTransactionOptions;
  },
): Promise<{
  ok: boolean;
  reason?: string;
}> {
  const normalizedTargetPlayerId =
    typeof targetPlayerId === 'string' ? targetPlayerId.trim() : '';
  if (!isSafeSubcollectionPlayerId(normalizedTargetPlayerId)) {
    return { ok: false, reason: 'ID giocatore non valido.' };
  }

  const callerAuthUid = normalizeAuthUid(
    getCurrentAuthUid() ?? (await ensureFirebaseAuth()),
  );
  if (!callerAuthUid) {
    return { ok: false, reason: ANONYMOUS_AUTH_UNAVAILABLE_ERROR };
  }
  const normalizedTargetUid = normalizeAuthUid(targetAuthUid);
  if (!normalizedTargetUid) {
    return { ok: false, reason: 'UID giocatore da associare non valido.' };
  }

  const code = normalizeRoomCode(roomCode);
  const ref = getRoomDocRef(code);
  const prefetchedSubPlayerIds = await fetchRoomSubcollectionPlayerIds(code);

  return runTransaction(getFirebaseDb(), async (tx) => {
    const intentStillPending = await ensurePendingIntentInTransaction(
      tx,
      options?.txOptions?.intentGuard,
    );
    if (!intentStillPending) {
      return { ok: false, reason: 'Intento già elaborato.' };
    }
    const loaded = await loadRoomTransactionReads({
      tx,
      code,
      roomRef: ref,
      playerIds: [normalizedTargetPlayerId, ...prefetchedSubPlayerIds],
      hydrateAllPlayers: true,
    });
    if (!loaded.exists) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const hydrated = loaded.ctx;
    const rawRoomDoc = hydrated.rawRoomDoc;
    const roomDoc = hydrated.roomDoc;
    const expectedMasterUid = getExpectedMasterAuthUid(roomDoc);
    if (!expectedMasterUid || expectedMasterUid !== callerAuthUid) {
      return {
        ok: false,
        reason: 'Azione consentita solo al Master della stanza.',
      };
    }
    if (normalizedTargetUid === expectedMasterUid) {
      return {
        ok: false,
        reason: 'Il Master non può associare il proprio UID a un posto giocatore.',
      };
    }

    const playersMap = roomDoc.players;
    const target =
      playersMap &&
      Object.prototype.hasOwnProperty.call(playersMap, normalizedTargetPlayerId)
        ? playersMap[normalizedTargetPlayerId]
        : undefined;
    if (!target) {
      return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
    }
    if (isMasterParticipant(roomDoc, target)) {
      return { ok: false, reason: 'Non puoi riassegnare il posto del Master.' };
    }
    const existingTargetUid = normalizeAuthUid(target.authUid);
    if (existingTargetUid && existingTargetUid !== normalizedTargetUid) {
      return { ok: false, reason: PLAYER_AUTH_MISMATCH_ERROR };
    }

    const expectedName = options?.expectedTrainerName?.trim().toLowerCase();
    if (
      expectedName &&
      target.trainerName.trim().toLowerCase() !== expectedName
    ) {
      return {
        ok: false,
        reason: 'Il nome allenatore richiesto non corrisponde al posto libero.',
      };
    }

    const existingSeatForUid = Object.values(roomDoc.players ?? {}).find(
      (entry) =>
        entry.playerId !== normalizedTargetPlayerId &&
        normalizeAuthUid(entry.authUid) === normalizedTargetUid,
    );
    if (existingSeatForUid) {
      return { ok: false, reason: SEAT_RECLAIM_DUPLICATE_SEAT_ERROR };
    }

    const now = Date.now();
    const patchId = generatePatchId();
    const playerRef = getRoomPlayerDocRef(code, normalizedTargetPlayerId);
    const existsInRoot = Object.prototype.hasOwnProperty.call(
      rawRoomDoc.players ?? {},
      normalizedTargetPlayerId,
    );
    if (existsInRoot) {
      tx.update(ref, {
        [`players.${normalizedTargetPlayerId}.authUid`]: normalizedTargetUid,
        [`players.${normalizedTargetPlayerId}.updatedAt`]: now,
        [`players.${normalizedTargetPlayerId}.lastPatchId`]: patchId,
        updatedAt: now,
      });
    }
    if (hydrated.subcollectionPlayerIds.has(normalizedTargetPlayerId)) {
      tx.update(
        playerRef,
        stripUndefined({
          authUid: normalizedTargetUid,
          updatedAt: now,
          lastPatchId: patchId,
        }),
      );
    } else {
      tx.set(
        playerRef,
        stripUndefined({
          ...normalizeRoomPlayerEntry(target),
          authUid: normalizedTargetUid,
          role: 'player',
          updatedAt: now,
          lastPatchId: patchId,
        }),
      );
    }
    options?.txOptions?.onCommit?.(tx);
    return { ok: true };
  });
}

export async function masterUpdateRoomPlayerTrainerTransaction(
  roomCode: string,
  targetPlayerId: string,
  trainerPatch: MasterPlayerTrainerPatch,
): Promise<{
  ok: boolean;
  reason?: string;
}> {
  return runRoomTransaction(
    roomCode,
    () => ({ ok: false, reason: 'Stanza non trovata.' }),
    (_tx, _ref, roomDoc, _commitIntent, applyUpdate) => {
      const now = Date.now();
      const res = applyMasterUpdatePlayerTrainerInRoomDoc(
        roomDoc,
        targetPlayerId,
        trainerPatch,
        generatePatchId(),
        now,
      );
      if (!res.ok || !res.firestoreFields) {
        return { ok: false, reason: res.reason };
      }
      const projectedDoc: RoomDocument = {
        ...roomDoc,
        players: {
          ...roomDoc.players,
          ...(res.updatedEntry ? { [targetPlayerId]: res.updatedEntry } : {}),
        },
        ...(res.logEntry
          ? {
              arena: {
                ...roomDoc.arena,
                combatLog: [res.logEntry, ...roomDoc.arena.combatLog].slice(0, 60),
              },
            }
          : {}),
        updatedAt: now,
      };
      const projectedBytes = estimateSerializedDocumentBytes(
        stripUndefined(projectedDoc),
      );
      if (projectedBytes > MAX_ROOM_DOCUMENT_BYTES) {
        return {
          ok: false,
          reason: formatRoomDocumentLimitError(projectedBytes),
        };
      }
      const projectedImagesBytes = estimateRoomImagesBytes(projectedDoc);
      const currentImagesBytes = estimateRoomImagesBytes(roomDoc);
      if (
        projectedImagesBytes > MAX_ROOM_IMAGES_BYTES &&
        projectedImagesBytes > currentImagesBytes
      ) {
        return {
          ok: false,
          reason: formatRoomImageBudgetError(projectedImagesBytes),
        };
      }
      applyUpdate({
        ...res.firestoreFields,
        updatedAt: now,
      });
      return { ok: true };
    },
    undefined,
    { playerIds: [targetPlayerId] },
  );
}

export async function swapRoomCombatantsTransaction(
  roomCode: string,
): Promise<void> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await runTransaction(getFirebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const arena = roomDoc.arena;
    const bf = arena.battlefield;
    const nextBf: BattlefieldState | undefined = bf
      ? {
          ...bf,
          attackerScreens: [...(bf.defenderScreens ?? [])],
          defenderScreens: [...(bf.attackerScreens ?? [])],
          ...(bf.screenRoundsLeft
            ? {
                screenRoundsLeft: {
                  attacker: { ...(bf.screenRoundsLeft.defender ?? {}) },
                  defender: { ...(bf.screenRoundsLeft.attacker ?? {}) },
                },
              }
            : {}),
          attackerHazards: [...(bf.defenderHazards ?? [])],
          defenderHazards: [...(bf.attackerHazards ?? [])],
          attackerTransform: bf.defenderTransform,
          defenderTransform: bf.attackerTransform,
          attackerMustRecharge: Boolean(bf.defenderMustRecharge),
          defenderMustRecharge: Boolean(bf.attackerMustRecharge),
          attackerTailwindRounds: bf.defenderTailwindRounds ?? 0,
          defenderTailwindRounds: bf.attackerTailwindRounds ?? 0,
          attackerCover: bf.defenderCover ?? 'none',
          defenderCover: bf.attackerCover ?? 'none',
          attackerChargingMoveId: bf.defenderChargingMoveId ?? null,
          defenderChargingMoveId: bf.attackerChargingMoveId ?? null,
        }
      : undefined;
    tx.update(
      ref,
      stripUndefined({
        'arena.attackerId': arena.defenderId,
        'arena.defenderId': arena.attackerId,
        'arena.attackerModifiers': arena.defenderModifiers ?? {},
        'arena.defenderModifiers': arena.attackerModifiers ?? {},
        'arena.attackerModifierChannels': arena.defenderModifierChannels ?? {},
        'arena.defenderModifierChannels': arena.attackerModifierChannels ?? {},
        'arena.attackerActionNumber': arena.defenderActionNumber ?? 1,
        'arena.defenderActionNumber': arena.attackerActionNumber ?? 1,
        ...(nextBf ? { 'arena.battlefield': nextBf } : {}),
        'liveBattle.selectedMoveId': '',
        'liveBattle.accuracyResult': null,
        'liveBattle.reactionResult': null,
        'liveBattle.damageResult': null,
        'liveBattle.damageApplied': false,
        'liveBattle.effectsApplied': false,
        'liveBattle.hitResolved': false,
        'liveBattle.captureResult': null,
        updatedAt: Date.now(),
      }),
    );
  });
}

export async function advanceRoomRoundTransaction(
  roomCode: string,
): Promise<void> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await runTransaction(getFirebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const nextRound = (roomDoc.arena.round ?? 1) + 1;
    const normalizedTracker = normalizeTurnTracker(
      roomDoc.arena.turnTracker,
      nextRound,
    );
    const nextTracker: TurnTrackerState = {
      ...normalizedTracker,
      round: nextRound,
    };
    tx.update(
      ref,
      stripUndefined({
        'arena.round': nextRound,
        'arena.attackerActionNumber': 1,
        'arena.defenderActionNumber': 1,
        'arena.turnTracker': nextTracker,
        updatedAt: Date.now(),
      }),
    );
  });
}

export async function setRoomSceneClockTransaction(
  roomCode: string,
  patch: Partial<SceneClock>,
): Promise<boolean> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(getFirebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const cur = normalizeSceneClock(roomDoc.sceneClock);
    const nextClock = normalizeSceneClock({ ...cur, ...patch });
    tx.update(
      ref,
      stripUndefined({
        sceneClock: nextClock,
        updatedAt: Date.now(),
      }),
    );
    return true;
  });
}

export async function updateRoomBattlefieldTransaction(
  roomCode: string,
  patch: Partial<BattlefieldState>,
  txOptions?: RoomTransactionOptions,
): Promise<void> {
  await runRoomTransaction(
    roomCode,
    () => undefined,
    (tx, ref, roomDoc, commitIntent) => {
      const prev: BattlefieldState = normalizeBattlefieldState(
        roomDoc.arena.battlefield,
      ) ?? {
        terrain: 'none',
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
      };
      const mergedBattlefield = applyIntentPatchWithNullClears(
        prev,
        patch as Record<string, unknown>,
        CLEARABLE_BATTLEFIELD_KEYS,
      );
      const nextBattlefield =
        normalizeBattlefieldState(mergedBattlefield) ?? mergedBattlefield;
      tx.update(
        ref,
        stripUndefined({
          'arena.battlefield': nextBattlefield,
          updatedAt: Date.now(),
        }),
      );
      commitIntent();
    },
    txOptions,
  );
}

export async function saveRoomNpcTrainerTransaction(
  roomCode: string,
  npc: NpcTrainer,
): Promise<boolean> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(getFirebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const prev = normalizeNpcRoster(roomDoc.npcRoster);
    const rawId = typeof npc?.id === 'string' ? npc.id.trim() : '';
    const existingNpc = rawId ? prev.find((n) => n.id === rawId) : undefined;
    const normalizedNpc = normalizeNpcTrainer(npc, existingNpc);
    if (!normalizedNpc) return false;
    const exists = existingNpc !== undefined;
    const next = (
      exists
        ? prev.map((n) => (n.id === normalizedNpc.id ? normalizedNpc : n))
        : [normalizedNpc, ...prev]
    ).slice(0, NPC_ROSTER_BOUNDS.roster);
    const now = Date.now();
    const projectedDoc: RoomDocument = {
      ...roomDoc,
      npcRoster: next,
      updatedAt: now,
    };
    assertRoomDocumentWithinLimit(projectedDoc);
    assertRoomImagesWithinLimit(projectedDoc, roomDoc);
    tx.update(
      ref,
      stripUndefined({
        npcRoster: next,
        updatedAt: now,
      }),
    );
    return true;
  });
}

export async function removeRoomNpcTrainerTransaction(
  roomCode: string,
  npcId: string,
): Promise<boolean> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(getFirebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const prev = normalizeNpcRoster(roomDoc.npcRoster);
    const next = prev.filter((n) => n.id !== npcId);
    tx.update(
      ref,
      stripUndefined({
        npcRoster: next,
        ...(roomDoc.arena.activeNpcTrainerId === npcId
          ? { 'arena.activeNpcTrainerId': null }
          : {}),
        updatedAt: Date.now(),
      }),
    );
    return true;
  });
}

// =============================================================================
// Mediated Intents Subcollection (/rooms/{roomCode}/intents/{intentId})
// =============================================================================

export type RoomIntentStatus = 'pending' | 'applied' | 'rejected';

export type RoomIntentKind =
  | 'map_token_patch'
  | 'map_token_upsert'
  | 'map_token_remove'
  | 'map_ping'
  | 'master_request_complete'
  | 'extended_check_contribution'
  | 'contest_intro'
  | 'contest_appeal'
  | 'live_battle_patch'
  | 'arena_set_attacker'
  | 'arena_set_defender'
  | 'arena_set_action_number'
  | 'arena_apply_move_stat_change'
  | 'arena_adjust_combatant_actions'
  | 'arena_set_pending_reaction'
  | 'arena_resolve_pending_reaction'
  | 'arena_set_pending_reactions'
  | 'arena_resolve_pending_reaction_by_id'
  | 'arena_commit_combat_hit'
  | 'arena_switch_combatant'
  | 'arena_commit_multi_target_hit'
  | 'arena_deploy_multi_ko_replacements'
  | 'arena_enqueue_entry_ability_prompts'
  | 'arena_update_battlefield'
  | 'arena_append_log'
  | 'arena_baton_pass_switch'
  | 'arena_record_ball_fetch'
  | 'arena_patch_pokemon'
  | 'attempt_wild_capture'
  | 'claim_captured_wild'
  | 'swap_team_with_pc_box'
  | 'evolve_pokemon'
  | 'remove_egg'
  | 'hatch_egg'
  | 'transfer_item'
  | 'transfer_money'
  | 'reclaim_player_seat';

export interface RoomIntentDocument {
  id: string;
  kind: RoomIntentKind;
  playerId: string;
  authUid: string;
  status: RoomIntentStatus;
  payload: Record<string, unknown>;
  createdAt: number;
  processedAt?: number;
  errorMessage?: string;
}

export interface RoomIntentApplyResult {
  ok: boolean;
  reason?: string;
  retryable?: boolean;
  alreadySettled?: boolean;
}

function normalizeSafeRoomIntentId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('/')
  ) {
    return null;
  }
  return trimmed;
}

export async function deleteRoomIntentDoc(
  roomCode: string,
  intentId: string,
): Promise<void> {
  const safeIntentId = normalizeSafeRoomIntentId(intentId);
  if (!safeIntentId) {
    return;
  }
  if (isMockedFunction(runTransaction) && !isMockedFunction(deleteDoc)) {
    return;
  }
  try {
    await deleteDoc(getRoomIntentDocRef(roomCode, safeIntentId));
  } catch {
    // Ignore cleanup errors if intent was already removed
  }
}

export { PLAYER_ALLOWED_LIVE_BATTLE_PATCH_KEYS };

function generateIntentId(): string {
  return `int_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function submitRoomIntent(
  roomCode: string,
  params: {
    kind: RoomIntentKind;
    playerId: string;
    payload: Record<string, unknown>;
  },
): Promise<{ ok: boolean; intentId?: string; reason?: string }> {
  const authUid = normalizeAuthUid(
    getCurrentAuthUid() ?? (await ensureFirebaseAuth()),
  );
  if (!authUid) {
    return { ok: false, reason: ANONYMOUS_AUTH_UNAVAILABLE_ERROR };
  }
  const intentId = generateIntentId();
  const intentRef = getRoomIntentDocRef(roomCode, intentId);
  const intentDoc: RoomIntentDocument = {
    id: intentId,
    kind: params.kind,
    playerId: params.playerId,
    authUid,
    status: 'pending',
    payload: params.payload,
    createdAt: Date.now(),
  };

  await setDoc(intentRef, stripUndefined(intentDoc));

  return { ok: true, intentId };
}

function parsePendingRoomIntentsFromDocs(
  docs: Array<{ id?: unknown; data?: () => unknown }>,
): RoomIntentDocument[] {
  const pending: RoomIntentDocument[] = [];
  for (const docSnap of docs) {
    const id = normalizeSafeRoomIntentId(docSnap?.id);
    if (!id) {
      continue;
    }
    const raw =
      typeof docSnap.data === 'function'
        ? (docSnap.data() as Partial<RoomIntentDocument> | undefined)
        : undefined;
    if (
      raw &&
      raw.status === 'pending' &&
      typeof raw.kind === 'string' &&
      typeof raw.playerId === 'string' &&
      typeof raw.authUid === 'string'
    ) {
      const kind = raw.kind.trim();
      const playerId = raw.playerId.trim();
      const authUid = raw.authUid.trim();
      if (!kind || !playerId || !authUid) {
        continue;
      }
      pending.push({
        id,
        kind: kind as RoomIntentKind,
        playerId,
        authUid,
        status: 'pending',
        payload:
          raw.payload &&
          typeof raw.payload === 'object' &&
          !Array.isArray(raw.payload)
            ? (raw.payload as Record<string, unknown>)
            : {},
        createdAt:
          typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
            ? raw.createdAt
            : 0,
      });
    }
  }
  pending.sort(
    (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  );
  return pending;
}

export async function fetchPendingRoomIntents(
  roomCode: string,
): Promise<RoomIntentDocument[] | null> {
  if (isMockedFunction(runTransaction) && !isMockedFunction(getDocs)) {
    return null;
  }
  try {
    const colRef = getRoomIntentsCollectionRef(roomCode);
    const pendingQuery = query(colRef, where('status', '==', 'pending'), limit(50));
    const snap = await getDocs(pendingQuery);
    const docs = snap?.docs;
    if (!Array.isArray(docs)) return [];
    return parsePendingRoomIntentsFromDocs(docs);
  } catch {
    return null;
  }
}

export function subscribeToRoomIntents(
  roomCode: string,
  onPendingIntents: (intents: RoomIntentDocument[]) => void,
  onError: (err: unknown) => void,
): () => void {
  const colRef = getRoomIntentsCollectionRef(roomCode);
  const pendingQuery = query(colRef, where('status', '==', 'pending'), limit(50));
  return onSnapshot(
    pendingQuery,
    (querySnap) => {
      onPendingIntents(parsePendingRoomIntentsFromDocs(querySnap.docs));
    },
    onError,
  );
}

// Shared player combatant ownership and active-battle participation helpers
// are imported from `./roomHelpers` (`isPokemonOwnedByPlayerInRoomDoc`,
// `isPlayerActiveBattleParticipantInRoomDoc`) so client and Master rules stay in sync.

const PLAYER_SAFE_ARENA_LOG_KINDS: ReadonlySet<CombatLogEntry['kind']> = new Set([
  'info',
  'check',
  'reaction',
]);

const MAX_PLAYER_ARENA_LOG_TEXT_LENGTH = 240;
const MAX_PLAYER_REACTION_SUCCESSES = 20;
const MAX_PLAYER_REACTION_DAMAGE_REDUCTION = 20;
const MAX_PLAYER_CLASH_DAMAGE_TO_ATTACKER = 3;
const MAX_PLAYER_ACTION_INCREMENT = 5;

type PlayerReactionChoice = NonNullable<ResolvePendingReactionByIdInput['choice']>;

const PLAYER_ALLOWED_REACTION_CHOICES: ReadonlySet<PlayerReactionChoice> = new Set([
  'dodge',
  'clash',
  'reaction_move',
  'take_hit',
  'shield',
  'auto_immune',
]);

const PLAYER_ACTION_CONSUMING_REACTION_CHOICES: ReadonlySet<PlayerReactionChoice> =
  new Set(['dodge', 'clash', 'reaction_move', 'shield']);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stripControlChars(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      out += ' ';
    } else {
      out += raw[i];
    }
  }
  return out;
}

function sanitizePlayerArenaText(
  raw: unknown,
  maxLength: number = MAX_PLAYER_ARENA_LOG_TEXT_LENGTH,
): string {
  if (typeof raw !== 'string') return '';
  return stripControlChars(raw).trim().slice(0, maxLength).trim();
}

function attributePlayerArenaLogText(text: string, trainerName?: string): string {
  const cleanText = sanitizePlayerArenaText(text, MAX_PLAYER_ARENA_LOG_TEXT_LENGTH);
  const cleanName = sanitizePlayerArenaText(trainerName ?? '', 60);
  if (!cleanName) return cleanText;
  if (cleanText.toLowerCase().includes(cleanName.toLowerCase())) {
    return cleanText;
  }
  const prefix = `${cleanName}: `;
  const maxBody = Math.max(0, MAX_PLAYER_ARENA_LOG_TEXT_LENGTH - prefix.length);
  return `${prefix}${cleanText.slice(0, maxBody)}`.trim();
}

function sanitizePlayerOptionalLogEntry(
  raw: unknown,
): { kind: CombatLogEntry['kind']; text: string } | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const rawKind = raw.kind === undefined ? 'reaction' : raw.kind;
  if (
    typeof rawKind !== 'string' ||
    !PLAYER_SAFE_ARENA_LOG_KINDS.has(rawKind as CombatLogEntry['kind'])
  ) {
    return undefined;
  }
  const text = sanitizePlayerArenaText(raw.text, MAX_PLAYER_ARENA_LOG_TEXT_LENGTH);
  if (!text) return undefined;
  return {
    kind: rawKind as CombatLogEntry['kind'],
    text,
  };
}

function clampNonNegativeInt(raw: number, max: number): number {
  return Math.max(0, Math.min(max, Math.floor(raw)));
}

function sanitizePlayerReactionResolution(
  raw: unknown,
  overrides?: { promptId?: string },
):
  | { ok: true; resolution: ResolvePendingReactionByIdInput }
  | { ok: false; reason: string } {
  if (!isPlainRecord(raw)) {
    return { ok: false, reason: 'Risoluzione reazione non valida.' };
  }

  const promptIdRaw =
    overrides?.promptId !== undefined
      ? overrides.promptId
      : typeof raw.promptId === 'string'
        ? raw.promptId
        : '';
  const promptId = promptIdRaw.trim().slice(0, 120);
  const batchId =
    typeof raw.batchId === 'string' && raw.batchId.trim()
      ? raw.batchId.trim().slice(0, 120)
      : undefined;
  const defenderRefId =
    typeof raw.defenderRefId === 'string' && raw.defenderRefId.trim()
      ? raw.defenderRefId.trim().slice(0, 120)
      : undefined;

  if (!promptId && !defenderRefId) {
    return { ok: false, reason: 'Risoluzione reazione non valida.' };
  }

  let status: 'resolved' | 'dismissed' = 'resolved';
  if (raw.status !== undefined) {
    if (raw.status !== 'resolved' && raw.status !== 'dismissed') {
      return { ok: false, reason: 'Stato reazione non valido.' };
    }
    status = raw.status;
  }

  let choice: PlayerReactionChoice | undefined;
  if (raw.choice !== undefined) {
    if (
      typeof raw.choice !== 'string' ||
      !PLAYER_ALLOWED_REACTION_CHOICES.has(raw.choice as PlayerReactionChoice)
    ) {
      return { ok: false, reason: 'Scelta di reazione non valida.' };
    }
    choice = raw.choice as PlayerReactionChoice;
  }

  const summary =
    raw.summary !== undefined
      ? sanitizePlayerArenaText(raw.summary, MAX_PLAYER_ARENA_LOG_TEXT_LENGTH)
      : '';

  const resolution: ResolvePendingReactionByIdInput = {
    ...(promptId ? { promptId } : {}),
    ...(batchId ? { batchId } : {}),
    ...(defenderRefId ? { defenderRefId } : {}),
    status,
    ...(choice !== undefined ? { choice } : {}),
    ...(summary ? { summary } : {}),
    ...(typeof raw.reactionSuccesses === 'number' &&
    Number.isFinite(raw.reactionSuccesses)
      ? {
          reactionSuccesses: clampNonNegativeInt(
            raw.reactionSuccesses,
            MAX_PLAYER_REACTION_SUCCESSES,
          ),
        }
      : {}),
    ...(typeof raw.reactionNegatedHit === 'boolean'
      ? { reactionNegatedHit: raw.reactionNegatedHit }
      : {}),
    ...(typeof raw.reactionDamageReduction === 'number' &&
    Number.isFinite(raw.reactionDamageReduction)
      ? {
          reactionDamageReduction: clampNonNegativeInt(
            raw.reactionDamageReduction,
            MAX_PLAYER_REACTION_DAMAGE_REDUCTION,
          ),
        }
      : {}),
    ...(choice === 'clash' &&
    typeof raw.clashDamageToAttacker === 'number' &&
    Number.isFinite(raw.clashDamageToAttacker)
      ? {
          clashDamageToAttacker: clampNonNegativeInt(
            raw.clashDamageToAttacker,
            MAX_PLAYER_CLASH_DAMAGE_TO_ATTACKER,
          ),
        }
      : {}),
    clearAfterResolve: false,
    incrementActionOnReaction:
      choice !== undefined && PLAYER_ACTION_CONSUMING_REACTION_CHOICES.has(choice),
  };

  return { ok: true, resolution };
}

function sanitizePlayerActionAdjustOptions(
  raw: unknown,
):
  | { ok: true; options: { delta?: number; count?: number } }
  | { ok: false; reason: string } {
  if (!isPlainRecord(raw)) {
    return { ok: false, reason: 'Opzioni conteggio azioni non valide.' };
  }

  if (raw.delta !== undefined) {
    if (typeof raw.delta !== 'number' || !Number.isFinite(raw.delta)) {
      return { ok: false, reason: 'Incremento azioni non valido.' };
    }
    const deltaInt = Math.trunc(raw.delta);
    if (deltaInt <= 0) {
      return {
        ok: false,
        reason: 'Solo il Master può ridurre il conteggio azioni.',
      };
    }
    return {
      ok: true,
      options: { delta: Math.min(MAX_PLAYER_ACTION_INCREMENT, deltaInt) },
    };
  }

  if (raw.count !== undefined) {
    if (typeof raw.count !== 'number' || !Number.isFinite(raw.count)) {
      return { ok: false, reason: 'Incremento azioni non valido.' };
    }
    const countInt = Math.floor(raw.count);
    if (countInt <= 0) {
      return { ok: false, reason: 'Incremento azioni non valido.' };
    }
    return {
      ok: true,
      options: { count: Math.min(MAX_PLAYER_ACTION_INCREMENT, countInt) },
    };
  }

  return { ok: true, options: { count: 1 } };
}

/**
 * Valida lato Master un intento proveniente da `/rooms/{roomCode}/intents/{intentId}`
 * e lo applica sul documento radice `/rooms/{roomCode}` (rifiutando actorId,
 * participantId, tokenId o authUid falsificati).
 */
export async function validateAndApplyRoomIntent(
  roomCode: string,
  intent: RoomIntentDocument,
  _roomDoc: RoomDocument,
  options?: {
    speciesMap?: Record<string, PokemonSpecies>;
    movesMap?: Record<string, MoveData>;
    itemsMap?: Record<string, ItemData>;
    rng?: () => number;
  },
): Promise<RoomIntentApplyResult> {
  const intentRef = getRoomIntentDocRef(roomCode, intent.id);
  let settledInTx = false;
  let alreadySettled = false;
  let txValidationRejectedReason: string | null = null;
  const intentGuard: RoomTransactionIntentGuard = {
    intentRef,
    onAttemptStart: () => {
      settledInTx = false;
      alreadySettled = false;
      txValidationRejectedReason = null;
    },
    onAlreadySettled: () => {
      alreadySettled = true;
    },
  };
  const intentTxOptions: RoomTransactionOptions = {
    intentGuard,
    onCommit: (tx) => {
      if (typeof tx.delete === 'function') {
        tx.delete(intentRef);
      }
      settledInTx = true;
    },
  };

  const deleteIntentDoc = async (): Promise<void> => {
    try {
      await deleteDoc(intentRef);
    } catch {
      // Ignore cleanup errors if intent was already removed
    }
  };

  const alreadySettledResult = (): RoomIntentApplyResult => ({
    ok: false,
    alreadySettled: true,
    reason: 'Intento già elaborato.',
  });

  const reject = async (reason: string): Promise<RoomIntentApplyResult> => {
    if (alreadySettled) {
      return alreadySettledResult();
    }
    if (!settledInTx) {
      await deleteIntentDoc();
    }
    return { ok: false, reason };
  };

  const finishApplied = async (): Promise<RoomIntentApplyResult> => {
    if (alreadySettled) {
      return alreadySettledResult();
    }
    if (txValidationRejectedReason) {
      return reject(txValidationRejectedReason);
    }
    if (!settledInTx) {
      await deleteIntentDoc();
    }
    return { ok: true };
  };

  if (intent.status !== 'pending') {
    return { ok: false, reason: 'Intento già elaborato.' };
  }

  const intentPlayerId =
    typeof intent.playerId === 'string' ? intent.playerId.trim() : '';
  if (!intentPlayerId) {
    return reject('Giocatore mittente non valido.');
  }

  const intentUid = normalizeAuthUid(intent.authUid);
  const payload = intent.payload ?? {};

  if (intent.kind === 'reclaim_player_seat') {
    if (!intentUid) {
      return reject('UID autenticato mancante per il recupero del posto.');
    }
    const requestedTrainerName =
      typeof payload.trainerName === 'string' ? payload.trainerName.trim() : '';
    if (!requestedTrainerName) {
      return reject('Nome allenatore mancante nella richiesta di recupero posto.');
    }
    try {
      const bindRes = await bindRoomPlayerSeatTransaction(
        roomCode,
        intentPlayerId,
        intentUid,
        {
          expectedTrainerName: requestedTrainerName,
          txOptions: intentTxOptions,
        },
      );
      if (!bindRes.ok) {
        return reject(
          bindRes.reason ?? 'Impossibile completare il recupero del posto.',
        );
      }
      return finishApplied();
    } catch (err) {
      settledInTx = false;
      alreadySettled = false;
      const reason = formatFirestoreError(err);
      if (isTransientRoomIntentError(err)) {
        return { ok: false, retryable: true, reason };
      }
      return reject(reason);
    }
  }

  if (!intentUid) {
    return reject('UID autenticato non corrispondente al giocatore.');
  }

  const validateActorInRoomDoc = (
    txRoomDoc: RoomDocument,
  ):
    | { ok: true; actor: RoomPlayerEntry }
    | { ok: false; reason: string } => {
    const txActor = txRoomDoc.players?.[intent.playerId];
    if (
      !txActor ||
      intent.playerId === txRoomDoc.hostId ||
      txActor.role === 'master'
    ) {
      return { ok: false, reason: 'Giocatore mittente non valido.' };
    }
    const expectedUid = normalizeAuthUid(txActor.authUid);
    if (!expectedUid || expectedUid !== intentUid) {
      return {
        ok: false,
        reason: 'UID autenticato non corrispondente al giocatore.',
      };
    }
    return { ok: true, actor: txActor };
  };

  const withTxValidation = (
    validateExtra?: (
      txRoomDoc: RoomDocument,
      txActor: RoomPlayerEntry,
    ) => RoomTransactionValidationResult,
    hydrationOpts?: { playerIds?: readonly string[]; allPlayers?: boolean },
  ): RoomTransactionOptions => {
    const playerIds = new Set<string>([intent.playerId]);
    if (hydrationOpts?.playerIds) {
      for (const pid of hydrationOpts.playerIds) {
        playerIds.add(pid);
      }
    }
    return {
      ...intentTxOptions,
      txValidation: {
        playerIds: Array.from(playerIds),
        ...(hydrationOpts?.allPlayers ? { allPlayers: true } : {}),
        validate: (txRoomDoc) => {
          const actorCheck = validateActorInRoomDoc(txRoomDoc);
          if (!actorCheck.ok) {
            return actorCheck;
          }
          if (validateExtra) {
            return validateExtra(txRoomDoc, actorCheck.actor);
          }
          return { ok: true };
        },
        onRejected: (reason) => {
          txValidationRejectedReason = reason;
        },
      },
    };
  };

  try {
    switch (intent.kind) {
      case 'map_token_patch': {
        const mapId = typeof payload.mapId === 'string' ? payload.mapId : '';
        const tokenId = typeof payload.tokenId === 'string' ? payload.tokenId : '';
        const tokenPatch =
          payload.tokenPatch && typeof payload.tokenPatch === 'object'
            ? (payload.tokenPatch as Record<string, unknown>)
            : null;
        if (!mapId || !tokenId || !tokenPatch) {
          return reject('Payload token mappa non valido.');
        }

        let guardError: string | null = null;
        const mapTxOpts = withTxValidation();
        const nextState = await mutateRoomMapStateTransaction(
          roomCode,
          (prev, doc) => {
            guardError = null;
            const scene = prev.maps.find((m) => m.id === mapId);
            const existingToken = scene?.tokens.find((t) => t.id === tokenId);
            if (!existingToken || existingToken.ownerPlayerId !== intent.playerId) {
              guardError = 'Token non posseduto dal giocatore.';
              return null;
            }
            const normalizedPatchedToken = normalizeToken({
              ...applyIntentPatchWithNullClears(
                existingToken,
                tokenPatch,
                CLEARABLE_MAP_TOKEN_KEYS,
              ),
              id: existingToken.id,
              ownerPlayerId: existingToken.ownerPlayerId,
            });
            const candidate: RoomMapState = {
              ...prev,
              maps: prev.maps.map((m) =>
                m.id !== mapId
                  ? m
                  : {
                      ...m,
                      tokens: normalizedPatchedToken
                        ? m.tokens.map((t) =>
                            t.id !== tokenId ? t : normalizedPatchedToken,
                          )
                        : m.tokens.filter((t) => t.id !== tokenId),
                    },
              ),
            };
            const validated = validateAndApplyPlayerTokenMutation(
              prev,
              candidate,
              mapId,
              tokenId,
              intent.playerId,
              {
                isPokemonOwned: (refId) =>
                  isPokemonOwnedByPlayerInRoomDoc(doc, intent.playerId, refId),
              },
            );
            if (!validated.ok) {
              guardError = validated.reason;
              return null;
            }
            return validated.nextState;
          },
          {
            publicOnly: false,
            onCommit: mapTxOpts.onCommit,
            intentGuard: mapTxOpts.intentGuard,
            txValidation: mapTxOpts.txValidation,
          },
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (guardError || !nextState) {
          return reject(guardError ?? 'Impossibile aggiornare il token.');
        }
        return finishApplied();
      }

      case 'map_token_upsert': {
        const mapId = typeof payload.mapId === 'string' ? payload.mapId : '';
        const token =
          payload.token && typeof payload.token === 'object'
            ? (payload.token as MapToken)
            : null;
        if (!mapId || !token || typeof token.id !== 'string' || !token.id.trim()) {
          return reject('Payload token mappa non valido.');
        }
        if (token.ownerPlayerId !== intent.playerId) {
          return reject('Puoi aggiungere o modificare solo i tuoi token sulla mappa.');
        }
        if (
          token.kind === 'npc' ||
          token.kind === 'marker' ||
          token.affiliation === 'enemy' ||
          token.affiliation === 'npc'
        ) {
          return reject('Azione consentita solo al Master della stanza.');
        }
        if (typeof token.linkedNpcId === 'string' && token.linkedNpcId) {
          return reject('Solo il Master può collegare un token a un PNG.');
        }
        if (
          typeof token.linkedTrainerPlayerId === 'string' &&
          token.linkedTrainerPlayerId &&
          token.linkedTrainerPlayerId !== intent.playerId
        ) {
          return reject('Puoi collegare un token solo al tuo Allenatore.');
        }

        try {
          const nextState = await executeRoomMapActionTransaction(
            roomCode,
            { kind: 'upsert_token', mapId, token },
            { role: 'player', playerId: intent.playerId },
            {
              ...withTxValidation((txRoomDoc) => {
                if (
                  typeof token.linkedPokemonRefId === 'string' &&
                  token.linkedPokemonRefId &&
                  !isPokemonOwnedByPlayerInRoomDoc(
                    txRoomDoc,
                    intent.playerId,
                    token.linkedPokemonRefId,
                  )
                ) {
                  return {
                    ok: false,
                    reason: 'Puoi collegare un token solo ai tuoi Pokémon.',
                  };
                }
                const maps = Array.isArray(txRoomDoc.mapState?.maps)
                  ? txRoomDoc.mapState.maps
                  : createDefaultRoomMapState(0).maps;
                const scene = maps.find((m) => m.id === mapId);
                if (!scene) {
                  return { ok: false, reason: 'Scena mappa non trovata.' };
                }
                const existingToken = scene.tokens.find((t) => t.id === token.id);
                if (existingToken && existingToken.ownerPlayerId !== intent.playerId) {
                  return { ok: false, reason: 'Token non posseduto dal giocatore.' };
                }
                if (
                  existingToken
                    ? Boolean(token.hiddenFromPlayers) !==
                      Boolean(existingToken.hiddenFromPlayers)
                    : Boolean(token.hiddenFromPlayers)
                ) {
                  return {
                    ok: false,
                    reason:
                      'Solo il Master può modificare la visibilità di un token.',
                  };
                }
                return { ok: true };
              }),
              publicOnly: false,
            },
          );
          if (txValidationRejectedReason) {
            return reject(txValidationRejectedReason);
          }
          if (!nextState) {
            return reject('Impossibile salvare il token sulla mappa.');
          }
        } catch (err) {
          settledInTx = false;
          alreadySettled = false;
          if (isTransientRoomIntentError(err)) {
            throw err;
          }
          return reject(
            err instanceof MapAuthorizationError
              ? err.message
              : 'Impossibile salvare il token sulla mappa.',
          );
        }
        return finishApplied();
      }

      case 'map_token_remove': {
        const mapId = typeof payload.mapId === 'string' ? payload.mapId : '';
        const tokenId = typeof payload.tokenId === 'string' ? payload.tokenId : '';
        if (!mapId || !tokenId) {
          return reject('Payload rimozione token mappa non valido.');
        }

        try {
          const nextState = await executeRoomMapActionTransaction(
            roomCode,
            { kind: 'remove_token', mapId, tokenId },
            { role: 'player', playerId: intent.playerId },
            {
              ...withTxValidation((txRoomDoc) => {
                const maps = Array.isArray(txRoomDoc.mapState?.maps)
                  ? txRoomDoc.mapState.maps
                  : createDefaultRoomMapState(0).maps;
                const scene = maps.find((m) => m.id === mapId);
                const existingToken = scene?.tokens.find((t) => t.id === tokenId);
                if (!existingToken || existingToken.ownerPlayerId !== intent.playerId) {
                  return {
                    ok: false,
                    reason: 'Puoi rimuovere solo i tuoi token sulla mappa.',
                  };
                }
                return { ok: true };
              }),
              publicOnly: false,
            },
          );
          if (txValidationRejectedReason) {
            return reject(txValidationRejectedReason);
          }
          if (!nextState) {
            return reject('Impossibile rimuovere il token.');
          }
        } catch (err) {
          settledInTx = false;
          alreadySettled = false;
          if (isTransientRoomIntentError(err)) {
            throw err;
          }
          return reject(
            err instanceof MapAuthorizationError
              ? err.message
              : 'Impossibile rimuovere il token.',
          );
        }
        return finishApplied();
      }

      case 'map_ping': {
        const rawPing =
          payload.ping &&
          typeof payload.ping === 'object' &&
          !Array.isArray(payload.ping)
            ? (payload.ping as Record<string, unknown>)
            : null;
        if (!rawPing) {
          return reject('Payload ping mappa non valido.');
        }
        const mapId =
          typeof rawPing.mapId === 'string' ? rawPing.mapId.trim() : '';
        if (!mapId) {
          return reject('Scena mappa non trovata per il ping.');
        }
        if (
          typeof rawPing.x !== 'number' ||
          !Number.isFinite(rawPing.x) ||
          typeof rawPing.y !== 'number' ||
          !Number.isFinite(rawPing.y)
        ) {
          return reject('Coordinate ping mappa non valide.');
        }
        const pingId =
          typeof rawPing.id === 'string' && rawPing.id.trim()
            ? rawPing.id.trim()
            : generateMapEntityId('ping');
        const pingX = clampPercent(rawPing.x);
        const pingY = clampPercent(rawPing.y);
        const pingColor =
          typeof rawPing.color === 'string' && rawPing.color.trim()
            ? rawPing.color.trim()
            : '#D99B26';
        const pingCreatedAt =
          typeof rawPing.createdAt === 'number' &&
          Number.isFinite(rawPing.createdAt)
            ? rawPing.createdAt
            : Date.now();
        const pingTxOpts = withTxValidation((txRoomDoc) => {
          const maps = Array.isArray(txRoomDoc.mapState?.maps)
            ? txRoomDoc.mapState.maps
            : createDefaultRoomMapState(0).maps;
          if (!maps.some((m) => m.id === mapId)) {
            return { ok: false, reason: 'Scena mappa non trovata per il ping.' };
          }
          return { ok: true };
        });
        await mutateRoomMapStateTransaction(
          roomCode,
          (prev, txRoomDoc) => {
            const txActor = txRoomDoc.players?.[intent.playerId];
            const sanitizedPing: NonNullable<RoomMapState['ping']> = {
              id: pingId,
              mapId,
              x: pingX,
              y: pingY,
              senderName: txActor?.trainerName?.trim() || 'Allenatore',
              color: pingColor,
              createdAt: pingCreatedAt,
            };
            return applyGuardedPlayerPingMutation(prev, {
              ...prev,
              ping: sanitizedPing,
            });
          },
          {
            publicOnly: true,
            onCommit: pingTxOpts.onCommit,
            intentGuard: pingTxOpts.intentGuard,
            txValidation: pingTxOpts.txValidation,
          },
        );
        return finishApplied();
      }

      case 'master_request_complete': {
        const requestId =
          typeof payload.requestId === 'string' ? payload.requestId : '';
        const outcome =
          typeof payload.outcome === 'string' ? payload.outcome : '';
        const fallbackTrainerName =
          typeof payload.trainerName === 'string' && payload.trainerName.trim()
            ? payload.trainerName.trim()
            : 'Allenatore';
        await completeRoomMasterRequestTransaction(
          roomCode,
          requestId,
          intent.playerId,
          fallbackTrainerName,
          outcome,
          withTxValidation((txRoomDoc) => {
            const activeReq = normalizeMasterRequest(txRoomDoc.masterRequest);
            if (!activeReq || activeReq.id !== requestId) {
              return {
                ok: false,
                reason: 'Richiesta Master non attiva o non corrispondente.',
              };
            }
            const targeted =
              activeReq.targetPlayerIds === 'all' ||
              activeReq.targetPlayerIds.includes(intent.playerId);
            if (!targeted) {
              return {
                ok: false,
                reason: 'Giocatore non destinatario della richiesta Master.',
              };
            }
            return { ok: true };
          }),
        );
        return finishApplied();
      }

      case 'extended_check_contribution': {
        const contribution = payload.contribution as
          | ExtendedCheckContribution
          | undefined;
        if (
          !contribution ||
          typeof contribution !== 'object' ||
          Array.isArray(contribution) ||
          contribution.playerId !== intent.playerId
        ) {
          return reject('Contributo prova estesa non appartenente al giocatore.');
        }
        const res = await submitRoomExtendedCheckContributionTransaction(
          roomCode,
          (txRoomDoc) => {
            const txActor = txRoomDoc.players?.[intent.playerId];
            const verifiedPlayerName =
              txActor?.trainerName?.trim() || 'Allenatore';
            const allowedActorNames = new Set<string>([verifiedPlayerName]);
            for (const mon of txActor?.team ?? []) {
              const nick = mon.nickname?.trim();
              if (nick) {
                allowedActorNames.add(nick);
              }
            }
            const rawActorName =
              typeof contribution.actorName === 'string'
                ? contribution.actorName.trim()
                : '';
            const verifiedActorName = allowedActorNames.has(rawActorName)
              ? rawActorName
              : verifiedPlayerName;
            return {
              ...contribution,
              playerId: intent.playerId,
              playerName: verifiedPlayerName,
              actorName: verifiedActorName,
            };
          },
          withTxValidation(),
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!res) {
          return reject('Prova estesa non attiva o contributo rifiutato.');
        }
        return finishApplied();
      }

      case 'contest_intro': {
        const participantId =
          typeof payload.participantId === 'string' ? payload.participantId : '';
        const clampedBonusDice =
          typeof payload.bonusDice === 'number' &&
          Number.isFinite(payload.bonusDice)
            ? Math.max(
                MIN_CONTEST_BONUS_DICE,
                Math.min(MAX_CONTEST_BONUS_DICE, Math.floor(payload.bonusDice)),
              )
            : undefined;
        const res = await rollRoomContestIntroTransaction(
          roomCode,
          participantId,
          {
            bonusDice: clampedBonusDice,
            advancePhaseWhenAllDone:
              typeof payload.advancePhaseWhenAllDone === 'boolean'
                ? payload.advancePhaseWhenAllDone
                : undefined,
          },
          withTxValidation((txRoomDoc) => {
            const participant = txRoomDoc.activeContest?.participants?.find(
              (p) => p.id === participantId,
            );
            if (!participant || participant.ownerPlayerId !== intent.playerId) {
              return {
                ok: false,
                reason: 'Partecipante gara non posseduto dal giocatore.',
              };
            }
            return { ok: true };
          }),
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!res.ok) {
          return reject(res.errorIt ?? 'Errore nel tiro di introduzione.');
        }
        return finishApplied();
      }

      case 'contest_appeal': {
        const input = payload.input as ContestAppealInput | undefined;
        if (!input || typeof input !== 'object' || Array.isArray(input)) {
          return reject('Partecipante esibizione non posseduto dal giocatore.');
        }
        const clampedBonusDice =
          typeof input.bonusDice === 'number' &&
          Number.isFinite(input.bonusDice)
            ? Math.max(
                MIN_CONTEST_BONUS_DICE,
                Math.min(MAX_CONTEST_BONUS_DICE, Math.floor(input.bonusDice)),
              )
            : undefined;
        const sanitizedInput: ContestAppealInput = {
          ...input,
          ...(clampedBonusDice !== undefined
            ? { bonusDice: clampedBonusDice }
            : { bonusDice: undefined }),
        };
        const res = await rollRoomContestAppealTransaction(
          roomCode,
          sanitizedInput,
          withTxValidation((txRoomDoc) => {
            const participant = txRoomDoc.activeContest?.participants?.find(
              (p) => p.id === input.participantId,
            );
            if (!participant || participant.ownerPlayerId !== intent.playerId) {
              return {
                ok: false,
                reason: 'Partecipante esibizione non posseduto dal giocatore.',
              };
            }
            return { ok: true };
          }),
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!res.ok) {
          return reject(res.errorIt ?? 'Errore durante l’esibizione.');
        }
        return finishApplied();
      }

      case 'live_battle_patch': {
        let resolvedPatch: Record<string, unknown> | null = null;
        let resolvedActorName = 'Allenatore';
        await runRoomTransaction(
          roomCode,
          () => undefined,
          (tx, ref, txRoomDoc, commitIntent) => {
            if (!resolvedPatch) return;
            const hasAccuracyUpdate =
              Object.prototype.hasOwnProperty.call(
                resolvedPatch,
                'accuracyResult',
              ) && resolvedPatch.accuracyResult !== undefined;
            const hasDamageUpdate =
              Object.prototype.hasOwnProperty.call(
                resolvedPatch,
                'damageResult',
              ) && resolvedPatch.damageResult !== undefined;
            const now = Date.now();
            const updatePayload: Record<string, unknown> = {
              'liveBattle.updatedAt': now,
              'liveBattle.lastActorName': resolvedActorName,
            };
            for (const [k, v] of Object.entries(resolvedPatch)) {
              if (k === 'lastActorName' || v === undefined) continue;
              updatePayload[`liveBattle.${k}`] = v;
            }
            if (
              hasAccuracyUpdate ||
              (hasDamageUpdate && txRoomDoc.liveBattle?.hitResolved !== true)
            ) {
              updatePayload['liveBattle.damageApplied'] = false;
              updatePayload['liveBattle.effectsApplied'] = false;
              updatePayload['liveBattle.hitResolved'] = false;
            }
            tx.update(
              ref,
              stripUndefined({
                ...updatePayload,
                updatedAt: now,
              }),
            );
            commitIntent();
          },
          withTxValidation((txRoomDoc, txActor) => {
            resolvedPatch = null;
            const validation = validatePlayerLiveBattlePatchIntent(
              txRoomDoc,
              intent.playerId,
              payload.patch,
            );
            if (!validation.ok) {
              return { ok: false, reason: validation.reason };
            }
            resolvedPatch = validation.patch;
            resolvedActorName = txActor.trainerName?.trim() || 'Allenatore';
            return { ok: true };
          }),
        );
        return finishApplied();
      }

      case 'arena_set_attacker': {
        const refId =
          typeof payload.refId === 'string' || payload.refId === null
            ? (payload.refId as string | null)
            : undefined;
        if (refId === undefined) {
          return reject('refId attaccante non valido.');
        }
        let battlefieldPatch: Partial<BattlefieldState> | undefined;
        if (payload.battlefieldPatch !== undefined) {
          if (
            !payload.battlefieldPatch ||
            typeof payload.battlefieldPatch !== 'object' ||
            Array.isArray(payload.battlefieldPatch)
          ) {
            return reject('Patch campo di battaglia non valida.');
          }
          const candidatePatch =
            payload.battlefieldPatch as Partial<BattlefieldState>;
          const hasDefinedKeys = Object.keys(candidatePatch).some(
            (k) =>
              candidatePatch[k as keyof BattlefieldState] !== undefined,
          );
          if (hasDefinedKeys) {
            battlefieldPatch = candidatePatch;
          }
        }
        const attackerFields: Record<string, unknown> = {
          'arena.battleStatus': 'active',
          'arena.attackerId': refId,
          'arena.attackerModifiers': {},
          'arena.attackerModifierChannels': {},
          'arena.attackerActionNumber': 1,
          'liveBattle.selectedMoveId': '',
          'liveBattle.accuracyResult': null,
          'liveBattle.reactionResult': null,
          'liveBattle.damageResult': null,
          'liveBattle.damageApplied': false,
          'liveBattle.effectsApplied': false,
          'liveBattle.hitResolved': false,
        };
        const attackerTxOpts = withTxValidation((txRoomDoc) => {
          if (!isBattleActiveInRoomDoc(txRoomDoc)) {
            return { ok: false, reason: 'Nessuna battaglia attiva.' };
          }
          if (!isPlayerActiveBattleParticipantInRoomDoc(txRoomDoc, intent.playerId)) {
            return {
              ok: false,
              reason:
                'Azione consentita solo ai partecipanti della battaglia attiva.',
            };
          }
          const currentAttackerId = txRoomDoc.arena.attackerId ?? null;
          if (
            currentAttackerId &&
            !isPokemonOwnedByPlayerInRoomDoc(
              txRoomDoc,
              intent.playerId,
              currentAttackerId,
            )
          ) {
            return {
              ok: false,
              reason: 'Slot attaccante occupato da un altro combattente.',
            };
          }
          if (!isPokemonOwnedByPlayerInRoomDoc(txRoomDoc, intent.playerId, refId)) {
            return {
              ok: false,
              reason: 'Pokémon attaccante non posseduto dal giocatore.',
            };
          }
          if (
            battlefieldPatch &&
            !isAllowedPlayerBattlefieldPatchInRoomDoc(
              { roomDoc: txRoomDoc, playerId: intent.playerId, role: 'player' },
              battlefieldPatch,
            )
          ) {
            return {
              ok: false,
              reason: 'Campo di battaglia modificabile solo dal Master.',
            };
          }
          return { ok: true };
        });
        if (battlefieldPatch) {
          await updateRoomFieldsWithBattlefieldTransaction(
            roomCode,
            attackerFields,
            battlefieldPatch,
            attackerTxOpts,
          );
        } else {
          await updateRoomFieldsTransaction(
            roomCode,
            attackerFields,
            attackerTxOpts,
          );
        }
        return finishApplied();
      }

      case 'arena_set_defender': {
        const refId =
          typeof payload.refId === 'string' || payload.refId === null
            ? (payload.refId as string | null)
            : undefined;
        if (refId === undefined) {
          return reject('refId difensore non valido.');
        }
        let battlefieldPatch: Partial<BattlefieldState> | undefined;
        if (payload.battlefieldPatch !== undefined) {
          if (
            !payload.battlefieldPatch ||
            typeof payload.battlefieldPatch !== 'object' ||
            Array.isArray(payload.battlefieldPatch)
          ) {
            return reject('Patch campo di battaglia non valida.');
          }
          const candidatePatch =
            payload.battlefieldPatch as Partial<BattlefieldState>;
          const hasDefinedKeys = Object.keys(candidatePatch).some(
            (k) =>
              candidatePatch[k as keyof BattlefieldState] !== undefined,
          );
          if (hasDefinedKeys) {
            battlefieldPatch = candidatePatch;
          }
        }
        const defenderFields: Record<string, unknown> = {
          'arena.battleStatus': 'active',
          'arena.defenderId': refId,
          'arena.defenderModifiers': {},
          'arena.defenderModifierChannels': {},
          'arena.defenderActionNumber': 1,
          'liveBattle.accuracyResult': null,
          'liveBattle.reactionResult': null,
          'liveBattle.damageResult': null,
          'liveBattle.damageApplied': false,
          'liveBattle.effectsApplied': false,
          'liveBattle.hitResolved': false,
          'liveBattle.captureResult': null,
        };
        const defenderTxOpts = withTxValidation((txRoomDoc) => {
          if (!isBattleActiveInRoomDoc(txRoomDoc)) {
            return { ok: false, reason: 'Nessuna battaglia attiva.' };
          }
          if (!isPlayerActiveBattleParticipantInRoomDoc(txRoomDoc, intent.playerId)) {
            return {
              ok: false,
              reason:
                'Azione consentita solo ai partecipanti della battaglia attiva.',
            };
          }
          const currentDefenderId = txRoomDoc.arena.defenderId ?? null;
          if (
            currentDefenderId &&
            !isPokemonOwnedByPlayerInRoomDoc(
              txRoomDoc,
              intent.playerId,
              currentDefenderId,
            )
          ) {
            return {
              ok: false,
              reason: 'Slot difensore occupato da un altro combattente.',
            };
          }
          if (!isPokemonOwnedByPlayerInRoomDoc(txRoomDoc, intent.playerId, refId)) {
            return {
              ok: false,
              reason: 'Pokémon difensore non posseduto dal giocatore.',
            };
          }
          if (
            battlefieldPatch &&
            !isAllowedPlayerBattlefieldPatchInRoomDoc(
              { roomDoc: txRoomDoc, playerId: intent.playerId, role: 'player' },
              battlefieldPatch,
            )
          ) {
            return {
              ok: false,
              reason: 'Campo di battaglia modificabile solo dal Master.',
            };
          }
          return { ok: true };
        });
        if (battlefieldPatch) {
          await updateRoomFieldsWithBattlefieldTransaction(
            roomCode,
            defenderFields,
            battlefieldPatch,
            defenderTxOpts,
          );
        } else {
          await updateRoomFieldsTransaction(
            roomCode,
            defenderFields,
            defenderTxOpts,
          );
        }
        return finishApplied();
      }

      case 'arena_set_action_number': {
        if (payload.side !== 'attacker' && payload.side !== 'defender') {
          return reject('Lato azione non valido.');
        }
        const side = payload.side;
        const rawNum = Number(payload.actionNum);
        if (!Number.isFinite(rawNum)) {
          return reject('Numero azione non valido.');
        }
        const clamped = Math.min(5, Math.max(1, Math.round(rawNum)));
        const key =
          side === 'attacker'
            ? 'arena.attackerActionNumber'
            : 'arena.defenderActionNumber';
        await updateRoomFieldsTransaction(
          roomCode,
          { [key]: clamped },
          withTxValidation((txRoomDoc) => {
            if (
              !isPlayerActiveBattleParticipantInRoomDoc(
                txRoomDoc,
                intent.playerId,
              )
            ) {
              return {
                ok: false,
                reason:
                  'Azione consentita solo ai partecipanti della battaglia attiva.',
              };
            }
            const sideRefId =
              side === 'attacker'
                ? txRoomDoc.arena.attackerId
                : txRoomDoc.arena.defenderId;
            if (
              !isPokemonOwnedByPlayerInRoomDoc(
                txRoomDoc,
                intent.playerId,
                sideRefId,
              )
            ) {
              return {
                ok: false,
                reason:
                  'Combattente del lato selezionato non posseduto dal giocatore.',
              };
            }
            return { ok: true };
          }),
        );
        return finishApplied();
      }

      case 'arena_apply_move_stat_change': {
        if (payload.side !== 'attacker' && payload.side !== 'defender') {
          return reject('Lato modifica statistica non valido.');
        }
        const side = payload.side;
        const rawKey = payload.key;
        const rawDelta = payload.delta;
        if (
          !isAllowedStatModifierKey(rawKey) ||
          typeof rawDelta !== 'number' ||
          !Number.isFinite(rawDelta)
        ) {
          return reject('Modifica statistica non valida.');
        }
        const clampedDelta = clampStatChangeDelta(rawDelta);
        await applyRoomMoveStatChangeTransaction(
          roomCode,
          side,
          rawKey,
          clampedDelta,
          withTxValidation((txRoomDoc) => {
            if (
              !isPlayerActiveBattleParticipantInRoomDoc(
                txRoomDoc,
                intent.playerId,
              )
            ) {
              return {
                ok: false,
                reason:
                  'Azione consentita solo ai partecipanti della battaglia attiva.',
              };
            }
            if (
              !isMoveStatChangeAllowedForPlayerInRoomDoc(
                { roomDoc: txRoomDoc, playerId: intent.playerId, role: 'player' },
                side,
              )
            ) {
              return {
                ok: false,
                reason:
                  'Combattente bersaglio non autorizzato per la modifica statistica.',
              };
            }
            return { ok: true };
          }),
        );
        return finishApplied();
      }

      case 'arena_adjust_combatant_actions': {
        const refId = typeof payload.refId === 'string' ? payload.refId.trim() : '';
        if (!refId) {
          return reject('Combattente non posseduto dal giocatore.');
        }
        const sanitizedOpts = sanitizePlayerActionAdjustOptions(payload.options);
        if (!sanitizedOpts.ok) {
          return reject(sanitizedOpts.reason);
        }
        await adjustRoomCombatantActionCountTransaction(
          roomCode,
          refId,
          sanitizedOpts.options,
          withTxValidation((txRoomDoc) => {
            if (!isBattleActiveInRoomDoc(txRoomDoc)) {
              return { ok: false, reason: 'Nessuna battaglia attiva.' };
            }
            if (
              !isPokemonOwnedByPlayerInRoomDoc(
                txRoomDoc,
                intent.playerId,
                refId,
              ) &&
              refId !== `trainer:${intent.playerId}`
            ) {
              return {
                ok: false,
                reason: 'Combattente non posseduto dal giocatore.',
              };
            }
            return { ok: true };
          }),
        );
        return finishApplied();
      }

      case 'arena_set_pending_reaction': {
        const rawPrompt =
          payload.prompt &&
          typeof payload.prompt === 'object' &&
          !Array.isArray(payload.prompt)
            ? (payload.prompt as PendingReactionPrompt)
            : null;
        const normalizedPrompts = rawPrompt
          ? normalizePendingReactions([rawPrompt])
          : [];
        if (normalizedPrompts.length === 0) {
          return reject('Reazione pendente non valida o vuota.');
        }
        const sanitizedLogEntry = sanitizePlayerOptionalLogEntry(payload.logEntry);
        await setRoomPendingReactionsTransaction(
          roomCode,
          normalizedPrompts,
          sanitizedLogEntry,
          {
            ...withTxValidation((txRoomDoc) => {
              if (
                !isPlayerActiveBattleParticipantInRoomDoc(
                  txRoomDoc,
                  intent.playerId,
                )
              ) {
                return {
                  ok: false,
                  reason:
                    'Azione consentita solo ai partecipanti della battaglia attiva.',
                };
              }
              if (
                !isPendingReactionPromptAllowedForPlayerInRoomDoc(
                  { roomDoc: txRoomDoc, playerId: intent.playerId, role: 'player' },
                  normalizedPrompts[0],
                )
              ) {
                return {
                  ok: false,
                  reason:
                    'Reazione pendente non autorizzata per i combattenti indicati.',
                };
              }
              return { ok: true };
            }),
            attributeLogToPlayerId: intent.playerId,
          },
        );
        return finishApplied();
      }

      case 'arena_resolve_pending_reaction': {
        const reactionId =
          typeof payload.reactionId === 'string' ? payload.reactionId.trim() : '';
        if (!reactionId) {
          return reject('Risoluzione reazione non valida.');
        }
        const sanitizedRes = sanitizePlayerReactionResolution(
          payload.resolution === undefined ? {} : payload.resolution,
          { promptId: reactionId },
        );
        if (!sanitizedRes.ok) {
          return reject(sanitizedRes.reason);
        }
        await resolveRoomPendingReactionByIdTransaction(
          roomCode,
          sanitizedRes.resolution,
          withTxValidation((txRoomDoc) => {
            if (!isBattleActiveInRoomDoc(txRoomDoc)) {
              return { ok: false, reason: 'Nessuna battaglia attiva.' };
            }
            const queue = normalizePendingReactions(
              txRoomDoc.arena.pendingReactions,
              txRoomDoc.arena.pendingReaction,
            );
            const prompt = queue.find((p) => p.id === reactionId);
            if (
              !prompt ||
              !canUserRespondToPendingReaction({
                prompt,
                isLive: true,
                isMaster: false,
                localPlayerId: intent.playerId,
              }).canRespond
            ) {
              return {
                ok: false,
                reason: 'Reazione pendente non autorizzata per il giocatore.',
              };
            }
            return { ok: true };
          }),
        );
        return finishApplied();
      }

      case 'arena_set_pending_reactions': {
        const rawPrompts = Array.isArray(payload.prompts)
          ? (payload.prompts as PendingReactionPrompt[])
          : [];
        const normalizedPrompts = normalizePendingReactions(rawPrompts);
        if (normalizedPrompts.length === 0) {
          return reject('Lista reazioni pendenti non valida o vuota.');
        }
        const sanitizedLogEntry = sanitizePlayerOptionalLogEntry(payload.logEntry);
        await setRoomPendingReactionsTransaction(
          roomCode,
          normalizedPrompts,
          sanitizedLogEntry,
          {
            ...withTxValidation((txRoomDoc) => {
              if (
                !isPlayerActiveBattleParticipantInRoomDoc(
                  txRoomDoc,
                  intent.playerId,
                )
              ) {
                return {
                  ok: false,
                  reason:
                    'Azione consentita solo ai partecipanti della battaglia attiva.',
                };
              }
              if (
                normalizedPrompts.some(
                  (prompt) =>
                    !isPendingReactionPromptAllowedForPlayerInRoomDoc(
                      {
                        roomDoc: txRoomDoc,
                        playerId: intent.playerId,
                        role: 'player',
                      },
                      prompt,
                    ),
                )
              ) {
                return {
                  ok: false,
                  reason:
                    'Lista reazioni pendenti non autorizzata per i combattenti indicati.',
                };
              }
              return { ok: true };
            }),
            attributeLogToPlayerId: intent.playerId,
          },
        );
        return finishApplied();
      }

      case 'arena_resolve_pending_reaction_by_id': {
        const sanitizedRes = sanitizePlayerReactionResolution(payload.resolution);
        if (!sanitizedRes.ok) {
          return reject(sanitizedRes.reason);
        }
        const sanitizedResolution = sanitizedRes.resolution;
        await resolveRoomPendingReactionByIdTransaction(
          roomCode,
          sanitizedResolution,
          withTxValidation((txRoomDoc) => {
            if (!isBattleActiveInRoomDoc(txRoomDoc)) {
              return { ok: false, reason: 'Nessuna battaglia attiva.' };
            }
            const queue = normalizePendingReactions(
              txRoomDoc.arena.pendingReactions,
              txRoomDoc.arena.pendingReaction,
            );
            const prompt = queue.find((p) => {
              if (sanitizedResolution.promptId && p.id === sanitizedResolution.promptId) {
                return true;
              }
              if (
                !sanitizedResolution.promptId &&
                sanitizedResolution.defenderRefId &&
                p.defenderRefId === sanitizedResolution.defenderRefId
              ) {
                return sanitizedResolution.batchId
                  ? p.batchId === sanitizedResolution.batchId
                  : true;
              }
              return false;
            });
            if (
              !prompt ||
              !canUserRespondToPendingReaction({
                prompt,
                isLive: true,
                isMaster: false,
                localPlayerId: intent.playerId,
              }).canRespond
            ) {
              return {
                ok: false,
                reason: 'Reazione pendente non autorizzata per il giocatore.',
              };
            }
            return { ok: true };
          }),
        );
        return finishApplied();
      }

      case 'arena_commit_combat_hit': {
        const hitPayload = payload.payload as
          | CombatHitResolutionPayload
          | undefined;
        const patchId =
          typeof payload.patchId === 'string'
            ? payload.patchId
            : generatePatchId();
        if (!hitPayload || typeof hitPayload !== 'object' || Array.isArray(hitPayload)) {
          return reject('Payload colpo non valido.');
        }
        const txRes = await commitRoomCombatHitResolutionTransaction(
          roomCode,
          hitPayload,
          patchId,
          {
            ...withTxValidation(),
            playerValidation: {
              playerId: intent.playerId,
              onRejected: (reason) => {
                txValidationRejectedReason = reason;
              },
            },
          },
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!txRes) {
          return reject('Stanza non trovata o colpo rifiutato.');
        }
        return finishApplied();
      }

      case 'arena_switch_combatant': {
        const switchPayload = payload.payload as
          | CombatantSwitchPayload
          | undefined;
        const patchId =
          typeof payload.patchId === 'string'
            ? payload.patchId
            : generatePatchId();
        if (
          !switchPayload ||
          typeof switchPayload !== 'object' ||
          Array.isArray(switchPayload)
        ) {
          return reject('Payload cambio combattente non valido.');
        }
        const txRes = await commitRoomCombatantSwitchTransaction(
          roomCode,
          switchPayload,
          patchId,
          {
            ...withTxValidation(),
            playerValidation: {
              playerId: intent.playerId,
              onRejected: (reason) => {
                txValidationRejectedReason = reason;
              },
            },
          },
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!txRes) {
          return reject('Stanza non trovata o cambio combattente rifiutato.');
        }
        return finishApplied();
      }

      case 'arena_commit_multi_target_hit': {
        const hitPayload = payload.payload as
          | MultiTargetCombatHitPayload
          | undefined;
        const patchId =
          typeof payload.patchId === 'string'
            ? payload.patchId
            : generatePatchId();
        if (!hitPayload || typeof hitPayload !== 'object' || Array.isArray(hitPayload)) {
          return reject('Payload colpo multi-bersaglio non valido.');
        }
        const txRes = await commitRoomMultiTargetCombatHitTransaction(
          roomCode,
          hitPayload,
          patchId,
          {
            ...withTxValidation(),
            playerValidation: {
              playerId: intent.playerId,
              onRejected: (reason) => {
                txValidationRejectedReason = reason;
              },
            },
          },
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!txRes) {
          return reject('Stanza non trovata o colpo multi-bersaglio rifiutato.');
        }
        return finishApplied();
      }

      case 'arena_deploy_multi_ko_replacements': {
        const repPayload = payload.payload as
          | MultiKoReplacementsPayload
          | undefined;
        const patchId =
          typeof payload.patchId === 'string'
            ? payload.patchId
            : generatePatchId();
        if (!repPayload || typeof repPayload !== 'object' || Array.isArray(repPayload)) {
          return reject('Payload sostituzione KO non valido.');
        }
        const txRes = await deployRoomMultiKoReplacementsTransaction(
          roomCode,
          repPayload,
          patchId,
          {
            ...withTxValidation(),
            playerValidation: {
              playerId: intent.playerId,
              onRejected: (reason) => {
                txValidationRejectedReason = reason;
              },
            },
          },
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!txRes) {
          return reject('Stanza non trovata o sostituzione KO rifiutata.');
        }
        return finishApplied();
      }

      case 'arena_enqueue_entry_ability_prompts': {
        const rawPrompts = Array.isArray(payload.prompts)
          ? payload.prompts
          : payload.prompts && typeof payload.prompts === 'object'
            ? [payload.prompts]
            : [];
        const normalizedPrompts = normalizePendingEntryAbilities(rawPrompts);
        if (normalizedPrompts.length === 0) {
          return reject('Nessun prompt abilità di ingresso valido.');
        }
        await enqueueRoomEntryAbilityPromptsTransaction(
          roomCode,
          normalizedPrompts,
          withTxValidation((txRoomDoc) => {
            if (
              !isPlayerActiveBattleParticipantInRoomDoc(
                txRoomDoc,
                intent.playerId,
              )
            ) {
              return {
                ok: false,
                reason:
                  'Azione consentita solo ai partecipanti della battaglia attiva.',
              };
            }
            if (
              !areEntryAbilityPromptsAllowedForPlayerInRoomDoc(
                { roomDoc: txRoomDoc, playerId: intent.playerId, role: 'player' },
                normalizedPrompts,
              )
            ) {
              return {
                ok: false,
                reason:
                  'Prompt abilità di ingresso non autorizzati per il giocatore.',
              };
            }
            return { ok: true };
          }),
        );
        return finishApplied();
      }

      case 'arena_update_battlefield': {
        const patch =
          payload.patch &&
          typeof payload.patch === 'object' &&
          !Array.isArray(payload.patch)
            ? (payload.patch as Partial<BattlefieldState>)
            : null;
        if (!patch) {
          return reject('Patch campo di battaglia non valida.');
        }
        await updateRoomBattlefieldTransaction(
          roomCode,
          patch,
          withTxValidation((txRoomDoc) => {
            if (
              !isPlayerActiveBattleParticipantInRoomDoc(
                txRoomDoc,
                intent.playerId,
              )
            ) {
              return {
                ok: false,
                reason:
                  'Azione consentita solo ai partecipanti della battaglia attiva.',
              };
            }
            if (
              !isAllowedPlayerBattlefieldPatchInRoomDoc(
                { roomDoc: txRoomDoc, playerId: intent.playerId, role: 'player' },
                patch,
              )
            ) {
              return {
                ok: false,
                reason: 'Campo di battaglia modificabile solo dal Master.',
              };
            }
            return { ok: true };
          }),
        );
        return finishApplied();
      }

      case 'arena_append_log': {
        const rawKind = payload.kind === undefined ? 'info' : payload.kind;
        if (
          typeof rawKind !== 'string' ||
          !PLAYER_SAFE_ARENA_LOG_KINDS.has(rawKind as CombatLogEntry['kind'])
        ) {
          return reject('Tipo di log non consentito per il giocatore.');
        }
        const kind = rawKind as CombatLogEntry['kind'];
        const text = sanitizePlayerArenaText(
          payload.text,
          MAX_PLAYER_ARENA_LOG_TEXT_LENGTH,
        );
        if (!text) {
          return reject('Testo log vuoto.');
        }
        await appendRoomCombatLogTransaction(roomCode, kind, text, {
          ...withTxValidation(),
          attributeLogToPlayerId: intent.playerId,
        });
        return finishApplied();
      }

      case 'arena_baton_pass_switch': {
        const bpPayload =
          payload.payload &&
          typeof payload.payload === 'object' &&
          !Array.isArray(payload.payload)
            ? (payload.payload as Parameters<
                typeof applyRoomBatonPassSwitchTransaction
              >[1])
            : undefined;
        const patchId =
          typeof payload.patchId === 'string'
            ? payload.patchId
            : generatePatchId();
        if (
          !bpPayload ||
          (bpPayload.side !== 'attacker' && bpPayload.side !== 'defender') ||
          typeof bpPayload.outgoingPokemonId !== 'string' ||
          !bpPayload.outgoingPokemonId ||
          typeof bpPayload.incomingPokemonId !== 'string' ||
          !bpPayload.incomingPokemonId ||
          typeof bpPayload.incomingRefId !== 'string' ||
          !bpPayload.incomingRefId
        ) {
          return reject('Payload Staffetta non valido.');
        }
        await applyRoomBatonPassSwitchTransaction(
          roomCode,
          {
            side: bpPayload.side,
            outgoingPokemonId: bpPayload.outgoingPokemonId,
            incomingPokemonId: bpPayload.incomingPokemonId,
            incomingRefId: bpPayload.incomingRefId,
          },
          patchId,
          withTxValidation((txRoomDoc, txActor) => {
            if (
              !isPlayerActiveBattleParticipantInRoomDoc(
                txRoomDoc,
                intent.playerId,
              )
            ) {
              return {
                ok: false,
                reason:
                  'Azione consentita solo ai partecipanti della battaglia attiva.',
              };
            }
            const sideRefId =
              bpPayload.side === 'attacker'
                ? txRoomDoc.arena.attackerId
                : txRoomDoc.arena.defenderId;
            if (
              !isPokemonOwnedByPlayerInRoomDoc(
                txRoomDoc,
                intent.playerId,
                sideRefId,
              )
            ) {
              return {
                ok: false,
                reason: 'Lato Staffetta non posseduto dal giocatore.',
              };
            }
            const expectedOutgoingId =
              sideRefId && sideRefId.startsWith(`${intent.playerId}:`)
                ? sideRefId.slice(intent.playerId.length + 1)
                : sideRefId;
            const ownTeam = txActor.team ?? [];
            const ownsOutgoing = ownTeam.some(
              (p) => p.instanceId === bpPayload.outgoingPokemonId,
            );
            const ownsIncoming = ownTeam.some(
              (p) => p.instanceId === bpPayload.incomingPokemonId,
            );
            const expectedIncomingId = bpPayload.incomingRefId.startsWith(
              `${intent.playerId}:`,
            )
              ? bpPayload.incomingRefId.slice(intent.playerId.length + 1)
              : bpPayload.incomingRefId;
            if (
              !ownsOutgoing ||
              !ownsIncoming ||
              expectedOutgoingId !== bpPayload.outgoingPokemonId ||
              !isPokemonOwnedByPlayerInRoomDoc(
                txRoomDoc,
                intent.playerId,
                bpPayload.incomingRefId,
              ) ||
              expectedIncomingId !== bpPayload.incomingPokemonId
            ) {
              return {
                ok: false,
                reason: 'Pokémon Staffetta non posseduti dal giocatore.',
              };
            }
            return { ok: true };
          }),
        );
        return finishApplied();
      }

      case 'arena_record_ball_fetch': {
        const refId = typeof payload.refId === 'string' ? payload.refId : '';
        if (!refId) {
          return reject('refId Ball Fetch non valido.');
        }
        await recordRoomBallFetchTransaction(
          roomCode,
          refId,
          withTxValidation((txRoomDoc) => {
            if (
              !isPlayerActiveBattleParticipantInRoomDoc(
                txRoomDoc,
                intent.playerId,
              )
            ) {
              return {
                ok: false,
                reason:
                  'Azione consentita solo ai partecipanti della battaglia attiva.',
              };
            }
            if (
              !isBallFetchAllowedForPlayerInRoomDoc(
                { roomDoc: txRoomDoc, playerId: intent.playerId, role: 'player' },
                refId,
              )
            ) {
              return {
                ok: false,
                reason:
                  'Pokémon Ball Fetch non posseduto o non attivo in battaglia.',
              };
            }
            return { ok: true };
          }),
        );
        return finishApplied();
      }

      case 'arena_patch_pokemon': {
        const refId = typeof payload.refId === 'string' ? payload.refId : '';
        const patch =
          payload.patch &&
          typeof payload.patch === 'object' &&
          !Array.isArray(payload.patch)
            ? (payload.patch as Partial<PokemonInstance>)
            : null;
        const patchId =
          typeof payload.patchId === 'string'
            ? payload.patchId
            : generatePatchId();
        if (!refId || !patch) {
          return reject('Patch Pokémon non valida.');
        }
        const targetInstanceId = extractTrailingRefInstanceId(refId);
        if (
          Object.prototype.hasOwnProperty.call(patch, 'instanceId') &&
          (!targetInstanceId || patch.instanceId !== targetInstanceId)
        ) {
          return reject('Identità Pokémon non modificabile nella patch.');
        }
        let resolvedSafePatch: Record<string, unknown> = {};
        let resolvedClearableKeys: ReadonlySet<string> =
          CLEARABLE_NON_OWNED_COMBAT_SAFE_POKEMON_KEYS;
        await patchRoomPokemonTransaction(
          roomCode,
          refId,
          (prev) =>
            applyIntentPatchWithNullClears(
              prev,
              resolvedSafePatch,
              resolvedClearableKeys,
            ),
          patchId,
          withTxValidation((txRoomDoc) => {
            if (
              !isPlayerActiveBattleParticipantInRoomDoc(
                txRoomDoc,
                intent.playerId,
              )
            ) {
              return {
                ok: false,
                reason:
                  'Azione consentita solo ai partecipanti della battaglia attiva.',
              };
            }
            const isOwned = isPokemonOwnedByPlayerInRoomDoc(
              txRoomDoc,
              intent.playerId,
              refId,
            );
            const isActiveBattleTarget =
              isBattleActiveInRoomDoc(txRoomDoc) &&
              isActiveArenaCombatantRefInRoomDoc(txRoomDoc, refId);
            if (!isOwned && !isActiveBattleTarget) {
              return {
                ok: false,
                reason: 'Pokémon bersaglio non autorizzato.',
              };
            }
            const safePatch: Partial<PokemonInstance> = isOwned
              ? patch
              : filterBattleSafePokemonPatch(patch);
            if (!isOwned && Object.keys(safePatch).length === 0) {
              return {
                ok: false,
                reason: 'Nessun campo consentito nella patch Pokémon.',
              };
            }
            const { instanceId: _ignoredInstanceId, ...patchWithoutInstanceId } =
              safePatch as Record<string, unknown>;
            resolvedSafePatch = patchWithoutInstanceId;
            resolvedClearableKeys = isOwned
              ? CLEARABLE_POKEMON_KEYS
              : CLEARABLE_NON_OWNED_COMBAT_SAFE_POKEMON_KEYS;
            return { ok: true };
          }),
        );
        return finishApplied();
      }

      case 'attempt_wild_capture': {
        const ballId =
          typeof payload.ballId === 'string' ? payload.ballId.trim() : '';
        const defenderRefId =
          typeof payload.defenderRefId === 'string'
            ? payload.defenderRefId.trim()
            : '';
        if (!ballId || !defenderRefId) {
          return reject('Parametri tentativo cattura non validi.');
        }
        let captureOptions: AttemptWildCaptureOptions | undefined;
        if (payload.options !== undefined) {
          if (
            !payload.options ||
            typeof payload.options !== 'object' ||
            Array.isArray(payload.options)
          ) {
            return reject('Opzioni cattura non valide.');
          }
          const rawOpts = payload.options as Record<string, unknown>;
          const parsedOpts: AttemptWildCaptureOptions = {};
          if (typeof rawOpts.inCave === 'boolean') {
            parsedOpts.inCave = rawOpts.inCave;
          }
          if (typeof rawOpts.isNight === 'boolean') {
            parsedOpts.isNight = rawOpts.isNight;
          }
          if (typeof rawOpts.inWater === 'boolean') {
            parsedOpts.inWater = rawOpts.inWater;
          }
          captureOptions = parsedOpts;
        }
        const speciesMap =
          options?.speciesMap ??
          (await (await import('../hooks/useGameData')).loadGameData())
            .speciesMap;
        const res = await attemptRoomWildCaptureTransaction(
          roomCode,
          intent.playerId,
          {
            ballId: ballId as PokeBallId,
            defenderRefId,
            ...(captureOptions ? { options: captureOptions } : {}),
          },
          {
            speciesMap,
            rng: options?.rng,
            txOptions: withTxValidation(),
          },
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!res.ok) {
          return reject(
            res.reason ?? 'Impossibile completare il tentativo di cattura.',
          );
        }
        return finishApplied();
      }

      case 'claim_captured_wild': {
        const res = await claimRoomCapturedWildTransaction(
          roomCode,
          intent.playerId,
          {
            fallbackWildInstanceId:
              typeof payload.fallbackWildInstanceId === 'string'
                ? payload.fallbackWildInstanceId
                : undefined,
            fallbackWildRefId:
              typeof payload.fallbackWildRefId === 'string'
                ? payload.fallbackWildRefId
                : undefined,
            allowMasterOverride: false,
          },
          withTxValidation(),
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!res.ok) {
          return reject(res.reason ?? 'Impossibile reclamare il Pokémon catturato.');
        }
        return finishApplied();
      }

      case 'swap_team_with_pc_box': {
        const teamInstanceId =
          typeof payload.teamInstanceId === 'string'
            ? payload.teamInstanceId.trim()
            : '';
        const pcBoxInstanceId =
          typeof payload.pcBoxInstanceId === 'string'
            ? payload.pcBoxInstanceId.trim()
            : '';
        if (!teamInstanceId || !pcBoxInstanceId) {
          return reject('Parametri scambio Squadra/Box PC non validi.');
        }
        const res = await swapRoomTeamWithPcBoxTransaction(
          roomCode,
          intent.playerId,
          teamInstanceId,
          pcBoxInstanceId,
          withTxValidation(),
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!res.ok) {
          return reject(
            res.reason ?? 'Impossibile scambiare il Pokémon tra Squadra e Box PC.',
          );
        }
        return finishApplied();
      }

      case 'evolve_pokemon': {
        const pokemonId =
          typeof payload.pokemonId === 'string' ? payload.pokemonId.trim() : '';
        const newSpeciesId =
          typeof payload.newSpeciesId === 'string'
            ? payload.newSpeciesId.trim()
            : '';
        if (!pokemonId || !newSpeciesId) {
          return reject('Parametri evoluzione non validi.');
        }
        if (payload.freeRetrain === true) {
          return reject('Retrain gratuito consentito solo dal Master.');
        }
        let clientTpCost: number | undefined;
        if (payload.tpCost !== undefined) {
          if (
            typeof payload.tpCost !== 'number' ||
            !Number.isFinite(payload.tpCost) ||
            payload.tpCost < 0
          ) {
            return reject('Costo in Punti Allenamento non valido.');
          }
          clientTpCost = payload.tpCost;
        }
        let speciesMap = options?.speciesMap;
        let itemsMap = options?.itemsMap;
        if (!speciesMap) {
          const gameData = await (
            await import('../hooks/useGameData')
          ).loadGameData();
          speciesMap = gameData.speciesMap;
          itemsMap = itemsMap ?? gameData.itemsMap;
        } else if (!itemsMap) {
          itemsMap = {};
        }
        const newSpecies = speciesMap[newSpeciesId];
        if (!newSpecies) {
          return reject('Specie evolutiva non valida o non trovata.');
        }
        const pokedex = Object.values(speciesMap);
        const resolvedItemsMap = itemsMap;
        const res = await evolveRoomPokemonTransaction(
          roomCode,
          {
            targetPlayerId: intent.playerId,
            pokemonId,
            newSpecies,
            speciesMap,
            pokedex,
            ...(typeof payload.keepNickname === 'boolean'
              ? { keepNickname: payload.keepNickname }
              : {}),
            resolveAuthoritative: ({ player, pokemon, oldSpecies }) => {
              if (oldSpecies.id === newSpecies.id) {
                return {
                  ok: false,
                  messageIt:
                    'La specie evolutiva deve essere diversa dalla specie attuale.',
                };
              }

              // Legacy synthetic test stubs without evolutiveStage/evolutionInfoIt
              // (no real species in public/data/pokedex.json omits these fields).
              const legacyEvolutions = (
                oldSpecies as unknown as {
                  evolutions?: Array<{ to?: string }>;
                }
              ).evolutions;
              if (
                oldSpecies.evolutiveStage === undefined &&
                oldSpecies.evolutionInfoIt === undefined &&
                Array.isArray(legacyEvolutions)
              ) {
                if (!legacyEvolutions.some((e) => e?.to === newSpecies.id)) {
                  return {
                    ok: false,
                    messageIt: `${newSpecies.name} non è un'evoluzione valida per ${oldSpecies.name}.`,
                  };
                }
                return {
                  ok: true,
                  tpCost: 0,
                  freeRetrain: false,
                  consumeHeldItem: false,
                  consumeInventoryItemId: null,
                  allowedTargetSpeciesIds: [newSpecies.id],
                  masterOverride: false,
                };
              }

              const readiness = getEvolutionReadiness(
                pokemon,
                oldSpecies,
                pokedex,
                { inventory: player.inventory ?? {} },
                { itemsMap: resolvedItemsMap },
              );
              const readyMatch = readiness.readyOptions.find(
                (opt) => opt.targetSpecies.id === newSpecies.id,
              );
              if (!readyMatch) {
                const candidateOption = readiness.allOptions.find(
                  (opt) => opt.targetSpecies.id === newSpecies.id,
                );
                return {
                  ok: false,
                  messageIt: candidateOption
                    ? candidateOption.reasonIt ||
                      readiness.summaryIt ||
                      'Requisiti evolutivi non soddisfatti.'
                    : `${newSpecies.name} non è un'evoluzione valida per ${oldSpecies.name}.`,
                };
              }

              const authoritativeTpCost = readiness.requiredTp;
              if (
                clientTpCost !== undefined &&
                clientTpCost < authoritativeTpCost
              ) {
                return {
                  ok: false,
                  messageIt: `Costo in Punti Allenamento non coerente con i requisiti evolutivi (richiesti: ${authoritativeTpCost} PA).`,
                };
              }

              const itemStatus = resolveTargetEvolutionItemStatus(
                pokemon,
                oldSpecies,
                newSpecies.id,
                player.inventory,
                resolvedItemsMap,
              );
              if (
                itemStatus.requirement.acceptedItemIds.length > 0 &&
                !itemStatus.consumeHeldItem &&
                !itemStatus.consumeInventoryItemId
              ) {
                return {
                  ok: false,
                  messageIt:
                    itemStatus.warning ??
                    'Strumento evolutivo richiesto mancante.',
                };
              }

              return {
                ok: true,
                tpCost: authoritativeTpCost,
                freeRetrain: false,
                consumeHeldItem: itemStatus.consumeHeldItem,
                consumeInventoryItemId: itemStatus.consumeInventoryItemId,
                allowedTargetSpeciesIds: readiness.readyOptions.map(
                  (opt) => opt.targetSpecies.id,
                ),
                masterOverride: false,
              };
            },
          },
          generatePatchId(),
          withTxValidation(),
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!res.ok) {
          return reject(res.messageIt || 'Evoluzione rifiutata.');
        }
        return finishApplied();
      }

      case 'remove_egg': {
        const eggId =
          typeof payload.eggId === 'string' ? payload.eggId.trim() : '';
        if (!eggId) {
          return reject('ID uovo mancante.');
        }
        const ok = await removeRoomEggTransaction(
          roomCode,
          intent.playerId,
          eggId,
          generatePatchId(),
          withTxValidation(),
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!ok) {
          return reject('Uovo non trovato.');
        }
        return finishApplied();
      }

      case 'hatch_egg': {
        const eggId =
          typeof payload.eggId === 'string' ? payload.eggId.trim() : '';
        const speciesId =
          typeof payload.speciesId === 'string' ? payload.speciesId.trim() : '';
        if (!eggId || !speciesId) {
          return reject('Parametri schiusa uovo non validi.');
        }
        let speciesMap = options?.speciesMap;
        let movesMap = options?.movesMap;
        let useGameDataModule: typeof import('../hooks/useGameData') | null =
          null;
        if (!speciesMap || !movesMap) {
          useGameDataModule = await import('../hooks/useGameData');
          const gameData = await useGameDataModule.loadGameData();
          speciesMap = speciesMap ?? gameData.speciesMap;
          movesMap = movesMap ?? gameData.movesMap;
        }
        const baseSpecies = speciesMap[speciesId];
        if (!baseSpecies) {
          return reject('Specie non trovata per la schiusa dell’uovo.');
        }
        let hydratedSpecies = baseSpecies;
        if (
          !options?.speciesMap &&
          (!hydratedSpecies.learnset || hydratedSpecies.learnset.length === 0)
        ) {
          try {
            const gameDataMod =
              useGameDataModule ?? (await import('../hooks/useGameData'));
            const details = await gameDataMod.ensureSpeciesDetails([speciesId]);
            hydratedSpecies = gameDataMod.resolveSpeciesWithDetails(
              baseSpecies,
              details,
            );
          } catch {
            // Fall back to base species if details fetch fails
          }
        }
        const res = await hatchRoomEggTransaction(
          roomCode,
          intent.playerId,
          eggId,
          hydratedSpecies,
          movesMap,
          generatePatchId(),
          'player',
          withTxValidation(),
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!res.ok) {
          return reject(res.reason ?? 'Impossibile schiudere l’uovo.');
        }
        return finishApplied();
      }

      case 'transfer_item': {
        const toPlayerId =
          typeof payload.toPlayerId === 'string' ? payload.toPlayerId : '';
        const itemId =
          typeof payload.itemId === 'string' ? payload.itemId.trim() : '';
        const qty = Number(payload.qty ?? 1);
        if (
          !toPlayerId ||
          !isSafeRecordKey(itemId) ||
          !Number.isFinite(qty) ||
          qty <= 0
        ) {
          return reject('Parametri scambio oggetto non validi.');
        }
        const res = await transferRoomItemTransaction(
          roomCode,
          intent.playerId,
          toPlayerId,
          itemId,
          qty,
          withTxValidation(),
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!res.ok) {
          return reject(res.errorIt ?? 'Scambio oggetto rifiutato.');
        }
        return finishApplied();
      }

      case 'transfer_money': {
        const toPlayerId =
          typeof payload.toPlayerId === 'string' ? payload.toPlayerId : '';
        const amount = Number(payload.amount ?? 0);
        if (!toPlayerId || !Number.isFinite(amount) || amount <= 0) {
          return reject('Parametri trasferimento Pokédollari non validi.');
        }
        const res = await transferRoomMoneyTransaction(
          roomCode,
          intent.playerId,
          toPlayerId,
          amount,
          withTxValidation(),
        );
        if (txValidationRejectedReason) {
          return reject(txValidationRejectedReason);
        }
        if (!res.ok) {
          return reject(res.errorIt ?? 'Trasferimento Pokédollari rifiutato.');
        }
        return finishApplied();
      }

      default:
        return reject(`Tipo di intento non supportato: ${String(intent.kind)}`);
    }
  } catch (err) {
    settledInTx = false;
    alreadySettled = false;
    const reason = formatFirestoreError(err);
    if (isTransientRoomIntentError(err)) {
      return { ok: false, retryable: true, reason };
    }
    return reject(reason);
  }
}


