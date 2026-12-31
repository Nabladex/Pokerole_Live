import { useId, useMemo, useState, type ReactNode } from 'react';
import { ArrowUpRight, ChevronDown, Sparkles, X } from 'lucide-react';
import type { GameData } from '../../hooks/useGameData';
import {
  getLocalizedAbilityEffect,
  getLocalizedAbilityName,
  getLocalizedAttributeLabel,
  getLocalizedSpeciesDescription,
  getLocalizedSpeciesEvolutionInfo,
  getLocalizedSpeciesName,
  getLocalizedTypeLabel,
  useI18n,
} from '../../i18n';
import type { PokemonSpecies, PokemonType } from '../../types';
import {
  COREBOOK_TYPE_COLORS,
  getContrastTextForHex,
  HpHeartIcon,
  PokeballIcon,
  StatDots,
} from '../icons';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import { PHYSICAL_ATTR_KEYS } from './constants';
import { computeDefensiveMatchups } from './moveFormat';

export interface SpeciesDetailCardProps {
  species: PokemonSpecies;
  data: GameData;
  detailsLoading: boolean;
  learnsetSlot: ReactNode;
  onClose: () => void;
  onOpenAbilityInDex: (abilityId: string, abilityLabel: string) => void;
  onOpenTypeChart: (defenderTypes: readonly PokemonType[]) => void;
  defaultExpandedAbilityId?: string | null;
}

