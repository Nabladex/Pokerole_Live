import { describe, expect, it, vi } from 'vitest';
import type { RoomMapSecretsDocument } from '../types';
import {
  createDefaultRoomMapState,
  mergeMapStateWithSecrets,
  normalizeRoomMapState,
} from '../services/roomHelpers/map';
import type { RoomDocument, RoomPlayerEntry } from '../services/roomHelpers';
import {
  buildFreshRoomDocument,
  type RoomPlayersSnapshotEvent,
  type RoomSnapshotEvent,
} from '../services/roomService';
import {
  applyPlayersSnapshotToCoordinator,
  applyRootSnapshotToCoordinator,
  createInitialRoomSnapshotCoordinatorState,
  mergePlayerMaps,
  reconcileRoomSnapshots,
  resetMasterMapMergeCache,
} from './roomSnapshotCoordinator';

vi.mock('../services/roomHelpers/map', { spy: true });

function makePlayerEntry(
  playerId: string,
  overrides: Partial<RoomPlayerEntry> = {},
): RoomPlayerEntry {
  const base = buildFreshRoomDocument({
    roomCode: 'TEST-1001',
    hostId: 'host-1',
    masterUid: 'host-uid',
    trainerName: 'Master',
    trainerRank: 'starter',
    defenseMode: 'videogame',
    patchId: 'patch-host',
    now: 1000,
  }).players['host-1'];

  return {
    ...base,
    playerId,
    role: playerId === 'host-1' ? 'master' : 'player',
    trainerName: playerId === 'host-1' ? 'Master' : `Trainer ${playerId}`,
    updatedAt: 1000,
    lastPatchId: `patch-${playerId}`,
    ...overrides,
  };
}

function makeBaseRoomDoc(
  rootPlayers?: Record<string, RoomPlayerEntry>,
): RoomDocument {
  const doc = buildFreshRoomDocument({
    roomCode: 'TEST-1001',
    hostId: 'host-1',
    masterUid: 'host-uid',
    trainerName: 'Master',
    trainerRank: 'starter',
    defenseMode: 'videogame',
    patchId: 'patch-host',
    now: 1000,
  });
  if (rootPlayers) {
    doc.players = rootPlayers;
  }
  return doc;
}

function makeRootEvent(
  data: RoomDocument | null,
  options: { exists?: boolean; fromCache?: boolean; hasPendingWrites?: boolean } = {},
): RoomSnapshotEvent {
  return {
    exists: options.exists ?? data !== null,
    data,
    fromCache: options.fromCache ?? false,
    hasPendingWrites: options.hasPendingWrites ?? false,
  };
}

function makePlayersEvent(
  players: Record<string, RoomPlayerEntry>,
  options: { fromCache?: boolean; hasPendingWrites?: boolean } = {},
): RoomPlayersSnapshotEvent {
  return {
    players,
    playerIds: Object.keys(players),
    fromCache: options.fromCache ?? false,
    hasPendingWrites: options.hasPendingWrites ?? false,
  };
}

