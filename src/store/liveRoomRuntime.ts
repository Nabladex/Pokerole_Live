import { ensureFirebaseAuth, getCurrentAuthUid } from '../services/firebase';
import { createDefaultTurnTracker } from '../engine/turnTrackerDefaults';
import type {
  BattlefieldState,
  CombatLogEntry,
  DetailedStatModifiers,
  MapToken,
  PendingReactionPrompt,
  PokemonEgg,
  PokemonInstance,
  RoomMapAssetDocument,
  RoomMapSecretsDocument,
  RoomMapState,
  StatModifiers,
} from '../types';
import { useGameStore } from './useGameStore';
import {
  createClearedBattlefield,
  createEmptyLiveBattle,
  extractTrainerSheetFromTrainer,
  generatePatchId,
  makeCombatantRef,
  normalizeRoomCode,
  type RoomConnectionStatus,
  type RoomPlayerEntry,
  type RoomRole,
} from '../services/roomHelpers/shared';
import {
  normalizeMasterRequest,
  normalizePcBox,
  normalizePendingReactions,
} from '../services/roomHelpers/normalize';
import { createMasterActionRequest } from '../services/roomHelpers/requests';
import {
  MapAuthorizationError,
  applyClearMapTokens,
  applyGuardedPlayerPingMutation,
  applyMapPing,
  applyMoveMapToken,
  applyPatchMapToken,
  applyResetMapTurns,
  applySetActiveMapTurn,
  applyStepMapTurnBackward,
  applyUpsertMapToken,
  applyUpsertMapTokensBatch,
  normalizeRoomMapState,
  validateAndApplyPlayerTokenMutation,
  type MapMutationActor,
} from '../services/roomHelpers/map';
import { exportLiveRoomSnapshotJson } from '../services/roomHelpers/snapshot';
import type { CaughtPokemonDestination } from '../services/roomHelpers/players';
import type {
  RoomBagItemPayload,
  RoomMedicineTreatmentPayload,
  RoomVitaminPayload,
} from '../services/roomHelpers/progression';
import { sanitizeModifierChannelsByRefId } from '../services/roomHelpers/numericGuards';
import {
  MASTER_NAME_RESERVED_ERROR,
  PLAYER_SYNC_DATA_FIELDS,
  PendingSeatReclaimError,
  areSyncValuesEqual,
  buildPlayerSyncSubcollectionFields,
  deriveAuthoritativeRoomRole,
  fetchRoomMapAsset,
  formatFirestoreError,
  hasHostAuthUidMismatch,
  isRoomSizeOrImageLimitError,
  joinLiveRoom,
  submitRoomIntent,
  subscribeToRoom,
  subscribeToRoomPlayers,
  syncPlayerEntry,
  updateOwnPlayerEntryTransaction,
  type PlayerSyncDataField,
  type RoomIntentDocument,
} from '../services/roomClientService';
import type { RoomMapAction } from '../services/roomMasterService';

type RoomMasterServiceModule = typeof import('../services/roomMasterService');
type RoomSceneHelpersModule = typeof import('../services/roomHelpers/scene');
type RoomPlayersHelpersModule = typeof import('../services/roomHelpers/players');
type RoomProgressionHelpersModule = typeof import('../services/roomHelpers/progression');
type RoomCombatValidationHelpersModule = typeof import('../services/roomHelpers/combatValidation');
type RoomArenaIntentPolicyModule = typeof import('../services/roomHelpers/arenaIntentPolicy');
type TurnTrackerHelpersModule = Pick<
  typeof import('../services/roomHelpers/combat'),
  'canUserRespondToPendingReaction'
>;

let loadedRoomMasterService: RoomMasterServiceModule | null = null;
let roomMasterServicePromise: Promise<RoomMasterServiceModule> | null = null;

async function loadRoomMasterService(): Promise<RoomMasterServiceModule> {
  if (loadedRoomMasterService) return loadedRoomMasterService;
  if (roomMasterServicePromise) return roomMasterServicePromise;

  roomMasterServicePromise = import('../services/roomMasterService')
    .then((mod) => {
      loadedRoomMasterService = mod;
      return mod;
    })
    .catch((err: unknown) => {
      roomMasterServicePromise = null;
      throw err;
    });

  return roomMasterServicePromise;
}

let loadedRoomSceneHelpers: RoomSceneHelpersModule | null = null;
let roomSceneHelpersPromise: Promise<RoomSceneHelpersModule> | null = null;

async function loadRoomSceneHelpers(): Promise<RoomSceneHelpersModule> {
  if (loadedRoomSceneHelpers) return loadedRoomSceneHelpers;
  if (roomSceneHelpersPromise) return roomSceneHelpersPromise;

  roomSceneHelpersPromise = import('../services/roomHelpers/scene')
    .then((mod) => {
      loadedRoomSceneHelpers = mod;
      return mod;
    })
    .catch((err: unknown) => {
      roomSceneHelpersPromise = null;
      throw err;
    });

  return roomSceneHelpersPromise;
}

let loadedRoomPlayersHelpers: RoomPlayersHelpersModule | null = null;
let roomPlayersHelpersPromise: Promise<RoomPlayersHelpersModule> | null = null;

async function loadRoomPlayersHelpers(): Promise<RoomPlayersHelpersModule> {
  if (loadedRoomPlayersHelpers) return loadedRoomPlayersHelpers;
  if (roomPlayersHelpersPromise) return roomPlayersHelpersPromise;

  roomPlayersHelpersPromise = import('../services/roomHelpers/players')
    .then((mod) => {
      loadedRoomPlayersHelpers = mod;
      return mod;
    })
    .catch((err: unknown) => {
      roomPlayersHelpersPromise = null;
      throw err;
    });

  return roomPlayersHelpersPromise;
}

let loadedRoomProgressionHelpers: RoomProgressionHelpersModule | null = null;
let roomProgressionHelpersPromise: Promise<RoomProgressionHelpersModule> | null = null;

async function loadRoomProgressionHelpers(): Promise<RoomProgressionHelpersModule> {
  if (loadedRoomProgressionHelpers) return loadedRoomProgressionHelpers;
  if (roomProgressionHelpersPromise) return roomProgressionHelpersPromise;

  roomProgressionHelpersPromise = import('../services/roomHelpers/progression')
    .then((mod) => {
      loadedRoomProgressionHelpers = mod;
      return mod;
    })
    .catch((err: unknown) => {
      roomProgressionHelpersPromise = null;
      throw err;
    });

  return roomProgressionHelpersPromise;
}

let loadedCombatValidationHelpers: {
  validation: RoomCombatValidationHelpersModule;
  policy: RoomArenaIntentPolicyModule;
} | null = null;
let combatValidationHelpersPromise: Promise<{
  validation: RoomCombatValidationHelpersModule;
  policy: RoomArenaIntentPolicyModule;
}> | null = null;

async function loadCombatValidationHelpers(): Promise<{
  validation: RoomCombatValidationHelpersModule;
  policy: RoomArenaIntentPolicyModule;
}> {
  if (loadedCombatValidationHelpers) return loadedCombatValidationHelpers;
  if (combatValidationHelpersPromise) return combatValidationHelpersPromise;

  combatValidationHelpersPromise = Promise.all([
    import('../services/roomHelpers/combatValidation'),
    import('../services/roomHelpers/arenaIntentPolicy'),
  ])
    .then(([validation, policy]) => {
      loadedCombatValidationHelpers = { validation, policy };
      return loadedCombatValidationHelpers;
    })
    .catch((err: unknown) => {
      combatValidationHelpersPromise = null;
      throw err;
    });

  return combatValidationHelpersPromise;
}

let loadedTurnTrackerHelpers: TurnTrackerHelpersModule | null = null;
let turnTrackerHelpersPromise: Promise<TurnTrackerHelpersModule> | null = null;

async function loadTurnTrackerHelpers(): Promise<TurnTrackerHelpersModule> {
  if (loadedTurnTrackerHelpers) return loadedTurnTrackerHelpers;
  if (turnTrackerHelpersPromise) return turnTrackerHelpersPromise;

  turnTrackerHelpersPromise = import('../services/roomHelpers/combat')
    .then((mod) => {
      loadedTurnTrackerHelpers = mod;
      return mod;
    })
    .catch((err: unknown) => {
      turnTrackerHelpersPromise = null;
      throw err;
    });

  return turnTrackerHelpersPromise;
}

import {
  applyRemotePlayerSnapshotToGameStore,
  isLocalSyncSuppressed,
  runWithSuppressedLocalSync,
  useRoomStore,
  type MapAssetLoadStatus,
  type RoomStoreState,
} from './useRoomStore';
import {
  applyPlayersSnapshotToCoordinator,
  applyRootSnapshotToCoordinator,
  createInitialRoomSnapshotCoordinatorState,
  mergeMasterMapStateMemoized,
  reconcileRoomSnapshots,
  resetMasterMapMergeCache,
  type RemoteSelfSource,
  type RoomSnapshotCoordinatorState,
} from './roomSnapshotCoordinator';

let unsubscribeRoom: (() => void) | null = null;
let unsubscribePlayers: (() => void) | null = null;
let unsubscribeIntents: (() => void) | null = null;
let unsubscribeMasterMapSecrets: (() => void) | null = null;
let unsubscribeLocalStore: (() => void) | null = null;
let roomSnapshotCoordinatorState: RoomSnapshotCoordinatorState =
  createInitialRoomSnapshotCoordinatorState();
let latestRemoteSelfSource: RemoteSelfSource = null;
let hasReceivedServerPlayersSnapshot = false;
let hasMigratedLegacyPlayersForSeq: number | null = null;
let latestPublicMapState: RoomMapState | undefined = undefined;
let latestMasterMapSecrets: RoomMapSecretsDocument | null = null;
const mapAssetCache = new Map<string, string>();
const mapAssetStatus = new Map<string, MapAssetLoadStatus>();
const mapAssetInFlight = new Map<string, Promise<string | null>>();

function syncMapAssetCacheToStore(
  set?: (partial: Partial<RoomStoreState>) => void,
) {
  if (!set) return;
  const nextRecord: Record<string, string> = {};
  for (const [assetId, dataUrl] of mapAssetCache.entries()) {
    nextRecord[assetId] = dataUrl;
  }
  const nextStatusRecord: Record<string, MapAssetLoadStatus> = {};
  for (const [assetId, status] of mapAssetStatus.entries()) {
    nextStatusRecord[assetId] = status;
  }
  set({
    mapAssetUrlsById: nextRecord,
    mapAssetStatusById: nextStatusRecord,
  });
}

function setMapAssetStatus(
  assetId: string,
  status: MapAssetLoadStatus,
  set?: (partial: Partial<RoomStoreState>) => void,
) {
  if (!assetId) return;
  if (mapAssetStatus.get(assetId) === status) return;
  mapAssetStatus.set(assetId, status);
  if (!set) return;
  const nextStatusRecord: Record<string, MapAssetLoadStatus> = {};
  for (const [id, st] of mapAssetStatus.entries()) {
    nextStatusRecord[id] = st;
  }
  set({ mapAssetStatusById: nextStatusRecord });
}

function cacheMapAssetUrl(
  assetId: string,
  dataUrl: string,
  set?: (partial: Partial<RoomStoreState>) => void,
) {
  if (!assetId || !dataUrl) return;
  const urlChanged = mapAssetCache.get(assetId) !== dataUrl;
  const statusChanged = mapAssetStatus.get(assetId) !== 'loaded';
  if (!urlChanged && !statusChanged) return;
  mapAssetCache.set(assetId, dataUrl);
  mapAssetStatus.set(assetId, 'loaded');
  syncMapAssetCacheToStore(set);
}

function evictMapAssetUrls(
  assetIds: readonly string[],
  set?: (partial: Partial<RoomStoreState>) => void,
) {
  let changed = false;
  for (const assetId of assetIds) {
    if (mapAssetCache.delete(assetId)) {
      changed = true;
    }
    if (mapAssetStatus.delete(assetId)) {
      changed = true;
    }
    mapAssetInFlight.delete(assetId);
  }
  if (changed) {
    syncMapAssetCacheToStore(set);
  }
}

function clearMapAssetCache(
  set?: (partial: Partial<RoomStoreState>) => void,
  forceClearStore = false,
) {
  const hadEntries = mapAssetCache.size > 0 || mapAssetStatus.size > 0;
  mapAssetCache.clear();
  mapAssetStatus.clear();
  mapAssetInFlight.clear();
  if (hadEntries || forceClearStore) {
    set?.({ mapAssetUrlsById: {}, mapAssetStatusById: {} });
  }
}

async function loadRoomMapAsset(
  get: () => RoomStoreState,
  set: (partial: Partial<RoomStoreState>) => void,
  assetId: string,
): Promise<string | null> {
  const trimmedId = typeof assetId === 'string' ? assetId.trim() : '';
  if (!trimmedId) return null;
  const cached = mapAssetCache.get(trimmedId);
  if (cached) {
    setMapAssetStatus(trimmedId, 'loaded', set);
    return cached;
  }
  const state = get();
  const activeRoomCode = state.roomCode;
  if (!activeRoomCode) return null;

  const existingInFlight = mapAssetInFlight.get(trimmedId);
  if (existingInFlight) return existingInFlight;

  setMapAssetStatus(trimmedId, 'loading', set);

  const expectedSeq = connectionSeq;
  let loadPromise: Promise<string | null> | null = null;
  loadPromise = (async () => {
    try {
      const asset = await fetchRoomMapAsset(activeRoomCode, trimmedId);
      if (
        connectionSeq !== expectedSeq ||
        get().roomCode !== activeRoomCode
      ) {
        return null;
      }
      if (!asset?.dataUrl) {
        setMapAssetStatus(trimmedId, 'error', set);
        return null;
      }
      cacheMapAssetUrl(trimmedId, asset.dataUrl, set);
      return asset.dataUrl;
    } catch {
      if (
        connectionSeq === expectedSeq &&
        get().roomCode === activeRoomCode
      ) {
        setMapAssetStatus(trimmedId, 'error', set);
      }
      return null;
    } finally {
      if (mapAssetInFlight.get(trimmedId) === loadPromise) {
        mapAssetInFlight.delete(trimmedId);
      }
    }
  })();

  mapAssetInFlight.set(trimmedId, loadPromise);
  return loadPromise;
}
const processingIntentIds = new Set<string>();
const queuedPendingIntents = new Map<string, RoomIntentDocument>();
const latestPendingIntentsById = new Map<string, RoomIntentDocument>();
const intentRetryAttempts = new Map<string, number>();
const intentRetryTimers = new Map<string, ReturnType<typeof setTimeout>>();
let activeIntentDrainToken: symbol | null = null;
let activeIntentDrainPromise: Promise<void> | null = null;
let isRestoringRoomSnapshot = false;
let bufferedRestorePendingIntents: RoomIntentDocument[] | null = null;
const preRestoreObservedIntentIds = new Set<string>();
const restoreDeletedIntentIds = new Set<string>();
const discardedPreRestoreIntentIds = new Set<string>();
let restoreTransactionCommitted = false;
let intentSnapshotSeq = 0;
let triggerActiveIntentDrain: (() => void) | null = null;
const MAX_INTENT_RETRY_ATTEMPTS = 3;

interface QueuedMasterRoomWrite {
  run: () => Promise<void>;
  cancel: () => void;
}

const masterRoomWriteQueue: QueuedMasterRoomWrite[] = [];
let activeMasterRoomWritePromise: Promise<void> | null = null;
let masterRoomWriteEpoch = 0;

function clearPendingMasterRoomWriteQueue(): void {
  masterRoomWriteEpoch += 1;
  const pending = masterRoomWriteQueue.splice(0, masterRoomWriteQueue.length);
  for (const item of pending) {
    item.cancel();
  }
}

function drainMasterRoomWriteQueue(): void {
  if (activeMasterRoomWritePromise !== null) return;
  const next = masterRoomWriteQueue.shift();
  if (!next) return;
  let runPromise: Promise<void> | null = null;
  runPromise = (async () => {
    try {
      await next.run();
    } catch {
      // Individual queued tasks isolate and handle their own errors/rejections.
    } finally {
      if (activeMasterRoomWritePromise === runPromise) {
        activeMasterRoomWritePromise = null;
      }
      if (masterRoomWriteQueue.length > 0) {
        drainMasterRoomWriteQueue();
      }
    }
  })();
  activeMasterRoomWritePromise = runPromise;
}

function enqueueMasterRoomWrite<T>(
  task: () => Promise<T>,
  onCancel: () => T,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const item: QueuedMasterRoomWrite = {
      run: async () => {
        if (settled) return;
        try {
          const result = await task();
          if (!settled) {
            settled = true;
            resolve(result);
          }
        } catch (err) {
          if (!settled) {
            settled = true;
            reject(err);
          }
        }
      },
      cancel: () => {
        if (settled) return;
        settled = true;
        resolve(onCancel());
      },
    };
    masterRoomWriteQueue.push(item);
    drainMasterRoomWriteQueue();
  });
}

function clearIntentRetryState(intentId: string): void {
  const timer = intentRetryTimers.get(intentId);
  if (timer !== undefined) {
    clearTimeout(timer);
    intentRetryTimers.delete(intentId);
  }
  intentRetryAttempts.delete(intentId);
}

function clearRestoreIntentTrackingState(): void {
  bufferedRestorePendingIntents = null;
  preRestoreObservedIntentIds.clear();
  restoreDeletedIntentIds.clear();
  restoreTransactionCommitted = false;
}

function reconcilePendingIntentsSnapshot(
  pendingIntents: RoomIntentDocument[],
  options?: { excludeIds?: ReadonlySet<string> },
): void {
  const excludeIds = options?.excludeIds;
  const acceptedIntents: RoomIntentDocument[] = [];
  const acceptedIds = new Set<string>();
  for (const intent of pendingIntents) {
    if (
      excludeIds?.has(intent.id) ||
      discardedPreRestoreIntentIds.has(intent.id)
    ) {
      continue;
    }
    acceptedIntents.push(intent);
    acceptedIds.add(intent.id);
  }
  for (const trackedId of Array.from(latestPendingIntentsById.keys())) {
    if (!acceptedIds.has(trackedId)) {
      latestPendingIntentsById.delete(trackedId);
      queuedPendingIntents.delete(trackedId);
      clearIntentRetryState(trackedId);
    }
  }
  for (const queuedId of Array.from(queuedPendingIntents.keys())) {
    if (!acceptedIds.has(queuedId)) {
      queuedPendingIntents.delete(queuedId);
    }
  }
  for (const intent of acceptedIntents) {
    latestPendingIntentsById.set(intent.id, intent);
    if (
      !processingIntentIds.has(intent.id) &&
      !intentRetryTimers.has(intent.id)
    ) {
      queuedPendingIntents.set(intent.id, intent);
    }
  }
  if (queuedPendingIntents.size > 0) {
    triggerActiveIntentDrain?.();
  }
}

function clearPendingIntentQueueState(): void {
  for (const timer of intentRetryTimers.values()) {
    clearTimeout(timer);
  }
  intentRetryTimers.clear();
  intentRetryAttempts.clear();
  latestPendingIntentsById.clear();
  queuedPendingIntents.clear();
}
const INTENT_RETRY_BASE_DELAY_MS = 500;
const INTENT_RETRY_MAX_DELAY_MS = 4000;
let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let localSyncRetryTimer: ReturnType<typeof setTimeout> | null = null;
let localSyncRetryAttempt = 0;
let reconnectRetryTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectRetryAttempt = 0;
let listenerAttachedWithAuth = false;
const RECONNECT_BASE_DELAY_MS = 1000;
const RECONNECT_MAX_DELAY_MS = 15000;
const pendingPatchFieldsById = new Map<
  string,
  Map<PlayerSyncDataField, unknown>
>();
const MAX_PENDING_PATCH_IDS = 50;
let lastAppliedRemotePatchId: string | null = null;
let connectionSeq = 0;

export function cancelReconnectRetryTimer(options?: { resetAttempts?: boolean }): void {
  if (reconnectRetryTimer !== null) {
    clearTimeout(reconnectRetryTimer);
    reconnectRetryTimer = null;
  }
  if (options?.resetAttempts) {
    reconnectRetryAttempt = 0;
  }
}

function computeReconnectDelayMs(attempt: number): number {
  const exp = Math.min(
    RECONNECT_MAX_DELAY_MS,
    RECONNECT_BASE_DELAY_MS * Math.pow(2, attempt),
  );
  const jitter = Math.floor(Math.random() * Math.min(500, exp * 0.25));
  return Math.min(RECONNECT_MAX_DELAY_MS, exp + jitter);
}

function cancelLocalSyncRetryTimer(options?: { resetAttempts?: boolean }): void {
  if (localSyncRetryTimer !== null) {
    clearTimeout(localSyncRetryTimer);
    localSyncRetryTimer = null;
  }
  if (options?.resetAttempts) {
    localSyncRetryAttempt = 0;
  }
}

function scheduleLocalSyncRetry(
  roomCode: string,
  expectedSeq: number,
  set: (partial: Partial<RoomStoreState>) => void,
  get: () => RoomStoreState,
): void {
  cancelLocalSyncRetryTimer();
  if (expectedSeq !== connectionSeq || isRestoringRoomSnapshot) return;
  const cur = get();
  if (
    !cur.isOnline ||
    cur.roomCode !== roomCode ||
    !cur.hasHydratedRemoteSelf ||
    unsubscribeRoom === null
  ) {
    return;
  }

  const delayMs = computeReconnectDelayMs(localSyncRetryAttempt);
  localSyncRetryAttempt += 1;

  localSyncRetryTimer = setTimeout(() => {
    localSyncRetryTimer = null;
    if (expectedSeq !== connectionSeq || isRestoringRoomSnapshot) return;
    const latest = get();
    if (
      !latest.isOnline ||
      latest.roomCode !== roomCode ||
      !latest.hasHydratedRemoteSelf ||
      unsubscribeRoom === null ||
      (!hasPendingLocalSync && dirtyLocalFields.size === 0)
    ) {
      return;
    }
    void flushPendingLocalSync(get, set);
  }, delayMs);
}

const dirtyLocalFields = new Set<PlayerSyncDataField>();
const inFlightLocalFields = new Set<PlayerSyncDataField>();
let hasPendingLocalSync = false;
type LocalSyncErrorKind = 'transient' | 'non_retryable' | null;
let activeLocalSyncErrorKind: LocalSyncErrorKind = null;
let activeLocalSyncErrorMessage: string | null = null;
let activeLocalSyncFlushPromise: Promise<{
  ok: boolean;
  errorMessage?: string;
}> | null = null;
let lastSentSelfSnapshot: Partial<RoomPlayerEntry> | null = null;
const LOCAL_SYNC_FLUSH_ERROR =
  'Impossibile completare la sincronizzazione locale. Riprova.';

function setActiveLocalSyncError(
  kind: Exclude<LocalSyncErrorKind, null>,
  message: string,
): void {
  activeLocalSyncErrorKind = kind;
  activeLocalSyncErrorMessage = message;
}

function clearActiveLocalSyncError(): void {
  activeLocalSyncErrorKind = null;
  activeLocalSyncErrorMessage = null;
}

function hasActiveLocalSyncError(roomState: RoomStoreState): boolean {
  if (activeLocalSyncErrorKind === null) {
    return false;
  }
  if (
    roomState.errorMessage === null ||
    (activeLocalSyncErrorMessage !== null &&
      roomState.errorMessage !== activeLocalSyncErrorMessage)
  ) {
    clearActiveLocalSyncError();
    return false;
  }
  return true;
}

function canRestoreConnected(
  roomState: RoomStoreState,
  targetRoomCode: string,
  flushSeq: number,
  options?: {
    allowWhileDisconnecting?: boolean;
    silentStatusUpdate?: boolean;
  },
): boolean {
  return Boolean(
    !options?.silentStatusUpdate &&
      !options?.allowWhileDisconnecting &&
      flushSeq === connectionSeq &&
      roomState.roomCode === targetRoomCode &&
      roomState.status === 'reconnecting' &&
      roomState.isOnline &&
      !roomState.isFromCache &&
      roomState.roomDoc !== null &&
      unsubscribeRoom !== null &&
      listenerAttachedWithAuth &&
      Boolean(getCurrentAuthUid()),
  );
}

function applyPlayerFirestoreFieldsToEntry(
  player: RoomPlayerEntry,
  playerId: string,
  firestoreFields: Record<string, unknown>,
): RoomPlayerEntry {
  const prefix = `players.${playerId}.`;
  const next: Record<string, unknown> = { ...player };
  for (const [key, value] of Object.entries(firestoreFields)) {
    if (!key.startsWith(prefix)) continue;
    const field = key.slice(prefix.length);
    if (!field || field.includes('.')) continue;
    if (
      field === 'openPotionUnits' &&
      (value === undefined ||
        (typeof value === 'object' &&
          value !== null &&
          !Array.isArray(value) &&
          Object.keys(value as Record<string, unknown>).length === 0))
    ) {
      delete next.openPotionUnits;
      continue;
    }
    next[field] = value;
  }
  return next as unknown as RoomPlayerEntry;
}

function extractFirstCombatLogEntry(
  firestoreFields?: Record<string, unknown>,
): { kind: CombatLogEntry['kind']; text: string } | null {
  if (!firestoreFields) return null;
  const arenaLog = (
    firestoreFields.arena as { combatLog?: CombatLogEntry[] } | undefined
  )?.combatLog;
  const directLog = firestoreFields['arena.combatLog'] as
    | CombatLogEntry[]
    | undefined;
  const list = Array.isArray(arenaLog)
    ? arenaLog
    : Array.isArray(directLog)
      ? directLog
      : null;
  const first = list?.[0];
  if (!first || typeof first.text !== 'string' || !first.text.trim()) {
    return null;
  }
  return { kind: first.kind ?? 'info', text: first.text };
}

async function emitBestEffortCombatLogIntent(
  roomCode: string,
  playerId: string,
  logEntry: { kind: CombatLogEntry['kind']; text: string } | null | undefined,
): Promise<void> {
  if (!logEntry?.text?.trim()) return;
  try {
    const { validation } = await loadCombatValidationHelpers();
    const sanitizedText = validation.sanitizeAndClampPlayerArenaLogText(
      logEntry.text,
    );
    if (!sanitizedText) return;
    await submitRoomIntent(roomCode, {
      kind: 'arena_append_log',
      playerId,
      payload: { kind: logEntry.kind, text: sanitizedText },
    });
  } catch {
    // Best-effort: player mutation already committed to /players/{playerId}.
  }
}

function getProtectedLocalFields(options?: {
  extraProtectedFields?: Iterable<PlayerSyncDataField>;
  coalescedRemoteSelf?: RoomPlayerEntry;
}): Set<PlayerSyncDataField> {
  const protectedFields = new Set<PlayerSyncDataField>(dirtyLocalFields);
  for (const field of inFlightLocalFields) {
    protectedFields.add(field);
  }
  const coalescedRemoteSelf = options?.coalescedRemoteSelf;
  for (const fieldBaselines of pendingPatchFieldsById.values()) {
    for (const [field, baselineValue] of fieldBaselines) {
      if (
        !coalescedRemoteSelf ||
        areSyncValuesEqual(coalescedRemoteSelf[field], baselineValue)
      ) {
        protectedFields.add(field);
      }
    }
  }
  if (options?.extraProtectedFields) {
    for (const field of options.extraProtectedFields) {
      protectedFields.add(field);
    }
  }
  return protectedFields;
}

function hasPendingOrInFlightLocalSync(): boolean {
  return (
    syncDebounceTimer !== null ||
    localSyncRetryTimer !== null ||
    hasPendingLocalSync ||
    dirtyLocalFields.size > 0 ||
    inFlightLocalFields.size > 0 ||
    activeLocalSyncFlushPromise !== null
  );
}

function rememberPendingPatchId(
  patchId: string,
  fieldBaselines: ReadonlyMap<PlayerSyncDataField, unknown> = new Map(),
): void {
  pendingPatchFieldsById.delete(patchId);
  pendingPatchFieldsById.set(patchId, new Map(fieldBaselines));
  while (pendingPatchFieldsById.size > MAX_PENDING_PATCH_IDS) {
    const oldest = pendingPatchFieldsById.keys().next().value;
    if (oldest === undefined) break;
    pendingPatchFieldsById.delete(oldest);
  }
}

function handleHydratedRemoteSelfPatch(
  remoteSelf: RoomPlayerEntry,
  metadata: { hasPendingWrites: boolean; fromCache: boolean },
  isCoalescedServerSnapshot = false,
): boolean {
  const patchId = remoteSelf.lastPatchId;
  if (!patchId) return false;
  const matchedPatchFields = pendingPatchFieldsById.get(patchId);
  if (matchedPatchFields !== undefined) {
    lastAppliedRemotePatchId = patchId;
    if (!metadata.hasPendingWrites && !metadata.fromCache) {
      for (const id of pendingPatchFieldsById.keys()) {
        pendingPatchFieldsById.delete(id);
        if (id === patchId) break;
      }
    } else if (!metadata.hasPendingWrites) {
      pendingPatchFieldsById.delete(patchId);
    }
    const protectedFields = getProtectedLocalFields({
      extraProtectedFields: metadata.hasPendingWrites
        ? matchedPatchFields.keys()
        : undefined,
    });
    applyRemotePlayerSnapshotToGameStore(
      remoteSelf,
      protectedFields.size > 0 ? protectedFields : undefined,
    );
    return true;
  }
  if (patchId !== lastAppliedRemotePatchId) {
    lastAppliedRemotePatchId = patchId;
    const protectedFields = getProtectedLocalFields({
      coalescedRemoteSelf: isCoalescedServerSnapshot ? remoteSelf : undefined,
    });
    applyRemotePlayerSnapshotToGameStore(
      remoteSelf,
      protectedFields.size > 0 ? protectedFields : undefined,
    );
  }
  return false;
}

