import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  createDefaultTurnTracker,
  normalizePokedexTracker,
  type BatonPassPayload,
  type ContestAppealInput,
  type CreateExtendedCheckInput,
  type GroupRewardPayload,
} from '../engine';
import type {
  ArenaState,
  CampaignJournalState,
  CombatLogEntry,
  ContestState,
  DefenseRuleMode,
  DetailedStatModifiers,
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
  SceneClock,
  StatModifiers,
  TrainerBadge,
  TurnTrackerState,
  WeatherId,
} from '../types';
import { useGameStore } from './useGameStore';
import {
  createMasterActionRequest,
  exportLiveRoomSnapshotJson,
  generatePatchId,
  generatePlayerId,
  makeCombatantRef,
  normalizeMasterRequest,
  normalizePcBox,
  normalizeRoomCode,
  parseLiveRoomSnapshotJson,
  type ApplyEntryAbilityOptions,
  type BattleFormationPayload,
  type CaughtPokemonDestination,
  type CombatHitResolutionPayload,
  type CompleteBattleWithRewardsPayload,
  type DeployNpcReplacementPayload,
  type GiftPokemonDestination,
  type InitiativeEntry,
  type MasterPlayerPokemonLocation,
  type MasterPlayerTrainerPatch,
  type MultiKoReplacementsPayload,
  type MultiTargetCombatHitPayload,
  type ResolvePendingReactionByIdInput,
  type RoomConnectionStatus,
  type RoomDocument,
  type RoomEvolutionPayload,
  type RoomLiveBattleState,
  type RoomNameConflict,
  type RoomRole,
  type RoomVitaminPayload,
} from '../services/roomHelpers';
import {
  MASTER_NAME_RESERVED_ERROR,
  addRoomCaughtPokemonTransaction,
  addRoomEggTransaction,
  adjustRoomCombatantActionCountTransaction,
  advanceRoomExtendedCheckRoundTransaction,
  advanceRoomRoundTransaction,
  appendRoomCombatLogTransaction,
  applyRoomBatonPassSwitchTransaction,
  applyRoomEntryAbilityPromptTransaction,
  applyRoomMoveStatChangeTransaction,
  applyRoomPokemonCenterHealTransaction,
  applyRoomVitaminTransaction,
  awardRoomContestRibbonTransaction,
  awardRoomPlayerBadgeTransaction,
  awardRoomPlayerRibbonTransaction,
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
  dismissRoomEntryAbilityPromptTransaction,
  enqueueRoomEntryAbilityPromptsTransaction,
  evolveRoomPokemonTransaction,
  formatFirestoreError,
  giftRoomPokemonToPlayerTransaction,
  grantRoomGroupRewardTransaction,
  hatchRoomEggTransaction,
  joinLiveRoom,
  leaveLiveRoom,
  markRoomPokedexTransaction,
  masterMoveRoomPlayerPokemonTransaction,
  masterUpdateRoomPlayerPokemonTransaction,
  masterUpdateRoomPlayerTrainerTransaction,
  mutateRoomWildRosterTransaction,
  patchRoomMasterBattleOptions as patchRoomMasterBattleOptionsService,
  patchRoomPokemonTransaction,
  recordRoomBallFetchTransaction,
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
  updateRoomPcBoxPokemonTransaction,
  updateRoomTurnTrackerTransaction,
  withdrawRoomPokemonFromPcBoxTransaction,
  type UpdateRoomTurnTrackerParams,
} from '../services/roomService';

let unsubscribeRoom: (() => void) | null = null;
let unsubscribeLocalStore: (() => void) | null = null;
let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;
const pendingPatchIds = new Set<string>();
let lastAppliedRemotePatchId: string | null = null;
let suppressLocalSync = false;

function cancelPendingLocalSync(): void {
  if (syncDebounceTimer !== null) {
    clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }
}

