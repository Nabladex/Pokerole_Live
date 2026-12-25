import {
  AlertTriangle,
  ArrowLeftRight,
  Radio,
  RefreshCw,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import battleSketchImg from '../assets/corebook/sketches/battle.webp';
import {
  activateDynamax,
  activateMegaEvolution,
  activateTerastallize,
  applyDamageToPokemon,
  applyItemToPokemon,
  calculateDerivedStats,
  canUseMoveAsPriorityReaction,
  createEmptyTransformation,
  getDefenderShieldReduction,
  getEffectiveMoveType,
  getEffectiveTypesWithEnvironment,
  maintainMegaEvolution,
  markTeraFirstMoveUsed,
  normalizeTrainer,
  resolveArenaTurnBannerState,
  resolveMultiHitAttack,
  revertMegaEvolution,
  rollInitiative,
  rollMorphosynchroStatusCure,
  shouldConsumeTeraFirstMove,
} from '../engine';
import { useRovingTablist } from '../hooks/useRovingTablist';
import {
  type BattleFormat,
  type PendingReactionPrompt,
  type PokemonInstance,
  type PokemonType,
  type StatModifiers,
  type WeatherId,
} from '../types';
import {
  PlayerArenaView,
  type PlayerCombatantGroup,
} from './PlayerArenaView';
import {
  MASTER_BANNER_TONE_STYLES,
  buildAccuracyInput,
  buildDamageApplicationOptions,
  isMasterPromptDefenderNpcOrWildPure,
  resolveMasterOwnerLabelPure,
} from './arena/helpers';
import type {
  ArenaTabProps,
  MasterArenaTabId,
} from './arena/types';
import { useArenaCaptureAndEscape } from './arena/useArenaCaptureAndEscape';
import { useArenaEndRound } from './arena/useArenaEndRound';
import { useArenaTurnTracker } from './arena/useArenaTurnTracker';
import { ArenaBattleHud } from './arena/ArenaBattleHud';
import { ArenaIdleScreen } from './arena/ArenaIdleScreen';
import { ArenaMasterBanners } from './arena/ArenaMasterBanners';
import { ArenaReactionsAndPivot } from './arena/ArenaReactionsAndPivot';
import { ArenaTurnTrackerBar } from './arena/ArenaTurnTrackerBar';
import { MasterActionsTab } from './arena/MasterActionsTab';
import { MasterControlsTab } from './arena/MasterControlsTab';
import { MasterFightTab } from './arena/MasterFightTab';
import { MasterSwitchTab } from './arena/MasterSwitchTab';
import type { MasterUiCtx } from './arena/masterUiTypes';
import { useArenaCombatResolution } from './arena/useArenaCombatResolution';
import { useArenaDerivedState } from './arena/useArenaDerivedState';
import { useArenaFieldAndSession } from './arena/useArenaFieldAndSession';
import { useArenaReactionsAndSwitch } from './arena/useArenaReactionsAndSwitch';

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

export function ArenaTab({
  data,
  pendingArenaRequest = null,
  arenaFocusToken = 0,
  onCompleteMasterRequest,
  onDismissMasterRequest,
}: ArenaTabProps) {
  const derived = useArenaDerivedState(data);
  const {
    uiRole, team, wildRoster, trainer, swapArenaCombatants, setArenaActionNumber,
    setArenaModifier, applyArenaMoveStatChange, resetArenaModifiers,
    updateArenaBattlefield, advanceArenaRound, startArenaBattle, setArenaTurnTracker,
    toggleArenaFreeplayPause, applyTurnSelectionToArena, enqueueEntryAbilityPrompts,
    appendCombatLog, clearCombatLog, updateTrainer, addCaughtOrObtainedPokemon,
    removeWildPokemon, recordLocalBallFetch, roomStatus, roomCode, roomDoc,
    roomPlayerId, roomIsOnline, roomErrorMessage, swapRoomCombatants,
    setRoomActionNumber, setRoomModifier, applyRoomMoveStatChange, resetRoomModifiers,
    advanceRoomRound, startRoomArenaBattle, setRoomTurnTracker, adjustRoomCombatantActions,
    enqueueRoomEntryAbilityPrompts, updateRoomBattlefield, clearRoomLog,
    addRoomCaughtPokemon, removeRoomWild, recordRoomBallFetch, applyRoomBagItem,
    isLive, isRoomMaster, activeDefenseMode, activeWeather, activeSceneClock,
    activeArena, masterBattleOptions, activeBattlefield, patchBattlefield,
    patchMasterOptionsUnified, liveBattle, masterArenaTab, setMasterArenaTab,
    showCombatLogDrawer, setShowCombatLogDrawer, activeNpcRoster, roomCombatants,
    groupedRoomCombatants, allLocalCombatants, groupedLocalCombatants,
    attackerCombatant, defenderCombatant, localAttacker, localDefender, attacker,
    defender, attackerRefId, defenderRefId, attackerSpecies, defenderSpecies,
    trickRoomActive, activeTurnTracker, isTrackerAutoCounting,
    sortedTurnEntries, activeTurnEntry, attackerTurnEntry, pendingEntryAbilities,
    dismissedVictoryKey, setDismissedVictoryKey, victoryFormOverrides,
    setVictoryFormOverrides, setLastCapturedWildInfo, activeNpcTrainer, koNpcPrompt,
    roomPlayersList, defaultVictoryPlayerIds, victoryCandidate, attackerOwnerTrainer,
    combatDisobedienceInfo, effectiveAttackerActionNumber,
    effectiveDefenderActionNumber, canAdvanceCurrentTurn, setClashMoveId,
    setPostMoveAppliedForRoll, hitChecklist, setHitChecklist,
    setHitResolved, showHitExceptions, setShowHitExceptions, setWillSpentForRoll,
    skipTwoTurnCharge, setSkipTwoTurnCharge, overrideOutOfRange, setOverrideOutOfRange,
    weatherRoundsLeft, setWeatherRoundsLeft, terrainRoundsLeft, setTerrainRoundsLeft,
    screenRoundsLeft, setScreenRoundsLeft, pendingPivotSwitch, setPendingPivotSwitch,
    pendingEmergencyPivot, setPendingEmergencyPivot, teraSelect, setTeraSelect,
    useZMoveNext, setUseZMoveNext, inflictTargetSide, setInflictTargetSide,
    effectiveHoldBackHalf, effectiveShieldActive, effectiveExtraDice,
    effectiveSceneIgnoredPain, effectiveAttackerInit, effectiveDefenderInit,
    effectiveAccuracyResult, effectiveReactionResult, effectiveDamageResult,
    effectiveDamageApplied, effectiveEffectsApplied, effectiveHitResolved, effectiveBallId,
    effectiveThrowRollResult, effectiveCaptureResult, attackerIgnoredPain,
    defenderIgnoredPain, activeMoveId, activeClashMoveId, selectedMove, clashMove,
    manualTargetIds, setManualTargetIds, addAllyRefId, setAddAllyRefId, addFoeRefId,
    setAddFoeRefId, setMultiKoSelections, setActionIncrementedForRoll,
    lastMultiHitSummary, setLastMultiHitSummary, combatantsById, combatantOwnerById,
    battleSides, clashAppliedRef, recruitInFlightRef, scheduleBannerScroll,
    recruitBusy, setRecruitBusy, clashDamageApplied, setClashDamageApplied,
    activeRedirections, resolvedMoveTargets, activePendingReactions,
    allyBenchCandidates, foeBenchCandidates, multiKoQueue, effectiveMultiKoSelections,
    resolveAbilityNameIt, attackerDerived, defenderDerived, moveEffectivenessPreview,
    selectedMoveFormulaPills, accuracyPreview, damagePreview, mutateCombatantPokemon,
    logCombatEvent, applyWeatherChangeUnified, patchLiveBattle, attackerHeldWarnings,
    applyHeldBerryCheck, resolveTrainerEntryHp, resolveCombatantByRef,
    clearActivePendingReaction, resolveActivePendingReaction,
  } = derived;

  const masterTablist = useRovingTablist<MasterArenaTabId>({
    tabs: MASTER_ARENA_TAB_IDS,
    activeTab: masterArenaTab,
    onSelect: setMasterArenaTab,
  });

  const {
    addCombatantRefId,
    setAddCombatantRefId,
    switchLimitWarning,
    setSwitchLimitWarning,
    buildHpByRefId,
    hpByRefId,
    nextTurnPreview,
    buildTurnCombatantInput,
    syncTurnTrackerUpdate,
    incrementCombatantActions,
    handleStartBattleRollInitiatives: startBattleRollInitiatives,
    handleAddCombatantToTracker,
    handleRemoveCombatantFromTracker,
    handleJumpToTurn,
    handleAdjustTrackerActions,
    handleDelayActiveTurn,
    handleToggleFreeplayPause,
    handleToggleTrickRoom,
  } = useArenaTurnTracker({
    data,
    isLive,
    roomPlayerId,
    roomPlayers: roomDoc?.players,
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
  });

  const {
    handleEndRound,
    handleCompleteTurn,
    handleConsumeBlockingStatusAndAdvance,
  } = useArenaEndRound({
    data,
    isLive,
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
    applyRoomMoveStatChange,
    applyArenaMoveStatChange,
    applyHeldBerryCheck,
    applyWeatherChangeUnified,
    mutateCombatantPokemon,
    updateRoomBattlefield,
    updateArenaBattlefield,
    patchBattlefield,
    patchLiveBattle,
    buildHpByRefId,
    syncTurnTrackerUpdate,
    resolveCombatantByRef,
    advanceRoomRound,
    advanceArenaRound,
    clearActivePendingReaction,
    logCombatEvent,
    onResetForNewRound: () => {
      setSwitchLimitWarning(null);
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

  const {
    escapeMasterOverride,
    setEscapeMasterOverride,
    lastWildEscapeResult,
    setLastWildEscapeResult,
    ballFetchMsg,
    setBallFetchMsg,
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
  } = useArenaCaptureAndEscape({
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
    incrementCombatantActions,
    recordRoomBallFetch,
    recordLocalBallFetch,
    addRoomCaughtPokemon,
    removeRoomWild,
    addCaughtOrObtainedPokemon,
    removeWildPokemon,
    updateRoomBattlefield,
    updateArenaBattlefield,
    syncTurnTrackerUpdate,
    patchLiveBattle,
    logCombatEvent,
  });


  const {
    victoryBusy,
    entryAbilityBusyId,
    handleStartBattleRollInitiatives,
    enqueueDetectedEntryAbilities,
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
  } = useArenaFieldAndSession({
    derived,
    startBattleRollInitiatives,
    buildTurnCombatantInput,
    syncTurnTrackerUpdate,
    setLastWildEscapeResult,
    setBallFetchMsg,
    setAddedCaughtMsg,
  });

  const {
    multiKoBusy,
    handleDeployNpcReplacement,
    handleQuickResolveParallelReaction,
    handleClearParallelReactions,
    handlePlayerResolvePendingReactionById,
    handleDeployConfirmedMultiKoReplacements,
    handleDeployAllMultiKoReplacements,
    handleSwitchCombatant,
    emergencyPivotCandidates,
    handleCompleteEmergencyPivot,
    handleReaction,
    handleUseDefenderReactionMove,
    handleApplyClashDamage,
  } = useArenaReactionsAndSwitch({
    derived,
    setSwitchLimitWarning,
    buildTurnCombatantInput,
    syncTurnTrackerUpdate,
    incrementCombatantActions,
    enqueueDetectedEntryAbilities,
  });

  const {
    resolveHitBusy,
    resolveHitError,
    clearResolveHitError,
    handleResolveHitOneTap,
    handleRollAccuracy,
    handleRollDamageOnly,
    handleApplyDamage,
    handleApplyMoveEffects,
  } = useArenaCombatResolution({
    derived,
    incrementCombatantActions,
  });

  const isMasterViewAdmin = isLive ? isRoomMaster : true;
  const isArenaIdle = (activeArena.battleStatus ?? 'idle') === 'idle';

  const handleStartArenaBattle = (format: BattleFormat) => {
    if (isLive) {
      void startRoomArenaBattle(format);
      return;
    }
    startArenaBattle(format);
  };

  const normPlayerTrainer = normalizeTrainer(trainer);
  const playerOwnTeam: Array<{ refId: string; pokemon: PokemonInstance }> =
    isLive
      ? roomCombatants
          .filter((c) => c.isLocalOwner)
          .map((c) => ({ refId: c.refId, pokemon: c.pokemon }))
      : team.map((pk) => ({ refId: pk.instanceId, pokemon: pk }));

  if (isArenaIdle) {
    return (
      <div className="space-y-4">
        {isLive && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] px-3.5 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--pr-text)]">
              {roomIsOnline ? (
                <Radio
                  className="h-3.5 w-3.5 text-[var(--pr-accent-emerald)]"
                  aria-hidden="true"
                />
              ) : (
                <WifiOff
                  className="h-3.5 w-3.5 text-[var(--pr-accent-crimson-text)]"
                  aria-hidden="true"
                />
              )}
              Stanza Live {roomCode}
            </span>
            <span className="text-[var(--pr-text-muted)]">
              {roomStatus === 'reconnecting'
                ? 'Riconnessione in corso...'
                : roomIsOnline
                  ? 'Connesso'
                  : 'Offline'}
            </span>
          </div>
        )}
        <ArenaIdleScreen
          isLive={isLive}
          isMaster={isMasterViewAdmin}
          onStartBattle={handleStartArenaBattle}
          pendingMasterRequest={pendingArenaRequest}
          onCompleteMasterRequest={onCompleteMasterRequest}
          onDismissMasterRequest={onDismissMasterRequest}
          trainerName={normPlayerTrainer.name}
          ownTeam={playerOwnTeam}
        />
      </div>
    );
  }

  if (uiRole === 'player' || (isLive && !isRoomMaster)) {
    const playerGroups: PlayerCombatantGroup[] = isLive
      ? groupedRoomCombatants.map((g) => ({
          key: g.key,
          label: g.label,
          items: g.items.map((c) => ({ refId: c.refId, pokemon: c.pokemon })),
        }))
      : groupedLocalCombatants.map((g) => ({
          key: g.key,
          label: g.label,
          items: g.items.map((pk) => ({ refId: pk.instanceId, pokemon: pk })),
        }));

    return (
      <PlayerArenaView
        data={data}
        isLive={isLive}
        roomCode={roomCode}
        roomPlayerId={roomPlayerId}
        isRoomMaster={isRoomMaster}
        trickRoomActive={trickRoomActive}
        trainer={normPlayerTrainer}
        ownTeam={playerOwnTeam}
        attacker={attacker}
        defender={defender}
        attackerSpecies={attackerSpecies}
        defenderSpecies={defenderSpecies}
        attackerDerived={attackerDerived}
        defenderDerived={defenderDerived}
        attackerRefId={attackerRefId}
        defenderRefId={defenderRefId}
        attackerIgnoredPain={attackerIgnoredPain}
        defenderIgnoredPain={defenderIgnoredPain}
        arena={activeArena}
        battlefield={activeBattlefield}
        masterBattleOptions={masterBattleOptions}
        groups={playerGroups}
        activeWeather={activeWeather}
        sceneClock={activeSceneClock}
        inCave={inCave}
        isNight={isNight}
        inWater={inWater}
        hasCaptureEnvOverride={hasCaptureEnvOverride}
        selectedMove={selectedMove}
        activeMoveId={activeMoveId}
        accuracyResult={effectiveAccuracyResult}
        reactionResult={effectiveReactionResult}
        damageResult={effectiveDamageResult}
        damageApplied={effectiveDamageApplied}
        effectsApplied={effectiveEffectsApplied}
        attackerInit={effectiveAttackerInit}
        defenderInit={effectiveDefenderInit}
        ballId={effectiveBallId}
        throwResult={effectiveThrowRollResult}
        captureResult={effectiveCaptureResult}
        addedCaughtMsg={addedCaughtMsg}
        ballFetchMsg={ballFetchMsg}
        holdBackHalf={effectiveHoldBackHalf}
        shieldActive={effectiveShieldActive}
        extraDice={effectiveExtraDice}
        hasClashMove={Boolean(clashMove)}
        hideEnemyDetails={Boolean(isLive && roomDoc?.hideEnemyDetails)}
        useZMoveNext={useZMoveNext}
        pendingPivotSwitch={
          pendingPivotSwitch
            ? {
                fromRefId: pendingPivotSwitch.fromRefId,
                fromNickname: pendingPivotSwitch.fromNickname,
                moveNameIt: pendingPivotSwitch.moveNameIt,
                passesStatBoosts: pendingPivotSwitch.passesStatBoosts,
                savedActionNumber: pendingPivotSwitch.savedActionNumber,
                isBatonPass: pendingPivotSwitch.isBatonPass,
                batonPassSummaryNotes:
                  pendingPivotSwitch.batonPassPayload?.summaryNotesIt,
              }
            : null
        }
        pendingEmergencyPivot={pendingEmergencyPivot}
        onCompleteEmergencyPivot={handleCompleteEmergencyPivot}
        onDismissEmergencyPivot={() => setPendingEmergencyPivot(null)}
        pendingMasterRequest={pendingArenaRequest}
        masterRequestFocusToken={arenaFocusToken}
        onCompleteMasterRequest={onCompleteMasterRequest}
        onDismissMasterRequest={onDismissMasterRequest}
        onSelectMove={(id) => patchLiveBattle({ selectedMoveId: id })}
        onUseMove={() => {
          handleRollAccuracy(true);
          if (
            pendingArenaRequest?.kind === 'arena_reaction' &&
            (pendingArenaRequest.reaction === 'arena_action' ||
              pendingArenaRequest.reaction === 'reaction')
          ) {
            onCompleteMasterRequest?.(
              `Mossa usata: ${selectedMove?.nameIt ?? 'Attacco'}`,
            );
          }
        }}
        onUseMultiHit={(hits) => {
          if (
            !selectedMove ||
            !attacker ||
            !attackerSpecies ||
            !defender ||
            !defenderSpecies ||
            !defenderRefId
          ) {
            return;
          }
          const clampedHits = Math.max(1, Math.min(5, Math.floor(hits)));
          const res = resolveMultiHitAttack(
            buildAccuracyInput({
              attacker,
              attackerSpecies,
              move: selectedMove,
              defender,
              actionNumber: effectiveAttackerActionNumber,
              defenseMode: activeDefenseMode,
              battlefield: activeBattlefield,
              weather: activeWeather,
              attackerRefId,
              defenderRefId,
              attackerModifiers: activeArena.attackerModifiers,
              ignoredPainSuccesses: attackerIgnoredPain,
              extraDice: effectiveExtraDice,
            }),
            {
              attacker,
              attackerSpecies,
              defender,
              defenderSpecies,
              move: selectedMove,
              defenseMode: activeDefenseMode,
              attackerModifiers: activeArena.attackerModifiers,
              defenderModifiers: activeArena.defenderModifiers,
              ignoredPainSuccesses: attackerIgnoredPain,
              holdBackHalf: effectiveHoldBackHalf,
              shieldReduction: effectiveShieldActive
                ? getDefenderShieldReduction(defender, data.movesMap)
                : 0,
              weather: activeWeather,
              terrain: activeBattlefield.terrain,
              defenderScreens: activeBattlefield.defenderScreens,
              attackerTransform: activeBattlefield.attackerTransform,
              defenderTransform: activeBattlefield.defenderTransform,
              defenderCover: activeBattlefield.defenderCover,
              envChallenge: activeBattlefield.envChallenge,
              itemsMap: data.itemsMap,
            },
            clampedHits,
            data.typeChart,
          );
          if (
            res.hitsLanded > 0 &&
            shouldConsumeTeraFirstMove({
              attackerTransform: activeBattlefield.attackerTransform,
              attackerSpecies,
              effectiveAttackerTypes: getEffectiveTypesWithEnvironment(
                attackerSpecies.types,
                activeBattlefield.envChallenge,
              ),
              move: selectedMove,
              effectiveMoveType: getEffectiveMoveType(
                selectedMove,
                activeWeather,
              ),
            })
          ) {
            const nextTransform = markTeraFirstMoveUsed(
              activeBattlefield.attackerTransform,
            );
            patchBattlefield({
              attackerTransform: nextTransform,
              ...(attackerRefId
                ? {
                    transformsByRefId: {
                      ...(activeBattlefield.transformsByRefId ?? {}),
                      [attackerRefId]: nextTransform,
                    },
                  }
                : {}),
            });
          }
          incrementCombatantActions(attackerRefId, 'attacker', res.hitsAttempted);
          const extraNotes: string[] = [];
          if (res.hitsLanded > 0 && res.updatedDefender) {
            mutateCombatantPokemon(defenderRefId, res.updatedDefender);
          } else if (res.totalDamage > 0) {
            const applied = applyDamageToPokemon(
              defender,
              defenderSpecies,
              res.totalDamage,
              activeDefenseMode,
              buildDamageApplicationOptions({
                attacker,
                move: selectedMove,
                itemsMap: data.itemsMap,
              }),
            );
            if (applied.survivalNoteIt) {
              extraNotes.push(applied.survivalNoteIt);
            }
            const berry = applyHeldBerryCheck(
              applied.updatedPokemon,
              defenderSpecies,
            );
            if (berry.logText) extraNotes.push(berry.logText);
            mutateCombatantPokemon(defenderRefId, berry.pokemon);
          }
          if (res.defenderStatBoosts) {
            for (const [k, delta] of Object.entries(
              res.defenderStatBoosts,
            ) as Array<[keyof StatModifiers, number | undefined]>) {
              if (!delta) continue;
              if (isLive) void applyRoomMoveStatChange('defender', k, delta);
              else applyArenaMoveStatChange('defender', k, delta);
            }
          }
          logCombatEvent(
            'attack',
            `Multi-Colpo ${selectedMove.nameIt} (×${res.hitsAttempted}): ${res.hitsLanded} colpi a segno, ${res.totalDamage} danni totali. ${res.perHitLogs.join(' | ')}${
              extraNotes.length > 0 ? ` • ${extraNotes.join(' • ')}` : ''
            }`,
          );
          if (
            pendingArenaRequest?.kind === 'arena_reaction' &&
            (pendingArenaRequest.reaction === 'arena_action' ||
              pendingArenaRequest.reaction === 'reaction')
          ) {
            onCompleteMasterRequest?.(
              `Multi-Colpo ${selectedMove.nameIt} ×${res.hitsAttempted} (${res.totalDamage} danni)`,
            );
          }
        }}
        onToggleZMove={(active) => setUseZMoveNext(active)}
        onActivateMega={() => {
          const allowFree = Boolean(masterBattleOptions.allowFreeTransformations);
          const res = activateMegaEvolution(
            normPlayerTrainer,
            activeBattlefield.attackerTransform,
            {
              allowFree,
              ...(attacker ? { pokemon: attacker } : {}),
              ...(attackerSpecies ? { species: attackerSpecies } : {}),
              defenseMode: activeDefenseMode,
            },
          );
          if (res.ok) {
            if (!allowFree) {
              updateTrainer({
                megaCharges: res.updatedTrainer.megaCharges,
                ...(typeof res.updatedTrainer.currentWill === 'number'
                  ? { currentWill: res.updatedTrainer.currentWill }
                  : {}),
              });
            }
            if (attackerRefId && res.updatedPokemon) {
              mutateCombatantPokemon(attackerRefId, res.updatedPokemon);
            }
            patchBattlefield({
              attackerTransform: res.transform,
              ...(attackerRefId
                ? {
                    transformsByRefId: {
                      ...(activeBattlefield.transformsByRefId ?? {}),
                      [attackerRefId]: res.transform,
                    },
                  }
                : {}),
            });
          }
          logCombatEvent('info', res.messageIt);
        }}
        onMaintainMega={() => {
          if (masterBattleOptions.allowFreeTransformations) {
            logCombatEvent(
              'info',
              `${attacker?.nickname ?? 'Pokémon'} mantiene la Megaevoluzione (Trasformazioni libere).`,
            );
            return;
          }
          const res = maintainMegaEvolution(
            normPlayerTrainer,
            activeBattlefield.attackerTransform,
            attacker ?? undefined,
          );
          updateTrainer({ megaCharges: res.updatedTrainer.megaCharges });
          if (attackerRefId && res.updatedPokemon && !res.maintained) {
            mutateCombatantPokemon(attackerRefId, res.updatedPokemon);
          }
          patchBattlefield({
            attackerTransform: res.transform,
            ...(attackerRefId
              ? {
                  transformsByRefId: {
                    ...(activeBattlefield.transformsByRefId ?? {}),
                    [attackerRefId]: res.transform,
                  },
                }
              : {}),
          });
          logCombatEvent('info', res.messageIt);
        }}
        onEndTransform={() => {
          const prevTransform = activeBattlefield.attackerTransform;
          if (prevTransform?.kind === 'mega') {
            const rev = revertMegaEvolution(attacker ?? undefined, prevTransform);
            if (attackerRefId && rev.updatedPokemon && rev.restoredFromSnapshot) {
              mutateCombatantPokemon(attackerRefId, rev.updatedPokemon);
            }
            patchBattlefield({
              attackerTransform: rev.transform,
              ...(attackerRefId
                ? {
                    transformsByRefId: {
                      ...(activeBattlefield.transformsByRefId ?? {}),
                      [attackerRefId]: rev.transform,
                    },
                  }
                : {}),
            });
            logCombatEvent('info', rev.messageIt);
            return;
          }
          if (
            attacker &&
            attackerRefId &&
            attackerDerived &&
            (prevTransform?.kind === 'dynamax' || prevTransform?.kind === 'gigamax')
          ) {
            const clampedHp = Math.min(attacker.currentHp, attackerDerived.maxHp);
            if (clampedHp !== attacker.currentHp) {
              mutateCombatantPokemon(attackerRefId, (p) => ({
                ...p,
                currentHp: clampedHp,
              }));
            }
          }
          const cleared = createEmptyTransformation();
          patchBattlefield({
            attackerTransform: cleared,
            ...(attackerRefId
              ? {
                  transformsByRefId: {
                    ...(activeBattlefield.transformsByRefId ?? {}),
                    [attackerRefId]: cleared,
                  },
                }
              : {}),
          });
          logCombatEvent(
            'info',
            `${attacker?.nickname ?? 'Pokémon'} termina la trasformazione.`,
          );
        }}
        onActivateDynamax={(isGigamax) => {
          if (!attacker || !attackerSpecies || !attackerRefId) return;
          const res = activateDynamax(
            attacker,
            attackerSpecies,
            activeDefenseMode,
            isGigamax,
            activeBattlefield.attackerTransform,
          );
          mutateCombatantPokemon(attackerRefId, res.updatedPokemon);
          patchBattlefield({ attackerTransform: res.transform });
          logCombatEvent('info', res.messageIt);
        }}
        onActivateTera={(teraType) => {
          const res = activateTerastallize(
            teraType,
            activeBattlefield.attackerTransform,
          );
          patchBattlefield({ attackerTransform: res.transform });
          logCombatEvent('info', res.messageIt);
        }}
        onMorphosynchroCure={() => {
          if (!attacker || !attackerRefId) return;
          const res = rollMorphosynchroStatusCure(attacker);
          if (res.cured) {
            mutateCombatantPokemon(attackerRefId, res.updatedPokemon);
          }
          logCombatEvent('status', res.summaryText);
        }}
        onUseBagItem={(item, targetRefId) => {
          const entry = playerOwnTeam.find((it) => it.refId === targetRefId);
          if (!entry) return null;
          const targetSp = data.speciesMap[entry.pokemon.speciesId];
          if (!targetSp) return null;
          if (isLive && roomPlayerId) {
            void applyRoomBagItem({
              actorPlayerId: roomPlayerId,
              targetRefId,
              item,
              targetSpecies: targetSp,
              defenseMode: activeDefenseMode,
              inBattle: true,
              consumeFromBag: true,
            }).then((txRes) => {
              if (!txRes.ok) {
                logCombatEvent('info', txRes.messageIt);
                return;
              }
              if (isTrackerAutoCounting) {
                const actRef = activeTurnTracker.activeTurnRefId ?? targetRefId;
                const actSide =
                  actRef === attackerRefId
                    ? 'attacker'
                    : actRef === defenderRefId
                      ? 'defender'
                      : null;
                incrementCombatantActions(actRef, actSide, 1);
              }
            });
            return `Uso ${item.nameIt} su ${entry.pokemon.nickname} in corso...`;
          }
          const res = applyItemToPokemon(
            normPlayerTrainer,
            entry.pokemon,
            targetSp,
            item,
            activeDefenseMode,
            { inBattle: true, consumeFromBag: true },
          );
          if (res.ok) {
            updateTrainer({ inventory: res.updatedTrainer.inventory });
            mutateCombatantPokemon(targetRefId, res.updatedPokemon);
            if (isTrackerAutoCounting) {
              const actRef = activeTurnTracker.activeTurnRefId ?? targetRefId;
              const actSide =
                actRef === attackerRefId
                  ? 'attacker'
                  : actRef === defenderRefId
                    ? 'defender'
                    : null;
              incrementCombatantActions(actRef, actSide, 1);
            }
          }
          logCombatEvent('info', res.messageIt);
          return res.messageIt;
        }}
        onReaction={(kind) => {
          const reaction = handleReaction(kind);
          if (pendingArenaRequest?.kind === 'arena_reaction') {
            onCompleteMasterRequest?.(
              reaction
                ? `${defender?.nickname ?? 'Difensore'}: ${reaction.summaryText}`
                : kind === 'evasion'
                  ? 'Schivata eseguita'
                  : 'Contrasto eseguito',
            );
          }
        }}
        onUseReactionMove={(side, rm) => {
          if (side === 'defender') {
            const text = handleUseDefenderReactionMove(rm);
            if (text && pendingArenaRequest?.kind === 'arena_reaction') {
              onCompleteMasterRequest?.(text);
            }
            return;
          }
          if (!attacker) return;
          if (rm.isShield) {
            patchLiveBattle({ shieldActive: true });
          }
          const defEffectiveTypes: PokemonType[] =
            activeBattlefield.defenderTransform?.kind === 'terastallize' &&
            activeBattlefield.defenderTransform.teraType
              ? [activeBattlefield.defenderTransform.teraType]
              : defender?.transformedState?.copiedTypes?.length
                ? defender.transformedState.copiedTypes
                : (defenderSpecies?.types ?? []);
          const prCheck = canUseMoveAsPriorityReaction(
            { ...attacker, maxHp: attackerDerived?.maxHp },
            rm,
            defEffectiveTypes,
          );
          const reactionLabel = rm.reaction
            ? `Reazione ${rm.reaction}`
            : rm.lateReaction
              ? `Reazione Tardiva ${rm.lateReaction}`
              : prCheck.abilityId === 'burla'
                ? 'Reazione 1 [Burla]'
                : prCheck.abilityId === 'aliraffica'
                  ? 'Reazione 1 [Aliraffica]'
                  : 'Reazione';
          const immuneNote = prCheck.targetImmune
            ? ' — ⚠️ Bersaglio Buio immune'
            : '';
          const text = `${attacker.nickname} usa Reazione ${rm.nameIt} (${reactionLabel})${
            rm.isShield ? ` — Scudo −${rm.shieldReduction ?? 3} danni attivo!` : ''
          }${immuneNote}.`;
          logCombatEvent('reaction', text);
          incrementCombatantActions(attackerRefId, 'attacker', 1);
          if (pendingArenaRequest?.kind === 'arena_reaction') {
            onCompleteMasterRequest?.(text);
          }
        }}
        onCompletePivotSwitch={(nextRefId) => {
          if (!pendingPivotSwitch) return;
          handleSwitchCombatant('attacker', nextRefId, {
            isPivot: true,
            passesStatBoosts: pendingPivotSwitch.passesStatBoosts,
            savedActionNumber: pendingPivotSwitch.savedActionNumber,
            savedModifiers: pendingPivotSwitch.savedModifiers,
            savedInit: pendingPivotSwitch.savedInit,
            pivotMoveNameIt: pendingPivotSwitch.moveNameIt,
            isBatonPass: pendingPivotSwitch.isBatonPass,
            batonPassPayload: pendingPivotSwitch.batonPassPayload,
            outgoingPokemonId: pendingPivotSwitch.outgoingPokemonId,
          });
        }}
        onSkipPivotSwitch={() => setPendingPivotSwitch(null)}
        onApplyDamage={handleApplyDamage}
        onApplyEffects={() => void handleApplyMoveEffects()}
        onEndRound={handleEndRound}
        onSpendWill={() => {
          handleSpendWillForPain();
          if (pendingArenaRequest?.kind === 'arena_reaction') {
            onCompleteMasterRequest?.(
              `Resisti al Dolore (1 PV)${attacker ? ` — ${attacker.nickname}` : ''}`,
            );
          }
        }}
        onRollInitiative={(side) => {
          const pk = side === 'attacker' ? attacker : defender;
          const dv = side === 'attacker' ? attackerDerived : defenderDerived;
          if (!pk || !dv) return;
          const res = rollInitiative(dv.baseInitiative);
          patchLiveBattle(
            side === 'attacker' ? { attackerInit: res } : { defenderInit: res },
          );
          logCombatEvent(
            'info',
            `Iniziativa ${pk.nickname}: ${res.base} + d6(${res.die}) = ${res.total}`,
          );
          if (
            pendingArenaRequest?.kind === 'arena_reaction' &&
            pendingArenaRequest.reaction === 'arena_action'
          ) {
            onCompleteMasterRequest?.(
              `Iniziativa ${pk.nickname}: ${res.total}`,
            );
          }
        }}
        onSelectCombatant={(side, id) => {
          handleSwitchCombatant(side, id);
          if (pendingArenaRequest?.kind === 'switch_pokemon') {
            const chosen = playerGroups
              .flatMap((g) => g.items)
              .find((it) => it.refId === id)?.pokemon;
            const verb =
              pendingArenaRequest.action === 'deploy'
                ? 'Schierato'
                : 'Cambio Pokémon →';
            onCompleteMasterRequest?.(
              `${verb} ${chosen?.nickname ?? 'Pokémon'}`,
            );
          }
        }}
        onSwap={() => {
          setHitResolved(false);
          setWillSpentForRoll(false);
          setOverrideOutOfRange(false);
          if (isLive) void swapRoomCombatants();
          else swapArenaCombatants();
          if (pendingArenaRequest?.kind === 'switch_pokemon') {
            onCompleteMasterRequest?.('Scambio Attaccante ↔ Difensore');
          }
        }}
        onSelectBall={(b) => patchLiveBattle({ ballId: b })}
        onSetCaptureFlag={(flag, value) => {
          if (flag === 'inCave') setInCaveOverride(value);
          else if (flag === 'isNight') setIsNightOverride(value);
          else setInWaterOverride(value);
        }}
        onResetCaptureFlags={() => {
          setInCaveOverride(null);
          setIsNightOverride(null);
          setInWaterOverride(null);
        }}
        onRollThrow={handleRollTrainerThrow}
        onAttemptCapture={handleAttemptCapture}
        onAddCaught={() => void handleAddCaughtToTeam()}
        onPatchBattle={patchLiveBattle}
        onWeather={applyWeatherChangeUnified}
        onActionNumber={(side, n) => {
          if (isLive) void setRoomActionNumber(side, n);
          else setArenaActionNumber(side, n);
        }}
        onModifier={(side, key, val) => {
          if (isLive) void setRoomModifier(side, key, val);
          else setArenaModifier(side, key, val);
        }}
        onResetModifiers={(side) => {
          if (isLive) void resetRoomModifiers(side);
          else resetArenaModifiers(side);
        }}
        onClearLog={() => {
          if (isLive) void clearRoomLog();
          else clearCombatLog();
        }}
        onStartBattleTurnTracker={handleStartBattleRollInitiatives}
        onCompleteTurn={handleCompleteTurn}
        onConsumeBlockingStatusAndAdvance={
          handleConsumeBlockingStatusAndAdvance
        }
        onResolvePendingReactionTakeHit={() =>
          resolveActivePendingReaction({
            status: 'resolved',
            choice: 'take_hit',
            summary: 'Incassa il colpo',
          })
        }
        hitChecklist={hitChecklist}
        onChangeHitChecklist={(patch) =>
          setHitChecklist((prev) => ({ ...prev, ...patch }))
        }
        hitResolved={effectiveHitResolved}
        onUnlockHitResolved={
          !isLive || isRoomMaster
            ? () => {
                setHitResolved(false);
                void patchLiveBattle({
                  hitResolved: false,
                  damageApplied: false,
                  effectsApplied: false,
                });
              }
            : undefined
        }
        onResolveHitOneTap={() => {
          void handleResolveHitOneTap();
        }}
        resolveHitError={resolveHitError}
        onDismissResolveHitError={clearResolveHitError}
        onReleaseTwoTurnMove={() => {
          if (!attacker) return;
          const pendingTwoTurn = attacker.chargingMove ?? attacker.outOfRange;
          if (!pendingTwoTurn) return;
          const chargedMove =
            data.movesMap[pendingTwoTurn.moveId] ?? selectedMove;
          const clearedAttacker: PokemonInstance = {
            ...attacker,
            chargingMove: null,
            outOfRange: null,
          };
          if (attackerRefId) {
            mutateCombatantPokemon(attackerRefId, clearedAttacker);
          }
          patchLiveBattle({
            selectedMoveId: pendingTwoTurn.moveId,
          });
          if (chargedMove) {
            handleRollAccuracy(true, {
              forceReleaseTwoTurn: true,
              moveOverride: chargedMove,
              attackerOverride: clearedAttacker,
            });
          }
        }}
        onCancelTwoTurnMove={() => {
          if (!attacker) return;
          const pendingTwoTurn = attacker.chargingMove ?? attacker.outOfRange;
          if (!pendingTwoTurn) return;
          if (attackerRefId) {
            mutateCombatantPokemon(attackerRefId, (p) => ({
              ...p,
              chargingMove: null,
              outOfRange: null,
            }));
          }
          logCombatEvent(
            'info',
            `${attacker.nickname} annulla la carica di ${pendingTwoTurn.moveNameIt}.`,
          );
        }}
        isNpcBattle={Boolean(activeNpcTrainer)}
        lastWildEscapeResult={lastWildEscapeResult}
        onAttemptWildEscape={() => handleAttemptWildEscape(false)}
        onCleanArenaAfterEscape={() => {
          void handleCompleteBattleWithRewards({
            grantRewards: false,
            cleanArena: true,
            logMessage:
              '🏃 Fuga riuscita: Arena pulita e Turn Tracker chiuso.',
          });
        }}
        disobedienceInfo={combatDisobedienceInfo}
        onRollDisobedienceCheck={handleRollCombatDisobedience}
        pendingEntryAbilities={
          isLive
            ? pendingEntryAbilities.filter((prompt) =>
                playerOwnTeam.some(
                  (it) =>
                    it.refId === prompt.combatantRefId ||
                    it.pokemon.instanceId === prompt.pokemonId,
                ),
              )
            : pendingEntryAbilities
        }
        onApplyEntryAbility={(promptId) => {
          void handleApplyPendingEntryAbility(promptId);
        }}
        onDismissEntryAbility={handleDismissPendingEntryAbility}
        victoryBanner={
          victoryCandidate && dismissedVictoryKey !== victoryCandidate.key
            ? victoryCandidate
            : null
        }
        onClaimVictoryRewards={() => {
          if (!victoryCandidate || isLive) return;
          const { summary, reasonLabel, key } = victoryCandidate;
          void handleCompleteBattleWithRewards(
            {
              grantRewards: true,
              moneyDelta: summary.suggestedMoney,
              trainingPointsDelta: summary.suggestedTrainingPoints,
              grantVictory: summary.grantVictory,
              participantPokemonIds: summary.participantPokemonIds,
              cleanArena: true,
              logMessage: `🏆 Vittoria! ${reasonLabel} (+₽${summary.suggestedMoney}, +${summary.suggestedTrainingPoints} PA).`,
            },
            key,
          );
        }}
        onDismissVictoryBanner={() => {
          if (victoryCandidate) {
            setDismissedVictoryKey(victoryCandidate.key);
          }
        }}
        battleSides={battleSides}
        combatantSlots={[
          ...battleSides.allySideIds.map((refId) => {
            const pokemon = combatantsById[refId];
            if (!pokemon) return null;
            const species = data.speciesMap[pokemon.speciesId];
            const maxHp = species
              ? calculateDerivedStats(
                  pokemon,
                  species,
                  activeDefenseMode,
                ).maxHp
              : Math.max(1, pokemon.currentHp);
            return {
              refId,
              pokemon,
              species,
              ownerId: combatantOwnerById[refId],
              displayName: pokemon.nickname,
              side: 'ally' as const,
              maxHp,
            };
          }),
          ...battleSides.foeSideIds.map((refId) => {
            const pokemon = combatantsById[refId];
            if (!pokemon) return null;
            const species = data.speciesMap[pokemon.speciesId];
            const maxHp = species
              ? calculateDerivedStats(
                  pokemon,
                  species,
                  activeDefenseMode,
                ).maxHp
              : Math.max(1, pokemon.currentHp);
            return {
              refId,
              pokemon,
              species,
              ownerId: combatantOwnerById[refId],
              displayName: pokemon.nickname,
              side: 'foe' as const,
              maxHp,
            };
          }),
        ].filter((s): s is NonNullable<typeof s> => s !== null)}
        activeRedirections={activeRedirections}
        moveTargetResolution={resolvedMoveTargets}
        manualTargetIds={manualTargetIds}
        selectedTargetIds={
          manualTargetIds ??
          resolvedMoveTargets?.targetRefIds ??
          (defenderRefId ? [defenderRefId] : [])
        }
        pendingReactions={activePendingReactions}
        lastMultiTargetSummary={lastMultiHitSummary}
        multiKoQueue={multiKoQueue}
        onToggleTargetRef={handleToggleManualTarget}
        onSelectAttackerRef={(refId) => handleSwitchCombatant('attacker', refId)}
        onResolvePendingReactionById={handlePlayerResolvePendingReactionById}
        onDeployMultiKoReplacements={(confirmed) => {
          void handleDeployConfirmedMultiKoReplacements(confirmed);
        }}
      />
    );
  }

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
      roomPlayers: roomDoc?.players,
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
    setTerrainRoundsLeft,
    screenRoundsLeft,
    setScreenRoundsLeft,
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
          {isLive && roomDoc && (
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
                {Object.keys(roomDoc.players ?? {}).length}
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
              className="pr-focus-ring rounded-sm bg-transparent font-medium text-[var(--pr-text)]"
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

          <button
            type="button"
            onClick={handleResetEncounterUnified}
            className="pr-btn-secondary px-2 py-1 text-xs text-[var(--pr-text-muted)]"
          >
            Reset
          </button>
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
