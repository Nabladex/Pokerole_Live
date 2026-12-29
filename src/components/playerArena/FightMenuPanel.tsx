import { AlertTriangle } from 'lucide-react';
import {
  checkOutOfRangeIntangibility,
  getMoveEffectivenessPreview,
  getZMoveMaxEffects,
  mapMoveToDynamaxMove,
  type CombatDisobedienceInfo,
} from '../../engine';
import {
  getHeldItemBattleMetadata,
  getHeldItemWarnings,
  isHeldItemActive,
} from '../../engine/heldItems';
import {
  doesMoveBypassSubstitute,
  getEffectiveMoveFlags,
} from '../../engine/moveFormulas';
import {
  getLanguage,
  getLocalizedDynamaxMoveName,
  getLocalizedMoveCategoryLabel,
  getLocalizedMoveName,
  getLocalizedTypeLabel,
  translate,
  type AppLanguage,
  type TranslationKey,
  type TranslationParams,
} from '../../i18n';
import {
  D6SuccessIcon,
} from '../icons';
import { TypeBadge } from '../TypeBadge';
import {
  buildBattleContext,
  resolveEffectiveMoveTypeWithContext,
} from '../arena/battleContextHelpers';
import {
  ArenaMoveCard,
  SelectedMoveInspector,
  type MoveBadgeItem,
} from '../arena/MoveDisplay';
import type { PlayerArenaViewProps } from './types';
import {
  resolveEffectivePokemonTypes,
  formatDisplayName,
  formatEffectivenessMultiplier,
  getReactionChipMeta,
  toSpeciesTypes,
  getMoveMultiTargetBadge,
} from './helpers';
import type { PlayerArenaCtx } from './usePlayerArenaController';

type TranslatorFn = (key: TranslationKey, params?: TranslationParams) => string;

function formatEffectivenessLabel(
  eff: { tag: string; modifier: number },
  t: TranslatorFn,
): string {
  if (eff.tag === 'super') {
    return eff.modifier >= 2
      ? t('playerArena.fight.eff.super2')
      : t('playerArena.fight.eff.super1');
  }
  if (eff.tag === 'not_very') {
    return eff.modifier <= -2
      ? t('playerArena.fight.eff.notVery2')
      : t('playerArena.fight.eff.notVery1');
  }
  return t('playerArena.fight.eff.immune');
}

function resolveTrackedMoveName(
  data: PlayerArenaViewProps['data'],
  ref: { moveId: string; moveNameIt: string },
  lang: AppLanguage,
): string {
  const move = data.movesMap[ref.moveId];
  if (move) {
    return getLocalizedMoveName(move, lang);
  }
  return getLocalizedMoveName(
    { id: ref.moveId, name: '', nameIt: ref.moveNameIt },
    lang,
  );
}

function formatDisobedienceReason(
  info: CombatDisobedienceInfo,
  t: TranslatorFn,
): string {
  if (info.rankGap > 0 && info.lowLoyalty) {
    return t('playerArena.fight.disobedienceReasonBoth');
  }
  if (info.rankGap > 0) {
    return t('playerArena.fight.disobedienceReasonRank');
  }
  if (info.lowLoyalty) {
    return t('playerArena.fight.disobedienceReasonLoyalty');
  }
  return t('playerArena.fight.disobedienceReasonFallback');
}

