import { useMemo } from 'react';
import type { PokemonInstance } from '../../types';
import { BookOpen, ChevronDown, X } from 'lucide-react';
import type { GameData } from '../../hooks/useGameData';
import {
  getEnDataOverlay,
  getLocalizedMoveCategoryLabel,
  getLocalizedMoveEffect,
  getLocalizedMoveName,
  useI18n,
} from '../../i18n';
import { MoveCategoryIcon } from '../icons';
import { TypeBadge } from '../TypeBadge';
import {
  getLocalizedTeamAttributeLabel,
  getLocalizedTeamSkillLabel,
} from './helpers';
import type { TeamTabCtx } from './useTeamTabController';

interface EditorMovesSectionProps {
  ctx: TeamTabCtx;
  data: GameData;
  selectedPokemon: PokemonInstance;
  derived: NonNullable<TeamTabCtx['derived']>;
}

export function EditorMovesSection({ ctx, data, selectedPokemon, derived }: EditorMovesSectionProps) {
  const { lang, dataOverlayVersion, t } = useI18n();
  const enOverlay = useMemo(() => {
    void dataOverlayVersion;
    return getEnDataOverlay();
  }, [dataOverlayVersion]);
  const {
    editAccordions,
    handleOpenMovesModal,
    handleToggleMove,
    toggleEditAccordion,
  } = ctx;

  const knownMoveCount = (selectedPokemon.knownMoveIds ?? []).length;

  return (
    <>
          {/* Accordion 3: Mosse Conosciute, Learnset, Ricorda Mossa / Tutor */}
          <div className="pr-panel-inset overflow-hidden">
            <button
              type="button"
              onClick={() => toggleEditAccordion('moves')}
              aria-expanded={editAccordions.moves}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                <span>{t('team.moves.accordionTitle')}</span>
                <span className="font-mono-num rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)]">
                  {t('team.moves.countBadge', {
                    count: knownMoveCount,
                    max: derived.maxKnownMoves,
                  })}
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
                  editAccordions.moves ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {editAccordions.moves && (
              <div className="border-t border-[var(--pr-border)] p-3.5 sm:p-4">
          {/* Known Moves */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[var(--pr-text)]">
                  {t('team.moves.knownHeading', {
                    count: knownMoveCount,
                    max: derived.maxKnownMoves,
                  })}
                </h2>
                <p className="text-xs text-[var(--pr-text-muted)]">
                  {t('team.moves.maxLimitHint', {
                    insight: selectedPokemon.attributes.insight,
                    max: derived.maxKnownMoves,
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenMovesModal}
                className="pr-btn-secondary px-3.5 py-2 text-xs"
              >
                <BookOpen className="h-4 w-4 text-[var(--pr-accent-gold)]" aria-hidden="true" />
                <span>{t('team.moves.manageButton')}</span>
              </button>
            </div>

            {knownMoveCount === 0 ? (
              <p className="text-sm text-[var(--pr-text-muted)]">
                {t('team.moves.emptyHint')}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {(selectedPokemon.knownMoveIds ?? []).map((moveId, idx) => {
                  const move = data.movesMap[moveId];
                  if (!move) {
                    return (
                      <div
                        key={`${moveId}-${idx}`}
                        className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/10 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono-num text-sm font-bold text-[var(--pr-text)]">
                            {moveId}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                              {t('team.moves.legacyBadge')}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleToggleMove(moveId)}
                              aria-label={t('team.moves.removeLegacyAria', {
                                moveId,
                              })}
                              className="pr-target-min inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/20"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                              <span>{t('team.identity.removeHeldItem')}</span>
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-[var(--pr-text-muted)]">
                          {t('team.moves.legacyHint')}
                        </p>
                      </div>
                    );
                  }
                  const accFormula = `${move.accuracyAttributes
                    .map((a) => getLocalizedTeamAttributeLabel(a, lang))
                    .join('/')} + ${move.accuracySkills
                    .map((s) => getLocalizedTeamSkillLabel(s, lang))
                    .join('/')}`;
                  const categoryLabel = getLocalizedMoveCategoryLabel(
                    move.category,
                    lang,
                  );

                  return (
                    <div
                      key={`${move.id}-${idx}`}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display inline-flex items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
                          <MoveCategoryIcon
                            category={move.category}
                            size={15}
                            className="shrink-0 text-[var(--pr-text-muted)]"
                            title={categoryLabel}
                          />
                          <span>{getLocalizedMoveName(move, lang, enOverlay)}</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <TypeBadge
                            type={move.type}
                            typeChart={data.typeChart}
                            size="sm"
                          />
                          <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[11px] font-medium text-[var(--pr-text-muted)]">
                            <span>{categoryLabel}</span>
                            {move.power > 0
                              ? `• ${t('team.moves.powerShort', { power: move.power })}`
                              : ''}
                          </span>
                        </div>
                      </div>
                      <div className="text-xs text-[var(--pr-text-muted)]">
                        {t('summary.accuracyLabel')}{' '}
                        <span className="font-mono-num font-medium text-[var(--pr-text)]">
                          {accFormula}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--pr-text-muted)]">
                        {getLocalizedMoveEffect(move, lang, enOverlay)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
              </div>
            )}
          </div>

    </>
  );
}
