import {
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  FREE_SWITCHES_PER_ROUND,
  SOFT_MAX_ACTIONS_PER_ROUND,
  applyDamageToPokemon,
  calculateDerivedStats,
  canUseMoveAsPriorityReaction,
  checkEnvChallengeSwitchBlock,
  checkPsychicTerrainMoveBlock,
  cleanPokemonAfterBattle,
  clearSwitchResetVolatiles,
  detectEntryAbilityPrompt,
  doesMoveBypassSubstitute,
  findNpcTrainerForPokemon,
  getAliveNpcTeamPokemon,
  getDefenderShieldReduction,
  getEffectiveAbilityId,
  getNextActionNumberForEntry,
  isOverRoundSwitchLimit,
  reconcileTransformationsOnSwitch,
  replaceCombatantOnSwitch,
  resolveArenaSwitchInHazards,
  resolveReaction,
  rollAccuracy,
  rollInitiative,
  type BatonPassPayload,
  type TurnTrackerSwitchInput,
  type InitiativeRollResult,
  type ReactionResult,
} from '../../engine';
import {
  SHIELD_NEGATES_EFFECTS_SUMMARY_MARKER,
  doesShieldMoveNegateAdditionalEffects,
  resolveShieldReaction,
  resolveWillPointOnAccuracy,
} from '../../engine/arenaActionRules';
import { resolveClashContactEffects } from '../../engine/combatEffects';
import { isHeldItemActive } from '../../engine/heldItems';
import {
  computeMultiClashAttackerDamageDelta,
  detectMultiEntryAbilities,
  resolveBattleSides,
  syncBattlefieldSides,
} from '../../engine/multiBattle';
import {
  makeCombatantRef,
  resolveRoomCombatant,
  type DeployNpcReplacementPayload,
  type MultiKoReplacementEntry,
  type MultiKoReplacementsPayload,
  type ResolvePendingReactionByIdInput,
} from '../../services/roomHelpers';
import {
  type BattleSide,
  type BattlefieldState,
  type CombatLogEntry,
  type CombatantTurnEntry,
  type MoveData,
  type NpcTrainer,
  type PendingReactionPrompt,
  type PokemonInstance,
  type PokemonType,
  type StatModifiers,
} from '../../types';
import {
  buildDamageApplicationOptions,
  buildReactionOptions,
} from './helpers';
import {
  replaceCombatantPokemonByMode,
  type ArenaDerivedState,
} from './useArenaDerivedState';
import type { useArenaFieldAndSession } from './useArenaFieldAndSession';
import type { useArenaTurnTracker } from './useArenaTurnTracker';

export interface UseArenaReactionsAndSwitchParams {
  derived: ArenaDerivedState;
  setSwitchLimitWarning: ReturnType<typeof useArenaTurnTracker>['setSwitchLimitWarning'];
  buildTurnCombatantInput: ReturnType<typeof useArenaTurnTracker>['buildTurnCombatantInput'];
  syncTurnTrackerUpdate: ReturnType<typeof useArenaTurnTracker>['syncTurnTrackerUpdate'];
  incrementCombatantActions: ReturnType<typeof useArenaTurnTracker>['incrementCombatantActions'];
  enqueueDetectedEntryAbilities: ReturnType<typeof useArenaFieldAndSession>['enqueueDetectedEntryAbilities'];
  effectiveMultiKoSelections?: Record<string, string>;
  enableMasterPreviews?: boolean;
}