export function applyRemotePlayerSnapshotToGameStore(remoteSelf: {
  trainerName?: string;
  trainerRank?: RankId;
  team: PokemonInstance[];
  pcBox?: PokemonInstance[];
  money?: number;
  inventory?: Record<string, number>;
  megaCharges?: number;
  pokedex?: PokedexTracker;
  eggs?: PokemonEgg[];
  ribbons?: string[];
  badges?: number;
  badgeList?: TrainerBadge[];
}): void {
  suppressLocalSync = true;
  try {
    const localState = useGameStore.getState();
    const remotePcBox = normalizePcBox(remoteSelf.pcBox);
    const hasSelected =
      localState.selectedTeamId &&
      remoteSelf.team.some(
        (p) => p.instanceId === localState.selectedTeamId,
      );
    useGameStore.setState({
      team: remoteSelf.team,
      box: remotePcBox,
      selectedTeamId: hasSelected
        ? localState.selectedTeamId
        : (remoteSelf.team[0]?.instanceId ?? null),
      trainer: {
        ...localState.trainer,
        pcBox: remotePcBox,
        ...(remoteSelf.trainerName !== undefined
          ? { name: remoteSelf.trainerName }
          : {}),
        ...(remoteSelf.trainerRank !== undefined
          ? { rank: remoteSelf.trainerRank }
          : {}),
        ...(remoteSelf.money !== undefined ? { money: remoteSelf.money } : {}),
        ...(remoteSelf.inventory !== undefined
          ? { inventory: remoteSelf.inventory }
          : {}),
        ...(remoteSelf.megaCharges !== undefined
          ? { megaCharges: remoteSelf.megaCharges }
          : {}),
        ...(remoteSelf.pokedex !== undefined
          ? { pokedex: normalizePokedexTracker(remoteSelf.pokedex) }
          : {}),
        ...(remoteSelf.eggs !== undefined ? { eggs: remoteSelf.eggs } : {}),
        ...(remoteSelf.ribbons !== undefined
          ? { ribbons: remoteSelf.ribbons }
          : {}),
        ...(remoteSelf.badges !== undefined
          ? { badges: remoteSelf.badges }
          : {}),
        ...(remoteSelf.badgeList !== undefined
          ? { badgeList: remoteSelf.badgeList }
          : {}),
      },
    });
  } finally {
    suppressLocalSync = false;
  }
}

function teardownSubscriptions() {
  cancelPendingLocalSync();
  if (unsubscribeRoom) {
    unsubscribeRoom();
    unsubscribeRoom = null;
  }
  if (unsubscribeLocalStore) {
    unsubscribeLocalStore();
    unsubscribeLocalStore = null;
  }
  pendingPatchIds.clear();
  lastAppliedRemotePatchId = null;
}

interface RoomStoreState {
  playerId: string;
  savedRoomCode: string | null;
  savedRole: RoomRole | null;

  status: RoomConnectionStatus;
  roomCode: string | null;
  role: RoomRole | null;
  roomDoc: RoomDocument | null;
  isFromCache: boolean;
  isOnline: boolean;
  errorMessage: string | null;
  pendingNameConflict: RoomNameConflict | null;

  clearError: () => void;
  clearPendingNameConflict: () => void;
  setOnlineStatus: (online: boolean) => void;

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
  ) => Promise<void>;

  setRoomAttacker: (refId: string | null) => Promise<void>;
  setRoomDefender: (refId: string | null) => Promise<void>;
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
  resetRoomEncounter: () => Promise<void>;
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
  setRoomSceneClock: (patch: Partial<SceneClock>) => Promise<void>;
  updateRoomBattlefield: (
    patch: Partial<import('../types').BattlefieldState>,
  ) => Promise<void>;
  patchRoomMasterBattleOptions: (
    patch: Partial<MasterBattleOptions>,
  ) => Promise<void>;
  setRoomDefenseMode: (mode: DefenseRuleMode) => Promise<void>;
  updateRoomLiveBattle: (patch: Partial<RoomLiveBattleState>) => Promise<void>;
  appendRoomLog: (kind: CombatLogEntry['kind'], text: string) => Promise<void>;
  clearRoomLog: () => Promise<void>;
  sendRoomMasterRequest: (input: MasterActionRequestInput) => Promise<void>;
  completeRoomMasterRequest: (outcome?: string) => Promise<void>;
  clearRoomMasterRequest: () => Promise<void>;

  addRoomCaughtPokemon: (
    pokemon: PokemonInstance,
    targetPlayerId?: string,
  ) => Promise<{
    ok: boolean;
    destination?: CaughtPokemonDestination;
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

  addRoomWild: (pokemon: PokemonInstance) => Promise<void>;
  removeRoomWild: (instanceId: string) => Promise<void>;
  sendRoomWildToArena: (pokemon: PokemonInstance) => Promise<void>;

  setRoomInitiativeOrder: (
    order: InitiativeEntry[],
    activeTurnIndex?: number,
  ) => Promise<void>;
  setRoomHideEnemyDetails: (hidden: boolean) => Promise<void>;
  grantRoomPlayerReward: (
    targetPlayerId: string,
    reward: { moneyDelta?: number; itemId?: string; itemQty?: number },
  ) => Promise<void>;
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
  saveRoomNpcTrainer: (npc: NpcTrainer) => Promise<void>;
  removeRoomNpcTrainer: (npcId: string) => Promise<void>;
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
  clearRoomExtendedCheck: () => Promise<void>;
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
  setRoomActiveContest: (
    contest: ContestState | null,
  ) => Promise<ContestState | null>;
  rollRoomContestIntro: (
    participantId: string,
    bonusDice?: number,
    advancePhaseWhenAllDone?: boolean,
  ) => Promise<ContestState | null>;
  rollRoomContestAppeal: (
    input: ContestAppealInput,
  ) => Promise<ContestState | null>;
  awardRoomContestRibbon: (
    targetPlayerId?: string,
  ) => Promise<{ ok: boolean; ribbonName?: string }>;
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
    patch: Partial<PokemonInstance>,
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
  ) => Promise<{ ok: boolean; reason?: string }>;
  masterUpdateRoomPlayerTrainer: (
    targetPlayerId: string,
    trainerPatch: MasterPlayerTrainerPatch,
  ) => Promise<{ ok: boolean; reason?: string }>;
}

