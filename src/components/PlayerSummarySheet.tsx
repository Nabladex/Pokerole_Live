import { useId, useState } from 'react';
import { Archive, ArrowUpCircle, Heart, Pencil, Sparkles, Swords } from 'lucide-react';
import {
  RANK_CONFIGS,
  STATUS_LABELS_IT,
  getEffectiveAttributeMax,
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
  onSendToArena,
  onEdit,
}: PlayerSummarySheetProps) {
  const [tab, setTab] = useState<'stats' | 'moves'>('stats');
  const baseId = useId();
  const ratio =
    derived.maxHp > 0
      ? Math.max(0, Math.min(1, pokemon.currentHp / derived.maxHp))
      : 0;
  const barColor =
    ratio > 0.5 ? 'bg-emerald-500' : ratio >= 0.2 ? 'bg-amber-400' : 'bg-red-500';
  const ability = data.abilitiesMap[pokemon.abilityId];
  const trainedSkills = skillGroups
    .flatMap((g) => g.items)
    .filter((s) => (pokemon.skills[s.key] ?? 0) > 0);

  const tabs = [
    { id: 'stats', label: 'Statistiche' },
    { id: 'moves', label: 'Mosse' },
  ] as const;

  return (
    <section
      aria-label={`Riepilogo di ${pokemon.nickname}`}
      className="space-y-4 rounded-2xl border border-[#283142] bg-[#151922] p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <PokemonSprite
            species={species}
            typeChart={data.typeChart}
            size="xl"
          />
          <div className="min-w-0">
            <h2 className="font-display truncate text-2xl font-bold text-slate-100">
              {pokemon.nickname}
            </h2>
            <p className="text-xs text-slate-400">
              #{String(species.dexNumber).padStart(3, '0')} {species.name}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {species.types.map((t) => (
                <TypeBadge
                  key={t}
                  type={t}
                  typeChart={data.typeChart}
                  size="sm"
                />
              ))}
              <RankBadge rank={pokemon.rank} />
              <span className="text-xs text-slate-400">
                {RANK_CONFIGS[pokemon.rank].nameIt}
              </span>
              {pokemon.canGigamax && (
                <span
                  title="Fattore Gigamax attivo"
                  className="inline-flex items-center rounded-md border border-rose-500/50 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider text-rose-300"
                >
                  G-MAX
                </span>
              )}
              {evolutionReadiness?.isReady && (
                <span className="inline-flex items-center gap-1 rounded-md border border-purple-400/50 bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-200">
                  ✨ Pronto ad evolversi
                </span>
              )}
            </div>
            {ability && (
              <p className="mt-1 text-xs text-slate-400">
                Abilità:{' '}
                <strong className="text-slate-200">{ability.nameIt}</strong>
              </p>
            )}
          </div>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {evolutionReadiness?.isReady && onOpenEvolution && (
            <button
              type="button"
              onClick={onOpenEvolution}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-purple-400/50 bg-purple-500/20 px-3.5 text-sm font-bold text-purple-100 hover:bg-purple-500/30 sm:flex-none"
            >
              <Sparkles className="h-4 w-4 text-purple-300" aria-hidden="true" />
              Evolvi
            </button>
          )}
          <button
            type="button"
            onClick={onSendToArena}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#e5484d] px-4 text-sm font-bold text-white hover:bg-[#f2555a] sm:flex-none"
          >
            <Swords className="h-4 w-4" aria-hidden="true" />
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
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-3.5 text-sm font-semibold text-slate-100 hover:bg-[#262f40] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Archive className="h-4 w-4 text-slate-300" aria-hidden="true" />
                Deposita nel Box
              </button>
              {isInArena && (
                <span className="text-center text-[10px] font-semibold text-amber-300">
                  In campo in Arena
                </span>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-4 text-sm font-semibold text-slate-100 hover:bg-[#262f40] sm:flex-none"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Modifica / Level Up
            <ArrowUpCircle className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-bold text-slate-300">PS</span>
          <span className="font-mono-num font-bold text-slate-100">
            {pokemon.currentHp}/{derived.maxHp}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={`PS di ${pokemon.nickname}`}
          aria-valuemin={0}
          aria-valuemax={derived.maxHp}
          aria-valuenow={pokemon.currentHp}
          className="h-3 overflow-hidden rounded-full bg-[#0d1015] ring-1 ring-[#303a4f]"
        >
          <div
            className={`h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none ${barColor}`}
            style={{ width: `${ratio * 100}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span
            className="flex items-center gap-1.5 text-xs text-slate-300"
            aria-label={`Forza di Volontà ${pokemon.currentWill} su ${derived.maxWill}`}
          >
            <Heart className="h-3.5 w-3.5 text-pink-400" aria-hidden="true" />
            <span className="flex gap-0.5" aria-hidden="true">
              {Array.from({ length: derived.maxWill }, (_, i) => (
                <span
                  key={i}
                  className={`h-2.5 w-2.5 rounded-full ${i < pokemon.currentWill ? 'bg-pink-400' : 'bg-[#303a4f]'}`}
                />
              ))}
            </span>
          </span>
          {pokemon.statuses.length === 0 ? (
            <span className="text-xs text-slate-500">Nessuno stato alterato</span>
          ) : (
            pokemon.statuses.map((st) => (
              <span
                key={st.id}
                className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-200"
              >
                {STATUS_LABELS_IT[st.id]}
              </span>
            ))
          )}
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Sezioni della scheda"
        className="flex border-b border-[#283142]"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${baseId}-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`${baseId}-panel-${t.id}`}
            data-summary-tab
            onClick={() => setTab(t.id)}
            className={`min-h-11 flex-1 border-b-2 px-4 text-sm font-semibold sm:flex-none ${
              tab === t.id
                ? 'border-[#e5484d] text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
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
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Attributi
          </h3>
          {physicalAttrs.map(({ key, label }) => (
            <DotTrack
              key={key}
              readOnly
              label={label}
              value={pokemon.attributes[key]}
              min={species.attributes[key].min}
              max={getEffectiveAttributeMax(species, pokemon.rank, key)}
            />
          ))}
        </div>
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Attributi Sociali
          </h3>
          {socialAttrs.map(({ key, label }) => (
            <DotTrack
              key={key}
              readOnly
              label={label}
              value={pokemon.socialAttributes[key]}
              min={1}
              max={5}
            />
          ))}
        </div>
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Abilità allenate
          </h3>
          {trainedSkills.length === 0 ? (
            <p className="text-xs text-slate-500">Nessuna abilità allenata.</p>
          ) : (
            trainedSkills.map((s) => (
              <DotTrack
                key={s.key}
                readOnly
                label={s.label}
                value={pokemon.skills[s.key] ?? 0}
                min={0}
                max={skillLimit}
              />
            ))
          )}
          <details className="advanced-disclosure rounded-lg border border-[#283142] bg-[#10141c]">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold text-slate-300">
              Tutte le 12 abilità
            </summary>
            <div className="space-y-2 border-t border-[#283142] p-3">
              {skillGroups
                .flatMap((g) => g.items)
                .map((s) => (
                  <DotTrack
                    key={s.key}
                    readOnly
                    label={s.label}
                    value={pokemon.skills[s.key] ?? 0}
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
        {pokemon.knownMoveIds.length === 0 ? (
          <p className="text-sm text-slate-400">Nessuna mossa conosciuta.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {pokemon.knownMoveIds.map((id) => {
              const mv = data.movesMap[id];
              if (!mv) return null;
              const color = data.typeChart[mv.type]?.color ?? '#94a3b8';
              return (
                <li
                  key={id}
                  style={{ borderColor: color, backgroundColor: `${color}1f` }}
                  className="rounded-xl border-2 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-50">{mv.nameIt}</span>
                    <TypeBadge type={mv.type} typeChart={data.typeChart} size="sm" />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-300">
                    {CATEGORY_LABEL[mv.category] ?? mv.category} •{' '}
                    {mv.category === 'Support' ? 'Supporto' : `Potenza ${mv.power}`}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
