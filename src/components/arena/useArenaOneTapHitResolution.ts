import {
  useRef,
  useState,
} from 'react';
import {
  activateZMove,
  applyDamageToPokemon,
  applyPerishSongToCombatant,
  applyTerrainActivationToCombatants,
  calculateDerivedStats,
  checkMaxMoveRoundLimit,
  checkPsychicTerrainMoveBlock,
  clearFlinchAfterAction,
  createEmptyTransformation,
  extractBatonPassPayload,
  getDefenderShieldReduction,
  getDynamaxMoveNameIt,
  getEffectiveAbilityId,
  getEffectiveTypesWithEnvironment,
  getMoveEffectivenessPreview,
  isMaxTransformation,
  markMaxMoveUsedThisRound,
  markTeraFirstMoveUsed,
  resolveContactStatusAbilities,
  resolveMoveRecoilDamage,
  resolveMoxieOnKo,
  resolvePostMoveEffects,
  resolveShatteredWorldRandomTarget,
  rollDamage,
  shouldConsumeTeraFirstMove,
  type DamageRollResult,
} from '../../engine';
import {
  checkDisabledMoveRestriction,
  doesReactionSummaryNegateAdditionalEffects,
  recordRechargeAction,
  resolveWillPointOnAccuracy,
} from '../../engine/arenaActionRules';
import {
  applyStatChangeToChannels,
  resolveCombatantModifierChannels,
  resolveTargetSecondaryEffects,
} from '../../engine/combatEffects';
import {
  resolvePostHitHeldItemPipeline,
  resolvePreMoveStancePipeline,
} from '../../engine/combatItemStancePipeline';
import {
  getHeldItemBattleMetadata,
  tryTriggerHeldBerry,
} from '../../engine/heldItems';
import {
  aggregateMultiTargetOutcome,
  detectRedirectionMoveEffect,
  evaluateMultiTargetBatchPlan,
  getAlliesOf,
  getCombatantSide,
  rollProgressiveMultiTargetDamage,
  type MultiTargetBatchEntry,
  type PerTargetOutcomeInput,
  type ProgressiveDamageTargetInput,
} from '../../engine/multiBattle';
import {
  type MultiTargetCombatHitPayload,
  type MultiTargetResolutionEntry,
} from '../../services/roomHelpers';
import { useRoomStore } from '../../store/useRoomStore';
import {
  type ArenaState,
  type BattleSide,
  type BattlefieldState,
  type CombatLogEntry,
  type DetailedStatModifiers,
  type PendingReactionPrompt,
  type PokemonInstance,
  type StatModifiers,
  type TargetRedirectionEffect,
  type Trainer,
  type WeatherId,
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
  buildDamageApplicationOptions,
  resolveTargetCombatContext,
  sanitizeTwoTurnState,
} from './helpers';
import {
  collectActiveBattlefieldPokemon,
  type ArenaDerivedState,
} from './useArenaDerivedState';

export interface DisabledMoveOverrideAuthorization {
  pokemonId: string;
  moveId: string;
  round: number;
}

export interface UseArenaOneTapHitResolutionParams {
  derived: ArenaDerivedState;
  authorizedDisabledMoveOverrideRef?: {
    current: DisabledMoveOverrideAuthorization | null;
  };
}

const DEFAULT_RESOLVE_HIT_ERROR_IT =
  'Impossibile applicare il colpo nella stanza live: nessuna modifica è stata salvata. Riprova.';

