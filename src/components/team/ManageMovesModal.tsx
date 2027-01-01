import { useEffect, useMemo, useState } from 'react';
import {
  getEnDataOverlay,
  getItalianFallbackLangProps,
  getLocalizedMoveCategoryLabel,
  getLocalizedMoveEffect,
  getLocalizedMoveName,
  getLocalizedRankLabel,
  getLocalizedTypeLabel,
  useI18n,
} from '../../i18n';
import { CheckboxField } from '../ui/CheckboxField';
import { StatusMessage } from '../ui/StatusMessage';
import { useModalDialog } from '../ui/useModalDialog';
import { ArrowLeftRight, RotateCcw, Search, X } from 'lucide-react';
import {
  RANK_ORDER,
  canOvercomeLimits,
  getLearnsetMoveTpCost,
  rememberMoveWithTp,
  teachMoveViaTutor,
} from '../../engine';
import {
  areSpeciesDetailsLoaded,
  ensureSpeciesDetails,
  useSpeciesDetailsVersion,
  type GameData,
} from '../../hooks/useGameData';
import type { MoveCategory, PokemonType, RankId } from '../../types';
import { MoveCategoryIcon } from '../icons';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import type { TeamTabCtx } from './useTeamTabController';

interface ManageMovesModalProps {
  ctx: TeamTabCtx;
  data: GameData;
}

type PendingSwapKind = 'toggle' | 'remember' | 'tutor' | 'overcome';

interface PendingSwapState {
  pokemonId: string;
  kind: PendingSwapKind;
  moveId: string;
  moveName: string;
  rank?: RankId;
  tpCost?: number;
}

