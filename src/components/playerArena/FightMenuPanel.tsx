import { AlertTriangle } from 'lucide-react';
import {
  checkOutOfRangeIntangibility,
  getEffectiveMoveType,
  getMoveEffectivenessPreview,
  getZMoveMaxEffects,
  mapMoveToDynamaxMove,
} from '../../engine';
import { getHeldItemWarnings } from '../../engine/heldItems';
import {
  doesMoveBypassSubstitute,
  getEffectiveMoveFlags,
} from '../../engine/moveFormulas';
import {
  COREBOOK_TYPE_COLORS,
  D6SuccessIcon,
  MoveCategoryIcon,
  MoveEffectIcon,
  MoveTargetIcon,
  normalizeMoveTargetId,
  WillShieldIcon,
} from '../icons';
import { TypeBadge } from '../TypeBadge';
import type { PlayerArenaViewProps } from './types';
import {
  CATEGORY_LABEL,
  resolveEffectivePokemonTypes,
  formatEffectivenessMultiplier,
  toSpeciesTypes,
  getMoveMultiTargetBadge,
} from './helpers';
import type { PlayerArenaCtx } from './usePlayerArenaController';

export function FightMenuPanel({
  p,
  ctx,
}: {
  p: PlayerArenaViewProps;
  ctx: PlayerArenaCtx;
}) {
  const {
    panel,
    setPanel,
    setMultiHitSelection,
    setRolledMoveMeta,
    allSpecies,
    controlsAttacker,
    isEnemyDetailsHiddenForRef,
    isAttackerKo,
    selectedMoveMaxHits,
    multiHitKey,
    multiHitCount,
    attackerTransform,
    isAttackerDynamax,
    isAttackerGigamax,
    moves,
    availTransforms,
    selectedMoveWarnings,
    selectedMoveFormulaPills,
    combatantByRefId,
    isMultiBattle,
    activeTargetIds,
    attackerPendingTwoTurn,
    moveRequiresTarget,
    hasValidTarget,
  } = ctx;

  return (
    <>
        {panel === 'fight' && (
          <div className="pr-card space-y-3 p-3">
            {p.isLive && !controlsAttacker ? (
              <p className="text-sm text-[var(--pr-text-muted)]">
                In attesa: non controlli il Pokémon attualmente in azione.
              </p>
            ) : !p.attacker ? (
              <p className="text-sm text-[var(--pr-text-muted)]">
                Scegli un Pokémon in campo con SQUADRA.
              </p>
            ) : moves.length === 0 ? (
              <p className="text-sm text-[var(--pr-text-muted)]">
                Questo Pokémon non conosce nessuna mossa.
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
                    const teraLabel =
                      p.data.typeChart[teraType]?.nameIt ?? teraType;
                    const activeTeraLabel = attackerTransform?.teraType
                      ? (p.data.typeChart[attackerTransform.teraType]?.nameIt ??
                        attackerTransform.teraType)
                      : teraLabel;

                    return (
                      <div
                        aria-label="Trasformazioni disponibili"
                        className="pr-panel-inset flex flex-wrap items-center gap-1.5 border-[var(--pr-accent-violet)]/40 p-2"
                      >
                        {showMega &&
                          (isMegaActive ? (
                            <>
                              <span className="rounded-lg border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-accent-violet)]/16 px-2 py-1 text-[11px] font-extrabold text-[var(--pr-accent-violet)]">
                                Mega Attiva
                              </span>
                              <button
                                type="button"
                                onClick={p.onMaintainMega}
                                className="min-h-8 rounded-lg border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/12 px-2 text-[11px] font-bold text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/22"
                              >
                                Mantieni (−1)
                              </button>
                              <button
                                type="button"
                                onClick={p.onEndTransform}
                                className="pr-btn-secondary min-h-8 px-2 py-1 text-[11px]"
                              >
                                Termina
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={p.onActivateMega}
                              className="min-h-9 rounded-lg border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-accent-violet)]/15 px-2.5 text-xs font-extrabold text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/24"
                            >
                              Megaevolvi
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
                              if (
                                next &&
                                availTransforms.zMove.compatibleZMoveIds
                                  .length > 0 &&
                                !availTransforms.zMove.compatibleZMoveIds.includes(
                                  p.activeMoveId,
                                )
                              ) {
                                p.onSelectMove(
                                  availTransforms.zMove.compatibleZMoveIds[0],
                                );
                              }
                            }}
                            className={`min-h-9 rounded-lg border-2 px-2.5 text-xs font-extrabold transition-colors ${
                              p.useZMoveNext
                                ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/22 text-[var(--pr-text)] ring-2 ring-[var(--pr-accent-gold)]/45'
                                : 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/12 text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/20'
                            }`}
                          >
                            Mossa Z{' '}
                            {p.useZMoveNext
                              ? 'ATTIVA'
                              : `(+3d • max ${getZMoveMaxEffects(p.attacker.rank)} eff.)`}
                          </button>
                        )}

                        {showDyna &&
                          (isAttackerDynamax ? (
                            <span className="rounded-lg border border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/16 px-2.5 py-1 text-[11px] font-extrabold text-[var(--pr-accent-crimson)]">
                              {isAttackerGigamax ? 'GIGAMAX' : 'DYNAMAX'}
                              {attackerTransform?.roundsRemaining
                                ? ` • ${attackerTransform.roundsRemaining}R`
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
                              className="min-h-9 rounded-lg border border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/14 px-2.5 text-xs font-extrabold text-[var(--pr-accent-crimson)] hover:bg-[var(--pr-accent-crimson)]/22"
                            >
                              {availTransforms.dynamax.isGigamax
                                ? 'Gigamax (3R)'
                                : 'Dynamax (3R)'}
                            </button>
                          ))}

                        {showTera &&
                          (isTeraActive ? (
                            <span className="rounded-lg border border-[var(--pr-accent-sky)]/60 bg-[var(--pr-accent-sky)]/16 px-2.5 py-1 text-[11px] font-extrabold text-[var(--pr-accent-sky)]">
                              Tera {activeTeraLabel}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => p.onActivateTera(teraType)}
                              className="min-h-9 rounded-lg border border-[var(--pr-accent-sky)]/60 bg-[var(--pr-accent-sky)]/14 px-2.5 text-xs font-extrabold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/22"
                            >
                              Teracristal ({teraLabel})
                            </button>
                          ))}

                        {showMorpho && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/14 px-2 py-1 text-[11px] font-bold text-[var(--pr-accent-emerald)]">
                              Morfosintonia Lv.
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
                                  Rimuovi Stato
                                </button>
                              )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                <ul className="grid max-h-80 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {moves.map((id) => {
                    const mv = p.data.movesMap[id];
                    if (!mv) return null;
                    const effectiveMoveType = getEffectiveMoveType(
                      mv,
                      p.activeWeather,
                    );
                    const color =
                      COREBOOK_TYPE_COLORS[effectiveMoveType] ??
                      p.data.typeChart[effectiveMoveType]?.color ??
                      '#7D8591';
                    const targetIconId = normalizeMoveTargetId(mv.target);
                    const hasStatUp = Boolean(
                      mv.statChanges?.some((sc) => sc.delta > 0),
                    );
                    const hasStatDown = Boolean(
                      mv.statChanges?.some((sc) => sc.delta < 0),
                    );
                    const chanceDiceCount = mv.chanceEffects?.reduce(
                      (max, ce) => Math.max(max, ce.dice ?? 0),
                      0,
                    ) ?? 0;
                    const hasChance = chanceDiceCount > 0;
                    const isRangedMove =
                      mv.category === 'Special' || Boolean(mv.isRanged);
                    const selected = id === p.activeMoveId;

                    const dynaMap = isAttackerDynamax
                      ? mapMoveToDynamaxMove(mv, isAttackerGigamax)
                      : null;
                    const moveTitle = dynaMap ? dynaMap.dynamaxNameIt : mv.nameIt;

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
                    const effDefenderTypes =
                      p.defender && p.defenderSpecies
                        ? resolveEffectivePokemonTypes(
                            p.defender,
                            p.defenderSpecies,
                            allSpecies,
                            p.data.speciesMap,
                            p.battlefield.defenderTransform,
                          )
                        : undefined;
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
                    const isAssaultVestBlocked =
                      mv.category === 'Support' &&
                      moveWarnings.some((w) => w.includes('Corpetto Assalto'));
                    const oorCheck =
                      p.defender?.outOfRange && mv.category !== 'Support'
                        ? checkOutOfRangeIntangibility(p.defender, mv, {
                            attacker: p.attacker ?? undefined,
                            attackerAbilityId:
                              p.attacker?.volatileAbilityId ??
                              p.attacker?.abilityId,
                          })
                        : null;

                    return (
                      <li key={id}>
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            if (p.useZMoveNext && !isZCompatible) {
                              p.onToggleZMove(false);
                            }
                            p.onSelectMove(id);
                          }}
                          style={{
                            borderColor: isZCompatible
                              ? 'var(--pr-pokedex-gold)'
                              : selected
                                ? 'var(--pr-pokedex-red)'
                                : `color-mix(in oklab, ${color} 60%, var(--pr-border-strong))`,
                            backgroundColor: selected
                              ? `color-mix(in oklab, ${color} 20%, var(--pr-surface))`
                              : `color-mix(in oklab, ${color} 10%, var(--pr-surface))`,
                          }}
                          className={`flex min-h-[5.5rem] w-full flex-col overflow-hidden rounded-xl border-2 text-left transition-all ${
                            isZCompatible
                              ? 'ring-2 ring-[var(--pr-pokedex-gold)]/55'
                              : selected
                                ? 'shadow-md ring-2 ring-[var(--pr-pokedex-red)]/30'
                                : 'hover:shadow-sm'
                          } ${isZDimmed ? 'opacity-50' : ''}`}
                        >
                          {/* Corebook Charcoal Header Strip */}
                          <div className="flex w-full items-center justify-between gap-2 bg-[#3C3C3B] px-2.5 py-1.5 text-white">
                            <span className="font-display inline-flex min-w-0 items-center gap-1.5 truncate text-[13px] font-bold tracking-tight text-white">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/40"
                                style={{ backgroundColor: color }}
                                aria-hidden="true"
                              />
                              <span className="truncate">{moveTitle}</span>
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {mv.costsWillPoint && (
                                <span
                                  title="Costa 1 Punto Volontà"
                                  className="inline-flex items-center gap-0.5 rounded bg-[#844294] px-1 py-0.5 font-mono-num text-[9px] font-extrabold text-white"
                                >
                                  <WillShieldIcon size={9} className="shrink-0" />
                                  −1
                                </span>
                              )}
                              {isZCompatible && (
                                <span className="rounded bg-[#D99B26] px-1 py-0.5 text-[9px] font-black text-[#1C1C1B]">
                                  Z
                                </span>
                              )}
                              <span className="font-mono-num text-[10px] font-extrabold tracking-wide text-[#F1F1F3]">
                                {dynaMap
                                  ? dynaMap.isBarrier
                                    ? 'BAR'
                                    : `POT ${mv.power}+2`
                                  : mv.category === 'Support'
                                    ? 'POT −'
                                    : `POT ${mv.power}`}
                              </span>
                              <MoveCategoryIcon
                                category={mv.category}
                                size={15}
                                className="shrink-0 rounded-[2px] border border-white/25"
                                title={CATEGORY_LABEL[mv.category] ?? mv.category}
                              />
                            </div>
                          </div>

                          {/* Move Card Body with real Corebook Target & Effect Icons */}
                          <div className="flex w-full flex-1 items-start justify-between gap-2 px-2.5 py-2">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <TypeBadge
                                  type={effectiveMoveType}
                                  typeChart={p.data.typeChart}
                                  size="xs"
                                />
                                <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--pr-text-muted)]">
                                  {CATEGORY_LABEL[mv.category] ?? mv.category}
                                </span>
                                {mv.neverMiss ? (
                                  <span className="rounded bg-[#D99B26]/20 px-1 py-0.5 text-[10px] font-bold text-[var(--pr-text)]">
                                    Infallibile
                                  </span>
                                ) : mv.lowAccuracy ? (
                                  <span className="font-mono-num rounded bg-[#B82525]/15 px-1 py-0.5 text-[10px] font-bold text-[var(--pr-pokedex-red)]">
                                    Prec −{mv.lowAccuracy}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1">
                              <div className="flex items-center gap-1">
                                <MoveTargetIcon target={targetIconId} size={22} title={`Bersaglio: ${mv.target ?? 'Singolo'}`} />
                                {mv.neverMiss && (
                                  <MoveEffectIcon effect="neverMiss" size={22} title="Inevitabile" />
                                )}
                              </div>
                              <div className="flex items-center gap-1">
                                {isRangedMove && (
                                  <MoveEffectIcon effect="ranged" size={20} title="A Distanza" />
                                )}
                                {hasChance && (
                                  <MoveEffectIcon effect="chance" size={20} title={`Dadi Opportunità: ${chanceDiceCount}`} />
                                )}
                                {hasStatUp && (
                                  <MoveEffectIcon effect="statUp" size={20} title="Aumenta Statistica" />
                                )}
                                {hasStatDown && (
                                  <MoveEffectIcon effect="statDown" size={20} title="Riduce Statistica" />
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex w-full flex-wrap items-center gap-1 px-2.5 pb-2 pt-0">
                            {eff && eff.tag === 'super' && (
                              <span className="rounded border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald)]">
                                {eff.multiplier >= 4
                                  ? 'Superefficace ×4'
                                  : 'Superefficace ×2'}
                              </span>
                            )}
                            {eff && eff.tag === 'not_very' && (
                              <span className="rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                                {eff.multiplier <= 0.25
                                  ? 'Non molto efficace ¼'
                                  : 'Non molto efficace ½'}
                              </span>
                            )}
                            {eff && eff.tag === 'immune' && (
                              <span
                                title={eff.labelIt}
                                className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text-muted)]"
                              >
                                {eff.labelIt.startsWith('Immune (')
                                  ? `${eff.labelIt} ×0`
                                  : 'Inefficace ×0'}
                              </span>
                            )}
                            {oorCheck && !oorCheck.canHit && (
                              <span className="rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                                🕳️ Fuori Tiro
                              </span>
                            )}
                            {oorCheck && oorCheck.canHit && (
                              <span className="rounded border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald)]">
                                ✅ Colpisce Fuori Tiro
                              </span>
                            )}
                            {isChoiceOther && (
                              <span
                                title={moveWarnings.join(' ')}
                                className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/14 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]"
                              >
                                Strumento Scelta
                              </span>
                            )}
                            {isAssaultVestBlocked && (
                              <span
                                title={moveWarnings.join(' ')}
                                className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/14 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]"
                              >
                                Corpetto Assalto
                              </span>
                            )}
                            {(() => {
                              const mtBadge = getMoveMultiTargetBadge(mv);
                              if (!mtBadge) return null;
                              if (
                                !isMultiBattle &&
                                mv.target !== 'allFoes' &&
                                mv.target !== 'area' &&
                                mv.target !== 'ally' &&
                                mv.target !== 'allies'
                              ) {
                                return null;
                              }
                              return (
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${mtBadge.className}`}
                                >
                                  {mtBadge.label}
                                </span>
                              );
                            })()}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {selectedMoveWarnings.length > 0 && (
                  <div className="flex items-start gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-2.5 py-2 text-[11px] text-[var(--pr-text)]">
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
                    return selectedOorCheck.canHit ? (
                      <div
                        role="status"
                        className="rounded-xl border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/14 px-3 py-2 text-xs font-bold text-[var(--pr-accent-emerald)]"
                      >
                        ✅ Colpisce anche Fuori Tiro! ({p.defender.nickname} —{' '}
                        {p.defender.outOfRange.moveNameIt})
                      </div>
                    ) : (
                      <div
                        role="status"
                        className="rounded-xl border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/14 px-3 py-2 text-xs font-bold text-[var(--pr-accent-gold)]"
                      >
                        🕳️ {p.defender.nickname} è Fuori Tiro (
                        {p.defender.outOfRange.moveNameIt}): andrà a vuoto
                      </div>
                    );
                  })()}

                {p.selectedMove && selectedMoveMaxHits > 1 && (
                  <div className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                    <span className="font-semibold text-[var(--pr-text-muted)]">
                      Ripetizioni Multi-Colpo:
                    </span>
                    <div
                      role="group"
                      aria-label="Numero di colpi multi-colpo"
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
                              ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-white'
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
                    aria-label="Avviso rischio disobbedienza"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/14 px-3 py-2 text-xs text-[var(--pr-text)]"
                  >
                    <span className="font-bold text-[var(--pr-accent-gold)]">
                      ⚠️ Rischio Disobbedienza (
                      {p.disobedienceInfo.reasonIt ?? 'Rango o Lealtà'})
                    </span>
                    {p.onRollDisobedienceCheck && (
                      <button
                        type="button"
                        onClick={p.onRollDisobedienceCheck}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/20 px-3 text-xs font-extrabold text-[var(--pr-text)] hover:bg-[var(--pr-accent-gold)]/30"
                      >
                        <D6SuccessIcon size={14} className="shrink-0" />
                        Tira Obbedienza
                      </button>
                    )}
                  </div>
                )}

                {p.selectedMove &&
                  (() => {
                    const effectiveSelectedType = getEffectiveMoveType(
                      p.selectedMove,
                      p.activeWeather,
                    );
                    const showDynamicType =
                      effectiveSelectedType !== p.selectedMove.type;
                    if (!showDynamicType && selectedMoveFormulaPills.length === 0) {
                      return null;
                    }
                    return (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {showDynamicType && (
                          <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1 text-[11px] font-bold text-[var(--pr-text)]">
                            Tipo effettivo:
                            <TypeBadge
                              type={effectiveSelectedType}
                              typeChart={p.data.typeChart}
                              size="sm"
                            />
                          </span>
                        )}
                        {selectedMoveFormulaPills.map((pill) => (
                          <span
                            key={`${pill.kind}-${pill.text}`}
                            className="rounded-md border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/12 px-2.5 py-1 text-[11px] font-medium text-[var(--pr-accent-violet)]"
                          >
                            {pill.kind === 'formula'
                              ? '📐 Formula Speciale: '
                              : '⚡ Bonus Dinamico: '}
                            {pill.text}
                          </span>
                        ))}
                      </div>
                    );
                  })()}

                {p.selectedMove &&
                  (isMultiBattle ||
                    activeTargetIds.length >= 2 ||
                    Boolean(p.moveTargetResolution?.redirection?.redirected)) && (
                    <div
                      aria-label="Bersagli attivi"
                      className="pr-panel-inset space-y-1.5 p-2.5 text-[11px]"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                          🎯 Bersagli (
                          <span className="font-mono-num">
                            {activeTargetIds.length}
                          </span>
                          ):
                        </span>
                        {activeTargetIds.length === 0 && (
                          <span className="font-semibold text-[var(--pr-accent-gold)]">
                            Nessun bersaglio selezionato — tocca una card sul
                            campo.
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
                                  },
                                )
                              : null;
                          return (
                            <button
                              key={`target-chip-${tId}`}
                              type="button"
                              onClick={() => p.onToggleTargetRef?.(tId)}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/14 px-2 py-0.5 font-bold text-[var(--pr-accent-crimson)] hover:bg-[var(--pr-accent-crimson)]/22"
                              title="Tocca per deselezionare"
                            >
                              <span>{tMon?.nickname ?? tId}</span>
                              {eff && (
                                <span
                                  className={`font-mono-num rounded px-1 text-[9px] font-black ${
                                    eff.tag === 'super'
                                      ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                                      : eff.tag === 'not_very'
                                        ? 'border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]'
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
                        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/14 px-2 py-1 font-bold text-[var(--pr-accent-gold)]">
                          <span>
                            🔀 Rediretto su{' '}
                            {combatantByRefId.get(
                              p.moveTargetResolution.redirection.effectiveTargetId,
                            )?.nickname ??
                              p.moveTargetResolution.redirection.effectiveTargetId}
                            :{' '}
                            {p.moveTargetResolution.redirection.sourceLabel ??
                              p.moveTargetResolution.redirection.reason}
                          </span>
                          {p.moveTargetResolution.redirection
                            .absorbsMoveForSpecialBoost && (
                            <span className="rounded border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-accent-teal)]/16 px-1.5 py-0.5 text-[10px] font-black text-[var(--pr-accent-teal)]">
                              ✨ Assorbe: 0 danni, +1 Spe
                            </span>
                          )}
                        </div>
                      )}

                      {(p.moveTargetResolution?.immuneAllyIds.length ?? 0) > 0 && (
                        <p className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/14 px-2 py-0.5 font-semibold text-[var(--pr-accent-violet)]">
                          🧠 Telepatia: alleati protetti
                        </p>
                      )}

                      {p.moveTargetResolution?.exceedsRankLimit && (
                        <p className="rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-2 py-0.5 font-semibold text-[var(--pr-accent-gold)]">
                          ⚠️{' '}
                          {p.moveTargetResolution.softWarning ??
                            'Limite bersagli per rango superato (avviso morbido).'}
                        </p>
                      )}
                    </div>
                  )}

                {p.selectedMove &&
                  (() => {
                    const selectedDisplayName = isAttackerDynamax
                      ? mapMoveToDynamaxMove(p.selectedMove, isAttackerGigamax)
                          .dynamaxNameIt
                      : p.selectedMove.nameIt;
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
                      ? 'Il Pokémon è KO'
                      : blockedByPendingTwoTurn
                        ? `Carica attiva: rilascia o annulla ${attackerPendingTwoTurn!.moveNameIt}`
                        : selectedNeedsTarget && !hasValidTarget
                          ? 'Seleziona un bersaglio valido'
                          : undefined;
                    return (
                      <div className="space-y-1.5">
                        {defenderSubHp > 0 && (
                          <div className="flex items-center justify-end">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                                bypassesSubstitute
                                  ? 'border-[var(--pr-accent-teal)]/50 bg-[var(--pr-accent-teal)]/14 text-[var(--pr-accent-teal)]'
                                  : 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/14 text-[var(--pr-accent-sky)]'
                              }`}
                            >
                              {bypassesSubstitute
                                ? '🔊 Bypassa Sostituto'
                                : hideDefenderSubHp
                                  ? '🪆 Colpisce Sostituto'
                                  : `🪆 Colpisce Sostituto (${defenderSubHp} PS)`}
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
                            setPanel(null);
                          }}
                          className={`font-display inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 ${
                            isSelectedZActive
                              ? 'border-2 border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/22 text-[var(--pr-text)]'
                              : 'bg-[var(--pr-accent-crimson)] text-white'
                          }`}
                        >
                          <D6SuccessIcon size={16} className="shrink-0" />
                          {useMulti
                            ? `Usa ${selectedDisplayName} (×${multiHitCount} colpi)`
                            : isSelectedZActive
                              ? `Usa Mossa Z: ${selectedDisplayName}!`
                              : `Usa ${selectedDisplayName}`}
                        </button>
                      </div>
                    );
                  })()}
              </>
            )}
          </div>
        )}
    </>
  );
}
