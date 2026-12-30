import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getAppPersistedStorage } from './persistedStorage';
import {
  normalizePokedexTracker,
  normalizeTrainer,
  sanitizeOpenPotionUnits,
} from '../engine/trainerNormalize';
import type { CaptureAttemptResult } from '../engine/capture';
import type { BatonPassPayload } from '../engine/moveFormulas';
import type { ContestAppealInput } from '../engine/contests';
import type { CreateExtendedCheckInput } from '../engine/outOfCombat';
import type { GroupRewardPayload } from '../engine/items';
import type {
  ArenaState,
  BattleFormat,
  BattlefieldState,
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
  MapHotspot,
  MapToken,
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
  RoomMapScene,
  RoomMapState,
  SceneClock,
  StatModifiers,
  TerrainTileKind,
  TrainerBadge,
  TurnTrackerState,
  WeatherId,
} from '../types';
import { useGameStore } from './useGameStore';
import {
  extractTrainerSheetFromTrainer,
  generatePlayerId,
  type InitiativeEntry,
  type RoomConnectionStatus,
  type RoomDocument,
  type RoomLiveBattleState,
  type RoomNameConflict,
  type RoomPlayerEntry,
  type RoomPlayerTrainerSheet,
  type RoomRole,
} from '../services/roomHelpers/shared';
import {
  normalizePcBox,
  normalizeRoomPlayerTrainerSheet,
} from '../services/roomHelpers/normalize';
import type { BattleFormationPayload } from '../services/roomHelpers/scene';
import type { ApplyEntryAbilityOptions } from '../services/roomHelpers/combatAbilities';
import type { ResolvePendingReactionByIdInput } from '../services/roomHelpers/combatReactions';
import type {
  CombatHitResolutionPayload,
  CombatantSwitchPayload,
  CompleteBattleWithRewardsPayload,
  DeployNpcReplacementPayload,
  EndRoundCommitPayload,
  MultiKoReplacementsPayload,
  MultiTargetCombatHitPayload,
} from '../services/roomHelpers/combat';
import type {
  MasterMovePlayerPokemonOptions,
  MasterPlayerPokemonLocation,
  MasterPlayerPokemonPatch,
  MasterPlayerTrainerPatch,
} from '../services/roomHelpers/masterEdit';
import type {
  AttemptWildCaptureInput,
  CaughtPokemonDestination,
  ClaimCapturedWildOptions,
  GiftPokemonDestination,
} from '../services/roomHelpers/players';
import type {
  RoomBagItemPayload,
  RoomEvolutionPayload,
  RoomMedicineTreatmentPayload,
  RoomVitaminPayload,
} from '../services/roomHelpers/progression';
import type {
  MapSceneMetadataPatch,
  MapTokenPatch,
} from '../services/roomHelpers/map';
import type {
  LinkedMapSheetMutation,
  PlayerSyncDataField,
  SendWildToRoomArenaOptions,
  UpdateRoomTurnTrackerParams,
} from '../services/roomService';
import type { LiveRoomRuntimeActions } from './liveRoomRuntime';

type LiveRoomRuntimeModule = typeof import('./liveRoomRuntime');

let suppressLocalSync = false;

export function isLocalSyncSuppressed(): boolean {
  return suppressLocalSync;
}

export function runWithSuppressedLocalSync<T>(fn: () => T): T {
  const prev = suppressLocalSync;
  suppressLocalSync = true;
  try {
    return fn();
  } finally {
    suppressLocalSync = prev;
  }
}

