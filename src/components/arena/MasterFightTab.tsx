import { memo, useCallback, useMemo, useState } from 'react';
import { CheckboxField } from '../ui/CheckboxField';
import {
  AlertTriangle,
  CheckCircle2,
  Heart,
  Plus,
  SkipForward,
  Sparkles,
  Swords,
  Target,
  X,
} from 'lucide-react';
import {
  RANK_CONFIGS,
  activateDynamax,
  activateMegaEvolution,
  activateTerastallize,
  applyDamageToPokemon,
  applyTerrainActivationToCombatants,
  calculateDerivedStats,
  checkOutOfRangeIntangibility,
  checkPsychicTerrainMoveBlock,
  createEmptyTransformation,
  detectMoveMultiHit,
  detectTwoTurnMove,
  doesMoveBypassSubstitute,
  getDefenderShieldReduction,
  getEffectiveAbilityId,
  getEffectiveAvailableMoveIds,
  getEffectiveTypesWithEnvironment,
  getFreezeIceBlockStats,
  getHeldItemBattleMetadata,
  getMorphosynchroInfo,
  getMoveEffectivenessPreview,
  getZMoveDamageBonusDice,
  getZMoveMaxEffects,
  hasAbility,
  maintainMegaEvolution,
  markTeraFirstMoveUsed,
  normalizeTrainer,
  resolveFreezeIceBlockDamage,
  resolveMultiHitAttack,
  resolvePostMoveEffects,
  revertMegaEvolution,
  rollDamage,
  rollMorphosynchroStatusCure,
  shouldConsumeTeraFirstMove,
} from '../../engine';
import { checkDisabledMoveRestriction } from '../../engine/arenaActionRules';
import { resolveTargetSecondaryEffects } from '../../engine/combatEffects';
import { getCombatantSide } from '../../engine/multiBattle';
import { getLocalizedTransformationLabel, useI18n } from '../../i18n';
import type {
  PokemonInstance,
  PokemonType,
  StatModifiers,
} from '../../types';
import { useRovingRadioGroup } from '../../hooks/useRovingRadioGroup';
import { D6SuccessIcon } from '../icons';
import { DiceTray } from '../DiceTray';
import {
  applyPostMoveHealing,
  buildBattleContext,
  resolveEffectiveMoveTypeWithContext,
} from './battleContextHelpers';
import {
  buildAccuracyInput,
  buildCombatantTransformPatch,
  buildDamageApplicationOptions,
  clampDynamaxHpForMega,
  formatCombatantDisplayName,
} from './helpers';
import {
  ArenaMoveCard,
  SelectedMoveInspector,
  type MoveBadgeItem,
} from './MoveDisplay';
import type {
  MasterFightTabCtx,
  MultiHitTwoTurnButtonCtx,
} from './masterUiTypes';
import {
  collectActiveBattlefieldPokemon,
  replaceCombatantPokemonByMode,
} from './useArenaDerivedState';