const NON_RETRYABLE_LOCAL_SYNC_ERROR_CODES = new Set<string>([
  'permission-denied',
  'not-found',
  'invalid-argument',
  'failed-precondition',
  'unauthenticated',
]);

function isNonRetryableLocalSyncError(err: unknown): boolean {
  if (isRoomSizeOrImageLimitError(err)) {
    return true;
  }
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code).replace(
      /^firestore\//,
      '',
    );
    return NON_RETRYABLE_LOCAL_SYNC_ERROR_CODES.has(code);
  }
  return false;
}

function isUnrecoverableListenerError(err: unknown): boolean {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code);
    return code === 'permission-denied' || code === 'unauthenticated';
  }
  return false;
}

function isPermissionDeniedListenerError(err: unknown): boolean {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code).replace(
      /^firestore\//,
      '',
    );
    return code === 'permission-denied';
  }
  return false;
}

function cancelPendingLocalSync(options?: { clearDirty?: boolean }): void {
  if (syncDebounceTimer !== null) {
    clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }
  cancelLocalSyncRetryTimer({ resetAttempts: options?.clearDirty });
  if (options?.clearDirty) {
    dirtyLocalFields.clear();
    inFlightLocalFields.clear();
    hasPendingLocalSync = false;
    clearActiveLocalSyncError();
  }
}

function buildLocalPlayerEntry(
  roomState: RoomStoreState,
  patchId: string,
  now: number,
): RoomPlayerEntry | null {
  const existing = roomState.roomDoc?.players?.[roomState.playerId];
  if (!existing) return null;
  const freshGame = useGameStore.getState();
  return {
    playerId: roomState.playerId,
    trainerName:
      freshGame.trainer.name.trim() ||
      (roomState.role === 'master' ? 'Master' : 'Allenatore'),
    trainerRank: freshGame.trainer.rank,
    role: roomState.role ?? 'player',
    team: freshGame.team,
    pcBox: freshGame.box,
    money: freshGame.trainer.money,
    inventory: freshGame.trainer.inventory,
    ...(freshGame.trainer.openPotionUnits !== undefined
      ? { openPotionUnits: freshGame.trainer.openPotionUnits }
      : {}),
    megaCharges: freshGame.trainer.megaCharges,
    pokedex: freshGame.trainer.pokedex,
    eggs: freshGame.trainer.eggs,
    ribbons: freshGame.trainer.ribbons,
    badges: freshGame.trainer.badges,
    badgeList: freshGame.trainer.badgeList,
    trainerSheet: extractTrainerSheetFromTrainer(freshGame.trainer),
    joinedAt: existing.joinedAt ?? now,
    updatedAt: now,
    lastPatchId: patchId,
  };
}

function buildDiffBaseline(
  entry: RoomPlayerEntry,
  previousRemote: RoomPlayerEntry,
  fieldsToSync: ReadonlySet<PlayerSyncDataField>,
): Partial<RoomPlayerEntry> {
  if (fieldsToSync.size === 0) {
    return previousRemote;
  }
  const baseline: Partial<RoomPlayerEntry> = { ...previousRemote };
  for (const field of PLAYER_SYNC_DATA_FIELDS) {
    if (!fieldsToSync.has(field)) {
      (baseline as Record<string, unknown>)[field] = entry[field];
    }
  }
  return baseline;
}

async function flushPendingLocalSync(
  get: () => RoomStoreState,
  set: (partial: Partial<RoomStoreState>) => void,
  options?: {
    allowWhileDisconnecting?: boolean;
    silentStatusUpdate?: boolean;
  },
): Promise<{ ok: boolean; errorMessage?: string }> {
  while (activeLocalSyncFlushPromise) {
    const activeResult = await activeLocalSyncFlushPromise;
    if (!activeResult.ok) {
      return activeResult;
    }
  }

  const hasQueuedWork =
    syncDebounceTimer !== null ||
    localSyncRetryTimer !== null ||
    hasPendingLocalSync ||
    dirtyLocalFields.size > 0;
  if (!hasQueuedWork) {
    return { ok: true };
  }

  if (syncDebounceTimer !== null) {
    clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }
  cancelLocalSyncRetryTimer();

  const roomState = get();
  const targetRoomCode = roomState.roomCode;
  if (
    !targetRoomCode ||
    !roomState.hasHydratedRemoteSelf ||
    roomState.roomDoc === null
  ) {
    cancelLocalSyncRetryTimer({ resetAttempts: true });
    dirtyLocalFields.clear();
    inFlightLocalFields.clear();
    hasPendingLocalSync = false;
    clearActiveLocalSyncError();
    return { ok: true };
  }

  if (!options?.allowWhileDisconnecting && !roomState.isOnline) {
    hasPendingLocalSync = true;
    return { ok: true };
  }

  const previousRemote = roomState.roomDoc?.players?.[roomState.playerId];
  if (!previousRemote) {
    hasPendingLocalSync = true;
    if (!options?.silentStatusUpdate) {
      setActiveLocalSyncError('transient', LOCAL_SYNC_FLUSH_ERROR);
      set({ errorMessage: LOCAL_SYNC_FLUSH_ERROR });
    }
    return { ok: false, errorMessage: LOCAL_SYNC_FLUSH_ERROR };
  }

  if (
    !options?.allowWhileDisconnecting &&
    roomState.status !== 'connected' &&
    roomState.status !== 'reconnecting'
  ) {
    return { ok: true };
  }

  const flushingFields = new Set(dirtyLocalFields);
  dirtyLocalFields.clear();
  hasPendingLocalSync = false;

  const now = Date.now();
  const patchId = generatePatchId();
  const nextEntry = buildLocalPlayerEntry(roomState, patchId, now);
  if (!nextEntry) {
    return { ok: true };
  }

  const diffBaselineSource: RoomPlayerEntry = lastSentSelfSnapshot
    ? { ...previousRemote, ...lastSentSelfSnapshot }
    : previousRemote;
  const diffBaseline = buildDiffBaseline(
    nextEntry,
    diffBaselineSource,
    flushingFields,
  );
  const flushSeq = connectionSeq;
  const diffFields = buildPlayerSyncSubcollectionFields(
    nextEntry,
    diffBaseline,
  );
  if (Object.keys(diffFields).length === 0) {
    cancelLocalSyncRetryTimer({ resetAttempts: true });
    const latestRoomState = get();
    const hadActiveLocalSyncError = hasActiveLocalSyncError(latestRoomState);
    clearActiveLocalSyncError();
    if (canRestoreConnected(latestRoomState, targetRoomCode, flushSeq, options)) {
      set({
        status: 'connected',
        errorMessage: null,
      });
    } else if (
      hadActiveLocalSyncError &&
      !options?.silentStatusUpdate &&
      !options?.allowWhileDisconnecting &&
      flushSeq === connectionSeq &&
      latestRoomState.roomCode === targetRoomCode
    ) {
      set({ errorMessage: null });
    }
    return { ok: true };
  }

  const pendingFieldBaselines = new Map<PlayerSyncDataField, unknown>();
  for (const field of flushingFields) {
    pendingFieldBaselines.set(field, diffBaseline[field]);
  }
  rememberPendingPatchId(patchId, pendingFieldBaselines);

  for (const field of flushingFields) {
    inFlightLocalFields.add(field);
  }

  const expectedLastPatchId =
    lastSentSelfSnapshot?.lastPatchId ?? previousRemote.lastPatchId;
  const allowLegacyRootSelfMigration =
    latestRemoteSelfSource === 'root' && hasReceivedServerPlayersSnapshot;

  let runFlush!: Promise<{
    ok: boolean;
    errorMessage?: string;
  }>;
  runFlush = (async (): Promise<{
    ok: boolean;
    errorMessage?: string;
  }> => {
    try {
      const committedEntry = await syncPlayerEntry(
        targetRoomCode,
        nextEntry,
        diffBaseline,
        roomState.roomDoc,
        {
          expectedLastPatchId,
          allowLegacyRootSelfMigration,
        },
      );
      if (get().roomCode !== targetRoomCode) {
        pendingPatchFieldsById.delete(patchId);
        return { ok: true };
      }

      cancelLocalSyncRetryTimer({ resetAttempts: true });
      if (allowLegacyRootSelfMigration) {
        latestRemoteSelfSource = 'players';
      }
      if (committedEntry) {
        if (committedEntry.lastPatchId !== patchId) {
          pendingPatchFieldsById.delete(patchId);
        }
        const nextSentBaseline: Partial<RoomPlayerEntry> = {
          ...(lastSentSelfSnapshot ?? {}),
          lastPatchId: committedEntry.lastPatchId,
        };
        for (const field of PLAYER_SYNC_DATA_FIELDS) {
          if (committedEntry[field] !== undefined) {
            (nextSentBaseline as Record<string, unknown>)[field] =
              committedEntry[field];
          } else if (field === 'openPotionUnits') {
            (nextSentBaseline as Record<string, unknown>)[field] = undefined;
          }
        }
        lastSentSelfSnapshot = nextSentBaseline;

        const stillDirtyFields =
          dirtyLocalFields.size > 0
            ? new Set<PlayerSyncDataField>(dirtyLocalFields)
            : undefined;
        applyRemotePlayerSnapshotToGameStore(
          committedEntry,
          stillDirtyFields,
        );

        const latestRoomState = get();
        if (
          latestRoomState.roomCode === targetRoomCode &&
          latestRoomState.roomDoc?.players?.[latestRoomState.playerId]
        ) {
          set({
            roomDoc: {
              ...latestRoomState.roomDoc,
              players: {
                ...latestRoomState.roomDoc.players,
                [latestRoomState.playerId]: committedEntry,
              },
            },
          });
        }
      } else {
        const nextSentBaseline: Partial<RoomPlayerEntry> = {
          ...(lastSentSelfSnapshot ?? {}),
        };
        for (const field of flushingFields) {
          (nextSentBaseline as Record<string, unknown>)[field] =
            nextEntry[field];
        }
        lastSentSelfSnapshot = nextSentBaseline;
      }

      const latestRoomState = get();
      const hadActiveLocalSyncError = hasActiveLocalSyncError(latestRoomState);
      clearActiveLocalSyncError();
      if (
        canRestoreConnected(latestRoomState, targetRoomCode, flushSeq, options)
      ) {
        set({
          status: 'connected',
          errorMessage: null,
        });
      } else if (
        hadActiveLocalSyncError &&
        !options?.silentStatusUpdate &&
        !options?.allowWhileDisconnecting &&
        flushSeq === connectionSeq &&
        latestRoomState.roomCode === targetRoomCode
      ) {
        set({ errorMessage: null });
      }
      return { ok: true };
    } catch (err) {
      pendingPatchFieldsById.delete(patchId);
      const errorText = formatFirestoreError(err);
      if (get().roomCode === targetRoomCode) {
        if (isNonRetryableLocalSyncError(err)) {
          cancelReconnectRetryTimer({ resetAttempts: true });
          cancelLocalSyncRetryTimer({ resetAttempts: true });
          if (!options?.silentStatusUpdate) {
            setActiveLocalSyncError('non_retryable', errorText);
            set({ errorMessage: errorText });
          }
        } else {
          for (const field of flushingFields) {
            dirtyLocalFields.add(field);
          }
          hasPendingLocalSync = true;
          if (!options?.silentStatusUpdate) {
            setActiveLocalSyncError('transient', errorText);
            set({
              status: 'reconnecting',
              errorMessage: errorText,
            });
          }
          if (!options?.allowWhileDisconnecting) {
            scheduleLocalSyncRetry(targetRoomCode, flushSeq, set, get);
          }
        }
      }
      return { ok: false, errorMessage: errorText };
    } finally {
      if (activeLocalSyncFlushPromise === runFlush) {
        inFlightLocalFields.clear();
        activeLocalSyncFlushPromise = null;
      }
    }
  })();

  activeLocalSyncFlushPromise = runFlush;
  return runFlush;
}


function teardownSubscriptions(
  set?: (partial: Partial<RoomStoreState>) => void,
  options?: {
    preservePendingLocalSync?: boolean;
    keepLocalStoreSubscription?: boolean;
    preserveReconnectAttempts?: boolean;
    preserveHydratedRemoteSelf?: boolean;
  },
) {
  cancelReconnectRetryTimer({
    resetAttempts: !options?.preserveReconnectAttempts,
  });
  cancelPendingLocalSync({ clearDirty: !options?.preservePendingLocalSync });
  if (unsubscribeRoom) {
    unsubscribeRoom();
    unsubscribeRoom = null;
  }
  if (unsubscribePlayers) {
    unsubscribePlayers();
    unsubscribePlayers = null;
  }
  if (unsubscribeIntents) {
    unsubscribeIntents();
    unsubscribeIntents = null;
  }
  if (unsubscribeMasterMapSecrets) {
    unsubscribeMasterMapSecrets();
    unsubscribeMasterMapSecrets = null;
  }
  roomSnapshotCoordinatorState = createInitialRoomSnapshotCoordinatorState();
  if (!options?.preservePendingLocalSync) {
    latestRemoteSelfSource = null;
    hasReceivedServerPlayersSnapshot = false;
  }
  latestPublicMapState = undefined;
  latestMasterMapSecrets = null;
  resetMasterMapMergeCache();
  if (!options?.preserveHydratedRemoteSelf) {
    clearMapAssetCache(set);
  }
  clearPendingIntentQueueState();
  clearRestoreIntentTrackingState();
  discardedPreRestoreIntentIds.clear();
  clearPendingMasterRoomWriteQueue();
  processingIntentIds.clear();
  activeIntentDrainToken = null;
  activeIntentDrainPromise = null;
  triggerActiveIntentDrain = null;
  isRestoringRoomSnapshot = false;
  listenerAttachedWithAuth = false;
  if (!options?.keepLocalStoreSubscription && unsubscribeLocalStore) {
    unsubscribeLocalStore();
    unsubscribeLocalStore = null;
  }
  pendingPatchFieldsById.clear();
  lastAppliedRemotePatchId = null;
  if (
    !options?.preservePendingLocalSync &&
    !options?.preserveHydratedRemoteSelf
  ) {
    set?.({ hasHydratedRemoteSelf: false });
  }
  if (!options?.preservePendingLocalSync) {
    lastSentSelfSnapshot = null;
  }
}


function scheduleReconnectRetry(
  roomCode: string,
  expectedSeq: number,
  set: (partial: Partial<RoomStoreState>) => void,
  get: () => RoomStoreState,
): void {
  cancelReconnectRetryTimer();
  if (expectedSeq !== connectionSeq) return;
  const cur = get();
  if (!cur.isOnline || cur.roomCode !== roomCode) return;

  const delayMs = computeReconnectDelayMs(reconnectRetryAttempt);
  reconnectRetryAttempt += 1;

  reconnectRetryTimer = setTimeout(() => {
    reconnectRetryTimer = null;
    void runAuthenticatedListenerRecovery(roomCode, expectedSeq, set, get);
  }, delayMs);
}

function runAuthenticatedListenerRecovery(
  roomCode: string,
  expectedSeq: number,
  set: (partial: Partial<RoomStoreState>) => void,
  get: () => RoomStoreState,
): Promise<void> {
  if (expectedSeq !== connectionSeq) return Promise.resolve();
  const beforeAuth = get();
  if (!beforeAuth.isOnline || beforeAuth.roomCode !== roomCode) {
    return Promise.resolve();
  }

  if (getCurrentAuthUid()) {
    void ensureFirebaseAuth();
    attachRoomListeners(roomCode, set, get, {
      preservePendingLocalSync: get().hasHydratedRemoteSelf,
      preserveReconnectAttempts: true,
    });
    return Promise.resolve();
  }

  return ensureFirebaseAuth().then((authUid) => {
    if (expectedSeq !== connectionSeq) return;

    const afterAuth = get();
    if (!afterAuth.isOnline || afterAuth.roomCode !== roomCode) return;

    if (!authUid) {
      set({ status: 'reconnecting' });
      scheduleReconnectRetry(roomCode, expectedSeq, set, get);
      return;
    }

    attachRoomListeners(roomCode, set, get, {
      preservePendingLocalSync: afterAuth.hasHydratedRemoteSelf,
      preserveReconnectAttempts: true,
    });
  });
}

