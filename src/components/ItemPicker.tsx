import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { Check, ChevronDown, RotateCcw, Search, X } from 'lucide-react';
import {
  compareLocalizedText,
  getEnDataOverlay,
  getLocalizedItemCategoryLabel,
  getLocalizedItemEffect,
  getLocalizedItemName,
  useI18n,
} from '../i18n';
import { getLocalizedSubtreeLangProps } from '../i18n/unlocalizedLang';
import type { ItemCategory, ItemData } from '../types';

export interface ItemPickerExtraOption {
  value: string;
  label: string;
}

export interface ItemPickerProps {
  items: readonly ItemData[];
  value: string;
  onChange: (itemId: string) => void;
  id?: string;
  ariaLabel?: string;
  disabled?: boolean;
  /** Optional empty/clear option (e.g. "Nessuno strumento" or "Qualsiasi oggetto"). */
  emptyOptionLabel?: string;
  /** Optional extra option for legacy or unknown values. */
  extraOption?: ItemPickerExtraOption | null;
  /** Optional formatter for each item's display label (e.g. stock count). */
  formatOptionLabel?: (item: ItemData, localizedName: string) => string;
  /** Show horizontal category filter chips inside the popover (default: true). */
  showCategoryFilter?: boolean;
  /** Compact trigger density for narrow toolbars. */
  compact?: boolean;
  /** Extra classes for the root container. */
  className?: string;
  /** Custom placeholder for the search input. */
  searchPlaceholder?: string;
}

interface PickerOption {
  value: string;
  label: string;
  categoryLabel?: string;
}

const ITEM_CATEGORY_ORDER: readonly ItemCategory[] = [
  'pokeball',
  'healing',
  'status',
  'berry',
  'drink',
  'care',
  'vitamin',
  'evolution',
  'held',
  'tm',
  'key',
];

