import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type {
  AccuracyRollResult,
  BatonPassPayload,
  CaptureAttemptResult,
  DamageRollResult,
  InitiativeRollResult,
  ReactionResult,
  calculateAccuracyPool,
  calculateDamagePool,
  calculateDerivedStats,
  getCombatDisobedienceInfo,
  getMoveEffectivenessPreview,
  resolveArenaTurnBannerState,
} from '../../engine';
import type {
  buildMultiKoReplacementQueue,
  resolveBattleSides,
  resolveMoveTargetsForBattle,
} from '../../engine/multiBattle';
import type { GameData } from '../../hooks/useGameData';
import type {
  CompleteBattleWithRewardsPayload,
  RoomCombatant,
  RoomLiveBattleState,
  RoomPlayerEntry,
  RoomThrowRollResult,
} from '../../services/roomHelpers';
import type { applyArenaMoveStatChange } from '../../store/actions/arenaActions';
import type { addCaughtOrObtainedPokemon } from '../../store/actions/pcBoxActions';
import type { useGameStore } from '../../store/useGameStore';
import type { useRoomStore } from '../../store/useRoomStore';
import type {
  ArenaState,
  BattleFormat,
  BattleSide,
  BattlefieldState,
  CombatLogEntry,
  CombatantTurnEntry,
  DetailedStatModifiers,
  MasterBattleOptions,
  MoveData,
  NpcTrainer,
  OneTapHitChecklist,
  PendingEntryAbilityPrompt,
  PendingReactionChoice,
  PendingReactionPrompt,
  PokeBallId,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  SceneClock,
  ScreenId,
  StatModifiers,
  StatusAilmentId,
  TargetRedirectionEffect,
  TurnTrackerState,
  WeatherId,
} from '../../types';
import type {
  BenchCandidateItem,
  KoNpcPromptState,
  LastCapturedWildInfo,
  LocalCombatantGroup,
  MasterArenaTabId,
  MasterBannerToneStyle,
  MoveFormulaPill,
  RoomCombatantGroup,
  VictoryCandidateState,
  VictoryFormOverrides,
} from './types';
import type { useArenaCaptureAndEscape } from './useArenaCaptureAndEscape';
import type { useArenaEndRound } from './useArenaEndRound';
import type { useArenaTurnTracker } from './useArenaTurnTracker';

type GameStoreState = ReturnType<typeof useGameStore.getState>;
type RoomStoreState = ReturnType<typeof useRoomStore.getState>;
type TurnTrackerHook = ReturnType<typeof useArenaTurnTracker>;
type EndRoundHook = ReturnType<typeof useArenaEndRound>;
type CaptureAndEscapeHook = ReturnType<typeof useArenaCaptureAndEscape>;

export interface PendingPivotSwitchState {
  side: 'attacker';
  fromRefId: string;
  fromNickname: string;
  moveNameIt: string;
  passesStatBoosts: boolean;
  savedActionNumber: number;
  savedModifiers: StatModifiers;
  savedInit: InitiativeRollResult | null;
  isBatonPass?: boolean;
  batonPassPayload?: BatonPassPayload;
  outgoingPokemonId?: string;
}

export interface PendingEmergencyPivotState {
  side: 'attacker' | 'defender';
  fromRefId: string;
  pokemonId: string;
  fromNickname: string;
  savedActionNumber: number;
  savedInit: InitiativeRollResult | null;
}

export interface LastMultiHitSummaryState {
  moveName: string;
  rows: Array<{
    targetRefId: string;
    targetName: string;
    effectivenessLabel?: string;
    effectivenessClass?: string;
    outcomeText: string;
    badgeText?: string;
    isKo: boolean;
  }>;
  moxieGain: number;
  redirectionNote?: string;
}

export interface MasterUiCtx {
  // Props & core data
  data: GameData;

  // Game store & room store
  trainer: GameStoreState['trainer'];
  normalizedTrainer?: GameStoreState['trainer'];
  swapArenaCombatants: GameStoreState['swapArenaCombatants'];
  setArenaActionNumber: GameStoreState['setArenaActionNumber'];
  setArenaModifier: GameStoreState['setArenaModifier'];
  applyArenaMoveStatChange: typeof applyArenaMoveStatChange;
  resetArenaModifiers: GameStoreState['resetArenaModifiers'];
  clearCombatLog: GameStoreState['clearCombatLog'];
  updateTrainer: GameStoreState['updateTrainer'];
  addCaughtOrObtainedPokemon: typeof addCaughtOrObtainedPokemon;
  removeWildPokemon: GameStoreState['removeWildPokemon'];

