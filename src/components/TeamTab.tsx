import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  BookOpen,
  Check,
  ChevronDown,
  Crown,
  Minus,
  Plus,
  Radio,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  MAX_TOTAL_VITAMINS_PER_POKEMON,
  POKEROLE_NATURES_IT,
  RANK_CONFIGS,
  RANK_ORDER,
  STATUS_LABELS_IT,
  calculateDerivedStats,
  canOvercomeLimits,
  createPokemonFromSpecies,
  findEvolutionCandidates,
  getEffectiveAttributeMax,
  getEffectiveAttributeMin,
  getEvolutionReadiness,
  getInventoryCount,
  getLearnableMovesForRank,
  getNextRank,
  getRankIndex,
  getRetrainTpCost,
  getSpentPoints,
  getTotalVitaminsUsed,
  inflictStatus,
  learnMoveOvercomeLimits,
  normalizeTrainer,
  parseEvolutionInfo,
  rankUpPokemon,
  rememberMoveWithTp,
  resolveEvolutionItemConsumption,
  retrainPokemon,
  runCampRest,
  runDaycareStay,
  runTrainingSession,
  teachMoveViaTutor,
  type EvolutionReadinessResult,
  type RankUpResult,
} from '../engine';
import { isEquippableHeldItem } from '../engine/heldItems';
import type { GameData } from '../hooks/useGameData';
import { makeCombatantRef, parseCombatantRef } from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  ItemData,
  MoveCategory,
  MoveData,
  PhysicalAttributeKey,
  PokemonEgg,
  PokemonInstance,
  PokemonSkillKey,
  PokemonSpecies,
  PokemonType,
  RankId,
  SocialAttributeKey,
  StatusAilmentId,
} from '../types';
import {
  ContestCategoryIcon,
  D6SuccessIcon,
  HpHeartIcon,
  MoveCategoryIcon,
  PokeballIcon,
  RankIcon,
  StatDots,
  StatusIcon,
  WillShieldIcon,
} from './icons';
import { PlayerSummarySheet } from './PlayerSummarySheet';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { SpeciesPicker } from './SpeciesPicker';
import { TypeBadge } from './TypeBadge';

interface TeamTabProps {
  data: GameData;
}

const PHYSICAL_ATTRS: Array<{ key: PhysicalAttributeKey; label: string }> = [
  { key: 'strength', label: 'Forza' },
  { key: 'dexterity', label: 'Destrezza' },
  { key: 'vitality', label: 'Vitalità' },
  { key: 'special', label: 'Speciale' },
  { key: 'insight', label: 'Percezione' },
];

const SOCIAL_ATTRS: Array<{ key: SocialAttributeKey; label: string }> = [
  { key: 'tough', label: 'Grinta' },
  { key: 'cool', label: 'Classe' },
  { key: 'beauty', label: 'Bellezza' },
  { key: 'cute', label: 'Grazia' },
  { key: 'clever', label: 'Acume' },
];

const SKILL_GROUPS: Array<{
  title: string;
  items: Array<{ key: PokemonSkillKey; label: string }>;
}> = [
  {
    title: 'Combattimento',
    items: [
      { key: 'brawl', label: 'Rissa' },
      { key: 'channel', label: 'Incanalare' },
      { key: 'clash', label: 'Contrasto' },
      { key: 'evasion', label: 'Evasione' },
    ],
  },
  {
    title: 'Sopravvivenza',
    items: [
      { key: 'alert', label: 'Allerta' },
      { key: 'athletic', label: 'Atletica' },
      { key: 'nature', label: 'Natura' },
      { key: 'stealth', label: 'Furtività' },
    ],
  },
  {
    title: 'Sociali',
    items: [
      { key: 'charm', label: 'Fascino' },
      { key: 'etiquette', label: 'Etichetta' },
      { key: 'intimidate', label: 'Intimidire' },
      { key: 'perform', label: 'Esibire' },
    ],
  },
];

const ATTR_SHORT_IT: Record<string, string> = {
  strength: 'Forza',
  dexterity: 'Destrezza',
  vitality: 'Vitalità',
  special: 'Speciale',
  insight: 'Percezione',
  tough: 'Grinta',
  cool: 'Classe',
  beauty: 'Bellezza',
  cute: 'Grazia',
  clever: 'Acume',
  will: 'Volontà',
};

const SKILL_SHORT_IT: Record<string, string> = {
  brawl: 'Rissa',
  channel: 'Incanalare',
  clash: 'Contrasto',
  evasion: 'Evasione',
  alert: 'Allerta',
  athletic: 'Atletica',
  nature: 'Natura',
  stealth: 'Furtività',
  charm: 'Fascino',
  etiquette: 'Etichetta',
  intimidate: 'Intimidire',
  perform: 'Esibire',
};

