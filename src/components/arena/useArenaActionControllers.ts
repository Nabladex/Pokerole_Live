import { useArenaCaptureAndEscape } from './useArenaCaptureAndEscape';
import { useArenaCombatResolution } from './useArenaCombatResolution';
import type { ArenaDerivedState } from './useArenaDerivedState';
import { useArenaEndRound } from './useArenaEndRound';
import { useArenaFieldAndSession } from './useArenaFieldAndSession';
import { useArenaReactionsAndSwitch } from './useArenaReactionsAndSwitch';
import { useArenaTurnTracker } from './useArenaTurnTracker';

export interface UseArenaActionControllersParams {
  derived: ArenaDerivedState;
  enableMasterPreviews: boolean;
  effectiveMultiKoSelections?: Record<string, string>;
}

export function useArenaActionControllers({
  derived,
  enableMasterPreviews,
  effectiveMultiKoSelections,
}: UseArenaActionControllersParams) {
  const {
    data,
    uiRole,
    team,
    wildRoster,
    trainer,
    setArenaActionNumber,
    updateArenaBattlefield,
    setArenaTurnTracker,
    toggleArenaFreeplayPause,
    applyTurnSelectionToArena,
    enqueueEntryAbilityPrompts,
    appendCombatLog,
    updateTrainer,
    addCaughtOrObtainedPokemon,
    removeWildPokemon,
    recordLocalBallFetch,
    roomPlayers,
    roomPlayerId,
    setRoomTurnTracker,
    adjustRoomCombatantActions,
    enqueueRoomEntryAbilityPrompts,
    updateRoomBattlefield,
    addRoomCaughtPokemon,
    removeRoomWild,
    recordRoomBallFetch,
    isLive,
    activeDefenseMode,
    activeWeather,
    activeSceneClock,
    activeArena,
    masterBattleOptions,
    activeBattlefield,
    patchBattlefield,
    activeNpcRoster,
    roomCombatants,
    groupedRoomCombatants,
    allLocalCombatants,
    attackerCombatant,
    defenderCombatant,
    localAttacker,
    localDefender,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    trickRoomActive,
    activeTurnTracker,
    isTrackerAutoCounting,
    activeTurnEntry,
    setDismissedVictoryKey,
    setLastCapturedWildInfo,
    activeNpcTrainer,
    attackerOwnerTrainer,
    canAdvanceCurrentTurn,
    setPostMoveAppliedForRoll,
    setHitResolved,
    setWillSpentForRoll,
    setOverrideOutOfRange,
    weatherRoundsLeft,
    setWeatherRoundsLeft,
    terrainRoundsLeft,
    setTerrainRoundsLeft,
    screenRoundsLeft,
    setScreenRoundsLeft,
    setUseZMoveNext,
    effectiveBallId,
    effectiveCaptureResult,
    setManualTargetIds,
    setActionIncrementedForRoll,
    setLastMultiHitSummary,
    combatantsById,
    battleSides,
    clashAppliedRef,
    setClashDamageApplied,
    attackerDerived,
    defenderDerived,
    commitEndRoundUnified,
    mutateCombatantPokemon,
    logCombatEvent,
    patchLiveBattle,
    applyHeldBerryCheck,
    resolveCombatantByRef,
  } = derived;

  const turnTracker = useArenaTurnTracker({
    data,
    isLive,
    roomPlayerId,
    roomPlayers,
    roomCombatants,
    groupedRoomCombatants,
    allLocalCombatants,
    team,
    wildRoster,
    trainer,
    activeNpcRoster,
    activeNpcTrainer,
    activeArena,
    activeWeather,
    activeBattlefield,
    activeDefenseMode,
    activeTurnTracker,
    activeTurnEntry,
    isTrackerAutoCounting,
    attackerRefId,
    defenderRefId,
    attackerCombatant,
    defenderCombatant,
    localAttacker,
    localDefender,
    combatantsById,
    battleSides,
    trickRoomActive,
    patchBattlefield,
    resolveCombatantByRef,
    patchLiveBattle,
    logCombatEvent,
    onResetForNewBattle: () => {
      setLastCapturedWildInfo(null);
      setDismissedVictoryKey(null);
      setManualTargetIds(undefined);
      setLastMultiHitSummary(null);
      setHitResolved(false);
      setWillSpentForRoll(false);
      setPostMoveAppliedForRoll(false);
      setActionIncrementedForRoll(false);
      setOverrideOutOfRange(false);
      setUseZMoveNext(false);
      setClashDamageApplied(false);
      clashAppliedRef.current = false;
    },
    onResetForTurnJump: () => {
      setHitResolved(false);
      setWillSpentForRoll(false);
      setOverrideOutOfRange(false);
    },
    setRoomTurnTracker,
    applyTurnSelectionToArena,
    appendCombatLog,
    adjustRoomCombatantActions,
    setArenaTurnTracker,
    setArenaActionNumber,
    toggleArenaFreeplayPause,
    enqueueRoomEntryAbilityPrompts,
    enqueueEntryAbilityPrompts,
    enableMasterPreviews,
  });

  const endRound = useArenaEndRound({
    data,
    activeArena,
    activeWeather,
    activeBattlefield,
    activeDefenseMode,
    activeTurnTracker,
    activeTurnEntry,
    canAdvanceCurrentTurn,
    trickRoomActive,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    attackerMaxHp: attackerDerived?.maxHp,
    defenderMaxHp: defenderDerived?.maxHp,
    combatantsById,
    battleSides,
    weatherRoundsLeft,
    setWeatherRoundsLeft,
    terrainRoundsLeft,
    setTerrainRoundsLeft,
    screenRoundsLeft,
    setScreenRoundsLeft,
    applyHeldBerryCheck,
    commitEndRoundUnified,
    mutateCombatantPokemon,
    patchBattlefield,
    patchLiveBattle,
    buildHpByRefId: turnTracker.buildHpByRefId,
    syncTurnTrackerUpdate: turnTracker.syncTurnTrackerUpdate,
    resolveCombatantByRef,
    logCombatEvent,
    onResetForNewRound: () => {
      turnTracker.setSwitchLimitWarning(null);
      setHitResolved(false);
      setWillSpentForRoll(false);
      setOverrideOutOfRange(false);
      setClashDamageApplied(false);
      clashAppliedRef.current = false;
    },
    onResetForTurnAdvance: () => {
      setHitResolved(false);
      setWillSpentForRoll(false);
      setOverrideOutOfRange(false);
    },
  });

  const captureAndEscape = useArenaCaptureAndEscape({
    isLive,
    uiRole,
    trainer,
    team,
    activeSceneClock,
    activeArena,
    activeBattlefield,
    activeDefenseMode,
    activeTurnTracker,
    isTrackerAutoCounting,
    activeNpcTrainer,
    masterBattleOptions,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    defenderSpecies,
    attackerOwnerTrainer,
    combatantsById,
    battleSides,
    effectiveBallId,
    effectiveCaptureResult,
    setLastCapturedWildInfo,
    updateTrainer,
    incrementCombatantActions: turnTracker.incrementCombatantActions,
    recordRoomBallFetch,
    recordLocalBallFetch,
    addRoomCaughtPokemon,
    removeRoomWild,
    addCaughtOrObtainedPokemon,
    removeWildPokemon,
    updateRoomBattlefield,
    updateArenaBattlefield,
    syncTurnTrackerUpdate: turnTracker.syncTurnTrackerUpdate,
    patchLiveBattle,
    logCombatEvent,
    enableMasterPreviews,
  });

  const fieldAndSession = useArenaFieldAndSession({
    derived,
    startBattleRollInitiatives: turnTracker.handleStartBattleRollInitiatives,
    buildTurnCombatantInput: turnTracker.buildTurnCombatantInput,
    syncTurnTrackerUpdate: turnTracker.syncTurnTrackerUpdate,
    setLastWildEscapeResult: captureAndEscape.setLastWildEscapeResult,
    setBallFetchMsg: captureAndEscape.setBallFetchMsg,
    setAddedCaughtMsg: captureAndEscape.setAddedCaughtMsg,
  });

  const reactionsAndSwitch = useArenaReactionsAndSwitch({
    derived,
    setSwitchLimitWarning: turnTracker.setSwitchLimitWarning,
    buildTurnCombatantInput: turnTracker.buildTurnCombatantInput,
    syncTurnTrackerUpdate: turnTracker.syncTurnTrackerUpdate,
    incrementCombatantActions: turnTracker.incrementCombatantActions,
    enqueueDetectedEntryAbilities: fieldAndSession.enqueueDetectedEntryAbilities,
    effectiveMultiKoSelections,
    enableMasterPreviews,
  });

  const combatResolution = useArenaCombatResolution({
    derived,
    incrementCombatantActions: turnTracker.incrementCombatantActions,
  });

  return {
    turnTracker,
    endRound,
    captureAndEscape,
    fieldAndSession,
    reactionsAndSwitch,
    combatResolution,
  };
}
