import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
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
import type { GameData } from '../hooks/useGameData';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { PokemonType } from '../types';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { TypeBadge } from './TypeBadge';

type PokedexStatusFilter = 'all' | 'caught' | 'seen_only' | 'unseen';

const PAGE_SIZE = 60;

const POKEMON_TYPES: PokemonType[] = [
  'Normal',
  'Fire',
  'Water',
  'Electric',
  'Grass',
  'Ice',
  'Fight',
  'Poison',
  'Ground',
  'Flying',
  'Psychic',
  'Bug',
  'Rock',
  'Ghost',
  'Dragon',
  'Dark',
  'Steel',
  'Fairy',
];

const TYPE_LABELS_IT: Record<PokemonType, string> = {
  Normal: 'Normale',
  Bug: 'Coleottero',
  Dark: 'Buio',
  Dragon: 'Drago',
  Electric: 'Elettro',
  Fairy: 'Folletto',
  Fight: 'Lotta',
  Fire: 'Fuoco',
  Flying: 'Volante',
  Ghost: 'Spettro',
  Grass: 'Erba',
  Ground: 'Terra',
  Ice: 'Ghiaccio',
  Poison: 'Veleno',
  Psychic: 'Psico',
  Rock: 'Roccia',
  Steel: 'Acciaio',
  Water: 'Acqua',
};

interface PokedexDialogProps {
  open: boolean;
  onClose: () => void;
  data: GameData | null;
}

