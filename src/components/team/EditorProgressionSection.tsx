import type { PokemonInstance, PokemonSpecies } from '../../types';
import { AlertTriangle, BookOpen, ChevronDown, RotateCcw, Sparkles } from 'lucide-react';
import { MAX_TOTAL_VITAMINS_PER_POKEMON, RANK_CONFIGS, canOvercomeLimits, getInventoryCount, getRetrainTpCost } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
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
    selectedEvolutionReadiness,
    selectedVitaminsUsed,
    setMasterRankCeilingOverride,
    spendTpOnRankUp,
    toggleEditAccordion,
    trainer,
    wouldExceedTrainerRank,
  } = ctx;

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
                <span>
                  4. Progressione: Level Up, Evoluzione, Vitamine, Superare i
                  Limiti &amp; Riallenamento
                </span>
                {selectedEvolutionReadiness?.isReady && (
                  <span className="rounded-full border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]">
                    ✨ Pronto ad evolversi
                  </span>
                )}
                {selectedPokemon.trainingPoints > 0 && (
                  <span className="font-mono-num rounded-full border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]">
                    {selectedPokemon.trainingPoints} PA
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
                    <span>Level Up / Rango</span>
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    Rango attuale:{' '}
                    <strong className="text-[var(--pr-text)]">
                      {(RANK_CONFIGS[selectedPokemon.rank] ?? RANK_CONFIGS.starter).nameIt}
                    </strong>
                    {nextRankConfig
                      ? ` → Prossimo: ${nextRankConfig.nameIt}`
                      : ' (Rango massimo raggiunto)'}
                  </p>
                  {nextRankConfig && (
                    <div className="space-y-2">
                      {wouldExceedTrainerRank && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-gold-text)]">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              Oltre il Rango dell&apos;Allenatore (
                              {(RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.starter).nameIt}) — pag. 31 / 111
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
                              <span>Override Master</span>
                            </label>
                          )}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={handleRankUp}
                        disabled={
                          (spendTpOnRankUp &&
                            selectedPokemon.trainingPoints <
                              nextRankConfig.rankUpTpCost) ||
                          (wouldExceedTrainerRank &&
                            !effectiveMasterRankCeilingOverride)
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-on-emerald)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <RankIcon rank={nextRankConfig.id} size={14} />
                        <span>Promuovi a {nextRankConfig.nameIt}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Evoluzione */}
                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--pr-accent-violet)]">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Evoluzione</span>
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    {selectedEvolutionReadiness?.isReady
                      ? selectedEvolutionReadiness.summaryIt
                      : selectedSpecies.evolutionInfoIt || 'Verifica i requisiti di evoluzione.'}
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
                        const stoneName =
                          data.itemsMap[stoneId]?.nameIt ?? stoneId;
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
                              Usa {stoneName} → {opt.targetSpecies.name}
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
                      <span>Apri Evoluzione</span>
                    </button>
                  </div>
                </div>

                {/* Vitamine & Superare i Limiti */}
                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-[var(--pr-text)]">
                    Vitamine &amp; Superare i Limiti
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    Vitamine usate:{' '}
                    <strong className="font-mono-num text-[var(--pr-text)]">
                      {selectedVitaminsUsed}/{MAX_TOTAL_VITAMINS_PER_POKEMON}
                    </strong>{' '}
                    (gestibili direttamente dagli Attributi e dal pulsante PS).
                  </p>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    Superare i Limiti:{' '}
                    {nextRankId &&
                    canOvercomeLimits(
                      selectedPokemon,
                      selectedSpecies,
                      nextRankId,
                    ).allowed ? (
                      <span className="font-semibold text-[var(--pr-accent-emerald)]">
                        Disponibile — apri Gestisci Mosse
                      </span>
                    ) : (
                      <span>richiede Legame (Felicità + Lealtà) ≥ 7 e PA</span>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenMovesModal}
                    className="pr-btn-secondary min-h-9 px-3 py-1.5 text-xs"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Apri Learnset / Supera Limiti</span>
                  </button>
                </div>

                {/* Riallenamento */}
                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-[var(--pr-accent-sky)]">
                    Riallenamento (pag. 116)
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    PA disponibili:{' '}
                    <strong className="font-mono-num text-[var(--pr-accent-gold)]">
                      {selectedPokemon.trainingPoints}
                    </strong>{' '}
                    · Costo reset punti di Rango:{' '}
                    <strong className="font-mono-num text-[var(--pr-text)]">
                      {getRetrainTpCost(selectedPokemon.rank)} PA
                    </strong>
                    .
                  </p>
                  <button
                    type="button"
                    onClick={() => handleRetrain(true)}
                    disabled={
                      selectedPokemon.trainingPoints <
                      getRetrainTpCost(selectedPokemon.rank)
                    }
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Riallena ({getRetrainTpCost(selectedPokemon.rank)} PA)
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

    </>
  );
}
