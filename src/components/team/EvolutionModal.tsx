import { useMemo } from 'react';
import { Sparkles, X } from 'lucide-react';
import { getInventoryCount } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  getEnDataOverlay,
  getItalianFallbackLangProps,
  getLocalizedItemName,
  getLocalizedRankLabel,
  getLocalizedSpeciesEvolutionInfo,
  getLocalizedSpeciesName,
  useI18n,
} from '../../i18n';
import { RankIcon } from '../icons';
import { SpeciesPicker } from '../SpeciesPicker';
import { CheckboxField } from '../ui/CheckboxField';
import { StatusMessage } from '../ui/StatusMessage';
import { useModalDialog } from '../ui/useModalDialog';
import { clampInt, normalizeEvolutionItemKey } from './helpers';
import type { TeamTabCtx } from './useTeamTabController';

interface EvolutionModalProps {
  ctx: TeamTabCtx;
  data: GameData;
}

export function EvolutionModal({ ctx, data }: EvolutionModalProps) {
  const { lang, dataOverlayVersion, t } = useI18n();
  const enOverlay = useMemo(() => {
    void dataOverlayVersion;
    return getEnDataOverlay();
  }, [dataOverlayVersion]);
  // Temporarily retained until src/i18n/unlocalizedLang.test.tsx is updated in a follow-up cleanup PR.
  const italianFallbackLangProps = getItalianFallbackLangProps(lang);
  const {
    evolutionCandidates,
    evolutionItemStatus,
    evolveBusy,
    evolveConsumeItem,
    evolveError,
    evolveFreeRetrain,
    evolveTargetId,
    evolveTitleId,
    evolveTpCost,
    evolveTpCostDraft,
    handleCloseEvolveModal,
    handleConfirmEvolve,
    handleOneClickStoneEvolve,
    handleSelectEvolveTarget,
    isEvolveDialogOpen,
    normalizedTrainer,
    selectedEvolutionReadiness,
    selectedPokemon,
    selectedSpecies,
    setEvolveConsumeItem,
    setEvolveError,
    setEvolveFreeRetrain,
    setEvolveTpCost,
    setEvolveTpCostDraft,
  } = ctx;

  const {
    dialogRef: evolveDialogRef,
    requestClose: requestCloseEvolveModal,
    handleCancel: handleEvolveDialogCancel,
    handleClose: handleEvolveDialogClose,
  } = useModalDialog({
    open: isEvolveDialogOpen ?? Boolean(selectedPokemon),
    onClose: handleCloseEvolveModal ?? (() => {}),
    busy: evolveBusy,
  });

  const matchedItemName = useMemo(() => {
    if (!evolutionItemStatus) return null;
    if (evolutionItemStatus.matchedItemId) {
      const item = data.itemsMap[evolutionItemStatus.matchedItemId];
      if (item) {
        return getLocalizedItemName(item, lang, enOverlay);
      }
    }
    return (
      evolutionItemStatus.matchedItemNameIt ??
      evolutionItemStatus.matchedItemId ??
      null
    );
  }, [data.itemsMap, enOverlay, evolutionItemStatus, lang]);

  const requiredItemName = useMemo(() => {
    if (!evolutionItemStatus) return null;
    const requiredItemId = evolutionItemStatus.requirement.requiredItemId;
    if (requiredItemId) {
      const item = data.itemsMap[requiredItemId];
      if (item) {
        return getLocalizedItemName(item, lang, enOverlay);
      }
    }
    return (
      evolutionItemStatus.requirement.requiredItemNameIt ??
      requiredItemId ??
      null
    );
  }, [data.itemsMap, enOverlay, evolutionItemStatus, lang]);

  const evolutionSummaryText = useMemo(() => {
    if (!selectedEvolutionReadiness || !selectedPokemon || !selectedSpecies) {
      return '';
    }
    if (lang === 'it') {
      return selectedEvolutionReadiness.summaryIt;
    }
    if (!selectedEvolutionReadiness.isReady) {
      return (
        getLocalizedSpeciesEvolutionInfo(selectedSpecies, lang, enOverlay) ||
        t('team.progression.checkEvolutionRequirements')
      );
    }

    const pokemonName = selectedPokemon.nickname;
    const readyOptions = selectedEvolutionReadiness.readyOptions ?? [];
    const readyTargets = readyOptions
      .map((opt) => getLocalizedSpeciesName(opt.targetSpecies, lang, enOverlay))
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
      {/* Evolution Modal */}
      <dialog
        {...italianFallbackLangProps}
        ref={evolveDialogRef}
        aria-labelledby={evolveTitleId}
        onCancel={handleEvolveDialogCancel}
        onClose={handleEvolveDialogClose}
        onClick={(e) => {
          if (!evolveBusy && e.target === e.currentTarget) {
            requestCloseEvolveModal();
          }
        }}
        className="pr-dialog max-h-[90dvh] w-[min(95vw,36rem)] overflow-y-auto"
      >
        {selectedPokemon && selectedSpecies && (
          <form onSubmit={handleConfirmEvolve} className="overflow-hidden">
            <div className="pr-sheet-header px-5 py-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-[var(--pr-accent-violet)]" aria-hidden="true" />
                <h2
                  id={evolveTitleId}
                  className="font-display text-base font-bold text-[var(--pr-text)]"
                >
                  {t('team.evolutionModal.title', {
                    name: selectedPokemon.nickname,
                  })}
                </h2>
              </div>
              <button
                type="button"
                disabled={evolveBusy}
                onClick={requestCloseEvolveModal}
                aria-label={t('team.evolutionModal.closeAria')}
                className="pr-btn-secondary h-8 w-8 p-0 disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 p-5">
            <div className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 p-3 text-xs text-[var(--pr-text-muted)]">
              <span>
                <strong className="text-[var(--pr-text)]">
                  {t('team.evolutionModal.pokedexInfoLabel')}
                </strong>{' '}
                {getLocalizedSpeciesEvolutionInfo(
                  selectedSpecies,
                  lang,
                  enOverlay,
                )}{' '}
                • {t('team.evolutionModal.currentTpLabel')}{' '}
                <strong className="font-mono-num text-[var(--pr-accent-gold)]">
                  {selectedPokemon.trainingPoints}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text)]">
                <RankIcon rank={selectedPokemon.rank} size={13} />
                <span>
                  {getLocalizedRankLabel(
                    selectedPokemon.rank ?? 'starter',
                    lang,
                  )}
                </span>
              </span>
            </div>

            {evolutionItemStatus &&
              (evolutionItemStatus.requirement.isTradeEvolution ||
                evolutionItemStatus.requirement.acceptedItemIds.length > 0) && (
                <div
                  className={`space-y-2 rounded-xl border p-3 text-xs ${
                    evolutionItemStatus.consumeHeldItem
                      ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/12 text-[var(--pr-text)]'
                      : evolutionItemStatus.consumeInventoryItemId
                        ? 'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/12 text-[var(--pr-text)]'
                        : evolutionItemStatus.warning
                          ? 'border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 text-[var(--pr-text)]'
                          : 'border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/12 text-[var(--pr-text)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {evolutionItemStatus.requirement.isTradeEvolution && (
                      <span className="rounded-full border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-violet-text)]">
                        🔄 {t('team.evolutionModal.tradeEvolutionBadge')}
                      </span>
                    )}
                    {evolutionItemStatus.consumeHeldItem && matchedItemName && (
                      <span className="font-semibold text-[var(--pr-accent-emerald-text)]">
                        ✅{' '}
                        {t('team.evolutionModal.equippedItem', {
                          item: matchedItemName,
                        })}
                      </span>
                    )}
                    {!evolutionItemStatus.consumeHeldItem &&
                      evolutionItemStatus.consumeInventoryItemId &&
                      matchedItemName && (
                        <span className="font-semibold text-[var(--pr-accent-sky-text)]">
                          🎒{' '}
                          {t('team.evolutionModal.inBagItem', {
                            item: matchedItemName,
                            count: getInventoryCount(
                              normalizedTrainer,
                              evolutionItemStatus.consumeInventoryItemId,
                            ),
                          })}
                        </span>
                      )}
                  </div>

                  {evolutionItemStatus.consumeHeldItem && (
                    <CheckboxField
                      checked={evolveConsumeItem}
                      onChange={(e) => setEvolveConsumeItem(e.target.checked)}
                      inputSize="md"
                      accentClassName="accent-[var(--pr-accent-emerald)]"
                      className="text-[var(--pr-text)]"
                    >
                      <span>{t('team.evolutionModal.consumeHeldItem')}</span>
                    </CheckboxField>
                  )}

                  {!evolutionItemStatus.consumeHeldItem &&
                    evolutionItemStatus.consumeInventoryItemId && (
                      <CheckboxField
                        checked={evolveConsumeItem}
                        onChange={(e) =>
                          setEvolveConsumeItem(e.target.checked)
                        }
                        inputSize="md"
                        accentClassName="accent-[var(--pr-accent-sky)]"
                        className="text-[var(--pr-text)]"
                      >
                        <span>{t('team.evolutionModal.consumeBagItem')}</span>
                      </CheckboxField>
                    )}

                  {evolutionItemStatus.warning && (
                    <p className="text-[var(--pr-accent-gold-text)]">
                      ⚠️{' '}
                      {requiredItemName
                        ? t('team.evolutionModal.missingItemNotice', {
                            item: requiredItemName,
                          })
                        : evolutionItemStatus.warning}
                    </p>
                  )}
                </div>
              )}

            {selectedEvolutionReadiness && (
              <div
                className={`space-y-2 rounded-xl border p-3 text-xs ${
                  selectedEvolutionReadiness.isReady
                    ? 'border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/12 text-[var(--pr-text)]'
                    : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-bold ${selectedEvolutionReadiness.isReady ? 'text-[var(--pr-accent-violet-text)]' : 'text-[var(--pr-text)]'}`}>
                    {selectedEvolutionReadiness.isReady
                      ? `✨ ${t('team.evolutionModal.readyHeading')}`
                      : t('team.evolutionModal.statusHeading')}
                  </span>
                </div>
                <p>{evolutionSummaryText}</p>
                {selectedEvolutionReadiness.readyOptions.some(
                  (opt) =>
                    Boolean(opt.requiredStoneItemId) &&
                    (normalizeEvolutionItemKey(selectedPokemon.heldItem) ===
                      normalizeEvolutionItemKey(opt.requiredStoneItemId) ||
                      getInventoryCount(
                        normalizedTrainer,
                        opt.requiredStoneItemId!,
                      ) > 0),
                ) && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedEvolutionReadiness.readyOptions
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
                        const targetSpeciesName = getLocalizedSpeciesName(
                          opt.targetSpecies,
                          lang,
                          enOverlay,
                        );
                        const isHeldStone =
                          normalizeEvolutionItemKey(
                            selectedPokemon.heldItem,
                          ) === normalizeEvolutionItemKey(stoneId);
                        const qty = getInventoryCount(
                          normalizedTrainer,
                          stoneId,
                        );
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
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-violet)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-violet)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {isHeldStone
                                ? t('team.evolutionModal.useStoneHeld', {
                                    stone: stoneName,
                                    species: targetSpeciesName,
                                  })
                                : t('team.evolutionModal.useStoneBag', {
                                    stone: stoneName,
                                    species: targetSpeciesName,
                                    count: qty,
                                  })}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            )}

            {evolutionCandidates.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[var(--pr-text-muted)]">
                  {t('team.evolutionModal.suggestedEvolutions')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {evolutionCandidates.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => handleSelectEvolveTarget(cand.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        evolveTargetId === cand.id
                          ? 'border-[var(--pr-accent-violet)] bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]'
                          : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                      }`}
                    >
                      <span>
                        {getLocalizedSpeciesName(cand, lang, enOverlay)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <SpeciesPicker
              pokedex={data.pokedex}
              typeChart={data.typeChart}
              selectedSpeciesId={evolveTargetId || selectedSpecies.id}
              onSelect={(sp) => handleSelectEvolveTarget(sp.id)}
              idPrefix="evolve-species"
              label={t('team.evolutionModal.targetSpeciesLabel')}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="evolve-tp-cost"
                  className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                >
                  {t('team.evolutionModal.tpCostLabel')}
                </label>
                <input
                  id="evolve-tp-cost"
                  type="number"
                  min={0}
                  max={100}
                  value={evolveTpCostDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setEvolveTpCostDraft(raw);
                    if (raw.trim() !== '') {
                      setEvolveTpCost(clampInt(raw, 0, 100, 0));
                    }
                  }}
                  onBlur={() => {
                    const clamped = clampInt(evolveTpCostDraft, 0, 100, 0);
                    setEvolveTpCost(clamped);
                    setEvolveTpCostDraft(String(clamped));
                  }}
                  className="pr-input font-mono-num"
                />
              </div>

              <label className="pr-panel-inset flex items-center gap-2 self-end px-3 py-2 text-xs text-[var(--pr-text)]">
                <input
                  type="checkbox"
                  checked={evolveFreeRetrain}
                  onChange={(e) => setEvolveFreeRetrain(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--pr-accent-violet)]"
                />
                <span>{t('team.evolutionModal.freeRetrainLabel')}</span>
              </label>
            </div>

            <StatusMessage
              as="div"
              variant="error"
              className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-3 py-2 text-xs text-[var(--pr-accent-crimson-text)]"
              action={
                <button
                  type="button"
                  onClick={() => setEvolveError(null)}
                  aria-label={t('team.evolutionModal.closeErrorAria')}
                  className="pr-btn-compact shrink-0 rounded p-0.5 text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/20"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              }
            >
              {evolveError}
            </StatusMessage>

            <div className="flex justify-end gap-2 border-t border-[var(--pr-border)] pt-3">
              <button
                type="button"
                disabled={evolveBusy}
                onClick={requestCloseEvolveModal}
                className="pr-btn-secondary text-xs disabled:opacity-50"
              >
                {t('team.evolutionModal.cancel')}
              </button>
              <button
                type="submit"
                disabled={
                  evolveBusy ||
                  !evolveTargetId ||
                  evolveTargetId === selectedSpecies.id ||
                  selectedPokemon.trainingPoints < evolveTpCost
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-violet)] px-4 py-2 text-xs font-bold text-[var(--pr-on-violet)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('team.evolutionModal.confirm')}</span>
              </button>
            </div>
            </div>
          </form>
        )}
      </dialog>

    </>
  );
}
