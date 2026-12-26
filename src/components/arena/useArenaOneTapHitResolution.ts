import {
  useRef,
  useState,
} from 'react';
import {
  STATUS_LABELS_IT,
  applyDamageToPokemon,
  applyNonStackingStatChange,
  applyPerishSongToCombatant,
  applyVolatileBadges,
  calculateDerivedStats,
  clearFlinchAfterAction,
  createEmptyTransformation,
  doesMoveBypassSubstitute,
  extractBatonPassPayload,
  getDefenderShieldReduction,
  getDynamaxMoveNameIt,
  getEffectiveAbilityId,
  getEffectiveMoveType,
  getEffectiveTypesWithEnvironment,
  getMoveEffectivenessPreview,
  inflictStatus,
  markTeraFirstMoveUsed,
  resolveContactStatusAbilities,
  resolveMoveRecoilDamage,
  resolveMoxieOnKo,
  resolvePostMoveEffects,
  rollDamage,
  shouldConsumeTeraFirstMove,
  type DamageRollResult,
} from '../../engine';
import {
  recordRechargeAction,
  resolveBattleHealWithCap,
  resolveCrescitaStatDelta,
  resolveMoveHealAmount,
  resolveWillPointOnAccuracy,
} from '../../engine/arenaActionRules';
import { getHeldItemBattleMetadata } from '../../engine/heldItems';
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
  type WeatherId,
} from '../../types';
import {
  buildDamageApplicationOptions,
  resolveTargetCombatContext,
  sanitizeTwoTurnState,
} from './helpers';
import type { ArenaDerivedState } from './useArenaDerivedState';

export interface UseArenaOneTapHitResolutionParams {
  derived: ArenaDerivedState;
}

const DEFAULT_RESOLVE_HIT_ERROR_IT =
  'Impossibile applicare il colpo nella stanza live: nessuna modifica è stata salvata. Riprova.';

