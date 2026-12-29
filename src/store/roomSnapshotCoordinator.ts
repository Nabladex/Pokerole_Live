import type { RoomMapSecretsDocument, RoomMapState } from '../types';
import { mergeMapStateWithSecrets } from '../services/roomHelpers/map';
import type {
  RoomConnectionStatus,
  RoomDocument,
  RoomPlayerEntry,
  RoomRole,
} from '../services/roomHelpers/shared';
import {
  deriveAuthoritativeRoomRole,
  type RoomPlayersSnapshotEvent,
  type RoomSnapshotEvent,
} from '../services/roomClientService';

export type RoomSnapshotTrigger = 'root' | 'players';

export type RemoteSelfSource = 'root' | 'players' | null;

export type SelfSyncAction =
  | 'hydrate'
  | 'apply_patch'
  | 'preserve'
  | 'clear_hydration'
  | 'noop';

export interface RoomSnapshotCoordinatorState {
  rawRootEvent: RoomSnapshotEvent | null;
  rawPlayersEvent: RoomPlayersSnapshotEvent | null;
  hasServerRootSnapshot: boolean;
  hasServerPlayersSnapshot: boolean;
  lastTrigger: RoomSnapshotTrigger | null;
}

export interface ReconcileRoomSnapshotsInput {
  coordinator: RoomSnapshotCoordinatorState;
  playerId: string;
  isOnline: boolean;
  hasHydratedRemoteSelf: boolean;
  latestMasterMapSecrets: RoomMapSecretsDocument | null;
  hasActiveLocalSyncRetry?: boolean;
  hasActiveLocalSyncError?: boolean;
}

export interface ReconcileApplySnapshotResult {
  kind: 'apply_snapshot';
  rawRootDoc: RoomDocument;
  remoteDoc: RoomDocument;
  authoritativeRole: RoomRole;
  remoteSelf: RoomPlayerEntry | undefined;
  remoteSelfSource: RemoteSelfSource;
  selfSyncAction: SelfSyncAction;
  nextHasHydratedRemoteSelf: boolean;
  isFromCache: boolean;
  nextStatus: RoomConnectionStatus;
  trigger: RoomSnapshotTrigger;
  triggerMetadata: {
    fromCache: boolean;
    hasPendingWrites: boolean;
  };
  selfEventMetadata: {
    fromCache: boolean;
    hasPendingWrites: boolean;
  };
  shouldCancelReconnectRetry: boolean;
  shouldClearErrorMessage: boolean;
  shouldClearPendingPatches: boolean;
  shouldFlushPendingLocalSync: boolean;
  hasReceivedSubcollectionPlayers: boolean;
  shouldMigrateLegacyPlayers: boolean;
  legacyMigrationRootPlayers: Record<string, RoomPlayerEntry>;
  existingSubcollectionPlayerIds: string[];
}

export type ReconcileRoomSnapshotsResult =
  | { kind: 'wait_for_root' }
  | { kind: 'room_missing_cached' }
  | { kind: 'room_deleted' }
  | { kind: 'player_removed' }
  | ReconcileApplySnapshotResult;

let lastMergedPublicMapState: RoomMapState | undefined;
let lastMergedMasterMapSecrets: RoomMapSecretsDocument | null | undefined;
let lastMergedMapStateResult: RoomMapState | undefined;

export function resetMasterMapMergeCache(): void {
  lastMergedPublicMapState = undefined;
  lastMergedMasterMapSecrets = undefined;
  lastMergedMapStateResult = undefined;
}

export function mergeMasterMapStateMemoized(
  publicState: RoomMapState,
  secrets: RoomMapSecretsDocument | null | undefined,
): RoomMapState {
  const normalizedSecrets = secrets ?? null;
  if (
    lastMergedMapStateResult !== undefined &&
    Object.is(publicState, lastMergedPublicMapState) &&
    Object.is(normalizedSecrets, lastMergedMasterMapSecrets)
  ) {
    return lastMergedMapStateResult;
  }
  const merged = mergeMapStateWithSecrets(publicState, normalizedSecrets, {
    alreadyNormalized: true,
  });
  lastMergedPublicMapState = publicState;
  lastMergedMasterMapSecrets = normalizedSecrets;
  lastMergedMapStateResult = merged;
  return merged;
}

