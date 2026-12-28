import {
  AlertTriangle,
  ArrowLeftRight,
  Radio,
  RefreshCw,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import battleSketchImg from '../../assets/corebook/sketches/battle.webp';
import { resolveArenaTurnBannerState } from '../../engine';
import { useRovingTablist } from '../../hooks/useRovingTablist';
import { useI18n, type TranslationKey } from '../../i18n';
import type { PendingReactionPrompt, WeatherId } from '../../types';
import { StatusMessage } from '../ui/StatusMessage';
import { ArenaBattleHud, ArenaCombatLogSection } from './ArenaBattleHud';
import { ArenaMasterBanners } from './ArenaMasterBanners';
import { ArenaReactionsAndPivot } from './ArenaReactionsAndPivot';
import { ArenaTurnTrackerBar } from './ArenaTurnTrackerBar';
import { MasterActionsTab } from './MasterActionsTab';
import { MasterControlsTab } from './MasterControlsTab';
import { MasterFightTab } from './MasterFightTab';
import { MasterSwitchTab } from './MasterSwitchTab';
import {
  MASTER_BANNER_TONE_STYLES,
  isMasterPromptDefenderNpcOrWildPure,
  resolveMasterOwnerLabelPure,
} from './helpers';
import type {
  ArenaBattleHudCtx,
  ArenaCombatLogSectionCtx,
  ArenaMasterBannersCtx,
  ArenaReactionsAndPivotCtx,
  ArenaTurnTrackerBarCtx,
  MasterActionsTabCtx,
  MasterControlsTabCtx,
  MasterFightTabCtx,
  MasterSwitchTabCtx,
} from './masterUiTypes';
import type { ArenaTabProps, MasterArenaTabId } from './types';
import { useArenaActionControllers } from './useArenaActionControllers';
import { useArenaDerivedState } from './useArenaDerivedState';
import { useMasterArenaDerivedState } from './useMasterArenaDerivedState';

const MASTER_ARENA_TABS: ReadonlyArray<{
  id: MasterArenaTabId;
  labelKey: TranslationKey;
}> = [
  { id: 'fight', labelKey: 'masterArena.tabs.fight' },
  { id: 'switch', labelKey: 'masterArena.tabs.switch' },
  { id: 'actions', labelKey: 'masterArena.tabs.actions' },
  { id: 'controls', labelKey: 'masterArena.tabs.controls' },
];
const MASTER_ARENA_TAB_IDS: readonly MasterArenaTabId[] = [
  'fight',
  'switch',
  'actions',
  'controls',
];

const AUTO_ROLL_INITIATIVE_KEY = Symbol.for(
  'pokerole.pendingAutoRollInitiative',
);

function consumePendingAutoRollInitiative(): boolean {
  const store = globalThis as Record<symbol, boolean | undefined>;
  if (!store[AUTO_ROLL_INITIATIVE_KEY]) return false;
  store[AUTO_ROLL_INITIATIVE_KEY] = false;
  return true;
}

function resetPendingAutoRollInitiative(): void {
  (globalThis as Record<symbol, boolean | undefined>)[AUTO_ROLL_INITIATIVE_KEY] =
    false;
}

export function MasterArenaShell({ data }: ArenaTabProps) {
  const { t } = useI18n();
  const derived = useArenaDerivedState(data);
  const {
    koNpcPrompt,
    defaultVictoryPlayerIds,
    effectiveMultiKoSelections,
    moveEffectivenessPreview,
    selectedMoveFormulaPills,
    accuracyPreview,
    damagePreview,
    attackerHeldWarnings,
  } = useMasterArenaDerivedState(derived);

  const {
    trainer,
    swapArenaCombatants,
    setArenaActionNumber,
    setArenaModifier,
    applyArenaMoveStatChange,
    resetArenaModifiers,
    clearCombatLog,
    updateTrainer,
    addCaughtOrObtainedPokemon,
    removeWildPokemon,
    roomStatus,
    roomCode,
    roomPlayers,
    roomPlayerId,
    roomIsOnline,
    roomErrorMessage,
    swapRoomCombatants,
    setRoomActionNumber,
    setRoomModifier,
    applyRoomMoveStatChange,
    resetRoomModifiers,
    clearRoomLog,
    addRoomCaughtPokemon,
    removeRoomWild,
    isLive,
    isRoomMaster,
    activeDefenseMode,
    activeWeather,
    activeSceneClock,
    activeArena,
    masterBattleOptions,
    normalizedTrainer,
    activeBattlefield,
    patchBattlefield,
    patchMasterOptionsUnified,
    liveBattle,
    masterArenaTab,
    setMasterArenaTab,
    showCombatLogDrawer,
    setShowCombatLogDrawer,
    activeNpcRoster,
    npcByPokemonId,
    roomCombatants,
    roomCombatantByRefId,
    groupedRoomCombatants,
    allLocalCombatants,
    groupedLocalCombatants,
    attackerCombatant,
    defenderCombatant,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    trickRoomActive,
    activeTurnTracker,
    isTrackerAutoCounting,
    sortedTurnEntries,
    activeTurnEntry,
    attackerTurnEntry,
    pendingEntryAbilities,
    dismissedVictoryKey,
    setDismissedVictoryKey,
    victoryFormOverrides,
    setVictoryFormOverrides,
    setLastCapturedWildInfo,
    activeNpcTrainer,
    roomPlayersList,
    victoryCandidate,
    combatDisobedienceInfo,
    effectiveAttackerActionNumber,
    effectiveDefenderActionNumber,
    canAdvanceCurrentTurn,
    setClashMoveId,
    hitChecklist,
    setHitChecklist,
    setHitResolved,
    showHitExceptions,
    setShowHitExceptions,
    setWillSpentForRoll,
    skipTwoTurnCharge,
    setSkipTwoTurnCharge,
    overrideOutOfRange,
    setOverrideOutOfRange,
    weatherRoundsLeft,
    terrainRoundsLeft,
    screenRoundsLeft,
    pendingPivotSwitch,
    setPendingPivotSwitch,
    pendingEmergencyPivot,
    setPendingEmergencyPivot,
    teraSelect,
    setTeraSelect,
    useZMoveNext,
    setUseZMoveNext,
    inflictTargetSide,
    setInflictTargetSide,
    effectiveHoldBackHalf,
    effectiveShieldActive,
    effectiveExtraDice,
    effectiveSceneIgnoredPain,
    effectiveAttackerInit,
    effectiveDefenderInit,
    effectiveAccuracyResult,
    effectiveReactionResult,
    effectiveDamageResult,
    effectiveDamageApplied,
    effectiveEffectsApplied,
    effectiveHitResolved,
    effectiveBallId,
    effectiveThrowRollResult,
    effectiveCaptureResult,
    attackerIgnoredPain,
    activeMoveId,
    activeClashMoveId,
    selectedMove,
    manualTargetIds,
    setManualTargetIds,
    addAllyRefId,
    setAddAllyRefId,
    addFoeRefId,
    setAddFoeRefId,
    setMultiKoSelections,
    lastMultiHitSummary,
    setLastMultiHitSummary,
    combatantsById,
    combatantOwnerById,
    battleSides,
    recruitInFlightRef,
    scheduleBannerScroll,
    recruitBusy,
    setRecruitBusy,
    clashDamageApplied,
    activeRedirections,
    resolvedMoveTargets,
    activePendingReactions,
    allyBenchCandidates,
    foeBenchCandidates,
    multiKoQueue,
    resolveAbilityNameIt,
    attackerDerived,
    defenderDerived,
    mutateCombatantPokemon,
    logCombatEvent,
    applyWeatherChangeUnified,
    patchLiveBattle,
    applyHeldBerryCheck,
    resolveTrainerEntryHp,
    resolveCombatantByRef,
    clearActivePendingReaction,
    resolveActivePendingReaction,
  } = derived;

  const masterTablist = useRovingTablist<MasterArenaTabId>({
    tabs: MASTER_ARENA_TAB_IDS,
    activeTab: masterArenaTab,
    onSelect: setMasterArenaTab,
  });

  const {
    turnTracker: {
      addCombatantRefId,
      setAddCombatantRefId,
      switchLimitWarning,
      setSwitchLimitWarning,
      hpByRefId,
      nextTurnPreview,
      incrementCombatantActions,
      handleAddCombatantToTracker,
      handleRemoveCombatantFromTracker,
      handleJumpToTurn,
      handleAdjustTrackerActions,
      handleDelayActiveTurn,
      handleToggleFreeplayPause,
      handleToggleTrickRoom,
    },
    endRound: {
      handleEndRound,
      handleCompleteTurn,
      handleConsumeBlockingStatusAndAdvance,
    },
    captureAndEscape: {
      escapeMasterOverride,
      setEscapeMasterOverride,
      lastWildEscapeResult,
      ballFetchMsg,
      setInCaveOverride,
      setIsNightOverride,
      setInWaterOverride,
      inCave,
      isNight,
      inWater,
      hasCaptureEnvOverride,
      consumeBallFromBag,
      setConsumeBallFromBag,
      addedCaughtMsg,
      setAddedCaughtMsg,
      addCaughtBusy,
      captureParams,
      handleAttemptWildEscape,
      handleRollCombatDisobedience,
      handleRollTrainerThrow,
      handleAttemptCapture,
      handleAddCaughtToTeam,
    },
    fieldAndSession: {
      victoryBusy,
      entryAbilityBusyId,
      handleStartBattleRollInitiatives,
      handleApplyPendingEntryAbility,
      handleDismissPendingEntryAbility,
      handleCompleteBattleWithRewards,
      handleChangeBattleFormat,
      handleAddSlotToSide,
      handleRemoveSlotFromSide,
      handleSelectSlotAsAttacker,
      handleToggleManualTarget,
      handleResetEncounterUnified,
      handleSpendWillForPain,
    },
    reactionsAndSwitch: {
      multiKoBusy,
      handleDeployNpcReplacement,
      handleQuickResolveParallelReaction,
      handleClearParallelReactions,
      handleDeployAllMultiKoReplacements,
      handleSwitchCombatant,
      emergencyPivotCandidates,
      handleCompleteEmergencyPivot,
      handleReaction,
      handleUseDefenderReactionMove,
      handleApplyClashDamage,
    },
    combatResolution: {
      resolveHitBusy,
      resolveHitError,
      clearResolveHitError,
      handleResolveHitOneTap,
      handleRollAccuracy,
      handleRollDamageOnly,
      handleApplyDamage,
      handleApplyMoveEffects,
    },
  } = useArenaActionControllers({
    derived,
    enableMasterPreviews: true,
    effectiveMultiKoSelections,
  });

  const latestActionHandlersRef = useRef({
    incrementCombatantActions,
    handleAddCombatantToTracker,
    handleRemoveCombatantFromTracker,
    handleJumpToTurn,
    handleAdjustTrackerActions,
    handleDelayActiveTurn,
    handleToggleFreeplayPause,
    handleToggleTrickRoom,
    handleEndRound,
    handleCompleteTurn,
    handleConsumeBlockingStatusAndAdvance,
    handleAttemptWildEscape,
    handleRollCombatDisobedience,
    handleRollTrainerThrow,
    handleAttemptCapture,
    handleAddCaughtToTeam,
    handleStartBattleRollInitiatives,
    handleApplyPendingEntryAbility,
    handleDismissPendingEntryAbility,
    handleCompleteBattleWithRewards,
    handleChangeBattleFormat,
    handleAddSlotToSide,
    handleRemoveSlotFromSide,
    handleSelectSlotAsAttacker,
    handleToggleManualTarget,
    handleResetEncounterUnified,
    handleSpendWillForPain,
    handleDeployNpcReplacement,
    handleQuickResolveParallelReaction,
    handleClearParallelReactions,
    handleDeployAllMultiKoReplacements,
    handleSwitchCombatant,
    handleCompleteEmergencyPivot,
    handleReaction,
    handleUseDefenderReactionMove,
    handleApplyClashDamage,
    handleResolveHitOneTap,
    handleRollAccuracy,
    handleRollDamageOnly,
    handleApplyDamage,
    handleApplyMoveEffects,
  });
  latestActionHandlersRef.current = {
    incrementCombatantActions,
    handleAddCombatantToTracker,
    handleRemoveCombatantFromTracker,
    handleJumpToTurn,
    handleAdjustTrackerActions,
    handleDelayActiveTurn,
    handleToggleFreeplayPause,
    handleToggleTrickRoom,
    handleEndRound,
    handleCompleteTurn,
    handleConsumeBlockingStatusAndAdvance,
    handleAttemptWildEscape,
    handleRollCombatDisobedience,
    handleRollTrainerThrow,
    handleAttemptCapture,
    handleAddCaughtToTeam,
    handleStartBattleRollInitiatives,
    handleApplyPendingEntryAbility,
    handleDismissPendingEntryAbility,
    handleCompleteBattleWithRewards,
    handleChangeBattleFormat,
    handleAddSlotToSide,
    handleRemoveSlotFromSide,
    handleSelectSlotAsAttacker,
    handleToggleManualTarget,
    handleResetEncounterUnified,
    handleSpendWillForPain,
    handleDeployNpcReplacement,
    handleQuickResolveParallelReaction,
    handleClearParallelReactions,
    handleDeployAllMultiKoReplacements,
    handleSwitchCombatant,
    handleCompleteEmergencyPivot,
    handleReaction,
    handleUseDefenderReactionMove,
    handleApplyClashDamage,
    handleResolveHitOneTap,
    handleRollAccuracy,
    handleRollDamageOnly,
    handleApplyDamage,
    handleApplyMoveEffects,
  };

  const stableHandlers = useMemo(
    () => ({
      incrementCombatantActions: ((...args) =>
        latestActionHandlersRef.current.incrementCombatantActions(
          ...args,
        )) as typeof incrementCombatantActions,
      handleAddCombatantToTracker: ((...args) =>
        latestActionHandlersRef.current.handleAddCombatantToTracker(
          ...args,
        )) as typeof handleAddCombatantToTracker,
      handleRemoveCombatantFromTracker: ((...args) =>
        latestActionHandlersRef.current.handleRemoveCombatantFromTracker(
          ...args,
        )) as typeof handleRemoveCombatantFromTracker,
      handleJumpToTurn: ((...args) =>
        latestActionHandlersRef.current.handleJumpToTurn(
          ...args,
        )) as typeof handleJumpToTurn,
      handleAdjustTrackerActions: ((...args) =>
        latestActionHandlersRef.current.handleAdjustTrackerActions(
          ...args,
        )) as typeof handleAdjustTrackerActions,
      handleDelayActiveTurn: ((...args) =>
        latestActionHandlersRef.current.handleDelayActiveTurn(
          ...args,
        )) as typeof handleDelayActiveTurn,
      handleToggleFreeplayPause: ((...args) =>
        latestActionHandlersRef.current.handleToggleFreeplayPause(
          ...args,
        )) as typeof handleToggleFreeplayPause,
      handleToggleTrickRoom: ((...args) =>
        latestActionHandlersRef.current.handleToggleTrickRoom(
          ...args,
        )) as typeof handleToggleTrickRoom,
      handleEndRound: ((...args) =>
        latestActionHandlersRef.current.handleEndRound(
          ...args,
        )) as typeof handleEndRound,
      handleCompleteTurn: ((...args) =>
        latestActionHandlersRef.current.handleCompleteTurn(
          ...args,
        )) as typeof handleCompleteTurn,
      handleConsumeBlockingStatusAndAdvance: ((...args) =>
        latestActionHandlersRef.current.handleConsumeBlockingStatusAndAdvance(
          ...args,
        )) as typeof handleConsumeBlockingStatusAndAdvance,
      handleAttemptWildEscape: ((...args) =>
        latestActionHandlersRef.current.handleAttemptWildEscape(
          ...args,
        )) as typeof handleAttemptWildEscape,
      handleRollCombatDisobedience: ((...args) =>
        latestActionHandlersRef.current.handleRollCombatDisobedience(
          ...args,
        )) as typeof handleRollCombatDisobedience,
      handleRollTrainerThrow: ((...args) =>
        latestActionHandlersRef.current.handleRollTrainerThrow(
          ...args,
        )) as typeof handleRollTrainerThrow,
      handleAttemptCapture: ((...args) =>
        latestActionHandlersRef.current.handleAttemptCapture(
          ...args,
        )) as typeof handleAttemptCapture,
      handleAddCaughtToTeam: ((...args) =>
        latestActionHandlersRef.current.handleAddCaughtToTeam(
          ...args,
        )) as typeof handleAddCaughtToTeam,
      handleStartBattleRollInitiatives: ((...args) =>
        latestActionHandlersRef.current.handleStartBattleRollInitiatives(
          ...args,
        )) as typeof handleStartBattleRollInitiatives,
      handleApplyPendingEntryAbility: ((...args) =>
        latestActionHandlersRef.current.handleApplyPendingEntryAbility(
          ...args,
        )) as typeof handleApplyPendingEntryAbility,
      handleDismissPendingEntryAbility: ((...args) =>
        latestActionHandlersRef.current.handleDismissPendingEntryAbility(
          ...args,
        )) as typeof handleDismissPendingEntryAbility,
      handleCompleteBattleWithRewards: ((...args) =>
        latestActionHandlersRef.current.handleCompleteBattleWithRewards(
          ...args,
        )) as typeof handleCompleteBattleWithRewards,
      handleChangeBattleFormat: ((...args) =>
        latestActionHandlersRef.current.handleChangeBattleFormat(
          ...args,
        )) as typeof handleChangeBattleFormat,
      handleAddSlotToSide: ((...args) =>
        latestActionHandlersRef.current.handleAddSlotToSide(
          ...args,
        )) as typeof handleAddSlotToSide,
      handleRemoveSlotFromSide: ((...args) =>
        latestActionHandlersRef.current.handleRemoveSlotFromSide(
          ...args,
        )) as typeof handleRemoveSlotFromSide,
      handleSelectSlotAsAttacker: ((...args) =>
        latestActionHandlersRef.current.handleSelectSlotAsAttacker(
          ...args,
        )) as typeof handleSelectSlotAsAttacker,
      handleToggleManualTarget: ((...args) =>
        latestActionHandlersRef.current.handleToggleManualTarget(
          ...args,
        )) as typeof handleToggleManualTarget,
      handleResetEncounterUnified: ((...args) =>
        latestActionHandlersRef.current.handleResetEncounterUnified(
          ...args,
        )) as typeof handleResetEncounterUnified,
      handleSpendWillForPain: ((...args) =>
        latestActionHandlersRef.current.handleSpendWillForPain(
          ...args,
        )) as typeof handleSpendWillForPain,
      handleDeployNpcReplacement: ((...args) =>
        latestActionHandlersRef.current.handleDeployNpcReplacement(
          ...args,
        )) as typeof handleDeployNpcReplacement,
      handleQuickResolveParallelReaction: ((...args) =>
        latestActionHandlersRef.current.handleQuickResolveParallelReaction(
          ...args,
        )) as typeof handleQuickResolveParallelReaction,
      handleClearParallelReactions: ((...args) =>
        latestActionHandlersRef.current.handleClearParallelReactions(
          ...args,
        )) as typeof handleClearParallelReactions,
      handleDeployAllMultiKoReplacements: ((...args) =>
        latestActionHandlersRef.current.handleDeployAllMultiKoReplacements(
          ...args,
        )) as typeof handleDeployAllMultiKoReplacements,
      handleSwitchCombatant: ((...args) =>
        latestActionHandlersRef.current.handleSwitchCombatant(
          ...args,
        )) as typeof handleSwitchCombatant,
      handleCompleteEmergencyPivot: ((...args) =>
        latestActionHandlersRef.current.handleCompleteEmergencyPivot(
          ...args,
        )) as typeof handleCompleteEmergencyPivot,
      handleReaction: ((...args) =>
        latestActionHandlersRef.current.handleReaction(
          ...args,
        )) as typeof handleReaction,
      handleUseDefenderReactionMove: ((...args) =>
        latestActionHandlersRef.current.handleUseDefenderReactionMove(
          ...args,
        )) as typeof handleUseDefenderReactionMove,
      handleApplyClashDamage: ((...args) =>
        latestActionHandlersRef.current.handleApplyClashDamage(
          ...args,
        )) as typeof handleApplyClashDamage,
      handleResolveHitOneTap: ((...args) =>
        latestActionHandlersRef.current.handleResolveHitOneTap(
          ...args,
        )) as typeof handleResolveHitOneTap,
      handleRollAccuracy: ((...args) =>
        latestActionHandlersRef.current.handleRollAccuracy(
          ...args,
        )) as typeof handleRollAccuracy,
      handleRollDamageOnly: ((...args) =>
        latestActionHandlersRef.current.handleRollDamageOnly(
          ...args,
        )) as typeof handleRollDamageOnly,
      handleApplyDamage: ((...args) =>
        latestActionHandlersRef.current.handleApplyDamage(
          ...args,
        )) as typeof handleApplyDamage,
      handleApplyMoveEffects: ((...args) =>
        latestActionHandlersRef.current.handleApplyMoveEffects(
          ...args,
        )) as typeof handleApplyMoveEffects,
    }),
    [],
  );

  const isMasterViewAdmin = isLive ? isRoomMaster : true;
  const [confirmingReset, setConfirmingReset] = useState(false);
  const autoInitHandledRef = useRef(false);

  useEffect(() => {
    if (autoInitHandledRef.current) return;
    if (!isMasterViewAdmin) return;
    if (activeTurnTracker.active) {
      resetPendingAutoRollInitiative();
      autoInitHandledRef.current = true;
      return;
    }
    const hasCombatants = isLive
      ? roomCombatants.length > 0
      : allLocalCombatants.length > 0;
    if (!hasCombatants) return;
    if (consumePendingAutoRollInitiative()) {
      autoInitHandledRef.current = true;
      stableHandlers.handleStartBattleRollInitiatives();
    }
  }, [
    isMasterViewAdmin,
    activeTurnTracker.active,
    isLive,
    roomCombatants.length,
    allLocalCombatants.length,
    stableHandlers,
  ]);

  const isMasterPromptDefenderNpcOrWild = useCallback(
    (prompt: PendingReactionPrompt): boolean =>
      isMasterPromptDefenderNpcOrWildPure({
        prompt,
        resolveCombatantByRef,
        activeNpcRoster,
        activeNpcTrainerId: activeArena.activeNpcTrainerId,
        npcByPokemonId,
      }),
    [
      resolveCombatantByRef,
      activeNpcRoster,
      activeArena.activeNpcTrainerId,
      npcByPokemonId,
    ],
  );

  const resolveMasterOwnerLabel = useCallback(
    (ownerId?: string, refId?: string): string | null =>
      resolveMasterOwnerLabelPure({
        ownerId,
        refId,
        isLive,
        trainerName: trainer.name,
        roomPlayers,
        roomCombatants,
        activeNpcRoster,
        activeNpcTrainerId: activeArena.activeNpcTrainerId,
        resolveCombatantByRef,
        npcByPokemonId,
        roomCombatantByRefId,
      }),
    [
      isLive,
      trainer.name,
      roomPlayers,
      roomCombatants,
      activeNpcRoster,
      activeArena.activeNpcTrainerId,
      resolveCombatantByRef,
      npcByPokemonId,
      roomCombatantByRefId,
    ],
  );

  const activeTurnMonForBanner =
    activeTurnEntry && activeTurnEntry.entityKind !== 'trainer'
      ? resolveCombatantByRef(activeTurnEntry.refId)
      : null;
  const masterBlockingStatusLabel =
    activeTurnTracker.active &&
    activeTurnEntry &&
    activeTurnEntry.entityKind !== 'trainer'
      ? [
          activeTurnMonForBanner?.flinched
            ? t('masterArena.blocking.flinched')
            : null,
          (activeTurnEntry.refId === attackerRefId &&
            Boolean(activeBattlefield.attackerMustRecharge)) ||
          (activeTurnEntry.refId === defenderRefId &&
            Boolean(activeBattlefield.defenderMustRecharge))
            ? t('masterArena.blocking.recharging')
            : null,
        ]
          .filter(Boolean)
          .join(t('masterArena.blocking.joinAnd')) || null
      : null;

  const combatantCount = isLive
    ? roomCombatants.length
    : allLocalCombatants.length;
  const accuracyHitForBanner =
    Boolean(effectiveAccuracyResult?.hit) && !effectiveReactionResult?.succeeded;
  const attackerOwnerIdForBanner = attackerRefId
    ? (combatantOwnerById[attackerRefId] ?? null)
    : null;
  const shouldEndRoundForBanner = Boolean(nextTurnPreview?.shouldEndRound);

  const masterTurnBanner = useMemo(
    () =>
      resolveArenaTurnBannerState({
        combatantCount,
        turnTracker: activeTurnTracker,
        isLive,
        isMaster: isMasterViewAdmin,
        localPlayerId: roomPlayerId,
        pendingReaction: activeArena.pendingReaction,
        pendingReactions: activePendingReactions,
        resolveOwnerName: resolveMasterOwnerLabel,
        isDefenderNpcOrWild: isMasterPromptDefenderNpcOrWild,
        accuracyHit: accuracyHitForBanner,
        hitResolved: effectiveHitResolved,
        attackerRefId,
        attackerOwnerId: attackerOwnerIdForBanner,
        blockingStatusLabel: masterBlockingStatusLabel,
        shouldEndRound: shouldEndRoundForBanner,
        currentAttackerRefId: attackerRefId,
      }),
    [
      combatantCount,
      activeTurnTracker,
      isLive,
      isMasterViewAdmin,
      roomPlayerId,
      activeArena.pendingReaction,
      activePendingReactions,
      resolveMasterOwnerLabel,
      isMasterPromptDefenderNpcOrWild,
      accuracyHitForBanner,
      effectiveHitResolved,
      attackerRefId,
      attackerOwnerIdForBanner,
      masterBlockingStatusLabel,
      shouldEndRoundForBanner,
    ],
  );

  const masterBannerTone = MASTER_BANNER_TONE_STYLES[masterTurnBanner.tone];

  const bannersCtx = useMemo<ArenaMasterBannersCtx>(
    () => ({
      data,
      trainer,
      isLive,
      activeDefenseMode,
      activeWeather,
      activeBattlefield,
      pendingEntryAbilities,
      victoryFormOverrides,
      setVictoryFormOverrides,
      koNpcPrompt,
      roomPlayersList,
      defaultVictoryPlayerIds,
      victoryCandidate,
      dismissedVictoryKey,
      setDismissedVictoryKey,
      setMultiKoSelections,
      victoryBusy,
      entryAbilityBusyId,
      multiKoBusy,
      combatantsById,
      battleSides,
      multiKoQueue,
      effectiveMultiKoSelections,
      handleApplyPendingEntryAbility:
        stableHandlers.handleApplyPendingEntryAbility,
      handleDismissPendingEntryAbility:
        stableHandlers.handleDismissPendingEntryAbility,
      handleDeployNpcReplacement: stableHandlers.handleDeployNpcReplacement,
      handleCompleteBattleWithRewards:
        stableHandlers.handleCompleteBattleWithRewards,
      handleDeployAllMultiKoReplacements:
        stableHandlers.handleDeployAllMultiKoReplacements,
    }),
    [
      data,
      trainer,
      isLive,
      activeDefenseMode,
      activeWeather,
      activeBattlefield,
      pendingEntryAbilities,
      victoryFormOverrides,
      setVictoryFormOverrides,
      koNpcPrompt,
      roomPlayersList,
      defaultVictoryPlayerIds,
      victoryCandidate,
      dismissedVictoryKey,
      setDismissedVictoryKey,
      setMultiKoSelections,
      victoryBusy,
      entryAbilityBusyId,
      multiKoBusy,
      combatantsById,
      battleSides,
      multiKoQueue,
      effectiveMultiKoSelections,
      stableHandlers,
    ],
  );

  const turnTrackerCtx = useMemo<ArenaTurnTrackerBarCtx>(
    () => ({
      data,
      trainer,
      normalizedTrainer,
      roomPlayerId,
      isLive,
      activeDefenseMode,
      activeArena,
      activeBattlefield,
      activeNpcRoster,
      roomCombatants,
      allLocalCombatants,
      attacker,
      defender,
      attackerRefId,
      defenderRefId,
      attackerSpecies,
      defenderSpecies,
      activeTurnTracker,
      isTrackerAutoCounting,
      sortedTurnEntries,
      activeTurnEntry,
      attackerTurnEntry,
      activeNpcTrainer,
      roomPlayersList,
      canAdvanceCurrentTurn,
      scheduleBannerScroll,
      resolveTrainerEntryHp,
      resolveCombatantByRef,
      handleStartBattleRollInitiatives:
        stableHandlers.handleStartBattleRollInitiatives,
      addCombatantRefId,
      setAddCombatantRefId,
      switchLimitWarning,
      setSwitchLimitWarning,
      hpByRefId,
      nextTurnPreview,
      handleToggleTrickRoom: stableHandlers.handleToggleTrickRoom,
      handleToggleFreeplayPause: stableHandlers.handleToggleFreeplayPause,
      handleAddCombatantToTracker: stableHandlers.handleAddCombatantToTracker,
      handleRemoveCombatantFromTracker:
        stableHandlers.handleRemoveCombatantFromTracker,
      handleAdjustTrackerActions: stableHandlers.handleAdjustTrackerActions,
      handleDelayActiveTurn: stableHandlers.handleDelayActiveTurn,
      handleJumpToTurn: stableHandlers.handleJumpToTurn,
      handleCompleteTurn: stableHandlers.handleCompleteTurn,
      handleConsumeBlockingStatusAndAdvance:
        stableHandlers.handleConsumeBlockingStatusAndAdvance,
      handleEndRound: stableHandlers.handleEndRound,
      handleResolveHitOneTap: stableHandlers.handleResolveHitOneTap,
      handleSelectSlotAsAttacker: stableHandlers.handleSelectSlotAsAttacker,
      setMasterArenaTab,
      resolveMasterOwnerLabel,
      selectedMove,
      resolveHitBusy,
      masterTurnBanner,
      masterBannerTone,
      trickRoomActive,
    }),
    [
      data,
      trainer,
      normalizedTrainer,
      roomPlayerId,
      isLive,
      activeDefenseMode,
      activeArena,
      activeBattlefield,
      activeNpcRoster,
      roomCombatants,
      allLocalCombatants,
      attacker,
      defender,
      attackerRefId,
      defenderRefId,
      attackerSpecies,
      defenderSpecies,
      activeTurnTracker,
      isTrackerAutoCounting,
      sortedTurnEntries,
      activeTurnEntry,
      attackerTurnEntry,
      activeNpcTrainer,
      roomPlayersList,
      canAdvanceCurrentTurn,
      scheduleBannerScroll,
      resolveTrainerEntryHp,
      resolveCombatantByRef,
      addCombatantRefId,
      setAddCombatantRefId,
      switchLimitWarning,
      setSwitchLimitWarning,
      hpByRefId,
      nextTurnPreview,
      setMasterArenaTab,
      resolveMasterOwnerLabel,
      selectedMove,
      resolveHitBusy,
      masterTurnBanner,
      masterBannerTone,
      trickRoomActive,
      stableHandlers,
    ],
  );

  const reactionsCtx = useMemo<ArenaReactionsAndPivotCtx>(
    () => ({
      data,
      roomPlayerId,
      isLive,
      activeArena,
      activeBattlefield,
      groupedRoomCombatants,
      groupedLocalCombatants,
      attacker,
      defender,
      attackerSpecies,
      combatDisobedienceInfo,
      effectiveReactionResult,
      selectedMove,
      pendingPivotSwitch,
      setPendingPivotSwitch,
      pendingEmergencyPivot,
      setPendingEmergencyPivot,
      resolveHitBusy,
      battleSides,
      activePendingReactions,
      defenderDerived,
      emergencyPivotCandidates,
      resolveActivePendingReaction,
      handleQuickResolveParallelReaction:
        stableHandlers.handleQuickResolveParallelReaction,
      handleClearParallelReactions: stableHandlers.handleClearParallelReactions,
      handleSwitchCombatant: stableHandlers.handleSwitchCombatant,
      handleCompleteEmergencyPivot: stableHandlers.handleCompleteEmergencyPivot,
      handleReaction: stableHandlers.handleReaction,
      handleUseDefenderReactionMove:
        stableHandlers.handleUseDefenderReactionMove,
      handleRollCombatDisobedience: stableHandlers.handleRollCombatDisobedience,
      isMasterViewAdmin,
      isMasterPromptDefenderNpcOrWild,
      resolveMasterOwnerLabel,
    }),
    [
      data,
      roomPlayerId,
      isLive,
      activeArena,
      activeBattlefield,
      groupedRoomCombatants,
      groupedLocalCombatants,
      attacker,
      defender,
      attackerSpecies,
      combatDisobedienceInfo,
      effectiveReactionResult,
      selectedMove,
      pendingPivotSwitch,
      setPendingPivotSwitch,
      pendingEmergencyPivot,
      setPendingEmergencyPivot,
      resolveHitBusy,
      battleSides,
      activePendingReactions,
      defenderDerived,
      emergencyPivotCandidates,
      resolveActivePendingReaction,
      isMasterViewAdmin,
      isMasterPromptDefenderNpcOrWild,
      resolveMasterOwnerLabel,
      stableHandlers,
    ],
  );

  const battleHudCtx = useMemo<ArenaBattleHudCtx>(
    () => ({
      data,
      trainer,
      isLive,
      activeDefenseMode,
      activeWeather,
      activeArena,
      activeBattlefield,
      activeNpcRoster,
      npcByPokemonId,
      roomCombatants,
      roomCombatantByRefId,
      attacker,
      defender,
      attackerRefId,
      defenderRefId,
      attackerSpecies,
      defenderSpecies,
      activeTurnTracker,
      activeTurnEntry,
      combatantsById,
      battleSides,
      activeRedirections,
      resolvedMoveTargets,
      attackerDerived,
      defenderDerived,
      trickRoomActive,
      setArenaModifier,
      setRoomModifier,
      resetArenaModifiers,
      resetRoomModifiers,
      mutateCombatantPokemon,
      logCombatEvent,
      applyHeldBerryCheck,
      handleRemoveSlotFromSide: stableHandlers.handleRemoveSlotFromSide,
      handleSelectSlotAsAttacker: stableHandlers.handleSelectSlotAsAttacker,
      handleToggleManualTarget: stableHandlers.handleToggleManualTarget,
    }),
    [
      data,
      trainer,
      isLive,
      activeDefenseMode,
      activeWeather,
      activeArena,
      activeBattlefield,
      activeNpcRoster,
      npcByPokemonId,
      roomCombatants,
      roomCombatantByRefId,
      attacker,
      defender,
      attackerRefId,
      defenderRefId,
      attackerSpecies,
      defenderSpecies,
      activeTurnTracker,
      activeTurnEntry,
      combatantsById,
      battleSides,
      activeRedirections,
      resolvedMoveTargets,
      attackerDerived,
      defenderDerived,
      trickRoomActive,
      setArenaModifier,
      setRoomModifier,
      resetArenaModifiers,
      resetRoomModifiers,
      mutateCombatantPokemon,
      logCombatEvent,
      applyHeldBerryCheck,
      stableHandlers,
    ],
  );

  const combatLogCtx = useMemo<ArenaCombatLogSectionCtx>(
    () => ({
      isLive,
      activeArena,
      showCombatLogDrawer,
      setShowCombatLogDrawer,
      clearCombatLog,
      clearRoomLog,
    }),
    [
      isLive,
      activeArena,
      showCombatLogDrawer,
      setShowCombatLogDrawer,
      clearCombatLog,
      clearRoomLog,
    ],
  );

  const fightTabCtx = useMemo<MasterFightTabCtx>(
    () => ({
      data,
      trainer,
      normalizedTrainer,
      updateTrainer,
      isLive,
      applyArenaMoveStatChange,
      applyRoomMoveStatChange,
      activeDefenseMode,
      activeWeather,
      activeArena,
      masterBattleOptions,
      activeBattlefield,
      patchBattlefield,
      attacker,
      defender,
      attackerRefId,
      defenderRefId,
      attackerSpecies,
      defenderSpecies,
      combatDisobedienceInfo,
      effectiveAttackerActionNumber,
      effectiveHoldBackHalf,
      effectiveShieldActive,
      effectiveExtraDice,
      effectiveAccuracyResult,
      effectiveReactionResult,
      effectiveDamageResult,
      effectiveDamageApplied,
      effectiveEffectsApplied,
      attackerIgnoredPain,
      activeMoveId,
      activeClashMoveId,
      setClashMoveId,
      selectedMove,
      hitChecklist,
      setHitChecklist,
      hitResolved: effectiveHitResolved,
      setHitResolved,
      showHitExceptions,
      setShowHitExceptions,
      setWillSpentForRoll,
      skipTwoTurnCharge,
      setSkipTwoTurnCharge,
      overrideOutOfRange,
      setOverrideOutOfRange,
      teraSelect,
      setTeraSelect,
      useZMoveNext,
      setUseZMoveNext,
      manualTargetIds,
      setManualTargetIds,
      lastMultiHitSummary,
      setLastMultiHitSummary,
      resolveHitBusy,
      clashDamageApplied,
      combatantsById,
      battleSides,
      resolvedMoveTargets,
      activePendingReactions,
      attackerDerived,
      moveEffectivenessPreview,
      selectedMoveFormulaPills,
      accuracyPreview,
      damagePreview,
      attackerHeldWarnings,
      mutateCombatantPokemon,
      logCombatEvent,
      patchLiveBattle,
      applyHeldBerryCheck,
      clearActivePendingReaction,
      incrementCombatantActions: stableHandlers.incrementCombatantActions,
      handleToggleManualTarget: stableHandlers.handleToggleManualTarget,
      handleSpendWillForPain: stableHandlers.handleSpendWillForPain,
      handleRollAccuracy: stableHandlers.handleRollAccuracy,
      handleRollDamageOnly: stableHandlers.handleRollDamageOnly,
      handleReaction: stableHandlers.handleReaction,
      handleApplyClashDamage: stableHandlers.handleApplyClashDamage,
      handleResolveHitOneTap: stableHandlers.handleResolveHitOneTap,
      handleApplyDamage: stableHandlers.handleApplyDamage,
      handleApplyMoveEffects: stableHandlers.handleApplyMoveEffects,
      handleRollCombatDisobedience: stableHandlers.handleRollCombatDisobedience,
      activeTurnTracker,
      sortedTurnEntries,
      nextTurnPreview,
      canAdvanceCurrentTurn,
      handleCompleteTurn: stableHandlers.handleCompleteTurn,
      handleEndRound: stableHandlers.handleEndRound,
    }),
    [
      data,
      trainer,
      normalizedTrainer,
      updateTrainer,
      isLive,
      applyArenaMoveStatChange,
      applyRoomMoveStatChange,
      activeDefenseMode,
      activeWeather,
      activeArena,
      masterBattleOptions,
      activeBattlefield,
      patchBattlefield,
      attacker,
      defender,
      attackerRefId,
      defenderRefId,
      attackerSpecies,
      defenderSpecies,
      combatDisobedienceInfo,
      effectiveAttackerActionNumber,
      effectiveHoldBackHalf,
      effectiveShieldActive,
      effectiveExtraDice,
      effectiveAccuracyResult,
      effectiveReactionResult,
      effectiveDamageResult,
      effectiveDamageApplied,
      effectiveEffectsApplied,
      attackerIgnoredPain,
      activeMoveId,
      activeClashMoveId,
      setClashMoveId,
      selectedMove,
      hitChecklist,
      setHitChecklist,
      effectiveHitResolved,
      setHitResolved,
      showHitExceptions,
      setShowHitExceptions,
      setWillSpentForRoll,
      skipTwoTurnCharge,
      setSkipTwoTurnCharge,
      overrideOutOfRange,
      setOverrideOutOfRange,
      teraSelect,
      setTeraSelect,
      useZMoveNext,
      setUseZMoveNext,
      manualTargetIds,
      setManualTargetIds,
      lastMultiHitSummary,
      setLastMultiHitSummary,
      resolveHitBusy,
      clashDamageApplied,
      combatantsById,
      battleSides,
      resolvedMoveTargets,
      activePendingReactions,
      attackerDerived,
      moveEffectivenessPreview,
      selectedMoveFormulaPills,
      accuracyPreview,
      damagePreview,
      attackerHeldWarnings,
      mutateCombatantPokemon,
      logCombatEvent,
      patchLiveBattle,
      applyHeldBerryCheck,
      clearActivePendingReaction,
      activeTurnTracker,
      sortedTurnEntries,
      nextTurnPreview,
      canAdvanceCurrentTurn,
      stableHandlers,
    ],
  );

  const switchTabCtx = useMemo<MasterSwitchTabCtx>(
    () => ({
      data,
      swapArenaCombatants,
      swapRoomCombatants,
      isLive,
      activeDefenseMode,
      activeBattlefield,
      patchBattlefield,
      activeNpcRoster,
      roomCombatants,
      groupedRoomCombatants,
      allLocalCombatants,
      groupedLocalCombatants,
      attacker,
      attackerRefId,
      defenderRefId,
      attackerSpecies,
      effectiveAccuracyResult,
      selectedMove,
      setHitResolved,
      setWillSpentForRoll,
      setOverrideOutOfRange,
      addAllyRefId,
      setAddAllyRefId,
      addFoeRefId,
      setAddFoeRefId,
      resolveHitBusy,
      combatantsById,
      battleSides,
      activeRedirections,
      resolvedMoveTargets,
      allyBenchCandidates,
      foeBenchCandidates,
      handleDeployNpcReplacement: stableHandlers.handleDeployNpcReplacement,
      handleChangeBattleFormat: stableHandlers.handleChangeBattleFormat,
      handleAddSlotToSide: stableHandlers.handleAddSlotToSide,
      handleRemoveSlotFromSide: stableHandlers.handleRemoveSlotFromSide,
      handleSelectSlotAsAttacker: stableHandlers.handleSelectSlotAsAttacker,
      handleToggleManualTarget: stableHandlers.handleToggleManualTarget,
      handleSwitchCombatant: stableHandlers.handleSwitchCombatant,
      handleResolveHitOneTap: stableHandlers.handleResolveHitOneTap,
    }),
    [
      data,
      swapArenaCombatants,
      swapRoomCombatants,
      isLive,
      activeDefenseMode,
      activeBattlefield,
      patchBattlefield,
      activeNpcRoster,
      roomCombatants,
      groupedRoomCombatants,
      allLocalCombatants,
      groupedLocalCombatants,
      attacker,
      attackerRefId,
      defenderRefId,
      attackerSpecies,
      effectiveAccuracyResult,
      selectedMove,
      setHitResolved,
      setWillSpentForRoll,
      setOverrideOutOfRange,
      addAllyRefId,
      setAddAllyRefId,
      addFoeRefId,
      setAddFoeRefId,
      resolveHitBusy,
      combatantsById,
      battleSides,
      activeRedirections,
      resolvedMoveTargets,
      allyBenchCandidates,
      foeBenchCandidates,
      stableHandlers,
    ],
  );

  const actionsTabCtx = useMemo<MasterActionsTabCtx>(
    () => ({
      data,
      trainer,
      normalizedTrainer,
      combatantsById,
      groupedRoomCombatants,
      groupedLocalCombatants,
      addCaughtOrObtainedPokemon,
      removeWildPokemon,
      addRoomCaughtPokemon,
      removeRoomWild,
      isLive,
      applyArenaMoveStatChange,
      applyRoomMoveStatChange,
      activeDefenseMode,
      activeWeather,
      activeSceneClock,
      activeTurnTracker,
      isTrackerAutoCounting,
      activeArena,
      masterBattleOptions,
      activeBattlefield,
      patchBattlefield,
      attacker,
      defender,
      attackerRefId,
      defenderRefId,
      attackerSpecies,
      defenderSpecies,
      setLastCapturedWildInfo,
      effectiveAttackerActionNumber,
      effectiveHoldBackHalf,
      effectiveShieldActive,
      effectiveExtraDice,
      effectiveAccuracyResult,
      effectiveReactionResult,
      effectiveBallId,
      effectiveThrowRollResult,
      effectiveCaptureResult,
      attackerIgnoredPain,
      selectedMove,
      hitChecklist,
      overrideOutOfRange,
      terrainRoundsLeft,
      resolveHitBusy,
      recruitBusy,
      setRecruitBusy,
      recruitInFlightRef,
      attackerDerived,
      defenderDerived,
      mutateCombatantPokemon,
      logCombatEvent,
      patchLiveBattle,
      applyHeldBerryCheck,
      handleCompleteBattleWithRewards:
        stableHandlers.handleCompleteBattleWithRewards,
      handleReaction: stableHandlers.handleReaction,
      handleUseDefenderReactionMove:
        stableHandlers.handleUseDefenderReactionMove,
      incrementCombatantActions: stableHandlers.incrementCombatantActions,
      handleEndRound: stableHandlers.handleEndRound,
      isNight,
      inCave,
      inWater,
      hasCaptureEnvOverride,
      setIsNightOverride,
      setInCaveOverride,
      setInWaterOverride,
      consumeBallFromBag,
      setConsumeBallFromBag,
      addedCaughtMsg,
      setAddedCaughtMsg,
      addCaughtBusy,
      ballFetchMsg,
      captureParams,
      escapeMasterOverride,
      setEscapeMasterOverride,
      lastWildEscapeResult,
      handleRollTrainerThrow: stableHandlers.handleRollTrainerThrow,
      handleAttemptCapture: stableHandlers.handleAttemptCapture,
      handleAddCaughtToTeam: stableHandlers.handleAddCaughtToTeam,
      handleAttemptWildEscape: stableHandlers.handleAttemptWildEscape,
      effectiveSceneIgnoredPain,
    }),
    [
      data,
      trainer,
      normalizedTrainer,
      combatantsById,
      groupedRoomCombatants,
      groupedLocalCombatants,
      addCaughtOrObtainedPokemon,
      removeWildPokemon,
      addRoomCaughtPokemon,
      removeRoomWild,
      isLive,
      applyArenaMoveStatChange,
      applyRoomMoveStatChange,
      activeDefenseMode,
      activeWeather,
      activeSceneClock,
      activeTurnTracker,
      isTrackerAutoCounting,
      activeArena,
      masterBattleOptions,
      activeBattlefield,
      patchBattlefield,
      attacker,
      defender,
      attackerRefId,
      defenderRefId,
      attackerSpecies,
      defenderSpecies,
      setLastCapturedWildInfo,
      effectiveAttackerActionNumber,
      effectiveHoldBackHalf,
      effectiveShieldActive,
      effectiveExtraDice,
      effectiveAccuracyResult,
      effectiveReactionResult,
      effectiveBallId,
      effectiveThrowRollResult,
      effectiveCaptureResult,
      attackerIgnoredPain,
      selectedMove,
      hitChecklist,
      overrideOutOfRange,
      terrainRoundsLeft,
      resolveHitBusy,
      recruitBusy,
      setRecruitBusy,
      recruitInFlightRef,
      attackerDerived,
      defenderDerived,
      mutateCombatantPokemon,
      logCombatEvent,
      patchLiveBattle,
      applyHeldBerryCheck,
      isNight,
      inCave,
      inWater,
      hasCaptureEnvOverride,
      setIsNightOverride,
      setInCaveOverride,
      setInWaterOverride,
      consumeBallFromBag,
      setConsumeBallFromBag,
      addedCaughtMsg,
      setAddedCaughtMsg,
      addCaughtBusy,
      ballFetchMsg,
      captureParams,
      escapeMasterOverride,
      setEscapeMasterOverride,
      lastWildEscapeResult,
      effectiveSceneIgnoredPain,
      stableHandlers,
    ],
  );

  const controlsTabCtx = useMemo<MasterControlsTabCtx>(
    () => ({
      data,
      trainer,
      normalizedTrainer,
      setArenaActionNumber,
      setArenaModifier,
      applyArenaMoveStatChange,
      resetArenaModifiers,
      setRoomActionNumber,
      setRoomModifier,
      applyRoomMoveStatChange,
      resetRoomModifiers,
      isLive,
      activeDefenseMode,
      activeArena,
      masterBattleOptions,
      activeBattlefield,
      patchBattlefield,
      patchMasterOptionsUnified,
      activeNpcRoster,
      npcByPokemonId,
      roomCombatants,
      roomCombatantByRefId,
      groupedRoomCombatants,
      groupedLocalCombatants,
      attackerCombatant,
      defenderCombatant,
      attacker,
      defender,
      attackerRefId,
      defenderRefId,
      attackerSpecies,
      defenderSpecies,
      activeTurnTracker,
      isTrackerAutoCounting,
      effectiveAttackerActionNumber,
      effectiveDefenderActionNumber,
      effectiveAttackerInit,
      effectiveDefenderInit,
      terrainRoundsLeft,
      screenRoundsLeft,
      inflictTargetSide,
      setInflictTargetSide,
      resolveAbilityNameIt,
      attackerDerived,
      defenderDerived,
      mutateCombatantPokemon,
      logCombatEvent,
      patchLiveBattle,
      applyHeldBerryCheck,
      handleSwitchCombatant: stableHandlers.handleSwitchCombatant,
      handleAdjustTrackerActions: stableHandlers.handleAdjustTrackerActions,
      incrementCombatantActions: stableHandlers.incrementCombatantActions,
      handleResetEncounterUnified: stableHandlers.handleResetEncounterUnified,
    }),
    [
      data,
      trainer,
      normalizedTrainer,
      setArenaActionNumber,
      setArenaModifier,
      applyArenaMoveStatChange,
      resetArenaModifiers,
      setRoomActionNumber,
      setRoomModifier,
      applyRoomMoveStatChange,
      resetRoomModifiers,
      isLive,
      activeDefenseMode,
      activeArena,
      masterBattleOptions,
      activeBattlefield,
      patchBattlefield,
      patchMasterOptionsUnified,
      activeNpcRoster,
      npcByPokemonId,
      roomCombatants,
      roomCombatantByRefId,
      groupedRoomCombatants,
      groupedLocalCombatants,
      attackerCombatant,
      defenderCombatant,
      attacker,
      defender,
      attackerRefId,
      defenderRefId,
      attackerSpecies,
      defenderSpecies,
      activeTurnTracker,
      isTrackerAutoCounting,
      effectiveAttackerActionNumber,
      effectiveDefenderActionNumber,
      effectiveAttackerInit,
      effectiveDefenderInit,
      terrainRoundsLeft,
      screenRoundsLeft,
      inflictTargetSide,
      setInflictTargetSide,
      resolveAbilityNameIt,
      attackerDerived,
      defenderDerived,
      mutateCombatantPokemon,
      logCombatEvent,
      patchLiveBattle,
      applyHeldBerryCheck,
      stableHandlers,
    ],
  );

  return (
    <div className="space-y-5 rounded-2xl p-1 sm:p-2">
      <img
        src={battleSketchImg}
        alt=""
        aria-hidden="true"
        className="pr-sketch-backdrop pr-sketch-backdrop-right"
      />
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#232323] bg-[#3C3C3B] px-3.5 py-2.5 text-[#F1F1F3] shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-base font-extrabold tracking-tight text-white sm:text-lg">
            {t('masterArena.title')}
          </h1>
          <span className="font-mono-num rounded-md border border-[#A67213]/60 bg-[#D99B26]/20 px-2 py-0.5 text-[11px] font-bold text-[#F9EAC7]">
            {t('masterArena.round', { round: activeArena.round })}
          </span>
          {isLive && (
            <span
              className={`inline-flex flex-wrap items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                roomIsOnline && roomStatus === 'connected'
                  ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 text-[#A7F3D0]'
                  : 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 text-[#FDE68A]'
              }`}
              title={
                liveBattle?.lastActorName
                  ? t('masterArena.lastActionTitle', {
                      actor: liveBattle.lastActorName,
                    })
                  : undefined
              }
            >
              {roomIsOnline && roomStatus === 'connected' ? (
                <Radio
                  className="h-3 w-3 pr-pulse-once text-[#34D399]"
                  aria-hidden="true"
                />
              ) : (
                <WifiOff className="h-3 w-3 text-[#FBBF24]" aria-hidden="true" />
              )}
              <span>
                {t('masterArena.liveLabel')}{' '}
                <code className="font-mono-num font-bold">{roomCode}</code>
              </span>
              <span className="inline-flex items-center gap-0.5 opacity-85">
                <Users className="h-3 w-3" aria-hidden="true" />
                {Object.keys(roomPlayers ?? {}).length}
              </span>
              <StatusMessage
                as="span"
                variant="error"
                className="font-bold text-[#FCA5A5]"
              >
                {roomErrorMessage ? `• ${roomErrorMessage}` : null}
              </StatusMessage>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-1 text-xs">
            <label htmlFor="arena-weather" className="text-[var(--pr-text-muted)]">
              {t('masterArena.weatherLabel')}
            </label>
            <select
              id="arena-weather"
              value={activeWeather}
              onChange={(e) => {
                const w = e.target.value as WeatherId;
                applyWeatherChangeUnified(w);
              }}
              className="pr-focus-ring min-h-6 rounded-sm bg-transparent font-medium text-[var(--pr-text)]"
            >
              <option value="none" className="bg-[var(--pr-surface)]">
                {t('masterArena.weather.none')}
              </option>
              <option value="sunny" className="bg-[var(--pr-surface)]">
                {t('masterArena.weather.sunny')}
              </option>
              <option value="rain" className="bg-[var(--pr-surface)]">
                {t('masterArena.weather.rain')}
              </option>
              <option value="sandstorm" className="bg-[var(--pr-surface)]">
                {t('masterArena.weather.sandstorm')}
              </option>
              <option value="hail" className="bg-[var(--pr-surface)]">
                {t('masterArena.weather.hail')}
              </option>
            </select>
            {activeWeather !== 'none' && weatherRoundsLeft > 0 && (
              <span className="font-mono-num rounded bg-[var(--pr-chip-sky-bg)] px-1 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky-text)]">
                {weatherRoundsLeft}R
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setHitResolved(false);
              setWillSpentForRoll(false);
              setOverrideOutOfRange(false);
              if (isLive) void swapRoomCombatants();
              else swapArenaCombatants();
            }}
            className="pr-btn-secondary px-2.5 py-1 text-xs"
            title={t('masterArena.swapTitle')}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('masterArena.swap')}</span>
          </button>

          <button
            type="button"
            onClick={handleEndRound}
            className="pr-target-min inline-flex items-center gap-1 rounded-lg bg-[var(--pr-accent-gold)] px-2.5 py-1 text-xs font-bold text-[var(--pr-on-gold)] hover:bg-[var(--pr-accent-gold)]/90"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('masterArena.endRound')}</span>
          </button>

          <div
            className="ml-2 flex items-center gap-1.5 border-l border-white/20 pl-2.5"
            data-reset-guard="master-header"
          >
            {/* 2-step reset confirmation guard (Conferma Reset / Annulla) */}
            {confirmingReset ? (
              <fieldset
                aria-label={t('masterArena.confirmResetGroupAria')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/20 px-2 py-0.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingReset(false);
                    handleResetEncounterUnified();
                  }}
                  className="pr-target-min inline-flex items-center rounded-md bg-[var(--pr-accent-crimson)] px-2.5 py-1 text-xs font-extrabold text-[var(--pr-on-crimson)] hover:opacity-90"
                >
                  {t('masterArena.confirmReset')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  className="pr-btn-secondary px-2 py-1 text-xs"
                >
                  {t('common.cancel')}
                </button>
              </fieldset>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingReset(true)}
                className="pr-btn-secondary border-[var(--pr-accent-crimson)]/40 px-2.5 py-1 text-xs text-[var(--pr-accent-crimson-text)] hover:border-[var(--pr-accent-crimson)]/70"
              >
                {t('masterArena.reset')}
              </button>
            )}
          </div>
        </div>
      </div>

      {resolveHitError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/15 px-3.5 py-2.5 text-xs text-[var(--pr-text)] shadow-sm"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pr-accent-crimson-text)]"
              aria-hidden="true"
            />
            <span>{resolveHitError}</span>
          </div>
          <button
            type="button"
            onClick={clearResolveHitError}
            aria-label={t('masterArena.dismissResolveHitErrorAria')}
            className="pr-target-min pr-focus-ring inline-flex shrink-0 items-center justify-center rounded-md p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <ArenaMasterBanners ctx={bannersCtx} />

      <ArenaTurnTrackerBar ctx={turnTrackerCtx} />

      <ArenaReactionsAndPivot ctx={reactionsCtx} />

      <ArenaBattleHud ctx={battleHudCtx} hideCombatLog />

      <ArenaCombatLogSection ctx={combatLogCtx} />

      {/* PLANCIA AZIONI MASTER — 4 TAB ORIZZONTALI */}
      <nav aria-label={t('masterArena.consoleNavAria')}>
        <div
          role="tablist"
          aria-label={t('masterArena.consoleNavAria')}
          className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-1.5 sm:grid-cols-4"
        >
          {MASTER_ARENA_TABS.map((tab) => {
            const active = masterArenaTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                {...masterTablist.getTabProps(tab.id)}
                onClick={() => setMasterArenaTab(tab.id)}
                className={`font-display rounded-xl px-3 py-2 text-xs font-bold transition-all ${
                  active
                    ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-sm'
                    : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                }`}
              >
                {t(tab.labelKey)}
              </button>
            );
          })}
        </div>
      </nav>

      <div {...masterTablist.getPanelProps(masterArenaTab)}>
        {masterArenaTab === 'fight' && <MasterFightTab ctx={fightTabCtx} />}
        {masterArenaTab === 'switch' && <MasterSwitchTab ctx={switchTabCtx} />}
        {masterArenaTab === 'actions' && <MasterActionsTab ctx={actionsTabCtx} />}
        {masterArenaTab === 'controls' && <MasterControlsTab ctx={controlsTabCtx} />}
      </div>
    </div>
  );
}

export default MasterArenaShell;