export function MultiHitTwoTurnButton({
  ctx,
  activePokemon,
  overrideDisabledMove = false,
}: {
  ctx: MultiHitTwoTurnButtonCtx;
  activePokemon?: readonly PokemonInstance[];
  overrideDisabledMove?: boolean;
}) {
  const {
    data,
    isLive,
    applyArenaMoveStatChange,
    applyRoomMoveStatChange,
    activeDefenseMode,
    activeWeather,
    activeArena,
    activeBattlefield,
    patchBattlefield,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    effectiveAttackerActionNumber,
    effectiveHoldBackHalf,
    effectiveShieldActive,
    effectiveExtraDice,
    effectiveReactionResult,
    attackerIgnoredPain,
    selectedMove,
    hitChecklist,
    overrideOutOfRange,
    resolveHitBusy,
    logCombatEvent,
    applyHeldBerryCheck,
    incrementCombatantActions,
  } = ctx;
  const effectiveUseSheerForce =
    (ctx as { effectiveUseSheerForce?: boolean }).effectiveUseSheerForce ?? true;

  return (
    <>
            {selectedMove && detectMoveMultiHit(selectedMove) > 1 && attacker && attackerSpecies && defender && defenderSpecies && defenderRefId && (
              <button
                type="button"
                disabled={resolveHitBusy}
                onClick={() => {
                  if (effectiveReactionResult?.succeeded) {
                    logCombatEvent(
                      'reaction',
                      `Multi-Colpo ${selectedMove.nameIt} annullato dalla reazione riuscita di ${defender.nickname}!`,
                    );
                    return;
                  }
                  const disabledMultiCheck = checkDisabledMoveRestriction({
                    pokemon: attacker,
                    move: selectedMove,
                    masterOverride: overrideDisabledMove,
                  });
                  if (!disabledMultiCheck.allowed) {
                    logCombatEvent(
                      'status',
                      disabledMultiCheck.softWarningIt ??
                        `⚠️ Inibizione [p. 89]: ${attacker.nickname} non può usare ${selectedMove.nameIt}.`,
                    );
                    return;
                  }
                  if (
                    disabledMultiCheck.overriddenByMaster &&
                    disabledMultiCheck.softWarningIt
                  ) {
                    logCombatEvent('status', disabledMultiCheck.softWarningIt);
                  }
                  const resolvedActivePokemon =
                    activePokemon && activePokemon.length > 0
                      ? activePokemon
                      : [attacker, defender].filter(
                          (pokemon): pokemon is PokemonInstance =>
                            Boolean(pokemon),
                        );
                  const defenderShieldReduction = effectiveShieldActive
                    ? getDefenderShieldReduction(defender, data.movesMap)
                    : 0;
                  const maxHits = detectMoveMultiHit(selectedMove);
                  const res = resolveMultiHitAttack(
                    {
                      ...buildAccuracyInput({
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
                      activePokemon: resolvedActivePokemon,
                      itemsMap: data.itemsMap,
                      masterOverride: overrideOutOfRange,
                    },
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
                      useSheerForce: effectiveUseSheerForce,
                      shieldReduction: defenderShieldReduction,
                      weather: activeWeather,
                      terrain: activeBattlefield.terrain,
                      defenderScreens: activeBattlefield.defenderScreens,
                      attackerTransform: activeBattlefield.attackerTransform,
                      defenderTransform: activeBattlefield.defenderTransform,
                      defenderCover: activeBattlefield.defenderCover,
                      envChallenge: activeBattlefield.envChallenge,
                      activePokemon: resolvedActivePokemon,
                      itemsMap: data.itemsMap,
                      masterOverride: overrideOutOfRange,
                    },
                    maxHits,
                    data.typeChart,
                  );
                  if (res.blockedByOutOfRange) {
                    logCombatEvent(
                      'attack',
                      `🕳️ ${
                        res.outOfRangeReasonIt ??
                        `${defender.nickname} è Fuori Tiro: Multi-Colpo ${selectedMove.nameIt} manca il bersaglio!`
                      }`,
                    );
                    incrementCombatantActions(
                      attackerRefId,
                      'attacker',
                      res.hitsAttempted,
                    );
                    return;
                  }
                  if (res.isVulnerableHit && defender.outOfRange) {
                    logCombatEvent(
                      'attack',
                      `⚠️ Vulnerabilità! ${defender.nickname} (${defender.outOfRange.moveNameIt}) è vulnerabile a ${selectedMove.nameIt}: nessuna Reazione, ignora Scudi, Ripari e Schermi, +2 Danni Extra [p. 87].`,
                    );
                  }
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
                      effectiveMoveType: resolveEffectiveMoveTypeWithContext(
                        selectedMove,
                        buildBattleContext({
                          weather: activeWeather,
                          terrain: activeBattlefield.terrain,
                          activeTransform: activeBattlefield.attackerTransform,
                        }),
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
                  let nextAttacker: PokemonInstance = res.updatedAttacker
                    ? { ...res.updatedAttacker }
                    : { ...attacker };
                  let nextDefender: PokemonInstance = res.updatedDefender
                    ? { ...res.updatedDefender }
                    : { ...defender };
                  let attackerChanged = Boolean(res.updatedAttacker);
                  let defenderChanged = Boolean(
                    res.hitsLanded > 0 && res.updatedDefender,
                  );

                  if (selectedMove.costsWillPoint) {
                    if (res.willSpent) {
                      attackerChanged = true;
                      extraNotes.push(
                        res.willNoteIt ??
                          `${nextAttacker.nickname} −1 PV (${selectedMove.nameIt})`,
                      );
                    } else if (res.willWarningIt) {
                      extraNotes.push(res.willWarningIt);
                    } else if (res.willNoteIt) {
                      extraNotes.push(res.willNoteIt);
                    }
                  }

                  const atkHeldMeta = getHeldItemBattleMetadata(
                    nextAttacker.heldItem,
                    data.itemsMap,
                  );
                  if (
                    atkHeldMeta.isChoiceItem &&
                    !nextAttacker.choiceLockedMoveId
                  ) {
                    nextAttacker = {
                      ...nextAttacker,
                      choiceLockedMoveId: selectedMove.id,
                    };
                    attackerChanged = true;
                  }

                  if (!(res.hitsLanded > 0 && res.updatedDefender) && res.totalDamage > 0) {
                    const applied = applyDamageToPokemon(
                      nextDefender,
                      defenderSpecies,
                      res.totalDamage,
                      activeDefenseMode,
                      buildDamageApplicationOptions({
                        attacker: nextAttacker,
                        move: selectedMove,
                        itemsMap: data.itemsMap,
                      }),
                    );
                    if (applied.survivalNoteIt) {
                      extraNotes.push(applied.survivalNoteIt);
                    }
                    nextDefender = applied.updatedPokemon;
                    defenderChanged = true;
                  }

                  if (res.hitsLanded > 0) {
                    const atkDerived = calculateDerivedStats(
                      nextAttacker,
                      attackerSpecies,
                      activeDefenseMode,
                    );
                    const postRes = resolvePostMoveEffects({
                      move: selectedMove,
                      attacker: nextAttacker,
                      defender: nextDefender,
                      attackerTypes: attackerSpecies.types,
                      defenderTypes: defenderSpecies.types,
                      attackerMaxHp: atkDerived.maxHp,
                      attackerTransform: activeBattlefield.attackerTransform,
                      defenderTransform: activeBattlefield.defenderTransform,
                      damageDealt: res.totalDamage,
                      weather: activeWeather,
                      terrain: activeBattlefield.terrain,
                      chanceResults: res.chanceResults,
                      activePokemon: resolvedActivePokemon,
                      itemsMap: data.itemsMap,
                    });

                    if (hitChecklist.applyMoveEffectsAndChance) {
                      const secondaryRes = resolveTargetSecondaryEffects({
                        move: selectedMove,
                        attacker: nextAttacker,
                        target: nextDefender,
                        targetSpecies: defenderSpecies,
                        weather: activeWeather,
                        terrain: activeBattlefield.terrain,
                        attackDodged: false,
                        applySelfEffects: true,
                        attackerModifiers: activeArena.attackerModifiers,
                        attackerChannels: activeArena.attackerModifierChannels,
                        targetModifiers: activeArena.defenderModifiers,
                        targetChannels: activeArena.defenderModifierChannels,
                        chanceResults: res.chanceResults,
                        postMoveFlinch: postRes.applyFlinchToDefender,
                        postMoveTrappedRounds:
                          postRes.applyTrappedRoundsToDefender,
                        targetTransform: activeBattlefield.defenderTransform,
                        itemsMap: data.itemsMap,
                      });
                      if (secondaryRes.updatedAttacker !== nextAttacker) {
                        nextAttacker = secondaryRes.updatedAttacker;
                        attackerChanged = true;
                      }
                      if (secondaryRes.updatedTarget !== nextDefender) {
                        nextDefender = secondaryRes.updatedTarget;
                        defenderChanged = true;
                      }
                      for (const [k, delta] of Object.entries(
                        secondaryRes.attackerStatDeltas,
                      ) as Array<[keyof StatModifiers, number | undefined]>) {
                        if (!delta) continue;
                        if (isLive) void applyRoomMoveStatChange('attacker', k, delta);
                        else applyArenaMoveStatChange('attacker', k, delta);
                      }
                      for (const [k, delta] of Object.entries(
                        secondaryRes.targetStatDeltas,
                      ) as Array<[keyof StatModifiers, number | undefined]>) {
                        if (!delta) continue;
                        if (isLive) void applyRoomMoveStatChange('defender', k, delta);
                        else applyArenaMoveStatChange('defender', k, delta);
                      }
                      for (const secNote of secondaryRes.notes) {
                        if (!extraNotes.includes(secNote)) {
                          extraNotes.push(secNote);
                        }
                      }
                    }

                    if (hitChecklist.applyFieldDrainAndPivot) {
                      if (
                        postRes.attackerHealHp > 0 &&
                        nextAttacker.currentHp > 0
                      ) {
                        const healRes = applyPostMoveHealing({
                          pokemon: nextAttacker,
                          maxHp: atkDerived.maxHp,
                          requestedHealHp: postRes.attackerHealHp,
                          context: buildBattleContext({
                            weather: activeWeather,
                            terrain: activeBattlefield.terrain,
                          }),
                          sourceLabelIt: 'Assorbimento / Conchinella',
                        });
                        nextAttacker = healRes.updatedPokemon;
                        attackerChanged = true;
                        if (healRes.softWarningIt) {
                          extraNotes.push(healRes.softWarningIt);
                        }
                      }
                      const bfPatch: Partial<typeof activeBattlefield> = {};
                      if (postRes.clearTerrain) {
                        bfPatch.terrain = 'none';
                        bfPatch.terrainRoundsLeft = 0;
                        bfPatch.grassyTerrainOwnerSide = undefined;
                      }
                      if (postRes.nextTerrain) {
                        bfPatch.terrain = postRes.nextTerrain;
                        bfPatch.terrainRoundsLeft = postRes.terrainRounds;
                        bfPatch.grassyTerrainOwnerSide =
                          postRes.nextTerrain === 'grassy'
                            ? 'attacker'
                            : undefined;
                        const terrainAct = applyTerrainActivationToCombatants(
                          postRes.nextTerrain,
                          [
                            ...(attackerRefId
                              ? [
                                  {
                                    refId: attackerRefId,
                                    pokemon: nextAttacker,
                                    species: attackerSpecies,
                                    activeTransform:
                                      activeBattlefield.attackerTransform,
                                    fieldContext: { opponents: [nextDefender] },
                                  },
                                ]
                              : []),
                            ...(defenderRefId && defenderRefId !== attackerRefId
                              ? [
                                  {
                                    refId: defenderRefId,
                                    pokemon: nextDefender,
                                    species: defenderSpecies,
                                    activeTransform:
                                      activeBattlefield.defenderTransform,
                                    fieldContext: { opponents: [nextAttacker] },
                                  },
                                ]
                              : []),
                          ],
                          { itemsMap: data.itemsMap },
                        );
                        if (
                          attackerRefId &&
                          terrainAct.updatedByRefId[attackerRefId]
                        ) {
                          nextAttacker =
                            terrainAct.updatedByRefId[attackerRefId];
                          attackerChanged = true;
                        }
                        if (
                          defenderRefId &&
                          terrainAct.updatedByRefId[defenderRefId]
                        ) {
                          nextDefender =
                            terrainAct.updatedByRefId[defenderRefId];
                        }
                        if (terrainAct.summariesIt.length > 0) {
                          extraNotes.push(...terrainAct.summariesIt);
                        }
                      }
                      if (postRes.clearAllScreens) {
                        bfPatch.attackerScreens = [];
                        bfPatch.defenderScreens = [];
                        bfPatch.screenRoundsLeft = { attacker: {}, defender: {} };
                      } else if (postRes.clearDefenderScreens) {
                        bfPatch.defenderScreens = [];
                        bfPatch.screenRoundsLeft = {
                          attacker: {
                            ...(activeBattlefield.screenRoundsLeft?.attacker ?? {}),
                          },
                          defender: {},
                        };
                      }
                      if (postRes.clearAllSubstitutes) {
                        if ((nextAttacker.substituteHp ?? 0) > 0) {
                          const clearedAtk: PokemonInstance = { ...nextAttacker };
                          delete clearedAtk.substituteHp;
                          nextAttacker = clearedAtk;
                          attackerChanged = true;
                        }
                        if ((nextDefender.substituteHp ?? 0) > 0) {
                          const clearedDef: PokemonInstance = { ...nextDefender };
                          delete clearedDef.substituteHp;
                          nextDefender = clearedDef;
                          defenderChanged = true;
                        }
                      }
                      if (postRes.clearDefenderShield) {
                        (
                          ctx as {
                            patchLiveBattle?: (patch: {
                              shieldActive?: boolean;
                            }) => void;
                          }
                        ).patchLiveBattle?.({ shieldActive: false });
                      }
                      if (
                        postRes.addAttackerScreen &&
                        !activeBattlefield.attackerScreens.includes(
                          postRes.addAttackerScreen,
                        )
                      ) {
                        bfPatch.attackerScreens = [
                          ...activeBattlefield.attackerScreens,
                          postRes.addAttackerScreen,
                        ];
                      }
                      if (
                        postRes.addDefenderHazard &&
                        !activeBattlefield.defenderHazards.includes(
                          postRes.addDefenderHazard,
                        )
                      ) {
                        bfPatch.defenderHazards = [
                          ...activeBattlefield.defenderHazards,
                          postRes.addDefenderHazard,
                        ];
                      }
                      if (Object.keys(bfPatch).length > 0) {
                        patchBattlefield(bfPatch);
                      }
                      if (postRes.attackerStatChanges) {
                        for (const [k, delta] of Object.entries(
                          postRes.attackerStatChanges,
                        ) as Array<[keyof StatModifiers, number | undefined]>) {
                          if (!delta) continue;
                          if (isLive) void applyRoomMoveStatChange('attacker', k, delta);
                          else applyArenaMoveStatChange('attacker', k, delta);
                        }
                      }
                      if (postRes.defenderStatBoosts) {
                        for (const [k, delta] of Object.entries(
                          postRes.defenderStatBoosts,
                        ) as Array<[keyof StatModifiers, number | undefined]>) {
                          if (!delta) continue;
                          if (isLive) void applyRoomMoveStatChange('defender', k, delta);
                          else applyArenaMoveStatChange('defender', k, delta);
                        }
                      }
                      for (const ev of postRes.eventsIt) {
                        if (!extraNotes.includes(ev)) {
                          extraNotes.push(ev);
                        }
                      }
                    }
                  }

                  if (hitChecklist.applyContactAndBerries) {
                    const defBerry = applyHeldBerryCheck(
                      nextDefender,
                      defenderSpecies,
                    );
                    if (defBerry.logText) {
                      extraNotes.push(defBerry.logText);
                    }
                    if (defBerry.pokemon !== nextDefender) {
                      nextDefender = defBerry.pokemon;
                      defenderChanged = true;
                    }
                    if (nextAttacker.currentHp > 0) {
                      const atkBerry = applyHeldBerryCheck(
                        nextAttacker,
                        attackerSpecies,
                      );
                      if (atkBerry.logText) {
                        extraNotes.push(atkBerry.logText);
                      }
                      if (atkBerry.pokemon !== nextAttacker) {
                        nextAttacker = atkBerry.pokemon;
                        attackerChanged = true;
                      }
                    }
                  }

                  if (defenderChanged) {
                    replaceCombatantPokemonByMode(
                      isLive,
                      defenderRefId,
                      nextDefender,
                    );
                  }
                  if (attackerChanged && attackerRefId) {
                    replaceCombatantPokemonByMode(
                      isLive,
                      attackerRefId,
                      nextAttacker,
                    );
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
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-crimson)] px-3.5 py-2 text-xs font-bold text-[var(--pr-on-crimson)] hover:bg-[var(--pr-accent-crimson-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                Risolvi Multi-Colpo ({selectedMove.nameIt} ×
                {detectMoveMultiHit(selectedMove)})
              </button>
            )}
    </>
  );
}

export const MasterFightTab = memo(function MasterFightTab({
  ctx,
}: {
  ctx: MasterFightTabCtx;
}) {
  const { lang } = useI18n();
  const {
    data,
    trainer,
    normalizedTrainer,
    updateTrainer,
    isLive,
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
    hitResolved,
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
    incrementCombatantActions,
    patchLiveBattle,
    clearActivePendingReaction,
    handleToggleManualTarget,
    handleSpendWillForPain,
    handleRollAccuracy,
    handleRollDamageOnly,
    handleReaction,
    handleApplyClashDamage,
    handleResolveHitOneTap,
    handleApplyDamage,
    handleApplyMoveEffects,
    handleRollCombatDisobedience,
    activeTurnTracker,
    sortedTurnEntries,
    nextTurnPreview,
    canAdvanceCurrentTurn,
    handleCompleteTurn,
    handleEndRound,
  } = ctx;
  const effectiveUseSheerForce =
    (ctx as { effectiveUseSheerForce?: boolean }).effectiveUseSheerForce ?? true;

  const resolvedNormalizedTrainer = useMemo(
    () => normalizedTrainer ?? normalizeTrainer(trainer),
    [normalizedTrainer, trainer],
  );
  const activeBattlefieldPokemon = useMemo(
    () =>
      collectActiveBattlefieldPokemon({
        allActiveIds: battleSides.allActiveIds,
        combatantsById,
        fallback: [attacker, defender],
      }),
    [battleSides.allActiveIds, combatantsById, attacker, defender],
  );
  const nextTurnEntry = nextTurnPreview?.nextActiveRefId
    ? sortedTurnEntries.find((e) => e.refId === nextTurnPreview.nextActiveRefId) ??
      null
    : null;
  const isStep3Ready =
    hitResolved || Boolean(effectiveAccuracyResult && !effectiveAccuracyResult.hit);
  const isStep2Active = Boolean(effectiveAccuracyResult?.hit && !hitResolved);
  const isStep1Active = !effectiveAccuracyResult;

  const validAttackerMoveIds = useMemo(
    () =>
      (attacker
        ? getEffectiveAvailableMoveIds(
            attacker,
            activeBattlefield.attackerTransform,
          )
        : []
      ).filter((mId) => Boolean(data.movesMap[mId])),
    [attacker, activeBattlefield.attackerTransform, data.movesMap],
  );

  const [overrideDisabledMove, setOverrideDisabledMove] = useState(false);

  const handleSelectMove = useCallback(
    (moveId: string) => {
      clearActivePendingReaction();
      setHitResolved(false);
      setWillSpentForRoll(false);
      setOverrideOutOfRange(false);
      setOverrideDisabledMove(false);
      setManualTargetIds(undefined);
      setLastMultiHitSummary(null);
      patchLiveBattle({
        selectedMoveId: moveId,
        accuracyResult: null,
        reactionResult: null,
        damageResult: null,
        damageApplied: false,
        effectsApplied: false,
        hitResolved: false,
      });
    },
    [
      clearActivePendingReaction,
      patchLiveBattle,
      setHitResolved,
      setLastMultiHitSummary,
      setManualTargetIds,
      setOverrideOutOfRange,
      setWillSpentForRoll,
    ],
  );

  const handleAttackIceBlock = useCallback(
    (frozenRefId: string) => {
      const targetMon = combatantsById[frozenRefId];
      if (!targetMon || !attacker || !attackerSpecies || !selectedMove) return;
      if (!targetMon.statuses.some((s) => s.id === 'frozen')) return;

      const disabledCheck = checkDisabledMoveRestriction({
        pokemon: attacker,
        move: selectedMove,
        masterOverride: overrideDisabledMove,
      });
      if (!disabledCheck.allowed) {
        logCombatEvent(
          'status',
          disabledCheck.softWarningIt ??
            `⚠️ Inibizione [p. 89]: ${attacker.nickname} non può usare ${selectedMove.nameIt}.`,
        );
        return;
      }
      const psychicIceBlock = checkPsychicTerrainMoveBlock(
        activeBattlefield.terrain,
        attacker,
        attackerSpecies,
        selectedMove,
        {
          activeTransform: activeBattlefield.attackerTransform,
          itemsMap: data.itemsMap,
          fieldContext: { opponents: [targetMon] },
          masterOverride: overrideDisabledMove,
        },
      );
      if (psychicIceBlock.blocked) {
        logCombatEvent(
          'status',
          `⚠️ ${
            psychicIceBlock.blockedReason ??
            `Campo Psichico: ${attacker.nickname} non può usare ${selectedMove.nameIt} (usa Override Master per aggirare).`
          }`,
        );
        return;
      }

      const effectiveMoveType = resolveEffectiveMoveTypeWithContext(
        selectedMove,
        buildBattleContext({
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          activeTransform: activeBattlefield.attackerTransform,
        }),
      );
      const breaksIce = /(scongel|sciogl|rompe il ghiaccio|frantuma)/i.test(
        selectedMove.effectIt ?? '',
      );
      const isInstantShatter =
        breaksIce ||
        effectiveMoveType === 'Fire' ||
        effectiveMoveType === 'Fight' ||
        effectiveMoveType === 'Rock' ||
        effectiveMoveType === 'Steel';

      let incomingDamage = 0;
      if (!isInstantShatter && selectedMove.category !== 'Support') {
        const targetSp = data.speciesMap[targetMon.speciesId];
        if (targetSp) {
          const dmgRoll = rollDamage(
            {
              attacker,
              attackerSpecies,
              defender: targetMon,
              defenderSpecies: targetSp,
              move: selectedMove,
              defenseMode: activeDefenseMode,
              actionNumber: effectiveAttackerActionNumber,
              attackerModifiers: activeArena.attackerModifiers,
              ignoredPainSuccesses: attackerIgnoredPain,
              useSheerForce: effectiveUseSheerForce,
              weather: activeWeather,
              terrain: activeBattlefield.terrain,
              attackerTransform: activeBattlefield.attackerTransform,
              envChallenge: activeBattlefield.envChallenge,
              itemsMap: data.itemsMap,
              activePokemon: activeBattlefieldPokemon,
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
        activePokemon: activeBattlefieldPokemon,
      });

      replaceCombatantPokemonByMode(isLive, frozenRefId, iceRes.updatedPokemon);
      logCombatEvent(
        'status',
        `🧊 ${attacker.nickname} attacca il Blocco di Ghiaccio di ${targetMon.nickname} con ${selectedMove.nameIt}: ${iceRes.messageIt}`,
      );
      incrementCombatantActions(attackerRefId, 'attacker', 1);
    },
    [
      activeArena.attackerModifiers,
      activeBattlefield.attackerTransform,
      activeBattlefield.envChallenge,
      activeBattlefield.terrain,
      activeBattlefieldPokemon,
      activeDefenseMode,
      activeWeather,
      attacker,
      attackerIgnoredPain,
      attackerRefId,
      attackerSpecies,
      combatantsById,
      data.itemsMap,
      data.speciesMap,
      data.typeChart,
      effectiveAttackerActionNumber,
      incrementCombatantActions,
      isLive,
      logCombatEvent,
      overrideDisabledMove,
      selectedMove,
    ],
  );

  const moveRadioGroup = useRovingRadioGroup({
    items: validAttackerMoveIds,
    selectedValue: activeMoveId,
    onSelect: handleSelectMove,
  });

  return (
    <>
      {/* Combat Action Engine (Tab 1: Lotta) */}
      {attacker &&
        defender &&
        attackerSpecies &&
        defenderSpecies && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <section
            aria-label="Motore di Attacco"
            className="pr-card space-y-4 p-4 sm:p-5 xl:col-span-12"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--pr-text)]">
                <Swords className="h-5 w-5 text-[var(--pr-accent-crimson-text)]" aria-hidden="true" />
                <span>Pannello Attacco</span>
              </h2>

              <ol
                aria-label="Flusso turno"
                className="flex flex-wrap items-center gap-1 text-[11px] font-bold"
              >
                <li
                  className={`rounded-md border px-2 py-0.5 ${
                    isStep1Active
                      ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                  }`}
                >
                  1. Mossa
                </li>
                <li aria-hidden="true" className="text-[var(--pr-text-subtle)]">
                  →
                </li>
                <li
                  className={`rounded-md border px-2 py-0.5 ${
                    isStep2Active
                      ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)]'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                  }`}
                >
                  2. Risolvi
                </li>
                <li aria-hidden="true" className="text-[var(--pr-text-subtle)]">
                  →
                </li>
                <li
                  className={`rounded-md border px-2 py-0.5 ${
                    isStep3Ready
                      ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                  }`}
                >
                  3. Passa turno
                </li>
              </ol>
            </div>

            {/* Two-Turn Move Ready Banner (Turn 2 Release) */}
            {(attacker.chargingMove || attacker.outOfRange) && (() => {
              const pendingTwoTurn = attacker.chargingMove ?? attacker.outOfRange!;
              const isOor = Boolean(attacker.outOfRange);
              return (
                <div
                  role="status"
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                    isOor
                      ? 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                      : 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                  }`}
                >
                  <div className="font-semibold">
                    {isOor ? '🕳️' : '⚡'} {attacker.nickname} è pronto:{' '}
                    <span className="underline">{pendingTwoTurn.moveNameIt}</span>{' '}
                    (Turno 2/2)
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const chargedMove =
                          data.movesMap[pendingTwoTurn.moveId] ?? selectedMove;
                        const clearedAttacker: PokemonInstance = {
                          ...attacker,
                          chargingMove: null,
                          outOfRange: null,
                        };
                        if (attackerRefId) {
                          replaceCombatantPokemonByMode(
                            isLive,
                            attackerRefId,
                            clearedAttacker,
                          );
                        }
                        patchLiveBattle({
                          selectedMoveId: pendingTwoTurn.moveId,
                        });
                        if (chargedMove) {
                          handleRollAccuracy(true, {
                            forceReleaseTwoTurn: true,
                            moveOverride: chargedMove,
                            attackerOverride: clearedAttacker,
                            overrideDisabledMove,
                          });
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-gold)] hover:bg-[var(--pr-accent-gold)]/90"
                    >
                      <span>
                        ⚡ {attacker.nickname} è pronto: Rilascia{' '}
                        {pendingTwoTurn.moveNameIt}!
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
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
                      className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)]/80 px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                    >
                      Annulla carica
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Move Selector — Corebook 3.0 Move Cards */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Mosse di {formatCombatantDisplayName(attacker)}
                </span>
                <span className="font-mono-num text-[11px] text-[var(--pr-text-muted)]">
                  {attacker.knownMoveIds.length} mosse
                </span>
              </div>
              <div
                id="arena-move-select"
                role="radiogroup"
                aria-label={`Mosse di ${formatCombatantDisplayName(attacker)}`}
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {validAttackerMoveIds.map((mId) => {
                  const m = data.movesMap[mId];
                  if (!m) return null;
                  const isSelected = activeMoveId === m.id;
                  const radioProps = moveRadioGroup.getRadioProps(m.id);
                  const effType = resolveEffectiveMoveTypeWithContext(
                    m,
                    buildBattleContext({
                      weather: activeWeather,
                      terrain: activeBattlefield.terrain,
                      activeTransform: activeBattlefield.attackerTransform,
                    }),
                  );
                  const eff =
                    !masterBattleOptions.hideMoveEffectiveness &&
                    m.category !== 'Support'
                      ? getMoveEffectivenessPreview(
                          m,
                          defender,
                          defenderSpecies,
                          data.typeChart,
                          {
                            attackerTransform:
                              activeBattlefield.attackerTransform,
                            defenderTransform:
                              activeBattlefield.defenderTransform,
                            attackerAbilityId: getEffectiveAbilityId(attacker),
                            weather: activeWeather,
                            terrain: activeBattlefield.terrain,
                          },
                        )
                      : null;
                  const multiHitCount = detectMoveMultiHit(m);
                  const disabledMoveInfo = checkDisabledMoveRestriction({
                    pokemon: attacker,
                    move: m,
                  });
                  const badges: MoveBadgeItem[] = [];
                  if (disabledMoveInfo.isDisabled) {
                    badges.push({
                      key: 'disabled-move',
                      label: '🚫 Inibita',
                      className:
                        'rounded border border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-chip-crimson-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]',
                    });
                  }
                  if (eff && (eff.immune || eff.modifier !== 0)) {
                    badges.push({
                      key: 'eff',
                      label: eff.labelIt,
                      className: `rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                        eff.immune
                          ? 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                          : eff.modifier > 0
                            ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                            : 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                      }`,
                    });
                  }

                  return (
                    <ArenaMoveCard
                      key={m.id}
                      // oxlint-disable-next-line jsx-a11y/role-has-required-aria-props -- ArenaMoveCard derives aria-checked from selected
                      role="radio"
                      move={m}
                      effectiveType={effType}
                      typeChart={data.typeChart}
                      selected={isSelected}
                      tabIndex={radioProps.tabIndex}
                      onKeyDown={radioProps.onKeyDown}
                      buttonRef={radioProps.ref}
                      multiHitCount={multiHitCount > 1 ? multiHitCount : undefined}
                      badges={badges}
                      onSelect={() => handleSelectMove(m.id)}
                    />
                  );
                })}
              </div>

              {selectedMove && (() => {
                const effType = resolveEffectiveMoveTypeWithContext(
                  selectedMove,
                  buildBattleContext({
                    weather: activeWeather,
                    terrain: activeBattlefield.terrain,
                    activeTransform: activeBattlefield.attackerTransform,
                  }),
                );
                const extraNotes: MoveBadgeItem[] = [];
                if (moveEffectivenessPreview?.bulletproofReduced) {
                  extraNotes.push({
                    key: 'bulletproof',
                    label: '🛡️ Antiproiettile (−1d)',
                    className:
                      'rounded border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky-text)]',
                  });
                }
                if (effType !== selectedMove.type) {
                  extraNotes.push({
                    key: 'dynamic-type',
                    label: `Tipo effettivo: ${data.typeChart[effType]?.nameIt ?? effType}`,
                    className:
                      'rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text)]',
                  });
                }
                if ((defender.substituteHp ?? 0) > 0) {
                  const bypassesSub = doesMoveBypassSubstitute(
                    selectedMove,
                    attacker,
                    getEffectiveAbilityId(attacker),
                  );
                  extraNotes.push({
                    key: 'sub',
                    label: bypassesSub
                      ? '🔊 Bypassa Sostituto'
                      : `🪆 Colpisce Sostituto (${defender.substituteHp} PS)`,
                    className: `rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                      bypassesSub
                        ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                        : 'border-[var(--pr-accent-violet)]/55 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]'
                    }`,
                  });
                }

                const effBadge =
                  moveEffectivenessPreview &&
                  !masterBattleOptions.hideMoveEffectiveness &&
                  selectedMove.category !== 'Support'
                    ? {
                        label: moveEffectivenessPreview.labelIt,
                        tone: moveEffectivenessPreview.immune
                          ? ('immune' as const)
                          : moveEffectivenessPreview.modifier > 0
                            ? ('super' as const)
                            : moveEffectivenessPreview.modifier < 0
                              ? ('not_very' as const)
                              : ('neutral' as const),
                      }
                    : null;

                return (
                  <SelectedMoveInspector
                    move={selectedMove}
                    effectiveType={effType}
                    typeChart={data.typeChart}
                    effectivenessBadge={effBadge}
                    extraNotes={extraNotes}
                    formulaPills={selectedMoveFormulaPills}
                    accuracyFormula={accuracyPreview?.formulaText}
                    damageFormula={damagePreview?.formulaText}
                  />
                );
              })()}
            </div>

            {/* Inline Pain Control + Collapsible Tactical Options */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--pr-text-muted)]">
              {attackerDerived && attackerDerived.pain.penalty > attackerIgnoredPain && (
                <button
                  type="button"
                  disabled={attacker.currentWill <= 0}
                  onClick={handleSpendWillForPain}
                  className="pr-target-min inline-flex items-center gap-1.5 rounded-md border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-chip-sky-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:cursor-not-allowed disabled:opacity-45"
                  title="Spendi 1 PV per ignorare 1 Penalità da Dolore per il resto della Scena (pag. 28 e 66)"
                >
                  <span>Resisti al Dolore (−1 PV)</span>
                </button>
              )}

              {attackerDerived &&
                attackerDerived.pain.penalty > 0 &&
                attackerIgnoredPain > 0 && (
                  <span className="rounded-md border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--pr-accent-emerald-text)]">
                    Dolore ignorato: {attackerIgnoredPain}/
                    {attackerDerived.pain.penalty}
                  </span>
                )}

              {(() => {
                const activeTags: string[] = [];
                const attackerHasSheerForce = Boolean(
                  attacker && hasAbility(attacker, 'forzabruta', 'sheer-force'),
                );
                if (effectiveHoldBackHalf) activeTags.push('½ Danni');
                if (attackerHasSheerForce) {
                  activeTags.push(
                    effectiveUseSheerForce ? 'Forzabruta (+2)' : 'Forzabruta OFF',
                  );
                }
                if (effectiveShieldActive) activeTags.push('Scudo −3');
                if (skipTwoTurnCharge && selectedMove && detectTwoTurnMove(selectedMove)) {
                  activeTags.push('Salta carica');
                }
                if (effectiveExtraDice !== 0) {
                  activeTags.push(
                    `Mod ${effectiveExtraDice > 0 ? `+${effectiveExtraDice}` : effectiveExtraDice}d6`,
                  );
                }
                return (
                  <details className="w-full rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)]/70 px-3 py-2">
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[var(--pr-text)]">
                      <span>Opzioni tattiche</span>
                      {activeTags.length > 0 ? (
                        <span className="flex flex-wrap items-center gap-1">
                          {activeTags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]"
                            >
                              {tag}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="text-[11px] font-normal text-[var(--pr-text-muted)]">
                          Trattieni, Scudo, Mod d6
                        </span>
                      )}
                    </summary>
                    <div className="mt-2.5 flex flex-wrap items-center gap-4 border-t border-[var(--pr-border)] pt-2.5 text-xs text-[var(--pr-text-muted)]">
                      <CheckboxField
                        inline
                        gap="1.5"
                        inputSize="md"
                        checked={effectiveHoldBackHalf}
                        onChange={(e) =>
                          patchLiveBattle({ holdBackHalf: e.target.checked })
                        }
                        accentClassName="accent-[var(--pr-accent-gold)]"
                      >
                        <span>Trattieni (½ Danni)</span>
                      </CheckboxField>

                      {attackerHasSheerForce && (
                        <CheckboxField
                          inline
                          gap="1.5"
                          inputSize="md"
                          checked={effectiveUseSheerForce}
                          onChange={(e) =>
                            patchLiveBattle({ useSheerForce: e.target.checked })
                          }
                          accentClassName="accent-[var(--pr-accent-gold)]"
                        >
                          <span>Forzabruta (+2 dadi, no effetti)</span>
                        </CheckboxField>
                      )}

                      {selectedMove && detectTwoTurnMove(selectedMove) && (
                        <CheckboxField
                          inline
                          gap="1.5"
                          inputSize="md"
                          checked={skipTwoTurnCharge}
                          onChange={(e) => setSkipTwoTurnCharge(e.target.checked)}
                          accentClassName="accent-[var(--pr-accent-gold)]"
                          className="text-[var(--pr-accent-gold)]"
                        >
                          <span>Salta carica (1 turno)</span>
                        </CheckboxField>
                      )}

                      <CheckboxField
                        inline
                        gap="1.5"
                        inputSize="md"
                        checked={effectiveShieldActive}
                        onChange={(e) =>
                          patchLiveBattle({ shieldActive: e.target.checked })
                        }
                        accentClassName="accent-[var(--pr-accent-gold)]"
                      >
                        <span>Scudo su Difensore (−3)</span>
                      </CheckboxField>

                      <div className="flex items-center gap-1.5">
                        <label
                          htmlFor="arena-extra-dice"
                          className="text-[var(--pr-text-muted)]"
                        >
                          Mod d6:
                        </label>
                        <input
                          id="arena-extra-dice"
                          type="number"
                          min={-4}
                          max={6}
                          value={effectiveExtraDice}
                          onChange={(e) =>
                            patchLiveBattle({ extraDice: Number(e.target.value) || 0 })
                          }
                          className="font-mono-num w-14 rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                        />
                      </div>
                    </div>
                  </details>
                );
              })()}
            </div>

            {/* Non-blocking Held Item Warnings (Strumenti Scelta / Corpetto Assalto) */}
            {attackerHeldWarnings.length > 0 && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs text-[var(--pr-accent-gold-text)]"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  {attackerHeldWarnings.map((w, idx) => {
                    const dupCount = attackerHeldWarnings
                      .slice(0, idx)
                      .filter((prev) => prev === w).length;
                    return <p key={`held-warn-${w}-${dupCount}`}>{w}</p>;
                  })}
                </div>
              </div>
            )}

            {/* Disabled Move Soft Warning Banner (Corebook v3.0 ITA [p. 89]) */}
            {selectedMove && (() => {
              const disabledInfo = checkDisabledMoveRestriction({
                pokemon: attacker,
                move: selectedMove,
                masterOverride: overrideDisabledMove,
              });
              if (!disabledInfo.isDisabled) return null;
              return (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-chip-crimson-bg)] px-3 py-2 text-xs text-[var(--pr-accent-crimson-text)]"
                >
                  <span>
                    🚫 {disabledInfo.softWarningIt}
                  </span>
                  <CheckboxField
                    inline
                    gap="1.5"
                    checked={overrideDisabledMove}
                    onChange={(e) => setOverrideDisabledMove(e.target.checked)}
                    accentClassName="accent-[var(--pr-accent-gold)]"
                    className="font-semibold text-[var(--pr-accent-gold-text)]"
                  >
                    <span>Override Master: usa comunque</span>
                  </CheckboxField>
                </div>
              );
            })()}

            {/* Frozen Ice Block Attack Panel (Corebook v3.0 ITA [p. 89, p. 90]) */}
            {(() => {
              const candidateRefIds = Array.from(
                new Set(
                  [
                    attackerRefId,
                    ...battleSides.allActiveIds,
                    defenderRefId,
                  ].filter((id): id is string => Boolean(id)),
                ),
              );
              const frozenTargets = candidateRefIds
                .map((refId) => {
                  const mon = combatantsById[refId];
                  const frozenStatus = mon?.statuses.find(
                    (s) => s.id === 'frozen',
                  );
                  if (!mon || !frozenStatus) return null;
                  const iceStats = getFreezeIceBlockStats(activeWeather, {
                    subject: mon,
                    activePokemon: activeBattlefieldPokemon,
                  });
                  const currentIceHp = Math.max(
                    1,
                    frozenStatus.iceBlockHp ?? iceStats.maxHp,
                  );
                  return {
                    refId,
                    mon,
                    currentIceHp,
                    maxIceHp: iceStats.maxHp,
                    defense: iceStats.defense,
                  };
                })
                .filter(
                  (
                    entry,
                  ): entry is {
                    refId: string;
                    mon: PokemonInstance;
                    currentIceHp: number;
                    maxIceHp: number;
                    defense: number;
                  } => Boolean(entry),
                );
              if (frozenTargets.length === 0) return null;
              const selectedEffType = selectedMove
                ? resolveEffectiveMoveTypeWithContext(
                    selectedMove,
                    buildBattleContext({
                      weather: activeWeather,
                      terrain: activeBattlefield.terrain,
                      activeTransform: activeBattlefield.attackerTransform,
                    }),
                  )
                : null;
              const willInstantShatter = Boolean(
                selectedEffType === 'Fire' ||
                  selectedEffType === 'Fight' ||
                  selectedEffType === 'Rock' ||
                  selectedEffType === 'Steel' ||
                  (selectedMove &&
                    /(scongel|sciogl|rompe il ghiaccio|frantuma)/i.test(
                      selectedMove.effectIt ?? '',
                    )),
              );
              return (
                <section
                  aria-label="Blocco di Ghiaccio"
                  className="space-y-2 rounded-xl border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-3 py-2.5 text-xs text-[var(--pr-accent-sky-text)]"
                >
                  <div className="font-semibold">
                    🧊 Blocco di Ghiaccio attivo [p. 89, p. 90] — Il Pokémon Congelato o un Alleato può attaccare il ghiaccio per liberarsi
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {frozenTargets.map((ft) => (
                      <button
                        key={`ice-block-${ft.refId}`}
                        type="button"
                        disabled={!selectedMove}
                        onClick={() => handleAttackIceBlock(ft.refId)}
                        className="inline-flex min-h-7 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/60 bg-[var(--pr-surface)] px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-50"
                      >
                        <span>
                          ❄️ Colpisci ghiaccio di {ft.mon.nickname} (
                          {ft.currentIceHp}/{ft.maxIceHp} PS, Dif {ft.defense})
                          {willInstantShatter ? ' • Frantuma subito!' : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              );
            })()}

            {/* Out-of-Range Intangibility Banner on Defender */}
            {defender.outOfRange && selectedMove && (() => {
              const oorCheck = checkOutOfRangeIntangibility(
                defender,
                selectedMove,
                { attackerAbilityId: getEffectiveAbilityId(attacker) },
              );
              if (!oorCheck.canHit) {
                return (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-crimson-bg)] px-3 py-2 text-xs text-[var(--pr-accent-gold-text)]"
                  >
                    <span>
                      🕳️ {defender.nickname} è Fuori Tiro (
                      {defender.outOfRange.moveNameIt}): questa mossa mancherà il
                      bersaglio
                    </span>
                    <CheckboxField
                      inline
                      gap="1.5"
                      checked={overrideOutOfRange}
                      onChange={(e) => setOverrideOutOfRange(e.target.checked)}
                      accentClassName="accent-[var(--pr-accent-gold)]"
                      className="font-semibold text-[var(--pr-accent-gold-text)]"
                    >
                      <span>Override Master: colpisci comunque</span>
                    </CheckboxField>
                  </div>
                );
              }
              if (oorCheck.isVulnerableHit) {
                return (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-xl border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs font-medium text-[var(--pr-accent-gold-text)]"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      ⚠️ Bersaglio Vulnerabile: {selectedMove.nameIt} colpisce{' '}
                      {defender.nickname} Fuori Tiro (
                      {defender.outOfRange.moveNameIt}) — blocca Reazioni, ignora
                      Ripari/Schermi, +2 Danni Extra.
                    </span>
                  </div>
                );
              }
              return (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-3 py-2 text-xs font-medium text-[var(--pr-accent-emerald-text)]"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Eccezione valida: {selectedMove.nameIt} può colpire{' '}
                    {defender.nickname} anche Fuori Tiro (
                    {defender.outOfRange.moveNameIt}) senza attivare Vulnerabilità
                  </span>
                </div>
              );
            })()}

            {/* Check Disobbedienza pre-attacco (Blocco 2.2-D) */}
            {combatDisobedienceInfo?.requiresCheck && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs text-[var(--pr-accent-gold-text)]"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle
                    className="h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>
                      ⚠️ Rischio Disobbedienza ({combatDisobedienceInfo.reasonIt})
                    </strong>{' '}
                    — Pool {combatDisobedienceInfo.dicePool}d6, Diff.{' '}
                    {combatDisobedienceInfo.difficulty}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleRollCombatDisobedience}
                  className="pr-btn-compact rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1 text-xs font-bold text-[var(--pr-on-gold)] transition-colors hover:bg-[var(--pr-accent-gold)]/90"
                >
                  🎲 Tira Obbedienza
                </button>
              </div>
            )}

            {/* Fascia Bersagli Attivi (Blocco 2.4-C) */}
            {selectedMove &&
              resolvedMoveTargets &&
              (battleSides.format !== '1v1' ||
                resolvedMoveTargets.targetRefIds.length >= 2 ||
                Boolean(resolvedMoveTargets.redirection?.redirected) ||
                resolvedMoveTargets.immuneAllyIds.length > 0 ||
                resolvedMoveTargets.exceedsRankLimit) && (
                <section
                  aria-label="Bersagli attivi della mossa"
                  className="space-y-2 rounded-xl border border-[var(--pr-accent-sky)]/35 bg-[var(--pr-surface-inset)] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-sky)]">
                      <Target className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        Bersagli Attivi ({resolvedMoveTargets.targetRefIds.length}
                        /{resolvedMoveTargets.maxTargetsForRank} Rango{' '}
                        {RANK_CONFIGS[attacker.rank]?.nameIt ?? attacker.rank})
                      </span>
                    </span>
                    {manualTargetIds !== undefined && (
                      <button
                        type="button"
                        onClick={() => setManualTargetIds(undefined)}
                        className="pr-btn-compact text-[11px] font-semibold text-[var(--pr-accent-sky)] underline hover:text-[var(--pr-accent-sky)]"
                      >
                        Ripristina auto
                      </button>
                    )}
                  </div>

                  {/* Chip bersagli selezionati con efficacia tipo + rimozione rapida */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {resolvedMoveTargets.targetRefIds.length === 0 ? (
                      <span className="text-[11px] text-[var(--pr-text-muted)]">
                        Nessun bersaglio selezionato (mossa su di sé / campo o seleziona sotto).
                      </span>
                    ) : (
                      resolvedMoveTargets.targetRefIds.map((tId) => {
                        const tMon = combatantsById[tId];
                        if (!tMon) return null;
                        const tSp = data.speciesMap[tMon.speciesId];
                        const eff =
                          tSp &&
                          selectedMove.category !== 'Support' &&
                          !masterBattleOptions.hideMoveEffectiveness
                            ? getMoveEffectivenessPreview(
                                selectedMove,
                                tMon,
                                tSp,
                                data.typeChart,
                                {
                                  weather: activeWeather,
                                  terrain: activeBattlefield.terrain,
                                  attackerAbilityId:
                                    getEffectiveAbilityId(attacker),
                                  attackerTransform:
                                    activeBattlefield.attackerTransform,
                                  defenderTransform:
                                    tId === defenderRefId
                                      ? activeBattlefield.defenderTransform
                                      : undefined,
                                },
                              )
                            : null;
                        const isAlly =
                          getCombatantSide(tId, battleSides) ===
                          getCombatantSide(attackerRefId ?? '', battleSides);

                        return (
                          <span
                            key={`active-target-${tId}`}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                              isAlly
                                ? 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                                : 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                            }`}
                          >
                            <span>{tMon.nickname}</span>
                            {eff && eff.tag !== 'neutral' && eff.tag !== 'none' && (
                              <span
                                className={`rounded px-1 py-0.5 text-[10px] font-bold ${
                                  eff.immune
                                    ? 'bg-[var(--pr-border-strong)]/60 text-[var(--pr-text)]'
                                    : eff.modifier > 0
                                      ? 'bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                                      : 'bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                                }`}
                              >
                                {eff.labelIt}
                              </span>
                            )}
                            <button
                              type="button"
                              aria-label={`Rimuovi ${tMon.nickname} dai bersagli`}
                              onClick={() => handleToggleManualTarget(tId)}
                              className="pr-btn-compact rounded p-0.5 hover:bg-black/30"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </span>
                        );
                      })
                    )}

                    {/* Pulsanti + rapidi per altri combattenti schierati */}
                    {battleSides.allActiveIds
                      .filter(
                        (id) =>
                          id !== attackerRefId &&
                          !resolvedMoveTargets.targetRefIds.includes(id) &&
                          Boolean(combatantsById[id]),
                      )
                      .map((id) => {
                        const m = combatantsById[id]!;
                        return (
                          <button
                            key={`add-target-${id}`}
                            type="button"
                            onClick={() => handleToggleManualTarget(id)}
                            className="pr-target-min inline-flex items-center gap-1 rounded-lg border border-dashed border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-[11px] font-medium text-[var(--pr-text-muted)] hover:border-[var(--pr-accent-sky)]/60 hover:text-[var(--pr-text)]"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            <span>{m.nickname}</span>
                          </button>
                        );
                      })}
                  </div>

                  {/* Banner Redirezione attiva */}
                  {resolvedMoveTargets.redirection?.redirected && (
                    <div
                      role="status"
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-gold-text)]"
                    >
                      <span className="font-bold">
                        🔀 Bersaglio rediretto su{' '}
                        {combatantsById[
                          resolvedMoveTargets.redirection.effectiveTargetId
                        ]?.nickname ??
                          resolvedMoveTargets.redirection.effectiveTargetId}
                        :{' '}
                        {resolvedMoveTargets.redirection.noteIt ??
                          resolvedMoveTargets.redirection.sourceLabel ??
                          resolvedMoveTargets.redirection.reason}
                      </span>
                      {resolvedMoveTargets.redirection
                        .absorbsMoveForSpecialBoost && (
                        <span className="rounded-md border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)]">
                          ✨ Assorbe la mossa: 0 danni e +1 Speciale
                        </span>
                      )}
                    </div>
                  )}

                  {/* Chip Telepatia */}
                  {resolvedMoveTargets.immuneAllyIds.length > 0 && (
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-violet-text)]">
                      <span>
                        🧠 Telepatia:{' '}
                        {resolvedMoveTargets.immuneAllyIds
                          .map((id) => combatantsById[id]?.nickname ?? id)
                          .join(', ')}{' '}
                        protetti dai danni ad area
                      </span>
                    </div>
                  )}

                  {/* Avviso morbido non bloccante maxTargets per Rango */}
                  {resolvedMoveTargets.exceedsRankLimit && (
                    <div
                      role="status"
                      className="flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-gold-text)]"
                    >
                      <AlertTriangle
                        className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]"
                        aria-hidden="true"
                      />
                      <span>
                        ⚠️ Rango{' '}
                        {RANK_CONFIGS[attacker.rank]?.nameIt ?? attacker.rank}:
                        limite consigliato{' '}
                        {resolvedMoveTargets.maxTargetsForRank} bersagli — puoi
                        comunque procedere
                      </span>
                    </div>
                  )}
                </section>
              )}

            {/* Roll Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!selectedMove}
                onClick={() => {
                  void handleRollAccuracy(true, { overrideDisabledMove });
                }}
                className="pr-btn-primary text-sm"
              >
                <D6SuccessIcon size={16} />
                <span>Attacco Rapido (Prec. + Danni)</span>
              </button>

              <button
                type="button"
                disabled={!selectedMove}
                onClick={() => {
                  void handleRollAccuracy(false, { overrideDisabledMove });
                }}
                className="pr-btn-secondary px-3.5 py-2 text-xs"
              >
                <D6SuccessIcon size={14} />
                <span>1. Tira Precisione</span>
              </button>

              {effectiveAccuracyResult?.hit &&
                selectedMove?.category !== 'Support' && (
                  <button
                    type="button"
                    onClick={handleRollDamageOnly}
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/20"
                  >
                    <D6SuccessIcon size={14} />
                    <span>2. Tira Danni</span>
                  </button>
                )}

              <MultiHitTwoTurnButton
                ctx={ctx}
                activePokemon={activeBattlefieldPokemon}
                overrideDisabledMove={overrideDisabledMove}
              />
            </div>

            {/* Live Results Area */}
            <div aria-live="polite" className="space-y-3">
              {effectiveAccuracyResult && (
                <div className="pr-panel-inset space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display text-xs font-semibold text-[var(--pr-text)]">
                      Esito Precisione
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold ${
                        effectiveAccuracyResult.isCriticalHit
                          ? 'bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                          : effectiveAccuracyResult.hit
                            ? 'bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                            : 'bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson-text)]'
                      }`}
                    >
                      {effectiveAccuracyResult.isCriticalHit ? (
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : effectiveAccuracyResult.hit ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {effectiveAccuracyResult.isCriticalHit
                          ? 'COLPO CRITICO! (+2 dadi Danno)'
                          : effectiveAccuracyResult.hit
                            ? `Colpisce! (${effectiveAccuracyResult.netSuccesses} vs ${effectiveAccuracyResult.breakdown.requiredSuccesses})`
                            : effectiveAccuracyResult.isCriticalFailure
                              ? 'Fallimento Critico!'
                              : `Mancato (${effectiveAccuracyResult.netSuccesses} vs ${effectiveAccuracyResult.breakdown.requiredSuccesses})`}
                      </span>
                    </span>
                  </div>

                  <p className="font-mono-num text-xs text-[var(--pr-text-muted)]">
                    {effectiveAccuracyResult.summaryText}
                  </p>

                  <DiceTray
                    dice={effectiveAccuracyResult.diceRoll.dice}
                    label="Dadi Precisione"
                  />

                  {/* Defender Reaction Controls */}
                  {effectiveAccuracyResult.hit && (
                    <div className="space-y-2 border-t border-[var(--pr-border)] pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--pr-text-muted)]">
                          Reazione {defender.nickname}:
                        </span>
                        <button
                          type="button"
                          disabled={
                            Boolean(effectiveReactionResult) ||
                            Boolean(selectedMove?.neverMiss) ||
                            resolveHitBusy
                          }
                          onClick={() => handleReaction('evasion')}
                          className="pr-target-min inline-flex items-center gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <D6SuccessIcon size={13} className="text-[var(--pr-accent-sky)]" />
                          <span>Tira Schivata</span>
                        </button>

                        {defender.knownMoveIds.some(
                          (id) => data.movesMap[id]?.category !== 'Support',
                        ) && (
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label="Mossa per Contrasto"
                              value={activeClashMoveId}
                              onChange={(e) => setClashMoveId(e.target.value)}
                              className="min-h-6 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                            >
                              {defender.knownMoveIds
                                .filter(
                                  (id) =>
                                    data.movesMap[id]?.category !== 'Support',
                                )
                                .map((id) => (
                                  <option key={id} value={id}>
                                    {data.movesMap[id]?.nameIt ?? id}
                                  </option>
                                ))}
                            </select>
                            <button
                              type="button"
                              disabled={
                                Boolean(effectiveReactionResult) ||
                                selectedMove?.category === 'Support' ||
                                resolveHitBusy
                              }
                              onClick={() => handleReaction('clash')}
                              className="pr-target-min inline-flex items-center gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <D6SuccessIcon size={13} className="text-[var(--pr-accent-gold)]" />
                              <span>Tira Contrasto</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {effectiveReactionResult && (
                        <div className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3">
                          <p className="font-mono-num text-xs text-[var(--pr-text)]">
                            {effectiveReactionResult.summaryText}
                          </p>
                          {effectiveReactionResult.allowed && (
                            <DiceTray
                              dice={effectiveReactionResult.diceRoll.dice}
                              label="Dadi Reazione"
                            />
                          )}
                          {effectiveReactionResult.succeeded &&
                            effectiveReactionResult.reactionType === 'clash' && (
                              <button
                                type="button"
                                disabled={clashDamageApplied}
                                onClick={handleApplyClashDamage}
                                className="rounded-md bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-gold)] hover:bg-[var(--pr-accent-gold)]/90 disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                {clashDamageApplied
                                  ? 'Danni Contrasto Applicati'
                                  : `Applica Danni Contrasto (Dif −${effectiveReactionResult.clashDamageToDefender} / Att −${effectiveReactionResult.clashDamageToAttacker})`}
                              </button>
                            )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* One-Tap Hit Resolution CTA (Master View) */}
                  {effectiveAccuracyResult.hit && selectedMove && (() => {
                    const isSupportOrStatus = selectedMove.category === 'Support';
                    const targetsOpponent =
                      selectedMove.target !== 'self' &&
                      selectedMove.target !== 'ally' &&
                      selectedMove.target !== 'allies' &&
                      selectedMove.target !== 'battlefield';
                    const pendingParallelCount = activePendingReactions.filter(
                      (r) => r.status === 'pending',
                    ).length;
                    const isWaitingLiveReaction =
                      targetsOpponent &&
                      (pendingParallelCount > 0 ||
                        (activeArena.pendingReaction?.status === 'pending' &&
                          (!isLive ||
                            (Boolean(activeArena.pendingReaction.defenderOwnerId) &&
                              activeArena.pendingReaction.defenderOwnerId !== 'wild'))));
                    const activeTargetCount =
                      resolvedMoveTargets?.targetRefIds.length ?? 1;
                    const isMultiBatchCta =
                      activeTargetCount >= 2 ||
                      Boolean(
                        resolvedMoveTargets?.redirection
                          ?.absorbsMoveForSpecialBoost,
                      );

                    return (
                      <div className="space-y-2.5 border-t border-[var(--pr-border)] pt-3">
                        {isWaitingLiveReaction && (
                          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--pr-accent-gold-text)]">
                            <span>
                              ⏳{' '}
                              {pendingParallelCount >= 2
                                ? `In attesa di ${pendingParallelCount} reazioni in parallelo (puoi comunque procedere)...`
                                : 'In attesa della reazione del difensore...'}
                            </span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          {hitResolved ? (
                            <div className="inline-flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-emerald-text)]">
                                <span>✅ Colpo risolto</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setHitResolved(false);
                                  void patchLiveBattle({
                                    hitResolved: false,
                                    damageApplied: false,
                                    effectsApplied: false,
                                  });
                                }}
                                className="pr-btn-compact text-xs font-medium text-[var(--pr-text-muted)] underline hover:text-[var(--pr-text)]"
                              >
                                Riapplica / Sblocca
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={
                                resolveHitBusy ||
                                (!isMultiBatchCta &&
                                  (effectiveReactionResult?.succeeded ?? false))
                              }
                              onClick={() => {
                                void handleResolveHitOneTap();
                              }}
                              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                                isSupportOrStatus
                                  ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)] hover:bg-[var(--pr-accent-emerald)]/90'
                                  : 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] hover:bg-[var(--pr-accent-crimson-hover)]'
                              }`}
                            >
                              <span>
                                {!isMultiBatchCta &&
                                effectiveReactionResult?.succeeded
                                  ? 'Attacco evitato dalla Reazione'
                                  : isMultiBatchCta
                                    ? `⚡ Risolvi su ${activeTargetCount} ${
                                        activeTargetCount === 1
                                          ? 'Bersaglio'
                                          : 'Bersagli'
                                      }`
                                    : isSupportOrStatus
                                      ? '✨ Risolvi Mossa (Effetti & Campo)'
                                      : '⚡ Risolvi Colpo (Danni + Effetti)'}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setShowHitExceptions((prev) => !prev)}
                            aria-expanded={showHitExceptions}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-2 text-xs font-medium text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                          >
                            <span>
                              ⚙️ Eccezioni narrative {showHitExceptions ? '▴' : '▾'}
                            </span>
                          </button>
                        </div>

                        {/* Riepilogo Visivo Post-Colpo Multi-Bersaglio (Blocco 2.4-C) */}
                        {lastMultiHitSummary &&
                          (lastMultiHitSummary.rows.length > 0 ||
                            lastMultiHitSummary.redirectionNote) && (
                            <section
                              aria-label="Riepilogo esito multi-bersaglio"
                              className="space-y-2 rounded-xl border border-[var(--pr-accent-emerald)]/35 bg-[var(--pr-surface)] p-3 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-[var(--pr-accent-emerald)]">
                                  📊 Esito {lastMultiHitSummary.moveName}
                                </span>
                                {lastMultiHitSummary.moxieGain > 0 && (
                                  <span className="rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold-text)]">
                                    🔥 Arroganza +{lastMultiHitSummary.moxieGain}{' '}
                                    Forza!
                                  </span>
                                )}
                              </div>
                              {lastMultiHitSummary.redirectionNote && (
                                <p className="text-[11px] text-[var(--pr-accent-gold)]">
                                  {lastMultiHitSummary.redirectionNote}
                                </p>
                              )}
                              {lastMultiHitSummary.rows.length > 0 && (
                                <div className="divide-y divide-[var(--pr-border)] rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)]">
                                  {lastMultiHitSummary.rows.map((row) => (
                                    <div
                                      key={`mhit-row-${row.targetRefId}`}
                                      className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5"
                                    >
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-bold text-[var(--pr-text)]">
                                          {row.targetName}
                                        </span>
                                        {row.effectivenessLabel && (
                                          <span
                                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                              row.effectivenessClass ??
                                              'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)]'
                                            }`}
                                          >
                                            {row.effectivenessLabel}
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-mono-num font-semibold text-[var(--pr-text)]">
                                          {row.outcomeText}
                                        </span>
                                        {row.badgeText && (
                                          <span
                                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                              row.isKo
                                                ? 'bg-[var(--pr-accent-crimson)]/25 text-[var(--pr-accent-crimson-text)]'
                                                : 'bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                                            }`}
                                          >
                                            {row.badgeText}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </section>
                          )}

                        {showHitExceptions && (
                          <div className="space-y-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3 text-xs text-[var(--pr-text)]">
                            <CheckboxField
                              checked={hitChecklist.applyDamageAndRecoil}
                              onChange={(e) =>
                                setHitChecklist((prev) => ({
                                  ...prev,
                                  applyDamageAndRecoil: e.target.checked,
                                }))
                              }
                              accentClassName="accent-[var(--pr-accent-gold)]"
                            >
                              <span>
                                Danno netto (Vigore/Focalnastro), contraccolpo &amp;
                                Assorbisfera
                              </span>
                            </CheckboxField>
                            <CheckboxField
                              checked={hitChecklist.applyMoveEffectsAndChance}
                              onChange={(e) =>
                                setHitChecklist((prev) => ({
                                  ...prev,
                                  applyMoveEffectsAndChance: e.target.checked,
                                }))
                              }
                              accentClassName="accent-[var(--pr-accent-gold)]"
                            >
                              <span>
                                Stato garantito, Dadi Opp., Tentennamento/Intrappolato/Ricarica,
                                cure &amp; stat
                              </span>
                            </CheckboxField>
                            <CheckboxField
                              checked={hitChecklist.applyFieldDrainAndPivot}
                              onChange={(e) =>
                                setHitChecklist((prev) => ({
                                  ...prev,
                                  applyFieldDrainAndPivot: e.target.checked,
                                }))
                              }
                              accentClassName="accent-[var(--pr-accent-gold)]"
                            >
                              <span>
                                Meteo, Campo, Schermi, Trappole, Drain/Conchinella &amp;
                                cambio Pivot
                              </span>
                            </CheckboxField>
                            <CheckboxField
                              checked={hitChecklist.spendWillPoint}
                              onChange={(e) =>
                                setHitChecklist((prev) => ({
                                  ...prev,
                                  spendWillPoint: e.target.checked,
                                }))
                              }
                              accentClassName="accent-[var(--pr-accent-gold)]"
                            >
                              <span>Spesa −1 PV per mosse con costo PV</span>
                            </CheckboxField>
                            <CheckboxField
                              checked={hitChecklist.applyContactAndBerries}
                              onChange={(e) =>
                                setHitChecklist((prev) => ({
                                  ...prev,
                                  applyContactAndBerries: e.target.checked,
                                }))
                              }
                              accentClassName="accent-[var(--pr-accent-gold)]"
                            >
                              <span>
                                Contatto reale (Bitorzolelmo, Cartavetro, Corpodifuoco,
                                Statico…), Arroganza &amp; Bacche
                              </span>
                            </CheckboxField>
                          </div>
                        )}

                        {isSupportOrStatus && (
                          <details className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)]/70 px-3 py-2 text-xs text-[var(--pr-text-muted)]">
                            <summary className="cursor-pointer font-medium text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]">
                              Controlli singoli avanzati
                            </summary>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={effectiveEffectsApplied}
                                onClick={() => {
                                  void handleApplyMoveEffects();
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 py-2 text-xs font-semibold text-[var(--pr-on-emerald)] hover:bg-[var(--pr-accent-emerald)]/90 disabled:opacity-50"
                              >
                                <CheckCircle2
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                                <span>
                                  {effectiveEffectsApplied
                                    ? 'Effetti Supporto Applicati'
                                    : 'Applica Effetti Mossa di Supporto'}
                                </span>
                              </button>
                            </div>
                          </details>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {effectiveDamageResult && (
                <div className="space-y-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--pr-text)]">
                      Calcolo Danni
                    </span>
                    <span className="font-mono-num rounded-md bg-[var(--pr-accent-crimson)]/20 px-2.5 py-1 text-sm font-bold text-[var(--pr-accent-crimson-text)]">
                      {effectiveDamageResult.finalDamage}{' '}
                      {effectiveDamageResult.finalDamage === 1 ? 'Danno' : 'Danni'}
                    </span>
                  </div>

                  <p className="font-mono-num text-xs text-[var(--pr-text)]">
                    {effectiveDamageResult.formulaSummaryText}
                  </p>

                  {!effectiveDamageResult.breakdown.immune && (
                    <DiceTray
                      dice={effectiveDamageResult.diceRoll.dice}
                      label="Dadi Danno"
                    />
                  )}

                  {effectiveDamageResult.chanceResults.map((ch, idx) => {
                    const dupCount = effectiveDamageResult.chanceResults
                      .slice(0, idx)
                      .filter(
                        (prev) => prev.descriptionIt === ch.descriptionIt,
                      ).length;
                    return (
                      <div
                        key={`chance-${ch.descriptionIt}-${dupCount}`}
                        className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5"
                      >
                        <DiceTray
                          dice={ch.roll.dice}
                          mode="chance"
                          label={ch.descriptionIt}
                        />
                      </div>
                    );
                  })}

                  {effectiveDamageResult.staticAbilityRoll && (
                    <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                      <DiceTray
                        dice={effectiveDamageResult.staticAbilityRoll.dice}
                        mode="chance"
                        label={`Abilità Statico (${defender.nickname}): 3 Dadi Opp. per Paralisi`}
                      />
                    </div>
                  )}

                  <details className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)]/70 px-3 py-2 text-xs text-[var(--pr-text-muted)]">
                    <summary className="cursor-pointer font-medium text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]">
                      Controlli singoli avanzati
                    </summary>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={
                          effectiveDamageApplied ||
                          (effectiveReactionResult?.succeeded ?? false)
                        }
                        onClick={handleApplyDamage}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-crimson)] px-4 py-2 text-xs font-bold text-[var(--pr-on-crimson)] hover:bg-[var(--pr-accent-crimson-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Heart className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {effectiveReactionResult?.succeeded
                            ? 'Attacco evitato dalla Reazione'
                            : effectiveDamageApplied
                              ? 'Danno Applicato'
                              : `Applica Danno (−${effectiveDamageResult.finalDamage} PS a ${defender.nickname})`}
                        </span>
                      </button>

                      {(effectiveDamageResult.chanceResults.some(
                        (c) => c.roll.triggered,
                      ) ||
                        effectiveDamageResult.staticAbilityRoll?.triggered) && (
                        <button
                          type="button"
                          disabled={effectiveEffectsApplied}
                          onClick={() => {
                            void handleApplyMoveEffects();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/20 disabled:opacity-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {effectiveEffectsApplied
                              ? 'Effetti Applicati'
                              : 'Applica Stati / Effetti'}
                          </span>
                        </button>
                      )}
                    </div>
                  </details>
                </div>
              )}

              {isStep3Ready && activeTurnTracker.active && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/12 px-3.5 py-2.5">
                  <span className="text-xs font-semibold text-[var(--pr-text)]">
                    {nextTurnPreview?.shouldEndRound
                      ? `Tutti hanno agito nel Round ${activeArena.round}.`
                      : nextTurnEntry
                        ? `Pronto per il prossimo: ${nextTurnEntry.displayName}`
                        : 'Azione completata.'}
                  </span>
                  <button
                    type="button"
                    disabled={!nextTurnPreview?.shouldEndRound && !canAdvanceCurrentTurn}
                    onClick={
                      nextTurnPreview?.shouldEndRound
                        ? handleEndRound
                        : handleCompleteTurn
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-opacity hover:opacity-90 disabled:opacity-45 ${
                      nextTurnPreview?.shouldEndRound
                        ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                        : 'bg-[var(--pr-accent-sky)] text-[var(--pr-on-sky)]'
                    }`}
                  >
                    <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {nextTurnPreview?.shouldEndRound
                        ? `🏁 Chiudi Round → Round ${activeArena.round + 1}`
                        : nextTurnEntry
                          ? `Passa a ${nextTurnEntry.displayName} →`
                          : 'Concludi Turno →'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </section>
          </div>
        )}

      {/* Blocco 1 (alpha-1.0.S): Trasformazioni in Lotta & Morfosintonia */}
      {attacker && attackerSpecies && attackerRefId && (
        <details className="rounded-2xl border border-[var(--pr-accent-violet)]/30 bg-[var(--pr-surface)] px-4 py-3 text-xs">
          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-bold text-[var(--pr-accent-violet)]">
            <span>
              Trasformazioni &amp; Morfosintonia — Mega, Dynamax/Gigamax, Tera,
              Mossa Z
            </span>
            <span className="text-[11px] font-normal text-[var(--pr-text-muted)]">
              {getLocalizedTransformationLabel(
                activeBattlefield.attackerTransform?.kind ?? 'none',
                lang,
              )}
              {activeBattlefield.attackerTransform?.roundsRemaining
                ? ` (${activeBattlefield.attackerTransform.roundsRemaining}R)`
                : ''}
              {activeBattlefield.attackerTransform?.teraType
                ? ` [${activeBattlefield.attackerTransform.teraType}]`
                : ''}
            </span>
          </summary>

          <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[var(--pr-border)] pt-3 md:grid-cols-3">
            {/* Mega & Dynamax */}
            <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                <span>Megaevoluzione &amp; Dynamax</span>
                <span className="font-mono-num text-[var(--pr-accent-violet)]">
                  Pietrachiave: {resolvedNormalizedTrainer.megaCharges ?? 10}/10
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeBattlefield.attackerTransform?.kind === 'mega' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const allowFree = Boolean(
                          masterBattleOptions.allowFreeTransformations,
                        );
                        if (allowFree) {
                          patchBattlefield(
                            buildCombatantTransformPatch({
                              battlefield: activeBattlefield,
                              slot: 'attacker',
                              refId: attackerRefId,
                              transform: {
                                ...(activeBattlefield.attackerTransform ?? {
                                  kind: 'mega',
                                }),
                                kind: 'mega',
                              },
                            }),
                          );
                          logCombatEvent(
                            'info',
                            'Megaevoluzione mantenuta gratuitamente (Trasformazioni libere attive).',
                          );
                          return;
                        }
                        const res = maintainMegaEvolution(
                          resolvedNormalizedTrainer,
                          activeBattlefield.attackerTransform,
                          attacker,
                        );
                        updateTrainer({
                          megaCharges: res.updatedTrainer.megaCharges,
                        });
                        if (attackerRefId && res.updatedPokemon && !res.maintained) {
                          replaceCombatantPokemonByMode(
                            isLive,
                            attackerRefId,
                            res.updatedPokemon,
                          );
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
                      className="pr-btn-compact rounded-lg bg-[var(--pr-chip-violet-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/20"
                    >
                      {masterBattleOptions.allowFreeTransformations
                        ? 'Mantieni Mega (Libero)'
                        : 'Mantieni Mega (−1)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const prevTr = activeBattlefield.attackerTransform;
                        if (prevTr?.kind === 'mega') {
                          const rev = revertMegaEvolution(attacker, prevTr);
                          if (
                            attackerRefId &&
                            rev.updatedPokemon &&
                            rev.restoredFromSnapshot
                          ) {
                            replaceCombatantPokemonByMode(
                              isLive,
                              attackerRefId,
                              rev.updatedPokemon,
                            );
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
                          (prevTr?.kind === 'dynamax' || prevTr?.kind === 'gigamax')
                        ) {
                          const maxHp = attackerDerived?.maxHp;
                          const needsClamp =
                            typeof maxHp === 'number' && attacker.currentHp > maxHp;
                          const hasExtraHp =
                            typeof attacker.dynamaxExtraHp === 'number';
                          if (needsClamp || hasExtraHp) {
                            mutateCombatantPokemon(attackerRefId, (p) => {
                              const next: PokemonInstance = {
                                ...p,
                                ...(typeof maxHp === 'number' && p.currentHp > maxHp
                                  ? { currentHp: maxHp }
                                  : {}),
                              };
                              delete next.dynamaxExtraHp;
                              return next;
                            });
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
                      }}
                      className="pr-btn-compact rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1 text-[11px] text-[var(--pr-text-muted)]"
                    >
                      Termina
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const allowFree = Boolean(
                        masterBattleOptions.allowFreeTransformations,
                      );
                      const prevTr = activeBattlefield.attackerTransform;
                      const basePokemon = clampDynamaxHpForMega(
                        attacker,
                        attackerDerived?.maxHp,
                        prevTr,
                      );
                      const res = activateMegaEvolution(
                        resolvedNormalizedTrainer,
                        prevTr,
                        {
                          allowFree,
                          ...(basePokemon ? { pokemon: basePokemon } : {}),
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
                          replaceCombatantPokemonByMode(
                            isLive,
                            attackerRefId,
                            res.updatedPokemon,
                          );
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
                    className="pr-btn-compact rounded-lg border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/25"
                  >
                    {masterBattleOptions.allowFreeTransformations
                      ? 'Megaevolvi (Libero)'
                      : 'Megaevolvi (−1 carica)'}
                  </button>
                )}

                <button
                  type="button"
                  disabled={
                    activeBattlefield.attackerTransform?.kind === 'dynamax' ||
                    activeBattlefield.attackerTransform?.kind === 'gigamax'
                  }
                  onClick={() => {
                    const allowFree = Boolean(
                      masterBattleOptions.allowFreeTransformations,
                    );
                    const trainerId = isLive
                      ? attackerRefId?.includes(':')
                        ? attackerRefId.slice(0, attackerRefId.indexOf(':'))
                        : undefined
                      : attacker.isWild
                        ? 'wild'
                        : 'local-player';
                    const res = activateDynamax(
                      attacker,
                      attackerSpecies,
                      activeDefenseMode,
                      false,
                      activeBattlefield.attackerTransform,
                      {
                        battlefield: activeBattlefield,
                        trainerId,
                        allowFree,
                      },
                    );
                    if (res.ok) {
                      replaceCombatantPokemonByMode(
                        isLive,
                        attackerRefId,
                        res.updatedPokemon,
                      );
                      patchBattlefield(
                        buildCombatantTransformPatch({
                          battlefield: activeBattlefield,
                          slot: 'attacker',
                          refId: attackerRefId,
                          transform: res.transform,
                          trainerId,
                        }),
                      );
                    }
                    logCombatEvent('info', res.messageIt);
                  }}
                  className="pr-btn-compact rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/15 px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/25 disabled:opacity-40"
                >
                  Dynamax (3R, PS×2)
                </button>
                <button
                  type="button"
                  disabled={
                    activeBattlefield.attackerTransform?.kind === 'dynamax' ||
                    activeBattlefield.attackerTransform?.kind === 'gigamax'
                  }
                  onClick={() => {
                    const allowFree = Boolean(
                      masterBattleOptions.allowFreeTransformations,
                    );
                    const trainerId = isLive
                      ? attackerRefId?.includes(':')
                        ? attackerRefId.slice(0, attackerRefId.indexOf(':'))
                        : undefined
                      : attacker.isWild
                        ? 'wild'
                        : 'local-player';
                    const res = activateDynamax(
                      attacker,
                      attackerSpecies,
                      activeDefenseMode,
                      true,
                      activeBattlefield.attackerTransform,
                      {
                        battlefield: activeBattlefield,
                        trainerId,
                        allowFree,
                      },
                    );
                    if (res.ok) {
                      replaceCombatantPokemonByMode(
                        isLive,
                        attackerRefId,
                        res.updatedPokemon,
                      );
                      patchBattlefield(
                        buildCombatantTransformPatch({
                          battlefield: activeBattlefield,
                          slot: 'attacker',
                          refId: attackerRefId,
                          transform: res.transform,
                          trainerId,
                        }),
                      );
                    }
                    logCombatEvent('info', res.messageIt);
                  }}
                  className="pr-btn-compact rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/15 px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/25 disabled:opacity-40"
                >
                  Gigamax
                </button>
              </div>
            </div>

            {/* Terastallize & Z-Move */}
            <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Teracristallizzazione &amp; Mossa Z
              </div>
              <div className="flex gap-1.5">
                <select
                  aria-label="Tipo Tera"
                  value={teraSelect}
                  onChange={(e) => setTeraSelect(e.target.value as PokemonType)}
                  className="min-h-6 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                >
                  {(Object.keys(data.typeChart) as PokemonType[]).map((t) => (
                    <option key={t} value={t}>
                      {data.typeChart[t].nameIt}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const allowFree = Boolean(
                      masterBattleOptions.allowFreeTransformations,
                    );
                    const trainerId = isLive
                      ? attackerRefId?.includes(':')
                        ? attackerRefId.slice(0, attackerRefId.indexOf(':'))
                        : undefined
                      : attacker.isWild
                        ? 'wild'
                        : 'local-player';
                    const res = activateTerastallize(
                      teraSelect,
                      activeBattlefield.attackerTransform,
                      {
                        pokemon: attacker,
                        trainer: resolvedNormalizedTrainer,
                        battlefield: activeBattlefield,
                        trainerId,
                        allowFree,
                      },
                    );
                    if (res.ok) {
                      if (
                        res.updatedPokemon &&
                        res.updatedPokemon !== attacker
                      ) {
                        replaceCombatantPokemonByMode(
                          isLive,
                          attackerRefId,
                          res.updatedPokemon,
                        );
                      }
                      if (
                        res.updatedTrainer &&
                        res.updatedTrainer !== resolvedNormalizedTrainer &&
                        typeof res.updatedTrainer.currentWill === 'number'
                      ) {
                        updateTrainer({
                          currentWill: res.updatedTrainer.currentWill,
                        });
                      }
                      patchBattlefield(
                        buildCombatantTransformPatch({
                          battlefield: activeBattlefield,
                          slot: 'attacker',
                          refId: attackerRefId,
                          transform: res.transform,
                          trainerId,
                        }),
                      );
                    }
                    logCombatEvent('info', res.messageIt);
                  }}
                  className="pr-btn-compact rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25"
                >
                  Teracristallizza
                </button>
              </div>
              <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-accent-gold)]/35 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-gold-text)]">
                <span className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    disabled={Boolean(
                      activeBattlefield.attackerTransform?.zMoveUsed,
                    )}
                    checked={useZMoveNext}
                    onChange={(e) => setUseZMoveNext(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-gold)]"
                  />
                  <span>
                    {activeBattlefield.attackerTransform?.zMoveUsed
                      ? 'Mossa Z già usata'
                      : `Potenzia con Mossa Z (+${getZMoveDamageBonusDice(attacker)} dadi, max ${getZMoveMaxEffects(attacker.rank)} eff.)`}
                  </span>
                </span>
              </label>
            </div>

            {/* Morfosintonia */}
            {(() => {
              const synchro = getMorphosynchroInfo(attacker, {
                trainerRank: resolvedNormalizedTrainer.rank,
                allowMasterOverride: Boolean(
                  masterBattleOptions.allowFreeTransformations,
                ),
              });
              return (
                <div className="space-y-1.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[var(--pr-accent-emerald)]">
                    <span>Morfosintonia (Lv.{synchro.level})</span>
                    <span className="font-mono-num text-[var(--pr-text-muted)]">
                      Fel {attacker.happiness} + Lea {attacker.loyalty}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--pr-text-muted)]">{synchro.titleIt}</p>
                  {synchro.blockedByDisobedience && synchro.reasonIt && (
                    <p className="text-[11px] text-[var(--pr-accent-crimson-text)]">
                      {synchro.reasonIt}
                    </p>
                  )}
                  {synchro.warningIt && (
                    <p className="text-[11px] text-[var(--pr-accent-gold-text)]">
                      {synchro.warningIt}
                    </p>
                  )}
                  {synchro.level >= 2 && attacker.statuses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = rollMorphosynchroStatusCure(attacker);
                        if (res.cured) {
                          replaceCombatantPokemonByMode(
                            isLive,
                            attackerRefId,
                            res.updatedPokemon,
                          );
                        }
                        logCombatEvent('status', res.summaryText);
                      }}
                      className="pr-btn-compact w-full rounded-lg border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25"
                    >
                      5 Dadi Opp. Cura Stato (Morfosintonia)
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        </details>
      )}
    </>
  );
});
