import { useId, useRef, useState } from 'react';
import { Archive, ArrowUpCircle, Pencil, Sparkles, Swords } from 'lucide-react';
import {
  STATUS_LABELS_IT,
  getEffectiveAttributeMax,
  getEffectiveAttributeMin,
  type EvolutionReadinessResult,
  type calculateDerivedStats,
} from '../engine';
import type { GameData } from '../hooks/useGameData';
import type {
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSkillKey,
  PokemonSpecies,
  SocialAttributeKey,
} from '../types';
import { DotTrack } from './DotTrack';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { TypeBadge } from './TypeBadge';
import {
  COREBOOK_CONTEST_COLORS,
  COREBOOK_TYPE_COLORS,
  ContestCategoryIcon,
  HpHeartIcon,
  MoveCategoryIcon,
  PokeballIcon,
  StatDots,
  StatusIcon,
  WillShieldIcon,
} from './icons';

type Derived = ReturnType<typeof calculateDerivedStats>;

const CATEGORY_LABEL: Record<string, string> = {
  Physical: 'Fisica',
  Special: 'Speciale',
  Support: 'Supporto',
};

interface PlayerSummarySheetProps {
  data: GameData;
  pokemon: PokemonInstance;
  species: PokemonSpecies;
  derived: Derived;
  skillLimit: number;
  physicalAttrs: Array<{ key: PhysicalAttributeKey; label: string }>;
  socialAttrs: Array<{ key: SocialAttributeKey; label: string }>;
  skillGroups: Array<{
    title: string;
    items: Array<{ key: PokemonSkillKey; label: string }>;
  }>;
  evolutionReadiness?: EvolutionReadinessResult | null;
  onOpenEvolution?: () => void;
  onDepositToBox?: () => void;
  canDepositToBox?: boolean;
  isInArena?: boolean;
  sendToArenaDisabled?: boolean;
  sendToArenaTitle?: string;
  onSendToArena: () => void;
  onEdit: () => void;
}

