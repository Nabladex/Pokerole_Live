import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Backpack,
  ChevronDown,
  Coins,
  Egg,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  RANK_CONFIGS,
  RANK_ORDER,
  STATUS_LABELS_IT,
  calculateDerivedStats,
} from '../engine';
import type { GameData } from '../hooks/useGameData';
import {
  DEFAULT_ROOM_PLAYER_MONEY,
  type MasterPlayerPokemonLocation,
  type MasterPlayerTrainerPatch,
  type RoomPlayerEntry,
} from '../services/roomHelpers';
import { useRoomStore } from '../store/useRoomStore';
import type {
  ActiveStatus,
  DefenseRuleMode,
  PokemonInstance,
  RankId,
  StatusAilmentId,
  TrainerBadge,
} from '../types';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { TypeBadge } from './TypeBadge';
import {
  ContestRibbonIcon,
  GymBadgeIcon,
  HpHeartIcon,
  PokeballIcon,
  StatusIcon,
  WillShieldIcon,
} from './icons';

export type MasterInspectorTab = 'team' | 'trainer';

export interface MasterPlayerInspectorDialogProps {
  open: boolean;
  onClose: () => void;
  player: RoomPlayerEntry | null;
  initialTab?: MasterInspectorTab;
  data: GameData;
  defenseMode: DefenseRuleMode;
}

const INSPECTOR_STATUS_IDS: StatusAilmentId[] = [
  'burn1',
  'burn2',
  'burn3',
  'paralysis',
  'poison',
  'badlyPoisoned',
  'sleep',
  'confusion',
  'frozen',
];

const MAX_MEGA_CHARGES = 10;

