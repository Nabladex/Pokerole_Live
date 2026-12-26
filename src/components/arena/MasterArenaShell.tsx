import {
  AlertTriangle,
  ArrowLeftRight,
  Radio,
  RefreshCw,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import battleSketchImg from '../../assets/corebook/sketches/battle.webp';
import { resolveArenaTurnBannerState } from '../../engine';
import { useRovingTablist } from '../../hooks/useRovingTablist';
import type { PendingReactionPrompt, WeatherId } from '../../types';
import { ArenaBattleHud } from './ArenaBattleHud';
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
import type { MasterUiCtx } from './masterUiTypes';
import type { ArenaTabProps, MasterArenaTabId } from './types';
import { useArenaActionControllers } from './useArenaActionControllers';
import { useArenaDerivedState } from './useArenaDerivedState';
import { useMasterArenaDerivedState } from './useMasterArenaDerivedState';

const MASTER_ARENA_TABS: ReadonlyArray<{ id: MasterArenaTabId; label: string }> = [
  { id: 'fight', label: '⚔️ Lotta' },
  { id: 'switch', label: '🔄 Cambio' },
  { id: 'actions', label: '🛡️ Azioni & Cattura' },
  { id: 'controls', label: '⚙️ Campo & Regole' },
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
    activeBattlefield,
    patchBattlefield,
    patchMasterOptionsUnified,
    liveBattle,
    masterArenaTab,
    setMasterArenaTab,
    showCombatLogDrawer,
    setShowCombatLogDrawer,
    activeNpcRoster,
    roomCombatants,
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
      handleStartBattleRollInitiatives();
    }
  }, [
    isMasterViewAdmin,
    activeTurnTracker.active,
    isLive,
    roomCombatants.length,
    allLocalCombatants.length,
    handleStartBattleRollInitiatives,
  ]);

  const isMasterPromptDefenderNpcOrWild = (
    prompt: PendingReactionPrompt,
  ): boolean =>
    isMasterPromptDefenderNpcOrWildPure({
      prompt,
      resolveCombatantByRef,
      activeNpcRoster,
      activeNpcTrainerId: activeArena.activeNpcTrainerId,
    });

  const resolveMasterOwnerLabel = (
    ownerId?: string,
    refId?: string,
  ): string | null =>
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
    });

  const activeTurnMonForBanner =
    activeTurnEntry && activeTurnEntry.entityKind !== 'trainer'
      ? resolveCombatantByRef(activeTurnEntry.refId)
      : null;
  const masterBlockingStatusLabel =
    activeTurnTracker.active &&
    activeTurnEntry &&
    activeTurnEntry.entityKind !== 'trainer'
      ? [
          activeTurnMonForBanner?.flinched ? 'Tentennato' : null,
          (activeTurnEntry.refId === attackerRefId &&
            Boolean(activeBattlefield.attackerMustRecharge)) ||
          (activeTurnEntry.refId === defenderRefId &&
            Boolean(activeBattlefield.defenderMustRecharge))
            ? 'In Ricarica'
            : null,
        ]
          .filter(Boolean)
          .join(' e ') || null
      : null;

  const masterTurnBanner = resolveArenaTurnBannerState({
    combatantCount: isLive ? roomCombatants.length : allLocalCombatants.length,
    turnTracker: activeTurnTracker,
    isLive,
    isMaster: isMasterViewAdmin,
    localPlayerId: roomPlayerId,
    pendingReaction: activeArena.pendingReaction,
    pendingReactions: activePendingReactions,
    resolveOwnerName: resolveMasterOwnerLabel,
    isDefenderNpcOrWild: isMasterPromptDefenderNpcOrWild,
    accuracyHit:
      Boolean(effectiveAccuracyResult?.hit) &&
      !effectiveReactionResult?.succeeded,
    hitResolved: effectiveHitResolved,
    attackerRefId,
    attackerOwnerId: attackerRefId
      ? (combatantOwnerById[attackerRefId] ?? null)
      : null,
    blockingStatusLabel: masterBlockingStatusLabel,
    shouldEndRound: Boolean(nextTurnPreview?.shouldEndRound),
    currentAttackerRefId: attackerRefId,
  });

  const masterBannerTone = MASTER_BANNER_TONE_STYLES[masterTurnBanner.tone];

  const masterUiCtx: MasterUiCtx = {
    data,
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
    roomPlayerId,
    swapRoomCombatants,
    setRoomActionNumber,
    setRoomModifier,
    applyRoomMoveStatChange,
    resetRoomModifiers,
    clearRoomLog,
    addRoomCaughtPokemon,
    removeRoomWild,
    isLive,
    activeDefenseMode,
    activeWeather,
    activeSceneClock,
    activeArena,
    masterBattleOptions,
    activeBattlefield,
    patchBattlefield,
    patchMasterOptionsUnified,
    masterArenaTab,
    setMasterArenaTab,
    activeNpcRoster,
    roomCombatants,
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
    activeTurnTracker,
    isTrackerAutoCounting,
    sortedTurnEntries,
    activeTurnEntry,
    attackerTurnEntry,
    pendingEntryAbilities,
    victoryFormOverrides,
    setVictoryFormOverrides,
    setLastCapturedWildInfo,
    activeNpcTrainer,
    koNpcPrompt,
    roomPlayersList,
    defaultVictoryPlayerIds,
    victoryCandidate,
    dismissedVictoryKey,
    setDismissedVictoryKey,
    combatDisobedienceInfo,
    effectiveAttackerActionNumber,
    effectiveDefenderActionNumber,
    canAdvanceCurrentTurn,
    showCombatLogDrawer,
    setShowCombatLogDrawer,
    effectiveHoldBackHalf,
    effectiveShieldActive,
    effectiveExtraDice,
    effectiveAttackerInit,
    effectiveDefenderInit,
    effectiveAccuracyResult,
    effectiveReactionResult,
    effectiveDamageResult,
    effectiveDamageApplied,
    effectiveEffectsApplied,
    effectiveBallId,
    effectiveThrowRollResult,
    effectiveCaptureResult,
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
    manualTargetIds,
    setManualTargetIds,
    addAllyRefId,
    setAddAllyRefId,
    addFoeRefId,
    setAddFoeRefId,
    setMultiKoSelections,
    lastMultiHitSummary,
    setLastMultiHitSummary,
    resolveHitBusy,
    victoryBusy,
    recruitBusy,
    setRecruitBusy,
    recruitInFlightRef,
    entryAbilityBusyId,
    multiKoBusy,
    clashDamageApplied,
    combatantsById,
    battleSides,
    scheduleBannerScroll,
    activeRedirections,
    resolvedMoveTargets,
    activePendingReactions,
    allyBenchCandidates,
    foeBenchCandidates,
    multiKoQueue,
    effectiveMultiKoSelections,
    resolveAbilityNameIt,
    attackerDerived,
    defenderDerived,
    moveEffectivenessPreview,
    selectedMoveFormulaPills,
    accuracyPreview,
    damagePreview,
    attackerHeldWarnings,
    emergencyPivotCandidates,
    mutateCombatantPokemon,
    logCombatEvent,
    patchLiveBattle,
    applyHeldBerryCheck,
    resolveTrainerEntryHp,
    resolveCombatantByRef,
    clearActivePendingReaction,
    resolveActivePendingReaction,
    handleStartBattleRollInitiatives,
    handleApplyPendingEntryAbility,
    handleDismissPendingEntryAbility,
    handleDeployNpcReplacement,
    handleCompleteBattleWithRewards,
    handleChangeBattleFormat,
    handleAddSlotToSide,
    handleRemoveSlotFromSide,
    handleSelectSlotAsAttacker,
    handleToggleManualTarget,
    handleQuickResolveParallelReaction,
    handleClearParallelReactions,
    handleDeployAllMultiKoReplacements,
    handleSwitchCombatant,
    handleCompleteEmergencyPivot,
    handleResetEncounterUnified,
    handleSpendWillForPain,
    handleRollAccuracy,
    handleRollDamageOnly,
    handleReaction,
    handleUseDefenderReactionMove,
    handleApplyClashDamage,
    handleResolveHitOneTap,
    handleApplyDamage,
    handleApplyMoveEffects,
    addCombatantRefId,
    setAddCombatantRefId,
    switchLimitWarning,
    setSwitchLimitWarning,
    hpByRefId,
    nextTurnPreview,
    handleToggleTrickRoom,
    handleToggleFreeplayPause,
    handleAddCombatantToTracker,
    handleRemoveCombatantFromTracker,
    handleAdjustTrackerActions,
    handleDelayActiveTurn,
    handleJumpToTurn,
    incrementCombatantActions,
    handleEndRound,
    handleCompleteTurn,
    handleConsumeBlockingStatusAndAdvance,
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
    handleRollTrainerThrow,
    handleAttemptCapture,
    handleAddCaughtToTeam,
    handleAttemptWildEscape,
    handleRollCombatDisobedience,
    masterTurnBanner,
    masterBannerTone,
    isMasterViewAdmin,
    isMasterPromptDefenderNpcOrWild,
    resolveMasterOwnerLabel,
    trickRoomActive,
    effectiveSceneIgnoredPain,
  };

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
            Arena Master
          </h1>
          <span className="font-mono-num rounded-md border border-[#A67213]/60 bg-[#D99B26]/20 px-2 py-0.5 text-[11px] font-bold text-[#F9EAC7]">
            Round {activeArena.round}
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
                  ? `Ultima azione: ${liveBattle.lastActorName}`
                  : undefined
              }
            >
              {roomIsOnline && roomStatus === 'connected' ? (
                <Radio
                  className="h-3 w-3 animate-pulse text-[#34D399]"
                  aria-hidden="true"
                />
              ) : (
                <WifiOff className="h-3 w-3 text-[#FBBF24]" aria-hidden="true" />
              )}
              <span>
                Live <code className="font-mono-num font-bold">{roomCode}</code>
              </span>
              <span className="inline-flex items-center gap-0.5 opacity-85">
                <Users className="h-3 w-3" aria-hidden="true" />
                {Object.keys(roomPlayers ?? {}).length}
              </span>
              {roomErrorMessage && (
                <span className="font-bold text-[#FCA5A5]">
                  • {roomErrorMessage}
                </span>
              )}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-1 text-xs">
            <label htmlFor="arena-weather" className="text-[var(--pr-text-muted)]">
              Meteo:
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
              <option value="none" className="bg-[var(--pr-surface)]">Normale</option>
              <option value="sunny" className="bg-[var(--pr-surface)]">Sole</option>
              <option value="rain" className="bg-[var(--pr-surface)]">Pioggia</option>
              <option value="sandstorm" className="bg-[var(--pr-surface)]">Terrempesta</option>
              <option value="hail" className="bg-[var(--pr-surface)]">Grandine / Neve</option>
            </select>
            {activeWeather !== 'none' && weatherRoundsLeft > 0 && (
              <span className="font-mono-num rounded bg-[var(--pr-accent-sky)]/20 px-1 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky)]">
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
            title="Inverti Attaccante e Bersaglio"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Inverti</span>
          </button>

          <button
            type="button"
            onClick={handleEndRound}
            className="pr-target-min inline-flex items-center gap-1 rounded-lg bg-[var(--pr-accent-gold)] px-2.5 py-1 text-xs font-bold text-[var(--pr-on-gold)] hover:bg-[var(--pr-accent-gold)]/90"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Fine Round</span>
          </button>

          <div
            className="ml-2 flex items-center gap-1.5 border-l border-white/20 pl-2.5"
            data-reset-guard="master-header"
          >
            {confirmingReset ? (
              <fieldset
                aria-label="Conferma reset scontro"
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
                  Conferma Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  className="pr-btn-secondary px-2 py-1 text-xs"
                >
                  Annulla
                </button>
              </fieldset>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingReset(true)}
                className="pr-btn-secondary border-[var(--pr-accent-crimson)]/40 px-2.5 py-1 text-xs text-[#FCA5A5] hover:border-[var(--pr-accent-crimson)]/70"
              >
                Reset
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
            aria-label="Chiudi avviso errore risoluzione colpo"
            className="pr-target-min pr-focus-ring inline-flex shrink-0 items-center justify-center rounded-md p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <ArenaMasterBanners ctx={masterUiCtx} />

      <ArenaTurnTrackerBar ctx={masterUiCtx} />

      <ArenaReactionsAndPivot ctx={masterUiCtx} />

      <ArenaBattleHud ctx={masterUiCtx} />

      {/* PLANCIA AZIONI MASTER — 4 TAB ORIZZONTALI */}
      <nav aria-label="Console di battaglia Master">
        <div
          role="tablist"
          aria-label="Console di battaglia Master"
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
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>

      <div {...masterTablist.getPanelProps(masterArenaTab)}>
        {masterArenaTab === 'fight' && <MasterFightTab ctx={masterUiCtx} />}
        {masterArenaTab === 'switch' && <MasterSwitchTab ctx={masterUiCtx} />}
        {masterArenaTab === 'actions' && <MasterActionsTab ctx={masterUiCtx} />}
        {masterArenaTab === 'controls' && <MasterControlsTab ctx={masterUiCtx} />}
      </div>
    </div>
  );
}

export default MasterArenaShell;
