import { type GroupRewardPayload, type HabitatId, type MultiEntryCombatantInput, type NarrativeAbilityReminder, type QuickLootResult, type QuickNpcCategory, type QuickNpcProfile, RANK_CONFIGS, SCENE_ENVIRONMENT_LABELS_IT, type SecretRollEntry, TIME_OF_DAY_LABELS_IT, type TravelComplication, type TurnTrackerCombatantInput, advanceSceneClock, calculateDerivedStats, createDefaultTurnTracker, createPokemonFromSpecies, detectMultiEntryAbilities, evaluateTrainerRankPromotion, findNpcTrainerForPokemon, generateWildPokemon, getNarrativeAbilityReminders, normalizeSceneClock, normalizeTrainer, rerollWildMoves, resolveBattleSides, rollTurnTrackerInitiatives, syncBattlefieldSides, upsertCombatantInTracker } from '../../engine';
import { MAX_EXTENDED_CHECK_DICE, resolvePickupEndOfScene } from '../../engine/outOfCombat';
import { type BattleFormationPayload, type LiveRoomCampaignSnapshot, type RoomPlayerEntry, makeCombatantRef, normalizeCampaignJournalState, normalizeMasterBattleOptions, parseLiveRoomSnapshotJson } from '../../services/roomHelpers';
import { MAX_NPC_NOTES_LENGTH } from '../../services/roomHelpers/normalize';
import {
  deployNpcReplacement,
  setArenaBattleFormation,
} from '../../store/actions/arenaActions';
import { giftLocalPokemon } from '../../store/actions/pcBoxActions';
import {
  addLocalEgg,
  advanceLocalExtendedCheckRound,
  applyLocalGroupReward,
  applyLocalPartyRest,
  applyLocalPokemonCenterHeal,
  closeLocalExtendedCheck,
  runLocalManualNewDayTick,
  startLocalExtendedCheck,
  submitLocalExtendedCheckContribution,
} from '../../store/actions/progressionActions';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import { type ArenaState, type AttributeOrTraitKey, type BattleFormat, type BattlefieldState, type CampaignJournalEntry, type CampaignJournalState, type CampaignObjective, DEFAULT_MANUAL_NEW_DAY_OPTIONS, type ExtendedCheckState, type GroupRestMode, type ManualNewDayOptions, type ManualNewDayReport, type MasterActionRequest, type MasterActionRequestInput, type MasterRequestSubject, type MasterRequestTargets, type NpcTrainer, type PokemonInstance, type RankId, type SceneClock, type SceneEnvironmentId, type SkillKey, type TurnTrackerState, type WildArchetype } from '../../types';
import { HELP_OPEN_EVENT, type HelpOpenEventDetail, MASTER_SECTION_EVENT, type MasterSectionEventDetail } from '../helpEvents';
import type { MasterInspectorTab } from '../MasterPlayerInspectorDialog';
import type { MasterAccordionId, NpcSubTab, PlayersSubTab, SceneSubTab, ToolkitSubTab, WildSubTab } from './types';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  areSpeciesDetailsLoaded,
  ensureSpeciesDetails,
  resolveSpeciesWithDetails,
  useSpeciesDetails,
  type GameData,
} from '../../hooks/useGameData';

export const MASTER_TOAST_AUTO_DISMISS_MS = 4500;

const EMPTY_WILD_ROSTER: PokemonInstance[] = [];
const EMPTY_NPC_ROSTER: NpcTrainer[] = [];
const EMPTY_DAYCARE_BY_PLAYER: Record<string, string[]> = {};
const EMPTY_ROOM_PARTICIPANTS: RoomPlayerEntry[] = [];

function useStableCallback<Args extends unknown[], Result>(
  fn: (...args: Args) => Result,
): (...args: Args) => Result {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  return useCallback((...args: Args) => fnRef.current(...args), []);
}

interface PendingInspectorPokemonTarget {
  playerId: string;
  key: string;
}

let pendingInspectorPokemonTarget: PendingInspectorPokemonTarget | null = null;

export function setPendingInspectorPokemonKey(
  target: PendingInspectorPokemonTarget | null,
): void {
  pendingInspectorPokemonTarget = target;
}

export function getPendingInspectorPokemonKey(playerId: string): string | null {
  return pendingInspectorPokemonTarget?.playerId === playerId
    ? pendingInspectorPokemonTarget.key
    : null;
}

function sortRoomParticipants(
  roomPlayers: Record<string, RoomPlayerEntry> | undefined,
): RoomPlayerEntry[] {
  if (!roomPlayers) return [];
  return Object.values(roomPlayers).sort((a, b) => {
    if (a.role === 'master' && b.role !== 'master') return -1;
    if (b.role === 'master' && a.role !== 'master') return 1;
    return a.trainerName.localeCompare(b.trainerName, 'it');
  });
}

export function useMasterParticipantDerivations(params: {
  roomPlayers: Record<string, RoomPlayerEntry> | undefined;
  isLive: boolean;
  team: PokemonInstance[];
  selectedRewardPlayerIds: string[] | null;
  tickSelectedPlayerIds: string[] | null;
  reqTargetIds: string[];
  awardTargetId: string;
}) {
  const {
    roomPlayers,
    isLive,
    team,
    selectedRewardPlayerIds,
    tickSelectedPlayerIds,
    reqTargetIds,
    awardTargetId,
  } = params;

  const roomParticipants = useMemo(
    () => sortRoomParticipants(roomPlayers),
    [roomPlayers],
  );

  const livingParticipantPokemonCount = useMemo(
    () =>
      isLive
        ? roomParticipants.reduce(
            (sum, p) =>
              sum + (p.team ?? []).filter((pkmn) => pkmn.currentHp > 0).length,
            0,
          )
        : team.filter((pkmn) => pkmn.currentHp > 0).length,
    [isLive, roomParticipants, team],
  );

  const defaultRewardTargets = useMemo(
    () =>
      roomParticipants.some((p) => p.role === 'player')
        ? roomParticipants
            .filter((p) => p.role === 'player')
            .map((p) => p.playerId)
        : roomParticipants.map((p) => p.playerId),
    [roomParticipants],
  );

  const effectiveRewardTargetIds = useMemo(
    () =>
      (selectedRewardPlayerIds ?? defaultRewardTargets).filter((id) =>
        roomParticipants.some((p) => p.playerId === id),
      ),
    [selectedRewardPlayerIds, defaultRewardTargets, roomParticipants],
  );

  const validReqTargetIds = useMemo(
    () =>
      reqTargetIds.filter((id) =>
        roomParticipants.some((p) => p.playerId === id),
      ),
    [reqTargetIds, roomParticipants],
  );

  const allRoomPlayerIds = useMemo(
    () => roomParticipants.map((p) => p.playerId),
    [roomParticipants],
  );

  const effectiveTickTargetIds = useMemo(
    () =>
      (tickSelectedPlayerIds ?? defaultRewardTargets).filter((id) =>
        roomParticipants.some((p) => p.playerId === id),
      ),
    [tickSelectedPlayerIds, defaultRewardTargets, roomParticipants],
  );

  const effectiveAwardTargetId = useMemo(
    () =>
      awardTargetId === 'all' ||
      roomParticipants.some((p) => p.playerId === awardTargetId)
        ? awardTargetId
        : 'all',
    [awardTargetId, roomParticipants],
  );

  return {
    roomParticipants,
    livingParticipantPokemonCount,
    defaultRewardTargets,
    effectiveRewardTargetIds,
    validReqTargetIds,
    allRoomPlayerIds,
    effectiveTickTargetIds,
    effectiveAwardTargetId,
  };
}

