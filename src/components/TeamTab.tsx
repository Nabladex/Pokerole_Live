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
  ArrowUpCircle,
  BookOpen,
  Check,
  ChevronDown,
  Crown,
  Heart,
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
  Zap,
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
  parseEvolutionRequirement,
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
import { DotTrack } from './DotTrack';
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
  const hatchRoomEgg = useRoomStore((s) => s.hatchRoomEgg);
  const markRoomPokedexCaught = useRoomStore((s) => s.markRoomPokedexCaught);

  const isLive = Boolean(
    roomCode &&
      roomDoc &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const activeDefenseMode =
    isLive && roomDoc ? roomDoc.defenseMode : defenseMode;
  const lockManualPokedexAdd = isLive
    ? roomDoc?.arena?.lockManualPokedexAdd
    : arena.lockManualPokedexAdd;
  const isPokedexAddLocked =
    Boolean(lockManualPokedexAdd) &&
    roomStatus === 'connected' &&
    roomRole !== 'master';
  const [activeSubTab, setActiveSubTab] = useState<
    'squadra' | 'box' | 'uova' | 'compagni'
  >('squadra');
  const effectiveSubTab =
    activeSubTab === 'compagni' && roomStatus !== 'connected'
      ? 'squadra'
      : activeSubTab;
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
    } else {
      if (arena.attackerId) ids.add(arena.attackerId);
      if (arena.defenderId) ids.add(arena.defenderId);
      for (const id of arena.battlefield?.extraAttackerIds ?? []) {
        ids.add(id);
      }
      for (const id of arena.battlefield?.extraDefenderIds ?? []) {
        ids.add(id);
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

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [movesModalOpen, setMovesModalOpen] = useState(false);
  const [evolveModalOpen, setEvolveModalOpen] = useState(false);
  const [evolveTargetId, setEvolveTargetId] = useState<string>('');
  const [evolveTpCost, setEvolveTpCost] = useState<number>(30);
  const [trainAttr, setTrainAttr] = useState<PhysicalAttributeKey>('strength');
  const [trainSkill, setTrainSkill] = useState<PokemonSkillKey>('athletic');
  const [daycareDays, setDaycareDays] = useState<number>(1);
  const [consumeCampFood, setConsumeCampFood] = useState<boolean>(true);
  const [outOfCombatNotice, setOutOfCombatNotice] = useState<string | null>(
    null,
  );
  const [centerIncludePcBox, setCenterIncludePcBox] = useState<boolean>(false);
  const [centerRechargeKeyStone, setCenterRechargeKeyStone] =
    useState<boolean>(true);
  const [centerOptionsOpen, setCenterOptionsOpen] = useState<boolean>(false);
  const [centerBusy, setCenterBusy] = useState<boolean>(false);
  const [centerNotice, setCenterNotice] = useState<{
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
  const [eggNotes, setEggNotes] = useState<string>('');
  const [eggBusy, setEggBusy] = useState<boolean>(false);
  const [eggNotice, setEggNotice] = useState<{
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
        (pkmn) => (pkmn.lethalDamage ?? 0) > 0 || pkmn.statuses.length > 0,
      ).length,
    [team],
  );
  const [evolveFreeRetrain, setEvolveFreeRetrain] = useState<boolean>(false);
  const [evolveConsumeItem, setEvolveConsumeItem] = useState<boolean>(true);
  const [evolveBusy, setEvolveBusy] = useState<boolean>(false);
  const [vitaminBusy, setVitaminBusy] = useState<boolean>(false);
  const [masterVitaminOverride, setMasterVitaminOverride] =
    useState<boolean>(false);
  const [progressionNotice, setProgressionNotice] = useState<string | null>(null);
  const [pcBoxBusy, setPcBoxBusy] = useState(false);
  const [swapTargetBoxId, setSwapTargetBoxId] = useState<string | null>(null);
  const [confirmReleaseBoxId, setConfirmReleaseBoxId] = useState<string | null>(
    null,
  );
  const [pcBoxNotice, setPcBoxNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [overcomeError, setOvercomeError] = useState<string | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [rankUpBanner, setRankUpBanner] = useState<RankUpResult | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [statusToAdd, setStatusToAdd] = useState<StatusAilmentId>('paralysis');
  const [spendTpOnRankUp, setSpendTpOnRankUp] = useState(false);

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
  const addTitleId = useId();
  const movesTitleId = useId();
  const evolveTitleId = useId();
  const moveSearchId = useId();
  const moveTypeId = useId();
  const moveCategoryId = useId();
  const moveRankId = useId();

  useEffect(() => {
    const d = addDialogRef.current;
    if (!d) return;
    if (addModalOpen && !d.open) d.showModal();
    else if (!addModalOpen && d.open) d.close();
  }, [addModalOpen]);

  useEffect(() => {
    const d = movesDialogRef.current;
    if (!d) return;
    if (movesModalOpen && !d.open) d.showModal();
    else if (!movesModalOpen && d.open) d.close();
  }, [movesModalOpen]);

  useEffect(() => {
    const d = evolveDialogRef.current;
    if (!d) return;
    if (evolveModalOpen && !d.open) d.showModal();
    else if (!evolveModalOpen && d.open) d.close();
  }, [evolveModalOpen]);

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
    const sp = data.speciesMap[newSpeciesId];
    if (!sp) return;
    const created = createPokemonFromSpecies(sp, newRank, data.movesMap, {
      nickname: newNickname,
      abilityId: newAbilityId,
      defenseMode,
    });
    const res = addPokemonToTeam(created);
    if (!res.ok) {
      setStatusFeedback(res.reason ?? 'Squadra al completo.');
    } else {
      if (isLive && roomPlayerId) {
        void markRoomPokedexCaught([created.speciesId], roomPlayerId);
      }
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
          void appendRoomLog('info', msg);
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
    const totalDays = Math.max(1, Math.floor(eggTotalDays) || 5);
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
      setEggNotes('');
      setAddEggFormOpen(false);
      setEggsPanelOpen(true);
    }
  };

  const handleAdjustEggDays = (eggId: string, delta: number) => {
    const nextEggs = eggs.map((egg) => {
      if (egg.id !== eggId) return egg;
      const nextDays = Math.max(0, egg.daysRemaining + delta);
      const nextTotal = Math.max(egg.totalDays, nextDays, 1);
      return {
        ...egg,
        daysRemaining: nextDays,
        totalDays: nextTotal,
      };
    });
    updateTrainer({ eggs: nextEggs });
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
          void appendRoomLog('info', msg);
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
    return calculateDerivedStats(selectedPokemon, selectedSpecies, defenseMode);
  }, [selectedPokemon, selectedSpecies, defenseMode]);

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
      const oldStats = calculateDerivedStats(prev, selectedSpecies, defenseMode);
      const newStats = calculateDerivedStats(
        updated,
        selectedSpecies,
        defenseMode,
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
    const curVal = selectedPokemon.socialAttributes[key];
    const nextVal = curVal + delta;
    if (nextVal < 1 || nextVal > 5) return;
    if (delta > 0 && spending.socialPointsRemaining <= 0) return;

    updatePokemon(selectedPokemon.instanceId, (prev) => ({
      ...prev,
      socialAttributes: {
        ...prev.socialAttributes,
        [key]: nextVal,
      },
    }));
  };

  const handleChangeSkill = (key: PokemonSkillKey, delta: number) => {
    if (!selectedPokemon || !spending) return;
    const curVal = selectedPokemon.skills[key] ?? 0;
    const nextVal = curVal + delta;
    if (nextVal < 0 || nextVal > spending.skillLimit) return;
    if (delta > 0 && spending.skillPointsRemaining <= 0) return;

    updatePokemon(selectedPokemon.instanceId, (prev) => ({
      ...prev,
      skills: {
        ...prev.skills,
        [key]: nextVal,
      },
    }));
  };

  const handleRankUp = () => {
    if (!selectedPokemon || !selectedSpecies) return;
    const nextRank = getNextRank(selectedPokemon.rank);
    if (!nextRank) return;
    const tpCost = RANK_CONFIGS[nextRank].rankUpTpCost;
    const shouldSpendTp =
      spendTpOnRankUp && selectedPokemon.trainingPoints >= tpCost;

    const result = rankUpPokemon(
      selectedPokemon,
      selectedSpecies,
      defenseMode,
      { spendTp: shouldSpendTp },
    );
    updatePokemon(selectedPokemon.instanceId, result.updatedPokemon);
    setRankUpBanner(result);
  };

  const handleToggleMove = (moveId: string) => {
    if (!selectedPokemon || !derived) return;
    setOvercomeError(null);
    const knows = selectedPokemon.knownMoveIds.includes(moveId);
    if (knows) {
      updatePokemon(selectedPokemon.instanceId, (prev) => ({
        ...prev,
        knownMoveIds: prev.knownMoveIds.filter((id) => id !== moveId),
        overcomeLimitMoveId:
          prev.overcomeLimitMoveId === moveId
            ? undefined
            : prev.overcomeLimitMoveId,
      }));
    } else {
      if (selectedPokemon.knownMoveIds.length >= derived.maxKnownMoves) return;
      updatePokemon(selectedPokemon.instanceId, (prev) => ({
        ...prev,
        knownMoveIds: [...prev.knownMoveIds, moveId],
      }));
    }
  };

  const handleLearnOvercomeLimits = (moveId: string, moveRank: RankId) => {
    if (!selectedPokemon || !selectedSpecies) return;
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
    const allowOverride = uiRole === 'master' && masterVitaminOverride;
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

  const evolutionRequirement = useMemo(
    () =>
      selectedSpecies
        ? parseEvolutionRequirement(selectedSpecies, data.itemsMap)
        : null,
    [selectedSpecies, data.itemsMap],
  );

  const evolutionItemStatus = useMemo(
    () =>
      selectedPokemon && selectedSpecies
        ? resolveEvolutionItemConsumption(
            selectedPokemon,
            selectedSpecies,
            normalizedTrainer.inventory,
            data.itemsMap,
          )
        : null,
    [selectedPokemon, selectedSpecies, normalizedTrainer.inventory, data.itemsMap],
  );

  const handleOpenEvolveModal = () => {
    if (!selectedPokemon || !selectedSpecies) return;
    const info = parseEvolutionInfo(selectedSpecies);
    const firstCand = evolutionCandidates[0] ?? selectedSpecies;
    const itemStatus = resolveEvolutionItemConsumption(
      selectedPokemon,
      selectedSpecies,
      normalizedTrainer.inventory,
      data.itemsMap,
    );
    setEvolveTargetId(firstCand.id);
    setEvolveTpCost(info.suggestedTpCost);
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
          tpCost: evolveTpCost,
          freeRetrain: evolveFreeRetrain,
          consumeHeldItem,
          consumeInventoryItemId,
        });
        if (res.ok) {
          if (roomPlayerId) {
            void markRoomPokedexCaught([nextSpecies.id], roomPlayerId);
          }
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
        tpCost: evolveTpCost,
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
    const isHeldStone = selectedPokemon.heldItem === stoneItemId;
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
          freeRetrain: evolveFreeRetrain,
          consumeHeldItem: isHeldStone,
          consumeInventoryItemId: isHeldStone ? null : stoneItemId,
        });
        if (res.ok) {
          if (roomPlayerId) {
            void markRoomPokedexCaught([targetSpecies.id], roomPlayerId);
          }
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
        freeRetrain: evolveFreeRetrain,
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
        await removeRoomPcBoxPokemon(instanceId);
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
    const res = retrainPokemon(selectedPokemon, selectedSpecies, defenseMode, {
      spendTp,
    });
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
  const nextRankConfig = nextRankId ? RANK_CONFIGS[nextRankId] : null;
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            Squadra &amp; Schede Pokémon
          </h1>
          <p className="text-sm text-slate-400">
            Gestisci la tua squadra (max 6), distribuisci i punti nel rispetto
            dei limiti di specie e sali di Rango in un clic.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-stretch overflow-hidden rounded-lg border border-emerald-500/40 bg-emerald-500/15">
            <button
              type="button"
              disabled={centerBusy || (team.length === 0 && (!centerIncludePcBox || box.length === 0))}
              onClick={() => void handlePokemonCenterHeal()}
              className="inline-flex min-h-10 items-center gap-1.5 px-3 py-2 text-sm font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
              title="Cura al 100% PS, PV, stati alterati e Danni Letali"
            >
              <span aria-hidden="true">🏥</span>
              <span>{centerBusy ? 'Cura in corso...' : 'Centro Pokémon'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCenterOptionsOpen((prev) => !prev)}
              aria-expanded={centerOptionsOpen}
              aria-label="Opzioni Centro Pokémon"
              title="Opzioni Centro Pokémon (Box PC e Pietrachiave)"
              className="inline-flex min-h-10 items-center border-l border-emerald-500/30 px-2.5 text-emerald-200 transition-colors hover:bg-emerald-500/25"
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
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#e5484d] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#f2555a] disabled:cursor-not-allowed disabled:opacity-50"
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
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-100"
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
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-[#151922] px-3.5 py-2.5 text-xs text-slate-200">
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
                className="rounded-lg bg-emerald-500/25 px-3 py-1.5 font-semibold text-emerald-100 hover:bg-emerald-500/35 disabled:opacity-50"
              >
                🏥 Cura ora (1-clic)
              </button>
            </div>
          )}

          {(injuredPokemonCount > 0 || readyEggsCount > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {injuredPokemonCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-200">
                  <span aria-hidden="true">🩺</span>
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25"
                >
                  <span aria-hidden="true">🐣</span>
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
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                  : 'border-red-500/40 bg-red-500/10 text-red-200'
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
          type="button"
          role="tab"
          aria-selected={effectiveSubTab === 'squadra'}
          onClick={() => setActiveSubTab('squadra')}
          className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
            effectiveSubTab === 'squadra'
              ? 'border-[#e5484d] bg-[#e5484d] text-white'
              : 'border-[#283142] bg-[#151922] text-slate-300 hover:bg-[#1c222e] hover:text-white'
          }`}
        >
          <span>Squadra</span>
          <span
            className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
              effectiveSubTab === 'squadra'
                ? 'bg-white/20 text-white'
                : 'bg-[#10141c] text-slate-400'
            }`}
          >
            {team.length}/6
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={effectiveSubTab === 'box'}
          onClick={() => setActiveSubTab('box')}
          className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
            effectiveSubTab === 'box'
              ? 'border-sky-500 bg-sky-600 text-white'
              : 'border-[#283142] bg-[#151922] text-slate-300 hover:bg-[#1c222e] hover:text-white'
          }`}
        >
          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Box PC</span>
          <span
            className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
              effectiveSubTab === 'box'
                ? 'bg-white/20 text-white'
                : 'bg-[#10141c] text-slate-400'
            }`}
          >
            {box.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={effectiveSubTab === 'uova'}
          onClick={() => setActiveSubTab('uova')}
          className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
            effectiveSubTab === 'uova'
              ? 'border-amber-500 bg-amber-600 text-white'
              : 'border-[#283142] bg-[#151922] text-slate-300 hover:bg-[#1c222e] hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Uova &amp; Pensione</span>
          <span
            className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
              effectiveSubTab === 'uova'
                ? 'bg-white/20 text-white'
                : readyEggsCount > 0
                  ? 'bg-amber-500/25 text-amber-200'
                  : 'bg-[#10141c] text-slate-400'
            }`}
          >
            {readyEggsCount > 0 ? `${readyEggsCount} pronte` : eggs.length}
          </span>
        </button>

        {roomStatus === 'connected' && (
          <button
            type="button"
            role="tab"
            aria-selected={effectiveSubTab === 'compagni'}
            onClick={() => setActiveSubTab('compagni')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
              effectiveSubTab === 'compagni'
                ? 'border-emerald-500 bg-emerald-600 text-white'
                : 'border-[#283142] bg-[#151922] text-slate-300 hover:bg-[#1c222e] hover:text-white'
            }`}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Compagni Live</span>
            <span
              className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
                effectiveSubTab === 'compagni'
                  ? 'bg-white/20 text-white'
                  : 'bg-[#10141c] text-slate-400'
              }`}
            >
              {otherParticipants.length}
            </span>
          </button>
        )}
      </div>

      {/* Team Roster Strip */}
      {effectiveSubTab === 'squadra' && (
      <section aria-label="Elenco squadra attiva">
        {team.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#39465e] bg-[#151922] p-8 text-center">
            <p className="text-sm text-slate-300">
              {isPokedexAddLocked
                ? 'Nessun Pokémon in squadra. 🔒 Aggiunta manuale dal Pokédex bloccata dal Master in questa Stanza Live — ottieni nuovi Pokémon tramite Cattura o Regalo del Master.'
                : "Nessun Pokémon in squadra. Aggiungi un compagno dal Pokédex o catturane uno nell'Arena."}
            </p>
            <button
              type="button"
              onClick={handleOpenAddModal}
              disabled={isPokedexAddLocked}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#e5484d] px-4 py-2 text-sm font-semibold text-white hover:bg-[#f2555a] disabled:cursor-not-allowed disabled:opacity-50"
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
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#303a4f] px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-[#1c222e]"
              >
                <Radio className="h-4 w-4" aria-hidden="true" />
                <span>Entra in una Stanza Live</span>
              </button>
            )}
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
                  ? Math.round((pkmn.currentHp / stats.maxHp) * 100)
                  : 0;

              return (
                <button
                  key={pkmn.instanceId}
                  type="button"
                  onClick={() => {
                    setSelectedTeamId(pkmn.instanceId);
                    setIsEditMode(false);
                    setRankUpBanner(null);
                    setStatusFeedback(null);
                  }}
                  aria-pressed={isSelected}
                  className={`flex flex-col gap-2 rounded-xl border p-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-[#e5484d] bg-[#1c222e]'
                      : 'border-[#283142] bg-[#151922] hover:border-[#39465e] hover:bg-[#191f2a]'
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
                          <span className="font-display truncate text-base font-bold text-slate-100">
                            {pkmn.nickname}
                          </span>
                          <span className="font-mono-num text-xs text-slate-400">
                            #{String(sp.dexNumber).padStart(3, '0')}
                          </span>
                        </div>
                        <span className="block truncate text-xs text-slate-400">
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
                              className="inline-flex items-center rounded border border-rose-500/50 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider text-rose-300"
                            >
                              G-MAX
                            </span>
                          )}
                          {readiness?.isReady && (
                            <span className="inline-flex items-center gap-0.5 rounded border border-purple-400/50 bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-200">
                              ✨ Pronto ad evolversi
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <RankBadge rank={pkmn.rank} />
                  </div>

                  <div className="mt-1 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">PS</span>
                      <span className="font-mono-num font-semibold text-slate-200">
                        {pkmn.currentHp}/{stats.maxHp}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#0d1015]">
                      <div
                        className={`h-full transition-all ${
                          hpPct > 50
                            ? 'bg-emerald-500'
                            : hpPct > 20
                              ? 'bg-amber-400'
                              : 'bg-red-500'
                        }`}
                        style={{ width: `${hpPct}%` }}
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
        className="group rounded-2xl border border-[#283142] bg-[#151922]"
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-bold text-slate-100 hover:bg-[#191f2a] [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2">
            <Archive className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <span>Box PC ({box.length})</span>
            {team.length >= 6 && (
              <span className="rounded-md border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                Squadra piena (6/6)
              </span>
            )}
          </span>
          <ChevronDown
            className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="space-y-3 border-t border-[#283142] p-4">
          {pcBoxNotice && (
            <div
              role="status"
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                pcBoxNotice.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                  : 'border-red-500/40 bg-red-500/10 text-red-200'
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
            <p className="rounded-xl border border-dashed border-[#303a4f] bg-[#10141c] p-4 text-center text-xs text-slate-400">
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
                    className="flex flex-col justify-between gap-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3"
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
                          <div className="truncate text-sm font-bold text-slate-100">
                            {pkmn.nickname}
                          </div>
                          {sp && sp.name !== pkmn.nickname && (
                            <div className="truncate text-[11px] text-slate-400">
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
                              <span className="inline-flex items-center rounded border border-rose-500/50 bg-rose-500/15 px-1 py-0.5 text-[10px] font-extrabold tracking-wider text-rose-300">
                                G-MAX
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-num shrink-0 text-xs font-semibold text-slate-300">
                        PS {pkmn.currentHp}
                        {boxStats ? `/${boxStats.maxHp}` : ''}
                      </span>
                    </div>

                    {isSwapping ? (
                      <div className="space-y-1.5 rounded-lg border border-sky-500/35 bg-[#151922] p-2">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-sky-200">
                          <span>Scambia con:</span>
                          <button
                            type="button"
                            onClick={() => setSwapTargetBoxId(null)}
                            className="text-slate-400 hover:text-white"
                          >
                            Annulla
                          </button>
                        </div>
                        {swappableTeam.length === 0 ? (
                          <p className="text-[11px] text-amber-300">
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
                                className="min-h-8 rounded-md border border-[#303a4f] bg-[#1c222e] px-2 py-1 text-xs font-semibold text-slate-100 hover:border-sky-400 hover:bg-sky-500/20 disabled:opacity-50"
                              >
                                {tPkmn.nickname}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : isConfirmingRelease ? (
                      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1.5">
                        <span className="text-[11px] font-semibold text-red-200">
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
                            className="min-h-8 rounded-md bg-red-500 px-2.5 text-xs font-bold text-white hover:bg-red-400 disabled:opacity-50"
                          >
                            Conferma
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmReleaseBoxId(null)}
                            className="min-h-8 rounded-md border border-[#303a4f] bg-[#1c222e] px-2 text-xs text-slate-200 hover:bg-[#262f40]"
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
                            className="min-h-10 flex-1 rounded-lg bg-emerald-500/20 px-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40"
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
                            className="inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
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
                          className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-[#303a4f] bg-[#1c222e] px-2.5 text-xs font-semibold text-slate-300 hover:border-red-500/50 hover:text-red-300 disabled:opacity-40"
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
        className="rounded-2xl border border-[#283142] bg-[#151922]"
      >
        <div className="flex min-h-11 items-center justify-between gap-2 px-4 py-3">
          <button
            type="button"
            onClick={() => setEggsPanelOpen(!isEggsPanelOpen)}
            aria-expanded={isEggsPanelOpen}
            className="flex flex-1 items-center gap-2 text-left text-sm font-bold text-slate-100 hover:text-white"
          >
            <span aria-hidden="true">🥚</span>
            <span>Uova Pokémon ({eggs.length})</span>
            {readyEggsCount > 0 && (
              <span className="rounded-md border border-amber-400/50 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                ✨ {readyEggsCount}{' '}
                {readyEggsCount === 1 ? 'pronto' : 'pronti'}
              </span>
            )}
            {eggs.length === 0 && !isEggsPanelOpen && (
              <span className="text-[11px] font-normal text-slate-400">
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
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/20"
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
              className="rounded p-1 text-slate-400 hover:text-slate-200"
            >
              <ChevronDown
                className={`h-4 w-4 transition-transform ${isEggsPanelOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {isEggsPanelOpen && (
          <div className="space-y-3 border-t border-[#283142] p-4">
            {eggNotice && (
              <div
                role="status"
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                  eggNotice.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                    : 'border-red-500/40 bg-red-500/10 text-red-200'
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
                className="space-y-3 rounded-xl border border-amber-500/30 bg-[#10141c] p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-200">
                    Nuovo Uovo Pokémon
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAddEggFormOpen(false);
                      setEggSpeciesPickerOpen(false);
                    }}
                    className="rounded p-1 text-slate-400 hover:text-slate-200"
                    aria-label="Chiudi form nuovo uovo"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <label className="space-y-1 text-xs text-slate-300 sm:col-span-2">
                    <span>Etichetta</span>
                    <input
                      type="text"
                      value={eggLabel}
                      onChange={(e) => setEggLabel(e.target.value)}
                      placeholder="Es. Uovo Misterioso, Uovo di Togepi..."
                      className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-slate-300">
                    <span>Giorni alla schiusa</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={eggTotalDays}
                      onChange={(e) =>
                        setEggTotalDays(
                          Math.max(1, Number(e.target.value) || 1),
                        )
                      }
                      className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-300">
                      Specie (opzionale):{' '}
                      <strong className="text-slate-100">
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
                        className="rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-[#1c222e]"
                      >
                        {eggSpeciesPickerOpen
                          ? 'Chiudi selettore'
                          : 'Scegli specie'}
                      </button>
                      {eggSpeciesId && (
                        <button
                          type="button"
                          onClick={() => setEggSpeciesId('')}
                          className="rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-[11px] text-slate-400 hover:text-slate-200"
                        >
                          Rendi misteriosa
                        </button>
                      )}
                    </div>
                  </div>
                  {eggSpeciesPickerOpen && (
                    <div className="rounded-xl border border-[#283142] bg-[#151922] p-2.5">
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

                <label className="block space-y-1 text-xs text-slate-300">
                  <span>Note (opzionali)</span>
                  <input
                    type="text"
                    value={eggNotes}
                    onChange={(e) => setEggNotes(e.target.value)}
                    placeholder="Es. Trovato vicino al vulcano, guscio a macchie blu..."
                    className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                  />
                </label>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAddEggFormOpen(false);
                      setEggSpeciesPickerOpen(false);
                    }}
                    className="rounded-lg border border-[#303a4f] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-[#1c222e]"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={eggBusy}
                    className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {eggBusy ? 'Salvataggio...' : 'Salva Uovo'}
                  </button>
                </div>
              </form>
            )}

            {eggs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#303a4f] bg-[#10141c] p-4 text-center text-xs text-slate-400">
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
                      className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 ${
                        isReady
                          ? 'border-amber-400/50 bg-amber-500/5'
                          : 'border-[#283142] bg-[#10141c]'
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
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-xl">
                                <span aria-hidden="true">🥚</span>
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="truncate text-sm font-bold text-slate-100">
                                {egg.label}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                {linkedSpecies ? (
                                  <span className="rounded border border-sky-500/35 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200">
                                    {linkedSpecies.name}
                                  </span>
                                ) : (
                                  <span className="rounded border border-purple-400/35 bg-purple-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200">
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
                            className="rounded p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-300 disabled:opacity-40"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        {egg.notes && (
                          <p className="text-[11px] text-slate-400">
                            {egg.notes}
                          </p>
                        )}

                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span
                              className={
                                isReady
                                  ? 'font-bold text-amber-300'
                                  : 'text-slate-300'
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
                            <span className="font-mono-num text-slate-400">
                              {elapsed}/{safeTotal}g
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0d1015]">
                            <div
                              className={`h-full transition-all ${
                                isReady ? 'bg-amber-400' : 'bg-sky-400'
                              }`}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={eggBusy || egg.daysRemaining <= 0}
                            onClick={() => handleAdjustEggDays(egg.id, -1)}
                            title="Riduci di 1 giorno"
                            className="inline-flex min-h-8 items-center justify-center rounded-lg border border-[#303a4f] bg-[#151922] px-2 text-xs font-semibold text-slate-200 hover:bg-[#1c222e] disabled:opacity-40"
                          >
                            -1g
                          </button>
                          <button
                            type="button"
                            disabled={eggBusy}
                            onClick={() => handleAdjustEggDays(egg.id, 1)}
                            title="Aggiungi 1 giorno"
                            className="inline-flex min-h-8 items-center justify-center rounded-lg border border-[#303a4f] bg-[#151922] px-2 text-xs font-semibold text-slate-200 hover:bg-[#1c222e] disabled:opacity-40"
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
                                : 'border border-amber-500/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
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
                          <div className="space-y-2 rounded-xl border border-amber-400/40 bg-[#151922] p-2.5">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-amber-200">
                              <span>Scegli la specie che nasce:</span>
                              <button
                                type="button"
                                onClick={() => setHatchingEggId(null)}
                                className="rounded p-0.5 text-slate-400 hover:text-slate-200"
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
                                className="rounded-lg border border-[#303a4f] px-2.5 py-1 text-xs font-semibold text-slate-300 hover:bg-[#1c222e]"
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
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3">
          <span className="text-sm font-semibold text-amber-100">
            Modalità Modifica: {selectedPokemon.nickname}
          </span>
          <button
            type="button"
            onClick={() => setIsEditMode(false)}
            className="min-h-11 rounded-lg bg-amber-400 px-4 text-sm font-bold text-slate-950 hover:bg-amber-300"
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
          className="space-y-5 rounded-2xl border border-[#283142] bg-[#151922] p-4 sm:p-6"
        >
          {rankUpBanner && (
            <div
              role="status"
              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-100"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-semibold">
                  <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  <span>
                    Passaggio di Rango completato:{' '}
                    {RANK_CONFIGS[rankUpBanner.previousRank].nameIt} →{' '}
                    {RANK_CONFIGS[rankUpBanner.newRank].nameIt}!
                  </span>
                </div>
                <p className="text-xs text-emerald-200/90">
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
                    className="rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30"
                  >
                    Scegli Nuove Mosse
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRankUpBanner(null)}
                  aria-label="Chiudi notifica Rank Up"
                  className="rounded-md p-1 text-emerald-200 hover:bg-emerald-500/20"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Header Bar */}
          <div className="flex flex-col justify-between gap-4 border-b border-[#283142] pb-5 lg:flex-row lg:items-center">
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
                    className="mb-1 block text-xs font-medium text-slate-400"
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
                    className="font-display w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-1.5 text-lg font-bold text-slate-100 sm:w-52"
                  />
                </div>

              <div>
                <label
                  htmlFor="pkmn-ability"
                  className="mb-1 block text-xs font-medium text-slate-400"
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
                  className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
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
                  className="mb-1 block text-xs font-medium text-slate-400"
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
                  className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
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
                    className="inline-flex items-center rounded-md border border-rose-500/50 bg-rose-500/15 px-2 py-0.5 text-xs font-extrabold tracking-wider text-rose-300"
                  >
                    G-MAX
                  </span>
                )}
                {selectedEvolutionReadiness?.isReady && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-purple-400/50 bg-purple-500/20 px-2 py-0.5 text-xs font-bold text-purple-200">
                    ✨ Pronto ad evolversi
                  </span>
                )}
              </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {nextRankConfig && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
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
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <ArrowUpCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Sali a {nextRankConfig.nameIt}</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleOpenEvolveModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/45 bg-purple-500/15 px-3 py-2 text-xs font-semibold text-purple-200 hover:bg-purple-500/25"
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-40"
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-3.5 py-2 text-xs font-semibold text-slate-100 hover:bg-[#262f40]"
              >
                <Swords className="h-4 w-4 text-[#e5484d]" aria-hidden="true" />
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-2.5 py-2 text-xs font-semibold text-slate-200 hover:bg-[#262f40] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Archive className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                  <span>Deposita nel Box</span>
                </button>
                {isSelectedInArena && (
                  <span className="text-[10px] font-semibold text-amber-300">
                    In campo in Arena
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => removePokemonFromTeam(selectedPokemon.instanceId)}
                aria-label={`Rimuovi ${selectedPokemon.nickname} dalla squadra`}
                className="inline-flex items-center gap-1 rounded-lg border border-[#303a4f] bg-[#1c222e] px-2.5 py-2 text-xs font-medium text-slate-300 hover:border-red-500/50 hover:text-red-300"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {selectedEvolutionReadiness?.isReady && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-purple-500/40 bg-purple-500/10 px-3.5 py-2.5 text-xs text-purple-100">
              <div className="space-y-0.5">
                <div className="font-bold text-purple-200">
                  ✨ Pronto ad evolversi
                </div>
                <p className="text-purple-100/90">
                  {selectedEvolutionReadiness.summaryIt}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedEvolutionReadiness.readyOptions
                  .filter(
                    (opt) =>
                      opt.requiredStoneItemId &&
                      getInventoryCount(
                        normalizedTrainer,
                        opt.requiredStoneItemId,
                      ) > 0,
                  )
                  .map((opt) => {
                    const stoneId = opt.requiredStoneItemId!;
                    const stoneName =
                      data.itemsMap[stoneId]?.nameIt ?? stoneId;
                    return (
                      <button
                        key={`${opt.targetSpecies.id}-${stoneId}`}
                        type="button"
                        onClick={() =>
                          handleOneClickStoneEvolve(opt.targetSpecies, stoneId)
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-purple-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-purple-400"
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
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-purple-400/45 bg-purple-500/20 px-3 py-1.5 text-xs font-semibold text-purple-100 hover:bg-purple-500/30"
                >
                  Apri Evoluzione
                </button>
              </div>
            </div>
          )}

          {isDisobedient && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>Disobbedienza (pag. 29):</strong> questo Pokémon ha un
                Rango superiore all&apos;Allenatore ({RANK_CONFIGS[trainer.rank].nameIt}).
              </span>
            </div>
          )}

          {progressionNotice && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-purple-500/40 bg-purple-500/10 px-3 py-2 text-xs text-purple-100">
              <span>{progressionNotice}</span>
              <button
                type="button"
                onClick={() => setProgressionNotice(null)}
                aria-label="Chiudi notifica progressione"
                className="rounded p-0.5 text-purple-200 hover:bg-purple-500/20"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Accordion 1: Identità, PS/PV, Natura & Strumento Tenuto */}
          <div className="overflow-hidden rounded-xl border border-[#283142] bg-[#10141c]">
            <button
              type="button"
              onClick={() => toggleEditAccordion('identity')}
              aria-expanded={editAccordions.identity}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[#191f2a]"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-bold text-slate-100">
                <span>1. Identità, PS/PV, Natura &amp; Strumento Tenuto</span>
                <span className="font-mono-num rounded-md border border-[#283142] bg-[#151922] px-2 py-0.5 text-[11px] font-semibold text-slate-300">
                  PS {selectedPokemon.currentHp}/{derived.maxHp} · PV{' '}
                  {selectedPokemon.currentWill}/{derived.maxWill}
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                  editAccordions.identity ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {editAccordions.identity && (
              <div className="space-y-4 border-t border-[#283142] p-3.5 sm:p-4">
          {/* Ability effect, held item & species info */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Effetto Abilità —{' '}
                {data.abilitiesMap[selectedPokemon.abilityId]?.nameIt ??
                  selectedPokemon.abilityId}
              </div>
              <p className="mt-1 text-sm text-slate-200">
                {data.abilitiesMap[selectedPokemon.abilityId]?.effectIt ??
                  'Nessuna descrizione.'}
              </p>
            </div>
            <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3.5">
              <label
                htmlFor="pkmn-held-item"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-400"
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
                className="mt-1 w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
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
                  <p className="mt-1.5 text-xs text-emerald-200">
                    {data.itemsMap[selectedPokemon.heldItem].effectIt}
                  </p>
                )}
            </div>
            <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Dati Pokédex • PS Base {selectedSpecies.baseHp}
              </div>
              <p className="mt-1 text-sm text-slate-200">
                {selectedSpecies.evolutionInfoIt} ({selectedSpecies.heightM}m •{' '}
                {selectedSpecies.weightKg}kg)
              </p>
            </div>
          </div>

          {/* Vitals, Will, PA, Bond, Statuses */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {/* PS */}
            <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <Heart className="h-3.5 w-3.5 text-[#e5484d]" aria-hidden="true" />
                  <span>Punti Salute (PS)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  {(selectedPokemon.vitaminHpBonus ?? 0) > 0 && (
                    <span
                      title="Bonus permanente PS Max da Vitamine (PS-Su)"
                      className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200"
                    >
                      💊 +{selectedPokemon.vitaminHpBonus}
                    </span>
                  )}
                  <span className="font-mono-num text-sm font-bold text-slate-100">
                    {selectedPokemon.currentHp}/{derived.maxHp}
                  </span>
                </span>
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
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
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
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updatePokemon(selectedPokemon.instanceId, {
                      currentHp: derived.maxHp,
                      currentWill: derived.maxWill,
                      statuses: [],
                    })
                  }
                  className="ml-auto rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                >
                  Centro Pokémon
                </button>
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-xs">
                {derived.pain.fainted || derived.pain.penalty > 0 ? (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{derived.pain.labelIt}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{derived.pain.labelIt}</span>
                  </span>
                )}
              </div>
            </div>

            {/* PV & PA */}
            <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <Zap className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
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
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Minus className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <span className="font-mono-num min-w-[2.5rem] text-center text-sm font-bold text-slate-100">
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
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[#283142] pt-2">
                <span className="text-xs font-semibold text-slate-300">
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
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Minus className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <span className="font-mono-num min-w-[2.5rem] text-center text-sm font-bold text-amber-300">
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
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* Felicità & Lealtà */}
            <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">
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
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Minus className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <span className="font-mono-num min-w-[2rem] text-center text-sm font-bold text-slate-100">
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
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[#283142] pt-2">
                <span className="text-xs font-semibold text-slate-300">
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
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Minus className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <span className="font-mono-num min-w-[2rem] text-center text-sm font-bold text-slate-100">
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
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* Stati Alterati */}
            <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3.5 space-y-2">
              <div className="text-xs font-semibold text-slate-300">
                Stati Alterati
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedPokemon.statuses.length === 0 ? (
                  <span className="text-xs text-emerald-300">In salute</span>
                ) : (
                  selectedPokemon.statuses.map((st) => (
                    <span
                      key={st.id}
                      className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-200"
                    >
                      <span>{STATUS_LABELS_IT[st.id]}</span>
                      <button
                        type="button"
                        onClick={() =>
                          updatePokemon(selectedPokemon.instanceId, (p) => ({
                            ...p,
                            statuses: p.statuses.filter((s) => s.id !== st.id),
                          }))
                        }
                        aria-label={`Rimuovi ${STATUS_LABELS_IT[st.id]}`}
                        className="rounded hover:text-white"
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
                  className="min-w-0 flex-1 rounded-md border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-200"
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
                  className="rounded-md border border-[#303a4f] bg-[#1c222e] px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-[#262f40]"
                >
                  Applica
                </button>
              </div>
              {statusFeedback && (
                <p className="text-[11px] text-amber-300">{statusFeedback}</p>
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
                value: `${selectedPokemon.knownMoveIds.length}/${derived.maxKnownMoves}`,
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-lg border border-[#283142] bg-[#10141c] px-3 py-2"
              >
                <div className="text-[11px] text-slate-400">{stat.label}</div>
                <div className="font-mono-num text-sm font-bold text-slate-100">
                  {stat.value}
                </div>
              </div>
            ))}
          </div>

              </div>
            )}
          </div>

          {/* Accordion 2: Attributi, Abilità & Statistiche Sociali */}
          <div className="overflow-hidden rounded-xl border border-[#283142] bg-[#10141c]">
            <button
              type="button"
              onClick={() => toggleEditAccordion('stats')}
              aria-expanded={editAccordions.stats}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[#191f2a]"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-bold text-slate-100">
                <span>2. Attributi, Abilità &amp; Statistiche Sociali</span>
                <span
                  className={`font-mono-num rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    spending.attributePointsRemaining > 0 ||
                    spending.socialPointsRemaining > 0 ||
                    spending.skillPointsRemaining > 0
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                      : 'border-[#283142] bg-[#151922] text-slate-400'
                  }`}
                >
                  Attr {spending.attributePointsRemaining} · Soc{' '}
                  {spending.socialPointsRemaining} · Abil{' '}
                  {spending.skillPointsRemaining}
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                  editAccordions.stats ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {editAccordions.stats && (
              <div className="space-y-5 border-t border-[#283142] p-3.5 sm:p-4">
          {/* Attributes & Social Attributes */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-100">
                  Attributi Fisici &amp; Mentali
                </h2>
                <span
                  className={`font-mono-num rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    spending.attributePointsRemaining > 0
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                      : 'border-[#283142] bg-[#10141c] text-slate-400'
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
                    <DotTrack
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
                      helperText={vitBoost > 0 ? `💊 +${vitBoost}` : undefined}
                      canIncrement={spending.attributePointsRemaining > 0}
                      onIncrement={() => handleChangeAttr(key, 1)}
                      onDecrement={() => handleChangeAttr(key, -1)}
                    />
                  );
                })}
              </div>
              {(ownedVitamins.length > 0 || selectedVitaminsUsed > 0) && (
                <div className="rounded-xl border border-[#283142] bg-[#10141c] p-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-200">
                      💊 Vitamine ({selectedVitaminsUsed}/
                      {MAX_TOTAL_VITAMINS_PER_POKEMON})
                    </span>
                    {uiRole === 'master' && ownedVitamins.length > 0 && (
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-amber-200">
                        <input
                          type="checkbox"
                          checked={masterVitaminOverride}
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
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/25 disabled:opacity-40"
                          >
                            <span>{vit.nameIt}</span>
                            <span className="font-mono-num text-emerald-300">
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
                <h2 className="text-base font-bold text-slate-100">
                  Attributi Sociali
                </h2>
                <span
                  className={`font-mono-num rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    spending.socialPointsRemaining > 0
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                      : 'border-[#283142] bg-[#10141c] text-slate-400'
                  }`}
                >
                  Rimasti: {spending.socialPointsRemaining} /{' '}
                  {spending.socialPointsBudget}
                </span>
              </div>
              <div className="space-y-2">
                {SOCIAL_ATTRS.map(({ key, label }) => (
                  <DotTrack
                    key={key}
                    label={label}
                    value={selectedPokemon.socialAttributes[key]}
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
              <h2 className="text-base font-bold text-slate-100">
                Abilità (Limite Rango: max {spending.skillLimit})
              </h2>
              <span
                className={`font-mono-num rounded-md border px-2 py-0.5 text-xs font-semibold ${
                  spending.skillPointsRemaining > 0
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : 'border-[#283142] bg-[#10141c] text-slate-400'
                }`}
              >
                Punti Rimasti: {spending.skillPointsRemaining} /{' '}
                {spending.skillPointsBudget}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {SKILL_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {group.title}
                  </h3>
                  {group.items.map(({ key, label }) => (
                    <DotTrack
                      key={key}
                      label={label}
                      value={selectedPokemon.skills[key] ?? 0}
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
          <div className="overflow-hidden rounded-xl border border-[#283142] bg-[#10141c]">
            <button
              type="button"
              onClick={() => toggleEditAccordion('moves')}
              aria-expanded={editAccordions.moves}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[#191f2a]"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-bold text-slate-100">
                <span>
                  3. Mosse Conosciute, Learnset, Ricorda Mossa / Tutor
                </span>
                <span className="font-mono-num rounded-md border border-[#283142] bg-[#151922] px-2 py-0.5 text-[11px] font-semibold text-slate-300">
                  {selectedPokemon.knownMoveIds.length}/{derived.maxKnownMoves}{' '}
                  mosse
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                  editAccordions.moves ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {editAccordions.moves && (
              <div className="border-t border-[#283142] p-3.5 sm:p-4">
          {/* Known Moves */}
          <div className="space-y-3 border-t border-[#283142] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-100">
                  Mosse Conosciute ({selectedPokemon.knownMoveIds.length}/
                  {derived.maxKnownMoves})
                </h2>
                <p className="text-xs text-slate-400">
                  Limite massimo = Percezione + 3 ({selectedPokemon.attributes.insight}{' '}
                  + 3 = {derived.maxKnownMoves}).
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenMovesModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-3.5 py-2 text-xs font-semibold text-slate-100 hover:bg-[#262f40]"
              >
                <BookOpen className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <span>Gestisci Mosse</span>
              </button>
            </div>

            {selectedPokemon.knownMoveIds.length === 0 ? (
              <p className="text-sm text-slate-400">
                Nessuna mossa assegnata. Apri &ldquo;Gestisci Mosse&rdquo; per
                imparare le mosse del tuo Rango.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {selectedPokemon.knownMoveIds.map((moveId) => {
                  const move = data.movesMap[moveId];
                  if (!move) return null;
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
                      key={move.id}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-[#283142] bg-[#10141c] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-slate-100">
                          {move.nameIt}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <TypeBadge
                            type={move.type}
                            typeChart={data.typeChart}
                            size="sm"
                          />
                          <span className="rounded-md border border-[#303a4f] bg-[#151922] px-2 py-0.5 text-[11px] font-medium text-slate-300">
                            {catIt}
                            {move.power > 0 ? ` • Pot ${move.power}` : ''}
                          </span>
                        </div>
                      </div>
                      <div className="text-xs text-slate-400">
                        Precisione: <span className="text-slate-200">{accFormula}</span>
                      </div>
                      <p className="text-xs text-slate-300">{move.effectIt}</p>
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
            className={`overflow-hidden rounded-xl border ${
              selectedEvolutionReadiness?.isReady ||
              selectedPokemon.trainingPoints > 0
                ? 'border-amber-500/45 bg-amber-500/5'
                : 'border-[#283142] bg-[#10141c]'
            }`}
          >
            <button
              type="button"
              onClick={() => toggleEditAccordion('progression')}
              aria-expanded={editAccordions.progression}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[#191f2a]"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-bold text-slate-100">
                <span>
                  4. Progressione: Level Up, Evoluzione, Vitamine, Superare i
                  Limiti &amp; Riallenamento
                </span>
                {selectedEvolutionReadiness?.isReady && (
                  <span className="rounded-full border border-purple-400/50 bg-purple-500/20 px-2 py-0.5 text-[10px] font-bold text-purple-200">
                    ✨ Pronto ad evolversi
                  </span>
                )}
                {selectedPokemon.trainingPoints > 0 && (
                  <span className="font-mono-num rounded-full border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                    {selectedPokemon.trainingPoints} PA
                  </span>
                )}
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                  editAccordions.progression ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {editAccordions.progression && (
              <div className="grid grid-cols-1 gap-3 border-t border-[#283142] p-3.5 sm:grid-cols-2 sm:p-4">
                {/* Level Up / Rank Up */}
                <div className="space-y-2 rounded-xl border border-[#283142] bg-[#151922] p-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Level Up / Rango
                  </div>
                  <p className="text-xs text-slate-400">
                    Rango attuale:{' '}
                    <strong className="text-slate-100">
                      {RANK_CONFIGS[selectedPokemon.rank].nameIt}
                    </strong>
                    {nextRankConfig
                      ? ` → Prossimo: ${nextRankConfig.nameIt}`
                      : ' (Rango massimo raggiunto)'}
                  </p>
                  {nextRankConfig && (
                    <button
                      type="button"
                      onClick={handleRankUp}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <ArrowUpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Promuovi a {nextRankConfig.nameIt}</span>
                    </button>
                  )}
                </div>

                {/* Evoluzione */}
                <div className="space-y-2 rounded-xl border border-[#283142] bg-[#151922] p-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-purple-300">
                    Evoluzione
                  </div>
                  <p className="text-xs text-slate-400">
                    {selectedEvolutionReadiness?.isReady
                      ? selectedEvolutionReadiness.summaryIt
                      : selectedSpecies.evolutionInfoIt || 'Verifica i requisiti di evoluzione.'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedEvolutionReadiness?.readyOptions
                      .filter(
                        (opt) =>
                          opt.requiredStoneItemId &&
                          getInventoryCount(
                            normalizedTrainer,
                            opt.requiredStoneItemId,
                          ) > 0,
                      )
                      .map((opt) => {
                        const stoneId = opt.requiredStoneItemId!;
                        const stoneName =
                          data.itemsMap[stoneId]?.nameIt ?? stoneId;
                        return (
                          <button
                            key={`prog-${opt.targetSpecies.id}-${stoneId}`}
                            type="button"
                            onClick={() =>
                              handleOneClickStoneEvolve(
                                opt.targetSpecies,
                                stoneId,
                              )
                            }
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-purple-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-purple-500"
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
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-purple-500/45 bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-500/25"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Apri Evoluzione</span>
                    </button>
                  </div>
                </div>

                {/* Vitamine & Superare i Limiti */}
                <div className="space-y-2 rounded-xl border border-[#283142] bg-[#151922] p-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Vitamine &amp; Superare i Limiti
                  </div>
                  <p className="text-xs text-slate-400">
                    Vitamine usate:{' '}
                    <strong className="font-mono-num text-slate-100">
                      {selectedVitaminsUsed}/{MAX_TOTAL_VITAMINS_PER_POKEMON}
                    </strong>{' '}
                    (gestibili direttamente dagli Attributi e dal pulsante PS).
                  </p>
                  <p className="text-xs text-slate-400">
                    Superare i Limiti:{' '}
                    {nextRankId &&
                    canOvercomeLimits(
                      selectedPokemon,
                      selectedSpecies,
                      nextRankId,
                    ).allowed ? (
                      <span className="font-semibold text-emerald-300">
                        Disponibile — apri Gestisci Mosse
                      </span>
                    ) : (
                      <span>richiede Legame (Felicità + Lealtà) ≥ 7 e PA</span>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenMovesModal}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-[#262f40]"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Apri Learnset / Supera Limiti</span>
                  </button>
                </div>

                {/* Riallenamento */}
                <div className="space-y-2 rounded-xl border border-[#283142] bg-[#151922] p-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
                    Riallenamento (pag. 116)
                  </div>
                  <p className="text-xs text-slate-400">
                    PA disponibili:{' '}
                    <strong className="font-mono-num text-amber-200">
                      {selectedPokemon.trainingPoints}
                    </strong>{' '}
                    · Costo reset punti di Rango:{' '}
                    <strong className="font-mono-num text-slate-100">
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
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-45"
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
        </section>
      )}

      {/* Live Room Participants Teams */}
      {effectiveSubTab === 'compagni' && isLive && roomDoc && (
        <section
          aria-label="Squadre dei partecipanti nella Stanza Live"
          className="space-y-4 rounded-2xl border border-emerald-500/30 bg-[#151922] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio
                className="h-4 w-4 text-emerald-400 animate-pulse"
                aria-hidden="true"
              />
              <h2 className="text-base font-bold text-slate-100">
                Squadre nella Stanza Live ({roomCode})
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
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

          {otherParticipants.length === 0 ? (
            <p className="text-xs text-slate-400">
              Quando altri giocatori entreranno con il codice{' '}
              <code className="font-mono-num text-emerald-300">{roomCode}</code>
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
                    className="space-y-3 rounded-xl border border-[#283142] bg-[#10141c] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-100">
                          {participant.trainerName}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ${
                            participant.role === 'master'
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-[#1c222e] text-slate-300'
                          }`}
                        >
                          {participant.role === 'master' && (
                            <Crown className="h-3 w-3" aria-hidden="true" />
                          )}
                          {participant.role === 'master' ? 'Master' : 'Giocatore'}
                        </span>
                        <RankBadge rank={participant.trainerRank} />
                      </div>
                      <span className="font-mono-num text-xs text-slate-400">
                        {participant.team.length} Pokémon
                      </span>
                    </div>

                    {participant.team.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Nessun Pokémon in squadra al momento.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                        {participant.team.map((pkmn) => {
                          const sp = data.speciesMap[pkmn.speciesId];
                          const stats = sp
                            ? calculateDerivedStats(pkmn, sp, roomDefMode)
                            : null;
                          const maxHp = stats?.maxHp ?? Math.max(1, pkmn.currentHp);
                          const hpPct = Math.min(
                            100,
                            Math.round((pkmn.currentHp / maxHp) * 100),
                          );
                          const refId = makeCombatantRef(
                            participant.playerId,
                            pkmn.instanceId,
                          );

                          return (
                            <div
                              key={pkmn.instanceId}
                              className="flex flex-col justify-between gap-2 rounded-lg border border-[#283142] bg-[#151922] p-3"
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
                                      <div className="font-display truncate text-sm font-bold text-slate-100">
                                        {pkmn.nickname}
                                      </div>
                                      <div className="truncate text-[11px] text-slate-400">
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
                                  <span className="font-mono-num text-slate-300">
                                    PS {pkmn.currentHp}/{maxHp}
                                  </span>
                                  {pkmn.statuses.length > 0 && (
                                    <span className="text-amber-300">
                                      {pkmn.statuses
                                        .map((st) => STATUS_LABELS_IT[st.id])
                                        .join(', ')}
                                    </span>
                                  )}
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1c222e]">
                                  <div
                                    className={`h-full ${
                                      hpPct > 50
                                        ? 'bg-emerald-500'
                                        : hpPct > 20
                                          ? 'bg-amber-400'
                                          : 'bg-red-500'
                                    }`}
                                    style={{ width: `${hpPct}%` }}
                                  />
                                </div>

                                <div className="flex items-center gap-1.5 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void setRoomAttacker(refId);
                                      setActiveTab('arena');
                                    }}
                                    className="flex-1 rounded border border-[#303a4f] bg-[#1c222e] px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-[#262f40]"
                                  >
                                    Attaccante
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void setRoomDefender(refId);
                                      setActiveTab('arena');
                                    }}
                                    className="flex-1 rounded border border-[#303a4f] bg-[#1c222e] px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-[#262f40]"
                                  >
                                    Difensore
                                  </button>
                                </div>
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
        </section>
      )}

      {/* Blocco 3 (alpha-1.0.S + v3.0-H): Fuori-Lotta — Centro Pokémon, Allenamento, Riposo/Accampamento & Pensione */}
      {effectiveSubTab === 'uova' && (
      <details open className="rounded-2xl border border-[#283142] bg-[#151922] p-4">
        <summary className="flex flex-wrap cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold text-slate-100">
          <span className="inline-flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Attività Fuori-Lotta (Centro Pokémon, Allenamento, Riposo /
            Accampamento &amp; Pensione)
          </span>
          <span className="flex flex-wrap items-center gap-2 text-[11px] font-normal text-slate-400">
            {injuredPokemonCount > 0 && (
              <span className="rounded border border-rose-500/35 bg-rose-500/10 px-1.5 py-0.5 font-semibold text-rose-200">
                🩺 {injuredPokemonCount} ferit
                {injuredPokemonCount === 1 ? 'o' : 'i'}
              </span>
            )}
            {readyEggsCount > 0 && (
              <span className="rounded border border-amber-400/45 bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-200">
                🐣 {readyEggsCount}{' '}
                {readyEggsCount === 1 ? 'Uovo pronto' : 'Uova pronte'}
              </span>
            )}
            <span>
              Razioni Cibo:{' '}
              {getInventoryCount(normalizedTrainer, 'cibo-pokemon')}
            </span>
          </span>
        </summary>

        <div className="mt-3 space-y-3 border-t border-[#283142] pt-3">
          {outOfCombatNotice && (
            <p className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
              {outOfCombatNotice}
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {/* Centro Pokémon 1-clic */}
            <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-[#10141c] p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                🏥 Centro Pokémon (1-clic)
              </div>
              <div className="space-y-1.5 text-xs text-slate-300">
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
                className="w-full rounded-lg bg-emerald-500/25 px-3 py-1.5 text-xs font-bold text-emerald-100 hover:bg-emerald-500/35 disabled:opacity-50"
              >
                {centerBusy
                  ? 'Cura in corso...'
                  : '🏥 Cura al 100% (PS, PV, Stati, Letali)'}
              </button>
            </div>

            {/* Sessione di Allenamento */}
            <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Sessione di Allenamento (p. 113)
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
                      className="rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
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
                      className="rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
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
                    className="w-full rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
                  >
                    Allena {selectedPokemon.nickname} (+PA / Legame)
                  </button>
                </>
              ) : (
                <p className="text-xs text-slate-500">
                  Seleziona un Pokémon della squadra.
                </p>
              )}
            </div>

            {/* Riposo / Accampamento */}
            <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                Riposo / Accampamento (pp. 110–112)
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={consumeCampFood}
                  onChange={(e) => setConsumeCampFood(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-emerald-500"
                />
                <span>
                  Consuma Cibo Pokémon (
                  {getInventoryCount(normalizeTrainer(trainer), 'cibo-pokemon')}{' '}
                  disp.)
                </span>
              </label>
              <button
                type="button"
                onClick={() => {
                  const res = runCampRest(
                    trainer,
                    team,
                    data.speciesMap,
                    defenseMode,
                    consumeCampFood,
                  );
                  updateTrainer(res.updatedTrainer);
                  for (const p of res.updatedTeam) {
                    updatePokemon(p.instanceId, p);
                  }
                  setOutOfCombatNotice(res.summaryText);
                  if (isLive) void appendRoomLog('info', res.summaryText);
                  else appendCombatLog('info', res.summaryText);
                }}
                className="w-full rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
              >
                Riposa &amp; Recupera PS / PV / Mega (10/10)
              </button>
            </div>

            {/* Pensione Pokémon */}
            <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                Pensione Pokémon (p. 117 · 1d6 PA/giorno)
              </div>
              {selectedPokemon ? (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={14}
                    value={daycareDays}
                    onChange={(e) =>
                      setDaycareDays(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="w-16 rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const res = runDaycareStay(selectedPokemon, daycareDays);
                      updatePokemon(
                        selectedPokemon.instanceId,
                        res.updatedPokemon,
                      );
                      setOutOfCombatNotice(res.summaryText);
                      if (isLive) void appendRoomLog('info', res.summaryText);
                      else appendCombatLog('info', res.summaryText);
                    }}
                    className="flex-1 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/30"
                  >
                    Ritira dopo {daycareDays}g
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Seleziona un Pokémon della squadra.
                </p>
              )}
            </div>
          </div>
        </div>
      </details>
      )}

      {/* Add Pokémon Modal */}
      <dialog
        ref={addDialogRef}
        aria-labelledby={addTitleId}
        onClose={() => setAddModalOpen(false)}
        className="max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-[#283142] bg-[#1c222e] px-5 py-4">
          <h2 id={addTitleId} className="text-lg font-bold text-slate-100">
            Aggiungi Pokémon dal Pokédex
          </h2>
          <button
            type="button"
            onClick={() => setAddModalOpen(false)}
            aria-label="Chiudi finestra"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#303a4f] bg-[#151922] text-slate-300 hover:text-white"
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
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Soprannome (opzionale)
              </label>
              <input
                id="add-nickname"
                type="text"
                value={newNickname}
                onChange={(e) => setNewNickname(e.target.value)}
                placeholder={data.speciesMap[newSpeciesId]?.name ?? ''}
                className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="add-rank"
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Rango Iniziale
              </label>
              <select
                id="add-rank"
                value={newRank}
                onChange={(e) => setNewRank(e.target.value as RankId)}
                className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
              >
                {RANK_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {RANK_CONFIGS[r].nameIt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="add-ability"
              className="mb-1 block text-xs font-medium text-slate-300"
            >
              Abilità
            </label>
            <select
              id="add-ability"
              value={newAbilityId}
              onChange={(e) => setNewAbilityId(e.target.value)}
              className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
            >
              {(data.speciesMap[newSpeciesId]?.abilities ?? []).map((ab) => (
                <option key={ab} value={ab}>
                  {data.abilitiesMap[ab]?.nameIt ?? ab}
                </option>
              ))}
            </select>
            {data.abilitiesMap[newAbilityId] && (
              <p className="mt-1.5 text-xs text-slate-400">
                {data.abilitiesMap[newAbilityId].effectIt}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-[#283142] pt-3">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="rounded-lg border border-[#303a4f] bg-[#1c222e] px-4 py-2 text-sm font-medium text-slate-200 hover:bg-[#262f40]"
            >
              Annulla
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#e5484d] px-4 py-2 text-sm font-semibold text-white hover:bg-[#f2555a]"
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
        className="max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-[#283142] bg-[#1c222e] px-5 py-4">
          <div>
            <h2 id={movesTitleId} className="text-lg font-bold text-slate-100">
              Mosse Apprendibili — {selectedPokemon?.nickname}
            </h2>
            {selectedPokemon && derived && (
              <p className="text-xs text-slate-400">
                Selezionate: {selectedPokemon.knownMoveIds.length} /{' '}
                {derived.maxKnownMoves} (Rango{' '}
                {RANK_CONFIGS[selectedPokemon.rank].nameIt})
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMovesModalOpen(false)}
            aria-label="Chiudi gestione mosse"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#303a4f] bg-[#151922] text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {selectedPokemon && selectedSpecies && derived && (
          <div className="space-y-3 p-5">
            {/* Mode Toggle & Search Toolbar */}
            <div className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label="Modalità elenco mosse"
                  className="inline-flex rounded-lg border border-[#303a4f] bg-[#151922] p-0.5"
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
                        ? 'bg-[#e5484d] text-white'
                        : 'text-slate-300 hover:text-white'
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
                        ? 'bg-[#e5484d] text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Tutte le Mosse / MT ({data.moves.length})
                  </button>
                </div>

                <span className="text-xs font-medium text-slate-400">
                  {filteredMoves.length}{' '}
                  {filteredMoves.length === 1 ? 'mossa' : 'mosse'}
                </span>
              </div>

              <div className="relative">
                <label htmlFor={moveSearchId} className="sr-only">
                  Cerca mossa
                </label>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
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
                  className="w-full rounded-lg border border-[#303a4f] bg-[#151922] py-1.5 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500"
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
                    className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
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
                    className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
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
                      className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
                    >
                      <option value="">Tutti i Ranghi</option>
                      {RANK_ORDER.map((r) => (
                        <option key={r} value={r}>
                          {RANK_CONFIGS[r].nameIt}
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
                    className="inline-flex items-center gap-1 rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-300 hover:bg-[#1c222e] hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-[52vh] space-y-2 overflow-y-auto pr-1">
              {filteredMoves.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#303a4f] bg-[#10141c] p-6 text-center text-sm text-slate-400">
                  Nessuna mossa trovata con i filtri selezionati.
                </p>
              ) : (
                filteredMoves
                  .slice(0, moveVisibleCount)
                  .map(({ move, rank, unlocked, isCurrentRank }) => {
                    const isKnown = selectedPokemon.knownMoveIds.includes(
                      move.id,
                    );
                    const atCap =
                      selectedPokemon.knownMoveIds.length >=
                      derived.maxKnownMoves;
                    const categoryLabel =
                      move.category === 'Physical'
                        ? 'Fisica'
                        : move.category === 'Special'
                          ? 'Speciale'
                          : 'Supporto';

                    return (
                      <div
                        key={move.id}
                        className={`picker-item-deferred flex items-center justify-between gap-3 rounded-xl border p-3 ${
                          unlocked
                            ? 'border-[#283142] bg-[#10141c]'
                            : 'border-[#202736] bg-[#10141c]/50 opacity-55'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-sm font-bold text-slate-100">
                              {move.nameIt}
                            </span>
                            <TypeBadge
                              type={move.type}
                              typeChart={data.typeChart}
                              size="sm"
                            />
                            <span className="rounded bg-[#1c222e] px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                              {categoryLabel}
                              {move.power > 0 ? ` · Pot. ${move.power}` : ''}
                            </span>
                            {rank && <RankBadge rank={rank} />}
                            {isCurrentRank && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                                Sbloccata a questo Rango
                              </span>
                            )}
                            {selectedPokemon.overcomeLimitMoveId === move.id && (
                              <span className="rounded bg-purple-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200">
                                Supera i Limiti
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400">
                            {move.effectIt}
                          </p>
                        </div>

                        {!unlocked && moveMode === 'species' && rank ? (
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
                                disabled={!oc.allowed || (atCap && !isKnown)}
                                title={
                                  oc.reasonIt ??
                                  `Supera i Limiti (pag. 115): impara per ${oc.tpCost} PA`
                                }
                                onClick={() =>
                                  handleLearnOvercomeLimits(move.id, rank)
                                }
                                className="shrink-0 rounded-lg border border-purple-500/45 bg-purple-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-purple-200 transition-colors hover:bg-purple-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                {oc.allowed
                                  ? `Supera Limiti (${oc.tpCost} PA)`
                                  : `Rango ${RANK_CONFIGS[rank].nameIt}`}
                              </button>
                            );
                          })()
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
                                className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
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
                                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                              >
                                Tutor (3 PA)
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!isKnown && atCap}
                              onClick={() => handleToggleMove(move.id)}
                              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                                isKnown
                                  ? 'border border-emerald-500/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                                  : 'border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40] disabled:cursor-not-allowed disabled:opacity-40'
                              }`}
                            >
                              {isKnown ? 'Dimentica' : 'Impara'}
                            </button>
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
                  className="w-full rounded-lg border border-[#303a4f] bg-[#1c222e] py-2 text-xs font-semibold text-slate-200 hover:bg-[#262f40]"
                >
                  Mostra altre (+
                  {Math.min(60, filteredMoves.length - moveVisibleCount)})
                </button>
              )}
            </div>

            {overcomeError && (
              <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {overcomeError}
              </p>
            )}

            <div className="flex justify-end border-t border-[#283142] pt-3">
              <button
                type="button"
                onClick={() => setMovesModalOpen(false)}
                className="rounded-lg bg-[#e5484d] px-4 py-2 text-sm font-semibold text-white hover:bg-[#f2555a]"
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
        className="max-h-[90dvh] w-[min(95vw,36rem)] overflow-y-auto"
      >
        {selectedPokemon && selectedSpecies && (
          <form onSubmit={handleConfirmEvolve} className="space-y-4 p-5">
            <div className="flex items-center justify-between border-b border-[#283142] pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-purple-400" aria-hidden="true" />
                <h2
                  id={evolveTitleId}
                  className="text-base font-bold text-slate-100"
                >
                  Evolvi {selectedPokemon.nickname}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEvolveModalOpen(false)}
                aria-label="Chiudi modale evoluzione"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#303a4f] bg-[#151922] text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs text-slate-300">
              <strong className="text-slate-100">Info Pokédex:</strong>{' '}
              {selectedSpecies.evolutionInfoIt} • PA attuali:{' '}
              <strong className="font-mono-num text-amber-300">
                {selectedPokemon.trainingPoints}
              </strong>
            </div>

            {evolutionRequirement &&
              (evolutionRequirement.isTradeEvolution ||
                evolutionRequirement.acceptedItemIds.length > 0) &&
              evolutionItemStatus && (
                <div
                  className={`space-y-2 rounded-xl border p-3 text-xs ${
                    evolutionItemStatus.consumeHeldItem
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                      : evolutionItemStatus.consumeInventoryItemId
                        ? 'border-sky-500/40 bg-sky-500/10 text-sky-100'
                        : evolutionItemStatus.warning
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-100'
                          : 'border-purple-500/35 bg-purple-500/10 text-purple-100'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {evolutionRequirement.isTradeEvolution && (
                      <span className="rounded-full border border-purple-400/40 bg-purple-500/20 px-2 py-0.5 text-[11px] font-bold text-purple-100">
                        🔄 Evoluzione da Scambio
                      </span>
                    )}
                    {evolutionItemStatus.consumeHeldItem &&
                      evolutionItemStatus.matchedItemNameIt && (
                        <span className="font-semibold text-emerald-200">
                          ✅ Equipaggiato: {evolutionItemStatus.matchedItemNameIt}
                        </span>
                      )}
                    {!evolutionItemStatus.consumeHeldItem &&
                      evolutionItemStatus.consumeInventoryItemId &&
                      evolutionItemStatus.matchedItemNameIt && (
                        <span className="font-semibold text-sky-200">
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
                    <label className="flex cursor-pointer items-center gap-2 text-emerald-100">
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
                      <label className="flex cursor-pointer items-center gap-2 text-sky-100">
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
                    <p className="text-amber-200">
                      ⚠️{' '}
                      {evolutionRequirement.requiredItemNameIt
                        ? `${evolutionRequirement.requiredItemNameIt} non trovato su Pokémon o Zaino — puoi comunque evolvere per scelta narrativa / scambio Master`
                        : evolutionItemStatus.warning}
                    </p>
                  )}
                </div>
              )}

            {selectedEvolutionReadiness && (
              <div
                className={`space-y-2 rounded-xl border p-3 text-xs ${
                  selectedEvolutionReadiness.isReady
                    ? 'border-purple-500/45 bg-purple-500/10 text-purple-100'
                    : 'border-[#283142] bg-[#10141c] text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">
                    {selectedEvolutionReadiness.isReady
                      ? '✨ Pronto ad evolversi'
                      : 'Stato Evoluzione'}
                  </span>
                </div>
                <p>{selectedEvolutionReadiness.summaryIt}</p>
                {selectedEvolutionReadiness.readyOptions.some(
                  (opt) =>
                    opt.requiredStoneItemId &&
                    getInventoryCount(
                      normalizedTrainer,
                      opt.requiredStoneItemId,
                    ) > 0,
                ) && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedEvolutionReadiness.readyOptions
                      .filter(
                        (opt) =>
                          opt.requiredStoneItemId &&
                          getInventoryCount(
                            normalizedTrainer,
                            opt.requiredStoneItemId,
                          ) > 0,
                      )
                      .map((opt) => {
                        const stoneId = opt.requiredStoneItemId!;
                        const stoneName =
                          data.itemsMap[stoneId]?.nameIt ?? stoneId;
                        const qty = getInventoryCount(
                          normalizedTrainer,
                          stoneId,
                        );
                        return (
                          <button
                            key={`${opt.targetSpecies.id}-${stoneId}`}
                            type="button"
                            onClick={() =>
                              handleOneClickStoneEvolve(
                                opt.targetSpecies,
                                stoneId,
                              )
                            }
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-purple-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-purple-400"
                          >
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              Usa {stoneName} → Evolvi in{' '}
                              {opt.targetSpecies.name} (×{qty})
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
                <div className="text-xs font-semibold text-slate-300">
                  Evoluzioni suggerite:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {evolutionCandidates.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => setEvolveTargetId(cand.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        evolveTargetId === cand.id
                          ? 'border-purple-400 bg-purple-500/25 text-purple-100'
                          : 'border-[#303a4f] bg-[#151922] text-slate-200 hover:bg-[#1c222e]'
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
              onSelect={(sp) => setEvolveTargetId(sp.id)}
              idPrefix="evolve-species"
              label="Specie evoluta (cerca nel Pokédex)"
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="evolve-tp-cost"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Costo PA (Rapido 10 / Medio 30 / Lento 50 / Narrativo 0)
                </label>
                <input
                  id="evolve-tp-cost"
                  type="number"
                  min={0}
                  max={100}
                  value={evolveTpCost}
                  onChange={(e) =>
                    setEvolveTpCost(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="font-mono-num w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <label className="flex items-center gap-2 self-end rounded-lg border border-[#283142] bg-[#10141c] px-3 py-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={evolveFreeRetrain}
                  onChange={(e) => setEvolveFreeRetrain(e.target.checked)}
                  className="h-4 w-4 rounded accent-purple-400"
                />
                <span>Riallenamento gratuito all&apos;evoluzione (pag. 116)</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#283142] pt-3">
              <button
                type="button"
                onClick={() => setEvolveModalOpen(false)}
                className="rounded-lg border border-[#303a4f] bg-[#1c222e] px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-[#262f40]"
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-purple-500 px-4 py-2 text-xs font-bold text-white hover:bg-purple-400 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Conferma Evoluzione</span>
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
