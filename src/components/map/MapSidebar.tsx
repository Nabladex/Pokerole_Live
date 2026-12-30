import { memo, useMemo, useState } from 'react';
import {
  Camera,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  MapPin,
  Minus,
  Play,
  Plus,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import {
  formatLocalizedNumber,
  getLocalizedTypeLabel,
  useI18n,
} from '../../i18n';
import { getLocalizedSubtreeLangProps } from '../../i18n/unlocalizedLang';
import {
  formatCoordLabel,
  getVisibleMapHotspots,
  getVisibleSortedInitiativeTokens,
  isMapTokenVisibleToViewer,
  shouldMaskMapTokenDetails,
  type MapTokenPatch,
} from '../../services/roomHelpers';
import { compressAvatarImageFile } from '../../utils/mapImage';
import type {
  MapHotspot,
  MapToken,
  NpcTrainer,
  PokemonInstance,
  RoomMapScene,
} from '../../types';
import { PokemonSprite } from '../PokemonSprite';
import { FileUploadButton } from '../ui/FileUploadButton';
import { FormField } from '../ui/FormField';
import { StatusMessage } from '../ui/StatusMessage';
import { getHotspotKindLabel, getHotspotKindMeta } from './hotspotMeta';
import { MapToggleButton } from './MapToggleButton';
import {
  getLocalizedTokenStatusBadge,
  getLocalizedTokenStatusName,
  resolveTokenSheetTarget,
  type ResolvedTokenView,
} from './tokenSheetResolver';

const STATUS_BADGES = [
  {
    id: 'PAR',
    bgVar: 'var(--pr-status-badge-par-bg)',
    inkVar: 'var(--pr-status-badge-par-ink)',
  },
  {
    id: 'BRU',
    bgVar: 'var(--pr-status-badge-bru-bg)',
    inkVar: 'var(--pr-status-badge-bru-ink)',
  },
  {
    id: 'VEL',
    bgVar: 'var(--pr-status-badge-vel-bg)',
    inkVar: 'var(--pr-status-badge-vel-ink)',
  },
  {
    id: 'SON',
    bgVar: 'var(--pr-status-badge-son-bg)',
    inkVar: 'var(--pr-status-badge-son-ink)',
  },
  {
    id: 'CON',
    bgVar: 'var(--pr-status-badge-con-bg)',
    inkVar: 'var(--pr-status-badge-con-ink)',
  },
] as const;

const AURA_COLORS = ['#D99B26', '#267D73', '#B82525', '#844294'] as const;

export interface RoomTokenSourcePlayer {
  playerId: string;
  trainerName: string;
  team: PokemonInstance[];
  hp?: number;
  will?: number;
  avatarUrl?: string;
}

export type MapTokenDeployGroup = 'team' | 'wild' | 'npc';

interface MapSidebarProps {
  scene: RoomMapScene;
  resolvedById?: Record<string, ResolvedTokenView>;
  isMaster: boolean;
  isRoomLive: boolean;
  hideEnemyDetails?: boolean;
  currentPlayerId: string;
  selectedToken: MapToken | null;
  activeTurnTokenId?: string | null;
  playersForLibrary: RoomTokenSourcePlayer[];
  wildRoster: readonly PokemonInstance[];
  npcRoster: readonly NpcTrainer[];
  onSelectToken: (tokenId: string) => void;
  onSetActiveTurn?: (tokenId: string) => void;
  onPatchToken: (
    tokenId: string,
    patch: MapTokenPatch | ((token: MapToken) => MapTokenPatch),
  ) => void;
  onDuplicateToken: (token: MapToken) => void;
  onAdjustTokenHp: (token: MapToken, delta: number) => void;
  onAdjustTokenWill: (token: MapToken, delta: number) => void;
  onToggleTokenStatus: (token: MapToken, statusCode: string) => void;
  onClearTokenStatuses: (token: MapToken) => void;
  onUploadTokenAvatar: (
    token: MapToken,
    dataUrl: string,
  ) => Promise<string | null | void> | string | null | void;
  onLinkTokenToSheet: (token: MapToken, linkValue: string) => void;
  onOpenLinkedSheet: (resolved: ResolvedTokenView) => void;
  onDeleteToken: (tokenId: string) => void;
  onAddTokenFromPokemon: (
    pokemon: PokemonInstance,
    affiliation: MapToken['affiliation'],
    ownerPlayerId?: string,
    ownerName?: string,
  ) => void;
  onAddTokenFromTrainer: (
    trainerName: string,
    ownerPlayerId: string,
    affiliation: MapToken['affiliation'],
    hp?: number,
    will?: number,
    avatarUrl?: string,
  ) => void;
  onAddGenericToken: () => void;
  onDeployTokenGroup?: (group: MapTokenDeployGroup) => void;
  onRequestClearTokens?: () => void;
  onClickHotspot: (hotspot: MapHotspot) => void;
  onAddHotspot: () => void;
  onEditHotspot: (hotspot: MapHotspot) => void;
}

function getCurrentLinkSelectValue(token: MapToken): string {
  if (token.linkedTrainerPlayerId) return `trainer:${token.linkedTrainerPlayerId}`;
  if (token.linkedPokemonRefId) return `pokemon:${token.linkedPokemonRefId}`;
  if (token.linkedNpcId) return `npc:${token.linkedNpcId}`;
  return '';
}

export const MapSidebar = memo(function MapSidebar({
  scene,
  resolvedById,
  isMaster,
  isRoomLive,
  hideEnemyDetails = false,
  currentPlayerId,
  selectedToken: rawSelectedToken,
  activeTurnTokenId,
  playersForLibrary,
  wildRoster,
  npcRoster,
  onSelectToken,
  onSetActiveTurn,
  onPatchToken,
  onDuplicateToken,
  onAdjustTokenHp,
  onAdjustTokenWill,
  onToggleTokenStatus,
  onClearTokenStatuses,
  onUploadTokenAvatar,
  onLinkTokenToSheet,
  onOpenLinkedSheet,
  onDeleteToken,
  onAddTokenFromPokemon,
  onAddTokenFromTrainer,
  onAddGenericToken,
  onDeployTokenGroup,
  onRequestClearTokens,
  onClickHotspot,
  onAddHotspot,
  onEditHotspot,
}: MapSidebarProps) {
  const { lang, t } = useI18n();
  const localizedLangProps = getLocalizedSubtreeLangProps(lang);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<{
    tokenId: string;
    message: string;
  } | null>(null);

  const fogSet = useMemo(() => new Set(scene.fogCells), [scene.fogCells]);

  const selectedToken =
    rawSelectedToken &&
    isMapTokenVisibleToViewer(rawSelectedToken, scene, isMaster, fogSet)
      ? rawSelectedToken
      : null;

  const canEditSelected =
    selectedToken &&
    (isMaster ||
      !isRoomLive ||
      selectedToken.ownerPlayerId === currentPlayerId);

  const resolvedSelected = selectedToken
    ? resolvedById?.[selectedToken.id] ?? null
    : null;

  const hasRoomPlayer = Boolean(
    isRoomLive &&
      resolvedSelected?.linkedPlayerId &&
      playersForLibrary.some(
        (pl) => pl.playerId === resolvedSelected.linkedPlayerId,
      ),
  );

  const selectedSheetTarget = resolveTokenSheetTarget(resolvedSelected, {
    isRoomLive,
    isMaster,
    currentPlayerId,
    hasRoomPlayer,
  });

  const maskSelectedDetails = selectedToken
    ? shouldMaskMapTokenDetails(selectedToken, isMaster, hideEnemyDetails)
    : false;

  const sortedInitiative = useMemo(
    () => getVisibleSortedInitiativeTokens(scene, isMaster, fogSet),
    [scene, isMaster, fogSet],
  );
  const visibleHotspots = useMemo(
    () => getVisibleMapHotspots(scene, isMaster, fogSet),
    [scene, isMaster, fogSet],
  );

  const placedLookup = useMemo(() => {
    const byTrainerPlayerId = new Map<string, MapToken>();
    const byPokemonRefId = new Map<string, MapToken>();
    const byNpcId = new Map<string, MapToken>();
    for (const tok of scene.tokens) {
      if (tok.linkedTrainerPlayerId && !byTrainerPlayerId.has(tok.linkedTrainerPlayerId)) {
        byTrainerPlayerId.set(tok.linkedTrainerPlayerId, tok);
      }
      if (tok.linkedPokemonRefId && !byPokemonRefId.has(tok.linkedPokemonRefId)) {
        byPokemonRefId.set(tok.linkedPokemonRefId, tok);
      }
      if (tok.linkedNpcId && !byNpcId.has(tok.linkedNpcId)) {
        byNpcId.set(tok.linkedNpcId, tok);
      }
    }
    return { byTrainerPlayerId, byPokemonRefId, byNpcId };
  }, [scene.tokens]);

  const unplacedCounts = useMemo(() => {
    let team = 0;
    for (const pl of playersForLibrary) {
      if (!placedLookup.byTrainerPlayerId.has(pl.playerId)) {
        team += 1;
      }
      for (const pkmn of pl.team) {
        if (
          !placedLookup.byPokemonRefId.has(`${pl.playerId}:${pkmn.instanceId}`) &&
          !placedLookup.byPokemonRefId.has(pkmn.instanceId)
        ) {
          team += 1;
        }
      }
    }
    let wild = 0;
    for (const pkmn of wildRoster) {
      if (
        !placedLookup.byPokemonRefId.has(`wild:${pkmn.instanceId}`) &&
        !placedLookup.byPokemonRefId.has(pkmn.instanceId)
      ) {
        wild += 1;
      }
    }
    let npc = 0;
    for (const entry of npcRoster) {
      if (!placedLookup.byNpcId.has(entry.id)) {
        npc += 1;
      }
      for (const pkmn of entry.team ?? []) {
        if (!placedLookup.byPokemonRefId.has(`npc:${entry.id}:${pkmn.instanceId}`)) {
          npc += 1;
        }
      }
    }
    return { team, wild, npc };
  }, [playersForLibrary, wildRoster, npcRoster, placedLookup]);

  const displayName = resolvedSelected?.name ?? selectedToken?.name ?? '';
  const displayHp =
    resolvedSelected?.currentHp ?? selectedToken?.currentHp ?? 0;
  const displayMaxHp =
    resolvedSelected?.maxHp ?? selectedToken?.maxHp ?? 1;
  const displayWill =
    resolvedSelected?.currentWill ?? selectedToken?.currentWill;
  const displayMaxWill =
    resolvedSelected?.maxWill ?? selectedToken?.maxWill;
  const hasWillBar = typeof displayMaxWill === 'number' && displayMaxWill > 0;
  const displayStatuses =
    resolvedSelected?.statuses ?? selectedToken?.statuses ?? [];
  const displayAvatarUrl =
    resolvedSelected?.avatarUrl ?? selectedToken?.customImageUrl;
  const displaySpeciesId =
    resolvedSelected?.speciesId ?? selectedToken?.speciesId;
  const displaySpecies = resolvedSelected?.species;
  const displayPrimaryType =
    resolvedSelected?.types[0] ?? selectedToken?.typePrimary;

  const hpPct =
    displayMaxHp > 0
      ? Math.max(0, Math.min(100, (displayHp / displayMaxHp) * 100))
      : 0;
  const willPct = hasWillBar
    ? Math.max(
        0,
        Math.min(
          100,
          ((displayWill ?? displayMaxWill!) / displayMaxWill!) * 100,
        ),
      )
    : 0;

  return (
    <aside
      {...localizedLangProps}
      aria-label={t('map.sidebar.asideAria')}
      className="flex flex-col gap-3"
    >
      {/* TOKEN SELEZIONATO */}
      <section className="overflow-hidden rounded-[12px] border-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface)] shadow-sm">
        <header className="flex items-center justify-between bg-[#267D73] px-3 py-1.5 text-white">
          <h3 className="font-display text-xs font-extrabold uppercase tracking-wider">
            {t('map.sidebar.selectedTokenTitle')}
          </h3>
          {selectedToken && (
            <span className="font-mono-num rounded bg-black/25 px-1.5 py-0.5 text-[10px] font-bold">
              {formatCoordLabel(selectedToken.x, selectedToken.y, scene)}
            </span>
          )}
        </header>

        {selectedToken ? (
          <div className="space-y-2.5 p-3 text-xs">
            {/* Avatar + upload diretto + identità */}
            <div className="flex items-center gap-2.5">
              <div className="relative shrink-0">
                <div className="flex h-13 w-13 items-center justify-center overflow-hidden rounded-full border-2 border-[#267D73] bg-[#F5F5F2]">
                  {displayAvatarUrl ? (
                    <img
                      src={displayAvatarUrl}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : displaySpeciesId ? (
                    <PokemonSprite
                      species={displaySpecies}
                      speciesId={displaySpecies?.id ?? displaySpeciesId}
                      alt={displayName}
                      size="sm"
                      fill
                      imgClassName="h-full w-full object-contain scale-[1.45]"
                    />
                  ) : (
                    <UserIcon className="h-6 w-6 text-[#3C3C3B]" aria-hidden="true" />
                  )}
                </div>
                {canEditSelected && (
                  <FileUploadButton
                    accept="image/*"
                    disabled={avatarBusy}
                    onFileSelect={async (file) => {
                      if (!selectedToken) return;
                      setAvatarBusy(true);
                      setAvatarError(null);
                      try {
                        const res = await compressAvatarImageFile(file);
                        const errMsg = await onUploadTokenAvatar(
                          selectedToken,
                          res.dataUrl,
                        );
                        if (typeof errMsg === 'string' && errMsg.trim()) {
                          setAvatarError({
                            tokenId: selectedToken.id,
                            message: errMsg,
                          });
                        }
                      } catch (err) {
                        setAvatarError({
                          tokenId: selectedToken.id,
                          message:
                            err instanceof Error
                              ? err.message
                              : t('map.sidebar.avatarUploadError'),
                        });
                      } finally {
                        setAvatarBusy(false);
                      }
                    }}
                    title={
                      resolvedSelected?.linkType === 'trainer'
                        ? t('map.sidebar.uploadAvatarTrainerTitle')
                        : t('map.sidebar.uploadAvatarTitle')
                    }
                    aria-label={t('map.sidebar.uploadAvatarTitle')}
                    className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-[#3C3C3B] text-white shadow hover:bg-[#267D73] disabled:opacity-50"
                  >
                    <Camera className="h-3 w-3" aria-hidden="true" />
                  </FileUploadButton>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1">
                  <p className="font-display truncate text-sm font-extrabold text-[var(--pr-text)]">
                    {displayName}
                  </p>
                  {displayPrimaryType && (
                    <span className="rounded bg-[var(--pr-accent-gold)] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[var(--pr-on-gold)]">
                      {getLocalizedTypeLabel(displayPrimaryType, lang)}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  {selectedToken.affiliation === 'ally'
                    ? t('map.sidebar.affiliation.ally')
                    : selectedToken.affiliation === 'wild'
                      ? t('map.sidebar.affiliation.wild')
                      : selectedToken.affiliation === 'enemy'
                        ? t('map.sidebar.affiliation.enemy')
                        : t('map.sidebar.affiliation.npc')}
                  {resolvedSelected?.ownerName || selectedToken.ownerName
                    ? ` · ${resolvedSelected?.ownerName || selectedToken.ownerName}`
                    : ''}
                </p>
                <StatusMessage
                  variant="error"
                  className="mt-1 text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]"
                >
                  {avatarError && avatarError.tokenId === selectedToken.id
                    ? avatarError.message
                    : null}
                </StatusMessage>
                {resolvedSelected && (
                  <span
                    className={`mt-0.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                      resolvedSelected.isLinked
                        ? 'bg-[var(--pr-chip-teal-bg)] text-[var(--pr-accent-teal-text)]'
                        : 'bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
                    }`}
                  >
                    <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                    {resolvedSelected.isLinked
                      ? resolvedSelected.linkLabel
                      : t('map.token.freeLinkLabel')}
                  </span>
                )}
              </div>
            </div>

            {/* Collegamento rapido Scheda (solo Master) */}
            {isMaster && (
              <div className="space-y-1">
                <label
                  htmlFor="token-sheet-link-select"
                  className="block text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]"
                >
                  {t('map.sidebar.linkSheetLabel')}
                </label>
                <select
                  id="token-sheet-link-select"
                  value={getCurrentLinkSelectValue(selectedToken)}
                  onChange={(e) =>
                    onLinkTokenToSheet(selectedToken, e.target.value)
                  }
                  className="pr-input py-1 text-[11px]"
                >
                  <option value="">{t('map.sidebar.linkSheetNone')}</option>
                  <optgroup label={t('map.sidebar.linkGroupTrainers')}>
                    {playersForLibrary.map((pl) => (
                      <option
                        key={`trainer:${pl.playerId}`}
                        value={`trainer:${pl.playerId}`}
                      >
                        {t('map.sidebar.linkOptionTrainer', {
                          name: pl.trainerName,
                        })}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={t('map.sidebar.linkGroupTeamPokemon')}>
                    {playersForLibrary.flatMap((pl) =>
                      pl.team.map((pkmn) => {
                        const refVal = isRoomLive
                          ? `${pl.playerId}:${pkmn.instanceId}`
                          : pkmn.instanceId;
                        return (
                          <option
                            key={`pokemon:${refVal}`}
                            value={`pokemon:${refVal}`}
                          >
                            {pkmn.nickname} ({pl.trainerName})
                          </option>
                        );
                      }),
                    )}
                  </optgroup>
                  {wildRoster.length > 0 && (
                    <optgroup label={t('map.sidebar.linkGroupWild')}>
                      {wildRoster.map((pkmn) => {
                        const refVal = isRoomLive
                          ? `wild:${pkmn.instanceId}`
                          : pkmn.instanceId;
                        return (
                          <option
                            key={`pokemon:${refVal}`}
                            value={`pokemon:${refVal}`}
                          >
                            {t('map.sidebar.linkOptionWild', {
                              name: pkmn.nickname,
                            })}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                  {npcRoster.length > 0 && (
                    <optgroup label={t('map.sidebar.linkGroupNpcs')}>
                      {npcRoster.map((npc) => (
                        <option key={`npc:${npc.id}`} value={`npc:${npc.id}`}>
                          {t('map.sidebar.linkOptionNpc', { name: npc.name })}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {npcRoster.some((n) => (n.team ?? []).length > 0) && (
                    <optgroup label={t('map.sidebar.linkGroupNpcPokemon')}>
                      {npcRoster.flatMap((npc) =>
                        (npc.team ?? []).map((pkmn) => {
                          const refVal = `npc:${npc.id}:${pkmn.instanceId}`;
                          return (
                            <option
                              key={`pokemon:${refVal}`}
                              value={`pokemon:${refVal}`}
                            >
                              {pkmn.nickname} ({npc.name})
                            </option>
                          );
                        }),
                      )}
                    </optgroup>
                  )}
                </select>
              </div>
            )}

            {/* Barra 1: PS Attuali */}
            {maskSelectedDetails ? (
              <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2.5 py-2 text-[11px] font-semibold text-[var(--pr-text-muted)]">
                {t('map.sidebar.maskedDetails')}
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-[var(--pr-text-muted)]">
                      {t('map.sidebar.currentHp')}
                    </span>
                    <span className="font-mono-num text-[var(--pr-text)]">
                      {displayHp} / {displayMaxHp}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full border border-[var(--pr-border)] bg-[var(--pr-surface-inset)]">
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${hpPct}%`,
                        backgroundColor:
                          hpPct <= 25
                            ? '#B82525'
                            : hpPct <= 55
                              ? '#D99B26'
                              : '#1E6B40',
                      }}
                    />
                  </div>
                  {canEditSelected && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onAdjustTokenHp(selectedToken, -1)}
                        className="inline-flex min-h-7 items-center justify-center gap-1 rounded-lg bg-[#B82525] text-[11px] font-extrabold text-white hover:bg-[#8C1818]"
                      >
                        <Minus className="h-3 w-3" aria-hidden="true" />
                        <span>{t('map.sidebar.oneHp')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjustTokenHp(selectedToken, 1)}
                        className="inline-flex min-h-7 items-center justify-center gap-1 rounded-lg bg-[#1E6B40] text-[11px] font-extrabold text-white hover:opacity-90"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>{t('map.sidebar.oneHp')}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Barra 2: PV (Volontà) */}
                {hasWillBar && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-[var(--pr-text-muted)]">
                        {t('map.sidebar.currentWill')}
                      </span>
                      <span className="font-mono-num text-[var(--pr-text)]">
                        {displayWill ?? displayMaxWill} / {displayMaxWill}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full border border-[var(--pr-border)] bg-[var(--pr-surface-inset)]">
                      <div
                        className="h-full bg-[#38B6C9] transition-all"
                        style={{ width: `${willPct}%` }}
                      />
                    </div>
                    {canEditSelected && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => onAdjustTokenWill(selectedToken, -1)}
                          className="inline-flex min-h-7 items-center justify-center gap-1 rounded-lg border border-[#38B6C9]/60 bg-[#38B6C9]/15 text-[11px] font-extrabold text-[var(--pr-text)] hover:bg-[#38B6C9]/25"
                        >
                          <Minus className="h-3 w-3" aria-hidden="true" />
                          <span>{t('map.sidebar.oneWill')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onAdjustTokenWill(selectedToken, 1)}
                          className="inline-flex min-h-7 items-center justify-center gap-1 rounded-lg border border-[#38B6C9]/60 bg-[#38B6C9]/15 text-[11px] font-extrabold text-[var(--pr-text)] hover:bg-[#38B6C9]/25"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                          <span>{t('map.sidebar.oneWill')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Statistiche Live dalla Scheda */}
                {resolvedSelected && resolvedSelected.statsSummary.length > 0 && (
                  <div className="grid grid-cols-3 gap-1">
                    {resolvedSelected.statsSummary.map((st) => (
                      <div
                        key={st.label}
                        className="rounded border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-1.5 py-1 text-center"
                      >
                        <p className="text-[9px] font-bold uppercase text-[var(--pr-text-muted)]">
                          {st.label}
                        </p>
                        <p className="font-mono-num truncate text-[11px] font-extrabold text-[var(--pr-text)]">
                          {st.value}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* Movimento & Iniziativa */}
            <div className="grid grid-cols-2 gap-1.5 text-center">
              <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1">
                <p className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                  {t('map.sidebar.movement')}
                </p>
                <p className="font-mono-num text-[11px] font-extrabold text-[var(--pr-text)]">
                  {t('map.sidebar.movementValue', {
                    cells: selectedToken.movementCells,
                    meters: formatLocalizedNumber(
                      selectedToken.movementCells * scene.metersPerCell,
                      { minimumFractionDigits: 1, maximumFractionDigits: 1 },
                      lang,
                    ),
                  })}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1">
                {canEditSelected ? (
                  <FormField
                    label={t('map.sidebar.initiative')}
                    labelClassName="block text-[10px] font-semibold text-[var(--pr-text-muted)]"
                    noWrapper
                  >
                    {({ id }) => (
                      <input
                        id={id}
                        type="number"
                        value={selectedToken.initiative}
                        onChange={(e) =>
                          onPatchToken(selectedToken.id, {
                            initiative: Number(e.target.value) || 0,
                          })
                        }
                        className="pr-focus-ring font-mono-num w-full rounded-sm bg-transparent text-center text-[11px] font-extrabold text-[var(--pr-text)]"
                      />
                    )}
                  </FormField>
                ) : (
                  <>
                    <p className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                      {t('map.sidebar.initiative')}
                    </p>
                    <p className="font-mono-num text-[11px] font-extrabold text-[var(--pr-text)]">
                      {selectedToken.initiative}
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Anelli di Stato (sincronizzati con Scheda se collegato) */}
            {canEditSelected && (
              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  {t('map.sidebar.statusRings')}
                </p>
                <div className="flex flex-wrap gap-1">
                  {STATUS_BADGES.map((st) => {
                    const active = displayStatuses.includes(st.id);
                    return (
                      <MapToggleButton
                        key={st.id}
                        pressed={active}
                        title={getLocalizedTokenStatusName(st.id, lang)}
                        onClick={() => onToggleTokenStatus(selectedToken, st.id)}
                        className="rounded px-1.5 py-0.5 text-[10px] font-extrabold transition-colors"
                        activeClassName="border border-transparent ring-2 ring-[var(--pr-border-strong)]"
                        inactiveClassName="border border-[var(--pr-status-badge-inactive-border)] bg-[var(--pr-status-badge-inactive-bg)] text-[var(--pr-status-badge-inactive-ink)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                        style={
                          active
                            ? { backgroundColor: st.bgVar, color: st.inkVar }
                            : undefined
                        }
                      >
                        {getLocalizedTokenStatusBadge(st.id, lang)}
                      </MapToggleButton>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => onClearTokenStatuses(selectedToken)}
                    className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    {t('map.sidebar.clearStatuses')}
                  </button>
                </div>
              </div>
            )}

            {/* Pulsante Apri Scheda */}
            {resolvedSelected && selectedSheetTarget !== 'none' && (
              <button
                type="button"
                onClick={() => onOpenLinkedSheet(resolvedSelected)}
                className="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[#267D73] bg-[#267D73]/12 px-2.5 text-[11px] font-bold text-[var(--pr-text)] hover:bg-[#267D73]/22"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {resolvedSelected.linkType === 'trainer'
                    ? t('map.sidebar.openTrainerSheet')
                    : resolvedSelected.linkType === 'npc'
                      ? t('map.sidebar.openNpcSheet')
                      : t('map.sidebar.openPokemonSheet')}
                </span>
              </button>
            )}

            {/* Taglia & Aura (Roll20) */}
            {canEditSelected && (
              <div className="space-y-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    {t('map.sidebar.size')}
                  </span>
                  <div className="flex gap-1">
                    {([1, 1.5, 2] as const).map((sz) => (
                      <MapToggleButton
                        key={sz}
                        pressed={Math.abs((selectedToken.size || 1) - sz) < 0.1}
                        onClick={() => onPatchToken(selectedToken.id, { size: sz })}
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                        activeClassName="bg-[#3C3C3B] text-white"
                        inactiveClassName="bg-[var(--pr-surface)] text-[var(--pr-text)]"
                      >
                        {sz}×
                      </MapToggleButton>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    {t('map.sidebar.aura')}
                  </span>
                  <div className="flex items-center gap-1">
                    {([0, 1, 2, 3] as const).map((rad) => (
                      <MapToggleButton
                        key={rad}
                        pressed={(selectedToken.auraRadiusCells ?? 0) === rad}
                        onClick={() =>
                          onPatchToken(selectedToken.id, (prevToken) => ({
                            auraRadiusCells: rad > 0 ? rad : undefined,
                            auraColor:
                              rad > 0
                                ? (prevToken.auraColor || AURA_COLORS[0])
                                : undefined,
                          }))
                        }
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                        activeClassName="bg-[#267D73] text-white"
                        inactiveClassName="bg-[var(--pr-surface)] text-[var(--pr-text)]"
                      >
                        {rad === 0
                          ? t('map.sidebar.auraOff')
                          : t('map.sidebar.auraCells', { count: rad })}
                      </MapToggleButton>
                    ))}
                  </div>
                </div>
                {(selectedToken.auraRadiusCells ?? 0) > 0 && (
                  <div className="flex items-center justify-end gap-0 pt-0.5">
                    {AURA_COLORS.map((c) => (
                      <MapToggleButton
                        key={c}
                        pressed={(selectedToken.auraColor || AURA_COLORS[0]) === c}
                        aria-label={t('map.sidebar.auraColorAria', { color: c })}
                        onClick={() =>
                          onPatchToken(selectedToken.id, { auraColor: c })
                        }
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full"
                        activeClassName="ring-2 ring-[var(--pr-border-strong)]"
                        inactiveClassName="ring-1 ring-transparent hover:ring-[var(--pr-border-strong)]"
                      >
                        <span
                          aria-hidden="true"
                          className="h-4 w-4 rounded-full border border-white shadow"
                          style={{ backgroundColor: c }}
                        />
                      </MapToggleButton>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Azioni visibilità / duplica / rimozione */}
            {canEditSelected && (
              <div className="flex items-center gap-1.5 pt-0.5">
                {isMaster && (
                  <button
                    type="button"
                    onClick={() =>
                      onPatchToken(selectedToken.id, (prevToken) => ({
                        hiddenFromPlayers: !prevToken.hiddenFromPlayers,
                      }))
                    }
                    className="inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 text-[11px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    {selectedToken.hiddenFromPlayers ? (
                      <>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('map.sidebar.showToken')}</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('map.sidebar.hideToken')}</span>
                      </>
                    )}
                  </button>
                )}
                {isMaster && (
                  <button
                    type="button"
                    title={t('map.sidebar.duplicateTokenTitle')}
                    aria-label={t('map.sidebar.duplicateTokenAria')}
                    onClick={() => onDuplicateToken(selectedToken)}
                    className="inline-flex min-h-8 items-center justify-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 text-[11px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDeleteToken(selectedToken.id)}
                  className="inline-flex min-h-8 items-center justify-center gap-1 rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-2.5 text-[11px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/20"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('map.sidebar.removeToken')}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className="p-3 text-center text-xs text-[var(--pr-text-muted)]">
            {t('map.sidebar.noTokenSelected')}
          </p>
        )}
      </section>

      {/* PUNTI INTERATTIVI */}
      <section className="overflow-hidden rounded-[12px] border-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface)] shadow-sm">
        <header className="flex items-center justify-between bg-[#3C3C3B] px-3 py-1.5 text-white">
          <h3 className="font-display flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider">
            <MapPin className="h-3.5 w-3.5 text-[#F9EAC7]" aria-hidden="true" />
            <span>{t('map.sidebar.hotspotsTitle')}</span>
          </h3>
          {isMaster && (
            <button
              type="button"
              onClick={onAddHotspot}
              aria-label={t('map.sidebar.addHotspotAria')}
              className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/15 text-white hover:bg-white/30"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </header>
        <div className="max-h-44 space-y-1 overflow-y-auto p-2">
          {visibleHotspots.length === 0 ? (
            <p className="py-1 text-center text-[11px] text-[var(--pr-text-muted)]">
              {t('map.sidebar.noHotspots')}
            </p>
          ) : (
            visibleHotspots.map((hs) => {
              const meta = getHotspotKindMeta(hs.kind);
              const kindLabel = getHotspotKindLabel(hs.kind, lang);
              const HIcon = meta.icon;
              return (
                <div
                  key={hs.id}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1.5 text-xs"
                >
                  <button
                    type="button"
                    title={kindLabel}
                    onClick={() => onClickHotspot(hs)}
                    className="flex min-h-6 min-w-0 flex-1 items-center gap-1.5 text-left hover:underline"
                  >
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                      style={{ backgroundColor: meta.color, color: meta.inkColor }}
                    >
                      <HIcon className="h-3 w-3" aria-hidden="true" />
                    </span>
                    <span className="truncate font-bold text-[var(--pr-text)]">
                      {hs.label}
                    </span>
                    {hs.hiddenFromPlayers && (
                      <EyeOff
                        className="h-3 w-3 shrink-0 text-[var(--pr-accent-gold)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                  {isMaster && (
                    <button
                      type="button"
                      onClick={() => onEditHotspot(hs)}
                      className="pr-btn-compact px-1.5 text-[10px] font-bold text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                    >
                      {t('map.sidebar.editHotspotShort')}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* ORDINE INIZIATIVA */}
      <section className="overflow-hidden rounded-[12px] border-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface)] shadow-sm">
        <header className="flex items-center justify-between bg-[#3C3C3B] px-3 py-1.5 text-white">
          <h3 className="font-display text-xs font-extrabold uppercase tracking-wider">
            {t('map.sidebar.initiativeOrderTitle')}
          </h3>
          <span className="text-[10px] text-[#F9EAC7]">
            {t('map.sidebar.initiativeFormula')}
          </span>
        </header>
        <div className="max-h-48 space-y-1 overflow-y-auto p-2">
          {sortedInitiative.length === 0 ? (
            <p className="py-1 text-center text-[11px] text-[var(--pr-text-muted)]">
              {t('map.sidebar.noInitiativeTokens')}
            </p>
          ) : (
            sortedInitiative.map((tok) => {
              const rv = resolvedById?.[tok.id];
              const isTurn = tok.id === activeTurnTokenId;
              const isSel = tok.id === selectedToken?.id;
              const isHiddenForPlayers =
                isMaster && !isMapTokenVisibleToViewer(tok, scene, false, fogSet);
              const av = rv?.avatarUrl ?? tok.customImageUrl;
              const spId = rv?.speciesId ?? tok.speciesId;
              const sp = rv?.species;
              const nm = rv?.name ?? tok.name;
              return (
                <div
                  key={tok.id}
                  className={`flex w-full items-center justify-between gap-1.5 rounded-lg border px-1.5 py-1 text-left text-xs transition-colors ${
                    isTurn
                      ? 'border-[var(--pr-pokedex-gold)] bg-[var(--pr-pokedex-cream)]'
                      : isSel
                        ? 'border-[#38B6C9] bg-[var(--pr-surface-hover)]'
                        : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] hover:bg-[var(--pr-surface-hover)]'
                  }`}
                >
                  {isMaster && (
                    <button
                      type="button"
                      onClick={() => onSetActiveTurn?.(tok.id)}
                      aria-label={t('map.sidebar.setActiveTurnAria', { name: nm })}
                      title={t('map.sidebar.setActiveTurnTitle')}
                      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border transition-colors ${
                        isTurn
                          ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)]'
                          : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                      }`}
                    >
                      <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectToken(tok.id)}
                    className="flex min-h-6 min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--pr-border-strong)] bg-white">
                      {av ? (
                        <img
                          src={av}
                          alt={nm}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : spId ? (
                        <PokemonSprite
                          species={sp}
                          speciesId={sp?.id ?? spId}
                          alt={nm}
                          size="xs"
                          fill
                          imgClassName="h-full w-full object-contain scale-[1.45]"
                        />
                      ) : (
                        <UserIcon className="h-3.5 w-3.5 text-[#3C3C3B]" aria-hidden="true" />
                      )}
                    </span>
                    <span className="truncate font-bold text-[var(--pr-text)]">
                      {nm}
                    </span>
                    {isHiddenForPlayers && (
                      <>
                        <EyeOff
                          className="h-3 w-3 shrink-0 text-[var(--pr-accent-gold)]"
                          aria-hidden="true"
                        />
                        <span className="sr-only">
                          {t('map.sidebar.hiddenFromPlayers')}
                        </span>
                      </>
                    )}
                  </button>
                  {isMaster ? (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          onPatchToken(tok.id, (curr) => ({
                            initiative: curr.initiative - 1,
                          }))
                        }
                        aria-label={t('map.sidebar.decreaseInitiativeAria', {
                          name: nm,
                        })}
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        <Minus className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <span className="font-mono-num min-w-[1.5rem] rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1 py-0.5 text-center text-[10px] font-bold text-[var(--pr-text)]">
                        {tok.initiative}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onPatchToken(tok.id, (curr) => ({
                            initiative: curr.initiative + 1,
                          }))
                        }
                        aria-label={t('map.sidebar.increaseInitiativeAria', {
                          name: nm,
                        })}
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <span className="font-mono-num shrink-0 rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text)]">
                      {tok.initiative}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* LIBRERIA TOKEN */}
      <section className="overflow-hidden rounded-[12px] border-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface)] shadow-sm">
        <header className="flex items-center justify-between gap-1.5 bg-[#3C3C3B] px-3 py-1.5 text-white">
          <h3 className="font-display truncate text-xs font-extrabold uppercase tracking-wider">
            {isMaster
              ? t('map.sidebar.tokenLibraryMasterTitle')
              : t('map.sidebar.myTokensTitle')}
          </h3>
          {isMaster && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={scene.tokens.length === 0}
                onClick={() => onRequestClearTokens?.()}
                className="inline-flex min-h-6 items-center gap-1 rounded bg-white/15 px-1.5 text-[10px] font-bold text-white hover:bg-[#B82525]/80 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Trash2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{t('map.sidebar.clearTokensButton')}</span>
              </button>
              <button
                type="button"
                onClick={onAddGenericToken}
                aria-label={t('map.sidebar.addGenericTokenAria')}
                className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/15 text-white hover:bg-white/30"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </header>

        <div className="max-h-64 space-y-2 overflow-y-auto p-2 text-xs">
          {playersForLibrary.length > 0 && (
            <div className="space-y-1.5">
              {isMaster && (
                <div className="flex items-center justify-between gap-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    {t('map.sidebar.teamLibraryHeading')}
                  </p>
                  <button
                    type="button"
                    disabled={unplacedCounts.team === 0}
                    onClick={() => onDeployTokenGroup?.('team')}
                    className="inline-flex min-h-6 items-center rounded border border-[var(--pr-accent-teal)]/60 bg-[var(--pr-surface)] px-2 text-[10px] font-bold text-[var(--pr-accent-teal-text)] hover:bg-[var(--pr-chip-teal-bg)] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {t('map.sidebar.deployTeam')}
                  </button>
                </div>
              )}
              {playersForLibrary.map((pl) => {
                const placedTrainer = placedLookup.byTrainerPlayerId.get(
                  pl.playerId,
                );
                const spawnTrainer = () =>
                  onAddTokenFromTrainer(
                    pl.trainerName,
                    pl.playerId,
                    'ally',
                    pl.hp,
                    pl.will,
                    pl.avatarUrl,
                  );
                return (
                  <div key={pl.playerId} className="space-y-1">
                    <div className="flex items-center gap-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5">
                      <button
                        type="button"
                        title={
                          placedTrainer
                            ? t('map.sidebar.selectOnMapTitle', {
                                name: pl.trainerName,
                              })
                            : undefined
                        }
                        onClick={() => {
                          if (placedTrainer) {
                            onSelectToken(placedTrainer.id);
                          } else {
                            spawnTrainer();
                          }
                        }}
                        className="flex min-h-6 min-w-0 flex-1 items-center justify-between gap-1.5 text-left font-bold text-[var(--pr-text)] hover:underline"
                      >
                        <span className="truncate">
                          {placedTrainer ? pl.trainerName : `+ ${pl.trainerName}`}
                        </span>
                        {placedTrainer ? (
                          <span className="shrink-0 rounded bg-[var(--pr-chip-teal-bg)] px-1.5 py-0.5 text-[9px] font-extrabold text-[var(--pr-accent-teal-text)]">
                            {t('map.sidebar.onMapBadge')}
                          </span>
                        ) : (
                          <span className="shrink-0 rounded bg-[#267D73] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-white">
                            {t('map.sidebar.badgeTrainerShort')}
                          </span>
                        )}
                      </button>
                      {placedTrainer && (
                        <button
                          type="button"
                          onClick={spawnTrainer}
                          aria-label={t('map.sidebar.addDuplicateAria', {
                            name: pl.trainerName,
                          })}
                          title={t('map.sidebar.addDuplicateAria', {
                            name: pl.trainerName,
                          })}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    {pl.team.map((pkmn) => {
                      const placedPkmn =
                        placedLookup.byPokemonRefId.get(
                          `${pl.playerId}:${pkmn.instanceId}`,
                        ) ?? placedLookup.byPokemonRefId.get(pkmn.instanceId);
                      const spawnPkmn = () =>
                        onAddTokenFromPokemon(
                          pkmn,
                          'ally',
                          pl.playerId,
                          pl.trainerName,
                        );
                      return (
                        <div
                          key={pkmn.instanceId}
                          className="flex items-center gap-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-1.5 py-0.5"
                        >
                          <button
                            type="button"
                            title={
                              placedPkmn
                                ? t('map.sidebar.selectOnMapTitle', {
                                    name: pkmn.nickname,
                                  })
                                : undefined
                            }
                            onClick={() => {
                              if (placedPkmn) {
                                onSelectToken(placedPkmn.id);
                              } else {
                                spawnPkmn();
                              }
                            }}
                            className="flex min-h-6 min-w-0 flex-1 items-center justify-between gap-1.5 text-left text-[11px] font-semibold text-[var(--pr-text)] hover:underline"
                          >
                            <span className="truncate pl-1.5">
                              {placedPkmn ? pkmn.nickname : `+ ${pkmn.nickname}`}
                            </span>
                            {placedPkmn ? (
                              <span className="shrink-0 rounded bg-[var(--pr-chip-teal-bg)] px-1.5 py-0.5 text-[9px] font-extrabold text-[var(--pr-accent-teal-text)]">
                                {t('map.sidebar.onMapBadge')}
                              </span>
                            ) : (
                              <span className="font-mono-num shrink-0 text-[10px] text-[var(--pr-text-muted)]">
                                {t('map.sidebar.tokenHpShort', {
                                  hp: pkmn.currentHp,
                                })}
                              </span>
                            )}
                          </button>
                          {placedPkmn && (
                            <button
                              type="button"
                              onClick={spawnPkmn}
                              aria-label={t('map.sidebar.addDuplicateAria', {
                                name: pkmn.nickname,
                              })}
                              title={t('map.sidebar.addDuplicateAria', {
                                name: pkmn.nickname,
                              })}
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                            >
                              <Plus className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}

          {isMaster && wildRoster.length > 0 && (
            <div className="space-y-1 border-t border-[var(--pr-border)] pt-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  {t('map.sidebar.linkGroupWild')}
                </p>
                <button
                  type="button"
                  disabled={unplacedCounts.wild === 0}
                  onClick={() => onDeployTokenGroup?.('wild')}
                  className="inline-flex min-h-6 items-center rounded border border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-surface)] px-2 text-[10px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-chip-crimson-bg)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {t('map.sidebar.deployWild')}
                </button>
              </div>
              {wildRoster.map((pkmn) => {
                const placedWild =
                  placedLookup.byPokemonRefId.get(`wild:${pkmn.instanceId}`) ??
                  placedLookup.byPokemonRefId.get(pkmn.instanceId);
                const spawnWild = () =>
                  onAddTokenFromPokemon(
                    pkmn,
                    'wild',
                    undefined,
                    t('map.token.wildOwner'),
                  );
                return (
                  <div
                    key={pkmn.instanceId}
                    className="flex items-center gap-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5"
                  >
                    <button
                      type="button"
                      title={
                        placedWild
                          ? t('map.sidebar.selectOnMapTitle', {
                              name: pkmn.nickname,
                            })
                          : undefined
                      }
                      onClick={() => {
                        if (placedWild) {
                          onSelectToken(placedWild.id);
                        } else {
                          spawnWild();
                        }
                      }}
                      className="flex min-h-6 min-w-0 flex-1 items-center justify-between gap-1.5 text-left text-[11px] font-bold text-[var(--pr-text)] hover:underline"
                    >
                      <span className="truncate">
                        {placedWild ? pkmn.nickname : `+ ${pkmn.nickname}`}
                      </span>
                      {placedWild ? (
                        <span className="shrink-0 rounded bg-[var(--pr-chip-teal-bg)] px-1.5 py-0.5 text-[9px] font-extrabold text-[var(--pr-accent-teal-text)]">
                          {t('map.sidebar.onMapBadge')}
                        </span>
                      ) : (
                        <span className="shrink-0 rounded bg-[#B82525] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-white">
                          {t('map.sidebar.badgeWildShort')}
                        </span>
                      )}
                    </button>
                    {placedWild && (
                      <button
                        type="button"
                        onClick={spawnWild}
                        aria-label={t('map.sidebar.addDuplicateAria', {
                          name: pkmn.nickname,
                        })}
                        title={t('map.sidebar.addDuplicateAria', {
                          name: pkmn.nickname,
                        })}
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {isMaster && npcRoster.length > 0 && (
            <div className="space-y-1.5 border-t border-[var(--pr-border)] pt-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  {t('map.sidebar.npcLibraryHeading')}
                </p>
                <button
                  type="button"
                  disabled={unplacedCounts.npc === 0}
                  onClick={() => onDeployTokenGroup?.('npc')}
                  className="inline-flex min-h-6 items-center rounded border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-surface)] px-2 text-[10px] font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-chip-gold-bg)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {t('map.sidebar.deployNpcs')}
                </button>
              </div>
              {npcRoster.map((npc) => {
                const placedNpc = placedLookup.byNpcId.get(npc.id);
                const spawnNpc = () =>
                  onAddTokenFromTrainer(
                    npc.name,
                    `npc:${npc.id}`,
                    'npc',
                    6,
                    4,
                    npc.avatarUrl,
                  );
                return (
                  <div key={npc.id} className="space-y-1">
                    <div className="flex items-center gap-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5">
                      <button
                        type="button"
                        title={
                          placedNpc
                            ? t('map.sidebar.selectOnMapTitle', {
                                name: npc.name,
                              })
                            : undefined
                        }
                        onClick={() => {
                          if (placedNpc) {
                            onSelectToken(placedNpc.id);
                          } else {
                            spawnNpc();
                          }
                        }}
                        className="flex min-h-6 min-w-0 flex-1 items-center justify-between gap-1.5 text-left text-[11px] font-bold text-[var(--pr-text)] hover:underline"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          {npc.avatarUrl && (
                            <img
                              src={npc.avatarUrl}
                              alt={npc.name}
                              referrerPolicy="no-referrer"
                              className="h-4.5 w-4.5 shrink-0 rounded-full border border-[#D99B26] object-cover"
                            />
                          )}
                          <span className="truncate">
                            {placedNpc ? npc.name : `+ ${npc.name}`}
                          </span>
                        </span>
                        {placedNpc ? (
                          <span className="shrink-0 rounded bg-[var(--pr-chip-teal-bg)] px-1.5 py-0.5 text-[9px] font-extrabold text-[var(--pr-accent-teal-text)]">
                            {t('map.sidebar.onMapBadge')}
                          </span>
                        ) : (
                          <span className="shrink-0 rounded bg-[var(--pr-accent-gold)] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[var(--pr-on-gold)]">
                            {t('map.sidebar.affiliation.npc')}
                          </span>
                        )}
                      </button>
                      {placedNpc && (
                        <button
                          type="button"
                          onClick={spawnNpc}
                          aria-label={t('map.sidebar.addDuplicateAria', {
                            name: npc.name,
                          })}
                          title={t('map.sidebar.addDuplicateAria', {
                            name: npc.name,
                          })}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    {(npc.team ?? []).map((pkmn) => {
                      const placedNpcPkmn = placedLookup.byPokemonRefId.get(
                        `npc:${npc.id}:${pkmn.instanceId}`,
                      );
                      const spawnNpcPkmn = () =>
                        onAddTokenFromPokemon(
                          pkmn,
                          'enemy',
                          `npc:${npc.id}`,
                          npc.name,
                        );
                      return (
                        <div
                          key={`${npc.id}:${pkmn.instanceId}`}
                          className="flex items-center gap-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-1.5 py-0.5"
                        >
                          <button
                            type="button"
                            title={
                              placedNpcPkmn
                                ? t('map.sidebar.selectOnMapTitle', {
                                    name: pkmn.nickname,
                                  })
                                : undefined
                            }
                            onClick={() => {
                              if (placedNpcPkmn) {
                                onSelectToken(placedNpcPkmn.id);
                              } else {
                                spawnNpcPkmn();
                              }
                            }}
                            className="flex min-h-6 min-w-0 flex-1 items-center justify-between gap-1.5 text-left text-[11px] font-semibold text-[var(--pr-text)] hover:underline"
                          >
                            <span className="truncate pl-1.5">
                              {placedNpcPkmn
                                ? pkmn.nickname
                                : `+ ${pkmn.nickname}`}
                            </span>
                            {placedNpcPkmn ? (
                              <span className="shrink-0 rounded bg-[var(--pr-chip-teal-bg)] px-1.5 py-0.5 text-[9px] font-extrabold text-[var(--pr-accent-teal-text)]">
                                {t('map.sidebar.onMapBadge')}
                              </span>
                            ) : (
                              <span className="font-mono-num shrink-0 text-[10px] text-[var(--pr-text-muted)]">
                                {t('map.sidebar.tokenHpShort', {
                                  hp: pkmn.currentHp,
                                })}
                              </span>
                            )}
                          </button>
                          {placedNpcPkmn && (
                            <button
                              type="button"
                              onClick={spawnNpcPkmn}
                              aria-label={t('map.sidebar.addDuplicateAria', {
                                name: pkmn.nickname,
                              })}
                              title={t('map.sidebar.addDuplicateAria', {
                                name: pkmn.nickname,
                              })}
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                            >
                              <Plus className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </aside>
  );
});