export function createInitialRoomSnapshotCoordinatorState(): RoomSnapshotCoordinatorState {
  return {
    rawRootEvent: null,
    rawPlayersEvent: null,
    hasServerRootSnapshot: false,
    hasServerPlayersSnapshot: false,
    lastTrigger: null,
  };
}

export function mergePlayerMaps(
  rootPlayers: Record<string, RoomPlayerEntry> | undefined,
  subPlayers: Record<string, RoomPlayerEntry> | undefined,
): Record<string, RoomPlayerEntry> {
  const merged: Record<string, RoomPlayerEntry> = { ...(rootPlayers ?? {}) };
  if (!subPlayers) return merged;
  for (const [pid, subEntry] of Object.entries(subPlayers)) {
    merged[pid] = subEntry;
  }
  return merged;
}

export function applyRootSnapshotToCoordinator(
  state: RoomSnapshotCoordinatorState,
  event: RoomSnapshotEvent,
): RoomSnapshotCoordinatorState {
  const isExistingServerRoot = Boolean(
    event.exists && event.data && !event.fromCache,
  );
  return {
    ...state,
    rawRootEvent: event,
    hasServerRootSnapshot: state.hasServerRootSnapshot || isExistingServerRoot,
    lastTrigger: 'root',
  };
}

export function applyPlayersSnapshotToCoordinator(
  state: RoomSnapshotCoordinatorState,
  event: RoomPlayersSnapshotEvent,
): RoomSnapshotCoordinatorState {
  return {
    ...state,
    rawPlayersEvent: event,
    hasServerPlayersSnapshot:
      state.hasServerPlayersSnapshot || !event.fromCache,
    lastTrigger: 'players',
  };
}

function resolveRemoteSelfSource(
  playerId: string,
  rootPlayers: Record<string, RoomPlayerEntry> | undefined,
  subPlayers: Record<string, RoomPlayerEntry> | undefined,
  remoteSelf: RoomPlayerEntry | undefined,
): RemoteSelfSource {
  if (!remoteSelf) return null;
  if (subPlayers && subPlayers[playerId] === remoteSelf) {
    return 'players';
  }
  if (rootPlayers && rootPlayers[playerId] === remoteSelf) {
    return 'root';
  }
  return null;
}