export function FightMenuPanel({
  p,
  ctx,
}: {
  p: PlayerArenaViewProps;
  ctx: PlayerArenaCtx;
}) {
  // PlayerArenaView subscribes to useI18n(), keeping FightMenuPanel hook-free
  // for callers/tests that invoke it directly as a plain render function.
  const lang = getLanguage();
  const t: TranslatorFn = (key, params) => translate(key, params, lang);
  const {
    panel,
    setMultiHitSelection,
    setHitExceptionsOpenScope,
    setRolledMoveMeta,
    allSpecies,
    isLiveNonMaster,
    controlsAttacker,
    isEnemyDetailsHiddenForRef,
    isAttackerKo,
    selectedMoveMaxHits,
    multiHitKey,
    multiHitCount,
    hitExceptionsScopeKey,
    showHitExceptions,
    hit,
    canApplyDamage,
    canApplyEffects,
    isSelectedMoveNeverMiss,
    attackerTransform,
    isAttackerDynamax,
    isAttackerGigamax,
    moves,
    availTransforms,
    selectedMoveWarnings,
    selectedMoveFormulaPills,
    accuracyPreview,
    damagePreview,
    message,
    turnTracker,
    combatantByRefId,
    canAdvanceTurn,
    nextTurnPreview,
    nextTurnCombatantName,
    isMultiBattle,
    activeTargetIds,
    allBatchReactions,
    primaryWaitingReaction,
    showGlobalReactionButtons,
    hasParallelReactionSummary,
    resolvedBatchReactionsCount,
    turnBanner,
    isSupportOrZeroPowerMove,
    attackerPendingTwoTurn,
    moveRequiresTarget,
    hasValidTarget,
    inlineOutcomeRef,
    requestInlineOutcomeScroll,
  } = ctx;

  const effDefenderTypes =
    panel === 'fight' && p.defender && p.defenderSpecies
      ? resolveEffectivePokemonTypes(
          p.defender,
          p.defenderSpecies,
          allSpecies,
          p.data.speciesMap,
          p.battlefield.defenderTransform,
        )
      : undefined;

  return (
    <>
        {panel === 'fight' && (
          <div className="pr-card space-y-3 p-3">
            {p.isLive && !controlsAttacker ? (
              <p className="text-sm text-[var(--pr-text-muted)]">
                {t('playerArena.fight.waitingNotControlling')}
              </p>
            ) : !p.attacker ? (
              <p className="text-sm text-[var(--pr-text-muted)]">
                {t('playerArena.fight.noAttackerPrompt', {
                  team: t('playerArena.menu.team'),
                })}
              </p>
            ) : moves.length === 0 ? (
              <p className="text-sm text-[var(--pr-text-muted)]">
                {t('playerArena.fight.noMovesKnown')}
              </p>
            ) : (
              <>
                {/* Barra Trasformazioni Contestuali (solo disponibili o attive) */}
                {availTransforms &&
                  (() => {
                    const isMegaActive = attackerTransform?.kind === 'mega';
                    const isTeraActive =
                      attackerTransform?.kind === 'terastallize';
                    const showMega = isMegaActive || availTransforms.mega.available;
                    const showZ = availTransforms.zMove.available;
                    const showDyna =
                      isAttackerDynamax || availTransforms.dynamax.available;
                    const showTera =
                      isTeraActive || availTransforms.terastallize.available;
                    const showMorpho = availTransforms.morphosynchro.unlocked;

                    if (
                      !showMega &&
                      !showZ &&
                      !showDyna &&
                      !showTera &&
                      !showMorpho
                    ) {
                      return null;
                    }

                    const freeTransform = Boolean(
                      p.masterBattleOptions.allowFreeTransformations,
                    );
                    const teraType = availTransforms.terastallize.teraType;
                    const teraLabel = getLocalizedTypeLabel(teraType, lang);
                    const activeTeraLabel = attackerTransform?.teraType
                      ? getLocalizedTypeLabel(attackerTransform.teraType, lang)
                      : teraLabel;

                    return (
                      <div
                        role="group"
                        aria-label={t('playerArena.fight.transformsAria')}
                        className="pr-panel-inset inline-flex w-fit max-w-full flex-wrap items-center gap-1.5 border-[var(--pr-accent-violet)]/40 p-2"
                      >
                        {showMega &&
                          (isMegaActive ? (
                            <>
                              <span className="rounded-lg border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-chip-violet-bg)] px-2 py-1 text-[11px] font-extrabold text-[var(--pr-accent-violet-text)]">
                                {t('playerArena.fight.megaActive')}
                              </span>
                              <button
                                type="button"
                                onClick={p.onMaintainMega}
                                className="min-h-8 rounded-lg border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-2 text-[11px] font-bold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/22"
                              >
                                {t('playerArena.fight.megaMaintain')}
                              </button>
                              <button
                                type="button"
                                onClick={p.onEndTransform}
                                className="pr-btn-secondary min-h-8 px-2 py-1 text-[11px]"
                              >
                                {t('playerArena.fight.endTransform')}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={p.onActivateMega}
                              className="min-h-9 rounded-lg border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-chip-violet-bg)] px-2.5 text-xs font-extrabold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/24"
                            >
                              {t('playerArena.fight.megaEvolve')}
                              {!freeTransform && (
                                <span className="ml-1 font-mono-num text-[10px] opacity-85">
                                  ({availTransforms.mega.chargesRemaining})
                                </span>
                              )}
                            </button>
                          ))}

                        {showZ && (
                          <button
                            type="button"
                            aria-pressed={p.useZMoveNext}
                            onClick={() => {
                              const next = !p.useZMoveNext;
                              p.onToggleZMove(next);
                              const firstCompatZMoveId =
                                availTransforms.zMove.compatibleZMoveIds[0];
                              if (
                                next &&
                                firstCompatZMoveId &&
                                !availTransforms.zMove.compatibleZMoveIds.includes(
                                  p.activeMoveId,
                                )
                              ) {
                                p.onSelectMove(firstCompatZMoveId);
                              }
                            }}
                            className={`min-h-9 rounded-lg border-2 px-2.5 text-xs font-extrabold transition-colors ${
                              p.useZMoveNext
                                ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/22 text-[var(--pr-text)] ring-2 ring-[var(--pr-accent-gold)]/45'
                                : 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/20'
                            }`}
                          >
                            {p.useZMoveNext
                              ? t('playerArena.fight.zMoveActive')
                              : t('playerArena.fight.zMoveReady', {
                                  max: getZMoveMaxEffects(p.attacker.rank),
                                })}
                          </button>
                        )}

                        {showDyna &&
                          (isAttackerDynamax ? (
                            <span className="rounded-lg border border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-chip-crimson-bg)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--pr-accent-crimson-text)]">
                              {isAttackerGigamax
                                ? t('playerArena.fight.gigamaxTag')
                                : t('playerArena.fight.dynamaxTag')}
                              {attackerTransform?.roundsRemaining
                                ? ` • ${t('playerArena.hud.roundsShort', { rounds: attackerTransform.roundsRemaining })}`
                                : ''}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                p.onActivateDynamax(
                                  availTransforms.dynamax.isGigamax,
                                )
                              }
                              className="min-h-9 rounded-lg border border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-chip-crimson-bg)] px-2.5 text-xs font-extrabold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/22"
                            >
                              {availTransforms.dynamax.isGigamax
                                ? t('playerArena.fight.gigamaxButton')
                                : t('playerArena.fight.dynamaxButton')}
                            </button>
                          ))}

                        {showTera &&
                          (isTeraActive ? (
                            <span className="rounded-lg border border-[var(--pr-accent-sky)]/60 bg-[var(--pr-chip-sky-bg)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--pr-accent-sky-text)]">
                              {t('playerArena.fight.teraActive', {
                                type: activeTeraLabel,
                              })}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => p.onActivateTera(teraType)}
                              className="min-h-9 rounded-lg border border-[var(--pr-accent-sky)]/60 bg-[var(--pr-chip-sky-bg)] px-2.5 text-xs font-extrabold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/22"
                            >
                              {t('playerArena.fight.teraActivate', {
                                type: teraLabel,
                              })}
                            </button>
                          ))}

                        {showMorpho && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2 py-1 text-[11px] font-bold text-[var(--pr-accent-emerald-text)]">
                              {t('playerArena.fight.morphoLevelPrefix')}
                              <span className="font-mono-num">
                                {availTransforms.morphosynchro.level}
                              </span>
                            </span>
                            {availTransforms.morphosynchro.level >= 2 &&
                              p.attacker.statuses.length > 0 && (
                                <button
                                  type="button"
                                  onClick={p.onMorphosynchroCure}
                                  className="min-h-8 rounded-lg bg-[var(--pr-accent-emerald)] px-2 text-[11px] font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                                >
                                  {t('playerArena.fight.morphoCure')}
                                </button>
                              )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                <ul className="grid max-h-[15rem] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:max-h-[26rem] sm:grid-cols-2">
                  {moves.map((id) => {
                    const mv = p.data.movesMap[id];
                    if (!mv) return null;
                    const effectiveMoveType = resolveEffectiveMoveTypeWithContext(
                      mv,
                      buildBattleContext({
                        weather: p.activeWeather,
                        terrain: p.battlefield.terrain,
                      }),
                    );
                    const selected = id === p.activeMoveId;

                    const dynaMap = isAttackerDynamax
                      ? mapMoveToDynamaxMove(mv, isAttackerGigamax)
                      : null;
                    const moveTitle = dynaMap
                      ? getLocalizedDynamaxMoveName(
                          dynaMap.type,
                          dynaMap.category,
                          lang,
                        )
                      : getLocalizedMoveName(mv, lang);
                    const powerLabel = dynaMap
                      ? dynaMap.isBarrier
                        ? t('playerArena.fight.powerBarrierShort')
                        : t('playerArena.fight.powerDynamax', {
                            power: mv.power,
                          })
                      : mv.category === 'Support'
                        ? t('playerArena.fight.powerSupportShort')
                        : t('playerArena.fight.powerNormal', {
                            power: mv.power,
                          });

                    const isZCompatible = Boolean(
                      p.useZMoveNext &&
                        availTransforms?.zMove.available &&
                        availTransforms.zMove.compatibleZMoveIds.includes(id),
                    );
                    const isZDimmed = Boolean(
                      p.useZMoveNext &&
                        availTransforms?.zMove.available &&
                        !isZCompatible,
                    );

                    const effMoveFlags = getEffectiveMoveFlags(mv);
                    const eff =
                      p.defender &&
                      p.defenderSpecies &&
                      !p.masterBattleOptions.hideMoveEffectiveness
                        ? getMoveEffectivenessPreview(
                            {
                              ...mv,
                              isSound: effMoveFlags.isSound,
                              isWind: effMoveFlags.isWind,
                            },
                            p.defender,
                            {
                              types: toSpeciesTypes(
                                effDefenderTypes,
                                p.defenderSpecies.types,
                              ),
                            },
                            p.data.typeChart,
                            {
                              defenderTransform: p.battlefield.defenderTransform,
                              attackerAbilityId:
                                p.attacker?.volatileAbilityId ??
                                p.attacker?.abilityId,
                              weather: p.activeWeather,
                              terrain: p.battlefield.terrain,
                            },
                          )
                        : null;

                    const moveWarnings = p.attacker
                      ? getHeldItemWarnings(p.attacker, mv, p.data.itemsMap)
                      : [];
                    const isChoiceOther = Boolean(
                      p.attacker?.choiceLockedMoveId &&
                        p.attacker.choiceLockedMoveId !== mv.id,
                    );
                    const activeHeldItemId =
                      p.attacker && isHeldItemActive(p.attacker)
                        ? p.attacker.heldItem
                        : undefined;
                    const isAssaultVestBlocked =
                      mv.category === 'Support' &&
                      Boolean(
                        activeHeldItemId &&
                          getHeldItemBattleMetadata(
                            activeHeldItemId,
                            p.data.itemsMap,
                          ).isAssaultVest,
                      );
                    const oorCheck =
                      p.defender?.outOfRange && mv.category !== 'Support'
                        ? checkOutOfRangeIntangibility(p.defender, mv, {
                            attacker: p.attacker ?? undefined,
                            attackerAbilityId:
                              p.attacker?.volatileAbilityId ??
                              p.attacker?.abilityId,
                          })
                        : null;

                    const badges: MoveBadgeItem[] = [];
                    if (eff && eff.tag === 'super') {
                      badges.push({
                        key: 'eff-super',
                        label: formatEffectivenessLabel(eff, t),
                        className:
                          'rounded border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)]',
                      });
                    } else if (eff && eff.tag === 'not_very') {
                      badges.push({
                        key: 'eff-nv',
                        label: formatEffectivenessLabel(eff, t),
                        className:
                          'rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]',
                      });
                    } else if (eff && eff.tag === 'immune') {
                      const immuneLabel = formatEffectivenessLabel(eff, t);
                      badges.push({
                        key: 'eff-imm',
                        label: immuneLabel,
                        title: immuneLabel,
                        className:
                          'rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text-muted)]',
                      });
                    }
                    if (oorCheck && !oorCheck.canHit) {
                      badges.push({
                        key: 'oor-miss',
                        label: t('playerArena.fight.oorMissBadge'),
                        className:
                          'rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]',
                      });
                    } else if (oorCheck && oorCheck.isVulnerableHit) {
                      badges.push({
                        key: 'oor-vuln',
                        label: t('playerArena.fight.oorVulnerableBadge'),
                        title: t('playerArena.fight.oorVulnerableTitle'),
                        className:
                          'rounded border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]',
                      });
                    } else if (oorCheck && oorCheck.canHit) {
                      badges.push({
                        key: 'oor-hit',
                        label: t('playerArena.fight.oorHitBadge'),
                        className:
                          'rounded border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)]',
                      });
                    }
                    if (isChoiceOther) {
                      badges.push({
                        key: 'choice',
                        label: t('playerArena.fight.choiceItemBadge'),
                        title: moveWarnings.join(' '),
                        className:
                          'rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold-text)]',
                      });
                    }
                    if (isAssaultVestBlocked) {
                      badges.push({
                        key: 'av',
                        label: t('playerArena.fight.assaultVestBadge'),
                        title: moveWarnings.join(' '),
                        className:
                          'rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold-text)]',
                      });
                    }
                    const mtBadge = getMoveMultiTargetBadge(mv, lang);
                    if (
                      mtBadge &&
                      (isMultiBattle ||
                        mv.target === 'allFoes' ||
                        mv.target === 'area' ||
                        mv.target === 'ally' ||
                        mv.target === 'allies')
                    ) {
                      badges.push({
                        key: 'mt',
                        label: mtBadge.label,
                        className: `rounded border px-1.5 py-0.5 text-[10px] font-bold ${mtBadge.className}`,
                      });
                    }

                    return (
                      <li key={id}>
                        <ArenaMoveCard
                          move={mv}
                          effectiveType={effectiveMoveType}
                          typeChart={p.data.typeChart}
                          selected={selected}
                          displayName={moveTitle}
                          powerLabel={powerLabel}
                          isZCompatible={isZCompatible}
                          isZDimmed={isZDimmed}
                          badges={badges}
                          onSelect={() => {
                            if (p.useZMoveNext && !isZCompatible) {
                              p.onToggleZMove(false);
                            }
                            p.onSelectMove(id);
                          }}
                        />
                      </li>
                    );
                  })}
                </ul>

                {p.selectedMove &&
                  (() => {
                    const effType = resolveEffectiveMoveTypeWithContext(
                      p.selectedMove,
                      buildBattleContext({
                        weather: p.activeWeather,
                        terrain: p.battlefield.terrain,
                      }),
                    );
                    const dynaMap = isAttackerDynamax
                      ? mapMoveToDynamaxMove(p.selectedMove, isAttackerGigamax)
                      : null;
                    const effMoveFlags = getEffectiveMoveFlags(p.selectedMove);
                    const eff =
                      p.defender &&
                      p.defenderSpecies &&
                      !p.masterBattleOptions.hideMoveEffectiveness &&
                      p.selectedMove.category !== 'Support'
                        ? getMoveEffectivenessPreview(
                            {
                              ...p.selectedMove,
                              isSound: effMoveFlags.isSound,
                              isWind: effMoveFlags.isWind,
                            },
                            p.defender,
                            {
                              types: toSpeciesTypes(
                                effDefenderTypes,
                                p.defenderSpecies.types,
                              ),
                            },
                            p.data.typeChart,
                            {
                              defenderTransform: p.battlefield.defenderTransform,
                              attackerAbilityId:
                                p.attacker?.volatileAbilityId ??
                                p.attacker?.abilityId,
                              weather: p.activeWeather,
                              terrain: p.battlefield.terrain,
                            },
                          )
                        : null;
                    const effBadge =
                      eff &&
                      (eff.tag === 'super' ||
                        eff.tag === 'not_very' ||
                        eff.tag === 'immune')
                        ? {
                            label: formatEffectivenessLabel(eff, t),
                            tone: eff.tag as 'super' | 'not_very' | 'immune',
                          }
                        : null;
                    const inspectorDisplayName = dynaMap
                      ? getLocalizedDynamaxMoveName(
                          dynaMap.type,
                          dynaMap.category,
                          lang,
                        )
                      : getLocalizedMoveName(p.selectedMove, lang);
                    const inspectorPowerLabel = dynaMap
                      ? dynaMap.isBarrier
                        ? t('playerArena.fight.powerBarrierFull')
                        : t('playerArena.fight.powerDynamax', {
                            power: p.selectedMove.power,
                          })
                      : p.selectedMove.category === 'Support'
                        ? getLocalizedMoveCategoryLabel('Support', lang)
                        : t('playerArena.fight.powerNormal', {
                            power: p.selectedMove.power,
                          });

                    return (
                      <SelectedMoveInspector
                        move={p.selectedMove}
                        effectiveType={effType}
                        typeChart={p.data.typeChart}
                        displayName={inspectorDisplayName}
                        powerLabel={inspectorPowerLabel}
                        effectivenessBadge={effBadge}
                        formulaPills={selectedMoveFormulaPills}
                        accuracyFormula={accuracyPreview?.formulaText}
                        damageFormula={damagePreview?.formulaText}
                      />
                    );
                  })()}

                {selectedMoveWarnings.length > 0 && (
                  <div className="flex items-start gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-2 text-[11px] text-[var(--pr-text)]">
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]"
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5">
                      {selectedMoveWarnings.map((w, idx) => (
                        <p key={idx}>{w}</p>
                      ))}
                    </div>
                  </div>
                )}

                {p.defender?.outOfRange &&
                  p.selectedMove &&
                  (() => {
                    const selectedOorCheck = checkOutOfRangeIntangibility(
                      p.defender,
                      p.selectedMove,
                      {
                        attacker: p.attacker ?? undefined,
                        attackerAbilityId:
                          p.attacker?.volatileAbilityId ??
                          p.attacker?.abilityId,
                      },
                    );
                    const oorMoveName = resolveTrackedMoveName(
                      p.data,
                      p.defender.outOfRange,
                      lang,
                    );
                    if (selectedOorCheck.isVulnerableHit) {
                      return (
                        <div
                          role="status"
                          className="rounded-xl border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs font-bold text-[var(--pr-accent-gold-text)]"
                        >
                          {t('playerArena.fight.oorVulnerableBanner', {
                            name: p.defender.nickname,
                            move: oorMoveName,
                          })}
                        </div>
                      );
                    }
                    return selectedOorCheck.canHit ? (
                      <div
                        role="status"
                        className="rounded-xl border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-3 py-2 text-xs font-bold text-[var(--pr-accent-emerald-text)]"
                      >
                        {t('playerArena.fight.oorHitBanner', {
                          name: p.defender.nickname,
                          move: oorMoveName,
                        })}
                      </div>
                    ) : (
                      <div
                        role="status"
                        className="rounded-xl border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs font-bold text-[var(--pr-accent-gold-text)]"
                      >
                        {t('playerArena.fight.oorMissBanner', {
                          name: p.defender.nickname,
                          move: oorMoveName,
                        })}
                      </div>
                    );
                  })()}

                {p.selectedMove && selectedMoveMaxHits > 1 && (
                  <div className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                    <span className="font-semibold text-[var(--pr-text-muted)]">
                      {t('playerArena.fight.multiHitLabel')}
                    </span>
                    <div
                      role="group"
                      aria-label={t('playerArena.fight.multiHitAria')}
                      className="flex items-center gap-1"
                    >
                      {Array.from(
                        { length: selectedMoveMaxHits },
                        (_, idx) => idx + 1,
                      ).map((n) => (
                        <button
                          key={n}
                          type="button"
                          aria-pressed={multiHitCount === n}
                          onClick={() =>
                            setMultiHitSelection({
                              key: multiHitKey,
                              count: n,
                            })
                          }
                          className={`font-mono-num min-h-8 min-w-8 rounded-md border text-xs font-bold transition-colors ${
                            multiHitCount === n
                              ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                              : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                          }`}
                        >
                          ×{n}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {controlsAttacker && p.disobedienceInfo?.requiresCheck && (
                  <div
                    role="region"
                    aria-label={t('playerArena.fight.disobedienceAria')}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs text-[var(--pr-text)]"
                  >
                    <span className="font-bold text-[var(--pr-accent-gold-text)]">
                      {t('playerArena.fight.disobedienceWarning', {
                        reason: formatDisobedienceReason(p.disobedienceInfo, t),
                      })}
                    </span>
                    {p.onRollDisobedienceCheck && (
                      <button
                        type="button"
                        onClick={p.onRollDisobedienceCheck}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] px-3 text-xs font-extrabold text-[var(--pr-text)] hover:bg-[var(--pr-accent-gold)]/30"
                      >
                        <D6SuccessIcon size={14} className="shrink-0" />
                        {t('playerArena.fight.rollDisobedience')}
                      </button>
                    )}
                  </div>
                )}

                {p.selectedMove &&
                  (() => {
                    const effectiveSelectedType = resolveEffectiveMoveTypeWithContext(
                      p.selectedMove,
                      buildBattleContext({
                        weather: p.activeWeather,
                        terrain: p.battlefield.terrain,
                      }),
                    );
                    if (effectiveSelectedType === p.selectedMove.type) {
                      return null;
                    }
                    return (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1 text-[11px] font-bold text-[var(--pr-text)]">
                          {t('playerArena.fight.effectiveTypeLabel')}
                          <TypeBadge
                            type={effectiveSelectedType}
                            typeChart={p.data.typeChart}
                            size="sm"
                          />
                        </span>
                      </div>
                    );
                  })()}

                {p.selectedMove &&
                  (isMultiBattle ||
                    activeTargetIds.length >= 2 ||
                    Boolean(p.moveTargetResolution?.redirection?.redirected)) && (
                    <section
                      aria-label={t('playerArena.fight.activeTargetsAria')}
                      className="pr-panel-inset space-y-1.5 p-2.5 text-[11px]"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                          {t('playerArena.fight.targetsPrefix')}
                          <span className="font-mono-num">
                            {activeTargetIds.length}
                          </span>
                          ):
                        </span>
                        {activeTargetIds.length === 0 && (
                          <span className="font-semibold text-[var(--pr-accent-gold)]">
                            {t('playerArena.fight.noTargetsSelected')}
                          </span>
                        )}
                        {activeTargetIds.map((tId) => {
                          const tMon = combatantByRefId.get(tId);
                          const tSp = tMon
                            ? p.data.speciesMap[tMon.speciesId]
                            : undefined;
                          const tTransform =
                            tId === p.defenderRefId
                              ? p.battlefield.defenderTransform
                              : tId === p.attackerRefId
                                ? p.battlefield.attackerTransform
                                : undefined;
                          const tEffectiveTypes =
                            tMon && tSp
                              ? resolveEffectivePokemonTypes(
                                  tMon,
                                  tSp,
                                  allSpecies,
                                  p.data.speciesMap,
                                  tTransform,
                                )
                              : undefined;
                          const selectedMoveFlags = p.selectedMove
                            ? getEffectiveMoveFlags(p.selectedMove)
                            : null;
                          const eff =
                            tMon &&
                            tSp &&
                            p.selectedMove &&
                            !p.masterBattleOptions.hideMoveEffectiveness &&
                            p.selectedMove.category !== 'Support'
                              ? getMoveEffectivenessPreview(
                                  {
                                    ...p.selectedMove,
                                    isSound:
                                      selectedMoveFlags?.isSound ??
                                      p.selectedMove.isSound,
                                    isWind:
                                      selectedMoveFlags?.isWind ??
                                      p.selectedMove.isWind,
                                  },
                                  tMon,
                                  {
                                    types: toSpeciesTypes(
                                      tEffectiveTypes,
                                      tSp.types,
                                    ),
                                  },
                                  p.data.typeChart,
                                  {
                                    defenderTransform: tTransform,
                                    attackerAbilityId:
                                      p.attacker?.volatileAbilityId ??
                                      p.attacker?.abilityId,
                                    weather: p.activeWeather,
                                    terrain: p.battlefield.terrain,
                                  },
                                )
                              : null;
                          return (
                            <button
                              key={`target-chip-${tId}`}
                              type="button"
                              onClick={() => p.onToggleTargetRef?.(tId)}
                              className="pr-target-min inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] px-2 py-0.5 font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/22"
                              title={t('playerArena.fight.tapToDeselectTarget')}
                            >
                              <span>{tMon?.nickname ?? tId}</span>
                              {eff && (
                                <span
                                  className={`font-mono-num rounded px-1 text-[9px] font-black ${
                                    eff.tag === 'super'
                                      ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                                      : eff.tag === 'not_very'
                                        ? 'border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                                        : 'border border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                                  }`}
                                >
                                  {formatEffectivenessMultiplier(eff)}
                                </span>
                              )}
                              <span className="opacity-80">×</span>
                            </button>
                          );
                        })}
                      </div>

                      {p.moveTargetResolution?.redirection?.redirected && (
                        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-2 py-1 font-bold text-[var(--pr-accent-gold-text)]">
                          <span>
                            {t('playerArena.fight.redirectedTo', {
                              target:
                                combatantByRefId.get(
                                  p.moveTargetResolution.redirection
                                    .effectiveTargetId,
                                )?.nickname ??
                                p.moveTargetResolution.redirection
                                  .effectiveTargetId,
                              source:
                                p.moveTargetResolution.redirection.sourceLabel ??
                                p.moveTargetResolution.redirection.reason ??
                                '',
                            })}
                          </span>
                          {p.moveTargetResolution.redirection
                            .absorbsMoveForSpecialBoost && (
                            <span className="rounded border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-chip-teal-bg)] px-1.5 py-0.5 text-[10px] font-black text-[var(--pr-accent-teal-text)]">
                              {t('playerArena.fight.redirectionAbsorbs')}
                            </span>
                          )}
                        </div>
                      )}

                      {(p.moveTargetResolution?.immuneAllyIds.length ?? 0) > 0 && (
                        <p className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-2 py-0.5 font-semibold text-[var(--pr-accent-violet-text)]">
                          {t('playerArena.fight.telepathyProtected')}
                        </p>
                      )}

                      {p.moveTargetResolution?.exceedsRankLimit && (
                        <p className="rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 font-semibold text-[var(--pr-accent-gold-text)]">
                          ⚠️{' '}
                          {p.moveTargetResolution.softWarning ??
                            t('playerArena.fight.rankTargetLimitWarning')}
                        </p>
                      )}
                    </section>
                  )}

                {p.selectedMove &&
                  (() => {
                    const selectedDynaMap = isAttackerDynamax
                      ? mapMoveToDynamaxMove(p.selectedMove, isAttackerGigamax)
                      : null;
                    const selectedDisplayName = selectedDynaMap
                      ? getLocalizedDynamaxMoveName(
                          selectedDynaMap.type,
                          selectedDynaMap.category,
                          lang,
                        )
                      : getLocalizedMoveName(p.selectedMove, lang);
                    const isSelectedZActive = Boolean(
                      p.useZMoveNext &&
                        availTransforms?.zMove.available &&
                        availTransforms.zMove.compatibleZMoveIds.includes(
                          p.selectedMove.id,
                        ),
                    );
                    const useMulti =
                      selectedMoveMaxHits > 1 && multiHitCount > 1;
                    const defenderSubHp = p.defender?.substituteHp ?? 0;
                    const hideDefenderSubHp = isEnemyDetailsHiddenForRef(
                      p.defenderRefId,
                      p.defender,
                    );
                    const effectiveAttackerAbilityId =
                      p.attacker?.volatileAbilityId ?? p.attacker?.abilityId;
                    const bypassesSubstitute =
                      defenderSubHp > 0
                        ? doesMoveBypassSubstitute(
                            p.selectedMove,
                            p.attacker ?? undefined,
                            effectiveAttackerAbilityId,
                          )
                        : false;
                    const selectedNeedsTarget = moveRequiresTarget(
                      p.selectedMove,
                    );
                    const blockedByPendingTwoTurn = Boolean(
                      attackerPendingTwoTurn &&
                        attackerPendingTwoTurn.moveId !== p.selectedMove.id,
                    );
                    const canUseSelectedMove = Boolean(
                      !isAttackerKo &&
                        (!selectedNeedsTarget || hasValidTarget) &&
                        !blockedByPendingTwoTurn,
                    );
                    const useMoveDisabledTitle = isAttackerKo
                      ? t('playerArena.fight.disabledKo')
                      : blockedByPendingTwoTurn
                        ? t('playerArena.fight.disabledCharging', {
                            move: resolveTrackedMoveName(
                              p.data,
                              attackerPendingTwoTurn!,
                              lang,
                            ),
                          })
                        : selectedNeedsTarget && !hasValidTarget
                          ? t('playerArena.fight.disabledNoTarget')
                          : undefined;
                    return (
                      <div className="space-y-1.5">
                        {defenderSubHp > 0 && (
                          <div className="flex items-center justify-end">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                                bypassesSubstitute
                                  ? 'border-[var(--pr-accent-teal)]/50 bg-[var(--pr-chip-teal-bg)] text-[var(--pr-accent-teal-text)]'
                                  : 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                              }`}
                            >
                              {bypassesSubstitute
                                ? t('playerArena.fight.bypassesSubstitute')
                                : hideDefenderSubHp
                                  ? t('playerArena.fight.hitsSubstitute')
                                  : t('playerArena.fight.hitsSubstituteHp', {
                                      hp: defenderSubHp,
                                    })}
                            </span>
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={!canUseSelectedMove}
                          title={useMoveDisabledTitle}
                          onClick={() => {
                            setRolledMoveMeta({
                              resultKey: null,
                              moveLabel: '',
                            });
                            if (useMulti) {
                              p.onUseMultiHit(multiHitCount);
                            } else {
                              p.onUseMove();
                            }
                            requestInlineOutcomeScroll?.();
                          }}
                          className={`font-display inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 ${
                            isSelectedZActive
                              ? 'border-2 border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/22 text-[var(--pr-text)]'
                              : 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                          }`}
                        >
                          <D6SuccessIcon size={16} className="shrink-0" />
                          {useMulti
                            ? t('playerArena.fight.useMoveMulti', {
                                move: selectedDisplayName,
                                count: multiHitCount,
                              })
                            : isSelectedZActive
                              ? t('playerArena.fight.useZMove', {
                                  move: selectedDisplayName,
                                })
                              : t('playerArena.fight.useMove', {
                                  move: selectedDisplayName,
                                })}
                        </button>
                      </div>
                    );
                  })()}

                {(() => {
                  const batchReactions = allBatchReactions ?? [];
                  const showInlineOutcome = Boolean(
                    p.accuracyResult ||
                      showGlobalReactionButtons ||
                      hasParallelReactionSummary ||
                      primaryWaitingReaction,
                  );
                  if (!showInlineOutcome) return null;

                  const currentRoundNumber = turnTracker?.active
                    ? turnTracker.round
                    : p.arena.round;
                  const showInlineEndRound = Boolean(
                    turnBanner?.phase === 'end_round' && canAdvanceTurn,
                  );
                  const showInlinePassTurn = Boolean(
                    turnBanner?.phase === 'active_turn' &&
                      !turnBanner.needsAttackerSync &&
                      canAdvanceTurn &&
                      p.onCompleteTurn &&
                      !(Boolean(nextTurnPreview?.shouldEndRound) && isLiveNonMaster),
                  );
                  const passTurnLabel = nextTurnCombatantName
                    ? `Passa a ${formatDisplayName(nextTurnCombatantName)} →`
                    : 'Concludi Turno →';

                  return (
                    <section
                      ref={inlineOutcomeRef}
                      aria-label={t('playerArena.dialogue.sectionAria')}
                      data-testid="fight-inline-outcome"
                      className="pr-panel-inset space-y-2.5 border border-[var(--pr-border-strong)] p-3"
                    >
                      <p className="text-[13px] font-semibold leading-snug text-[var(--pr-text)]">
                        {message}
                      </p>

                      <div className="flex flex-wrap items-center gap-2">
                        {hit &&
                          controlsAttacker &&
                          (p.onResolveHitOneTap ? (
                            <>
                              {p.hitResolved ? (
                                <div className="inline-flex flex-wrap items-center gap-2">
                                  <span className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-chip-emerald-bg)] px-3 text-xs font-extrabold text-[var(--pr-accent-emerald-text)]">
                                    {t('playerArena.dialogue.hitResolved')}
                                  </span>
                                  {p.onUnlockHitResolved && (
                                    <button
                                      type="button"
                                      onClick={p.onUnlockHitResolved}
                                      className="min-h-9 px-1.5 text-xs font-semibold text-[var(--pr-text-muted)] underline hover:text-[var(--pr-text)]"
                                    >
                                      {t('playerArena.dialogue.unlockHitResolved')}
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={p.reactionResult?.succeeded ?? false}
                                  onClick={p.onResolveHitOneTap}
                                  className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-extrabold shadow-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 ${
                                    isSupportOrZeroPowerMove
                                      ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                                      : 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                                  }`}
                                >
                                  <D6SuccessIcon size={14} className="shrink-0" />
                                  {p.reactionResult?.succeeded
                                    ? t('playerArena.dialogue.attackAvoidedByReaction')
                                    : isSupportOrZeroPowerMove
                                      ? t('playerArena.dialogue.resolveMove')
                                      : t('playerArena.dialogue.resolveHit')}
                                </button>
                              )}
                              {p.hitChecklist && p.onChangeHitChecklist && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setHitExceptionsOpenScope?.((prev) =>
                                      prev === hitExceptionsScopeKey
                                        ? null
                                        : hitExceptionsScopeKey,
                                    )
                                  }
                                  aria-expanded={showHitExceptions}
                                  aria-controls="fight-inline-hit-exceptions"
                                  className="pr-btn-secondary min-h-10 px-2.5 py-1.5 text-xs"
                                >
                                  {t('playerArena.dialogue.exceptionsButton')}{' '}
                                  {showHitExceptions ? '▴' : '▾'}
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              {canApplyDamage && p.damageResult && (
                                <button
                                  type="button"
                                  onClick={p.onApplyDamage}
                                  className="pr-btn-primary min-h-10 px-3 py-1.5 text-xs"
                                >
                                  {t('playerArena.dialogue.applyDamagePrefix')}{' '}
                                  <span className="font-mono-num">
                                    {p.damageResult.finalDamage}
                                  </span>{' '}
                                  {t('playerArena.dialogue.applyDamageSuffix')}
                                </button>
                              )}
                              {canApplyEffects && (
                                <button
                                  type="button"
                                  onClick={p.onApplyEffects}
                                  className="min-h-10 rounded-lg border-2 border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/18 px-3 text-xs font-extrabold text-[var(--pr-text)] hover:bg-[var(--pr-accent-gold)]/28"
                                >
                                  {t('playerArena.dialogue.applyEffects')}
                                </button>
                              )}
                            </>
                          ))}

                        {showGlobalReactionButtons && (
                          <>
                            <button
                              type="button"
                              disabled={isSelectedMoveNeverMiss}
                              onClick={() => p.onReaction('evasion')}
                              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/55 bg-[var(--pr-chip-sky-bg)] px-3 text-xs font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/22 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <D6SuccessIcon size={14} className="shrink-0" />
                              {t('playerArena.dialogue.dodgeButton')}
                            </button>
                            {p.hasClashMove && (
                              <button
                                type="button"
                                disabled={isSelectedMoveNeverMiss}
                                onClick={() => p.onReaction('clash')}
                                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/55 bg-[var(--pr-chip-violet-bg)] px-3 text-xs font-bold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/22 disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                <D6SuccessIcon size={14} className="shrink-0" />
                                {t('playerArena.dialogue.clashButton')}
                              </button>
                            )}
                          </>
                        )}

                        {hasParallelReactionSummary ? (
                          <output
                            aria-label={t('playerArena.dialogue.reactionsSummaryAria')}
                            className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-text)]"
                          >
                            <span className="font-extrabold text-[var(--pr-accent-gold-text)]">
                              {t('playerArena.dialogue.reactionsSummaryPrefix')}{' '}
                              <span className="font-mono-num">
                                {resolvedBatchReactionsCount}/{batchReactions.length}
                              </span>{' '}
                              {t('playerArena.dialogue.reactionsResolvedSuffix')}
                            </span>
                            {batchReactions.map((pr) => {
                              const chip = getReactionChipMeta(pr, lang);
                              return (
                                <span
                                  key={`inline-chip-${pr.id}`}
                                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${chip.className}`}
                                >
                                  {chip.text}
                                </span>
                              );
                            })}
                          </output>
                        ) : (
                          primaryWaitingReaction && (
                            <output className="inline-flex min-h-10 items-center rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-3 text-xs font-semibold text-[var(--pr-accent-gold-text)]">
                              {t('playerArena.dialogue.waitingReaction', {
                                owner:
                                  primaryWaitingReaction.permission.waitingForLabel ||
                                  t('playerArena.shell.defenderFallback'),
                                defender: primaryWaitingReaction.prompt.defenderName,
                              })}
                            </output>
                          )
                        )}
                      </div>

                      {hit &&
                        controlsAttacker &&
                        showHitExceptions &&
                        p.hitChecklist &&
                        p.onChangeHitChecklist && (
                          <div
                            id="fight-inline-hit-exceptions"
                            className="pr-panel-inset space-y-1.5 p-2.5 text-xs text-[var(--pr-text)]"
                          >
                            <label className="flex min-h-6 items-center gap-2">
                              <input
                                type="checkbox"
                                checked={p.hitChecklist.applyDamageAndRecoil}
                                onChange={(e) =>
                                  p.onChangeHitChecklist?.({
                                    applyDamageAndRecoil: e.target.checked,
                                  })
                                }
                                className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                              />
                              <span>
                                {t('playerArena.dialogue.checklist.damageRecoil')}
                              </span>
                            </label>
                            <label className="flex min-h-6 items-center gap-2">
                              <input
                                type="checkbox"
                                checked={p.hitChecklist.applyMoveEffectsAndChance}
                                onChange={(e) =>
                                  p.onChangeHitChecklist?.({
                                    applyMoveEffectsAndChance: e.target.checked,
                                  })
                                }
                                className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                              />
                              <span>
                                {t('playerArena.dialogue.checklist.moveEffects')}
                              </span>
                            </label>
                            <label className="flex min-h-6 items-center gap-2">
                              <input
                                type="checkbox"
                                checked={p.hitChecklist.applyFieldDrainAndPivot}
                                onChange={(e) =>
                                  p.onChangeHitChecklist?.({
                                    applyFieldDrainAndPivot: e.target.checked,
                                  })
                                }
                                className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                              />
                              <span>
                                {t('playerArena.dialogue.checklist.fieldDrainPivot')}
                              </span>
                            </label>
                            <label className="flex min-h-6 items-center gap-2">
                              <input
                                type="checkbox"
                                checked={p.hitChecklist.spendWillPoint}
                                onChange={(e) =>
                                  p.onChangeHitChecklist?.({
                                    spendWillPoint: e.target.checked,
                                  })
                                }
                                className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                              />
                              <span>
                                {t('playerArena.dialogue.checklist.spendWill')}
                              </span>
                            </label>
                            <label className="flex min-h-6 items-center gap-2">
                              <input
                                type="checkbox"
                                checked={p.hitChecklist.applyContactAndBerries}
                                onChange={(e) =>
                                  p.onChangeHitChecklist?.({
                                    applyContactAndBerries: e.target.checked,
                                  })
                                }
                                className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                              />
                              <span>
                                {t('playerArena.dialogue.checklist.contactBerries')}
                              </span>
                            </label>
                          </div>
                        )}

                      {showInlineEndRound && (
                        <button
                          type="button"
                          onClick={p.onEndRound}
                          className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--pr-accent-teal)] px-3 py-2 text-xs font-extrabold text-[var(--pr-on-teal)] shadow-sm transition-opacity hover:opacity-90"
                        >
                          🏁 Chiudi Round → Round {currentRoundNumber + 1}
                        </button>
                      )}

                      {showInlinePassTurn && (
                        <button
                          type="button"
                          onClick={p.onCompleteTurn}
                          className={
                            p.hitResolved || !hit
                              ? 'inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-chip-emerald-bg)] px-3 py-2 text-xs font-extrabold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/20'
                              : 'pr-btn-secondary min-h-10 w-full px-3 py-2 text-xs font-bold'
                          }
                        >
                          {passTurnLabel}
                        </button>
                      )}
                    </section>
                  );
                })()}
              </>
            )}
          </div>
        )}
    </>
  );
}