export function MasterPlayerInspectorDialog({
  open,
  onClose,
  player,
  initialTab = 'team',
  data,
  defenseMode,
}: MasterPlayerInspectorDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const masterUpdateRoomPlayerPokemon = useRoomStore(
    (s) => s.masterUpdateRoomPlayerPokemon,
  );
  const masterMoveRoomPlayerPokemon = useRoomStore(
    (s) => s.masterMoveRoomPlayerPokemon,
  );
  const masterUpdateRoomPlayerTrainer = useRoomStore(
    (s) => s.masterUpdateRoomPlayerTrainer,
  );

  const [activeTab, setActiveTab] = useState<MasterInspectorTab>(initialTab);
  const [expandedPokemonKey, setExpandedPokemonKey] = useState<string | null>(
    null,
  );
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Trainer sheet drafts
  const [moneyInput, setMoneyInput] = useState<string>('');
  const [newBadgeName, setNewBadgeName] = useState('');
  const [newRibbonName, setNewRibbonName] = useState('');
  const [addItemId, setAddItemId] = useState<string>(
    () => data.items[0]?.id ?? 'potion',
  );
  const [addItemQty, setAddItemQty] = useState<number>(1);

  const [lastSyncKey, setLastSyncKey] = useState<string>('');
  const syncKey =
    open && player ? `${player.playerId}:${initialTab}` : '';

  if (open && player && syncKey !== lastSyncKey) {
    setLastSyncKey(syncKey);
    setActiveTab(initialTab);
    setExpandedPokemonKey(null);
    setNoteDrafts({});
    setFeedback(null);
    setMoneyInput(String(player.money ?? DEFAULT_ROOM_PLAYER_MONEY));
    setNewBadgeName('');
    setNewRibbonName('');
  } else if ((!open || !player) && lastSyncKey !== '') {
    setLastSyncKey('');
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && player && !dialog.open) {
      dialog.showModal();
    } else if ((!open || !player) && dialog.open) {
      dialog.close();
    }
  }, [open, player]);

  const sortedItems = useMemo(
    () =>
      [...data.items].sort((a, b) =>
        a.nameIt.localeCompare(b.nameIt, 'it'),
      ),
    [data.items],
  );

  if (!player) {
    return (
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="hidden"
      />
    );
  }

  const pcBox = player.pcBox ?? [];
  const playerMoney = player.money ?? DEFAULT_ROOM_PLAYER_MONEY;
  const playerMegaCharges = player.megaCharges ?? MAX_MEGA_CHARGES;
  const playerInventory = player.inventory ?? {};
  const ownedInventoryEntries = Object.entries(playerInventory)
    .filter(([, qty]) => qty > 0)
    .sort(([aId], [bId]) => {
      const aName = data.itemsMap[aId]?.nameIt ?? aId;
      const bName = data.itemsMap[bId]?.nameIt ?? bId;
      return aName.localeCompare(bName, 'it');
    });
  const badgeList: TrainerBadge[] = player.badgeList ?? [];
  const badgeCount = Math.max(player.badges ?? 0, badgeList.length);
  const ribbons = player.ribbons ?? [];
  const eggs = player.eggs ?? [];
  const seenCount = player.pokedex?.seenSpeciesIds?.length ?? 0;
  const caughtCount = player.pokedex?.caughtSpeciesIds?.length ?? 0;

  const handlePatchPokemon = async (
    pkmn: PokemonInstance,
    location: MasterPlayerPokemonLocation,
    patch: Partial<PokemonInstance>,
    successMsg: string,
  ) => {
    setBusy(true);
    try {
      const res = await masterUpdateRoomPlayerPokemon(
        player.playerId,
        pkmn.instanceId,
        patch,
        location,
      );
      if (res.ok) {
        setFeedback({ kind: 'ok', text: successMsg });
      } else {
        setFeedback({
          kind: 'err',
          text: res.reason ?? 'Impossibile aggiornare il Pokémon.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleMovePokemon = async (
    pkmn: PokemonInstance,
    direction: 'to_pc' | 'to_team',
  ) => {
    setBusy(true);
    try {
      const res = await masterMoveRoomPlayerPokemon(
        player.playerId,
        pkmn.instanceId,
        direction,
      );
      if (res.ok) {
        setFeedback({
          kind: 'ok',
          text:
            direction === 'to_pc'
              ? `${pkmn.nickname} spostato nel Box PC.`
              : `${pkmn.nickname} spostato in Squadra.`,
        });
      } else {
        setFeedback({
          kind: 'err',
          text: res.reason ?? 'Impossibile spostare il Pokémon.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePatchTrainer = async (
    trainerPatch: MasterPlayerTrainerPatch,
    successMsg: string,
  ) => {
    setBusy(true);
    try {
      const res = await masterUpdateRoomPlayerTrainer(
        player.playerId,
        trainerPatch,
      );
      if (res.ok) {
        setFeedback({ kind: 'ok', text: successMsg });
      } else {
        setFeedback({
          kind: 'err',
          text: res.reason ?? 'Impossibile aggiornare la scheda Allenatore.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleStatus = (
    pkmn: PokemonInstance,
    location: MasterPlayerPokemonLocation,
    statusId: StatusAilmentId,
  ) => {
    const exists = pkmn.statuses.some((s) => s.id === statusId);
    const nextStatuses: ActiveStatus[] = exists
      ? pkmn.statuses.filter((s) => s.id !== statusId)
      : [
          ...pkmn.statuses,
          { id: statusId, roundsElapsed: 0, treatmentSuccesses: 0 },
        ];
    void handlePatchPokemon(
      pkmn,
      location,
      { statuses: nextStatuses },
      exists
        ? `Rimosso stato ${STATUS_LABELS_IT[statusId]} da ${pkmn.nickname}.`
        : `Applicato stato ${STATUS_LABELS_IT[statusId]} a ${pkmn.nickname}.`,
    );
  };

  const renderPokemonCard = (
    pkmn: PokemonInstance,
    location: MasterPlayerPokemonLocation,
  ) => {
    const key = `${location}:${pkmn.instanceId}`;
    const isExpanded = expandedPokemonKey === key;
    const sp = data.speciesMap[pkmn.speciesId];
    const stats = sp
      ? calculateDerivedStats(pkmn, sp, defenseMode)
      : null;
    const maxHp = stats?.maxHp ?? Math.max(1, pkmn.currentHp);
    const maxWill = stats?.maxWill ?? Math.max(1, pkmn.currentWill);
    const abilityName =
      data.abilitiesMap[pkmn.abilityId]?.nameIt ?? pkmn.abilityId;
    const heldItemName = pkmn.heldItem
      ? (data.itemsMap[pkmn.heldItem]?.nameIt ?? pkmn.heldItem)
      : null;
    const noteValue =
      noteDrafts[key] !== undefined ? noteDrafts[key] : (pkmn.notes ?? '');

    const canMoveToPc = location === 'team' && player.team.length > 1;
    const canMoveToTeam = location === 'pcBox' && player.team.length < 6;

    return (
      <div
        key={key}
        className="pr-card overflow-hidden transition-colors"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 p-3">
          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={() =>
              setExpandedPokemonKey((prev) => (prev === key ? null : key))
            }
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            <PokemonSprite
              species={sp}
              speciesId={pkmn.speciesId}
              name={sp?.name ?? pkmn.nickname}
              typeChart={data.typeChart}
              size="sm"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                  {pkmn.nickname}
                </span>
                {sp && sp.name !== pkmn.nickname && (
                  <span className="text-[11px] text-[var(--pr-text-muted)]">
                    ({sp.name})
                  </span>
                )}
                <RankBadge rank={pkmn.rank} />
                {sp?.types.map((t) => (
                  <TypeBadge key={t} type={t} typeChart={data.typeChart} />
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--pr-text-muted)]">
                <span
                  className="font-mono-num inline-flex items-center gap-1 font-semibold"
                  style={{ color: 'var(--pr-accent-emerald)' }}
                >
                  <HpHeartIcon size={11} />
                  PS {pkmn.currentHp}/{maxHp}
                </span>
                <span className="text-[var(--pr-border-strong)]">•</span>
                <span
                  className="font-mono-num inline-flex items-center gap-1 font-semibold"
                  style={{ color: 'var(--pr-accent-sky)' }}
                >
                  <WillShieldIcon size={11} />
                  PV {pkmn.currentWill}/{maxWill}
                </span>
                <span className="text-[var(--pr-border-strong)]">•</span>
                <span
                  className="font-mono-num font-semibold"
                  style={{ color: 'var(--pr-accent-gold)' }}
                >
                  PA {pkmn.trainingPoints}
                </span>
                <span className="text-[var(--pr-border-strong)]">•</span>
                <span>Abilità: {abilityName}</span>
                {heldItemName && (
                  <>
                    <span className="text-[var(--pr-border-strong)]">•</span>
                    <span
                      className="inline-flex items-center gap-1 font-medium"
                      style={{ color: 'var(--pr-accent-violet)' }}
                    >
                      <Backpack className="h-3 w-3" aria-hidden="true" />
                      {heldItemName}
                    </span>
                  </>
                )}
              </div>
              {pkmn.statuses.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {pkmn.statuses.map((st) => (
                    <span
                      key={st.id}
                      className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                      style={{
                        borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                        backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                        color: 'var(--pr-accent-crimson)',
                      }}
                    >
                      <StatusIcon status={st.id} size={11} />
                      <span>{STATUS_LABELS_IT[st.id] ?? st.id}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
                isExpanded ? 'rotate-180' : ''
              }`}
              style={isExpanded ? { color: 'var(--pr-accent-gold)' } : undefined}
              aria-hidden="true"
            />
          </button>

          <div className="flex items-center gap-1.5">
            {location === 'team' ? (
              <button
                type="button"
                disabled={busy || !canMoveToPc}
                title={
                  canMoveToPc
                    ? 'Sposta nel Box PC'
                    : 'Serve almeno 1 Pokémon in Squadra'
                }
                onClick={() => void handleMovePokemon(pkmn, 'to_pc')}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-opacity hover:opacity-85 disabled:opacity-40"
                style={{
                  borderColor: 'color-mix(in oklab, var(--pr-accent-sky) 45%, transparent)',
                  backgroundColor: 'color-mix(in oklab, var(--pr-accent-sky) 12%, transparent)',
                  color: 'var(--pr-accent-sky)',
                }}
              >
                <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                <span>→ Box PC</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || !canMoveToTeam}
                title={
                  canMoveToTeam
                    ? 'Sposta in Squadra'
                    : 'Squadra già piena (6/6)'
                }
                onClick={() => void handleMovePokemon(pkmn, 'to_team')}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-opacity hover:opacity-85 disabled:opacity-40"
                style={{
                  borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 45%, transparent)',
                  backgroundColor: 'color-mix(in oklab, var(--pr-accent-emerald) 12%, transparent)',
                  color: 'var(--pr-accent-emerald)',
                }}
              >
                <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                <span>→ Squadra</span>
              </button>
            )}
          </div>
        </div>

        {isExpanded && (
          <div className="space-y-3 border-t border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            {/* Attributi & Mosse */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--pr-text-muted)]">
                  Attributi Principali
                </p>
                <div className="grid grid-cols-5 gap-1 text-center">
                  {(
                    [
                      ['FOR', pkmn.attributes.strength],
                      ['DES', pkmn.attributes.dexterity],
                      ['VIT', pkmn.attributes.vitality],
                      ['SPE', pkmn.attributes.special],
                      ['PER', pkmn.attributes.insight],
                    ] as const
                  ).map(([lbl, val]) => (
                    <div
                      key={lbl}
                      className="rounded border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] py-1"
                    >
                      <div className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                        {lbl}
                      </div>
                      <div className="font-mono-num text-xs font-bold text-[var(--pr-text)]">
                        {val}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--pr-text-muted)]">
                  Mosse Conosciute ({pkmn.knownMoveIds.length})
                </p>
                {pkmn.knownMoveIds.length === 0 ? (
                  <p className="text-[11px] text-[var(--pr-text-subtle)]">
                    Nessuna mossa.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {pkmn.knownMoveIds.map((mid) => (
                      <span
                        key={mid}
                        className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--pr-text)]"
                      >
                        {data.movesMap[mid]?.nameIt ?? mid}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Controlli rapidi PS / PV / PA */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {/* PS */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-2">
                <span
                  className="font-mono-num inline-flex items-center gap-1 font-bold"
                  style={{ color: 'var(--pr-accent-emerald)' }}
                >
                  <HpHeartIcon size={14} />
                  PS {pkmn.currentHp}/{maxHp}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy || pkmn.currentHp <= 0}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { currentHp: Math.max(0, pkmn.currentHp - 1) },
                        `${pkmn.nickname}: −1 PS.`,
                      )
                    }
                    className="rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                      backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                      color: 'var(--pr-accent-crimson)',
                    }}
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    disabled={busy || pkmn.currentHp >= maxHp}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { currentHp: Math.min(maxHp, pkmn.currentHp + 1) },
                        `${pkmn.nickname}: +1 PS.`,
                      )
                    }
                    className="rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 45%, transparent)',
                      backgroundColor: 'color-mix(in oklab, var(--pr-accent-emerald) 12%, transparent)',
                      color: 'var(--pr-accent-emerald)',
                    }}
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    disabled={busy || pkmn.currentHp === maxHp}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { currentHp: maxHp },
                        `${pkmn.nickname}: PS ripristinati al massimo (${maxHp}).`,
                      )
                    }
                    className="rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 55%, transparent)',
                      backgroundColor: 'color-mix(in oklab, var(--pr-accent-emerald) 20%, transparent)',
                      color: 'var(--pr-accent-emerald)',
                    }}
                  >
                    Full
                  </button>
                </div>
              </div>

              {/* PV */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-2">
                <span
                  className="font-mono-num inline-flex items-center gap-1 font-bold"
                  style={{ color: 'var(--pr-accent-sky)' }}
                >
                  <WillShieldIcon size={14} />
                  PV {pkmn.currentWill}/{maxWill}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy || pkmn.currentWill <= 0}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { currentWill: Math.max(0, pkmn.currentWill - 1) },
                        `${pkmn.nickname}: −1 PV.`,
                      )
                    }
                    className="rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                      backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                      color: 'var(--pr-accent-crimson)',
                    }}
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    disabled={busy || pkmn.currentWill >= maxWill}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { currentWill: Math.min(maxWill, pkmn.currentWill + 1) },
                        `${pkmn.nickname}: +1 PV.`,
                      )
                    }
                    className="rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-sky) 45%, transparent)',
                      backgroundColor: 'color-mix(in oklab, var(--pr-accent-sky) 12%, transparent)',
                      color: 'var(--pr-accent-sky)',
                    }}
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    disabled={busy || pkmn.currentWill === maxWill}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { currentWill: maxWill },
                        `${pkmn.nickname}: PV ripristinati al massimo (${maxWill}).`,
                      )
                    }
                    className="rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-sky) 55%, transparent)',
                      backgroundColor: 'color-mix(in oklab, var(--pr-accent-sky) 20%, transparent)',
                      color: 'var(--pr-accent-sky)',
                    }}
                  >
                    Full
                  </button>
                </div>
              </div>

              {/* PA */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-2">
                <span
                  className="font-mono-num inline-flex items-center gap-1 font-bold"
                  style={{ color: 'var(--pr-accent-gold)' }}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  PA {pkmn.trainingPoints}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { trainingPoints: pkmn.trainingPoints + 1 },
                        `${pkmn.nickname}: +1 PA.`,
                      )
                    }
                    className="rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)',
                      backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 12%, transparent)',
                      color: 'var(--pr-accent-gold)',
                    }}
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { trainingPoints: pkmn.trainingPoints + 5 },
                        `${pkmn.nickname}: +5 PA.`,
                      )
                    }
                    className="rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 55%, transparent)',
                      backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 20%, transparent)',
                      color: 'var(--pr-accent-gold)',
                    }}
                  >
                    +5
                  </button>
                </div>
              </div>
            </div>

            {/* Stati Alterati */}
            <div className="space-y-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--pr-text-muted)]">
                  Stati Alterati
                </span>
                {pkmn.statuses.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { statuses: [] },
                        `Rimossi tutti gli stati alterati da ${pkmn.nickname}.`,
                      )
                    }
                    className="text-[11px] font-semibold hover:underline disabled:opacity-40"
                    style={{ color: 'var(--pr-accent-emerald)' }}
                  >
                    Cura tutti
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {INSPECTOR_STATUS_IDS.map((stId) => {
                  const active = pkmn.statuses.some((s) => s.id === stId);
                  return (
                    <button
                      key={stId}
                      type="button"
                      disabled={busy}
                      aria-pressed={active}
                      onClick={() => toggleStatus(pkmn, location, stId)}
                      className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40"
                      style={
                        active
                          ? {
                              borderColor: 'var(--pr-accent-crimson)',
                              backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 18%, transparent)',
                              color: 'var(--pr-accent-crimson)',
                            }
                          : {
                              borderColor: 'var(--pr-border-strong)',
                              backgroundColor: 'var(--pr-surface-alt)',
                              color: 'var(--pr-text-muted)',
                            }
                      }
                    >
                      <StatusIcon status={stId} size={12} />
                      <span>{STATUS_LABELS_IT[stId]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Strumento Tenuto & Note Rapide */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <label
                  htmlFor={`held-${key}`}
                  className="block text-[11px] font-bold uppercase tracking-wide text-[var(--pr-text-muted)]"
                >
                  Strumento Tenuto
                </label>
                <select
                  id={`held-${key}`}
                  disabled={busy}
                  value={pkmn.heldItem ?? ''}
                  onChange={(e) => {
                    const nextItem = e.target.value || undefined;
                    void handlePatchPokemon(
                      pkmn,
                      location,
                      { heldItem: nextItem },
                      nextItem
                        ? `Assegnato ${data.itemsMap[nextItem]?.nameIt ?? nextItem} a ${pkmn.nickname}.`
                        : `Rimosso strumento tenuto da ${pkmn.nickname}.`,
                    );
                  }}
                  className="pr-input py-1.5 text-xs"
                >
                  <option value="">— Nessuno —</option>
                  {sortedItems.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.nameIt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <label
                  htmlFor={`notes-${key}`}
                  className="block text-[11px] font-bold uppercase tracking-wide text-[var(--pr-text-muted)]"
                >
                  Note Rapide Master
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id={`notes-${key}`}
                    type="text"
                    value={noteValue}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({
                        ...prev,
                        [key]: e.target.value,
                      }))
                    }
                    placeholder="Annotazioni rapide..."
                    className="pr-input min-w-0 flex-1 py-1.5 text-xs placeholder:text-[var(--pr-text-subtle)]"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { notes: noteValue.trim() || undefined },
                        `Note salvate per ${pkmn.nickname}.`,
                      )
                    }
                    className="rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 48%, transparent)',
                      backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 16%, transparent)',
                      color: 'var(--pr-accent-gold)',
                    }}
                  >
                    Salva
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
      className="pr-dialog m-auto max-h-[90dvh] w-[min(96vw,56rem)] overflow-hidden p-0"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div
          className="h-[3px] w-full shrink-0"
          style={{
            background:
              'linear-gradient(90deg, var(--pr-accent-gold) 0%, var(--pr-accent-crimson) 55%, var(--pr-accent-sky) 100%)',
          }}
        />
        {/* Header */}
        <div className="pr-sheet-header flex-wrap px-4 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
              style={{
                borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 48%, transparent)',
                backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 14%, transparent)',
                color: 'var(--pr-accent-gold)',
              }}
            >
              <UserCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2
              id={titleId}
              className="font-display text-base font-bold text-[var(--pr-text)]"
            >
              Ispezione Master — {player.trainerName}
            </h2>
            <RankBadge rank={player.trainerRank} />
            <span
              className="font-mono-num rounded border px-2 py-0.5 text-xs font-bold"
              style={{
                borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 42%, transparent)',
                backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 14%, transparent)',
                color: 'var(--pr-accent-gold)',
              }}
            >
              ₽{playerMoney.toLocaleString('it-IT')}
            </span>
          </div>
          <button
            type="button"
            aria-label="Chiudi ispezione giocatore"
            onClick={onClose}
            className="pr-btn-ghost h-8 w-8 shrink-0 p-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-4 py-2.5">
          <button
            type="button"
            onClick={() => setActiveTab('team')}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors"
            style={
              activeTab === 'team'
                ? {
                    borderColor: 'var(--pr-accent-gold)',
                    backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 16%, transparent)',
                    color: 'var(--pr-accent-gold)',
                  }
                : {
                    borderColor: 'var(--pr-border)',
                    backgroundColor: 'var(--pr-surface)',
                    color: 'var(--pr-text-muted)',
                  }
            }
          >
            <PokeballIcon size={14} />
            <span>
              Squadra &amp; Box PC ({player.team.length}/6 • {pcBox.length} Box)
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('trainer')}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors"
            style={
              activeTab === 'trainer'
                ? {
                    borderColor: 'var(--pr-accent-gold)',
                    backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 16%, transparent)',
                    color: 'var(--pr-accent-gold)',
                  }
                : {
                    borderColor: 'var(--pr-border)',
                    backgroundColor: 'var(--pr-surface)',
                    color: 'var(--pr-text-muted)',
                  }
            }
          >
            <Backpack className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Scheda &amp; Zaino</span>
          </button>
        </div>

        {/* Feedback banner */}
        {feedback && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 border-b px-4 py-2 text-xs font-semibold"
            style={
              feedback.kind === 'ok'
                ? {
                    borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 35%, transparent)',
                    backgroundColor: 'color-mix(in oklab, var(--pr-accent-emerald) 14%, transparent)',
                    color: 'var(--pr-accent-emerald)',
                  }
                : {
                    borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 35%, transparent)',
                    backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 14%, transparent)',
                    color: 'var(--pr-accent-crimson)',
                  }
            }
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              aria-label="Chiudi avviso"
              onClick={() => setFeedback(null)}
              className="rounded p-0.5 transition-opacity hover:opacity-75"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          {activeTab === 'team' ? (
            <>
              {/* Squadra Attiva */}
              <section className="space-y-2.5">
                <h3
                  className="font-display flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider"
                  style={{ color: 'var(--pr-accent-gold)' }}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <PokeballIcon size={14} />
                    Squadra Attiva ({player.team.length}/6)
                  </span>
                  <span className="font-sans text-[11px] font-normal normal-case text-[var(--pr-text-muted)]">
                    Clicca su un Pokémon per aprire i controlli rapidi Master
                  </span>
                </h3>
                {player.team.length === 0 ? (
                  <p className="pr-panel-inset p-4 text-xs text-[var(--pr-text-muted)]">
                    Nessun Pokémon in squadra.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {player.team.map((pkmn) => renderPokemonCard(pkmn, 'team'))}
                  </div>
                )}
              </section>

              {/* Box PC */}
              <section className="space-y-2.5">
                <h3
                  className="font-display inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider"
                  style={{ color: 'var(--pr-accent-sky)' }}
                >
                  <PokeballIcon size={14} />
                  Box PC ({pcBox.length})
                </h3>
                {pcBox.length === 0 ? (
                  <p className="pr-panel-inset p-4 text-xs text-[var(--pr-text-muted)]">
                    Nessun Pokémon depositato nel Box PC.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {pcBox.map((pkmn) => renderPokemonCard(pkmn, 'pcBox'))}
                  </div>
                )}
              </section>
            </>
          ) : (
            <div className="space-y-4">
              {/* Riga 1: Rango, Pokédollari, Cariche Pietrachiave */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {/* Rango Allenatore */}
                <div className="pr-panel-inset space-y-2 p-3">
                  <label
                    htmlFor="inspector-trainer-rank"
                    className="block text-xs font-bold text-[var(--pr-text)]"
                  >
                    Rango Allenatore
                  </label>
                  <select
                    id="inspector-trainer-rank"
                    disabled={busy}
                    value={player.trainerRank}
                    onChange={(e) => {
                      const nextRank = e.target.value as RankId;
                      void handlePatchTrainer(
                        { trainerRank: nextRank },
                        `Rango di ${player.trainerName} aggiornato a ${RANK_CONFIGS[nextRank].nameIt}.`,
                      );
                    }}
                    className="pr-input py-2 text-xs"
                  >
                    {RANK_ORDER.map((r) => (
                      <option key={r} value={r}>
                        {RANK_CONFIGS[r].nameIt}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Pokédollari */}
                <div className="pr-panel-inset space-y-2 p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[var(--pr-text)]">
                    <span className="inline-flex items-center gap-1">
                      <Coins
                        className="h-3.5 w-3.5"
                        style={{ color: 'var(--pr-accent-gold)' }}
                        aria-hidden="true"
                      />
                      Pokédollari
                    </span>
                    <span
                      className="font-mono-num font-bold"
                      style={{ color: 'var(--pr-accent-gold)' }}
                    >
                      ₽{playerMoney.toLocaleString('it-IT')}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      aria-label="Imposta Pokédollari"
                      value={moneyInput}
                      onChange={(e) => setMoneyInput(e.target.value)}
                      className="pr-input font-mono-num min-w-0 flex-1 py-1 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const val = Math.max(
                          0,
                          Math.floor(Number(moneyInput) || 0),
                        );
                        setMoneyInput(String(val));
                        void handlePatchTrainer(
                          { money: val },
                          `Pokédollari di ${player.trainerName} impostati a ₽${val.toLocaleString('it-IT')}.`,
                        );
                      }}
                      className="rounded-lg border px-2.5 py-1 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                      style={{
                        borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)',
                        backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 15%, transparent)',
                        color: 'var(--pr-accent-gold)',
                      }}
                    >
                      Imposta
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {([-100, 100, 500] as const).map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          const next = Math.max(0, playerMoney + delta);
                          setMoneyInput(String(next));
                          void handlePatchTrainer(
                            { money: next },
                            `Pokédollari di ${player.trainerName}: ${delta > 0 ? `+${delta}` : delta}₽ (tot. ₽${next.toLocaleString('it-IT')}).`,
                          );
                        }}
                        className="font-mono-num rounded border px-2 py-0.5 text-[11px] font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                        style={
                          delta < 0
                            ? {
                                borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                                backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                                color: 'var(--pr-accent-crimson)',
                              }
                            : {
                                borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 45%, transparent)',
                                backgroundColor: 'color-mix(in oklab, var(--pr-accent-emerald) 12%, transparent)',
                                color: 'var(--pr-accent-emerald)',
                              }
                        }
                      >
                        {delta > 0 ? `+${delta}` : delta}₽
                      </button>
                    ))}
                  </div>
                </div>

                {/* Cariche Pietrachiave */}
                <div className="pr-panel-inset space-y-2 p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[var(--pr-text)]">
                    <span className="inline-flex items-center gap-1.5">
                      <PokeballIcon size={13} />
                      Cariche Pietrachiave
                    </span>
                    <span
                      className="font-mono-num font-bold"
                      style={{ color: 'var(--pr-accent-violet)' }}
                    >
                      {playerMegaCharges}/{MAX_MEGA_CHARGES}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy || playerMegaCharges <= 0}
                      onClick={() =>
                        void handlePatchTrainer(
                          { megaCharges: Math.max(0, playerMegaCharges - 1) },
                          `Cariche Pietrachiave: ${Math.max(0, playerMegaCharges - 1)}/${MAX_MEGA_CHARGES}.`,
                        )
                      }
                      className="rounded border px-2.5 py-1 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                      style={{
                        borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                        backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                        color: 'var(--pr-accent-crimson)',
                      }}
                    >
                      −1
                    </button>
                    <button
                      type="button"
                      disabled={busy || playerMegaCharges >= MAX_MEGA_CHARGES}
                      onClick={() =>
                        void handlePatchTrainer(
                          {
                            megaCharges: Math.min(
                              MAX_MEGA_CHARGES,
                              playerMegaCharges + 1,
                            ),
                          },
                          `Cariche Pietrachiave: ${Math.min(MAX_MEGA_CHARGES, playerMegaCharges + 1)}/${MAX_MEGA_CHARGES}.`,
                        )
                      }
                      className="rounded border px-2.5 py-1 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                      style={{
                        borderColor: 'color-mix(in oklab, var(--pr-accent-violet) 45%, transparent)',
                        backgroundColor: 'color-mix(in oklab, var(--pr-accent-violet) 12%, transparent)',
                        color: 'var(--pr-accent-violet)',
                      }}
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      disabled={busy || playerMegaCharges === MAX_MEGA_CHARGES}
                      onClick={() =>
                        void handlePatchTrainer(
                          { megaCharges: MAX_MEGA_CHARGES },
                          `Pietrachiave ricaricata a ${MAX_MEGA_CHARGES}/${MAX_MEGA_CHARGES}.`,
                        )
                      }
                      className="rounded border px-2.5 py-1 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                      style={{
                        borderColor: 'color-mix(in oklab, var(--pr-accent-violet) 55%, transparent)',
                        backgroundColor: 'color-mix(in oklab, var(--pr-accent-violet) 20%, transparent)',
                        color: 'var(--pr-accent-violet)',
                      }}
                    >
                      Ricarica 10/10
                    </button>
                  </div>
                </div>
              </div>

              {/* Riga 2: Pokédex, Medaglie, Fiocchi & Uova */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {/* Pokédex & Medaglie */}
                <div className="pr-panel-inset space-y-3 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pr-border)] pb-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[var(--pr-text)]">
                      <PokeballIcon size={13} />
                      Riepilogo Pokédex
                    </span>
                    <span className="font-mono-num text-[var(--pr-text-muted)]">
                      Visti{' '}
                      <strong style={{ color: 'var(--pr-accent-sky)' }}>
                        {seenCount}
                      </strong>{' '}
                      • Catturati{' '}
                      <strong style={{ color: 'var(--pr-accent-emerald)' }}>
                        {caughtCount}
                      </strong>
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-[var(--pr-text)]">
                      <span className="inline-flex items-center gap-1.5">
                        <span style={{ color: 'var(--pr-accent-gold)' }}>
                          <GymBadgeIcon size={14} />
                        </span>
                        Medaglie ({badgeCount})
                      </span>
                    </div>
                    {badgeList.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {badgeList.map((b) => (
                          <span
                            key={b.id}
                            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                            style={{
                              borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)',
                              backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 14%, transparent)',
                              color: 'var(--pr-accent-gold)',
                            }}
                          >
                            <GymBadgeIcon size={11} />
                            <span>{b.name}</span>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Rimuovi medaglia ${b.name}`}
                              onClick={() => {
                                const nextList = badgeList.filter(
                                  (x) => x.id !== b.id,
                                );
                                void handlePatchTrainer(
                                  {
                                    badgeList: nextList,
                                    badges: nextList.length,
                                  },
                                  `Medaglia "${b.name}" rimossa.`,
                                );
                              }}
                              className="rounded-full p-0.5 transition-opacity hover:opacity-75"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[var(--pr-text-subtle)]">
                        Nessuna medaglia nominale registrata.
                      </p>
                    )}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newBadgeName}
                        onChange={(e) => setNewBadgeName(e.target.value)}
                        placeholder="Nome medaglia (es. Medaglia Sasso)"
                        className="pr-input min-w-0 flex-1 py-1.5 text-xs placeholder:text-[var(--pr-text-subtle)]"
                      />
                      <button
                        type="button"
                        disabled={busy || !newBadgeName.trim()}
                        onClick={() => {
                          const name = newBadgeName.trim();
                          if (!name) return;
                          const nextList: TrainerBadge[] = [
                            ...badgeList,
                            {
                              id: `badge-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                              name,
                            },
                          ];
                          setNewBadgeName('');
                          void handlePatchTrainer(
                            {
                              badgeList: nextList,
                              badges: Math.max(badgeCount + 1, nextList.length),
                            },
                            `Assegnata medaglia "${name}".`,
                          );
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                        style={{
                          borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)',
                          backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 15%, transparent)',
                          color: 'var(--pr-accent-gold)',
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Aggiungi</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Fiocchi & Uova */}
                <div className="pr-panel-inset space-y-3 p-3">
                  {/* Fiocchi */}
                  <div className="space-y-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--pr-text)]">
                      <span style={{ color: 'var(--pr-accent-crimson)' }}>
                        <ContestRibbonIcon size={14} />
                      </span>
                      <span>Fiocchi ({ribbons.length})</span>
                    </div>
                    {ribbons.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {ribbons.map((rib, idx) => (
                          <span
                            key={`${rib}-${idx}`}
                            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                            style={{
                              borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 42%, transparent)',
                              backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                              color: 'var(--pr-accent-crimson)',
                            }}
                          >
                            <ContestRibbonIcon size={11} />
                            <span>{rib}</span>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Rimuovi fiocco ${rib}`}
                              onClick={() => {
                                const nextRibbons = ribbons.filter(
                                  (_, i) => i !== idx,
                                );
                                void handlePatchTrainer(
                                  { ribbons: nextRibbons },
                                  `Fiocco "${rib}" rimosso.`,
                                );
                              }}
                              className="rounded-full p-0.5 transition-opacity hover:opacity-75"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[var(--pr-text-subtle)]">
                        Nessun fiocco assegnato.
                      </p>
                    )}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newRibbonName}
                        onChange={(e) => setNewRibbonName(e.target.value)}
                        placeholder="Nome fiocco (es. Fiocco Eleganza)"
                        className="pr-input min-w-0 flex-1 py-1.5 text-xs placeholder:text-[var(--pr-text-subtle)]"
                      />
                      <button
                        type="button"
                        disabled={busy || !newRibbonName.trim()}
                        onClick={() => {
                          const name = newRibbonName.trim();
                          if (!name) return;
                          setNewRibbonName('');
                          void handlePatchTrainer(
                            { ribbons: [...ribbons, name] },
                            `Assegnato fiocco "${name}".`,
                          );
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                        style={{
                          borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                          backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 14%, transparent)',
                          color: 'var(--pr-accent-crimson)',
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Aggiungi</span>
                      </button>
                    </div>
                  </div>

                  {/* Uova */}
                  <div className="space-y-1.5 border-t border-[var(--pr-border)] pt-2.5">
                    <div className="flex items-center gap-1 text-xs font-bold text-[var(--pr-text)]">
                      <Egg
                        className="h-3.5 w-3.5"
                        style={{ color: 'var(--pr-accent-emerald)' }}
                        aria-hidden="true"
                      />
                      <span>Uova in Incubazione ({eggs.length})</span>
                    </div>
                    {eggs.length === 0 ? (
                      <p className="text-[11px] text-[var(--pr-text-subtle)]">
                        Nessun uovo in incubazione.
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {eggs.map((egg) => (
                          <li
                            key={egg.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-[var(--pr-text)]">
                                {egg.label}
                              </span>{' '}
                              {egg.speciesId && data.speciesMap[egg.speciesId] && (
                                <span className="text-[var(--pr-text-muted)]">
                                  ({data.speciesMap[egg.speciesId].name})
                                </span>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span
                                className="font-mono-num font-semibold"
                                style={{ color: 'var(--pr-accent-emerald)' }}
                              >
                                {egg.daysRemaining}/{egg.totalDays}g
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={`Rimuovi uovo ${egg.label}`}
                                onClick={() =>
                                  void handlePatchTrainer(
                                    {
                                      eggs: eggs.filter((e) => e.id !== egg.id),
                                    },
                                    `Uovo "${egg.label}" rimosso.`,
                                  )
                                }
                                className="rounded border p-1 transition-opacity hover:opacity-80 disabled:opacity-40"
                                style={{
                                  borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 40%, transparent)',
                                  color: 'var(--pr-accent-crimson)',
                                }}
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>

              {/* Zaino del Giocatore */}
              <section className="pr-card-editorial">
                <div className="space-y-3 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3
                      className="font-display flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider"
                      style={{ color: 'var(--pr-accent-emerald)' }}
                    >
                      <Backpack className="h-4 w-4" aria-hidden="true" />
                      <span>
                        Zaino di {player.trainerName} ({ownedInventoryEntries.length}{' '}
                        tipi di oggetti)
                      </span>
                    </h3>
                  </div>

                  {/* Aggiungi oggetto rapido */}
                  <div className="pr-panel-inset flex flex-wrap items-center gap-2 p-2.5">
                    <select
                      aria-label="Oggetto da aggiungere allo zaino"
                      value={addItemId}
                      onChange={(e) => setAddItemId(e.target.value)}
                      className="pr-input min-w-0 flex-1 py-1.5 text-xs"
                    >
                      {sortedItems.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.nameIt}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      aria-label="Quantità oggetto da aggiungere"
                      value={addItemQty}
                      onChange={(e) =>
                        setAddItemQty(
                          Math.max(1, Math.min(99, Number(e.target.value) || 1)),
                        )
                      }
                      className="pr-input font-mono-num w-16 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy || !addItemId}
                      onClick={() => {
                        const nextQty =
                          (playerInventory[addItemId] ?? 0) + addItemQty;
                        const nextInv = {
                          ...playerInventory,
                          [addItemId]: nextQty,
                        };
                        const itemName =
                          data.itemsMap[addItemId]?.nameIt ?? addItemId;
                        void handlePatchTrainer(
                          { inventory: nextInv },
                          `Aggiunto +${addItemQty}× ${itemName} allo zaino di ${player.trainerName}.`,
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                      style={{
                        borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 48%, transparent)',
                        backgroundColor: 'color-mix(in oklab, var(--pr-accent-emerald) 16%, transparent)',
                        color: 'var(--pr-accent-emerald)',
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Aggiungi</span>
                    </button>
                  </div>

                  {/* Elenco oggetti posseduti */}
                  {ownedInventoryEntries.length === 0 ? (
                    <p className="text-xs text-[var(--pr-text-subtle)]">
                      Lo zaino del giocatore è vuoto.
                    </p>
                  ) : (
                    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {ownedInventoryEntries.map(([itemId, qty]) => {
                        const itemName =
                          data.itemsMap[itemId]?.nameIt ?? itemId;
                        return (
                          <li
                            key={itemId}
                            className="pr-panel-inset flex items-center justify-between gap-2 px-2.5 py-2 text-xs"
                          >
                            <span className="truncate font-semibold text-[var(--pr-text)]">
                              {itemName}
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={`Rimuovi 1 ${itemName}`}
                                onClick={() => {
                                  const nextInv = { ...playerInventory };
                                  if (qty <= 1) {
                                    delete nextInv[itemId];
                                  } else {
                                    nextInv[itemId] = qty - 1;
                                  }
                                  void handlePatchTrainer(
                                    { inventory: nextInv },
                                    `−1× ${itemName} nello zaino di ${player.trainerName}.`,
                                  );
                                }}
                                className="rounded border px-1.5 py-0.5 text-[11px] font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                                style={{
                                  borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                                  backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                                  color: 'var(--pr-accent-crimson)',
                                }}
                              >
                                −1
                              </button>
                              <span className="font-mono-num min-w-[2rem] text-center font-bold text-[var(--pr-text)]">
                                ×{qty}
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={`Aggiungi 1 ${itemName}`}
                                onClick={() => {
                                  const nextInv = {
                                    ...playerInventory,
                                    [itemId]: qty + 1,
                                  };
                                  void handlePatchTrainer(
                                    { inventory: nextInv },
                                    `+1× ${itemName} nello zaino di ${player.trainerName}.`,
                                  );
                                }}
                                className="rounded border px-1.5 py-0.5 text-[11px] font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                                style={{
                                  borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 45%, transparent)',
                                  backgroundColor: 'color-mix(in oklab, var(--pr-accent-emerald) 12%, transparent)',
                                  color: 'var(--pr-accent-emerald)',
                                }}
                              >
                                +1
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={`Elimina tutti ${itemName}`}
                                onClick={() => {
                                  const nextInv = { ...playerInventory };
                                  delete nextInv[itemId];
                                  void handlePatchTrainer(
                                    { inventory: nextInv },
                                    `Rimosso ${itemName} dallo zaino di ${player.trainerName}.`,
                                  );
                                }}
                                className="rounded border p-1 transition-opacity hover:opacity-80 disabled:opacity-40"
                                style={{
                                  borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 40%, transparent)',
                                  color: 'var(--pr-accent-crimson)',
                                }}
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
