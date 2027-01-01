import { useMemo } from 'react';
import type { PokemonInstance, PokemonSpecies } from '../../types';
import { AlertTriangle, BookOpen, ChevronDown, RotateCcw, Sparkles } from 'lucide-react';
import { MAX_TOTAL_VITAMINS_PER_POKEMON, canOvercomeLimits, getInventoryCount, getRetrainTpCost } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  getEnDataOverlay,
  getLocalizedItemName,
  getLocalizedRankLabel,
  getLocalizedSpeciesEvolutionInfo,
  getLocalizedSpeciesName,
  useI18n,
} from '../../i18n';
import { RankIcon } from '../icons';
import { normalizeEvolutionItemKey } from './helpers';
import type { TeamTabCtx } from './useTeamTabController';

interface EditorProgressionSectionProps {
  ctx: TeamTabCtx;
  data: GameData;
  selectedPokemon: PokemonInstance;
  selectedSpecies: PokemonSpecies;
}

export function EditorProgressionSection({ ctx, data, selectedPokemon, selectedSpecies }: EditorProgressionSectionProps) {
  const { lang, dataOverlayVersion, t } = useI18n();
  const enOverlay = useMemo(() => {
    void dataOverlayVersion;
    return getEnDataOverlay();
  }, [dataOverlayVersion]);
  const {
    editAccordions,
    effectiveMasterRankCeilingOverride,
    evolveBusy,
    handleOneClickStoneEvolve,
    handleOpenEvolveModal,
    handleOpenMovesModal,
    handleRankUp,
    handleRetrain,
    isMasterControl,
    nextRankConfig,
    nextRankId,
    normalizedTrainer,
    rankUpBusy = false,
    selectedEvolutionReadiness,
    selectedVitaminsUsed,
    setMasterRankCeilingOverride,
    spendTpOnRankUp,
    toggleEditAccordion,
    trainer,
    wouldExceedTrainerRank,
  } = ctx;

  const currentRankLabel = getLocalizedRankLabel(selectedPokemon.rank ?? 'starter', lang);
  const nextRankLabel = nextRankConfig
    ? getLocalizedRankLabel(nextRankConfig.id, lang)
    : null;
  const trainerRankLabel = getLocalizedRankLabel(trainer.rank ?? 'starter', lang);
  const retrainTpCost = getRetrainTpCost(selectedPokemon.rank);

  const evolutionSummaryText = useMemo(() => {
    if (!selectedEvolutionReadiness?.isReady) {
      return (
        getLocalizedSpeciesEvolutionInfo(selectedSpecies, lang, enOverlay) ||
        t('team.progression.checkEvolutionRequirements')
      );
    }
    if (lang === 'it') {
      return selectedEvolutionReadiness.summaryIt;
    }
    const pokemonName = selectedPokemon.nickname;
    const readyOptions = selectedEvolutionReadiness.readyOptions ?? [];
    const readyTargets = readyOptions
      .map((opt) => getLocalizedSpeciesName(opt.targetSpecies, lang, enOverlay))
      .join(', ');
    const stoneId =
      selectedEvolutionReadiness.requiredStoneItemId ??
      readyOptions.find((opt) => opt.requiredStoneItemId)?.requiredStoneItemId ??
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
        const stoneItem = data.itemsMap[stoneId];
        const stoneName = stoneItem
          ? getLocalizedItemName(stoneItem, lang, enOverlay)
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
        : t('team.editor.evoSummaryGeneric', { pokemon: pokemonName });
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
        selectedEvolutionReadiness.requiredHappiness !== undefined
      ) {
        return t('team.editor.evoSummaryHappiness', {
          pokemon: pokemonName,
          current: selectedPokemon.happiness,
          required: selectedEvolutionReadiness.requiredHappiness,
        });
      }
      return t('team.editor.evoSummaryGeneric', { pokemon: pokemonName });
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
      return t('team.editor.evoSummaryGeneric', { pokemon: pokemonName });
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
          currentRank: getLocalizedRankLabel(selectedPokemon.rank, lang),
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
      return t('team.editor.evoSummaryGeneric', { pokemon: pokemonName });
    }

    if (triggerKind === 'trade') {
      return t('team.editor.evoSummaryTrade', { pokemon: pokemonName });
    }

    if (triggerKind === 'special') {
      const isBeauty =
        selectedSpecies.id.toLowerCase() === 'feebas' ||
        readyOptions.some((opt) => opt.targetSpecies.id === 'milotic');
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
        : t('team.editor.evoSummaryGeneric', { pokemon: pokemonName });
    }

    return readyTargets
      ? t('team.editor.evoSummaryReadyTargets', {
          pokemon: pokemonName,
          targets: readyTargets,
        })
      : t('team.editor.evoSummaryGeneric', { pokemon: pokemonName });
  }, [
    data.itemsMap,
    enOverlay,
    lang,
    selectedEvolutionReadiness,
    selectedPokemon,
    selectedSpecies,
    t,
  ]);

  return (
    <>
          {/* Accordion 4: Progressione */}
          <div
            className={`pr-panel-inset overflow-hidden ${
              selectedEvolutionReadiness?.isReady ||
              selectedPokemon.trainingPoints > 0
                ? 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/8'
                : ''
            }`}
          >
            <button
              type="button"
              onClick={() => toggleEditAccordion('progression')}
              aria-expanded={editAccordions.progression}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                <span>{t('team.progression.accordionTitle')}</span>
                {selectedEvolutionReadiness?.isReady && (
                  <span className="rounded-full border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]">
                    ✨ {t('team.editor.readyToEvolve')}
                  </span>
                )}
                {selectedPokemon.trainingPoints > 0 && (
                  <span className="font-mono-num rounded-full border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]">
                    {t('team.progression.tpBadge', {
                      count: selectedPokemon.trainingPoints,
                    })}
                  </span>
                )}
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
                  editAccordions.progression ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {editAccordions.progression && (
              <div className="grid grid-cols-1 gap-3 border-t border-[var(--pr-border)] p-3.5 sm:grid-cols-2 sm:p-4">
                {/* Level Up / Rank Up */}
                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--pr-text)]">
                    <RankIcon rank={selectedPokemon.rank} size={15} className="text-[var(--pr-accent-emerald)]" />
                    <span>{t('team.progression.rankUpCardTitle')}</span>
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    {t('team.progression.currentRankLabel')}{' '}
                    <strong className="text-[var(--pr-text)]">
                      {currentRankLabel}
                    </strong>
                    {nextRankLabel
                      ? t('team.progression.nextRankSuffix', {
                          rank: nextRankLabel,
                        })
                      : t('team.progression.maxRankReached')}
                  </p>
                  {nextRankConfig && nextRankLabel && (
                    <div className="space-y-2">
                      {wouldExceedTrainerRank && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-gold-text)]">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {t('team.progression.exceedsTrainerRank', {
                                rank: trainerRankLabel,
                              })}
                            </span>
                          </span>
                          {isMasterControl && (
                            <label className="inline-flex min-h-6 cursor-pointer items-center gap-1.5 font-semibold">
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
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={handleRankUp}
                        disabled={
                          rankUpBusy ||
                          (spendTpOnRankUp &&
                            selectedPokemon.trainingPoints <
                              nextRankConfig.rankUpTpCost) ||
                          (wouldExceedTrainerRank &&
                            !effectiveMasterRankCeilingOverride)
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-on-emerald)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <RankIcon rank={nextRankConfig.id} size={14} />
                        <span>
                          {t('team.progression.promoteButton', {
                            rank: nextRankLabel,
                          })}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Evoluzione */}
                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--pr-accent-violet)]">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('team.progression.evolutionCardTitle')}</span>
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    {evolutionSummaryText}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedEvolutionReadiness?.readyOptions
                      .filter(
                        (opt) =>
                          Boolean(opt.requiredStoneItemId) &&
                          (normalizeEvolutionItemKey(
                            selectedPokemon.heldItem,
                          ) ===
                            normalizeEvolutionItemKey(
                              opt.requiredStoneItemId,
                            ) ||
                            getInventoryCount(
                              normalizedTrainer,
                              opt.requiredStoneItemId!,
                            ) > 0),
                      )
                      .map((opt) => {
                        const stoneId = opt.requiredStoneItemId!;
                        const stoneItem = data.itemsMap[stoneId];
                        const stoneName = stoneItem
                          ? getLocalizedItemName(stoneItem, lang, enOverlay)
                          : stoneId;
                        return (
                          <button
                            key={`prog-${opt.targetSpecies.id}-${stoneId}`}
                            type="button"
                            disabled={evolveBusy}
                            onClick={() =>
                              void handleOneClickStoneEvolve(
                                opt.targetSpecies,
                                stoneId,
                              )
                            }
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[var(--pr-accent-violet)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-on-violet)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {t('team.progression.useStoneButton', {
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
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/25"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('team.editor.openEvolution')}</span>
                    </button>
                  </div>
                </div>

                {/* Vitamine & Superare i Limiti */}
                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-[var(--pr-text)]">
                    {t('team.progression.vitaminsLimitsCardTitle')}
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    {t('team.progression.vitaminsUsedLabel')}{' '}
                    <strong className="font-mono-num text-[var(--pr-text)]">
                      {selectedVitaminsUsed}/{MAX_TOTAL_VITAMINS_PER_POKEMON}
                    </strong>{' '}
                    {t('team.progression.vitaminsUsedHint')}
                  </p>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    {t('team.progression.overcomeLimitsLabel')}{' '}
                    {nextRankId &&
                    canOvercomeLimits(
                      selectedPokemon,
                      selectedSpecies,
                      nextRankId,
                    ).allowed ? (
                      <span className="font-semibold text-[var(--pr-accent-emerald)]">
                        {t('team.progression.overcomeLimitsAvailable')}
                      </span>
                    ) : (
                      <span>
                        {t('team.progression.overcomeLimitsRequirement')}
                      </span>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenMovesModal}
                    className="pr-btn-secondary min-h-9 px-3 py-1.5 text-xs"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('team.progression.openLearnsetButton')}</span>
                  </button>
                </div>

                {/* Riallenamento */}
                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-[var(--pr-accent-sky)]">
                    {t('team.progression.retrainCardTitle')}
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    {t('team.progression.availableTpLabel')}{' '}
                    <strong className="font-mono-num text-[var(--pr-accent-gold)]">
                      {selectedPokemon.trainingPoints}
                    </strong>{' '}
                    {t('team.progression.retrainCostLabel')}{' '}
                    <strong className="font-mono-num text-[var(--pr-text)]">
                      {t('team.progression.tpBadge', { count: retrainTpCost })}
                    </strong>
                    .
                  </p>
                  <button
                    type="button"
                    onClick={() => handleRetrain(true)}
                    disabled={selectedPokemon.trainingPoints < retrainTpCost}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {t('team.editor.retrainButton', { cost: retrainTpCost })}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

    </>
  );
}