function attachRoomListeners(
  roomCode: string,
  set: (partial: Partial<RoomStoreState>) => void,
  get: () => RoomStoreState,
) {
  if (unsubscribeRoom) {
    unsubscribeRoom();
    unsubscribeRoom = null;
  }
  if (unsubscribeLocalStore) {
    unsubscribeLocalStore();
    unsubscribeLocalStore = null;
  }

  unsubscribeRoom = subscribeToRoom(
    roomCode,
    (event) => {
      if (!event.exists || !event.data) {
        teardownSubscriptions();
        useGameStore.getState().exitLiveSession();
        set({
          status: 'error',
          roomCode: null,
          role: null,
          savedRoomCode: null,
          savedRole: null,
          roomDoc: null,
          isFromCache: false,
          errorMessage:
            'La stanza non esiste più o è stata chiusa. La tua squadra locale è al sicuro.',
        });
        return;
      }

      const remoteDoc = event.data;
      const currentState = get();
      const playerId = currentState.playerId;
      const remoteSelf = remoteDoc.players?.[playerId];

      // Anti-echo: sync remote changes targeting our own team only if they didn't originate here
      if (!remoteSelf) {
        cancelPendingLocalSync();
      } else if (remoteSelf.lastPatchId) {
        if (pendingPatchIds.has(remoteSelf.lastPatchId)) {
          lastAppliedRemotePatchId = remoteSelf.lastPatchId;
          if (!event.hasPendingWrites) {
            pendingPatchIds.delete(remoteSelf.lastPatchId);
          }
        } else if (remoteSelf.lastPatchId !== lastAppliedRemotePatchId) {
          cancelPendingLocalSync();
          lastAppliedRemotePatchId = remoteSelf.lastPatchId;
          applyRemotePlayerSnapshotToGameStore(remoteSelf);
        }
      }

      const nextStatus: RoomConnectionStatus = !currentState.isOnline
        ? 'reconnecting'
        : event.fromCache && !currentState.roomDoc
          ? 'reconnecting'
          : 'connected';

      const authoritativeRole: RoomRole =
        remoteDoc.hostId === playerId || remoteSelf?.role === 'master'
          ? 'master'
          : 'player';

      useGameStore
        .getState()
        .setActiveMasterRequest(normalizeMasterRequest(remoteDoc.masterRequest));

      set({
        roomDoc: remoteDoc,
        role: authoritativeRole,
        ...(currentState.savedRole !== authoritativeRole
          ? { savedRole: authoritativeRole }
          : {}),
        isFromCache: event.fromCache,
        status: nextStatus,
        errorMessage: null,
      });
    },
    (err) => {
      set({
        status: get().isOnline ? 'error' : 'reconnecting',
        errorMessage: formatFirestoreError(err),
      });
    },
  );

  // Local -> Remote auto-sync (debounced partial update of players.{playerId})
  unsubscribeLocalStore = useGameStore.subscribe((state, prevState) => {
    if (suppressLocalSync) return;
    const teamChanged = state.team !== prevState.team;
    const boxChanged = state.box !== prevState.box;
    const trainerChanged =
      state.trainer.name !== prevState.trainer.name ||
      state.trainer.rank !== prevState.trainer.rank ||
      state.trainer.money !== prevState.trainer.money ||
      state.trainer.inventory !== prevState.trainer.inventory ||
      state.trainer.megaCharges !== prevState.trainer.megaCharges ||
      state.trainer.pokedex !== prevState.trainer.pokedex ||
      state.trainer.eggs !== prevState.trainer.eggs ||
      state.trainer.ribbons !== prevState.trainer.ribbons ||
      state.trainer.badges !== prevState.trainer.badges ||
      state.trainer.badgeList !== prevState.trainer.badgeList;
    if (!teamChanged && !boxChanged && !trainerChanged) return;

    if (syncDebounceTimer !== null) {
      clearTimeout(syncDebounceTimer);
    }

    syncDebounceTimer = setTimeout(() => {
      syncDebounceTimer = null;
      const roomState = get();
      if (
        !roomState.roomCode ||
        !roomState.roomDoc ||
        !roomState.roomDoc.players?.[roomState.playerId] ||
        (roomState.status !== 'connected' && roomState.status !== 'reconnecting')
      ) {
        return;
      }

      const freshGame = useGameStore.getState();
      const patchId = generatePatchId();
      pendingPatchIds.add(patchId);
      const existingJoinedAt =
        roomState.roomDoc.players[roomState.playerId]?.joinedAt ?? Date.now();
      const now = Date.now();

      void syncPlayerEntry(roomState.roomCode, {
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
        joinedAt: existingJoinedAt,
        updatedAt: now,
        lastPatchId: patchId,
      }).catch((err) => {
        pendingPatchIds.delete(patchId);
        set({
          status: get().isOnline ? 'reconnecting' : 'reconnecting',
          errorMessage: formatFirestoreError(err),
        });
      });
    }, 250);
  });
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

function isPokemonRefAllowedForPlayer(
  state: RoomStoreState,
  refId: string,
): boolean {
  if (state.role === 'master') return true;
  const playerId = state.playerId;
  if (refId.startsWith(`${playerId}:`)) return true;

  const roomDoc = state.roomDoc;
  const ownTeam = roomDoc?.players?.[playerId]?.team ?? [];
  if (!refId.includes(':') && ownTeam.some((p) => p.instanceId === refId)) {
    return true;
  }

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
  fn: (roomCode: string, state: RoomStoreState) => Promise<void>,
) {
  const state = get();
  if (!state.roomCode) return;
  try {
    await fn(state.roomCode, state);
    if (get().errorMessage) {
      set({ errorMessage: null });
    }
  } catch (err) {
    set({
      errorMessage: formatFirestoreError(err),
    });
  }
}

export const useRoomStore = create<RoomStoreState>()(
  persist(
    (set, get) => ({
      playerId: generatePlayerId(),
      savedRoomCode: null,
      savedRole: null,

      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
      isFromCache: false,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      errorMessage: null,
      pendingNameConflict: null,

      clearError: () => set({ errorMessage: null }),
      clearPendingNameConflict: () => set({ pendingNameConflict: null }),

      setOnlineStatus: (online) => {
        const cur = get();
        const nextStatus: RoomConnectionStatus =
          cur.roomCode && (cur.status === 'connected' || cur.status === 'reconnecting')
            ? online
              ? 'connected'
              : 'reconnecting'
            : cur.status;
        set({ isOnline: online, status: nextStatus });
      },

      createRoom: async (trainerNameOverride) => {
        teardownSubscriptions();
        set({ status: 'connecting', errorMessage: null });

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

          const self = roomDoc.players[playerId];
          const selfPatch = self?.lastPatchId;
          if (selfPatch) {
            pendingPatchIds.add(selfPatch);
            lastAppliedRemotePatchId = selfPatch;
          }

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
          });

          set({
            status: 'connected',
            roomCode,
            role: 'master',
            savedRoomCode: roomCode,
            savedRole: 'master',
            roomDoc,
            isFromCache: false,
            errorMessage: null,
          });

          attachRoomListeners(roomCode, set, get);
          return true;
        } catch (err) {
          set({
            status: 'error',
            errorMessage: formatFirestoreError(err),
          });
          return false;
        }
      },

      joinRoom: async (rawCode, trainerNameOverride, options) => {
        teardownSubscriptions();
        set({
          status: 'connecting',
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

          if (!joinResult.ok) {
            if (joinResult.nameConflict.role === 'master') {
              set({
                status: 'error',
                pendingNameConflict: null,
                errorMessage: MASTER_NAME_RESERVED_ERROR,
              });
              return false;
            }
            set({
              status: 'disconnected',
              pendingNameConflict: joinResult.nameConflict,
              errorMessage: null,
            });
            return false;
          }

          const { roomCode, roomDoc, playerId: effectiveId } = joinResult;
          const role: RoomRole =
            roomDoc.hostId === effectiveId ||
            (joinResult.role === 'master' &&
              roomDoc.players[effectiveId]?.role === 'master')
              ? 'master'
              : 'player';

          const self = roomDoc.players[effectiveId];
          if (self?.lastPatchId) {
            pendingPatchIds.add(self.lastPatchId);
            lastAppliedRemotePatchId = self.lastPatchId;
          }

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
          });

          set({
            playerId: effectiveId,
            status: 'connected',
            roomCode,
            role,
            savedRoomCode: roomCode,
            savedRole: role,
            roomDoc,
            isFromCache: false,
            errorMessage: null,
            pendingNameConflict: null,
          });

          attachRoomListeners(roomCode, set, get);
          return true;
        } catch (err) {
          set({
            status: 'error',
            errorMessage: formatFirestoreError(err),
          });
          return false;
        }
      },

      leaveRoom: async () => {
        const { roomCode, playerId, status } = get();

        // Invia subito eventuali modifiche in attesa alla stanza (non si perdono).
        if (
          roomCode &&
          (status === 'connected' || status === 'reconnecting') &&
          syncDebounceTimer !== null
        ) {
          clearTimeout(syncDebounceTimer);
          syncDebounceTimer = null;
          const fresh = useGameStore.getState();
          const roomState = get();
          const prev = roomState.roomDoc?.players?.[playerId];
          if (prev) {
            await syncPlayerEntry(roomCode, {
              playerId,
              trainerName:
                fresh.trainer.name.trim() ||
                (roomState.role === 'master' ? 'Master' : 'Allenatore'),
              trainerRank: fresh.trainer.rank,
              role: roomState.role ?? 'player',
              team: fresh.team,
              pcBox: fresh.box,
              money: fresh.trainer.money,
              inventory: fresh.trainer.inventory,
              megaCharges: fresh.trainer.megaCharges,
              pokedex: fresh.trainer.pokedex,
              eggs: fresh.trainer.eggs,
              ribbons: fresh.trainer.ribbons,
              badges: fresh.trainer.badges,
              badgeList: fresh.trainer.badgeList,
              joinedAt: prev.joinedAt ?? Date.now(),
              updatedAt: Date.now(),
              lastPatchId: generatePatchId(),
            }).catch(() => {});
          }
        }

        teardownSubscriptions();

        set({
          status: 'disconnected',
          roomCode: null,
          role: null,
          savedRoomCode: null,
          savedRole: null,
          roomDoc: null,
          isFromCache: false,
          errorMessage: null,
        });

        // Ripristina la sessione locale (squadra e profilo da localStorage)
        useGameStore.getState().exitLiveSession();

        // Ensure local Arena fallback IDs remain valid offline
        const local = useGameStore.getState();
        const localTeamIds = new Set(local.team.map((p) => p.instanceId));
        const localWildIds = new Set(local.wildRoster.map((w) => w.instanceId));
        const allLocalIds = new Set([...localTeamIds, ...localWildIds]);

        if (
          (local.arena.attackerId && !allLocalIds.has(local.arena.attackerId)) ||
          (local.arena.defenderId && !allLocalIds.has(local.arena.defenderId))
        ) {
          useGameStore.setState({
            arena: {
              ...local.arena,
              attackerId: local.team[0]?.instanceId ?? null,
              defenderId:
                local.wildRoster[0]?.instanceId ??
                local.team[1]?.instanceId ??
                null,
            },
          });
        }

        // I dati della stanza su Firestore restano intatti.
        if (roomCode) {
          await leaveLiveRoom(roomCode, playerId).catch(() => {});
        }
      },

      reconnectSavedRoom: async () => {
        const { savedRoomCode, savedRole, status, isOnline } = get();
        if (!savedRoomCode || status === 'connected' || status === 'connecting') {
          return;
        }
        const normalized = normalizeRoomCode(savedRoomCode);
        if (!isOnline) {
          const gameState = useGameStore.getState();
          if (!gameState.liveBackup) {
            suppressLocalSync = true;
            try {
              gameState.enterLiveSession({
                team: [],
                pcBox: [],
                trainerName: gameState.trainer.name,
                trainerRank: gameState.trainer.rank,
                pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
                eggs: [],
                ribbons: [],
                badges: 0,
                badgeList: [],
              });
            } finally {
              suppressLocalSync = false;
            }
          }
          set({
            status: 'reconnecting',
            roomCode: normalized,
            role: savedRole ?? 'player',
          });
          attachRoomListeners(normalized, set, get);
          return;
        }

        const ok = await get().joinRoom(normalized);
        if (!ok && get().status === 'error') {
          // If the saved room was deleted cleanly, return quietly to offline mode
          const msg = get().errorMessage ?? '';
          if (msg.includes('Stanza non trovata')) {
            set({
              status: 'disconnected',
              roomCode: null,
              role: null,
              savedRoomCode: null,
              savedRole: null,
              roomDoc: null,
              errorMessage: null,
            });
          }
        }
      },

      updateRoomPokemon: async (refId, updater) => {
        const current = get();
        if (!current.roomCode) return;
        if (!isPokemonRefAllowedForPlayer(current, refId)) {
          set({ errorMessage: OWNERSHIP_ONLY_ERROR });
          return;
        }
        if (refId.startsWith(`${current.playerId}:`) || !refId.includes(':')) {
          cancelPendingLocalSync();
        }
        await runRoomMutation(get, set, async (roomCode) => {
          const patchId = generatePatchId();
          const fn =
            typeof updater === 'function'
              ? updater
              : (p: PokemonInstance) => ({ ...p, ...updater });
          await patchRoomPokemonTransaction(roomCode, refId, fn, patchId);
        });
      },

      setRoomAttacker: async (refId) => {
        await runRoomMutation(get, set, async (roomCode) => {
          await updateRoomFields(roomCode, {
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
          });
        });
      },

      setRoomDefender: async (refId) => {
        await runRoomMutation(get, set, async (roomCode) => {
          await updateRoomFields(roomCode, {
            'arena.defenderId': refId,
            'arena.defenderModifiers': {},
            'arena.defenderModifierChannels': {},
            'arena.defenderActionNumber': 1,
            'liveBattle.accuracyResult': null,
            'liveBattle.reactionResult': null,
            'liveBattle.damageResult': null,
            'liveBattle.damageApplied': false,
            'liveBattle.effectsApplied': false,
            'liveBattle.captureResult': null,
          });
        });
      },

      swapRoomCombatants: async () => {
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
          await updateRoomFields(roomCode, { [key]: clamped });
        });
      },

      setRoomModifier: async (side, key, value) => {
        await runRoomMutation(get, set, async (roomCode, state) => {
          const modKey =
            side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
          const chanKey =
            side === 'attacker'
              ? 'attackerModifierChannels'
              : 'defenderModifierChannels';
          const clamped = Math.min(3, Math.max(-3, value));
          const existingChannels: DetailedStatModifiers =
            state.roomDoc?.arena?.[chanKey] ?? {};
          await updateRoomFields(roomCode, {
            [`arena.${modKey}.${key}`]: clamped,
            [`arena.${chanKey}.${key}`]: {
              buff: Math.max(0, clamped),
              debuff: Math.max(0, -clamped),
            },
            ...(Object.keys(existingChannels).length === 0
              ? {}
              : {}),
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
        await runRoomMutation(get, set, async (roomCode) => {
          if (side === 'attacker') {
            await updateRoomFields(roomCode, {
              'arena.attackerModifiers': {},
              'arena.attackerModifierChannels': {},
            });
          } else {
            await updateRoomFields(roomCode, {
              'arena.defenderModifiers': {},
              'arena.defenderModifierChannels': {},
            });
          }
        });
      },

      advanceRoomRound: async () => {
        await runRoomMutation(get, set, async (roomCode) => {
          await advanceRoomRoundTransaction(roomCode);
        });
      },

      resetRoomEncounter: async () => {
        await runRoomMutation(get, set, async (roomCode) => {
          await updateRoomFields(roomCode, {
            'arena.round': 1,
            'arena.attackerActionNumber': 1,
            'arena.defenderActionNumber': 1,
            'arena.attackerModifiers': {},
            'arena.defenderModifiers': {},
            'arena.attackerModifierChannels': {},
            'arena.defenderModifierChannels': {},
            'arena.turnTracker': createDefaultTurnTracker(1),
            'arena.pendingReaction': null,
            'arena.pendingReactions': [],
            'arena.battlefield.selectedTargetIds': [],
            'arena.battlefield.activeRedirections': [],
            'arena.activeNpcTrainerId': null,
            'arena.pendingEntryAbilities': [],
            'liveBattle.sceneIgnoredPain': {},
            'liveBattle.attackerInit': null,
            'liveBattle.defenderInit': null,
            'liveBattle.accuracyResult': null,
            'liveBattle.reactionResult': null,
            'liveBattle.damageResult': null,
            'liveBattle.damageApplied': false,
            'liveBattle.effectsApplied': false,
            'liveBattle.captureResult': null,
            'liveBattle.throwRollResult': null,
          });
        });
      },

      setRoomTurnTracker: async (params) => {
        await runRoomMutation(get, set, async (roomCode) => {
          await updateRoomTurnTrackerTransaction(roomCode, params);
        });
      },

      adjustRoomCombatantActions: async (refId, options) => {
        const state = get();
        if (!state.roomCode) return null;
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
        cancelPendingLocalSync();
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
        cancelPendingLocalSync();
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
        cancelPendingLocalSync();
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
        cancelPendingLocalSync();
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
        cancelPendingLocalSync();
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
        cancelPendingLocalSync();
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
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await setRoomSceneClockTransaction(roomCode, patch);
        });
      },

      updateRoomBattlefield: async (patch) => {
        await runRoomMutation(get, set, async (roomCode) => {
          await updateRoomBattlefieldTransaction(roomCode, patch);
        });
      },

      patchRoomMasterBattleOptions: async (patch) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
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
          await updateRoomFields(roomCode, payload);
        });
      },

      appendRoomLog: async (kind, text) => {
        await runRoomMutation(get, set, async (roomCode) => {
          await appendRoomCombatLogTransaction(roomCode, kind, text);
        });
      },

      sendRoomMasterRequest: async (input) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        const request = createMasterActionRequest(input);
        await runRoomMutation(get, set, async (roomCode) => {
          await sendRoomMasterRequestTransaction(roomCode, request);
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
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await clearRoomMasterRequestTransaction(roomCode);
        });
      },

      clearRoomLog: async () => {
        await runRoomMutation(get, set, async (roomCode) => {
          await updateRoomFields(roomCode, { 'arena.combatLog': [] });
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
          cancelPendingLocalSync();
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
          cancelPendingLocalSync();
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
          cancelPendingLocalSync();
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
          cancelPendingLocalSync();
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
          cancelPendingLocalSync();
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
          cancelPendingLocalSync();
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
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await mutateRoomWildRosterTransaction(roomCode, (prevWild) => ({
            nextWild: [pokemon, ...prevWild.slice(0, 14)],
          }));
        });
      },

      removeRoomWild: async (instanceId) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          const targetRef = makeCombatantRef('wild', instanceId);
          await mutateRoomWildRosterTransaction(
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
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          const actorName =
            useGameStore.getState().trainer.name.trim() || 'Master';
          await sendWildToRoomArenaTransaction(roomCode, pokemon, actorName);
        });
      },

      setRoomInitiativeOrder: async (order, activeTurnIndex = 0) => {
        await runRoomMutation(get, set, async (roomCode) => {
          await updateRoomFields(roomCode, {
            initiativeOrder: order,
            activeTurnIndex,
          });
        });
      },

      setRoomHideEnemyDetails: async (hidden) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await updateRoomFields(roomCode, { hideEnemyDetails: hidden });
        });
      },

      grantRoomPlayerReward: async (targetPlayerId, reward) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await get().grantRoomGroupReward([targetPlayerId], reward);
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
          cancelPendingLocalSync();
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
        if (!requireMasterRole(state, set)) {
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
          cancelPendingLocalSync();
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
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await saveRoomNpcTrainerTransaction(roomCode, npc);
        });
      },

      removeRoomNpcTrainer: async (npcId) => {
        const state = get();
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        await runRoomMutation(get, set, async (roomCode) => {
          await removeRoomNpcTrainerTransaction(roomCode, npcId);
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
          cancelPendingLocalSync();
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
          cancelPendingLocalSync();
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
        if (!requirePlayerOwnership(state, set, playerAId)) {
          return { ok: false, errorIt: OWNERSHIP_ONLY_ERROR };
        }
        if (playerAId === state.playerId || playerBId === state.playerId) {
          cancelPendingLocalSync();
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
        if (payload.targetPlayerId === state.playerId) {
          cancelPendingLocalSync();
        }
        const patchId = generatePatchId();
        try {
          const res = await applyRoomVitaminTransaction(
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

      evolveRoomPokemon: async (payload) => {
        const state = get();
        if (!state.roomCode) {
          return { ok: false, messageIt: 'Non connesso a una Stanza Live.' };
        }
        if (!requirePlayerOwnership(state, set, payload.targetPlayerId)) {
          return { ok: false, messageIt: OWNERSHIP_ONLY_ERROR };
        }
        if (payload.targetPlayerId === state.playerId) {
          cancelPendingLocalSync();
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
        cancelPendingLocalSync();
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
          cancelPendingLocalSync();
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
          cancelPendingLocalSync();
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
          cancelPendingLocalSync();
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
          cancelPendingLocalSync();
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
        if (!state.roomCode) return;
        if (!requireMasterRole(state, set)) return;
        try {
          await clearRoomExtendedCheckTransaction(state.roomCode);
          if (get().errorMessage) {
            set({ errorMessage: null });
          }
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
        }
      },

      runRoomManualNewDayTick: async (payload) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requireMasterRole(state, set)) return null;
        if (payload.targetPlayerIds.includes(state.playerId)) {
          cancelPendingLocalSync();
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
          cancelPendingLocalSync();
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
        if (targetPlayerId === state.playerId) {
          cancelPendingLocalSync();
        }
        const patchId = generatePatchId();
        try {
          const res = await addRoomEggTransaction(
            state.roomCode,
            targetPlayerId,
            input,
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

      removeRoomEgg: async (targetPlayerId, eggId) => {
        const state = get();
        if (!state.roomCode) return false;
        if (!requirePlayerOwnership(state, set, targetPlayerId)) {
          return false;
        }
        if (targetPlayerId === state.playerId) {
          cancelPendingLocalSync();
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

      hatchRoomEgg: async (targetPlayerId, eggId, species, movesMap) => {
        const state = get();
        if (!state.roomCode) return { ok: false, reason: 'Nessuna stanza attiva.' };
        if (!requirePlayerOwnership(state, set, targetPlayerId)) {
          return { ok: false, reason: OWNERSHIP_ONLY_ERROR };
        }
        if (targetPlayerId === state.playerId) {
          cancelPendingLocalSync();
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

      setRoomActiveContest: async (contest) => {
        const state = get();
        if (!state.roomCode) return null;
        if (!requireMasterRole(state, set)) return null;
        try {
          const res = await setRoomActiveContestTransaction(
            state.roomCode,
            contest,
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

      rollRoomContestIntro: async (participantId, bonusDice, advancePhaseWhenAllDone) => {
        const state = get();
        if (!state.roomCode) return null;
        try {
          const res = await rollRoomContestIntroTransaction(
            state.roomCode,
            participantId,
            {
              bonusDice,
              advancePhaseWhenAllDone,
            },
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

      rollRoomContestAppeal: async (input) => {
        const state = get();
        if (!state.roomCode) return null;
        try {
          const res = await rollRoomContestAppealTransaction(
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

      awardRoomContestRibbon: async (targetPlayerId) => {
        const state = get();
        if (!state.roomCode) return { ok: false };
        if (!requireMasterRole(state, set)) return { ok: false };
        if (!targetPlayerId || targetPlayerId === state.playerId) {
          cancelPendingLocalSync();
        }
        const patchId = generatePatchId();
        try {
          const res = await awardRoomContestRibbonTransaction(
            state.roomCode,
            targetPlayerId,
            patchId,
          );
          if (res.ok && get().errorMessage) {
            set({ errorMessage: null });
          }
          return res;
        } catch (err) {
          set({ errorMessage: formatFirestoreError(err) });
          return { ok: false };
        }
      },

      exportCurrentRoomSnapshotJson: () => {
        const doc = get().roomDoc;
        if (!doc) return null;
        return exportLiveRoomSnapshotJson(doc);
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
        cancelPendingLocalSync();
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
          cancelPendingLocalSync();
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
          cancelPendingLocalSync();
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
          cancelPendingLocalSync();
        }
        try {
          const res = await masterMoveRoomPlayerPokemonTransaction(
            state.roomCode,
            targetPlayerId,
            pokemonId,
            direction,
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
          cancelPendingLocalSync();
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
    }),
    {
      name: 'pokerole-3-room-session-v1',
      partialize: (state) => ({
        playerId: state.playerId,
        savedRoomCode: state.savedRoomCode,
        savedRole: state.savedRole,
      }),
    },
  ),
);