  roomPlayerId: RoomStoreState['playerId'];
  swapRoomCombatants: RoomStoreState['swapRoomCombatants'];
  setRoomActionNumber: RoomStoreState['setRoomActionNumber'];
  setRoomModifier: RoomStoreState['setRoomModifier'];
  applyRoomMoveStatChange: RoomStoreState['applyRoomMoveStatChange'];
  resetRoomModifiers: RoomStoreState['resetRoomModifiers'];
  clearRoomLog: RoomStoreState['clearRoomLog'];
  addRoomCaughtPokemon: RoomStoreState['addRoomCaughtPokemon'];
  removeRoomWild: RoomStoreState['removeRoomWild'];

  // Active arena & room derived state
  isLive: boolean;
  activeDefenseMode: GameStoreState['defenseMode'];
  activeWeather: WeatherId;
  activeSceneClock: SceneClock;
  activeArena: ArenaState;
  masterBattleOptions: MasterBattleOptions;
  activeBattlefield: BattlefieldState;
  patchBattlefield: (patch: Partial<BattlefieldState>) => void;
  applyWeatherChangeUnified: (weather: WeatherId) => void;
  patchMasterOptionsUnified: (patch: Partial<MasterBattleOptions>) => void;
  masterArenaTab: MasterArenaTabId;
  setMasterArenaTab: Dispatch<SetStateAction<MasterArenaTabId>>;
  activeNpcRoster: NpcTrainer[];
  npcByPokemonId?: ReadonlyMap<string, NpcTrainer>;
  roomCombatants: RoomCombatant[];
  roomCombatantByRefId?: ReadonlyMap<string, RoomCombatant>;
  groupedRoomCombatants: RoomCombatantGroup[];
  allLocalCombatants: PokemonInstance[];
  groupedLocalCombatants: LocalCombatantGroup[];
  attackerCombatant: RoomCombatant | null;
  defenderCombatant: RoomCombatant | null;
  attacker: PokemonInstance | null;
  defender: PokemonInstance | null;
  attackerRefId: string | null;
  defenderRefId: string | null;
  attackerSpecies: PokemonSpecies | undefined;
  defenderSpecies: PokemonSpecies | undefined;

  // Turn tracker & banners
  activeTurnTracker: TurnTrackerState;
  isTrackerAutoCounting: boolean;
  sortedTurnEntries: CombatantTurnEntry[];
  activeTurnEntry: CombatantTurnEntry | null;
  attackerTurnEntry: CombatantTurnEntry | null;
  pendingEntryAbilities: PendingEntryAbilityPrompt[];
  victoryFormOverrides: VictoryFormOverrides | null;
  setVictoryFormOverrides: Dispatch<SetStateAction<VictoryFormOverrides | null>>;
  setLastCapturedWildInfo: Dispatch<SetStateAction<LastCapturedWildInfo | null>>;
  activeNpcTrainer: NpcTrainer | null;
  koNpcPrompt: KoNpcPromptState | null;
  roomPlayersList: RoomPlayerEntry[];
  defaultVictoryPlayerIds: string[];
  victoryCandidate: VictoryCandidateState | null;
  dismissedVictoryKey: string | null;
  setDismissedVictoryKey: Dispatch<SetStateAction<string | null>>;
  combatDisobedienceInfo: ReturnType<typeof getCombatDisobedienceInfo> | null;
  effectiveAttackerActionNumber: number;
  effectiveDefenderActionNumber: number;
  canAdvanceCurrentTurn: boolean;
  showCombatLogDrawer: boolean;
  setShowCombatLogDrawer: Dispatch<SetStateAction<boolean>>;

