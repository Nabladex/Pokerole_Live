// Public API barrel for roomHelpers — preserves 100% of original exports.
export {
  DEFAULT_MASTER_BATTLE_OPTIONS,
  MAX_ACTIVE_TEAM_SIZE,
  ARENA_DEPLOYED_GUARD_ERROR,
  DEFAULT_ROOM_PLAYER_MONEY,
  MAX_ROOM_PLAYER_MONEY,
  generatePlayerId,
  generatePatchId,
  generateRoomCode,
  normalizeRoomCode,
  isValidRoomCode,
  stripUndefined,
  makeCombatantRef,
  parseCombatantRef,
  createClearedBattlefield,
  createEmptyLiveBattle,
  buildRoomCombatants,
  resolveRoomCombatant,
  extractTrainerSheetFromTrainer,
  buildSyntheticTrainerFromRoomPlayer,
  isPlaceholderTrainerName,
  findRoomNameConflict,
} from './shared';
export type {
  RoomRole,
  RoomConnectionStatus,
  RoomPlayerTrainerSheet,
  RoomPlayerEntry,
  InitiativeEntry,
  RoomThrowRollResult,
  RoomLiveBattleState,
  RoomManualNewDayReport,
  RoomDocument,
  RoomCombatant,
  PendingReactionExtendedChoice,
  RoomNameConflict,
} from './shared';
export {
  normalizeMasterBattleOptions,
  normalizePokemonInstance,
  normalizePendingEntryAbility,
  normalizePendingEntryAbilities,
  normalizeTurnTracker,
  normalizeBattlefieldState,
  normalizePendingReaction,
  normalizePendingReactions,
  createEmptyArenaState,
  normalizeArenaState,
  normalizePcBox,
  normalizeNpcRoster,
  createEmptyCampaignJournal,
  normalizeCampaignJournalState,
  normalizeRoomPlayerTrainerSheet,
  normalizeRoomPlayerEntry,
  normalizeMasterRequest,
  normalizeRoomDocument,
  applyPokemonPatchInRoomDoc,
  syncPokemonsAcrossRoomDoc,
} from './normalize';
export {
  createMasterActionRequest,
  isMasterRequestTargeting,
  isMasterRequestPendingFor,
  completeMasterActionRequest,
  formatMasterRequestLog,
  formatMasterRequestCompletionLog,
  formatMasterRequestClosedLog,
  createPendingReactionPrompt,
  resolvePendingReactionPrompt,
  formatPendingReactionPromptLog,
  formatPendingReactionResolutionLog,
  formatTurnTrackerLog,
} from './requests';
export type {
  CreatePendingReactionPromptInput,
} from './requests';
export {
  addCaughtOrObtainedPokemonToLists,
  depositPokemonToPcBox,
  withdrawPokemonFromPcBox,
  swapTeamAndPcBoxPokemon,
  removePokemonFromPcBox,
  updatePokemonInPcBox,
  isPokemonDeployedInArena,
  applyCaughtPokemonInRoomDoc,
  applyDepositPokemonInRoomDoc,
  applyWithdrawPokemonInRoomDoc,
  applySwapTeamPcBoxInRoomDoc,
  applyRemovePcBoxPokemonInRoomDoc,
  applyUpdatePcBoxPokemonInRoomDoc,
  applyGroupRewardInRoomDoc,
  applyMoneyTransferInRoomDoc,
  applyItemTransferInRoomDoc,
  applyPokemonTradeInRoomDoc,
  applyGroupRestInRoomDoc,
  applyGiftPokemonInRoomDoc,
} from './players';
export type {
  CaughtPokemonDestination,
  GiftPokemonDestination,
  ApplyGiftPokemonResult,
} from './players';
export {
  applyVitaminInRoomDoc,
  applyMedicineTreatmentInRoomDoc,
  applyBagItemInRoomDoc,
  applyEvolutionInRoomDoc,
  applyPokedexMarkInRoomDoc,
  applyAwardBadgeInRoomDoc,
  applyAwardRibbonInRoomDoc,
  applyStartExtendedCheckInRoomDoc,
  applyExtendedCheckContributionInRoomDoc,
  applyAdvanceExtendedCheckRoundInRoomDoc,
  applyCloseExtendedCheckInRoomDoc,
  applyManualNewDayTickInRoomDoc,
  applyAddEggInRoomDoc,
  applyRemoveEggInRoomDoc,
  applyAdjustEggDaysInRoomDoc,
  applyHatchEggInRoomDoc,
  applyPokemonCenterHealInRoomDoc,
  applyCampaignJournalInRoomDoc,
} from './progression';
export type {
  RoomVitaminPayload,
  RoomMedicineTreatmentPayload,
  RoomBagItemPayload,
  RoomEvolutionPayload,
} from './progression';
export {
  applyMasterUpdatePlayerPokemonInRoomDoc,
  applyMasterMovePlayerPokemonInRoomDoc,
  applyMasterUpdatePlayerTrainerInRoomDoc,
} from './masterEdit';
export type {
  MasterPlayerPokemonLocation,
  MasterPlayerPokemonAtomicOps,
  MasterPlayerPokemonPatch,
  MasterMovePlayerPokemonOptions,
  ApplyMasterPlayerEditResult,
  MasterPlayerTrainerPatch,
} from './masterEdit';
export {
  enqueueEntryAbilityPrompts,
  dismissEntryAbilityPromptInList,
  cleanPokemonOnSwitchOut,
  applyEntryAbilityPromptInArena,
  applyEnqueueEntryAbilityPromptsInRoomDoc,
  applyDismissEntryAbilityPromptInRoomDoc,
  applyEntryAbilityPromptInRoomDoc,
} from './combatAbilities';
export type {
  ApplyEntryAbilityOptions,
} from './combatAbilities';
export {
  createPendingReactionBatch,
  applySetPendingReactionsInArena,
  applySetPendingReactionsInRoomDoc,
  resolvePendingReactionByIdInArena,
  applyResolvePendingReactionByIdInRoomDoc,
  clearPendingReactionBatchInArena,
  applyClearPendingReactionBatchInRoomDoc,
} from './combatReactions';
export type {
  CreatePendingReactionBatchTarget,
  CreatePendingReactionBatchInput,
  ResolvePendingReactionByIdInput,
} from './combatReactions';
export {
  resolveCombatHitResolutionState,
  applyCombatHitResolutionInRoomDoc,
  deployNpcReplacementInRoomDoc,
  completeBattleWithRewardsInRoomDoc,
  applyEndOfRoundTickInArena,
  applyMultiTargetCombatHitInArena,
  applyMultiTargetCombatHitInRoomDoc,
  applyMultiKoReplacementsInArena,
  deployMultiKoReplacementsInRoomDoc,
  applyBatonPassSwitchInArena,
  recordBallFetchInArena,
} from './combat';
export type {
  CombatHitResolutionPayload,
  DeployNpcReplacementPayload,
  CompleteBattleWithRewardsPayload,
  EndOfRoundTickResult,
  MultiTargetResolutionEntry,
  MultiTargetCombatHitPayload,
  MultiKoReplacementEntry,
  MultiKoReplacementsPayload,
} from './combat';
export {
  mergeWildRosterBatch,
  applyBattleFormationInArena,
  applyBattleFormationInRoomDoc,
  exportLiveRoomSnapshotJson,
  parseLiveRoomSnapshotJson,
  mergeSnapshotIntoRoomDoc,
} from './scene';
export type {
  BattleFormationPayload,
  LiveRoomCampaignSnapshot,
} from './scene';
export {
  applyContestStateInRoomDoc,
  applyContestIntroInRoomDoc,
  applyContestAppealInRoomDoc,
  applyAwardContestRibbonInRoomDoc,
} from './contests';