export function useArenaReactionsAndSwitch({
  derived,
  setSwitchLimitWarning,
  buildTurnCombatantInput,
  syncTurnTrackerUpdate,
  incrementCombatantActions,
  enqueueDetectedEntryAbilities,
  effectiveMultiKoSelections = {},
  enableMasterPreviews = true,
}: UseArenaReactionsAndSwitchParams) {
  const {
    data,
    team,
    wildRoster,
    setArenaAttacker,
    setArenaDefender,
    setArenaActionNumber,
    setArenaModifier,
    applyArenaMoveStatChange,
    updateArenaBattlefield,
    resolveArenaPendingReactionById,
    clearArenaPendingReactions,
    deployMultiKoReplacements,
    deployNpcReplacement,
    applyLocalBatonPassSwitch,
    setRoomAttacker,
    setRoomDefender,
    setRoomActionNumber,
    setRoomModifier,
    applyRoomMoveStatChange,
    resolveRoomPendingReactionById,
    clearRoomPendingReactions,
    deployRoomMultiKoReplacements,
    deployRoomNpcReplacement,
    commitRoomCombatantSwitch,
    updateRoomBattlefield,
    applyRoomBatonPassSwitch,
    isLive,
    roomRole,
    activeDefenseMode,
    activeWeather,
    activeArena,
    activeBattlefield,
    activeNpcRoster,
    roomCombatants,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    trickRoomActive,
    activeTurnTracker,
    effectiveDefenderActionNumber,
    setPostMoveAppliedForRoll,
    setHitResolved,
    setWillSpentForRoll,
    setOverrideOutOfRange,
    setPendingPivotSwitch,
    pendingEmergencyPivot,
    setPendingEmergencyPivot,
    effectiveSceneIgnoredPain,
    effectiveAccuracyResult,
    effectiveReactionResult,
    defenderIgnoredPain,
    selectedMove,
    clashMove,
    setManualTargetIds,
    setMultiKoSelections,
    setLastMultiHitSummary,
    combatantsById,
    combatantOwnerById,
    battleSides,
    activeBattlefieldPokemon,
    clashAppliedRef,
    setClashDamageApplied,
    activePendingReactions,
    multiKoQueue,
    attackerDerived,
    defenderDerived,
    buildCombatLogEntry,
    mutateCombatantPokemon,
    replaceCombatantPokemon: derivedReplaceCombatantPokemon,
    logCombatEvent,
    patchLiveBattle,
    applyHeldBerryCheck,
    resolveCombatantByRef,
    clearActivePendingReaction,
    resolveActivePendingReaction,
  } = derived;

  const replaceCombatantPokemon =
    derivedReplaceCombatantPokemon ??
    ((targetRefOrId: string, nextPokemon: PokemonInstance) =>
      replaceCombatantPokemonByMode(isLive, targetRefOrId, nextPokemon));

  const multiKoInFlightRef = useRef(false);
  const [multiKoBusy, setMultiKoBusy] = useState(false);

  const handleDeployNpcReplacement = async (
    npcTrainer: NpcTrainer,
    nextPokemon: PokemonInstance,
    side: 'attacker' | 'defender',
    replacedRefIdOverride?: string | null,
  ) => {
    const nextSpecies = data.speciesMap[nextPokemon.speciesId];
    let preparedPokemon = cleanPokemonAfterBattle(nextPokemon);
    const eventTexts: string[] = [];
    let stickyWebDrop = false;

    const sideHazards =
      side === 'attacker'
        ? activeBattlefield.attackerHazards
        : activeBattlefield.defenderHazards;

    const npcOpponents = side === 'attacker' ? (defender ? [defender] : []) : (attacker ? [attacker] : []);
    const { triggered: npcHazTriggered, result: hazRes } =
      resolveArenaSwitchInHazards({
        pokemon: preparedPokemon,
        species: nextSpecies,
        sideHazards,
        typeChart: data.typeChart,
        defenseMode: activeDefenseMode,
        terrain: activeBattlefield.terrain,
        envChallenge: activeBattlefield.envChallenge,
        itemsMap: data.itemsMap,
        fieldContext:
          npcOpponents.length > 0 ? { opponents: npcOpponents } : undefined,
        masterOverride: Boolean(activeBattlefield.allowFreeTransformations),
      });
    if (npcHazTriggered) {
      preparedPokemon = hazRes.updatedPokemon;
      if (hazRes.dexModifierDelta < 0) stickyWebDrop = true;
      eventTexts.push(...hazRes.events);
    }

    if (nextSpecies) {
      const berryCheck = applyHeldBerryCheck(preparedPokemon, nextSpecies);
      preparedPokemon = berryCheck.pokemon;
      if (berryCheck.logText) eventTexts.push(berryCheck.logText);
    }

    const nextRefId = isLive
      ? makeCombatantRef('wild', preparedPokemon.instanceId)
      : preparedPokemon.instanceId;
    const replacedRefId =
      replacedRefIdOverride ??
      (side === 'attacker' ? attackerRefId : defenderRefId) ??
      undefined;

    let newTurnEntry: CombatantTurnEntry | undefined;
    if (activeTurnTracker.active && nextSpecies) {
      const derived = calculateDerivedStats(
        preparedPokemon,
        nextSpecies,
        activeDefenseMode,
        undefined,
        {
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          tailwindActive:
            side === 'attacker'
              ? (activeBattlefield.attackerTailwindRounds ?? 0) > 0
              : (activeBattlefield.defenderTailwindRounds ?? 0) > 0,
        },
      );
      const roll = rollInitiative(derived.baseInitiative);
      newTurnEntry = {
        refId: nextRefId,
        ...(isLive ? { ownerId: 'wild' } : {}),
        displayName: preparedPokemon.nickname,
        side: 'foes',
        baseInitiative: derived.baseInitiative,
        initiativeDie: roll.die,
        initiativeTotal: roll.total,
        actionsUsed: 0,
        switchesUsedThisRound: 0,
        turnCompleted: false,
        delayed: false,
        entityKind: 'pokemon',
      };
    }

    const oppPokemon = side === 'attacker' ? defender : attacker;
    const oppRefId = side === 'attacker' ? defenderRefId : attackerRefId;
    const oppDerived = side === 'attacker' ? defenderDerived : attackerDerived;
    const oppEffectiveAb = oppPokemon ? getEffectiveAbilityId(oppPokemon) : '';
    const entryAbilityPrompt = detectEntryAbilityPrompt({
      combatantRefId: nextRefId,
      pokemonId: preparedPokemon.instanceId,
      pokemonName: preparedPokemon.nickname,
      side,
      abilityId: preparedPokemon.abilityId,
      volatileAbilityId: preparedPokemon.volatileAbilityId,
      heldItemId: isHeldItemActive(preparedPokemon)
        ? preparedPokemon.heldItem
        : undefined,
      currentWeather: activeWeather,
      currentTerrain: activeBattlefield.terrain,
      opponentAbilityIds: oppEffectiveAb ? [oppEffectiveAb] : undefined,
      opponentEffectiveDefense: oppDerived?.effectiveDefense,
      opponentEffectiveSpDefense: oppDerived?.effectiveSpDefense,
      opponentHeldItem: oppPokemon?.heldItem,
      opponentItemKnockedOff: oppPokemon?.itemKnockedOff,
      opponentCurrentWill: oppPokemon?.currentWill,
      opponentRefId: oppRefId ?? undefined,
      opponentHasSubstitute: Boolean(
        oppPokemon?.substituteHp && oppPokemon.substituteHp > 0,
      ),
      opponentIsTransformed: Boolean(oppPokemon?.transformedState),
    });

    const now = Date.now();
    const tsStr = new Date(now).toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const logEntries: CombatLogEntry[] = [
      {
        id: `npc-sub-${now}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: tsStr,
        round: activeArena.round,
        kind: 'info',
        text: `🔴 ${npcTrainer.name} manda in campo ${preparedPokemon.nickname}${
          newTurnEntry ? ` (Iniz. ${newTurnEntry.initiativeTotal})` : ''
        }!`,
      },
      ...eventTexts.map((txt, idx) => ({
        id: `npc-haz-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: tsStr,
        round: activeArena.round,
        kind: 'status' as const,
        text: txt,
      })),
    ];

    const payload: DeployNpcReplacementPayload = {
      npcTrainerId: npcTrainer.id,
      nextPokemonId: preparedPokemon.instanceId,
      slot: side,
      ...(replacedRefId ? { replacedCombatantRefId: replacedRefId } : {}),
      updatedNextPokemon: preparedPokemon,
      ...(newTurnEntry ? { newTurnEntry } : {}),
      entryAbilityPrompt,
      logEntries,
    };

    clearActivePendingReaction();
    setHitResolved(false);
    setWillSpentForRoll(false);
    setOverrideOutOfRange(false);
    setPostMoveAppliedForRoll(false);

    if (isLive) {
      await deployRoomNpcReplacement(payload);
      if (stickyWebDrop) {
        void applyRoomMoveStatChange(side, 'dexterity', -1);
      }
    } else {
      deployNpcReplacement(payload);
      if (stickyWebDrop) {
        applyArenaMoveStatChange(side, 'dexterity', -1);
      }
    }
    void patchLiveBattle({
      accuracyResult: null,
      reactionResult: null,
      damageResult: null,
      damageApplied: false,
      effectsApplied: false,
      hitResolved: false,
      captureResult: null,
    });
  };


  const handleQuickResolveParallelReaction = (
    prompt: PendingReactionPrompt,
    action: 'evasion' | 'take_hit' | 'shield',
    options?: {
      masterOverride?: boolean;
    },
  ) => {
    const targetMon = resolveCombatantByRef(prompt.defenderRefId);
    const targetSp = targetMon ? data.speciesMap[targetMon.speciesId] : undefined;
    const promptAtkMon = resolveCombatantByRef(prompt.attackerRefId) ?? attacker;
    const promptAtkSp = promptAtkMon
      ? data.speciesMap[promptAtkMon.speciesId]
      : attackerSpecies;
    const moveObj = data.movesMap[prompt.moveId] ?? selectedMove;
    const defIgnoredPain = effectiveSceneIgnoredPain[prompt.defenderRefId] ?? 0;

    const isSingle1v1Reaction = activePendingReactions.length <= 1;
    let payload: ResolvePendingReactionByIdInput;
    let liveBattleSyncPatch: Partial<{
      reactionResult: ReactionResult;
      shieldActive: boolean;
    }> | null = null;
    if (action === 'evasion' && targetMon && targetSp && promptAtkSp && moveObj) {
      const targetMods =
        activeArena.modifiersByRefId?.[prompt.defenderRefId] ??
        (prompt.defenderRefId === defenderRefId
          ? activeArena.defenderModifiers
          : undefined);
      const res = resolveReaction(
        'evasion',
        targetMon,
        targetSp,
        promptAtkSp,
        prompt.accuracySuccesses,
        moveObj,
        activeDefenseMode,
        data.typeChart,
        {
          ...buildReactionOptions({
            attacker: promptAtkMon,
            battlefield: activeBattlefield,
            weather: activeWeather,
            targetDefenderRefId: prompt.defenderRefId,
            targetAttackerRefId: prompt.attackerRefId,
            attackerRefId,
            defenderRefId,
            allySideIds: battleSides.allySideIds,
            foeSideIds: battleSides.foeSideIds,
            defenderModifiers: targetMods,
            ignoredPainSuccesses: defIgnoredPain,
            isZMove: Boolean(prompt.isZMove),
            itemsMap: data.itemsMap,
            masterOverride: options?.masterOverride,
          }),
          activePokemon: activeBattlefieldPokemon,
        },
      );
      if (!res.allowed) {
        logCombatEvent(
          'reaction',
          `${targetMon.nickname} non può usare Schivata: ${res.blockedReason ?? res.summaryText}`,
        );
        return;
      }
      if (isSingle1v1Reaction) {
        liveBattleSyncPatch = { reactionResult: res };
      }
      payload = {
        promptId: prompt.id,
        batchId: prompt.batchId,
        defenderRefId: prompt.defenderRefId,
        status: 'resolved',
        choice: 'dodge',
        reactionSuccesses: res.netSuccesses,
        reactionNegatedHit: res.succeeded,
        reactionDamageReduction: 0,
        summary: res.succeeded
          ? `Schivato (${res.netSuccesses} succ., 0 danni)`
          : `Schivata fallita (${res.netSuccesses} succ.)`,
        incrementActionOnReaction: true,
        logEntry: {
          kind: 'reaction',
          text: `${targetMon.nickname} tenta Schivata: ${res.summaryText}`,
        },
      };
    } else if (action === 'shield') {
      const targetMods =
        activeArena.modifiersByRefId?.[prompt.defenderRefId] ??
        (prompt.defenderRefId === defenderRefId
          ? activeArena.defenderModifiers
          : undefined);
      const targetTurnEntry = activeTurnTracker.entries.find(
        (e) => e.refId === prompt.defenderRefId,
      );
      const targetActionNumber = targetTurnEntry
        ? getNextActionNumberForEntry(targetTurnEntry)
        : prompt.defenderRefId === defenderRefId
          ? effectiveDefenderActionNumber
          : 1;
      const fallbackReduction = getDefenderShieldReduction(
        targetMon,
        data.movesMap,
      );
      const shieldMove: MoveData =
        targetMon?.knownMoveIds
          .map((mid) => data.movesMap[mid])
          .find((m): m is MoveData => Boolean(m?.isShield)) ?? {
          id: 'protect',
          name: 'Protect',
          nameIt: 'Scudo',
          type: 'Normal',
          category: 'Support',
          power: 0,
          accuracyAttributes: ['will'],
          accuracySkills: ['alert'],
          target: 'self',
          isShield: true,
          shieldReduction: fallbackReduction,
          effectIt: '',
          flavorIt: '',
        };

      if (targetMon && targetSp) {
        const shieldRes = resolveShieldReaction({
          defender: targetMon,
          defenderSpecies: targetSp,
          shieldMove,
          incomingMove: moveObj ?? undefined,
          attacker: promptAtkMon ?? undefined,
          actionNumber: targetActionNumber,
          defenseMode: activeDefenseMode,
          defenderModifiers: targetMods,
          ignoredPainSuccesses: defIgnoredPain,
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          envChallenge: activeBattlefield.envChallenge,
          defenderTransform:
            activeBattlefield.transformsByRefId?.[prompt.defenderRefId] ??
            (prompt.defenderRefId === defenderRefId
              ? activeBattlefield.defenderTransform
              : undefined),
          attackerTransform:
            activeBattlefield.transformsByRefId?.[prompt.attackerRefId] ??
            (prompt.attackerRefId === attackerRefId
              ? activeBattlefield.attackerTransform
              : undefined),
          masterOverride: options?.masterOverride,
        });
        if (!shieldRes.allowed) {
          logCombatEvent(
            'reaction',
            shieldRes.softWarningIt ?? shieldRes.summaryText,
          );
          return;
        }
        replaceCombatantPokemon(prompt.defenderRefId, shieldRes.updatedDefender);
        if (isSingle1v1Reaction && shieldRes.succeeded && shieldRes.damageReduction > 0) {
          liveBattleSyncPatch = { shieldActive: true };
        }
        const negatesSummarySuffix = shieldRes.negatesAdditionalEffects
          ? ` • ${SHIELD_NEGATES_EFFECTS_SUMMARY_MARKER}`
          : '';
        const negatesLogSuffix = shieldRes.negatesAdditionalEffects
          ? ' • Nota: nega gli effetti aggiuntivi della mossa (Corebook v3.0).'
          : '';
        payload = {
          promptId: prompt.id,
          batchId: prompt.batchId,
          defenderRefId: prompt.defenderRefId,
          status: 'resolved',
          choice: 'shield',
          reactionSuccesses: shieldRes.accuracyResult?.netSuccesses ?? 0,
          reactionNegatedHit: false,
          reactionDamageReduction: shieldRes.damageReduction,
          summary: shieldRes.succeeded
            ? shieldRes.damageReduction > 0
              ? `Scudo (−${shieldRes.damageReduction} danni)${negatesSummarySuffix}`
              : `${shieldMove.nameIt} (${SHIELD_NEGATES_EFFECTS_SUMMARY_MARKER})`
            : 'Scudo fallito (0 danni rid.)',
          incrementActionOnReaction: true,
          logEntry: {
            kind: 'reaction',
            text: `${shieldRes.summaryText}${negatesLogSuffix}`,
          },
        };
      } else {
        if (isSingle1v1Reaction) {
          liveBattleSyncPatch = { shieldActive: true };
        }
        payload = {
          promptId: prompt.id,
          batchId: prompt.batchId,
          defenderRefId: prompt.defenderRefId,
          status: 'resolved',
          choice: 'shield',
          reactionNegatedHit: false,
          reactionDamageReduction: fallbackReduction,
          summary: `Scudo (−${fallbackReduction} danni)`,
          incrementActionOnReaction: true,
          logEntry: {
            kind: 'reaction',
            text: `${prompt.defenderName} alza lo Scudo (−${fallbackReduction} danni).`,
          },
        };
      }
    } else {
      payload = {
        promptId: prompt.id,
        batchId: prompt.batchId,
        defenderRefId: prompt.defenderRefId,
        status: 'resolved',
        choice: 'take_hit',
        reactionNegatedHit: false,
        reactionDamageReduction: 0,
        summary: 'Incassa il colpo',
        logEntry: {
          kind: 'reaction',
          text: `${prompt.defenderName} incassa il colpo.`,
        },
      };
    }

    if (isLive) {
      void resolveRoomPendingReactionById(payload);
    } else {
      resolveArenaPendingReactionById(payload);
    }
    if (liveBattleSyncPatch) {
      void patchLiveBattle(liveBattleSyncPatch);
    }
  };

  const handleClearParallelReactions = () => {
    const batchId = activePendingReactions[0]?.batchId;
    if (isLive) {
      void clearRoomPendingReactions(batchId, {
        kind: 'reaction',
        text: 'Coda reazioni parallele ripulita dal Master.',
      });
    } else {
      clearArenaPendingReactions(batchId, {
        kind: 'reaction',
        text: 'Coda reazioni parallele ripulita dal Master.',
      });
    }
  };

  const handlePlayerResolvePendingReactionById = (
    prompt: PendingReactionPrompt,
    choice: 'dodge' | 'clash' | 'reaction_move' | 'take_hit',
    reactionMove?: MoveData,
    options?: {
      masterOverride?: boolean;
      summary?: string;
    },
  ) => {
    const targetMon = resolveCombatantByRef(prompt.defenderRefId);
    const targetSp = targetMon ? data.speciesMap[targetMon.speciesId] : undefined;
    const atkMon = resolveCombatantByRef(prompt.attackerRefId) ?? attacker;
    const atkSp = atkMon ? data.speciesMap[atkMon.speciesId] : attackerSpecies;
    const moveObj = data.movesMap[prompt.moveId] ?? selectedMove;
    const defIgnoredPain = effectiveSceneIgnoredPain[prompt.defenderRefId] ?? 0;

    const isSingle1v1Reaction = activePendingReactions.length <= 1;
    let payload: ResolvePendingReactionByIdInput;
    let liveBattleSyncPatch: Partial<{
      reactionResult: ReactionResult;
      shieldActive: boolean;
    }> | null = null;
    if (
      (choice === 'dodge' || choice === 'clash') &&
      targetMon &&
      targetSp &&
      atkSp &&
      moveObj
    ) {
      const targetMods =
        activeArena.modifiersByRefId?.[prompt.defenderRefId] ??
        (prompt.defenderRefId === defenderRefId
          ? activeArena.defenderModifiers
          : undefined);
      const reactKind = choice === 'dodge' ? 'evasion' : 'clash';
      const resolvedClashMove =
        reactKind === 'clash'
          ? (reactionMove && reactionMove.category !== 'Support'
              ? reactionMove
              : targetMon.knownMoveIds
                  .map((mid) => data.movesMap[mid])
                  .find(
                    (m): m is MoveData =>
                      Boolean(m && m.category !== 'Support'),
                  ))
          : undefined;
      const res = resolveReaction(
        reactKind,
        targetMon,
        targetSp,
        atkSp,
        prompt.accuracySuccesses,
        moveObj,
        activeDefenseMode,
        data.typeChart,
        {
          ...buildReactionOptions({
            attacker: atkMon,
            battlefield: activeBattlefield,
            weather: activeWeather,
            targetDefenderRefId: prompt.defenderRefId,
            targetAttackerRefId: prompt.attackerRefId,
            attackerRefId,
            defenderRefId,
            allySideIds: battleSides.allySideIds,
            foeSideIds: battleSides.foeSideIds,
            defenderModifiers: targetMods,
            ignoredPainSuccesses: defIgnoredPain,
            clashMove: resolvedClashMove,
            isZMove: Boolean(prompt.isZMove),
            itemsMap: data.itemsMap,
            masterOverride: options?.masterOverride,
          }),
          activePokemon: activeBattlefieldPokemon,
        },
      );
      if (!res.allowed) {
        logCombatEvent(
          'reaction',
          `${targetMon.nickname} non può usare ${choice === 'dodge' ? 'Schivata' : 'Contrasto'}: ${res.blockedReason ?? res.summaryText}`,
        );
        return;
      }
      if (isSingle1v1Reaction) {
        liveBattleSyncPatch = { reactionResult: res };
      }

      const clashNotes: string[] = [];
      if (
        reactKind === 'clash' &&
        res.succeeded &&
        (res.clashDamageToDefender > 0 || res.clashDamageToAttacker > 0)
      ) {
        if (res.clashDamageToDefender > 0) {
          const dDmg = applyDamageToPokemon(
            targetMon,
            targetSp,
            res.clashDamageToDefender,
            activeDefenseMode,
            buildDamageApplicationOptions({
              attacker: atkMon,
              move: moveObj,
              itemsMap: data.itemsMap,
            }),
          );
          const dBerry = applyHeldBerryCheck(dDmg.updatedPokemon, targetSp);
          replaceCombatantPokemon(prompt.defenderRefId, dBerry.pokemon);
          clashNotes.push(`${targetMon.nickname} −${dDmg.actualDamage} PS`);
          if (dBerry.logText) clashNotes.push(dBerry.logText);
        }
        if (
          res.clashDamageToAttacker > 0 &&
          atkMon &&
          prompt.attackerRefId &&
          prompt.attackerRefId !== prompt.defenderRefId
        ) {
          const clashDelta = computeMultiClashAttackerDamageDelta({
            incomingClashDamage: res.clashDamageToAttacker,
            batchId: prompt.batchId,
            existingPrompts: activePendingReactions,
            excludePromptId: prompt.id,
          });
          if (clashDelta.delta > 0) {
            const aDmg = applyDamageToPokemon(
              atkMon,
              atkSp,
              clashDelta.delta,
              activeDefenseMode,
              buildDamageApplicationOptions({
                attacker: targetMon,
                move: resolvedClashMove,
                itemsMap: data.itemsMap,
              }),
            );
            const aBerry = applyHeldBerryCheck(aDmg.updatedPokemon, atkSp);
            replaceCombatantPokemon(prompt.attackerRefId, aBerry.pokemon);
            clashNotes.push(`${atkMon.nickname} −${aDmg.actualDamage} PS`);
            if (aBerry.logText) clashNotes.push(aBerry.logText);
          } else {
            clashNotes.push(
              `${atkMon.nickname} 0 PS aggiuntivi (cap Contrasto ${clashDelta.effectiveMaxClashDamage} PS)`,
            );
          }
        }
      }

      payload = {
        promptId: prompt.id,
        batchId: prompt.batchId,
        defenderRefId: prompt.defenderRefId,
        status: 'resolved',
        choice,
        reactionSuccesses: res.netSuccesses,
        reactionNegatedHit: res.succeeded,
        reactionDamageReduction: 0,
        ...(reactKind === 'clash' &&
        res.succeeded &&
        res.clashDamageToAttacker > 0
          ? { clashDamageToAttacker: res.clashDamageToAttacker }
          : {}),
        summary: res.succeeded
          ? choice === 'dodge'
            ? `Schivato (${res.netSuccesses} succ., 0 danni)`
            : `Contrastato (${res.netSuccesses} succ.${clashNotes.length > 0 ? ` • ${clashNotes.join(', ')}` : ', 0 danni'})`
          : `${choice === 'dodge' ? 'Schivata' : 'Contrasto'} fallito (${res.netSuccesses} succ.)`,
        incrementActionOnReaction: true,
        logEntry: {
          kind: 'reaction',
          text: `${targetMon.nickname} tenta ${choice === 'dodge' ? 'Schivata' : 'Contrasto'}: ${res.summaryText}${clashNotes.length > 0 ? ` • Contrasto applicato: ${clashNotes.join(' • ')}` : ''}`,
        },
      };
    } else if (choice === 'reaction_move' && reactionMove) {
      const negatesAdditionalEffects = doesShieldMoveNegateAdditionalEffects(
        reactionMove,
        moveObj,
      );
      const additionalEffectsNote = negatesAdditionalEffects
        ? ' • Nota: nega gli effetti aggiuntivi della mossa (Corebook v3.0).'
        : '';
      const targetMods =
        activeArena.modifiersByRefId?.[prompt.defenderRefId] ??
        (prompt.defenderRefId === defenderRefId
          ? activeArena.defenderModifiers
          : undefined);
      const targetTurnEntry = activeTurnTracker.entries.find(
        (e) => e.refId === prompt.defenderRefId,
      );
      const targetActionNumber = targetTurnEntry
        ? getNextActionNumberForEntry(targetTurnEntry)
        : prompt.defenderRefId === defenderRefId
          ? effectiveDefenderActionNumber
          : 1;

      const defenderTransform =
        activeBattlefield.transformsByRefId?.[prompt.defenderRefId] ??
        (prompt.defenderRefId === defenderRefId
          ? activeBattlefield.defenderTransform
          : prompt.defenderRefId === attackerRefId
            ? activeBattlefield.attackerTransform
            : undefined);
      const attackerTransform =
        activeBattlefield.transformsByRefId?.[prompt.attackerRefId] ??
        (prompt.attackerRefId === attackerRefId
          ? activeBattlefield.attackerTransform
          : prompt.attackerRefId === defenderRefId
            ? activeBattlefield.defenderTransform
            : undefined);
      const attackerEffectiveTypes: PokemonType[] =
        attackerTransform?.kind === 'terastallize' && attackerTransform.teraType
          ? [attackerTransform.teraType]
          : atkMon?.transformedState?.copiedTypes?.length
            ? atkMon.transformedState.copiedTypes
            : (atkSp?.types ?? []);
      const priorityCheck = targetMon
        ? canUseMoveAsPriorityReaction(
            {
              ...targetMon,
              maxHp:
                prompt.defenderRefId === defenderRefId
                  ? defenderDerived?.maxHp
                  : undefined,
            },
            reactionMove,
            attackerEffectiveTypes,
          )
        : { canReact: false };
      const immuneNote = priorityCheck.targetImmune
        ? ' — ⚠️ Bersaglio Buio immune'
        : '';

      if (reactionMove.isShield && targetMon && targetSp) {
        const shieldRes = resolveShieldReaction({
          defender: targetMon,
          defenderSpecies: targetSp,
          shieldMove: reactionMove,
          incomingMove: moveObj ?? undefined,
          attacker: atkMon ?? undefined,
          actionNumber: targetActionNumber,
          defenseMode: activeDefenseMode,
          defenderModifiers: targetMods,
          ignoredPainSuccesses: defIgnoredPain,
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          envChallenge: activeBattlefield.envChallenge,
          defenderTransform,
          attackerTransform,
          masterOverride: options?.masterOverride,
        });
        if (!shieldRes.allowed) {
          logCombatEvent(
            'reaction',
            shieldRes.softWarningIt ?? shieldRes.summaryText,
          );
          return;
        }
        replaceCombatantPokemon(prompt.defenderRefId, shieldRes.updatedDefender);
        if (
          isSingle1v1Reaction &&
          shieldRes.succeeded &&
          shieldRes.damageReduction > 0
        ) {
          liveBattleSyncPatch = { shieldActive: true };
        }
        const negatesSummarySuffix = shieldRes.negatesAdditionalEffects
          ? ` • ${SHIELD_NEGATES_EFFECTS_SUMMARY_MARKER}`
          : '';
        payload = {
          promptId: prompt.id,
          batchId: prompt.batchId,
          defenderRefId: prompt.defenderRefId,
          status: 'resolved',
          choice: 'shield',
          reactionSuccesses: shieldRes.accuracyResult?.netSuccesses ?? 0,
          reactionNegatedHit: false,
          reactionDamageReduction: shieldRes.damageReduction,
          summary: shieldRes.succeeded
            ? shieldRes.damageReduction > 0
              ? `${reactionMove.nameIt} (−${shieldRes.damageReduction} danni)${negatesSummarySuffix}`
              : `${reactionMove.nameIt} (${SHIELD_NEGATES_EFFECTS_SUMMARY_MARKER})`
            : `${reactionMove.nameIt} fallito (0 rid.)`,
          incrementActionOnReaction: true,
          logEntry: {
            kind: 'reaction',
            text: `${shieldRes.summaryText}${immuneNote}${
              shieldRes.negatesAdditionalEffects ? additionalEffectsNote : ''
            }`,
          },
        };
      } else {
        let flinchOverrideNote = '';
        if (targetMon?.flinched) {
          if (!options?.masterOverride) {
            logCombatEvent(
              'reaction',
              `⚠️ ${targetMon.nickname} sta tentennando e non può usare ${reactionMove.nameIt} (Mossa di Reazione bloccata da Tentennamento [p. 89, p. 91]; Override Master disponibile).`,
            );
            return;
          }
          flinchOverrideNote =
            ' • ⚠️ Tentennamento ignorato (Override Master [p. 89, p. 91])';
        }
        const willNotes: string[] = [];
        let accSummary = '';
        if (reactionMove.costsWillPoint && targetMon && targetSp) {
          const acc = rollAccuracy({
            attacker: targetMon,
            attackerSpecies: targetSp,
            move: reactionMove,
            defender: atkMon ?? undefined,
            actionNumber: targetActionNumber,
            defenseMode: activeDefenseMode,
            attackerModifiers: targetMods,
            ignoredPainSuccesses: defIgnoredPain,
            weather: activeWeather,
            terrain: activeBattlefield.terrain,
            envChallenge: activeBattlefield.envChallenge,
            attackerTransform: defenderTransform,
            defenderTransform: attackerTransform,
            masterOverride: options?.masterOverride,
          });
          accSummary = ` (${acc.summaryText})`;
          const willRes = resolveWillPointOnAccuracy({
            pokemon: targetMon,
            move: reactionMove,
            accuracySucceeded: acc.hit,
            masterOverride: options?.masterOverride,
          });
          if (willRes.spent) {
            replaceCombatantPokemon(prompt.defenderRefId, willRes.updatedPokemon);
          }
          if (willRes.noteIt) willNotes.push(willRes.noteIt);
        }
        const isEffectOnlyShield =
          reactionMove.id.trim().toLowerCase() === 'truccodifesa' ||
          reactionMove.id.trim().toLowerCase() === 'crafty-shield';
        const reduction = reactionMove.isShield
          ? isEffectOnlyShield
            ? (reactionMove.shieldReduction ?? 0)
            : (reactionMove.shieldReduction ?? 3)
          : 0;
        if (isSingle1v1Reaction && reduction > 0) {
          liveBattleSyncPatch = { shieldActive: true };
        }
        const negatesSummarySuffix = negatesAdditionalEffects
          ? ` • ${SHIELD_NEGATES_EFFECTS_SUMMARY_MARKER}`
          : '';
        payload = {
          promptId: prompt.id,
          batchId: prompt.batchId,
          defenderRefId: prompt.defenderRefId,
          status: 'resolved',
          choice: reactionMove.isShield ? 'shield' : 'reaction_move',
          reactionNegatedHit: false,
          reactionDamageReduction: reduction,
          summary:
            reduction > 0
              ? `${reactionMove.nameIt} (−${reduction} danni)${negatesSummarySuffix}`
              : negatesAdditionalEffects
                ? `${reactionMove.nameIt} (${SHIELD_NEGATES_EFFECTS_SUMMARY_MARKER})`
                : `Reazione: ${reactionMove.nameIt}`,
          incrementActionOnReaction: true,
          logEntry: {
            kind: 'reaction',
            text: `${prompt.defenderName} usa mossa di reazione ${reactionMove.nameIt}${accSummary}${
              reduction > 0 ? ` (−${reduction} danni)` : ''
            }${immuneNote}${flinchOverrideNote}${willNotes.length > 0 ? ` • ${willNotes.join(' • ')}` : ''}.${additionalEffectsNote}`,
          },
        };
      }
    } else {
      const resolvedTakeHitSummary = options?.summary ?? 'Incassa il colpo';
      payload = {
        promptId: prompt.id,
        batchId: prompt.batchId,
        defenderRefId: prompt.defenderRefId,
        status: 'resolved',
        choice: 'take_hit',
        reactionNegatedHit: false,
        reactionDamageReduction: 0,
        summary: resolvedTakeHitSummary,
        logEntry: {
          kind: 'reaction',
          text: options?.summary
            ? `${prompt.defenderName}: ${options.summary}.`
            : `${prompt.defenderName} incassa il colpo.`,
        },
      };
    }

    if (isLive) {
      void resolveRoomPendingReactionById(payload);
    } else {
      resolveArenaPendingReactionById(payload);
    }
    if (liveBattleSyncPatch) {
      void patchLiveBattle(liveBattleSyncPatch);
    }
  };

  const handleDeployConfirmedMultiKoReplacements = async (
    confirmed: Array<{
      side: BattleSide;
      koRefId: string;
      koName: string;
      replacementRefId: string;
    }>,
  ) => {
    if (confirmed.length === 0 || multiKoInFlightRef.current) return;
    multiKoInFlightRef.current = true;
    setMultiKoBusy(true);
    try {

    const replacements: MultiKoReplacementEntry[] = [];
    const logEntries: CombatLogEntry[] = [];
    const updatedMap: Record<string, PokemonInstance | undefined> = {
      ...combatantsById,
    };
    const nextAllies = [...battleSides.allySideIds];
    const nextFoes = [...battleSides.foeSideIds];
    const enteringForAbilities: Array<{
      refId: string;
      pokemon: PokemonInstance;
      side: 'attacker' | 'defender' | 'player' | 'foe';
    }> = [];

    for (const item of confirmed) {
      const rawMon = resolveCombatantByRef(item.replacementRefId);
      if (!rawMon) continue;
      const sp = data.speciesMap[rawMon.speciesId];
      let prepared = cleanPokemonAfterBattle(rawMon);
      const notes: string[] = [];

      const sideHazards =
        item.side === 'ally'
          ? activeBattlefield.attackerHazards
          : activeBattlefield.defenderHazards;
      const multiKoOpponents = (
        item.side === 'ally' ? nextFoes : nextAllies
      )
        .map((id) => updatedMap[id])
        .filter((m): m is PokemonInstance => Boolean(m && m.currentHp > 0));
      const { triggered: multiKoHazTriggered, result: hazRes } =
        resolveArenaSwitchInHazards({
          pokemon: prepared,
          species: sp,
          sideHazards,
          typeChart: data.typeChart,
          defenseMode: activeDefenseMode,
          terrain: activeBattlefield.terrain,
          envChallenge: activeBattlefield.envChallenge,
          itemsMap: data.itemsMap,
          fieldContext:
            multiKoOpponents.length > 0
              ? { opponents: multiKoOpponents }
              : undefined,
          masterOverride: Boolean(
            activeBattlefield.allowFreeTransformations,
          ),
        });
      if (multiKoHazTriggered) {
        prepared = hazRes.updatedPokemon;
        notes.push(...hazRes.events);
        if (hazRes.dexModifierDelta < 0) {
          const targetStatSide =
            item.side === 'ally' ? 'attacker' : 'defender';
          if (isLive) {
            void applyRoomMoveStatChange(targetStatSide, 'dexterity', -1);
          } else {
            applyArenaMoveStatChange(targetStatSide, 'dexterity', -1);
          }
        }
      }
      const outgoingMon = combatantsById[item.koRefId];
      if (outgoingMon) {
        mutateCombatantPokemon(item.koRefId, (p) => ({
          ...clearSwitchResetVolatiles(p),
          choiceLockedMoveId: null,
          flinched: false,
          flinchedThisRound: false,
          trappedRounds: 0,
          chargingMove: null,
          outOfRange: null,
        }));
      }
      if (sp) {
        const berryCheck = applyHeldBerryCheck(prepared, sp);
        prepared = berryCheck.pokemon;
        if (berryCheck.logText) notes.push(berryCheck.logText);
      }

      const derived = sp
        ? calculateDerivedStats(prepared, sp, activeDefenseMode, undefined, {
            weather: activeWeather,
            terrain: activeBattlefield.terrain,
            tailwindActive:
              item.side === 'ally'
                ? (activeBattlefield.attackerTailwindRounds ?? 0) > 0
                : (activeBattlefield.defenderTailwindRounds ?? 0) > 0,
          })
        : null;

      replacements.push({
        side: item.side,
        replacedRefId: item.koRefId,
        replacementRefId: item.replacementRefId,
        replacementDisplayName: prepared.nickname,
        replacementBaseInitiative: derived?.baseInitiative ?? 1,
        replacementOwnerId: combatantOwnerById[item.replacementRefId],
        updatedReplacementPokemon: prepared,
      });

      updatedMap[item.replacementRefId] = prepared;
      const targetList = item.side === 'ally' ? nextAllies : nextFoes;
      const idx = targetList.indexOf(item.koRefId);
      if (idx !== -1) targetList[idx] = item.replacementRefId;
      else if (!targetList.includes(item.replacementRefId)) {
        targetList.push(item.replacementRefId);
      }

      if (prepared.currentHp > 0) {
        enteringForAbilities.push({
          refId: item.replacementRefId,
          pokemon: prepared,
          side: item.side === 'ally' ? 'player' : 'foe',
        });
      }

      logEntries.push(
        buildCombatLogEntry(
          'info',
          `🔄 Subentro Multi-KO (${
            item.side === 'ally' ? 'Alleati' : 'Avversari'
          }): ${prepared.nickname} sostituisce ${item.koName}${
            notes.length > 0 ? ` • ${notes.join(' • ')}` : ''
          }.`,
          `-mko-${item.replacementRefId}`,
        ),
      );
    }

    if (replacements.length === 0) return;

    const projectedSides = resolveBattleSides({
      attackerId: nextAllies[0] ?? attackerRefId,
      defenderId: nextFoes[0] ?? defenderRefId,
      battlefield: syncBattlefieldSides(
        activeBattlefield,
        nextAllies,
        nextFoes,
        battleSides.format,
      ),
    });

    const entryAbilityPrompts = detectMultiEntryAbilities({
      enteringCombatants: enteringForAbilities,
      sides: projectedSides,
      combatantsById: updatedMap,
      speciesById: data.speciesMap,
      activeBattlefield: {
        terrain: activeBattlefield.terrain,
        weather: activeWeather,
      },
      itemsById: data.itemsMap,
    });

    const payload: MultiKoReplacementsPayload = {
      replacements,
      ...(entryAbilityPrompts.length > 0 ? { entryAbilityPrompts } : {}),
      logEntries,
      trickRoomActive,
    };

    setMultiKoSelections({});
    setManualTargetIds(undefined);

    if (isLive) {
      await deployRoomMultiKoReplacements(payload);
    } else {
      deployMultiKoReplacements(payload);
    }
    } finally {
      multiKoInFlightRef.current = false;
      setMultiKoBusy(false);
    }
  };

  const handleDeployAllMultiKoReplacements = async () => {
    const confirmed: Array<{
      side: BattleSide;
      koRefId: string;
      koName: string;
      replacementRefId: string;
    }> = [];
    for (const slot of multiKoQueue) {
      const chosen = effectiveMultiKoSelections[slot.koRefId];
      if (!chosen || chosen === '__none__') continue;
      confirmed.push({
        side: slot.side,
        koRefId: slot.koRefId,
        koName: slot.koName,
        replacementRefId: chosen,
      });
    }
    if (confirmed.length === 0) return;
    await handleDeployConfirmedMultiKoReplacements(confirmed);
  };

  const handleSwitchCombatant = async (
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
      masterOverride?: boolean;
    },
  ) => {
    const outgoing = side === 'attacker' ? attacker : defender;
    const outgoingRefId = side === 'attacker' ? attackerRefId : defenderRefId;
    const isActuallyChanging = Boolean(outgoingRefId && nextId !== outgoingRefId);

    // Corebook v3.0 ITA [p. 94]: Fango blocca il cambio dei Pokémon a terra (salvo KO, Pivot o Override Master)
    if (
      isActuallyChanging &&
      outgoing &&
      outgoing.currentHp > 0 &&
      !options?.isPivot
    ) {
      const outgoingSpecies = data.speciesMap[outgoing.speciesId];
      const outgoingTransform =
        side === 'attacker'
          ? activeBattlefield.attackerTransform
          : activeBattlefield.defenderTransform;
      const outgoingTypes: PokemonType[] =
        outgoingTransform?.kind === 'terastallize' && outgoingTransform.teraType
          ? [outgoingTransform.teraType]
          : (outgoingSpecies?.types ?? []);
      const switchOpponents =
        side === 'attacker'
          ? defender
            ? [defender]
            : []
          : attacker
            ? [attacker]
            : [];
      const mudBlock = checkEnvChallengeSwitchBlock(
        activeBattlefield.envChallenge,
        outgoingTypes,
        {
          pokemon: outgoing,
          itemsMap: data.itemsMap,
          fieldContext:
            switchOpponents.length > 0
              ? { opponents: switchOpponents }
              : undefined,
          masterOverride: Boolean(
            options?.masterOverride ||
              activeBattlefield.allowFreeTransformations,
          ),
        },
      );
      if (mudBlock.blocked) {
        logCombatEvent(
          'status',
          `⚠️ ${
            mudBlock.blockedReason ??
            `Fango: ${outgoing.nickname} è bloccato sul posto e non può essere sostituito normalmente (usa Override Master per aggirare).`
          }`,
        );
        return;
      }
    }
    if (side === 'attacker' && isActuallyChanging) {
      setManualTargetIds(undefined);
      setLastMultiHitSummary(null);
    }

    const incomingCandidate = resolveCombatantByRef(nextId);
    const incomingNpcOwner =
      incomingCandidate && !options?.isPivot
        ? findNpcTrainerForPokemon(
            activeNpcRoster,
            incomingCandidate.instanceId,
            activeArena.activeNpcTrainerId,
          )
        : null;

    if (incomingNpcOwner && incomingCandidate && isActuallyChanging) {
      // Clear volatile state on outgoing before atomic NPC deploy
      if (outgoing && outgoingRefId) {
        if (
          outgoing.choiceLockedMoveId ||
          outgoing.flinched ||
          outgoing.flinchedThisRound ||
          (outgoing.trappedRounds ?? 0) > 0 ||
          outgoing.chargingMove ||
          outgoing.outOfRange ||
          outgoing.transformedState ||
          (outgoing.substituteHp ?? 0) > 0 ||
          (outgoing.perishSongRounds ?? 0) > 0
        ) {
          mutateCombatantPokemon(outgoingRefId, (p) => ({
            ...clearSwitchResetVolatiles(p),
            choiceLockedMoveId: null,
            flinched: false,
            flinchedThisRound: false,
            trappedRounds: 0,
            chargingMove: null,
            outOfRange: null,
          }));
        }
      }
      void handleDeployNpcReplacement(
        incomingNpcOwner,
        incomingCandidate,
        side,
        outgoingRefId,
      );
      return;
    }

    // Clear any pending reaction window when switching combatants
    if (isActuallyChanging) {
      if (!isLive) {
        clearActivePendingReaction();
      }
      if (pendingEmergencyPivot?.side === side) {
        setPendingEmergencyPivot(null);
      }
    }

    const isBatonPassSwitch = Boolean(
      options?.isBatonPass &&
        outgoing &&
        incomingCandidate &&
        nextId &&
        isActuallyChanging,
    );

    // P5A-C07: Precompute allySideIds / foeSideIds sync so switches can commit atomically
    let sidesChanged = false;
    let nextAllyIds: string[] = [];
    let nextFoeIds: string[] = [];
    if (isActuallyChanging && outgoingRefId && nextId) {
      nextAllyIds = (activeBattlefield.allySideIds ?? []).map((id) =>
        id === outgoingRefId ? nextId : id,
      );
      nextFoeIds = (activeBattlefield.foeSideIds ?? []).map((id) =>
        id === outgoingRefId ? nextId : id,
      );
      sidesChanged =
        nextAllyIds.some((id, idx) => id !== activeBattlefield.allySideIds?.[idx]) ||
        nextFoeIds.some((id, idx) => id !== activeBattlefield.foeSideIds?.[idx]);
    }
    const sidesBattlefieldPatch = sidesChanged
      ? { allySideIds: nextAllyIds, foeSideIds: nextFoeIds }
      : undefined;

    // Atomic single-transaction switch path for live mode (standard & pivot switches)
    if (isLive && !isBatonPassSwitch) {
      let updatedOutgoingPokemon: PokemonInstance | undefined;
      if (outgoing && outgoingRefId && isActuallyChanging) {
        const needsReset =
          outgoing.choiceLockedMoveId ||
          outgoing.flinched ||
          outgoing.flinchedThisRound ||
          (outgoing.trappedRounds ?? 0) > 0 ||
          outgoing.chargingMove ||
          outgoing.outOfRange ||
          typeof outgoing.dynamaxExtraHp === 'number' ||
          outgoing.transformedState ||
          (outgoing.substituteHp ?? 0) > 0 ||
          (outgoing.perishSongRounds ?? 0) > 0;
        if (needsReset) {
          const outgoingSpecies = data.speciesMap[outgoing.speciesId];
          const reconciledOutgoing =
            reconcileTransformationsOnSwitch({
              transformsByRefId: activeBattlefield.transformsByRefId,
              outgoingRefId,
              outgoingTransform:
                side === 'attacker'
                  ? activeBattlefield.attackerTransform
                  : activeBattlefield.defenderTransform,
              outgoingPokemon: outgoing,
              outgoingSpecies,
              defenseMode: activeDefenseMode,
              incomingRefId: nextId,
            }).updatedOutgoingPokemon ?? outgoing;
          updatedOutgoingPokemon = {
            ...clearSwitchResetVolatiles(reconciledOutgoing),
            choiceLockedMoveId: null,
            flinched: false,
            flinchedThisRound: false,
            trappedRounds: 0,
            chargingMove: null,
            outOfRange: null,
          };
        }
      }

      const incomingSpecies = incomingCandidate
        ? data.speciesMap[incomingCandidate.speciesId]
        : undefined;
      const switchLogEntries: CombatLogEntry[] = [];

      let nextTurnTracker = undefined;
      let trackerActionNumber: number | undefined;
      let pendingSwitchLimitWarning: string | null | undefined;
      if (
        isActuallyChanging &&
        activeTurnTracker.active &&
        outgoingRefId &&
        nextId &&
        incomingCandidate &&
        incomingSpecies &&
        activeTurnTracker.entries.some((e) => e.refId === outgoingRefId)
      ) {
        const incomingInput = buildTurnCombatantInput(nextId);
        const replacement: TurnTrackerSwitchInput = {
          refId: nextId,
          ownerId: incomingInput?.ownerId,
          displayName: incomingCandidate.nickname,
          side: incomingInput?.side,
          baseInitiative:
            incomingInput?.baseInitiative ??
            calculateDerivedStats(
              incomingCandidate,
              incomingSpecies,
              activeDefenseMode,
              undefined,
              {
                weather: activeWeather,
                terrain: activeBattlefield.terrain,
                tailwindActive:
                  side === 'attacker'
                    ? (activeBattlefield.attackerTailwindRounds ?? 0) > 0
                    : (activeBattlefield.defenderTailwindRounds ?? 0) > 0,
              },
            ).baseInitiative,
        };
        const switchRes = replaceCombatantOnSwitch(
          activeTurnTracker,
          outgoingRefId,
          replacement,
          {
            isPivot: Boolean(options?.isPivot),
            trickRoomActive,
          },
        );
        nextTurnTracker = switchRes.tracker;
        const updatedEntry = switchRes.tracker.entries.find(
          (e) => e.refId === nextId,
        );
        if (updatedEntry) {
          trackerActionNumber = getNextActionNumberForEntry(updatedEntry);
        }
        if (
          !options?.isPivot &&
          (switchRes.overSwitchLimit ||
            (updatedEntry && isOverRoundSwitchLimit(updatedEntry)))
        ) {
          const warnText = `⚠️ Cambio #${switchRes.switchesUsedThisRound} nel Round per ${incomingCandidate.nickname} (oltre i ${FREE_SWITCHES_PER_ROUND} cambi gratuiti per Round — nota non bloccante).`;
          pendingSwitchLimitWarning = warnText;
          switchLogEntries.push(buildCombatLogEntry('info', warnText, '-swwarn'));
        } else {
          pendingSwitchLimitWarning = null;
        }
      }

      if (options?.isPivot) {
        switchLogEntries.push(
          buildCombatLogEntry(
            'info',
            `🔄 Cambio Pivot (${options.pivotMoveNameIt ?? 'Pivot'}): entra ${
              incomingCandidate?.nickname ?? 'nuovo Pokémon'
            } mantenendo Iniziativa e Azioni${
              options.passesStatBoosts ? ' (Modificatori trasferiti!)' : ''
            }.`,
            '-pivot',
          ),
        );
      }

      let incomingForEntry = incomingCandidate;
      let updatedIncomingPokemon: PokemonInstance | undefined;
      let incomingDexModifierDelta: number | undefined;
      if (incomingCandidate && nextId && incomingSpecies && isActuallyChanging) {
        const sideHazards =
          side === 'attacker'
            ? activeBattlefield.attackerHazards
            : activeBattlefield.defenderHazards;
        const liveSwitchOpponents =
          side === 'attacker'
            ? defender
              ? [defender]
              : []
            : attacker
              ? [attacker]
              : [];
        const { triggered: liveHazTriggered, result: hazRes } =
          resolveArenaSwitchInHazards({
            pokemon: incomingCandidate,
            species: incomingSpecies,
            sideHazards,
            typeChart: data.typeChart,
            defenseMode: activeDefenseMode,
            terrain: activeBattlefield.terrain,
            envChallenge: activeBattlefield.envChallenge,
            itemsMap: data.itemsMap,
            fieldContext:
              liveSwitchOpponents.length > 0
                ? { opponents: liveSwitchOpponents }
                : undefined,
            masterOverride: Boolean(
              options?.masterOverride ||
                activeBattlefield.allowFreeTransformations,
            ),
          });
        if (liveHazTriggered) {
          const berryCheck = applyHeldBerryCheck(
            hazRes.updatedPokemon,
            incomingSpecies,
          );
          incomingForEntry = berryCheck.pokemon;
          updatedIncomingPokemon = berryCheck.pokemon;
          if (hazRes.dexModifierDelta < 0) {
            incomingDexModifierDelta = -1;
          }
          const hazEvents = [
            ...hazRes.events,
            ...(berryCheck.logText ? [berryCheck.logText] : []),
          ];
          if (hazEvents.length > 0) {
            switchLogEntries.push(
              buildCombatLogEntry('status', hazEvents.join(' • '), '-haz'),
            );
          }
        }
      }

      const switchCommitRes = await commitRoomCombatantSwitch({
        side,
        nextRefId: nextId,
        outgoingRefId,
        ...(options?.isPivot ? { isPivot: true } : {}),
        ...(options?.passesStatBoosts ? { passesStatBoosts: true } : {}),
        ...(options?.savedActionNumber !== undefined
          ? { savedActionNumber: options.savedActionNumber }
          : {}),
        ...(options?.savedModifiers
          ? { savedModifiers: options.savedModifiers }
          : {}),
        ...(options?.savedInit !== undefined
          ? { savedInit: options.savedInit }
          : {}),
        ...(updatedOutgoingPokemon ? { updatedOutgoingPokemon } : {}),
        ...(updatedIncomingPokemon ? { updatedIncomingPokemon } : {}),
        ...(sidesBattlefieldPatch
          ? { battlefieldPatch: sidesBattlefieldPatch }
          : {}),
        ...(nextTurnTracker ? { nextTurnTracker } : {}),
        ...(trackerActionNumber !== undefined
          ? { nextActionNumber: trackerActionNumber }
          : {}),
        ...(incomingDexModifierDelta !== undefined
          ? { incomingDexModifierDelta }
          : {}),
        clearPendingReaction: isActuallyChanging,
        ...(switchLogEntries.length > 0 ? { logEntries: switchLogEntries } : {}),
      });
      if (!switchCommitRes) {
        return;
      }

      if (pendingSwitchLimitWarning !== undefined) {
        setSwitchLimitWarning(pendingSwitchLimitWarning);
      }
      setPostMoveAppliedForRoll(false);
      setHitResolved(false);
      setWillSpentForRoll(false);
      setOverrideOutOfRange(false);
      if (options?.isPivot) {
        setPendingPivotSwitch(null);
      }

      if (
        incomingForEntry &&
        incomingForEntry.currentHp > 0 &&
        nextId &&
        isActuallyChanging
      ) {
        const oppPkmn = side === 'attacker' ? defender : attacker;
        const oppRefId = side === 'attacker' ? defenderRefId : attackerRefId;
        const oppDerived =
          side === 'attacker' ? defenderDerived : attackerDerived;
        const oppEffectiveAb = oppPkmn ? getEffectiveAbilityId(oppPkmn) : '';
        enqueueDetectedEntryAbilities([
          {
            refId: nextId,
            pokemon: incomingForEntry,
            side,
            opponentAbilityIds: oppEffectiveAb ? [oppEffectiveAb] : undefined,
            opponentRefId: oppRefId ?? undefined,
            opponentPokemon: oppPkmn,
            opponentDerived: oppDerived,
          },
        ]);
      }
      return;
    }

    const outgoingSpecies = outgoing
      ? data.speciesMap[outgoing.speciesId]
      : undefined;
    const offlineTransformReconcile =
      !isLive && isActuallyChanging && outgoingRefId
        ? reconcileTransformationsOnSwitch({
            transformsByRefId: activeBattlefield.transformsByRefId,
            outgoingRefId,
            outgoingTransform:
              side === 'attacker'
                ? activeBattlefield.attackerTransform
                : activeBattlefield.defenderTransform,
            outgoingPokemon: outgoing ?? undefined,
            outgoingSpecies,
            defenseMode: activeDefenseMode,
            incomingRefId: nextId,
          })
        : null;

    // Reset Choice lock, 2-turn state, and volatile badges on the outgoing Pokémon
    // On normal switches (non-Staffetta), also clear Transform, Substitute, and Perish Song
    if (outgoing && outgoingRefId && isActuallyChanging) {
      const needsReset =
        outgoing.choiceLockedMoveId ||
        outgoing.flinched ||
        outgoing.flinchedThisRound ||
        (outgoing.trappedRounds ?? 0) > 0 ||
        outgoing.chargingMove ||
        outgoing.outOfRange ||
        typeof outgoing.dynamaxExtraHp === 'number' ||
        Boolean(offlineTransformReconcile?.endedMaxKind) ||
        (!isBatonPassSwitch &&
          (outgoing.transformedState ||
            (outgoing.substituteHp ?? 0) > 0 ||
            (outgoing.perishSongRounds ?? 0) > 0));
      if (needsReset) {
        mutateCombatantPokemon(outgoingRefId, (p) => {
          const hpReconciled =
            reconcileTransformationsOnSwitch({
              transformsByRefId: activeBattlefield.transformsByRefId,
              outgoingRefId,
              outgoingTransform:
                side === 'attacker'
                  ? activeBattlefield.attackerTransform
                  : activeBattlefield.defenderTransform,
              outgoingPokemon: p,
              outgoingSpecies: data.speciesMap[p.speciesId],
              defenseMode: activeDefenseMode,
              incomingRefId: nextId,
            }).updatedOutgoingPokemon ?? p;
          const base = isBatonPassSwitch
            ? (() => {
                const copy: PokemonInstance = { ...hpReconciled };
                delete copy.dynamaxExtraHp;
                return copy;
              })()
            : clearSwitchResetVolatiles(hpReconciled);
          return {
            ...base,
            choiceLockedMoveId: null,
            flinched: false,
            flinchedThisRound: false,
            trappedRounds: 0,
            chargingMove: null,
            outOfRange: null,
          };
        });
      }
    }

    let sidesAppliedAtomically = false;

    if (isBatonPassSwitch && outgoing && incomingCandidate && nextId) {
      const batonArgs = {
        side,
        outgoingPokemonId: options?.outgoingPokemonId ?? outgoing.instanceId,
        incomingPokemonId: incomingCandidate.instanceId,
        incomingRefId: nextId,
        batonPassPayload: options?.batonPassPayload,
      };
      if (isLive) {
        await applyRoomBatonPassSwitch(batonArgs);
      } else {
        applyLocalBatonPassSwitch(batonArgs);
        patchLiveBattle({
          accuracyResult: null,
          reactionResult: null,
          damageResult: null,
          captureResult: null,
        });
      }
    } else if (isLive) {
      const canCombineBattlefield =
        roomRole === 'master' && Boolean(sidesBattlefieldPatch);
      if (side === 'attacker') {
        await setRoomAttacker(
          nextId,
          canCombineBattlefield ? sidesBattlefieldPatch : undefined,
        );
      } else {
        await setRoomDefender(
          nextId,
          canCombineBattlefield ? sidesBattlefieldPatch : undefined,
        );
      }
      if (canCombineBattlefield) {
        sidesAppliedAtomically = true;
      }
    } else {
      if (side === 'attacker') setArenaAttacker(nextId);
      else setArenaDefender(nextId);
      patchLiveBattle({
        accuracyResult: null,
        reactionResult: null,
        damageResult: null,
        captureResult: null,
      });
    }

    // P5A-C07: Keep allySideIds / foeSideIds and offline transforms in sync when not already applied atomically
    if (isLive) {
      if (sidesChanged && !sidesAppliedAtomically) {
        await updateRoomBattlefield({
          allySideIds: nextAllyIds,
          foeSideIds: nextFoeIds,
        });
      }
    } else {
      const offlineBfPatch: Partial<BattlefieldState> = {};
      if (sidesChanged && !sidesAppliedAtomically) {
        offlineBfPatch.allySideIds = nextAllyIds;
        offlineBfPatch.foeSideIds = nextFoeIds;
      }
      if (offlineTransformReconcile) {
        const transformKey =
          side === 'attacker' ? 'attackerTransform' : 'defenderTransform';
        offlineBfPatch.transformsByRefId =
          offlineTransformReconcile.transformsByRefId;
        offlineBfPatch[transformKey] =
          offlineTransformReconcile.incomingTransform ?? undefined;
        if (offlineTransformReconcile.eventIt) {
          logCombatEvent('info', offlineTransformReconcile.eventIt);
        }
      }
      if (Object.keys(offlineBfPatch).length > 0) {
        updateArenaBattlefield(offlineBfPatch);
      }
    }
    setPostMoveAppliedForRoll(false);
    setHitResolved(false);
    setWillSpentForRoll(false);
    setOverrideOutOfRange(false);

    const incoming = resolveCombatantByRef(nextId);
    const incomingSpecies = incoming
      ? data.speciesMap[incoming.speciesId]
      : undefined;

    // Update Turn Tracker on switch (Pivot vs Standard)
    if (
      isActuallyChanging &&
      activeTurnTracker.active &&
      outgoingRefId &&
      nextId &&
      incoming &&
      incomingSpecies &&
      activeTurnTracker.entries.some((e) => e.refId === outgoingRefId)
    ) {
      const incomingInput = buildTurnCombatantInput(nextId);
      const replacement: TurnTrackerSwitchInput = {
        refId: nextId,
        ownerId: incomingInput?.ownerId,
        displayName: incoming.nickname,
        side: incomingInput?.side,
        baseInitiative:
          incomingInput?.baseInitiative ??
          calculateDerivedStats(incoming, incomingSpecies, activeDefenseMode, undefined, {
            weather: activeWeather,
            terrain: activeBattlefield.terrain,
            tailwindActive:
              side === 'attacker'
                ? (activeBattlefield.attackerTailwindRounds ?? 0) > 0
                : (activeBattlefield.defenderTailwindRounds ?? 0) > 0,
          }).baseInitiative,
      };
      const switchRes = replaceCombatantOnSwitch(
        activeTurnTracker,
        outgoingRefId,
        replacement,
        {
          isPivot: Boolean(options?.isPivot),
          trickRoomActive,
        },
      );
      const updatedEntry = switchRes.tracker.entries.find(
        (e) => e.refId === nextId,
      );
      syncTurnTrackerUpdate({
        tracker: switchRes.tracker,
        ...(side === 'attacker' && updatedEntry
          ? { attackerActionNumber: getNextActionNumberForEntry(updatedEntry) }
          : {}),
        ...(side === 'defender' && updatedEntry
          ? { defenderActionNumber: getNextActionNumberForEntry(updatedEntry) }
          : {}),
      });
      if (!options?.isPivot && (switchRes.overSwitchLimit || (updatedEntry && isOverRoundSwitchLimit(updatedEntry)))) {
        const warnText = `⚠️ Cambio #${switchRes.switchesUsedThisRound} nel Round per ${incoming.nickname} (oltre i ${FREE_SWITCHES_PER_ROUND} cambi gratuiti per Round — nota non bloccante).`;
        setSwitchLimitWarning(warnText);
        logCombatEvent('info', warnText);
      } else {
        setSwitchLimitWarning(null);
      }
    }

    if (options?.isPivot) {
      // Preserve Initiative and Actions on Pivot Switch
      if (options.savedActionNumber && options.savedActionNumber > 1) {
        if (isLive) {
          void setRoomActionNumber(side, options.savedActionNumber);
        } else {
          setArenaActionNumber(side, options.savedActionNumber);
        }
      }
      if (side === 'attacker' && options.savedInit) {
        patchLiveBattle({ attackerInit: options.savedInit });
      } else if (side === 'defender' && options.savedInit) {
        patchLiveBattle({ defenderInit: options.savedInit });
      }
      if (!isBatonPassSwitch && options.passesStatBoosts && options.savedModifiers) {
        for (const [statKey, val] of Object.entries(options.savedModifiers)) {
          if (typeof val === 'number' && val !== 0) {
            const key = statKey as keyof StatModifiers;
            if (isLive) {
              void setRoomModifier(side, key, val);
            } else {
              setArenaModifier(side, key, val);
            }
          }
        }
      }
      setPendingPivotSwitch(null);
      if (!isBatonPassSwitch) {
        logCombatEvent(
          'info',
          `🔄 Cambio Pivot (${options.pivotMoveNameIt ?? 'Pivot'}): entra ${
            incoming?.nickname ?? 'nuovo Pokémon'
          } mantenendo Iniziativa e Azioni${
            options.passesStatBoosts ? ' (Modificatori trasferiti!)' : ''
          }.`,
        );
      }
    }

    // Apply entry hazards on the target side for the incoming Pokémon
    let incomingForEntry = incoming;
    if (incoming && nextId && incomingSpecies && isActuallyChanging) {
      const sideHazards =
        side === 'attacker'
          ? activeBattlefield.attackerHazards
          : activeBattlefield.defenderHazards;
      const offlineSwitchOpponents =
        side === 'attacker'
          ? defender
            ? [defender]
            : []
          : attacker
            ? [attacker]
            : [];
      const { triggered: offlineHazTriggered, result: hazRes } =
        resolveArenaSwitchInHazards({
          pokemon: incoming,
          species: incomingSpecies,
          sideHazards,
          typeChart: data.typeChart,
          defenseMode: activeDefenseMode,
          terrain: activeBattlefield.terrain,
          envChallenge: activeBattlefield.envChallenge,
          itemsMap: data.itemsMap,
          fieldContext:
            offlineSwitchOpponents.length > 0
              ? { opponents: offlineSwitchOpponents }
              : undefined,
          masterOverride: Boolean(
            options?.masterOverride ||
              activeBattlefield.allowFreeTransformations,
          ),
        });
      if (offlineHazTriggered) {
        const berryCheck = applyHeldBerryCheck(
          hazRes.updatedPokemon,
          incomingSpecies,
        );
        incomingForEntry = berryCheck.pokemon;
        replaceCombatantPokemon(nextId, berryCheck.pokemon);
        if (hazRes.dexModifierDelta < 0) {
          if (isLive) {
            void applyRoomMoveStatChange(side, 'dexterity', -1);
          } else {
            applyArenaMoveStatChange(side, 'dexterity', -1);
          }
        }
        const hazEvents = [
          ...hazRes.events,
          ...(berryCheck.logText ? [berryCheck.logText] : []),
        ];
        if (hazEvents.length > 0) {
          logCombatEvent('status', hazEvents.join(' • '));
        }
      }
    }

    if (incomingForEntry && incomingForEntry.currentHp > 0 && nextId && isActuallyChanging) {
      const oppPkmn = side === 'attacker' ? defender : attacker;
      const oppRefId = side === 'attacker' ? defenderRefId : attackerRefId;
      const oppDerived = side === 'attacker' ? defenderDerived : attackerDerived;
      const oppEffectiveAb = oppPkmn ? getEffectiveAbilityId(oppPkmn) : '';
      enqueueDetectedEntryAbilities([
        {
          refId: nextId,
          pokemon: incomingForEntry,
          side,
          opponentAbilityIds: oppEffectiveAb ? [oppEffectiveAb] : undefined,
          opponentRefId: oppRefId ?? undefined,
          opponentPokemon: oppPkmn,
          opponentDerived: oppDerived,
        },
      ]);
    }
  };

  const emergencyPivotCandidates = useMemo<
    Array<{ refId: string; pokemon: PokemonInstance }>
  >(() => {
    if (!enableMasterPreviews || !pendingEmergencyPivot) return [];
    const { fromRefId, pokemonId } = pendingEmergencyPivot;
    const npc = findNpcTrainerForPokemon(
      activeNpcRoster,
      pokemonId,
      activeArena.activeNpcTrainerId,
    );
    if (npc) {
      return getAliveNpcTeamPokemon(npc)
        .filter((p) => p.instanceId !== pokemonId)
        .map((p) => ({
          refId: isLive ? makeCombatantRef('wild', p.instanceId) : p.instanceId,
          pokemon: p,
        }));
    }
    if (isLive) {
      const rc = resolveRoomCombatant(roomCombatants, fromRefId);
      if (rc) {
        return roomCombatants
          .filter(
            (c) =>
              c.ownerId === rc.ownerId &&
              c.refId !== fromRefId &&
              c.pokemon.currentHp > 0,
          )
          .map((c) => ({ refId: c.refId, pokemon: c.pokemon }));
      }
      return [];
    }
    if (team.some((p) => p.instanceId === pokemonId)) {
      return team
        .filter((p) => p.instanceId !== pokemonId && p.currentHp > 0)
        .map((p) => ({ refId: p.instanceId, pokemon: p }));
    }
    return wildRoster
      .filter((p) => p.instanceId !== pokemonId && p.currentHp > 0)
      .map((p) => ({ refId: p.instanceId, pokemon: p }));
  }, [
    enableMasterPreviews,
    pendingEmergencyPivot,
    activeNpcRoster,
    activeArena.activeNpcTrainerId,
    isLive,
    roomCombatants,
    team,
    wildRoster,
  ]);

  const handleCompleteEmergencyPivot = (nextRefId: string) => {
    if (!pendingEmergencyPivot) return;
    const pivotInfo = pendingEmergencyPivot;
    setPendingEmergencyPivot(null);
    const resolved = resolveCombatantByRef(nextRefId);
    if (resolved) {
      handleSwitchCombatant(pivotInfo.side, nextRefId, {
        isPivot: true,
        passesStatBoosts: false,
        savedActionNumber: pivotInfo.savedActionNumber,
        savedInit: pivotInfo.savedInit,
        pivotMoveNameIt: "Uscita d'Emergenza",
      });
      return;
    }
    const npc = findNpcTrainerForPokemon(
      activeNpcRoster,
      pivotInfo.pokemonId,
      activeArena.activeNpcTrainerId,
    );
    const nextMember = npc?.team.find(
      (p) =>
        p.instanceId === nextRefId ||
        makeCombatantRef('wild', p.instanceId) === nextRefId,
    );
    if (npc && nextMember) {
      void handleDeployNpcReplacement(
        npc,
        nextMember,
        pivotInfo.side,
        pivotInfo.fromRefId,
      );
    }
  };


  const handleReaction = (
    kind: 'evasion' | 'clash',
    options?: { masterOverride?: boolean },
  ): ReactionResult | null => {
    if (
      !attacker ||
      !attackerSpecies ||
      !defender ||
      !defenderSpecies ||
      !selectedMove ||
      !effectiveAccuracyResult
    ) {
      return null;
    }
    const matchingPendingZMove = Boolean(
      activePendingReactions.find(
        (p) => p.status === 'pending' && p.defenderRefId === defenderRefId,
      )?.isZMove ?? activePendingReactions[0]?.isZMove,
    );
    // Corebook v3.0 ITA [p. 58, 74]: Schivata e Contrasto sono esenti dalla tabella difficoltà Azioni Multiple
    const reaction = resolveReaction(
      kind,
      defender,
      defenderSpecies,
      attackerSpecies,
      effectiveAccuracyResult.netSuccesses,
      selectedMove,
      activeDefenseMode,
      data.typeChart,
      {
        ...buildReactionOptions({
          attacker,
          battlefield: activeBattlefield,
          weather: activeWeather,
          targetDefenderRefId: defenderRefId,
          targetAttackerRefId: attackerRefId,
          attackerRefId,
          defenderRefId,
          allySideIds: battleSides.allySideIds,
          foeSideIds: battleSides.foeSideIds,
          clashMove: kind === 'clash' ? clashMove : undefined,
          defenderModifiers: activeArena.defenderModifiers,
          ignoredPainSuccesses: defenderIgnoredPain,
          isZMove: matchingPendingZMove,
          itemsMap: data.itemsMap,
          masterOverride: options?.masterOverride,
        }),
        activePokemon: activeBattlefieldPokemon,
      },
    );
    patchLiveBattle({ reactionResult: reaction });
    const actionLabel =
      effectiveDefenderActionNumber > 1
        ? ` [Azione ${effectiveDefenderActionNumber}]`
        : '';
    logCombatEvent(
      'reaction',
      `${defender.nickname}${actionLabel}: ${reaction.summaryText}`,
    );
    if (reaction.allowed) {
      incrementCombatantActions(defenderRefId, 'defender', 1);
      resolveActivePendingReaction({
        status: 'resolved',
        choice: kind === 'evasion' ? 'dodge' : 'clash',
        summary: reaction.summaryText,
      });
    }
    return reaction;
  };

  const handleUseDefenderReactionMove = (
    rm: MoveData,
    options?: { masterOverride?: boolean },
  ): string | null => {
    if (!defender || !defenderRefId) return null;
    const attackerEffectiveTypes: PokemonType[] =
      activeBattlefield.attackerTransform?.kind === 'terastallize' &&
      activeBattlefield.attackerTransform.teraType
        ? [activeBattlefield.attackerTransform.teraType]
        : attacker?.transformedState?.copiedTypes?.length
          ? attacker.transformedState.copiedTypes
          : (attackerSpecies?.types ?? []);
    const priorityCheck = canUseMoveAsPriorityReaction(
      { ...defender, maxHp: defenderDerived?.maxHp },
      rm,
      attackerEffectiveTypes,
    );
    if (defenderSpecies) {
      const psychicBlock = checkPsychicTerrainMoveBlock(
        activeBattlefield.terrain,
        defender,
        defenderSpecies,
        rm,
        {
          activeTransform: activeBattlefield.defenderTransform,
          itemsMap: data.itemsMap,
          fieldContext: attacker ? { opponents: [attacker] } : undefined,
          isReactionMove: (rm.reaction ?? 0) > 0 || priorityCheck.canReact,
          isDelayedReactionMove: (rm.lateReaction ?? 0) > 0,
          masterOverride: Boolean(
            options?.masterOverride ||
              activeBattlefield.allowFreeTransformations,
          ),
        },
      );
      if (psychicBlock.blocked) {
        const warnText = `⚠️ ${
          psychicBlock.blockedReason ??
          `Campo Psichico: ${defender.nickname} non può usare ${rm.nameIt} (usa Override Master per aggirare).`
        }`;
        logCombatEvent('reaction', warnText);
        return warnText;
      }
    }
    const reactionLabel = rm.reaction
      ? `Reazione ${rm.reaction}`
      : rm.lateReaction
        ? `Reazione Tardiva ${rm.lateReaction}`
        : priorityCheck.abilityId === 'burla'
          ? 'Reazione 1 [Burla]'
          : priorityCheck.abilityId === 'aliraffica'
            ? 'Reazione 1 [Aliraffica]'
            : 'Reazione';
    const immuneNote = priorityCheck.targetImmune
      ? ' — ⚠️ Bersaglio Buio immune'
      : '';
    const requiredSuccesses = Math.min(
      SOFT_MAX_ACTIONS_PER_ROUND,
      Math.max(1, effectiveDefenderActionNumber),
    );
    const actionNote =
      requiredSuccesses > 1
        ? ` [Azione ${effectiveDefenderActionNumber}, diff. ${requiredSuccesses} successi]`
        : '';
    const negatesAdditionalEffects = doesShieldMoveNegateAdditionalEffects(
      rm,
      selectedMove,
    );
    const additionalEffectsNote = negatesAdditionalEffects
      ? ' • Nota: nega gli effetti aggiuntivi della mossa (Corebook v3.0).'
      : '';

    if (rm.isShield && defenderSpecies) {
      const shieldRes = resolveShieldReaction({
        defender,
        defenderSpecies,
        shieldMove: rm,
        incomingMove: selectedMove ?? undefined,
        attacker: attacker ?? undefined,
        actionNumber: effectiveDefenderActionNumber,
        defenseMode: activeDefenseMode,
        defenderModifiers: activeArena.defenderModifiers,
        ignoredPainSuccesses: defenderIgnoredPain,
        weather: activeWeather,
        terrain: activeBattlefield.terrain,
        envChallenge: activeBattlefield.envChallenge,
        defenderTransform: activeBattlefield.defenderTransform,
        attackerTransform: activeBattlefield.attackerTransform,
        masterOverride: options?.masterOverride,
      });
      if (!shieldRes.allowed) {
        const warnText = shieldRes.softWarningIt ?? shieldRes.summaryText;
        logCombatEvent('reaction', warnText);
        return warnText;
      }
      replaceCombatantPokemon(defenderRefId, shieldRes.updatedDefender);
      if (shieldRes.succeeded && shieldRes.damageReduction > 0) {
        patchLiveBattle({ shieldActive: true });
      }
      const negatesSummarySuffix = shieldRes.negatesAdditionalEffects
        ? ` • ${SHIELD_NEGATES_EFFECTS_SUMMARY_MARKER}`
        : '';
      const text = `${shieldRes.summaryText} (${reactionLabel})${actionNote}${immuneNote}${
        shieldRes.negatesAdditionalEffects ? additionalEffectsNote : ''
      }`;
      logCombatEvent('reaction', text);
      incrementCombatantActions(defenderRefId, 'defender', 1);
      resolveActivePendingReaction({
        status: 'resolved',
        choice: 'shield',
        summary: shieldRes.succeeded
          ? shieldRes.damageReduction > 0
            ? `${rm.nameIt} (−${shieldRes.damageReduction} danni)${negatesSummarySuffix}`
            : `${rm.nameIt} (${SHIELD_NEGATES_EFFECTS_SUMMARY_MARKER})`
          : `${rm.nameIt} fallito`,
      });
      return text;
    }

    if (defender.flinched && !options?.masterOverride) {
      const warnText = `⚠️ ${defender.nickname} sta tentennando e non può usare ${rm.nameIt} (Mossa di Reazione bloccata da Tentennamento [p. 89, p. 91]; Override Master disponibile).`;
      logCombatEvent('reaction', warnText);
      return warnText;
    }

    const willNotes: string[] = [];
    let accNote = '';
    if (rm.costsWillPoint && defenderSpecies) {
      const acc = rollAccuracy({
        attacker: defender,
        attackerSpecies: defenderSpecies,
        move: rm,
        defender: attacker ?? undefined,
        actionNumber: effectiveDefenderActionNumber,
        defenseMode: activeDefenseMode,
        attackerModifiers: activeArena.defenderModifiers,
        ignoredPainSuccesses: defenderIgnoredPain,
        weather: activeWeather,
        terrain: activeBattlefield.terrain,
        envChallenge: activeBattlefield.envChallenge,
        attackerTransform: activeBattlefield.defenderTransform,
        defenderTransform: activeBattlefield.attackerTransform,
        masterOverride: options?.masterOverride,
      });
      accNote = ` [${acc.summaryText}]`;
      const willRes = resolveWillPointOnAccuracy({
        pokemon: defender,
        move: rm,
        accuracySucceeded: acc.hit,
        masterOverride: options?.masterOverride,
      });
      if (willRes.spent) {
        replaceCombatantPokemon(defenderRefId, willRes.updatedPokemon);
      }
      if (willRes.noteIt) willNotes.push(willRes.noteIt);
    } else if (rm.costsWillPoint) {
      const willRes = resolveWillPointOnAccuracy({
        pokemon: defender,
        move: rm,
        accuracySucceeded: true,
        masterOverride: options?.masterOverride,
      });
      if (willRes.spent) {
        replaceCombatantPokemon(defenderRefId, willRes.updatedPokemon);
      }
      if (willRes.noteIt) willNotes.push(willRes.noteIt);
    }
    if (rm.isShield) {
      patchLiveBattle({ shieldActive: true });
    }
    const text = `${defender.nickname} usa Reazione ${rm.nameIt} (${reactionLabel})${actionNote}${accNote}${
      rm.isShield ? ` — Scudo −${rm.shieldReduction ?? 3} danni attivo!` : ''
    }${immuneNote}${willNotes.length > 0 ? ` • ${willNotes.join(' • ')}` : ''}.${additionalEffectsNote}`;
    logCombatEvent('reaction', text);
    incrementCombatantActions(defenderRefId, 'defender', 1);
    resolveActivePendingReaction({
      status: 'resolved',
      choice: 'reaction_move',
      summary: rm.nameIt,
    });
    return text;
  };

  const handleApplyClashDamage = () => {
    if (clashAppliedRef.current) return;
    if (
      !attacker ||
      !attackerRefId ||
      !attackerSpecies ||
      !defender ||
      !defenderRefId ||
      !defenderSpecies ||
      !effectiveReactionResult ||
      attackerRefId === defenderRefId
    )
      return;
    if (
      !effectiveReactionResult.succeeded ||
      effectiveReactionResult.reactionType !== 'clash'
    )
      return;
    clashAppliedRef.current = true;
    setClashDamageApplied(true);
    const defenderBypassSubstitute = selectedMove
      ? doesMoveBypassSubstitute(
          selectedMove,
          attacker,
          getEffectiveAbilityId(attacker),
        )
      : false;
    const attackerBypassSubstitute = clashMove
      ? doesMoveBypassSubstitute(
          clashMove,
          defender,
          getEffectiveAbilityId(defender),
        )
      : false;
    const dRes = applyDamageToPokemon(
      defender,
      defenderSpecies,
      effectiveReactionResult.clashDamageToDefender,
      activeDefenseMode,
      buildDamageApplicationOptions({
        attacker,
        move: selectedMove,
        bypassSubstitute: defenderBypassSubstitute,
        itemsMap: data.itemsMap,
      }),
    );
    const aRes = applyDamageToPokemon(
      attacker,
      attackerSpecies,
      effectiveReactionResult.clashDamageToAttacker,
      activeDefenseMode,
      buildDamageApplicationOptions({
        attacker: defender,
        move: clashMove,
        bypassSubstitute: attackerBypassSubstitute,
        itemsMap: data.itemsMap,
      }),
    );
    let nextDefender = dRes.updatedPokemon;
    let nextAttacker = aRes.updatedPokemon;
    const contactLogs: string[] = [];
    if (dRes.actualDamage > 0 && selectedMove) {
      const defContact = resolveClashContactEffects({
        move: selectedMove,
        attacker: nextAttacker,
        attackerSpecies,
        defender: nextDefender,
        defenderSpecies,
        actualDamage: dRes.actualDamage,
      });
      nextAttacker = defContact.updatedAttacker;
      nextDefender = defContact.updatedDefender;
      contactLogs.push(...defContact.logs);
    }
    if (aRes.actualDamage > 0 && clashMove) {
      const atkContact = resolveClashContactEffects({
        move: clashMove,
        attacker: nextDefender,
        attackerSpecies: defenderSpecies,
        defender: nextAttacker,
        defenderSpecies: attackerSpecies,
        actualDamage: aRes.actualDamage,
      });
      nextDefender = atkContact.updatedAttacker;
      nextAttacker = atkContact.updatedDefender;
      contactLogs.push(...atkContact.logs);
    }
    const dBerry = applyHeldBerryCheck(nextDefender, defenderSpecies);
    const aBerry = applyHeldBerryCheck(nextAttacker, attackerSpecies);
    replaceCombatantPokemon(defenderRefId, dBerry.pokemon);
    replaceCombatantPokemon(attackerRefId, aBerry.pokemon);
    const clashNotes = [
      dRes.survivalNoteIt,
      aRes.survivalNoteIt,
      ...contactLogs,
      dBerry.logText,
      aBerry.logText,
    ].filter(Boolean);
    logCombatEvent(
      'damage',
      `Contrasto applicato: ${defender.nickname} −${dRes.actualDamage} PS, ${attacker.nickname} −${aRes.actualDamage} PS.${
        clashNotes.length > 0 ? ` • ${clashNotes.join(' • ')}` : ''
      }`,
    );
  };


  return {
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
  };
}