function attachRoomListeners(
  roomCode: string,
  set: (partial: Partial<RoomStoreState>) => void,
  get: () => RoomStoreState,
  options?: {
    initialSelfPatchId?: string;
    initialHydratedRemoteSelf?: boolean;
    preservePendingLocalSync?: boolean;
    preserveReconnectAttempts?: boolean;
  },
) {
  const listenerSeq = connectionSeq;
  const shouldHydrateInitially = Boolean(
    options?.initialHydratedRemoteSelf || options?.initialSelfPatchId,
  );
  teardownSubscriptions(set, {
    preservePendingLocalSync: options?.preservePendingLocalSync,
    preserveReconnectAttempts: options?.preserveReconnectAttempts,
    preserveHydratedRemoteSelf: Boolean(
      options?.preservePendingLocalSync || shouldHydrateInitially,
    ),
  });
  if (options?.initialSelfPatchId) {
    rememberPendingPatchId(options.initialSelfPatchId);
    lastAppliedRemotePatchId = options.initialSelfPatchId;
  }
  if (shouldHydrateInitially && !get().hasHydratedRemoteSelf) {
    set({ hasHydratedRemoteSelf: true });
  }

  listenerAttachedWithAuth = Boolean(getCurrentAuthUid());

  let listenerErrorHandled = false;
  const handleRoomListenerError = (err: unknown) => {
    if (listenerSeq !== connectionSeq || listenerErrorHandled) return;
    listenerErrorHandled = true;
    const unrecoverable = isUnrecoverableListenerError(err);
    const errorText = formatFirestoreError(err);
    if (unrecoverable) {
      connectionSeq += 1;
      teardownSubscriptions(set);
      useGameStore.getState().exitLiveSession();
      set({
        status: 'error',
        roomCode: null,
        role: null,
        roomDoc: null,
        isFromCache: false,
        hasHydratedRemoteSelf: false,
        hostAuthMismatch: false,
        pendingNameConflict: null,
        errorMessage: errorText,
      });
      return;
    }

    teardownSubscriptions(set, {
      preservePendingLocalSync: get().hasHydratedRemoteSelf,
      keepLocalStoreSubscription: true,
      preserveReconnectAttempts: true,
    });
    clearActiveLocalSyncError();
    set({
      status: 'reconnecting',
      errorMessage: errorText,
    });

    if (get().isOnline && get().roomCode === roomCode) {
      scheduleReconnectRetry(roomCode, listenerSeq, set, get);
    }
  };

  const hasMasterHostAuthMismatch = (): boolean => {
    const latestState = get();
    if (latestState.hostAuthMismatch) return true;
    if (!latestState.roomDoc) return false;
    return hasHostAuthUidMismatch(
      latestState.roomDoc,
      latestState.playerId,
      getCurrentAuthUid(),
    );
  };

  let isAttachingMasterMapSecrets = false;
  let isAttachingMasterIntents = false;

  const clearMasterIntentListenerState = () => {
    isAttachingMasterIntents = false;
    if (unsubscribeIntents) {
      unsubscribeIntents();
      unsubscribeIntents = null;
    }
    clearPendingIntentQueueState();
    clearRestoreIntentTrackingState();
    discardedPreRestoreIntentIds.clear();
    processingIntentIds.clear();
    activeIntentDrainToken = null;
    activeIntentDrainPromise = null;
    triggerActiveIntentDrain = null;
  };

  const reconcileCurrentSnapshots = () => {
    if (listenerSeq !== connectionSeq) return;
    const currentState = get();
    const hasLocalSyncError = hasActiveLocalSyncError(currentState);
    const hasLocalSyncRetry =
      localSyncRetryTimer !== null ||
      (activeLocalSyncFlushPromise !== null &&
        activeLocalSyncErrorKind === 'transient');
    const reconciled = reconcileRoomSnapshots({
      coordinator: roomSnapshotCoordinatorState,
      playerId: currentState.playerId,
      isOnline: currentState.isOnline,
      hasHydratedRemoteSelf: currentState.hasHydratedRemoteSelf,
      latestMasterMapSecrets,
      hasActiveLocalSyncRetry: hasLocalSyncRetry,
      hasActiveLocalSyncError: hasLocalSyncError,
    });

    if (reconciled.kind === 'wait_for_root') {
      return;
    }

    if (reconciled.kind === 'room_missing_cached') {
      set({
        status: 'reconnecting',
        isFromCache: true,
      });
      return;
    }

    if (reconciled.kind === 'room_deleted') {
      connectionSeq += 1;
      teardownSubscriptions(set);
      useGameStore.getState().exitLiveSession();
      set({
        status: 'error',
        roomCode: null,
        role: null,
        savedRoomCode: null,
        savedRole: null,
        savedRoomTrainerName: null,
        roomDoc: null,
        isFromCache: false,
        hasHydratedRemoteSelf: false,
        hostAuthMismatch: false,
        pendingNameConflict: null,
        errorMessage:
          'La stanza non esiste più o è stata chiusa. La tua squadra locale è al sicuro.',
      });
      return;
    }

    if (reconciled.kind === 'player_removed') {
      connectionSeq += 1;
      teardownSubscriptions(set);
      useGameStore.getState().exitLiveSession();
      set({
        status: 'error',
        roomCode: null,
        role: null,
        savedRoomCode: null,
        savedRole: null,
        savedRoomTrainerName: null,
        roomDoc: null,
        isFromCache: false,
        hasHydratedRemoteSelf: false,
        hostAuthMismatch: false,
        pendingNameConflict: null,
        errorMessage:
          'Non sei più presente in questa stanza (snapshot ripristinato o rimozione). La tua squadra locale è al sicuro.',
      });
      return;
    }

    if (reconciled.shouldCancelReconnectRetry) {
      cancelReconnectRetryTimer({ resetAttempts: true });
    }

    latestPublicMapState = reconciled.rawRootDoc.mapState;
    latestRemoteSelfSource = reconciled.remoteSelfSource;
    hasReceivedServerPlayersSnapshot =
      reconciled.hasReceivedSubcollectionPlayers;
    const {
      remoteDoc,
      authoritativeRole,
      remoteSelf,
      selfSyncAction,
      nextHasHydratedRemoteSelf,
      selfEventMetadata,
    } = reconciled;

    if (authoritativeRole !== 'master') {
      isAttachingMasterMapSecrets = false;
      if (unsubscribeMasterMapSecrets) {
        unsubscribeMasterMapSecrets();
        unsubscribeMasterMapSecrets = null;
      }
      latestMasterMapSecrets = null;
      resetMasterMapMergeCache();
      clearMasterIntentListenerState();
    }

    // Anti-echo + merge per campo su edit locali pendenti + idratazione iniziale completa
    const isCoalescedServerSnapshot =
      reconciled.shouldClearPendingPatches &&
      activeLocalSyncFlushPromise === null;
    let matchedPendingPatchId = false;
    if (selfSyncAction === 'clear_hydration') {
      cancelPendingLocalSync({ clearDirty: true });
      lastSentSelfSnapshot = null;
    } else if (selfSyncAction === 'hydrate' && remoteSelf) {
      cancelPendingLocalSync({ clearDirty: true });
      lastSentSelfSnapshot = null;
      if (remoteSelf.lastPatchId) {
        lastAppliedRemotePatchId = remoteSelf.lastPatchId;
      }
      applyRemotePlayerSnapshotToGameStore(remoteSelf);
    } else if (selfSyncAction === 'apply_patch' && remoteSelf) {
      matchedPendingPatchId = handleHydratedRemoteSelfPatch(
        remoteSelf,
        selfEventMetadata,
        isCoalescedServerSnapshot,
      );
    }

    // P4-M09: Alla conferma server senza scritture pendenti, svuota eventuali patchId coalesced
    // solo se non c'è un flush in volo e non ci sono patch più recenti ancora in attesa di conferma
    if (isCoalescedServerSnapshot) {
      if (!matchedPendingPatchId) {
        pendingPatchFieldsById.clear();
      }
      if (pendingPatchFieldsById.size === 0) {
        lastSentSelfSnapshot = null;
      }
    }

    const hostAuthMismatch = hasHostAuthUidMismatch(
      remoteDoc,
      currentState.playerId,
      getCurrentAuthUid(),
    );

    if (reconciled.trigger === 'root') {
      const gameStoreState = useGameStore.getState();
      if (
        remoteDoc.masterRequest != null ||
        gameStoreState.activeMasterRequest !== null
      ) {
        gameStoreState.setActiveMasterRequest(
          normalizeMasterRequest(remoteDoc.masterRequest),
        );
      }
    }

    const remoteTrainerName = remoteSelf?.trainerName?.trim() || null;

    set({
      roomDoc: remoteDoc,
      role: authoritativeRole,
      ...(currentState.savedRole !== authoritativeRole
        ? { savedRole: authoritativeRole }
        : {}),
      ...(remoteTrainerName &&
      currentState.savedRoomTrainerName !== remoteTrainerName
        ? { savedRoomTrainerName: remoteTrainerName }
        : {}),
      isFromCache: reconciled.isFromCache,
      hasHydratedRemoteSelf: nextHasHydratedRemoteSelf,
      hostAuthMismatch,
      status: reconciled.nextStatus,
      ...(reconciled.shouldClearErrorMessage ? { errorMessage: null } : {}),
    });

    if (
      authoritativeRole === 'master' &&
      !hostAuthMismatch &&
      !unsubscribeMasterMapSecrets &&
      !isAttachingMasterMapSecrets
    ) {
      const attachMasterMapSecrets = (
        masterService: RoomMasterServiceModule,
      ) => {
        if (
          listenerErrorHandled ||
          listenerSeq !== connectionSeq ||
          unsubscribeMasterMapSecrets
        ) {
          return;
        }
        const latestState = get();
        if (latestState.role !== 'master' || latestState.hostAuthMismatch) {
          return;
        }
        unsubscribeMasterMapSecrets = masterService.subscribeToRoomMapSecrets(
          roomCode,
          (secretsEvent) => {
            if (listenerSeq !== connectionSeq) return;
            latestMasterMapSecrets = secretsEvent.exists
              ? secretsEvent.data
              : null;
            const currentMasterState = get();
            if (
              !currentMasterState.roomDoc ||
              currentMasterState.role !== 'master'
            ) {
              return;
            }
            const baseMapState =
              latestPublicMapState ?? currentMasterState.roomDoc.mapState;
            if (baseMapState === undefined) return;
            const mergedMapState = mergeMasterMapStateMemoized(
              baseMapState,
              latestMasterMapSecrets,
            );
            if (Object.is(mergedMapState, currentMasterState.roomDoc.mapState)) {
              return;
            }
            set({
              roomDoc: {
                ...currentMasterState.roomDoc,
                mapState: mergedMapState,
              },
            });
          },
          (err) => {
            if (listenerSeq !== connectionSeq) return;
            if (unsubscribeMasterMapSecrets) {
              unsubscribeMasterMapSecrets();
              unsubscribeMasterMapSecrets = null;
            }
            latestMasterMapSecrets = null;
            if (
              isPermissionDeniedListenerError(err) &&
              hasMasterHostAuthMismatch()
            ) {
              if (!get().hostAuthMismatch) {
                set({ hostAuthMismatch: true });
              }
              return;
            }
            handleRoomListenerError(err);
          },
        );

        if (listenerErrorHandled || listenerSeq !== connectionSeq) {
          if (unsubscribeMasterMapSecrets) {
            unsubscribeMasterMapSecrets();
            unsubscribeMasterMapSecrets = null;
          }
        }
      };

      if (loadedRoomMasterService) {
        attachMasterMapSecrets(loadedRoomMasterService);
        if (listenerErrorHandled || listenerSeq !== connectionSeq) {
          return;
        }
      } else {
        isAttachingMasterMapSecrets = true;
        void loadRoomMasterService()
          .then((masterService) => {
            isAttachingMasterMapSecrets = false;
            attachMasterMapSecrets(masterService);
          })
          .catch((err) => {
            isAttachingMasterMapSecrets = false;
            if (listenerSeq !== connectionSeq) return;
            handleRoomListenerError(err);
          });
      }
    }

    if (
      authoritativeRole === 'master' &&
      !hostAuthMismatch &&
      !unsubscribeIntents &&
      !isAttachingMasterIntents &&
      !reconciled.isFromCache &&
      reconciled.hasReceivedSubcollectionPlayers
    ) {
      const attachMasterIntents = (masterService: RoomMasterServiceModule) => {
        if (
          listenerErrorHandled ||
          listenerSeq !== connectionSeq ||
          unsubscribeIntents
        ) {
          return;
        }
        const latestState = get();
        if (latestState.role !== 'master' || latestState.hostAuthMismatch) {
          return;
        }
        const startIntentDrainIfIdle = () => {
          if (isRestoringRoomSnapshot || activeIntentDrainToken !== null) return;
          const drainToken = Symbol('intentDrain');
          activeIntentDrainToken = drainToken;
          let drainPromise: Promise<void> | null = null;
          drainPromise = (async () => {
            try {
              while (queuedPendingIntents.size > 0) {
                if (
                  isRestoringRoomSnapshot ||
                  listenerSeq !== connectionSeq ||
                  activeIntentDrainToken !== drainToken
                ) {
                  return;
                }
                const nextIntent = Array.from(
                  queuedPendingIntents.values(),
                ).sort(
                  (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
                )[0];
                if (!nextIntent) break;
                queuedPendingIntents.delete(nextIntent.id);
                if (processingIntentIds.has(nextIntent.id)) continue;
                const latestDoc = get().roomDoc;
                if (!latestDoc || get().role !== 'master') break;
                processingIntentIds.add(nextIntent.id);
                try {
                  const result = await enqueueMasterRoomWrite(
                    async () => {
                      if (
                        isRestoringRoomSnapshot ||
                        listenerSeq !== connectionSeq ||
                        activeIntentDrainToken !== drainToken
                      ) {
                        return null;
                      }
                      const currentDoc = get().roomDoc;
                      if (!currentDoc || get().role !== 'master') {
                        return null;
                      }
                      return masterService.validateAndApplyRoomIntent(
                        roomCode,
                        nextIntent,
                        currentDoc,
                      );
                    },
                    () => null,
                  );
                  if (
                    result === null ||
                    isRestoringRoomSnapshot ||
                    listenerSeq !== connectionSeq ||
                    activeIntentDrainToken !== drainToken
                  ) {
                    return;
                  }
                  if (result.ok) {
                    clearIntentRetryState(nextIntent.id);
                    latestPendingIntentsById.delete(nextIntent.id);
                  } else if (result.retryable) {
                    const attempts =
                      (intentRetryAttempts.get(nextIntent.id) ?? 0) + 1;
                    if (attempts <= MAX_INTENT_RETRY_ATTEMPTS) {
                      intentRetryAttempts.set(nextIntent.id, attempts);
                      const delayMs = Math.min(
                        INTENT_RETRY_MAX_DELAY_MS,
                        INTENT_RETRY_BASE_DELAY_MS * Math.pow(2, attempts - 1),
                      );
                      const existingTimer = intentRetryTimers.get(nextIntent.id);
                      if (existingTimer !== undefined) {
                        clearTimeout(existingTimer);
                      }
                      const retryTimer = setTimeout(() => {
                        intentRetryTimers.delete(nextIntent.id);
                        if (isRestoringRoomSnapshot || listenerSeq !== connectionSeq) return;
                        const stillPending = latestPendingIntentsById.get(
                          nextIntent.id,
                        );
                        if (!stillPending || processingIntentIds.has(nextIntent.id)) {
                          return;
                        }
                        queuedPendingIntents.set(nextIntent.id, stillPending);
                        startIntentDrainIfIdle();
                      }, delayMs);
                      intentRetryTimers.set(nextIntent.id, retryTimer);
                    } else {
                      clearIntentRetryState(nextIntent.id);
                      latestPendingIntentsById.delete(nextIntent.id);
                      await masterService.deleteRoomIntentDoc(roomCode, nextIntent.id);
                    }
                  } else {
                    clearIntentRetryState(nextIntent.id);
                    latestPendingIntentsById.delete(nextIntent.id);
                  }
                } finally {
                  processingIntentIds.delete(nextIntent.id);
                }
              }
            } finally {
              if (activeIntentDrainToken === drainToken) {
                activeIntentDrainToken = null;
              }
              if (activeIntentDrainPromise === drainPromise) {
                activeIntentDrainPromise = null;
              }
            }
          })();
          activeIntentDrainPromise = drainPromise;
        };

        triggerActiveIntentDrain = startIntentDrainIfIdle;
        unsubscribeIntents = masterService.subscribeToRoomIntents(
          roomCode,
          (pendingIntents: RoomIntentDocument[]) => {
            if (listenerSeq !== connectionSeq) return;
            intentSnapshotSeq += 1;
            if (isRestoringRoomSnapshot) {
              bufferedRestorePendingIntents = pendingIntents;
              if (!restoreTransactionCommitted) {
                for (const intent of pendingIntents) {
                  preRestoreObservedIntentIds.add(intent.id);
                }
              }
              return;
            }
            if (discardedPreRestoreIntentIds.size > 0) {
              const latestIds = new Set(pendingIntents.map((intent) => intent.id));
              for (const discardedId of Array.from(discardedPreRestoreIntentIds)) {
                if (!latestIds.has(discardedId)) {
                  discardedPreRestoreIntentIds.delete(discardedId);
                }
              }
            }
            reconcilePendingIntentsSnapshot(pendingIntents);
          },
          (err) => {
            if (listenerSeq !== connectionSeq) return;
            clearMasterIntentListenerState();
            if (
              isPermissionDeniedListenerError(err) &&
              hasMasterHostAuthMismatch()
            ) {
              if (!get().hostAuthMismatch) {
                set({ hostAuthMismatch: true });
              }
              return;
            }
            handleRoomListenerError(err);
          },
        );

        if (listenerErrorHandled || listenerSeq !== connectionSeq) {
          if (unsubscribeIntents) {
            unsubscribeIntents();
            unsubscribeIntents = null;
          }
        }
      };

      if (loadedRoomMasterService) {
        attachMasterIntents(loadedRoomMasterService);
        if (listenerErrorHandled || listenerSeq !== connectionSeq) {
          return;
        }
      } else {
        isAttachingMasterIntents = true;
        void loadRoomMasterService()
          .then((masterService) => {
            isAttachingMasterIntents = false;
            attachMasterIntents(masterService);
          })
          .catch((err) => {
            isAttachingMasterIntents = false;
            if (listenerSeq !== connectionSeq) return;
            handleRoomListenerError(err);
          });
      }
    }

    if (
      reconciled.shouldMigrateLegacyPlayers &&
      hasMigratedLegacyPlayersForSeq !== listenerSeq
    ) {
      hasMigratedLegacyPlayersForSeq = listenerSeq;
      void loadRoomMasterService()
        .then((masterService) => {
          if (listenerSeq !== connectionSeq) return;
          return masterService.migrateLegacyRoomPlayersToSubcollection(
            roomCode,
            reconciled.legacyMigrationRootPlayers,
            new Set(reconciled.existingSubcollectionPlayerIds),
          );
        })
        .catch(() => {
          // Best-effort legacy migration; will retry on next reconnect
        });
    }

    if (
      reconciled.shouldFlushPendingLocalSync &&
      hasPendingLocalSync &&
      syncDebounceTimer === null
    ) {
      void flushPendingLocalSync(get, set);
    }
  };

  unsubscribeRoom = subscribeToRoom(
    roomCode,
    (event) => {
      if (listenerSeq !== connectionSeq) return;
      roomSnapshotCoordinatorState = applyRootSnapshotToCoordinator(
        roomSnapshotCoordinatorState,
        event,
      );
      reconcileCurrentSnapshots();
    },
    handleRoomListenerError,
  );

  if (listenerErrorHandled || listenerSeq !== connectionSeq) {
    if (unsubscribeRoom) {
      unsubscribeRoom();
      unsubscribeRoom = null;
    }
    return;
  }

  // Subcollection /rooms/{roomCode}/players listener (UID-isolated player docs)
  unsubscribePlayers = subscribeToRoomPlayers(
    roomCode,
    (playersEvent) => {
      if (listenerSeq !== connectionSeq) return;
      roomSnapshotCoordinatorState = applyPlayersSnapshotToCoordinator(
        roomSnapshotCoordinatorState,
        playersEvent,
      );
      reconcileCurrentSnapshots();
    },
    handleRoomListenerError,
  );

  if (listenerErrorHandled || listenerSeq !== connectionSeq) {
    if (unsubscribePlayers) {
      unsubscribePlayers();
      unsubscribePlayers = null;
    }
    return;
  }

  // Local -> Remote auto-sync (debounced field-level diff update of players.{playerId})
  unsubscribeLocalStore = useGameStore.subscribe((state, prevState) => {
    if (isLocalSyncSuppressed()) return;
    if (!get().hasHydratedRemoteSelf || get().roomDoc === null) return;
    if (prevState.liveBackup !== null && state.liveBackup === null) return;
    let changed = false;
    if (state.team !== prevState.team) {
      dirtyLocalFields.add('team');
      changed = true;
    }
    if (state.box !== prevState.box) {
      dirtyLocalFields.add('pcBox');
      changed = true;
    }
    if (state.trainer.name !== prevState.trainer.name) {
      dirtyLocalFields.add('trainerName');
      changed = true;
    }
    if (state.trainer.rank !== prevState.trainer.rank) {
      dirtyLocalFields.add('trainerRank');
      changed = true;
    }
    if (state.trainer.money !== prevState.trainer.money) {
      dirtyLocalFields.add('money');
      changed = true;
    }
    if (state.trainer.inventory !== prevState.trainer.inventory) {
      dirtyLocalFields.add('inventory');
      changed = true;
    }
    if (
      !areSyncValuesEqual(
        state.trainer.openPotionUnits,
        prevState.trainer.openPotionUnits,
      )
    ) {
      dirtyLocalFields.add('openPotionUnits');
      changed = true;
    }
    if (state.trainer.megaCharges !== prevState.trainer.megaCharges) {
      dirtyLocalFields.add('megaCharges');
      changed = true;
    }
    if (state.trainer.pokedex !== prevState.trainer.pokedex) {
      dirtyLocalFields.add('pokedex');
      changed = true;
    }
    if (state.trainer.eggs !== prevState.trainer.eggs) {
      dirtyLocalFields.add('eggs');
      changed = true;
    }
    if (state.trainer.ribbons !== prevState.trainer.ribbons) {
      dirtyLocalFields.add('ribbons');
      changed = true;
    }
    if (state.trainer.badges !== prevState.trainer.badges) {
      dirtyLocalFields.add('badges');
      changed = true;
    }
    if (state.trainer.badgeList !== prevState.trainer.badgeList) {
      dirtyLocalFields.add('badgeList');
      changed = true;
    }
    if (
      !areSyncValuesEqual(
        extractTrainerSheetFromTrainer(state.trainer),
        extractTrainerSheetFromTrainer(prevState.trainer),
      )
    ) {
      dirtyLocalFields.add('trainerSheet');
      changed = true;
    }
    if (!changed) return;

    hasPendingLocalSync = true;

    if (syncDebounceTimer !== null) {
      clearTimeout(syncDebounceTimer);
      syncDebounceTimer = null;
    }
    cancelLocalSyncRetryTimer();

    if (!get().isOnline || unsubscribeRoom === null) {
      return;
    }

    syncDebounceTimer = setTimeout(() => {
      syncDebounceTimer = null;
      void flushPendingLocalSync(get, set);
    }, 250);
  });
}

async function executeJoinRoom(
  rawCode: string,
  trainerNameOverride: string | undefined,
  options:
    | {
        confirmReclaimExistingName?: boolean;
      }
    | undefined,
  seq: number,
  set: (partial: Partial<RoomStoreState>) => void,
  get: () => RoomStoreState,
): Promise<boolean> {
  cancelReconnectRetryTimer({ resetAttempts: true });
  const prevState = get();
  if (
    prevState.hasHydratedRemoteSelf &&
    prevState.roomCode &&
    (prevState.status === 'connected' || prevState.status === 'reconnecting') &&
    hasPendingOrInFlightLocalSync()
  ) {
    teardownSubscriptions(set, { preservePendingLocalSync: true });
    const flushRes = await flushPendingLocalSync(get, set, {
      allowWhileDisconnecting: true,
      silentStatusUpdate: true,
    });
    if (seq !== connectionSeq) return false;
    if (!flushRes.ok) {
      const errorText = flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR;
      attachRoomListeners(prevState.roomCode, set, get, {
        preservePendingLocalSync: true,
      });
      set({ errorMessage: errorText });
      return false;
    }
  }

  teardownSubscriptions(set);
  set({
    status: 'connecting',
    roomCode: null,
    role: null,
    roomDoc: null,
    isFromCache: false,
    hasHydratedRemoteSelf: false,
    hostAuthMismatch: false,
    errorMessage: null,
    pendingNameConflict: null,
  });

  const game = useGameStore.getState();
  const localTrainer = game.liveBackup?.trainer ?? game.trainer;
  const playerId = get().playerId;

  try {
    // Si carica solo lo stato salvato su Firestore: la squadra locale
    // non viene mai scritta nella stanza.
    const joinResult = await joinLiveRoom({
      roomCode: rawCode,
      playerId,
      trainerName: trainerNameOverride?.trim() || localTrainer.name,
      trainerRank: localTrainer.rank,
      confirmReclaimExistingName: options?.confirmReclaimExistingName,
    });

    if (seq !== connectionSeq) return false;

    if (!joinResult.ok) {
      teardownSubscriptions(set);
      if (useGameStore.getState().liveBackup) {
        useGameStore.getState().exitLiveSession();
      }
      if (joinResult.nameConflict.role === 'master') {
        set({
          status: 'error',
          roomCode: null,
          role: null,
          roomDoc: null,
          isFromCache: false,
          hasHydratedRemoteSelf: false,
          hostAuthMismatch: false,
          pendingNameConflict: null,
          errorMessage: MASTER_NAME_RESERVED_ERROR,
        });
        return false;
      }
      set({
        status: 'disconnected',
        roomCode: null,
        role: null,
        roomDoc: null,
        isFromCache: false,
        hasHydratedRemoteSelf: false,
        hostAuthMismatch: false,
        pendingNameConflict: joinResult.nameConflict,
        errorMessage: null,
      });
      return false;
    }

    const { roomCode, roomDoc, playerId: effectiveId } = joinResult;
    const role: RoomRole = deriveAuthoritativeRoomRole(roomDoc, effectiveId);
    const hostAuthMismatch = hasHostAuthUidMismatch(
      roomDoc,
      effectiveId,
      getCurrentAuthUid(),
    );

    if (role === 'master') {
      await Promise.all([loadRoomMasterService(), loadRoomSceneHelpers()]);
      if (seq !== connectionSeq) return false;
    }

    const self = roomDoc.players[effectiveId];

    useGameStore.getState().enterLiveSession({
      team: self?.team ?? [],
      pcBox: normalizePcBox(self?.pcBox),
      trainerName: self?.trainerName ?? localTrainer.name,
      trainerRank: self?.trainerRank ?? localTrainer.rank,
      money: self?.money,
      inventory: self?.inventory,
      openPotionUnits: self?.openPotionUnits,
      megaCharges: self?.megaCharges,
      pokedex: self?.pokedex,
      eggs: self?.eggs,
      ribbons: self?.ribbons,
      badges: self?.badges,
      badgeList: self?.badgeList,
      trainerSheet: self?.trainerSheet,
    });

    const resolvedRoomTrainerName =
      self?.trainerName?.trim() ||
      trainerNameOverride?.trim() ||
      localTrainer.name.trim() ||
      null;

    set({
      playerId: effectiveId,
      status: 'connected',
      roomCode,
      role,
      savedRoomCode: roomCode,
      savedRole: role,
      savedRoomTrainerName: resolvedRoomTrainerName,
      roomDoc,
      isFromCache: false,
      hasHydratedRemoteSelf: true,
      hostAuthMismatch,
      errorMessage: null,
      pendingNameConflict: null,
    });

    attachRoomListeners(roomCode, set, get, {
      initialSelfPatchId: self?.lastPatchId,
      initialHydratedRemoteSelf: true,
    });
    return true;
  } catch (err) {
    if (seq !== connectionSeq) return false;
    teardownSubscriptions(set);
    if (useGameStore.getState().liveBackup) {
      useGameStore.getState().exitLiveSession();
    }
    if (err instanceof PendingSeatReclaimError) {
      set({
        status: 'disconnected',
        roomCode: null,
        role: null,
        roomDoc: null,
        isFromCache: false,
        hasHydratedRemoteSelf: false,
        hostAuthMismatch: false,
        pendingNameConflict: null,
        errorMessage: err.message,
      });
      return false;
    }
    set({
      status: 'error',
      roomCode: null,
      role: null,
      roomDoc: null,
      isFromCache: false,
      hasHydratedRemoteSelf: false,
      hostAuthMismatch: false,
      pendingNameConflict: null,
      errorMessage: formatFirestoreError(err),
    });
    return false;
  }
}


const MASTER_ONLY_ERROR = 'Azione consentita solo al Master della stanza.';
const OWNERSHIP_ONLY_ERROR =
  'Puoi modificare solo il tuo allenatore e la tua squadra.';

function requireMasterRole(
  state: RoomStoreState,
  set: (partial: Partial<RoomStoreState>) => void,
): boolean {
  if (state.role === 'master') return true;
  set({ errorMessage: MASTER_ONLY_ERROR });
  return false;
}

function requirePlayerOwnership(
  state: RoomStoreState,
  set: (partial: Partial<RoomStoreState>) => void,
  targetPlayerId: string | null | undefined,
): boolean {
  if (state.role === 'master') return true;
  if (targetPlayerId && targetPlayerId === state.playerId) return true;
  set({ errorMessage: OWNERSHIP_ONLY_ERROR });
  return false;
}

function findMapTokenInRoomDoc(
  state: RoomStoreState,
  mapId: string,
  tokenId: string,
): MapToken | null {
  if (!state.roomDoc?.mapState) return null;
  const mapState = normalizeRoomMapState(state.roomDoc.mapState);
  const scene = mapState.maps.find((m) => m.id === mapId);
  return scene?.tokens.find((t) => t.id === tokenId) ?? null;
}

async function runMasterMapAction(
  get: () => RoomStoreState,
  set: (partial: Partial<RoomStoreState>) => void,
  action: RoomMapAction,
): Promise<boolean> {
  const initialState = get();
  const roomCode = initialState.roomCode;
  if (!roomCode || initialState.role !== 'master' || isRestoringRoomSnapshot) {
    return false;
  }
  const expectedSeq = connectionSeq;
  const expectedEpoch = masterRoomWriteEpoch;

  const isStillValidSession = (): boolean => {
    if (
      isRestoringRoomSnapshot ||
      connectionSeq !== expectedSeq ||
      masterRoomWriteEpoch !== expectedEpoch
    ) {
      return false;
    }
    const latestState = get();
    return latestState.roomCode === roomCode && latestState.role === 'master';
  };

  return enqueueMasterRoomWrite(
    async () => {
      if (!isStillValidSession()) return false;
      const currentState = get();
      try {
        const res = await (await loadRoomMasterService()).executeRoomMapActionTransaction(
          roomCode,
          action,
          {
            role: 'master',
            playerId: currentState.playerId,
          },
          {
            onAssetUploaded: (asset) => {
              if (isStillValidSession()) {
                cacheMapAssetUrl(asset.assetId, asset.dataUrl, set);
              }
            },
            onAssetsDeleted: (assetIds) => {
              if (isStillValidSession()) {
                evictMapAssetUrls(assetIds, set);
              }
            },
          },
        );
        if (!isStillValidSession()) return false;
        if (res && get().errorMessage) {
          set({ errorMessage: null });
        }
        return res !== null;
      } catch (err) {
        if (!isStillValidSession()) return false;
        set({
          errorMessage:
            err instanceof MapAuthorizationError
              ? err.message
              : formatFirestoreError(err),
        });
        return false;
      }
    },
    () => false,
  );
}

async function runMasterMapMutation(
  get: () => RoomStoreState,
  set: (partial: Partial<RoomStoreState>) => void,
  mutator: (
    prev: RoomMapState,
    now: number,
    actor: MapMutationActor,
  ) => RoomMapState,
): Promise<boolean> {
  const initialState = get();
  const roomCode = initialState.roomCode;
  if (!roomCode || initialState.role !== 'master' || isRestoringRoomSnapshot) {
    return false;
  }
  const expectedSeq = connectionSeq;
  const expectedEpoch = masterRoomWriteEpoch;

  const isStillValidSession = (): boolean => {
    if (
      isRestoringRoomSnapshot ||
      connectionSeq !== expectedSeq ||
      masterRoomWriteEpoch !== expectedEpoch
    ) {
      return false;
    }
    const latestState = get();
    return latestState.roomCode === roomCode && latestState.role === 'master';
  };

  return enqueueMasterRoomWrite(
    async () => {
      if (!isStillValidSession()) return false;
      const currentState = get();
      try {
        const res = await (
          await loadRoomMasterService()
        ).mutateRoomMapStateTransaction(
          roomCode,
          (prev) =>
            mutator(prev, Date.now(), {
              role: 'master',
              playerId: currentState.playerId,
            }),
          { publicOnly: false },
        );
        if (!isStillValidSession()) return false;
        if (res && get().errorMessage) {
          set({ errorMessage: null });
        }
        return res !== null;
      } catch (err) {
        if (!isStillValidSession()) return false;
        set({
          errorMessage:
            err instanceof MapAuthorizationError
              ? err.message
              : formatFirestoreError(err),
        });
        return false;
      }
    },
    () => false,
  );
}

export async function patchRoomMapFogCells(
  mapId: string,
  addKeys: readonly string[],
  removeKeys: readonly string[],
  fogEnabled?: boolean,
): Promise<boolean> {
  const get = useRoomStore.getState;
  const set = useRoomStore.setState;
  const state = get();
  if (!state.roomCode) return false;
  if (!requireMasterRole(state, set)) return false;
  const flushRes = await flushPendingLocalSync(get, set);
  if (!flushRes.ok) return false;
  return runMasterMapAction(get, set, {
    kind: 'patch_fog_cells',
    mapId,
    addKeys,
    removeKeys,
    fogEnabled,
  });
}

async function isPokemonOwnedByPlayer(
  state: RoomStoreState,
  refId: string | null | undefined,
): Promise<boolean> {
  const { validation } = await loadCombatValidationHelpers();
  return validation.isPokemonOwnedByPlayerInRoomDoc(state.roomDoc, state.playerId, refId);
}

async function isPokemonInPlayerTeam(
  state: RoomStoreState,
  refOrInstanceId: string | null | undefined,
): Promise<boolean> {
  const { policy } = await loadCombatValidationHelpers();
  return policy.isOwnedPokemonInRoomDoc(state.roomDoc, state.playerId, refOrInstanceId);
}

async function isAllowedPlayerBattlefieldPatch(
  state: RoomStoreState,
  patch: Partial<BattlefieldState>,
): Promise<boolean> {
  const { policy } = await loadCombatValidationHelpers();
  return policy.isAllowedPlayerBattlefieldPatchInRoomDoc(
    { roomDoc: state.roomDoc, playerId: state.playerId, role: state.role },
    patch,
  );
}

async function canPlayerResolvePendingReactionPrompt(
  state: RoomStoreState,
  prompt: PendingReactionPrompt | undefined,
): Promise<boolean> {
  if (state.role === 'master') return true;
  if (!prompt) return false;
  const { canUserRespondToPendingReaction } = await loadTurnTrackerHelpers();
  const permission = canUserRespondToPendingReaction({
    prompt,
    isLive: true,
    isMaster: false,
    localPlayerId: state.playerId,
  });
  return permission.canRespond;
}

async function isBattleActive(state: RoomStoreState): Promise<boolean> {
  const { validation } = await loadCombatValidationHelpers();
  return validation.isBattleActiveInRoomDoc(state.roomDoc);
}

async function isPokemonRefAllowedForPlayer(
  state: RoomStoreState,
  refId: string,
): Promise<boolean> {
  const { validation } = await loadCombatValidationHelpers();
  return validation.isPokemonRefAllowedForPlayerInRoomDoc(state, refId);
}

async function isPendingReactionPromptAllowedForPlayer(
  state: RoomStoreState,
  prompt: PendingReactionPrompt | null | undefined,
): Promise<boolean> {
  const { validation } = await loadCombatValidationHelpers();
  return validation.isPendingReactionPromptAllowedForPlayerInRoomDoc(state, prompt);
}

async function runRoomMutation(
  get: () => RoomStoreState,
  set: (partial: Partial<RoomStoreState>) => void,
  fn: (roomCode: string, state: RoomStoreState) => Promise<boolean | void>,
): Promise<boolean> {
  const state = get();
  if (!state.roomCode) return false;
  try {
    const res = await fn(state.roomCode, state);
    if (res === false) {
      return false;
    }
    if (get().errorMessage) {
      set({ errorMessage: null });
    }
    return true;
  } catch (err) {
    set({
      errorMessage: formatFirestoreError(err),
    });
    return false;
  }
}


function normalizeStatModifiersAndChannels(
  modifiers: StatModifiers | undefined,
  channels?: DetailedStatModifiers,
): {
  modifiers: StatModifiers;
  channels: DetailedStatModifiers;
} {
  const nextModifiers: StatModifiers = {};
  const nextChannels: DetailedStatModifiers = {};
  if (modifiers) {
    for (const [rawKey, rawValue] of Object.entries(modifiers) as Array<
      [keyof StatModifiers, number | undefined]
    >) {
      if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) continue;
      const clamped = Math.min(3, Math.max(-3, rawValue));
      nextModifiers[rawKey] = clamped;
      const existingChannel = channels?.[rawKey];
      if (
        existingChannel &&
        typeof existingChannel.buff === 'number' &&
        Number.isFinite(existingChannel.buff) &&
        typeof existingChannel.debuff === 'number' &&
        Number.isFinite(existingChannel.debuff)
      ) {
        nextChannels[rawKey] = {
          buff: Math.min(3, Math.max(0, existingChannel.buff)),
          debuff: Math.min(3, Math.max(0, existingChannel.debuff)),
        };
      } else {
        nextChannels[rawKey] = {
          buff: Math.max(0, clamped),
          debuff: Math.max(0, -clamped),
        };
      }
    }
  }
  return { modifiers: nextModifiers, channels: nextChannels };
}

export type LiveRoomRuntimeActions = Omit<
  RoomStoreState,
  | 'playerId'
  | 'savedRoomCode'
  | 'savedRole'
  | 'savedRoomTrainerName'
  | 'status'
  | 'roomCode'
  | 'role'
  | 'roomDoc'
  | 'mapAssetUrlsById'
  | 'mapAssetStatusById'
  | 'isFromCache'
  | 'isOnline'
  | 'hasHydratedRemoteSelf'
  | 'hostAuthMismatch'
  | 'errorMessage'
  | 'pendingNameConflict'
  | 'clearError'
  | 'clearPendingNameConflict'
>;

