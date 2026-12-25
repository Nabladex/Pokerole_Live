import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  calculateAccuracyPool,
  calculateDamagePool,
  calculateDerivedStats,
  canUserAdvanceTurn,
  canUserRespondToPendingReaction,
  createDefaultTurnTracker,
  createEmptyBattlefield,
  findNpcTrainerForPokemon,
  getCombatDisobedienceInfo,
  getDefenderEffectiveAbilityForAttack,
  getDefenderShieldReduction,
  getEffectiveAbilityId,
  getEffectiveMoveFlags,
  getMoveEffectivenessPreview,
  getNextActionNumberForEntry,
  normalizeSceneClock,
  normalizeTrainer,
  shouldRestoreIceFace,
  sortTurnEntries,
  type BatonPassPayload,
  type AccuracyRollResult,
  type CaptureAttemptResult,
  type DamageRollResult,
  type InitiativeRollResult,
  type ReactionResult,
} from '../../engine';
import {
  getHeldItemWarnings,
  tryTriggerHeldBerry,
} from '../../engine/heldItems';
import {
  buildMultiKoReplacementQueue,
  pruneExpiredRedirections,
  resolveBattleSides,
  resolveMoveTargetsForBattle,
} from '../../engine/multiBattle';
import {
  buildRoomCombatants,
  formatPendingReactionResolutionLog,
  makeCombatantRef,
  normalizeMasterBattleOptions,
  resolvePendingReactionPrompt,
  resolveRoomCombatant,
  type CombatHitResolutionPayload,
  type EndRoundCommitPayload,
  type RoomCombatant,
  type RoomLiveBattleState,
  type RoomThrowRollResult,
} from '../../services/roomHelpers';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import {
  DEFAULT_ONE_TAP_HIT_CHECKLIST,
  type BattlefieldState,
  type CombatLogEntry,
  type CombatantTurnEntry,
  type MasterBattleOptions,
  type MoveData,
  type NpcTrainer,
  type OneTapHitChecklist,
  type PendingReactionChoice,
  type PendingReactionPrompt,
  type PokeBallId,
  type PokemonInstance,
  type PokemonType,
  type ScreenId,
  type StatModifiers,
  type StatusAilmentId,
  type Trainer,
  type TurnTrackerState,
  type WeatherId,
} from '../../types';
import {
  buildAccuracyInput,
  createCombatLogEntry,
  resolveAbilityNameIt as resolveAbilityNameItPure,
  resolveCombatantByRefPure,
  resolveTrainerEntryHpPure,
  sanitizeTwoTurnState,
} from './helpers';
import {
  computeAllyBenchCandidates,
  computeFoeBenchCandidates,
  computeKoNpcPrompt,
  computeSelectedMoveFormulaPills,
  computeVictoryCandidate,
  groupLocalCombatants,
  groupRoomCombatants,
} from './combatHelpers';
import type {
  LastCapturedWildInfo,
  MasterArenaTabId,
  VictoryFormOverrides,
} from './types';
import type { GameData } from '../../hooks/useGameData';