export function SpeciesDetailCard({
  species,
  data,
  detailsLoading,
  learnsetSlot,
  onClose,
  onOpenAbilityInDex,
  onOpenTypeChart,
  defaultExpandedAbilityId = null,
}: SpeciesDetailCardProps) {
  const { t, lang } = useI18n();
  const abilityPanelId = useId();
  const [expandedAbilityId, setExpandedAbilityId] = useState<string | null>(
    defaultExpandedAbilityId,
  );

  const primaryTypeColor =
    COREBOOK_TYPE_COLORS[species.types[0]] ?? '#7D8591';
  const headerInk = getContrastTextForHex(primaryTypeColor);
  const activeSpeciesName = getLocalizedSpeciesName(species, lang);
  const activeSpeciesDescription = getLocalizedSpeciesDescription(species, lang);
  const evolutionInfo = getLocalizedSpeciesEvolutionInfo(species, lang);

  const defensiveMatchups = useMemo(
    () => computeDefensiveMatchups(species.types, data.typeChart),
    [species.types, data.typeChart],
  );

  const activeAbility = expandedAbilityId
    ? data.abilitiesMap[expandedAbilityId]
    : undefined;
  const activeAbilityName = expandedAbilityId
    ? activeAbility
      ? getLocalizedAbilityName(activeAbility, lang)
      : expandedAbilityId
    : '';
  const activeAbilityEffect = activeAbility
    ? getLocalizedAbilityEffect(activeAbility, lang) ||
      t('pokedex.abilities.noEffect')
    : t('pokedex.abilities.noEffect');

  const weaknessChips = [
    ...defensiveMatchups.doubleWeak.map((typeKey) => ({
      typeKey,
      mod: '+2',
    })),
    ...defensiveMatchups.weak.map((typeKey) => ({
      typeKey,
      mod: '+1',
    })),
  ];

  const resistanceChips = [
    ...defensiveMatchups.doubleResist.map((typeKey) => ({
      typeKey,
      mod: '-2',
    })),
    ...defensiveMatchups.resist.map((typeKey) => ({
      typeKey,
      mod: '-1',
    })),
  ];

  return (
    <div className="pr-paper-surface overflow-hidden rounded-xl border-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface)] shadow-md">
      <div
        className="flex items-center justify-between gap-2 px-3.5 py-2"
        style={{
          backgroundColor: primaryTypeColor,
          color: headerInk,
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <PokeballIcon size={16} className="shrink-0 opacity-95" />
          <span className="font-mono-num text-xs font-extrabold opacity-90">
            #{String(species.dexNumber).padStart(3, '0')}
          </span>
          <span className="font-display truncate text-base font-extrabold tracking-tight">
            {activeSpeciesName}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('pokedex.closeDetailAria')}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-black/20 bg-black/15 text-current transition-colors hover:bg-black/25"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3.5 p-4 lg:grid-cols-[185px_minmax(240px,1fr)_minmax(310px,1.25fr)]">
        {/* Col 1 — Sprite, Height/Weight, Flavor */}
        <div className="space-y-2.5">
          <div className="relative flex items-center justify-center rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-3 shadow-2xs">
            <PokeballIcon
              size={16}
              className="absolute left-2 top-2 text-[var(--pr-text-muted)] opacity-75"
            />
            <PokemonSprite
              species={species}
              typeChart={data.typeChart}
              size="xl"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-center">
            <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1.5">
              <p className="text-[9px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('pokedex.height')}
              </p>
              <p className="font-mono-num text-xs font-extrabold text-[var(--pr-text)]">
                {species.heightM}m
              </p>
            </div>
            <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1.5">
              <p className="text-[9px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('pokedex.weight')}
              </p>
              <p className="font-mono-num text-xs font-extrabold text-[var(--pr-text)]">
                {species.weightKg}kg
              </p>
            </div>
          </div>

          {activeSpeciesDescription ? (
            <p className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] p-2.5 text-[11px] leading-snug text-[var(--pr-text-muted)]">
              {activeSpeciesDescription}
            </p>
          ) : detailsLoading ? (
            <p className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] p-2.5 text-[11px] leading-snug text-[var(--pr-text-muted)]">
              {t('pokedex.loadingDescription')}
            </p>
          ) : null}
        </div>

        {/* Col 2 — Attributes, Base HP, Rank, Evolution, Expandable Abilities, Defensive Matchups */}
        <div className="space-y-2.5">
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] p-3">
            {PHYSICAL_ATTR_KEYS.map((key) => {
              const attr = species.attributes[key];
              const label = getLocalizedAttributeLabel(key, lang);
              return (
                <div
                  key={key}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-display w-24 shrink-0 text-[11px] font-extrabold uppercase tracking-wide text-[var(--pr-text)]">
                    {label}
                  </span>
                  <div className="shrink-0 whitespace-nowrap">
                    <StatDots
                      value={attr.min}
                      max={attr.max}
                      size="xs"
                      ariaLabel={t('pokedex.statDotsAria', {
                        label,
                        min: attr.min,
                        max: attr.max,
                      })}
                    />
                  </div>
                  <span className="font-mono-num w-8 shrink-0 text-right text-[10px] font-bold text-[var(--pr-text-muted)]">
                    {attr.min}/{attr.max}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-[88px_1fr] gap-2">
            <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-2 text-center">
              <span className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]">
                <HpHeartIcon size={11} className="text-[var(--pr-pokedex-red)]" />
                {t('pokedex.baseHp')}
              </span>
              <span className="font-display text-2xl font-extrabold leading-tight text-[var(--pr-text)]">
                {species.baseHp}
              </span>
            </div>
            <div className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-2 text-center">
              <span className="text-[9px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('pokedex.suggestedRank')}
              </span>
              <RankBadge rank={species.suggestedRank} size="sm" />
            </div>
          </div>

          <div className="flex flex-wrap gap-1">
            {species.types.map((typeKey) => (
              <TypeBadge
                key={typeKey}
                type={typeKey}
                typeChart={data.typeChart}
                size="sm"
              />
            ))}
          </div>

          {/* Evolution Note Card */}
          {evolutionInfo && (
            <div className="flex items-start gap-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2 text-xs">
              <Sparkles
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-emerald-text)]"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[9px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  {t('pokedex.evolution.label')}
                </p>
                <p className="font-medium leading-snug text-[var(--pr-text)]">
                  {evolutionInfo}
                </p>
              </div>
            </div>
          )}

          {/* Expandable Abilities Section */}
          {species.abilities.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[9px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  {t('pokedex.abilities')}
                </p>
                <span className="text-[10px] text-[var(--pr-text-subtle)]">
                  {t('pokedex.abilities.toggleHint')}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {species.abilities.map((abilityId) => {
                  const ability = data.abilitiesMap[abilityId];
                  const abilityName = ability
                    ? getLocalizedAbilityName(ability, lang)
                    : abilityId;
                  const isOpen = expandedAbilityId === abilityId;
                  return (
                    <button
                      key={abilityId}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={isOpen ? abilityPanelId : undefined}
                      onClick={() =>
                        setExpandedAbilityId((cur) =>
                          cur === abilityId ? null : abilityId,
                        )
                      }
                      className={`pr-target-min inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                        isOpen
                          ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)] shadow-xs'
                          : 'border-[var(--pr-border-strong)]/60 bg-[var(--pr-surface)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                      }`}
                    >
                      <span>{abilityName}</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>

              {expandedAbilityId && (
                <div
                  id={abilityPanelId}
                  className="space-y-2 rounded-lg border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] p-2.5 text-[11px] text-[var(--pr-text)]"
                >
                  <p className="leading-snug">{activeAbilityEffect}</p>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenAbilityInDex(expandedAbilityId, activeAbilityName)
                    }
                    className="pr-target-min inline-flex min-h-[36px] items-center gap-1 rounded-md border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-surface)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                  >
                    <span>{t('pokedex.abilities.openInDex')}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Compact Defensive Matchup Strip */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--pr-accent-crimson-text)]">
                  {t('pokedex.matchup.weaknesses')}
                </p>
                {weaknessChips.length > 0 ? (
                  <p className="text-[11px] font-medium leading-snug text-[var(--pr-text)]">
                    {weaknessChips
                      .map(
                        ({ typeKey, mod }) =>
                          `${getLocalizedTypeLabel(typeKey, lang)} (${mod})`,
                      )
                      .join(', ')}
                  </p>
                ) : (
                  <p className="text-[11px] text-[var(--pr-text-muted)]">
                    {t('pokedex.matchup.none')}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => onOpenTypeChart(species.types)}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
              >
                <span>{t('pokedex.matchup.openTypeChart')}</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {(resistanceChips.length > 0 ||
              defensiveMatchups.immune.length > 0) && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-[var(--pr-border)] pt-1.5 text-[11px]">
                {resistanceChips.length > 0 && (
                  <p className="text-[var(--pr-text-muted)]">
                    <span className="font-bold text-[var(--pr-accent-emerald-text)]">
                      {t('pokedex.matchup.resistances')}:{' '}
                    </span>
                    {resistanceChips
                      .map(
                        ({ typeKey, mod }) =>
                          `${getLocalizedTypeLabel(typeKey, lang)} (${mod})`,
                      )
                      .join(', ')}
                  </p>
                )}
                {defensiveMatchups.immune.length > 0 && (
                  <p className="text-[var(--pr-text-muted)]">
                    <span className="font-bold text-[var(--pr-accent-sky-text)]">
                      {t('pokedex.matchup.immunities')}:{' '}
                    </span>
                    {defensiveMatchups.immune
                      .map((typeKey) => getLocalizedTypeLabel(typeKey, lang))
                      .join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Col 3 — Interactive Learnset Table */}
        {learnsetSlot}
      </div>
    </div>
  );
}
