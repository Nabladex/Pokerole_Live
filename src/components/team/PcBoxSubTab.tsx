import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpDown,
  Eye,
  Info,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import teamTwoSketchImg from '../../assets/corebook/sketches/team-2.webp';
import {
  RANK_ORDER,
  calculateDerivedStats,
  getRankConfig,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  getLocalizedAbilityName,
  getLocalizedItemName,
  getLocalizedRankLabel,
  getLocalizedSpeciesName,
  getLocalizedTypeLabel,
  useI18n,
} from '../../i18n';
import { getLocalizedSubtreeLangProps } from '../../i18n/unlocalizedLang';
import type {
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  RankId,
} from '../../types';
import { HpHeartIcon, PokeballIcon } from '../icons';
import { PlayerSummarySheet } from '../PlayerSummarySheet';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import { useModalDialog } from '../ui/useModalDialog';
import {
  getLocalizedPhysicalAttrs,
  getLocalizedSkillGroups,
  getLocalizedSocialAttrs,
} from './helpers';
import {
  filterAndSortPcBox,
  getPcBoxTypeOptions,
  type PcBoxSortMode,
} from './pcBoxFilterHelpers';
import type { TeamTabCtx } from './useTeamTabController';

interface PcBoxSubTabProps {
  ctx: TeamTabCtx;
  data: GameData;
}

interface PcBoxInspectModalProps {
  data: GameData;
  pokemon: PokemonInstance;
  species: PokemonSpecies;
  derived: ReturnType<typeof calculateDerivedStats>;
  team: PokemonInstance[];
  swappableTeam: PokemonInstance[];
  pcBoxBusy: boolean;
  onClose: () => void;
  onWithdraw: (instanceId: string, nickname: string) => Promise<void> | void;
  onSwap: (
    teamInstanceId: string,
    boxInstanceId: string,
    teamNickname: string,
    boxNickname: string,
  ) => Promise<void> | void;
}