export function ManageMovesModal({ ctx, data }: ManageMovesModalProps) {
  const { lang, dataOverlayVersion, t } = useI18n();
  const enOverlay = useMemo(() => {
    void dataOverlayVersion;
    return getEnDataOverlay();
  }, [dataOverlayVersion]);
  // Temporarily retained until src/i18n/unlocalizedLang.test.tsx is updated in a follow-up cleanup PR.
  const italianFallbackLangProps = getItalianFallbackLangProps(lang);
  const {
    derived,
    effectiveMasterMoveOverride,
    filteredMoves,
    handleCloseMovesModal,
    handleLearnOvercomeLimits,
    handleToggleMove,
    isMasterControl,
    isMovesDialogOpen,
    masterMoveOverride,
    moveCategoryFilter,
    moveCategoryId,
    moveMode,
    moveQuery,
    moveRankFilter,
    moveRankId,
    moveSearchId,
    moveTypeFilter,
    moveTypeId,
    moveTypeOptions,
    moveVisibleCount,
    moveWarnings,
    movesModalOpen,
    movesTitleId,
    overcomeError,
    overcomeLimitsBusy = false,
    preEvolutionSpecies,
    selectedPokemon,
    selectedSpecies,
    setMasterMoveOverride,
    setMoveCategoryFilter,
    setMoveMode,
    setMoveQuery,
    setMoveRankFilter,
    setMoveTypeFilter,
    setMoveVisibleCount,
    setMoveWarnings,
    setMovesModalOpen,
    setOvercomeError,
    speciesMoveCount,
    updatePokemon,
  } = ctx;

  const {
    dialogRef: movesDialogRef,
    requestClose: requestCloseMovesModal,
    handleCancel: handleMovesDialogCancel,
    handleClose: handleMovesDialogClose,
  } = useModalDialog({
    open: isMovesDialogOpen ?? Boolean(movesModalOpen && selectedPokemon),
    onClose: handleCloseMovesModal ?? (() => setMovesModalOpen?.(false)),
  });

  const requiredSpeciesIds = useMemo(() => {
    const ids: string[] = [];
    if (selectedSpecies) ids.push(selectedSpecies.id);
    for (const pre of preEvolutionSpecies ?? []) {
      ids.push(pre.id);
    }
    return ids;
  }, [selectedSpecies, preEvolutionSpecies]);
  const requiredSpeciesKey = requiredSpeciesIds.join('\0');
  const speciesDetailsVersion = useSpeciesDetailsVersion(requiredSpeciesIds);
  void speciesDetailsVersion;

  const [detailsErrorState, setDetailsErrorState] = useState<{
    key: string;
    message: string | null;
  } | null>(null);
  const [detailsAttempt, setDetailsAttempt] = useState(0);
  const [pendingSwap, setPendingSwap] = useState<PendingSwapState | null>(null);
  const activePendingSwap =
    movesModalOpen &&
    selectedPokemon &&
    pendingSwap?.pokemonId === selectedPokemon.instanceId
      ? pendingSwap
      : null;

  const openOrTogglePendingSwap = (
    next: Omit<PendingSwapState, 'pokemonId'>,
  ) => {
    if (!selectedPokemon) return;
    setOvercomeError(null);
    setPendingSwap((prev) =>
      prev &&
      prev.pokemonId === selectedPokemon.instanceId &&
      prev.moveId === next.moveId &&
      prev.kind === next.kind
        ? null
        : { ...next, pokemonId: selectedPokemon.instanceId },
    );
  };

  const handleConfirmSwap = async (replaceMoveId: string) => {
    if (!selectedPokemon || !selectedSpecies || !activePendingSwap) return;
    const target = activePendingSwap;
    if (target.kind === 'toggle') {
      handleToggleMove(target.moveId, { replaceMoveId });
      setPendingSwap(null);
      return;
    }
    if (target.kind === 'remember') {
      const res = rememberMoveWithTp(
        selectedPokemon,
        selectedSpecies,
        target.moveId,
        {
          preEvolutionSpecies,
          masterOverride: effectiveMasterMoveOverride,
          replaceMoveId,
        },
      );
      if (!res.ok) {
        setMoveWarnings(null);
        setOvercomeError(res.errorIt ?? null);
      } else {
        setOvercomeError(null);
        setMoveWarnings(res.warningsIt ?? null);
        updatePokemon(selectedPokemon.instanceId, res.updatedPokemon);
        setPendingSwap(null);
      }
      return;
    }
    if (target.kind === 'tutor') {
      const res = teachMoveViaTutor(selectedPokemon, target.moveId, {
        tpCost: 3,
        replaceMoveId,
        masterOverride: effectiveMasterMoveOverride,
      });
      if (!res.ok) {
        setMoveWarnings(null);
        setOvercomeError(res.errorIt ?? null);
      } else {
        setOvercomeError(null);
        setMoveWarnings(res.warningsIt ?? null);
        updatePokemon(selectedPokemon.instanceId, res.updatedPokemon);
        setPendingSwap(null);
      }
      return;
    }
    if (target.kind === 'overcome' && target.rank) {
      if (overcomeLimitsBusy) return;
      const ok = await handleLearnOvercomeLimits(target.moveId, target.rank, {
        replaceMoveId,
      });
      if (ok) {
        setPendingSwap(null);
      }
    }
  };
  const detailsError =
    detailsErrorState?.key === requiredSpeciesKey
      ? (detailsErrorState.message ?? t('team.movesModal.loadLearnsetError'))
      : null;
  const detailsLoading =
    movesModalOpen &&
    requiredSpeciesIds.length > 0 &&
    !areSpeciesDetailsLoaded(requiredSpeciesIds) &&
    !detailsError;

  useEffect(() => {
    if (!movesModalOpen) return;
    const ids = requiredSpeciesKey ? requiredSpeciesKey.split('\0') : [];
    if (ids.length === 0) return;
    if (areSpeciesDetailsLoaded(ids)) return;
    let active = true;
    ensureSpeciesDetails(ids)
      .then(() => {
        if (!active) return;
        setDetailsErrorState(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setDetailsErrorState({
          key: requiredSpeciesKey,
          message: err instanceof Error ? err.message : null,
        });
      });
    return () => {
      active = false;
    };
  }, [movesModalOpen, requiredSpeciesKey, detailsAttempt]);

  return (
    <>
      {/* Manage Moves Modal */}
      <dialog
        {...italianFallbackLangProps}
        ref={movesDialogRef}
        aria-labelledby={movesTitleId}
        onCancel={handleMovesDialogCancel}
        onClose={handleMovesDialogClose}
        onClick={(e) => {
          if (e.target === e.currentTarget) setMovesModalOpen(false);
        }}
        className="pr-dialog max-h-[90dvh] overflow-y-auto"
      >
        <div className="pr-sheet-header px-5 py-4">
          <div>
            <h2 id={movesTitleId} className="font-display text-lg font-bold text-[var(--pr-text)]">
              {t('team.movesModal.title', {
                name: selectedPokemon?.nickname ?? '',
              })}
            </h2>
            {selectedPokemon && derived && (
              <p className="font-mono-num text-xs font-normal text-[var(--pr-text-muted)]">
                {t('team.movesModal.selectedSummary', {
                  count: (selectedPokemon.knownMoveIds ?? []).length,
                  max: derived.maxKnownMoves,
                  rank: getLocalizedRankLabel(
                    selectedPokemon.rank ?? 'starter',
                    lang,
                  ),
                  tp: selectedPokemon.trainingPoints,
                })}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={requestCloseMovesModal}
            aria-label={t('team.movesModal.closeAria')}
            className="pr-btn-secondary h-8 w-8 p-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {selectedPokemon && selectedSpecies && derived && (
          <div className="space-y-3 p-5">
            {detailsLoading && (
              <p className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2 text-xs text-[var(--pr-text-muted)]">
                {t('team.movesModal.loadingLearnset')}
              </p>
            )}
            <StatusMessage
              as="div"
              variant="error"
              className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-3 py-2 text-xs text-[var(--pr-accent-crimson-text)]"
              action={
                <button
                  type="button"
                  onClick={() => {
                    setDetailsErrorState(null);
                    setDetailsAttempt((n) => n + 1);
                  }}
                  className="pr-btn-secondary shrink-0 px-2.5 py-1 text-[11px]"
                >
                  {t('team.movesModal.retry')}
                </button>
              }
            >
              {detailsError}
            </StatusMessage>
            {/* Mode Toggle & Search Toolbar */}
            <div className="pr-panel-inset space-y-2.5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label={t('team.movesModal.modeGroupAria')}
                  className="inline-flex rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={moveMode === 'species'}
                    onClick={() => {
                      setMoveMode('species');
                      setMoveVisibleCount(60);
                    }}
                    className={`pr-btn-compact rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      moveMode === 'species'
                        ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                        : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {t('team.movesModal.modeSpecies', {
                      count: speciesMoveCount,
                    })}
                  </button>
                  <button
                    type="button"
                    aria-pressed={moveMode === 'all'}
                    onClick={() => {
                      setMoveMode('all');
                      setMoveRankFilter('');
                      setMoveVisibleCount(60);
                    }}
                    className={`pr-btn-compact rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      moveMode === 'all'
                        ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                        : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {t('team.movesModal.modeAll', {
                      count: data.moves.length,
                    })}
                  </button>
                </div>

                <span className="font-mono-num text-xs font-medium text-[var(--pr-text-muted)]">
                  {filteredMoves.length === 1
                    ? t('team.movesModal.countOne', {
                        count: filteredMoves.length,
                      })
                    : t('team.movesModal.countMany', {
                        count: filteredMoves.length,
                      })}
                </span>
              </div>

              {isMasterControl && (
                <CheckboxField
                  checked={masterMoveOverride}
                  onChange={(e) => setMasterMoveOverride(e.target.checked)}
                  accentClassName="accent-[var(--pr-accent-gold)]"
                  className="text-xs text-[var(--pr-accent-gold-text)]"
                >
                  <span>{t('team.movesModal.masterOverride')}</span>
                </CheckboxField>
              )}

              <div className="relative">
                <label htmlFor={moveSearchId} className="sr-only">
                  {t('team.movesModal.searchLabel')}
                </label>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--pr-text-muted)]"
                  aria-hidden="true"
                />
                <input
                  id={moveSearchId}
                  type="search"
                  value={moveQuery}
                  onChange={(e) => {
                    setMoveQuery(e.target.value);
                    setMoveVisibleCount(60);
                  }}
                  placeholder={t('team.movesModal.searchPlaceholder')}
                  className="pr-input py-1.5 pl-9 pr-3 placeholder:text-[var(--pr-text-subtle)]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-[130px] flex-1">
                  <label htmlFor={moveTypeId} className="sr-only">
                    {t('team.movesModal.filterTypeLabel')}
                  </label>
                  <select
                    id={moveTypeId}
                    value={moveTypeFilter}
                    onChange={(e) => {
                      setMoveTypeFilter(e.target.value as PokemonType | '');
                      setMoveVisibleCount(60);
                    }}
                    className="pr-input px-2.5 py-1.5 text-xs"
                  >
                    <option value="">{t('team.movesModal.allTypes')}</option>
                    {moveTypeOptions.map((moveType) => (
                      <option key={moveType} value={moveType}>
                        {getLocalizedTypeLabel(moveType, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-[130px] flex-1">
                  <label htmlFor={moveCategoryId} className="sr-only">
                    {t('team.movesModal.filterCategoryLabel')}
                  </label>
                  <select
                    id={moveCategoryId}
                    value={moveCategoryFilter}
                    onChange={(e) => {
                      setMoveCategoryFilter(
                        e.target.value as MoveCategory | '',
                      );
                      setMoveVisibleCount(60);
                    }}
                    className="pr-input px-2.5 py-1.5 text-xs"
                  >
                    <option value="">
                      {t('team.movesModal.allCategories')}
                    </option>
                    <option value="Physical">
                      {getLocalizedMoveCategoryLabel('Physical', lang)}
                    </option>
                    <option value="Special">
                      {getLocalizedMoveCategoryLabel('Special', lang)}
                    </option>
                    <option value="Support">
                      {getLocalizedMoveCategoryLabel('Support', lang)}
                    </option>
                  </select>
                </div>

                {moveMode === 'species' && (
                  <div className="min-w-[130px] flex-1">
                    <label htmlFor={moveRankId} className="sr-only">
                      {t('team.movesModal.filterRankLabel')}
                    </label>
                    <select
                      id={moveRankId}
                      value={moveRankFilter}
                      onChange={(e) => {
                        setMoveRankFilter(e.target.value as RankId | '');
                        setMoveVisibleCount(60);
                      }}
                      className="pr-input px-2.5 py-1.5 text-xs"
                    >
                      <option value="">{t('team.movesModal.allRanks')}</option>
                      {RANK_ORDER.map((r) => (
                        <option key={r} value={r}>
                          {getLocalizedRankLabel(r, lang)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {(moveQuery ||
                  moveTypeFilter ||
                  moveCategoryFilter ||
                  (moveMode === 'species' && moveRankFilter)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoveQuery('');
                      setMoveTypeFilter('');
                      setMoveCategoryFilter('');
                      setMoveRankFilter('');
                      setMoveVisibleCount(60);
                    }}
                    className="pr-btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('team.movesModal.resetFilters')}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-[52vh] space-y-2 overflow-y-auto pr-1">
              {filteredMoves.length === 0 ? (
                <p className="pr-panel-inset border-dashed border-[var(--pr-border-strong)] p-6 text-center text-sm text-[var(--pr-text-muted)]">
                  {t('team.movesModal.emptyFiltered')}
                </p>
              ) : (
                filteredMoves
                  .slice(0, moveVisibleCount)
                  .map(
                    (
                      {
                        move,
                        rank,
                        unlocked,
                        isCurrentRank,
                        preEvolutionName,
                      },
                      idx,
                    ) => {
                      const knownMoveIds = selectedPokemon.knownMoveIds ?? [];
                      const isKnown = knownMoveIds.includes(move.id);
                      const atCap = knownMoveIds.length >= derived.maxKnownMoves;
                      const needsSwap = atCap && !effectiveMasterMoveOverride;
                      const isSwapOpenForRow =
                        activePendingSwap?.moveId === move.id;
                      const swapPanelId = `manage-moves-swap-panel-${move.id}`;
                      const isRememberSwapOpen =
                        isSwapOpenForRow &&
                        activePendingSwap?.kind === 'remember';
                      const isTutorSwapOpen =
                        isSwapOpenForRow && activePendingSwap?.kind === 'tutor';
                      const isToggleSwapOpen =
                        isSwapOpenForRow &&
                        activePendingSwap?.kind === 'toggle';
                      const learnCost =
                        moveMode === 'species'
                          ? getLearnsetMoveTpCost(
                              selectedPokemon,
                              selectedSpecies,
                              move.id,
                              { preEvolutionSpecies },
                            )
                          : null;
                      const categoryLabel = getLocalizedMoveCategoryLabel(
                        move.category,
                        lang,
                      );
                      const localizedMoveName = getLocalizedMoveName(
                        move,
                        lang,
                        enOverlay,
                      );
                      const localizedMoveEffect = getLocalizedMoveEffect(
                        move,
                        lang,
                        enOverlay,
                      );

                    return (
                      <div
                        key={`${move.id}-${idx}`}
                        className={`picker-item-deferred rounded-xl border p-3 ${
                          unlocked
                            ? 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)]'
                            : 'border-dashed border-[var(--pr-border)] bg-[var(--pr-surface-alt)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 sm:flex-nowrap sm:gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`font-display inline-flex items-center gap-1.5 text-sm font-bold ${
                                unlocked
                                  ? 'text-[var(--pr-text)]'
                                  : 'text-[var(--pr-text-muted)]'
                              }`}
                            >
                              <MoveCategoryIcon
                                category={move.category}
                                size={15}
                                className="shrink-0 text-[var(--pr-text-muted)]"
                                title={categoryLabel}
                              />
                              <span>{localizedMoveName}</span>
                            </span>
                            <TypeBadge
                              type={move.type}
                              typeChart={data.typeChart}
                              size="sm"
                            />
                            <span
                              className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--pr-text-muted)] ${
                                unlocked
                                  ? 'bg-[var(--pr-surface-alt)]'
                                  : 'bg-[var(--pr-surface)]'
                              }`}
                            >
                              {categoryLabel}
                              {move.power > 0
                                ? ` · ${t('team.movesModal.powerShort', { power: move.power })}`
                                : ''}
                            </span>
                            {rank && <RankBadge rank={rank} />}
                            {isCurrentRank && (
                              <span className="rounded bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold-text)]">
                                {t('team.movesModal.unlockedAtCurrentRank')}
                              </span>
                            )}
                            {preEvolutionName && (
                              <span className="rounded bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky-text)]">
                                {t('team.movesModal.preEvoBadge', {
                                  species: preEvolutionName,
                                })}
                              </span>
                            )}
                            {selectedPokemon.overcomeLimitMoveId === move.id && (
                              <span className="rounded bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-violet-text)]">
                                {t('team.movesModal.overcomeLimitsBadge')}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--pr-text-muted)]">
                            {localizedMoveEffect}
                          </p>
                        </div>

                        {!unlocked && moveMode === 'species' && rank ? (
                          isKnown ? (
                            <button
                              type="button"
                              onClick={() => handleToggleMove(move.id)}
                              className="shrink-0 rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25"
                            >
                              {t('team.movesModal.forgetButton')}
                            </button>
                          ) : (
                            (() => {
                              const oc = canOvercomeLimits(
                                selectedPokemon,
                                selectedSpecies,
                                rank,
                                true,
                              );
                              const canUseOvercome =
                                oc.allowed || effectiveMasterMoveOverride;
                              const isOvercomeSwapOpen =
                                isSwapOpenForRow &&
                                activePendingSwap?.kind === 'overcome';
                              return (
                                <button
                                  type="button"
                                  disabled={
                                    overcomeLimitsBusy ||
                                    !canUseOvercome ||
                                    isKnown
                                  }
                                  aria-expanded={
                                    needsSwap ? isOvercomeSwapOpen : undefined
                                  }
                                  aria-controls={
                                    needsSwap && isOvercomeSwapOpen
                                      ? swapPanelId
                                      : undefined
                                  }
                                  title={
                                    !oc.allowed && effectiveMasterMoveOverride
                                      ? t(
                                          'team.movesModal.overcomeOverrideTitle',
                                          {
                                            reason:
                                              oc.reasonIt ??
                                              t(
                                                'team.movesModal.overcomeDefaultReason',
                                              ),
                                            cost: oc.tpCost,
                                          },
                                        )
                                      : oc.reasonIt ??
                                        (needsSwap
                                          ? t(
                                              'team.movesModal.overcomeSwapTitle',
                                              { cost: oc.tpCost },
                                            )
                                          : t(
                                              'team.movesModal.overcomeLearnTitle',
                                              { cost: oc.tpCost },
                                            ))
                                  }
                                  onClick={() => {
                                    if (needsSwap) {
                                      openOrTogglePendingSwap({
                                        kind: 'overcome',
                                        moveId: move.id,
                                        moveName: localizedMoveName,
                                        rank,
                                        tpCost: oc.tpCost,
                                      });
                                    } else {
                                      void handleLearnOvercomeLimits(
                                        move.id,
                                        rank,
                                      );
                                    }
                                  }}
                                  className="shrink-0 rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-violet-text)] transition-colors hover:bg-[var(--pr-accent-violet)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  {canUseOvercome
                                    ? needsSwap
                                      ? t(
                                          'team.movesModal.overcomeSwapButton',
                                          { cost: oc.tpCost },
                                        )
                                      : t('team.movesModal.overcomeButton', {
                                          cost: oc.tpCost,
                                        })
                                    : t('team.movesModal.lockedRankButton', {
                                        rank: getLocalizedRankLabel(rank, lang),
                                      })}
                                </button>
                              );
                            })()
                          )
                        ) : (
                          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            {!isKnown &&
                              moveMode === 'species' &&
                              learnCost && (
                                <button
                                  type="button"
                                  aria-expanded={
                                    needsSwap ? isRememberSwapOpen : undefined
                                  }
                                  aria-controls={
                                    needsSwap && isRememberSwapOpen
                                      ? swapPanelId
                                      : undefined
                                  }
                                  title={
                                    needsSwap
                                      ? t('team.movesModal.rememberSwapTitle', {
                                          cost: learnCost.tpCost,
                                        })
                                      : preEvolutionName
                                        ? t(
                                            'team.movesModal.rememberPreEvoTitle',
                                            {
                                              species: preEvolutionName,
                                              cost: learnCost.tpCost,
                                            },
                                          )
                                        : t('team.movesModal.rememberTitle', {
                                            cost: learnCost.tpCost,
                                          })
                                  }
                                  onClick={() => {
                                    if (needsSwap) {
                                      openOrTogglePendingSwap({
                                        kind: 'remember',
                                        moveId: move.id,
                                        moveName: localizedMoveName,
                                        tpCost: learnCost.tpCost,
                                      });
                                      return;
                                    }
                                    const res = rememberMoveWithTp(
                                      selectedPokemon,
                                      selectedSpecies,
                                      move.id,
                                      {
                                        preEvolutionSpecies,
                                        masterOverride:
                                          effectiveMasterMoveOverride,
                                      },
                                    );
                                    if (!res.ok) {
                                      setMoveWarnings(null);
                                      setOvercomeError(res.errorIt ?? null);
                                    } else {
                                      setOvercomeError(null);
                                      setMoveWarnings(res.warningsIt ?? null);
                                      updatePokemon(
                                        selectedPokemon.instanceId,
                                        res.updatedPokemon,
                                      );
                                    }
                                  }}
                                  className="rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-2 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25"
                                >
                                  {needsSwap
                                    ? t('team.movesModal.rememberSwapButton', {
                                        cost: learnCost.tpCost,
                                      })
                                    : t('team.movesModal.rememberButton', {
                                        cost: learnCost.tpCost,
                                      })}
                                </button>
                              )}
                            {!isKnown && moveMode === 'all' && (
                              <button
                                type="button"
                                aria-expanded={
                                  needsSwap ? isTutorSwapOpen : undefined
                                }
                                aria-controls={
                                  needsSwap && isTutorSwapOpen
                                    ? swapPanelId
                                    : undefined
                                }
                                title={
                                  needsSwap
                                    ? t('team.movesModal.tutorSwapTitle', {
                                        cost: 3,
                                      })
                                    : t('team.movesModal.tutorTitle', {
                                        cost: 3,
                                      })
                                }
                                onClick={() => {
                                  if (needsSwap) {
                                    openOrTogglePendingSwap({
                                      kind: 'tutor',
                                      moveId: move.id,
                                      moveName: localizedMoveName,
                                      tpCost: 3,
                                    });
                                    return;
                                  }
                                  const res = teachMoveViaTutor(
                                    selectedPokemon,
                                    move.id,
                                    {
                                      tpCost: 3,
                                      masterOverride:
                                        effectiveMasterMoveOverride,
                                    },
                                  );
                                  if (!res.ok) {
                                    setMoveWarnings(null);
                                    setOvercomeError(res.errorIt ?? null);
                                  } else {
                                    setOvercomeError(null);
                                    setMoveWarnings(res.warningsIt ?? null);
                                    updatePokemon(
                                      selectedPokemon.instanceId,
                                      res.updatedPokemon,
                                    );
                                  }
                                }}
                                className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25"
                              >
                                {needsSwap
                                  ? t('team.movesModal.tutorSwapButton', {
                                      cost: 3,
                                    })
                                  : t('team.movesModal.tutorButton', {
                                      cost: 3,
                                    })}
                              </button>
                            )}
                            {(isKnown ||
                              moveMode !== 'all' ||
                              isMasterControl) && (
                              <button
                                type="button"
                                aria-expanded={
                                  !isKnown && needsSwap
                                    ? isToggleSwapOpen
                                    : undefined
                                }
                                aria-controls={
                                  !isKnown && needsSwap && isToggleSwapOpen
                                    ? swapPanelId
                                    : undefined
                                }
                                onClick={() => {
                                  if (!isKnown && needsSwap) {
                                    openOrTogglePendingSwap({
                                      kind: 'toggle',
                                      moveId: move.id,
                                      moveName: localizedMoveName,
                                    });
                                  } else {
                                    handleToggleMove(move.id);
                                  }
                                }}
                                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                                  isKnown
                                    ? 'border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25'
                                    : 'pr-btn-secondary py-1.5 text-xs'
                                }`}
                              >
                                {isKnown
                                  ? t('team.movesModal.forgetButton')
                                  : needsSwap
                                    ? t('team.movesModal.replaceButton')
                                    : t('team.movesModal.learnButton')}
                              </button>
                            )}
                          </div>
                        )}
                        </div>

                        {isSwapOpenForRow && activePendingSwap && (
                          <div
                            id={swapPanelId}
                            className="mt-2.5 space-y-2 border-t border-[var(--pr-border)] pt-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--pr-text)]">
                                <ArrowLeftRight
                                  className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold-text)]"
                                  aria-hidden="true"
                                />
                                <span>
                                  {activePendingSwap.tpCost !== undefined
                                    ? t('team.movesModal.swapPromptWithCost', {
                                        move: localizedMoveName,
                                        cost: activePendingSwap.tpCost,
                                      })
                                    : t('team.movesModal.swapPrompt', {
                                        move: localizedMoveName,
                                      })}
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() => setPendingSwap(null)}
                                className="pr-btn-compact rounded-md px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                              >
                                {t('team.movesModal.cancel')}
                              </button>
                            </div>
                            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                              {knownMoveIds.map((knownId) => {
                                const knownMv = data.movesMap[knownId];
                                const knownName = knownMv
                                  ? getLocalizedMoveName(
                                      knownMv,
                                      lang,
                                      enOverlay,
                                    )
                                  : knownId;
                                const isOvercomeMove =
                                  selectedPokemon.overcomeLimitMoveId ===
                                  knownId;
                                return (
                                  <button
                                    key={knownId}
                                    type="button"
                                    disabled={
                                      overcomeLimitsBusy &&
                                      activePendingSwap.kind === 'overcome'
                                    }
                                    onClick={() =>
                                      void handleConfirmSwap(knownId)
                                    }
                                    className="flex min-h-8 items-center justify-between gap-2 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-left text-xs font-semibold text-[var(--pr-text)] transition-colors hover:border-[var(--pr-accent-crimson)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                                  >
                                    <span className="flex min-w-0 items-center gap-1.5">
                                      <span className="truncate">
                                        {knownName}
                                      </span>
                                      {isOvercomeMove && (
                                        <span className="shrink-0 rounded bg-[var(--pr-chip-violet-bg)] px-1 py-0.25 text-[9px] font-bold text-[var(--pr-accent-violet-text)]">
                                          {t(
                                            'team.movesModal.overcomeShortBadge',
                                          )}
                                        </span>
                                      )}
                                    </span>
                                    <span className="flex shrink-0 items-center gap-1">
                                      {knownMv && (
                                        <TypeBadge
                                          type={knownMv.type}
                                          typeChart={data.typeChart}
                                          size="xs"
                                        />
                                      )}
                                      <ArrowLeftRight
                                        className="h-3 w-3 text-[var(--pr-text-muted)]"
                                        aria-hidden="true"
                                      />
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
              )}

              {filteredMoves.length > moveVisibleCount && (
                <button
                  type="button"
                  onClick={() => setMoveVisibleCount((c) => c + 60)}
                  className="pr-btn-secondary w-full py-2 text-xs"
                >
                  {t('team.movesModal.showMore', {
                    count: Math.min(60, filteredMoves.length - moveVisibleCount),
                  })}
                </button>
              )}
            </div>

            <StatusMessage
              as="div"
              variant="warning"
              className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs text-[var(--pr-accent-gold-text)]"
            >
              {moveWarnings.length > 0
                ? moveWarnings.map((w, i) => <p key={i}>⚠️ {w}</p>)
                : null}
            </StatusMessage>

            <StatusMessage
              variant="error"
              className="rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-3 py-2 text-xs text-[var(--pr-accent-crimson-text)]"
            >
              {overcomeError}
            </StatusMessage>

            <div className="flex justify-end border-t border-[var(--pr-border)] pt-3">
              <button
                type="button"
                onClick={requestCloseMovesModal}
                className="pr-btn-primary text-sm"
              >
                {t('team.movesModal.done')}
              </button>
            </div>
          </div>
        )}
      </dialog>

    </>
  );
}