describe('roomSnapshotCoordinator', () => {
  it('merges root and subcollection player maps with authoritative subcollection precedence and legacy root fallback', () => {
    const rootP1 = makePlayerEntry('player-1', { trainerName: 'Old', updatedAt: 1000 });
    const subP1 = makePlayerEntry('player-1', { trainerName: 'New', updatedAt: 1000 });
    const subP2 = makePlayerEntry('player-2', { trainerName: 'SubOnly', updatedAt: 900 });
    const rootP3 = makePlayerEntry('player-3', { trainerName: 'NewerRoot', updatedAt: 2000 });
    const subP3 = makePlayerEntry('player-3', { trainerName: 'OlderSub', updatedAt: 1500 });
    const rootLegacy = makePlayerEntry('player-legacy', {
      trainerName: 'LegacyOnly',
      updatedAt: 800,
    });

    // Before subcollection listener loads, root entries are preserved as fallback
    const beforeSub = mergePlayerMaps(
      { 'player-1': rootP1, 'player-legacy': rootLegacy },
      undefined,
    );
    expect(beforeSub['player-1'].trainerName).toBe('Old');
    expect(beforeSub['player-legacy'].trainerName).toBe('LegacyOnly');

    // Once subcollection entries exist, they unconditionally override root entries
    // regardless of updatedAt (preventing timestamp ping-pong), while unmigrated
    // root-only players still fall back cleanly.
    const merged = mergePlayerMaps(
      { 'player-1': rootP1, 'player-3': rootP3, 'player-legacy': rootLegacy },
      { 'player-1': subP1, 'player-2': subP2, 'player-3': subP3 },
    );

    expect(merged['player-1'].trainerName).toBe('New');
    expect(merged['player-2'].trainerName).toBe('SubOnly');
    expect(merged['player-3'].trainerName).toBe('OlderSub');
    expect(merged['player-legacy'].trainerName).toBe('LegacyOnly');
  });

  it('returns wait_for_root when /players arrives before any root snapshot, then reconciles once root arrives', () => {
    let state = createInitialRoomSnapshotCoordinatorState();
    const p1 = makePlayerEntry('player-1', { trainerName: 'Misty', updatedAt: 2000 });

    state = applyPlayersSnapshotToCoordinator(
      state,
      makePlayersEvent({ 'player-1': p1 }, { fromCache: false }),
    );
    expect(state.hasServerPlayersSnapshot).toBe(true);
    expect(state.hasServerRootSnapshot).toBe(false);

    const beforeRoot = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'player-1',
      isOnline: true,
      hasHydratedRemoteSelf: false,
      latestMasterMapSecrets: null,
    });
    expect(beforeRoot).toEqual({ kind: 'wait_for_root' });

    state = applyRootSnapshotToCoordinator(
      state,
      makeRootEvent(makeBaseRoomDoc(), { fromCache: false }),
    );
    expect(state.hasServerRootSnapshot).toBe(true);

    const afterRoot = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'player-1',
      isOnline: true,
      hasHydratedRemoteSelf: false,
      latestMasterMapSecrets: null,
    });
    expect(afterRoot.kind).toBe('apply_snapshot');
    if (afterRoot.kind !== 'apply_snapshot') return;
    expect(afterRoot.remoteDoc.players['player-1']?.trainerName).toBe('Misty');
    expect(afterRoot.selfSyncAction).toBe('hydrate');
    expect(afterRoot.nextHasHydratedRemoteSelf).toBe(true);
  });

  it('does not eject a subcollection-only non-Master player when root server snapshot arrives before /players and preserves hydration state', () => {
    let state = createInitialRoomSnapshotCoordinatorState();

    // Root server snapshot arrives first without player-1 (subcollection-only)
    state = applyRootSnapshotToCoordinator(
      state,
      makeRootEvent(makeBaseRoomDoc(), { fromCache: false }),
    );

    const rootOnly = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'player-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
    });

    expect(rootOnly.kind).toBe('apply_snapshot');
    if (rootOnly.kind !== 'apply_snapshot') return;
    expect(rootOnly.remoteSelf).toBeUndefined();
    expect(rootOnly.selfSyncAction).toBe('preserve');
    expect(rootOnly.nextHasHydratedRemoteSelf).toBe(true);
    expect(rootOnly.shouldClearPendingPatches).toBe(false);
    expect(rootOnly.shouldFlushPendingLocalSync).toBe(false);
  });

  it('ignores cached /players snapshots when deciding server readiness and never ejects on empty cached /players', () => {
    let state = createInitialRoomSnapshotCoordinatorState();

    // Empty cached /players arrives first
    state = applyPlayersSnapshotToCoordinator(
      state,
      makePlayersEvent({}, { fromCache: true }),
    );
    expect(state.hasServerPlayersSnapshot).toBe(false);

    // Root server snapshot arrives without player-1
    state = applyRootSnapshotToCoordinator(
      state,
      makeRootEvent(makeBaseRoomDoc(), { fromCache: false }),
    );
    expect(state.hasServerRootSnapshot).toBe(true);
    expect(state.hasServerPlayersSnapshot).toBe(false);

    const result = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'player-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
    });

    expect(result.kind).toBe('apply_snapshot');
    if (result.kind !== 'apply_snapshot') return;
    expect(result.selfSyncAction).toBe('preserve');
    expect(result.nextHasHydratedRemoteSelf).toBe(true);
  });

  it('ejects a non-Master player only when online and both root and /players are server-confirmed non-cached without remoteSelf', () => {
    let state = createInitialRoomSnapshotCoordinatorState();

    state = applyRootSnapshotToCoordinator(
      state,
      makeRootEvent(makeBaseRoomDoc(), { fromCache: false }),
    );
    state = applyPlayersSnapshotToCoordinator(
      state,
      makePlayersEvent({}, { fromCache: false }),
    );

    // Offline must NOT eject
    const offlineResult = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'player-1',
      isOnline: false,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
    });
    expect(offlineResult.kind).toBe('apply_snapshot');

    // Online + both server-confirmed non-cached -> eject
    const onlineResult = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'player-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
    });
    expect(onlineResult).toEqual({ kind: 'player_removed' });

    // Subsequent cached root snapshot without player-1 must NOT eject
    const cachedLater = applyRootSnapshotToCoordinator(
      state,
      makeRootEvent(makeBaseRoomDoc(), { fromCache: true }),
    );
    const cachedResult = reconcileRoomSnapshots({
      coordinator: cachedLater,
      playerId: 'player-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
    });
    expect(cachedResult.kind).toBe('apply_snapshot');
  });

  it('removes deleted /players entries immediately from roomDoc.players by recomputing from raw root players', () => {
    let state = createInitialRoomSnapshotCoordinatorState();
    const p1 = makePlayerEntry('player-1', { trainerName: 'Ash' });
    const p2 = makePlayerEntry('player-2', { trainerName: 'Brock' });

    state = applyRootSnapshotToCoordinator(
      state,
      makeRootEvent(makeBaseRoomDoc(), { fromCache: false }),
    );
    state = applyPlayersSnapshotToCoordinator(
      state,
      makePlayersEvent({ 'player-1': p1, 'player-2': p2 }, { fromCache: false }),
    );

    const beforeDelete = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'host-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
    });
    expect(beforeDelete.kind).toBe('apply_snapshot');
    if (beforeDelete.kind !== 'apply_snapshot') return;
    expect(Object.keys(beforeDelete.remoteDoc.players).sort()).toEqual([
      'host-1',
      'player-1',
      'player-2',
    ]);

    // Delete player-2 from /players without any root snapshot update
    state = applyPlayersSnapshotToCoordinator(
      state,
      makePlayersEvent({ 'player-1': p1 }, { fromCache: false }),
    );

    const afterDelete = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'host-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
    });
    expect(afterDelete.kind).toBe('apply_snapshot');
    if (afterDelete.kind !== 'apply_snapshot') return;
    expect(Object.keys(afterDelete.remoteDoc.players).sort()).toEqual([
      'host-1',
      'player-1',
    ]);
    expect(afterDelete.remoteDoc.players['player-2']).toBeUndefined();
  });

  it('triggers hydrate action when /players delivers remoteSelf while hasHydratedRemoteSelf is false', () => {
    let state = createInitialRoomSnapshotCoordinatorState();
    const p1 = makePlayerEntry('player-1', { trainerName: 'Misty', money: 550 });

    // Root arrives without player-1 while unhydrated
    state = applyRootSnapshotToCoordinator(
      state,
      makeRootEvent(makeBaseRoomDoc(), { fromCache: false }),
    );
    const step1 = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'player-1',
      isOnline: true,
      hasHydratedRemoteSelf: false,
      latestMasterMapSecrets: null,
    });
    expect(step1.kind).toBe('apply_snapshot');
    if (step1.kind !== 'apply_snapshot') return;
    expect(step1.selfSyncAction).toBe('preserve');
    expect(step1.nextHasHydratedRemoteSelf).toBe(false);

    // /players delivers player-1
    state = applyPlayersSnapshotToCoordinator(
      state,
      makePlayersEvent({ 'player-1': p1 }, { fromCache: false }),
    );
    const step2 = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'player-1',
      isOnline: true,
      hasHydratedRemoteSelf: false,
      latestMasterMapSecrets: null,
    });
    expect(step2.kind).toBe('apply_snapshot');
    if (step2.kind !== 'apply_snapshot') return;
    expect(step2.selfSyncAction).toBe('hydrate');
    expect(step2.nextHasHydratedRemoteSelf).toBe(true);
    expect(step2.remoteSelf?.trainerName).toBe('Misty');
    expect(step2.shouldFlushPendingLocalSync).toBe(true);
  });

  it('gates Master legacy player migration on server-confirmed /players and supplies raw root players only', () => {
    let state = createInitialRoomSnapshotCoordinatorState();
    const hostEntry = makePlayerEntry('host-1', { trainerName: 'Master' });
    const legacyPlayer = makePlayerEntry('legacy-1', { trainerName: 'Legacy' });
    const subOnlyPlayer = makePlayerEntry('sub-2', { trainerName: 'SubOnly' });

    const rootDoc = makeBaseRoomDoc({
      'host-1': hostEntry,
      'legacy-1': legacyPlayer,
    });

    // Root server arrives, cached /players arrives -> NOT ready to migrate
    state = applyRootSnapshotToCoordinator(
      state,
      makeRootEvent(rootDoc, { fromCache: false }),
    );
    state = applyPlayersSnapshotToCoordinator(
      state,
      makePlayersEvent({ 'sub-2': subOnlyPlayer }, { fromCache: true }),
    );

    const beforeServerPlayers = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'host-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
    });
    expect(beforeServerPlayers.kind).toBe('apply_snapshot');
    if (beforeServerPlayers.kind !== 'apply_snapshot') return;
    expect(beforeServerPlayers.shouldMigrateLegacyPlayers).toBe(false);

    // Server-confirmed /players arrives -> ready to migrate with raw root players only
    state = applyPlayersSnapshotToCoordinator(
      state,
      makePlayersEvent({ 'sub-2': subOnlyPlayer }, { fromCache: false }),
    );
    const ready = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'host-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
    });
    expect(ready.kind).toBe('apply_snapshot');
    if (ready.kind !== 'apply_snapshot') return;
    expect(ready.shouldMigrateLegacyPlayers).toBe(true);
    expect(Object.keys(ready.legacyMigrationRootPlayers).sort()).toEqual([
      'host-1',
      'legacy-1',
    ]);
    expect(ready.legacyMigrationRootPlayers['sub-2']).toBeUndefined();
    expect(ready.existingSubcollectionPlayerIds).toEqual(['sub-2']);
  });

  it('distinguishes cached missing room from server-confirmed deleted room', () => {
    const cachedMissing = applyRootSnapshotToCoordinator(
      createInitialRoomSnapshotCoordinatorState(),
      makeRootEvent(null, { exists: false, fromCache: true }),
    );
    expect(
      reconcileRoomSnapshots({
        coordinator: cachedMissing,
        playerId: 'player-1',
        isOnline: true,
        hasHydratedRemoteSelf: true,
        latestMasterMapSecrets: null,
      }),
    ).toEqual({ kind: 'room_missing_cached' });

    const serverDeleted = applyRootSnapshotToCoordinator(
      createInitialRoomSnapshotCoordinatorState(),
      makeRootEvent(null, { exists: false, fromCache: false }),
    );
    expect(
      reconcileRoomSnapshots({
        coordinator: serverDeleted,
        playerId: 'player-1',
        isOnline: true,
        hasHydratedRemoteSelf: true,
        latestMasterMapSecrets: null,
      }),
    ).toEqual({ kind: 'room_deleted' });
  });

  it('memoizes Master map merges across unrelated player snapshots in a 10-map room without invoking mergeMapStateWithSecrets or normalizeRoomMapState', () => {
    resetMasterMapMergeCache();
    const baseMap = createDefaultRoomMapState(1000);
    const templateScene = baseMap.maps[0]!;
    const tenMaps = Array.from({ length: 10 }, (_, idx) => ({
      ...structuredClone(templateScene),
      id: `map_scene_${idx}`,
      name: `Scena ${idx}`,
    }));
    const publicMapState = {
      ...baseMap,
      activeMapId: tenMaps[0]!.id,
      maps: tenMaps,
    };
    const rootDoc = makeBaseRoomDoc();
    rootDoc.mapState = publicMapState;

    const secrets: RoomMapSecretsDocument = {
      version: 1,
      updatedAt: 1000,
      scenes: {
        map_scene_0: {
          hiddenTokens: {
            'tok-secret-1': {
              id: 'tok-secret-1',
              name: 'Team Rocket',
              kind: 'npc',
              affiliation: 'enemy',
              x: 40,
              y: 40,
              size: 1,
              currentHp: 12,
              maxHp: 12,
              movementCells: 4,
              initiative: 10,
              statuses: [],
              hiddenFromPlayers: true,
            },
          },
        },
      },
    };

    const mergeSpy = vi.mocked(mergeMapStateWithSecrets);
    const normalizeSpy = vi.mocked(normalizeRoomMapState);
    mergeSpy.mockClear();
    normalizeSpy.mockClear();

    let state = createInitialRoomSnapshotCoordinatorState();
    state = applyRootSnapshotToCoordinator(
      state,
      makeRootEvent(rootDoc, { fromCache: false }),
    );

    const first = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'host-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: secrets,
    });
    expect(first.kind).toBe('apply_snapshot');
    if (first.kind !== 'apply_snapshot') return;
    expect(mergeSpy).toHaveBeenCalledTimes(1);
    expect(mergeSpy).toHaveBeenCalledWith(publicMapState, secrets, {
      alreadyNormalized: true,
    });
    expect(normalizeSpy).not.toHaveBeenCalled();
    expect(
      first.remoteDoc.mapState?.maps[0]?.tokens.some((t) => t.id === 'tok-secret-1'),
    ).toBe(true);

    // Unrelated player snapshot arrives: same rootDoc.mapState and same secrets refs
    mergeSpy.mockClear();
    normalizeSpy.mockClear();
    const p1 = makePlayerEntry('player-1', { trainerName: 'Ash', money: 750 });
    state = applyPlayersSnapshotToCoordinator(
      state,
      makePlayersEvent({ 'player-1': p1 }, { fromCache: false }),
    );

    const second = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'host-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: secrets,
    });
    expect(second.kind).toBe('apply_snapshot');
    if (second.kind !== 'apply_snapshot') return;
    expect(mergeSpy).not.toHaveBeenCalled();
    expect(normalizeSpy).not.toHaveBeenCalled();
    expect(second.remoteDoc.mapState).toBe(first.remoteDoc.mapState);

    // Changing secrets reference invalidates cache and recomputes once
    const nextSecrets: RoomMapSecretsDocument = {
      ...secrets,
      updatedAt: 2000,
    };
    const third = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'host-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: nextSecrets,
    });
    expect(third.kind).toBe('apply_snapshot');
    if (third.kind !== 'apply_snapshot') return;
    expect(mergeSpy).toHaveBeenCalledTimes(1);
    expect(normalizeSpy).not.toHaveBeenCalled();
  });

  it('keeps reconnecting status, preserves errorMessage, and suppresses snapshot flush while local sync retry backoff is active', () => {
    let state = createInitialRoomSnapshotCoordinatorState();
    const p1 = makePlayerEntry('player-1', { trainerName: 'Ash' });
    const p2 = makePlayerEntry('player-2', { trainerName: 'Brock', money: 200 });

    state = applyRootSnapshotToCoordinator(
      state,
      makeRootEvent(makeBaseRoomDoc(), { fromCache: false }),
    );
    state = applyPlayersSnapshotToCoordinator(
      state,
      makePlayersEvent({ 'player-1': p1, 'player-2': p2 }, { fromCache: false }),
    );

    const duringBackoff = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'player-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
      hasActiveLocalSyncRetry: true,
      hasActiveLocalSyncError: true,
    });
    expect(duringBackoff.kind).toBe('apply_snapshot');
    if (duringBackoff.kind !== 'apply_snapshot') return;
    expect(duringBackoff.nextStatus).toBe('reconnecting');
    expect(duringBackoff.shouldClearErrorMessage).toBe(false);
    expect(duringBackoff.shouldFlushPendingLocalSync).toBe(false);
  });

  it('preserves non-retryable local sync errorMessage across server snapshots while keeping connected status', () => {
    let state = createInitialRoomSnapshotCoordinatorState();
    const p1 = makePlayerEntry('player-1', { trainerName: 'Ash' });

    state = applyRootSnapshotToCoordinator(
      state,
      makeRootEvent(makeBaseRoomDoc(), { fromCache: false }),
    );
    state = applyPlayersSnapshotToCoordinator(
      state,
      makePlayersEvent({ 'player-1': p1 }, { fromCache: false }),
    );

    const withPermanentError = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'player-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
      hasActiveLocalSyncRetry: false,
      hasActiveLocalSyncError: true,
    });
    expect(withPermanentError.kind).toBe('apply_snapshot');
    if (withPermanentError.kind !== 'apply_snapshot') return;
    expect(withPermanentError.nextStatus).toBe('connected');
    expect(withPermanentError.shouldClearErrorMessage).toBe(false);
    expect(withPermanentError.shouldFlushPendingLocalSync).toBe(true);
  });

  it('clears listener-originated errors on server snapshots but not cached snapshots, and flushes offline-queued edits when no retry timer is active', () => {
    let state = createInitialRoomSnapshotCoordinatorState();
    const p1 = makePlayerEntry('player-1', { trainerName: 'Ash' });

    // Cached root snapshot must not clear listener error or flush pending edits
    state = applyRootSnapshotToCoordinator(
      state,
      makeRootEvent(makeBaseRoomDoc({ 'player-1': p1 }), { fromCache: true }),
    );
    const cached = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'player-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
      hasActiveLocalSyncRetry: false,
      hasActiveLocalSyncError: false,
    });
    expect(cached.kind).toBe('apply_snapshot');
    if (cached.kind !== 'apply_snapshot') return;
    expect(cached.nextStatus).toBe('reconnecting');
    expect(cached.shouldClearErrorMessage).toBe(false);
    expect(cached.shouldFlushPendingLocalSync).toBe(false);

    // Offline server snapshot must not flush pending edits
    state = applyRootSnapshotToCoordinator(
      state,
      makeRootEvent(makeBaseRoomDoc({ 'player-1': p1 }), { fromCache: false }),
    );
    const offline = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'player-1',
      isOnline: false,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
      hasActiveLocalSyncRetry: false,
      hasActiveLocalSyncError: false,
    });
    expect(offline.kind).toBe('apply_snapshot');
    if (offline.kind !== 'apply_snapshot') return;
    expect(offline.nextStatus).toBe('reconnecting');
    expect(offline.shouldFlushPendingLocalSync).toBe(false);

    // Back online with server snapshot and no active local sync retry/error -> clears listener error & flushes immediately
    const recovered = reconcileRoomSnapshots({
      coordinator: state,
      playerId: 'player-1',
      isOnline: true,
      hasHydratedRemoteSelf: true,
      latestMasterMapSecrets: null,
      hasActiveLocalSyncRetry: false,
      hasActiveLocalSyncError: false,
    });
    expect(recovered.kind).toBe('apply_snapshot');
    if (recovered.kind !== 'apply_snapshot') return;
    expect(recovered.nextStatus).toBe('connected');
    expect(recovered.shouldClearErrorMessage).toBe(true);
    expect(recovered.shouldFlushPendingLocalSync).toBe(true);
  });
});