function PcBoxInspectModal({
  data,
  pokemon,
  species,
  derived,
  team,
  swappableTeam,
  pcBoxBusy,
  onClose,
  onWithdraw,
  onSwap,
}: PcBoxInspectModalProps) {
  const { lang, t } = useI18n();
  const localizedLangProps = getLocalizedSubtreeLangProps(lang);
  const titleId = useId();
  const [swapPickerOpen, setSwapPickerOpen] = useState(false);

  const { dialogRef, requestClose, handleCancel, handleClose } = useModalDialog(
    {
      open: true,
      onClose,
      busy: pcBoxBusy,
    },
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleBackdropClick = (e: MouseEvent) => {
      if (e.target === dialog) {
        requestClose();
      }
    };
    dialog.addEventListener('click', handleBackdropClick);
    return () => dialog.removeEventListener('click', handleBackdropClick);
  }, [dialogRef, requestClose]);

  const physicalAttrs = useMemo(() => getLocalizedPhysicalAttrs(lang), [lang]);
  const socialAttrs = useMemo(() => getLocalizedSocialAttrs(lang), [lang]);
  const skillGroups = useMemo(() => getLocalizedSkillGroups(lang), [lang]);
  const skillLimit = getRankConfig(pokemon.rank).skillLimit;

  const canWithdraw = team.length < 6;
  const canSwap = team.length >= 6 && swappableTeam.length > 0;
  const allPartyInArena = team.length >= 6 && swappableTeam.length === 0;

  return (
    <dialog
      {...localizedLangProps}
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleClose}
      className="pr-dialog w-[calc(100vw-1rem)] max-w-5xl max-h-[92dvh] overflow-hidden p-0"
    >
      <div className="flex max-h-[92dvh] flex-col">
        {/* Sticky Modal Header */}
        <div className="pr-sheet-header shrink-0 gap-2 px-4 py-3">
          <h2
            id={titleId}
            className="font-display min-w-0 truncate text-sm font-bold text-[var(--pr-text)] sm:text-base"
          >
            {t('team.pcBox.modalTitle', { name: pokemon.nickname })}
          </h2>
          <button
            type="button"
            disabled={pcBoxBusy}
            onClick={requestClose}
            aria-label={t('team.pcBox.modalCloseAria')}
            className="pr-btn-secondary inline-flex h-10 w-10 shrink-0 items-center justify-center p-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Read-Only Sheet Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
          <PlayerSummarySheet
            data={data}
            pokemon={pokemon}
            species={species}
            derived={derived}
            skillLimit={skillLimit}
            physicalAttrs={physicalAttrs}
            socialAttrs={socialAttrs}
            skillGroups={skillGroups}
            readOnlyBox
          />
        </div>

        {/* Sticky Modal Footer */}
        <div className="shrink-0 space-y-2 border-t border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-4 py-3">
          {allPartyInArena && (
            <output className="flex items-center gap-2 rounded-lg border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs font-semibold text-[var(--pr-accent-gold-text)]">
              <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('team.pcBox.modalAllInArenaNotice')}</span>
            </output>
          )}

          {canSwap && swapPickerOpen && (
            <div className="space-y-1.5 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-surface)] p-2.5">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--pr-accent-sky-text)]">
                <span>{t('team.pcBox.swapWithLabel')}</span>
                <button
                  type="button"
                  onClick={() => setSwapPickerOpen(false)}
                  className="pr-btn-compact min-h-8 px-2 text-xs text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                >
                  {t('common.cancel')}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {swappableTeam.map((tPkmn) => (
                  <button
                    key={tPkmn.instanceId}
                    type="button"
                    disabled={pcBoxBusy}
                    onClick={() =>
                      void onSwap(
                        tPkmn.instanceId,
                        pokemon.instanceId,
                        tPkmn.nickname,
                        pokemon.nickname,
                      )
                    }
                    className="min-h-10 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text)] transition-colors hover:border-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/15 disabled:opacity-50"
                  >
                    {tPkmn.nickname}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {canWithdraw && (
              <button
                type="button"
                disabled={pcBoxBusy}
                onClick={() => void onWithdraw(pokemon.instanceId, pokemon.nickname)}
                className="min-h-10 flex-1 rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-3 text-xs font-semibold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t('team.pcBox.withdrawButton')}
              </button>
            )}

            {canSwap && !swapPickerOpen && (
              <button
                type="button"
                disabled={pcBoxBusy}
                onClick={() => setSwapPickerOpen(true)}
                className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-3 text-xs font-semibold text-[var(--pr-accent-sky-text)] transition-colors hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-40"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('team.pcBox.swapButton')}</span>
              </button>
            )}

            <button
              type="button"
              disabled={pcBoxBusy}
              onClick={requestClose}
              className={`pr-btn-secondary min-h-10 px-4 text-xs font-semibold ${
                allPartyInArena ? 'w-full' : 'min-w-[110px]'
              }`}
            >
              {t('team.pcBox.modalCloseButton')}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

export function PcBoxSubTab({ ctx, data }: PcBoxSubTabProps) {
  const { lang, t } = useI18n();
  const {
    activeArenaInstanceIds,
    activeDefenseMode,
    box,
    confirmReleaseBoxId,
    effectiveSubTab,
    handleReleaseFromBox,
    handleSwapWithBox,
    handleWithdrawFromBox,
    inspectedBoxId: ctxInspectedBoxId,
    pcBoxBusy,
    setActiveSubTab,
    setConfirmReleaseBoxId,
    setInspectedBoxId: ctxSetInspectedBoxId,
    setSwapTargetBoxId,
    swapTargetBoxId,
    team,
  } = ctx;

  // Ephemeral filter/sort state (never persisted to localStorage or Firestore)
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<PokemonType | ''>('');
  const [rankFilter, setRankFilter] = useState<RankId | ''>('');
  const [sortBy, setSortBy] = useState<PcBoxSortMode>('default');
  const [localInspectedBoxId, setLocalInspectedBoxId] = useState<string | null>(
    null,
  );

  const inspectedBoxId =
    ctxSetInspectedBoxId !== undefined
      ? (ctxInspectedBoxId ?? null)
      : localInspectedBoxId;
  const setInspectedBoxId = useCallback(
    (nextId: string | null) => {
      if (ctxSetInspectedBoxId) {
        ctxSetInspectedBoxId(nextId);
      } else {
        setLocalInspectedBoxId(nextId);
      }
    },
    [ctxSetInspectedBoxId],
  );

  const searchInputId = useId();
  const typeSelectId = useId();
  const rankSelectId = useId();
  const sortSelectId = useId();

  const swappableTeam = useMemo(
    () => team.filter((member) => !activeArenaInstanceIds.has(member.instanceId)),
    [team, activeArenaInstanceIds],
  );

  const typeOptions = useMemo(
    () => getPcBoxTypeOptions(box, data, lang),
    [box, data, lang],
  );

  const filteredBox = useMemo(
    () =>
      filterAndSortPcBox(box, data, {
        query: searchQuery,
        typeFilter,
        rankFilter,
        sortBy,
        lang,
        defenseMode: activeDefenseMode,
      }),
    [box, data, searchQuery, typeFilter, rankFilter, sortBy, lang, activeDefenseMode],
  );

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    typeFilter !== '' ||
    rankFilter !== '' ||
    sortBy !== 'default';

  const isFiltered =
    searchQuery.trim() !== '' || typeFilter !== '' || rankFilter !== '';

  const resetFilters = () => {
    setSearchQuery('');
    setTypeFilter('');
    setRankFilter('');
    setSortBy('default');
  };

  const inspectedPokemon = useMemo(
    () =>
      inspectedBoxId
        ? (box.find((p) => p.instanceId === inspectedBoxId) ?? null)
        : null,
    [box, inspectedBoxId],
  );
  const inspectedSpecies = inspectedPokemon
    ? data.speciesMap[inspectedPokemon.speciesId]
    : undefined;
  const inspectedDerived = useMemo(
    () =>
      inspectedPokemon && inspectedSpecies
        ? calculateDerivedStats(
            inspectedPokemon,
            inspectedSpecies,
            activeDefenseMode,
          )
        : null,
    [inspectedPokemon, inspectedSpecies, activeDefenseMode],
  );

  const handleCloseInspectModal = useCallback(() => {
    setInspectedBoxId(null);
  }, [setInspectedBoxId]);

  return (
    <>
      {/* Box PC (N) */}
      {effectiveSubTab === 'box' && (
        <section
          aria-label={t('team.pcBox.sectionAria')}
          className="pr-card-editorial pr-sketch-container"
        >
          <div className="pr-sheet-header min-h-11 flex-wrap gap-2">
            <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
              <PokeballIcon
                size={16}
                className="shrink-0 text-[var(--pr-accent-sky)]"
              />
              <span>{t('team.pcBox.header', { count: box.length })}</span>
              {team.length >= 6 && (
                <span className="rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold-text)]">
                  {t('team.pcBox.teamFullBadge')}
                </span>
              )}
            </span>
            {box.length > 0 && isFiltered && (
              <span className="font-mono-num rounded-md border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-sky-text)]">
                {t('team.pcBox.shownCount', {
                  shown: filteredBox.length,
                  total: box.length,
                })}
              </span>
            )}
          </div>

          <div className="relative space-y-3 p-4">
            {box.length === 0 ? (
              <div className="pr-sketch-container pr-panel-inset pr-paper-surface border-dashed border-[var(--pr-border-strong)] p-8 text-center">
                <img
                  src={teamTwoSketchImg}
                  alt=""
                  aria-hidden="true"
                  className="pr-sketch-watermark pr-sketch-subtle right-2 top-1/2 w-52 -translate-y-1/2 object-contain"
                />
                <p className="relative z-10 text-xs text-[var(--pr-text-muted)]">
                  {t('team.pcBox.empty')}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('squadra')}
                  className="pr-btn-secondary relative z-10 mt-3 inline-flex min-h-9 items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold"
                >
                  <PokeballIcon size={14} className="shrink-0" />
                  <span>{t('team.pcBox.backToTeam')}</span>
                </button>
              </div>
            ) : (
              <>
                {/* Search, Filter & Sort Toolbar */}
                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] p-2.5">
                  <div className="relative">
                    <label htmlFor={searchInputId} className="sr-only">
                      {t('team.pcBox.searchLabel')}
                    </label>
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--pr-text-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      id={searchInputId}
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t('team.pcBox.searchPlaceholder')}
                      className="pr-input min-h-10 w-full pl-9 pr-9 text-xs sm:text-sm"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label={t('team.pcBox.clearSearchAria')}
                        className="pr-btn-compact absolute right-1 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-[112px] flex-1 sm:flex-none">
                      <label htmlFor={typeSelectId} className="sr-only">
                        {t('team.pcBox.filterTypeLabel')}
                      </label>
                      <select
                        id={typeSelectId}
                        value={typeFilter}
                        onChange={(e) =>
                          setTypeFilter(e.target.value as PokemonType | '')
                        }
                        className="pr-input min-h-10 w-full px-2.5 text-xs font-medium"
                      >
                        <option value="">{t('team.pcBox.allTypes')}</option>
                        {typeOptions.map((typeKey) => (
                          <option key={typeKey} value={typeKey}>
                            {getLocalizedTypeLabel(typeKey, lang)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-[112px] flex-1 sm:flex-none">
                      <label htmlFor={rankSelectId} className="sr-only">
                        {t('team.pcBox.filterRankLabel')}
                      </label>
                      <select
                        id={rankSelectId}
                        value={rankFilter}
                        onChange={(e) =>
                          setRankFilter(e.target.value as RankId | '')
                        }
                        className="pr-input min-h-10 w-full px-2.5 text-xs font-medium"
                      >
                        <option value="">{t('team.pcBox.allRanks')}</option>
                        {RANK_ORDER.map((rankId) => (
                          <option key={rankId} value={rankId}>
                            {getLocalizedRankLabel(rankId, lang)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="relative min-w-[120px] flex-1 sm:flex-none">
                      <label htmlFor={sortSelectId} className="sr-only">
                        {t('team.pcBox.sortLabel')}
                      </label>
                      <ArrowUpDown
                        className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pr-text-muted)]"
                        aria-hidden="true"
                      />
                      <select
                        id={sortSelectId}
                        value={sortBy}
                        onChange={(e) =>
                          setSortBy(e.target.value as PcBoxSortMode)
                        }
                        className="pr-input min-h-10 w-full pl-8 pr-2.5 text-xs font-medium"
                      >
                        <option value="default">
                          {t('team.pcBox.sortDefault')}
                        </option>
                        <option value="name">{t('team.pcBox.sortName')}</option>
                        <option value="rank">{t('team.pcBox.sortRank')}</option>
                        <option value="hp">{t('team.pcBox.sortHp')}</option>
                      </select>
                    </div>

                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="pr-btn-secondary inline-flex min-h-10 items-center gap-1.5 px-3 text-xs font-semibold"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('team.pcBox.resetFilters')}</span>
                      </button>
                    )}

                    <span className="font-mono-num ml-auto text-xs font-semibold text-[var(--pr-text-muted)]">
                      {t('team.pcBox.shownCount', {
                        shown: filteredBox.length,
                        total: box.length,
                      })}
                    </span>
                  </div>
                </div>

                {filteredBox.length === 0 ? (
                  <div className="pr-panel-inset border-dashed border-[var(--pr-border-strong)] p-6 text-center">
                    <p className="text-xs text-[var(--pr-text-muted)]">
                      {t('team.pcBox.emptyFiltered')}
                    </p>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="pr-btn-secondary mt-3 inline-flex min-h-10 items-center gap-1.5 px-3.5 text-xs font-semibold"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('team.pcBox.resetFilters')}</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredBox.map((pkmn) => {
                      const sp = data.speciesMap[pkmn.speciesId];
                      const localizedSpeciesName = sp
                        ? getLocalizedSpeciesName(sp, lang)
                        : null;
                      const boxStats = sp
                        ? calculateDerivedStats(pkmn, sp, activeDefenseMode)
                        : null;
                      const ability = data.abilitiesMap[pkmn.abilityId];
                      const abilityLabel = ability
                        ? getLocalizedAbilityName(ability, lang)
                        : pkmn.abilityId;
                      const heldItemId = pkmn.heldItem?.trim() || undefined;
                      const heldItem = heldItemId
                        ? data.itemsMap[heldItemId]
                        : undefined;
                      const heldItemLabel = heldItem
                        ? getLocalizedItemName(heldItem, lang)
                        : heldItemId;

                      const isSwapping = swapTargetBoxId === pkmn.instanceId;
                      const isConfirmingRelease =
                        confirmReleaseBoxId === pkmn.instanceId;

                      return (
                        <div
                          key={pkmn.instanceId}
                          className="pr-panel-inset flex flex-col justify-between gap-2.5 p-3"
                        >
                          <div className="space-y-1.5">
                            <button
                              type="button"
                              onClick={() => setInspectedBoxId(pkmn.instanceId)}
                              title={t('team.pcBox.inspectAria', {
                                name: pkmn.nickname,
                              })}
                              className="group flex min-h-10 w-full items-start justify-between gap-2 rounded-lg text-left transition-colors hover:bg-[var(--pr-surface-hover)]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pr-accent-sky)]"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <PokemonSprite
                                  species={sp}
                                  speciesId={pkmn.speciesId}
                                  name={localizedSpeciesName ?? pkmn.nickname}
                                  typeChart={data.typeChart}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <div className="font-display truncate text-sm font-bold text-[var(--pr-text)] group-hover:text-[var(--pr-accent-sky-text)]">
                                    {pkmn.nickname}
                                  </div>
                                  {localizedSpeciesName &&
                                    localizedSpeciesName !== pkmn.nickname && (
                                      <div className="truncate text-[11px] text-[var(--pr-text-muted)]">
                                        {localizedSpeciesName}
                                      </div>
                                    )}
                                  <div className="mt-1 flex flex-wrap items-center gap-1">
                                    <RankBadge rank={pkmn.rank} />
                                    {sp?.types.map((typeKey) => (
                                      <TypeBadge
                                        key={typeKey}
                                        type={typeKey}
                                        typeChart={data.typeChart}
                                        size="sm"
                                      />
                                    ))}
                                    {pkmn.canGigamax && (
                                      <span className="inline-flex items-center rounded border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-1 py-0.5 text-[10px] font-extrabold tracking-wider text-[var(--pr-accent-crimson-text)]">
                                        G-MAX
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <span className="font-mono-num inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--pr-text-muted)]">
                                <HpHeartIcon
                                  size={11}
                                  className="shrink-0 text-[var(--pr-accent-crimson-text)]"
                                />
                                {pkmn.currentHp}
                                {boxStats ? `/${boxStats.maxHp}` : ''}
                              </span>
                            </button>

                            {/* Compact secondary info line: Ability + Held Item */}
                            {(abilityLabel || heldItemLabel) && (
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-[var(--pr-border)]/70 pt-1.5 text-[11px] text-[var(--pr-text-muted)]">
                                {abilityLabel && (
                                  <span className="truncate">
                                    <span className="font-semibold text-[var(--pr-text-subtle)]">
                                      {t('team.pcBox.abilityPrefix')}:{' '}
                                    </span>
                                    <span className="font-medium text-[var(--pr-text)]">
                                      {abilityLabel}
                                    </span>
                                  </span>
                                )}
                                {abilityLabel && heldItemLabel && (
                                  <span aria-hidden="true">·</span>
                                )}
                                {heldItemLabel && (
                                  <span className="truncate">
                                    <span className="font-semibold text-[var(--pr-text-subtle)]">
                                      {t('team.pcBox.heldItemPrefix')}:{' '}
                                    </span>
                                    <span className="font-medium text-[var(--pr-text)]">
                                      {heldItemLabel}
                                    </span>
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          {isSwapping ? (
                            <div className="space-y-1.5 rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-surface)] p-2">
                              <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--pr-accent-sky)]">
                                <span>{t('team.pcBox.swapWithLabel')}</span>
                                <button
                                  type="button"
                                  onClick={() => setSwapTargetBoxId(null)}
                                  className="pr-btn-compact text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                                >
                                  {t('common.cancel')}
                                </button>
                              </div>
                              {swappableTeam.length === 0 ? (
                                <p className="text-[11px] text-[var(--pr-accent-gold)]">
                                  {t('team.pcBox.allInArena')}
                                </p>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {swappableTeam.map((tPkmn) => (
                                    <button
                                      key={tPkmn.instanceId}
                                      type="button"
                                      disabled={pcBoxBusy}
                                      onClick={() =>
                                        void handleSwapWithBox(
                                          tPkmn.instanceId,
                                          pkmn.instanceId,
                                          tPkmn.nickname,
                                          pkmn.nickname,
                                        )
                                      }
                                      className="min-h-8 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-1 text-xs font-semibold text-[var(--pr-text)] hover:border-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/15 disabled:opacity-50"
                                    >
                                      {tPkmn.nickname}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : isConfirmingRelease ? (
                            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 px-2.5 py-1.5">
                              <span className="text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]">
                                {t('team.pcBox.confirmReleasePrompt', {
                                  name: pkmn.nickname,
                                })}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={pcBoxBusy}
                                  onClick={() =>
                                    void handleReleaseFromBox(
                                      pkmn.instanceId,
                                      pkmn.nickname,
                                    )
                                  }
                                  className="pr-btn-primary min-h-8 px-2.5 py-1 text-xs"
                                >
                                  {t('common.confirm')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmReleaseBoxId(null)}
                                  className="pr-btn-secondary min-h-8 px-2 py-1 text-xs"
                                >
                                  {t('common.cancel')}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setInspectedBoxId(pkmn.instanceId)}
                                className="pr-btn-secondary inline-flex min-h-10 items-center justify-center gap-1 px-2.5 text-xs font-semibold"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{t('team.pcBox.inspectButton')}</span>
                              </button>

                              {team.length < 6 ? (
                                <button
                                  type="button"
                                  disabled={pcBoxBusy}
                                  onClick={() =>
                                    void handleWithdrawFromBox(
                                      pkmn.instanceId,
                                      pkmn.nickname,
                                    )
                                  }
                                  className="min-h-10 flex-1 rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2.5 text-xs font-semibold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  {t('team.pcBox.withdrawButton')}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={pcBoxBusy}
                                  onClick={() => {
                                    setConfirmReleaseBoxId(null);
                                    setSwapTargetBoxId(pkmn.instanceId);
                                  }}
                                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-2.5 text-xs font-semibold text-[var(--pr-accent-sky-text)] transition-colors hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-40"
                                >
                                  <ArrowLeftRight
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>{t('team.pcBox.swapButton')}</span>
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={pcBoxBusy}
                                onClick={() => {
                                  setSwapTargetBoxId(null);
                                  setConfirmReleaseBoxId(pkmn.instanceId);
                                }}
                                aria-label={t('team.pcBox.releaseAria', {
                                  name: pkmn.nickname,
                                })}
                                className="pr-btn-secondary min-h-10 px-2.5 py-1.5 text-xs hover:border-[var(--pr-accent-crimson)]/60 hover:text-[var(--pr-accent-crimson-text)]"
                              >
                                <Trash2
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>{t('team.pcBox.releaseButton')}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {effectiveSubTab === 'box' &&
        inspectedPokemon &&
        inspectedSpecies &&
        inspectedDerived && (
          <PcBoxInspectModal
            data={data}
            pokemon={inspectedPokemon}
            species={inspectedSpecies}
            derived={inspectedDerived}
            team={team}
            swappableTeam={swappableTeam}
            pcBoxBusy={pcBoxBusy}
            onClose={handleCloseInspectModal}
            onWithdraw={handleWithdrawFromBox}
            onSwap={handleSwapWithBox}
          />
        )}
    </>
  );
}
