import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowUpCircle,
  Backpack,
  Check,
  ChevronDown,
  Dices,
  Minus,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import {
  getEffectiveAttributeMax,
  getEffectiveAttributeMin,
  getInventoryCount,
  isEquippableHeldItem,
  type EvolutionReadinessResult,
  type calculateDerivedStats,
} from '../engine';
import {
  compareLocalizedText,
  getLocalizedAbilityEffect,
  getLocalizedAbilityName,
  getLocalizedAttributeLabel,
  getLocalizedItemEffect,
  getLocalizedItemName,
  getLocalizedMoveCategoryLabel,
  getLocalizedMoveEffect,
  getLocalizedMoveName,
  getLocalizedNatureLabel,
  getLocalizedSkillLabel,
  getLocalizedSpeciesName,
  getLocalizedStatusLabel,
  getLocalizedTypeLabel,
  useI18n,
} from '../i18n';
import { getLocalizedSubtreeLangProps } from '../i18n/unlocalizedLang';
import {
  areAbilityDetailsLoaded,
  ensureAbilityDetails,
  type GameData,
} from '../hooks/useGameData';
import { StatusMessage } from './ui/StatusMessage';
import type {
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSkillKey,
  PokemonSpecies,
  PokemonType,
  SocialAttributeKey,
  StatusAilmentId,
  Trainer,
} from '../types';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { TypeBadge } from './TypeBadge';
import {
  COREBOOK_TYPE_COLORS,
  MoveCategoryIcon,
  MoveEffectIcon,
  MoveTargetIcon,
  StatusIcon,
  normalizeMoveTargetId,
} from './icons';
import { StatDots, ValueDotTrack } from './icons/CorebookSymbols';
import type { SkillCheckPrefill } from './SkillCheckDialog';
import { SHOP_OPEN_EVENT, type ShopOpenEventDetail } from './shopEvents';
import { CheckboxField } from './ui/CheckboxField';
import { STATUS_LIST } from './team/helpers';

