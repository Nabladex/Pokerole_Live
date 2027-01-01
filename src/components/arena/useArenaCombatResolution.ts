import { useRef } from 'react';
import {
  STATUS_LABELS_IT,
  activateZMove,
  applyDamageToPokemon,
  applyNonStackingStatChange,
  applyPerishSongToCombatant,
  applyTerrainActivationToCombatants,
  applyTransformToPokemon,
  applyVolatileBadges,
  checkMaxMoveRoundLimit,
  checkOutOfRangeIntangibility,
  checkPsychicTerrainMoveBlock,
  clearFlinchAfterAction,
  createEmptyTransformation,
  createSubstituteForPokemon,
  detectTwoTurnMove,
  doesMoveBypassSubstitute,
  evaluateTwoTurnMoveStart,
  extractBatonPassPayload,
  getDefenderShieldReduction,
  getDynamaxMoveNameIt,
  getEffectiveAbilityId,
  getEffectiveTypesWithEnvironment,
  getNextActionNumberForEntry,
  isMaxTransformation,
  markMaxMoveUsedThisRound,
  markTeraFirstMoveUsed,
  recordCombatantAction,
  resolveFreezeIceBlockDamage,
  resolveMoveRecoilDamage,
  resolvePostMoveEffects,
  resolveShatteredWorldRandomTarget,
  rollAccuracy,
  rollDamage,
  shouldConsumeTeraFirstMove,
  type DamageRollResult,
  type FreezeIceBlockDamageResult,
  type PostMoveEffectsResult,
} from '../../engine';
import {
  buildTurn2ReleaseAccuracyResult,
  checkDisabledMoveRestriction,
  doesReactionSummaryNegateAdditionalEffects,
  resolveCrescitaStatDelta,
  resolveTwoTurnTurn1Accuracy,
  resolveWillPointOnAccuracy,
} from '../../engine/arenaActionRules';
import { checkPowderMoveImmunity } from '../../engine/abilities';
import { normalizeChanceStatChanges } from '../../engine/combatEffects';
import {
  applyDestinyKnotReflectionToAttacker,
  resolvePostHitHeldItemPipeline,
  resolvePreMoveStancePipeline,
} from '../../engine/combatItemStancePipeline';
import {
  getHeldItemBattleMetadata,
  isHeldItemActive,
} from '../../engine/heldItems';
import { resolveMoveWeatherAccuracy } from '../../engine/moveFormulas';
import { resolveMoveTargetsForBattle } from '../../engine/multiBattle';
import { getEffectiveWeatherForPokemon } from '../../engine/weather';
import {
  createPendingReactionBatch,
  createPendingReactionPrompt,
  formatPendingReactionPromptLog,
} from '../../services/roomHelpers';
import {
  type ArenaState,
  type ActiveTransformation,
  type BattlefieldState,
  type DetailedStatModifiers,
  type MoveData,
  type PokemonInstance,
  type StatModifiers,
  type Trainer,
} from '../../types';
import {
  applyMoveHealing,
  applyPainSplitNeutralDamage,
  applyPostMoveHealing,
  applyStatusEffect,
  buildBattleContext,
  resolveEffectiveMoveTypeWithContext,
} from './battleContextHelpers';
import {
  MODIFIER_LABELS_IT,
  buildAccuracyInput,
  buildCombatantTransformPatch,
  buildDamageApplicationOptions,
} from './helpers';
import {
  collectActiveBattlefieldPokemon,
  replaceCombatantPokemonByMode,
  type ArenaDerivedState,
} from './useArenaDerivedState';
import type { useArenaTurnTracker } from './useArenaTurnTracker';
import {
  useArenaOneTapHitResolution,
  type DisabledMoveOverrideAuthorization,
} from './useArenaOneTapHitResolution';

export interface UseArenaCombatResolutionParams {
  derived: ArenaDerivedState;
  incrementCombatantActions: ReturnType<typeof useArenaTurnTracker>['incrementCombatantActions'];
}

