import {
  memo,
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
  calculateDerivedStats,
} from '../engine';
import { FileUploadButton } from './ui/FileUploadButton';
import { StatusMessage } from './ui/StatusMessage';
import { TabList } from './ui/TabList';
import { TabPanel } from './ui/TabPanel';
import { useModalDialog } from './ui/useModalDialog';
import type { GameData } from '../hooks/useGameData';
import {
  compareLocalizedText,
  formatLocalizedNumber,
  getEnDataOverlay,
  getLocalizedAbilityName,
  getLocalizedItemName,
  getLocalizedMoveName,
  getLocalizedRankLabel,
  getLocalizedSpeciesName,
  getLocalizedStatusLabel,
  useI18n,
} from '../i18n';
import {
  DEFAULT_ROOM_PLAYER_MONEY,
  MAX_ROOM_PLAYER_MONEY,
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

export const MasterPlayerInspectorDialog = memo(
  function MasterPlayerInspectorDialog({
  open,
  onClose: onCloseProp,
  player,
  initialTab = 'team',
  initialPokemonKey,
  data,
  defenseMode,
}: MasterPlayerInspectorDialogProps) {
  const { lang, dataOverlayVersion, t } = useI18n();
  const enOverlay = useMemo(() => {
    void dataOverlayVersion;
    return getEnDataOverlay();
  }, [dataOverlayVersion]);
  const {
    dialogRef,
    requestClose: onClose,
    handleCancel,
    handleClose,
  } = useModalDialog({
    open: Boolean(open && player),
    onClose: onCloseProp,
  });
  const busyRef = useRef(false);
  const autoClosedMissingPlayerRef = useRef(false);

  const titleId = useId();
  const controlPrefixId = useId();
  const rankSelectId = `${controlPrefixId}-trainer-rank`;

  const roomCode = useRoomStore((s) => s.roomCode);
  const roomStatus = useRoomStore((s) => s.status);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const playerIdForArena = player?.playerId ?? null;
  const deployedArenaInstanceIdsKey = useRoomStore((s) => {
    const a = s.roomDoc?.arena;
    if (!a || !playerIdForArena) return '';
    const ids = new Set<string>();
    const prefix = `${playerIdForArena}:`;
    const addRef = (ref: string | null | undefined) => {
      if (!ref) return;
      if (ref.startsWith(prefix)) {
        const inst = ref.slice(prefix.length);
        if (inst) ids.add(inst);
      } else if (!ref.includes(':')) {
        ids.add(ref);
      }
    };
    addRef(a.attackerId);
    addRef(a.defenderId);
    const bf = a.battlefield;
    if (bf) {
      for (const ref of bf.allySideIds ?? []) addRef(ref);
      for (const ref of bf.foeSideIds ?? []) addRef(ref);
      for (const ref of bf.extraAttackerIds ?? []) addRef(ref);
      for (const ref of bf.extraDefenderIds ?? []) addRef(ref);
    }
    for (const entry of a.turnTracker?.entries ?? []) addRef(entry.refId);
    if (ids.size === 0) return '';
    return Array.from(ids).sort().join('\u0000');
  });
  const deployedArenaInstanceIds = useMemo(() => {
    const set = new Set<string>();
    if (deployedArenaInstanceIdsKey) {
      for (const id of deployedArenaInstanceIdsKey.split('\u0000')) {
        if (id) set.add(id);
      }
    }
    return set;
  }, [deployedArenaInstanceIdsKey]);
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
    if (open && player) {
      autoClosedMissingPlayerRef.current = false;
      return;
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
        compareLocalizedText(
          getLocalizedItemName(a, lang, enOverlay),
          getLocalizedItemName(b, lang, enOverlay),
          lang,
        ),
      ),
    [data.items, lang, enOverlay],
  );

  if (!player) {
    return (
      <dialog
        ref={dialogRef}
        aria-label={t('master.inspector.emptyDialogAria')}
        onCancel={handleCancel}
        onClose={handleClose}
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
      const aName = data.itemsMap[aId]
        ? getLocalizedItemName(data.itemsMap[aId], lang, enOverlay)
        : aId;
      const bName = data.itemsMap[bId]
        ? getLocalizedItemName(data.itemsMap[bId], lang, enOverlay)
        : bId;
      return compareLocalizedText(aName, bName, lang);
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
        text: res.reason ?? t('master.inspector.error.updatePokemon'),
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
              ? t('master.inspector.feedback.movedToPc', {
                  name: pkmn.nickname,
                })
              : t('master.inspector.feedback.movedToTeam', {
                  name: pkmn.nickname,
                }),
        });
        return true;
      }
      setFeedback({
        kind: 'err',
        text: res.reason ?? t('master.inspector.error.movePokemon'),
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
        text: res.reason ?? t('master.inspector.error.updateTrainer'),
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
    const statusLabel = getLocalizedStatusLabel(statusId, lang);
    void handlePatchPokemon(
      pkmn,
      location,
      { atomicOps: { toggleStatusId: statusId } },
      exists
        ? t('master.inspector.feedback.statusRemoved', {
            status: statusLabel,
            name: pkmn.nickname,
          })
        : t('master.inspector.feedback.statusApplied', {
            status: statusLabel,
            name: pkmn.nickname,
          }),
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
    const speciesName = sp
      ? getLocalizedSpeciesName(sp, lang, enOverlay)
      : '';
    const abilityName =
      (data.abilitiesMap[pkmn.abilityId]
        ? getLocalizedAbilityName(
            data.abilitiesMap[pkmn.abilityId],
            lang,
            enOverlay,
          )
        : pkmn.abilityId) || '—';
    const heldItemName = pkmn.heldItem
      ? data.itemsMap[pkmn.heldItem]
        ? getLocalizedItemName(data.itemsMap[pkmn.heldItem], lang, enOverlay)
        : pkmn.heldItem
      : null;
    const hasLegacyHeldItem = Boolean(
      pkmn.heldItem && !sortedItems.some((it) => it.id === pkmn.heldItem),
    );
    const noteValue =
      noteDrafts[key] !== undefined ? noteDrafts[key] : (pkmn.notes ?? '');

    const deployedInArena =
      location === 'team' && deployedArenaInstanceIds.has(pkmn.instanceId);
    const canMoveToPc =
      location === 'team' && team.length > 1 && !deployedInArena;
    const moveToPcTitle = deployedInArena
      ? t('master.inspector.arenaDeployedGuard')
      : team.length <= 1
        ? t('master.inspector.needAtLeastOnePokemon')
        : t('master.inspector.moveToPcTitle');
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
              name={speciesName || pkmn.nickname}
              typeChart={data.typeChart}
              size="sm"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                  {pkmn.nickname}
                </span>
                {sp && speciesName !== pkmn.nickname && (
                  <span className="text-[11px] text-[var(--pr-text-muted)]">
                    ({speciesName})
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
                      backgroundColor: 'var(--pr-chip-gold-bg)',
                      color: 'var(--pr-accent-gold-text)',
                    }}
                  >
                    {t('master.inspector.inArenaBadge')}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--pr-text-muted)]">
                <span
                  className="font-mono-num inline-flex items-center gap-1 font-semibold"
                  style={{ color: 'var(--pr-accent-emerald)' }}
                >
                  <HpHeartIcon size={11} />
                  {t('master.inspector.hpValue', {
                    current: pkmnCurrentHp,
                    max: maxHp,
                  })}
                </span>
                <span className="text-[var(--pr-border-strong)]">•</span>
                <span
                  className="font-mono-num inline-flex items-center gap-1 font-semibold"
                  style={{ color: 'var(--pr-accent-sky)' }}
                >
                  <WillShieldIcon size={11} />
                  {t('master.inspector.willValue', {
                    current: pkmnCurrentWill,
                    max: maxWill,
                  })}
                </span>
                <span className="text-[var(--pr-border-strong)]">•</span>
                <span
                  className="font-mono-num font-semibold"
                  style={{ color: 'var(--pr-accent-gold)' }}
                >
                  {t('master.inspector.tpValue', { tp: pkmnTrainingPoints })}
                </span>
                <span className="text-[var(--pr-border-strong)]">•</span>
                <span>
                  {t('master.inspector.abilityLine', { ability: abilityName })}
                </span>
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
                        backgroundColor: 'var(--pr-chip-crimson-bg)',
                        color: 'var(--pr-accent-crimson-text)',
                      }}
                    >
                      <StatusIcon status={st.id} size={11} />
                      <span>{getLocalizedStatusLabel(st.id, lang)}</span>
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
                    ? t('master.inspector.moveToPcArenaAria', {
                        name: pkmn.nickname,
                      })
                    : t('master.inspector.moveToPcAria', {
                        name: pkmn.nickname,
                      })
                }
                onClick={() => void handleMovePokemon(pkmn, 'to_pc')}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-opacity hover:opacity-85 disabled:opacity-40"
                style={{
                  borderColor: 'color-mix(in oklab, var(--pr-accent-sky) 45%, transparent)',
                  backgroundColor: 'var(--pr-chip-sky-bg)',
                  color: 'var(--pr-accent-sky-text)',
                }}
              >
                <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                <span>{t('master.inspector.moveToPcButton')}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || !canMoveToTeam}
                title={
                  canMoveToTeam
                    ? t('master.inspector.moveToTeamTitle')
                    : t('master.inspector.teamFullTitle')
                }
                aria-label={t('master.inspector.moveToTeamAria', {
                  name: pkmn.nickname,
                })}
                onClick={() => void handleMovePokemon(pkmn, 'to_team')}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-opacity hover:opacity-85 disabled:opacity-40"
                style={{
                  borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 45%, transparent)',
                  backgroundColor: 'var(--pr-chip-emerald-bg)',
                  color: 'var(--pr-accent-emerald-text)',
                }}
              >
                <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                <span>{t('master.inspector.moveToTeamButton')}</span>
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
                  {t('master.inspector.mainAttributesHeading')}
                </p>
                <div className="grid grid-cols-5 gap-1 text-center">
                  {(
                    [
                      [
                        'strength',
                        t('master.inspector.attrShort.strength'),
                        pkmnAttributes.strength ?? 1,
                      ],
                      [
                        'dexterity',
                        t('master.inspector.attrShort.dexterity'),
                        pkmnAttributes.dexterity ?? 1,
                      ],
                      [
                        'vitality',
                        t('master.inspector.attrShort.vitality'),
                        pkmnAttributes.vitality ?? 1,
                      ],
                      [
                        'special',
                        t('master.inspector.attrShort.special'),
                        pkmnAttributes.special ?? 1,
                      ],
                      [
                        'insight',
                        t('master.inspector.attrShort.insight'),
                        pkmnAttributes.insight ?? 1,
                      ],
                    ] as const
                  ).map(([attrKey, lbl, val]) => (
                    <div
                      key={attrKey}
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
                  {t('master.inspector.knownMovesHeading', {
                    count: pkmnKnownMoveIds.length,
                  })}
                </p>
                {pkmnKnownMoveIds.length === 0 ? (
                  <p className="text-[11px] text-[var(--pr-text-subtle)]">
                    {t('master.inspector.noMoves')}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {pkmnKnownMoveIds.map((mid, idx) => (
                      <span
                        key={`${mid}-${idx}`}
                        className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--pr-text)]"
                      >
                        {data.movesMap[mid]
                          ? getLocalizedMoveName(
                              data.movesMap[mid],
                              lang,
                              enOverlay,
                            )
                          : mid}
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
                  {t('master.inspector.hpValue', {
                    current: pkmnCurrentHp,
                    max: maxHp,
                  })}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy || pkmnCurrentHp <= 0}
                    aria-label={t('master.inspector.decreaseHpAria', {
                      name: pkmn.nickname,
                    })}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { atomicOps: { hpDelta: -1, maxHp } },
                        t('master.inspector.feedback.hpMinusOne', {
                          name: pkmn.nickname,
                        }),
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                      backgroundColor: 'var(--pr-chip-crimson-bg)',
                      color: 'var(--pr-accent-crimson-text)',
                    }}
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    disabled={busy || pkmnCurrentHp >= maxHp}
                    aria-label={t('master.inspector.increaseHpAria', {
                      name: pkmn.nickname,
                    })}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { atomicOps: { hpDelta: 1, maxHp } },
                        t('master.inspector.feedback.hpPlusOne', {
                          name: pkmn.nickname,
                        }),
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 45%, transparent)',
                      backgroundColor: 'var(--pr-chip-emerald-bg)',
                      color: 'var(--pr-accent-emerald-text)',
                    }}
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    disabled={busy || pkmnCurrentHp === maxHp}
                    aria-label={t('master.inspector.fullHpAria', {
                      name: pkmn.nickname,
                    })}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { currentHp: maxHp },
                        t('master.inspector.feedback.hpRestored', {
                          name: pkmn.nickname,
                          max: maxHp,
                        }),
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 55%, transparent)',
                      backgroundColor: 'var(--pr-chip-emerald-bg)',
                      color: 'var(--pr-accent-emerald-text)',
                    }}
                  >
                    {t('master.inspector.fullButton')}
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
                  {t('master.inspector.willValue', {
                    current: pkmnCurrentWill,
                    max: maxWill,
                  })}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy || pkmnCurrentWill <= 0}
                    aria-label={t('master.inspector.decreaseWillAria', {
                      name: pkmn.nickname,
                    })}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { atomicOps: { willDelta: -1, maxWill } },
                        t('master.inspector.feedback.willMinusOne', {
                          name: pkmn.nickname,
                        }),
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                      backgroundColor: 'var(--pr-chip-crimson-bg)',
                      color: 'var(--pr-accent-crimson-text)',
                    }}
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    disabled={busy || pkmnCurrentWill >= maxWill}
                    aria-label={t('master.inspector.increaseWillAria', {
                      name: pkmn.nickname,
                    })}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { atomicOps: { willDelta: 1, maxWill } },
                        t('master.inspector.feedback.willPlusOne', {
                          name: pkmn.nickname,
                        }),
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-sky) 45%, transparent)',
                      backgroundColor: 'var(--pr-chip-sky-bg)',
                      color: 'var(--pr-accent-sky-text)',
                    }}
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    disabled={busy || pkmnCurrentWill === maxWill}
                    aria-label={t('master.inspector.fullWillAria', {
                      name: pkmn.nickname,
                    })}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { currentWill: maxWill },
                        t('master.inspector.feedback.willRestored', {
                          name: pkmn.nickname,
                          max: maxWill,
                        }),
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-sky) 55%, transparent)',
                      backgroundColor: 'var(--pr-chip-sky-bg)',
                      color: 'var(--pr-accent-sky-text)',
                    }}
                  >
                    {t('master.inspector.fullButton')}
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
                  {t('master.inspector.tpValue', { tp: pkmnTrainingPoints })}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={t('master.inspector.addTp1Aria', {
                      name: pkmn.nickname,
                    })}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { atomicOps: { tpDelta: 1 } },
                        t('master.inspector.feedback.tpPlusOne', {
                          name: pkmn.nickname,
                        }),
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)',
                      backgroundColor: 'var(--pr-chip-gold-bg)',
                      color: 'var(--pr-accent-gold-text)',
                    }}
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={t('master.inspector.addTp5Aria', {
                      name: pkmn.nickname,
                    })}
                    onClick={() =>
                      void handlePatchPokemon(
                        pkmn,
                        location,
                        { atomicOps: { tpDelta: 5 } },
                        t('master.inspector.feedback.tpPlusFive', {
                          name: pkmn.nickname,
                        }),
                      )
                    }
                    className="pr-btn-compact rounded border px-2 py-0.5 font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 55%, transparent)',
                      backgroundColor: 'var(--pr-chip-gold-bg)',
                      color: 'var(--pr-accent-gold-text)',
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
                  {t('master.inspector.statusesHeading')}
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
                        t('master.inspector.feedback.statusesCleared', {
                          name: pkmn.nickname,
                        }),
                      )
                    }
                    className="pr-btn-compact px-1 text-[11px] font-semibold hover:underline disabled:opacity-40"
                    style={{ color: 'var(--pr-accent-emerald)' }}
                  >
                    {t('master.inspector.cureAllStatuses')}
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
                              backgroundColor: 'var(--pr-chip-crimson-bg)',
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
                      <span>{getLocalizedStatusLabel(stId, lang)}</span>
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
                  {t('master.inspector.heldItemLabel')}
                </label>
                <select
                  id={heldSelectId}
                  disabled={busy}
                  value={pkmn.heldItem ?? ''}
                  onChange={(e) => {
                    const nextItem = e.target.value;
                    const nextItemName =
                      nextItem && data.itemsMap[nextItem]
                        ? getLocalizedItemName(
                            data.itemsMap[nextItem],
                            lang,
                            enOverlay,
                          )
                        : nextItem;
                    const patch: MasterPlayerPokemonPatch = nextItem
                      ? { heldItem: nextItem }
                      : { atomicOps: { clearHeldItem: true } };
                    void handlePatchPokemon(
                      pkmn,
                      location,
                      patch,
                      nextItem
                        ? t('master.inspector.feedback.heldItemAssigned', {
                            item: nextItemName,
                            name: pkmn.nickname,
                          })
                        : t('master.inspector.feedback.heldItemRemoved', {
                            name: pkmn.nickname,
                          }),
                    );
                  }}
                  className="pr-input py-1.5 text-xs"
                >
                  <option value="">{t('master.inspector.heldItemNone')}</option>
                  {hasLegacyHeldItem && pkmn.heldItem && (
                    <option value={pkmn.heldItem}>
                      {t('master.inspector.heldItemLegacy', {
                        item: heldItemName ?? pkmn.heldItem,
                      })}
                    </option>
                  )}
                  {sortedItems.map((it) => (
                    <option key={it.id} value={it.id}>
                      {getLocalizedItemName(it, lang, enOverlay)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <label
                  htmlFor={notesInputId}
                  className="block text-[11px] font-bold uppercase tracking-wide text-[var(--pr-text-muted)]"
                >
                  {t('master.inspector.quickNotesLabel')}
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
                    placeholder={t('master.inspector.quickNotesPlaceholder')}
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
                        t('master.inspector.feedback.notesSaved', {
                          name: pkmn.nickname,
                        }),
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
                      backgroundColor: 'var(--pr-chip-gold-bg)',
                      color: 'var(--pr-accent-gold-text)',
                    }}
                  >
                    {t('common.save')}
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
      onCancel={handleCancel}
      onClose={handleClose}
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
                backgroundColor: 'var(--pr-chip-gold-bg)',
                color: 'var(--pr-accent-gold-text)',
              }}
            >
              <UserCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2
              id={titleId}
              className="font-display text-base font-bold text-[var(--pr-text)]"
            >
              {t('master.inspector.title', {
                trainerName: player.trainerName,
              })}
            </h2>
            <RankBadge rank={safeTrainerRank} />
            <span
              className="font-mono-num rounded border px-2 py-0.5 text-xs font-bold"
              style={{
                borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 42%, transparent)',
                backgroundColor: 'var(--pr-chip-gold-bg)',
                color: 'var(--pr-accent-gold-text)',
              }}
            >
              ₽{formatLocalizedNumber(playerMoney, undefined, lang)}
            </span>
          </div>
          <button
            type="button"
            aria-label={t('master.inspector.closeAria')}
            onClick={onClose}
            className="pr-btn-ghost h-8 w-8 shrink-0 p-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tab Bar */}
        <TabList<MasterInspectorTab>
          idPrefix={controlPrefixId}
          ariaLabel={t('master.inspector.tabsAria')}
          activeTab={activeTab}
          onSelect={setActiveTab}
          className="flex flex-wrap items-center gap-2 border-b border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-4 py-2.5"
          tabClassName="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors"
          activeTabStyle={{
            borderColor: 'var(--pr-accent-gold)',
            backgroundColor: 'var(--pr-chip-gold-bg)',
            color: 'var(--pr-accent-gold-text)',
          }}
          inactiveTabStyle={{
            borderColor: 'var(--pr-border)',
            backgroundColor: 'var(--pr-surface)',
            color: 'var(--pr-text-muted)',
          }}
          tabs={[
            {
              id: 'team',
              label: (
                <>
                  <PokeballIcon size={14} />
                  <span>
                    {t('master.inspector.tab.team', {
                      teamCount: team.length,
                      pcCount: pcBox.length,
                    })}
                  </span>
                </>
              ),
            },
            {
              id: 'trainer',
              label: (
                <>
                  <Backpack className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('master.inspector.tab.trainer')}</span>
                </>
              ),
            },
          ]}
        />

        {/* Feedback banner */}
        <StatusMessage
          as="div"
          variant={feedback?.kind === 'ok' ? 'success' : 'error'}
          className="flex items-center justify-between gap-2 border-b px-4 py-2 text-xs font-semibold"
          style={
            feedback?.kind === 'ok'
              ? {
                  borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 35%, transparent)',
                  backgroundColor: 'var(--pr-chip-emerald-bg)',
                  color: 'var(--pr-accent-emerald-text)',
                }
              : {
                  borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 35%, transparent)',
                  backgroundColor: 'var(--pr-chip-crimson-bg)',
                  color: 'var(--pr-accent-crimson-text)',
                }
          }
          action={
            <button
              type="button"
              aria-label={t('master.inspector.dismissFeedbackAria')}
              onClick={() => setFeedback(null)}
              className="pr-btn-compact rounded p-0.5 transition-opacity hover:opacity-75"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          }
        >
          {feedback?.text}
        </StatusMessage>

        {/* Body */}
        <TabPanel<MasterInspectorTab>
          idPrefix={controlPrefixId}
          tabId="team"
          activeTab={activeTab}
          className="flex-1 space-y-5 overflow-y-auto p-4"
        >
          {() => (
            <>
              {/* Squadra Attiva */}
              <section className="space-y-2.5">
                <h3
                  className="font-display flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider"
                  style={{ color: 'var(--pr-accent-gold)' }}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <PokeballIcon size={14} />
                    {t('master.inspector.activeTeamHeading', {
                      count: team.length,
                    })}
                  </span>
                  <span className="font-sans text-[11px] font-normal normal-case text-[var(--pr-text-muted)]">
                    {t('master.inspector.activeTeamHint')}
                  </span>
                </h3>
                {team.length === 0 ? (
                  <p className="pr-panel-inset p-4 text-xs text-[var(--pr-text-muted)]">
                    {t('master.inspector.emptyTeam')}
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
                  {t('master.inspector.pcBoxHeading', {
                    count: pcBox.length,
                  })}
                </h3>
                {pcBox.length === 0 ? (
                  <p className="pr-panel-inset p-4 text-xs text-[var(--pr-text-muted)]">
                    {t('master.inspector.emptyPcBox')}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {pcBox.map((pkmn) => renderPokemonCard(pkmn, 'pcBox'))}
                  </div>
                )}
              </section>
            </>
          )}
        </TabPanel>
        <TabPanel<MasterInspectorTab>
          idPrefix={controlPrefixId}
          tabId="trainer"
          activeTab={activeTab}
          className="flex-1 space-y-5 overflow-y-auto p-4"
        >
          {() => (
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
                    {t('master.inspector.avatarHeading', {
                      trainerName: player.trainerName,
                    })}
                  </p>
                  <p className="text-[11px] text-[var(--pr-text-muted)]">
                    {t('master.inspector.avatarHint')}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <FileUploadButton
                      accept="image/*"
                      disabled={busy || avatarBusy}
                      onFileSelect={async (file) => {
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
                                text: t('master.inspector.avatarBudgetError', {
                                  usedKb: Math.ceil(projectedBytes / 1024),
                                  maxKb: Math.round(MAX_ROOM_IMAGES_BYTES / 1024),
                                }),
                              });
                              return;
                            }
                          }
                          await handlePatchTrainer(
                            { trainerSheetPatch: { avatarUrl: res.dataUrl } },
                            t('master.inspector.feedback.avatarUpdated', {
                              trainerName: player.trainerName,
                              sizeKb: Math.round(res.byteSize / 1024),
                            }),
                          );
                        } catch (err) {
                          setFeedback({
                            kind: 'err',
                            text:
                              err instanceof Error
                                ? err.message
                                : t('master.inspector.error.avatarUpload'),
                          });
                        } finally {
                          setAvatarBusy(false);
                        }
                      }}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#267D73] px-2.5 text-[11px] font-bold text-white hover:opacity-95 disabled:opacity-50"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {avatarBusy
                          ? t('master.inspector.avatarCompressing')
                          : t('master.inspector.avatarUploadButton')}
                      </span>
                    </FileUploadButton>
                    {player.trainerSheet?.avatarUrl && (
                      <button
                        type="button"
                        disabled={busy || avatarBusy}
                        onClick={() =>
                          void handlePatchTrainer(
                            { trainerSheetPatch: { clearAvatarUrl: true } },
                            t('master.inspector.feedback.avatarRemoved', {
                              trainerName: player.trainerName,
                            }),
                          )
                        }
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/10 px-2 text-[11px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/20 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>{t('master.inspector.removeButton')}</span>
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
                    {t('master.inspector.trainerRankLabel')}
                  </label>
                  <select
                    id={rankSelectId}
                    disabled={busy}
                    value={safeTrainerRank}
                    onChange={(e) => {
                      const nextRank = e.target.value as RankId;
                      const nextLabel = getLocalizedRankLabel(nextRank, lang);
                      void handlePatchTrainer(
                        { trainerRank: nextRank },
                        t('master.inspector.feedback.rankUpdated', {
                          trainerName: player.trainerName,
                          rank: nextLabel,
                        }),
                      );
                    }}
                    className="pr-input py-2 text-xs"
                  >
                    {RANK_ORDER.map((r) => (
                      <option key={r} value={r}>
                        {getLocalizedRankLabel(r, lang)}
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
                      {t('master.inspector.pokedollarsLabel')}
                    </span>
                    <span
                      className="font-mono-num font-bold"
                      style={{ color: 'var(--pr-accent-gold)' }}
                    >
                      ₽{formatLocalizedNumber(playerMoney, undefined, lang)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={MAX_ROOM_PLAYER_MONEY}
                      step={1}
                      aria-label={t('master.inspector.setMoneyAria')}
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
                            text: t('master.inspector.error.invalidMoney'),
                          });
                          return;
                        }
                        const val = Math.min(
                          MAX_ROOM_PLAYER_MONEY,
                          Math.max(0, Math.trunc(parsed)),
                        );
                        void handlePatchTrainer(
                          { money: val },
                          t('master.inspector.feedback.moneySet', {
                            trainerName: player.trainerName,
                            amount: formatLocalizedNumber(val, undefined, lang),
                          }),
                        ).then((ok) => {
                          if (ok) {
                            setMoneyDraft(null);
                          }
                        });
                      }}
                      className="pr-btn-compact rounded-lg border px-2.5 py-1 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                      style={{
                        borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)',
                        backgroundColor: 'var(--pr-chip-gold-bg)',
                        color: 'var(--pr-accent-gold-text)',
                      }}
                    >
                      {t('master.inspector.setButton')}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {([-100, 100, 500] as const).map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        disabled={busy}
                        aria-label={
                          delta > 0
                            ? t('master.inspector.addMoneyAria', {
                                amount: delta,
                              })
                            : t('master.inspector.subtractMoneyAria', {
                                amount: Math.abs(delta),
                              })
                        }
                        onClick={() => {
                          const preview = Math.min(
                            MAX_ROOM_PLAYER_MONEY,
                            Math.max(0, playerMoney + delta),
                          );
                          void handlePatchTrainer(
                            { moneyDelta: delta },
                            t('master.inspector.feedback.moneyDelta', {
                              trainerName: player.trainerName,
                              delta: delta > 0 ? `+${delta}` : String(delta),
                              total: formatLocalizedNumber(
                                preview,
                                undefined,
                                lang,
                              ),
                            }),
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
                                backgroundColor: 'var(--pr-chip-crimson-bg)',
                                color: 'var(--pr-accent-crimson-text)',
                              }
                            : {
                                borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 45%, transparent)',
                                backgroundColor: 'var(--pr-chip-emerald-bg)',
                                color: 'var(--pr-accent-emerald-text)',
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
                      {t('master.inspector.megaChargesLabel')}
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
                      aria-label={t('master.inspector.decreaseMegaAria')}
                      onClick={() =>
                        void handlePatchTrainer(
                          { megaChargesDelta: -1 },
                          t('master.inspector.feedback.megaChargesUpdated', {
                            current: Math.max(0, playerMegaCharges - 1),
                            max: MAX_MEGA_CHARGES,
                          }),
                        )
                      }
                      className="pr-btn-compact rounded border px-2.5 py-1 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                      style={{
                        borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                        backgroundColor: 'var(--pr-chip-crimson-bg)',
                        color: 'var(--pr-accent-crimson-text)',
                      }}
                    >
                      −1
                    </button>
                    <button
                      type="button"
                      disabled={busy || playerMegaCharges >= MAX_MEGA_CHARGES}
                      aria-label={t('master.inspector.increaseMegaAria')}
                      onClick={() =>
                        void handlePatchTrainer(
                          { megaChargesDelta: 1 },
                          t('master.inspector.feedback.megaChargesUpdated', {
                            current: Math.min(
                              MAX_MEGA_CHARGES,
                              playerMegaCharges + 1,
                            ),
                            max: MAX_MEGA_CHARGES,
                          }),
                        )
                      }
                      className="pr-btn-compact rounded border px-2.5 py-1 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                      style={{
                        borderColor: 'color-mix(in oklab, var(--pr-accent-violet) 45%, transparent)',
                        backgroundColor: 'var(--pr-chip-violet-bg)',
                        color: 'var(--pr-accent-violet-text)',
                      }}
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      disabled={busy || playerMegaCharges === MAX_MEGA_CHARGES}
                      aria-label={t('master.inspector.rechargeMegaAria')}
                      onClick={() =>
                        void handlePatchTrainer(
                          { megaCharges: MAX_MEGA_CHARGES },
                          t('master.inspector.feedback.megaRecharged', {
                            max: MAX_MEGA_CHARGES,
                          }),
                        )
                      }
                      className="pr-btn-compact rounded border px-2.5 py-1 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                      style={{
                        borderColor: 'color-mix(in oklab, var(--pr-accent-violet) 55%, transparent)',
                        backgroundColor: 'var(--pr-chip-violet-bg)',
                        color: 'var(--pr-accent-violet-text)',
                      }}
                    >
                      {t('master.inspector.rechargeMegaButton')}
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
                      {t('master.inspector.pokedexSummaryHeading')}
                    </span>
                    <span className="font-mono-num text-[var(--pr-text-muted)]">
                      {t('master.inspector.pokedexSeen')}{' '}
                      <strong style={{ color: 'var(--pr-accent-sky)' }}>
                        {seenCount}
                      </strong>{' '}
                      • {t('master.inspector.pokedexCaught')}{' '}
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
                        {t('master.inspector.badgesHeading', {
                          count: badgeCount,
                        })}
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
                              backgroundColor: 'var(--pr-chip-gold-bg)',
                              color: 'var(--pr-accent-gold-text)',
                            }}
                          >
                            <GymBadgeIcon size={11} />
                            <span>{b.name}</span>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={t('master.inspector.removeBadgeAria', {
                                name: b.name,
                              })}
                              onClick={() => {
                                void handlePatchTrainer(
                                  { removeBadgeId: b.id },
                                  t('master.inspector.feedback.badgeRemoved', {
                                    name: b.name,
                                  }),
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
                        {t('master.inspector.noBadges')}
                      </p>
                    )}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={t('master.inspector.newBadgeAria')}
                        value={newBadgeName}
                        onChange={(e) => setNewBadgeName(e.target.value)}
                        placeholder={t('master.inspector.newBadgePlaceholder')}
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
                            t('master.inspector.feedback.badgeAdded', { name }),
                          ).then((ok) => {
                            if (ok) {
                              setNewBadgeName('');
                            }
                          });
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                        style={{
                          borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)',
                          backgroundColor: 'var(--pr-chip-gold-bg)',
                          color: 'var(--pr-accent-gold-text)',
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('master.inspector.addButton')}</span>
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
                      <span>
                        {t('master.inspector.ribbonsHeading', {
                          count: ribbons.length,
                        })}
                      </span>
                    </div>
                    {ribbons.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {ribbons.map((rib, idx) => (
                          <span
                            key={`${rib}-${idx}`}
                            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                            style={{
                              borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 42%, transparent)',
                              backgroundColor: 'var(--pr-chip-crimson-bg)',
                              color: 'var(--pr-accent-crimson-text)',
                            }}
                          >
                            <ContestRibbonIcon size={11} />
                            <span>{rib}</span>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={t(
                                'master.inspector.removeRibbonAria',
                                { name: rib },
                              )}
                              onClick={() => {
                                void handlePatchTrainer(
                                  { removeRibbon: { name: rib, index: idx } },
                                  t('master.inspector.feedback.ribbonRemoved', {
                                    name: rib,
                                  }),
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
                        {t('master.inspector.noRibbons')}
                      </p>
                    )}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={t('master.inspector.newRibbonAria')}
                        value={newRibbonName}
                        onChange={(e) => setNewRibbonName(e.target.value)}
                        placeholder={t('master.inspector.newRibbonPlaceholder')}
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
                            t('master.inspector.feedback.ribbonAdded', {
                              name,
                            }),
                          ).then((ok) => {
                            if (ok) {
                              setNewRibbonName('');
                            }
                          });
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                        style={{
                          borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                          backgroundColor: 'var(--pr-chip-crimson-bg)',
                          color: 'var(--pr-accent-crimson-text)',
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('master.inspector.addButton')}</span>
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
                      <span>
                        {t('master.inspector.eggsHeading', {
                          count: eggs.length,
                        })}
                      </span>
                    </div>
                    {eggs.length === 0 ? (
                      <p className="text-[11px] text-[var(--pr-text-subtle)]">
                        {t('master.inspector.noEggs')}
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
                                    (
                                    {getLocalizedSpeciesName(
                                      eggSpecies,
                                      lang,
                                      enOverlay,
                                    )}
                                    )
                                  </span>
                                ) : null;
                              })()}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span
                                className="font-mono-num font-semibold"
                                style={{ color: 'var(--pr-accent-emerald)' }}
                              >
                                {t('master.inspector.eggDaysShort', {
                                  remaining: egg.daysRemaining,
                                  total: egg.totalDays,
                                })}
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={t(
                                  'master.inspector.removeEggAria',
                                  { label: egg.label },
                                )}
                                onClick={() =>
                                  void handlePatchTrainer(
                                    { removeEggId: egg.id },
                                    t('master.inspector.feedback.eggRemoved', {
                                      label: egg.label,
                                    }),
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
                        {t('master.inspector.bagHeading', {
                          trainerName: player.trainerName,
                          count: ownedInventoryEntries.length,
                        })}
                      </span>
                    </h3>
                  </div>

                  {/* Aggiungi oggetto rapido */}
                  <div className="pr-panel-inset flex flex-wrap items-center gap-2 p-2.5">
                    <select
                      aria-label={t('master.inspector.addItemSelectAria')}
                      value={addItemId}
                      onChange={(e) => setAddItemId(e.target.value)}
                      className="pr-input min-w-0 flex-1 py-1.5 text-xs"
                    >
                      {sortedItems.map((it) => (
                        <option key={it.id} value={it.id}>
                          {getLocalizedItemName(it, lang, enOverlay)}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      step={1}
                      aria-label={t('master.inspector.addItemQtyAria')}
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
                        const itemName = data.itemsMap[addItemId]
                          ? getLocalizedItemName(
                              data.itemsMap[addItemId],
                              lang,
                              enOverlay,
                            )
                          : addItemId;
                        void handlePatchTrainer(
                          { inventoryDeltas: { [addItemId]: safeQty } },
                          t('master.inspector.feedback.itemAdded', {
                            qty: safeQty,
                            item: itemName,
                            trainerName: player.trainerName,
                          }),
                        ).then((ok) => {
                          if (ok) {
                            setAddItemQty(1);
                          }
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                      style={{
                        borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 48%, transparent)',
                        backgroundColor: 'var(--pr-chip-emerald-bg)',
                        color: 'var(--pr-accent-emerald-text)',
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('master.inspector.addButton')}</span>
                    </button>
                  </div>

                  {/* Elenco oggetti posseduti */}
                  {ownedInventoryEntries.length === 0 ? (
                    <p className="text-xs text-[var(--pr-text-subtle)]">
                      {t('master.inspector.emptyBag')}
                    </p>
                  ) : (
                    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {ownedInventoryEntries.map(([itemId, qty]) => {
                        const itemName = data.itemsMap[itemId]
                          ? getLocalizedItemName(
                              data.itemsMap[itemId],
                              lang,
                              enOverlay,
                            )
                          : itemId;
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
                                aria-label={t(
                                  'master.inspector.removeOneItemAria',
                                  { item: itemName },
                                )}
                                onClick={() => {
                                  void handlePatchTrainer(
                                    { inventoryDeltas: { [itemId]: -1 } },
                                    t('master.inspector.feedback.itemMinusOne', {
                                      item: itemName,
                                      trainerName: player.trainerName,
                                    }),
                                  );
                                }}
                                className="pr-btn-compact rounded border px-1.5 py-0.5 text-[11px] font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                                style={{
                                  borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                                  backgroundColor: 'var(--pr-chip-crimson-bg)',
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
                                aria-label={t(
                                  'master.inspector.addOneItemAria',
                                  { item: itemName },
                                )}
                                onClick={() => {
                                  void handlePatchTrainer(
                                    { inventoryDeltas: { [itemId]: 1 } },
                                    t('master.inspector.feedback.itemPlusOne', {
                                      item: itemName,
                                      trainerName: player.trainerName,
                                    }),
                                  );
                                }}
                                className="pr-btn-compact rounded border px-1.5 py-0.5 text-[11px] font-bold transition-opacity hover:opacity-85 disabled:opacity-40"
                                style={{
                                  borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 45%, transparent)',
                                  backgroundColor: 'var(--pr-chip-emerald-bg)',
                                  color: 'var(--pr-accent-emerald-text)',
                                }}
                              >
                                +1
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={t(
                                  'master.inspector.deleteAllItemAria',
                                  { item: itemName },
                                )}
                                onClick={() => {
                                  void handlePatchTrainer(
                                    { removeInventoryItemIds: [itemId] },
                                    t('master.inspector.feedback.itemRemoved', {
                                      item: itemName,
                                      trainerName: player.trainerName,
                                    }),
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
        </TabPanel>
      </div>
    </dialog>
  );
});