  // Combat roll & UI state
  effectiveHoldBackHalf: boolean;
  effectiveShieldActive: boolean;
  effectiveExtraDice: number;
  effectiveAttackerInit: InitiativeRollResult | null;
  effectiveDefenderInit: InitiativeRollResult | null;
  effectiveAccuracyResult: AccuracyRollResult | null;
  effectiveReactionResult: ReactionResult | null;
  effectiveDamageResult: DamageRollResult | null;
  effectiveDamageApplied: boolean;
  effectiveEffectsApplied: boolean;
  effectiveBallId: PokeBallId;
  effectiveThrowRollResult: RoomThrowRollResult | null;
  effectiveCaptureResult: CaptureAttemptResult | null;
  attackerIgnoredPain: number;
  activeMoveId: string;
  activeClashMoveId: string;
  setClashMoveId: Dispatch<SetStateAction<string>>;
  selectedMove: MoveData | undefined;
  hitChecklist: OneTapHitChecklist;
  setHitChecklist: Dispatch<SetStateAction<OneTapHitChecklist>>;
  hitResolved: boolean;
  setHitResolved: Dispatch<SetStateAction<boolean>>;
  showHitExceptions: boolean;
  setShowHitExceptions: Dispatch<SetStateAction<boolean>>;
  setWillSpentForRoll: Dispatch<SetStateAction<boolean>>;
  skipTwoTurnCharge: boolean;
  setSkipTwoTurnCharge: Dispatch<SetStateAction<boolean>>;
  overrideOutOfRange: boolean;
  setOverrideOutOfRange: Dispatch<SetStateAction<boolean>>;
  terrainRoundsLeft: number;
  screenRoundsLeft: Record<'attacker' | 'defender', Partial<Record<ScreenId, number>>>;
  pendingPivotSwitch: PendingPivotSwitchState | null;
  setPendingPivotSwitch: Dispatch<SetStateAction<PendingPivotSwitchState | null>>;
  pendingEmergencyPivot: PendingEmergencyPivotState | null;
  setPendingEmergencyPivot: Dispatch<SetStateAction<PendingEmergencyPivotState | null>>;
  teraSelect: PokemonType;
  setTeraSelect: Dispatch<SetStateAction<PokemonType>>;
  useZMoveNext: boolean;
  setUseZMoveNext: Dispatch<SetStateAction<boolean>>;
  inflictTargetSide: Record<'attacker' | 'defender', StatusAilmentId>;
  setInflictTargetSide: Dispatch<
    SetStateAction<Record<'attacker' | 'defender', StatusAilmentId>>
  >;
  manualTargetIds: string[] | undefined;
  setManualTargetIds: Dispatch<SetStateAction<string[] | undefined>>;
  addAllyRefId: string;
  setAddAllyRefId: Dispatch<SetStateAction<string>>;
  addFoeRefId: string;
  setAddFoeRefId: Dispatch<SetStateAction<string>>;
  setMultiKoSelections: Dispatch<SetStateAction<Record<string, string>>>;
  lastMultiHitSummary: LastMultiHitSummaryState | null;
  setLastMultiHitSummary: Dispatch<SetStateAction<LastMultiHitSummaryState | null>>;
  resolveHitBusy: boolean;
  victoryBusy: boolean;
  recruitBusy: boolean;
  setRecruitBusy: Dispatch<SetStateAction<boolean>>;
  recruitInFlightRef: MutableRefObject<boolean>;
  entryAbilityBusyId: string | null;
  multiKoBusy: boolean;
  clashDamageApplied: boolean;

  // Derived multi-battle & combat previews
  combatantsById: Record<string, PokemonInstance | undefined>;
  battleSides: ReturnType<typeof resolveBattleSides>;
  scheduleBannerScroll: (elementId: string) => void;
  activeRedirections: TargetRedirectionEffect[];
  resolvedMoveTargets: ReturnType<typeof resolveMoveTargetsForBattle> | null;
  activePendingReactions: PendingReactionPrompt[];
  allyBenchCandidates: BenchCandidateItem[];
  foeBenchCandidates: BenchCandidateItem[];
  multiKoQueue: ReturnType<typeof buildMultiKoReplacementQueue>;
  effectiveMultiKoSelections: Record<string, string>;
  resolveAbilityNameIt: (abilityId: string) => string;
  attackerDerived: ReturnType<typeof calculateDerivedStats> | null;
  defenderDerived: ReturnType<typeof calculateDerivedStats> | null;
  moveEffectivenessPreview:
    | (ReturnType<typeof getMoveEffectivenessPreview> & {
        bulletproofReduced: boolean;
      })
    | null;
  selectedMoveFormulaPills: MoveFormulaPill[];
  accuracyPreview: ReturnType<typeof calculateAccuracyPool> | null;
  damagePreview: ReturnType<typeof calculateDamagePool> | null;
  attackerHeldWarnings: string[];
  emergencyPivotCandidates: Array<{ refId: string; pokemon: PokemonInstance }>;