export function useArenaDerivedState(data: GameData) {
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
  const switchArenaActiveSlots = useGameStore((s) => s.switchArenaActiveSlots);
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
  const startArenaBattle = useGameStore((s) => s.startArenaBattle);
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
  const commitLocalEndRound = useGameStore((s) => s.commitLocalEndRound);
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
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomDefenseMode = useRoomStore((s) => s.roomDoc?.defenseMode);
  const roomWeather = useRoomStore((s) => s.roomDoc?.weather);
  const roomSceneClock = useRoomStore((s) => s.roomDoc?.sceneClock);
  const roomArena = useRoomStore((s) => s.roomDoc?.arena);
  const roomLiveBattle = useRoomStore((s) => s.roomDoc?.liveBattle);
  const roomNpcRoster = useRoomStore((s) => s.roomDoc?.npcRoster);
  const roomWildRoster = useRoomStore((s) => s.roomDoc?.wildRoster);
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  const roomHideEnemyDetails = useRoomStore((s) => s.roomDoc?.hideEnemyDetails);
  const roomRole = useRoomStore((s) => s.role);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const roomIsOnline = useRoomStore((s) => s.isOnline);
  const roomErrorMessage = useRoomStore((s) => s.errorMessage);
  const updateRoomPokemon = useRoomStore((s) => s.updateRoomPokemon);
  const setRoomAttacker = useRoomStore((s) => s.setRoomAttacker);
  const setRoomDefender = useRoomStore((s) => s.setRoomDefender);
  const switchRoomArenaSlots = useRoomStore((s) => s.switchRoomArenaSlots);
  const swapRoomCombatants = useRoomStore((s) => s.swapRoomCombatants);
  const setRoomActionNumber = useRoomStore((s) => s.setRoomActionNumber);
  const setRoomModifier = useRoomStore((s) => s.setRoomModifier);
  const setRoomModifiersBatch = useRoomStore((s) => s.setRoomModifiersBatch);
  const applyRoomMoveStatChange = useRoomStore(
    (s) => s.applyRoomMoveStatChange,
  );
  const resetRoomModifiers = useRoomStore((s) => s.resetRoomModifiers);
  const advanceRoomRound = useRoomStore((s) => s.advanceRoomRound);
  const startRoomArenaBattle = useRoomStore((s) => s.startRoomArenaBattle);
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
  const commitRoomEndRound = useRoomStore((s) => s.commitRoomEndRound);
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
      hasRoomDoc &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isRoomMaster = roomRole === 'master';

  const activeDefenseMode =
    isLive && roomDefenseMode ? roomDefenseMode : defenseMode;
  const activeWeather = isLive && roomWeather ? roomWeather : weather;
  const activeSceneClock = useMemo(
    () =>
      isLive
        ? normalizeSceneClock(roomSceneClock)
        : normalizeSceneClock(localSceneClock),
    [isLive, roomSceneClock, localSceneClock],
  );
  const activeArena = isLive && roomArena ? roomArena : arena;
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
  const liveBattle = isLive ? (roomLiveBattle ?? null) : null;
  const [masterArenaTab, setMasterArenaTab] =
    useState<MasterArenaTabId>('fight');
  const [showCombatLogDrawer, setShowCombatLogDrawer] = useState(false);

  // Blocco 2.2-D / 3.1-E: NPC Roster disponibile per grouping, badge proprietario e controllo Master
  const activeNpcRoster = useMemo(
    () => (isLive ? (roomNpcRoster ?? []) : npcRoster),
    [isLive, roomNpcRoster, npcRoster],
  );

  const roomCombatants = useMemo(() => {
    if (!isLive) return [];
    const base = buildRoomCombatants(
      { players: roomPlayers ?? {}, wildRoster: roomWildRoster ?? [] },
      roomPlayerId,
    );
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
    roomPlayers,
    roomWildRoster,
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
  const trickRoomActive = Boolean(activeBattlefield.trickRoomActive);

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
      isLive && roomPlayers
        ? Object.values(roomPlayers).sort((a, b) =>
            a.trainerName.localeCompare(b.trainerName, 'it'),
          )
        : [],
    [isLive, roomPlayers],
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
      const ownerPlayer = roomPlayers?.[attackerCombatant.ownerId];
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
  }, [attacker, isLive, attackerCombatant, trainer, roomPlayers]);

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
  const effectiveHitResolved = liveBattle
    ? typeof liveBattle.hitResolved === 'boolean'
      ? liveBattle.hitResolved
      : Boolean(liveBattle.damageApplied && liveBattle.effectsApplied)
    : hitResolved;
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
  const clashAppliedRef = useRef(false);
  const recruitInFlightRef = useRef(false);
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
  const [recruitBusy, setRecruitBusy] = useState(false);
  const [clashDamageApplied, setClashDamageApplied] = useState(false);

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
    return calculateAccuracyPool(
      buildAccuracyInput({
        attacker,
        attackerSpecies,
        move: selectedMove,
        defender,
        actionNumber: effectiveAttackerActionNumber,
        defenseMode: activeDefenseMode,
        battlefield: activeBattlefield,
        weather: activeWeather,
        attackerRefId,
        defenderRefId,
        attackerModifiers: activeArena.attackerModifiers,
        ignoredPainSuccesses: attackerIgnoredPain,
        extraDice: effectiveExtraDice,
      }),
    );
  }, [
    attacker,
    attackerSpecies,
    selectedMove,
    defender,
    effectiveAttackerActionNumber,
    activeDefenseMode,
    activeBattlefield,
    activeWeather,
    attackerRefId,
    defenderRefId,
    activeArena.attackerModifiers,
    attackerIgnoredPain,
    effectiveExtraDice,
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
          ? getDefenderShieldReduction(defender, data.movesMap)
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
    data.movesMap,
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
  ): Promise<{ ok: boolean; defenderEmergencyPivotPokemonId?: string }> => {
    if (isLive) {
      const res = await commitRoomCombatHitResolution(payload);
      if (!res) {
        return { ok: false };
      }
      return res.defenderEmergencyPivotPokemonId
        ? {
            ok: true,
            defenderEmergencyPivotPokemonId: res.defenderEmergencyPivotPokemonId,
          }
        : { ok: true };
    }
    const localRes = commitCombatHitResolution(payload);
    return localRes.defenderEmergencyPivotPokemonId
      ? {
          ok: true,
          defenderEmergencyPivotPokemonId:
            localRes.defenderEmergencyPivotPokemonId,
        }
      : { ok: true };
  };

  const commitEndRoundUnified = async (
    payload: EndRoundCommitPayload,
  ): Promise<{ ok: boolean }> => {
    if (isLive) {
      const res = await commitRoomEndRound(payload);
      return { ok: Boolean(res) };
    }
    commitLocalEndRound(payload);
    if (payload.liveBattlePatch) {
      await patchLiveBattle(payload.liveBattlePatch);
    }
    return { ok: true };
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
          iceFaceHp: 2,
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

  const patchLiveBattle = (patch: Partial<RoomLiveBattleState>): Promise<void> => {
    if (isLive) {
      return updateRoomLiveBattle(patch);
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
    if ('hitResolved' in patch && patch.hitResolved !== undefined) {
      setHitResolved(Boolean(patch.hitResolved));
    }
    if ('throwRollResult' in patch && patch.throwRollResult !== undefined) {
      setThrowRollResult(patch.throwRollResult);
    }
    if ('captureResult' in patch && patch.captureResult !== undefined) {
      setCaptureResult(patch.captureResult);
    }
    return Promise.resolve();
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
    runClearActivePendingReaction({
      activeArena,
      isLive,
      isRoomMaster,
      roomPlayerId,
      setRoomPendingReaction,
      clearRoomPendingReactions,
      resolveRoomPendingReactionById,
      setArenaPendingReaction,
      setArenaPendingReactions,
    });
  };

  const resolveActivePendingReaction = (resolution: {
    status?: 'resolved' | 'dismissed';
    choice?: PendingReactionChoice;
    summary?: string;
  }) => {
    runResolveActivePendingReaction({
      activeArena,
      isLive,
      isRoomMaster,
      roomPlayerId,
      resolution,
      resolveRoomPendingReaction,
      resolveRoomPendingReactionById,
      clearRoomPendingReactions,
      setArenaPendingReaction,
      setArenaPendingReactions,
      appendCombatLog,
    });
  };

  return {
    data,
    uiRole,
    team,
    wildRoster,
    npcRoster,
    trainer,
    defenseMode,
    weather,
    localSceneClock,
    arena,
    setWeather,
    setArenaAttacker,
    setArenaDefender,
    switchArenaActiveSlots,
    swapArenaCombatants,
    setArenaActionNumber,
    setArenaModifier,
    applyArenaMoveStatChange,
    resetArenaModifiers,
    updateArenaBattlefield,
    patchMasterBattleOptions,
    advanceArenaRound,
    startArenaBattle,
    resetArenaEncounter,
    setArenaTurnTracker,
    toggleArenaFreeplayPause,
    setArenaPendingReaction,
    setArenaPendingReactions,
    resolveArenaPendingReactionById,
    clearArenaPendingReactions,
    setArenaBattleFormation,
    commitMultiTargetCombatHit,
    deployMultiKoReplacements,
    applyTurnSelectionToArena,
    commitCombatHitResolution,
    enqueueEntryAbilityPrompts,
    applyEntryAbilityPrompt,
    dismissEntryAbilityPrompt,
    deployNpcReplacement,
    completeBattleWithRewards,
    appendCombatLog,
    clearCombatLog,
    updatePokemon,
    updateTrainer,
    addCaughtOrObtainedPokemon,
    removeWildPokemon,
    applyLocalBatonPassSwitch,
    recordLocalBallFetch,
    markLocalPokedexSeen,
    roomStatus,
    roomCode,
    roomPlayers,
    roomHideEnemyDetails,
    roomRole,
    roomPlayerId,
    roomIsOnline,
    roomErrorMessage,
    updateRoomPokemon,
    setRoomAttacker,
    setRoomDefender,
    switchRoomArenaSlots,
    swapRoomCombatants,
    setRoomActionNumber,
    setRoomModifier,
    setRoomModifiersBatch,
    applyRoomMoveStatChange,
    resetRoomModifiers,
    advanceRoomRound,
    startRoomArenaBattle,
    resetRoomEncounter,
    setRoomTurnTracker,
    adjustRoomCombatantActions,
    setRoomPendingReaction,
    setRoomPendingReactions,
    resolveRoomPendingReaction,
    resolveRoomPendingReactionById,
    clearRoomPendingReactions,
    setRoomBattleFormation,
    commitRoomMultiTargetCombatHit,
    deployRoomMultiKoReplacements,
    commitRoomCombatHitResolution,
    enqueueRoomEntryAbilityPrompts,
    applyRoomEntryAbilityPrompt,
    dismissRoomEntryAbilityPrompt,
    deployRoomNpcReplacement,
    completeRoomBattleWithRewards,
    setRoomWeather,
    updateRoomBattlefield,
    patchRoomMasterBattleOptions,
    updateRoomLiveBattle,
    appendRoomLog,
    clearRoomLog,
    addRoomCaughtPokemon,
    removeRoomWild,
    applyRoomBatonPassSwitch,
    recordRoomBallFetch,
    markRoomPokedexSeen,
    applyRoomBagItem,
    isLive,
    isRoomMaster,
    activeDefenseMode,
    activeWeather,
    activeSceneClock,
    activeArena,
    masterBattleOptions,
    activeBattlefield,
    patchBattlefield,
    patchMasterOptionsUnified,
    liveBattle,
    masterArenaTab,
    setMasterArenaTab,
    showCombatLogDrawer,
    setShowCombatLogDrawer,
    activeNpcRoster,
    roomCombatants,
    groupedRoomCombatants,
    allLocalCombatants,
    groupedLocalCombatants,
    attackerCombatant,
    defenderCombatant,
    localAttacker,
    localDefender,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    trickRoomActive,
    activeTurnTracker,
    isTrackerAutoCounting,
    sortedTurnEntries,
    activeTurnEntry,
    attackerTurnEntry,
    pendingEntryAbilities,
    dismissedVictoryKey,
    setDismissedVictoryKey,
    victoryFormOverrides,
    setVictoryFormOverrides,
    lastCapturedWildInfo,
    setLastCapturedWildInfo,
    activeNpcTrainer,
    koNpcPrompt,
    roomPlayersList,
    defaultVictoryPlayerIds,
    victoryCandidate,
    attackerOwnerTrainer,
    combatDisobedienceInfo,
    defenderTurnEntry,
    effectiveAttackerActionNumber,
    effectiveDefenderActionNumber,
    canAdvanceCurrentTurn,
    selectedMoveId,
    setSelectedMoveId,
    holdBackHalf,
    setHoldBackHalf,
    sceneIgnoredPain,
    setSceneIgnoredPain,
    shieldActive,
    setShieldActive,
    extraDice,
    setExtraDice,
    attackerInit,
    setAttackerInit,
    defenderInit,
    setDefenderInit,
    accuracyResult,
    setAccuracyResult,
    reactionResult,
    setReactionResult,
    damageResult,
    setDamageResult,
    clashMoveId,
    setClashMoveId,
    damageAppliedForRoll,
    setDamageAppliedForRoll,
    effectsAppliedForRoll,
    setEffectsAppliedForRoll,
    postMoveAppliedForRoll,
    setPostMoveAppliedForRoll,
    hitChecklist,
    setHitChecklist,
    hitResolved,
    setHitResolved,
    showHitExceptions,
    setShowHitExceptions,
    willSpentForRoll,
    setWillSpentForRoll,
    skipTwoTurnCharge,
    setSkipTwoTurnCharge,
    overrideOutOfRange,
    setOverrideOutOfRange,
    weatherRoundsLeft,
    setWeatherRoundsLeft,
    terrainRoundsLeft,
    setTerrainRoundsLeft,
    screenRoundsLeft,
    setScreenRoundsLeft,
    pendingPivotSwitch,
    setPendingPivotSwitch,
    pendingEmergencyPivot,
    setPendingEmergencyPivot,
    ballId,
    setBallId,
    teraSelect,
    setTeraSelect,
    useZMoveNext,
    setUseZMoveNext,
    throwRollResult,
    setThrowRollResult,
    captureResult,
    setCaptureResult,
    inflictTargetSide,
    setInflictTargetSide,
    effectiveSelectedMoveId,
    effectiveHoldBackHalf,
    effectiveShieldActive,
    effectiveExtraDice,
    effectiveSceneIgnoredPain,
    effectiveAttackerInit,
    effectiveDefenderInit,
    effectiveAccuracyResult,
    effectiveReactionResult,
    effectiveDamageResult,
    effectiveDamageApplied,
    effectiveEffectsApplied,
    effectiveHitResolved,
    effectiveBallId,
    effectiveThrowRollResult,
    effectiveCaptureResult,
    attackerIgnoredPain,
    defenderIgnoredPain,
    activeMoveId,
    defenderAttackMoves,
    activeClashMoveId,
    selectedMove,
    clashMove,
    manualTargetIds,
    setManualTargetIds,
    addAllyRefId,
    setAddAllyRefId,
    addFoeRefId,
    setAddFoeRefId,
    multiKoSelections,
    setMultiKoSelections,
    actionIncrementedForRoll,
    setActionIncrementedForRoll,
    lastMultiHitSummary,
    setLastMultiHitSummary,
    combatantsById,
    combatantOwnerById,
    battleSides,
    clashAppliedRef,
    recruitInFlightRef,
    bannerScrollTimerRef,
    scheduleBannerScroll,
    recruitBusy,
    setRecruitBusy,
    clashDamageApplied,
    setClashDamageApplied,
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
    buildCombatLogEntry,
    commitHitResolutionUnified,
    commitEndRoundUnified,
    mutateCombatantPokemon,
    logCombatEvent,
    restoreIceFaceOnHail,
    applyWeatherChangeUnified,
    patchLiveBattle,
    attackerHeldWarnings,
    applyHeldBerryCheck,
    resolveTrainerEntryHp,
    resolveCombatantByRef,
    clearActivePendingReaction,
    resolveActivePendingReaction,
  };
}

export function runClearActivePendingReaction(params: {
  activeArena: {
    pendingReaction?: PendingReactionPrompt | null;
    pendingReactions?: PendingReactionPrompt[];
  };
  isLive: boolean;
  isRoomMaster: boolean;
  roomPlayerId: string | null;
  setRoomPendingReaction: (prompt: PendingReactionPrompt | null) => unknown;
  clearRoomPendingReactions: () => unknown;
  resolveRoomPendingReactionById: (resolution: {
    promptId?: string;
    status?: 'resolved' | 'dismissed';
  }) => unknown;
  setArenaPendingReaction: (prompt: PendingReactionPrompt | null) => void;
  setArenaPendingReactions: (prompts: PendingReactionPrompt[]) => void;
}): void {
  const {
    activeArena,
    isLive,
    isRoomMaster,
    roomPlayerId,
    setRoomPendingReaction,
    clearRoomPendingReactions,
    resolveRoomPendingReactionById,
    setArenaPendingReaction,
    setArenaPendingReactions,
  } = params;
  const hasSingle = Boolean(activeArena.pendingReaction);
  const batch = activeArena.pendingReactions ?? [];
  const hasBatch = batch.length > 0;
  if (!hasSingle && !hasBatch) return;
  if (isLive) {
    if (isRoomMaster) {
      if (hasSingle) void setRoomPendingReaction(null);
      if (hasBatch) void clearRoomPendingReactions();
    } else {
      const dismissiblePrompts = batch.filter(
        (prompt) =>
          canUserRespondToPendingReaction({
            prompt,
            isLive: true,
            isMaster: false,
            localPlayerId: roomPlayerId,
          }).canRespond,
      );
      const dismissedIds = new Set(dismissiblePrompts.map((p) => p.id));
      for (const prompt of dismissiblePrompts) {
        void resolveRoomPendingReactionById({
          promptId: prompt.id,
          status: 'dismissed',
        });
      }
      if (
        activeArena.pendingReaction &&
        !dismissedIds.has(activeArena.pendingReaction.id)
      ) {
        void setRoomPendingReaction(null);
      }
    }
  } else {
    if (hasSingle) setArenaPendingReaction(null);
    if (hasBatch) setArenaPendingReactions([]);
  }
}

export function runResolveActivePendingReaction(params: {
  activeArena: {
    pendingReaction?: PendingReactionPrompt | null;
    pendingReactions?: PendingReactionPrompt[];
  };
  isLive: boolean;
  isRoomMaster: boolean;
  roomPlayerId: string | null;
  resolution: {
    status?: 'resolved' | 'dismissed';
    choice?: PendingReactionChoice;
    summary?: string;
  };
  resolveRoomPendingReaction: (
    reactionId: string,
    resolution: {
      status?: 'resolved' | 'dismissed';
      choice?: PendingReactionChoice;
      summary?: string;
      clearAfterResolve?: boolean;
      logEntry?: { kind: CombatLogEntry['kind']; text: string };
    },
  ) => unknown;
  resolveRoomPendingReactionById: (resolution: {
    promptId?: string;
    status?: 'resolved' | 'dismissed';
    choice?: PendingReactionChoice;
    summary?: string;
  }) => unknown;
  clearRoomPendingReactions: () => unknown;
  setArenaPendingReaction: (prompt: PendingReactionPrompt | null) => void;
  setArenaPendingReactions: (prompts: PendingReactionPrompt[]) => void;
  appendCombatLog: (kind: CombatLogEntry['kind'], text: string) => void;
}): void {
  const {
    activeArena,
    isLive,
    isRoomMaster,
    roomPlayerId,
    resolution,
    resolveRoomPendingReaction,
    resolveRoomPendingReactionById,
    clearRoomPendingReactions,
    setArenaPendingReaction,
    setArenaPendingReactions,
    appendCombatLog,
  } = params;
  const pending = activeArena.pendingReaction;
  const batch = activeArena.pendingReactions ?? [];
  const hasBatch = batch.length > 0;
  if (!pending || pending.status !== 'pending') {
    if (hasBatch) {
      if (isLive) {
        if (isRoomMaster) {
          void clearRoomPendingReactions();
        } else {
          const ownPendingPrompts = batch.filter(
            (prompt) =>
              canUserRespondToPendingReaction({
                prompt,
                isLive: true,
                isMaster: false,
                localPlayerId: roomPlayerId,
              }).canRespond,
          );
          for (const prompt of ownPendingPrompts) {
            void resolveRoomPendingReactionById({
              promptId: prompt.id,
              status: resolution.status ?? 'dismissed',
              choice: resolution.choice,
              summary: resolution.summary,
            });
          }
        }
      } else {
        setArenaPendingReactions([]);
      }
    }
    return;
  }
  const resolved = resolvePendingReactionPrompt(pending, resolution);
  const logText = formatPendingReactionResolutionLog(resolved);
  if (isLive) {
    const hasOtherBatchEntries = batch.some((item) => item.id !== pending.id);
    void resolveRoomPendingReaction(pending.id, {
      status: resolution.status ?? 'resolved',
      choice: resolution.choice,
      summary: resolution.summary,
      clearAfterResolve: true,
      logEntry: { kind: 'reaction', text: logText },
    });
    if (isRoomMaster && hasOtherBatchEntries) {
      void clearRoomPendingReactions();
    }
  } else {
    setArenaPendingReaction(null);
    if (hasBatch) setArenaPendingReactions([]);
    appendCombatLog('reaction', logText);
  }
}

export type ArenaDerivedState = ReturnType<typeof useArenaDerivedState>;
