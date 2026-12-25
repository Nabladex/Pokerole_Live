import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { safeLocalStorage } from './safeStorage';
import { ensureFirebaseAuth, getCurrentAuthUid } from '../services/firebase';
import {
  canUserRespondToPendingReaction,
  createDefaultTurnTracker,
  normalizePokedexTracker,
  normalizeTrainer,
  type BatonPassPayload,
  type ContestAppealInput,
  type CreateExtendedCheckInput,
  type GroupRewardPayload,
} from '../engine';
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
  MasterActionRequestInput,
  MasterBattleOptions,
  MoveData,
  NpcTrainer,
  PendingEntryAbilityPrompt,
  PendingReactionChoice,
  PendingReactionPrompt,
  PokedexTracker,
  PokemonEgg,
  PokemonInstance,
  PokemonSpecies,
  RankId,
  RoomMapState,
  SceneClock,
  StatModifiers,
  TrainerBadge,
  TurnTrackerState,
  WeatherId,
} from '../types';
import { useGameStore } from './useGameStore';
import {
  applyGuardedPlayerPingMutation,
  createClearedBattlefield,
  createEmptyLiveBattle,
  createMasterActionRequest,
  exportLiveRoomSnapshotJson,
  extractTrainerSheetFromTrainer,
  generatePatchId,
  generatePlayerId,
  makeCombatantRef,
  mergeWildRosterBatch,
  normalizeMasterRequest,
  normalizePcBox,
  normalizePendingReactions,
  normalizeRoomCode,
  normalizeRoomMapState,
  normalizeRoomPlayerTrainerSheet,
  parseLiveRoomSnapshotJson,
  validateAndApplyPlayerTokenMutation,
  type ApplyEntryAbilityOptions,
  type BattleFormationPayload,
  type CaughtPokemonDestination,
  type ClaimCapturedWildOptions,
  type CombatHitResolutionPayload,
  type CompleteBattleWithRewardsPayload,
  type DeployNpcReplacementPayload,
  type GiftPokemonDestination,
  type InitiativeEntry,
  type MasterMovePlayerPokemonOptions,
  type MasterPlayerPokemonLocation,
  type MasterPlayerPokemonPatch,
  type MasterPlayerTrainerPatch,
  type MultiKoReplacementsPayload,
  type MultiTargetCombatHitPayload,
  type ResolvePendingReactionByIdInput,
  type RoomBagItemPayload,
  type RoomConnectionStatus,
  type RoomDocument,
  type RoomEvolutionPayload,
  type RoomLiveBattleState,
  type RoomMedicineTreatmentPayload,
  type RoomNameConflict,
  type RoomPlayerEntry,
  type RoomPlayerTrainerSheet,
  type RoomRole,
  type RoomVitaminPayload,
} from '../services/roomHelpers';
import {
  MASTER_NAME_RESERVED_ERROR,
  PLAYER_SYNC_DATA_FIELDS,
  addRoomCaughtPokemonTransaction,
  addRoomEggTransaction,
  adjustRoomCombatantActionCountTransaction,
  adjustRoomEggDaysTransaction,
  advanceRoomExtendedCheckRoundTransaction,
  advanceRoomRoundTransaction,
  appendRoomCombatLogTransaction,
  applyRoomBatonPassSwitchTransaction,
  applyRoomEntryAbilityPromptTransaction,
  applyRoomMedicineTransaction,
  applyRoomMoveStatChangeTransaction,
  applyRoomPokemonCenterHealTransaction,
  applyRoomVitaminTransaction,
  areSyncValuesEqual,
  awardRoomContestRibbonTransaction,
  awardRoomPlayerBadgeTransaction,
  awardRoomPlayerRibbonTransaction,
  buildPlayerSyncFirestoreFields,
  claimRoomCapturedWildTransaction,
  clearRoomExtendedCheckTransaction,
  clearRoomMasterRequestTransaction,
  clearRoomPendingReactionsTransaction,
  closeRoomExtendedCheckTransaction,
  commitRoomCombatHitResolutionTransaction,
  commitRoomMultiTargetCombatHitTransaction,
  completeRoomBattleWithRewardsTransaction,
  completeRoomMasterRequestTransaction,
  createLiveRoom,
  deployRoomMultiKoReplacementsTransaction,
  deployRoomNpcReplacementTransaction,
  depositRoomPokemonToPcBoxTransaction,
  deriveAuthoritativeRoomRole,
  dismissRoomEntryAbilityPromptTransaction,
  enqueueRoomEntryAbilityPromptsTransaction,
  evolveRoomPokemonTransaction,
  formatFirestoreError,
  giftRoomPokemonToPlayerTransaction,
  grantRoomGroupRewardTransaction,
  hasHostAuthUidMismatch,
  hatchRoomEggTransaction,
  joinLiveRoom,
  leaveLiveRoom,
  markRoomPokedexTransaction,
  masterMoveRoomPlayerPokemonTransaction,
  masterUpdateRoomPlayerPokemonTransaction,
  masterUpdateRoomPlayerTrainerTransaction,
  mutateRoomMapStateTransaction,
  mutateRoomWildRosterTransaction,
  patchRoomMasterBattleOptions as patchRoomMasterBattleOptionsService,
  patchRoomPokemonTransaction,
  recordRoomBallFetchTransaction,
  releaseRoomPlayerSeatTransaction,
  removeRoomEggTransaction,
  removeRoomNpcTrainerTransaction,
  removeRoomPcBoxPokemonTransaction,
  resolveRoomPendingReactionByIdTransaction,
  resolveRoomPendingReactionTransaction,
  restoreRoomFromSnapshotTransaction,
  rollRoomContestAppealTransaction,
  rollRoomContestIntroTransaction,
  runRoomGroupRestTransaction,
  runRoomManualNewDayTickTransaction,
  saveRoomCampaignJournalTransaction,
  saveRoomNpcTrainerTransaction,
  saveWildBatchToRoomTransaction,
  sendRoomMasterRequestTransaction,
  sendWildToRoomArenaTransaction,
  setRoomActiveContestTransaction,
  setRoomBattleFormationTransaction,
  setRoomPendingReactionTransaction,
  setRoomPendingReactionsTransaction,
  setRoomSceneClockTransaction,
  startRoomExtendedCheckTransaction,
  submitRoomExtendedCheckContributionTransaction,
  subscribeToRoom,
  swapRoomCombatantsTransaction,
  swapRoomTeamWithPcBoxTransaction,
  syncPlayerEntry,
  tradeRoomPokemonTransaction,
  transferRoomItemTransaction,
  transferRoomMoneyTransaction,
  updateRoomBattlefieldTransaction,
  updateRoomFields,
  updateRoomFieldsTransaction,
  updateRoomPcBoxPokemonTransaction,
  updateRoomTurnTrackerTransaction,
  applyBagItemInRoomTransaction,
  withdrawRoomPokemonFromPcBoxTransaction,
  type PlayerSyncDataField,
  type UpdateRoomTurnTrackerParams,
} from '../services/roomService';

let unsubscribeRoom: (() => void) | null = null;
let unsubscribeLocalStore: (() => void) | null = null;
let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectRetryTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectRetryAttempt = 0;
let listenerAttachedWithAuth = false;
const RECONNECT_BASE_DELAY_MS = 1000;
const RECONNECT_MAX_DELAY_MS = 15000;
const pendingPatchIds = new Set<string>();
const MAX_PENDING_PATCH_IDS = 50;
let lastAppliedRemotePatchId: string | null = null;
let suppressLocalSync = false;
let connectionSeq = 0;