  // Core combat & battlefield helpers / handlers
  mutateCombatantPokemon: (
    targetRefOrId: string,
    updater:
      | Partial<PokemonInstance>
      | ((prev: PokemonInstance) => PokemonInstance),
  ) => void;
  logCombatEvent: (kind: CombatLogEntry['kind'], text: string) => void;
  patchLiveBattle: (patch: Partial<RoomLiveBattleState>) => void;
  applyHeldBerryCheck: (
    pokemon: PokemonInstance,
    species: PokemonSpecies | undefined,
  ) => { pokemon: PokemonInstance; logText: string | null };
  resolveTrainerEntryHp: (entry: CombatantTurnEntry) => number;
  resolveCombatantByRef: (refId: string | null) => PokemonInstance | null;
  clearActivePendingReaction: () => void;
  resolveActivePendingReaction: (resolution: {
    status?: 'resolved' | 'dismissed';
    choice?: PendingReactionChoice;
    summary?: string;
  }) => void;
  handleStartBattleRollInitiatives: () => void;
  handleApplyPendingEntryAbility: (promptId: string) => Promise<void>;
  handleDismissPendingEntryAbility: (promptId: string) => void;
  handleDeployNpcReplacement: (
    npcTrainer: NpcTrainer,
    nextPokemon: PokemonInstance,
    side: 'attacker' | 'defender',
    replacedRefIdOverride?: string | null,
  ) => Promise<void>;
  handleCompleteBattleWithRewards: (
    payload: CompleteBattleWithRewardsPayload,
    victoryKeyToDismiss?: string | null,
  ) => Promise<void>;
  handleChangeBattleFormat: (nextFormat: BattleFormat) => void;
  handleAddSlotToSide: (side: BattleSide, refId: string) => void;
  handleRemoveSlotFromSide: (side: BattleSide, refId: string) => void;
  handleSelectSlotAsAttacker: (refId: string) => void;
  handleToggleManualTarget: (refId: string) => void;
  handleQuickResolveParallelReaction: (
    prompt: PendingReactionPrompt,
    action: 'evasion' | 'take_hit' | 'shield',
    options?: {
      masterOverride?: boolean;
    },
  ) => void;
  handlePlayerResolvePendingReactionById: (
    prompt: PendingReactionPrompt,
    choice: 'dodge' | 'clash' | 'reaction_move' | 'take_hit',
    reactionMove?: MoveData,
    options?: {
      masterOverride?: boolean;
      summary?: string;
    },
  ) => void;
  handleClearParallelReactions: () => void;
  handleDeployAllMultiKoReplacements: () => Promise<void>;
  handleSwitchCombatant: (
    side: 'attacker' | 'defender',
    nextId: string | null,
    options?: {
      isPivot?: boolean;
      passesStatBoosts?: boolean;
      savedActionNumber?: number;
      savedModifiers?: StatModifiers;
      savedInit?: InitiativeRollResult | null;
      pivotMoveNameIt?: string;
      isBatonPass?: boolean;
      batonPassPayload?: BatonPassPayload;
      outgoingPokemonId?: string;
    },
  ) => Promise<void>;
  handleCompleteEmergencyPivot: (nextRefId: string) => void;
  handleResetEncounterUnified: () => void;
  handleSpendWillForPain: () => void;
  handleRollAccuracy: (
    alsoRollDamage: boolean,
    opts?: {
      forceReleaseTwoTurn?: boolean;
      moveOverride?: MoveData;
      attackerOverride?: PokemonInstance;
      overrideDisabledMove?: boolean;
    },
  ) => void;
  handleRollDamageOnly: () => void;
  handleReaction: (kind: 'evasion' | 'clash') => ReactionResult | null;
  handleUseDefenderReactionMove: (rm: MoveData) => string | null;
  handleApplyClashDamage: () => void;
  handleResolveHitOneTap: () => Promise<void>;
  handleApplyDamage: () => void;
  handleApplyMoveEffects: () => Promise<void>;

  // Hook returns: useArenaTurnTracker
  addCombatantRefId: TurnTrackerHook['addCombatantRefId'];
  setAddCombatantRefId: TurnTrackerHook['setAddCombatantRefId'];
  switchLimitWarning: TurnTrackerHook['switchLimitWarning'];
  setSwitchLimitWarning: TurnTrackerHook['setSwitchLimitWarning'];
  hpByRefId: TurnTrackerHook['hpByRefId'];
  nextTurnPreview: TurnTrackerHook['nextTurnPreview'];
  handleToggleTrickRoom: TurnTrackerHook['handleToggleTrickRoom'];
  handleToggleFreeplayPause: TurnTrackerHook['handleToggleFreeplayPause'];
  handleAddCombatantToTracker: TurnTrackerHook['handleAddCombatantToTracker'];
  handleRemoveCombatantFromTracker: TurnTrackerHook['handleRemoveCombatantFromTracker'];
  handleAdjustTrackerActions: TurnTrackerHook['handleAdjustTrackerActions'];
  handleUpdateCombatantInitiative: TurnTrackerHook['handleUpdateCombatantInitiative'];
  handleDelayActiveTurn: TurnTrackerHook['handleDelayActiveTurn'];
  handleJumpToTurn: TurnTrackerHook['handleJumpToTurn'];
  incrementCombatantActions: TurnTrackerHook['incrementCombatantActions'];

  // Hook returns: useArenaEndRound
  handleEndRound: EndRoundHook['handleEndRound'];
  handleCompleteTurn: EndRoundHook['handleCompleteTurn'];
  handleConsumeBlockingStatusAndAdvance: EndRoundHook['handleConsumeBlockingStatusAndAdvance'];

