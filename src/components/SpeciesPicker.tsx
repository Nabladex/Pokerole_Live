import { useDeferredValue, useMemo, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { RANK_ORDER } from '../engine';
import {
  compareLocalizedText,
  getLocalizedRankLabel,
  getLocalizedSpeciesName,
  getLocalizedTypeLabel,
  useI18n,
} from '../i18n';
import { getLocalizedSubtreeLangProps } from '../i18n/unlocalizedLang';
import type { PokemonSpecies, PokemonType, RankId, TypeChart } from '../types';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { TypeBadge } from './TypeBadge';

interface SpeciesPickerProps {
  pokedex: PokemonSpecies[];
  typeChart: TypeChart;
  selectedSpeciesId: string;
  onSelect: (species: PokemonSpecies) => void;
  idPrefix: string;
  label?: string;
}

const PAGE_SIZE = 60;

export function SpeciesPicker({
  pokedex,
  typeChart,
  selectedSpeciesId,
  onSelect,
  idPrefix,
  label,
}: SpeciesPickerProps) {
  const { lang, dataOverlayVersion, t } = useI18n();
  const localizedLangProps = getLocalizedSubtreeLangProps(lang);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<PokemonType | ''>('');
  const [rankFilter, setRankFilter] = useState<RankId | ''>('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const deferredQuery = useDeferredValue(query);
  const resolvedLabel = label ?? t('speciesPicker.defaultLabel');

  const typeOptions = useMemo(() => {
    return (Object.keys(typeChart) as PokemonType[]).sort((a, b) =>
      compareLocalizedText(
        getLocalizedTypeLabel(a, lang),
        getLocalizedTypeLabel(b, lang),
        lang,
      ),
    );
  }, [typeChart, lang]);

  const selectedSpecies = useMemo(
    () => pokedex.find((sp) => sp.id === selectedSpeciesId) ?? pokedex[0],
    [pokedex, selectedSpeciesId],
  );

  const filteredSpecies = useMemo(() => {
    void dataOverlayVersion;
    const q = deferredQuery.trim().toLowerCase().replace(/^#/, '');
    return pokedex.filter((sp) => {
      if (typeFilter && !sp.types.includes(typeFilter)) return false;
      if (rankFilter && sp.suggestedRank !== rankFilter) return false;
      if (!q) return true;

      const dexStr = String(sp.dexNumber);
      const dexPadded = dexStr.padStart(3, '0');
      const localizedName = getLocalizedSpeciesName(sp, lang).toLowerCase();
      const nameMatch =
        localizedName.includes(q) || sp.name.toLowerCase().includes(q);
      const dexMatch = dexStr.includes(q) || dexPadded.includes(q);
      const typeMatch = sp.types.some((typeKey) => {
        const localizedType = getLocalizedTypeLabel(typeKey, lang).toLowerCase();
        const canonicalType = typeKey.toLowerCase();
        const italianType = (typeChart[typeKey]?.nameIt ?? '').toLowerCase();
        return (
          localizedType.includes(q) ||
          canonicalType.includes(q) ||
          (italianType.length > 0 && italianType.includes(q))
        );
      });
      return nameMatch || dexMatch || typeMatch;
    });
  }, [
    pokedex,
    typeChart,
    deferredQuery,
    typeFilter,
    rankFilter,
    lang,
    dataOverlayVersion,
  ]);

  const visibleSpecies = useMemo(
    () => filteredSpecies.slice(0, visibleCount),
    [filteredSpecies, visibleCount],
  );

  const hasFilters = Boolean(query || typeFilter || rankFilter);
  const remaining = Math.max(0, filteredSpecies.length - visibleSpecies.length);

  const handleResetFilters = () => {
    setQuery('');
    setTypeFilter('');
    setRankFilter('');
    setVisibleCount(PAGE_SIZE);
  };

  return (
    <div {...localizedLangProps} className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={`${idPrefix}-search`}
          className="text-xs font-semibold text-[var(--pr-text-muted)]"
        >
          {resolvedLabel}
        </label>
        <span className="font-mono-num rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)]">
          {filteredSpecies.length} / {pokedex.length}
        </span>
      </div>

      {selectedSpecies && (
        <div
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-surface-alt)] px-3 py-2"
          style={{
            boxShadow:
              '0 0 0 1px color-mix(in oklab, var(--pr-accent-crimson) 18%, transparent)',
          }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <PokemonSprite
              species={selectedSpecies}
              typeChart={typeChart}
              size="sm"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono-num text-xs text-[var(--pr-text-subtle)]">
                  #{String(selectedSpecies.dexNumber).padStart(3, '0')}
                </span>
                <span className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                  {getLocalizedSpeciesName(selectedSpecies, lang)}
                </span>
              </div>
            </div>
          </div>
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
            {selectedSpecies.types.map((typeKey) => (
              <TypeBadge
                key={typeKey}
                type={typeKey}
                typeChart={typeChart}
                size="sm"
              />
            ))}
            <RankBadge rank={selectedSpecies.suggestedRank} size="sm" />
            <span className="font-mono-num text-[11px] font-medium text-[var(--pr-text-muted)]">
              {t('speciesPicker.hpShort')} {selectedSpecies.baseHp}
            </span>
          </div>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
        <div className="relative sm:col-span-6">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pr-text-subtle)]"
            aria-hidden="true"
          />
          <input
            id={`${idPrefix}-search`}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            placeholder={t('speciesPicker.searchPlaceholder')}
            className="min-h-9 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] py-1.5 pl-8 pr-3 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)] transition-colors focus:border-[var(--pr-accent-teal)]"
          />
        </div>

        <div className="sm:col-span-3">
          <label htmlFor={`${idPrefix}-type`} className="sr-only">
            {t('speciesPicker.filterByType')}
          </label>
          <select
            id={`${idPrefix}-type`}
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as PokemonType | '');
              setVisibleCount(PAGE_SIZE);
            }}
            className="min-h-9 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] transition-colors focus:border-[var(--pr-accent-teal)]"
          >
            <option value="">{t('speciesPicker.allTypes')}</option>
            {typeOptions.map((typeKey) => (
              <option key={typeKey} value={typeKey}>
                {getLocalizedTypeLabel(typeKey, lang)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex gap-1.5 sm:col-span-3">
          <label htmlFor={`${idPrefix}-rank`} className="sr-only">
            {t('speciesPicker.filterBySuggestedRank')}
          </label>
          <select
            id={`${idPrefix}-rank`}
            value={rankFilter}
            onChange={(e) => {
              setRankFilter(e.target.value as RankId | '');
              setVisibleCount(PAGE_SIZE);
            }}
            className="min-h-9 min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] transition-colors focus:border-[var(--pr-accent-teal)]"
          >
            <option value="">{t('speciesPicker.allRanks')}</option>
            {RANK_ORDER.map((r) => (
              <option key={r} value={r}>
                {getLocalizedRankLabel(r, lang)}
              </option>
            ))}
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              aria-label={t('speciesPicker.resetFiltersAria')}
              title={t('speciesPicker.resetFiltersTitle')}
              className="inline-flex min-h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] transition-colors hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Results List */}
      <div
        role="region"
        aria-label={t('speciesPicker.resultsAria')}
        className="max-h-60 space-y-1.5 overflow-y-auto rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-2 sm:max-h-72"
      >
        {filteredSpecies.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-[var(--pr-text-muted)]">
            {t('speciesPicker.emptyResults')}
          </div>
        ) : (
          <>
            {visibleSpecies.map((sp) => {
              const isSelected = sp.id === selectedSpeciesId;
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => onSelect(sp)}
                  aria-pressed={isSelected}
                  className={`picker-item-deferred flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                    isSelected
                      ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-surface-alt)]'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface)] hover:border-[var(--pr-accent-teal)] hover:bg-[var(--pr-surface-hover)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <PokemonSprite
                      species={sp}
                      typeChart={typeChart}
                      size="xs"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-[11px] text-[var(--pr-text-subtle)]">
                          #{String(sp.dexNumber).padStart(3, '0')}
                        </span>
                        <span className="font-display truncate text-xs font-bold text-[var(--pr-text)] sm:text-sm">
                          {getLocalizedSpeciesName(sp, lang)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1 sm:shrink-0">
                    {sp.types.map((typeKey) => (
                      <TypeBadge
                        key={typeKey}
                        type={typeKey}
                        typeChart={typeChart}
                        size="xs"
                      />
                    ))}
                    <RankBadge rank={sp.suggestedRank} size="sm" />
                  </div>
                </button>
              );
            })}

            {remaining > 0 && (
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="min-h-9 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 py-2 text-xs font-semibold text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
              >
                {t('speciesPicker.loadMore', {
                  count: Math.min(PAGE_SIZE, remaining),
                  remaining,
                })}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
