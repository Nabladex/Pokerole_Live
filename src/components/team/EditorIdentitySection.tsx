import { useMemo, useState } from 'react';
import {
  isEquippableHeldItem,
  syncPokemonHeldItem,
} from '../../engine/heldItems';
import type { PokemonInstance, PokemonSpecies } from '../../types';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Minus,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { getInventoryCount } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  compareLocalizedText,
  getEnDataOverlay,
  getLocalizedAbilityEffect,
  getLocalizedAbilityName,
  getLocalizedItemEffect,
  getLocalizedItemName,
  getLocalizedSpeciesEvolutionInfo,
  getLocalizedStatusLabel,
  useI18n,
} from '../../i18n';
import type { StatusAilmentId } from '../../types';
import { HpHeartIcon, StatDots, StatusIcon, WillShieldIcon } from '../icons';
import { CheckboxField } from '../ui/CheckboxField';
import { StatusMessage } from '../ui/StatusMessage';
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
  const { lang, dataOverlayVersion, t } = useI18n();
  const enOverlay = useMemo(() => {
    void dataOverlayVersion;
    return getEnDataOverlay();
  }, [dataOverlayVersion]);

  const {
    editAccordions,
    handleInflictStatus,
    isMasterControl,
    normalizedTrainer,
    setStatusToAdd,
    statusFeedback,
    statusToAdd,
    toggleEditAccordion,
    updatePokemon,
    updateTrainer,
  } = ctx;

  const [heldItemQuery, setHeldItemQuery] = useState('');
  const [masterHeldOverride, setMasterHeldOverride] = useState(false);
  const [heldItemNoticeState, setHeldItemNoticeState] = useState<{
    pokemonId: string;
    ok: boolean;
    text: string;
  } | null>(null);

  const effectiveMasterHeldOverride = isMasterControl && masterHeldOverride;
  const heldItemNotice =
    heldItemNoticeState?.pokemonId === selectedPokemon.instanceId
      ? heldItemNoticeState
      : null;

  const allEquippableItems = useMemo(
    () => data.items.filter((it) => isEquippableHeldItem(it)),
    [data.items],
  );

  const normalizedHeldQuery = heldItemQuery.trim().toLowerCase();

  const visibleEquippableItems = useMemo(() => {
    const base = effectiveMasterHeldOverride
      ? allEquippableItems
      : allEquippableItems.filter(
          (it) => getInventoryCount(normalizedTrainer, it.id) > 0,
        );
    const filtered = normalizedHeldQuery
      ? base.filter(
          (it) =>
            getLocalizedItemName(it, lang, enOverlay)
              .toLowerCase()
              .includes(normalizedHeldQuery) ||
            getLocalizedItemEffect(it, lang, enOverlay)
              .toLowerCase()
              .includes(normalizedHeldQuery),
        )
      : base;
    if (!effectiveMasterHeldOverride) return filtered;
    return [...filtered].sort((a, b) => {
      const aOwned = getInventoryCount(normalizedTrainer, a.id) > 0 ? 1 : 0;
      const bOwned = getInventoryCount(normalizedTrainer, b.id) > 0 ? 1 : 0;
      if (aOwned !== bOwned) return bOwned - aOwned;
      return compareLocalizedText(
        getLocalizedItemName(a, lang, enOverlay),
        getLocalizedItemName(b, lang, enOverlay),
        lang,
      );
    });
  }, [
    allEquippableItems,
    effectiveMasterHeldOverride,
    enOverlay,
    lang,
    normalizedHeldQuery,
    normalizedTrainer,
  ]);

  const currentHeldItemId = selectedPokemon.heldItem?.trim() || undefined;
  const currentHeldItemData = currentHeldItemId
    ? data.itemsMap[currentHeldItemId]
    : undefined;
  const currentHeldItemLabel = currentHeldItemId
    ? currentHeldItemData
      ? getLocalizedItemName(currentHeldItemData, lang, enOverlay)
      : currentHeldItemId
    : '';
  const showPreservedCurrentOption = Boolean(
    currentHeldItemId &&
      !visibleEquippableItems.some((it) => it.id === currentHeldItemId) &&
      (!normalizedHeldQuery ||
        currentHeldItemLabel.toLowerCase().includes(normalizedHeldQuery)),
  );

  const selectedAbility = data.abilitiesMap[selectedPokemon.abilityId];
  const selectedAbilityName = selectedAbility
    ? getLocalizedAbilityName(selectedAbility, lang, enOverlay)
    : selectedPokemon.abilityId;
  const selectedAbilityEffect = selectedAbility
    ? getLocalizedAbilityEffect(selectedAbility, lang, enOverlay) ||
      t('team.identity.noAbilityDescription')
    : t('team.identity.noAbilityDescription');

  const localizedPainLabel = derived.pain.fainted
    ? t('trainer.pain.fainted')
    : derived.pain.penalty === 3
      ? t('trainer.pain.oneHp')
      : derived.pain.penalty === 1
        ? t('trainer.pain.halfHp')
        : t('trainer.pain.none');

  const handleSelectHeldItem = (nextHeldItemId: string | undefined) => {
    const res = syncPokemonHeldItem(
      normalizedTrainer,
      selectedPokemon,
      nextHeldItemId,
      {
        allowMasterOverride: effectiveMasterHeldOverride,
        itemsMap: data.itemsMap,
      },
    );
    if (res.ok) {
      if (res.inventoryChanged) {
        updateTrainer({ inventory: res.updatedTrainer.inventory });
      }
      updatePokemon(selectedPokemon.instanceId, {
        heldItem: res.nextHeldItem,
      });
    }
    const labelOf = (id: string) => {
      const item = data.itemsMap[id];
      return item ? getLocalizedItemName(item, lang, enOverlay) : id;
    };
    const nextTrimmed = nextHeldItemId?.trim() || undefined;
    let noticeText: string;
    if (lang === 'it') {
      noticeText = res.messageIt;
    } else if (!res.ok) {
      noticeText = t('team.identity.heldOutcome.notInBag', {
        item: nextTrimmed ? labelOf(nextTrimmed) : '',
      });
    } else if (res.previousHeldItem === res.nextHeldItem) {
      noticeText = res.nextHeldItem
        ? t('team.identity.heldOutcome.alreadyEquipped', {
            pokemon: selectedPokemon.nickname,
            item: labelOf(res.nextHeldItem),
          })
        : t('team.identity.heldOutcome.none', {
            pokemon: selectedPokemon.nickname,
          });
    } else if (effectiveMasterHeldOverride) {
      noticeText = res.nextHeldItem
        ? t('team.identity.heldOutcome.masterAssigned', {
            item: labelOf(res.nextHeldItem),
            pokemon: selectedPokemon.nickname,
          })
        : t('team.identity.heldOutcome.masterRemoved', {
            item: res.previousHeldItem
              ? labelOf(res.previousHeldItem)
              : t('team.identity.heldOutcome.defaultItem'),
            pokemon: selectedPokemon.nickname,
          });
    } else if (!res.nextHeldItem) {
      noticeText = res.previousHeldItem
        ? t('team.identity.heldOutcome.unequipped', {
            item: labelOf(res.previousHeldItem),
            pokemon: selectedPokemon.nickname,
          })
        : t('team.identity.heldOutcome.none', {
            pokemon: selectedPokemon.nickname,
          });
    } else if (res.previousHeldItem) {
      noticeText = t('team.identity.heldOutcome.swapped', {
        item: labelOf(res.nextHeldItem),
        pokemon: selectedPokemon.nickname,
        previous: labelOf(res.previousHeldItem),
      });
    } else {
      noticeText = t('team.identity.heldOutcome.equipped', {
        item: labelOf(res.nextHeldItem),
        pokemon: selectedPokemon.nickname,
      });
    }
    setHeldItemNoticeState({
      pokemonId: selectedPokemon.instanceId,
      ok: res.ok,
      text: noticeText,
    });
  };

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
                <span>{t('team.identity.accordionTitle')}</span>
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
                {t('team.identity.abilityEffectHeading', {
                  ability: selectedAbilityName,
                })}
              </div>
              <p className="mt-1 text-sm text-[var(--pr-text)]">
                {selectedAbilityEffect}
              </p>
            </div>
            <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <label
                  htmlFor="pkmn-held-item"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]"
                >
                  {t('team.identity.heldItemLabel')}
                </label>
                {isMasterControl && (
                  <CheckboxField
                    inline
                    checked={masterHeldOverride}
                    onChange={(e) => setMasterHeldOverride(e.target.checked)}
                    gap="1.5"
                    accentClassName="accent-[var(--pr-accent-gold)]"
                    className="text-[11px] font-semibold text-[var(--pr-accent-gold)]"
                  >
                    <span>{t('team.editor.masterOverride')}</span>
                  </CheckboxField>
                )}
              </div>

              {currentHeldItemId ? (
                <div className="flex items-start justify-between gap-2 rounded-lg border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-surface-inset)] px-2.5 py-1.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[var(--pr-text)]">
                      <span className="truncate">{currentHeldItemLabel}</span>
                      {!currentHeldItemData && (
                        <span className="rounded border border-[var(--pr-border-strong)] px-1 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)]">
                          {t('team.identity.legacyBadge')}
                        </span>
                      )}
                    </div>
                    {currentHeldItemData ? (
                      <p className="mt-0.5 text-[11px] text-[var(--pr-accent-emerald)]">
                        {getLocalizedItemEffect(
                          currentHeldItemData,
                          lang,
                          enOverlay,
                        )}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-[11px] text-[var(--pr-text-muted)]">
                        {t('team.identity.legacyItemHint')}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectHeldItem(undefined)}
                    className="pr-btn-compact shrink-0 rounded-md border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-crimson-text)] transition-colors hover:bg-[var(--pr-accent-crimson)]/20"
                  >
                    {t('team.identity.removeHeldItem')}
                  </button>
                </div>
              ) : (
                <p className="text-xs text-[var(--pr-text-muted)]">
                  {t('team.identity.noHeldItemEquipped')}
                </p>
              )}

              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pr-text-muted)]"
                  aria-hidden="true"
                />
                <input
                  id="pkmn-held-item"
                  type="search"
                  value={heldItemQuery}
                  onChange={(e) => setHeldItemQuery(e.target.value)}
                  placeholder={
                    effectiveMasterHeldOverride
                      ? t('team.identity.searchCatalogPlaceholder')
                      : t('team.identity.searchBagPlaceholder')
                  }
                  className="pr-input w-full py-1.5 pl-8 pr-7 text-xs"
                />
                {heldItemQuery && (
                  <button
                    type="button"
                    onClick={() => setHeldItemQuery('')}
                    aria-label={t('team.identity.clearHeldSearchAria')}
                    className="pr-btn-compact absolute right-1 top-1/2 -translate-y-1/2 rounded text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-1.5">
                {showPreservedCurrentOption && currentHeldItemId && (
                  <button
                    type="button"
                    disabled
                    className="flex min-h-7 w-full items-center justify-between gap-2 rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-surface)] px-2 py-1 text-left text-xs font-semibold text-[var(--pr-text)]"
                  >
                    <span className="truncate">{currentHeldItemLabel}</span>
                    <span className="shrink-0 text-[10px] font-bold text-[var(--pr-accent-emerald)]">
                      {currentHeldItemData
                        ? t('team.identity.currentBadge')
                        : t('team.identity.legacyBadge')}
                    </span>
                  </button>
                )}
                {visibleEquippableItems.length === 0 ? (
                  !showPreservedCurrentOption && (
                    <p className="px-2 py-2 text-center text-[11px] text-[var(--pr-text-muted)]">
                      {normalizedHeldQuery
                        ? t('team.identity.noSearchMatch')
                        : effectiveMasterHeldOverride
                          ? t('team.identity.noEquippableCatalog')
                          : t('team.identity.noEquippableBag')}
                    </p>
                  )
                ) : (
                  visibleEquippableItems.map((it) => {
                    const qty = getInventoryCount(normalizedTrainer, it.id);
                    const isCurrent = currentHeldItemId === it.id;
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => handleSelectHeldItem(it.id)}
                        className={`flex min-h-7 w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors ${
                          isCurrent
                            ? 'border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] font-bold text-[var(--pr-accent-emerald-text)]'
                            : 'text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                        }`}
                      >
                        <span className="min-w-0 truncate">
                          {getLocalizedItemName(it, lang, enOverlay)}
                          {it.tradeEvolutionItem
                            ? t('team.identity.tradeEvoSuffix')
                            : ''}
                        </span>
                        <span className="font-mono-num flex shrink-0 items-center gap-1 text-[11px]">
                          {qty > 0 ? (
                            <span className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface)] px-1.5 py-0.5 font-bold text-[var(--pr-accent-gold-text)]">
                              ×{qty}
                            </span>
                          ) : (
                            <span className="text-[10px] text-[var(--pr-text-muted)]">
                              {t('team.identity.catalogBadge')}
                            </span>
                          )}
                          {isCurrent && (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              {heldItemNotice && (
                <p
                  role="status"
                  className={`text-[11px] font-semibold ${
                    heldItemNotice.ok
                      ? 'text-[var(--pr-accent-emerald)]'
                      : 'text-[var(--pr-accent-crimson-text)]'
                  }`}
                >
                  {heldItemNotice.text}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('team.identity.pokedexDataHeading', {
                  baseHp: selectedSpecies.baseHp,
                })}
              </div>
              <p className="mt-1 text-sm text-[var(--pr-text)]">
                {getLocalizedSpeciesEvolutionInfo(
                  selectedSpecies,
                  lang,
                  enOverlay,
                )}{' '}
                ({selectedSpecies.heightM}m • {selectedSpecies.weightKg}kg)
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
                  <span>{t('team.identity.hpLabel')}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  {(selectedPokemon.vitaminHpBonus ?? 0) > 0 && (
                    <span
                      title={t('team.identity.vitaminHpBonusTitle')}
                      className="rounded-full border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)]"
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
                  aria-label={t('team.identity.decreaseHpAria')}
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
                  aria-label={t('team.identity.increaseHpAria')}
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
                  className="ml-auto inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25"
                >
                  <HpHeartIcon size={12} className="shrink-0" />
                  <span>{t('team.identity.fullHealButton')}</span>
                </button>
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-xs">
                {derived.pain.fainted || derived.pain.penalty > 0 ? (
                  <span className="inline-flex items-center gap-1 text-[var(--pr-accent-gold)]">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{localizedPainLabel}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[var(--pr-accent-emerald)]">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{localizedPainLabel}</span>
                  </span>
                )}
              </div>
            </div>

            {/* PV & PA */}
            <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--pr-text-muted)]">
                  <WillShieldIcon size={14} className="shrink-0 text-[var(--pr-accent-sky)]" />
                  <span>{t('team.identity.willLabel')}</span>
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
                    aria-label={t('team.identity.decreaseWillAria')}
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
                    aria-label={t('team.identity.increaseWillAria')}
                    className="pr-btn-secondary h-7 w-7 p-0"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--pr-border)] pt-2">
                <span className="text-xs font-semibold text-[var(--pr-text-muted)]">
                  {t('team.identity.tpLabel')}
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
                    aria-label={t('team.identity.decreaseTpAria')}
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
                    aria-label={t('team.identity.increaseTpAria')}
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
                    {t('team.identity.happinessRangeLabel')}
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
                      aria-label={t('team.identity.decreaseHappinessAria')}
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
                      aria-label={t('team.identity.increaseHappinessAria')}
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
                  ariaLabel={t('team.identity.happinessAria')}
                />
              </div>

              <div className="space-y-1 border-t border-[var(--pr-border)] pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--pr-text-muted)]">
                    {t('team.identity.loyaltyRangeLabel')}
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
                      aria-label={t('team.identity.decreaseLoyaltyAria')}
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
                      aria-label={t('team.identity.increaseLoyaltyAria')}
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
                  ariaLabel={t('team.identity.loyaltyAria')}
                />
              </div>
            </div>

            {/* Stati Alterati */}
            <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="text-xs font-semibold text-[var(--pr-text-muted)]">
                {t('team.identity.statusesHeading')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(selectedPokemon.statuses ?? []).length === 0 ? (
                  <span className="text-xs font-medium text-[var(--pr-accent-emerald)]">
                    {t('team.identity.healthy')}
                  </span>
                ) : (
                  (selectedPokemon.statuses ?? []).map((st, idx) => {
                    const statusLabel = getLocalizedStatusLabel(st.id, lang);
                    return (
                      <span
                        key={`${st.id}-${idx}`}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-xs font-medium text-[var(--pr-accent-gold-text)]"
                      >
                        <StatusIcon status={st.id} size={13} className="shrink-0" />
                        <span>{statusLabel}</span>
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
                          aria-label={t('team.identity.removeStatusAria', {
                            status: statusLabel,
                          })}
                          className="pr-btn-compact rounded hover:text-[var(--pr-text)]"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </span>
                    );
                  })
                )}
              </div>
              <div className="flex items-center gap-1.5 pt-1">
                <label htmlFor="sheet-status-select" className="sr-only">
                  {t('team.identity.addStatusLabel')}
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
                      {getLocalizedStatusLabel(s, lang)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleInflictStatus}
                  className="pr-btn-secondary px-2.5 py-1 text-xs"
                >
                  {t('team.identity.applyStatusButton')}
                </button>
              </div>
              <StatusMessage
                variant="status"
                className="text-[11px] text-[var(--pr-accent-gold)]"
              >
                {statusFeedback}
              </StatusMessage>
            </div>
          </div>

          {/* Derived Combat Stats Strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              {
                key: 'baseInitiative',
                label: t('team.identity.stat.baseInitiative'),
                value: derived.baseInitiative,
              },
              {
                key: 'defense',
                label: t('team.identity.stat.defense'),
                value: derived.baseDefense,
              },
              {
                key: 'spDefense',
                label: t('team.identity.stat.spDefense'),
                value: derived.baseSpDefense,
              },
              {
                key: 'evasionPool',
                label: t('team.identity.stat.evasionPool'),
                value: `${derived.evasionPool} d6`,
              },
              {
                key: 'clashPool',
                label: t('team.identity.stat.clashPool'),
                value: `${derived.clashPhysicalPool}/${derived.clashSpecialPool} d6`,
              },
              {
                key: 'moveLimit',
                label: t('team.identity.stat.moveLimit'),
                value: `${(selectedPokemon.knownMoveIds ?? []).length}/${derived.maxKnownMoves}`,
              },
            ].map((stat) => (
              <div
                key={stat.key}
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