export function applyRemotePlayerSnapshotToGameStore(
  remoteSelf: {
    trainerName?: string;
    trainerRank?: RankId;
    team?: PokemonInstance[];
    pcBox?: PokemonInstance[];
    money?: number;
    inventory?: Record<string, number>;
    openPotionUnits?: Record<string, number>;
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
  runWithSuppressedLocalSync(() => {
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
    const remoteZMoveUsedToday =
      shouldApply('trainerSheet') && remoteSelf.trainerSheet !== undefined
        ? Boolean(remoteSelf.trainerSheet.zMoveUsedToday)
        : undefined;
    const effectiveRank =
      shouldApply('trainerRank') && remoteSelf.trainerRank !== undefined
        ? remoteSelf.trainerRank
        : localState.trainer.rank;
    const nextTrainerSheetFields = normalizedRemoteSheet
      ? {
          ...extractTrainerSheetFromTrainer(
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
          ),
          zMoveUsedToday: remoteZMoveUsedToday ?? false,
        }
      : undefined;

    const sanitizedRemoteOpenPotions = sanitizeOpenPotionUnits(
      remoteSelf.openPotionUnits,
    );
    const shouldSyncOpenPotions =
      shouldApply('openPotionUnits') &&
      (remoteSelf.openPotionUnits !== undefined ||
        (shouldApply('inventory') && remoteSelf.inventory !== undefined));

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
      ...(shouldSyncOpenPotions && sanitizedRemoteOpenPotions !== undefined
        ? { openPotionUnits: sanitizedRemoteOpenPotions }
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
    if (shouldSyncOpenPotions && sanitizedRemoteOpenPotions === undefined) {
      delete nextTrainer.openPotionUnits;
    }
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
  });
}

export interface SwitchRoomArenaSlotsParams {
  attackerId: string | null;
  defenderId?: string | null;
  attackerModifiers?: StatModifiers;
  attackerModifierChannels?: DetailedStatModifiers;
  defenderModifiers?: StatModifiers;
  defenderModifierChannels?: DetailedStatModifiers;
  modifiersByRefId?: Record<string, StatModifiers>;
  modifierChannelsByRefId?: Record<string, DetailedStatModifiers>;
  turnTracker?: TurnTrackerState;
}

export type MapAssetLoadStatus = 'loading' | 'loaded' | 'error';

export interface RoomStoreState {
  playerId: string;
  savedRoomCode: string | null;
  savedRole: RoomRole | null;
  savedRoomTrainerName: string | null;

  status: RoomConnectionStatus;
  roomCode: string | null;
  role: RoomRole | null;
  roomDoc: RoomDocument | null;
  mapAssetUrlsById: Record<string, string>;
  mapAssetStatusById: Record<string, MapAssetLoadStatus>;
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

  setRoomAttacker: (
    refId: string | null,
    battlefieldPatch?: Partial<BattlefieldState>,
  ) => Promise<boolean>;
  setRoomDefender: (
    refId: string | null,
    battlefieldPatch?: Partial<BattlefieldState>,
  ) => Promise<boolean>;
  switchRoomArenaSlots: (
    params: SwitchRoomArenaSlotsParams,
  ) => Promise<boolean>;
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
  setRoomModifiersBatch: (
    side: 'attacker' | 'defender',
    modifiers: StatModifiers,
    channels?: DetailedStatModifiers,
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
  startRoomArenaBattle: (format?: BattleFormat) => Promise<boolean>;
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
  commitRoomCombatantSwitch: (
    payload: CombatantSwitchPayload,
  ) => Promise<{
    nextArena: ArenaState;
  } | null>;
  commitRoomEndRound: (
    payload: EndRoundCommitPayload,
  ) => Promise<{
    nextArena: ArenaState;
    nextWeather: WeatherId;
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
  updateRoomBattlefield: (patch: Partial<BattlefieldState>) => Promise<void>;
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
  attemptRoomWildCapture: (
    input: AttemptWildCaptureInput,
    options?: { speciesMap?: Record<string, PokemonSpecies> },
  ) => Promise<{
    ok: boolean;
    captureResult?: CaptureAttemptResult;
    ballFetchNote?: string | null;
    ballFetchTriggeredRefId?: string | null;
    inventoryChanged?: boolean;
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
  sendRoomWildToArena: (
    pokemon: PokemonInstance,
    options?: SendWildToRoomArenaOptions,
  ) => Promise<boolean>;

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
  awardRoomPlayersBadge: (
    targetPlayerIds: readonly string[],
    badgeName: string,
  ) => Promise<{
    ok: boolean;
    updatedPlayerIds: string[];
    addedPlayerIds: string[];
    missingPlayerIds: string[];
  }>;
  awardRoomPlayerRibbon: (
    targetPlayerId: string,
    ribbonName: string,
  ) => Promise<{ ok: boolean; added: boolean; totalRibbons: number }>;
  awardRoomPlayersRibbon: (
    targetPlayerIds: readonly string[],
    ribbonName: string,
  ) => Promise<{
    ok: boolean;
    updatedPlayerIds: string[];
    addedPlayerIds: string[];
    missingPlayerIds: string[];
  }>;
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
      allowMasterOverride?: boolean;
    },
  ) => Promise<{
    healedPlayerIds: string[];
    totalHealedCount: number;
    warningsIt: string[];
  } | null>;
  addRoomEgg: (
    targetPlayerId: string,
    input: { speciesId?: string; label: string; totalDays?: number; notes?: string },
  ) => Promise<PokemonEgg | null>;
  addRoomEggs: (
    targetPlayerIds: readonly string[],
    input: { speciesId?: string; label: string; totalDays?: number; notes?: string },
  ) => Promise<{
    ok: boolean;
    addedEggsByPlayerId: Record<string, PokemonEgg>;
    addedPlayerIds: string[];
    missingPlayerIds: string[];
    reason?: string;
  }>;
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
  setRoomActiveMap: (mapId: string) => Promise<boolean>;
  ensureRoomMapAssetLoaded: (assetId: string) => Promise<string | null>;
  upsertRoomMapScene: (
    scene: RoomMapScene,
    options?: { setActive?: boolean },
  ) => Promise<boolean>;
  patchRoomMapScene: (
    mapId: string,
    patch: MapSceneMetadataPatch,
  ) => Promise<boolean>;
  removeRoomMapScene: (mapId: string) => Promise<boolean>;
  toggleRoomMapTerrainCell: (
    mapId: string,
    col: number,
    row: number,
    terrainKind: TerrainTileKind | null,
  ) => Promise<boolean>;
  setRoomMapFogEnabled: (
    mapId: string,
    fogEnabled: boolean,
  ) => Promise<boolean>;
  toggleRoomMapFogCell: (
    mapId: string,
    col: number,
    row: number,
    mode: 'cover' | 'reveal',
  ) => Promise<boolean>;
  setRoomMapFogCells: (
    mapId: string,
    fogCells: readonly string[],
    fogEnabled?: boolean,
  ) => Promise<boolean>;
  upsertRoomMapHotspot: (
    mapId: string,
    hotspot: MapHotspot,
  ) => Promise<boolean>;
  removeRoomMapHotspot: (
    mapId: string,
    hotspotId: string,
  ) => Promise<boolean>;
  advanceRoomMapTurn: () => Promise<boolean>;
  stepRoomMapTurnBackward: () => Promise<boolean>;
  setRoomActiveMapTurn: (tokenId: string | null) => Promise<boolean>;
  resetRoomMapTurns: () => Promise<boolean>;
  moveRoomMapToken: (
    mapId: string,
    tokenId: string,
    x: number,
    y: number,
    options?: { snapOverride?: boolean },
  ) => Promise<boolean>;
  patchRoomMapToken: (
    mapId: string,
    tokenId: string,
    patch: MapTokenPatch,
  ) => Promise<boolean>;
  patchRoomMapTokenWithSheet: (
    mapId: string,
    tokenId: string,
    tokenPatch: MapTokenPatch,
    sheetMutation: LinkedMapSheetMutation,
  ) => Promise<{ ok: boolean; reason?: string }>;
  upsertRoomMapToken: (mapId: string, token: MapToken) => Promise<boolean>;
  upsertRoomMapTokensBatch: (
    mapId: string,
    tokens: readonly MapToken[],
  ) => Promise<boolean>;
  removeRoomMapToken: (mapId: string, tokenId: string) => Promise<boolean>;
  clearRoomMapTokens: (mapId: string) => Promise<boolean>;
  sendRoomMapPing: (
    mapId: string,
    x: number,
    y: number,
    senderName: string,
    color?: string,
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
  exportRoomSnapshot: () => Promise<{
    json: string;
    missingAssetIds: string[];
  } | null>;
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

const MASTER_ONLY_ERROR = 'Azione consentita solo al Master della stanza.';
export const LIVE_ROOM_RUNTIME_LOAD_ERROR =
  'Impossibile caricare il modulo Stanza Live. Verifica la connessione di rete e riprova.';

let loadedRuntimeModule: LiveRoomRuntimeModule | null = null;
let loadedRuntimeActions: LiveRoomRuntimeActions | null = null;
let runtimeModulePromise: Promise<LiveRoomRuntimeModule> | null = null;

export async function loadLiveRoomRuntime(): Promise<LiveRoomRuntimeModule> {
  if (loadedRuntimeModule) return loadedRuntimeModule;
  if (runtimeModulePromise) return runtimeModulePromise;

  runtimeModulePromise = import('./liveRoomRuntime')
    .then((mod) => {
      loadedRuntimeModule = mod;
      return mod;
    })
    .catch((err: unknown) => {
      runtimeModulePromise = null;
      throw err;
    });

  return runtimeModulePromise;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    a === null ||
    b === null
  ) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(objB, key)) return false;
    if (!deepEqual(objA[key], objB[key])) return false;
  }
  return true;
}

function reuseIfEqual<T>(prevValue: T, nextValue: T): T {
  return deepEqual(prevValue, nextValue) ? prevValue : nextValue;
}

function reconcilePlayerEntry(
  prev: RoomPlayerEntry | undefined,
  next: RoomPlayerEntry,
): RoomPlayerEntry {
  if (!prev) return next;
  if (Object.is(prev, next)) return prev;

  const team = reuseIfEqual(prev.team, next.team);
  const pcBox = reuseIfEqual(prev.pcBox, next.pcBox);
  const eggs = reuseIfEqual(prev.eggs, next.eggs);
  const pokedex = reuseIfEqual(prev.pokedex, next.pokedex);
  const trainerSheet = reuseIfEqual(prev.trainerSheet, next.trainerSheet);
  const inventory = reuseIfEqual(prev.inventory, next.inventory);
  const openPotionUnits = reuseIfEqual(
    prev.openPotionUnits,
    next.openPotionUnits,
  );
  const ribbons = reuseIfEqual(prev.ribbons, next.ribbons);
  const badgeList = reuseIfEqual(prev.badgeList, next.badgeList);

  const subFieldsIdentical =
    Object.is(team, prev.team) &&
    Object.is(pcBox, prev.pcBox) &&
    Object.is(eggs, prev.eggs) &&
    Object.is(pokedex, prev.pokedex) &&
    Object.is(trainerSheet, prev.trainerSheet) &&
    Object.is(inventory, prev.inventory) &&
    Object.is(openPotionUnits, prev.openPotionUnits) &&
    Object.is(ribbons, prev.ribbons) &&
    Object.is(badgeList, prev.badgeList);

  if (subFieldsIdentical) {
    const prevKeys = Object.keys(prev) as Array<keyof RoomPlayerEntry>;
    const nextKeys = Object.keys(next) as Array<keyof RoomPlayerEntry>;
    if (prevKeys.length === nextKeys.length) {
      let allEqual = true;
      for (const key of prevKeys) {
        if (!Object.prototype.hasOwnProperty.call(next, key)) {
          allEqual = false;
          break;
        }
        if (
          key === 'team' ||
          key === 'pcBox' ||
          key === 'eggs' ||
          key === 'pokedex' ||
          key === 'trainerSheet' ||
          key === 'inventory' ||
          key === 'openPotionUnits' ||
          key === 'ribbons' ||
          key === 'badgeList'
        ) {
          continue;
        }
        if (!deepEqual(prev[key], next[key])) {
          allEqual = false;
          break;
        }
      }
      if (allEqual) return prev;
    }
  }

  if (
    team === next.team &&
    pcBox === next.pcBox &&
    eggs === next.eggs &&
    pokedex === next.pokedex &&
    trainerSheet === next.trainerSheet &&
    inventory === next.inventory &&
    openPotionUnits === next.openPotionUnits &&
    ribbons === next.ribbons &&
    badgeList === next.badgeList
  ) {
    return next;
  }

  const mergedEntry: RoomPlayerEntry = { ...next, team };
  if ('pcBox' in next) mergedEntry.pcBox = pcBox;
  if ('eggs' in next) mergedEntry.eggs = eggs;
  if ('pokedex' in next) mergedEntry.pokedex = pokedex;
  if ('trainerSheet' in next) mergedEntry.trainerSheet = trainerSheet;
  if ('inventory' in next) mergedEntry.inventory = inventory;
  if ('openPotionUnits' in next) mergedEntry.openPotionUnits = openPotionUnits;
  if ('ribbons' in next) mergedEntry.ribbons = ribbons;
  if ('badgeList' in next) mergedEntry.badgeList = badgeList;
  return mergedEntry;
}

function reconcileRoomMapState(
  prev: RoomMapState | undefined,
  next: RoomMapState | undefined,
): RoomMapState | undefined {
  if (!prev || !next || Object.is(prev, next)) return next;

  const prevMapsById = new Map<string, RoomMapScene>();
  for (const scene of prev.maps) {
    prevMapsById.set(scene.id, scene);
  }

  let mapsIdentical = prev.maps.length === next.maps.length;
  const reconciledMaps = next.maps.map((nextScene, index) => {
    const prevScene = prevMapsById.get(nextScene.id);
    const scene = prevScene ? reuseIfEqual(prevScene, nextScene) : nextScene;
    if (mapsIdentical && !Object.is(prev.maps[index], scene)) {
      mapsIdentical = false;
    }
    return scene;
  });

  const maps = mapsIdentical ? prev.maps : reconciledMaps;
  const ping = reuseIfEqual(prev.ping, next.ping);

  if (
    mapsIdentical &&
    Object.is(ping, prev.ping) &&
    Object.is(prev.activeMapId, next.activeMapId) &&
    Object.is(prev.activeTurnTokenId, next.activeTurnTokenId) &&
    Object.is(prev.round, next.round) &&
    Object.is(prev.updatedAt, next.updatedAt) &&
    Object.keys(prev).length === Object.keys(next).length &&
    Object.keys(prev).every((key) => Object.prototype.hasOwnProperty.call(next, key))
  ) {
    return prev;
  }

  const merged: RoomMapState = { ...next, maps };
  if ('ping' in next) merged.ping = ping;
  return merged;
}

function reconcilePlayersRecord(
  prev: Record<string, RoomPlayerEntry> | undefined,
  next: Record<string, RoomPlayerEntry>,
): Record<string, RoomPlayerEntry> {
  if (!prev) return next;
  if (Object.is(prev, next)) return prev;

  const nextKeys = Object.keys(next);
  const prevKeys = Object.keys(prev);
  let allSame = nextKeys.length === prevKeys.length;
  const reconciled: Record<string, RoomPlayerEntry> = {};

  for (const [key, rawNextEntry] of Object.entries(next)) {
    const prevEntry = Object.prototype.hasOwnProperty.call(prev, key)
      ? prev[key]
      : undefined;
    const nextEntry = reconcilePlayerEntry(prevEntry, rawNextEntry);
    reconciled[key] = nextEntry;
    if (!Object.is(prevEntry, nextEntry)) {
      allSame = false;
    }
  }

  return allSame ? prev : reconciled;
}

/**
 * Deterministic structural-sharing reconciliation for incoming RoomDocument
 * snapshots. Unchanged top-level slices and unchanged player entries retain
 * their previous object references so narrow Zustand selectors skip
 * unnecessary React re-renders.
 */
export function reconcileRoomDocument(
  prev: RoomDocument | null,
  next: RoomDocument | null,
): RoomDocument | null {
  if (!prev || !next || Object.is(prev, next)) return next;

  const sceneClock = reuseIfEqual(prev.sceneClock, next.sceneClock);
  const arena = reuseIfEqual(prev.arena, next.arena);
  const wildRoster = reuseIfEqual(prev.wildRoster, next.wildRoster);
  const players = reconcilePlayersRecord(prev.players, next.players);
  const liveBattle = reuseIfEqual(prev.liveBattle, next.liveBattle);
  const initiativeOrder = reuseIfEqual(
    prev.initiativeOrder,
    next.initiativeOrder,
  );
  const npcRoster = reuseIfEqual(prev.npcRoster, next.npcRoster);
  const masterRequest = reuseIfEqual(prev.masterRequest, next.masterRequest);
  const extendedCheck = reuseIfEqual(prev.extendedCheck, next.extendedCheck);
  const campaignJournal = reuseIfEqual(
    prev.campaignJournal,
    next.campaignJournal,
  );
  const activeContest = reuseIfEqual(prev.activeContest, next.activeContest);
  const lastNewDayReport = reuseIfEqual(
    prev.lastNewDayReport,
    next.lastNewDayReport,
  );
  const mapState = reconcileRoomMapState(prev.mapState, next.mapState);

  const merged: RoomDocument = {
    ...next,
    arena,
    wildRoster,
    players,
    liveBattle,
  };
  if ('sceneClock' in next) merged.sceneClock = sceneClock;
  if ('initiativeOrder' in next) merged.initiativeOrder = initiativeOrder;
  if ('npcRoster' in next) merged.npcRoster = npcRoster;
  if ('masterRequest' in next) merged.masterRequest = masterRequest;
  if ('extendedCheck' in next) merged.extendedCheck = extendedCheck;
  if ('campaignJournal' in next) merged.campaignJournal = campaignJournal;
  if ('activeContest' in next) merged.activeContest = activeContest;
  if ('lastNewDayReport' in next) merged.lastNewDayReport = lastNewDayReport;
  if ('mapState' in next) merged.mapState = mapState;

  const allKeys = new Set<keyof RoomDocument>([
    ...(Object.keys(prev) as Array<keyof RoomDocument>),
    ...(Object.keys(merged) as Array<keyof RoomDocument>),
  ]);
  let allIdentical = true;
  for (const key of allKeys) {
    if (!Object.is(prev[key], merged[key])) {
      allIdentical = false;
      break;
    }
  }
  if (allIdentical) return prev;

  return merged;
}

async function getRuntimeActionsOrSetError(
  set: (partial: Partial<RoomStoreState>) => void,
  get: () => RoomStoreState,
  options?: { setErrorStatus?: boolean },
): Promise<LiveRoomRuntimeActions | null> {
  if (loadedRuntimeActions) return loadedRuntimeActions;
  try {
    const mod = await loadLiveRoomRuntime();
    if (!loadedRuntimeActions) {
      const reconcilingSet = (partial: Partial<RoomStoreState>) => {
        const cur = get();
        let nextPartial = partial;
        if (Object.prototype.hasOwnProperty.call(partial, 'roomDoc')) {
          const reconciledDoc = reconcileRoomDocument(
            cur.roomDoc,
            partial.roomDoc ?? null,
          );
          if (!Object.is(reconciledDoc, partial.roomDoc)) {
            nextPartial = { ...partial, roomDoc: reconciledDoc };
          }
        }
        const keys = Object.keys(nextPartial) as Array<keyof RoomStoreState>;
        if (
          keys.length > 0 &&
          keys.every((k) => Object.is(cur[k], nextPartial[k]))
        ) {
          return;
        }
        set(nextPartial);
      };
      loadedRuntimeActions = mod.createLiveRoomRuntimeActions(
        reconcilingSet,
        get,
      );
    }
    return loadedRuntimeActions;
  } catch (err: unknown) {
    const detail =
      err instanceof Error && err.message ? ` (${err.message})` : '';
    set({
      ...(options?.setErrorStatus ? { status: 'error' as const } : {}),
      errorMessage: `${LIVE_ROOM_RUNTIME_LOAD_ERROR}${detail}`,
    });
    return null;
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

type AsyncRuntimeActionKey = Exclude<
  keyof LiveRoomRuntimeActions,
  'setOnlineStatus' | 'exportCurrentRoomSnapshotJson'
>;

export const useRoomStore = create<RoomStoreState>()(
  persist(
    (set, get) => {
      const delegateAsync = <K extends AsyncRuntimeActionKey>(
        key: K,
        fallback: Awaited<ReturnType<LiveRoomRuntimeActions[K]>>,
        options?: { setErrorStatus?: boolean },
      ): LiveRoomRuntimeActions[K] =>
        (async (...args: Parameters<LiveRoomRuntimeActions[K]>) => {
          const runtime = await getRuntimeActionsOrSetError(set, get, options);
          if (!runtime) return fallback;
          const fn = runtime[key] as (
            ...params: Parameters<LiveRoomRuntimeActions[K]>
          ) => ReturnType<LiveRoomRuntimeActions[K]>;
          return fn(...args);
        }) as unknown as LiveRoomRuntimeActions[K];

      return {
        playerId: generatePlayerId(),
        savedRoomCode: null,
        savedRole: null,
        savedRoomTrainerName: null,

        status: 'disconnected',
        roomCode: null,
        role: null,
        roomDoc: null,
        mapAssetUrlsById: {},
        mapAssetStatusById: {},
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
            if (loadedRuntimeActions) {
              loadedRuntimeActions.setOnlineStatus(false);
              return;
            }
            loadedRuntimeModule?.cancelReconnectRetryTimer();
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

          if (loadedRuntimeActions) {
            loadedRuntimeActions.setOnlineStatus(true);
            return;
          }

          set({ isOnline: true });
          void getRuntimeActionsOrSetError(set, get).then((runtime) => {
            if (!get().isOnline) return;
            runtime?.setOnlineStatus(true);
          });
        },

        flushPendingSync: async () => {
          if (!loadedRuntimeActions) {
            return { ok: true };
          }
          return loadedRuntimeActions.flushPendingSync();
        },

        createRoom: delegateAsync('createRoom', false, {
          setErrorStatus: true,
        }),
        joinRoom: delegateAsync('joinRoom', false, {
          setErrorStatus: true,
        }),
        leaveRoom: async () => {
          const cur = get();
          if (!loadedRuntimeActions && !cur.roomCode) {
            set({
              status: 'disconnected',
              roomCode: null,
              role: null,
              savedRoomCode: null,
              savedRole: null,
              savedRoomTrainerName: null,
              roomDoc: null,
              mapAssetUrlsById: {},
              mapAssetStatusById: {},
              isFromCache: false,
              hasHydratedRemoteSelf: false,
              hostAuthMismatch: false,
              pendingNameConflict: null,
              errorMessage: null,
            });
            if (useGameStore.getState().liveBackup) {
              useGameStore.getState().exitLiveSession();
            }
            return;
          }
          const runtime = await getRuntimeActionsOrSetError(set, get);
          if (!runtime) return;
          return runtime.leaveRoom();
        },
        reconnectSavedRoom: async () => {
          const { savedRoomCode, status } = get();
          if (
            !savedRoomCode ||
            status === 'connected' ||
            status === 'connecting'
          ) {
            return;
          }
          const runtime = await getRuntimeActionsOrSetError(set, get);
          if (!runtime) return;
          return runtime.reconnectSavedRoom();
        },

        updateRoomPokemon: delegateAsync('updateRoomPokemon', false),
        setRoomAttacker: delegateAsync('setRoomAttacker', false),
        setRoomDefender: delegateAsync('setRoomDefender', false),
        switchRoomArenaSlots: delegateAsync('switchRoomArenaSlots', false),
        swapRoomCombatants: delegateAsync('swapRoomCombatants', undefined),
        setRoomActionNumber: delegateAsync('setRoomActionNumber', undefined),
        setRoomModifier: delegateAsync('setRoomModifier', undefined),
        setRoomModifiersBatch: delegateAsync(
          'setRoomModifiersBatch',
          undefined,
        ),
        applyRoomMoveStatChange: delegateAsync('applyRoomMoveStatChange', {
          changed: false,
          netValue: 0,
          buff: 0,
          debuff: 0,
        }),
        resetRoomModifiers: delegateAsync('resetRoomModifiers', undefined),
        advanceRoomRound: delegateAsync('advanceRoomRound', undefined),
        startRoomArenaBattle: delegateAsync('startRoomArenaBattle', false),
        resetRoomEncounter: delegateAsync('resetRoomEncounter', false),
        setRoomTurnTracker: delegateAsync('setRoomTurnTracker', undefined),
        adjustRoomCombatantActions: delegateAsync(
          'adjustRoomCombatantActions',
          null,
        ),
        setRoomPendingReaction: delegateAsync(
          'setRoomPendingReaction',
          undefined,
        ),
        resolveRoomPendingReaction: delegateAsync(
          'resolveRoomPendingReaction',
          null,
        ),
        setRoomPendingReactions: delegateAsync(
          'setRoomPendingReactions',
          null,
        ),
        resolveRoomPendingReactionById: delegateAsync(
          'resolveRoomPendingReactionById',
          null,
        ),
        clearRoomPendingReactions: delegateAsync(
          'clearRoomPendingReactions',
          null,
        ),
        setRoomBattleFormation: delegateAsync('setRoomBattleFormation', null),
        commitRoomMultiTargetCombatHit: delegateAsync(
          'commitRoomMultiTargetCombatHit',
          null,
        ),
        deployRoomMultiKoReplacements: delegateAsync(
          'deployRoomMultiKoReplacements',
          null,
        ),
        commitRoomCombatHitResolution: delegateAsync(
          'commitRoomCombatHitResolution',
          null,
        ),
        commitRoomCombatantSwitch: delegateAsync(
          'commitRoomCombatantSwitch',
          null,
        ),
        commitRoomEndRound: delegateAsync('commitRoomEndRound', null),
        enqueueRoomEntryAbilityPrompts: delegateAsync(
          'enqueueRoomEntryAbilityPrompts',
          [],
        ),
        dismissRoomEntryAbilityPrompt: delegateAsync(
          'dismissRoomEntryAbilityPrompt',
          [],
        ),
        applyRoomEntryAbilityPrompt: delegateAsync(
          'applyRoomEntryAbilityPrompt',
          null,
        ),
        deployRoomNpcReplacement: delegateAsync('deployRoomNpcReplacement', {
          ok: false,
          reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        completeRoomBattleWithRewards: delegateAsync(
          'completeRoomBattleWithRewards',
          null,
        ),
        setRoomWeather: delegateAsync('setRoomWeather', undefined),
        setRoomSceneClock: delegateAsync('setRoomSceneClock', false),
        updateRoomBattlefield: delegateAsync(
          'updateRoomBattlefield',
          undefined,
        ),
        patchRoomMasterBattleOptions: delegateAsync(
          'patchRoomMasterBattleOptions',
          false,
        ),
        setRoomDefenseMode: delegateAsync('setRoomDefenseMode', undefined),
        updateRoomLiveBattle: delegateAsync('updateRoomLiveBattle', undefined),
        appendRoomLog: delegateAsync('appendRoomLog', false),
        clearRoomLog: delegateAsync('clearRoomLog', undefined),
        sendRoomMasterRequest: delegateAsync('sendRoomMasterRequest', false),
        completeRoomMasterRequest: delegateAsync(
          'completeRoomMasterRequest',
          undefined,
        ),
        clearRoomMasterRequest: delegateAsync('clearRoomMasterRequest', false),

        addRoomCaughtPokemon: delegateAsync('addRoomCaughtPokemon', {
          ok: false,
          reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        attemptRoomWildCapture: delegateAsync('attemptRoomWildCapture', {
          ok: false,
          reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        claimRoomCapturedWild: delegateAsync('claimRoomCapturedWild', {
          ok: false,
          reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        depositRoomPokemonToPcBox: delegateAsync('depositRoomPokemonToPcBox', {
          ok: false,
          reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        withdrawRoomPokemonFromPcBox: delegateAsync(
          'withdrawRoomPokemonFromPcBox',
          {
            ok: false,
            reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
          },
        ),
        swapRoomTeamWithPcBox: delegateAsync('swapRoomTeamWithPcBox', {
          ok: false,
          reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        removeRoomPcBoxPokemon: delegateAsync('removeRoomPcBoxPokemon', {
          ok: false,
          reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        updateRoomPcBoxPokemon: delegateAsync('updateRoomPcBoxPokemon', {
          ok: false,
          reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),

        addRoomWild: delegateAsync('addRoomWild', false),
        saveRoomWildBatch: delegateAsync('saveRoomWildBatch', false),
        removeRoomWild: delegateAsync('removeRoomWild', false),
        sendRoomWildToArena: delegateAsync('sendRoomWildToArena', false),

        setRoomInitiativeOrder: delegateAsync(
          'setRoomInitiativeOrder',
          undefined,
        ),
        setRoomHideEnemyDetails: delegateAsync(
          'setRoomHideEnemyDetails',
          false,
        ),
        grantRoomPlayerReward: delegateAsync('grantRoomPlayerReward', false),
        grantRoomGroupReward: delegateAsync('grantRoomGroupReward', {
          affectedCount: 0,
          affectedNames: [],
        }),
        runRoomGroupRest: delegateAsync('runRoomGroupRest', {
          affectedCount: 0,
          affectedNames: [],
          totalFoodConsumed: 0,
        }),
        saveRoomNpcTrainer: delegateAsync('saveRoomNpcTrainer', false),
        removeRoomNpcTrainer: delegateAsync('removeRoomNpcTrainer', false),
        tradeRoomItem: delegateAsync('tradeRoomItem', {
          ok: false,
          errorIt: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        tradeRoomMoney: delegateAsync('tradeRoomMoney', {
          ok: false,
          errorIt: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        tradeRoomPokemon: delegateAsync('tradeRoomPokemon', {
          ok: false,
          errorIt: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        applyRoomVitaminOnPokemon: delegateAsync('applyRoomVitaminOnPokemon', {
          ok: false,
          messageIt: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        applyRoomMedicineTreatment: delegateAsync(
          'applyRoomMedicineTreatment',
          {
            ok: false,
            summaryIt: LIVE_ROOM_RUNTIME_LOAD_ERROR,
          },
        ),
        applyRoomBagItem: delegateAsync('applyRoomBagItem', {
          ok: false,
          messageIt: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        evolveRoomPokemon: delegateAsync('evolveRoomPokemon', {
          ok: false,
          messageIt: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        applyRoomBatonPassSwitch: delegateAsync(
          'applyRoomBatonPassSwitch',
          false,
        ),
        recordRoomBallFetch: delegateAsync('recordRoomBallFetch', false),
        markRoomPokedexSeen: delegateAsync('markRoomPokedexSeen', false),
        markRoomPokedexCaught: delegateAsync('markRoomPokedexCaught', false),
        awardRoomPlayerBadge: delegateAsync('awardRoomPlayerBadge', {
          ok: false,
          added: false,
          totalBadges: 0,
        }),
        awardRoomPlayersBadge: delegateAsync('awardRoomPlayersBadge', {
          ok: false,
          updatedPlayerIds: [],
          addedPlayerIds: [],
          missingPlayerIds: [],
        }),
        awardRoomPlayerRibbon: delegateAsync('awardRoomPlayerRibbon', {
          ok: false,
          added: false,
          totalRibbons: 0,
        }),
        awardRoomPlayersRibbon: delegateAsync('awardRoomPlayersRibbon', {
          ok: false,
          updatedPlayerIds: [],
          addedPlayerIds: [],
          missingPlayerIds: [],
        }),
        startRoomExtendedCheck: delegateAsync('startRoomExtendedCheck', null),
        submitRoomExtendedCheckContribution: delegateAsync(
          'submitRoomExtendedCheckContribution',
          null,
        ),
        advanceRoomExtendedCheckRound: delegateAsync(
          'advanceRoomExtendedCheckRound',
          null,
        ),
        closeRoomExtendedCheck: delegateAsync('closeRoomExtendedCheck', null),
        clearRoomExtendedCheck: delegateAsync('clearRoomExtendedCheck', false),
        runRoomManualNewDayTick: delegateAsync('runRoomManualNewDayTick', null),
        applyRoomPokemonCenterHeal: delegateAsync(
          'applyRoomPokemonCenterHeal',
          null,
        ),
        addRoomEgg: delegateAsync('addRoomEgg', null),
        addRoomEggs: delegateAsync('addRoomEggs', {
          ok: false,
          addedEggsByPlayerId: {},
          addedPlayerIds: [],
          missingPlayerIds: [],
        }),
        removeRoomEgg: delegateAsync('removeRoomEgg', false),
        adjustRoomEggDays: delegateAsync('adjustRoomEggDays', {
          ok: false,
          reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        hatchRoomEgg: delegateAsync('hatchRoomEgg', {
          ok: false,
          reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        saveRoomCampaignJournal: delegateAsync('saveRoomCampaignJournal', null),
        setRoomActiveMap: delegateAsync('setRoomActiveMap', false),
        ensureRoomMapAssetLoaded: delegateAsync(
          'ensureRoomMapAssetLoaded',
          null,
        ),
        upsertRoomMapScene: delegateAsync('upsertRoomMapScene', false),
        patchRoomMapScene: delegateAsync('patchRoomMapScene', false),
        removeRoomMapScene: delegateAsync('removeRoomMapScene', false),
        toggleRoomMapTerrainCell: delegateAsync('toggleRoomMapTerrainCell', false),
        setRoomMapFogEnabled: delegateAsync('setRoomMapFogEnabled', false),
        toggleRoomMapFogCell: delegateAsync('toggleRoomMapFogCell', false),
        setRoomMapFogCells: delegateAsync('setRoomMapFogCells', false),
        upsertRoomMapHotspot: delegateAsync('upsertRoomMapHotspot', false),
        removeRoomMapHotspot: delegateAsync('removeRoomMapHotspot', false),
        advanceRoomMapTurn: delegateAsync('advanceRoomMapTurn', false),
        stepRoomMapTurnBackward: delegateAsync('stepRoomMapTurnBackward', false),
        setRoomActiveMapTurn: delegateAsync('setRoomActiveMapTurn', false),
        resetRoomMapTurns: delegateAsync('resetRoomMapTurns', false),
        moveRoomMapToken: delegateAsync('moveRoomMapToken', false),
        patchRoomMapToken: delegateAsync('patchRoomMapToken', false),
        patchRoomMapTokenWithSheet: delegateAsync('patchRoomMapTokenWithSheet', {
          ok: false,
          reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        upsertRoomMapToken: delegateAsync('upsertRoomMapToken', false),
        upsertRoomMapTokensBatch: delegateAsync(
          'upsertRoomMapTokensBatch',
          false,
        ),
        removeRoomMapToken: delegateAsync('removeRoomMapToken', false),
        clearRoomMapTokens: delegateAsync('clearRoomMapTokens', false),
        sendRoomMapPing: delegateAsync('sendRoomMapPing', false),
        setRoomActiveContest: delegateAsync('setRoomActiveContest', {
          ok: false,
          contest: null,
          errorIt: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        rollRoomContestIntro: delegateAsync('rollRoomContestIntro', {
          ok: false,
          contest: null,
          errorIt: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        rollRoomContestAppeal: delegateAsync('rollRoomContestAppeal', {
          ok: false,
          contest: null,
          errorIt: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        awardRoomContestRibbon: delegateAsync('awardRoomContestRibbon', {
          ok: false,
          errorIt: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        exportCurrentRoomSnapshotJson: () => {
          const state = get();
          if (!state.roomDoc) return null;
          if (state.role !== 'master') {
            set({ errorMessage: MASTER_ONLY_ERROR });
            return null;
          }
          if (loadedRuntimeActions) {
            return loadedRuntimeActions.exportCurrentRoomSnapshotJson();
          }
          void getRuntimeActionsOrSetError(set, get);
          set({ errorMessage: LIVE_ROOM_RUNTIME_LOAD_ERROR });
          return null;
        },
        exportRoomSnapshot: delegateAsync('exportRoomSnapshot', null),
        restoreRoomFromSnapshot: delegateAsync('restoreRoomFromSnapshot', {
          ok: false,
          error: LIVE_ROOM_RUNTIME_LOAD_ERROR,
          playersRestoredCount: 0,
        }),
        giftRoomPokemonToPlayer: delegateAsync('giftRoomPokemonToPlayer', {
          ok: false,
          reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
        masterUpdateRoomPlayerPokemon: delegateAsync(
          'masterUpdateRoomPlayerPokemon',
          {
            ok: false,
            reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
          },
        ),
        masterMoveRoomPlayerPokemon: delegateAsync(
          'masterMoveRoomPlayerPokemon',
          {
            ok: false,
            reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
          },
        ),
        masterUpdateRoomPlayerTrainer: delegateAsync(
          'masterUpdateRoomPlayerTrainer',
          {
            ok: false,
            reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
          },
        ),
        releasePlayerSeat: delegateAsync('releasePlayerSeat', {
          ok: false,
          reason: LIVE_ROOM_RUNTIME_LOAD_ERROR,
        }),
      };
    },
    {
      name: 'pokerole-3-room-session-v1',
      storage:
        getAppPersistedStorage<ReturnType<typeof selectPersistedRoomState>>(),
      partialize: selectPersistedRoomState,
    },
  ),
);
