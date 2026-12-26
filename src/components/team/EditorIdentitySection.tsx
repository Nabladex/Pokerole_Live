import { isEquippableHeldItem } from '../../engine/heldItems';
import type { PokemonInstance, PokemonSpecies } from '../../types';
import { AlertTriangle, Check, ChevronDown, Minus, Plus, X } from 'lucide-react';
import { STATUS_LABELS_IT } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import type { StatusAilmentId } from '../../types';
import { HpHeartIcon, StatDots, StatusIcon, WillShieldIcon } from '../icons';
import { STATUS_LIST, hpFillColor } from './helpers';
import type { TeamTabCtx } from './useTeamTabController';

interface EditorIdentitySectionProps {
  ctx: TeamTabCtx;
  data: GameData;
  selectedPokemon: PokemonInstance;
  selectedSpecies: PokemonSpecies;
  derived: NonNullable<TeamTabCtx['derived']>;
}

export function EditorIdentitySection({ ctx, data, selectedPokemon, selectedSpecies, derived }: EditorIdentitySectionProps) {
  const {
    editAccordions,
    handleInflictStatus,
    setStatusToAdd,
    statusFeedback,
    statusToAdd,
    toggleEditAccordion,
    updatePokemon,
  } = ctx;

  return (
    <>
          {/* Accordion 1: Identità, PS/PV, Natura & Strumento Tenuto */}
          <div className="pr-panel-inset overflow-hidden">
            <button
              type="button"
              onClick={() => toggleEditAccordion('identity')}
              aria-expanded={editAccordions.identity}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                <span>1. Identità, PS/PV, Natura &amp; Strumento Tenuto</span>
                <span className="font-mono-num inline-flex items-center gap-2 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <HpHeartIcon size={11} className="text-[var(--pr-accent-crimson-text)]" />
                    {selectedPokemon.currentHp}/{derived.maxHp}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <WillShieldIcon size={11} className="text-[var(--pr-accent-sky)]" />
                    {selectedPokemon.currentWill}/{derived.maxWill}
                  </span>
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
                  editAccordions.identity ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {editAccordions.identity && (
              <div className="space-y-4 border-t border-[var(--pr-border)] p-3.5 sm:p-4">
          {/* Ability effect, held item & species info */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Effetto Abilità —{' '}
                {data.abilitiesMap[selectedPokemon.abilityId]?.nameIt ??
                  selectedPokemon.abilityId}
              </div>
              <p className="mt-1 text-sm text-[var(--pr-text)]">
                {data.abilitiesMap[selectedPokemon.abilityId]?.effectIt ??
                  'Nessuna descrizione.'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <label
                htmlFor="pkmn-held-item"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]"
              >
                Strumento Tenuto
              </label>
              <select
                id="pkmn-held-item"
                value={selectedPokemon.heldItem ?? ''}
                onChange={(e) =>
                  updatePokemon(selectedPokemon.instanceId, {
                    heldItem: e.target.value || undefined,
                  })
                }
                className="pr-input mt-1 py-1.5 text-xs"
              >
                <option value="">— Nessuno —</option>
                {data.items
                  .filter((it) => isEquippableHeldItem(it))
                  .map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.nameIt}
                      {it.tradeEvolutionItem ? ' (Scambio)' : ''}
                    </option>
                  ))}
              </select>
              {(() => {
                const heldItemData = selectedPokemon.heldItem
                  ? data.itemsMap[selectedPokemon.heldItem]
                  : undefined;
                return heldItemData ? (
                  <p className="mt-1.5 text-xs text-[var(--pr-accent-emerald)]">
                    {heldItemData.effectIt}
                  </p>
                ) : null;
              })()}
            </div>
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Dati Pokédex • PS Base {selectedSpecies.baseHp}
              </div>
              <p className="mt-1 text-sm text-[var(--pr-text)]">
                {selectedSpecies.evolutionInfoIt} ({selectedSpecies.heightM}m •{' '}
                {selectedSpecies.weightKg}kg)
              </p>
            </div>
          </div>

          {/* Vitals, Will, PA, Bond, Statuses */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {/* PS */}
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--pr-text-muted)]">
                  <HpHeartIcon size={14} className="shrink-0 text-[var(--pr-accent-crimson-text)]" />
                  <span>Punti Salute (PS)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  {(selectedPokemon.vitaminHpBonus ?? 0) > 0 && (
                    <span
                      title="Bonus permanente PS Max da Vitamine (PS-Su)"
                      className="rounded-full border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald)]"
                    >
                      💊 +{selectedPokemon.vitaminHpBonus}
                    </span>
                  )}
                  <span className="font-mono-num text-sm font-bold text-[var(--pr-text)]">
                    {selectedPokemon.currentHp}/{derived.maxHp}
                  </span>
                </span>
              </div>
              <div className="pr-hp-track mt-2">
                <div
                  className="pr-hp-fill"
                  style={{
                    width: `${derived.maxHp > 0 ? Math.min(100, Math.max(0, Math.round((selectedPokemon.currentHp / derived.maxHp) * 100))) : 0}%`,
                    backgroundColor: hpFillColor(
                      derived.maxHp > 0
                        ? Math.round((selectedPokemon.currentHp / derived.maxHp) * 100)
                        : 0,
                    ),
                  }}
                />
              </div>
              <div className="mt-2 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updatePokemon(selectedPokemon.instanceId, (p) => ({
                      ...p,
                      currentHp: Math.max(0, p.currentHp - 1),
                    }))
                  }
                  aria-label="Riduci PS di 1"
                  className="pr-btn-secondary h-8 w-8 p-0"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updatePokemon(selectedPokemon.instanceId, (p) => ({
                      ...p,
                      currentHp: Math.min(derived.maxHp, p.currentHp + 1),
                    }))
                  }
                  aria-label="Aumenta PS di 1"
                  className="pr-btn-secondary h-8 w-8 p-0"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updatePokemon(selectedPokemon.instanceId, {
                      currentHp: derived.maxHp,
                      currentWill: derived.maxWill,
                      lethalDamage: 0,
                      statuses: [],
                    })
                  }
                  className="ml-auto inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-accent-emerald)] hover:bg-[var(--pr-accent-emerald)]/25"
                >
                  <HpHeartIcon size={12} className="shrink-0" />
                  <span>Cura 100%</span>
                </button>
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-xs">
                {derived.pain.fainted || derived.pain.penalty > 0 ? (
                  <span className="inline-flex items-center gap-1 text-[var(--pr-accent-gold)]">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{derived.pain.labelIt}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[var(--pr-accent-emerald)]">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{derived.pain.labelIt}</span>
                  </span>
                )}
              </div>
            </div>

            {/* PV & PA */}
            <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--pr-text-muted)]">
                  <WillShieldIcon size={14} className="shrink-0 text-[var(--pr-accent-sky)]" />
                  <span>Volontà (PV)</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updatePokemon(selectedPokemon.instanceId, (p) => ({
                        ...p,
                        currentWill: Math.max(0, p.currentWill - 1),
                      }))
                    }
                    aria-label="Riduci PV"
                    className="pr-btn-secondary h-7 w-7 p-0"
                  >
                    <Minus className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <span className="font-mono-num min-w-[2.5rem] text-center text-sm font-bold text-[var(--pr-text)]">
                    {selectedPokemon.currentWill}/{derived.maxWill}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updatePokemon(selectedPokemon.instanceId, (p) => ({
                        ...p,
                        currentWill: Math.min(derived.maxWill, p.currentWill + 1),
                      }))
                    }
                    aria-label="Aumenta PV"
                    className="pr-btn-secondary h-7 w-7 p-0"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--pr-border)] pt-2">
                <span className="text-xs font-semibold text-[var(--pr-text-muted)]">
                  Punti Allenamento (PA)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updatePokemon(selectedPokemon.instanceId, (p) => ({
                        ...p,
                        trainingPoints: Math.max(0, p.trainingPoints - 1),
                      }))
                    }
                    aria-label="Riduci PA"
                    className="pr-btn-secondary h-7 w-7 p-0"
                  >
                    <Minus className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <span className="font-mono-num min-w-[2.5rem] text-center text-sm font-bold text-[var(--pr-accent-gold)]">
                    {selectedPokemon.trainingPoints}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updatePokemon(selectedPokemon.instanceId, (p) => ({
                        ...p,
                        trainingPoints: p.trainingPoints + 1,
                      }))
                    }
                    aria-label="Aumenta PA"
                    className="pr-btn-secondary h-7 w-7 p-0"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* Felicità & Lealtà */}
            <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--pr-text-muted)]">
                    Felicità (0–5)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updatePokemon(selectedPokemon.instanceId, (p) => ({
                          ...p,
                          happiness: Math.max(0, p.happiness - 1),
                        }))
                      }
                      aria-label="Riduci Felicità"
                      className="pr-btn-secondary h-7 w-7 p-0"
                    >
                      <Minus className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <span className="font-mono-num min-w-[1.75rem] text-center text-sm font-bold text-[var(--pr-text)]">
                      {selectedPokemon.happiness}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updatePokemon(selectedPokemon.instanceId, (p) => ({
                          ...p,
                          happiness: Math.min(5, p.happiness + 1),
                        }))
                      }
                      aria-label="Aumenta Felicità"
                      className="pr-btn-secondary h-7 w-7 p-0"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <StatDots
                  value={selectedPokemon.happiness}
                  max={5}
                  size="sm"
                  interactive
                  onSelect={(nextVal) =>
                    updatePokemon(selectedPokemon.instanceId, {
                      happiness: Math.min(5, Math.max(0, nextVal)),
                    })
                  }
                  ariaLabel="Felicità"
                />
              </div>

              <div className="space-y-1 border-t border-[var(--pr-border)] pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--pr-text-muted)]">
                    Lealtà (0–5)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updatePokemon(selectedPokemon.instanceId, (p) => ({
                          ...p,
                          loyalty: Math.max(0, p.loyalty - 1),
                        }))
                      }
                      aria-label="Riduci Lealtà"
                      className="pr-btn-secondary h-7 w-7 p-0"
                    >
                      <Minus className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <span className="font-mono-num min-w-[1.75rem] text-center text-sm font-bold text-[var(--pr-text)]">
                      {selectedPokemon.loyalty}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updatePokemon(selectedPokemon.instanceId, (p) => ({
                          ...p,
                          loyalty: Math.min(5, p.loyalty + 1),
                        }))
                      }
                      aria-label="Aumenta Lealtà"
                      className="pr-btn-secondary h-7 w-7 p-0"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <StatDots
                  value={selectedPokemon.loyalty}
                  max={5}
                  size="sm"
                  interactive
                  onSelect={(nextVal) =>
                    updatePokemon(selectedPokemon.instanceId, {
                      loyalty: Math.min(5, Math.max(0, nextVal)),
                    })
                  }
                  ariaLabel="Lealtà"
                />
              </div>
            </div>

            {/* Stati Alterati */}
            <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="text-xs font-semibold text-[var(--pr-text-muted)]">
                Stati Alterati
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(selectedPokemon.statuses ?? []).length === 0 ? (
                  <span className="text-xs font-medium text-[var(--pr-accent-emerald)]">
                    In salute
                  </span>
                ) : (
                  (selectedPokemon.statuses ?? []).map((st, idx) => (
                    <span
                      key={`${st.id}-${idx}`}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 px-2 py-0.5 text-xs font-medium text-[var(--pr-accent-gold)]"
                    >
                      <StatusIcon status={st.id} size={13} className="shrink-0" />
                      <span>{STATUS_LABELS_IT[st.id] ?? st.id}</span>
                      <button
                        type="button"
                        onClick={() =>
                          updatePokemon(selectedPokemon.instanceId, (p) => ({
                            ...p,
                            statuses: (p.statuses ?? []).filter(
                              (s) => s.id !== st.id,
                            ),
                          }))
                        }
                        aria-label={`Rimuovi ${STATUS_LABELS_IT[st.id] ?? st.id}`}
                        className="pr-btn-compact rounded hover:text-[var(--pr-text)]"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))
                )}
              </div>
              <div className="flex items-center gap-1.5 pt-1">
                <label htmlFor="sheet-status-select" className="sr-only">
                  Aggiungi stato alterato
                </label>
                <select
                  id="sheet-status-select"
                  value={statusToAdd}
                  onChange={(e) =>
                    setStatusToAdd(e.target.value as StatusAilmentId)
                  }
                  className="pr-input min-w-0 flex-1 py-1 text-xs"
                >
                  {STATUS_LIST.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS_IT[s]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleInflictStatus}
                  className="pr-btn-secondary px-2.5 py-1 text-xs"
                >
                  Applica
                </button>
              </div>
              {statusFeedback && (
                <p className="text-[11px] text-[var(--pr-accent-gold)]">
                  {statusFeedback}
                </p>
              )}
            </div>
          </div>

          {/* Derived Combat Stats Strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Iniziativa Base', value: derived.baseInitiative },
              { label: 'Difesa', value: derived.baseDefense },
              { label: 'Dif. Speciale', value: derived.baseSpDefense },
              { label: 'Pool Schivata', value: `${derived.evasionPool} d6` },
              {
                label: 'Pool Contrasto',
                value: `${derived.clashPhysicalPool}/${derived.clashSpecialPool} d6`,
              },
              {
                label: 'Limite Mosse',
                value: `${(selectedPokemon.knownMoveIds ?? []).length}/${derived.maxKnownMoves}`,
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-3 py-2"
              >
                <div className="text-[11px] text-[var(--pr-text-muted)]">{stat.label}</div>
                <div className="font-mono-num text-sm font-bold text-[var(--pr-text)]">
                  {stat.value}
                </div>
              </div>
            ))}
          </div>

              </div>
            )}
          </div>

    </>
  );
}