export function PokedexDialog({ open, onClose, data }: PokedexDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const trainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const box = useGameStore((s) => s.box);
  const uiRole = useGameStore((s) => s.uiRole);
  const markLocalPokedexSeen = useGameStore((s) => s.markLocalPokedexSeen);
  const markLocalPokedexCaught = useGameStore((s) => s.markLocalPokedexCaught);
  const syncLocalPokedexFromRoster = useGameStore(
    (s) => s.syncLocalPokedexFromRoster,
  );

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const markRoomPokedexSeen = useRoomStore((s) => s.markRoomPokedexSeen);
  const markRoomPokedexCaught = useRoomStore((s) => s.markRoomPokedexCaught);

  const isRoomLive = Boolean(
    roomCode &&
      roomDoc &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isMasterLive = isRoomLive && uiRole === 'master';
  const canQuickMark = !isRoomLive || uiRole === 'master';

  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<PokedexStatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<PokemonType | ''>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const roomPlayers = useMemo(() => {
    if (!isRoomLive || !roomDoc) return [];
    return Object.values(roomDoc.players ?? {}).sort((a, b) =>
      a.trainerName.localeCompare(b.trainerName, 'it'),
    );
  }, [isRoomLive, roomDoc]);

  const effectiveTargetPlayer = useMemo(() => {
    if (!isRoomLive || !roomDoc) return null;
    if (isMasterLive && selectedPlayerId && roomDoc.players[selectedPlayerId]) {
      return roomDoc.players[selectedPlayerId];
    }
    return roomDoc.players[roomPlayerId] ?? null;
  }, [isRoomLive, isMasterLive, roomDoc, selectedPlayerId, roomPlayerId]);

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
  const stats = useMemo(
    () => getPokedexCompletionStats(tracker, allSpecies.length),
    [tracker, allSpecies.length],
  );

  const filteredSpecies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const numericQuery = q.replace(/^#/, '');
    return allSpecies.filter((sp) => {
      const isCaught = caughtSet.has(sp.id);
      const isSeen = isCaught || seenSet.has(sp.id);
      if (statusFilter === 'caught' && !isCaught) return false;
      if (statusFilter === 'seen_only' && (!isSeen || isCaught)) return false;
      if (statusFilter === 'unseen' && isSeen) return false;
      if (typeFilter && !sp.types.includes(typeFilter)) return false;
      if (q) {
        const nameMatch = sp.name.toLowerCase().includes(q);
        const idMatch = sp.id.toLowerCase().includes(q);
        const dexMatch =
          String(sp.dexNumber).includes(numericQuery) ||
          String(sp.dexNumber).padStart(3, '0').includes(numericQuery);
        if (!nameMatch && !idMatch && !dexMatch) return false;
      }
      return true;
    });
  }, [allSpecies, caughtSet, seenSet, statusFilter, typeFilter, searchQuery]);

  const visibleSpecies = useMemo(
    () => filteredSpecies.slice(0, visibleCount),
    [filteredSpecies, visibleCount],
  );
  const hasMore = visibleCount < filteredSpecies.length;

  const pushNotice = (ok: boolean, text: string) => {
    setNotice({ ok, text });
    window.setTimeout(() => {
      setNotice((cur) => (cur?.text === text ? null : cur));
    }, 3500);
  };

  const handleSyncFromRoster = async () => {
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
        pushNotice(false, 'Nessun Pokémon trovato in Squadra o Box.');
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
            `Sincronizzate ${speciesIds.length} specie da Squadra & Box!`,
          );
        } else {
          pushNotice(false, 'Impossibile sincronizzare il Pokédex Live.');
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
      `Sincronizzate ${rosterCount} specie da Squadra & Box nel Pokédex locale.`,
    );
  };

  const handleMarkSeen = async (speciesId: string, speciesName: string) => {
    if (isRoomLive && effectiveTargetPlayer) {
      setBusyId(speciesId);
      try {
        const ok = await markRoomPokedexSeen(
          speciesId,
          effectiveTargetPlayer.playerId,
        );
        if (ok) {
          pushNotice(true, `${speciesName} segnato come Visto.`);
        } else {
          pushNotice(false, 'Aggiornamento Pokédex Live fallito.');
        }
      } finally {
        setBusyId(null);
      }
      return;
    }
    markLocalPokedexSeen(speciesId);
    pushNotice(true, `${speciesName} segnato come Visto.`);
  };

  const handleMarkCaught = async (speciesId: string, speciesName: string) => {
    if (isRoomLive && effectiveTargetPlayer) {
      setBusyId(speciesId);
      try {
        const ok = await markRoomPokedexCaught(
          speciesId,
          effectiveTargetPlayer.playerId,
        );
        if (ok) {
          pushNotice(true, `${speciesName} segnato come Catturato!`);
        } else {
          pushNotice(false, 'Aggiornamento Pokédex Live fallito.');
        }
      } finally {
        setBusyId(null);
      }
      return;
    }
    markLocalPokedexCaught(speciesId);
    pushNotice(true, `${speciesName} segnato come Catturato!`);
  };

  const targetDisplayName =
    isRoomLive && effectiveTargetPlayer
      ? effectiveTargetPlayer.trainerName
      : trainer.name;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto max-h-[92vh] w-[min(96vw,960px)] overflow-y-auto rounded-2xl border border-[#303a4f] bg-[#151922] p-0 text-slate-100 shadow-2xl backdrop:bg-black/75"
    >
      {/* Header sticky */}
      <div className="sticky top-0 z-10 border-b border-[#283142] bg-[#1c222e]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <div>
              <h2 id={titleId} className="text-base font-bold text-slate-100 sm:text-lg">
                Pokédex — {targetDisplayName}
              </h2>
              <p className="text-[11px] text-slate-400">
                {stats.totalCount} specie catalogate ·{' '}
                {isRoomLive ? 'Sincronizzazione Live' : 'Salvataggio Locale'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isMasterLive && roomPlayers.length > 1 && (
              <select
                aria-label="Seleziona giocatore da consultare"
                value={effectiveTargetPlayer?.playerId ?? roomPlayerId}
                onChange={(e) => {
                  setSelectedPlayerId(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                className="rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs font-medium text-slate-100"
              >
                {roomPlayers.map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    {p.trainerName}
                    {p.role === 'master' ? ' (Master)' : ''}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Pokédex"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#303a4f] bg-[#151922] text-slate-300 hover:bg-[#262f40] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {/* Completion Stats & Sync Button */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#283142] bg-[#10141c] p-3.5 sm:grid-cols-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-sky-300">
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Visti
              </span>
              <span className="font-mono-num text-slate-200">
                {stats.seenCount} / {stats.totalCount} ({stats.seenPercent}%)
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#1c222e]">
              <div
                className="h-full rounded-full bg-sky-400 transition-all"
                style={{ width: `${stats.seenPercent}%` }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Catturati
              </span>
              <span className="font-mono-num text-slate-200">
                {stats.caughtCount} / {stats.totalCount} ({stats.caughtPercent}%)
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#1c222e]">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all"
                style={{ width: `${stats.caughtPercent}%` }}
              />
            </div>
          </div>

          <div className="flex items-center sm:justify-end">
            <button
              type="button"
              onClick={handleSyncFromRoster}
              disabled={syncBusy}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:opacity-50 sm:w-auto"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Sincronizza da Squadra &amp; Box</span>
            </button>
          </div>
        </div>

        {notice && (
          <div
            role="status"
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${
              notice.ok
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-red-500/40 bg-red-500/10 text-red-200'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Filters & Search */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `Tutti (${allSpecies.length})` },
                { id: 'caught', label: `Catturati (${stats.caughtCount})` },
                {
                  id: 'seen_only',
                  label: `Solo Visti (${Math.max(0, stats.seenCount - stats.caughtCount)})`,
                },
                {
                  id: 'unseen',
                  label: `Non ancora visti (${Math.max(0, stats.totalCount - stats.seenCount)})`,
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
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  statusFilter === pill.id
                    ? 'bg-sky-500 text-white'
                    : 'border border-[#303a4f] bg-[#10141c] text-slate-300 hover:bg-[#1c222e]'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="relative sm:col-span-2">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder="Cerca per nome o numero Dex (es. Pikachu, 025)..."
                aria-label="Cerca nel Pokédex"
                className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] py-2 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <select
              aria-label="Filtra per Tipo"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as PokemonType | '');
                setVisibleCount(PAGE_SIZE);
              }}
              className="rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-xs text-slate-100"
            >
              <option value="">Tutti i Tipi</option>
              {POKEMON_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS_IT[t]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Results count */}
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>
            Mostrando <strong className="text-slate-200">{visibleSpecies.length}</strong> di{' '}
            <strong className="text-slate-200">{filteredSpecies.length}</strong> specie
          </span>
          {!canQuickMark && (
            <span>Solo il Master può segnare manualmente Visto/Catturato in Live.</span>
          )}
        </div>

        {/* Grid of species cards */}
        {!data ? (
          <p className="py-8 text-center text-sm text-slate-400">
            Caricamento dati Pokédex in corso...
          </p>
        ) : filteredSpecies.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#303a4f] bg-[#10141c] py-8 text-center text-xs text-slate-400">
            Nessuna specie corrisponde ai filtri selezionati.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleSpecies.map((sp) => {
              const isCaught = caughtSet.has(sp.id);
              const isSeen = isCaught || seenSet.has(sp.id);
              const isBusy = busyId === sp.id;

              return (
                <div
                  key={sp.id}
                  className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 transition-colors ${
                    isCaught
                      ? 'border-emerald-500/35 bg-emerald-500/5'
                      : isSeen
                        ? 'border-sky-500/30 bg-sky-500/5'
                        : 'border-[#283142] bg-[#10141c]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`shrink-0 rounded-xl bg-[#151922] p-1 ${
                        isSeen ? '' : 'opacity-40 brightness-0 invert-[0.15]'
                      }`}
                    >
                      <PokemonSprite
                        species={sp}
                        typeChart={data.typeChart}
                        size="md"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono-num text-[11px] font-semibold text-slate-400">
                          #{String(sp.dexNumber).padStart(3, '0')}
                        </span>
                        {isCaught ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                            Catturato
                          </span>
                        ) : isSeen ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                            <Eye className="h-2.5 w-2.5" aria-hidden="true" />
                            Visto
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#303a4f] bg-[#1c222e] px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                            <HelpCircle className="h-2.5 w-2.5" aria-hidden="true" />
                            Sconosciuto
                          </span>
                        )}
                      </div>

                      <h3 className="truncate text-sm font-bold text-slate-100">
                        {sp.name}
                      </h3>

                      <div className="flex flex-wrap items-center gap-1">
                        {sp.types.map((t) => (
                          <TypeBadge
                            key={t}
                            type={t}
                            typeChart={data.typeChart}
                            size="sm"
                          />
                        ))}
                        <RankBadge rank={sp.suggestedRank} />
                      </div>
                    </div>
                  </div>

                  {canQuickMark && !isCaught && (
                    <div className="flex items-center gap-1.5 border-t border-[#283142]/70 pt-2">
                      {!isSeen && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleMarkSeen(sp.id, sp.name)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
                        >
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          Segna Visto
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleMarkCaught(sp.id, sp.name)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Segna Catturato
                      </button>
                    </div>
                  )}
                </div>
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#303a4f] bg-[#1c222e] px-5 py-2.5 text-xs font-bold text-slate-100 transition-colors hover:bg-[#262f40]"
            >
              Mostra altri +{Math.min(PAGE_SIZE, filteredSpecies.length - visibleCount)}{' '}
              (rimanenti: {filteredSpecies.length - visibleCount})
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
