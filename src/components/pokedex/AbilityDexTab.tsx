import { useDeferredValue, useEffect, useId, useMemo, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { ensureAbilityDetails, type GameData } from '../../hooks/useGameData';
import {
  compareLocalizedText,
  getEnDataOverlay,
  getLocalizedAbilityEffect,
  getLocalizedAbilityName,
  getLocalizedSpeciesName,
  useI18n,
} from '../../i18n';
import type { AbilityData, PokemonSpecies } from '../../types';
import { PAGE_SIZE } from './constants';

export interface AbilityDexTabProps {
  data: GameData | null;
  onSelectSpecies: (species: PokemonSpecies) => void;
  initialQuery?: string;
  initialExpandedAbilityId?: string | null;
}

export function AbilityDexTab({
  data,
  onSelectSpecies,
  initialQuery = '',
  initialExpandedAbilityId = null,
}: AbilityDexTabProps) {
  const { t, lang } = useI18n();
  const panelPrefix = useId();
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const deferredSearch = useDeferredValue(searchQuery);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [expandedAbilityId, setExpandedAbilityId] = useState<string | null>(
    initialExpandedAbilityId,
  );
  const [flavorLoading, setFlavorLoading] = useState(false);

  const allAbilities = useMemo(() => data?.abilities ?? [], [data?.abilities]);
  const allSpecies = useMemo(() => data?.pokedex ?? [], [data?.pokedex]);

  useEffect(() => {
    if (!expandedAbilityId || !data) return;
    const expandedAbility = data.abilitiesMap[expandedAbilityId];
    if (expandedAbility && expandedAbility.descriptionIt) return;

    let active = true;
    setFlavorLoading(true);
    ensureAbilityDetails()
      .catch(() => undefined)
      .finally(() => {
        if (active) setFlavorLoading(false);
      });
    return () => {
      active = false;
    };
  }, [expandedAbilityId, data]);

  const speciesByAbility = useMemo(() => {
    const map = new Map<string, PokemonSpecies[]>();
    for (const sp of allSpecies) {
      for (const abilityId of sp.abilities) {
        const list = map.get(abilityId);
        if (list) {
          list.push(sp);
        } else {
          map.set(abilityId, [sp]);
        }
      }
    }
    return map;
  }, [allSpecies]);

  const indexedAbilities = useMemo(() => {
    const sorted = [...allAbilities].sort((a, b) =>
      compareLocalizedText(
        getLocalizedAbilityName(a, lang),
        getLocalizedAbilityName(b, lang),
        lang,
      ),
    );
    return sorted.map((ability) => {
      const localizedName = getLocalizedAbilityName(ability, lang);
      const localizedEffect = getLocalizedAbilityEffect(ability, lang);
      return {
        ability,
        localizedName,
        localizedEffect,
        searchBlob: [
          localizedName,
          ability.name,
          ability.nameIt,
          ability.id,
          localizedEffect,
          ability.effectIt,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
      };
    });
  }, [allAbilities, lang]);

  const filteredAbilities = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const out: Array<{
      ability: AbilityData;
      localizedName: string;
      localizedEffect: string;
    }> = [];
    for (const entry of indexedAbilities) {
      if (q && !entry.searchBlob.includes(q)) continue;
      out.push({
        ability: entry.ability,
        localizedName: entry.localizedName,
        localizedEffect: entry.localizedEffect,
      });
    }
    return out;
  }, [indexedAbilities, deferredSearch]);

  const visibleAbilities = useMemo(
    () => filteredAbilities.slice(0, visibleCount),
    [filteredAbilities, visibleCount],
  );
  const hasMore = visibleCount < filteredAbilities.length;

  if (!data) {
    return (
      <p className="py-8 text-center text-sm text-[var(--pr-text-muted)]">
        {t('pokedex.loadingData')}
      </p>
    );
  }

  const enOverlay = getEnDataOverlay();

  return (
    <div className="space-y-3.5">
      {/* Search Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pr-text-subtle)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            placeholder={t('pokedex.abilityDex.searchPlaceholder')}
            aria-label={t('pokedex.abilityDex.searchAria')}
            className="pr-input min-h-[36px] py-2 pl-8 pr-3 text-xs"
          />
        </div>
        {searchQuery && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setVisibleCount(PAGE_SIZE);
            }}
            className="pr-btn-secondary inline-flex min-h-[36px] shrink-0 items-center gap-1 px-3 py-1.5 text-xs font-semibold"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('pokedex.abilityDex.clearFilter')}</span>
          </button>
        )}
      </div>

      {/* Results count */}
      <p className="text-[11px] text-[var(--pr-text-muted)]">
        {t('pokedex.abilityDex.resultsCount', {
          visible: visibleAbilities.length,
          total: filteredAbilities.length,
        })}
      </p>

      {/* Ability Cards */}
      {filteredAbilities.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] py-8 text-center text-xs text-[var(--pr-text-muted)]">
          {t('pokedex.abilityDex.empty')}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {visibleAbilities.map(
            ({ ability, localizedName, localizedEffect }) => {
              const isExpanded = expandedAbilityId === ability.id;
              const panelId = `${panelPrefix}-${ability.id}`;
              const matchingSpecies = speciesByAbility.get(ability.id) ?? [];
              const flavorText =
                lang === 'en'
                  ? enOverlay.abilities[ability.id]?.description ||
                    ability.descriptionIt ||
                    ''
                  : ability.descriptionIt || '';

              return (
                <article
                  key={ability.id}
                  className={`overflow-hidden rounded-xl border transition-colors ${
                    isExpanded
                      ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-surface)] shadow-sm'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] hover:border-[var(--pr-border-strong)]'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={panelId}
                    onClick={() =>
                      setExpandedAbilityId((cur) =>
                        cur === ability.id ? null : ability.id,
                      )
                    }
                    className="flex min-h-[44px] w-full cursor-pointer items-start justify-between gap-2 px-3 py-2.5 text-left"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-[var(--pr-text)]">
                          {localizedName}
                        </span>
                        <span className="font-mono-num rounded-full border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)]">
                          {matchingSpecies.length}
                        </span>
                      </div>
                      <p
                        className={`text-xs leading-snug text-[var(--pr-text-muted)] ${
                          isExpanded ? '' : 'line-clamp-2'
                        }`}
                      >
                        {localizedEffect || t('pokedex.abilities.noEffect')}
                      </p>
                    </div>
                    <ChevronDown
                      className={`mt-0.5 h-4 w-4 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {isExpanded && (
                    <div
                      id={panelId}
                      className="space-y-2.5 border-t border-[var(--pr-border)] bg-[var(--pr-surface-alt)]/65 px-3 py-2.5 text-xs"
                    >
                      {flavorText && flavorText !== localizedEffect ? (
                        <p className="text-[11px] italic leading-snug text-[var(--pr-text-muted)]">
                          {flavorText}
                        </p>
                      ) : flavorLoading ? (
                        <p className="text-[11px] text-[var(--pr-text-subtle)]">
                          {t('pokedex.abilityDex.loadingFlavor')}
                        </p>
                      ) : null}

                      <div className="space-y-1.5">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]">
                          {t('pokedex.abilityDex.speciesHeading', {
                            count: matchingSpecies.length,
                          })}
                        </p>
                        {matchingSpecies.length === 0 ? (
                          <p className="text-[11px] text-[var(--pr-text-subtle)]">
                            {t('pokedex.abilityDex.noSpecies')}
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {matchingSpecies.map((sp) => (
                              <button
                                key={sp.id}
                                type="button"
                                onClick={() => onSelectSpecies(sp)}
                                className="pr-target-min inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--pr-border-strong)]/60 bg-[var(--pr-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-text)] transition-colors hover:border-[var(--pr-accent-crimson)] hover:bg-[var(--pr-surface-hover)]"
                              >
                                <span className="font-mono-num text-[10px] text-[var(--pr-text-muted)]">
                                  #{String(sp.dexNumber).padStart(3, '0')}
                                </span>
                                <span>{getLocalizedSpeciesName(sp, lang)}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            },
          )}
        </div>
      )}

      {hasMore && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
            className="pr-btn-secondary min-h-[36px] px-5 py-2 text-xs font-bold"
          >
            {t('pokedex.loadMore', {
              step: Math.min(PAGE_SIZE, filteredAbilities.length - visibleCount),
              remaining: filteredAbilities.length - visibleCount,
            })}
          </button>
        </div>
      )}
    </div>
  );
}