function cancelReconnectRetryTimer(options?: { resetAttempts?: boolean }): void {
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

const dirtyLocalFields = new Set<PlayerSyncDataField>();
const inFlightLocalFields = new Set<PlayerSyncDataField>();
let hasPendingLocalSync = false;
let activeLocalSyncFlushPromise: Promise<{
  ok: boolean;
  errorMessage?: string;
}> | null = null;
let lastSentSelfSnapshot: RoomPlayerEntry | null = null;
const LOCAL_SYNC_FLUSH_ERROR =
  'Impossibile completare la sincronizzazione locale. Riprova.';

function getProtectedLocalFields(): Set<PlayerSyncDataField> {
  const protectedFields = new Set<PlayerSyncDataField>(dirtyLocalFields);
  for (const field of inFlightLocalFields) {
    protectedFields.add(field);
  }
  return protectedFields;
}

function hasPendingOrInFlightLocalSync(): boolean {
  return (
    syncDebounceTimer !== null ||
    hasPendingLocalSync ||
    dirtyLocalFields.size > 0 ||
    inFlightLocalFields.size > 0 ||
    activeLocalSyncFlushPromise !== null
  );
}

function rememberPendingPatchId(patchId: string): void {
  pendingPatchIds.add(patchId);
  while (pendingPatchIds.size > MAX_PENDING_PATCH_IDS) {
    const oldest = pendingPatchIds.values().next().value;
    if (oldest === undefined) break;
    pendingPatchIds.delete(oldest);
  }
}

function isUnrecoverableListenerError(err: unknown): boolean {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code);
    return code === 'permission-denied' || code === 'unauthenticated';
  }
  return false;
}