export function useMasterTabController(data: GameData) {
  const defenseMode = useGameStore((s) => s.defenseMode);
  const localWeather = useGameStore((s) => s.weather);
  const localSceneClock = useGameStore((s) => s.sceneClock);
  const rawTrainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const wildRoster = useGameStore((s) => s.wildRoster);
  const npcRoster = useGameStore((s) => s.npcRoster);
  const localArena = useGameStore((s) => s.arena);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const setRoomDialogOpen = useGameStore((s) => s.setRoomDialogOpen);
  const addWildPokemon = useGameStore((s) => s.addWildPokemon);
  const removeWildPokemon = useGameStore((s) => s.removeWildPokemon);
  const sendWildToArenaAsDefender = useGameStore(
    (s) => s.sendWildToArenaAsDefender,
  );
  const saveNpcTrainer = useGameStore((s) => s.saveNpcTrainer);
  const removeNpcTrainer = useGameStore((s) => s.removeNpcTrainer);
  const updateSceneClock = useGameStore((s) => s.updateSceneClock);
  const appendCombatLog = useGameStore((s) => s.appendCombatLog);
  const localBox = useGameStore((s) => s.box);
  const localActiveMasterRequest = useGameStore((s) => s.activeMasterRequest);
  const sendMasterRequest = useGameStore((s) => s.sendMasterRequest);
  const clearMasterRequest = useGameStore((s) => s.clearMasterRequest);
  const localExtendedCheck = useGameStore((s) => s.extendedCheck);
  const localCampaignJournal = useGameStore((s) => s.campaignJournal);
  const localLastNewDayReport = useGameStore((s) => s.lastNewDayReport);
  const clearLocalExtendedCheck = useGameStore(
    (s) => s.clearLocalExtendedCheck,
  );
  const awardLocalBadge = useGameStore((s) => s.awardLocalBadge);
  const awardLocalRibbon = useGameStore((s) => s.awardLocalRibbon);
  const saveLocalCampaignJournal = useGameStore(
    (s) => s.saveLocalCampaignJournal,
  );
  const patchMasterBattleOptions = useGameStore(
    (s) => s.patchMasterBattleOptions,
  );

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomRole = useRoomStore((s) => s.role);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomDefenseMode = useRoomStore((s) => s.roomDoc?.defenseMode);
  const roomWeather = useRoomStore((s) => s.roomDoc?.weather);
  const roomSceneClock = useRoomStore((s) => s.roomDoc?.sceneClock);
  const roomLockManualPokedexAdd = useRoomStore(
    (s) => s.roomDoc?.arena?.lockManualPokedexAdd,
  );
  const roomBattleStatus = useRoomStore((s) => s.roomDoc?.arena?.battleStatus);
  const roomWildRoster = useRoomStore((s) => s.roomDoc?.wildRoster);
  const roomNpcRoster = useRoomStore((s) => s.roomDoc?.npcRoster);
  const roomMasterRequest = useRoomStore((s) => s.roomDoc?.masterRequest);
  const roomExtendedCheck = useRoomStore((s) => s.roomDoc?.extendedCheck);
  const roomCampaignJournal = useRoomStore((s) => s.roomDoc?.campaignJournal);
  const roomLastNewDayReport = useRoomStore((s) => s.roomDoc?.lastNewDayReport);
  const roomParticipantsCount = useRoomStore((s) =>
    s.roomDoc?.players ? Object.keys(s.roomDoc.players).length : 0,
  );
  const roomHideEnemyDetails = useRoomStore((s) => s.roomDoc?.hideEnemyDetails);
  const addRoomWild = useRoomStore((s) => s.addRoomWild);
  const saveRoomWildBatch = useRoomStore((s) => s.saveRoomWildBatch);
  const removeRoomWild = useRoomStore((s) => s.removeRoomWild);
  const sendRoomWildToArena = useRoomStore((s) => s.sendRoomWildToArena);
  const setRoomBattleFormation = useRoomStore((s) => s.setRoomBattleFormation);
  const setRoomAttacker = useRoomStore((s) => s.setRoomAttacker);
  const setRoomDefender = useRoomStore((s) => s.setRoomDefender);
  const updateRoomPokemon = useRoomStore((s) => s.updateRoomPokemon);
  const setRoomHideEnemyDetails = useRoomStore(
    (s) => s.setRoomHideEnemyDetails,
  );
  const setRoomSceneClock = useRoomStore((s) => s.setRoomSceneClock);
  const grantRoomPlayerReward = useRoomStore((s) => s.grantRoomPlayerReward);
  const grantRoomGroupReward = useRoomStore((s) => s.grantRoomGroupReward);
  const runRoomGroupRest = useRoomStore((s) => s.runRoomGroupRest);
  const saveRoomNpcTrainer = useRoomStore((s) => s.saveRoomNpcTrainer);
  const removeRoomNpcTrainer = useRoomStore((s) => s.removeRoomNpcTrainer);
  const tradeRoomItem = useRoomStore((s) => s.tradeRoomItem);
  const tradeRoomMoney = useRoomStore((s) => s.tradeRoomMoney);
  const tradeRoomPokemon = useRoomStore((s) => s.tradeRoomPokemon);
  const appendRoomLog = useRoomStore((s) => s.appendRoomLog);
  const sendRoomMasterRequest = useRoomStore((s) => s.sendRoomMasterRequest);
  const clearRoomMasterRequest = useRoomStore((s) => s.clearRoomMasterRequest);
  const runRoomManualNewDayTick = useRoomStore(
    (s) => s.runRoomManualNewDayTick,
  );
  const applyRoomPokemonCenterHeal = useRoomStore(
    (s) => s.applyRoomPokemonCenterHeal,
  );
  const startRoomExtendedCheck = useRoomStore((s) => s.startRoomExtendedCheck);
  const submitRoomExtendedCheckContribution = useRoomStore(
    (s) => s.submitRoomExtendedCheckContribution,
  );
  const advanceRoomExtendedCheckRound = useRoomStore(
    (s) => s.advanceRoomExtendedCheckRound,
  );
  const closeRoomExtendedCheck = useRoomStore((s) => s.closeRoomExtendedCheck);
  const clearRoomExtendedCheck = useRoomStore((s) => s.clearRoomExtendedCheck);
  const awardRoomPlayersBadge = useRoomStore((s) => s.awardRoomPlayersBadge);
  const awardRoomPlayersRibbon = useRoomStore((s) => s.awardRoomPlayersRibbon);
  const addRoomEggs = useRoomStore((s) => s.addRoomEggs);
  const saveRoomCampaignJournal = useRoomStore(
    (s) => s.saveRoomCampaignJournal,
  );
  const exportRoomSnapshot = useRoomStore(
    (s) => s.exportRoomSnapshot,
  );
  const restoreRoomFromSnapshot = useRoomStore(
    (s) => s.restoreRoomFromSnapshot,
  );
  const giftRoomPokemonToPlayer = useRoomStore(
    (s) => s.giftRoomPokemonToPlayer,
  );
  const patchRoomMasterBattleOptions = useRoomStore(
    (s) => s.patchRoomMasterBattleOptions,
  );
  const masterUpdateRoomPlayerTrainer = useRoomStore(
    (s) => s.masterUpdateRoomPlayerTrainer,
  );

  const isLive = Boolean(
    roomCode &&
      hasRoomDoc &&
      roomRole === 'master' &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const liveScopeKey = isLive && roomCode ? roomCode : null;
  const roomScopeKey = liveScopeKey ?? '__local__';
  const activeDefenseMode =
    isLive && roomDefenseMode ? roomDefenseMode : defenseMode;
  const activeWeather = isLive && roomWeather ? roomWeather : localWeather;
  const activeSceneClock = useMemo(
    () =>
      isLive
        ? normalizeSceneClock(roomSceneClock)
        : normalizeSceneClock(localSceneClock),
    [isLive, roomSceneClock, localSceneClock],
  );
  const lockManualPokedexAdd = isLive
    ? Boolean(roomLockManualPokedexAdd)
    : normalizeMasterBattleOptions(localArena).lockManualPokedexAdd;
  const activeBattleStatus: ArenaState['battleStatus'] = isLive
    ? (roomBattleStatus ?? 'idle')
    : (localArena.battleStatus ?? 'idle');
  const getCurrentArena = (): ArenaState =>
    isLive ? (useRoomStore.getState().roomDoc?.arena ?? localArena) : localArena;
  const getLiveRoomPlayers = (): Record<string, RoomPlayerEntry> | undefined =>
    isLive ? useRoomStore.getState().roomDoc?.players : undefined;
  const getLiveParticipants = (): RoomPlayerEntry[] =>
    sortRoomParticipants(getLiveRoomPlayers());
  const activeWildRoster = isLive
    ? (roomWildRoster ?? EMPTY_WILD_ROSTER)
    : wildRoster;
  const activeNpcRoster = isLive
    ? (roomNpcRoster ?? EMPTY_NPC_ROSTER)
    : npcRoster;
  const activeMasterRequest: MasterActionRequest | null = isLive
    ? (roomMasterRequest ?? null)
    : localActiveMasterRequest;
  const activeExtendedCheck: ExtendedCheckState | null = isLive
    ? (roomExtendedCheck ?? null)
    : localExtendedCheck;
  const activeCampaignJournal: CampaignJournalState = useMemo(
    () =>
      isLive
        ? normalizeCampaignJournalState(roomCampaignJournal)
        : normalizeCampaignJournalState(localCampaignJournal),
    [isLive, roomCampaignJournal, localCampaignJournal],
  );
  const activeLastNewDayReport: ManualNewDayReport | null = isLive
    ? (roomLastNewDayReport ?? null)
    : localLastNewDayReport;
  const localTrainer = useMemo(() => normalizeTrainer(rawTrainer), [rawTrainer]);

  // Blocco 3.0-J: Tick Manuale Nuovo Giorno & Centro Pokémon di Gruppo
  const [newDayPanelOpen, setNewDayPanelOpen] = useState<boolean>(false);
  const [dayAdvanceMode, setDayAdvanceMode] = useState<
    'mechanical' | 'narrative'
  >('mechanical');
  const [tickOptions, setTickOptions] = useState<ManualNewDayOptions>(() => ({
    ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
  }));
  const [tickSelectedPlayerIds, setTickSelectedPlayerIds] = useState<
    string[] | null
  >(null);
  const [daycareSelectionState, setDaycareSelectionState] = useState<{
    scopeKey: string;
    byPlayer: Record<string, string[]>;
  }>(() => ({ scopeKey: '__local__', byPlayer: {} }));
  const [localDaycareIds, setLocalDaycareIds] = useState<string[]>([]);
  const liveDaycareByPlayer =
    daycareSelectionState.scopeKey === roomScopeKey
      ? daycareSelectionState.byPlayer
      : EMPTY_DAYCARE_BY_PLAYER;
  const [pokeCenterIncludePcBox, setPokeCenterIncludePcBox] =
    useState<boolean>(true);
  const [pokeCenterRechargeKeyStone, setPokeCenterRechargeKeyStone] =
    useState<boolean>(true);
  const [pokeCenterMasterOverride, setPokeCenterMasterOverride] =
    useState<boolean>(false);
  const [tickBusy, setTickBusy] = useState<boolean>(false);

  // Blocco 3.0-J: Medaglie, Fiocchi & Uova (1-clic)
  const [awardTargetId, setAwardTargetId] = useState<string>('all');
  const [badgeNameInput, setBadgeNameInput] = useState<string>('');
  const [ribbonNameInput, setRibbonNameInput] = useState<string>('');
  const [eggPanelOpen, setEggPanelOpen] = useState<boolean>(false);
  const [eggLabelInput, setEggLabelInput] = useState<string>('Uovo Misterioso');
  const [eggSpeciesId, setEggSpeciesId] = useState<string>('');
  const [eggDaysInput, setEggDaysInput] = useState<number>(5);

  // Blocco 3.0-J: Prove Estese di Gruppo Live
  const [extCheckPanelOpen, setExtCheckPanelOpen] = useState<boolean>(true);
  const [extTitle, setExtTitle] = useState<string>('');
  const [extDescription, setExtDescription] = useState<string>('');
  const [extTargetSuccesses, setExtTargetSuccesses] = useState<number>(6);
  const [extMaxRounds, setExtMaxRounds] = useState<string>('');
  const [extSuggestedAttr, setExtSuggestedAttr] = useState<string>('');
  const [extSuggestedSkill, setExtSuggestedSkill] = useState<string>('');

  // Blocco 3.0-J: Diario & Bacheca di Sessione Condivisa
  const [pinnedDraftState, setPinnedDraftState] = useState<{
    scopeKey: string;
    value: string | null;
  }>(() => ({ scopeKey: '__local__', value: null }));
  const pinnedDraft =
    pinnedDraftState.scopeKey === roomScopeKey ? pinnedDraftState.value : null;
  const setPinnedDraft = useCallback(
    (value: string | null) => {
      setPinnedDraftState({ scopeKey: roomScopeKey, value });
    },
    [roomScopeKey],
  );
  const [newObjectiveText, setNewObjectiveText] = useState<string>('');
  const [newEntryTitle, setNewEntryTitle] = useState<string>('');
  const [newEntryCategory, setNewEntryCategory] =
    useState<CampaignJournalEntry['category']>('note');
  const [newEntryBody, setNewEntryBody] = useState<string>('');

  // Blocco 3.0-J: Snapshot JSON Stanza Live (scope-keyed su roomCode — P7-M05)
  const [snapshotStatusState, setSnapshotStatusState] = useState<{
    scopeKey: string | null;
    msg: { kind: 'ok' | 'warn' | 'error'; text: string } | null;
  }>({ scopeKey: null, msg: null });
  const snapshotStatusMsg =
    liveScopeKey !== null && snapshotStatusState.scopeKey === liveScopeKey
      ? snapshotStatusState.msg
      : null;
  const setSnapshotStatusMsg = useCallback(
    (
      msg: { kind: 'ok' | 'warn' | 'error'; text: string } | null,
      explicitScope?: string | null,
    ) => {
      setSnapshotStatusState({
        scopeKey: explicitScope !== undefined ? explicitScope : liveScopeKey,
        msg,
      });
    },
    [liveScopeKey],
  );
  const [pendingSnapshotState, setPendingSnapshotState] = useState<{
    scopeKey: string | null;
    data: {
      rawJson: string;
      snapshot: LiveRoomCampaignSnapshot;
    } | null;
  }>({ scopeKey: null, data: null });
  const pendingSnapshot =
    liveScopeKey !== null && pendingSnapshotState.scopeKey === liveScopeKey
      ? pendingSnapshotState.data
      : null;
  const setPendingSnapshot = useCallback(
    (
      data: {
        rawJson: string;
        snapshot: LiveRoomCampaignSnapshot;
      } | null,
      explicitScope?: string | null,
    ) => {
      setPendingSnapshotState({
        scopeKey: explicitScope !== undefined ? explicitScope : liveScopeKey,
        data,
      });
    },
    [liveScopeKey],
  );
  const [snapshotExporting, setSnapshotExporting] = useState<boolean>(false);
  const [snapshotRestoring, setSnapshotRestoring] = useState<boolean>(false);

  const [rewardItemId, setRewardItemId] = useState<string>(
    data.items[0]?.id ?? 'poke-ball',
  );
  const tabIdPrefix = useId();
  const handleTabListKeyDown = useCallback(
    <T extends string>(
      e: React.KeyboardEvent<HTMLButtonElement>,
      group: string,
      tabs: readonly T[],
      current: T,
      onSelect: (next: T) => void,
    ) => {
      const idx = tabs.indexOf(current);
      if (idx < 0) return;
      let nextIdx: number | null = null;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft')
        nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      if (nextIdx === null) return;
      e.preventDefault();
      const nextTab = tabs[nextIdx];
      if (nextTab === undefined) return;
      onSelect(nextTab);
      const nextEl = document.getElementById(
        `${tabIdPrefix}-${group}-tab-${nextTab}`,
      );
      nextEl?.focus();
    },
    [tabIdPrefix],
  );
  const [rewardItemQty, setRewardItemQty] = useState<number>(1);
  const [groupMoneyDraft, setGroupMoneyDraft] = useState<string>('500');
  const parsedGroupMoneyDelta = (() => {
    const n = Number.parseInt(groupMoneyDraft.trim(), 10);
    return Number.isFinite(n) ? n : 0;
  })();
  const [groupTpDelta, setGroupTpDelta] = useState<number>(1);
  const [selectedRewardPlayerIds, setSelectedRewardPlayerIds] = useState<
    string[] | null
  >(null);
  const [consumeRestFood, setConsumeRestFood] = useState<boolean>(true);
  const [sceneReminders, setSceneReminders] = useState<
    NarrativeAbilityReminder[]
  >([]);
  const [masterToast, setMasterToast] = useState<{
    kind: 'ok' | 'error';
    text: string;
  } | null>(null);
  const showMasterToast = useCallback(
    (text: string, kind: 'ok' | 'error' = 'ok') => {
      setMasterToast({ kind, text });
    },
    [setMasterToast],
  );
  useEffect(() => {
    if (!masterToast || masterToast.kind === 'error') return undefined;
    const timer = setTimeout(() => {
      setMasterToast(null);
    }, MASTER_TOAST_AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [masterToast]);
  const getLiveError = useCallback(
    (fallback: string): string =>
      useRoomStore.getState().errorMessage ?? fallback,
    [],
  );

  // P7-M02: Lock in-flight per azione asincrona Live
  const busyActionsRef = useRef<Set<string>>(new Set());
  const [busyActions, setBusyActions] = useState<Set<string>>(() => new Set());
  const isActionBusy = useCallback(
    (key: string): boolean => busyActions.has(key),
    [busyActions],
  );
  const runBusyAction = useCallback(
    async <T,>(key: string, fn: () => Promise<T>): Promise<T | undefined> => {
      if (busyActionsRef.current.has(key)) return undefined;
      busyActionsRef.current.add(key);
      setBusyActions(new Set(busyActionsRef.current));
      try {
        return await fn();
      } finally {
        busyActionsRef.current.delete(key);
        setBusyActions(new Set(busyActionsRef.current));
      }
    },
    [],
  );

  // Blocco 2A (alpha-1.2.S): Richiedi Azione / Tiro ai giocatori
  const [reqTargetMode, setReqTargetMode] = useState<'all' | 'custom'>('all');
  const [reqTargetIds, setReqTargetIds] = useState<string[]>([]);
  const [reqSubject, setReqSubject] = useState<MasterRequestSubject>('pokemon');
  const [reqReason, setReqReason] = useState<string>('');
  const [reqAttr, setReqAttr] = useState<AttributeOrTraitKey>('insight');
  const [reqSkill, setReqSkill] = useState<SkillKey | ''>('alert');
  const [reqModifierDraft, setReqModifierDraft] = useState<string>('0');
  const parsedReqModifier = (() => {
    const n = Number.parseInt(reqModifierDraft.trim(), 10);
    if (!Number.isFinite(n)) return 0;
    return Math.max(-6, Math.min(6, n));
  })();
  const [reqOpposed, setReqOpposed] = useState<boolean>(false);
  const [reqOpposedLabel, setReqOpposedLabel] = useState<string>('');
  const [reqItemId, setReqItemId] = useState<string>('');

  // Blocco 4 state: Habitat, Horde, NPC Roster, Secret Rolls, Live Trade
  const [selectedHabitat, setSelectedHabitat] = useState<HabitatId>('forest');
  const [hordeCount, setHordeCount] = useState<number>(3);
  const [npcName, setNpcName] = useState('');
  const [npcAvatarUrl, setNpcAvatarUrl] = useState('');
  const [npcTitle, setNpcTitle] = useState('Capopalestra');
  const [npcRank, setNpcRank] = useState<RankId>('standard');
  const [npcNotes, setNpcNotes] = useState('');
  const [editingNpcId, setEditingNpcId] = useState<string | null>(null);
  const [npcDraftTeam, setNpcDraftTeam] = useState<PokemonInstance[]>([]);
  const [npcInlineAdderFocusNonce, setNpcInlineAdderFocusNonce] = useState(0);
  const [secretLabel, setSecretLabel] = useState('');
  const [secretPool, setSecretPool] = useState<number>(4);
  const [secretRolls, setSecretRolls] = useState<SecretRollEntry[]>([]);
  const [tradeFromId, setTradeFromId] = useState<string>('');
  const [tradeToId, setTradeToId] = useState<string>('');
  const [tradeItemId, setTradeItemId] = useState<string>(
    data.items[0]?.id ?? 'poke-ball',
  );
  const [tradeItemQty, setTradeItemQty] = useState<number>(1);
  const [tradeMoneyAmount, setTradeMoneyAmount] = useState<number>(200);
  const [tradePkmnAId, setTradePkmnAId] = useState<string>('');
  const [tradePkmnBId, setTradePkmnBId] = useState<string>('');

  // Blocco 3.1-D: 5 Tendine tematiche (giocatori aperta in Live, scena e selvatici offline) & Sotto-tab
  const [openAccordions, setOpenAccordions] = useState<
    Record<MasterAccordionId, boolean>
  >(() => ({
    scene: !isLive,
    wild: !isLive,
    npc: false,
    toolkit: false,
    players: isLive,
  }));
  const [sceneSubTab, setSceneSubTab] = useState<SceneSubTab>('clock');
  const [wildSubTab, setWildSubTab] = useState<WildSubTab>('manual');
  const [npcSubTab, setNpcSubTab] = useState<NpcSubTab>('roster');
  const [toolkitSubTab, setToolkitSubTab] = useState<ToolkitSubTab>('requests');
  const [playersSubTab, setPlayersSubTab] = useState<PlayersSubTab>('roster');
  const [highlightedAccordion, setHighlightedAccordion] =
    useState<MasterAccordionId | null>(null);
  const accordionRefs = useRef<
    Record<MasterAccordionId, HTMLDivElement | null>
  >({
    scene: null,
    wild: null,
    npc: null,
    toolkit: null,
    players: null,
  });
  const setAccordionRef = useCallback(
    (id: MasterAccordionId, el: HTMLDivElement | null) => {
      accordionRefs.current[id] = el;
    },
    [],
  );

  // Blocco 3.1-D: Modale Ispezione/Modifica Giocatori Master (scope-keyed — P7-M05)
  const [inspectorTargetState, setInspectorTargetState] = useState<{
    scopeKey: string | null;
    target: {
      playerId: string;
      initialTab: MasterInspectorTab;
      initialPokemonKey?: string | null;
    } | null;
  }>({ scopeKey: null, target: null });
  const inspectorTargetPlayerId =
    liveScopeKey !== null && inspectorTargetState.scopeKey === liveScopeKey
      ? (inspectorTargetState.target?.playerId ?? null)
      : null;
  const inspectedPlayer = useRoomStore((s) =>
    inspectorTargetPlayerId
      ? (s.roomDoc?.players?.[inspectorTargetPlayerId] ?? null)
      : null,
  );
  const inspectorTarget =
    inspectorTargetPlayerId && inspectedPlayer
      ? inspectorTargetState.target
      : null;
  const setInspectorTarget = useCallback(
    (
      target: {
        playerId: string;
        initialTab: MasterInspectorTab;
        initialPokemonKey?: string | null;
      } | null,
    ) => {
      setPendingInspectorPokemonKey(
        target?.initialPokemonKey
          ? { playerId: target.playerId, key: target.initialPokemonKey }
          : null,
      );
      setInspectorTargetState({
        scopeKey: liveScopeKey,
        target,
      });
    },
    [liveScopeKey],
  );

  // Toolkit Rapido Master (alpha-1.1.S Blocco 4): 3 micro-generatori
  const [quickNpcCat, setQuickNpcCat] = useState<QuickNpcCategory>('any');
  const [quickNpcResult, setQuickNpcResult] = useState<QuickNpcProfile | null>(
    null,
  );
  const [travelEnvFilter, setTravelEnvFilter] = useState<
    SceneEnvironmentId | 'any'
  >('any');
  const [travelResult, setTravelResult] = useState<TravelComplication | null>(
    null,
  );
  const [lootRank, setLootRank] = useState<RankId>('rookie');
  const [lootResult, setLootResult] = useState<QuickLootResult | null>(null);

  const initialSpecies = data.speciesMap?.pidgey ?? data.pokedex?.[0] ?? null;
  const [speciesId, setSpeciesId] = useState<string>(initialSpecies?.id ?? '');
  const [rank, setRank] = useState<RankId>(
    initialSpecies?.suggestedRank ?? 'starter',
  );
  const [archetype, setArchetype] = useState<WildArchetype>('balanced');
  const [nickname, setNickname] = useState('');
  const [isAlpha, setIsAlpha] = useState(false);
  const [specialWildTag, setSpecialWildTag] = useState<
    'none' | 'boss' | 'shadow' | 'uncatchable'
  >('none');

  // Blocco 3.1-D: Regala Pokémon
  const [giftTargetPlayerId, setGiftTargetPlayerId] = useState<string>('');
  const [giftSpeciesId, setGiftSpeciesId] = useState<string>(
    data.speciesMap?.bulbasaur?.id ?? initialSpecies?.id ?? '',
  );
  const [giftRank, setGiftRank] = useState<RankId>('starter');
  const [giftNickname, setGiftNickname] = useState<string>('');
  const [giftSourceLabel, setGiftSourceLabel] = useState<string>('');
  const [giftBusy, setGiftBusy] = useState<boolean>(false);

  const toggleAccordion = useCallback((id: MasterAccordionId) => {
    setOpenAccordions((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const expandAllAccordions = useCallback(() => {
    setOpenAccordions({
      scene: true,
      wild: true,
      npc: true,
      toolkit: true,
      players: true,
    });
  }, []);

  const collapseAllAccordions = useCallback(() => {
    setOpenAccordions({
      scene: false,
      wild: false,
      npc: false,
      toolkit: false,
      players: false,
    });
  }, []);

  const pendingMasterSection = useGameStore((s) => s.pendingMasterSection);
  const setPendingMasterSection = useGameStore(
    (s) => s.setPendingMasterSection,
  );
  const sectionHighlightTimerRef = useRef<number | null>(null);

  const openMasterSection = useCallback((section: string | undefined) => {
    let targetAccordion: MasterAccordionId | null = null;
    if (section === 'scene') {
      targetAccordion = 'scene';
      setSceneSubTab('clock');
    } else if (section === 'journal') {
      targetAccordion = 'scene';
      setSceneSubTab('journal');
    } else if (section === 'encounters') {
      targetAccordion = 'wild';
      setWildSubTab('manual');
    } else if (section === 'npc') {
      targetAccordion = 'npc';
      setNpcSubTab('roster');
    } else if (section === 'npc-editor') {
      targetAccordion = 'npc';
      setNpcSubTab('editor');
    } else if (section === 'requests') {
      targetAccordion = 'toolkit';
      setToolkitSubTab('requests');
    } else if (section === 'players') {
      targetAccordion = 'players';
      setPlayersSubTab('roster');
    } else if (section === 'rewards') {
      targetAccordion = 'players';
      setPlayersSubTab('rewards');
    }
    if (!targetAccordion) return;
    const accId = targetAccordion;
    setOpenAccordions((prev) => ({ ...prev, [accId]: true }));
    setHighlightedAccordion(accId);
    if (sectionHighlightTimerRef.current !== null) {
      window.clearTimeout(sectionHighlightTimerRef.current);
    }
    sectionHighlightTimerRef.current = window.setTimeout(() => {
      setHighlightedAccordion((curr) => (curr === accId ? null : curr));
      sectionHighlightTimerRef.current = null;
    }, 2400);
    window.requestAnimationFrame(() => {
      accordionRefs.current[accId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }, [setNpcSubTab, setPlayersSubTab, setSceneSubTab, setToolkitSubTab, setWildSubTab]);

  useEffect(() => {
    const handleMasterSection = (ev: Event) => {
      const detail = (ev as CustomEvent<MasterSectionEventDetail>).detail;
      openMasterSection(detail?.section);
    };

    window.addEventListener(MASTER_SECTION_EVENT, handleMasterSection);
    return () => {
      window.removeEventListener(MASTER_SECTION_EVENT, handleMasterSection);
      if (sectionHighlightTimerRef.current !== null) {
        window.clearTimeout(sectionHighlightTimerRef.current);
        sectionHighlightTimerRef.current = null;
      }
    };
  }, [openMasterSection]);

  useEffect(() => {
    if (!pendingMasterSection) return;
    const section = pendingMasterSection;
    const rafId = window.requestAnimationFrame(() => {
      openMasterSection(section);
      setPendingMasterSection(null);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [openMasterSection, pendingMasterSection, setPendingMasterSection]);

  const [preview, setPreview] = useState<PokemonInstance | null>(() =>
    initialSpecies
      ? generateWildPokemon(
          initialSpecies,
          initialSpecies.suggestedRank ?? 'starter',
          data.movesMap,
          { defenseMode: activeDefenseMode },
        )
      : null,
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleGenerate = useStableCallback(async (e?: React.FormEvent) => {
    e?.preventDefault();
    const coreSp = data.speciesMap[speciesId];
    if (!coreSp) {
      showMasterToast('Nessuna specie disponibile nel Pokédex.', 'error');
      return;
    }
    let sp = coreSp;
    try {
      const details = await ensureSpeciesDetails([coreSp.id]);
      sp = resolveSpeciesWithDetails(coreSp, details);
    } catch {
      // Fall back to core data if details fetch fails
    }
    const generated = generateWildPokemon(sp, rank, data.movesMap, {
      archetype,
      nickname,
      isAlpha,
      defenseMode: activeDefenseMode,
    });
    setPreview({
      ...generated,
      specialWildTag,
    });
    setSavedNotice(null);
  });

  const handleSaveWild = useStableCallback(async (pokemon: PokemonInstance): Promise<boolean> => {
    const res = await runBusyAction(`wild-save:${pokemon.instanceId}`, async () => {
      if (isLive) {
        const ok = await addRoomWild(pokemon);
        if (!ok) {
          showMasterToast(
            getLiveError(`Impossibile salvare ${pokemon.nickname} nella stanza.`),
            'error',
          );
          return false;
        }
        setSavedNotice(
          `${pokemon.nickname} salvato negli Incontri della Stanza ${roomCode}.`,
        );
        return true;
      }
      addWildPokemon(pokemon);
      setSavedNotice(`${pokemon.nickname} salvato negli Incontri.`);
      return true;
    });
    return res ?? false;
  });

  const sendWildToArenaCore = useStableCallback(async (
    pokemon: PokemonInstance,
    explicitNpcTrainerId?: string | null,
    wildBatchToSave?: readonly PokemonInstance[],
  ): Promise<boolean> => {
    const resolvedNpc =
      (explicitNpcTrainerId
        ? activeNpcRoster.find((n) => n.id === explicitNpcTrainerId)
        : undefined) ??
      findNpcTrainerForPokemon(
        activeNpcRoster,
        pokemon.instanceId,
        getCurrentArena().activeNpcTrainerId,
      );

    if (isLive) {
      const sent = await sendRoomWildToArena(
        pokemon,
        wildBatchToSave?.length || resolvedNpc
          ? {
              ...(wildBatchToSave && wildBatchToSave.length > 0
                ? { wildBatch: wildBatchToSave }
                : {}),
              ...(resolvedNpc
                ? {
                    npcReplacement: {
                      npcTrainerId: resolvedNpc.id,
                      nextPokemonId: pokemon.instanceId,
                      slot: 'defender',
                      updatedNextPokemon: pokemon,
                    },
                  }
                : {}),
            }
          : undefined,
      );
      if (!sent) {
        showMasterToast(
          getLiveError(
            resolvedNpc
              ? `Impossibile associare il PNG ${resolvedNpc.name} in Arena.`
              : `Impossibile inviare ${pokemon.nickname} in Arena.`,
          ),
          'error',
        );
        return false;
      }
      setActiveTab('arena');
      return true;
    }

    if (wildBatchToSave && wildBatchToSave.length > 0) {
      const saved = await saveWildBatch(wildBatchToSave);
      if (!saved) return false;
    }
    sendWildToArenaAsDefender(pokemon);
    if (resolvedNpc) {
      deployNpcReplacement({
        npcTrainerId: resolvedNpc.id,
        nextPokemonId: pokemon.instanceId,
        slot: 'defender',
        updatedNextPokemon: pokemon,
      });
    }
    return true;
  });

  const handleSendWildToArena = useStableCallback(async (
    pokemon: PokemonInstance,
    explicitNpcTrainerId?: string | null,
  ): Promise<boolean> => {
    const res = await runBusyAction(
      `wild-arena:${pokemon.instanceId}`,
      async () => sendWildToArenaCore(pokemon, explicitNpcTrainerId),
    );
    return res ?? false;
  });

  const handleDeleteWild = useStableCallback(async (instanceId: string) => {
    await runBusyAction(`wild-del:${instanceId}`, async () => {
      if (isLive) {
        const ok = await removeRoomWild(instanceId);
        if (!ok) {
          showMasterToast(
            getLiveError('Impossibile eliminare il Pokémon selvatico.'),
            'error',
          );
        }
      } else {
        removeWildPokemon(instanceId);
      }
    });
  });

  const previewSpeciesId = preview?.speciesId ?? null;
  const previewSpeciesDetails = useSpeciesDetails(previewSpeciesId);

  useEffect(() => {
    if (!previewSpeciesId) return;
    if (areSpeciesDetailsLoaded([previewSpeciesId])) return;
    let active = true;
    void ensureSpeciesDetails([previewSpeciesId]).catch(() => {
      if (!active) return;
      // Keep core species fallback if details fetch fails
    });
    return () => {
      active = false;
    };
  }, [previewSpeciesId]);

  const previewSpecies = useMemo(() => {
    if (!preview) return undefined;
    const coreSp = data.speciesMap[preview.speciesId];
    if (!coreSp) return undefined;
    return previewSpeciesDetails
      ? resolveSpeciesWithDetails(coreSp, {
          [coreSp.id]: previewSpeciesDetails,
        })
      : resolveSpeciesWithDetails(coreSp);
  }, [preview, data.speciesMap, previewSpeciesDetails]);

  const handleRerollPreviewMoves = useStableCallback(async () => {
    if (!preview) return;
    const coreSp = data.speciesMap[preview.speciesId];
    if (!coreSp) return;
    let sp = resolveSpeciesWithDetails(coreSp);
    if (sp.learnset.length === 0 && !areSpeciesDetailsLoaded([coreSp.id])) {
      try {
        const details = await ensureSpeciesDetails([coreSp.id]);
        sp = resolveSpeciesWithDetails(coreSp, details);
      } catch {
        // Fall back to core species if details fetch fails
      }
    }
    const nextMoveIds = rerollWildMoves(preview, sp, data.movesMap);
    const targetInstanceId = preview.instanceId;
    setPreview((prev) =>
      prev && prev.instanceId === targetInstanceId
        ? { ...prev, knownMoveIds: nextMoveIds }
        : prev,
    );
    setSavedNotice(null);
  });

  const previewDerived = useMemo(
    () =>
      preview && previewSpecies
        ? calculateDerivedStats(preview, previewSpecies, activeDefenseMode)
        : null,
    [preview, previewSpecies, activeDefenseMode],
  );

  const {
    roomParticipants,
    livingParticipantPokemonCount,
    defaultRewardTargets,
    effectiveRewardTargetIds,
    validReqTargetIds,
    allRoomPlayerIds,
    effectiveTickTargetIds,
    effectiveAwardTargetId,
  } = useMasterParticipantDerivations({
    roomPlayers: undefined,
    isLive,
    team,
    selectedRewardPlayerIds,
    tickSelectedPlayerIds,
    reqTargetIds,
    awardTargetId,
  });

  const toMasterCombatantRef = (ownerId: string, instanceId: string): string =>
    isLive ? makeCombatantRef(ownerId, instanceId) : instanceId;

  const livingWildRoster = useMemo(
    () => activeWildRoster.filter((w) => w.currentHp > 0),
    [activeWildRoster],
  );

  const saveWildBatch = useStableCallback(async (
    pokemons: readonly PokemonInstance[],
  ): Promise<boolean> => {
    const deduped: PokemonInstance[] = [];
    const seen = new Set<string>();
    for (const pkmn of pokemons) {
      if (!pkmn?.instanceId || seen.has(pkmn.instanceId)) continue;
      seen.add(pkmn.instanceId);
      deduped.push(pkmn);
    }
    if (deduped.length === 0) return true;

    if (isLive) {
      const ok = await saveRoomWildBatch(deduped);
      if (!ok) {
        showMasterToast(
          getLiveError('Impossibile salvare il gruppo di incontri nella stanza.'),
          'error',
        );
        return false;
      }
      return true;
    }

    const existingIds = new Set(activeWildRoster.map((w) => w.instanceId));
    for (const pkmn of deduped) {
      if (existingIds.has(pkmn.instanceId)) continue;
      existingIds.add(pkmn.instanceId);
      addWildPokemon(pkmn);
    }
    return true;
  });

  const buildMasterCombatantsMap = (
    extraById?: Record<string, PokemonInstance>,
  ): Record<string, PokemonInstance> => {
    const map: Record<string, PokemonInstance> = {};
    if (isLive) {
      for (const p of getLiveParticipants()) {
        for (const pkmn of p.team ?? []) {
          map[makeCombatantRef(p.playerId, pkmn.instanceId)] = pkmn;
        }
      }
      for (const w of activeWildRoster) {
        map[makeCombatantRef('wild', w.instanceId)] = w;
      }
      for (const npc of activeNpcRoster) {
        for (const pkmn of npc.team ?? []) {
          const ref = makeCombatantRef('wild', pkmn.instanceId);
          if (!map[ref]) map[ref] = pkmn;
        }
      }
    } else {
      for (const pkmn of team) {
        map[pkmn.instanceId] = pkmn;
      }
      for (const w of activeWildRoster) {
        map[w.instanceId] = w;
      }
      for (const npc of activeNpcRoster) {
        for (const pkmn of npc.team ?? []) {
          if (!map[pkmn.instanceId]) map[pkmn.instanceId] = pkmn;
        }
      }
    }
    if (extraById) {
      Object.assign(map, extraById);
    }
    return map;
  };

  const resolveAutoAllyEntries = (
    combatantsById: Record<string, PokemonInstance>,
    targetCount = 2,
  ): Array<{ refId: string; pokemon: PokemonInstance; ownerId?: string }> => {
    const currentSides = resolveBattleSides(getCurrentArena());
    const chosen: Array<{
      refId: string;
      pokemon: PokemonInstance;
      ownerId?: string;
    }> = [];
    const chosenSet = new Set<string>();

    const pushEntry = (
      refId: string,
      pokemon: PokemonInstance | undefined,
      ownerId?: string,
    ) => {
      if (!pokemon || pokemon.currentHp <= 0) return;
      if (chosenSet.has(refId)) return;
      chosenSet.add(refId);
      chosen.push({ refId, pokemon, ownerId });
    };

    // 1. Mantieni gli alleati vivi già schierati in Arena
    for (const allyId of currentSides.allySideIds) {
      const pkmn = combatantsById[allyId];
      if (!pkmn || pkmn.currentHp <= 0) continue;
      let ownerId: string | undefined;
      if (isLive) {
        const sep = allyId.indexOf(':');
        ownerId = sep > 0 ? allyId.slice(0, sep) : undefined;
      }
      pushEntry(allyId, pkmn, ownerId);
    }

    // 2. Auto-completa fino a targetCount senza sovrascrivere chi è già schierato
    if (chosen.length < targetCount) {
      if (isLive) {
        const prioritizedPlayers = [...getLiveParticipants()].sort((a, b) => {
          if (a.role === 'player' && b.role !== 'player') return -1;
          if (b.role === 'player' && a.role !== 'player') return 1;
          return 0;
        });
        // Primo pass: 1° Pokémon vivo da ciascun giocatore
        for (const p of prioritizedPlayers) {
          if (chosen.length >= targetCount) break;
          const firstAlive = (p.team ?? []).find(
            (pkmn) =>
              pkmn.currentHp > 0 &&
              !chosenSet.has(makeCombatantRef(p.playerId, pkmn.instanceId)),
          );
          if (firstAlive) {
            pushEntry(
              makeCombatantRef(p.playerId, firstAlive.instanceId),
              firstAlive,
              p.playerId,
            );
          }
        }
        // Secondo pass: eventuali ulteriori Pokémon vivi dalla stessa squadra (es. giocatore singolo)
        if (chosen.length < targetCount) {
          for (const p of prioritizedPlayers) {
            for (const pkmn of p.team ?? []) {
              if (chosen.length >= targetCount) break;
              pushEntry(
                makeCombatantRef(p.playerId, pkmn.instanceId),
                pkmn,
                p.playerId,
              );
            }
            if (chosen.length >= targetCount) break;
          }
        }
      } else {
        for (const pkmn of team) {
          if (chosen.length >= targetCount) break;
          pushEntry(pkmn.instanceId, pkmn);
        }
      }
    }

    return chosen;
  };

  const buildTurnInputForMaster = (
    refId: string,
    pkmn: PokemonInstance,
    side: 'players' | 'foes',
    ownerId?: string,
    trainerId?: string,
  ): TurnTrackerCombatantInput => {
    const currentArena = getCurrentArena();
    const sp = data.speciesMap[pkmn.speciesId];
    const tailwindActive =
      side === 'players'
        ? (currentArena.battlefield?.attackerTailwindRounds ?? 0) > 0
        : (currentArena.battlefield?.defenderTailwindRounds ?? 0) > 0;
    const baseInitiative = sp
      ? calculateDerivedStats(pkmn, sp, activeDefenseMode, undefined, {
          tailwindActive,
          weather: activeWeather,
          terrain: currentArena.battlefield?.terrain,
        }).baseInitiative
      : 1;
    return {
      refId,
      ...(ownerId ? { ownerId } : {}),
      displayName: pkmn.nickname,
      side,
      baseInitiative,
      currentHp: pkmn.currentHp,
      entityKind: 'pokemon',
      ...(trainerId ? { trainerId } : {}),
    };
  };

  const deployMultiFormationToArena = useStableCallback(async (params: {
    foePokemons: PokemonInstance[];
    battleFormat: BattleFormat;
    npcTrainerId?: string | null;
    npcTrainerName?: string;
    logText?: string;
    toastText?: string;
    wildBatchToSave?: readonly PokemonInstance[];
  }): Promise<boolean> => {
    const {
      foePokemons,
      battleFormat,
      npcTrainerId,
      npcTrainerName,
      logText,
      toastText,
      wildBatchToSave,
    } = params;
    const dedupedFoes: PokemonInstance[] = [];
    const seenFoeIds = new Set<string>();
    for (const pkmn of foePokemons) {
      if (seenFoeIds.has(pkmn.instanceId)) continue;
      seenFoeIds.add(pkmn.instanceId);
      dedupedFoes.push(pkmn);
    }
    if (dedupedFoes.length === 0) return false;

    const foeEntries = dedupedFoes.map((pokemon) => ({
      refId: toMasterCombatantRef('wild', pokemon.instanceId),
      pokemon,
      ownerId: isLive ? 'wild' : undefined,
    }));

    const extraById: Record<string, PokemonInstance> = {};
    for (const entry of foeEntries) {
      extraById[entry.refId] = entry.pokemon;
    }
    const currentArena = getCurrentArena();
    const currentTurnTracker =
      currentArena.turnTracker ?? createDefaultTurnTracker(currentArena.round);
    const combatantsById = buildMasterCombatantsMap(extraById);
    const currentSides = resolveBattleSides(currentArena);
    const prevAllySet = new Set(currentSides.allySideIds);
    const allyEntries = resolveAutoAllyEntries(combatantsById, 2);

    const allySideIds = allyEntries.map((e) => e.refId);
    const foeSideIds = foeEntries.map((e) => e.refId);

    const allTurnInputs: TurnTrackerCombatantInput[] = [
      ...allyEntries.map((e) =>
        buildTurnInputForMaster(e.refId, e.pokemon, 'players', e.ownerId),
      ),
      ...foeEntries.map((e) =>
        buildTurnInputForMaster(
          e.refId,
          e.pokemon,
          'foes',
          e.ownerId,
          npcTrainerId ?? undefined,
        ),
      ),
    ];

    let nextTracker: TurnTrackerState;
    if (currentTurnTracker.active) {
      nextTracker = currentTurnTracker;
      for (const input of allTurnInputs) {
        nextTracker = upsertCombatantInTracker(nextTracker, input);
      }
    } else {
      nextTracker = rollTurnTrackerInitiatives(allTurnInputs, {
        round: currentArena.round || 1,
      });
    }

    const baseBattlefield: BattlefieldState = currentArena.battlefield ?? {
      terrain: 'none',
      attackerHazards: [],
      defenderHazards: [],
      attackerScreens: [],
      defenderScreens: [],
    };
    const nextSides = resolveBattleSides({
      attackerId: allySideIds[0] ?? null,
      defenderId: foeSideIds[0] ?? null,
      battlefield: syncBattlefieldSides(
        baseBattlefield,
        allySideIds,
        foeSideIds,
        battleFormat,
      ),
    });

    const newlyEnteringAllies = allyEntries.filter(
      (e) => !prevAllySet.has(e.refId),
    );
    const enteringCombatants: MultiEntryCombatantInput[] = [
      ...newlyEnteringAllies.map((e) => ({
        refId: e.refId,
        pokemon: e.pokemon,
        side: 'player' as const,
      })),
      ...foeEntries.map((e) => ({
        refId: e.refId,
        pokemon: e.pokemon,
        side: 'foe' as const,
      })),
    ];

    const newEntryPrompts = detectMultiEntryAbilities({
      enteringCombatants,
      sides: nextSides,
      combatantsById,
      speciesById: data.speciesMap,
      activeBattlefield: {
        terrain: baseBattlefield.terrain,
        weather: activeWeather,
      },
      itemsById: data.itemsMap,
    });

    const existingPrompts = currentArena.pendingEntryAbilities ?? [];
    const existingPromptIds = new Set(existingPrompts.map((p) => p.id));
    const mergedPrompts =
      newEntryPrompts.length > 0
        ? [
            ...existingPrompts,
            ...newEntryPrompts.filter((p) => !existingPromptIds.has(p.id)),
          ]
        : existingPrompts;

    const names = foeEntries.map((e) => e.pokemon.nickname).join(', ');
    const defaultLog = npcTrainerName
      ? `⚔️ Coppia 2v2 di ${npcTrainerName} schierata in Arena: ${foeEntries.map((e) => e.pokemon.nickname).join(' & ')}!`
      : `🐺 Orda (${foeEntries.length} nemici) schierata in Arena: ${names}!`;

    const payload: BattleFormationPayload = {
      allySideIds,
      foeSideIds,
      battleFormat,
      attackerId: allySideIds[0] ?? null,
      defenderId: foeSideIds[0] ?? null,
      activeNpcTrainerId: npcTrainerId ?? null,
      turnTracker: nextTracker,
      ...(mergedPrompts.length > 0
        ? { pendingEntryAbilities: mergedPrompts }
        : {}),
      logEntry: {
        kind: 'info',
        text: logText ?? defaultLog,
      },
      ...(wildBatchToSave && wildBatchToSave.length > 0
        ? { wildBatch: wildBatchToSave }
        : {}),
    };

    if (isLive && roomCode) {
      try {
        const nextArena = await setRoomBattleFormation(payload);
        if (!nextArena) {
          showMasterToast(
            getLiveError('Impossibile aggiornare la formazione in Arena.'),
            'error',
          );
          return false;
        }
      } catch (err) {
        showMasterToast(
          err instanceof Error
            ? err.message
            : getLiveError('Errore durante lo schieramento in Arena.'),
          'error',
        );
        return false;
      }
    } else {
      if (wildBatchToSave && wildBatchToSave.length > 0) {
        const saved = await saveWildBatch(wildBatchToSave);
        if (!saved) return false;
      }
      setArenaBattleFormation(payload);
    }

    showMasterToast(toastText ?? logText ?? defaultLog);
    setActiveTab('arena');
    return true;
  });

  const deployTwoAlliesToArena = useStableCallback(async (): Promise<void> => {
    await runBusyAction('deploy-two-allies', async () => {
      const combatantsById = buildMasterCombatantsMap();
      const allyEntries = resolveAutoAllyEntries(combatantsById, 2);
      if (allyEntries.length < 2) return;

      const currentArena = getCurrentArena();
      const currentSides = resolveBattleSides(currentArena);
      const allySideIds = allyEntries.map((e) => e.refId);
      const foeSideIds = currentSides.foeSideIds;
      const nextFormat: BattleFormat = foeSideIds.length >= 3 ? 'horde' : '2v2';
      const names = allyEntries.map((e) => e.pokemon.nickname).join(' & ');

      const payload: BattleFormationPayload = {
        allySideIds,
        foeSideIds,
        battleFormat: nextFormat,
        attackerId: allySideIds[0] ?? null,
        defenderId: foeSideIds[0] ?? currentArena.defenderId ?? null,
        logEntry: {
          kind: 'info',
          text: `🤝 Coppia alleata schierata (2v2): ${names}!`,
        },
      };

      if (isLive) {
        try {
          const nextArena = await setRoomBattleFormation(payload);
          if (!nextArena) {
            showMasterToast(
              getLiveError('Impossibile schierare la coppia alleata in Arena.'),
              'error',
            );
            return;
          }
        } catch (err) {
          showMasterToast(
            err instanceof Error
              ? err.message
              : getLiveError('Errore durante lo schieramento degli alleati.'),
            'error',
          );
          return;
        }
      } else {
        setArenaBattleFormation(payload);
      }
      showMasterToast(`🤝 Alleati 2v2 schierati: ${names}!`);
    });
  });

  const getLiveDefaultRewardTargets = (
    participants: RoomPlayerEntry[],
  ): string[] =>
    participants.some((p) => p.role === 'player')
      ? participants.filter((p) => p.role === 'player').map((p) => p.playerId)
      : participants.map((p) => p.playerId);

  const getLiveEffectiveRewardTargetIds = (): string[] => {
    const participants = getLiveParticipants();
    const defaults = getLiveDefaultRewardTargets(participants);
    return (selectedRewardPlayerIds ?? defaults).filter((id) =>
      participants.some((p) => p.playerId === id),
    );
  };

  const toggleRewardTarget = useStableCallback((playerId: string) => {
    const cur = getLiveEffectiveRewardTargetIds();
    const next = cur.includes(playerId)
      ? cur.filter((id) => id !== playerId)
      : [...cur, playerId];
    setSelectedRewardPlayerIds(next);
  });

  const toggleReqTarget = useStableCallback((playerId: string) => {
    setReqTargetMode('custom');
    setReqTargetIds((prev) =>
      prev.includes(playerId)
        ? prev.filter((id) => id !== playerId)
        : [...prev, playerId],
    );
  });

  const resolveReqTargets = useStableCallback((): MasterRequestTargets | null => {
    if (!isLive || reqTargetMode === 'all') return 'all';
    const participants = getLiveParticipants();
    const liveValidReqTargetIds = reqTargetIds.filter((id) =>
      participants.some((p) => p.playerId === id),
    );
    if (liveValidReqTargetIds.length === 0) {
      showMasterToast(
        'Seleziona almeno un giocatore destinatario oppure imposta "Tutti".',
        'error',
      );
      return null;
    }
    return liveValidReqTargetIds;
  });

  const handleSendMasterRequest = useStableCallback(async (input: MasterActionRequestInput) => {
    await runBusyAction('master-req-send', async () => {
      if (isLive) {
        const ok = await sendRoomMasterRequest(input);
        if (!ok) {
          showMasterToast(
            getLiveError('Impossibile inviare la richiesta ai giocatori.'),
            'error',
          );
          return;
        }
      } else {
        sendMasterRequest(input);
      }
      const targetLabel =
        input.targetPlayerIds === 'all'
          ? isLive
            ? 'tutti i giocatori'
            : localTrainer.name
          : `${input.targetPlayerIds.length} giocator${input.targetPlayerIds.length === 1 ? 'e' : 'i'}`;
      showMasterToast(`📣 Richiesta inviata a ${targetLabel}.`);
    });
  });

  const handleClearMasterRequest = useStableCallback(async () => {
    await runBusyAction('master-req-clear', async () => {
      if (isLive) {
        const ok = await clearRoomMasterRequest();
        if (!ok) {
          showMasterToast(
            getLiveError('Impossibile chiudere la richiesta Master.'),
            'error',
          );
          return;
        }
      } else {
        clearMasterRequest();
      }
      showMasterToast('Richiesta Master chiusa.');
    });
  });

  const activeRequestTargetCount = activeMasterRequest
    ? activeMasterRequest.targetPlayerIds === 'all'
      ? isLive
        ? defaultRewardTargets.length
        : 1
      : activeMasterRequest.targetPlayerIds.length
    : 0;

  const handleExecuteGroupReward = useStableCallback(async (reward: GroupRewardPayload) => {
    const parts: string[] = [];
    const mDelta = Math.trunc(reward.moneyDelta ?? 0);
    const tpDelta = Math.trunc(reward.tpDelta ?? 0);
    const iQty = Math.trunc(reward.itemQty ?? 0);

    if (mDelta !== 0) {
      parts.push(
        `${mDelta > 0 ? '+' : '−'}₽${Math.abs(mDelta).toLocaleString('it-IT')}`,
      );
    }
    if (tpDelta !== 0) {
      parts.push(`${tpDelta > 0 ? '+' : ''}${tpDelta} PA (squadra)`);
    }
    if (reward.itemId && iQty !== 0) {
      const itemName = data.itemsMap[reward.itemId]?.nameIt ?? reward.itemId;
      parts.push(`${iQty > 0 ? '+' : ''}${iQty}× ${itemName}`);
    }

    if (parts.length === 0) {
      showMasterToast('Imposta un valore diverso da 0 prima di applicare.', 'error');
      return;
    }

    await runBusyAction('group-reward', async () => {
      if (isLive) {
        const rewardTargetIds = getLiveEffectiveRewardTargetIds();
        if (rewardTargetIds.length === 0) {
          showMasterToast(
            'Seleziona almeno un partecipante destinatario.',
            'error',
          );
          return;
        }
        const res = await grantRoomGroupReward(rewardTargetIds, reward);
        if (res.affectedCount > 0) {
          const msg = `💰 [Master] ${parts.join(', ')} → ${res.affectedNames.join(', ')}.`;
          showMasterToast(msg);
          void appendRoomLog('info', msg);
        } else {
          showMasterToast(
            getLiveError('Nessun partecipante aggiornato.'),
            'error',
          );
        }
      } else {
        applyLocalGroupReward(reward);
        const msg = `💰 [Master Locale] ${parts.join(', ')} → ${localTrainer.name}.`;
        showMasterToast(msg);
        appendCombatLog('info', msg);
      }
    });
  });

  const collectNarrativeRoster = () => {
    if (isLive) {
      const liveParticipants = getLiveParticipants();
      if (liveParticipants.length > 0) {
        return liveParticipants.flatMap((p) =>
          (p.team ?? []).map((pokemon) => ({
            ownerName: p.trainerName,
            pokemon,
          })),
        );
      }
    }
    const latestGame = useGameStore.getState();
    return latestGame.team.map((pokemon) => ({
      ownerName: latestGame.trainer.name,
      pokemon,
    }));
  };

  const handleUpdateSceneClock = useStableCallback(async (
    nextClock: SceneClock,
    reminderEvent?: 'scene' | 'day',
    logPrefix?: string,
  ) => {
    await runBusyAction('scene-clock', async () => {
      if (isLive) {
        const ok = await setRoomSceneClock(nextClock);
        if (!ok) {
          showMasterToast(
            getLiveError('Impossibile aggiornare l’orologio di scena.'),
            'error',
          );
          return;
        }
      } else {
        updateSceneClock(nextClock);
      }

      if (reminderEvent) {
        const roster = collectNarrativeRoster();
        const reminders = getNarrativeAbilityReminders(
          roster,
          reminderEvent,
        );
        let pickupNotesIt: string[] = [];
        if (reminderEvent === 'scene') {
          const pickupRes = resolvePickupEndOfScene({
            team: roster.map((entry) => entry.pokemon),
            itemsMap: data?.itemsMap,
          });
          pickupNotesIt = pickupRes.notesIt;
          if (pickupRes.finds.length > 0) {
            const ownerByPokemonId = new Map(
              roster.map((entry) => [entry.pokemon.instanceId, entry.ownerName]),
            );
            for (let i = 0; i < pickupRes.finds.length; i++) {
              const find = pickupRes.finds[i];
              if (!find) continue;
              const findNote =
                pickupRes.notesIt[i] ??
                `${find.pokemonName} (Raccolta, fine scena — ${find.tier.labelIt}): trova 1x ${find.itemId}.`;
              const masterHint = `${findNote} (A discrezione del Master: confermare o ignorare).`;
              const existing = reminders.find(
                (r) =>
                  r.pokemonId === find.pokemonId &&
                  (r.abilityId.trim().toLowerCase() === 'raccolta' ||
                    r.abilityId.trim().toLowerCase() === 'pickup'),
              );
              if (existing) {
                existing.noteIt = masterHint;
              } else {
                reminders.push({
                  ownerName: ownerByPokemonId.get(find.pokemonId),
                  pokemonId: find.pokemonId,
                  pokemonNickname: find.pokemonName,
                  abilityId: 'raccolta',
                  abilityNameIt: 'Raccolta',
                  trigger: 'scene',
                  noteIt: masterHint,
                });
              }
            }
          }
        }
        setSceneReminders(reminders);
        const clockLabel = `Giorno ${nextClock.day} • ${TIME_OF_DAY_LABELS_IT[nextClock.timeOfDay]} • ${SCENE_ENVIRONMENT_LABELS_IT[nextClock.environment]} (Scena #${nextClock.sceneCount})`;
        const remNote =
          reminders.length > 0
            ? ` — Promemoria abilità: ${reminders.map((r) => `${r.pokemonNickname} (${r.abilityNameIt})`).join(', ')}`
            : '';
        const pickupLogNote =
          pickupNotesIt.length > 0
            ? ` — Raccolta (proposta Master): ${pickupNotesIt.join(' | ')}`
            : '';
        const msg = `🕒 [Master] ${logPrefix ?? 'Scena aggiornata'}: ${clockLabel}${remNote}${pickupLogNote}.`;
        showMasterToast(msg);
        if (isLive) void appendRoomLog('info', msg);
        else appendCombatLog('info', msg);
      } else if (logPrefix) {
        const clockLabel = `Giorno ${nextClock.day} • ${TIME_OF_DAY_LABELS_IT[nextClock.timeOfDay]} • ${SCENE_ENVIRONMENT_LABELS_IT[nextClock.environment]} (Scena #${nextClock.sceneCount})`;
        const msg = `🕒 [Master] ${logPrefix}: ${clockLabel}.`;
        showMasterToast(msg);
        if (isLive) void appendRoomLog('info', msg);
        else appendCombatLog('info', msg);
      }
    });
  });

  const handleAdvanceSceneAction = useStableCallback((
    action: 'next-scene' | 'toggle-time' | 'next-day',
  ) => {
    const { nextClock, dayChanged } = advanceSceneClock(
      activeSceneClock,
      action,
    );
    const label =
      action === 'next-day'
        ? 'Nuovo Giorno (solo orologio narrativo)'
        : action === 'toggle-time'
          ? dayChanged
            ? 'Alba (solo orologio)'
            : 'Cambio Fascia Oraria (solo orologio)'
          : 'Nuova Scena';
    void handleUpdateSceneClock(nextClock, dayChanged ? 'day' : 'scene', label);
  });

  // --- Blocco 3.0-J: Handlers Campagna Master ---
  const getLiveEffectiveTickTargetIds = (): string[] => {
    const participants = getLiveParticipants();
    const defaults = getLiveDefaultRewardTargets(participants);
    return (tickSelectedPlayerIds ?? defaults).filter((id) =>
      participants.some((p) => p.playerId === id),
    );
  };

  const toggleTickTarget = useStableCallback((playerId: string) => {
    const cur = getLiveEffectiveTickTargetIds();
    const next = cur.includes(playerId)
      ? cur.filter((id) => id !== playerId)
      : [...cur, playerId];
    setTickSelectedPlayerIds(next);
  });

  const toggleLiveDaycarePokemon = useStableCallback((playerId: string, instanceId: string) => {
    setDaycareSelectionState((prev) => {
      const baseByPlayer =
        prev.scopeKey === roomScopeKey ? prev.byPlayer : {};
      const current = baseByPlayer[playerId] ?? [];
      const next = current.includes(instanceId)
        ? current.filter((id) => id !== instanceId)
        : [...current, instanceId];
      return {
        scopeKey: roomScopeKey,
        byPlayer: {
          ...baseByPlayer,
          [playerId]: next,
        },
      };
    });
  });

  const toggleLocalDaycarePokemon = useStableCallback((instanceId: string) => {
    setLocalDaycareIds((prev) =>
      prev.includes(instanceId)
        ? prev.filter((id) => id !== instanceId)
        : [...prev, instanceId],
    );
  });

  const selectAllBoxForDaycare = useStableCallback(() => {
    if (isLive) {
      const liveParticipants = getLiveParticipants();
      const liveTickTargetIds = getLiveEffectiveTickTargetIds();
      const byPlayer: Record<string, string[]> = {};
      for (const p of liveParticipants) {
        if (!liveTickTargetIds.includes(p.playerId)) continue;
        const boxIds = (p.pcBox ?? []).map((pkmn) => pkmn.instanceId);
        if (boxIds.length > 0) {
          byPlayer[p.playerId] = boxIds;
        }
      }
      setDaycareSelectionState({ scopeKey: roomScopeKey, byPlayer });
    } else {
      setLocalDaycareIds(localBox.map((pkmn) => pkmn.instanceId));
    }
  });

  const clearDaycareSelection = useStableCallback(() => {
    if (isLive) {
      setDaycareSelectionState({ scopeKey: roomScopeKey, byPlayer: {} });
    } else {
      setLocalDaycareIds([]);
    }
  });

  const handleRunPokemonCenterGroupHeal = useStableCallback(async (
    overrideTargetIds?: string[],
  ) => {
    if (tickBusy) return;
    await runBusyAction('pokecenter-heal', async () => {
      setTickBusy(true);
      try {
        if (isLive) {
          const targets = overrideTargetIds ?? getLiveEffectiveTickTargetIds();
          if (targets.length === 0) {
            showMasterToast(
              'Seleziona almeno un giocatore bersaglio per il Centro Pokémon.',
              'error',
            );
            return;
          }
          const res = await applyRoomPokemonCenterHeal(targets, {
            speciesMap: data.speciesMap,
            includePcBox: pokeCenterIncludePcBox,
            rechargeKeyStone: pokeCenterRechargeKeyStone,
            allowMasterOverride: pokeCenterMasterOverride,
          });
          if (res) {
            const warningsSuffix =
              res.warningsIt.length > 0
                ? ` • ${res.warningsIt.join(' • ')}`
                : '';
            const msg = `🏥 [Master] Centro Pokémon (Gruppo): curati ${res.totalHealedCount} Pokémon su ${res.healedPlayerIds.length} giocator${res.healedPlayerIds.length === 1 ? 'e' : 'i'}${pokeCenterIncludePcBox ? ' (Box PC incluso)' : ''}${pokeCenterRechargeKeyStone ? ' + Pietrachiave 10/10' : ''}${pokeCenterMasterOverride ? ' · Override Master' : ''}.${warningsSuffix}`;
            showMasterToast(msg);
          } else {
            showMasterToast(
              getLiveError('Nessun giocatore aggiornato dal Centro Pokémon.'),
              'error',
            );
          }
        } else {
          const res = applyLocalPokemonCenterHeal({
            speciesMap: data.speciesMap,
            includePcBox: pokeCenterIncludePcBox,
            rechargeKeyStone: pokeCenterRechargeKeyStone,
            allowMasterOverride: pokeCenterMasterOverride,
          });
          const warningsSuffix =
            res.warningsIt.length > 0
              ? ` • ${res.warningsIt.join(' • ')}`
              : '';
          const msg = `🏥 [Master Locale] ${res.summaryIt}${warningsSuffix}`;
          showMasterToast(msg);
          appendCombatLog('info', msg);
        }
      } finally {
        setTickBusy(false);
      }
    });
  });

  const handleExecuteGroupRest = useStableCallback(async (mode: GroupRestMode) => {
    if (mode === 'pokecenter') {
      await handleRunPokemonCenterGroupHeal(getLiveEffectiveTickTargetIds());
      return;
    }
    const consumeFood = consumeRestFood;
    await runBusyAction('group-rest', async () => {
      if (isLive) {
        const liveTickTargetIds = getLiveEffectiveTickTargetIds();
        if (liveTickTargetIds.length === 0) {
          showMasterToast(
            'Seleziona almeno un partecipante destinatario.',
            'error',
          );
          return;
        }
        const res = await runRoomGroupRest(
          liveTickTargetIds,
          data.speciesMap,
          { mode, consumeFood },
        );
        if (res.affectedCount > 0) {
          const msg = `⛺ [Master] Accampamento di Gruppo: riposo applicato${
            consumeFood
              ? ` (${res.totalFoodConsumed} razioni Cibo Pokémon consumate)`
              : ' (senza consumo razioni)'
          } → ${res.affectedNames.join(', ')}.`;
          showMasterToast(msg);
          void appendRoomLog('info', msg);
        } else {
          showMasterToast(
            getLiveError('Nessun partecipante aggiornato.'),
            'error',
          );
        }
      } else {
        const res = applyLocalPartyRest(data.speciesMap, { mode, consumeFood });
        showMasterToast(res.summaryText);
        appendCombatLog('info', res.summaryText);
      }
    });
  });

  const handleRunManualNewDayTick = useStableCallback(async () => {
    if (tickBusy) return;
    await runBusyAction('new-day-tick', async () => {
      const safeDays = Math.max(
        1,
        Math.min(365, Math.trunc(tickOptions.days) || 1),
      );
      const opts: ManualNewDayOptions = { ...tickOptions, days: safeDays };
      setTickBusy(true);
      try {
        if (isLive) {
          const liveParticipants = getLiveParticipants();
          const liveTickTargetIds = getLiveEffectiveTickTargetIds();
          if (liveTickTargetIds.length === 0) {
            showMasterToast(
              'Seleziona almeno un giocatore bersaglio per il Tick Nuovo Giorno.',
              'error',
            );
            return;
          }
          const daycareIdsByPlayer: Record<string, string[]> = {};
          if (opts.advanceDaycare) {
            for (const pid of liveTickTargetIds) {
              const p = liveParticipants.find((x) => x.playerId === pid);
              if (!p) continue;
              const validIds = new Set(
                [...(p.team ?? []), ...(p.pcBox ?? [])].map(
                  (pkmn) => pkmn.instanceId,
                ),
              );
              const selected = (liveDaycareByPlayer[pid] ?? []).filter((id) =>
                validIds.has(id),
              );
              if (selected.length > 0) {
                daycareIdsByPlayer[pid] = selected;
              }
            }
          }
          const report = await runRoomManualNewDayTick({
            targetPlayerIds: liveTickTargetIds,
            options: opts,
            speciesMap: data.speciesMap,
            itemsMap: data.itemsMap,
            ...(opts.advanceDaycare && Object.keys(daycareIdsByPlayer).length > 0
              ? { daycareIdsByPlayer }
              : {}),
          });
          if (report) {
            const msg = `☀️ [Master] Tick Nuovo Giorno (+${report.daysAdvanced}g) completato per ${liveTickTargetIds.length} giocator${liveTickTargetIds.length === 1 ? 'e' : 'i'}.`;
            showMasterToast(msg);
          } else {
            showMasterToast(
              getLiveError(
                'Impossibile eseguire il Tick Nuovo Giorno nella stanza.',
              ),
              'error',
            );
          }
        } else {
          const validLocalIds = new Set(
            [...team, ...localBox].map((pkmn) => pkmn.instanceId),
          );
          const daycareIds = opts.advanceDaycare
            ? localDaycareIds.filter((id) => validLocalIds.has(id))
            : [];
          const report = runLocalManualNewDayTick({
            options: opts,
            speciesMap: data.speciesMap,
            itemsMap: data.itemsMap,
            ...(daycareIds.length > 0 ? { daycareIds } : {}),
          });
          const msg = `☀️ [Master Locale] Tick Nuovo Giorno (+${report.daysAdvanced}g) completato.`;
          showMasterToast(msg);
          appendCombatLog('info', msg);
        }
      } finally {
        setTickBusy(false);
      }
    });
  });

  const handlePrimaryNewDayAction = useStableCallback(async () => {
    if (dayAdvanceMode === 'narrative') {
      handleAdvanceSceneAction('next-day');
      return;
    }
    await handleRunManualNewDayTick();
  });

  const resolveAwardTargetIds = (): string[] => {
    if (!isLive) return [];
    const liveParticipants = getLiveParticipants();
    const resolvedTarget =
      awardTargetId === 'all' ||
      liveParticipants.some((p) => p.playerId === awardTargetId)
        ? awardTargetId
        : 'all';
    if (resolvedTarget === 'all') {
      const defaults = getLiveDefaultRewardTargets(liveParticipants);
      return defaults.length > 0
        ? defaults
        : liveParticipants.map((p) => p.playerId);
    }
    return [resolvedTarget];
  };

  const handleAwardBadge = useStableCallback(async () => {
    const trimmed = badgeNameInput.trim();
    if (!trimmed) {
      showMasterToast(
        'Inserisci il nome della Medaglia da consegnare.',
        'error',
      );
      return;
    }
    await runBusyAction('award-badge', async () => {
      if (isLive) {
        const targets = resolveAwardTargetIds();
        if (targets.length === 0) {
          showMasterToast('Nessun giocatore destinatario disponibile.', 'error');
          return;
        }
        const res = await awardRoomPlayersBadge(targets, trimmed);
        const okCount = res.updatedPlayerIds.length;
        const addedCount = res.addedPlayerIds.length;
        const failCount = res.missingPlayerIds.length;
        if (!res.ok || okCount === 0) {
          showMasterToast(
            getLiveError(`Impossibile consegnare la Medaglia "${trimmed}".`),
            'error',
          );
          return;
        }
        const msg =
          addedCount > 0
            ? `🏅 [Master] Medaglia "${trimmed}" consegnata a ${addedCount} giocator${addedCount === 1 ? 'e' : 'i'}${failCount > 0 ? ` (${failCount} non riusciti)` : ''}.`
            : `🏅 Medaglia "${trimmed}" già presente sui destinatari selezionati.`;
        showMasterToast(msg, failCount > 0 && addedCount === 0 ? 'error' : 'ok');
        if (failCount === 0) {
          setBadgeNameInput('');
        }
      } else {
        const res = awardLocalBadge(trimmed);
        const msg = res.added
          ? `🏅 [Master Locale] Medaglia "${trimmed}" consegnata a ${localTrainer.name} (totale: ${res.totalBadges}).`
          : `🏅 ${localTrainer.name} possiede già la Medaglia "${trimmed}".`;
        showMasterToast(msg);
        if (res.added) appendCombatLog('info', msg);
        setBadgeNameInput('');
      }
    });
  });

  const handleAwardRibbon = useStableCallback(async () => {
    const trimmed = ribbonNameInput.trim();
    if (!trimmed) {
      showMasterToast(
        'Inserisci il nome del Fiocco Gara da consegnare.',
        'error',
      );
      return;
    }
    await runBusyAction('award-ribbon', async () => {
      if (isLive) {
        const targets = resolveAwardTargetIds();
        if (targets.length === 0) {
          showMasterToast('Nessun giocatore destinatario disponibile.', 'error');
          return;
        }
        const res = await awardRoomPlayersRibbon(targets, trimmed);
        const okCount = res.updatedPlayerIds.length;
        const addedCount = res.addedPlayerIds.length;
        const failCount = res.missingPlayerIds.length;
        if (!res.ok || okCount === 0) {
          showMasterToast(
            getLiveError(`Impossibile consegnare il Fiocco "${trimmed}".`),
            'error',
          );
          return;
        }
        const msg =
          addedCount > 0
            ? `🎀 [Master] Fiocco "${trimmed}" consegnato a ${addedCount} giocator${addedCount === 1 ? 'e' : 'i'}${failCount > 0 ? ` (${failCount} non riusciti)` : ''}.`
            : `🎀 Fiocco "${trimmed}" già presente sui destinatari selezionati.`;
        showMasterToast(msg, failCount > 0 && addedCount === 0 ? 'error' : 'ok');
        if (failCount === 0) {
          setRibbonNameInput('');
        }
      } else {
        const res = awardLocalRibbon(trimmed);
        const msg = res.added
          ? `🎀 [Master Locale] Fiocco "${trimmed}" consegnato a ${localTrainer.name} (totale: ${res.totalRibbons}).`
          : `🎀 ${localTrainer.name} possiede già il Fiocco "${trimmed}".`;
        showMasterToast(msg);
        if (res.added) appendCombatLog('info', msg);
        setRibbonNameInput('');
      }
    });
  });

  const handleAwardEgg = useStableCallback(async () => {
    const label = eggLabelInput.trim() || 'Uovo Misterioso';
    const totalDays = Math.max(1, Math.min(99, Math.trunc(eggDaysInput) || 5));
    const speciesIdVal = eggSpeciesId.trim() || undefined;
    const eggInput = {
      label,
      totalDays,
      ...(speciesIdVal ? { speciesId: speciesIdVal } : {}),
    };
    await runBusyAction('award-egg', async () => {
      if (isLive) {
        const targets = resolveAwardTargetIds();
        if (targets.length === 0) {
          showMasterToast('Nessun giocatore destinatario disponibile.', 'error');
          return;
        }
        const res = await addRoomEggs(targets, eggInput);
        const addedCount = res.addedPlayerIds.length;
        const failCount = res.missingPlayerIds.length;
        if (!res.ok || addedCount === 0) {
          showMasterToast(
            getLiveError(`Impossibile consegnare "${label}".`),
            'error',
          );
          return;
        }
        const msg = `🥚 [Master] "${label}" (${totalDays}g alla schiusa) consegnato a ${addedCount} giocator${addedCount === 1 ? 'e' : 'i'}${failCount > 0 ? ` (${failCount} non riusciti)` : ''}.`;
        showMasterToast(msg);
        if (failCount === 0) {
          setEggLabelInput('Uovo Misterioso');
          setEggSpeciesId('');
          setEggDaysInput(5);
        }
      } else {
        addLocalEgg(eggInput);
        const msg = `🥚 [Master Locale] "${label}" (${totalDays}g alla schiusa) consegnato a ${localTrainer.name}.`;
        showMasterToast(msg);
        appendCombatLog('info', msg);
        setEggLabelInput('Uovo Misterioso');
        setEggSpeciesId('');
        setEggDaysInput(5);
      }
    });
  });

  const handleStartExtendedCheck = useStableCallback(async () => {
    const title = extTitle.trim();
    if (!title) {
      showMasterToast('Inserisci un titolo per la Prova Estesa.', 'error');
      return;
    }
    const targetSuccesses = Math.max(
      1,
      Math.min(99, Math.trunc(extTargetSuccesses) || 6),
    );
    const parsedMaxRounds = Number.parseInt(extMaxRounds.trim(), 10);
    const maxRounds =
      Number.isFinite(parsedMaxRounds) && parsedMaxRounds > 0
        ? Math.max(1, Math.min(50, parsedMaxRounds))
        : undefined;
    const payload = {
      title,
      ...(extDescription.trim() ? { description: extDescription.trim() } : {}),
      targetSuccesses,
      ...(maxRounds ? { maxRounds } : {}),
      ...(extSuggestedAttr.trim()
        ? { suggestedAttribute: extSuggestedAttr.trim() }
        : {}),
      ...(extSuggestedSkill.trim()
        ? { suggestedSkill: extSuggestedSkill.trim() }
        : {}),
    };
    await runBusyAction('ext-start', async () => {
      if (isLive) {
        const created = await startRoomExtendedCheck(payload);
        if (!created) {
          showMasterToast(
            getLiveError('Impossibile avviare la Prova Estesa nella stanza.'),
            'error',
          );
          return;
        }
        const msg = `🏁 [Master] Prova Estesa avviata: "${created.title}" (0/${created.targetSuccesses} successi).`;
        showMasterToast(msg);
      } else {
        const created = startLocalExtendedCheck(payload);
        const msg = `🏁 [Master Locale] Prova Estesa avviata: "${created.title}" (0/${created.targetSuccesses} successi).`;
        showMasterToast(msg);
        appendCombatLog('info', msg);
      }
      setExtTitle('');
      setExtDescription('');
      setExtMaxRounds('');
      setExtSuggestedAttr('');
      setExtSuggestedSkill('');
    });
  });

  const handleAddExtendedCheckContribution = useStableCallback(async (input: {
    actorName?: string;
    successes: number;
    diceRolled?: number;
    note?: string;
  }): Promise<boolean> => {
    const currentCheck = isLive
      ? useRoomStore.getState().roomDoc?.extendedCheck
      : useGameStore.getState().extendedCheck;
    if (!currentCheck || currentCheck.status !== 'active') {
      return false;
    }
    const safeActorName = input.actorName?.trim() || 'Master';
    const safeDiceRolled =
      typeof input.diceRolled === 'number' && Number.isFinite(input.diceRolled)
        ? Math.min(MAX_EXTENDED_CHECK_DICE, Math.max(0, Math.floor(input.diceRolled)))
        : 0;
    const maxAllowedSuccesses =
      safeDiceRolled === 0 ? MAX_EXTENDED_CHECK_DICE : safeDiceRolled;
    const safeSuccesses = Number.isFinite(input.successes)
      ? Math.min(maxAllowedSuccesses, Math.max(1, Math.floor(input.successes)))
      : 1;
    const safeNote = input.note?.trim() || undefined;

    let succeeded = false;
    await runBusyAction('ext-contrib', async () => {
      if (isLive) {
        const next = await submitRoomExtendedCheckContribution({
          playerId: roomPlayerId || 'master',
          playerName: 'Master',
          actorName: safeActorName,
          successes: safeSuccesses,
          diceRolled: safeDiceRolled,
          ...(safeNote ? { note: safeNote } : {}),
        });
        if (!next) {
          showMasterToast(
            getLiveError('Impossibile registrare il contributo nella Prova Estesa.'),
            'error',
          );
          return;
        }
        succeeded = true;
        const outcomeNote =
          next.status === 'succeeded' ? ' ✅ Obiettivo raggiunto!' : '';
        showMasterToast(
          `🧭 [Master] ${safeActorName} +${safeSuccesses} succ. in "${next.title}" (${next.currentSuccesses}/${next.targetSuccesses}).${outcomeNote}`,
        );
      } else {
        const next = submitLocalExtendedCheckContribution({
          playerId: 'local-master',
          playerName: 'Master',
          actorName: safeActorName,
          successes: safeSuccesses,
          diceRolled: safeDiceRolled,
          ...(safeNote ? { note: safeNote } : {}),
        });
        if (!next) {
          showMasterToast(
            'Impossibile registrare il contributo nella Prova Estesa.',
            'error',
          );
          return;
        }
        succeeded = true;
        const outcomeNote =
          next.status === 'succeeded' ? ' ✅ Obiettivo raggiunto!' : '';
        const msg = `🧭 [Master Locale] ${safeActorName} contribuisce +${safeSuccesses} successi a "${next.title}" (${next.currentSuccesses}/${next.targetSuccesses}).${outcomeNote}`;
        showMasterToast(msg);
        appendCombatLog('info', msg);
      }
    });
    return succeeded;
  });

  const handleAdvanceExtendedCheckRound = useStableCallback(async () => {
    await runBusyAction('ext-round', async () => {
      if (isLive) {
        const next = await advanceRoomExtendedCheckRound();
        if (!next) {
          showMasterToast(
            getLiveError('Impossibile avanzare il round della Prova Estesa.'),
            'error',
          );
          return;
        }
        showMasterToast(
          `🏁 Prova Estesa "${next.title}": Round ${next.currentRound}${next.maxRounds ? `/${next.maxRounds}` : ''}.`,
        );
      } else {
        const next = advanceLocalExtendedCheckRound();
        if (next) {
          showMasterToast(
            `🏁 Prova Estesa "${next.title}": Round ${next.currentRound}${next.maxRounds ? `/${next.maxRounds}` : ''}.`,
          );
        }
      }
    });
  });

  const handleCloseExtendedCheck = useStableCallback(async (status: 'succeeded' | 'failed') => {
    const label = status === 'succeeded' ? 'RIUSCITA ✅' : 'FALLITA ❌';
    await runBusyAction('ext-close', async () => {
      if (isLive) {
        const next = await closeRoomExtendedCheck(status);
        if (!next) {
          showMasterToast(
            getLiveError('Impossibile chiudere la Prova Estesa.'),
            'error',
          );
          return;
        }
        const msg = `🏁 [Master] Prova Estesa "${next.title}" chiusa come ${label} (${next.currentSuccesses}/${next.targetSuccesses}).`;
        showMasterToast(msg);
      } else {
        const next = closeLocalExtendedCheck(status);
        if (next) {
          const msg = `🏁 [Master Locale] Prova Estesa "${next.title}" chiusa come ${label} (${next.currentSuccesses}/${next.targetSuccesses}).`;
          showMasterToast(msg);
          appendCombatLog('info', msg);
        }
      }
    });
  });

  const handleClearExtendedCheck = useStableCallback(async () => {
    await runBusyAction('ext-clear', async () => {
      if (isLive) {
        const ok = await clearRoomExtendedCheck();
        if (!ok) {
          showMasterToast(
            getLiveError('Impossibile rimuovere la Prova Estesa.'),
            'error',
          );
          return;
        }
      } else {
        clearLocalExtendedCheck();
      }
      showMasterToast('🏁 Prova Estesa rimossa.');
    });
  });

  const effectivePinnedSummary =
    pinnedDraft ?? activeCampaignJournal.pinnedSummary;

  const persistCampaignJournal = async (
    nextJournal: CampaignJournalState,
    toastLabel?: string,
  ): Promise<boolean> => {
    const payload: CampaignJournalState = {
      ...nextJournal,
      updatedAt: Date.now(),
    };
    if (isLive) {
      const saved = await saveRoomCampaignJournal(payload);
      if (!saved) {
        showMasterToast(
          getLiveError('Impossibile salvare il Diario nella Stanza Live.'),
          'error',
        );
        return false;
      }
    } else {
      saveLocalCampaignJournal(payload);
    }
    if (toastLabel) {
      showMasterToast(toastLabel);
    }
    return true;
  };

  const handleSavePinnedSummary = useStableCallback(async () => {
    await runBusyAction('journal-pinned', async () => {
      const ok = await persistCampaignJournal(
        {
          ...activeCampaignJournal,
          pinnedSummary: effectivePinnedSummary.trim(),
        },
        '📖 Bacheca di sessione salvata e sincronizzata.',
      );
      if (ok) {
        setPinnedDraft(null);
      }
    });
  });

  const handleAddObjective = useStableCallback(async () => {
    const text = newObjectiveText.trim();
    if (!text) return;
    await runBusyAction('journal-obj-add', async () => {
      const obj: CampaignObjective = {
        id: `obj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text,
        completed: false,
      };
      const ok = await persistCampaignJournal(
        {
          ...activeCampaignJournal,
          objectives: [...activeCampaignJournal.objectives, obj],
        },
        `📌 Obiettivo aggiunto: "${text}".`,
      );
      if (ok) {
        setNewObjectiveText('');
      }
    });
  });

  const handleToggleObjective = useStableCallback(async (objectiveId: string) => {
    await runBusyAction(`journal-obj-toggle:${objectiveId}`, async () => {
      const nextObjectives = activeCampaignJournal.objectives.map((o) =>
        o.id === objectiveId ? { ...o, completed: !o.completed } : o,
      );
      await persistCampaignJournal({
        ...activeCampaignJournal,
        objectives: nextObjectives,
      });
    });
  });

  const handleRemoveObjective = useStableCallback(async (objectiveId: string) => {
    await runBusyAction(`journal-obj-del:${objectiveId}`, async () => {
      const nextObjectives = activeCampaignJournal.objectives.filter(
        (o) => o.id !== objectiveId,
      );
      await persistCampaignJournal({
        ...activeCampaignJournal,
        objectives: nextObjectives,
      });
    });
  });

  const handleAddJournalEntry = useStableCallback(async () => {
    const title = newEntryTitle.trim();
    const body = newEntryBody.trim();
    if (!title && !body) {
      showMasterToast(
        'Inserisci almeno un titolo o un testo per la voce.',
        'error',
      );
      return;
    }
    await runBusyAction('journal-entry-add', async () => {
      const entry: CampaignJournalEntry = {
        id: `jrn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: title || 'Nota di sessione',
        body,
        category: newEntryCategory,
        updatedAt: Date.now(),
      };
      const ok = await persistCampaignJournal(
        {
          ...activeCampaignJournal,
          entries: [entry, ...activeCampaignJournal.entries],
        },
        `📖 Voce "${entry.title}" salvata nel Diario.`,
      );
      if (ok) {
        setNewEntryTitle('');
        setNewEntryBody('');
      }
    });
  });

  const handleUpdateJournalEntry = useStableCallback(async (
    entryId: string,
    draft: {
      title: string;
      body: string;
      category: CampaignJournalEntry['category'];
    },
  ): Promise<boolean> => {
    const title = draft.title.trim();
    const body = draft.body.trim();
    if (!title && !body) {
      showMasterToast(
        'Inserisci almeno un titolo o un testo per la voce.',
        'error',
      );
      return false;
    }
    const exists = activeCampaignJournal.entries.some((e) => e.id === entryId);
    if (!exists) {
      return false;
    }
    const saved = await runBusyAction(`journal-entry-edit:${entryId}`, async () => {
      const nextTitle = title || 'Nota di sessione';
      const nextEntries = activeCampaignJournal.entries.map((entry) =>
        entry.id === entryId
          ? {
              ...entry,
              title: nextTitle,
              body,
              category: draft.category,
              updatedAt: Date.now(),
            }
          : entry,
      );
      return persistCampaignJournal(
        {
          ...activeCampaignJournal,
          entries: nextEntries,
        },
        `📖 Voce "${nextTitle}" aggiornata nel Diario.`,
      );
    });
    return Boolean(saved);
  });

  const handleRemoveJournalEntry = useStableCallback(async (entryId: string) => {
    await runBusyAction(`journal-entry-del:${entryId}`, async () => {
      const nextEntries = activeCampaignJournal.entries.filter(
        (e) => e.id !== entryId,
      );
      await persistCampaignJournal(
        {
          ...activeCampaignJournal,
          entries: nextEntries,
        },
        '📖 Voce rimossa dal Diario.',
      );
    });
  });

  const handleExportRoomSnapshot = useStableCallback(async () => {
    if (!isLive || !roomCode || snapshotExporting) return;
    const scopeAtStart = liveScopeKey;
    setSnapshotExporting(true);
    try {
      const exported = await exportRoomSnapshot();
      if (
        useRoomStore.getState().roomCode !== scopeAtStart ||
        useRoomStore.getState().role !== 'master'
      ) {
        return;
      }
      if (!exported) {
        setSnapshotStatusMsg(
          {
            kind: 'error',
            text: 'Impossibile generare lo snapshot della stanza corrente.',
          },
          scopeAtStart,
        );
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      const filename = `pokerole-stanza-${roomCode}-${today}.json`;
      const blob = new Blob([exported.json], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      const playersCount = Object.keys(getLiveRoomPlayers() ?? {}).length;
      const wildCount = (roomWildRoster ?? []).length;
      const npcCount = (roomNpcRoster ?? []).length;
      const missingCount = exported.missingAssetIds.length;
      if (missingCount > 0) {
        const msg = `⚠️ Snapshot scaricato (${filename}), ma ${missingCount} ${missingCount === 1 ? 'immagine mappa non è stata caricata' : 'immagini mappa non sono state caricate'} dal server e potrebbe mancare al ripristino.`;
        setSnapshotStatusMsg({ kind: 'warn', text: msg }, scopeAtStart);
        showMasterToast(msg);
      } else {
        const msg = `💾 Snapshot scaricato (${filename}): ${playersCount} giocator${playersCount === 1 ? 'e' : 'i'}, ${wildCount} selvatici, ${npcCount} PNG.`;
        setSnapshotStatusMsg({ kind: 'ok', text: msg }, scopeAtStart);
        showMasterToast(msg);
      }
    } finally {
      setSnapshotExporting(false);
    }
  });

  const handleSelectSnapshotFile = useStableCallback((
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !liveScopeKey) return;
    const scopeAtStart = liveScopeKey;
    const reader = new FileReader();
    reader.onload = () => {
      if (
        useRoomStore.getState().roomCode !== scopeAtStart ||
        useRoomStore.getState().role !== 'master'
      ) {
        return;
      }
      const rawJson = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseLiveRoomSnapshotJson(rawJson);
      if (!parsed.ok) {
        setPendingSnapshot(null, scopeAtStart);
        setSnapshotStatusMsg({ kind: 'error', text: parsed.error }, scopeAtStart);
        return;
      }
      setSnapshotStatusMsg(null, scopeAtStart);
      setPendingSnapshot({ rawJson, snapshot: parsed.snapshot }, scopeAtStart);
    };
    reader.onerror = () => {
      setPendingSnapshot(null, scopeAtStart);
      setSnapshotStatusMsg(
        {
          kind: 'error',
          text: 'Errore nella lettura del file selezionato.',
        },
        scopeAtStart,
      );
    };
    reader.readAsText(file);
  });

  const handleConfirmRestoreSnapshot = useStableCallback(async () => {
    if (!pendingSnapshot || snapshotRestoring) return;
    const scopeAtStart = liveScopeKey;
    setSnapshotRestoring(true);
    try {
      const res = await restoreRoomFromSnapshot(pendingSnapshot.rawJson);
      if (res.ok) {
        const msg = `✅ Ripristinati ${res.playersRestoredCount} giocatori e tutti i dati di campagna!`;
        setSnapshotStatusMsg({ kind: 'ok', text: msg }, scopeAtStart);
        showMasterToast(msg);
        setPendingSnapshot(null, scopeAtStart);
      } else {
        setSnapshotStatusMsg(
          {
            kind: 'error',
            text: res.error ?? 'Ripristino snapshot fallito.',
          },
          scopeAtStart,
        );
      }
    } finally {
      setSnapshotRestoring(false);
    }
  });

  const localRankEval = useMemo(
    () => evaluateTrainerRankPromotion(localTrainer, team, localBox),
    [localTrainer, team, localBox],
  );

  const openHelpDialog = useCallback((tab: 'cheatsheet' | 'guide') => {
    window.dispatchEvent(
      new CustomEvent<HelpOpenEventDetail>(HELP_OPEN_EVENT, {
        detail: { tab, guideRole: 'master' },
      }),
    );
  }, []);

  const handleToggleLockPokedex = useStableCallback(async () => {
    await runBusyAction('toggle-pokedex-lock', async () => {
      const nextLocked = !lockManualPokedexAdd;
      if (isLive) {
        const ok = await patchRoomMasterBattleOptions({
          lockManualPokedexAdd: nextLocked,
        });
        if (!ok) {
          showMasterToast(
            getLiveError('Impossibile aggiornare il blocco del Pokédex.'),
            'error',
          );
          return;
        }
      } else {
        patchMasterBattleOptions({ lockManualPokedexAdd: nextLocked });
      }
      showMasterToast(
        nextLocked
          ? '🔒 Aggiunta manuale dal Pokédex bloccata per i Giocatori.'
          : '🔓 Aggiunta manuale dal Pokédex nuovamente consentita ai Giocatori.',
      );
    });
  });

  const liveGiftCandidates = isLive
    ? roomParticipants
    : EMPTY_ROOM_PARTICIPANTS;

  const resolvedGiftTargetPlayer = isLive
    ? (liveGiftCandidates.find((p) => p.playerId === giftTargetPlayerId) ??
      liveGiftCandidates.find((p) => p.role !== 'master') ??
      liveGiftCandidates[0] ??
      null)
    : null;

  const giftTargetTeamLength = isLive
    ? (resolvedGiftTargetPlayer?.team ?? []).length
    : team.length;
  const giftWillGoToPc = giftTargetTeamLength >= 6;

  const handleGiftPokemon = useStableCallback(async () => {
    const coreSp = data.speciesMap[giftSpeciesId];
    if (!coreSp || giftBusy) return;
    setGiftBusy(true);
    try {
      let sp = coreSp;
      try {
        const details = await ensureSpeciesDetails([coreSp.id]);
        sp = resolveSpeciesWithDetails(coreSp, details);
      } catch {
        // Fall back to core data if details fetch fails
      }
      const cleanName = giftNickname.trim() || sp.name;
      const pkmn = createPokemonFromSpecies(sp, giftRank, data.movesMap, {
        nickname: cleanName,
        defenseMode: activeDefenseMode,
        isWild: false,
      });
      const source = giftSourceLabel.trim() || undefined;
      const giftRankName = (RANK_CONFIGS[giftRank] ?? RANK_CONFIGS.starter).nameIt;

      if (isLive) {
        const liveCandidates = getLiveParticipants();
        const targetPlayer =
          liveCandidates.find((p) => p.playerId === giftTargetPlayerId) ??
          liveCandidates.find((p) => p.role !== 'master') ??
          liveCandidates[0] ??
          null;
        if (!targetPlayer) {
          showMasterToast(
            'Nessun giocatore disponibile nella Stanza Live.',
            'error',
          );
          return;
        }
        const res = await giftRoomPokemonToPlayer(
          targetPlayer.playerId,
          pkmn,
          source,
        );
        if (res.ok) {
          const destText =
            res.destination === 'sent_to_pc' ? 'nel Box PC' : 'in Squadra';
          showMasterToast(
            `🎁 ${pkmn.nickname} (${giftRankName}) consegnato a ${targetPlayer.trainerName} (${destText})!`,
          );
          setGiftNickname('');
        } else {
          showMasterToast(
            res.reason ?? 'Consegna Pokémon non riuscita.',
            'error',
          );
        }
      } else {
        const res = giftLocalPokemon(pkmn, source);
        const destText =
          res.destination === 'sent_to_pc' ? 'nel Box PC' : 'in Squadra';
        showMasterToast(
          `🎁 ${pkmn.nickname} (${giftRankName}) aggiunto alla Sessione Locale (${destText})!`,
        );
        setGiftNickname('');
      }
    } finally {
      setGiftBusy(false);
    }
  });

  const handleStartEditNpc = useStableCallback((
    npc: NpcTrainer,
    options?: { focusAdder?: boolean },
  ) => {
    setEditingNpcId(npc.id);
    setNpcName(npc.name);
    setNpcAvatarUrl(npc.avatarUrl ?? '');
    setNpcTitle(npc.title);
    setNpcRank(npc.rank);
    setNpcNotes(npc.notes ?? '');
    setNpcDraftTeam(npc.team ?? []);
    setNpcSubTab('editor');
    if (options?.focusAdder) {
      setNpcInlineAdderFocusNonce((n) => n + 1);
    }
  });

  const handleResetNpcEditor = useStableCallback(() => {
    setEditingNpcId(null);
    setNpcName('');
    setNpcAvatarUrl('');
    setNpcTitle('Capopalestra');
    setNpcRank('standard');
    setNpcNotes('');
    setNpcDraftTeam([]);
  });

  const handleAddNpcInlinePokemon = useStableCallback(async (params: {
    speciesId: string;
    rank: RankId;
    archetype: WildArchetype;
    nickname?: string;
  }): Promise<boolean> => {
    if (npcDraftTeam.length >= 6) {
      showMasterToast(
        'La squadra PNG ha già raggiunto il limite massimo di 6 Pokémon.',
        'error',
      );
      return false;
    }
    const coreSp = data.speciesMap[params.speciesId];
    if (!coreSp) {
      showMasterToast('Nessuna specie disponibile nel Pokédex.', 'error');
      return false;
    }
    const added = await runBusyAction('npc-inline-add', async () => {
      let sp = coreSp;
      try {
        const details = await ensureSpeciesDetails([coreSp.id]);
        sp = resolveSpeciesWithDetails(coreSp, details);
      } catch {
        // Fall back to core data if details fetch fails
      }
      const trimmedNick = params.nickname?.trim();
      const generated = generateWildPokemon(sp, params.rank, data.movesMap, {
        archetype: params.archetype,
        nickname: trimmedNick || undefined,
        defenseMode: activeDefenseMode,
      });
      const member: PokemonInstance = {
        ...generated,
        instanceId: `npc-pkmn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        specialWildTag: 'uncatchable',
      };
      setNpcDraftTeam((prev) =>
        prev.length >= 6 ? prev : [...prev, member],
      );
      return true;
    });
    return Boolean(added);
  });

  const handleSaveNpcEditor = useStableCallback(async () => {
    const name = npcName.trim() || 'Allenatore PNG';
    const title = npcTitle.trim() || 'PNG';
    const teamToSave: PokemonInstance[] = npcDraftTeam.slice(0, 6);
    const trimmedAvatar = npcAvatarUrl.trim();
    const trimmedNotes = npcNotes.trim().slice(0, MAX_NPC_NOTES_LENGTH);
    const npcPayload: NpcTrainer = {
      id:
        editingNpcId ??
        `npc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      title,
      rank: npcRank,
      team: teamToSave,
      ...(trimmedAvatar ? { avatarUrl: trimmedAvatar } : {}),
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
    };
    await runBusyAction('npc-save', async () => {
      if (isLive) {
        const ok = await saveRoomNpcTrainer(npcPayload);
        if (!ok) {
          showMasterToast(
            getLiveError(`Impossibile salvare il PNG ${name}.`),
            'error',
          );
          return;
        }
      } else {
        saveNpcTrainer(npcPayload);
      }
      const teamSummary =
        teamToSave.length > 0
          ? `${teamToSave.length} Pokémon`
          : 'nessun Pokémon (PNG narrativo)';
      showMasterToast(
        editingNpcId
          ? `👑 PNG ${title} ${name} aggiornato (${teamSummary})!`
          : `👑 PNG ${title} ${name} creato (${teamSummary})!`,
      );
      handleResetNpcEditor();
      setNpcSubTab('roster');
    });
  });

  return {
    setAccordionRef,
    activeBattleStatus,
    activeCampaignJournal,
    activeDefenseMode,
    activeExtendedCheck,
    activeLastNewDayReport,
    activeMasterRequest,
    activeNpcRoster,
    activeRequestTargetCount,
    activeSceneClock,
    activeWildRoster,
    allRoomPlayerIds,
    appendCombatLog,
    appendRoomLog,
    archetype,
    awardTargetId,
    badgeNameInput,
    clearDaycareSelection,
    collapseAllAccordions,
    consumeRestFood,
    data,
    defaultRewardTargets,
    defenseMode,
    deployMultiFormationToArena,
    deployTwoAlliesToArena,
    editingNpcId,
    effectiveAwardTargetId,
    effectivePinnedSummary,
    effectiveRewardTargetIds,
    effectiveTickTargetIds,
    eggDaysInput,
    eggLabelInput,
    eggPanelOpen,
    eggSpeciesId,
    expandAllAccordions,
    extCheckPanelOpen,
    extDescription,
    extMaxRounds,
    extSuggestedAttr,
    extSuggestedSkill,
    extTargetSuccesses,
    extTitle,
    getLiveError,
    giftBusy,
    giftNickname,
    giftRank,
    giftSourceLabel,
    giftSpeciesId,
    giftTargetPlayerId,
    giftTargetTeamLength,
    giftWillGoToPc,
    grantRoomPlayerReward,
    groupMoneyDraft,
    groupTpDelta,
    handleAddJournalEntry,
    handleAddNpcInlinePokemon,
    handleAddObjective,
    handleAddExtendedCheckContribution,
    handleAdvanceExtendedCheckRound,
    handleAdvanceSceneAction,
    handleAwardBadge,
    handleAwardEgg,
    handleAwardRibbon,
    handleClearExtendedCheck,
    handleClearMasterRequest,
    handleCloseExtendedCheck,
    handleConfirmRestoreSnapshot,
    handleDeleteWild,
    handleExecuteGroupRest,
    handleExecuteGroupReward,
    handleExportRoomSnapshot,
    handleGenerate,
    handleGiftPokemon,
    handleRemoveJournalEntry,
    handleRemoveObjective,
    handleRerollPreviewMoves,
    handleResetNpcEditor,
    handleRunManualNewDayTick,
    handleRunPokemonCenterGroupHeal,
    handleSaveNpcEditor,
    handleSavePinnedSummary,
    handleSaveWild,
    handleSelectSnapshotFile,
    handleSendMasterRequest,
    handleSendWildToArena,
    handleStartEditNpc,
    handleStartExtendedCheck,
    dayAdvanceMode,
    handlePrimaryNewDayAction,
    handleTabListKeyDown,
    handleToggleLockPokedex,
    handleToggleObjective,
    handleUpdateJournalEntry,
    handleUpdateSceneClock,
    highlightedAccordion,
    hordeCount,
    inspectedPlayer,
    inspectorTarget,
    isActionBusy,
    isAlpha,
    isLive,
    liveDaycareByPlayer,
    liveGiftCandidates,
    livingParticipantPokemonCount,
    livingWildRoster,
    localBox,
    localDaycareIds,
    localRankEval,
    localTrainer,
    lockManualPokedexAdd,
    lootRank,
    lootResult,
    masterToast,
    masterUpdateRoomPlayerTrainer,
    newDayPanelOpen,
    newEntryBody,
    newEntryCategory,
    newEntryTitle,
    newObjectiveText,
    nickname,
    npcDraftTeam,
    npcInlineAdderFocusNonce,
    npcName,
    npcNotes,
    npcAvatarUrl,
    npcRank,
    npcRoster,
    npcSubTab,
    npcTitle,
    openAccordions,
    openHelpDialog,
    openMasterSection,
    parsedGroupMoneyDelta,
    parsedReqModifier,
    pendingSnapshot,
    pinnedDraft,
    playersSubTab,
    pokeCenterIncludePcBox,
    pokeCenterMasterOverride,
    pokeCenterRechargeKeyStone,
    preview,
    previewDerived,
    previewSpecies,
    quickNpcCat,
    quickNpcResult,
    rank,
    removeNpcTrainer,
    removeRoomNpcTrainer,
    reqAttr,
    reqItemId,
    reqModifierDraft,
    reqOpposed,
    reqOpposedLabel,
    reqReason,
    reqSkill,
    reqSubject,
    reqTargetIds,
    reqTargetMode,
    resolveReqTargets,
    resolvedGiftTargetPlayer,
    rewardItemId,
    rewardItemQty,
    ribbonNameInput,
    roomCode,
    roomHideEnemyDetails,
    roomPlayers: undefined as Record<string, RoomPlayerEntry> | undefined,
    roomParticipants,
    roomParticipantsCount,
    runBusyAction,
    saveNpcTrainer,
    saveRoomNpcTrainer,
    saveWildBatch,
    savedNotice,
    sceneReminders,
    sceneSubTab,
    secretLabel,
    secretPool,
    secretRolls,
    selectAllBoxForDaycare,
    selectedHabitat,
    selectedRewardPlayerIds,
    sendWildToArenaCore,
    setActiveTab,
    setArchetype,
    setAwardTargetId,
    setBadgeNameInput,
    setConsumeRestFood,
    setDayAdvanceMode,
    setEggDaysInput,
    setEggLabelInput,
    setEggPanelOpen,
    setEggSpeciesId,
    setExtCheckPanelOpen,
    setExtDescription,
    setExtMaxRounds,
    setExtSuggestedAttr,
    setExtSuggestedSkill,
    setExtTargetSuccesses,
    setExtTitle,
    setGiftNickname,
    setGiftRank,
    setGiftSourceLabel,
    setGiftSpeciesId,
    setGiftTargetPlayerId,
    setGroupMoneyDraft,
    setGroupTpDelta,
    setHordeCount,
    setInspectorTarget,
    setIsAlpha,
    setLootRank,
    setLootResult,
    setMasterToast,
    setNewDayPanelOpen,
    setNewEntryBody,
    setNewEntryCategory,
    setNewEntryTitle,
    setNewObjectiveText,
    setNickname,
    setNpcDraftTeam,
    setNpcName,
    setNpcNotes,
    setNpcAvatarUrl,
    setNpcRank,
    setNpcSubTab,
    setNpcTitle,
    setPendingSnapshot,
    setPinnedDraft,
    setPlayersSubTab,
    setPokeCenterIncludePcBox,
    setPokeCenterMasterOverride,
    setPokeCenterRechargeKeyStone,
    setPreview,
    setQuickNpcCat,
    setQuickNpcResult,
    setRank,
    setReqAttr,
    setReqItemId,
    setReqModifierDraft,
    setReqOpposed,
    setReqOpposedLabel,
    setReqReason,
    setReqSkill,
    setReqSubject,
    setReqTargetMode,
    setRewardItemId,
    setRewardItemQty,
    setRibbonNameInput,
    setRoomAttacker,
    setRoomDefender,
    setRoomDialogOpen,
    setRoomHideEnemyDetails,
    setSavedNotice,
    setSceneReminders,
    setSceneSubTab,
    setSecretLabel,
    setSecretPool,
    setSecretRolls,
    setSelectedHabitat,
    setSelectedRewardPlayerIds,
    setSpecialWildTag,
    setSpeciesId,
    setTickOptions,
    setTickSelectedPlayerIds,
    setToolkitSubTab,
    setTradeFromId,
    setTradeItemId,
    setTradeItemQty,
    setTradeMoneyAmount,
    setTradePkmnAId,
    setTradePkmnBId,
    setTradeToId,
    setTravelEnvFilter,
    setTravelResult,
    setWildSubTab,
    showMasterToast,
    snapshotExporting,
    snapshotRestoring,
    snapshotStatusMsg,
    specialWildTag,
    speciesId,
    tabIdPrefix,
    team,
    tickBusy,
    tickOptions,
    tickSelectedPlayerIds,
    toggleAccordion,
    toggleLiveDaycarePokemon,
    toggleLocalDaycarePokemon,
    toggleReqTarget,
    toggleRewardTarget,
    toggleTickTarget,
    toolkitSubTab,
    tradeFromId,
    tradeItemId,
    tradeItemQty,
    tradeMoneyAmount,
    tradePkmnAId,
    tradePkmnBId,
    tradeRoomItem,
    tradeRoomMoney,
    tradeRoomPokemon,
    tradeToId,
    travelEnvFilter,
    travelResult,
    updateRoomPokemon,
    validReqTargetIds,
    wildRoster,
    wildSubTab,
  };
}

export type MasterTabCtx = ReturnType<typeof useMasterTabController>;