export function reconcileRoomSnapshots(
  input: ReconcileRoomSnapshotsInput,
): ReconcileRoomSnapshotsResult {
  const {
    coordinator,
    playerId,
    isOnline,
    hasHydratedRemoteSelf,
    latestMasterMapSecrets,
    hasActiveLocalSyncRetry = false,
    hasActiveLocalSyncError = false,
  } = input;

  const { rawRootEvent, rawPlayersEvent } = coordinator;
  if (!rawRootEvent) {
    return { kind: 'wait_for_root' };
  }

  if (!rawRootEvent.exists || !rawRootEvent.data) {
    if (rawRootEvent.fromCache || !isOnline) {
      return { kind: 'room_missing_cached' };
    }
    return { kind: 'room_deleted' };
  }

  const rawRootDoc = rawRootEvent.data;
  const rawRootPlayers = rawRootDoc.players ?? {};
  const subcollectionPlayers = rawPlayersEvent?.players;
  const mergedPlayers = mergePlayerMaps(rawRootPlayers, subcollectionPlayers);

  const baseRemoteDoc: RoomDocument = {
    ...rawRootDoc,
    players: mergedPlayers,
  };

  const authoritativeRole: RoomRole = deriveAuthoritativeRoomRole(
    baseRemoteDoc,
    playerId,
  );

  const effectiveMapState =
    authoritativeRole === 'master' && rawRootDoc.mapState !== undefined
      ? mergeMasterMapStateMemoized(rawRootDoc.mapState, latestMasterMapSecrets)
      : rawRootDoc.mapState;

  const remoteDoc: RoomDocument = {
    ...baseRemoteDoc,
    ...(effectiveMapState !== undefined ? { mapState: effectiveMapState } : {}),
  };

  const remoteSelf = remoteDoc.players?.[playerId];
  const remoteSelfSource = resolveRemoteSelfSource(
    playerId,
    rawRootPlayers,
    subcollectionPlayers,
    remoteSelf,
  );

  const areBothListenersServerReady = Boolean(
    coordinator.hasServerRootSnapshot &&
      coordinator.hasServerPlayersSnapshot &&
      !rawRootEvent.fromCache &&
      rawPlayersEvent !== null &&
      !rawPlayersEvent.fromCache,
  );

  if (
    !remoteSelf &&
    playerId !== remoteDoc.hostId &&
    isOnline &&
    areBothListenersServerReady
  ) {
    return { kind: 'player_removed' };
  }

  const trigger: RoomSnapshotTrigger = coordinator.lastTrigger ?? 'root';
  const triggerMetadata =
    trigger === 'players' && rawPlayersEvent
      ? {
          fromCache: rawPlayersEvent.fromCache,
          hasPendingWrites: rawPlayersEvent.hasPendingWrites,
        }
      : {
          fromCache: rawRootEvent.fromCache,
          hasPendingWrites: rawRootEvent.hasPendingWrites,
        };

  const selfEventMetadata =
    remoteSelfSource === 'players' && rawPlayersEvent
      ? {
          fromCache: rawPlayersEvent.fromCache,
          hasPendingWrites: rawPlayersEvent.hasPendingWrites,
        }
      : {
          fromCache: rawRootEvent.fromCache,
          hasPendingWrites: rawRootEvent.hasPendingWrites,
        };

  let selfSyncAction: SelfSyncAction;
  let nextHasHydratedRemoteSelf = hasHydratedRemoteSelf;

  if (!remoteSelf) {
    if (areBothListenersServerReady && isOnline) {
      selfSyncAction = 'clear_hydration';
      nextHasHydratedRemoteSelf = false;
    } else {
      selfSyncAction = 'preserve';
      nextHasHydratedRemoteSelf = hasHydratedRemoteSelf;
    }
  } else if (!hasHydratedRemoteSelf) {
    selfSyncAction = 'hydrate';
    nextHasHydratedRemoteSelf = true;
  } else if (remoteSelf.lastPatchId) {
    selfSyncAction = 'apply_patch';
    nextHasHydratedRemoteSelf = true;
  } else {
    selfSyncAction = 'noop';
    nextHasHydratedRemoteSelf = true;
  }

  const isLocalSyncRetryActive = Boolean(hasActiveLocalSyncRetry);
  const isLocalSyncErrorActive = Boolean(hasActiveLocalSyncError);

  const nextStatus: RoomConnectionStatus =
    !isOnline || rawRootEvent.fromCache || isLocalSyncRetryActive
      ? 'reconnecting'
      : 'connected';

  const shouldClearErrorMessage = Boolean(
    !triggerMetadata.fromCache &&
      !isLocalSyncErrorActive &&
      !isLocalSyncRetryActive,
  );

  const shouldClearPendingPatches = Boolean(
    remoteSelf &&
      remoteSelfSource === trigger &&
      !selfEventMetadata.hasPendingWrites &&
      !selfEventMetadata.fromCache,
  );

  const shouldFlushPendingLocalSync = Boolean(
    !triggerMetadata.fromCache &&
      isOnline &&
      nextHasHydratedRemoteSelf &&
      remoteSelf &&
      !isLocalSyncRetryActive,
  );

  const hasReceivedSubcollectionPlayers = Boolean(
    coordinator.rawPlayersEvent !== null &&
      coordinator.hasServerPlayersSnapshot,
  );

  const shouldMigrateLegacyPlayers = Boolean(
    authoritativeRole === 'master' &&
      areBothListenersServerReady &&
      rawPlayersEvent !== null,
  );

  return {
    kind: 'apply_snapshot',
    rawRootDoc,
    remoteDoc,
    authoritativeRole,
    remoteSelf,
    remoteSelfSource,
    selfSyncAction,
    nextHasHydratedRemoteSelf,
    isFromCache: rawRootEvent.fromCache,
    nextStatus,
    trigger,
    triggerMetadata,
    selfEventMetadata,
    shouldCancelReconnectRetry: !triggerMetadata.fromCache,
    shouldClearErrorMessage,
    shouldClearPendingPatches,
    shouldFlushPendingLocalSync,
    hasReceivedSubcollectionPlayers,
    shouldMigrateLegacyPlayers,
    legacyMigrationRootPlayers: rawRootPlayers,
    existingSubcollectionPlayerIds: rawPlayersEvent
      ? Object.keys(rawPlayersEvent.players)
      : [],
  };
}
