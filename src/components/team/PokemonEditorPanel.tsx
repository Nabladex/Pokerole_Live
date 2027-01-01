import { useMemo } from 'react';
import { makeCombatantRef } from '../../services/roomHelpers';
import { AlertTriangle, Archive, RotateCcw, Sparkles, Swords, Trash2, X } from 'lucide-react';
import { POKEROLE_NATURES_IT, getInventoryCount, getRetrainTpCost } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  getEnDataOverlay,
  getLocalizedAbilityName,
  getLocalizedItemName,
  getLocalizedMoveName,
  getLocalizedNatureLabel,
  getLocalizedRankLabel,
  getLocalizedSpeciesName,
  useI18n,
} from '../../i18n';
import { RankIcon } from '../icons';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import { StatusMessage } from '../ui/StatusMessage';
import { normalizeEvolutionItemKey } from './helpers';
import type { TeamTabCtx } from './useTeamTabController';
import { EditorIdentitySection } from './EditorIdentitySection';
import { EditorMovesSection } from './EditorMovesSection';
import { EditorProgressionSection } from './EditorProgressionSection';
import { EditorStatsSection } from './EditorStatsSection';

interface PokemonEditorPanelProps {
  ctx: TeamTabCtx;
  data: GameData;
}

export function PokemonEditorPanel({ ctx, data }: PokemonEditorPanelProps) {
  const { lang, dataOverlayVersion, t } = useI18n();
  const enOverlay = useMemo(() => {
    void dataOverlayVersion;
    return getEnDataOverlay();
  }, [dataOverlayVersion]);
  const {
    derived,
    effectiveMasterRankCeilingOverride,
    effectiveSubTab,
    evolveBusy,
    handleDeleteSelectedPokemon,
    handleDepositToBox,
    handleOneClickStoneEvolve,
    handleOpenEvolveModal,
    handleOpenMovesModal,
    handleRankUp,
    handleRetrain,
    isDeleteArmed,
    isDisobedient,
    isArenaIdleForLivePlayer,
    isEditMode,
    isLive,
    isMasterControl,
    isSelectedInArena,
    nextRankConfig,
    normalizedTrainer,
    pcBoxBusy,
    progressionNotice,
    rankUpBanner,
    rankUpBusy = false,
    roomPlayerId,
    selectedEvolutionReadiness,
    selectedPokemon,
    selectedSpecies,
    sendPokemonToArenaAsAttacker,
    setActiveTab,
    setMasterRankCeilingOverride,
    setProgressionNotice,
    setRankUpBanner,
    setRoomAttacker,
    setSpendTpOnRankUp,
    spendTpOnRankUp,
    spending,
    team,
    trainer,
    uiRole,
    updatePokemon,
    wouldExceedTrainerRank,
  } = ctx;

  const trainerRankLabel = getLocalizedRankLabel(trainer.rank ?? 'starter', lang);
  const retrainTpCost = selectedPokemon
    ? getRetrainTpCost(selectedPokemon.rank)
    : 0;

  return (
    <>
      {/* Detailed Sheet */}
      {effectiveSubTab === 'squadra' &&
        (uiRole !== 'player' || isEditMode) &&
        selectedPokemon &&
        selectedSpecies &&
        derived &&
        spending && (
        <section
          aria-label={t('team.editor.sectionAria', {
            name: selectedPokemon.nickname,
          })}
          className="pr-pokedex-chassis overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex items-center gap-2" aria-hidden="true">
              <span className="h-5 w-5 rounded-full border-2 border-white bg-[#38B6C9] shadow-inner" />
              <span className="h-2.5 w-2.5 rounded-full border border-black/25 bg-[#FF5A5A]" />
              <span className="h-2.5 w-2.5 rounded-full border border-black/25 bg-[#FFDD00]" />
              <span className="h-2.5 w-2.5 rounded-full border border-black/25 bg-[#4ADE80]" />
            </div>
            <span className="font-display text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#F9EAC7]">
              {t('team.editor.chassisTitle', {
                name: selectedPokemon.nickname,
              })}
            </span>
          </div>
          <div className="m-1.5 mt-0 space-y-5 rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-4 text-[var(--pr-text)] sm:m-2 sm:mt-0 sm:p-5">
          {rankUpBanner && (
            <div
              role="status"
              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] p-4 text-sm text-[var(--pr-text)]"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-semibold text-[var(--pr-accent-emerald-text)]">
                  <RankIcon rank={rankUpBanner.newRank} size={18} />
                  <span>
                    {t('team.editor.rankUpTitle', {
                      previous: getLocalizedRankLabel(
                        rankUpBanner.previousRank ?? 'starter',
                        lang,
                      ),
                      next: getLocalizedRankLabel(
                        rankUpBanner.newRank ?? 'starter',
                        lang,
                      ),
                    })}
                  </span>
                </div>
                <p className="text-xs text-[var(--pr-text-muted)]">
                  {t('team.editor.rankUpUnlocked', {
                    attr: rankUpBanner.gainedAttributePoints,
                    social: rankUpBanner.gainedSocialPoints,
                    skill: rankUpBanner.gainedSkillPoints,
                    limit: rankUpBanner.newSkillLimit,
                  })}
                  {rankUpBanner.newlyUnlockedMoveIds.length > 0 &&
                    ` ${t('team.editor.rankUpNewMoves', {
                      moves: rankUpBanner.newlyUnlockedMoveIds
                        .map((id) =>
                          data.movesMap[id]
                            ? getLocalizedMoveName(
                                data.movesMap[id],
                                lang,
                                enOverlay,
                              )
                            : id,
                        )
                        .join(', '),
                    })}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {rankUpBanner.newlyUnlockedMoveIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleOpenMovesModal}
                    className="rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25"
                  >
                    {t('team.editor.chooseNewMoves')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRankUpBanner(null)}
                  aria-label={t('team.editor.closeRankUpNoticeAria')}
                  className="pr-btn-compact rounded-md p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-accent-emerald)]/15"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Header Bar */}
          <div className="flex flex-col justify-between gap-4 border-b border-[var(--pr-border)] pb-5 lg:flex-row lg:items-center">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <PokemonSprite
                species={selectedSpecies}
                typeChart={data.typeChart}
                size="xl"
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-end">
                <div>
                  <label
                    htmlFor="pkmn-nickname"
                    className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                  >
                    {t('team.editor.nicknameLabel', {
                      species: getLocalizedSpeciesName(
                        selectedSpecies,
                        lang,
                        enOverlay,
                      ),
                      dex: String(selectedSpecies.dexNumber).padStart(3, '0'),
                    })}
                  </label>
                  <input
                    id="pkmn-nickname"
                    type="text"
                    value={selectedPokemon.nickname}
                    onChange={(e) =>
                      updatePokemon(selectedPokemon.instanceId, {
                        nickname: e.target.value,
                      })
                    }
                    className="pr-input font-display py-1.5 text-lg font-bold sm:w-52"
                  />
                </div>

              <div>
                <label
                  htmlFor="pkmn-ability"
                  className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                >
                  {t('team.editor.abilityLabel')}
                </label>
                <select
                  id="pkmn-ability"
                  value={selectedPokemon.abilityId}
                  onChange={(e) =>
                    updatePokemon(selectedPokemon.instanceId, {
                      abilityId: e.target.value,
                    })
                  }
                  className="pr-input"
                >
                  {selectedSpecies.abilities.map((abId) => (
                    <option key={abId} value={abId}>
                      {data.abilitiesMap[abId]
                        ? getLocalizedAbilityName(
                            data.abilitiesMap[abId],
                            lang,
                            enOverlay,
                          )
                        : abId}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pkmn-nature"
                  className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                >
                  {t('team.editor.natureLabel')}
                </label>
                <select
                  id="pkmn-nature"
                  value={selectedPokemon.nature}
                  onChange={(e) =>
                    updatePokemon(selectedPokemon.instanceId, {
                      nature: e.target.value,
                    })
                  }
                  className="pr-input"
                >
                  {POKEROLE_NATURES_IT.map((n) => (
                    <option key={n} value={n}>
                      {getLocalizedNatureLabel(n, lang)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-end pb-1">
                {selectedSpecies.types.map((typeKey) => (
                  <TypeBadge
                    key={typeKey}
                    type={typeKey}
                    typeChart={data.typeChart}
                  />
                ))}
                <RankBadge rank={selectedPokemon.rank} showTier />
                {selectedPokemon.canGigamax && (
                  <span
                    title={t('team.editor.gigamaxTitle')}
                    className="inline-flex items-center rounded-md border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-2 py-0.5 text-xs font-extrabold tracking-wider text-[var(--pr-accent-crimson-text)]"
                  >
                    {t('team.editor.gigamaxBadge')}
                  </span>
                )}
                {selectedEvolutionReadiness?.isReady && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-2 py-0.5 text-xs font-bold text-[var(--pr-accent-violet-text)]">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    {t('team.editor.readyToEvolve')}
                  </span>
                )}
              </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {nextRankConfig && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex min-h-6 cursor-pointer items-center gap-1.5 text-xs text-[var(--pr-text-muted)]">
                    <input
                      type="checkbox"
                      checked={spendTpOnRankUp}
                      onChange={(e) => setSpendTpOnRankUp(e.target.checked)}
                      className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                    />
                    <span>
                      {t('team.editor.spendTp', {
                        cost: nextRankConfig.rankUpTpCost,
                      })}
                    </span>
                  </label>
                  {wouldExceedTrainerRank && (
                    <span
                      title={t('team.editor.exceedsTrainerRankTitle', {
                        rank: trainerRankLabel,
                      })}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-gold-text)]"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {t('team.editor.exceedsTrainerRankBadge', {
                          rank: trainerRankLabel,
                        })}
                      </span>
                    </span>
                  )}
                  {wouldExceedTrainerRank && isMasterControl && (
                    <label className="inline-flex min-h-6 cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-[var(--pr-accent-gold)]">
                      <input
                        type="checkbox"
                        checked={effectiveMasterRankCeilingOverride}
                        onChange={(e) =>
                          setMasterRankCeilingOverride(e.target.checked)
                        }
                        className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                      />
                      <span>{t('team.editor.masterOverride')}</span>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={handleRankUp}
                    disabled={
                      rankUpBusy ||
                      (spendTpOnRankUp &&
                        selectedPokemon.trainingPoints < nextRankConfig.rankUpTpCost) ||
                      (wouldExceedTrainerRank && !effectiveMasterRankCeilingOverride)
                    }
                    title={
                      wouldExceedTrainerRank && !effectiveMasterRankCeilingOverride
                        ? t('team.editor.rankUpBlockedTitle', {
                            rank: trainerRankLabel,
                          })
                        : undefined
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-3.5 py-2 text-xs font-bold text-[var(--pr-on-gold)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <RankIcon rank={nextRankConfig.id} size={15} />
                    <span>
                      {t('team.editor.rankUpButton', {
                        rank: getLocalizedRankLabel(nextRankConfig.id, lang),
                      })}
                    </span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleOpenEvolveModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-3 py-2 text-xs font-semibold text-[var(--pr-accent-violet-text)] transition-colors hover:bg-[var(--pr-accent-violet)]/25"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('team.editor.evolveButton')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleRetrain(true)}
                disabled={selectedPokemon.trainingPoints < retrainTpCost}
                title={t('team.editor.retrainTitle', { cost: retrainTpCost })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-3 py-2 text-xs font-semibold text-[var(--pr-accent-sky-text)] transition-colors hover:bg-[var(--pr-accent-sky)]/22 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {t('team.editor.retrainButton', { cost: retrainTpCost })}
                </span>
              </button>

              <button
                type="button"
                disabled={isArenaIdleForLivePlayer}
                title={
                  isArenaIdleForLivePlayer
                    ? t('team.editor.waitMasterBattleTitle')
                    : undefined
                }
                onClick={() => {
                  if (isLive) {
                    void setRoomAttacker(
                      makeCombatantRef(roomPlayerId, selectedPokemon.instanceId),
                    );
                    setActiveTab('arena');
                  } else {
                    sendPokemonToArenaAsAttacker(selectedPokemon.instanceId);
                  }
                }}
                className="pr-btn-secondary px-3.5 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Swords className="h-4 w-4 text-[var(--pr-accent-crimson-text)]" aria-hidden="true" />
                <span>{t('team.editor.sendToArena')}</span>
              </button>

              <div className="flex flex-col items-start gap-0.5">
                <button
                  type="button"
                  disabled={team.length <= 1 || isSelectedInArena || pcBoxBusy}
                  title={
                    isSelectedInArena
                      ? t('team.editor.inArenaField')
                      : team.length <= 1
                        ? t('team.editor.keepOneInTeamTitle')
                        : t('team.editor.depositBoxTitle')
                  }
                  onClick={() =>
                    void handleDepositToBox(
                      selectedPokemon.instanceId,
                      selectedPokemon.nickname,
                    )
                  }
                  className="pr-btn-secondary px-2.5 py-2 text-xs"
                >
                  <Archive className="h-3.5 w-3.5 text-[var(--pr-text-muted)]" aria-hidden="true" />
                  <span>{t('team.editor.depositBoxButton')}</span>
                </button>
                {isSelectedInArena && (
                  <span className="text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                    {t('team.editor.inArenaField')}
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={isSelectedInArena}
                onClick={handleDeleteSelectedPokemon}
                title={
                  isSelectedInArena
                    ? t('team.editor.removeBlockedInArenaTitle')
                    : isDeleteArmed
                      ? t('team.editor.removeConfirmTitle')
                      : t('team.editor.removePokemonTitle', {
                          name: selectedPokemon.nickname,
                        })
                }
                aria-label={
                  isDeleteArmed
                    ? t('team.editor.removePokemonConfirmAria', {
                        name: selectedPokemon.nickname,
                      })
                    : t('team.editor.removePokemonTitle', {
                        name: selectedPokemon.nickname,
                      })
                }
                className={
                  isDeleteArmed
                    ? 'inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] px-2.5 py-2 text-xs font-bold text-[var(--pr-on-crimson)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40'
                    : 'pr-btn-secondary px-2.5 py-2 text-xs text-[var(--pr-text-muted)] hover:border-[var(--pr-accent-crimson)]/60 hover:text-[var(--pr-accent-crimson-text)] disabled:cursor-not-allowed disabled:opacity-40'
                }
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {isDeleteArmed && <span>{t('team.editor.confirmShort')}</span>}
              </button>
            </div>
          </div>

          {selectedEvolutionReadiness?.isReady && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 font-bold text-[var(--pr-accent-violet-text)]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('team.editor.readyToEvolve')}</span>
                </div>
                <p className="text-[var(--pr-text-muted)]">
                  {(() => {
                    if (lang === 'it') {
                      return selectedEvolutionReadiness.summaryIt;
                    }
                    const pokemonName = selectedPokemon.nickname;
                    const readyOptions =
                      selectedEvolutionReadiness.readyOptions ?? [];
                    const readyTargets = readyOptions
                      .map((opt) =>
                        getLocalizedSpeciesName(
                          opt.targetSpecies,
                          lang,
                          enOverlay,
                        ),
                      )
                      .join(', ');
                    const stoneId =
                      selectedEvolutionReadiness.requiredStoneItemId ??
                      readyOptions.find((opt) => opt.requiredStoneItemId)
                        ?.requiredStoneItemId ??
                      null;
                    const triggerKind = selectedEvolutionReadiness.triggerKind;

                    if (triggerKind === 'stone' || (!triggerKind && stoneId)) {
                      if (readyOptions.length > 1 && readyTargets) {
                        return t('team.editor.evoSummaryReadyTargets', {
                          pokemon: pokemonName,
                          targets: readyTargets,
                        });
                      }
                      if (stoneId) {
                        const stoneName = data.itemsMap[stoneId]
                          ? getLocalizedItemName(
                              data.itemsMap[stoneId],
                              lang,
                              enOverlay,
                            )
                          : stoneId;
                        return t('team.editor.evoSummaryStone', {
                          pokemon: pokemonName,
                          stone: stoneName,
                        });
                      }
                      return readyTargets
                        ? t('team.editor.evoSummaryReadyTargets', {
                            pokemon: pokemonName,
                            targets: readyTargets,
                          })
                        : t('team.editor.evoSummaryGeneric', {
                            pokemon: pokemonName,
                          });
                    }

                    if (triggerKind === 'happiness') {
                      if (readyOptions.length > 1 && readyTargets) {
                        return t('team.editor.evoSummaryReadyTargets', {
                          pokemon: pokemonName,
                          targets: readyTargets,
                        });
                      }
                      if (
                        selectedEvolutionReadiness.requiredHappiness !== null &&
                        selectedEvolutionReadiness.requiredHappiness !==
                          undefined
                      ) {
                        return t('team.editor.evoSummaryHappiness', {
                          pokemon: pokemonName,
                          current: selectedPokemon.happiness,
                          required:
                            selectedEvolutionReadiness.requiredHappiness,
                        });
                      }
                      return t('team.editor.evoSummaryGeneric', {
                        pokemon: pokemonName,
                      });
                    }

                    if (triggerKind === 'loyalty') {
                      if (
                        selectedEvolutionReadiness.requiredLoyalty !== null &&
                        selectedEvolutionReadiness.requiredLoyalty !== undefined
                      ) {
                        return t('team.editor.evoSummaryLoyalty', {
                          pokemon: pokemonName,
                          current: selectedPokemon.loyalty,
                          required: selectedEvolutionReadiness.requiredLoyalty,
                        });
                      }
                      return t('team.editor.evoSummaryGeneric', {
                        pokemon: pokemonName,
                      });
                    }

                    if (triggerKind === 'rank-or-tp') {
                      const reqTp = selectedEvolutionReadiness.requiredTp ?? 0;
                      if (reqTp > 0 && selectedPokemon.trainingPoints >= reqTp) {
                        return t('team.editor.evoSummaryTp', {
                          pokemon: pokemonName,
                          current: selectedPokemon.trainingPoints,
                          required: reqTp,
                        });
                      }
                      if (selectedEvolutionReadiness.requiredRank) {
                        return t('team.editor.evoSummaryRank', {
                          pokemon: pokemonName,
                          currentRank: getLocalizedRankLabel(
                            selectedPokemon.rank,
                            lang,
                          ),
                          requiredRank: getLocalizedRankLabel(
                            selectedEvolutionReadiness.requiredRank,
                            lang,
                          ),
                        });
                      }
                      if (reqTp > 0) {
                        return t('team.editor.evoSummaryTpOverride', {
                          pokemon: pokemonName,
                          current: selectedPokemon.trainingPoints,
                          required: reqTp,
                        });
                      }
                      return t('team.editor.evoSummaryGeneric', {
                        pokemon: pokemonName,
                      });
                    }

                    if (triggerKind === 'trade') {
                      return t('team.editor.evoSummaryTrade', {
                        pokemon: pokemonName,
                      });
                    }

                    if (triggerKind === 'special') {
                      const isBeauty =
                        selectedSpecies.id.toLowerCase() === 'feebas' ||
                        readyOptions.some(
                          (opt) => opt.targetSpecies.id === 'milotic',
                        );
                      if (isBeauty) {
                        const currentBeauty = Number.isFinite(
                          selectedPokemon.socialAttributes?.beauty,
                        )
                          ? selectedPokemon.socialAttributes.beauty
                          : 1;
                        return t('team.editor.evoSummaryBeauty', {
                          pokemon: pokemonName,
                          current: currentBeauty,
                        });
                      }
                      return readyTargets
                        ? t('team.editor.evoSummaryReadyTargets', {
                            pokemon: pokemonName,
                            targets: readyTargets,
                          })
                        : t('team.editor.evoSummaryGeneric', {
                            pokemon: pokemonName,
                          });
                    }

                    return readyTargets
                      ? t('team.editor.evoSummaryReadyTargets', {
                          pokemon: pokemonName,
                          targets: readyTargets,
                        })
                      : t('team.editor.evoSummaryGeneric', {
                          pokemon: pokemonName,
                        });
                  })()}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedEvolutionReadiness.readyOptions
                  .filter(
                    (opt) =>
                      Boolean(opt.requiredStoneItemId) &&
                      (normalizeEvolutionItemKey(selectedPokemon.heldItem) ===
                        normalizeEvolutionItemKey(opt.requiredStoneItemId) ||
                        getInventoryCount(
                          normalizedTrainer,
                          opt.requiredStoneItemId!,
                        ) > 0),
                  )
                  .map((opt) => {
                    const stoneId = opt.requiredStoneItemId!;
                    const stoneName = data.itemsMap[stoneId]
                      ? getLocalizedItemName(
                          data.itemsMap[stoneId],
                          lang,
                          enOverlay,
                        )
                      : stoneId;
                    return (
                      <button
                        key={`${opt.targetSpecies.id}-${stoneId}`}
                        type="button"
                        disabled={evolveBusy}
                        onClick={() =>
                          void handleOneClickStoneEvolve(
                            opt.targetSpecies,
                            stoneId,
                          )
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-violet)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-violet)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {t('team.editor.useStoneEvolve', {
                            stone: stoneName,
                            species: getLocalizedSpeciesName(
                              opt.targetSpecies,
                              lang,
                              enOverlay,
                            ),
                          })}
                        </span>
                      </button>
                    );
                  })}
                <button
                  type="button"
                  onClick={handleOpenEvolveModal}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/25"
                >
                  {t('team.editor.openEvolution')}
                </button>
              </div>
            </div>
          )}

          {isDisobedient && (
            <div className="flex items-center gap-2 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs text-[var(--pr-accent-gold-text)]">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>{t('team.editor.disobedienceLabel')}</strong>{' '}
                {t('team.editor.disobedienceBody', { rank: trainerRankLabel })}
              </span>
            </div>
          )}

          <StatusMessage
            as="div"
            variant="status"
            className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/12 px-3 py-2 text-xs text-[var(--pr-text)]"
            action={
              <button
                type="button"
                onClick={() => setProgressionNotice(null)}
                aria-label={t('team.editor.closeProgressionNoticeAria')}
                className="pr-btn-compact rounded p-0.5 text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/20"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            }
          >
            {progressionNotice}
          </StatusMessage>

          <EditorIdentitySection
            ctx={ctx}
            data={data}
            selectedPokemon={selectedPokemon}
            selectedSpecies={selectedSpecies}
            derived={derived}
          />
          <EditorStatsSection
            ctx={ctx}
            selectedPokemon={selectedPokemon}
            selectedSpecies={selectedSpecies}
            spending={spending}
          />
          <EditorMovesSection
            ctx={ctx}
            data={data}
            selectedPokemon={selectedPokemon}
            derived={derived}
          />
          <EditorProgressionSection
            ctx={ctx}
            data={data}
            selectedPokemon={selectedPokemon}
            selectedSpecies={selectedSpecies}
          />
          </div>
        </section>
      )}

    </>
  );
}