  // Hook returns: useArenaCaptureAndEscape
  isNight: CaptureAndEscapeHook['isNight'];
  inCave: CaptureAndEscapeHook['inCave'];
  inWater: CaptureAndEscapeHook['inWater'];
  hasCaptureEnvOverride: CaptureAndEscapeHook['hasCaptureEnvOverride'];
  setIsNightOverride: CaptureAndEscapeHook['setIsNightOverride'];
  setInCaveOverride: CaptureAndEscapeHook['setInCaveOverride'];
  setInWaterOverride: CaptureAndEscapeHook['setInWaterOverride'];
  consumeBallFromBag: CaptureAndEscapeHook['consumeBallFromBag'];
  setConsumeBallFromBag: CaptureAndEscapeHook['setConsumeBallFromBag'];
  addedCaughtMsg: CaptureAndEscapeHook['addedCaughtMsg'];
  setAddedCaughtMsg: CaptureAndEscapeHook['setAddedCaughtMsg'];
  addCaughtBusy: CaptureAndEscapeHook['addCaughtBusy'];
  ballFetchMsg: CaptureAndEscapeHook['ballFetchMsg'];
  captureWildTargets: CaptureAndEscapeHook['captureWildTargets'];
  captureTargetRefId: CaptureAndEscapeHook['captureTargetRefId'];
  captureTarget: CaptureAndEscapeHook['captureTarget'];
  captureTargetSpecies: CaptureAndEscapeHook['captureTargetSpecies'];
  setCaptureTargetRefId: CaptureAndEscapeHook['setCaptureTargetRefId'];
  captureParams: CaptureAndEscapeHook['captureParams'];
  escapeMasterOverride: CaptureAndEscapeHook['escapeMasterOverride'];
  setEscapeMasterOverride: CaptureAndEscapeHook['setEscapeMasterOverride'];
  lastWildEscapeResult: CaptureAndEscapeHook['lastWildEscapeResult'];
  handleRollTrainerThrow: CaptureAndEscapeHook['handleRollTrainerThrow'];
  handleAttemptCapture: CaptureAndEscapeHook['handleAttemptCapture'];
  handleAddCaughtToTeam: CaptureAndEscapeHook['handleAddCaughtToTeam'];
  handleAttemptWildEscape: CaptureAndEscapeHook['handleAttemptWildEscape'];
  handleRollCombatDisobedience: CaptureAndEscapeHook['handleRollCombatDisobedience'];

  // Master banner & reaction admin helpers
  masterTurnBanner: ReturnType<typeof resolveArenaTurnBannerState>;
  masterBannerTone: MasterBannerToneStyle;
  isMasterViewAdmin: boolean;
  isMasterPromptDefenderNpcOrWild: (prompt: PendingReactionPrompt) => boolean;
  resolveMasterOwnerLabel: (ownerId?: string, refId?: string) => string | null;
  trickRoomActive: boolean;
  effectiveSceneIgnoredPain: Record<string, number>;
}

export type ArenaMasterBannersCtx = Pick<
  MasterUiCtx,
  | 'data'
  | 'trainer'
  | 'isLive'
  | 'activeDefenseMode'
  | 'activeWeather'
  | 'activeBattlefield'
  | 'pendingEntryAbilities'
  | 'victoryFormOverrides'
  | 'setVictoryFormOverrides'
  | 'koNpcPrompt'
  | 'roomPlayersList'
  | 'defaultVictoryPlayerIds'
  | 'victoryCandidate'
  | 'dismissedVictoryKey'
  | 'setDismissedVictoryKey'
  | 'setMultiKoSelections'
  | 'victoryBusy'
  | 'entryAbilityBusyId'
  | 'multiKoBusy'
  | 'combatantsById'
  | 'battleSides'
  | 'multiKoQueue'
  | 'effectiveMultiKoSelections'
  | 'handleApplyPendingEntryAbility'
  | 'handleDismissPendingEntryAbility'
  | 'handleDeployNpcReplacement'
  | 'handleCompleteBattleWithRewards'
  | 'handleDeployAllMultiKoReplacements'
>;

export type ArenaTurnTrackerBarCtx = Pick<
  MasterUiCtx,
  | 'data'
  | 'trainer'
  | 'normalizedTrainer'
  | 'roomPlayerId'
  | 'isLive'
  | 'activeDefenseMode'
  | 'activeArena'
  | 'activeBattlefield'
  | 'activeNpcRoster'
  | 'roomCombatants'
  | 'allLocalCombatants'
  | 'attacker'
  | 'defender'
  | 'attackerRefId'
  | 'defenderRefId'
  | 'attackerSpecies'
  | 'defenderSpecies'
  | 'activeTurnTracker'
  | 'isTrackerAutoCounting'
  | 'sortedTurnEntries'
  | 'activeTurnEntry'
  | 'attackerTurnEntry'
  | 'activeNpcTrainer'
  | 'roomPlayersList'
  | 'canAdvanceCurrentTurn'
  | 'scheduleBannerScroll'
  | 'resolveTrainerEntryHp'
  | 'resolveCombatantByRef'
  | 'handleStartBattleRollInitiatives'
  | 'addCombatantRefId'
  | 'setAddCombatantRefId'
  | 'switchLimitWarning'
  | 'setSwitchLimitWarning'
  | 'hpByRefId'
  | 'nextTurnPreview'
  | 'handleToggleTrickRoom'
  | 'handleToggleFreeplayPause'
  | 'handleAddCombatantToTracker'
  | 'handleRemoveCombatantFromTracker'
  | 'handleAdjustTrackerActions'
  | 'handleUpdateCombatantInitiative'
  | 'handleDelayActiveTurn'
  | 'handleJumpToTurn'
  | 'handleCompleteTurn'
  | 'handleConsumeBlockingStatusAndAdvance'
  | 'handleEndRound'
  | 'handleResolveHitOneTap'
  | 'handleSelectSlotAsAttacker'
  | 'setMasterArenaTab'
  | 'resolveMasterOwnerLabel'
  | 'selectedMove'
  | 'resolveHitBusy'
  | 'masterTurnBanner'
  | 'masterBannerTone'
  | 'trickRoomActive'
