import {
  type KeyboardEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeftRight,
  Backpack,
  ChevronDown,
  Coins,
  Egg,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserRound,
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
  ARENA_DEPLOYED_GUARD_ERROR,
  DEFAULT_ROOM_PLAYER_MONEY,
  MAX_ROOM_PLAYER_MONEY,
  isPokemonDeployedInArena,
  type MasterPlayerPokemonLocation,
  type MasterPlayerPokemonPatch,
  type MasterPlayerTrainerPatch,
  type RoomPlayerEntry,
} from '../services/roomHelpers';
import { useRoomStore } from '../store/useRoomStore';
import { getPendingInspectorPokemonKey } from './master/useMasterTabController';
import {
  MAX_ROOM_IMAGES_BYTES,
  compressAvatarImageFile,
  estimateDataUrlBytes,
  estimateRoomImagesBytes,
  formatRoomImageBudgetError,
} from '../utils/mapImage';
import type {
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
  initialPokemonKey?: string | null;
  data: GameData;
  defenseMode: DefenseRuleMode;
}

function resolveInitialExpandedPokemonKey(
  open: boolean,
  player: RoomPlayerEntry | null,
  initialTab: MasterInspectorTab,
  effectiveInitialPokemonKey: string | null,
): string | null {
  if (!open || !player) return null;
  if (effectiveInitialPokemonKey) return effectiveInitialPokemonKey;
  if (initialTab === 'team') {
    const firstTeamPokemon = (player.team ?? [])[0];
    if (firstTeamPokemon) {
      return `team:${firstTeamPokemon.instanceId}`;
    }
  }
  return null;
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

const DEFAULT_POKEMON_ATTRIBUTES: PokemonInstance['attributes'] = {
  strength: 1,
  dexterity: 1,
  vitality: 1,
  special: 1,
  insight: 1,
};

function clampItemQuantity(raw: number): number {
  if (!Number.isFinite(raw)) return 1;
  return Math.min(99, Math.max(1, Math.trunc(raw)));
}

export function MasterPlayerInspectorDialog({
  open,
  onClose,
  player,
  initialTab = 'team',
  initialPokemonKey,
  data,
  defenseMode,
}: MasterPlayerInspectorDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const busyRef = useRef(false);
  const autoClosedMissingPlayerRef = useRef(false);
  const teamTabRef = useRef<HTMLButtonElement>(null);
  const trainerTabRef = useRef<HTMLButtonElement>(null);

  const titleId = useId();
  const controlPrefixId = useId();
  const teamTabId = `${controlPrefixId}-tab-team`;
  const trainerTabId = `${controlPrefixId}-tab-trainer`;
  const teamPanelId = `${controlPrefixId}-panel-team`;
  const trainerPanelId = `${controlPrefixId}-panel-trainer`;
  const rankSelectId = `${controlPrefixId}-trainer-rank`;

  const roomCode = useRoomStore((s) => s.roomCode);
  const roomStatus = useRoomStore((s) => s.status);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomArena = useRoomStore((s) => s.roomDoc?.arena);
  const isRoomLive = Boolean(
    roomCode &&
      hasRoomDoc &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const masterUpdateRoomPlayerPokemon = useRoomStore(
    (s) => s.masterUpdateRoomPlayerPokemon,
  );
  const masterMoveRoomPlayerPokemon = useRoomStore(
    (s) => s.masterMoveRoomPlayerPokemon,
  );
  const masterUpdateRoomPlayerTrainer = useRoomStore(
    (s) => s.masterUpdateRoomPlayerTrainer,
  );

  const effectiveInitialPokemonKey =
    initialPokemonKey ??
    (player ? getPendingInspectorPokemonKey(player.playerId) : null);

  const [activeTab, setActiveTab] = useState<MasterInspectorTab>(initialTab);
  const [expandedPokemonKey, setExpandedPokemonKey] = useState<string | null>(
    () =>
      resolveInitialExpandedPokemonKey(
        open,
        player,
        initialTab,
        effectiveInitialPokemonKey,
      ),
  );
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Trainer sheet drafts (moneyDraft tracks dirty user edits without useEffect setState)
  const [moneyDraft, setMoneyDraft] = useState<{
    playerId: string;
    value: string;
  } | null>(null);
  const [newBadgeName, setNewBadgeName] = useState('');
  const [newRibbonName, setNewRibbonName] = useState('');
  const [addItemId, setAddItemId] = useState<string>(
    () => data.items[0]?.id ?? 'potion',
  );
  const [addItemQty, setAddItemQty] = useState<number>(1);

  const [lastSyncKey, setLastSyncKey] = useState<string>('');
  const syncKey =
    open && player
      ? `${roomCode ?? ''}:${player.playerId}:${initialTab}:${effectiveInitialPokemonKey ?? ''}`
      : '';

  if (open && player && syncKey !== lastSyncKey) {
    setLastSyncKey(syncKey);
    setActiveTab(initialTab);
    setExpandedPokemonKey(
      resolveInitialExpandedPokemonKey(
        open,
        player,
        initialTab,
        effectiveInitialPokemonKey,
      ),
    );
    setNoteDrafts({});
    setFeedback(null);
    setMoneyDraft(null);
    setNewBadgeName('');
    setNewRibbonName('');
    setAddItemQty(1);
  } else if ((!open || !player) && lastSyncKey !== '') {
    setLastSyncKey('');
    setExpandedPokemonKey(null);
    setNoteDrafts({});
    setFeedback(null);
    setMoneyDraft(null);
    setNewBadgeName('');
    setNewRibbonName('');
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && player) {
      autoClosedMissingPlayerRef.current = false;
      if (dialog && !dialog.open) {
        dialog.showModal();
      }
      return;
    }

    if (dialog?.open) {
      dialog.close();
    }

    if (open && !player) {
      if (!autoClosedMissingPlayerRef.current) {
        autoClosedMissingPlayerRef.current = true;
        onClose();
      }
    } else {
      autoClosedMissingPlayerRef.current = false;
    }
  }, [open, player, onClose]);

  const sortedItems = useMemo(
    () =>
      [...data.items].sort((a, b) =>
        a.nameIt.localeCompare(b.nameIt, 'it'),
      ),
    [data.items],
  );

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const nextTab: MasterInspectorTab =
        activeTab === 'team' ? 'trainer' : 'team';
      setActiveTab(nextTab);
      if (nextTab === 'team') {
        teamTabRef.current?.focus();
      } else {
        trainerTabRef.current?.focus();
      }
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      setActiveTab('team');
      teamTabRef.current?.focus();
      return;
    }
    if (e.key === 'End') {
      e.preventDefault();
      setActiveTab('trainer');
      trainerTabRef.current?.focus();
    }
  };

  if (!player) {
    return (
      <dialog
        ref={dialogRef}
        aria-label="Ispezione giocatore"
        onCancel={(e) => {
          e.preventDefault();
          onClose();
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            onClose();
          }
        }}
        className="hidden"
      />
    );
  }

  const team = Array.isArray(player.team) ? player.team : [];
  const pcBox = Array.isArray(player.pcBox) ? player.pcBox : [];
  const playerMoney =
    typeof player.money === 'number' && Number.isFinite(player.money)
      ? Math.min(MAX_ROOM_PLAYER_MONEY, Math.max(0, Math.trunc(player.money)))
      : DEFAULT_ROOM_PLAYER_MONEY;
  const displayedMoneyInput =
    moneyDraft && moneyDraft.playerId === player.playerId
      ? moneyDraft.value
      : String(playerMoney);
  const playerMegaCharges =
    typeof player.megaCharges === 'number' && Number.isFinite(player.megaCharges)
      ? Math.min(MAX_MEGA_CHARGES, Math.max(0, Math.trunc(player.megaCharges)))
      : MAX_MEGA_CHARGES;
  const playerInventory: Record<string, number> =
    player.inventory && typeof player.inventory === 'object'
      ? player.inventory
      : {};
  const ownedInventoryEntries = Object.entries(playerInventory)
    .filter(([, qty]) => typeof qty === 'number' && Number.isFinite(qty) && qty > 0)
    .sort(([aId], [bId]) => {
      const aName = data.itemsMap[aId]?.nameIt ?? aId;
      const bName = data.itemsMap[bId]?.nameIt ?? bId;
      return aName.localeCompare(bName, 'it');
    });
  const badgeList: TrainerBadge[] = Array.isArray(player.badgeList)
    ? player.badgeList
    : [];
  const badgeCount = Math.max(
    typeof player.badges === 'number' && Number.isFinite(player.badges)
      ? Math.max(0, Math.trunc(player.badges))
      : 0,
    badgeList.length,
  );
  const ribbons = Array.isArray(player.ribbons) ? player.ribbons : [];
  const eggs = Array.isArray(player.eggs) ? player.eggs : [];
  const seenList = player.pokedex?.seenSpeciesIds;
  const caughtList = player.pokedex?.caughtSpeciesIds;
  const seenCount = Array.isArray(seenList) ? seenList.length : 0;
  const caughtCount = Array.isArray(caughtList) ? caughtList.length : 0;
  const safeTrainerRank: RankId =
    typeof player.trainerRank === 'string' && player.trainerRank in RANK_CONFIGS
      ? player.trainerRank
      : 'starter';

  const handlePatchPokemon = async (
    pkmn: PokemonInstance,
    location: MasterPlayerPokemonLocation,
    patch: MasterPlayerPokemonPatch,
    successMsg: string,
  ): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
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
        return true;
      }
      setFeedback({
        kind: 'err',
        text: res.reason ?? 'Impossibile aggiornare il Pokémon.',
      });
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleMovePokemon = async (
    pkmn: PokemonInstance,
    direction: 'to_pc' | 'to_team',
  ): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await masterMoveRoomPlayerPokemon(
        player.playerId,
        pkmn.instanceId,
        direction,
        { blockIfDeployedInArena: true },
      );
      if (res.ok) {
        setFeedback({
          kind: 'ok',
          text:
            direction === 'to_pc'
              ? `${pkmn.nickname} spostato nel Box PC.`
              : `${pkmn.nickname} spostato in Squadra.`,
        });
        return true;
      }
      setFeedback({
        kind: 'err',
        text: res.reason ?? 'Impossibile spostare il Pokémon.',
      });
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handlePatchTrainer = async (
    trainerPatch: MasterPlayerTrainerPatch,
    successMsg: string,
  ): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await masterUpdateRoomPlayerTrainer(
        player.playerId,
        trainerPatch,
      );
      if (res.ok) {
        setFeedback({ kind: 'ok', text: successMsg });
        return true;
      }
      setFeedback({
        kind: 'err',
        text: res.reason ?? 'Impossibile aggiornare la scheda Allenatore.',
      });
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const toggleStatus = (
    pkmn: PokemonInstance,
    location: MasterPlayerPokemonLocation,
    statusId: StatusAilmentId,
  ) => {
    const pkmnStatuses = Array.isArray(pkmn.statuses) ? pkmn.statuses : [];
    const exists = pkmnStatuses.some((s) => s.id === statusId);
    void handlePatchPokemon(
      pkmn,
      location,
      { atomicOps: { toggleStatusId: statusId } },
      exists
        ? `Rimosso stato ${STATUS_LABELS_IT[statusId] ?? statusId} da ${pkmn.nickname}.`
        : `Applicato stato ${STATUS_LABELS_IT[statusId] ?? statusId} a ${pkmn.nickname}.`,
    );
  };

  const renderPokemonCard = (
    pkmn: PokemonInstance,
    location: MasterPlayerPokemonLocation,
  ) => {
    const key = `${location}:${pkmn.instanceId}`;
    const isExpanded = expandedPokemonKey === key;
    const sp = data.speciesMap[pkmn.speciesId];
    const pkmnAttributes = pkmn.attributes ?? DEFAULT_POKEMON_ATTRIBUTES;
    const pkmnStatuses = Array.isArray(pkmn.statuses) ? pkmn.statuses : [];
    const pkmnKnownMoveIds = Array.isArray(pkmn.knownMoveIds)
      ? pkmn.knownMoveIds
      : [];
    const pkmnCurrentHp =
      typeof pkmn.currentHp === 'number' && Number.isFinite(pkmn.currentHp)
        ? Math.max(0, Math.trunc(pkmn.currentHp))
        : 0;
    const pkmnCurrentWill =
      typeof pkmn.currentWill === 'number' && Number.isFinite(pkmn.currentWill)
        ? Math.max(0, Math.trunc(pkmn.currentWill))
        : 0;
    const pkmnTrainingPoints =
      typeof pkmn.trainingPoints === 'number' &&
      Number.isFinite(pkmn.trainingPoints)
        ? Math.max(0, Math.trunc(pkmn.trainingPoints))
        : 0;
    const spTypes = sp && Array.isArray(sp.types) ? sp.types : [];

    const stats = sp
      ? calculateDerivedStats(
          { ...pkmn, attributes: pkmnAttributes },
          sp,
          defenseMode,
        )
      : null;
    const maxHp = stats?.maxHp ?? Math.max(1, pkmnCurrentHp);
    const maxWill = stats?.maxWill ?? Math.max(1, pkmnCurrentWill);
    const abilityName =
      data.abilitiesMap[pkmn.abilityId]?.nameIt ?? pkmn.abilityId ?? '—';
    const heldItemName = pkmn.heldItem
      ? (data.itemsMap[pkmn.heldItem]?.nameIt ?? pkmn.heldItem)
      : null;
    const hasLegacyHeldItem = Boolean(
      pkmn.heldItem && !sortedItems.some((it) => it.id === pkmn.heldItem),
    );
    const noteValue =
      noteDrafts[key] !== undefined ? noteDrafts[key] : (pkmn.notes ?? '');

    const deployedInArena =
      location === 'team' &&
      isPokemonDeployedInArena(roomArena, player.playerId, pkmn.instanceId);
    const canMoveToPc =
      location === 'team' && team.length > 1 && !deployedInArena;
    const moveToPcTitle = deployedInArena
      ? ARENA_DEPLOYED_GUARD_ERROR
      : team.length <= 1
        ? 'Serve almeno 1 Pokémon in Squadra'
        : 'Sposta nel Box PC';
    const canMoveToTeam = location === 'pcBox' && team.length < 6;
    const heldSelectId = `${controlPrefixId}-held-${key}`;
    const notesInputId = `${controlPrefixId}-notes-${key}`;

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
            className="pr-target-min flex min-w-0 flex-1 items-center gap-2.5 text-left"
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
                {spTypes.map((t) => (
                  <TypeBadge key={t} type={t} typeChart={data.typeChart} />
                ))}
                {deployedInArena && (
                  <span
                    className="rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                    style={{
                      borderColor:
                        'color-mix(in oklab, var(--pr-accent-gold) 50%, transparent)',
                      backgroundColor:
                        'color-mix(in oklab, var(--pr-accent-gold) 16%, transparent)',
                      color: 'var(--pr-accent-gold)',
                    }}
                  >
                    In Arena
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--pr-text-muted)]">
                <span
                  className="font-mono-num inline-flex items-center gap-1 font-semibold"
                  style={{ color: 'var(--pr-accent-emerald)' }}
                >
                  <HpHeartIcon size={11} />
                  PS {pkmnCurrentHp}/{maxHp}
                </span>
                <span className="text-[var(--pr-border-strong)]">•</span>
                <span
                  className="font-mono-num inline-flex items-center gap-1 font-semibold"
                  style={{ color: 'var(--pr-accent-sky)' }}
                >
                  <WillShieldIcon size={11} />
                  PV {pkmnCurrentWill}/{maxWill}
                </span>
                <span className="text-[var(--pr-border-strong)]">•</span>
                <span
                  className="font-mono-num font-semibold"
                  style={{ color: 'var(--pr-accent-gold)' }}
                >
                  PA {pkmnTrainingPoints}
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
              {pkmnStatuses.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {pkmnStatuses.map((st, idx) => (
                    <span
                      key={`${st.id}-${idx}`}
                      className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                      style={{
                        borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                        backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                        color: 'var(--pr-accent-crimson-text)',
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
                title={moveToPcTitle}
                aria-label={
                  deployedInArena
                    ? `${pkmn.nickname} è schierato in Arena: ritiralo prima di spostarlo nel Box PC`
                    : `Sposta ${pkmn.nickname} nel Box PC`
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
                aria-label={`Sposta ${pkmn.nickname} in Squadra`}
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
                      ['FOR', pkmnAttributes.strength ?? 1],
                      ['DES', pkmnAttributes.dexterity ?? 1],
                      ['VIT', pkmnAttributes.vitality ?? 1],
                      ['SPE', pkmnAttributes.special ?? 1],
                      ['PER', pkmnAttributes.insight ?? 1],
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
                  Mosse Conosciute ({pkmnKnownMoveIds.length})
                </p>
                {pkmnKnownMoveIds.length === 0 ? (
                  <p className="text-[11px] text-[var(--pr-text-subtle)]">
                    Nessuna mossa.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {pkmnKnownMoveIds.map((mid, idx) => (
                      <span
                        key={`${mid}-${idx}`}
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
                  PS {pkmnCurrentHp}/{maxHp}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy || pkmnCurrentHp <= 0}
                    aria-label={`Riduci 1 PS a ${pkmn.nickname}`}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { atomicOps: { hpDelta: -1, maxHp } },
                        `${pkmn.nickname}: −1 PS.`,
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                      backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                      color: 'var(--pr-accent-crimson-text)',
                    }}
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    disabled={busy || pkmnCurrentHp >= maxHp}
                    aria-label={`Aumenta 1 PS a ${pkmn.nickname}`}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { atomicOps: { hpDelta: 1, maxHp } },
                        `${pkmn.nickname}: +1 PS.`,
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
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
                    disabled={busy || pkmnCurrentHp === maxHp}
                    aria-label={`Ripristina PS al massimo per ${pkmn.nickname}`}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { currentHp: maxHp },
                        `${pkmn.nickname}: PS ripristinati al massimo (${maxHp}).`,
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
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
                  PV {pkmnCurrentWill}/{maxWill}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy || pkmnCurrentWill <= 0}
                    aria-label={`Riduci 1 PV a ${pkmn.nickname}`}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { atomicOps: { willDelta: -1, maxWill } },
                        `${pkmn.nickname}: −1 PV.`,
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                      backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                      color: 'var(--pr-accent-crimson-text)',
                    }}
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    disabled={busy || pkmnCurrentWill >= maxWill}
                    aria-label={`Aumenta 1 PV a ${pkmn.nickname}`}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { atomicOps: { willDelta: 1, maxWill } },
                        `${pkmn.nickname}: +1 PV.`,
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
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
                    disabled={busy || pkmnCurrentWill === maxWill}
                    aria-label={`Ripristina PV al massimo per ${pkmn.nickname}`}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { currentWill: maxWill },
                        `${pkmn.nickname}: PV ripristinati al massimo (${maxWill}).`,
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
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
                  PA {pkmnTrainingPoints}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Aggiungi 1 PA a ${pkmn.nickname}`}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { atomicOps: { tpDelta: 1 } },
                        `${pkmn.nickname}: +1 PA.`,
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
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
                    aria-label={`Aggiungi 5 PA a ${pkmn.nickname}`}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { atomicOps: { tpDelta: 5 } },
                        `${pkmn.nickname}: +5 PA.`,
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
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
                {pkmnStatuses.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { atomicOps: { clearStatuses: true } },
                        `Rimossi tutti gli stati alterati da ${pkmn.nickname}.`,
                      )
                    }
                    className="pr-btn-compact px-1 text-[11px] font-semibold hover:underline disabled:opacity-40"
                    style={{ color: 'var(--pr-accent-emerald)' }}
                  >
                    Cura tutti
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {INSPECTOR_STATUS_IDS.map((stId) => {
                  const active = pkmnStatuses.some((s) => s.id === stId);
                  return (
                    <button
                      key={stId}
                      type="button"
                      disabled={busy}
                      aria-pressed={active}
                      onClick={() => toggleStatus(pkmn, location, stId)}
                      className="pr-target-min inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40"
                      style={
                        active
                          ? {
                              borderColor: 'var(--pr-accent-crimson)',
                              backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 18%, transparent)',
                              color: 'var(--pr-accent-crimson-text)',
                            }
                          : {
                              borderColor: 'var(--pr-border-strong)',
                              backgroundColor: 'var(--pr-surface-alt)',
                              color: 'var(--pr-text-muted)',
                            }
                      }
                    >
                      <StatusIcon status={stId} size={12} />
                      <span>{STATUS_LABELS_IT[stId] ?? stId}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Strumento Tenuto & Note Rapide */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <label
                  htmlFor={heldSelectId}
                  className="block text-[11px] font-bold uppercase tracking-wide text-[var(--pr-text-muted)]"
                >
                  Strumento Tenuto
                </label>
                <select
                  id={heldSelectId}
                  disabled={busy}
                  value={pkmn.heldItem ?? ''}
                  onChange={(e) => {
                    const nextItem = e.target.value;
                    const patch: MasterPlayerPokemonPatch = nextItem
                      ? { heldItem: nextItem }
                      : { atomicOps: { clearHeldItem: true } };
                    void handlePatchPokemon(
                      pkmn,
                      location,
                      patch,
                      nextItem
                        ? `Assegnato ${data.itemsMap[nextItem]?.nameIt ?? nextItem} a ${pkmn.nickname}.`
                        : `Rimosso strumento tenuto da ${pkmn.nickname}.`,
                    );
                  }}
                  className="pr-input py-1.5 text-xs"
                >
                  <option value="">— Nessuno —</option>
                  {hasLegacyHeldItem && pkmn.heldItem && (
                    <option value={pkmn.heldItem}>
                      {`${data.itemsMap[pkmn.heldItem]?.nameIt ?? pkmn.heldItem} (legacy)`}
                    </option>
                  )}
                  {sortedItems.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.nameIt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <label
                  htmlFor={notesInputId}
                  className="block text-[11px] font-bold uppercase tracking-wide text-[var(--pr-text-muted)]"
                >
                  Note Rapide Master
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id={notesInputId}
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
                    onClick={() => {
                      const trimmed = noteValue.trim();
                      const patch: MasterPlayerPokemonPatch = trimmed
                        ? { notes: trimmed }
                        : { atomicOps: { clearNotes: true } };
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        patch,
                        `Note salvate per ${pkmn.nickname}.`,
                      ).then((ok) => {
                        if (ok) {
                          setNoteDrafts((prev) => {
                            if (!(key in prev)) return prev;
                            const next = { ...prev };
                            delete next[key];
                            return next;
                          });
                        }
                      });
                    }}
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
      className="pr-dialog m-auto max-h-[90dvh] w-[min(96vw,56rem)] max-w-[min(96vw,56rem)] overflow-hidden p-0"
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
            <RankBadge rank={safeTrainerRank} />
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
        <div
          role="tablist"
          aria-label="Sezioni ispezione giocatore"
          className="flex flex-wrap items-center gap-2 border-b border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-4 py-2.5"
        >
          <button
            ref={teamTabRef}
            id={teamTabId}
            type="button"
            role="tab"
            aria-selected={activeTab === 'team'}
            aria-controls={teamPanelId}
            tabIndex={activeTab === 'team' ? 0 : -1}
            onClick={() => setActiveTab('team')}
            onKeyDown={handleTabKeyDown}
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
              Squadra &amp; Box PC ({team.length}/6 • {pcBox.length} Box)
            </span>
          </button>
          <button
            ref={trainerTabRef}
            id={trainerTabId}
            type="button"
            role="tab"
            aria-selected={activeTab === 'trainer'}
            aria-controls={trainerPanelId}
            tabIndex={activeTab === 'trainer' ? 0 : -1}
            onClick={() => setActiveTab('trainer')}
            onKeyDown={handleTabKeyDown}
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
                    color: 'var(--pr-accent-crimson-text)',
                  }
            }
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              aria-label="Chiudi avviso"
              onClick={() => setFeedback(null)}
              className="pr-btn-compact rounded p-0.5 transition-opacity hover:opacity-75"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Body */}
        <div
          id={activeTab === 'team' ? teamPanelId : trainerPanelId}
          role="tabpanel"
          aria-labelledby={activeTab === 'team' ? teamTabId : trainerTabId}
          className="flex-1 space-y-5 overflow-y-auto p-4"
        >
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
                    Squadra Attiva ({team.length}/6)
                  </span>
                  <span className="font-sans text-[11px] font-normal normal-case text-[var(--pr-text-muted)]">
                    Clicca su un Pokémon per aprire i controlli rapidi Master
                  </span>
                </h3>
                {team.length === 0 ? (
                  <p className="pr-panel-inset p-4 text-xs text-[var(--pr-text-muted)]">
                    Nessun Pokémon in squadra.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {team.map((pkmn) => renderPokemonCard(pkmn, 'team'))}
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
              {/* Foto Profilo / Token Personaggio (gestita dal Master) */}
              <div className="pr-panel-inset flex flex-wrap items-center gap-3 p-3">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#267D73] bg-[var(--pr-surface)]">
                  {player.trainerSheet?.avatarUrl ? (
                    <img
                      src={player.trainerSheet.avatarUrl}
                      alt={player.trainerName}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <UserRound
                      className="h-7 w-7 text-[var(--pr-text-muted)]"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-bold text-[var(--pr-text)]">
                    Foto Profilo / Token Personaggio ({player.trainerName})
                  </p>
                  <p className="text-[11px] text-[var(--pr-text-muted)]">
                    Aggiornando la foto qui si aggiornano automaticamente la scheda del giocatore e tutti i suoi token collegati sulla Mappa.
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setAvatarBusy(true);
                        try {
                          const res = await compressAvatarImageFile(file);
                          const currentRoomDoc = isRoomLive
                            ? useRoomStore.getState().roomDoc
                            : null;
                          if (currentRoomDoc) {
                            const usedBytes = estimateRoomImagesBytes(currentRoomDoc);
                            const prevAvatarBytes = estimateDataUrlBytes(
                              player.trainerSheet?.avatarUrl ?? '',
                            );
                            const projectedBytes =
                              Math.max(0, usedBytes - prevAvatarBytes) +
                              res.byteSize;
                            if (projectedBytes > MAX_ROOM_IMAGES_BYTES) {
                              setFeedback({
                                kind: 'err',
                                text: formatRoomImageBudgetError(projectedBytes),
                              });
                              return;
                            }
                          }
                          await handlePatchTrainer(
                            { trainerSheetPatch: { avatarUrl: res.dataUrl } },
                            `Foto profilo/token di ${player.trainerName} aggiornata (${Math.round(res.byteSize / 1024)} KB).`,
                          );
                        } catch (err) {
                          setFeedback({
                            kind: 'err',
                            text:
                              err instanceof Error
                                ? err.message
                                : 'Impossibile caricare la foto.',
                          });
                        } finally {
                          setAvatarBusy(false);
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={busy || avatarBusy}
                      onClick={() => avatarInputRef.current?.click()}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#267D73] px-2.5 text-[11px] font-bold text-white hover:opacity-95 disabled:opacity-50"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {avatarBusy ? 'Compressione...' : 'Carica Foto (Master)'}
                      </span>
                    </button>
                    {player.trainerSheet?.avatarUrl && (
                      <button
                        type="button"
                        disabled={busy || avatarBusy}
                        onClick={() =>
                          void handlePatchTrainer(
                            { trainerSheetPatch: { clearAvatarUrl: true } },
                            `Foto profilo/token di ${player.trainerName} rimossa.`,
                          )
                        }
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/10 px-2 text-[11px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/20 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Rimuovi</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Riga 1: Rango, Pokédollari, Cariche Pietrachiave */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {/* Rango Allenatore */}
                <div className="pr-panel-inset space-y-2 p-3">
                  <label
                    htmlFor={rankSelectId}
                    className="block text-xs font-bold text-[var(--pr-text)]"
                  >
                    Rango Allenatore
                  </label>
                  <select
                    id={rankSelectId}
                    disabled={busy}
                    value={safeTrainerRank}
                    onChange={(e) => {
                      const nextRank = e.target.value as RankId;
                      const nextLabel = (
                        RANK_CONFIGS[nextRank] ?? RANK_CONFIGS.starter
                      ).nameIt;
                      void handlePatchTrainer(
                        { trainerRank: nextRank },
                        `Rango di ${player.trainerName} aggiornato a ${nextLabel}.`,
                      );
                    }}
                    className="pr-input py-2 text-xs"
                  >
                    {RANK_ORDER.map((r) => (
                      <option key={r} value={r}>
                        {(RANK_CONFIGS[r] ?? RANK_CONFIGS.starter).nameIt}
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
                      max={MAX_ROOM_PLAYER_MONEY}
                      step={1}
                      aria-label="Imposta Pokédollari"
                      value={displayedMoneyInput}
                      onChange={(e) =>
                        setMoneyDraft({
                          playerId: player.playerId,
                          value: e.target.value,
                        })
                      }
                      className="pr-input font-mono-num min-w-0 flex-1 py-1 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const rawText = displayedMoneyInput.trim();
                        const parsed = rawText === '' ? Number.NaN : Number(rawText);
                        if (!Number.isFinite(parsed)) {
                          setFeedback({
                            kind: 'err',
                            text: 'Inserisci un importo valido di Pokédollari.',
                          });
                          return;
                        }
                        const val = Math.min(
                          MAX_ROOM_PLAYER_MONEY,
                          Math.max(0, Math.trunc(parsed)),
                        );
                        void handlePatchTrainer(
                          { money: val },
                          `Pokédollari di ${player.trainerName} impostati a ₽${val.toLocaleString('it-IT')}.`,
                        ).then((ok) => {
                          if (ok) {
                            setMoneyDraft(null);
                          }
                        });
                      }}
                      className="pr-btn-compact rounded-lg border px-2.5 py-1 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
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
                        aria-label={`${delta > 0 ? `Aggiungi ${delta}` : `Sottrai ${Math.abs(delta)}`} Pokédollari`}
                        onClick={() => {
                          const preview = Math.min(
                            MAX_ROOM_PLAYER_MONEY,
                            Math.max(0, playerMoney + delta),
                          );
                          void handlePatchTrainer(
                            { moneyDelta: delta },
                            `Pokédollari di ${player.trainerName}: ${delta > 0 ? `+${delta}` : delta}₽ (tot. ₽${preview.toLocaleString('it-IT')}).`,
                          ).then((ok) => {
                            if (ok) {
                              setMoneyDraft(null);
                            }
                          });
                        }}
                        className="pr-btn-compact font-mono-num rounded border px-2 py-0.5 text-[11px] font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                        style={
                          delta < 0
                            ? {
                                borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                                backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                                color: 'var(--pr-accent-crimson-text)',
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
                      aria-label="Riduci 1 carica Pietrachiave"
                      onClick={() =>
                        void handlePatchTrainer(
                          { megaChargesDelta: -1 },
                          `Cariche Pietrachiave: ${Math.max(0, playerMegaCharges - 1)}/${MAX_MEGA_CHARGES}.`,
                        )
                      }
                      className="pr-btn-compact rounded border px-2.5 py-1 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                      style={{
                        borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                        backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                        color: 'var(--pr-accent-crimson-text)',
                      }}
                    >
                      −1
                    </button>
                    <button
                      type="button"
                      disabled={busy || playerMegaCharges >= MAX_MEGA_CHARGES}
                      aria-label="Aumenta 1 carica Pietrachiave"
                      onClick={() =>
                        void handlePatchTrainer(
                          { megaChargesDelta: 1 },
                          `Cariche Pietrachiave: ${Math.min(MAX_MEGA_CHARGES, playerMegaCharges + 1)}/${MAX_MEGA_CHARGES}.`,
                        )
                      }
                      className="pr-btn-compact rounded border px-2.5 py-1 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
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
                      aria-label="Ricarica Pietrachiave al massimo"
                      onClick={() =>
                        void handlePatchTrainer(
                          { megaCharges: MAX_MEGA_CHARGES },
                          `Pietrachiave ricaricata a ${MAX_MEGA_CHARGES}/${MAX_MEGA_CHARGES}.`,
                        )
                      }
                      className="pr-btn-compact rounded border px-2.5 py-1 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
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
                                void handlePatchTrainer(
                                  { removeBadgeId: b.id },
                                  `Medaglia "${b.name}" rimossa.`,
                                );
                              }}
                              className="pr-btn-compact rounded-full p-0.5 transition-opacity hover:opacity-75"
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
                        aria-label="Nome nuova medaglia"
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
                          const newBadge: TrainerBadge = {
                            id: `badge-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                            name,
                          };
                          void handlePatchTrainer(
                            { addBadge: newBadge },
                            `Assegnata medaglia "${name}".`,
                          ).then((ok) => {
                            if (ok) {
                              setNewBadgeName('');
                            }
                          });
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
                      <span style={{ color: 'var(--pr-accent-crimson-text)' }}>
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
                              color: 'var(--pr-accent-crimson-text)',
                            }}
                          >
                            <ContestRibbonIcon size={11} />
                            <span>{rib}</span>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Rimuovi fiocco ${rib}`}
                              onClick={() => {
                                void handlePatchTrainer(
                                  { removeRibbon: { name: rib, index: idx } },
                                  `Fiocco "${rib}" rimosso.`,
                                );
                              }}
                              className="pr-btn-compact rounded-full p-0.5 transition-opacity hover:opacity-75"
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
                        aria-label="Nome nuovo fiocco"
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
                          void handlePatchTrainer(
                            { addRibbon: name },
                            `Assegnato fiocco "${name}".`,
                          ).then((ok) => {
                            if (ok) {
                              setNewRibbonName('');
                            }
                          });
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                        style={{
                          borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                          backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 14%, transparent)',
                          color: 'var(--pr-accent-crimson-text)',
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
                              {(() => {
                                const eggSpecies = egg.speciesId
                                  ? data.speciesMap[egg.speciesId]
                                  : undefined;
                                return eggSpecies ? (
                                  <span className="text-[var(--pr-text-muted)]">
                                    ({eggSpecies.name})
                                  </span>
                                ) : null;
                              })()}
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
                                    { removeEggId: egg.id },
                                    `Uovo "${egg.label}" rimosso.`,
                                  )
                                }
                                className="pr-btn-compact rounded border p-1 transition-opacity hover:opacity-80 disabled:opacity-40"
                                style={{
                                  borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 40%, transparent)',
                                  color: 'var(--pr-accent-crimson-text)',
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
                      step={1}
                      aria-label="Quantità oggetto da aggiungere"
                      value={addItemQty}
                      onChange={(e) =>
                        setAddItemQty(clampItemQuantity(Number(e.target.value)))
                      }
                      className="pr-input font-mono-num w-16 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy || !addItemId}
                      onClick={() => {
                        const safeQty = clampItemQuantity(addItemQty);
                        const itemName =
                          data.itemsMap[addItemId]?.nameIt ?? addItemId;
                        void handlePatchTrainer(
                          { inventoryDeltas: { [addItemId]: safeQty } },
                          `Aggiunto +${safeQty}× ${itemName} allo zaino di ${player.trainerName}.`,
                        ).then((ok) => {
                          if (ok) {
                            setAddItemQty(1);
                          }
                        });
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
                        const safeDisplayQty = Math.max(1, Math.trunc(qty));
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
                                  void handlePatchTrainer(
                                    { inventoryDeltas: { [itemId]: -1 } },
                                    `−1× ${itemName} nello zaino di ${player.trainerName}.`,
                                  );
                                }}
                                className="pr-btn-compact rounded border px-1.5 py-0.5 text-[11px] font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                                style={{
                                  borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                                  backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                                  color: 'var(--pr-accent-crimson-text)',
                                }}
                              >
                                −1
                              </button>
                              <span className="font-mono-num min-w-[2rem] text-center font-bold text-[var(--pr-text)]">
                                ×{safeDisplayQty}
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={`Aggiungi 1 ${itemName}`}
                                onClick={() => {
                                  void handlePatchTrainer(
                                    { inventoryDeltas: { [itemId]: 1 } },
                                    `+1× ${itemName} nello zaino di ${player.trainerName}.`,
                                  );
                                }}
                                className="pr-btn-compact rounded border px-1.5 py-0.5 text-[11px] font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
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
                                  void handlePatchTrainer(
                                    { removeInventoryItemIds: [itemId] },
                                    `Rimosso ${itemName} dallo zaino di ${player.trainerName}.`,
                                  );
                                }}
                                className="pr-btn-compact rounded border p-1 transition-opacity hover:opacity-80 disabled:opacity-40"
                                style={{
                                  borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 40%, transparent)',
                                  color: 'var(--pr-accent-crimson-text)',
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
