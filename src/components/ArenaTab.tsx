import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeftRight,
  Radio,
  RefreshCw,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  FREE_SWITCHES_PER_ROUND,
  STATUS_LABELS_IT,
  activateDynamax,
  activateMegaEvolution,
  activateTerastallize,
  applyDamageToPokemon,
  applyItemToPokemon,
  applyNonStackingStatChange,
  applyPerishSongToCombatant,
  applyTransformToPokemon,
  applyVolatileBadges,
  calculateAccuracyPool,
  calculateDamagePool,
  calculateDerivedStats,
  canUseMoveAsPriorityReaction,
  canUserAdvanceTurn,
  checkOutOfRangeIntangibility,
  cleanPokemonAfterBattle,
  clearFlinchAfterAction,
  clearSwitchResetVolatiles,
  createDefaultTurnTracker,
  createEmptyBattlefield,
  createEmptyTransformation,
  createSubstituteForPokemon,
  detectEntryAbilityPrompt,
  detectMoveRecoil,
  detectMoveTwoTurn,
  detectTwoTurnMove,
  doesMoveBypassSubstitute,
  evaluateTwoTurnMoveStart,
  extractBatonPassPayload,
  findNpcTrainerForPokemon,
  getAliveNpcTeamPokemon,
  getCombatDisobedienceInfo,
  getDefenderEffectiveAbilityForAttack,
  getDynamaxMoveNameIt,
  getEffectiveAbilityId,
  getEffectiveMoveFlags,
  getMoveEffectivenessPreview,
  getNextActionNumberForEntry,
  inflictStatus,
  isOverRoundSwitchLimit,
  maintainMegaEvolution,
  normalizeSceneClock,
  normalizeTrainer,
  recordCombatantAction,
  replaceCombatantOnSwitch,
  resolveArenaTurnBannerState,
  resolveContactStatusAbilities,
  resolveEntryHazardsOnSwitch,
  resolveMoxieOnKo,
  resolveMultiHitAttack,
  resolvePostMoveEffects,
  resolveReaction,
  rollAccuracy,
  rollDamage,
  shouldRestoreIceFace,
  sortTurnEntries,
  spendMoveWillPoint,
  upsertCombatantInTracker,
  rollInitiative,
  rollMorphosynchroStatusCure,
  rollRecoilDamage,
  type BatonPassPayload,
  type TurnTrackerSwitchInput,
  type AccuracyRollResult,
  type CaptureAttemptResult,
  type DamageRollResult,
  type InitiativeRollResult,
  type ReactionResult,
} from '../engine';
import {
  getHeldItemBattleMetadata,
  getHeldItemWarnings,
  isHeldItemActive,
  tryTriggerHeldBerry,
} from '../engine/heldItems';
import {
  aggregateMultiTargetOutcome,
  buildMultiKoReplacementQueue,
  detectMultiEntryAbilities,
  detectRedirectionMoveEffect,
  evaluateMultiTargetBatchPlan,
  getAlliesOf,
  getCombatantSide,
  getFoesOf,
  pruneExpiredRedirections,
  resolveBattleSides,
  resolveMoveTargetsForBattle,
  syncBattlefieldSides,
  type MultiTargetBatchEntry,
  type PerTargetOutcomeInput,
} from '../engine/multiBattle';
import {
  buildRoomCombatants,
  createPendingReactionBatch,
  createPendingReactionPrompt,
  formatPendingReactionPromptLog,
  formatPendingReactionResolutionLog,
  makeCombatantRef,
  normalizeMasterBattleOptions,
  resolvePendingReactionPrompt,
  resolveRoomCombatant,
  type BattleFormationPayload,
  type CombatHitResolutionPayload,
  type CompleteBattleWithRewardsPayload,
  type DeployNpcReplacementPayload,
  type MultiKoReplacementEntry,
  type MultiKoReplacementsPayload,
  type MultiTargetCombatHitPayload,
  type MultiTargetResolutionEntry,
  type ResolvePendingReactionByIdInput,
  type RoomCombatant,
  type RoomLiveBattleState,
  type RoomThrowRollResult,
} from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import {
  DEFAULT_ONE_TAP_HIT_CHECKLIST,
  type ArenaState,
  type BattleFormat,
  type BattleSide,
  type ActiveTransformation,
  type BattlefieldState,
  type CombatLogEntry,
  type CombatantTurnEntry,
  type DetailedStatModifiers,
  type MasterBattleOptions,
  type MoveData,
  type NpcTrainer,
  type OneTapHitChecklist,
  type PendingEntryAbilityPrompt,
  type PendingReactionChoice,
  type PendingReactionPrompt,
  type PokeBallId,
  type PokemonInstance,
  type PokemonType,
  type ScreenId,
  type StatModifiers,
  type StatusAilmentId,
  type TargetRedirectionEffect,
  type Trainer,
  type TurnTrackerState,
  type WeatherId,
} from '../types';
import {
  PlayerArenaView,
  type PlayerCombatantGroup,
} from './PlayerArenaView';
import {
  MASTER_BANNER_TONE_STYLES,
  MODIFIER_LABELS_IT,
  createCombatLogEntry,
  isMasterPromptDefenderNpcOrWildPure,
  resolveAbilityNameIt as resolveAbilityNameItPure,
  resolveCombatantByRefPure,
  resolveMasterOwnerLabelPure,
  resolveTrainerEntryHpPure,
  sanitizeTwoTurnState,
} from './arena/helpers';
import {
  computeAllyBenchCandidates,
  computeFoeBenchCandidates,
  computeKoNpcPrompt,
  computeSelectedMoveFormulaPills,
  computeVictoryCandidate,
  groupLocalCombatants,
  groupRoomCombatants,
} from './arena/combatHelpers';
import type {
  ArenaTabProps,
  LastCapturedWildInfo,
  MasterArenaTabId,
  VictoryFormOverrides,
} from './arena/types';
import { useArenaCaptureAndEscape } from './arena/useArenaCaptureAndEscape';
import { useArenaEndRound } from './arena/useArenaEndRound';
import { useArenaTurnTracker } from './arena/useArenaTurnTracker';
import { ArenaBattleHud } from './arena/ArenaBattleHud';
import { ArenaMasterBanners } from './arena/ArenaMasterBanners';
import { ArenaReactionsAndPivot } from './arena/ArenaReactionsAndPivot';
import { ArenaTurnTrackerBar } from './arena/ArenaTurnTrackerBar';
import { MasterActionsTab } from './arena/MasterActionsTab';
import { MasterControlsTab } from './arena/MasterControlsTab';
import { MasterFightTab } from './arena/MasterFightTab';
import { MasterSwitchTab } from './arena/MasterSwitchTab';
import type { MasterUiCtx } from './arena/masterUiTypes';

