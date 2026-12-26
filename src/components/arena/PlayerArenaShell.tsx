import { memo, useMemo, useRef, type ComponentProps } from 'react';
import {
  activateDynamax,
  activateMegaEvolution,
  activateTerastallize,
  applyDamageToPokemon,
  calculateDerivedStats,
  canUseMoveAsPriorityReaction,
  createEmptyTransformation,
  getDefenderShieldReduction,
  getEffectiveMoveType,
  getEffectiveTypesWithEnvironment,
  maintainMegaEvolution,
  markTeraFirstMoveUsed,
  resolveMultiHitAttack,
  revertMegaEvolution,
  rollInitiative,
  rollMorphosynchroStatusCure,
  shouldConsumeTeraFirstMove,
} from '../../engine';
import type {
  PokemonInstance,
  PokemonType,
  StatModifiers,
} from '../../types';
import { applyItemToPokemon } from '../../engine/items';
import { applyTrainerItemToPokemon } from '../../store/useGameStore';
import {
  PlayerArenaView,
  type PlayerCombatantGroup,
} from '../PlayerArenaView';
import {
  buildAccuracyInput,
  buildCombatantTransformPatch,
  buildDamageApplicationOptions,
  clampDynamaxHpForMega,
} from './helpers';
import type { ArenaTabProps } from './types';
import { useArenaActionControllers } from './useArenaActionControllers';
import { useArenaDerivedState } from './useArenaDerivedState';

const MemoPlayerArenaView = memo(PlayerArenaView);
const EMPTY_TARGET_IDS: string[] = [];

type PlayerArenaViewProps = ComponentProps<typeof PlayerArenaView>;

