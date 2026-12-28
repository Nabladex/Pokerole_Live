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
  Plus,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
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
import { HOTSPOT_KIND_META } from './hotspotMeta';
import { MapToggleButton } from './MapToggleButton';
import {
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
  onClickHotspot,
  onAddHotspot,
  onEditHotspot,
}: MapSidebarProps) {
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
      aria-label="Dettagli Token, Punti Interattivi e Iniziativa"
      className="flex flex-col gap-3"
    >
      {/* TOKEN SELEZIONATO */}
      <section className="overflow-hidden rounded-[12px] border-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface)] shadow-sm">
        <header className="flex items-center justify-between bg-[#267D73] px-3 py-1.5 text-white">
          <h3 className="font-display text-xs font-extrabold uppercase tracking-wider">
            Token Selezionato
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
                              : 'Impossibile caricare la foto del token.',
                        });
                      } finally {
                        setAvatarBusy(false);
                      }
                    }}
                    title={
                      resolvedSelected?.linkType === 'trainer'
                        ? 'Carica foto (sincronizza Scheda + Token)'
                        : 'Carica foto token'
                    }
                    aria-label="Carica foto token"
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
                      {displayPrimaryType}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  {selectedToken.affiliation === 'ally'
                    ? 'Alleato'
                    : selectedToken.affiliation === 'wild'
                      ? 'Selvatico'
                      : selectedToken.affiliation === 'enemy'
                        ? 'Nemico'
                        : 'PNG'}
                  {resolvedSelected?.ownerName || selectedToken.ownerName
                    ? ` · ${resolvedSelected?.ownerName || selectedToken.ownerName}`
                    : ''}
                </p>
                {avatarError && avatarError.tokenId === selectedToken.id && (
                  <p className="mt-1 text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]">
                    {avatarError.message}
                  </p>
                )}
                {resolvedSelected && (
                  <span
                    className={`mt-0.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                      resolvedSelected.isLinked
                        ? 'bg-[var(--pr-chip-teal-bg)] text-[var(--pr-accent-teal-text)]'
                        : 'bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
                    }`}
                  >
                    <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                    {resolvedSelected.isLinked ? resolvedSelected.linkLabel : 'Token libero'}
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
                  Collega a Scheda (Roll20)
                </label>
                <select
                  id="token-sheet-link-select"
                  value={getCurrentLinkSelectValue(selectedToken)}
                  onChange={(e) =>
                    onLinkTokenToSheet(selectedToken, e.target.value)
                  }
                  className="pr-input py-1 text-[11px]"
                >
                  <option value="">— Nessun collegamento (libero) —</option>
                  <optgroup label="Allenatori">
                    {playersForLibrary.map((pl) => (
                      <option
                        key={`trainer:${pl.playerId}`}
                        value={`trainer:${pl.playerId}`}
                      >
                        Allenatore: {pl.trainerName}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Pokémon in Squadra">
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
                    <optgroup label="Selvatici">
                      {wildRoster.map((pkmn) => {
                        const refVal = isRoomLive
                          ? `wild:${pkmn.instanceId}`
                          : pkmn.instanceId;
                        return (
                          <option
                            key={`pokemon:${refVal}`}
                            value={`pokemon:${refVal}`}
                          >
                            {pkmn.nickname} (Selvatico)
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                  {npcRoster.length > 0 && (
                    <optgroup label="PNG">
                      {npcRoster.map((npc) => (
                        <option key={`npc:${npc.id}`} value={`npc:${npc.id}`}>
                          PNG: {npc.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {npcRoster.some((n) => (n.team ?? []).length > 0) && (
                    <optgroup label="Pokémon PNG">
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
                PS, PV e statistiche nascosti dal Master.
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-[var(--pr-text-muted)]">PS Attuali</span>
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
                        <span>1 PS</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjustTokenHp(selectedToken, 1)}
                        className="inline-flex min-h-7 items-center justify-center gap-1 rounded-lg bg-[#1E6B40] text-[11px] font-extrabold text-white hover:opacity-90"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>1 PS</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Barra 2: PV (Volontà) */}
                {hasWillBar && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-[var(--pr-text-muted)]">PV (Volontà)</span>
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
                          <span>1 PV</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onAdjustTokenWill(selectedToken, 1)}
                          className="inline-flex min-h-7 items-center justify-center gap-1 rounded-lg border border-[#38B6C9]/60 bg-[#38B6C9]/15 text-[11px] font-extrabold text-[var(--pr-text)] hover:bg-[#38B6C9]/25"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                          <span>1 PV</span>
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
                  Movimento
                </p>
                <p className="font-mono-num text-[11px] font-extrabold text-[var(--pr-text)]">
                  {selectedToken.movementCells} cas. (
                  {(selectedToken.movementCells * scene.metersPerCell).toFixed(1)} m)
                </p>
              </div>
              <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1">
                {canEditSelected ? (
                  <FormField
                    label="Iniziativa"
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
                      Iniziativa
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
                  Anelli di Stato
                </p>
                <div className="flex flex-wrap gap-1">
                  {STATUS_BADGES.map((st) => {
                    const active = displayStatuses.includes(st.id);
                    return (
                      <MapToggleButton
                        key={st.id}
                        pressed={active}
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
                        {st.id}
                      </MapToggleButton>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => onClearTokenStatuses(selectedToken)}
                    className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    Pulisci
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
                  Apri Scheda{' '}
                  {resolvedSelected.linkType === 'trainer'
                    ? 'Allenatore'
                    : resolvedSelected.linkType === 'npc'
                      ? 'PNG'
                      : 'Pokémon'}
                </span>
              </button>
            )}

            {/* Taglia & Aura (Roll20) */}
            {canEditSelected && (
              <div className="space-y-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    Taglia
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
                    Aura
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
                        {rad === 0 ? 'Off' : `${rad}c`}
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
                        aria-label={`Colore aura ${c}`}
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
                        <span>Mostra</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Nascondi</span>
                      </>
                    )}
                  </button>
                )}
                {isMaster && (
                  <button
                    type="button"
                    title="Duplica token sulla mappa"
                    aria-label="Duplica token"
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
                  <span>Rimuovi</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className="p-3 text-center text-xs text-[var(--pr-text-muted)]">
            Nessun token selezionato. Clicca un token sulla mappa o aggiungine uno dalla libreria.
          </p>
        )}
      </section>

      {/* PUNTI INTERATTIVI */}
      <section className="overflow-hidden rounded-[12px] border-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface)] shadow-sm">
        <header className="flex items-center justify-between bg-[#3C3C3B] px-3 py-1.5 text-white">
          <h3 className="font-display flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider">
            <MapPin className="h-3.5 w-3.5 text-[#F9EAC7]" aria-hidden="true" />
            <span>Punti Interattivi</span>
          </h3>
          {isMaster && (
            <button
              type="button"
              onClick={onAddHotspot}
              aria-label="Aggiungi punto interattivo"
              className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/15 text-white hover:bg-white/30"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </header>
        <div className="max-h-44 space-y-1 overflow-y-auto p-2">
          {visibleHotspots.length === 0 ? (
            <p className="py-1 text-center text-[11px] text-[var(--pr-text-muted)]">
              Nessun punto interattivo su questa mappa.
            </p>
          ) : (
            visibleHotspots.map((hs) => {
              const meta = HOTSPOT_KIND_META[hs.kind] ?? HOTSPOT_KIND_META.info;
              const HIcon = meta.icon;
              return (
                <div
                  key={hs.id}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1.5 text-xs"
                >
                  <button
                    type="button"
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
                      Mod.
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
            Ordine Iniziativa
          </h3>
          <span className="text-[10px] text-[#F9EAC7]">Des + Allerta</span>
        </header>
        <div className="max-h-48 space-y-1 overflow-y-auto p-2">
          {sortedInitiative.length === 0 ? (
            <p className="py-1 text-center text-[11px] text-[var(--pr-text-muted)]">
              Aggiungi dei token per tracciare l’ordine dei turni.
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
                <button
                  key={tok.id}
                  type="button"
                  onClick={() => onSelectToken(tok.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-left text-xs transition-colors ${
                    isTurn
                      ? 'border-[var(--pr-pokedex-gold)] bg-[var(--pr-pokedex-cream)]'
                      : isSel
                        ? 'border-[#38B6C9] bg-[var(--pr-surface-hover)]'
                        : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] hover:bg-[var(--pr-surface-hover)]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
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
                        <span className="sr-only">Nascosto ai giocatori</span>
                      </>
                    )}
                  </span>
                  <span className="font-mono-num shrink-0 rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text)]">
                    {tok.initiative}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* LIBRERIA TOKEN */}
      <section className="overflow-hidden rounded-[12px] border-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface)] shadow-sm">
        <header className="flex items-center justify-between bg-[#3C3C3B] px-3 py-1.5 text-white">
          <h3 className="font-display text-xs font-extrabold uppercase tracking-wider">
            {isMaster ? 'Libreria Token (Master)' : 'I Miei Token'}
          </h3>
          {isMaster && (
            <button
              type="button"
              onClick={onAddGenericToken}
              aria-label="Aggiungi token generico"
              className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/15 text-white hover:bg-white/30"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </header>

        <div className="max-h-56 space-y-1.5 overflow-y-auto p-2 text-xs">
          {playersForLibrary.map((pl) => (
            <div key={pl.playerId} className="space-y-1">
              <button
                type="button"
                onClick={() =>
                  onAddTokenFromTrainer(
                    pl.trainerName,
                    pl.playerId,
                    'ally',
                    pl.hp,
                    pl.will,
                    pl.avatarUrl,
                  )
                }
                className="flex min-h-6 w-full items-center justify-between rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1 text-left font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
              >
                <span className="truncate">+ {pl.trainerName}</span>
                <span className="rounded bg-[#267D73] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-white">
                  All.
                </span>
              </button>
              {pl.team.map((pkmn) => (
                <button
                  key={pkmn.instanceId}
                  type="button"
                  onClick={() =>
                    onAddTokenFromPokemon(
                      pkmn,
                      'ally',
                      pl.playerId,
                      pl.trainerName,
                    )
                  }
                  className="flex min-h-6 w-full items-center justify-between rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-1 text-left text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  <span className="truncate pl-2">+ {pkmn.nickname}</span>
                  <span className="font-mono-num text-[10px] text-[var(--pr-text-muted)]">
                    PS {pkmn.currentHp}
                  </span>
                </button>
              ))}
            </div>
          ))}

          {isMaster && wildRoster.length > 0 && (
            <div className="space-y-1 border-t border-[var(--pr-border)] pt-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Selvatici
              </p>
              {wildRoster.map((pkmn) => (
                <button
                  key={pkmn.instanceId}
                  type="button"
                  onClick={() =>
                    onAddTokenFromPokemon(pkmn, 'wild', undefined, 'Selvatico')
                  }
                  className="flex min-h-6 w-full items-center justify-between rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1 text-left text-[11px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  <span className="truncate">+ {pkmn.nickname}</span>
                  <span className="rounded bg-[#B82525] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-white">
                    Selv.
                  </span>
                </button>
              ))}
            </div>
          )}

          {isMaster && npcRoster.length > 0 && (
            <div className="space-y-1.5 border-t border-[var(--pr-border)] pt-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                PNG &amp; Allenatori
              </p>
              {npcRoster.map((npc) => (
                <div key={npc.id} className="space-y-1">
                  <button
                    type="button"
                    onClick={() =>
                      onAddTokenFromTrainer(
                        npc.name,
                        `npc:${npc.id}`,
                        'npc',
                        6,
                        4,
                        npc.avatarUrl,
                      )
                    }
                    className="flex min-h-6 w-full items-center justify-between gap-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1 text-left text-[11px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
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
                      <span className="truncate">+ {npc.name}</span>
                    </span>
                    <span className="shrink-0 rounded bg-[var(--pr-accent-gold)] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[var(--pr-on-gold)]">
                      PNG
                    </span>
                  </button>
                  {(npc.team ?? []).map((pkmn) => (
                    <button
                      key={`${npc.id}:${pkmn.instanceId}`}
                      type="button"
                      onClick={() =>
                        onAddTokenFromPokemon(
                          pkmn,
                          'enemy',
                          `npc:${npc.id}`,
                          npc.name,
                        )
                      }
                      className="flex min-h-6 w-full items-center justify-between rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-1 text-left text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                    >
                      <span className="truncate pl-2">+ {pkmn.nickname}</span>
                      <span className="font-mono-num shrink-0 text-[10px] text-[var(--pr-text-muted)]">
                        PS {pkmn.currentHp}
                      </span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </aside>
  );
});