>;

export type ArenaReactionsAndPivotCtx = Pick<
  MasterUiCtx,
  | 'data'
  | 'roomPlayerId'
  | 'isLive'
  | 'activeArena'
  | 'activeBattlefield'
  | 'groupedRoomCombatants'
  | 'groupedLocalCombatants'
  | 'attacker'
  | 'defender'
  | 'attackerSpecies'
  | 'combatDisobedienceInfo'
  | 'effectiveReactionResult'
  | 'selectedMove'
  | 'pendingPivotSwitch'
  | 'setPendingPivotSwitch'
  | 'pendingEmergencyPivot'
  | 'setPendingEmergencyPivot'
  | 'resolveHitBusy'
  | 'battleSides'
  | 'activePendingReactions'
  | 'defenderDerived'
  | 'emergencyPivotCandidates'
  | 'resolveCombatantByRef'
  | 'resolveActivePendingReaction'
  | 'handleQuickResolveParallelReaction'
  | 'handlePlayerResolvePendingReactionById'
  | 'handleClearParallelReactions'
  | 'handleSwitchCombatant'
  | 'handleCompleteEmergencyPivot'
  | 'handleReaction'
  | 'handleUseDefenderReactionMove'
  | 'handleRollCombatDisobedience'
  | 'isMasterViewAdmin'
  | 'isMasterPromptDefenderNpcOrWild'
  | 'resolveMasterOwnerLabel'
>;

export type CombatantQuickEditSheetCtx = Pick<
  MasterUiCtx,
  | 'data'
  | 'trainer'
  | 'isLive'
  | 'activeDefenseMode'
  | 'activeWeather'
  | 'activeArena'
  | 'activeBattlefield'
  | 'activeNpcRoster'
  | 'npcByPokemonId'
  | 'roomCombatants'
  | 'roomCombatantByRefId'
  | 'attacker'
  | 'defender'
  | 'attackerRefId'
  | 'defenderRefId'
  | 'combatantsById'
  | 'battleSides'
  | 'setArenaModifier'
  | 'setRoomModifier'
  | 'resetArenaModifiers'
  | 'resetRoomModifiers'
  | 'mutateCombatantPokemon'
  | 'logCombatEvent'
  | 'applyHeldBerryCheck'
>;

export type ArenaCombatLogSectionCtx = Pick<
  MasterUiCtx,
  | 'isLive'
  | 'activeArena'
  | 'showCombatLogDrawer'
  | 'setShowCombatLogDrawer'
  | 'clearCombatLog'
  | 'clearRoomLog'
>;

export type BattlefieldQuickEditSheetCtx = Pick<
  MasterUiCtx,
  | 'data'
  | 'isLive'
  | 'activeDefenseMode'
  | 'activeWeather'
  | 'activeBattlefield'
  | 'attacker'
  | 'defender'
  | 'attackerRefId'
  | 'defenderRefId'
  | 'attackerSpecies'
  | 'defenderSpecies'
  | 'trickRoomActive'
  | 'logCombatEvent'
  | 'applyHeldBerryCheck'
> &
  Partial<
    Pick<
      MasterUiCtx,
      | 'masterBattleOptions'
      | 'patchBattlefield'
      | 'applyWeatherChangeUnified'
      | 'handleToggleTrickRoom'
      | 'terrainRoundsLeft'
      | 'screenRoundsLeft'
      | 'applyArenaMoveStatChange'
      | 'applyRoomMoveStatChange'
    >
  >;