export function useArenaOneTapHitResolution({
  derived,
  authorizedDisabledMoveOverrideRef,
}: UseArenaOneTapHitResolutionParams) {
  const {
    data,
    trainer,
    updateTrainer,
    roomPlayerId,
    setWeather,
    commitMultiTargetCombatHit,
    commitRoomMultiTargetCombatHit,
    isLive,
    activeDefenseMode,
    activeWeather,
    activeSceneClock,
    activeArena,
    masterBattleOptions,
    activeBattlefield,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    activeTurnTracker,
    setPostMoveAppliedForRoll,
    hitChecklist,
    setHitResolved,
    willSpentForRoll,
    setWillSpentForRoll,
    setPendingPivotSwitch,
    setPendingEmergencyPivot,
    useZMoveNext,
    setUseZMoveNext,
    effectiveHoldBackHalf,
    effectiveUseSheerForce,
    effectiveShieldActive,
    effectiveAttackerInit,
    effectiveDefenderInit,
    effectiveAccuracyResult,
    effectiveReactionResult,
    effectiveDamageResult,
    attackerIgnoredPain,
    selectedMove,
    actionIncrementedForRoll,
    setActionIncrementedForRoll,
    setLastMultiHitSummary,
    combatantsById,
    combatantOwnerById,
    battleSides,
    activeRedirections,
    resolvedMoveTargets,
    activePendingReactions,
    attackerDerived,
    defenderDerived,
    buildCombatLogEntry,
    commitHitResolutionUnified,
    logCombatEvent,
    patchLiveBattle,
  } = derived;

  const applyHeldBerryWithUnnerve = (
    pokemon: PokemonInstance,
    species: typeof attackerSpecies,
    holderRefId: string,
    overrides?: Record<string, PokemonInstance>,
    masterOverride?: boolean,
  ): { pokemon: PokemonInstance; logText: string | null } => {
    if (!species) return { pokemon, logText: null };
    const holderSide = getCombatantSide(holderRefId, battleSides);
    const oppIds =
      holderSide === 'foe' ? battleSides.allySideIds : battleSides.foeSideIds;
    const opposingPokemon = oppIds
      .map((id) => overrides?.[id] ?? combatantsById[id])
      .filter((m): m is PokemonInstance => Boolean(m && m.currentHp > 0));
    const effectiveMasterOverride =
      masterOverride ?? Boolean(masterBattleOptions?.allowFreeTransformations);
    const berry = tryTriggerHeldBerry(
      pokemon,
      species,
      activeDefenseMode,
      data.itemsMap,
      {
        opposingPokemon,
        envChallenge: activeBattlefield.envChallenge,
        masterOverride: effectiveMasterOverride,
      },
    );
    return {
      pokemon: berry.triggered ? berry.updatedPokemon : pokemon,
      logText: berry.logText,
    };
  };

  const resolveHitInFlightRef = useRef(false);
  const [resolveHitBusy, setResolveHitBusy] = useState(false);
  const [resolveHitError, setResolveHitError] = useState<string | null>(null);
  const clearResolveHitError = () => setResolveHitError(null);

  const surfaceLiveCommitFailure = () => {
    const storeError = useRoomStore.getState().errorMessage?.trim();
    setResolveHitError(storeError || DEFAULT_RESOLVE_HIT_ERROR_IT);
  };

  const handleResolveHitOneTap = async () => {
    if (resolveHitInFlightRef.current) return;
    if (
      !attacker ||
      !attackerRefId ||
      !attackerSpecies ||
      !selectedMove ||
      !effectiveAccuracyResult?.hit
    ) {
      if (authorizedDisabledMoveOverrideRef) {
        authorizedDisabledMoveOverrideRef.current = null;
      }
      return;
    }

    // Corebook v3.0 ITA [p. 89]: Inibizione blocca la mossa indicata da disabledMoveId (salvo Override Master)
    const authorizedOverride = authorizedDisabledMoveOverrideRef?.current ?? null;
    const matchesAuthorizedOverride = Boolean(
      authorizedOverride &&
        authorizedOverride.pokemonId === attacker.instanceId &&
        authorizedOverride.moveId === selectedMove.id.trim().toLowerCase() &&
        authorizedOverride.round === activeArena.round,
    );
    const disabledOverrideActive = Boolean(
      masterBattleOptions?.allowFreeTransformations || matchesAuthorizedOverride,
    );
    const disabledCheck = checkDisabledMoveRestriction({
      pokemon: attacker,
      move: selectedMove,
      masterOverride: disabledOverrideActive,
    });
    if (!disabledCheck.allowed) {
      if (authorizedDisabledMoveOverrideRef) {
        authorizedDisabledMoveOverrideRef.current = null;
      }
      logCombatEvent(
        'status',
        disabledCheck.softWarningIt ??
          `⚠️ Inibizione [p. 89]: ${attacker.nickname} non può usare ${selectedMove.nameIt}.`,
      );
      return;
    }

    const psychicMoveBlock = checkPsychicTerrainMoveBlock(
      activeBattlefield.terrain,
      attacker,
      attackerSpecies,
      selectedMove,
      {
        activeTransform: activeBattlefield.attackerTransform,
        itemsMap: data.itemsMap,
        fieldContext: defender ? { opponents: [defender] } : undefined,
        masterOverride: disabledOverrideActive,
      },
    );
    if (psychicMoveBlock.blocked) {
      if (authorizedDisabledMoveOverrideRef) {
        authorizedDisabledMoveOverrideRef.current = null;
      }
      logCombatEvent(
        'status',
        `⚠️ ${
          psychicMoveBlock.blockedReason ??
          `Campo Psichico: ${attacker.nickname} non può usare ${selectedMove.nameIt} (usa Override Master per aggirare).`
        }`,
      );
      return;
    }

    const attackDodged = Boolean(effectiveReactionResult?.succeeded);
    setResolveHitError(null);
    resolveHitInFlightRef.current = true;
    setResolveHitBusy(true);
    try {
    const isSupportMove = selectedMove.category === 'Support';
    const attackerSide: BattleSide =
      getCombatantSide(attackerRefId, battleSides) ?? 'ally';

    // --- Blocco 2.4-C: Mosse di Redirezione (Sonoqui / Polverabbia / Fai da Scudo) ---
    const livingAlliesForGuard = getAlliesOf(attackerRefId, battleSides, false).filter(
      (id) => {
        const m = combatantsById[id];
        return Boolean(m && m.currentHp > 0);
      },
    );
    const preferredProtectedAllyId =
      resolvedMoveTargets?.targetRefIds.find((id) =>
        livingAlliesForGuard.includes(id),
      ) ?? livingAlliesForGuard[0];
    const detectedRedirection = detectRedirectionMoveEffect(
      selectedMove,
      attackerRefId,
      attackerSide,
      activeArena.round,
      preferredProtectedAllyId,
    );

    if (detectedRedirection) {
      let nextAtk: PokemonInstance = {
        ...attacker,
        statuses: [...attacker.statuses],
      };
      const notes: string[] = [];
      let redirWillSpent = false;
      if (
        hitChecklist.spendWillPoint &&
        selectedMove.costsWillPoint &&
        !willSpentForRoll
      ) {
        const willRes = resolveWillPointOnAccuracy({
          pokemon: nextAtk,
          move: selectedMove,
          accuracySucceeded: effectiveAccuracyResult
            ? effectiveAccuracyResult.hit
            : true,
          alreadySpent: willSpentForRoll,
        });
        if (willRes.spent) {
          nextAtk = willRes.updatedPokemon;
          redirWillSpent = true;
        }
        if (willRes.noteIt) notes.push(willRes.noteIt);
      }

      const nextRedirections: TargetRedirectionEffect[] = [
        ...activeRedirections.filter(
          (r) =>
            !(
              r.refId === detectedRedirection.refId &&
              r.kind === detectedRedirection.kind
            ),
        ),
        detectedRedirection,
      ];
      const protectedAllyName = detectedRedirection.protectedRefId
        ? combatantsById[detectedRedirection.protectedRefId]?.nickname
        : undefined;
      const redirLogText =
        detectedRedirection.kind === 'bodyguard'
          ? `🛡️ ${nextAtk.nickname} fa da scudo${
              protectedAllyName ? ` a ${protectedAllyName}` : ' alla squadra'
            } per questo Round!${notes.length > 0 ? ` • ${notes.join(' • ')}` : ''}`
          : `${
              detectedRedirection.kind === 'rage_powder' ? '🍄' : '📣'
            } ${nextAtk.nickname} (${detectedRedirection.sourceLabel}) attira tutti gli attacchi su di sé per questo Round!${
              notes.length > 0 ? ` • ${notes.join(' • ')}` : ''
            }`;

      const redirLiveBattlePatch = {
        damageApplied: true,
        effectsApplied: true,
        hitResolved: true,
      };

      const payload: MultiTargetCombatHitPayload = {
        attackerRefId,
        attackerOwnerId: combatantOwnerById[attackerRefId],
        updatedAttacker: nextAtk,
        targetResolutions: [],
        battlefieldPatch: { activeRedirections: nextRedirections },
        incrementAttackerActions: actionIncrementedForRoll ? 0 : 1,
        logEntries: [buildCombatLogEntry('status', redirLogText, '-redir')],
        ...(isLive ? { liveBattlePatch: redirLiveBattlePatch } : {}),
      };

      if (isLive) {
        const commitRes = await commitRoomMultiTargetCombatHit(payload);
        if (!commitRes) {
          surfaceLiveCommitFailure();
          return;
        }
      } else {
        commitMultiTargetCombatHit(payload);
      }
      if (redirWillSpent) {
        setWillSpentForRoll(true);
      }
      setLastMultiHitSummary({
        moveName: selectedMove.nameIt,
        rows: [],
        moxieGain: 0,
        redirectionNote: redirLogText,
      });
      setActionIncrementedForRoll(false);
      setPostMoveAppliedForRoll(true);
      setHitResolved(true);
      if (!isLive) {
        await patchLiveBattle(redirLiveBattlePatch);
      }
      return;
    }

    // --- Blocco 2.4-C: Risoluzione Atomica 1-Tocco Multi-Bersaglio / 2v2 / Assorbimento ---
    const baseBatchTargetIds =
      resolvedMoveTargets?.targetRefIds && resolvedMoveTargets.targetRefIds.length > 0
        ? resolvedMoveTargets.targetRefIds
        : defenderRefId
          ? [defenderRefId]
          : [];
    let batchTargetIds = baseBatchTargetIds;
    let shatteredWorldLogText: string | null = null;
    let shatteredRandomizedTargetId: string | null = null;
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
          masterOverride: Boolean(masterBattleOptions?.allowFreeTransformations),
          manualTarget: baseBatchTargetIds[0] ?? defenderRefId ?? undefined,
        },
      );
      if (shatteredRes.randomized && shatteredRes.target) {
        shatteredRandomizedTargetId = shatteredRes.target;
        batchTargetIds = [shatteredRes.target];
        const chosenName =
          combatantsById[shatteredRes.target]?.nickname ?? shatteredRes.target;
        shatteredWorldLogText = `🌀 ${
          shatteredRes.warningIt ??
          'Mondo Infranto: bersaglio scelto casualmente.'
        } → ${chosenName}`;
      } else if (shatteredRes.warningIt) {
        shatteredWorldLogText = `🌀 ${shatteredRes.warningIt}`;
      }
    }
    const activeBatchId = activePendingReactions[0]?.batchId;
    const shouldUseMultiTargetBatch =
      batchTargetIds.length >= 2 ||
      activePendingReactions.length >= 2 ||
      Boolean(resolvedMoveTargets?.redirection?.absorbsMoveForSpecialBoost) ||
      Boolean(
        shatteredRandomizedTargetId &&
          shatteredRandomizedTargetId !== defenderRefId,
      );

    if (shouldUseMultiTargetBatch && batchTargetIds.length > 0) {
      let nextAtk: PokemonInstance = {
        ...attacker,
        statuses: [...attacker.statuses],
      };
      const attackerCtx = resolveTargetCombatContext({
        arena: activeArena,
        battlefield: activeBattlefield,
        targetRefId: attackerRefId,
        attackerRefId,
        defenderRefId,
      });
      let nextAtkMods: StatModifiers = { ...attackerCtx.modifiers };
      let nextAtkChannels: DetailedStatModifiers =
        resolveCombatantModifierChannels({
          arena: activeArena,
          refId: attackerRefId,
          attackerRefId,
          defenderRefId,
        });
      let atkModsChanged = false;
      const nextBf: BattlefieldState = {
        ...activeBattlefield,
        attackerScreens: [...activeBattlefield.attackerScreens],
        defenderScreens: [...activeBattlefield.defenderScreens],
        attackerHazards: [...activeBattlefield.attackerHazards],
        defenderHazards: [...activeBattlefield.defenderHazards],
      };
      let bfChanged = false;
      let batchWeather: WeatherId | undefined;
      let willCharged = willSpentForRoll;
      let zMoveConsumed = false;
      let batchResetZMoveToggle = false;
      let batchZMoveTrainerPatch: Partial<Trainer> | null = null;
      const batchLogEntries: CombatLogEntry[] = [];
      if (shatteredWorldLogText) {
        batchLogEntries.push(
          buildCombatLogEntry('info', shatteredWorldLogText, '-shattered'),
        );
      }
      const batchNotes: string[] = [];

      const batchZTrainerId =
        (attackerRefId ? combatantOwnerById?.[attackerRefId] : undefined) ??
        (isLive ? (roomPlayerId ?? undefined) : 'local-player');
      const batchAllowFree = Boolean(
        masterBattleOptions?.allowFreeTransformations,
      );
      const batchZRes = useZMoveNext
        ? activateZMove(nextBf.attackerTransform, {
            pokemon: nextAtk,
            ...(trainer ? { trainer } : {}),
            zMoveUsedToday: Boolean(trainer?.zMoveUsedToday),
            battlefield: nextBf,
            trainerId: batchZTrainerId,
            allowFree: batchAllowFree,
          })
        : null;
      const batchZMoveActive = Boolean(batchZRes?.ok);
      if (batchZRes && !batchZRes.ok) {
        batchResetZMoveToggle = true;
        batchLogEntries.push(buildCombatLogEntry('info', batchZRes.messageIt));
      } else if (batchZRes?.ok) {
        if (batchZRes.pokemonWillSpent > 0 && batchZRes.updatedPokemon) {
          nextAtk = {
            ...nextAtk,
            currentWill: batchZRes.updatedPokemon.currentWill,
          };
        }
        batchZMoveTrainerPatch = {
          zMoveUsedToday: true,
          ...(batchZRes.trainerWillSpent > 0 &&
          typeof batchZRes.updatedTrainer?.currentWill === 'number'
            ? { currentWill: batchZRes.updatedTrainer.currentWill }
            : {}),
        };
        if (batchZRes.warningIt) {
          batchLogEntries.push(buildCombatLogEntry('info', batchZRes.warningIt));
        }
        if (isSupportMove) {
          zMoveConsumed = true;
          const nextTransform = batchZRes.transform;
          nextBf.attackerTransform = nextTransform;
          if (attackerRefId) {
            nextBf.transformsByRefId = {
              ...(nextBf.transformsByRefId ?? {}),
              [attackerRefId]: nextTransform,
            };
          }
          nextBf.zMoveUsedInBattle = true;
          if (batchZTrainerId) {
            nextBf.zMoveUsedByTrainerId = {
              ...(nextBf.zMoveUsedByTrainerId ?? {}),
              [batchZTrainerId]: true,
            };
          }
          bfChanged = true;
          batchLogEntries.push(
            buildCombatLogEntry(
              'info',
              `⚡ ${nextAtk.nickname} attiva una Mossa Z di Supporto (${selectedMove.nameIt})!`,
              '-zsup',
            ),
          );
        }
      }

      const pendingReactionsByTargetRefId: Record<
        string,
        PendingReactionPrompt | undefined
      > = {};
      for (const pr of activePendingReactions) {
        pendingReactionsByTargetRefId[pr.defenderRefId] = pr;
      }

      const targetEntries: MultiTargetBatchEntry[] = batchTargetIds.map(
        (tId) => {
          const tMon = combatantsById[tId];
          const tSp = tMon ? data.speciesMap[tMon.speciesId] : undefined;
          let effectiveDefense: number | undefined;
          if (!isSupportMove && tMon && tSp) {
            const targetCtx = resolveTargetCombatContext({
              arena: activeArena,
              battlefield: nextBf,
              targetRefId: tId,
              attackerRefId,
              defenderRefId,
            });
            const derivedDef = calculateDerivedStats(
              tMon,
              tSp,
              activeDefenseMode,
              targetCtx.modifiers,
              {
                weather: activeWeather,
                terrain: nextBf.terrain,
                activeTransform: targetCtx.transform,
              },
            );
            effectiveDefense =
              selectedMove.category === 'Special'
                ? derivedDef.effectiveSpDefense
                : derivedDef.effectiveDefense;
          }
          return {
            targetRefId: tId,
            targetName: tMon?.nickname ?? tId,
            ...(effectiveDefense !== undefined ? { effectiveDefense } : {}),
          };
        },
      );

      const plan = evaluateMultiTargetBatchPlan({
        move: selectedMove,
        attacker: nextAtk,
        targetEntries,
        pendingReactionsByTargetRefId,
        redirection: resolvedMoveTargets?.redirection,
      });

      const progressiveDamageByTargetRefId: Record<string, DamageRollResult> =
        {};
      if (!isSupportMove && hitChecklist.applyDamageAndRecoil) {
        const progressiveTargets: ProgressiveDamageTargetInput[] = [];
        for (const item of plan.items) {
          if (item.status !== 'active') continue;
          const tMon = combatantsById[item.targetRefId];
          if (!tMon) continue;
          const tSp = data.speciesMap[tMon.speciesId];
          if (!tSp) continue;
          const targetCtx = resolveTargetCombatContext({
            arena: activeArena,
            battlefield: nextBf,
            targetRefId: item.targetRefId,
            attackerRefId,
            defenderRefId,
          });
          const shieldRed =
            item.reactionDamageReduction > 0
              ? item.reactionDamageReduction
              : effectiveShieldActive && item.targetRefId === defenderRefId
                ? getDefenderShieldReduction(tMon, data.movesMap)
                : 0;
          progressiveTargets.push({
            targetRefId: item.targetRefId,
            ...(item.effectiveDefense !== undefined
              ? { effectiveDefense: item.effectiveDefense }
              : {}),
            damageInput: {
              attacker: nextAtk,
              attackerSpecies,
              defender: tMon,
              defenderSpecies: tSp,
              move: selectedMove,
              defenseMode: activeDefenseMode,
              actionNumber: activeArena.attackerActionNumber,
              isCriticalHit: effectiveAccuracyResult.isCriticalHit,
              attackerModifiers: nextAtkMods,
              defenderModifiers: targetCtx.modifiers,
              ignoredPainSuccesses: attackerIgnoredPain,
              holdBackHalf: effectiveHoldBackHalf,
              useSheerForce: effectiveUseSheerForce,
              shieldReduction: shieldRed,
              weather: activeWeather,
              terrain: nextBf.terrain,
              defenderScreens: targetCtx.screens,
              attackerTransform: nextBf.attackerTransform,
              defenderTransform: targetCtx.transform,
              useZMove: item.isFirstActiveTarget && batchZMoveActive,
              defenderCover: nextBf.defenderCover,
              envChallenge: nextBf.envChallenge,
              itemsMap: data.itemsMap,
              activePokemon: collectActiveBattlefieldPokemon({
                allActiveIds: battleSides.allActiveIds,
                combatantsById,
                fallback: [nextAtk, tMon],
              }),
            },
          });
        }
        if (progressiveTargets.length > 0) {
          const progRes = rollProgressiveMultiTargetDamage({
            targets: progressiveTargets,
            typeChart: data.typeChart,
          });
          Object.assign(
            progressiveDamageByTargetRefId,
            progRes.resultsByTargetRefId,
          );
        }
      }

      const targetResolutions: MultiTargetResolutionEntry[] = [];
      const perTargetResults: PerTargetOutcomeInput[] = [];
      let spreadDamageResolved = false;
      const summaryRows: Array<{
        targetRefId: string;
        targetName: string;
        effectivenessLabel?: string;
        effectivenessClass?: string;
        outcomeText: string;
        badgeText?: string;
        isKo: boolean;
      }> = [];

      let batchWillSpent = false;

      // Charge Will Point once when Accuracy succeeded
      if (
        hitChecklist.spendWillPoint &&
        selectedMove.costsWillPoint &&
        !willCharged
      ) {
        const willRes = resolveWillPointOnAccuracy({
          pokemon: nextAtk,
          move: selectedMove,
          accuracySucceeded: effectiveAccuracyResult
            ? effectiveAccuracyResult.hit
            : true,
          alreadySpent: willCharged,
        });
        if (willRes.spent) {
          nextAtk = willRes.updatedPokemon;
          willCharged = true;
          batchWillSpent = true;
        }
        if (willRes.noteIt) batchNotes.push(willRes.noteIt);
      }

      // Accendilotta (Stance Change) pre-mossa condivisa — Corebook v3.0 ITA [p. 552]
      const multiStanceRes = resolvePreMoveStancePipeline({
        attacker: nextAtk,
        move: selectedMove,
        currentRound: activeArena.round,
        masterOverride: Boolean(masterBattleOptions?.allowFreeTransformations),
      });
      nextAtk = multiStanceRes.updatedAttacker;
      if (multiStanceRes.notes.length > 0) {
        batchNotes.push(...multiStanceRes.notes);
      }

      // Choice item lock & per-Pokemon additive Recharge once for the attacker
      if (hitChecklist.applyMoveEffectsAndChance) {
        const atkHeldMeta = getHeldItemBattleMetadata(
          nextAtk.heldItem,
          data.itemsMap,
        );
        if (atkHeldMeta.isChoiceItem && !nextAtk.choiceLockedMoveId) {
          nextAtk = { ...nextAtk, choiceLockedMoveId: selectedMove.id };
        }
        const allTargetsNegated =
          plan.items.length === 0 ||
          plan.items.every((item) => item.status === 'reaction_negated');
        const rechargeRes = recordRechargeAction({
          pokemon: nextAtk,
          move: selectedMove,
          accuracySucceeded: effectiveAccuracyResult
            ? effectiveAccuracyResult.hit
            : true,
          wasDodged: allTargetsNegated,
        });
        if (rechargeRes.triggered) {
          nextAtk = rechargeRes.updatedPokemon;
          nextBf.attackerMustRecharge = true;
          bfChanged = true;
          if (rechargeRes.noteIt) batchNotes.push(rechargeRes.noteIt);
        }
      }

      for (const item of plan.items) {
        const tMon = combatantsById[item.targetRefId];
        if (!tMon) continue;
        const tSp = data.speciesMap[tMon.speciesId];

        if (item.status === 'reaction_negated') {
          targetResolutions.push({
            targetRefId: item.targetRefId,
            targetOwnerId: combatantOwnerById[item.targetRefId],
            damageDealt: 0,
            koTriggered: false,
            dodgedOrBlocked: true,
          });
          const negatedPrompt = pendingReactionsByTargetRefId[item.targetRefId];
          perTargetResults.push({
            targetRefId: item.targetRefId,
            targetName: item.targetName,
            status: 'reaction_negated',
            damageDealt: 0,
            hpAfter: tMon.currentHp,
            ...(negatedPrompt?.clashDamageToAttacker !== undefined
              ? { clashDamageToAttacker: negatedPrompt.clashDamageToAttacker }
              : {}),
            noteIt: item.noteIt,
          });
          summaryRows.push({
            targetRefId: item.targetRefId,
            targetName: item.targetName,
            outcomeText: 'Schivato (0 PS)',
            badgeText: '💨 Evitato',
            isKo: false,
          });
          continue;
        }

        if (item.status === 'ability_absorbed') {
          const targetCtx = resolveTargetCombatContext({
            arena: activeArena,
            battlefield: nextBf,
            targetRefId: item.targetRefId,
            attackerRefId,
            defenderRefId,
          });
          const abilityLabel =
            item.absorptionAbility === 'storm-drain'
              ? 'Acquascolo'
              : 'Parafulmine';
          const absorbedChannels = resolveCombatantModifierChannels({
            arena: activeArena,
            refId: item.targetRefId,
            attackerRefId,
            defenderRefId,
          });
          const boostRes = applyStatChangeToChannels({
            modifiers: targetCtx.modifiers,
            channels: absorbedChannels,
            stat: 'special',
            delta: 1,
            sourceLabelIt: abilityLabel,
          });
          if (boostRes.noteIt) {
            batchNotes.push(`${item.targetName}: ${boostRes.noteIt}`);
          }
          targetResolutions.push({
            targetRefId: item.targetRefId,
            targetOwnerId: combatantOwnerById[item.targetRefId],
            ...(boostRes.changed ? { statModifiers: boostRes.modifiers } : {}),
            damageDealt: 0,
            koTriggered: false,
            absorbedByAbility: true,
            abilityBoostSummary: boostRes.changed
              ? `${abilityLabel}: +1 Speciale`
              : `${abilityLabel}: Speciale già potenziata`,
          });
          perTargetResults.push({
            targetRefId: item.targetRefId,
            targetName: item.targetName,
            status: 'ability_absorbed',
            damageDealt: 0,
            hpAfter: tMon.currentHp,
            absorptionAbility: item.absorptionAbility,
            noteIt: item.noteIt,
          });
          summaryRows.push({
            targetRefId: item.targetRefId,
            targetName: item.targetName,
            outcomeText: boostRes.changed
              ? 'Assorbito (+1 Spe)'
              : 'Assorbito (Spe max)',
            badgeText:
              item.absorptionAbility === 'storm-drain'
                ? '💧 Acquascolo'
                : '⚡ Parafulmine',
            isKo: false,
          });
          continue;
        }

        // Active target: independent calculation
        let nextTarget: PokemonInstance = {
          ...tMon,
          statuses: [...tMon.statuses],
        };
        const targetCtx = resolveTargetCombatContext({
          arena: activeArena,
          battlefield: nextBf,
          targetRefId: item.targetRefId,
          attackerRefId,
          defenderRefId,
        });
        let targetMods: StatModifiers = { ...targetCtx.modifiers };
        let targetChannels: DetailedStatModifiers =
          resolveCombatantModifierChannels({
            arena: activeArena,
            refId: item.targetRefId,
            attackerRefId,
            defenderRefId,
          });
        let targetModsChanged = false;
        const targetTransform = targetCtx.transform;
        const targetNotes: string[] = [];

        const effPreview =
          tSp && !isSupportMove
            ? getMoveEffectivenessPreview(
                selectedMove,
                nextTarget,
                tSp,
                data.typeChart,
                {
                  weather: activeWeather,
                  terrain: activeBattlefield.terrain,
                  attackerAbilityId: getEffectiveAbilityId(nextAtk),
                  attackerTransform: nextBf.attackerTransform,
                  defenderTransform: targetTransform,
                },
              )
            : null;
        const effLabel =
          effPreview && effPreview.tag !== 'neutral' && effPreview.tag !== 'none'
            ? effPreview.labelIt
            : undefined;
        const effClass = effPreview
          ? effPreview.immune
            ? 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
            : effPreview.modifier > 0
              ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
              : effPreview.modifier < 0
                ? 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                : undefined
          : undefined;

        let targetDmgRoll: DamageRollResult | null = null;
        let actualDmg = 0;
        let targetFainted = false;
        let targetDrainHeal = 0;
        let targetRecoil = 0;
        let disguiseOrIceFaceTriggered = false;

        if (!isSupportMove && tSp && hitChecklist.applyDamageAndRecoil) {
          spreadDamageResolved = true;
          const shieldRed =
            item.reactionDamageReduction > 0
              ? item.reactionDamageReduction
              : effectiveShieldActive && item.targetRefId === defenderRefId
                ? getDefenderShieldReduction(nextTarget, data.movesMap)
                : 0;
          targetDmgRoll =
            progressiveDamageByTargetRefId[item.targetRefId] ??
            rollDamage(
              {
                attacker: nextAtk,
                attackerSpecies,
                defender: nextTarget,
                defenderSpecies: tSp,
                move: selectedMove,
                defenseMode: activeDefenseMode,
                isCriticalHit: effectiveAccuracyResult.isCriticalHit,
                attackerModifiers: nextAtkMods,
                defenderModifiers: targetMods,
                ignoredPainSuccesses: attackerIgnoredPain,
                holdBackHalf: effectiveHoldBackHalf,
                useSheerForce: effectiveUseSheerForce,
                shieldReduction: shieldRed,
                weather: activeWeather,
                terrain: nextBf.terrain,
                defenderScreens: targetCtx.screens,
                attackerTransform: nextBf.attackerTransform,
                defenderTransform: targetTransform,
                useZMove: item.isFirstActiveTarget && batchZMoveActive,
                defenderCover: nextBf.defenderCover,
                envChallenge: nextBf.envChallenge,
                itemsMap: data.itemsMap,
                activePokemon: collectActiveBattlefieldPokemon({
                  allActiveIds: battleSides.allActiveIds,
                  combatantsById,
                  fallback: [nextAtk, nextTarget],
                }),
              },
              data.typeChart,
            );

          if (
            item.isFirstActiveTarget &&
            batchZMoveActive &&
            batchZRes &&
            !zMoveConsumed
          ) {
            zMoveConsumed = true;
            const nextTransform = batchZRes.transform;
            nextBf.attackerTransform = nextTransform;
            if (attackerRefId) {
              nextBf.transformsByRefId = {
                ...(nextBf.transformsByRefId ?? {}),
                [attackerRefId]: nextTransform,
              };
            }
            nextBf.zMoveUsedInBattle = true;
            if (batchZTrainerId) {
              nextBf.zMoveUsedByTrainerId = {
                ...(nextBf.zMoveUsedByTrainerId ?? {}),
                [batchZTrainerId]: true,
              };
            }
            bfChanged = true;
          }

          const dmgApplied = applyDamageToPokemon(
            nextTarget,
            tSp,
            targetDmgRoll.finalDamage,
            activeDefenseMode,
            {
              ...buildDamageApplicationOptions({
                attacker: nextAtk,
                move: selectedMove,
                damageResult: targetDmgRoll,
                isZMove: Boolean(
                  targetDmgRoll.isZMove ||
                    (item.isFirstActiveTarget && batchZMoveActive),
                ),
                masterOverride: batchAllowFree,
                itemsMap: data.itemsMap,
              }),
              activePokemon: collectActiveBattlefieldPokemon({
                allActiveIds: battleSides.allActiveIds,
                combatantsById,
                fallback: [nextAtk, nextTarget],
              }),
            },
          );
          nextTarget = dmgApplied.updatedPokemon;
          actualDmg = dmgApplied.actualDamage;
          targetFainted = dmgApplied.fainted;
          if (dmgApplied.survivalNoteIt) {
            targetNotes.push(dmgApplied.survivalNoteIt);
          }

          if (targetDmgRoll.setDisguiseBroken) {
            nextTarget = { ...nextTarget, disguiseBroken: true };
            disguiseOrIceFaceTriggered = true;
            targetNotes.push('🎭 Fantasmanto');
          }
          if (
            targetDmgRoll.nextIceFaceHp !== undefined ||
            targetDmgRoll.setIceFaceBroken
          ) {
            nextTarget = {
              ...nextTarget,
              ...(targetDmgRoll.nextIceFaceHp !== undefined
                ? { iceFaceHp: targetDmgRoll.nextIceFaceHp }
                : {}),
              ...(targetDmgRoll.setIceFaceBroken
                ? { iceFaceBroken: true, iceFaceHp: 0, iceFaceHailRounds: 0 }
                : {}),
            };
            if (targetDmgRoll.setIceFaceBroken) {
              disguiseOrIceFaceTriggered = true;
              targetNotes.push('🧊 Gelofaccia');
            } else {
              targetNotes.push(`🧊 Gelofaccia (${targetDmgRoll.nextIceFaceHp} PS)`);
            }
          }
          if (targetDmgRoll.setThermalExchangeTriggered) {
            nextTarget = { ...nextTarget, thermalExchangeTriggered: true };
            targetNotes.push('🔥 Termoscambio (+1 Forza)');
          }
          if (targetDmgRoll.popDefenderAirBalloon) {
            nextTarget = { ...nextTarget, heldItem: undefined };
            targetNotes.push('🎈 Palloncino scoppiato');
          }
          if (targetDmgRoll.knockOffDefenderItem) {
            nextTarget = { ...nextTarget, itemKnockedOff: true };
            targetNotes.push('Privazione: strumento rimosso');
          }
          if (targetDmgRoll.consumeDefenderWeaknessPolicy) {
            nextTarget = { ...nextTarget, heldItem: undefined };
            targetNotes.push('Vulneropolizza attivata');
          }
          if (targetDmgRoll.defenderStatBoosts) {
            for (const [statKey, delta] of Object.entries(
              targetDmgRoll.defenderStatBoosts,
            )) {
              const k = statKey as keyof StatModifiers;
              if (typeof delta === 'number' && delta !== 0) {
                const statRes = applyStatChangeToChannels({
                  modifiers: targetMods,
                  channels: targetChannels,
                  stat: k,
                  delta,
                  stacking: Boolean(targetDmgRoll.defenderStatBoostsStacking),
                });
                targetMods = statRes.modifiers;
                targetChannels = statRes.channels;
                if (statRes.changed) {
                  targetModsChanged = true;
                }
              }
            }
          }

          if (dmgApplied.sturdyTriggered) targetNotes.push('Vigore (1 PS)');
          if (dmgApplied.focusSashTriggered) {
            targetNotes.push('Focalnastro (1 PS)');
          }

          // Recoil, Contact Recoil & Life Orb (Life Orb applied once on first active target)
          if (item.isFirstActiveTarget && (targetDmgRoll.lifeOrbRecoilToAttacker ?? 0) > 0) {
            targetRecoil += targetDmgRoll.lifeOrbRecoilToAttacker ?? 0;
          }
          const contactRecoil = targetDmgRoll.contactRecoilToAttacker ?? 0;
          if (contactRecoil > 0) {
            targetRecoil += contactRecoil;
            const contactReason =
              targetDmgRoll.contactAbilityNote ?? 'Danno da contatto';
            batchNotes.push(
              `${nextAtk.nickname} −${contactRecoil} PS (${contactReason})`,
            );
          }
          const moveRecoil = resolveMoveRecoilDamage({
            move: selectedMove,
            damageResult: targetDmgRoll,
            attacker: nextAtk,
            activePokemon: collectActiveBattlefieldPokemon({
              allActiveIds: battleSides.allActiveIds,
              combatantsById,
              fallback: [nextAtk, nextTarget],
            }),
          });
          if (moveRecoil.recoilDamage > 0) {
            targetRecoil += moveRecoil.recoilDamage;
          }
          if (moveRecoil.notes.length > 0) {
            for (const recoilNote of moveRecoil.notes) {
              if (
                !(moveRecoil.blockedByMagicGuard || moveRecoil.blockedByAbilityId) ||
                !batchNotes.includes(recoilNote)
              ) {
                batchNotes.push(recoilNote);
              }
            }
          }
        }

        // Post-move effects for this target
        const postRes = tSp
          ? resolvePostMoveEffects({
              move: selectedMove,
              attacker: nextAtk,
              defender: nextTarget,
              attackerTypes: attackerSpecies.types,
              defenderTypes: tSp.types,
              attackerMaxHp: attackerDerived?.maxHp,
              attackerTransform: nextBf.attackerTransform,
              defenderTransform: targetTransform,
              damageDealt: actualDmg,
              weather: activeWeather,
              terrain: nextBf.terrain,
              chanceResults: targetDmgRoll?.chanceResults,
              itemsMap: data.itemsMap,
              activePokemon: collectActiveBattlefieldPokemon({
                allActiveIds: battleSides.allActiveIds,
                combatantsById,
                fallback: [nextAtk, nextTarget],
              }),
            })
          : null;

        // Secondary statuses, chance effects & move stat changes (shared Substitute + non-stacking pipeline)
        // Corebook v3.0 ITA [p. 617]: Max Moves suppress base move secondary effects.
        const multiAttackerIsMax = isMaxTransformation(nextBf.attackerTransform);
        if (hitChecklist.applyMoveEffectsAndChance && tSp && !multiAttackerIsMax) {
          const targetReactionPrompt = pendingReactionsByTargetRefId[item.targetRefId];
          const targetShieldNegatesEffects = Boolean(
            targetReactionPrompt &&
              targetReactionPrompt.status === 'resolved' &&
              doesReactionSummaryNegateAdditionalEffects(
                targetReactionPrompt.reactionSummary ??
                  targetReactionPrompt.resolvedSummary,
              ),
          );
          if (targetShieldNegatesEffects) {
            targetNotes.push('🛡️ Scudo nega gli effetti aggiuntivi');
          }
          const targetWasInfatuatedBefore = Boolean(
            nextTarget.isInfatuated ||
              nextTarget.statuses.some((s) => s.id === 'infatuation'),
          );
          const secondaryRes = resolveTargetSecondaryEffects({
            move: selectedMove,
            attacker: nextAtk,
            target: nextTarget,
            targetSpecies: tSp,
            weather: activeWeather,
            terrain: nextBf.terrain,
            attackDodged: targetShieldNegatesEffects,
            applySelfEffects: item.isFirstActiveTarget,
            attackerModifiers: nextAtkMods,
            attackerChannels: nextAtkChannels,
            targetModifiers: targetMods,
            targetChannels,
            chanceResults: targetDmgRoll?.chanceResults,
            postMoveFlinch: targetShieldNegatesEffects
              ? false
              : postRes?.applyFlinchToDefender,
            postMoveTrappedRounds: targetShieldNegatesEffects
              ? 0
              : postRes?.applyTrappedRoundsToDefender,
            targetTransform,
            itemsMap: data.itemsMap,
          });
          nextAtk = secondaryRes.updatedAttacker;
          nextTarget = secondaryRes.updatedTarget;
          nextAtkMods = secondaryRes.attackerModifiers;
          nextAtkChannels = secondaryRes.attackerChannels;
          if (secondaryRes.attackerModifiersChanged) {
            atkModsChanged = true;
          }
          targetMods = secondaryRes.targetModifiers;
          targetChannels = secondaryRes.targetChannels;
          if (secondaryRes.targetModifiersChanged) {
            targetModsChanged = true;
          }
          const multiTargetDestinyRes = resolvePostHitHeldItemPipeline({
            attacker: nextAtk,
            defender: nextTarget,
            attackerSpecies,
            currentRound: activeArena.round,
            defenderWasInfatuatedBefore: targetWasInfatuatedBefore,
            weather: activeWeather,
            terrain: nextBf.terrain,
            attackerTransform: nextBf.attackerTransform,
            itemsMap: data.itemsMap,
            runDestinyKnot: true,
            runThroatSpray: false,
            runReactiveSwitch: false,
            runAttackerHerbs: false,
            runDefenderHerbs: false,
          });
          if (multiTargetDestinyRes.updatedAttacker) {
            nextAtk = multiTargetDestinyRes.updatedAttacker;
          }
          if (multiTargetDestinyRes.notes.length > 0) {
            batchNotes.push(...multiTargetDestinyRes.notes);
          }
          if (secondaryRes.compactTargetNotes.length > 0) {
            targetNotes.push(...secondaryRes.compactTargetNotes);
          }
          for (const secNote of secondaryRes.notes) {
            if (
              (secNote.includes('Sostituto') ||
                secNote.includes('Ciondolochiaro') ||
                secNote.includes('nessun accumulo') ||
                secNote.includes('limite massimo')) &&
              !batchNotes.includes(secNote)
            ) {
              batchNotes.push(secNote);
            }
          }
        }

        // Field/weather/screens/hazards ONCE (on first active target) + Drain/Shell Bell/Malcomune per target
        if (hitChecklist.applyFieldDrainAndPivot && postRes) {
          if (postRes.attackerHealHp > 0) {
            targetDrainHeal += postRes.attackerHealHp;
          }
          if ((postRes.defenderNeutralDamage ?? 0) > 0) {
            const painSplitRes = applyPainSplitNeutralDamage(
              nextTarget,
              postRes.defenderNeutralDamage,
            );
            if (painSplitRes.appliedDamage > 0) {
              nextTarget = painSplitRes.updatedDefender;
              if (painSplitRes.noteIt) {
                targetNotes.push(painSplitRes.noteIt);
              }
            }
          }
          if (item.isFirstActiveTarget) {
            if (postRes.nextWeather) {
              batchWeather = postRes.nextWeather;
              nextBf.weatherRoundsLeft = postRes.weatherRounds;
              bfChanged = true;
            }
            if (postRes.clearTerrain) {
              nextBf.terrain = 'none';
              nextBf.terrainRoundsLeft = 0;
              delete nextBf.grassyTerrainOwnerSide;
              bfChanged = true;
            }
            if (postRes.nextTerrain) {
              nextBf.terrain = postRes.nextTerrain;
              nextBf.terrainRoundsLeft = postRes.terrainRounds;
              if (postRes.nextTerrain === 'grassy') {
                nextBf.grassyTerrainOwnerSide = 'attacker';
              } else {
                delete nextBf.grassyTerrainOwnerSide;
              }
              bfChanged = true;
              const multiTerrainAct = applyTerrainActivationToCombatants(
                postRes.nextTerrain,
                [
                  {
                    refId: attackerRefId,
                    pokemon: nextAtk,
                    species: attackerSpecies,
                    activeTransform: nextBf.attackerTransform,
                    fieldContext: { opponents: [nextTarget] },
                  },
                  {
                    refId: item.targetRefId,
                    pokemon: nextTarget,
                    species: data.speciesMap[nextTarget.speciesId],
                    activeTransform: nextBf.transformsByRefId?.[item.targetRefId],
                    fieldContext: { opponents: [nextAtk] },
                  },
                ],
                { itemsMap: data.itemsMap },
              );
              const updatedMultiAtk = multiTerrainAct.updatedByRefId[attackerRefId];
              if (updatedMultiAtk) {
                nextAtk = updatedMultiAtk;
              }
              const updatedMultiTarget = multiTerrainAct.updatedByRefId[item.targetRefId];
              if (updatedMultiTarget) {
                nextTarget = updatedMultiTarget;
              }
              if (multiTerrainAct.summariesIt.length > 0) {
                targetNotes.push(...multiTerrainAct.summariesIt);
              }
            }
            if (postRes.clearAllScreens) {
              nextBf.attackerScreens = [];
              nextBf.defenderScreens = [];
              nextBf.screenRoundsLeft = { attacker: {}, defender: {} };
              bfChanged = true;
            } else if (postRes.clearDefenderScreens) {
              nextBf.defenderScreens = [];
              nextBf.screenRoundsLeft = {
                attacker: { ...(nextBf.screenRoundsLeft?.attacker ?? {}) },
                defender: {},
              };
              bfChanged = true;
            }
            if (postRes.clearAllSubstitutes) {
              if ((nextAtk.substituteHp ?? 0) > 0) {
                const clearedAtk: PokemonInstance = { ...nextAtk };
                delete clearedAtk.substituteHp;
                nextAtk = clearedAtk;
              }
              if ((nextTarget.substituteHp ?? 0) > 0) {
                const clearedTarget: PokemonInstance = { ...nextTarget };
                delete clearedTarget.substituteHp;
                nextTarget = clearedTarget;
              }
            }
            if (postRes.clearDefenderShield) {
              void patchLiveBattle({ shieldActive: false });
            }
            if (postRes.addAttackerScreen) {
              const sc = postRes.addAttackerScreen;
              if (!nextBf.attackerScreens.includes(sc)) {
                nextBf.attackerScreens = [...nextBf.attackerScreens, sc];
              }
              nextBf.screenRoundsLeft = {
                attacker: {
                  ...(nextBf.screenRoundsLeft?.attacker ?? {}),
                  [sc]: postRes.screenRounds,
                },
                defender: { ...(nextBf.screenRoundsLeft?.defender ?? {}) },
              };
              bfChanged = true;
            }
            if (postRes.addDefenderHazard) {
              const hz = postRes.addDefenderHazard;
              if (!nextBf.defenderHazards.includes(hz)) {
                nextBf.defenderHazards = [...nextBf.defenderHazards, hz];
                bfChanged = true;
              }
            }
            if (postRes.attackerStatChanges) {
              for (const [k, delta] of Object.entries(
                postRes.attackerStatChanges,
              ) as Array<[keyof StatModifiers, number | undefined]>) {
                if (typeof delta !== 'number' || delta === 0) continue;
                const appliedAtk = applyStatChangeToChannels({
                  modifiers: nextAtkMods,
                  channels: nextAtkChannels,
                  stat: k,
                  delta,
                  sourceLabelIt: postRes.maxMoveNameIt ?? selectedMove.nameIt,
                });
                nextAtkMods = appliedAtk.modifiers;
                nextAtkChannels = appliedAtk.channels;
                atkModsChanged = true;
              }
            }
            for (const ev of postRes.eventsIt) {
              if (!batchNotes.includes(ev)) {
                batchNotes.push(ev);
              }
            }
          }
          if (postRes.defenderStatBoosts) {
            for (const [k, delta] of Object.entries(
              postRes.defenderStatBoosts,
            ) as Array<[keyof StatModifiers, number | undefined]>) {
              if (typeof delta !== 'number' || delta === 0) continue;
              const appliedDef = applyStatChangeToChannels({
                modifiers: targetMods,
                channels: targetChannels,
                stat: k,
                delta,
                sourceLabelIt: postRes.maxMoveNameIt ?? selectedMove.nameIt,
              });
              targetMods = appliedDef.modifiers;
              targetChannels = appliedDef.channels;
              targetModsChanged = true;
            }
          }
        }

        // Shared post-hit held-item pipeline (Cartelrosso/Pulsantefuga, Erbachiara, Mentalerba), held berry & contact abilities per target
        if (hitChecklist.applyContactAndBerries && tSp) {
          const perTargetItemRes = resolvePostHitHeldItemPipeline({
            defender: nextTarget,
            damageTaken: actualDmg,
            currentRound: activeArena.round,
            defenderModifiers: targetMods,
            defenderChannels: targetChannels,
            itemsMap: data.itemsMap,
            runDestinyKnot: false,
            runThroatSpray: false,
            runReactiveSwitch: actualDmg > 0,
            runAttackerHerbs: false,
            runDefenderHerbs: true,
          });
          if (perTargetItemRes.updatedDefender) {
            nextTarget = perTargetItemRes.updatedDefender;
          }
          if (perTargetItemRes.defenderModifiersChanged) {
            targetMods = perTargetItemRes.defenderModifiers;
            targetChannels = perTargetItemRes.defenderChannels;
            targetModsChanged = true;
          }
          if (perTargetItemRes.notes.length > 0) {
            batchNotes.push(...perTargetItemRes.notes);
            targetNotes.push(...perTargetItemRes.notes);
          }

          const berryCheck = applyHeldBerryWithUnnerve(
            nextTarget,
            tSp,
            item.targetRefId,
            { [attackerRefId]: nextAtk, [item.targetRefId]: nextTarget },
          );
          nextTarget = berryCheck.pokemon;
          if (berryCheck.logText) targetNotes.push(berryCheck.logText);

          if (actualDmg > 0) {
            const contactRes = resolveContactStatusAbilities({
              move: selectedMove,
              attacker: nextAtk,
              defender: nextTarget,
              attackerTypes: attackerSpecies.types,
              defenderTypes: tSp.types,
              itemsMap: data.itemsMap,
              weather: activeWeather,
              activePokemon: collectActiveBattlefieldPokemon({
                allActiveIds: battleSides.allActiveIds,
                combatantsById,
                fallback: [nextAtk, nextTarget],
              }),
            });
            if (contactRes.isContact) {
              if (contactRes.updatedAttacker) {
                nextAtk = contactRes.updatedAttacker;
              }
              if (contactRes.updatedDefender) {
                nextTarget = contactRes.updatedDefender;
              }
              if (contactRes.attackerStatus) {
                const stRes = applyStatusEffect(
                  nextAtk,
                  attackerSpecies,
                  contactRes.attackerStatus,
                  buildBattleContext({
                    terrain: nextBf.terrain,
                    weather: activeWeather,
                    activeTransform: nextBf.attackerTransform,
                    attackerAbility: nextTarget,
                    sourcePokemon: nextTarget,
                    itemsMap: data.itemsMap,
                  }),
                );
                if (!stRes.blockedReason) {
                  nextAtk = stRes.updatedPokemon;
                }
              }
              if (contactRes.defenderStatus) {
                const stRes = applyStatusEffect(
                  nextTarget,
                  tSp,
                  contactRes.defenderStatus,
                  buildBattleContext({
                    terrain: nextBf.terrain,
                    weather: activeWeather,
                    activeTransform: targetTransform,
                    attackerAbility: nextAtk,
                    sourcePokemon: nextAtk,
                    itemsMap: data.itemsMap,
                  }),
                );
                if (!stRes.blockedReason) {
                  nextTarget = stRes.updatedPokemon;
                }
              }
              if (contactRes.logs.length > 0) {
                batchNotes.push(...contactRes.logs);
              }
            }
          }
        }

        const isKo = targetFainted || nextTarget.currentHp <= 0;
        targetResolutions.push({
          targetRefId: item.targetRefId,
          targetOwnerId: combatantOwnerById[item.targetRefId],
          updatedPokemon: nextTarget,
          ...(targetModsChanged ? { statModifiers: targetMods } : {}),
          damageDealt: actualDmg,
          koTriggered: isKo,
        });

        perTargetResults.push({
          targetRefId: item.targetRefId,
          targetName: nextTarget.nickname,
          status: 'active',
          damageDealt: actualDmg,
          hpAfter: nextTarget.currentHp,
          drainHeal: targetDrainHeal,
          recoilDamage: targetRecoil,
        });

        summaryRows.push({
          targetRefId: item.targetRefId,
          targetName: nextTarget.nickname,
          effectivenessLabel: !masterBattleOptions.hideMoveEffectiveness
            ? effLabel
            : undefined,
          effectivenessClass: !masterBattleOptions.hideMoveEffectiveness
            ? effClass
            : undefined,
          outcomeText: isSupportMove
            ? targetNotes.length > 0
              ? targetNotes.join(' · ')
              : 'Effetto applicato'
            : disguiseOrIceFaceTriggered && actualDmg === 0
              ? targetNotes[0] ?? '0 PS'
              : `−${actualDmg} PS (${nextTarget.currentHp} PS)`,
          badgeText: isKo
            ? '💀 KO!'
            : targetNotes.length > 0
              ? targetNotes[0]
              : undefined,
          isKo,
        });
      }

      if (
        spreadDamageResolved &&
        shouldConsumeTeraFirstMove({
          attackerTransform: nextBf.attackerTransform,
          attackerSpecies,
          effectiveAttackerTypes: getEffectiveTypesWithEnvironment(
            attackerSpecies.types,
            nextBf.envChallenge,
          ),
          move: selectedMove,
          effectiveMoveType: resolveEffectiveMoveTypeWithContext(
            selectedMove,
            buildBattleContext({
              weather: activeWeather,
              terrain: nextBf.terrain,
              activeTransform: nextBf.attackerTransform,
            }),
          ),
        })
      ) {
        const nextTransform = markTeraFirstMoveUsed(nextBf.attackerTransform);
        nextBf.attackerTransform = nextTransform;
        if (attackerRefId) {
          nextBf.transformsByRefId = {
            ...(nextBf.transformsByRefId ?? {}),
            [attackerRefId]: nextTransform,
          };
        }
        bfChanged = true;
      }

      if (isMaxTransformation(nextBf.attackerTransform)) {
        const maxLimitCheck = checkMaxMoveRoundLimit(nextBf.attackerTransform, {
          masterOverride: Boolean(masterBattleOptions?.allowFreeTransformations),
          pokemonName: nextAtk.nickname,
          moveName: getDynamaxMoveNameIt(
            selectedMove.type,
            selectedMove.category,
          ),
        });
        if (maxLimitCheck.warningIt && !batchNotes.includes(maxLimitCheck.warningIt)) {
          batchNotes.push(maxLimitCheck.warningIt);
        }
        const nextMaxTransform = markMaxMoveUsedThisRound(
          nextBf.attackerTransform,
        );
        nextBf.attackerTransform = nextMaxTransform;
        if (attackerRefId) {
          nextBf.transformsByRefId = {
            ...(nextBf.transformsByRefId ?? {}),
            [attackerRefId]: nextMaxTransform,
          };
        }
        bfChanged = true;
      }

      const agg = aggregateMultiTargetOutcome({
        attacker: nextAtk,
        perTargetResults,
        attackerMaxHp: attackerDerived?.maxHp,
        batchReactions: activePendingReactions,
      });

      // Apply aggregated drain heal (3 HP/Round cap) & recoil to attacker
      if (agg.totalDrainHeal > 0 && nextAtk.currentHp > 0 && attackerDerived) {
        const drainHealRes = applyPostMoveHealing({
          pokemon: nextAtk,
          maxHp: attackerDerived.maxHp,
          requestedHealHp: agg.totalDrainHeal,
          context: buildBattleContext({
            weather: activeWeather,
            terrain: nextBf.terrain,
          }),
          sourceLabelIt: 'Assorbimento',
        });
        nextAtk = drainHealRes.updatedPokemon;
        if (drainHealRes.softWarningIt) {
          batchNotes.push(drainHealRes.softWarningIt);
        }
      }
      if (agg.totalRecoilDamage > 0) {
        nextAtk = {
          ...nextAtk,
          currentHp: Math.max(0, nextAtk.currentHp - agg.totalRecoilDamage),
        };
      }
      if (agg.moxieStrengthGain > 0) {
        const moxieStatRes = applyStatChangeToChannels({
          modifiers: nextAtkMods,
          channels: nextAtkChannels,
          stat: 'strength',
          delta: agg.moxieStrengthGain,
          stacking: true,
          sourceLabelIt: `Arroganza (${nextAtk.nickname})`,
        });
        nextAtkMods = moxieStatRes.modifiers;
        nextAtkChannels = moxieStatRes.channels;
        if (moxieStatRes.changed) {
          atkModsChanged = true;
        }
        if (moxieStatRes.noteIt && !batchNotes.includes(moxieStatRes.noteIt)) {
          batchNotes.push(moxieStatRes.noteIt);
        }
      }

      const multiAttackerItemRes = resolvePostHitHeldItemPipeline({
        attacker: nextAtk,
        move: selectedMove,
        currentRound: activeArena.round,
        attackerModifiers: nextAtkMods,
        attackerChannels: nextAtkChannels,
        itemsMap: data.itemsMap,
        runDestinyKnot: false,
        runThroatSpray: hitChecklist.applyMoveEffectsAndChance,
        runReactiveSwitch: false,
        runAttackerHerbs: true,
        runDefenderHerbs: false,
      });
      if (multiAttackerItemRes.updatedAttacker) {
        nextAtk = multiAttackerItemRes.updatedAttacker;
      }
      if (multiAttackerItemRes.attackerModifiersChanged) {
        nextAtkMods = multiAttackerItemRes.attackerModifiers;
        nextAtkChannels = multiAttackerItemRes.attackerChannels;
        atkModsChanged = true;
      }
      if (multiAttackerItemRes.notes.length > 0) {
        batchNotes.push(...multiAttackerItemRes.notes);
      }

      const headlineText = `${nextAtk.nickname} risolve ${selectedMove.nameIt} su ${plan.items.length} bersagli: ${agg.logLines.join(' | ')}${
        batchNotes.length > 0 ? ` • ${batchNotes.join(' • ')}` : ''
      }`;
      batchLogEntries.push(
        buildCombatLogEntry(
          isSupportMove ? 'status' : 'damage',
          headlineText,
          '-multi',
        ),
      );

      const multiLiveBattlePatch = {
        damageApplied: true,
        effectsApplied: true,
        hitResolved: true,
      };

      const multiPayload: MultiTargetCombatHitPayload = {
        attackerRefId,
        attackerOwnerId: combatantOwnerById[attackerRefId],
        updatedAttacker: nextAtk,
        ...(atkModsChanged ? { attackerStatModifiers: nextAtkMods } : {}),
        targetResolutions,
        ...(agg.moxieStacks > 0 ? { moxieStacksGained: agg.moxieStacks } : {}),
        ...(bfChanged ? { battlefieldPatch: nextBf } : {}),
        ...(activePendingReactions.length > 0
          ? { clearReactionBatchId: activeBatchId ?? '' }
          : {}),
        incrementAttackerActions: actionIncrementedForRoll ? 0 : 1,
        logEntries: batchLogEntries,
        ...(isLive && batchWeather !== undefined ? { weather: batchWeather } : {}),
        ...(isLive ? { liveBattlePatch: multiLiveBattlePatch } : {}),
      };

      if (isLive) {
        const commitRes = await commitRoomMultiTargetCombatHit(multiPayload);
        if (!commitRes) {
          surfaceLiveCommitFailure();
          return;
        }
      } else {
        commitMultiTargetCombatHit(multiPayload);
        if (batchWeather !== undefined) {
          setWeather(batchWeather);
        }
      }

      if (batchWillSpent) {
        setWillSpentForRoll(true);
      }
      if (zMoveConsumed || batchResetZMoveToggle) {
        setUseZMoveNext(false);
      }
      if (zMoveConsumed && batchZMoveTrainerPatch && updateTrainer) {
        updateTrainer(batchZMoveTrainerPatch);
      }

      setLastMultiHitSummary({
        moveName: selectedMove.nameIt,
        rows: summaryRows,
        moxieGain: agg.moxieStrengthGain,
      });
      setActionIncrementedForRoll(false);
      setPostMoveAppliedForRoll(true);
      setHitResolved(true);
      if (!isLive) {
        await patchLiveBattle(multiLiveBattlePatch);
      }
      return;
    }

    if (!defender || !defenderRefId || !defenderSpecies) {
      return;
    }

    let nextAttacker: PokemonInstance = {
      ...attacker,
      statuses: [...attacker.statuses],
    };
    let nextDefender: PokemonInstance = {
      ...defender,
      statuses: [...defender.statuses],
    };
    const initialDefenderInfatuated = Boolean(
      defender.isInfatuated ||
        defender.statuses.some((s) => s.id === 'infatuation'),
    );
    let nextAttackerMods: StatModifiers = { ...activeArena.attackerModifiers };
    let nextAttackerChannels: DetailedStatModifiers = {
      ...(activeArena.attackerModifierChannels ?? {}),
    };
    let nextDefenderMods: StatModifiers = { ...activeArena.defenderModifiers };
    let nextDefenderChannels: DetailedStatModifiers = {
      ...(activeArena.defenderModifierChannels ?? {}),
    };
    let defenderModifiersChanged = false;
    const pendingAttackerStatChanges: Partial<StatModifiers> = {};
    const pendingDefenderStatChanges: Partial<StatModifiers> = {};
    const pendingAttackerStatChannels: DetailedStatModifiers = {};
    const pendingDefenderStatChannels: DetailedStatModifiers = {};
    const queueStatChange = (
      side: 'attacker' | 'defender',
      stat: keyof StatModifiers,
      delta: number,
    ) => {
      if (!delta) return;
      const map =
        side === 'attacker'
          ? pendingAttackerStatChanges
          : pendingDefenderStatChanges;
      const channels =
        side === 'attacker'
          ? pendingAttackerStatChannels
          : pendingDefenderStatChannels;
      const prev = channels[stat] ?? { buff: 0, debuff: 0 };
      const nextBuff =
        delta > 0 ? Math.max(prev.buff, Math.min(3, delta)) : prev.buff;
      const nextDebuff =
        delta < 0 ? Math.max(prev.debuff, Math.min(3, -delta)) : prev.debuff;
      channels[stat] = { buff: nextBuff, debuff: nextDebuff };
      const net = nextBuff - nextDebuff;
      if (net !== 0) {
        map[stat] = net;
      } else {
        delete map[stat];
      }
    };
    const nextBattlefield: BattlefieldState = {
      ...activeBattlefield,
      attackerScreens: [...activeBattlefield.attackerScreens],
      defenderScreens: [...activeBattlefield.defenderScreens],
      attackerHazards: [...activeBattlefield.attackerHazards],
      defenderHazards: [...activeBattlefield.defenderHazards],
    };
    let nextWeather: WeatherId | undefined;
    let modifiersChanged = false;
    let battlefieldChanged = false;
    let singleConsumedZMove = false;
    let singleResetZMoveToggle = false;
    let singleZMoveTrainerPatch: Partial<Trainer> | null = null;
    let deferredPendingPivot: Parameters<typeof setPendingPivotSwitch>[0] = null;
    let deferredReactiveSwitch: Parameters<typeof setPendingEmergencyPivot>[0] = null;

    const logEntries: CombatLogEntry[] = [];
    if (shatteredWorldLogText) {
      logEntries.push(
        buildCombatLogEntry('info', shatteredWorldLogText, '-shattered'),
      );
    }
    const notes: string[] = [];

    // Accendilotta (Stance Change) pre-mossa condivisa — Corebook v3.0 ITA [p. 552]
    const singleStanceRes = resolvePreMoveStancePipeline({
      attacker: nextAttacker,
      move: selectedMove,
      currentRound: activeArena.round,
      masterOverride: Boolean(masterBattleOptions?.allowFreeTransformations),
    });
    nextAttacker = singleStanceRes.updatedAttacker;
    if (singleStanceRes.notes.length > 0) {
      notes.push(...singleStanceRes.notes);
    }

    // Support Z-Move activation in single-target one-tap flow (Corebook v3.0 ITA [p. 626])
    if (isSupportMove && useZMoveNext) {
      const singleZTrainerId =
        (attackerRefId ? combatantOwnerById?.[attackerRefId] : undefined) ??
        (isLive ? (roomPlayerId ?? undefined) : 'local-player');
      const singleAllowFree = Boolean(
        masterBattleOptions?.allowFreeTransformations,
      );
      const singleZRes = activateZMove(nextBattlefield.attackerTransform, {
        pokemon: nextAttacker,
        ...(trainer ? { trainer } : {}),
        zMoveUsedToday: Boolean(trainer?.zMoveUsedToday),
        battlefield: nextBattlefield,
        trainerId: singleZTrainerId,
        allowFree: singleAllowFree,
      });
      if (!singleZRes.ok) {
        singleResetZMoveToggle = true;
        logEntries.push(buildCombatLogEntry('info', singleZRes.messageIt));
      } else {
        if (singleZRes.pokemonWillSpent > 0 && singleZRes.updatedPokemon) {
          nextAttacker = {
            ...nextAttacker,
            currentWill: singleZRes.updatedPokemon.currentWill,
          };
        }
        singleZMoveTrainerPatch = {
          zMoveUsedToday: true,
          ...(singleZRes.trainerWillSpent > 0 &&
          typeof singleZRes.updatedTrainer?.currentWill === 'number'
            ? { currentWill: singleZRes.updatedTrainer.currentWill }
            : {}),
        };
        if (singleZRes.warningIt) {
          logEntries.push(buildCombatLogEntry('info', singleZRes.warningIt));
        }
        singleConsumedZMove = true;
        const nextTransform = singleZRes.transform;
        nextBattlefield.attackerTransform = nextTransform;
        if (attackerRefId) {
          nextBattlefield.transformsByRefId = {
            ...(nextBattlefield.transformsByRefId ?? {}),
            [attackerRefId]: nextTransform,
          };
        }
        nextBattlefield.zMoveUsedInBattle = true;
        if (singleZTrainerId) {
          nextBattlefield.zMoveUsedByTrainerId = {
            ...(nextBattlefield.zMoveUsedByTrainerId ?? {}),
            [singleZTrainerId]: true,
          };
        }
        battlefieldChanged = true;
        logEntries.push(
          buildCombatLogEntry(
            'info',
            `⚡ ${nextAttacker.nickname} attiva una Mossa Z di Supporto (${selectedMove.nameIt})!`,
            '-zsup',
          ),
        );
      }
    }

    // Auto-roll damage if offensive move and damage hasn't been rolled yet
    let resolvedDamage = effectiveDamageResult;
    let rolledDamageNow = false;
    if (
      !isSupportMove &&
      !resolvedDamage &&
      hitChecklist.applyDamageAndRecoil &&
      !(effectiveReactionResult?.succeeded ?? false)
    ) {
      const singleZTrainerId =
        (attackerRefId ? combatantOwnerById?.[attackerRefId] : undefined) ??
        (isLive ? (roomPlayerId ?? undefined) : 'local-player');
      const singleAllowFree = Boolean(
        masterBattleOptions?.allowFreeTransformations,
      );
      const singleZRes = useZMoveNext
        ? activateZMove(nextBattlefield.attackerTransform, {
            pokemon: nextAttacker,
            ...(trainer ? { trainer } : {}),
            zMoveUsedToday: Boolean(trainer?.zMoveUsedToday),
            battlefield: nextBattlefield,
            trainerId: singleZTrainerId,
            allowFree: singleAllowFree,
          })
        : null;
      const consumedZMove = Boolean(singleZRes?.ok);
      if (singleZRes && !singleZRes.ok) {
        singleResetZMoveToggle = true;
        logEntries.push(buildCombatLogEntry('info', singleZRes.messageIt));
      } else if (singleZRes?.ok) {
        if (singleZRes.pokemonWillSpent > 0 && singleZRes.updatedPokemon) {
          nextAttacker = {
            ...nextAttacker,
            currentWill: singleZRes.updatedPokemon.currentWill,
          };
        }
        singleZMoveTrainerPatch = {
          zMoveUsedToday: true,
          ...(singleZRes.trainerWillSpent > 0 &&
          typeof singleZRes.updatedTrainer?.currentWill === 'number'
            ? { currentWill: singleZRes.updatedTrainer.currentWill }
            : {}),
        };
        if (singleZRes.warningIt) {
          logEntries.push(buildCombatLogEntry('info', singleZRes.warningIt));
        }
      }
      resolvedDamage = rollDamage(
        {
          attacker: nextAttacker,
          attackerSpecies,
          defender: nextDefender,
          defenderSpecies,
          move: selectedMove,
          defenseMode: activeDefenseMode,
          actionNumber: activeArena.attackerActionNumber,
          isCriticalHit: effectiveAccuracyResult.isCriticalHit,
          attackerModifiers: nextAttackerMods,
          defenderModifiers: activeArena.defenderModifiers,
          ignoredPainSuccesses: attackerIgnoredPain,
          holdBackHalf: effectiveHoldBackHalf,
          useSheerForce: effectiveUseSheerForce,
          shieldReduction: effectiveShieldActive
            ? getDefenderShieldReduction(nextDefender, data.movesMap)
            : 0,
          weather: activeWeather,
          terrain: nextBattlefield.terrain,
          defenderScreens: nextBattlefield.defenderScreens,
          attackerTransform: nextBattlefield.attackerTransform,
          defenderTransform: nextBattlefield.defenderTransform,
          useZMove: consumedZMove,
          defenderCover: nextBattlefield.defenderCover,
          envChallenge: nextBattlefield.envChallenge,
          itemsMap: data.itemsMap,
          activePokemon: collectActiveBattlefieldPokemon({
            allActiveIds: battleSides.allActiveIds,
            combatantsById,
            fallback: [nextAttacker, nextDefender],
          }),
        },
        data.typeChart,
      );
      rolledDamageNow = true;
      const consumedTeraFirstMove = shouldConsumeTeraFirstMove({
        attackerTransform: nextBattlefield.attackerTransform,
        attackerSpecies,
        effectiveAttackerTypes: getEffectiveTypesWithEnvironment(
          attackerSpecies.types,
          nextBattlefield.envChallenge,
        ),
        move: selectedMove,
        effectiveMoveType: resolveEffectiveMoveTypeWithContext(
          selectedMove,
          buildBattleContext({
            weather: activeWeather,
            terrain: nextBattlefield.terrain,
            activeTransform: nextBattlefield.attackerTransform,
          }),
        ),
      });
      const singleUsedMaxMove = isMaxTransformation(
        nextBattlefield.attackerTransform,
      );
      if (singleUsedMaxMove) {
        const maxLimitCheck = checkMaxMoveRoundLimit(
          nextBattlefield.attackerTransform,
          {
            masterOverride: Boolean(
              masterBattleOptions?.allowFreeTransformations,
            ),
            pokemonName: nextAttacker.nickname,
            moveName: getDynamaxMoveNameIt(
              selectedMove.type,
              selectedMove.category,
            ),
          },
        );
        if (maxLimitCheck.warningIt && !notes.includes(maxLimitCheck.warningIt)) {
          notes.push(maxLimitCheck.warningIt);
        }
      }
      if (consumedZMove || consumedTeraFirstMove || singleUsedMaxMove) {
        let nextTransform =
          consumedZMove && singleZRes
            ? singleZRes.transform
            : (nextBattlefield.attackerTransform ?? createEmptyTransformation());
        if (consumedZMove) {
          singleConsumedZMove = true;
          nextBattlefield.zMoveUsedInBattle = true;
          if (singleZTrainerId) {
            nextBattlefield.zMoveUsedByTrainerId = {
              ...(nextBattlefield.zMoveUsedByTrainerId ?? {}),
              [singleZTrainerId]: true,
            };
          }
        }
        if (consumedTeraFirstMove) {
          nextTransform = markTeraFirstMoveUsed(nextTransform);
        }
        if (singleUsedMaxMove) {
          nextTransform = markMaxMoveUsedThisRound(nextTransform);
        }
        nextBattlefield.attackerTransform = nextTransform;
        if (attackerRefId) {
          nextBattlefield.transformsByRefId = {
            ...(nextBattlefield.transformsByRefId ?? {}),
            [attackerRefId]: nextTransform,
          };
        }
        battlefieldChanged = true;
      }
      const moveDisplayName =
        nextBattlefield.attackerTransform?.kind === 'dynamax' ||
        nextBattlefield.attackerTransform?.kind === 'gigamax'
          ? getDynamaxMoveNameIt(selectedMove.type, selectedMove.category)
          : selectedMove.nameIt;
      const dmgNotes = [
        resolvedDamage.contactAbilityNote,
        resolvedDamage.lifeOrbNote,
        resolvedDamage.shellBellNote,
      ].filter(Boolean);
      logEntries.push(
        buildCombatLogEntry(
          'damage',
          `${moveDisplayName} vs ${nextDefender.nickname}: ${resolvedDamage.formulaSummaryText}${
            dmgNotes.length > 0 ? ` • ${dmgNotes.join(' • ')}` : ''
          }`,
          '-dmgroll',
        ),
      );
    }

    // 4. Universal Will Point spend (-1 PV for any move with costsWillPoint on Accuracy success)
    let singleWillSpent = false;
    if (
      hitChecklist.spendWillPoint &&
      selectedMove.costsWillPoint &&
      !willSpentForRoll
    ) {
      const willRes = resolveWillPointOnAccuracy({
        pokemon: nextAttacker,
        move: selectedMove,
        accuracySucceeded: effectiveAccuracyResult
          ? effectiveAccuracyResult.hit
          : true,
        alreadySpent: willSpentForRoll,
      });
      if (willRes.spent) {
        nextAttacker = willRes.updatedPokemon;
        singleWillSpent = true;
      }
      if (willRes.noteIt) {
        notes.push(willRes.noteIt);
      }
    }

    // 1. Damage, Sturdy/Focus Sash survival, Move Recoil & Life Orb
    let actualDamage = 0;
    let defenderFainted = false;
    if (
      hitChecklist.applyDamageAndRecoil &&
      !isSupportMove &&
      resolvedDamage &&
      !(effectiveReactionResult?.succeeded ?? false)
    ) {
      const singleDmgOpts = buildDamageApplicationOptions({
        attacker: nextAttacker,
        move: selectedMove,
        damageResult: resolvedDamage,
        isZMove: Boolean(resolvedDamage.isZMove || singleConsumedZMove),
        masterOverride: Boolean(masterBattleOptions?.allowFreeTransformations),
        itemsMap: data.itemsMap,
      });
      const singleActivePokemon = collectActiveBattlefieldPokemon({
        allActiveIds: battleSides.allActiveIds,
        combatantsById,
        fallback: [nextAttacker, nextDefender],
      });
      const dmgRes = applyDamageToPokemon(
        nextDefender,
        defenderSpecies,
        resolvedDamage.finalDamage,
        activeDefenseMode,
        {
          ...singleDmgOpts,
          activePokemon: singleActivePokemon,
        },
      );
      nextDefender = dmgRes.updatedPokemon;
      actualDamage = dmgRes.actualDamage;
      defenderFainted = dmgRes.fainted;

      if (dmgRes.survivalNoteIt) {
        notes.push(dmgRes.survivalNoteIt);
      } else {
        if (dmgRes.sturdyTriggered) {
          notes.push('resiste con 1 PS grazie a Vigore!');
        }
        if (dmgRes.focusSashTriggered) {
          notes.push('resiste con 1 PS grazie al Focalnastro (consumato)!');
        }
      }
      if (singleDmgOpts.isLethal && actualDamage > 0) {
        notes.push(`+${actualDamage} Danni Letali`);
      }

      let recoilTotal = 0;
      const lifeOrbRecoil = resolvedDamage.lifeOrbRecoilToAttacker ?? 0;
      if (lifeOrbRecoil > 0) {
        recoilTotal += lifeOrbRecoil;
        notes.push(`${nextAttacker.nickname} −${lifeOrbRecoil} PS (Assorbisfera)`);
      }
      const moveRecoil = resolveMoveRecoilDamage({
        move: selectedMove,
        damageResult: resolvedDamage,
        attacker: nextAttacker,
        activePokemon: singleActivePokemon,
      });
      if (moveRecoil.recoilDamage > 0) {
        recoilTotal += moveRecoil.recoilDamage;
      }
      if (moveRecoil.notes.length > 0) {
        notes.push(...moveRecoil.notes);
      }
      if (recoilTotal > 0) {
        nextAttacker = {
          ...nextAttacker,
          currentHp: Math.max(0, nextAttacker.currentHp - recoilTotal),
        };
      }
    }

    // Smack Down (Abbattimento) grounds a defender currently in 'sky' out-of-range
    const moveKeyLower = selectedMove.id.trim().toLowerCase();
    const moveNameLower = selectedMove.nameIt.trim().toLowerCase();
    if (
      !attackDodged &&
      nextDefender.outOfRange?.zone === 'sky' &&
      (moveKeyLower === 'abbattimento' ||
        moveKeyLower === 'smack-down' ||
        moveNameLower === 'abbattimento')
    ) {
      nextDefender = { ...nextDefender, outOfRange: null };
      notes.push(`${nextDefender.nickname} viene abbattuto al suolo!`);
    }

    // Pre-compute post-move effects once (used by items 2 & 3 and atomic resolver)
    const postRes = resolvePostMoveEffects({
      move: selectedMove,
      attacker: nextAttacker,
      defender: nextDefender,
      attackerTypes: attackerSpecies.types,
      defenderTypes: defenderSpecies.types,
      attackerMaxHp: attackerDerived?.maxHp,
      attackerTransform: nextBattlefield.attackerTransform,
      defenderTransform: nextBattlefield.defenderTransform,
      damageDealt: attackDodged ? 0 : actualDamage,
      weather: activeWeather,
      terrain: nextBattlefield.terrain,
      chanceResults: attackDodged ? [] : resolvedDamage?.chanceResults,
      itemsMap: data.itemsMap,
      activePokemon: collectActiveBattlefieldPokemon({
        allActiveIds: battleSides.allActiveIds,
        combatantsById,
        fallback: [nextAttacker, nextDefender],
      }),
    });

    // 2. Guaranteed Status, Chance Effects, Volatile Badges, Direct Heal & Atomic Stat Changes
    const singleAttackerIsMax = isMaxTransformation(
      nextBattlefield.attackerTransform,
    );
    if (singleAttackerIsMax && !rolledDamageNow) {
      const maxLimitCheck = checkMaxMoveRoundLimit(
        nextBattlefield.attackerTransform,
        {
          masterOverride: Boolean(masterBattleOptions?.allowFreeTransformations),
          pokemonName: nextAttacker.nickname,
          moveName: getDynamaxMoveNameIt(
            selectedMove.type,
            selectedMove.category,
          ),
        },
      );
      if (maxLimitCheck.warningIt && !notes.includes(maxLimitCheck.warningIt)) {
        notes.push(maxLimitCheck.warningIt);
      }
      const nextMaxTransform = markMaxMoveUsedThisRound(
        nextBattlefield.attackerTransform,
      );
      nextBattlefield.attackerTransform = nextMaxTransform;
      if (attackerRefId) {
        nextBattlefield.transformsByRefId = {
          ...(nextBattlefield.transformsByRefId ?? {}),
          [attackerRefId]: nextMaxTransform,
        };
      }
      battlefieldChanged = true;
    }

    if (hitChecklist.applyMoveEffectsAndChance && !singleAttackerIsMax) {
      const atkHeldMeta = getHeldItemBattleMetadata(
        nextAttacker.heldItem,
        data.itemsMap,
      );
      if (atkHeldMeta.isChoiceItem && !nextAttacker.choiceLockedMoveId) {
        nextAttacker = {
          ...nextAttacker,
          choiceLockedMoveId: selectedMove.id,
        };
      }

      if (attackerDerived) {
        const healRes = applyMoveHealing({
          pokemon: nextAttacker,
          maxHp: attackerDerived.maxHp,
          move: selectedMove,
          context: buildBattleContext({
            weather: activeWeather,
            terrain: nextBattlefield.terrain,
            timeOfDay: activeSceneClock?.timeOfDay,
          }),
          sourceLabelIt: selectedMove.nameIt,
        });
        nextAttacker = healRes.updatedPokemon;
        if (healRes.noteIt) {
          notes.push(healRes.noteIt);
        }
      }

      const skipAttackerStatKeys: Array<keyof StatModifiers> = [];
      if (
        hitChecklist.applyFieldDrainAndPivot &&
        postRes.attackerStatChanges
      ) {
        for (const [k, v] of Object.entries(postRes.attackerStatChanges)) {
          if (typeof v === 'number' && v !== 0) {
            skipAttackerStatKeys.push(k as keyof StatModifiers);
          }
        }
      }

      const defenderShieldNegatesEffects =
        !attackDodged &&
        activePendingReactions.some(
          (r) =>
            r.defenderRefId === defenderRefId &&
            r.status === 'resolved' &&
            doesReactionSummaryNegateAdditionalEffects(
              r.reactionSummary ?? r.resolvedSummary,
            ),
        );
      if (defenderShieldNegatesEffects) {
        notes.push(
          `🛡️ Lo Scudo di ${nextDefender.nickname} nega gli effetti aggiuntivi di ${selectedMove.nameIt}!`,
        );
      }
      const singleSecondaryRes = resolveTargetSecondaryEffects({
        move: selectedMove,
        attacker: nextAttacker,
        target: nextDefender,
        targetSpecies: defenderSpecies,
        weather: activeWeather,
        terrain: nextBattlefield.terrain,
        attackDodged: attackDodged || defenderShieldNegatesEffects,
        applySelfEffects: true,
        skipAttackerStatKeys,
        attackerModifiers: nextAttackerMods,
        attackerChannels: nextAttackerChannels,
        targetModifiers: activeArena.defenderModifiers,
        targetChannels: resolveCombatantModifierChannels({
          arena: activeArena,
          refId: defenderRefId,
          attackerRefId,
          defenderRefId,
        }),
        chanceResults: resolvedDamage?.chanceResults,
        postMoveFlinch: defenderShieldNegatesEffects
          ? false
          : postRes.applyFlinchToDefender,
        postMoveTrappedRounds: defenderShieldNegatesEffects
          ? 0
          : postRes.applyTrappedRoundsToDefender,
        targetTransform: nextBattlefield.defenderTransform,
        itemsMap: data.itemsMap,
      });
      nextAttacker = singleSecondaryRes.updatedAttacker;
      nextDefender = singleSecondaryRes.updatedTarget;
      const preBatonItemRes = resolvePostHitHeldItemPipeline({
        attacker: nextAttacker,
        defender: nextDefender,
        attackerSpecies,
        move: selectedMove,
        currentRound: activeArena.round,
        defenderWasInfatuatedBefore: initialDefenderInfatuated,
        attackerModifiers: nextAttackerMods,
        attackerChannels: nextAttackerChannels,
        weather: activeWeather,
        terrain: nextBattlefield.terrain,
        attackerTransform: nextBattlefield.attackerTransform,
        itemsMap: data.itemsMap,
        runDestinyKnot: true,
        runThroatSpray: true,
        runReactiveSwitch: false,
        runAttackerHerbs: false,
        runDefenderHerbs: false,
      });
      if (preBatonItemRes.updatedAttacker) {
        nextAttacker = preBatonItemRes.updatedAttacker;
      }
      if (preBatonItemRes.throatSprayTriggered) {
        queueStatChange('attacker', 'special', 1);
      }
      if (preBatonItemRes.notes.length > 0) {
        notes.push(...preBatonItemRes.notes);
      }
      for (const [k, v] of Object.entries(
        singleSecondaryRes.attackerStatDeltas,
      ) as Array<[keyof StatModifiers, number | undefined]>) {
        if (typeof v === 'number' && v !== 0) {
          queueStatChange('attacker', k, v);
        }
      }
      for (const [k, v] of Object.entries(
        singleSecondaryRes.targetStatDeltas,
      ) as Array<[keyof StatModifiers, number | undefined]>) {
        if (typeof v === 'number' && v !== 0) {
          queueStatChange('defender', k, v);
        }
      }
      for (const secNote of singleSecondaryRes.notes) {
        if (!notes.includes(secNote)) {
          notes.push(secNote);
        }
      }

      const wasClashed = Boolean(
        effectiveReactionResult?.succeeded &&
          effectiveReactionResult.reactionType === 'clash',
      );
      const wasDodged = attackDodged && !wasClashed;
      const rechargeRes = recordRechargeAction({
        pokemon: nextAttacker,
        move: selectedMove,
        accuracySucceeded: effectiveAccuracyResult
          ? effectiveAccuracyResult.hit
          : true,
        wasDodged,
        wasClashed,
      });
      if (rechargeRes.triggered) {
        nextAttacker = rechargeRes.updatedPokemon;
        nextBattlefield.attackerMustRecharge = true;
        battlefieldChanged = true;
        if (rechargeRes.noteIt) {
          notes.push(rechargeRes.noteIt);
        }
      }
    }

    // 3. Field (Weather/Terrain/Screens/Hazards), Drain + Shell Bell + Malcomune & Pivot Switch
    let appliedPainSplitDamageInOneTap = false;
    if (hitChecklist.applyFieldDrainAndPivot) {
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
            terrain: nextBattlefield.terrain,
          }),
          sourceLabelIt:
            selectedMove.id.trim().toLowerCase() === 'malcomune'
              ? selectedMove.nameIt
              : 'Assorbimento / Conchinella',
        });
        nextAttacker = postHealRes.updatedPokemon;
        if (postHealRes.softWarningIt) {
          notes.push(postHealRes.softWarningIt);
        }
      }
      if (!attackDodged && (postRes.defenderNeutralDamage ?? 0) > 0) {
        const painSplitRes = applyPainSplitNeutralDamage(
          nextDefender,
          postRes.defenderNeutralDamage,
        );
        if (painSplitRes.appliedDamage > 0) {
          nextDefender = painSplitRes.updatedDefender;
          appliedPainSplitDamageInOneTap = true;
        }
      }
      if (postRes.nextWeather) {
        nextWeather = postRes.nextWeather;
        nextBattlefield.weatherRoundsLeft = postRes.weatherRounds;
        battlefieldChanged = true;
      }
      if (postRes.clearTerrain) {
        nextBattlefield.terrain = 'none';
        nextBattlefield.terrainRoundsLeft = 0;
        delete nextBattlefield.grassyTerrainOwnerSide;
        battlefieldChanged = true;
      }
      if (postRes.nextTerrain) {
        nextBattlefield.terrain = postRes.nextTerrain;
        nextBattlefield.terrainRoundsLeft = postRes.terrainRounds;
        if (postRes.nextTerrain === 'grassy') {
          nextBattlefield.grassyTerrainOwnerSide = 'attacker';
        } else {
          delete nextBattlefield.grassyTerrainOwnerSide;
        }
        battlefieldChanged = true;
        const singleTerrainAct = applyTerrainActivationToCombatants(
          postRes.nextTerrain,
          [
            {
              refId: attackerRefId,
              pokemon: nextAttacker,
              species: attackerSpecies,
              activeTransform: nextBattlefield.attackerTransform,
              fieldContext: nextDefender
                ? { opponents: [nextDefender] }
                : undefined,
            },
            ...(nextDefender &&
            defenderRefId &&
            defenderRefId !== attackerRefId
              ? [
                  {
                    refId: defenderRefId,
                    pokemon: nextDefender,
                    species: defenderSpecies,
                    activeTransform: nextBattlefield.defenderTransform,
                    fieldContext: { opponents: [nextAttacker] },
                  },
                ]
              : []),
          ],
          { itemsMap: data.itemsMap },
        );
        if (singleTerrainAct.updatedByRefId[attackerRefId]) {
          nextAttacker = singleTerrainAct.updatedByRefId[attackerRefId];
        }
        if (
          defenderRefId &&
          singleTerrainAct.updatedByRefId[defenderRefId]
        ) {
          nextDefender = singleTerrainAct.updatedByRefId[defenderRefId];
        }
        if (singleTerrainAct.summariesIt.length > 0) {
          notes.push(...singleTerrainAct.summariesIt);
        }
      }
      if (postRes.clearAllScreens) {
        nextBattlefield.attackerScreens = [];
        nextBattlefield.defenderScreens = [];
        nextBattlefield.screenRoundsLeft = { attacker: {}, defender: {} };
        battlefieldChanged = true;
      } else if (postRes.clearDefenderScreens) {
        nextBattlefield.defenderScreens = [];
        nextBattlefield.screenRoundsLeft = {
          attacker: { ...(nextBattlefield.screenRoundsLeft?.attacker ?? {}) },
          defender: {},
        };
        battlefieldChanged = true;
      }
      if (postRes.clearAllSubstitutes) {
        if ((nextAttacker.substituteHp ?? 0) > 0) {
          const clearedAtk: PokemonInstance = { ...nextAttacker };
          delete clearedAtk.substituteHp;
          nextAttacker = clearedAtk;
        }
        if ((nextDefender.substituteHp ?? 0) > 0) {
          const clearedDef: PokemonInstance = { ...nextDefender };
          delete clearedDef.substituteHp;
          nextDefender = clearedDef;
        }
      }
      if (postRes.clearDefenderShield) {
        void patchLiveBattle({ shieldActive: false });
      }
      if (postRes.addAttackerScreen) {
        const sc = postRes.addAttackerScreen;
        if (!nextBattlefield.attackerScreens.includes(sc)) {
          nextBattlefield.attackerScreens = [
            ...nextBattlefield.attackerScreens,
            sc,
          ];
        }
        nextBattlefield.screenRoundsLeft = {
          attacker: {
            ...(nextBattlefield.screenRoundsLeft?.attacker ?? {}),
            [sc]: postRes.screenRounds,
          },
          defender: { ...(nextBattlefield.screenRoundsLeft?.defender ?? {}) },
        };
        battlefieldChanged = true;
      }
      if (postRes.addDefenderHazard) {
        const hz = postRes.addDefenderHazard;
        if (!nextBattlefield.defenderHazards.includes(hz)) {
          nextBattlefield.defenderHazards = [
            ...nextBattlefield.defenderHazards,
            hz,
          ];
          battlefieldChanged = true;
        }
      }
      if (postRes.attackerStatChanges) {
        for (const [k, delta] of Object.entries(
          postRes.attackerStatChanges,
        ) as Array<[keyof StatModifiers, number | undefined]>) {
          if (typeof delta === 'number' && delta !== 0) {
            queueStatChange('attacker', k, delta);
          }
        }
      }
      if (!attackDodged && postRes.defenderStatBoosts) {
        for (const [k, delta] of Object.entries(
          postRes.defenderStatBoosts,
        ) as Array<[keyof StatModifiers, number | undefined]>) {
          if (typeof delta === 'number' && delta !== 0) {
            queueStatChange('defender', k, delta);
          }
        }
      }
      if (!attackDodged && postRes.triggersPivotSwitch && attackerRefId) {
        const isBatonPass = Boolean(postRes.isBatonPass);
        for (const [statKey, delta] of Object.entries(
          pendingAttackerStatChanges,
        ) as Array<[keyof StatModifiers, number | undefined]>) {
          if (typeof delta !== 'number' || delta === 0) continue;
          const appliedChannel = applyStatChangeToChannels({
            modifiers: nextAttackerMods,
            channels: nextAttackerChannels,
            stat: statKey,
            delta,
            sourceLabelIt: selectedMove.nameIt,
          });
          nextAttackerMods = appliedChannel.modifiers;
          nextAttackerChannels = appliedChannel.channels;
        }
        const batonPassPayload = isBatonPass
          ? extractBatonPassPayload(
              nextAttacker,
              nextAttackerMods,
              nextAttackerChannels,
            )
          : undefined;
        deferredPendingPivot = {
          side: 'attacker',
          fromRefId: attackerRefId,
          fromNickname: nextAttacker.nickname,
          moveNameIt: selectedMove.nameIt,
          passesStatBoosts: postRes.passesStatBoosts || isBatonPass,
          savedActionNumber: activeArena.attackerActionNumber,
          savedModifiers: { ...nextAttackerMods },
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
      for (const ev of postRes.eventsIt) {
        if (!notes.includes(ev)) {
          notes.push(ev);
        }
      }
    }

    // 5. Real Contact (Helmet/Rough Skin + Status Abilities), Moxie on KO & Held Berries
    if (hitChecklist.applyContactAndBerries) {
      const contactRecoil = resolvedDamage?.contactRecoilToAttacker ?? 0;
      if (contactRecoil > 0) {
        nextAttacker = {
          ...nextAttacker,
          currentHp: Math.max(0, nextAttacker.currentHp - contactRecoil),
        };
        const contactReason =
          resolvedDamage?.contactAbilityNote ?? 'Danno da contatto';
        notes.push(
          `${nextAttacker.nickname} −${contactRecoil} PS (${contactReason})`,
        );
      }

      if (!(effectiveReactionResult?.succeeded ?? false)) {
        const contactStatusRes = resolveContactStatusAbilities({
          attacker: nextAttacker,
          defender: nextDefender,
          attackerTypes: attackerSpecies.types,
          defenderTypes: defenderSpecies.types,
          move: selectedMove,
          itemsMap: data.itemsMap,
          weather: activeWeather,
          activePokemon: collectActiveBattlefieldPokemon({
            allActiveIds: battleSides.allActiveIds,
            combatantsById,
            fallback: [nextAttacker, nextDefender],
          }),
        });
        if (contactStatusRes.updatedAttacker) {
          nextAttacker = contactStatusRes.updatedAttacker;
        }
        if (contactStatusRes.updatedDefender) {
          nextDefender = contactStatusRes.updatedDefender;
        }
        if (contactStatusRes.attackerStatus) {
          const stRes = applyStatusEffect(
            nextAttacker,
            attackerSpecies,
            contactStatusRes.attackerStatus,
            buildBattleContext({
              terrain: nextBattlefield.terrain,
              weather: activeWeather,
              activeTransform: nextBattlefield.attackerTransform,
              attackerAbility: nextDefender,
              sourcePokemon: nextDefender,
              itemsMap: data.itemsMap,
            }),
          );
          if (!stRes.blockedReason) {
            nextAttacker = stRes.updatedPokemon;
          }
        }
        if (contactStatusRes.defenderStatus) {
          const stRes = applyStatusEffect(
            nextDefender,
            defenderSpecies,
            contactStatusRes.defenderStatus,
            buildBattleContext({
              terrain: nextBattlefield.terrain,
              weather: activeWeather,
              activeTransform: nextBattlefield.defenderTransform,
              attackerAbility: nextAttacker,
              sourcePokemon: nextAttacker,
              itemsMap: data.itemsMap,
            }),
          );
          if (!stRes.blockedReason) {
            nextDefender = stRes.updatedPokemon;
          }
        }
        if (contactStatusRes.logs.length > 0) {
          notes.push(...contactStatusRes.logs);
        }
      }

      const moxieRes = resolveMoxieOnKo({
        attacker: nextAttacker,
        defenderHpAfter: nextDefender.currentHp,
        currentChannels: nextAttackerChannels,
        fallbackStrengthNet: nextAttackerMods.strength,
      });
      if (moxieRes.triggered) {
        if (moxieRes.nextChannels) {
          nextAttackerChannels = moxieRes.nextChannels;
        }
        if (moxieRes.changed) {
          nextAttackerMods = {
            ...nextAttackerMods,
            strength: moxieRes.netStrength,
          };
          modifiersChanged = true;
        }
        if (moxieRes.logIt) {
          notes.push(moxieRes.logIt);
        }
      }

      // Held Berries on both Defender and Attacker (with Agitazione / Unnerve suppression)
      const berryOverrides = {
        [attackerRefId]: nextAttacker,
        [defenderRefId]: nextDefender,
      };
      const defBerry = applyHeldBerryWithUnnerve(
        nextDefender,
        defenderSpecies,
        defenderRefId,
        berryOverrides,
      );
      nextDefender = defBerry.pokemon;
      if (defBerry.logText) {
        notes.push(defBerry.logText);
      }

      const atkBerry = applyHeldBerryWithUnnerve(
        nextAttacker,
        attackerSpecies,
        attackerRefId,
        { [attackerRefId]: nextAttacker, [defenderRefId]: nextDefender },
      );
      nextAttacker = atkBerry.pokemon;
      if (atkBerry.logText) {
        notes.push(atkBerry.logText);
      }
    }

    // Shared post-hit held-item pipeline tail (Cartelrosso/Pulsantefuga, Erbachiara, Mentalerba)
    const singleHeldItemPipelineRes = resolvePostHitHeldItemPipeline({
      attacker: nextAttacker,
      defender: nextDefender,
      attackerSpecies,
      move: selectedMove,
      damageTaken: actualDamage,
      attackNegated: Boolean(effectiveReactionResult?.succeeded),
      currentRound: activeArena.round,
      defenderWasInfatuatedBefore: initialDefenderInfatuated,
      attackerModifiers: nextAttackerMods,
      attackerChannels: nextAttackerChannels,
      defenderModifiers: nextDefenderMods,
      defenderChannels: nextDefenderChannels,
      weather: activeWeather,
      terrain: nextBattlefield.terrain,
      attackerTransform: nextBattlefield.attackerTransform,
      itemsMap: data.itemsMap,
      runDestinyKnot: false,
      runThroatSpray: false,
      runReactiveSwitch:
        hitChecklist.applyContactAndBerries &&
        actualDamage > 0 &&
        nextDefender.currentHp > 0,
      runAttackerHerbs: true,
      runDefenderHerbs: true,
    });
    if (singleHeldItemPipelineRes.updatedAttacker) {
      nextAttacker = singleHeldItemPipelineRes.updatedAttacker;
    }
    if (singleHeldItemPipelineRes.updatedDefender) {
      nextDefender = singleHeldItemPipelineRes.updatedDefender;
    }
    if (singleHeldItemPipelineRes.attackerModifiersChanged) {
      nextAttackerMods = singleHeldItemPipelineRes.attackerModifiers;
      nextAttackerChannels = singleHeldItemPipelineRes.attackerChannels;
      modifiersChanged = true;
      for (const clearedKey of singleHeldItemPipelineRes.attackerWhiteHerbClearedChannels) {
        if ((pendingAttackerStatChanges[clearedKey] ?? 0) < 0) {
          delete pendingAttackerStatChanges[clearedKey];
        }
      }
    }
    if (singleHeldItemPipelineRes.defenderModifiersChanged) {
      nextDefenderMods = singleHeldItemPipelineRes.defenderModifiers;
      nextDefenderChannels = singleHeldItemPipelineRes.defenderChannels;
      defenderModifiersChanged = true;
      for (const clearedKey of singleHeldItemPipelineRes.defenderWhiteHerbClearedChannels) {
        if ((pendingDefenderStatChanges[clearedKey] ?? 0) < 0) {
          delete pendingDefenderStatChanges[clearedKey];
        }
      }
    }
    if (singleHeldItemPipelineRes.notes.length > 0) {
      notes.push(...singleHeldItemPipelineRes.notes);
    }
    if (singleHeldItemPipelineRes.reactiveSwitch?.triggered) {
      if (singleHeldItemPipelineRes.reactiveSwitch.switchTarget === 'defender') {
        deferredReactiveSwitch = {
          side: 'defender',
          fromRefId: defenderRefId,
          pokemonId: nextDefender.instanceId,
          fromNickname: nextDefender.nickname,
          savedActionNumber: activeArena.defenderActionNumber,
          savedInit: effectiveDefenderInit,
        };
      } else if (
        singleHeldItemPipelineRes.reactiveSwitch.switchTarget === 'attacker'
      ) {
        deferredReactiveSwitch = {
          side: 'attacker',
          fromRefId: attackerRefId,
          pokemonId: nextAttacker.instanceId,
          fromNickname: nextAttacker.nickname,
          savedActionNumber: activeArena.attackerActionNumber,
          savedInit: effectiveAttackerInit,
        };
      }
    }

    // Final cleanup: clear flinch on attacker and sanitize 2-turn state on KO / sleep / freeze / flinch
    nextAttacker = sanitizeTwoTurnState(clearFlinchAfterAction(nextAttacker));
    nextDefender = sanitizeTwoTurnState(nextDefender);

    const arenaPatch: Partial<ArenaState> = {};
    if (modifiersChanged) {
      arenaPatch.attackerModifiers = nextAttackerMods;
      arenaPatch.attackerModifierChannels = nextAttackerChannels;
    }
    if (defenderModifiersChanged) {
      arenaPatch.defenderModifiers = nextDefenderMods;
      arenaPatch.defenderModifierChannels = nextDefenderChannels;
    }
    if (battlefieldChanged) {
      arenaPatch.battlefield = nextBattlefield;
    }

    // Update KO completion state in turnTracker if active
    if (
      activeTurnTracker.active &&
      (nextDefender.currentHp <= 0 || nextAttacker.currentHp <= 0)
    ) {
      const nextEntries = activeTurnTracker.entries.map((entry) => {
        if (entry.refId === defenderRefId && nextDefender.currentHp <= 0) {
          return { ...entry, turnCompleted: true };
        }
        if (entry.refId === attackerRefId && nextAttacker.currentHp <= 0) {
          return { ...entry, turnCompleted: true };
        }
        return entry;
      });
      arenaPatch.turnTracker = {
        ...activeTurnTracker,
        entries: nextEntries,
      };
    }

    const extraPerishUpdated: PokemonInstance[] = [];
    if (hitChecklist.applyFieldDrainAndPivot && postRes.triggersPerishSong) {
      const actorAb = getEffectiveAbilityId(nextAttacker);
      for (const refId of battleSides.allActiveIds) {
        if (refId === attackerRefId || refId === defenderRefId) continue;
        const mon = combatantsById[refId];
        if (!mon || mon.currentHp <= 0) continue;
        const psRes = applyPerishSongToCombatant(mon, nextAttacker, actorAb);
        if (psRes.applied) {
          extraPerishUpdated.push(psRes.updatedPokemon);
        }
        notes.push(psRes.noteIt);
      }
    }

    const headline =
      !isSupportMove && hitChecklist.applyDamageAndRecoil && resolvedDamage
        ? `${nextDefender.nickname} subisce ${actualDamage} ${
            actualDamage === 1 ? 'danno' : 'danni'
          } (${nextDefender.currentHp} PS rimasti)${
            defenderFainted || nextDefender.currentHp <= 0 ? ' — KO!' : ''
          }`
        : `${nextAttacker.nickname} risolve ${selectedMove.nameIt}`;
    logEntries.unshift(
      buildCombatLogEntry(
        !isSupportMove && hitChecklist.applyDamageAndRecoil ? 'damage' : 'status',
        `${headline}${notes.length > 0 ? ` • ${notes.join(' • ')}` : ''}.`,
        '-resolve',
      ),
    );

    const singleLiveBattlePatch = {
      ...(rolledDamageNow && resolvedDamage
        ? { damageResult: resolvedDamage }
        : {}),
      damageApplied: true,
      effectsApplied: true,
      hitResolved: true,
    };

    const commitRes = await commitHitResolutionUnified({
      attackerPokemon: nextAttacker,
      defenderPokemon: nextDefender,
      ...(extraPerishUpdated.length > 0
        ? { extraUpdatedPokemons: extraPerishUpdated }
        : {}),
      arenaPatch,
      clearPendingReaction: true,
      logEntries,
      ...(nextWeather !== undefined ? { weather: nextWeather } : {}),
      ...(isLive ? { liveBattlePatch: singleLiveBattlePatch } : {}),
      move: selectedMove,
      netDamage: actualDamage,
      defenderHpBeforeHit: defender.currentHp,
      defenderMaxHp: defenderDerived?.maxHp,
      attackerMaxHp: attackerDerived?.maxHp,
      ...(hitChecklist.applyContactAndBerries || postRes.triggersTransform
        ? { attackerSpecies, defenderSpecies }
        : {}),
      defenseMode: activeDefenseMode,
      ...(hitChecklist.applyDamageAndRecoil && resolvedDamage
        ? {
            damageResult: {
              knockOffDefenderItem: resolvedDamage.knockOffDefenderItem,
              setDisguiseBroken: resolvedDamage.setDisguiseBroken,
              setIceFaceBroken: resolvedDamage.setIceFaceBroken,
              ...(resolvedDamage.nextIceFaceHp !== undefined
                ? { nextIceFaceHp: resolvedDamage.nextIceFaceHp }
                : {}),
              ...(resolvedDamage.setThermalExchangeTriggered
                ? { setThermalExchangeTriggered: true }
                : {}),
              popDefenderAirBalloon: resolvedDamage.popDefenderAirBalloon,
              consumeDefenderWeaknessPolicy:
                resolvedDamage.consumeDefenderWeaknessPolicy,
              defenderStatBoosts: resolvedDamage.defenderStatBoosts,
              ...(resolvedDamage.defenderStatBoostsStacking
                ? { defenderStatBoostsStacking: true }
                : {}),
              triggerDefenderPivot: resolvedDamage.triggerDefenderPivot,
              ...(resolvedDamage.damagePoolRolled !== undefined
                ? { damagePoolRolled: resolvedDamage.damagePoolRolled }
                : {}),
            },
          }
        : {}),
      ...(hitChecklist.applyFieldDrainAndPivot
        ? {
            postMoveEffects: appliedPainSplitDamageInOneTap
              ? { ...postRes, defenderNeutralDamage: 0 }
              : postRes,
          }
        : {}),
      ...(Object.keys(pendingAttackerStatChanges).length > 0
        ? { attackerStatChanges: pendingAttackerStatChanges }
        : {}),
      ...(Object.keys(pendingDefenderStatChanges).length > 0
        ? { defenderStatChanges: pendingDefenderStatChanges }
        : {}),
      attackerSide: 'attacker',
      itemsMap: data.itemsMap,
      defenderWasInfatuatedBefore: initialDefenderInfatuated,
    });

    if (!commitRes.ok) {
      surfaceLiveCommitFailure();
      return;
    }

    if (singleConsumedZMove || singleResetZMoveToggle) {
      setUseZMoveNext(false);
    }
    if (singleConsumedZMove && singleZMoveTrainerPatch && updateTrainer) {
      updateTrainer(singleZMoveTrainerPatch);
    }
    if (singleWillSpent) {
      setWillSpentForRoll(true);
    }
    if (deferredPendingPivot) {
      setPendingPivotSwitch(deferredPendingPivot);
    }

    if (commitRes.defenderEmergencyPivotPokemonId) {
      setPendingEmergencyPivot({
        side: 'defender',
        fromRefId: defenderRefId,
        pokemonId: commitRes.defenderEmergencyPivotPokemonId,
        fromNickname: nextDefender.nickname,
        savedActionNumber: activeArena.defenderActionNumber,
        savedInit: effectiveDefenderInit,
      });
    } else if (deferredReactiveSwitch) {
      setPendingEmergencyPivot(deferredReactiveSwitch);
    }

    setPostMoveAppliedForRoll(true);
    setHitResolved(true);
    if (!isLive) {
      await patchLiveBattle(singleLiveBattlePatch);
    }
    } finally {
      if (authorizedDisabledMoveOverrideRef) {
        authorizedDisabledMoveOverrideRef.current = null;
      }
      resolveHitInFlightRef.current = false;
      setResolveHitBusy(false);
    }
  };


  return {
    resolveHitBusy,
    resolveHitError,
    clearResolveHitError,
    handleResolveHitOneTap,
  };
}
