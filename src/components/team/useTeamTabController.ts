import {
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  RANK_CONFIGS,
  calculateDerivedStats,
  createPokemonFromSpecies,
  findEvolutionCandidates,
  findPreEvolutionSpecies,
  getEffectiveAttributeMax,
  getEffectiveAttributeMin,
  getEffectiveSocialAttributeMax,
  getEffectiveSocialAttributeMin,
  getEvolutionReadiness,
  getInventoryCount,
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
  retrainPokemon,
  runCampRest,
  type EvolutionReadinessResult,
  type RankUpResult,
  type RareCandyTargetAttribute,
  type TrainerTrainingAttributeKey,
} from '../../engine';
import {
  ensureSpeciesDetails,
  resolveSpeciesWithDetails,
  useSpeciesDetailsVersion,
  type GameData,
} from '../../hooks/useGameData';
import {
  compareLocalizedText,
  getEnDataOverlay,
  getLocalizedItemName,
  getLocalizedMoveName,
  getLocalizedRankLabel,
  getLocalizedSpeciesName,
  getLocalizedStatusLabel,
  getLocalizedTypeLabel,
  useI18n,
} from '../../i18n';
import { parseCombatantRef } from '../../services/roomHelpers';
import {
  depositPokemonToPcBox,
  removePokemonFromBox,
  swapTeamAndPcBox,
  withdrawPokemonFromPcBox,
} from '../../store/actions/pcBoxActions';
import {
  addLocalEgg,
  applyLocalPokemonCenterHeal,
  applyVitaminOnPokemon,
  evolveTeamPokemon,
  hatchLocalEgg,
} from '../../store/actions/progressionActions';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type {
  ItemData,
  MoveCategory,
  PhysicalAttributeKey,
  PokemonEgg,
  PokemonInstance,
  PokemonSkillKey,
  PokemonSpecies,
  PokemonType,
  RankId,
  SocialAttributeKey,
  StatusAilmentId,
  TrainerSkillKey,
} from '../../types';

import { normalizeEvolutionItemKey, resolveTargetEvolutionItemStatus } from './helpers';
import {
  buildMoveBaseEntries,
  buildMoveSearchIndex,
  filterMoveBaseEntries,
} from './moveFilterHelpers';

