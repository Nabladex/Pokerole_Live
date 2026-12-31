import { useDeferredValue, useEffect, useId, useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { ensureMoveDetails, type GameData } from '../../hooks/useGameData';
import {
  compareLocalizedText,
  getEnDataOverlay,
  getLocalizedMoveCategoryLabel,
  getLocalizedMoveEffect,
  getLocalizedMoveName,
  getLocalizedTypeLabel,
  useI18n,
} from '../../i18n';
import type { MoveCategory, MoveData, PokemonType } from '../../types';
import { MoveCategoryIcon } from '../icons';
import { TypeBadge } from '../TypeBadge';
import { MOVE_CATEGORIES, PAGE_SIZE, POKEMON_TYPES } from './constants';
import {
  formatAccuracyPool,
  formatDamagePool,
  formatMoveTarget,
  getMoveSpecialTags,
} from './moveFormat';

export interface MoveDexTabProps {
  data: GameData | null;
  defaultExpandedMoveId?: string | null;
}

export function MoveDexTab({
  data,
  defaultExpandedMoveId = null,
}: MoveDexTabProps) {
  const { t, lang } = useI18n();
  const panelPrefix = useId();
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [typeFilter, setTypeFilter] = useState<PokemonType | ''>('');
  const [categoryFilter, setCategoryFilter] = useState<MoveCategory | ''>('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [expandedMoveId, setExpandedMoveId] = useState<string | null>(
    defaultExpandedMoveId,
  );
  const [flavorLoading, setFlavorLoading] = useState(false);

  const allMoves = useMemo(() => data?.moves ?? [], [data?.moves]);

  useEffect(() => {
    if (!expandedMoveId || !data) return;
    const expandedMove = data.movesMap[expandedMoveId];
    if (expandedMove && expandedMove.flavorIt !== undefined) return;

    let active = true;
    setFlavorLoading(true);
    ensureMoveDetails()
      .catch(() => undefined)
      .finally(() => {
        if (active) setFlavorLoading(false);
      });
    return () => {
      active = false;
    };
  }, [expandedMoveId, data]);

  const indexedMoves = useMemo(() => {
    const sorted = [...allMoves].sort((a, b) =>
      compareLocalizedText(
        getLocalizedMoveName(a, lang),
        getLocalizedMoveName(b, lang),
        lang,
      ),
    );
    return sorted.map((move) => {
      const localizedName = getLocalizedMoveName(move, lang);
      const localizedEffect = getLocalizedMoveEffect(move, lang);
      return {
        move,
        localizedName,
        localizedEffect,
        searchBlob: [
          localizedName,
          move.name,
          move.nameIt,
          move.id,
          localizedEffect,
          move.effectIt,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
      };
    });
  }, [allMoves, lang]);

  const filteredMoves = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const out: Array<{
      move: MoveData;
      localizedName: string;
      localizedEffect: string;
    }> = [];
    for (const entry of indexedMoves) {
      if (typeFilter && entry.move.type !== typeFilter) continue;
      if (categoryFilter && entry.move.category !== categoryFilter) continue;
      if (q && !entry.searchBlob.includes(q)) continue;
      out.push({
        move: entry.move,
        localizedName: entry.localizedName,
        localizedEffect: entry.localizedEffect,
      });
    }
    return out;
  }, [indexedMoves, typeFilter, categoryFilter, deferredSearch]);

  const visibleMoves = useMemo(
    () => filteredMoves.slice(0, visibleCount),
    [filteredMoves, visibleCount],
  );
  const hasMore = visibleCount < filteredMoves.length;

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
      {/* Search & Filters */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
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
            placeholder={t('pokedex.moveDex.searchPlaceholder')}
            aria-label={t('pokedex.moveDex.searchAria')}
            className="pr-input min-h-[36px] py-2 pl-8 pr-3 text-xs"
          />
        </div>

        <select
          aria-label={t('pokedex.typeFilterAria')}
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as PokemonType | '');
            setVisibleCount(PAGE_SIZE);
          }}
          className="pr-input min-h-[36px] py-2 text-xs"
        >
          <option value="">{t('pokedex.allTypes')}</option>
          {POKEMON_TYPES.map((typeKey) => (
            <option key={typeKey} value={typeKey}>
              {getLocalizedTypeLabel(typeKey, lang)}
            </option>
          ))}
        </select>

        <select
          aria-label={t('pokedex.moveDex.categoryFilterAria')}
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value as MoveCategory | '');
            setVisibleCount(PAGE_SIZE);
          }}
          className="pr-input min-h-[36px] py-2 text-xs"
        >
          <option value="">{t('pokedex.moveDex.allCategories')}</option>
          {MOVE_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {getLocalizedMoveCategoryLabel(category, lang)}
            </option>
          ))}
        </select>
      </div>

      {/* Results count */}
      <p className="text-[11px] text-[var(--pr-text-muted)]">
        {t('pokedex.moveDex.resultsCount', {
          visible: visibleMoves.length,
          total: filteredMoves.length,
        })}
      </p>

      {/* Move Cards */}
      {filteredMoves.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] py-8 text-center text-xs text-[var(--pr-text-muted)]">
          {t('pokedex.moveDex.empty')}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {visibleMoves.map(({ move, localizedName, localizedEffect }) => {
            const isExpanded = expandedMoveId === move.id;
            const panelId = `${panelPrefix}-${move.id}`;
            const categoryLabel = getLocalizedMoveCategoryLabel(
              move.category,
              lang,
            );
            const tags = getMoveSpecialTags(move, t);
            const flavorText =
              lang === 'en'
                ? enOverlay.moves[move.id]?.description || move.flavorIt || ''
                : move.flavorIt || '';

            return (
              <article
                key={move.id}
                className={`overflow-hidden rounded-xl border transition-colors ${
                  isExpanded
                    ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-surface)] shadow-sm'
                    : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] hover:border-[var(--pr-border-strong)]'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={panelId}
                  onClick={() =>
                    setExpandedMoveId((cur) =>
                      cur === move.id ? null : move.id,
                    )
                  }
                  className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-left"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <MoveCategoryIcon
                        category={move.category}
                        size={14}
                        className="shrink-0 text-[var(--pr-text-muted)]"
                        title={categoryLabel}
                      />
                      <span className="font-display text-sm font-bold text-[var(--pr-text)]">
                        {localizedName}
                      </span>
                      <TypeBadge
                        type={move.type}
                        typeChart={data.typeChart}
                        size="xs"
                      />
                      <span className="font-mono-num rounded bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)]">
                        {categoryLabel}
                        {move.power > 0
                          ? ` · ${t('pokedex.move.powerShort', { power: move.power })}`
                          : ''}
                      </span>
                    </div>
                    {!isExpanded && localizedEffect && (
                      <p className="line-clamp-1 text-[11px] text-[var(--pr-text-muted)]">
                        {localizedEffect}
                      </p>
                    )}
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {isExpanded && (
                  <div
                    id={panelId}
                    className="space-y-2 border-t border-[var(--pr-border)] bg-[var(--pr-surface-alt)]/65 px-3 py-2.5 text-xs"
                  >
                    <div className="space-y-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5 font-mono-num text-[11px]">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-[var(--pr-text-muted)]">
                          {t('pokedex.move.accuracy')}:
                        </span>
                        <span className="font-bold text-[var(--pr-text)]">
                          {formatAccuracyPool(move, lang, t)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-[var(--pr-text-muted)]">
                          {t('pokedex.move.damage')}:
                        </span>
                        <span className="font-bold text-[var(--pr-accent-emerald-text)]">
                          {formatDamagePool(move, lang, t)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-[var(--pr-text-muted)]">
                          {t('pokedex.move.target')}:
                        </span>
                        <span className="font-bold text-[var(--pr-text)]">
                          {formatMoveTarget(move, lang)}
                        </span>
                      </div>
                    </div>

                    {tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-md border border-[var(--pr-border-strong)]/40 bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    <p className="leading-snug text-[var(--pr-text)]">
                      {localizedEffect || t('pokedex.move.noEffect')}
                    </p>

                    {flavorText ? (
                      <p className="border-t border-[var(--pr-border)] pt-1.5 text-[11px] italic leading-snug text-[var(--pr-text-muted)]">
                        {flavorText}
                      </p>
                    ) : flavorLoading ? (
                      <p className="text-[11px] text-[var(--pr-text-subtle)]">
                        {t('pokedex.moveDex.loadingFlavor')}
                      </p>
                    ) : null}
                  </div>
                )}
              </article>
            );
          })}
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
              step: Math.min(PAGE_SIZE, filteredMoves.length - visibleCount),
              remaining: filteredMoves.length - visibleCount,
            })}
          </button>
        </div>
      )}
    </div>
  );
}
