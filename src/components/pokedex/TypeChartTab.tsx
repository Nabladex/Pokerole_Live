import { useId, useMemo, useState } from 'react';
import { Shield, Swords } from 'lucide-react';
import type { GameData } from '../../hooks/useGameData';
import { getLocalizedTypeLabel, useI18n } from '../../i18n';
import type { PokemonType } from '../../types';
import { TypeBadge } from '../TypeBadge';
import { POKEMON_TYPES } from './constants';
import {
  calculateAdditiveTypeEffectiveness,
  computeDefensiveMatchups,
  computeOffensiveMatchups,
} from './moveFormat';

export interface TypeChartTabProps {
  data: GameData | null;
  initialDefenders?: readonly PokemonType[];
}

export function TypeChartTab({ data, initialDefenders }: TypeChartTabProps) {
  const { t, lang } = useI18n();
  const attackerId = useId();
  const def1Id = useId();
  const def2Id = useId();
  const browserSelectId = useId();

  const [attackerType, setAttackerType] = useState<PokemonType>('Grass');
  const [defenderType1, setDefenderType1] = useState<PokemonType>(
    initialDefenders?.[0] ?? 'Water',
  );
  const [defenderType2, setDefenderType2] = useState<PokemonType | ''>(
    initialDefenders ? (initialDefenders[1] ?? '') : 'Ground',
  );
  const [inspectedType, setInspectedType] = useState<PokemonType>(
    initialDefenders?.[0] ?? 'Grass',
  );

  const activeDefenders = useMemo<PokemonType[]>(() => {
    if (defenderType2 && defenderType2 !== defenderType1) {
      return [defenderType1, defenderType2];
    }
    return [defenderType1];
  }, [defenderType1, defenderType2]);

  const matchupResult = useMemo(() => {
    if (!data) return null;
    return calculateAdditiveTypeEffectiveness(
      attackerType,
      activeDefenders,
      data.typeChart,
    );
  }, [attackerType, activeDefenders, data]);

  const defenderProfile = useMemo(() => {
    if (!data) return null;
    return computeDefensiveMatchups(activeDefenders, data.typeChart);
  }, [activeDefenders, data]);

  const inspectedDefense = useMemo(() => {
    if (!data) return null;
    return computeDefensiveMatchups([inspectedType], data.typeChart);
  }, [inspectedType, data]);

  const inspectedOffense = useMemo(() => {
    if (!data) return null;
    return computeOffensiveMatchups(inspectedType, data.typeChart);
  }, [inspectedType, data]);

  if (!data) {
    return (
      <p className="py-8 text-center text-sm text-[var(--pr-text-muted)]">
        {t('pokedex.loadingData')}
      </p>
    );
  }

  const modifierBadgeText = matchupResult
    ? matchupResult.immune
      ? t('pokedex.typeChart.immune')
      : matchupResult.modifier > 0
        ? `+${matchupResult.modifier}`
        : `${matchupResult.modifier}`
    : '0';

  const resultLabel = matchupResult
    ? matchupResult.immune
      ? t('pokedex.typeChart.result.immune')
      : matchupResult.modifier === 2
        ? t('pokedex.typeChart.result.plus2')
        : matchupResult.modifier === 1
          ? t('pokedex.typeChart.result.plus1')
          : matchupResult.modifier === -1
            ? t('pokedex.typeChart.result.minus1')
            : matchupResult.modifier === -2
              ? t('pokedex.typeChart.result.minus2')
              : t('pokedex.typeChart.result.zero')
    : '';

  const resultColorClass = matchupResult
    ? matchupResult.immune
      ? 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
      : matchupResult.modifier > 0
        ? 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
        : matchupResult.modifier < 0
          ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
          : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)]'
    : '';

  const defenderSummaryLabel = activeDefenders
    .map((typeKey) => getLocalizedTypeLabel(typeKey, lang))
    .join(' / ');

  return (
    <div className="space-y-4">
      {/* Corebook v3.0 Additive Rule Note */}
      <p className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3.5 py-2.5 text-xs leading-snug text-[var(--pr-text-muted)]">
        {t('pokedex.typeChart.ruleNote')}
      </p>

      {/* Interactive Attacker vs Defender Calculator */}
      <section className="space-y-3 rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-3.5 shadow-xs">
        <h3 className="font-display flex items-center gap-1.5 text-sm font-extrabold text-[var(--pr-text)]">
          <Swords className="h-4 w-4 text-[var(--pr-accent-crimson-text)]" aria-hidden="true" />
          <span>{t('pokedex.typeChart.calculatorTitle')}</span>
        </h3>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="space-y-1">
            <label
              htmlFor={attackerId}
              className="block text-[10px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]"
            >
              {t('pokedex.typeChart.attackerLabel')}
            </label>
            <select
              id={attackerId}
              value={attackerType}
              onChange={(e) => setAttackerType(e.target.value as PokemonType)}
              className="pr-input min-h-[36px] py-2 text-xs font-semibold"
            >
              {POKEMON_TYPES.map((typeKey) => (
                <option key={typeKey} value={typeKey}>
                  {getLocalizedTypeLabel(typeKey, lang)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor={def1Id}
              className="block text-[10px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]"
            >
              {t('pokedex.typeChart.defender1Label')}
            </label>
            <select
              id={def1Id}
              value={defenderType1}
              onChange={(e) => {
                const next = e.target.value as PokemonType;
                setDefenderType1(next);
                if (defenderType2 === next) setDefenderType2('');
              }}
              className="pr-input min-h-[36px] py-2 text-xs font-semibold"
            >
              {POKEMON_TYPES.map((typeKey) => (
                <option key={typeKey} value={typeKey}>
                  {getLocalizedTypeLabel(typeKey, lang)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor={def2Id}
              className="block text-[10px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]"
            >
              {t('pokedex.typeChart.defender2Label')}
            </label>
            <select
              id={def2Id}
              value={defenderType2}
              onChange={(e) =>
                setDefenderType2(e.target.value as PokemonType | '')
              }
              className="pr-input min-h-[36px] py-2 text-xs font-semibold"
            >
              <option value="">{t('pokedex.typeChart.noneOption')}</option>
              {POKEMON_TYPES.filter((typeKey) => typeKey !== defenderType1).map(
                (typeKey) => (
                  <option key={typeKey} value={typeKey}>
                    {getLocalizedTypeLabel(typeKey, lang)}
                  </option>
                ),
              )}
            </select>
          </div>
        </div>

        {/* Result Banner */}
        <output
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-3 ${resultColorClass}`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <TypeBadge
              type={attackerType}
              typeChart={data.typeChart}
              size="sm"
            />
            <span className="text-xs font-bold opacity-75">→</span>
            {activeDefenders.map((typeKey) => (
              <TypeBadge
                key={typeKey}
                type={typeKey}
                typeChart={data.typeChart}
                size="sm"
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono-num rounded-lg border border-current/30 bg-[var(--pr-surface)]/80 px-2.5 py-1 text-sm font-extrabold">
              {modifierBadgeText}
            </span>
            <span className="text-xs font-bold">{resultLabel}</span>
          </div>
        </output>

        {/* Full Defensive Profile for Selected Defender(s) */}
        {defenderProfile && (
          <div className="space-y-2 border-t border-[var(--pr-border)] pt-3">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]">
              {t('pokedex.typeChart.defenderSummaryTitle', {
                types: defenderSummaryLabel,
              })}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {defenderProfile.doubleWeak.length > 0 && (
                <div className="rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-chip-crimson-bg)] p-2.5">
                  <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--pr-accent-crimson-text)]">
                    {t('pokedex.typeChart.doubleWeak')}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {defenderProfile.doubleWeak.map((typeKey) => (
                      <TypeBadge
                        key={typeKey}
                        type={typeKey}
                        typeChart={data.typeChart}
                        size="xs"
                      />
                    ))}
                  </div>
                </div>
              )}

              {defenderProfile.weak.length > 0 && (
                <div className="rounded-lg border border-[var(--pr-accent-crimson)]/30 bg-[var(--pr-surface-alt)] p-2.5">
                  <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--pr-accent-crimson-text)]">
                    {t('pokedex.typeChart.weak')}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {defenderProfile.weak.map((typeKey) => (
                      <TypeBadge
                        key={typeKey}
                        type={typeKey}
                        typeChart={data.typeChart}
                        size="xs"
                      />
                    ))}
                  </div>
                </div>
              )}

              {defenderProfile.resist.length > 0 && (
                <div className="rounded-lg border border-[var(--pr-accent-emerald)]/30 bg-[var(--pr-surface-alt)] p-2.5">
                  <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--pr-accent-emerald-text)]">
                    {t('pokedex.typeChart.resist')}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {defenderProfile.resist.map((typeKey) => (
                      <TypeBadge
                        key={typeKey}
                        type={typeKey}
                        typeChart={data.typeChart}
                        size="xs"
                      />
                    ))}
                  </div>
                </div>
              )}

              {defenderProfile.doubleResist.length > 0 && (
                <div className="rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] p-2.5">
                  <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--pr-accent-emerald-text)]">
                    {t('pokedex.typeChart.doubleResist')}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {defenderProfile.doubleResist.map((typeKey) => (
                      <TypeBadge
                        key={typeKey}
                        type={typeKey}
                        typeChart={data.typeChart}
                        size="xs"
                      />
                    ))}
                  </div>
                </div>
              )}

              {defenderProfile.immune.length > 0 && (
                <div className="rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] p-2.5">
                  <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--pr-accent-sky-text)]">
                    {t('pokedex.typeChart.immune')}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {defenderProfile.immune.map((typeKey) => (
                      <TypeBadge
                        key={typeKey}
                        type={typeKey}
                        typeChart={data.typeChart}
                        size="xs"
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Mobile-Friendly Per-Type Reference Browser */}
      <section className="space-y-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display flex items-center gap-1.5 text-sm font-extrabold text-[var(--pr-text)]">
            <Shield className="h-4 w-4 text-[var(--pr-accent-emerald-text)]" aria-hidden="true" />
            <span>{t('pokedex.typeChart.browserTitle')}</span>
          </h3>
          <select
            id={browserSelectId}
            aria-label={t('pokedex.typeChart.selectTypeAria')}
            value={inspectedType}
            onChange={(e) => setInspectedType(e.target.value as PokemonType)}
            className="pr-input min-h-[36px] w-auto py-1.5 text-xs font-semibold sm:hidden"
          >
            {POKEMON_TYPES.map((typeKey) => (
              <option key={typeKey} value={typeKey}>
                {getLocalizedTypeLabel(typeKey, lang)}
              </option>
            ))}
          </select>
        </div>

        {/* Type Selector Chips (desktop/tablet + accessible on mobile too) */}
        <div className="hidden flex-wrap gap-1.5 sm:flex">
          {POKEMON_TYPES.map((typeKey) => {
            const isActive = inspectedType === typeKey;
            return (
              <button
                key={typeKey}
                type="button"
                aria-pressed={isActive}
                onClick={() => setInspectedType(typeKey)}
                className={`pr-target-min min-h-[36px] rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                  isActive
                    ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-xs'
                    : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                }`}
              >
                {getLocalizedTypeLabel(typeKey, lang)}
              </button>
            );
          })}
        </div>

        {inspectedDefense && inspectedOffense && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {/* Defending Breakdown */}
            <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] p-3">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--pr-text)]">
                {t('pokedex.typeChart.defensiveHeading')}
              </p>

              <div className="space-y-2 text-xs">
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase text-[var(--pr-accent-crimson-text)]">
                    {t('pokedex.typeChart.weak')}
                  </p>
                  {inspectedDefense.weak.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {inspectedDefense.weak.map((typeKey) => (
                        <TypeBadge
                          key={typeKey}
                          type={typeKey}
                          typeChart={data.typeChart}
                          size="xs"
                        />
                      ))}
                    </div>
                  ) : (
                    <span className="text-[11px] text-[var(--pr-text-muted)]">
                      {t('pokedex.matchup.none')}
                    </span>
                  )}
                </div>

                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase text-[var(--pr-accent-emerald-text)]">
                    {t('pokedex.typeChart.resist')}
                  </p>
                  {inspectedDefense.resist.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {inspectedDefense.resist.map((typeKey) => (
                        <TypeBadge
                          key={typeKey}
                          type={typeKey}
                          typeChart={data.typeChart}
                          size="xs"
                        />
                      ))}
                    </div>
                  ) : (
                    <span className="text-[11px] text-[var(--pr-text-muted)]">
                      {t('pokedex.matchup.none')}
                    </span>
                  )}
                </div>

                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase text-[var(--pr-accent-sky-text)]">
                    {t('pokedex.typeChart.immune')}
                  </p>
                  {inspectedDefense.immune.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {inspectedDefense.immune.map((typeKey) => (
                        <TypeBadge
                          key={typeKey}
                          type={typeKey}
                          typeChart={data.typeChart}
                          size="xs"
                        />
                      ))}
                    </div>
                  ) : (
                    <span className="text-[11px] text-[var(--pr-text-muted)]">
                      {t('pokedex.matchup.none')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Attacking Breakdown */}
            <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] p-3">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--pr-text)]">
                {t('pokedex.typeChart.offensiveHeading')}
              </p>

              <div className="space-y-2 text-xs">
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase text-[var(--pr-accent-crimson-text)]">
                    {t('pokedex.typeChart.superEffectiveAgainst')}
                  </p>
                  {inspectedOffense.superEffective.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {inspectedOffense.superEffective.map((typeKey) => (
                        <TypeBadge
                          key={typeKey}
                          type={typeKey}
                          typeChart={data.typeChart}
                          size="xs"
                        />
                      ))}
                    </div>
                  ) : (
                    <span className="text-[11px] text-[var(--pr-text-muted)]">
                      {t('pokedex.matchup.none')}
                    </span>
                  )}
                </div>

                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase text-[var(--pr-accent-emerald-text)]">
                    {t('pokedex.typeChart.notVeryEffectiveAgainst')}
                  </p>
                  {inspectedOffense.notVeryEffective.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {inspectedOffense.notVeryEffective.map((typeKey) => (
                        <TypeBadge
                          key={typeKey}
                          type={typeKey}
                          typeChart={data.typeChart}
                          size="xs"
                        />
                      ))}
                    </div>
                  ) : (
                    <span className="text-[11px] text-[var(--pr-text-muted)]">
                      {t('pokedex.matchup.none')}
                    </span>
                  )}
                </div>

                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase text-[var(--pr-accent-sky-text)]">
                    {t('pokedex.typeChart.noEffectAgainst')}
                  </p>
                  {inspectedOffense.noEffect.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {inspectedOffense.noEffect.map((typeKey) => (
                        <TypeBadge
                          key={typeKey}
                          type={typeKey}
                          typeChart={data.typeChart}
                          size="xs"
                        />
                      ))}
                    </div>
                  ) : (
                    <span className="text-[11px] text-[var(--pr-text-muted)]">
                      {t('pokedex.matchup.none')}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
