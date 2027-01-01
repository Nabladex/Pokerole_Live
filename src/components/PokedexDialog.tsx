import {
  Fragment,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import squirtleSketchImg from '../assets/corebook/sketches/squirtle.webp';
import {
  CheckCircle2,
  ChevronDown,
  Eye,
  HelpCircle,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  getPokedexCompletionStats,
  normalizePokedexTracker,
} from '../engine';
import {
  areSpeciesDetailsLoaded,
  ensureSpeciesDetails,
  useSpeciesDetails,
  type GameData,
} from '../hooks/useGameData';
import {
  compareLocalizedText,
  getLocalizedMoveCategoryLabel,
  getLocalizedMoveEffect,
  getLocalizedMoveName,
  getLocalizedSpeciesName,
  getLocalizedTypeLabel,
  useI18n,
} from '../i18n';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { PokemonSpecies, PokemonType } from '../types';
import {
  COREBOOK_TYPE_COLORS,
  getContrastTextForHex,
  MoveCategoryIcon,
  PokeballIcon,
} from './icons';
import { AbilityDexTab } from './pokedex/AbilityDexTab';
import {
  PAGE_SIZE,
  POKEMON_TYPES,
  type PokedexTabId,
} from './pokedex/constants';
import { MoveDexTab } from './pokedex/MoveDexTab';
import {
  formatAccuracyPool,
  formatDamagePool,
  formatMoveTarget,
  getMoveSpecialTags,
} from './pokedex/moveFormat';
import { SpeciesDetailCard } from './pokedex/SpeciesDetailCard';
import { TypeChartTab } from './pokedex/TypeChartTab';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { TypeBadge } from './TypeBadge';
import { StatusMessage } from './ui/StatusMessage';
import { TabList, type TabListItem } from './ui/TabList';
import { TabPanel } from './ui/TabPanel';
import { useModalDialog } from './ui/useModalDialog';

export interface PokedexLearnsetCardProps {
  learnset: PokemonSpecies['learnset'];
  movesMap: GameData['movesMap'];
  typeChart: GameData['typeChart'];
  primaryTypeColor: string;
  headerInk: string;
  detailsLoading: boolean;
  detailsError: string | null;
  onRetryDetails: () => void;
  defaultExpandedRowKey?: string | null;
}

export function PokedexLearnsetCard({
  learnset,
  movesMap,
  typeChart,
  primaryTypeColor,
  headerInk,
  detailsLoading,
  detailsError,
  onRetryDetails,
  defaultExpandedRowKey = null,
}: PokedexLearnsetCardProps) {
  const { t, lang } = useI18n();
  const panelPrefix = useId();
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(
    defaultExpandedRowKey,
  );

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)]">
      <div
        className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider sm:hidden"
        style={{
          backgroundColor: primaryTypeColor,
          color: headerInk,
        }}
      >
        <span>{t('pokedex.learnset.moveName')}</span>
        <span className="shrink-0">
          {t('pokedex.learnset.rank')} · {t('pokedex.learnset.type')}
        </span>
      </div>
      <div
        className="hidden items-center gap-1.5 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider sm:grid sm:grid-cols-[112px_74px_1fr]"
        style={{
          backgroundColor: primaryTypeColor,
          color: headerInk,
        }}
      >
        <span>{t('pokedex.learnset.rank')}</span>
        <span>{t('pokedex.learnset.type')}</span>
        <span>{t('pokedex.learnset.moveName')}</span>
      </div>
      {learnset.length === 0 ? (
        <div className="p-4 text-center text-xs text-[var(--pr-text-muted)]">
          {detailsLoading && <p>{t('pokedex.learnset.loading')}</p>}
          <StatusMessage
            as="div"
            variant="error"
            className="space-y-2"
            contentClassName="block"
            action={
              <button
                type="button"
                onClick={onRetryDetails}
                className="pr-btn-secondary px-2.5 py-1 text-[11px]"
              >
                {t('shell.retry')}
              </button>
            }
          >
            {!detailsLoading ? detailsError : null}
          </StatusMessage>
          {!detailsLoading && !detailsError && (
            <p>{t('pokedex.learnset.empty')}</p>
          )}
        </div>
      ) : (
        <div className="max-h-80 divide-y divide-[var(--pr-border)] overflow-y-auto">
          {learnset.map((entry, idx) => {
            const move = movesMap[entry.moveId];
            const rowKey = `${entry.moveId}-${idx}`;
            const isExpanded = expandedRowKey === rowKey;
            const panelId = `${panelPrefix}-${idx}`;
            const tags = move ? getMoveSpecialTags(move, t) : [];
            const effectText = move
              ? getLocalizedMoveEffect(move, lang) || t('pokedex.move.noEffect')
              : t('pokedex.move.noEffect');

            return (
              <Fragment key={rowKey}>
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={panelId}
                  onClick={() =>
                    setExpandedRowKey((cur) => (cur === rowKey ? null : rowKey))
                  }
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    minHeight: '36px',
                    cursor: 'pointer',
                  }}
                  className="flex flex-col gap-1 px-2.5 py-1.5 text-[11px] odd:bg-[var(--pr-surface)] even:bg-[var(--pr-surface-alt)]/55 sm:grid sm:grid-cols-[112px_74px_1fr] sm:items-center sm:gap-1.5"
                >
                  <span className="order-1 flex min-w-0 items-center gap-1.5 sm:order-3">
                    {move && (
                      <MoveCategoryIcon
                        category={move.category}
                        size={12}
                        className="shrink-0"
                      />
                    )}
                    <span className="min-w-0 break-words font-semibold text-[var(--pr-text)] sm:truncate">
                      {move ? getLocalizedMoveName(move, lang) : entry.moveId}
                    </span>
                    <ChevronDown
                      className={`ml-auto h-3.5 w-3.5 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </span>
                  <span className="order-2 flex flex-wrap items-center gap-1.5 sm:contents">
                    <span className="min-w-0 sm:order-1">
                      <RankBadge rank={entry.rank} size="sm" />
                    </span>
                    <span className="min-w-0 sm:order-2">
                      {move ? (
                        <TypeBadge
                          type={move.type}
                          typeChart={typeChart}
                          size="xs"
                          showIcon={false}
                        />
                      ) : (
                        <span className="text-[10px] text-[var(--pr-text-subtle)]">—</span>
                      )}
                    </span>
                  </span>
                </button>

                {isExpanded && (
                  <div
                    id={panelId}
                    className="space-y-2 border-t border-[var(--pr-border)] bg-[var(--pr-surface-alt)]/80 px-3 py-2.5 text-[11px]"
                  >
                    {move ? (
                      <>
                        <div className="space-y-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2 font-mono-num text-[11px]">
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
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="text-[var(--pr-text-muted)]">
                              {t('pokedex.move.category')}:
                            </span>
                            <span className="font-semibold text-[var(--pr-text)]">
                              {getLocalizedMoveCategoryLabel(move.category, lang)}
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
                          {effectText}
                        </p>
                      </>
                    ) : (
                      <p className="text-[var(--pr-text-muted)]">
                        {t('pokedex.move.noEffect')}
                      </p>
                    )}
                  </div>
                )}
              </Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}

type PokedexStatusFilter = 'all' | 'caught' | 'seen_only' | 'unseen';

interface PokedexDialogProps {
  open: boolean;
  onClose: () => void;
  data: GameData | null;
}

export function PokedexDialog({
  open,
  onClose: onCloseProp,
  data,
}: PokedexDialogProps) {
  const { t, lang } = useI18n();
  const {
    dialogRef,
    requestClose: onClose,
    handleCancel,
    handleClose,
  } = useModalDialog({ open, onClose: onCloseProp });
  const titleId = useId();
  const tabIdPrefix = useId();
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  const trainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const box = useGameStore((s) => s.box);
  const markLocalPokedexSeen = useGameStore((s) => s.markLocalPokedexSeen);
  const markLocalPokedexCaught = useGameStore((s) => s.markLocalPokedexCaught);
  const syncLocalPokedexFromRoster = useGameStore(
    (s) => s.syncLocalPokedexFromRoster,
  );

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomRole = useRoomStore((s) => s.role);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomPlayersMap = useRoomStore((s) => s.roomDoc?.players);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const markRoomPokedexSeen = useRoomStore((s) => s.markRoomPokedexSeen);
  const markRoomPokedexCaught = useRoomStore((s) => s.markRoomPokedexCaught);

  const isRoomActive = Boolean(
    roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isRoomLive = Boolean(isRoomActive && hasRoomDoc);
  const isMasterLive = isRoomLive && roomRole === 'master';
  const canQuickMark = !isRoomActive || roomRole === 'master';

  const [activeTab, setActiveTab] = useState<PokedexTabId>('species');
  const [abilityJump, setAbilityJump] = useState<{
    token: number;
    query: string;
    abilityId: string | null;
  }>({ token: 0, query: '', abilityId: null });
  const [typeChartJump, setTypeChartJump] = useState<{
    token: number;
    defenders?: readonly PokemonType[];
  }>({ token: 0 });

  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<PokedexStatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<PokemonType | ''>('');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(() => new Set());
  const busyIdsRef = useRef<Set<string>>(new Set());
  const [syncBusy, setSyncBusy] = useState(false);
  const [selectedSpecies, setSelectedSpecies] = useState<PokemonSpecies | null>(
    null,
  );
  const selectedSpeciesId = selectedSpecies?.id ?? null;
  const selectedSpeciesDetails = useSpeciesDetails(selectedSpeciesId);
  const [detailsErrorState, setDetailsErrorState] = useState<{
    speciesId: string;
    message: string | null;
  } | null>(null);
  const [detailsAttempt, setDetailsAttempt] = useState(0);
  const detailsError =
    selectedSpeciesId && detailsErrorState?.speciesId === selectedSpeciesId
      ? (detailsErrorState.message ?? t('pokedex.detailsLoadError'))
      : null;
  const detailsLoading =
    open &&
    Boolean(selectedSpeciesId) &&
    (!selectedSpeciesDetails &&
      (!data || !areSpeciesDetailsLoaded([selectedSpeciesId!]))) &&
    !detailsError;
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!open || !selectedSpeciesId || !data) return;
    if (areSpeciesDetailsLoaded([selectedSpeciesId])) return;
    let active = true;
    ensureSpeciesDetails([selectedSpeciesId])
      .then(() => {
        if (!active) return;
        setDetailsErrorState(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setDetailsErrorState({
          speciesId: selectedSpeciesId,
          message: err instanceof Error ? err.message : null,
        });
      });
    return () => {
      active = false;
    };
  }, [open, selectedSpeciesId, data, detailsAttempt]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
    };
  }, []);

  const roomPlayers = useMemo(() => {
    if (!isRoomLive || !roomPlayersMap) return [];
    return Object.values(roomPlayersMap).sort((a, b) =>
      compareLocalizedText(a.trainerName, b.trainerName, lang),
    );
  }, [isRoomLive, roomPlayersMap, lang]);

  const effectiveTargetPlayer = useMemo(() => {
    if (!isRoomLive || !roomPlayersMap) return null;
    if (isMasterLive && selectedPlayerId && roomPlayersMap[selectedPlayerId]) {
      return roomPlayersMap[selectedPlayerId];
    }
    return roomPlayersMap[roomPlayerId] ?? null;
  }, [isRoomLive, isMasterLive, roomPlayersMap, selectedPlayerId, roomPlayerId]);

  const tracker = useMemo(() => {
    if (isRoomLive && effectiveTargetPlayer) {
      return normalizePokedexTracker(effectiveTargetPlayer.pokedex);
    }
    return normalizePokedexTracker(trainer.pokedex);
  }, [isRoomLive, effectiveTargetPlayer, trainer.pokedex]);

  const seenSet = useMemo(
    () => new Set(tracker.seenSpeciesIds),
    [tracker.seenSpeciesIds],
  );
  const caughtSet = useMemo(
    () => new Set(tracker.caughtSpeciesIds),
    [tracker.caughtSpeciesIds],
  );

  const allSpecies = useMemo(() => data?.pokedex ?? [], [data?.pokedex]);
  const indexedSpecies = useMemo(
    () =>
      allSpecies.map((sp) => {
        const dexStr = String(sp.dexNumber);
        return {
          species: sp,
          nameLower: sp.name.toLowerCase(),
          localizedNameLower: getLocalizedSpeciesName(sp, lang).toLowerCase(),
          idLower: sp.id.toLowerCase(),
          dexStr,
          dexPadded: dexStr.padStart(3, '0'),
        };
      }),
    [allSpecies, lang],
  );
  const stats = useMemo(
    () => getPokedexCompletionStats(tracker, allSpecies.length),
    [tracker, allSpecies.length],
  );

  const filteredSpecies = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const numericQuery = q.replace(/^#/, '');
    const out: PokemonSpecies[] = [];
    for (const entry of indexedSpecies) {
      const sp = entry.species;
      const isCaught = caughtSet.has(sp.id);
      const isSeen = isCaught || seenSet.has(sp.id);
      if (statusFilter === 'caught' && !isCaught) continue;
      if (statusFilter === 'seen_only' && (!isSeen || isCaught)) continue;
      if (statusFilter === 'unseen' && isSeen) continue;
      if (typeFilter && !sp.types.includes(typeFilter)) continue;
      if (q) {
        const nameMatch =
          entry.nameLower.includes(q) || entry.localizedNameLower.includes(q);
        const idMatch = entry.idLower.includes(q);
        const dexMatch =
          entry.dexStr.includes(numericQuery) ||
          entry.dexPadded.includes(numericQuery);
        if (!nameMatch && !idMatch && !dexMatch) continue;
      }
      out.push(sp);
    }
    return out;
  }, [
    indexedSpecies,
    caughtSet,
    seenSet,
    statusFilter,
    typeFilter,
    deferredSearchQuery,
  ]);

  const visibleSpecies = useMemo(
    () => filteredSpecies.slice(0, visibleCount),
    [filteredSpecies, visibleCount],
  );
  const hasMore = visibleCount < filteredSpecies.length;

  const tabs = useMemo<readonly TabListItem<PokedexTabId>[]>(
    () => [
      { id: 'species', label: t('pokedex.tabs.species') },
      { id: 'moves', label: t('pokedex.tabs.moves') },
      { id: 'abilities', label: t('pokedex.tabs.abilities') },
      { id: 'typeChart', label: t('pokedex.tabs.typeChart') },
    ],
    [t],
  );

  const scrollBodyToTop = () => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  };

  const handleOpenAbilityInDex = (abilityId: string, abilityLabel: string) => {
    setAbilityJump((prev) => ({
      token: prev.token + 1,
      query: abilityLabel,
      abilityId,
    }));
    setActiveTab('abilities');
    scrollBodyToTop();
  };

  const handleOpenTypeChart = (defenderTypes: readonly PokemonType[]) => {
    setTypeChartJump((prev) => ({
      token: prev.token + 1,
      defenders: [...defenderTypes],
    }));
    setActiveTab('typeChart');
    scrollBodyToTop();
  };

  const handleSelectSpeciesFromAbility = (sp: PokemonSpecies) => {
    setSelectedSpecies(sp);
    setActiveTab('species');
    scrollBodyToTop();
  };

  const pushNotice = (ok: boolean, text: string) => {
    if (noticeTimerRef.current !== null) {
      clearTimeout(noticeTimerRef.current);
    }
    setNotice({ ok, text });
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice((cur) => (cur?.text === text ? null : cur));
    }, 3500);
  };

  const handleSyncFromRoster = async () => {
    if (!canQuickMark || syncBusy) return;
    if (isRoomLive && effectiveTargetPlayer) {
      const targetTeam = effectiveTargetPlayer.team ?? [];
      const targetBox = effectiveTargetPlayer.pcBox ?? [];
      const speciesIds = Array.from(
        new Set(
          [...targetTeam, ...targetBox]
            .map((p) => p.speciesId)
            .filter(Boolean),
        ),
      );
      if (speciesIds.length === 0) {
        pushNotice(false, t('pokedex.notice.noRosterPokemon'));
        return;
      }
      setSyncBusy(true);
      try {
        const ok = await markRoomPokedexCaught(
          speciesIds,
          effectiveTargetPlayer.playerId,
        );
        if (ok) {
          pushNotice(
            true,
            t('pokedex.notice.syncLiveSuccess', { count: speciesIds.length }),
          );
        } else {
          pushNotice(false, t('pokedex.notice.syncLiveError'));
        }
      } finally {
        setSyncBusy(false);
      }
      return;
    }

    syncLocalPokedexFromRoster();
    const rosterCount = new Set(
      [...team, ...box].map((p) => p.speciesId).filter(Boolean),
    ).size;
    pushNotice(
      true,
      t('pokedex.notice.syncLocalSuccess', { count: rosterCount }),
    );
  };

  const handleMarkSeen = async (speciesId: string, speciesName: string) => {
    if (!canQuickMark) return;
    if (isRoomLive && effectiveTargetPlayer) {
      if (busyIdsRef.current.has(speciesId)) return;
      busyIdsRef.current.add(speciesId);
      setBusyIds(new Set(busyIdsRef.current));
      try {
        const ok = await markRoomPokedexSeen(
          speciesId,
          effectiveTargetPlayer.playerId,
        );
        if (ok) {
          pushNotice(
            true,
            t('pokedex.notice.markedSeen', { name: speciesName }),
          );
        } else {
          pushNotice(false, t('pokedex.notice.liveUpdateError'));
        }
      } finally {
        busyIdsRef.current.delete(speciesId);
        setBusyIds(new Set(busyIdsRef.current));
      }
      return;
    }
    markLocalPokedexSeen(speciesId);
    pushNotice(true, t('pokedex.notice.markedSeen', { name: speciesName }));
  };

  const handleMarkCaught = async (speciesId: string, speciesName: string) => {
    if (!canQuickMark) return;
    if (isRoomLive && effectiveTargetPlayer) {
      if (busyIdsRef.current.has(speciesId)) return;
      busyIdsRef.current.add(speciesId);
      setBusyIds(new Set(busyIdsRef.current));
      try {
        const ok = await markRoomPokedexCaught(
          speciesId,
          effectiveTargetPlayer.playerId,
        );
        if (ok) {
          pushNotice(
            true,
            t('pokedex.notice.markedCaught', { name: speciesName }),
          );
        } else {
          pushNotice(false, t('pokedex.notice.liveUpdateError'));
        }
      } finally {
        busyIdsRef.current.delete(speciesId);
        setBusyIds(new Set(busyIdsRef.current));
      }
      return;
    }
    markLocalPokedexCaught(speciesId);
    pushNotice(true, t('pokedex.notice.markedCaught', { name: speciesName }));
  };

  const targetDisplayName =
    isRoomLive && effectiveTargetPlayer
      ? effectiveTargetPlayer.trainerName
      : trainer.name;

  const activeSpecies = useMemo(() => {
    if (!selectedSpecies || !data) return null;
    const baseActiveSpecies =
      data.speciesMap[selectedSpecies.id] ?? selectedSpecies;
    return selectedSpeciesDetails
      ? {
          ...baseActiveSpecies,
          descriptionIt: selectedSpeciesDetails.descriptionIt,
          learnset: selectedSpeciesDetails.learnset,
        }
      : baseActiveSpecies;
  }, [selectedSpecies, data, selectedSpeciesDetails]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="pr-dialog m-auto max-h-[92dvh] w-[min(96vw,1100px)] max-w-[min(96vw,1100px)] overflow-hidden p-0"
    >
      <div className="flex max-h-[92dvh] flex-col">
        {/* Header */}
        <div className="shrink-0 border-b border-[#232323] bg-[#3C3C3B] text-white">
          {/* Pokédex Crimson Editorial Ribbon */}
          <div
            className="h-[3px] w-full"
            style={{
              background:
                'linear-gradient(90deg, #B82525 0%, #B82525 60%, #D99B26 100%)',
            }}
            aria-hidden="true"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-2 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <PokeballIcon size={22} className="shrink-0 text-[#E04646]" />
              <div className="min-w-0">
                <h2
                  id={titleId}
                  className="font-display truncate text-base font-extrabold text-white sm:text-lg"
                >
                  {t('pokedex.title', { name: targetDisplayName })}
                </h2>
                <p className="text-[11px] text-[#D3D3CE]">
                  {t('pokedex.subtitle', {
                    count: stats.totalCount,
                    mode: isRoomLive
                      ? t('pokedex.modeLive')
                      : t('pokedex.modeLocal'),
                  })}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isMasterLive && roomPlayers.length > 1 && (
                <select
                  aria-label={t('pokedex.selectPlayerAria')}
                  value={effectiveTargetPlayer?.playerId ?? roomPlayerId}
                  onChange={(e) => {
                    setSelectedPlayerId(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className="pr-input w-auto px-2.5 py-1.5 text-xs font-medium"
                >
                  {roomPlayers.map((p) => (
                    <option key={p.playerId} value={p.playerId}>
                      {p.trainerName}
                      {p.role === 'master' ? t('pokedex.masterTag') : ''}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={t('pokedex.closeAria')}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* 4-Tab Segmented Navigation Strip (useRovingTablist via TabList) */}
          <div className="px-4 pb-3 sm:px-5">
            <TabList
              idPrefix={tabIdPrefix}
              ariaLabel={t('pokedex.tabs.ariaLabel')}
              tabs={tabs}
              activeTab={activeTab}
              onSelect={(tab) => {
                setActiveTab(tab);
                scrollBodyToTop();
              }}
              className="grid grid-cols-4 gap-1 rounded-lg border border-white/15 bg-black/25 p-1"
              tabClassName="flex min-h-[36px] items-center justify-center rounded-md px-1.5 py-1 text-center text-[11px] font-bold leading-tight transition-colors sm:px-3 sm:text-xs"
              activeTabClassName="bg-[#B82525] text-white shadow-xs"
              inactiveTabClassName="text-[#D5D5D0] hover:bg-white/10 hover:text-white"
            />
          </div>
        </div>

        <div
          ref={scrollBodyRef}
          className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5"
        >
          {/* Tab 1: Species */}
          <TabPanel
            idPrefix={tabIdPrefix}
            tabId="species"
            activeTab={activeTab}
            className="space-y-4"
          >
            {/* Completion Stats & Sync Button */}
            <div className="pr-panel-inset grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--pr-accent-sky)]">
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('pokedex.seenLabel')}
                  </span>
                  <span className="font-mono-num font-semibold text-[var(--pr-text)]">
                    {stats.seenCount} / {stats.totalCount} ({stats.seenPercent}%)
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full border border-[var(--pr-border)] bg-[var(--pr-surface-alt)]">
                  <div
                    className="h-full rounded-full bg-[var(--pr-accent-sky)] transition-all duration-300"
                    style={{ width: `${stats.seenPercent}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--pr-accent-emerald)]">
                    <PokeballIcon size={14} />
                    {t('pokedex.caughtLabel')}
                  </span>
                  <span className="font-mono-num font-semibold text-[var(--pr-text)]">
                    {stats.caughtCount} / {stats.totalCount} ({stats.caughtPercent}%)
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full border border-[var(--pr-border)] bg-[var(--pr-surface-alt)]">
                  <div
                    className="h-full rounded-full bg-[var(--pr-accent-emerald)] transition-all duration-300"
                    style={{ width: `${stats.caughtPercent}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center sm:justify-end">
                {canQuickMark ? (
                  <button
                    type="button"
                    onClick={() => void handleSyncFromRoster()}
                    disabled={syncBusy}
                    className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-3 py-2 text-xs font-semibold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-50 sm:w-auto"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{t('pokedex.syncRoster')}</span>
                  </button>
                ) : (
                  <span className="text-[11px] font-medium text-[var(--pr-text-muted)]">
                    {t('pokedex.masterManagedHint')}
                  </span>
                )}
              </div>
            </div>

            {notice && (
              <output
                className={`block rounded-lg border px-3 py-2 text-xs font-semibold ${
                  notice.ok
                    ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                    : 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                }`}
              >
                {notice.text}
              </output>
            )}

            {/* Selected Species Editorial Detail Card */}
            {activeSpecies && data ? (() => {
              const primaryTypeColor =
                COREBOOK_TYPE_COLORS[activeSpecies.types[0]] ?? '#7D8591';
              const headerInk = getContrastTextForHex(primaryTypeColor);
              return (
                <SpeciesDetailCard
                  key={activeSpecies.id}
                  species={activeSpecies}
                  data={data}
                  detailsLoading={detailsLoading}
                  learnsetSlot={
                    <PokedexLearnsetCard
                      key={activeSpecies.id}
                      learnset={activeSpecies.learnset}
                      movesMap={data.movesMap}
                      typeChart={data.typeChart}
                      primaryTypeColor={primaryTypeColor}
                      headerInk={headerInk}
                      detailsLoading={detailsLoading}
                      detailsError={detailsError}
                      onRetryDetails={() => {
                        setDetailsErrorState(null);
                        setDetailsAttempt((n) => n + 1);
                      }}
                    />
                  }
                  onClose={() => setSelectedSpecies(null)}
                  onOpenAbilityInDex={handleOpenAbilityInDex}
                  onOpenTypeChart={handleOpenTypeChart}
                />
              );
            })() : (
              <div className="pr-sketch-container pr-paper-surface flex min-h-20 items-center gap-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-4 py-4 text-xs text-[var(--pr-text-muted)]">
                <img
                  src={squirtleSketchImg}
                  alt=""
                  aria-hidden="true"
                  className="pr-sketch-watermark pr-sketch-subtle right-3 top-1/2 h-24 w-24 -translate-y-1/2 object-contain"
                />
                <PokeballIcon
                  size={18}
                  className="shrink-0 text-[var(--pr-pokedex-red)]"
                />
                <span>{t('pokedex.selectHint')}</span>
              </div>
            )}

            {/* Filters & Search */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    {
                      id: 'all',
                      label: t('pokedex.filter.all', {
                        count: allSpecies.length,
                      }),
                    },
                    {
                      id: 'caught',
                      label: t('pokedex.filter.caught', {
                        count: stats.caughtCount,
                      }),
                    },
                    {
                      id: 'seen_only',
                      label: t('pokedex.filter.seenOnly', {
                        count: Math.max(0, stats.seenCount - stats.caughtCount),
                      }),
                    },
                    {
                      id: 'unseen',
                      label: t('pokedex.filter.unseen', {
                        count: Math.max(0, stats.totalCount - stats.seenCount),
                      }),
                    },
                  ] as Array<{ id: PokedexStatusFilter; label: string }>
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(pill.id);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className={`pr-btn-compact min-h-[36px] rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      statusFilter === pill.id
                        ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-sm'
                        : 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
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
                    placeholder={t('pokedex.searchPlaceholder')}
                    aria-label={t('pokedex.searchAria')}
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
              </div>
            </div>

            {/* Results count */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--pr-text-muted)]">
              <span>
                {t('pokedex.resultsShowingBefore')}{' '}
                <strong className="font-mono-num text-[var(--pr-text)]">
                  {visibleSpecies.length}
                </strong>{' '}
                {t('pokedex.resultsShowingMid')}{' '}
                <strong className="font-mono-num text-[var(--pr-text)]">
                  {filteredSpecies.length}
                </strong>{' '}
                {t('pokedex.resultsShowingAfter')}
              </span>
              {!canQuickMark && (
                <span>{t('pokedex.liveMasterOnlyHint')}</span>
              )}
            </div>

            {/* Grid of species cards */}
            {!data ? (
              <p className="py-8 text-center text-sm text-[var(--pr-text-muted)]">
                {t('pokedex.loadingData')}
              </p>
            ) : filteredSpecies.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] py-8 text-center text-xs text-[var(--pr-text-muted)]">
                {t('pokedex.emptyFiltered')}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {visibleSpecies.map((sp) => {
                  const isCaught = caughtSet.has(sp.id);
                  const isSeen = isCaught || seenSet.has(sp.id);
                  const isBusy = busyIds.has(sp.id);
                  const isSelected = selectedSpecies?.id === sp.id;
                  const speciesName = getLocalizedSpeciesName(sp, lang);

                  return (
                    <article
                      key={sp.id}
                      className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 transition-colors ${
                        isSelected
                          ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-surface-alt)] shadow-sm'
                          : isCaught
                            ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/5 hover:border-[var(--pr-accent-emerald)]/70'
                            : isSeen
                              ? 'border-[var(--pr-accent-sky)]/40 bg-[var(--pr-accent-sky)]/5 hover:border-[var(--pr-accent-sky)]/70'
                              : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] hover:border-[var(--pr-border-strong)]'
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() =>
                          setSelectedSpecies((cur) =>
                            cur?.id === sp.id ? null : sp,
                          )
                        }
                        className="pr-target-min flex w-full cursor-pointer items-start gap-3 rounded-lg text-left"
                      >
                        <span
                          className={`shrink-0 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-1 ${
                            isSeen ? '' : 'opacity-40 grayscale'
                          }`}
                        >
                          <PokemonSprite
                            species={sp}
                            typeChart={data.typeChart}
                            size="md"
                          />
                        </span>
                        <span className="min-w-0 flex-1 space-y-1">
                          <span className="flex items-center justify-between gap-1">
                            <span className="font-mono-num text-[11px] font-semibold text-[var(--pr-text-muted)]">
                              #{String(sp.dexNumber).padStart(3, '0')}
                            </span>
                            {isCaught ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)]">
                                <PokeballIcon
                                  size={11}
                                  className="text-[var(--pr-accent-emerald-text)]"
                                />
                                {t('pokedex.status.caught')}
                              </span>
                            ) : isSeen ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky-text)]">
                                <PokeballIcon
                                  size={11}
                                  className="text-[var(--pr-accent-sky-text)] opacity-70"
                                />
                                {t('pokedex.status.seen')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-text-subtle)]">
                                <HelpCircle
                                  className="h-2.5 w-2.5"
                                  aria-hidden="true"
                                />
                                {t('pokedex.status.unseen')}
                              </span>
                            )}
                          </span>

                          <span className="font-display block truncate text-sm font-bold text-[var(--pr-text)]">
                            {speciesName}
                          </span>

                          <span className="flex flex-wrap items-center gap-1">
                            {sp.types.map((typeKey) => (
                              <TypeBadge
                                key={typeKey}
                                type={typeKey}
                                typeChart={data.typeChart}
                                size="sm"
                              />
                            ))}
                            <RankBadge rank={sp.suggestedRank} />
                          </span>
                        </span>
                      </button>

                      {canQuickMark && !isCaught && (
                        <div className="flex items-center gap-1.5 border-t border-[var(--pr-border)] pt-2">
                          {!isSeen && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleMarkSeen(sp.id, speciesName)
                              }
                              className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-2 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-sky-text)] transition-colors hover:bg-[var(--pr-accent-sky)]/22 disabled:opacity-50"
                            >
                              <Eye className="h-3 w-3" aria-hidden="true" />
                              {t('pokedex.markSeen')}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleMarkCaught(sp.id, speciesName)
                            }
                            className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/22 disabled:opacity-50"
                          >
                            <CheckCircle2
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            {t('pokedex.markCaught')}
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            {/* Load more button */}
            {hasMore && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  className="pr-btn-secondary min-h-[36px] px-5 py-2.5 text-xs font-bold"
                >
                  {t('pokedex.loadMore', {
                    step: Math.min(
                      PAGE_SIZE,
                      filteredSpecies.length - visibleCount,
                    ),
                    remaining: filteredSpecies.length - visibleCount,
                  })}
                </button>
              </div>
            )}
          </TabPanel>

          {/* Tab 2: Moves */}
          <TabPanel idPrefix={tabIdPrefix} tabId="moves" activeTab={activeTab}>
            {() => <MoveDexTab data={data} />}
          </TabPanel>

          {/* Tab 3: Abilities */}
          <TabPanel
            idPrefix={tabIdPrefix}
            tabId="abilities"
            activeTab={activeTab}
          >
            {() => (
              <AbilityDexTab
                key={abilityJump.token}
                data={data}
                onSelectSpecies={handleSelectSpeciesFromAbility}
                initialQuery={abilityJump.query}
                initialExpandedAbilityId={abilityJump.abilityId}
              />
            )}
          </TabPanel>

          {/* Tab 4: Type Chart */}
          <TabPanel
            idPrefix={tabIdPrefix}
            tabId="typeChart"
            activeTab={activeTab}
          >
            {() => (
              <TypeChartTab
                key={typeChartJump.token}
                data={data}
                initialDefenders={typeChartJump.defenders}
              />
            )}
          </TabPanel>
        </div>
      </div>
    </dialog>
  );
}