export function PlayerSummarySheet({
  data,
  pokemon,
  species,
  derived,
  skillLimit,
  physicalAttrs,
  socialAttrs,
  skillGroups,
  evolutionReadiness,
  onOpenEvolution,
  onDepositToBox,
  canDepositToBox = true,
  isInArena = false,
  sendToArenaDisabled = false,
  sendToArenaTitle,
  onSendToArena,
  onEdit,
}: PlayerSummarySheetProps) {
  const [tab, setTab] = useState<'stats' | 'moves'>('stats');
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const statuses = pokemon.statuses ?? [];
  const knownMoveIds = pokemon.knownMoveIds ?? [];
  const skills = pokemon.skills ?? {};
  const socialAttributes = pokemon.socialAttributes ?? {
    tough: 1,
    cool: 1,
    beauty: 1,
    cute: 1,
    clever: 1,
  };
  const safeMaxHp = Math.max(0, derived.maxHp);
  const clampedHp = Math.min(safeMaxHp, Math.max(0, pokemon.currentHp));
  const ratio =
    safeMaxHp > 0 ? Math.max(0, Math.min(1, clampedHp / safeMaxHp)) : 0;
  const hpColorVar =
    ratio > 0.5
      ? 'var(--pr-hp-high)'
      : ratio >= 0.2
        ? 'var(--pr-hp-mid)'
        : 'var(--pr-hp-low)';
  const ability = data.abilitiesMap[pokemon.abilityId];
  const trainedSkills = skillGroups
    .flatMap((g) => g.items)
    .filter((s) => (skills[s.key] ?? 0) > 0);

  const tabs = [
    { id: 'stats', label: 'Statistiche' },
    { id: 'moves', label: 'Mosse' },
  ] as const;

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft')
      nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    const nextTab = tabs[nextIdx];
    if (!nextTab) return;
    setTab(nextTab.id);
    tabRefs.current[nextIdx]?.focus();
  };

  return (
    <section
      aria-label={`Riepilogo di ${pokemon.nickname}`}
      className="pr-card-editorial"
    >
      <div className="pr-sheet-header">
        <div className="flex min-w-0 items-center gap-2">
          <PokeballIcon
            size={18}
            className="shrink-0 text-[var(--pr-accent-crimson)]"
          />
          <span className="truncate text-sm font-bold tracking-wide text-[var(--pr-text)]">
            Scheda Pokémon
          </span>
          <span className="font-mono-num text-xs font-medium text-[var(--pr-text-muted)]">
            #{String(species.dexNumber).padStart(3, '0')}
          </span>
        </div>
        <RankBadge rank={pokemon.rank} size="sm" showTier />
      </div>

      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <PokemonSprite
              species={species}
              typeChart={data.typeChart}
              size="xl"
            />
            <div className="min-w-0">
              <h2 className="font-display truncate text-2xl font-bold text-[var(--pr-text)]">
                {pokemon.nickname}
              </h2>
              <p className="text-xs text-[var(--pr-text-muted)]">
                <span className="font-mono-num">
                  #{String(species.dexNumber).padStart(3, '0')}
                </span>{' '}
                {species.name}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {species.types.map((t) => (
                  <TypeBadge
                    key={t}
                    type={t}
                    typeChart={data.typeChart}
                    size="sm"
                  />
                ))}
                {pokemon.canGigamax && (
                  <span
                    title="Fattore Gigamax attivo"
                    className="inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider"
                    style={{
                      color: 'var(--pr-accent-crimson)',
                      borderColor:
                        'color-mix(in oklab, var(--pr-accent-crimson) 48%, var(--pr-border))',
                      backgroundColor:
                        'color-mix(in oklab, var(--pr-accent-crimson) 14%, var(--pr-surface))',
                    }}
                  >
                    G-MAX
                  </span>
                )}
                {evolutionReadiness?.isReady && (
                  <span
                    className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold"
                    style={{
                      color: 'var(--pr-accent-violet)',
                      borderColor:
                        'color-mix(in oklab, var(--pr-accent-violet) 50%, var(--pr-border))',
                      backgroundColor:
                        'color-mix(in oklab, var(--pr-accent-violet) 14%, var(--pr-surface))',
                    }}
                  >
                    <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                    Pronto ad evolversi
                  </span>
                )}
              </div>
              {ability && (
                <p className="mt-1.5 text-xs text-[var(--pr-text-muted)]">
                  Abilità:{' '}
                  <strong className="text-[var(--pr-text)]">
                    {ability.nameIt}
                  </strong>
                </p>
              )}
            </div>
          </div>

          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {evolutionReadiness?.isReady && onOpenEvolution && (
              <button
                type="button"
                onClick={onOpenEvolution}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[var(--pr-radius-btn)] border px-3.5 text-sm font-bold transition-colors sm:flex-none"
                style={{
                  color: 'var(--pr-accent-violet)',
                  borderColor:
                    'color-mix(in oklab, var(--pr-accent-violet) 50%, var(--pr-border))',
                  backgroundColor:
                    'color-mix(in oklab, var(--pr-accent-violet) 14%, var(--pr-surface))',
                }}
              >
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                Evolvi
              </button>
            )}
            <button
              type="button"
              disabled={sendToArenaDisabled}
              title={sendToArenaTitle}
              onClick={onSendToArena}
              className="pr-btn-primary min-h-11 flex-1 text-sm disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none"
            >
              <Swords className="h-4 w-4 shrink-0" aria-hidden="true" />
              Invia in Arena
            </button>
            {onDepositToBox && (
              <div className="flex flex-1 flex-col items-stretch gap-0.5 sm:flex-none">
                <button
                  type="button"
                  onClick={onDepositToBox}
                  disabled={!canDepositToBox || isInArena}
                  title={
                    isInArena
                      ? 'In campo in Arena'
                      : !canDepositToBox
                        ? 'Serve almeno 1 Pokémon in squadra'
                        : 'Deposita nel Box PC'
                  }
                  className="pr-btn-secondary min-h-11 text-sm"
                >
                  <Archive
                    className="h-4 w-4 shrink-0 text-[var(--pr-text-muted)]"
                    aria-hidden="true"
                  />
                  Deposita nel Box
                </button>
                {isInArena && (
                  <span className="text-center text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                    In campo in Arena
                  </span>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={onEdit}
              className="pr-btn-secondary min-h-11 flex-1 text-sm sm:flex-none"
            >
              <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
              Modifica / Level Up
              <ArrowUpCircle
                className="h-4 w-4 shrink-0 text-[var(--pr-accent-emerald)]"
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        <div className="pr-panel-inset space-y-2.5 p-3">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span
              className="inline-flex items-center gap-1.5 font-bold"
              style={{ color: hpColorVar }}
            >
              <HpHeartIcon size={15} className="shrink-0" />
              <span>PS</span>
            </span>
            <span className="font-mono-num font-bold text-[var(--pr-text)]">
              {pokemon.currentHp}/{derived.maxHp}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={`PS di ${pokemon.nickname}`}
            aria-valuemin={0}
            aria-valuemax={safeMaxHp}
            aria-valuenow={clampedHp}
            className="pr-hp-track h-2.5"
          >
            <div
              className="pr-hp-fill motion-reduce:transition-none"
              style={{
                width: `${ratio * 100}%`,
                backgroundColor: hpColorVar,
              }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--pr-text-muted)]"
              aria-label={`Forza di Volontà ${pokemon.currentWill} su ${derived.maxWill}`}
            >
              <WillShieldIcon
                size={15}
                className="shrink-0 text-[var(--pr-accent-violet)]"
              />
              <span>PV</span>
              <span className="flex gap-1" aria-hidden="true">
                {Array.from({ length: derived.maxWill }, (_, i) => (
                  <span
                    key={i}
                    className="h-2.5 w-2.5 rounded-full border"
                    style={
                      i < pokemon.currentWill
                        ? {
                            backgroundColor: 'var(--pr-accent-violet)',
                            borderColor: 'var(--pr-accent-violet)',
                          }
                        : {
                            backgroundColor: 'var(--pr-dot-empty)',
                            borderColor: 'var(--pr-dot-limit)',
                          }
                    }
                  />
                ))}
              </span>
              <span className="font-mono-num text-[11px] text-[var(--pr-text)]">
                {pokemon.currentWill}/{derived.maxWill}
              </span>
            </span>
            {statuses.length === 0 ? (
              <span className="text-xs text-[var(--pr-text-subtle)]">
                Nessuno stato alterato
              </span>
            ) : (
              statuses.map((st, idx) => (
                <span
                  key={`${st.id}-${idx}`}
                  className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold"
                  style={{
                    color: 'var(--pr-accent-gold)',
                    borderColor:
                      'color-mix(in oklab, var(--pr-accent-gold) 45%, var(--pr-border))',
                    backgroundColor:
                      'color-mix(in oklab, var(--pr-accent-gold) 14%, var(--pr-surface))',
                  }}
                >
                  <StatusIcon status={st.id} size={13} className="shrink-0" />
                  {STATUS_LABELS_IT[st.id] ?? st.id}
                </span>
              ))
            )}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Sezioni della scheda"
          className="flex border-b border-[var(--pr-border)]"
        >
          {tabs.map((t, idx) => (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`${baseId}-panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              data-summary-tab
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`min-h-11 flex-1 border-b-2 px-4 text-sm font-semibold transition-colors sm:flex-none ${
                tab === t.id
                  ? 'border-[var(--pr-accent-crimson)] text-[var(--pr-text)]'
                  : 'border-transparent text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div
          role="tabpanel"
          id={`${baseId}-panel-stats`}
          aria-labelledby={`${baseId}-tab-stats`}
          hidden={tab !== 'stats'}
          className="space-y-4"
        >
          <div className="space-y-2">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              Attributi
            </h3>
            {physicalAttrs.map(({ key, label }) => (
              <DotTrack
                key={key}
                readOnly
                label={label}
                value={pokemon.attributes[key]}
                min={getEffectiveAttributeMin(pokemon, species, key)}
                max={getEffectiveAttributeMax(species, pokemon.rank, key)}
              />
            ))}
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              Attributi Sociali
            </h3>
            {socialAttrs.map(({ key, label }) => {
              const contestColor = COREBOOK_CONTEST_COLORS[key];
              const value = socialAttributes[key] ?? 1;
              return (
                <div
                  key={key}
                  className="pr-panel-inset flex items-center justify-between gap-3 px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border"
                      style={{
                        color: contestColor,
                        borderColor: `color-mix(in oklab, ${contestColor} 45%, var(--pr-border))`,
                        backgroundColor: `color-mix(in oklab, ${contestColor} 14%, var(--pr-surface))`,
                      }}
                      aria-hidden="true"
                    >
                      <ContestCategoryIcon category={key} size={15} />
                    </span>
                    <div className="min-w-0">
                      <span className="block truncate text-sm font-medium text-[var(--pr-text)]">
                        {label}
                      </span>
                      <div className="mt-1 flex flex-wrap items-center">
                        <StatDots
                          value={Math.min(1, value)}
                          max={5}
                          bonus={Math.max(0, value - 1)}
                          size="sm"
                          ariaLabel={`${label}: ${value} su 5 (base 1)`}
                        />
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-num min-w-[2.5rem] shrink-0 text-center text-sm font-semibold text-[var(--pr-text)]">
                    {value}/5
                  </span>
                </div>
              );
            })}
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              Abilità allenate
            </h3>
            {trainedSkills.length === 0 ? (
              <p className="text-xs text-[var(--pr-text-subtle)]">
                Nessuna abilità allenata.
              </p>
            ) : (
              trainedSkills.map((s) => (
                <DotTrack
                  key={s.key}
                  readOnly
                  label={s.label}
                  value={skills[s.key] ?? 0}
                  min={0}
                  max={skillLimit}
                />
              ))
            )}
            <details className="advanced-disclosure pr-panel-inset">
              <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold text-[var(--pr-text)]">
                Tutte le 12 abilità
              </summary>
              <div className="space-y-2 border-t border-[var(--pr-border)] p-3">
                {skillGroups
                  .flatMap((g) => g.items)
                  .map((s) => (
                    <DotTrack
                      key={s.key}
                      readOnly
                      label={s.label}
                      value={skills[s.key] ?? 0}
                      min={0}
                      max={skillLimit}
                    />
                  ))}
              </div>
            </details>
          </div>
        </div>

        <div
          role="tabpanel"
          id={`${baseId}-panel-moves`}
          aria-labelledby={`${baseId}-tab-moves`}
          hidden={tab !== 'moves'}
        >
          {knownMoveIds.length === 0 ? (
            <p className="text-sm text-[var(--pr-text-muted)]">
              Nessuna mossa conosciuta.
            </p>
          ) : (
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {knownMoveIds.map((id, idx) => {
                const mv = data.movesMap[id];
                if (!mv) {
                  return (
                    <li
                      key={`${id}-${idx}`}
                      className="rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/10 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono-num text-sm font-bold text-[var(--pr-text)]">
                          {id}
                        </span>
                        <span className="shrink-0 rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                          Mossa legacy
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--pr-text-muted)]">
                        ID mossa non presente nel database corrente.
                      </p>
                    </li>
                  );
                }
                const color =
                  COREBOOK_TYPE_COLORS[mv.type] ??
                  data.typeChart[mv.type]?.color ??
                  '#94a3b8';
                return (
                  <li
                    key={`${id}-${idx}`}
                    style={{
                      borderColor: `color-mix(in oklab, ${color} 55%, var(--pr-border))`,
                      backgroundColor: `color-mix(in oklab, ${color} 11%, var(--pr-surface))`,
                    }}
                    className="rounded-xl border p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                          style={{
                            color: `color-mix(in oklab, ${color} 86%, var(--pr-text))`,
                            borderColor: `color-mix(in oklab, ${color} 42%, var(--pr-border))`,
                            backgroundColor: `color-mix(in oklab, ${color} 16%, var(--pr-surface))`,
                          }}
                          title={CATEGORY_LABEL[mv.category] ?? mv.category}
                        >
                          <MoveCategoryIcon category={mv.category} size={14} />
                        </span>
                        <span className="truncate font-bold text-[var(--pr-text)]">
                          {mv.nameIt}
                        </span>
                      </div>
                      <TypeBadge
                        type={mv.type}
                        typeChart={data.typeChart}
                        size="sm"
                      />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--pr-text-muted)]">
                      <span>{CATEGORY_LABEL[mv.category] ?? mv.category}</span>
                      <span className="font-mono-num font-semibold text-[var(--pr-text)]">
                        {mv.category === 'Support'
                          ? 'Supporto'
                          : `Pot. ${mv.power}`}
                      </span>
                      {mv.neverMiss ? (
                        <span className="font-mono-num font-semibold text-[var(--pr-accent-sky)]">
                          Prec. ∞
                        </span>
                      ) : mv.lowAccuracy ? (
                        <span className="font-mono-num font-semibold text-[var(--pr-accent-gold)]">
                          Prec. -{mv.lowAccuracy}
                        </span>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