const STATUS_LIST: StatusAilmentId[] = [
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

function hpFillColor(pct: number): string {
  if (pct > 50) return 'var(--pr-hp-high)';
  if (pct > 20) return 'var(--pr-hp-mid)';
  return 'var(--pr-hp-low)';
}

function clampInt(
  raw: string,
  min: number,
  max: number,
  fallback: number,
): number {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

const BRANCH_TARGET_EVO_ITEMS: Record<string, string[]> = {
  vaporeon: ['pietraidrica'],
  jolteon: ['pietratuono'],
  flareon: ['pietrafocaia'],
  leafeon: ['pietrafoglia'],
  glaceon: ['pietragelo'],
  espeon: [],
  umbreon: [],
  sylveon: [],
  vileplume: ['pietrafoglia'],
  bellossom: ['pietrasolare'],
  poliwrath: ['pietraidrica'],
  politoed: ['roccia-di-re'],
  slowbro: [],
  slowking: ['roccia-di-re'],
  huntail: ['dente-abissi'],
  gorebyss: ['squama-abissi'],
  gardevoir: [],
  gallade: ['pietralbore'],
  glalie: [],
  froslass: ['pietralbore'],
};

function normalizeEvolutionItemKey(raw?: string | null): string {
  const norm = (raw ?? '').trim().toLowerCase().replace(/\s+/g, '-');
  return norm === 'oval-stone' ? 'pietraovale' : norm;
}

function resolveTargetEvolutionItemStatus(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  targetSpeciesId: string,
  inventory: Record<string, number> | undefined,
  itemsMap: Record<string, ItemData>,
) {
  const base = resolveEvolutionItemConsumption(
    pokemon,
    species,
    inventory,
    itemsMap,
  );
  const targetKey = targetSpeciesId.trim().toLowerCase();
  const branchItems = targetKey ? BRANCH_TARGET_EVO_ITEMS[targetKey] : undefined;
  if (branchItems === undefined) {
    return base;
  }
  const filteredAccepted =
    branchItems.length === 0
      ? []
      : base.requirement.acceptedItemIds.filter((id) =>
          branchItems.includes(id),
        );
  const effectiveAccepted =
    filteredAccepted.length > 0 ? filteredAccepted : branchItems;

  const getLabel = (itemId: string): string =>
    itemsMap[itemId]?.nameIt ?? itemId;
  const requiredItemId = effectiveAccepted[0];
  const requiredItemNameIt = requiredItemId
    ? getLabel(requiredItemId)
    : undefined;
  const nextRequirement = {
    isTradeEvolution:
      base.requirement.isTradeEvolution &&
      (effectiveAccepted.length > 0 ||
        base.requirement.acceptedItemIds.length === 0),
    ...(requiredItemId ? { requiredItemId } : {}),
    ...(requiredItemNameIt ? { requiredItemNameIt } : {}),
    acceptedItemIds: effectiveAccepted,
  };

  if (effectiveAccepted.length === 0) {
    return {
      canProceed: true,
      requirement: nextRequirement,
      consumeHeldItem: false,
      consumeInventoryItemId: null,
      matchedItemId: null,
      matchedItemNameIt: null,
      warning: null,
    };
  }

  const heldCanonical = normalizeEvolutionItemKey(pokemon.heldItem);
  if (heldCanonical && effectiveAccepted.includes(heldCanonical)) {
    return {
      canProceed: true,
      requirement: nextRequirement,
      consumeHeldItem: true,
      consumeInventoryItemId: null,
      matchedItemId: heldCanonical,
      matchedItemNameIt: getLabel(heldCanonical),
      warning: null,
    };
  }

  if (inventory) {
    for (const [invKey, qty] of Object.entries(inventory)) {
      const invCanonical = normalizeEvolutionItemKey(invKey);
      if (qty > 0 && effectiveAccepted.includes(invCanonical)) {
        return {
          canProceed: true,
          requirement: nextRequirement,
          consumeHeldItem: false,
          consumeInventoryItemId: invKey,
          matchedItemId: invCanonical,
          matchedItemNameIt: getLabel(invCanonical),
          warning: null,
        };
      }
    }
  }

  const expectedNames = effectiveAccepted.map(getLabel).join(' / ');
  return {
    canProceed: true,
    requirement: nextRequirement,
    consumeHeldItem: false,
    consumeInventoryItemId: null,
    matchedItemId: null,
    matchedItemNameIt: null,
    warning: `${expectedNames} non trovato su ${pokemon.nickname} né nello Zaino: evoluzione comunque consentita come scelta narrativa / del Master.`,
  };
}

interface CorebookStatRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  bonus?: number;
  helperText?: string;
  icon?: React.ReactNode;
  canIncrement: boolean;
  onIncrement: () => void;
  onDecrement: () => void;
  onSelect?: (nextValue: number) => void;
}

function CorebookStatRow({
  label,
  value,
  min,
  max,
  bonus = 0,
  helperText,
  icon,
  canIncrement,
  onIncrement,
  onDecrement,
  onSelect,
}: CorebookStatRowProps) {
  const canDec = value > min;
  const canInc = canIncrement && value < max;
  const baseDotValue = Math.max(0, value - bonus);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        {icon && <span className="shrink-0">{icon}</span>}
        <span className="truncate text-sm font-medium text-[var(--pr-text)]">
          {label}
        </span>
        {helperText && (
          <span className="shrink-0 rounded-full border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
            {helperText}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <StatDots
          value={baseDotValue}
          max={max}
          bonus={bonus}
          totalSlots={Math.max(5, max, value)}
          size="sm"
          interactive={Boolean(onSelect)}
          onSelect={onSelect}
          ariaLabel={`${label}: ${value} su ${max}`}
        />

        <span className="font-mono-num w-8 text-right text-xs font-semibold text-[var(--pr-text-muted)]">
          {value}/{max}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canDec}
            onClick={onDecrement}
            aria-label={`Diminuisci ${label}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canInc}
            onClick={onIncrement}
            aria-label={`Aumenta ${label}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function TeamTab({ data }: TeamTabProps) {
  const team = useGameStore((s) => s.team);
  const box = useGameStore((s) => s.box);
  const arena = useGameStore((s) => s.arena);
  const selectedTeamId = useGameStore((s) => s.selectedTeamId);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const trainer = useGameStore((s) => s.trainer);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const uiRole = useGameStore((s) => s.uiRole);
  const setRoomDialogOpen = useGameStore((s) => s.setRoomDialogOpen);
  const setSelectedTeamId = useGameStore((s) => s.setSelectedTeamId);
  const addPokemonToTeam = useGameStore((s) => s.addPokemonToTeam);
  const removePokemonFromTeam = useGameStore((s) => s.removePokemonFromTeam);
  const depositPokemonToPcBox = useGameStore((s) => s.depositPokemonToPcBox);
  const withdrawPokemonFromPcBox = useGameStore(
    (s) => s.withdrawPokemonFromPcBox,
  );
  const swapTeamAndPcBox = useGameStore((s) => s.swapTeamAndPcBox);
  const removePokemonFromBox = useGameStore((s) => s.removePokemonFromBox);
  const updatePokemon = useGameStore((s) => s.updatePokemon);
  const updateTrainer = useGameStore((s) => s.updateTrainer);
  const appendCombatLog = useGameStore((s) => s.appendCombatLog);
  const applyVitaminOnPokemon = useGameStore((s) => s.applyVitaminOnPokemon);
  const evolveTeamPokemon = useGameStore((s) => s.evolveTeamPokemon);
  const sendPokemonToArenaAsAttacker = useGameStore(
    (s) => s.sendPokemonToArenaAsAttacker,
  );
  const applyLocalPokemonCenterHeal = useGameStore(
    (s) => s.applyLocalPokemonCenterHeal,
  );
  const addLocalEgg = useGameStore((s) => s.addLocalEgg);
  const removeLocalEgg = useGameStore((s) => s.removeLocalEgg);
  const hatchLocalEgg = useGameStore((s) => s.hatchLocalEgg);

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const roomRole = useRoomStore((s) => s.role);
  const setRoomAttacker = useRoomStore((s) => s.setRoomAttacker);
  const setRoomDefender = useRoomStore((s) => s.setRoomDefender);
  const appendRoomLog = useRoomStore((s) => s.appendRoomLog);
  const applyRoomVitaminOnPokemon = useRoomStore((s) => s.applyRoomVitaminOnPokemon);
  const evolveRoomPokemon = useRoomStore((s) => s.evolveRoomPokemon);
  const depositRoomPokemonToPcBox = useRoomStore(
    (s) => s.depositRoomPokemonToPcBox,
  );
  const withdrawRoomPokemonFromPcBox = useRoomStore(
    (s) => s.withdrawRoomPokemonFromPcBox,
  );
  const swapRoomTeamWithPcBox = useRoomStore((s) => s.swapRoomTeamWithPcBox);
  const removeRoomPcBoxPokemon = useRoomStore((s) => s.removeRoomPcBoxPokemon);
  const applyRoomPokemonCenterHeal = useRoomStore(
    (s) => s.applyRoomPokemonCenterHeal,
  );
  const addRoomEgg = useRoomStore((s) => s.addRoomEgg);
  const removeRoomEgg = useRoomStore((s) => s.removeRoomEgg);
  const adjustRoomEggDays = useRoomStore((s) => s.adjustRoomEggDays);
  const hatchRoomEgg = useRoomStore((s) => s.hatchRoomEgg);
  const runRoomGroupRest = useRoomStore((s) => s.runRoomGroupRest);

  const isLive = Boolean(
    roomCode &&
      roomDoc &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isMasterControl = isLive ? roomRole === 'master' : uiRole === 'master';
  const activeDefenseMode =
    isLive && roomDoc ? roomDoc.defenseMode : defenseMode;
  const lockManualPokedexAdd = isLive
    ? roomDoc?.arena?.lockManualPokedexAdd
    : arena.lockManualPokedexAdd;
  const isPokedexAddLocked =
    Boolean(lockManualPokedexAdd) && isLive && roomRole !== 'master';
  const [activeSubTab, setActiveSubTab] = useState<
    'squadra' | 'box' | 'uova' | 'compagni'
  >('squadra');
  const effectiveSubTab =
    activeSubTab === 'compagni' && !isLive ? 'squadra' : activeSubTab;
  const [editAccordions, setEditAccordions] = useState<{
    identity: boolean;
    stats: boolean;
    moves: boolean;
    progression: boolean;
  }>({
    identity: true,
    stats: false,
    moves: false,
    progression: false,
  });
  const toggleEditAccordion = (
    key: 'identity' | 'stats' | 'moves' | 'progression',
  ) => {
    setEditAccordions((prev) => ({ ...prev, [key]: !prev[key] }));
  };
  const normalizedTrainer = useMemo(() => normalizeTrainer(trainer), [trainer]);

  const activeArenaInstanceIds = useMemo(() => {
    const ids = new Set<string>();
    if (isLive && roomDoc) {
      const addRef = (refId: string | null | undefined) => {
        const parsed = parseCombatantRef(refId ?? null);
        if (parsed && parsed.ownerId === roomPlayerId) {
          ids.add(parsed.instanceId);
        }
      };
      addRef(roomDoc.arena.attackerId);
      addRef(roomDoc.arena.defenderId);
      for (const ref of roomDoc.arena.battlefield?.extraAttackerIds ?? []) {
        addRef(ref);
      }
      for (const ref of roomDoc.arena.battlefield?.extraDefenderIds ?? []) {
        addRef(ref);
      }
      for (const ref of roomDoc.arena.battlefield?.allySideIds ?? []) {
        addRef(ref);
      }
      for (const ref of roomDoc.arena.battlefield?.foeSideIds ?? []) {
        addRef(ref);
      }
      for (const entry of roomDoc.arena.turnTracker?.entries ?? []) {
        addRef(entry.refId);
      }
    } else {
      if (arena.attackerId) ids.add(arena.attackerId);
      if (arena.defenderId) ids.add(arena.defenderId);
      for (const id of arena.battlefield?.extraAttackerIds ?? []) {
        ids.add(id);
      }
      for (const id of arena.battlefield?.extraDefenderIds ?? []) {
        ids.add(id);
      }
      for (const id of arena.battlefield?.allySideIds ?? []) {
        ids.add(id);
      }
      for (const id of arena.battlefield?.foeSideIds ?? []) {
        ids.add(id);
      }
      for (const entry of arena.turnTracker?.entries ?? []) {
        if (entry.refId) ids.add(entry.refId);
      }
    }
    return ids;
  }, [isLive, roomDoc, roomPlayerId, arena]);

  const evolutionReadinessById = useMemo(() => {
    const map: Record<string, EvolutionReadinessResult> = {};
    for (const pkmn of team) {
      const sp = data.speciesMap[pkmn.speciesId];
      if (!sp) continue;
      map[pkmn.instanceId] = getEvolutionReadiness(
        pkmn,
        sp,
        data.pokedex,
        normalizedTrainer,
        { itemsMap: data.itemsMap },
      );
    }
    return map;
  }, [team, data.speciesMap, data.pokedex, data.itemsMap, normalizedTrainer]);

  const otherParticipants = useMemo(() => {
    if (!isLive || !roomDoc) return [];
    return Object.values(roomDoc.players ?? {})
      .filter((p) => p.playerId !== roomPlayerId)
      .sort((a, b) => {
        if (a.role === 'master' && b.role !== 'master') return -1;
        if (b.role === 'master' && a.role !== 'master') return 1;
        return a.trainerName.localeCompare(b.trainerName, 'it');
      });
  }, [isLive, roomDoc, roomPlayerId]);

  const selectedPokemon = useMemo(
    () =>
      team.find((p) => p.instanceId === selectedTeamId) ?? team[0] ?? null,
    [team, selectedTeamId],
  );

  const selectedSpecies = selectedPokemon
    ? data.speciesMap[selectedPokemon.speciesId]
    : undefined;
  const selectedEvolutionReadiness = selectedPokemon
    ? (evolutionReadinessById[selectedPokemon.instanceId] ?? null)
    : null;
  const isSelectedInArena = selectedPokemon
    ? activeArenaInstanceIds.has(selectedPokemon.instanceId)
    : false;

  const roomScopeKey = roomCode ?? 'local';
  const selectionScopeKey = `${roomScopeKey}::${selectedPokemon?.instanceId ?? 'none'}`;

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [movesModalOpen, setMovesModalOpen] = useState(false);
  const [evolveModalOpen, setEvolveModalOpen] = useState(false);
  const [evolveTargetId, setEvolveTargetId] = useState<string>('');
  const [evolveTpCost, setEvolveTpCost] = useState<number>(30);
  const [evolveTpCostDraft, setEvolveTpCostDraft] = useState<string>('30');
  const [trainAttr, setTrainAttr] = useState<PhysicalAttributeKey>('strength');
  const [trainSkill, setTrainSkill] = useState<PokemonSkillKey>('athletic');
  const [daycareDays, setDaycareDays] = useState<number>(1);
  const [daycareDaysDraft, setDaycareDaysDraft] = useState<string>('1');
  const [consumeCampFood, setConsumeCampFood] = useState<boolean>(true);
  const [campRestBusy, setCampRestBusy] = useState<boolean>(false);
  const [outOfCombatNoticeState, setOutOfCombatNoticeState] = useState<{
    scope: string;
    text: string;
  } | null>(null);
  const [centerIncludePcBox, setCenterIncludePcBox] = useState<boolean>(false);
  const [centerRechargeKeyStone, setCenterRechargeKeyStone] =
    useState<boolean>(true);
  const [centerOptionsOpen, setCenterOptionsOpen] = useState<boolean>(false);
  const [centerBusy, setCenterBusy] = useState<boolean>(false);
  const [centerNoticeState, setCenterNoticeState] = useState<{
    scope: string;
    ok: boolean;
    text: string;
  } | null>(null);
  const [eggsPanelOpen, setEggsPanelOpen] = useState<boolean | null>(null);
  const [addEggFormOpen, setAddEggFormOpen] = useState<boolean>(false);
  const [eggLabel, setEggLabel] = useState<string>('');
  const [eggSpeciesId, setEggSpeciesId] = useState<string>('');
  const [eggSpeciesPickerOpen, setEggSpeciesPickerOpen] =
    useState<boolean>(false);
  const [eggTotalDays, setEggTotalDays] = useState<number>(5);
  const [eggTotalDaysDraft, setEggTotalDaysDraft] = useState<string>('5');
  const [eggNotes, setEggNotes] = useState<string>('');
  const [eggBusy, setEggBusy] = useState<boolean>(false);
  const [eggNoticeState, setEggNoticeState] = useState<{
    scope: string;
    ok: boolean;
    text: string;
  } | null>(null);
  const [hatchingEggId, setHatchingEggId] = useState<string | null>(null);
  const [hatchSpeciesId, setHatchSpeciesId] = useState<string>(
    data.pokedex[0]?.id ?? 'bulbasaur',
  );
  const eggsSectionRef = useRef<HTMLDivElement>(null);

  const eggs = useMemo<PokemonEgg[]>(
    () => normalizedTrainer.eggs ?? [],
    [normalizedTrainer.eggs],
  );
  const isEggsPanelOpen = eggsPanelOpen ?? eggs.length > 0;
  const readyEggsCount = useMemo(
    () => eggs.filter((egg) => egg.daysRemaining <= 0).length,
    [eggs],
  );
  const injuredPokemonCount = useMemo(
    () =>
      team.filter(
        (pkmn) =>
          (pkmn.lethalDamage ?? 0) > 0 || (pkmn.statuses ?? []).length > 0,
      ).length,
    [team],
  );
  const [evolveFreeRetrain, setEvolveFreeRetrain] = useState<boolean>(false);
  const [evolveConsumeItem, setEvolveConsumeItem] = useState<boolean>(true);
  const [evolveBusy, setEvolveBusy] = useState<boolean>(false);
  const [vitaminBusy, setVitaminBusy] = useState<boolean>(false);
  const [masterVitaminOverride, setMasterVitaminOverride] =
    useState<boolean>(false);
  const [progressionNoticeState, setProgressionNoticeState] = useState<{
    scope: string;
    text: string;
  } | null>(null);
  const [pcBoxBusy, setPcBoxBusy] = useState(false);
  const [swapTargetBoxId, setSwapTargetBoxId] = useState<string | null>(null);
  const [confirmReleaseBoxId, setConfirmReleaseBoxId] = useState<string | null>(
    null,
  );
  const [pcBoxNoticeState, setPcBoxNoticeState] = useState<{
    scope: string;
    ok: boolean;
    text: string;
  } | null>(null);
  const [overcomeErrorState, setOvercomeErrorState] = useState<{
    scope: string;
    text: string;
  } | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [rankUpBannerState, setRankUpBannerState] = useState<{
    scope: string;
    result: RankUpResult;
  } | null>(null);
  const [statusFeedbackState, setStatusFeedbackState] = useState<{
    scope: string;
    text: string;
  } | null>(null);
  const [statusToAdd, setStatusToAdd] = useState<StatusAilmentId>('paralysis');
  const [spendTpOnRankUp, setSpendTpOnRankUp] = useState(false);
  const [armedDeleteScopeKey, setArmedDeleteScopeKey] = useState<string | null>(
    null,
  );
  const deleteConfirmTimerRef = useRef<number | null>(null);

  const outOfCombatNotice =
    outOfCombatNoticeState?.scope === roomScopeKey
      ? outOfCombatNoticeState.text
      : null;
  const setOutOfCombatNotice = (text: string | null) =>
    setOutOfCombatNoticeState(text ? { scope: roomScopeKey, text } : null);

  const centerNotice =
    centerNoticeState?.scope === roomScopeKey ? centerNoticeState : null;
  const setCenterNotice = (notice: { ok: boolean; text: string } | null) =>
    setCenterNoticeState(notice ? { scope: roomScopeKey, ...notice } : null);

  const eggNotice =
    eggNoticeState?.scope === roomScopeKey ? eggNoticeState : null;
  const setEggNotice = (notice: { ok: boolean; text: string } | null) =>
    setEggNoticeState(notice ? { scope: roomScopeKey, ...notice } : null);

  const pcBoxNotice =
    pcBoxNoticeState?.scope === roomScopeKey ? pcBoxNoticeState : null;
  const setPcBoxNotice = (notice: { ok: boolean; text: string } | null) =>
    setPcBoxNoticeState(notice ? { scope: roomScopeKey, ...notice } : null);

  const progressionNotice =
    progressionNoticeState?.scope === selectionScopeKey
      ? progressionNoticeState.text
      : null;
  const setProgressionNotice = (text: string | null) =>
    setProgressionNoticeState(text ? { scope: selectionScopeKey, text } : null);

  const overcomeError =
    overcomeErrorState?.scope === selectionScopeKey
      ? overcomeErrorState.text
      : null;
  const setOvercomeError = (text: string | null) =>
    setOvercomeErrorState(text ? { scope: selectionScopeKey, text } : null);

  const rankUpBanner =
    rankUpBannerState?.scope === selectionScopeKey
      ? rankUpBannerState.result
      : null;
  const setRankUpBanner = (result: RankUpResult | null) =>
    setRankUpBannerState(result ? { scope: selectionScopeKey, result } : null);

  const statusFeedback =
    statusFeedbackState?.scope === selectionScopeKey
      ? statusFeedbackState.text
      : null;
  const setStatusFeedback = (text: string | null) =>
    setStatusFeedbackState(text ? { scope: selectionScopeKey, text } : null);

  const effectiveMasterVitaminOverride =
    isMasterControl && masterVitaminOverride;
  const isDeleteArmed = Boolean(
    selectedPokemon && armedDeleteScopeKey === selectionScopeKey,
  );

  // Add Pokémon Modal state
  const [newSpeciesId, setNewSpeciesId] = useState<string>(
    data.pokedex[0]?.id ?? 'bulbasaur',
  );
  const [newRank, setNewRank] = useState<RankId>(trainer.rank);
  const [newNickname, setNewNickname] = useState('');
  const [newAbilityId, setNewAbilityId] = useState<string>(
    data.pokedex[0]?.abilities[0] ?? 'overgrow',
  );

  // Manage Moves Modal filter & search state
  const [moveMode, setMoveMode] = useState<'species' | 'all'>('species');
  const [moveQuery, setMoveQuery] = useState('');
  const [moveTypeFilter, setMoveTypeFilter] = useState<PokemonType | ''>('');
  const [moveCategoryFilter, setMoveCategoryFilter] = useState<
    MoveCategory | ''
  >('');
  const [moveRankFilter, setMoveRankFilter] = useState<RankId | ''>('');
  const [moveVisibleCount, setMoveVisibleCount] = useState(60);
  const deferredMoveQuery = useDeferredValue(moveQuery);

  const addDialogRef = useRef<HTMLDialogElement>(null);
  const movesDialogRef = useRef<HTMLDialogElement>(null);
  const evolveDialogRef = useRef<HTMLDialogElement>(null);
  const subTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const subTabsBaseId = useId();
  const addTitleId = useId();
  const movesTitleId = useId();
  const evolveTitleId = useId();
  const moveSearchId = useId();
  const moveTypeId = useId();
  const moveCategoryId = useId();
  const moveRankId = useId();

  const isMovesDialogOpen = movesModalOpen && Boolean(selectedPokemon);
  const isEvolveDialogOpen = evolveModalOpen && Boolean(selectedPokemon);

  useEffect(() => {
    if (isMasterControl || !masterVitaminOverride) return;
    const rafId = window.requestAnimationFrame(() => {
      setMasterVitaminOverride(false);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isMasterControl, masterVitaminOverride]);

  useEffect(() => {
    return () => {
      if (deleteConfirmTimerRef.current !== null) {
        window.clearTimeout(deleteConfirmTimerRef.current);
        deleteConfirmTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const d = addDialogRef.current;
    if (!d) return;
    if (addModalOpen && !d.open) d.showModal();
    else if (!addModalOpen && d.open) d.close();
  }, [addModalOpen]);

  useEffect(() => {
    const d = movesDialogRef.current;
    if (!d) return;
    if (isMovesDialogOpen && !d.open) d.showModal();
    else if (!isMovesDialogOpen && d.open) d.close();
  }, [isMovesDialogOpen]);

  useEffect(() => {
    const d = evolveDialogRef.current;
    if (!d) return;
    if (isEvolveDialogOpen && !d.open) d.showModal();
    else if (!isEvolveDialogOpen && d.open) d.close();
  }, [isEvolveDialogOpen]);

  const clearDeleteConfirmTimer = () => {
    if (deleteConfirmTimerRef.current !== null) {
      window.clearTimeout(deleteConfirmTimerRef.current);
      deleteConfirmTimerRef.current = null;
    }
  };

  const handleDeleteSelectedPokemon = () => {
    if (!selectedPokemon || isSelectedInArena) return;
    if (armedDeleteScopeKey !== selectionScopeKey) {
      clearDeleteConfirmTimer();
      setArmedDeleteScopeKey(selectionScopeKey);
      deleteConfirmTimerRef.current = window.setTimeout(() => {
        setArmedDeleteScopeKey(null);
        deleteConfirmTimerRef.current = null;
      }, 5000);
      return;
    }
    clearDeleteConfirmTimer();
    setArmedDeleteScopeKey(null);
    setMovesModalOpen(false);
    setEvolveModalOpen(false);
    removePokemonFromTeam(selectedPokemon.instanceId);
  };

  const visibleSubTabs: Array<'squadra' | 'box' | 'uova' | 'compagni'> = isLive
    ? ['squadra', 'box', 'uova', 'compagni']
    : ['squadra', 'box', 'uova'];

  const handleSubTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    currentId: 'squadra' | 'box' | 'uova' | 'compagni',
  ) => {
    const idx = visibleSubTabs.indexOf(currentId);
    if (idx < 0) return;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % visibleSubTabs.length;
    else if (e.key === 'ArrowLeft')
      nextIdx = (idx - 1 + visibleSubTabs.length) % visibleSubTabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = visibleSubTabs.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    const nextTabId = visibleSubTabs[nextIdx];
    if (!nextTabId) return;
    setActiveSubTab(nextTabId);
    subTabRefs.current[nextIdx]?.focus();
  };

  const handleOpenAddModal = () => {
    if (isPokedexAddLocked) return;
    const sp = data.speciesMap[newSpeciesId] ?? data.pokedex[0];
    if (sp) {
      setNewSpeciesId(sp.id);
      setNewAbilityId(sp.abilities[0] ?? '');
    }
    setNewNickname('');
    setNewRank(trainer.rank);
    setAddModalOpen(true);
  };

  const handleOpenMovesModal = () => {
    setMoveMode('species');
    setMoveQuery('');
    setMoveTypeFilter('');
    setMoveCategoryFilter('');
    setMoveRankFilter('');
    setMoveVisibleCount(60);
    setMovesModalOpen(true);
  };

  const handleCreatePokemon = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPokedexAddLocked) return;
    const sp = data.speciesMap[newSpeciesId];
    if (!sp) return;
    const created = createPokemonFromSpecies(sp, newRank, data.movesMap, {
      nickname: newNickname,
      abilityId: newAbilityId,
      defenseMode: activeDefenseMode,
    });
    const res = addPokemonToTeam(created);
    if (!res.ok) {
      setStatusFeedback(res.reason ?? 'Squadra al completo.');
    } else {
      setRankUpBanner(null);
      setAddModalOpen(false);
    }
  };

  const handlePokemonCenterHeal = async () => {
    if (centerBusy) return;
    if (isLive) {
      if (!roomPlayerId) return;
      setCenterBusy(true);
      try {
        const res = await applyRoomPokemonCenterHeal([roomPlayerId], {
          speciesMap: data.speciesMap,
          includePcBox: centerIncludePcBox,
          rechargeKeyStone: centerRechargeKeyStone,
        });
        if (res) {
          const msg = `🏥 Centro Pokémon: ${res.totalHealedCount} Pokémon curati al 100% (PS, PV, stati e Danni Letali azzerati)${centerIncludePcBox ? ' · incluso Box PC' : ''}${centerRechargeKeyStone ? ' · Pietrachiave 10/10' : ''}.`;
          setCenterNotice({ ok: true, text: msg });
          setOutOfCombatNotice(msg);
        } else {
          setCenterNotice({
            ok: false,
            text: 'Impossibile completare la cura al Centro Pokémon.',
          });
        }
      } finally {
        setCenterBusy(false);
      }
    } else {
      const res = applyLocalPokemonCenterHeal({
        speciesMap: data.speciesMap,
        includePcBox: centerIncludePcBox,
        rechargeKeyStone: centerRechargeKeyStone,
      });
      const msg = `🏥 ${res.summaryIt}`;
      setCenterNotice({ ok: true, text: msg });
      setOutOfCombatNotice(msg);
      appendCombatLog('info', msg);
    }
  };

  const handleAddEgg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (eggBusy) return;
    const trimmedSpeciesId = eggSpeciesId.trim() || undefined;
    const linkedSpecies = trimmedSpeciesId
      ? data.speciesMap[trimmedSpeciesId]
      : undefined;
    const label =
      eggLabel.trim() ||
      (linkedSpecies ? `Uovo di ${linkedSpecies.name}` : 'Uovo Misterioso');
    const totalDays = Math.min(60, Math.max(1, Math.trunc(eggTotalDays) || 5));
    const notes = eggNotes.trim() || undefined;

    if (isLive) {
      if (!roomPlayerId) return;
      setEggBusy(true);
      try {
        const created = await addRoomEgg(roomPlayerId, {
          label,
          speciesId: trimmedSpeciesId,
          totalDays,
          notes,
        });
        if (created) {
          setEggNotice({
            ok: true,
            text: `🥚 "${created.label}" aggiunto (${created.daysRemaining}g alla schiusa).`,
          });
          setEggLabel('');
          setEggSpeciesId('');
          setEggSpeciesPickerOpen(false);
          setEggTotalDays(5);
          setEggTotalDaysDraft('5');
          setEggNotes('');
          setAddEggFormOpen(false);
          setEggsPanelOpen(true);
        } else {
          setEggNotice({
            ok: false,
            text: 'Impossibile aggiungere l’uovo nella Stanza Live.',
          });
        }
      } finally {
        setEggBusy(false);
      }
    } else {
      const created = addLocalEgg({
        label,
        speciesId: trimmedSpeciesId,
        totalDays,
        notes,
      });
      setEggNotice({
        ok: true,
        text: `🥚 "${created.label}" aggiunto (${created.daysRemaining}g alla schiusa).`,
      });
      setEggLabel('');
      setEggSpeciesId('');
      setEggSpeciesPickerOpen(false);
      setEggTotalDays(5);
      setEggTotalDaysDraft('5');
      setEggNotes('');
      setAddEggFormOpen(false);
      setEggsPanelOpen(true);
    }
  };

  const handleAdjustEggDays = async (eggId: string, delta: number) => {
    if (eggBusy) return;
    if (isLive) {
      if (!roomPlayerId) return;
      setEggBusy(true);
      try {
        const res = await adjustRoomEggDays(roomPlayerId, eggId, delta);
        if (!res.ok) {
          setEggNotice({
            ok: false,
            text:
              res.reason ??
              'Impossibile aggiornare i giorni dell’uovo nella Stanza Live.',
          });
        }
      } finally {
        setEggBusy(false);
      }
      return;
    }
    const safeDelta = Math.trunc(delta);
    const nextEggs = eggs.map((egg) => {
      if (egg.id !== eggId) return egg;
      const nextDays = Math.min(60, Math.max(0, egg.daysRemaining + safeDelta));
      const nextTotal = Math.min(60, Math.max(egg.totalDays, nextDays, 1));
      return {
        ...egg,
        daysRemaining: nextDays,
        totalDays: nextTotal,
      };
    });
    updateTrainer({ eggs: nextEggs });
  };

  const handleCampRest = async () => {
    if (campRestBusy || team.length === 0) return;
    if (isLive) {
      if (!roomPlayerId) return;
      setCampRestBusy(true);
      try {
        const res = await runRoomGroupRest([roomPlayerId], data.speciesMap, {
          mode: 'camp',
          consumeFood: consumeCampFood,
        });
        if (res.affectedCount > 0) {
          const foodText =
            res.totalFoodConsumed > 0
              ? ` · consumat${res.totalFoodConsumed === 1 ? 'a' : 'e'} ${res.totalFoodConsumed} razion${res.totalFoodConsumed === 1 ? 'e' : 'i'} di Cibo Pokémon`
              : '';
          const msg = `🏕️ Riposo al Campo completato in Stanza Live: squadra recuperata e Pietrachiave 10/10${foodText}.`;
          setOutOfCombatNotice(msg);
          void appendRoomLog('info', msg);
        } else {
          setOutOfCombatNotice(
            'Impossibile completare il Riposo al Campo nella Stanza Live.',
          );
        }
      } finally {
        setCampRestBusy(false);
      }
      return;
    }
    const res = runCampRest(
      trainer,
      team,
      data.speciesMap,
      activeDefenseMode,
      consumeCampFood,
    );
    updateTrainer(res.updatedTrainer);
    for (const p of res.updatedTeam) {
      updatePokemon(p.instanceId, p);
    }
    setOutOfCombatNotice(res.summaryText);
    appendCombatLog('info', res.summaryText);
  };

  const handleRemoveEgg = async (egg: PokemonEgg) => {
    if (eggBusy) return;
    if (isLive) {
      if (!roomPlayerId) return;
      setEggBusy(true);
      try {
        const ok = await removeRoomEgg(roomPlayerId, egg.id);
        if (ok) {
          if (hatchingEggId === egg.id) setHatchingEggId(null);
          setEggNotice({
            ok: true,
            text: `Uovo "${egg.label}" rimosso.`,
          });
        } else {
          setEggNotice({
            ok: false,
            text: 'Impossibile rimuovere l’uovo nella Stanza Live.',
          });
        }
      } finally {
        setEggBusy(false);
      }
    } else {
      removeLocalEgg(egg.id);
      if (hatchingEggId === egg.id) setHatchingEggId(null);
      setEggNotice({
        ok: true,
        text: `Uovo "${egg.label}" rimosso.`,
      });
    }
  };

  const handleExecuteHatch = async (
    egg: PokemonEgg,
    species: PokemonSpecies,
  ) => {
    if (eggBusy) return;
    if (isLive) {
      if (!roomPlayerId) return;
      setEggBusy(true);
      try {
        const res = await hatchRoomEgg(
          roomPlayerId,
          egg.id,
          species,
          data.movesMap,
        );
        if (res.ok) {
          const destLabel =
            res.destination === 'sent_to_pc'
              ? 'Box PC (squadra piena)'
              : 'Squadra';
          const msg = `🐣 ${egg.label} si è schiuso! È nato ${species.name} → aggiunto in ${destLabel} e registrato nel Pokédex.`;
          setEggNotice({ ok: true, text: msg });
          setHatchingEggId(null);
        } else {
          setEggNotice({
            ok: false,
            text: res.reason ?? 'Impossibile schiudere l’uovo.',
          });
        }
      } finally {
        setEggBusy(false);
      }
    } else {
      const res = hatchLocalEgg(egg.id, species, data.movesMap);
      if (res.ok) {
        const destLabel =
          res.destination === 'sent_to_pc'
            ? 'Box PC (squadra piena)'
            : 'Squadra';
        const msg = `🐣 ${egg.label} si è schiuso! È nato ${species.name} → aggiunto in ${destLabel} e registrato nel Pokédex.`;
        setEggNotice({ ok: true, text: msg });
        setHatchingEggId(null);
        appendCombatLog('info', msg);
      } else {
        setEggNotice({
          ok: false,
          text: res.reason ?? 'Impossibile schiudere l’uovo.',
        });
      }
    }
  };

  const handleStartHatchEgg = (egg: PokemonEgg) => {
    const knownSpecies = egg.speciesId
      ? data.speciesMap[egg.speciesId]
      : undefined;
    if (knownSpecies) {
      void handleExecuteHatch(egg, knownSpecies);
      return;
    }
    setHatchingEggId(egg.id);
    setHatchSpeciesId(data.pokedex[0]?.id ?? 'bulbasaur');
  };

  const derived = useMemo(() => {
    if (!selectedPokemon || !selectedSpecies) return null;
    return calculateDerivedStats(
      selectedPokemon,
      selectedSpecies,
      activeDefenseMode,
    );
  }, [selectedPokemon, selectedSpecies, activeDefenseMode]);

  const spending = useMemo(() => {
    if (!selectedPokemon || !selectedSpecies) return null;
    return getSpentPoints(selectedPokemon, selectedSpecies);
  }, [selectedPokemon, selectedSpecies]);

  const handleChangeAttr = (key: PhysicalAttributeKey, delta: number) => {
    if (!selectedPokemon || !selectedSpecies || !spending) return;
    const minVal = getEffectiveAttributeMin(
      selectedPokemon,
      selectedSpecies,
      key,
    );
    const maxVal = getEffectiveAttributeMax(
      selectedSpecies,
      selectedPokemon.rank,
      key,
    );
    const curVal = selectedPokemon.attributes[key];
    const nextVal = curVal + delta;
    if (nextVal < minVal || nextVal > maxVal) return;
    if (delta > 0 && spending.attributePointsRemaining <= 0) return;

    updatePokemon(selectedPokemon.instanceId, (prev) => {
      const updated: PokemonInstance = {
        ...prev,
        attributes: {
          ...prev.attributes,
          [key]: nextVal,
        },
      };
      const oldStats = calculateDerivedStats(
        prev,
        selectedSpecies,
        activeDefenseMode,
      );
      const newStats = calculateDerivedStats(
        updated,
        selectedSpecies,
        activeDefenseMode,
      );
      if (newStats.maxHp > oldStats.maxHp) {
        updated.currentHp = Math.min(
          newStats.maxHp,
          prev.currentHp + (newStats.maxHp - oldStats.maxHp),
        );
      } else {
        updated.currentHp = Math.min(newStats.maxHp, prev.currentHp);
      }
      if (newStats.maxWill > oldStats.maxWill) {
        updated.currentWill = Math.min(
          newStats.maxWill,
          prev.currentWill + (newStats.maxWill - oldStats.maxWill),
        );
      } else {
        updated.currentWill = Math.min(newStats.maxWill, prev.currentWill);
      }
      return updated;
    });
  };

  const handleChangeSocial = (key: SocialAttributeKey, delta: number) => {
    if (!selectedPokemon || !spending) return;
    const curVal = selectedPokemon.socialAttributes?.[key] ?? 1;
    const nextVal = curVal + delta;
    if (nextVal < 1 || nextVal > 5) return;
    if (delta > 0 && spending.socialPointsRemaining <= 0) return;

    updatePokemon(selectedPokemon.instanceId, (prev) => ({
      ...prev,
      socialAttributes: {
        ...(prev.socialAttributes ?? {
          tough: 1,
          cool: 1,
          beauty: 1,
          cute: 1,
          clever: 1,
        }),
        [key]: nextVal,
      },
    }));
  };

  const handleChangeSkill = (key: PokemonSkillKey, delta: number) => {
    if (!selectedPokemon || !spending) return;
    const curVal = selectedPokemon.skills?.[key] ?? 0;
    const nextVal = curVal + delta;
    if (nextVal < 0 || nextVal > spending.skillLimit) return;
    if (delta > 0 && spending.skillPointsRemaining <= 0) return;

    updatePokemon(selectedPokemon.instanceId, (prev) => ({
      ...prev,
      skills: {
        ...(prev.skills ?? {}),
        [key]: nextVal,
      },
    }));
  };

  const handleRankUp = () => {
    if (!selectedPokemon || !selectedSpecies) return;
    const nextRank = getNextRank(selectedPokemon.rank);
    if (!nextRank) return;
    const tpCost = (RANK_CONFIGS[nextRank] ?? RANK_CONFIGS.starter).rankUpTpCost;
    if (spendTpOnRankUp && selectedPokemon.trainingPoints < tpCost) return;

    const result = rankUpPokemon(
      selectedPokemon,
      selectedSpecies,
      activeDefenseMode,
      { spendTp: spendTpOnRankUp },
    );
    updatePokemon(selectedPokemon.instanceId, result.updatedPokemon);
    setRankUpBanner(result);
  };

  const handleToggleMove = (moveId: string) => {
    if (!selectedPokemon || !derived) return;
    setOvercomeError(null);
    const knownMoveIds = selectedPokemon.knownMoveIds ?? [];
    const knows = knownMoveIds.includes(moveId);
    if (knows) {
      updatePokemon(selectedPokemon.instanceId, (prev) => {
        const nextKnown = (prev.knownMoveIds ?? []).filter(
          (id) => id !== moveId,
        );
        if (prev.overcomeLimitMoveId === moveId) {
          const nextPrev = {
            ...prev,
            knownMoveIds: nextKnown,
          };
          delete nextPrev.overcomeLimitMoveId;
          return nextPrev;
        }
        return {
          ...prev,
          knownMoveIds: nextKnown,
        };
      });
    } else {
      if (moveMode === 'all' && !isMasterControl) return;
      if (knownMoveIds.length >= derived.maxKnownMoves) return;
      updatePokemon(selectedPokemon.instanceId, (prev) => {
        const currentIds = prev.knownMoveIds ?? [];
        if (currentIds.includes(moveId)) return prev;
        return {
          ...prev,
          knownMoveIds: [...currentIds, moveId],
        };
      });
    }
  };

  const handleLearnOvercomeLimits = (moveId: string, moveRank: RankId) => {
    if (!selectedPokemon || !selectedSpecies) return;
    if ((selectedPokemon.knownMoveIds ?? []).includes(moveId)) return;
    const res = learnMoveOvercomeLimits(
      selectedPokemon,
      selectedSpecies,
      moveId,
      moveRank,
      { spendTp: true },
    );
    if (!res.ok) {
      setOvercomeError(res.reasonIt);
      return;
    }
    setOvercomeError(null);
    updatePokemon(selectedPokemon.instanceId, res.updatedPokemon);
    setProgressionNotice(
      `${selectedPokemon.nickname} ha Superato i Limiti e imparato ${
        data.movesMap[moveId]?.nameIt ?? moveId
      } (−${res.tpSpent} PA)!`,
    );
  };

  const ownedVitamins = useMemo(
    () =>
      data.items.filter(
        (it) =>
          (it.category === 'vitamin' ||
            Boolean(it.vitaminAttribute ?? it.heldEffect?.vitaminAttribute)) &&
          getInventoryCount(normalizedTrainer, it.id) > 0,
      ),
    [data.items, normalizedTrainer],
  );

  const selectedVitaminsUsed = selectedPokemon
    ? getTotalVitaminsUsed(selectedPokemon)
    : 0;

  const handleQuickUseVitamin = async (item: ItemData) => {
    if (!selectedPokemon || !selectedSpecies || vitaminBusy) return;
    const allowOverride = effectiveMasterVitaminOverride;
    if (isLive) {
      setVitaminBusy(true);
      try {
        const res = await applyRoomVitaminOnPokemon({
          targetPlayerId: roomPlayerId,
          pokemonId: selectedPokemon.instanceId,
          item,
          species: selectedSpecies,
          defenseMode: activeDefenseMode,
          allowMasterOverride: allowOverride,
          consumeFromBag: true,
        });
        setProgressionNotice(res.messageIt);
      } finally {
        setVitaminBusy(false);
      }
    } else {
      const res = applyVitaminOnPokemon({
        pokemonId: selectedPokemon.instanceId,
        item,
        species: selectedSpecies,
        allowMasterOverride: allowOverride,
        consumeFromBag: true,
      });
      setProgressionNotice(res.messageIt);
    }
  };

  const evolutionCandidates = useMemo(
    () =>
      selectedSpecies
        ? findEvolutionCandidates(selectedSpecies, data.pokedex)
        : [],
    [selectedSpecies, data.pokedex],
  );

  const evolutionItemStatus = useMemo(
    () =>
      selectedPokemon && selectedSpecies
        ? resolveTargetEvolutionItemStatus(
            selectedPokemon,
            selectedSpecies,
            evolveTargetId,
            normalizedTrainer.inventory,
            data.itemsMap,
          )
        : null,
    [
      selectedPokemon,
      selectedSpecies,
      evolveTargetId,
      normalizedTrainer.inventory,
      data.itemsMap,
    ],
  );

  const handleSelectEvolveTarget = (nextTargetId: string) => {
    setEvolveTargetId(nextTargetId);
    if (!selectedPokemon || !selectedSpecies) return;
    const nextItemStatus = resolveTargetEvolutionItemStatus(
      selectedPokemon,
      selectedSpecies,
      nextTargetId,
      normalizedTrainer.inventory,
      data.itemsMap,
    );
    setEvolveConsumeItem(
      Boolean(
        nextItemStatus.consumeHeldItem || nextItemStatus.consumeInventoryItemId,
      ),
    );
  };

  const handleOpenEvolveModal = () => {
    if (!selectedPokemon || !selectedSpecies) return;
    const info = parseEvolutionInfo(selectedSpecies);
    const firstCand = evolutionCandidates[0] ?? selectedSpecies;
    const itemStatus = resolveTargetEvolutionItemStatus(
      selectedPokemon,
      selectedSpecies,
      firstCand.id,
      normalizedTrainer.inventory,
      data.itemsMap,
    );
    const suggestedCost = Math.min(100, Math.max(0, Math.trunc(info.suggestedTpCost)));
    setEvolveTargetId(firstCand.id);
    setEvolveTpCost(suggestedCost);
    setEvolveTpCostDraft(String(suggestedCost));
    setEvolveFreeRetrain(false);
    setEvolveConsumeItem(
      Boolean(itemStatus.consumeHeldItem || itemStatus.consumeInventoryItemId),
    );
    setEvolveModalOpen(true);
  };

  const handleConfirmEvolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPokemon || !selectedSpecies || evolveBusy) return;
    const nextSpecies = data.speciesMap[evolveTargetId];
    if (!nextSpecies || nextSpecies.id === selectedSpecies.id) return;
    const clampedTpCost = Math.min(100, Math.max(0, Math.trunc(evolveTpCost)));

    const consumeHeldItem = Boolean(
      evolveConsumeItem && evolutionItemStatus?.consumeHeldItem,
    );
    const consumeInventoryItemId =
      evolveConsumeItem && !consumeHeldItem
        ? (evolutionItemStatus?.consumeInventoryItemId ?? null)
        : null;

    if (isLive) {
      setEvolveBusy(true);
      try {
        const res = await evolveRoomPokemon({
          targetPlayerId: roomPlayerId,
          pokemonId: selectedPokemon.instanceId,
          oldSpecies: selectedSpecies,
          newSpecies: nextSpecies,
          defenseMode: activeDefenseMode,
          tpCost: clampedTpCost,
          freeRetrain: evolveFreeRetrain,
          consumeHeldItem,
          consumeInventoryItemId,
        });
        if (res.ok) {
          setEvolveModalOpen(false);
        }
        setProgressionNotice(res.messageIt);
      } finally {
        setEvolveBusy(false);
      }
    } else {
      const res = evolveTeamPokemon({
        pokemonId: selectedPokemon.instanceId,
        oldSpecies: selectedSpecies,
        newSpecies: nextSpecies,
        tpCost: clampedTpCost,
        freeRetrain: evolveFreeRetrain,
        consumeHeldItem,
        consumeInventoryItemId,
      });
      if (res.ok) {
        setEvolveModalOpen(false);
      }
      setProgressionNotice(res.messageIt);
    }
  };

  const handleOneClickStoneEvolve = async (
    targetSpecies: PokemonSpecies,
    stoneItemId: string,
  ) => {
    if (!selectedPokemon || !selectedSpecies || evolveBusy) return;
    const isHeldStone =
      normalizeEvolutionItemKey(selectedPokemon.heldItem) ===
      normalizeEvolutionItemKey(stoneItemId);
    if (!isHeldStone && getInventoryCount(normalizedTrainer, stoneItemId) <= 0) {
      setProgressionNotice(
        `Nessun ${data.itemsMap[stoneItemId]?.nameIt ?? stoneItemId} disponibile nello Zaino.`,
      );
      return;
    }

    if (isLive) {
      setEvolveBusy(true);
      try {
        const res = await evolveRoomPokemon({
          targetPlayerId: roomPlayerId,
          pokemonId: selectedPokemon.instanceId,
          oldSpecies: selectedSpecies,
          newSpecies: targetSpecies,
          defenseMode: activeDefenseMode,
          tpCost: 0,
          freeRetrain: false,
          consumeHeldItem: isHeldStone,
          consumeInventoryItemId: isHeldStone ? null : stoneItemId,
        });
        if (res.ok) {
          setEvolveModalOpen(false);
        }
        setProgressionNotice(res.messageIt);
      } finally {
        setEvolveBusy(false);
      }
    } else {
      const res = evolveTeamPokemon({
        pokemonId: selectedPokemon.instanceId,
        oldSpecies: selectedSpecies,
        newSpecies: targetSpecies,
        tpCost: 0,
        freeRetrain: false,
        consumeHeldItem: isHeldStone,
        consumeInventoryItemId: isHeldStone ? null : stoneItemId,
      });
      if (res.ok) {
        setEvolveModalOpen(false);
      }
      setProgressionNotice(res.messageIt);
    }
  };

  const handleDepositToBox = async (instanceId: string, nickname: string) => {
    if (pcBoxBusy) return;
    if (team.length <= 1) {
      setPcBoxNotice({
        ok: false,
        text: 'Devi mantenere almeno 1 Pokémon in squadra.',
      });
      return;
    }
    if (activeArenaInstanceIds.has(instanceId)) {
      setPcBoxNotice({
        ok: false,
        text: `${nickname} è attualmente in campo in Arena e non può essere depositato.`,
      });
      return;
    }
    setPcBoxBusy(true);
    try {
      const res = isLive
        ? await depositRoomPokemonToPcBox(instanceId)
        : depositPokemonToPcBox(instanceId);
      if (!res.ok) {
        setPcBoxNotice({
          ok: false,
          text: res.reason ?? 'Impossibile depositare nel Box PC.',
        });
      } else {
        setPcBoxNotice({
          ok: true,
          text: `${nickname} depositato nel Box PC.`,
        });
        setProgressionNotice(`${nickname} depositato nel Box PC.`);
      }
    } finally {
      setPcBoxBusy(false);
    }
  };

  const handleWithdrawFromBox = async (
    instanceId: string,
    nickname: string,
  ) => {
    if (pcBoxBusy) return;
    setPcBoxBusy(true);
    try {
      const res = isLive
        ? await withdrawRoomPokemonFromPcBox(instanceId)
        : withdrawPokemonFromPcBox(instanceId);
      if (!res.ok) {
        setPcBoxNotice({
          ok: false,
          text: res.reason ?? 'Impossibile ritirare il Pokémon.',
        });
      } else {
        setPcBoxNotice({
          ok: true,
          text: `${nickname} ritirato in squadra!`,
        });
      }
    } finally {
      setPcBoxBusy(false);
    }
  };

  const handleSwapWithBox = async (
    teamInstanceId: string,
    boxInstanceId: string,
    teamNickname: string,
    boxNickname: string,
  ) => {
    if (pcBoxBusy) return;
    if (activeArenaInstanceIds.has(teamInstanceId)) {
      setPcBoxNotice({
        ok: false,
        text: `${teamNickname} è in campo in Arena e non può essere scambiato.`,
      });
      return;
    }
    setPcBoxBusy(true);
    try {
      const res = isLive
        ? await swapRoomTeamWithPcBox(teamInstanceId, boxInstanceId)
        : swapTeamAndPcBox(teamInstanceId, boxInstanceId);
      if (!res.ok) {
        setPcBoxNotice({
          ok: false,
          text: res.reason ?? 'Scambio non riuscito.',
        });
      } else {
        setSwapTargetBoxId(null);
        setPcBoxNotice({
          ok: true,
          text: `${boxNickname} entra in squadra al posto di ${teamNickname}.`,
        });
      }
    } finally {
      setPcBoxBusy(false);
    }
  };

  const handleReleaseFromBox = async (
    instanceId: string,
    nickname: string,
  ) => {
    if (pcBoxBusy) return;
    setPcBoxBusy(true);
    try {
      if (isLive) {
        const res = await removeRoomPcBoxPokemon(instanceId);
        if (!res.ok) {
          setPcBoxNotice({
            ok: false,
            text:
              res.reason ??
              `Impossibile rilasciare ${nickname} dal Box PC nella Stanza Live.`,
          });
          return;
        }
      } else {
        removePokemonFromBox(instanceId);
      }
      setConfirmReleaseBoxId(null);
      setPcBoxNotice({
        ok: true,
        text: `${nickname} rilasciato dal Box PC.`,
      });
    } finally {
      setPcBoxBusy(false);
    }
  };

  const handleRetrain = (spendTp: boolean) => {
    if (!selectedPokemon || !selectedSpecies) return;
    const cost = getRetrainTpCost(selectedPokemon.rank);
    if (spendTp && selectedPokemon.trainingPoints < cost) return;
    const res = retrainPokemon(
      selectedPokemon,
      selectedSpecies,
      activeDefenseMode,
      {
        spendTp,
      },
    );
    updatePokemon(selectedPokemon.instanceId, res.updatedPokemon);
    setProgressionNotice(
      `${selectedPokemon.nickname} riallenato${
        res.tpSpent > 0 ? ` (−${res.tpSpent} PA)` : ' (gratuito)'
      }: ora puoi ridistribuire tutti i punti di Rango!${
        res.excessMovesCount > 0
          ? ` Attenzione: dimentica ${res.excessMovesCount} mosse in eccesso (limite ${res.newMaxMoves}).`
          : ''
      }`,
    );
  };

  const handleInflictStatus = () => {
    if (!selectedPokemon || !selectedSpecies) return;
    const res = inflictStatus(selectedPokemon, selectedSpecies, statusToAdd);
    if (res.blockedReason) {
      setStatusFeedback(res.blockedReason);
      return;
    }
    updatePokemon(selectedPokemon.instanceId, res.updatedPokemon);
    setStatusFeedback(
      res.immediateDamage > 0
        ? `Applicato ${STATUS_LABELS_IT[res.appliedId!]} (−${res.immediateDamage} PS immediati).`
        : `Applicato ${STATUS_LABELS_IT[res.appliedId!]}.`,
    );
  };

  const nextRankId = selectedPokemon ? getNextRank(selectedPokemon.rank) : null;
  const nextRankConfig = nextRankId
    ? (RANK_CONFIGS[nextRankId] ?? RANK_CONFIGS.starter)
    : null;
  const isDisobedient = selectedPokemon
    ? getRankIndex(selectedPokemon.rank) > getRankIndex(trainer.rank)
    : false;

  const moveTypeOptions = useMemo(() => {
    return (Object.keys(data.typeChart) as PokemonType[]).sort((a, b) =>
      (data.typeChart[a]?.nameIt ?? a).localeCompare(
        data.typeChart[b]?.nameIt ?? b,
        'it',
      ),
    );
  }, [data.typeChart]);

  const speciesLearnsetRankMap = useMemo(() => {
    const map: Record<string, RankId> = {};
    if (!selectedSpecies) return map;
    for (const entry of selectedSpecies.learnset) {
      map[entry.moveId] = entry.rank;
    }
    return map;
  }, [selectedSpecies]);

  const filteredMoves = useMemo(() => {
    if (!selectedPokemon || !selectedSpecies) return [];

    const learnableSet = new Set(
      getLearnableMovesForRank(selectedSpecies, selectedPokemon.rank),
    );
    const q = deferredMoveQuery.trim().toLowerCase();

    const baseList: Array<{
      move: MoveData;
      rank: RankId | null;
      unlocked: boolean;
      isCurrentRank: boolean;
    }> = [];

    if (moveMode === 'species') {
      for (const entry of selectedSpecies.learnset) {
        const move = data.movesMap[entry.moveId];
        if (!move) continue;
        baseList.push({
          move,
          rank: entry.rank,
          unlocked: learnableSet.has(entry.moveId),
          isCurrentRank: entry.rank === selectedPokemon.rank,
        });
      }
    } else {
      for (const move of data.moves) {
        const learnRank = speciesLearnsetRankMap[move.id] ?? null;
        baseList.push({
          move,
          rank: learnRank,
          unlocked: true,
          isCurrentRank: learnRank === selectedPokemon.rank,
        });
      }
    }

    return baseList.filter(({ move, rank }) => {
      if (moveTypeFilter && move.type !== moveTypeFilter) return false;
      if (moveCategoryFilter && move.category !== moveCategoryFilter)
        return false;
      if (moveMode === 'species' && moveRankFilter && rank !== moveRankFilter)
        return false;
      if (q) {
        const match =
          move.nameIt.toLowerCase().includes(q) ||
          move.name.toLowerCase().includes(q) ||
          move.effectIt.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [
    data.moves,
    data.movesMap,
    deferredMoveQuery,
    moveCategoryFilter,
    moveMode,
    moveRankFilter,
    moveTypeFilter,
    selectedPokemon,
    selectedSpecies,
    speciesLearnsetRankMap,
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display flex items-center gap-2 text-2xl font-bold tracking-tight text-[var(--pr-text)]">
            <PokeballIcon
              size={22}
              className="shrink-0 text-[var(--pr-accent-crimson)]"
            />
            <span>Squadra &amp; Schede Pokémon</span>
          </h1>
          <p className="text-sm text-[var(--pr-text-muted)]">
            Gestisci la tua squadra (max 6), distribuisci i punti nel rispetto
            dei limiti di specie e sali di Rango in un clic.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-stretch overflow-hidden rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/12">
            <button
              type="button"
              disabled={centerBusy || (team.length === 0 && (!centerIncludePcBox || box.length === 0))}
              onClick={() => void handlePokemonCenterHeal()}
              className="inline-flex min-h-10 items-center gap-1.5 px-3 py-2 text-sm font-semibold text-[var(--pr-accent-emerald)] transition-colors hover:bg-[var(--pr-accent-emerald)]/20 disabled:cursor-not-allowed disabled:opacity-50"
              title="Cura al 100% PS, PV, stati alterati e Danni Letali"
            >
              <HpHeartIcon size={15} className="shrink-0" />
              <span>{centerBusy ? 'Cura in corso...' : 'Centro Pokémon'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCenterOptionsOpen((prev) => !prev)}
              aria-expanded={centerOptionsOpen}
              aria-label="Opzioni Centro Pokémon"
              title="Opzioni Centro Pokémon (Box PC e Pietrachiave)"
              className="inline-flex min-h-10 items-center border-l border-[var(--pr-accent-emerald)]/35 px-2.5 text-[var(--pr-accent-emerald)] transition-colors hover:bg-[var(--pr-accent-emerald)]/20"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenAddModal}
            disabled={team.length >= 6 || isPokedexAddLocked}
            title={
              isPokedexAddLocked
                ? 'Aggiunta manuale dal Pokédex bloccata dal Master in questa Stanza Live'
                : undefined
            }
            className="pr-btn-primary min-h-10 text-sm"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>
              {isPokedexAddLocked
                ? `🔒 Pokédex bloccato (${team.length}/6)`
                : `Aggiungi dal Pokédex (${team.length}/6)`}
            </span>
          </button>
        </div>
      </div>

      {isPokedexAddLocked && (
        <div
          role="status"
          className="rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-4 py-2.5 text-xs font-medium text-[var(--pr-text)]"
        >
          🔒 Aggiunta manuale dal Pokédex bloccata dal Master in questa Stanza
          Live — ottieni nuovi Pokémon tramite Cattura o Regalo del Master.
        </div>
      )}

      {/* Centro Pokémon mini-popover opzioni + micro-indicatori fuori lotta */}
      {(centerOptionsOpen ||
        centerNotice ||
        injuredPokemonCount > 0 ||
        readyEggsCount > 0) && (
        <div className="space-y-2">
          {centerOptionsOpen && (
            <div className="pr-card flex flex-wrap items-center justify-between gap-3 border-[var(--pr-accent-emerald)]/40 px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={centerIncludePcBox}
                    onChange={(e) => setCenterIncludePcBox(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-emerald-500"
                  />
                  <span>Includi Box PC ({box.length})</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={centerRechargeKeyStone}
                    onChange={(e) =>
                      setCenterRechargeKeyStone(e.target.checked)
                    }
                    className="h-3.5 w-3.5 rounded accent-emerald-500"
                  />
                  <span>Ricarica Pietrachiave 10/10</span>
                </label>
              </div>
              <button
                type="button"
                disabled={
                  centerBusy ||
                  (team.length === 0 && (!centerIncludePcBox || box.length === 0))
                }
                onClick={() => void handlePokemonCenterHeal()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-3 py-1.5 font-semibold text-[var(--pr-accent-emerald)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-50"
              >
                <HpHeartIcon size={13} className="shrink-0" />
                <span>Cura ora (1-clic)</span>
              </button>
            </div>
          )}

          {(injuredPokemonCount > 0 || readyEggsCount > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {injuredPokemonCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-accent-crimson)]/12 px-2.5 py-1 text-xs font-medium text-[var(--pr-accent-crimson)]">
                  <HpHeartIcon size={13} className="shrink-0" />
                  <span>
                    {injuredPokemonCount} Pokémon ferit
                    {injuredPokemonCount === 1 ? 'o' : 'i'} — usa Centro Pokémon
                    o Prova Medicina in Navbar
                  </span>
                </span>
              )}
              {readyEggsCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveSubTab('uova');
                    setEggsPanelOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-gold)] transition-colors hover:bg-[var(--pr-accent-gold)]/25"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {readyEggsCount}{' '}
                    {readyEggsCount === 1 ? 'Uovo pronto!' : 'Uova pronte!'}
                  </span>
                </button>
              )}
            </div>
          )}

          {centerNotice && (
            <div
              role="status"
              className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs ${
                centerNotice.ok
                  ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/12 text-[var(--pr-text)]'
                  : 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 text-[var(--pr-accent-crimson)]'
              }`}
            >
              <span>{centerNotice.text}</span>
              <button
                type="button"
                onClick={() => setCenterNotice(null)}
                aria-label="Chiudi avviso Centro Pokémon"
                className="rounded p-0.5 opacity-75 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Pill Sub-tabs principali di TeamTab */}
      <div
        role="tablist"
        aria-label="Sezioni Squadra Pokémon"
        className="flex items-center gap-2 overflow-x-auto pb-1"
      >
        <button
          ref={(el) => {
            subTabRefs.current[0] = el;
          }}
          type="button"
          role="tab"
          id={`${subTabsBaseId}-tab-squadra`}
          aria-selected={effectiveSubTab === 'squadra'}
          aria-controls={`${subTabsBaseId}-panel-squadra`}
          tabIndex={effectiveSubTab === 'squadra' ? 0 : -1}
          onClick={() => setActiveSubTab('squadra')}
          onKeyDown={(e) => handleSubTabKeyDown(e, 'squadra')}
          className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
            effectiveSubTab === 'squadra'
              ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-[var(--pr-on-accent)]'
              : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
          }`}
        >
          <PokeballIcon size={14} className="shrink-0" />
          <span>Squadra</span>
          <span
            className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
              effectiveSubTab === 'squadra'
                ? 'bg-white/20 text-[var(--pr-on-accent)]'
                : 'bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
            }`}
          >
            {team.length}/6
          </span>
        </button>

        <button
          ref={(el) => {
            subTabRefs.current[1] = el;
          }}
          type="button"
          role="tab"
          id={`${subTabsBaseId}-tab-box`}
          aria-selected={effectiveSubTab === 'box'}
          aria-controls={`${subTabsBaseId}-panel-box`}
          tabIndex={effectiveSubTab === 'box' ? 0 : -1}
          onClick={() => setActiveSubTab('box')}
          onKeyDown={(e) => handleSubTabKeyDown(e, 'box')}
          className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
            effectiveSubTab === 'box'
              ? 'border-[var(--pr-accent-sky)] bg-[var(--pr-accent-sky)] text-[var(--pr-on-sky)]'
              : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
          }`}
        >
          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Box PC</span>
          <span
            className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
              effectiveSubTab === 'box'
                ? 'bg-white/20 text-[var(--pr-on-sky)]'
                : 'bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
            }`}
          >
            {box.length}
          </span>
        </button>

        <button
          ref={(el) => {
            subTabRefs.current[2] = el;
          }}
          type="button"
          role="tab"
          id={`${subTabsBaseId}-tab-uova`}
          aria-selected={effectiveSubTab === 'uova'}
          aria-controls={`${subTabsBaseId}-panel-uova`}
          tabIndex={effectiveSubTab === 'uova' ? 0 : -1}
          onClick={() => setActiveSubTab('uova')}
          onKeyDown={(e) => handleSubTabKeyDown(e, 'uova')}
          className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
            effectiveSubTab === 'uova'
              ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] text-slate-950'
              : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Uova &amp; Pensione</span>
          <span
            className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
              effectiveSubTab === 'uova'
                ? 'bg-black/15 text-slate-950'
                : readyEggsCount > 0
                  ? 'bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]'
                  : 'bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
            }`}
          >
            {readyEggsCount > 0 ? `${readyEggsCount} pronte` : eggs.length}
          </span>
        </button>

        {isLive && (
          <button
            ref={(el) => {
              subTabRefs.current[3] = el;
            }}
            type="button"
            role="tab"
            id={`${subTabsBaseId}-tab-compagni`}
            aria-selected={effectiveSubTab === 'compagni'}
            aria-controls={`${subTabsBaseId}-panel-compagni`}
            tabIndex={effectiveSubTab === 'compagni' ? 0 : -1}
            onClick={() => setActiveSubTab('compagni')}
            onKeyDown={(e) => handleSubTabKeyDown(e, 'compagni')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
              effectiveSubTab === 'compagni'
                ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
            }`}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Compagni Live</span>
            <span
              className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
                effectiveSubTab === 'compagni'
                  ? 'bg-white/20 text-[var(--pr-on-emerald)]'
                  : 'bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
              }`}
            >
              {otherParticipants.length}
            </span>
          </button>
        )}
      </div>

      <div
        role="tabpanel"
        id={`${subTabsBaseId}-panel-${effectiveSubTab}`}
        aria-labelledby={`${subTabsBaseId}-tab-${effectiveSubTab}`}
        className="space-y-6"
      >
      {/* Team Roster Strip */}
      {effectiveSubTab === 'squadra' && (
      <section aria-label="Elenco squadra attiva">
        {team.length === 0 ? (
          <div className="pr-card border-dashed border-[var(--pr-border-strong)] p-8 text-center">
            <PokeballIcon
              size={34}
              className="mx-auto mb-3 text-[var(--pr-accent-crimson)] opacity-85"
            />
            <p className="text-sm text-[var(--pr-text-muted)]">
              {isPokedexAddLocked
                ? 'Nessun Pokémon in squadra. 🔒 Aggiunta manuale dal Pokédex bloccata dal Master in questa Stanza Live — ottieni nuovi Pokémon tramite Cattura o Regalo del Master.'
                : "Nessun Pokémon in squadra. Aggiungi un compagno dal Pokédex o catturane uno nell'Arena."}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleOpenAddModal}
                disabled={isPokedexAddLocked}
                className="pr-btn-primary min-h-11 text-sm"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isPokedexAddLocked
                    ? '🔒 Aggiunta Pokédex bloccata'
                    : 'Scegli Primo Pokémon'}
                </span>
              </button>
              {uiRole === 'player' && (
                <button
                  type="button"
                  onClick={() => setRoomDialogOpen(true)}
                  className="pr-btn-secondary min-h-11 text-sm"
                >
                  <Radio className="h-4 w-4 text-[var(--pr-accent-emerald)]" aria-hidden="true" />
                  <span>Entra in una Stanza Live</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {team.map((pkmn) => {
              const sp = data.speciesMap[pkmn.speciesId];
              if (!sp) return null;
              const stats = calculateDerivedStats(pkmn, sp, activeDefenseMode);
              const isSelected = selectedPokemon?.instanceId === pkmn.instanceId;
              const readiness = evolutionReadinessById[pkmn.instanceId];
              const hpPct =
                stats.maxHp > 0
                  ? Math.min(100, Math.max(0, Math.round((pkmn.currentHp / stats.maxHp) * 100)))
                  : 0;

              return (
                <button
                  key={pkmn.instanceId}
                  type="button"
                  onClick={() => {
                    clearDeleteConfirmTimer();
                    setArmedDeleteScopeKey(null);
                    setSelectedTeamId(pkmn.instanceId);
                    setIsEditMode(false);
                    setMovesModalOpen(false);
                    setEvolveModalOpen(false);
                    setRankUpBanner(null);
                    setStatusFeedback(null);
                  }}
                  aria-pressed={isSelected}
                  className={`pr-card flex flex-col gap-2 p-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-surface-alt)] ring-1 ring-[var(--pr-accent-crimson)]/40'
                      : 'hover:border-[var(--pr-accent-teal)]/60 hover:bg-[var(--pr-surface-hover)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <PokemonSprite
                        species={sp}
                        typeChart={data.typeChart}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display truncate text-base font-bold text-[var(--pr-text)]">
                            {pkmn.nickname}
                          </span>
                          <span className="font-mono-num text-xs text-[var(--pr-text-muted)]">
                            #{String(sp.dexNumber).padStart(3, '0')}
                          </span>
                        </div>
                        <span className="block truncate text-xs text-[var(--pr-text-muted)]">
                          {sp.name}
                        </span>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {sp.types.map((t) => (
                            <TypeBadge
                              key={t}
                              type={t}
                              typeChart={data.typeChart}
                              size="sm"
                            />
                          ))}
                          {pkmn.canGigamax && (
                            <span
                              title="Fattore Gigamax attivo"
                              className="inline-flex items-center rounded border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider text-[var(--pr-accent-crimson)]"
                            >
                              G-MAX
                            </span>
                          )}
                          {readiness?.isReady && (
                            <span className="inline-flex items-center gap-0.5 rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet)]">
                              <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                              Pronto ad evolversi
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <RankBadge rank={pkmn.rank} />
                  </div>

                  <div className="mt-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--pr-text-muted)]">
                        <HpHeartIcon size={12} className="shrink-0 text-[var(--pr-accent-crimson)]" />
                        <span>PS</span>
                        <span className="font-mono-num font-semibold text-[var(--pr-text)]">
                          {pkmn.currentHp}/{stats.maxHp}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-2">
                        {(pkmn.statuses ?? []).length > 0 && (
                          <span className="inline-flex items-center gap-1">
                            {(pkmn.statuses ?? []).slice(0, 3).map((st, idx) => (
                              <StatusIcon
                                key={`${st.id}-${idx}`}
                                status={st.id}
                                size={13}
                                className="text-[var(--pr-accent-gold)]"
                                title={STATUS_LABELS_IT[st.id] ?? st.id}
                              />
                            ))}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 font-medium text-[var(--pr-text-muted)]">
                          <WillShieldIcon size={12} className="shrink-0 text-[var(--pr-accent-sky)]" />
                          <span className="font-mono-num font-semibold text-[var(--pr-text)]">
                            {pkmn.currentWill}/{stats.maxWill}
                          </span>
                        </span>
                      </span>
                    </div>
                    <div className="pr-hp-track">
                      <div
                        className="pr-hp-fill"
                        style={{
                          width: `${hpPct}%`,
                          backgroundColor: hpFillColor(hpPct),
                        }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
      )}

      {/* Box PC (N) - Sezione a scomparsa mobile-first */}
      {effectiveSubTab === 'box' && (
      <details
        open
        aria-label="Box PC Pokémon"
        className="pr-card-editorial group"
      >
        <summary className="pr-sheet-header min-h-11 cursor-pointer list-none transition-colors hover:bg-[var(--pr-surface-hover)] [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
            <PokeballIcon size={16} className="shrink-0 text-[var(--pr-accent-sky)]" />
            <span>Box PC ({box.length})</span>
            {team.length >= 6 && (
              <span className="rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                Squadra piena (6/6)
              </span>
            )}
          </span>
          <ChevronDown
            className="h-4 w-4 text-[var(--pr-text-muted)] transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="space-y-3 p-4">
          {pcBoxNotice && (
            <div
              role="status"
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                pcBoxNotice.ok
                  ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/12 text-[var(--pr-text)]'
                  : 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 text-[var(--pr-accent-crimson)]'
              }`}
            >
              <span>{pcBoxNotice.text}</span>
              <button
                type="button"
                onClick={() => setPcBoxNotice(null)}
                aria-label="Chiudi avviso Box PC"
                className="rounded p-0.5 opacity-75 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {box.length === 0 ? (
            <p className="pr-panel-inset border-dashed border-[var(--pr-border-strong)] p-4 text-center text-xs text-[var(--pr-text-muted)]">
              Nessun Pokémon nel Box PC. Puoi depositare un Pokémon dalla sua
              scheda per fare spazio in squadra.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {box.map((pkmn) => {
                const sp = data.speciesMap[pkmn.speciesId];
                const boxStats = sp
                  ? calculateDerivedStats(pkmn, sp, activeDefenseMode)
                  : null;
                const swappableTeam = team.filter(
                  (t) => !activeArenaInstanceIds.has(t.instanceId),
                );
                const isSwapping = swapTargetBoxId === pkmn.instanceId;
                const isConfirmingRelease =
                  confirmReleaseBoxId === pkmn.instanceId;

                return (
                  <div
                    key={pkmn.instanceId}
                    className="pr-panel-inset flex flex-col justify-between gap-2.5 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <PokemonSprite
                          species={sp}
                          speciesId={pkmn.speciesId}
                          name={sp?.name ?? pkmn.nickname}
                          typeChart={data.typeChart}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                            {pkmn.nickname}
                          </div>
                          {sp && sp.name !== pkmn.nickname && (
                            <div className="truncate text-[11px] text-[var(--pr-text-muted)]">
                              {sp.name}
                            </div>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            <RankBadge rank={pkmn.rank} />
                            {sp?.types.map((t) => (
                              <TypeBadge
                                key={t}
                                type={t}
                                typeChart={data.typeChart}
                                size="sm"
                              />
                            ))}
                            {pkmn.canGigamax && (
                              <span className="inline-flex items-center rounded border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-1 py-0.5 text-[10px] font-extrabold tracking-wider text-[var(--pr-accent-crimson)]">
                                G-MAX
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-num inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--pr-text-muted)]">
                        <HpHeartIcon size={11} className="shrink-0 text-[var(--pr-accent-crimson)]" />
                        {pkmn.currentHp}
                        {boxStats ? `/${boxStats.maxHp}` : ''}
                      </span>
                    </div>

                    {isSwapping ? (
                      <div className="space-y-1.5 rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-surface)] p-2">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--pr-accent-sky)]">
                          <span>Scambia con:</span>
                          <button
                            type="button"
                            onClick={() => setSwapTargetBoxId(null)}
                            className="text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                          >
                            Annulla
                          </button>
                        </div>
                        {swappableTeam.length === 0 ? (
                          <p className="text-[11px] text-[var(--pr-accent-gold)]">
                            Tutti i Pokémon in squadra sono in campo in Arena.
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
                        <span className="text-[11px] font-semibold text-[var(--pr-accent-crimson)]">
                          Rilasciare {pkmn.nickname}?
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
                            Conferma
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmReleaseBoxId(null)}
                            className="pr-btn-secondary min-h-8 px-2 py-1 text-xs"
                          >
                            Annulla
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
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
                            className="min-h-10 flex-1 rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-2.5 text-xs font-semibold text-[var(--pr-accent-emerald)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Ritira in Squadra
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={pcBoxBusy}
                            onClick={() => {
                              setConfirmReleaseBoxId(null);
                              setSwapTargetBoxId(pkmn.instanceId);
                            }}
                            className="inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/15 px-2.5 text-xs font-semibold text-[var(--pr-accent-sky)] transition-colors hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-40"
                          >
                            <ArrowLeftRight
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Scambia con...</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={pcBoxBusy}
                          onClick={() => {
                            setSwapTargetBoxId(null);
                            setConfirmReleaseBoxId(pkmn.instanceId);
                          }}
                          aria-label={`Rilascia ${pkmn.nickname} dal Box`}
                          className="pr-btn-secondary min-h-10 px-2.5 py-1.5 text-xs hover:border-[var(--pr-accent-crimson)]/60 hover:text-[var(--pr-accent-crimson)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Rilascia</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </details>
      )}

      {/* Uova Pokémon & Schiusa 1-clic (opzionale: aperto auto se eggs.length > 0, compatto altrimenti) */}
      {effectiveSubTab === 'uova' && (
      <section
        ref={eggsSectionRef}
        aria-label="Uova Pokémon"
        className="pr-card-editorial"
      >
        <div className="pr-sheet-header min-h-11">
          <button
            type="button"
            onClick={() => setEggsPanelOpen(!isEggsPanelOpen)}
            aria-expanded={isEggsPanelOpen}
            className="flex flex-1 items-center gap-2 text-left text-sm font-bold text-[var(--pr-text)] hover:text-[var(--pr-accent-gold)]"
          >
            <span aria-hidden="true">🥚</span>
            <span>Uova Pokémon ({eggs.length})</span>
            {readyEggsCount > 0 && (
              <span className="rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                ✨ {readyEggsCount}{' '}
                {readyEggsCount === 1 ? 'pronto' : 'pronti'}
              </span>
            )}
            {eggs.length === 0 && !isEggsPanelOpen && (
              <span className="text-[11px] font-normal text-[var(--pr-text-muted)]">
                Opzionale
              </span>
            )}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEggsPanelOpen(true);
                setAddEggFormOpen((prev) => !prev);
              }}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-gold)] transition-colors hover:bg-[var(--pr-accent-gold)]/22"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Aggiungi Uovo</span>
            </button>
            <button
              type="button"
              onClick={() => setEggsPanelOpen(!isEggsPanelOpen)}
              aria-label={
                isEggsPanelOpen
                  ? 'Comprimi pannello Uova Pokémon'
                  : 'Espandi pannello Uova Pokémon'
              }
              className="rounded p-1 text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
            >
              <ChevronDown
                className={`h-4 w-4 transition-transform ${isEggsPanelOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {isEggsPanelOpen && (
          <div className="space-y-3 p-4">
            {eggNotice && (
              <div
                role="status"
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                  eggNotice.ok
                    ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/12 text-[var(--pr-text)]'
                    : 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 text-[var(--pr-accent-crimson)]'
                }`}
              >
                <span>{eggNotice.text}</span>
                <button
                  type="button"
                  onClick={() => setEggNotice(null)}
                  aria-label="Chiudi avviso Uova Pokémon"
                  className="rounded p-0.5 opacity-75 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {addEggFormOpen && (
              <form
                onSubmit={(e) => void handleAddEgg(e)}
                className="pr-panel-inset space-y-3 border-[var(--pr-accent-gold)]/40 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--pr-accent-gold)]">
                    Nuovo Uovo Pokémon
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAddEggFormOpen(false);
                      setEggSpeciesPickerOpen(false);
                    }}
                    className="rounded p-1 text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                    aria-label="Chiudi form nuovo uovo"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <label className="space-y-1 text-xs text-[var(--pr-text-muted)] sm:col-span-2">
                    <span>Etichetta</span>
                    <input
                      type="text"
                      value={eggLabel}
                      onChange={(e) => setEggLabel(e.target.value)}
                      placeholder="Es. Uovo Misterioso, Uovo di Togepi..."
                      className="pr-input py-1.5 text-xs placeholder:text-[var(--pr-text-subtle)]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[var(--pr-text-muted)]">
                    <span>Giorni alla schiusa</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={eggTotalDaysDraft}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setEggTotalDaysDraft(raw);
                        if (raw.trim() !== '') {
                          setEggTotalDays(clampInt(raw, 1, 60, 5));
                        }
                      }}
                      onBlur={() => {
                        const clamped = clampInt(eggTotalDaysDraft, 1, 60, 5);
                        setEggTotalDays(clamped);
                        setEggTotalDaysDraft(String(clamped));
                      }}
                      className="pr-input font-mono-num py-1.5 text-xs"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[var(--pr-text-muted)]">
                      Specie (opzionale):{' '}
                      <strong className="text-[var(--pr-text)]">
                        {eggSpeciesId && data.speciesMap[eggSpeciesId]
                          ? data.speciesMap[eggSpeciesId].name
                          : '🥚 Misteriosa (scegli alla schiusa)'}
                      </strong>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setEggSpeciesPickerOpen((prev) => !prev)
                        }
                        className="pr-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        {eggSpeciesPickerOpen
                          ? 'Chiudi selettore'
                          : 'Scegli specie'}
                      </button>
                      {eggSpeciesId && (
                        <button
                          type="button"
                          onClick={() => setEggSpeciesId('')}
                          className="pr-btn-secondary px-2 py-1 text-[11px] text-[var(--pr-text-muted)]"
                        >
                          Rendi misteriosa
                        </button>
                      )}
                    </div>
                  </div>
                  {eggSpeciesPickerOpen && (
                    <div className="pr-card p-2.5">
                      <SpeciesPicker
                        pokedex={data.pokedex}
                        typeChart={data.typeChart}
                        selectedSpeciesId={
                          eggSpeciesId || data.pokedex[0]?.id || 'bulbasaur'
                        }
                        onSelect={(sp) => {
                          setEggSpeciesId(sp.id);
                          setEggSpeciesPickerOpen(false);
                        }}
                        idPrefix="new-egg-species"
                        label="Specie dell'Uovo (opzionale)"
                      />
                    </div>
                  )}
                </div>

                <label className="block space-y-1 text-xs text-[var(--pr-text-muted)]">
                  <span>Note (opzionali)</span>
                  <input
                    type="text"
                    value={eggNotes}
                    onChange={(e) => setEggNotes(e.target.value)}
                    placeholder="Es. Trovato vicino al vulcano, guscio a macchie blu..."
                    className="pr-input py-1.5 text-xs placeholder:text-[var(--pr-text-subtle)]"
                  />
                </label>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAddEggFormOpen(false);
                      setEggSpeciesPickerOpen(false);
                    }}
                    className="pr-btn-secondary px-3 py-1.5 text-xs"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={eggBusy}
                    className="rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300 disabled:opacity-50"
                  >
                    {eggBusy ? 'Salvataggio...' : 'Salva Uovo'}
                  </button>
                </div>
              </form>
            )}

            {eggs.length === 0 ? (
              <p className="pr-panel-inset border-dashed border-[var(--pr-border-strong)] p-4 text-center text-xs text-[var(--pr-text-muted)]">
                Nessun uovo in incubazione. Usa <strong>+ Aggiungi Uovo</strong>{' '}
                per tracciare i giorni alla schiusa e far nascere il Pokémon in
                1 clic.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {eggs.map((egg) => {
                  const linkedSpecies = egg.speciesId
                    ? data.speciesMap[egg.speciesId]
                    : undefined;
                  const safeTotal = Math.max(1, egg.totalDays);
                  const elapsed = Math.max(0, safeTotal - egg.daysRemaining);
                  const progressPct = Math.min(
                    100,
                    Math.round((elapsed / safeTotal) * 100),
                  );
                  const isReady = egg.daysRemaining <= 0;
                  const isPickingHatchSpecies = hatchingEggId === egg.id;
                  const chosenHatchSpecies =
                    data.speciesMap[hatchSpeciesId] ?? data.pokedex[0];

                  return (
                    <div
                      key={egg.id}
                      className={`pr-panel-inset flex flex-col justify-between gap-2.5 p-3 ${
                        isReady
                          ? 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)]/10'
                          : ''
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            {linkedSpecies ? (
                              <PokemonSprite
                                species={linkedSpecies}
                                typeChart={data.typeChart}
                                size="sm"
                              />
                            ) : (
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-accent-gold)]/35 bg-[var(--pr-accent-gold)]/12 text-xl">
                                <span aria-hidden="true">🥚</span>
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                                {egg.label}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                {linkedSpecies ? (
                                  <span className="rounded border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-accent-sky)]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky)]">
                                    {linkedSpecies.name}
                                  </span>
                                ) : (
                                  <span className="rounded border border-[var(--pr-accent-violet)]/40 bg-[var(--pr-accent-violet)]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-violet)]">
                                    🥚 Specie misteriosa
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={eggBusy}
                            onClick={() => void handleRemoveEgg(egg)}
                            aria-label={`Rimuovi ${egg.label}`}
                            title="Rimuovi uovo"
                            className="rounded p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-accent-crimson)]/15 hover:text-[var(--pr-accent-crimson)] disabled:opacity-40"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        {egg.notes && (
                          <p className="text-[11px] text-[var(--pr-text-muted)]">
                            {egg.notes}
                          </p>
                        )}

                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span
                              className={
                                isReady
                                  ? 'font-bold text-[var(--pr-accent-gold)]'
                                  : 'text-[var(--pr-text-muted)]'
                              }
                            >
                              {isReady
                                ? '✨ Pronto alla schiusa!'
                                : `⏳ ${egg.daysRemaining} ${
                                    egg.daysRemaining === 1
                                      ? 'giorno'
                                      : 'giorni'
                                  } alla schiusa`}
                            </span>
                            <span className="font-mono-num text-[var(--pr-text-muted)]">
                              {elapsed}/{safeTotal}g
                            </span>
                          </div>
                          <div className="pr-hp-track h-1.5">
                            <div
                              className="pr-hp-fill"
                              style={{
                                width: `${progressPct}%`,
                                backgroundColor: isReady
                                  ? 'var(--pr-accent-gold)'
                                  : 'var(--pr-accent-sky)',
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={eggBusy || egg.daysRemaining <= 0}
                            onClick={() => void handleAdjustEggDays(egg.id, -1)}
                            title="Riduci di 1 giorno"
                            className="pr-btn-secondary font-mono-num min-h-8 px-2 py-1 text-xs"
                          >
                            -1g
                          </button>
                          <button
                            type="button"
                            disabled={eggBusy || egg.daysRemaining >= 60}
                            onClick={() => void handleAdjustEggDays(egg.id, 1)}
                            title="Aggiungi 1 giorno"
                            className="pr-btn-secondary font-mono-num min-h-8 px-2 py-1 text-xs"
                          >
                            +1g
                          </button>
                          <button
                            type="button"
                            disabled={eggBusy}
                            onClick={() => handleStartHatchEgg(egg)}
                            className={`inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-bold transition-colors disabled:opacity-40 ${
                              isReady
                                ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                                : 'border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/25'
                            }`}
                            title={
                              isReady
                                ? 'Schiudi l’uovo in Squadra o Box PC'
                                : 'Override narrativo: schiudi subito l’uovo'
                            }
                          >
                            <span aria-hidden="true">🐣</span>
                            <span>Schiudi!</span>
                          </button>
                        </div>

                        {isPickingHatchSpecies && (
                          <div className="pr-card space-y-2 border-[var(--pr-accent-gold)]/50 p-2.5">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--pr-accent-gold)]">
                              <span>Scegli la specie che nasce:</span>
                              <button
                                type="button"
                                onClick={() => setHatchingEggId(null)}
                                className="rounded p-0.5 text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                                aria-label="Annulla scelta specie schiusa"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                            <SpeciesPicker
                              pokedex={data.pokedex}
                              typeChart={data.typeChart}
                              selectedSpeciesId={
                                chosenHatchSpecies?.id ?? 'bulbasaur'
                              }
                              onSelect={(sp) => setHatchSpeciesId(sp.id)}
                              idPrefix={`hatch-egg-${egg.id}`}
                              label="Specie del cucciolo"
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setHatchingEggId(null)}
                                className="pr-btn-secondary px-2.5 py-1 text-xs"
                              >
                                Annulla
                              </button>
                              <button
                                type="button"
                                disabled={eggBusy || !chosenHatchSpecies}
                                onClick={() => {
                                  if (chosenHatchSpecies) {
                                    void handleExecuteHatch(
                                      egg,
                                      chosenHatchSpecies,
                                    );
                                  }
                                }}
                                className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                              >
                                🐣 Conferma Schiusa
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
      )}

      {/* Player summary (read-only) */}
      {effectiveSubTab === 'squadra' &&
        uiRole === 'player' &&
        !isEditMode &&
        selectedPokemon &&
        selectedSpecies &&
        derived &&
        spending && (
          <PlayerSummarySheet
            data={data}
            pokemon={selectedPokemon}
            species={selectedSpecies}
            derived={derived}
            skillLimit={spending.skillLimit}
            physicalAttrs={PHYSICAL_ATTRS}
            socialAttrs={SOCIAL_ATTRS}
            skillGroups={SKILL_GROUPS}
            evolutionReadiness={selectedEvolutionReadiness}
            onOpenEvolution={handleOpenEvolveModal}
            onDepositToBox={() =>
              void handleDepositToBox(
                selectedPokemon.instanceId,
                selectedPokemon.nickname,
              )
            }
            canDepositToBox={team.length > 1 && !pcBoxBusy}
            isInArena={isSelectedInArena}
            onSendToArena={() => {
              if (isLive) {
                void setRoomAttacker(
                  makeCombatantRef(roomPlayerId, selectedPokemon.instanceId),
                );
                setActiveTab('arena');
              } else {
                sendPokemonToArenaAsAttacker(selectedPokemon.instanceId);
              }
            }}
            onEdit={() => setIsEditMode(true)}
          />
        )}

      {effectiveSubTab === 'squadra' &&
        uiRole === 'player' &&
        isEditMode &&
        selectedPokemon && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/12 px-4 py-3">
          <span className="font-display text-sm font-semibold text-[var(--pr-text)]">
            Modalità Modifica: {selectedPokemon.nickname}
          </span>
          <button
            type="button"
            onClick={() => setIsEditMode(false)}
            className="min-h-11 rounded-lg bg-amber-400 px-4 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300"
          >
            Fine Modifica
          </button>
        </div>
      )}

      {/* Detailed Sheet */}
      {effectiveSubTab === 'squadra' &&
        (uiRole !== 'player' || isEditMode) &&
        selectedPokemon &&
        selectedSpecies &&
        derived &&
        spending && (
        <section
          aria-label={`Scheda di ${selectedPokemon.nickname}`}
          className="pr-card-editorial"
        >
          <div className="space-y-5 p-4 sm:p-6">
          {rankUpBanner && (
            <div
              role="status"
              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/12 p-4 text-sm text-[var(--pr-text)]"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-semibold text-[var(--pr-accent-emerald)]">
                  <RankIcon rank={rankUpBanner.newRank} size={18} />
                  <span>
                    Passaggio di Rango completato:{' '}
                    {(RANK_CONFIGS[rankUpBanner.previousRank] ?? RANK_CONFIGS.starter).nameIt} →{' '}
                    {(RANK_CONFIGS[rankUpBanner.newRank] ?? RANK_CONFIGS.starter).nameIt}!
                  </span>
                </div>
                <p className="text-xs text-[var(--pr-text-muted)]">
                  Sbloccati: +{rankUpBanner.gainedAttributePoints} Punti
                  Attributo, +{rankUpBanner.gainedSocialPoints} Punti Sociali, +
                  {rankUpBanner.gainedSkillPoints} Punti Abilità (Limite Abilità{' '}
                  {rankUpBanner.newSkillLimit}).
                  {rankUpBanner.newlyUnlockedMoveIds.length > 0 &&
                    ` Nuove mosse disponibili: ${rankUpBanner.newlyUnlockedMoveIds
                      .map((id) => data.movesMap[id]?.nameIt ?? id)
                      .join(', ')}.`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {rankUpBanner.newlyUnlockedMoveIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleOpenMovesModal}
                    className="rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/15 px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-emerald)] hover:bg-[var(--pr-accent-emerald)]/25"
                  >
                    Scegli Nuove Mosse
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRankUpBanner(null)}
                  aria-label="Chiudi notifica Rank Up"
                  className="rounded-md p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-accent-emerald)]/15"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Header Bar */}
          <div className="flex flex-col justify-between gap-4 border-b border-[var(--pr-border)] pb-5 lg:flex-row lg:items-center">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <PokemonSprite
                species={selectedSpecies}
                typeChart={data.typeChart}
                size="xl"
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-end">
                <div>
                  <label
                    htmlFor="pkmn-nickname"
                    className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                  >
                    Soprannome ({selectedSpecies.name} #
                    {String(selectedSpecies.dexNumber).padStart(3, '0')})
                  </label>
                  <input
                    id="pkmn-nickname"
                    type="text"
                    value={selectedPokemon.nickname}
                    onChange={(e) =>
                      updatePokemon(selectedPokemon.instanceId, {
                        nickname: e.target.value,
                      })
                    }
                    className="pr-input font-display py-1.5 text-lg font-bold sm:w-52"
                  />
                </div>

              <div>
                <label
                  htmlFor="pkmn-ability"
                  className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                >
                  Abilità
                </label>
                <select
                  id="pkmn-ability"
                  value={selectedPokemon.abilityId}
                  onChange={(e) =>
                    updatePokemon(selectedPokemon.instanceId, {
                      abilityId: e.target.value,
                    })
                  }
                  className="pr-input"
                >
                  {selectedSpecies.abilities.map((abId) => (
                    <option key={abId} value={abId}>
                      {data.abilitiesMap[abId]?.nameIt ?? abId}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pkmn-nature"
                  className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                >
                  Natura
                </label>
                <select
                  id="pkmn-nature"
                  value={selectedPokemon.nature}
                  onChange={(e) =>
                    updatePokemon(selectedPokemon.instanceId, {
                      nature: e.target.value,
                    })
                  }
                  className="pr-input"
                >
                  {POKEROLE_NATURES_IT.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-end pb-1">
                {selectedSpecies.types.map((t) => (
                  <TypeBadge key={t} type={t} typeChart={data.typeChart} />
                ))}
                <RankBadge rank={selectedPokemon.rank} showTier />
                {selectedPokemon.canGigamax && (
                  <span
                    title="Fattore Gigamax attivo"
                    className="inline-flex items-center rounded-md border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-2 py-0.5 text-xs font-extrabold tracking-wider text-[var(--pr-accent-crimson)]"
                  >
                    G-MAX
                  </span>
                )}
                {selectedEvolutionReadiness?.isReady && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-2 py-0.5 text-xs font-bold text-[var(--pr-accent-violet)]">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    Pronto ad evolversi
                  </span>
                )}
              </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {nextRankConfig && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-[var(--pr-text-muted)]">
                    <input
                      type="checkbox"
                      checked={spendTpOnRankUp}
                      onChange={(e) => setSpendTpOnRankUp(e.target.checked)}
                      className="h-4 w-4 rounded accent-amber-400"
                    />
                    <span>Scala PA ({nextRankConfig.rankUpTpCost})</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleRankUp}
                    disabled={
                      spendTpOnRankUp &&
                      selectedPokemon.trainingPoints < nextRankConfig.rankUpTpCost
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <RankIcon rank={nextRankConfig.id} size={15} />
                    <span>Sali a {nextRankConfig.nameIt}</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleOpenEvolveModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-3 py-2 text-xs font-semibold text-[var(--pr-accent-violet)] transition-colors hover:bg-[var(--pr-accent-violet)]/25"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Evolvi</span>
              </button>

              <button
                type="button"
                onClick={() => handleRetrain(true)}
                disabled={
                  selectedPokemon.trainingPoints <
                  getRetrainTpCost(selectedPokemon.rank)
                }
                title={`Riallena (pag. 116): resetta i punti spesi di Rango per ${getRetrainTpCost(selectedPokemon.rank)} PA`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/12 px-3 py-2 text-xs font-semibold text-[var(--pr-accent-sky)] transition-colors hover:bg-[var(--pr-accent-sky)]/22 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Riallena ({getRetrainTpCost(selectedPokemon.rank)} PA)
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isLive) {
                    void setRoomAttacker(
                      makeCombatantRef(roomPlayerId, selectedPokemon.instanceId),
                    );
                    setActiveTab('arena');
                  } else {
                    sendPokemonToArenaAsAttacker(selectedPokemon.instanceId);
                  }
                }}
                className="pr-btn-secondary px-3.5 py-2 text-xs"
              >
                <Swords className="h-4 w-4 text-[var(--pr-accent-crimson)]" aria-hidden="true" />
                <span>Invia in Arena</span>
              </button>

              <div className="flex flex-col items-start gap-0.5">
                <button
                  type="button"
                  disabled={team.length <= 1 || isSelectedInArena || pcBoxBusy}
                  title={
                    isSelectedInArena
                      ? 'In campo in Arena'
                      : team.length <= 1
                        ? 'Devi mantenere almeno 1 Pokémon in squadra'
                        : 'Deposita nel Box PC'
                  }
                  onClick={() =>
                    void handleDepositToBox(
                      selectedPokemon.instanceId,
                      selectedPokemon.nickname,
                    )
                  }
                  className="pr-btn-secondary px-2.5 py-2 text-xs"
                >
                  <Archive className="h-3.5 w-3.5 text-[var(--pr-text-muted)]" aria-hidden="true" />
                  <span>Deposita nel Box</span>
                </button>
                {isSelectedInArena && (
                  <span className="text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                    In campo in Arena
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={isSelectedInArena}
                onClick={handleDeleteSelectedPokemon}
                title={
                  isSelectedInArena
                    ? 'Impossibile rimuovere un Pokémon attualmente in campo in Arena'
                    : isDeleteArmed
                      ? 'Clicca di nuovo entro 5 secondi per confermare la rimozione'
                      : `Rimuovi ${selectedPokemon.nickname} dalla squadra`
                }
                aria-label={
                  isDeleteArmed
                    ? `Conferma rimozione di ${selectedPokemon.nickname} dalla squadra`
                    : `Rimuovi ${selectedPokemon.nickname} dalla squadra`
                }
                className={
                  isDeleteArmed
                    ? 'inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] px-2.5 py-2 text-xs font-bold text-[var(--pr-on-accent)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40'
                    : 'pr-btn-secondary px-2.5 py-2 text-xs text-[var(--pr-text-muted)] hover:border-[var(--pr-accent-crimson)]/60 hover:text-[var(--pr-accent-crimson)] disabled:cursor-not-allowed disabled:opacity-40'
                }
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {isDeleteArmed && <span>Conferma?</span>}
              </button>
            </div>
          </div>

          {selectedEvolutionReadiness?.isReady && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/12 px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 font-bold text-[var(--pr-accent-violet)]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pronto ad evolversi</span>
                </div>
                <p className="text-[var(--pr-text-muted)]">
                  {selectedEvolutionReadiness.summaryIt}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedEvolutionReadiness.readyOptions
                  .filter(
                    (opt) =>
                      Boolean(opt.requiredStoneItemId) &&
                      (normalizeEvolutionItemKey(selectedPokemon.heldItem) ===
                        normalizeEvolutionItemKey(opt.requiredStoneItemId) ||
                        getInventoryCount(
                          normalizedTrainer,
                          opt.requiredStoneItemId!,
                        ) > 0),
                  )
                  .map((opt) => {
                    const stoneId = opt.requiredStoneItemId!;
                    const stoneName =
                      data.itemsMap[stoneId]?.nameIt ?? stoneId;
                    return (
                      <button
                        key={`${opt.targetSpecies.id}-${stoneId}`}
                        type="button"
                        disabled={evolveBusy}
                        onClick={() =>
                          void handleOneClickStoneEvolve(
                            opt.targetSpecies,
                            stoneId,
                          )
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-violet)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-violet)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          Usa {stoneName} → Evolvi in {opt.targetSpecies.name}
                        </span>
                      </button>
                    );
                  })}
                <button
                  type="button"
                  onClick={handleOpenEvolveModal}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/25"
                >
                  Apri Evoluzione
                </button>
              </div>
            </div>
          )}

          {isDisobedient && (
            <div className="flex items-center gap-2 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-3 py-2 text-xs text-[var(--pr-accent-gold)]">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>Disobbedienza (pag. 29):</strong> questo Pokémon ha un
                Rango superiore all&apos;Allenatore ({(RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.starter).nameIt}).
              </span>
            </div>
          )}

          {progressionNotice && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/12 px-3 py-2 text-xs text-[var(--pr-text)]">
              <span>{progressionNotice}</span>
              <button
                type="button"
                onClick={() => setProgressionNotice(null)}
                aria-label="Chiudi notifica progressione"
                className="rounded p-0.5 text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/20"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Accordion 1: Identità, PS/PV, Natura & Strumento Tenuto */}
          <div className="pr-panel-inset overflow-hidden">
            <button
              type="button"
              onClick={() => toggleEditAccordion('identity')}
              aria-expanded={editAccordions.identity}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                <span>1. Identità, PS/PV, Natura &amp; Strumento Tenuto</span>
                <span className="font-mono-num inline-flex items-center gap-2 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <HpHeartIcon size={11} className="text-[var(--pr-accent-crimson)]" />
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
                Effetto Abilità —{' '}
                {data.abilitiesMap[selectedPokemon.abilityId]?.nameIt ??
                  selectedPokemon.abilityId}
              </div>
              <p className="mt-1 text-sm text-[var(--pr-text)]">
                {data.abilitiesMap[selectedPokemon.abilityId]?.effectIt ??
                  'Nessuna descrizione.'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <label
                htmlFor="pkmn-held-item"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]"
              >
                Strumento Tenuto
              </label>
              <select
                id="pkmn-held-item"
                value={selectedPokemon.heldItem ?? ''}
                onChange={(e) =>
                  updatePokemon(selectedPokemon.instanceId, {
                    heldItem: e.target.value || undefined,
                  })
                }
                className="pr-input mt-1 py-1.5 text-xs"
              >
                <option value="">— Nessuno —</option>
                {data.items
                  .filter((it) => isEquippableHeldItem(it))
                  .map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.nameIt}
                      {it.tradeEvolutionItem ? ' (Scambio)' : ''}
                    </option>
                  ))}
              </select>
              {selectedPokemon.heldItem &&
                data.itemsMap[selectedPokemon.heldItem] && (
                  <p className="mt-1.5 text-xs text-[var(--pr-accent-emerald)]">
                    {data.itemsMap[selectedPokemon.heldItem].effectIt}
                  </p>
                )}
            </div>
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Dati Pokédex • PS Base {selectedSpecies.baseHp}
              </div>
              <p className="mt-1 text-sm text-[var(--pr-text)]">
                {selectedSpecies.evolutionInfoIt} ({selectedSpecies.heightM}m •{' '}
                {selectedSpecies.weightKg}kg)
              </p>
            </div>
          </div>

          {/* Vitals, Will, PA, Bond, Statuses */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {/* PS */}
            <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--pr-text-muted)]">
                  <HpHeartIcon size={14} className="shrink-0 text-[var(--pr-accent-crimson)]" />
                  <span>Punti Salute (PS)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  {(selectedPokemon.vitaminHpBonus ?? 0) > 0 && (
                    <span
                      title="Bonus permanente PS Max da Vitamine (PS-Su)"
                      className="rounded-full border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald)]"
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
                  aria-label="Riduci PS di 1"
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
                  aria-label="Aumenta PS di 1"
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
                  className="ml-auto inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-accent-emerald)] hover:bg-[var(--pr-accent-emerald)]/25"
                >
                  <HpHeartIcon size={12} className="shrink-0" />
                  <span>Cura 100%</span>
                </button>
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-xs">
                {derived.pain.fainted || derived.pain.penalty > 0 ? (
                  <span className="inline-flex items-center gap-1 text-[var(--pr-accent-gold)]">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{derived.pain.labelIt}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[var(--pr-accent-emerald)]">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{derived.pain.labelIt}</span>
                  </span>
                )}
              </div>
            </div>

            {/* PV & PA */}
            <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--pr-text-muted)]">
                  <WillShieldIcon size={14} className="shrink-0 text-[var(--pr-accent-sky)]" />
                  <span>Volontà (PV)</span>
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
                    aria-label="Riduci PV"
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
                    aria-label="Aumenta PV"
                    className="pr-btn-secondary h-7 w-7 p-0"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--pr-border)] pt-2">
                <span className="text-xs font-semibold text-[var(--pr-text-muted)]">
                  Punti Allenamento (PA)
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
                    aria-label="Riduci PA"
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
                    aria-label="Aumenta PA"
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
                    Felicità (0–5)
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
                      aria-label="Riduci Felicità"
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
                      aria-label="Aumenta Felicità"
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
                  ariaLabel="Felicità"
                />
              </div>

              <div className="space-y-1 border-t border-[var(--pr-border)] pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--pr-text-muted)]">
                    Lealtà (0–5)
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
                      aria-label="Riduci Lealtà"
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
                      aria-label="Aumenta Lealtà"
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
                  ariaLabel="Lealtà"
                />
              </div>
            </div>

            {/* Stati Alterati */}
            <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5">
              <div className="text-xs font-semibold text-[var(--pr-text-muted)]">
                Stati Alterati
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(selectedPokemon.statuses ?? []).length === 0 ? (
                  <span className="text-xs font-medium text-[var(--pr-accent-emerald)]">
                    In salute
                  </span>
                ) : (
                  (selectedPokemon.statuses ?? []).map((st, idx) => (
                    <span
                      key={`${st.id}-${idx}`}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 px-2 py-0.5 text-xs font-medium text-[var(--pr-accent-gold)]"
                    >
                      <StatusIcon status={st.id} size={13} className="shrink-0" />
                      <span>{STATUS_LABELS_IT[st.id] ?? st.id}</span>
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
                        aria-label={`Rimuovi ${STATUS_LABELS_IT[st.id] ?? st.id}`}
                        className="rounded hover:text-[var(--pr-text)]"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))
                )}
              </div>
              <div className="flex items-center gap-1.5 pt-1">
                <label htmlFor="sheet-status-select" className="sr-only">
                  Aggiungi stato alterato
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
                      {STATUS_LABELS_IT[s]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleInflictStatus}
                  className="pr-btn-secondary px-2.5 py-1 text-xs"
                >
                  Applica
                </button>
              </div>
              {statusFeedback && (
                <p className="text-[11px] text-[var(--pr-accent-gold)]">
                  {statusFeedback}
                </p>
              )}
            </div>
          </div>

          {/* Derived Combat Stats Strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Iniziativa Base', value: derived.baseInitiative },
              { label: 'Difesa', value: derived.baseDefense },
              { label: 'Dif. Speciale', value: derived.baseSpDefense },
              { label: 'Pool Schivata', value: `${derived.evasionPool} d6` },
              {
                label: 'Pool Contrasto',
                value: `${derived.clashPhysicalPool}/${derived.clashSpecialPool} d6`,
              },
              {
                label: 'Limite Mosse',
                value: `${(selectedPokemon.knownMoveIds ?? []).length}/${derived.maxKnownMoves}`,
              },
            ].map((stat) => (
              <div
                key={stat.label}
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

          {/* Accordion 2: Attributi, Abilità & Statistiche Sociali */}
          <div className="pr-panel-inset overflow-hidden">
            <button
              type="button"
              onClick={() => toggleEditAccordion('stats')}
              aria-expanded={editAccordions.stats}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                <span>2. Attributi, Abilità &amp; Statistiche Sociali</span>
                <span
                  className={`font-mono-num rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    spending.attributePointsRemaining > 0 ||
                    spending.socialPointsRemaining > 0 ||
                    spending.skillPointsRemaining > 0
                      ? 'border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 text-[var(--pr-accent-gold)]'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                  }`}
                >
                  Attr {spending.attributePointsRemaining} · Soc{' '}
                  {spending.socialPointsRemaining} · Abil{' '}
                  {spending.skillPointsRemaining}
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
                  editAccordions.stats ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {editAccordions.stats && (
              <div className="space-y-5 border-t border-[var(--pr-border)] p-3.5 sm:p-4">
          {/* Attributes & Social Attributes */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[var(--pr-text)]">
                  Attributi Fisici &amp; Mentali
                </h2>
                <span
                  className={`font-mono-num rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    spending.attributePointsRemaining > 0
                      ? 'border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 text-[var(--pr-accent-gold)]'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                  }`}
                >
                  Rimasti: {spending.attributePointsRemaining} /{' '}
                  {spending.attributePointsBudget}
                </span>
              </div>
              <div className="space-y-2">
                {PHYSICAL_ATTRS.map(({ key, label }) => {
                  const vitBoost = selectedPokemon.vitaminBoosts?.[key] ?? 0;
                  return (
                    <CorebookStatRow
                      key={key}
                      label={label}
                      value={selectedPokemon.attributes[key]}
                      min={getEffectiveAttributeMin(
                        selectedPokemon,
                        selectedSpecies,
                        key,
                      )}
                      max={getEffectiveAttributeMax(
                        selectedSpecies,
                        selectedPokemon.rank,
                        key,
                      )}
                      bonus={vitBoost}
                      helperText={vitBoost > 0 ? `💊 +${vitBoost}` : undefined}
                      canIncrement={spending.attributePointsRemaining > 0}
                      onIncrement={() => handleChangeAttr(key, 1)}
                      onDecrement={() => handleChangeAttr(key, -1)}
                    />
                  );
                })}
              </div>
              {(ownedVitamins.length > 0 || selectedVitaminsUsed > 0) && (
                <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--pr-accent-emerald)]">
                      💊 Vitamine ({selectedVitaminsUsed}/
                      {MAX_TOTAL_VITAMINS_PER_POKEMON})
                    </span>
                    {isMasterControl && ownedVitamins.length > 0 && (
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--pr-accent-gold)]">
                        <input
                          type="checkbox"
                          checked={effectiveMasterVitaminOverride}
                          onChange={(e) =>
                            setMasterVitaminOverride(e.target.checked)
                          }
                          className="h-3.5 w-3.5 rounded accent-amber-400"
                        />
                        <span>Override Master</span>
                      </label>
                    )}
                  </div>
                  {ownedVitamins.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {ownedVitamins.map((vit) => {
                        const qty = getInventoryCount(normalizedTrainer, vit.id);
                        return (
                          <button
                            key={vit.id}
                            type="button"
                            disabled={vitaminBusy}
                            onClick={() => void handleQuickUseVitamin(vit)}
                            title={vit.effectIt}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-accent-emerald)]/12 px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-accent-emerald)]/22 disabled:opacity-40"
                          >
                            <span>{vit.nameIt}</span>
                            <span className="font-mono-num text-[var(--pr-accent-emerald)]">
                              ×{qty}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[var(--pr-text)]">
                  Attributi Sociali
                </h2>
                <span
                  className={`font-mono-num rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    spending.socialPointsRemaining > 0
                      ? 'border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 text-[var(--pr-accent-gold)]'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                  }`}
                >
                  Rimasti: {spending.socialPointsRemaining} /{' '}
                  {spending.socialPointsBudget}
                </span>
              </div>
              <div className="space-y-2">
                {SOCIAL_ATTRS.map(({ key, label }) => (
                  <CorebookStatRow
                    key={key}
                    label={label}
                    icon={
                      <ContestCategoryIcon
                        category={key}
                        size={15}
                        className="text-[var(--pr-accent-teal)]"
                        title={label}
                      />
                    }
                    value={selectedPokemon.socialAttributes?.[key] ?? 1}
                    min={1}
                    max={5}
                    canIncrement={spending.socialPointsRemaining > 0}
                    onIncrement={() => handleChangeSocial(key, 1)}
                    onDecrement={() => handleChangeSocial(key, -1)}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Skills */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[var(--pr-text)]">
                Abilità (Limite Rango: max {spending.skillLimit})
              </h2>
              <span
                className={`font-mono-num rounded-md border px-2 py-0.5 text-xs font-semibold ${
                  spending.skillPointsRemaining > 0
                    ? 'border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 text-[var(--pr-accent-gold)]'
                    : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                }`}
              >
                Punti Rimasti: {spending.skillPointsRemaining} /{' '}
                {spending.skillPointsBudget}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {SKILL_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    {group.title}
                  </h3>
                  {group.items.map(({ key, label }) => (
                    <CorebookStatRow
                      key={key}
                      label={label}
                      value={selectedPokemon.skills?.[key] ?? 0}
                      min={0}
                      max={spending.skillLimit}
                      canIncrement={spending.skillPointsRemaining > 0}
                      onIncrement={() => handleChangeSkill(key, 1)}
                      onDecrement={() => handleChangeSkill(key, -1)}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>

              </div>
            )}
          </div>

          {/* Accordion 3: Mosse Conosciute, Learnset, Ricorda Mossa / Tutor */}
          <div className="pr-panel-inset overflow-hidden">
            <button
              type="button"
              onClick={() => toggleEditAccordion('moves')}
              aria-expanded={editAccordions.moves}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                <span>
                  3. Mosse Conosciute, Learnset, Ricorda Mossa / Tutor
                </span>
                <span className="font-mono-num rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)]">
                  {(selectedPokemon.knownMoveIds ?? []).length}/
                  {derived.maxKnownMoves} mosse
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
                  editAccordions.moves ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {editAccordions.moves && (
              <div className="border-t border-[var(--pr-border)] p-3.5 sm:p-4">
          {/* Known Moves */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[var(--pr-text)]">
                  Mosse Conosciute ({(selectedPokemon.knownMoveIds ?? []).length}
                  /{derived.maxKnownMoves})
                </h2>
                <p className="text-xs text-[var(--pr-text-muted)]">
                  Limite massimo = Percezione + 3 ({selectedPokemon.attributes.insight}{' '}
                  + 3 = {derived.maxKnownMoves}).
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenMovesModal}
                className="pr-btn-secondary px-3.5 py-2 text-xs"
              >
                <BookOpen className="h-4 w-4 text-[var(--pr-accent-gold)]" aria-hidden="true" />
                <span>Gestisci Mosse</span>
              </button>
            </div>

            {(selectedPokemon.knownMoveIds ?? []).length === 0 ? (
              <p className="text-sm text-[var(--pr-text-muted)]">
                Nessuna mossa assegnata. Apri &ldquo;Gestisci Mosse&rdquo; per
                imparare le mosse del tuo Rango.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {(selectedPokemon.knownMoveIds ?? []).map((moveId, idx) => {
                  const move = data.movesMap[moveId];
                  if (!move) {
                    return (
                      <div
                        key={`${moveId}-${idx}`}
                        className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/10 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono-num text-sm font-bold text-[var(--pr-text)]">
                            {moveId}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                              Mossa legacy
                            </span>
                            <button
                              type="button"
                              onClick={() => handleToggleMove(moveId)}
                              aria-label={`Rimuovi mossa legacy ${moveId}`}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-crimson)] hover:bg-[var(--pr-accent-crimson)]/20"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                              <span>Rimuovi</span>
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-[var(--pr-text-muted)]">
                          ID mossa non trovato nel database corrente: puoi
                          rimuoverla per liberare lo slot.
                        </p>
                      </div>
                    );
                  }
                  const accFormula = `${move.accuracyAttributes
                    .map((a) => ATTR_SHORT_IT[a] ?? a)
                    .join('/')} + ${move.accuracySkills
                    .map((s) => SKILL_SHORT_IT[s] ?? s)
                    .join('/')}`;
                  const catIt =
                    move.category === 'Physical'
                      ? 'Fisica'
                      : move.category === 'Special'
                        ? 'Speciale'
                        : 'Supporto';

                  return (
                    <div
                      key={`${move.id}-${idx}`}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display inline-flex items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
                          <MoveCategoryIcon
                            category={move.category}
                            size={15}
                            className="shrink-0 text-[var(--pr-text-muted)]"
                            title={catIt}
                          />
                          <span>{move.nameIt}</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <TypeBadge
                            type={move.type}
                            typeChart={data.typeChart}
                            size="sm"
                          />
                          <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[11px] font-medium text-[var(--pr-text-muted)]">
                            <span>{catIt}</span>
                            {move.power > 0 ? `• Pot ${move.power}` : ''}
                          </span>
                        </div>
                      </div>
                      <div className="text-xs text-[var(--pr-text-muted)]">
                        Precisione:{' '}
                        <span className="font-mono-num font-medium text-[var(--pr-text)]">
                          {accFormula}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--pr-text-muted)]">{move.effectIt}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
              </div>
            )}
          </div>

          {/* Accordion 4: Progressione */}
          <div
            className={`pr-panel-inset overflow-hidden ${
              selectedEvolutionReadiness?.isReady ||
              selectedPokemon.trainingPoints > 0
                ? 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/8'
                : ''
            }`}
          >
            <button
              type="button"
              onClick={() => toggleEditAccordion('progression')}
              aria-expanded={editAccordions.progression}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                <span>
                  4. Progressione: Level Up, Evoluzione, Vitamine, Superare i
                  Limiti &amp; Riallenamento
                </span>
                {selectedEvolutionReadiness?.isReady && (
                  <span className="rounded-full border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet)]">
                    ✨ Pronto ad evolversi
                  </span>
                )}
                {selectedPokemon.trainingPoints > 0 && (
                  <span className="font-mono-num rounded-full border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                    {selectedPokemon.trainingPoints} PA
                  </span>
                )}
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
                  editAccordions.progression ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {editAccordions.progression && (
              <div className="grid grid-cols-1 gap-3 border-t border-[var(--pr-border)] p-3.5 sm:grid-cols-2 sm:p-4">
                {/* Level Up / Rank Up */}
                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--pr-text)]">
                    <RankIcon rank={selectedPokemon.rank} size={15} className="text-[var(--pr-accent-emerald)]" />
                    <span>Level Up / Rango</span>
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    Rango attuale:{' '}
                    <strong className="text-[var(--pr-text)]">
                      {(RANK_CONFIGS[selectedPokemon.rank] ?? RANK_CONFIGS.starter).nameIt}
                    </strong>
                    {nextRankConfig
                      ? ` → Prossimo: ${nextRankConfig.nameIt}`
                      : ' (Rango massimo raggiunto)'}
                  </p>
                  {nextRankConfig && (
                    <button
                      type="button"
                      onClick={handleRankUp}
                      disabled={
                        spendTpOnRankUp &&
                        selectedPokemon.trainingPoints <
                          nextRankConfig.rankUpTpCost
                      }
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-on-emerald)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <RankIcon rank={nextRankConfig.id} size={14} />
                      <span>Promuovi a {nextRankConfig.nameIt}</span>
                    </button>
                  )}
                </div>

                {/* Evoluzione */}
                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--pr-accent-violet)]">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Evoluzione</span>
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    {selectedEvolutionReadiness?.isReady
                      ? selectedEvolutionReadiness.summaryIt
                      : selectedSpecies.evolutionInfoIt || 'Verifica i requisiti di evoluzione.'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedEvolutionReadiness?.readyOptions
                      .filter(
                        (opt) =>
                          Boolean(opt.requiredStoneItemId) &&
                          (normalizeEvolutionItemKey(
                            selectedPokemon.heldItem,
                          ) ===
                            normalizeEvolutionItemKey(
                              opt.requiredStoneItemId,
                            ) ||
                            getInventoryCount(
                              normalizedTrainer,
                              opt.requiredStoneItemId!,
                            ) > 0),
                      )
                      .map((opt) => {
                        const stoneId = opt.requiredStoneItemId!;
                        const stoneName =
                          data.itemsMap[stoneId]?.nameIt ?? stoneId;
                        return (
                          <button
                            key={`prog-${opt.targetSpecies.id}-${stoneId}`}
                            type="button"
                            disabled={evolveBusy}
                            onClick={() =>
                              void handleOneClickStoneEvolve(
                                opt.targetSpecies,
                                stoneId,
                              )
                            }
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[var(--pr-accent-violet)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-on-violet)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              Usa {stoneName} → {opt.targetSpecies.name}
                            </span>
                          </button>
                        );
                      })}
                    <button
                      type="button"
                      onClick={handleOpenEvolveModal}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/25"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Apri Evoluzione</span>
                    </button>
                  </div>
                </div>

                {/* Vitamine & Superare i Limiti */}
                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-[var(--pr-text)]">
                    Vitamine &amp; Superare i Limiti
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    Vitamine usate:{' '}
                    <strong className="font-mono-num text-[var(--pr-text)]">
                      {selectedVitaminsUsed}/{MAX_TOTAL_VITAMINS_PER_POKEMON}
                    </strong>{' '}
                    (gestibili direttamente dagli Attributi e dal pulsante PS).
                  </p>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    Superare i Limiti:{' '}
                    {nextRankId &&
                    canOvercomeLimits(
                      selectedPokemon,
                      selectedSpecies,
                      nextRankId,
                    ).allowed ? (
                      <span className="font-semibold text-[var(--pr-accent-emerald)]">
                        Disponibile — apri Gestisci Mosse
                      </span>
                    ) : (
                      <span>richiede Legame (Felicità + Lealtà) ≥ 7 e PA</span>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenMovesModal}
                    className="pr-btn-secondary min-h-9 px-3 py-1.5 text-xs"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Apri Learnset / Supera Limiti</span>
                  </button>
                </div>

                {/* Riallenamento */}
                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-[var(--pr-accent-sky)]">
                    Riallenamento (pag. 116)
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    PA disponibili:{' '}
                    <strong className="font-mono-num text-[var(--pr-accent-gold)]">
                      {selectedPokemon.trainingPoints}
                    </strong>{' '}
                    · Costo reset punti di Rango:{' '}
                    <strong className="font-mono-num text-[var(--pr-text)]">
                      {getRetrainTpCost(selectedPokemon.rank)} PA
                    </strong>
                    .
                  </p>
                  <button
                    type="button"
                    onClick={() => handleRetrain(true)}
                    disabled={
                      selectedPokemon.trainingPoints <
                      getRetrainTpCost(selectedPokemon.rank)
                    }
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/15 px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/25 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Riallena ({getRetrainTpCost(selectedPokemon.rank)} PA)
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
          </div>
        </section>
      )}

      {/* Live Room Participants Teams */}
      {effectiveSubTab === 'compagni' && isLive && roomDoc && (
        <section
          aria-label="Squadre dei partecipanti nella Stanza Live"
          className="pr-card-editorial"
        >
          <div className="pr-sheet-header">
            <div className="flex items-center gap-2">
              <Radio
                className="h-4 w-4 animate-pulse text-[var(--pr-accent-emerald)]"
                aria-hidden="true"
              />
              <h2 className="font-display text-base font-bold text-[var(--pr-text)]">
                Squadre nella Stanza Live ({roomCode})
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-normal text-[var(--pr-text-muted)]">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {otherParticipants.length === 0
                  ? 'Nessun altro giocatore ancora connesso'
                  : `${otherParticipants.length} ${
                      otherParticipants.length === 1
                        ? 'altro partecipante'
                        : 'altri partecipanti'
                    }`}
              </span>
            </span>
          </div>

          <div className="space-y-4 p-4 sm:p-5">
          {otherParticipants.length === 0 ? (
            <p className="text-xs text-[var(--pr-text-muted)]">
              Quando altri giocatori entreranno con il codice{' '}
              <code className="font-mono-num font-semibold text-[var(--pr-accent-emerald)]">{roomCode}</code>
              , le loro squadre appariranno qui in tempo reale e saranno
              selezionabili in Arena.
            </p>
          ) : (
            <div className="space-y-4">
              {otherParticipants.map((participant) => {
                const roomDefMode = roomDoc.defenseMode;
                return (
                  <div
                    key={participant.playerId}
                    className="pr-panel-inset space-y-3 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-[var(--pr-text)]">
                          {participant.trainerName}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ${
                            participant.role === 'master'
                              ? 'bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]'
                              : 'bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                          }`}
                        >
                          {participant.role === 'master' && (
                            <Crown className="h-3 w-3" aria-hidden="true" />
                          )}
                          {participant.role === 'master' ? 'Master' : 'Giocatore'}
                        </span>
                        <RankBadge rank={participant.trainerRank} />
                      </div>
                      <span className="font-mono-num text-xs text-[var(--pr-text-muted)]">
                        {(participant.team ?? []).length} Pokémon
                      </span>
                    </div>

                    {(participant.team ?? []).length === 0 ? (
                      <p className="text-xs text-[var(--pr-text-subtle)]">
                        Nessun Pokémon in squadra al momento.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                        {(participant.team ?? []).map((pkmn) => {
                          const sp = data.speciesMap[pkmn.speciesId];
                          const stats = sp
                            ? calculateDerivedStats(pkmn, sp, roomDefMode)
                            : null;
                          const maxHp = stats?.maxHp ?? Math.max(1, pkmn.currentHp);
                          const hpPct = Math.min(
                            100,
                            Math.max(0, Math.round((pkmn.currentHp / maxHp) * 100)),
                          );
                          const refId = makeCombatantRef(
                            participant.playerId,
                            pkmn.instanceId,
                          );

                          return (
                            <div
                              key={pkmn.instanceId}
                              className="flex flex-col justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3"
                            >
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <PokemonSprite
                                      species={sp}
                                      speciesId={pkmn.speciesId}
                                      name={sp?.name ?? pkmn.nickname}
                                      typeChart={data.typeChart}
                                      size="sm"
                                    />
                                    <div className="min-w-0">
                                      <div className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                                        {pkmn.nickname}
                                      </div>
                                      <div className="truncate text-[11px] text-[var(--pr-text-muted)]">
                                        {sp?.name ?? pkmn.speciesId}
                                      </div>
                                    </div>
                                  </div>
                                  <RankBadge rank={pkmn.rank} />
                                </div>

                                {sp && (
                                  <div className="mt-1.5 flex flex-wrap gap-1">
                                    {sp.types.map((t) => (
                                      <TypeBadge
                                        key={t}
                                        type={t}
                                        typeChart={data.typeChart}
                                        size="sm"
                                      />
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="font-mono-num inline-flex items-center gap-1 text-[var(--pr-text-muted)]">
                                    <HpHeartIcon size={11} className="shrink-0 text-[var(--pr-accent-crimson)]" />
                                    PS {pkmn.currentHp}/{maxHp}
                                  </span>
                                  {(pkmn.statuses ?? []).length > 0 && (
                                    <span className="inline-flex items-center gap-1 text-[var(--pr-accent-gold)]">
                                      {(pkmn.statuses ?? [])
                                        .slice(0, 3)
                                        .map((st, idx) => (
                                          <StatusIcon
                                            key={`${st.id}-${idx}`}
                                            status={st.id}
                                            size={12}
                                            title={STATUS_LABELS_IT[st.id] ?? st.id}
                                          />
                                        ))}
                                    </span>
                                  )}
                                </div>
                                <div className="pr-hp-track h-1.5">
                                  <div
                                    className="pr-hp-fill"
                                    style={{
                                      width: `${hpPct}%`,
                                      backgroundColor: hpFillColor(hpPct),
                                    }}
                                  />
                                </div>

                                {roomRole === 'master' && (
                                  <div className="flex items-center gap-1.5 pt-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void setRoomAttacker(refId);
                                        setActiveTab('arena');
                                      }}
                                      className="pr-btn-secondary flex-1 px-2 py-1 text-[11px]"
                                    >
                                      Attaccante
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void setRoomDefender(refId);
                                        setActiveTab('arena');
                                      }}
                                      className="pr-btn-secondary flex-1 px-2 py-1 text-[11px]"
                                    >
                                      Difensore
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </section>
      )}

      {/* Blocco 3 (alpha-1.0.S + v3.0-H): Fuori-Lotta — Centro Pokémon, Allenamento, Riposo/Accampamento & Pensione */}
      {effectiveSubTab === 'uova' && (
      <details open className="pr-card-editorial group">
        <summary className="pr-sheet-header flex-wrap cursor-pointer list-none transition-colors hover:bg-[var(--pr-surface-hover)] [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
            <Sparkles className="h-4 w-4 text-[var(--pr-accent-emerald)]" aria-hidden="true" />
            Attività Fuori-Lotta (Centro Pokémon, Allenamento, Riposo /
            Accampamento &amp; Pensione)
          </span>
          <span className="flex flex-wrap items-center gap-2 text-[11px] font-normal text-[var(--pr-text-muted)]">
            {injuredPokemonCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-accent-crimson)]/12 px-1.5 py-0.5 font-semibold text-[var(--pr-accent-crimson)]">
                <HpHeartIcon size={11} className="shrink-0" />
                {injuredPokemonCount} ferit
                {injuredPokemonCount === 1 ? 'o' : 'i'}
              </span>
            )}
            {readyEggsCount > 0 && (
              <span className="rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 font-semibold text-[var(--pr-accent-gold)]">
                🐣 {readyEggsCount}{' '}
                {readyEggsCount === 1 ? 'Uovo pronto' : 'Uova pronte'}
              </span>
            )}
            <span className="font-mono-num">
              Razioni Cibo:{' '}
              {getInventoryCount(normalizedTrainer, 'cibo-pokemon')}
            </span>
          </span>
        </summary>

        <div className="space-y-3 p-4">
          {outOfCombatNotice && (
            <p className="rounded-xl border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/12 px-3 py-2 text-xs text-[var(--pr-text)]">
              {outOfCombatNotice}
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {/* Centro Pokémon 1-clic */}
            <div className="pr-panel-inset space-y-2 border-[var(--pr-accent-emerald)]/35 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-emerald)]">
                <HpHeartIcon size={13} className="shrink-0" />
                <span>Centro Pokémon (1-clic)</span>
              </div>
              <div className="space-y-1.5 text-xs text-[var(--pr-text-muted)]">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={centerIncludePcBox}
                    onChange={(e) => setCenterIncludePcBox(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-emerald-500"
                  />
                  <span>Includi Box PC ({box.length})</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={centerRechargeKeyStone}
                    onChange={(e) =>
                      setCenterRechargeKeyStone(e.target.checked)
                    }
                    className="h-3.5 w-3.5 rounded accent-emerald-500"
                  />
                  <span>Ricarica Pietrachiave 10/10</span>
                </label>
              </div>
              <button
                type="button"
                disabled={
                  centerBusy ||
                  (team.length === 0 &&
                    (!centerIncludePcBox || box.length === 0))
                }
                onClick={() => void handlePokemonCenterHeal()}
                className="w-full rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-emerald)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-50"
              >
                {centerBusy
                  ? 'Cura in corso...'
                  : 'Cura al 100% (PS, PV, Stati, Letali)'}
              </button>
            </div>

            {/* Sessione di Allenamento */}
            <div className="pr-panel-inset space-y-2 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-gold)]">
                <D6SuccessIcon size={14} className="shrink-0" />
                <span>Sessione di Allenamento (p. 113)</span>
              </div>
              {selectedPokemon ? (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Attributo Allenamento"
                      value={trainAttr}
                      onChange={(e) =>
                        setTrainAttr(e.target.value as PhysicalAttributeKey)
                      }
                      className="pr-input px-2 py-1 text-xs"
                    >
                      {PHYSICAL_ATTRS.map((a) => (
                        <option key={a.key} value={a.key}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Abilità Allenamento"
                      value={trainSkill}
                      onChange={(e) =>
                        setTrainSkill(e.target.value as PokemonSkillKey)
                      }
                      className="pr-input px-2 py-1 text-xs"
                    >
                      {SKILL_GROUPS.flatMap((g) => g.items).map((sk) => (
                        <option key={sk.key} value={sk.key}>
                          {sk.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const res = runTrainingSession(
                        selectedPokemon,
                        trainAttr,
                        trainSkill,
                        2,
                      );
                      updatePokemon(
                        selectedPokemon.instanceId,
                        res.updatedPokemon,
                      );
                      setOutOfCombatNotice(res.summaryText);
                      if (isLive) void appendRoomLog('info', res.summaryText);
                      else appendCombatLog('info', res.summaryText);
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-gold)] transition-colors hover:bg-[var(--pr-accent-gold)]/25"
                  >
                    <D6SuccessIcon size={13} className="shrink-0" />
                    <span>Allena {selectedPokemon.nickname} (+PA / Legame)</span>
                  </button>
                </>
              ) : (
                <p className="text-xs text-[var(--pr-text-subtle)]">
                  Seleziona un Pokémon della squadra.
                </p>
              )}
            </div>

            {/* Riposo / Accampamento */}
            <div className="pr-panel-inset space-y-2 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-emerald)]">
                Riposo / Accampamento (pp. 110–112)
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--pr-text-muted)]">
                <input
                  type="checkbox"
                  checked={consumeCampFood}
                  onChange={(e) => setConsumeCampFood(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-emerald-500"
                />
                <span>
                  Consuma Cibo Pokémon (
                  {getInventoryCount(normalizedTrainer, 'cibo-pokemon')}{' '}
                  disp.)
                </span>
              </label>
              <button
                type="button"
                disabled={campRestBusy || team.length === 0}
                onClick={() => void handleCampRest()}
                className="w-full rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-emerald)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {campRestBusy
                  ? 'Riposo in corso...'
                  : 'Riposa & Recupera PS / PV / Mega (10/10)'}
              </button>
            </div>

            {/* Pensione Pokémon */}
            <div className="pr-panel-inset space-y-2 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-sky)]">
                Pensione Pokémon (p. 117 · 1d6 PA/giorno)
              </div>
              {selectedPokemon ? (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={14}
                    value={daycareDaysDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setDaycareDaysDraft(raw);
                      if (raw.trim() !== '') {
                        setDaycareDays(clampInt(raw, 1, 14, 1));
                      }
                    }}
                    onBlur={() => {
                      const clamped = clampInt(daycareDaysDraft, 1, 14, 1);
                      setDaycareDays(clamped);
                      setDaycareDaysDraft(String(clamped));
                    }}
                    className="pr-input font-mono-num w-16 px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const safeDays = Math.min(
                        14,
                        Math.max(1, Math.trunc(daycareDays) || 1),
                      );
                      const res = runDaycareStay(selectedPokemon, safeDays);
                      updatePokemon(
                        selectedPokemon.instanceId,
                        res.updatedPokemon,
                      );
                      setOutOfCombatNotice(res.summaryText);
                      if (isLive) void appendRoomLog('info', res.summaryText);
                      else appendCombatLog('info', res.summaryText);
                    }}
                    className="flex-1 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/15 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)] transition-colors hover:bg-[var(--pr-accent-sky)]/25"
                  >
                    Ritira dopo {daycareDays}g
                  </button>
                </div>
              ) : (
                <p className="text-xs text-[var(--pr-text-subtle)]">
                  Seleziona un Pokémon della squadra.
                </p>
              )}
            </div>
          </div>
        </div>
      </details>
      )}
      </div>
      {visibleSubTabs
        .filter((tabId) => tabId !== effectiveSubTab)
        .map((tabId) => (
          <div
            key={tabId}
            role="tabpanel"
            id={`${subTabsBaseId}-panel-${tabId}`}
            aria-labelledby={`${subTabsBaseId}-tab-${tabId}`}
            hidden
          />
        ))}

      {/* Add Pokémon Modal */}
      <dialog
        ref={addDialogRef}
        aria-labelledby={addTitleId}
        onClose={() => setAddModalOpen(false)}
        className="pr-dialog max-h-[90dvh] overflow-y-auto"
      >
        <div className="pr-sheet-header px-5 py-4">
          <h2 id={addTitleId} className="font-display flex items-center gap-2 text-lg font-bold text-[var(--pr-text)]">
            <PokeballIcon size={18} className="shrink-0 text-[var(--pr-accent-crimson)]" />
            <span>Aggiungi Pokémon dal Pokédex</span>
          </h2>
          <button
            type="button"
            onClick={() => setAddModalOpen(false)}
            aria-label="Chiudi finestra"
            className="pr-btn-secondary h-8 w-8 p-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleCreatePokemon} className="space-y-4 p-5">
          <SpeciesPicker
            pokedex={data.pokedex}
            typeChart={data.typeChart}
            selectedSpeciesId={newSpeciesId}
            onSelect={(sp) => {
              setNewSpeciesId(sp.id);
              setNewAbilityId(sp.abilities[0] ?? '');
            }}
            idPrefix="team-add-species"
            label="Specie"
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="add-nickname"
                className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
              >
                Soprannome (opzionale)
              </label>
              <input
                id="add-nickname"
                type="text"
                value={newNickname}
                onChange={(e) => setNewNickname(e.target.value)}
                placeholder={data.speciesMap[newSpeciesId]?.name ?? ''}
                className="pr-input"
              />
            </div>

            <div>
              <label
                htmlFor="add-rank"
                className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
              >
                Rango Iniziale
              </label>
              <select
                id="add-rank"
                value={newRank}
                onChange={(e) => setNewRank(e.target.value as RankId)}
                className="pr-input"
              >
                {RANK_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {(RANK_CONFIGS[r] ?? RANK_CONFIGS.starter).nameIt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="add-ability"
              className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
            >
              Abilità
            </label>
            <select
              id="add-ability"
              value={newAbilityId}
              onChange={(e) => setNewAbilityId(e.target.value)}
              className="pr-input"
            >
              {(data.speciesMap[newSpeciesId]?.abilities ?? []).map((ab) => (
                <option key={ab} value={ab}>
                  {data.abilitiesMap[ab]?.nameIt ?? ab}
                </option>
              ))}
            </select>
            {data.abilitiesMap[newAbilityId] && (
              <p className="mt-1.5 text-xs text-[var(--pr-text-muted)]">
                {data.abilitiesMap[newAbilityId].effectIt}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--pr-border)] pt-3">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="pr-btn-secondary text-sm"
            >
              Annulla
            </button>
            <button
              type="submit"
              className="pr-btn-primary text-sm"
            >
              Aggiungi in Squadra
            </button>
          </div>
        </form>
      </dialog>

      {/* Manage Moves Modal */}
      <dialog
        ref={movesDialogRef}
        aria-labelledby={movesTitleId}
        onClose={() => setMovesModalOpen(false)}
        className="pr-dialog max-h-[90dvh] overflow-y-auto"
      >
        <div className="pr-sheet-header px-5 py-4">
          <div>
            <h2 id={movesTitleId} className="font-display text-lg font-bold text-[var(--pr-text)]">
              Mosse Apprendibili — {selectedPokemon?.nickname}
            </h2>
            {selectedPokemon && derived && (
              <p className="font-mono-num text-xs font-normal text-[var(--pr-text-muted)]">
                Selezionate: {(selectedPokemon.knownMoveIds ?? []).length} /{' '}
                {derived.maxKnownMoves} (Rango{' '}
                {(RANK_CONFIGS[selectedPokemon.rank] ?? RANK_CONFIGS.starter).nameIt})
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMovesModalOpen(false)}
            aria-label="Chiudi gestione mosse"
            className="pr-btn-secondary h-8 w-8 p-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {selectedPokemon && selectedSpecies && derived && (
          <div className="space-y-3 p-5">
            {/* Mode Toggle & Search Toolbar */}
            <div className="pr-panel-inset space-y-2.5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label="Modalità elenco mosse"
                  className="inline-flex rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={moveMode === 'species'}
                    onClick={() => {
                      setMoveMode('species');
                      setMoveVisibleCount(60);
                    }}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      moveMode === 'species'
                        ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-accent)]'
                        : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    Lista Specie ({selectedSpecies.learnset.length})
                  </button>
                  <button
                    type="button"
                    aria-pressed={moveMode === 'all'}
                    onClick={() => {
                      setMoveMode('all');
                      setMoveRankFilter('');
                      setMoveVisibleCount(60);
                    }}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      moveMode === 'all'
                        ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-accent)]'
                        : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    Tutte le Mosse / MT ({data.moves.length})
                  </button>
                </div>

                <span className="font-mono-num text-xs font-medium text-[var(--pr-text-muted)]">
                  {filteredMoves.length}{' '}
                  {filteredMoves.length === 1 ? 'mossa' : 'mosse'}
                </span>
              </div>

              <div className="relative">
                <label htmlFor={moveSearchId} className="sr-only">
                  Cerca mossa
                </label>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--pr-text-muted)]"
                  aria-hidden="true"
                />
                <input
                  id={moveSearchId}
                  type="search"
                  value={moveQuery}
                  onChange={(e) => {
                    setMoveQuery(e.target.value);
                    setMoveVisibleCount(60);
                  }}
                  placeholder="Cerca mossa per nome o effetto..."
                  className="pr-input py-1.5 pl-9 pr-3 placeholder:text-[var(--pr-text-subtle)]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-[130px] flex-1">
                  <label htmlFor={moveTypeId} className="sr-only">
                    Filtra per Tipo
                  </label>
                  <select
                    id={moveTypeId}
                    value={moveTypeFilter}
                    onChange={(e) => {
                      setMoveTypeFilter(e.target.value as PokemonType | '');
                      setMoveVisibleCount(60);
                    }}
                    className="pr-input px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Tutti i Tipi</option>
                    {moveTypeOptions.map((t) => (
                      <option key={t} value={t}>
                        {data.typeChart[t]?.nameIt ?? t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-[130px] flex-1">
                  <label htmlFor={moveCategoryId} className="sr-only">
                    Filtra per Categoria
                  </label>
                  <select
                    id={moveCategoryId}
                    value={moveCategoryFilter}
                    onChange={(e) => {
                      setMoveCategoryFilter(
                        e.target.value as MoveCategory | '',
                      );
                      setMoveVisibleCount(60);
                    }}
                    className="pr-input px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Tutte le Categorie</option>
                    <option value="Physical">Fisica</option>
                    <option value="Special">Speciale</option>
                    <option value="Support">Supporto</option>
                  </select>
                </div>

                {moveMode === 'species' && (
                  <div className="min-w-[130px] flex-1">
                    <label htmlFor={moveRankId} className="sr-only">
                      Filtra per Rango
                    </label>
                    <select
                      id={moveRankId}
                      value={moveRankFilter}
                      onChange={(e) => {
                        setMoveRankFilter(e.target.value as RankId | '');
                        setMoveVisibleCount(60);
                      }}
                      className="pr-input px-2.5 py-1.5 text-xs"
                    >
                      <option value="">Tutti i Ranghi</option>
                      {RANK_ORDER.map((r) => (
                        <option key={r} value={r}>
                          {(RANK_CONFIGS[r] ?? RANK_CONFIGS.starter).nameIt}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {(moveQuery ||
                  moveTypeFilter ||
                  moveCategoryFilter ||
                  (moveMode === 'species' && moveRankFilter)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoveQuery('');
                      setMoveTypeFilter('');
                      setMoveCategoryFilter('');
                      setMoveRankFilter('');
                      setMoveVisibleCount(60);
                    }}
                    className="pr-btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-[52vh] space-y-2 overflow-y-auto pr-1">
              {filteredMoves.length === 0 ? (
                <p className="pr-panel-inset border-dashed border-[var(--pr-border-strong)] p-6 text-center text-sm text-[var(--pr-text-muted)]">
                  Nessuna mossa trovata con i filtri selezionati.
                </p>
              ) : (
                filteredMoves
                  .slice(0, moveVisibleCount)
                  .map(({ move, rank, unlocked, isCurrentRank }, idx) => {
                    const knownMoveIds = selectedPokemon.knownMoveIds ?? [];
                    const isKnown = knownMoveIds.includes(move.id);
                    const atCap = knownMoveIds.length >= derived.maxKnownMoves;
                    const categoryLabel =
                      move.category === 'Physical'
                        ? 'Fisica'
                        : move.category === 'Special'
                          ? 'Speciale'
                          : 'Supporto';

                    return (
                      <div
                        key={`${move.id}-${idx}`}
                        className={`picker-item-deferred flex items-center justify-between gap-3 rounded-xl border p-3 ${
                          unlocked
                            ? 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)]'
                            : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)]/55 opacity-60'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display inline-flex items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
                              <MoveCategoryIcon
                                category={move.category}
                                size={15}
                                className="shrink-0 text-[var(--pr-text-muted)]"
                                title={categoryLabel}
                              />
                              <span>{move.nameIt}</span>
                            </span>
                            <TypeBadge
                              type={move.type}
                              typeChart={data.typeChart}
                              size="sm"
                            />
                            <span className="font-mono-num rounded bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--pr-text-muted)]">
                              {categoryLabel}
                              {move.power > 0 ? ` · Pot. ${move.power}` : ''}
                            </span>
                            {rank && <RankBadge rank={rank} />}
                            {isCurrentRank && (
                              <span className="rounded bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                                Sbloccata a questo Rango
                              </span>
                            )}
                            {selectedPokemon.overcomeLimitMoveId === move.id && (
                              <span className="rounded bg-[var(--pr-accent-violet)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-violet)]">
                                Supera i Limiti
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--pr-text-muted)]">
                            {move.effectIt}
                          </p>
                        </div>

                        {!unlocked && moveMode === 'species' && rank ? (
                          isKnown ? (
                            <button
                              type="button"
                              onClick={() => handleToggleMove(move.id)}
                              className="shrink-0 rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/15 px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-emerald)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25"
                            >
                              Dimentica
                            </button>
                          ) : (
                            (() => {
                              const oc = canOvercomeLimits(
                                selectedPokemon,
                                selectedSpecies,
                                rank,
                                true,
                              );
                              return (
                                <button
                                  type="button"
                                  disabled={!oc.allowed || isKnown || atCap}
                                  title={
                                    oc.reasonIt ??
                                    `Supera i Limiti (pag. 115): impara per ${oc.tpCost} PA`
                                  }
                                  onClick={() =>
                                    handleLearnOvercomeLimits(move.id, rank)
                                  }
                                  className="shrink-0 rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-violet)] transition-colors hover:bg-[var(--pr-accent-violet)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  {oc.allowed
                                    ? `Supera Limiti (${oc.tpCost} PA)`
                                    : `Rango ${(RANK_CONFIGS[rank] ?? RANK_CONFIGS.starter).nameIt}`}
                                </button>
                              );
                            })()
                          )
                        ) : (
                          <div className="flex shrink-0 items-center gap-1.5">
                            {!isKnown && !atCap && moveMode === 'species' && (
                              <button
                                type="button"
                                title="Ricorda Mossa del Learnset spendendo 1 PA"
                                onClick={() => {
                                  const res = rememberMoveWithTp(
                                    selectedPokemon,
                                    selectedSpecies,
                                    move.id,
                                    1,
                                  );
                                  if (!res.ok) {
                                    setOvercomeError(res.errorIt ?? null);
                                  } else {
                                    setOvercomeError(null);
                                    updatePokemon(
                                      selectedPokemon.instanceId,
                                      res.updatedPokemon,
                                    );
                                  }
                                }}
                                className="rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/15 px-2 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/25"
                              >
                                Ricorda (1 PA)
                              </button>
                            )}
                            {!isKnown && !atCap && moveMode === 'all' && (
                              <button
                                type="button"
                                title="Insegnamosse / Move Tutor (3 PA)"
                                onClick={() => {
                                  const res = teachMoveViaTutor(
                                    selectedPokemon,
                                    move.id,
                                    3,
                                  );
                                  if (!res.ok) {
                                    setOvercomeError(res.errorIt ?? null);
                                  } else {
                                    setOvercomeError(null);
                                    updatePokemon(
                                      selectedPokemon.instanceId,
                                      res.updatedPokemon,
                                    );
                                  }
                                }}
                                className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 px-2 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/25"
                              >
                                Tutor (3 PA)
                              </button>
                            )}
                            {(isKnown ||
                              moveMode !== 'all' ||
                              isMasterControl) && (
                              <button
                                type="button"
                                disabled={!isKnown && atCap}
                                onClick={() => handleToggleMove(move.id)}
                                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                                  isKnown
                                    ? 'border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/15 text-[var(--pr-accent-emerald)] hover:bg-[var(--pr-accent-emerald)]/25'
                                    : 'pr-btn-secondary py-1.5 text-xs'
                                }`}
                              >
                                {isKnown ? 'Dimentica' : 'Impara'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
              )}

              {filteredMoves.length > moveVisibleCount && (
                <button
                  type="button"
                  onClick={() => setMoveVisibleCount((c) => c + 60)}
                  className="pr-btn-secondary w-full py-2 text-xs"
                >
                  Mostra altre (+
                  {Math.min(60, filteredMoves.length - moveVisibleCount)})
                </button>
              )}
            </div>

            {overcomeError && (
              <p className="rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 px-3 py-2 text-xs text-[var(--pr-accent-crimson)]">
                {overcomeError}
              </p>
            )}

            <div className="flex justify-end border-t border-[var(--pr-border)] pt-3">
              <button
                type="button"
                onClick={() => setMovesModalOpen(false)}
                className="pr-btn-primary text-sm"
              >
                Fatto
              </button>
            </div>
          </div>
        )}
      </dialog>

      {/* Evolution Modal */}
      <dialog
        ref={evolveDialogRef}
        aria-labelledby={evolveTitleId}
        onClose={() => setEvolveModalOpen(false)}
        className="pr-dialog max-h-[90dvh] w-[min(95vw,36rem)] overflow-y-auto"
      >
        {selectedPokemon && selectedSpecies && (
          <form onSubmit={handleConfirmEvolve} className="overflow-hidden">
            <div className="pr-sheet-header px-5 py-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-[var(--pr-accent-violet)]" aria-hidden="true" />
                <h2
                  id={evolveTitleId}
                  className="font-display text-base font-bold text-[var(--pr-text)]"
                >
                  Evolvi {selectedPokemon.nickname}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEvolveModalOpen(false)}
                aria-label="Chiudi modale evoluzione"
                className="pr-btn-secondary h-8 w-8 p-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 p-5">
            <div className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 p-3 text-xs text-[var(--pr-text-muted)]">
              <span>
                <strong className="text-[var(--pr-text)]">Info Pokédex:</strong>{' '}
                {selectedSpecies.evolutionInfoIt} • PA attuali:{' '}
                <strong className="font-mono-num text-[var(--pr-accent-gold)]">
                  {selectedPokemon.trainingPoints}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text)]">
                <RankIcon rank={selectedPokemon.rank} size={13} />
                <span>
                  {(RANK_CONFIGS[selectedPokemon.rank] ?? RANK_CONFIGS.starter).nameIt}
                </span>
              </span>
            </div>

            {evolutionItemStatus &&
              (evolutionItemStatus.requirement.isTradeEvolution ||
                evolutionItemStatus.requirement.acceptedItemIds.length > 0) && (
                <div
                  className={`space-y-2 rounded-xl border p-3 text-xs ${
                    evolutionItemStatus.consumeHeldItem
                      ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/12 text-[var(--pr-text)]'
                      : evolutionItemStatus.consumeInventoryItemId
                        ? 'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/12 text-[var(--pr-text)]'
                        : evolutionItemStatus.warning
                          ? 'border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 text-[var(--pr-text)]'
                          : 'border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/12 text-[var(--pr-text)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {evolutionItemStatus.requirement.isTradeEvolution && (
                      <span className="rounded-full border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/15 px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-violet)]">
                        🔄 Evoluzione da Scambio
                      </span>
                    )}
                    {evolutionItemStatus.consumeHeldItem &&
                      evolutionItemStatus.matchedItemNameIt && (
                        <span className="font-semibold text-[var(--pr-accent-emerald)]">
                          ✅ Equipaggiato: {evolutionItemStatus.matchedItemNameIt}
                        </span>
                      )}
                    {!evolutionItemStatus.consumeHeldItem &&
                      evolutionItemStatus.consumeInventoryItemId &&
                      evolutionItemStatus.matchedItemNameIt && (
                        <span className="font-semibold text-[var(--pr-accent-sky)]">
                          🎒 Nello Zaino: {evolutionItemStatus.matchedItemNameIt}{' '}
                          (×
                          {getInventoryCount(
                            normalizedTrainer,
                            evolutionItemStatus.consumeInventoryItemId,
                          )}
                          )
                        </span>
                      )}
                  </div>

                  {evolutionItemStatus.consumeHeldItem && (
                    <label className="flex cursor-pointer items-center gap-2 text-[var(--pr-text)]">
                      <input
                        type="checkbox"
                        checked={evolveConsumeItem}
                        onChange={(e) => setEvolveConsumeItem(e.target.checked)}
                        className="h-4 w-4 rounded accent-emerald-400"
                      />
                      <span>Consuma strumento tenuto all&apos;evoluzione</span>
                    </label>
                  )}

                  {!evolutionItemStatus.consumeHeldItem &&
                    evolutionItemStatus.consumeInventoryItemId && (
                      <label className="flex cursor-pointer items-center gap-2 text-[var(--pr-text)]">
                        <input
                          type="checkbox"
                          checked={evolveConsumeItem}
                          onChange={(e) =>
                            setEvolveConsumeItem(e.target.checked)
                          }
                          className="h-4 w-4 rounded accent-sky-400"
                        />
                        <span>Consuma ×1 dallo Zaino all&apos;evoluzione</span>
                      </label>
                    )}

                  {evolutionItemStatus.warning && (
                    <p className="text-[var(--pr-accent-gold)]">
                      ⚠️{' '}
                      {evolutionItemStatus.requirement.requiredItemNameIt
                        ? `${evolutionItemStatus.requirement.requiredItemNameIt} non trovato su Pokémon o Zaino — puoi comunque evolvere per scelta narrativa / scambio Master`
                        : evolutionItemStatus.warning}
                    </p>
                  )}
                </div>
              )}

            {selectedEvolutionReadiness && (
              <div
                className={`space-y-2 rounded-xl border p-3 text-xs ${
                  selectedEvolutionReadiness.isReady
                    ? 'border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/12 text-[var(--pr-text)]'
                    : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-bold ${selectedEvolutionReadiness.isReady ? 'text-[var(--pr-accent-violet)]' : 'text-[var(--pr-text)]'}`}>
                    {selectedEvolutionReadiness.isReady
                      ? '✨ Pronto ad evolversi'
                      : 'Stato Evoluzione'}
                  </span>
                </div>
                <p>{selectedEvolutionReadiness.summaryIt}</p>
                {selectedEvolutionReadiness.readyOptions.some(
                  (opt) =>
                    Boolean(opt.requiredStoneItemId) &&
                    (normalizeEvolutionItemKey(selectedPokemon.heldItem) ===
                      normalizeEvolutionItemKey(opt.requiredStoneItemId) ||
                      getInventoryCount(
                        normalizedTrainer,
                        opt.requiredStoneItemId!,
                      ) > 0),
                ) && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedEvolutionReadiness.readyOptions
                      .filter(
                        (opt) =>
                          Boolean(opt.requiredStoneItemId) &&
                          (normalizeEvolutionItemKey(
                            selectedPokemon.heldItem,
                          ) ===
                            normalizeEvolutionItemKey(
                              opt.requiredStoneItemId,
                            ) ||
                            getInventoryCount(
                              normalizedTrainer,
                              opt.requiredStoneItemId!,
                            ) > 0),
                      )
                      .map((opt) => {
                        const stoneId = opt.requiredStoneItemId!;
                        const stoneName =
                          data.itemsMap[stoneId]?.nameIt ?? stoneId;
                        const isHeldStone =
                          normalizeEvolutionItemKey(
                            selectedPokemon.heldItem,
                          ) === normalizeEvolutionItemKey(stoneId);
                        const qty = getInventoryCount(
                          normalizedTrainer,
                          stoneId,
                        );
                        return (
                          <button
                            key={`${opt.targetSpecies.id}-${stoneId}`}
                            type="button"
                            disabled={evolveBusy}
                            onClick={() =>
                              void handleOneClickStoneEvolve(
                                opt.targetSpecies,
                                stoneId,
                              )
                            }
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-violet)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-violet)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              Usa {stoneName} → Evolvi in{' '}
                              {opt.targetSpecies.name}{' '}
                              {isHeldStone ? '(Tenuto)' : `(×${qty})`}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            )}

            {evolutionCandidates.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[var(--pr-text-muted)]">
                  Evoluzioni suggerite:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {evolutionCandidates.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => handleSelectEvolveTarget(cand.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        evolveTargetId === cand.id
                          ? 'border-[var(--pr-accent-violet)] bg-[var(--pr-accent-violet)]/18 text-[var(--pr-accent-violet)]'
                          : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                      }`}
                    >
                      <span>{cand.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <SpeciesPicker
              pokedex={data.pokedex}
              typeChart={data.typeChart}
              selectedSpeciesId={evolveTargetId || selectedSpecies.id}
              onSelect={(sp) => handleSelectEvolveTarget(sp.id)}
              idPrefix="evolve-species"
              label="Specie evoluta (cerca nel Pokédex)"
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="evolve-tp-cost"
                  className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                >
                  Costo PA (Rapido 10 / Medio 30 / Lento 50 / Narrativo 0)
                </label>
                <input
                  id="evolve-tp-cost"
                  type="number"
                  min={0}
                  max={100}
                  value={evolveTpCostDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setEvolveTpCostDraft(raw);
                    if (raw.trim() !== '') {
                      setEvolveTpCost(clampInt(raw, 0, 100, 0));
                    }
                  }}
                  onBlur={() => {
                    const clamped = clampInt(evolveTpCostDraft, 0, 100, 0);
                    setEvolveTpCost(clamped);
                    setEvolveTpCostDraft(String(clamped));
                  }}
                  className="pr-input font-mono-num"
                />
              </div>

              <label className="pr-panel-inset flex items-center gap-2 self-end px-3 py-2 text-xs text-[var(--pr-text)]">
                <input
                  type="checkbox"
                  checked={evolveFreeRetrain}
                  onChange={(e) => setEvolveFreeRetrain(e.target.checked)}
                  className="h-4 w-4 rounded accent-purple-400"
                />
                <span>Riallenamento gratuito all&apos;evoluzione (pag. 116)</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--pr-border)] pt-3">
              <button
                type="button"
                onClick={() => setEvolveModalOpen(false)}
                className="pr-btn-secondary text-xs"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={
                  evolveBusy ||
                  !evolveTargetId ||
                  evolveTargetId === selectedSpecies.id ||
                  selectedPokemon.trainingPoints < evolveTpCost
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-violet)] px-4 py-2 text-xs font-bold text-[var(--pr-on-violet)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Conferma Evoluzione</span>
              </button>
            </div>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