export type ArenaBattleHudCtx = CombatantQuickEditSheetCtx &
  Pick<
    MasterUiCtx,
    | 'attackerSpecies'
    | 'defenderSpecies'
    | 'activeTurnTracker'
    | 'activeTurnEntry'
    | 'activeRedirections'
    | 'resolvedMoveTargets'
    | 'attackerDerived'
    | 'defenderDerived'
    | 'trickRoomActive'
    | 'addAllyRefId'
    | 'setAddAllyRefId'
    | 'addFoeRefId'
    | 'setAddFoeRefId'
    | 'allyBenchCandidates'
    | 'foeBenchCandidates'
    | 'handleChangeBattleFormat'
    | 'handleAddSlotToSide'
    | 'handleRemoveSlotFromSide'
    | 'handleSelectSlotAsAttacker'
    | 'handleToggleManualTarget'
  > &
  Partial<
    Pick<
      MasterUiCtx,
      | 'masterBattleOptions'
      | 'patchBattlefield'
      | 'applyWeatherChangeUnified'
      | 'handleToggleTrickRoom'
      | 'terrainRoundsLeft'
      | 'screenRoundsLeft'
      | 'applyArenaMoveStatChange'
      | 'applyRoomMoveStatChange'
      | 'showCombatLogDrawer'
      | 'setShowCombatLogDrawer'
      | 'clearCombatLog'
      | 'clearRoomLog'
    >
  >;

export type MultiHitTwoTurnButtonCtx = Pick<
  MasterUiCtx,
  | 'data'
  | 'isLive'
  | 'applyArenaMoveStatChange'
  | 'applyRoomMoveStatChange'
  | 'activeDefenseMode'
  | 'activeWeather'
  | 'activeArena'
  | 'activeBattlefield'
  | 'patchBattlefield'
  | 'attacker'
  | 'defender'
  | 'attackerRefId'
  | 'defenderRefId'
  | 'attackerSpecies'
  | 'defenderSpecies'
  | 'effectiveAttackerActionNumber'
  | 'effectiveHoldBackHalf'
  | 'effectiveShieldActive'
  | 'effectiveExtraDice'
  | 'effectiveReactionResult'
  | 'attackerIgnoredPain'
  | 'selectedMove'
  | 'hitChecklist'
  | 'overrideOutOfRange'
  | 'resolveHitBusy'
  | 'mutateCombatantPokemon'
  | 'logCombatEvent'
  | 'applyHeldBerryCheck'
  | 'incrementCombatantActions'
>;

export type MasterFightTabCtx = MultiHitTwoTurnButtonCtx &
  Pick<
    MasterUiCtx,
    | 'trainer'
    | 'normalizedTrainer'
    | 'updateTrainer'
    | 'masterBattleOptions'
    | 'combatDisobedienceInfo'
    | 'effectiveAccuracyResult'
    | 'effectiveDamageResult'
    | 'effectiveDamageApplied'
    | 'effectiveEffectsApplied'
    | 'activeMoveId'
    | 'activeClashMoveId'
    | 'setClashMoveId'
    | 'setHitChecklist'
    | 'hitResolved'
    | 'setHitResolved'
    | 'showHitExceptions'
    | 'setShowHitExceptions'
    | 'setWillSpentForRoll'
    | 'skipTwoTurnCharge'
    | 'setSkipTwoTurnCharge'
    | 'setOverrideOutOfRange'
    | 'teraSelect'
    | 'setTeraSelect'
    | 'useZMoveNext'
    | 'setUseZMoveNext'
    | 'manualTargetIds'
    | 'setManualTargetIds'
    | 'lastMultiHitSummary'
    | 'setLastMultiHitSummary'
    | 'clashDamageApplied'
    | 'combatantsById'
    | 'battleSides'
    | 'resolvedMoveTargets'
    | 'activePendingReactions'
    | 'attackerDerived'
    | 'moveEffectivenessPreview'
    | 'selectedMoveFormulaPills'
    | 'accuracyPreview'
    | 'damagePreview'
    | 'attackerHeldWarnings'
    | 'patchLiveBattle'
    | 'clearActivePendingReaction'
    | 'handleToggleManualTarget'
    | 'handleSpendWillForPain'
    | 'handleRollAccuracy'
    | 'handleRollDamageOnly'
    | 'handleReaction'
    | 'handleApplyClashDamage'
    | 'handleResolveHitOneTap'
    | 'handleApplyDamage'
    | 'handleApplyMoveEffects'
    | 'handleRollCombatDisobedience'
    | 'activeTurnTracker'
    | 'sortedTurnEntries'
    | 'nextTurnPreview'
    | 'canAdvanceCurrentTurn'
    | 'handleCompleteTurn'
    | 'handleEndRound'
  >;

export type MasterSwitchTabCtx = Pick<
  MasterUiCtx,
  | 'swapArenaCombatants'
  | 'swapRoomCombatants'
  | 'isLive'
  | 'activeNpcRoster'
  | 'groupedRoomCombatants'
  | 'groupedLocalCombatants'
  | 'attackerRefId'
  | 'defenderRefId'
  | 'setHitResolved'
  | 'setWillSpentForRoll'
  | 'setOverrideOutOfRange'
  | 'combatantsById'
  | 'battleSides'
  | 'handleDeployNpcReplacement'
  | 'handleAddSlotToSide'
  | 'handleSwitchCombatant'