export function createLiveRoomRuntimeActions(
  set: (partial: Partial<RoomStoreState>) => void,
  get: () => RoomStoreState,
): LiveRoomRuntimeActions {
  return {
      setOnlineStatus: (online) => {
        const cur = get();
        if (!online) {
          cancelReconnectRetryTimer();
          cancelLocalSyncRetryTimer();
          if (syncDebounceTimer !== null) {
            clearTimeout(syncDebounceTimer);
            syncDebounceTimer = null;
            hasPendingLocalSync = true;
          }
          const nextStatus: RoomConnectionStatus =
            cur.roomCode &&
            (cur.status === 'connected' || cur.status === 'reconnecting')
              ? 'reconnecting'
              : cur.status;
          set({ isOnline: false, status: nextStatus });
          return;
        }

        const activeCode = cur.roomCode ?? cur.savedRoomCode;
        if (!activeCode) {
          set({ isOnline: true });
          return;
        }

        const hasAuth = Boolean(getCurrentAuthUid());
        const hasAuthenticatedListener =
          unsubscribeRoom !== null && listenerAttachedWithAuth && hasAuth;

        const canBeConnected = Boolean(
          cur.roomCode &&
            hasAuthenticatedListener &&
            cur.roomDoc !== null &&
            !cur.isFromCache &&
            (cur.status === 'connected' || cur.status === 'reconnecting'),
        );

        if (canBeConnected) {
          cancelReconnectRetryTimer({ resetAttempts: true });
          cancelLocalSyncRetryTimer({ resetAttempts: true });
          set({ isOnline: true, status: 'connected' });
          if (
            cur.hasHydratedRemoteSelf &&
            hasPendingLocalSync &&
            syncDebounceTimer === null
          ) {
            void flushPendingLocalSync(get, set);
          }
          return;
        }

        const needsAuthReattach =
          unsubscribeRoom !== null && (!listenerAttachedWithAuth || !hasAuth);
        const needsListenerRecovery =
          unsubscribeRoom === null || cur.status === 'error' || needsAuthReattach;

        if (needsListenerRecovery) {
          if (cur.roomCode) {
            const normalized = normalizeRoomCode(cur.roomCode);
            const seq = ++connectionSeq;
            cancelReconnectRetryTimer({ resetAttempts: true });
            if (needsAuthReattach) {
              teardownSubscriptions(set, {
                preservePendingLocalSync: cur.hasHydratedRemoteSelf,
                keepLocalStoreSubscription: true,
              });
            }
            set({
              isOnline: true,
              status: 'reconnecting',
              roomCode: normalized,
              role: cur.role ?? cur.savedRole ?? 'player',
            });
            void runAuthenticatedListenerRecovery(normalized, seq, set, get);
          } else {
            set({ isOnline: true });
            void get().reconnectSavedRoom();
          }
          return;
        }

        set({
          isOnline: true,
          status: cur.roomCode ? 'reconnecting' : cur.status,
        });
      },

      flushPendingSync: async () => {
        if (syncDebounceTimer !== null) {
          clearTimeout(syncDebounceTimer);
          syncDebounceTimer = null;
          hasPendingLocalSync = true;
        }
        return flushPendingLocalSync(get, set);
      },

      createRoom: async (trainerNameOverride) => {
        const seq = ++connectionSeq;
        cancelReconnectRetryTimer({ resetAttempts: true });
        const prevState = get();

        if (
          prevState.hasHydratedRemoteSelf &&
          prevState.roomCode &&
          (prevState.status === 'connected' ||
            prevState.status === 'reconnecting') &&
          hasPendingOrInFlightLocalSync()
        ) {
          teardownSubscriptions(set, { preservePendingLocalSync: true });
          const flushRes = await flushPendingLocalSync(get, set, {
            allowWhileDisconnecting: true,
            silentStatusUpdate: true,
          });
          if (seq !== connectionSeq) return false;
          if (!flushRes.ok) {
            const errorText = flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR;
            attachRoomListeners(prevState.roomCode, set, get, {
              preservePendingLocalSync: true,
            });
            set({ errorMessage: errorText });
            return false;
          }
        }

        teardownSubscriptions(set);
        set({
          status: 'connecting',
          roomCode: null,
          role: null,
          roomDoc: null,
          isFromCache: false,
          hasHydratedRemoteSelf: false,
          hostAuthMismatch: false,
          errorMessage: null,
          pendingNameConflict: null,
        });

        const game = useGameStore.getState();
        const playerId = get().playerId;
        const hostName =
          trainerNameOverride?.trim() ||
          (game.liveBackup?.trainer ?? game.trainer).name;
        const hostRank = (game.liveBackup?.trainer ?? game.trainer).rank;

        try {
          // La stanza nasce sempre pulita: nessun dato locale viene copiato.
          const [masterService] = await Promise.all([
            loadRoomMasterService(),
            loadRoomSceneHelpers(),
          ]);
          const { roomCode, roomDoc } = await masterService.createLiveRoom({
            hostId: playerId,
            trainerName: hostName,
            trainerRank: hostRank,
            defenseMode: game.defenseMode,
          });

          if (seq !== connectionSeq) return false;

          const self = roomDoc.players[playerId];

          useGameStore.getState().enterLiveSession({
            team: self?.team ?? [],
            pcBox: normalizePcBox(self?.pcBox),
            trainerName: self?.trainerName ?? hostName,
            trainerRank: self?.trainerRank ?? hostRank,
            money: self?.money,
            inventory: self?.inventory,
            openPotionUnits: self?.openPotionUnits,
            megaCharges: self?.megaCharges,
            pokedex: self?.pokedex,
            eggs: self?.eggs,
            ribbons: self?.ribbons,
            badges: self?.badges,
            badgeList: self?.badgeList,
            trainerSheet: self?.trainerSheet,
          });

          const resolvedHostTrainerName =
            self?.trainerName?.trim() || hostName.trim() || null;

          set({
            status: 'connected',
            roomCode,
            role: 'master',
            savedRoomCode: roomCode,
            savedRole: 'master',
            savedRoomTrainerName: resolvedHostTrainerName,
            roomDoc,
            isFromCache: false,
            hasHydratedRemoteSelf: true,
            hostAuthMismatch: false,
            errorMessage: null,
            pendingNameConflict: null,
          });

          attachRoomListeners(roomCode, set, get, {
            initialSelfPatchId: self?.lastPatchId,
            initialHydratedRemoteSelf: true,
          });
          return true;
        } catch (err) {
          if (seq !== connectionSeq) return false;
          teardownSubscriptions(set);
          if (useGameStore.getState().liveBackup) {
            useGameStore.getState().exitLiveSession();
          }
          set({
            status: 'error',
            roomCode: null,
            role: null,
            roomDoc: null,
            isFromCache: false,
            hasHydratedRemoteSelf: false,
            hostAuthMismatch: false,
            pendingNameConflict: null,
            errorMessage: formatFirestoreError(err),
          });
          return false;
        }
      },

      joinRoom: async (rawCode, trainerNameOverride, options) => {
        const seq = ++connectionSeq;
        return executeJoinRoom(
          rawCode,
          trainerNameOverride,
          options,
          seq,
          set,
          get,
        );
      },

      leaveRoom: async () => {
        const seq = ++connectionSeq;
        cancelReconnectRetryTimer({ resetAttempts: true });
        const { roomCode, status, hasHydratedRemoteSelf } = get();
        const shouldFlush = Boolean(
          hasHydratedRemoteSelf &&
            roomCode &&
            (status === 'connected' || status === 'reconnecting') &&
            hasPendingOrInFlightLocalSync(),
        );

        // Ferma prima i listener così nessun evento remoto o nuovo debounce interferisce col flush
        teardownSubscriptions(set, { preservePendingLocalSync: shouldFlush });

        let flushErrorMessage: string | null = null;
        if (shouldFlush) {
          const flushRes = await flushPendingLocalSync(get, set, {
            allowWhileDisconnecting: true,
            silentStatusUpdate: true,
          });
          if (!flushRes.ok) {
            flushErrorMessage =
              flushRes.errorMessage ??
              'Impossibile completare la sincronizzazione finale prima di uscire dalla stanza.';
          }
        }

        if (seq !== connectionSeq) return;

        cancelPendingLocalSync({ clearDirty: true });
        latestRemoteSelfSource = null;
        hasReceivedServerPlayersSnapshot = false;
        lastSentSelfSnapshot = null;

        set({
          status: 'disconnected',
          roomCode: null,
          role: null,
          savedRoomCode: null,
          savedRole: null,
          savedRoomTrainerName: null,
          roomDoc: null,
          isFromCache: false,
          hasHydratedRemoteSelf: false,
          hostAuthMismatch: false,
          pendingNameConflict: null,
          errorMessage: flushErrorMessage,
        });

        // Ripristina la sessione locale (squadra e profilo da localStorage)
        useGameStore.getState().exitLiveSession();

        // Ensure local Arena fallback IDs remain valid offline (including local NPC roster)
        const local = useGameStore.getState();
        const localTeamIds = new Set(local.team.map((p) => p.instanceId));
        const localWildIds = new Set(local.wildRoster.map((w) => w.instanceId));
        const localNpcIds = new Set(
          local.npcRoster.flatMap((npc) => npc.team.map((p) => p.instanceId)),
        );
        const allLocalIds = new Set([
          ...localTeamIds,
          ...localWildIds,
          ...localNpcIds,
        ]);

        const attackerInvalid = Boolean(
          local.arena.attackerId && !allLocalIds.has(local.arena.attackerId),
        );
        const defenderInvalid = Boolean(
          local.arena.defenderId && !allLocalIds.has(local.arena.defenderId),
        );

        if (attackerInvalid || defenderInvalid) {
          const nextAttackerId = attackerInvalid
            ? (local.team[0]?.instanceId ?? null)
            : local.arena.attackerId;
          const nextDefenderId = defenderInvalid
            ? (local.wildRoster[0]?.instanceId ??
                local.npcRoster[0]?.team[0]?.instanceId ??
                local.team.find((p) => p.instanceId !== nextAttackerId)
                  ?.instanceId ??
                null)
            : local.arena.defenderId;
          useGameStore.setState({
            arena: {
              ...local.arena,
              attackerId: nextAttackerId,
              defenderId: nextDefenderId,
            },
          });
        }

        // I dati della stanza su Firestore restano intatti.
      },

      reconnectSavedRoom: async () => {
        const {
          savedRoomCode,
          savedRole,
          savedRoomTrainerName,
          status,
          isOnline,
        } = get();
        if (
          !savedRoomCode ||
          status === 'connected' ||
          status === 'connecting' ||
          (status === 'reconnecting' && unsubscribeRoom !== null)
        ) {
          return;
        }
        const seq = ++connectionSeq;
        const normalized = normalizeRoomCode(savedRoomCode);
        if (!isOnline) {
          const gameState = useGameStore.getState();
          if (!gameState.liveBackup) {
            runWithSuppressedLocalSync(() => {
              gameState.enterLiveSession({
                team: [],
                pcBox: [],
                trainerName: savedRoomTrainerName ?? gameState.trainer.name,
                trainerRank: gameState.trainer.rank,
                pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
                eggs: [],
                ribbons: [],
                badges: 0,
                badgeList: [],
                trainerSheet:
                  get().roomDoc?.players?.[get().playerId]?.trainerSheet,
              });
            });
          }
          if (savedRole === 'master') {
            try {
              await Promise.all([
                loadRoomMasterService(),
                loadRoomSceneHelpers(),
              ]);
            } catch {
              // Retry lazily when listeners activate or a Master action runs.
            }
          }
          if (seq !== connectionSeq) return;
          set({
            status: 'reconnecting',
            roomCode: normalized,
            role: savedRole ?? 'player',
            errorMessage: null,
            pendingNameConflict: null,
          });
          attachRoomListeners(normalized, set, get, {
            preservePendingLocalSync: get().hasHydratedRemoteSelf,
          });
          return;
        }

        await ensureFirebaseAuth();
        if (seq !== connectionSeq) return;
        const ok = await executeJoinRoom(
          normalized,
          savedRoomTrainerName ?? undefined,
          undefined,
          seq,
          set,
          get,
        );
        if (seq !== connectionSeq) return;
        if (!ok && get().status === 'error') {
          // If the saved room was deleted cleanly, return quietly to offline mode
          const msg = get().errorMessage ?? '';
          if (msg.includes('Stanza non trovata')) {
            teardownSubscriptions(set);
            if (useGameStore.getState().liveBackup) {
              useGameStore.getState().exitLiveSession();
            }
            set({
              status: 'disconnected',
              roomCode: null,
              hasHydratedRemoteSelf: false,
              role: null,
              savedRoomCode: null,
              savedRole: null,
              savedRoomTrainerName: null,
              roomDoc: null,
              isFromCache: false,
              hostAuthMismatch: false,
              pendingNameConflict: null,
              errorMessage: null,
            });
          }
        }
      },

      updateRoomPokemon: async (refId, updater) => {
        const current = get();
        if (!current.roomCode) return false;
        if (!await isPokemonRefAllowedForPlayer(current, refId)) {
          set({ errorMessage: OWNERSHIP_ONLY_ERROR });
          return false;
        }
        const isOwnedTarget =
          current.role === 'master' || await isPokemonOwnedByPlayer(current, refId);
        if (refId.startsWith(`${current.playerId}:`) || !refId.includes(':')) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) return false;
        }
        return runRoomMutation(get, set, async (roomCode) => {
          const {
            validation: { restrictToBattleSafePokemonFields },
            policy: {
              CLEARABLE_NON_OWNED_COMBAT_SAFE_POKEMON_KEYS,
              encodeIntentPatchClears,
            },
          } = await loadCombatValidationHelpers();
          const patchId = generatePatchId();
          const rawFn =
            typeof updater === 'function'
              ? updater
              : (p: PokemonInstance) => ({ ...p, ...updater });
          const fn = isOwnedTarget
            ? rawFn
            : (p: PokemonInstance) =>
                restrictToBattleSafePokemonFields(p, rawFn(p));
          if (current.role !== 'master') {
            if (isOwnedTarget) {
              const colonIdx = refId.indexOf(':');
              const instanceId =
                colonIdx >= 0 ? refId.slice(colonIdx + 1) : refId;
              await updateOwnPlayerEntryTransaction(
                roomCode,
                current.playerId,
                (player) => {
                  const idx = (player.team ?? []).findIndex(
                    (p) => p.instanceId === instanceId,
                  );
                  if (idx < 0) return { nextPlayer: null, result: false };
                  const nextTeam = player.team.map((p, i) =>
                    i === idx ? fn(p) : p,
                  );
                  return {
                    nextPlayer: {
                      ...player,
                      team: nextTeam,
                      updatedAt: Date.now(),
                      lastPatchId: patchId,
                    },
                    result: true,
                  };
                },
              );
              return;
            }
            const currentTarget =
              typeof updater === 'function'
                ? (() => {
                    const doc = get().roomDoc;
                    if (!doc) return null;
                    if (refId.startsWith('wild:')) {
                      const wid = refId.slice(5);
                      return (
                        (doc.wildRoster ?? []).find(
                          (w) => w.instanceId === wid,
                        ) ?? null
                      );
                    }
                    if (refId.startsWith('npc:')) {
                      const [, npcId, instId] = refId.split(':');
                      const npc = (doc.npcRoster ?? []).find(
                        (n) => n.id === npcId,
                      );
                      return (
                        npc?.team.find((m) => m.instanceId === instId) ?? null
                      );
                    }
                    const [pid, instId] = refId.split(':');
                    if (!pid || !instId) return null;
                    return (
                      doc.players?.[pid]?.team?.find(
                        (m) => m.instanceId === instId,
                      ) ?? null
                    );
                  })()
                : null;
            let computedPatch: Record<string, unknown>;
            if (typeof updater === 'function') {
              if (currentTarget) {
                const candidate = rawFn(currentTarget);
                const nextTarget = restrictToBattleSafePokemonFields(
                  currentTarget,
                  candidate,
                );
                computedPatch = {
                  ...(nextTarget as unknown as Record<string, unknown>),
                };
                delete computedPatch.instanceId;
                const prevRec = currentTarget as unknown as Record<
                  string,
                  unknown
                >;
                const nextRec = nextTarget as unknown as Record<
                  string,
                  unknown
                >;
                const candRec = candidate as unknown as Record<string, unknown>;
                for (const key of CLEARABLE_NON_OWNED_COMBAT_SAFE_POKEMON_KEYS) {
                  if (
                    (prevRec[key] !== undefined &&
                      nextRec[key] === undefined) ||
                    (key in candRec && candRec[key] === undefined)
                  ) {
                    computedPatch[key] = null;
                  }
                }
              } else {
                computedPatch = {};
              }
            } else {
              computedPatch = encodeIntentPatchClears(
                updater as Record<string, unknown>,
                CLEARABLE_NON_OWNED_COMBAT_SAFE_POKEMON_KEYS,
              );
              delete computedPatch.instanceId;
            }
            const res = await submitRoomIntent(roomCode, {
              kind: 'arena_patch_pokemon',
              playerId: current.playerId,
              payload: { refId, patch: computedPatch, patchId },
            });
            if (!res.ok) {
              throw new Error(
                res.reason ?? 'Impossibile inviare modifica Pokémon.',
              );
            }
            return;
          }
          await (await loadRoomMasterService()).patchRoomPokemonTransaction(roomCode, refId, fn, patchId);
        });
      },

      setRoomAttacker: async (refId, battlefieldPatch) => {
        const state = get();
        if (!state.roomCode) return false;
        if (state.role !== 'master') {
          if (state.roomDoc?.arena?.battleStatus !== 'active') {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return false;
          }
          if (!await isPokemonOwnedByPlayer(state, refId)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return false;
          }
          const hasBattlefieldPatch =
            Boolean(battlefieldPatch) &&
            Object.keys(battlefieldPatch!).some(
              (k) =>
                battlefieldPatch![k as keyof BattlefieldState] !== undefined,
            );
          if (
            hasBattlefieldPatch &&
            !await isAllowedPlayerBattlefieldPatch(state, battlefieldPatch!)
          ) {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return false;
          }
          return runRoomMutation(get, set, async (roomCode) => {
            const res = await submitRoomIntent(roomCode, {
              kind: 'arena_set_attacker',
              playerId: state.playerId,
              payload: hasBattlefieldPatch
                ? { refId, battlefieldPatch }
                : { refId },
            });
            if (!res.ok) {
              throw new Error(
                res.reason ?? 'Impossibile impostare l’attaccante.',
              );
            }
          });
        }
        return runRoomMutation(get, set, async (roomCode) => {
          const fields: Record<string, unknown> = {
            ...(refId !== null ? { 'arena.battleStatus': 'active' } : {}),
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
          if (battlefieldPatch && Object.keys(battlefieldPatch).length > 0) {
            await (await loadRoomMasterService()).updateRoomFieldsWithBattlefieldTransaction(
              roomCode,
              fields,
              battlefieldPatch,
            );
          } else {
            await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, fields);
          }
        });
      },

      setRoomDefender: async (refId, battlefieldPatch) => {
        const state = get();
        if (!state.roomCode) return false;
        if (state.role !== 'master') {
          if (state.roomDoc?.arena?.battleStatus !== 'active') {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return false;
          }
          if (!await isPokemonOwnedByPlayer(state, refId)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return false;
          }
          const hasBattlefieldPatch =
            Boolean(battlefieldPatch) &&
            Object.keys(battlefieldPatch!).some(
              (k) =>
                battlefieldPatch![k as keyof BattlefieldState] !== undefined,
            );
          if (
            hasBattlefieldPatch &&
            !await isAllowedPlayerBattlefieldPatch(state, battlefieldPatch!)
          ) {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return false;
          }
          return runRoomMutation(get, set, async (roomCode) => {
            const res = await submitRoomIntent(roomCode, {
              kind: 'arena_set_defender',
              playerId: state.playerId,
              payload: hasBattlefieldPatch
                ? { refId, battlefieldPatch }
                : { refId },
            });
            if (!res.ok) {
              throw new Error(
                res.reason ?? 'Impossibile impostare il difensore.',
              );
            }
          });
        }
        return runRoomMutation(get, set, async (roomCode) => {
          const fields: Record<string, unknown> = {
            ...(refId !== null ? { 'arena.battleStatus': 'active' } : {}),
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
          if (battlefieldPatch && Object.keys(battlefieldPatch).length > 0) {
            await (await loadRoomMasterService()).updateRoomFieldsWithBattlefieldTransaction(
              roomCode,
              fields,
              battlefieldPatch,
            );
          } else {
            await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, fields);
          }
        });
      },

      switchRoomArenaSlots: async (params) => {
        const state = get();
        if (!state.roomCode) return false;
        const defenderChanged =
          params.defenderId !== undefined &&
          params.defenderId !== state.roomDoc?.arena?.defenderId;
        if (state.role !== 'master') {
          if (state.roomDoc?.arena?.battleStatus !== 'active') {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return false;
          }
          if (!await isPokemonOwnedByPlayer(state, params.attackerId)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return false;
          }
          if (
            defenderChanged &&
            !await isPokemonOwnedByPlayer(state, params.defenderId ?? null)
          ) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return false;
          }
          return runRoomMutation(get, set, async (roomCode) => {
            const atkRes = await submitRoomIntent(roomCode, {
              kind: 'arena_set_attacker',
              playerId: state.playerId,
              payload: { refId: params.attackerId },
            });
            if (!atkRes.ok) {
              throw new Error(
                atkRes.reason ?? 'Impossibile impostare l’attaccante.',
              );
            }
            if (defenderChanged) {
              const defRes = await submitRoomIntent(roomCode, {
                kind: 'arena_set_defender',
                playerId: state.playerId,
                payload: { refId: params.defenderId ?? null },
              });
              if (!defRes.ok) {
                throw new Error(
                  defRes.reason ?? 'Impossibile impostare il difensore.',
                );
              }
            }
          });
        }
        return runRoomMutation(get, set, async (roomCode) => {
          const normalizedAtk = normalizeStatModifiersAndChannels(
            params.attackerModifiers,
            params.attackerModifierChannels,
          );
          const fields: Record<string, unknown> = {
            ...(params.attackerId !== null ||
            (params.defenderId !== undefined && params.defenderId !== null)
              ? { 'arena.battleStatus': 'active' }
              : {}),
            'arena.attackerId': params.attackerId,
            'arena.attackerModifiers': normalizedAtk.modifiers,
            'arena.attackerModifierChannels': normalizedAtk.channels,
            'arena.attackerActionNumber': 1,
            'liveBattle.selectedMoveId': '',
            'liveBattle.accuracyResult': null,
            'liveBattle.reactionResult': null,
            'liveBattle.damageResult': null,
            'liveBattle.damageApplied': false,
            'liveBattle.effectsApplied': false,
            'liveBattle.hitResolved': false,
          };

          if (params.defenderId !== undefined) {
            const normalizedDef = normalizeStatModifiersAndChannels(
              params.defenderModifiers,
              params.defenderModifierChannels,
            );
            fields['arena.defenderId'] = params.defenderId;
            fields['arena.defenderModifiers'] = normalizedDef.modifiers;
            fields['arena.defenderModifierChannels'] = normalizedDef.channels;
            fields['arena.defenderActionNumber'] = 1;
            fields['liveBattle.captureResult'] = null;
          }

          if (params.modifiersByRefId !== undefined) {
            const normalizedModsByRef: Record<string, StatModifiers> = {};
            const normalizedChByRef: Record<string, DetailedStatModifiers> = {};
            for (const [refId, mods] of Object.entries(
              params.modifiersByRefId,
            )) {
              const norm = normalizeStatModifiersAndChannels(
                mods,
                params.modifierChannelsByRefId?.[refId],
              );
              normalizedModsByRef[refId] = norm.modifiers;
              normalizedChByRef[refId] = norm.channels;
            }
            fields['arena.modifiersByRefId'] = normalizedModsByRef;
            fields['arena.modifierChannelsByRefId'] = normalizedChByRef;
          } else if (params.modifierChannelsByRefId !== undefined) {
            fields['arena.modifierChannelsByRefId'] =
              sanitizeModifierChannelsByRefId(params.modifierChannelsByRefId);
          }

          if (params.turnTracker !== undefined) {
            fields['arena.turnTracker'] = params.turnTracker;
          }

          await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, fields);
        });
      },

      swapRoomCombatants: async () => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await (await loadRoomMasterService()).swapRoomCombatantsTransaction(roomCode);
        });
      },

      setRoomActionNumber: async (side, actionNum) => {
        const state = get();
        if (!state.roomCode) return;
        if (state.role !== 'master') {
          if (!await isBattleActive(state)) {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return;
          }
          const sideRefId =
            side === 'attacker'
              ? state.roomDoc?.arena?.attackerId
              : state.roomDoc?.arena?.defenderId;
          if (!await isPokemonOwnedByPlayer(state, sideRefId)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return;
          }
        }
        await runRoomMutation(get, set, async (roomCode) => {
          const clamped = Math.min(5, Math.max(1, actionNum));
          if (state.role !== 'master') {
            const res = await submitRoomIntent(roomCode, {
              kind: 'arena_set_action_number',
              playerId: state.playerId,
              payload: { side, actionNum: clamped },
            });
            if (!res.ok) {
              throw new Error(res.reason ?? 'Impossibile aggiornare l’azione.');
            }
            return;
          }
          const key =
            side === 'attacker'
              ? 'arena.attackerActionNumber'
              : 'arena.defenderActionNumber';
          await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, { [key]: clamped });
        });
      },

      setRoomModifier: async (side, key, value) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          const modKey =
            side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
          const chanKey =
            side === 'attacker'
              ? 'attackerModifierChannels'
              : 'defenderModifierChannels';
          const clamped = Math.min(3, Math.max(-3, value));
          await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, {
            [`arena.${modKey}.${key}`]: clamped,
            [`arena.${chanKey}.${key}`]: {
              buff: Math.max(0, clamped),
              debuff: Math.max(0, -clamped),
            },
          });
        });
      },

      setRoomModifiersBatch: async (side, modifiers, channels) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          const modKey =
            side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
          const chanKey =
            side === 'attacker'
              ? 'attackerModifierChannels'
              : 'defenderModifierChannels';
          const normalized = normalizeStatModifiersAndChannels(
            modifiers,
            channels,
          );
          await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, {
            [`arena.${modKey}`]: normalized.modifiers,
            [`arena.${chanKey}`]: normalized.channels,
          });
        });
      },

      applyRoomMoveStatChange: async (side, key, delta) => {
        const state = get();
        if (!state.roomCode) {
          return { changed: false, netValue: 0, buff: 0, debuff: 0 };
        }
        if (state.role !== 'master') {
          if (!await isBattleActive(state)) {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return { changed: false, netValue: 0, buff: 0, debuff: 0 };
          }
          if (!(await loadCombatValidationHelpers()).validation.isMoveStatChangeAllowedForPlayerInRoomDoc(state, side)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return { changed: false, netValue: 0, buff: 0, debuff: 0 };
          }
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'arena_apply_move_stat_change',
              playerId: state.playerId,
              payload: { side, key, delta },
            });
            if (!res.ok) {
              set({ errorMessage: res.reason ?? 'Errore invio modifica stat.' });
              return { changed: false, netValue: 0, buff: 0, debuff: 0 };
            }
            if (get().errorMessage) set({ errorMessage: null });
            return { changed: true, netValue: delta, buff: Math.max(0, delta), debuff: Math.max(0, -delta) };
          } catch (err) {
            set({ errorMessage: formatFirestoreError(err) });
            return { changed: false, netValue: 0, buff: 0, debuff: 0 };
          }
        }
        try {
          const res = await (await loadRoomMasterService()).applyRoomMoveStatChangeTransaction(
            state.roomCode,
            side,
            key,
            delta,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return { changed: false, netValue: 0, buff: 0, debuff: 0 };
        }
      },

      resetRoomModifiers: async (side) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          if (side === 'attacker') {
            await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, {
              'arena.attackerModifiers': {},
              'arena.attackerModifierChannels': {},
            });
          } else {
            await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, {
              'arena.defenderModifiers': {},
              'arena.defenderModifierChannels': {},
            });
          }
        });
      },

      advanceRoomRound: async () => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await (await loadRoomMasterService()).advanceRoomRoundTransaction(roomCode);
        });
      },

      startRoomArenaBattle: async (format) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, {
            'arena.battleStatus': 'active',
            ...(format ? { 'arena.battlefield.battleFormat': format } : {}),
            updatedAt: Date.now(),
          });
        });
      },

      resetRoomEncounter: async () => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          const now = Date.now();
          await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, {
            'arena.battleStatus': 'idle',
            'arena.attackerId': null,
            'arena.defenderId': null,
            'arena.round': 1,
            'arena.attackerActionNumber': 1,
            'arena.defenderActionNumber': 1,
            'arena.attackerModifiers': {},
            'arena.defenderModifiers': {},
            'arena.attackerModifierChannels': {},
            'arena.defenderModifierChannels': {},
            'arena.modifiersByRefId': {},
            'arena.modifierChannelsByRefId': {},
            'arena.battlefield': createClearedBattlefield(),
            'arena.turnTracker': createDefaultTurnTracker(1),
            'arena.pendingReaction': null,
            'arena.pendingReactions': [],
            'arena.activeNpcTrainerId': null,
            'arena.pendingEntryAbilities': [],
            liveBattle: createEmptyLiveBattle(now),
            updatedAt: now,
          });
        });
      },

      setRoomTurnTracker: async (params) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await (await loadRoomMasterService()).updateRoomTurnTrackerTransaction(roomCode, params);
        });
      },

      adjustRoomCombatantActions: async (refId, options) => {
        const state = get();
        if (!state.roomCode) return null;
        if (
          state.role !== 'master' &&
          !await isPokemonOwnedByPlayer(state, refId) &&
          refId !== `trainer:${state.playerId}`
        ) {
          set({ errorMessage: OWNERSHIP_ONLY_ERROR });
          return null;
        }
        if (state.role !== 'master') {
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'arena_adjust_combatant_actions',
              playerId: state.playerId,
              payload: { refId, options },
            });
            if (!res.ok) {
              set({ errorMessage: res.reason ?? 'Errore invio azioni.' });
              return null;
            }
            if (get().errorMessage) set({ errorMessage: null });
            return state.roomDoc?.arena?.turnTracker ?? null;
          } catch (err) {
            set({ errorMessage: formatFirestoreError(err) });
            return null;
          }
        }
        try {
          const next = await (await loadRoomMasterService()).adjustRoomCombatantActionCountTransaction(
            state.roomCode,
            refId,
            options,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return next;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      setRoomPendingReaction: async (prompt, logEntry) => {
        const state = get();
        if (!state.roomCode) return;
        if (state.role !== 'master') {
          if (prompt === null || !await isBattleActive(state)) {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return;
          }
          if (!await isPendingReactionPromptAllowedForPlayer(state, prompt)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return;
          }
        }
        await runRoomMutation(get, set, async (roomCode) => {
          if (state.role !== 'master') {
            const res = await submitRoomIntent(roomCode, {
              kind: 'arena_set_pending_reaction',
              playerId: state.playerId,
              payload: { prompt, logEntry },
            });
            if (!res.ok) {
              throw new Error(res.reason ?? 'Errore invio reazione.');
            }
            return;
          }
          await (await loadRoomMasterService()).setRoomPendingReactionsTransaction(
            roomCode,
            prompt ? [prompt] : [],
            logEntry,
          );
        });
      },

      resolveRoomPendingReaction: async (reactionId, resolution) => {
        const state = get();
        if (!state.roomCode) return null;
        if (state.role !== 'master') {
          const queue = normalizePendingReactions(
            state.roomDoc?.arena?.pendingReactions,
            state.roomDoc?.arena?.pendingReaction,
          );
          const prompt = queue.find((p) => p.id === reactionId);
          if (!await canPlayerResolvePendingReactionPrompt(state, prompt)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return null;
          }
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'arena_resolve_pending_reaction',
              playerId: state.playerId,
              payload: { reactionId, resolution },
            });
            if (!res.ok) {
              set({ errorMessage: res.reason ?? 'Errore risoluzione reazione.' });
              return null;
            }
            if (get().errorMessage) set({ errorMessage: null });
            return state.roomDoc?.arena?.pendingReaction ?? null;
          } catch (err) {
            set({ errorMessage: formatFirestoreError(err) });
            return null;
          }
        }
        try {
          const res = await (await loadRoomMasterService()).resolveRoomPendingReactionByIdTransaction(
            state.roomCode,
            {
              promptId: reactionId,
              status: resolution.status,
              choice: resolution.choice,
              summary: resolution.summary,
              clearAfterResolve: resolution.clearAfterResolve,
              logEntry: resolution.logEntry,
            },
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res?.prompt ?? null;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      setRoomPendingReactions: async (prompts, logEntry) => {
        const state = get();
        if (!state.roomCode) return null;
        if (state.role !== 'master') {
          if (
            !Array.isArray(prompts) ||
            prompts.length === 0 ||
            !await isBattleActive(state)
          ) {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return null;
          }
          const { validation: reactionValidation } = await loadCombatValidationHelpers();
          if (
            prompts.some(
              (prompt) => !reactionValidation.isPendingReactionPromptAllowedForPlayerInRoomDoc(state, prompt),
            )
          ) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return null;
          }
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'arena_set_pending_reactions',
              playerId: state.playerId,
              payload: { prompts, logEntry },
            });
            if (!res.ok) {
              set({ errorMessage: res.reason ?? 'Errore invio coda reazioni.' });
              return null;
            }
            if (get().errorMessage) set({ errorMessage: null });
            return state.roomDoc?.arena ?? null;
          } catch (err) {
            set({ errorMessage: formatFirestoreError(err) });
            return null;
          }
        }
        try {
          const res = await (await loadRoomMasterService()).setRoomPendingReactionsTransaction(
            state.roomCode,
            prompts,
            logEntry,
          );
          if (get().errorMessage) set({ errorMessage: null });
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      resolveRoomPendingReactionById: async (resolution) => {
        const state = get();
        if (!state.roomCode) return null;
        if (state.role !== 'master') {
          const queue = normalizePendingReactions(
            state.roomDoc?.arena?.pendingReactions,
            state.roomDoc?.arena?.pendingReaction,
          );
          const prompt = queue.find((p) => {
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
          if (!await canPlayerResolvePendingReactionPrompt(state, prompt)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return null;
          }
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'arena_resolve_pending_reaction_by_id',
              playerId: state.playerId,
              payload: { resolution },
            });
            if (!res.ok) {
              set({ errorMessage: res.reason ?? 'Errore risoluzione reazione.' });
              return null;
            }
            if (get().errorMessage) set({ errorMessage: null });
            return {
              updated: true,
              prompt: prompt ?? null,
              actionIncremented: false,
            };
          } catch (err) {
            set({ errorMessage: formatFirestoreError(err) });
            return null;
          }
        }
        try {
          const res = await (await loadRoomMasterService()).resolveRoomPendingReactionByIdTransaction(
            state.roomCode,
            resolution,
          );
          if (get().errorMessage) set({ errorMessage: null });
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      clearRoomPendingReactions: async (batchId, logEntry) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requireMasterRole(state, set)) return null;
        try {
          const res = await (await loadRoomMasterService()).clearRoomPendingReactionsTransaction(
            state.roomCode,
            batchId,
            logEntry,
          );
          if (get().errorMessage) set({ errorMessage: null });
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      setRoomBattleFormation: async (payload) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requireMasterRole(state, set)) return null;
        try {
          const res = await (await loadRoomMasterService()).setRoomBattleFormationTransaction(
            state.roomCode,
            payload,
          );
          if (get().errorMessage) set({ errorMessage: null });
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      commitRoomMultiTargetCombatHit: async (payload) => {
        const state = get();
        if (!state.roomCode) return null;
        let effectivePayload = payload;
        if (state.role !== 'master') {
          const sanitized = (await loadCombatValidationHelpers()).validation.sanitizePlayerMultiTargetCombatHitPayload(
            state,
            payload,
          );
          if (!sanitized.ok) {
            set({ errorMessage: sanitized.errorMessage });
            return null;
          }
          effectivePayload = sanitized.payload;
        }
        if (
          effectivePayload.liveBattlePatch &&
          effectivePayload.liveBattlePatch.lastActorName === undefined
        ) {
          const actorName =
            useGameStore.getState().trainer.name.trim() || 'Allenatore';
          effectivePayload = {
            ...effectivePayload,
            liveBattlePatch: {
              ...effectivePayload.liveBattlePatch,
              lastActorName: actorName,
            },
          };
        }
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return null;
        const patchId = generatePatchId();
        if (state.role !== 'master') {
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'arena_commit_multi_target_hit',
              playerId: state.playerId,
              payload: { payload: effectivePayload, patchId },
            });
            if (!res.ok) {
              set({ errorMessage: res.reason ?? 'Errore invio colpo multi-bersaglio.' });
              return null;
            }
            if (get().errorMessage) set({ errorMessage: null });
            return state.roomDoc?.arena
              ? {
                  nextArena: state.roomDoc.arena,
                  updatedTargets: [],
                }
              : null;
          } catch (err) {
            set({ errorMessage: formatFirestoreError(err) });
            return null;
          }
        }
        try {
          const res = await (await loadRoomMasterService()).commitRoomMultiTargetCombatHitTransaction(
            state.roomCode,
            effectivePayload,
            patchId,
          );
          if (get().errorMessage) set({ errorMessage: null });
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      deployRoomMultiKoReplacements: async (payload) => {
        const state = get();
        if (!state.roomCode) return null;
        let effectivePayload = payload;
        if (state.role !== 'master') {
          const sanitized = (await loadCombatValidationHelpers()).validation.sanitizePlayerMultiKoReplacementsPayload(
            state,
            payload,
          );
          if (!sanitized.ok) {
            set({ errorMessage: sanitized.errorMessage });
            return null;
          }
          effectivePayload = sanitized.payload;
        }
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return null;
        const patchId = generatePatchId();
        if (state.role !== 'master') {
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'arena_deploy_multi_ko_replacements',
              playerId: state.playerId,
              payload: { payload: effectivePayload, patchId },
            });
            if (!res.ok) {
              set({ errorMessage: res.reason ?? 'Errore invio sostituzioni KO.' });
              return null;
            }
            if (get().errorMessage) set({ errorMessage: null });
            return state.roomDoc?.arena
              ? {
                  nextArena: state.roomDoc.arena,
                  updatedPokemons: [],
                }
              : null;
          } catch (err) {
            set({ errorMessage: formatFirestoreError(err) });
            return null;
          }
        }
        try {
          const res = await (await loadRoomMasterService()).deployRoomMultiKoReplacementsTransaction(
            state.roomCode,
            effectivePayload,
            patchId,
          );
          if (get().errorMessage) set({ errorMessage: null });
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      commitRoomCombatHitResolution: async (payload) => {
        const state = get();
        if (!state.roomCode) return null;
        let effectivePayload = payload;
        if (state.role !== 'master') {
          const sanitized = (await loadCombatValidationHelpers()).validation.sanitizePlayerCombatHitPayload(state, payload);
          if (!sanitized.ok) {
            set({ errorMessage: sanitized.errorMessage });
            return null;
          }
          effectivePayload = sanitized.payload;
        }
        if (
          effectivePayload.liveBattlePatch &&
          effectivePayload.liveBattlePatch.lastActorName === undefined
        ) {
          const actorName =
            useGameStore.getState().trainer.name.trim() || 'Allenatore';
          effectivePayload = {
            ...effectivePayload,
            liveBattlePatch: {
              ...effectivePayload.liveBattlePatch,
              lastActorName: actorName,
            },
          };
        }
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return null;
        const patchId = generatePatchId();
        if (state.role !== 'master') {
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'arena_commit_combat_hit',
              playerId: state.playerId,
              payload: { payload: effectivePayload, patchId },
            });
            if (!res.ok) {
              set({ errorMessage: res.reason ?? 'Errore invio risoluzione colpo.' });
              return null;
            }
            if (get().errorMessage) set({ errorMessage: null });
            return state.roomDoc?.arena
              ? {
                  nextArena: state.roomDoc.arena,
                  nextWeather: state.roomDoc.weather ?? 'none',
                }
              : null;
          } catch (err) {
            set({ errorMessage: formatFirestoreError(err) });
            return null;
          }
        }
        try {
          const res = await (await loadRoomMasterService()).commitRoomCombatHitResolutionTransaction(
            state.roomCode,
            effectivePayload,
            patchId,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      commitRoomCombatantSwitch: async (payload) => {
        const state = get();
        if (!state.roomCode) return null;
        let effectivePayload = payload;
        if (state.role !== 'master') {
          if (state.roomDoc?.arena?.battleStatus !== 'active') {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return null;
          }
          if (!await isPokemonOwnedByPlayer(state, payload.nextRefId)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return null;
          }
          const hasBattlefieldPatch =
            Boolean(payload.battlefieldPatch) &&
            Object.keys(payload.battlefieldPatch!).some(
              (k) =>
                payload.battlefieldPatch![k as keyof BattlefieldState] !==
                undefined,
            );
          if (
            hasBattlefieldPatch &&
            !await isAllowedPlayerBattlefieldPatch(state, payload.battlefieldPatch!)
          ) {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return null;
          }
          const sanitized = (await loadCombatValidationHelpers()).validation.sanitizePlayerCombatantSwitchPayload(
            state,
            payload,
          );
          if (!sanitized.ok) {
            set({ errorMessage: sanitized.errorMessage });
            return null;
          }
          effectivePayload = sanitized.payload;
        }
        if (effectivePayload.liveBattlePatch?.lastActorName === undefined) {
          const actorName =
            useGameStore.getState().trainer.name.trim() || 'Allenatore';
          effectivePayload = {
            ...effectivePayload,
            liveBattlePatch: {
              ...(effectivePayload.liveBattlePatch ?? {}),
              lastActorName: actorName,
            },
          };
        }
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return null;
        const patchId = generatePatchId();
        if (state.role !== 'master') {
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'arena_switch_combatant',
              playerId: state.playerId,
              payload: { payload: effectivePayload, patchId },
            });
            if (!res.ok) {
              set({
                errorMessage:
                  res.reason ?? 'Errore invio cambio combattente.',
              });
              return null;
            }
            if (get().errorMessage) set({ errorMessage: null });
            return state.roomDoc?.arena
              ? { nextArena: state.roomDoc.arena }
              : null;
          } catch (err) {
            set({ errorMessage: formatFirestoreError(err) });
            return null;
          }
        }
        try {
          const res = await (await loadRoomMasterService()).commitRoomCombatantSwitchTransaction(
            state.roomCode,
            effectivePayload,
            patchId,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      commitRoomEndRound: async (payload) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requireMasterRole(state, set)) return null;
        let effectivePayload = payload;
        if (
          effectivePayload.liveBattlePatch &&
          effectivePayload.liveBattlePatch.lastActorName === undefined
        ) {
          const actorName =
            useGameStore.getState().trainer.name.trim() || 'Allenatore';
          effectivePayload = {
            ...effectivePayload,
            liveBattlePatch: {
              ...effectivePayload.liveBattlePatch,
              lastActorName: actorName,
            },
          };
        }
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return null;
        const patchId = generatePatchId();
        try {
          const res = await (await loadRoomMasterService()).commitRoomEndRoundTransaction(
            state.roomCode,
            effectivePayload,
            patchId,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      enqueueRoomEntryAbilityPrompts: async (prompts) => {
        const state = get();
        if (!state.roomCode) return [];
        if (state.role !== 'master') {
          if (!await isBattleActive(state)) {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return [];
          }
          const promptList = Array.isArray(prompts) ? prompts : [prompts];
          if (promptList.length === 0) return [];
          if (!(await loadCombatValidationHelpers()).validation.areEntryAbilityPromptsAllowedForPlayerInRoomDoc(state, promptList)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return [];
          }
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'arena_enqueue_entry_ability_prompts',
              playerId: state.playerId,
              payload: { prompts },
            });
            if (!res.ok) {
              set({ errorMessage: res.reason ?? 'Errore invio prompt abilità.' });
              return [];
            }
            if (get().errorMessage) set({ errorMessage: null });
            return Array.isArray(prompts) ? [...prompts] : [prompts];
          } catch (err) {
            set({ errorMessage: formatFirestoreError(err) });
            return [];
          }
        }
        try {
          const res = await (await loadRoomMasterService()).enqueueRoomEntryAbilityPromptsTransaction(
            state.roomCode,
            prompts,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return [];
        }
      },

      dismissRoomEntryAbilityPrompt: async (promptId) => {
        const state = get();
        if (!state.roomCode) return [];
        if (!requireMasterRole(state, set)) return [];
        try {
          const res = await (await loadRoomMasterService()).dismissRoomEntryAbilityPromptTransaction(
            state.roomCode,
            promptId,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return [];
        }
      },

      applyRoomEntryAbilityPrompt: async (promptId, options) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requireMasterRole(state, set)) return null;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return null;
        try {
          const res = await (await loadRoomMasterService()).applyRoomEntryAbilityPromptTransaction(
            state.roomCode,
            promptId,
            options,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      deployRoomNpcReplacement: async (payload) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, reason: 'Non connesso a una Stanza Live.' };
        }
        if (!requireMasterRole(state, set)) {
          return { ok: false, reason: MASTER_ONLY_ERROR };
        }
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) {
          return {
            ok: false,
            reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
          };
        }
        const patchId = generatePatchId();
        try {
          const res = await (await loadRoomMasterService()).deployRoomNpcReplacementTransaction(
            state.roomCode,
            payload,
            patchId,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      completeRoomBattleWithRewards: async (payload) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requireMasterRole(state, set)) return null;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return null;
        try {
          const res = await (await loadRoomMasterService()).completeRoomBattleWithRewardsTransaction(
            state.roomCode,
            payload,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      setRoomWeather: async (weather) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, { weather });
        });
      },

      setRoomSceneClock: async (patch) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          return (await loadRoomMasterService()).setRoomSceneClockTransaction(roomCode, patch);
        });
      },

      updateRoomBattlefield: async (patch) => {
        const state = get();
        if (!state.roomCode) return;
        const effectivePatch =
          state.role !== 'master'
            ? ((await loadCombatValidationHelpers()).policy.encodeIntentPatchClears(
                patch as Record<string, unknown>,
                (await loadCombatValidationHelpers()).policy
                  .CLEARABLE_BATTLEFIELD_KEYS,
              ) as Partial<BattlefieldState>)
            : patch;
        if (!await isAllowedPlayerBattlefieldPatch(state, effectivePatch)) {
          set({ errorMessage: MASTER_ONLY_ERROR });
          return;
        }
        await runRoomMutation(get, set, async (roomCode) => {
          if (state.role !== 'master') {
            const res = await submitRoomIntent(roomCode, {
              kind: 'arena_update_battlefield',
              playerId: state.playerId,
              payload: { patch: effectivePatch },
            });
            if (!res.ok) {
              throw new Error(res.reason ?? 'Errore aggiornamento campo.');
            }
            return;
          }
          await (await loadRoomMasterService()).updateRoomBattlefieldTransaction(roomCode, patch);
        });
      },

      patchRoomMasterBattleOptions: async (patch) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          await (await loadRoomMasterService()).patchRoomMasterBattleOptions(roomCode, patch);
        });
      },

      setRoomDefenseMode: async (defenseMode) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, { defenseMode });
        });
      },

      updateRoomLiveBattle: async (patch) => {
        const state = get();
        const isUnlockingResolvedHit =
          patch.hitResolved === false &&
          Boolean(state.roomDoc?.liveBattle?.hitResolved) &&
          (patch.accuracyResult === undefined ||
            (patch.accuracyResult !== null &&
              patch.accuracyResult === state.roomDoc?.liveBattle?.accuracyResult));
        if (isUnlockingResolvedHit && !requireMasterRole(state, set)) {
          return;
        }
        await runRoomMutation(get, set, async (roomCode) => {
          const actorName =
            useGameStore.getState().trainer.name.trim() || 'Allenatore';
          if (state.role !== 'master') {
            const {
              damageApplied: _damageApplied,
              effectsApplied: _effectsApplied,
              hitResolved: _hitResolved,
              ...sanitizedPatch
            } = patch;
            const res = await submitRoomIntent(roomCode, {
              kind: 'live_battle_patch',
              playerId: state.playerId,
              payload: {
                patch: {
                  ...sanitizedPatch,
                  lastActorName:
                    sanitizedPatch.lastActorName !== undefined
                      ? sanitizedPatch.lastActorName
                      : actorName,
                },
              },
            });
            if (!res.ok) {
              throw new Error(res.reason ?? 'Errore invio stato battaglia.');
            }
            return;
          }
          const payload: Record<string, unknown> = {
            'liveBattle.updatedAt': Date.now(),
            'liveBattle.lastActorName':
              patch.lastActorName !== undefined
                ? patch.lastActorName
                : actorName,
          };
          for (const [k, v] of Object.entries(patch)) {
            if (k === 'updatedAt' || k === 'lastActorName') continue;
            payload[`liveBattle.${k}`] = v;
          }
          await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, payload);
        });
      },

      appendRoomLog: async (kind, text) => {
        const state = get();
        return runRoomMutation(get, set, async (roomCode) => {
          if (state.role !== 'master') {
            const { validation } = await loadCombatValidationHelpers();
            const sanitizedText = validation.sanitizeAndClampPlayerArenaLogText(text);
            if (!sanitizedText) return;
            const res = await submitRoomIntent(roomCode, {
              kind: 'arena_append_log',
              playerId: state.playerId,
              payload: { kind, text: sanitizedText },
            });
            if (!res.ok) {
              throw new Error(res.reason ?? 'Errore invio log.');
            }
            return;
          }
          await (await loadRoomMasterService()).appendRoomCombatLogTransaction(roomCode, kind, text);
        });
      },

      sendRoomMasterRequest: async (input) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const request = createMasterActionRequest(input);
        return runRoomMutation(get, set, async (roomCode) => {
          return (await loadRoomMasterService()).sendRoomMasterRequestTransaction(roomCode, request);
        });
      },

      completeRoomMasterRequest: async (outcome) => {
        const state = get();
        const { playerId, roomDoc, role } = state;
        if (!state.roomCode) return;
        const request = normalizeMasterRequest(roomDoc?.masterRequest);
        if (!request) return;
        if (role !== 'master') {
          const isTargeted =
            request.targetPlayerIds === 'all' ||
            (Array.isArray(request.targetPlayerIds) &&
              request.targetPlayerIds.includes(playerId));
          if (!isTargeted) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return;
          }
        }
        const name =
          roomDoc?.players?.[playerId]?.trainerName ??
          useGameStore.getState().trainer.name;
        await runRoomMutation(get, set, async (roomCode) => {
          if (role !== 'master') {
            const res = await submitRoomIntent(roomCode, {
              kind: 'master_request_complete',
              playerId,
              payload: {
                requestId: request.id,
                trainerName: name,
                outcome,
              },
            });
            if (!res.ok) {
              throw new Error(
                res.reason ?? 'Errore invio risposta alla richiesta Master.',
              );
            }
            return;
          }
          await (await loadRoomMasterService()).completeRoomMasterRequestTransaction(
            roomCode,
            request.id,
            playerId,
            name,
            outcome,
          );
        });
      },

      clearRoomMasterRequest: async () => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          return (await loadRoomMasterService()).clearRoomMasterRequestTransaction(roomCode);
        });
      },

      clearRoomLog: async () => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, { 'arena.combatLog': [] });
        });
      },

      addRoomCaughtPokemon: async (pokemon, targetPlayerId) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, reason: 'Non connesso a una Stanza Live.' };
        }
        const effectiveTargetId = targetPlayerId ?? state.playerId;
        if (!requirePlayerOwnership(state, set, effectiveTargetId)) {
          return { ok: false, reason: OWNERSHIP_ONLY_ERROR };
        }
        if (effectiveTargetId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        try {
          const playersHelpers =
            state.role !== 'master' ? await loadRoomPlayersHelpers() : null;
          const res =
            state.role !== 'master'
              ? ((await updateOwnPlayerEntryTransaction<{
                  ok: boolean;
                  destination?: CaughtPokemonDestination;
                  reason?: string;
                }>(
                  state.roomCode,
                  effectiveTargetId,
                  (_player, mergedRoomDoc) => {
                    const applied = playersHelpers!.applyCaughtPokemonInRoomDoc(
                      mergedRoomDoc,
                      effectiveTargetId,
                      pokemon,
                      generatePatchId(),
                      Date.now(),
                    );
                    if (!applied.ok || !applied.updatedEntry) {
                      return {
                        nextPlayer: null,
                        result: { ok: false, reason: applied.reason },
                      };
                    }
                    return {
                      nextPlayer: applied.updatedEntry,
                      result: { ok: true, destination: applied.destination },
                    };
                  },
                )) ?? { ok: false, reason: 'Stanza non trovata.' })
              : await (await loadRoomMasterService()).addRoomCaughtPokemonTransaction(
                  state.roomCode,
                  effectiveTargetId,
                  pokemon,
                );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      attemptRoomWildCapture: async (input, options) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, reason: 'Non connesso a una Stanza Live.' };
        }
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) {
          return {
            ok: false,
            reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
          };
        }
        const normalizedDefenderRefId =
          typeof input.defenderRefId === 'string'
            ? input.defenderRefId.trim()
            : '';
        if (!normalizedDefenderRefId) {
          return { ok: false, reason: 'Bersaglio selvatico non valido.' };
        }
        const captureOptions: Record<string, boolean> = {};
        if (typeof input.options?.inCave === 'boolean') {
          captureOptions.inCave = input.options.inCave;
        }
        if (typeof input.options?.isNight === 'boolean') {
          captureOptions.isNight = input.options.isNight;
        }
        if (typeof input.options?.inWater === 'boolean') {
          captureOptions.inWater = input.options.inWater;
        }
        const hasCaptureOptions = Object.keys(captureOptions).length > 0;
        if (state.role !== 'master') {
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'attempt_wild_capture',
              playerId: state.playerId,
              payload: {
                ballId: input.ballId,
                defenderRefId: normalizedDefenderRefId,
                ...(hasCaptureOptions ? { options: captureOptions } : {}),
              },
            });
            if (!res.ok) {
              const msg =
                res.reason ?? 'Impossibile completare il tentativo di cattura.';
              set({ errorMessage: msg });
              return { ok: false, reason: msg };
            }
            if (get().errorMessage) set({ errorMessage: null });
            return { ok: true };
          } catch (err) {
            const msg = formatFirestoreError(err);
            set({ errorMessage: msg });
            return { ok: false, reason: msg };
          }
        }
        try {
          const speciesMap =
            options?.speciesMap ??
            (await (await import('../hooks/useGameData')).loadGameData())
              .speciesMap;
          const res = await (await loadRoomMasterService()).attemptRoomWildCaptureTransaction(
            state.roomCode,
            state.playerId,
            {
              ballId: input.ballId,
              defenderRefId: normalizedDefenderRefId,
              ...(hasCaptureOptions ? { options: captureOptions } : {}),
            },
            { speciesMap },
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      claimRoomCapturedWild: async (options) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, reason: 'Non connesso a una Stanza Live.' };
        }
        const effectiveTargetId = options?.targetPlayerId ?? state.playerId;
        if (!requirePlayerOwnership(state, set, effectiveTargetId)) {
          return { ok: false, reason: OWNERSHIP_ONLY_ERROR };
        }
        if (effectiveTargetId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        if (state.role !== 'master') {
          try {
            const claimPayload: Record<string, string> = {};
            if (
              typeof options?.fallbackWildInstanceId === 'string' &&
              options.fallbackWildInstanceId.trim().length > 0
            ) {
              claimPayload.fallbackWildInstanceId =
                options.fallbackWildInstanceId.trim();
            }
            if (
              typeof options?.fallbackWildRefId === 'string' &&
              options.fallbackWildRefId.trim().length > 0
            ) {
              claimPayload.fallbackWildRefId = options.fallbackWildRefId.trim();
            }
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'claim_captured_wild',
              playerId: state.playerId,
              payload: claimPayload,
            });
            if (!res.ok) {
              const msg = res.reason ?? 'Impossibile reclamare il Pokémon catturato.';
              set({ errorMessage: msg });
              return { ok: false, reason: msg };
            }
            if (get().errorMessage) set({ errorMessage: null });
            return { ok: true };
          } catch (err) {
            const msg = formatFirestoreError(err);
            set({ errorMessage: msg });
            return { ok: false, reason: msg };
          }
        }
        try {
          const res = await (await loadRoomMasterService()).claimRoomCapturedWildTransaction(
            state.roomCode,
            effectiveTargetId,
            {
              fallbackWildInstanceId: options?.fallbackWildInstanceId,
              fallbackWildRefId: options?.fallbackWildRefId,
              allowMasterOverride: true,
            },
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      depositRoomPokemonToPcBox: async (instanceId, targetPlayerId) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, reason: 'Non connesso a una Stanza Live.' };
        }
        const effectiveTargetId = targetPlayerId ?? state.playerId;
        if (!requirePlayerOwnership(state, set, effectiveTargetId)) {
          return { ok: false, reason: OWNERSHIP_ONLY_ERROR };
        }
        if (effectiveTargetId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        try {
          const playersHelpers =
            state.role !== 'master' ? await loadRoomPlayersHelpers() : null;
          const res =
            state.role !== 'master'
              ? ((await updateOwnPlayerEntryTransaction<{
                  ok: boolean;
                  reason?: string;
                }>(
                  state.roomCode,
                  effectiveTargetId,
                  (_player, mergedRoomDoc) => {
                    const applied = playersHelpers!.applyDepositPokemonInRoomDoc(
                      mergedRoomDoc,
                      effectiveTargetId,
                      instanceId,
                      generatePatchId(),
                      Date.now(),
                    );
                    if (!applied.ok || !applied.updatedEntry) {
                      return {
                        nextPlayer: null,
                        result: { ok: false, reason: applied.reason },
                      };
                    }
                    return {
                      nextPlayer: applied.updatedEntry,
                      result: { ok: true },
                    };
                  },
                )) ?? { ok: false, reason: 'Stanza non trovata.' })
              : await (await loadRoomMasterService()).depositRoomPokemonToPcBoxTransaction(
                  state.roomCode,
                  effectiveTargetId,
                  instanceId,
                );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      withdrawRoomPokemonFromPcBox: async (instanceId, targetPlayerId) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, reason: 'Non connesso a una Stanza Live.' };
        }
        const effectiveTargetId = targetPlayerId ?? state.playerId;
        if (!requirePlayerOwnership(state, set, effectiveTargetId)) {
          return { ok: false, reason: OWNERSHIP_ONLY_ERROR };
        }
        if (effectiveTargetId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        try {
          const playersHelpers =
            state.role !== 'master' ? await loadRoomPlayersHelpers() : null;
          const res =
            state.role !== 'master'
              ? ((await updateOwnPlayerEntryTransaction<{
                  ok: boolean;
                  reason?: string;
                }>(
                  state.roomCode,
                  effectiveTargetId,
                  (_player, mergedRoomDoc) => {
                    const applied = playersHelpers!.applyWithdrawPokemonInRoomDoc(
                      mergedRoomDoc,
                      effectiveTargetId,
                      instanceId,
                      generatePatchId(),
                      Date.now(),
                    );
                    if (!applied.ok || !applied.updatedEntry) {
                      return {
                        nextPlayer: null,
                        result: { ok: false, reason: applied.reason },
                      };
                    }
                    return {
                      nextPlayer: applied.updatedEntry,
                      result: { ok: true },
                    };
                  },
                )) ?? { ok: false, reason: 'Stanza non trovata.' })
              : await (await loadRoomMasterService()).withdrawRoomPokemonFromPcBoxTransaction(
                  state.roomCode,
                  effectiveTargetId,
                  instanceId,
                );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      swapRoomTeamWithPcBox: async (
        teamInstanceId,
        pcBoxInstanceId,
        targetPlayerId,
      ) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, reason: 'Non connesso a una Stanza Live.' };
        }
        const effectiveTargetId = targetPlayerId ?? state.playerId;
        if (!requirePlayerOwnership(state, set, effectiveTargetId)) {
          return { ok: false, reason: OWNERSHIP_ONLY_ERROR };
        }
        if (effectiveTargetId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        if (state.role !== 'master') {
          const submitMediatedSwap = async (): Promise<{
            ok: boolean;
            reason?: string;
          }> => {
            const intentRes = await submitRoomIntent(state.roomCode!, {
              kind: 'swap_team_with_pc_box',
              playerId: state.playerId,
              payload: { teamInstanceId, pcBoxInstanceId },
            });
            if (!intentRes.ok) {
              const msg =
                intentRes.reason ??
                'Impossibile inviare lo scambio Squadra/Box PC al Master.';
              set({ errorMessage: msg });
              return { ok: false, reason: msg };
            }
            if (get().errorMessage) {
              set({ errorMessage: null });
            }
            return { ok: true };
          };
          try {
            const { isPokemonDeployedInArena, applySwapTeamPcBoxInRoomDoc } =
              await loadRoomPlayersHelpers();
            if (
              state.roomDoc?.arena &&
              isPokemonDeployedInArena(
                state.roomDoc.arena,
                effectiveTargetId,
                teamInstanceId,
              )
            ) {
              return await submitMediatedSwap();
            }
            const txRes = await updateOwnPlayerEntryTransaction<{
              ok: boolean;
              reason?: string;
              needsArenaMediation: boolean;
            }>(
              state.roomCode,
              effectiveTargetId,
              (_player, mergedRoomDoc) => {
                if (
                  isPokemonDeployedInArena(
                    mergedRoomDoc.arena,
                    effectiveTargetId,
                    teamInstanceId,
                  )
                ) {
                  return {
                    nextPlayer: null,
                    result: { ok: false, needsArenaMediation: true as const },
                  };
                }
                const applied = applySwapTeamPcBoxInRoomDoc(
                  mergedRoomDoc,
                  effectiveTargetId,
                  teamInstanceId,
                  pcBoxInstanceId,
                  generatePatchId(),
                  Date.now(),
                );
                if (!applied.ok || !applied.updatedEntry) {
                  return {
                    nextPlayer: null,
                    result: {
                      ok: false,
                      reason: applied.reason,
                      needsArenaMediation: false as const,
                    },
                  };
                }
                return {
                  nextPlayer: applied.updatedEntry,
                  result: { ok: true, needsArenaMediation: false as const },
                };
              },
            );
            if (!txRes) {
              return { ok: false, reason: 'Stanza non trovata.' };
            }
            if (txRes.needsArenaMediation) {
              return await submitMediatedSwap();
            }
            if (txRes.ok && get().errorMessage) {
              set({ errorMessage: null });
            }
            return txRes.ok
              ? { ok: true }
              : { ok: false, reason: txRes.reason };
          } catch (err) {
            const msg = formatFirestoreError(err);
            set({ errorMessage: msg });
            return { ok: false, reason: msg };
          }
        }
        try {
          const res = await (await loadRoomMasterService()).swapRoomTeamWithPcBoxTransaction(
            state.roomCode,
            effectiveTargetId,
            teamInstanceId,
            pcBoxInstanceId,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      removeRoomPcBoxPokemon: async (instanceId, targetPlayerId) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, reason: 'Non connesso a una Stanza Live.' };
        }
        const effectiveTargetId = targetPlayerId ?? state.playerId;
        if (!requirePlayerOwnership(state, set, effectiveTargetId)) {
          return { ok: false, reason: OWNERSHIP_ONLY_ERROR };
        }
        if (effectiveTargetId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        try {
          const playersHelpers =
            state.role !== 'master' ? await loadRoomPlayersHelpers() : null;
          const res =
            state.role !== 'master'
              ? ((await updateOwnPlayerEntryTransaction<{
                  ok: boolean;
                  reason?: string;
                }>(
                  state.roomCode,
                  effectiveTargetId,
                  (_player, mergedRoomDoc) => {
                    const applied = playersHelpers!.applyRemovePcBoxPokemonInRoomDoc(
                      mergedRoomDoc,
                      effectiveTargetId,
                      instanceId,
                      generatePatchId(),
                      Date.now(),
                    );
                    if (!applied.ok || !applied.updatedEntry) {
                      return {
                        nextPlayer: null,
                        result: { ok: false, reason: applied.reason },
                      };
                    }
                    return {
                      nextPlayer: applied.updatedEntry,
                      result: { ok: true },
                    };
                  },
                )) ?? { ok: false, reason: 'Stanza non trovata.' })
              : await (await loadRoomMasterService()).removeRoomPcBoxPokemonTransaction(
                  state.roomCode,
                  effectiveTargetId,
                  instanceId,
                );
          if (!res.ok) {
            set({
              errorMessage:
                res.reason ?? 'Impossibile rimuovere il Pokémon dal Box PC.',
            });
            return res;
          }
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      updateRoomPcBoxPokemon: async (instanceId, updater, targetPlayerId) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, reason: 'Non connesso a una Stanza Live.' };
        }
        const effectiveTargetId = targetPlayerId ?? state.playerId;
        if (!requirePlayerOwnership(state, set, effectiveTargetId)) {
          return { ok: false, reason: OWNERSHIP_ONLY_ERROR };
        }
        if (effectiveTargetId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        try {
          const playersHelpers =
            state.role !== 'master' ? await loadRoomPlayersHelpers() : null;
          const res =
            state.role !== 'master'
              ? ((await updateOwnPlayerEntryTransaction<{
                  ok: boolean;
                  reason?: string;
                }>(
                  state.roomCode,
                  effectiveTargetId,
                  (_player, mergedRoomDoc) => {
                    const applied = playersHelpers!.applyUpdatePcBoxPokemonInRoomDoc(
                      mergedRoomDoc,
                      effectiveTargetId,
                      instanceId,
                      updater,
                      generatePatchId(),
                      Date.now(),
                    );
                    if (!applied.ok || !applied.updatedEntry) {
                      return {
                        nextPlayer: null,
                        result: { ok: false, reason: applied.reason },
                      };
                    }
                    return {
                      nextPlayer: applied.updatedEntry,
                      result: { ok: true },
                    };
                  },
                )) ?? { ok: false, reason: 'Stanza non trovata.' })
              : await (await loadRoomMasterService()).updateRoomPcBoxPokemonTransaction(
                  state.roomCode,
                  effectiveTargetId,
                  instanceId,
                  updater,
                );
          if (!res.ok) {
            set({
              errorMessage:
                res.reason ?? 'Impossibile aggiornare il Pokémon nel Box PC.',
            });
            return res;
          }
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      addRoomWild: async (pokemon) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          const [{ mutateRoomWildRosterTransaction }, { mergeWildRosterBatch }] =
            await Promise.all([loadRoomMasterService(), loadRoomSceneHelpers()]);
          return mutateRoomWildRosterTransaction(roomCode, (prevWild) => ({
            nextWild: mergeWildRosterBatch(prevWild, [pokemon]),
          }));
        });
      },

      saveRoomWildBatch: async (pokemons) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          return (await loadRoomMasterService()).saveWildBatchToRoomTransaction(roomCode, pokemons);
        });
      },

      removeRoomWild: async (instanceId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          const targetRef = makeCombatantRef('wild', instanceId);
          return (await loadRoomMasterService()).mutateRoomWildRosterTransaction(
            roomCode,
            (prevWild, prevArena) => {
              const nextWild = prevWild.filter(
                (w) => w.instanceId !== instanceId,
              );
              const arenaPatch: Record<string, unknown> = {};
              const fallbackWildRef = nextWild[0]
                ? makeCombatantRef('wild', nextWild[0].instanceId)
                : null;
              if (prevArena.defenderId === targetRef) {
                arenaPatch['arena.defenderId'] = fallbackWildRef;
              }
              if (prevArena.attackerId === targetRef) {
                arenaPatch['arena.attackerId'] = null;
              }
              return { nextWild, arenaPatch };
            },
          );
        });
      },

      sendRoomWildToArena: async (pokemon, options) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          const actorName =
            useGameStore.getState().trainer.name.trim() || 'Master';
          let failureReason: string | null = null;
          const ok = await (await loadRoomMasterService()).sendWildToRoomArenaTransaction(
            roomCode,
            pokemon,
            actorName,
            options
              ? {
                  ...options,
                  onFailure: (reason) => {
                    failureReason = reason;
                    options.onFailure?.(reason);
                  },
                }
              : undefined,
          );
          if (!ok && failureReason) {
            set({ errorMessage: failureReason });
          }
          return ok;
        });
      },

      setRoomInitiativeOrder: async (order, activeTurnIndex = 0) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, {
            initiativeOrder: order,
            activeTurnIndex,
          });
        });
      },

      setRoomHideEnemyDetails: async (hidden) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          await (await loadRoomMasterService()).updateRoomFieldsTransaction(roomCode, {
            hideEnemyDetails: hidden,
          });
        });
      },

      grantRoomPlayerReward: async (targetPlayerId, reward) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const res = await get().grantRoomGroupReward([targetPlayerId], reward);
        return res.affectedCount > 0;
      },

      grantRoomGroupReward: async (targetPlayerIds, reward) => {
        const state = get();
        if (!state.roomCode) {
          return { affectedCount: 0, affectedNames: [] };
        }
        if (!requireMasterRole(state, set)) {
          return { affectedCount: 0, affectedNames: [] };
        }
        if (targetPlayerIds.length === 0) {
          return { affectedCount: 0, affectedNames: [] };
        }
        if (targetPlayerIds.includes(state.playerId)) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return { affectedCount: 0, affectedNames: [] };
          }
        }
        try {
          const res = await (await loadRoomMasterService()).grantRoomGroupRewardTransaction(
            state.roomCode,
            targetPlayerIds,
            reward,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return { affectedCount: 0, affectedNames: [] };
        }
      },

      runRoomGroupRest: async (targetPlayerIds, speciesMap, options) => {
        const state = get();
        if (!state.roomCode) {
          return {
            affectedCount: 0,
            affectedNames: [],
            totalFoodConsumed: 0,
          };
        }
        const isAllowedTargets =
          state.role === 'master' ||
          (targetPlayerIds.length > 0 &&
            targetPlayerIds.every((id) => id === state.playerId));
        if (!isAllowedTargets) {
          set({ errorMessage: OWNERSHIP_ONLY_ERROR });
          return {
            affectedCount: 0,
            affectedNames: [],
            totalFoodConsumed: 0,
          };
        }
        if (targetPlayerIds.length === 0) {
          return {
            affectedCount: 0,
            affectedNames: [],
            totalFoodConsumed: 0,
          };
        }
        if (targetPlayerIds.includes(state.playerId)) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              affectedCount: 0,
              affectedNames: [],
              totalFoodConsumed: 0,
            };
          }
        }
        try {
          const defenseMode =
            state.roomDoc?.defenseMode ?? useGameStore.getState().defenseMode;
          const res = await (await loadRoomMasterService()).runRoomGroupRestTransaction(
            state.roomCode,
            targetPlayerIds,
            speciesMap,
            defenseMode,
            options,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return {
            affectedCount: 0,
            affectedNames: [],
            totalFoodConsumed: 0,
          };
        }
      },

      saveRoomNpcTrainer: async (npc) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          return (await loadRoomMasterService()).saveRoomNpcTrainerTransaction(roomCode, npc);
        });
      },

      removeRoomNpcTrainer: async (npcId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          return (await loadRoomMasterService()).removeRoomNpcTrainerTransaction(roomCode, npcId);
        });
      },

      tradeRoomItem: async (fromPlayerId, toPlayerId, itemId, qty = 1) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, errorIt: 'Non connesso a una Stanza Live.' };
        }
        if (!requirePlayerOwnership(state, set, fromPlayerId)) {
          return { ok: false, errorIt: OWNERSHIP_ONLY_ERROR };
        }
        if (fromPlayerId === state.playerId || toPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              errorIt: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        if (state.role !== 'master') {
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'transfer_item',
              playerId: state.playerId,
              payload: { toPlayerId, itemId, qty },
            });
            if (!res.ok) {
              const msg = res.reason ?? 'Impossibile inviare lo scambio oggetto.';
              set({ errorMessage: msg });
              return { ok: false, errorIt: msg };
            }
            if (get().errorMessage) set({ errorMessage: null });
            return { ok: true };
          } catch (err) {
            const msg = formatFirestoreError(err);
            set({ errorMessage: msg });
            return { ok: false, errorIt: msg };
          }
        }
        try {
          const res = await (await loadRoomMasterService()).transferRoomItemTransaction(
            state.roomCode,
            fromPlayerId,
            toPlayerId,
            itemId,
            qty,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return { ok: res.ok, errorIt: res.errorIt };
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, errorIt: msg };
        }
      },

      tradeRoomMoney: async (fromPlayerId, toPlayerId, amount) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, errorIt: 'Non connesso a una Stanza Live.' };
        }
        if (!requirePlayerOwnership(state, set, fromPlayerId)) {
          return { ok: false, errorIt: OWNERSHIP_ONLY_ERROR };
        }
        if (fromPlayerId === state.playerId || toPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              errorIt: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        if (state.role !== 'master') {
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'transfer_money',
              playerId: state.playerId,
              payload: { toPlayerId, amount },
            });
            if (!res.ok) {
              const msg =
                res.reason ?? 'Impossibile inviare il trasferimento Pokédollari.';
              set({ errorMessage: msg });
              return { ok: false, errorIt: msg };
            }
            if (get().errorMessage) set({ errorMessage: null });
            return { ok: true };
          } catch (err) {
            const msg = formatFirestoreError(err);
            set({ errorMessage: msg });
            return { ok: false, errorIt: msg };
          }
        }
        try {
          const res = await (await loadRoomMasterService()).transferRoomMoneyTransaction(
            state.roomCode,
            fromPlayerId,
            toPlayerId,
            amount,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return { ok: res.ok, errorIt: res.errorIt };
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, errorIt: msg };
        }
      },

      tradeRoomPokemon: async (
        playerAId,
        pokemonAId,
        playerBId,
        pokemonBId,
        speciesMap,
      ) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, errorIt: 'Non connesso a una Stanza Live.' };
        }
        if (!requireMasterRole(state, set)) {
          return { ok: false, errorIt: MASTER_ONLY_ERROR };
        }
        if (playerAId === state.playerId || playerBId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              errorIt: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        try {
          const res = await (await loadRoomMasterService()).tradeRoomPokemonTransaction(
            state.roomCode,
            playerAId,
            pokemonAId,
            playerBId,
            pokemonBId,
            speciesMap,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, errorIt: msg };
        }
      },

      applyRoomVitaminOnPokemon: async (payload) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, messageIt: 'Non connesso a una Stanza Live.' };
        }
        if (!requirePlayerOwnership(state, set, payload.targetPlayerId)) {
          return { ok: false, messageIt: OWNERSHIP_ONLY_ERROR };
        }
        const effectivePayload: RoomVitaminPayload =
          state.role === 'master'
            ? payload
            : {
                ...payload,
                allowMasterOverride: false,
                consumeFromBag: true,
              };
        if (effectivePayload.targetPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              messageIt: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        const patchId = generatePatchId();
        try {
          if (state.role !== 'master') {
            const { applyVitaminInRoomDoc } = await loadRoomProgressionHelpers();
            const txRes = await updateOwnPlayerEntryTransaction<{
              ok: boolean;
              messageIt: string;
              updatedPokemon?: PokemonInstance;
              updatedInventory?: Record<string, number>;
              logEntry: { kind: CombatLogEntry['kind']; text: string } | null;
            }>(
              state.roomCode,
              effectivePayload.targetPlayerId,
              (player, mergedRoomDoc) => {
                const applied = applyVitaminInRoomDoc(
                  mergedRoomDoc,
                  effectivePayload,
                  patchId,
                  Date.now(),
                );
                if (!applied.ok || !applied.firestoreFields) {
                  return {
                    nextPlayer: null,
                    result: {
                      ok: false as const,
                      messageIt: applied.messageIt,
                      logEntry: null,
                    },
                  };
                }
                return {
                  nextPlayer: applyPlayerFirestoreFieldsToEntry(
                    player,
                    effectivePayload.targetPlayerId,
                    applied.firestoreFields,
                  ),
                  result: {
                    ok: true as const,
                    messageIt: applied.messageIt,
                    updatedPokemon: applied.updatedPokemon,
                    updatedInventory: applied.updatedInventory,
                    logEntry: extractFirstCombatLogEntry(
                      applied.firestoreFields,
                    ),
                  },
                };
              },
            );
            if (!txRes) {
              return { ok: false, messageIt: 'Stanza non trovata.' };
            }
            if (txRes.ok) {
              if (get().errorMessage) {
                set({ errorMessage: null });
              }
              await emitBestEffortCombatLogIntent(
                state.roomCode,
                state.playerId,
                txRes.logEntry,
              );
              return {
                ok: true,
                messageIt: txRes.messageIt,
                updatedPokemon: txRes.updatedPokemon,
                updatedInventory: txRes.updatedInventory,
              };
            }
            return { ok: false, messageIt: txRes.messageIt };
          }
          const res = await (await loadRoomMasterService()).applyRoomVitaminTransaction(
            state.roomCode,
            effectivePayload,
            patchId,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, messageIt: msg };
        }
      },

      applyRoomMedicineTreatment: async (payload) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, summaryIt: 'Non connesso a una Stanza Live.' };
        }
        if (
          !requirePlayerOwnership(state, set, payload.targetPlayerId) ||
          !requirePlayerOwnership(state, set, payload.actorPlayerId)
        ) {
          return { ok: false, summaryIt: OWNERSHIP_ONLY_ERROR };
        }
        const effectivePayload: RoomMedicineTreatmentPayload =
          state.role === 'master'
            ? payload
            : {
                ...payload,
                allowMasterOverride: false,
              };
        if (
          effectivePayload.targetPlayerId === state.playerId ||
          effectivePayload.actorPlayerId === state.playerId
        ) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              summaryIt: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        const patchId = generatePatchId();
        try {
          if (state.role !== 'master') {
            const { applyMedicineTreatmentInRoomDoc } = await loadRoomProgressionHelpers();
            const txRes = await updateOwnPlayerEntryTransaction<{
              ok: boolean;
              summaryIt: string;
              updatedPokemon?: PokemonInstance;
              updatedInventory?: Record<string, number>;
              logEntry: { kind: CombatLogEntry['kind']; text: string } | null;
            }>(
              state.roomCode,
              effectivePayload.targetPlayerId,
              (player, mergedRoomDoc) => {
                const applied = applyMedicineTreatmentInRoomDoc(
                  mergedRoomDoc,
                  effectivePayload,
                  patchId,
                  Date.now(),
                );
                if (!applied.ok || !applied.firestoreFields) {
                  return {
                    nextPlayer: null,
                    result: {
                      ok: false as const,
                      summaryIt: applied.summaryIt,
                      logEntry: null,
                    },
                  };
                }
                return {
                  nextPlayer: applyPlayerFirestoreFieldsToEntry(
                    player,
                    effectivePayload.targetPlayerId,
                    applied.firestoreFields,
                  ),
                  result: {
                    ok: true as const,
                    summaryIt: applied.summaryIt,
                    ...(applied.updatedPokemon
                      ? { updatedPokemon: applied.updatedPokemon }
                      : {}),
                    ...(applied.updatedInventory
                      ? { updatedInventory: applied.updatedInventory }
                      : {}),
                    logEntry: extractFirstCombatLogEntry(
                      applied.firestoreFields,
                    ),
                  },
                };
              },
            );
            if (!txRes) {
              return { ok: false, summaryIt: 'Stanza non trovata.' };
            }
            if (txRes.ok) {
              if (get().errorMessage) {
                set({ errorMessage: null });
              }
              await emitBestEffortCombatLogIntent(
                state.roomCode,
                state.playerId,
                txRes.logEntry,
              );
              return {
                ok: true,
                summaryIt: txRes.summaryIt,
                ...(txRes.updatedPokemon
                  ? { updatedPokemon: txRes.updatedPokemon }
                  : {}),
                ...(txRes.updatedInventory
                  ? { updatedInventory: txRes.updatedInventory }
                  : {}),
              };
            }
            return { ok: false, summaryIt: txRes.summaryIt };
          }
          const res = await (await loadRoomMasterService()).applyRoomMedicineTransaction(
            state.roomCode,
            effectivePayload,
            patchId,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, summaryIt: msg };
        }
      },

      applyRoomBagItem: async (payload) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, messageIt: 'Non connesso a una Stanza Live.' };
        }
        if (!requirePlayerOwnership(state, set, payload.actorPlayerId)) {
          return { ok: false, messageIt: OWNERSHIP_ONLY_ERROR };
        }
        if (
          state.role !== 'master' &&
          !await isPokemonInPlayerTeam(state, payload.targetRefId)
        ) {
          set({ errorMessage: OWNERSHIP_ONLY_ERROR });
          return { ok: false, messageIt: OWNERSHIP_ONLY_ERROR };
        }
        const effectivePayload: RoomBagItemPayload =
          state.role === 'master'
            ? {
                ...payload,
                allowMasterOverride: Boolean(payload.allowMasterOverride),
                restrictToActorTeam: false,
              }
            : {
                ...payload,
                allowMasterOverride: false,
                consumeFromBag: true,
                restrictToActorTeam: true,
              };
        if (effectivePayload.actorPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              messageIt: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        const patchId = generatePatchId();
        try {
          if (state.role !== 'master') {
            const { applyBagItemInRoomDoc } = await loadRoomProgressionHelpers();
            const txRes = await updateOwnPlayerEntryTransaction<{
              ok: boolean;
              messageIt: string;
              updatedPokemon?: PokemonInstance;
              updatedInventory?: Record<string, number>;
              logEntry: { kind: CombatLogEntry['kind']; text: string } | null;
            }>(
              state.roomCode,
              effectivePayload.actorPlayerId,
              (player, mergedRoomDoc) => {
                const applied = applyBagItemInRoomDoc(
                  mergedRoomDoc,
                  effectivePayload,
                  patchId,
                  Date.now(),
                );
                if (!applied.ok || !applied.firestoreFields) {
                  return {
                    nextPlayer: null,
                    result: {
                      ok: false as const,
                      messageIt: applied.messageIt,
                      logEntry: null,
                    },
                  };
                }
                return {
                  nextPlayer: applyPlayerFirestoreFieldsToEntry(
                    player,
                    effectivePayload.actorPlayerId,
                    applied.firestoreFields,
                  ),
                  result: {
                    ok: true as const,
                    messageIt: applied.messageIt,
                    ...(applied.updatedPokemon
                      ? { updatedPokemon: applied.updatedPokemon }
                      : {}),
                    ...(applied.updatedInventory
                      ? { updatedInventory: applied.updatedInventory }
                      : {}),
                    logEntry: extractFirstCombatLogEntry(
                      applied.firestoreFields,
                    ),
                  },
                };
              },
            );
            if (!txRes) {
              return { ok: false, messageIt: 'Stanza non trovata.' };
            }
            if (txRes.ok) {
              if (get().errorMessage) {
                set({ errorMessage: null });
              }
              await emitBestEffortCombatLogIntent(
                state.roomCode,
                state.playerId,
                txRes.logEntry,
              );
              return {
                ok: true,
                messageIt: txRes.messageIt,
                ...(txRes.updatedPokemon
                  ? { updatedPokemon: txRes.updatedPokemon }
                  : {}),
                ...(txRes.updatedInventory
                  ? { updatedInventory: txRes.updatedInventory }
                  : {}),
              };
            }
            return { ok: false, messageIt: txRes.messageIt };
          }
          const res = await (await loadRoomMasterService()).applyBagItemInRoomTransaction(
            state.roomCode,
            effectivePayload,
            patchId,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, messageIt: msg };
        }
      },

      evolveRoomPokemon: async (payload) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, messageIt: 'Non connesso a una Stanza Live.' };
        }
        if (!requirePlayerOwnership(state, set, payload.targetPlayerId)) {
          return { ok: false, messageIt: OWNERSHIP_ONLY_ERROR };
        }
        if (payload.targetPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              messageIt: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        const patchId = generatePatchId();
        try {
          if (state.role !== 'master') {
            const submitMediatedEvolution = async (): Promise<{
              ok: boolean;
              messageIt: string;
            }> => {
              const intentPayload: Record<string, unknown> = {
                pokemonId: payload.pokemonId,
                newSpeciesId: payload.newSpecies.id,
              };
              if (
                typeof payload.tpCost === 'number' &&
                Number.isFinite(payload.tpCost)
              ) {
                intentPayload.tpCost = payload.tpCost;
              }
              if (typeof payload.freeRetrain === 'boolean') {
                intentPayload.freeRetrain = false;
              }
              if (typeof payload.keepNickname === 'boolean') {
                intentPayload.keepNickname = payload.keepNickname;
              }
              if (typeof payload.consumeHeldItem === 'boolean') {
                intentPayload.consumeHeldItem = payload.consumeHeldItem;
              }
              if (
                typeof payload.consumeInventoryItemId === 'string' &&
                payload.consumeInventoryItemId.trim().length > 0
              ) {
                intentPayload.consumeInventoryItemId =
                  payload.consumeInventoryItemId.trim();
              }
              const intentRes = await submitRoomIntent(state.roomCode!, {
                kind: 'evolve_pokemon',
                playerId: state.playerId,
                payload: intentPayload,
              });
              if (!intentRes.ok) {
                const msg =
                  intentRes.reason ??
                  'Impossibile inviare la richiesta di evoluzione al Master.';
                set({ errorMessage: msg });
                return { ok: false, messageIt: msg };
              }
              if (get().errorMessage) {
                set({ errorMessage: null });
              }
              return {
                ok: true,
                messageIt: `Richiesta di evoluzione in ${payload.newSpecies.name} inviata al Master.`,
              };
            };
            if (state.roomDoc?.arena?.lockManualPokedexAdd) {
              return await submitMediatedEvolution();
            }
            const { applyEvolutionInRoomDoc } =
              await loadRoomProgressionHelpers();
            const txRes = await updateOwnPlayerEntryTransaction<{
              ok: boolean;
              messageIt: string;
              updatedPokemon?: PokemonInstance;
              updatedInventory?: Record<string, number>;
              logEntry: { kind: CombatLogEntry['kind']; text: string } | null;
              needsLockedMediation: boolean;
            }>(
              state.roomCode,
              payload.targetPlayerId,
              (player, mergedRoomDoc) => {
                if (mergedRoomDoc.arena.lockManualPokedexAdd) {
                  return {
                    nextPlayer: null,
                    result: {
                      ok: false as const,
                      messageIt: '',
                      logEntry: null,
                      needsLockedMediation: true as const,
                    },
                  };
                }
                const applied = applyEvolutionInRoomDoc(
                  mergedRoomDoc,
                  { ...payload, masterOverride: false },
                  patchId,
                  Date.now(),
                );
                if (!applied.ok || !applied.firestoreFields) {
                  return {
                    nextPlayer: null,
                    result: {
                      ok: false as const,
                      messageIt: applied.messageIt,
                      logEntry: null,
                      needsLockedMediation: false as const,
                    },
                  };
                }
                return {
                  nextPlayer: applyPlayerFirestoreFieldsToEntry(
                    player,
                    payload.targetPlayerId,
                    applied.firestoreFields,
                  ),
                  result: {
                    ok: true as const,
                    messageIt: applied.messageIt,
                    updatedPokemon: applied.updatedPokemon,
                    updatedInventory: applied.updatedInventory,
                    logEntry: extractFirstCombatLogEntry(
                      applied.firestoreFields,
                    ),
                    needsLockedMediation: false as const,
                  },
                };
              },
            );
            if (!txRes) {
              return { ok: false, messageIt: 'Stanza non trovata.' };
            }
            if (txRes.needsLockedMediation) {
              return await submitMediatedEvolution();
            }
            if (txRes.ok) {
              if (get().errorMessage) {
                set({ errorMessage: null });
              }
              await emitBestEffortCombatLogIntent(
                state.roomCode,
                state.playerId,
                txRes.logEntry,
              );
              return {
                ok: true,
                messageIt: txRes.messageIt,
                updatedPokemon: txRes.updatedPokemon,
                updatedInventory: txRes.updatedInventory,
              };
            }
            return { ok: false, messageIt: txRes.messageIt };
          }
          const res = await (await loadRoomMasterService()).evolveRoomPokemonTransaction(
            state.roomCode,
            { ...payload, masterOverride: true },
            patchId,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, messageIt: msg };
        }
      },

      // --- v3.0.0 Blocco 3.0-C ---
      applyRoomBatonPassSwitch: async (payload) => {
        const state = get();
        if (!state.roomCode) return false;
        if (state.role !== 'master') {
          if (!await isBattleActive(state)) {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return false;
          }
          const activeSideRefId =
            payload.side === 'attacker'
              ? state.roomDoc?.arena?.attackerId
              : state.roomDoc?.arena?.defenderId;
          if (
            !await isPokemonOwnedByPlayer(state, activeSideRefId) ||
            !await isPokemonOwnedByPlayer(state, payload.outgoingPokemonId) ||
            !await isPokemonOwnedByPlayer(state, payload.incomingRefId) ||
            !await isPokemonOwnedByPlayer(state, payload.incomingPokemonId)
          ) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return false;
          }
        }
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        const patchId = generatePatchId();
        if (state.role !== 'master') {
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'arena_baton_pass_switch',
              playerId: state.playerId,
              payload: { payload, patchId },
            });
            if (!res.ok) {
              set({ errorMessage: res.reason ?? 'Errore invio Staffetta.' });
              return false;
            }
            if (get().errorMessage) set({ errorMessage: null });
            return true;
          } catch (err) {
            set({ errorMessage: formatFirestoreError(err) });
            return false;
          }
        }
        try {
          const res = await (await loadRoomMasterService()).applyRoomBatonPassSwitchTransaction(
            state.roomCode,
            payload,
            patchId,
          );
          if (!res) {
            return false;
          }
          if (get().errorMessage) set({ errorMessage: null });
          return true;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return false;
        }
      },

      recordRoomBallFetch: async (refId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (state.role !== 'master') {
          if (!await isBattleActive(state)) {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return false;
          }
          if (!(await loadCombatValidationHelpers()).validation.isBallFetchAllowedForPlayerInRoomDoc(state, refId)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return false;
          }
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'arena_record_ball_fetch',
              playerId: state.playerId,
              payload: { refId },
            });
            if (!res.ok) {
              set({ errorMessage: res.reason ?? 'Errore invio Ball Fetch.' });
              return false;
            }
            if (get().errorMessage) set({ errorMessage: null });
            return true;
          } catch (err) {
            set({ errorMessage: formatFirestoreError(err) });
            return false;
          }
        }
        try {
          const res = await (await loadRoomMasterService()).recordRoomBallFetchTransaction(state.roomCode, refId);
          if (res && get().errorMessage) {
            set({ errorMessage: null });
          }
          return Boolean(res);
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return false;
        }
      },

      markRoomPokedexSeen: async (speciesIds, targetPlayerId) => {
        const state = get();
        if (!state.roomCode) return false;
        const list = Array.isArray(speciesIds) ? speciesIds : [speciesIds];
        const target = targetPlayerId ?? state.playerId;
        if (!requirePlayerOwnership(state, set, target)) {
          return false;
        }
        if (target === 'all' || target === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) return false;
        }
        const patchId = generatePatchId();
        try {
          const progressionHelpers = state.role !== 'master' ? await loadRoomProgressionHelpers() : null;
          const res =
            state.role !== 'master'
              ? await updateOwnPlayerEntryTransaction(
                  state.roomCode,
                  target,
                  (player, mergedRoomDoc) => {
                    const applied = progressionHelpers!.applyPokedexMarkInRoomDoc(
                      mergedRoomDoc,
                      target,
                      { seenSpeciesIds: list },
                      patchId,
                      Date.now(),
                    );
                    if (applied.updatedPlayerIds.length === 0) {
                      return {
                        nextPlayer: null,
                        result: { updatedPlayerIds: [] as string[] },
                      };
                    }
                    return {
                      nextPlayer: applyPlayerFirestoreFieldsToEntry(
                        player,
                        target,
                        applied.firestoreFields,
                      ),
                      result: { updatedPlayerIds: applied.updatedPlayerIds },
                    };
                  },
                )
              : await (await loadRoomMasterService()).markRoomPokedexTransaction(
                  state.roomCode,
                  target,
                  { seenSpeciesIds: list },
                  patchId,
                );
          if (!res) {
            return false;
          }
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return true;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return false;
        }
      },

      markRoomPokedexCaught: async (speciesIds, targetPlayerId) => {
        const state = get();
        if (!state.roomCode) return false;
        const list = Array.isArray(speciesIds) ? speciesIds : [speciesIds];
        const target = targetPlayerId ?? state.playerId;
        if (!requirePlayerOwnership(state, set, target)) {
          return false;
        }
        if (target === 'all' || target === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) return false;
        }
        const patchId = generatePatchId();
        try {
          const progressionHelpers = state.role !== 'master' ? await loadRoomProgressionHelpers() : null;
          const res =
            state.role !== 'master'
              ? await updateOwnPlayerEntryTransaction(
                  state.roomCode,
                  target,
                  (player, mergedRoomDoc) => {
                    const applied = progressionHelpers!.applyPokedexMarkInRoomDoc(
                      mergedRoomDoc,
                      target,
                      { caughtSpeciesIds: list },
                      patchId,
                      Date.now(),
                    );
                    if (applied.updatedPlayerIds.length === 0) {
                      return {
                        nextPlayer: null,
                        result: { updatedPlayerIds: [] as string[] },
                      };
                    }
                    return {
                      nextPlayer: applyPlayerFirestoreFieldsToEntry(
                        player,
                        target,
                        applied.firestoreFields,
                      ),
                      result: { updatedPlayerIds: applied.updatedPlayerIds },
                    };
                  },
                )
              : await (await loadRoomMasterService()).markRoomPokedexTransaction(
                  state.roomCode,
                  target,
                  { caughtSpeciesIds: list },
                  patchId,
                );
          if (!res) {
            return false;
          }
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return true;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return false;
        }
      },

      awardRoomPlayerBadge: async (targetPlayerId, badgeName) => {
        const state = get();
        if (!state.roomCode) return { ok: false, added: false, totalBadges: 0 };
        if (!requireMasterRole(state, set)) {
          return { ok: false, added: false, totalBadges: 0 };
        }
        if (targetPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return { ok: false, added: false, totalBadges: 0 };
          }
        }
        const patchId = generatePatchId();
        try {
          const res = await (await loadRoomMasterService()).awardRoomPlayerBadgeTransaction(
            state.roomCode,
            targetPlayerId,
            badgeName,
            patchId,
          );
          if (!res) {
            return { ok: false, added: false, totalBadges: 0 };
          }
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return { ok: false, added: false, totalBadges: 0 };
        }
      },

      awardRoomPlayersBadge: async (targetPlayerIds, badgeName) => {
        const emptyResult = {
          ok: false,
          updatedPlayerIds: [] as string[],
          addedPlayerIds: [] as string[],
          missingPlayerIds: [] as string[],
        };
        const state = get();
        if (!state.roomCode) return emptyResult;
        if (!requireMasterRole(state, set)) {
          return emptyResult;
        }
        if (targetPlayerIds.length === 0) return emptyResult;
        if (targetPlayerIds.includes(state.playerId)) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return emptyResult;
          }
        }
        const patchId = generatePatchId();
        try {
          const res = await (await loadRoomMasterService()).awardRoomPlayersBadgeTransaction(
            state.roomCode,
            targetPlayerIds,
            badgeName,
            patchId,
          );
          if (!res) {
            return emptyResult;
          }
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return emptyResult;
        }
      },

      awardRoomPlayerRibbon: async (targetPlayerId, ribbonName) => {
        const state = get();
        if (!state.roomCode) return { ok: false, added: false, totalRibbons: 0 };
        if (!requireMasterRole(state, set)) {
          return { ok: false, added: false, totalRibbons: 0 };
        }
        if (targetPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return { ok: false, added: false, totalRibbons: 0 };
          }
        }
        const patchId = generatePatchId();
        try {
          const res = await (await loadRoomMasterService()).awardRoomPlayerRibbonTransaction(
            state.roomCode,
            targetPlayerId,
            ribbonName,
            patchId,
          );
          if (!res) {
            return { ok: false, added: false, totalRibbons: 0 };
          }
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return { ok: false, added: false, totalRibbons: 0 };
        }
      },

      awardRoomPlayersRibbon: async (targetPlayerIds, ribbonName) => {
        const emptyResult = {
          ok: false,
          updatedPlayerIds: [] as string[],
          addedPlayerIds: [] as string[],
          missingPlayerIds: [] as string[],
        };
        const state = get();
        if (!state.roomCode) return emptyResult;
        if (!requireMasterRole(state, set)) {
          return emptyResult;
        }
        if (targetPlayerIds.length === 0) return emptyResult;
        if (targetPlayerIds.includes(state.playerId)) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return emptyResult;
          }
        }
        const patchId = generatePatchId();
        try {
          const res = await (await loadRoomMasterService()).awardRoomPlayersRibbonTransaction(
            state.roomCode,
            targetPlayerIds,
            ribbonName,
            patchId,
          );
          if (!res) {
            return emptyResult;
          }
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return emptyResult;
        }
      },

      startRoomExtendedCheck: async (input) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requireMasterRole(state, set)) return null;
        try {
          const res = await (await loadRoomMasterService()).startRoomExtendedCheckTransaction(
            state.roomCode,
            input,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      submitRoomExtendedCheckContribution: async (contribution) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requirePlayerOwnership(state, set, contribution.playerId)) {
          return null;
        }
        if (state.role !== 'master') {
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'extended_check_contribution',
              playerId: state.playerId,
              payload: { contribution },
            });
            if (!res.ok) {
              set({
                errorMessage:
                  res.reason ?? 'Errore invio contributo prova estesa.',
              });
              return null;
            }
            if (get().errorMessage) set({ errorMessage: null });
            return state.roomDoc?.extendedCheck ?? null;
          } catch (err) {
            set({ errorMessage: formatFirestoreError(err) });
            return null;
          }
        }
        try {
          const res = await (await loadRoomMasterService()).submitRoomExtendedCheckContributionTransaction(
            state.roomCode,
            contribution,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      advanceRoomExtendedCheckRound: async () => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requireMasterRole(state, set)) return null;
        try {
          const res = await (await loadRoomMasterService()).advanceRoomExtendedCheckRoundTransaction(
            state.roomCode,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      closeRoomExtendedCheck: async (forcedStatus) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requireMasterRole(state, set)) return null;
        try {
          const res = await (await loadRoomMasterService()).closeRoomExtendedCheckTransaction(
            state.roomCode,
            forcedStatus,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      clearRoomExtendedCheck: async () => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        try {
          await (await loadRoomMasterService()).clearRoomExtendedCheckTransaction(state.roomCode);
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return true;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return false;
        }
      },

      runRoomManualNewDayTick: async (payload) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requireMasterRole(state, set)) return null;
        if (payload.targetPlayerIds.includes(state.playerId)) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) return null;
        }
        const patchId = generatePatchId();
        try {
          const res = await (await loadRoomMasterService()).runRoomManualNewDayTickTransaction(
            state.roomCode,
            payload,
            patchId,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      applyRoomPokemonCenterHeal: async (targetPlayerIds, options) => {
        const state = get();
        if (!state.roomCode) return null;
        const isAllowedTargets =
          state.role === 'master' ||
          (targetPlayerIds.length > 0 &&
            targetPlayerIds.every((id) => id === state.playerId));
        if (!isAllowedTargets) {
          set({ errorMessage: OWNERSHIP_ONLY_ERROR });
          return null;
        }
        if (targetPlayerIds.includes(state.playerId)) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) return null;
        }
        const patchId = generatePatchId();
        try {
          if (state.role !== 'master') {
            const { applyPokemonCenterHealInRoomDoc } = await loadRoomProgressionHelpers();
            const safeOptions = {
              ...options,
              allowMasterOverride: false,
            };
            const txRes = await updateOwnPlayerEntryTransaction<{
              healedPlayerIds: string[];
              totalHealedCount: number;
              warningsIt: string[];
              logEntry: { kind: CombatLogEntry['kind']; text: string } | null;
            }>(
              state.roomCode,
              state.playerId,
              (player, mergedRoomDoc) => {
                const applied = applyPokemonCenterHealInRoomDoc(
                  mergedRoomDoc,
                  [state.playerId],
                  safeOptions,
                  patchId,
                  Date.now(),
                );
                if (applied.healedPlayerIds.length === 0) {
                  return {
                    nextPlayer: null,
                    result: {
                      healedPlayerIds: applied.healedPlayerIds,
                      totalHealedCount: applied.totalHealedCount,
                      warningsIt: applied.warningsIt,
                      logEntry: null,
                    },
                  };
                }
                return {
                  nextPlayer: applyPlayerFirestoreFieldsToEntry(
                    player,
                    state.playerId,
                    applied.firestoreFields,
                  ),
                  result: {
                    healedPlayerIds: applied.healedPlayerIds,
                    totalHealedCount: applied.totalHealedCount,
                    warningsIt: applied.warningsIt,
                    logEntry: extractFirstCombatLogEntry(
                      applied.firestoreFields,
                    ),
                  },
                };
              },
            );
            if (!txRes) return null;
            if (get().errorMessage) {
              set({ errorMessage: null });
            }
            await emitBestEffortCombatLogIntent(
              state.roomCode,
              state.playerId,
              txRes.logEntry,
            );
            return {
              healedPlayerIds: txRes.healedPlayerIds,
              totalHealedCount: txRes.totalHealedCount,
              warningsIt: txRes.warningsIt,
            };
          }
          const res = await (await loadRoomMasterService()).applyRoomPokemonCenterHealTransaction(
            state.roomCode,
            targetPlayerIds,
            options,
            patchId,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      addRoomEgg: async (targetPlayerId, input) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requirePlayerOwnership(state, set, targetPlayerId)) {
          return null;
        }
        const actorRole: RoomRole =
          state.role === 'master' ? 'master' : 'player';
        if (
          actorRole !== 'master' &&
          state.roomDoc?.arena?.lockManualPokedexAdd
        ) {
          set({
            errorMessage:
              'Aggiunta manuale di uova bloccata dal Master in questa Stanza Live.',
          });
          return null;
        }
        if (targetPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) return null;
        }
        const patchId = generatePatchId();
        try {
          if (actorRole !== 'master') {
            const { applyAddEggInRoomDoc } = await loadRoomProgressionHelpers();
            const txRes = await updateOwnPlayerEntryTransaction<{
              egg: PokemonEgg | null;
              reason?: string;
            }>(
              state.roomCode,
              targetPlayerId,
              (player, mergedRoomDoc) => {
                const applied = applyAddEggInRoomDoc(
                  mergedRoomDoc,
                  targetPlayerId,
                  input,
                  patchId,
                  Date.now(),
                  actorRole,
                );
                if (!applied.ok || !applied.firestoreFields || !applied.egg) {
                  return {
                    nextPlayer: null,
                    result: { egg: null, reason: applied.reason },
                  };
                }
                return {
                  nextPlayer: applyPlayerFirestoreFieldsToEntry(
                    player,
                    targetPlayerId,
                    applied.firestoreFields,
                  ),
                  result: { egg: applied.egg, reason: undefined },
                };
              },
            );
            if (txRes?.egg) {
              if (get().errorMessage) {
                set({ errorMessage: null });
              }
              return txRes.egg;
            }
            set({
              errorMessage:
                txRes?.reason ??
                'Impossibile aggiungere l’uovo nella Stanza Live.',
            });
            return null;
          }
          const res = await (await loadRoomMasterService()).addRoomEggTransaction(
            state.roomCode,
            targetPlayerId,
            input,
            patchId,
            actorRole,
          );
          if (res && get().errorMessage) {
            set({ errorMessage: null });
          } else if (!res) {
            set({
              errorMessage:
                'Impossibile aggiungere l’uovo nella Stanza Live.',
            });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      addRoomEggs: async (targetPlayerIds, input) => {
        const emptyResult = {
          ok: false,
          addedEggsByPlayerId: {},
          addedPlayerIds: [] as string[],
          missingPlayerIds: [] as string[],
        };
        const state = get();
        if (!state.roomCode) return emptyResult;
        if (!requireMasterRole(state, set)) {
          return emptyResult;
        }
        if (targetPlayerIds.length === 0) return emptyResult;
        if (targetPlayerIds.includes(state.playerId)) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) return emptyResult;
        }
        const patchId = generatePatchId();
        try {
          const res = await (await loadRoomMasterService()).addRoomEggsTransaction(
            state.roomCode,
            targetPlayerIds,
            input,
            patchId,
            'master',
          );
          if (res?.ok && get().errorMessage) {
            set({ errorMessage: null });
          } else if (!res || !res.ok) {
            set({
              errorMessage:
                res?.reason ||
                'Impossibile aggiungere l’uovo nella Stanza Live.',
            });
          }
          return res ?? emptyResult;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return emptyResult;
        }
      },

      removeRoomEgg: async (targetPlayerId, eggId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requirePlayerOwnership(state, set, targetPlayerId)) {
          return false;
        }
        if (targetPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) return false;
        }
        const patchId = generatePatchId();
        try {
          if (state.role !== 'master') {
            const submitMediatedRemoveEgg = async (): Promise<boolean> => {
              const intentRes = await submitRoomIntent(state.roomCode!, {
                kind: 'remove_egg',
                playerId: state.playerId,
                payload: { eggId },
              });
              if (!intentRes.ok) {
                set({
                  errorMessage:
                    intentRes.reason ??
                    'Impossibile inviare la rimozione dell’uovo al Master.',
                });
                return false;
              }
              if (get().errorMessage) {
                set({ errorMessage: null });
              }
              return true;
            };
            if (state.roomDoc?.arena?.lockManualPokedexAdd) {
              return await submitMediatedRemoveEgg();
            }
            const { applyRemoveEggInRoomDoc } =
              await loadRoomProgressionHelpers();
            const txRes = await updateOwnPlayerEntryTransaction<{
              ok: boolean;
              needsLockedMediation: boolean;
            }>(
              state.roomCode,
              targetPlayerId,
              (player, mergedRoomDoc) => {
                if (mergedRoomDoc.arena.lockManualPokedexAdd) {
                  return {
                    nextPlayer: null,
                    result: {
                      ok: false as const,
                      needsLockedMediation: true as const,
                    },
                  };
                }
                const applied = applyRemoveEggInRoomDoc(
                  mergedRoomDoc,
                  targetPlayerId,
                  eggId,
                  patchId,
                  Date.now(),
                );
                if (!applied.ok || !applied.firestoreFields) {
                  return {
                    nextPlayer: null,
                    result: {
                      ok: false as const,
                      needsLockedMediation: false as const,
                    },
                  };
                }
                return {
                  nextPlayer: applyPlayerFirestoreFieldsToEntry(
                    player,
                    targetPlayerId,
                    applied.firestoreFields,
                  ),
                  result: {
                    ok: true as const,
                    needsLockedMediation: false as const,
                  },
                };
              },
            );
            if (!txRes) return false;
            if (txRes.needsLockedMediation) {
              return await submitMediatedRemoveEgg();
            }
            if (txRes.ok && get().errorMessage) {
              set({ errorMessage: null });
            }
            return txRes.ok;
          }
          const res = await (await loadRoomMasterService()).removeRoomEggTransaction(
            state.roomCode,
            targetPlayerId,
            eggId,
            patchId,
          );
          if (res && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return false;
        }
      },

      adjustRoomEggDays: async (targetPlayerId, eggId, delta) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, reason: 'Nessuna stanza attiva.' };
        }
        if (!requireMasterRole(state, set)) {
          return { ok: false, reason: MASTER_ONLY_ERROR };
        }
        const actorRole: RoomRole =
          state.role === 'master' ? 'master' : 'player';
        if (targetPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        const patchId = generatePatchId();
        try {
          const res = await (await loadRoomMasterService()).adjustRoomEggDaysTransaction(
            state.roomCode,
            targetPlayerId,
            eggId,
            delta,
            patchId,
            actorRole,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      hatchRoomEgg: async (targetPlayerId, eggId, species, movesMap) => {
        const state = get();
        if (!state.roomCode) return { ok: false, reason: 'Nessuna stanza attiva.' };
        if (!requirePlayerOwnership(state, set, targetPlayerId)) {
          return { ok: false, reason: OWNERSHIP_ONLY_ERROR };
        }
        const actorRole: RoomRole =
          state.role === 'master' ? 'master' : 'player';
        if (actorRole !== 'master') {
          const egg = (
            state.roomDoc?.players?.[targetPlayerId]?.eggs ?? []
          ).find((e) => e.id === eggId);
          if (egg) {
            if (egg.daysRemaining > 0) {
              const reason =
                'L’uovo non è ancora pronto alla schiusa (attendi 0 giorni rimanenti).';
              set({ errorMessage: reason });
              return { ok: false, reason };
            }
            if (!egg.speciesId && state.roomDoc?.arena?.lockManualPokedexAdd) {
              const reason =
                'Specie dell’uovo bloccata dal Master: impossibile scegliere liberamente la specie alla schiusa.';
              set({ errorMessage: reason });
              return { ok: false, reason };
            }
            if (egg.speciesId && egg.speciesId !== species.id) {
              const reason =
                'La specie scelta non corrisponde alla specie assegnata all’uovo.';
              set({ errorMessage: reason });
              return { ok: false, reason };
            }
          }
        }
        if (targetPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        const patchId = generatePatchId();
        try {
          if (actorRole !== 'master') {
            const submitMediatedHatchEgg = async (
              teamLength?: number,
            ): Promise<{
              ok: boolean;
              reason?: string;
              destination?: CaughtPokemonDestination;
            }> => {
              const intentRes = await submitRoomIntent(state.roomCode!, {
                kind: 'hatch_egg',
                playerId: state.playerId,
                payload: {
                  eggId,
                  speciesId: species.id,
                },
              });
              if (!intentRes.ok) {
                const msg =
                  intentRes.reason ??
                  'Impossibile inviare la schiusa dell’uovo al Master.';
                set({ errorMessage: msg });
                return { ok: false, reason: msg };
              }
              if (get().errorMessage) {
                set({ errorMessage: null });
              }
              const effectiveTeamLength =
                teamLength ??
                state.roomDoc?.players?.[targetPlayerId]?.team?.length ??
                0;
              return {
                ok: true,
                destination:
                  effectiveTeamLength >= 6 ? 'sent_to_pc' : 'added_to_team',
              };
            };
            if (state.roomDoc?.arena?.lockManualPokedexAdd) {
              return await submitMediatedHatchEgg();
            }
            const { applyHatchEggInRoomDoc } =
              await loadRoomProgressionHelpers();
            const txRes = await updateOwnPlayerEntryTransaction<{
              ok: boolean;
              reason?: string;
              destination?: CaughtPokemonDestination;
              hatchedPokemon?: PokemonInstance;
              logEntry: { kind: CombatLogEntry['kind']; text: string } | null;
              needsLockedMediation: boolean;
              teamLength?: number;
            }>(
              state.roomCode,
              targetPlayerId,
              (player, mergedRoomDoc) => {
                const applied = applyHatchEggInRoomDoc(
                  mergedRoomDoc,
                  targetPlayerId,
                  eggId,
                  species,
                  movesMap,
                  patchId,
                  Date.now(),
                  actorRole,
                );
                if (!applied.ok || !applied.firestoreFields) {
                  return {
                    nextPlayer: null,
                    result: {
                      ok: false as const,
                      reason: applied.reason,
                      logEntry: null,
                      needsLockedMediation: false as const,
                    },
                  };
                }
                if (mergedRoomDoc.arena.lockManualPokedexAdd) {
                  return {
                    nextPlayer: null,
                    result: {
                      ok: false as const,
                      logEntry: null,
                      needsLockedMediation: true as const,
                      teamLength: player.team.length,
                    },
                  };
                }
                return {
                  nextPlayer: applyPlayerFirestoreFieldsToEntry(
                    player,
                    targetPlayerId,
                    applied.firestoreFields,
                  ),
                  result: {
                    ok: true as const,
                    destination: applied.destination,
                    hatchedPokemon: applied.hatchedPokemon,
                    logEntry: extractFirstCombatLogEntry(
                      applied.firestoreFields,
                    ),
                    needsLockedMediation: false as const,
                  },
                };
              },
            );
            if (!txRes) {
              return { ok: false, reason: 'Stanza non trovata.' };
            }
            if (txRes.needsLockedMediation) {
              return await submitMediatedHatchEgg(txRes.teamLength);
            }
            if (txRes.ok) {
              if (get().errorMessage) {
                set({ errorMessage: null });
              }
              await emitBestEffortCombatLogIntent(
                state.roomCode,
                state.playerId,
                txRes.logEntry,
              );
              return {
                ok: true,
                destination: txRes.destination,
                hatchedPokemon: txRes.hatchedPokemon,
              };
            }
            return { ok: false, reason: txRes.reason };
          }
          const res = await (await loadRoomMasterService()).hatchRoomEggTransaction(
            state.roomCode,
            targetPlayerId,
            eggId,
            species,
            movesMap,
            patchId,
            actorRole,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      saveRoomCampaignJournal: async (journal) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requireMasterRole(state, set)) return null;
        try {
          const res = await (await loadRoomMasterService()).saveRoomCampaignJournalTransaction(
            state.roomCode,
            journal,
          );
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return null;
        }
      },

      setRoomActiveMap: async (mapId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapAction(get, set, { kind: 'set_active_map', mapId });
      },

      ensureRoomMapAssetLoaded: async (assetId) =>
        loadRoomMapAsset(get, set, assetId),

      upsertRoomMapScene: async (scene, options) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapAction(get, set, {
          kind: 'upsert_scene',
          scene,
          setActive: options?.setActive,
        });
      },

      patchRoomMapScene: async (mapId, patch) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapAction(get, set, {
          kind: 'patch_scene',
          mapId,
          patch,
        });
      },

      removeRoomMapScene: async (mapId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapAction(get, set, { kind: 'remove_scene', mapId });
      },

      toggleRoomMapTerrainCell: async (mapId, col, row, terrainKind) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapAction(get, set, {
          kind: 'toggle_terrain_cell',
          mapId,
          col,
          row,
          terrainKind,
        });
      },

      setRoomMapFogEnabled: async (mapId, fogEnabled) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapAction(get, set, {
          kind: 'set_fog_enabled',
          mapId,
          fogEnabled,
        });
      },

      toggleRoomMapFogCell: async (mapId, col, row, mode) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapAction(get, set, {
          kind: 'toggle_fog_cell',
          mapId,
          col,
          row,
          mode,
        });
      },

      setRoomMapFogCells: async (mapId, fogCells, fogEnabled) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapAction(get, set, {
          kind: 'set_fog_cells',
          mapId,
          fogCells,
          fogEnabled,
        });
      },

      upsertRoomMapHotspot: async (mapId, hotspot) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapAction(get, set, {
          kind: 'upsert_hotspot',
          mapId,
          hotspot,
        });
      },

      removeRoomMapHotspot: async (mapId, hotspotId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapAction(get, set, {
          kind: 'remove_hotspot',
          mapId,
          hotspotId,
        });
      },

      advanceRoomMapTurn: async () => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapAction(get, set, { kind: 'advance_turn' });
      },

      stepRoomMapTurnBackward: async () => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapMutation(get, set, (prev, now, actor) =>
          applyStepMapTurnBackward(prev, now, actor),
        );
      },

      setRoomActiveMapTurn: async (tokenId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapMutation(get, set, (prev, now, actor) =>
          applySetActiveMapTurn(prev, tokenId, now, actor),
        );
      },

      resetRoomMapTurns: async () => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapMutation(get, set, (prev, now, actor) =>
          applyResetMapTurns(prev, now, actor),
        );
      },

      moveRoomMapToken: async (mapId, tokenId, x, y, options) => {
        const state = get();
        if (!state.roomCode) return false;

        if (state.role === 'master') {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) return false;
          return runMasterMapAction(get, set, {
            kind: 'move_token',
            mapId,
            tokenId,
            x,
            y,
            snapOverride: options?.snapOverride,
          });
        }

        const existingToken = findMapTokenInRoomDoc(state, mapId, tokenId);
        if (!requirePlayerOwnership(state, set, existingToken?.ownerPlayerId)) {
          return false;
        }

        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;

        const currentMapState = normalizeRoomMapState(get().roomDoc?.mapState);
        try {
          const candidate = applyMoveMapToken(
            currentMapState,
            mapId,
            tokenId,
            x,
            y,
            {
              snapOverride: options?.snapOverride,
              actor: { role: 'player', playerId: state.playerId },
            },
          );
          const validated = validateAndApplyPlayerTokenMutation(
            currentMapState,
            candidate,
            mapId,
            tokenId,
            state.playerId,
          );
          if (!validated.ok) {
            set({ errorMessage: validated.reason });
            return false;
          }
          const nextToken = validated.nextState.maps
            .find((m) => m.id === mapId)
            ?.tokens.find((t) => t.id === tokenId);
          if (!nextToken) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return false;
          }
          const res = await submitRoomIntent(state.roomCode, {
            kind: 'map_token_patch',
            playerId: state.playerId,
            payload: {
              mapId,
              tokenId,
              tokenPatch: nextToken,
            },
          });
          if (!res.ok) {
            set({ errorMessage: res.reason ?? 'Impossibile spostare il token.' });
            return false;
          }
          if (get().errorMessage) set({ errorMessage: null });
          return true;
        } catch (err) {
          set({
            errorMessage:
              err instanceof MapAuthorizationError
                ? err.message
                : formatFirestoreError(err),
          });
          return false;
        }
      },

      patchRoomMapToken: async (mapId, tokenId, patch) => {
        const state = get();
        if (!state.roomCode) return false;

        if (state.role === 'master') {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) return false;
          return runMasterMapAction(get, set, {
            kind: 'patch_token',
            mapId,
            tokenId,
            patch,
          });
        }

        const existingToken = findMapTokenInRoomDoc(state, mapId, tokenId);
        if (!requirePlayerOwnership(state, set, existingToken?.ownerPlayerId)) {
          return false;
        }

        const preMapState = normalizeRoomMapState(state.roomDoc?.mapState);
        try {
          const preCandidate = applyPatchMapToken(
            preMapState,
            mapId,
            tokenId,
            patch,
            Date.now(),
            { role: 'player', playerId: state.playerId },
          );
          const preValidated = validateAndApplyPlayerTokenMutation(
            preMapState,
            preCandidate,
            mapId,
            tokenId,
            state.playerId,
          );
          if (!preValidated.ok) {
            set({ errorMessage: preValidated.reason });
            return false;
          }
        } catch (err) {
          set({
            errorMessage:
              err instanceof MapAuthorizationError
                ? err.message
                : formatFirestoreError(err),
          });
          return false;
        }

        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;

        const currentMapState = normalizeRoomMapState(get().roomDoc?.mapState);
        const prevToken = currentMapState.maps
          .find((m) => m.id === mapId)
          ?.tokens.find((t) => t.id === tokenId);
        try {
          const candidate = applyPatchMapToken(
            currentMapState,
            mapId,
            tokenId,
            patch,
            Date.now(),
            { role: 'player', playerId: state.playerId },
          );
          const validated = validateAndApplyPlayerTokenMutation(
            currentMapState,
            candidate,
            mapId,
            tokenId,
            state.playerId,
          );
          if (!validated.ok) {
            set({ errorMessage: validated.reason });
            return false;
          }
          const nextToken = validated.nextState.maps
            .find((m) => m.id === mapId)
            ?.tokens.find((t) => t.id === tokenId);
          if (!nextToken) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return false;
          }
          const tokenPatchPayload: Record<string, unknown> = { ...nextToken };
          if (prevToken) {
            const prevRec = prevToken as unknown as Record<string, unknown>;
            const nextRec = nextToken as unknown as Record<string, unknown>;
            const { policy: tokenPolicy } = await loadCombatValidationHelpers();
            for (const key of tokenPolicy.CLEARABLE_MAP_TOKEN_KEYS) {
              if (prevRec[key] !== undefined && nextRec[key] === undefined) {
                tokenPatchPayload[key] = null;
              }
            }
          }
          const res = await submitRoomIntent(state.roomCode, {
            kind: 'map_token_patch',
            playerId: state.playerId,
            payload: {
              mapId,
              tokenId,
              tokenPatch: tokenPatchPayload,
            },
          });
          if (!res.ok) {
            set({ errorMessage: res.reason ?? 'Impossibile aggiornare il token.' });
            return false;
          }
          if (get().errorMessage) set({ errorMessage: null });
          return true;
        } catch (err) {
          set({
            errorMessage:
              err instanceof MapAuthorizationError
                ? err.message
                : formatFirestoreError(err),
          });
          return false;
        }
      },

      patchRoomMapTokenWithSheet: async (
        mapId,
        tokenId,
        tokenPatch,
        sheetMutation,
      ) => {
        const state = get();
        if (!state.roomCode) {
          return {
            ok: false,
            reason: 'Non connesso a una Stanza Live.',
          };
        }
        if (!requireMasterRole(state, set)) {
          return {
            ok: false,
            reason: MASTER_ONLY_ERROR,
          };
        }
        if (isRestoringRoomSnapshot) {
          return { ok: false };
        }
        const roomCode = state.roomCode;
        const expectedSeq = connectionSeq;
        const expectedEpoch = masterRoomWriteEpoch;

        const isStillValidSession = (): boolean => {
          if (
            isRestoringRoomSnapshot ||
            connectionSeq !== expectedSeq ||
            masterRoomWriteEpoch !== expectedEpoch
          ) {
            return false;
          }
          const latestState = get();
          return (
            latestState.roomCode === roomCode && latestState.role === 'master'
          );
        };

        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) {
          return {
            ok: false,
            reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
          };
        }
        if (!isStillValidSession()) {
          return { ok: false };
        }

        return enqueueMasterRoomWrite(
          async () => {
            if (!isStillValidSession()) return { ok: false };
            const currentState = get();
            try {
              const res = await (await loadRoomMasterService()).patchRoomMapTokenWithSheetTransaction(
                roomCode,
                mapId,
                tokenId,
                tokenPatch,
                sheetMutation,
                { role: 'master', playerId: currentState.playerId },
              );
              if (!isStillValidSession()) return { ok: false };
              if (res.ok) {
                if (get().errorMessage) set({ errorMessage: null });
                return { ok: true };
              }
              const reason =
                res.reason ?? 'Impossibile aggiornare token e scheda collegata.';
              set({ errorMessage: reason });
              return { ok: false, reason };
            } catch (err) {
              if (!isStillValidSession()) return { ok: false };
              const msg =
                err instanceof MapAuthorizationError
                  ? err.message
                  : formatFirestoreError(err);
              set({ errorMessage: msg });
              return { ok: false, reason: msg };
            }
          },
          () => ({ ok: false }),
        );
      },

      upsertRoomMapToken: async (mapId, token) => {
        const state = get();
        if (!state.roomCode) return false;

        if (state.role === 'master') {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) return false;
          return runMasterMapAction(get, set, {
            kind: 'upsert_token',
            mapId,
            token,
          });
        }

        if (
          token.kind === 'npc' ||
          token.kind === 'marker' ||
          token.affiliation === 'enemy' ||
          token.affiliation === 'npc' ||
          token.hiddenFromPlayers
        ) {
          return requireMasterRole(state, set);
        }

        const existingToken = findMapTokenInRoomDoc(state, mapId, token.id);
        if (
          existingToken &&
          !requirePlayerOwnership(state, set, existingToken.ownerPlayerId)
        ) {
          return false;
        }
        if (!requirePlayerOwnership(state, set, token.ownerPlayerId)) {
          return false;
        }

        const preMapState = normalizeRoomMapState(state.roomDoc?.mapState);
        try {
          const preCandidate = applyUpsertMapToken(
            preMapState,
            mapId,
            token,
            Date.now(),
            { role: 'player', playerId: state.playerId },
          );
          const preValidated = validateAndApplyPlayerTokenMutation(
            preMapState,
            preCandidate,
            mapId,
            token.id,
            state.playerId,
          );
          if (!preValidated.ok) {
            set({ errorMessage: preValidated.reason });
            return false;
          }
        } catch (err) {
          set({
            errorMessage:
              err instanceof MapAuthorizationError
                ? err.message
                : formatFirestoreError(err),
          });
          return false;
        }

        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;

        const currentMapState = normalizeRoomMapState(get().roomDoc?.mapState);
        try {
          const candidate = applyUpsertMapToken(
            currentMapState,
            mapId,
            token,
            Date.now(),
            { role: 'player', playerId: state.playerId },
          );
          const validated = validateAndApplyPlayerTokenMutation(
            currentMapState,
            candidate,
            mapId,
            token.id,
            state.playerId,
          );
          if (!validated.ok) {
            set({ errorMessage: validated.reason });
            return false;
          }
          const nextToken = validated.nextState.maps
            .find((m) => m.id === mapId)
            ?.tokens.find((t) => t.id === token.id);
          if (!nextToken) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return false;
          }
          const res = await submitRoomIntent(state.roomCode, {
            kind: 'map_token_upsert',
            playerId: state.playerId,
            payload: {
              mapId,
              token: nextToken,
            },
          });
          if (!res.ok) {
            set({
              errorMessage:
                res.reason ?? 'Impossibile salvare il token sulla mappa.',
            });
            return false;
          }
          if (get().errorMessage) set({ errorMessage: null });
          return true;
        } catch (err) {
          set({
            errorMessage:
              err instanceof MapAuthorizationError
                ? err.message
                : formatFirestoreError(err),
          });
          return false;
        }
      },

      upsertRoomMapTokensBatch: async (mapId, tokens) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        if (tokens.length === 0) return true;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapMutation(get, set, (prev, now, actor) =>
          applyUpsertMapTokensBatch(prev, mapId, tokens, now, actor),
        );
      },

      removeRoomMapToken: async (mapId, tokenId) => {
        const state = get();
        if (!state.roomCode) return false;

        if (state.role === 'master') {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) return false;
          return runMasterMapAction(get, set, {
            kind: 'remove_token',
            mapId,
            tokenId,
          });
        }

        const existingToken = findMapTokenInRoomDoc(state, mapId, tokenId);
        if (!requirePlayerOwnership(state, set, existingToken?.ownerPlayerId)) {
          return false;
        }

        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;

        try {
          const res = await submitRoomIntent(state.roomCode, {
            kind: 'map_token_remove',
            playerId: state.playerId,
            payload: {
              mapId,
              tokenId,
            },
          });
          if (!res.ok) {
            set({ errorMessage: res.reason ?? 'Impossibile rimuovere il token.' });
            return false;
          }
          if (get().errorMessage) set({ errorMessage: null });
          return true;
        } catch (err) {
          set({
            errorMessage:
              err instanceof MapAuthorizationError
                ? err.message
                : formatFirestoreError(err),
          });
          return false;
        }
      },

      clearRoomMapTokens: async (mapId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        return runMasterMapMutation(get, set, (prev, now, actor) =>
          applyClearMapTokens(prev, mapId, now, actor),
        );
      },

      sendRoomMapPing: async (mapId, x, y, senderName, color = '#D99B26') => {
        const state = get();
        if (!state.roomCode) return false;

        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;

        if (state.role === 'master') {
          return runMasterMapAction(get, set, {
            kind: 'ping',
            mapId,
            x,
            y,
            senderName,
            color,
          });
        }

        const currentMapState = normalizeRoomMapState(get().roomDoc?.mapState);
        try {
          const candidate = applyMapPing(
            currentMapState,
            mapId,
            x,
            y,
            senderName,
            color,
          );
          const guarded = applyGuardedPlayerPingMutation(
            currentMapState,
            candidate,
          );
          const res = await submitRoomIntent(state.roomCode, {
            kind: 'map_ping',
            playerId: state.playerId,
            payload: { ping: guarded.ping ?? null },
          });
          if (!res.ok) {
            set({ errorMessage: res.reason ?? 'Impossibile inviare il ping.' });
            return false;
          }
          if (get().errorMessage) set({ errorMessage: null });
          return true;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return false;
        }
      },

      setRoomActiveContest: async (contest) => {
        const state = get();
        if (!state.roomCode) {
          return {
            ok: false,
            contest: null,
            errorIt: 'Nessuna stanza Live attiva.',
          };
        }
        if (!requireMasterRole(state, set)) {
          return { ok: false, contest: null, errorIt: MASTER_ONLY_ERROR };
        }
        try {
          const res = await (await loadRoomMasterService()).setRoomActiveContestTransaction(
            state.roomCode,
            contest,
          );
          if (!res.ok) {
            const msg = res.errorIt ?? 'Impossibile aggiornare la Gara.';
            set({ errorMessage: msg });
            return { ok: false, contest: res.activeContest, errorIt: msg };
          }
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return { ok: true, contest: res.activeContest };
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, contest: null, errorIt: msg };
        }
      },

      rollRoomContestIntro: async (participantId, bonusDice, advancePhaseWhenAllDone) => {
        const state = get();
        if (!state.roomCode) {
          return {
            ok: false,
            contest: null,
            errorIt: 'Nessuna stanza Live attiva.',
          };
        }
        if (state.role !== 'master') {
          const target = state.roomDoc?.activeContest?.participants?.find(
            (p) => p.id === participantId,
          );
          if (!target || target.ownerPlayerId !== state.playerId) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return { ok: false, contest: null, errorIt: OWNERSHIP_ONLY_ERROR };
          }
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'contest_intro',
              playerId: state.playerId,
              payload: {
                participantId,
                bonusDice,
                advancePhaseWhenAllDone,
              },
            });
            if (!res.ok) {
              const msg = res.reason ?? 'Errore nel tiro di Introduzione.';
              set({ errorMessage: msg });
              return { ok: false, contest: state.roomDoc?.activeContest ?? null, errorIt: msg };
            }
            if (get().errorMessage) set({ errorMessage: null });
            return { ok: true, contest: state.roomDoc?.activeContest ?? null };
          } catch (err) {
            const msg = formatFirestoreError(err);
            set({ errorMessage: msg });
            return { ok: false, contest: null, errorIt: msg };
          }
        }
        try {
          const res = await (await loadRoomMasterService()).rollRoomContestIntroTransaction(
            state.roomCode,
            participantId,
            {
              bonusDice,
              advancePhaseWhenAllDone,
            },
          );
          if (!res.ok) {
            const msg = res.errorIt ?? 'Errore nel tiro di Introduzione.';
            set({ errorMessage: msg });
            return { ok: false, contest: res.activeContest, errorIt: msg };
          }
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return { ok: true, contest: res.activeContest };
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, contest: null, errorIt: msg };
        }
      },

      rollRoomContestAppeal: async (input) => {
        const state = get();
        if (!state.roomCode) {
          return {
            ok: false,
            contest: null,
            errorIt: 'Nessuna stanza Live attiva.',
          };
        }
        if (state.role !== 'master') {
          const target = state.roomDoc?.activeContest?.participants?.find(
            (p) => p.id === input.participantId,
          );
          if (!target || target.ownerPlayerId !== state.playerId) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return { ok: false, contest: null, errorIt: OWNERSHIP_ONLY_ERROR };
          }
          try {
            const res = await submitRoomIntent(state.roomCode, {
              kind: 'contest_appeal',
              playerId: state.playerId,
              payload: { input },
            });
            if (!res.ok) {
              const msg = res.reason ?? 'Errore durante l’esibizione.';
              set({ errorMessage: msg });
              return { ok: false, contest: state.roomDoc?.activeContest ?? null, errorIt: msg };
            }
            if (get().errorMessage) set({ errorMessage: null });
            return { ok: true, contest: state.roomDoc?.activeContest ?? null };
          } catch (err) {
            const msg = formatFirestoreError(err);
            set({ errorMessage: msg });
            return { ok: false, contest: null, errorIt: msg };
          }
        }
        try {
          const res = await (await loadRoomMasterService()).rollRoomContestAppealTransaction(
            state.roomCode,
            input,
          );
          if (!res.ok) {
            const msg = res.errorIt ?? 'Errore durante l’esibizione.';
            set({ errorMessage: msg });
            return { ok: false, contest: res.activeContest, errorIt: msg };
          }
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return { ok: true, contest: res.activeContest };
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, contest: null, errorIt: msg };
        }
      },

      awardRoomContestRibbon: async (targetPlayerId) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, errorIt: 'Nessuna stanza Live attiva.' };
        }
        if (!requireMasterRole(state, set)) {
          return { ok: false, errorIt: MASTER_ONLY_ERROR };
        }
        if (!targetPlayerId || targetPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              errorIt: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        const patchId = generatePatchId();
        try {
          const res = await (await loadRoomMasterService()).awardRoomContestRibbonTransaction(
            state.roomCode,
            targetPlayerId,
            patchId,
          );
          if (!res.ok) {
            const msg =
              res.errorIt ?? 'Impossibile consegnare il Fiocco al momento.';
            set({ errorMessage: msg });
            return { ok: false, errorIt: msg };
          }
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
          return { ok: true, ribbonName: res.ribbonName };
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, errorIt: msg };
        }
      },

      exportCurrentRoomSnapshotJson: () => {
        const state = get();
        if (!state.roomDoc) return null;
        if (!requireMasterRole(state, set)) return null;
        const mergedAssets = new Map<string, string>(mapAssetCache);
        for (const [assetId, dataUrl] of Object.entries(
          state.mapAssetUrlsById ?? {},
        )) {
          if (!mergedAssets.has(assetId)) {
            mergedAssets.set(assetId, dataUrl);
          }
        }
        return exportLiveRoomSnapshotJson(
          state.roomDoc,
          undefined,
          mergedAssets,
        );
      },

      exportRoomSnapshot: async () => {
        const state = get();
        if (!state.roomDoc) return null;
        if (!requireMasterRole(state, set)) return null;

        const expectedRoomCode = state.roomCode;
        const expectedSeq = connectionSeq;

        const referencedAssetIds: string[] = [];
        const seenAssetIds = new Set<string>();
        const initialMaps = state.roomDoc.mapState?.maps ?? [];
        for (const scene of initialMaps) {
          if (
            scene.backgroundKind !== 'image' ||
            scene.imageUrl ||
            !scene.imageAssetId
          ) {
            continue;
          }
          const trimmedId = scene.imageAssetId.trim();
          if (!trimmedId || seenAssetIds.has(trimmedId)) continue;
          seenAssetIds.add(trimmedId);
          referencedAssetIds.push(trimmedId);
        }

        const uncachedAssetIds = referencedAssetIds.filter((assetId) => {
          const cached = mapAssetCache.get(assetId);
          if (typeof cached === 'string' && /^data:image\//i.test(cached)) {
            return false;
          }
          const storeUrl = Object.prototype.hasOwnProperty.call(
            state.mapAssetUrlsById ?? {},
            assetId,
          )
            ? state.mapAssetUrlsById[assetId]
            : undefined;
          return !(
            typeof storeUrl === 'string' && /^data:image\//i.test(storeUrl)
          );
        });

        const fetchedById = new Map<string, string>();
        if (uncachedAssetIds.length > 0) {
          const settled = await Promise.allSettled(
            uncachedAssetIds.map(async (assetId) => ({
              assetId,
              dataUrl: await loadRoomMapAsset(get, set, assetId),
            })),
          );
          for (const item of settled) {
            if (
              item.status === 'fulfilled' &&
              item.value.dataUrl &&
              /^data:image\//i.test(item.value.dataUrl)
            ) {
              fetchedById.set(item.value.assetId, item.value.dataUrl);
            }
          }
        }

        const latestState = get();
        if (
          !latestState.roomDoc ||
          connectionSeq !== expectedSeq ||
          latestState.roomCode !== expectedRoomCode
        ) {
          return null;
        }
        if (!requireMasterRole(latestState, set)) return null;

        const mergedAssets = new Map<string, string>(mapAssetCache);
        for (const [assetId, dataUrl] of Object.entries(
          latestState.mapAssetUrlsById ?? {},
        )) {
          if (!mergedAssets.has(assetId)) {
            mergedAssets.set(assetId, dataUrl);
          }
        }
        for (const [assetId, dataUrl] of fetchedById) {
          if (!mergedAssets.has(assetId)) {
            mergedAssets.set(assetId, dataUrl);
          }
        }

        const missingAssetIds: string[] = [];
        const seenMissing = new Set<string>();
        const latestMaps = latestState.roomDoc.mapState?.maps ?? [];
        for (const scene of latestMaps) {
          if (
            scene.backgroundKind !== 'image' ||
            scene.imageUrl ||
            !scene.imageAssetId
          ) {
            continue;
          }
          const rawId = scene.imageAssetId;
          const trimmedId = rawId.trim();
          if (!trimmedId || seenMissing.has(trimmedId)) continue;
          const cachedUrl = mergedAssets.get(rawId) ?? mergedAssets.get(trimmedId);
          if (
            typeof cachedUrl !== 'string' ||
            !/^data:image\//i.test(cachedUrl)
          ) {
            seenMissing.add(trimmedId);
            missingAssetIds.push(trimmedId);
          }
        }

        const json = exportLiveRoomSnapshotJson(
          latestState.roomDoc,
          undefined,
          mergedAssets,
        );
        return { json, missingAssetIds };
      },

      restoreRoomFromSnapshot: async (rawJson) => {
        const state = get();
        if (!state.roomCode) {
          return {
            ok: false,
            error: 'Nessuna stanza Live attiva.',
            playersRestoredCount: 0,
          };
        }
        if (!requireMasterRole(state, set)) {
          return {
            ok: false,
            error: MASTER_ONLY_ERROR,
            playersRestoredCount: 0,
          };
        }
        const sceneHelpers =
          loadedRoomSceneHelpers ?? (await loadRoomSceneHelpers());
        const parsed = sceneHelpers.parseLiveRoomSnapshotJson(rawJson);
        if (!parsed.ok) {
          return { ok: false, error: parsed.error, playersRestoredCount: 0 };
        }
        if (isRestoringRoomSnapshot) {
          return {
            ok: false,
            error: 'Ripristino snapshot già in corso.',
            playersRestoredCount: 0,
          };
        }
        const expectedConnectionSeq = connectionSeq;
        const preRestoreFallbackIntents = Array.from(
          latestPendingIntentsById.values(),
        );
        clearRestoreIntentTrackingState();
        for (const intentId of latestPendingIntentsById.keys()) {
          preRestoreObservedIntentIds.add(intentId);
        }
        for (const intentId of queuedPendingIntents.keys()) {
          preRestoreObservedIntentIds.add(intentId);
        }
        for (const intentId of processingIntentIds) {
          preRestoreObservedIntentIds.add(intentId);
        }
        isRestoringRoomSnapshot = true;
        try {
          activeIntentDrainToken = null;
          clearPendingIntentQueueState();
          clearPendingMasterRoomWriteQueue();
          cancelPendingLocalSync({ clearDirty: true });
          while (
            activeLocalSyncFlushPromise ||
            activeIntentDrainPromise ||
            activeMasterRoomWritePromise
          ) {
            if (activeLocalSyncFlushPromise) {
              try {
                await activeLocalSyncFlushPromise;
              } catch {
                // Ignora errori di un flush in corso: il restore sovrascriverà lo stato della stanza.
              }
            }
            if (activeIntentDrainPromise) {
              try {
                await activeIntentDrainPromise;
              } catch {
                // Ignora errori di un intent drain in corso: il restore sovrascriverà lo stato della stanza.
              }
            }
            if (activeMasterRoomWritePromise) {
              try {
                await activeMasterRoomWritePromise;
              } catch {
                // Ignora errori di una scrittura mappa in corso: il restore sovrascriverà lo stato della stanza.
              }
            }
          }
          activeIntentDrainToken = null;
          clearPendingIntentQueueState();
          clearPendingMasterRoomWriteQueue();
          cancelPendingLocalSync({ clearDirty: true });
          pendingPatchFieldsById.clear();
          lastSentSelfSnapshot = null;
          const latestState = get();
          if (!latestState.roomCode || latestState.roomCode !== state.roomCode) {
            return {
              ok: false,
              error: 'Nessuna stanza Live attiva.',
              playersRestoredCount: 0,
            };
          }
          try {
            let uploadedAssets: RoomMapAssetDocument[] = [];
            const res = await (await loadRoomMasterService()).restoreRoomFromSnapshotTransaction(
              state.roomCode,
              parsed.snapshot,
              {
                onAssetsUploaded: (assets) => {
                  uploadedAssets = assets;
                },
                onTransactionCommitted: (deletedIntentIds) => {
                  restoreTransactionCommitted = true;
                  for (const id of deletedIntentIds) {
                    restoreDeletedIntentIds.add(id);
                    preRestoreObservedIntentIds.add(id);
                    discardedPreRestoreIntentIds.add(id);
                  }
                },
              },
            );
            if (res.ok) {
              if (res.committed) {
                restoreTransactionCommitted = true;
                for (const id of res.deletedIntentIds) {
                  restoreDeletedIntentIds.add(id);
                  preRestoreObservedIntentIds.add(id);
                }
              }
              clearMapAssetCache(set, true);
              if (uploadedAssets.length > 0) {
                for (const asset of uploadedAssets) {
                  if (asset.assetId && asset.dataUrl) {
                    mapAssetCache.set(asset.assetId, asset.dataUrl);
                  }
                }
                syncMapAssetCacheToStore(set);
              }
              if (get().errorMessage) {
                set({ errorMessage: null });
              }
            }
            return res;
          } catch (err) {
            const msg = formatFirestoreError(err);
            set({ errorMessage: msg });
            return { ok: false, error: msg, playersRestoredCount: 0 };
          }
        } finally {
          const bufferedSnapshot = bufferedRestorePendingIntents;
          const observedPreRestoreIds = new Set(preRestoreObservedIntentIds);
          const deletedByTxIds = new Set(restoreDeletedIntentIds);
          const didCommit = restoreTransactionCommitted;
          clearRestoreIntentTrackingState();
          isRestoringRoomSnapshot = false;
          if (didCommit) {
            for (const id of observedPreRestoreIds) {
              discardedPreRestoreIntentIds.add(id);
            }
          }
          const isStillActiveMasterSession = () =>
            expectedConnectionSeq === connectionSeq &&
            !isRestoringRoomSnapshot &&
            get().roomCode === state.roomCode &&
            get().role === 'master' &&
            unsubscribeIntents !== null;

          if (isStillActiveMasterSession()) {
            let intentsToReconcile: RoomIntentDocument[] | null = bufferedSnapshot;
            if (intentsToReconcile === null) {
              const snapshotSeqBeforeFallback = intentSnapshotSeq;
              const fetched = await (await loadRoomMasterService()).fetchPendingRoomIntents(state.roomCode);
              if (
                !isStillActiveMasterSession() ||
                intentSnapshotSeq !== snapshotSeqBeforeFallback
              ) {
                intentsToReconcile = null;
              } else if (fetched !== null) {
                intentsToReconcile = fetched;
              } else if (!didCommit) {
                intentsToReconcile = preRestoreFallbackIntents;
              }
            }

            if (intentsToReconcile !== null && isStillActiveMasterSession()) {
              if (didCommit) {
                const survivingStaleIds: string[] = [];
                for (const intent of intentsToReconcile) {
                  if (
                    observedPreRestoreIds.has(intent.id) &&
                    !deletedByTxIds.has(intent.id)
                  ) {
                    survivingStaleIds.push(intent.id);
                  }
                }
                const snapshotSeqBeforeCleanup = intentSnapshotSeq;
                if (survivingStaleIds.length > 0) {
                  const { deleteRoomIntentDocsInBatches: cleanupIntentDocsInBatches } =
                    await loadRoomMasterService();
                  await cleanupIntentDocsInBatches(
                    state.roomCode!,
                    survivingStaleIds,
                  );
                }
                if (
                  isStillActiveMasterSession() &&
                  intentSnapshotSeq === snapshotSeqBeforeCleanup
                ) {
                  reconcilePendingIntentsSnapshot(intentsToReconcile, {
                    excludeIds: observedPreRestoreIds,
                  });
                }
              } else {
                reconcilePendingIntentsSnapshot(intentsToReconcile);
              }
            }
          }
        }
      },

      giftRoomPokemonToPlayer: async (targetPlayerId, pokemon, sourceLabel) => {
        const state = get();
        if (!state.roomCode) {
          return {
            ok: false,
            reason: 'Non connesso a una Stanza Live.',
          };
        }
        if (!requireMasterRole(state, set)) {
          return {
            ok: false,
            reason: MASTER_ONLY_ERROR,
          };
        }
        if (targetPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        try {
          const res = await (await loadRoomMasterService()).giftRoomPokemonToPlayerTransaction(
            state.roomCode,
            targetPlayerId,
            pokemon,
            { sourceLabel },
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      masterUpdateRoomPlayerPokemon: async (
        targetPlayerId,
        pokemonId,
        patch,
        location,
      ) => {
        const state = get();
        if (!state.roomCode) {
          return {
            ok: false,
            reason: 'Non connesso a una Stanza Live.',
          };
        }
        if (!requireMasterRole(state, set)) {
          return {
            ok: false,
            reason: MASTER_ONLY_ERROR,
          };
        }
        if (targetPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        try {
          const res = await (await loadRoomMasterService()).masterUpdateRoomPlayerPokemonTransaction(
            state.roomCode,
            targetPlayerId,
            pokemonId,
            patch,
            location,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      masterMoveRoomPlayerPokemon: async (
        targetPlayerId,
        pokemonId,
        direction,
        options,
      ) => {
        const state = get();
        if (!state.roomCode) {
          return {
            ok: false,
            reason: 'Non connesso a una Stanza Live.',
          };
        }
        if (!requireMasterRole(state, set)) {
          return {
            ok: false,
            reason: MASTER_ONLY_ERROR,
          };
        }
        if (targetPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        try {
          const res = await (await loadRoomMasterService()).masterMoveRoomPlayerPokemonTransaction(
            state.roomCode,
            targetPlayerId,
            pokemonId,
            direction,
            options,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      masterUpdateRoomPlayerTrainer: async (targetPlayerId, trainerPatch) => {
        const state = get();
        if (!state.roomCode) {
          return {
            ok: false,
            reason: 'Non connesso a una Stanza Live.',
          };
        }
        if (!requireMasterRole(state, set)) {
          return {
            ok: false,
            reason: MASTER_ONLY_ERROR,
          };
        }
        if (targetPlayerId === state.playerId) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) {
            return {
              ok: false,
              reason: flushRes.errorMessage ?? LOCAL_SYNC_FLUSH_ERROR,
            };
          }
        }
        try {
          const res = await (await loadRoomMasterService()).masterUpdateRoomPlayerTrainerTransaction(
            state.roomCode,
            targetPlayerId,
            trainerPatch,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },

      releasePlayerSeat: async (targetPlayerId) => {
        const state = get();
        if (!state.roomCode) {
          return {
            ok: false,
            reason: 'Non connesso a una Stanza Live.',
          };
        }
        if (!requireMasterRole(state, set)) {
          return {
            ok: false,
            reason: MASTER_ONLY_ERROR,
          };
        }
        try {
          const res = await (await loadRoomMasterService()).releaseRoomPlayerSeatTransaction(
            state.roomCode,
            targetPlayerId,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          } else if (!res.ok && res.reason) {
            set({ errorMessage: res.reason });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, reason: msg };
        }
      },
  };
}