function cancelPendingLocalSync(options?: { clearDirty?: boolean }): void {
  if (syncDebounceTimer !== null) {
    clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }
  if (options?.clearDirty) {
    dirtyLocalFields.clear();
    inFlightLocalFields.clear();
    hasPendingLocalSync = false;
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
    hasPendingLocalSync ||
    dirtyLocalFields.size > 0;
  if (!hasQueuedWork) {
    return { ok: true };
  }

  if (syncDebounceTimer !== null) {
    clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }

  const roomState = get();
  const targetRoomCode = roomState.roomCode;
  if (
    !targetRoomCode ||
    !roomState.hasHydratedRemoteSelf ||
    roomState.roomDoc === null
  ) {
    dirtyLocalFields.clear();
    inFlightLocalFields.clear();
    hasPendingLocalSync = false;
    return { ok: true };
  }

  const previousRemote = roomState.roomDoc?.players?.[roomState.playerId];
  if (!previousRemote) {
    hasPendingLocalSync = true;
    if (!options?.silentStatusUpdate) {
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

  const diffBaselineSource = lastSentSelfSnapshot ?? previousRemote;
  const diffBaseline = buildDiffBaseline(
    nextEntry,
    diffBaselineSource,
    flushingFields,
  );
  const diffFields = buildPlayerSyncFirestoreFields(
    nextEntry,
    now,
    diffBaseline,
  );
  if (Object.keys(diffFields).length === 0) {
    return { ok: true };
  }

  rememberPendingPatchId(patchId);

  for (const field of flushingFields) {
    inFlightLocalFields.add(field);
  }

  let runFlush!: Promise<{
    ok: boolean;
    errorMessage?: string;
  }>;
  runFlush = (async (): Promise<{
    ok: boolean;
    errorMessage?: string;
  }> => {
    try {
      await syncPlayerEntry(
        targetRoomCode,
        nextEntry,
        diffBaseline,
        roomState.roomDoc,
      );
      if (get().roomCode === targetRoomCode) {
        lastSentSelfSnapshot = nextEntry;
      }
      return { ok: true };
    } catch (err) {
      pendingPatchIds.delete(patchId);
      const errorText = formatFirestoreError(err);
      if (get().roomCode === targetRoomCode) {
        for (const field of flushingFields) {
          dirtyLocalFields.add(field);
        }
        hasPendingLocalSync = true;
        if (!options?.silentStatusUpdate) {
          set({
            status: 'reconnecting',
            errorMessage: errorText,
          });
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

export function applyRemotePlayerSnapshotToGameStore(
  remoteSelf: {
    trainerName?: string;
    trainerRank?: RankId;
    team?: PokemonInstance[];
    pcBox?: PokemonInstance[];
    money?: number;
    inventory?: Record<string, number>;
    megaCharges?: number;
    pokedex?: PokedexTracker;
    eggs?: PokemonEgg[];
    ribbons?: string[];
    badges?: number;
    badgeList?: TrainerBadge[];
    trainerSheet?: RoomPlayerTrainerSheet;
  },
  skipFields?: ReadonlySet<PlayerSyncDataField>,
): void {
  suppressLocalSync = true;
  try {
    const localState = useGameStore.getState();
    const shouldApply = (field: PlayerSyncDataField): boolean =>
      !skipFields || !skipFields.has(field);

    const applyTeam = shouldApply('team') && remoteSelf.team !== undefined;
    const applyPcBox = shouldApply('pcBox');
    const nextTeam = applyTeam ? remoteSelf.team! : localState.team;
    const remotePcBox = applyPcBox
      ? normalizePcBox(remoteSelf.pcBox)
      : localState.box;
    const hasSelected =
      localState.selectedTeamId &&
      nextTeam.some((p) => p.instanceId === localState.selectedTeamId);

    const normalizedRemoteSheet =
      shouldApply('trainerSheet') && remoteSelf.trainerSheet !== undefined
        ? normalizeRoomPlayerTrainerSheet(remoteSelf.trainerSheet)
        : undefined;
    const effectiveRank =
      shouldApply('trainerRank') && remoteSelf.trainerRank !== undefined
        ? remoteSelf.trainerRank
        : localState.trainer.rank;
    const nextTrainerSheetFields = normalizedRemoteSheet
      ? extractTrainerSheetFromTrainer(
          normalizeTrainer({
            ...localState.trainer,
            ...normalizedRemoteSheet,
            avatarUrl: normalizedRemoteSheet.avatarUrl,
            ...(normalizedRemoteSheet.skills !== undefined
              ? {
                  skills: {
                    ...normalizedRemoteSheet.skills,
                    ...(typeof normalizedRemoteSheet.throwSkill === 'number' &&
                    normalizedRemoteSheet.skills.throw === undefined
                      ? { throw: normalizedRemoteSheet.throwSkill }
                      : {}),
                  },
                }
              : typeof normalizedRemoteSheet.throwSkill === 'number'
                ? {
                    skills: {
                      ...(localState.trainer.skills ?? {}),
                      throw: normalizedRemoteSheet.throwSkill,
                    },
                  }
                : {}),
            rank: effectiveRank,
          }),
        )
      : undefined;

    const nextTrainer = {
      ...localState.trainer,
      ...(nextTrainerSheetFields ?? {}),
      ...(applyPcBox ? { pcBox: remotePcBox } : {}),
      ...(shouldApply('trainerName') && remoteSelf.trainerName !== undefined
        ? { name: remoteSelf.trainerName }
        : {}),
      ...(shouldApply('trainerRank') && remoteSelf.trainerRank !== undefined
        ? { rank: remoteSelf.trainerRank }
        : {}),
      ...(shouldApply('money') && remoteSelf.money !== undefined
        ? { money: remoteSelf.money }
        : {}),
      ...(shouldApply('inventory') && remoteSelf.inventory !== undefined
        ? { inventory: remoteSelf.inventory }
        : {}),
      ...(shouldApply('megaCharges') && remoteSelf.megaCharges !== undefined
        ? { megaCharges: remoteSelf.megaCharges }
        : {}),
      ...(shouldApply('pokedex') && remoteSelf.pokedex !== undefined
        ? { pokedex: normalizePokedexTracker(remoteSelf.pokedex) }
        : {}),
      ...(shouldApply('eggs') && remoteSelf.eggs !== undefined
        ? { eggs: remoteSelf.eggs }
        : {}),
      ...(shouldApply('ribbons') && remoteSelf.ribbons !== undefined
        ? { ribbons: remoteSelf.ribbons }
        : {}),
      ...(shouldApply('badges') && remoteSelf.badges !== undefined
        ? { badges: remoteSelf.badges }
        : {}),
      ...(shouldApply('badgeList') && remoteSelf.badgeList !== undefined
        ? { badgeList: remoteSelf.badgeList }
        : {}),
    };
    if (
      nextTrainerSheetFields !== undefined &&
      nextTrainerSheetFields.avatarUrl === undefined
    ) {
      delete nextTrainer.avatarUrl;
    }

    useGameStore.setState({
      ...(applyTeam
        ? {
            team: nextTeam,
            selectedTeamId: hasSelected
              ? localState.selectedTeamId
              : (nextTeam[0]?.instanceId ?? null),
          }
        : {}),
      ...(applyPcBox ? { box: remotePcBox } : {}),
      trainer: nextTrainer,
    });
  } finally {
    suppressLocalSync = false;
  }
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
  listenerAttachedWithAuth = false;
  if (!options?.keepLocalStoreSubscription && unsubscribeLocalStore) {
    unsubscribeLocalStore();
    unsubscribeLocalStore = null;
  }
  pendingPatchIds.clear();
  lastAppliedRemotePatchId = null;
  if (
    !options?.preservePendingLocalSync &&
    !options?.preserveHydratedRemoteSelf
  ) {
    set?.({ hasHydratedRemoteSelf: false });
  }
  lastSentSelfSnapshot = null;
}

interface RoomStoreState {
  playerId: string;
  savedRoomCode: string | null;
  savedRole: RoomRole | null;
  savedRoomTrainerName: string | null;

  status: RoomConnectionStatus;
  roomCode: string | null;
  role: RoomRole | null;
  roomDoc: RoomDocument | null;
  isFromCache: boolean;
  isOnline: boolean;
  hasHydratedRemoteSelf: boolean;
  hostAuthMismatch: boolean;
  errorMessage: string | null;
  pendingNameConflict: RoomNameConflict | null;

  clearError: () => void;
  clearPendingNameConflict: () => void;
  setOnlineStatus: (online: boolean) => void;
  flushPendingSync: () => Promise<{ ok: boolean; errorMessage?: string }>;

  createRoom: (trainerNameOverride?: string) => Promise<boolean>;
  joinRoom: (
    rawCode: string,
    trainerNameOverride?: string,
    options?: {
      requireReclaimConfirmation?: boolean;
      confirmReclaimExistingName?: boolean;
    },
  ) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  reconnectSavedRoom: () => Promise<void>;

  updateRoomPokemon: (
    refId: string,
    updater:
      | Partial<PokemonInstance>
      | ((prev: PokemonInstance) => PokemonInstance),
  ) => Promise<boolean>;

  setRoomAttacker: (refId: string | null) => Promise<boolean>;
  setRoomDefender: (refId: string | null) => Promise<boolean>;
  swapRoomCombatants: () => Promise<void>;
  setRoomActionNumber: (
    side: 'attacker' | 'defender',
    actionNum: number,
  ) => Promise<void>;
  setRoomModifier: (
    side: 'attacker' | 'defender',
    key: keyof StatModifiers,
    value: number,
  ) => Promise<void>;
  applyRoomMoveStatChange: (
    side: 'attacker' | 'defender',
    key: keyof StatModifiers,
    delta: number,
  ) => Promise<{
    changed: boolean;
    netValue: number;
    buff: number;
    debuff: number;
  }>;
  resetRoomModifiers: (side: 'attacker' | 'defender') => Promise<void>;
  advanceRoomRound: () => Promise<void>;
  startRoomArenaBattle: (format?: import('../types').BattleFormat) => Promise<boolean>;
  resetRoomEncounter: () => Promise<boolean>;
  setRoomTurnTracker: (params: UpdateRoomTurnTrackerParams) => Promise<void>;
  adjustRoomCombatantActions: (
    refId: string,
    options: { delta?: number; count?: number },
  ) => Promise<TurnTrackerState | null>;
  setRoomPendingReaction: (
    prompt: PendingReactionPrompt | null,
    logEntry?: { kind: CombatLogEntry['kind']; text: string },
  ) => Promise<void>;
  resolveRoomPendingReaction: (
    reactionId: string,
    resolution: {
      status?: 'resolved' | 'dismissed';
      choice?: PendingReactionChoice;
      summary?: string;
      clearAfterResolve?: boolean;
      logEntry?: { kind: CombatLogEntry['kind']; text: string };
    },
  ) => Promise<PendingReactionPrompt | null>;
  setRoomPendingReactions: (
    prompts: readonly PendingReactionPrompt[],
    logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
  ) => Promise<ArenaState | null>;
  resolveRoomPendingReactionById: (
    resolution: ResolvePendingReactionByIdInput,
  ) => Promise<{
    updated: boolean;
    prompt: PendingReactionPrompt | null;
    actionIncremented: boolean;
  } | null>;
  clearRoomPendingReactions: (
    batchId?: string,
    logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
  ) => Promise<ArenaState | null>;
  setRoomBattleFormation: (
    payload: BattleFormationPayload,
  ) => Promise<ArenaState | null>;
  commitRoomMultiTargetCombatHit: (
    payload: MultiTargetCombatHitPayload,
  ) => Promise<{
    nextArena: ArenaState;
    updatedAttacker?: PokemonInstance;
    updatedTargets: PokemonInstance[];
  } | null>;
  deployRoomMultiKoReplacements: (
    payload: MultiKoReplacementsPayload,
  ) => Promise<{
    nextArena: ArenaState;
    updatedPokemons: PokemonInstance[];
  } | null>;
  commitRoomCombatHitResolution: (
    payload: CombatHitResolutionPayload,
  ) => Promise<{
    nextArena: ArenaState;
    nextWeather: WeatherId;
    defenderEmergencyPivotPokemonId?: string;
  } | null>;
  enqueueRoomEntryAbilityPrompts: (
    prompts: PendingEntryAbilityPrompt | readonly PendingEntryAbilityPrompt[],
  ) => Promise<PendingEntryAbilityPrompt[]>;
  dismissRoomEntryAbilityPrompt: (
    promptId: string,
  ) => Promise<PendingEntryAbilityPrompt[]>;
  applyRoomEntryAbilityPrompt: (
    promptId: string,
    options?: ApplyEntryAbilityOptions,
  ) => Promise<{
    applied: boolean;
    prompt: PendingEntryAbilityPrompt | null;
    nextArena: ArenaState;
    nextWeather: WeatherId;
    updatedActorPokemon?: PokemonInstance;
    updatedOpponentPokemon?: PokemonInstance;
  } | null>;
  deployRoomNpcReplacement: (
    payload: DeployNpcReplacementPayload,
  ) => Promise<{
    ok: boolean;
    reason?: string;
    nextArena?: ArenaState;
    nextPokemon?: PokemonInstance;
  }>;
  completeRoomBattleWithRewards: (
    payload: CompleteBattleWithRewardsPayload,
  ) => Promise<{
    nextArena: ArenaState;
    nextWeather: WeatherId;
    affectedPlayerIds: string[];
    updatedPokemonCount: number;
  } | null>;
  setRoomWeather: (weather: WeatherId) => Promise<void>;
  setRoomSceneClock: (patch: Partial<SceneClock>) => Promise<boolean>;
  updateRoomBattlefield: (
    patch: Partial<import('../types').BattlefieldState>,
  ) => Promise<void>;
  patchRoomMasterBattleOptions: (
    patch: Partial<MasterBattleOptions>,
  ) => Promise<boolean>;
  setRoomDefenseMode: (mode: DefenseRuleMode) => Promise<void>;
  updateRoomLiveBattle: (patch: Partial<RoomLiveBattleState>) => Promise<void>;
  appendRoomLog: (kind: CombatLogEntry['kind'], text: string) => Promise<boolean>;
  clearRoomLog: () => Promise<void>;
  sendRoomMasterRequest: (input: MasterActionRequestInput) => Promise<boolean>;
  completeRoomMasterRequest: (outcome?: string) => Promise<void>;
  clearRoomMasterRequest: () => Promise<boolean>;

  addRoomCaughtPokemon: (
    pokemon: PokemonInstance,
    targetPlayerId?: string,
  ) => Promise<{
    ok: boolean;
    destination?: CaughtPokemonDestination;
    reason?: string;
  }>;
  claimRoomCapturedWild: (
    options?: ClaimCapturedWildOptions & { targetPlayerId?: string },
  ) => Promise<{
    ok: boolean;
    destination?: CaughtPokemonDestination;
    claimedPokemon?: PokemonInstance;
    removedWildInstanceId?: string | null;
    removedWildRefId?: string | null;
    reason?: string;
  }>;
  depositRoomPokemonToPcBox: (
    instanceId: string,
    targetPlayerId?: string,
  ) => Promise<{ ok: boolean; reason?: string }>;
  withdrawRoomPokemonFromPcBox: (
    instanceId: string,
    targetPlayerId?: string,
  ) => Promise<{ ok: boolean; reason?: string }>;
  swapRoomTeamWithPcBox: (
    teamInstanceId: string,
    pcBoxInstanceId: string,
    targetPlayerId?: string,
  ) => Promise<{ ok: boolean; reason?: string }>;
  removeRoomPcBoxPokemon: (
    instanceId: string,
    targetPlayerId?: string,
  ) => Promise<{ ok: boolean; reason?: string }>;
  updateRoomPcBoxPokemon: (
    instanceId: string,
    updater:
      | Partial<PokemonInstance>
      | ((prev: PokemonInstance) => PokemonInstance),
    targetPlayerId?: string,
  ) => Promise<{ ok: boolean; reason?: string }>;

  addRoomWild: (pokemon: PokemonInstance) => Promise<boolean>;
  saveRoomWildBatch: (pokemons: readonly PokemonInstance[]) => Promise<boolean>;
  removeRoomWild: (instanceId: string) => Promise<boolean>;
  sendRoomWildToArena: (pokemon: PokemonInstance) => Promise<boolean>;

  setRoomInitiativeOrder: (
    order: InitiativeEntry[],
    activeTurnIndex?: number,
  ) => Promise<void>;
  setRoomHideEnemyDetails: (hidden: boolean) => Promise<boolean>;
  grantRoomPlayerReward: (
    targetPlayerId: string,
    reward: { moneyDelta?: number; itemId?: string; itemQty?: number },
  ) => Promise<boolean>;
  grantRoomGroupReward: (
    targetPlayerIds: string[],
    reward: GroupRewardPayload,
  ) => Promise<{ affectedCount: number; affectedNames: string[] }>;
  runRoomGroupRest: (
    targetPlayerIds: string[],
    speciesMap: Record<string, PokemonSpecies>,
    options?: { mode?: GroupRestMode; consumeFood?: boolean },
  ) => Promise<{
    affectedCount: number;
    affectedNames: string[];
    totalFoodConsumed: number;
  }>;
  saveRoomNpcTrainer: (npc: NpcTrainer) => Promise<boolean>;
  removeRoomNpcTrainer: (npcId: string) => Promise<boolean>;
  tradeRoomItem: (
    fromPlayerId: string,
    toPlayerId: string,
    itemId: string,
    qty?: number,
  ) => Promise<{ ok: boolean; errorIt?: string }>;
  tradeRoomMoney: (
    fromPlayerId: string,
    toPlayerId: string,
    amount: number,
  ) => Promise<{ ok: boolean; errorIt?: string }>;
  tradeRoomPokemon: (
    playerAId: string,
    pokemonAId: string,
    playerBId: string,
    pokemonBId: string,
    speciesMap: Record<string, PokemonSpecies>,
  ) => Promise<{
    ok: boolean;
    errorIt?: string;
    tradeEvoNames?: string[];
  }>;
  applyRoomVitaminOnPokemon: (
    payload: RoomVitaminPayload,
  ) => Promise<{
    ok: boolean;
    messageIt: string;
    updatedPokemon?: PokemonInstance;
    updatedInventory?: Record<string, number>;
  }>;
  applyRoomMedicineTreatment: (
    payload: RoomMedicineTreatmentPayload,
  ) => Promise<{
    ok: boolean;
    summaryIt: string;
    updatedPokemon?: PokemonInstance;
    updatedInventory?: Record<string, number>;
  }>;
  applyRoomBagItem: (
    payload: RoomBagItemPayload,
  ) => Promise<{
    ok: boolean;
    messageIt: string;
    updatedPokemon?: PokemonInstance;
    updatedInventory?: Record<string, number>;
  }>;
  evolveRoomPokemon: (
    payload: RoomEvolutionPayload,
  ) => Promise<{
    ok: boolean;
    messageIt: string;
    updatedPokemon?: PokemonInstance;
    updatedInventory?: Record<string, number>;
  }>;
  // v3.0.0 Blocco 3.0-C
  applyRoomBatonPassSwitch: (payload: {
    side: 'attacker' | 'defender';
    outgoingPokemonId: string;
    incomingPokemonId: string;
    incomingRefId: string;
    batonPassPayload?: BatonPassPayload;
  }) => Promise<boolean>;
  recordRoomBallFetch: (refId: string) => Promise<boolean>;
  markRoomPokedexSeen: (
    speciesIds: string | readonly string[],
    targetPlayerId?: string | 'all',
  ) => Promise<boolean>;
  markRoomPokedexCaught: (
    speciesIds: string | readonly string[],
    targetPlayerId?: string | 'all',
  ) => Promise<boolean>;
  awardRoomPlayerBadge: (
    targetPlayerId: string,
    badgeName: string,
  ) => Promise<{ ok: boolean; added: boolean; totalBadges: number }>;
  awardRoomPlayerRibbon: (
    targetPlayerId: string,
    ribbonName: string,
  ) => Promise<{ ok: boolean; added: boolean; totalRibbons: number }>;
  startRoomExtendedCheck: (
    input: CreateExtendedCheckInput,
  ) => Promise<ExtendedCheckState | null>;
  submitRoomExtendedCheckContribution: (
    contribution: Omit<ExtendedCheckContribution, 'id' | 'round' | 'timestamp'> & {
      id?: string;
      round?: number;
      timestamp?: number;
    },
  ) => Promise<ExtendedCheckState | null>;
  advanceRoomExtendedCheckRound: () => Promise<ExtendedCheckState | null>;
  closeRoomExtendedCheck: (
    forcedStatus?: 'succeeded' | 'failed',
  ) => Promise<ExtendedCheckState | null>;
  clearRoomExtendedCheck: () => Promise<boolean>;
  runRoomManualNewDayTick: (payload: {
    targetPlayerIds: readonly string[];
    options: ManualNewDayOptions;
    speciesMap: Record<string, PokemonSpecies>;
    itemsMap?: Record<string, ItemData>;
    daycareIdsByPlayer?: Record<string, string[]>;
  }) => Promise<ManualNewDayReport | null>;
  applyRoomPokemonCenterHeal: (
    targetPlayerIds: readonly string[],
    options: {
      speciesMap: Record<string, PokemonSpecies>;
      includePcBox?: boolean;
      rechargeKeyStone?: boolean;
    },
  ) => Promise<{ healedPlayerIds: string[]; totalHealedCount: number } | null>;
  addRoomEgg: (
    targetPlayerId: string,
    input: { speciesId?: string; label: string; totalDays?: number; notes?: string },
  ) => Promise<PokemonEgg | null>;
  removeRoomEgg: (targetPlayerId: string, eggId: string) => Promise<boolean>;
  adjustRoomEggDays: (
    targetPlayerId: string,
    eggId: string,
    delta: number,
  ) => Promise<{ ok: boolean; egg?: PokemonEgg; reason?: string }>;
  hatchRoomEgg: (
    targetPlayerId: string,
    eggId: string,
    species: PokemonSpecies,
    movesMap?: Record<string, MoveData>,
  ) => Promise<{
    ok: boolean;
    reason?: string;
    destination?: CaughtPokemonDestination;
    hatchedPokemon?: PokemonInstance;
  }>;
  saveRoomCampaignJournal: (
    journal: CampaignJournalState,
  ) => Promise<CampaignJournalState | null>;
  mutateRoomMapState: (
    mutator: (prev: RoomMapState, doc: RoomDocument) => RoomMapState,
    scope?: RoomMapMutationScope,
  ) => Promise<boolean>;
  setRoomActiveContest: (
    contest: ContestState | null,
  ) => Promise<{ ok: boolean; contest: ContestState | null; errorIt?: string }>;
  rollRoomContestIntro: (
    participantId: string,
    bonusDice?: number,
    advancePhaseWhenAllDone?: boolean,
  ) => Promise<{ ok: boolean; contest: ContestState | null; errorIt?: string }>;
  rollRoomContestAppeal: (
    input: ContestAppealInput,
  ) => Promise<{ ok: boolean; contest: ContestState | null; errorIt?: string }>;
  awardRoomContestRibbon: (
    targetPlayerId?: string,
  ) => Promise<{ ok: boolean; ribbonName?: string; errorIt?: string }>;
  exportCurrentRoomSnapshotJson: () => string | null;
  restoreRoomFromSnapshot: (
    rawJson: string,
  ) => Promise<{ ok: boolean; error?: string; playersRestoredCount: number }>;
  giftRoomPokemonToPlayer: (
    targetPlayerId: string,
    pokemon: PokemonInstance,
    sourceLabel?: string,
  ) => Promise<{
    ok: boolean;
    destination?: GiftPokemonDestination;
    reason?: string;
  }>;
  masterUpdateRoomPlayerPokemon: (
    targetPlayerId: string,
    pokemonId: string,
    patch: MasterPlayerPokemonPatch,
    location: MasterPlayerPokemonLocation,
  ) => Promise<{
    ok: boolean;
    updatedPokemon?: PokemonInstance;
    reason?: string;
  }>;
  masterMoveRoomPlayerPokemon: (
    targetPlayerId: string,
    pokemonId: string,
    direction: 'to_pc' | 'to_team',
    options?: MasterMovePlayerPokemonOptions,
  ) => Promise<{ ok: boolean; reason?: string }>;
  masterUpdateRoomPlayerTrainer: (
    targetPlayerId: string,
    trainerPatch: MasterPlayerTrainerPatch,
  ) => Promise<{ ok: boolean; reason?: string }>;
  releasePlayerSeat: (
    targetPlayerId: string,
  ) => Promise<{ ok: boolean; reason?: string }>;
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

  unsubscribeRoom = subscribeToRoom(
    roomCode,
    (event) => {
      if (listenerSeq !== connectionSeq) return;
      const currentState = get();

      if (!event.exists || !event.data) {
        if (event.fromCache || !currentState.isOnline) {
          set({
            status: 'reconnecting',
            isFromCache: true,
          });
          return;
        }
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

      if (!event.fromCache) {
        cancelReconnectRetryTimer({ resetAttempts: true });
      }

      const remoteDoc = event.data;
      const playerId = currentState.playerId;
      const remoteSelf = remoteDoc.players?.[playerId];

      if (
        !remoteSelf &&
        playerId !== remoteDoc.hostId &&
        !event.fromCache &&
        currentState.isOnline
      ) {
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

      // Anti-echo + merge per campo su edit locali pendenti + idratazione iniziale completa
      const wasHydratedRemoteSelf = currentState.hasHydratedRemoteSelf;
      let nextHasHydratedRemoteSelf = wasHydratedRemoteSelf;
      let matchedPendingPatchId = false;
      if (!remoteSelf) {
        cancelPendingLocalSync({ clearDirty: true });
        lastSentSelfSnapshot = null;
        nextHasHydratedRemoteSelf = false;
      } else if (!wasHydratedRemoteSelf) {
        cancelPendingLocalSync({ clearDirty: true });
        lastSentSelfSnapshot = null;
        if (remoteSelf.lastPatchId) {
          lastAppliedRemotePatchId = remoteSelf.lastPatchId;
        }
        nextHasHydratedRemoteSelf = true;
        applyRemotePlayerSnapshotToGameStore(remoteSelf);
      } else if (remoteSelf.lastPatchId) {
        if (pendingPatchIds.has(remoteSelf.lastPatchId)) {
          matchedPendingPatchId = true;
          lastAppliedRemotePatchId = remoteSelf.lastPatchId;
          if (!event.hasPendingWrites && !event.fromCache) {
            for (const id of pendingPatchIds) {
              pendingPatchIds.delete(id);
              if (id === remoteSelf.lastPatchId) break;
            }
          } else if (!event.hasPendingWrites) {
            pendingPatchIds.delete(remoteSelf.lastPatchId);
          }
        } else if (remoteSelf.lastPatchId !== lastAppliedRemotePatchId) {
          lastAppliedRemotePatchId = remoteSelf.lastPatchId;
          const hasLocalPending = hasPendingOrInFlightLocalSync();
          if (hasLocalPending) {
            applyRemotePlayerSnapshotToGameStore(
              remoteSelf,
              getProtectedLocalFields(),
            );
          } else {
            applyRemotePlayerSnapshotToGameStore(remoteSelf);
          }
        }
      }

      // P4-M09: Alla conferma server senza scritture pendenti, svuota eventuali patchId coalesced
      // solo se non c'è un flush in volo e non ci sono patch più recenti ancora in attesa di conferma
      if (
        !event.hasPendingWrites &&
        !event.fromCache &&
        activeLocalSyncFlushPromise === null
      ) {
        if (!matchedPendingPatchId) {
          pendingPatchIds.clear();
        }
        if (pendingPatchIds.size === 0) {
          lastSentSelfSnapshot = null;
        }
      }

      const nextStatus: RoomConnectionStatus =
        !currentState.isOnline || event.fromCache
          ? 'reconnecting'
          : 'connected';

      const authoritativeRole: RoomRole = deriveAuthoritativeRoomRole(
        remoteDoc,
        playerId,
      );
      const hostAuthMismatch = hasHostAuthUidMismatch(
        remoteDoc,
        playerId,
        getCurrentAuthUid(),
      );

      useGameStore
        .getState()
        .setActiveMasterRequest(normalizeMasterRequest(remoteDoc.masterRequest));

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
        isFromCache: event.fromCache,
        hasHydratedRemoteSelf: nextHasHydratedRemoteSelf,
        hostAuthMismatch,
        status: nextStatus,
        errorMessage: null,
      });

      if (
        !event.fromCache &&
        currentState.isOnline &&
        nextHasHydratedRemoteSelf &&
        hasPendingLocalSync &&
        syncDebounceTimer === null
      ) {
        void flushPendingLocalSync(get, set);
      }
    },
    (err) => {
      if (listenerSeq !== connectionSeq) return;
      const unrecoverable = isUnrecoverableListenerError(err);
      const errorText = formatFirestoreError(err);
      if (unrecoverable) {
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
      set({
        status: 'reconnecting',
        errorMessage: errorText,
      });

      if (get().isOnline && get().roomCode === roomCode) {
        scheduleReconnectRetry(roomCode, listenerSeq, set, get);
      }
    },
  );

  // Local -> Remote auto-sync (debounced field-level diff update of players.{playerId})
  unsubscribeLocalStore = useGameStore.subscribe((state, prevState) => {
    if (suppressLocalSync) return;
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
        requireReclaimConfirmation?: boolean;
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
      requireReclaimConfirmation: options?.requireReclaimConfirmation,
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

    const self = roomDoc.players[effectiveId];

    useGameStore.getState().enterLiveSession({
      team: self?.team ?? [],
      pcBox: normalizePcBox(self?.pcBox),
      trainerName: self?.trainerName ?? localTrainer.name,
      trainerRank: self?.trainerRank ?? localTrainer.rank,
      money: self?.money,
      inventory: self?.inventory,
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

export type RoomMapMutationScope =
  | { kind: 'master' }
  | { kind: 'ping' }
  | { kind: 'player_token'; mapId: string; tokenId: string };

class MapMutationGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MapMutationGuardError';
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

function isPokemonOwnedByPlayer(
  state: RoomStoreState,
  refId: string | null | undefined,
): boolean {
  if (!refId) return false;
  const playerId = state.playerId;
  if (!playerId) return false;
  if (refId.startsWith(`${playerId}:`)) {
    return refId.length > playerId.length + 1;
  }
  const ownTeam = state.roomDoc?.players?.[playerId]?.team ?? [];
  if (!refId.includes(':') && ownTeam.some((p) => p.instanceId === refId)) {
    return true;
  }
  return false;
}

function isPokemonInPlayerTeam(
  state: RoomStoreState,
  refOrInstanceId: string | null | undefined,
): boolean {
  if (!refOrInstanceId) return false;
  const playerId = state.playerId;
  if (!playerId) return false;
  const ownTeam = state.roomDoc?.players?.[playerId]?.team ?? [];
  if (refOrInstanceId.startsWith(`${playerId}:`)) {
    const instanceId = refOrInstanceId.slice(playerId.length + 1);
    return Boolean(instanceId) && ownTeam.some((p) => p.instanceId === instanceId);
  }
  if (!refOrInstanceId.includes(':')) {
    return ownTeam.some((p) => p.instanceId === refOrInstanceId);
  }
  return false;
}

const PLAYER_NON_OWNED_COMBAT_SAFE_KEYS: ReadonlyArray<keyof PokemonInstance> = [
  'currentHp',
  'currentWill',
  'lethalDamage',
  'lethalDamageStabilized',
  'statuses',
  'flinched',
  'trappedRounds',
  'choiceLockedMoveId',
  'chargingMove',
  'outOfRange',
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
];

function restrictToBattleSafePokemonFields(
  prev: PokemonInstance,
  candidate: PokemonInstance,
): PokemonInstance {
  const next: PokemonInstance = { ...prev };
  for (const key of PLAYER_NON_OWNED_COMBAT_SAFE_KEYS) {
    if (key in candidate) {
      if (candidate[key] === undefined) {
        delete next[key];
      } else {
        (next as unknown as Record<string, unknown>)[key] = candidate[key];
      }
    }
  }
  return next;
}

function isAllowedPlayerSideSwitchIds(
  state: RoomStoreState,
  prevIds: readonly string[],
  nextIds: readonly string[],
): boolean {
  if (nextIds.length !== prevIds.length) return false;
  for (let i = 0; i < prevIds.length; i += 1) {
    if (prevIds[i] === nextIds[i]) continue;
    if (
      !isPokemonOwnedByPlayer(state, prevIds[i]) ||
      !isPokemonOwnedByPlayer(state, nextIds[i])
    ) {
      return false;
    }
  }
  return true;
}

function isAllowedPlayerBattlefieldPatch(
  state: RoomStoreState,
  patch: Partial<BattlefieldState>,
): boolean {
  if (state.role === 'master') return true;
  const definedKeys = (Object.keys(patch) as (keyof BattlefieldState)[]).filter(
    (k) => patch[k] !== undefined,
  );
  if (definedKeys.length === 0) return false;

  const arena = state.roomDoc?.arena;
  const currentBf = arena?.battlefield;

  // 1. Scoped self-switch slot updates (allySideIds / foeSideIds replacing own Pokémon)
  const isSideSwitchOnly = definedKeys.every(
    (k) => k === 'allySideIds' || k === 'foeSideIds',
  );
  if (isSideSwitchOnly) {
    if (
      patch.allySideIds !== undefined &&
      !isAllowedPlayerSideSwitchIds(
        state,
        currentBf?.allySideIds ?? [],
        patch.allySideIds,
      )
    ) {
      return false;
    }
    if (
      patch.foeSideIds !== undefined &&
      !isAllowedPlayerSideSwitchIds(
        state,
        currentBf?.foeSideIds ?? [],
        patch.foeSideIds,
      )
    ) {
      return false;
    }
    return true;
  }

  // 2. Scoped self-owned attackerTransform (and matching transformsByRefId entry) updates
  const isAttackerTransformOnly =
    definedKeys.includes('attackerTransform') &&
    definedKeys.every(
      (k) => k === 'attackerTransform' || k === 'transformsByRefId',
    );
  if (isAttackerTransformOnly) {
    const attackerId = arena?.attackerId ?? null;
    if (!attackerId || !isPokemonOwnedByPlayer(state, attackerId)) {
      return false;
    }
    if (patch.transformsByRefId !== undefined) {
      const prevMap = currentBf?.transformsByRefId ?? {};
      const nextMap = patch.transformsByRefId ?? {};
      const allKeys = new Set([
        ...Object.keys(prevMap),
        ...Object.keys(nextMap),
      ]);
      for (const refKey of allKeys) {
        if (refKey === attackerId) continue;
        if (
          JSON.stringify(prevMap[refKey] ?? null) !==
          JSON.stringify(nextMap[refKey] ?? null)
        ) {
          return false;
        }
      }
    }
    return true;
  }

  return false;
}

function canPlayerResolvePendingReactionPrompt(
  state: RoomStoreState,
  prompt: PendingReactionPrompt | undefined,
): boolean {
  if (state.role === 'master') return true;
  if (!prompt) return false;
  const permission = canUserRespondToPendingReaction({
    prompt,
    isLive: true,
    isMaster: false,
    localPlayerId: state.playerId,
  });
  return permission.canRespond;
}

function isPokemonRefAllowedForPlayer(
  state: RoomStoreState,
  refId: string,
): boolean {
  if (state.role === 'master') return true;
  if (isPokemonOwnedByPlayer(state, refId)) return true;

  const roomDoc = state.roomDoc;
  const arena = roomDoc?.arena;
  if (!arena) return false;
  if (arena.attackerId === refId || arena.defenderId === refId) return true;

  const bf = arena.battlefield;
  if (bf) {
    if (bf.selectedTargetIds?.includes(refId)) return true;
    if (bf.allySideIds?.includes(refId)) return true;
    if (bf.foeSideIds?.includes(refId)) return true;
    if (bf.extraAttackerIds?.includes(refId)) return true;
    if (bf.extraDefenderIds?.includes(refId)) return true;
  }

  if (arena.turnTracker?.entries?.some((e) => e.refId === refId)) {
    return true;
  }

  if (
    arena.pendingReaction &&
    (arena.pendingReaction.attackerRefId === refId ||
      arena.pendingReaction.defenderRefId === refId)
  ) {
    return true;
  }

  if (
    arena.pendingReactions?.some(
      (r) => r.attackerRefId === refId || r.defenderRefId === refId,
    )
  ) {
    return true;
  }

  return false;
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

export function selectPersistedRoomState(state: RoomStoreState) {
  return {
    playerId: state.playerId,
    savedRoomCode: state.savedRoomCode,
    savedRole: state.savedRole,
    savedRoomTrainerName: state.savedRoomTrainerName,
  };
}

export const useRoomStore = create<RoomStoreState>()(
  persist(
    (set, get) => ({
      playerId: generatePlayerId(),
      savedRoomCode: null,
      savedRole: null,
      savedRoomTrainerName: null,

      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
      isFromCache: false,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      hasHydratedRemoteSelf: false,
      hostAuthMismatch: false,
      errorMessage: null,
      pendingNameConflict: null,

      clearError: () => set({ errorMessage: null }),
      clearPendingNameConflict: () => set({ pendingNameConflict: null }),

      setOnlineStatus: (online) => {
        const cur = get();
        if (!online) {
          cancelReconnectRetryTimer();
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
          const { roomCode, roomDoc } = await createLiveRoom({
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
        const { roomCode, playerId, status, hasHydratedRemoteSelf } = get();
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
        if (roomCode) {
          await leaveLiveRoom(roomCode, playerId).catch(() => {});
        }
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
            suppressLocalSync = true;
            try {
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
            } finally {
              suppressLocalSync = false;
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
        if (!isPokemonRefAllowedForPlayer(current, refId)) {
          set({ errorMessage: OWNERSHIP_ONLY_ERROR });
          return false;
        }
        const isOwnedTarget =
          current.role === 'master' || isPokemonOwnedByPlayer(current, refId);
        if (refId.startsWith(`${current.playerId}:`) || !refId.includes(':')) {
          const flushRes = await flushPendingLocalSync(get, set);
          if (!flushRes.ok) return false;
        }
        return runRoomMutation(get, set, async (roomCode) => {
          const patchId = generatePatchId();
          const rawFn =
            typeof updater === 'function'
              ? updater
              : (p: PokemonInstance) => ({ ...p, ...updater });
          const fn = isOwnedTarget
            ? rawFn
            : (p: PokemonInstance) =>
                restrictToBattleSafePokemonFields(p, rawFn(p));
          await patchRoomPokemonTransaction(roomCode, refId, fn, patchId);
        });
      },

      setRoomAttacker: async (refId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (state.role !== 'master') {
          if (state.roomDoc?.arena?.battleStatus !== 'active') {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return false;
          }
          if (!isPokemonOwnedByPlayer(state, refId)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return false;
          }
        }
        return runRoomMutation(get, set, async (roomCode) => {
          await updateRoomFieldsTransaction(roomCode, {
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
          });
        });
      },

      setRoomDefender: async (refId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (state.role !== 'master') {
          if (state.roomDoc?.arena?.battleStatus !== 'active') {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return false;
          }
          if (!isPokemonOwnedByPlayer(state, refId)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return false;
          }
        }
        return runRoomMutation(get, set, async (roomCode) => {
          await updateRoomFieldsTransaction(roomCode, {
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
          });
        });
      },

      swapRoomCombatants: async () => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await swapRoomCombatantsTransaction(roomCode);
        });
      },

      setRoomActionNumber: async (side, actionNum) => {
        await runRoomMutation(get, set, async (roomCode) => {
          const clamped = Math.min(5, Math.max(1, actionNum));
          const key =
            side === 'attacker'
              ? 'arena.attackerActionNumber'
              : 'arena.defenderActionNumber';
          await updateRoomFieldsTransaction(roomCode, { [key]: clamped });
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
          await updateRoomFieldsTransaction(roomCode, {
            [`arena.${modKey}.${key}`]: clamped,
            [`arena.${chanKey}.${key}`]: {
              buff: Math.max(0, clamped),
              debuff: Math.max(0, -clamped),
            },
          });
        });
      },

      applyRoomMoveStatChange: async (side, key, delta) => {
        const state = get();
        if (!state.roomCode) {
          return { changed: false, netValue: 0, buff: 0, debuff: 0 };
        }
        try {
          const res = await applyRoomMoveStatChangeTransaction(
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
            await updateRoomFieldsTransaction(roomCode, {
              'arena.attackerModifiers': {},
              'arena.attackerModifierChannels': {},
            });
          } else {
            await updateRoomFieldsTransaction(roomCode, {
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
          await advanceRoomRoundTransaction(roomCode);
        });
      },

      startRoomArenaBattle: async (format) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          await updateRoomFieldsTransaction(roomCode, {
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
          await updateRoomFieldsTransaction(roomCode, {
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
          await updateRoomTurnTrackerTransaction(roomCode, params);
        });
      },

      adjustRoomCombatantActions: async (refId, options) => {
        const state = get();
        if (!state.roomCode) return null;
        if (
          state.role !== 'master' &&
          !isPokemonOwnedByPlayer(state, refId) &&
          refId !== `trainer:${state.playerId}`
        ) {
          set({ errorMessage: OWNERSHIP_ONLY_ERROR });
          return null;
        }
        try {
          const next = await adjustRoomCombatantActionCountTransaction(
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
        await runRoomMutation(get, set, async (roomCode) => {
          await setRoomPendingReactionTransaction(roomCode, prompt, logEntry);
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
          if (!canPlayerResolvePendingReactionPrompt(state, prompt)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return null;
          }
        }
        try {
          const res = await resolveRoomPendingReactionTransaction(
            state.roomCode,
            reactionId,
            resolution,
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

      setRoomPendingReactions: async (prompts, logEntry) => {
        const state = get();
        if (!state.roomCode) return null;
        try {
          const res = await setRoomPendingReactionsTransaction(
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
          if (!canPlayerResolvePendingReactionPrompt(state, prompt)) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return null;
          }
        }
        try {
          const res = await resolveRoomPendingReactionByIdTransaction(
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
          const res = await clearRoomPendingReactionsTransaction(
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
          const res = await setRoomBattleFormationTransaction(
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
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return null;
        const patchId = generatePatchId();
        try {
          const res = await commitRoomMultiTargetCombatHitTransaction(
            state.roomCode,
            payload,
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
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return null;
        const patchId = generatePatchId();
        try {
          const res = await deployRoomMultiKoReplacementsTransaction(
            state.roomCode,
            payload,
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
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return null;
        const patchId = generatePatchId();
        try {
          const res = await commitRoomCombatHitResolutionTransaction(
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

      enqueueRoomEntryAbilityPrompts: async (prompts) => {
        const state = get();
        if (!state.roomCode) return [];
        try {
          const res = await enqueueRoomEntryAbilityPromptsTransaction(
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
          const res = await dismissRoomEntryAbilityPromptTransaction(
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
          const res = await applyRoomEntryAbilityPromptTransaction(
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
          const res = await deployRoomNpcReplacementTransaction(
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
          const res = await completeRoomBattleWithRewardsTransaction(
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
          await updateRoomFields(roomCode, { weather });
        });
      },

      setRoomSceneClock: async (patch) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          return setRoomSceneClockTransaction(roomCode, patch);
        });
      },

      updateRoomBattlefield: async (patch) => {
        const state = get();
        if (!state.roomCode) return;
        if (!isAllowedPlayerBattlefieldPatch(state, patch)) {
          set({ errorMessage: MASTER_ONLY_ERROR });
          return;
        }
        await runRoomMutation(get, set, async (roomCode) => {
          await updateRoomBattlefieldTransaction(roomCode, patch);
        });
      },

      patchRoomMasterBattleOptions: async (patch) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          await patchRoomMasterBattleOptionsService(roomCode, patch);
        });
      },

      setRoomDefenseMode: async (defenseMode) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await updateRoomFields(roomCode, { defenseMode });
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
          await updateRoomFieldsTransaction(roomCode, payload);
        });
      },

      appendRoomLog: async (kind, text) => {
        return runRoomMutation(get, set, async (roomCode) => {
          await appendRoomCombatLogTransaction(roomCode, kind, text);
        });
      },

      sendRoomMasterRequest: async (input) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        const request = createMasterActionRequest(input);
        return runRoomMutation(get, set, async (roomCode) => {
          return sendRoomMasterRequestTransaction(roomCode, request);
        });
      },

      completeRoomMasterRequest: async (outcome) => {
        const { playerId, roomDoc } = get();
        const request = normalizeMasterRequest(roomDoc?.masterRequest);
        if (!request) return;
        const name =
          roomDoc?.players?.[playerId]?.trainerName ??
          useGameStore.getState().trainer.name;
        await runRoomMutation(get, set, async (roomCode) => {
          await completeRoomMasterRequestTransaction(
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
          return clearRoomMasterRequestTransaction(roomCode);
        });
      },

      clearRoomLog: async () => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await updateRoomFieldsTransaction(roomCode, { 'arena.combatLog': [] });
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
          const res = await addRoomCaughtPokemonTransaction(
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
        try {
          const res = await claimRoomCapturedWildTransaction(
            state.roomCode,
            effectiveTargetId,
            {
              fallbackWildInstanceId: options?.fallbackWildInstanceId,
              fallbackWildRefId: options?.fallbackWildRefId,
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
          const res = await depositRoomPokemonToPcBoxTransaction(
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
          const res = await withdrawRoomPokemonFromPcBoxTransaction(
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
        try {
          const res = await swapRoomTeamWithPcBoxTransaction(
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
          const res = await removeRoomPcBoxPokemonTransaction(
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
          const res = await updateRoomPcBoxPokemonTransaction(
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
          return saveWildBatchToRoomTransaction(roomCode, pokemons);
        });
      },

      removeRoomWild: async (instanceId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          const targetRef = makeCombatantRef('wild', instanceId);
          return mutateRoomWildRosterTransaction(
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

      sendRoomWildToArena: async (pokemon) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          const actorName =
            useGameStore.getState().trainer.name.trim() || 'Master';
          return sendWildToRoomArenaTransaction(roomCode, pokemon, actorName);
        });
      },

      setRoomInitiativeOrder: async (order, activeTurnIndex = 0) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await updateRoomFields(roomCode, {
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
          await updateRoomFields(roomCode, { hideEnemyDetails: hidden });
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
          const res = await grantRoomGroupRewardTransaction(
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
          const res = await runRoomGroupRestTransaction(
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
          return saveRoomNpcTrainerTransaction(roomCode, npc);
        });
      },

      removeRoomNpcTrainer: async (npcId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requireMasterRole(state, set)) return false;
        return runRoomMutation(get, set, async (roomCode) => {
          return removeRoomNpcTrainerTransaction(roomCode, npcId);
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
        try {
          const res = await transferRoomItemTransaction(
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
        try {
          const res = await transferRoomMoneyTransaction(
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
          const res = await tradeRoomPokemonTransaction(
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
          const res = await applyRoomVitaminTransaction(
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
          const res = await applyRoomMedicineTransaction(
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
          !isPokemonInPlayerTeam(state, payload.targetRefId)
        ) {
          set({ errorMessage: OWNERSHIP_ONLY_ERROR });
          return { ok: false, messageIt: OWNERSHIP_ONLY_ERROR };
        }
        const effectivePayload: RoomBagItemPayload =
          state.role === 'master'
            ? payload
            : {
                ...payload,
                consumeFromBag: true,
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
          const res = await applyBagItemInRoomTransaction(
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
          const res = await evolveRoomPokemonTransaction(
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
          return { ok: false, messageIt: msg };
        }
      },

      // --- v3.0.0 Blocco 3.0-C ---
      applyRoomBatonPassSwitch: async (payload) => {
        const state = get();
        if (!state.roomCode) return false;
        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;
        const patchId = generatePatchId();
        try {
          const res = await applyRoomBatonPassSwitchTransaction(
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
        try {
          const res = await recordRoomBallFetchTransaction(state.roomCode, refId);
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
          const res = await markRoomPokedexTransaction(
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
          const res = await markRoomPokedexTransaction(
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
          const res = await awardRoomPlayerBadgeTransaction(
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
          const res = await awardRoomPlayerRibbonTransaction(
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

      startRoomExtendedCheck: async (input) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requireMasterRole(state, set)) return null;
        try {
          const res = await startRoomExtendedCheckTransaction(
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
        try {
          const res = await submitRoomExtendedCheckContributionTransaction(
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
          const res = await advanceRoomExtendedCheckRoundTransaction(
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
          const res = await closeRoomExtendedCheckTransaction(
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
          await clearRoomExtendedCheckTransaction(state.roomCode);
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
          const res = await runRoomManualNewDayTickTransaction(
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
          const res = await applyRoomPokemonCenterHealTransaction(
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
          const res = await addRoomEggTransaction(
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
          const res = await removeRoomEggTransaction(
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
          const res = await adjustRoomEggDaysTransaction(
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
          const res = await hatchRoomEggTransaction(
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
          const res = await saveRoomCampaignJournalTransaction(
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

      mutateRoomMapState: async (mutator, scope = { kind: 'master' }) => {
        const state = get();
        if (!state.roomCode) return false;

        if (scope.kind === 'master') {
          if (!requireMasterRole(state, set)) return false;
        } else if (scope.kind === 'player_token' && state.role !== 'master') {
          if (!state.playerId) {
            set({ errorMessage: OWNERSHIP_ONLY_ERROR });
            return false;
          }
          if (state.roomDoc?.mapState) {
            const currentMapState = normalizeRoomMapState(state.roomDoc.mapState);
            const candidate = normalizeRoomMapState(
              mutator(currentMapState, state.roomDoc),
            );
            const preCheck = validateAndApplyPlayerTokenMutation(
              currentMapState,
              candidate,
              scope.mapId,
              scope.tokenId,
              state.playerId,
            );
            if (!preCheck.ok) {
              set({ errorMessage: preCheck.reason });
              return false;
            }
          }
        }

        const flushRes = await flushPendingLocalSync(get, set);
        if (!flushRes.ok) return false;

        const guardedMutator = (
          prev: RoomMapState,
          doc: RoomDocument,
        ): RoomMapState => {
          if (state.role === 'master') {
            return mutator(prev, doc);
          }
          if (scope.kind === 'ping') {
            const candidate = mutator(prev, doc);
            return applyGuardedPlayerPingMutation(prev, candidate);
          }
          if (scope.kind === 'player_token') {
            const candidate = normalizeRoomMapState(mutator(prev, doc));
            const res = validateAndApplyPlayerTokenMutation(
              prev,
              candidate,
              scope.mapId,
              scope.tokenId,
              state.playerId,
            );
            if (!res.ok) {
              throw new MapMutationGuardError(res.reason);
            }
            return res.nextState;
          }
          throw new MapMutationGuardError(MASTER_ONLY_ERROR);
        };

        try {
          const res = await mutateRoomMapStateTransaction(
            state.roomCode,
            guardedMutator,
          );
          if (res && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res !== null;
        } catch (err) {
          set({
            errorMessage:
              err instanceof MapMutationGuardError
                ? err.message
                : formatFirestoreError(err),
          });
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
          const res = await setRoomActiveContestTransaction(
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
        }
        try {
          const res = await rollRoomContestIntroTransaction(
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
        }
        try {
          const res = await rollRoomContestAppealTransaction(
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
          const res = await awardRoomContestRibbonTransaction(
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
        return exportLiveRoomSnapshotJson(state.roomDoc);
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
        const parsed = parseLiveRoomSnapshotJson(rawJson);
        if (!parsed.ok) {
          return { ok: false, error: parsed.error, playersRestoredCount: 0 };
        }
        cancelPendingLocalSync({ clearDirty: true });
        while (activeLocalSyncFlushPromise) {
          try {
            await activeLocalSyncFlushPromise;
          } catch {
            // Ignora errori di un flush in corso: il restore sovrascriverà lo stato della stanza.
          }
        }
        cancelPendingLocalSync({ clearDirty: true });
        pendingPatchIds.clear();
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
          const res = await restoreRoomFromSnapshotTransaction(
            state.roomCode,
            parsed.snapshot,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          const msg = formatFirestoreError(err);
          set({ errorMessage: msg });
          return { ok: false, error: msg, playersRestoredCount: 0 };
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
          const res = await giftRoomPokemonToPlayerTransaction(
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
          const res = await masterUpdateRoomPlayerPokemonTransaction(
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
          const res = await masterMoveRoomPlayerPokemonTransaction(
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
          const res = await masterUpdateRoomPlayerTrainerTransaction(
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
          const res = await releaseRoomPlayerSeatTransaction(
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
    }),
    {
      name: 'pokerole-3-room-session-v1',
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: selectPersistedRoomState,
    },
  ),
);