export function useArenaCombatResolution({
  derived,
  incrementCombatantActions,
}: UseArenaCombatResolutionParams) {
  const {
    data,
    trainer,
    updateTrainer,
    roomPlayerId,
    masterBattleOptions,
    setArenaModifier,
    applyArenaMoveStatChange,
    resetArenaModifiers,
    updateArenaBattlefield,
    setArenaPendingReaction,
    setArenaPendingReactions,
    appendCombatLog,
    setRoomModifiersBatch,
    applyRoomMoveStatChange,
    resetRoomModifiers,
    setRoomPendingReaction,
    setRoomPendingReactions,
    updateRoomBattlefield,
    isLive,
    activeDefenseMode,
    activeWeather,
    activeSceneClock,
    activeArena,
    activeBattlefield,
    patchBattlefield,
    defenderCombatant,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    activeTurnTracker,
    isTrackerAutoCounting,
    attackerTurnEntry,
    effectiveAttackerActionNumber,
    postMoveAppliedForRoll,
    setPostMoveAppliedForRoll,
    setHitResolved,
    willSpentForRoll,
    setWillSpentForRoll,
    skipTwoTurnCharge,
    overrideOutOfRange,
    setPendingPivotSwitch,
    useZMoveNext,
    setUseZMoveNext,
    effectiveHoldBackHalf,
    effectiveUseSheerForce,
    effectiveShieldActive,
    effectiveExtraDice,
    effectiveAttackerInit,
    effectiveAccuracyResult,
    effectiveReactionResult,
    effectiveDamageResult,
    effectiveDamageApplied,
    effectiveEffectsApplied,
    attackerIgnoredPain,
    selectedMove,
    manualTargetIds,
    setActionIncrementedForRoll,
    setLastMultiHitSummary,
    combatantsById,
    combatantOwnerById,
    battleSides,
    clashAppliedRef,
    setClashDamageApplied,
    activeRedirections,
    activePendingReactions,
    attackerDerived,
    buildCombatLogEntry,
    commitHitResolutionUnified,
    replaceCombatantPokemon: derivedReplaceCombatantPokemon,
    logCombatEvent,
    applyWeatherChangeUnified,
    patchLiveBattle,
    applyHeldBerryCheck,
    clearActivePendingReaction,
  } = derived;

  const replaceCombatantPokemon =
    derivedReplaceCombatantPokemon ??
    ((targetRefOrId: string, nextPokemon: PokemonInstance) =>
      replaceCombatantPokemonByMode(isLive, targetRefOrId, nextPokemon));

  const authorizedDisabledMoveOverrideRef =
    useRef<DisabledMoveOverrideAuthorization | null>(null);

  const {
    resolveHitBusy,
    resolveHitError,
    clearResolveHitError,
    handleResolveHitOneTap,
  } = useArenaOneTapHitResolution({
    derived,
    authorizedDisabledMoveOverrideRef,
  });

  const preparePostMoveEffectsForLiveCommit = (
    damageDealt: number,
    chanceResults?: DamageRollResult['chanceResults'],
    overrides?: {
      currentAttacker?: PokemonInstance;
      currentDefender?: PokemonInstance;
    },
  ): {
    postRes: PostMoveEffectsResult | null;
    updatedAttacker: PokemonInstance | null;
    updatedDefender: PokemonInstance | null;
    extraUpdatedPokemons: PokemonInstance[];
    events: string[];
    pendingPivotSwitch: Parameters<typeof setPendingPivotSwitch>[0];
  } => {
    const curAttacker = overrides?.currentAttacker ?? attacker;
    const curDefender = overrides?.currentDefender ?? defender;
    if (!curAttacker || !selectedMove) {
      return {
        postRes: null,
        updatedAttacker: curAttacker ?? null,
        updatedDefender: curDefender ?? null,
        extraUpdatedPokemons: [],
        events: [],
        pendingPivotSwitch: null,
      };
    }

    const postRes = resolvePostMoveEffects({
      move: selectedMove,
      attacker: curAttacker,
      defender: curDefender ?? undefined,
      attackerTypes: attackerSpecies?.types,
      defenderTypes: defenderSpecies?.types,
      attackerMaxHp: attackerDerived?.maxHp,
      attackerTransform: activeBattlefield.attackerTransform,
      defenderTransform: activeBattlefield.defenderTransform,
      damageDealt,
      weather: activeWeather,
      terrain: activeBattlefield.terrain,
      chanceResults,
      itemsMap: data.itemsMap,
      activePokemon: collectActiveBattlefieldPokemon({
        allActiveIds: battleSides.allActiveIds,
        combatantsById,
        fallback: [curAttacker, curDefender],
      }),
    });

    let nextAttacker = curAttacker;
    let nextDefender = curDefender;
    const extraUpdatedPokemons: PokemonInstance[] = [];
    const extraEvents: string[] = [];

    // Drain + Shell Bell + Malcomune healing to attacker (enforces 3 HP/Round cap; not applied in resolveCombatHitResolutionState)
    if (
      postRes.attackerHealHp > 0 &&
      nextAttacker.currentHp > 0 &&
      attackerDerived
    ) {
      const postHealRes = applyPostMoveHealing({
        pokemon: nextAttacker,
        maxHp: attackerDerived.maxHp,
        requestedHealHp: postRes.attackerHealHp,
        context: buildBattleContext({
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
        }),
        sourceLabelIt:
          selectedMove.id.trim().toLowerCase() === 'malcomune'
            ? selectedMove.nameIt
            : 'Assorbimento / Conchinella',
      });
      nextAttacker = postHealRes.updatedPokemon;
      if (postHealRes.softWarningIt) {
        extraEvents.push(postHealRes.softWarningIt);
      }
    }

    // Volatile badges on defender not handled by resolveCombatHitResolutionState (Flinch, Trapped) — respecting Substitute
    const bypassSub = doesMoveBypassSubstitute(
      selectedMove,
      nextAttacker,
      getEffectiveAbilityId(nextAttacker),
    );
    const defenderHasSub = Boolean(
      nextDefender && (nextDefender.substituteHp ?? 0) > 0,
    );
    if (
      nextDefender &&
      !(defenderHasSub && !bypassSub) &&
      (postRes.applyFlinchToDefender || postRes.applyTrappedRoundsToDefender > 0)
    ) {
      nextDefender = applyVolatileBadges(nextDefender, {
        flinched: postRes.applyFlinchToDefender,
        trappedRounds: postRes.applyTrappedRoundsToDefender,
      });
    }

    // Perish Song on extra active combatants (attacker & defender handled atomically in resolveCombatHitResolutionState)
    if (postRes.triggersPerishSong) {
      const actorAb = getEffectiveAbilityId(nextAttacker);
      for (const refId of battleSides.allActiveIds) {
        if (refId === attackerRefId || refId === defenderRefId) continue;
        const mon = combatantsById[refId];
        if (!mon || mon.currentHp <= 0) continue;
        const psExtra = applyPerishSongToCombatant(mon, nextAttacker, actorAb);
        if (psExtra.applied) {
          extraUpdatedPokemons.push(psExtra.updatedPokemon);
        }
        extraEvents.push(psExtra.noteIt);
      }
    }

    // Pivot Switch banner/state (including Staffetta / Baton Pass)
    let pendingPivotSwitch: Parameters<typeof setPendingPivotSwitch>[0] = null;
    if (postRes.triggersPivotSwitch && attackerRefId) {
      const isBatonPass = Boolean(postRes.isBatonPass);
      const postPivotModifiers: StatModifiers = postRes.resetAllStatModifiers
        ? {}
        : { ...activeArena.attackerModifiers };
      const postPivotChannels: DetailedStatModifiers =
        postRes.resetAllStatModifiers
          ? {}
          : { ...(activeArena.attackerModifierChannels ?? {}) };
      if (!postRes.resetAllStatModifiers && postRes.attackerStatChanges) {
        for (const [k, delta] of Object.entries(
          postRes.attackerStatChanges,
        ) as Array<[keyof StatModifiers, number | undefined]>) {
          if (!delta) continue;
          const res = applyNonStackingStatChange(
            postPivotChannels,
            k,
            delta,
            postPivotModifiers[k],
          );
          postPivotChannels[k] = res.next[k];
          postPivotModifiers[k] = res.netValue;
        }
      }
      const postActionNumber = isTrackerAutoCounting
        ? Math.max(1, (attackerTurnEntry?.actionsUsed ?? 0) + 1)
        : Math.max(1, activeArena.attackerActionNumber);
      const batonPassPayload = isBatonPass
        ? extractBatonPassPayload(
            nextAttacker,
            postPivotModifiers,
            postPivotChannels,
          )
        : undefined;
      pendingPivotSwitch = {
        side: 'attacker',
        fromRefId: attackerRefId,
        fromNickname: nextAttacker.nickname,
        moveNameIt: selectedMove.nameIt,
        passesStatBoosts: postRes.passesStatBoosts || isBatonPass,
        savedActionNumber: postActionNumber,
        savedModifiers: postPivotModifiers,
        savedInit: effectiveAttackerInit,
        ...(isBatonPass
          ? {
              isBatonPass: true,
              batonPassPayload,
              outgoingPokemonId: nextAttacker.instanceId,
            }
          : {}),
      };
    }

    return {
      postRes,
      updatedAttacker: nextAttacker,
      updatedDefender: nextDefender ?? null,
      extraUpdatedPokemons,
      events: [...postRes.eventsIt, ...extraEvents],
      pendingPivotSwitch,
    };
  };

  const applyPostMoveEffectsUnified = (
    damageDealt: number,
    chanceResults?: DamageRollResult['chanceResults'],
    overrides?: {
      currentAttacker?: PokemonInstance;
      currentDefender?: PokemonInstance;
    },
  ): {
    updatedAttacker: PokemonInstance | null;
    updatedDefender: PokemonInstance | null;
    events: string[];
  } => {
    const curAttacker = overrides?.currentAttacker ?? attacker;
    const curDefender = overrides?.currentDefender ?? defender;
    if (!curAttacker || !selectedMove) {
      return {
        updatedAttacker: curAttacker ?? null,
        updatedDefender: curDefender ?? null,
        events: [],
      };
    }

    const postRes = resolvePostMoveEffects({
      move: selectedMove,
      attacker: curAttacker,
      defender: curDefender ?? undefined,
      attackerTypes: attackerSpecies?.types,
      defenderTypes: defenderSpecies?.types,
      attackerMaxHp: attackerDerived?.maxHp,
      attackerTransform: activeBattlefield.attackerTransform,
      defenderTransform: activeBattlefield.defenderTransform,
      damageDealt,
      weather: activeWeather,
      terrain: activeBattlefield.terrain,
      chanceResults,
      itemsMap: data.itemsMap,
      activePokemon: collectActiveBattlefieldPokemon({
        allActiveIds: battleSides.allActiveIds,
        combatantsById,
        fallback: [curAttacker, curDefender],
      }),
    });

    let nextAttacker = curAttacker;
    let nextDefender = curDefender;
    const extraEvents: string[] = [];

    // 1. Drain + Shell Bell + Malcomune healing to attacker (enforces 3 HP/Round cap)
    if (
      postRes.attackerHealHp > 0 &&
      nextAttacker.currentHp > 0 &&
      attackerDerived
    ) {
      const postHealRes = applyPostMoveHealing({
        pokemon: nextAttacker,
        maxHp: attackerDerived.maxHp,
        requestedHealHp: postRes.attackerHealHp,
        context: buildBattleContext({
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
        }),
        sourceLabelIt:
          selectedMove.id.trim().toLowerCase() === 'malcomune'
            ? selectedMove.nameIt
            : 'Assorbimento / Conchinella',
      });
      nextAttacker = postHealRes.updatedPokemon;
      if (postHealRes.softWarningIt) {
        extraEvents.push(postHealRes.softWarningIt);
      }
    }

    // 1b. Malcomune neutral damage to defender (clamped to min 1 HP per Corebook v3.0 [p. 511])
    if (nextDefender && (postRes.defenderNeutralDamage ?? 0) > 0) {
      const painSplitRes = applyPainSplitNeutralDamage(
        nextDefender,
        postRes.defenderNeutralDamage,
      );
      if (painSplitRes.appliedDamage > 0) {
        nextDefender = painSplitRes.updatedDefender;
      }
    }

    if (postRes.attackerSelfHpCost && postRes.attackerSelfHpCost > 0) {
      nextAttacker = {
        ...nextAttacker,
        currentHp: Math.max(0, nextAttacker.currentHp - postRes.attackerSelfHpCost),
      };
    }
    if (postRes.clearAttackerTrapped) {
      nextAttacker = { ...nextAttacker, trappedRounds: 0 };
    }
    if (postRes.clearAttackerLeechSeed) {
      nextAttacker = { ...nextAttacker, isSeeded: false };
    }

    // 2. Weather (+ Weather Rock bonus rounds)
    if (postRes.nextWeather) {
      applyWeatherChangeUnified(postRes.nextWeather, postRes.weatherRounds);
    }

    // 3. Terrain, Screens, Entry Hazards & Tailwind
    const bfPatch: Partial<BattlefieldState> = {};
    if (postRes.clearTerrain) {
      bfPatch.terrain = 'none';
      bfPatch.terrainRoundsLeft = 0;
      bfPatch.grassyTerrainOwnerSide = undefined;
    }
    if (postRes.nextTerrain) {
      bfPatch.terrain = postRes.nextTerrain;
      bfPatch.terrainRoundsLeft = postRes.terrainRounds;
      bfPatch.grassyTerrainOwnerSide =
        postRes.nextTerrain === 'grassy' ? 'attacker' : undefined;
      const terrainAct = applyTerrainActivationToCombatants(
        postRes.nextTerrain,
        [
          ...(attackerRefId
            ? [
                {
                  refId: attackerRefId,
                  pokemon: nextAttacker,
                  species: attackerSpecies,
                  activeTransform: activeBattlefield.attackerTransform,
                  fieldContext: defender
                    ? { opponents: [defender] }
                    : undefined,
                },
              ]
            : []),
          ...(defender &&
          defenderRefId &&
          defenderRefId !== attackerRefId
            ? [
                {
                  refId: defenderRefId,
                  pokemon: defender,
                  species: defenderSpecies,
                  activeTransform: activeBattlefield.defenderTransform,
                  fieldContext: { opponents: [nextAttacker] },
                },
              ]
            : []),
        ],
        { itemsMap: data.itemsMap },
      );
      if (attackerRefId && terrainAct.updatedByRefId[attackerRefId]) {
        nextAttacker = terrainAct.updatedByRefId[attackerRefId];
      }
      if (defenderRefId && terrainAct.updatedByRefId[defenderRefId]) {
        replaceCombatantPokemon(
          defenderRefId,
          terrainAct.updatedByRefId[defenderRefId],
        );
      }
      if (terrainAct.summariesIt.length > 0) {
        logCombatEvent('status', terrainAct.summariesIt.join(' • '));
      }
    }
    if (postRes.clearAllHazards) {
      bfPatch.attackerHazards = [];
      bfPatch.defenderHazards = [];
    } else if (postRes.clearAttackerHazards) {
      bfPatch.attackerHazards = [];
    }
    if (postRes.clearAllScreens) {
      bfPatch.attackerScreens = [];
      bfPatch.defenderScreens = [];
      bfPatch.screenRoundsLeft = { attacker: {}, defender: {} };
    } else if (postRes.clearDefenderScreens) {
      bfPatch.defenderScreens = [];
      bfPatch.screenRoundsLeft = {
        attacker: { ...(activeBattlefield.screenRoundsLeft?.attacker ?? {}) },
        defender: {},
      };
    }
    if (postRes.clearAllSubstitutes) {
      if ((nextAttacker.substituteHp ?? 0) > 0) {
        const clearedAtk: PokemonInstance = { ...nextAttacker };
        delete clearedAtk.substituteHp;
        nextAttacker = clearedAtk;
      }
      if (nextDefender && (nextDefender.substituteHp ?? 0) > 0) {
        const clearedDef: PokemonInstance = { ...nextDefender };
        delete clearedDef.substituteHp;
        nextDefender = clearedDef;
      }
    }
    if (postRes.clearDefenderShield) {
      void patchLiveBattle({ shieldActive: false });
    }
    if (postRes.setAttackerTailwindRounds && postRes.setAttackerTailwindRounds > 0) {
      bfPatch.attackerTailwindRounds = postRes.setAttackerTailwindRounds;
      if (getEffectiveAbilityId(nextAttacker) === 'vento-propizio') {
        if (isLive) void applyRoomMoveStatChange('attacker', 'strength', 1);
        else applyArenaMoveStatChange('attacker', 'strength', 1);
      }
    }
    if (postRes.addAttackerScreen) {
      const sc = postRes.addAttackerScreen;
      const baseAtkScreens = bfPatch.attackerScreens ?? activeBattlefield.attackerScreens;
      if (!baseAtkScreens.includes(sc)) {
        bfPatch.attackerScreens = [...baseAtkScreens, sc];
      }
      const baseScreenTimers = bfPatch.screenRoundsLeft ?? activeBattlefield.screenRoundsLeft;
      bfPatch.screenRoundsLeft = {
        attacker: {
          ...(baseScreenTimers?.attacker ?? {}),
          [sc]: postRes.screenRounds,
        },
        defender: { ...(baseScreenTimers?.defender ?? {}) },
      };
    }
    if (postRes.addDefenderHazard) {
      const hz = postRes.addDefenderHazard;
      const baseHaz = bfPatch.defenderHazards ?? activeBattlefield.defenderHazards;
      if (!baseHaz.includes(hz)) {
        bfPatch.defenderHazards = [...baseHaz, hz];
      }
    }
    if (Object.keys(bfPatch).length > 0) {
      patchBattlefield(bfPatch);
    }

    if (postRes.resetAllStatModifiers) {
      if (isLive) {
        void resetRoomModifiers('attacker');
        void resetRoomModifiers('defender');
      } else {
        resetArenaModifiers('attacker');
        resetArenaModifiers('defender');
      }
    } else if (postRes.resetDefenderStatModifiers) {
      if (isLive) void resetRoomModifiers('defender');
      else resetArenaModifiers('defender');
    } else {
      if (postRes.attackerStatChanges) {
        for (const [k, delta] of Object.entries(postRes.attackerStatChanges) as Array<
          [keyof StatModifiers, number | undefined]
        >) {
          if (!delta) continue;
          if (isLive) void applyRoomMoveStatChange('attacker', k, delta);
          else applyArenaMoveStatChange('attacker', k, delta);
        }
      }
      if (postRes.defenderStatBoosts) {
        for (const [k, delta] of Object.entries(postRes.defenderStatBoosts) as Array<
          [keyof StatModifiers, number | undefined]
        >) {
          if (!delta) continue;
          if (isLive) void applyRoomMoveStatChange('defender', k, delta);
          else applyArenaMoveStatChange('defender', k, delta);
        }
      }
    }

    // 4. Volatile badges on defender (Flinch, Trapped, Leech Seed, Curse) — respecting Substitute
    const bypassSub = doesMoveBypassSubstitute(
      selectedMove,
      nextAttacker,
      getEffectiveAbilityId(nextAttacker),
    );
    const defenderHasSub = Boolean(nextDefender && (nextDefender.substituteHp ?? 0) > 0);
    if (
      nextDefender &&
      defenderHasSub &&
      !bypassSub &&
      (postRes.blockedBySubstitute ||
        postRes.applyLeechSeedToDefender ||
        postRes.applyCurseToDefender ||
        postRes.applyFlinchToDefender ||
        postRes.applyTrappedRoundsToDefender > 0)
    ) {
      extraEvents.push(
        `🪆 Il Sostituto di ${nextDefender.nickname} blocca gli effetti diretti della mossa!`,
      );
    } else {
      if (
        nextDefender &&
        (postRes.applyFlinchToDefender || postRes.applyTrappedRoundsToDefender > 0)
      ) {
        nextDefender = applyVolatileBadges(nextDefender, {
          flinched: postRes.applyFlinchToDefender,
          trappedRounds: postRes.applyTrappedRoundsToDefender,
        });
      }
      if (nextDefender && postRes.applyLeechSeedToDefender) {
        nextDefender = { ...nextDefender, isSeeded: true };
      }
      if (nextDefender && postRes.applyCurseToDefender) {
        nextDefender = { ...nextDefender, isCursed: true };
      }
      if (nextDefender && postRes.markDefenderHitByCatastrofe) {
        nextDefender = { ...nextDefender, hitByCatastrofeThisBattle: true };
      }
      if (nextDefender && postRes.removeDefenderGroundImmunity) {
        nextDefender = { ...nextDefender, groundImmunityRemoved: true };
      }
    }

    // 4b. v3.0-A: Sostituto, Ultimocanto, Trasformazione
    if (postRes.createsSubstitute) {
      const subRes = createSubstituteForPokemon(nextAttacker, attackerDerived?.maxHp);
      nextAttacker = subRes.updatedPokemon;
      extraEvents.push(`🪆 ${subRes.noteIt}`);
    }
    if (postRes.triggersPerishSong) {
      const actorAb = getEffectiveAbilityId(nextAttacker);
      if (nextAttacker.currentHp > 0) {
        const psAtk = applyPerishSongToCombatant(nextAttacker, nextAttacker, actorAb);
        nextAttacker = psAtk.updatedPokemon;
        extraEvents.push(psAtk.noteIt);
      }
      if (nextDefender && nextDefender.currentHp > 0 && defenderRefId !== attackerRefId) {
        const psDef = applyPerishSongToCombatant(nextDefender, nextAttacker, actorAb);
        nextDefender = psDef.updatedPokemon;
        extraEvents.push(psDef.noteIt);
      }
      for (const refId of battleSides.allActiveIds) {
        if (refId === attackerRefId || refId === defenderRefId) continue;
        const mon = combatantsById[refId];
        if (!mon || mon.currentHp <= 0) continue;
        const psExtra = applyPerishSongToCombatant(mon, nextAttacker, actorAb);
        if (psExtra.applied) {
          replaceCombatantPokemon(refId, psExtra.updatedPokemon);
        }
        extraEvents.push(psExtra.noteIt);
      }
    }
    if (postRes.triggersTransform && nextDefender && defenderSpecies) {
      const trRes = applyTransformToPokemon({
        actor: nextAttacker,
        target: nextDefender,
        targetSpecies: defenderSpecies,
        targetModifiers: activeArena.defenderModifiers,
      });
      if (trRes.ok) {
        nextAttacker = trRes.updatedActor;
        if (isLive) {
          void setRoomModifiersBatch('attacker', trRes.copiedModifiers ?? {});
        } else {
          resetArenaModifiers('attacker');
          if (trRes.copiedModifiers) {
            for (const [k, v] of Object.entries(trRes.copiedModifiers) as Array<
              [keyof StatModifiers, number | undefined]
            >) {
              if (typeof v === 'number') {
                setArenaModifier('attacker', k, v);
              }
            }
          }
        }
      } else if (isLive) {
        void setRoomModifiersBatch('attacker', {});
      } else {
        resetArenaModifiers('attacker');
      }
      extraEvents.push(`🎭 ${trRes.noteIt}`);
    }

    // 5. Pivot Switch banner/state (including Staffetta / Baton Pass) — computed post-update
    if (postRes.triggersPivotSwitch && attackerRefId) {
      const isBatonPass = Boolean(postRes.isBatonPass);
      const postPivotModifiers: StatModifiers = postRes.resetAllStatModifiers
        ? {}
        : { ...activeArena.attackerModifiers };
      const postPivotChannels: DetailedStatModifiers = postRes.resetAllStatModifiers
        ? {}
        : { ...(activeArena.attackerModifierChannels ?? {}) };
      if (!postRes.resetAllStatModifiers && postRes.attackerStatChanges) {
        for (const [k, delta] of Object.entries(postRes.attackerStatChanges) as Array<
          [keyof StatModifiers, number | undefined]
        >) {
          if (!delta) continue;
          const res = applyNonStackingStatChange(
            postPivotChannels,
            k,
            delta,
            postPivotModifiers[k],
          );
          postPivotChannels[k] = res.next[k];
          postPivotModifiers[k] = res.netValue;
        }
      }
      const postActionNumber = isTrackerAutoCounting
        ? Math.max(1, (attackerTurnEntry?.actionsUsed ?? 0) + 1)
        : Math.max(1, activeArena.attackerActionNumber);
      const batonPassPayload = isBatonPass
        ? extractBatonPassPayload(
            nextAttacker,
            postPivotModifiers,
            postPivotChannels,
          )
        : undefined;
      setPendingPivotSwitch({
        side: 'attacker',
        fromRefId: attackerRefId,
        fromNickname: nextAttacker.nickname,
        moveNameIt: selectedMove.nameIt,
        passesStatBoosts: postRes.passesStatBoosts || isBatonPass,
        savedActionNumber: postActionNumber,
        savedModifiers: postPivotModifiers,
        savedInit: effectiveAttackerInit,
        ...(isBatonPass
          ? {
              isBatonPass: true,
              batonPassPayload,
              outgoingPokemonId: nextAttacker.instanceId,
            }
          : {}),
      });
    }

    setPostMoveAppliedForRoll(true);
    return {
      updatedAttacker: nextAttacker,
      updatedDefender: nextDefender ?? null,
      events: [...postRes.eventsIt, ...extraEvents],
    };
  };


  const handleRollAccuracy = async (
    alsoRollDamage: boolean,
    opts?: {
      forceReleaseTwoTurn?: boolean;
      moveOverride?: MoveData;
      attackerOverride?: PokemonInstance;
      overrideDisabledMove?: boolean;
    },
  ) => {
    authorizedDisabledMoveOverrideRef.current = null;
    const moveToUse = opts?.moveOverride ?? selectedMove;
    const baseAttacker = opts?.attackerOverride ?? attacker;
    if (!baseAttacker || !attackerSpecies || !moveToUse) {
      return;
    }

    // Corebook v3.0 ITA [p. 89]: Inibizione blocca la mossa indicata da disabledMoveId (salvo Override Master)
    const disabledOverrideActive = Boolean(opts?.overrideDisabledMove);
    const disabledCheck = checkDisabledMoveRestriction({
      pokemon: baseAttacker,
      move: moveToUse,
      masterOverride: disabledOverrideActive,
    });
    if (!disabledCheck.allowed) {
      logCombatEvent(
        'status',
        disabledCheck.softWarningIt ??
          `⚠️ Inibizione [p. 89]: ${baseAttacker.nickname} non può usare ${moveToUse.nameIt}.`,
      );
      return;
    }
    if (disabledCheck.overriddenByMaster && disabledCheck.softWarningIt) {
      logCombatEvent('status', disabledCheck.softWarningIt);
    }

    const psychicMoveBlock = checkPsychicTerrainMoveBlock(
      activeBattlefield.terrain,
      baseAttacker,
      attackerSpecies,
      moveToUse,
      {
        activeTransform: activeBattlefield.attackerTransform,
        itemsMap: data.itemsMap,
        fieldContext: defender ? { opponents: [defender] } : undefined,
        masterOverride: disabledOverrideActive,
      },
    );
    if (psychicMoveBlock.blocked) {
      logCombatEvent(
        'status',
        `⚠️ ${
          psychicMoveBlock.blockedReason ??
          `Campo Psichico: ${baseAttacker.nickname} non può usare ${moveToUse.nameIt} (usa Override Master per aggirare).`
        }`,
      );
      return;
    }

    // Corebook v3.0 ITA [p. 552]: Accendilotta (Stance Change) pre-mossa condivisa
    const rollStanceRes = resolvePreMoveStancePipeline({
      attacker: baseAttacker,
      move: moveToUse,
      currentRound: activeArena.round,
      masterOverride:
        disabledOverrideActive ||
        Boolean(masterBattleOptions?.allowFreeTransformations),
    });
    if (rollStanceRes.changed && attackerRefId && !isLive) {
      replaceCombatantPokemon(attackerRefId, rollStanceRes.updatedAttacker);
    }
    for (const stanceNote of rollStanceRes.notes) {
      logCombatEvent('status', stanceNote);
    }

    // Corebook v3.0 ITA [p. 617]: 1 Mossa Max per Round (avviso morbido + Override Master)
    const attackerIsMaxForRoll = isMaxTransformation(
      activeBattlefield.attackerTransform,
    );
    if (attackerIsMaxForRoll) {
      const maxLimitCheck = checkMaxMoveRoundLimit(
        activeBattlefield.attackerTransform,
        {
          masterOverride: Boolean(
            disabledOverrideActive ||
              masterBattleOptions?.allowFreeTransformations,
          ),
          pokemonName: baseAttacker.nickname,
          moveName: getDynamaxMoveNameIt(moveToUse.type, moveToUse.category),
        },
      );
      if (maxLimitCheck.warningIt) {
        logCombatEvent('status', maxLimitCheck.warningIt);
      }
    }

    const targetsEnemy =
      moveToUse.target !== 'self' &&
      moveToUse.target !== 'ally' &&
      moveToUse.target !== 'allies' &&
      moveToUse.target !== 'battlefield';
    if (targetsEnemy && (!defender || !defenderSpecies)) {
      return;
    }

    setHitResolved(false);
    setWillSpentForRoll(false);
    setClashDamageApplied(false);
    clashAppliedRef.current = false;

    // Check Out-of-Range intangibility on defender (unless Master override is active)
    if (
      targetsEnemy &&
      defender &&
      defender.outOfRange &&
      attackerRefId !== defenderRefId
    ) {
      const oorCheck = checkOutOfRangeIntangibility(defender, moveToUse, {
        attackerAbilityId: getEffectiveAbilityId(baseAttacker),
      });
      if (!oorCheck.canHit && !overrideOutOfRange) {
        logCombatEvent(
          'attack',
          `🕳️ ${
            oorCheck.reasonIt ??
            `${defender.nickname} è Fuori Tiro (${defender.outOfRange.moveNameIt}): ${moveToUse.nameIt} manca il bersaglio!`
          }`,
        );
        incrementCombatantActions(attackerRefId, 'attacker', 1);
        clearActivePendingReaction();
        setPostMoveAppliedForRoll(false);
        patchLiveBattle({
          selectedMoveId: moveToUse.id,
          accuracyResult: null,
          reactionResult: null,
          damageResult: null,
          damageApplied: false,
          effectsApplied: false,
          hitResolved: false,
        });
        return;
      }
      if (oorCheck.isVulnerableHit) {
        logCombatEvent(
          'attack',
          `⚠️ Vulnerabilità! ${defender.nickname} (${defender.outOfRange.moveNameIt}) è vulnerabile a ${moveToUse.nameIt}: nessuna Reazione, ignora Ripari e Schermi, +2 Danni Extra.`,
        );
      }
    }

    let effectiveAttacker = baseAttacker;
    let attackerDirty = opts?.attackerOverride !== undefined;
    let effectiveAttackerModifiers = activeArena.attackerModifiers;

    // Two-Turn Move Turn 1 evaluation (Charge / Out-of-Range)
    const twoTurnClass = detectTwoTurnMove(moveToUse);
    if (twoTurnClass && !opts?.forceReleaseTwoTurn) {
      const activeHeldItem = isHeldItemActive(effectiveAttacker)
        ? effectiveAttacker.heldItem
        : undefined;
      const twoTurnEval = evaluateTwoTurnMoveStart({
        move: moveToUse,
        weather: activeWeather,
        heldItemId: activeHeldItem,
        forceImmediateRelease: skipTwoTurnCharge,
      });

      let nextAtkMods: StatModifiers = { ...activeArena.attackerModifiers };
      let nextAtkChannels: DetailedStatModifiers = {
        ...(activeArena.attackerModifierChannels ?? {}),
      };
      const buffNotes: string[] = [];
      let buffsChanged = false;
      for (const sc of twoTurnEval.turn1SelfBuffs) {
        const res = applyNonStackingStatChange(
          nextAtkChannels,
          sc.stat,
          sc.delta,
          nextAtkMods[sc.stat],
        );
        nextAtkChannels = res.next;
        if (res.changed) {
          nextAtkMods = { ...nextAtkMods, [sc.stat]: res.netValue };
          buffsChanged = true;
          buffNotes.push(
            `${MODIFIER_LABELS_IT[sc.stat]} ${res.netValue > 0 ? `+${res.netValue}` : res.netValue}`,
          );
        }
      }

      if (twoTurnEval.skipCharge) {
        if (twoTurnEval.consumeHeldItem && activeHeldItem) {
          const itemName =
            data.itemsMap[activeHeldItem]?.nameIt ?? activeHeldItem;
          const { heldItem: _consumed, ...restAtk } = effectiveAttacker;
          void _consumed;
          effectiveAttacker = {
            ...restAtk,
            itemConsumedInBattle: true,
          };
          attackerDirty = true;
          logCombatEvent(
            'info',
            `🌿 ${effectiveAttacker.nickname} consuma ${itemName} per rilasciare ${moveToUse.nameIt} in 1 solo turno!`,
          );
        } else if (twoTurnEval.skipReasonIt) {
          logCombatEvent('info', twoTurnEval.skipReasonIt);
        }
        if (buffsChanged) {
          effectiveAttackerModifiers = nextAtkMods;
          for (const sc of twoTurnEval.turn1SelfBuffs) {
            if (isLive) {
              void applyRoomMoveStatChange('attacker', sc.stat, sc.delta);
            } else {
              applyArenaMoveStatChange('attacker', sc.stat, sc.delta);
            }
          }
          if (buffNotes.length > 0) {
            logCombatEvent(
              'status',
              `${effectiveAttacker.nickname} (Turno 1 ${moveToUse.nameIt}): ${buffNotes.join(', ')}.`,
            );
          }
        }
      } else {
        const turn1Res = resolveTwoTurnTurn1Accuracy({
          accuracyInput: {
            ...buildAccuracyInput({
              attacker: effectiveAttacker,
              attackerSpecies,
              move: moveToUse,
              defender,
              actionNumber: effectiveAttackerActionNumber,
              defenseMode: activeDefenseMode,
              battlefield: activeBattlefield,
              weather: activeWeather,
              attackerRefId,
              defenderRefId,
              attackerModifiers: effectiveAttackerModifiers,
              ignoredPainSuccesses: attackerIgnoredPain,
              extraDice: effectiveExtraDice,
            }),
            activePokemon: collectActiveBattlefieldPokemon({
              allActiveIds: battleSides.allActiveIds,
              combatantsById,
              fallback: [effectiveAttacker, defender],
            }),
            itemsMap: data.itemsMap,
          },
          twoTurnKind: twoTurnClass.kind,
          zone: twoTurnClass.kind === 'out_of_range' ? twoTurnClass.zone : undefined,
          round: activeArena.round,
        });

        const nextAttacker: PokemonInstance = clearFlinchAfterAction({
          ...effectiveAttacker,
          chargingMove: turn1Res.hit ? turn1Res.chargingMove : null,
          outOfRange: turn1Res.hit ? turn1Res.outOfRange : null,
        });

        const arenaPatch: Partial<ArenaState> = {};
        if (turn1Res.hit && buffsChanged) {
          arenaPatch.attackerModifiers = nextAtkMods;
          arenaPatch.attackerModifierChannels = nextAtkChannels;
        }
        if (
          attackerRefId &&
          isTrackerAutoCounting &&
          activeTurnTracker.entries.some((e) => e.refId === attackerRefId)
        ) {
          const nextTracker = recordCombatantAction(
            activeTurnTracker,
            attackerRefId,
            1,
          );
          const updatedEntry = nextTracker.entries.find(
            (e) => e.refId === attackerRefId,
          );
          arenaPatch.turnTracker = nextTracker;
          if (updatedEntry) {
            arenaPatch.attackerActionNumber =
              getNextActionNumberForEntry(updatedEntry);
          }
        }

        const fullLog =
          turn1Res.hit && buffNotes.length > 0
            ? `${turn1Res.logTextIt} (${buffNotes.join(', ')})`
            : turn1Res.logTextIt;

        const commitRes = await commitHitResolutionUnified({
          attackerPokemon: nextAttacker,
          arenaPatch,
          clearPendingReaction: true,
          logEntries: [buildCombatLogEntry('attack', fullLog)],
        });
        if (!commitRes.ok) {
          return;
        }
        setPostMoveAppliedForRoll(false);
        patchLiveBattle({
          selectedMoveId: moveToUse.id,
          accuracyResult: turn1Res.accuracyResult,
          reactionResult: null,
          damageResult: null,
          damageApplied: false,
          effectsApplied: false,
          hitResolved: false,
        });
        return;
      }
    }

    // Choice item lock on first move used
    const attackerHeldMeta = getHeldItemBattleMetadata(
      effectiveAttacker.heldItem,
      data.itemsMap,
    );
    if (
      attackerHeldMeta.isChoiceItem &&
      !effectiveAttacker.choiceLockedMoveId
    ) {
      effectiveAttacker = {
        ...effectiveAttacker,
        choiceLockedMoveId: moveToUse.id,
      };
      attackerDirty = true;
      const itemName =
        (effectiveAttacker.heldItem &&
          data.itemsMap[effectiveAttacker.heldItem]?.nameIt) ??
        effectiveAttacker.heldItem ??
        'Strumento Scelta';
      logCombatEvent(
        'info',
        `${itemName}: ${effectiveAttacker.nickname} è ora vincolato a ${moveToUse.nameIt} finché non viene sostituito.`,
      );
    }

    // Clear Tentennamento (flinched) after taking an action
    const clearedFlinch = clearFlinchAfterAction(effectiveAttacker);
    if (clearedFlinch !== effectiveAttacker) {
      effectiveAttacker = clearedFlinch;
      attackerDirty = true;
    }

    const storedTurn1TwoTurn = opts?.forceReleaseTwoTurn
      ? (baseAttacker.chargingMove ??
        baseAttacker.outOfRange ??
        attacker?.chargingMove ??
        attacker?.outOfRange)
      : null;
    const storedTurn2Accuracy = storedTurn1TwoTurn
      ? buildTurn2ReleaseAccuracyResult(storedTurn1TwoTurn, moveToUse)
      : null;

    const rollActivePokemon = collectActiveBattlefieldPokemon({
      allActiveIds: battleSides.allActiveIds,
      combatantsById,
      fallback: [effectiveAttacker, defender],
    });
    const acc =
      storedTurn2Accuracy ??
      rollAccuracy({
        ...buildAccuracyInput({
          attacker: effectiveAttacker,
          attackerSpecies,
          move: moveToUse,
          defender,
          actionNumber: effectiveAttackerActionNumber,
          defenseMode: activeDefenseMode,
          battlefield: activeBattlefield,
          weather: activeWeather,
          attackerRefId,
          defenderRefId,
          attackerModifiers: effectiveAttackerModifiers,
          ignoredPainSuccesses: attackerIgnoredPain,
          extraDice: effectiveExtraDice,
        }),
        activePokemon: rollActivePokemon,
        itemsMap: data.itemsMap,
      });

    // Corebook v3.0 ITA [p. 82]: A missed Accuracy Roll never deducts a Will Point.
    if (!acc.hit && moveToUse.costsWillPoint && attackerRefId) {
      const willRes = resolveWillPointOnAccuracy({
        pokemon: effectiveAttacker,
        move: moveToUse,
        accuracySucceeded: false,
      });
      if (willRes.noteIt) {
        logCombatEvent('status', willRes.noteIt);
      }
    }

    if (attackerDirty && attackerRefId) {
      replaceCombatantPokemon(attackerRefId, effectiveAttacker);
    }

    logCombatEvent(
      'attack',
      `${effectiveAttacker.nickname} usa ${moveToUse.nameIt} (Azione ${effectiveAttackerActionNumber}): ${acc.summaryText}`,
    );

    // Auto-increment attacker actions when Turn Tracker is active and not paused
    incrementCombatantActions(attackerRefId, 'attacker', 1);
    setActionIncrementedForRoll(true);
    setLastMultiHitSummary(null);

    let nextDamage: DamageRollResult | null = null;
    let rollUsedZMove = Boolean(useZMoveNext);
    if (acc.hit && moveToUse.category === 'Support' && useZMoveNext) {
      const zTrainerId =
        (attackerRefId ? combatantOwnerById?.[attackerRefId] : undefined) ??
        (isLive ? (roomPlayerId ?? undefined) : 'local-player');
      const allowFree = Boolean(masterBattleOptions?.allowFreeTransformations);
      const zRes = activateZMove(activeBattlefield.attackerTransform, {
        pokemon: effectiveAttacker,
        ...(trainer ? { trainer } : {}),
        zMoveUsedToday: Boolean(trainer?.zMoveUsedToday),
        battlefield: activeBattlefield,
        trainerId: zTrainerId,
        allowFree,
      });
      rollUsedZMove = zRes.ok;
      setUseZMoveNext(false);
      if (!zRes.ok) {
        logCombatEvent('info', zRes.messageIt);
      } else {
        if (zRes.pokemonWillSpent > 0 && zRes.updatedPokemon && attackerRefId) {
          replaceCombatantPokemon(attackerRefId, zRes.updatedPokemon);
        }
        if (updateTrainer) {
          const trainerPatch: Partial<Trainer> = { zMoveUsedToday: true };
          if (
            zRes.trainerWillSpent > 0 &&
            typeof zRes.updatedTrainer?.currentWill === 'number'
          ) {
            trainerPatch.currentWill = zRes.updatedTrainer.currentWill;
          }
          updateTrainer(trainerPatch);
        }
        if (zRes.warningIt) {
          logCombatEvent('info', zRes.warningIt);
        }
        patchBattlefield(
          buildCombatantTransformPatch({
            battlefield: activeBattlefield,
            slot: 'attacker',
            refId: attackerRefId,
            transform: zRes.transform,
            trainerId: zTrainerId,
          }),
        );
        logCombatEvent(
          'info',
          `⚡ ${effectiveAttacker.nickname} attiva una Mossa Z di Supporto (${moveToUse.nameIt})!`,
        );
      }
    }
    if (alsoRollDamage && acc.hit && moveToUse.category !== 'Support' && defender && defenderSpecies) {
      const zTrainerId =
        (attackerRefId ? combatantOwnerById?.[attackerRefId] : undefined) ??
        (isLive ? (roomPlayerId ?? undefined) : 'local-player');
      const allowFree = Boolean(masterBattleOptions?.allowFreeTransformations);
      const zRes = useZMoveNext
        ? activateZMove(activeBattlefield.attackerTransform, {
            pokemon: effectiveAttacker,
            ...(trainer ? { trainer } : {}),
            zMoveUsedToday: Boolean(trainer?.zMoveUsedToday),
            battlefield: activeBattlefield,
            trainerId: zTrainerId,
            allowFree,
          })
        : null;
      const consumedZMove = Boolean(zRes?.ok);
      if (zRes) {
        rollUsedZMove = consumedZMove;
      }
      if (zRes && !zRes.ok) {
        setUseZMoveNext(false);
        logCombatEvent('info', zRes.messageIt);
      }
      const attackerForDamage =
        consumedZMove && zRes?.updatedPokemon
          ? zRes.updatedPokemon
          : effectiveAttacker;
      if (
        consumedZMove &&
        zRes &&
        zRes.pokemonWillSpent > 0 &&
        zRes.updatedPokemon &&
        attackerRefId
      ) {
        replaceCombatantPokemon(attackerRefId, zRes.updatedPokemon);
      }
      if (consumedZMove && zRes && updateTrainer) {
        const trainerPatch: Partial<Trainer> = { zMoveUsedToday: true };
        if (
          zRes.trainerWillSpent > 0 &&
          typeof zRes.updatedTrainer?.currentWill === 'number'
        ) {
          trainerPatch.currentWill = zRes.updatedTrainer.currentWill;
        }
        updateTrainer(trainerPatch);
      }
      if (consumedZMove && zRes?.warningIt) {
        logCombatEvent('info', zRes.warningIt);
      }
      nextDamage = rollDamage(
        {
          attacker: attackerForDamage,
          attackerSpecies,
          defender,
          defenderSpecies,
          move: moveToUse,
          defenseMode: activeDefenseMode,
          isCriticalHit: acc.isCriticalHit,
          attackerModifiers: effectiveAttackerModifiers,
          defenderModifiers: activeArena.defenderModifiers,
          ignoredPainSuccesses: attackerIgnoredPain,
          holdBackHalf: effectiveHoldBackHalf,
          useSheerForce: effectiveUseSheerForce,
          shieldReduction: effectiveShieldActive
            ? getDefenderShieldReduction(defender, data.movesMap)
            : 0,
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          defenderScreens: activeBattlefield.defenderScreens,
          attackerTransform: activeBattlefield.attackerTransform,
          defenderTransform: activeBattlefield.defenderTransform,
          useZMove: consumedZMove,
          defenderCover: activeBattlefield.defenderCover,
          envChallenge: activeBattlefield.envChallenge,
          itemsMap: data.itemsMap,
          activePokemon: collectActiveBattlefieldPokemon({
            allActiveIds: battleSides.allActiveIds,
            combatantsById,
            fallback: [attackerForDamage, defender],
          }),
        },
        data.typeChart,
      );
      const consumedTeraFirstMove = shouldConsumeTeraFirstMove({
        attackerTransform: activeBattlefield.attackerTransform,
        attackerSpecies,
        effectiveAttackerTypes: getEffectiveTypesWithEnvironment(
          attackerSpecies.types,
          activeBattlefield.envChallenge,
        ),
        move: moveToUse,
        effectiveMoveType: resolveEffectiveMoveTypeWithContext(
          moveToUse,
          buildBattleContext({
            weather: activeWeather,
            terrain: activeBattlefield.terrain,
            activeTransform: activeBattlefield.attackerTransform,
          }),
        ),
      });
      if (consumedZMove || consumedTeraFirstMove || attackerIsMaxForRoll) {
        let nextAtkTransform: ActiveTransformation =
          consumedZMove && zRes
            ? zRes.transform
            : (activeBattlefield.attackerTransform ??
              createEmptyTransformation());
        if (consumedZMove) {
          setUseZMoveNext(false);
        }
        if (consumedTeraFirstMove) {
          nextAtkTransform = markTeraFirstMoveUsed(nextAtkTransform);
        }
        if (attackerIsMaxForRoll) {
          nextAtkTransform = markMaxMoveUsedThisRound(nextAtkTransform);
        }
        patchBattlefield(
          buildCombatantTransformPatch({
            battlefield: activeBattlefield,
            slot: 'attacker',
            refId: attackerRefId,
            transform: nextAtkTransform,
            trainerId: zTrainerId,
          }),
        );
      }
      const moveDisplayName =
        activeBattlefield.attackerTransform?.kind === 'dynamax' ||
        activeBattlefield.attackerTransform?.kind === 'gigamax'
          ? getDynamaxMoveNameIt(moveToUse.type, moveToUse.category)
          : moveToUse.nameIt;
      const damageNotes = [
        nextDamage.contactAbilityNote,
        nextDamage.lifeOrbNote,
        nextDamage.shellBellNote,
      ].filter(Boolean);
      logCombatEvent(
        'damage',
        `${moveDisplayName}${consumedZMove ? ' (MOSSA Z!)' : ''} vs ${defender.nickname}: ${nextDamage.formulaSummaryText}${
          damageNotes.length > 0 ? ` • ${damageNotes.join(' • ')}` : ''
        }`,
      );
    } else if (acc.hit && attackerIsMaxForRoll) {
      const nextAtkTransform = markMaxMoveUsedThisRound(
        activeBattlefield.attackerTransform,
      );
      patchBattlefield(
        buildCombatantTransformPatch({
          battlefield: activeBattlefield,
          slot: 'attacker',
          refId: attackerRefId,
          transform: nextAtkTransform,
        }),
      );
    }

    if (acc.hit && disabledOverrideActive) {
      authorizedDisabledMoveOverrideRef.current = {
        pokemonId: effectiveAttacker.instanceId,
        moveId: moveToUse.id.trim().toLowerCase(),
        round: activeArena.round,
      };
    }

    setPostMoveAppliedForRoll(false);
    patchLiveBattle({
      selectedMoveId: moveToUse.id,
      accuracyResult: acc,
      reactionResult: null,
      damageResult: nextDamage,
      damageApplied: false,
      effectsApplied: false,
      hitResolved: false,
    });

    // Open Automatic Reaction Window (single in 1v1, parallel batch in 2v2/Horde or multi-target)
    if (acc.hit && targetsEnemy && attackerRefId) {
      const targetRes = resolveMoveTargetsForBattle({
        move: moveToUse,
        attackerRefId,
        attackerRank: effectiveAttacker.rank,
        primaryTargetId: defenderRefId,
        manualTargetIds,
        sides: battleSides,
        combatantsById,
        speciesById: data.speciesMap,
        activeRedirections,
      });
      const baseCandidateTargetIds =
        targetRes.targetRefIds.length > 0
          ? targetRes.targetRefIds
          : defenderRefId
            ? [defenderRefId]
            : [];
      let candidateTargetIds = baseCandidateTargetIds;
      let shatteredSelectedTargetId: string | null = null;
      if (activeBattlefield.envChallenge === 'shattered-world') {
        const shatteredCandidates = Array.from(
          new Set([
            ...battleSides.allActiveIds,
            ...(attackerRefId ? [attackerRefId] : []),
            ...(defenderRefId ? [defenderRefId] : []),
          ]),
        ).filter((refId) => {
          const mon = combatantsById[refId];
          return Boolean(mon && mon.currentHp > 0);
        });
        const shatteredRes = resolveShatteredWorldRandomTarget(
          activeBattlefield.envChallenge,
          shatteredCandidates,
          Math.random,
          {
            masterOverride: Boolean(
              masterBattleOptions?.allowFreeTransformations,
            ),
            manualTarget: baseCandidateTargetIds[0] ?? defenderRefId ?? undefined,
          },
        );
        if (shatteredRes.randomized && shatteredRes.target) {
          shatteredSelectedTargetId = shatteredRes.target;
          candidateTargetIds = [shatteredRes.target];
          const chosenName =
            combatantsById[shatteredRes.target]?.nickname ?? shatteredRes.target;
          logCombatEvent(
            'info',
            `🌀 ${
              shatteredRes.warningIt ??
              'Mondo Infranto: bersaglio scelto casualmente.'
            } → ${chosenName}`,
          );
        } else if (shatteredRes.warningIt) {
          logCombatEvent('info', `🌀 ${shatteredRes.warningIt}`);
        }
      }
      const reactionTargetIds = candidateTargetIds.filter((tId) => {
        if (!tId || tId === attackerRefId) return false;
        const mon = combatantsById[tId];
        return Boolean(mon && mon.currentHp > 0);
      });

      const reactionActivePokemon = collectActiveBattlefieldPokemon({
        allActiveIds: battleSides.allActiveIds,
        combatantsById,
        fallback: [effectiveAttacker, ...(defender ? [defender] : [])],
      });
      const effectiveReactionWeather = getEffectiveWeatherForPokemon(
        activeWeather,
        {
          subject: effectiveAttacker,
          activePokemon: reactionActivePokemon,
          itemsMap: data.itemsMap,
          masterOverride: Boolean(
            masterBattleOptions?.allowFreeTransformations,
          ),
        },
      );
      const effectiveReactionMoveAccuracy = resolveMoveWeatherAccuracy(
        moveToUse,
        effectiveReactionWeather,
      );

      if (
        reactionTargetIds.length >= 2 ||
        (battleSides.format !== '1v1' && reactionTargetIds.length >= 1)
      ) {
        const batch = createPendingReactionBatch({
          attackerRefId,
          attackerName: effectiveAttacker.nickname,
          moveId: moveToUse.id,
          moveName: moveToUse.nameIt,
          moveTarget: moveToUse.target,
          accuracySuccesses: acc.netSuccesses,
          isNeverMiss: effectiveReactionMoveAccuracy.neverMiss,
          targets: reactionTargetIds.map((tId) => {
            const mon = combatantsById[tId];
            const isRedirectedTarget =
              Boolean(targetRes.redirection?.redirected) &&
              targetRes.redirection?.effectiveTargetId === tId;
            return {
              defenderRefId: tId,
              defenderOwnerId: combatantOwnerById[tId] ?? 'wild',
              defenderName: mon?.nickname ?? tId,
              ...(isRedirectedTarget && targetRes.redirection?.originalTargetId
                ? { redirectedFromRefId: targetRes.redirection.originalTargetId }
                : {}),
            };
          }),
        });
        const batchPrompts = rollUsedZMove
          ? batch.prompts.map((p) => ({ ...p, isZMove: true }))
          : batch.prompts;
        const targetNamesText = batchPrompts
          .map((p) => p.defenderName)
          .join(', ');
        const batchLogEntry = {
          kind: 'reaction' as const,
          text: `🛡️ Reazioni in parallelo aperte per ${targetNamesText} su ${moveToUse.nameIt} (${
            effectiveReactionMoveAccuracy.neverMiss
              ? 'colpo sicuro'
              : `${acc.netSuccesses} succ.`
          }).`,
        };
        if (isLive) {
          void setRoomPendingReactions(batchPrompts, batchLogEntry);
        } else {
          setArenaPendingReactions(batchPrompts, batchLogEntry);
        }
      } else {
        const singleTargetRefId =
          shatteredSelectedTargetId !== null
            ? shatteredSelectedTargetId
            : defenderRefId;
        const singleTargetMon = singleTargetRefId
          ? (combatantsById[singleTargetRefId] ??
            (singleTargetRefId === defenderRefId ? defender : null))
          : null;
        if (
          singleTargetMon &&
          singleTargetMon.currentHp > 0 &&
          singleTargetRefId &&
          attackerRefId !== singleTargetRefId
        ) {
          const basePrompt = createPendingReactionPrompt({
            attackerRefId,
            attackerName: effectiveAttacker.nickname,
            defenderRefId: singleTargetRefId,
            defenderOwnerId: isLive
              ? ((singleTargetRefId === defenderRefId
                  ? defenderCombatant?.ownerId
                  : undefined) ??
                  combatantOwnerById[singleTargetRefId] ??
                  'wild')
              : (combatantOwnerById[singleTargetRefId] ?? 'wild'),
            defenderName: singleTargetMon.nickname,
            moveId: moveToUse.id,
            moveName: moveToUse.nameIt,
            accuracySuccesses: acc.netSuccesses,
            isNeverMiss: effectiveReactionMoveAccuracy.neverMiss,
          });
          const prompt = rollUsedZMove
            ? { ...basePrompt, isZMove: true }
            : basePrompt;
          const promptLogText = formatPendingReactionPromptLog(prompt);
          if (isLive) {
            void setRoomPendingReaction(prompt, {
              kind: 'reaction',
              text: promptLogText,
            });
          } else {
            setArenaPendingReaction(prompt);
            appendCombatLog('reaction', promptLogText);
          }
        }
      }
    }
  };

  const handleRollDamageOnly = () => {
    if (
      !attacker ||
      !attackerSpecies ||
      !defender ||
      !defenderSpecies ||
      !selectedMove
    ) {
      return;
    }
    const zTrainerId =
      (attackerRefId ? combatantOwnerById?.[attackerRefId] : undefined) ??
      (isLive ? (roomPlayerId ?? undefined) : 'local-player');
    const allowFree = Boolean(masterBattleOptions?.allowFreeTransformations);
    const zRes = useZMoveNext
      ? activateZMove(activeBattlefield.attackerTransform, {
          pokemon: attacker,
          ...(trainer ? { trainer } : {}),
          zMoveUsedToday: Boolean(trainer?.zMoveUsedToday),
          battlefield: activeBattlefield,
          trainerId: zTrainerId,
          allowFree,
        })
      : null;
    const consumedZMove = Boolean(zRes?.ok);
    if (zRes && !zRes.ok) {
      setUseZMoveNext(false);
      logCombatEvent('info', zRes.messageIt);
    }
    const attackerForDamage =
      consumedZMove && zRes?.updatedPokemon ? zRes.updatedPokemon : attacker;
    if (
      consumedZMove &&
      zRes &&
      zRes.pokemonWillSpent > 0 &&
      zRes.updatedPokemon &&
      attackerRefId
    ) {
      replaceCombatantPokemon(attackerRefId, zRes.updatedPokemon);
    }
    if (consumedZMove && zRes && updateTrainer) {
      const trainerPatch: Partial<Trainer> = { zMoveUsedToday: true };
      if (
        zRes.trainerWillSpent > 0 &&
        typeof zRes.updatedTrainer?.currentWill === 'number'
      ) {
        trainerPatch.currentWill = zRes.updatedTrainer.currentWill;
      }
      updateTrainer(trainerPatch);
    }
    if (consumedZMove && zRes?.warningIt) {
      logCombatEvent('info', zRes.warningIt);
    }
    const dmg = rollDamage(
      {
        attacker: attackerForDamage,
        attackerSpecies,
        defender,
        defenderSpecies,
        move: selectedMove,
        defenseMode: activeDefenseMode,
        isCriticalHit: effectiveAccuracyResult?.isCriticalHit ?? false,
        attackerModifiers: activeArena.attackerModifiers,
        defenderModifiers: activeArena.defenderModifiers,
        ignoredPainSuccesses: attackerIgnoredPain,
        holdBackHalf: effectiveHoldBackHalf,
        useSheerForce: effectiveUseSheerForce,
        shieldReduction: effectiveShieldActive
          ? getDefenderShieldReduction(defender, data.movesMap)
          : 0,
        weather: activeWeather,
        terrain: activeBattlefield.terrain,
        defenderScreens: activeBattlefield.defenderScreens,
        attackerTransform: activeBattlefield.attackerTransform,
        defenderTransform: activeBattlefield.defenderTransform,
        useZMove: consumedZMove,
        defenderCover: activeBattlefield.defenderCover,
        envChallenge: activeBattlefield.envChallenge,
        itemsMap: data.itemsMap,
        activePokemon: collectActiveBattlefieldPokemon({
          allActiveIds: battleSides.allActiveIds,
          combatantsById,
          fallback: [attackerForDamage, defender],
        }),
      },
      data.typeChart,
    );
    const consumedTeraFirstMove = shouldConsumeTeraFirstMove({
      attackerTransform: activeBattlefield.attackerTransform,
      attackerSpecies,
      effectiveAttackerTypes: getEffectiveTypesWithEnvironment(
        attackerSpecies.types,
        activeBattlefield.envChallenge,
      ),
      move: selectedMove,
      effectiveMoveType: resolveEffectiveMoveTypeWithContext(
        selectedMove,
        buildBattleContext({
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          activeTransform: activeBattlefield.attackerTransform,
        }),
      ),
    });
    const usedMaxMoveOnDamageOnly = isMaxTransformation(
      activeBattlefield.attackerTransform,
    );
    if (consumedZMove || consumedTeraFirstMove || usedMaxMoveOnDamageOnly) {
      let nextAtkTransform: ActiveTransformation = consumedZMove && zRes
        ? zRes.transform
        : (activeBattlefield.attackerTransform ?? createEmptyTransformation());
      if (consumedZMove) {
        setUseZMoveNext(false);
      }
      if (consumedTeraFirstMove) {
        nextAtkTransform = markTeraFirstMoveUsed(nextAtkTransform);
      }
      if (usedMaxMoveOnDamageOnly) {
        nextAtkTransform = markMaxMoveUsedThisRound(nextAtkTransform);
      }
      const transformPatch: Partial<BattlefieldState> =
        buildCombatantTransformPatch({
          battlefield: activeBattlefield,
          slot: 'attacker',
          refId: attackerRefId,
          transform: nextAtkTransform,
          trainerId: zTrainerId,
        });
      if (isLive) {
        void updateRoomBattlefield(transformPatch);
      } else {
        updateArenaBattlefield(transformPatch);
      }
    }
    setPostMoveAppliedForRoll(false);
    setHitResolved(false);
    patchLiveBattle({
      damageResult: dmg,
      damageApplied: false,
      effectsApplied: false,
      hitResolved: false,
    });
    const dmgNotes = [
      ...(consumedZMove ? ['✨ MOSSA Z!'] : []),
      dmg.contactAbilityNote,
      dmg.lifeOrbNote,
      dmg.shellBellNote,
    ].filter(Boolean);
    logCombatEvent(
      'damage',
      `${selectedMove.nameIt} vs ${defender.nickname}: ${dmg.formulaSummaryText}${
        dmgNotes.length > 0 ? ` • ${dmgNotes.join(' • ')}` : ''
      }`,
    );
  };


  const handleApplyDamage = async () => {
    if (
      !defender ||
      !defenderRefId ||
      !defenderSpecies ||
      !effectiveDamageResult ||
      effectiveDamageApplied ||
      effectiveReactionResult?.succeeded
    ) {
      return;
    }
    const damageOpts = buildDamageApplicationOptions({
      attacker,
      move: selectedMove,
      damageResult: effectiveDamageResult,
      isZMove: Boolean(effectiveDamageResult.isZMove),
      masterOverride: Boolean(masterBattleOptions?.allowFreeTransformations),
      itemsMap: data.itemsMap,
    });
    const res = applyDamageToPokemon(
      defender,
      defenderSpecies,
      effectiveDamageResult.finalDamage,
      activeDefenseMode,
      damageOpts,
    );

    const extraNotes: string[] = [];
    if (res.survivalNoteIt) {
      extraNotes.push(res.survivalNoteIt);
    } else {
      if (res.sturdyTriggered) {
        extraNotes.push('resiste con 1 PS grazie a Vigore!');
      }
      if (res.focusSashTriggered) {
        extraNotes.push('resiste con 1 PS grazie al Focalnastro (consumato)!');
      }
    }
    if (damageOpts.isLethal && res.actualDamage > 0) {
      extraNotes.push(`+${res.actualDamage} Danni Letali`);
    }

    // Trigger defender held berry immediately after damage
    const defBerry = applyHeldBerryCheck(res.updatedPokemon, defenderSpecies);
    let nextDefender = defBerry.pokemon;
    if (defBerry.logText) {
      extraNotes.push(defBerry.logText);
    }

    let nextAttacker = attacker;
    let livePostRes: PostMoveEffectsResult | null = null;
    let liveExtraUpdatedPokemons: PokemonInstance[] = [];
    let livePendingPivotSwitch: Parameters<typeof setPendingPivotSwitch>[0] =
      null;
    let livePreparedPostMove = false;
    if (attacker && attackerRefId && attackerSpecies && selectedMove) {
      let attackerRecoil = 0;
      const lifeOrbRecoil = effectiveDamageResult.lifeOrbRecoilToAttacker ?? 0;
      if (lifeOrbRecoil > 0) {
        attackerRecoil += lifeOrbRecoil;
        extraNotes.push(`${attacker.nickname} −${lifeOrbRecoil} PS (Assorbisfera)`);
      }
      const contactRecoil = effectiveDamageResult.contactRecoilToAttacker ?? 0;
      if (contactRecoil > 0) {
        attackerRecoil += contactRecoil;
        const contactReason =
          effectiveDamageResult.contactAbilityNote ?? 'Danno da contatto';
        extraNotes.push(
          `${attacker.nickname} −${contactRecoil} PS (${contactReason})`,
        );
      }
      const moveRecoil = resolveMoveRecoilDamage({
        move: selectedMove,
        damageResult: effectiveDamageResult,
        attacker: nextAttacker ?? attacker,
        activePokemon: collectActiveBattlefieldPokemon({
          allActiveIds: battleSides.allActiveIds,
          combatantsById,
          fallback: [nextAttacker ?? attacker, nextDefender],
        }),
      });
      if (moveRecoil.recoilDamage > 0) {
        attackerRecoil += moveRecoil.recoilDamage;
      }
      if (moveRecoil.notes.length > 0) {
        extraNotes.push(...moveRecoil.notes);
      }
      if (attackerRecoil > 0 && nextAttacker) {
        nextAttacker = {
          ...nextAttacker,
          currentHp: Math.max(0, nextAttacker.currentHp - attackerRecoil),
        };
        const atkBerry = applyHeldBerryCheck(nextAttacker, attackerSpecies);
        nextAttacker = atkBerry.pokemon;
        if (atkBerry.logText) {
          extraNotes.push(atkBerry.logText);
        }
      }

      // Automatic post-move effects (Drain, Shell Bell, Weather, Terrain, Screens, Hazards, Volatile Badges, Pivot)
      if (!postMoveAppliedForRoll) {
        if (isLive) {
          const post = preparePostMoveEffectsForLiveCommit(
            res.actualDamage,
            effectiveDamageResult.chanceResults,
            {
              currentAttacker: nextAttacker ?? attacker,
              currentDefender: nextDefender,
            },
          );
          livePostRes = post.postRes;
          liveExtraUpdatedPokemons = post.extraUpdatedPokemons;
          livePendingPivotSwitch = post.pendingPivotSwitch;
          livePreparedPostMove = Boolean(post.postRes);
          if (post.updatedAttacker) nextAttacker = post.updatedAttacker;
          if (post.updatedDefender) nextDefender = post.updatedDefender;
          extraNotes.push(...post.events);
        } else {
          const post = applyPostMoveEffectsUnified(
            res.actualDamage,
            effectiveDamageResult.chanceResults,
            {
              currentAttacker: nextAttacker ?? attacker,
              currentDefender: nextDefender,
            },
          );
          if (post.updatedAttacker) nextAttacker = post.updatedAttacker;
          if (post.updatedDefender) nextDefender = post.updatedDefender;
          extraNotes.push(...post.events);
        }
      }

      if (nextAttacker) {
        nextAttacker = clearFlinchAfterAction(nextAttacker);
      }

      // Shared post-hit held-item pipeline in local manual damage resolution
      if (!isLive) {
        const manualDmgItemRes = resolvePostHitHeldItemPipeline({
          attacker: nextAttacker ?? undefined,
          defender: nextDefender,
          attackerSpecies,
          move: selectedMove,
          damageTaken: res.actualDamage,
          currentRound: activeArena.round,
          attackerModifiers: activeArena.attackerModifiers,
          attackerChannels: activeArena.attackerModifierChannels,
          defenderModifiers: activeArena.defenderModifiers,
          defenderChannels: activeArena.defenderModifierChannels,
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          attackerTransform: activeBattlefield.attackerTransform,
          itemsMap: data.itemsMap,
          runDestinyKnot: false,
          runThroatSpray: true,
          runReactiveSwitch: res.actualDamage > 0 && nextDefender.currentHp > 0,
          runAttackerHerbs: true,
          runDefenderHerbs: true,
        });
        if (manualDmgItemRes.updatedAttacker) {
          nextAttacker = manualDmgItemRes.updatedAttacker;
        }
        if (manualDmgItemRes.updatedDefender) {
          nextDefender = manualDmgItemRes.updatedDefender;
        }
        if (manualDmgItemRes.throatSprayTriggered) {
          applyArenaMoveStatChange('attacker', 'special', 1);
        }
        for (const key of manualDmgItemRes.attackerWhiteHerbClearedChannels) {
          setArenaModifier(
            'attacker',
            key,
            manualDmgItemRes.attackerModifiers[key] ?? 0,
          );
        }
        for (const key of manualDmgItemRes.defenderWhiteHerbClearedChannels) {
          setArenaModifier(
            'defender',
            key,
            manualDmgItemRes.defenderModifiers[key] ?? 0,
          );
        }
        if (manualDmgItemRes.notes.length > 0) {
          extraNotes.push(...manualDmgItemRes.notes);
        }
        if (nextAttacker && nextAttacker !== attacker) {
          replaceCombatantPokemon(attackerRefId, nextAttacker);
        }
      }
    }

    const damageLogText = `${defender.nickname} subisce ${res.actualDamage} ${
      res.actualDamage === 1 ? 'danno' : 'danni'
    } (${nextDefender.currentHp} PS rimasti)${
      res.fainted ? ' — KO!' : ''
    }${extraNotes.length > 0 ? ` • ${extraNotes.join(' • ')}` : ''}.`;

    if (isLive) {
      const attackerNeedsCommit = Boolean(
        nextAttacker &&
          (nextAttacker !== attacker ||
            livePostRes?.attackerSelfHpCost ||
            livePostRes?.createsSubstitute ||
            livePostRes?.triggersPerishSong ||
            livePostRes?.triggersTransform ||
            livePostRes?.clearAttackerTrapped ||
            livePostRes?.clearAttackerLeechSeed),
      );
      const commitRes = await commitHitResolutionUnified({
        ...(attackerNeedsCommit && nextAttacker
          ? { attackerPokemon: nextAttacker }
          : {}),
        defenderPokemon: nextDefender,
        ...(liveExtraUpdatedPokemons.length > 0
          ? { extraUpdatedPokemons: liveExtraUpdatedPokemons }
          : {}),
        clearPendingReaction: true,
        logEntries: [buildCombatLogEntry('damage', damageLogText, '-dmg')],
        ...(livePostRes?.nextWeather ? { weather: livePostRes.nextWeather } : {}),
        ...(livePostRes ? { postMoveEffects: livePostRes } : {}),
        liveBattlePatch: { damageApplied: true },
        ...(selectedMove ? { move: selectedMove } : {}),
        netDamage: res.actualDamage,
        defenderHpBeforeHit: defender.currentHp,
        ...(attackerDerived ? { attackerMaxHp: attackerDerived.maxHp } : {}),
        ...(attackerSpecies ? { attackerSpecies } : {}),
        defenderSpecies,
        defenseMode: activeDefenseMode,
        attackerSide: 'attacker',
        itemsMap: data.itemsMap,
      });
      if (!commitRes.ok) {
        return;
      }
      if (livePendingPivotSwitch) {
        setPendingPivotSwitch(livePendingPivotSwitch);
      }
      if (livePreparedPostMove) {
        setPostMoveAppliedForRoll(true);
      }
      return;
    }

    replaceCombatantPokemon(defenderRefId, nextDefender);
    patchLiveBattle({ damageApplied: true });
    clearActivePendingReaction();

    logCombatEvent('damage', damageLogText);
  };

  const handleApplyMoveEffects = async () => {
    if (
      !attacker ||
      !attackerRefId ||
      !attackerSpecies ||
      !defender ||
      !defenderRefId ||
      !defenderSpecies ||
      !selectedMove ||
      effectiveEffectsApplied
    ) {
      return;
    }

    const appliedNotes: string[] = [];

    // Deduct Will Point if not already deducted during accuracy roll
    let currentAttacker = attacker;
    let currentDefender = defender;
    let attackerChanged = false;
    let defenderChanged = false;
    const initialDefenderInfatuatedForFx = Boolean(
      defender.isInfatuated ||
        defender.statuses.some((s) => s.id === 'infatuation'),
    );

    // Corebook v3.0 ITA [p. 552]: Accendilotta (Stance Change) pre-mossa condivisa
    const fxStanceRes = resolvePreMoveStancePipeline({
      attacker: currentAttacker,
      move: selectedMove,
      currentRound: activeArena.round,
      masterOverride: Boolean(masterBattleOptions?.allowFreeTransformations),
    });
    if (fxStanceRes.changed) {
      currentAttacker = fxStanceRes.updatedAttacker;
      attackerChanged = true;
    }
    if (fxStanceRes.notes.length > 0) {
      appliedNotes.push(...fxStanceRes.notes);
    }

    if (selectedMove.costsWillPoint && !willSpentForRoll) {
      const willRes = resolveWillPointOnAccuracy({
        pokemon: currentAttacker,
        move: selectedMove,
        accuracySucceeded: effectiveAccuracyResult
          ? effectiveAccuracyResult.hit
          : true,
        alreadySpent: willSpentForRoll,
      });
      if (willRes.spent) {
        currentAttacker = willRes.updatedPokemon;
        attackerChanged = true;
        setWillSpentForRoll(true);
      }
      if (willRes.noteIt) {
        appliedNotes.push(willRes.noteIt);
      }
    }

    // Choice lock if user applied Support move directly without rolling accuracy
    const atkHeldMeta = getHeldItemBattleMetadata(
      currentAttacker.heldItem,
      data.itemsMap,
    );
    if (atkHeldMeta.isChoiceItem && !currentAttacker.choiceLockedMoveId) {
      currentAttacker = {
        ...currentAttacker,
        choiceLockedMoveId: selectedMove.id,
      };
      attackerChanged = true;
    }

    // Corebook v3.0 ITA [p. 617]: Max Moves suppress base move secondary effects
    // (healing, base stat changes, guaranteed statuses, chance effects); only Max Move
    // post-effects and defender contact abilities apply.
    const attackerIsMaxForEffects = isMaxTransformation(
      activeBattlefield.attackerTransform,
    );

    // Healing move (Corebook v3.0 ITA [p. 77, 82, 484, 487, 512, 528]: 3 HP/Round cap + Cura Completa exception)
    if (attackerDerived && !attackerIsMaxForEffects) {
      const healRes = applyMoveHealing({
        pokemon: currentAttacker,
        maxHp: attackerDerived.maxHp,
        move: selectedMove,
        context: buildBattleContext({
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          timeOfDay: activeSceneClock?.timeOfDay,
        }),
        sourceLabelIt: selectedMove.nameIt,
      });
      if (healRes.updatedPokemon !== currentAttacker) {
        currentAttacker = healRes.updatedPokemon;
        attackerChanged = true;
      }
      if (healRes.noteIt) {
        appliedNotes.push(healRes.noteIt);
      }
    }

    // Local simulation state for batching stat changes in live mode while preserving exact Italian log notes
    const pendingAttackerStatChanges: Partial<StatModifiers> = {};
    const pendingDefenderStatChanges: Partial<StatModifiers> = {};
    const simAtkMods: StatModifiers = { ...activeArena.attackerModifiers };
    const simDefMods: StatModifiers = { ...activeArena.defenderModifiers };
    const simAtkChannels: DetailedStatModifiers = {
      ...(activeArena.attackerModifierChannels ?? {}),
    };
    const simDefChannels: DetailedStatModifiers = {
      ...(activeArena.defenderModifierChannels ?? {}),
    };

    const applyStatChangeUnified = async (
      side: 'attacker' | 'defender',
      stat: keyof StatModifiers,
      delta: number,
    ) => {
      if (isLive) {
        const mods = side === 'attacker' ? simAtkMods : simDefMods;
        const channels = side === 'attacker' ? simAtkChannels : simDefChannels;
        const pending =
          side === 'attacker'
            ? pendingAttackerStatChanges
            : pendingDefenderStatChanges;
        const simRes = applyNonStackingStatChange(
          channels,
          stat,
          delta,
          mods[stat] ?? 0,
        );
        if (simRes.next[stat]) {
          channels[stat] = simRes.next[stat];
        }
        mods[stat] = simRes.netValue;
        const prevPending = pending[stat];
        if (
          prevPending === undefined ||
          Math.abs(delta) > Math.abs(prevPending)
        ) {
          pending[stat] = delta;
        }
        return {
          changed: simRes.changed,
          netValue: simRes.netValue,
          buff: simRes.buff,
          debuff: simRes.debuff,
        };
      }
      return applyArenaMoveStatChange(side, stat, delta);
    };

    const attackDodged = Boolean(effectiveReactionResult?.succeeded);
    const shieldNegatedEffects =
      !attackDodged &&
      (activePendingReactions ?? []).some(
        (r) =>
          r.defenderRefId === defenderRefId &&
          r.status === 'resolved' &&
          doesReactionSummaryNegateAdditionalEffects(
            r.reactionSummary ?? r.resolvedSummary,
          ),
      );
    const defenderBlockedByShieldEffects = attackDodged || shieldNegatedEffects;
    if (shieldNegatedEffects) {
      appliedNotes.push(
        `🛡️ Lo Scudo di ${defender.nickname} nega gli effetti aggiuntivi di ${selectedMove.nameIt}!`,
      );
    }
    const bypassSubstituteForMove = selectedMove
      ? doesMoveBypassSubstitute(
          selectedMove,
          attacker ?? undefined,
          attacker ? getEffectiveAbilityId(attacker) : undefined,
        )
      : false;
    const defenderProtectedBySub =
      (currentDefender.substituteHp ?? 0) > 0 && !bypassSubstituteForMove;
    const fxMasterOverride = Boolean(
      masterBattleOptions?.allowFreeTransformations,
    );
    const defenderPowderCheck =
      selectedMove.isPowder && !defenderBlockedByShieldEffects
        ? checkPowderMoveImmunity(currentDefender, defenderSpecies, {
            activeTransform: activeBattlefield.defenderTransform,
            attacker: currentAttacker,
            itemsMap: data.itemsMap,
            masterOverride: fxMasterOverride,
            targetName: defender.nickname,
          })
        : null;
    let powderNoteEmitted = false;
    const emitPowderNoteOnce = (note?: string) => {
      if (!note || powderNoteEmitted) return;
      powderNoteEmitted = true;
      appliedNotes.push(note);
    };
    let destinyKnotHandledInFx = false;
    const tryReflectInfatuationInFx = (logText?: string) => {
      if (destinyKnotHandledInFx) return;
      const dkApplied = applyDestinyKnotReflectionToAttacker({
        attacker: currentAttacker,
        defender: currentDefender,
        attackerSpecies,
        attackerTransform: activeBattlefield.attackerTransform,
        weather: activeWeather,
        terrain: activeBattlefield.terrain,
        itemsMap: data.itemsMap,
        masterOverride: fxMasterOverride,
        logText,
      });
      if (dkApplied.attempted) {
        destinyKnotHandledInFx = true;
      }
      if (dkApplied.reflected) {
        currentAttacker = dkApplied.updatedAttacker;
        attackerChanged = true;
      }
      if (dkApplied.noteIt) {
        appliedNotes.push(dkApplied.noteIt);
      }
    };

    // Stat changes (non-stacking per Corebook ITA pp. 78-79)
    if (selectedMove.statChanges && !attackerIsMaxForEffects) {
      for (const sc of selectedMove.statChanges) {
        const side = sc.target === 'self' ? 'attacker' : 'defender';
        if (
          side === 'defender' &&
          (defenderBlockedByShieldEffects || defenderProtectedBySub)
        ) {
          if (defenderProtectedBySub && !defenderBlockedByShieldEffects) {
            appliedNotes.push(
              `Il Sostituto di ${defender.nickname} blocca la variazione di statistica.`,
            );
          }
          continue;
        }
        if (side === 'defender' && defenderPowderCheck?.blocked) {
          emitPowderNoteOnce(defenderPowderCheck.reasonIt);
          continue;
        }
        if (side === 'defender' && defenderPowderCheck?.warningIt) {
          emitPowderNoteOnce(defenderPowderCheck.warningIt);
        }
        const delta = resolveCrescitaStatDelta(
          selectedMove.id,
          sc.delta,
          activeWeather,
        );
        const res = await applyStatChangeUnified(side, sc.stat, delta);
        const targetName =
          side === 'attacker' ? attacker.nickname : defender.nickname;
        const statLabel = MODIFIER_LABELS_IT[sc.stat];
        if (!res.changed) {
          appliedNotes.push(
            `${targetName}: ${statLabel} (${
              delta > 0 ? `+${delta}` : delta
            } già attivo, non cumulabile)`,
          );
        } else {
          const splitNote =
            res.buff > 0 && res.debuff > 0
              ? ` [↑${res.buff}/↓${res.debuff}]`
              : '';
          appliedNotes.push(
            `${targetName}: ${statLabel} ora ${
              res.netValue > 0 ? `+${res.netValue}` : res.netValue
            }${splitNote}`,
          );
        }
      }
    }

    // Guaranteed status
    if (
      selectedMove.guaranteedStatus &&
      !defenderBlockedByShieldEffects &&
      !attackerIsMaxForEffects
    ) {
      if (defenderProtectedBySub) {
        appliedNotes.push(`Il Sostituto di ${defender.nickname} blocca lo stato.`);
      } else if (defenderPowderCheck?.blocked) {
        emitPowderNoteOnce(defenderPowderCheck.reasonIt);
      } else {
        if (defenderPowderCheck?.warningIt) {
          emitPowderNoteOnce(defenderPowderCheck.warningIt);
        }
        const isRestMove =
          selectedMove.id.trim().toLowerCase() === 'riposo' ||
          selectedMove.nameIt.trim().toLowerCase() === 'riposo';
        const res = applyStatusEffect(
          currentDefender,
          defenderSpecies,
          selectedMove.guaranteedStatus,
          buildBattleContext({
            terrain: activeBattlefield.terrain,
            weather: activeWeather,
            activeTransform: activeBattlefield.defenderTransform,
            attackerAbility: currentAttacker,
            itemsMap: data.itemsMap,
            sourcePokemon: currentAttacker,
            ...(isRestMove && selectedMove.guaranteedStatus === 'sleep'
              ? { fromRest: true }
              : {}),
          }),
        );
        if (res.blockedReason) {
          appliedNotes.push(res.blockedReason);
        } else {
          const defBerry = applyHeldBerryCheck(
            res.updatedPokemon,
            defenderSpecies,
          );
          currentDefender = defBerry.pokemon;
          defenderChanged = true;
          appliedNotes.push(
            `${defender.nickname} ora ha ${STATUS_LABELS_IT[res.appliedId!]}`,
          );
          if (defBerry.logText) appliedNotes.push(defBerry.logText);
          if (res.reflectedInfatuation) {
            tryReflectInfatuationInFx(res.reflectedInfatuationLogIt);
          }
        }
      }
    }

    // Triggered Chance Effects
    if (effectiveDamageResult && !attackDodged) {
      for (const ch of attackerIsMaxForEffects
        ? []
        : effectiveDamageResult.chanceResults) {
        if (!ch.roll.triggered) continue;
        if (ch.status === 'flinch') {
          if (shieldNegatedEffects || defenderProtectedBySub) {
            continue;
          }
          if (defenderPowderCheck?.blocked) {
            emitPowderNoteOnce(defenderPowderCheck.reasonIt);
            continue;
          }
          if (defenderPowderCheck?.warningIt) {
            emitPowderNoteOnce(defenderPowderCheck.warningIt);
          }
          if (!currentDefender.flinched && !currentDefender.flinchedThisRound) {
            currentDefender = applyVolatileBadges(currentDefender, {
              flinched: true,
            });
            defenderChanged = true;
            if (!postMoveAppliedForRoll) {
              appliedNotes.push(`${defender.nickname} tentenna!`);
            }
          }
        } else if (ch.status) {
          if (shieldNegatedEffects || defenderProtectedBySub) {
            continue;
          }
          if (defenderPowderCheck?.blocked) {
            emitPowderNoteOnce(defenderPowderCheck.reasonIt);
            continue;
          }
          if (defenderPowderCheck?.warningIt) {
            emitPowderNoteOnce(defenderPowderCheck.warningIt);
          }
          const res = applyStatusEffect(
            currentDefender,
            defenderSpecies,
            ch.status,
            buildBattleContext({
              terrain: activeBattlefield.terrain,
              weather: activeWeather,
              activeTransform: activeBattlefield.defenderTransform,
              attackerAbility: currentAttacker,
              itemsMap: data.itemsMap,
              sourcePokemon: currentAttacker,
            }),
          );
          if (res.blockedReason) {
            appliedNotes.push(res.blockedReason);
          } else {
            const defBerry = applyHeldBerryCheck(
              res.updatedPokemon,
              defenderSpecies,
            );
            currentDefender = defBerry.pokemon;
            defenderChanged = true;
            appliedNotes.push(
              `${defender.nickname} subisce ${STATUS_LABELS_IT[res.appliedId!]}${
                res.immediateDamage > 0
                  ? ` (−${res.immediateDamage} PS)`
                  : ''
              }`,
            );
            if (defBerry.logText) appliedNotes.push(defBerry.logText);
            if (res.reflectedInfatuation) {
              tryReflectInfatuationInFx(res.reflectedInfatuationLogIt);
            }
          }
        }

        const chanceStatChanges = normalizeChanceStatChanges(ch);
        for (const sc of chanceStatChanges) {
          const isSelfTarget = sc.target === 'self';
          if (!isSelfTarget && (shieldNegatedEffects || defenderProtectedBySub)) {
            continue;
          }
          if (!isSelfTarget && defenderPowderCheck?.blocked) {
            emitPowderNoteOnce(defenderPowderCheck.reasonIt);
            continue;
          }
          if (!isSelfTarget && defenderPowderCheck?.warningIt) {
            emitPowderNoteOnce(defenderPowderCheck.warningIt);
          }
          const side = isSelfTarget ? 'attacker' : 'defender';
          const res = await applyStatChangeUnified(side, sc.stat, sc.delta);
          const targetName =
            side === 'attacker' ? attacker.nickname : defender.nickname;
          const statLabel = MODIFIER_LABELS_IT[sc.stat];
          if (!res.changed) {
            appliedNotes.push(
              `${targetName}: ${statLabel} (già attivo, non cumulabile)`,
            );
          } else {
            const splitNote =
              res.buff > 0 && res.debuff > 0
                ? ` [↑${res.buff}/↓${res.debuff}]`
                : '';
            appliedNotes.push(
              `${ch.descriptionIt} → ${targetName} ${statLabel} ora ${
                res.netValue > 0 ? `+${res.netValue}` : res.netValue
              }${splitNote}`,
            );
          }
        }
      }

      if (effectiveDamageResult.staticAbilityRoll?.triggered) {
        const res = applyStatusEffect(
          currentAttacker,
          attackerSpecies,
          'paralysis',
          buildBattleContext({
            terrain: activeBattlefield.terrain,
            weather: activeWeather,
            activeTransform: activeBattlefield.attackerTransform,
            attackerAbility: currentDefender,
            itemsMap: data.itemsMap,
            sourcePokemon: currentDefender,
          }),
        );
        if (res.blockedReason) {
          appliedNotes.push(res.blockedReason);
        } else {
          const atkBerry = applyHeldBerryCheck(
            res.updatedPokemon,
            attackerSpecies,
          );
          currentAttacker = atkBerry.pokemon;
          attackerChanged = true;
          appliedNotes.push(
            `Statico di ${defender.nickname} paralizza ${attacker.nickname}!`,
          );
          if (atkBerry.logText) appliedNotes.push(atkBerry.logText);
        }
      }
    }

    // Automatic post-move effects (for Support moves or when Damage wasn't applied first)
    let livePostRes: PostMoveEffectsResult | null = null;
    let liveExtraUpdatedPokemons: PokemonInstance[] = [];
    let livePendingPivotSwitch: Parameters<typeof setPendingPivotSwitch>[0] =
      null;
    let livePreparedPostMove = false;
    if (!postMoveAppliedForRoll) {
      if (isLive) {
        const post = preparePostMoveEffectsForLiveCommit(
          0,
          effectiveDamageResult?.chanceResults,
          {
            currentAttacker,
            currentDefender,
          },
        );
        livePostRes = post.postRes;
        liveExtraUpdatedPokemons = post.extraUpdatedPokemons;
        livePendingPivotSwitch = post.pendingPivotSwitch;
        livePreparedPostMove = Boolean(post.postRes);
        if (post.updatedAttacker && post.updatedAttacker !== currentAttacker) {
          currentAttacker = post.updatedAttacker;
          attackerChanged = true;
        }
        if (post.updatedDefender && post.updatedDefender !== currentDefender) {
          currentDefender = post.updatedDefender;
          defenderChanged = true;
        }
        appliedNotes.push(...post.events);
      } else {
        const post = applyPostMoveEffectsUnified(
          0,
          effectiveDamageResult?.chanceResults,
          {
            currentAttacker,
            currentDefender,
          },
        );
        if (post.updatedAttacker && post.updatedAttacker !== currentAttacker) {
          currentAttacker = post.updatedAttacker;
          attackerChanged = true;
        }
        if (post.updatedDefender && post.updatedDefender !== currentDefender) {
          currentDefender = post.updatedDefender;
          defenderChanged = true;
        }
        appliedNotes.push(...post.events);
      }
    }

    const clearedFlinch = clearFlinchAfterAction(currentAttacker);
    if (clearedFlinch !== currentAttacker) {
      currentAttacker = clearedFlinch;
      attackerChanged = true;
    }

    if (isLive) {
      const attackerNeedsCommit = Boolean(
        attackerChanged ||
          livePostRes?.attackerSelfHpCost ||
          livePostRes?.createsSubstitute ||
          livePostRes?.triggersPerishSong ||
          livePostRes?.triggersTransform ||
          livePostRes?.clearAttackerTrapped ||
          livePostRes?.clearAttackerLeechSeed,
      );
      const defenderNeedsCommit = Boolean(
        defenderChanged ||
          livePostRes?.defenderNeutralDamage ||
          livePostRes?.triggersPerishSong ||
          livePostRes?.triggersTransform ||
          livePostRes?.applyLeechSeedToDefender ||
          livePostRes?.applyCurseToDefender ||
          livePostRes?.markDefenderHitByCatastrofe ||
          livePostRes?.removeDefenderGroundImmunity,
      );
      const commitRes = await commitHitResolutionUnified({
        ...(attackerNeedsCommit ? { attackerPokemon: currentAttacker } : {}),
        ...(defenderNeedsCommit ? { defenderPokemon: currentDefender } : {}),
        ...(liveExtraUpdatedPokemons.length > 0
          ? { extraUpdatedPokemons: liveExtraUpdatedPokemons }
          : {}),
        clearPendingReaction: false,
        ...(appliedNotes.length > 0
          ? {
              logEntries: [
                buildCombatLogEntry('status', appliedNotes.join(' • '), '-fx'),
              ],
            }
          : {}),
        ...(livePostRes?.nextWeather ? { weather: livePostRes.nextWeather } : {}),
        ...(livePostRes ? { postMoveEffects: livePostRes } : {}),
        ...(Object.keys(pendingAttackerStatChanges).length > 0
          ? { attackerStatChanges: pendingAttackerStatChanges }
          : {}),
        ...(Object.keys(pendingDefenderStatChanges).length > 0
          ? { defenderStatChanges: pendingDefenderStatChanges }
          : {}),
        liveBattlePatch: { effectsApplied: true },
        move: selectedMove,
        ...(attackerDerived ? { attackerMaxHp: attackerDerived.maxHp } : {}),
        attackerSpecies,
        defenderSpecies,
        defenseMode: activeDefenseMode,
        attackerSide: 'attacker',
        itemsMap: data.itemsMap,
        defenderWasInfatuatedBefore:
          initialDefenderInfatuatedForFx || destinyKnotHandledInFx,
      });
      if (!commitRes.ok) {
        return;
      }
      if (livePendingPivotSwitch) {
        setPendingPivotSwitch(livePendingPivotSwitch);
      }
      if (livePreparedPostMove) {
        setPostMoveAppliedForRoll(true);
      }
      return;
    }

    // Shared post-hit held-item pipeline in local manual effects resolution
    const fxItemRes = resolvePostHitHeldItemPipeline({
      attacker: currentAttacker,
      defender: currentDefender,
      attackerSpecies,
      move: selectedMove,
      damageTaken: 0,
      currentRound: activeArena.round,
      defenderWasInfatuatedBefore: initialDefenderInfatuatedForFx,
      attackerModifiers: activeArena.attackerModifiers,
      attackerChannels: activeArena.attackerModifierChannels,
      defenderModifiers: activeArena.defenderModifiers,
      defenderChannels: activeArena.defenderModifierChannels,
      weather: activeWeather,
      terrain: activeBattlefield.terrain,
      attackerTransform: activeBattlefield.attackerTransform,
      itemsMap: data.itemsMap,
      runDestinyKnot: !destinyKnotHandledInFx,
      runThroatSpray: true,
      runReactiveSwitch: false,
      runAttackerHerbs: true,
      runDefenderHerbs: true,
    });
    if (fxItemRes.attackerChanged && fxItemRes.updatedAttacker) {
      currentAttacker = fxItemRes.updatedAttacker;
      attackerChanged = true;
    }
    if (fxItemRes.defenderChanged && fxItemRes.updatedDefender) {
      currentDefender = fxItemRes.updatedDefender;
      defenderChanged = true;
    }
    if (fxItemRes.throatSprayTriggered) {
      applyArenaMoveStatChange('attacker', 'special', 1);
    }
    for (const key of fxItemRes.attackerWhiteHerbClearedChannels) {
      setArenaModifier('attacker', key, fxItemRes.attackerModifiers[key] ?? 0);
    }
    for (const key of fxItemRes.defenderWhiteHerbClearedChannels) {
      setArenaModifier('defender', key, fxItemRes.defenderModifiers[key] ?? 0);
    }
    if (fxItemRes.notes.length > 0) {
      appliedNotes.push(...fxItemRes.notes);
    }

    if (attackerChanged) {
      replaceCombatantPokemon(attackerRefId, currentAttacker);
    }
    if (defenderChanged) {
      replaceCombatantPokemon(defenderRefId, currentDefender);
    }

    patchLiveBattle({ effectsApplied: true });
    if (appliedNotes.length > 0) {
      logCombatEvent('status', appliedNotes.join(' • '));
    }
  };



  // Corebook v3.0 ITA [p. 89, p. 90]: Attacco al Blocco di Ghiaccio (Pokémon Congelato o Alleato)
  const handleAttackFreezeIceBlock = (
    targetRefId: string,
    opts?: {
      moveOverride?: MoveData;
      rawDamageOverride?: number;
      overrideDisabledMove?: boolean;
    },
  ): FreezeIceBlockDamageResult | null => {
    const targetMon = combatantsById[targetRefId];
    const moveToUse = opts?.moveOverride ?? selectedMove;
    if (!targetMon || !attacker || !attackerSpecies || !moveToUse) {
      return null;
    }
    if (!targetMon.statuses.some((s) => s.id === 'frozen')) {
      return null;
    }

    const disabledCheck = checkDisabledMoveRestriction({
      pokemon: attacker,
      move: moveToUse,
      masterOverride: Boolean(opts?.overrideDisabledMove),
    });
    if (!disabledCheck.allowed) {
      logCombatEvent(
        'status',
        disabledCheck.softWarningIt ??
          `⚠️ Inibizione [p. 89]: ${attacker.nickname} non può usare ${moveToUse.nameIt}.`,
      );
      return null;
    }

    const effectiveMoveType = resolveEffectiveMoveTypeWithContext(
      moveToUse,
      buildBattleContext({
        weather: activeWeather,
        terrain: activeBattlefield.terrain,
        activeTransform: activeBattlefield.attackerTransform,
      }),
    );
    const breaksIce = /(scongel|sciogl|rompe il ghiaccio|frantuma)/i.test(
      moveToUse.effectIt ?? '',
    );
    const isInstantShatter =
      breaksIce ||
      effectiveMoveType === 'Fire' ||
      effectiveMoveType === 'Fight' ||
      effectiveMoveType === 'Rock' ||
      effectiveMoveType === 'Steel';

    const activeFieldPokemon = collectActiveBattlefieldPokemon({
      allActiveIds: battleSides.allActiveIds,
      combatantsById,
      fallback: [attacker, targetMon],
    });

    let incomingDamage = opts?.rawDamageOverride ?? 0;
    if (!isInstantShatter && opts?.rawDamageOverride === undefined) {
      const targetSp = data.speciesMap[targetMon.speciesId];
      if (moveToUse.category !== 'Support' && targetSp) {
        const dmgRoll = rollDamage(
          {
            attacker,
            attackerSpecies,
            defender: targetMon,
            defenderSpecies: targetSp,
            move: moveToUse,
            defenseMode: activeDefenseMode,
            actionNumber: effectiveAttackerActionNumber,
            attackerModifiers: activeArena.attackerModifiers,
            ignoredPainSuccesses: attackerIgnoredPain,
            weather: activeWeather,
            terrain: activeBattlefield.terrain,
            attackerTransform: activeBattlefield.attackerTransform,
            envChallenge: activeBattlefield.envChallenge,
            itemsMap: data.itemsMap,
            activePokemon: activeFieldPokemon,
          },
          data.typeChart,
        );
        incomingDamage = Math.max(1, dmgRoll.rolledSuccesses);
      }
    }

    const iceRes = resolveFreezeIceBlockDamage(targetMon, {
      incomingDamage,
      moveType: effectiveMoveType,
      breaksIce,
      weather: activeWeather,
      activePokemon: activeFieldPokemon,
    });

    replaceCombatantPokemon(targetRefId, iceRes.updatedPokemon);
    logCombatEvent(
      'status',
      `🧊 ${attacker.nickname} attacca il Blocco di Ghiaccio di ${targetMon.nickname} con ${moveToUse.nameIt}: ${iceRes.messageIt}`,
    );
    incrementCombatantActions(attackerRefId, 'attacker', 1);
    return iceRes;
  };

  return {
    resolveHitBusy,
    resolveHitError,
    clearResolveHitError,
    handleResolveHitOneTap,
    applyPostMoveEffectsUnified,
    handleRollAccuracy,
    handleRollDamageOnly,
    handleApplyDamage,
    handleApplyMoveEffects,
    handleAttackFreezeIceBlock,
  };
}