export function useTeamTabController(data: GameData) {
  const { lang, dataOverlayVersion, t } = useI18n();
  const enOverlay = useMemo(() => {
    void dataOverlayVersion;
    return getEnDataOverlay();
  }, [dataOverlayVersion]);
  const team = useGameStore((s) => s.team);
  const box = useGameStore((s) => s.box);
  const arena = useGameStore((s) => s.arena);
  const selectedTeamId = useGameStore((s) => s.selectedTeamId);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const trainer = useGameStore((s) => s.trainer);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const uiRole = useGameStore((s) => s.uiRole);
  const setRoomDialogOpen = useGameStore((s) => s.setRoomDialogOpen);
  const setTrainerDialogOpen = useGameStore((s) => s.setTrainerDialogOpen);
  const setSelectedTeamId = useGameStore((s) => s.setSelectedTeamId);
  const addPokemonToTeam = useGameStore((s) => s.addPokemonToTeam);
  const removePokemonFromTeam = useGameStore((s) => s.removePokemonFromTeam);
  const updatePokemon = useGameStore((s) => s.updatePokemon);
  const replacePokemon = useGameStore((s) => s.replacePokemon);
  const updateTrainer = useGameStore((s) => s.updateTrainer);
  const appendCombatLog = useGameStore((s) => s.appendCombatLog);
  const sendPokemonToArenaAsAttacker = useGameStore(
    (s) => s.sendPokemonToArenaAsAttacker,
  );
  const removeLocalEgg = useGameStore((s) => s.removeLocalEgg);

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomDefenseMode = useRoomStore((s) => s.roomDoc?.defenseMode);
  const roomLockManualPokedexAdd = useRoomStore(
    (s) => s.roomDoc?.arena?.lockManualPokedexAdd,
  );
  const roomBattleStatus = useRoomStore((s) => {
    const a = s.roomDoc?.arena;
    if (!a) return 'idle' as const;
    if (a.battleStatus === 'active' || a.battleStatus === 'idle') {
      return a.battleStatus;
    }
    if (a.turnTracker?.active) return 'active' as const;
    if (a.pendingReaction?.status === 'pending') return 'active' as const;
    if (a.pendingReactions?.some((p) => p.status === 'pending')) {
      return 'active' as const;
    }
    if (a.attackerId && a.defenderId) return 'active' as const;
    return 'idle' as const;
  });
  const roomDeployedInstanceIdsKey = useRoomStore((s) => {
    const a = s.roomDoc?.arena;
    const pid = s.playerId;
    if (!a || !pid) return '';
    const ids = new Set<string>();
    const addRef = (refId: string | null | undefined) => {
      const parsed = parseCombatantRef(refId ?? null);
      if (parsed && parsed.ownerId === pid) {
        ids.add(parsed.instanceId);
      }
    };
    addRef(a.attackerId);
    addRef(a.defenderId);
    for (const ref of a.battlefield?.extraAttackerIds ?? []) addRef(ref);
    for (const ref of a.battlefield?.extraDefenderIds ?? []) addRef(ref);
    for (const ref of a.battlefield?.allySideIds ?? []) addRef(ref);
    for (const ref of a.battlefield?.foeSideIds ?? []) addRef(ref);
    for (const entry of a.turnTracker?.entries ?? []) addRef(entry.refId);
    if (ids.size === 0) return '';
    return Array.from(ids).sort().join('\u0000');
  });
  const otherParticipantsCount = useRoomStore((s) => {
    const players = s.roomDoc?.players;
    if (!players) return 0;
    const pid = s.playerId;
    let count = 0;
    for (const p of Object.values(players)) {
      if (p.playerId !== pid) count += 1;
    }
    return count;
  });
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
      hasRoomDoc &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isMasterControl = isLive ? roomRole === 'master' : uiRole === 'master';
  const activeDefenseMode =
    isLive && roomDefenseMode ? roomDefenseMode : defenseMode;
  const lockManualPokedexAdd = isLive
    ? roomLockManualPokedexAdd
    : arena.lockManualPokedexAdd;
  const isPokedexAddLocked =
    Boolean(lockManualPokedexAdd) && isLive && roomRole !== 'master';
  const isLiveNonMaster = isLive && roomRole !== 'master';
  const isArenaIdleForLivePlayer =
    isLive && roomRole !== 'master' && roomBattleStatus !== 'active';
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
    if (isLive) {
      if (roomDeployedInstanceIdsKey) {
        for (const id of roomDeployedInstanceIdsKey.split('\u0000')) {
          if (id) ids.add(id);
        }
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
  }, [isLive, roomDeployedInstanceIdsKey, arena]);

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

  const selectedPokemon = useMemo(
    () =>
      team.find((p) => p.instanceId === selectedTeamId) ?? team[0] ?? null,
    [team, selectedTeamId],
  );

  const rawSelectedSpecies = selectedPokemon
    ? data.speciesMap[selectedPokemon.speciesId]
    : undefined;
  const rawPreEvolutionSpecies = useMemo(
    () =>
      rawSelectedSpecies
        ? findPreEvolutionSpecies(rawSelectedSpecies, data.pokedex)
        : [],
    [rawSelectedSpecies, data.pokedex],
  );
  const selectedAndPreEvoIds = useMemo(() => {
    const ids: string[] = [];
    if (rawSelectedSpecies) ids.push(rawSelectedSpecies.id);
    for (const pre of rawPreEvolutionSpecies) {
      ids.push(pre.id);
    }
    return ids;
  }, [rawSelectedSpecies, rawPreEvolutionSpecies]);
  const speciesDetailsVersion = useSpeciesDetailsVersion(selectedAndPreEvoIds);
  const selectedSpecies = useMemo(() => {
    void speciesDetailsVersion;
    return rawSelectedSpecies
      ? resolveSpeciesWithDetails(rawSelectedSpecies)
      : undefined;
  }, [rawSelectedSpecies, speciesDetailsVersion]);
  const preEvolutionSpecies = useMemo(() => {
    void speciesDetailsVersion;
    return rawPreEvolutionSpecies.map((pre) => resolveSpeciesWithDetails(pre));
  }, [rawPreEvolutionSpecies, speciesDetailsVersion]);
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
  const [trainDifficulty, setTrainDifficulty] = useState<number>(2);
  const [trainTrainerAttr, setTrainTrainerAttr] =
    useState<TrainerTrainingAttributeKey>('clever');
  const [trainTrainerSkill, setTrainTrainerSkill] = useState<
    TrainerSkillKey | 'none'
  >('empathy');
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
  const [centerMasterOverride, setCenterMasterOverride] =
    useState<boolean>(false);
  const [centerOptionsOpen, setCenterOptionsOpen] = useState<boolean>(false);
  const [centerBusy, setCenterBusy] = useState<boolean>(false);
  const [centerNoticeState, setCenterNoticeState] = useState<{
    scope: string;
    ok: boolean;
    tone?: 'ok' | 'warning' | 'error';
    text: string;
    warnings?: string[];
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
  const [createPokemonBusy, setCreatePokemonBusy] = useState<boolean>(false);
  const createPokemonBusyRef = useRef<boolean>(false);
  const [eggBusy, setEggBusy] = useState<boolean>(false);
  const eggBusyRef = useRef<boolean>(false);
  const [rankUpBusy, setRankUpBusy] = useState<boolean>(false);
  const rankUpBusyRef = useRef<boolean>(false);
  const [overcomeLimitsBusy, setOvercomeLimitsBusy] = useState<boolean>(false);
  const overcomeLimitsBusyRef = useRef<boolean>(false);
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
  const [masterMoveOverride, setMasterMoveOverride] = useState<boolean>(false);
  const [masterRankCeilingOverride, setMasterRankCeilingOverride] =
    useState<boolean>(false);
  const [moveWarningsState, setMoveWarningsState] = useState<{
    scope: string;
    items: string[];
  } | null>(null);
  const [progressionNoticeState, setProgressionNoticeState] = useState<{
    scope: string;
    text: string;
  } | null>(null);
  const [pcBoxBusy, setPcBoxBusy] = useState(false);
  const [swapTargetBoxId, setSwapTargetBoxId] = useState<string | null>(null);
  const [confirmReleaseBoxId, setConfirmReleaseBoxId] = useState<string | null>(
    null,
  );
  const [inspectedBoxId, setInspectedBoxId] = useState<string | null>(null);
  const [pcBoxNoticeState, setPcBoxNoticeState] = useState<{
    scope: string;
    ok: boolean;
    text: string;
  } | null>(null);
  const [overcomeErrorState, setOvercomeErrorState] = useState<{
    scope: string;
    text: string;
  } | null>(null);
  const [evolveErrorState, setEvolveErrorState] = useState<{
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
    blockedOverrideStatusId?: StatusAilmentId;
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
  const setCenterNotice = (
    notice: {
      ok: boolean;
      tone?: 'ok' | 'warning' | 'error';
      text: string;
      warnings?: string[];
    } | null,
  ) => setCenterNoticeState(notice ? { scope: roomScopeKey, ...notice } : null);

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

  const evolveError =
    evolveErrorState?.scope === selectionScopeKey
      ? evolveErrorState.text
      : null;
  const setEvolveError = (text: string | null) =>
    setEvolveErrorState(text ? { scope: selectionScopeKey, text } : null);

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
  const blockedOverrideStatusId =
    statusFeedbackState?.scope === selectionScopeKey
      ? (statusFeedbackState.blockedOverrideStatusId ?? null)
      : null;
  const setStatusFeedback = (
    text: string | null,
    overrideStatusId?: StatusAilmentId,
  ) =>
    setStatusFeedbackState(
      text
        ? {
            scope: selectionScopeKey,
            text,
            ...(overrideStatusId
              ? { blockedOverrideStatusId: overrideStatusId }
              : {}),
          }
        : null,
    );

  const effectiveMasterVitaminOverride =
    isMasterControl && masterVitaminOverride;
  const effectiveMasterMoveOverride = isMasterControl && masterMoveOverride;
  const effectiveMasterRankCeilingOverride =
    isMasterControl && masterRankCeilingOverride;
  const moveWarnings =
    moveWarningsState?.scope === selectionScopeKey
      ? moveWarningsState.items
      : [];
  const setMoveWarnings = (items: string[] | null) =>
    setMoveWarningsState(
      items && items.length > 0 ? { scope: selectionScopeKey, items } : null,
    );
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

  const handleCloseAddModal = useCallback(() => setAddModalOpen(false), []);
  const handleCloseMovesModal = useCallback(() => setMovesModalOpen(false), []);
  const handleCloseEvolveModal = useCallback(() => {
    setEvolveModalOpen(false);
    setEvolveErrorState(null);
  }, []);

  useEffect(() => {
    if (
      isMasterControl ||
      (!masterVitaminOverride &&
        !masterMoveOverride &&
        !masterRankCeilingOverride)
    )
      return;
    const rafId = window.requestAnimationFrame(() => {
      setMasterVitaminOverride(false);
      setMasterMoveOverride(false);
      setMasterRankCeilingOverride(false);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [
    isMasterControl,
    masterVitaminOverride,
    masterMoveOverride,
    masterRankCeilingOverride,
  ]);

  useEffect(() => {
    return () => {
      if (deleteConfirmTimerRef.current !== null) {
        window.clearTimeout(deleteConfirmTimerRef.current);
        deleteConfirmTimerRef.current = null;
      }
    };
  }, []);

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
    setOvercomeError(null);
    setMoveWarnings(null);
    setMovesModalOpen(true);
    if (selectedAndPreEvoIds.length > 0) {
      void ensureSpeciesDetails(selectedAndPreEvoIds).catch(() => {});
    }
  };

  const handleCreatePokemon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createPokemonBusyRef.current) return;
    if (isPokedexAddLocked) return;
    const coreSp = data.speciesMap[newSpeciesId];
    if (!coreSp) return;
    createPokemonBusyRef.current = true;
    setCreatePokemonBusy(true);
    try {
      let sp = coreSp;
      try {
        const details = await ensureSpeciesDetails([coreSp.id]);
        sp = resolveSpeciesWithDetails(coreSp, details);
      } catch {
        // Fall back to already-loaded core data if details fetch fails
      }
      const created = createPokemonFromSpecies(sp, newRank, data.movesMap, {
        nickname: newNickname,
        abilityId: newAbilityId,
        defenseMode: activeDefenseMode,
      });
      const res = addPokemonToTeam(created);
      if (!res.ok) {
        setStatusFeedback(res.reason ?? t('team.controller.teamFull'));
      } else {
        setRankUpBanner(null);
        setAddModalOpen(false);
      }
    } finally {
      createPokemonBusyRef.current = false;
      setCreatePokemonBusy(false);
    }
  };

  const handlePokemonCenterHeal = async () => {
    if (centerBusy) return;
    const effectiveCenterMasterOverride =
      isMasterControl && centerMasterOverride;
    const centerSuffixes = [
      centerIncludePcBox ? t('team.controller.centerSuffixPcBox') : '',
      centerRechargeKeyStone ? t('team.controller.centerSuffixKeyStone') : '',
      effectiveCenterMasterOverride
        ? t('team.controller.centerSuffixMasterOverride')
        : '',
    ].join('');
    if (isLive) {
      if (!roomPlayerId) return;
      setCenterBusy(true);
      try {
        const res = await applyRoomPokemonCenterHeal([roomPlayerId], {
          speciesMap: data.speciesMap,
          includePcBox: centerIncludePcBox,
          rechargeKeyStone: centerRechargeKeyStone,
          allowMasterOverride: effectiveCenterMasterOverride,
        });
        if (res) {
          const warnings = res.warningsIt ?? [];
          const hasWarnings = warnings.length > 0;
          const msg = t('team.controller.centerLiveSuccess', {
            count: res.totalHealedCount,
            suffixes: centerSuffixes,
          });
          setCenterNotice({
            ok: true,
            tone: hasWarnings ? 'warning' : 'ok',
            text: msg,
            ...(hasWarnings ? { warnings } : {}),
          });
          setOutOfCombatNotice(
            hasWarnings ? `${msg} ${warnings.join(' ')}` : msg,
          );
        } else {
          setCenterNotice({
            ok: false,
            tone: 'error',
            text: t('team.controller.centerHealFailed'),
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
        allowMasterOverride: effectiveCenterMasterOverride,
      });
      const warnings = res.warningsIt ?? [];
      const hasWarnings = warnings.length > 0;
      const msg =
        lang === 'en'
          ? t('team.controller.centerLiveSuccess', {
              count: res.healedCount,
              suffixes: centerSuffixes,
            })
          : `🏥 ${res.summaryIt}`;
      setCenterNotice({
        ok: true,
        tone: hasWarnings ? 'warning' : 'ok',
        text: msg,
        ...(hasWarnings ? { warnings } : {}),
      });
      setOutOfCombatNotice(
        hasWarnings ? `${msg} ${warnings.join(' ')}` : msg,
      );
      appendCombatLog(
        'info',
        hasWarnings ? `${msg} ${warnings.join(' ')}` : msg,
      );
    }
  };

  const handleAddEgg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (eggBusyRef.current || eggBusy) return;
    if (isPokedexAddLocked) {
      setEggNotice({
        ok: false,
        text: t('team.controller.eggManualAddLocked'),
      });
      return;
    }
    const trimmedSpeciesId = eggSpeciesId.trim() || undefined;
    const linkedSpecies = trimmedSpeciesId
      ? data.speciesMap[trimmedSpeciesId]
      : undefined;
    const label =
      eggLabel.trim() ||
      (linkedSpecies
        ? t('team.controller.eggDefaultSpeciesLabel', {
            species: getLocalizedSpeciesName(linkedSpecies, lang, enOverlay),
          })
        : t('team.controller.eggMysteryLabel'));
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
            text: t('team.controller.eggAdded', {
              label: created.label,
              days: created.daysRemaining,
            }),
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
            text:
              useRoomStore.getState().errorMessage ??
              t('team.controller.eggAddLiveFailed'),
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
        text: t('team.controller.eggAdded', {
          label: created.label,
          days: created.daysRemaining,
        }),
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
    if (eggBusyRef.current || eggBusy) return;
    if (isLiveNonMaster) {
      setEggNotice({
        ok: false,
        text: t('team.controller.eggDaysMasterOnly'),
      });
      return;
    }
    if (isLive) {
      if (!roomPlayerId) return;
      setEggBusy(true);
      try {
        const res = await adjustRoomEggDays(roomPlayerId, eggId, delta);
        if (!res.ok) {
          setEggNotice({
            ok: false,
            text: res.reason ?? t('team.controller.eggDaysLiveFailed'),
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
              ? res.totalFoodConsumed === 1
                ? t('team.controller.campRestFoodOne', {
                    count: res.totalFoodConsumed,
                  })
                : t('team.controller.campRestFoodMany', {
                    count: res.totalFoodConsumed,
                  })
              : '';
          const msg = t('team.controller.campRestLiveSuccess', {
            food: foodText,
          });
          setOutOfCombatNotice(msg);
          void appendRoomLog('info', msg);
        } else {
          setOutOfCombatNotice(t('team.controller.campRestLiveFailed'));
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
      replacePokemon(p.instanceId, p);
    }
    setOutOfCombatNotice(res.summaryText);
    appendCombatLog('info', res.summaryText);
  };

  const handleRemoveEgg = async (egg: PokemonEgg) => {
    if (eggBusyRef.current || eggBusy) return;
    if (isLive) {
      if (!roomPlayerId) return;
      setEggBusy(true);
      try {
        const ok = await removeRoomEgg(roomPlayerId, egg.id);
        if (ok) {
          if (hatchingEggId === egg.id) setHatchingEggId(null);
          setEggNotice({
            ok: true,
            text: t('team.controller.eggRemoved', { label: egg.label }),
          });
        } else {
          setEggNotice({
            ok: false,
            text: t('team.controller.eggRemoveLiveFailed'),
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
        text: t('team.controller.eggRemoved', { label: egg.label }),
      });
    }
  };

  const handleExecuteHatch = async (
    egg: PokemonEgg,
    species: PokemonSpecies,
  ) => {
    if (eggBusyRef.current || eggBusy) return;
    if (isLiveNonMaster) {
      if (egg.daysRemaining > 0) {
        setEggNotice({
          ok: false,
          text: t('team.controller.eggNotReady'),
        });
        return;
      }
      if (!egg.speciesId && isPokedexAddLocked) {
        setEggNotice({
          ok: false,
          text: t('team.controller.eggSpeciesMasterRequired'),
        });
        return;
      }
      if (egg.speciesId && egg.speciesId !== species.id) {
        setEggNotice({
          ok: false,
          text: t('team.controller.eggSpeciesMismatch'),
        });
        return;
      }
    }
    if (isLive && !roomPlayerId) return;
    eggBusyRef.current = true;
    setEggBusy(true);
    try {
      let hydratedSpecies = species;
      try {
        const details = await ensureSpeciesDetails([species.id]);
        hydratedSpecies = resolveSpeciesWithDetails(species, details);
      } catch {
        // Fall back to core data if details fetch fails
      }
      const localizedHatchedSpeciesName = getLocalizedSpeciesName(
        hydratedSpecies,
        lang,
        enOverlay,
      );
      if (isLive) {
        if (!roomPlayerId) return;
        const res = await hatchRoomEgg(
          roomPlayerId,
          egg.id,
          hydratedSpecies,
          data.movesMap,
        );
        if (res.ok) {
          const destLabel =
            res.destination === 'sent_to_pc'
              ? t('team.controller.eggDestPcBox')
              : t('team.controller.eggDestTeam');
          const msg = t('team.controller.eggHatched', {
            label: egg.label,
            species: localizedHatchedSpeciesName,
            destination: destLabel,
          });
          setEggNotice({ ok: true, text: msg });
          setHatchingEggId(null);
        } else {
          setEggNotice({
            ok: false,
            text: res.reason ?? t('team.controller.eggHatchFailed'),
          });
        }
      } else {
        const res = hatchLocalEgg(egg.id, hydratedSpecies, data.movesMap);
        if (res.ok) {
          const destLabel =
            res.destination === 'sent_to_pc'
              ? t('team.controller.eggDestPcBox')
              : t('team.controller.eggDestTeam');
          const msg = t('team.controller.eggHatched', {
            label: egg.label,
            species: localizedHatchedSpeciesName,
            destination: destLabel,
          });
          setEggNotice({ ok: true, text: msg });
          setHatchingEggId(null);
          appendCombatLog('info', msg);
        } else {
          setEggNotice({
            ok: false,
            text: res.reason ?? t('team.controller.eggHatchFailed'),
          });
        }
      }
    } finally {
      eggBusyRef.current = false;
      setEggBusy(false);
    }
  };

  const handleStartHatchEgg = (egg: PokemonEgg) => {
    if (eggBusyRef.current || eggBusy) return;
    if (isLiveNonMaster && egg.daysRemaining > 0) {
      setEggNotice({
        ok: false,
        text: t('team.controller.eggNotReady'),
      });
      return;
    }
    const knownSpecies = egg.speciesId
      ? data.speciesMap[egg.speciesId]
      : undefined;
    if (knownSpecies) {
      void handleExecuteHatch(egg, knownSpecies);
      return;
    }
    if (isLiveNonMaster && isPokedexAddLocked) {
      setEggNotice({
        ok: false,
        text: t('team.controller.eggSpeciesMasterRequired'),
      });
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
      selectedPokemon,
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
    const minVal = getEffectiveSocialAttributeMin(selectedPokemon, key);
    const maxVal = getEffectiveSocialAttributeMax(
      selectedPokemon.rank,
      key,
      selectedPokemon,
    );
    const curVal = selectedPokemon.socialAttributes?.[key] ?? 1;
    const nextVal = curVal + delta;
    if (nextVal < minVal || nextVal > maxVal) return;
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

  const handleRankUp = async () => {
    if (rankUpBusyRef.current) return;
    if (!selectedPokemon || !selectedSpecies) return;
    const targetInstanceId = selectedPokemon.instanceId;
    const targetSpeciesId = selectedPokemon.speciesId;
    const nextRank = getNextRank(selectedPokemon.rank);
    if (!nextRank) return;
    const tpCost = (RANK_CONFIGS[nextRank] ?? RANK_CONFIGS.starter).rankUpTpCost;
    if (spendTpOnRankUp && selectedPokemon.trainingPoints < tpCost) return;

    rankUpBusyRef.current = true;
    setRankUpBusy(true);
    try {
      let activeSpecies = selectedSpecies;
      try {
        const details = await ensureSpeciesDetails([targetSpeciesId]);
        activeSpecies = resolveSpeciesWithDetails(selectedSpecies, details);
      } catch {
        // Fall back to core species if details fetch fails
      }

      const latestState = useGameStore.getState();
      const latestPokemon = latestState.team.find(
        (p) => p.instanceId === targetInstanceId,
      );
      if (!latestPokemon || latestPokemon.speciesId !== targetSpeciesId) {
        return;
      }
      const latestNextRank = getNextRank(latestPokemon.rank);
      if (!latestNextRank) return;
      const latestTpCost = (
        RANK_CONFIGS[latestNextRank] ?? RANK_CONFIGS.starter
      ).rankUpTpCost;
      if (spendTpOnRankUp && latestPokemon.trainingPoints < latestTpCost) {
        return;
      }
      const latestTrainer = latestState.trainer;
      const latestDefenseMode =
        isLive && roomDefenseMode ? roomDefenseMode : latestState.defenseMode;

      const result = rankUpPokemon(
        latestPokemon,
        activeSpecies,
        latestDefenseMode,
        {
          spendTp: spendTpOnRankUp,
          trainerRank: latestTrainer.rank,
          allowMasterOverride: effectiveMasterRankCeilingOverride,
        },
      );
      if (result.ok === false) {
        const fallbackMessage = t('team.controller.rankUpBlockedByTrainer', {
          rank: getLocalizedRankLabel(latestTrainer.rank ?? 'starter', lang),
        });
        setProgressionNotice(
          lang === 'en' ? fallbackMessage : (result.errorIt ?? fallbackMessage),
        );
        return;
      }
      setProgressionNotice(null);
      replacePokemon(latestPokemon.instanceId, result.updatedPokemon);
      setRankUpBanner(result);
    } finally {
      rankUpBusyRef.current = false;
      setRankUpBusy(false);
    }
  };

  const handleToggleMove = (
    moveId: string,
    options?: { replaceMoveId?: string },
  ) => {
    if (!selectedPokemon || !derived) return;
    setOvercomeError(null);
    const knownMoveIds = selectedPokemon.knownMoveIds ?? [];
    const knows = knownMoveIds.includes(moveId);
    const replaceMoveId = options?.replaceMoveId?.trim() || undefined;
    if (knows) {
      setMoveWarnings(null);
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
      if (replaceMoveId) {
        if (!knownMoveIds.includes(replaceMoveId)) return;
        const nextLenAfterRemoval = knownMoveIds.length - 1;
        if (
          nextLenAfterRemoval >= derived.maxKnownMoves &&
          !effectiveMasterMoveOverride
        ) {
          return;
        }
        setMoveWarnings(
          nextLenAfterRemoval >= derived.maxKnownMoves &&
            effectiveMasterMoveOverride
            ? [
                t('team.controller.masterMoveCapOverrideWarning', {
                  max: derived.maxKnownMoves,
                }),
              ]
            : null,
        );
        updatePokemon(selectedPokemon.instanceId, (prev) => {
          const currentIds = prev.knownMoveIds ?? [];
          if (currentIds.includes(moveId)) return prev;
          if (!currentIds.includes(replaceMoveId)) return prev;
          const nextKnown = [
            ...currentIds.filter((id) => id !== replaceMoveId),
            moveId,
          ];
          if (prev.overcomeLimitMoveId === replaceMoveId) {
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
        return;
      }
      if (
        knownMoveIds.length >= derived.maxKnownMoves &&
        !effectiveMasterMoveOverride
      ) {
        return;
      }
      setMoveWarnings(
        knownMoveIds.length >= derived.maxKnownMoves &&
          effectiveMasterMoveOverride
          ? [
              t('team.controller.masterMoveCapOverrideWarning', {
                max: derived.maxKnownMoves,
              }),
            ]
          : null,
      );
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

  const handleLearnOvercomeLimits = async (
    moveId: string,
    moveRank: RankId,
    options?: { replaceMoveId?: string },
  ): Promise<boolean> => {
    if (overcomeLimitsBusyRef.current) return false;
    if (!selectedPokemon || !selectedSpecies) return false;
    if ((selectedPokemon.knownMoveIds ?? []).includes(moveId)) return false;
    const targetInstanceId = selectedPokemon.instanceId;
    const targetSpeciesId = selectedPokemon.speciesId;

    overcomeLimitsBusyRef.current = true;
    setOvercomeLimitsBusy(true);
    try {
      let activeSpecies = selectedSpecies;
      try {
        const details = await ensureSpeciesDetails([targetSpeciesId]);
        activeSpecies = resolveSpeciesWithDetails(selectedSpecies, details);
      } catch {
        // Fall back to core species if details fetch fails
      }

      const latestState = useGameStore.getState();
      const latestPokemon = latestState.team.find(
        (p) => p.instanceId === targetInstanceId,
      );
      if (!latestPokemon || latestPokemon.speciesId !== targetSpeciesId) {
        return false;
      }
      if ((latestPokemon.knownMoveIds ?? []).includes(moveId)) return false;

      const replaceMoveId = options?.replaceMoveId?.trim() || undefined;
      const res = learnMoveOvercomeLimits(
        latestPokemon,
        activeSpecies,
        moveId,
        moveRank,
        {
          spendTp: true,
          masterOverride: effectiveMasterMoveOverride,
          ...(replaceMoveId ? { replaceMoveId } : {}),
        },
      );
      if (!res.ok) {
        setMoveWarnings(null);
        setOvercomeError(res.reasonIt);
        return false;
      }
      setOvercomeError(null);
      setMoveWarnings(res.warningsIt ?? null);
      replacePokemon(latestPokemon.instanceId, res.updatedPokemon);
      const learnedMove = data.movesMap[moveId];
      setProgressionNotice(
        t('team.controller.overcomeLimitsSuccess', {
          pokemon: latestPokemon.nickname,
          move: learnedMove
            ? getLocalizedMoveName(learnedMove, lang, enOverlay)
            : moveId,
          tp: res.tpSpent,
        }),
      );
      return true;
    } finally {
      overcomeLimitsBusyRef.current = false;
      setOvercomeLimitsBusy(false);
    }
  };

  const [rareCandyAttr, setRareCandyAttr] =
    useState<RareCandyTargetAttribute>('strength');

  const ownedVitamins = useMemo(
    () =>
      data.items.filter(
        (it) =>
          (it.category === 'vitamin' ||
            Boolean(it.isRareCandy || it.id === 'caramella-rara') ||
            Boolean(it.vitaminAttribute ?? it.heldEffect?.vitaminAttribute)) &&
          getInventoryCount(normalizedTrainer, it.id) > 0,
      ),
    [data.items, normalizedTrainer],
  );

  const selectedVitaminsUsed = selectedPokemon
    ? getTotalVitaminsUsed(selectedPokemon)
    : 0;

  const handleQuickUseVitamin = async (
    item: ItemData,
    targetAttribute?: RareCandyTargetAttribute,
  ) => {
    if (!selectedPokemon || !selectedSpecies || vitaminBusy) return;
    const allowOverride = effectiveMasterVitaminOverride;
    const resolvedTargetAttr =
      item.isRareCandy || item.id === 'caramella-rara'
        ? (targetAttribute ?? rareCandyAttr)
        : targetAttribute;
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
          ...(resolvedTargetAttr ? { targetAttribute: resolvedTargetAttr } : {}),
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
        ...(resolvedTargetAttr ? { targetAttribute: resolvedTargetAttr } : {}),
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
            lang,
          )
        : null,
    [
      selectedPokemon,
      selectedSpecies,
      evolveTargetId,
      normalizedTrainer.inventory,
      data.itemsMap,
      lang,
    ],
  );

  const handleSelectEvolveTarget = (nextTargetId: string) => {
    setEvolveTargetId(nextTargetId);
    setEvolveError(null);
    if (!selectedPokemon || !selectedSpecies) return;
    const nextItemStatus = resolveTargetEvolutionItemStatus(
      selectedPokemon,
      selectedSpecies,
      nextTargetId,
      normalizedTrainer.inventory,
      data.itemsMap,
      lang,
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
      lang,
    );
    const suggestedCost = Math.min(100, Math.max(0, Math.trunc(info.suggestedTpCost)));
    setEvolveTargetId(firstCand.id);
    setEvolveTpCost(suggestedCost);
    setEvolveTpCostDraft(String(suggestedCost));
    setEvolveFreeRetrain(false);
    setEvolveConsumeItem(
      Boolean(itemStatus.consumeHeldItem || itemStatus.consumeInventoryItemId),
    );
    setEvolveError(null);
    setEvolveModalOpen(true);
  };

  const handleConfirmEvolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPokemon || !selectedSpecies || evolveBusy) return;
    const nextSpecies = data.speciesMap[evolveTargetId];
    if (!nextSpecies || nextSpecies.id === selectedSpecies.id) return;
    const clampedTpCost = Math.min(100, Math.max(0, Math.trunc(evolveTpCost)));

    setEvolveError(null);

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
          setEvolveError(null);
          setEvolveModalOpen(false);
        } else {
          setEvolveError(res.messageIt);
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
        setEvolveError(null);
        setEvolveModalOpen(false);
      } else {
        setEvolveError(res.messageIt);
      }
      setProgressionNotice(res.messageIt);
    }
  };

  const handleOneClickStoneEvolve = async (
    targetSpecies: PokemonSpecies,
    stoneItemId: string,
  ) => {
    if (!selectedPokemon || !selectedSpecies || evolveBusy) return;
    setEvolveError(null);
    const isHeldStone =
      normalizeEvolutionItemKey(selectedPokemon.heldItem) ===
      normalizeEvolutionItemKey(stoneItemId);
    if (!isHeldStone && getInventoryCount(normalizedTrainer, stoneItemId) <= 0) {
      const stoneItem = data.itemsMap[stoneItemId];
      const message = t('team.controller.stoneNotInBag', {
        item: stoneItem
          ? getLocalizedItemName(stoneItem, lang, enOverlay)
          : stoneItemId,
      });
      setEvolveError(message);
      setProgressionNotice(message);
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
          setEvolveError(null);
          setEvolveModalOpen(false);
        } else {
          setEvolveError(res.messageIt);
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
        setEvolveError(null);
        setEvolveModalOpen(false);
      } else {
        setEvolveError(res.messageIt);
      }
      setProgressionNotice(res.messageIt);
    }
  };

  const handleDepositToBox = async (instanceId: string, nickname: string) => {
    if (pcBoxBusy) return;
    if (team.length <= 1) {
      setPcBoxNotice({
        ok: false,
        text: t('team.controller.pcBoxKeepOne'),
      });
      return;
    }
    if (activeArenaInstanceIds.has(instanceId)) {
      setPcBoxNotice({
        ok: false,
        text: t('team.controller.pcBoxDepositBlockedInArena', {
          pokemon: nickname,
        }),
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
          text: res.reason ?? t('team.controller.pcBoxDepositFailed'),
        });
      } else {
        setPcBoxNotice({
          ok: true,
          text: t('team.controller.pcBoxDepositSuccess', {
            pokemon: nickname,
          }),
        });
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
          text: res.reason ?? t('team.controller.pcBoxWithdrawFailed'),
        });
      } else {
        setInspectedBoxId((prev) => (prev === instanceId ? null : prev));
        setPcBoxNotice({
          ok: true,
          text: t('team.controller.pcBoxWithdrawSuccess', {
            pokemon: nickname,
          }),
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
        text: t('team.controller.pcBoxSwapBlockedInArena', {
          pokemon: teamNickname,
        }),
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
          text: res.reason ?? t('team.controller.pcBoxSwapFailed'),
        });
      } else {
        setSwapTargetBoxId(null);
        setInspectedBoxId((prev) => (prev === boxInstanceId ? null : prev));
        setPcBoxNotice({
          ok: true,
          text: t('team.controller.pcBoxSwapSuccess', {
            incoming: boxNickname,
            outgoing: teamNickname,
          }),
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
              t('team.controller.pcBoxReleaseLiveFailed', {
                pokemon: nickname,
              }),
          });
          return;
        }
      } else {
        removePokemonFromBox(instanceId);
      }
      setConfirmReleaseBoxId(null);
      setInspectedBoxId((prev) => (prev === instanceId ? null : prev));
      setPcBoxNotice({
        ok: true,
        text: t('team.controller.pcBoxReleaseSuccess', {
          pokemon: nickname,
        }),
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
    replacePokemon(selectedPokemon.instanceId, res.updatedPokemon);
    const costText =
      res.tpSpent > 0
        ? t('team.controller.retrainCostTp', { tp: res.tpSpent })
        : t('team.controller.retrainCostFree');
    const excessText =
      res.excessMovesCount > 0
        ? t('team.controller.retrainExcessMoves', {
            count: res.excessMovesCount,
            limit: res.newMaxMoves,
          })
        : '';
    setProgressionNotice(
      t('team.controller.retrainSuccess', {
        pokemon: selectedPokemon.nickname,
        cost: costText,
        excess: excessText,
      }),
    );
  };

  const handleApplyStatus = (
    targetStatusId: StatusAilmentId,
    options?: { masterOverride?: boolean },
  ): { applied: boolean; canMasterOverride: boolean } => {
    if (!selectedPokemon || !selectedSpecies) {
      return { applied: false, canMasterOverride: false };
    }
    const res = inflictStatus(
      selectedPokemon,
      selectedSpecies,
      targetStatusId,
      options,
    );
    if (res.blockedReason) {
      const canMasterOverride =
        !options?.masterOverride &&
        inflictStatus(selectedPokemon, selectedSpecies, targetStatusId, {
          masterOverride: true,
        }).applied;
      setStatusFeedback(
        res.blockedReason,
        canMasterOverride ? targetStatusId : undefined,
      );
      return { applied: false, canMasterOverride };
    }
    replacePokemon(selectedPokemon.instanceId, res.updatedPokemon);
    const appliedLabel = getLocalizedStatusLabel(res.appliedId!, lang);
    const overrideSuffix = options?.masterOverride
      ? t('team.controller.statusMasterOverrideSuffix')
      : '';
    const damageSuffix =
      res.immediateDamage > 0
        ? t('team.controller.statusImmediateDamageSuffix', {
            damage: res.immediateDamage,
          })
        : '';
    setStatusFeedback(
      t('team.controller.statusApplied', {
        status: appliedLabel,
        override: overrideSuffix,
        damage: damageSuffix,
      }),
    );
    return { applied: true, canMasterOverride: false };
  };

  const handleInflictStatus = () => {
    handleApplyStatus(statusToAdd);
  };

  const handleRemoveStatus = (statusId: StatusAilmentId) => {
    if (!selectedPokemon) return;
    updatePokemon(selectedPokemon.instanceId, (p) => ({
      ...p,
      statuses: (p.statuses ?? []).filter((s) => s.id !== statusId),
    }));
    setStatusFeedback(null);
  };

  const nextRankId = selectedPokemon ? getNextRank(selectedPokemon.rank) : null;
  const nextRankConfig = nextRankId
    ? (RANK_CONFIGS[nextRankId] ?? RANK_CONFIGS.starter)
    : null;
  const isDisobedient = selectedPokemon
    ? getRankIndex(selectedPokemon.rank) > getRankIndex(trainer.rank)
    : false;
  const wouldExceedTrainerRank = Boolean(
    nextRankId && getRankIndex(nextRankId) > getRankIndex(trainer.rank),
  );

  const moveTypeOptions = useMemo(() => {
    return (Object.keys(data.typeChart) as PokemonType[]).sort((a, b) =>
      compareLocalizedText(
        getLocalizedTypeLabel(a, lang),
        getLocalizedTypeLabel(b, lang),
        lang,
      ),
    );
  }, [data.typeChart, lang]);

  const speciesLearnsetRankMap = useMemo(() => {
    const map: Record<string, RankId> = {};
    if (!selectedSpecies) return map;
    for (const entry of selectedSpecies.learnset) {
      map[entry.moveId] = entry.rank;
    }
    return map;
  }, [selectedSpecies]);

  const selectedPokemonRank = selectedPokemon?.rank ?? null;

  const speciesMoveCount = useMemo(() => {
    if (!selectedPokemonRank || !selectedSpecies) return 0;
    const seen = new Set<string>();
    for (const entry of selectedSpecies.learnset) {
      if (data.movesMap[entry.moveId]) seen.add(entry.moveId);
    }
    const currentRankIdx = getRankIndex(selectedPokemonRank);
    for (const preSp of preEvolutionSpecies) {
      for (const entry of preSp.learnset) {
        if (
          !seen.has(entry.moveId) &&
          getRankIndex(entry.rank) <= currentRankIdx &&
          data.movesMap[entry.moveId]
        ) {
          seen.add(entry.moveId);
        }
      }
    }
    return seen.size;
  }, [data.movesMap, preEvolutionSpecies, selectedPokemonRank, selectedSpecies]);

  const moveSearchIndex = useMemo(() => {
    void dataOverlayVersion;
    return buildMoveSearchIndex(data.moves, enOverlay);
  }, [data.moves, dataOverlayVersion, enOverlay]);

  const moveBaseEntries = useMemo(
    () =>
      buildMoveBaseEntries({
        movesModalOpen,
        selectedPokemonRank,
        selectedSpecies,
        moveMode,
        preEvolutionSpecies,
        moves: data.moves,
        movesMap: data.movesMap,
        speciesLearnsetRankMap,
        searchIndex: moveSearchIndex,
      }),
    [
      movesModalOpen,
      selectedPokemonRank,
      selectedSpecies,
      moveMode,
      preEvolutionSpecies,
      data.moves,
      data.movesMap,
      speciesLearnsetRankMap,
      moveSearchIndex,
    ],
  );

  const filteredMoves = useMemo(
    () =>
      filterMoveBaseEntries(moveBaseEntries, {
        query: deferredMoveQuery,
        moveTypeFilter,
        moveCategoryFilter,
        moveMode,
        moveRankFilter,
      }),
    [
      moveBaseEntries,
      deferredMoveQuery,
      moveTypeFilter,
      moveCategoryFilter,
      moveMode,
      moveRankFilter,
    ],
  );


  const setSubTabRef = (idx: number, el: HTMLButtonElement | null) => {
    subTabRefs.current[idx] = el;
  };

  return {
    setSubTabRef,
    activeArenaInstanceIds,
    activeDefenseMode,
    addModalOpen,
    handleCloseAddModal,
    addEggFormOpen,
    addTitleId,
    appendCombatLog,
    appendRoomLog,
    arena,
    box,
    campRestBusy,
    centerBusy,
    centerIncludePcBox,
    centerMasterOverride,
    centerNotice,
    centerOptionsOpen,
    centerRechargeKeyStone,
    clearDeleteConfirmTimer,
    confirmReleaseBoxId,
    consumeCampFood,
    createPokemonBusy,
    daycareDays,
    daycareDaysDraft,
    defenseMode,
    derived,
    editAccordions,
    effectiveMasterMoveOverride,
    effectiveMasterVitaminOverride,
    effectiveSubTab,
    eggBusy,
    eggLabel,
    eggNotes,
    eggNotice,
    eggSpeciesId,
    eggSpeciesPickerOpen,
    eggTotalDaysDraft,
    eggs,
    eggsSectionRef,
    evolutionCandidates,
    evolutionItemStatus,
    evolutionReadinessById,
    evolveBusy,
    evolveConsumeItem,
    evolveError,
    isEvolveDialogOpen,
    handleCloseEvolveModal,
    evolveFreeRetrain,
    evolveTargetId,
    evolveTitleId,
    evolveTpCost,
    evolveTpCostDraft,
    filteredMoves,
    handleAddEgg,
    handleAdjustEggDays,
    handleCampRest,
    handleChangeAttr,
    handleChangeSkill,
    handleChangeSocial,
    handleConfirmEvolve,
    handleCreatePokemon,
    handleDeleteSelectedPokemon,
    handleDepositToBox,
    handleExecuteHatch,
    handleInflictStatus,
    handleLearnOvercomeLimits,
    handleOneClickStoneEvolve,
    handleOpenAddModal,
    handleOpenEvolveModal,
    handleOpenMovesModal,
    handlePokemonCenterHeal,
    handleQuickUseVitamin,
    handleRankUp,
    handleReleaseFromBox,
    handleRemoveEgg,
    handleRetrain,
    handleSelectEvolveTarget,
    handleStartHatchEgg,
    handleSubTabKeyDown,
    handleSwapWithBox,
    handleToggleMove,
    handleWithdrawFromBox,
    hatchSpeciesId,
    hatchingEggId,
    injuredPokemonCount,
    inspectedBoxId,
    isDeleteArmed,
    isDisobedient,
    isEditMode,
    isEggsPanelOpen,
    isLive,
    isMasterControl,
    isPokedexAddLocked,
    isSelectedInArena,
    masterMoveOverride,
    effectiveMasterRankCeilingOverride,
    setMasterRankCeilingOverride,
    wouldExceedTrainerRank,
    moveCategoryFilter,
    moveCategoryId,
    moveMode,
    moveQuery,
    moveRankFilter,
    moveRankId,
    moveSearchId,
    moveTypeFilter,
    moveTypeId,
    moveTypeOptions,
    moveVisibleCount,
    moveWarnings,
    isMovesDialogOpen,
    handleCloseMovesModal,
    movesModalOpen,
    movesTitleId,
    newAbilityId,
    newNickname,
    newRank,
    newSpeciesId,
    nextRankConfig,
    nextRankId,
    normalizedTrainer,
    otherParticipantsCount,
    outOfCombatNotice,
    overcomeError,
    overcomeLimitsBusy,
    ownedVitamins,
    pcBoxBusy,
    pcBoxNotice,
    preEvolutionSpecies,
    progressionNotice,
    rankUpBanner,
    rankUpBusy,
    rareCandyAttr,
    readyEggsCount,
    roomCode,
    roomPlayerId,
    isArenaIdleForLivePlayer,
    isLiveNonMaster,
    roomRole,
    selectedEvolutionReadiness,
    selectedPokemon,
    selectedSpecies,
    selectedVitaminsUsed,
    sendPokemonToArenaAsAttacker,
    setActiveSubTab,
    setActiveTab,
    setAddEggFormOpen,
    setAddModalOpen,
    setArmedDeleteScopeKey,
    setCenterIncludePcBox,
    setCenterMasterOverride,
    setCenterNotice,
    setCenterOptionsOpen,
    setCenterRechargeKeyStone,
    setConfirmReleaseBoxId,
    setConsumeCampFood,
    setDaycareDays,
    setDaycareDaysDraft,
    setEggLabel,
    setEggNotes,
    setEggNotice,
    setEggSpeciesId,
    setEggSpeciesPickerOpen,
    setEggTotalDays,
    setEggTotalDaysDraft,
    setEggsPanelOpen,
    setEvolveConsumeItem,
    setEvolveError,
    setEvolveFreeRetrain,
    setEvolveModalOpen,
    setEvolveTpCost,
    setEvolveTpCostDraft,
    setHatchSpeciesId,
    setHatchingEggId,
    setInspectedBoxId,
    setIsEditMode,
    setMasterMoveOverride,
    setMasterVitaminOverride,
    setMoveCategoryFilter,
    setMoveMode,
    setMoveQuery,
    setMoveRankFilter,
    setMoveTypeFilter,
    setMoveVisibleCount,
    setMoveWarnings,
    setMovesModalOpen,
    setNewAbilityId,
    setNewNickname,
    setNewRank,
    setNewSpeciesId,
    setOutOfCombatNotice,
    setOvercomeError,
    setPcBoxNotice,
    setProgressionNotice,
    setRankUpBanner,
    setRareCandyAttr,
    setRoomAttacker,
    setRoomDefender,
    setRoomDialogOpen,
    setTrainerDialogOpen,
    setSelectedTeamId,
    setSpendTpOnRankUp,
    setStatusFeedback,
    setStatusToAdd,
    blockedOverrideStatusId,
    handleApplyStatus,
    handleRemoveStatus,
    setSwapTargetBoxId,
    setTrainAttr,
    setTrainDifficulty,
    setTrainSkill,
    setTrainTrainerAttr,
    setTrainTrainerSkill,
    speciesMoveCount,
    spendTpOnRankUp,
    spending,
    statusFeedback,
    statusToAdd,
    subTabRefs,
    subTabsBaseId,
    swapTargetBoxId,
    team,
    toggleEditAccordion,
    trainAttr,
    trainDifficulty,
    trainSkill,
    trainTrainerAttr,
    trainTrainerSkill,
    trainer,
    uiRole,
    updatePokemon,
    updateTrainer,
    visibleSubTabs,
    vitaminBusy,
  };
}

export type TeamTabCtx = ReturnType<typeof useTeamTabController>;