export function useArenaOneTapHitResolution({
  derived,
}: UseArenaOneTapHitResolutionParams) {
  const {
    data,
    setWeather,
    commitMultiTargetCombatHit,
    commitRoomMultiTargetCombatHit,
    isLive,
    activeDefenseMode,
    activeWeather,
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
    patchLiveBattle,
    applyHeldBerryCheck,
  } = derived;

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
    const batchTargetIds =
      resolvedMoveTargets?.targetRefIds && resolvedMoveTargets.targetRefIds.length > 0
        ? resolvedMoveTargets.targetRefIds
        : defenderRefId
          ? [defenderRefId]
          : [];
    const activeBatchId = activePendingReactions[0]?.batchId;
    const shouldUseMultiTargetBatch =
      batchTargetIds.length >= 2 ||
      activePendingReactions.length >= 2 ||
      Boolean(resolvedMoveTargets?.redirection?.absorbsMoveForSpecialBoost);

    if (shouldUseMultiTargetBatch && batchTargetIds.length > 0) {
      let nextAtk: PokemonInstance = {
        ...attacker,
        statuses: [...attacker.statuses],
      };
      const nextAtkMods: StatModifiers = { ...activeArena.attackerModifiers };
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
      const batchLogEntries: CombatLogEntry[] = [];
      const batchNotes: string[] = [];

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
              isCriticalHit: effectiveAccuracyResult.isCriticalHit,
              attackerModifiers: nextAtkMods,
              defenderModifiers: targetCtx.modifiers,
              ignoredPainSuccesses: attackerIgnoredPain,
              holdBackHalf: effectiveHoldBackHalf,
              shieldReduction: shieldRed,
              weather: activeWeather,
              terrain: nextBf.terrain,
              defenderScreens: targetCtx.screens,
              attackerTransform: nextBf.attackerTransform,
              defenderTransform: targetCtx.transform,
              useZMove:
                item.isFirstActiveTarget &&
                useZMoveNext &&
                !nextBf.attackerTransform?.zMoveUsed,
              defenderCover: nextBf.defenderCover,
              envChallenge: nextBf.envChallenge,
              itemsMap: data.itemsMap,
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
          const baseMods: StatModifiers = targetCtx.modifiers;
          const boostedMods: StatModifiers = {
            ...baseMods,
            special: Math.min(6, Math.max(-6, (baseMods.special ?? 0) + 1)),
          };
          const abilityLabel =
            item.absorptionAbility === 'storm-drain'
              ? 'Acquascolo'
              : 'Parafulmine';
          targetResolutions.push({
            targetRefId: item.targetRefId,
            targetOwnerId: combatantOwnerById[item.targetRefId],
            statModifiers: boostedMods,
            damageDealt: 0,
            koTriggered: false,
            absorbedByAbility: true,
            abilityBoostSummary: `${abilityLabel}: +1 Speciale`,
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
            outcomeText: 'Assorbito (+1 Spe)',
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
        const targetMods: StatModifiers = { ...targetCtx.modifiers };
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
                  attackerAbilityId: getEffectiveAbilityId(nextAtk),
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
              ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/20 text-[var(--pr-accent-emerald)]'
              : effPreview.modifier < 0
                ? 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]'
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
                shieldReduction: shieldRed,
                weather: activeWeather,
                terrain: nextBf.terrain,
                defenderScreens: targetCtx.screens,
                attackerTransform: nextBf.attackerTransform,
                defenderTransform: targetTransform,
                useZMove:
                  item.isFirstActiveTarget &&
                  useZMoveNext &&
                  !nextBf.attackerTransform?.zMoveUsed,
                defenderCover: nextBf.defenderCover,
                envChallenge: nextBf.envChallenge,
                itemsMap: data.itemsMap,
              },
              data.typeChart,
            );

          if (
            item.isFirstActiveTarget &&
            useZMoveNext &&
            !nextBf.attackerTransform?.zMoveUsed &&
            !zMoveConsumed
          ) {
            zMoveConsumed = true;
            nextBf.attackerTransform = {
              ...(nextBf.attackerTransform ?? createEmptyTransformation()),
              zMoveUsed: true,
            };
            bfChanged = true;
          }

          const dmgApplied = applyDamageToPokemon(
            nextTarget,
            tSp,
            targetDmgRoll.finalDamage,
            activeDefenseMode,
            buildDamageApplicationOptions({
              attacker: nextAtk,
              move: selectedMove,
              damageResult: targetDmgRoll,
              itemsMap: data.itemsMap,
            }),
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
                ? { iceFaceBroken: true, iceFaceHp: 0 }
                : {}),
            };
            if (targetDmgRoll.setIceFaceBroken) {
              disguiseOrIceFaceTriggered = true;
              targetNotes.push('🧊 Gelofaccia');
            } else {
              targetNotes.push(`🧊 Gelofaccia (${targetDmgRoll.nextIceFaceHp} PS)`);
            }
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
                const statRes = applyNonStackingStatChange(
                  undefined,
                  k,
                  delta,
                  targetMods[k] ?? 0,
                  targetDmgRoll.defenderStatBoostsStacking
                    ? { stacking: true }
                    : undefined,
                );
                if (statRes.changed) {
                  targetMods[k] = statRes.netValue;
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
          });
          if (moveRecoil.recoilDamage > 0) {
            targetRecoil += moveRecoil.recoilDamage;
          }
          if (moveRecoil.notes.length > 0) {
            for (const recoilNote of moveRecoil.notes) {
              if (!moveRecoil.blockedByMagicGuard || !batchNotes.includes(recoilNote)) {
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
            })
          : null;

        // Secondary statuses, chance effects & move stat changes
        if (hitChecklist.applyMoveEffectsAndChance && tSp) {
          if (selectedMove.statChanges) {
            for (const sc of selectedMove.statChanges) {
              const delta = resolveCrescitaStatDelta(
                selectedMove.id,
                sc.delta,
                activeWeather,
              );
              if (sc.target === 'self') {
                if (item.isFirstActiveTarget) {
                  nextAtkMods[sc.stat] = Math.min(
                    6,
                    Math.max(-6, (nextAtkMods[sc.stat] ?? 0) + delta),
                  );
                  atkModsChanged = true;
                }
              } else {
                targetMods[sc.stat] = Math.min(
                  6,
                  Math.max(-6, (targetMods[sc.stat] ?? 0) + delta),
                );
                targetModsChanged = true;
              }
            }
          }

          if (selectedMove.guaranteedStatus) {
            const isGrassImmune =
              selectedMove.isPowder && tSp.types.includes('Grass');
            if (!isGrassImmune) {
              const stRes = inflictStatus(
                nextTarget,
                tSp,
                selectedMove.guaranteedStatus,
              );
              if (!stRes.blockedReason && stRes.appliedId) {
                nextTarget = stRes.updatedPokemon;
                targetNotes.push(STATUS_LABELS_IT[stRes.appliedId]);
              }
            }
          }

          if (targetDmgRoll) {
            for (const ch of targetDmgRoll.chanceResults) {
              if (!ch.roll.triggered) continue;
              if (ch.status === 'flinch') {
                nextTarget = applyVolatileBadges(nextTarget, { flinched: true });
                targetNotes.push('Tentenna');
              } else if (ch.status) {
                const stRes = inflictStatus(nextTarget, tSp, ch.status);
                if (!stRes.blockedReason && stRes.appliedId) {
                  nextTarget = stRes.updatedPokemon;
                  targetNotes.push(STATUS_LABELS_IT[stRes.appliedId]);
                }
              } else if (ch.statChange) {
                if (ch.statChange.target === 'self') {
                  if (item.isFirstActiveTarget) {
                    nextAtkMods[ch.statChange.stat] = Math.min(
                      6,
                      Math.max(
                        -6,
                        (nextAtkMods[ch.statChange.stat] ?? 0) +
                          ch.statChange.delta,
                      ),
                    );
                    atkModsChanged = true;
                  }
                } else {
                  targetMods[ch.statChange.stat] = Math.min(
                    6,
                    Math.max(
                      -6,
                      (targetMods[ch.statChange.stat] ?? 0) + ch.statChange.delta,
                    ),
                  );
                  targetModsChanged = true;
                }
              }
            }
          }

          if (
            postRes &&
            (postRes.applyFlinchToDefender ||
              postRes.applyTrappedRoundsToDefender > 0)
          ) {
            nextTarget = applyVolatileBadges(nextTarget, {
              flinched: postRes.applyFlinchToDefender,
              trappedRounds: postRes.applyTrappedRoundsToDefender,
            });
          }
        }

        // Field/weather/screens/hazards ONCE (on first active target) + Drain/Shell Bell per target
        if (hitChecklist.applyFieldDrainAndPivot && postRes) {
          if (postRes.attackerHealHp > 0) {
            targetDrainHeal += postRes.attackerHealHp;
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
              bfChanged = true;
            }
            if (postRes.nextTerrain) {
              nextBf.terrain = postRes.nextTerrain;
              nextBf.terrainRoundsLeft = postRes.terrainRounds;
              bfChanged = true;
            }
            if (postRes.clearAllScreens) {
              nextBf.attackerScreens = [];
              nextBf.defenderScreens = [];
              nextBf.screenRoundsLeft = { attacker: {}, defender: {} };
              bfChanged = true;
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
          }
        }

        // Held berry & contact abilities per target
        if (hitChecklist.applyContactAndBerries && tSp) {
          const berryCheck = applyHeldBerryCheck(nextTarget, tSp);
          nextTarget = berryCheck.pokemon;
          if (berryCheck.logText) targetNotes.push(berryCheck.logText);

          if (actualDmg > 0) {
            const contactRes = resolveContactStatusAbilities({
              move: selectedMove,
              attacker: nextAtk,
              defender: nextTarget,
            });
            if (contactRes.isContact) {
              if (contactRes.attackerStatus) {
                const stRes = inflictStatus(
                  nextAtk,
                  attackerSpecies,
                  contactRes.attackerStatus,
                );
                if (!stRes.blockedReason) {
                  nextAtk = stRes.updatedPokemon;
                }
              }
              if (contactRes.defenderStatus) {
                const stRes = inflictStatus(
                  nextTarget,
                  tSp,
                  contactRes.defenderStatus,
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
          effectiveMoveType: getEffectiveMoveType(selectedMove, activeWeather),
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

      const agg = aggregateMultiTargetOutcome({
        attacker: nextAtk,
        perTargetResults,
        attackerMaxHp: attackerDerived?.maxHp,
        batchReactions: activePendingReactions,
      });

      // Apply aggregated drain heal (3 HP/Round cap) & recoil to attacker
      if (agg.totalDrainHeal > 0 && nextAtk.currentHp > 0 && attackerDerived) {
        const drainHealRes = resolveBattleHealWithCap({
          pokemon: nextAtk,
          maxHp: attackerDerived.maxHp,
          requestedHealHp: agg.totalDrainHeal,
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
        nextAtkMods.strength = Math.min(
          6,
          Math.max(-6, (nextAtkMods.strength ?? 0) + agg.moxieStrengthGain),
        );
        atkModsChanged = true;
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
      if (zMoveConsumed) {
        setUseZMoveNext(false);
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
    let nextAttackerMods: StatModifiers = { ...activeArena.attackerModifiers };
    let nextAttackerChannels: DetailedStatModifiers = {
      ...(activeArena.attackerModifierChannels ?? {}),
    };
    const pendingAttackerStatChanges: Partial<StatModifiers> = {};
    const pendingDefenderStatChanges: Partial<StatModifiers> = {};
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
      map[stat] = (map[stat] ?? 0) + delta;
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
    let deferredPendingPivot: Parameters<typeof setPendingPivotSwitch>[0] = null;

    const logEntries: CombatLogEntry[] = [];
    const notes: string[] = [];

    // Auto-roll damage if offensive move and damage hasn't been rolled yet
    let resolvedDamage = effectiveDamageResult;
    let rolledDamageNow = false;
    if (
      !isSupportMove &&
      !resolvedDamage &&
      hitChecklist.applyDamageAndRecoil &&
      !(effectiveReactionResult?.succeeded ?? false)
    ) {
      resolvedDamage = rollDamage(
        {
          attacker: nextAttacker,
          attackerSpecies,
          defender: nextDefender,
          defenderSpecies,
          move: selectedMove,
          defenseMode: activeDefenseMode,
          isCriticalHit: effectiveAccuracyResult.isCriticalHit,
          attackerModifiers: nextAttackerMods,
          defenderModifiers: activeArena.defenderModifiers,
          ignoredPainSuccesses: attackerIgnoredPain,
          holdBackHalf: effectiveHoldBackHalf,
          shieldReduction: effectiveShieldActive
            ? getDefenderShieldReduction(nextDefender, data.movesMap)
            : 0,
          weather: activeWeather,
          terrain: nextBattlefield.terrain,
          defenderScreens: nextBattlefield.defenderScreens,
          attackerTransform: nextBattlefield.attackerTransform,
          defenderTransform: nextBattlefield.defenderTransform,
          useZMove: useZMoveNext && !nextBattlefield.attackerTransform?.zMoveUsed,
          defenderCover: nextBattlefield.defenderCover,
          envChallenge: nextBattlefield.envChallenge,
          itemsMap: data.itemsMap,
        },
        data.typeChart,
      );
      rolledDamageNow = true;
      const consumedZMove = Boolean(
        useZMoveNext && !nextBattlefield.attackerTransform?.zMoveUsed,
      );
      const consumedTeraFirstMove = shouldConsumeTeraFirstMove({
        attackerTransform: nextBattlefield.attackerTransform,
        attackerSpecies,
        effectiveAttackerTypes: getEffectiveTypesWithEnvironment(
          attackerSpecies.types,
          nextBattlefield.envChallenge,
        ),
        move: selectedMove,
        effectiveMoveType: getEffectiveMoveType(selectedMove, activeWeather),
      });
      if (consumedZMove || consumedTeraFirstMove) {
        let nextTransform =
          nextBattlefield.attackerTransform ?? createEmptyTransformation();
        if (consumedZMove) {
          singleConsumedZMove = true;
          nextTransform = {
            ...nextTransform,
            zMoveUsed: true,
          };
        }
        if (consumedTeraFirstMove) {
          nextTransform = markTeraFirstMoveUsed(nextTransform);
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
      const dmgRes = applyDamageToPokemon(
        nextDefender,
        defenderSpecies,
        resolvedDamage.finalDamage,
        activeDefenseMode,
        buildDamageApplicationOptions({
          attacker: nextAttacker,
          move: selectedMove,
          damageResult: resolvedDamage,
          itemsMap: data.itemsMap,
        }),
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
      if ((selectedMove.isLethal || resolvedDamage.applyLethalDamage) && actualDamage > 0) {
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

    const bypassSubstituteForMove = selectedMove
      ? doesMoveBypassSubstitute(
          selectedMove,
          attacker ?? undefined,
          attacker ? getEffectiveAbilityId(attacker) : undefined,
        )
      : false;
    const defenderProtectedBySub =
      (nextDefender.substituteHp ?? 0) > 0 && !bypassSubstituteForMove;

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
    });

    // 2. Guaranteed Status, Chance Effects, Volatile Badges, Direct Heal & Atomic Stat Changes
    if (hitChecklist.applyMoveEffectsAndChance) {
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

      if (selectedMove.healHp && attackerDerived) {
        const requestedHealHp = resolveMoveHealAmount(
          selectedMove,
          activeWeather,
        );
        const healRes = resolveBattleHealWithCap({
          pokemon: nextAttacker,
          maxHp: attackerDerived.maxHp,
          requestedHealHp,
          sourceLabelIt: selectedMove.nameIt,
        });
        nextAttacker = healRes.updatedPokemon;
        if (healRes.noteIt) {
          notes.push(healRes.noteIt);
        }
      }

      if (selectedMove.statChanges) {
        for (const sc of selectedMove.statChanges) {
          const side = sc.target === 'self' ? 'attacker' : 'defender';
          if (side === 'defender' && (attackDodged || defenderProtectedBySub)) {
            if (defenderProtectedBySub && !attackDodged) {
              notes.push(`Il Sostituto di ${nextDefender.nickname} blocca la variazione di statistica.`);
            }
            continue;
          }
          if (
            side === 'attacker' &&
            hitChecklist.applyFieldDrainAndPivot &&
            postRes.attackerStatChanges &&
            (postRes.attackerStatChanges[sc.stat] ?? 0) !== 0
          ) {
            continue;
          }
          const delta = resolveCrescitaStatDelta(
            selectedMove.id,
            sc.delta,
            activeWeather,
          );
          queueStatChange(side, sc.stat, delta);
        }
      }

      if (selectedMove.guaranteedStatus && !attackDodged) {
        if (defenderProtectedBySub) {
          notes.push(`Il Sostituto di ${nextDefender.nickname} blocca lo stato.`);
        } else {
          const isGrassImmuneToPowder =
            selectedMove.isPowder && defenderSpecies.types.includes('Grass');
          if (isGrassImmuneToPowder) {
            notes.push(
              `${nextDefender.nickname} (Tipo Erba) è immune alle mosse Polvere.`,
            );
          } else {
            const stRes = inflictStatus(
              nextDefender,
              defenderSpecies,
              selectedMove.guaranteedStatus,
            );
            if (stRes.blockedReason) {
              notes.push(stRes.blockedReason);
            } else {
              nextDefender = stRes.updatedPokemon;
              notes.push(
                `${nextDefender.nickname} ora ha ${STATUS_LABELS_IT[stRes.appliedId!]}`,
              );
            }
          }
        }
      }

      if (resolvedDamage && !attackDodged) {
        for (const ch of resolvedDamage.chanceResults) {
          if (!ch.roll.triggered) continue;
          const isSelfTarget = ch.statChange?.target === 'self';
          if (!isSelfTarget && defenderProtectedBySub) {
            continue;
          }
          if (ch.status === 'flinch') {
            if (!nextDefender.flinched) {
              nextDefender = applyVolatileBadges(nextDefender, { flinched: true });
            }
            notes.push(`${nextDefender.nickname} tentenna!`);
          } else if (ch.status) {
            const stRes = inflictStatus(nextDefender, defenderSpecies, ch.status);
            if (stRes.blockedReason) {
              notes.push(stRes.blockedReason);
            } else {
              nextDefender = stRes.updatedPokemon;
              notes.push(
                `${nextDefender.nickname} subisce ${STATUS_LABELS_IT[stRes.appliedId!]}${
                  stRes.immediateDamage > 0 ? ` (−${stRes.immediateDamage} PS)` : ''
                }`,
              );
            }
          } else if (ch.statChange) {
            const side =
              ch.statChange.target === 'self' ? 'attacker' : 'defender';
            queueStatChange(side, ch.statChange.stat, ch.statChange.delta);
          }
        }
      }

      if (
        !attackDodged &&
        !defenderProtectedBySub &&
        (postRes.applyFlinchToDefender ||
          postRes.applyTrappedRoundsToDefender > 0)
      ) {
        nextDefender = applyVolatileBadges(nextDefender, {
          flinched: postRes.applyFlinchToDefender,
          trappedRounds: postRes.applyTrappedRoundsToDefender,
        });
        if (postRes.applyTrappedRoundsToDefender > 0) {
          notes.push(
            `${nextDefender.nickname} è Intrappolato (${
              postRes.applyTrappedRoundsToDefender >= 99
                ? 'Scena'
                : `${postRes.applyTrappedRoundsToDefender}R`
            })!`,
          );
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

    // 3. Field (Weather/Terrain/Screens/Hazards), Drain + Shell Bell & Pivot Switch
    if (hitChecklist.applyFieldDrainAndPivot) {
      if (
        postRes.attackerHealHp > 0 &&
        nextAttacker.currentHp > 0 &&
        attackerDerived
      ) {
        const postHealRes = resolveBattleHealWithCap({
          pokemon: nextAttacker,
          maxHp: attackerDerived.maxHp,
          requestedHealHp: postRes.attackerHealHp,
          sourceLabelIt: 'Assorbimento / Conchinella',
        });
        nextAttacker = postHealRes.updatedPokemon;
        if (postHealRes.softWarningIt) {
          notes.push(postHealRes.softWarningIt);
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
        battlefieldChanged = true;
      }
      if (postRes.nextTerrain) {
        nextBattlefield.terrain = postRes.nextTerrain;
        nextBattlefield.terrainRoundsLeft = postRes.terrainRounds;
        battlefieldChanged = true;
      }
      if (postRes.clearAllScreens) {
        nextBattlefield.attackerScreens = [];
        nextBattlefield.defenderScreens = [];
        nextBattlefield.screenRoundsLeft = { attacker: {}, defender: {} };
        battlefieldChanged = true;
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
      if (!attackDodged && postRes.triggersPivotSwitch && attackerRefId) {
        const isBatonPass = Boolean(postRes.isBatonPass);
        const batonPassPayload = isBatonPass
          ? extractBatonPassPayload(
              nextAttacker,
              nextAttackerMods,
              activeArena.attackerModifierChannels,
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
        });
        if (contactStatusRes.attackerStatus) {
          const stRes = inflictStatus(
            nextAttacker,
            attackerSpecies,
            contactStatusRes.attackerStatus,
          );
          if (!stRes.blockedReason) {
            nextAttacker = stRes.updatedPokemon;
          }
        }
        if (contactStatusRes.defenderStatus) {
          const stRes = inflictStatus(
            nextDefender,
            defenderSpecies,
            contactStatusRes.defenderStatus,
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

      // Held Berries on both Defender and Attacker
      const defBerry = applyHeldBerryCheck(nextDefender, defenderSpecies);
      nextDefender = defBerry.pokemon;
      if (defBerry.logText) {
        notes.push(defBerry.logText);
      }

      const atkBerry = applyHeldBerryCheck(nextAttacker, attackerSpecies);
      nextAttacker = atkBerry.pokemon;
      if (atkBerry.logText) {
        notes.push(atkBerry.logText);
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
        ? { postMoveEffects: postRes }
        : {}),
      ...(Object.keys(pendingAttackerStatChanges).length > 0
        ? { attackerStatChanges: pendingAttackerStatChanges }
        : {}),
      ...(Object.keys(pendingDefenderStatChanges).length > 0
        ? { defenderStatChanges: pendingDefenderStatChanges }
        : {}),
      attackerSide: 'attacker',
      itemsMap: data.itemsMap,
    });

    if (!commitRes.ok) {
      surfaceLiveCommitFailure();
      return;
    }

    if (singleConsumedZMove) {
      setUseZMoveNext(false);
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
    }

    setPostMoveAppliedForRoll(true);
    setHitResolved(true);
    if (!isLive) {
      await patchLiveBattle(singleLiveBattlePatch);
    }
    } finally {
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