export function PlayerArenaShell({
  data,
  pendingArenaRequest = null,
  arenaFocusToken = 0,
  onCompleteMasterRequest,
  onDismissMasterRequest,
}: ArenaTabProps) {
  const derived = useArenaDerivedState(data);
  const {
    team,
    normalizedTrainer,
    swapArenaCombatants,
    setArenaActionNumber,
    setArenaModifier,
    applyArenaMoveStatChange,
    resetArenaModifiers,
    clearCombatLog,
    updateTrainer,
    roomCode,
    roomHideEnemyDetails,
    roomPlayerId,
    swapRoomCombatants,
    setRoomActionNumber,
    setRoomModifier,
    applyRoomMoveStatChange,
    resetRoomModifiers,
    clearRoomLog,
    applyRoomBagItem,
    isLive,
    isRoomMaster,
    activeDefenseMode,
    activeWeather,
    activeSceneClock,
    activeArena,
    masterBattleOptions,
    activeBattlefield,
    patchBattlefield,
    roomCombatants,
    groupedRoomCombatants,
    groupedLocalCombatants,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    trickRoomActive,
    activeTurnTracker,
    isTrackerAutoCounting,
    pendingEntryAbilities,
    dismissedVictoryKey,
    setDismissedVictoryKey,
    activeNpcTrainer,
    victoryCandidate,
    combatDisobedienceInfo,
    effectiveAttackerActionNumber,
    hitChecklist,
    setHitChecklist,
    setHitResolved,
    setWillSpentForRoll,
    setOverrideOutOfRange,
    pendingPivotSwitch,
    setPendingPivotSwitch,
    pendingEmergencyPivot,
    setPendingEmergencyPivot,
    useZMoveNext,
    setUseZMoveNext,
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
    effectiveHitResolved,
    effectiveBallId,
    effectiveThrowRollResult,
    effectiveCaptureResult,
    attackerIgnoredPain,
    defenderIgnoredPain,
    activeMoveId,
    selectedMove,
    clashMove,
    manualTargetIds,
    lastMultiHitSummary,
    combatantsById,
    combatantOwnerById,
    battleSides,
    activeRedirections,
    resolvedMoveTargets,
    activePendingReactions,
    multiKoQueue,
    attackerDerived,
    defenderDerived,
    mutateCombatantPokemon,
    logCombatEvent,
    applyWeatherChangeUnified,
    patchLiveBattle,
    applyHeldBerryCheck,
    resolveActivePendingReaction,
  } = derived;

  const {
    turnTracker: { incrementCombatantActions },
    endRound: {
      handleEndRound,
      handleCompleteTurn,
      handleConsumeBlockingStatusAndAdvance,
    },
    captureAndEscape: {
      lastWildEscapeResult,
      ballFetchMsg,
      setInCaveOverride,
      setIsNightOverride,
      setInWaterOverride,
      inCave,
      isNight,
      inWater,
      hasCaptureEnvOverride,
      addedCaughtMsg,
      addedCaughtDestination,
      handleAttemptWildEscape,
      handleRollCombatDisobedience,
      handleRollTrainerThrow,
      handleAttemptCapture,
      handleAddCaughtToTeam,
    },
    fieldAndSession: {
      handleStartBattleRollInitiatives,
      handleApplyPendingEntryAbility,
      handleDismissPendingEntryAbility,
      handleCompleteBattleWithRewards,
      handleSelectSlotAsAttacker: rawHandleSelectSlotAsAttacker,
      handleToggleManualTarget,
      handleSpendWillForPain,
    },
    reactionsAndSwitch: {
      handlePlayerResolvePendingReactionById,
      handleDeployConfirmedMultiKoReplacements,
      handleSwitchCombatant,
      handleCompleteEmergencyPivot,
      handleReaction,
      handleUseDefenderReactionMove,
    },
    combatResolution: {
      resolveHitError,
      clearResolveHitError,
      handleResolveHitOneTap,
      handleRollAccuracy,
      handleApplyDamage,
      handleApplyMoveEffects,
    },
  } = useArenaActionControllers({
    derived,
    enableMasterPreviews: false,
  });

  const normPlayerTrainer = normalizedTrainer;
  const playerOwnTeam = useMemo<
    Array<{ refId: string; pokemon: PokemonInstance }>
  >(
    () =>
      isLive
        ? roomCombatants
            .filter((c) => c.isLocalOwner)
            .map((c) => ({ refId: c.refId, pokemon: c.pokemon }))
        : team.map((pk) => ({ refId: pk.instanceId, pokemon: pk })),
    [isLive, roomCombatants, team],
  );

  const playerGroups = useMemo<PlayerCombatantGroup[]>(
    () =>
      isLive
        ? groupedRoomCombatants.map((g) => ({
            key: g.key,
            label: g.label,
            items: g.items.map((c) => ({ refId: c.refId, pokemon: c.pokemon })),
          }))
        : groupedLocalCombatants.map((g) => ({
            key: g.key,
            label: g.label,
            items: g.items.map((pk) => ({ refId: pk.instanceId, pokemon: pk })),
          })),
    [isLive, groupedRoomCombatants, groupedLocalCombatants],
  );

  const playerPendingPivotSwitch = useMemo(
    () =>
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
        : null,
    [pendingPivotSwitch],
  );

  const playerPendingEntryAbilities = useMemo(
    () =>
      isLive
        ? pendingEntryAbilities.filter((prompt) =>
            playerOwnTeam.some(
              (it) =>
                it.refId === prompt.combatantRefId ||
                it.pokemon.instanceId === prompt.pokemonId,
            ),
          )
        : pendingEntryAbilities,
    [isLive, pendingEntryAbilities, playerOwnTeam],
  );

  const playerVictoryBanner = useMemo(
    () =>
      victoryCandidate && dismissedVictoryKey !== victoryCandidate.key
        ? victoryCandidate
        : null,
    [victoryCandidate, dismissedVictoryKey],
  );

  const playerCombatantSlots = useMemo(
    () =>
      [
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
      ].filter((s): s is NonNullable<typeof s> => s !== null),
    [
      battleSides,
      combatantsById,
      combatantOwnerById,
      data.speciesMap,
      activeDefenseMode,
    ],
  );

  const playerSelectedTargetIds = useMemo(
    () =>
      manualTargetIds ??
      resolvedMoveTargets?.targetRefIds ??
      (defenderRefId ? [defenderRefId] : EMPTY_TARGET_IDS),
    [manualTargetIds, resolvedMoveTargets, defenderRefId],
  );

  const currentCallbacks = {
    onCompleteEmergencyPivot: handleCompleteEmergencyPivot,
    onDismissEmergencyPivot: () => setPendingEmergencyPivot(null),
    onSelectMove: (id: string) => patchLiveBattle({ selectedMoveId: id }),
    onUseMove: () => {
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
    },
    onUseMultiHit: (hits: number) => {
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
    },
    onToggleZMove: (active: boolean) => setUseZMoveNext(active),
    onActivateMega: () => {
      const allowFree = Boolean(masterBattleOptions.allowFreeTransformations);
      const prevTr = activeBattlefield.attackerTransform;
      const basePokemon = clampDynamaxHpForMega(
        attacker,
        attackerDerived?.maxHp,
        prevTr,
      );
      const res = activateMegaEvolution(normPlayerTrainer, prevTr, {
        allowFree,
        ...(basePokemon ? { pokemon: basePokemon } : {}),
        ...(attackerSpecies ? { species: attackerSpecies } : {}),
        defenseMode: activeDefenseMode,
      });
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
    },
    onMaintainMega: () => {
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
    },
    onEndTransform: () => {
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
    },
    onActivateDynamax: (isGigamax: boolean) => {
      if (!attacker || !attackerSpecies || !attackerRefId) return;
      const res = activateDynamax(
        attacker,
        attackerSpecies,
        activeDefenseMode,
        isGigamax,
        activeBattlefield.attackerTransform,
      );
      mutateCombatantPokemon(attackerRefId, res.updatedPokemon);
      patchBattlefield(
        buildCombatantTransformPatch({
          battlefield: activeBattlefield,
          slot: 'attacker',
          refId: attackerRefId,
          transform: res.transform,
        }),
      );
      logCombatEvent('info', res.messageIt);
    },
    onActivateTera: (teraType: PokemonType) => {
      const res = activateTerastallize(
        teraType,
        activeBattlefield.attackerTransform,
      );
      patchBattlefield(
        buildCombatantTransformPatch({
          battlefield: activeBattlefield,
          slot: 'attacker',
          refId: attackerRefId,
          transform: res.transform,
        }),
      );
      logCombatEvent('info', res.messageIt);
    },
    onMorphosynchroCure: () => {
      if (!attacker || !attackerRefId) return;
      const res = rollMorphosynchroStatusCure(attacker);
      if (res.cured) {
        mutateCombatantPokemon(attackerRefId, res.updatedPokemon);
      }
      logCombatEvent('status', res.summaryText);
    },
    onUseBagItem: ((item, targetRefId) => {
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
        return {
          kind: 'info',
          message: `Uso ${item.nameIt} su ${entry.pokemon.nickname} in corso...`,
        };
      }
      const res = applyTrainerItemToPokemon({
        applyItem: applyItemToPokemon,
        pokemon: entry.pokemon,
        species: targetSp,
        item,
        defenseMode: activeDefenseMode,
        inBattle: true,
        consumeFromBag: true,
      });
      if (res.ok) {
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
      return {
        kind: res.ok ? 'success' : 'error',
        message: res.messageIt,
      };
    }) as PlayerArenaViewProps['onUseBagItem'],
    onReaction: ((kind) => {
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
    }) as PlayerArenaViewProps['onReaction'],
    onUseReactionMove: ((side, rm) => {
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
    }) as PlayerArenaViewProps['onUseReactionMove'],
    onCompletePivotSwitch: (nextRefId: string) => {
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
    },
    onSkipPivotSwitch: () => setPendingPivotSwitch(null),
    onApplyDamage: handleApplyDamage,
    onApplyEffects: () => void handleApplyMoveEffects(),
    onEndRound: handleEndRound,
    onSpendWill: () => {
      handleSpendWillForPain();
      if (pendingArenaRequest?.kind === 'arena_reaction') {
        onCompleteMasterRequest?.(
          `Resisti al Dolore (1 PV)${attacker ? ` — ${attacker.nickname}` : ''}`,
        );
      }
    },
    onRollInitiative: ((side) => {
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
        onCompleteMasterRequest?.(`Iniziativa ${pk.nickname}: ${res.total}`);
      }
    }) as PlayerArenaViewProps['onRollInitiative'],
    onSelectCombatant: ((side, id) => {
      handleSwitchCombatant(side, id);
      if (pendingArenaRequest?.kind === 'switch_pokemon') {
        const chosen = playerGroups
          .flatMap((g) => g.items)
          .find((it) => it.refId === id)?.pokemon;
        const verb =
          pendingArenaRequest.action === 'deploy'
            ? 'Schierato'
            : 'Cambio Pokémon →';
        onCompleteMasterRequest?.(`${verb} ${chosen?.nickname ?? 'Pokémon'}`);
      }
    }) as PlayerArenaViewProps['onSelectCombatant'],
    onSwap: () => {
      setHitResolved(false);
      setWillSpentForRoll(false);
      setOverrideOutOfRange(false);
      if (isLive) void swapRoomCombatants();
      else swapArenaCombatants();
      if (pendingArenaRequest?.kind === 'switch_pokemon') {
        onCompleteMasterRequest?.('Scambio Attaccante ↔ Difensore');
      }
    },
    onSelectBall: ((b) =>
      patchLiveBattle({ ballId: b })) as PlayerArenaViewProps['onSelectBall'],
    onSetCaptureFlag: ((flag, value) => {
      if (flag === 'inCave') setInCaveOverride(value);
      else if (flag === 'isNight') setIsNightOverride(value);
      else setInWaterOverride(value);
    }) as PlayerArenaViewProps['onSetCaptureFlag'],
    onResetCaptureFlags: () => {
      setInCaveOverride(null);
      setIsNightOverride(null);
      setInWaterOverride(null);
    },
    onRollThrow: handleRollTrainerThrow,
    onAttemptCapture: handleAttemptCapture,
    onAddCaught: () => void handleAddCaughtToTeam(),
    onPatchBattle: patchLiveBattle,
    onWeather: applyWeatherChangeUnified,
    onActionNumber: ((side, n) => {
      if (isLive) void setRoomActionNumber(side, n);
      else setArenaActionNumber(side, n);
    }) as PlayerArenaViewProps['onActionNumber'],
    onModifier: ((side, key, val) => {
      if (isLive) void setRoomModifier(side, key, val);
      else setArenaModifier(side, key, val);
    }) as PlayerArenaViewProps['onModifier'],
    onResetModifiers: ((side) => {
      if (isLive) void resetRoomModifiers(side);
      else resetArenaModifiers(side);
    }) as PlayerArenaViewProps['onResetModifiers'],
    onClearLog: () => {
      if (isLive) void clearRoomLog();
      else clearCombatLog();
    },
    onStartBattleTurnTracker: handleStartBattleRollInitiatives,
    onCompleteTurn: handleCompleteTurn,
    onConsumeBlockingStatusAndAdvance: handleConsumeBlockingStatusAndAdvance,
    onResolvePendingReactionTakeHit: () =>
      resolveActivePendingReaction({
        status: 'resolved',
        choice: 'take_hit',
        summary: 'Incassa il colpo',
      }),
    onChangeHitChecklist: ((patch) =>
      setHitChecklist((prev) => ({
        ...prev,
        ...patch,
      }))) as PlayerArenaViewProps['onChangeHitChecklist'],
    onUnlockHitResolved: () => {
      setHitResolved(false);
      void patchLiveBattle({
        hitResolved: false,
        damageApplied: false,
        effectsApplied: false,
      });
    },
    onResolveHitOneTap: () => {
      void handleResolveHitOneTap();
    },
    onDismissResolveHitError: clearResolveHitError,
    onReleaseTwoTurnMove: () => {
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
    },
    onCancelTwoTurnMove: () => {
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
    },
    onAttemptWildEscape: () => handleAttemptWildEscape(false),
    onCleanArenaAfterEscape: () => {
      void handleCompleteBattleWithRewards({
        grantRewards: false,
        cleanArena: true,
        logMessage:
          '🏃 Fuga riuscita: Arena pulita e Turn Tracker chiuso.',
      });
    },
    onRollDisobedienceCheck: handleRollCombatDisobedience,
    onApplyEntryAbility: (promptId: string) => {
      void handleApplyPendingEntryAbility(promptId);
    },
    onDismissEntryAbility: handleDismissPendingEntryAbility,
    onClaimVictoryRewards: () => {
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
    },
    onDismissVictoryBanner: () => {
      if (victoryCandidate) {
        setDismissedVictoryKey(victoryCandidate.key);
      }
    },
    onToggleTargetRef: handleToggleManualTarget,
    onSelectAttackerRef: rawHandleSelectSlotAsAttacker,
    onResolvePendingReactionById: handlePlayerResolvePendingReactionById,
    onDeployMultiKoReplacements: ((confirmed) => {
      void handleDeployConfirmedMultiKoReplacements(confirmed);
    }) as PlayerArenaViewProps['onDeployMultiKoReplacements'],
  };
  const latestCallbacksRef = useRef(currentCallbacks);
  latestCallbacksRef.current = currentCallbacks;

  const stableCallbacks = useMemo(
    () => ({
      onCompleteEmergencyPivot: ((...args) =>
        latestCallbacksRef.current.onCompleteEmergencyPivot(
          ...args,
        )) as PlayerArenaViewProps['onCompleteEmergencyPivot'],
      onDismissEmergencyPivot: () =>
        latestCallbacksRef.current.onDismissEmergencyPivot(),
      onSelectMove: (id: string) =>
        latestCallbacksRef.current.onSelectMove(id),
      onUseMove: () => latestCallbacksRef.current.onUseMove(),
      onUseMultiHit: (hits: number) =>
        latestCallbacksRef.current.onUseMultiHit(hits),
      onToggleZMove: (active: boolean) =>
        latestCallbacksRef.current.onToggleZMove(active),
      onActivateMega: () => latestCallbacksRef.current.onActivateMega(),
      onMaintainMega: () => latestCallbacksRef.current.onMaintainMega(),
      onEndTransform: () => latestCallbacksRef.current.onEndTransform(),
      onActivateDynamax: (isGigamax: boolean) =>
        latestCallbacksRef.current.onActivateDynamax(isGigamax),
      onActivateTera: (teraType: PokemonType) =>
        latestCallbacksRef.current.onActivateTera(teraType),
      onMorphosynchroCure: () =>
        latestCallbacksRef.current.onMorphosynchroCure(),
      onUseBagItem: ((item, targetRefId) =>
        latestCallbacksRef.current.onUseBagItem?.(
          item,
          targetRefId,
        )) as PlayerArenaViewProps['onUseBagItem'],
      onReaction: ((kind) =>
        latestCallbacksRef.current.onReaction(
          kind,
        )) as PlayerArenaViewProps['onReaction'],
      onUseReactionMove: ((side, rm) =>
        latestCallbacksRef.current.onUseReactionMove(
          side,
          rm,
        )) as PlayerArenaViewProps['onUseReactionMove'],
      onCompletePivotSwitch: (nextRefId: string) =>
        latestCallbacksRef.current.onCompletePivotSwitch(nextRefId),
      onSkipPivotSwitch: () => latestCallbacksRef.current.onSkipPivotSwitch(),
      onApplyDamage: () => latestCallbacksRef.current.onApplyDamage(),
      onApplyEffects: () => latestCallbacksRef.current.onApplyEffects(),
      onEndRound: () => latestCallbacksRef.current.onEndRound(),
      onSpendWill: () => latestCallbacksRef.current.onSpendWill(),
      onRollInitiative: ((side) =>
        latestCallbacksRef.current.onRollInitiative(
          side,
        )) as PlayerArenaViewProps['onRollInitiative'],
      onSelectCombatant: ((side, id) =>
        latestCallbacksRef.current.onSelectCombatant(
          side,
          id,
        )) as PlayerArenaViewProps['onSelectCombatant'],
      onSwap: () => latestCallbacksRef.current.onSwap(),
      onSelectBall: ((b) =>
        latestCallbacksRef.current.onSelectBall(
          b,
        )) as PlayerArenaViewProps['onSelectBall'],
      onSetCaptureFlag: ((flag, value) =>
        latestCallbacksRef.current.onSetCaptureFlag?.(
          flag,
          value,
        )) as PlayerArenaViewProps['onSetCaptureFlag'],
      onResetCaptureFlags: () =>
        latestCallbacksRef.current.onResetCaptureFlags(),
      onRollThrow: () => latestCallbacksRef.current.onRollThrow(),
      onAttemptCapture: () => latestCallbacksRef.current.onAttemptCapture(),
      onAddCaught: () => latestCallbacksRef.current.onAddCaught(),
      onPatchBattle: ((patch) =>
        latestCallbacksRef.current.onPatchBattle(
          patch,
        )) as PlayerArenaViewProps['onPatchBattle'],
      onWeather: ((weather) =>
        latestCallbacksRef.current.onWeather(
          weather,
        )) as PlayerArenaViewProps['onWeather'],
      onActionNumber: ((side, n) =>
        latestCallbacksRef.current.onActionNumber(
          side,
          n,
        )) as PlayerArenaViewProps['onActionNumber'],
      onModifier: ((side, key, val) =>
        latestCallbacksRef.current.onModifier(
          side,
          key,
          val,
        )) as PlayerArenaViewProps['onModifier'],
      onResetModifiers: ((side) =>
        latestCallbacksRef.current.onResetModifiers(
          side,
        )) as PlayerArenaViewProps['onResetModifiers'],
      onClearLog: () => latestCallbacksRef.current.onClearLog(),
      onStartBattleTurnTracker: () =>
        latestCallbacksRef.current.onStartBattleTurnTracker(),
      onCompleteTurn: () => latestCallbacksRef.current.onCompleteTurn(),
      onConsumeBlockingStatusAndAdvance: () =>
        latestCallbacksRef.current.onConsumeBlockingStatusAndAdvance(),
      onResolvePendingReactionTakeHit: () =>
        latestCallbacksRef.current.onResolvePendingReactionTakeHit(),
      onChangeHitChecklist: ((patch) =>
        latestCallbacksRef.current.onChangeHitChecklist?.(
          patch,
        )) as PlayerArenaViewProps['onChangeHitChecklist'],
      onUnlockHitResolved: () =>
        latestCallbacksRef.current.onUnlockHitResolved(),
      onResolveHitOneTap: () =>
        latestCallbacksRef.current.onResolveHitOneTap(),
      onDismissResolveHitError: () =>
        latestCallbacksRef.current.onDismissResolveHitError(),
      onReleaseTwoTurnMove: () =>
        latestCallbacksRef.current.onReleaseTwoTurnMove(),
      onCancelTwoTurnMove: () =>
        latestCallbacksRef.current.onCancelTwoTurnMove(),
      onAttemptWildEscape: () =>
        latestCallbacksRef.current.onAttemptWildEscape(),
      onCleanArenaAfterEscape: () =>
        latestCallbacksRef.current.onCleanArenaAfterEscape(),
      onRollDisobedienceCheck: () =>
        latestCallbacksRef.current.onRollDisobedienceCheck(),
      onApplyEntryAbility: (promptId: string) =>
        latestCallbacksRef.current.onApplyEntryAbility(promptId),
      onDismissEntryAbility: (promptId: string) =>
        latestCallbacksRef.current.onDismissEntryAbility(promptId),
      onClaimVictoryRewards: () =>
        latestCallbacksRef.current.onClaimVictoryRewards(),
      onDismissVictoryBanner: () =>
        latestCallbacksRef.current.onDismissVictoryBanner(),
      onToggleTargetRef: (refId: string) =>
        latestCallbacksRef.current.onToggleTargetRef(refId),
      onSelectAttackerRef: (refId: string) =>
        latestCallbacksRef.current.onSelectAttackerRef(refId),
      onResolvePendingReactionById: ((...args) =>
        latestCallbacksRef.current.onResolvePendingReactionById(
          ...args,
        )) as PlayerArenaViewProps['onResolvePendingReactionById'],
      onDeployMultiKoReplacements: ((confirmed) =>
        latestCallbacksRef.current.onDeployMultiKoReplacements?.(
          confirmed,
        )) as PlayerArenaViewProps['onDeployMultiKoReplacements'],
    }),
    [],
  );
  const handleSelectSlotAsAttacker = stableCallbacks.onSelectAttackerRef;

  return (
    <MemoPlayerArenaView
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
      addedCaughtDestination={addedCaughtDestination}
      ballFetchMsg={ballFetchMsg}
      holdBackHalf={effectiveHoldBackHalf}
      shieldActive={effectiveShieldActive}
      extraDice={effectiveExtraDice}
      hasClashMove={Boolean(clashMove)}
      hideEnemyDetails={Boolean(isLive && roomHideEnemyDetails)}
      useZMoveNext={useZMoveNext}
      pendingPivotSwitch={playerPendingPivotSwitch}
      pendingEmergencyPivot={pendingEmergencyPivot}
      onCompleteEmergencyPivot={stableCallbacks.onCompleteEmergencyPivot}
      onDismissEmergencyPivot={stableCallbacks.onDismissEmergencyPivot}
      pendingMasterRequest={pendingArenaRequest}
      masterRequestFocusToken={arenaFocusToken}
      onCompleteMasterRequest={onCompleteMasterRequest}
      onDismissMasterRequest={onDismissMasterRequest}
      onSelectMove={stableCallbacks.onSelectMove}
      onUseMove={stableCallbacks.onUseMove}
      onUseMultiHit={stableCallbacks.onUseMultiHit}
      onToggleZMove={stableCallbacks.onToggleZMove}
      onActivateMega={stableCallbacks.onActivateMega}
      onMaintainMega={stableCallbacks.onMaintainMega}
      onEndTransform={stableCallbacks.onEndTransform}
      onActivateDynamax={stableCallbacks.onActivateDynamax}
      onActivateTera={stableCallbacks.onActivateTera}
      onMorphosynchroCure={stableCallbacks.onMorphosynchroCure}
      onUseBagItem={stableCallbacks.onUseBagItem}
      onReaction={stableCallbacks.onReaction}
      onUseReactionMove={stableCallbacks.onUseReactionMove}
      onCompletePivotSwitch={stableCallbacks.onCompletePivotSwitch}
      onSkipPivotSwitch={stableCallbacks.onSkipPivotSwitch}
      onApplyDamage={stableCallbacks.onApplyDamage}
      onApplyEffects={stableCallbacks.onApplyEffects}
      onEndRound={stableCallbacks.onEndRound}
      onSpendWill={stableCallbacks.onSpendWill}
      onRollInitiative={stableCallbacks.onRollInitiative}
      onSelectCombatant={stableCallbacks.onSelectCombatant}
      onSwap={stableCallbacks.onSwap}
      onSelectBall={stableCallbacks.onSelectBall}
      onSetCaptureFlag={stableCallbacks.onSetCaptureFlag}
      onResetCaptureFlags={stableCallbacks.onResetCaptureFlags}
      onRollThrow={stableCallbacks.onRollThrow}
      onAttemptCapture={stableCallbacks.onAttemptCapture}
      onAddCaught={stableCallbacks.onAddCaught}
      onPatchBattle={stableCallbacks.onPatchBattle}
      onWeather={stableCallbacks.onWeather}
      onActionNumber={stableCallbacks.onActionNumber}
      onModifier={stableCallbacks.onModifier}
      onResetModifiers={stableCallbacks.onResetModifiers}
      onClearLog={stableCallbacks.onClearLog}
      onStartBattleTurnTracker={stableCallbacks.onStartBattleTurnTracker}
      onCompleteTurn={stableCallbacks.onCompleteTurn}
      onConsumeBlockingStatusAndAdvance={
        stableCallbacks.onConsumeBlockingStatusAndAdvance
      }
      onResolvePendingReactionTakeHit={
        stableCallbacks.onResolvePendingReactionTakeHit
      }
      hitChecklist={hitChecklist}
      onChangeHitChecklist={stableCallbacks.onChangeHitChecklist}
      hitResolved={effectiveHitResolved}
      onUnlockHitResolved={
        !isLive || isRoomMaster
          ? stableCallbacks.onUnlockHitResolved
          : undefined
      }
      onResolveHitOneTap={stableCallbacks.onResolveHitOneTap}
      resolveHitError={resolveHitError}
      onDismissResolveHitError={stableCallbacks.onDismissResolveHitError}
      onReleaseTwoTurnMove={stableCallbacks.onReleaseTwoTurnMove}
      onCancelTwoTurnMove={stableCallbacks.onCancelTwoTurnMove}
      isNpcBattle={Boolean(activeNpcTrainer)}
      lastWildEscapeResult={lastWildEscapeResult}
      onAttemptWildEscape={stableCallbacks.onAttemptWildEscape}
      onCleanArenaAfterEscape={stableCallbacks.onCleanArenaAfterEscape}
      disobedienceInfo={combatDisobedienceInfo}
      onRollDisobedienceCheck={stableCallbacks.onRollDisobedienceCheck}
      pendingEntryAbilities={playerPendingEntryAbilities}
      onApplyEntryAbility={stableCallbacks.onApplyEntryAbility}
      onDismissEntryAbility={stableCallbacks.onDismissEntryAbility}
      victoryBanner={playerVictoryBanner}
      onClaimVictoryRewards={stableCallbacks.onClaimVictoryRewards}
      onDismissVictoryBanner={stableCallbacks.onDismissVictoryBanner}
      battleSides={battleSides}
      combatantSlots={playerCombatantSlots}
      activeRedirections={activeRedirections}
      moveTargetResolution={resolvedMoveTargets}
      manualTargetIds={manualTargetIds}
      selectedTargetIds={playerSelectedTargetIds}
      pendingReactions={activePendingReactions}
      lastMultiTargetSummary={lastMultiHitSummary}
      multiKoQueue={multiKoQueue}
      onToggleTargetRef={stableCallbacks.onToggleTargetRef}
      onSelectAttackerRef={handleSelectSlotAsAttacker}
      onResolvePendingReactionById={stableCallbacks.onResolvePendingReactionById}
      onDeployMultiKoReplacements={stableCallbacks.onDeployMultiKoReplacements}
    />
  );
}

export default PlayerArenaShell;