type Derived = ReturnType<typeof calculateDerivedStats>;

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
  onOpenMoves?: () => void;
  trainer?: Trainer;
  isMasterControl?: boolean;
  onSelectHeldItem?: (
    nextHeldItemId: string | undefined,
    options?: { masterOverride?: boolean },
  ) => { ok: boolean; messageIt: string } | void;
  onDepositToBox?: () => void;
  canDepositToBox?: boolean;
  isInArena?: boolean;
  sendToArenaDisabled?: boolean;
  sendToArenaTitle?: string;
  onSendToArena?: () => void;
  onEdit?: () => void;
  readOnlyBox?: boolean;
  onAdjustHp?: (delta: number) => void;
  onAdjustWill?: (delta: number) => void;
  onApplyStatus?: (
    statusId: StatusAilmentId,
    options?: { masterOverride?: boolean },
  ) => { applied: boolean; canMasterOverride: boolean } | void;
  onRemoveStatus?: (statusId: StatusAilmentId) => void;
  statusFeedback?: string | null;
  blockedOverrideStatusId?: StatusAilmentId | null;
  onDismissStatusFeedback?: () => void;
  onSetHappiness?: (value: number) => void;
  onSetLoyalty?: (value: number) => void;
  onOpenSkillCheck?: (prefill?: SkillCheckPrefill) => void;
  onOpenBag?: (detail: ShopOpenEventDetail) => void;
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
  onOpenMoves,
  trainer,
  isMasterControl = false,
  onSelectHeldItem,
  onDepositToBox,
  canDepositToBox = true,
  isInArena = false,
  sendToArenaDisabled = false,
  sendToArenaTitle,
  onSendToArena,
  onEdit,
  readOnlyBox = false,
  onAdjustHp,
  onAdjustWill,
  onApplyStatus,
  onRemoveStatus,
  statusFeedback,
  blockedOverrideStatusId,
  onDismissStatusFeedback,
  onSetHappiness,
  onSetLoyalty,
  onOpenSkillCheck,
  onOpenBag,
}: PlayerSummarySheetProps) {
  const { t, lang } = useI18n();
  const effectiveOnAdjustHp = readOnlyBox ? undefined : onAdjustHp;
  const effectiveOnAdjustWill = readOnlyBox ? undefined : onAdjustWill;
  const effectiveOnApplyStatus = readOnlyBox ? undefined : onApplyStatus;
  const effectiveOnRemoveStatus = readOnlyBox ? undefined : onRemoveStatus;
  const effectiveOnSelectHeldItem = readOnlyBox ? undefined : onSelectHeldItem;
  const effectiveOnDepositToBox = readOnlyBox ? undefined : onDepositToBox;
  const effectiveOnSendToArena = readOnlyBox ? undefined : onSendToArena;
  const effectiveOnEdit = readOnlyBox ? undefined : onEdit;
  const effectiveOnOpenEvolution = readOnlyBox ? undefined : onOpenEvolution;
  const effectiveOnOpenMoves = readOnlyBox ? undefined : onOpenMoves;
  const effectiveOnSetHappiness = readOnlyBox ? undefined : onSetHappiness;
  const effectiveOnSetLoyalty = readOnlyBox ? undefined : onSetLoyalty;
  const effectiveOnOpenSkillCheck = readOnlyBox ? undefined : onOpenSkillCheck;
  const showBagButton = !readOnlyBox;
  const showActionButtons = Boolean(
    effectiveOnSendToArena ||
      showBagButton ||
      effectiveOnEdit ||
      (evolutionReadiness?.isReady && effectiveOnOpenEvolution) ||
      effectiveOnDepositToBox,
  );
  const [statusPopoverPokemonId, setStatusPopoverPokemonId] = useState<
    string | null
  >(null);
  const statusPopoverOpen = statusPopoverPokemonId === pokemon.instanceId;
  const statusPopoverId = useId();
  const addStatusTriggerRef = useRef<HTMLButtonElement>(null);

  const [heldItemPopoverPokemonId, setHeldItemPopoverPokemonId] = useState<
    string | null
  >(null);
  const heldItemPopoverOpen = heldItemPopoverPokemonId === pokemon.instanceId;
  const heldItemPopoverId = useId();
  const heldItemSearchId = useId();
  const heldItemTriggerRef = useRef<HTMLButtonElement>(null);
  const [heldItemQuery, setHeldItemQuery] = useState('');
  const [heldItemMasterOverride, setHeldItemMasterOverride] = useState(false);
  const [heldItemFeedbackState, setHeldItemFeedbackState] = useState<{
    pokemonId: string;
    ok: boolean;
    text: string;
  } | null>(null);

  const effectiveHeldMasterOverride = Boolean(
    isMasterControl && heldItemMasterOverride,
  );
  const heldItemFeedback =
    heldItemFeedbackState?.pokemonId === pokemon.instanceId
      ? heldItemFeedbackState
      : null;

  const closeStatusPopover = useCallback((restoreFocus = true) => {
    setStatusPopoverPokemonId(null);
    if (restoreFocus) {
      addStatusTriggerRef.current?.focus();
    }
  }, []);

  const closeHeldItemPopover = useCallback((restoreFocus = true) => {
    setHeldItemPopoverPokemonId(null);
    setHeldItemQuery('');
    if (restoreFocus) {
      heldItemTriggerRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    if (!statusPopoverOpen && !heldItemPopoverOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (heldItemPopoverOpen) {
          closeHeldItemPopover(true);
        } else if (statusPopoverOpen) {
          closeStatusPopover(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    statusPopoverOpen,
    heldItemPopoverOpen,
    closeStatusPopover,
    closeHeldItemPopover,
  ]);

  useEffect(() => {
    if (areAbilityDetailsLoaded()) return;
    void ensureAbilityDetails().catch(() => {});
  }, []);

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
  const safeMaxWill = Math.max(0, derived.maxWill);
  const clampedWill = Math.min(safeMaxWill, Math.max(0, pokemon.currentWill));
  const happiness = Math.min(5, Math.max(0, pokemon.happiness ?? 0));
  const loyalty = Math.min(5, Math.max(0, pokemon.loyalty ?? 0));
  const ability = data.abilitiesMap[pokemon.abilityId];
  const currentHeldItemId = pokemon.heldItem?.trim() || undefined;
  const heldItem = currentHeldItemId ? data.itemsMap[currentHeldItemId] : null;
  const allEquippableItems = useMemo(
    () => data.items.filter((it) => isEquippableHeldItem(it)),
    [data.items],
  );
  const ownedEquippableItems = useMemo(
    () =>
      trainer
        ? allEquippableItems.filter((it) => getInventoryCount(trainer, it.id) > 0)
        : [],
    [allEquippableItems, trainer],
  );
  const normalizedHeldQuery = heldItemQuery.trim().toLowerCase();
  const showHeldItemSearch =
    effectiveHeldMasterOverride || ownedEquippableItems.length > 4;
  const visibleEquippableItems = useMemo(() => {
    const base = effectiveHeldMasterOverride
      ? allEquippableItems
      : ownedEquippableItems;
    const filtered = normalizedHeldQuery
      ? base.filter((it) => {
          const localizedName = getLocalizedItemName(it, lang).toLowerCase();
          const localizedEffect = getLocalizedItemEffect(it, lang).toLowerCase();
          return (
            localizedName.includes(normalizedHeldQuery) ||
            localizedEffect.includes(normalizedHeldQuery) ||
            it.nameIt.toLowerCase().includes(normalizedHeldQuery) ||
            it.effectIt.toLowerCase().includes(normalizedHeldQuery)
          );
        })
      : base;
    if (!effectiveHeldMasterOverride || !trainer) return filtered;
    return [...filtered].sort((a, b) => {
      const aOwned = getInventoryCount(trainer, a.id) > 0 ? 1 : 0;
      const bOwned = getInventoryCount(trainer, b.id) > 0 ? 1 : 0;
      if (aOwned !== bOwned) return bOwned - aOwned;
      return compareLocalizedText(
        getLocalizedItemName(a, lang),
        getLocalizedItemName(b, lang),
        lang,
      );
    });
  }, [
    allEquippableItems,
    effectiveHeldMasterOverride,
    lang,
    normalizedHeldQuery,
    ownedEquippableItems,
    trainer,
  ]);
  const handlePickHeldItem = (nextHeldItemId: string | undefined) => {
    if (!effectiveOnSelectHeldItem) return;
    const res = effectiveOnSelectHeldItem(nextHeldItemId, {
      masterOverride: effectiveHeldMasterOverride,
    });
    if (res) {
      setHeldItemFeedbackState({
        pokemonId: pokemon.instanceId,
        ok: res.ok,
        text: res.messageIt,
      });
      if (res.ok) {
        closeHeldItemPopover(true);
      }
    } else {
      closeHeldItemPopover(true);
    }
  };
  const allSkills = skillGroups.flatMap((g) => g.items);

  // Compute defensive weaknesses from typeChart for the summary pill box
  const weaknesses: PokemonType[] = (() => {
    const typeKeys = Object.keys(data.typeChart) as PokemonType[];
    return typeKeys.filter((atkType) => {
      let mult = 1;
      for (const defType of species.types) {
        const defEntry = data.typeChart[defType];
        if (!defEntry) continue;
        if (defEntry.immunities?.includes(atkType)) return false;
        if (defEntry.weaknesses?.includes(atkType)) mult *= 2;
        if (defEntry.resistances?.includes(atkType)) mult *= 0.5;
      }
      return mult > 1;
    });
  })();

  const evasionPool = derived.evasionPool;
  const clashPool = derived.clashPhysicalPool;
  const initPool = derived.baseInitiative;
  const speciesName = getLocalizedSpeciesName(species, lang);
  const localizedAbilityName = ability
    ? getLocalizedAbilityName(ability, lang)
    : pokemon.abilityId;
  const localizedAbilityEffect = ability
    ? getLocalizedAbilityEffect(ability, lang)
    : '';
  const localizedHeldItemName = heldItem
    ? getLocalizedItemName(heldItem, lang)
    : currentHeldItemId ?? '—';
  const localizedHeldItemEffect = heldItem
    ? getLocalizedItemEffect(heldItem, lang)
    : '';

  return (
    <section
      {...getLocalizedSubtreeLangProps(lang)}
      aria-label={t('summary.sectionAria', { name: pokemon.nickname })}
      className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]"
    >
      {/* ================================================================= */}
      {/* LEFT COLUMN — Red Pokédex Hardware Chassis + Corebook Ability Box */}
      {/* ================================================================= */}
      <div className="space-y-4">
        <div className="pr-pokedex-chassis space-y-3 p-3.5">
          {/* Top LED hardware bezel */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2" aria-hidden="true">
              <span className="h-6 w-6 rounded-full border-2 border-white bg-[#38B6C9] shadow-inner" />
              <span className="h-2.5 w-2.5 rounded-full border border-black/25 bg-[#FF5A5A]" />
              <span className="h-2.5 w-2.5 rounded-full border border-black/25 bg-[#FFDD00]" />
              <span className="h-2.5 w-2.5 rounded-full border border-black/25 bg-[#4ADE80]" />
            </div>
            <span className="font-display text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#F9EAC7]">
              {t('summary.chassisTitle')}
            </span>
          </div>

          {/* Inner Display Screen */}
          <div className="pr-pokedex-screen space-y-2.5 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  {t('summary.nameSpeciesLabel')}
                </p>
                <h2 className="font-display truncate text-lg font-extrabold leading-tight text-[var(--pr-text)]">
                  <span className="font-mono-num mr-1.5 text-sm text-[var(--pr-text-muted)]">
                    #{String(species.dexNumber).padStart(3, '0')}
                  </span>
                  {pokemon.nickname}
                </h2>
                {pokemon.nickname !== speciesName && (
                  <p className="text-[11px] font-medium text-[var(--pr-text-muted)]">
                    {speciesName}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-1">
                {species.types.map((typeKey) => (
                  <TypeBadge key={typeKey} type={typeKey} typeChart={data.typeChart} size="xs" />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-[104px_1fr] items-center gap-3">
              <div className="flex items-center justify-center rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] p-2">
                <PokemonSprite
                  species={species}
                  typeChart={data.typeChart}
                  size="xl"
                />
              </div>
              <div className="min-w-0 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--pr-border)] pb-1">
                  <span className="text-[10px] font-bold uppercase text-[var(--pr-text-muted)]">
                    {t('summary.abilityLabel')}
                  </span>
                  <span className="truncate font-bold text-[var(--pr-text)]">
                    {localizedAbilityName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-[var(--pr-border)] pb-1">
                  <span className="text-[10px] font-bold uppercase text-[var(--pr-text-muted)]">
                    {t('summary.natureLabel')}
                  </span>
                  <span className="truncate font-bold text-[var(--pr-text)]">
                    {pokemon.nature
                      ? getLocalizedNatureLabel(pokemon.nature, lang)
                      : '—'}
                  </span>
                </div>
                {pokemon.notes ? (
                  <p className="line-clamp-2 text-[11px] leading-snug text-[var(--pr-text-muted)]">
                    {pokemon.notes}
                  </p>
                ) : (
                  <p className="text-[11px] italic text-[var(--pr-text-subtle)]">
                    {t('summary.defaultNotes')}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* 3 Primary Vitals Tiles: PS / PV / RANGO */}
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.15fr)] gap-1.5 text-center">
            <div className="min-w-0 rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1 py-1.5 text-[var(--pr-text)] shadow-xs">
              <p className="text-[9px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('summary.hpShort')}
              </p>
              <div className="mt-0.5 flex items-center justify-center gap-1">
                {effectiveOnAdjustHp && (
                  <button
                    type="button"
                    onClick={() => effectiveOnAdjustHp(-1)}
                    disabled={clampedHp <= 0}
                    aria-label={t('summary.decreaseHpAria')}
                    className="pr-btn-compact inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Minus className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
                <span className="font-mono-num whitespace-nowrap text-xs font-extrabold">
                  {clampedHp}/{safeMaxHp}
                </span>
                {effectiveOnAdjustHp && (
                  <button
                    type="button"
                    onClick={() => effectiveOnAdjustHp(1)}
                    disabled={clampedHp >= safeMaxHp}
                    aria-label={t('summary.increaseHpAria')}
                    className="pr-btn-compact inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            <div className="min-w-0 rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1 py-1.5 text-[var(--pr-text)] shadow-xs">
              <p className="text-[9px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('summary.willShort')}
              </p>
              <div className="mt-0.5 flex items-center justify-center gap-1">
                {effectiveOnAdjustWill && (
                  <button
                    type="button"
                    onClick={() => effectiveOnAdjustWill(-1)}
                    disabled={clampedWill <= 0}
                    aria-label={t('summary.decreaseWillAria')}
                    className="pr-btn-compact inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Minus className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
                <span className="font-mono-num whitespace-nowrap text-xs font-extrabold">
                  {clampedWill}/{safeMaxWill}
                </span>
                {effectiveOnAdjustWill && (
                  <button
                    type="button"
                    onClick={() => effectiveOnAdjustWill(1)}
                    disabled={clampedWill >= safeMaxWill}
                    aria-label={t('summary.increaseWillAria')}
                    className="pr-btn-compact inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            <div className="flex min-w-0 flex-col items-center justify-center rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1 py-1.5 text-[var(--pr-text)] shadow-xs">
              <p className="mb-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('summary.rankLabel')}
              </p>
              <RankBadge rank={pokemon.rank} size="sm" />
            </div>
          </div>

          {/* Full Multi-Status Pill Bar + Quick-Add Popover */}
          <div className="rounded-lg bg-[var(--pr-surface)] px-2.5 py-2 text-[11px] text-[var(--pr-text)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                {statuses.length > 1
                  ? t('summary.statusCount', { count: statuses.length })
                  : t('summary.statusLabel')}
              </span>
              {effectiveOnApplyStatus && (
                <button
                  ref={addStatusTriggerRef}
                  type="button"
                  onClick={() =>
                    setStatusPopoverPokemonId((prev) =>
                      prev === pokemon.instanceId ? null : pokemon.instanceId,
                    )
                  }
                  aria-expanded={statusPopoverOpen}
                  aria-controls={statusPopoverOpen ? statusPopoverId : undefined}
                  className="pr-btn-compact inline-flex min-h-6 items-center gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>{t('summary.addStatusButton')}</span>
                </button>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {statuses.length === 0 ? (
                <span className="inline-flex items-center gap-1 rounded bg-[#1E6B40] px-1.5 py-0.5 text-[10px] font-bold text-white">
                  <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  {t('summary.healthy')}
                </span>
              ) : (
                statuses.map((st, idx) => {
                  const statusLabel = getLocalizedStatusLabel(st.id, lang);
                  return (
                    <span
                      key={`${st.id}-${idx}`}
                      className="inline-flex items-center gap-1 rounded-md bg-[#D99B26] py-0.5 pl-1.5 pr-0.5 text-[10px] font-bold text-[#1C1C1B]"
                    >
                      <StatusIcon status={st.id} size={11} className="shrink-0" />
                      <span>{statusLabel}</span>
                      {effectiveOnRemoveStatus && (
                        <button
                          type="button"
                          onClick={() => effectiveOnRemoveStatus(st.id)}
                          aria-label={t('summary.removeStatusAria', {
                            status: statusLabel,
                          })}
                          className="pr-btn-compact inline-flex min-h-6 min-w-6 items-center justify-center rounded bg-black/10 text-[#1C1C1B] transition-colors hover:bg-black/20"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </span>
                  );
                })
              )}
            </div>

            {statusPopoverOpen && effectiveOnApplyStatus && (
              <div
                id={statusPopoverId}
                className="mt-2 space-y-1.5 border-t border-[var(--pr-border)] pt-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    {t('summary.addStatusTitle')}
                  </span>
                  <button
                    type="button"
                    onClick={() => closeStatusPopover(true)}
                    aria-label={t('summary.closeStatusMenuAria')}
                    className="pr-btn-compact inline-flex min-h-6 min-w-6 items-center justify-center rounded text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {STATUS_LIST.map((statusId) => (
                    <button
                      key={statusId}
                      type="button"
                      onClick={() => {
                        const res = effectiveOnApplyStatus(statusId);
                        if (res?.applied) {
                          closeStatusPopover(true);
                        }
                      }}
                      className="pr-btn-compact inline-flex min-h-7 items-center gap-1.5 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1 text-left text-[10px] font-semibold text-[var(--pr-text)] transition-colors hover:border-[#D99B26] hover:bg-[var(--pr-surface-hover)]"
                    >
                      <StatusIcon status={statusId} size={11} className="shrink-0" />
                      <span className="truncate">
                        {getLocalizedStatusLabel(statusId, lang)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <StatusMessage
              as="div"
              variant="warning"
              className="mt-2 flex flex-wrap items-start justify-between gap-1.5 rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-2 py-1.5 text-[10px] text-[var(--pr-text)]"
              contentClassName="min-w-0 flex-1 leading-snug font-medium"
              action={
                <>
                  {onDismissStatusFeedback && (
                    <button
                      type="button"
                      onClick={onDismissStatusFeedback}
                      aria-label={t('summary.closeStatusFeedbackAria')}
                      className="pr-btn-compact inline-flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                  {blockedOverrideStatusId && effectiveOnApplyStatus && (
                    <div className="w-full">
                      <button
                        type="button"
                        onClick={() => {
                          const res = effectiveOnApplyStatus(blockedOverrideStatusId, {
                            masterOverride: true,
                          });
                          if (res?.applied) {
                            closeStatusPopover(true);
                          }
                        }}
                        className="pr-btn-compact inline-flex min-h-7 w-fit items-center gap-1 rounded-md border border-[#B82525]/50 bg-[#B82525]/12 px-2 py-1 text-[10px] font-bold text-[var(--pr-accent-crimson-text)] transition-colors hover:bg-[#B82525]/20"
                      >
                        <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{t('summary.forceMasterOverride')}</span>
                      </button>
                    </div>
                  )}
                </>
              }
            >
              {statusFeedback}
            </StatusMessage>
          </div>

          {/* 5 Compact Info Pills */}
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="col-span-2 rounded-lg bg-[var(--pr-surface)] px-2.5 py-1.5 text-[var(--pr-text)]">
              {effectiveOnSelectHeldItem ? (
                <button
                  ref={heldItemTriggerRef}
                  type="button"
                  onClick={() => {
                    setHeldItemPopoverPokemonId((prev) =>
                      prev === pokemon.instanceId ? null : pokemon.instanceId,
                    );
                    setHeldItemQuery('');
                  }}
                  aria-expanded={heldItemPopoverOpen}
                  aria-controls={
                    heldItemPopoverOpen ? heldItemPopoverId : undefined
                  }
                  className="pr-btn-compact flex w-full items-center justify-between gap-2 rounded-md text-left transition-colors hover:text-[var(--pr-accent-crimson-text)]"
                >
                  <span className="shrink-0 text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                    {t('summary.heldItemLabel')}
                  </span>
                  <span className="flex min-w-0 items-center gap-1 font-bold">
                    <span className="truncate">{localizedHeldItemName}</span>
                    <ChevronDown
                      className={`h-3 w-3 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
                        heldItemPopoverOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </span>
                </button>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                    {t('summary.heldItemLabel')}
                  </span>
                  <span className="truncate font-bold">
                    {localizedHeldItemName}
                  </span>
                </div>
              )}

              {heldItemPopoverOpen && effectiveOnSelectHeldItem && (
                <div
                  id={heldItemPopoverId}
                  className="mt-2 space-y-2 border-t border-[var(--pr-border)] pt-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      {t('summary.manageHeldItemTitle')}
                    </span>
                    <button
                      type="button"
                      onClick={() => closeHeldItemPopover(true)}
                      aria-label={t('summary.closeHeldItemMenuAria')}
                      className="pr-btn-compact inline-flex min-h-6 min-w-6 items-center justify-center rounded text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>

                  {currentHeldItemId && (
                    <div className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] p-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[11px] font-bold text-[var(--pr-text)]">
                          {localizedHeldItemName}
                        </span>
                        <button
                          type="button"
                          onClick={() => handlePickHeldItem(undefined)}
                          className="pr-btn-compact inline-flex min-h-6 shrink-0 items-center gap-1 rounded-md border border-[#B82525]/45 bg-[#B82525]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)] transition-colors hover:bg-[#B82525]/20"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                          <span>{t('summary.removeHeldItem')}</span>
                        </button>
                      </div>
                      {localizedHeldItemEffect && (
                        <p className="mt-1 text-[10px] leading-snug text-[var(--pr-text-muted)]">
                          {localizedHeldItemEffect}
                        </p>
                      )}
                    </div>
                  )}

                  {isMasterControl && (
                    <CheckboxField
                      checked={heldItemMasterOverride}
                      onChange={(e) =>
                        setHeldItemMasterOverride(e.target.checked)
                      }
                      accentClassName="accent-[var(--pr-accent-gold)]"
                      className="text-[10px] text-[var(--pr-accent-gold-text)]"
                    >
                      <span>{t('summary.heldItemMasterOverride')}</span>
                    </CheckboxField>
                  )}

                  {showHeldItemSearch && (
                    <div className="relative">
                      <label htmlFor={heldItemSearchId} className="sr-only">
                        {t('summary.searchHeldItemLabel')}
                      </label>
                      <Search
                        className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pr-text-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        id={heldItemSearchId}
                        type="search"
                        value={heldItemQuery}
                        onChange={(e) => setHeldItemQuery(e.target.value)}
                        placeholder={
                          effectiveHeldMasterOverride
                            ? t('summary.searchHeldCatalogPlaceholder')
                            : t('summary.searchHeldBagPlaceholder')
                        }
                        className="pr-input w-full py-1 pl-7 pr-6 text-[11px]"
                      />
                      {heldItemQuery && (
                        <button
                          type="button"
                          onClick={() => setHeldItemQuery('')}
                          aria-label={t('summary.clearHeldSearchAria')}
                          className="pr-btn-compact absolute right-1 top-1/2 -translate-y-1/2 rounded text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}

                  <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
                    {visibleEquippableItems.length === 0 ? (
                      <p className="rounded-md border border-dashed border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-2 text-center text-[10px] text-[var(--pr-text-muted)]">
                        {normalizedHeldQuery
                          ? t('summary.noHeldSearchMatch')
                          : effectiveHeldMasterOverride
                            ? t('summary.noHeldEquippableCatalog')
                            : t('summary.noHeldEquippableBag')}
                      </p>
                    ) : (
                      visibleEquippableItems.map((it) => {
                        const qty = trainer
                          ? getInventoryCount(trainer, it.id)
                          : 0;
                        const isCurrent = currentHeldItemId === it.id;
                        const itemName = getLocalizedItemName(it, lang);
                        return (
                          <button
                            key={it.id}
                            type="button"
                            onClick={() => handlePickHeldItem(it.id)}
                            className={`pr-btn-compact flex min-h-7 w-full items-center justify-between gap-2 rounded-md border px-2 py-1 text-left text-[10px] transition-colors ${
                              isCurrent
                                ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] font-bold text-[var(--pr-accent-emerald-text)]'
                                : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] font-semibold text-[var(--pr-text)] hover:border-[var(--pr-accent-gold)] hover:bg-[var(--pr-surface-hover)]'
                            }`}
                          >
                            <span className="min-w-0 truncate">
                              {itemName}
                              {it.tradeEvolutionItem
                                ? t('summary.tradeEvoSuffix')
                                : ''}
                            </span>
                            <span className="font-mono-num flex shrink-0 items-center gap-1 text-[10px]">
                              {qty > 0 ? (
                                <span className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface)] px-1 py-0.25 font-bold text-[var(--pr-accent-gold-text)]">
                                  ×{qty}
                                </span>
                              ) : (
                                <span className="text-[9px] text-[var(--pr-text-muted)]">
                                  {t('summary.catalogBadge')}
                                </span>
                              )}
                              {isCurrent && (
                                <Check
                                  className="h-3 w-3 shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              <StatusMessage
                as="div"
                variant={heldItemFeedback?.ok ? 'success' : 'error'}
                className={`mt-1.5 flex items-start justify-between gap-1.5 rounded-md border px-2 py-1 text-[10px] font-medium ${
                  heldItemFeedback?.ok
                    ? 'border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                    : 'border-[#B82525]/45 bg-[#B82525]/10 text-[var(--pr-accent-crimson-text)]'
                }`}
                contentClassName="leading-snug"
                action={
                  <button
                    type="button"
                    onClick={() => setHeldItemFeedbackState(null)}
                    aria-label={t('summary.closeHeldItemFeedbackAria')}
                    className="pr-btn-compact inline-flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded opacity-75 hover:opacity-100"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                }
              >
                {heldItemFeedback?.text}
              </StatusMessage>
            </div>
            <div className="flex items-center justify-between gap-1 rounded-lg bg-[var(--pr-surface)] px-2.5 py-1.5 text-[var(--pr-text)]">
              <span className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                {t('summary.initiativeLabel')}
              </span>
              <span className="font-mono-num font-extrabold">{initPool}</span>
            </div>
            <div className="flex items-center justify-between gap-1 rounded-lg bg-[var(--pr-surface)] px-2.5 py-1.5 text-[var(--pr-text)]">
              <span className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                {t('summary.defSpDefLabel')}
              </span>
              <span className="font-mono-num font-extrabold">
                {derived.effectiveDefense} / {derived.effectiveSpDefense}
              </span>
            </div>
            <div className="flex items-center justify-between gap-1 rounded-lg bg-[var(--pr-surface)] px-2.5 py-1.5 text-[var(--pr-text)]">
              <span className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                {t('summary.evasionLabel')}
              </span>
              <span className="font-mono-num font-extrabold">{evasionPool} d6</span>
            </div>
            <div className="flex items-center justify-between gap-1 rounded-lg bg-[var(--pr-surface)] px-2.5 py-1.5 text-[var(--pr-text)]">
              <span className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                {t('summary.clashLabel')}
              </span>
              <span className="font-mono-num font-extrabold">{clashPool} d6</span>
            </div>
          </div>

          {/* Action Buttons */}
          {showActionButtons && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {effectiveOnSendToArena && (
              <button
                type="button"
                disabled={sendToArenaDisabled}
                title={sendToArenaTitle}
                onClick={effectiveOnSendToArena}
                className="inline-flex min-h-9 min-w-[132px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#232323] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#3C3C3B] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Swords className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isInArena ? t('summary.goToArena') : t('summary.sendToArena')}
                </span>
              </button>
            )}
            {showBagButton && (
              <button
                type="button"
                onClick={() => {
                  const category: ShopOpenEventDetail['category'] =
                    pokemon.currentHp < derived.maxHp
                      ? 'healing'
                      : (pokemon.statuses ?? []).length > 0
                        ? 'status'
                        : 'all';
                  const detail: ShopOpenEventDetail = {
                    tab: 'bag',
                    category,
                    contextTitle: null,
                  };
                  if (onOpenBag) {
                    onOpenBag(detail);
                  } else if (typeof window !== 'undefined') {
                    window.dispatchEvent(
                      new CustomEvent(SHOP_OPEN_EVENT, { detail }),
                    );
                  }
                }}
                title={t('summary.bagTitle')}
                className="inline-flex min-h-9 min-w-[96px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-teal-text)] transition-colors hover:bg-[var(--pr-surface)]"
              >
                <Backpack className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('summary.bag')}</span>
              </button>
            )}
            {effectiveOnEdit && (
              <button
                type="button"
                onClick={effectiveOnEdit}
                className="inline-flex min-h-9 min-w-[96px] flex-1 items-center justify-center gap-1 rounded-lg border border-white/30 bg-white/95 px-2.5 py-1.5 text-xs font-bold text-[#232323] transition-colors hover:bg-white"
              >
                <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('summary.edit')}</span>
              </button>
            )}
            {evolutionReadiness?.isReady && effectiveOnOpenEvolution && (
              <button
                type="button"
                onClick={effectiveOnOpenEvolution}
                className="inline-flex min-h-9 min-w-[96px] flex-1 items-center justify-center gap-1 rounded-lg bg-[#D99B26] px-2.5 py-1.5 text-xs font-extrabold text-[#1C1C1B] hover:bg-[#E8B13E]"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('summary.evolve')}</span>
              </button>
            )}
            {effectiveOnDepositToBox && (
              <button
                type="button"
                disabled={!canDepositToBox}
                onClick={effectiveOnDepositToBox}
                title={t('summary.depositTitle')}
                aria-label={t('summary.depositTitle')}
                className="inline-flex min-h-9 min-w-[96px] flex-1 items-center justify-center gap-1 rounded-lg border border-white/30 bg-black/20 px-2.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-black/35 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('summary.deposit')}</span>
              </button>
            )}
          </div>
          )}
        </div>

        {/* Corebook 3.0 Ability Box (matching Stitch bottom-left) */}
        {ability && (
          <div className="pr-ability-box overflow-hidden">
            <div className="flex items-center justify-between gap-2 bg-[#3C3C3B] px-3 py-1.5 text-white">
              <span className="font-display inline-flex items-center gap-1.5 text-xs font-extrabold">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[#B82525]"
                />
                {localizedAbilityName}
              </span>
              <span className="text-[10px] font-semibold text-[#D3D3CE]">
                {t('summary.activeAbilityTag')}
              </span>
            </div>
            <div className="space-y-1.5 p-3 text-xs">
              {lang === 'it' &&
                ability.descriptionIt &&
                ability.descriptionIt !== localizedAbilityEffect && (
                  <p className="italic text-[var(--pr-text-muted)]">
                    {ability.descriptionIt}
                  </p>
                )}
              <p className="font-semibold leading-snug text-[var(--pr-text)]">
                {localizedAbilityEffect}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* RIGHT COLUMN — Attr/Skill Pokédex Panel + Moves + Social/Details  */}
      {/* ================================================================= */}
      <div className="space-y-4">
        {/* Red Pokédex Attribute & Skill Module */}
        <div className="pr-pokedex-chassis grid grid-cols-1 gap-3 p-3.5 md:grid-cols-[1.15fr_1fr]">
          {/* Left: 5 Solid Teal Attribute Bars */}
          <div className="space-y-2">
            <p className="font-display text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#F9EAC7]">
              {t('summary.attributesWindow')}
            </p>
            <div className="space-y-1.5">
              {physicalAttrs.map(({ key }) => {
                const value = pokemon.attributes?.[key] ?? 1;
                const min = getEffectiveAttributeMin(pokemon, species, key);
                const max = getEffectiveAttributeMax(
                  species,
                  pokemon.rank,
                  key,
                  pokemon,
                );
                const resolvedMax = Math.max(max, min);
                const attrLabel = getLocalizedAttributeLabel(key, lang);
                const barContent = (
                  <>
                    <span className="font-display inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
                      <span>{attrLabel}</span>
                      {effectiveOnOpenSkillCheck && (
                        <Dices
                          className="h-3 w-3 shrink-0 opacity-70 transition-opacity group-hover:opacity-100"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <ValueDotTrack
                      value={value}
                      max={resolvedMax}
                      totalSlots={Math.max(resolvedMax, value, 5)}
                      ariaLabel={t('summary.dotValueAria', {
                        value,
                        max: resolvedMax,
                      })}
                      tone="dark"
                    />
                  </>
                );
                if (effectiveOnOpenSkillCheck) {
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        effectiveOnOpenSkillCheck({
                          actorKind: 'pokemon',
                          pokemonId: pokemon.instanceId,
                          attribute: key,
                          skill: 'none',
                        })
                      }
                      title={t('summary.rollCheckTitle', { label: attrLabel })}
                      className="pr-attr-bar group flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left shadow-2xs transition-all"
                    >
                      {barContent}
                    </button>
                  );
                }
                return (
                  <div
                    key={key}
                    className="pr-attr-bar flex items-center justify-between gap-2 px-3 py-2 shadow-2xs"
                  >
                    {barContent}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Deep Crimson Skills Panel */}
          <div className="pr-skill-panel space-y-1.5 p-3">
            <p className="font-display border-b border-white/20 pb-1 text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#F9EAC7]">
              {t('summary.skillsHeading', { limit: skillLimit })}
            </p>
            <div className="grid grid-cols-1 gap-1 pt-0.5 text-[11px]">
              {allSkills.map(({ key }) => {
                const val = skills[key] ?? 0;
                const skillLabel = getLocalizedSkillLabel(key, lang);
                const rowContent = (
                  <>
                    <span className="inline-flex min-w-0 items-center gap-1 truncate font-semibold text-white/95">
                      <span className="truncate">{skillLabel}</span>
                      {effectiveOnOpenSkillCheck && (
                        <Dices
                          className="h-2.5 w-2.5 shrink-0 opacity-65 transition-opacity group-hover:opacity-100"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <ValueDotTrack
                      value={val}
                      max={skillLimit}
                      totalSlots={Math.max(skillLimit, 5, val)}
                      ariaLabel={t('summary.dotValueAria', {
                        value: val,
                        max: skillLimit,
                      })}
                      tone="dark"
                    />
                  </>
                );
                if (effectiveOnOpenSkillCheck) {
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        effectiveOnOpenSkillCheck({
                          actorKind: 'pokemon',
                          pokemonId: pokemon.instanceId,
                          skill: key,
                        })
                      }
                      title={t('summary.rollCheckTitle', { label: skillLabel })}
                      className="group flex min-h-6 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-1.5 py-0.5 text-left transition-colors hover:bg-white/15"
                    >
                      {rowContent}
                    </button>
                  );
                }
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2"
                  >
                    {rowContent}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Mosse Conosciute — Corebook Move Cards */}
        <div className="pr-paper-surface rounded-2xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-3.5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pr-border)] pb-2">
            <h3 className="font-display text-sm font-extrabold uppercase tracking-wide text-[var(--pr-text)]">
              {t('summary.knownMovesHeading', { count: knownMoveIds.length })}
            </h3>
            {(effectiveOnOpenMoves || effectiveOnEdit) && (
              <button
                type="button"
                onClick={effectiveOnOpenMoves ?? effectiveOnEdit}
                className="pr-target-min inline-flex items-center gap-1 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
              >
                <ArrowUpCircle className="h-3 w-3" aria-hidden="true" />
                {t('summary.manage')}
              </button>
            )}
          </div>

          {knownMoveIds.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] p-4 text-center text-xs text-[var(--pr-text-muted)]">
              {readOnlyBox
                ? t('summary.noMovesReadOnly')
                : t('summary.noMovesHint')}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {knownMoveIds.map((moveId) => {
                const mv = data.movesMap[moveId];
                if (!mv) return null;
                const moveColor = COREBOOK_TYPE_COLORS[mv.type] ?? '#7D8591';
                const accText = [
                  ...mv.accuracyAttributes.map((a) =>
                    getLocalizedAttributeLabel(a, lang),
                  ),
                  ...mv.accuracySkills.map((s) =>
                    getLocalizedSkillLabel(
                      (s as string) === 'allure' ? 'charm' : s,
                      lang,
                    ),
                  ),
                ].join(' + ');
                const dmgText =
                  mv.category === 'Support'
                    ? '—'
                    : [
                        ...(mv.damageAttributes ?? []).map((a) =>
                          getLocalizedAttributeLabel(a, lang),
                        ),
                        mv.power > 0 ? `+ ${mv.power}` : '',
                      ]
                        .filter(Boolean)
                        .join(' ');
                const targetIconId = normalizeMoveTargetId(mv.target);
                const hasStatUp = Boolean(
                  mv.statChanges?.some((sc) => sc.delta > 0),
                );
                const hasStatDown = Boolean(
                  mv.statChanges?.some((sc) => sc.delta < 0),
                );
                const hasChance = Boolean(
                  mv.chanceEffects?.some((ce) => (ce.dice ?? 0) > 0),
                );
                const localizedMoveEffect = getLocalizedMoveEffect(mv, lang);

                return (
                  <div
                    key={moveId}
                    className="flex flex-col overflow-hidden rounded-xl border-2 shadow-2xs"
                    style={{
                      borderColor: `color-mix(in oklab, ${moveColor} 65%, var(--pr-border-strong))`,
                      backgroundColor: `color-mix(in oklab, ${moveColor} 14%, var(--pr-surface))`,
                    }}
                  >
                    {/* Move Card Charcoal Header */}
                    <div className="flex items-center justify-between gap-2 bg-[#3C3C3B] px-2.5 py-1.5 text-white">
                      <span className="font-display truncate text-xs font-extrabold">
                        {getLocalizedMoveName(mv, lang)}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono-num text-[10px] font-extrabold text-[#F1F1F3]">
                          {mv.category === 'Support'
                            ? t('summary.powerNone')
                            : t('summary.powerValue', { power: mv.power })}
                        </span>
                        <MoveCategoryIcon
                          category={mv.category}
                          size={14}
                          className="rounded-[2px] border border-white/25"
                          title={getLocalizedMoveCategoryLabel(mv.category, lang)}
                        />
                      </div>
                    </div>

                    {/* Move Card Body */}
                    <div className="flex flex-1 items-start justify-between gap-2 px-2.5 py-2 text-[11px]">
                      <div className="min-w-0 flex-1 space-y-0.5 text-[var(--pr-text)]">
                        <p className="leading-snug">
                          <span className="font-extrabold uppercase text-[10px] text-[var(--pr-text-muted)]">
                            {t('summary.accuracyLabel')}{' '}
                          </span>
                          <span className="font-semibold">{accText || '—'}</span>
                        </p>
                        <p className="leading-snug">
                          <span className="font-extrabold uppercase text-[10px] text-[var(--pr-text-muted)]">
                            {t('summary.damageLabel')}{' '}
                          </span>
                          <span className="font-semibold">{dmgText}</span>
                        </p>
                        {localizedMoveEffect && (
                          <p className="line-clamp-2 pt-0.5 text-[10px] leading-snug text-[var(--pr-text-muted)]">
                            {localizedMoveEffect}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <div className="flex items-center gap-1">
                          <MoveTargetIcon target={targetIconId} size={21} />
                          {mv.neverMiss && (
                            <MoveEffectIcon effect="neverMiss" size={21} />
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          {(mv.category === 'Special' || mv.isRanged) && (
                            <MoveEffectIcon effect="ranged" size={19} />
                          )}
                          {hasChance && (
                            <MoveEffectIcon effect="chance" size={19} />
                          )}
                          {hasStatUp && (
                            <MoveEffectIcon effect="statUp" size={19} />
                          )}
                          {hasStatDown && (
                            <MoveEffectIcon effect="statDown" size={19} />
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Move Card Footer */}
                    <div className="flex items-center justify-between gap-2 border-t border-black/10 px-2.5 py-1 text-[10px]">
                      <span className="font-semibold text-[var(--pr-text-muted)]">
                        {mv.isRanged || mv.category === 'Special'
                          ? t('summary.rangeRanged')
                          : mv.category === 'Support'
                            ? t('summary.rangeSupport')
                            : t('summary.rangeContact')}
                      </span>
                      <TypeBadge type={mv.type} typeChart={data.typeChart} size="xs" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Attributi Sociali & Dettagli */}
        <div className="pr-paper-surface grid grid-cols-1 gap-3 rounded-2xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-3.5 shadow-xs md:grid-cols-2">
          <div className="space-y-1.5">
            <p className="font-display text-[11px] font-extrabold uppercase tracking-[0.1em] text-[var(--pr-text-muted)]">
              {t('summary.socialAttributesHeading')}
            </p>
            {socialAttrs.map(({ key }) => {
              const val = socialAttributes[key] ?? 1;
              const socialLabel = getLocalizedAttributeLabel(key, lang);
              const socialContent = (
                <>
                  <span className="font-display inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-white">
                    <span>{socialLabel}</span>
                    {effectiveOnOpenSkillCheck && (
                      <Dices
                        className="h-3 w-3 shrink-0 opacity-70 transition-opacity group-hover:opacity-100"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <ValueDotTrack
                    value={val}
                    max={5}
                    totalSlots={Math.max(5, val)}
                    ariaLabel={t('summary.dotValueAria', {
                      value: val,
                      max: 5,
                    })}
                    tone="dark"
                  />
                </>
              );
              if (effectiveOnOpenSkillCheck) {
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      effectiveOnOpenSkillCheck({
                        actorKind: 'pokemon',
                        pokemonId: pokemon.instanceId,
                        attribute: key,
                        skill: 'none',
                      })
                    }
                    title={t('summary.rollCheckTitle', { label: socialLabel })}
                    className="pr-social-bar group flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-left shadow-2xs transition-all hover:brightness-110"
                  >
                    {socialContent}
                  </button>
                );
              }
              return (
                <div
                  key={key}
                  className="pr-social-bar flex items-center justify-between gap-2 px-3 py-1.5 shadow-2xs"
                >
                  {socialContent}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2 content-start">
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2">
              <p className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                {t('summary.natureLabel')}
              </p>
              <p className="font-display text-xs font-extrabold text-[var(--pr-text)]">
                {pokemon.nature
                  ? getLocalizedNatureLabel(pokemon.nature, lang)
                  : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2">
              <p className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                {t('summary.trainingPointsLabel')}
              </p>
              <p className="font-mono-num text-xs font-extrabold text-[var(--pr-text)]">
                {pokemon.trainingPoints ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2">
              <div className="flex items-center justify-between gap-1">
                <p className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                  {t('summary.happinessLabel')}
                </p>
                <span className="font-mono-num text-[11px] font-extrabold text-[var(--pr-text)]">
                  {happiness} / 5
                </span>
              </div>
              <div className="mt-1">
                <StatDots
                  value={happiness}
                  max={5}
                  size="sm"
                  interactive={Boolean(effectiveOnSetHappiness)}
                  onSelect={
                    effectiveOnSetHappiness
                      ? (nextVal) =>
                          effectiveOnSetHappiness(
                            Math.min(5, Math.max(0, nextVal)),
                          )
                      : undefined
                  }
                  ariaLabel={t('summary.happinessLabel')}
                />
              </div>
            </div>
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2">
              <div className="flex items-center justify-between gap-1">
                <p className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                  {t('summary.loyaltyLabel')}
                </p>
                <span className="font-mono-num text-[11px] font-extrabold text-[var(--pr-text)]">
                  {loyalty} / 5
                </span>
              </div>
              <div className="mt-1">
                <StatDots
                  value={loyalty}
                  max={5}
                  size="sm"
                  interactive={Boolean(effectiveOnSetLoyalty)}
                  onSelect={
                    effectiveOnSetLoyalty
                      ? (nextVal) =>
                          effectiveOnSetLoyalty(
                            Math.min(5, Math.max(0, nextVal)),
                          )
                      : undefined
                  }
                  ariaLabel={t('summary.loyaltyLabel')}
                />
              </div>
            </div>
            {weaknesses.length > 0 && (
              <div className="col-span-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2">
                <p className="mb-1.5 text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                  {t('summary.weaknessesHeading', {
                    types: species.types
                      .map((typeKey) => getLocalizedTypeLabel(typeKey, lang))
                      .join(' / '),
                  })}
                </p>
                <div className="flex flex-wrap gap-1">
                  {weaknesses.map((wType) => (
                    <TypeBadge
                      key={wType}
                      type={wType}
                      typeChart={data.typeChart}
                      size="xs"
                      showIcon={false}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