export function ItemPicker({
  items,
  value,
  onChange,
  id,
  ariaLabel,
  disabled = false,
  emptyOptionLabel,
  extraOption,
  formatOptionLabel,
  showCategoryFilter = true,
  compact = false,
  className = '',
  searchPlaceholder,
}: ItemPickerProps) {
  const { lang, dataOverlayVersion, t } = useI18n();
  const localizedLangProps = getLocalizedSubtreeLangProps(lang);
  const enOverlay = useMemo(() => {
    void dataOverlayVersion;
    return getEnDataOverlay();
  }, [dataOverlayVersion]);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ItemCategory | 'all'>(
    'all',
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [popoverStyle, setPopoverStyle] = useState<CSSProperties | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const generatedId = useId();
  const listboxId = `${id ?? generatedId}-listbox`;
  const deferredQuery = useDeferredValue(query);
  const normalizedQuery = deferredQuery.trim().toLowerCase();

  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) =>
      compareLocalizedText(
        getLocalizedItemName(a, lang, enOverlay),
        getLocalizedItemName(b, lang, enOverlay),
        lang,
      ),
    );
  }, [items, lang, enOverlay]);

  const availableCategories = useMemo(() => {
    const present = new Set<ItemCategory>();
    for (const item of items) {
      present.add(item.category);
    }
    return ITEM_CATEGORY_ORDER.filter((cat) => present.has(cat));
  }, [items]);

  const filteredItems = useMemo(() => {
    return sortedItems.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (!normalizedQuery) return true;
      const itName = getLocalizedItemName(item, 'it', enOverlay).toLowerCase();
      const enName = getLocalizedItemName(item, 'en', enOverlay).toLowerCase();
      const itEffect = getLocalizedItemEffect(
        item,
        'it',
        enOverlay,
      ).toLowerCase();
      const enEffect = getLocalizedItemEffect(
        item,
        'en',
        enOverlay,
      ).toLowerCase();
      const itCategory = getLocalizedItemCategoryLabel(
        item.category,
        'it',
      ).toLowerCase();
      const enCategory = getLocalizedItemCategoryLabel(
        item.category,
        'en',
      ).toLowerCase();
      return (
        itName.includes(normalizedQuery) ||
        enName.includes(normalizedQuery) ||
        item.id.toLowerCase().includes(normalizedQuery) ||
        itEffect.includes(normalizedQuery) ||
        enEffect.includes(normalizedQuery) ||
        itCategory.includes(normalizedQuery) ||
        enCategory.includes(normalizedQuery)
      );
    });
  }, [sortedItems, categoryFilter, normalizedQuery, enOverlay]);

  const visibleOptions = useMemo<PickerOption[]>(() => {
    const options: PickerOption[] = [];
    if (
      emptyOptionLabel !== undefined &&
      categoryFilter === 'all' &&
      (!normalizedQuery ||
        emptyOptionLabel.toLowerCase().includes(normalizedQuery))
    ) {
      options.push({ value: '', label: emptyOptionLabel });
    }
    if (
      extraOption &&
      categoryFilter === 'all' &&
      (!normalizedQuery ||
        extraOption.label.toLowerCase().includes(normalizedQuery) ||
        extraOption.value.toLowerCase().includes(normalizedQuery))
    ) {
      options.push({ value: extraOption.value, label: extraOption.label });
    }
    for (const item of filteredItems) {
      const localizedName = getLocalizedItemName(item, lang, enOverlay);
      options.push({
        value: item.id,
        label: formatOptionLabel
          ? formatOptionLabel(item, localizedName)
          : localizedName,
        categoryLabel: getLocalizedItemCategoryLabel(item.category, lang),
      });
    }
    return options;
  }, [
    emptyOptionLabel,
    extraOption,
    filteredItems,
    categoryFilter,
    normalizedQuery,
    lang,
    enOverlay,
    formatOptionLabel,
  ]);

  const selectedLabel = useMemo(() => {
    if (!value && emptyOptionLabel !== undefined) {
      return emptyOptionLabel;
    }
    if (extraOption && value === extraOption.value) {
      return extraOption.label;
    }
    const found = items.find((item) => item.id === value);
    if (found) {
      const localizedName = getLocalizedItemName(found, lang, enOverlay);
      return formatOptionLabel
        ? formatOptionLabel(found, localizedName)
        : localizedName;
    }
    return value || emptyOptionLabel || t('master.itemPicker.selectFallback');
  }, [
    value,
    emptyOptionLabel,
    extraOption,
    items,
    lang,
    enOverlay,
    formatOptionLabel,
    t,
  ]);

  const updatePopoverPosition = () => {
    const triggerEl = triggerRef.current;
    if (!triggerEl || typeof window === 'undefined') {
      setPopoverStyle(null);
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    if (rect.width <= 0 || window.innerWidth <= 0) {
      setPopoverStyle(null);
      return;
    }
    const popoverWidth = Math.min(340, Math.max(240, window.innerWidth - 16));
    const left = Math.max(
      8,
      Math.min(rect.left, window.innerWidth - popoverWidth - 8),
    );
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 260 && spaceAbove > spaceBelow;
    setPopoverStyle({
      position: 'fixed',
      left,
      width: popoverWidth,
      zIndex: 70,
      ...(openUpward
        ? { bottom: Math.max(8, window.innerHeight - rect.top + 4) }
        : { top: Math.max(8, rect.bottom + 4) }),
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();
    const frameId = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && rootRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handleViewportChange = () => updatePopoverPosition();
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      cancelAnimationFrame(frameId);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open]);

  const handleToggleOpen = () => {
    if (disabled) return;
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setActiveIndex(0);
      }
      return next;
    });
  };

  const handleSelectOption = (optionValue: string) => {
    onChange(optionValue);
    setOpen(false);
    setQuery('');
    setCategoryFilter('all');
    triggerRef.current?.focus();
  };

  const handleResetFilters = () => {
    setQuery('');
    setCategoryFilter('all');
    setActiveIndex(0);
    searchInputRef.current?.focus();
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) =>
        visibleOptions.length === 0 ? 0 : (prev + 1) % visibleOptions.length,
      );
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) =>
        visibleOptions.length === 0
          ? 0
          : (prev - 1 + visibleOptions.length) % visibleOptions.length,
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const targetOption = visibleOptions[activeIndex] ?? visibleOptions[0];
      if (targetOption) {
        handleSelectOption(targetOption.value);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  const hasFilters = Boolean(query.trim() || categoryFilter !== 'all');
  const clampedActiveIndex =
    visibleOptions.length > 0
      ? Math.min(activeIndex, visibleOptions.length - 1)
      : 0;

  return (
    <div
      ref={rootRef}
      {...localizedLangProps}
      className={`relative min-w-0 ${className}`}
      data-item-picker="true"
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={handleToggleOpen}
        className={`flex w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-left text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] focus:border-[var(--pr-accent-teal)] disabled:cursor-not-allowed disabled:opacity-45 ${
          compact ? 'min-h-8 px-2 py-1 text-xs' : 'min-h-9 px-2.5 py-1.5 text-xs'
        }`}
      >
        <span className="min-w-0 flex-1 truncate font-medium">
          {selectedLabel}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          style={popoverStyle ?? undefined}
          className={`${
            popoverStyle
              ? ''
              : 'absolute left-0 top-full z-50 mt-1 w-[min(21rem,calc(100vw-2rem))]'
          } rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-2.5 shadow-xl`}
        >
          {/* Search Input & Counter */}
          <div className="flex items-center gap-1.5">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pr-text-subtle)]"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder={
                  searchPlaceholder ?? t('master.itemPicker.searchPlaceholder')
                }
                aria-label={t('master.itemPicker.searchAria')}
                className="min-h-8 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] py-1 pl-8 pr-7 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)] focus:border-[var(--pr-accent-teal)]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setActiveIndex(0);
                    searchInputRef.current?.focus();
                  }}
                  aria-label={t('master.itemPicker.clearSearchAria')}
                  className="inline-flex h-6 w-6 items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 rounded text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <span className="font-mono-num shrink-0 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-1.5 py-1 text-[10px] font-semibold text-[var(--pr-text-muted)]">
              {filteredItems.length}/{items.length}
            </span>

            {hasFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                aria-label={t('master.itemPicker.resetFilters')}
                title={t('master.itemPicker.resetFilters')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] transition-colors hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Optional Category Filter Strip */}
          {showCategoryFilter && availableCategories.length > 1 && (
            <div className="mt-2 flex flex-nowrap gap-1 overflow-x-auto pb-1">
              <button
                type="button"
                aria-pressed={categoryFilter === 'all'}
                onClick={() => {
                  setCategoryFilter('all');
                  setActiveIndex(0);
                }}
                className={`min-h-6 shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  categoryFilter === 'all'
                    ? 'bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)]'
                    : 'border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                }`}
              >
                {t('master.itemPicker.allCategories')}
              </button>
              {availableCategories.map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setCategoryFilter((prev) => (prev === cat ? 'all' : cat));
                      setActiveIndex(0);
                    }}
                    className={`min-h-6 shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)]'
                        : 'border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {getLocalizedItemCategoryLabel(cat, lang)}
                  </button>
                );
              })}
            </div>
          )}

          {/* Results List */}
          <section
            id={listboxId}
            aria-label={t('master.itemPicker.resultsAria')}
            className="mt-1.5 max-h-56 space-y-0.5 overflow-y-auto rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-1"
          >
            {visibleOptions.length === 0 ? (
              <div className="px-2.5 py-4 text-center text-xs text-[var(--pr-text-muted)]">
                {t('master.itemPicker.emptyResults')}
              </div>
            ) : (
              visibleOptions.map((option, idx) => {
                const isSelected = option.value === value;
                const isActive = idx === clampedActiveIndex;
                return (
                  <button
                    key={option.value || '__empty__'}
                    type="button"
                    data-item-option="true"
                    aria-pressed={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelectOption(option.value)}
                    className={`flex min-h-8 w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-[var(--pr-chip-gold-bg)] font-semibold text-[var(--pr-accent-gold-text)]'
                        : isActive
                          ? 'bg-[var(--pr-surface-hover)] text-[var(--pr-text)]'
                          : 'text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                    }`}
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-1.5">
                      {isSelected && (
                        <Check
                          className="h-3 w-3 shrink-0 text-[var(--pr-accent-gold-text)]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">{option.label}</span>
                    </span>
                    {option.categoryLabel && (
                      <span className="shrink-0 rounded bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--pr-text-muted)]">
                        {option.categoryLabel}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </section>
        </div>
      )}
    </div>
  );
}