>;

export type MasterActionsTabCtx = MultiHitTwoTurnButtonCtx &
  Pick<
    MasterUiCtx,
    | 'trainer'
    | 'normalizedTrainer'
    | 'combatantsById'
    | 'groupedRoomCombatants'
    | 'groupedLocalCombatants'
    | 'addCaughtOrObtainedPokemon'
    | 'removeWildPokemon'
    | 'addRoomCaughtPokemon'
    | 'removeRoomWild'
    | 'activeSceneClock'
    | 'activeTurnTracker'
    | 'isTrackerAutoCounting'
    | 'masterBattleOptions'
    | 'setLastCapturedWildInfo'
    | 'effectiveAccuracyResult'
    | 'effectiveBallId'
    | 'effectiveThrowRollResult'
    | 'effectiveCaptureResult'
    | 'terrainRoundsLeft'
    | 'recruitBusy'
    | 'setRecruitBusy'
    | 'recruitInFlightRef'
    | 'attackerDerived'
    | 'defenderDerived'
    | 'patchLiveBattle'
    | 'handleCompleteBattleWithRewards'
    | 'handleReaction'
    | 'handleUseDefenderReactionMove'
    | 'handleEndRound'
    | 'isNight'
    | 'inCave'
    | 'inWater'
    | 'hasCaptureEnvOverride'
    | 'setIsNightOverride'
    | 'setInCaveOverride'
    | 'setInWaterOverride'
    | 'consumeBallFromBag'
    | 'setConsumeBallFromBag'
    | 'addedCaughtMsg'
    | 'setAddedCaughtMsg'
    | 'addCaughtBusy'
    | 'ballFetchMsg'
    | 'captureParams'
    | 'escapeMasterOverride'
    | 'setEscapeMasterOverride'
    | 'lastWildEscapeResult'
    | 'handleRollTrainerThrow'
    | 'handleAttemptCapture'
    | 'handleAddCaughtToTeam'
    | 'handleAttemptWildEscape'
    | 'effectiveSceneIgnoredPain'
  > &
  Partial<
    Pick<
      MasterUiCtx,
      | 'captureWildTargets'
      | 'captureTargetRefId'
      | 'captureTarget'
      | 'captureTargetSpecies'
      | 'setCaptureTargetRefId'
    >
  >;

export type CombatantCardCtx = Pick<
  MasterUiCtx,
  | 'data'
  | 'trainer'
  | 'normalizedTrainer'
  | 'setArenaActionNumber'
  | 'setArenaModifier'
  | 'resetArenaModifiers'
  | 'setRoomActionNumber'
  | 'setRoomModifier'
  | 'resetRoomModifiers'
  | 'isLive'
  | 'activeDefenseMode'
  | 'activeArena'
  | 'activeBattlefield'
  | 'activeNpcRoster'
  | 'npcByPokemonId'
  | 'roomCombatants'
  | 'roomCombatantByRefId'
  | 'groupedRoomCombatants'
  | 'groupedLocalCombatants'
  | 'attackerRefId'
  | 'defenderRefId'
  | 'activeTurnTracker'
  | 'isTrackerAutoCounting'
  | 'inflictTargetSide'
  | 'setInflictTargetSide'
  | 'resolveAbilityNameIt'
  | 'mutateCombatantPokemon'
  | 'logCombatEvent'
  | 'patchLiveBattle'
  | 'applyHeldBerryCheck'
  | 'handleSwitchCombatant'
  | 'handleAdjustTrackerActions'
  | 'incrementCombatantActions'
>;

export type MasterControlsTabCtx = CombatantCardCtx &
  Pick<
    MasterUiCtx,
    | 'applyArenaMoveStatChange'
    | 'applyRoomMoveStatChange'
    | 'masterBattleOptions'
    | 'patchBattlefield'
    | 'patchMasterOptionsUnified'
    | 'attackerCombatant'
    | 'defenderCombatant'
    | 'attacker'
    | 'defender'
    | 'attackerSpecies'
    | 'defenderSpecies'
    | 'effectiveAttackerActionNumber'
    | 'effectiveDefenderActionNumber'
    | 'effectiveAttackerInit'
    | 'effectiveDefenderInit'
    | 'terrainRoundsLeft'
    | 'screenRoundsLeft'
    | 'attackerDerived'
    | 'defenderDerived'
    | 'handleResetEncounterUnified'
  >;

export interface CombatantCardProps {
  side: 'attacker' | 'defender';
  pkmn: PokemonInstance | null;
  combatantRefId: string | null;
  ownerLabel: string | null;
  derived: ReturnType<typeof calculateDerivedStats> | null;
  initRoll: InitiativeRollResult | null;
  actionNumber: number;
  modifiers: StatModifiers;
  modifierChannels?: DetailedStatModifiers;
  ctx: CombatantCardCtx;
}