export function ArenaTab({
  data,
  pendingArenaRequest = null,
  arenaFocusToken = 0,
  onCompleteMasterRequest,
  onDismissMasterRequest,
}: ArenaTabProps) {
  const uiRole = useGameStore((s) => s.uiRole);
  const team = useGameStore((s) => s.team);
  const wildRoster = useGameStore((s) => s.wildRoster);
  const npcRoster = useGameStore((s) => s.npcRoster);
  const trainer = useGameStore((s) => s.trainer);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const weather = useGameStore((s) => s.weather);
  const localSceneClock = useGameStore((s) => s.sceneClock);
  const arena = useGameStore((s) => s.arena);

  const setWeather = useGameStore((s) => s.setWeather);
  const setArenaAttacker = useGameStore((s) => s.setArenaAttacker);
  const setArenaDefender = useGameStore((s) => s.setArenaDefender);
  const swapArenaCombatants = useGameStore((s) => s.swapArenaCombatants);
  const setArenaActionNumber = useGameStore((s) => s.setArenaActionNumber);
  const setArenaModifier = useGameStore((s) => s.setArenaModifier);
  const applyArenaMoveStatChange = useGameStore(
    (s) => s.applyArenaMoveStatChange,
  );
  const resetArenaModifiers = useGameStore((s) => s.resetArenaModifiers);
  const updateArenaBattlefield = useGameStore((s) => s.updateArenaBattlefield);
  const patchMasterBattleOptions = useGameStore(
    (s) => s.patchMasterBattleOptions,
  );
  const advanceArenaRound = useGameStore((s) => s.advanceArenaRound);
  const resetArenaEncounter = useGameStore((s) => s.resetArenaEncounter);
  const setArenaTurnTracker = useGameStore((s) => s.setArenaTurnTracker);
  const toggleArenaFreeplayPause = useGameStore(
    (s) => s.toggleArenaFreeplayPause,
  );
  const setArenaPendingReaction = useGameStore(
    (s) => s.setArenaPendingReaction,
  );
  const setArenaPendingReactions = useGameStore(
    (s) => s.setArenaPendingReactions,
  );
  const resolveArenaPendingReactionById = useGameStore(
    (s) => s.resolveArenaPendingReactionById,
  );
  const clearArenaPendingReactions = useGameStore(
    (s) => s.clearArenaPendingReactions,
  );
  const setArenaBattleFormation = useGameStore(
    (s) => s.setArenaBattleFormation,
  );
  const commitMultiTargetCombatHit = useGameStore(
    (s) => s.commitMultiTargetCombatHit,
  );
  const deployMultiKoReplacements = useGameStore(
    (s) => s.deployMultiKoReplacements,
  );
  const applyTurnSelectionToArena = useGameStore(
    (s) => s.applyTurnSelectionToArena,
  );
  const commitCombatHitResolution = useGameStore(
    (s) => s.commitCombatHitResolution,
  );
  const enqueueEntryAbilityPrompts = useGameStore(
    (s) => s.enqueueEntryAbilityPrompts,
  );
  const applyEntryAbilityPrompt = useGameStore(
    (s) => s.applyEntryAbilityPrompt,
  );
  const dismissEntryAbilityPrompt = useGameStore(
    (s) => s.dismissEntryAbilityPrompt,
  );
  const deployNpcReplacement = useGameStore((s) => s.deployNpcReplacement);
  const completeBattleWithRewards = useGameStore(
    (s) => s.completeBattleWithRewards,
  );
  const appendCombatLog = useGameStore((s) => s.appendCombatLog);
  const clearCombatLog = useGameStore((s) => s.clearCombatLog);
  const updatePokemon = useGameStore((s) => s.updatePokemon);
  const updateTrainer = useGameStore((s) => s.updateTrainer);
  const addCaughtOrObtainedPokemon = useGameStore(
    (s) => s.addCaughtOrObtainedPokemon,
  );
  const removeWildPokemon = useGameStore((s) => s.removeWildPokemon);
  const applyLocalBatonPassSwitch = useGameStore(
    (s) => s.applyLocalBatonPassSwitch,
  );
  const recordLocalBallFetch = useGameStore((s) => s.recordLocalBallFetch);
  const markLocalPokedexSeen = useGameStore((s) => s.markLocalPokedexSeen);

  // Live Room Store bindings
  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const roomRole = useRoomStore((s) => s.role);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const roomIsOnline = useRoomStore((s) => s.isOnline);
  const roomErrorMessage = useRoomStore((s) => s.errorMessage);
  const updateRoomPokemon = useRoomStore((s) => s.updateRoomPokemon);
  const setRoomAttacker = useRoomStore((s) => s.setRoomAttacker);
  const setRoomDefender = useRoomStore((s) => s.setRoomDefender);
  const swapRoomCombatants = useRoomStore((s) => s.swapRoomCombatants);
  const setRoomActionNumber = useRoomStore((s) => s.setRoomActionNumber);
  const setRoomModifier = useRoomStore((s) => s.setRoomModifier);
  const applyRoomMoveStatChange = useRoomStore(
    (s) => s.applyRoomMoveStatChange,
  );
  const resetRoomModifiers = useRoomStore((s) => s.resetRoomModifiers);
  const advanceRoomRound = useRoomStore((s) => s.advanceRoomRound);
  const resetRoomEncounter = useRoomStore((s) => s.resetRoomEncounter);
  const setRoomTurnTracker = useRoomStore((s) => s.setRoomTurnTracker);
  const adjustRoomCombatantActions = useRoomStore(
    (s) => s.adjustRoomCombatantActions,
  );
  const setRoomPendingReaction = useRoomStore((s) => s.setRoomPendingReaction);
  const setRoomPendingReactions = useRoomStore(
    (s) => s.setRoomPendingReactions,
  );
  const resolveRoomPendingReaction = useRoomStore(
    (s) => s.resolveRoomPendingReaction,
  );
  const resolveRoomPendingReactionById = useRoomStore(
    (s) => s.resolveRoomPendingReactionById,
  );
  const clearRoomPendingReactions = useRoomStore(
    (s) => s.clearRoomPendingReactions,
  );
  const setRoomBattleFormation = useRoomStore(
    (s) => s.setRoomBattleFormation,
  );
  const commitRoomMultiTargetCombatHit = useRoomStore(
    (s) => s.commitRoomMultiTargetCombatHit,
  );
  const deployRoomMultiKoReplacements = useRoomStore(
    (s) => s.deployRoomMultiKoReplacements,
  );
  const commitRoomCombatHitResolution = useRoomStore(
    (s) => s.commitRoomCombatHitResolution,
  );
  const enqueueRoomEntryAbilityPrompts = useRoomStore(
    (s) => s.enqueueRoomEntryAbilityPrompts,
  );
  const applyRoomEntryAbilityPrompt = useRoomStore(
    (s) => s.applyRoomEntryAbilityPrompt,
  );
  const dismissRoomEntryAbilityPrompt = useRoomStore(
    (s) => s.dismissRoomEntryAbilityPrompt,
  );
  const deployRoomNpcReplacement = useRoomStore(
    (s) => s.deployRoomNpcReplacement,
  );
  const completeRoomBattleWithRewards = useRoomStore(
    (s) => s.completeRoomBattleWithRewards,
  );
  const setRoomWeather = useRoomStore((s) => s.setRoomWeather);
  const updateRoomBattlefield = useRoomStore((s) => s.updateRoomBattlefield);
  const patchRoomMasterBattleOptions = useRoomStore(
    (s) => s.patchRoomMasterBattleOptions,
  );
  const updateRoomLiveBattle = useRoomStore((s) => s.updateRoomLiveBattle);
  const appendRoomLog = useRoomStore((s) => s.appendRoomLog);
  const clearRoomLog = useRoomStore((s) => s.clearRoomLog);
  const addRoomCaughtPokemon = useRoomStore((s) => s.addRoomCaughtPokemon);
  const removeRoomWild = useRoomStore((s) => s.removeRoomWild);
  const applyRoomBatonPassSwitch = useRoomStore(
    (s) => s.applyRoomBatonPassSwitch,
  );
  const recordRoomBallFetch = useRoomStore((s) => s.recordRoomBallFetch);
  const markRoomPokedexSeen = useRoomStore((s) => s.markRoomPokedexSeen);
  const applyRoomBagItem = useRoomStore((s) => s.applyRoomBagItem);

  const isLive = Boolean(
    roomCode &&
      roomDoc &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isRoomMaster = roomRole === 'master';

  const activeDefenseMode =
    isLive && roomDoc ? roomDoc.defenseMode : defenseMode;
  const activeWeather = isLive && roomDoc ? roomDoc.weather : weather;
  const activeSceneClock =
    isLive && roomDoc
      ? normalizeSceneClock(roomDoc.sceneClock)
      : normalizeSceneClock(localSceneClock);
  const activeArena = isLive && roomDoc ? roomDoc.arena : arena;
  const masterBattleOptions = normalizeMasterBattleOptions(activeArena);
  const activeBattlefield: BattlefieldState =
    activeArena.battlefield ?? createEmptyBattlefield();
  const patchBattlefield = (patch: Partial<BattlefieldState>) => {
    if (isLive) {
      void updateRoomBattlefield(patch);
    } else {
      updateArenaBattlefield(patch);
    }
  };
  const patchMasterOptionsUnified = (patch: Partial<MasterBattleOptions>) => {
    if (isLive) {
      void patchRoomMasterBattleOptions(patch);
    } else {
      patchMasterBattleOptions(patch);
    }
  };
  const liveBattle = isLive && roomDoc ? roomDoc.liveBattle : null;
  const [masterArenaTab, setMasterArenaTab] =
    useState<MasterArenaTabId>('fight');
  const [showCombatLogDrawer, setShowCombatLogDrawer] = useState(false);

  // Blocco 2.2-D / 3.1-E: NPC Roster disponibile per grouping, badge proprietario e controllo Master
  const activeNpcRoster = useMemo(
    () => (isLive && roomDoc ? (roomDoc.npcRoster ?? []) : npcRoster),
    [isLive, roomDoc, npcRoster],
  );

  const roomCombatants = useMemo(() => {
    if (!isLive || !roomDoc) return [];
    const base = buildRoomCombatants(roomDoc, roomPlayerId);
    const seenIds = new Set<string>();
    const enriched: RoomCombatant[] = base.map((c) => {
      seenIds.add(c.pokemon.instanceId);
      if (c.ownerId === 'wild') {
        const npc = findNpcTrainerForPokemon(
          activeNpcRoster,
          c.pokemon.instanceId,
          activeArena.activeNpcTrainerId,
        );
        if (npc) {
          return { ...c, ownerName: npc.name };
        }
      }
      return c;
    });
    for (const npc of activeNpcRoster) {
      for (const np of npc.team) {
        if (!seenIds.has(np.instanceId)) {
          seenIds.add(np.instanceId);
          enriched.push({
            refId: makeCombatantRef('wild', np.instanceId),
            ownerId: 'wild',
            ownerName: npc.name,
            isLocalOwner: false,
            pokemon: np,
          });
        }
      }
    }
    return enriched;
  }, [
    isLive,
    roomDoc,
    roomPlayerId,
    activeNpcRoster,
    activeArena.activeNpcTrainerId,
  ]);

  const groupedRoomCombatants = useMemo(
    () =>
      groupRoomCombatants({
        isLive,
        roomCombatants,
        activeNpcRoster,
        activeNpcTrainerId: activeArena.activeNpcTrainerId,
      }),
    [isLive, roomCombatants, activeNpcRoster, activeArena.activeNpcTrainerId],
  );

  const allLocalCombatants = useMemo(() => {
    const seen = new Set<string>();
    const list: PokemonInstance[] = [];
    for (const p of [...team, ...wildRoster]) {
      if (!seen.has(p.instanceId)) {
        seen.add(p.instanceId);
        list.push(p);
      }
    }
    for (const npc of activeNpcRoster) {
      for (const np of npc.team) {
        if (!seen.has(np.instanceId)) {
          seen.add(np.instanceId);
          list.push(np);
        }
      }
    }
    return list;
  }, [team, wildRoster, activeNpcRoster]);

  const groupedLocalCombatants = useMemo(
    () =>
      groupLocalCombatants({
        team,
        wildRoster,
        activeNpcRoster,
        trainerName: trainer.name,
      }),
    [team, wildRoster, activeNpcRoster, trainer.name],
  );

  const attackerCombatant = useMemo(() => {
    if (!isLive) return null;
    return (
      resolveRoomCombatant(roomCombatants, activeArena.attackerId) ??
      roomCombatants.find((c) => c.isLocalOwner) ??
      roomCombatants[0] ??
      null
    );
  }, [isLive, roomCombatants, activeArena.attackerId]);

  const defenderCombatant = useMemo(() => {
    if (!isLive) return null;
    const atkRef = attackerCombatant?.refId;
    return (
      resolveRoomCombatant(roomCombatants, activeArena.defenderId) ??
      roomCombatants.find((c) => c.ownerId === 'wild' && c.refId !== atkRef) ??
      roomCombatants.find((c) => c.refId !== atkRef) ??
      null
    );
  }, [isLive, roomCombatants, activeArena.defenderId, attackerCombatant?.refId]);

  const localAttacker = useMemo(
    () =>
      allLocalCombatants.find((p) => p.instanceId === arena.attackerId) ??
      team[0] ??
      allLocalCombatants[0] ??
      null,
    [allLocalCombatants, arena.attackerId, team],
  );

  const localDefender = useMemo(() => {
    const atkId = localAttacker?.instanceId;
    return (
      allLocalCombatants.find((p) => p.instanceId === arena.defenderId) ??
      wildRoster.find((p) => p.instanceId !== atkId) ??
      team.find((p) => p.instanceId !== atkId) ??
      null
    );
  }, [allLocalCombatants, arena.defenderId, wildRoster, localAttacker?.instanceId, team]);

  const attacker = isLive ? (attackerCombatant?.pokemon ?? null) : localAttacker;
  const defender = isLive ? (defenderCombatant?.pokemon ?? null) : localDefender;
  const attackerRefId = isLive
    ? (attackerCombatant?.refId ?? null)
    : (attacker?.instanceId ?? null);
  const defenderRefId = isLive
    ? (defenderCombatant?.refId ?? null)
    : (defender?.instanceId ?? null);

  const attackerSpecies = attacker
    ? data.speciesMap[attacker.speciesId]
    : undefined;
  const defenderSpecies = defender
    ? data.speciesMap[defender.speciesId]
    : undefined;

  // Turn Tracker & Reaction Window derived state
  const [trickRoomActive, setTrickRoomActive] = useState(false);

  const activeTurnTracker: TurnTrackerState = useMemo(
    () => activeArena.turnTracker ?? createDefaultTurnTracker(activeArena.round),
    [activeArena.turnTracker, activeArena.round],
  );
  const isTrackerAutoCounting =
    activeTurnTracker.active && !activeTurnTracker.freeplayPaused;
  const sortedTurnEntries = useMemo(
    () => sortTurnEntries(activeTurnTracker.entries, { trickRoomActive }),
    [activeTurnTracker.entries, trickRoomActive],
  );
  const activeTurnEntry = useMemo(
    () =>
      activeTurnTracker.entries.find(
        (e) => e.refId === activeTurnTracker.activeTurnRefId,
      ) ?? null,
    [activeTurnTracker.entries, activeTurnTracker.activeTurnRefId],
  );
  const attackerTurnEntry = useMemo(
    () =>
      attackerRefId
        ? (activeTurnTracker.entries.find((e) => e.refId === attackerRefId) ??
          null)
        : null,
    [activeTurnTracker.entries, attackerRefId],
  );

  // Blocco 2.2-D: Pending Entry Abilities, Victory Card, Escape & Disobedience
  const pendingEntryAbilities = useMemo(
    () => activeArena.pendingEntryAbilities ?? [],
    [activeArena.pendingEntryAbilities],
  );
  const [dismissedVictoryKey, setDismissedVictoryKey] = useState<string | null>(
    null,
  );
  const [victoryFormOverrides, setVictoryFormOverrides] =
    useState<VictoryFormOverrides | null>(null);
  const [lastCapturedWildInfo, setLastCapturedWildInfo] =
    useState<LastCapturedWildInfo | null>(null);

  const activeNpcTrainer = useMemo<NpcTrainer | null>(() => {
    if (defender) {
      const fromDef = findNpcTrainerForPokemon(
        activeNpcRoster,
        defender.instanceId,
        activeArena.activeNpcTrainerId,
      );
      if (fromDef) return fromDef;
    }
    if (attacker) {
      const fromAtk = findNpcTrainerForPokemon(
        activeNpcRoster,
        attacker.instanceId,
        activeArena.activeNpcTrainerId,
      );
      if (fromAtk) return fromAtk;
    }
    if (activeArena.activeNpcTrainerId) {
      return (
        activeNpcRoster.find((n) => n.id === activeArena.activeNpcTrainerId) ??
        null
      );
    }
    return null;
  }, [activeNpcRoster, activeArena.activeNpcTrainerId, attacker, defender]);

  const koNpcPrompt = useMemo(
    () =>
      computeKoNpcPrompt({
        activeNpcRoster,
        activeNpcTrainerId: activeArena.activeNpcTrainerId,
        attacker,
        attackerRefId,
        defender,
        defenderRefId,
      }),
    [
      activeNpcRoster,
      activeArena.activeNpcTrainerId,
      attacker,
      attackerRefId,
      defender,
      defenderRefId,
    ],
  );

  const roomPlayersList = useMemo(
    () =>
      isLive && roomDoc
        ? Object.values(roomDoc.players ?? {}).sort((a, b) =>
            a.trainerName.localeCompare(b.trainerName, 'it'),
          )
        : [],
    [isLive, roomDoc],
  );

  const defaultVictoryPlayerIds = useMemo(() => {
    if (!isLive || roomPlayersList.length === 0) return [];
    const nonMasters = roomPlayersList.filter((p) => p.role !== 'master');
    return (nonMasters.length > 0 ? nonMasters : roomPlayersList).map(
      (p) => p.playerId,
    );
  }, [isLive, roomPlayersList]);

  const victoryCandidate = useMemo(
    () =>
      computeVictoryCandidate({
        turnEntries: activeTurnTracker.entries,
        isLive,
        roomCombatants,
        team,
        attackerCombatant,
        defenderCombatant,
        attacker,
        defender,
        activeNpcTrainer,
        allLocalCombatants,
        localDefender,
        localAttacker,
        lastCapturedWildInfo,
      }),
    [
      activeTurnTracker.entries,
      isLive,
      roomCombatants,
      team,
      attackerCombatant,
      defenderCombatant,
      attacker,
      defender,
      activeNpcTrainer,
      allLocalCombatants,
      localDefender,
      localAttacker,
      lastCapturedWildInfo,
    ],
  );

  const attackerOwnerTrainer = useMemo<Pick<
    Trainer,
    'rank' | 'insight' | 'socialAttributes'
  > | null>(() => {
    if (!attacker) return null;
    if (isLive) {
      if (!attackerCombatant || attackerCombatant.ownerId === 'wild') {
        return null;
      }
      if (attackerCombatant.isLocalOwner) {
        return normalizeTrainer(trainer);
      }
      const ownerPlayer = roomDoc?.players?.[attackerCombatant.ownerId];
      if (!ownerPlayer) return null;
      return {
        rank: ownerPlayer.trainerRank,
        insight: 2,
        socialAttributes: {
          tough: 1,
          cool: 1,
          cute: 1,
          clever: 1,
          beauty: 1,
        },
      };
    }
    if (attacker.isWild) return null;
    return normalizeTrainer(trainer);
  }, [attacker, isLive, attackerCombatant, trainer, roomDoc]);

  const combatDisobedienceInfo = useMemo(() => {
    if (!attacker || !attackerOwnerTrainer) return null;
    return getCombatDisobedienceInfo(attacker, attackerOwnerTrainer);
  }, [attacker, attackerOwnerTrainer]);
  const defenderTurnEntry = useMemo(
    () =>
      defenderRefId
        ? (activeTurnTracker.entries.find((e) => e.refId === defenderRefId) ??
          null)
        : null,
    [activeTurnTracker.entries, defenderRefId],
  );
  const effectiveAttackerActionNumber =
    isTrackerAutoCounting && attackerTurnEntry
      ? getNextActionNumberForEntry(attackerTurnEntry)
      : activeArena.attackerActionNumber;
  const effectiveDefenderActionNumber =
    isTrackerAutoCounting && defenderTurnEntry
      ? getNextActionNumberForEntry(defenderTurnEntry)
      : activeArena.defenderActionNumber;
  const canAdvanceCurrentTurn = canUserAdvanceTurn({
    isLive,
    uiRole,
    isRoomMaster,
    currentPlayerId: roomPlayerId,
    activeEntry: activeTurnEntry,
  });

  // Local offline battle UI state (ignored when isLive reads directly from roomDoc.liveBattle)
  const [selectedMoveId, setSelectedMoveId] = useState<string>('');
  const [holdBackHalf, setHoldBackHalf] = useState(false);
  const [sceneIgnoredPain, setSceneIgnoredPain] = useState<Record<string, number>>(
    {},
  );
  const [shieldActive, setShieldActive] = useState(false);
  const [extraDice, setExtraDice] = useState(0);

  const [attackerInit, setAttackerInit] = useState<InitiativeRollResult | null>(
    null,
  );
  const [defenderInit, setDefenderInit] = useState<InitiativeRollResult | null>(
    null,
  );

  const [accuracyResult, setAccuracyResult] =
    useState<AccuracyRollResult | null>(null);
  const [reactionResult, setReactionResult] = useState<ReactionResult | null>(
    null,
  );
  const [damageResult, setDamageResult] = useState<DamageRollResult | null>(
    null,
  );
  const [clashMoveId, setClashMoveId] = useState<string>('');
  const [damageAppliedForRoll, setDamageAppliedForRoll] = useState(false);
  const [effectsAppliedForRoll, setEffectsAppliedForRoll] = useState(false);
  const [postMoveAppliedForRoll, setPostMoveAppliedForRoll] = useState(false);
  const [hitChecklist, setHitChecklist] = useState<OneTapHitChecklist>(
    DEFAULT_ONE_TAP_HIT_CHECKLIST,
  );
  const [hitResolved, setHitResolved] = useState(false);
  const [showHitExceptions, setShowHitExceptions] = useState(false);
  const [willSpentForRoll, setWillSpentForRoll] = useState(false);
  const [skipTwoTurnCharge, setSkipTwoTurnCharge] = useState(false);
  const [overrideOutOfRange, setOverrideOutOfRange] = useState(false);

  // Round counters for automatic Weather / Terrain / Screens & pending Pivot Switch
  const [weatherRoundsLeft, setWeatherRoundsLeft] = useState<number>(0);
  const [terrainRoundsLeft, setTerrainRoundsLeft] = useState<number>(0);
  const [screenRoundsLeft, setScreenRoundsLeft] = useState<
    Record<'attacker' | 'defender', Partial<Record<ScreenId, number>>>
  >({ attacker: {}, defender: {} });
  const [pendingPivotSwitch, setPendingPivotSwitch] = useState<{
    side: 'attacker';
    fromRefId: string;
    fromNickname: string;
    moveNameIt: string;
    passesStatBoosts: boolean;
    savedActionNumber: number;
    savedModifiers: StatModifiers;
    savedInit: InitiativeRollResult | null;
    isBatonPass?: boolean;
    batonPassPayload?: BatonPassPayload;
    outgoingPokemonId?: string;
  } | null>(null);
  const [pendingEmergencyPivot, setPendingEmergencyPivot] = useState<{
    side: 'attacker' | 'defender';
    fromRefId: string;
    pokemonId: string;
    fromNickname: string;
    savedActionNumber: number;
    savedInit: InitiativeRollResult | null;
  } | null>(null);

  // Capture state (auto-populated from SceneClock with optional per-encounter override)
  const [ballId, setBallId] = useState<PokeBallId>('poke-ball');
  const [teraSelect, setTeraSelect] = useState<PokemonType>('Fire');
  const [useZMoveNext, setUseZMoveNext] = useState(false);
  const [throwRollResult, setThrowRollResult] =
    useState<RoomThrowRollResult | null>(null);
  const [captureResult, setCaptureResult] =
    useState<CaptureAttemptResult | null>(null);

  const [inflictTargetSide, setInflictTargetSide] = useState<
    Record<'attacker' | 'defender', StatusAilmentId>
  >({ attacker: 'paralysis', defender: 'burn1' });

  // Unified battle values (live Firestore snapshot vs local state)
  const effectiveSelectedMoveId = liveBattle
    ? liveBattle.selectedMoveId
    : selectedMoveId;
  const effectiveHoldBackHalf = liveBattle
    ? Boolean(liveBattle.holdBackHalf)
    : holdBackHalf;
  const effectiveShieldActive = liveBattle
    ? Boolean(liveBattle.shieldActive)
    : shieldActive;
  const effectiveExtraDice = liveBattle
    ? (liveBattle.extraDice ?? 0)
    : extraDice;
  const effectiveSceneIgnoredPain = liveBattle
    ? (liveBattle.sceneIgnoredPain ?? {})
    : sceneIgnoredPain;
  const effectiveAttackerInit = liveBattle
    ? liveBattle.attackerInit
    : attackerInit;
  const effectiveDefenderInit = liveBattle
    ? liveBattle.defenderInit
    : defenderInit;
  const effectiveAccuracyResult = liveBattle
    ? liveBattle.accuracyResult
    : accuracyResult;
  const effectiveReactionResult = liveBattle
    ? liveBattle.reactionResult
    : reactionResult;
  const effectiveDamageResult = liveBattle
    ? liveBattle.damageResult
    : damageResult;
  const effectiveDamageApplied = liveBattle
    ? liveBattle.damageApplied
    : damageAppliedForRoll;
  const effectiveEffectsApplied = liveBattle
    ? liveBattle.effectsApplied
    : effectsAppliedForRoll;
  const effectiveBallId = liveBattle ? liveBattle.ballId : ballId;
  const effectiveThrowRollResult = liveBattle
    ? liveBattle.throwRollResult
    : throwRollResult;
  const effectiveCaptureResult = liveBattle
    ? liveBattle.captureResult
    : captureResult;

  const attackerIgnoredPain = attacker
    ? (effectiveSceneIgnoredPain[attacker.instanceId] ?? 0)
    : 0;
  const defenderIgnoredPain = defender
    ? (effectiveSceneIgnoredPain[defender.instanceId] ?? 0)
    : 0;

  const activeMoveId =
    attacker && attacker.knownMoveIds.includes(effectiveSelectedMoveId)
      ? effectiveSelectedMoveId
      : attacker?.knownMoveIds[0] ?? '';

  const defenderAttackMoves = useMemo(
    () =>
      defender
        ? defender.knownMoveIds.filter(
            (id) => data.movesMap[id]?.category !== 'Support',
          )
        : [],
    [defender, data.movesMap],
  );

  const activeClashMoveId = defenderAttackMoves.includes(clashMoveId)
    ? clashMoveId
    : defenderAttackMoves[0] ?? '';

  const selectedMove: MoveData | undefined = data.movesMap[activeMoveId];
  const clashMove: MoveData | undefined = data.movesMap[activeClashMoveId];

  // Blocco 2.4-C: Stato e selettori derivati per Lotte Multiple 2v2 & Orde
  const [manualTargetIds, setManualTargetIds] = useState<string[] | undefined>(
    undefined,
  );
  const [addAllyRefId, setAddAllyRefId] = useState<string>('');
  const [addFoeRefId, setAddFoeRefId] = useState<string>('');
  const [multiKoSelections, setMultiKoSelections] = useState<
    Record<string, string>
  >({});
  const [actionIncrementedForRoll, setActionIncrementedForRoll] =
    useState(false);
  const [lastMultiHitSummary, setLastMultiHitSummary] = useState<{
    moveName: string;
    rows: Array<{
      targetRefId: string;
      targetName: string;
      effectivenessLabel?: string;
      effectivenessClass?: string;
      outcomeText: string;
      badgeText?: string;
      isKo: boolean;
    }>;
    moxieGain: number;
    redirectionNote?: string;
  } | null>(null);

  const combatantsById = useMemo<Record<string, PokemonInstance | undefined>>(
    () => {
      const map: Record<string, PokemonInstance | undefined> = {};
      if (isLive) {
        for (const c of roomCombatants) {
          map[c.refId] = c.pokemon;
        }
      } else {
        for (const p of team) {
          map[p.instanceId] = p;
        }
        for (const w of wildRoster) {
          map[w.instanceId] = w;
        }
        for (const npc of activeNpcRoster) {
          for (const np of npc.team) {
            if (!map[np.instanceId]) {
              map[np.instanceId] = np;
            }
          }
        }
      }
      return map;
    },
    [isLive, roomCombatants, team, wildRoster, activeNpcRoster],
  );

  const combatantOwnerById = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (isLive) {
      for (const c of roomCombatants) {
        map[c.refId] = c.ownerId;
      }
    } else {
      for (const p of team) {
        map[p.instanceId] = 'local-player';
      }
      for (const w of wildRoster) {
        map[w.instanceId] = 'wild';
      }
      for (const npc of activeNpcRoster) {
        for (const np of npc.team) {
          if (!map[np.instanceId]) {
            map[np.instanceId] = 'wild';
          }
        }
      }
    }
    return map;
  }, [isLive, roomCombatants, team, wildRoster, activeNpcRoster]);

  const battleSides = useMemo(
    () => resolveBattleSides(activeArena),
    [activeArena],
  );

  // v3.0-D: Auto-registrazione Pokédex Visti all'ingresso in Arena (zero spam Firestore)
  const seenPokedexSessionRef = useRef<Set<string>>(new Set());
  const resolveHitInFlightRef = useRef(false);
  const clashAppliedRef = useRef(false);
  const victoryInFlightRef = useRef(false);
  const recruitInFlightRef = useRef(false);
  const entryAbilityInFlightRef = useRef(false);
  const multiKoInFlightRef = useRef(false);
  const bannerScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  useEffect(() => {
    return () => {
      if (bannerScrollTimerRef.current !== null) {
        clearTimeout(bannerScrollTimerRef.current);
        bannerScrollTimerRef.current = null;
      }
    };
  }, []);
  const scheduleBannerScroll = (elementId: string) => {
    setMasterArenaTab('actions');
    if (bannerScrollTimerRef.current !== null) {
      clearTimeout(bannerScrollTimerRef.current);
    }
    bannerScrollTimerRef.current = setTimeout(() => {
      bannerScrollTimerRef.current = null;
      document
        .getElementById(elementId)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  };
  const [resolveHitBusy, setResolveHitBusy] = useState(false);
  const [victoryBusy, setVictoryBusy] = useState(false);
  const [recruitBusy, setRecruitBusy] = useState(false);
  const [entryAbilityBusyId, setEntryAbilityBusyId] = useState<string | null>(null);
  const [multiKoBusy, setMultiKoBusy] = useState(false);
  const [clashDamageApplied, setClashDamageApplied] = useState(false);
  const activeArenaSpeciesIds = useMemo(() => {
    const ids = new Set<string>();
    const addMonSpecies = (mon: PokemonInstance | null | undefined) => {
      if (!mon) return;
      if (mon.speciesId) ids.add(mon.speciesId);
      if (mon.transformedState?.originalSpeciesId) {
        ids.add(mon.transformedState.originalSpeciesId);
      }
    };
    addMonSpecies(attacker);
    addMonSpecies(defender);
    for (const refId of battleSides.allActiveIds) {
      addMonSpecies(combatantsById[refId]);
    }
    return Array.from(ids).sort();
  }, [attacker, defender, battleSides.allActiveIds, combatantsById]);

  const activeArenaSpeciesKey = activeArenaSpeciesIds.join('|');
  const roomSelfSeenIds =
    isLive && roomDoc && roomPlayerId
      ? roomDoc.players[roomPlayerId]?.pokedex?.seenSpeciesIds
      : undefined;

  useEffect(() => {
    if (!activeArenaSpeciesKey) return;
    const scopeKey = isLive ? `live:${roomCode ?? ''}` : 'local';
    const knownLocalSeen = new Set<string>(trainer.pokedex?.seenSpeciesIds ?? []);
    if (roomSelfSeenIds) {
      for (const sid of roomSelfSeenIds) knownLocalSeen.add(sid);
    }

    const toMark: string[] = [];
    for (const speciesId of activeArenaSpeciesIds) {
      const refKey = `${scopeKey}:${speciesId}`;
      if (seenPokedexSessionRef.current.has(refKey)) continue;
      if (!isLive || !isRoomMaster) {
        if (knownLocalSeen.has(speciesId)) {
          seenPokedexSessionRef.current.add(refKey);
          continue;
        }
      }
      seenPokedexSessionRef.current.add(refKey);
      toMark.push(speciesId);
    }

    if (toMark.length === 0) return;

    if (isLive) {
      if (isRoomMaster) {
        void markRoomPokedexSeen(toMark, 'all');
      } else if (roomPlayerId) {
        void markRoomPokedexSeen(toMark, roomPlayerId);
      }
    } else {
      markLocalPokedexSeen(toMark);
    }
  }, [
    activeArenaSpeciesKey,
    activeArenaSpeciesIds,
    isLive,
    isRoomMaster,
    roomCode,
    roomPlayerId,
    roomSelfSeenIds,
    trainer.pokedex?.seenSpeciesIds,
    markLocalPokedexSeen,
    markRoomPokedexSeen,
  ]);

  const activeRedirections = useMemo(
    () =>
      pruneExpiredRedirections(
        activeBattlefield.activeRedirections,
        activeArena.round,
      ),
    [activeBattlefield.activeRedirections, activeArena.round],
  );

  const resolvedMoveTargets = useMemo(() => {
    if (!selectedMove || !attacker || !attackerRefId) return null;
    return resolveMoveTargetsForBattle({
      move: selectedMove,
      attackerRefId,
      attackerRank: attacker.rank,
      primaryTargetId: defenderRefId,
      manualTargetIds,
      sides: battleSides,
      combatantsById,
      speciesById: data.speciesMap,
      activeRedirections,
    });
  }, [
    selectedMove,
    attacker,
    attackerRefId,
    defenderRefId,
    manualTargetIds,
    battleSides,
    combatantsById,
    data.speciesMap,
    activeRedirections,
  ]);

  const activePendingReactions = useMemo<PendingReactionPrompt[]>(() => {
    if (activeArena.pendingReactions && activeArena.pendingReactions.length > 0) {
      return activeArena.pendingReactions;
    }
    return activeArena.pendingReaction ? [activeArena.pendingReaction] : [];
  }, [activeArena.pendingReactions, activeArena.pendingReaction]);

  const allyBenchCandidates = useMemo(
    () =>
      computeAllyBenchCandidates({
        allActiveIds: battleSides.allActiveIds,
        isLive,
        roomCombatants,
        team,
      }),
    [battleSides.allActiveIds, isLive, roomCombatants, team],
  );

  const foeBenchCandidates = useMemo(
    () =>
      computeFoeBenchCandidates({
        allActiveIds: battleSides.allActiveIds,
        isLive,
        roomCombatants,
        wildRoster,
        activeNpcRoster,
        activeNpcTrainerId: activeArena.activeNpcTrainerId,
      }),
    [
      battleSides.allActiveIds,
      isLive,
      roomCombatants,
      wildRoster,
      activeNpcRoster,
      activeArena.activeNpcTrainerId,
    ],
  );

  const multiKoQueue = useMemo(
    () =>
      buildMultiKoReplacementQueue({
        sides: battleSides,
        combatantsById,
        availableBenchBySide: {
          ally: allyBenchCandidates.map((c) => c.refId),
          foe: foeBenchCandidates.map((c) => c.refId),
        },
      }),
    [battleSides, combatantsById, allyBenchCandidates, foeBenchCandidates],
  );

  const effectiveMultiKoSelections = useMemo(() => {
    const result: Record<string, string> = {};
    const used = new Set<string>();
    for (const slot of multiKoQueue) {
      const explicit = multiKoSelections[slot.koRefId];
      if (explicit === '__none__') {
        result[slot.koRefId] = '__none__';
        continue;
      }
      if (
        explicit &&
        slot.candidateRefIds.includes(explicit) &&
        !used.has(explicit)
      ) {
        result[slot.koRefId] = explicit;
        used.add(explicit);
        continue;
      }
      const firstFree = slot.candidateRefIds.find((id) => !used.has(id));
      if (firstFree) {
        result[slot.koRefId] = firstFree;
        used.add(firstFree);
      } else {
        result[slot.koRefId] = '__none__';
      }
    }
    return result;
  }, [multiKoQueue, multiKoSelections]);

  const resolveAbilityNameIt = (abilityId: string): string =>
    resolveAbilityNameItPure(data, abilityId);

  const attackerDerived = useMemo(() => {
    if (!attacker || !attackerSpecies) return null;
    return calculateDerivedStats(
      attacker,
      attackerSpecies,
      activeDefenseMode,
      activeArena.attackerModifiers,
      {
        weather: activeWeather,
        terrain: activeBattlefield.terrain,
        tailwindActive: (activeBattlefield.attackerTailwindRounds ?? 0) > 0,
      },
    );
  }, [
    attacker,
    attackerSpecies,
    activeDefenseMode,
    activeArena.attackerModifiers,
    activeWeather,
    activeBattlefield.terrain,
    activeBattlefield.attackerTailwindRounds,
  ]);

  const defenderDerived = useMemo(() => {
    if (!defender || !defenderSpecies) return null;
    return calculateDerivedStats(
      defender,
      defenderSpecies,
      activeDefenseMode,
      activeArena.defenderModifiers,
      {
        weather: activeWeather,
        terrain: activeBattlefield.terrain,
        tailwindActive: (activeBattlefield.defenderTailwindRounds ?? 0) > 0,
      },
    );
  }, [
    defender,
    defenderSpecies,
    activeDefenseMode,
    activeArena.defenderModifiers,
    activeWeather,
    activeBattlefield.terrain,
    activeBattlefield.defenderTailwindRounds,
  ]);

  const moveEffectivenessPreview = useMemo(() => {
    if (!selectedMove || !defender || !defenderSpecies) return null;
    const flags = getEffectiveMoveFlags(selectedMove);
    const eff = getMoveEffectivenessPreview(
      { ...selectedMove, isSound: flags.isSound },
      defender,
      defenderSpecies,
      data.typeChart,
      {
        defenderTransform: activeBattlefield.defenderTransform,
        attackerAbilityId: attacker ? getEffectiveAbilityId(attacker) : undefined,
        weather: activeWeather,
      },
    );
    const effectiveDefAb = getDefenderEffectiveAbilityForAttack(
      attacker ?? undefined,
      defender,
    );
    const bulletproofReduced =
      selectedMove.category !== 'Support' &&
      flags.isBullet &&
      effectiveDefAb === 'antiproiettile' &&
      !eff.immune;
    return { ...eff, bulletproofReduced };
  }, [
    selectedMove,
    attacker,
    defender,
    defenderSpecies,
    data.typeChart,
    activeBattlefield.defenderTransform,
    activeWeather,
  ]);

  const selectedMoveFormulaPills = useMemo(
    () =>
      computeSelectedMoveFormulaPills({
        selectedMove,
        attacker,
        defender,
        attackerSpecies,
        defenderSpecies,
        attackerEffectiveDexterity: attackerDerived?.effectiveDexterity,
        defenderEffectiveDexterity: defenderDerived?.effectiveDexterity,
        attackerMaxHp: attackerDerived?.maxHp,
        attackerModifiers: activeArena.attackerModifiers,
        defenderModifiers: activeArena.defenderModifiers,
        weather: activeWeather,
        attackerTransform: activeBattlefield.attackerTransform,
        defenderTransform: activeBattlefield.defenderTransform,
        itemsMap: data.itemsMap,
      }),
    [
      selectedMove,
      attacker,
      defender,
      attackerSpecies,
      defenderSpecies,
      attackerDerived,
      defenderDerived,
      activeArena.attackerModifiers,
      activeArena.defenderModifiers,
      activeWeather,
      activeBattlefield.attackerTransform,
      activeBattlefield.defenderTransform,
      data.itemsMap,
    ],
  );

  const accuracyPreview = useMemo(() => {
    if (!attacker || !attackerSpecies || !selectedMove) return null;
    return calculateAccuracyPool({
      attacker,
      attackerSpecies,
      move: selectedMove,
      defender: defender ?? undefined,
      actionNumber: effectiveAttackerActionNumber,
      defenseMode: activeDefenseMode,
      attackerModifiers: activeArena.attackerModifiers,
      ignoredPainSuccesses: attackerIgnoredPain,
      extraDice: effectiveExtraDice,
      weather: activeWeather,
      envChallenge: activeBattlefield.envChallenge,
    });
  }, [
    attacker,
    attackerSpecies,
    selectedMove,
    defender,
    effectiveAttackerActionNumber,
    activeDefenseMode,
    activeArena.attackerModifiers,
    attackerIgnoredPain,
    effectiveExtraDice,
    activeWeather,
    activeBattlefield.envChallenge,
  ]);

  const damagePreview = useMemo(() => {
    if (
      !attacker ||
      !attackerSpecies ||
      !defender ||
      !defenderSpecies ||
      !selectedMove
    ) {
      return null;
    }
    return calculateDamagePool(
      {
        attacker,
        attackerSpecies,
        defender,
        defenderSpecies,
        move: selectedMove,
        defenseMode: activeDefenseMode,
        isCriticalHit: effectiveAccuracyResult?.isCriticalHit ?? false,
        attackerModifiers: activeArena.attackerModifiers,
        defenderModifiers: activeArena.defenderModifiers,
        ignoredPainSuccesses: attackerIgnoredPain,
        holdBackHalf: effectiveHoldBackHalf,
        shieldReduction: effectiveShieldActive
          ? (selectedMove.shieldReduction ?? 3)
          : 0,
        weather: activeWeather,
        terrain: activeBattlefield.terrain,
        defenderScreens: activeBattlefield.defenderScreens,
        attackerTransform: activeBattlefield.attackerTransform,
        defenderTransform: activeBattlefield.defenderTransform,
        useZMove: useZMoveNext && !activeBattlefield.attackerTransform?.zMoveUsed,
        defenderCover: activeBattlefield.defenderCover,
        envChallenge: activeBattlefield.envChallenge,
        itemsMap: data.itemsMap,
      },
      data.typeChart,
    );
  }, [
    attacker,
    attackerSpecies,
    defender,
    defenderSpecies,
    selectedMove,
    activeDefenseMode,
    effectiveAccuracyResult?.isCriticalHit,
    activeArena.attackerModifiers,
    activeArena.defenderModifiers,
    attackerIgnoredPain,
    effectiveHoldBackHalf,
    effectiveShieldActive,
    activeWeather,
    activeBattlefield.terrain,
    activeBattlefield.defenderScreens,
    activeBattlefield.attackerTransform,
    activeBattlefield.defenderTransform,
    activeBattlefield.defenderCover,
    activeBattlefield.envChallenge,
    useZMoveNext,
    data.itemsMap,
    data.typeChart,
  ]);

  // Unified mutation dispatchers (Firestore Live Room vs Local Store)
  const buildCombatLogEntry = (
    kind: CombatLogEntry['kind'],
    text: string,
    suffix = '',
  ): CombatLogEntry => createCombatLogEntry(activeArena.round, kind, text, suffix);

  const commitHitResolutionUnified = async (
    payload: CombatHitResolutionPayload,
  ): Promise<{ defenderEmergencyPivotPokemonId?: string }> => {
    if (isLive) {
      const res = await commitRoomCombatHitResolution(payload);
      return res?.defenderEmergencyPivotPokemonId
        ? { defenderEmergencyPivotPokemonId: res.defenderEmergencyPivotPokemonId }
        : {};
    }
    return commitCombatHitResolution(payload);
  };

  const mutateCombatantPokemon = (
    targetRefOrId: string,
    updater:
      | Partial<PokemonInstance>
      | ((prev: PokemonInstance) => PokemonInstance),
  ) => {
    const wrappedUpdater =
      typeof updater === 'function'
        ? (prev: PokemonInstance) => sanitizeTwoTurnState(updater(prev))
        : (prev: PokemonInstance) =>
            sanitizeTwoTurnState({ ...prev, ...updater });
    if (isLive) {
      void updateRoomPokemon(targetRefOrId, wrappedUpdater);
    } else {
      updatePokemon(targetRefOrId, wrappedUpdater);
    }
  };

  const logCombatEvent = (kind: CombatLogEntry['kind'], text: string) => {
    if (isLive) {
      void appendRoomLog(kind, text);
    } else {
      appendCombatLog(kind, text);
    }
  };

  const restoreIceFaceOnHail = () => {
    const candidateIds = new Set<string>();
    if (attackerRefId) candidateIds.add(attackerRefId);
    if (defenderRefId) candidateIds.add(defenderRefId);
    for (const id of activeBattlefield.allySideIds ?? []) {
      if (id) candidateIds.add(id);
    }
    for (const id of activeBattlefield.foeSideIds ?? []) {
      if (id) candidateIds.add(id);
    }
    for (const refId of candidateIds) {
      const mon = combatantsById[refId];
      if (!mon || mon.currentHp <= 0) continue;
      if (shouldRestoreIceFace(mon, 'hail')) {
        mutateCombatantPokemon(refId, (p) => ({
          ...p,
          iceFaceBroken: false,
        }));
        logCombatEvent(
          'status',
          `❄️ ${mon.nickname}: Gelofaccia ripristinata dalla Neve/Grandine!`,
        );
      }
    }
  };

  const applyWeatherChangeUnified = (w: WeatherId, roundsOverride?: number) => {
    if (w === 'none') {
      setWeatherRoundsLeft(0);
    } else if (roundsOverride !== undefined) {
      setWeatherRoundsLeft(roundsOverride);
    }
    if (isLive) {
      void setRoomWeather(w);
    } else {
      setWeather(w);
    }
    if (w === 'hail') {
      restoreIceFaceOnHail();
    }
  };

  const patchLiveBattle = (patch: Partial<RoomLiveBattleState>) => {
    if (isLive) {
      void updateRoomLiveBattle(patch);
      return;
    }
    if ('selectedMoveId' in patch && patch.selectedMoveId !== undefined) {
      setSelectedMoveId(patch.selectedMoveId);
    }
    if ('ballId' in patch && patch.ballId !== undefined) {
      setBallId(patch.ballId);
    }
    if ('holdBackHalf' in patch && patch.holdBackHalf !== undefined) {
      setHoldBackHalf(Boolean(patch.holdBackHalf));
    }
    if ('shieldActive' in patch && patch.shieldActive !== undefined) {
      setShieldActive(Boolean(patch.shieldActive));
    }
    if ('extraDice' in patch && patch.extraDice !== undefined) {
      setExtraDice(patch.extraDice);
    }
    if ('sceneIgnoredPain' in patch && patch.sceneIgnoredPain !== undefined) {
      setSceneIgnoredPain(patch.sceneIgnoredPain);
    }
    if ('attackerInit' in patch && patch.attackerInit !== undefined) {
      setAttackerInit(patch.attackerInit);
    }
    if ('defenderInit' in patch && patch.defenderInit !== undefined) {
      setDefenderInit(patch.defenderInit);
    }
    if ('accuracyResult' in patch && patch.accuracyResult !== undefined) {
      setAccuracyResult(patch.accuracyResult);
    }
    if ('reactionResult' in patch && patch.reactionResult !== undefined) {
      setReactionResult(patch.reactionResult);
    }
    if ('damageResult' in patch && patch.damageResult !== undefined) {
      setDamageResult(patch.damageResult);
    }
    if ('damageApplied' in patch && patch.damageApplied !== undefined) {
      setDamageAppliedForRoll(patch.damageApplied);
    }
    if ('effectsApplied' in patch && patch.effectsApplied !== undefined) {
      setEffectsAppliedForRoll(patch.effectsApplied);
    }
    if ('throwRollResult' in patch && patch.throwRollResult !== undefined) {
      setThrowRollResult(patch.throwRollResult);
    }
    if ('captureResult' in patch && patch.captureResult !== undefined) {
      setCaptureResult(patch.captureResult);
    }
  };

  const attackerHeldWarnings = useMemo(() => {
    if (!attacker || !selectedMove) return [];
    return getHeldItemWarnings(attacker, selectedMove, data.itemsMap);
  }, [attacker, selectedMove, data.itemsMap]);

  const applyHeldBerryCheck = (
    pokemon: PokemonInstance,
    species: typeof attackerSpecies,
  ): { pokemon: PokemonInstance; logText: string | null } => {
    if (!species) return { pokemon, logText: null };
    const berry = tryTriggerHeldBerry(
      pokemon,
      species,
      activeDefenseMode,
      data.itemsMap,
    );
    return {
      pokemon: berry.triggered ? berry.updatedPokemon : pokemon,
      logText: berry.triggered ? berry.logText : null,
    };
  };

  const resolveTrainerEntryHp = (entry: CombatantTurnEntry): number =>
    resolveTrainerEntryHpPure({
      entry,
      isLive,
      roomPlayerId,
      trainer,
    });

  const resolveCombatantByRef = (refId: string | null): PokemonInstance | null =>
    resolveCombatantByRefPure({
      refId,
      isLive,
      roomCombatants,
      allLocalCombatants,
      combatantsById,
    });

  const clearActivePendingReaction = () => {
    const hasSingle = Boolean(activeArena.pendingReaction);
    const hasBatch = (activeArena.pendingReactions?.length ?? 0) > 0;
    if (!hasSingle && !hasBatch) return;
    if (isLive) {
      if (hasSingle) void setRoomPendingReaction(null);
      if (hasBatch) void clearRoomPendingReactions();
    } else {
      if (hasSingle) setArenaPendingReaction(null);
      if (hasBatch) setArenaPendingReactions([]);
    }
  };

  const resolveActivePendingReaction = (resolution: {
    status?: 'resolved' | 'dismissed';
    choice?: PendingReactionChoice;
    summary?: string;
  }) => {
    const pending = activeArena.pendingReaction;
    const hasBatch = (activeArena.pendingReactions?.length ?? 0) > 0;
    if (!pending || pending.status !== 'pending') {
      if (hasBatch) {
        if (isLive) void clearRoomPendingReactions();
        else setArenaPendingReactions([]);
      }
      return;
    }
    const resolved = resolvePendingReactionPrompt(pending, resolution);
    const logText = formatPendingReactionResolutionLog(resolved);
    if (isLive) {
      void resolveRoomPendingReaction(pending.id, {
        status: resolution.status ?? 'resolved',
        choice: resolution.choice,
        summary: resolution.summary,
        clearAfterResolve: true,
        logEntry: { kind: 'reaction', text: logText },
      });
      if (hasBatch) void clearRoomPendingReactions();
    } else {
      setArenaPendingReaction(null);
      if (hasBatch) setArenaPendingReactions([]);
      appendCombatLog('reaction', logText);
    }
  };

  const {
    addCombatantRefId,
    setAddCombatantRefId,
    switchLimitWarning,
    setSwitchLimitWarning,
    buildHpByRefId,
    hpByRefId,
    nextTurnPreview,
    buildTurnCombatantInput,
    syncTurnTrackerUpdate,
    incrementCombatantActions,
    handleStartBattleRollInitiatives: startBattleRollInitiatives,
    handleAddCombatantToTracker,
    handleRemoveCombatantFromTracker,
    handleJumpToTurn,
    handleAdjustTrackerActions,
    handleDelayActiveTurn,
    handleToggleFreeplayPause,
    handleToggleTrickRoom,
  } = useArenaTurnTracker({
    data,
    isLive,
    roomPlayerId,
    roomPlayers: roomDoc?.players,
    roomCombatants,
    groupedRoomCombatants,
    allLocalCombatants,
    team,
    wildRoster,
    trainer,
    activeNpcRoster,
    activeNpcTrainer,
    activeArena,
    activeWeather,
    activeBattlefield,
    activeDefenseMode,
    activeTurnTracker,
    activeTurnEntry,
    isTrackerAutoCounting,
    attackerRefId,
    defenderRefId,
    attackerCombatant,
    defenderCombatant,
    localAttacker,
    localDefender,
    combatantsById,
    battleSides,
    trickRoomActive,
    setTrickRoomActive,
    resolveCombatantByRef,
    patchLiveBattle,
    logCombatEvent,
    onResetForNewBattle: () => {
      setLastCapturedWildInfo(null);
      setDismissedVictoryKey(null);
      setManualTargetIds(undefined);
      setLastMultiHitSummary(null);
      setHitResolved(false);
      setWillSpentForRoll(false);
      setPostMoveAppliedForRoll(false);
      setActionIncrementedForRoll(false);
      setOverrideOutOfRange(false);
      setUseZMoveNext(false);
      setClashDamageApplied(false);
      clashAppliedRef.current = false;
    },
    onResetForTurnJump: () => {
      setHitResolved(false);
      setWillSpentForRoll(false);
      setOverrideOutOfRange(false);
    },
    setRoomTurnTracker,
    applyTurnSelectionToArena,
    appendCombatLog,
    adjustRoomCombatantActions,
    setArenaTurnTracker,
    setArenaActionNumber,
    toggleArenaFreeplayPause,
    enqueueRoomEntryAbilityPrompts,
    enqueueEntryAbilityPrompts,
  });

  const {
    handleEndRound,
    handleCompleteTurn,
    handleConsumeBlockingStatusAndAdvance,
  } = useArenaEndRound({
    data,
    isLive,
    activeArena,
    activeWeather,
    activeBattlefield,
    activeDefenseMode,
    activeTurnTracker,
    activeTurnEntry,
    canAdvanceCurrentTurn,
    trickRoomActive,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    attackerMaxHp: attackerDerived?.maxHp,
    defenderMaxHp: defenderDerived?.maxHp,
    combatantsById,
    battleSides,
    weatherRoundsLeft,
    setWeatherRoundsLeft,
    terrainRoundsLeft,
    setTerrainRoundsLeft,
    screenRoundsLeft,
    setScreenRoundsLeft,
    applyRoomMoveStatChange,
    applyArenaMoveStatChange,
    applyHeldBerryCheck,
    applyWeatherChangeUnified,
    mutateCombatantPokemon,
    updateRoomBattlefield,
    updateArenaBattlefield,
    patchBattlefield,
    patchLiveBattle,
    buildHpByRefId,
    syncTurnTrackerUpdate,
    resolveCombatantByRef,
    advanceRoomRound,
    advanceArenaRound,
    clearActivePendingReaction,
    logCombatEvent,
    onResetForNewRound: () => {
      setSwitchLimitWarning(null);
      setHitResolved(false);
      setWillSpentForRoll(false);
      setOverrideOutOfRange(false);
      setClashDamageApplied(false);
      clashAppliedRef.current = false;
    },
    onResetForTurnAdvance: () => {
      setHitResolved(false);
      setWillSpentForRoll(false);
      setOverrideOutOfRange(false);
    },
  });

  const {
    escapeMasterOverride,
    setEscapeMasterOverride,
    lastWildEscapeResult,
    setLastWildEscapeResult,
    ballFetchMsg,
    setBallFetchMsg,
    setInCaveOverride,
    setIsNightOverride,
    setInWaterOverride,
    inCave,
    isNight,
    inWater,
    hasCaptureEnvOverride,
    consumeBallFromBag,
    setConsumeBallFromBag,
    addedCaughtMsg,
    setAddedCaughtMsg,
    addCaughtBusy,
    captureParams,
    handleAttemptWildEscape,
    handleRollCombatDisobedience,
    handleRollTrainerThrow,
    handleAttemptCapture,
    handleAddCaughtToTeam,
  } = useArenaCaptureAndEscape({
    isLive,
    uiRole,
    trainer,
    team,
    activeSceneClock,
    activeArena,
    activeBattlefield,
    activeDefenseMode,
    activeTurnTracker,
    isTrackerAutoCounting,
    activeNpcTrainer,
    masterBattleOptions,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    defenderSpecies,
    attackerOwnerTrainer,
    combatantsById,
    battleSides,
    effectiveBallId,
    effectiveCaptureResult,
    setLastCapturedWildInfo,
    updateTrainer,
    incrementCombatantActions,
    recordRoomBallFetch,
    recordLocalBallFetch,
    addRoomCaughtPokemon,
    removeRoomWild,
    addCaughtOrObtainedPokemon,
    removeWildPokemon,
    updateRoomBattlefield,
    updateArenaBattlefield,
    syncTurnTrackerUpdate,
    patchLiveBattle,
    logCombatEvent,
  });

  const handleStartBattleRollInitiatives = () => {
    if (startBattleRollInitiatives()) {
      setLastWildEscapeResult(null);
    }
  };

  const enqueueDetectedEntryAbilities = (
    candidates: Array<{
      refId: string;
      pokemon: PokemonInstance;
      side: 'attacker' | 'defender' | 'player' | 'foe';
      opponentAbilityIds?: string[];
      opponentRefId?: string;
      opponentPokemon?: PokemonInstance | null;
      opponentDerived?: {
        effectiveDefense: number;
        effectiveSpDefense: number;
      } | null;
    }>,
  ) => {
    const prompts: PendingEntryAbilityPrompt[] = [];
    for (const c of candidates) {
      const oppIds =
        c.opponentAbilityIds ??
        (c.opponentPokemon
          ? [getEffectiveAbilityId(c.opponentPokemon)].filter(Boolean)
          : undefined);
      const prompt = detectEntryAbilityPrompt({
        combatantRefId: c.refId,
        pokemonId: c.pokemon.instanceId,
        pokemonName: c.pokemon.nickname,
        side: c.side,
        abilityId: c.pokemon.abilityId,
        volatileAbilityId: c.pokemon.volatileAbilityId,
        heldItemId: isHeldItemActive(c.pokemon) ? c.pokemon.heldItem : undefined,
        currentWeather: activeWeather,
        currentTerrain: activeBattlefield.terrain,
        opponentAbilityIds: oppIds,
        opponentEffectiveDefense: c.opponentDerived?.effectiveDefense,
        opponentEffectiveSpDefense: c.opponentDerived?.effectiveSpDefense,
        opponentHeldItem: c.opponentPokemon?.heldItem,
        opponentItemKnockedOff: c.opponentPokemon?.itemKnockedOff,
        opponentCurrentWill: c.opponentPokemon?.currentWill,
        opponentRefId: c.opponentRefId,
        opponentHasSubstitute: Boolean(
          c.opponentPokemon?.substituteHp && c.opponentPokemon.substituteHp > 0,
        ),
        opponentIsTransformed: Boolean(c.opponentPokemon?.transformedState),
      });
      if (prompt) prompts.push(prompt);
    }
    if (prompts.length === 0) return;
    if (isLive) {
      void enqueueRoomEntryAbilityPrompts(prompts);
    } else {
      enqueueEntryAbilityPrompts(prompts);
    }
  };

  const handleApplyPendingEntryAbility = async (promptId: string) => {
    if (entryAbilityInFlightRef.current) return;
    entryAbilityInFlightRef.current = true;
    setEntryAbilityBusyId(promptId);
    try {
      const prompt = pendingEntryAbilities.find((p) => p.id === promptId);
      const actorMon = prompt ? resolveCombatantByRef(prompt.combatantRefId) : null;
      const oppRef =
        prompt?.targetRefId ??
        (prompt?.side === 'attacker' || prompt?.side === 'player'
          ? defenderRefId
          : attackerRefId);
      const oppMon = oppRef ? resolveCombatantByRef(oppRef) : null;
      const oppSp = oppMon ? data.speciesMap[oppMon.speciesId] : undefined;
      const applyOptions = {
        ...(actorMon ? { actorPokemon: actorMon } : {}),
        ...(oppMon ? { opponentPokemon: oppMon } : {}),
        ...(oppSp ? { opponentSpecies: oppSp } : {}),
      };
      let wasApplied = false;
      if (isLive) {
        const res = await applyRoomEntryAbilityPrompt(promptId, applyOptions);
        wasApplied = Boolean(res?.applied);
      } else {
        wasApplied = Boolean(applyEntryAbilityPrompt(promptId, applyOptions));
      }
      if (!wasApplied) return;
      if (prompt?.weatherRounds) {
        setWeatherRoundsLeft(prompt.weatherRounds);
      }
      if (prompt?.terrainRounds) {
        setTerrainRoundsLeft(prompt.terrainRounds);
      }
      if (prompt?.weather === 'hail') {
        restoreIceFaceOnHail();
      }
    } finally {
      entryAbilityInFlightRef.current = false;
      setEntryAbilityBusyId(null);
    }
  };

  const handleDismissPendingEntryAbility = (promptId: string) => {
    if (isLive) {
      void dismissRoomEntryAbilityPrompt(promptId);
    } else {
      dismissEntryAbilityPrompt(promptId);
    }
  };

  const handleDeployNpcReplacement = async (
    npcTrainer: NpcTrainer,
    nextPokemon: PokemonInstance,
    side: 'attacker' | 'defender',
    replacedRefIdOverride?: string | null,
  ) => {
    const nextSpecies = data.speciesMap[nextPokemon.speciesId];
    let preparedPokemon = cleanPokemonAfterBattle(nextPokemon);
    const eventTexts: string[] = [];
    let stickyWebDrop = false;

    const sideHazards =
      side === 'attacker'
        ? activeBattlefield.attackerHazards
        : activeBattlefield.defenderHazards;

    if (nextSpecies && sideHazards.length > 0) {
      const hazRes = resolveEntryHazardsOnSwitch(
        preparedPokemon,
        nextSpecies,
        sideHazards,
        data.typeChart,
        activeDefenseMode,
      );
      preparedPokemon = hazRes.updatedPokemon;
      if (hazRes.dexModifierDelta < 0) stickyWebDrop = true;
      eventTexts.push(...hazRes.events);
    }

    if (nextSpecies) {
      const berryCheck = applyHeldBerryCheck(preparedPokemon, nextSpecies);
      preparedPokemon = berryCheck.pokemon;
      if (berryCheck.logText) eventTexts.push(berryCheck.logText);
    }

    const nextRefId = isLive
      ? makeCombatantRef('wild', preparedPokemon.instanceId)
      : preparedPokemon.instanceId;
    const replacedRefId =
      replacedRefIdOverride ??
      (side === 'attacker' ? attackerRefId : defenderRefId) ??
      undefined;

    let newTurnEntry: CombatantTurnEntry | undefined;
    if (activeTurnTracker.active && nextSpecies) {
      const derived = calculateDerivedStats(
        preparedPokemon,
        nextSpecies,
        activeDefenseMode,
        undefined,
        {
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          tailwindActive:
            side === 'attacker'
              ? (activeBattlefield.attackerTailwindRounds ?? 0) > 0
              : (activeBattlefield.defenderTailwindRounds ?? 0) > 0,
        },
      );
      const roll = rollInitiative(derived.baseInitiative);
      newTurnEntry = {
        refId: nextRefId,
        ...(isLive ? { ownerId: 'wild' } : {}),
        displayName: preparedPokemon.nickname,
        side: 'foes',
        baseInitiative: derived.baseInitiative,
        initiativeDie: roll.die,
        initiativeTotal: roll.total,
        actionsUsed: 0,
        switchesUsedThisRound: 0,
        turnCompleted: false,
        delayed: false,
        entityKind: 'pokemon',
      };
    }

    const oppPokemon = side === 'attacker' ? defender : attacker;
    const oppRefId = side === 'attacker' ? defenderRefId : attackerRefId;
    const oppDerived = side === 'attacker' ? defenderDerived : attackerDerived;
    const oppEffectiveAb = oppPokemon ? getEffectiveAbilityId(oppPokemon) : '';
    const entryAbilityPrompt = detectEntryAbilityPrompt({
      combatantRefId: nextRefId,
      pokemonId: preparedPokemon.instanceId,
      pokemonName: preparedPokemon.nickname,
      side,
      abilityId: preparedPokemon.abilityId,
      volatileAbilityId: preparedPokemon.volatileAbilityId,
      heldItemId: isHeldItemActive(preparedPokemon)
        ? preparedPokemon.heldItem
        : undefined,
      currentWeather: activeWeather,
      currentTerrain: activeBattlefield.terrain,
      opponentAbilityIds: oppEffectiveAb ? [oppEffectiveAb] : undefined,
      opponentEffectiveDefense: oppDerived?.effectiveDefense,
      opponentEffectiveSpDefense: oppDerived?.effectiveSpDefense,
      opponentHeldItem: oppPokemon?.heldItem,
      opponentItemKnockedOff: oppPokemon?.itemKnockedOff,
      opponentCurrentWill: oppPokemon?.currentWill,
      opponentRefId: oppRefId ?? undefined,
      opponentHasSubstitute: Boolean(
        oppPokemon?.substituteHp && oppPokemon.substituteHp > 0,
      ),
      opponentIsTransformed: Boolean(oppPokemon?.transformedState),
    });

    const now = Date.now();
    const tsStr = new Date(now).toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const logEntries: CombatLogEntry[] = [
      {
        id: `npc-sub-${now}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: tsStr,
        round: activeArena.round,
        kind: 'info',
        text: `🔴 ${npcTrainer.name} manda in campo ${preparedPokemon.nickname}${
          newTurnEntry ? ` (Iniz. ${newTurnEntry.initiativeTotal})` : ''
        }!`,
      },
      ...eventTexts.map((txt, idx) => ({
        id: `npc-haz-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: tsStr,
        round: activeArena.round,
        kind: 'status' as const,
        text: txt,
      })),
    ];

    const payload: DeployNpcReplacementPayload = {
      npcTrainerId: npcTrainer.id,
      nextPokemonId: preparedPokemon.instanceId,
      slot: side,
      ...(replacedRefId ? { replacedCombatantRefId: replacedRefId } : {}),
      updatedNextPokemon: preparedPokemon,
      ...(newTurnEntry ? { newTurnEntry } : {}),
      entryAbilityPrompt,
      logEntries,
    };

    clearActivePendingReaction();
    setHitResolved(false);
    setWillSpentForRoll(false);
    setOverrideOutOfRange(false);
    setPostMoveAppliedForRoll(false);

    if (isLive) {
      await deployRoomNpcReplacement(payload);
      if (stickyWebDrop) {
        void applyRoomMoveStatChange(side, 'dexterity', -1);
      }
    } else {
      deployNpcReplacement(payload);
      if (stickyWebDrop) {
        applyArenaMoveStatChange(side, 'dexterity', -1);
      }
      patchLiveBattle({
        accuracyResult: null,
        reactionResult: null,
        damageResult: null,
        captureResult: null,
      });
    }
  };

  const handleCompleteBattleWithRewards = async (
    payload: CompleteBattleWithRewardsPayload,
    victoryKeyToDismiss?: string | null,
  ) => {
    if (victoryInFlightRef.current) return;
    victoryInFlightRef.current = true;
    setVictoryBusy(true);
    try {
      if (isLive) {
        await completeRoomBattleWithRewards(payload);
      } else {
        completeBattleWithRewards(payload);
      }
      resetAllArenaTransientState();
      if (victoryKeyToDismiss) {
        setDismissedVictoryKey(victoryKeyToDismiss);
      }
    } finally {
      victoryInFlightRef.current = false;
      setVictoryBusy(false);
    }
  };

  // --- Blocco 2.4-C: Handlers Schieramenti 2v2/Orda, Reazioni Parallele & Subentro Multi-KO ---
  const commitBattleFormation = (payload: BattleFormationPayload) => {
    if (isLive) {
      void setRoomBattleFormation(payload);
    } else {
      setArenaBattleFormation(payload);
    }
  };

  const handleChangeBattleFormat = (nextFormat: BattleFormat) => {
    const nextAllies =
      battleSides.allySideIds.length > 0
        ? battleSides.allySideIds
        : attackerRefId
          ? [attackerRefId]
          : [];
    const nextFoes =
      battleSides.foeSideIds.length > 0
        ? battleSides.foeSideIds
        : defenderRefId
          ? [defenderRefId]
          : [];
    const formatLabel =
      nextFormat === '1v1'
        ? '1v1'
        : nextFormat === '2v2'
          ? '2v2'
          : 'Orda (2–5)';
    setManualTargetIds(undefined);
    commitBattleFormation({
      allySideIds: nextAllies,
      foeSideIds: nextFoes,
      battleFormat: nextFormat,
      attackerId: attackerRefId,
      defenderId: defenderRefId,
      logEntry: {
        kind: 'info',
        text: `Formato lotta impostato su ${formatLabel}.`,
      },
    });
  };

  const handleAddSlotToSide = (side: BattleSide, refId: string) => {
    if (!refId) return;
    const pkmn = resolveCombatantByRef(refId);
    if (!pkmn) return;
    const maxSlots = side === 'ally' ? 4 : 5;
    const currentSideIds =
      side === 'ally' ? battleSides.allySideIds : battleSides.foeSideIds;
    if (currentSideIds.includes(refId) || currentSideIds.length >= maxSlots) {
      return;
    }

    const nextAllies =
      side === 'ally'
        ? [...battleSides.allySideIds, refId]
        : [...battleSides.allySideIds];
    const nextFoes =
      side === 'foe'
        ? [...battleSides.foeSideIds, refId]
        : [...battleSides.foeSideIds];
    const maxSideLen = Math.max(nextAllies.length, nextFoes.length);
    const nextFormat: BattleFormat =
      maxSideLen >= 3
        ? 'horde'
        : maxSideLen === 2
          ? battleSides.format === 'horde'
            ? 'horde'
            : '2v2'
          : battleSides.format;

    let nextTracker: TurnTrackerState | undefined;
    if (activeTurnTracker.active) {
      const input = buildTurnCombatantInput(refId);
      if (input) {
        nextTracker = upsertCombatantInTracker(activeTurnTracker, input, {
          trickRoomActive,
        });
      }
    }

    const nextSides = resolveBattleSides({
      attackerId: attackerRefId ?? nextAllies[0] ?? null,
      defenderId: defenderRefId ?? nextFoes[0] ?? null,
      battlefield: syncBattlefieldSides(
        activeBattlefield,
        nextAllies,
        nextFoes,
        nextFormat,
      ),
    });

    const newEntryPrompts = detectMultiEntryAbilities({
      enteringCombatants: [
        {
          refId,
          pokemon: pkmn,
          side: side === 'ally' ? 'player' : 'foe',
        },
      ],
      sides: nextSides,
      combatantsById: { ...combatantsById, [refId]: pkmn },
      speciesById: data.speciesMap,
      activeBattlefield: {
        terrain: activeBattlefield.terrain,
        weather: activeWeather,
      },
      itemsById: data.itemsMap,
    });

    const mergedEntryPrompts =
      newEntryPrompts.length > 0
        ? [
            ...pendingEntryAbilities,
            ...newEntryPrompts.filter(
              (p) => !pendingEntryAbilities.some((e) => e.id === p.id),
            ),
          ]
        : undefined;

    if (side === 'ally') setAddAllyRefId('');
    else setAddFoeRefId('');
    setManualTargetIds(undefined);

    commitBattleFormation({
      allySideIds: nextAllies,
      foeSideIds: nextFoes,
      battleFormat: nextFormat,
      attackerId: attackerRefId ?? nextAllies[0] ?? null,
      defenderId: defenderRefId ?? nextFoes[0] ?? null,
      ...(nextTracker ? { turnTracker: nextTracker } : {}),
      ...(mergedEntryPrompts
        ? { pendingEntryAbilities: mergedEntryPrompts }
        : {}),
      logEntry: {
        kind: 'info',
        text: `${pkmn.nickname} entra nello schieramento (${
          side === 'ally' ? 'Alleati' : 'Avversari'
        }).`,
      },
    });
  };

  const handleRemoveSlotFromSide = (side: BattleSide, refId: string) => {
    const pkmn = resolveCombatantByRef(refId);
    const nextAllies =
      side === 'ally'
        ? battleSides.allySideIds.filter((id) => id !== refId)
        : [...battleSides.allySideIds];
    const nextFoes =
      side === 'foe'
        ? battleSides.foeSideIds.filter((id) => id !== refId)
        : [...battleSides.foeSideIds];
    const nextAttackerId =
      attackerRefId === refId ? (nextAllies[0] ?? null) : attackerRefId;
    const nextDefenderId =
      defenderRefId === refId ? (nextFoes[0] ?? null) : defenderRefId;

    setManualTargetIds(undefined);
    commitBattleFormation({
      allySideIds: nextAllies,
      foeSideIds: nextFoes,
      battleFormat: battleSides.format,
      attackerId: nextAttackerId,
      defenderId: nextDefenderId,
      logEntry: {
        kind: 'info',
        text: `${pkmn?.nickname ?? refId} rimosso dallo schieramento attivo.`,
      },
    });
  };

  const handleSelectSlotAsAttacker = (refId: string) => {
    if (!refId || refId === attackerRefId) return;
    setHitResolved(false);
    setWillSpentForRoll(false);
    setOverrideOutOfRange(false);
    setManualTargetIds(undefined);
    setLastMultiHitSummary(null);
    if (battleSides.format === '1v1' && refId === defenderRefId) {
      if (isLive) void swapRoomCombatants();
      else swapArenaCombatants();
      return;
    }
    const newFoes = getFoesOf(refId, battleSides).filter((id) => {
      const m = combatantsById[id];
      return Boolean(m && m.currentHp > 0);
    });
    const nextDefId =
      defenderRefId && defenderRefId !== refId && newFoes.includes(defenderRefId)
        ? defenderRefId
        : (newFoes[0] ?? (defenderRefId === refId ? attackerRefId : defenderRefId));
    // P5A-C01: Preserve outgoing combatant's modifiers/transform/mustRecharge and restore incoming slot's saved state
    const prevAtkId = attackerRefId;
    const prevDefId = defenderRefId;
    const nextModsMap: Record<string, StatModifiers> = {
      ...(activeArena.modifiersByRefId ?? {}),
      ...(prevAtkId ? { [prevAtkId]: { ...(activeArena.attackerModifiers ?? {}) } } : {}),
      ...(prevDefId ? { [prevDefId]: { ...(activeArena.defenderModifiers ?? {}) } } : {}),
    };
    const nextChMap: Record<string, DetailedStatModifiers> = {
      ...(activeArena.modifierChannelsByRefId ?? {}),
      ...(prevAtkId ? { [prevAtkId]: { ...(activeArena.attackerModifierChannels ?? {}) } } : {}),
      ...(prevDefId ? { [prevDefId]: { ...(activeArena.defenderModifierChannels ?? {}) } } : {}),
    };
    const nextTransformsMap: Record<string, ActiveTransformation | null> = {
      ...(activeBattlefield.transformsByRefId ?? {}),
      ...(prevAtkId ? { [prevAtkId]: activeBattlefield.attackerTransform ?? null } : {}),
      ...(prevDefId ? { [prevDefId]: activeBattlefield.defenderTransform ?? null } : {}),
    };
    const nextRechargeMap: Record<string, boolean> = {
      ...(activeBattlefield.mustRechargeByRefId ?? {}),
      ...(prevAtkId ? { [prevAtkId]: Boolean(activeBattlefield.attackerMustRecharge) } : {}),
      ...(prevDefId ? { [prevDefId]: Boolean(activeBattlefield.defenderMustRecharge) } : {}),
    };
    const restoredAtkMods = nextModsMap[refId] ?? {};
    const restoredAtkCh = nextChMap[refId] ?? {};
    const restoredAtkTransform = nextTransformsMap[refId] ?? undefined;
    const restoredAtkRecharge = Boolean(nextRechargeMap[refId]);
    const restoredDefMods = nextDefId ? (nextModsMap[nextDefId] ?? {}) : {};
    const restoredDefCh = nextDefId ? (nextChMap[nextDefId] ?? {}) : {};
    const restoredDefTransform = nextDefId ? (nextTransformsMap[nextDefId] ?? undefined) : undefined;
    const restoredDefRecharge = nextDefId ? Boolean(nextRechargeMap[nextDefId]) : false;

    if (isLive) {
      void updateRoomBattlefield({
        transformsByRefId: nextTransformsMap,
        mustRechargeByRefId: nextRechargeMap,
        attackerTransform: restoredAtkTransform,
        defenderTransform: restoredDefTransform,
        attackerMustRecharge: restoredAtkRecharge,
        defenderMustRecharge: restoredDefRecharge,
      });
      if (isTrackerAutoCounting && activeTurnTracker.active) {
        syncTurnTrackerUpdate({
          tracker: activeTurnTracker,
          attackerId: refId,
          ...(nextDefId ? { defenderId: nextDefId } : {}),
        });
      } else {
        void setRoomAttacker(refId);
        if (nextDefId && nextDefId !== defenderRefId) {
          void setRoomDefender(nextDefId);
        }
      }
      for (const [k, v] of Object.entries(restoredAtkMods)) {
        if (typeof v === 'number') void setRoomModifier('attacker', k as keyof StatModifiers, v);
      }
      if (nextDefId && nextDefId !== defenderRefId) {
        for (const [k, v] of Object.entries(restoredDefMods)) {
          if (typeof v === 'number') void setRoomModifier('defender', k as keyof StatModifiers, v);
        }
      }
    } else {
      updateArenaBattlefield({
        transformsByRefId: nextTransformsMap,
        mustRechargeByRefId: nextRechargeMap,
        attackerTransform: restoredAtkTransform,
        defenderTransform: restoredDefTransform,
        attackerMustRecharge: restoredAtkRecharge,
        defenderMustRecharge: restoredDefRecharge,
      });
      setArenaAttacker(refId);
      if (nextDefId && nextDefId !== defenderRefId) {
        setArenaDefender(nextDefId);
      }
      for (const [k, v] of Object.entries(restoredAtkMods)) {
        if (typeof v === 'number') setArenaModifier('attacker', k as keyof StatModifiers, v);
      }
      if (nextDefId && nextDefId !== defenderRefId) {
        for (const [k, v] of Object.entries(restoredDefMods)) {
          if (typeof v === 'number') setArenaModifier('defender', k as keyof StatModifiers, v);
        }
      }
    }
    void restoredAtkCh;
    void restoredDefCh;
  };

  const handleToggleManualTarget = (refId: string) => {
    if (!refId) return;
    const currentTargets =
      manualTargetIds !== undefined
        ? manualTargetIds
        : (resolvedMoveTargets?.targetRefIds ?? []);
    const exists = currentTargets.includes(refId);
    const nextTargets = exists
      ? currentTargets.filter((id) => id !== refId)
      : [...currentTargets, refId];
    setManualTargetIds(nextTargets);
  };

  const handleQuickResolveParallelReaction = (
    prompt: PendingReactionPrompt,
    action: 'evasion' | 'take_hit' | 'shield',
  ) => {
    const targetMon = resolveCombatantByRef(prompt.defenderRefId);
    const targetSp = targetMon ? data.speciesMap[targetMon.speciesId] : undefined;
    const promptAtkMon = resolveCombatantByRef(prompt.attackerRefId) ?? attacker;
    const promptAtkSp = promptAtkMon
      ? data.speciesMap[promptAtkMon.speciesId]
      : attackerSpecies;
    const moveObj = data.movesMap[prompt.moveId] ?? selectedMove;
    const defEntry = activeTurnTracker.entries.find(
      (e) => e.refId === prompt.defenderRefId,
    );
    const defActionsUsed = defEntry?.actionsUsed ?? (
      prompt.defenderRefId === defenderRefId
        ? Math.max(0, effectiveDefenderActionNumber - 1)
        : 0
    );
    const defIgnoredPain = effectiveSceneIgnoredPain[prompt.defenderRefId] ?? 0;

    let payload: ResolvePendingReactionByIdInput;
    if (action === 'evasion' && targetMon && targetSp && promptAtkSp && moveObj) {
      const targetMods =
        activeArena.modifiersByRefId?.[prompt.defenderRefId] ??
        (prompt.defenderRefId === defenderRefId
          ? activeArena.defenderModifiers
          : undefined);
      const res = resolveReaction(
        'evasion',
        targetMon,
        targetSp,
        promptAtkSp,
        prompt.accuracySuccesses + defActionsUsed,
        moveObj,
        activeDefenseMode,
        data.typeChart,
        {
          defenderModifiers: targetMods,
          ignoredPainSuccesses: defIgnoredPain,
          defenderTransform:
            activeBattlefield.transformsByRefId?.[prompt.defenderRefId] ??
            (prompt.defenderRefId === defenderRefId
              ? activeBattlefield.defenderTransform
              : undefined),
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          itemsMap: data.itemsMap,
        },
      );
      if (!res.allowed) {
        logCombatEvent(
          'reaction',
          `${targetMon.nickname} non può usare Schivata: ${res.blockedReason ?? res.summaryText}`,
        );
        return;
      }
      payload = {
        promptId: prompt.id,
        batchId: prompt.batchId,
        defenderRefId: prompt.defenderRefId,
        status: 'resolved',
        choice: 'dodge',
        reactionSuccesses: res.netSuccesses,
        reactionNegatedHit: res.succeeded,
        reactionDamageReduction: 0,
        summary: res.succeeded
          ? `Schivato (${res.netSuccesses} succ., 0 danni)`
          : `Schivata fallita (${res.netSuccesses} succ.)`,
        incrementActionOnReaction: true,
        logEntry: {
          kind: 'reaction',
          text: `${targetMon.nickname} tenta Schivata: ${res.summaryText}`,
        },
      };
    } else if (action === 'shield') {
      const defShieldMove = targetMon
        ? targetMon.knownMoveIds
            .map((mid) => data.movesMap[mid])
            .find((m): m is MoveData => Boolean(m?.isShield))
        : undefined;
      const reduction = defShieldMove?.shieldReduction ?? 3;
      payload = {
        promptId: prompt.id,
        batchId: prompt.batchId,
        defenderRefId: prompt.defenderRefId,
        status: 'resolved',
        choice: 'shield',
        reactionNegatedHit: false,
        reactionDamageReduction: reduction,
        summary: `Scudo (−${reduction} danni)`,
        incrementActionOnReaction: true,
        logEntry: {
          kind: 'reaction',
          text: `${prompt.defenderName} alza lo Scudo (−${reduction} danni).`,
        },
      };
    } else {
      payload = {
        promptId: prompt.id,
        batchId: prompt.batchId,
        defenderRefId: prompt.defenderRefId,
        status: 'resolved',
        choice: 'take_hit',
        reactionNegatedHit: false,
        reactionDamageReduction: 0,
        summary: 'Incassa il colpo',
        logEntry: {
          kind: 'reaction',
          text: `${prompt.defenderName} incassa il colpo.`,
        },
      };
    }

    if (isLive) {
      void resolveRoomPendingReactionById(payload);
    } else {
      resolveArenaPendingReactionById(payload);
    }
  };

  const handleClearParallelReactions = () => {
    const batchId = activePendingReactions[0]?.batchId;
    if (isLive) {
      void clearRoomPendingReactions(batchId, {
        kind: 'reaction',
        text: 'Coda reazioni parallele ripulita dal Master.',
      });
    } else {
      clearArenaPendingReactions(batchId, {
        kind: 'reaction',
        text: 'Coda reazioni parallele ripulita dal Master.',
      });
    }
  };

  const handlePlayerResolvePendingReactionById = (
    prompt: PendingReactionPrompt,
    choice: 'dodge' | 'clash' | 'reaction_move' | 'take_hit',
    reactionMove?: MoveData,
  ) => {
    const targetMon = resolveCombatantByRef(prompt.defenderRefId);
    const targetSp = targetMon ? data.speciesMap[targetMon.speciesId] : undefined;
    const atkMon = resolveCombatantByRef(prompt.attackerRefId) ?? attacker;
    const atkSp = atkMon ? data.speciesMap[atkMon.speciesId] : attackerSpecies;
    const moveObj = data.movesMap[prompt.moveId] ?? selectedMove;
    const defEntry = activeTurnTracker.entries.find(
      (e) => e.refId === prompt.defenderRefId,
    );
    const defActionsUsed = defEntry?.actionsUsed ?? (
      prompt.defenderRefId === defenderRefId
        ? Math.max(0, effectiveDefenderActionNumber - 1)
        : 0
    );
    const defIgnoredPain = effectiveSceneIgnoredPain[prompt.defenderRefId] ?? 0;

    let payload: ResolvePendingReactionByIdInput;
    if (
      (choice === 'dodge' || choice === 'clash') &&
      targetMon &&
      targetSp &&
      atkSp &&
      moveObj
    ) {
      const targetMods =
        activeArena.modifiersByRefId?.[prompt.defenderRefId] ??
        (prompt.defenderRefId === defenderRefId
          ? activeArena.defenderModifiers
          : undefined);
      const reactKind = choice === 'dodge' ? 'evasion' : 'clash';
      const resolvedClashMove =
        reactKind === 'clash'
          ? (reactionMove && reactionMove.category !== 'Support'
              ? reactionMove
              : targetMon.knownMoveIds
                  .map((mid) => data.movesMap[mid])
                  .find(
                    (m): m is MoveData =>
                      Boolean(m && m.category !== 'Support'),
                  ))
          : undefined;
      const res = resolveReaction(
        reactKind,
        targetMon,
        targetSp,
        atkSp,
        prompt.accuracySuccesses + defActionsUsed,
        moveObj,
        activeDefenseMode,
        data.typeChart,
        {
          defenderModifiers: targetMods,
          ignoredPainSuccesses: defIgnoredPain,
          clashMove: resolvedClashMove,
          defenderTransform:
            activeBattlefield.transformsByRefId?.[prompt.defenderRefId] ??
            (prompt.defenderRefId === defenderRefId
              ? activeBattlefield.defenderTransform
              : undefined),
          attackerTransform:
            activeBattlefield.transformsByRefId?.[prompt.attackerRefId] ??
            (prompt.attackerRefId === attackerRefId
              ? activeBattlefield.attackerTransform
              : undefined),
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          itemsMap: data.itemsMap,
        },
      );
      if (!res.allowed) {
        logCombatEvent(
          'reaction',
          `${targetMon.nickname} non può usare ${choice === 'dodge' ? 'Schivata' : 'Contrasto'}: ${res.blockedReason ?? res.summaryText}`,
        );
        return;
      }

      const clashNotes: string[] = [];
      if (
        reactKind === 'clash' &&
        res.succeeded &&
        (res.clashDamageToDefender > 0 || res.clashDamageToAttacker > 0)
      ) {
        if (res.clashDamageToDefender > 0) {
          const dDmg = applyDamageToPokemon(
            targetMon,
            targetSp,
            res.clashDamageToDefender,
            activeDefenseMode,
            { itemsMap: data.itemsMap },
          );
          const dBerry = applyHeldBerryCheck(dDmg.updatedPokemon, targetSp);
          mutateCombatantPokemon(prompt.defenderRefId, dBerry.pokemon);
          clashNotes.push(`${targetMon.nickname} −${dDmg.actualDamage} PS`);
          if (dBerry.logText) clashNotes.push(dBerry.logText);
        }
        if (
          res.clashDamageToAttacker > 0 &&
          atkMon &&
          prompt.attackerRefId &&
          prompt.attackerRefId !== prompt.defenderRefId
        ) {
          const aDmg = applyDamageToPokemon(
            atkMon,
            atkSp,
            res.clashDamageToAttacker,
            activeDefenseMode,
            { itemsMap: data.itemsMap },
          );
          const aBerry = applyHeldBerryCheck(aDmg.updatedPokemon, atkSp);
          mutateCombatantPokemon(prompt.attackerRefId, aBerry.pokemon);
          clashNotes.push(`${atkMon.nickname} −${aDmg.actualDamage} PS`);
          if (aBerry.logText) clashNotes.push(aBerry.logText);
        }
      }

      payload = {
        promptId: prompt.id,
        batchId: prompt.batchId,
        defenderRefId: prompt.defenderRefId,
        status: 'resolved',
        choice,
        reactionSuccesses: res.netSuccesses,
        reactionNegatedHit: res.succeeded,
        reactionDamageReduction: 0,
        summary: res.succeeded
          ? choice === 'dodge'
            ? `Schivato (${res.netSuccesses} succ., 0 danni)`
            : `Contrastato (${res.netSuccesses} succ.${clashNotes.length > 0 ? ` • ${clashNotes.join(', ')}` : ', 0 danni'})`
          : `${choice === 'dodge' ? 'Schivata' : 'Contrasto'} fallito (${res.netSuccesses} succ.)`,
        incrementActionOnReaction: true,
        logEntry: {
          kind: 'reaction',
          text: `${targetMon.nickname} tenta ${choice === 'dodge' ? 'Schivata' : 'Contrasto'}: ${res.summaryText}${clashNotes.length > 0 ? ` • Contrasto applicato: ${clashNotes.join(' • ')}` : ''}`,
        },
      };
    } else if (choice === 'reaction_move' && reactionMove) {
      const reduction = reactionMove.isShield
        ? (reactionMove.shieldReduction ?? 3)
        : 0;
      const isProtect =
        reactionMove.id === 'protect' ||
        reactionMove.id === 'detect' ||
        reactionMove.id === 'spiky-shield' ||
        reactionMove.id === 'kings-shield';
      payload = {
        promptId: prompt.id,
        batchId: prompt.batchId,
        defenderRefId: prompt.defenderRefId,
        status: 'resolved',
        choice: reactionMove.isShield ? 'shield' : 'reaction_move',
        reactionNegatedHit: isProtect,
        reactionDamageReduction: reduction,
        summary: isProtect
          ? `${reactionMove.nameIt} (attacco bloccato!)`
          : reduction > 0
            ? `${reactionMove.nameIt} (−${reduction} danni)`
            : `Reazione: ${reactionMove.nameIt}`,
        incrementActionOnReaction: true,
        logEntry: {
          kind: 'reaction',
          text: `${prompt.defenderName} usa mossa di reazione ${reactionMove.nameIt}${
            reduction > 0 ? ` (−${reduction} danni)` : ''
          }.`,
        },
      };
    } else {
      payload = {
        promptId: prompt.id,
        batchId: prompt.batchId,
        defenderRefId: prompt.defenderRefId,
        status: 'resolved',
        choice: 'take_hit',
        reactionNegatedHit: false,
        reactionDamageReduction: 0,
        summary: 'Incassa il colpo',
        logEntry: {
          kind: 'reaction',
          text: `${prompt.defenderName} incassa il colpo.`,
        },
      };
    }

    if (isLive) {
      void resolveRoomPendingReactionById(payload);
    } else {
      resolveArenaPendingReactionById(payload);
    }
  };

  const handleDeployConfirmedMultiKoReplacements = async (
    confirmed: Array<{
      side: BattleSide;
      koRefId: string;
      koName: string;
      replacementRefId: string;
    }>,
  ) => {
    if (confirmed.length === 0 || multiKoInFlightRef.current) return;
    multiKoInFlightRef.current = true;
    setMultiKoBusy(true);
    try {

    const replacements: MultiKoReplacementEntry[] = [];
    const logEntries: CombatLogEntry[] = [];
    const updatedMap: Record<string, PokemonInstance | undefined> = {
      ...combatantsById,
    };
    const nextAllies = [...battleSides.allySideIds];
    const nextFoes = [...battleSides.foeSideIds];
    const enteringForAbilities: Array<{
      refId: string;
      pokemon: PokemonInstance;
      side: 'attacker' | 'defender' | 'player' | 'foe';
    }> = [];

    for (const item of confirmed) {
      const rawMon = resolveCombatantByRef(item.replacementRefId);
      if (!rawMon) continue;
      const sp = data.speciesMap[rawMon.speciesId];
      let prepared = cleanPokemonAfterBattle(rawMon);
      const notes: string[] = [];

      const sideHazards =
        item.side === 'ally'
          ? activeBattlefield.attackerHazards
          : activeBattlefield.defenderHazards;
      if (sp && sideHazards.length > 0) {
        const hazRes = resolveEntryHazardsOnSwitch(
          prepared,
          sp,
          sideHazards,
          data.typeChart,
          activeDefenseMode,
        );
        prepared = hazRes.updatedPokemon;
        notes.push(...hazRes.events);
        if (hazRes.dexModifierDelta < 0) {
          const targetStatSide =
            item.side === 'ally' ? 'attacker' : 'defender';
          if (isLive) {
            void applyRoomMoveStatChange(targetStatSide, 'dexterity', -1);
          } else {
            applyArenaMoveStatChange(targetStatSide, 'dexterity', -1);
          }
        }
      }
      const outgoingMon = combatantsById[item.koRefId];
      if (outgoingMon) {
        mutateCombatantPokemon(item.koRefId, (p) => ({
          ...clearSwitchResetVolatiles(p),
          choiceLockedMoveId: null,
          flinched: false,
          trappedRounds: 0,
          chargingMove: null,
          outOfRange: null,
        }));
      }
      if (sp) {
        const berryCheck = applyHeldBerryCheck(prepared, sp);
        prepared = berryCheck.pokemon;
        if (berryCheck.logText) notes.push(berryCheck.logText);
      }

      const derived = sp
        ? calculateDerivedStats(prepared, sp, activeDefenseMode, undefined, {
            weather: activeWeather,
            terrain: activeBattlefield.terrain,
            tailwindActive:
              item.side === 'ally'
                ? (activeBattlefield.attackerTailwindRounds ?? 0) > 0
                : (activeBattlefield.defenderTailwindRounds ?? 0) > 0,
          })
        : null;

      replacements.push({
        side: item.side,
        replacedRefId: item.koRefId,
        replacementRefId: item.replacementRefId,
        replacementDisplayName: prepared.nickname,
        replacementBaseInitiative: derived?.baseInitiative ?? 1,
        replacementOwnerId: combatantOwnerById[item.replacementRefId],
        updatedReplacementPokemon: prepared,
      });

      updatedMap[item.replacementRefId] = prepared;
      const targetList = item.side === 'ally' ? nextAllies : nextFoes;
      const idx = targetList.indexOf(item.koRefId);
      if (idx !== -1) targetList[idx] = item.replacementRefId;
      else if (!targetList.includes(item.replacementRefId)) {
        targetList.push(item.replacementRefId);
      }

      if (prepared.currentHp > 0) {
        enteringForAbilities.push({
          refId: item.replacementRefId,
          pokemon: prepared,
          side: item.side === 'ally' ? 'player' : 'foe',
        });
      }

      logEntries.push(
        buildCombatLogEntry(
          'info',
          `🔄 Subentro Multi-KO (${
            item.side === 'ally' ? 'Alleati' : 'Avversari'
          }): ${prepared.nickname} sostituisce ${item.koName}${
            notes.length > 0 ? ` • ${notes.join(' • ')}` : ''
          }.`,
          `-mko-${item.replacementRefId}`,
        ),
      );
    }

    if (replacements.length === 0) return;

    const projectedSides = resolveBattleSides({
      attackerId: nextAllies[0] ?? attackerRefId,
      defenderId: nextFoes[0] ?? defenderRefId,
      battlefield: syncBattlefieldSides(
        activeBattlefield,
        nextAllies,
        nextFoes,
        battleSides.format,
      ),
    });

    const entryAbilityPrompts = detectMultiEntryAbilities({
      enteringCombatants: enteringForAbilities,
      sides: projectedSides,
      combatantsById: updatedMap,
      speciesById: data.speciesMap,
      activeBattlefield: {
        terrain: activeBattlefield.terrain,
        weather: activeWeather,
      },
      itemsById: data.itemsMap,
    });

    const payload: MultiKoReplacementsPayload = {
      replacements,
      ...(entryAbilityPrompts.length > 0 ? { entryAbilityPrompts } : {}),
      logEntries,
      trickRoomActive,
    };

    setMultiKoSelections({});
    setManualTargetIds(undefined);

    if (isLive) {
      await deployRoomMultiKoReplacements(payload);
    } else {
      deployMultiKoReplacements(payload);
    }
    } finally {
      multiKoInFlightRef.current = false;
      setMultiKoBusy(false);
    }
  };

  const handleDeployAllMultiKoReplacements = async () => {
    const confirmed: Array<{
      side: BattleSide;
      koRefId: string;
      koName: string;
      replacementRefId: string;
    }> = [];
    for (const slot of multiKoQueue) {
      const chosen = effectiveMultiKoSelections[slot.koRefId];
      if (!chosen || chosen === '__none__') continue;
      confirmed.push({
        side: slot.side,
        koRefId: slot.koRefId,
        koName: slot.koName,
        replacementRefId: chosen,
      });
    }
    if (confirmed.length === 0) return;
    await handleDeployConfirmedMultiKoReplacements(confirmed);
  };

  const handleSwitchCombatant = async (
    side: 'attacker' | 'defender',
    nextId: string | null,
    options?: {
      isPivot?: boolean;
      passesStatBoosts?: boolean;
      savedActionNumber?: number;
      savedModifiers?: StatModifiers;
      savedInit?: InitiativeRollResult | null;
      pivotMoveNameIt?: string;
      isBatonPass?: boolean;
      batonPassPayload?: BatonPassPayload;
      outgoingPokemonId?: string;
    },
  ) => {
    const outgoing = side === 'attacker' ? attacker : defender;
    const outgoingRefId = side === 'attacker' ? attackerRefId : defenderRefId;
    const isActuallyChanging = Boolean(outgoingRefId && nextId !== outgoingRefId);
    if (side === 'attacker' && isActuallyChanging) {
      setManualTargetIds(undefined);
      setLastMultiHitSummary(null);
    }

    const incomingCandidate = resolveCombatantByRef(nextId);
    const incomingNpcOwner =
      incomingCandidate && !options?.isPivot
        ? findNpcTrainerForPokemon(
            activeNpcRoster,
            incomingCandidate.instanceId,
            activeArena.activeNpcTrainerId,
          )
        : null;

    if (incomingNpcOwner && incomingCandidate && isActuallyChanging) {
      // Clear volatile state on outgoing before atomic NPC deploy
      if (outgoing && outgoingRefId) {
        if (
          outgoing.choiceLockedMoveId ||
          outgoing.flinched ||
          (outgoing.trappedRounds ?? 0) > 0 ||
          outgoing.chargingMove ||
          outgoing.outOfRange ||
          outgoing.transformedState ||
          (outgoing.substituteHp ?? 0) > 0 ||
          (outgoing.perishSongRounds ?? 0) > 0
        ) {
          mutateCombatantPokemon(outgoingRefId, (p) => ({
            ...clearSwitchResetVolatiles(p),
            choiceLockedMoveId: null,
            flinched: false,
            trappedRounds: 0,
            chargingMove: null,
            outOfRange: null,
          }));
        }
      }
      void handleDeployNpcReplacement(
        incomingNpcOwner,
        incomingCandidate,
        side,
        outgoingRefId,
      );
      return;
    }

    // Clear any pending reaction window when switching combatants
    if (isActuallyChanging) {
      clearActivePendingReaction();
      if (pendingEmergencyPivot?.side === side) {
        setPendingEmergencyPivot(null);
      }
    }

    const isBatonPassSwitch = Boolean(
      options?.isBatonPass &&
        outgoing &&
        incomingCandidate &&
        nextId &&
        isActuallyChanging,
    );

    // Reset Choice lock, 2-turn state, and volatile badges on the outgoing Pokémon
    // On normal switches (non-Staffetta), also clear Transform, Substitute, and Perish Song
    if (outgoing && outgoingRefId && isActuallyChanging) {
      const needsReset =
        outgoing.choiceLockedMoveId ||
        outgoing.flinched ||
        (outgoing.trappedRounds ?? 0) > 0 ||
        outgoing.chargingMove ||
        outgoing.outOfRange ||
        (!isBatonPassSwitch &&
          (outgoing.transformedState ||
            (outgoing.substituteHp ?? 0) > 0 ||
            (outgoing.perishSongRounds ?? 0) > 0));
      if (needsReset) {
        mutateCombatantPokemon(outgoingRefId, (p) => ({
          ...(isBatonPassSwitch ? p : clearSwitchResetVolatiles(p)),
          choiceLockedMoveId: null,
          flinched: false,
          trappedRounds: 0,
          chargingMove: null,
          outOfRange: null,
        }));
      }
    }

    if (isBatonPassSwitch && outgoing && incomingCandidate && nextId) {
      const batonArgs = {
        side,
        outgoingPokemonId: options?.outgoingPokemonId ?? outgoing.instanceId,
        incomingPokemonId: incomingCandidate.instanceId,
        incomingRefId: nextId,
        batonPassPayload: options?.batonPassPayload,
      };
      if (isLive) {
        await applyRoomBatonPassSwitch(batonArgs);
      } else {
        applyLocalBatonPassSwitch(batonArgs);
        patchLiveBattle({
          accuracyResult: null,
          reactionResult: null,
          damageResult: null,
          captureResult: null,
        });
      }
    } else if (isLive) {
      if (side === 'attacker') await setRoomAttacker(nextId);
      else await setRoomDefender(nextId);
    } else {
      if (side === 'attacker') setArenaAttacker(nextId);
      else setArenaDefender(nextId);
      patchLiveBattle({
        accuracyResult: null,
        reactionResult: null,
        damageResult: null,
        captureResult: null,
      });
    }

    // P5A-C07: Keep allySideIds / foeSideIds in sync when switching a slot
    if (isActuallyChanging && outgoingRefId && nextId) {
      const nextAllyIds = (activeBattlefield.allySideIds ?? []).map((id) =>
        id === outgoingRefId ? nextId : id,
      );
      const nextFoeIds = (activeBattlefield.foeSideIds ?? []).map((id) =>
        id === outgoingRefId ? nextId : id,
      );
      const sidesChanged =
        nextAllyIds.some((id, idx) => id !== activeBattlefield.allySideIds?.[idx]) ||
        nextFoeIds.some((id, idx) => id !== activeBattlefield.foeSideIds?.[idx]);
      if (sidesChanged) {
        if (isLive) {
          await updateRoomBattlefield({
            allySideIds: nextAllyIds,
            foeSideIds: nextFoeIds,
          });
        } else {
          updateArenaBattlefield({
            allySideIds: nextAllyIds,
            foeSideIds: nextFoeIds,
          });
        }
      }
    }
    setPostMoveAppliedForRoll(false);
    setHitResolved(false);
    setWillSpentForRoll(false);
    setOverrideOutOfRange(false);

    const incoming = resolveCombatantByRef(nextId);
    const incomingSpecies = incoming
      ? data.speciesMap[incoming.speciesId]
      : undefined;

    // Update Turn Tracker on switch (Pivot vs Standard)
    if (
      isActuallyChanging &&
      activeTurnTracker.active &&
      outgoingRefId &&
      nextId &&
      incoming &&
      incomingSpecies &&
      activeTurnTracker.entries.some((e) => e.refId === outgoingRefId)
    ) {
      const incomingInput = buildTurnCombatantInput(nextId);
      const replacement: TurnTrackerSwitchInput = {
        refId: nextId,
        ownerId: incomingInput?.ownerId,
        displayName: incoming.nickname,
        side: incomingInput?.side,
        baseInitiative:
          incomingInput?.baseInitiative ??
          calculateDerivedStats(incoming, incomingSpecies, activeDefenseMode, undefined, {
            weather: activeWeather,
            terrain: activeBattlefield.terrain,
            tailwindActive:
              side === 'attacker'
                ? (activeBattlefield.attackerTailwindRounds ?? 0) > 0
                : (activeBattlefield.defenderTailwindRounds ?? 0) > 0,
          }).baseInitiative,
      };
      const switchRes = replaceCombatantOnSwitch(
        activeTurnTracker,
        outgoingRefId,
        replacement,
        {
          isPivot: Boolean(options?.isPivot),
          trickRoomActive,
        },
      );
      const updatedEntry = switchRes.tracker.entries.find(
        (e) => e.refId === nextId,
      );
      syncTurnTrackerUpdate({
        tracker: switchRes.tracker,
        ...(side === 'attacker' && updatedEntry
          ? { attackerActionNumber: getNextActionNumberForEntry(updatedEntry) }
          : {}),
        ...(side === 'defender' && updatedEntry
          ? { defenderActionNumber: getNextActionNumberForEntry(updatedEntry) }
          : {}),
      });
      if (!options?.isPivot && (switchRes.overSwitchLimit || (updatedEntry && isOverRoundSwitchLimit(updatedEntry)))) {
        const warnText = `⚠️ Cambio #${switchRes.switchesUsedThisRound} nel Round per ${incoming.nickname} (oltre i ${FREE_SWITCHES_PER_ROUND} cambi gratuiti per Round — nota non bloccante).`;
        setSwitchLimitWarning(warnText);
        logCombatEvent('info', warnText);
      } else {
        setSwitchLimitWarning(null);
      }
    }

    if (options?.isPivot) {
      // Preserve Initiative and Actions on Pivot Switch
      if (options.savedActionNumber && options.savedActionNumber > 1) {
        if (isLive) {
          void setRoomActionNumber(side, options.savedActionNumber);
        } else {
          setArenaActionNumber(side, options.savedActionNumber);
        }
      }
      if (side === 'attacker' && options.savedInit) {
        patchLiveBattle({ attackerInit: options.savedInit });
      } else if (side === 'defender' && options.savedInit) {
        patchLiveBattle({ defenderInit: options.savedInit });
      }
      if (!isBatonPassSwitch && options.passesStatBoosts && options.savedModifiers) {
        for (const [statKey, val] of Object.entries(options.savedModifiers)) {
          if (typeof val === 'number' && val !== 0) {
            const key = statKey as keyof StatModifiers;
            if (isLive) {
              void setRoomModifier(side, key, val);
            } else {
              setArenaModifier(side, key, val);
            }
          }
        }
      }
      setPendingPivotSwitch(null);
      if (!isBatonPassSwitch) {
        logCombatEvent(
          'info',
          `🔄 Cambio Pivot (${options.pivotMoveNameIt ?? 'Pivot'}): entra ${
            incoming?.nickname ?? 'nuovo Pokémon'
          } mantenendo Iniziativa e Azioni${
            options.passesStatBoosts ? ' (Modificatori trasferiti!)' : ''
          }.`,
        );
      }
    }

    // Apply entry hazards on the target side for the incoming Pokémon
    let incomingForEntry = incoming;
    if (incoming && nextId && incomingSpecies && isActuallyChanging) {
      const sideHazards =
        side === 'attacker'
          ? activeBattlefield.attackerHazards
          : activeBattlefield.defenderHazards;
      if (sideHazards.length > 0) {
        const hazRes = resolveEntryHazardsOnSwitch(
          incoming,
          incomingSpecies,
          sideHazards,
          data.typeChart,
          activeDefenseMode,
        );
        const berryCheck = applyHeldBerryCheck(
          hazRes.updatedPokemon,
          incomingSpecies,
        );
        incomingForEntry = berryCheck.pokemon;
        mutateCombatantPokemon(nextId, berryCheck.pokemon);
        if (hazRes.dexModifierDelta < 0) {
          if (isLive) {
            void applyRoomMoveStatChange(side, 'dexterity', -1);
          } else {
            applyArenaMoveStatChange(side, 'dexterity', -1);
          }
        }
        const hazEvents = [
          ...hazRes.events,
          ...(berryCheck.logText ? [berryCheck.logText] : []),
        ];
        if (hazEvents.length > 0) {
          logCombatEvent('status', hazEvents.join(' • '));
        }
      }
    }

    if (incomingForEntry && incomingForEntry.currentHp > 0 && nextId && isActuallyChanging) {
      const oppPkmn = side === 'attacker' ? defender : attacker;
      const oppRefId = side === 'attacker' ? defenderRefId : attackerRefId;
      const oppDerived = side === 'attacker' ? defenderDerived : attackerDerived;
      const oppEffectiveAb = oppPkmn ? getEffectiveAbilityId(oppPkmn) : '';
      enqueueDetectedEntryAbilities([
        {
          refId: nextId,
          pokemon: incomingForEntry,
          side,
          opponentAbilityIds: oppEffectiveAb ? [oppEffectiveAb] : undefined,
          opponentRefId: oppRefId ?? undefined,
          opponentPokemon: oppPkmn,
          opponentDerived: oppDerived,
        },
      ]);
    }
  };

  const emergencyPivotCandidates = useMemo<
    Array<{ refId: string; pokemon: PokemonInstance }>
  >(() => {
    if (!pendingEmergencyPivot) return [];
    const { fromRefId, pokemonId } = pendingEmergencyPivot;
    const npc = findNpcTrainerForPokemon(
      activeNpcRoster,
      pokemonId,
      activeArena.activeNpcTrainerId,
    );
    if (npc) {
      return getAliveNpcTeamPokemon(npc)
        .filter((p) => p.instanceId !== pokemonId)
        .map((p) => ({
          refId: isLive ? makeCombatantRef('wild', p.instanceId) : p.instanceId,
          pokemon: p,
        }));
    }
    if (isLive) {
      const rc = resolveRoomCombatant(roomCombatants, fromRefId);
      if (rc) {
        return roomCombatants
          .filter(
            (c) =>
              c.ownerId === rc.ownerId &&
              c.refId !== fromRefId &&
              c.pokemon.currentHp > 0,
          )
          .map((c) => ({ refId: c.refId, pokemon: c.pokemon }));
      }
      return [];
    }
    if (team.some((p) => p.instanceId === pokemonId)) {
      return team
        .filter((p) => p.instanceId !== pokemonId && p.currentHp > 0)
        .map((p) => ({ refId: p.instanceId, pokemon: p }));
    }
    return wildRoster
      .filter((p) => p.instanceId !== pokemonId && p.currentHp > 0)
      .map((p) => ({ refId: p.instanceId, pokemon: p }));
  }, [
    pendingEmergencyPivot,
    activeNpcRoster,
    activeArena.activeNpcTrainerId,
    isLive,
    roomCombatants,
    team,
    wildRoster,
  ]);

  const handleCompleteEmergencyPivot = (nextRefId: string) => {
    if (!pendingEmergencyPivot) return;
    const pivotInfo = pendingEmergencyPivot;
    setPendingEmergencyPivot(null);
    const resolved = resolveCombatantByRef(nextRefId);
    if (resolved) {
      handleSwitchCombatant(pivotInfo.side, nextRefId, {
        isPivot: true,
        passesStatBoosts: false,
        savedActionNumber: pivotInfo.savedActionNumber,
        savedInit: pivotInfo.savedInit,
        pivotMoveNameIt: "Uscita d'Emergenza",
      });
      return;
    }
    const npc = findNpcTrainerForPokemon(
      activeNpcRoster,
      pivotInfo.pokemonId,
      activeArena.activeNpcTrainerId,
    );
    const nextMember = npc?.team.find(
      (p) =>
        p.instanceId === nextRefId ||
        makeCombatantRef('wild', p.instanceId) === nextRefId,
    );
    if (npc && nextMember) {
      void handleDeployNpcReplacement(
        npc,
        nextMember,
        pivotInfo.side,
        pivotInfo.fromRefId,
      );
    }
  };

  const applyPostMoveEffectsUnified = (
    damageDealt: number,
    chanceResults?: DamageRollResult['chanceResults'],
    overrides?: {
      currentAttacker?: PokemonInstance;
      currentDefender?: PokemonInstance;
    },
  ): {
    updatedAttacker: PokemonInstance | null;
    updatedDefender: PokemonInstance | null;
    events: string[];
  } => {
    const curAttacker = overrides?.currentAttacker ?? attacker;
    const curDefender = overrides?.currentDefender ?? defender;
    if (!curAttacker || !selectedMove) {
      return {
        updatedAttacker: curAttacker ?? null,
        updatedDefender: curDefender ?? null,
        events: [],
      };
    }

    const postRes = resolvePostMoveEffects({
      move: selectedMove,
      attacker: curAttacker,
      defender: curDefender ?? undefined,
      attackerTypes: attackerSpecies?.types,
      defenderTypes: defenderSpecies?.types,
      attackerMaxHp: attackerDerived?.maxHp,
      attackerTransform: activeBattlefield.attackerTransform,
      defenderTransform: activeBattlefield.defenderTransform,
      damageDealt,
      weather: activeWeather,
      terrain: activeBattlefield.terrain,
      chanceResults,
      itemsMap: data.itemsMap,
    });

    let nextAttacker = curAttacker;
    let nextDefender = curDefender;

    // 1. Drain + Shell Bell healing to attacker (only if still conscious)
    if (
      postRes.attackerHealHp > 0 &&
      nextAttacker.currentHp > 0 &&
      attackerDerived
    ) {
      nextAttacker = {
        ...nextAttacker,
        currentHp: Math.min(
          attackerDerived.maxHp,
          nextAttacker.currentHp + postRes.attackerHealHp,
        ),
      };
    }

    if (postRes.attackerSelfHpCost && postRes.attackerSelfHpCost > 0) {
      nextAttacker = {
        ...nextAttacker,
        currentHp: Math.max(0, nextAttacker.currentHp - postRes.attackerSelfHpCost),
      };
    }
    if (postRes.clearAttackerTrapped) {
      nextAttacker = { ...nextAttacker, trappedRounds: 0 };
    }
    if (postRes.clearAttackerLeechSeed) {
      nextAttacker = { ...nextAttacker, isSeeded: false };
    }

    // 2. Weather (+ Weather Rock bonus rounds)
    if (postRes.nextWeather) {
      applyWeatherChangeUnified(postRes.nextWeather, postRes.weatherRounds);
    }

    // 3. Terrain, Screens, Entry Hazards & Tailwind
    const bfPatch: Partial<BattlefieldState> = {};
    if (postRes.nextTerrain) {
      bfPatch.terrain = postRes.nextTerrain;
      setTerrainRoundsLeft(postRes.terrainRounds);
    }
    if (postRes.clearAllHazards) {
      bfPatch.attackerHazards = [];
      bfPatch.defenderHazards = [];
    } else if (postRes.clearAttackerHazards) {
      bfPatch.attackerHazards = [];
    }
    if (postRes.clearAllScreens) {
      bfPatch.attackerScreens = [];
      bfPatch.defenderScreens = [];
    }
    if (postRes.setAttackerTailwindRounds && postRes.setAttackerTailwindRounds > 0) {
      bfPatch.attackerTailwindRounds = postRes.setAttackerTailwindRounds;
      if (getEffectiveAbilityId(nextAttacker) === 'vento-propizio') {
        if (isLive) void applyRoomMoveStatChange('attacker', 'strength', 1);
        else applyArenaMoveStatChange('attacker', 'strength', 1);
      }
    }
    if (postRes.addAttackerScreen) {
      const sc = postRes.addAttackerScreen;
      if (!activeBattlefield.attackerScreens.includes(sc)) {
        bfPatch.attackerScreens = [...activeBattlefield.attackerScreens, sc];
      }
      setScreenRoundsLeft((prev) => ({
        ...prev,
        attacker: { ...prev.attacker, [sc]: postRes.screenRounds },
      }));
    }
    if (postRes.addDefenderHazard) {
      const hz = postRes.addDefenderHazard;
      const baseHaz = bfPatch.defenderHazards ?? activeBattlefield.defenderHazards;
      if (!baseHaz.includes(hz)) {
        bfPatch.defenderHazards = [...baseHaz, hz];
      }
    }
    if (Object.keys(bfPatch).length > 0) {
      patchBattlefield(bfPatch);
    }

    if (postRes.resetAllStatModifiers) {
      if (isLive) {
        void resetRoomModifiers('attacker');
        void resetRoomModifiers('defender');
      } else {
        resetArenaModifiers('attacker');
        resetArenaModifiers('defender');
      }
    } else if (postRes.resetDefenderStatModifiers) {
      if (isLive) void resetRoomModifiers('defender');
      else resetArenaModifiers('defender');
    } else {
      if (postRes.attackerStatChanges) {
        for (const [k, delta] of Object.entries(postRes.attackerStatChanges) as Array<
          [keyof StatModifiers, number | undefined]
        >) {
          if (!delta) continue;
          if (isLive) void applyRoomMoveStatChange('attacker', k, delta);
          else applyArenaMoveStatChange('attacker', k, delta);
        }
      }
      if (postRes.defenderStatBoosts) {
        for (const [k, delta] of Object.entries(postRes.defenderStatBoosts) as Array<
          [keyof StatModifiers, number | undefined]
        >) {
          if (!delta) continue;
          if (isLive) void applyRoomMoveStatChange('defender', k, delta);
          else applyArenaMoveStatChange('defender', k, delta);
        }
      }
    }

    const extraEvents: string[] = [];

    // 4. Volatile badges on defender (Flinch, Trapped, Leech Seed, Curse) — respecting Substitute
    const bypassSub = doesMoveBypassSubstitute(
      selectedMove,
      nextAttacker,
      getEffectiveAbilityId(nextAttacker),
    );
    const defenderHasSub = Boolean(nextDefender && (nextDefender.substituteHp ?? 0) > 0);
    if (
      nextDefender &&
      defenderHasSub &&
      !bypassSub &&
      (postRes.blockedBySubstitute ||
        postRes.applyLeechSeedToDefender ||
        postRes.applyCurseToDefender ||
        postRes.applyFlinchToDefender ||
        postRes.applyTrappedRoundsToDefender > 0)
    ) {
      extraEvents.push(
        `🪆 Il Sostituto di ${nextDefender.nickname} blocca gli effetti diretti della mossa!`,
      );
    } else {
      if (
        nextDefender &&
        (postRes.applyFlinchToDefender || postRes.applyTrappedRoundsToDefender > 0)
      ) {
        nextDefender = applyVolatileBadges(nextDefender, {
          flinched: postRes.applyFlinchToDefender,
          trappedRounds: postRes.applyTrappedRoundsToDefender,
        });
      }
      if (nextDefender && postRes.applyLeechSeedToDefender) {
        nextDefender = { ...nextDefender, isSeeded: true };
      }
      if (nextDefender && postRes.applyCurseToDefender) {
        nextDefender = { ...nextDefender, isCursed: true };
      }
    }

    // 4b. v3.0-A: Sostituto, Ultimocanto, Trasformazione
    if (postRes.createsSubstitute) {
      const subRes = createSubstituteForPokemon(nextAttacker, attackerDerived?.maxHp);
      nextAttacker = subRes.updatedPokemon;
      extraEvents.push(`🪆 ${subRes.noteIt}`);
    }
    if (postRes.triggersPerishSong) {
      const actorAb = getEffectiveAbilityId(nextAttacker);
      if (nextAttacker.currentHp > 0) {
        const psAtk = applyPerishSongToCombatant(nextAttacker, nextAttacker, actorAb);
        nextAttacker = psAtk.updatedPokemon;
        extraEvents.push(psAtk.noteIt);
      }
      if (nextDefender && nextDefender.currentHp > 0 && defenderRefId !== attackerRefId) {
        const psDef = applyPerishSongToCombatant(nextDefender, nextAttacker, actorAb);
        nextDefender = psDef.updatedPokemon;
        extraEvents.push(psDef.noteIt);
      }
      for (const refId of battleSides.allActiveIds) {
        if (refId === attackerRefId || refId === defenderRefId) continue;
        const mon = combatantsById[refId];
        if (!mon || mon.currentHp <= 0) continue;
        const psExtra = applyPerishSongToCombatant(mon, nextAttacker, actorAb);
        if (psExtra.applied) {
          mutateCombatantPokemon(refId, psExtra.updatedPokemon);
        }
        extraEvents.push(psExtra.noteIt);
      }
    }
    if (postRes.triggersTransform && nextDefender && defenderSpecies) {
      if (isLive) void resetRoomModifiers('attacker');
      else resetArenaModifiers('attacker');
      const trRes = applyTransformToPokemon({
        actor: nextAttacker,
        target: nextDefender,
        targetSpecies: defenderSpecies,
        targetModifiers: activeArena.defenderModifiers,
      });
      if (trRes.ok) {
        nextAttacker = trRes.updatedActor;
        if (trRes.copiedModifiers) {
          for (const [k, v] of Object.entries(trRes.copiedModifiers) as Array<
            [keyof StatModifiers, number | undefined]
          >) {
            if (typeof v === 'number') {
              if (isLive) void setRoomModifier('attacker', k, v);
              else setArenaModifier('attacker', k, v);
            }
          }
        }
      }
      extraEvents.push(`🎭 ${trRes.noteIt}`);
    }

    // 5. Pivot Switch banner/state (including Staffetta / Baton Pass) — computed post-update
    if (postRes.triggersPivotSwitch && attackerRefId) {
      const isBatonPass = Boolean(postRes.isBatonPass);
      const postPivotModifiers: StatModifiers = postRes.resetAllStatModifiers
        ? {}
        : { ...activeArena.attackerModifiers };
      const postPivotChannels: DetailedStatModifiers = postRes.resetAllStatModifiers
        ? {}
        : { ...(activeArena.attackerModifierChannels ?? {}) };
      if (!postRes.resetAllStatModifiers && postRes.attackerStatChanges) {
        for (const [k, delta] of Object.entries(postRes.attackerStatChanges) as Array<
          [keyof StatModifiers, number | undefined]
        >) {
          if (!delta) continue;
          const res = applyNonStackingStatChange(
            postPivotChannels,
            k,
            delta,
            postPivotModifiers[k],
          );
          postPivotChannels[k] = res.next[k];
          postPivotModifiers[k] = res.netValue;
        }
      }
      const postActionNumber = isTrackerAutoCounting
        ? Math.max(1, (attackerTurnEntry?.actionsUsed ?? 0) + 1)
        : Math.max(1, activeArena.attackerActionNumber);
      const batonPassPayload = isBatonPass
        ? extractBatonPassPayload(
            nextAttacker,
            postPivotModifiers,
            postPivotChannels,
          )
        : undefined;
      setPendingPivotSwitch({
        side: 'attacker',
        fromRefId: attackerRefId,
        fromNickname: nextAttacker.nickname,
        moveNameIt: selectedMove.nameIt,
        passesStatBoosts: postRes.passesStatBoosts || isBatonPass,
        savedActionNumber: postActionNumber,
        savedModifiers: postPivotModifiers,
        savedInit: effectiveAttackerInit,
        ...(isBatonPass
          ? {
              isBatonPass: true,
              batonPassPayload,
              outgoingPokemonId: nextAttacker.instanceId,
            }
          : {}),
      });
    }

    setPostMoveAppliedForRoll(true);
    return {
      updatedAttacker: nextAttacker,
      updatedDefender: nextDefender ?? null,
      events: [...postRes.eventsIt, ...extraEvents],
    };
  };

  const resetAllArenaTransientState = () => {
    setWeatherRoundsLeft(0);
    setTerrainRoundsLeft(0);
    setScreenRoundsLeft({ attacker: {}, defender: {} });
    setPendingPivotSwitch(null);
    setPendingEmergencyPivot(null);
    setPostMoveAppliedForRoll(false);
    setHitResolved(false);
    setWillSpentForRoll(false);
    setSkipTwoTurnCharge(false);
    setOverrideOutOfRange(false);
    setManualTargetIds(undefined);
    setLastMultiHitSummary(null);
    setMultiKoSelections({});
    setActionIncrementedForRoll(false);
    setTrickRoomActive(false);
    setUseZMoveNext(false);
    setLastCapturedWildInfo(null);
    setLastWildEscapeResult(null);
    setAddedCaughtMsg(null);
    setBallFetchMsg(null);
    setDismissedVictoryKey(null);
    setVictoryFormOverrides(null);
    setAccuracyResult(null);
    setReactionResult(null);
    setDamageResult(null);
    setDamageAppliedForRoll(false);
    setEffectsAppliedForRoll(false);
    setCaptureResult(null);
    setThrowRollResult(null);
    setSceneIgnoredPain({});
    setClashDamageApplied(false);
    clashAppliedRef.current = false;
  };

  const handleResetEncounterUnified = () => {
    const slotIds = new Set<string>();
    if (attackerRefId) slotIds.add(attackerRefId);
    if (defenderRefId) slotIds.add(defenderRefId);
    for (const id of activeBattlefield.allySideIds ?? []) {
      if (id) slotIds.add(id);
    }
    for (const id of activeBattlefield.foeSideIds ?? []) {
      if (id) slotIds.add(id);
    }
    for (const slotId of slotIds) {
      const mon = combatantsById[slotId];
      if (!mon) continue;
      if (
        mon.choiceLockedMoveId ||
        mon.flinched ||
        (mon.trappedRounds ?? 0) > 0 ||
        mon.chargingMove ||
        mon.outOfRange ||
        mon.transformedState ||
        (mon.substituteHp ?? 0) > 0 ||
        (mon.perishSongRounds ?? 0) > 0 ||
        mon.volatileAbilityId ||
        mon.isSeeded ||
        mon.isCursed ||
        mon.bladeFormeActive
      ) {
        mutateCombatantPokemon(slotId, (p) => ({
          ...clearSwitchResetVolatiles(p),
          choiceLockedMoveId: null,
          flinched: false,
          trappedRounds: 0,
          chargingMove: null,
          outOfRange: null,
        }));
      }
    }
    resetAllArenaTransientState();
    if (isLive) {
      void resetRoomEncounter();
    } else {
      resetArenaEncounter();
    }
  };

  const handleSpendWillForPain = () => {
    if (!attacker || !attackerRefId || !attackerDerived || attacker.currentWill <= 0)
      return;
    const penalty = attackerDerived.pain.penalty;
    if (penalty <= attackerIgnoredPain || attackerIgnoredPain >= 3) return;
    const nextIgnored = Math.min(3, attackerIgnoredPain + 1);
    mutateCombatantPokemon(attackerRefId, (p) => ({
      ...p,
      currentWill: Math.max(0, p.currentWill - 1),
    }));
    patchLiveBattle({
      sceneIgnoredPain: {
        ...effectiveSceneIgnoredPain,
        [attacker.instanceId]: nextIgnored,
      },
    });
    logCombatEvent(
      'status',
      `${attacker.nickname} spende 1 PV per ignorare 1 Penalità da Dolore per il resto della Scena (${nextIgnored}/${penalty}).`,
    );
  };

  const handleRollAccuracy = (
    alsoRollDamage: boolean,
    opts?: {
      forceReleaseTwoTurn?: boolean;
      moveOverride?: MoveData;
      attackerOverride?: PokemonInstance;
    },
  ) => {
    const moveToUse = opts?.moveOverride ?? selectedMove;
    const baseAttacker = opts?.attackerOverride ?? attacker;
    if (!baseAttacker || !attackerSpecies || !moveToUse) {
      return;
    }

    const targetsEnemy =
      moveToUse.target !== 'self' &&
      moveToUse.target !== 'ally' &&
      moveToUse.target !== 'allies' &&
      moveToUse.target !== 'battlefield';
    if (targetsEnemy && (!defender || !defenderSpecies)) {
      return;
    }

    setHitResolved(false);
    setWillSpentForRoll(false);
    setClashDamageApplied(false);
    clashAppliedRef.current = false;

    // Check Out-of-Range intangibility on defender (unless Master override is active)
    if (
      targetsEnemy &&
      defender &&
      defender.outOfRange &&
      attackerRefId !== defenderRefId
    ) {
      const oorCheck = checkOutOfRangeIntangibility(defender, moveToUse, {
        attackerAbilityId: getEffectiveAbilityId(baseAttacker),
      });
      if (!oorCheck.canHit && !overrideOutOfRange) {
        logCombatEvent(
          'attack',
          `🕳️ ${
            oorCheck.reasonIt ??
            `${defender.nickname} è Fuori Tiro (${defender.outOfRange.moveNameIt}): ${moveToUse.nameIt} manca il bersaglio!`
          }`,
        );
        incrementCombatantActions(attackerRefId, 'attacker', 1);
        clearActivePendingReaction();
        setPostMoveAppliedForRoll(false);
        patchLiveBattle({
          selectedMoveId: moveToUse.id,
          accuracyResult: null,
          reactionResult: null,
          damageResult: null,
          damageApplied: false,
          effectsApplied: false,
        });
        return;
      }
    }

    let effectiveAttacker = baseAttacker;
    let attackerDirty = opts?.attackerOverride !== undefined;
    let effectiveAttackerModifiers = activeArena.attackerModifiers;

    // Two-Turn Move Turn 1 evaluation (Charge / Out-of-Range)
    const twoTurnClass = detectTwoTurnMove(moveToUse);
    if (twoTurnClass && !opts?.forceReleaseTwoTurn) {
      const activeHeldItem = isHeldItemActive(effectiveAttacker)
        ? effectiveAttacker.heldItem
        : undefined;
      const twoTurnEval = evaluateTwoTurnMoveStart({
        move: moveToUse,
        weather: activeWeather,
        heldItemId: activeHeldItem,
        forceImmediateRelease: skipTwoTurnCharge,
      });

      let nextAtkMods: StatModifiers = { ...activeArena.attackerModifiers };
      let nextAtkChannels: DetailedStatModifiers = {
        ...(activeArena.attackerModifierChannels ?? {}),
      };
      const buffNotes: string[] = [];
      let buffsChanged = false;
      for (const sc of twoTurnEval.turn1SelfBuffs) {
        const res = applyNonStackingStatChange(
          nextAtkChannels,
          sc.stat,
          sc.delta,
          nextAtkMods[sc.stat],
        );
        nextAtkChannels = res.next;
        if (res.changed) {
          nextAtkMods = { ...nextAtkMods, [sc.stat]: res.netValue };
          buffsChanged = true;
          buffNotes.push(
            `${MODIFIER_LABELS_IT[sc.stat]} ${res.netValue > 0 ? `+${res.netValue}` : res.netValue}`,
          );
        }
      }

      if (twoTurnEval.skipCharge) {
        if (twoTurnEval.consumeHeldItem && activeHeldItem) {
          const itemName =
            data.itemsMap[activeHeldItem]?.nameIt ?? activeHeldItem;
          const { heldItem: _consumed, ...restAtk } = effectiveAttacker;
          void _consumed;
          effectiveAttacker = {
            ...restAtk,
            itemConsumedInBattle: true,
          };
          attackerDirty = true;
          logCombatEvent(
            'info',
            `🌿 ${effectiveAttacker.nickname} consuma ${itemName} per rilasciare ${moveToUse.nameIt} in 1 solo turno!`,
          );
        } else if (twoTurnEval.skipReasonIt) {
          logCombatEvent('info', twoTurnEval.skipReasonIt);
        }
        if (buffsChanged) {
          effectiveAttackerModifiers = nextAtkMods;
          for (const sc of twoTurnEval.turn1SelfBuffs) {
            if (isLive) {
              void applyRoomMoveStatChange('attacker', sc.stat, sc.delta);
            } else {
              applyArenaMoveStatChange('attacker', sc.stat, sc.delta);
            }
          }
          if (buffNotes.length > 0) {
            logCombatEvent(
              'status',
              `${effectiveAttacker.nickname} (Turno 1 ${moveToUse.nameIt}): ${buffNotes.join(', ')}.`,
            );
          }
        }
      } else {
        const nextAttacker: PokemonInstance = clearFlinchAfterAction({
          ...effectiveAttacker,
          chargingMove:
            twoTurnClass.kind === 'charge'
              ? {
                  moveId: moveToUse.id,
                  moveNameIt: moveToUse.nameIt,
                  startedRound: activeArena.round,
                }
              : null,
          outOfRange:
            twoTurnClass.kind === 'out_of_range'
              ? {
                  moveId: moveToUse.id,
                  moveNameIt: moveToUse.nameIt,
                  zone: twoTurnClass.zone,
                  startedRound: activeArena.round,
                }
              : null,
        });

        const arenaPatch: Partial<ArenaState> = {};
        if (buffsChanged) {
          arenaPatch.attackerModifiers = nextAtkMods;
          arenaPatch.attackerModifierChannels = nextAtkChannels;
        }
        if (
          attackerRefId &&
          isTrackerAutoCounting &&
          activeTurnTracker.entries.some((e) => e.refId === attackerRefId)
        ) {
          const nextTracker = recordCombatantAction(
            activeTurnTracker,
            attackerRefId,
            1,
          );
          const updatedEntry = nextTracker.entries.find(
            (e) => e.refId === attackerRefId,
          );
          arenaPatch.turnTracker = nextTracker;
          if (updatedEntry) {
            arenaPatch.attackerActionNumber =
              getNextActionNumberForEntry(updatedEntry);
          }
        }

        const baseLog =
          twoTurnClass.kind === 'out_of_range'
            ? `🕳️ ${nextAttacker.nickname} va Fuori Tiro (${moveToUse.nameIt})!`
            : `⚡ ${nextAttacker.nickname} inizia a caricare ${moveToUse.nameIt}!`;
        const fullLog =
          buffNotes.length > 0
            ? `${baseLog} (${buffNotes.join(', ')})`
            : baseLog;

        void commitHitResolutionUnified({
          attackerPokemon: nextAttacker,
          arenaPatch,
          clearPendingReaction: true,
          logEntries: [buildCombatLogEntry('attack', fullLog)],
        });
        setPostMoveAppliedForRoll(false);
        patchLiveBattle({
          selectedMoveId: moveToUse.id,
          accuracyResult: null,
          reactionResult: null,
          damageResult: null,
          damageApplied: false,
          effectsApplied: false,
        });
        return;
      }
    }

    // Choice item lock on first move used
    const attackerHeldMeta = getHeldItemBattleMetadata(
      effectiveAttacker.heldItem,
      data.itemsMap,
    );
    if (
      attackerHeldMeta.isChoiceItem &&
      !effectiveAttacker.choiceLockedMoveId
    ) {
      effectiveAttacker = {
        ...effectiveAttacker,
        choiceLockedMoveId: moveToUse.id,
      };
      attackerDirty = true;
      const itemName =
        (effectiveAttacker.heldItem &&
          data.itemsMap[effectiveAttacker.heldItem]?.nameIt) ??
        effectiveAttacker.heldItem ??
        'Strumento Scelta';
      logCombatEvent(
        'info',
        `${itemName}: ${effectiveAttacker.nickname} è ora vincolato a ${moveToUse.nameIt} finché non viene sostituito.`,
      );
    }

    // Clear Tentennamento (flinched) after taking an action
    const clearedFlinch = clearFlinchAfterAction(effectiveAttacker);
    if (clearedFlinch !== effectiveAttacker) {
      effectiveAttacker = clearedFlinch;
      attackerDirty = true;
    }

    const acc = rollAccuracy({
      attacker: effectiveAttacker,
      attackerSpecies,
      move: moveToUse,
      defender: defender ?? undefined,
      actionNumber: effectiveAttackerActionNumber,
      defenseMode: activeDefenseMode,
      attackerModifiers: effectiveAttackerModifiers,
      ignoredPainSuccesses: attackerIgnoredPain,
      extraDice: effectiveExtraDice,
      weather: activeWeather,
      envChallenge: activeBattlefield.envChallenge,
    });

    // If the move missed and costs a Will Point, deduct it now;
    // on a hit, deduction is handled atomically in 1-tap hit resolution (or legacy effects fallback).
    if (!acc.hit && moveToUse.costsWillPoint && attackerRefId) {
      const willRes = spendMoveWillPoint(effectiveAttacker, moveToUse);
      if (willRes.spent) {
        effectiveAttacker = willRes.updatedPokemon;
        attackerDirty = true;
        setWillSpentForRoll(true);
      }
      if (willRes.noteIt) {
        logCombatEvent('status', willRes.noteIt);
      }
    }

    if (attackerDirty && attackerRefId) {
      mutateCombatantPokemon(attackerRefId, effectiveAttacker);
    }

    logCombatEvent(
      'attack',
      `${effectiveAttacker.nickname} usa ${moveToUse.nameIt} (Azione ${effectiveAttackerActionNumber}): ${acc.summaryText}`,
    );

    // Auto-increment attacker actions when Turn Tracker is active and not paused
    incrementCombatantActions(attackerRefId, 'attacker', 1);
    setActionIncrementedForRoll(true);
    setLastMultiHitSummary(null);

    let nextDamage: DamageRollResult | null = null;
    if (alsoRollDamage && acc.hit && moveToUse.category !== 'Support' && defender && defenderSpecies) {
      nextDamage = rollDamage(
        {
          attacker: effectiveAttacker,
          attackerSpecies,
          defender,
          defenderSpecies,
          move: moveToUse,
          defenseMode: activeDefenseMode,
          isCriticalHit: acc.isCriticalHit,
          attackerModifiers: effectiveAttackerModifiers,
          defenderModifiers: activeArena.defenderModifiers,
          ignoredPainSuccesses: attackerIgnoredPain,
          holdBackHalf: effectiveHoldBackHalf,
          shieldReduction: effectiveShieldActive
            ? (moveToUse.shieldReduction ?? 3)
            : 0,
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          defenderScreens: activeBattlefield.defenderScreens,
          attackerTransform: activeBattlefield.attackerTransform,
          defenderTransform: activeBattlefield.defenderTransform,
          useZMove: useZMoveNext && !activeBattlefield.attackerTransform?.zMoveUsed,
          defenderCover: activeBattlefield.defenderCover,
          envChallenge: activeBattlefield.envChallenge,
          itemsMap: data.itemsMap,
        },
        data.typeChart,
      );
      if (useZMoveNext && !activeBattlefield.attackerTransform?.zMoveUsed) {
        setUseZMoveNext(false);
        patchBattlefield({
          attackerTransform: {
            ...(activeBattlefield.attackerTransform ?? createEmptyTransformation()),
            zMoveUsed: true,
          },
        });
      }
      const moveDisplayName =
        activeBattlefield.attackerTransform?.kind === 'dynamax' ||
        activeBattlefield.attackerTransform?.kind === 'gigamax'
          ? getDynamaxMoveNameIt(moveToUse.type, moveToUse.category)
          : moveToUse.nameIt;
      const damageNotes = [
        nextDamage.contactAbilityNote,
        nextDamage.lifeOrbNote,
        nextDamage.shellBellNote,
      ].filter(Boolean);
      logCombatEvent(
        'damage',
        `${moveDisplayName}${useZMoveNext ? ' (MOSSA Z!)' : ''} vs ${defender.nickname}: ${nextDamage.formulaSummaryText}${
          damageNotes.length > 0 ? ` • ${damageNotes.join(' • ')}` : ''
        }`,
      );
    }

    setPostMoveAppliedForRoll(false);
    patchLiveBattle({
      selectedMoveId: moveToUse.id,
      accuracyResult: acc,
      reactionResult: null,
      damageResult: nextDamage,
      damageApplied: false,
      effectsApplied: false,
    });

    // Open Automatic Reaction Window (single in 1v1, parallel batch in 2v2/Horde or multi-target)
    if (acc.hit && targetsEnemy && attackerRefId) {
      const targetRes = resolveMoveTargetsForBattle({
        move: moveToUse,
        attackerRefId,
        attackerRank: effectiveAttacker.rank,
        primaryTargetId: defenderRefId,
        manualTargetIds,
        sides: battleSides,
        combatantsById,
        speciesById: data.speciesMap,
        activeRedirections,
      });
      const candidateTargetIds =
        targetRes.targetRefIds.length > 0
          ? targetRes.targetRefIds
          : defenderRefId
            ? [defenderRefId]
            : [];
      const reactionTargetIds = candidateTargetIds.filter((tId) => {
        if (!tId || tId === attackerRefId) return false;
        const mon = combatantsById[tId];
        return Boolean(mon && mon.currentHp > 0);
      });

      if (
        reactionTargetIds.length >= 2 ||
        (battleSides.format !== '1v1' && reactionTargetIds.length >= 1)
      ) {
        const batch = createPendingReactionBatch({
          attackerRefId,
          attackerName: effectiveAttacker.nickname,
          moveId: moveToUse.id,
          moveName: moveToUse.nameIt,
          moveTarget: moveToUse.target,
          accuracySuccesses: acc.netSuccesses,
          isNeverMiss: Boolean(moveToUse.neverMiss),
          targets: reactionTargetIds.map((tId) => {
            const mon = combatantsById[tId];
            const isRedirectedTarget =
              Boolean(targetRes.redirection?.redirected) &&
              targetRes.redirection?.effectiveTargetId === tId;
            return {
              defenderRefId: tId,
              defenderOwnerId: combatantOwnerById[tId] ?? 'wild',
              defenderName: mon?.nickname ?? tId,
              ...(isRedirectedTarget && targetRes.redirection?.originalTargetId
                ? { redirectedFromRefId: targetRes.redirection.originalTargetId }
                : {}),
            };
          }),
        });
        const targetNamesText = batch.prompts
          .map((p) => p.defenderName)
          .join(', ');
        const batchLogEntry = {
          kind: 'reaction' as const,
          text: `🛡️ Reazioni in parallelo aperte per ${targetNamesText} su ${moveToUse.nameIt} (${
            moveToUse.neverMiss ? 'colpo sicuro' : `${acc.netSuccesses} succ.`
          }).`,
        };
        if (isLive) {
          void setRoomPendingReactions(batch.prompts, batchLogEntry);
        } else {
          setArenaPendingReactions(batch.prompts, batchLogEntry);
        }
      } else if (
        defender &&
        defender.currentHp > 0 &&
        defenderRefId &&
        attackerRefId !== defenderRefId
      ) {
        const prompt = createPendingReactionPrompt({
          attackerRefId,
          attackerName: effectiveAttacker.nickname,
          defenderRefId,
          defenderOwnerId: isLive
            ? (defenderCombatant?.ownerId ?? combatantOwnerById[defenderRefId] ?? 'wild')
            : (combatantOwnerById[defenderRefId] ?? 'wild'),
          defenderName: defender.nickname,
          moveId: moveToUse.id,
          moveName: moveToUse.nameIt,
          accuracySuccesses: acc.netSuccesses,
          isNeverMiss: Boolean(moveToUse.neverMiss),
        });
        const promptLogText = formatPendingReactionPromptLog(prompt);
        if (isLive) {
          void setRoomPendingReaction(prompt, {
            kind: 'reaction',
            text: promptLogText,
          });
        } else {
          setArenaPendingReaction(prompt);
          appendCombatLog('reaction', promptLogText);
        }
      }
    }
  };

  const handleRollDamageOnly = () => {
    if (
      !attacker ||
      !attackerSpecies ||
      !defender ||
      !defenderSpecies ||
      !selectedMove
    ) {
      return;
    }
    const consumedZMove = Boolean(
      useZMoveNext && !activeBattlefield.attackerTransform?.zMoveUsed,
    );
    const dmg = rollDamage(
      {
        attacker,
        attackerSpecies,
        defender,
        defenderSpecies,
        move: selectedMove,
        defenseMode: activeDefenseMode,
        isCriticalHit: effectiveAccuracyResult?.isCriticalHit ?? false,
        attackerModifiers: activeArena.attackerModifiers,
        defenderModifiers: activeArena.defenderModifiers,
        ignoredPainSuccesses: attackerIgnoredPain,
        holdBackHalf: effectiveHoldBackHalf,
        shieldReduction: effectiveShieldActive
          ? (selectedMove.shieldReduction ?? 3)
          : 0,
        weather: activeWeather,
        terrain: activeBattlefield.terrain,
        defenderScreens: activeBattlefield.defenderScreens,
        attackerTransform: activeBattlefield.attackerTransform,
        defenderTransform: activeBattlefield.defenderTransform,
        useZMove: consumedZMove,
        defenderCover: activeBattlefield.defenderCover,
        envChallenge: activeBattlefield.envChallenge,
        itemsMap: data.itemsMap,
      },
      data.typeChart,
    );
    if (consumedZMove) {
      const nextAtkTransform: ActiveTransformation = {
        ...(activeBattlefield.attackerTransform ?? { kind: 'none' }),
        zMoveUsed: true,
      };
      if (isLive) {
        void updateRoomBattlefield({ attackerTransform: nextAtkTransform });
      } else {
        updateArenaBattlefield({ attackerTransform: nextAtkTransform });
      }
      setUseZMoveNext(false);
    }
    setPostMoveAppliedForRoll(false);
    setHitResolved(false);
    patchLiveBattle({
      damageResult: dmg,
      damageApplied: false,
      effectsApplied: false,
    });
    const dmgNotes = [
      ...(consumedZMove ? ['✨ MOSSA Z!'] : []),
      dmg.contactAbilityNote,
      dmg.lifeOrbNote,
      dmg.shellBellNote,
    ].filter(Boolean);
    logCombatEvent(
      'damage',
      `${selectedMove.nameIt} vs ${defender.nickname}: ${dmg.formulaSummaryText}${
        dmgNotes.length > 0 ? ` • ${dmgNotes.join(' • ')}` : ''
      }`,
    );
  };

  const handleReaction = (kind: 'evasion' | 'clash'): ReactionResult | null => {
    if (
      !attacker ||
      !attackerSpecies ||
      !defender ||
      !defenderSpecies ||
      !selectedMove ||
      !effectiveAccuracyResult
    ) {
      return null;
    }
    const actionPenalty = Math.max(0, effectiveDefenderActionNumber - 1);
    const neededWithPenalty =
      effectiveAccuracyResult.netSuccesses + actionPenalty;
    const reaction = resolveReaction(
      kind,
      defender,
      defenderSpecies,
      attackerSpecies,
      neededWithPenalty,
      selectedMove,
      activeDefenseMode,
      data.typeChart,
      {
        clashMove: kind === 'clash' ? clashMove : undefined,
        defenderModifiers: activeArena.defenderModifiers,
        ignoredPainSuccesses: defenderIgnoredPain,
      },
    );
    patchLiveBattle({ reactionResult: reaction });
    const actionLabel =
      actionPenalty > 0
        ? ` [Azione ${effectiveDefenderActionNumber}, penalità -${actionPenalty}]`
        : '';
    logCombatEvent(
      'reaction',
      `${defender.nickname}${actionLabel}: ${reaction.summaryText}`,
    );
    if (reaction.allowed) {
      incrementCombatantActions(defenderRefId, 'defender', 1);
      resolveActivePendingReaction({
        status: 'resolved',
        choice: kind === 'evasion' ? 'dodge' : 'clash',
        summary: reaction.summaryText,
      });
    }
    return reaction;
  };

  const handleUseDefenderReactionMove = (rm: MoveData): string | null => {
    if (!defender || !defenderRefId) return null;
    if (rm.isShield) {
      patchLiveBattle({ shieldActive: true });
    }
    const willNotes: string[] = [];
    if (rm.costsWillPoint) {
      const willRes = spendMoveWillPoint(defender, rm);
      if (willRes.spent) {
        mutateCombatantPokemon(defenderRefId, willRes.updatedPokemon);
      }
      if (willRes.noteIt) willNotes.push(willRes.noteIt);
    }
    const attackerEffectiveTypes: PokemonType[] =
      activeBattlefield.attackerTransform?.kind === 'terastallize' &&
      activeBattlefield.attackerTransform.teraType
        ? [activeBattlefield.attackerTransform.teraType]
        : attacker?.transformedState?.copiedTypes?.length
          ? attacker.transformedState.copiedTypes
          : (attackerSpecies?.types ?? []);
    const priorityCheck = canUseMoveAsPriorityReaction(
      { ...defender, maxHp: defenderDerived?.maxHp },
      rm,
      attackerEffectiveTypes,
    );
    const reactionLabel = rm.reaction
      ? `Reazione ${rm.reaction}`
      : rm.lateReaction
        ? `Reazione Tardiva ${rm.lateReaction}`
        : priorityCheck.abilityId === 'burla'
          ? 'Reazione 1 [Burla]'
          : priorityCheck.abilityId === 'aliraffica'
            ? 'Reazione 1 [Aliraffica]'
            : 'Reazione';
    const immuneNote = priorityCheck.targetImmune
      ? ' — ⚠️ Bersaglio Buio immune'
      : '';
    const actionPenalty = Math.max(0, effectiveDefenderActionNumber - 1);
    const actionNote =
      actionPenalty > 0
        ? ` [Azione ${effectiveDefenderActionNumber}, penalità -${actionPenalty}]`
        : '';
    const text = `${defender.nickname} usa Reazione ${rm.nameIt} (${reactionLabel})${actionNote}${
      rm.isShield ? ` — Scudo −${rm.shieldReduction ?? 3} danni attivo!` : ''
    }${immuneNote}${willNotes.length > 0 ? ` • ${willNotes.join(' • ')}` : ''}.`;
    logCombatEvent('reaction', text);
    incrementCombatantActions(defenderRefId, 'defender', 1);
    resolveActivePendingReaction({
      status: 'resolved',
      choice: 'reaction_move',
      summary: rm.nameIt,
    });
    return text;
  };

  const handleApplyClashDamage = () => {
    if (clashAppliedRef.current) return;
    if (
      !attacker ||
      !attackerRefId ||
      !attackerSpecies ||
      !defender ||
      !defenderRefId ||
      !defenderSpecies ||
      !effectiveReactionResult ||
      attackerRefId === defenderRefId
    )
      return;
    if (
      !effectiveReactionResult.succeeded ||
      effectiveReactionResult.reactionType !== 'clash'
    )
      return;
    clashAppliedRef.current = true;
    setClashDamageApplied(true);
    const dRes = applyDamageToPokemon(
      defender,
      defenderSpecies,
      effectiveReactionResult.clashDamageToDefender,
      activeDefenseMode,
      { itemsMap: data.itemsMap },
    );
    const aRes = applyDamageToPokemon(
      attacker,
      attackerSpecies,
      effectiveReactionResult.clashDamageToAttacker,
      activeDefenseMode,
      { itemsMap: data.itemsMap },
    );
    const dBerry = applyHeldBerryCheck(dRes.updatedPokemon, defenderSpecies);
    const aBerry = applyHeldBerryCheck(aRes.updatedPokemon, attackerSpecies);
    mutateCombatantPokemon(defenderRefId, dBerry.pokemon);
    mutateCombatantPokemon(attackerRefId, aBerry.pokemon);
    const clashNotes = [
      dRes.survivalNoteIt,
      aRes.survivalNoteIt,
      dBerry.logText,
      aBerry.logText,
    ].filter(Boolean);
    logCombatEvent(
      'damage',
      `Contrasto applicato: ${defender.nickname} −${dRes.actualDamage} PS, ${attacker.nickname} −${aRes.actualDamage} PS.${
        clashNotes.length > 0 ? ` • ${clashNotes.join(' • ')}` : ''
      }`,
    );
  };

  const handleResolveHitOneTap = async () => {
    if (resolveHitInFlightRef.current) return;
    if (
      !attacker ||
      !attackerRefId ||
      !attackerSpecies ||
      !selectedMove ||
      !effectiveAccuracyResult?.hit
    ) {
      return;
    }

    const attackDodged = Boolean(effectiveReactionResult?.succeeded);
    resolveHitInFlightRef.current = true;
    setResolveHitBusy(true);
    try {
    const isSupportMove = selectedMove.category === 'Support';
    const attackerSide: BattleSide =
      getCombatantSide(attackerRefId, battleSides) ?? 'ally';

    // --- Blocco 2.4-C: Mosse di Redirezione (Sonoqui / Polverabbia / Fai da Scudo) ---
    const livingAlliesForGuard = getAlliesOf(attackerRefId, battleSides, false).filter(
      (id) => {
        const m = combatantsById[id];
        return Boolean(m && m.currentHp > 0);
      },
    );
    const preferredProtectedAllyId =
      resolvedMoveTargets?.targetRefIds.find((id) =>
        livingAlliesForGuard.includes(id),
      ) ?? livingAlliesForGuard[0];
    const detectedRedirection = detectRedirectionMoveEffect(
      selectedMove,
      attackerRefId,
      attackerSide,
      activeArena.round,
      preferredProtectedAllyId,
    );

    if (detectedRedirection) {
      let nextAtk: PokemonInstance = {
        ...attacker,
        statuses: [...attacker.statuses],
      };
      const notes: string[] = [];
      if (
        hitChecklist.spendWillPoint &&
        selectedMove.costsWillPoint &&
        !willSpentForRoll
      ) {
        const willRes = spendMoveWillPoint(nextAtk, selectedMove);
        if (willRes.spent) {
          nextAtk = willRes.updatedPokemon;
          setWillSpentForRoll(true);
        }
        if (willRes.noteIt) notes.push(willRes.noteIt);
      }

      const nextRedirections: TargetRedirectionEffect[] = [
        ...activeRedirections.filter(
          (r) =>
            !(
              r.refId === detectedRedirection.refId &&
              r.kind === detectedRedirection.kind
            ),
        ),
        detectedRedirection,
      ];
      const protectedAllyName = detectedRedirection.protectedRefId
        ? combatantsById[detectedRedirection.protectedRefId]?.nickname
        : undefined;
      const redirLogText =
        detectedRedirection.kind === 'bodyguard'
          ? `🛡️ ${nextAtk.nickname} fa da scudo${
              protectedAllyName ? ` a ${protectedAllyName}` : ' alla squadra'
            } per questo Round!${notes.length > 0 ? ` • ${notes.join(' • ')}` : ''}`
          : `${
              detectedRedirection.kind === 'rage_powder' ? '🍄' : '📣'
            } ${nextAtk.nickname} (${detectedRedirection.sourceLabel}) attira tutti gli attacchi su di sé per questo Round!${
              notes.length > 0 ? ` • ${notes.join(' • ')}` : ''
            }`;

      const payload: MultiTargetCombatHitPayload = {
        attackerRefId,
        attackerOwnerId: combatantOwnerById[attackerRefId],
        updatedAttacker: nextAtk,
        targetResolutions: [],
        battlefieldPatch: { activeRedirections: nextRedirections },
        incrementAttackerActions: actionIncrementedForRoll ? 0 : 1,
        logEntries: [buildCombatLogEntry('status', redirLogText, '-redir')],
      };

      if (isLive) {
        await commitRoomMultiTargetCombatHit(payload);
      } else {
        commitMultiTargetCombatHit(payload);
      }
      setLastMultiHitSummary({
        moveName: selectedMove.nameIt,
        rows: [],
        moxieGain: 0,
        redirectionNote: redirLogText,
      });
      setActionIncrementedForRoll(false);
      setPostMoveAppliedForRoll(true);
      setHitResolved(true);
      patchLiveBattle({ damageApplied: true, effectsApplied: true });
      return;
    }

    // --- Blocco 2.4-C: Risoluzione Atomica 1-Tocco Multi-Bersaglio / 2v2 / Assorbimento ---
    const batchTargetIds =
      resolvedMoveTargets?.targetRefIds && resolvedMoveTargets.targetRefIds.length > 0
        ? resolvedMoveTargets.targetRefIds
        : defenderRefId
          ? [defenderRefId]
          : [];
    const activeBatchId = activePendingReactions[0]?.batchId;
    const shouldUseMultiTargetBatch =
      batchTargetIds.length >= 2 ||
      activePendingReactions.length >= 2 ||
      Boolean(resolvedMoveTargets?.redirection?.absorbsMoveForSpecialBoost);

    if (shouldUseMultiTargetBatch && batchTargetIds.length > 0) {
      let nextAtk: PokemonInstance = {
        ...attacker,
        statuses: [...attacker.statuses],
      };
      const nextAtkMods: StatModifiers = { ...activeArena.attackerModifiers };
      let atkModsChanged = false;
      const nextBf: BattlefieldState = {
        ...activeBattlefield,
        attackerScreens: [...activeBattlefield.attackerScreens],
        defenderScreens: [...activeBattlefield.defenderScreens],
        attackerHazards: [...activeBattlefield.attackerHazards],
        defenderHazards: [...activeBattlefield.defenderHazards],
      };
      let bfChanged = false;
      let batchWeather: WeatherId | undefined;
      let willCharged = willSpentForRoll;
      let zMoveConsumed = false;
      const batchLogEntries: CombatLogEntry[] = [];
      const batchNotes: string[] = [];

      const pendingReactionsByTargetRefId: Record<
        string,
        PendingReactionPrompt | undefined
      > = {};
      for (const pr of activePendingReactions) {
        pendingReactionsByTargetRefId[pr.defenderRefId] = pr;
      }

      const targetEntries: MultiTargetBatchEntry[] = batchTargetIds.map(
        (tId) => ({
          targetRefId: tId,
          targetName: combatantsById[tId]?.nickname ?? tId,
        }),
      );

      const plan = evaluateMultiTargetBatchPlan({
        move: selectedMove,
        attacker: nextAtk,
        targetEntries,
        pendingReactionsByTargetRefId,
        redirection: resolvedMoveTargets?.redirection,
      });

      const targetResolutions: MultiTargetResolutionEntry[] = [];
      const perTargetResults: PerTargetOutcomeInput[] = [];
      const summaryRows: Array<{
        targetRefId: string;
        targetName: string;
        effectivenessLabel?: string;
        effectivenessClass?: string;
        outcomeText: string;
        badgeText?: string;
        isKo: boolean;
      }> = [];

      // Charge Will Point once even if all targets negated/absorbed
      if (
        hitChecklist.spendWillPoint &&
        selectedMove.costsWillPoint &&
        !willCharged
      ) {
        const willRes = spendMoveWillPoint(nextAtk, selectedMove);
        if (willRes.spent) {
          nextAtk = willRes.updatedPokemon;
          willCharged = true;
          setWillSpentForRoll(true);
        }
        if (willRes.noteIt) batchNotes.push(willRes.noteIt);
      }

      // Choice item lock once for the attacker
      if (hitChecklist.applyMoveEffectsAndChance) {
        const atkHeldMeta = getHeldItemBattleMetadata(
          nextAtk.heldItem,
          data.itemsMap,
        );
        if (atkHeldMeta.isChoiceItem && !nextAtk.choiceLockedMoveId) {
          nextAtk = { ...nextAtk, choiceLockedMoveId: selectedMove.id };
        }
        if (detectMoveTwoTurn(selectedMove) === 'recharge') {
          nextBf.attackerMustRecharge = true;
          bfChanged = true;
          batchNotes.push(`${nextAtk.nickname} dovrà ricaricarsi al prossimo turno`);
        }
      }

      for (const item of plan.items) {
        const tMon = combatantsById[item.targetRefId];
        if (!tMon) continue;
        const tSp = data.speciesMap[tMon.speciesId];

        if (item.status === 'reaction_negated') {
          targetResolutions.push({
            targetRefId: item.targetRefId,
            targetOwnerId: combatantOwnerById[item.targetRefId],
            damageDealt: 0,
            koTriggered: false,
            dodgedOrBlocked: true,
          });
          perTargetResults.push({
            targetRefId: item.targetRefId,
            targetName: item.targetName,
            status: 'reaction_negated',
            damageDealt: 0,
            hpAfter: tMon.currentHp,
            noteIt: item.noteIt,
          });
          summaryRows.push({
            targetRefId: item.targetRefId,
            targetName: item.targetName,
            outcomeText: 'Schivato (0 PS)',
            badgeText: '💨 Evitato',
            isKo: false,
          });
          continue;
        }

        if (item.status === 'ability_absorbed') {
          const baseMods: StatModifiers =
            item.targetRefId === defenderRefId
              ? { ...activeArena.defenderModifiers }
              : {};
          const boostedMods: StatModifiers = {
            ...baseMods,
            special: Math.min(6, Math.max(-6, (baseMods.special ?? 0) + 1)),
          };
          const abilityLabel =
            item.absorptionAbility === 'storm-drain'
              ? 'Acquascolo'
              : 'Parafulmine';
          targetResolutions.push({
            targetRefId: item.targetRefId,
            targetOwnerId: combatantOwnerById[item.targetRefId],
            statModifiers: boostedMods,
            damageDealt: 0,
            koTriggered: false,
            absorbedByAbility: true,
            abilityBoostSummary: `${abilityLabel}: +1 Speciale`,
          });
          perTargetResults.push({
            targetRefId: item.targetRefId,
            targetName: item.targetName,
            status: 'ability_absorbed',
            damageDealt: 0,
            hpAfter: tMon.currentHp,
            absorptionAbility: item.absorptionAbility,
            noteIt: item.noteIt,
          });
          summaryRows.push({
            targetRefId: item.targetRefId,
            targetName: item.targetName,
            outcomeText: 'Assorbito (+1 Spe)',
            badgeText:
              item.absorptionAbility === 'storm-drain'
                ? '💧 Acquascolo'
                : '⚡ Parafulmine',
            isKo: false,
          });
          continue;
        }

        // Active target: independent calculation
        let nextTarget: PokemonInstance = {
          ...tMon,
          statuses: [...tMon.statuses],
        };
        const targetMods: StatModifiers =
          item.targetRefId === defenderRefId
            ? { ...activeArena.defenderModifiers }
            : {};
        let targetModsChanged = false;
        const targetTransform =
          item.targetRefId === defenderRefId
            ? nextBf.defenderTransform
            : undefined;
        const targetNotes: string[] = [];

        const effPreview =
          tSp && !isSupportMove
            ? getMoveEffectivenessPreview(
                selectedMove,
                nextTarget,
                tSp,
                data.typeChart,
                {
                  weather: activeWeather,
                  attackerAbilityId: getEffectiveAbilityId(nextAtk),
                  defenderTransform: targetTransform,
                },
              )
            : null;
        const effLabel =
          effPreview && effPreview.tag !== 'neutral' && effPreview.tag !== 'none'
            ? effPreview.labelIt
            : undefined;
        const effClass = effPreview
          ? effPreview.immune
            ? 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
            : effPreview.modifier > 0
              ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/20 text-[var(--pr-accent-emerald)]'
              : effPreview.modifier < 0
                ? 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]'
                : undefined
          : undefined;

        let targetDmgRoll: DamageRollResult | null = null;
        let actualDmg = 0;
        let targetFainted = false;
        let targetDrainHeal = 0;
        let targetRecoil = 0;
        let disguiseOrIceFaceTriggered = false;

        if (!isSupportMove && tSp && hitChecklist.applyDamageAndRecoil) {
          const shieldRed =
            item.reactionDamageReduction > 0
              ? item.reactionDamageReduction
              : effectiveShieldActive && item.targetRefId === defenderRefId
                ? (selectedMove.shieldReduction ?? 3)
                : 0;
          targetDmgRoll = rollDamage(
            {
              attacker: nextAtk,
              attackerSpecies,
              defender: nextTarget,
              defenderSpecies: tSp,
              move: selectedMove,
              defenseMode: activeDefenseMode,
              isCriticalHit: effectiveAccuracyResult.isCriticalHit,
              attackerModifiers: nextAtkMods,
              defenderModifiers: targetMods,
              ignoredPainSuccesses: attackerIgnoredPain,
              holdBackHalf: effectiveHoldBackHalf,
              shieldReduction: shieldRed,
              weather: activeWeather,
              terrain: nextBf.terrain,
              defenderScreens: nextBf.defenderScreens,
              attackerTransform: nextBf.attackerTransform,
              defenderTransform: targetTransform,
              useZMove:
                item.isFirstActiveTarget &&
                useZMoveNext &&
                !nextBf.attackerTransform?.zMoveUsed,
              defenderCover: nextBf.defenderCover,
              envChallenge: nextBf.envChallenge,
              itemsMap: data.itemsMap,
            },
            data.typeChart,
          );

          if (
            item.isFirstActiveTarget &&
            useZMoveNext &&
            !nextBf.attackerTransform?.zMoveUsed &&
            !zMoveConsumed
          ) {
            zMoveConsumed = true;
            setUseZMoveNext(false);
            nextBf.attackerTransform = {
              ...(nextBf.attackerTransform ?? createEmptyTransformation()),
              zMoveUsed: true,
            };
            bfChanged = true;
          }

          const dmgApplied = applyDamageToPokemon(
            nextTarget,
            tSp,
            targetDmgRoll.finalDamage,
            activeDefenseMode,
            {
              isLethal:
                selectedMove.isLethal || Boolean(targetDmgRoll.applyLethalDamage),
              itemsMap: data.itemsMap,
              bypassSubstitute: doesMoveBypassSubstitute(
                selectedMove,
                nextAtk,
                getEffectiveAbilityId(nextAtk),
              ),
            },
          );
          nextTarget = dmgApplied.updatedPokemon;
          actualDmg = dmgApplied.actualDamage;
          targetFainted = dmgApplied.fainted;
          if (dmgApplied.survivalNoteIt) {
            targetNotes.push(dmgApplied.survivalNoteIt);
          }

          if (targetDmgRoll.setDisguiseBroken) {
            nextTarget = { ...nextTarget, disguiseBroken: true };
            disguiseOrIceFaceTriggered = true;
            targetNotes.push('🎭 Fantasmanto');
          }
          if (targetDmgRoll.setIceFaceBroken) {
            nextTarget = { ...nextTarget, iceFaceBroken: true };
            disguiseOrIceFaceTriggered = true;
            targetNotes.push('🧊 Gelofaccia');
          }
          if (targetDmgRoll.popDefenderAirBalloon) {
            nextTarget = { ...nextTarget, heldItem: undefined };
            targetNotes.push('🎈 Palloncino scoppiato');
          }
          if (targetDmgRoll.knockOffDefenderItem) {
            nextTarget = { ...nextTarget, itemKnockedOff: true };
            targetNotes.push('Privazione: strumento rimosso');
          }
          if (targetDmgRoll.consumeDefenderWeaknessPolicy) {
            nextTarget = { ...nextTarget, heldItem: undefined };
            targetNotes.push('Vulneropolizza attivata');
          }
          if (targetDmgRoll.defenderStatBoosts) {
            for (const [statKey, delta] of Object.entries(
              targetDmgRoll.defenderStatBoosts,
            )) {
              const k = statKey as keyof StatModifiers;
              if (typeof delta === 'number' && delta !== 0) {
                targetMods[k] = Math.min(6, Math.max(-6, (targetMods[k] ?? 0) + delta));
                targetModsChanged = true;
              }
            }
          }

          if (dmgApplied.sturdyTriggered) targetNotes.push('Vigore (1 PS)');
          if (dmgApplied.focusSashTriggered) {
            targetNotes.push('Focalnastro (1 PS)');
          }

          // Recoil & Life Orb (Life Orb applied once on first active target)
          if (item.isFirstActiveTarget && (targetDmgRoll.lifeOrbRecoilToAttacker ?? 0) > 0) {
            targetRecoil += targetDmgRoll.lifeOrbRecoilToAttacker ?? 0;
          }
          if (detectMoveRecoil(selectedMove) && actualDmg > 0) {
            const rec = rollRecoilDamage(actualDmg);
            targetRecoil += rec.recoilDamage;
          }
        }

        // Post-move effects for this target
        const postRes = tSp
          ? resolvePostMoveEffects({
              move: selectedMove,
              attacker: nextAtk,
              defender: nextTarget,
              attackerTypes: attackerSpecies.types,
              defenderTypes: tSp.types,
              attackerMaxHp: attackerDerived?.maxHp,
              attackerTransform: nextBf.attackerTransform,
              defenderTransform: targetTransform,
              damageDealt: actualDmg,
              weather: activeWeather,
              terrain: nextBf.terrain,
              chanceResults: targetDmgRoll?.chanceResults,
              itemsMap: data.itemsMap,
            })
          : null;

        // Secondary statuses, chance effects & move stat changes
        if (hitChecklist.applyMoveEffectsAndChance && tSp) {
          if (selectedMove.statChanges) {
            for (const sc of selectedMove.statChanges) {
              let delta = sc.delta;
              if (selectedMove.id === 'growth' && activeWeather === 'sunny') {
                delta = delta * 2;
              }
              if (sc.target === 'self') {
                if (item.isFirstActiveTarget) {
                  nextAtkMods[sc.stat] = Math.min(
                    6,
                    Math.max(-6, (nextAtkMods[sc.stat] ?? 0) + delta),
                  );
                  atkModsChanged = true;
                }
              } else {
                targetMods[sc.stat] = Math.min(
                  6,
                  Math.max(-6, (targetMods[sc.stat] ?? 0) + delta),
                );
                targetModsChanged = true;
              }
            }
          }

          if (selectedMove.guaranteedStatus) {
            const isGrassImmune =
              selectedMove.isPowder && tSp.types.includes('Grass');
            if (!isGrassImmune) {
              const stRes = inflictStatus(
                nextTarget,
                tSp,
                selectedMove.guaranteedStatus,
              );
              if (!stRes.blockedReason && stRes.appliedId) {
                nextTarget = stRes.updatedPokemon;
                targetNotes.push(STATUS_LABELS_IT[stRes.appliedId]);
              }
            }
          }

          if (targetDmgRoll) {
            for (const ch of targetDmgRoll.chanceResults) {
              if (!ch.roll.triggered) continue;
              if (ch.status === 'flinch') {
                nextTarget = applyVolatileBadges(nextTarget, { flinched: true });
                targetNotes.push('Tentenna');
              } else if (ch.status) {
                const stRes = inflictStatus(nextTarget, tSp, ch.status);
                if (!stRes.blockedReason && stRes.appliedId) {
                  nextTarget = stRes.updatedPokemon;
                  targetNotes.push(STATUS_LABELS_IT[stRes.appliedId]);
                }
              } else if (ch.statChange) {
                if (ch.statChange.target === 'self') {
                  if (item.isFirstActiveTarget) {
                    nextAtkMods[ch.statChange.stat] = Math.min(
                      6,
                      Math.max(
                        -6,
                        (nextAtkMods[ch.statChange.stat] ?? 0) +
                          ch.statChange.delta,
                      ),
                    );
                    atkModsChanged = true;
                  }
                } else {
                  targetMods[ch.statChange.stat] = Math.min(
                    6,
                    Math.max(
                      -6,
                      (targetMods[ch.statChange.stat] ?? 0) + ch.statChange.delta,
                    ),
                  );
                  targetModsChanged = true;
                }
              }
            }
          }

          if (
            postRes &&
            (postRes.applyFlinchToDefender ||
              postRes.applyTrappedRoundsToDefender > 0)
          ) {
            nextTarget = applyVolatileBadges(nextTarget, {
              flinched: postRes.applyFlinchToDefender,
              trappedRounds: postRes.applyTrappedRoundsToDefender,
            });
          }
        }

        // Field/weather/screens/hazards ONCE (on first active target) + Drain/Shell Bell per target
        if (hitChecklist.applyFieldDrainAndPivot && postRes) {
          if (postRes.attackerHealHp > 0) {
            targetDrainHeal += postRes.attackerHealHp;
          }
          if (item.isFirstActiveTarget) {
            if (postRes.nextWeather) {
              batchWeather = postRes.nextWeather;
              setWeatherRoundsLeft(postRes.weatherRounds);
            }
            if (postRes.nextTerrain) {
              nextBf.terrain = postRes.nextTerrain;
              bfChanged = true;
              setTerrainRoundsLeft(postRes.terrainRounds);
            }
            if (postRes.addAttackerScreen) {
              const sc = postRes.addAttackerScreen;
              if (!nextBf.attackerScreens.includes(sc)) {
                nextBf.attackerScreens = [...nextBf.attackerScreens, sc];
                bfChanged = true;
              }
              setScreenRoundsLeft((prev) => ({
                ...prev,
                attacker: { ...prev.attacker, [sc]: postRes.screenRounds },
              }));
            }
            if (postRes.addDefenderHazard) {
              const hz = postRes.addDefenderHazard;
              if (!nextBf.defenderHazards.includes(hz)) {
                nextBf.defenderHazards = [...nextBf.defenderHazards, hz];
                bfChanged = true;
              }
            }
          }
        }

        // Held berry & contact abilities per target
        if (hitChecklist.applyContactAndBerries && tSp) {
          const berryCheck = applyHeldBerryCheck(nextTarget, tSp);
          nextTarget = berryCheck.pokemon;
          if (berryCheck.logText) targetNotes.push(berryCheck.logText);

          if (actualDmg > 0) {
            const contactRes = resolveContactStatusAbilities({
              move: selectedMove,
              attacker: nextAtk,
              defender: nextTarget,
            });
            if (contactRes.isContact) {
              if (contactRes.attackerStatus) {
                const stRes = inflictStatus(
                  nextAtk,
                  attackerSpecies,
                  contactRes.attackerStatus,
                );
                if (!stRes.blockedReason) {
                  nextAtk = stRes.updatedPokemon;
                }
              }
              if (contactRes.defenderStatus) {
                const stRes = inflictStatus(
                  nextTarget,
                  tSp,
                  contactRes.defenderStatus,
                );
                if (!stRes.blockedReason) {
                  nextTarget = stRes.updatedPokemon;
                }
              }
              if (contactRes.logs.length > 0) {
                batchNotes.push(...contactRes.logs);
              }
            }
          }
        }

        const isKo = targetFainted || nextTarget.currentHp <= 0;
        targetResolutions.push({
          targetRefId: item.targetRefId,
          targetOwnerId: combatantOwnerById[item.targetRefId],
          updatedPokemon: nextTarget,
          ...(targetModsChanged ? { statModifiers: targetMods } : {}),
          damageDealt: actualDmg,
          koTriggered: isKo,
        });

        perTargetResults.push({
          targetRefId: item.targetRefId,
          targetName: nextTarget.nickname,
          status: 'active',
          damageDealt: actualDmg,
          hpAfter: nextTarget.currentHp,
          drainHeal: targetDrainHeal,
          recoilDamage: targetRecoil,
        });

        summaryRows.push({
          targetRefId: item.targetRefId,
          targetName: nextTarget.nickname,
          effectivenessLabel: !masterBattleOptions.hideMoveEffectiveness
            ? effLabel
            : undefined,
          effectivenessClass: !masterBattleOptions.hideMoveEffectiveness
            ? effClass
            : undefined,
          outcomeText: isSupportMove
            ? targetNotes.length > 0
              ? targetNotes.join(' · ')
              : 'Effetto applicato'
            : disguiseOrIceFaceTriggered && actualDmg === 0
              ? targetNotes[0] ?? '0 PS'
              : `−${actualDmg} PS (${nextTarget.currentHp} PS)`,
          badgeText: isKo
            ? '💀 KO!'
            : targetNotes.length > 0
              ? targetNotes[0]
              : undefined,
          isKo,
        });
      }

      const agg = aggregateMultiTargetOutcome({
        attacker: nextAtk,
        perTargetResults,
        attackerMaxHp: attackerDerived?.maxHp,
      });

      // Apply aggregated drain heal & recoil to attacker
      if (agg.totalDrainHeal > 0 && nextAtk.currentHp > 0 && attackerDerived) {
        nextAtk = {
          ...nextAtk,
          currentHp: Math.min(
            attackerDerived.maxHp,
            nextAtk.currentHp + agg.totalDrainHeal,
          ),
        };
      }
      if (agg.totalRecoilDamage > 0) {
        nextAtk = {
          ...nextAtk,
          currentHp: Math.max(0, nextAtk.currentHp - agg.totalRecoilDamage),
        };
      }
      if (agg.moxieStrengthGain > 0) {
        nextAtkMods.strength = Math.min(
          6,
          Math.max(-6, (nextAtkMods.strength ?? 0) + agg.moxieStrengthGain),
        );
        atkModsChanged = true;
      }

      const headlineText = `${nextAtk.nickname} risolve ${selectedMove.nameIt} su ${plan.items.length} bersagli: ${agg.logLines.join(' | ')}${
        batchNotes.length > 0 ? ` • ${batchNotes.join(' • ')}` : ''
      }`;
      batchLogEntries.push(
        buildCombatLogEntry(
          isSupportMove ? 'status' : 'damage',
          headlineText,
          '-multi',
        ),
      );

      const multiPayload: MultiTargetCombatHitPayload = {
        attackerRefId,
        attackerOwnerId: combatantOwnerById[attackerRefId],
        updatedAttacker: nextAtk,
        ...(atkModsChanged ? { attackerStatModifiers: nextAtkMods } : {}),
        targetResolutions,
        ...(agg.moxieStacks > 0 ? { moxieStacksGained: agg.moxieStacks } : {}),
        ...(bfChanged ? { battlefieldPatch: nextBf } : {}),
        ...(activePendingReactions.length > 0
          ? { clearReactionBatchId: activeBatchId ?? '' }
          : {}),
        incrementAttackerActions: actionIncrementedForRoll ? 0 : 1,
        logEntries: batchLogEntries,
      };

      if (isLive) {
        await commitRoomMultiTargetCombatHit(multiPayload);
        if (batchWeather !== undefined) {
          void setRoomWeather(batchWeather);
        }
      } else {
        commitMultiTargetCombatHit(multiPayload);
        if (batchWeather !== undefined) {
          setWeather(batchWeather);
        }
      }

      setLastMultiHitSummary({
        moveName: selectedMove.nameIt,
        rows: summaryRows,
        moxieGain: agg.moxieStrengthGain,
      });
      setActionIncrementedForRoll(false);
      setPostMoveAppliedForRoll(true);
      setHitResolved(true);
      patchLiveBattle({ damageApplied: true, effectsApplied: true });
      return;
    }

    if (!defender || !defenderRefId || !defenderSpecies) {
      return;
    }

    let nextAttacker: PokemonInstance = {
      ...attacker,
      statuses: [...attacker.statuses],
    };
    let nextDefender: PokemonInstance = {
      ...defender,
      statuses: [...defender.statuses],
    };
    let nextAttackerMods: StatModifiers = { ...activeArena.attackerModifiers };
    let nextAttackerChannels: DetailedStatModifiers = {
      ...(activeArena.attackerModifierChannels ?? {}),
    };
    const pendingAttackerStatChanges: Partial<StatModifiers> = {};
    const pendingDefenderStatChanges: Partial<StatModifiers> = {};
    const queueStatChange = (
      side: 'attacker' | 'defender',
      stat: keyof StatModifiers,
      delta: number,
    ) => {
      if (!delta) return;
      const map =
        side === 'attacker'
          ? pendingAttackerStatChanges
          : pendingDefenderStatChanges;
      map[stat] = (map[stat] ?? 0) + delta;
    };
    const nextBattlefield: BattlefieldState = {
      ...activeBattlefield,
      attackerScreens: [...activeBattlefield.attackerScreens],
      defenderScreens: [...activeBattlefield.defenderScreens],
      attackerHazards: [...activeBattlefield.attackerHazards],
      defenderHazards: [...activeBattlefield.defenderHazards],
    };
    let nextWeather: WeatherId | undefined;
    let modifiersChanged = false;
    let battlefieldChanged = false;

    const logEntries: CombatLogEntry[] = [];
    const notes: string[] = [];

    // Auto-roll damage if offensive move and damage hasn't been rolled yet
    let resolvedDamage = effectiveDamageResult;
    let rolledDamageNow = false;
    if (
      !isSupportMove &&
      !resolvedDamage &&
      hitChecklist.applyDamageAndRecoil &&
      !(effectiveReactionResult?.succeeded ?? false)
    ) {
      resolvedDamage = rollDamage(
        {
          attacker: nextAttacker,
          attackerSpecies,
          defender: nextDefender,
          defenderSpecies,
          move: selectedMove,
          defenseMode: activeDefenseMode,
          isCriticalHit: effectiveAccuracyResult.isCriticalHit,
          attackerModifiers: nextAttackerMods,
          defenderModifiers: activeArena.defenderModifiers,
          ignoredPainSuccesses: attackerIgnoredPain,
          holdBackHalf: effectiveHoldBackHalf,
          shieldReduction: effectiveShieldActive
            ? (selectedMove.shieldReduction ?? 3)
            : 0,
          weather: activeWeather,
          terrain: nextBattlefield.terrain,
          defenderScreens: nextBattlefield.defenderScreens,
          attackerTransform: nextBattlefield.attackerTransform,
          defenderTransform: nextBattlefield.defenderTransform,
          useZMove: useZMoveNext && !nextBattlefield.attackerTransform?.zMoveUsed,
          defenderCover: nextBattlefield.defenderCover,
          envChallenge: nextBattlefield.envChallenge,
          itemsMap: data.itemsMap,
        },
        data.typeChart,
      );
      rolledDamageNow = true;
      if (useZMoveNext && !nextBattlefield.attackerTransform?.zMoveUsed) {
        setUseZMoveNext(false);
        nextBattlefield.attackerTransform = {
          ...(nextBattlefield.attackerTransform ?? createEmptyTransformation()),
          zMoveUsed: true,
        };
        battlefieldChanged = true;
      }
      const moveDisplayName =
        nextBattlefield.attackerTransform?.kind === 'dynamax' ||
        nextBattlefield.attackerTransform?.kind === 'gigamax'
          ? getDynamaxMoveNameIt(selectedMove.type, selectedMove.category)
          : selectedMove.nameIt;
      const dmgNotes = [
        resolvedDamage.contactAbilityNote,
        resolvedDamage.lifeOrbNote,
        resolvedDamage.shellBellNote,
      ].filter(Boolean);
      logEntries.push(
        buildCombatLogEntry(
          'damage',
          `${moveDisplayName} vs ${nextDefender.nickname}: ${resolvedDamage.formulaSummaryText}${
            dmgNotes.length > 0 ? ` • ${dmgNotes.join(' • ')}` : ''
          }`,
          '-dmgroll',
        ),
      );
    }

    // 4. Universal Will Point spend (-1 PV for any move with costsWillPoint)
    if (
      hitChecklist.spendWillPoint &&
      selectedMove.costsWillPoint &&
      !willSpentForRoll
    ) {
      const willRes = spendMoveWillPoint(nextAttacker, selectedMove);
      if (willRes.spent) {
        nextAttacker = willRes.updatedPokemon;
        setWillSpentForRoll(true);
      }
      if (willRes.noteIt) {
        notes.push(willRes.noteIt);
      }
    }

    // 1. Damage, Sturdy/Focus Sash survival, Move Recoil & Life Orb
    let actualDamage = 0;
    let defenderFainted = false;
    if (
      hitChecklist.applyDamageAndRecoil &&
      !isSupportMove &&
      resolvedDamage &&
      !(effectiveReactionResult?.succeeded ?? false)
    ) {
      const dmgRes = applyDamageToPokemon(
        nextDefender,
        defenderSpecies,
        resolvedDamage.finalDamage,
        activeDefenseMode,
        {
          isLethal: selectedMove.isLethal || Boolean(resolvedDamage.applyLethalDamage),
          itemsMap: data.itemsMap,
          bypassSubstitute: doesMoveBypassSubstitute(
            selectedMove,
            nextAttacker,
            getEffectiveAbilityId(nextAttacker),
          ),
        },
      );
      nextDefender = dmgRes.updatedPokemon;
      actualDamage = dmgRes.actualDamage;
      defenderFainted = dmgRes.fainted;

      if (dmgRes.survivalNoteIt) {
        notes.push(dmgRes.survivalNoteIt);
      } else {
        if (dmgRes.sturdyTriggered) {
          notes.push('resiste con 1 PS grazie a Vigore!');
        }
        if (dmgRes.focusSashTriggered) {
          notes.push('resiste con 1 PS grazie al Focalnastro (consumato)!');
        }
      }
      if ((selectedMove.isLethal || resolvedDamage.applyLethalDamage) && actualDamage > 0) {
        notes.push(`+${actualDamage} Danni Letali`);
      }

      let recoilTotal = 0;
      const lifeOrbRecoil = resolvedDamage.lifeOrbRecoilToAttacker ?? 0;
      if (lifeOrbRecoil > 0) {
        recoilTotal += lifeOrbRecoil;
        notes.push(`${nextAttacker.nickname} −${lifeOrbRecoil} PS (Assorbisfera)`);
      }
      if (detectMoveRecoil(selectedMove) && actualDamage > 0) {
        const rec = rollRecoilDamage(actualDamage);
        if (rec.recoilDamage > 0) {
          recoilTotal += rec.recoilDamage;
          notes.push(`${nextAttacker.nickname} −${rec.recoilDamage} PS (Contraccolpo)`);
        }
      }
      if (recoilTotal > 0) {
        nextAttacker = {
          ...nextAttacker,
          currentHp: Math.max(0, nextAttacker.currentHp - recoilTotal),
        };
      }
    }

    const bypassSubstituteForMove = selectedMove
      ? doesMoveBypassSubstitute(
          selectedMove,
          attacker ?? undefined,
          attacker ? getEffectiveAbilityId(attacker) : undefined,
        )
      : false;
    const defenderProtectedBySub =
      (nextDefender.substituteHp ?? 0) > 0 && !bypassSubstituteForMove;

    // Smack Down (Abbattimento) grounds a defender currently in 'sky' out-of-range
    const moveKeyLower = selectedMove.id.trim().toLowerCase();
    const moveNameLower = selectedMove.nameIt.trim().toLowerCase();
    if (
      !attackDodged &&
      nextDefender.outOfRange?.zone === 'sky' &&
      (moveKeyLower === 'abbattimento' ||
        moveKeyLower === 'smack-down' ||
        moveNameLower === 'abbattimento')
    ) {
      nextDefender = { ...nextDefender, outOfRange: null };
      notes.push(`${nextDefender.nickname} viene abbattuto al suolo!`);
    }

    // Pre-compute post-move effects once (used by items 2 & 3 and atomic resolver)
    const postRes = resolvePostMoveEffects({
      move: selectedMove,
      attacker: nextAttacker,
      defender: nextDefender,
      attackerTypes: attackerSpecies.types,
      defenderTypes: defenderSpecies.types,
      attackerMaxHp: attackerDerived?.maxHp,
      attackerTransform: nextBattlefield.attackerTransform,
      defenderTransform: nextBattlefield.defenderTransform,
      damageDealt: attackDodged ? 0 : actualDamage,
      weather: activeWeather,
      terrain: nextBattlefield.terrain,
      chanceResults: attackDodged ? [] : resolvedDamage?.chanceResults,
      itemsMap: data.itemsMap,
    });

    // 2. Guaranteed Status, Chance Effects, Volatile Badges, Direct Heal & Atomic Stat Changes
    if (hitChecklist.applyMoveEffectsAndChance) {
      const atkHeldMeta = getHeldItemBattleMetadata(
        nextAttacker.heldItem,
        data.itemsMap,
      );
      if (atkHeldMeta.isChoiceItem && !nextAttacker.choiceLockedMoveId) {
        nextAttacker = {
          ...nextAttacker,
          choiceLockedMoveId: selectedMove.id,
        };
      }

      if (selectedMove.healHp && attackerDerived) {
        let healAmount = selectedMove.healHp;
        if (selectedMove.id === 'synthesis') {
          healAmount =
            activeWeather === 'sunny' ? 5 : activeWeather !== 'none' ? 1 : 3;
        }
        nextAttacker = {
          ...nextAttacker,
          currentHp: Math.min(
            attackerDerived.maxHp,
            nextAttacker.currentHp + healAmount,
          ),
        };
        notes.push(`${nextAttacker.nickname} cura ${healAmount} PS`);
      }

      if (selectedMove.statChanges) {
        for (const sc of selectedMove.statChanges) {
          const side = sc.target === 'self' ? 'attacker' : 'defender';
          if (side === 'defender' && (attackDodged || defenderProtectedBySub)) {
            if (defenderProtectedBySub && !attackDodged) {
              notes.push(`Il Sostituto di ${nextDefender.nickname} blocca la variazione di statistica.`);
            }
            continue;
          }
          if (
            side === 'attacker' &&
            hitChecklist.applyFieldDrainAndPivot &&
            postRes.attackerStatChanges &&
            (postRes.attackerStatChanges[sc.stat] ?? 0) !== 0
          ) {
            continue;
          }
          let delta = sc.delta;
          if (selectedMove.id === 'growth' && activeWeather === 'sunny') {
            delta = delta * 2;
          }
          queueStatChange(side, sc.stat, delta);
        }
      }

      if (selectedMove.guaranteedStatus && !attackDodged) {
        if (defenderProtectedBySub) {
          notes.push(`Il Sostituto di ${nextDefender.nickname} blocca lo stato.`);
        } else {
          const isGrassImmuneToPowder =
            selectedMove.isPowder && defenderSpecies.types.includes('Grass');
          if (isGrassImmuneToPowder) {
            notes.push(
              `${nextDefender.nickname} (Tipo Erba) è immune alle mosse Polvere.`,
            );
          } else {
            const stRes = inflictStatus(
              nextDefender,
              defenderSpecies,
              selectedMove.guaranteedStatus,
            );
            if (stRes.blockedReason) {
              notes.push(stRes.blockedReason);
            } else {
              nextDefender = stRes.updatedPokemon;
              notes.push(
                `${nextDefender.nickname} ora ha ${STATUS_LABELS_IT[stRes.appliedId!]}`,
              );
            }
          }
        }
      }

      if (resolvedDamage && !attackDodged) {
        for (const ch of resolvedDamage.chanceResults) {
          if (!ch.roll.triggered) continue;
          const isSelfTarget = ch.statChange?.target === 'self';
          if (!isSelfTarget && defenderProtectedBySub) {
            continue;
          }
          if (ch.status === 'flinch') {
            if (!nextDefender.flinched) {
              nextDefender = applyVolatileBadges(nextDefender, { flinched: true });
            }
            notes.push(`${nextDefender.nickname} tentenna!`);
          } else if (ch.status) {
            const stRes = inflictStatus(nextDefender, defenderSpecies, ch.status);
            if (stRes.blockedReason) {
              notes.push(stRes.blockedReason);
            } else {
              nextDefender = stRes.updatedPokemon;
              notes.push(
                `${nextDefender.nickname} subisce ${STATUS_LABELS_IT[stRes.appliedId!]}${
                  stRes.immediateDamage > 0 ? ` (−${stRes.immediateDamage} PS)` : ''
                }`,
              );
            }
          } else if (ch.statChange) {
            const side =
              ch.statChange.target === 'self' ? 'attacker' : 'defender';
            queueStatChange(side, ch.statChange.stat, ch.statChange.delta);
          }
        }
      }

      if (
        !attackDodged &&
        !defenderProtectedBySub &&
        (postRes.applyFlinchToDefender ||
          postRes.applyTrappedRoundsToDefender > 0)
      ) {
        nextDefender = applyVolatileBadges(nextDefender, {
          flinched: postRes.applyFlinchToDefender,
          trappedRounds: postRes.applyTrappedRoundsToDefender,
        });
        if (postRes.applyTrappedRoundsToDefender > 0) {
          notes.push(
            `${nextDefender.nickname} è Intrappolato (${
              postRes.applyTrappedRoundsToDefender >= 99
                ? 'Scena'
                : `${postRes.applyTrappedRoundsToDefender}R`
            })!`,
          );
        }
      }

      if (detectMoveTwoTurn(selectedMove) === 'recharge') {
        nextBattlefield.attackerMustRecharge = true;
        battlefieldChanged = true;
        notes.push(`${nextAttacker.nickname} dovrà ricaricarsi al prossimo turno`);
      }
    }

    // 3. Field (Weather/Terrain/Screens/Hazards), Drain + Shell Bell & Pivot Switch
    if (hitChecklist.applyFieldDrainAndPivot) {
      if (
        postRes.attackerHealHp > 0 &&
        nextAttacker.currentHp > 0 &&
        attackerDerived
      ) {
        nextAttacker = {
          ...nextAttacker,
          currentHp: Math.min(
            attackerDerived.maxHp,
            nextAttacker.currentHp + postRes.attackerHealHp,
          ),
        };
      }
      if (postRes.nextWeather) {
        nextWeather = postRes.nextWeather;
        setWeatherRoundsLeft(postRes.weatherRounds);
      }
      if (postRes.nextTerrain) {
        nextBattlefield.terrain = postRes.nextTerrain;
        battlefieldChanged = true;
        setTerrainRoundsLeft(postRes.terrainRounds);
      }
      if (postRes.addAttackerScreen) {
        const sc = postRes.addAttackerScreen;
        if (!nextBattlefield.attackerScreens.includes(sc)) {
          nextBattlefield.attackerScreens = [
            ...nextBattlefield.attackerScreens,
            sc,
          ];
          battlefieldChanged = true;
        }
        setScreenRoundsLeft((prev) => ({
          ...prev,
          attacker: { ...prev.attacker, [sc]: postRes.screenRounds },
        }));
      }
      if (postRes.addDefenderHazard) {
        const hz = postRes.addDefenderHazard;
        if (!nextBattlefield.defenderHazards.includes(hz)) {
          nextBattlefield.defenderHazards = [
            ...nextBattlefield.defenderHazards,
            hz,
          ];
          battlefieldChanged = true;
        }
      }
      if (!attackDodged && postRes.triggersPivotSwitch && attackerRefId) {
        const isBatonPass = Boolean(postRes.isBatonPass);
        const batonPassPayload = isBatonPass
          ? extractBatonPassPayload(
              nextAttacker,
              nextAttackerMods,
              activeArena.attackerModifierChannels,
            )
          : undefined;
        setPendingPivotSwitch({
          side: 'attacker',
          fromRefId: attackerRefId,
          fromNickname: nextAttacker.nickname,
          moveNameIt: selectedMove.nameIt,
          passesStatBoosts: postRes.passesStatBoosts || isBatonPass,
          savedActionNumber: activeArena.attackerActionNumber,
          savedModifiers: { ...nextAttackerMods },
          savedInit: effectiveAttackerInit,
          ...(isBatonPass
            ? {
                isBatonPass: true,
                batonPassPayload,
                outgoingPokemonId: nextAttacker.instanceId,
              }
            : {}),
        });
      }
      for (const ev of postRes.eventsIt) {
        if (!notes.includes(ev)) {
          notes.push(ev);
        }
      }
    }

    // 5. Real Contact (Helmet/Rough Skin + Status Abilities), Moxie on KO & Held Berries
    if (hitChecklist.applyContactAndBerries) {
      const contactRecoil = resolvedDamage?.contactRecoilToAttacker ?? 0;
      if (contactRecoil > 0) {
        nextAttacker = {
          ...nextAttacker,
          currentHp: Math.max(0, nextAttacker.currentHp - contactRecoil),
        };
        const contactReason =
          resolvedDamage?.contactAbilityNote ?? 'Danno da contatto';
        notes.push(
          `${nextAttacker.nickname} −${contactRecoil} PS (${contactReason})`,
        );
      }

      if (!(effectiveReactionResult?.succeeded ?? false)) {
        const contactStatusRes = resolveContactStatusAbilities({
          attacker: nextAttacker,
          defender: nextDefender,
          attackerTypes: attackerSpecies.types,
          defenderTypes: defenderSpecies.types,
          move: selectedMove,
        });
        if (contactStatusRes.attackerStatus) {
          const stRes = inflictStatus(
            nextAttacker,
            attackerSpecies,
            contactStatusRes.attackerStatus,
          );
          if (!stRes.blockedReason) {
            nextAttacker = stRes.updatedPokemon;
          }
        }
        if (contactStatusRes.defenderStatus) {
          const stRes = inflictStatus(
            nextDefender,
            defenderSpecies,
            contactStatusRes.defenderStatus,
          );
          if (!stRes.blockedReason) {
            nextDefender = stRes.updatedPokemon;
          }
        }
        if (contactStatusRes.logs.length > 0) {
          notes.push(...contactStatusRes.logs);
        }
      }

      const moxieRes = resolveMoxieOnKo({
        attacker: nextAttacker,
        defenderHpAfter: nextDefender.currentHp,
        currentChannels: nextAttackerChannels,
        fallbackStrengthNet: nextAttackerMods.strength,
      });
      if (moxieRes.triggered) {
        if (moxieRes.nextChannels) {
          nextAttackerChannels = moxieRes.nextChannels;
        }
        if (moxieRes.changed) {
          nextAttackerMods = {
            ...nextAttackerMods,
            strength: moxieRes.netStrength,
          };
          modifiersChanged = true;
        }
        if (moxieRes.logIt) {
          notes.push(moxieRes.logIt);
        }
      }

      // Held Berries on both Defender and Attacker
      const defBerry = applyHeldBerryCheck(nextDefender, defenderSpecies);
      nextDefender = defBerry.pokemon;
      if (defBerry.logText) {
        notes.push(defBerry.logText);
      }

      const atkBerry = applyHeldBerryCheck(nextAttacker, attackerSpecies);
      nextAttacker = atkBerry.pokemon;
      if (atkBerry.logText) {
        notes.push(atkBerry.logText);
      }
    }

    // Final cleanup: clear flinch on attacker and sanitize 2-turn state on KO / sleep / freeze / flinch
    nextAttacker = sanitizeTwoTurnState(clearFlinchAfterAction(nextAttacker));
    nextDefender = sanitizeTwoTurnState(nextDefender);

    const arenaPatch: Partial<ArenaState> = {};
    if (modifiersChanged) {
      arenaPatch.attackerModifiers = nextAttackerMods;
      arenaPatch.attackerModifierChannels = nextAttackerChannels;
    }
    if (battlefieldChanged) {
      arenaPatch.battlefield = nextBattlefield;
    }

    // Update KO completion state in turnTracker if active
    if (
      activeTurnTracker.active &&
      (nextDefender.currentHp <= 0 || nextAttacker.currentHp <= 0)
    ) {
      const nextEntries = activeTurnTracker.entries.map((entry) => {
        if (entry.refId === defenderRefId && nextDefender.currentHp <= 0) {
          return { ...entry, turnCompleted: true };
        }
        if (entry.refId === attackerRefId && nextAttacker.currentHp <= 0) {
          return { ...entry, turnCompleted: true };
        }
        return entry;
      });
      arenaPatch.turnTracker = {
        ...activeTurnTracker,
        entries: nextEntries,
      };
    }

    const extraPerishUpdated: PokemonInstance[] = [];
    if (hitChecklist.applyFieldDrainAndPivot && postRes.triggersPerishSong) {
      const actorAb = getEffectiveAbilityId(nextAttacker);
      for (const refId of battleSides.allActiveIds) {
        if (refId === attackerRefId || refId === defenderRefId) continue;
        const mon = combatantsById[refId];
        if (!mon || mon.currentHp <= 0) continue;
        const psRes = applyPerishSongToCombatant(mon, nextAttacker, actorAb);
        if (psRes.applied) {
          extraPerishUpdated.push(psRes.updatedPokemon);
        }
        notes.push(psRes.noteIt);
      }
    }

    const headline =
      !isSupportMove && hitChecklist.applyDamageAndRecoil && resolvedDamage
        ? `${nextDefender.nickname} subisce ${actualDamage} ${
            actualDamage === 1 ? 'danno' : 'danni'
          } (${nextDefender.currentHp} PS rimasti)${
            defenderFainted || nextDefender.currentHp <= 0 ? ' — KO!' : ''
          }`
        : `${nextAttacker.nickname} risolve ${selectedMove.nameIt}`;
    logEntries.unshift(
      buildCombatLogEntry(
        !isSupportMove && hitChecklist.applyDamageAndRecoil ? 'damage' : 'status',
        `${headline}${notes.length > 0 ? ` • ${notes.join(' • ')}` : ''}.`,
        '-resolve',
      ),
    );

    const commitRes = await commitHitResolutionUnified({
      attackerPokemon: nextAttacker,
      defenderPokemon: nextDefender,
      ...(extraPerishUpdated.length > 0
        ? { extraUpdatedPokemons: extraPerishUpdated }
        : {}),
      arenaPatch,
      clearPendingReaction: true,
      logEntries,
      ...(nextWeather !== undefined ? { weather: nextWeather } : {}),
      move: selectedMove,
      netDamage: actualDamage,
      defenderHpBeforeHit: defender.currentHp,
      defenderMaxHp: defenderDerived?.maxHp,
      attackerMaxHp: attackerDerived?.maxHp,
      ...(hitChecklist.applyContactAndBerries || postRes.triggersTransform
        ? { attackerSpecies, defenderSpecies }
        : {}),
      defenseMode: activeDefenseMode,
      ...(hitChecklist.applyDamageAndRecoil && resolvedDamage
        ? {
            damageResult: {
              knockOffDefenderItem: resolvedDamage.knockOffDefenderItem,
              setDisguiseBroken: resolvedDamage.setDisguiseBroken,
              setIceFaceBroken: resolvedDamage.setIceFaceBroken,
              popDefenderAirBalloon: resolvedDamage.popDefenderAirBalloon,
              consumeDefenderWeaknessPolicy:
                resolvedDamage.consumeDefenderWeaknessPolicy,
              defenderStatBoosts: resolvedDamage.defenderStatBoosts,
              triggerDefenderPivot: resolvedDamage.triggerDefenderPivot,
            },
          }
        : {}),
      ...(hitChecklist.applyFieldDrainAndPivot
        ? { postMoveEffects: postRes }
        : {}),
      ...(Object.keys(pendingAttackerStatChanges).length > 0
        ? { attackerStatChanges: pendingAttackerStatChanges }
        : {}),
      ...(Object.keys(pendingDefenderStatChanges).length > 0
        ? { defenderStatChanges: pendingDefenderStatChanges }
        : {}),
      attackerSide: 'attacker',
      itemsMap: data.itemsMap,
    });

    if (commitRes.defenderEmergencyPivotPokemonId) {
      setPendingEmergencyPivot({
        side: 'defender',
        fromRefId: defenderRefId,
        pokemonId: commitRes.defenderEmergencyPivotPokemonId,
        fromNickname: nextDefender.nickname,
        savedActionNumber: activeArena.defenderActionNumber,
        savedInit: effectiveDefenderInit,
      });
    }

    setPostMoveAppliedForRoll(true);
    setHitResolved(true);
    patchLiveBattle({
      ...(rolledDamageNow && resolvedDamage
        ? { damageResult: resolvedDamage }
        : {}),
      damageApplied: true,
      effectsApplied: true,
    });
    } finally {
      resolveHitInFlightRef.current = false;
      setResolveHitBusy(false);
    }
  };

  const handleApplyDamage = () => {
    if (
      !defender ||
      !defenderRefId ||
      !defenderSpecies ||
      !effectiveDamageResult ||
      effectiveDamageApplied ||
      effectiveReactionResult?.succeeded
    ) {
      return;
    }
    const res = applyDamageToPokemon(
      defender,
      defenderSpecies,
      effectiveDamageResult.finalDamage,
      activeDefenseMode,
      {
        isLethal: selectedMove?.isLethal,
        itemsMap: data.itemsMap,
        bypassSubstitute: selectedMove
          ? doesMoveBypassSubstitute(
              selectedMove,
              attacker ?? undefined,
              attacker ? getEffectiveAbilityId(attacker) : undefined,
            )
          : false,
      },
    );

    const extraNotes: string[] = [];
    if (res.survivalNoteIt) {
      extraNotes.push(res.survivalNoteIt);
    } else {
      if (res.sturdyTriggered) {
        extraNotes.push('resiste con 1 PS grazie a Vigore!');
      }
      if (res.focusSashTriggered) {
        extraNotes.push('resiste con 1 PS grazie al Focalnastro (consumato)!');
      }
    }
    if (selectedMove?.isLethal && res.actualDamage > 0) {
      extraNotes.push(`+${res.actualDamage} Danni Letali`);
    }

    // Trigger defender held berry immediately after damage
    const defBerry = applyHeldBerryCheck(res.updatedPokemon, defenderSpecies);
    let nextDefender = defBerry.pokemon;
    if (defBerry.logText) {
      extraNotes.push(defBerry.logText);
    }

    let nextAttacker = attacker;
    if (attacker && attackerRefId && attackerSpecies && selectedMove) {
      let attackerRecoil = 0;
      const lifeOrbRecoil = effectiveDamageResult.lifeOrbRecoilToAttacker ?? 0;
      if (lifeOrbRecoil > 0) {
        attackerRecoil += lifeOrbRecoil;
        extraNotes.push(`${attacker.nickname} −${lifeOrbRecoil} PS (Assorbisfera)`);
      }
      const contactRecoil = effectiveDamageResult.contactRecoilToAttacker ?? 0;
      if (contactRecoil > 0) {
        attackerRecoil += contactRecoil;
        const contactReason =
          effectiveDamageResult.contactAbilityNote ?? 'Danno da contatto';
        extraNotes.push(
          `${attacker.nickname} −${contactRecoil} PS (${contactReason})`,
        );
      }
      if (detectMoveRecoil(selectedMove) && res.actualDamage > 0) {
        const rec = rollRecoilDamage(res.actualDamage);
        if (rec.recoilDamage > 0) {
          attackerRecoil += rec.recoilDamage;
          extraNotes.push(
            `${attacker.nickname} −${rec.recoilDamage} PS (Contraccolpo)`,
          );
        }
      }
      if (attackerRecoil > 0 && nextAttacker) {
        nextAttacker = {
          ...nextAttacker,
          currentHp: Math.max(0, nextAttacker.currentHp - attackerRecoil),
        };
        const atkBerry = applyHeldBerryCheck(nextAttacker, attackerSpecies);
        nextAttacker = atkBerry.pokemon;
        if (atkBerry.logText) {
          extraNotes.push(atkBerry.logText);
        }
      }

      // Automatic post-move effects (Drain, Shell Bell, Weather, Terrain, Screens, Hazards, Volatile Badges, Pivot)
      if (!postMoveAppliedForRoll) {
        const post = applyPostMoveEffectsUnified(
          res.actualDamage,
          effectiveDamageResult.chanceResults,
          {
            currentAttacker: nextAttacker ?? attacker,
            currentDefender: nextDefender,
          },
        );
        if (post.updatedAttacker) nextAttacker = post.updatedAttacker;
        if (post.updatedDefender) nextDefender = post.updatedDefender;
        extraNotes.push(...post.events);
      }

      if (nextAttacker) {
        nextAttacker = clearFlinchAfterAction(nextAttacker);
        if (nextAttacker !== attacker) {
          mutateCombatantPokemon(attackerRefId, nextAttacker);
        }
      }
    }

    mutateCombatantPokemon(defenderRefId, nextDefender);
    patchLiveBattle({ damageApplied: true });
    clearActivePendingReaction();

    logCombatEvent(
      'damage',
      `${defender.nickname} subisce ${res.actualDamage} ${
        res.actualDamage === 1 ? 'danno' : 'danni'
      } (${nextDefender.currentHp} PS rimasti)${
        res.fainted ? ' — KO!' : ''
      }${extraNotes.length > 0 ? ` • ${extraNotes.join(' • ')}` : ''}.`,
    );
  };

  const handleApplyMoveEffects = async () => {
    if (
      !attacker ||
      !attackerRefId ||
      !attackerSpecies ||
      !defender ||
      !defenderRefId ||
      !defenderSpecies ||
      !selectedMove ||
      effectiveEffectsApplied
    ) {
      return;
    }

    const appliedNotes: string[] = [];

    // Deduct Will Point if not already deducted during accuracy roll
    let currentAttacker = attacker;
    let currentDefender = defender;
    let attackerChanged = false;
    let defenderChanged = false;

    if (selectedMove.costsWillPoint && !willSpentForRoll) {
      const willRes = spendMoveWillPoint(currentAttacker, selectedMove);
      if (willRes.spent) {
        currentAttacker = willRes.updatedPokemon;
        attackerChanged = true;
        setWillSpentForRoll(true);
      }
      if (willRes.noteIt) {
        appliedNotes.push(willRes.noteIt);
      }
    }

    // Choice lock if user applied Support move directly without rolling accuracy
    const atkHeldMeta = getHeldItemBattleMetadata(
      currentAttacker.heldItem,
      data.itemsMap,
    );
    if (atkHeldMeta.isChoiceItem && !currentAttacker.choiceLockedMoveId) {
      currentAttacker = {
        ...currentAttacker,
        choiceLockedMoveId: selectedMove.id,
      };
      attackerChanged = true;
    }

    // Healing move
    if (selectedMove.healHp && attackerDerived) {
      let healAmount = selectedMove.healHp;
      if (selectedMove.id === 'synthesis') {
        healAmount =
          activeWeather === 'sunny' ? 5 : activeWeather !== 'none' ? 1 : 3;
      }
      currentAttacker = {
        ...currentAttacker,
        currentHp: Math.min(
          attackerDerived.maxHp,
          currentAttacker.currentHp + healAmount,
        ),
      };
      attackerChanged = true;
      appliedNotes.push(`${attacker.nickname} cura ${healAmount} PS`);
    }

    const applyStatChangeUnified = async (
      side: 'attacker' | 'defender',
      stat: keyof StatModifiers,
      delta: number,
    ) => {
      if (isLive) {
        return applyRoomMoveStatChange(side, stat, delta);
      }
      return applyArenaMoveStatChange(side, stat, delta);
    };

    const attackDodged = Boolean(effectiveReactionResult?.succeeded);
    const bypassSubstituteForMove = selectedMove
      ? doesMoveBypassSubstitute(
          selectedMove,
          attacker ?? undefined,
          attacker ? getEffectiveAbilityId(attacker) : undefined,
        )
      : false;
    const defenderProtectedBySub =
      (currentDefender.substituteHp ?? 0) > 0 && !bypassSubstituteForMove;

    // Stat changes (non-stacking per Corebook ITA pp. 78-79)
    if (selectedMove.statChanges) {
      for (const sc of selectedMove.statChanges) {
        const side = sc.target === 'self' ? 'attacker' : 'defender';
        if (side === 'defender' && (attackDodged || defenderProtectedBySub)) {
          if (defenderProtectedBySub && !attackDodged) {
            appliedNotes.push(
              `Il Sostituto di ${defender.nickname} blocca la variazione di statistica.`,
            );
          }
          continue;
        }
        let delta = sc.delta;
        if (selectedMove.id === 'growth' && activeWeather === 'sunny') {
          delta = delta * 2;
        }
        const res = await applyStatChangeUnified(side, sc.stat, delta);
        const targetName =
          side === 'attacker' ? attacker.nickname : defender.nickname;
        const statLabel = MODIFIER_LABELS_IT[sc.stat];
        if (!res.changed) {
          appliedNotes.push(
            `${targetName}: ${statLabel} (${
              delta > 0 ? `+${delta}` : delta
            } già attivo, non cumulabile)`,
          );
        } else {
          const splitNote =
            res.buff > 0 && res.debuff > 0
              ? ` [↑${res.buff}/↓${res.debuff}]`
              : '';
          appliedNotes.push(
            `${targetName}: ${statLabel} ora ${
              res.netValue > 0 ? `+${res.netValue}` : res.netValue
            }${splitNote}`,
          );
        }
      }
    }

    // Guaranteed status
    if (selectedMove.guaranteedStatus && !attackDodged) {
      if (defenderProtectedBySub) {
        appliedNotes.push(`Il Sostituto di ${defender.nickname} blocca lo stato.`);
      } else {
        const isGrassImmuneToPowder =
          selectedMove.isPowder && defenderSpecies.types.includes('Grass');
        if (isGrassImmuneToPowder) {
          appliedNotes.push(
            `${defender.nickname} (Tipo Erba) è immune alle mosse Polvere.`,
          );
        } else {
          const res = inflictStatus(
            currentDefender,
            defenderSpecies,
            selectedMove.guaranteedStatus,
          );
          if (res.blockedReason) {
            appliedNotes.push(res.blockedReason);
          } else {
            const defBerry = applyHeldBerryCheck(
              res.updatedPokemon,
              defenderSpecies,
            );
            currentDefender = defBerry.pokemon;
            defenderChanged = true;
            appliedNotes.push(
              `${defender.nickname} ora ha ${STATUS_LABELS_IT[res.appliedId!]}`,
            );
            if (defBerry.logText) appliedNotes.push(defBerry.logText);
          }
        }
      }
    }

    // Triggered Chance Effects
    if (effectiveDamageResult && !attackDodged) {
      for (const ch of effectiveDamageResult.chanceResults) {
        if (!ch.roll.triggered) continue;
        const isSelfTarget = ch.statChange?.target === 'self';
        if (!isSelfTarget && defenderProtectedBySub) continue;
        if (ch.status === 'flinch') {
          if (!currentDefender.flinched) {
            currentDefender = applyVolatileBadges(currentDefender, {
              flinched: true,
            });
            defenderChanged = true;
          }
          if (!postMoveAppliedForRoll) {
            appliedNotes.push(`${defender.nickname} tentenna!`);
          }
        } else if (ch.status) {
          const res = inflictStatus(currentDefender, defenderSpecies, ch.status);
          if (res.blockedReason) {
            appliedNotes.push(res.blockedReason);
          } else {
            const defBerry = applyHeldBerryCheck(
              res.updatedPokemon,
              defenderSpecies,
            );
            currentDefender = defBerry.pokemon;
            defenderChanged = true;
            appliedNotes.push(
              `${defender.nickname} subisce ${STATUS_LABELS_IT[res.appliedId!]}${
                res.immediateDamage > 0
                  ? ` (−${res.immediateDamage} PS)`
                  : ''
              }`,
            );
            if (defBerry.logText) appliedNotes.push(defBerry.logText);
          }
        } else if (ch.statChange) {
          const side =
            ch.statChange.target === 'self' ? 'attacker' : 'defender';
          const res = await applyStatChangeUnified(
            side,
            ch.statChange.stat,
            ch.statChange.delta,
          );
          const targetName =
            side === 'attacker' ? attacker.nickname : defender.nickname;
          const statLabel = MODIFIER_LABELS_IT[ch.statChange.stat];
          if (!res.changed) {
            appliedNotes.push(
              `${targetName}: ${statLabel} (già attivo, non cumulabile)`,
            );
          } else {
            const splitNote =
              res.buff > 0 && res.debuff > 0
                ? ` [↑${res.buff}/↓${res.debuff}]`
                : '';
            appliedNotes.push(
              `${ch.descriptionIt} → ${targetName} ${statLabel} ora ${
                res.netValue > 0 ? `+${res.netValue}` : res.netValue
              }${splitNote}`,
            );
          }
        }
      }

      if (effectiveDamageResult.staticAbilityRoll?.triggered) {
        const res = inflictStatus(currentAttacker, attackerSpecies, 'paralysis');
        if (!res.blockedReason) {
          const atkBerry = applyHeldBerryCheck(
            res.updatedPokemon,
            attackerSpecies,
          );
          currentAttacker = atkBerry.pokemon;
          attackerChanged = true;
          appliedNotes.push(
            `Statico di ${defender.nickname} paralizza ${attacker.nickname}!`,
          );
          if (atkBerry.logText) appliedNotes.push(atkBerry.logText);
        }
      }
    }

    // Automatic post-move effects (for Support moves or when Damage wasn't applied first)
    if (!postMoveAppliedForRoll) {
      const post = applyPostMoveEffectsUnified(
        0,
        effectiveDamageResult?.chanceResults,
        {
          currentAttacker,
          currentDefender,
        },
      );
      if (post.updatedAttacker && post.updatedAttacker !== currentAttacker) {
        currentAttacker = post.updatedAttacker;
        attackerChanged = true;
      }
      if (post.updatedDefender && post.updatedDefender !== currentDefender) {
        currentDefender = post.updatedDefender;
        defenderChanged = true;
      }
      appliedNotes.push(...post.events);
    }

    const clearedFlinch = clearFlinchAfterAction(currentAttacker);
    if (clearedFlinch !== currentAttacker) {
      currentAttacker = clearedFlinch;
      attackerChanged = true;
    }

    if (attackerChanged) {
      mutateCombatantPokemon(attackerRefId, currentAttacker);
    }
    if (defenderChanged) {
      mutateCombatantPokemon(defenderRefId, currentDefender);
    }

    patchLiveBattle({ effectsApplied: true });
    if (appliedNotes.length > 0) {
      logCombatEvent('status', appliedNotes.join(' • '));
    }
  };


  if (uiRole === 'player' || (isLive && !isRoomMaster)) {
    const normPlayerTrainer = normalizeTrainer(trainer);
    const playerOwnTeam: Array<{ refId: string; pokemon: PokemonInstance }> =
      isLive
        ? roomCombatants
            .filter((c) => c.isLocalOwner)
            .map((c) => ({ refId: c.refId, pokemon: c.pokemon }))
        : team.map((pk) => ({ refId: pk.instanceId, pokemon: pk }));

    const playerGroups: PlayerCombatantGroup[] = isLive
      ? groupedRoomCombatants.map((g) => ({
          key: g.key,
          label: g.label,
          items: g.items.map((c) => ({ refId: c.refId, pokemon: c.pokemon })),
        }))
      : groupedLocalCombatants.map((g) => ({
          key: g.key,
          label: g.label,
          items: g.items.map((pk) => ({ refId: pk.instanceId, pokemon: pk })),
        }));

    return (
      <PlayerArenaView
        data={data}
        isLive={isLive}
        roomCode={roomCode}
        roomPlayerId={roomPlayerId}
        isRoomMaster={isRoomMaster}
        trickRoomActive={trickRoomActive}
        trainer={normPlayerTrainer}
        ownTeam={playerOwnTeam}
        attacker={attacker}
        defender={defender}
        attackerSpecies={attackerSpecies}
        defenderSpecies={defenderSpecies}
        attackerDerived={attackerDerived}
        defenderDerived={defenderDerived}
        attackerRefId={attackerRefId}
        defenderRefId={defenderRefId}
        attackerIgnoredPain={attackerIgnoredPain}
        defenderIgnoredPain={defenderIgnoredPain}
        arena={activeArena}
        battlefield={activeBattlefield}
        masterBattleOptions={masterBattleOptions}
        groups={playerGroups}
        activeWeather={activeWeather}
        sceneClock={activeSceneClock}
        inCave={inCave}
        isNight={isNight}
        inWater={inWater}
        hasCaptureEnvOverride={hasCaptureEnvOverride}
        selectedMove={selectedMove}
        activeMoveId={activeMoveId}
        accuracyResult={effectiveAccuracyResult}
        reactionResult={effectiveReactionResult}
        damageResult={effectiveDamageResult}
        damageApplied={effectiveDamageApplied}
        effectsApplied={effectiveEffectsApplied}
        attackerInit={effectiveAttackerInit}
        defenderInit={effectiveDefenderInit}
        ballId={effectiveBallId}
        throwResult={effectiveThrowRollResult}
        captureResult={effectiveCaptureResult}
        addedCaughtMsg={addedCaughtMsg}
        ballFetchMsg={ballFetchMsg}
        holdBackHalf={effectiveHoldBackHalf}
        shieldActive={effectiveShieldActive}
        extraDice={effectiveExtraDice}
        hasClashMove={Boolean(clashMove)}
        hideEnemyDetails={Boolean(isLive && roomDoc?.hideEnemyDetails)}
        useZMoveNext={useZMoveNext}
        pendingPivotSwitch={
          pendingPivotSwitch
            ? {
                fromRefId: pendingPivotSwitch.fromRefId,
                fromNickname: pendingPivotSwitch.fromNickname,
                moveNameIt: pendingPivotSwitch.moveNameIt,
                passesStatBoosts: pendingPivotSwitch.passesStatBoosts,
                savedActionNumber: pendingPivotSwitch.savedActionNumber,
                isBatonPass: pendingPivotSwitch.isBatonPass,
                batonPassSummaryNotes:
                  pendingPivotSwitch.batonPassPayload?.summaryNotesIt,
              }
            : null
        }
        pendingEmergencyPivot={pendingEmergencyPivot}
        onCompleteEmergencyPivot={handleCompleteEmergencyPivot}
        onDismissEmergencyPivot={() => setPendingEmergencyPivot(null)}
        pendingMasterRequest={pendingArenaRequest}
        masterRequestFocusToken={arenaFocusToken}
        onCompleteMasterRequest={onCompleteMasterRequest}
        onDismissMasterRequest={onDismissMasterRequest}
        onSelectMove={(id) => patchLiveBattle({ selectedMoveId: id })}
        onUseMove={() => {
          handleRollAccuracy(true);
          if (
            pendingArenaRequest?.kind === 'arena_reaction' &&
            (pendingArenaRequest.reaction === 'arena_action' ||
              pendingArenaRequest.reaction === 'reaction')
          ) {
            onCompleteMasterRequest?.(
              `Mossa usata: ${selectedMove?.nameIt ?? 'Attacco'}`,
            );
          }
        }}
        onUseMultiHit={(hits) => {
          if (
            !selectedMove ||
            !attacker ||
            !attackerSpecies ||
            !defender ||
            !defenderSpecies ||
            !defenderRefId
          ) {
            return;
          }
          const clampedHits = Math.max(1, Math.min(5, Math.floor(hits)));
          const res = resolveMultiHitAttack(
            {
              attacker,
              attackerSpecies,
              move: selectedMove,
              defender,
              actionNumber: effectiveAttackerActionNumber,
              defenseMode: activeDefenseMode,
              attackerModifiers: activeArena.attackerModifiers,
              ignoredPainSuccesses: attackerIgnoredPain,
              extraDice: effectiveExtraDice,
              weather: activeWeather,
              envChallenge: activeBattlefield.envChallenge,
            },
            {
              attacker,
              attackerSpecies,
              defender,
              defenderSpecies,
              move: selectedMove,
              defenseMode: activeDefenseMode,
              attackerModifiers: activeArena.attackerModifiers,
              defenderModifiers: activeArena.defenderModifiers,
              ignoredPainSuccesses: attackerIgnoredPain,
              holdBackHalf: effectiveHoldBackHalf,
              shieldReduction: effectiveShieldActive
                ? (selectedMove.shieldReduction ?? 3)
                : 0,
              weather: activeWeather,
              terrain: activeBattlefield.terrain,
              defenderScreens: activeBattlefield.defenderScreens,
              attackerTransform: activeBattlefield.attackerTransform,
              defenderTransform: activeBattlefield.defenderTransform,
              defenderCover: activeBattlefield.defenderCover,
              envChallenge: activeBattlefield.envChallenge,
              itemsMap: data.itemsMap,
            },
            clampedHits,
            data.typeChart,
          );
          incrementCombatantActions(attackerRefId, 'attacker', res.hitsAttempted);
          const extraNotes: string[] = [];
          if (res.totalDamage > 0) {
            const applied = applyDamageToPokemon(
              defender,
              defenderSpecies,
              res.totalDamage,
              activeDefenseMode,
              { itemsMap: data.itemsMap },
            );
            if (applied.survivalNoteIt) {
              extraNotes.push(applied.survivalNoteIt);
            }
            const berry = applyHeldBerryCheck(
              applied.updatedPokemon,
              defenderSpecies,
            );
            if (berry.logText) extraNotes.push(berry.logText);
            mutateCombatantPokemon(defenderRefId, berry.pokemon);
          }
          logCombatEvent(
            'attack',
            `Multi-Colpo ${selectedMove.nameIt} (×${res.hitsAttempted}): ${res.hitsLanded} colpi a segno, ${res.totalDamage} danni totali. ${res.perHitLogs.join(' | ')}${
              extraNotes.length > 0 ? ` • ${extraNotes.join(' • ')}` : ''
            }`,
          );
          if (
            pendingArenaRequest?.kind === 'arena_reaction' &&
            (pendingArenaRequest.reaction === 'arena_action' ||
              pendingArenaRequest.reaction === 'reaction')
          ) {
            onCompleteMasterRequest?.(
              `Multi-Colpo ${selectedMove.nameIt} ×${res.hitsAttempted} (${res.totalDamage} danni)`,
            );
          }
        }}
        onToggleZMove={(active) => setUseZMoveNext(active)}
        onActivateMega={() => {
          if (masterBattleOptions.allowFreeTransformations) {
            patchBattlefield({
              attackerTransform: {
                ...(activeBattlefield.attackerTransform ??
                  createEmptyTransformation()),
                kind: 'mega',
                roundsRemaining: undefined,
              },
            });
            logCombatEvent(
              'info',
              `${attacker?.nickname ?? 'Pokémon'}: Megaevoluzione attivata (Trasformazioni libere). +2 For/Spe, +1 Dif/Dif.Sp.`,
            );
            return;
          }
          const res = activateMegaEvolution(
            normPlayerTrainer,
            activeBattlefield.attackerTransform,
          );
          if (res.ok) {
            updateTrainer({ megaCharges: res.updatedTrainer.megaCharges });
            patchBattlefield({ attackerTransform: res.transform });
          }
          logCombatEvent('info', res.messageIt);
        }}
        onMaintainMega={() => {
          if (masterBattleOptions.allowFreeTransformations) {
            logCombatEvent(
              'info',
              `${attacker?.nickname ?? 'Pokémon'} mantiene la Megaevoluzione (Trasformazioni libere).`,
            );
            return;
          }
          const res = maintainMegaEvolution(
            normPlayerTrainer,
            activeBattlefield.attackerTransform,
          );
          updateTrainer({ megaCharges: res.updatedTrainer.megaCharges });
          patchBattlefield({ attackerTransform: res.transform });
          logCombatEvent('info', res.messageIt);
        }}
        onEndTransform={() => {
          const prevTransform = activeBattlefield.attackerTransform;
          if (
            attacker &&
            attackerRefId &&
            attackerDerived &&
            (prevTransform?.kind === 'dynamax' || prevTransform?.kind === 'gigamax')
          ) {
            const clampedHp = Math.min(attacker.currentHp, attackerDerived.maxHp);
            if (clampedHp !== attacker.currentHp) {
              mutateCombatantPokemon(attackerRefId, (p) => ({
                ...p,
                currentHp: clampedHp,
              }));
            }
          }
          patchBattlefield({ attackerTransform: createEmptyTransformation() });
          logCombatEvent(
            'info',
            `${attacker?.nickname ?? 'Pokémon'} termina la trasformazione.`,
          );
        }}
        onActivateDynamax={(isGigamax) => {
          if (!attacker || !attackerSpecies || !attackerRefId) return;
          const res = activateDynamax(
            attacker,
            attackerSpecies,
            activeDefenseMode,
            isGigamax,
            activeBattlefield.attackerTransform,
          );
          mutateCombatantPokemon(attackerRefId, res.updatedPokemon);
          patchBattlefield({ attackerTransform: res.transform });
          logCombatEvent('info', res.messageIt);
        }}
        onActivateTera={(teraType) => {
          const res = activateTerastallize(
            teraType,
            activeBattlefield.attackerTransform,
          );
          patchBattlefield({ attackerTransform: res.transform });
          logCombatEvent('info', res.messageIt);
        }}
        onMorphosynchroCure={() => {
          if (!attacker || !attackerRefId) return;
          const res = rollMorphosynchroStatusCure(attacker);
          if (res.cured) {
            mutateCombatantPokemon(attackerRefId, res.updatedPokemon);
          }
          logCombatEvent('status', res.summaryText);
        }}
        onUseBagItem={(item, targetRefId) => {
          const entry = playerOwnTeam.find((it) => it.refId === targetRefId);
          if (!entry) return null;
          const targetSp = data.speciesMap[entry.pokemon.speciesId];
          if (!targetSp) return null;
          if (isLive && roomPlayerId) {
            void applyRoomBagItem({
              actorPlayerId: roomPlayerId,
              targetRefId,
              item,
              targetSpecies: targetSp,
              defenseMode: activeDefenseMode,
              inBattle: true,
              consumeFromBag: true,
            }).then((txRes) => {
              if (!txRes.ok) {
                logCombatEvent('info', txRes.messageIt);
                return;
              }
              if (isTrackerAutoCounting) {
                const actRef = activeTurnTracker.activeTurnRefId ?? targetRefId;
                const actSide =
                  actRef === attackerRefId
                    ? 'attacker'
                    : actRef === defenderRefId
                      ? 'defender'
                      : null;
                incrementCombatantActions(actRef, actSide, 1);
              }
            });
            return `Uso ${item.nameIt} su ${entry.pokemon.nickname} in corso...`;
          }
          const res = applyItemToPokemon(
            normPlayerTrainer,
            entry.pokemon,
            targetSp,
            item,
            activeDefenseMode,
            { inBattle: true, consumeFromBag: true },
          );
          if (res.ok) {
            updateTrainer({ inventory: res.updatedTrainer.inventory });
            mutateCombatantPokemon(targetRefId, res.updatedPokemon);
            if (isTrackerAutoCounting) {
              const actRef = activeTurnTracker.activeTurnRefId ?? targetRefId;
              const actSide =
                actRef === attackerRefId
                  ? 'attacker'
                  : actRef === defenderRefId
                    ? 'defender'
                    : null;
              incrementCombatantActions(actRef, actSide, 1);
            }
          }
          logCombatEvent('info', res.messageIt);
          return res.messageIt;
        }}
        onReaction={(kind) => {
          const reaction = handleReaction(kind);
          if (pendingArenaRequest?.kind === 'arena_reaction') {
            onCompleteMasterRequest?.(
              reaction
                ? `${defender?.nickname ?? 'Difensore'}: ${reaction.summaryText}`
                : kind === 'evasion'
                  ? 'Schivata eseguita'
                  : 'Contrasto eseguito',
            );
          }
        }}
        onUseReactionMove={(side, rm) => {
          if (side === 'defender') {
            const text = handleUseDefenderReactionMove(rm);
            if (text && pendingArenaRequest?.kind === 'arena_reaction') {
              onCompleteMasterRequest?.(text);
            }
            return;
          }
          if (!attacker) return;
          if (rm.isShield) {
            patchLiveBattle({ shieldActive: true });
          }
          const defEffectiveTypes: PokemonType[] =
            activeBattlefield.defenderTransform?.kind === 'terastallize' &&
            activeBattlefield.defenderTransform.teraType
              ? [activeBattlefield.defenderTransform.teraType]
              : defender?.transformedState?.copiedTypes?.length
                ? defender.transformedState.copiedTypes
                : (defenderSpecies?.types ?? []);
          const prCheck = canUseMoveAsPriorityReaction(
            { ...attacker, maxHp: attackerDerived?.maxHp },
            rm,
            defEffectiveTypes,
          );
          const reactionLabel = rm.reaction
            ? `Reazione ${rm.reaction}`
            : rm.lateReaction
              ? `Reazione Tardiva ${rm.lateReaction}`
              : prCheck.abilityId === 'burla'
                ? 'Reazione 1 [Burla]'
                : prCheck.abilityId === 'aliraffica'
                  ? 'Reazione 1 [Aliraffica]'
                  : 'Reazione';
          const immuneNote = prCheck.targetImmune
            ? ' — ⚠️ Bersaglio Buio immune'
            : '';
          const text = `${attacker.nickname} usa Reazione ${rm.nameIt} (${reactionLabel})${
            rm.isShield ? ` — Scudo −${rm.shieldReduction ?? 3} danni attivo!` : ''
          }${immuneNote}.`;
          logCombatEvent('reaction', text);
          incrementCombatantActions(attackerRefId, 'attacker', 1);
          if (pendingArenaRequest?.kind === 'arena_reaction') {
            onCompleteMasterRequest?.(text);
          }
        }}
        onCompletePivotSwitch={(nextRefId) => {
          if (!pendingPivotSwitch) return;
          handleSwitchCombatant('attacker', nextRefId, {
            isPivot: true,
            passesStatBoosts: pendingPivotSwitch.passesStatBoosts,
            savedActionNumber: pendingPivotSwitch.savedActionNumber,
            savedModifiers: pendingPivotSwitch.savedModifiers,
            savedInit: pendingPivotSwitch.savedInit,
            pivotMoveNameIt: pendingPivotSwitch.moveNameIt,
            isBatonPass: pendingPivotSwitch.isBatonPass,
            batonPassPayload: pendingPivotSwitch.batonPassPayload,
            outgoingPokemonId: pendingPivotSwitch.outgoingPokemonId,
          });
        }}
        onSkipPivotSwitch={() => setPendingPivotSwitch(null)}
        onApplyDamage={handleApplyDamage}
        onApplyEffects={() => void handleApplyMoveEffects()}
        onEndRound={handleEndRound}
        onSpendWill={() => {
          handleSpendWillForPain();
          if (pendingArenaRequest?.kind === 'arena_reaction') {
            onCompleteMasterRequest?.(
              `Resisti al Dolore (1 PV)${attacker ? ` — ${attacker.nickname}` : ''}`,
            );
          }
        }}
        onRollInitiative={(side) => {
          const pk = side === 'attacker' ? attacker : defender;
          const dv = side === 'attacker' ? attackerDerived : defenderDerived;
          if (!pk || !dv) return;
          const res = rollInitiative(dv.baseInitiative);
          patchLiveBattle(
            side === 'attacker' ? { attackerInit: res } : { defenderInit: res },
          );
          logCombatEvent(
            'info',
            `Iniziativa ${pk.nickname}: ${res.base} + d6(${res.die}) = ${res.total}`,
          );
          if (
            pendingArenaRequest?.kind === 'arena_reaction' &&
            pendingArenaRequest.reaction === 'arena_action'
          ) {
            onCompleteMasterRequest?.(
              `Iniziativa ${pk.nickname}: ${res.total}`,
            );
          }
        }}
        onSelectCombatant={(side, id) => {
          handleSwitchCombatant(side, id);
          if (pendingArenaRequest?.kind === 'switch_pokemon') {
            const chosen = playerGroups
              .flatMap((g) => g.items)
              .find((it) => it.refId === id)?.pokemon;
            const verb =
              pendingArenaRequest.action === 'deploy'
                ? 'Schierato'
                : 'Cambio Pokémon →';
            onCompleteMasterRequest?.(
              `${verb} ${chosen?.nickname ?? 'Pokémon'}`,
            );
          }
        }}
        onSwap={() => {
          setHitResolved(false);
          setWillSpentForRoll(false);
          setOverrideOutOfRange(false);
          if (isLive) void swapRoomCombatants();
          else swapArenaCombatants();
          if (pendingArenaRequest?.kind === 'switch_pokemon') {
            onCompleteMasterRequest?.('Scambio Attaccante ↔ Difensore');
          }
        }}
        onSelectBall={(b) => patchLiveBattle({ ballId: b })}
        onSetCaptureFlag={(flag, value) => {
          if (flag === 'inCave') setInCaveOverride(value);
          else if (flag === 'isNight') setIsNightOverride(value);
          else setInWaterOverride(value);
        }}
        onResetCaptureFlags={() => {
          setInCaveOverride(null);
          setIsNightOverride(null);
          setInWaterOverride(null);
        }}
        onRollThrow={handleRollTrainerThrow}
        onAttemptCapture={handleAttemptCapture}
        onAddCaught={() => void handleAddCaughtToTeam()}
        onPatchBattle={patchLiveBattle}
        onWeather={applyWeatherChangeUnified}
        onActionNumber={(side, n) => {
          if (isLive) void setRoomActionNumber(side, n);
          else setArenaActionNumber(side, n);
        }}
        onModifier={(side, key, val) => {
          if (isLive) void setRoomModifier(side, key, val);
          else setArenaModifier(side, key, val);
        }}
        onResetModifiers={(side) => {
          if (isLive) void resetRoomModifiers(side);
          else resetArenaModifiers(side);
        }}
        onClearLog={() => {
          if (isLive) void clearRoomLog();
          else clearCombatLog();
        }}
        onStartBattleTurnTracker={handleStartBattleRollInitiatives}
        onCompleteTurn={handleCompleteTurn}
        onConsumeBlockingStatusAndAdvance={
          handleConsumeBlockingStatusAndAdvance
        }
        onResolvePendingReactionTakeHit={() =>
          resolveActivePendingReaction({
            status: 'resolved',
            choice: 'take_hit',
            summary: 'Incassa il colpo',
          })
        }
        hitChecklist={hitChecklist}
        onChangeHitChecklist={(patch) =>
          setHitChecklist((prev) => ({ ...prev, ...patch }))
        }
        hitResolved={hitResolved}
        onUnlockHitResolved={() => setHitResolved(false)}
        onResolveHitOneTap={() => {
          void handleResolveHitOneTap();
        }}
        onReleaseTwoTurnMove={() => {
          if (!attacker) return;
          const pendingTwoTurn = attacker.chargingMove ?? attacker.outOfRange;
          if (!pendingTwoTurn) return;
          const chargedMove =
            data.movesMap[pendingTwoTurn.moveId] ?? selectedMove;
          const clearedAttacker: PokemonInstance = {
            ...attacker,
            chargingMove: null,
            outOfRange: null,
          };
          if (attackerRefId) {
            mutateCombatantPokemon(attackerRefId, clearedAttacker);
          }
          patchLiveBattle({
            selectedMoveId: pendingTwoTurn.moveId,
          });
          if (chargedMove) {
            handleRollAccuracy(true, {
              forceReleaseTwoTurn: true,
              moveOverride: chargedMove,
              attackerOverride: clearedAttacker,
            });
          }
        }}
        onCancelTwoTurnMove={() => {
          if (!attacker) return;
          const pendingTwoTurn = attacker.chargingMove ?? attacker.outOfRange;
          if (!pendingTwoTurn) return;
          if (attackerRefId) {
            mutateCombatantPokemon(attackerRefId, (p) => ({
              ...p,
              chargingMove: null,
              outOfRange: null,
            }));
          }
          logCombatEvent(
            'info',
            `${attacker.nickname} annulla la carica di ${pendingTwoTurn.moveNameIt}.`,
          );
        }}
        isNpcBattle={Boolean(activeNpcTrainer)}
        lastWildEscapeResult={lastWildEscapeResult}
        onAttemptWildEscape={() => handleAttemptWildEscape(false)}
        onCleanArenaAfterEscape={() => {
          void handleCompleteBattleWithRewards({
            grantRewards: false,
            cleanArena: true,
            logMessage:
              '🏃 Fuga riuscita: Arena pulita e Turn Tracker chiuso.',
          });
        }}
        disobedienceInfo={combatDisobedienceInfo}
        onRollDisobedienceCheck={handleRollCombatDisobedience}
        pendingEntryAbilities={
          isLive
            ? pendingEntryAbilities.filter((prompt) =>
                playerOwnTeam.some(
                  (it) =>
                    it.refId === prompt.combatantRefId ||
                    it.pokemon.instanceId === prompt.pokemonId,
                ),
              )
            : pendingEntryAbilities
        }
        onApplyEntryAbility={(promptId) => {
          void handleApplyPendingEntryAbility(promptId);
        }}
        onDismissEntryAbility={handleDismissPendingEntryAbility}
        victoryBanner={
          victoryCandidate && dismissedVictoryKey !== victoryCandidate.key
            ? victoryCandidate
            : null
        }
        onClaimVictoryRewards={() => {
          if (!victoryCandidate || isLive) return;
          const { summary, reasonLabel, key } = victoryCandidate;
          void handleCompleteBattleWithRewards(
            {
              grantRewards: true,
              moneyDelta: summary.suggestedMoney,
              trainingPointsDelta: summary.suggestedTrainingPoints,
              grantVictory: summary.grantVictory,
              participantPokemonIds: summary.participantPokemonIds,
              cleanArena: true,
              logMessage: `🏆 Vittoria! ${reasonLabel} (+₽${summary.suggestedMoney}, +${summary.suggestedTrainingPoints} PA).`,
            },
            key,
          );
        }}
        onDismissVictoryBanner={() => {
          if (victoryCandidate) {
            setDismissedVictoryKey(victoryCandidate.key);
          }
        }}
        battleSides={battleSides}
        combatantSlots={[
          ...battleSides.allySideIds.map((refId) => {
            const pokemon = combatantsById[refId];
            if (!pokemon) return null;
            const species = data.speciesMap[pokemon.speciesId];
            const maxHp = species
              ? calculateDerivedStats(
                  pokemon,
                  species,
                  activeDefenseMode,
                ).maxHp
              : Math.max(1, pokemon.currentHp);
            return {
              refId,
              pokemon,
              species,
              ownerId: combatantOwnerById[refId],
              displayName: pokemon.nickname,
              side: 'ally' as const,
              maxHp,
            };
          }),
          ...battleSides.foeSideIds.map((refId) => {
            const pokemon = combatantsById[refId];
            if (!pokemon) return null;
            const species = data.speciesMap[pokemon.speciesId];
            const maxHp = species
              ? calculateDerivedStats(
                  pokemon,
                  species,
                  activeDefenseMode,
                ).maxHp
              : Math.max(1, pokemon.currentHp);
            return {
              refId,
              pokemon,
              species,
              ownerId: combatantOwnerById[refId],
              displayName: pokemon.nickname,
              side: 'foe' as const,
              maxHp,
            };
          }),
        ].filter((s): s is NonNullable<typeof s> => s !== null)}
        activeRedirections={activeRedirections}
        moveTargetResolution={resolvedMoveTargets}
        manualTargetIds={manualTargetIds}
        selectedTargetIds={
          manualTargetIds ??
          resolvedMoveTargets?.targetRefIds ??
          (defenderRefId ? [defenderRefId] : [])
        }
        pendingReactions={activePendingReactions}
        lastMultiTargetSummary={lastMultiHitSummary}
        multiKoQueue={multiKoQueue}
        onToggleTargetRef={handleToggleManualTarget}
        onSelectAttackerRef={(refId) => handleSwitchCombatant('attacker', refId)}
        onResolvePendingReactionById={handlePlayerResolvePendingReactionById}
        onDeployMultiKoReplacements={(confirmed) => {
          void handleDeployConfirmedMultiKoReplacements(confirmed);
        }}
      />
    );
  }

  const isMasterViewAdmin = isLive ? isRoomMaster : true;

  const isMasterPromptDefenderNpcOrWild = (
    prompt: PendingReactionPrompt,
  ): boolean =>
    isMasterPromptDefenderNpcOrWildPure({
      prompt,
      resolveCombatantByRef,
      activeNpcRoster,
      activeNpcTrainerId: activeArena.activeNpcTrainerId,
    });

  const resolveMasterOwnerLabel = (
    ownerId?: string,
    refId?: string,
  ): string | null =>
    resolveMasterOwnerLabelPure({
      ownerId,
      refId,
      isLive,
      trainerName: trainer.name,
      roomPlayers: roomDoc?.players,
      roomCombatants,
      activeNpcRoster,
      activeNpcTrainerId: activeArena.activeNpcTrainerId,
      resolveCombatantByRef,
    });

  const activeTurnMonForBanner =
    activeTurnEntry && activeTurnEntry.entityKind !== 'trainer'
      ? resolveCombatantByRef(activeTurnEntry.refId)
      : null;
  const masterBlockingStatusLabel =
    activeTurnTracker.active &&
    activeTurnEntry &&
    activeTurnEntry.entityKind !== 'trainer'
      ? [
          activeTurnMonForBanner?.flinched ? 'Tentennato' : null,
          (activeTurnEntry.refId === attackerRefId &&
            Boolean(activeBattlefield.attackerMustRecharge)) ||
          (activeTurnEntry.refId === defenderRefId &&
            Boolean(activeBattlefield.defenderMustRecharge))
            ? 'In Ricarica'
            : null,
        ]
          .filter(Boolean)
          .join(' e ') || null
      : null;

  const masterTurnBanner = resolveArenaTurnBannerState({
    combatantCount: isLive ? roomCombatants.length : allLocalCombatants.length,
    turnTracker: activeTurnTracker,
    isLive,
    isMaster: isMasterViewAdmin,
    localPlayerId: roomPlayerId,
    pendingReaction: activeArena.pendingReaction,
    pendingReactions: activePendingReactions,
    resolveOwnerName: resolveMasterOwnerLabel,
    isDefenderNpcOrWild: isMasterPromptDefenderNpcOrWild,
    accuracyHit:
      Boolean(effectiveAccuracyResult?.hit) &&
      !effectiveReactionResult?.succeeded,
    hitResolved,
    attackerRefId,
    attackerOwnerId: attackerRefId
      ? (combatantOwnerById[attackerRefId] ?? null)
      : null,
    blockingStatusLabel: masterBlockingStatusLabel,
    shouldEndRound: Boolean(nextTurnPreview?.shouldEndRound),
    currentAttackerRefId: attackerRefId,
  });

  const masterBannerTone = MASTER_BANNER_TONE_STYLES[masterTurnBanner.tone];


  const masterUiCtx: MasterUiCtx = {
    data,
    trainer,
    swapArenaCombatants,
    setArenaActionNumber,
    setArenaModifier,
    applyArenaMoveStatChange,
    resetArenaModifiers,
    clearCombatLog,
    updateTrainer,
    addCaughtOrObtainedPokemon,
    removeWildPokemon,
    roomPlayerId,
    swapRoomCombatants,
    setRoomActionNumber,
    setRoomModifier,
    applyRoomMoveStatChange,
    resetRoomModifiers,
    clearRoomLog,
    addRoomCaughtPokemon,
    removeRoomWild,
    isLive,
    activeDefenseMode,
    activeWeather,
    activeSceneClock,
    activeArena,
    masterBattleOptions,
    activeBattlefield,
    patchBattlefield,
    patchMasterOptionsUnified,
    masterArenaTab,
    setMasterArenaTab,
    activeNpcRoster,
    roomCombatants,
    groupedRoomCombatants,
    allLocalCombatants,
    groupedLocalCombatants,
    attackerCombatant,
    defenderCombatant,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    activeTurnTracker,
    isTrackerAutoCounting,
    sortedTurnEntries,
    activeTurnEntry,
    attackerTurnEntry,
    pendingEntryAbilities,
    victoryFormOverrides,
    setVictoryFormOverrides,
    setLastCapturedWildInfo,
    activeNpcTrainer,
    koNpcPrompt,
    roomPlayersList,
    defaultVictoryPlayerIds,
    victoryCandidate,
    dismissedVictoryKey,
    setDismissedVictoryKey,
    combatDisobedienceInfo,
    effectiveAttackerActionNumber,
    effectiveDefenderActionNumber,
    canAdvanceCurrentTurn,
    showCombatLogDrawer,
    setShowCombatLogDrawer,
    effectiveHoldBackHalf,
    effectiveShieldActive,
    effectiveExtraDice,
    effectiveAttackerInit,
    effectiveDefenderInit,
    effectiveAccuracyResult,
    effectiveReactionResult,
    effectiveDamageResult,
    effectiveDamageApplied,
    effectiveEffectsApplied,
    effectiveBallId,
    effectiveThrowRollResult,
    effectiveCaptureResult,
    attackerIgnoredPain,
    activeMoveId,
    activeClashMoveId,
    setClashMoveId,
    selectedMove,
    hitChecklist,
    setHitChecklist,
    hitResolved,
    setHitResolved,
    showHitExceptions,
    setShowHitExceptions,
    setWillSpentForRoll,
    skipTwoTurnCharge,
    setSkipTwoTurnCharge,
    overrideOutOfRange,
    setOverrideOutOfRange,
    terrainRoundsLeft,
    setTerrainRoundsLeft,
    screenRoundsLeft,
    setScreenRoundsLeft,
    pendingPivotSwitch,
    setPendingPivotSwitch,
    pendingEmergencyPivot,
    setPendingEmergencyPivot,
    teraSelect,
    setTeraSelect,
    useZMoveNext,
    setUseZMoveNext,
    inflictTargetSide,
    setInflictTargetSide,
    manualTargetIds,
    setManualTargetIds,
    addAllyRefId,
    setAddAllyRefId,
    addFoeRefId,
    setAddFoeRefId,
    setMultiKoSelections,
    lastMultiHitSummary,
    setLastMultiHitSummary,
    resolveHitBusy,
    victoryBusy,
    recruitBusy,
    setRecruitBusy,
    recruitInFlightRef,
    entryAbilityBusyId,
    multiKoBusy,
    clashDamageApplied,
    combatantsById,
    battleSides,
    scheduleBannerScroll,
    activeRedirections,
    resolvedMoveTargets,
    activePendingReactions,
    allyBenchCandidates,
    foeBenchCandidates,
    multiKoQueue,
    effectiveMultiKoSelections,
    resolveAbilityNameIt,
    attackerDerived,
    defenderDerived,
    moveEffectivenessPreview,
    selectedMoveFormulaPills,
    accuracyPreview,
    damagePreview,
    attackerHeldWarnings,
    emergencyPivotCandidates,
    mutateCombatantPokemon,
    logCombatEvent,
    patchLiveBattle,
    applyHeldBerryCheck,
    resolveTrainerEntryHp,
    resolveCombatantByRef,
    clearActivePendingReaction,
    resolveActivePendingReaction,
    handleStartBattleRollInitiatives,
    handleApplyPendingEntryAbility,
    handleDismissPendingEntryAbility,
    handleDeployNpcReplacement,
    handleCompleteBattleWithRewards,
    handleChangeBattleFormat,
    handleAddSlotToSide,
    handleRemoveSlotFromSide,
    handleSelectSlotAsAttacker,
    handleToggleManualTarget,
    handleQuickResolveParallelReaction,
    handleClearParallelReactions,
    handleDeployAllMultiKoReplacements,
    handleSwitchCombatant,
    handleCompleteEmergencyPivot,
    handleResetEncounterUnified,
    handleSpendWillForPain,
    handleRollAccuracy,
    handleRollDamageOnly,
    handleReaction,
    handleUseDefenderReactionMove,
    handleApplyClashDamage,
    handleResolveHitOneTap,
    handleApplyDamage,
    handleApplyMoveEffects,
    addCombatantRefId,
    setAddCombatantRefId,
    switchLimitWarning,
    setSwitchLimitWarning,
    hpByRefId,
    nextTurnPreview,
    handleToggleTrickRoom,
    handleToggleFreeplayPause,
    handleAddCombatantToTracker,
    handleRemoveCombatantFromTracker,
    handleAdjustTrackerActions,
    handleDelayActiveTurn,
    handleJumpToTurn,
    incrementCombatantActions,
    handleEndRound,
    handleCompleteTurn,
    handleConsumeBlockingStatusAndAdvance,
    isNight,
    inCave,
    inWater,
    hasCaptureEnvOverride,
    setIsNightOverride,
    setInCaveOverride,
    setInWaterOverride,
    consumeBallFromBag,
    setConsumeBallFromBag,
    addedCaughtMsg,
    setAddedCaughtMsg,
    addCaughtBusy,
    ballFetchMsg,
    captureParams,
    escapeMasterOverride,
    setEscapeMasterOverride,
    lastWildEscapeResult,
    handleRollTrainerThrow,
    handleAttemptCapture,
    handleAddCaughtToTeam,
    handleAttemptWildEscape,
    handleRollCombatDisobedience,
    masterTurnBanner,
    masterBannerTone,
    isMasterViewAdmin,
    isMasterPromptDefenderNpcOrWild,
    resolveMasterOwnerLabel,
    trickRoomActive,
    effectiveSceneIgnoredPain,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--pr-text)]">
            Arena — Combattimento &amp; Cattura
          </h1>
          <p className="text-sm text-[var(--pr-text-muted)]">
            Calcolo automatico di Precisione, Schivata/Contrasto, Danni con
            STAB ed Efficacia Tipo, e Tiro Cattura secondo Pokérole 3.0.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs">
            <label htmlFor="arena-weather" className="text-[var(--pr-text-muted)]">
              Meteo:
            </label>
            <select
              id="arena-weather"
              value={activeWeather}
              onChange={(e) => {
                const w = e.target.value as WeatherId;
                applyWeatherChangeUnified(w);
              }}
              className="bg-transparent font-medium text-[var(--pr-text)] focus:outline-none"
            >
              <option value="none" className="bg-[var(--pr-surface)]">Normale</option>
              <option value="sunny" className="bg-[var(--pr-surface)]">Sole</option>
              <option value="rain" className="bg-[var(--pr-surface)]">Pioggia</option>
              <option value="sandstorm" className="bg-[var(--pr-surface)]">Terrempesta</option>
              <option value="hail" className="bg-[var(--pr-surface)]">Grandine / Neve</option>
            </select>
            {activeWeather !== 'none' && weatherRoundsLeft > 0 && (
              <span className="font-mono-num rounded bg-[var(--pr-accent-sky)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky)]">
                {weatherRoundsLeft}R
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setHitResolved(false);
              setWillSpentForRoll(false);
              setOverrideOutOfRange(false);
              if (isLive) void swapRoomCombatants();
              else swapArenaCombatants();
            }}
            className="pr-btn-secondary px-3 py-1.5 text-xs"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Inverti Ruoli</span>
          </button>

          <span className="font-mono-num rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-gold)]">
            Round {activeArena.round}
          </span>

          <button
            type="button"
            onClick={handleEndRound}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-accent)] hover:bg-[var(--pr-accent-gold)]/90"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Fine Round</span>
          </button>

          <button
            type="button"
            onClick={handleResetEncounterUnified}
            className="pr-btn-secondary px-2.5 py-1.5 text-xs text-[var(--pr-text-muted)]"
          >
            Reset
          </button>
        </div>
      </div>


      <ArenaMasterBanners ctx={masterUiCtx} />

      <ArenaTurnTrackerBar ctx={masterUiCtx} />

      <ArenaReactionsAndPivot ctx={masterUiCtx} />

      <ArenaBattleHud ctx={masterUiCtx} />

      {/* PLANCIA AZIONI MASTER — 4 TAB ORIZZONTALI */}
      <nav
        role="tablist"
        aria-label="Console di battaglia Master"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-1.5 sm:grid-cols-4"
      >
        {(
          [
            { id: 'fight', label: '⚔️ Lotta' },
            { id: 'switch', label: '🔄 Cambio & Schieramento' },
            { id: 'actions', label: '🛡️ Azioni, Reazioni & Cattura' },
            { id: 'controls', label: '⚙️ Controlli Master & Campo' },
          ] as Array<{ id: MasterArenaTabId; label: string }>
        ).map((tab) => {
          const active = masterArenaTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMasterArenaTab(tab.id)}
              className={`font-display rounded-xl px-3 py-2 text-xs font-bold transition-all ${
                active
                  ? 'bg-[var(--pr-accent-crimson)] text-white shadow-sm'
                  : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {isLive && roomDoc && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            roomIsOnline && roomStatus === 'connected'
              ? 'border-[var(--pr-accent-emerald)]/35 bg-[var(--pr-accent-emerald)]/10 text-[var(--pr-accent-emerald)]'
              : 'border-[var(--pr-accent-gold)]/40 bg-[var(--pr-accent-gold)]/10 text-[var(--pr-accent-gold)]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {roomIsOnline && roomStatus === 'connected' ? (
              <Radio
                className="h-4 w-4 text-[var(--pr-accent-emerald)] animate-pulse"
                aria-hidden="true"
              />
            ) : (
              <WifiOff className="h-4 w-4 text-[var(--pr-accent-gold)]" aria-hidden="true" />
            )}
            <span className="font-semibold">
              Arena Live Condivisa — Stanza{' '}
              <code className="font-mono-num font-bold">{roomCode}</code>
            </span>
            <span className="inline-flex items-center gap-1 rounded bg-[var(--pr-surface-inset)]/70 px-2 py-0.5 text-[11px]">
              <Users className="h-3 w-3" aria-hidden="true" />
              <span>{Object.keys(roomDoc.players ?? {}).length} giocatori</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] opacity-90">
            {roomErrorMessage && (
              <span className="text-[var(--pr-accent-crimson)] font-semibold">
                {roomErrorMessage}
              </span>
            )}
            {liveBattle?.lastActorName && (
              <span>Ultima azione: {liveBattle.lastActorName}</span>
            )}
          </div>
        </div>
      )}

      {masterArenaTab === 'fight' && <MasterFightTab ctx={masterUiCtx} />}
      {masterArenaTab === 'switch' && <MasterSwitchTab ctx={masterUiCtx} />}
      {masterArenaTab === 'actions' && <MasterActionsTab ctx={masterUiCtx} />}
      {masterArenaTab === 'controls' && <MasterControlsTab ctx={masterUiCtx} />}
    </div>
  );
}
